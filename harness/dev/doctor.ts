// doctor.ts — ¿el ambiente LOCAL está listo para que una corrida diga la verdad?
//
//   make harness-doctor TARGET=local [JSON=1]
//
// POR QUÉ EXISTE. El 2026-11-02, en una sola tarde, cinco cosas del ambiente hicieron que una corrida fallara o
// dijera algo que no era del caso, y cada una se descubrió DESPUÉS de correr: mocks caídos (tres veces), el
// backend local en otra rama que main, migraciones pendientes, un módulo nuevo sin autoload, y el cupo de los
// perfiles agotado por las propias corridas. Esto las mira todas antes, en sólo lectura, y con cada problema
// dice el comando que lo arregla. No arregla nada solo.
//
// Salida: 0 si no hay nada que frene · 1 si algo frena (la corrida mentiría o no correría) · 2 si no es local.
// Con JSON=1, el texto va a stderr y stdout lleva un objeto `harness.doctor/v1`.
export {};
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { homedir } from 'node:os';

const JSON_OUT = process.argv.includes('--json');
const say = (...a: unknown[]) => (JSON_OUT ? console.error : console.log)(...a);

const { TARGET, query, close } = await import('../pkg/db.ts');
const { MOCKS } = await import('../pkg/mock-registry.ts');
const { config } = await import('../pkg/config.ts');

if (TARGET !== 'local') {
    say(`  ✗ harness-doctor mira el ambiente local; el target es ${TARGET}. Para un remoto: make harness-env-drift TARGET=${TARGET}`);
    process.exit(2);
}

// Cómo se levanta un mock: no todos tienen launcher en `bin/` (wompi y codes se levantan con su `server.mjs`, que es lo
// que hace su target de make). Sugerir `bin/mock-wompi start` mandaba a un archivo que no existe.
const mockStart = (id: string) => existsSync(resolve(import.meta.dirname, '..', 'bin', `mock-${id}`))
    ? `harness/bin/mock-${id} start`
    : `cd harness && node mock-${id}/server.mjs   (en otra terminal: queda escuchando)`;

type Check = { id: string; ok: boolean; frena: boolean; detalle: string; arreglo?: string };
const checks: Check[] = [];
const add = (c: Check) => checks.push(c);

