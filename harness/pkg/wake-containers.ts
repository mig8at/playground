/**
 * Vuelve a prender lo que el guardián de Cockpit apagó por estar quieto y que este harness necesita en local. El
 * guardián apaga tras horas sin uso para que la Mac rinda (Miguel, 2026-12-17: «apagarlo cuando no se use y levantarlo
 * cuando se vaya a usar, de forma fácil y eficiente»); quien lo usa lo vuelve a prender, y en el harness eso pasa acá,
 * desde `wireLocal`, en este orden:
 *
 *   1. Docker Desktop, si está cerrado (`docker desktop start`): el guardián lo cierra tras 6 h sin que ningún
 *      contenedor conteste nada.
 *   2. Los contenedores de `cockpit/guard.json` con `wake: "harness"` que estén detenidos (`docker start`): el backend
 *      local entero (el grupo `legacy-backend`), su Loki y el DynamoDB del pre-approvals-service.
 *   3. El pre-approvals-service (:8086), si no escucha: lo compila del clon y lo deja corriendo de fondo con el perfil
 *      `lenders-mimic`. Lo apaga el guardián tras 3 h sin conexiones, como a cualquier servidor suelto.
 *
 * Nada se crea ni se borra: `docker start` de lo que ya existe y un proceso que se puede volver a apagar. Con todo
 * arriba no dice nada.
 *
 * Un contenedor con `ready` (una URL) se espera hasta que conteste 200, porque arrancar no es estar listo: Loki
 * arranca en 0,3 s y recién recibe logs a los ~16 s (medido el 2026-12-17). Sin esperarlo, el backend (con
 * `LOG_CHANNEL=loki`) perdía en silencio los logs de los primeros segundos de la corrida.
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const REGISTRY = join(ROOT, 'cockpit', 'guard.json');
const READY_MS = 60_000;

const PREAPPROVALS_PORT = 8086;
const PREAPPROVALS_HEALTH = `http://localhost:${PREAPPROVALS_PORT}/health`;
// dentro de my-tools, para que el Monitor lo cuente como del harness y el guardián lo pueda apagar
const PREAPPROVALS_BIN = join(ROOT, 'harness', '.runs', 'bin', 'pre-approvals-service');
const PREAPPROVALS_LOG = '/tmp/pre-approvals-local.log';

const secs = (t0: number) => ((Date.now() - t0) / 1000).toFixed(1);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const answers = (url: string) => fetch(url, { signal: AbortSignal.timeout(2_000) }).then((r) => r.ok).catch(() => false);
const errText = (e: any) => String(e?.stderr || e?.message || e).trim().slice(0, 200);

async function waitFor(url: string, t0: number, limit = READY_MS): Promise<boolean> {
    while (Date.now() - t0 < limit) {
        if (await answers(url)) return true;
        await sleep(500);
    }
    return false;
}

function dockerUp(): boolean {
    try {
        execFileSync('docker', ['version', '--format', '{{.Server.Version}}'], { stdio: 'pipe', timeout: 10_000 });
        return true;
    } catch {
        return false;
    }
}

/** 1 · Docker Desktop. */
function wakeDocker(): string | null {
    if (dockerUp()) return null;
    const t0 = Date.now();
    try {
        execFileSync('docker', ['desktop', 'start', '--timeout', '240'], { stdio: 'pipe', timeout: 250_000 });
    } catch (e: any) {
        if (!dockerUp()) return `⚠ Docker está cerrado y no pude prenderlo: ${errText(e)}`;
    }
    return `prendí Docker en ${secs(t0)} s (estaba cerrado; el guardián de Cockpit lo cierra tras horas sin uso)`;
}

