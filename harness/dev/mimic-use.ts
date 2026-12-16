// mimic-use.ts — deja al harness y al backend LOCAL hablando con el MISMO mimic, en un paso.
//
//   make harness-mimic                     → cuál está elegido y a dónde apunta cada variable del backend (sólo lee)
//   make harness-mimic USE=deployed        → el desplegado, https://mimic.creditop.com (pide la VPN)
//   make harness-mimic USE=local           → el de la Mac (:8131, `bin/mock-mimic`): para probar un cambio de mimic
//                                            antes de desplegarlo. Lo levanta si no está arriba.
//
// Cambiar: guarda la elección en `harness/.mimic.json` (la lee `pkg/risk-lambda.ts`, que es a quien dicta el harness),
// le pide a ESE mimic sus variables para legacy-backend (`/api/spaces/local`), las escribe en el `.env` de
// legacy-backend —antes deja una copia en `harness/.runs/env-backups/`— y corre `config:clear`. Sólo toca las líneas
// de esas variables; el resto del `.env` (secretos incluidos) ni se imprime.
//
// ⚠ Una variable que el mimic elegido no publica NO se toca y se avisa: pasa con un proveedor que todavía no se
// desplegó (el 2026-12-15, Netco, Deceval, Bancolombia y Ábaco estaban sólo en la rama). Queda apuntando a donde
// estaba, y el estado lo dice. Por qué existe y el contrato: `pkg/mimic.ts`.
//
// Salida: 0 bien · 1 el backend y el harness no apuntan al mismo mimic en lo que se dicta (centrales, OTP) · 2 uso,
// o el mimic elegido no contesta.
export {};
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import {
    DICTATED, backendEnvPath, backendVars, mimicUrl, pointPreapprovalsProfile, preapprovalsProfilePath,
    preapprovalsProfileTarget, readChoice, readEnvKeys, urlFor, whereTo, writeChoice, type MimicUse,
} from '../pkg/mimic.ts';

const arg = (n: string) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined; };
const USE = arg('use');
const HARNESS = resolve(import.meta.dirname, '..');

if (USE && USE !== 'local' && USE !== 'deployed') {
    console.error(`  ✗ USE=${USE}: es local (el de la Mac, :8131) o deployed (https://mimic.creditop.com)`);
    process.exit(2);
}

const envPath = backendEnvPath();

