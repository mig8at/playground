// mimic.ts — QUÉ mimic usa el harness en local, y si el backend local le habla al mismo.
//
// POR QUÉ EXISTE (2026-12-15). En local, las centrales, el OTP, la identidad y las APIs de las entidades las contesta
// mimic-service: el desplegado (https://mimic.creditop.com, pide la VPN) o el compilado en la Mac (`bin/mock-mimic`,
// :8131). Son DOS perillas que tienen que coincidir:
//   · a quién le DICTA el harness (`MIMIC_URL`, que lee `pkg/risk-lambda.ts`), y
//   · a quién le PREGUNTA el backend local (unas 25 variables del `.env` de legacy-backend).
// Si no coinciden, el dictado va a un mimic y el backend le pregunta al otro: la prueba corre con la respuesta por
// defecto y no avisa nada (el mismo silencio de F-139). Hasta este archivo se cambiaban a mano, una por una, y el
// 2026-12-15 el backend quedó mezclado: las centrales en el desplegado y la firma, el pagaré, Bancolombia y Ábaco
// en el de la Mac.
//
// LA ELECCIÓN vive en `harness/.mimic.json` (fuera de git) y la escribe `make harness-mimic USE=local|deployed`.
// `MIMIC_URL` en el proceso le gana, como siempre. Sin archivo ni variable: el desplegado.
//
// LAS VARIABLES DEL BACKEND NO SE LISTAN ACÁ: las publica el propio mimic, por servicio, en `GET /api/spaces/local`,
// con el valor ya armado para quien llama (el de la Mac contesta `host.docker.internal` para lo que pide el backend
// en Docker y `localhost` para lo que abre el navegador, como ADO). Un proveedor nuevo en mimic aparece solo.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { homedir } from 'node:os';

export const MIMIC_DEPLOYED = 'https://mimic.creditop.com';
export const MIMIC_MAC = 'http://localhost:8131';
export type MimicUse = 'deployed' | 'local';

const HARNESS = resolve(import.meta.dirname, '..');
export const CHOICE_FILE = resolve(HARNESS, '.mimic.json');

/** Lo elegido con `make harness-mimic`, o null si nunca se eligió. */
export function readChoice(): { use: MimicUse; url: string; at?: string } | null {
    if (!existsSync(CHOICE_FILE)) return null;
    try {
        const c = JSON.parse(readFileSync(CHOICE_FILE, 'utf8'));
        return c?.use === 'local' || c?.use === 'deployed' ? { use: c.use, url: urlFor(c.use), at: c.at } : null;
    } catch { return null; }
}

export function writeChoice(use: MimicUse) {
    writeFileSync(CHOICE_FILE, JSON.stringify({ use, url: urlFor(use), at: new Date().toISOString() }, null, 2) + '\n');
}

export const urlFor = (use: MimicUse) => (use === 'local' ? MIMIC_MAC : MIMIC_DEPLOYED);

/** La URL a la que dicta el harness: `MIMIC_URL` del proceso, si no lo elegido, si no el desplegado. */
export function mimicUrl(): string {
    return (process.env.MIMIC_URL || readChoice()?.url || MIMIC_DEPLOYED).replace(/\/+$/, '');
}

export type MimicVar = { name: string; value: string };

/** Las variables de legacy-backend que publica ese mimic para el espacio `local`. Sólo las que son variables de
 *  entorno: mimic también publica settings de la base (`settings.abaco_config.mock_host`), que no van al `.env`. */
export async function backendVars(base: string): Promise<{ vars: MimicVar[]; settings: MimicVar[] }> {
    const r = await fetch(`${base.replace(/\/+$/, '')}/api/spaces/local`, { signal: AbortSignal.timeout(6_000) });
    if (!r.ok) throw new Error(`${base} contestó ${r.status} a /api/spaces/local`);
    const body = await r.json() as { env?: { service: string; name: string; value: string }[] };
    const mine = (body.env ?? []).filter((e) => e.service === 'legacy-backend');
    return {
        vars: mine.filter((e) => /^[A-Z][A-Z0-9_]*$/.test(e.name)).map(({ name, value }) => ({ name, value })),
        settings: mine.filter((e) => !/^[A-Z][A-Z0-9_]*$/.test(e.name)).map(({ name, value }) => ({ name, value })),
    };
}

