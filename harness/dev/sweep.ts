// sweep — recorredor HEADLESS de flujos (sin navegador): imita las llamadas que hace el wizard
// pantalla por pantalla, contra el backend local, para mapear CONDUCTAS por comercio × entidad.
//
//   node dev/sweep.ts matrix <slug...>     → siembra un uReq FRESCO por entidad, la selecciona
//                                            (update-user-request, como la action de /lenders) y
//                                            clasifica el resultado por CONDUCTA:
//                                              standBy (in-platform) · modal (self-management) ·
//                                              redirect externo · otp-lender · ERROR (con causa)
//   node dev/sweep.ts abaco <slug> <lenderId>
//                                          → flujo de ÁBACO (RENTING): siembra, elige el lender, y corre
//                                            la cadena completa requiere→init→login(1,2)→results, que es
//                                            lo que hace el wizard cuando `lenders.product = 'renting'`.
//                                            El veredicto (ingreso ok/insuficiente) lo controla el setting
//                                            `abaco_config.mock_pass`. Ver findings F-46/F-47.
//   node dev/sweep.ts close <slug> <lenderId> [monto]
//                                          → intenta el CIERRE rt=2 entero por API, siguiendo la
//                                            misma secuencia de endpoints que las pantallas del
//                                            wizard (continue → confirm → fecha → cronograma →
//                                            send-otp → verify-otp → authorize) y reporta cada
//                                            paso con su HTTP status. Imprime el estado final.
//
// Por qué existe: probar N comercios × M entidades por UI cuesta minutos por corrida; por API son
// segundos, y el LOG de cada paso es el insumo para documentar los flujos (las trampas del sistema
// viven en `knowledge/traps/`; el mecanismo, en los temas de knowledge).
// Las conductas se clasifican por los MISMOS campos que mira el front (standBy/showModal/url/…).
//
// Gotchas que ya nos mordieron (ver Findings):
//   · UA de iPhone SIEMPRE (onlyMobileValidation → 403 con UA de escritorio).
//   · E2E_TARGET default es dev → acá se fuerza local salvo override explícito.
//   · El teléfono 3131010101 debe estar scrubbeado antes de cada register.

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

process.env.E2E_TARGET ||= 'local';
(await import('../pkg/env.ts')).refuseReadOnlyTarget('sweep.ts');
process.env.CFE_TARGET ||= 'local';

/* ⚠ ESTE IMPORT VA DINÁMICO, Y NO ES ESTILO. `pkg/merchants.ts` importa `pkg/db.ts`, que importa
   `pkg/env.ts`, y ahí `TARGET` se resuelve UNA vez al evaluar el módulo. Los imports estáticos de ES
   se evalúan ANTES de la primera sentencia de este archivo, así que con `import ... from` el módulo
   quedaba fijado en `dev` —el default— antes de que la línea de abajo pudiera forzar `local`: el
   runner imprimía «target local» y leía y escribía contra el RDS COMPARTIDO de dev. Medido el
   2026-09-09: con el import estático `TARGET` es `dev` y el host la RDS; con este orden es `local` y
   127.0.0.1. Por eso los imports de `db`/`inject` de más abajo ya eran dinámicos — a este le faltaba.
   Si lo «ordenás» subiéndolo, vuelve el defecto y no falla: cambia de base en silencio. */
const { branchPhone } = await import('../pkg/phones.ts');
const { one, exec, query, close } = await import('../pkg/db.ts');
const { synthFill } = await import('../pkg/inject.ts');
// Misma capa de aserción que el camino VISUAL (dev/guided.spec.ts). Que "pasó" signifique lo mismo en
// los dos es lo que hace informativa una divergencia: mismas aserciones + distinto transporte ⇒ la
// diferencia ES el frontend.
const trace = await import('../pkg/trace.ts');
// El forense de logs es un módulo APARTE del de aserciones y así debe quedar: `traza` decide, `loki`
// explica. Mezclarlos sería el primer paso para que una ausencia de log empiece a fallar corridas.
const loki = await import('../pkg/loki.ts');

