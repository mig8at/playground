// panel/server.ts — "Panel del harness": UI local para elegir comercio, definir el usuario sintético
// (nombre/ingreso/score) e iniciar el flujo (assign + inyección de buró + wizard en monto) de un clic.
// Wrapper FINO sobre los CLIs que ya existen: shellea `bin/dbops.ts list` y `bin/advisor <m> auto`.
// Sin dependencias (node http). Corre `.ts` nativo con node, igual que bin/dbops.ts.
//
//   node panel/server.ts       (o ./bin/panel)  →  http://localhost:5195
//
// Soporta target `local` y `dev` (ver TARGETS abajo). Al lanzar con `dev` setea
// I_KNOW_THIS_TOUCHES_SHARED_DEV=1 en el entorno del hijo — OJO: dev toca data COMPARTIDA
// (ver pkg/db.ts::assertWriteAllowed). Elegí `local` salvo que sepas exactamente qué vas a escribir.
import { createServer, get, IncomingMessage, ServerResponse } from 'node:http';
import { accept as acceptSocket } from './ws.ts';
import { spawn, execFile, execFileSync } from 'node:child_process';
import { readFileSync, existsSync, writeFileSync, readdirSync, statSync, mkdirSync, rmSync, createReadStream } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join } from 'node:path';
import { MockSupervisor, MOCKS as MOCK_REGISTRY } from './mocks.ts';
import { isMockMode, mockMode, setMockMode } from '../pkg/mock-modes.ts';
import { linesSince } from './log-lines.ts';
import { advisorSession } from '../../connectors/advisor/session.ts';
import { envData, type AutofillData } from '../pkg/autofill.ts';
import { identityWithoutProviderNotice } from '../pkg/config.ts';
import { adminSession, ensureLocalAdmin, ADMIN_APP } from '../pkg/admin-access.ts';
import { loadRecipes, findRecipe, resolveParams, runRecipe, stepLabel, backofficeLogin, onLoginPage, BACKOFFICE_URL, BACKOFFICE_URLS, type StepState } from '../pkg/backoffice-recipes.ts';
import { laneOf, roleOf, inLane, laneIndex, isDeviceId, isDesktop, LANES, type Lane, type Role } from './devices.ts';
import { devicePage, deviceBlockers, setTerminalHook, deviceFillOtp, deviceChooseEntity, openDevice, openDevices, setDeviceLogger, prewarmDevices, warmDevice, watchNavigation, watchRequests, deviceGoto, deviceReload, deviceText, deviceEval, deviceOpenedAt, deviceState, deviceShot, deviceInput, deviceTap, deviceAdvance, deviceStream, deviceBusyWatch, deviceStorage, closeDevice, closeAllDevices, SELENIUM_BOXES, type DeviceId, type DeviceInput, type DeviceSession } from './devices.ts';
import { vpnDev, type VpnStatus } from '../pkg/vpn.ts';
import { readRuns, describeJourney } from '../pkg/runs.ts';
import { requestVerdict, type Target } from '../pkg/backend-reads.ts';
import { prodCatalog, prodMerchant, prodBranches } from '../pkg/prod-catalog.ts';
import { waitForOtp } from '../pkg/otp-service.ts';
import { readFlows, writeFlows, branchFor } from '../pkg/flows.ts';
import { listRecipes, lastRuns } from '../dev/recipe.ts';
import { listRecordings, recordingVideo } from '../pkg/recordings.ts';
import { autofill as autofillByClicks } from '../pkg/autofill-qr.ts';
import { homedir } from 'node:os';

const HERE = dirname(fileURLToPath(import.meta.url));
let vpnCache: { at: number; data: VpnStatus } | null = null;
const ROOT = resolve(HERE, '..');              // raíz de harness
// El dueño de los mocks locales (`panel/mocks.ts`): los levanta al arrancar, los vigila y los expone por /api/mocks.
const mockSupervisor = new MockSupervisor(ROOT);
const PORT = Number(process.env.PANEL_PORT || 5195);
// ⚠ Sólo loopback. El panel ESCRIBE —asigna el asesor en la base del ambiente elegido, siembra, lanza
// corridas— y no tiene autenticación: escuchando en todas las interfaces (era `listen(PORT)`, o sea
// `*:5195`) cualquiera en la misma red podía llamar a esas rutas. `PANEL_HOST=0.0.0.0` lo abre a propósito.
const HOST = process.env.PANEL_HOST || '127.0.0.1';
// Uno por PUERTO: un panel de prueba (`PANEL_PORT=5196`) escribía en la consola del de verdad, y abrir un
// celular ahí (`startDeviceLog`) la vaciaba (2026-10-06).
/** La corrida de producción que lanzó la vista «Prod» (ver `/api/prod-run`): una a la vez. */
let prodRun: { child: import('node:child_process').ChildProcessWithoutNullStreams; lines: string[]; waitingOtp: boolean; done: boolean; code: number | null; apply: boolean; startedAt: number } | null = null;
const RUN_LOG = PORT === 5195 ? '/tmp/asesor-panel-run.log' : `/tmp/asesor-panel-run-${PORT}.log`;
/* LAS CONSOLAS DE CADA PESTAÑA. `RUN_LOG` es UNA consola y se pisa cada vez que arranca otra (una corrida, abrir un
 * celular, la corrida de prod): antes de pisarla se guarda en `.runs/consoles/<id>.log`, con el id que tenía, y la nueva
 * recibe uno nuevo. La pestaña del panel anota los ids de sus corridas y, al volver a ella, pide la suya
 * (`/api/console?id=`) en vez de mirar la de otra. El id vive en un archivo al lado del log para sobrevivir a reiniciar
 * el panel. Se guardan las últimas 200. */
// UNA CONSOLA VIVA POR CARRIL (ver `LANES` en `panel/devices.ts`): la de cada carril que no es el A es otro archivo, así
// varias corridas a la vez no se mezclan línea por línea. Las corridas por `bin/advisor` y la de prod son del carril A.
const RUN_LOGS: Record<Lane, string> = Object.fromEntries(LANES.map((l) => [l, l === 'a' ? RUN_LOG : RUN_LOG.replace(/\.log$/, `-${l}.log`)]));
/** Un carril que viene en la URL (`?lane=`): uno que existe, o el A. */
const laneParam = (v: string | null): Lane => (v && LANES.includes(v) ? v : 'a');
/** Un registro con un valor por carril. */
const perLane = <T>(make: (lane: Lane) => T): Record<Lane, T> => Object.fromEntries(LANES.map((l) => [l, make(l)]));
const newConsoleId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const loadConsoleId = (lane: Lane) => { try { const v = readFileSync(RUN_LOGS[lane] + '.id', 'utf8').trim(); return /^[a-z0-9]{8,20}$/.test(v) ? v : newConsoleId(); } catch { return newConsoleId(); } };
const consoleIds: Record<Lane, string> = perLane(loadConsoleId);
const consolesDir = () => join(dirname(fileURLToPath(import.meta.url)), '..', '.runs', 'consoles');
/** Arranca una consola NUEVA en un carril: guarda la que había (si tenía algo) y escribe el encabezado de la nueva. */
function freshConsole(header: string, lane: Lane = 'a'): void {
    const file = RUN_LOGS[lane];
    try {
        if (existsSync(file) && statSync(file).size > 0) {
            mkdirSync(consolesDir(), { recursive: true });
            writeFileSync(join(consolesDir(), consoleIds[lane] + '.log'), readFileSync(file));
            const old = readdirSync(consolesDir()).filter((f) => f.endsWith('.log')).sort();
            for (const f of old.slice(0, Math.max(0, old.length - 200))) { try { rmSync(join(consolesDir(), f)); } catch { } }
        }
    } catch { /* sin disco: la anterior no se guarda, la nueva arranca igual */ }
    consoleIds[lane] = newConsoleId();
    try { writeFileSync(file + '.id', consoleIds[lane]); } catch { }
    writeFileSync(file, header);
}
/* El stdout del WIZARD (SSR). No lo inventa el panel: `bin/advisor:500` ya lanza `pnpm dev` con
 * `> /tmp/asesor-wizard.log`, y lo TRUNCA antes de cada arranque — o sea que el archivo es siempre el de
 * la sesión actual del wizard, y que `total` baje significa «arrancó otro», el mismo contrato que el log
 * de la corrida.
 *
 * POR QUÉ VALE LA PENA MOSTRARLO: ahí viven las líneas `[outbound]`, que dicen a qué servicio llamó el
 * SSR, con qué URL, con qué código y cuánto tardó. Es la única vista de eso — la consola del navegador no
 * la tiene (son llamadas del servidor) y el log de la corrida tampoco. Sin esto, «el formulario no carga»
 * obliga a adivinar si el que falló fue form-service, el backend o el mock. */
const SSR_LOG = '/tmp/asesor-wizard.log';
const PA_STATUS_FILE = '/tmp/mock-pa-statuses.json'; // status por lender del mock de pre-aprobados (mismo path que lee server.mjs)
const TARGETS = new Set(['local', 'dev', 'staging', 'qa']);

// env por target. `local` es seguro; **dev, staging y qa comparten LA MISMA BD** (staging y qa sí tienen
// backend propio: legacy-backend-stg sirve la rama `staging` y legacy-backend-qa la rama `qa` — corregido
// el 2026-08-19, antes el target staging apuntaba a qa), así que los tres son DATA COMPARTIDA y todos
// necesitan el guard de escritura de pkg/db. La condición va por "no es local", no por enumeración:
// listar targets a mano fue lo que dejó a staging afuera cuando se agregó.
// ── El código con el que arrancó el panel, para avisar cuando quedó viejo (`/api/panel-version`) ──────────────────────────
// Lo que el proceso tiene cargado: `panel/*.ts` y `pkg/*.ts`. `bin/` y `dev/` no cuentan: se lanzan de nuevo en cada uso.
const codeFiles = (): string[] => ['panel', 'pkg'].flatMap((d) => {
    try { return readdirSync(join(ROOT, d)).filter((f) => f.endsWith('.ts') && !f.endsWith('.spec.ts')).map((f) => join(ROOT, d, f)); }
    catch { return []; }
});
const mtimeOf = (f: string): number => { try { return statSync(f).mtimeMs; } catch { return 0; } };
const BOOT = {
    at: Date.now(),
    commit: (() => { try { return String(execFileSync('git', ['-C', ROOT, 'rev-parse', '--short', 'HEAD'])).trim(); } catch { return null; } })(),
    mtimes: new Map<string, number>(),
};
for (const f of codeFiles()) BOOT.mtimes.set(f, mtimeOf(f));
const envDriftCache = new Map<string, { at: number; data: any }>();
/** Probeta por consola (`/api/ext/probeta/*`, `bin/probeta`): lo pedido, si Probeta ya lo aplicó y lo último que reportó. */
let probetaConfig: any = null;
let probetaAck: any = null;
let probetaState: any = null;
/** Las miniaturas de los documentos firmados para Probeta (`/api/ext/document?thumb=1`), por la URL del archivo. */
const extThumbs = new Map<string, Buffer>();

/** Lo que contesta `/api/panel-version`, guardado 30 s. Cada respuesta hace un `stat` de todo `panel/` y `pkg/` y lanza
 *  cuatro procesos (dos `lsof` y dos `git`) para saber qué sirve :5174, y el pie la pide cada minuto por cada pestaña
 *  abierta. Se guarda la PROMESA: dos pestañas que preguntan a la vez comparten la misma medición. Que el aviso de
 *  «el código cambió» llegue hasta 30 s más tarde no cambia nada: el panel ya lleva minutos arriba cuando importa. */
let panelVersionCache: { at: number; data: Promise<Record<string, unknown>> } | null = null;
function panelVersion(): Promise<Record<string, unknown>> {
    if (panelVersionCache && Date.now() - panelVersionCache.at < 30_000) return panelVersionCache.data;
    const data = (async () => {
        const changed = codeFiles().filter((f) => (BOOT.mtimes.get(f) ?? 0) < mtimeOf(f)).map((f) => f.replace(ROOT + '/', ''));
        return { startedAt: BOOT.at, commit: BOOT.commit, changed, frontLocal: await frontLocal() };
    })();
    panelVersionCache = { at: Date.now(), data };
    data.catch(() => { panelVersionCache = null; });   // una medición que falló no se queda guardada
    return data;
}

/** El chequeo del mapa (`bin/steps-check.ts --json`: ¿existen los archivos de cada paso?), guardado mientras
 *  `panel/steps.json` no cambie. Lo piden `/api/estado` (cada refresco del pie) y `/api/steps`, y cada vez arrancaba un
 *  proceso de node para llegar a la misma respuesta. ⚠ Además de `steps.json` el chequeo mira archivos de los repos
 *  (una rama distinta puede no tenerlos), así que la respuesta guardada vence a los 5 min aunque el mapa no cambie.
 *  Un chequeo que no se pudo leer (`null`) no se guarda: se reintenta en la consulta siguiente. */
let stepsCheckCache: { mtime: number; at: number; data: any } | null = null;
let stepsCheckRunning: Promise<any> | null = null;
function stepsCheck(): Promise<any> {
    const mtime = mtimeOf(join(HERE, 'steps.json'));
    if (stepsCheckCache && stepsCheckCache.mtime === mtime && Date.now() - stepsCheckCache.at < 5 * 60_000) return Promise.resolve(stepsCheckCache.data);
    if (stepsCheckRunning) return stepsCheckRunning;
    const running: Promise<any> = new Promise<any>((ok) => {
        execFile('node', ['bin/steps-check.ts', '--json'], { cwd: ROOT, timeout: 15000 }, (_e, out) => {
            let data: any = null;
            try { data = JSON.parse(out); } catch { /* sin respuesta legible: null */ }
            if (data !== null) stepsCheckCache = { mtime, at: Date.now(), data };
            if (stepsCheckRunning === running) stepsCheckRunning = null;
            ok(data);
        });
    });
    stepsCheckRunning = running;
    return running;
}

/** Qué sirve el wizard local (:5174): la carpeta, su rama y si trae el auto-onboarding. Sin wizard arriba, null. */
async function frontLocal(): Promise<{ dir: string; branch: string; sha: string; autoOnboarding: boolean } | null> {
    const sh = (cmd: string, args: string[]) => new Promise<string>((ok) =>
        execFile(cmd, args, { timeout: 5000 }, (_e, out) => ok(String(out ?? '').trim())));
    const pid = (await sh('lsof', ['-nP', '-iTCP:5174', '-sTCP:LISTEN', '-t'])).split('\n')[0];
    if (!pid) return null;
    const cwd = (await sh('lsof', ['-a', '-p', pid, '-d', 'cwd', '-Fn'])).split('\n').find((l) => l.startsWith('n'))?.slice(1);
    if (!cwd) return null;
    const branch = await sh('git', ['-C', cwd, 'rev-parse', '--abbrev-ref', 'HEAD']);
    const sha = await sh('git', ['-C', cwd, 'rev-parse', '--short', 'HEAD']);
    return { dir: cwd.replace(/\/apps\/loan-request-wizard$/, ''), branch: branch === 'HEAD' ? '(sin rama)' : branch, sha,
        autoOnboarding: existsSync(join(cwd, 'app/routes/auto-onboarding/start.tsx')) };
}

function envFor(target: string): NodeJS.ProcessEnv {
    const t = TARGETS.has(target) ? target : 'local';
    const shared = t !== 'local';
    return { ...process.env, E2E_TARGET: t, CFE_TARGET: t, ...(shared ? { I_KNOW_THIS_TOUCHES_SHARED_DEV: '1' } : {}) };
}

// una sola corrida a la vez (un browser headed a la vez).
let current: { child: ReturnType<typeof spawn>; slug: string; target: string; inject: boolean; canal: string; startedAt: number; finishedAt?: number; done: boolean; code: number | null;
    // La categoría que el motor REGISTRÓ en cada entidad (`users_category_log`), leída al cerrar. Es la vara de
    // la predicción del panel: si no coinciden, la réplica del simulador o una siembra pisada lo explican.
    categories?: { lenderId: number; lender: string; category: string | null }[] | null;
    // Lo que el motor LEYÓ del usuario (el solicitante que el backend deriva de los datos guardados).
    categoryRead?: Record<string, unknown> | null } | null = null;

/** Corre `bin/category.ts` contra LOCAL y devuelve su JSON. El simulador vive en el contenedor del backend. */
function runCategory(args: string[], input = ''): Promise<any> {
    return new Promise((ok) => {
        const child = spawn('node', ['bin/category.ts', ...args], { cwd: ROOT, env: envFor('local') });
        let out = '';
        const timer = setTimeout(() => child.kill('SIGKILL'), 60000);
        child.stdout.on('data', (b: Buffer) => { out += b.toString(); });
        child.on('close', () => {
            clearTimeout(timer);
            try { ok(JSON.parse(out.trim().split('\n').pop() || '{}')); } catch { ok({ error: out.slice(0, 300) || 'bin/category.ts no contestó' }); }
        });
        child.stdin.end(input);
    });
}

// ── BITÁCORA DE LA CORRIDA ───────────────────────────────────────────────────────────────────────
// Al CERRAR la corrida se hace UNA consulta `dbops activity` (ventana = duración) y se vuelca acá: a la
// consola (post-mortem, queda después de terminar) y a `.runs/`. Antes se acumulaba tick a tick durante
// la corrida (polling cada 2s); se dejó de pollear porque cargaba la BD compartida arrancando un
// proceso+conexión por tick — una sola foto al final alcanza y es más barata.
const RUNS_DIR = resolve(ROOT, '.runs');
const LAST = join(RUNS_DIR, 'ultima-corrida.json');
let logbook: { user: number | null; eventos: Map<string, any>; ecommerce?: any } = { user: null, eventos: new Map() };

/** Mezcla lo que devolvió `dbops activity` en la bitácora. Clave = tabla+id+op+at → idempotente (hoy se
 *  llama una sola vez, al cierre; el dedup por clave queda por si vuelve a haber más de una fuente). */
function accumulate(a: any): void {
    if (!a || !Array.isArray(a.tablas)) return;
    if (a.user) logbook.user = a.user;
    for (const t of a.tablas) {
        for (const e of t.eventos || []) {
            logbook.eventos.set(`${t.tabla}|${e.id}|${e.op}|${e.at}`, { at: e.at, op: e.op, tabla: t.tabla, id: e.id, detalle: e.detalle || '' });
        }
    }
}

/** Vuelca la bitácora a `.runs/` (un archivo fijo + uno por corrida) y DEVUELVE el análisis (veredicto +
 *  resumen por tabla) para volcarlo también a la consola. Null si no hay corrida. */
function dumpLogbook(): { veredicto: Record<string, unknown>; resumen: Record<string, { altas: number; cambios: number }> } | null {
    if (!current) return null;
    const events = [...logbook.eventos.values()].sort((x, y) => String(x.at).localeCompare(String(y.at)));
    const summary: Record<string, { altas: number; cambios: number }> = {};
    for (const e of events) {
        const r = (summary[e.tabla] ??= { altas: 0, cambios: 0 });
        if (e.op === 'INSERT') r.altas++; else r.cambios++;
    }
    // ── VEREDICTO ────────────────────────────────────────────────────────────────────────────────
    // Se DERIVA de los eventos ya recolectados, sin una sola consulta nueva: la bitácora ya trae el
    // estado y el flujo en el `detalle` de `user_requests`, y qué central se escribió en el de
    // `risk_central_user_data`. Es la conclusión que hoy reconstruís a mano abriendo la base.
    const STATUSES: Record<string, string> = {
        '1': 'Validación OTP', '3': 'Seleccionó entidad', '9': 'Formulario de perfil',
        '10': 'Pendiente de autorización', '11': 'Autorizada',
        // Faltaban los tres desenlaces que NO son el 11, y sin ellos el panel decía «?» justo donde
        // más importa: el 25 es el final legítimo del canal QR de Bancolombia (medirlo con la vara del
        // 11 da cero por construcción, F-173), y el 6 y el 8 son desenlaces que sí ocurren.
        '6': 'Negada', '7': 'No terminó proceso', '8': 'Cancelado',
        '25': 'Pendiente de facturación', '28': 'Autorizado pendiente desembolso',
    };
    /** Estado de la RADICACIÓN al lender, que es un paso POSTERIOR al 11 y no lo mueve.
     *
     *  ⚠ SIN ESTO EL PANEL MIENTE. Si la radicación falla, la solicitud queda igual en 11, el endpoint
     *  devuelve 200 y el panel muestra «Autorizada ✓» — con el crédito jamás enviado al lender (F-168).
     *  Sólo `lender_transactions` lo sabe, y sólo `CREDIT_COMPLETED` significa que llegó. */
    const filing = (() => {
        const t = events.filter((e) => e.tabla === 'lender_transactions');
        if (!t.length) return null;                       // la entidad no radica por transacción
        const m = /estado ([A-Z_]+)/.exec(t[t.length - 1].detalle);
        return m ? m[1] : null;
    })();
    const EXPERIAN = ['1', '8', '9'];   // Acierta · Quanto · Acierta+Quanto (`risk_centrals`)
    const ur = events.filter((e) => e.tabla === 'user_requests');
    const last = ur.length ? ur[ur.length - 1] : null;
    const mStatus = last ? /estado (\d+)/.exec(last.detalle) : null;
    const mFlow = ur.map((e) => /flow (\d+)/.exec(e.detalle)).filter(Boolean).pop();
    const bureau = events.filter((e) => e.tabla === 'risk_central_user_data'
        && EXPERIAN.includes((/central (\d+)/.exec(e.detalle) || [])[1] ?? ''));
    const signed = mFlow?.[1] === '2';
    const verdict = {
        solicitud: last ? `#${last.id}` : null,
        estadoFinal: mStatus ? `${mStatus[1]} «${STATUSES[mStatus[1]] ?? '?'}»` : 'sin transiciones registradas',
        radicacion: filing,
        // El 11 es el final del lado NUESTRO. Cuando la entidad radica, el final de verdad es que el
        // paquete haya llegado — y son dos cosas distintas que nada más distingue.
        radicoBien: filing === null ? null : filing === 'CREDIT_COMPLETED',
        flujo: mFlow ? (signed ? '2 · already-confirmed-pre-approval (omite buró)' : `${mFlow[1]} · estándar`) : 'sin firmar',
        // Canal ECOMMERCE: lo único que ese canal promete es que la solicitud quede ATADA al pedido de la
        // tienda — sin eso el comercio no recibe el veredicto, y el formulario ni se prellena ni bloquea
        // nada. Este resumen no lo miraba: el 2026-09-14 una corrida por UI llegó a /lenders, acá decía
        // todo bien, y el vínculo era 0. La consulta la hace `dbops ecommerce-vinculo` al cerrar.
        ...(logbook.ecommerce ? {
            comercio: logbook.ecommerce.vinculada
                ? `✓ atada al pedido #${logbook.ecommerce.ecommerceRequestId} (${logbook.ecommerce.orderKey}) · el comercio entregó ${logbook.ecommerce.conDato.length}/6 campos: ${logbook.ecommerce.conDato.join(', ')} → el front los prellena y BLOQUEA${logbook.ecommerce.sinDato.length ? ` · sin dato (editables): ${logbook.ecommerce.sinDato.join(', ')}` : ''}`
                : '✗ SIN ATAR a ningún pedido — el comercio no recibirá el veredicto, y el formulario no se prellena ni bloquea nada. Causa conocida: el OTP salió sin `ecommerce_request_id` (frontend-monorepo#997)',
        } : {}),
        // En modo SINTÉTICO la fila de Experian la escribe `synthFill`, NO la consulta el backend.
        // Contarla como consulta daba un falso negativo: "flujo firmado pero se consultó Experian",
        // acusando a la lógica de omisión de algo que hizo el propio harness. Un veredicto equivocado
        // es peor que ninguno, así que en ese modo se dice que no aplica en vez de concluir.
        experian: current.inject ? `${bureau.length} fila/s INYECTADAS por el harness (modo sintético)`
            : bureau.length ? `CONSULTADO (${bureau.length} reporte/s)` : 'no se consultó',
        // La lectura combinada es lo que importa; el resto son datos sueltos.
        lectura: !last ? 'la corrida no llegó a crear ni tocar una solicitud'
            // La regla que vale SIEMPRE: si no hay NINGUNA fila de buró, nadie inyectó y nadie
            // consultó — la ausencia es evidencia y el modo da igual. Solo cuando SÍ hay filas y
            // estamos en sintético no se puede concluir: ahí la fila pudo ponerla el harness, y "hay
            // buró" deja de distinguir quién la escribió. Condicionar por modo en vez de por la
            // evidencia fue lo que produjo dos falsos negativos seguidos.
            : current.inject && bureau.length ? 'modo sintético con buró inyectado: NO se puede concluir sobre la omisión — la fila pudo ponerla el harness, no el backend'
            : signed && !bureau.length ? '✓ flujo firmado y sin consulta a Experian: la omisión se aplicó'
            : signed && bureau.length ? '✗ flujo firmado PERO se consultó Experian — la omisión no funcionó'
            : bureau.length ? 'flujo estándar con consulta a Experian (lo esperado sin la firma)'
            : 'flujo estándar sin consulta: puede ser caché vigente o la compuerta de frecuencia (ver F-60/F-63)',
    };

    const doc = {
        corrida: {
            comercio: current.slug, target: current.target, exitCode: current.code,
            inicio: new Date(current.startedAt).toISOString(),
            fin: new Date().toISOString(),
            duracionSeg: Math.round((Date.now() - current.startedAt) / 1000),
        },
        usuario: logbook.user,
        // El alcance viaja DENTRO del archivo: quien lo lea meses después no tiene por qué saber que
        // esto no es un binlog, y un registro que aparenta ser completo es peor que no tenerlo.
        alcance: '9 tablas curadas, solo filas del usuario de esta corrida. NO incluye DELETEs ni escrituras de otras personas (dev/staging son compartidas).',
        veredicto: verdict, resumen: summary, eventos: events,
    };
    try {
        if (!existsSync(RUNS_DIR)) mkdirSync(RUNS_DIR, { recursive: true });
        const s = JSON.stringify(doc, null, 2) + '\n';
        writeFileSync(LAST, s);
        writeFileSync(join(RUNS_DIR, `corrida-${new Date(current.startedAt).toISOString().replace(/[:.]/g, '-').slice(0, 19)}-${current.slug}.json`), s);
    } catch { /* el volcado nunca debe tumbar la corrida */ }
    return { veredicto: verdict, resumen: summary };
}

/**
 * LO QUE EL ARNÉS ESCRIBIÓ, del registro DIRECTO que vuelca el spec (`.runs/escrituras-guiado.json`).
 *
 * ⚠ Es un dato que el bloque de arriba no puede dar. La línea `tablas:` sale de `dbops activity`, que
 * **reconstruye** el rastro consultando la base después — y su propio comentario admite que **no ve
 * los DELETEs**, porque una fila borrada no está para ser consultada. El scrub del cliente borra en
 * cada corrida (F-52) y eso nunca apareció en esta comprobación. El registro anota la sentencia cuando
 * corre, así que sí los ve.
 *
 * Silencioso si no hay volcado (una corrida vieja, o un spec que murió antes): un bloque que aparece
 * vacío ensucia el reporte sin aportar.
 */
function harnessWrites(): string[] {
    try {
        const j = JSON.parse(readFileSync(join(RUNS_DIR, 'escrituras-guiado.json'), 'utf8'));
        const r: Array<{ tabla: string; ops: string; filas: number }> = j?.resumen ?? [];
        if (!r.length) return [];
        const withDeletion = r.filter((x) => x.ops.includes('DELETE')).map((x) => x.tabla);
        return [
            `  arnés:      ${r.map((x) => `${x.tabla} (${x.ops} ${x.filas})`).join(' · ')}`,
            `              ↑ lo que escribió el ARNÉS (siembra y bypasses), ${j.sentencias?.length ?? '?'} sentencia(s)`
            + (withDeletion.length ? ` — con BORRADOS en ${withDeletion.join(', ')}, que la línea «tablas» no puede ver` : ''),
        ];
    } catch {
        return [];
    }
}