const MY_TOOLS = resolve(import.meta.dirname, '../..');
const repos = JSON.parse(readFileSync(resolve(MY_TOOLS, 'tools/repos.json'), 'utf8'));
const repoPath = (alias: string) => String(repos.indexed?.[alias] ?? repos.citable_only?.[alias] ?? '').replace(/^~\//, homedir() + '/');
const git = (dir: string, ...args: string[]) => {
    const r = spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8', timeout: 15_000 });
    return r.status === 0 ? r.stdout.trim() : null;
};

// 1 · LAS RAMAS. Una corrida contra una rama que no es main prueba la rama, no lo vigente.
for (const alias of ['legacy-backend', 'frontend-monorepo']) {
    const dir = repoPath(alias);
    const head = git(dir, 'rev-parse', '--abbrev-ref', 'HEAD');
    if (head === null) { add({ id: `rama:${alias}`, ok: false, frena: false, detalle: `no pude leer el clon (${dir})` }); continue; }
    const counts = git(dir, 'rev-list', '--left-right', '--count', 'HEAD...origin/main');
    const [ahead, behind] = (counts ?? '? ?').split(/\s+/);
    const dirty = (git(dir, 'status', '--porcelain') ?? '').split('\n').filter(Boolean).length;
    const onMain = ahead === '0' && behind === '0';
    add({
        id: `rama:${alias}`, ok: onMain, frena: false,
        detalle: `${head === 'HEAD' ? 'desacoplado' : head} · ${ahead} commit(s) propios, ${behind} detrás de origin/main`
            + (dirty ? ` · ${dirty} archivo(s) sin commitear` : ''),
        arreglo: onMain ? undefined : `lo que se mida es esa rama, no main. Para medir main: git -C ${dir} fetch && git -C ${dir} checkout --detach origin/main`
            + (alias === 'legacy-backend' ? ' (y después el autoload y las migraciones de abajo)' : ''),
    });
}

// 2 · EL BACKEND. No por su raíz, que da 404 aunque esté bien: por una ruta que siempre contesta JSON.
// El backend efectivo del target (`config.mockUrl`): leer `process.env` saltea lo que declara `.env.local` (F-65).
const api = String(config.mockUrl).replace(/\/api\/?$/, '') || 'http://localhost';
const ping = await fetch(`${api}/api/loans/lender/available-quota`, {
    method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: '{}', signal: AbortSignal.timeout(10_000),
}).then(async (r) => ({ status: r.status, json: await r.json().catch(() => null) })).catch((e) => ({ status: 0, json: null, err: String(e) }));
const backendUp = ping.status > 0 && ping.json !== null;
add({ id: 'backend', ok: backendUp, frena: !backendUp,
      detalle: backendUp ? `contesta JSON en ${api} (HTTP ${ping.status} a un pedido vacío, que es lo esperado)` : `no contesta JSON en ${api}`,
      arreglo: backendUp ? undefined : 'levantar el backend local (sail up) — skill harness-local' });

// 3 · ARTISAN Y MIGRACIONES. Un módulo nuevo sin autoload rompe artisan; una migración pendiente deja la base
// con otra forma que el código (una columna que falta da un 500 lejos de su causa).
const container = process.env.HARNESS_BACKEND_CONTAINER || 'legacy-backend-laravel.test-1';
const status = spawnSync('docker', ['exec', container, 'php', 'artisan', 'migrate:status'], { encoding: 'utf8', timeout: 120_000 });
const out = `${status.stdout ?? ''}${status.stderr ?? ''}`;
if (status.status !== 0 && /not found|Class "/.test(out)) {
    add({ id: 'artisan', ok: false, frena: true, detalle: `artisan no arranca: ${(out.match(/Class "[^"]+" not found/) ?? ['error al cargar'])[0]}`,
          arreglo: `docker exec ${container} composer dump-autoload` });
} else if (status.status !== 0) {
    add({ id: 'artisan', ok: false, frena: false, detalle: `no pude correr migrate:status en ${container}`,
          arreglo: 'revisar que el contenedor del backend esté arriba (docker ps)' });
} else {
    const pending = out.split('\n').filter((l) => /Pending/.test(l)).map((l) => l.trim().split(/\s+/)[0]);
    // Las de VISTAS de reportes no cambian ninguna tabla que lea un flujo, y la del 2026-10-22 falla a propósito
    // contra el volcado local (busca un texto exacto en una vista creada a mano en prod): avisan, no frenan.
    const tables = pending.filter((m) => !/view/i.test(m));
    add({ id: 'migraciones', ok: pending.length === 0, frena: tables.length > 0,
          detalle: pending.length ? `${pending.length} pendiente(s): ${pending.join(', ')}` : 'ninguna pendiente',
          arreglo: pending.length ? `docker exec ${container} php artisan migrate --path=database/migrations/<archivo>.php (de a una; NUNCA migrate:fresh)` : undefined });
}

// 4 · LOS MOCKS LOCALES. Ninguno frena: las centrales y las entidades, que eran los que exigía el prevuelo de la
// consola, las contesta Mimic desde el 2026-12-17 (el punto 8). Los que quedan son del wizard en el navegador o de un
// producto puntual (medido el 2026-11-02: con payvalida, forms y financial-health caídos, las suites por consola
// pasan), así que avisa con a quién le hace falta.
const BLOCKING = new Set<string>();
for (const m of MOCKS) {
    const up = await fetch(`http://127.0.0.1:${m.port}/`, { signal: AbortSignal.timeout(3_000) }).then(() => true).catch(() => false);
    if (up) continue;
    add({ id: `mock:${m.id}`, ok: false, frena: BLOCKING.has(m.id),
          detalle: `${m.label} (:${m.port}) caído · lo necesita: ${m.needs}`, arreglo: mockStart(m.id) });
}
if (!checks.some((c) => c.id.startsWith('mock:'))) add({ id: 'mocks', ok: true, frena: false, detalle: `los ${MOCKS.length} mocks contestan` });

// 5 · LOS PERFILES AGOTADOS. Las corridas que cierran suman al cupo del mes y en local nadie lo reinicia.
const exhausted = await query<{ lender: string; perfil: string; usado: number; tope: number }>(
    `SELECT l.name AS lender, c.name AS perfil, c.already_used_loan AS usado, COALESCE(c.period_loan_limit, c.loan_limit) AS tope
       FROM lender_users_categories c JOIN lenders l ON l.id = c.lender_id AND l.response_type IN (2, 3)
      WHERE COALESCE(c.period_loan_limit, c.loan_limit) > 0 AND c.already_used_loan >= COALESCE(c.period_loan_limit, c.loan_limit)
      ORDER BY l.name, c.name`).catch((e) => { add({ id: 'base', ok: false, frena: true, detalle: `la base local no contesta: ${e}` }); return null; });
if (exhausted) {
    add({ id: 'cupo', ok: exhausted.length === 0, frena: false,
          detalle: exhausted.length ? `${exhausted.length} perfil(es) CreditopX agotados (su cupo dará profile_quota_exhausted): `
              + exhausted.slice(0, 5).map((r) => `${r.lender} · ${r.perfil}`).join(', ') + (exhausted.length > 5 ? '…' : '')
              : 'ningún perfil agotado',
          arreglo: exhausted.length ? 'make harness-quota-reset TARGET=local APPLY=1' : undefined });
}
// 6 · CODEUDOR SIN CATÁLOGO. Una entidad cuyas categorías activas exigen codeudor pero que sólo tiene catálogo de
// documentos para la rama SIN codeudor deja la solicitud trabada en el estado intermedio: `authorize` contesta 200,
// difiere al codeudor y no numera ni genera nada (`LoanAuthorizationService::authorize`, «SOLO PARA ENTIDADES CON
// CATÁLOGO»). Medido el 2026-11-02: AltaX en la base local (en prod sus categorías no piden codeudor). Avisa, no
// frena: es un dato de la base, y una suite de esa entidad va a fallar por él y no por el código.
const mismatch = await query<{ lender: string; id: number }>(
    `SELECT DISTINCT l.name AS lender, l.id
       FROM lenders l
       JOIN lender_users_categories c ON c.lender_id = l.id AND c.requires_cosigner = 1 AND COALESCE(c.active, 1) = 1
      WHERE l.response_type IN (2, 3)
        AND EXISTS (SELECT 1 FROM lender_signing_documents d WHERE d.lender_id = l.id AND d.status = 1)
        AND NOT EXISTS (SELECT 1 FROM lender_signing_documents d WHERE d.lender_id = l.id AND d.status = 1 AND d.requires_cosigner = 1)
      ORDER BY l.name`).catch(() => null);
if (mismatch) {
    add({ id: 'codeudor-sin-catalogo', ok: mismatch.length === 0, frena: false,
          detalle: mismatch.length ? `exigen codeudor y su catálogo sólo trae la rama sin codeudor (la firma queda trabada en el intermedio): `
              + mismatch.map((r) => `${r.lender} (${r.id})`).join(', ')
              : 'ninguna entidad exige codeudor sin catálogo para esa rama',
          arreglo: mismatch.length ? 'comparar con prod (`bin/pg sql --target prod`) y alinear `lender_users_categories.requires_cosigner` o el catálogo de esa entidad en la base local' : undefined });
}
// 7 · RENTING SIN PLAZO. El número de cuotas de cada plan sale de `count` o `weeks` en `lenders.calculator`
// (`LenderCalculator::optionCount`, legacy-backend). Un plan sin ninguno sale con 0 cuotas y `schedule: []`, y el
// front rechaza el plan entero: `payment-schedule` da 500 con INVALID_PAYLOAD, lejos de su causa. Medido el
// 2026-11-02: Motai R (169) en la base local; en prod todas declaran `weeks`. Avisa, no frena.
const calculators = await query<{ id: number; lender: string; calculator: string }>(
    `SELECT id, name AS lender, calculator FROM lenders WHERE calculator IS NOT NULL`).catch(() => null);
if (calculators) {
    const noTerm = calculators.filter((r) => {
        try {
            const plans: any[] = (typeof r.calculator === 'string' ? JSON.parse(r.calculator) : r.calculator)?.plans ?? [];
            return plans.some((p) => !Number.isFinite(Number(p?.count ?? p?.weeks)));
        } catch { return false; }
    });
    add({ id: 'calculator-sin-plazo', ok: noTerm.length === 0, frena: false,
          detalle: noTerm.length ? `planes de renting sin \`count\` ni \`weeks\` (salen con 0 cuotas y payment-schedule da 500): `
              + noTerm.map((r) => `${r.lender} (${r.id})`).join(', ')
              : 'todos los planes de renting declaran su plazo',
          arreglo: noTerm.length ? 'usar en la prueba una entidad que declare `weeks`, o alinear su `lenders.calculator` con prod (`bin/pg sql --target prod`)' : undefined });
}
// 8 · MIMIC. El harness dicta al mimic elegido (el de la Mac por defecto) y el backend local le pregunta al que diga su `.env`: si no es el
// mismo, el dictado no llega y la corrida usa la respuesta por defecto sin avisar (F-139). Frena
// si lo que se dicta (centrales, OTP) va a otro lado; el resto, avisa. El detalle: `make harness-mimic`.
{
    const mimicCheck = spawnSync('node', [resolve(import.meta.dirname, 'mimic-use.ts')], { encoding: 'utf8', timeout: 30_000 });
    const lines = (mimicCheck.stdout || '').split('\n').map((l) => l.trim()).filter(Boolean);
    const head = lines.find((l) => l.startsWith('MIMIC')) ?? 'MIMIC · sin estado';
    const problem = lines.find((l) => l.startsWith('✗') || l.startsWith('⚠ el mimic elegido') || /^⚠ \d+ variable/.test(l));
    add({ id: 'mimic', ok: mimicCheck.status === 0 && !problem, frena: mimicCheck.status === 1,
          detalle: problem ? `${head.replace(/^MIMIC · /, '')} · ${problem.replace(/^[✗⚠] /, '')}` : head.replace(/^MIMIC · /, ''),
          arreglo: problem ? 'make harness-mimic (el detalle) · make harness-mimic USE=local (los alinea con el de la Mac)' : undefined });
}
// 9 · EL ENCIERRO. ¿El backend local está encerrado (lo de siempre desde el 2026-12-20) y qué intentó alcanzar fuera de
// la Mac en la última semana? No frena: cada corrida lo enchufa sola (`pkg/egress.ts`).
{
    const { egressReport, egressStatus } = await import('../pkg/egress.ts');
    const st = egressStatus();
    const watched = st.containers.filter((c) => c.watched).map((c) => c.name);
    const week = egressReport(new Date(Date.now() - 7 * 86400e3));
    const fresh = week.filter((x) => x.verdict === 'new' || (x.verdict === 'blocked' && !x.why));
    const off = !st.sink || !watched.length;
    add({ id: 'egress', ok: !off && st.mode === 'seal' && !fresh.length, frena: false,
          detalle: off ? 'el encierro no está puesto en el backend'
              : st.mode !== 'seal' ? 'el encierro está APAGADO (modo vigía): lo de afuera pasa y sólo se anota'
              : fresh.length ? `en 7 días quiso salir a destinos que nadie registró: ${fresh.map((x) => x.host).join(', ')}`
              : 'encierro puesto; nada nuevo en 7 días',
          arreglo: off ? 'make harness-egress CMD=up' : st.mode !== 'seal' ? 'make harness-egress CMD=seal'
              : fresh.length ? 'make harness-egress CMD=report SINCE=7d' : undefined });
}
await close().catch(() => {});

const blocking = checks.filter((c) => !c.ok && c.frena);
say('\n  HARNESS DOCTOR · local\n');
for (const c of checks) {
    say(`  ${c.ok ? '✓' : c.frena ? '✗' : '⚠'} ${c.id.padEnd(28)} ${c.detalle}`);
    if (!c.ok && c.arreglo) say(`      → ${c.arreglo}`);
}
say(`\n  ${blocking.length ? `${blocking.length} cosa(s) FRENAN: una corrida ahora no correría o mentiría` : 'nada frena'}`
    + ` · ${checks.filter((c) => !c.ok && !c.frena).length} aviso(s)\n`);
if (JSON_OUT) process.stdout.write(JSON.stringify({ formato: 'harness.doctor/v1', target: TARGET, ok: blocking.length === 0, checks }) + '\n');
process.exit(blocking.length ? 1 : 0);