// El registro de comercios por `pkg/flows.ts` (formato nuevo, por base, y el viejo).
const { branchFor } = await import('../pkg/flows.ts');
// El backend contra el que corre esta prueba, POR TARGET (misma resolución que usa el resto del harness:
// `E2E_MOCK_URL` como override explícito, si no la cadena `.env.<target>`).
//
// Antes esto era `process.env.E2E_MOCK_URL ?? 'http://localhost'`, saltándose la cadena: `.env.dev` define
// `E2E_API_BASE_URL` pero NO `E2E_MOCK_URL`, así que con `E2E_TARGET=dev` el fallback mandaba el register
// del cliente al backend LOCAL mientras las escrituras SQL iban a la base de DEV → el user_request nacía
// apuntando a un `users.id` que solo existe en local, quedaba HUÉRFANO y todo endpoint que resuelve el
// usuario moría con 500 ("Attempt to read property ... on null"). Es el mismo pozo de F-65, por un camino
// que ese arreglo no cubría: `pkg/config.ts` ya lo resolvía bien y este archivo no lo usaba.
const { config: e2eConfig } = await import('../pkg/config.ts');
const API = e2eConfig.mockUrl;
let PHONE = '3131010101';   // se ajusta al largo que declara el país del comercio
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.5 Mobile/15E148 Safari/604.1';
// `x-cognito-identity-id` = el sub del ASESOR. Lo manda el wizard (default-layout arma authHeaders) y el
// middleware ResolveCognitoUser lo convierte en el usuario autenticado. Sin él, `update-user-request`
// hace `auth()->check() ? auth()->user()->id : $request->corporate_user_id` → NULL, y BORRA el asesor que
// venía en la solicitud. Eso rompe Ábaco después (su log exige corporate_user_id NOT NULL). Ver F-46.
// El sub del asesor: el de PRUEBA del comercio de la sucursal (`advisorSubjectFor`), que se conoce al elegirla, así
// que la cabecera viaja en `ADVISOR` (por llamada) y no fija en el cliente. Import dinámico porque este archivo
// fuerza `E2E_TARGET` arriba y un import estático corre antes (F-187).
const { advisorSubjectFor } = await import('../pkg/preflight-branch.ts');
const { createCustomer } = await import('../pkg/http.ts');
const HDRS: Record<string, string> = { 'content-type': 'application/json', accept: 'application/json', 'user-agent': UA };
const ADVISOR: Record<string, string> = {};
/** Fija el asesor de prueba del comercio de `hash` para las llamadas que siguen; devuelve su sub ('' si no tiene). */
function useAdvisorOf(hash: string): string {
    const sub = advisorSubjectFor(hash);
    if (sub) ADVISOR['x-cognito-identity-id'] = sub; else delete ADVISOR['x-cognito-identity-id'];
    return sub;
}


function scrub(): void {
    spawnSync('node', ['bin/dbops.ts', 'scrubphone', PHONE], { cwd: new URL('..', import.meta.url).pathname });
}

// El cliente vive en `pkg/http.ts`: había CINCO copias de esto, y las cinco confundían un
// timeout con una caída y no anotaban nada. `http` queda como el verbo de siempre.
const customer = createCustomer({ base: API, headers: HDRS, timeoutMs: 60_000, recorte: 160 });
const http = (method: string, path: string, body?: unknown): Promise<{ status: number; json: any }> => customer.llamar(method, path, body, ADVISOR);