/** Formatea el veredicto + resumen para la CONSOLA de la corrida (texto, queda después de terminar). */
function verificationText(info: { veredicto: Record<string, any>; resumen: Record<string, { altas: number; cambios: number }> } | null, nEvents: number, uiErrors = 0): string {
    if (!info) return '  (sin corrida)\n';
    const v = info.veredicto;
    const tables = Object.entries(info.resumen)
        .map(([t, r]) => `${t} (${[r.altas ? `${r.altas} alta${r.altas > 1 ? 's' : ''}` : '', r.cambios ? `${r.cambios} cambio${r.cambios > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ')})`)
        .join(' · ') || '(ninguna)';
    return [
        '',
        '── Comprobación de BD (post-corrida) ──',
        `  solicitud:  ${v.solicitud ?? '—'}`,
        `  estado:     ${v.estadoFinal}`,
        `  flujo:      ${v.flujo}`,
        ...(v.comercio ? [`  comercio:   ${v.comercio}`] : []),
        `  experian:   ${v.experian}`,
        `  lectura:    ${v.lectura}`,
        `  tablas:     ${tables}`,
        `  detalle completo → .runs/ultima-corrida.json (${nEvents} operación/es de BD)`,
        ...harnessWrites(),
        ...(uiErrors ? [`  ⚠ UI:        ${uiErrors} error(es) en pantalla durante la corrida (ver .auth/guided-ERROR-*.png) — "passed" es del harness, no de la app`] : []),
        '',
    ].join('\n') + '\n';
}

function json(res: ServerResponse, code: number, body: unknown) {
    const s = JSON.stringify(body);
    res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(s);
}

function readBody(req: IncomingMessage): Promise<any> {
    return new Promise((ok) => {
        let d = '';
        req.on('data', (c) => (d += c));
        req.on('end', () => { try { ok(d ? JSON.parse(d) : {}); } catch { ok({}); } });
    });
}

/** Las idas de la PC del admin a una sección, en fila (ver `/api/device/admin/goto`). */
let adminGoto: Promise<unknown> = Promise.resolve();
let adminGotoSeq = 0;
/** El menú del admin abierto, leído de su DOM (`/api/device/admin/menu`): ver ahí qué es cada pieza. Texto JS a propósito. */
const ADMIN_MENU_JS = `(() => {
  const first = document.querySelector('li.nav-link, li.nav-group, li.nav-section-title');
  const root = first && first.parentElement;
  if (!root) return null;
  const text = (el) => ((el && el.textContent) || '').replace(/\\s+/g, ' ').trim();
  const walk = (ul) => Array.from(ul.children).flatMap((li) => {
    if (li.matches('.nav-section-title')) { const h = text(li); return h ? [{ heading: h }] : []; }
    if (li.matches('.nav-group')) {
      const kids = li.querySelector(':scope > .nav-group-children');
      return [{ title: text(li.querySelector(':scope > .nav-group-label .nav-item-title')), children: kids ? walk(kids) : [] }];
    }
    if (li.matches('.nav-link')) {
      const a = li.querySelector('a[href]');
      if (!a || li.classList.contains('disabled')) return [];
      const u = new URL(a.getAttribute('href') || '', location.href);
      return u.origin === location.origin ? [{ title: text(li.querySelector('.nav-item-title')), path: u.pathname + u.search }] : [];
    }
    return [];
  });
  return walk(root);
})()`;

// corre `node bin/dbops.ts <args...>` y devuelve el JSON parseado (o null si falla). Target-aware (dev → I_KNOW).
function dbopsJson(args: string[], target: string, extraEnv: NodeJS.ProcessEnv = {}): Promise<any> {
    return new Promise((ok) => {
        execFile('node', ['bin/dbops.ts', ...args], { cwd: ROOT, env: { ...envFor(target), ...extraEnv }, timeout: 30000, maxBuffer: 32 * 1024 * 1024 }, (err, stdout) => {
            if (err) return ok(null);
            try { ok(JSON.parse(stdout)); } catch { ok(null); }
        });
    });
}

// El bypass del OTP que puso cada celular al abrirse, para sacarlo al cerrarlo: lo mismo que hace una
// corrida con su teléfono, y sólo lo suyo (`pkg/otp-bypass.ts` no le borra los teléfonos a otra corrida).
/** El autorrelleno de los celulares con el CASO del panel (el panel derecho = `caseStore`): la persona que se
 *  escribe en cada pantalla es la misma de la tienda y de la siembra. Lo que el caso no trae, del default. */
/** EL CASO DEL CARRIL B, con identidad propia: si no trae cédula ni correo, va con los suyos y no con los por defecto del
 *  autorrelleno (`1096734490` · `qa.harness@`). Con la misma cédula en dos celulares, en la base compartida la segunda corrida
 *  se trababa en la confirmación de identidad: la cédula ya quedaba registrada con el celular del carril A (qa, 2026-10-21).
 *  En local no se veía porque cada corrida limpia su cliente. */
/** LO QUE SE MIDE DE LOS CANALES DE UNA SUCURSAL (si es Corbeta, si tiene auto-onboarding, si es autogestionada), con
 *  memoria de 5 min por ambiente y sucursal. Cada medición son uno o dos `dbops` —un proceso y una conexión a la base,
 *  segundos contra la compartida—, y el panel pide los de TODOS los comercios de la barra al cargarla, para que elegir
 *  uno no espere (2026-10-21). Dos pedidos a la vez de la misma sucursal comparten la medición. Lo que no se pudo
 *  medir no se guarda: la próxima vez se vuelve a preguntar. Lo declarado en `.flows.json` NO entra acá: se lee en
 *  cada pedido, así un comercio recién agregado no queda con lo de antes. */
const CHANNELS_TTL_MS = 5 * 60_000;
const channelMeasures = new Map<string, { at: number; value: Promise<any> }>();
function measureChannels(hash: string, target: string): Promise<{ ok: boolean; msg?: string; r?: any; corbeta?: boolean; auto?: string[]; autoMotivo?: string }> {
    const key = target + '|' + hash;
    const hit = channelMeasures.get(key);
    if (hit && Date.now() - hit.at < CHANNELS_TTL_MS) return hit.value;
    const value = (async () => {
        const r = await dbopsJson(['is-corbeta', hash], target);
        if (!r || typeof r !== 'object' || !('corbeta' in r)) {
            channelMeasures.delete(key);
            return { ok: false, msg: r && typeof r === 'object' && 'error' in r ? String((r as any).error) : 'no se pudo resolver' };
        }
        const corbeta = !!(r as any).corbeta;
        // `auto` (auto-onboarding) corre en local y en qa, donde está desplegado, y sólo si el comercio
        // tiene una tienda en `auto_onboarding_allied_branches`. Sin eso sería una puerta que cae al ecommerce normal.
        const autoTargets = ['local', 'qa'];
        const autoCheck = autoTargets.includes(target) && !corbeta ? await dbopsJson(['auto-onboarding-ok', hash], target).catch(() => null) : null;
        const autoReason = !autoTargets.includes(target) ? 'el auto-onboarding corre contra local o qa'
            : corbeta ? 'en un comercio Corbeta la entrada es el QR de la caja'
            : autoCheck?.motivo || (autoCheck ? '' : 'no se pudo comprobar la tienda del comercio');
        // Sin la comprobación de la tienda la respuesta está incompleta: sirve para esta vez, no se guarda.
        if (autoTargets.includes(target) && !corbeta && !autoCheck) channelMeasures.delete(key);
        return { ok: true, r, corbeta, auto: autoCheck?.ok === true ? ['auto'] : [], autoMotivo: autoReason };
    })();
    channelMeasures.set(key, { at: Date.now(), value });
    return value;
}

function laneCase(order: any, id: DeviceId, target = 'local'): any {
    const o = { ...(order || {}) };
    // EN LA COMPARTIDA, TELÉFONOS FUERA DEL BYPASS. Ahí el OTP sale por el servicio de OTP (y a Slack, #qa-messages) y el
    // panel lo lee de ese servicio (`otpFromService`); con un teléfono de `qa_otp_bypass_phones` el código no llega al
    // servicio y un comercio del pipeline de KYC no pasa el OTP (F-243). Sólo se cambian los del arnés: uno puesto a mano manda.
    const i = laneIndex(laneOf(id));
    if (sharedOtp(target) && (!String(o.phone || '').replace(/\D/g, '') || isLocalLanePhone(o.phone))) {
        o.phone = sharedLanePhone(i);
        // ⚠ Y LA IDENTIDAD VA CON EL TELÉFONO: en la compartida la cédula queda atada al celular con que se registró, así que
        // un teléfono nuevo con la cédula de otro se traba en la confirmación de identidad (las de antes, `1096734490` con
        // `…0101` y `1096734491` con `…0102`, quedaron así el 2026-10-21).
        // SIEMPRE, no sólo si viene vacía: la pestaña guarda la cédula de corridas anteriores (de local, o de otro teléfono),
        // y con ella el teléfono nuevo chocaba igual (qa, 2026-10-21: `1096734491` seguía atada al `…0102`).
        // ⚠ Y UNA NUEVA POR CORRIDA: el backend acepta 4 guardados de datos personales por cédula y por hora
        // (`OBV21009`, «Límite de intentos alcanzado»), así que con una cédula fija la quinta corrida de la hora no pasaba
        // (qa, 2026-10-21, 503884). Se arma con la hora (en segundos) y termina en el carril; se llama una vez por celular
        // abierto, así que la corrida entera —también el traspaso al cliente— lleva la misma. Al abrir, el scrub del
        // teléfono borra al cliente de la corrida anterior.
        o.doc = '10' + String(Math.floor(Date.now() / 1000)).slice(-7) + String((3 + i) % 10);
        o.email = `qa.harness+${o.phone.slice(-4)}@creditop.com`;
        return o;
    }
    // El carril A también lleva su cédula explícita (la misma que escribe el autorrelleno): así se le DICTA a la lambda de
    // mocks y no contesta la identidad por defecto, con la que el listado de qa salía vacío. En local también: un comercio
    // del pipeline de KYC CONSULTA la central (al mock), y sin cédula no se le dicta nada y contesta su persona por
    // defecto, que no es la que se teclea (2026-10-21, Mediarte).
    // Cada carril, su cédula y su correo: A los del autorrelleno (`1096734490`, `qa.harness@`), B `…491` y `+b@`, C `…492`…
    if (!String(o.doc || '').replace(/\D/g, '')) o.doc = String(1096734490 + i);
    if (i > 0 && !String(o.email || '').trim()) o.email = `qa.harness+${laneOf(id)}@creditop.com`;
    return o;
}
/* EL CELULAR SINTÉTICO DE CADA CARRIL (A = 0): en local, los del bypass del OTP (`3131010101`, `…0102`, `…0103`…); en la
 * compartida, otros, fuera del bypass (`…0103`, `…0104`, `…0105`…), porque ahí el OTP sale por el servicio. Cada carril el
 * suyo: con el mismo número, abrir una corrida limpiaba (scrub) al cliente de la otra. Local y la compartida son bases
 * distintas, así que el `…0103` del carril C de local no choca con el del A de la compartida. La interfaz lo calcula igual
 * (`lanePhone` en `index.html`). */
const localLanePhone = (i: number) => '31310101' + String(1 + i).padStart(2, '0');
const sharedLanePhone = (i: number) => String(3131010103 + i);
const isLocalLanePhone = (phone: unknown) => LANES.some((_, k) => localLanePhone(k) === String(phone ?? '').replace(/\D/g, ''));
/** ¿El OTP de este ambiente sale por el servicio (la compartida) y no por el bypass? Local no tiene servicio de OTP. */
const sharedOtp = (target: string) => target !== 'local' && target !== 'prod';
/**
 * EL OTP DEL SERVICIO, escrito en el celular. En la compartida, cuando el celular llega a una pantalla de OTP (el de
 * ingreso o el de la firma), se le pide al servicio de OTP el último código de ESE teléfono generado después de abrirlo
 * (`pkg/otp-service.ts`), y se escribe; queda también para «Avanzar» (`deviceOtp`). Es el mismo código que sale en Slack.
 */
function otpFromService(id: DeviceId, target: string, phone: string): void {
    if (!sharedOtp(target) || !phone) return;
    const openedAt = deviceOpenedAt(id);
    let since = Date.now() - 5_000, busy = false;
    const onUrl = async (u: string) => {
        if (busy || deviceOpenedAt(id) !== openedAt) return;
        let path = '';
        try { path = new URL(u).pathname; } catch { return; }
        if (!/\/(?:otp|otp-validation)(?:\/|$)/.test(path)) return;
        busy = true;
        try {
            const r = await waitForOtp(phone, since);
            if (deviceOpenedAt(id) !== openedAt) return;
            if (!r) { deviceLog(id, `✗ el servicio de OTP no tiene un código nuevo para ${phone} (¿VPN de dev?)`); return; }
            since = r.record.createdMs;
            deviceOtp.set(id, r.code);
            const typed = await deviceFillOtp(id, r.code).catch(() => false);
            deviceLog(id, `◆ OTP del servicio de OTP (el mismo de #qa-messages) · ${r.record.template} · ${typed ? 'escrito' : 'listo para «Avanzar»'}`);
        } catch (e) {
            deviceLog(id, '✗ no pude leer el OTP del servicio: ' + (e as Error).message.split('\n')[0]);
        } finally { busy = false; }
    };
    watchNavigation(id, (u) => { void onUrl(u); });
    void onUrl(deviceState(id).url ?? '');
}
function caseAutofill(o: any = {}, target = 'local'): AutofillData {
    const base = envData();
    const str = (v: unknown) => String(v ?? '').trim();
    const digits = (v: unknown) => str(v).replace(/\D/g, '');
    const names = str(o.firstName).split(/\s+/).filter(Boolean);
    const last = str(o.lastName).split(/\s+/).filter(Boolean);
    const tel = digits(o.phone) || base.telefono;
    return {
        // En la compartida el código no son los últimos dígitos (eso es el bypass): lo escribe `otpFromService`.
        ...base, telefono: tel, otp: sharedOtp(target) ? '' : tel.slice(-4), otpFirma: sharedOtp(target) ? '' : tel.slice(-6),
        documento: digits(o.doc) || base.documento, email: str(o.email) || base.email,
        nombre: names[0] || base.nombre, segundoNombre: names.slice(1).join(' '),
        apellido: last[0] || base.apellido, segundoApellido: last.slice(1).join(' '),
        nacimiento: str(o.birth) || base.nacimiento, expedicion: str(o.expedition) || base.expedicion,
        ingreso: digits(o.income) || base.ingreso, monto: digits(o.amount) || base.monto,
    };
}
/**
 * El webhook de la ENTIDAD contra local (`pkg/entity-webhook.ts`): lo que la entidad le avisa al backend cuando el
 * cliente termina con ella. `estado` = la respuesta, o `aprueba` para la que aprueba en la familia de la entidad
 * (rt=0 `completed`, rt=1 `fulfilled`). Fijo a local: el receptor es el monolito viejo de esta máquina.
 */
async function fireEntityWebhook(uReq: number, lender: number, stateValue: string): Promise<{ ok: boolean; detalle: string; familia?: string; confirmation?: { title: string; message: string; buttonText: string } }> {
    // ⚠ VA CONTRA LA BASE LOCAL, Y LA BASE LA DECIDE `pkg/env.ts` UNA SOLA VEZ, AL IMPORTARSE (F-187). Este proceso ya
    // la importó al arrancar (por `pkg/config.ts`, arriba de todo), así que fijar `E2E_TARGET` acá NO cambia la base
    // del módulo: lo que la hace local es que el panel arranca sin `E2E_TARGET` y el default de la librería es `local`
    // (desde el 2026-12-12; antes `dev`, y el webhook buscaba la transacción de la entidad en la base de DEV, no la
    // encontraba y respondía «sin transacción: el webhook no tendría a qué apuntar»). Si el panel arrancó con otro
    // ambiente, se dice en vez de preguntarle a la base equivocada.
    process.env.E2E_TARGET = 'local';
    const { TARGET: dbTarget } = await import('../pkg/env.ts');
    if (dbTarget !== 'local') return { ok: false, detalle: `el panel arrancó con E2E_TARGET=${dbTarget} y este webhook va contra la base local: reiniciá el panel sin E2E_TARGET` };
    const { webhookFamily, integrationWebhook, webhookSelfManager, meddipayWebhook } = await import('../pkg/entity-webhook.ts');
    const fam = await webhookFamily(lender);
    if (!fam) return { ok: false, detalle: 'esta entidad no recibe webhook: es redirección pura o su familia no está cubierta (F-170)' };
    const stateName = stateValue === 'aprueba' ? (fam === 'rt0' ? 'completed' : 'fulfilled') : stateValue;
    const r = fam === 'meddipay' ? await meddipayWebhook(uReq, lender, stateValue)
        : fam === 'rt0' ? await webhookSelfManager(uReq, lender, stateName) : await integrationWebhook(uReq, stateName);
    return { ...r, familia: fam };
}
/**
 * LOS BURÓS DEL CASO (la pestaña «Burós»): qué contesta cada central para la cédula del caso —responde, sin
 * información o falla— dictado a Mimic (su espacio `local`). ⚠ SÓLO LOCAL: en dev, qa y staging se le dicta a
 * Mimic el caso entero (`dictateCompanyCase`), sin estados de falla, que afectarían a cualquiera que use esa cédula
 * en un ambiente compartido. Se aplica al tocar la pestaña y otra vez al abrir un celular.
 */
async function applyBureauModes(order: any, target: string): Promise<{ ok: boolean; detalle: string; burós?: string[] }> {
    if (target !== 'local') return { ok: false, detalle: `los estados de los burós sólo se simulan en local (en ${target} se le dicta a Mimic el caso entero)` };
    const doc = String(order?.doc || '').replace(/\D/g, '');
    if (!doc) return { ok: false, detalle: 'el caso no tiene cédula' };
    // La MISMA función y los MISMOS valores por defecto que `bin/bureaus.ts`: lo que el panel no dice queda por defecto.
    const { applyBureauConfig } = await import('../pkg/risk-lambda.ts');
    const num = (v: unknown) => { const n = Number(String(v ?? '').replace(/\D/g, '')); return String(v ?? '').trim() === '' || !Number.isFinite(n) ? undefined : n; };
    const modes = (order?.bureaus || {}) as Record<string, any>;
    const data = (order?.bureauData || {}) as Record<string, any>;
    const exp = order?.experian || {};
    const r = await applyBureauConfig(doc, {
        // El nombre, el que teclea el autorrelleno (o el del caso): por el pipeline de KYC la central se CONSULTA y se compara.
        agildata: { mode: modes.agildata, income: num(data.agildata?.income), occupation: data.agildata?.occupation || undefined, months: num(data.agildata?.months),
            name: [order?.firstName, order?.lastName].map((x: unknown) => String(x ?? '').trim()).filter(Boolean).join(' ').toUpperCase() || `${envData().nombre} ${envData().apellido}` },
        mareigua: { mode: modes.mareigua, income: num(data.mareigua?.income), months: num(data.mareigua?.months), occupation: data.mareigua?.occupation || undefined,
            name: [order?.firstName, order?.lastName].map((x: unknown) => String(x ?? '').trim()).filter(Boolean).join(' ').toUpperCase() || `${envData().nombre} ${envData().apellido}` },
        tusdatos: { mode: modes.tusdatos },
        experian: { mode: modes.experian, score: num(exp.score), negatives: num(exp.negatives), consulted: num(exp.consulted), delinquencies: num(exp.delinquencies),
            quantoIncome: num(data.experian?.quantoIncome), creditCards: num(data.experian?.creditCards) },
    });
    return { ok: r.ok, detalle: `cédula ${doc}`, burós: r.lines };
}
/**
 * Fuera de local, el backend le pregunta a Mimic (el espacio del ambiente): se le dicta el caso del panel —el nombre del
 * pedido, el empleo de Ágil Data y el buró de Experian— antes de abrir el checkout, para que la prueba llegue a
 * entidades sin pedir el ingreso. Lo que el panel no dice va con los mismos valores por defecto que la vista.
 * Ágil Data y Mareigua también «sin información» (`order.bureaus`); la caída sigue siendo sólo de local.
 */
async function dictateCompanyCase(order: any, target: string): Promise<{ ok: boolean; detalle: string; burós?: string[] }> {
    if (target === 'prod') return { ok: false, detalle: 'en prod no se dicta nada' };
    const doc = String(order?.doc || '').replace(/\D/g, '');
    if (!doc) return { ok: false, detalle: 'el caso no tiene cédula' };
    const { dictateCompanyLambda, CASE_BUREAU_DEFAULTS: D } = await import('../pkg/risk-lambda.ts');
    const num = (v: unknown, def: number) => { const n = Number(String(v ?? '').replace(/\D/g, '')); return String(v ?? '').trim() === '' || !Number.isFinite(n) ? def : n; };
    const data = (order?.bureauData || {}) as Record<string, any>;
    const exp = order?.experian || {};
    // Sin nombre en el caso, el de la persona que TECLEA el autorrelleno (`envData`): con otro («CLIENTE PRUEBA», el de
    // antes) el pipeline de KYC dice que la central contestó por otra persona y pide corregir el nombre tres veces hasta
    // agotar los intentos (qa, 2026-10-21, 503882). Por el flujo viejo no se veía: ahí la identidad la aprueba el panel.
    const typed = envData();
    const name = [order?.firstName, order?.lastName].map((x) => String(x ?? '').trim()).filter(Boolean).join(' ').toUpperCase()
        || `${typed.nombre} ${typed.apellido}`;
    const r = await dictateCompanyLambda(target, doc, {
        name, income: num(data.agildata?.income, 2_500_000), occupation: data.agildata?.occupation || 'Empleado',
        // Lo no dicho es el cliente por defecto de la consola (`CASE_BUREAU_DEFAULTS`): un solo cliente para los dos caminos.
        months: Math.min(num(data.agildata?.months, D.months), 24),
        score: num(exp.score, 700), consulted: num(exp.consulted, D.consulted), creditCards: Math.min(num(data.experian?.creditCards, D.creditCards), 10),
        delinquencies: num(exp.delinquencies, D.delinquencies), negatives: num(exp.negatives, D.negatives), maturationSince: D.maturationSince,
        modes: { agildata: order?.bureaus?.agildata === 'empty' ? 'empty' : 'ok', mareigua: order?.bureaus?.mareigua === 'empty' ? 'empty' : 'ok' },
        quantoIncome: data.experian?.quantoIncome == null || String(data.experian.quantoIncome).trim() === '' ? undefined : num(data.experian.quantoIncome, 0),
    });
    return { ok: r.ok, detalle: `cédula ${doc} · Mimic de ${target}`, burós: r.lines };
}
const deviceBypass = new Map<DeviceId, { target: string; puesto: unknown }>();
/** El código del OTP de cada celular (los últimos 4 del teléfono en el bypass), para que «Avanzar» lo escriba. */
const deviceOtp = new Map<DeviceId, string>();
// Lo que el arnés hizo por su cuenta en un celular y el panel tiene que mostrar (p. ej. aprobar la identidad).
const deviceNotes = new Map<DeviceId, string>();
/** Los celulares abiertos en PROD, a mano (`/api/prod/phone`): ahí el panel no avanza ni toca nada. */
const prodPhones = new Set<DeviceId>();
/** La receta de backoffice que corre (o corrió por última vez) en la PC `backoffice`: la vista la lee de `/api/backoffice`. */
type BoRun = { recipe: string; name: string; target: string; params: Record<string, string>; inspect: boolean; running: boolean; at: number; until?: number; cancel: boolean;
    steps: { label: string; state: StepState | 'pending' }[]; result?: { ok: boolean; stopped?: boolean; failed?: string; status?: unknown; say?: string; steps?: unknown } };
let boRun: BoRun | null = null;
/* EN QUÉ BACKOFFICE ESTÁ LA PC (`local` o `lab`, desde el 2026-12-07). El de lab entra con Cognito: la primera vez entra
 * una persona en la PC y el panel guarda la sesión (cookies y localStorage) en `harness/.auth/backoffice-lab.json`,
 * gitignoreado; las veces siguientes la PC abre ya con ella. Nunca se escribe un usuario ni una clave de lab. */
let boTarget = 'local';
const boSessionFile = (t: string) => join(import.meta.dirname, '..', '.auth', `backoffice-${t}.json`);
function boSession(t: string): DeviceSession | undefined {
    if (t === 'local') return undefined;
    try { return JSON.parse(readFileSync(boSessionFile(t), 'utf8')); } catch { return undefined; }
}
async function boSaveSession(t: string): Promise<boolean> {
    if (t === 'local' || boTarget !== t) return false;
    const page = devicePage('backoffice');
    if (!page || await onLoginPage(page).catch(() => true)) return false;
    const st = await deviceStorage('backoffice');
    if (!st) return false;
    mkdirSync(dirname(boSessionFile(t)), { recursive: true });
    writeFileSync(boSessionFile(t), JSON.stringify(st), { mode: 0o600 });
    return true;
}
/** Abre la PC en el backoffice de `t`. En local entra sola; en lab, si cae en el login, espera (hasta 15 min) a que
 *  la persona entre y guarda la sesión apenas sale del login. */
async function openBackofficePC(t: string, route = '/'): Promise<{ url: string; title: string; needsLogin?: boolean; loggedIn?: boolean }> {
    const base = BACKOFFICE_URLS[t];
    const r = await openDevice('backoffice', base + route, { session: boSession(t) });
    boTarget = t;
    const page = devicePage('backoffice');
    if (!page) return r;
    await page.waitForLoadState('networkidle').catch(() => { });
    if (t === 'local') {
        if (await backofficeLogin(page)) {
            await page.goto(base + route, { waitUntil: 'networkidle' }).catch(() => { });
            return { url: page.url(), title: await page.title().catch(() => ''), loggedIn: true };
        }
        return r;
    }
    if (!await onLoginPage(page)) { void boSaveSession(t); return { url: page.url(), title: await page.title().catch(() => '') }; }
    deviceLog('backoffice', `el backoffice de ${t} pide entrar: entrá vos en la PC; el panel guarda la sesión para la próxima`);
    const openedAt = deviceState('backoffice').since;
    void (async () => {
        for (let i = 0; i < 300; i++) {
            await new Promise((ok) => setTimeout(ok, 3000));
            if (deviceState('backoffice').since !== openedAt || boTarget !== t) return;
            if (await boSaveSession(t)) { deviceLog('backoffice', `✓ sesión de ${t} guardada: la próxima vez la PC entra sola`); return; }
        }
    })();
    return { url: page.url(), title: await page.title().catch(() => ''), needsLogin: true };
}

/**
 * LA SECUENCIA DE LOS CELULARES EN LA CONSOLA DE LA CORRIDA. Lo que pasa en cada celular —navegaciones, errores
 * del navegador, traspasos, rescates, webhook— se escribe en el mismo `RUN_LOG`, con hora y de qué celular, para
 * leer en orden todo lo que pasó (y que «copiar» lo lleve). Abrir un celular sin corrida activa arranca una
 * consola nueva (`startDeviceLog`); con una corrida andando, se suma a la suya.
 */
// Los rótulos de los otros carriles son los mismos: su consola es otra, así que no hace falta distinguirlos ahí (y las
// consolas filtradas por celular del panel siguen leyendo `[asesor ]` y `[cliente]`).
const ROLE_LABEL: Record<Role, string> = { advisor: 'asesor ', client: 'cliente', admin: 'admin  ', backoffice: 'backoff' };
type Logger = DeviceId | 'panel' | `panel-${string}`;
/** Lo que el PANEL anota en la consola del carril de ese celular. */
const panelOf = (id: DeviceId): Logger => (laneOf(id) === 'a' ? 'panel' : `panel-${laneOf(id)}`);
function deviceLog(id: Logger, line: string): void {
    const at = new Date().toLocaleTimeString('es-CO', { hour12: false });
    const panel = id === 'panel' || id.startsWith('panel-');
    const who = panel ? 'panel  ' : ROLE_LABEL[roleOf(id)];
    const lane: Lane = laneParam(panel ? id.slice('panel-'.length) : laneOf(id));
    try { writeFileSync(RUN_LOGS[lane], `  ${at} [${who}] ${line}\n`, { flag: 'a' }); } catch { }
}
setDeviceLogger(deviceLog);
function startDeviceLog(title: string, lane: Lane = 'a'): void {
    if (lane === 'a' && current && !current.done) { deviceLog('panel', title); return; }
    try { freshConsole(`▶ CELULARES${lane === 'a' ? '' : ` · carril ${lane.toUpperCase()}`} · ${title}\n\n`, lane); } catch { }
}
/** La nota del chip de un celular, y la misma línea en la consola. */
function setNote(id: DeviceId, text: string): void {
    deviceNotes.set(id, text);
    deviceLog(id, '◆ ' + text);
}

/**
 * F-220 EN LOS CELULARES. Sin `ADO_HOST` en el backend LOCAL, la validación de identidad manda a una ruta que no
 * existe (`…/validar-persona?callback=…`) y el celular queda muerto. Se hace lo mismo que la corrida guiada: la
 * identidad se aprueba A MANO como el admin (`dbops identity-approve`) ANTES de que el flujo la pida —al llegar a
 * `…/{solicitud}/confirmation`—, y así «Confirmar» la saltea y sigue a la fecha de pago. Si igual cae en la ruta
 * muerta, se aprueba y se vuelve a `…/confirmation` (el `callback` no sirve: espera un resultado de ADO que nunca
 * llega). Sólo en local y sólo si falta el proveedor; y se ANOTA para el panel: es un rodeo del arnés, no prueba
 * que la validación real funcione.
 */
function rescueIdentity(id: DeviceId, target: string, phone = ''): void {
    // En local, porque falta ADO (F-220). En dev/qa/staging, porque el celular del panel no puede hacer la selfie de
    // ADO (no tiene ubicación ni cámara: «Location information is unavailable»), y sólo para el celular que abrió el
    // panel —la base es compartida—. Nunca en prod.
    const remote = target !== 'local' && target !== 'prod' && !!phone;
    if (!identityWithoutProviderNotice(target).length && !remote) return;
    const why = remote ? 'el celular del panel no puede hacer la selfie' : 'F-220: falta ADO_HOST en local';
    const approved = new Set<string>();
    const approve = async (ur: string): Promise<boolean> => {
        if (approved.has(ur)) return true;
        const r = await dbopsJson(['identity-approve', ur, ...(remote ? [phone] : [])], target);
        if (r?.ok) approved.add(ur);
        setNote(id, r?.ok
            ? `identidad aprobada a mano (${why}) · solicitud ${ur}`
            : `no pude aprobar la identidad de ${ur}: ${r?.motivo ?? 'sin respuesta'} (${why})`);
        return !!r?.ok;
    };
    watchNavigation(id, (u) => {
        let url: URL;
        try { url = new URL(u); } catch { return; }
        const atConfirmation = /^\/[^/]+\/[^/]+\/(\d+)\/confirmation\/?$/.exec(url.pathname);
        if (atConfirmation) { void approve(atConfirmation[1]); return; }
        if (!/\/validar-persona\/?$/.test(url.pathname)) return;
        const callback = url.searchParams.get('callback') || '';
        const m = /^(https?:\/\/[^/]+\/[^/]+\/[^/]+\/(\d+))\/identity-validation-status/.exec(callback);
        if (!m) return;
        void (async () => { if (await approve(m[2])) await deviceGoto(id, `${m[1]}/confirmation`).catch(() => { }); })();
    });
}
/**
 * LA CUOTA INICIAL EN LOS CELULARES. En local Wompi es un mock (`make harness-wompi`, :8112) y la credencial del
 * comercio es de prueba, así que el widget real (`checkout.wompi.co`) contesta 403 y se queda cargando: la pantalla
 * nunca sigue sola a `…/down-payment/{referencia}/processing`. Se hace lo que haría el comprador: al ver que el
 * celular pide el widget, se toma la referencia de esa URL, se le avisa al mock que pagó (`dbops wompi-pay`) y se
 * lleva el celular a `processing`, que consulta el estado (el backend lo ve en ~20 s). Si la pantalla llega sola a
 * `processing` (el widget se cerró), se paga igual. Sólo en local; se ANOTA: es un rodeo del arnés, no prueba la
 * pasarela real.
 */
/** Qué pasó con el cliente anterior del celular de prueba: en local se ARCHIVA con sus solicitudes (se puede seguir
 *  mirando con `make harness-loki UREQ=… TARGET=local`), en la base compartida se borra. */
function scrubSummary(scrub: any): string {
    const archived = Number(scrub?.users_archived ?? 0), kept: number[] = scrub?.requests_kept ?? [];
    if (archived) return `cliente anterior archivado${kept.length ? ` (solicitud${kept.length > 1 ? 'es' : ''} ${kept.join(', ')} guardada${kept.length > 1 ? 's' : ''})` : ''}`;
    return `${scrub?.users_deleted ?? 0} cliente(s) previos borrados`;
}

function rescueDownPayment(id: DeviceId, target: string, phone = ''): void {
    // Fuera de local (dev/qa/staging) la pasarela es Wompi SANDBOX y el celular del panel no puede pagar: se INSERTA el
    // pago de ESTA solicitud —sólo si es del celular que abrió el panel— y se lleva el celular a `processing`. No se
    // toca la configuración del ambiente. Nunca en prod.
    const remote = target !== 'local' && target !== 'prod' && !!phone;
    if (target !== 'local' && !remote) return;
    const paid = new Set<string>();
    let downPaymentPage = '';   // `{origen}/{flujo}/{hash}/{solicitud}/down-payment`, de la última navegación
    const pay = (reference: string, goToProcessing: boolean) => {
        if (paid.has(reference)) return;
        paid.add(reference);
        const run = remote ? dbopsJson(['initial-fee-approve', reference, phone], target) : dbopsJson(['wompi-pay', reference], target);
        void run.then(async (r) => {
            setNote(id, remote
                ? (r?.ok ? `cuota inicial insertada como pagada ($${Number(r.paid ?? 0).toLocaleString('es-CO')}) en la solicitud ${r.userRequestId} · sin pasar por Wompi`
                         : `no pude insertar la cuota inicial: ${r?.motivo ?? 'sin respuesta'}`)
                : r?.ok
                ? `cuota inicial pagada en el mock de Wompi ($${(Number(r.amount_in_cents) / 100).toLocaleString('es-CO')}) · el backend la ve en ~20 s`
                : `no pude pagar la cuota inicial en el mock: ${r?.motivo ?? 'sin respuesta'}`);
            if (r?.ok && goToProcessing && downPaymentPage) await deviceGoto(id, `${downPaymentPage}/${reference}/processing`).catch(() => { });
        });
    };
    watchNavigation(id, (u) => {
        let url: URL;
        try { url = new URL(u); } catch { return; }
        const page = /^(\/[^/]+\/[^/]+\/\d+\/down-payment)\/?$/.exec(url.pathname);
        if (page) downPaymentPage = url.origin + page[1];
        const processing = /\/down-payment\/([0-9a-f-]{36})\/processing\/?$/.exec(url.pathname);
        if (processing) pay(processing[1], false);
    });
    watchRequests(id, (u) => {
        // El widget de Wompi (el de producción o el de sandbox): el host cambia, la referencia viaja igual en la URL.
        let reference: string | null = null;
        try { const w = new URL(u); if (!/(^|\.)wompi\.co$/.test(w.hostname)) return; reference = w.searchParams.get('reference'); } catch { return; }
        if (reference && /^[0-9a-f-]{36}$/.test(reference)) pay(reference, true);
    });
}
/**
 * LOS ERRORES DEL FRONT, SIN BUSCARLOS. En qa y staging el servidor del wizard no escribe en Loki: lo que explota en
 * un loader o un action queda como `$exception` en PostHog, con la solicitud en `loanRequestId`. La firma que fallaba
 * en qa («Failed to authorize promissory note OTP», 2026-10-08) sólo se vio con una consulta a mano. Mientras el
 * celular esté abierto contra esos ambientes, cada minuto se pregunta por las excepciones de la solicitud que muestra
 * y las nuevas van a su consola. La ingesta tarda: una excepción aparece uno o dos minutos después de la pantalla.
 * Cada minuto y no menos: la API de consultas de PostHog tiene cupo por hora.
 */
const PG_BIN = fileURLToPath(new URL('../../bin/pg', import.meta.url));
/** El ambiente contra el que se abrió cada celular (lo fija `watchFrontExceptions`, que corre en cada apertura). */
const deviceTarget = new Map<DeviceId, string>();
function watchFrontExceptions(id: DeviceId, target: string): void {
    deviceTarget.set(id, target);
    if (target !== 'qa' && target !== 'staging') return;   // local y dev sirven un front que no escribe en PostHog
    const openedAt = deviceOpenedAt(id);
    const since = Math.floor(Date.now() / 1000) - 60;
    const seen = new Set<string>();
    let ureq = '';
    watchNavigation(id, (u) => {
        try { ureq = /^\/[^/]+\/[^/]+\/(\d+)(\/|$)/.exec(new URL(u).pathname)?.[1] ?? ureq; } catch { }
    });
    const poll = () => {
        if (deviceOpenedAt(id) !== openedAt) { clearInterval(timer); return; }   // se cerró o es otro celular
        if (!ureq) return;
        const q = `SELECT timestamp, properties.source, properties.$exception_types, properties.$exception_values, uuid FROM events
                    WHERE event = '$exception' AND toString(properties.loanRequestId) = '${ureq}'
                      AND timestamp >= fromUnixTimestamp(${since}) ORDER BY timestamp ASC LIMIT 20`;
        execFile(PG_BIN, ['events', 'hogql', '--target', target, '--query', q], { encoding: 'utf8', timeout: 60_000 }, (err, stdout) => {
            if (err) return;   // sin PostHog no se ensucia la consola cada minuto
            let rows: unknown[][] = [];
            try { rows = JSON.parse(stdout).results ?? []; } catch { return; }
            const first = (v: unknown) => { try { const a = typeof v === 'string' ? JSON.parse(v) : v; return String((Array.isArray(a) ? a[0] : a) ?? ''); } catch { return String(v ?? ''); } };
            for (const [ts, source, types, values, uuid] of rows) {
                if (seen.has(String(uuid))) continue;
                seen.add(String(uuid));
                const time = String(ts).replace(/^\d{4}-\d{2}-\d{2}T/, '').replace(/\..*$/, '');
                deviceLog(id, `✗ PostHog ${time} · ${source ? `${source} · ` : ''}${first(types) ? `${first(types)}: ` : ''}${first(values) || '(sin mensaje)'} (solicitud ${ureq})`);
            }
        });
    };
    const timer = setInterval(poll, 60_000);
}
/**
 * LA CATEGORÍA REAL POR ENTIDAD, DESDE LOS CELULARES. La predicción sólo corre en local, así que fuera de local la sección
 * «Categoría por entidad» quedaba vacía aunque el motor ya hubiera decidido. Cuando el celular pasa el listado (cualquier
 * pantalla de la solicitud que no sea la entrada), se lee lo que el motor registró (`dbops ureq-categories`, sólo
 * lectura) y queda para `/api/status`; cada cambio va también a la consola. Sirve en todos los ambientes.
 */
/** Las categorías de cada sucursal que pidió Probeta (`/api/ext/categories`), por `ambiente|hash`: cambian poco. */
const branchPhotos = new Map<string, { at: number; photo: import('../pkg/branch-categories.ts').BranchPhoto }>();
let deviceCategories: { target: string; ureq: number; lenders: { lenderId: number; lender: string; category: string | null }[]; at: number } | null = null;
function watchCategories(id: DeviceId, target: string): void {
    const openedAt = deviceOpenedAt(id);
    let lastKey = '';
    watchNavigation(id, (u) => {
        let path = '';
        try { path = new URL(u).pathname; } catch { return; }
        const m = /^\/[^/]+\/[^/]+\/(\d+)\/([^?]*)/.exec(path);
        if (!m || /^(validando|inicio|personal-info|phone|otp|monto)?$/.test(m[2].split('/')[0])) return;   // antes del listado
        const ureq = Number(m[1]);
        void dbopsJson(['ureq-categories', String(ureq)], target).then((r) => {
            if (deviceOpenedAt(id) !== openedAt || !Array.isArray(r?.lenders) || !r.lenders.length) return;
            const key = `${ureq}|` + r.lenders.map((l: any) => `${l.lenderId}:${l.category}`).join(',');
            if (key === lastKey) return;
            lastKey = key;
            deviceCategories = { target, ureq, lenders: r.lenders, at: Date.now() };
            for (const l of r.lenders) deviceLog(id, `categoría registrada · ${l.lender}: ${l.category ?? 'ninguna'}`);
        });
    });
}
/**
 * AVANZAR HASTA… — «Avanzar» en ciclo, en el servidor, hasta el final del recorrido o hasta una pantalla del mapa. Antes
 * se recorría qa llamando a `/advance` en un loop desde la consola (2026-10-09). Se detiene sola:
 *   · al llegar: `loan-approved`, una cancelación, o la pantalla pedida (`until`, un id de `steps.json`);
 *   · si no hay botón para avanzar y la pantalla no se mueve sola (las de procesamiento sí se mueven: se les da tiempo);
 *   · si se toca y no se sale de la pantalla tres veces seguidas (una validación que el panel no sabe llenar);
 *   · a pedido (`/advance-stop`), si se cierra el celular, o a los 40 toques.
 * Cada toque y el motivo del final van a la consola del celular.
 */
const advancing = new Map<DeviceId, { stop: boolean }>();
const TERMINAL_PATH = /\/(loan-approved|request-canceled)(\/|$)/;
function stepPattern(id: string): RegExp | null {
    try {
        const st = JSON.parse(readFileSync(join(HERE, 'steps.json'), 'utf8'));
        const all: any[] = [...(st.tronco || []), ...(st.terminales?.pasos || [])];
        for (const g of ['ramales', 'desvios', 'extensiones', 'entradas']) for (const [k, v] of Object.entries(st[g] || {})) if (!k.startsWith('_')) all.push(...((v as any)?.pasos || []));
        const p = all.find((x) => x?.id === id && x.ruta);
        if (!p) return null;
        return new RegExp('^' + String(p.ruta).split('?')[0].replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{[^}]*\}/g, '[^/]+') + '/?$');
    } catch { return null; }
}
/**
 * AVANZAR SOLO un celular, pantalla por pantalla, hasta una pantalla (`until`), el final o donde se trabe.
 *
 * LA CORRIDA COMPLETA del plan (`opts`) le suma dos cosas, y las dos son de la CORRIDA, no de una pantalla:
 *   · `lender`: en el listado elige ESA entidad (por su nombre, con `chooseEntity`) en vez de tocar el botón principal. Si
 *     no está, PARA y dice cuáles había: elegir otra en silencio es justo el caso que tiene que saltar a la vista (F-162).
 *   · `follow`: cuando el asesor pasa a «continuá en tu celular», espera a que el traspaso abra el celular del cliente
 *     (`watchAdvisorHandoffs`) y sigue ahí. Sin esto la corrida se quedaba en el asesor, que ya no tiene nada que hacer.
 */
/** «Detener» mientras la corrida completa espera el traspaso (ahí ningún celular está avanzando). */
const followCancelledAt: Record<Lane, number> = perLane(() => 0);
/** La CORRIDA COMPLETA en curso o la última: si sigue, en qué celular va y por qué terminó (lo mira la franja del plan). */
type AutoRun = { active: boolean; device: DeviceId; why: string; startedAt: number; endedAt?: number };
const autoRuns: Record<Lane, AutoRun | null> = perLane(() => null);
const lastAdvanceWhy: Record<Lane, string> = perLane(() => '');
/** El error que la pantalla de un celular MUESTRA (la primera línea que lo parezca), para que el motivo de una corrida
 *  trabada diga lo que se ve y no «locator.click: Timeout». '' si no hay. */