if (USE) {
    const use = USE as MimicUse;
    const base = urlFor(use);
    if (use === 'local') {
        const up = spawnSync(resolve(HARNESS, 'bin', 'mock-mimic'), ['start'], { stdio: 'inherit' });
        if (up.status !== 0) { console.error('  ✗ no pude levantar el mimic de la Mac (bin/mock-mimic start)'); process.exit(2); }
    }
    let listed;
    try { listed = await backendVars(base); } catch (e) {
        console.error(`  ✗ ${base} no contesta (${(e as Error).message}).${use === 'deployed' ? ' ¿Está la VPN?' : ''} No cambié nada.`);
        process.exit(2);
    }
    // Copia antes de escribir: el `.env` del backend no está en git.
    const backupDir = resolve(HARNESS, '.runs', 'env-backups');
    mkdirSync(backupDir, { recursive: true });
    const backup = resolve(backupDir, `legacy-backend.env.${new Date().toISOString().replace(/[:.]/g, '-')}`);
    copyFileSync(envPath, backup);

    const want = new Map(listed.vars.map((v) => [v.name, v.value]));
    const seen = new Set<string>();
    let changed = 0;
    const lines = readFileSync(envPath, 'utf8').split('\n').map((line) => {
        const m = line.match(/^(\s*)([A-Z][A-Z0-9_]*)(\s*=\s*)(.*)$/);
        if (!m || !want.has(m[2])) return line;
        seen.add(m[2]);
        const next = want.get(m[2])!;
        if (m[4].trim().replace(/^(['"])(.*)\1$/, '$2') === next) return line;
        changed++;
        return `${m[1]}${m[2]}=${next}`;
    });
    const added = [...want.keys()].filter((k) => !seen.has(k));
    if (added.length) {
        lines.push('', `# mimic (${use}): agregadas por make harness-mimic el ${new Date().toISOString().slice(0, 10)}`);
        for (const k of added) lines.push(`${k}=${want.get(k)}`);
    }
    writeFileSync(envPath, lines.join('\n'));
    writeChoice(use);

    const backendDir = dirname(envPath);
    const clear = spawnSync('./vendor/bin/sail', ['artisan', 'config:clear'], { cwd: backendDir, encoding: 'utf8', timeout: 60_000 });
    console.log(`  ✓ mimic ${use} (${base}): ${changed} variable(s) cambiadas, ${added.length} agregadas · copia en ${backup.replace(HARNESS + '/', 'harness/')}`);
    console.log(`  ${clear.status === 0 ? '✓' : '⚠'} config:clear en legacy-backend${clear.status === 0 ? '' : ` falló: ${(clear.stderr || clear.stdout).trim().split('\n').pop()}`}`);
    const profileChanged = pointPreapprovalsProfile(use);
    if (profileChanged > 0) {
        const pid = spawnSync('lsof', ['-nP', '-tiTCP:8086', '-sTCP:LISTEN'], { encoding: 'utf8' }).stdout.trim();
        console.log(`  ✓ pre-approvals-service: ${profileChanged} URL(s) del perfil lenders-mimic apuntan ahora a ${base}`);
        if (pid) console.log(`  ⚠ el pre-approvals-service que escucha en :8086 (pid ${pid}) lee el perfil al arrancar: REINICIALO para que tome el cambio`);
    } else if (profileChanged < 0) {
        console.log(`  · pre-approvals-service: no hay perfil lenders-mimic en esta Mac (${preapprovalsProfilePath()}); nada que cambiar`);
    }
    if (listed.settings.length) {
        console.log(`  ⚠ mimic también propone settings de la base, que esto no toca: ${listed.settings.map((s) => `${s.name}=${s.value}`).join(' · ')}`);
    }
}

// ── EL ESTADO: a dónde apunta cada variable que mimic conoce, contra lo elegido ─────────────────────────────────────
const choice = readChoice();
const url = mimicUrl();
const use: MimicUse = whereTo(url) === 'local' ? 'local' : 'deployed';
// Los nombres salen de los dos mimics: el elegido puede no publicar todavía una que el otro sí (un proveedor sin
// desplegar), y esa también hay que mostrarla.
const names = new Set<string>();
const offered = new Map<MimicUse, Set<string>>();
for (const u of ['deployed', 'local'] as MimicUse[]) {
    try {
        const l = await backendVars(urlFor(u));
        offered.set(u, new Set(l.vars.map((v) => v.name)));
        l.vars.forEach((v) => names.add(v.name));
    } catch { /* el que no contesta no aporta nombres */ }
}
if (!offered.has(use)) console.log(`  ⚠ el mimic elegido (${url}) no contesta ahora${use === 'deployed' ? ' (¿VPN?)' : ' (make harness-mimic USE=local lo levanta)'}`);
const current = readEnvKeys(envPath, [...names]);
const rows = [...names].sort().map((name) => {
    const at = whereTo(current[name]);
    return { name, at, dictated: DICTATED.test(name), missingInChoice: offered.has(use) && !offered.get(use)!.has(name) };
});
const profile = preapprovalsProfileTarget();
const off = rows.filter((r) => r.at !== use);
const blocking = [...off.filter((r) => r.dictated),
    ...(profile.at !== 'missing' && profile.at !== use ? [{ name: 'pre-approvals-service (perfil lenders-mimic)' }] : [])];

console.log(`\n  MIMIC · el harness dicta a ${url} (${use}${process.env.MIMIC_URL ? ', por MIMIC_URL del proceso' : choice ? `, elegido el ${choice.at?.slice(0, 16).replace('T', ' ')}` : ', por defecto'})`);
console.log(`  el backend local (${envPath.replace(process.env.HOME ?? '', '~')}):`);
for (const at of ['deployed', 'local', 'other'] as const) {
    const g = rows.filter((r) => r.at === at);
    if (!g.length) continue;
    const label = at === 'deployed' ? 'mimic desplegado' : at === 'local' ? 'mimic de la Mac' : 'otra cosa (mock viejo o vacío)';
    console.log(`    ${at === use ? '✓' : g.some((r) => r.dictated) ? '✗' : '⚠'} ${label}: ${g.map((r) => r.name + (r.missingInChoice ? '*' : '')).join(' ')}`);
}
if (rows.some((r) => r.missingInChoice)) console.log(`    * el mimic elegido todavía no la publica (proveedor sin desplegar): se queda donde está`);
if (profile.at !== 'missing') {
    console.log(`  el pre-approvals-service local (perfil lenders-mimic): ${profile.at === use ? '✓' : '✗'} ${profile.base ?? 'sin URL de mimic'}`
        + `${profile.at === use ? '' : ' — la compuerta de preaprobación no ve lo dictado'}`);
}
if (blocking.length) {
    console.log(`\n  ✗ lo que se DICTA (centrales, OTP, la preaprobación) no va al mimic elegido: ${blocking.map((r) => r.name).join(' ')}`);
    console.log(`    → make harness-mimic USE=${use}`);
} else if (off.length) {
    console.log(`\n  ⚠ ${off.length} variable(s) no apuntan al mimic elegido; no frena (no se dictan), pero esa respuesta sale del otro lado`);
}
process.exit(blocking.length ? 1 : 0);