/** register + INSERT del uReq + buró sintético. Devuelve el id, o '' si falló. */
async function seed(hash: string, amount: number): Promise<string> {
    /* El largo del móvil lo valida el país del COMERCIO: contra uno de fuera de Colombia el registro
       se cae con un 422 y el sweep reporta «seed falló» sin decir por qué. */
    PHONE = await branchPhone(hash, Number(PHONE));
    const advisorSub = useAdvisorOf(hash);
    scrub();
    const reg = await http('POST', '/api/onboarding/phone/register', {
        phone_number: PHONE, phoneNumber: PHONE, terms: true, policies: true,
        otp_length: 4, otpLength: 4, partner_branch_hash: hash, partnerBranchHash: hash,
    });
    const uid = reg.json?.data?.user?.id;
    if (!uid) return '';
    const br = await one<{ b: number; a: number }>('SELECT id AS b, allied_id AS a FROM allied_branches WHERE hash=?', [hash]);
    if (!br) return '';
    // El asesor es el de prueba del comercio (mismo criterio que guided.spec.ts); si no tiene, se cae al primer
    // asesor de la sucursal para no dejarlo NULL.
    const advisorId = (advisorSub
        ? (await one<{ id: number }>('SELECT id FROM users WHERE cognito_id=? LIMIT 1', [advisorSub]).catch(() => null))?.id
        : null)
        ?? (await one<{ id: number }>('SELECT id FROM users WHERE allied_branch_id=? AND cognito_id IS NOT NULL LIMIT 1', [br.b]).catch(() => null))?.id
        ?? null;
    const ins = await exec(
        // corporate_user_id (el ASESOR) NO es opcional para todos los flujos: Ábaco registra cada paso en
        // `user_request_additional_information`, cuya columna `corporate_user_id` es NOT NULL → sin asesor
        // el login y los results de Ábaco mueren con "Column 'corporate_user_id' cannot be null".
        // `guided.spec.ts` ya lo sembraba; acá faltaba.
        'INSERT INTO user_requests (user_id, allied_id, allied_branch_id, lender_id, amount, original_amount, user_request_status_id, corporate_user_id, credit_line_id, fee_number, fee_value, rate, created_at, updated_at) VALUES (?,?,?,NULL,?,?,1,?,1,0,0,0,NOW(),NOW())',
        [uid, br.a, br.b, amount, amount, advisorId],
    ).catch(() => null);
    if (!ins?.insertId) return '';
    await synthFill(ins.insertId, { income: 2_500_000, score: 700 });
    return String(ins.insertId);
}

/** Selecciona la entidad como lo hace la action de /lenders y clasifica por CONDUCTA. */
async function select(ur: string, lenderId: number): Promise<string> {
    const r = await http('POST', `/api/onboarding/loan-application/update-user-request/${ur}`, {
        lender_id: lenderId, fee_number: 4, original_amount: 2_000_000, amount: 2_000_000,
        initial_fee: 0, rate: '0', transaction_data: null,
    });
    const d = r.json?.data;
    if (r.status !== 200 || r.json?.success === false || !d) {
        const msg = String(r.json?.message ?? r.json?.raw ?? `HTTP ${r.status}`).split('\n')[0];
        return `ERROR · ${msg.slice(0, 90)}`;
    }
    // ADITIVO, no primera-coincidencia: una entidad puede traer modal Y url a la vez (ej. Bancolombia vía
    // Payvalida: modal + transaction.url del checkout). El front decide por combinación; acá reportamos todo.
    const traits: string[] = [];
    if (d.standBy) traits.push('standBy (in-platform)');
    if (d.validateLenderOtp) traits.push('otp-lender');
    if (d.showModal) traits.push(`modal${d.isSelfManagement ? '·self-mgmt' : ''} "${String(d.modalMessage ?? '').slice(0, 40)}"`);
    // 2ª variante de modal: showModal=false pero openProcessModal=true (Lagobo/Davivienda/Meddipay) —
    // el "modal de proceso": seguí en el punto de venta / en la app del lender / en el celular del cliente.
    if (!d.showModal && d.openProcessModal) traits.push(`processModal "${String(d.modalMessage ?? '').slice(0, 40)}"`);
    if (d.qrUrl) traits.push('qr');
    /* El SOBRE a postear: cuando el back lo incluye manda `url` en NULL, así que sin esto una
       integración que se entrega por POST (hoy BCP) salía como «sin conducta reconocible». */
    if (d.postRedirect) {
        let h = String(d.postRedirect.action ?? '');
        try { h = new URL(h).host; } catch { /* */ }
        traits.push(`post→${h || 'sin action'}`);
    }
    const u = d.url || d.transaction?.url;
    if (u) { let h = u; try { h = new URL(u).host; } catch { /* */ } traits.push(`url→${h}`); }
    return traits.length ? traits.join(' + ') : 'sin conducta reconocible (revisar data)';
}