async function screenError(id: DeviceId): Promise<string> {
    const txt = await deviceText(id).catch(() => '');
    return txt.split('\n').map((l) => l.trim()).find((l) => l.length < 160 && /error|no se pudo|no pudimos|fall[oó]|intenta(lo)? de nuevo|inténtalo|no encontramos una opci[oó]n/i.test(l)) ?? '';
}
/* EL DICTAMEN AL LLEGAR AL FINAL (2026-11-19): cuando un celular entra a una pantalla final (aprobada, cancelada,
 * rechazada) —tocando a mano o con «Hasta el final»—, la consola de su carril dice cómo terminó la solicitud y qué lo
 * sostiene: las centrales y con qué cuenta, lo que dejó en `logs` y lo que dice Loki (`pg request verdict`). Una vez por
 * solicitud. Antes eso eran tres consultas a mano. */
const verdictDone = new Set<string>();
setTerminalHook((id, ureq, screen) => {
    const t = (deviceTarget.get(id) || 'local') as Target;
    const key = `${t}:${ureq}`;
    if (verdictDone.has(key) || t === 'prod') return;
    verdictDone.add(key);
    // Un instante: la última transición de la base llega un poco después que la pantalla.
    setTimeout(() => {
        try {
            const v = requestVerdict(t, ureq);
            deviceLog(id, `◆ dictamen de la solicitud ${ureq} (${screen}):`);
            for (const line of v.verdict) deviceLog(id, `   · ${line}`);
            for (const e of v.loki.errors ?? []) deviceLog(id, `   ✗ Loki: ${e.slice(0, 180)}`);
        } catch (e) { deviceLog(id, `⚠ dictamen de ${ureq}: ${(e as Error).message.split('\n')[0]}`); }
    }, 2_500);
});