/** 2 · los contenedores del harness. */
async function wakeOwned(): Promise<string | null> {
    let names: string[];
    const readyUrl: Record<string, string> = {};
    try {
        const reg = JSON.parse(readFileSync(REGISTRY, 'utf8'));
        const mine = (reg.containers || []).filter((c: any) => c.wake === 'harness');
        names = mine.map((c: any) => String(c.name));
        for (const c of mine) if (c.ready) readyUrl[c.name] = String(c.ready);
    } catch {
        return null;
    }
    if (!names.length) return null;
    let stopped: string[];
    try {
        const out = execFileSync('docker', ['ps', '-a', '--format', '{{.Names}}|{{.State}}'], { encoding: 'utf8', timeout: 10_000 });
        stopped = out.split('\n').map((l) => l.split('|')).filter(([n, s]) => names.includes(n) && s !== 'running').map(([n]) => n);
    } catch {
        return null; // Docker apagado: el prevuelo de cada runner dice lo que falta
    }
    if (!stopped.length) return null;
    try {
        const t0 = Date.now();
        execFileSync('docker', ['start', ...stopped], { encoding: 'utf8', timeout: 60_000, stdio: 'pipe' });
        const late: string[] = [];
        for (const name of stopped.filter((n) => readyUrl[n])) {
            if (!(await waitFor(readyUrl[name], t0))) late.push(name);
        }
        return `prendí ${stopped.join(', ')} en ${secs(t0)} s (el guardián de Cockpit los había detenido por estar quietos)`
            + (late.length ? ` · ⚠ ${late.join(', ')} todavía no contesta: lo primero de la corrida puede fallar o perder sus logs` : '');
    } catch (e: any) {
        return `⚠ no pude prender ${stopped.join(', ')}: ${errText(e)}`;
    }
}

function preapprovalsRepo(): string {
    const repos = JSON.parse(readFileSync(join(ROOT, 'tools', 'repos.json'), 'utf8'));
    return String(repos.indexed?.['pre-approvals-service'] ?? '').replace(/^~\//, homedir() + '/');
}

/** 3 · el pre-approvals-service de la Mac. */
async function wakePreapprovals(): Promise<string | null> {
    if (await answers(PREAPPROVALS_HEALTH)) return null;
    // lsof sale con 1 cuando nada escucha: eso es el caso normal (hay que levantarlo), no un error
    let listening = '';
    try {
        listening = execFileSync('lsof', ['-nP', `-tiTCP:${PREAPPROVALS_PORT}`, '-sTCP:LISTEN'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    } catch { /* nada escucha */ }
    if (listening) return `⚠ algo escucha en :${PREAPPROVALS_PORT} (pid ${listening}) pero no contesta /health: no lo toco`;
    const repo = preapprovalsRepo();
    if (!repo || !existsSync(join(repo, 'cmd', 'http-server'))) return `⚠ no está el clon del pre-approvals-service (${repo || 'tools/repos.json'}): la preaprobación va a fallar`;
    const t0 = Date.now();
    let branch = '';
    try {
        branch = execFileSync('git', ['-C', repo, 'branch', '--show-current'], { encoding: 'utf8' }).trim();
        mkdirSync(dirname(PREAPPROVALS_BIN), { recursive: true });
        execFileSync('go', ['build', '-o', PREAPPROVALS_BIN, './cmd/http-server'], { cwd: repo, stdio: 'pipe', timeout: 300_000 });
    } catch (e: any) {
        return `⚠ no pude compilar el pre-approvals-service: ${errText(e)}`;
    }
    const built = secs(t0);
    const log = openSync(PREAPPROVALS_LOG, 'a');
    // el DynamoDB local no valida credenciales, pero el SDK de AWS no firma sin ellas
    const child = spawn(PREAPPROVALS_BIN, [], {
        cwd: repo,
        detached: true,
        stdio: ['ignore', log, log],
        env: { ...process.env, LENDER_PROFILE: 'lenders-mimic', AWS_ACCESS_KEY_ID: 'local', AWS_SECRET_ACCESS_KEY: 'local' },
    });
    child.unref();
    const ok = await waitFor(PREAPPROVALS_HEALTH, t0, 300_000);
    const from = branch ? ` (rama ${branch} del clon)` : '';
    return ok
        ? `levanté el pre-approvals-service en ${secs(t0)} s, ${built} s de compilar${from}; queda de fondo hasta que lleve 3 h sin uso`
        : `⚠ el pre-approvals-service no contestó: mirá ${PREAPPROVALS_LOG}`;
}

/** Lo llama `wireLocal`. Devuelve qué prendió (una línea por cosa), o null si todo estaba arriba. */
export async function wakeContainers(target: string): Promise<string | null> {
    if (target !== 'local') return null;
    const said: string[] = [];
    const docker = wakeDocker();
    if (docker) said.push(docker);
    const owned = await wakeOwned();
    if (owned) said.push(owned);
    const pre = await wakePreapprovals().catch((e: any) => `⚠ pre-approvals-service: ${errText(e)}`);
    if (pre) said.push(pre);
    return said.length ? said.join('\n') : null;
}