const repoDir = (alias: string) => {
    const repos = JSON.parse(readFileSync(resolve(HARNESS, '..', 'tools', 'repos.json'), 'utf8'));
    return String(repos.indexed?.[alias] ?? '').replace(/^~\//, homedir() + '/');
};

/** El `.env` de legacy-backend, según `tools/repos.json`. */
export function backendEnvPath(): string {
    return resolve(repoDir('legacy-backend'), '.env');
}

/** LA TERCERA PERILLA: el pre-approvals-service que corre en la Mac. La compuerta de preaprobación de las entidades
 *  que pasan por él (Credifamilia, Welli, Bancolombia, Prami…) la decide ESE servicio, que le pregunta a mimic con la
 *  URL de su perfil `config/profiles/lenders-mimic.yaml` (fuera de git, `LENDER_PROFILE=lenders-mimic`). Si el harness
 *  dicta a un mimic y el perfil apunta al otro, la entidad sale bloqueada en el listado sin que nada lo diga: medido el
 *  2026-12-15, Credifamilia con «Probabilidad baja» y `can_check_preapproval=false` en local, y cerrando en 11 con los
 *  tres en el desplegado. El servicio lee el perfil al arrancar: cambiarlo pide reiniciarlo. */
export function preapprovalsProfilePath(): string {
    return resolve(repoDir('pre-approvals-service'), 'config', 'profiles', 'lenders-mimic.yaml');
}

/** A qué mimic apunta el perfil: el primero que aparezca (todas sus entidades apuntan al mismo). */
export function preapprovalsProfileTarget(): { at: 'deployed' | 'local' | 'other' | 'missing'; base?: string } {
    const p = preapprovalsProfilePath();
    if (!existsSync(p)) return { at: 'missing' };
    const m = readFileSync(p, 'utf8').match(/https?:\/\/(?:mimic\.creditop\.com|localhost:\d+|127\.0\.0\.1:\d+)/);
    return m ? { at: whereTo(m[0]), base: m[0] } : { at: 'other' };
}

/** Reescribe la base de mimic del perfil a la elegida. Devuelve cuántas URLs cambió (0 si ya estaba). */
export function pointPreapprovalsProfile(use: MimicUse): number {
    const p = preapprovalsProfilePath();
    if (!existsSync(p)) return -1;
    const to = use === 'local' ? MIMIC_MAC : MIMIC_DEPLOYED;
    const from = use === 'local' ? /https:\/\/mimic\.creditop\.com/g : /http:\/\/(?:localhost|127\.0\.0\.1):8131/g;
    const text = readFileSync(p, 'utf8');
    const n = (text.match(from) ?? []).length;
    if (n) writeFileSync(p, text.replace(from, to));
    return n;
}

/** Lee las claves pedidas del `.env` (la última gana, como en Laravel). Sólo esas: el resto lleva secretos. */
export function readEnvKeys(path: string, keys: string[]): Record<string, string | undefined> {
    const want = new Set(keys);
    const out: Record<string, string | undefined> = {};
    for (const line of readFileSync(path, 'utf8').split('\n')) {
        const m = line.match(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*)$/);
        if (m && want.has(m[1])) out[m[1]] = m[2].trim().replace(/^(['"])(.*)\1$/, '$2');
    }
    return out;
}

/** A qué apunta un valor: al mimic desplegado, al de la Mac, o a otra cosa (un mock viejo del harness, vacío). */
export function whereTo(value: string | undefined): 'deployed' | 'local' | 'other' {
    if (!value) return 'other';
    if (value.startsWith(MIMIC_DEPLOYED)) return 'deployed';
    if (/^https?:\/\/(localhost|127\.0\.0\.1|host\.docker\.internal):8131(\/|$)/.test(value)) return 'local';
    return 'other';
}

/** Las variables que DICTA el harness (centrales y OTP): si esas no van al mimic elegido, la corrida miente. */
export const DICTATED = /^(AGILDATA|MAREIGUA|TUSDATOS|EXPERIAN)_MOCK_HOST$|^OTP_SERVICE_HOST$/;
