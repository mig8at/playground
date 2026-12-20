// mimic.ts — el mimic al que le dicta el harness, si el backend local le habla al mismo, y cómo se le dicta.
//
// POR QUÉ EXISTE (2026-12-15). Las centrales, el OTP, la identidad, las APIs de las entidades, Ábaco, Deceval, Netco y
// Credifamilia los contesta mimic-service en TODOS los ambientes que no son prod (decisión de Miguel, 2026-12-17: sólo
// Mimic; los mocks locales del harness se borraron). Los remotos le hablan al desplegado (https://mimic.creditop.com,
// pide la VPN). En LOCAL, desde el 2026-12-20, por defecto el Mimic de la Mac (`bin/mimic-local`, :8131, compilado de
// `main`): sin VPN, más rápido y sin que la prueba salga de la Mac (Miguel: «no hay la necesidad de usar
// mimic.creditop.com, con el local tenemos la última versión»). El costo: lo que alguien dicte en el desplegado no le
// llega al backend local. `make harness-mimic USE=deployed` vuelve al desplegado. En local hay DOS perillas que tienen
// que coincidir:
//   · a quién le DICTA el harness (`mimicUrl()`, que lee `pkg/risk-lambda.ts`), y
//   · a quién le PREGUNTA el backend local (unas 25 variables del `.env` de legacy-backend).
// Si no coinciden, el dictado va a un lado y el backend le pregunta a otro: la prueba corre con la respuesta por
// defecto y no avisa nada (el mismo silencio de F-139). `make harness-mimic USE=deployed` las alinea.
//
// LA ELECCIÓN vive en `harness/.mimic.json` (fuera de git) y sólo vale para el target `local`. `MIMIC_URL` en el
// proceso le gana (otro Mimic a mano). Sin archivo ni variable: el de la Mac.
//
// LAS VARIABLES DEL BACKEND NO SE LISTAN ACÁ: las publica el propio mimic, por servicio, en `GET /api/spaces/local`,
// con el valor ya armado. Un proveedor nuevo en mimic aparece solo.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { homedir } from 'node:os';

export const MIMIC_DEPLOYED = 'https://mimic.creditop.com';
/** El Mimic de la Mac (`bin/mimic-local`): el harness y el navegador lo ven acá; los backends en Docker, por
 *  `host.docker.internal:8131`. */
export const MIMIC_MAC = 'http://localhost:8131';
export type MimicUse = 'local' | 'deployed';

const HARNESS = resolve(import.meta.dirname, '..');
export const CHOICE_FILE = resolve(HARNESS, '.mimic.json');

export const urlFor = (use: MimicUse) => (use === 'local' ? MIMIC_MAC : MIMIC_DEPLOYED);

/** Lo elegido con `make harness-mimic USE=local|deployed`, o null si nunca se eligió (y entonces vale el de la Mac). */
export function readChoice(): { use: MimicUse; url: string; at?: string } | null {
    if (!existsSync(CHOICE_FILE)) return null;
    try {
        const c = JSON.parse(readFileSync(CHOICE_FILE, 'utf8'));
        return c?.use === 'deployed' || c?.use === 'local' ? { use: c.use, url: urlFor(c.use), at: c.at } : null;
    } catch { return null; }
}

/** El Mimic que usa el target `local`: lo elegido, o el de la Mac. */
export const localUse = (): MimicUse => readChoice()?.use ?? 'local';

export function writeChoice(use: MimicUse) {
    writeFileSync(CHOICE_FILE, JSON.stringify({ use, url: urlFor(use), at: new Date().toISOString() }, null, 2) + '\n');
}

/** La URL a la que dicta el harness para un target: `MIMIC_URL` del proceso; si no, para `local` el elegido (el de la
 *  Mac por defecto) y para los remotos el desplegado, que es al que les preguntan sus backends. */
export function mimicUrl(target: string = process.env.E2E_TARGET || 'local'): string {
    if (process.env.MIMIC_URL) return process.env.MIMIC_URL.replace(/\/+$/, '');
    return target.toLowerCase() === 'local' ? urlFor(localUse()) : MIMIC_DEPLOYED;
}

/** El espacio de Mimic de un target (`local`, `dev`, `qa`, `staging`): la base a la que le pregunta su backend. */
export function mimicSpace(target: string = process.env.E2E_TARGET || 'local'): string {
    return `${mimicUrl(target)}/${target.toLowerCase()}`;
}

/* ── DICTAR UNA ENTIDAD (lo que antes iba al mock de entidades del harness, :8099) ───────────────────────────────
 * `PUT /api/dictations/{proveedor}/{cédula}` con `{route, scenario}` (un escenario ya escrito de la ruta), o con
 * `{route, status, body}` (la respuesta entera). Lo dictado es común a todos los espacios. Sin dictado, la ruta
 * contesta su happy path. */
export type LenderMode = 'aprueba' | 'rechaza' | 'reserva' | 'falla';

/** Por entidad del harness (`pullman@meddipay=rechaza`): el proveedor de Mimic, la ruta que decide y el escenario
 *  que es «rechaza». La lista de rutas y escenarios: `GET https://mimic.creditop.com/api/providers/<proveedor>`. */