// ───────────────────────────── matrix ─────────────────────────────
async function matrix(slugs: string[]): Promise<void> {
    for (const slug of slugs) {
        const hash = branchFor(slug, process.env.E2E_TARGET || 'local');
        if (!hash) { console.log(`\n■ ${slug}: sin branch_hash en .flows.json`); continue; }
        const lenders = await query<{ id: number; name: string; rt: number }>(
            'SELECT l.id, l.name, l.response_type rt FROM lenders_by_allied_branches lab JOIN allied_branches ab ON ab.id=lab.allied_branch_id JOIN lenders l ON l.id=lab.lender_id WHERE ab.hash=? AND l.status=1 ORDER BY l.response_type, l.id', [hash]);
        console.log(`\n■ ${slug} (${hash}) — ${lenders.length} entidades configuradas`);

        // listado (una vez): qué decide MOSTRAR el marketplace para este perfil
        const ur0 = await seed(hash, 2_000_000);
        const lv2 = ur0 ? await http('GET', `/api/onboarding/loan-application/lenders-v2/${ur0}`) : null;
        const listed = new Set<number>((lv2?.json?.data?.lenders ?? []).map((x: any) => Number(x.id ?? x.lender_id)));

        for (const l of lenders) {
            const ur = await seed(hash, 2_000_000);
            if (!ur) { console.log(`   #${l.id} ${l.name}: seed falló`); continue; }
            const out = await select(ur, l.id);
            const mark = listed.has(l.id) ? 'lista' : 'NO lista';
            console.log(`   rt${l.rt} #${String(l.id).padEnd(4)} ${l.name.slice(0, 30).padEnd(31)} [${mark.padEnd(8)}] → ${out}`);
        }
    }
}

// ───────────────────────────── close ─────────────────────────────
const trim = (j: any) => JSON.stringify(j?.data ?? j).slice(0, 150);

