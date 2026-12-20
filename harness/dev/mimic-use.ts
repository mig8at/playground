// mimic-use.ts — deja al harness y al backend LOCAL hablando con el MISMO mimic, en un paso.
//
//   make harness-mimic                     → a dónde apunta cada variable del backend (sólo lee)
//   make harness-mimic USE=local           → todo al Mimic de la Mac (`bin/mimic-local`, :8131, compilado de main)
//   make harness-mimic USE=deployed        → todo al desplegado, https://mimic.creditop.com (pide la VPN)
//
// Desde el 2026-12-20 el de la Mac es el de siempre en local (Miguel: sin VPN, más rápido y sin salir de la Mac). El
// desplegado queda para cuando algo se dictó ahí a mano. Los ambientes remotos (qa) siempre dictan al desplegado.
//
// Cambiar: guarda la elección en `harness/.mimic.json` (la lee `pkg/mimic.ts`), le pide a ESE mimic sus variables para
// legacy-backend (`/api/spaces/local`), las escribe en el `.env` de legacy-backend —antes deja una copia en
// `harness/.runs/env-backups/`— y corre `config:clear`. Sólo toca las líneas de esas variables; el resto del `.env`
// (secretos incluidos) ni se imprime.
//
// ⚠ Una variable que mimic no publica NO se toca: queda apuntando a donde estaba, y el estado lo dice. Por qué existe
// y el contrato: `pkg/mimic.ts`.
//
// Salida: 0 bien · 1 el backend y el harness no apuntan al mismo mimic en lo que se dicta (centrales, OTP) · 2 uso,
// o el mimic elegido no contesta.
export {};
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import {
    DICTATED, backendEnvPath, backendVars, localUse, mimicUrl, pointPreapprovalsProfile, preapprovalsProfilePath,
    preapprovalsProfileTarget, readChoice, readEnvKeys, urlFor, whereTo, writeChoice, type MimicUse,
} from '../pkg/mimic.ts';

const arg = (n: string) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined; };
const USE = arg('use');
const HARNESS = resolve(import.meta.dirname, '..');

if (USE && USE !== 'deployed' && USE !== 'local') {
    console.error(`  ✗ USE=${USE}: es local (el Mimic de la Mac, :8131) o deployed (https://mimic.creditop.com)`);
    process.exit(2);
}

const envPath = backendEnvPath();

if (USE) {
    const use = USE as MimicUse;
    const base = urlFor(use);
    if (use === 'local') {
        const up = spawnSync(resolve(HARNESS, 'bin', 'mimic-local'), ['start'], { encoding: 'utf8', timeout: 300_000 });
        console.log(`  ${(up.stdout + up.stderr).trim().split('\n').pop()}`);
    }
    let listed;
    try { listed = await backendVars(base); } catch (e) {
        console.error(`  ✗ ${base} no contesta (${(e as Error).message}). ${use === 'local' ? 'bin/mimic-local logs' : '¿Está la VPN?'} No cambié nada.`);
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

// ── EL ESTADO: a dónde apunta cada variable que mimic conoce ─────────────────────────────────────────────────────
const choice = readChoice();
const want = localUse();
const url = mimicUrl('local');
const names = new Set<string>();
let answers = false;
try {
    const l = await backendVars(url);
    l.vars.forEach((v) => names.add(v.name));
    answers = true;
} catch { /* apagado o sin VPN: no hay nombres */ }
if (!answers) console.log(`  ⚠ el mimic elegido (${url}) no contesta ahora (${want === 'local' ? 'bin/mimic-local start' : '¿VPN?'})`);
const current = readEnvKeys(envPath, [...names]);
const rows = [...names].sort().map((name) => ({ name, at: whereTo(current[name]), dictated: DICTATED.test(name) }));
const profile = preapprovalsProfileTarget();
const off = rows.filter((r) => r.at !== want);
const blocking = [...off.filter((r) => r.dictated),
    ...(profile.at !== 'missing' && profile.at !== want ? [{ name: 'pre-approvals-service (perfil lenders-mimic)' }] : [])];
const LABEL = { local: 'mimic de la Mac', deployed: 'mimic desplegado', other: 'otra cosa (un mock viejo o vacío)' } as const;

console.log(`\n  MIMIC · en local el harness dicta a ${url}${process.env.MIMIC_URL ? ' (por MIMIC_URL del proceso)' : choice ? ` (elegido el ${choice.at?.slice(0, 16).replace('T', ' ')})` : ' (por defecto)'}`);
console.log(`  el backend local (${envPath.replace(process.env.HOME ?? '', '~')}):`);
for (const at of ['local', 'deployed', 'other'] as const) {
    const g = rows.filter((r) => r.at === at);
    if (!g.length) continue;
    console.log(`    ${at === want ? '✓' : g.some((r) => r.dictated) ? '✗' : '⚠'} ${LABEL[at]}: ${g.map((r) => r.name).join(' ')}`);
}
if (profile.at !== 'missing') {
    const ok = profile.at === want;
    console.log(`  el pre-approvals-service local (perfil lenders-mimic): ${ok ? '✓' : '✗'} ${profile.base ?? 'sin URL de mimic'}`
        + `${ok ? '' : ' — la compuerta de preaprobación no ve lo dictado'}`);
}
if (blocking.length) {
    console.log(`\n  ✗ lo que se DICTA (centrales, OTP, la preaprobación) no va al ${LABEL[want]}: ${blocking.map((r) => r.name).join(' ')}`);
    console.log(`    → make harness-mimic USE=${want}`);
} else if (off.length) {
    console.log(`\n  ⚠ ${off.length} variable(s) no apuntan al ${LABEL[want]}; no frena (no se dictan), pero esa respuesta sale de otro lado`);
}
process.exit(blocking.length ? 1 : 0);