export const LENDER_ROUTES: Record<string, { provider: string; route: string; rejected: string }> = {
    meddipay: { provider: 'meddipay', route: 'create-order', rejected: 'rejected' },
    welli: { provider: 'welli', route: 'run-risk', rejected: 'rejected' },
    prami: { provider: 'prami', route: 'evaluate', rejected: 'rejected' },
    sistecredito: { provider: 'sistecredito', route: 'pos-credit-limit', rejected: 'rejected' },
    brilla: { provider: 'brilla', route: 'check-quota', rejected: 'rejected' },
    flamingo: { provider: 'flamingo', route: 'credit-query', rejected: 'rejected' },
    credito365: { provider: 'credito365', route: 'preapproval-check', rejected: 'not_eligible' },
    credifamilia: { provider: 'credifamilia', route: 'status', rejected: 'rejected' },
};

/** Lo dictado a Mimic para una cédula, por su API. Devuelve el error de Mimic si no lo tomó. */
export async function putDictation(provider: string, doc: string, body: Record<string, unknown>): Promise<{ ok: boolean; detail: string }> {
    const r = await fetch(`${mimicUrl()}/api/dictations/${encodeURIComponent(provider)}/${encodeURIComponent(doc)}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
    }).catch((e) => e as Error);
    if (r instanceof Error) return { ok: false, detail: `mimic no contesta (${r.message}; ¿VPN?)` };
    if (r.ok) return { ok: true, detail: `${provider}/${doc}` };
    return { ok: false, detail: `mimic contestó ${r.status}: ${(await r.text().catch(() => '')).slice(0, 200)}` };
}

export async function deleteDictation(provider: string, doc: string): Promise<boolean> {
    const r = await fetch(`${mimicUrl()}/api/dictations/${encodeURIComponent(provider)}/${encodeURIComponent(doc)}`,
        { method: 'DELETE', signal: AbortSignal.timeout(10_000) }).catch(() => null);
    return !!r && (r.ok || r.status === 404);
}

/** El escenario de una entidad para ESA cédula: `aprueba` borra lo dictado (el happy path), `rechaza` dicta su
 *  escenario, `falla` un 500 y `reserva` (HOL, «probabilidad alta») sólo Meddipay, con la respuesta entera. */
export async function dictateLenderScenario(lender: string, mode: string, doc: string): Promise<{ ok: boolean; detail: string }> {
    const def = LENDER_ROUTES[lender.toLowerCase()];
    if (!def) return { ok: false, detail: `${lender}: sin ruta conocida en Mimic (las que hay: ${Object.keys(LENDER_ROUTES).join(', ')})` };
    switch (mode as LenderMode) {
        case 'aprueba':
            return (await deleteDictation(def.provider, doc)) ? { ok: true, detail: `${lender}: happy path` } : { ok: false, detail: `${lender}: no pude borrar lo dictado` };
        case 'rechaza':
            return putDictation(def.provider, doc, { route: def.route, scenario: def.rejected });
        case 'falla':
            return putDictation(def.provider, doc, { route: def.route, status: 500, body: { error: 'falla simulada por el harness' } });
        case 'reserva':
            if (def.provider !== 'meddipay') return { ok: false, detail: `${lender}: «reserva» sólo existe en Meddipay (HOL)` };
            return putDictation('meddipay', doc, { route: 'create-order', status: 200, body: {
                data: { order_id: `HARNESS-ORDER-${doc}`, creditLimit: { creditLimit: 4_000_000, result: 'HOL' },
                        commercialOffer: [{ idGroup: 'NODISC_CUSRISKINT', minTerm: 4 }] },
                message: 'OK', errorCode: null } });
        default:
            return { ok: false, detail: `${lender}=${mode}: el modo es aprueba, rechaza, reserva o falla` };
    }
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

/** Reescribe las URLs de mimic del perfil al elegido (el pre-approvals-service corre en la Mac: al de la Mac le habla
 *  por localhost). Devuelve cuántas cambió (0 si ya estaba, -1 si no hay perfil). */
export function pointPreapprovalsProfile(use: MimicUse): number {
    const p = preapprovalsProfilePath();
    if (!existsSync(p)) return -1;
    const from = use === 'local'
        ? /https:\/\/mimic\.creditop\.com(?=\/(?:local|dev|qa|staging)\b)/g
        : /http:\/\/(?:localhost|127\.0\.0\.1):\d+(?=\/(?:local|dev|qa|staging)\b)/g;
    const text = readFileSync(p, 'utf8');
    const n = (text.match(from) ?? []).length;
    if (n) writeFileSync(p, text.replace(from, urlFor(use)));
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

/** A qué apunta un valor: al mimic desplegado, al de la Mac (por `localhost` o `host.docker.internal`, puerto 8131), o
 *  a otra cosa (un mock viejo del harness, vacío). */
export function whereTo(value: string | undefined): 'deployed' | 'local' | 'other' {
    if (!value) return 'other';
    if (value.startsWith(MIMIC_DEPLOYED)) return 'deployed';
    return /^https?:\/\/(?:localhost|127\.0\.0\.1|host\.docker\.internal):8131\b/.test(value) ? 'local' : 'other';
}

/** Las variables que DICTA el harness (centrales y OTP): si esas no van al mimic elegido, la corrida miente. */
export const DICTATED = /^(AGILDATA|MAREIGUA|TUSDATOS|EXPERIAN)_MOCK_HOST$|^OTP_SERVICE_HOST$/;