async function closeRt2(slug: string, lenderId: number, amount: number): Promise<void> {
    const hash = branchFor(slug, process.env.E2E_TARGET || 'local');
    if (!hash) { console.log(`✗ ${slug} sin branch_hash`); return; }
    const ur = await seed(hash, amount);
    if (!ur) { console.log('✗ seed falló'); return; }
    console.log(`■ cierre headless · ${slug} · lender #${lenderId} · uReq ${ur} · monto ${amount.toLocaleString('es-CO')}`);

    trace.traceUReq(ur);
    const step = async (name: string, method: string, path: string, body?: unknown) => {
        const r = await http(method, path, body);
        console.log(`  ${r.status === 200 ? '●' : '✗'} ${name.padEnd(24)} HTTP ${r.status} · ${trim(r.json)}`);
        // cada llamada es el equivalente headless de una pantalla → misma traza contrastada que el visual
        trace.step('API', name);
        await trace.drain();
        return r;
    };

    const sel = await step('select', 'POST', `/api/onboarding/loan-application/update-user-request/${ur}`, { lender_id: lenderId, fee_number: 4, original_amount: amount, amount, initial_fee: 0, rate: '0', transaction_data: null });
    if (!sel.json?.data?.standBy) {
        console.log('  ⚠ la selección NO devolvió standBy — esto no es un cierre in-platform; corto acá.');
        // Y se JUZGA igual: cortar en el primer paso es "quedó a mitad" (exit 2), no un cierre exitoso.
        await closeAndJudge(ur);
        return;
    }

    await step('continue (index)', 'GET', `/api/loans/requests/${ur}`);
    await step('confirm', 'POST', '/api/loans/requests/confirm', { user_request_id: Number(ur) });

    // Las pantallas de fechas/cronograma viven BAJO el prefijo promissory-note (lo enseñó un 404).
    const PN = `/api/loans/requests/promissory-note`;
    const dates = await step('select-payment-date', 'GET', `${PN}/${ur}/select-payment-date`);
    // La forma real (aprendida corriendo): data = { view, nextPaymentDates: [{date, day}], selectedCycle, … }
    const dOpts = dates.json?.data?.nextPaymentDates ?? dates.json?.data?.dates ?? [];
    const firstDate = Array.isArray(dOpts) ? (dOpts[0]?.date ?? dOpts[0]) : null;
    await step('confirm-payment-date', 'POST', `${PN}/${ur}/confirm-payment-date`, { user_request_id: Number(ur), payment_date: firstDate, date: firstDate });

    const sim = await step('simulate-schedule', 'GET', `${PN}/${ur}/simulate-payment-schedule`);
    const cycles = sim.json?.data?.cycles ?? sim.json?.data?.simulations ?? sim.json?.data ?? [];
    const cyc = Array.isArray(cycles) ? cycles[0] : cycles;
    const urRow = await one<{ a: number }>('SELECT allied_id a FROM user_requests WHERE id=?', [ur]);
    await step('confirm-schedule', 'POST', `${PN}/${ur}/confirm-payment-schedule`, {
        user_request_id: Number(ur), amount, lender_id: lenderId, allied_id: urRow?.a,
        fee_number: cyc?.fee_number ?? cyc?.feeNumber ?? 4, selected_cycle: cyc ?? {},
    });

    // GENERAR los documentos antes de firmar: es el loader de sign-documents quien los crea (el show del
    // pagaré); sin esto, authorize muere con "PromissoryNote no encontrado".
    await step('promissory (show/gen)', 'GET', `${PN}/${ur}`);

    await step('send-otp (firma)', 'POST', '/api/loans/requests/promissory-note/validate/send-otp', { user_request_id: Number(ur) });
    await step('verify-otp', 'POST', '/api/loans/requests/promissory-note/validate/verify-otp', { user_request_id: Number(ur), otp: PHONE.slice(-6) });

    // ── Path IMEI (SmartPay): el desembolso NO pasa por `authorize`. ──
    // El asesor escanea el IMEI (device/register) y el cliente dispara device/{ur}/disburse, que autoriza
    // y desembolsa en un solo paso. Llamar a `authorize` acá ROMPE el flujo: falla, hace rollback y deja
    // el OTP consumido, con lo que el disburse posterior arranca con otp_id=null y muere en un null.
    const isImei = await one<{ n: number }>(
        "SELECT COUNT(*) n FROM lenders l JOIN paths p ON p.id = l.path_id WHERE l.id = ? AND p.name = 'IMEI'", [lenderId]);
    if (isImei?.n) {
        const imei = process.env.SWEEP_IMEI || '356938035643809';   // 15 dígitos (validación size:15)
        await step('device/register (IMEI)', 'POST', '/api/loans/requests/device/register', { imei, user_request_id: Number(ur) });
        await step('device/disburse', 'POST', `/api/loans/requests/device/${ur}/disburse`, {});
    } else {
        await step('authorize', 'POST', '/api/loans/requests/promissory-note/validate/authorize', { user_request_id: Number(ur) });
    }

    await closeAndJudge(ur);
}

/**
 * El cierre de la corrida: traza + veredicto + exit code + forense. Es UNA función y no código repetido
 * porque `closeFlow` tiene más de una salida, y la que corta temprano (`select` sin standBy) se estaba
 * yendo por un `return` pelado: sin resumen, sin veredicto y con **exit 0** — o sea reportando "cerró"
 * una corrida que no pasó del primer paso. Es exactamente el bug que el comentario de acá abajo dice
 * haber arreglado, sobreviviendo en el otro camino. Toda salida pasa por acá.
 */
async function closeAndJudge(ur: number | string): Promise<void> {
    await trace.summary();
    const v = await trace.verdict(ur, process.env.E2E_RESULT ?? 'success');
    // Antes esto era un console.log y sweep SIEMPRE salía 0: podía imprimir "estado final: 8 Cancelado"
    // y reportar éxito. Ahora el desenlace decide el exit code, que es lo que lo vuelve usable en cadena.
    if (!v.existe || v.malo || v.miente.length) process.exitCode = 1;
    else if (!v.ok) process.exitCode = 2;   // a mitad de flujo: ni éxito ni desastre

    // El POR QUÉ, solo cuando hizo falta. Va DESPUÉS del exit code a propósito: el forense no lo toca —
    // la BD ya dictó el veredicto y esto solo lo explica. Si cerró bien, ni consulta.
    await loki.forensicOnClose(ur, v);
}