async function advanceAll(id: DeviceId, until: string | null, opts: { lender?: string; follow?: boolean } = {}): Promise<void> {
    if (advancing.has(id)) return;
    const run = { stop: false };
    advancing.set(id, run);
    const remote = (deviceTarget.get(id) || 'local') !== 'local';
    const target = until ? stepPattern(until) : null;
    const pathOf = (u?: string) => { try { return new URL(u || '').pathname; } catch { return ''; } };
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const whatFor = [until ? `hasta «${until}»` : 'hasta el final', opts.lender && `eligiendo «${opts.lender}»`, opts.follow && 'siguiendo al cliente'].filter(Boolean).join(', ');
    deviceLog(id, `⏩ avanzando ${whatFor}${remote ? ' (espera de ambiente remoto)' : ''}`);
    let why = 'llegó a 80 pasos';
    let stuck = 0, idle = 0, chosen = false, handoff = false, kycRetried = false, redictatedAt = '', kycSeenAt = 0, clickFills = 0;
    // EL DICTADO A LA LAMBDA SE RENUEVA JUSTO ANTES DE QUE SE CONSULTE. Vive en la memoria de un contenedor (F-139) y se
    // pierde en minutos: se dictó y se confirmó al abrir (16:32:50 UTC) y cuando el pipeline de KYC consultó Ágil Data,
    // tres minutos después, contestó su persona por defecto (JUAN CARLOS PEREZ GOMEZ) y la identidad no coincidió (qa,
    // 2026-10-21, 503886 y 503893). Lo que hace consultar es guardar los datos personales, o reintentar el pipeline.
    const redictate = async (when: string) => {
        const meta = deviceMeta.get(id);
        if (!remote || !meta?.order) return;
        const { COMPANY_LAMBDA } = await import('../pkg/risk-lambda.ts');
        if (!COMPANY_LAMBDA[meta.target]) return;
        const d = await dictateCompanyCase(meta.order, meta.target).catch((e) => ({ ok: false, detalle: (e as Error).message, burós: [] as string[] }));
        deviceLog(id, `${d.ok ? '◆' : '✗'} burós dictados otra vez ${when} (${d.detalle}): ${(d.burós ?? []).join(' · ')}`);
    };
    try {
        // 80 y no 40: cada espera sin botón también cuenta, y la del pipeline de KYC son hasta 30.
        for (let i = 0; i < 80; i++) {
            if (run.stop) { why = 'detenido a pedido'; break; }
            const state = deviceState(id);
            if (!state.open) { why = 'se cerró el celular'; break; }
            const here = pathOf(state.url);
            if (target && target.test(here)) { why = `llegó a «${until}»`; break; }
            if (TERMINAL_PATH.test(here)) { why = `llegó al final (${here.split('/').pop()})`; break; }
            // El traspaso: el asesor terminó su parte y el cliente sigue en su celular.
            if (opts.follow && roleOf(id) === 'advisor' && /\/merchant\/[^/]+\/\d+\/(?:continue|confirmation)(?:\/|$)/.test(here)) {
                handoff = true; why = 'el asesor terminó: la solicitud sigue en el celular del cliente'; break;
            }
            // El listado: la entidad del plan, una sola vez.
            if (opts.lender && !chosen && /\/lenders(?:\/|$)/.test(here)) {
                chosen = true;
                deviceLog(id, `▸ en el listado, buscando «${opts.lender}»…`);
                const c = await deviceChooseEntity(id, opts.lender);
                // Un listado VACÍO no es «no está»: la pantalla lo dice («No encontramos una opción para ti») y eso va primero.
                if (!c.ok) { const shown = await screenError(id); why = `${c.detail}${shown ? `: la pantalla dice «${shown}»` : ''}. Se veía: ${c.visibles.slice(0, 12).join(' · ') || 'nada'}`; break; }
                deviceLog(id, '▸ ' + c.detail);
                await sleep(remote ? 4_000 : 2_000);
                continue;
            }
            if (/\/kyc-processing(?:\/|$)/.test(here) && !kycSeenAt) kycSeenAt = Date.now();
            // También en local: el servicio de perfilamiento local tiene el mismo límite (2026-10-21, 467495: 429 y reintento).
            if (/\/personal-info(?:\/|$)/.test(here) && here + (state.url ?? '') !== redictatedAt) {
                redictatedAt = here + (state.url ?? '');
                // Y ANTES, LOS 30 S DEL PIPELINE: guardar arranca otra corrida, y si llega antes de 30 s de la primera el
                // servicio la rechaza (429), el wizard no reintenta y la consulta a la central se corre al reintento,
                // minutos después, con el dictado ya perdido. Con la espera, la central se consulta segundos después de
                // dictarla. No aplica al volver de una corrección (`resume=1`): ahí no se arranca otra, se la despierta.
                const wait = kycSeenAt && !/[?&]resume=1/.test(state.url ?? '') ? kycSeenAt + 32_000 - Date.now() : 0;
                if (wait > 0) { deviceLog(id, `⏳ ${Math.ceil(wait / 1000)} s antes de guardar: el pipeline de KYC no acepta otro arranque antes de 30 s del primero`); await sleep(wait); }
                await redictate('antes de guardar');
            }
            const r = await deviceAdvance(id, deviceOtp.get(id), remote ? 12_000 : 4_000);
            if (!r.ok) {
                // EL PIPELINE DE KYC (`kyc-processing`) puede quedar en «No pudimos verificar tu información» sin que nada esté
                // mal: la primera corrida pide los datos personales y TERMINA, y el arranque que sigue al formulario llega antes
                // de los 30 s que el servicio de perfilamiento exige entre arranques de la misma solicitud (429, «pipeline start
                // rate limited»). El wizard no reintenta: sondea la corrida vieja hasta agotar su ventana (120 s) y muestra el
                // error. Una persona que tarda más de 30 s en el formulario no lo ve; el panel, que lo llena en segundos, sí
                // (qa, 2026-10-21: 503873, 503875 y 503878). Se espera la ventana entera y se reintenta UNA vez, diciéndolo.
                const kyc = /\/kyc-processing(?:\/|$)/.test(here);
                if (kyc && !kycRetried && /no pudimos verificar/i.test(await deviceText(id).catch(() => ''))) {
                    kycRetried = true;
                    await redictate('antes de reintentar');
                    deviceLog(id, '⚠ el pipeline de KYC mostró «No pudimos verificar tu información»: el arranque después de los datos personales llegó antes de 30 s del primero y el servicio lo rechazó (429). Se reintenta una vez, como lo haría la persona');
                    const t = await deviceTap(id, 'Intentar nuevamente');
                    deviceLog(id, '▸ ' + t.detail);
                    idle = 0; await sleep(5_000); continue;
                }
                // Sin botón: puede ser una pantalla que avanza sola (procesando el pago, validando). Se le da tiempo.
                if (++idle > (kyc ? 30 : 8)) { const shown = await screenError(id); why = `se quedó en ${here}: ${shown ? `la pantalla dice «${shown}»` : r.detail}`; break; }
                await sleep(5_000); continue;
            }
            idle = 0;
            deviceLog(id, '▸ ' + r.detail);
            stuck = r.moved ? 0 : stuck + 1;
            if (r.moved) clickFills = 0;
            /* LA PRIMERA VEZ QUE UNA PANTALLA NO AVANZA, el relleno con CLICS REALES (el del caminador, `pkg/autofill-qr.ts`).
             * El autorrelleno del celular escribe desde adentro de la página, y los `Select` de Radix del formulario
             * adicional (departamento, ciudad, actividad económica) no abren así: Finandina se quedaba en
             * `dynamic-form/25` con tres «es requerido» (local, 2026-11-19, 468441). El caminador elige Bogotá como
             * residencia: con la primera opción salía Amazonas, fuera de las zonas de Finandina. */
            // Corre cada vez que no avanza (un formulario de dos páginas sigue en la misma ruta) y, si llenó algo, eso es
            // avanzar: no cuenta para el «no sale». Con tope, para que un campo que nunca valida no lo deje girando.
            // Los radios, «No» (como el caminador): las declaraciones PEP de Finandina son obligatorias.
            if (stuck >= 1 && clickFills < 6) {
                clickFills += 1;
                const page = devicePage(id);
                const facts = page ? await autofillByClicks(page, [], { hidratar: false, t: 3_000, preferirRadio: /^no$/i }).catch(() => [] as string[]) : [];
                if (facts.length) { deviceLog(id, `▸ rellenó con clics lo que faltaba: ${facts.join(' · ')}`); stuck = 0; }
            }
            if (stuck >= 3) {
                const shown = await screenError(id), asks = await deviceBlockers(id);
                why = `toca y no sale de ${pathOf(r.url)}: ${asks.length ? `la pantalla pide ${asks.join(' · ')}` : shown ? `la pantalla dice «${shown}»` : 'algo que el panel no sabe llenar'}`;
                break;
            }
            await sleep(remote ? 2_000 : 800);
        }
    } catch (e) {
        // Un toque que no llega (algo tapa el botón: un modal de error) tira acá; el motivo es lo que se ve.
        const shown = await screenError(id);
        const at = pathOf(deviceState(id).url);
        why = `se trabó en ${at}${shown ? `: la pantalla dice «${shown}»` : ''} (${(e as Error).message.split('\n')[0]})`;
    } finally {
        advancing.delete(id);
        lastAdvanceWhy[laneOf(id)] = why;
        const ar = autoRuns[laneOf(id)];
        if (ar?.active) ar.device = id;
        deviceLog(id, `⏹ ${why}`);
    }
    if (!handoff || run.stop) return;
    const client = inLane('client', laneOf(id));   // el de SU carril
    // Espera a que el traspaso abra el cliente (lo abre `watchAdvisorHandoffs`, que además le pone el bypass del OTP).
    const waitFrom = Date.now();
    for (let i = 0; i < 45 && !(deviceState(client).open && /\/self-service\//.test(deviceState(client).url ?? '')); i++) {
        if (followCancelledAt[laneOf(id)] > waitFrom) { deviceLog(panelOf(id), '⏹ detenido a pedido (esperando el traspaso)'); return; }
        await sleep(2_000);
    }
    if (!deviceState(client).open) { deviceLog(panelOf(id), '⏹ el celular del cliente no se abrió después del traspaso: la corrida para acá'); return; }
    deviceLog(panelOf(id), '⏩ la corrida sigue en el celular del cliente');
    const arc = autoRuns[laneOf(id)];
    if (arc?.active) arc.device = client;
    await advanceAll(client, until, { lender: chosen ? undefined : opts.lender });
}
// Celulares ABRIÉNDOSE: entre cerrar el anterior y abrir el nuevo no hay ninguno «abierto», y un precalentado
// que entrara justo ahí reiniciaría el wizard que el celular está por mostrar (pasó el 2026-10-06).
let devicesOpening = 0;
/* ── RETOMAR UN CELULAR DESPUÉS DE REINICIAR EL PANEL ──────────────────────────────────────────────────────────
 * Los celulares viven en el proceso del panel: al reiniciarlo se cerraban y se perdía dónde iba la corrida. Ahora cada
 * celular deja escrito en `.runs/devices-state.json` (fuera de git, sólo para el dueño de la máquina: lleva la sesión)
 * con qué se abrió —ambiente, comercio, caso, celular— y, en cada cambio de pantalla, la URL y su sesión. «Retomar» lo
 * abre ahí con esa sesión y le vuelve a poner lo que el panel le pone al abrirlo. Cerrar el celular o abrir otra
 * corrida borra lo guardado; reiniciar el panel no. */
const DEVICES_STATE = join(ROOT, '.runs', 'devices-state.json');
interface DeviceMeta { target: string; slug: string; channel: string; phone: string; order: any }
interface SavedDevice { meta: DeviceMeta; url: string; storage: DeviceSession | null; savedAt: string }
const deviceMeta = new Map<DeviceId, DeviceMeta>();
function readSaved(): Partial<Record<DeviceId, SavedDevice>> {
    try { return JSON.parse(readFileSync(DEVICES_STATE, 'utf8')); } catch { return {}; }
}
function writeSaved(all: Partial<Record<DeviceId, SavedDevice>>): void {
    try { mkdirSync(dirname(DEVICES_STATE), { recursive: true }); writeFileSync(DEVICES_STATE, JSON.stringify(all), { mode: 0o600 }); } catch { /* sin disco: no se retoma */ }
}
const saveTimers = new Map<DeviceId, NodeJS.Timeout>();
/** Anota con qué se abrió el celular y, desde ahí, dónde está en cada cambio de pantalla (con un respiro de 1 s). */
/** LOS TRASPASOS DEL ASESOR: al pasar a «continuá en tu celular» el cliente sigue en su teléfono, y con un agregador
 *  sigue en el portal de la entidad. Se arma al abrir el celular del asesor y otra vez al RETOMARLO después de
 *  reiniciar el panel: sin esto, «Retomar» lo dejaba donde estaba pero el cliente nunca se abría. */
function watchAdvisorHandoffs(t: string, slug: string, order: any, advisor: DeviceId = 'advisor'): void {
    // El cliente es el de SU carril: con dos corridas a la vez, el traspaso de una no abre el celular de la otra.
    const client = inLane('client', laneOf(advisor));
    let handedOff = '';
    const handOff = (u: string) => {
        const m = /^(https?:\/\/[^/]+)\/merchant\/([^/]+)\/(\d+)\/(?:continue|confirmation)(?:[?#]|$)/.exec(u);
        if (!m || handedOff === m[3]) return;
        handedOff = m[3];
        const link = `${m[1]}/self-service/${m[2]}/${m[3]}/confirmation`;
        deviceLog(panelOf(advisor), `traspaso asesor → cliente: la solicitud ${m[3]} sigue en el celular del cliente`);
        void (async () => {
            await releaseDevice(client);
            const phone = String(order?.phone || '').replace(/\D/g, '');
            if (phone && !sharedOtp(t)) {   // en la compartida el OTP sale por el servicio (`otpFromService`)
                const bp = await dbopsJson(['otp-bypass-add', phone], t);
                if (bp?.ok) deviceBypass.set(client, { target: t, puesto: bp.puesto });
            }
            await openDevice(client, link, { autofill: caseAutofill(order, t) })
                // ⚠ CON EL CELULAR: fuera de local, `rescueIdentity` sólo aprueba la identidad si lo recibe (es el del bypass), y sin
                // él el cliente se quedaba en la selfie de `identity-validation`, que el celular del panel no puede hacer (qa, 2026-10-21).
                .then(() => { rescueIdentity(client, t, phone); rescueDownPayment(client, t, phone); watchFrontExceptions(client, t); watchCategories(client, t); otpFromService(client, t, phone); })
                .catch((e) => deviceLog(client, '✗ el traspaso no abrió: ' + (e as Error).message.split('\n')[0]));
        })();
    };
    watchNavigation(advisor, handOff);
    // Al retomar, el asesor puede haber quedado YA en «continuá en tu celular»: esa navegación pasó antes de mirar.
    // Si el celular del cliente está abierto (se retomó por su lado), no se lo pisa.
    const now = deviceState(advisor).url ?? '';
    if (!deviceState(client).open) handOff(now);
    else if (/\/merchant\/[^/]+\/\d+\/(?:continue|confirmation)/.test(now)) handedOff = /\/merchant\/[^/]+\/(\d+)\//.exec(now)?.[1] ?? '';
    // EL TRASPASO DE UN AGREGADOR (Meddipay, Sistecrédito…): no navega. Sobre el listado aparece un modal
    // («el cliente debe continuar en su celular… <Entidad> ha enviado al cliente un enlace») y el cliente
    // sigue en el portal de la entidad por el link de WhatsApp. Se mira el texto del asesor mientras está
    // en `/lenders` y, al verlo, el celular del cliente abre el portal SIMULADO de esa entidad.
    const openedAt = deviceOpenedAt(advisor);
    let aggregatorDone = false;
    const aggregatorPoll = setInterval(async () => {
        if (deviceOpenedAt(advisor) !== openedAt) { clearInterval(aggregatorPoll); return; }
        if (aggregatorDone || handedOff) return;
        const st = deviceState(advisor);
        if (!/\/lenders(?:[?#]|$)/.test(st.url ?? '')) return;
        const text = await deviceText(advisor);
        // El nombre: las palabras con MAYÚSCULA pegadas a «ha enviado» («Meddipay», «Sistecrédito»).
        const m = /([A-ZÁÉÍÓÚÑ][\wÁÉÍÓÚáéíóúÑñ-]*(?: [A-ZÁÉÍÓÚÑ][\wÁÉÍÓÚáéíóúÑñ-]*)*) ha enviado al cliente un enlace/.exec(text)
            || (/el cliente debe continuar el proceso en su celular/i.test(text) ? [text, ''] : null);
        if (!m) return;
        aggregatorDone = true;
        const lender = (m[1] || '').trim();
        const amount = String(order?.amount || '').replace(/\D/g, '') || '2000000';
        const link = `http://localhost:${PORT}/mock-bank?lender=${encodeURIComponent(lender || 'la entidad')}&monto=${amount}&comercio=${encodeURIComponent(slug)}`;
        const ur = Number(/\/merchant\/[^/]+\/(\d+)\/lenders/.exec(st.url ?? '')?.[1] || 0);
        await releaseDevice(client);
        deviceLog(panelOf(advisor), `traspaso del agregador ${lender || ''}: el cliente sigue en el portal de la entidad (simulado)`);
        await openDevice(client, link).catch((e) => deviceLog(client, '✗ el portal no abrió: ' + (e as Error).message.split('\n')[0]));
        setNote(client, `portal SIMULADO de ${lender || 'la entidad'}: el link que le llega al cliente por WhatsApp (en local no hay entidad real)`);
        // AL TERMINAR EN EL PORTAL, LA ENTIDAD LE AVISA AL BACKEND: el webhook simulado de esa entidad, con
        // «aprueba». Es lo que saca al asesor de «Estamos esperando la confirmación de la entidad». Sólo
        // en local (el receptor es el monolito de esta máquina); se anota en los dos celulares.
        if (t !== 'local' || !ur) return;
        const clientAt = deviceOpenedAt(client);
        const approvedPoll = setInterval(async () => {
            if (deviceOpenedAt(client) !== clientAt) { clearInterval(approvedPoll); return; }
            if (!/tu financiaci[óo]n fue aprobada/i.test(await deviceText(client))) return;
            clearInterval(approvedPoll);
            const chosen = await dbopsJson(['lender-de', String(ur)], t);
            const r = chosen?.id ? await fireEntityWebhook(ur, Number(chosen.id), 'aprueba')
                : { ok: false, detalle: `la solicitud ${ur} no tiene entidad elegida` };
            const note = r.ok
                ? `portal SIMULADO de ${lender || 'la entidad'} · webhook SIMULADO enviado: ${chosen?.name || 'la entidad'} aprobó la solicitud ${ur}`
                : `portal SIMULADO de ${lender || 'la entidad'} · el webhook no salió: ${r.detalle}`;
            deviceNotes.set(client, note);
            setNote(advisor, note.replace(/^portal SIMULADO de [^·]+· /, ''));
            // El AVISO AL ASESOR: la entidad le confirma por socket (`LenderConfirmed`) y recién ahí sale de
            // «Estamos esperando la confirmación de la entidad». En local ese socket no llega (el monolito
            // viejo emite al log), así que se lo entrega el gancho que el wizard expone en desarrollo.
            if (r.ok) {
                const delivered = await deviceEval(advisor, (p: unknown) => {
                    const w = window as unknown as { __triggerLenderConfirmation?: (p: unknown) => void };
                    if (!w.__triggerLenderConfirmation) return false;
                    w.__triggerLenderConfirmation(p);
                    return true;
                }, (r as any).confirmation ?? {});
                if (delivered) deviceLog(advisor, `◆ aviso de la entidad entregado («${(r as any).confirmation?.title ?? 'confirmación'}»): sale de «Estamos esperando la confirmación»`);
                if (!delivered) setNote(advisor, note.replace(/^portal SIMULADO de [^·]+· /, '') + ' · el aviso al asesor no se pudo entregar: el wizard no expone `__triggerLenderConfirmation` (sólo en desarrollo)');
            }
        }, 2000);
    }, 2000);
}

function rememberDevice(id: DeviceId, meta: DeviceMeta): void {
    deviceMeta.set(id, meta);
    const save = () => {
        clearTimeout(saveTimers.get(id));
        saveTimers.set(id, setTimeout(async () => {
            const st = deviceState(id);
            if (!st.open || deviceMeta.get(id) !== meta || !st.url || st.url === 'about:blank') return;
            const all = readSaved();
            all[id] = { meta, url: st.url, storage: await deviceStorage(id), savedAt: new Date().toISOString() };
            writeSaved(all);
        }, 1000));
    };
    watchNavigation(id, save);
    save();
}
function forgetDevice(id: DeviceId): void {
    deviceMeta.delete(id);
    clearTimeout(saveTimers.get(id));
    const all = readSaved();
    if (all[id]) { delete all[id]; writeSaved(all); }
}

async function releaseDevice(id: DeviceId): Promise<void> {
    prodPhones.delete(id);
    forgetDevice(id);
    await closeDevice(id);
    deviceNotes.delete(id);
    const b = deviceBypass.get(id);
    deviceBypass.delete(id);
    if (b) await dbopsJson(['otp-bypass-restore', JSON.stringify(b.puesto)], b.target);
}

/**
 * POR QUÉ TERMINÓ ASÍ — el post-mortem de los LOGS, anclado a la solicitud de esta corrida.
 *
 * La comprobación de BD dice QUÉ quedó; esto dice POR QUÉ. Una regla que excluyó una entidad no mueve
 * ningún estado, así que es invisible para la foto de la base: sólo está en los logs.
 *
 * ⚠ VA COMO PROCESO HIJO, no importando `pkg/loki.ts`, y no es capricho: ese módulo resuelve `TARGET` al
 * EVALUARSE, así que un import ataría el forense al target con que arrancó el panel y no al de la corrida
 * — que es **F-187** con otra ropa. Un hijo con `envFor(target)` es lo mismo que ya hace `dbopsJson`, y
 * además imprime EXACTAMENTE lo que verías por consola, porque es literalmente el mismo comando.
 *
 * ⚠ Y PostHog NO se consulta acá aunque esté disponible. Su forense sondea la ingesta en tandas de 15 s
 * hasta estabilizar (`pkg/posthog.ts`: «la ingesta tarda, y no un poco»), y el panel no marca la corrida
 * como terminada hasta que el cierre vuelve — o sea que bloquearía el arranque de la siguiente por
 * minutos. Se resuelve diciendo la verdad: en local y dev se imprime POR QUÉ no hay nada que mirar, y en
 * qa/staging se deja el comando listo con el uReq y la hora ya puestos.
 */
function logsForensic(ureq: number | string, target: string): Promise<string> {
    return new Promise((ok) => {
        execFile('node', ['dev/loki-trace.ts', String(ureq)],
            { cwd: ROOT, env: envFor(target), timeout: 60_000, maxBuffer: 4 * 1024 * 1024 },
            (err, stdout, stderr) => {
                const txt = String(stdout || '').trim() || String(stderr || '').trim();
                // `loki-trace` sale ≠0 cuando no pudo MIRAR (sin anclas, sin acceso). Eso no es un fallo
                // del cierre y su texto ya explica el motivo: se muestra igual.
                ok(txt || (err ? `  ▸ (el forense de logs no devolvió nada: ${err.message.slice(0, 120)})` : ''));
            });
    });
}

/** Lo que el panel puede decir de PostHog sin bloquearse esperando la ingesta. */
function postHogHint(ureq: number | string, target: string, since: Date): string {
    // Se replica el motivo en vez de importar `whyNot`, por lo mismo que arriba: importar ataría el
    // target. Son dos casos y están medidos — `pkg/posthog.ts` los documenta con su fecha.
    if (target === 'local') return '  ▸ PostHog: no hay nada que mirar — el front local no escribe (APP_ENV=local apaga getServerPostHog)';
    if (target === 'dev') return '  ▸ PostHog: no hay nada que mirar — el target dev sirve el front LOCAL, que tampoco escribe';
    return `  ▸ PostHog: disponible, pero su ingesta tarda minutos y bloquearía este cierre.\n`
        + `  ▸   make harness-posthog UREQ=${ureq} TARGET=${target} WINDOW=1d`;
}

// hash de la SUCURSAL que usa el LAUNCH para un slug (de .flows.json, igual que bin/advisor). Es ese branch
// el que hay que togglear — NO el de `dbops list` (que puede devolver otra sucursal del mismo comercio).
/**
 * El hash de la sucursal de un comercio EN ESTE AMBIENTE.
 *
 * ⚠ EL HASH NO ES EL MISMO EN TODOS LADOS, y darlo por único hacía que la card mintiera. Una sucursal
 * es una fila con su propio hash en cada base, así que un comercio que se sembró a mano en local
 * —Perú es el caso— tiene ahí un hash que en `qa` no existe: la card decía «no está en qa» cuando el
 * comercio sí está, sólo que con otro hash. Y el que se equivoca no es sólo la card: el launch usa
 * este mismo valor.
 *
 * Por eso el registro guarda la sucursal POR BASE (`pkg/flows.ts`): local, la compartida (dev, qa y staging) y prod.
 *
 *     "comercio-pruebas-peru": { "bases": { "local": { "branch": "50e007e4" }, "shared": { "branch": "a8221e67" } } }
 */
/* LA COLA REAL DEL BACKEND LOCAL, sólo para la cuota inicial vieja (`bin/queue-local`). Con la cola en `sync`, el cobro
 * viejo (`initial-fee-payment`) se consulta a sí mismo sin fin y da 500; con Redis y un worker anda como en producción.
 * Se prende al abrir un celular de un comercio con `initial_fee` y se apaga con el siguiente que no lo tiene, o al
 * cerrar el panel. Devuelve qué hizo, para la consola (vacío si no cambió nada). */
let queueOnByPanel = false;
function queueLocal(action: 'on' | 'off'): Promise<string> {
    return new Promise((ok) => execFile(join(ROOT, 'bin', 'queue-local'), [action], { timeout: 20_000 },
        (_e, out, err) => ok(String(out || err || '').trim().split('\n')[0])));
}
async function queueForMerchant(slug: string, t: string): Promise<string> {
    if (t !== 'local') return '';
    const hash = branchHashForSlug(slug, t);
    const flags = hash ? await dbopsJson(['merchant-flags', hash], t) : null;
    const want = !!flags?.flags?.initial_fee;
    if (want === queueOnByPanel) return '';
    const out = await queueLocal(want ? 'on' : 'off');
    queueOnByPanel = want && out.startsWith('✓');
    return want ? `cuota inicial vieja prendida en el comercio → ${out}` : `cola del backend local de vuelta a sync → ${out}`;
}

function branchHashForSlug(slug: string, target = 'local'): string {
    // Por `pkg/flows.ts`: la sucursal de la BASE de este ambiente (formato nuevo, por base, o el viejo, `por_target`).
    const h = branchFor(slug, target);
    if (h) return h;
    // Un hash de sucursal suelto (de la terminal o de un enlace viejo) se corre tal cual, sin estar en el registro.
    const s = slug.trim().toLowerCase();
    return /^[0-9a-f]{8}$/.test(s) ? s : '';
}

/**
 * ¿Esta corrida va contra un MOCK de pre-aprobados? Ya no, en ningún target: el mock (:8095) se borró el 2026-12-17 y
 * la preaprobación la contesta el pre-approvals-service de verdad (:8086 en local), que le pregunta a Mimic. Queda la
 * función para que el panel siga recibiendo `mockPA: false` y esconda el selector de estado por entidad, que no
 * movería nada contra el servicio real.
 */
function usesMockPA(_target: string): Promise<boolean> {
    return Promise.resolve(false);
}

/**
 * URL del front DESPLEGADO del target, por la MISMA cadena que usa `bin/advisor` (envget). Cadena vacía =
 * ese target no tiene deploy configurado (su E2E_BASE_URL apunta a localhost), así que la opción "del
 * ambiente" NO existe para él y el panel la deshabilita: una perilla que no mueve nada es peor que no
 * tenerla. Se resuelve por la cadena y no con una lista de targets: el día que
 * `dev` tenga front desplegado, ponerlo en `.env.dev` alcanza para que la opción aparezca sola.
 */
function environmentFront(target: string): Promise<string> {
    return new Promise((ok) => {
        execFile('node', ['bin/env-get.ts', 'E2E_BASE_URL', 'http://localhost:5174'],
            { cwd: ROOT, env: envFor(target), timeout: 10000 },
            (err, out) => {
                const v = err ? '' : String(out || '').trim();
                ok(/^https?:\/\/(localhost|127\.0\.0\.1)([:/]|$)/.test(v) ? '' : v);
            });
    });
}

// ── Sesión Cognito precargada (pre-login) ──────────────────────────────────────────────────────────
// Chequeo REAL de validez por target (bin/session-check.ts pega a una ruta autenticada del front) +
// pre-login headless (dev/warm-session.spec.ts) que deja el cache listo. Objetivo: que ninguna corrida
// tenga que loguear — y por lo tanto no pase por /solicitar (F-66).
const sessionStatusCache = new Map<string, { at: number; data: any }>();
const SESSION_STATUS_TTL = 60_000;   // el chequeo real es una request de red → no repetir en cada render
let warming: string | null = null;   // target del pre-login en curso (uno a la vez, y no durante una corrida)
let prebooting = false;              // precalentado del wizard en curso (uno a la vez)
/* Los grupos de procesos que lanzó ESTE panel con `detached` (corridas y precalentados). El wizard de :5174 que levanta
   `bin/advisor` queda en ese grupo y vive después de la corrida a propósito (la siguiente lo reusa tibio), pero no después
   del panel: ~1 GB que seguía días (informe de rendimiento, 2026-12-17). Al apagarse, el panel baja el wizard sólo si su
   grupo es uno de éstos; el que levantó otra sesión por consola no se toca. */
const ownGroups = new Set<number>();
function stopOwnWizard() {
    try {
        const pid = execFileSync('lsof', ['-sTCP:LISTEN', '-ti:5174'], { timeout: 3000, encoding: 'utf8' }).trim().split('\n')[0];
        if (!pid) return;
        const pgid = Number(execFileSync('ps', ['-o', 'pgid=', '-p', pid], { timeout: 3000, encoding: 'utf8' }).trim());
        if (pgid > 1 && ownGroups.has(pgid)) process.kill(-pgid, 'SIGTERM');
    } catch { /* sin wizard arriba, o ya se fue */ }
}

function sessionCheck(target: string, account?: string): Promise<any> {
    return new Promise((ok) => {
        execFile('node', ['bin/session-check.ts'], { cwd: ROOT, env: { ...envFor(target), ...accountEnv(account) }, timeout: 20000 }, (err, stdout) => {
            const line = String(stdout || '').trim().split('\n').filter(Boolean).pop() || '';
            try { ok(JSON.parse(line)); }
            catch { ok({ target, status: 'unreachable', detail: err ? 'el chequeo falló' : 'salida no-JSON' }); }
        });
    });
}

// Pre-login HEADLESS: corre dev/warm-session.spec.ts (cognitoLogin + persistCognitoState). Resuelve al
// terminar (el panel muestra el loader mientras). Uno a la vez, y NO mientras hay una corrida (un browser a la vez).
function runWarm(target: string, account?: string): Promise<{ ok: boolean; detail: string }> {
    return new Promise((ok) => {
        if (current && !current.done) return ok({ ok: false, detail: 'hay una corrida activa; detenela antes de autenticar' });
        if (warming) return ok({ ok: false, detail: `ya hay una autenticación en curso (${warming})` });
        warming = target;
        // HEADLESS en los tres targets. Hubo un desvío "staging necesita headed porque su Managed Login
        // bloquea la automatización" — FALSO: el warm nunca esperaba el login (el regex del host matcheaba
        // el `redirect_uri` del query en la propia página del password) y el veredicto "colgado" era un
        // auth en vuelo abandonado a los 0s. Con la espera real (pkg/cognito.ts) headless completa. F-66.
        const child = spawn('npx', ['playwright', 'test', 'dev/warm-session.spec.ts', '--project=chromium', '--reporter=line'],
            { cwd: ROOT, env: { ...envFor(target), ...accountEnv(account) } });
        let out = '';
        const cap = (b: Buffer) => { out += b.toString(); };
        child.stdout?.on('data', cap); child.stderr?.on('data', cap);
        child.on('close', (code) => {
            warming = null;
            sessionStatusCache.delete(`${target}|${account ?? ''}`);   // el estado cambió → forzar re-chequeo
            const okWarm = code === 0 && /WARM_OK/.test(out);
            let detail = 'sesión guardada';
            if (!okWarm) {
                if (/requiere credenciales|\bskipped\b/i.test(out)) detail = account ? 'falta ALLIED_TEST_ADVISOR_PASSWORD en connectors/.env.<ambiente>' : 'falta el asesor de prueba del comercio';
                else if (/MFA|captcha|no volvió al wizard|Cognito/i.test(out)) detail = 'el login no volvió al wizard (¿credenciales o MFA/captcha?)';
                else detail = `el pre-login terminó con código ${code}`;
            }
            ok({ ok: okWarm, detail });
        });
    });
}

// Pre-login al ARRANCAR el panel (npm run dev): chequea las 3 sesiones y warmea (headless) las que estén
// SIN sesión pero con el front ALCANZABLE. Best-effort y NO bloqueante — el panel ya está escuchando.
//   · staging = el deploy (casi siempre alcanzable) → se warmea si hay credenciales en .env.staging.
//   · dev/local necesitan el :5174 arriba: al arrancar suelen dar 'unreachable' y se SALTAN (a esos los
//     warmea el poll cuando levantás el wizard). dev y local COMPARTEN sesión (SESSION_KEY local→dev),
//     así que warmear 'dev' cubre a los dos y 'local' no se warmea aparte.
// Reemplaza el hack `make login & node panel/server.ts`: make login (sin arg) es SOLO lectura (no warmea),
// y encadenar por shell no respeta el single-flight `warming` ni sabe qué targets son warmeable-s.
async function bootPrewarm(): Promise<void> {
    // El asesor es el de PRUEBA DE CADA COMERCIO (`c<hash>-fake@`): no hay una cuenta que precalentar al arrancar. La
    // sesión se mira al elegir el comercio y el login lo hace la corrida (o el celular del asesor).
    console.log('  🔐 asesor: el de prueba de cada comercio — la sesión se resuelve al elegirlo');
}

// ── Permiso del asesor al COMERCIO (el paso "comercio" del funnel) ─────────────────────────────────
// El funnel del panel dispara cada cosa cuando el usuario la elige: ambiente → sesión (dots) ·
// comercio → ESTE assign · lanzar → solo scrub + seed + navegador. Antes el assign corría adentro del
// launch (load-permiso de bin/advisor) y era parte de la espera; bin/advisor lo sigue verificando al
// lanzar (whois), pero como el panel ya asignó, le da "ya en <comercio> — sin write" y no re-escribe.

/**
 * El asesor de prueba del COMERCIO (`c<hash>-fake@`, tarea #98): con él entran el panel y sus corridas, no con
 * una cuenta de persona. Lo lee `dbops test-advisor` de la base del ambiente; se cachea unos minutos por
 * sucursal porque el panel lo pregunta al elegir, al chequear la sesión y al lanzar.
 */
interface TestAdvisorInfo { ok: boolean; email?: string; sub?: string; motivo?: string }
const testAdvisorCache = new Map<string, { at: number; data: TestAdvisorInfo }>();
const catalogCache = new Map<string, { at: number; rows: any[] }>();
/** La URL del front de un ambiente (`E2E_BASE_URL` por la cadena de `.env`). Se lee una vez por ambiente y queda:
 *  era un `node` por apertura de celular (~0,2 s) para un valor que no cambia mientras el panel corre. */
const frontCache = new Map<string, Promise<string>>();
function frontFor(target: string): Promise<string> {
    if (!frontCache.has(target)) frontCache.set(target, new Promise<string>((ok) => execFile('node', ['bin/env-get.ts', 'E2E_BASE_URL', 'http://localhost:5174'],
        { cwd: ROOT, env: envFor(target), timeout: 10000 }, (err, out) => ok(err ? 'http://localhost:5174' : String(out || '').trim()))));
    return frontCache.get(target)!;
}
async function testAdvisorFor(slug: string, target: string): Promise<TestAdvisorInfo> {
    const hash = branchHashForSlug(slug, target) || slug;
    if (!hash) return { ok: false, motivo: 'no hay comercio elegido' };
    const key = `${target}|${hash}`;
    const c = testAdvisorCache.get(key);
    if (c && Date.now() - c.at < 5 * 60_000) return c.data;
    const r = await dbopsJson(['test-advisor', hash], target);
    // ⚠ Un fallo de LECTURA (sin VPN, base caída) no se guarda: quedaba 5 minutos aunque la VPN ya hubiera vuelto
    // (2026-10-09). Sólo se guarda lo que la base contestó, sea «hay asesor» o «no hay».
    if (!r) return { ok: false, motivo: `no pude leer el asesor de prueba en ${target} (¿VPN de dev?)` };
    const data: TestAdvisorInfo = { ok: !!r.ok, email: r.email, sub: r.sub || undefined, motivo: r.motivo };
    testAdvisorCache.set(key, { at: Date.now(), data });
    return data;
}
/**
 * LA SUCURSAL DEL CANAL ASESOR. Fuera de local se entra como CUALQUIERA que abre originaciones con el asesor de
 * prueba del comercio: en SU sucursal falsa —la del correo, `c<sucursal>-fake@`— y sin reasignarlo, porque la base
 * es la del equipo (2026-10-06). En local, la del catálogo (ahí se asigna, la base es tuya). ⚠ La falsa tiene sus
 * propias entidades, no las de la principal: el panel muestra ésas para no anunciar un listado que no va a salir.
 * Es lo mismo que decide `bin/advisor` en «load-permiso».
 */
async function advisorBranch(slug: string, target: string): Promise<string> {
    const hash = branchHashForSlug(slug, target);
    if (target === 'local' || !hash) return hash;
    const advisor = await testAdvisorFor(slug, target);
    return /^c([0-9a-f]{8})-fake@/.exec(advisor.email || '')?.[1] || hash;
}
/** El env de un proceso que entra como el asesor de prueba del comercio (lo leen `pkg/config.ts` y `pkg/cognito.ts`). */
const accountEnv = (account?: string): NodeJS.ProcessEnv => (account ? { E2E_ADVISOR_ACCOUNT: account } : {});

// asignaciones ya confirmadas en esta sesión del panel (target|hash) — evita re-consultar en cada click.
// Si otra corrida reasigna por afuera, bin/advisor lo corrige al lanzar (es la verificación autoritativa).
const assignOk = new Set<string>();

async function ensureAssign(slug: string, target: string): Promise<{ ok: boolean; already?: boolean; detail: string }> {
    const hash = await advisorBranch(slug, target);
    if (!hash) return { ok: false, detail: `no sé el hash de la sucursal de '${slug}'` };
    const key = `${target}|${hash}`;
    if (assignOk.has(key)) return { ok: true, already: true, detail: 'permiso ya confirmado' };

    // ⚠ UN ASESOR ESTÁ EN UNA SOLA SUCURSAL A LA VEZ, así que este cache no puede acumular hashes del
    // mismo target: recordar «ya asigné a A» **y** «ya asigné a B» hace que volver a A conteste «permiso
    // ya confirmado» SIN escribir, y el asesor se queda en B. El panel muestra A, habilita Lanzar y la
    // corrida pega contra B — que es el modo de falla más caro de esta herramienta, porque la evidencia
    // sale con el nombre del comercio equivocado. Medido el 2026-09-18 alternando sucursales de Motai:
    // PRINCIPAL → Boyacá → PRINCIPAL dejó al asesor en Boyacá.
    // Se vuelve trivialmente correcto si el cache guarda A LO SUMO UNA sucursal por target.
    const remember = () => {
        for (const k of [...assignOk]) if (k.startsWith(`${target}|`)) assignOk.delete(k);
        assignOk.add(key);
    };
    const advisor = await testAdvisorFor(slug, target);
    const sub = advisor.sub;
    if (!advisor.ok || !sub) return { ok: false, detail: `sin asesor de prueba en ${target}: ${advisor.motivo || 'el comercio no tiene c<hash>-fake@'}` };
    const cur = await dbopsJson(['whois', sub], target);
    const where = cur?.matches?.[0]?.allied_branch_hash;
    if (where === hash) {
        remember();
        return { ok: true, already: true, detail: 'el asesor ya estaba en esta sucursal — sin write' };
    }
    // ⛔ ELEGIR un comercio no mueve al asesor FUERA DE LOCAL: la base es la del equipo y la cuenta `c<hash>-fake@`
    // la usan otros (2026-10-06: así quedó la de Pullman fuera de su sucursal). Sólo se avisa dónde está; el que
    // lo asigna, si hace falta, es lanzar la corrida (`bin/advisor`, «load-permiso»), que es una acción explícita.
    if (target !== 'local') {
        return { ok: true, already: true, detail: `el asesor está en ${where || 'ninguna sucursal'}, no en su sucursal falsa ${hash}: alguien lo movió. Fuera de local no se toca` };
    }
    const r = await dbopsJson(['assign', sub, slug, hash, sub], target);
    if (!r || r.error) return { ok: false, detail: r?.error || 'el assign falló (mirá la consola del panel)' };
    remember();
    return { ok: true, detail: `asesor asignado a la sucursal ${hash}` };
}

/** Qué front va a abrir la corrida, en una línea, ya resuelto el switch (`auto` = lo que diga el target). */
async function frontLabel(target: string, front: string): Promise<string> {
    const envName = await environmentFront(target);
    const isLocal = front === 'local' || (front !== 'ambiente' && !envName);
    return isLocal
        ? `LOCAL :5174 — Vite sobre tu working copy del monorepo, contra el backend de ${target}`
        : `DEL AMBIENTE ${envName || '(sin URL configurada)'} — build desplegado: tus cambios locales NO se ven`;
}

/**
 * LOS CANALES QUE UN COMERCIO DECLARA (`channels` en su entrada de `.flows.json`; el formato viejo decía `canales`). La base no sabe decir que un comercio
 * se vende SÓLO por tienda —Refurbi es ecommerce y su tipo es «Pequeño» como cualquiera—, y sin esto el panel le
 * ofrecía el canal Asesor: se probó y el wizard no tiene camino para eso (2026-10-13). Si el comercio declara, el panel
 * se queda con la intersección; si no declara, con lo que mide de la base.
 */
function declaredChannels(slug: string): string[] | null {
    const c = readFlows().merchants[slug]?.channels;
    return Array.isArray(c) && c.length ? c.map(String) : null;
}
function declaredChannelsByHash(hash: string, target: string): string[] | null {
    for (const slug of Object.keys(readFlows().merchants)) if (branchHashForSlug(slug, target) === hash) { const d = declaredChannels(slug); if (d) return d; }
    return null;
}
// `readFlows` y `writeFlows` vienen de `pkg/flows.ts`: el registro en el formato nuevo (por base), que entiende el viejo.

// lanza `bin/advisor <slug>` en MODO MANUAL (sin `auto` → no auto-rellena; vos manejás desde monto) con
// E2E_INJECT=1 (inyecta el buró invisible al llegar a personal-info) + el perfil por env, contra el target.
interface Profile { income?: number; score?: number; name?: string; documentType?: string; document?: string; gender?: string; age?: number; negatives?: number; consulted?: number; delinquencies?: number; categories?: string; occupation?: string; dob?: string; expeditionDate?: string; email?: string; }

// RASTRO de la corrida: vuelca TODO lo que elegiste en el panel al log, para que quede registro de con qué
// configuración corriste (antes solo salía el perfil, como un JSON crudo, y los selects de pre-aprobación y
// el ON/OFF de lenders no aparecían en ningún lado).
async function runHeader(slug: string, p: Profile, t: string, inject: boolean, step: string, amt: number, paDelay: number, channel = 'asesor', front = 'auto'): Promise<string> {
    const money = (n: number) => `$${n.toLocaleString('es-CO')}`;
    const row = (k: string, v: string) => `   ${k.padEnd(13)}${v}`;
    const L: string[] = [
        `▶ CORRIDA · ${slug} (${t})`,
        row('canal', channel === 'ecommerce'
            ? 'ECOMMERCE — entra por URL base64 de la tienda (sin asesor)'
            : channel === 'auto'
            ? 'AUTO — tienda con fecha de expedición: sólo el código, la cascada corre sola (/auto/…)'
            : channel === 'qr'
            ? 'QR — caja de un comercio Corbeta, autogestión pura (sin asesor y SIN marketplace)'
            : channel === 'autogestion'
            ? 'AUTOGESTIÓN — el cliente entra solo por /self-service (sin login, un solo dispositivo)'
            : 'ASESOR — login Cognito + wizard en /merchant'),
        row('modo', inject ? 'SINTÉTICO — inyecta el buró (salta la consulta real)' : 'REAL — consulta el buró de verdad, sin inyección'),
        // Qué FRONT se abre. Va en el rastro porque es lo primero que se pierde de vista al probar un
        // cambio del front: si corriste contra el desplegado, tus cambios locales no estaban ahí.
        row('front', await frontLabel(t, front)),
        row('saltar a', step === 'monto' ? 'monto (manejás todo vos)' : step),
        row('monto', money(amt)),
        row('espera PA', paDelay ? `${paDelay}ms (para ver el loader de las cards)` : 'sin espera'),
    ];
    if (inject) {
        L.push(row('identidad', `${p.documentType || 'CC'} ${p.document || '(auto)'} · ${p.name || 'SYNTH TEST USER'} · ${p.gender || 'M'} · ${p.age ?? 35} años`));
        // ⚠ ESTA LÍNEA LA INYECCIÓN SÍ LA ESCRIBE — Y AGILDATA LA PISA DESPUÉS. Es F-218.
        //
        // `synthFill` escribe ocupación (field 29) e ingreso (field 87) al CARGAR personal-info. Pero
        // `AgildataService` corre al ENVIARLO, dentro de `storePersonalInfo`, y cierra llamando a
        // `storeLaboralInformation(...)` con lo que devolvió el proveedor: `employed ? 'Empleado' :
        // (self_employed ? 'Independiente' : 'Desempleado')` y `approximate_real_salary`. O sea que
        // reemplaza los dos campos, y también `user_summaries.agildata`.
        //
        // Medido el 2026-09-15 contra qa (Pullman, solicitud 502341): la inyección puso
        // «Empleado · 2.500.000» a las 18:36:57 y a las 18:37:03 los campos decían «Desempleado · 0»,
        // con el log diciendo «Agildata: lambda mock responded, status 200». Tres segundos después el
        // listado evaluó ESOS valores: las tres entidades exigen ocupación ∈ {Empleado, Pensionado,
        // Independiente} —las dos rt=2 además ingreso ≥ 1.000.000—, así que rechazó las tres y el
        // cliente vio UNA. Parecía un filtro del canal ecommerce y no lo era.
        //
        // ⚠ En este ambiente la central la atiende Mimic, y para una cédula que no le
        // dictaste devuelve una persona sin empleo y sin ingreso. El arreglo de fondo es dictarle la
        // respuesta a esa cédula; el runner ahora además REPONE los dos campos en cuanto Agildata
        // contesta, y lo dice en el rastro.
        L.push(row('empleo', `${p.occupation || 'Empleado'} · ingreso ${money(p.income ?? 0)}`
            + `\n${' '.repeat(16)}↑ se inyecta, pero Agildata lo PISA al enviar personal-info (F-218): en`
            + `\n${' '.repeat(16)}  este ambiente contesta Mimic y para una cédula sin dictar`
            + `\n${' '.repeat(16)}  devuelve «Desempleado · 0». El runner lo repone y lo avisa — y las`
            + `\n${' '.repeat(16)}  reglas duras evalúan esto, así que sin reponerlo el listado sale corto.`));
        L.push(row('buró', p.documentType === 'PEP' ? 'sin buró (PEP)' : `score ${p.score ?? '-'} · negativos ${p.negatives ?? 0} · mora ${p.delinquencies ?? p.negatives ?? 0} · consultas ${p.consulted ?? 0}`));
        if (p.email) L.push(row('email', p.email));
    }
    // Pre-aprobación por lender: lo que devolverá el mock. Los que no tocaste van 'aprobado' por defecto.
    let pa: Record<string, string> = {};
    try { pa = JSON.parse(readFileSync(PA_STATUS_FILE, 'utf8')); } catch { /* sin archivo = todo aprobado */ }
    // Nombre de cada lender + su ON/OFF, para que el rastro se lea sin tener que traducir ids.
    const hash = branchHashForSlug(slug, t);
    const lenders = hash ? ((await dbopsJson(['lenders-for', hash], t)) as Array<{ id: number; name: string; rt: number; lender_status: number }> | null) : null;
    const IS: Record<string, string> = { approved: 'aprobado', rejected: 'rechazado', pending: 'pendiente' };
    if (Array.isArray(lenders) && lenders.length) {
        const desc = lenders.map((l) => {
            const on = Number(l.lender_status) === 1;
            // rt0 no consulta el MS de pre-aprobados → el selector del panel no aplica.
            const st = Number(l.rt) !== 0 ? (IS[pa[String(l.id)]] ?? 'aprobado (default)') : 'sin pre-aprobación (rt0)';
            return `${l.name} #${l.id} rt${l.rt} → ${on ? st : 'APAGADO (no va a listar)'}`;
        });
        // ⚠ ESTO ES EL UNIVERSO, NO EL LISTADO. Sale de `lenders_by_allied_branches` —lo que la
        // sucursal tiene habilitado— que es la BASE de la cascada; encima corren las reglas duras del
        // grupo de la sucursal, y ahí se cae lo que no cumple. El «aprobado» de cada línea describe lo
        // que va a contestar el MOCK de pre-aprobados, que es un paso POSTERIOR: no dice nada sobre las
        // reglas duras.
        //
        // Y la asimetría que hace que esto se lea como un bug del canal (medido el 2026-09-15 en qa):
        // una entidad rt2 que NO pasa las reglas duras **desaparece** del listado —`LenderValidationService`
        // la saca con `unset`—, mientras una rt0 que tampoco pasa **sí se muestra**, marcada «Probabilidad
        // muy baja». Con las tres rechazadas, el cliente ve UNA y parece que el canal ecommerce esconde
        // entidades. No las esconde: el canal (`is_ecommerce`) sólo elige la sucursal y los pasos del
        // wizard, nunca toca el conjunto de entidades. El contador del log tampoco ayuda — dice
        // «rejected 1» habiendo rechazado 3, porque cuenta después del `unset`.
        L.push(row('lenders', desc.join('\n' + ' '.repeat(16))
            + `\n${' '.repeat(16)}↑ es lo HABILITADO en la sucursal, no lo que va a listar: encima corren`
            + `\n${' '.repeat(16)}  las reglas duras (ocupación, ingreso, edad…). Una rt2 que no pasa`
            + `\n${' '.repeat(16)}  DESAPARECE; una rt0 que no pasa se muestra «Probabilidad muy baja».`));
        // ⚠ AVISO DE LA PANTALLA SIN SALIDA (F-214). Si el cliente contesta «Sí» en «Confirmación de
        // cupo», la solicitud nace con `flow_id = 2` y el listado se recorta a `rt=0`: se descartan
        // TODAS las entidades integradas. En un comercio sin ninguna `rt=0` eso deja la pantalla vacía
        // —«No encontramos una opción para ti»— y el cliente no puede volver a cambiar su respuesta.
        // El dato ya está acá (los `rt` de arriba), así que decirlo ANTES cuesta cero: sin el aviso,
        // depurarlo empieza por la config del comercio, que está sana. Pasó el 2026-09-14.
        // ⚠ El filtro se hace sobre las entidades que ya trajo el panel, pero la REGLA de «qué cuenta
        // como rt=0 activa» es la de `pkg/merchants.ts`, que es la que usa también el runner en caliente:
        // dos definiciones de esto derivarían, y una avisaría donde la otra se calla.
        // ⚠ EL PROVEEDOR DE IDENTIDAD, cuando no está configurado (F-220). Va en la cabecera y no
        // sólo en el rastro de la corrida porque cambia qué puede probar: el arnés va a aprobar la
        // identidad por detrás para poder pasar, y eso es un bypass que conviene saber ANTES.
        //
        // Import DINÁMICO, como el resto de lo que este archivo toma de `pkg/`: el panel no arrastra
        // esa capa al cargar (ahí se resuelve el target, y un import estático lo fijaría antes de que
        // el panel elija — es la trampa de F-187).
        try {
            const { identityWithoutProviderNotice } = await import('../pkg/config.ts');
            const lines = identityWithoutProviderNotice(t);
            if (lines.length) {
                L.push(row('⚠ identidad', lines[0].replace(/^⚠ /, '')
                    + lines.slice(1).map((x: string) => `\n${' '.repeat(16)}${x.trim()}`).join('')));
            }
        } catch { /* sin el módulo, la cabecera sigue igual */ }

        const withRt0 = lenders.filter((l) => Number(l.rt) === 0 && Number(l.lender_status) === 1);
        if (!withRt0.length) {
            L.push(row('⚠ cupo', 'este comercio NO tiene ninguna entidad rt=0 activa EN ESTE AMBIENTE: si en\n'
                + ' '.repeat(16) + '«Confirmación de cupo» contestás «Sí», el listado sale VACÍO (flow_id=2 deja\n'
                + ' '.repeat(16) + 'sólo rt=0 · F-214). Para recorrer el flujo entero, contestá «No».\n'
                + ' '.repeat(16) + 'El runner lo vuelve a avisar cuando el flujo ya quedó firmado.'));
        }
    } else if (Object.keys(pa).length) {
        L.push(row('pre-aprob.', Object.entries(pa).map(([id, s]) => `#${id} ${IS[s] ?? s}`).join(' · ') + ' (resto: aprobado)'));
    }

    /* ⚠ ¿LAS ENTIDADES DE ARRIBA SON LAS QUE SE VAN A VER? Se anuncian las de `hash`, que sale del
     * catálogo estático (`.flows.json` vía `branchHashForSlug`). Pero el wizard usa la sucursal que el
     * BACKEND le da al asesor logueado, y si difieren te redirige allá — con otra lista. El chequeo de
     * `ensureAssign` no lo caza: compara contra la BASE (`whois`), que es un proxy del backend, no el
     * backend. Medido el 2026-09-15 contra qa: el panel anunció las de `13874eb6` y la corrida usó las
     * de `ec977139`, dos sucursales del MISMO comercio con listas distintas.
     *
     * Sólo lectura y sin romper nada: si no se pudo comprobar, no se dice nada. */
    if (hash && channel !== 'ecommerce' && channel !== 'auto') {
        try {
            const sub = (await testAdvisorFor(slug, t)).sub;
            if (sub) {
                const chk = await dbopsJson(['sucursal-check', hash, sub], t);
                const notice: string[] = Array.isArray(chk?.aviso) ? chk.aviso : [];
                if (chk?.coincide === false && notice.length) {
                    L.push(row('⚠ sucursal', notice.join('\n' + ' '.repeat(16))));
                }
            }
        } catch { /* el chequeo es una ayuda: si falla, la corrida sigue */ }
    }
    return L.join('\n') + '\n';
}

async function launch(slug: string, profile: Profile, target: string, inject: boolean, stepTarget: string, amount: number, paDelay: number, channel = 'asesor', skipExperian = false, front = 'auto'): Promise<{ ok: boolean; msg: string }> {
    if (current && !current.done) return { ok: false, msg: `ya hay una corrida activa (${current.slug}). Parala primero.` };
    // Un precalentado en curso está levantando SU wizard en :5174. Lanzar encima corría las dos a la vez:
    // la corrida bajaba el :5174, el precalentado lo volvía a tomar con OTRA carpeta, y Vite mandaba el
    // de la corrida a :5176 sin fallar (2026-10-06: el auto-onboarding corrió sobre el front de main).
    for (let i = 0; prebooting && i < 600; i++) await new Promise((r) => setTimeout(r, 500));
    // La corrida puede reiniciar el wizard de :5174: un celular abierto quedaría con la página cortada.
    // La PC del admin no muestra el wizard: sigue abierta.
    for (const id of openDevices()) if (!isDesktop(id)) await releaseDevice(id);
    const t = TARGETS.has(target) ? target : 'local';
    const step = ['monto', 'phone', 'personal-info', 'lenders'].includes(stepTarget) ? stepTarget : 'monto';
    const amt = amount > 0 ? Math.round(amount) : 2_000_000; // monto solicitado (default 2M)
    const mode = inject ? 'manual + inyección de buró' : 'manual REAL (consulta buró real, sin inyección)';
    const jump = step === 'monto' ? '' : ` · salto → ${step}`;
    freshConsole(await runHeader(slug, profile, t, inject, step, amt, paDelay, channel, front));
    const env = {
        ...envFor(t),
        // switch del front: 'local' abre tu :5174 (working copy) contra el backend del target — así ves un
        // cambio del front sin esperar el deploy; 'ambiente' fuerza el desplegado. Vacío = lo que diga
        // `.env.<target>` (dev local · staging desplegado), el comportamiento de siempre.
        CFE_FRONT: front === 'local' || front === 'ambiente' ? front : '',
        // switch del panel: ON → inyecta el buró (salta la consulta real); OFF → sin inyección (consulta real).
        E2E_INJECT: inject ? '1' : '',
        // CANAL: 'ecommerce' hace que el spec entre por la URL base64 (pkg/checkout-b64.ts) en vez del
        // login de asesor. El usuario sintético es el MISMO — viaja adentro del pedido serializado.
        // 'qr' entra por el aterrizaje del QR de caja (pkg/qr.ts): autogestión, sin Cognito y sin /lenders.
        // 'autogestion' entra por `/self-service/{hash}/solicitar`: el tronco NORMAL del wizard pero sin
        // sesión, que es como llega el cliente de un comercio con «Habilitar auto gestión» prendido.
        // ⚠ No es una variante cosmética del canal del asesor: las dos puertas montan el mismo módulo del
        // front, pero `/merchant/*` está detrás de login y con sesión el backend resuelve punto de venta.
        E2E_ENTRY: channel === 'ecommerce' || channel === 'auto' ? 'ecommerce' : channel === 'qr' ? 'qr' : channel === 'autogestion' ? 'self-service' : 'cognito',
        // salto de pasos: monto (vos manejás) | phone | personal-info | lenders (auto-avanza inyectando el sintético).
        E2E_STEP_TARGET: step,
        // monto solicitado (lo usa el spec para sembrar/monto y el /lenders?amount=).
        E2E_AMOUNT: String(amt),
        // espera del mock de pre-aprobados (para ver el loader de las cards rt≠0). El mock se borró (2026-12-17): contra el
        // servicio real no mueve nada, y queda para no cambiar el contrato con el spec.
        MOCK_PA_DELAY_MS: String(paDelay > 0 ? Math.round(paDelay) : 0),
        E2E_SYNTH_INCOME: profile.income ? String(profile.income) : '',
        E2E_SYNTH_SCORE: profile.score ? String(profile.score) : '',
        E2E_SYNTH_NAME: profile.name || '',
        E2E_SYNTH_DOCTYPE: profile.documentType || '',
        E2E_SYNTH_DOC: profile.document || '',
        E2E_SYNTH_GENDER: profile.gender || '',
        E2E_SYNTH_AGE: profile.age ? String(profile.age) : '',
        E2E_SYNTH_NEG: profile.negatives != null ? String(profile.negatives) : '',
        E2E_SYNTH_CONS: profile.consulted != null ? String(profile.consulted) : '',
        E2E_SYNTH_DELINQUENCIES: profile.delinquencies != null ? String(profile.delinquencies) : '',
        // La categoría que predijo el panel, para la tarjeta del harness en el wizard (la dibuja en el listado).
        E2E_CATEGORY_PREDICTION: profile.categories || '',
        E2E_SYNTH_OCC: profile.occupation || '',
        E2E_SYNTH_DOB: profile.dob || '',
        E2E_SYNTH_EXP: profile.expeditionDate || '',
        E2E_SYNTH_EMAIL: profile.email || '',
        // "Cupo ya confirmado" (checkbox al pie del monto): firma el flujo already-confirmed-pre-approval en el
        // sembrado headless → el backend no consulta el buró y /lenders lista solo rt=0. Inyecta el estado, no valida.
        E2E_OMIT_EXPERIAN: skipExperian ? '1' : '',
    };
    // detached → el hijo lidera su propio grupo de procesos; así "Detener" mata el ÁRBOL entero
    // (bash → npx playwright → node → chromium), no solo el bash.
    // El CANAL se sigue llamando en español (es el valor que manda la UI); el binario, desde el
    // 2026-09-24, en inglés. Se traduce acá y no se arma el nombre desde el canal: así se escapó del
    // renombre de `a92ae4f0`, que tocó cada ruta escrita y no ésta, y el panel lanzaba un `bin/asesor`
    // inexistente (exit 127, sin solicitud creada).
    const bin = channel === 'ecommerce' ? 'ecommerce' : channel === 'auto' ? 'auto-onboarding' : channel === 'qr' ? 'qr' : channel === 'autogestion' ? 'self-service' : 'advisor';   // ecommerce/qr/self-service son wrappers que exportan CFE_ENTRY
    const child = spawn('/bin/bash', [join(ROOT, 'bin', bin), slug], { cwd: ROOT, env, detached: true });  // sin `auto` → manual
    if (child.pid) ownGroups.add(child.pid);
    current = { child, slug, target: t, inject, canal: channel, startedAt: Date.now(), done: false, code: null };
    logbook = { user: null, eventos: new Map() };   // arranca limpia: si no, arrastraría la corrida anterior
    // Estampa "listo para explorar en Xs" la PRIMERA vez que el spec canta que aterrizó (entrada DIRECTA/OK).
    // Ese delta —desde que diste Lanzar hasta que podés explorar— es la métrica REAL de velocidad; el
    // "passed (N min)" de Playwright incluye tu exploración (holdOpen sin límite) y no mide nada.
    let readyStamped = false;
    const append = (b: Buffer) => {
        const s = b.toString();
        try { writeFileSync(RUN_LOG, s, { flag: 'a' }); } catch {}
        if (!readyStamped && current && /entrada (DIRECTA|OK)/.test(s)) {
            readyStamped = true;
            const seg = Math.max(1, Math.round((Date.now() - current.startedAt) / 1000));
            try { writeFileSync(RUN_LOG, `  ⏱ listo para explorar en ${seg}s (desde que diste Lanzar)\n`, { flag: 'a' }); } catch {}
        }
    };
    // ── RED DE SEGURIDAD: el spec terminó pero `bin/advisor` no murió ──────────────────────────────
    // Visto el 2026-08-19: Playwright reportó `1 failed`, el trap restauró el .env.local, y el bash
    // igual quedó vivo con el Vite del wizard colgando — el panel decía "corriendo" para siempre y la
    // única salida era matar el proceso a mano. Cuando el log canta que el spec cerró, se le da un
    // margen y se mata el grupo: el `close` posterior dispara el post-mortem normal, que es justo lo
    // que se perdía al matarlo por fuera.
    const SPEC_END = /^(?:\s*(?:\d+ (?:passed|failed)|✗ falló \(code|✅ '.*' OK contra|⏹  interrumpido))/m;
    let forcedClose: NodeJS.Timeout | null = null;
    const watchEnd = (txt: string) => {
        if (forcedClose || !SPEC_END.test(txt)) return;
        forcedClose = setTimeout(() => {
            if (!current || current.done) return;
            append(Buffer.from('\n  ⚠ el spec terminó pero el launcher sigue vivo — cierro el grupo de procesos\n'));
            killRun('SIGTERM');
            setTimeout(() => killRun('SIGKILL'), 2500);
        }, 8000);   // margen: el launcher todavía imprime su resumen y restaura el .env.local
    };

    child.stdout?.on('data', (b: Buffer) => { append(b); watchEnd(b.toString()); });
    child.stderr?.on('data', (b: Buffer) => { append(b); watchEnd(b.toString()); });
    child.on('close', async (code) => {
        if (forcedClose) { clearTimeout(forcedClose); forcedClose = null; }
        // El panel sigue observando hasta que la evidencia está lista. Marcar done acá cortaba el
        // polling antes del resumen de BD y permitía iniciar otra corrida mientras aún se recolectaba.
        if (current) { current.code = code; current.finishedAt = Date.now(); }
        append(Buffer.from(`\n✓ corrida terminada (code ${code})\n`));
        // Comprobación de BD UNA sola vez, al FINAL (no polling durante la corrida): consulta qué persistió
        // la corrida y lo vuelca a ESTA consola + a .runs. El resumen queda en la consola después de terminar
        // (post-mortem), sin cargar la BD compartida cada 2s mientras se corre.
        append(Buffer.from('  comprobando la BD…\n'));
        try {
            const seg = current ? Math.max(1, Math.round((Date.now() - current.startedAt) / 1000)) : 300;
            const act = await dbopsJson(['activity', String(seg)], current?.target || 'local');
            accumulate(act);
            // Sólo para el canal ecommerce: ¿quedó atada al pedido? (ver el comentario en `dumpLogbook`).
            if (current?.canal === 'ecommerce' || current?.canal === 'auto') {
                const urList = [...logbook.eventos.values()].filter((e) => e.tabla === 'user_requests');
                const ureq = urList.length ? urList[urList.length - 1].id : null;
                if (ureq) logbook.ecommerce = await dbopsJson(['ecommerce-vinculo', String(ureq)], current.target);
            }
            const info = dumpLogbook();
            // La categoría que el motor registró en cada entidad, para ponerla al lado de la predicción del
            // panel. Sólo local: es la misma base donde corre el simulador, y fuera de local no hay predicción.
            if (current?.target === 'local' && logbook.user) {
                const got = await runCategory(['actual', String(logbook.user)]);
                current.categories = Array.isArray(got?.lenders) ? got.lenders : null;
                current.categoryRead = got?.read ?? null;
                for (const c of current.categories || [])
                    append(Buffer.from(`  categoría registrada · ${c.lender}: ${c.category ?? 'ninguna'}\n`));
            }
            // ¿la UI mostró algún banner de error durante la corrida? El spec los vuelca como "⚠ FALLO EN
            // PANTALLA …" (errorShot). Con el salto por `commit`, un error POSTERIOR no tumba la corrida
            // (queda "passed"), así que hay que CANTARLO en el cierre o pasa inadvertido.
            const uiErrors = (fullLog().match(/FALLO EN PANTALLA/g) || []).length;
            append(Buffer.from(verificationText(info, logbook.eventos.size, uiErrors)));

            // El POR QUÉ, anclado a la solicitud que la comprobación acaba de identificar. Si no hubo
            // solicitud no hay nada que anclar y no se dice nada: un bloque vacío es ruido.
            /* ⚠ `veredicto.solicitud` viene FORMATEADO para leerse —`#466839`, con almohadilla—, así que
             * `Number()` da NaN y el bloque no se disparaba NUNCA. Lo encontró la primera corrida real:
             * el cierre imprimía la comprobación de BD con la solicitud a la vista y debajo no había
             * nada. Se extraen los dígitos en vez de confiar en la forma del campo. */
            const ur = String(info?.veredicto?.solicitud ?? '').replace(/\D/g, '');
            if (ur) {
                append(Buffer.from('\n── Por qué terminó así (logs) ──\n'));
                append(Buffer.from(`${postHogHint(ur, current?.target || 'local', new Date(current?.startedAt ?? Date.now()))}\n`));
                append(Buffer.from(await logsForensic(ur, current?.target || 'local') + '\n'));
            }
        } catch (e) {
            append(Buffer.from(`  ⚠ no se pudo comprobar la BD al cerrar: ${e instanceof Error ? e.message : String(e)}\n`));
        } finally {
            if (current) current.done = true;
        }
    });
    return { ok: true, msg: `lanzado '${slug}' (${t}) — ${mode}${jump}.` };
}

function tailLog(): string {
    if (!existsSync(RUN_LOG)) return '';
    // sin colores ANSI, últimas ~120 líneas
    const raw = readFileSync(RUN_LOG, 'utf8').replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
    return raw.split('\n').slice(-120).join('\n');
}

// Log por LÍNEAS con cursor, para que la consola APPENDEE en vez de re-renderizar todo. No es por el
// payload (tailLog ya recorta a 120 líneas y son ~7 KB): es porque el cliente pinta una MINIATURA por
// cada línea 📸, y reconstruir ese DOM cada 2s recrea todas las <img>. Con cursor sólo se agrega lo nuevo.
// `total` es el conteo absoluto: si baja, el RUN_LOG se reescribió (corrida nueva) → el cliente resetea.
// ⚠ Lee sólo la COLA nueva del archivo, con un cursor por archivo, y manda sólo líneas COMPLETAS: `./log-lines.ts`
// (ahí está el porqué de las dos cosas y su prueba, `node panel/log-lines.selftest.mjs`).
const logSince = (from: number, lane: Lane = 'a') => linesSince(RUN_LOGS[lane], from);

// log COMPLETO (sin recorte) para el botón "copiar consola". Incluye los errores del navegador: el spec los
// vuelca al stdout del hijo (page.on('console')/pageerror → líneas "⚠ …" / "⚠ FALLO EN PANTALLA …"), que va al RUN_LOG.
function fullLog(lane: Lane = 'a'): string {
    if (!existsSync(RUN_LOGS[lane])) return '';
    return readFileSync(RUN_LOGS[lane], 'utf8').replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
}

// mata el ÁRBOL de procesos de la corrida (grupo entero, gracias a detached). SIGTERM y luego SIGKILL.
function killRun(sig: NodeJS.Signals): void {
    if (!current || current.done || current.finishedAt || !current.child.pid) return;
    try { process.kill(-current.child.pid, sig); }        // -pid = grupo entero
    catch { try { current.child.kill(sig); } catch {} }   // fallback: solo el proceso
}

const server = createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://localhost:${PORT}`);
    const path = url.pathname;

    // LA PÁGINA, también para las rutas de la interfaz (`/local/pullman/asesor`, `/prod/corrida-publica`…): la URL dice la
    // pestaña y la página la lee. Sólo los caminos que empiezan con un ambiente: una ruta mal escrita de `/api` sigue dando 404.
    if (path === '/' || path === '/index.html' || /^\/(local|dev|qa|staging|prod)(\/|$)/.test(path)) {
        const f = join(HERE, 'index.html');
        if (!existsSync(f)) return json(res, 500, { error: 'falta panel/index.html' });
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        return res.end(readFileSync(f, 'utf8'));
    }

    /* EL TEMA. Es un archivo aparte y no un bloque más dentro del index porque tiene que poder
       REEMPLAZARSE entero (es un export de tweakcn) y porque es byte a byte el mismo que usan
       `context`, `tablero` y `trazador` — `make style-check` compara los md5. `no-store` como el
       index: es una herramienta local, y una hoja cacheada mientras se ajusta un tema es una
       pérdida de tiempo garantizada. */
    if (path === '/theme.css' || path === '/workbench.css') {
        const f = join(HERE, path.slice(1));
        if (!existsSync(f)) return json(res, 500, { error: `falta panel${path}` });
        res.writeHead(200, { 'content-type': 'text/css; charset=utf-8', 'cache-control': 'no-store' });
        return res.end(readFileSync(f, 'utf8'));
    }

    // ¿Está prendida la VPN de dev? Los ambientes que no son local no se alcanzan sin ella, y el panel
    // deshabilita esos botones con el motivo (ver `applyVpn` en index.html). Cacheado unos segundos: es una
    // resolución de nombres y el panel lo consulta en un intervalo.
    if (path === '/api/vpn') {
        if (!vpnCache || Date.now() - vpnCache.at > 5000) vpnCache = { at: Date.now(), data: await vpnDev() };
        return json(res, 200, vpnCache.data);
    }

    // Estado de la sesión Cognito precargada (dot verde/gris en los botones de ambiente). Chequeo REAL
    // (bin/session-check), cacheado por target para no pegarle al front en cada render. `force=1` lo salta.
    // La sesión es la del asesor de prueba del COMERCIO elegido (`slug`); sin comercio, la de la persona.
    if (path === '/api/session-status') {
        const t = url.searchParams.get('target') || 'local';
        const force = url.searchParams.get('force') === '1';
        const slug = url.searchParams.get('slug') || '';
        const advisor = slug ? await testAdvisorFor(slug, t) : null;
        if (advisor && !advisor.ok) return json(res, 200, { target: t, status: 'missing', detail: advisor.motivo || 'el comercio no tiene asesor de prueba' });
        const key = `${t}|${advisor?.email ?? ''}`;
        const c = sessionStatusCache.get(key);
        if (!force && c && Date.now() - c.at < SESSION_STATUS_TTL) return json(res, 200, c.data);
        const data = { ...(await sessionCheck(t, advisor?.email)), account: advisor?.email ?? null };
        sessionStatusCache.set(key, { at: Date.now(), data });
        return json(res, 200, data);
    }

    if (path === '/api/autorun') return json(res, 200, { autoRun: autoRuns[laneParam(url.searchParams.get('lane'))] });
    // LOS CARRILES de este panel (`HARNESS_LANES`) y cuáles tienen algún celular abierto: la interfaz los pide en UNA
    // consulta en vez de preguntar celular por celular.
    if (path === '/api/lanes') {
        const opened = openDevices();
        // LA SOLICITUD EN CURSO de cada carril: la que tiene en la URL alguno de sus celulares (el número de 5 o más cifras
        // del camino, como `/merchant/<hash>/<solicitud>/lenders`). Va primero el cliente: después del traspaso es el que sigue.
        const requestOf = (l: Lane) => {
            for (const d of [inLane('client', l), inLane('advisor', l)]) {
                const st = deviceState(d);
                if (!st.open || !st.url) continue;
                let pathname = '';
                try { pathname = new URL(st.url).pathname; } catch { continue; }
                // El segmento ENTERO tiene que ser el número —un hash de sucursal puede empezar con cinco cifras (`13874eb6`)— y
                // de hasta 9: en la pantalla del OTP el segmento es el CELULAR (`/3131010101/otp`), de 10.
                const m = /\/(\d{5,9})(?=\/|$)(?:\/([^/?]+))?/.exec(pathname);
                if (m) return { ureq: Number(m[1]), screen: m[2] || '', device: d };
            }
            return null;
        };
        // Cuándo se usó por última vez cada carril (el más reciente de sus celulares, ver `deviceState`): con todos
        // ocupados, la interfaz cierra el que lleva más tiempo sin usarse.
        const lastUsedOf = (l: Lane) => Math.max(0, ...[inLane('client', l), inLane('advisor', l)].map((d) => deviceState(d).lastUsed ?? 0));
        return json(res, 200, { lanes: LANES, open: perLane((l) => opened.some((d) => !isDesktop(d) && laneOf(d) === l)), requests: perLane(requestOf), lastUsed: perLane(lastUsedOf) });
    }
    /* ── LA EXTENSIÓN «PROBETA» (`harness/extension`, 2026-11-20) ──────────────────────────────────────────────────────
     * El panel lateral de Chrome que prepara al cliente de una prueba A MANO en el wizard: precarga una persona, le dicta
     * las centrales (lo mismo que la vista Burós), muestra el OTP y el dictamen, y aprueba la identidad a mano. Cada prueba
     * es una persona NUEVA: no se da de baja ni se borra a nadie (decisión de Miguel, 2026-11-20; la baja salió). Habla
     * con este servidor porque es el que sabe dictarle al lambda de cada ambiente; la extensión no guarda credenciales.
     * ⚠ CORS sólo para extensiones de Chrome (el servidor escucha en la interfaz local): una página cualquiera no puede
     * pedirle a esto que apruebe nada. Nunca prod. */
    if (path.startsWith('/api/ext/')) {
        const origin = String(req.headers.origin || '');
        const cors: Record<string, string> = origin.startsWith('chrome-extension://')
            ? { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS' } : {};
        if (origin && !origin.startsWith('chrome-extension://')) { res.writeHead(403); return res.end(); }
        if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
        const send = (code: number, body: unknown) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store', ...cors }); res.end(JSON.stringify(body)); };
        // PROBETA POR CONSOLA (`bin/probeta`): una configuración pedida (escenario, perfil, valores, «Nueva solicitud») que
        // Probeta toma en su vuelta de cada 5 s y aplica como si se tocara a mano, y el estado que Probeta reporta en esa
        // misma vuelta. No dependen del ambiente: van antes de la guarda de `target`. En memoria: un reinicio los borra.
        if (path === '/api/ext/probeta/config') {
            if (req.method === 'POST') {
                const b = await readBody(req);
                probetaConfig = { ...b, id: `${Date.now()}`, at: new Date().toISOString() };
                probetaAck = null;
                return send(200, { ok: true, id: probetaConfig.id });
            }
            return send(200, { config: probetaConfig, ack: probetaAck });
        }
        if (path === '/api/ext/probeta/ack' && req.method === 'POST') {
            const b = await readBody(req);
            if (probetaConfig && b.id === probetaConfig.id) { probetaAck = { ...b, at: new Date().toISOString() }; probetaConfig = { ...probetaConfig, done: true }; }
            return send(200, { ok: true });
        }
        if (path === '/api/ext/probeta/state') {
            if (req.method === 'POST') { probetaState = { ...(await readBody(req)), at: new Date().toISOString() }; return send(200, { ok: true }); }
            return send(200, { state: probetaState });
        }
        const q = url.searchParams;
        const tgt = String(q.get('target') || '').toLowerCase();
        if (!['local', 'dev', 'qa', 'staging'].includes(tgt)) return send(400, { error: `ambiente «${tgt}» no admitido (local, dev, qa, staging; nunca prod)` });
        const digits = (v: unknown) => String(v ?? '').replace(/\D/g, '');
        const { runPg } = await import('../pkg/pg.ts');
        const sqlJson = (query: string) => { const r = runPg(['sql', '--target', tgt, '--json', '--query', query]); try { const j = JSON.parse(r.stdout); return (j.rows ?? j) as any[]; } catch { return []; } };
        // ¿Es un cliente de PRUEBA? Por su correo: los que arman el harness, la extensión y el autorrelleno.
        const TEST_MAIL = /^(qa[\w.+-]*@gmail\.com|qa\.harness[\w.+-]*@creditop\.com|synth-[\w.+-]*@creditop\.com|miguel-test@creditop\.com|ext\.prueba[\w.+-]*@creditop\.com)$/i;
        try {
            if (path === '/api/ext/state') {
                const doc = digits(q.get('doc'));
                if (doc.length < 6) return send(400, { error: 'falta la cédula' });
                const { clientState } = await import('../pkg/backend-reads.ts');
                const st = clientState(tgt as any, doc);
                const active: any = st.active;
                const mail = active?.id ? String(sqlJson(`SELECT email FROM users WHERE id = ${Number(active.id)}`)[0]?.email ?? '') : '';
                return send(200, { doc, active: active ? { id: active.id, name: `${active.first_name ?? ''} ${active.surname ?? ''}`.trim(), since: active.created_at, email: mail, test: TEST_MAIL.test(mail) } : null,
                    requests: (st.requests ?? []).slice(0, 5).map((r: any) => ({ id: r.id, status: r.user_request_status_id, at: r.created_at })) });
            }
            if (path === '/api/ext/person') {
                // Una persona NUEVA: cédula y celular que no tengan cliente activo en esa base, con DOS nombres (del mismo género) y
                // DOS apellidos colombianos comunes al azar. Datos personales tiene un solo campo «Nombres» y otro «Apellidos»
                // (`personal-info-form.tsx`), así que van juntos. Sin tildes ni Ñ: el nombre completo se le dicta igual a las
                // centrales y la validación de nombre del KYC lo compara letra por letra con lo que se escribe en el wizard.
                const MALE_NAMES = ['ANDRES', 'CARLOS', 'JUAN', 'SANTIAGO', 'SEBASTIAN', 'DANIEL', 'ALEJANDRO', 'DIEGO', 'FELIPE',
                    'JORGE', 'LUIS', 'MIGUEL', 'CAMILO', 'NICOLAS', 'DAVID', 'JULIAN', 'MATEO', 'OSCAR', 'RICARDO', 'FERNANDO'];
                const FEMALE_NAMES = ['MARIA', 'LAURA', 'ANDREA', 'CAROLINA', 'NATALIA', 'PAOLA', 'DANIELA', 'VALENTINA', 'CAMILA', 'JULIANA',
                    'ALEJANDRA', 'CATALINA', 'DIANA', 'SANDRA', 'LILIANA', 'MONICA', 'ADRIANA', 'PAULA', 'SOFIA', 'MARCELA'];
                const LAST = ['RODRIGUEZ', 'GOMEZ', 'GONZALEZ', 'MARTINEZ', 'GARCIA', 'LOPEZ', 'HERNANDEZ', 'SANCHEZ', 'RAMIREZ',
                    'PEREZ', 'DIAZ', 'TORRES', 'ROJAS', 'VARGAS', 'MORENO', 'GUTIERREZ', 'JIMENEZ', 'CASTRO', 'RUIZ', 'ALVAREZ',
                    'ROMERO', 'SUAREZ', 'MEJIA', 'RESTREPO', 'OSORIO', 'CARDENAS', 'OSPINA', 'ARIAS', 'CASTILLO', 'RIVERA',
                    'SALAZAR', 'CORTES', 'HERRERA', 'MEDINA', 'AGUDELO', 'GIRALDO', 'VELASQUEZ', 'QUINTERO', 'BETANCUR', 'ZAPATA'];
                /** Dos distintos de la lista, en orden de sorteo. */
                const two = (xs: string[]) => { const a = Math.floor(Math.random() * xs.length); let b = Math.floor(Math.random() * (xs.length - 1)); if (b >= a) b++; return `${xs[a]} ${xs[b]}`; };
                for (let i = 0; i < 8; i++) {
                    const doc = '109' + String(Math.floor(Math.random() * 1e7)).padStart(7, '0');
                    const phone = '31' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
                    const taken = sqlJson(`SELECT COUNT(*) n FROM users WHERE status = 1 AND (document_number = '${doc}' OR cell_phone = '${phone}')`)[0]?.n;
                    if (Number(taken) === 0) return send(200, { doc, phone, firstName: two(Math.random() < 0.5 ? MALE_NAMES : FEMALE_NAMES), lastName: two(LAST), email: `ext.prueba+${doc}@creditop.com` });
                }
                return send(500, { error: 'no encontré una cédula libre' });
            }
            if (path === '/api/ext/dictate' && req.method === 'POST') {
                const b = await readBody(req);
                const doc = digits(b.doc);
                if (doc.length < 6) return send(400, { error: 'falta la cédula' });
                const order = { doc, firstName: b.firstName, lastName: b.lastName,
                    // Ágil Data y Mareigua (la cascada del ingreso): «ok» o «empty», como los deja la pestaña Cascada.
                    bureaus: { agildata: b.modes?.agildata === 'empty' ? 'empty' : 'ok', mareigua: b.modes?.mareigua === 'empty' ? 'empty' : 'ok',
                        tusdatos: 'ok', experian: b.experian === 'empty' ? 'empty' : 'ok' },
                    bureauData: { agildata: { income: b.income, occupation: b.occupation, months: b.months }, mareigua: { income: b.income, months: b.months, occupation: b.occupation },
                        // Quanto: el ingreso que estima Experian (Acierta+Quanto). Vacío, el del caso; 0, no estima.
                        experian: { quantoIncome: b.quanto ?? undefined } },
                    experian: { score: b.score, negatives: b.negatives, consulted: b.consulted, delinquencies: b.delinquencies } };
                const { COMPANY_LAMBDA } = await import('../pkg/risk-lambda.ts');
                const r = tgt === 'local' ? await applyBureauModes(order, tgt)
                    : COMPANY_LAMBDA[tgt] ? await dictateCompanyCase(order, tgt)
                    : { ok: false, detalle: `en ${tgt} no hay centrales que dictar (Mimic atiende local, dev, qa y staging)` };
                return send(200, r);
            }
            if (path === '/api/ext/otp') {
                const phone = digits(q.get('phone'));
                if (phone.length < 10) return send(400, { error: 'falta el celular' });
                // En local el OTP es el de prueba: los últimos 4 del celular. Fuera, el que generó el servicio de OTP.
                if (tgt === 'local') return send(200, { code: phone.slice(-4), source: 'local' });
                const { latestOtp, revealOtp } = await import('../pkg/otp-service.ts');
                const rec = await latestOtp(phone).catch(() => null);
                if (!rec) return send(200, { code: null, source: 'servicio de OTP' });
                return send(200, { code: await revealOtp(phone, rec.createdAt).catch(() => null), at: rec.createdAt, template: rec.template, source: 'servicio de OTP' });
            }
            if (path === '/api/ext/identity' && req.method === 'POST') {
                // LA IDENTIDAD APROBADA A MANO, como el admin y como hace el panel con sus celulares (`rescueIdentity`): la
                // selfie de ADO no se puede hacer desde un Chrome de escritorio con dispositivo emulado. Sólo si la solicitud
                // es del celular de la prueba (lo exige `dbops identity-approve` fuera de local) y su cliente es de prueba.
                // Es un rodeo: no prueba que la validación real funcione.
                const b = await readBody(req);
                const ureq = Number(digits(b.ureq)), phone = digits(b.phone);
                if (!ureq) return send(400, { ok: false, detail: 'falta la solicitud' });
                if (tgt !== 'local' && phone.length < 10) return send(400, { ok: false, detail: 'falta el celular de la prueba' });
                const row = sqlJson(`SELECT u.email FROM user_requests ur JOIN users u ON u.id = ur.user_id WHERE ur.id = ${ureq}`)[0];
                if (!row) return send(409, { ok: false, detail: `no pude leer la solicitud ${ureq} en ${tgt} (¿no existe, o la VPN está caída?)` });
                const mail = String(row.email ?? '');
                if (tgt !== 'local' && !TEST_MAIL.test(mail)) return send(409, { ok: false, detail: `el cliente de ${ureq} no parece de prueba (correo «${mail || 'vacío'}»): no se aprueba desde acá` });
                const r = await dbopsJson(['identity-approve', String(ureq), ...(phone ? [phone] : [])], tgt);
                return send(r?.ok ? 200 : 409, { ok: !!r?.ok, detail: r?.ok ? `identidad de ${ureq} aprobada a mano` : (r?.motivo ?? 'sin respuesta') });
            }
            if (path === '/api/ext/tables') {
                // Las tablas de la solicitud, para la consola de la extensión. Sólo lectura (`dbops request-tables`).
                const ureq = Number(digits(q.get('ureq')));
                if (!ureq) return send(400, { error: 'falta la solicitud' });
                const r = await dbopsJson(['request-tables', String(ureq)], tgt);
                return r ? send(200, r) : send(500, { error: `no pude leer las tablas de ${ureq} en ${tgt}` });
            }
            if (path === '/api/ext/decrypt') {
                // La respuesta de una central, descifrada (`dbops decrypt-central`): sólo de un cliente de PRUEBA fuera de local.
                const ureq = Number(digits(q.get('ureq'))), id = Number(digits(q.get('id')));
                if (!ureq || !id) return send(400, { ok: false, detail: 'falta la solicitud o la fila' });
                if (tgt !== 'local') {
                    const mail = String(sqlJson(`SELECT u.email FROM user_requests ur JOIN users u ON u.id = ur.user_id WHERE ur.id = ${ureq}`)[0]?.email ?? '');
                    if (!TEST_MAIL.test(mail)) return send(409, { ok: false, detail: `el cliente de ${ureq} no parece de prueba (correo «${mail || 'vacío'}»): no se descifra desde acá` });
                }
                const r = await dbopsJson(['decrypt-central', String(ureq), String(id)], tgt);
                return send(r?.ok ? 200 : 409, r ? { ok: !!r.ok, central: r.central, plain: r.plain, detail: r.motivo } : { ok: false, detail: 'sin respuesta' });
            }
            if (path === '/api/ext/documents' || path === '/api/ext/document' || path === '/api/ext/voucher') {
                // LOS DOCUMENTOS FIRMADOS de la solicitud (`user_request_signing_documents`) y su VOUCHER: la lista, y cada PDF
                // servido desde acá para que la extensión lo muestre adentro (el bucket lo entrega como descarga) o lo baje con
                // un nombre legible. Sólo lectura, y fuera de local sólo de un cliente de PRUEBA, como el descifrado.
                const ureq = Number(digits(q.get('ureq')));
                if (!ureq) return send(400, { error: 'falta la solicitud' });
                const who: any = sqlJson(`SELECT u.email, u.document_number, ur.request_number, ur.user_request_status_id FROM user_requests ur JOIN users u ON u.id = ur.user_id WHERE ur.id = ${ureq}`)[0];
                if (!who) return send(404, { error: `no pude leer la solicitud ${ureq} en ${tgt} (¿no existe, o la VPN está caída?)` });
                if (tgt !== 'local' && !TEST_MAIL.test(String(who.email ?? ''))) {
                    return send(409, { error: `el cliente de ${ureq} no parece de prueba (correo «${who.email || 'vacío'}»): sus documentos no se abren desde acá` });
                }
                const docs = sqlJson(`SELECT id, document_type, signer_role, status, signed_at, created_at, url FROM user_request_signing_documents WHERE user_request_id = ${ureq} ORDER BY id`);
                const fromBucket = (u: URL) => /\.s3[.-][\w.-]*amazonaws\.com$/.test(u.host) || /^(localhost|127\.0\.0\.1):(4566|9000)$/.test(u.host);
                // Lo sirve: entero (`download=1` como adjunto) o la primera página como PNG de 360 px (`thumb=1`, pdftoppm de
                // poppler), guardada en memoria por la URL del archivo.
                const servePdf = async (src: URL, name: string, label: string) => {
                    if (!fromBucket(src)) return send(409, { error: `${label} apunta a ${src.host}, que no es un bucket de documentos` });
                    if (q.get('thumb')) {
                        const hit = extThumbs.get(src.href);
                        if (hit) { res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'max-age=3600', ...cors }); return res.end(hit); }
                    }
                    const r = await fetch(src);
                    if (!r.ok) return send(r.status === 404 || r.status === 403 ? 404 : 502, { error: `el bucket contestó ${r.status} para ${label}` });
                    if (q.get('thumb')) {
                        const { mkdtempSync } = await import('node:fs');
                        const { tmpdir } = await import('node:os');
                        const { execFileSync } = await import('node:child_process');
                        const dir = mkdtempSync(join(tmpdir(), 'probeta-thumb-'));
                        try {
                            writeFileSync(join(dir, 'doc.pdf'), Buffer.from(await r.arrayBuffer()));
                            const bin = ['/opt/homebrew/bin/pdftoppm', '/usr/local/bin/pdftoppm', 'pdftoppm'].find((b) => !b.startsWith('/') || existsSync(b))!;
                            execFileSync(bin, ['-f', '1', '-l', '1', '-singlefile', '-png', '-scale-to-x', '360', '-scale-to-y', '-1', join(dir, 'doc.pdf'), join(dir, 'p')], { timeout: 20000 });
                            const png = readFileSync(join(dir, 'p.png'));
                            if (extThumbs.size > 200) extThumbs.clear();
                            extThumbs.set(src.href, png);
                            res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'max-age=3600', ...cors });
                            return res.end(png);
                        } catch (e) {
                            return send(501, { error: `no pude armar la miniatura (¿pdftoppm instalado?): ${(e as Error).message.split('\n')[0]}` });
                        } finally { rmSync(dir, { recursive: true, force: true }); }
                    }
                    res.writeHead(200, { 'content-type': 'application/pdf', 'cache-control': 'no-store', ...cors,
                        'content-disposition': `${q.get('download') ? 'attachment' : 'inline'}; filename="${name}"` });
                    return res.end(Buffer.from(await r.arrayBuffer()));
                };
                if (path === '/api/ext/voucher') {
                    // EL VOUCHER (la tirilla «¡Transacción exitosa!» que el backend arma al quedar Autorizada, `VoucherService`):
                    // no queda en la base, pero su llave es fija —`admin/allieds/vouchers/<cédula>-<request_number>.pdf`, en el
                    // mismo bucket que los firmados—, así que se arma con la raíz del bucket de un documento firmado (o el
                    // `AWS_URL` del backend local) y se pregunta si está. `info=1` sólo contesta eso.
                    let root = '';
                    const any = docs.find((d: any) => d.url);
                    if (any) {
                        const u = new URL(String(any.url));
                        root = /amazonaws\.com$/.test(u.host) ? u.origin : `${u.origin}/${u.pathname.split('/')[1]}`;
                    } else if (tgt === 'local') {
                        try {
                            const env = readFileSync(join(homedir(), 'Desktop/CREDITOP/github/legacy-backend/.env'), 'utf8');
                            root = (env.match(/^AWS_URL=["']?([^"'\n]+)/m)?.[1] ?? '').replace(/\/+$/, '');
                        } catch { /* sin el .env del backend */ }
                    }
                    const status = Number(who.user_request_status_id);
                    if (!root || !who.document_number || !who.request_number) {
                        return send(200, { ureq, status, exists: false, note: 'no sé en qué bucket buscarlo: la solicitud no tiene documentos firmados todavía' });
                    }
                    const src = new URL(`${root}/admin/allieds/vouchers/${who.document_number}-${who.request_number}.pdf`);
                    if (q.get('info')) {
                        const h = await fetch(src, { method: 'HEAD' }).catch(() => null);
                        return send(200, { ureq, status, exists: !!h?.ok, size: Number(h?.headers.get('content-length') || 0) || null, modifiedAt: h?.headers.get('last-modified') || null });
                    }
                    return servePdf(src, `${ureq}_voucher.pdf`, 'el voucher');
                }
                if (path === '/api/ext/documents') {
                    return send(200, { ureq, documents: docs.map((d: any) => ({ id: d.id, type: d.document_type, role: d.signer_role, status: d.status, signedAt: d.signed_at, createdAt: d.created_at, hasFile: !!d.url })) });
                }
                const id = Number(digits(q.get('id')));
                const doc: any = docs.find((d: any) => Number(d.id) === id);
                if (!doc?.url) return send(404, { error: `la solicitud ${ureq} no tiene el documento ${id}` });
                return servePdf(new URL(String(doc.url)), `${ureq}_${String(doc.document_type).replace(/[^\w-]+/g, '-')}.pdf`, String(doc.document_type));
            }
            if (path === '/api/ext/categories') {
                // Las categorías de cada entidad de la sucursal contra el perfil de Probeta, y lo que registró el motor si hay
                // solicitud (`pkg/branch-categories.ts`). Sólo lectura. La sucursal (sus categorías) se guarda 60 s.
                const hash = String(q.get('hash') || '').trim();
                if (!hash) return send(400, { error: 'falta el hash de la sucursal' });
                const { branchPhoto, evaluateBranch } = await import('../pkg/branch-categories.ts');
                const key = `${tgt}|${hash}`;
                let hit = branchPhotos.get(key);
                if (!hit || Date.now() - hit.at > 60_000 || q.get('fresh')) { hit = { at: Date.now(), photo: await branchPhoto(tgt, hash) }; branchPhotos.set(key, hit); }
                const ureq = Number(digits(q.get('ureq')));
                const reg = ureq ? await dbopsJson(['ureq-categories', String(ureq)], tgt) : null;
                const profile = { occupation: q.get('occupation') ?? undefined, income: q.get('income') ?? undefined, months: q.get('months') ?? undefined,
                    score: q.get('score') ?? undefined, negatives: q.get('negatives') ?? undefined, consulted: q.get('consulted') ?? undefined,
                    delinquencies: q.get('delinquencies') ?? undefined, experian: q.get('experian') === 'empty' ? 'empty' : 'ok' } as any;
                return send(200, { ...evaluateBranch(hit.photo, profile, Array.isArray(reg?.lenders) ? reg.lenders : null), ureq: ureq || null, photoAt: hit.at });
            }
            if (path === '/api/ext/cascade') {
                // La cascada de las centrales (`pkg/cascade.ts`): con solicitud, lo que contestó cada una y quién; con el hash,
                // si la sucursal consulta Experian. Sólo lectura.
                const { requestCascade, branchExperian } = await import('../pkg/cascade.ts');
                const ureq = Number(digits(q.get('ureq')));
                const hash = String(q.get('hash') || '').trim();
                const [cascade, experian] = await Promise.all([ureq ? requestCascade(tgt, ureq) : Promise.resolve(null), hash ? branchExperian(tgt, hash) : Promise.resolve(null)]);
                return send(200, { ureq: ureq || null, cascade, experian });
            }
            if (path === '/api/ext/switch') {
                // El conmutador de centrales (`pkg/central-switch.ts`): GET dice si se puede usar y qué pidió la cédula;
                // POST pide `fail` o `real` para una central, o lo quita (`mock`). Sólo local; en otro target dice por qué.
                const { switchState, setSwitch } = await import('../pkg/central-switch.ts');
                if (req.method === 'POST') {
                    const b = await readBody(req);
                    const mode = ['mock', 'fail', 'real'].includes(b.mode) ? b.mode : null;
                    if (!mode) return send(400, { error: 'modo desconocido: mock, fail o real' });
                    const r = await setSwitch(tgt, String(b.doc ?? ''), b.central, mode);
                    return send(200, { ...r, state: await switchState(tgt, String(b.doc ?? '')) });
                }
                return send(200, await switchState(tgt, String(q.get('doc') ?? '')));
            }
            if (path === '/api/ext/verdict') {
                const ureq = Number(digits(q.get('ureq')));
                if (!ureq) return send(400, { error: 'falta la solicitud' });
                const { requestVerdict } = await import('../pkg/backend-reads.ts');
                const v = requestVerdict(tgt as any, ureq, { loki: false });
                return send(200, { ureq, status: v.request?.user_request_status_id, statusName: v.request?.status, lender: v.request?.lender, verdict: v.verdict });
            }
        } catch (e) {
            return send(500, { error: (e as Error).message.split('\n')[0] });
        }
        return send(404, { error: 'no hay esa ruta' });
    }

    // LAS CORRIDAS CON NOMBRE (`runs.json`, `pkg/runs.ts`): la vista «Corridas» las lista y abre la elegida armada. Se leen
    // en cada pedido: lo que se agrega al archivo se ve al recargar. Reemplazan al plan de corrida (`/api/plan`).
    if (path === '/api/runs') {
        const { errors, runs } = readRuns();
        return json(res, 200, { errors, runs: Object.entries(runs).map(([key, r]) => ({ key, ...r, journeyText: describeJourney(r) })) });
    }

    // Permiso del asesor al comercio — lo dispara la SELECCIÓN de comercio en el panel (funnel), no el
    // launch. Idempotente: whois primero, write solo si hace falta; cacheado por (target, sucursal).
    if (path === '/api/assign' && req.method === 'POST') {
        const body = await readBody(req);
        const t = TARGETS.has(body?.target) ? body.target : 'local';
        return json(res, 200, await ensureAssign(String(body?.slug || ''), t));
    }

    // Pre-login headless: loguea y deja el cache listo. Responde cuando TERMINA (el panel muestra el loader),
    // con el estado ya re-chequeado para pintar el dot sin un segundo round-trip.
    if (path === '/api/session-refresh' && req.method === 'POST') {
        const body = await readBody(req);
        const t = TARGETS.has(body?.target) ? body.target : 'local';
        const advisor = body?.slug ? await testAdvisorFor(String(body.slug), t) : null;
        if (advisor && !advisor.ok) return json(res, 200, { ok: false, detail: advisor.motivo, status: { target: t, status: 'missing', detail: advisor.motivo } });
        const r = await runWarm(t, advisor?.email);
        const status = { ...(await sessionCheck(t, advisor?.email)), account: advisor?.email ?? null };
        sessionStatusCache.set(`${t}|${advisor?.email ?? ''}`, { at: Date.now(), data: status });
        return json(res, 200, { ...r, status });
    }

    // Mapa de pasos del wizard (panel/steps.json) + verificación de que sus rutas existen. El `ok:false`
    // se muestra en la UI: un conteo de archivos que ya no resuelven es peor que no mostrar nada.
    // Estado del harness para las tarjetas de arriba. TODO sale de algo real: puertos que responden,
    // el volcado forense de la última corrida y el validador del mapa. Sin números decorativos.
    // EL DESENLACE QUE LLEGA DE AFUERA. Para rt=0 y rt=1 el crédito NO se decide en el flujo: la
    // solicitud queda en 3 y el resultado llega después, por webhook, a `legacy-application`. Sin esto
    // el panel sólo puede correr MEDIA familia — y son el 46 % y el 34 % del volumen de producción.
    //
    // ⚠ Es opt-in y por eso vive detrás de un botón: el código que corre NO es el de `legacy-backend`
    // (F-170), y un desenlace automático se leería como si lo fuera.
    if (path === '/api/bureau-defaults') {
        const { BUREAU_DEFAULTS } = await import('../pkg/risk-lambda.ts');
        return json(res, 200, BUREAU_DEFAULTS);
    }
    if (path === '/api/bureau-modes' && req.method === 'POST') {
        const b = await readBody(req);
        return json(res, 200, await applyBureauModes(b.order, TARGETS.has(String(b.target)) ? String(b.target) : 'local'));
    }

    if (path === '/api/entity-webhook' && req.method === 'POST') {
        const body = await readBody(req);
        const uReq = Number(body.uReq || 0);
        const lender = Number(body.lender || 0);
        const stateValue = String(body.estado || '');
        if (!uReq || !lender || !stateValue) return json(res, 400, { error: 'faltan uReq, lender o estado' });
        // ⚠ VA CONTRA LOCAL, fijo y no configurable: el receptor del webhook es el monolito viejo en localhost, así
        // que este botón sólo tiene sentido contra local. Cómo se asegura la base local (y por qué fijar `E2E_TARGET`
        // en el proceso no alcanza, F-187): `fireEntityWebhook`. Antes del 2026-12-12 preguntaba a la base de DEV y
        // respondía «sin transacción: el webhook no tendría a qué apuntar», que suena a corrida mal armada.
        return json(res, 200, await fireEntityWebhook(uReq, lender, stateValue));
    }

    /* LAS RECETAS DE CÓDIGO (`dev/recipe.ts`): la lista, para verla. No se corren desde acá: las corre el agente por
       consola (`make harness-recipe`). Sale de los archivos de `recipes/` y de la última corrida de cada una. */
    if (path === '/api/recipes' && req.method === 'GET') {
        return json(res, 200, { recipes: listRecipes().map(({ file, ...r }) => r), last: lastRuns() });
    }

    /* LOS MOCKS LOCALES: estado, dueño y log de cada uno, y levantar, apagar o reiniciar a pedido. */
    if (path === '/api/mocks' && req.method === 'GET') return json(res, 200, { mocks: await mockSupervisor.list() });
    // Quién contesta en un mock con servicio de verdad detrás (`pkg/mock-modes.ts`): mock · auto · real. El mock lo lee
    // en cada pedido, así que no se reinicia nada.
    {
        const m = path.match(/^\/api\/mocks\/([a-z0-9-]+)\/mode$/);
        if (m && req.method === 'POST') {
            const def = MOCK_REGISTRY.find((x) => x.id === m[1]);
            if (!def) return json(res, 404, { error: `no conozco el mock «${m[1]}»` });
            if (!def.real) return json(res, 400, { error: `«${def.label}» no tiene un servicio de verdad detrás: sólo modo mock` });
            const { mode } = await readBody(req).catch(() => ({}));
            if (!isMockMode(mode)) return json(res, 400, { error: `modo «${mode}»: va mock, auto o real` });
            setMockMode(def.id, mode);
            return json(res, 200, { ok: true, mocks: await mockSupervisor.list() });
        }
    }
    {
        const m = path.match(/^\/api\/mocks\/([a-z0-9-]+)\/(start|stop|restart|log)$/);
        if (m) {
            const [, id, action] = m;
            if (!MOCK_REGISTRY.some((x) => x.id === id)) return json(res, 404, { error: `no conozco el mock «${id}»` });
            if (action === 'log') return json(res, 200, { lines: mockSupervisor.log(id, Number(url.searchParams.get('n')) || 200) });
            if (req.method !== 'POST') return json(res, 405, { error: 'usá POST' });
            try {
                await (action === 'start' ? mockSupervisor.start(id) : action === 'stop' ? mockSupervisor.stop(id) : mockSupervisor.restart(id));
                return json(res, 200, { ok: true, mocks: await mockSupervisor.list() });
            } catch (e) { return json(res, 500, { error: e instanceof Error ? e.message : String(e) }); }
        }
    }

    // ¿El AMBIENTE remoto está al día con su rama? Migraciones sin correr y rutas del mock de centrales que faltan
    // (`bin/env-drift.ts`). Es un fetch de git más una consulta a la base: se guarda 5 min por ambiente; `force=1` lo salta.
    if (path === '/api/env-drift') {
        const t = String(url.searchParams.get('target') || '');
        if (!['dev', 'qa', 'staging'].includes(t)) return json(res, 200, { skipped: 'sólo dev, qa y staging' });
        const hit = envDriftCache.get(t);
        if (hit && Date.now() - hit.at < 5 * 60_000 && url.searchParams.get('force') !== '1') return json(res, 200, { ...hit.data, cachedAt: hit.at });
        const data = await new Promise<any>((ok) => execFile('node', ['bin/env-drift.ts', '--json'], { cwd: ROOT, env: envFor(t), timeout: 90_000 },
            (_err, stdout) => { try { ok(JSON.parse(stdout)); } catch { ok({ error: 'no se pudo medir (¿VPN?)' }); } }));
        if (!data.error) envDriftCache.set(t, { at: Date.now(), data });
        return json(res, 200, { ...data, cachedAt: Date.now() });
    }

    // ¿El panel corre el código de hoy? Si sus archivos cambiaron después de arrancar, lo que se ve NO es lo último
    // (pasó el 2026-10-08: el proceso era de las 14:43 y los bypasses de las 15:03 no estaban). Y qué sirve :5174.
    if (path === '/api/panel-version') {
        return json(res, 200, await panelVersion());
    }

    if (path === '/api/estado') {
        // `para` dice QUIÉN lo necesita, y existe porque un contador «n/n» no sirve para decidir: lo
        // que importa no es cuántos faltan sino si falta ALGUNO DE LOS QUE ESTA CORRIDA VA A USAR.
        // Faltando uno, el flujo no da un error de infraestructura: da un estado 28 con un mensaje que
        // culpa al proveedor (F-165), y eso se depura como si fuera del negocio.

        // A qué puerto apunta el S3 del backend. `AWS_ENDPOINT` es la verdad: MinIO usa 9000 y
        // ministack/LocalStack 4566, y cuál corre es una decisión de cada máquina — adivinarlo es lo
        // que hacía que el aviso mintiera. Si no se puede leer el `.env`, se cae a MinIO, que es lo que
        // documenta el README.
        const s3Port = () => {
            try {
                const env = readFileSync(join(homedir(), 'Desktop/CREDITOP/github/legacy-backend/.env'), 'utf8');
                const m = /^AWS_ENDPOINT=.*?:(\d+)/m.exec(env);
                const port = m ? Number(m[1]) : 9000;
                const bucket = /^AWS_BUCKET=(\S+)/m.exec(env)?.[1] || 'local-mock';
                return { puerto: port, etiqueta: port === 4566 ? 'ministack' : port === 9000 ? 'minio' : String(port), bucket };
            } catch { return { puerto: 9000, etiqueta: 'minio', bucket: 'local-mock' }; }
        };

        // ⚠ QUÉ GENERA LOS DOCUMENTOS, que es una perilla del `.env` de OTRO repo y por eso es
        // invisible desde acá. El factor depende de cuántos workers tenga PHP —la tabla está en
        // la skill `harness-local` §«Corridas 4× más rápidas»—; con el `harness-caso` de un caso suelto, medido el
        // 2026-09-18, son **65,7 s con Blade contra 9,8 s con el mock**. Lo que se paga a cambio es que
        // la corrida DEJA DE EJERCITAR las plantillas Blade — o sea que deja de atrapar la clase de bug
        // de F-150 (un builder que produce claves que la plantilla no espera revienta EN PLENO RENDER y
        // tumba la firma; ya pasó en producción). Prendido mientras iterás reglas es razonable;
        // dejarlo prendido para validar documentos convierte el verde en mentira. Por eso se muestra.
        const docGen = (() => {
            try {
                const env = readFileSync(join(homedir(), 'Desktop/CREDITOP/github/legacy-backend/.env'), 'utf8');
                const v = [...env.matchAll(/^DOC_GEN_\w+=(\w+)/gm)].map((m) => m[1]);
                if (!v.length) return { modo: 'blade', detalle: 'sin DOC_GEN_* en el .env: Blade (el default)' };
                const unique = [...new Set(v)];
                return unique.length === 1
                    ? { modo: unique[0], detalle: unique[0] === 'microservice'
                        ? ({
                            mock: 'mock pdf-mapper, siempre el demo — rápido, pero NO ejercita las plantillas Blade (F-150)',
                            auto: 'pdf-mapper: el servicio real lo que tenga, el demo el resto — NO ejercita las plantillas Blade (F-150)',
                            real: 'pdf-mapper-service REAL, sin demo de respaldo — NO ejercita las plantillas Blade (F-150)',
                        } as const)[mockMode('pdf-mapper')]
                        : 'plantillas Blade — lento (un caso: 65,7 s vs 9,8 s) y es lo que corre en producción' }
                    : { modo: 'mixto', detalle: `mezclado: ${v.join(' · ')}` };
            } catch { return { modo: '?', detalle: 'no se pudo leer el .env de legacy-backend' }; }
        })();

        // Los mocks salen del MISMO registro que usa el supervisor (`panel/mocks.ts`): dos listas de puertos
        // es como empiezan a derivar. Acá sólo se ajusta a quién le hace falta el pdf-mapper.
        const MOCKS: Array<[string, number, string]> = [
            ...MOCK_REGISTRY.map((m): [string, number, string] => [m.label, m.port,
                // ⚠ A QUIÉN le hace falta el pdf-mapper DEPENDE del `.env` del backend, no del flujo.
                // Con los `DOC_GEN_*` en Blade sólo lo usa rt=4 (`vinculacion` no tiene plantilla y
                // es 'microservice' por diseño); con `DOC_GEN_*=microservice` lo usan TODOS, porque
                // el pagaré, el consentimiento y el FGA salen por ahí. Decir 'rt4' con el micro
                // prendido manda a creer que apagarlo no afecta al resto — y lo tumba entero.
                m.id === 'pdf-mapper' ? (docGen.modo === 'blade' ? 'rt4' : 'todos') : m.needs]),
            // No son mocks pero sin ellos la corrida miente igual: MinIO guarda los documentos (sin él
            // cada subida falla en silencio y la URL da 404 — F-174) y el monolito viejo es el ÚNICO
            // que recibe los webhooks con los que rt=0 y rt=1 llegan a un desenlace (F-170).
            // ⚠⚠ EL PORT DEL S3 LOCAL SE LEE DEL `.env` DEL BACKEND, no se supone. Acá estaba fijo en
            // 9000 (MinIO) y en esta máquina el S3 es **ministack en :4566**, así que el aviso «falta
            // minio/documentos» estaba encendido SIEMPRE y no había nada que hacer al respecto — un
            // aviso permanentemente rojo deja de leerse, y de paso tapa a los que sí importan. Ahora se
            // prueba el puerto que el backend tiene configurado, sea MinIO (9000) o ministack (4566).
            [`s3/documentos (${s3Port().etiqueta})`, s3Port().puerto, 'documentos'],
            ['app-vieja/webhooks', 8000, 'rt0-rt1'],
        ];
        const alive = (p: number) => new Promise<boolean>((ok) => {
            const req = get({ host: '127.0.0.1', port: p, path: '/', timeout: 400 }, (r) => { r.destroy(); ok(true); });
            req.on('error', () => ok(false));
            req.on('timeout', () => { req.destroy(); ok(false); });
        });

        // `mock` es el id del supervisor: con él, el aviso de «falta» ofrece levantarlo ahí mismo en vez
        // de mandar a copiar un comando. S3 y la app vieja no lo llevan: no son del panel.
        // ⚠ EL S3 «ARRIBA» SIN SU BUCKET NO SIRVE. Medido el 2026-10-21: ministack contestaba en :4566 pero sin el bucket
        // `local-mock` (se había recreado el contenedor), el aviso decía que todo estaba bien y la corrida moría en la firma
        // con «Error al cargar los documentos». Se pregunta por el BUCKET, no por el puerto.
        const bucketThere = (p: number, bucket: string) => new Promise<boolean>((ok) => {
            const req = get({ host: '127.0.0.1', port: p, path: `/${encodeURIComponent(bucket)}?list-type=2&max-keys=1`, timeout: 800 }, (r) => { r.resume(); ok((r.statusCode ?? 500) < 400); });
            req.on('error', () => ok(false));
            req.on('timeout', () => { req.destroy(); ok(false); });
        });
        const s3 = s3Port();
        // Los sondeos de puertos, el chequeo del mapa y la solicitud de abajo no dependen uno del otro: arrancan juntos y
        // se esperan al final (antes iban en fila y el pie esperaba la suma). Ninguna de las dos promesas rechaza.
        const stepMapPending = stepsCheck();
        const statusesPending = Promise.all(MOCKS.map(async ([n, p, forValue]) => {
            const up = await alive(p);
            const isS3 = forValue === 'documentos' && p === s3.puerto;
            const noBucket = isS3 && up && !(await bucketThere(p, s3.bucket));
            return {
                nombre: noBucket ? `${n} sin el bucket ${s3.bucket}` : n, puerto: p, para: forValue, arriba: up && !noBucket,
                mock: MOCK_REGISTRY.find((m) => m.port === p)?.id ?? null,
                ...(noBucket ? { arreglo: `AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test AWS_DEFAULT_REGION=us-east-1 aws --endpoint-url http://localhost:${p} s3 mb s3://${s3.bucket}` } : {}),
            };
        }));

        // LA SOLICITUD DEL CELULAR ABIERTO va primero: la tarjeta de «esperando a la entidad» tiene que hablar de lo
        // que estás probando. Antes leía sólo el volcado del scrub, que es de la corrida ANTERIOR: mostraba una solicitud
        // vieja y «aprueba» la aprobaba a ella (2026-10-13). El volcado queda para las corridas por consola.
        // ⚠ Y LA DEL CARRIL DE LA PESTAÑA QUE PREGUNTA (`?lane=`), no la de cualquiera: con varios carriles, la de otra corrida
        // salía en todas las pestañas (2026-10-21, la 467499 del carril D en la pestaña de otro comercio). `?lane=` vacío
        // (la pestaña no tiene carril) no muestra ninguna. Sin `lane`, como antes: los de todos y el volcado del scrub.
        const laneQ = url.searchParams.get('lane');
        const askedLanes = laneQ === null ? LANES : LANES.includes(laneQ) ? [laneQ] : [];
        let lastOne: any = null;
        let lenderRead = false;   // `lender-de` de esa solicitud ya se pidió acá: más abajo no se repite
        for (const dev of askedLanes.flatMap((l) => [inLane('client', l), inLane('advisor', l)])) {
            const st = deviceState(dev);
            const ur = st.open ? /\/(\d{5,})(?:\/|\?|$)/.exec(new URL(st.url || 'http://x/').pathname)?.[1] : undefined;
            if (!ur || (deviceTarget.get(dev) ?? 'local') !== 'local') continue;
            const l = await dbopsJson(['lender-de', ur], 'local');
            if (l && (l as any).estadoId != null) {
                lastOne = { uReq: Number(ur), estado: (l as any).estado, estadoId: (l as any).estadoId, lender: (l as any).name, lenderId: (l as any).id ?? null, lenderRt: (l as any).rt ?? null, celular: dev };
                lenderRead = true;
                break;
            }
        }
        // última corrida: el volcado que hace el scrub ANTES de borrar (F-52)
        // El volcado es de las corridas por consola y es UNO para todos los paneles de la máquina: sólo si no se pidió carril.
        if (!lastOne && laneQ === null) try {
            const dir = join(ROOT, '.runs');
            // Sólo los volcados de solicitudes: en `.runs/` también viven el estado de los celulares y la última corrida.
            const f = readdirSync(dir).filter((x) => /^ureq-.*\.json$/.test(x))
                .map((x) => ({ x, t: statSync(join(dir, x)).mtimeMs })).sort((a, b) => b.t - a.t)[0];
            if (f) {
                const j = JSON.parse(readFileSync(join(dir, f.x), 'utf8'));
                const s = (j.solicitudes || [])[0];
                if (s) lastOne = { uReq: s.id, estado: s.estado, estadoId: s.user_request_status_id, lender: s.lender, cuando: j.borrado_en };
            }
        } catch { /* sin corridas todavía */ }
        // La RADICACIÓN no está en el volcado —lo escribe el scrub antes de borrar y no la incluye—,
        // así que se pide aparte. Es lo que evita el peor falso verde del panel: «Autorizada ✓» con el
        // paquete nunca enviado a la entidad (F-168). `null` = esa entidad no radica por transacción.
        // El id y el `response_type` de la entidad: sin ellos la UI no sabe si esta corrida quedó
        // esperando un webhook ni cuál de las dos formas usar (rt=0 genérico vs rt=1 por entidad).
        // ⚠ La del celular abierto ya trajo su entidad con el mismo `lender-de` (arriba): sólo se pide para la del volcado.
        // Y la radicación es otra consulta de la misma solicitud: van las dos a la vez (son dos procesos de `dbops`).
        if (lastOne?.uReq) {
            const [l, r] = await Promise.all([
                lenderRead ? null : dbopsJson(['lender-de', String(lastOne.uReq)], 'local'),
                dbopsJson(['radicacion', String(lastOne.uReq)], 'local'),
            ]);
            if (l && typeof l === 'object') {
                lastOne.lenderId = (l as any).id ?? null;
                lastOne.lenderRt = (l as any).rt ?? null;
            }
            lastOne.radicacion = (r && typeof r === 'object' ? (r as any).estado : null) ?? null;
        }

        const [statuses, stepMap] = await Promise.all([statusesPending, stepMapPending]);

        return json(res, 200, { docGen, mocks: statuses, ultima: lastOne, mapa: stepMap });
    }

    if (path === '/api/steps') {
        try {
            const stepMap = JSON.parse(readFileSync(join(HERE, 'steps.json'), 'utf8'));
            const check = (await stepsCheck()) ?? { ok: null, rotas: [] };
            return json(res, 200, { ...stepMap, chequeo: check });
        } catch (e) {
            return json(res, 200, { tronco: [], ramales: {}, chequeo: { ok: false, rotas: [], error: String(e) } });
        }
    }

    // Las cards muestran el hash de la sucursal que se LANZA (el de .flows.json, vía branchHashForSlug),
    // no el de una búsqueda por slug: eran distintos y la card mostraba una sucursal mientras el flujo
    // corría contra otra, con OTRA lista de lenders.
    // País y canales de las sucursales del espacio, para los filtros de la barra izquierda (sólo lectura).
    if (path === '/api/merchant-tags') {
        const hashes = (url.searchParams.get('hashes') || '').split(',').map((s) => s.trim()).filter((h) => /^[0-9a-f]{8}$/i.test(h));
        const target = (url.searchParams.get('target') || 'local').trim();
        const tags: Record<string, any> = hashes.length ? ((await dbopsJson(['merchant-tags', ...hashes], target)) ?? {}) : {};
        for (const [h, t] of Object.entries(tags)) {
            const d = declaredChannelsByHash(h, target);
            if (d && Array.isArray(t?.canales)) t.canales = t.canales.filter((c: string) => d.includes(c));
        }
        return json(res, 200, tags);
    }
    if (path === '/api/branches') {
        const slugs = (url.searchParams.get('slugs') || '').split(',').map((s) => s.trim()).filter(Boolean);
        const target = (url.searchParams.get('target') || 'local').trim();
        const bySlug: Record<string, string> = {};
        for (const s of slugs) { const h = branchHashForSlug(s, target); if (h) bySlug[s] = h; }
        const hashes = [...new Set(Object.values(bySlug))];
        const read = hashes.length ? await dbopsJson(['branches', ...hashes], target) : [];
        // ⚠ «NO PUDE LEER» NO ES «NO ESTÁ». Sin la VPN de dev la consulta falla y antes eso se leía como una lista
        // vacía: cada comercio salía «no está en qa» y el panel los habría deshabilitado todos (2026-10-09).
        if (read === null) {
            return json(res, 200, Object.fromEntries(slugs.map((s) => [s, { hash: bySlug[s] ?? '', unreachable: true }])));
        }
        const rowList: any[] = read ?? [];
        const info = Object.fromEntries(rowList.map((f: any) => [f.hash, f]));

        // Sin RESCATE POR SLUG (hasta el 2026-10-21 se buscaba el comercio por nombre cuando su sucursal no estaba): el
        // registro (`harness.json`) es la verdad. Sin sucursal en esta base, o con una que no existe, la fila sale apagada
        // con el comando que la asocia (`make harness-merchants A="associate …"`), y la corrida no va contra una adivinada.
        // El nombre que le pusiste (`name` del registro) viaja acá, para el rótulo de la fila.
        const setOnes = readFlows().merchants;
        return json(res, 200, Object.fromEntries(slugs.map((s) => {
            const h = bySlug[s];
            const alias = setOnes[s]?.name ? { alias: String(setOnes[s].name) } : {};
            if (h && info[h]?.allied_name) return [s, { hash: h, ...info[h], ...alias }];
            return [s, h ? { hash: h, existe: false, ...alias } : { hash: '', sinFlows: true, ...alias }];
        })));
    }

    // (Se quitó el endpoint /api/activity: la actividad de BD ya NO se pollea durante la corrida —cargaba
    // la BD compartida arrancando un proceso+conexión cada 2s—. La comprobación se hace UNA vez al cerrar
    // la corrida, en child.on('close'), y se vuelca a la consola + .runs.)

    // PRODUCCIÓN, SÓLO PARA MIRAR (`pkg/prod-catalog.ts`, por el conector y Redash): el catálogo con los asesores de prueba
    // y la ficha de un comercio. No hay otra ruta del panel que toque prod: ni celulares, ni siembra, ni asignar.
    if (path === '/api/prod/catalog') {
        // `branches`: de qué comercio de prod es cada sucursal de prod del REGISTRO. El catálogo trae una sucursal por
        // comercio (la del asesor de prueba y la menor), y una asociada a mano puede ser otra: sin esto, saldría apagada.
        const registryBranches = async (rows: any[]) => {
            const known = new Set(rows.flatMap((r: any) => [r.branch, r.test_branch]).filter(Boolean));
            const want = Object.values(readFlows().merchants).map((e) => e.bases.prod?.branch).filter((h): h is string => !!h && !known.has(h));
            const out: Record<string, number> = {};
            for (const r of rows) for (const h of [r.branch, r.test_branch]) if (h) out[h] = r.allied_id;
            try { for (const b of await prodBranches(want)) out[String(b.hash)] = Number(b.allied_id); } catch { /* sin prod: quedan apagadas */ }
            return out;
        };
        const c = catalogCache.get('prod');
        if (c && Date.now() - c.at < 10 * 60_000 && url.searchParams.get('force') !== '1') return json(res, 200, { rows: c.rows, at: c.at, branches: await registryBranches(c.rows) });
        try {
            const rows = await prodCatalog();
            catalogCache.set('prod', { at: Date.now(), rows });
            return json(res, 200, { rows, at: Date.now(), branches: await registryBranches(rows) });
        } catch (e) { return json(res, 200, { rows: null, detail: `no pude leer prod: ${(e as Error).message} (¿VPN de prod?)` }); }
    }
    // LA CLAVE COMPARTIDA DE LOS ASESORES DE PRUEBA EN PROD, para que la PERSONA la pegue al entrar a mano desde su navegador
    // (la ficha la pide al hacer clic en «Copiar contraseña» y va directo al portapapeles: nunca se escribe en la página ni en
    // la consola). El panel no la usa para entrar. Sólo por POST con JSON: un sitio de otro origen no puede mandar eso sin
    // pasar por CORS, que el panel no habilita; y el panel escucha sólo en la interfaz local.
    if (path === '/api/prod/advisor-password' && req.method === 'POST') {
        if (!String(req.headers['content-type'] || '').includes('application/json')) return json(res, 415, { ok: false, detail: 'sólo JSON' });
        const file = join(ROOT, '.env.prod');
        let value = '';
        try {
            const line = readFileSync(file, 'utf8').split('\n').find((l) => /^\s*ALLIED_TEST_ADVISOR_PASSWORD\s*=/.test(l));
            value = line ? line.replace(/^\s*ALLIED_TEST_ADVISOR_PASSWORD\s*=\s*/, '').trim().replace(/^(['"])(.*)\1$/, '$2') : '';
        } catch { /* sin archivo */ }
        if (!value) return json(res, 200, { ok: false, detail: 'falta ALLIED_TEST_ADVISOR_PASSWORD en harness/.env.prod' });
        return json(res, 200, { ok: true, password: value });
    }
    // EL CELULAR DEL ASESOR EN PROD, A MANO. El panel sólo ABRE el navegador en la entrada del canal asesor de la sucursal
    // falsa (la URL la resuelve el servidor, no la manda la página) y la persona entra y maneja. ⛔ No se le engancha NADA
    // de lo que tienen los otros celulares: ni sesión guardada, ni autorrelleno, ni bypass del OTP, ni aprobar la identidad,
    // ni la cuota inicial, ni el traspaso al cliente, ni recordarlo para «Retomar» (su sesión sería la de prod). Y
    // «avanzar», «tocar» y «hasta el final» se niegan mientras el celular sea de prod (`prodPhones`).
    // EL CANAL, como en los otros ambientes, pero sólo los que se abren a mano sin que el panel escriba nada: el ASESOR (su
    // login, en el celular del asesor) y la AUTOGESTIÓN (el registro público, en el del cliente). La tienda no: su pedido lo
    // arma el panel escribiendo en la base (`dbops ecommerce-url`), y en prod no se escribe. El QR tampoco: pide un código
    // de compra que emite la caja de Corbeta.
    if (path === '/api/prod/phone' && req.method === 'POST') {
        const b = await readBody(req);
        const selfService = b?.channel === 'autogestion';
        // En el carril que le tocó a la pestaña, como cualquier otra corrida (antes, siempre el A).
        const lane = laneParam(typeof b?.lane === 'string' ? b.lane : null);
        const id: DeviceId = inLane(selfService ? 'client' : 'advisor', lane);
        let f;
        try { f = await prodMerchant(Number(b?.allied)); }
        catch (e) { return json(res, 200, { ok: false, detail: `no pude leer prod: ${(e as Error).message} (¿VPN de prod?)` }); }
        const entry = selfService ? f.selfServiceUrl : f.entryUrl;
        if (!entry || !f.advisor) return json(res, 200, { ok: false, detail: 'el comercio no tiene asesor de prueba en prod (ni su sucursal de prueba)' });
        // Un celular de prod a la vez: abrir uno cierra el otro.
        await Promise.all([releaseDevice(inLane('advisor', lane)), releaseDevice(inLane('client', lane))]);
        prodPhones.add(id);
        startDeviceLog(`PRODUCCIÓN · ${selfService ? 'autogestión, celular del cliente' : 'celular del asesor'}, A MANO · ${f.merchant?.name ?? ''} · sucursal ${f.advisor.branchHash}`, lane);
        deviceLog(panelOf(id), `⚠ prod: el panel no completa, no avanza y no aprueba nada; ${selfService ? 'te registrás con tu celular y el OTP llega por SMS' : 'entrás y manejás vos'}. Todo lo que hagas es real`);
        try {
            const r = await openDevice(id, entry);
            return json(res, 200, { ok: true, device: id, ...r });
        } catch (e) {
            prodPhones.delete(id);
            return json(res, 200, { ok: false, detail: `el celular no pudo abrir ${entry}: ${(e as Error).message.split('\n')[0]}` });
        }
    }
    if (path === '/api/prod/merchant') {
        const allied = Number(url.searchParams.get('allied'));
        try { return json(res, 200, { ok: true, ...(await prodMerchant(allied)) }); }
        catch (e) { return json(res, 200, { ok: false, detail: `no pude leer prod: ${(e as Error).message} (¿VPN de prod?)` }); }
    }

    // CREAR EL ASESOR DE PRUEBA de un comercio (y su sucursal `b<hash>-fake`) por el conector del admin, el mismo de
    // `bin/pg admin test-advisor`. Sin `apply` sólo devuelve la vista previa. qa usa el admin de dev (comparten base) y
    // producción no está: el conector no la acepta y acá tampoco se ofrece.
    if (path === '/api/test-advisor' && req.method === 'POST') {
        const b = await readBody(req);
        const t = TARGETS.has(String(b?.target)) ? String(b.target) : 'local';
        const adminT = t === 'qa' ? 'dev' : t;
        const allied = Number(b?.allied);
        if (!Number.isInteger(allied) || allied <= 0) return json(res, 400, { ok: false, detail: 'falta el id del comercio' });
        const args = ['admin', 'test-advisor', '--target', adminT, '--allied', String(allied), ...(b?.apply ? ['--apply'] : [])];
        const out = await new Promise<{ ok: boolean; text: string }>((ok) => execFile(PG_BIN, args, { encoding: 'utf8', timeout: 180_000 },
            (err, stdout, stderr) => ok({ ok: !err, text: (String(stdout || '') + String(stderr || '')).trim() || (err ? err.message.split('\n')[0] : '') })));
        if (b?.apply) {
            catalogCache.clear();
            for (const k of [...testAdvisorCache.keys()]) if (k.startsWith(t + '|') || k.startsWith(adminT + '|')) testAdvisorCache.delete(k);
            deviceLog('panel', `${out.ok ? '✓' : '✗'} asesor de prueba del comercio ${allied} en ${adminT}: ${out.text.split('\n').filter(Boolean).slice(-1)[0] || ''}`);
        }
        return json(res, 200, { ok: out.ok, target: adminT, apply: !!b?.apply, text: out.text, command: `bin/pg ${args.join(' ')}` });
    }


    // ── LAS FALLAS (el registro de corridas, `pkg/failure-log.ts`) ──────────────────────────────────────────────────
    // La página de `make harness-failures HTML=1`, REGENERADA en cada pedido: el archivo suelto queda con los datos del
    // momento en que alguien lo generó, y desde el pie del panel lo que se quiere es lo de ahora. Sólo lee el registro
    // de esta máquina (`.runs/registry/`): no toca bases ni sale a la red.
    if (path === '/fallas') {
        execFile(process.execPath, ['bin/failures.ts', '--html'], { cwd: ROOT, timeout: 60_000 }, (err) => {
            const file = join(ROOT, '.runs', 'registry', 'fallas.html');
            if (err || !existsSync(file)) {
                res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
                return res.end(`no pude generar la página de fallas: ${err?.message ?? 'sin archivo'}\n(por consola: make harness-failures HTML=1)`);
            }
            res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
            res.end(readFileSync(file));
        });
        return;
    }

    // ── EL REGISTRO DE COMERCIOS (`harness.json`, ver `pkg/flows.ts`) ──────────────────────────────────────────────
    // LAS GRABACIONES: los videos de `make harness-run` (`pkg/recordings.ts`). La lista se lee en cada pedido: la corrida
    // que termina la agrega al índice y el panel la ve en su próxima consulta. Desde el panel no se agregan ni se borran.
    if (path === '/api/recordings') return json(res, 200, listRecordings());
    // El video, con `Range`: sin eso el reproductor no puede adelantar ni volver (Safari ni siquiera lo arranca).
    const rec = /^\/api\/recordings\/([\w.+-]+)\/video$/.exec(path);
    if (rec) {
        const f = recordingVideo(rec[1]);
        if (!f) return json(res, 404, { error: 'no hay esa grabación' });
        const size = statSync(f).size;
        const type = f.endsWith('.webm') ? 'video/webm' : 'video/mp4';
        const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ''));
        if (range) {
            const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
            const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
            if (start >= size || start > end) { res.writeHead(416, { 'content-range': `bytes */${size}` }); return res.end(); }
            res.writeHead(206, { 'content-type': type, 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 });
            return void createReadStream(f, { start, end }).pipe(res);
        }
        res.writeHead(200, { 'content-type': type, 'accept-ranges': 'bytes', 'content-length': size });
        return void createReadStream(f).pipe(res);
    }

    // La barra son sus entradas con `panel: true`, en el orden del archivo. Se lee en cada pedido: lo que agrega o asocia
    // `make harness-merchants` se ve al recargar. El panel NO agrega comercios (eso es el CLI); sólo renombra la fila y
    // la saca de la barra.
    if (path === '/api/registry') {
        return json(res, 200, Object.entries(readFlows().merchants)
            .filter(([, v]) => v.panel)
            .map(([slug, v]) => ({
                slug, name: v.name || slug, country: v.country || '', note: v.note || '', channels: v.channels || null,
                allied_name: v.allied_name || '', amount: v.amount || null,
                // Lo de cada base (sucursal, ids, slug, asesor de prueba): el panel lo muestra antes de medir el ambiente.
                bases: v.bases,
                // La de prod: con ella se encuentra el comercio en el catálogo de prod (ahí el id y el slug pueden ser otros).
                prod_branch: v.bases.prod?.branch || '',
            })));
    }

    if (path === '/api/fav' && req.method === 'POST') {
        const b = await readBody(req);
        const action = String(b.accion || '');
        const flows = readFlows();
        const slug = String(b.slug || '').trim();
        const cur = flows.merchants[slug];
        if (!cur) return json(res, 400, { ok: false, msg: `no conozco '${slug}'` });
        // El SLUG no cambia al renombrar: es la clave con la que `bin/advisor <slug>` ya funciona y la que puede estar en
        // un comando guardado. El nombre es la etiqueta de la fila.
        if (action === 'rename') {
            const nameValue = String(b.name || '').trim();
            if (!nameValue) return json(res, 400, { ok: false, msg: 'falta nombre' });
            cur.name = nameValue;
            writeFlows(flows);
            return json(res, 200, { ok: true, slug, name: nameValue });
        }
        // Quitar de la barra no borra la entrada: sus sucursales siguen sirviendo para correr por consola.
        if (action === 'remove') { cur.panel = undefined; writeFlows(flows); return json(res, 200, { ok: true }); }
        return json(res, 400, { ok: false, msg: `acción desconocida: ${action}` });
    }


    // lenders de la sucursal (la que usa el launch) → [{id, name, rt, product, branch_status}]
    if (path === '/api/lenders') {
        const slug = (url.searchParams.get('slug') || '').trim();
        const target = (url.searchParams.get('target') || 'local').trim();
        // Con el canal asesor fuera de local, la sucursal es la falsa del comercio (`advisorBranch`): sus entidades.
        const hash = url.searchParams.get('channel') === 'asesor' ? await advisorBranch(slug, target) : branchHashForSlug(slug, target);
        if (!hash) return json(res, 200, { hash: '', lenders: [], msg: `sin branch_hash en .flows.json para '${slug}'` });
        const r = await dbopsJson(['lenders-for', hash], target);
        // Si la consulta falla, `dbops` devuelve {error}. Antes se normalizaba a [] y el panel dibujaba
        // el recorrido VACÍO, indistinguible de "este comercio no tiene entidades" — así se escondió
        // durante días que contra dev la query moría por una columna ausente (F-64). El error se pasa.
        if (!Array.isArray(r)) {
            const msg = r && typeof r === 'object' && 'error' in r ? String((r as any).error) : 'no devolvió una lista';
            return json(res, 200, { hash, lenders: [], mockPA: await usesMockPA(target), msg: `✗ la consulta de entidades falló: ${msg}` });
        }
        return json(res, 200, { hash, lenders: r, mockPA: await usesMockPA(target) });
    }

    /* EN QUÉ CATEGORÍA CAE EL CASO en cada entidad CreditopX (rt=2) del comercio: Premium, Segunda
     * oportunidad… La categoría es la primera cuyas reglas cumple el caso, en el orden de `priority`, y decide
     * la cuota inicial, el plazo, el monto y el codeudor. Lo contesta el simulador del backend (el de la
     * pantalla de reglas del backoffice), no una copia nuestra de las reglas: `bin/category.ts`.
     * ⚠ SÓLO LOCAL: el simulador corre adentro del contenedor; en dev y staging su endpoint pide un token del
     * pool staff de Cognito, que el harness no tiene. */
    // ¿Qué valores ponen el caso en ESTA categoría de esta entidad? (`bin/category.ts solve`, con el simulador del
    // backend de oráculo). Sólo local, como la predicción.
    if (path === '/api/category-solve' && req.method === 'POST') {
        const b = await readBody(req);
        if (String(b.target || 'local') !== 'local') return json(res, 200, { ok: false, reason: 'sólo en local: el simulador corre en el contenedor del backend' });
        const out = await runCategory(['solve'], JSON.stringify({ lender: Number(b.lenderId), target: b.category, occupations: b.occupations || [], case: b.case || {} }));
        return json(res, 200, out.error ? { ok: false, reason: out.error } : out);
    }

    if (path === '/api/category-preview' && req.method === 'POST') {
        const b = await readBody(req);
        if (String(b.target || 'local') !== 'local')
            return json(res, 200, { available: false, msg: 'La predicción de categoría es sólo local: en dev y staging el simulador pide un token de staff.' });
        const hash = branchHashForSlug(String(b.slug || ''), 'local');
        if (!hash) return json(res, 200, { available: false, msg: 'Este comercio no tiene sucursal en local.' });
        const all = await dbopsJson(['lenders-for', hash], 'local');
        const lenders = (Array.isArray(all) ? all : [])
            .filter((l: any) => Number(l.rt) === 2 && Number(l.lender_status) === 1 && Number(l.branch_status) === 1)
            .map((l: any) => ({ id: Number(l.id), name: String(l.name) }));
        if (!lenders.length) return json(res, 200, { available: true, lenders: [], msg: 'Sin entidades CreditopX activas: las categorías son de esa familia.' });
        const out = await runCategory(['predict'], JSON.stringify({ lenders, case: b.case || {} }));
        return json(res, 200, out.error ? { available: false, msg: out.error } : { available: true, ...out });
    }

    // QUÉ CANALES DE ENTRADA APLICAN a esta sucursal. El servidor decide la POLÍTICA y la UI sólo la
    // dibuja: si la UI re-derivara la regla, habría dos definiciones de "este comercio es Corbeta".
    //
    // La regla, con lo verificado (findings F-85):
    //  · **QR sólo en comercios Corbeta.** `RegisterCellPhoneController@oldIndex` redirige al
    //    self-service ÚNICAMENTE a los allieds del `Setting('corbeta_allieds')`; para el resto el QR cae
    //    en `registrar-celular/{hash}`, que es el mismo tronco del asesor → ofrecerlo sería una perilla
    //    que no mueve nada (mismo criterio que `CAPS`).
    //  · **Autogestión en todos los que no son Corbeta.** Es una PUERTA, no una configuración: entra por
    //    `/self-service/{hash}/solicitar`, que es público en cualquier comercio. Ofrecerlo siempre es lo
    //    honesto — si el comercio NO tiene «Habilitar auto gestión» prendido, el recorrido igual sirve
    //    para VER qué hace el flujo sin asesor (que es una pregunta legítima), y lo que cambia es el
    //    desenlace, no si la puerta abre. Filtrarlo por `allieds.self_managed` costaría una consulta más
    //    y escondería justamente el caso que uno quiere comparar.
    //  · **En Corbeta, SÓLO QR.** Decisión de Miguel, y es la correcta para lo que el panel es: correr el
    //    recorrido de PRODUCCIÓN. En un comercio Corbeta el cliente entra escaneando el QR de la caja; no
    //    hay asesor ni carrito. Ofrecer los otros dos invitaba justo a la confusión que apareció en la
    //    primera corrida.
    //    ⚠ Ojo con el "por qué": asesor en Corbeta **no está roto** (F-85, verificado — devuelve un handoff
    //    al celular del cliente, `explicacion-de-flujo` + modal de WhatsApp, estado 1→3, y aterriza en las
    //    mismas pantallas del self-service). Se apaga porque NO ES EL CAMINO DE PRODUCCIÓN, no porque falle.
    //    El gate es una baranda del panel, no una prohibición: por CLI sigue disponible
    //    (`bin/advisor <slug>` no consulta esta política).
    if (path === '/api/canales') {
        const slug = (url.searchParams.get('slug') || '').trim();
        const target = (url.searchParams.get('target') || 'local').trim();
        const hash = branchHashForSlug(slug, target);
        if (!hash) return json(res, 200, { hash: '', corbeta: false, canales: ['asesor', 'autogestion', 'ecommerce'], msg: `sin branch_hash para '${slug}'` });
        const m = await measureChannels(hash, target);
        // Si la consulta falla no se adivina: se deja el set completo y se dice por qué. Inferir "no es
        // Corbeta" ante un error escondería el canal QR justo cuando sí corresponde.
        if (!m.ok) return json(res, 200, { hash, corbeta: null, canales: ['asesor', 'autogestion', 'ecommerce', 'qr'], msg: `no pude determinar si es Corbeta (${m.msg})` });
        const { r, corbeta, auto = [], autoMotivo: autoReason } = m;
        const measured = corbeta ? ['qr'] : ['asesor', 'autogestion', 'ecommerce', ...auto];
        const declared = declaredChannels(slug);
        // En el ORDEN de la declaración: el primero es el que se preselecciona si el sugerido no está.
        const offered = declared ? declared.filter((c) => measured.includes(c)) : measured;
        return json(res, 200, {
            hash, corbeta, alliedId: (r as any).alliedId ?? null,
            canales: offered,
            ...(declared ? { declarados: declared } : {}),
            autoMotivo: autoReason,
            // Qué canal viene PRESELECCIONADO. No es cosmético: asesor y autogestión se ven idénticos en
            // pantalla y el default equivocado hace que la corrida pruebe el otro camino sin avisar —
            // pasó el 2026-09-09 y costó dos vueltas de diagnóstico. Un comercio con «Habilitar auto
            // gestión» prendido abre en su canal; el resto sigue abriendo en asesor.
            // ⚠ Es un DEFAULT, no un candado: los otros canales siguen ofrecidos y clickeables, porque
            // correr un comercio autogestionado por el canal del asesor es una comparación legítima.
            sugerido: ((p: string) => offered.includes(p) ? p : offered[0] ?? p)(corbeta ? 'qr' : (r as any).selfManaged === true ? 'autogestion' : 'asesor'),
        });
    }

    // prende/apaga un lender en la sucursal (lenders_by_allied_branches.status)
    if (path === '/api/lender-toggle' && req.method === 'POST') {
        const b = await readBody(req);
        // ⚠ SÓLO EN LOCAL, como los flags del comercio: escribe el lender (o el comercio) para TODO el equipo en dev/qa/staging.
        if (String(b.target || 'local') !== 'local') return json(res, 403, { ok: false, msg: `las entidades se encienden sólo en local (target ${b.target})` });
        const hash = branchHashForSlug(String(b.slug || ''), String(b.target || 'local'));
        if (!hash || !b.lenderId) return json(res, 400, { ok: false, msg: 'falta slug/lenderId' });
        const r = await dbopsJson(['lender-set', hash, String(b.lenderId), b.status ? '1' : '0'], String(b.target || 'local'));
        return json(res, 200, r || { ok: false, msg: 'falló el toggle (ver consola del panel)' });
    }

    // los flags del COMERCIO de la sucursal (hoy `initial_fee`) → {ok, alliedId, allied, flags}
    if (path === '/api/merchant-flags' && req.method === 'GET') {
        const target = String(url.searchParams.get('target') || 'local');
        const hash = branchHashForSlug(String(url.searchParams.get('slug') || ''), target);
        if (!hash) return json(res, 400, { ok: false, msg: 'falta slug' });
        const r = await dbopsJson(['merchant-flags', hash], target);
        return json(res, 200, r || { ok: false, msg: 'no se pudieron leer los flags del comercio' });
    }

    // prende/apaga un flag del COMERCIO. ⚠ SÓLO EN LOCAL, y no es por la guarda de `dbops` (que igual
    // frenaría la base compartida): escribe `allieds`, o sea el comercio de TODO el equipo en dev/qa/staging.
    if (path === '/api/merchant-flag' && req.method === 'POST') {
        const b = await readBody(req);
        const target = String(b.target || 'local');
        if (target !== 'local') return json(res, 403, { ok: false, msg: `los flags del comercio sólo se cambian en local (target ${target})` });
        const hash = branchHashForSlug(String(b.slug || ''), target);
        if (!hash || !b.flag) return json(res, 400, { ok: false, msg: 'falta slug/flag' });
        const r = await dbopsJson(['merchant-flag-set', hash, String(b.flag), b.value ? '1' : '0'], target);
        return json(res, 200, r || { ok: false, msg: 'no se pudo cambiar el flag (ver consola del panel)' });
    }

    // fija el orden de los lenders del comercio (lenders_by_allieds.sort) desde una lista de ids
    if (path === '/api/lender-sort' && req.method === 'POST') {
        const b = await readBody(req);
        // ⚠ SÓLO EN LOCAL, como los flags del comercio: escribe el lender (o el comercio) para TODO el equipo en dev/qa/staging.
        if (String(b.target || 'local') !== 'local') return json(res, 403, { ok: false, msg: `las entidades se reordenan sólo en local (target ${b.target})` });
        const hash = branchHashForSlug(String(b.slug || ''), String(b.target || 'local'));
        const order = Array.isArray(b.order) ? b.order.map((x: any) => Number(x)).filter((n: number) => n > 0) : [];
        if (!hash || !order.length) return json(res, 400, { ok: false, msg: 'falta slug/order' });
        const r = await dbopsJson(['lender-sort', hash, order.join(',')], String(b.target || 'local'));
        return json(res, 200, r || { ok: false, msg: 'falló el orden' });
    }

    // status por lender del mock de pre-aprobados: { "<lenderId>": "approved|rejected|pending" }. El mock lo lee por request.
    if (path === '/api/pa-statuses') {
        if (req.method === 'POST') {
            const b = await readBody(req);
            const map = b && typeof b.map === 'object' && b.map ? b.map : {};
            try { writeFileSync(PA_STATUS_FILE, JSON.stringify(map)); } catch { /* */ }
            return json(res, 200, { ok: true, map });
        }
        try { return json(res, 200, JSON.parse(readFileSync(PA_STATUS_FILE, 'utf8'))); } catch { return json(res, 200, {}); }
    }

    // Abre el ADMIN de legacy-application ya logueado, en su propia ventana. Para ver con los ojos lo
    // que un cambio hizo en las pantallas de configuración —comercios, entidades, puntos de venta—, que
    // es donde vive la mitad de la config que el flujo después lee.
    //
    // Abre el admin del target elegido. En LOCAL entra sin contraseña (`bin/admin-session` emite la sesión
    // con el guard real de Laravel); en dev y staging abre la URL con un perfil de navegador persistente,
    // así que te logueás una vez. Producción no está: es el panel con el que se corren pruebas.
    // El proceso se lanza suelto y vive mientras la ventana esté abierta: no bloquea ni compite.
    if (path === '/api/open-admin' && req.method === 'POST') {
        const b = await readBody(req);
        const routePath = typeof b.ruta === 'string' && b.ruta.startsWith('/') ? b.ruta : '/aliados';
        const target = TARGETS.has(String(b.target)) ? String(b.target) : 'local';

        // `qa` no tiene admin propio: comprobado el 2026-08-26, `admin.qa.creditop.com` no resuelve.
        // Se avisa en vez de abrir una ventana en blanco.
        if (target === 'qa') {
            return json(res, 400, { ok: false, msg: 'qa no tiene admin propio — usá dev, que comparte la misma base' });
        }

        try {
            const childProc = spawn('node', ['dev/open-admin.ts', routePath, target], { cwd: ROOT, stdio: 'ignore', detached: true });
            childProc.unref();
            const note = target === 'local'
                ? 'ya logueado'
                : 'te logueás vos la primera vez; después el perfil recuerda';
            return json(res, 200, { ok: true, msg: `abriendo el admin de ${target} en ${routePath} — ${note}` });
        } catch (e) {
            return json(res, 500, { ok: false, msg: `no se pudo abrir el admin: ${String(e).slice(0, 160)}` });
        }
    }

    if (path === '/api/launch' && req.method === 'POST') {
        const b = await readBody(req);
        if (!b.slug) return json(res, 400, { ok: false, msg: 'falta slug del comercio' });
        // ⚠ CON CENTRALES DICTADAS (Mimic: dev, qa y staging) la corrida hace lo que el caminador: le DICTA el caso al lambda y NO siembra el buró.
        // Sembrar hacía que Experian saliera de caché y el lambda no se consultara (así se tapó un 404 durante cuatro
        // corridas), y sin sembrar nadie le dictaba nada: Agildata contestaba «sin empleo» y Burós no se usaba (2026-10-09).
        const launchTarget = String(b.target || 'local');
        const { COMPANY_LAMBDA } = await import('../pkg/risk-lambda.ts');
        // En local no: ahí el panel inyecta el buró como siempre (Mimic también atiende local, pero el lanzamiento local
        // sigue sembrando).
        const dictated = launchTarget !== 'local' && !!COMPANY_LAMBDA[launchTarget];
        const dictation = dictated && b.order ? await dictateCompanyCase(b.order, launchTarget) : null;
        const launched = await launch(String(b.slug), {
            income: Number(b.income) || undefined,
            score: Number(b.score) || undefined,
            name: b.name ? String(b.name) : undefined,
            documentType: b.documentType ? String(b.documentType) : undefined,
            document: b.document ? String(b.document) : undefined,
            gender: b.gender ? String(b.gender) : undefined,
            age: Number(b.age) || undefined,
            negatives: b.negatives !== undefined && b.negatives !== '' ? Number(b.negatives) : undefined,
            consulted: b.consulted !== undefined && b.consulted !== '' ? Number(b.consulted) : undefined,
            delinquencies: b.delinquencies !== undefined && b.delinquencies !== '' ? Number(b.delinquencies) : undefined,
            categories: Array.isArray(b.categories) && b.categories.length ? JSON.stringify(b.categories).slice(0, 8000) : undefined,
            occupation: b.occupation ? String(b.occupation) : undefined,
            dob: b.dob ? String(b.dob) : undefined,
            expeditionDate: b.expeditionDate ? String(b.expeditionDate) : undefined,
            email: b.email ? String(b.email) : undefined,
        }, launchTarget, dictated ? false : b.inject !== false, String(b.stepTarget || 'monto'), Number(b.amount) || 0, Number(b.paDelay) || 0, String(b.canal || 'asesor'), dictated ? false : !!b.omitExperian, String(b.front || 'auto'));
        if (launched.ok && dictation) deviceLog('panel', `burós dictados a Mimic (${dictation.detalle}): ${(dictation.burós || []).join(' · ')}`);
        return json(res, 200, launched);
    }

    // Qué frontend puede usar este target: `ambiente` vacío = no tiene deploy configurado (su E2E_BASE_URL
    // apunta a localhost) → el panel deshabilita esa opción en vez de ofrecer una perilla inerte.
    if (path === '/api/front') {
        const t = (url.searchParams.get('target') || 'local').trim();
        return json(res, 200, { target: t, ambiente: await environmentFront(t), local: 'http://localhost:5174' });
    }

    // Miniaturas de la consola: sirve los screenshots que shot() deja en .auth/. Basename estricto
    // (sin rutas, solo .png) — la consola pide /shots/<archivo> y pinta la miniatura bajo la línea 📸.
    if (path.startsWith('/shots/') && req.method === 'GET') {
        const name = decodeURIComponent(path.slice('/shots/'.length));
        if (!/^[\w][\w.-]*\.png$/.test(name)) { res.writeHead(400); return res.end(); }
        const f = join(ROOT, '.auth', name);
        if (!existsSync(f)) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'private, max-age=300' });
        return res.end(readFileSync(f));
    }

    /* IMÁGENES DE PRUEBA (`harness/images/`), para que un comercio sembrado no salga con el logo de otro.
     *
     * POR QUÉ ACÁ Y NO EN OTRO LADO. `allieds.image` es un **varchar(255)**, así que un data URI está
     * descartado —no entra ni el más chico—: tiene que ser una URL que el NAVEGADOR alcance. Las tres
     * alternativas eran peores: MinIO existe en local pero para los documentos, y no está levantado
     * (pedirlo sólo para ver un logo es desproporcionado); `public/` del wizard es OTRO repo y meterle
     * assets de prueba lo ensucia; y un servidor estático propio es un proceso más que hay que
     * acordarse de arrancar. El panel, en cambio, YA está arriba siempre que estés probando visualmente
     * — y ya sirve PNG para las miniaturas de la consola, justo arriba.
     *
     * ⚠ Si el panel está abajo, el logo da 404 y el comercio sale sin imagen. Es el modo de falla
     * correcto: mejor sin logo que con el de otro comercio, que es lo que confunde de verdad.
     *
     * Mismo guard estricto que `/shots/`: basename, sólo `.png`, sin rutas. */
    if (path.startsWith('/images/') && req.method === 'GET') {
        const name = decodeURIComponent(path.slice('/images/'.length));
        if (!/^[\w][\w.-]*\.png$/.test(name)) { res.writeHead(400); return res.end(); }
        const f = join(ROOT, 'images', name);
        if (!existsSync(f)) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'private, max-age=300' });
        return res.end(readFileSync(f));
    }

    // Precalienta el wizard local (Vite) sin correr el spec ni tocar la BD: `bin/advisor <slug> preboot`.
    // Existe porque el cold-boot se pagaba DENTRO de la corrida (304s medidos el 2026-08-19 contra ~11s
    // con el wizard tibio). NO escribe en RUN_LOG: no es una corrida, y ensuciaría la consola de la
    // última. Uno a la vez, y nunca durante una corrida (reiniciaría el :5174 que la corrida usa).
    // ── El visor de un celular con motor Selenium ─────────────────────────────────────────────────────
    // La librería de noVNC sale del contenedor (`/novnc/*` → :7900) para servirla desde ESTE origen: así
    // el panel arma su propio visor mínimo —sólo la pantalla, escalada al marco— sin las barras de noVNC.
    // `/novnc/<puerto>/…`: el puerto es el noVNC de UN celular (sólo los de `SELENIUM_BOXES`), así el visor
    // de cada uno no depende de que el otro contenedor esté arriba.
    const novnc = /^\/novnc\/(\d+)\/(.*)$/.exec(path);
    if (novnc && req.method === 'GET') {
        const port = Number(novnc[1]);
        if (!Object.values(SELENIUM_BOXES).some((b) => b.vncPort === port)) { res.writeHead(404); return res.end(); }
        const upstream = `http://127.0.0.1:${port}/` + novnc[2].replace(/\.\.+/g, '');
        return get(upstream, (up) => {
            res.writeHead(up.statusCode || 502, { 'content-type': up.headers['content-type'] || 'application/octet-stream', 'cache-control': 'no-store' });
            up.pipe(res);
        }).on('error', () => { res.writeHead(502); res.end(); });
    }
    // El portal SIMULADO de una entidad (`mock-bank/index.html`): el destino del traspaso de un AGREGADOR en el
    // celular del cliente. Lo sirve el panel porque el contenedor no alcanza un archivo de la Mac.
    if (path === '/mock-bank' && req.method === 'GET') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        return res.end(readFileSync(join(ROOT, 'mock-bank', 'index.html')));
    }
    if (path === '/device-view' && req.method === 'GET') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        return res.end(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Celular</title>
<style>html,body{margin:0;height:100%;overflow:hidden;background:transparent}#screen{width:100%;height:100%}</style></head>
<body><div id="screen"></div><script type="module">
const port = Number(new URLSearchParams(location.search).get('vnc')) || 7900;
const { default: RFB } = await import('/novnc/' + port + '/core/rfb.js');
const ws = 'ws://127.0.0.1:' + port + '/websockify';
// Reintenta mientras el contenedor arranca o se reinicia; si el celular se cerró, deja de insistir (≈1 min).
let tries = 0;
const connect = () => {
  const rfb = new RFB(document.getElementById('screen'), ws);
  rfb.scaleViewport = true; rfb.resizeSession = false; rfb.background = 'transparent';
  rfb.addEventListener('connect', () => { tries = 0; });
  rfb.addEventListener('disconnect', () => { if (++tries < 40) setTimeout(connect, 1500); });
};
connect();
</script></body></html>`);
    }

    /* ── LAS RECETAS DE BACKOFFICE (la vista «Backoffice» del panel, 2026-12-07) ──────────────────────────────────────
     * Las recetas de `harness/backoffice/*.json` (`pkg/backoffice-recipes.ts`, el mismo motor que `make harness-backoffice`)
     * corren en la PC `backoffice`: un Chromium de escritorio con el backoffice LOCAL (:5175) que se ve y se toca en el
     * editor, como la del admin. Una a la vez. Lo que hace cada paso va a la consola del carril A y a `/api/backoffice`.
     *   GET  /api/backoffice          las recetas (con los rótulos de sus pasos), si el backoffice local contesta y la corrida
     *   POST /api/backoffice/run      {recipe, params, inspect, confirm}: arranca; una que escribe pide `confirm` = su clave
     *   POST /api/backoffice/stop     para antes del paso siguiente
     * ⚠ Sólo local: el backoffice desplegado entra con Cognito y su base es la compartida. */
    if (path === '/api/backoffice' && req.method === 'GET') {
        const { recipes, errors } = loadRecipes();
        const targets: Record<string, { url: string; up: boolean; session?: boolean }> = {};
        await Promise.all(Object.entries(BACKOFFICE_URLS).map(async ([t, url]) => {
            let up = false;
            try { up = (await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(2500) })).status < 500; } catch { }
            targets[t] = { url, up, ...(t === 'local' ? {} : { session: existsSync(boSessionFile(t)) }) };
        }));
        return json(res, 200, {
            url: BACKOFFICE_URL, up: targets.local.up, targets, target: boTarget, errors,
            recipes: recipes.map((r) => ({ key: r.key, name: r.name, description: r.description, writes: r.writes, targets: r.targets, params: r.params, steps: r.steps.map((st) => stepLabel(st)) })),
            run: boRun, open: openDevices().includes('backoffice'),
        });
    }
    if (path === '/api/backoffice/stop' && req.method === 'POST') {
        if (boRun?.running) boRun.cancel = true;
        return json(res, 200, { ok: true });
    }
    if (path === '/api/backoffice/run' && req.method === 'POST') {
        const b = await readBody(req);
        const r = findRecipe(String(b.recipe || ''));
        if (!r) return json(res, 404, { ok: false, detail: 'no hay esa receta' });
        if (boRun?.running) return json(res, 409, { ok: false, detail: `ya corre «${boRun.name}»` });
        const target = String(b.target || 'local');
        if (!BACKOFFICE_URLS[target]) return json(res, 400, { ok: false, detail: `no hay backoffice de ${target}` });
        if (!r.targets.includes(target)) return json(res, 400, { ok: false, detail: `«${r.name}» corre sólo en ${r.targets.join(', ')}` });
        const inspect = !!b.inspect;
        if (r.writes && !inspect && b.confirm !== r.key) return json(res, 400, { ok: false, detail: 'esta receta escribe: falta confirmarla' });
        const { values, problems } = resolveParams(r, b.params || {});
        if (problems.length) return json(res, 400, { ok: false, detail: problems.join(' · ') });
        const run: BoRun = { recipe: r.key, name: r.name, target, params: values, inspect, running: true, at: Date.now(), steps: r.steps.map((st) => ({ label: stepLabel(st, values), state: 'pending' })), cancel: false };
        boRun = run;
        void (async () => {
            const log = (l: string) => deviceLog('backoffice', l);
            try {
                startDeviceLog(`backoffice · ${r.name}${inspect ? ' (inspección)' : ''} · ${Object.entries(values).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
                if (!openDevices().includes('backoffice') || boTarget !== target) {
                    const o = await openBackofficePC(target);
                    if (o.needsLogin) throw new Error(`el backoffice de ${target} pide entrar: entrá vos una vez en la PC y volvé a correrla`);
                }
                const page = devicePage('backoffice');
                if (!page) throw new Error('la PC del backoffice no abrió');
                log(`  en ${target} (${BACKOFFICE_URLS[target]})`);
                const res2 = await runRecipe(page, r, values, {
                    log,
                    step: (i, state, label) => { run.steps[i] = { label, state }; },
                    cancelled: () => run.cancel,
                }, { inspect, base: BACKOFFICE_URLS[target], otp: target === 'local' ? 'candado' : 'typed', autoLogin: target === 'local' });
                void boSaveSession(target);
                run.result = { ok: res2.ok, stopped: res2.stopped, failed: res2.failed, status: res2.status, say: res2.say, steps: res2.steps };
            } catch (e) {
                const why = (e as Error).message.split('\n')[0];
                log('✗ ' + why);
                run.result = { ok: false, failed: why };
            } finally {
                run.running = false;
                run.until = Date.now();
            }
        })();
        return json(res, 200, { ok: true, run });
    }

    // ── Los celulares como navegadores aislados (`panel/devices.ts`) ────────────────────────────────
    // `POST /api/device/client/open` arma el pedido de la tienda del panel —la misma URL base64 que usa
    // la corrida (`dbops ecommerce-url`)— y abre el checkout en el contexto del cliente. Por ahora sólo
    // navega: el bypass del OTP y la siembra del buró vienen después.
    // El celular: `admin`, o un rol con su carril (`advisor`, `client-c`…). Uno de un carril que este panel no tiene, 404.
    const deviceRoute = /^\/api\/device\/((?:client|advisor)(?:-[b-h])?|admin|backoffice)(?:\/(open|state|shot|stream|close|input|reload|tab|tap|advance|advance-all|advance-stop|saved|resume|menu|goto|blockers))?$/.exec(path);
    if (deviceRoute && isDeviceId(deviceRoute[1])) {
        const id = deviceRoute[1] as DeviceId, action = deviceRoute[2] || 'state';
        if (action === 'open' && req.method === 'POST' && !isDesktop(id)) {
            devicesOpening++;
            res.once('close', () => { devicesOpening--; });
        }
        if (action === 'state') return json(res, 200, { ...deviceState(id), note: deviceNotes.get(id) ?? null, advancing: advancing.has(id) });
        // Recargar la página del celular (el botón que aparece al pararse sobre él). Queda en la consola.
        if (action === 'reload' && req.method === 'POST') {
            if (!deviceState(id).open) return json(res, 200, { ok: false, open: false });
            deviceLog(id, '↻ página recargada a mano');
            const ok = await deviceReload(id).catch((e) => { deviceLog(id, '✗ no recargó: ' + (e as Error).message.split('\n')[0]); return false; });
            return json(res, 200, { ok, ...deviceState(id) });
        }
        // «Abrir en pestaña»: lo que muestra el celular, en una pestaña del navegador de quien usa el panel, para verlo en
        // ESCRITORIO. El celular es otro navegador y su sesión de asesor no está en el tuyo: abrir la URL a secas cae en el
        // login. Pero las cookies de `localhost` no distinguen puerto, así que el panel (:5195) le pone las del celular
        // (`_session`, `_at`, `_rt`) a tu navegador y redirige al wizard (:5174), que las recibe. Sólo con el front LOCAL:
        // a un front desplegado no se le pueden poner cookies desde acá, y ahí la pestaña pide entrar.
        // ⚠ Pisa en tu navegador las cookies de `localhost` con esos nombres, también para otra app local que los use.
        if (action === 'tab') {
            const st = deviceState(id);
            if (!st.open || !st.url) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('El celular no tiene nada abierto.'); }
            const target = new URL(st.url), panelHost = (req.headers.host ?? '').replace(/:\d+$/, '');
            const local = ['localhost', '127.0.0.1'].includes(target.hostname) && target.hostname === panelHost;
            const cookies = local ? ((await deviceStorage(id).catch(() => null))?.cookies ?? []).filter((c) => (c.domain ?? '').replace(/^\./, '') === target.hostname) : [];
            const setCookie = cookies.map((c) => [`${c.name}=${c.value}`, `Path=${c.path || '/'}`,
                ...(c.expires && c.expires > 0 ? [`Expires=${new Date(c.expires * 1000).toUTCString()}`] : []),
                ...(c.httpOnly ? ['HttpOnly'] : []), ...(c.secure ? ['Secure'] : []), `SameSite=${c.sameSite || 'Lax'}`].join('; '));
            deviceLog(id, `↗ abierto en una pestaña del navegador${setCookie.length ? ` con la sesión del celular (${setCookie.length} cookies)`
                : local ? ' (el celular no tiene sesión que pasar)' : ` sin su sesión: ${target.hostname} no es el host del panel (${panelHost || '¿?'}), puede pedir entrar`}`);
            res.writeHead(302, { location: st.url, 'cache-control': 'no-store', ...(setCookie.length ? { 'set-cookie': setCookie } : {}) });
            return res.end();
        }
        // La pantalla en vivo como video MJPEG: un `<img>` la muestra sola. Cada cuadro llega cuando la pantalla cambia.
        if (action === 'stream') {
            res.writeHead(200, { 'content-type': 'multipart/x-mixed-replace; boundary=frame', 'cache-control': 'no-store', connection: 'keep-alive' });
            // ⚠ CHROME PINTA EL MJPEG UN CUADRO ATRASADO: una parte se muestra recién cuando empieza la SIGUIENTE. Con la
            // pantalla quieta, el último cuadro no se veía nunca y el panel quedaba en el anterior (el esqueleto de la
            // cuota inicial con el formulario ya cargado, 2026-10-13). Medido en Chromium sin ventana con dos cuadros y
            // silencio: separador antes o después, se ve el primero; repitiendo el último, se ve el último. Así que cada
            // cuadro se repite una vez, salvo que ya haya llegado otro.
            let pending: NodeJS.Timeout | null = null;
            const part = (jpeg: Buffer) => { if (res.writableEnded) return; res.write(`--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ${jpeg.length}\r\n\r\n`); res.write(jpeg); res.write('\r\n'); };
            const stop = await deviceStream(id,
                (jpeg) => { part(jpeg); if (pending) clearTimeout(pending); pending = setTimeout(() => { pending = null; part(jpeg); }, 150); },
                () => { if (!res.writableEnded) res.end(); }).catch(() => null);
            if (!stop) { res.end(); return; }
            req.on('close', () => { if (pending) clearTimeout(pending); stop(); });
            return;
        }
        if (action === 'shot') {
            const png = await deviceShot(id).catch(() => null);
            if (!png) { res.writeHead(404); return res.end(); }
            res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'no-store' });
            return res.end(png);
        }
        if (action === 'close' && req.method === 'POST') {
            if (id === 'backoffice') await boSaveSession(boTarget).catch(() => false);   // la sesión de lab, al día (Cognito la renueva)
            await releaseDevice(id); return json(res, 200, { ok: true });
        }
        // Lo que quedó guardado de este celular (después de reiniciar el panel), y «Retomar»: abrirlo ahí con su sesión.
        if (action === 'saved') {
            const s = readSaved()[id];
            if (!s || deviceState(id).open) return json(res, 200, { saved: false });
            return json(res, 200, { saved: true, url: s.url, savedAt: s.savedAt, target: s.meta.target, slug: s.meta.slug, channel: s.meta.channel });
        }
        if (action === 'resume' && req.method === 'POST') {
            const s = readSaved()[id];
            if (!s) return json(res, 200, { ok: false, detail: 'no hay nada guardado de este celular' });
            const t = s.meta.target, phone = s.meta.phone;
            if (t === 'prod') return json(res, 200, { ok: false, detail: 'en prod no se retoma un celular' });
            if (phone && !sharedOtp(t)) {
                const bp = await dbopsJson(['otp-bypass-add', phone], t);
                if (bp?.ok) { deviceBypass.set(id, { target: t, puesto: bp.puesto }); deviceOtp.set(id, phone.slice(-4)); }
            }
            try {
                const r = await openDevice(id, s.url, { session: s.storage ?? undefined, autofill: caseAutofill(s.meta.order, t) });
                otpFromService(id, t, phone);
                rescueIdentity(id, t, roleOf(id) === 'client' ? phone : undefined); rescueDownPayment(id, t, roleOf(id) === 'client' ? phone : ''); watchFrontExceptions(id, t); watchCategories(id, t);
                rememberDevice(id, s.meta);
                if (roleOf(id) === 'advisor') watchAdvisorHandoffs(t, s.meta.slug, s.meta.order, id);
                deviceLog(id, `↺ retomado donde quedó (${new URL(s.url).pathname}) · ${s.meta.slug} en ${t}`);
                return json(res, 200, { ok: true, ...r, otp: phone ? phone.slice(-4) : '' });
            } catch (e) {
                return json(res, 200, { ok: false, detail: `no pude retomarlo: ${(e as Error).message.split('\n')[0]}` });
            }
        }
        // Lo que tocás en el celular del panel llega acá: un clic, una tecla, texto o la rueda.
        if (action === 'input' && req.method === 'POST') {
            const ev = await readBody(req) as DeviceInput;
            const okType = ['click', 'key', 'text', 'wheel', 'down', 'move', 'up'].includes(String(ev?.type));
            if (!okType) return json(res, 400, { ok: false, detail: 'evento desconocido' });
            const done = await deviceInput(id, ev).catch((e) => { console.error('device input:', (e as Error).message); return false; });
            return json(res, 200, { ok: done, ...deviceState(id) });
        }
        if (prodPhones.has(id) && ['advance-all', 'advance', 'tap', 'saved', 'resume'].includes(action))
            return json(res, 200, { ok: false, detail: 'es un celular de prod: lo manejás vos, el panel no avanza ni toca nada' });
        if (action === 'advance-all' && req.method === 'POST') {
            if (!deviceState(id).open) return json(res, 200, { ok: false, detail: 'el celular no está abierto' });
            const b = await readBody(req);
            const until = b?.until ? String(b.until) : null;
            if (until && !stepPattern(until)) return json(res, 400, { ok: false, detail: `no conozco la pantalla «${until}»` });
            // La entidad del plan, por id o por nombre: el listado la muestra por su NOMBRE.
            let lender = b?.lender !== undefined && b?.lender !== null && String(b.lender).trim() ? String(b.lender).trim() : '';
            if (lender) {
                const l = await dbopsJson(['lender-rt', lender], deviceTarget.get(id) || 'local');
                if (l?.name) lender = String(l.name);
                else if (/^\d+$/.test(lender)) return json(res, 200, { ok: false, detail: `no conozco la entidad ${lender} en ${deviceTarget.get(id) || 'local'}` });
            }
            const follow = !!b?.follow;
            const runLane = laneOf(id);
            if (lender || follow) autoRuns[runLane] = { active: true, device: id, why: '', startedAt: Date.now() };
            void advanceAll(id, until, { lender: lender || undefined, follow }).finally(() => {   // corre solo; lo que hace va a la consola
                const ar = autoRuns[runLane];
                if (ar?.active) Object.assign(ar, { active: false, why: lastAdvanceWhy[runLane], endedAt: Date.now() });
            });
            return json(res, 200, { ok: true, advancing: true });
        }
        if (action === 'advance-stop' && req.method === 'POST') {
            followCancelledAt[laneOf(id)] = Date.now();
            const run = advancing.get(id);
            if (run) run.stop = true;
            return json(res, 200, { ok: true, advancing: !!run });
        }
        // Tocar por lo que DICE la pantalla, no por coordenadas: `tap` un texto, `advance` el botón principal.
        // ¿QUÉ PIDE ESTA PANTALLA? Lo mismo que la consola dice cuando no avanza (`deviceBlockers`), para un agente.
        if (action === 'blockers' && req.method === 'GET') return json(res, 200, { blockers: await deviceBlockers(id), url: deviceState(id).url ?? null });
        if ((action === 'tap' || action === 'advance') && req.method === 'POST') {
            const b = action === 'tap' ? await readBody(req) : {};
            const text = String(b?.text ?? '').trim();
            if (action === 'tap' && !text) return json(res, 400, { ok: false, detail: 'falta el texto a tocar' });
            const r = await (action === 'tap' ? deviceTap(id, text) : deviceAdvance(id, deviceOtp.get(id), (deviceTarget.get(id) || 'local') !== 'local' ? 12_000 : 4_000))
                .catch((e) => ({ ok: false, detail: (e as Error).message.split('\n')[0] }));
            deviceLog(id, (r.ok ? '▸ ' : '✗ ') + r.detail);
            return json(res, 200, { ...r, ...deviceState(id) });
        }
        if (action === 'open' && req.method === 'POST' && roleOf(id) === 'client') {
            const b = await readBody(req);
            warmDevice(id);   // su navegador se prepara mientras se arma el pedido
            // Cuánto tarda cada fase, para la consola: abrir desde la tienda es lo que más se repite.
            const phases: string[] = [];
            let phaseAt = performance.now();
            const phase = (name: string) => { phases.push(`${name} ${((performance.now() - phaseAt) / 1000).toLocaleString('es-CO', { maximumFractionDigits: 1 })}`); phaseAt = performance.now(); };
            // Un precalentado en curso puede estar por reiniciar el wizard: se espera a que termine.
            for (let i = 0; prebooting && i < 600; i++) await new Promise((r) => setTimeout(r, 500));
            const t = TARGETS.has(String(b.target)) ? String(b.target) : 'local';
            const o = laneCase(b.order, id, String(b.target || 'local'));   // el carril B, con su identidad
            const str = (v: unknown) => String(v ?? '').trim();
            const auto = b.channel === 'auto';
            // La identidad del pedido viaja por las mismas variables que lee `caseIdentity()`.
            const orderEnv: NodeJS.ProcessEnv = {
                E2E_SYNTH_DOC: str(o.doc), E2E_SYNTH_DOCTYPE: str(o.docType) || 'CC', E2E_SYNTH_EMAIL: str(o.email),
                E2E_SYNTH_NAME: [str(o.firstName), str(o.lastName)].filter(Boolean).join(' '),
                // La fecha de expedición y la de nacimiento sólo las manda el auto-onboarding: así una sucursal
                // habilitada para el auto se sigue pudiendo probar por la puerta normal.
                E2E_AUTO_ONBOARDING: auto ? '1' : '', E2E_SYNTH_EXP: auto ? str(o.expedition) : '',
                E2E_SYNTH_DOB: auto ? str(o.birth) : '', E2E_AUTO_NO_BIRTH: auto && !str(o.birth) ? '1' : '',
                // La firma de la tienda (auto-onboarding sin OTP): en todo ambiente menos prod, que es donde se puede
                // leer el secreto de la sucursal (`branchSigningSecret`).
                E2E_MERCHANT_SIGNATURE: auto && t !== 'prod' && ['valid', 'invalid'].includes(String(b.signature)) ? String(b.signature) : '',
            };
            const amount = String(Number(str(o.amount).replace(/\D/g, '')) || '');
            // AUTOGESTIÓN: el cliente entra solo por `/self-service/{sucursal}/solicitar`, el tronco normal del wizard sin
            // asesor. No hay pedido que armar: lo demás es lo mismo que por la tienda (limpieza del celular, OTP, centrales,
            // autorrelleno, el OTP del servicio en la compartida, la identidad a mano y la cuota inicial).
            if (b.channel === 'autogestion') {
                const hash = branchHashForSlug(String(b.slug || ''), t);
                if (!hash) return json(res, 200, { ok: false, detail: `no conozco la sucursal de ${b.slug} en ${t}` });
                const phone = str(o.phone) || localLanePhone(laneIndex(laneOf(id)));
                await releaseDevice(id);
                const [scrub, bypass, bz] = await Promise.all([dbopsJson(['scrubphone', phone], t),
                    sharedOtp(t) ? null : dbopsJson(['otp-bypass-add', phone], t),
                    t === 'local' ? applyBureauModes(o, t) : dictateCompanyCase(o, t)]);
                startDeviceLog(`${b.slug} (${t}) · autogestión · sucursal ${hash} · cel ${phone}`, laneOf(id));
                const queueNote = await queueForMerchant(String(b.slug || ''), t);
                if (queueNote) deviceLog(panelOf(id), queueNote);
                if (bypass?.ok) { deviceBypass.set(id, { target: t, puesto: bypass.puesto }); deviceOtp.set(id, phone.slice(-4)); } else deviceOtp.delete(id);
                const otp = bypass?.ok ? { otp: phone.slice(-4), otpBypass: bypass.puesto?.comodin ? 'comodín' : 'agregado' }
                    : sharedOtp(t) ? {} : { otpBypassError: bypass?.motivo || 'no se pudo registrar el bypass del OTP' };
                const front = await frontFor(t);
                try {
                    if (bz) deviceLog(panelOf(id), `burós (${bz.detalle}): ${(bz.burós || []).join(' · ')}`);
                    deviceLog(panelOf(id), `autogestión: ${scrubSummary(scrub)} · OTP ${otp.otp ? 'resuelto (' + otp.otp + ')' : sharedOtp(t) ? 'del servicio' : 'SIN bypass'}`);
                    const r = await openDevice(id, `${front.replace(/\/$/, '')}/self-service/${hash}/solicitar`, { autofill: caseAutofill(o, t) });
                    otpFromService(id, t, phone);
                    rescueIdentity(id, t, phone); rescueDownPayment(id, t, phone); watchFrontExceptions(id, t); watchCategories(id, t);
                    rememberDevice(id, { target: t, slug: String(b.slug || ''), channel: 'autogestion', phone, order: o });
                    return json(res, 200, { ok: true, hash, scrubbed: scrub, ...otp, ...r });
                } catch (e) {
                    return json(res, 200, { ok: false, detail: `el celular no pudo abrir la autogestión: ${(e as Error).message.split('\n')[0]}` });
                }
            }
            // LAS CONSULTAS VAN A LA VEZ, no una tras otra (eran ~1,2 s en fila, medido el 2026-10-06). Armar el
            // pedido sólo arma la URL (no escribe), así que no choca con la limpieza. El único orden que importa:
            // devolver el bypass del celular anterior ANTES de sumar el nuevo, que puede ser el mismo teléfono.
            // Se cierra ANTES el celular anterior: además, el precalentado del auto puede reiniciar el wizard que mostraba.
            const releasing = releaseDevice(id);
            const builtP = dbopsJson(['ecommerce-url', String(b.slug || ''), str(o.phone), amount], t, orderEnv);
            // El celular de prueba arranca LIMPIO y con el OTP resuelto, como en una corrida (`bin/advisor`): se
            // borra el cliente sintético que haya dejado otra corrida con ese teléfono y se lo suma al bypass, así
            // el código son sus últimos 4 dígitos y no sale ningún SMS.
            const scrubP = str(o.phone) ? dbopsJson(['scrubphone', str(o.phone)], t) : null;
            const built = await builtP;
            if (!built?.checkout_path) { await releasing; return json(res, 200, { ok: false, detail: `no pude armar el pedido de ${b.slug} en ${t} (¿sucursal con credencial de ecommerce?${orderEnv.E2E_MERCHANT_SIGNATURE ? ' ¿con secreto de firma? php artisan ecommerce:signing-secret <hash>' : ''})` }); }
            const phone = str(o.phone) || String(built.phone || '');
            const bypassP = sharedOtp(t) ? releasing.then(() => null) : releasing.then(() => dbopsJson(['otp-bypass-add', phone], t));
            const [scrub, bypass, bz] = await Promise.all([scrubP ?? dbopsJson(['scrubphone', phone], t), bypassP,
                t === 'local' ? applyBureauModes(o, t) : dictateCompanyCase(o, t)]);
            phase('pedido, limpieza, OTP y centrales');
            const signature = orderEnv.E2E_MERCHANT_SIGNATURE ? ` · firma ${orderEnv.E2E_MERCHANT_SIGNATURE === 'valid' ? 'válida (sin OTP)' : 'inválida'}` : '';
            startDeviceLog(`${b.slug} (${t}) · tienda → cliente · ${auto ? 'auto-onboarding' : 'ecommerce'}${signature} · cel ${phone}`, laneOf(id));
            const queueNote = await queueForMerchant(String(b.slug || ''), t);
            if (queueNote) deviceLog(panelOf(id), queueNote);
            if (bypass?.ok) deviceBypass.set(id, { target: t, puesto: bypass.puesto });
            if (bypass?.ok) deviceOtp.set(id, phone.slice(-4)); else deviceOtp.delete(id);
            const otp = bypass?.ok ? { otp: phone.slice(-4), otpBypass: bypass.puesto?.comodin ? 'comodín' : 'agregado' }
                : { otpBypassError: bypass?.motivo || 'no se pudo registrar el bypass del OTP' };
            // El auto-onboarding vive en OTRO worktree del front: en local hay que servir ése en :5174, o el
            // checkout cae al ecommerce normal sin decir nada. Lo levanta `bin/advisor … preboot` con el
            // canal auto, igual que la corrida (mide la carpeta y reinicia si no es la suya).
            if (auto && t === 'local') {
                if (current && !current.done) return json(res, 200, { ok: false, detail: 'hay una corrida activa usando el wizard de :5174' });
                for (let i = 0; prebooting && i < 600; i++) await new Promise((r) => setTimeout(r, 500));
                prebooting = true;
                const boot = await new Promise<{ code: number; out: string }>((ok) => {
                    const child = spawn('/bin/bash', [join(ROOT, 'bin', 'advisor'), String(b.slug || ''), 'preboot'],
                        { cwd: ROOT, env: { ...envFor(t), CFE_FRONT: 'local', E2E_AUTO_ONBOARDING: '1', CFE_ENTRY: 'ecommerce' } });
                    let out = '';
                    child.stdout?.on('data', (d: Buffer) => { out += d.toString(); });
                    child.stderr?.on('data', (d: Buffer) => { out += d.toString(); });
                    child.on('close', (code) => ok({ code: code ?? 1, out }));
                }).finally(() => { prebooting = false; });
                if (boot.code !== 0) return json(res, 200, { ok: false, detail: 'no pude levantar el wizard del auto-onboarding: ' + (boot.out.trim().split('\n').pop() || `código ${boot.code}`) });
                phase('wizard del auto');
            }
            const front = await frontFor(t);
            try {
                if (bz) deviceLog(panelOf(id), `burós (${bz.detalle}): ${(bz.burós || []).join(' · ')}`);
                deviceLog(panelOf(id), `pedido armado: ${built.checkout_path.split('?')[0]} · ${scrubSummary(scrub)} · OTP ${otp.otp ? 'resuelto (' + otp.otp + ')' : 'SIN bypass'}`);
                const r = await openDevice(id, front.replace(/\/$/, '') + built.checkout_path, { autofill: caseAutofill(o, t) });
                otpFromService(id, t, phone);
                phase('celular');
                deviceLog(panelOf(id), `tienda → cliente: ${phases.join(' · ')} (s)`);
                rescueIdentity(id, t, phone); rescueDownPayment(id, t, phone); watchFrontExceptions(id, t); watchCategories(id, t);
                rememberDevice(id, { target: t, slug: String(b.slug || ''), channel: auto ? 'auto' : 'ecommerce', phone, order: o });
                return json(res, 200, { ok: true, hash: built.hash, merchant: built.merchant, scrubbed: scrub, ...otp, ...r });
            } catch (e) {
                return json(res, 200, { ok: false, detail: `el celular no pudo abrir ${front}: ${(e as Error).message.split('\n')[0]}` });
            }
        }
        // El celular del ASESOR: el wizard del comercio (`/merchant/{hash}/solicitar`) con la sesión de Cognito
        // del conector puesta, si la hay. Como la corrida (`bin/advisor`, «load-permiso»), si ese asesor no está
        // asignado a esta sucursal se lo asigna; sin sesión guardada el celular abre el login y se entra a mano.
        if (action === 'open' && req.method === 'POST' && roleOf(id) === 'advisor') {
            const b = await readBody(req);
            b.order = laneCase(b.order, id, String(b.target || 'local'));   // el carril B, con su identidad (el traspaso la lleva al cliente)
            for (let i = 0; prebooting && i < 600; i++) await new Promise((r) => setTimeout(r, 500));
            const t = TARGETS.has(String(b.target)) ? String(b.target) : 'local';
            const slug = String(b.slug || '');
            let hash = await advisorBranch(slug, t);
            if (!hash) return json(res, 200, { ok: false, detail: `no conozco la sucursal de ${slug} en ${t}` });
            // El celular anterior se cierra YA y no al final: así su navegador nuevo se prepara mientras corren las
            // consultas de abajo (asesor de prueba, sesión, asignación), en vez de después.
            await releaseDevice(id);
            warmDevice(id);
            // EL CLIENTE ARRANCA LIMPIO, como en la tienda y en la corrida («scrub-cliente»): sin esto cada prueba por el
            // asesor reusaba la misma persona sintética con sus créditos anteriores, y la regla de cupo la rechazaba
            // por «crédito activo» (2026-10-07: la 467210 cayó en request-canceled por la 467205 de CrediPullman).
            // También fuera de local (nunca en prod), como ya hacía la tienda: sin limpiar, en qa el wizard reconocía al
            // cliente del teléfono del arnés, saltaba directo al listado sin volver a consultar las centrales y quedaba
            // rechazado con lo de la primera vez (503477, 2026-10-13). Sólo borra usuarios CLIENTE de ese teléfono.
            const casePhone = String(b.order?.phone || '').replace(/\D/g, '') || localLanePhone(laneIndex(laneOf(id)));
            const scrubbing = t !== 'prod' ? dbopsJson(['scrubphone', casePhone], t) : Promise.resolve(null);
            // EL BYPASS DEL OTP DE ESE CELULAR. El del carril A (3131010101) ya vive en `qa_otp_bypass_phones`; los de los otros
            // carriles no, y sin esto el OTP de registro del asesor no pasa. Se suma con la misma función de las corridas y se saca al cerrar el
            // celular (`releaseDevice`), sólo lo que se agregó.
            // En la compartida no: ahí el OTP sale por el servicio de OTP y lo escribe `otpFromService` (F-243).
            if (t === 'local') {
                const bp = await dbopsJson(['otp-bypass-add', casePhone], t);
                if (bp?.ok) deviceBypass.set(id, { target: t, puesto: bp.puesto });
            }
            // Fuera de local, donde Mimic acepta dictado (dev, qa y staging), se le dicta el caso igual que al abrir la tienda: sin esto
            // Agildata contestaba «sin empleo» y Refurbicredit rechazaba por ocupación (2026-10-13, solicitud 503477).
            const { COMPANY_LAMBDA } = await import('../pkg/risk-lambda.ts');
            const bureausApplied = t === 'local' ? applyBureauModes(b.order, t)
                : COMPANY_LAMBDA[t] && b.order ? dictateCompanyCase(b.order, t) : Promise.resolve(null);
            const front = await frontFor(t);
            // El asesor de prueba del comercio: su sesión guardada si la hay; si no, entra solo en el propio
            // celular (el login del conector, con la clave compartida) y la guarda para la próxima.
            const advisor = await testAdvisorFor(slug, t);
            if (!advisor.ok || !advisor.email || !advisor.sub) return json(res, 200, { ok: false, detail: `sin asesor de prueba para ${slug} en ${t}: ${advisor.motivo || 'el comercio no tiene c<hash>-fake@'}` });
            const account = advisor.email;
            const connector = advisorSession(t, front, account);
            let stored: DeviceSession | null = null;
            try {
                const saved = connector.storageState();
                if (saved && connector.sessionHealth().sirve) stored = JSON.parse(readFileSync(saved, 'utf8'));
            } catch { /* sin sesión: entra en el celular */ }
            // Como la corrida («load-permiso»): el asesor de prueba a la sucursal elegida — SÓLO EN LOCAL.
            // ⛔ Fuera de local la base es la del EQUIPO (dev, qa y staging comparten una) y el asesor `c<hash>-fake@`
            // es el mismo que usan los demás: moverlo de sucursal les cambiaba la cuenta sin avisar (2026-10-06, la de
            // Pullman quedó en 13874eb6 y no en su sucursal falsa). Ahí se abre la sucursal donde YA está.
            let assigned: string | null = null;
            const who = await dbopsJson(['whois', advisor.sub], t);
            const current = who?.matches?.[0]?.allied_branch_hash;
            if (t !== 'local') {
                if (current && current !== hash) {
                    assigned = `está en ${current} y no en su sucursal falsa ${hash}: alguien lo movió; fuera de local no se toca y se abre donde está`;
                    hash = current;
                } else if (!current) assigned = `no tiene sucursal en la base de ${t} y fuera de local no se le asigna: el wizard puede decir que no tiene comercio`;
            } else if (current !== hash) {
                const a = await dbopsJson(['assign', advisor.sub, slug, hash, advisor.sub], t);
                assigned = a && !a.error ? `asignado a ${hash} (antes: ${current || 'ninguna'})` : 'no se pudo asignar a esta sucursal';
                stored = null;   // la sesión vieja trae fijada la sucursal anterior: se entra de nuevo
            }
            startDeviceLog(`${slug} (${t}) · celular del asesor · ${account} · sucursal ${hash}`, laneOf(id));
            const queueNote = await queueForMerchant(slug, t);
            if (queueNote) deviceLog(panelOf(id), queueNote);
            deviceLog(panelOf(id), `asesor de prueba ${account}: ${stored ? 'sesión guardada' : 'entra con el login del conector'}${assigned ? ' · ' + assigned : ''}`);
            const scrubbed = await scrubbing;
            if (t !== 'prod') deviceLog(panelOf(id), scrubbed ? `cliente ${casePhone}: ${scrubSummary(scrubbed)} — arranca sin créditos anteriores` : `cliente ${casePhone}: no pude limpiarlo; si tiene un crédito activo, la regla de cupo lo va a rechazar`);
            else deviceLog(panelOf(id), `cliente ${casePhone}: en prod no se limpia nada`);
            const bz = await bureausApplied;
            if (bz) deviceLog(panelOf(id), `burós (${bz.detalle}): ${(bz.burós || []).join(' · ')}`);
            try {
                let signedIn = false;
                const r = await openDevice(id, front.replace(/\/$/, '') + `/merchant/${hash}/solicitar`, {
                    session: stored ?? undefined, autofill: caseAutofill(b.order, t),
                    then: stored ? undefined : async (page) => { await connector.login(page); signedIn = true; await page.goto(front.replace(/\/$/, '') + `/merchant/${hash}/solicitar`, { waitUntil: 'domcontentloaded' }).catch(() => { }); },
                });
                // EL TRASPASO AL CLIENTE. En el canal asesor, al elegir una entidad en plataforma (CreditopX) el
                // asesor queda en «continuá en tu celular» (`/merchant/{hash}/{ur}/continue` o `/confirmation`) y
                // el CLIENTE sigue en su teléfono por `/self-service/{hash}/{ur}/confirmation`. Ese link se abre en
                // el celular del cliente, como hace la ventana B de la corrida guiada. Sin scrub: es la MISMA
                // solicitud; sí el bypass del OTP, porque la firma le pide código al cliente.
                rescueIdentity(id, t); rescueDownPayment(id, t); watchFrontExceptions(id, t); watchCategories(id, t);
                otpFromService(id, t, casePhone);
                rememberDevice(id, { target: t, slug, channel: 'asesor', phone: casePhone, order: b.order });
                watchAdvisorHandoffs(t, slug, b.order, id);
                return json(res, 200, { ok: true, hash, user: account, session: stored ? 'guardada' : signedIn ? 'entró y la guardó' : 'sin entrar', assigned, ...r });
            } catch (e) {
                return json(res, 200, { ok: false, detail: `el celular del asesor no pudo abrir ${front}: ${(e as Error).message.split('\n')[0]}` });
            }
        }
        // LA PC DEL ADMIN (la vista «Admin» del panel): el admin de `legacy-application` del ambiente elegido, ya con la
        // sesión puesta. Quién entra y por qué producción no está: `pkg/admin-access.ts`. qa abre el de dev (misma base).
        if (action === 'open' && req.method === 'POST' && id === 'admin') {
            const b = await readBody(req);
            const t = TARGETS.has(String(b.target)) ? String(b.target) : 'local';
            const route = /^\/[\w\-/?=&.%]*$/.test(String(b.path || '')) ? String(b.path) : '/aliados';
            await releaseDevice('admin');
            startDeviceLog(`admin · ${t}`);
            if (t === 'local' && !await ensureLocalAdmin((l) => deviceLog('admin', '· ' + l)))
                return json(res, 200, { ok: false, detail: `no se pudo levantar el admin local (cd ${ADMIN_APP} && php artisan serve --port=8000)` });
            const s = await adminSession(t);
            if (!s.ok) { deviceLog('admin', '✗ ' + s.error); return json(res, 200, { ok: false, detail: s.error }); }
            deviceLog('admin', `· ${s.base} con la sesión de ${s.who}${s.target !== t ? ` (${t} no tiene admin propio: comparte la base con ${s.target})` : ''}`);
            try {
                const r = await openDevice('admin', s.base + route, { session: { cookies: s.cookies } });
                const login = /\/login(\b|$)/.test(new URL(r.url).pathname);
                const detail = !login ? '' : s.target === 'local' ? 'el admin mandó al login: la sesión emitida no se aceptó (¿el dump local es de otro ambiente?)'
                    : `el admin mandó al login: la sesión venció. Volvé a entrar con  make harness-signin KIND=admin TARGET=${s.target}`;
                if (login) deviceLog('admin', '✗ ' + detail);
                return json(res, 200, { ok: true, ...r, target: s.target, who: s.who, login, detail });
            } catch (e) {
                return json(res, 200, { ok: false, detail: `la PC del admin no pudo abrir ${s.base}: ${(e as Error).message.split('\n')[0]}` });
            }
        }
        // LA PC DEL BACKOFFICE (la pestaña «Backoffice»): el backoffice LOCAL, sin correr nada. Las recetas la abren solas
        // (`/api/backoffice/run`); esto es para mirarlo o tocarlo a mano. Si cae en el login, entra solo con el atajo de staff local.
        if (action === 'open' && req.method === 'POST' && id === 'backoffice') {
            const b = await readBody(req);
            const route = /^\/[\w\-/?=&.%]*$/.test(String(b.path || '')) ? String(b.path) : '/';
            if (boRun?.running) return json(res, 409, { ok: false, detail: 'una receta está usando la PC' });
            const t = String(b.target || 'local');
            if (!BACKOFFICE_URLS[t]) return json(res, 400, { ok: false, detail: `no hay backoffice de ${t}` });
            try {
                // Local entra solo (el atajo de staff); lab abre con la sesión guardada o espera a que entres vos una vez.
                return json(res, 200, { ok: true, target: t, ...await openBackofficePC(t, route) });
            } catch (e) {
                return json(res, 200, { ok: false, detail: `la PC del backoffice no pudo abrir ${BACKOFFICE_URLS[t]}: ${(e as Error).message.split('\n')[0]}` });
            }
        }
        /* EL MENÚ DEL ADMIN, leído de la página abierta (la barra lo lista para abrir cada sección directo). Es lo que ve ESE
         * usuario en ESE ambiente: cada ítem del menú se muestra según sus permisos (`VerticalNavLink`: `can(item.can)`),
         * así que una lista escrita a mano mentiría en algún lado. Las tres piezas del menú de `legacy-application`
         * (`resources/js/@layouts/components/VerticalNav*.vue`): `li.nav-section-title` (el título del grupo),
         * `li.nav-link` (un enlace) y `li.nav-group` (un submenú, con sus hijos en el DOM aunque esté cerrado: `v-show`).
         * → {ok, items: [{heading} | {title, path} | {title, children: [...]}]}. Las rutas, relativas al admin. */
        if (action === 'menu' && id === 'admin') {
            // ⚠ COMO TEXTO, no como función: `tsx` le agrega a las funciones anidadas un ayudante (`__name`) que en la página
            // no existe, el `evaluate` tira y `deviceEval` lo traga como «no está abierto».
            const items = await deviceEval('admin', ADMIN_MENU_JS as any, null) as any[] | null | undefined;
            if (!items) return json(res, 200, { ok: false, detail: 'el admin no está abierto o todavía no pintó su menú' });
            return json(res, 200, { ok: true, items });
        }
        // Llevar la PC del admin a una sección SIN reabrirla (la sesión y el navegador siguen). Sólo rutas del mismo admin.
        if (action === 'goto' && req.method === 'POST' && id === 'admin') {
            const b = await readBody(req);
            const route = String(b.path || '');
            if (!/^\/[\w\-/?=&.%]*$/.test(route)) return json(res, 400, { ok: false, detail: 'ruta inválida' });
            const origin = await deviceEval('admin', () => location.origin, null);
            if (!origin) return json(res, 200, { ok: false, detail: 'el admin no está abierto' });
            // ⚠ EN FILA Y MANDA EL ÚLTIMO: dos clics seguidos mandaban dos `goto` a la vez y, con el primero todavía cargando
            // una página pesada (`/solicitudes`), la PC terminaba en ésa y no en la que se eligió después.
            const mine = ++adminGotoSeq;
            const run = adminGoto.then(async () => {
                if (mine !== adminGotoSeq) return { ok: true, superseded: true };
                await deviceGoto('admin', origin + route);
                return { ok: true, url: origin + route };
            });
            adminGoto = run.catch(() => undefined);
            try { return json(res, 200, await run); }
            catch (e) { return json(res, 200, { ok: false, detail: (e as Error).message.split('\n')[0] }); }
        }
        return json(res, 405, { ok: false, detail: 'acción no soportada' });
    }

    /* ── LA CORRIDA DE PRODUCCIÓN (la vista «Prod» del panel) ─────────────────────────────────────────────────────
     * El panel no es otro motor: lanza `dev/prod-run.ts` —el mismo de la consola, con todas sus comprobaciones— y le pasa
     * el OTP que la persona tipea en la vista. La salida queda en su propio estado (y en la consola de la corrida, para
     * copiarla), separada de las corridas del wizard. Sin `apply` sólo comprueba; con `apply` crea la solicitud en prod. */
    if (path === '/api/prod-run' && req.method === 'GET') {
        return json(res, 200, prodRun ? { running: !prodRun.done, waitingOtp: prodRun.waitingOtp, apply: prodRun.apply, code: prodRun.code,
            startedAt: prodRun.startedAt, lines: prodRun.lines } : { running: false });
    }
    if (path === '/api/prod-run' && req.method === 'POST') {
        if (prodRun && !prodRun.done) return json(res, 409, { ok: false, detail: 'ya hay una corrida de prod andando' });
        const b = await readBody(req);
        const apply = b?.apply === true;
        const child = spawn(process.execPath, ['dev/prod-run.ts', ...(apply ? ['--apply'] : [])], { cwd: ROOT, env: { ...process.env, E2E_TARGET: 'prod' }, stdio: ['pipe', 'pipe', 'pipe'] });
        const run = { child, lines: [] as string[], waitingOtp: false, done: false, code: null as number | null, apply, startedAt: Date.now() };
        prodRun = run;
        try { freshConsole(`▶ PRODUCCIÓN · corrida pública${apply ? '' : ' (vista previa)'}\n\n`); } catch { }
        const take = (chunk: Buffer) => {
            const text = String(chunk).replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
            if (/código del SMS:\s*$/.test(text)) run.waitingOtp = true;
            for (const line of text.split('\n')) if (line.trim()) run.lines.push(line);
            try { writeFileSync(RUN_LOG, text, { flag: 'a' }); } catch { }
        };
        child.stdout.on('data', take);
        child.stderr.on('data', take);
        child.on('close', (code) => { run.done = true; run.waitingOtp = false; run.code = code; });
        return json(res, 200, { ok: true, apply });
    }
    if (path === '/api/prod-run/otp' && req.method === 'POST') {
        const b = await readBody(req);
        const code = String(b?.code ?? '').trim();
        if (!prodRun || prodRun.done || !prodRun.waitingOtp) return json(res, 409, { ok: false, detail: 'la corrida no está esperando un código' });
        if (!/^\d{4,6}$/.test(code)) return json(res, 400, { ok: false, detail: 'el código son 4 a 6 dígitos' });
        prodRun.waitingOtp = false;
        prodRun.child.stdin.write(code + '\n');
        prodRun.child.stdin.end();
        return json(res, 200, { ok: true });
    }
    if (path === '/api/prod-run/stop' && req.method === 'POST') {
        if (prodRun && !prodRun.done) prodRun.child.kill('SIGTERM');
        return json(res, 200, { ok: true });
    }

    if (path === '/api/preboot' && req.method === 'POST') {
        const b = await readBody(req);
        // `HARNESS_PREBOOT=0`: un panel de PRUEBA no toca el wizard de :5174, que es el del panel de verdad.
        if (process.env.HARNESS_PREBOOT === '0') return json(res, 200, { ok: false, detail: 'precalentado apagado (HARNESS_PREBOOT=0)' });
        const t = TARGETS.has(String(b.target)) ? String(b.target) : 'local';
        if (current && !current.done) return json(res, 200, { ok: false, detail: 'hay una corrida activa' });
        if (prebooting) return json(res, 200, { ok: false, detail: 'ya se está precalentando' });
        // Precalentar puede REINICIAR el wizard de :5174, y un celular abierto lo está mostrando: se le
        // cortaría la página en pleno flujo (2026-10-06).
        if (openDevices().some((id) => !isDesktop(id)) || devicesOpening) return json(res, 200, { ok: false, detail: 'hay un celular abierto usando el wizard' });
        prebooting = true;
        const slug = String(b.slug || 'pullman');
        // El auto-onboarding sirve el wizard desde otra carpeta (CFE_AUTO_FRONT_PATH): precalentar la de
        // siempre obligaba a la corrida a bajarlo y volver a compilar.
        const auto = b.auto === true ? { E2E_AUTO_ONBOARDING: '1', CFE_ENTRY: 'ecommerce' } : {};
        const child = spawn('/bin/bash', [join(ROOT, 'bin', 'advisor'), slug, 'preboot'],
            { cwd: ROOT, env: { ...envFor(t), CFE_FRONT: 'local', ...auto }, detached: true });
        if (child.pid) ownGroups.add(child.pid);
        let out = '';
        child.stdout?.on('data', (d: Buffer) => { out += d.toString(); });
        child.stderr?.on('data', (d: Buffer) => { out += d.toString(); });
        return new Promise((resolve) => {
            child.on('close', (code) => {
                prebooting = false;
                const reused = /reusado/.test(out);
                const boot = out.match(/boot ~(\d+)s/)?.[1];
                json(res, 200, code === 0
                    ? { ok: true, reused, boot: boot ? Number(boot) : null, detail: reused ? 'ya estaba arriba' : `compiló en ~${boot ?? '?'}s` }
                    : { ok: false, detail: out.trim().split('\n').slice(-1)[0] || `salió con código ${code}` });
                resolve(undefined);
            });
        });
    }

    if (path === '/api/status') {
        const from = url.searchParams.get('from');
        const statusLane: Lane = laneParam(url.searchParams.get('lane'));
        const base = {
            running: !!(current && !current.done),
            consoleId: consoleIds[statusLane],   // la consola viva DEL CARRIL: la pestaña que la arrancó la anota (ver `freshConsole`)
            lane: statusLane,
            devices: openDevices().filter((d) => isDesktop(d) || laneOf(d) === statusLane),   // con un celular abierto la consola sigue viva aunque no haya corrida
            slug: current?.slug ?? null,
            target: current?.target ?? null,
            canal: current?.canal ?? null,
            inject: current?.inject ?? null,
            startedAt: current?.startedAt ?? null,
            finishedAt: current?.finishedAt ?? null,
            code: current?.done ? current?.code : null,
            categories: current?.done ? (current?.categories ?? null) : null,
            categoryRead: current?.done ? (current?.categoryRead ?? null) : null,
            deviceCategories,   // la categoría que registró el motor en la solicitud de un celular (ver `watchCategories`)
        };
        // Con `?from=N` va incremental (el cliente appendea). Sin él, el log recortado de siempre —
        // así cualquier consumidor viejo sigue funcionando igual.
        return json(res, 200, from === null ? { ...base, log: tailLog() } : { ...base, ...logSince(Number(from) || 0, statusLane) });
    }

    /* La consola del SSR. Misma forma que `/api/status` a propósito: sin `from` devuelve la COLA (para
     * tener algo de contexto al abrir la pestaña) y con `from` va incremental.
     *
     * ⚠ La cola es de 120 líneas y no el archivo entero, y no es por ahorro: este log llega a MEGABYTES
     * en una sesión de wizard (medido: 2,9 MB), casi todo ruido de Vite. Volcarlo completo tapa lo que se
     * vino a ver. El filtro fino lo hace el cliente, que es quien sabe si el usuario pidió sólo
     * `[outbound]`. */
    if (path === '/api/ssr') {
        const since = url.searchParams.get('from');
        if (since === null) {
            const todo = linesSince(SSR_LOG, 0);
            return json(res, 200, { hay: existsSync(SSR_LOG), total: todo.total, lines: todo.lines.slice(-120) });
        }
        return json(res, 200, { hay: existsSync(SSR_LOG), ...linesSince(SSR_LOG, Number(since) || 0) });
    }

    // UNA consola por su id: la viva (`RUN_LOG`) o una guardada. Para mostrar la de la pestaña que se está mirando.
    if (path === '/api/console') {
        const id = String(url.searchParams.get('id') || '');
        if (!/^[a-z0-9]{8,20}$/.test(id)) return json(res, 400, { ok: false, detail: 'id inválido' });
        const liveLane = LANES.find((l) => consoleIds[l] === id);
        const file = liveLane ? RUN_LOGS[liveLane] : join(consolesDir(), id + '.log');
        if (!existsSync(file)) return json(res, 200, { ok: false, id, detail: 'esa consola ya no está (se guardan las últimas 200)' });
        const text = readFileSync(file, 'utf8').replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
        return json(res, 200, { ok: true, id, live: !!liveLane, at: statSync(file).mtimeMs, lines: text.split('\n').slice(0, -1) });
    }
    if (path === '/api/log') {
        res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
        return res.end(fullLog(laneParam(url.searchParams.get('lane'))));
    }

    if (path === '/api/stop' && req.method === 'POST') {
        if (current && !current.done) {
            writeFileSync(RUN_LOG, '\n■ detenido por el usuario\n', { flag: 'a' });
            killRun('SIGTERM');
            setTimeout(() => killRun('SIGKILL'), 2500);   // escalá si no murió en 2.5s
            return json(res, 200, { ok: true });
        }
        return json(res, 200, { ok: false, msg: 'no hay corrida activa' });
    }

    json(res, 404, { error: 'not found' });
});

server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
        console.error(`\n  ✗ El puerto ${PORT} ya está en uso — probablemente el panel ya está abierto en http://localhost:${PORT}\n    Cerrá la otra instancia, o usá otro puerto:  PANEL_PORT=5196 npm run dev\n`);
    } else {
        console.error(`\n  ✗ Error del panel: ${err.message}\n`);
    }
    process.exit(1);
});

/* ── EL CELULAR EN VIVO POR UN CANAL ABIERTO (WebSocket `/api/device/<id>/live`) ────────────────────────────────────
 * Lo que vuelve fluido al celular: los cuadros llegan como binario y el panel los pinta en un lienzo apenas llegan (el
 * MJPEG de `<img>` iba un cuadro atrasado), y los toques y teclas vuelven por el MISMO canal, sin una petición HTTP por
 * evento. Se aplican EN ORDEN, uno detrás del otro: dos letras que llegan juntas no se cruzan. Si la red no da abasto
 * se saltan cuadros de en medio, nunca el último: se guarda y sale apenas se vacía la cola. */
const inputQueue = new Map<DeviceId, Promise<unknown>>();
server.on('upgrade', (req, socket) => {
    const m = /^\/api\/device\/((?:client|advisor)(?:-[b-h])?|admin|backoffice)\/live(?:\?|$)/.exec(req.url || '');
    if (!m || !isDeviceId(m[1])) { socket.destroy(); return; }
    const id = m[1] as DeviceId;
    const ws = acceptSocket(req, socket);
    if (!ws) return;
    let held: Buffer | null = null, flushTimer: NodeJS.Timeout | null = null;
    const send = (jpeg: Buffer) => {
        if (ws.buffered() > 512 * 1024) {   // la red va atrás: se queda el último y sale cuando haya lugar
            held = jpeg;
            if (!flushTimer) flushTimer = setInterval(() => { if (held && ws.buffered() < 128 * 1024) { ws.sendBinary(held); held = null; } if (!held && flushTimer) { clearInterval(flushTimer); flushTimer = null; } }, 30);
            return;
        }
        ws.sendBinary(jpeg);
    };
    const unwatchBusy = deviceBusyWatch(id, (busy) => ws.sendText(JSON.stringify({ type: 'busy', busy })));
    let stop: (() => void) | null = null, gone = false;
    void deviceStream(id, send, () => ws.close()).then((s) => { if (!s) ws.close(); else if (gone) s(); else stop = s; }).catch(() => ws.close());
    ws.onText((text) => {
        let ev: DeviceInput;
        try { ev = JSON.parse(text); } catch { return; }
        if (!['click', 'key', 'text', 'wheel', 'down', 'move', 'up'].includes(String(ev?.type))) return;
        const prev = inputQueue.get(id) ?? Promise.resolve();
        const next = prev.then(() => deviceInput(id, ev)).catch((e) => console.error('device input:', (e as Error).message));
        inputQueue.set(id, next);
    });
    ws.onClose(() => { gone = true; stop?.(); unwatchBusy?.(); if (flushTimer) clearInterval(flushTimer); });
});

server.listen(PORT, HOST, () => {
    console.log(`\n  🎛  Panel del harness → http://localhost:${PORT}   (local · dev)\n`);
    void bootPrewarm().catch(() => {});
    // Los celulares quedan listos desde el arranque (contenedor + navegador de reserva): la primera apertura
    // no paga el contenedor frío (~3 s). `HARNESS_DEVICES=0` lo apaga —p. ej. un panel de prueba en otro
    // puerto, que si no se quedaría con los contenedores del panel de verdad—.
    if (process.env.HARNESS_DEVICES !== '0') prewarmDevices();
    // Los mocks locales, salvo `HARNESS_MOCKS=0`. Los que ya estén arriba se adoptan, no se duplican.
    if (process.env.HARNESS_MOCKS !== '0') {
        void mockSupervisor.startAll().then(async () => {
            const all = await mockSupervisor.list();
            const own = all.filter((m) => m.owner === 'panel').length, ext = all.filter((m) => m.owner === 'external').length;
            const bad = all.filter((m) => m.state !== 'up').map((m) => m.id);
            console.log(`  🧪 mocks: ${own} levantados por el panel · ${ext} ya estaban arriba${bad.length ? ` · ✗ ${bad.join(', ')}` : ''}`);
        });
    }
});
// Al cerrar el panel se apagan SÓLO los mocks que levantó él; los que estaban arriba siguen.
// Al arrancar se adopta lo que haya quedado de un panel anterior que se cerró de golpe: si la cola local está en redis,
// el próximo comercio sin cuota inicial vieja la devuelve a sync (y si quedó sin worker, se devuelve ya).
try {
    const st = execFileSync(join(ROOT, 'bin', 'queue-local'), ['status'], { timeout: 20_000, encoding: 'utf8' });
    queueOnByPanel = /QUEUE_CONNECTION=redis/.test(st);
} catch (e) {
    if (/QUEUE_CONNECTION=redis/.test(String((e as { stdout?: string }).stdout ?? ''))) void queueLocal('off');
}
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => {
    mockSupervisor.shutdown(); void closeAllDevices(); stopOwnWizard();
    // La cola real se apaga con el panel: si quedara en redis sin worker, los trabajos del local se encolarían y nadie los correría.
    if (queueOnByPanel) { try { execFileSync(join(ROOT, 'bin', 'queue-local'), ['off'], { timeout: 20_000 }); } catch { /* el worker igual se va solo a las 4 h */ } }
    setTimeout(() => process.exit(0), 300);
});