// ───────────────────────────── abaco (renting) ─────────────────────────────
async function abacoFlow(slug: string, lenderId: number): Promise<void> {
    const hash = branchFor(slug, process.env.E2E_TARGET || 'local');
    if (!hash) { console.log(`✗ ${slug} sin branch_hash`); return; }
    const ur = await seed(hash, 2_000_000);
    if (!ur) { console.log('✗ seed falló'); return; }
    console.log(`■ Ábaco/renting · ${slug} · lender #${lenderId} · uReq ${ur}`);

    const sel = await http('POST', `/api/onboarding/loan-application/update-user-request/${ur}`, {
        lender_id: lenderId, fee_number: 4, original_amount: 2_000_000, amount: 2_000_000,
        initial_fee: 0, rate: '0', transaction_data: null,
    });
    console.log(`  ● select                 HTTP ${sel.status}`);

    const stepItem = async (n: string, p: string, b: unknown) => {
        const r = await http('POST', p, b);
        console.log(`  ${r.json?.code?.startsWith?.('ABAC') || r.json?.code === 'MOTV1001' ? '●' : '✗'} ${n.padEnd(22)} ${r.json?.code ?? r.status} · ${String(r.json?.message ?? '').slice(0, 52)}`);
        return r.json;
    };

    const req = await stepItem('requiere Ábaco', '/api/onboarding/motai/check-abaco-requirement', { userRequestId: Number(ur) });
    if (req?.code !== 'MOTV1001') { console.log('  ⚠ este lender NO pide Ábaco (¿product != renting?) — corto acá.'); return; }

    const init = await stepItem('init/gig-economy', '/api/onboarding/scraping/init/gig-economy', { partnerBranchId: hash, creditProcessId: Number(ur) });
    const d = init?.data ?? {};
    if (!d.customerId) { console.log('  ⚠ init sin customerId — revisá Ábaco en Mimic (los campos van al nivel RAÍZ).'); return; }

    const common = { token: d.token, platform: 'uber', customerId: d.customerId, creditProcessId: Number(ur), sessionId: d.sessionId };
    await stepItem('login step-1', '/api/onboarding/scraping/login/step-1', { ...common, credentials: { phone: PHONE } });
    // step-2 es el que marca `auth: '200 - OK'` en el log; sin él el fixture local no genera ingresos.
    await stepItem('login step-2', '/api/onboarding/scraping/login/step-2', { ...common, _sessionCookie: '', credentials: { code: '1234' } });
    await stepItem('results', '/api/onboarding/scraping/results', { customerId: d.customerId, creditProcessId: Number(ur) });

    const log = await one<{ d: string }>("SELECT CAST(data_json AS CHAR) d FROM user_request_additional_information WHERE user_request_id=? AND type_data='Abaco results' ORDER BY id DESC LIMIT 1", [ur]).catch(() => null);
    if (log) {
        try {
            const j = JSON.parse(log.d);
            console.log('  ► plataformas →', JSON.stringify(j.response?.platforms ?? {}));
            console.log('    (el veredicto lo fija el setting abaco_config.mock_pass)');
        } catch { /* */ }
    }
}

// ───────────────────────────── main ─────────────────────────────
const [, , mode, ...args] = process.argv;
if (mode === 'matrix') await matrix(args.length ? args : ['motai']);
else if (mode === 'close') await closeRt2(args[0], Number(args[1]), Number(args[2] ?? 2_000_000));
else if (mode === 'abaco') await abacoFlow(args[0], Number(args[1]));
else console.log('uso: node dev/sweep.ts matrix <slug...> | close <slug> <lenderId> [monto] | abaco <slug> <lenderId>');
await close().catch(() => {});
