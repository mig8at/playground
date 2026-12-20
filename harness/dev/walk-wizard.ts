// walk-wizard.ts — el WIZARD de punta a punta POR HTTP: pasa por todas las pantallas, sin navegador.
//
//   node dev/walk-wizard.ts --cases '#e9409aff:77' --close --manual
//   node dev/walk-wizard.ts --cases 'pullman:77;pullman:77;pullman:77' --parallel --close --manual
//   node dev/walk-wizard.ts --merchant pullman --lender 77 --amount 2000000 --income 2500000 --score 700
//
// ES EL TERCER CAMINO, y contesta otra pregunta que los dos que ya había:
//   · `dev/case.ts`     → pega contra el BACKEND: dice si el backend decide bien. No ve el front.
//   · el panel          → recorrido VISUAL por el front, pero lo conduce una persona.
//   · éste              → recorre el FRONT por sus endpoints `.data` (ver `pkg/front.ts`): corre los
//                         loaders, los actions, el middleware y las validaciones zod de cada pantalla,
//                         en segundos y en paralelo. Lo que no corre es el JavaScript del cliente.
// Por qué hace falta el tercero: el bug de F-50 —un tipo de validación que el front no contempla y
// que termina cancelando el crédito— vive en un `action`. `case.ts` no pasa por ahí, y el panel
// necesita a alguien clickeando. Medido el 2026-09-02 con la uReq 502039 en qa.
//
// LA REGLA QUE LO HACE SEGURO: sólo se siguen las redirecciones que la app emite. Acá NO se adivina
// ninguna URL, porque en este wizard hay loaders que ESCRIBEN (`request-canceled` cancela con sólo
// cargarse). Si el front redirige a una ruta prohibida, el caminador NO la pide: lo reporta como
// desenlace y contrasta la BD. Ver `FORBIDDEN` en `pkg/front.ts`.
//
// LA ÚNICA URL QUE ESTE RUNNER ARMA SOLO ES EL HANDOFF. Al elegir una entidad CreditopX (rt=2/3/4),
// el backend arma `/self-service/<hash>/<ureq>/confirmation` y se lo manda al CUSTOMER por WhatsApp
// (`UserRequestService`: `standBy=true` + `sendSelfManagement`); el front del que eligió sólo muestra
// «se envió un mensaje». El caminador hace lo que haría el cliente al tocar el link: abre esa
// pantalla. Es el mismo salto A→B que hace el panel (`guided.spec.ts`), y se imprime como tal.
//
// CANAL (`--flow`): `self-service` por defecto (autogestión, sin sesión) · `merchant` (asesor: carga la
// sesión Cognito que cacheó el panel, ver `correr`) · `ecommerce` (entra por el CHECKOUT de la tienda con
// un contrato base64 armado con la identidad del caso, sigue el 302 con `?erId=`, y comprueba lo único
// que ese canal promete: que la solicitud quede ATADA al pedido y que personal-info llegue con los
// campos del comercio prellenados y bloqueados — `lockedFields`, la decisión del propio loader). El
// motor navegador cubre los tres (en ecommerce, el vínculo con el pedido; el prefill lo mira el HTTP).
//
// QUÉ SEED: lo mismo que `case.ts` y el panel, y por la misma razón —el buró no lo contesta el
// proveedor en local/dev— (`synthFill` al llegar a personal-info) y, con `--manual`, la validación
// manual de identidad (`manualValidation`, ver su cabecera). El teléfono y la cédula se DERIVAN por
// caso, igual que en `case.ts`: así dos casos en paralelo nunca comparten usuario.
// Con `--lambda` además se le DICTAN el empleo y el buró al mock de centrales para esa cédula, antes de
// arrancar: sin eso, al enviar personal-info Agildata contesta su default —una persona sin empleo— y
// Experian su reporte fijo, y el perfilamiento evalúa las categorías con eso (ver `employmentFor`).
//
// LAS TRES FUENTES: cada pantalla se contrasta con la BD en el momento (la columna de la derecha), y si
// el caso termina MAL se consulta además PostHog —qué eventos dejó y en qué pantalla registró el error—.
// Si cerró bien no se consulta nada, la misma regla que el forense de Loki. `FORENSE=1` lo fuerza.
//
// SALIDA: por caso, la lista de pantallas «NN /ruta │ BD estado», como el panel, y al final si cerró.
// Sin `--close` se detiene al LISTAR (rápido, para barrer comercios); con `--close` sigue hasta
// `loan-approved` y comprueba el estado 11 en la BD.
import '../pkg/cli-aliases.ts';   // los flags viejos (en español) siguen andando: ver ese archivo
import { synthIdImageUrl } from '../pkg/synth-id-images.ts';
import { preapprovalsUrl, preapprove } from '../pkg/preapproval.ts';
process.env.E2E_TARGET ||= 'local';
(await import('../pkg/env.ts')).refuseReadOnlyTarget('walk-wizard.ts');
export {};

/* ── EL ASESOR DE PRUEBA DEL COMERCIO ─────────────────────────────────────────────────────────────────────────────
 * Por el canal de asesor se entra como el asesor de prueba que el admin crea con cada comercio (`c<hash>-fake@`), con
 * la clave compartida del ambiente: lo mismo que `bin/advisor` y el panel.
 * Va ANTES de cargar `pkg/config.ts` y `pkg/cognito.ts`, que leen la cuenta una sola vez al importarse. Un asesor =
 * un comercio: casos de comercios distintos en una sola corrida no pueden compartir sesión. */
{
    const argOf = (n: string) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? (process.argv[i + 1] ?? '') : ''; };
    if ((argOf('flow') || 'self-service') === 'merchant' && !process.env.E2E_ADVISOR_ACCOUNT) {
        const { execFileSync } = await import('node:child_process');
        const merchants = [...new Set([argOf('merchant'), ...argOf('cases').split(/[;,]/).map((c) => c.trim().split(':')[0].replace(/^#/, ''))]
            .filter(Boolean))];
        const found = new Map<string, { email: string; sub: string }>();
        for (const m of merchants) {
            let r: any = null;
            try { r = JSON.parse(execFileSync(process.execPath, ['bin/dbops.ts', 'test-advisor', m], { encoding: 'utf8', timeout: 60_000 })); } catch { }
            if (!r?.ok || !r.email || !r.sub) {
                const adminT = process.env.E2E_TARGET === 'qa' ? 'dev' : process.env.E2E_TARGET;
                console.error(`  ✗ sin asesor de prueba para «${m}» en ${process.env.E2E_TARGET}: ${r?.motivo ?? 'no pude consultarlo'}`);
                console.error(`    se crea con: bin/pg admin test-advisor --target ${adminT} --allied ${r?.alliedId ?? '<id>'} (sin --apply muestra qué haría)`);
                process.exit(2);
            }
            found.set(r.email, { email: r.email, sub: r.sub });
        }
        if (found.size > 1) {
            console.error(`  ✗ los casos son de comercios distintos (${merchants.join(', ')}) y cada uno entra con su propio asesor de prueba: corré uno por comercio`);
            process.exit(2);
        }
        const [adv] = found.values();
        if (adv) {
            process.env.E2E_ADVISOR_ACCOUNT = adv.email;
            process.env.E2E_ADVISOR_SUB = adv.sub;   // el wizard lo usa como corporate_user_id
            console.log(`  ● asesor de prueba del comercio: ${adv.email}`);
        }
    }
}

const { FrontSession } = await import('../pkg/front.ts');
const { one, exec, close, TARGET, writeLines, dumpWrites, withSeedScope } = await import('../pkg/db.ts');

/* ⚠ CERRAR EN 11 CON OTRA ENTIDAD NO ES CERRAR. El veredicto de `pkg/trace.ts` mira el ESTADO; el caso pidió una entidad.
 * Medido el 2026-12-11 en qa (Rogans, pidiendo la 64): 505659, 505660 y 505665 quedaron con «Rogans X 0% Interés» (148)
 * y el caminador las dio por cerradas («✓ coincide»), porque el nombre pedido está adentro del de la otra y la pantalla
 * reordena las tarjetas al cambiar la cuota inicial. Devuelve qué entidad quedó si no es la pedida; null si es ella. */
async function otherLenderClosed(ur: number, wanted: unknown): Promise<string | null> {
    if (wanted == null || wanted === '' || !Number.isFinite(Number(wanted))) return null;
    const row = await one<{ id: number | null; name: string | null }>(
        'SELECT ur.lender_id AS id, l.name FROM user_requests ur LEFT JOIN lenders l ON l.id = ur.lender_id WHERE ur.id = ?', [ur]).catch(() => null);
    if (!row || row.id == null || Number(row.id) === Number(wanted)) return null;
    return `${row.name ?? '?'} (${row.id}) en vez de la ${wanted} pedida`;
}
const { synthFill, manualValidation } = await import('../pkg/inject.ts');
const { dictateEmployment, dictateBureauProfile, LAMBDA: RISK_LAMBDA, COMPANY_LAMBDA } = await import('../pkg/risk-lambda.ts');
const { payDownPayment } = await import('../pkg/wompi-down-payment.ts');
const { config, docGenNotice, backendLogsNotice, wireLocal, egressLines } = await import('../pkg/config.ts');
const { env } = await import('../pkg/env.ts');
const { branchDocument, branchPhone, syntheticPhone, coSignerPhone } = await import('../pkg/phones.ts');
const { joinAsCosigner, coSignerSignature, cosignerApi } = await import('../pkg/cosigner.ts');
const { findBranch: findBranchIn, merchantDocumentType: documentType } = await import('../pkg/merchants.ts');
const { postHogForensic } = await import('../pkg/posthog.ts');
const { createTrace, EXPECTED_STATUS } = await import('../pkg/trace.ts');
// El vocabulario de los recorridos en el log: cada paso dice su pieza y, al elegir la entidad, su recorrido entero.
const { pieceOfRoute, routeSummary } = await import('../pkg/journeys.ts');
const { answersFromSchema } = await import('../pkg/dynamic-form-answers.ts');
const { openBrowser, openContext, openCustomerTab, evidenceNotice, closeContext, advance, chooseEntity, errorBanner, waitForChange, screenPrint } =
    await import('../pkg/wizard-browser.ts');
const { validationErrors: screenErrors } = await import('../pkg/autofill-qr.ts');
const { mkdirSync, readFileSync, statSync, readdirSync, rmSync } = await import('node:fs');

// Las trazas de los casos que fallan (`.runs/caminar-…/traza.zip`) pesan 50–200 MB cada una y nadie las borraba: el
// 2026-12-17 eran 29 y 2 GB, de dos días de corridas. Al guardar una, quedan las 30 más nuevas y ninguna de más de 14
// días; de las demás se borra sólo el zip: la captura y el resto de la evidencia quedan.
function pruneTraces(keep = 30, maxDays = 14) {
    const oldest = Date.now() - maxDays * 86_400_000;
    let traces: { path: string; mtime: number }[] = [];
    try {
        traces = readdirSync('.runs').filter((d) => d.startsWith('caminar-')).flatMap((d) => {
            try { return [{ path: `.runs/${d}/traza.zip`, mtime: statSync(`.runs/${d}/traza.zip`).mtimeMs }]; } catch { return []; }
        });
    } catch { return; }
    traces.sort((a, b) => b.mtime - a.mtime);
    for (const [i, t] of traces.entries()) if (i >= keep || t.mtime < oldest) try { rmSync(t.path); } catch { /* ya no está */ }
}
const { cognitoStorageState, COGNITO_STATE_PATH, sessionHealth, howToRenewSession, renewSession, refreshSession } = await import('../pkg/cognito.ts');
const { branchToken, ecommerceContract, merchantSigningSecret, checkoutQuery } = await import('../pkg/ecommerce.ts');
const { registerBypass, restoreBypass } = await import('../pkg/otp-bypass.ts');

type Form = Record<string, string | number | null | undefined>;

// ─── argumentos ──────────────────────────────────────────────────────────────────────────────────
const arg = (n: string, d = ''): string => {
    const i = process.argv.indexOf(`--${n}`);
    return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : d;
};
const flag = (n: string) => process.argv.includes(`--${n}`);
/** La fecha de expedición del formulario (`--expedition AAAA-MM-DD`), en las tres partes que pide la pantalla. */
const issueOf = (ymd: string) => { const [y, m, d] = ymd.split('-').map(Number); return { issueDay: String(d), issueMonth: String(m), issueYear: String(y) }; };

/**
 * ¿El buró sale de las CENTRALES (el lambda dictado) o se SIEMBRA en la base? Fuera de local, donde haya un lambda con
 * dictado (`COMPANY_LAMBDA`, hoy qa), por defecto se consulta de verdad: sembrar hace que Experian salga de caché y el
 * lambda no se toque nunca, y así una ruta que devolvía 404 pasó inadvertida en cuatro corridas (503353 a 503356,
 * 2026-10-08). Para dictar hace falta el lambda, así que esto implica `--lambda`. `--centrales` lo fuerza;
 * `--sembrado` vuelve a sembrar. En dev y staging no hay a quién dictarle (F-149) y se siembra como antes.
 */
const REAL_BUREAUS = flag('centrales') ? true : flag('sembrado') ? false : TARGET !== 'local' && !!COMPANY_LAMBDA[TARGET];
const DICTATES = flag('lambda') || REAL_BUREAUS;

const FLOW = arg('flow', 'self-service');
/**
 * ¿HAY UN SOLO DISPOSITIVO EN ESTE CANAL? Sin asesor —autogestión y ecommerce— el que está frente a la
 * pantalla ES el cliente, en su propio navegador: no hay «celular del cliente» al que entregarle nada.
 * Acá no hay ventanas (esto va por HTTP), pero el rastro las NOMBRABA igual —«B (celular): handoff»— y
 * un nombre que no corresponde se lee como si el producto pidiera dos pantallas. Medido el 2026-09-15:
 * el front manda a `/continue` en los dos canales, así que el desajuste se veía en los dos.
 */
const SINGLE_DEVICE = FLOW === 'self-service' || FLOW === 'ecommerce';
/** Cómo se NOMBRA el tramo del cliente en el rastro: el arnés dice lo que hay, no lo que supone. */
const CUSTOMER_SEGMENT = SINGLE_DEVICE ? 'el cliente sigue acá (un solo dispositivo)' : 'B (celular): handoff';
const AMOUNT = Number(arg('amount', '2000000'));
/**
 * Qué contestar en un GATE MANUAL — una pantalla que no tiene «Continuar» sino una DECISIÓN
 * («Aprobado» / «Rechazado»), como `entidad/resultado` del vehicular de BCP.
 *
 * ⚠ SIN BANDERA EL CAMINADOR SE DETIENE, y es a propósito. Adivinar acá no es avanzar: es tomar por su
 * cuenta la decisión que la pantalla existe para pedirle a una persona, y cada rama deja la solicitud en
 * un estado distinto (aprobar sigue el flujo; rechazar la deja NEGADA). El runner por HTTP usa el mismo
 * criterio con `--deny`.
 *
 * ⚠ Y «rechazado» fuera de LOCAL deja basura en una base COMPARTIDA: por eso se exige nombrarlo.
 */
const GATE = arg('gate').trim().toLowerCase();
/** El texto del botón que se aprieta: la pantalla está en español aunque el flag no. */
const GATE_BUTTON: Record<string, string> = { approved: 'aprobado', rejected: 'rechazado' };
if (GATE && !GATE_BUTTON[GATE]) {
    console.log(`\n  ✗ --gate sólo acepta «approved» o «rejected» (vino «${GATE}»)\n`);
    process.exit(2);
}
const INCOME = Number(arg('income', '2500000'));
const SCORE = Number(arg('score', '700'));
/**
 * El plazo a elegir en el plan de pagos. SIN valor por defecto a propósito.
 *
 * ⚠ Antes era `4`, y ninguna entidad de este sistema ofrece 4 —dan `1,3,6,12`, o `1..6`
 * Sistecrédito—, así que el pedido no matcheaba nunca y se caía al respaldo. Y el respaldo era
 * `planes[0]`: como el plan llega ASCENDENTE, eso es **1 cuota**. O sea que todas las corridas
 * cerraban con un solo pago, que es el caso que menos ejercita: sin amortización entre períodos, sin
 * seguro por cuota, sin los factores de ajuste de capital. Cerraban en verde sin probar el plazo.
 *
 * Sin `--installments`, ahora se toma el MÁS LARGO que la entidad ofrezca: es el que más maquinaria mueve.
 */
const INSTALLMENTS = arg('installments') ? Number(arg('installments')) : null;
/** La CUOTA INICIAL que el asesor carga en el listado. Va en 0 por defecto porque es lo que hace
 *  el grueso de las corridas, pero **tiene que poder no serlo**: con `initial_fee > 0` el action de
 *  `available-lenders` toma una rama entera que con 0 no se ejecuta nunca —el cobro por pasarela—,
 *  y ahí vivía el rebote a `/solicitar` que se llevó puesto el merge a `main` del 14/9. Mientras
 *  esto estuvo quemado en 0, este caminador **no podía ver ese bug**, y por eso la validación previa
 *  al merge dio verde en el canal del asesor. El campo sólo se ofrece cuando el comercio tiene
 *  `allieds.initial_fee = 1`. */
const DOWN_PAYMENT = Number(arg('down-payment', '0'));
const MAX_STEPS = 40;
/** ⚠ TOPE DE TIEMPO POR CASO, y no es un lujo: el 2026-09-03 una corrida del motor de navegador contra el
 *  canal de asesor giró **18 minutos sin imprimir una línea**. Cada vuelta del bucle puede esperar
 *  `networkidle` (20 s) más el cambio de URL (25 s) más los reintentos del click, así que 40 vueltas sin
 *  progreso son media hora de silencio — y en paralelo, media hora por caso. Un runner que no puede
 *  terminar es peor que uno que falla. */
const LIMIT_MS = Number(arg('timeout', '480')) * 1000;   // 8 min: un caso entero por navegador y con PDF por plantillas ronda los 4
/** Vueltas seguidas sin que cambie la pantalla antes de darla por trabada. Varias pantallas tienen pasos
 *  internos con la MISMA URL (`personal-info` son dos), así que no alcanza con «la URL no cambió». */
const MAX_WITHOUT_PROGRESS = 4;
/** Las pantallas de ESPERA que el front resuelve solo, sondeando (`kyc-processing` pollea `kyc-status`;
 *  las de `processing`/`validating`/`waiting` esperan a un proceso del backend). No tienen botón, así que
 *  «la URL no cambió» no es falta de avance: es la espera. Se les da el plazo de `E2E_KYC_WAIT_MS`, el mismo
 *  que usa el motor HTTP para la corrida del pipeline. */
const WAIT_SCREEN = /processing|validating|waiting|kyc-processing/;
const WAIT_SCREEN_MS = Number(process.env.E2E_KYC_WAIT_MS ?? 180_000);
/** `http` (default) habla el protocolo del front; `navegador` abre Chromium sin ventana y clickea.
 *  Mismo caso, misma siembra, misma traza, mismo forense: lo único distinto es cómo se opera la pantalla. */
// `browser` y no `navegador`: el valor viejo lo traduce `cli-aliases.ts` antes de llegar acá.
const ENGINE = arg('engine', 'http') === 'browser' ? 'browser' : 'http';
// `--age N`: la edad que devuelve Ágil Data (`datosBasicos.edad`), que es la que evalúa la regla de edad de la entidad
// cuando Ágil Data resuelve la identidad. Sin decir, la del mock (25).
const AGE = arg('age') ? Number(arg('age')) : undefined;
// `--identity-late`: la identidad NO se aprueba antes (como `--manual`), sino en la pantalla de validación de identidad,
// después del formulario adicional, como un cliente real que se saca la foto. Ahí se aprueba a mano y se sigue por la
// acción de `identity-validation-status`, que es la que corre la etapa extendida (`resolvePostValidationStep`).
// Sólo el motor HTTP.
const IDENTITY_LATE = flag('identity-late');

type Case = { ref: string; lender: number | null };
function parseCases(): Case[] {
    const raws = arg('cases') ? arg('cases').split(';').map((s) => s.trim()).filter(Boolean)
        : [`${arg('merchant', 'pullman')}${arg('lender') ? `:${arg('lender')}` : ''}`];
    return raws.map((c) => {
        const [ref, lender] = c.split(':');
        return { ref, lender: lender ? Number(lender) : null };
    });
}

// ─── derivados por caso (mismo criterio que case.ts: nunca dos casos con el mismo usuario) ──────
// La persona de la corrida (cédula y teléfono) sale de la hora de arranque, en décimas de segundo, MÁS el número de
// proceso: dos corridas lanzadas en el mismo instante caían en la misma persona —el backend reconoce al cliente por el
// teléfono— y terminaban compartiendo solicitud (2026-10-13: la de ecommerce y la de auto, las dos en 467293).
const BASE_DOC = 1_090_000_000 + ((Math.floor(Date.now() / 100) + process.pid * 7919) % 9_000_000);
const idNumberOf = (i: number) => String(BASE_DOC + i);
/** El de respaldo, para cuando el comercio NO resuelve y no se le puede preguntar el país.
 *
 * ⚠ ACÁ ESTABA QUEMADA LA FORMA COLOMBIANA (`32` + 8 dígitos), y era el agujero que dejaba abierto el
 * arreglo de más abajo: `merchantPhone` sí preguntaba el país, pero cuando fallaba se caía JUSTO
 * a este literal — o sea que un comercio de otro país que tardara en resolver terminaba con un móvil
 * colombiano y moría en el primer paso, con un error que no habla de teléfonos. Ahora el respaldo sale
 * de la misma tabla, así que lo peor que pasa es que use el país por defecto y no una forma inventada.
 */
const phoneOf = (i: number) => syntheticPhone('COL', i, BASE_DOC);
const merchantDocument = (hash: string, i: number) => branchDocument(hash, i, BASE_DOC);

/**
 * ⚠ EL TELÉFONO Y EL DOCUMENT SALEN DEL COMERCIO, no de acá.
 *
 * Con los colombianos quemados este runner **no podía caminar un comercio de otro país**: contra el
 * peruano el primer paso muere con «Ocurrió un error» (su país pide 9 dígitos y `phoneOf` da 10) y
 * contra el dominicano moriría en el formulario («el tipo de documento no está habilitado en este
 * punto de venta»). Medido el 2026-09-07 contra el comercio de Perú: 1 pantalla y afuera.
 *
 * Las dos lecciones ya estaban aprendidas en `case.ts` y la capacidad ya existía en
 * `pkg/merchants.ts` — lo que faltaba era usarla acá. El largo NO es una regla del código: sale de
 * `countries.cell_phone_length`; el tipo de documento lo publica el backend en el payload del
 * comercio, ya recortado por el catálogo del país.
 */
const merchantPhone = (hash: string, i: number) => branchPhone(hash, Number(`3${String(BASE_DOC).slice(-6)}${String(i % 100).padStart(2, '0')}`));

const merchantDocumentType = (hash: string) => documentType(config.mockUrl, hash);

// `findBranch` y `merchantDocumentType` viven en `pkg/merchants.ts`: estaban duplicadas
// con `case.ts` y ya habían divergido (sólo esta copia sabía de `con-tienda`).
const findBranch = (ref: string) => findBranchIn(ref, FLOW === 'ecommerce' ? 'con-tienda' : 'con-mas-entidades');

// El bypass de OTP fuera de local vive en `pkg/otp-bypass.ts`: lo usan los dos runners y estaba
// duplicado en los dos, con dos versiones del mismo comentario. Ver ahí por qué la suma es atómica y
// por qué la escritura ya no pide el permiso general.

/** La siembra que los dos motores necesitan al llegar al formulario: el buró (el proveedor no contesta
 *  en local/dev), las dos fotos de la cédula (sin ellas la formalización muere al final) y, con
 *  `--manual`, la validación de identidad. Vive acá y no en cada motor para no tener dos siembras. */
async function seed(ur: number, doc: string, log: (s: string) => void, lender?: number, force = false): Promise<void> {
    // ⚠ Con `lender`, `synthFill` deriva el perfil que CUMPLE las reglas de esa entidad
    // (`deriveSynthReq`); sin él usa uno genérico. Y entonces NO se le pasan `income`/`score`: pisarían
    // justo lo que la derivación acaba de calcular.
    // `--centrales`: NO se siembra el buró, para que el backend consulte de verdad las centrales (el lambda dictado) y la
    // corrida mida lo que contestan. Con la siembra, Experian sale de caché (`performRequest early-return (cache hit)`) y
    // el lambda nunca se consulta: así una ruta del lambda que devolvía 404 pasó inadvertida (503353 a 503356).
    // `force`: el cliente que vuelve (`--doc`/`--phone` de una corrida anterior) salta personal-info, así que nadie
    // consulta las centrales para esta solicitud: se siembra aunque la corrida pida centrales reales.
    const injected = REAL_BUREAUS && !force ? { datacredito_forged: 'sin sembrar: consulta las centrales' }
        : lender
        ? await synthFill(ur, { lender, occupation: arg('occupation', 'Empleado'), skipIdentity: true } as any)
        : await synthFill(ur, { income: INCOME, score: SCORE, occupation: arg('occupation', 'Empleado'), skipIdentity: true } as any);
    const u = await one<{ user_id: number }>('SELECT user_id FROM user_requests WHERE id=?', [ur]).catch(() => null);
    // ⚠ Con `permiso: 'siembra'`, como en `pkg/inject.ts`: sin él, fuera de local la guarda de escritura la
    // niega, y como el error se tragaba, la solicitud llegaba al 11 sin fotos y la formalización de
    // Credifamilia moría con «faltan documentos obligatorios» (506013 en qa, 2026-12-16).
    // `siembra` pide además el ámbito del usuario (`withSeedScope`): el patrón solo no distingue un sintético de
    // una persona real.
    if (u?.user_id) await withSeedScope([u.user_id], () => exec('UPDATE users SET front_url=?, back_url=?, updated_at=NOW() WHERE id=?',
        [synthIdImageUrl('frontal', doc), synthIdImageUrl('reverso', doc), u.user_id],
        { permiso: 'siembra', usuario: u.user_id }))
        .catch((e) => log(`⚠ no se escribieron las fotos de la cédula: ${String(e?.message ?? e).split('\n')[0]}`));
    if (flag('manual') && !IDENTITY_LATE && u?.user_id) await manualValidation(u.user_id);
    log(`buró ${REAL_BUREAUS ? 'sin inyectar' : 'inyectado'} para uReq ${ur} (Experian ${injected.datacredito_forged})${flag('manual') ? ' · identidad aprobada a mano' : ''}`);
}

/**
 * `--lambda`: le dicta al mock de centrales un empleo para la cédula del caso, ANTES de que arranque.
 *
 * ⚠ La siembra de arriba NO alcanza para las categorías. `synthFill` escribe la ocupación al CARGAR
 * personal-info, pero al ENVIARLA el backend consulta Agildata y guarda lo que conteste, y con eso
 * evalúa las categorías de cada entidad. Para una cédula que no se dictó el mock contesta una persona
 * sin empleo. Medido el 2026-09-25 en local (Amoblando Pullman, CrediPullman): la categoría Premium se
 * rechazaba sólo por `occupation` y el cliente caía en «Segunda oportunidad», que exige cuota inicial.
 * Esa rama también cierra —`/down-payment` se paga contra el mock de Wompi—, pero es otro caso.
 *
 * En local se le dicta al mock de esta máquina; en otro ambiente, al lambda de la empresa que consulta su backend
 * (`dictateCompanyLambda`; hoy sólo qa tiene uno con dictado, F-149).
 */
/** Lo que el caminador teclea en datos personales: `--name`/`--surname`, o CARLOS / RUIZ. */
const typedName = () => arg('name') || 'CARLOS';
const typedSurname = () => arg('surname') || 'RUIZ';

/**
 * El nombre que se le dicta a Ágil Data: por defecto, el MISMO que se teclea. Antes se dictaba «CARLOS RUIZ MENDOZA»
 * y se tecleaba «CARLOS / RUIZ», y el pipeline de KYC v2 lo daba por otra persona (IDENTITY_MISMATCH). `--agilname`
 * sigue forzando otro nombre, que es como se prueba justamente el desacuerdo.
 */
const dictatedName = () => arg('agilname') || `${typedName()} ${typedSurname()}`;

async function employmentFor(doc: string, log: (s: string) => void): Promise<void> {
    if (!DICTATES) return;
    const occupation = arg('occupation', 'Empleado');
    // Fuera de local, el backend le pregunta al lambda DE LA EMPRESA: se le dicta igual que lo hace el panel —Ágil Data
    // y el reporte de Experian ENTERO—, porque ese lambda no conoce la clave `experian_profile` del mock local.
    if (TARGET !== 'local') {
        const { dictateCompanyLambda } = await import('../pkg/risk-lambda.ts');
        const r = await dictateCompanyLambda(TARGET, doc, { name: dictatedName(), income: INCOME, occupation, months: 13, age: AGE,
            score: SCORE, consulted: 1, creditCards: 1, delinquencies: 0, negatives: 0, maturationSince: '2015-03-26' });
        for (const line of r.lines) log(`centrales de ${TARGET} para ${doc}: ${line}`);
        return;
    }
    const ok = await dictateEmployment(doc, INCOME, occupation, 8, dictatedName(), AGE);   // `--agilname`: el nombre que devuelve Ágil Data
    log(ok
        ? `empleo dictado al mock de centrales para ${doc}: ${occupation} · ${INCOME}`
        : `⚠ el empleo NO quedó dictado para ${doc} (${RISK_LAMBDA}): Agildata va a contestar su default`);
    // Y el buró: sin esto Experian contesta su reporte fijo (score 654, 59 consultas, sin tarjetas).
    // Mismo perfil que siembra `synthFill` —consultas 1— más el score del caso y una tarjeta activa.
    const bureau = { score: SCORE, consultedLast6Months: 1, creditCards: 1 };
    log(await dictateBureauProfile(doc, bureau)
        ? `buró dictado para ${doc}: score ${bureau.score} · ${bureau.consultedLast6Months} consulta · ${bureau.creditCards} tarjeta`
        : `⚠ el buró NO quedó dictado para ${doc} (${RISK_LAMBDA}): Experian va a contestar su reporte fijo`);
}

// ─── la traza contra la BD ───────────────────────────────────────────────────────────────────────
// Es `pkg/trace.ts`, no una copia: la misma clase que usan el visual y el rápido, así que «pasó» tiene
// UNA definición para los tres (la regla de harness/CLAUDE.md). Se pide **una instancia por caso** —
// `createTrace({ salida })`— porque en paralelo el estado compartido entrelazaría las líneas y el uReq.
// La única cosa que este runner sigue leyendo por su cuenta es si un estado SELLA, para decidir el
// desenlace; el mapa viene de `EXPECTED_STATUS`, no de un Set propio.
const sealed = (st: number | null | undefined) => st === EXPECTED_STATUS.success || st === 28;

type Result = {
    caso: string; ur: number | null; tel: string; doc: string;
    pantallas: number; listado: number[]; enListado: boolean | null;
    fin: 'cerro' | 'listo' | 'trabado' | 'malo'; motivo: string; estado: number | null; ms: number;
    vtex?: { orderId: string; transactionId: string; ms: number };   // `--store vtex`: el pedido real que abrió el caso
    lineas: string[];
};

// `E2E_TIMING=1`: cada línea del caso lleva los segundos desde que arrancó, para ver en qué se va el tiempo
// (las líneas se imprimen juntas al final del caso, así que sin esto no se sabe cuándo pasó cada una).
function stampLines(lines: string[], t0: number): void {
    if (process.env.E2E_TIMING !== '1') return;
    const push = lines.push.bind(lines);
    lines.push = (...xs: string[]) => push(...xs.map((l) => `[+${((Date.now() - t0) / 1000).toFixed(1).padStart(5)}s]${l}`));
}

// ─── un caso ─────────────────────────────────────────────────────────────────────────────────────
async function correr(c: Case, i: number): Promise<Result> {
    const t0 = Date.now();
    // Provisorio: el definitivo sale del país del comercio, y para eso hay que resolverlo primero.
    let tel = phoneOf(i);
    let doc = idNumberOf(i);
    const lines: string[] = [];
    stampLines(lines, t0);
    const log = (s: string) => lines.push(`  ▸ ${s}`);
    const r: Result = { caso: c.ref + (c.lender ? `:${c.lender}` : ''), ur: null, tel, doc, pantallas: 0,
        listado: [], enListado: null, fin: 'trabado', motivo: '', estado: null, ms: 0, lineas: lines };
    const walkedPaths: string[] = [];
    // ── LA TERCERA FUENTE, Y SÓLO CUANDO HACE FALTA ──
    // PostHog dice en qué PANTALLA del front se rompió, que es lo que ni la BD ni Loki (que sólo ve
    // legacy-backend) pueden decir. Pero se consulta **sólo si el caso terminó mal**, la misma regla que
    // ya seguía `forensicOnClose` de Loki: si cerró como se pedía, no se pregunta nada.
    //
    // No es tacañería, son tres cosas medidas el 2026-09-02 con el forense puesto en TODAS las corridas:
    //   · CUESTA: la ingesta tarda minutos, y esperarla llevó una corrida de 108 s a 128, y otra a 237.
    //   · NO APORTA en el caso feliz: con la solicitud en estado 11, los 18 eventos son narración del
    //     embudo; el diagnóstico ya lo dio la traza contra la BD.
    //   · LLEGA A MEDIAS justo cuando serviría: al cerrar, la ingesta todavía no trajo el final y sale
    //     marcado PARCIAL. Por eso, cuando el caso falla, esto imprime lo que HAY y deja el comando para
    //     volver a mirarlo completo unos minutos después (`make harness-posthog`).
    // `FORENSE=1` lo fuerza igual, para cuando lo que se está probando es el forense mismo.
    const finish = async (end: Result['fin'], reason: string) => {
        r.fin = end; r.motivo = reason; r.ms = Date.now() - t0;
        await t.drenar();   // que no queden líneas en vuelo después del resumen
        const wentWrong = end === 'malo' || end === 'trabado';
        if (r.ur && walkedPaths.length && (wentWrong || process.env.FORENSE === '1')) {
            await postHogForensic(r.ur, new Date(t0), walkedPaths, (l) => lines.push(l), new Date()).catch(() => {});
        } else if (r.ur && !wentWrong) {
            lines.push(`  ▸ PostHog: no se consulta porque el caso cerró como se pedía · si lo querés: make harness-posthog UREQ=${r.ur} TARGET=${TARGET} WINDOW=1d`);
        }
        return r;
    };

    const br = await findBranch(c.ref);
    if (!br) return finish('trabado', `no encontré la sucursal «${c.ref}»`);

    // ── EL CODEUDOR ──
    // Cuando la política de la entidad lo exige, el front lleva al titular por `cosigner/phone` →
    // `validating` → `approved`. El titular hace SU parte por las pantallas (registrar el celular); lo que
    // en la vida real hace OTRA persona desde SU celular —aceptar la invitación, dar sus datos, quedar
    // elegible y, al final, firmar— se hace por API con el token de invitación (`pkg/cosigner.ts`).
    let cosignerToken: string | null = null;
    const cosignerBackend = cosignerApi(config.mockUrl, 'harness-caminador');
    const cosignerSigns = async (): Promise<string | null> => {
        if (!cosignerToken) return null;
        const f = await coSignerSignature(cosignerToken, cosignerBackend);
        log(`codeudor firma: ${f.ok ? f.motivo : `✗ ${f.motivo}`}`);
        return f.ok ? null : f.motivo;
    };
    // El teléfono y el documento salen del PAÍS del comercio: ver `merchantPhone`.
    tel = await merchantPhone(br.hash, i).catch(() => tel);
    // `--phone`: fija el celular. Con `--doc` y el mismo celular de una corrida anterior, es el MISMO cliente pidiendo
    // otro crédito: así se prueban el crédito activo y el tope de créditos del mes con la entidad.
    if (arg('phone')) tel = arg('phone');
    r.tel = tel;
    // ⚠ El documento también sale del PAÍS, no sólo el teléfono: contra un comercio dominicano un
    // documento de 10 dígitos muere en `request-personal-info` con «la cédula debe tener exactamente 11».
    doc = arg('doc') || await merchantDocument(br.hash, i).catch(() => doc);   // `--doc` fija la cédula del caso (p. ej. una fuera de rango, para ver qué le pasa a la persona)
    r.doc = doc;
    await employmentFor(doc, log);
    // `E2E_DOC_TYPE` (CC, CE…) pisa el del comercio: para probar qué hace una entidad con otro documento.
    const docType = process.env.E2E_DOC_TYPE || await merchantDocumentType(br.hash);

    const s = new FrontSession();
    // ⚠ El canal ASESOR necesita la sesión de Cognito, y este motor NO LA CARGABA: `s` nacía sin
    // cookies, el primer loader de `/merchant/…` mandaba a `/login`, el bucle seguía la redirección al
    // hosted UI y moría con un «/login: HTTP 500» que no decía nada de la causa. Medido el 2026-09-14
    // contra la rama de ecommerce Y contra qa: idéntico en las dos — el motor, no el código bajo prueba.
    // El estado cacheado es el mismo que usa el motor navegador (`cognitoStorageState`); si no hay,
    // se dice igual que allá. Y si aun con cookies el front manda al login, lo dice el bucle de abajo.
    let advisorSession: { ruta: string; fecha: string } | null = null;
    if (FLOW === 'merchant') {
        const routePath = cognitoStorageState();
        if (!routePath) return finish('trabado', `el canal de asesor pide sesión y no hay ninguna cacheada en ${COGNITO_STATE_PATH} — entrá una vez por el panel (canal asesor) y volvé`);
        try {
            s.conCookiesDe(JSON.parse(readFileSync(routePath, 'utf8')));
            advisorSession = { ruta: routePath, fecha: statSync(routePath).mtime.toISOString().slice(0, 16).replace('T', ' ') };
        } catch (e) {
            return finish('trabado', `no pude leer la sesión cacheada en ${routePath}: ${(e as Error).message}`);
        }
        /* ⚠ ¿LA SUCURSAL QUE PEDISTE ES LA QUE VA A USAR EL WIZARD? En el canal de asesor NO la decide
         * el caso: la decide el BACKEND, según a qué sucursal esté asignado el asesor de la sesión. Si
         * difieren, el wizard te redirige allá y **las entidades son otras** — el caso pide la #77 y el
         * listado trae las de otro comercio, lo que se lee como «esa entidad no salió».
         * Medido el 2026-09-15: una corrida pidió `13874eb6` y caminó `f0548728`, porque otra sesión
         * había reasignado al asesor por afuera. No corta la corrida: avisa, porque correr contra la
         * sucursal que el asesor ya tiene es un caso legítimo. Sólo lectura. */
        try {
            const { preflightBranch, mismatchNotice, advisorSubjectFor } = await import('../pkg/preflight-branch.ts');
            const sub = advisorSubjectFor(br.hash);
            if (sub) {
                const d = await preflightBranch(br.hash, TARGET, sub);
                for (const l of mismatchNotice(d)) log(l);
            }
        } catch { /* el chequeo es una ayuda: si falla, la corrida sigue */ }
    }
    // La traza de ESTE caso. Su salida va al buffer del caso, no a consola: en paralelo, N casos
    // escribiendo a la vez dan un log ilegible.
    const t = createTrace({ salida: (l) => lines.push(l), ancho: 74, pieza: pieceOfRoute });

    /** Una pantalla: la carga (su loader) y la contrasta con la BD. Devuelve la respuesta del loader. */
    const screen = async (routePath: string) => {
        const res = await s.cargar(routePath);
        r.pantallas += 1;
        walkedPaths.push(routePath);
        if (r.ur) t.trazarUReq(r.ur);
        const http = res.status === 202 ? `202 → ${res.redirect}` : String(res.status);
        t.paso('', routePath, undefined, `[${http} · ${res.ms}ms]`);
        await t.drenar();          // en serie: la línea sale antes de que el caso siga
        return res;
    };

    /** Sigue un redirect: si apunta a una ruta prohibida, NO la pide y lo dice. */
    const target = (redirect: string | null, since: string): string | null => {
        if (!redirect) return null;
        if (/^https?:\/\//.test(redirect) && !redirect.startsWith(s.base)) {
            log(`↪ el front manda AFUERA: ${redirect.slice(0, 120)} — decide otro (rt=0/1); acá no hay más pantallas`);
            return null;
        }
        if (FrontSession.esProhibida(redirect)) {
            log(`↪ ${since} redirigió a ${redirect} — RUTA PROHIBIDA: su loader CANCELA la solicitud (F-50). No la pido.`);
            return null;
        }
        return redirect;
    };

    // El tercer segmento es la solicitud SALVO en `/<tel>/otp`, donde es el teléfono: se excluye por
    // lo que sigue, no por la forma (los dos son dígitos).
    const urOf = (routePath: string): number | null => {
        const m = routePath.match(new RegExp(`^/${FLOW}/[^/]+/(\\d+)/(?!otp(/|\\?|$))`));
        return m ? Number(m[1]) : null;
    };
    const base = `/${FLOW}/${br.hash}`;
    /** ⚠ EL HANDOFF NO VA EN `base`, Y ESO NO ES UN DETALLE. La continuación de una CreditopX la abre
     *  el CUSTOMER en SU celular, y el backend arma esa url como `/self-service/<hash>/<ureq>/confirmation`
     *  — nunca con el prefijo del asesor. Y `confirmation` **sólo está montada en el árbol `:flow`**:
     *  con FLOW=merchant esto pedía `/merchant/<hash>/<ureq>/confirmation`, que no existe en ese árbol,
     *  y React Router no da 404 por eso: matchea `public-layout` con flow="merchant", que redirige a
     *  "/" → /merchant → /solicitar. El caminador volvía al principio, abría OTRA solicitud y repetía
     *  hasta el tope de pasos, reportando «se pasó de 40 pasos» — que se lee como un fallo del producto
     *  cuando era del runner. Medido el 2026-09-15. */
    const baseHandoff = `/self-service/${br.hash}`;
    let routePath = `${base}/solicitar?amount=${AMOUNT}`;
    let erId: number | null = null;                 // el pedido de la tienda (canal ecommerce)
    let linkSeen = false, prefillSeen = false;
    if (FLOW === 'ecommerce') {
        // LA ENTRADA ES EL CHECKOUT, no /solicitar: la tienda manda al cliente a
        // `/ecommerce/{hash}/checkout?o=…&p=…&t=…&u=…&ps=…&config=…` con el pedido en base64; el loader
        // lo persiste en legacy y redirige a /solicitar con `?erId=`. Ese GET CREA el ecommerce_request,
        // así que se hace UNA vez y se sigue su redirección — el caminador no adivina la URL siguiente.
        const entry = await ecommerceEntry(br, c.ref, tel, doc, docType);
        if ('error' in entry) return finish('trabado', entry.error);
        routePath = entry.path;
        if (entry.vtex) { r.vtex = entry.vtex; log(entry.vtex.line); }
    }
    let bureauInjected = false;
    let phoneChanged = false;   // `E2E_CHANGE_PHONE`: corregir el celular en la firma, una vez
    let chosenLender: any = null;
    let reseeded = false;
    let kycAnswered = '';   // el último pedido del pipeline de KYC que ya se atendió: al volver, ese mismo no cuenta

    for (let step = 0; step < MAX_STEPS && routePath; step++) {
        { const u = urOf(routePath); if (u) r.ur = u; }
        // Canal ecommerce: apenas existe la solicitud se mira si quedó ATADA al pedido. Es la promesa
        // del canal, y falló en silencio hasta el 2026-09-14 (el OTP v1 salía sin `ecommerce_request_id`):
        // sin el vínculo el comercio no recibe el veredicto y personal-info no prellena ni bloquea nada.
        if (FLOW === 'ecommerce' && r.ur && !linkSeen) {
            linkSeen = true;
            const v = await one<{ er: number }>('SELECT ecommerce_request_id AS er FROM user_requests_by_ecommerce_request WHERE user_request_id = ? ORDER BY id DESC LIMIT 1', [r.ur]).catch(() => null);
            if (v) log(`vínculo comercio ↔ crédito: uReq ${r.ur} atada al pedido ${v.er}${erId !== null && v.er !== erId ? ` ⚠ (el checkout había creado el ${erId})` : ''} ✓`);
            else return finish('malo', `la solicitud ${r.ur} nació SIN atarse al pedido${erId !== null ? ` ${erId}` : ''}: el OTP salió sin el id del pedido — el comercio no recibiría el veredicto y personal-info no prellena ni bloquea nada`);
        }
        const res = await screen(routePath);

        // El loader mismo redirigió (gate, estado terminal, login…): se sigue y punto.
        if (res.status === 202 && res.redirect) {
            // …salvo al LOGIN: seguirlo lleva al hosted UI de Cognito y a un 500 sin causa. Acá la causa
            // es una sola —las cookies cacheadas no le sirven a este front— y se dice con el archivo y
            // su fecha, que es lo que hace falta para arreglarlo (entrar una vez por el panel).
            if (/^\/login(\?|$)/.test(res.redirect)) {
                return finish('trabado', advisorSession
                    ? `el front mandó al LOGIN con las cookies cacheadas en ${advisorSession.ruta} (archivo del ${advisorSession.fecha}): esa sesión no le sirve a ${s.base} (vencida, o de otro origen) — entrá una vez por el panel (canal asesor) y volvé`
                    : `el loader de ${routePath.split('?')[0].split('/').slice(3).join('/')} mandó al LOGIN: esta ruta pide sesión de asesor (probá --flow merchant)`);
            }
            const d = target(res.redirect, routePath);
            if (!d) return finish(/prohibida/i.test(lines.at(-1) ?? '') ? 'malo' : 'trabado', `el loader de ${routePath.split('?')[0].split('/').slice(3).join('/')} redirigió a ${res.redirect}`);
            if (FLOW === 'ecommerce' && erId === null) {
                const m = /[?&]erId=(\d+)/.exec(d);
                if (m) { erId = Number(m[1]); log(`entrada ecommerce: el checkout aceptó el pedido → ecommerce_request ${erId} (viaja en la URL, sin cookie)`); }
            }
            routePath = d; continue;
        }
        if (res.status === 0) return finish('trabado', `${routePath}: ${res.crudo?.slice(0, 120) ?? 'sin respuesta'}`);
        if (res.status >= 400 || (res.status !== 200 && !res.datos)) {
            return finish('trabado', `${routePath.split('?')[0]}: HTTP ${res.status}${res.crudo ? ` · ${res.crudo.replace(/\s+/g, ' ').slice(0, 140)}` : ''}`);
        }

        const path = routePath.split('?')[0];
        const seg = path.split('/');
        const sheet = seg.at(-1) ?? '';
        const q = new URL(routePath, 'http://x').searchParams;
        const amount = q.get('amount') ?? String(AMOUNT);
        let form: Form | null = null;
        let jumpTo: string | null = null;
        let postTo: string | null = null;
        // Las pantallas de formulario dinámico postean JSON (`{ answers }`), no un formulario: con esto, el POST va así.
        let jsonBody: unknown = null;   // a dónde va el POST si no es la misma ruta (el action de una ruta ÍNDICE)

        // ── cada pantalla: qué manda el navegador al apretar el botón ──
        if (sheet === 'solicitar') {
            form = { phoneNumber: tel, amount, ...(res.datos?.showQuotaConfirmation ? { confirmQuota: 'no' } : {}) };
        } else if (sheet === 'otp' && seg.at(-2) === tel) {
            form = { otp: tel.slice(-4), amount, original_amount: amount };
        } else if (sheet === 'validando' && seg.includes('auto')) {
            // Auto-onboarding: los datos personales salen del pedido y `validando` corre la cascada de centrales al
            // enviarse, sin formulario (como `dev/auto-onboarding.ts`). La siembra va ANTES, igual que en personal-info.
            // ⚠ `urOf` sólo reconoce `/{FLOW}/…`: la ruta del auto es `/auto/{hash}/{ur}/validando`.
            const ur = Number(seg.at(-2));
            if (!bureauInjected) { await seed(ur, doc, log); bureauInjected = true; }
            form = {};
        } else if (sheet === 'personal-info' || sheet === 'employment-info') {
            const ur = urOf(routePath)!;
            if (!bureauInjected) { await seed(ur, doc, log); bureauInjected = true; }
            // Canal ecommerce: lo que el comercio entregó tiene que llegar PRELLENADO, y eso lo decide el
            // LOADER (`resolvePrefillDelComercio` → `prefill`): se lee de él, no se supone.
            //
            // ⚠ La señal es `prefill`, NO `lockedFields`. Hasta el 2026-09-24 el documento llegaba
            // bloqueado y este chequeo contaba los bloqueados; desde frontend-monorepo#1072 todo llega
            // editable (`lockedFields` vacío a propósito), y contar bloqueados daba «sin prefill» con los
            // cinco campos prellenados. Los bloqueados se informan, no se exigen.
            if (FLOW === 'ecommerce' && sheet === 'personal-info' && !prefillSeen) {
                prefillSeen = true;
                const pf: unknown = res.datos?.prefill;
                const prefilled = pf && typeof pf === 'object' ? Object.keys(pf as object) : [];
                const lf: unknown = res.datos?.lockedFields;
                const locked = Array.isArray(lf) ? (lf as string[]) : [];
                if (prefilled.length > 0) log(`personal-info: ${prefilled.length} campo(s) del comercio prellenados (${prefilled.join(', ')}) · bloqueados: ${locked.length ? locked.join(', ') : 'ninguno'}`);
                else return finish('malo', 'personal-info llegó SIN prefill del comercio: el loader no encontró el pedido de esta solicitud');
            }
            form = sheet === 'personal-info'
                ? { intent: 'save-personal-info', documentType: docType, documentNumber: doc, name: typedName(), surname: typedSurname(),   // `--name`/`--surname`: lo que escribe el asesor
                    email: `qa${doc}@gmail.com`, address: 'Calle 1 # 2-3', stratum: '3',
                    ...issueOf(arg('expedition') || '2019-05-10'), ...birthOf(arg('birth') || '2001-05-10') }   // `--birth AAAA-MM-DD`: la fecha de nacimiento (la edad)   // `--expedition AAAA-MM-DD`: la fecha que escribe el asesor
                : { employmentStatus: arg('occupation', 'Empleado'), monthlyIncome: String(INCOME) };   // `--occupation`: la misma que se le dicta a las centrales
        } else if (sheet === 'lenders') {
            const lo = res.datos?.loanOptionsPromise;
            const options: any[] = Array.isArray(lo?.loan_options) ? lo.loan_options : [];
            if (lo?.__rechazada || lo?.__pendiente !== undefined) {
                return finish('trabado', `el listado no llegó: ${lo.__rechazada ? `la promesa fue rechazada (${String(lo.__rechazada?.message ?? lo.__rechazada).slice(0, 100)})` : 'la promesa quedó pendiente (¿streamTimeout?)'}`);
            }
            r.listado = options.map((l) => Number(l.id));
            log(`listado: [${r.listado.join(', ')}]${lo?.requestedAmount ? ` · monto ${lo.requestedAmount}` : ''}`);
            // ⚠ Sin `CLOSE` y SIN entidad pedida, llegar al listado es el desenlace. Pero si el caso pide una entidad
            // (`#hash:77`), «listó» sin mirar si esa entidad está era un VERDE FALSO (2026-11-03: CrediPullman no salía en
            // ese comercio y el caso daba ✓): pasa por la misma comprobación —y el mismo reintento— que con `CLOSE`.
            if (!flag('close') && c.lender == null) return finish('listo', `listó ${options.length} entidad(es)`);
            const order = c.lender ?? Number(options.find((l) => Number(l.response_type) === 2)?.id);
            chosenLender = options.find((l) => Number(l.id) === order);
            r.enListado = !!chosenLender;
            if (!chosenLender && order && !reseeded) {
                // ⚠ LA SEED DE ARRIBA LA PISA EL FORMULARIO, y por eso la entidad pedida puede no
                // estar. `sembrar()` corre ANTES de enviar `personal-info`, y el `action` de esa
                // pantalla escribe los campos del cliente encima: medido el 2026-09-16, la solicitud
                // quedaba con ocupación «Desempleado» e ingreso 0, y con eso una rt=2 se cae por regla
                // DURA — tan afuera que el backend ni siquiera evalúa el cupo.
                //
                // Se resiembra ACÁ y no antes porque el listado ya se consumió en este fetch: con el
                // perfil derivado para la entidad, se vuelve a pedir la misma pantalla. Una sola vez:
                // si tampoco aparece, la exclusión es del comercio y hay que reportarla como tal.
                reseeded = true;
                log(`la entidad ${order} no salió: el formulario pisó la siembra — resembrando para ella y pidiendo el listado de nuevo`);
                await seed(urOf(routePath)!, doc, log, order);
                continue;
            }
            if (!chosenLender) return finish('trabado', `la entidad ${order || '(ninguna rt=2)'} no salió en el listado${reseeded ? ' (ni después de resembrar para ella: la exclusión es del comercio)' : ''}`);
            // El recorrido que le toca a la entidad elegida, en el vocabulario del catálogo (journeys.json).
            for (const l of await routeSummary(Number(chosenLender.id), br.hash, FLOW)) log(l);
            if (!flag('close')) return finish('listo', `listó ${options.length} entidad(es), con la pedida (${order})`);
            // La PREAPROBACIÓN que el front hace en el navegador por cada entidad que no es tipo 0: sin ella el
            // `transaction_data` va vacío y una tipo 1 que lo necesita (Crédito 365 y su `resumeUrl`) no se puede
            // elegir. Se consulta sólo la elegida, que es la que viaja en el formulario.
            /* LA COMPUERTA: con `can_check_preapproval === false` el front pinta «No disponible para tu perfil», no
             * consulta y no deja elegir (`policy_blocked`). El motor HTTP posteaba igual y cerraba: un verde falso, medido
             * el 2026-12-15 con Credifamilia —HTTP en 11, el navegador trabado en el listado—. La compuerta la abre
             * `RiskCentralValidationService` sólo si el perfil NO salió «muy baja» ni «0%» y el buró pasa la regla de
             * datacrédito de la sucursal: ese día el cliente sintético salía «muy baja». */
            if (chosenLender.can_check_preapproval === false) {
                return finish('malo', `${chosenLender.name}: la tarjeta viene bloqueada (can_check_preapproval=false: no pasó la compuerta de preaprobación); el front no deja elegirla · probabilidad «${chosenLender.probability ?? '?'}» (con «muy baja» o «0%» la compuerta ni se evalúa)${chosenLender.preapproval_gate_reason ? ` · ${chosenLender.preapproval_gate_reason}` : ''}`);
            }
            const preUrl = preapprovalsUrl(TARGET);
            if (Number(chosenLender.response_type) !== 0 && preUrl && chosenLender.transaction_data == null) {
                const who = await one<{ user_id: number; allied_id: number; slug: string | null }>(
                    `SELECT ur.user_id, b.allied_id, l.slug FROM user_requests ur, allied_branches b, lenders l
                      WHERE ur.id=? AND b.hash=? AND l.id=?`, [r.ur, br.hash, chosenLender.id]).catch(() => null);
                if (who) {
                    const pa = await preapprove(preUrl, {
                        lender: { id: chosenLender.id, response_type: chosenLender.response_type, slug: chosenLender.slug ?? who.slug },
                        applicantId: who.user_id, merchantId: who.allied_id, userRequestId: r.ur!, branchHash: br.hash, amount: Number(amount),
                    });
                    log(`preaprobación de ${chosenLender.name}: ${pa.status}${pa.ok ? '' : ` (${pa.detail})`}`);
                    if (pa.ok) chosenLender.transaction_data = pa.transactionData;
                }
            }
            // El mismo payload que arma `useLenderSelection.ts`. `amount` va igual al pedido: el
            // cálculo de garantía que hace el cliente (financedAmountWithGuarantee) no se replica acá.
            form = {
                lender_id: chosenLender.id, lender_name: chosenLender.name,
                fee_number: chosenLender.fee_number ?? INSTALLMENTS ?? 0, original_amount: amount, amount,
                initial_fee: DOWN_PAYMENT, productId: q.get('productId') ?? '',
                rate: chosenLender.credit_lines?.rate ?? 0, response_type: chosenLender.response_type,
                is_recommended: chosenLender.isRecommended ? 'true' : 'false',
                transaction_data: JSON.stringify(chosenLender.transaction_data ?? null),   // el navegador manda «null» literal, y el action lo parsea
                path_id: chosenLender.path_id ?? '', product: chosenLender.product ?? 'credit',
            };
        } else if (sheet === 'confirmation' || sheet === 'sign-documents') {
            form = {};
        } else if (sheet === 'down-payment') {
            // ⚠ ESTA PANTALLA NO TIENE ACTION: corre entera en el navegador (clientLoader + el widget de
            // Wompi), así que no hay botón que postear. Se hace lo que hace el cliente —intento de pago,
            // el comprador paga, se consulta el estado— contra el mock de Wompi, y después se sigue a donde
            // lleva el «Continuar» de la pantalla de resultado: la fecha de pago, que ahora sí avanza.
            // `--payment DECLINED` prueba el rechazo; `--down-payment` paga más que el mínimo.
            // `--payment SKIP` NO paga: salta a la pantalla siguiente como quien escribe la URL. Es la prueba de la
            // compuerta de la firma (`ValidateInitialFeePaid`), que fuera de la tienda deja pasar sin pago aprobado.
            if (arg('payment', 'APPROVED') === 'SKIP') {
                log('down-payment: SIN PAGAR (--payment SKIP) → se salta a la fecha de pago, como quien escribe la URL');
                routePath = `${path.replace(/\/down-payment$/, '')}/first-payment-date`;
                continue;
            }
            const paid = await payDownPayment({
                feBase: config.feBaseUrl, loanRequestId: r.ur!,
                amountPesos: DOWN_PAYMENT || undefined, status: arg('payment', 'APPROVED'), log,
                // Fuera de local la pasarela es Wompi sandbox: se inserta el pago de ESTA solicitud (su celular).
                ...(TARGET !== 'local' ? { insertForPhone: String(r.tel ?? '') } : {}),
            });
            if (!paid.ok) return finish('trabado', `down-payment: ${paid.reason}`);
            routePath = `${path.replace(/\/down-payment$/, '')}/first-payment-date`;
            continue;
        } else if (sheet === 'first-payment-date') {
            const dates: any[] = res.datos?.response?.payload?.nextPaymentDates ?? [];
            if (!dates.length) return finish('trabado', `first-payment-date sin fechas: ${JSON.stringify(res.datos?.response).slice(0, 160)}`);
            form = { firstPaymentDate: dates[0].date };
        } else if (sheet === 'payment-schedule') {
            const planes: any[] = res.datos?.response?.payload?.paymentSchedule ?? [];
            if (!planes.length) return finish('trabado', `payment-schedule sin planes: ${JSON.stringify(res.datos?.response).slice(0, 160)}`);
            const offered = planes.map((p) => Number(p.fee_number));
            // El más largo, no el primero: `planes[0]` es el mínimo y un crédito de un pago no
            // ejercita casi nada. Ver la nota de `INSTALLMENTS`.
            const longest = planes.reduce((a, b) => (Number(b.fee_number) > Number(a.fee_number) ? b : a));
            const order = INSTALLMENTS !== null ? planes.find((p) => Number(p.fee_number) === INSTALLMENTS) : undefined;
            const chosen = order ?? longest;

            if (INSTALLMENTS !== null && !order) {
                log(`⚠ el plazo pedido (${INSTALLMENTS}) NO está entre los ofrecidos [${offered.join(', ')}]: se cierra con ${chosen.fee_number}`);
            } else if (INSTALLMENTS === null) {
                log(`plazo: ${chosen.fee_number} cuota(s) — el más largo de [${offered.join(', ')}]`);
            }
            form = { paymentSchedule: chosen.fee_number };
        } else if (sheet === 'otp-validation') {
            // `E2E_CHANGE_PHONE=<celular>[,<celular>…]`: antes de validar, el cliente corrige su celular («¿No te llegó el código?»,
            // sólo auto-onboarding con pedido firmado). El código llega al número nuevo; en local el bypass de OTP tiene
            // comodín, así que son sus últimos 6 dígitos.
            let code = tel.slice(-6);
            // Varios separados por coma: el cliente lo reescribe (se equivocó otra vez) y vale el último.
            const corrections = (process.env.E2E_CHANGE_PHONE || '').split(',').map((x) => x.trim()).filter(Boolean);
            if (corrections.length && !phoneChanged) {
                phoneChanged = true;
                for (const corrected of corrections) {
                    const ch = await s.enviar(routePath, { _action: 'change-phone', cell_phone: corrected });
                    // Lo que devuelve un `action` viene en el cuerpo (single fetch: `{data}` o pelado), no en `datos`.
                    const d = (ch.cuerpo?.data ?? ch.cuerpo) as { success?: boolean; message?: string } | undefined;
                    log(`celular corregido en la firma → ${corrected}: ${d?.success ? 'aceptado' : 'rechazado'} · ${d?.message ?? `HTTP ${ch.status}`}`);
                    if (!d?.success) return finish('trabado', `no se pudo corregir el celular: ${d?.message ?? `HTTP ${ch.status}`}`);
                    code = corrected.slice(-6);
                }
            }
            form = { _action: 'verify', otp: code };
        } else if (sheet === 'loan-approved') {
            // Si hay codeudor y el crédito todavía no cerró, la firma del titular lo dejó esperando la
            // suya: el front puede haber mostrado esta pantalla igual. Firma ahora y se mira la BD.
            if (cosignerToken && r.ur) {
                const now = await one<{ st: number }>('SELECT user_request_status_id st FROM user_requests WHERE id=?', [r.ur]).catch(() => null);
                if (now?.st !== 11) {
                    const bad = await cosignerSigns();
                    if (bad) return finish('trabado', `la firma del codeudor: ${bad}`);
                }
            }
            // El veredicto lo da `pkg/trace.ts`, el mismo que usan el visual y el rápido: incluye el
            // patrón F-50 (pantalla de éxito con la BD sin sellar) que la traza ya venía marcando.
            const v = r.ur ? await t.veredicto(r.ur, 'success') : null;
            r.estado = v?.st ?? null;
            const wrongLender = v?.ok && r.ur ? await otherLenderClosed(r.ur, c.lender) : null;
            if (wrongLender) return finish('malo', `loan-approved con la BD en ${v!.st}, pero con OTRA entidad: ${wrongLender}`);
            return finish(v?.ok ? 'cerro' : 'malo',
                v?.ok ? `loan-approved con la BD en ${v.st}` : `loan-approved pero la BD dice ${v?.st ?? '—'} (F-50)`);
        } else if (seg.at(-2) === 'cosigner' && sheet === 'phone') {
            // El titular registra a su codeudor: lo hace él, en su pantalla.
            form = { intent: 'register', cellPhone: coSignerPhone(tel) };
        } else if (seg.at(-2) === 'cosigner' && sheet === 'validating') {
            // La pantalla sólo espera (el navegador la pollea). Mientras tanto, el codeudor hace lo suyo
            // desde su celular; cuando queda elegible y en etapa de firma, el titular pasa a `approved`.
            const j = await joinAsCosigner(r.ur!, br.hash, tel, Number(amount), cosignerBackend, { manual: flag('manual') });
            if (!j.ok) return finish('trabado', `el codeudor no llegó a la etapa de firma: ${j.motivo}`);
            cosignerToken = j.token ?? null;
            log(`codeudor (${j.tel}): ${j.motivo}`);
            routePath = `${path.replace(/\/validating$/, '')}/approved`;
            continue;
        } else if (seg.at(-2) === 'cosigner' && sheet === 'approved') {
            // «Continuar» de esa pantalla es un navigate del cliente, sin action: se va a donde lleva.
            routePath = `${path.replace(/\/cosigner\/approved$/, '')}/first-payment-date`;
            continue;
        } else if (seg.at(-2) === 'cosigner' && sheet === 'waiting-signature') {
            // El titular ya firmó y falta la firma del codeudor, que es OTRA persona: firma ahora.
            const bad = await cosignerSigns();
            if (bad) return finish('trabado', `la firma del codeudor: ${bad}`);
            routePath = `${path.replace(/\/cosigner\/waiting-signature$/, '')}/loan-approved`;
            continue;
        } else if (sheet === 'abaco') {
            // Ábaco (ingresos de plataformas gig, Motai): la pantalla ofrece «Ir a Abaco» (plataformas + OTP) o
            // «Continuar sin validar», cuyo action registra el salto y le pregunta al backend a dónde sigue
            // (`routes/abaco/index.tsx`). El caminador salta, salvo que la solicitud no pueda (`canSkip`, que
            // viene en los datos del layout): ahí lo dice en vez de adivinar.
            const layout = Object.entries<any>(res.cuerpo ?? {}).find(([id]) => /abaco/.test(id) && /layout/.test(id))?.[1];
            const ld = layout?.data ?? layout;
            if (ld?.canSkip === false) {
                return finish('trabado', 'ábaco: esta solicitud NO puede saltar la validación de ingresos (canSkip=false) y el caminador todavía no recorre plataformas y OTP');
            }
            log(`ábaco: «Continuar sin validar» (${Array.isArray(ld?.platforms) ? ld.platforms.length : '?'} plataforma(s) ofrecidas) — el salto lo registra el backend y él dice a dónde sigue`);
            form = {};
            // `abaco` es la ruta ÍNDICE de `abaco-layout`: sin `?index` el POST le llega al layout, que no tiene
            // action, y React Router contesta 405. El navegador lo agrega solo; acá hay que pedirlo.
            postTo = `${routePath}${routePath.includes('?') ? '&' : '?'}index`;
        } else if (sheet === 'kyc-processing') {
            // EL PIPELINE DE KYC v2 (comercios con `resolveKycFlow` = pipeline). La pantalla no tiene botón: al
            // llegar postea su action (arranca la corrida, o la despierta con `intent=resume` si vuelve de un
            // formulario), pollea `kyc-status` y navega según la respuesta (`kyc-processing.tsx`):
            // PENDING_USER_DATA → el formulario que pide · COMPLETED → el destino del onboarding · el resto, fin.
            const d = res.datos ?? {};
            if (!d.statusUrl) return finish('trabado', `kyc-processing sin statusUrl: ${JSON.stringify(d).slice(0, 160)}`);
            const deadline = Date.now() + WAIT_SCREEN_MS;
            type Start = { started?: boolean; runId?: string; rateLimited?: boolean; notWaiting?: boolean; rateLimit?: { retryAfter?: number } | null };
            let sb: Start = {};
            for (;;) {
                const started = await s.enviar(routePath, d.resumeRequested ? { intent: 'resume' } : {});
                sb = (started.cuerpo?.data ?? started.cuerpo ?? {}) as Start;
                // Un 429 de perfilamiento NO es una falla: limita las corridas por solicitud (cada una puede comprar
                // centrales) y trae cuándo se puede volver a intentar. La pantalla muestra la cuenta regresiva y
                // reintenta; acá se espera lo mismo, si cabe en la espera del caso.
                const wait = (sb.rateLimit?.retryAfter ?? 0) * 1000 + 1_000;
                if (!sb.rateLimited || !sb.rateLimit?.retryAfter || Date.now() + wait > deadline) break;
                log(`kyc: límite de corridas por solicitud — la pantalla espera ${sb.rateLimit.retryAfter} s y reintenta; igual acá`);
                await new Promise((ok) => setTimeout(ok, wait));
            }
            if (!sb.started && !sb.notWaiting) {
                return finish('trabado', `kyc-processing: el pipeline no ${d.resumeRequested ? 'despertó' : 'arrancó'}${sb.rateLimited ? ' (límite de corridas por solicitud)' : ''} — en local hace falta \`make harness-pipeline\` (Temporal + perfilamiento + kyc-gateway)`);
            }
            log(`kyc: ${d.resumeRequested ? 'corrida despertada' : `corrida ${sb.runId || '(sin id)'} arrancada`} · consultando ${d.statusUrl}`);
            const watched = d.resumeRequested ? '' : (sb.runId ?? '');
            let next: string | null = null;
            while (!next && Date.now() < deadline) {
                const st = await s.recurso(`${d.statusUrl}${watched ? `?run_id=${encodeURIComponent(watched)}` : ''}`);
                const b = st?.json ?? {};
                const status = String(b.status ?? 'RUNNING');
                const ask = `${b.pendingForm ?? ''}|${b.pendingReason ?? ''}|${b.pendingAttempt ?? 0}`;
                if (status === 'PENDING_USER_DATA' && ask !== kycAnswered) {
                    // ⚠ La pausa de IDENTIDAD (la central contestó por otra persona) deja la corrida VIVA esperando
                    // la corrección: el formulario va con `resume=1`, que al guardar vuelve con `intent=resume` y la
                    // despierta (`pendingFormTarget` en `kyc-pending-routing.ts`). Sin la bandera el caminador
                    // arrancaba OTRA corrida, perfilamiento le devolvía la suspendida y se quedaba sondeándola hasta
                    // vencer el plazo (uReq 504388, qa, 2026-11-03).
                    const personal = b.pendingReason === 'identity_mismatch' && d.personalInfoUrl
                        ? (() => { const [p, q = ''] = String(d.personalInfoUrl).split('?'); const sp = new URLSearchParams(q); sp.set('resume', '1'); return `${p}?${sp}`; })()
                        : d.personalInfoUrl;
                    const url = b.pendingForm === 'employment' ? d.employmentInfoUrl
                        : (b.pendingForm === 'personal' || !b.pendingForm) ? personal : null;
                    if (url) {
                        kycAnswered = ask;
                        log(`kyc: pide el formulario ${b.pendingForm || 'personal'}${b.pendingReason ? ` (${b.pendingReason})` : ''}`);
                        next = url;
                        break;
                    }
                } else if (status === 'COMPLETED') {
                    log('kyc: corrida COMPLETA → destino del onboarding');
                    next = d.destinationUrl;
                    break;
                } else if (['IDENTITY_MISMATCH', 'EXPIRED', 'FAILED', 'CANCELED', 'TERMINATED'].includes(status)) {
                    return finish(status === 'IDENTITY_MISMATCH' ? 'malo' : 'trabado', `kyc: la corrida terminó en ${status}`);
                }
                await new Promise((ok) => setTimeout(ok, 2_000));
            }
            if (!next) return finish('trabado', `kyc: la corrida no contestó en ${Math.round(WAIT_SCREEN_MS / 1000)} s`);
            routePath = next;
            continue;
        } else if ((seg.at(-2) === 'additional-info' || seg.at(-2) === 'dynamic-form') && /^\d+$/.test(sheet)) {
            // EL FORMULARIO ADICIONAL (form-service), en sus dos ubicaciones: `additional-info/<n>` antes de firmar (el 6
            // de Credifamilia) y `dynamic-form/<n>` después de elegir la entidad (el 7 de Motai). Las dos rutas reciben lo
            // mismo, `{ answers }`. Se contesta lo mínimo con el esquema que trae el loader (`pkg/dynamic-form-answers.ts`).
            const answers = answersFromSchema(res.datos, { occupation: arg('occupation', 'Empleado') });
            if (!Object.keys(answers).length) return finish('trabado', `${seg.at(-2)}/${sheet}: el loader no trajo el esquema del formulario`);
            log(`formulario adicional ${sheet}: ${Object.keys(answers).length} respuestas`);
            jsonBody = { answers };
        } else if (/^identity-validation/.test(sheet) && IDENTITY_LATE) {
            // La foto, aprobada a mano, y la acción que usa el front al terminar la validación: corre la etapa extendida
            // y dice adónde sigue (fecha de pago, codeudor o «solicitud cancelada»).
            const owner = await one<{ user_id: number }>('SELECT user_id FROM user_requests WHERE id=?', [r.ur]).catch(() => null);
            if (!owner?.user_id) return finish('trabado', `${sheet}: no encontré al titular de la solicitud`);
            await manualValidation(owner.user_id);
            const statusPath = `${path.replace(/\/identity-validation[^/]*$/, '')}/identity-validation-status?provider=aws`;
            const done = await s.enviar(statusPath, {});
            const body = (done.cuerpo?.data ?? done.cuerpo) as { redirectTo?: string; failed?: boolean } | undefined;
            log(`identidad aprobada a mano DESPUÉS del formulario (--identity-late) → ${body?.redirectTo ?? (body?.failed ? 'la etapa extendida falló' : `HTTP ${done.status}`)}`);
            if (!body?.redirectTo) return finish('trabado', `identity-validation-status: sin destino (${JSON.stringify(body ?? {}).slice(0, 120)})`);
            routePath = body.redirectTo;
            continue;
        } else if (/^identity-validation/.test(sheet)) {
            return finish('trabado', `pide validar identidad (${sheet})${flag('manual') ? ' A PESAR de la validación manual — eso es un hallazgo' : ' — corré con --manual para saltarla como lo haría el admin'}`);
        } else {
            return finish('trabado', `pantalla sin manejador: ${path.replace(base, '')} — el caminador no sabe qué botón apretar acá`);
        }

        // ── el POST (el botón) ──
        const acc = jsonBody != null ? await s.enviarJson(postTo ?? routePath, jsonBody) : await s.enviar(postTo ?? routePath, form!);
        if (acc.status === 0) {
            // ⚠ UN TIMEOUT NO ES UNA CAÍDA: el backend sigue y suele terminar (F-180). Antes de decir
            // «no cerró» se vuelve a mirar la BD: si ya está sellada, cerró y lo que falló fue la espera.
            const sn = r.ur ? await one<{ st: number }>('SELECT user_request_status_id st FROM user_requests WHERE id=?', [r.ur]).catch(() => null) : null;
            if (sealed(sn?.st)) { r.estado = sn!.st; return finish('cerro', `la espera de ${sheet} expiró pero la BD ya dice ${sn!.st} (tardó, no falló)`); }
            return finish('trabado', `${sheet}: ${acc.crudo?.slice(0, 120) ?? 'sin respuesta'}${sn ? ` · BD en ${sn.st}` : ''}`);
        }
        if (acc.redirect) {
            if (sheet === 'lenders' && chosenLender && [2, 3, 4].includes(Number(chosenLender.response_type))
                && /\/continue(\?|$)/.test(acc.redirect)) {
                // El backend armó el link de confirmación y se lo mandó al cliente: se abre ESA pantalla.
                //
                // ⚠ EL ATAJO SÓLO VALE SI EL FRONT MANDÓ A `/continue`, y la condición es nueva: antes se
                // tomaba mirando SÓLO el response_type, sin importar a dónde hubiera redirigido el front.
                // Eso TAPABA defectos. Medido el 2026-09-15: con `initial_fee > 0` el action mandaba a
                // `/initial-fee-payment` —que rebota al principio del wizard— y el caminador saltaba por
                // encima y cerraba en estado 11 igual, así que la corrida daba verde con el flujo roto.
                // Si el front manda a otro lado, se SIGUE esa redirección: es lo que haría el navegador.
                log(`${CUSTOMER_SEGMENT} CreditopX (${chosenLender.name}) → ${baseHandoff}/${r.ur}/confirmation  [el front respondió 202 → ${acc.redirect}]`);
                if (SINGLE_DEVICE && /\/continue(\?|$)/.test(String(acc.redirect))) {
                    log(`⚠ pero el front lo dejó en \`/continue\`, la pantalla de ENTREGA, y en este canal no hay`);
                    log(`  segundo dispositivo ni nada que entregar: el link que manda apunta a esta misma app (F-219).`);
                }
                jumpTo = `${baseHandoff}/${r.ur}/confirmation`;
            } else if (sheet === 'lenders' && chosenLender && [0, 1].includes(Number(chosenLender.response_type))
                       && typeof acc.cuerpo?.data?.url === 'string') {
                // Una tipo 0 o 1 se elige y el front abre la página de la ENTIDAD (`tryPopup` + `url`): desde ahí
                // decide ella, y en la plataforma la solicitud queda en 3 «Seleccionó entidad». Es su desenlace.
                const st = await one<{ s: number }>('SELECT user_request_status_id s FROM user_requests WHERE id=?', [r.ur]).catch(() => null);
                return finish('listo', `${chosenLender.name} (rt=${chosenLender.response_type}) ${acc.cuerpo.data.url ? `entregó al cliente a la entidad: ${String(acc.cuerpo.data.url).slice(0, 100)}` : 'confirmó con la entidad, que sigue con el cliente por su canal (sin redirección)'} · la BD en ${st?.s ?? '?'}`);
            } else {
                if (sheet === 'lenders' && chosenLender && [2, 3, 4].includes(Number(chosenLender.response_type))) {
                    log(`⚠ ${chosenLender.name} (rt=${chosenLender.response_type}) NO mandó al handoff: el front redirigió a ${acc.redirect}. Se sigue esa redirección, que es lo que hace el navegador.`);
                }
                jumpTo = target(acc.redirect, sheet);
                if (!jumpTo) return finish(FrontSession.esProhibida(acc.redirect) ? 'malo' : 'trabado', `${sheet} → ${acc.redirect}`);
            }
        } else {
            const err = acc.cuerpo?.error ?? acc.datos?.error ?? acc.cuerpo?.data?.error;
            if (err) {
                /* ⚠ CUANDO EL `error` NO ES UN MENSAJE, MOSTRAR EL CUERPO. Medido el 2026-09-15: una
                 * pantalla devolvió `error: true` y el reporte decía literalmente «`confirmation`
                 * respondió error: true» — cero información, y para saber qué pasó había que repetir la
                 * corrida a mano contra el endpoint. `error` booleano es una forma legítima del
                 * envelope (dice «hubo error», el detalle va en otra clave), así que el runner tiene
                 * que ir a buscarlo en vez de imprimir el booleano. */
                /* Y se buscan las DOS formas del envelope: `message` y `errorMessage`/`errorCode`.
                 * La pantalla que destapó esto manda `{error:true, errorCode, errorMessage}` — el
                 * mensaje estaba ahí todo el tiempo y el runner miraba sólo `message`. */
                const d = (acc.cuerpo?.data ?? acc.datos?.data ?? acc.cuerpo ?? acc.datos ?? {}) as any;
                const detail = typeof err === 'string' ? err
                    : (err?.message ?? d.errorMessage ?? (d.errorCode ? `errorCode ${d.errorCode}` : null));
                const body = JSON.stringify(acc.cuerpo ?? acc.datos ?? null);
                /* El STATUS va en el mensaje: un 422 y un 500 se depuran distinto — el primero es una
                 * regla de negocio que rechazó, el segundo es código roto— y sin él hay que repetir la
                 * llamada a mano para saber cuál de los dos fue. Pasó el 2026-09-15 con el OTP de firma:
                 * el reporte decía sólo el texto y el 422 («no hay OTP pendiente») salió de un curl. */
                /* ⚠ «HTTP del FRONT», y la distinción no es pedante: el front responde **200** con el
                 * error adentro del cuerpo aunque el backend haya devuelto 422. Medido el 2026-09-15
                 * con el OTP de firma: acá salía 200 y un `curl` al endpoint daba
                 * `422 "no tiene un OTP pendiente"`. Leer este 200 como «el backend estuvo bien» manda
                 * a buscar el bug en el lugar equivocado. */
                return finish('trabado', `${sheet} respondió error (HTTP ${acc.status} del front; el del backend puede diferir): ${detail ?? `(sin mensaje) cuerpo: ${body.slice(0, 400)}`}`);
            }
            if (sheet === 'lenders' && chosenLender && [2, 3, 4].includes(Number(chosenLender.response_type))) {
                const d = acc.cuerpo?.data ?? {};
                log(`${CUSTOMER_SEGMENT} CreditopX (${chosenLender.name}) → ${baseHandoff}/${r.ur}/confirmation  [el front devolvió ${d.showModal ? `modal «${String(d.modalMessage ?? '').slice(0, 60)}»` : 'datos sin redirect'}]`);
                jumpTo = `${baseHandoff}/${r.ur}/confirmation`;
            } else if (sheet === 'lenders' && chosenLender && [0, 1].includes(Number(chosenLender.response_type))
                       && typeof acc.cuerpo?.data?.url === 'string') {
                // Una tipo 0 o 1 se elige y el front abre la página de la ENTIDAD (`tryPopup` + `url`): desde ahí
                // decide ella, y en la plataforma la solicitud queda en 3 «Seleccionó entidad». Es su desenlace.
                const st = await one<{ s: number }>('SELECT user_request_status_id s FROM user_requests WHERE id=?', [r.ur]).catch(() => null);
                return finish('listo', `${chosenLender.name} (rt=${chosenLender.response_type}) ${acc.cuerpo.data.url ? `entregó al cliente a la entidad: ${String(acc.cuerpo.data.url).slice(0, 100)}` : 'confirmó con la entidad, que sigue con el cliente por su canal (sin redirección)'} · la BD en ${st?.s ?? '?'}`);
            } else {
                return finish('trabado', `${sheet}: el action no redirigió ni dio error · ${JSON.stringify(acc.cuerpo).slice(0, 160)}`);
            }
        }
        routePath = jumpTo!;
    }
    return finish('trabado', `se pasó de ${MAX_STEPS} pasos sin llegar al final`);
}


/**
 * LA ENTRADA DEL CANAL ECOMMERCE, la misma para los dos motores: la tienda manda al cliente a
 * `/ecommerce/{hash}/checkout?o=…&p=…&t=…&u=…&ps=…&config=…` con el pedido en base64; el loader lo
 * persiste en legacy y redirige a /solicitar con `?erId=`. Ese GET CREA el ecommerce_request, así que se
 * hace UNA vez y se sigue su redirección — el caminador no adivina la URL siguiente.
 *
 * El contrato lleva LA IDENTIDAD DEL CASO —el mismo doc, celular y nombre que después se postean en
 * personal-info—, como haría la tienda con su comprador; y por defecto sin destinos externos (puerto 9 =
 * discard), igual que `dev/ecommerce.ts`. `E2E_WEBHOOK_URL` / `E2E_RETURN_URL` los apuntan a una bandeja
 * (webhook.site) cuando lo que se quiere ver es el veredicto que llega.
 * ⚠ Por `env()` y no por `process.env`: lo que declara `.env.<target>` no llega a process.env, así que
 * leído directo el valor del archivo se ignoraba, y el preflight del panel frenaba la corrida.
 */
/** `AAAA-MM-DD` → los tres campos de nacimiento del formulario de datos personales, sin ceros a la izquierda. */
function birthOf(date: string): { birthDay: string; birthMonth: string; birthYear: string } {
    const [y, m, d] = date.split('-');
    return { birthDay: String(Number(d)), birthMonth: String(Number(m)), birthYear: y };
}

async function ecommerceEntry(br: { hash: string; com: string }, ref: string, tel: string, doc: string, docType: string)
: Promise<{ path: string; vtex?: { orderId: string; transactionId: string; ms: number; line: string } } | { error: string }> {
    /* `--store vtex`: LA TIENDA ES VTEX DE VERDAD. En vez de armar la URL base64, se compra en la tienda de pruebas
     * (`pkg/vtex.ts`) con la identidad de este caso —su celular con bypass de OTP, su cédula y su nombre— y se entra por
     * la URL que devuelve el checkout (`/ecommerce/<hash>/checkout?ref=…`). El pedido lo crea el conector con
     * `payment-link`, así que la sucursal es la de la afiliación de VTEX, no la del caso: si no coinciden, se avisa. */
    /* `--entry-url <url del wizard>`: EL PEDIDO YA EXISTE. Una compra hecha en otra tienda (Shopify, o a mano) ya mandó al
     * comprador al wizard: se entra por ese link —el `checkout?ref=` o, si ya se abrió, el `/solicitar?erId=`— en vez de
     * comprar. La sucursal es la del link; si el caso dice otra, se avisa. Sirve para un solo caso. */
    if (arg('entry-url')) {
        let u: URL;
        try { u = new URL(arg('entry-url')); } catch { return { error: `--entry-url no es una URL: ${arg('entry-url')}` }; }
        const hash = u.pathname.split('/')[2];
        if (hash && hash !== br.hash) console.warn(`  ⚠ el link es de la sucursal ${hash}, no ${br.hash}: se usa la del link`);
        return { path: u.pathname + u.search };
    }
    if (arg('store') === 'vtex') {
        if (TARGET !== 'qa') return { error: `--store vtex sólo contra qa: la condición de pago de la tienda manda el pago a qa (este caso va contra ${TARGET})` };
        const { placeVtexOrder } = await import('../pkg/vtex.ts');
        try {
            const o = await placeVtexOrder({ tel, doc, firstName: typedName(), lastName: typedSurname(), email: `vtex-${doc}@creditop.com` });
            const u = new URL(o.redirectUrl);
            const hash = u.pathname.split('/')[2];
            const line = `tienda VTEX: pedido ${o.orderId} · transacción ${o.transactionId} · el checkout tardó ${(o.ms / 1000).toFixed(1)}s en dar la URL`
                + (hash !== br.hash ? ` · ⚠ la afiliación usa la sucursal ${hash}, no ${br.hash}` : '');
            return { path: u.pathname + u.search, vtex: { orderId: o.orderId, transactionId: o.transactionId, ms: o.ms, line } };
        } catch (e) {
            return { error: e instanceof Error ? e.message : String(e) };
        }
    }
    const token = await branchToken(br.hash);
    if (!token) return { error: `la sucursal ${br.hash} (${br.com}) no tiene credencial de ecommerce: sin ella no hay checkout. Probá el hash de una sucursal «Ecommerce» de ese comercio (node bin/dbops.ts ecommerce-url ${ref.replace(/^#/, '')} te la da)` };
    const webhook = env('E2E_WEBHOOK_URL') || 'http://localhost:9/notificacion/';
    const returnValue = env('E2E_RETURN_URL') || 'http://localhost:9/volver-al-comercio';
    // Con `E2E_AUTO_ONBOARDING=1` el pedido trae las fechas que pide el auto-onboarding, y con `E2E_MERCHANT_SIGNATURE`
    // la tienda lo firma (sin OTP): las mismas perillas que `dev/auto-onboarding.ts` y el panel.
    const auto = process.env.E2E_AUTO_ONBOARDING === '1';
    const c64 = ecommerceContract(br.hash, token, tel, webhook, returnValue,
        { docType, doc, name: typedName(), surname: typedSurname(), email: `qa${doc}@gmail.com`,
            ...(auto ? { expeditionDate: process.env.E2E_SYNTH_EXP || '2010-01-01', birthDate: process.env.E2E_SYNTH_DOB || '1990-01-01' } : {}) },
        AMOUNT, await merchantSigningSecret(br.hash, br.com));
    return { path: `/ecommerce/${br.hash}/checkout?${checkoutQuery(c64)}` };
}

// ─── el motor NAVEGADOR ──────────────────────────────────────────────────────────────────────────
/** Las pantallas que avanzan por pasos internos sin cambiar de URL. */
const INNER_STEPS = /^(solicitar|personal-info|sign-documents)$/;   // la firma abre un diálogo en la misma URL

/**
 * El mismo caso, operado con Chromium sin ventana: se clickea, no se postea. Comparte con el motor HTTP
 * todo lo que rodea al recorrido (el caso, la siembra, la traza contra la BD, el forense, el resumen) y
 * se diferencia sólo en cómo avanza una pantalla y en cómo sabe dónde está: acá la URL la dice el
 * navegador, así que no hay que seguir redirecciones a mano — y por eso tampoco hace falta la lista de
 * rutas prohibidas: el caminador no pide URLs, las pide la app.
 *
 * Lo que ESTE motor ve y el otro no: la hidratación, las máscaras de los inputs, las validaciones del
 * componente, y los banners de error que el front pinta con un HTTP 200 (F-88).
 */
async function runBrowser(c: Case, i: number, browser: any): Promise<Result> {
    const t0 = Date.now();
    let tel = phoneOf(i);
    let doc = idNumberOf(i);
    const lines: string[] = [];
    stampLines(lines, t0);
    const log = (s: string) => lines.push(`  ▸ ${s}`);
    const r: Result = { caso: c.ref + (c.lender ? `:${c.lender}` : ''), ur: null, tel, doc, pantallas: 0,
        listado: [], enListado: null, fin: 'trabado', motivo: '', estado: null, ms: 0, lineas: lines };
    const walkedPaths: string[] = [];
    const t = createTrace({ salida: (l) => lines.push(l), ancho: 74, pieza: pieceOfRoute });
    const evidenceDir = `.runs/caminar-${new Date(t0).toISOString().slice(0, 19).replace(/[:T]/g, '')}-caso${i}`;

    const br = await findBranch(c.ref);
    if (!br) { r.motivo = `no encontré la sucursal «${c.ref}»`; r.ms = Date.now() - t0; return r; }
    tel = await merchantPhone(br.hash, i).catch(() => tel);
    // `--phone`: fija el celular. Con `--doc` y el mismo celular de una corrida anterior, es el MISMO cliente pidiendo
    // otro crédito: así se prueban el crédito activo y el tope de créditos del mes con la entidad.
    if (arg('phone')) tel = arg('phone');
    r.tel = tel;
    // ⚠ El documento también sale del PAÍS, no sólo el teléfono: contra un comercio dominicano un
    // documento de 10 dígitos muere en `request-personal-info` con «la cédula debe tener exactamente 11».
    doc = arg('doc') || await merchantDocument(br.hash, i).catch(() => doc);   // `--doc` fija la cédula del caso (p. ej. una fuera de rango, para ver qué le pasa a la persona)
    r.doc = doc;
    await employmentFor(doc, log);
    // EL CANAL DE ASESOR pide sesión de Cognito. No se loguea acá: se REUSA el storageState que dejó el
    // panel (`pkg/cognito.ts`), y los N contextos de una tanda cargan EL MISMO archivo — un solo login
    // para todos, que es lo que evita golpear el pool.
    //
    // ⚠ Y eso significa que «10 asesores en paralelo» son 10 sesiones del MISMO asesor atendiendo a 10
    // clientes distintos. Alcanza para casi todo, pero no para probar nada que dependa de que los
    // asesores sean distintos (permisos, sucursales asignadas, su lista de solicitudes).
    const session = FLOW === 'merchant' ? cognitoStorageState() : undefined;
    if (FLOW === 'merchant' && !session) {
        r.motivo = `el canal de asesor pide sesión y no hay ninguna cacheada en ${COGNITO_STATE_PATH} — entrá una vez por el panel y volvé`;
        r.ms = Date.now() - t0;
        return r;
    }
    const opened = await openContext(browser, config.feBaseUrl, { traza: evidenceDir, storageState: session });
    const { ctx, evidencia: evidence } = opened;
    // `let`: con Jarvis, en el handoff el cliente sigue en su propia pestaña (openCustomerTab) y la del asesor queda.
    let page = opened.page;
    let lenderChosen = false;   // ya se eligió la entidad en el listado: lo que sigue ahí es el traspaso, no otra elección
    let downPaymentTyped = false;   // la cuota inicial del listado ya se tecleó: escribirla dos veces la duplica

    const finish = async (end: Result['fin'], reason: string) => {
        r.fin = end; r.motivo = reason; r.ms = Date.now() - t0;
        await t.drenar();
        const wentWrong = end === 'malo' || end === 'trabado';
        // La evidencia PESA (traza con DOM por acción + captura), así que se guarda sólo si el caso falló.
        if (wentWrong) {
            // Lo que el navegador vio, en el log: es lo primero que se lee y suele decir la causa. La traza
            // y la captura quedan en disco para lo que el texto no alcanza.
            if (evidence.consola.length) { log('lo que dijo la CONSOLA del navegador:'); for (const l of evidence.consola.slice(0, 8)) log(`   ${l}`); }
            if (evidence.red.length) { log('llamadas que FALLARON:'); for (const l of evidence.red.slice(0, 8)) log(`   ${l}`); }
            try { mkdirSync(evidenceDir, { recursive: true }); } catch { /* ya existe */ }
            await page.screenshot({ path: `${evidenceDir}/ultima.png`, fullPage: true }).catch(() => {});
            await closeContext(ctx, `${evidenceDir}/traza.zip`);
            pruneTraces();
            log(`evidencia: ${evidenceDir}/ (traza.zip se abre con \`npx playwright show-trace\`)`);
        } else if (evidence.consola.length || evidence.red.length) {
            // ⚠ UN CASO QUE CIERRA BIEN TAMBIÉN PUEDE HABER DEJADO ERRORES, y hasta acá se tiraban a la
            // basura: el volcado sólo salía `if (wentWrong)`. O sea que una corrida podía llegar a estado
            // 11 con la consola llena y el reporte no decía una palabra — el mismo patrón que hizo que
            // F-227 viviera dos meses: lo que nadie mira, nadie arregla.
            //
            // Va CORTO y NO toca el veredicto, a propósito: el caso cerró, y un error de consola no lo
            // convierte en fallo. Es una invitación a mirar, no un resultado. Si fuera un volcado entero
            // en cada caso feliz, la tanda se volvería ilegible y se aprendería a saltearlo.
            //
            // ⚠ Y esto SÓLO sirve desde que el filtro de ruido es confiable (`isLocalNoise`): antes
            // habría sacado esta advertencia en todos los casos por cuatro WebSockets de local.
            for (const l of evidenceNotice(evidence.consola, evidence.red)) log(l);
            if (process.env.FORENSE !== '1') {
                log('   (la traza no se guardó: FORENSE=1 la deja en disco aunque el caso cierre)');
                await closeContext(ctx, null);
            } else {
                try { mkdirSync(evidenceDir, { recursive: true }); } catch { /* ya existe */ }
                await page.screenshot({ path: `${evidenceDir}/ultima.png`, fullPage: true }).catch(() => {});
                await closeContext(ctx, `${evidenceDir}/traza.zip`);
                pruneTraces();
                log(`   evidencia: ${evidenceDir}/`);
            }
        } else {
            await closeContext(ctx, null);
        }
        if (r.ur && walkedPaths.length && (wentWrong || process.env.FORENSE === '1')) {
            await postHogForensic(r.ur, new Date(t0), walkedPaths, (l) => lines.push(l), new Date()).catch(() => {});
        } else if (r.ur && !wentWrong) {
            lines.push(`  ▸ PostHog: no se consulta porque el caso cerró como se pedía · si lo querés: make harness-posthog UREQ=${r.ur} TARGET=${TARGET} WINDOW=1d`);
        }
        return r;
    };

    const entityName = c.lender
        ? (await one<{ name: string }>('SELECT name FROM lenders WHERE id=?', [c.lender]).catch(() => null))?.name ?? null
        : null;
    if (c.lender && !entityName) return finish('trabado', `la entidad ${c.lender} no está en la base`);

    const base = `/${FLOW}/${br.hash}`;
    /** ⚠ EL HANDOFF NO VA EN `base`, Y ESO NO ES UN DETALLE. La continuación de una CreditopX la abre
     *  el CUSTOMER en SU celular, y el backend arma esa url como `/self-service/<hash>/<ureq>/confirmation`
     *  — nunca con el prefijo del asesor. Y `confirmation` **sólo está montada en el árbol `:flow`**:
     *  con FLOW=merchant esto pedía `/merchant/<hash>/<ureq>/confirmation`, que no existe en ese árbol,
     *  y React Router no da 404 por eso: matchea `public-layout` con flow="merchant", que redirige a
     *  "/" → /merchant → /solicitar. El caminador volvía al principio, abría OTRA solicitud y repetía
     *  hasta el tope de pasos, reportando «se pasó de 40 pasos» — que se lee como un fallo del producto
     *  cuando era del runner. Medido el 2026-09-15. */
    const baseHandoff = `/self-service/${br.hash}`;
    let entry = `${base}/solicitar?amount=${AMOUNT}`;
    if (FLOW === 'ecommerce') {
        const e = await ecommerceEntry(br, c.ref, tel, doc, await merchantDocumentType(br.hash));
        if ('error' in e) return finish('trabado', e.error);
        entry = e.path;
        if (e.vtex) { r.vtex = e.vtex; log(e.vtex.line); }
    }
    await page.goto(entry, { waitUntil: 'domcontentloaded', timeout: 90_000 }).catch(() => {});
    let seeded = false;
    let screenRetries = 0;   // veces que se apretó «Volver a intentar» (abajo, tras un 504 del balanceador)
    let linkSeen = false;
    let lastOne = '';

    let withoutProgress = 0;
    /** Lo que se fue esperando en pantallas de espera. NO cuenta contra el tope del caso: ese tope existe
     *  para cortar vueltas sin progreso, y la espera tiene su propio plazo (`WAIT_SCREEN_MS`). */
    let waitedMs = 0;
    for (let step = 0; step < MAX_STEPS; step++) {
        if (Date.now() - t0 - waitedMs > LIMIT_MS) {
            return finish('trabado', `se pasó del tope de ${Math.round(LIMIT_MS / 1000)} s en ${lastOne || 'la primera pantalla'} (subilo con --timeout <segundos> si de verdad tarda tanto)`);
        }
        // La pantalla la dice el navegador. Se espera a que la red se calme para no medir una a medio pintar.
        await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
        const routePath = new URL(page.url()).pathname + new URL(page.url()).search;
        const path = routePath.split('?')[0];
        const sheet = path.split('/').filter(Boolean).pop() ?? '';
        const u = path.match(new RegExp(`^/${FLOW}/[^/]+/(\\d+)/(?!otp(/|$))`));
        if (u) { r.ur = Number(u[1]); t.trazarUReq(r.ur); }
        // Canal ecommerce: la promesa del canal es que la solicitud quede ATADA al pedido (ver el motor HTTP).
        if (FLOW === 'ecommerce' && r.ur && !linkSeen) {
            linkSeen = true;
            const v = await one<{ er: number }>('SELECT ecommerce_request_id AS er FROM user_requests_by_ecommerce_request WHERE user_request_id = ? ORDER BY id DESC LIMIT 1', [r.ur]).catch(() => null);
            if (v) log(`vínculo comercio ↔ crédito: uReq ${r.ur} atada al pedido ${v.er} ✓`);
            else return finish('malo', `la solicitud ${r.ur} nació SIN atarse al pedido: el comercio no recibiría el veredicto`);
        }

        // Una pantalla de espera no suma «sin avance»: su guarda es el plazo de la espera (abajo).
        /* CUOTA INICIAL CON EL CRÉDITO YA AUTORIZADO: es el bug del rotativo (legacy-backend#1881), no una pantalla que
         * haya que llenar. Después de autorizar, el wizard calcula la cuota inicial como si la compra ya ocupara el cupo
         * y pide casi todo el monto. Antes se leía como «5 intentos sin que la pantalla avance» (2026-11-07, CrediPullman
         * en local por el Chrome de Miguel: 11 con initial_fee 0 y un mínimo de $2.000.000 sobre $2.119.000). */
        if (sheet === 'down-payment' && r.ur) {
            const st = (await one<{ st: number }>('SELECT user_request_status_id AS st FROM user_requests WHERE id = ?', [r.ur]).catch(() => null))?.st;
            if (st === 11) return finish('malo', 'autorizada (11) y el wizard pide cuota inicial DESPUÉS: el bug del rotativo (legacy-backend#1881), no un paso a llenar');
        }
        if (routePath === lastOne && !WAIT_SCREEN.test(path)) {
            withoutProgress += 1;
            if (withoutProgress > MAX_WITHOUT_PROGRESS) {
                const errs = await screenErrors(page).catch(() => [] as string[]);
                return finish('trabado', `${sheet}: ${MAX_WITHOUT_PROGRESS + 1} intentos sin que la pantalla avance`
                    + (errs.length ? ` · lo que dice: ${errs.slice(0, 3).join(' | ')}` : ''));
            }
        } else {
            withoutProgress = 0;
        }
        if (routePath !== lastOne) {
            r.pantallas += 1;
            walkedPaths.push(routePath);
            // La foto de cada pantalla, al llegar: la evidencia paso a paso que se muestra sin abrir la traza.
            // La pantalla ya se cargó (la vuelta esperó a la red) y no se toca nada antes de sacarla.
            try { mkdirSync(evidenceDir, { recursive: true }); } catch { /* ya existe */ }
            await page.screenshot({ path: `${evidenceDir}/${String(r.pantallas).padStart(2, '0')}-${sheet || 'inicio'}.png`, fullPage: true }).catch(() => {});
            // ⚠ EN EL LISTADO, UN MENSAJE DE ERROR NO ES UN MURO. Cada tarjeta consulta su propia
            // pre-aprobación y puede fallar sola: «No pudimos consultar esta entidad» aparece POR
            // ENTIDAD, con su botón de reintentar, y el listado sigue siendo usable. Tratarlo como muro
            // cortaba la corrida en una pantalla que funcionaba (2026-09-03). Se anota y se sigue: quien
            // decide es `chooseEntity`, que sabe si la entidad PEDIDA está y se puede clickear.
            const banner = await errorBanner(page);
            const inListing = sheet === 'lenders';
            t.paso('', routePath, undefined, banner ? `${inListing ? '⚠' : '⛔'} ${banner}` : undefined);
            await t.drenar();
            lastOne = routePath;
            if (banner && !inListing) return finish('trabado', `${sheet}: la pantalla muestra «${banner}» (el motor HTTP no ve esto)`);
        }

        // La sesión de asesor vencida se ve como un aterrizaje en el login, y hay que decirlo con esas
        // palabras: sin esto el caso falla con «sin botón para avanzar» en una pantalla de Cognito.
        if (/^\/login|auth\.merchant|login\.creditop/.test(path) || /auth\.merchant|login\.creditop/.test(page.url())) {
            return finish('trabado', `la sesión de asesor está vencida (aterrizó en ${path}) — entrá una vez por el panel para renovar ${COGNITO_STATE_PATH}`);
        }
        // ⚠ EL ASESOR MANDA SOBRE LA SUCURSAL, y por eso esto CORTA en vez de avisar. Su sesión lleva el
        // comercio asignado, así que `/merchant` redirige al de la sesión y no al que pidió el caso: pasó
        // el 2026-09-02 en una corrida que decía «celurd» y corrió contra la sucursal de Motai, y el
        // reporte no lo dijo. Seguir sería probar OTRO comercio y llamarlo el pedido.
        //
        // No se reasigna solo: cambiar a qué sucursal está pegado un asesor es una escritura que el panel
        // hace explícita (`bin/advisor` → `dbops assign`), y hacerla a escondidas dejaría al asesor movido
        // después de la corrida. Se imprime el comando y se corta.
        if (FLOW === 'merchant' && /^\/merchant\/[0-9a-f]{8}/.test(path) && path.split('/')[2] !== br.hash) {
            const another = path.split('/')[2];
            const theirs = await one<{ cognito_id: string; email: string }>(
                `SELECT u.cognito_id, u.email FROM users u JOIN allied_branches ab ON ab.id=u.allied_branch_id
                  WHERE ab.hash=? AND u.cognito_id IS NOT NULL AND u.cognito_id<>'' ORDER BY u.updated_at DESC LIMIT 1`, [another]).catch(() => null);
            return finish('trabado',
                `la sesión del asesor está pegada a la sucursal ${another}, no a la pedida (${br.hash}), así que esto probaría OTRO comercio`
                + (theirs?.cognito_id ? ` · para moverlo: I_KNOW_THIS_TOUCHES_SHARED_DEV=1 node bin/dbops.ts assign ${theirs.cognito_id} <comercio> ${br.hash} ${theirs.cognito_id}` : ''));
        }

        // `--identity-late` con navegador: la foto se aprueba a mano y se abre la pantalla de ESTADO de la validación, como
        // el front al terminarla. Ahí corre el JavaScript que lee el AML de TusDatos: con un hallazgo alto lleva a
        // «solicitud cancelada» (`identity-validation-status.tsx`), cosa que el motor HTTP no ve.
        if (IDENTITY_LATE && /^identity-validation/.test(sheet) && sheet !== 'identity-validation-status' && r.ur) {
            const owner = await one<{ user_id: number }>('SELECT user_id FROM user_requests WHERE id=?', [r.ur]).catch(() => null);
            if (!owner?.user_id) return finish('trabado', `${sheet}: no encontré al titular de la solicitud`);
            await manualValidation(owner.user_id);
            const statusPath = `${path.replace(/\/identity-validation[^/]*$/, '')}/identity-validation-status?provider=aws`;
            log(`identidad aprobada a mano DESPUÉS del formulario (--identity-late) → abro ${statusPath}`);
            await page.goto(new URL(statusPath, page.url()).toString(), { waitUntil: 'domcontentloaded' }).catch(() => {});
            await page.waitForURL((u: URL) => !/identity-validation-status/.test(u.pathname), { timeout: 60_000 }).catch(() => {});
            continue;
        }
        if (/request-canceled/.test(path)) return finish('malo', 'el front llevó al cliente a la pantalla de cancelación');
        if (/rate-limit-exceeded/.test(path)) return finish('trabado', 'rate limit del onboarding');
        if (/loan-approved/.test(path)) {
            const v = r.ur ? await t.veredicto(r.ur, 'success') : null;
            r.estado = v?.st ?? null;
            const wrongLender = v?.ok && r.ur ? await otherLenderClosed(r.ur, c.lender) : null;
            if (wrongLender) return finish('malo', `loan-approved con la BD en ${v!.st}, pero con OTRA entidad: ${wrongLender}`);
            return finish(v?.ok ? 'cerro' : 'malo',
                v?.ok ? `loan-approved con la BD en ${v.st}` : `loan-approved pero la BD dice ${v?.st ?? '—'} (F-50)`);
        }

        /* GESTIÓN DE SOLICITUD: la ruta «ADVISOR MANAGEMENT» de la entidad (On Vacation, 2026-12-02). Después de elegir
         * la entidad no hay plan de pagos ni firma: el asesor marca a mano cómo terminó —Aprobada, Negada, Cancelada,
         * No desembolsada— y «Guardar» manda el estado al backend y vuelve a sus solicitudes
         * (`routes/request-management/manage-request.tsx`). Es una DECISIÓN, como el gate de BCP: sin `--gate` se corta.
         * Aprobada es el estado 11 y Negada el 6; se comprueba en la BD, no en la pantalla. */
        if (sheet === 'gestionar') {
            /* Con una entidad INTEGRADA (rt≠0, como la CreditopX de On Vacation) la gestión manual no es el camino: el backend
             * la rechaza («Esta solicitud se gestiona desde el flujo de la entidad, no desde la gestión manual del
             * comercio», 422, medido el 2026-12-02). Al elegirla el backend ya le mandó el enlace al cliente por WhatsApp
             * (`handoff_whatsapp_sent`), y es el CLIENTE quien sigue en su celular: confirmación, plan, firma, 11. El
             * caminador hace eso, como con «se envió un mensaje». La decisión manual queda para rt 0 y 1, las únicas que el backend
             * acepta gestionar a mano (`EXTERNAL_ORIGINATION_RESPONSE_TYPES = [0, 1]`, UserRequestManagementService.php:36). */
            const chosen = r.ur ? await one<{ rt: number }>('SELECT l.response_type rt FROM user_requests ur JOIN lenders l ON l.id = ur.lender_id WHERE ur.id = ?', [r.ur]).catch(() => null) : null;
            if (chosen && ![0, 1].includes(Number(chosen.rt)) && r.ur) {
                log(`${CUSTOMER_SEGMENT} (la entidad es rt=${chosen.rt}: no se gestiona a mano; el asesor queda en gestionar) → ${baseHandoff}/${r.ur}/confirmation`);
                const customerTab = await openCustomerTab(ctx, config.feBaseUrl);
                if (customerTab) page = customerTab;
                await page.goto(`${baseHandoff}/${r.ur}/confirmation`, { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch(() => {});
                continue;
            }
            if (!GATE) return finish('trabado', 'gestionar: el asesor decide el desenlace (Aprobada, Negada…) · pasá --gate approved|rejected');
            const [label, expected] = GATE === 'approved' ? ['Aprobada', 11] : ['Negada', 6];
            const failure = await page.getByText(new RegExp(`^\\s*${label}\\s*$`, 'i')).first().click({ timeout: 15_000 }).then(() => null)
                .catch((e) => String(e?.message ?? e).replace(/\s+/g, ' ').slice(0, 200));
            if (failure) return finish('trabado', `gestionar: no pude marcar «${label}»: ${failure}`);
            // Aprobada pide dos datos que el asesor saca de la entidad: el número de aprobación y el monto desembolsado
            // (sin ellos el backend contesta 422 «The request number field is required», medido el 2026-12-02). Se
            // llenan con un número que dice de dónde salió y el monto del caso.
            if (GATE === 'approved') {
                await page.waitForTimeout(500);
                const fields: Array<[string, string]> = [['Número de aprobación', `HARNESS-${r.ur ?? ''}`], ['Monto desembolsado', String(AMOUNT)]];
                for (const [name, value] of fields) {
                    // El input está dentro del bloque del campo (`Field` con su `label`); el más chico que lo contiene.
                    const input = page.locator('label, div').filter({ hasText: name }).filter({ has: page.locator('input') }).last().locator('input').first();
                    const filled = await input.click({ timeout: 10_000 })
                        .then(() => input.fill(''))
                        // El monto es un campo con formato de moneda: se escribe tecla por tecla, como una persona.
                        .then(() => input.pressSequentially(value, { delay: 30 }))
                        .then(() => null)
                        .catch((e) => String(e?.message ?? e).replace(/\s+/g, ' ').slice(0, 160));
                    if (filled) return finish('trabado', `gestionar: no pude llenar «${name}»: ${filled}`);
                }
                log(`   ▸ gestionar: número de aprobación HARNESS-${r.ur ?? ''} · monto desembolsado ${AMOUNT}`);
            }
            const save = page.getByRole('button', { name: /^\s*Guardar\s*$/i }).first();
            const saved = await save.click({ timeout: 15_000 }).then(() => null)
                .catch((e) => String(e?.message ?? e).replace(/\s+/g, ' ').slice(0, 200));
            if (saved) return finish('trabado', `gestionar: marqué «${label}» pero «Guardar» falló: ${saved}`);
            log(`   ⚖ gestionar: marqué «${label}» y guardé`);
            await waitForChange(page, page.url(), 30_000);
            const sn = r.ur ? await one<{ st: number }>('SELECT user_request_status_id st FROM user_requests WHERE id=?', [r.ur]).catch(() => null) : null;
            r.estado = sn?.st ?? null;
            return sn?.st === expected
                ? finish(expected === 11 ? 'cerro' : 'malo', `gestionar: «${label}» guardada con la BD en ${sn.st}`)
                : finish('malo', `gestionar: guardé «${label}» pero la BD dice ${sn?.st ?? '—'} (se esperaba ${expected})`);
        }

        // El formulario: se siembra ANTES de enviarlo, igual que en el otro motor.
        if ((sheet === 'personal-info' || sheet === 'employment-info') && r.ur && !seeded) {
            await seed(r.ur, doc, log); seeded = true;
        }

        // PANTALLA DE ESPERA: navega sola cuando el proceso de atrás contesta (`kyc-processing` sondea
        // `kyc-status`). No se cuenta como «sin avance»: se espera hasta `E2E_KYC_WAIT_MS`, mirando la URL y
        // la BD. Hasta el 2026-11-03 esto esperaba 60 s por vuelta y el contador de vueltas la daba por
        // trabada («5 intentos sin que la pantalla avance»), cuando el motor HTTP espera la corrida entera.
        //
        // ⚠ Y `kyc-processing` NO reintenta sola un 429. Al volver de datos personales arranca una corrida
        // NUEVA (`?start=1`), y perfilamiento limita las corridas por solicitud (~30 s entre una y otra): el
        // caminador llena el formulario en segundos y choca con el límite. Con el 429 la pantalla sigue
        // sondeando la corrida vieja hasta su ventana (`POLL_WINDOW_MS`, 120 s) y después muestra «Intentar
        // nuevamente», que espera un click (uReq 504387, qa). Acá se aprieta, como haría la persona.
        if (WAIT_SCREEN.test(path)) {
            // Cada llegada empieza su plazo: sólo se vuelve a entrar acá después de haber salido de la pantalla.
            let since = Date.now();
            const stillHere = (x: URL) => x.pathname === path;
            let dbStatus: number | null = null;
            let retries = 0;
            const started = Date.now();
            while (Date.now() - since < WAIT_SCREEN_MS) {
                const left = WAIT_SCREEN_MS - (Date.now() - since);
                const moved = await page.waitForURL((x) => !stillHere(x), { timeout: Math.min(10_000, Math.max(left, 1)) })
                    .then(() => true).catch(() => false);
                if (moved) break;
                const sn = r.ur ? await one<{ st: number }>('SELECT user_request_status_id st FROM user_requests WHERE id=?', [r.ur]).catch(() => null) : null;
                if (sn && sn.st !== dbStatus) {
                    if (dbStatus !== null) log(`   … ${sheet}: la BD pasó de ${dbStatus} a ${sn.st} mientras la pantalla espera`);
                    dbStatus = sn.st;
                }
                // El pipeline juzgó que el documento es de OTRA persona y se agotaron las correcciones: la
                // pantalla lo dice y no ofrece seguir. No es una espera: es el desenlace.
                if (await page.getByText(/No pudimos confirmar tu identidad/i).first().isVisible().catch(() => false)) {
                    waitedMs += Date.now() - started;
                    return finish('malo', `${sheet}: «No pudimos confirmar tu identidad» — la central contestó por otra persona (IDENTITY_MISMATCH) · solicitud ${r.ur ?? '—'} en estado ${sn?.st ?? '—'}`);
                }
                const retry = page.getByRole('button', { name: /^\s*(Intentar nuevamente|Retomar mi solicitud)\s*$/i }).first();
                if (await retry.isVisible().catch(() => false) && await retry.isEnabled().catch(() => false)) {
                    if (retries >= 2) {
                        waitedMs += Date.now() - started;
                        return finish('trabado', `${sheet}: la pantalla pidió reintentar ${retries + 1} veces y el pipeline no contestó · solicitud ${r.ur ?? '—'} en estado ${sn?.st ?? '—'}`);
                    }
                    retries += 1;
                    log(`   ↻ ${sheet}: la pantalla ofrece «${(await retry.textContent().catch(() => '') ?? '').trim()}» (tras ${Math.round((Date.now() - since) / 1000)} s) — lo aprieto (${retries}/2)`);
                    await retry.click({ timeout: 10_000 }).catch(() => {});
                    since = Date.now();   // el reintento arranca otra corrida: su plazo es nuevo
                }
            }
            waitedMs += Date.now() - started;
            if (stillHere(new URL(page.url()))) {
                const sn = r.ur ? await one<{ st: number }>('SELECT user_request_status_id st FROM user_requests WHERE id=?', [r.ur]).catch(() => null) : null;
                const errs = await screenErrors(page).catch(() => [] as string[]);
                return finish('trabado', `${sheet}: esperé ${Math.round((Date.now() - started) / 1000)} s (plazo E2E_KYC_WAIT_MS=${Math.round(WAIT_SCREEN_MS / 1000)} s${retries ? `, ${retries} reintento(s)` : ''}) y la pantalla no avanzó`
                    + ` · la solicitud ${r.ur ?? '—'} quedó en estado ${sn?.st ?? '—'}`
                    + (errs.length ? ` · lo que dice: ${errs.slice(0, 3).join(' | ')}` : '')
                    + (sheet === 'kyc-processing' ? ' · el front sondea kyc-status: mirá customer-profiling-service y kyc-gateway en Loki' : ''));
            }
            log(`   ⏳ ${sheet}: avanzó sola después de ${Math.round((Date.now() - started) / 1000)} s${retries ? ` y ${retries} reintento(s)` : ''}`);
            continue;
        }

        // EL HANDOFF, igual que en el motor HTTP y por la misma razón: al elegir una CreditopX el backend
        // arma `/self-service/<hash>/<ureq>/confirmation` y **se lo manda al CUSTOMER** por WhatsApp; la
        // pantalla `/continue` es la del que eligió, que sólo dice «se envió un mensaje» y no tiene botón
        // para avanzar. El caminador hace lo que haría el cliente al tocar el link. Es el salto A→B del panel.
        /* ⚠ Y LA MISMA PANTALLA SIN CAMBIAR DE RUTA: elegida una entidad del riel 4 por asesor (Finandina en qa,
         * 2026-11-20), el asesor ve «Solicitud en validación de usuario · Se ha enviado un mensaje de WhatsApp…» todavía en
         * `/lenders`. Sin esto la vuelta siguiente creía seguir en el listado y decía «no está en el listado» con la
         * solicitud ya en 3. */
        // Ya elegida la entidad, en el listado se ESPERA ese aviso (tarda en llegar): volver a buscar la entidad no sirve.
        const handoffText = page.getByText(/se ha enviado un mensaje|solicitud en validaci[oó]n de usuario/i).first();
        if (sheet === 'lenders' && r.ur && lenderChosen) await handoffText.waitFor({ state: 'visible', timeout: 30_000 }).catch(() => {});
        const handoffShown = sheet === 'lenders' && r.ur && await handoffText.isVisible().catch(() => false);
        if ((sheet === 'continue' || handoffShown) && r.ur) {
            log(`${CUSTOMER_SEGMENT} CreditopX → ${baseHandoff}/${r.ur}/confirmation`);
            const customerTab = await openCustomerTab(ctx, config.feBaseUrl);
            if (customerTab) { page = customerTab; log('   el cliente sigue en su propia pestaña de Chrome; la del asesor queda en «se envió un mensaje»'); }
            await page.goto(`${baseHandoff}/${r.ur}/confirmation`, { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch(() => {});
            continue;
        }

        if (sheet === 'lenders') {
            // ⚠ Igual que en el motor HTTP: sin `CLOSE` y con entidad pedida, «llegó al listado» sin mirarla era un
            // verde falso. Se confirma que está SIN elegirla (`lookOnly`): elegirla escribe en la solicitud.
            if (!flag('close') && !entityName) return finish('listo', 'llegó al listado');
            if (!entityName) return finish('trabado', 'con --engine navegador hay que pedir la entidad (`#hash:ID`)');
            /* ⚠ LA CUOTA INICIAL QUE CARGA EL ASESOR VIVE EN EL LISTADO, y este motor no la escribía: `--down-payment` sólo
             * llegaba al payload del motor HTTP y al autorrelleno, que en `lenders` no corre (acá se elige la tarjeta). Una
             * CreditopX con cuota inicial mínima deja «Validar Pre aprobado» apagado hasta que el campo tenga el mínimo, y
             * el caminador agotaba los intentos (medido el 2026-12-11 en qa, Rogans X: «Ingresa la cuota inicial para
             * continuar», 505661 y 505662). Se teclea como una persona: el campo da formato de pesos al escribir. */
            if (DOWN_PAYMENT > 0 && flag('close') && !downPaymentTyped) {
                const field = page.getByLabel(/cuota inicial/i).or(page.getByPlaceholder(/cuota inicial/i)).first();
                // El campo aparece con las ofertas, no con la pantalla: se espera, o la primera elección va sin cuota.
                await field.waitFor({ state: 'visible', timeout: 30_000 }).catch(() => {});
                if (await field.isVisible().catch(() => false)) {
                    await field.click({ timeout: 10_000 }).catch(() => {});
                    await field.fill('').catch(() => {});
                    await field.pressSequentially(String(DOWN_PAYMENT), { delay: 40 }).catch(() => {});
                    await field.blur().catch(() => {});
                    await page.waitForTimeout(1500);   // recalcula valor a financiar y cuota
                    downPaymentTyped = true;
                    log(`   ▸ cuota inicial en el listado: ${DOWN_PAYMENT.toLocaleString('es-CO')}`);
                }
            }
            /* Una tipo 0 o 1 se elige y el front abre la página de la ENTIDAD en otra ventana (`tryPopup` + `url`), o en
             * la misma si el navegador bloquea la ventana. El listado queda quieto, y sin mirar eso el caminador reintentaba
             * cinco veces (medido el 2026-12-15 con Crédito 365: dos registros de la misma solicitud). */
            const rt = flag('close') && c.lender != null
                ? (await one<{ rt: number }>('SELECT response_type rt FROM lenders WHERE id=?', [c.lender]).catch(() => null))?.rt : null;
            const popup = rt === 0 || rt === 1 ? page.context().waitForEvent('page', { timeout: 10_000 }).catch(() => null) : null;
            const el = await chooseEntity(page, entityName, { lookOnly: !flag('close') });
            const outside = el.ok && popup ? await popup : null;
            const here = new URL(page.url());
            if (el.ok && (outside || here.origin !== new URL(config.feBaseUrl).origin)) {
                const url = outside ? outside.url() : page.url();
                await outside?.close().catch(() => {});
                const st = r.ur ? await one<{ s: number }>('SELECT user_request_status_id s FROM user_requests WHERE id=?', [r.ur]).catch(() => null) : null;
                r.enListado = true;
                return finish('listo', `«${entityName}» entregó al cliente a la entidad: ${url.slice(0, 100)} · la BD en ${st?.s ?? '?'}`);
            }
            /* Prami y Meddipay no redirigen: confirman con la entidad, que le escribe al cliente por WhatsApp, y el front
             * deja un aviso que espera su confirmación (`LenderResponseModal.tsx`). Es la entrega, no un botón trabado
             * (medido el 2026-12-15: sin esto, «su botón no responde» con la BD ya en 3). */
            if ((rt === 0 || rt === 1)
                && await page.getByText(/esperando la confirmaci[oó]n de la entidad/i).first().isVisible().catch(() => false)) {
                const st = r.ur ? await one<{ s: number }>('SELECT user_request_status_id s FROM user_requests WHERE id=?', [r.ur]).catch(() => null) : null;
                r.enListado = true;
                return finish('listo', `«${entityName}» confirmó con la entidad, que sigue con el cliente por su canal (el front espera su confirmación) · la BD en ${st?.s ?? '?'}`);
            }
            // Con la ruta ADVISOR MANAGEMENT, elegir la entidad lleva al asesor a `…/gestionar` y no a la pantalla que
            // `chooseEntity` espera: la elección se hizo (la BD queda en 3), aunque ella diga «su botón no responde».
            if (!el.ok && el.found && flag('close') && /\/gestionar$/.test(new URL(page.url()).pathname)) {
                log(`elegí «${entityName}» en el listado · la entidad la gestiona el asesor (gestionar)`);
                r.enListado = true; lenderChosen = true;
                continue;
            }
            // EL CLIENTE QUE VUELVE: con `--doc`/`--phone` de una corrida anterior el wizard salta personal-info, así que
            // la solicitud nueva no tiene ocupación ni ingreso y las reglas duras sacan a la entidad (2026-12-03, On Vacation
            // en qa: `employment_situation` vacío). Se siembra el perfil que cumple sus reglas y se vuelve a pedir el
            // listado, una sola vez, como hace el motor HTTP.
            if (!el.ok && !el.found && r.ur && !seeded && c.lender != null) {
                seeded = true;
                log(`«${entityName}» no salió y la solicitud no pasó por personal-info: sembrando el perfil para la entidad ${c.lender} y pidiendo el listado de nuevo`);
                await seed(r.ur, doc, log, Number(c.lender), true);
                await page.reload({ waitUntil: 'networkidle' }).catch(() => {});
                continue;
            }
            r.enListado = el.ok;
            if (!el.ok) return finish('trabado', el.found ? `«${entityName}» ${el.motivo}` : `«${entityName}» no está en el listado · visibles: ${el.visibles.slice(0, 8).join(' · ')}`);
            if (!flag('close')) return finish('listo', `llegó al listado, con «${entityName}»`);
            log(`elegí «${entityName}» en el listado${el.motivo ? ` · ⚠ ${el.motivo}` : ''}`);
            lenderChosen = true;
            await page.waitForTimeout(1500);
            continue;
        }

        const before = page.url();
        // Las pantallas con pasos INTERNOS (la URL no cambia entre uno y otro): ver `waitForChange`.
        const innerSteps = INNER_STEPS.test(sheet);
        const beforeScreen = innerSteps ? await screenPrint(page) : null;
        const av = await advance(page, { tel, doc, amount: AMOUNT, income: INCOME, cuotaInicial: DOWN_PAYMENT || undefined }, sheet);
        if (av.hechos.length) log(`   ▸ autorrelleno: ${av.hechos.join(' · ')}`);
        if (!av.ok) {
            /* UN GATE MANUAL NO ES UNA PANTALLA TRABADA. `entidad/resultado` no ofrece «Continuar»:
             * ofrece «Aprobado» y «Rechazado», porque ahí decide una persona. Sin `--gate` esto sigue
             * cortando —y está bien, el caminador no elige por nadie—, pero con la bandera puesta el
             * recorrido puede llegar hasta el final.
             *
             * Se busca por NOMBRE ACCESIBLE y sólo si el botón de verdad está: si la pantalla cambió y
             * ya no ofrece esa opción, corta como siempre en vez de clickear cualquier cosa. */
            if (GATE && !av.motivo) {
                const decision = page.getByRole('button', { name: new RegExp(`^\\s*${GATE_BUTTON[GATE]}\\s*$`, 'i') }).first();
                if (await decision.count().catch(() => 0) && await decision.isEnabled().catch(() => false)) {
                    const failure = await decision.click({ timeout: 15_000 }).then(() => null)
                        .catch((e) => String(e?.message ?? e).replace(/\s+/g, ' ').slice(0, 200));
                    if (!failure) {
                        log(`   ⚖ gate manual: marqué «${GATE}»`);
                        await waitForChange(page, before, 20_000);
                        continue;
                    }
                    log(`   ⚠ gate «${GATE}»: el click falló: ${failure}`);
                }
            }
            /* «VOLVER A INTENTAR» DESPUÉS DE UN 504. En qa el balanceador corta a los 60 s (F-180) y el backend sigue: el
             * 2026-12-11 la confirmación de Champions Motos (505677) tardó ~2 min (un minuto antes de la consulta AML de
             * TusDatos y otro de la consulta), la pantalla mostró el error con ese botón y el backend la terminó bien a los
             * 2 min. Es lo que haría el cliente: se espera a que el backend termine y se aprieta, hasta dos veces. Sólo si
             * ése es el ÚNICO botón: si hay otro de avance, la pantalla no está en el estado de error. */
            const retryBtn = page.getByRole('button', { name: /^\s*Volver a intentar\s*$/i }).first();
            if (screenRetries < 2 && !av.motivo && (av.candidatos ?? []).every((b) => /volver a intentar/i.test(b))
                && await retryBtn.isVisible().catch(() => false) && await retryBtn.isEnabled().catch(() => false)) {
                screenRetries++;
                const sn = r.ur ? await one<{ st: number }>('SELECT user_request_status_id st FROM user_requests WHERE id=?', [r.ur]).catch(() => null) : null;
                log(`   ↻ ${sheet}: la pantalla sólo ofrece «Volver a intentar» (BD en estado ${sn?.st ?? '—'}): espero 45 s a que el backend termine y lo aprieto (${screenRetries}/2)`);
                await page.waitForTimeout(45_000);
                await retryBtn.click({ timeout: 10_000 }).catch(() => {});
                await waitForChange(page, before, 90_000);
                continue;
            }
            // Un click que falló NO es «sin botón habilitado»: el botón estaba y era el correcto.
            // Decirlo distinto es la diferencia entre depurar el harness y depurar el producto.
            return finish('trabado', `${sheet}: ${av.motivo ?? 'sin botón habilitado para avanzar'}`
                + (av.errores?.length ? ` · lo que dice la pantalla: ${av.errores.slice(0, 4).join(' | ')}` : '')
                + (av.candidatos?.length ? ` · botones: ${av.candidatos.slice(0, 6).join(' · ')}` : ' · ningún botón de avance en la pantalla'));
        }
        log(`   ↳ click «${av.boton}»`);
        // Si la URL no cambia no es un fallo: varias pantallas tienen pasos internos (`personal-info`
        // son dos: identificación y fecha de expedición). Se le da tiempo y el bucle vuelve a mirar.
        // ⚠ WAIT GENEROSA DESPUÉS DE UN CLICK ACEPTADO, y el número tiene una razón: el envío de
        // `payment-schedule` es el que dispara la GENERACIÓN DE DOCUMENTOS, ~30 s con plantillas Blade
        // (skill `harness-local`, §«Corridas 4× más rápidas»). Con 12 s el caminador abandonaba una pantalla que estaba
        // funcionando —la captura mostraba el botón con el spinner— y lo reportaba como «sin botón para
        // avanzar»: un falso negativo sobre el paso más lento del flujo.
        //
        // Esperar mucho por click ya no puede colgar la corrida: de eso se encargan el tope global
        // (`--timeout`) y el contador de vueltas sin progreso, que son los guardas correctos.
        //
        // ⚠ Y EN LAS PANTALLAS CON PASOS INTERNOS NO SE ESPERA LA URL, porque no cambia: `solicitar` pasa
        // del monto al teléfono y `personal-info` de los datos a la fecha de expedición en la misma
        // dirección, así que esta espera se cumplía entera — 60 s cada una, 120 de 276 en una corrida
        // medida el 2026-09-25. Ahí vale también que cambie lo que la pantalla pide llenar.
        if (!(await waitForChange(page, before, 60_000, beforeScreen ?? undefined))) await page.waitForTimeout(1_000);
    }
    return finish('trabado', `se pasó de ${MAX_STEPS} pantallas sin llegar al final`);
}

// ─── main ────────────────────────────────────────────────────────────────────────────────────────
const cases = parseCases();
console.log(`\n  CAMINAR · ${cases.length} caso(s) · motor ${ENGINE === 'browser' ? (process.env.JARVIS_CHROME === '1' ? `NAVEGADOR (tu Chrome, por Jarvis${(process.env.JARVIS_HANDS || process.env.JARVIS_MANOS) === '1' ? ' · los botones los tocás vos' : ''})` : 'NAVEGADOR (Chromium sin ventana)') : 'HTTP'} · ${flag('parallel') ? 'en paralelo' : 'en serie'} · front ${config.feBaseUrl} · target ${TARGET}`
    + ` · ${flag('close') ? 'hasta loan-approved' : 'hasta el listado'}${flag('manual') ? ' · identidad manual' : ''}\n`);

// ⚠ SIN LA VPN DE DEV, NINGÚN AMBIENTE QUE NO SEA LOCAL RESPONDE, y el síntoma no se parece a la causa:
// la corrida muere en su primer paso y la comprobación de BD dice «no llegó a crear ninguna solicitud».
// Se pregunta ANTES de hacer nada, porque es una resolución de nombres y cuesta milisegundos.
if (TARGET !== 'local') {
    const { vpnDev } = await import('../pkg/vpn.ts');
    const vpn = await vpnDev();
    if (!vpn.arriba) {
        console.log(`  ✗ ${vpn.detalle}\n     Prendé la VPN de dev y volvé a correr (o usá E2E_TARGET=local).\n`);
        process.exit(2);
    }
}

// Una perilla que cambia QUÉ prueba la corrida no puede estar invisible en el `.env` de otro repo.
const notice = docGenNotice(TARGET);
if (notice) console.log(`  ${notice}\n`);
for (const l of await wireLocal(TARGET)) console.log(`  ${l}\n`);
// El wizard local puede estar apagado: el guardián de Cockpit apaga un servidor suelto tras horas sin conexiones
// (cockpit/src-tauri/src/guard.rs). Si no escucha, se levanta acá, con el mismo arranque del panel.
if (TARGET === 'local') {
    const { listener, ensureWizard } = await import('../pkg/wizard-health.ts');
    if (!listener()) {
        console.log('  el wizard local (:5174) no estaba corriendo: lo levanto (bin/advisor pullman preboot)…\n');
        const r = await ensureWizard({});
        console.log(`  wizard: ${r.estado} · ${r.detalle}\n`);
    }
}

// ⚠ LA SESIÓN SE MIRA ANTES DE ARRANCAR, y esto es lo que el 2026-09-17 costó dos minutos a los
// golpes: el archivo estaba, así que la corrida cargó las cookies y salió a caminar; recién en la
// primera pantalla —40 s el primer caso, 54 s el segundo— el front la mandó al login. La causa estaba
// EN EL ARCHIVO todo el tiempo (la cookie `_at` había vencido hacía 170 min) y leerla cuesta 0 ms.
// Fallar acá no ahorra sólo tiempo: ahorra un diagnóstico, porque el mensaje nombra la cookie.
//
// ⚠ Y VA ANTES DEL BYPASS, no después. Puesto después, esta corrida registraba sus teléfonos y se
// iba por `process.exit` sin pasar por el `finally` que los limpia: dos teléfonos de prueba
// quedaban en la lista compartida por cada intento con la sesión vencida. Medido corriéndolo.
// Antes esto excluía `local`. La sesión de asesor hace falta en local IGUAL —el wizard la pide— y
// el pre-login funciona si el front está arriba, así que el chequeo vale para todos los targets.
if (FLOW === 'merchant') {
    let session = sessionHealth();

    // ⚠ SE RENUEVA SOLA, y el orden importa tanto como el hecho: el token de acceso vive ~4 minutos,
    // así que entre renovar y arrancar no puede haber una persona leyendo un mensaje y tipeando un
    // comando. Antes esto cortaba y pedía correr el pre-login a mano; en la práctica, para cuando
    // alguien lo hacía y volvía, la sesión nueva ya se estaba muriendo.
    //
    // ⚠ ABRE UNA VENTANA, y se avisa ANTES de abrirla: el Managed Login corta la automatización
    // headless por fingerprint (F-66), así que el pre-login va headed. Una ventana que aparece sola y
    // sin explicación se lee como que algo se rompió.
    //
    // `--no-warm` lo apaga, para quien no quiera una ventana en el medio.
    // ⚠ PRIMERO SIN CLAVE. Con el `_rt` vivo, la app renueva sola el `_at` en la primera petición
    // (`refreshSession`): sin ventana, sin credenciales y en un segundo. Sólo si eso no alcanza —el
    // refresh token revocado, o la sucursal de la sesión no es la pedida— se cae al login con ventana.
    // `repin` SIEMPRE: la sucursal viaja fijada en la sesión y el caso puede haber movido al asesor
    // (otro comercio, otra corrida). Acuñar un `_at` nuevo hace que la app la lea de nuevo, sin clave.
    if (session.renovable) {
        const rf = await refreshSession({ repin: true });
        console.log(rf.ok ? `  ✓ sesión de asesor ${rf.motivo}\n` : `  ⚠ no pude renovarla sin clave: ${rf.motivo}\n`);
        session = sessionHealth();
    }

    if (!session.sirve && !flag('no-warm')) {
        console.log(`  ⟳ la sesión de asesor no sirve (${session.motivo.split(' —')[0]}).`);
        console.log('     Renovándola: se va a abrir una ventana — el login de Cognito no se puede automatizar sin ella (F-66).\n');

        const renewed = await renewSession();
        if (renewed.ok) {
            console.log(`  ✓ sesión renovada · ${renewed.motivo}\n`);
            session = sessionHealth();
        } else {
            console.log(`  ⚠ no se pudo renovar sola: ${renewed.motivo}\n`);
        }
    }

    if (!session.sirve) {
        console.log(`  ✗ el canal de asesor pide sesión y la que hay no sirve.\n     ${howToRenewSession(session)}\n`);
        process.exit(2);
    }
    // Una sesión que vive 3 minutos pasa el chequeo y se muere a mitad de la tanda: se avisa, porque
    // ese fallo se lee igual que el otro y no tiene por qué. Y con el token durando ~4 minutos, esto
    // salta CASI SIEMPRE justo después de renovar: es correcto, y es el recordatorio de que en este
    // canal la tanda tiene que ser corta.
    if (session.minutos !== null && session.minutos < 15) {
        console.log(`  ⚠ ${session.motivo} — puede vencerse en plena tanda\n`);
    }
}

// Lo que ESTA corrida agregó al bypass, para sacar exactamente eso al terminar y no pisar a las demás.
let bypassSet: { agregados: string[]; comodin: boolean } | null = null;
// ⚠ NO depende de `--close`, y que lo hiciera costó una tarde. El OTP está en la pantalla 3: lo
// cruzan TODAS las corridas, también la corta que se detiene en el listado. Con el bypass atado a
// `--close`, esa corrida moría en el OTP con «Ocurrió un error inesperado» —el mensaje genérico del
// front— y la causa real (el teléfono no estaba en `qa_otp_bypass_phones`, así que el proveedor
// validaba de verdad y devolvía CODE_INVALID) sólo se veía en los logs del backend. Peor: como la
// corrida CON `--close` sí pasaba, el patrón parecía del comercio o de la entidad, y mandaba a
// buscar donde no era.
//
// ⚠ TAMBIÉN EN LOCAL (desde el 2026-12-15). Antes quedaba afuera porque ahí «el driver de OTP es falso y no mira el
// teléfono», y ya no es así: el `otp-validate` del onboarding sólo acepta el código (los últimos 4 dígitos) de un
// teléfono que esté en `qa_otp_bypass_phones`, y sólo con el modo QA prendido (`QA_MODE_ENABLED=true` en el `.env` de
// legacy-backend, `QaModeService`). La corrida moría en la pantalla 3 con «El código no es correcto». `dev/case.ts` ya
// lo registraba en local al cerrar.
if (process.env.E2E_OTP_ASK !== '1') {
    // `E2E_OTP_ASK=1` (`OTP_ASK=1`): el OTP es el REAL que recibe la persona, así que el teléfono NO va al bypass
    // —con bypass el backend no manda nada—. Lo pide `pkg/otp-ask.ts` en cada pantalla de OTP.
    // Los teléfonos se derivan del PAÍS de cada comercio, así que hay que resolver las sucursales
    // ANTES de poder registrarlos en el bypass. Un comercio que no resuelva cae a la forma colombiana:
    // ese caso va a fallar solo, con su propio mensaje, y no por culpa del bypass.
    const tels = await Promise.all(cases.map(async (c, i) => {
        const br = await findBranch(c.ref);
        // `--phone` fija el celular del caso (el mismo cliente otra vez): ése es el que tiene que quedar en el bypass.
        if (arg('phone')) return arg('phone');
        return br ? await merchantPhone(br.hash, i).catch(() => phoneOf(i)) : phoneOf(i);
    }));
    // ⚠ El aviso NOMBRA la causa, y eso no es cosmético: cuando el registro falla, la corrida no muere
    // acá — muere DOS pantallas después, en el OTP, con el mensaje genérico del front. El 2026-09-17 esa
    // distancia entre la causa y el síntoma costó nueve casos y un diagnóstico entero.
    const r = await registerBypass(tels).catch((e) => ({ ok: false as const, motivo: e instanceof Error ? e.message : String(e) }));
    if (r.ok) bypassSet = r.puesto;
    else console.log(`  ⚠ no se pudo ampliar \`qa_otp_bypass_phones\`, así que los OTP van a fallar: ${r.motivo}\n`);
}

const t0 = Date.now();
let results: Result[];
// UN navegador para toda la tanda; un CONTEXTO por caso (el perfil aislado = «otro cliente»).
const browser = ENGINE === 'browser' ? await openBrowser({ headed: flag('headed') }) : null;
const oneCase = (c: Case, i: number) => (ENGINE === 'browser' ? runBrowser(c, i, browser) : correr(c, i));
try {
    results = flag('parallel')
        ? await Promise.all(cases.map((c, i) => oneCase(c, i)))
        : await (async () => { const out: Result[] = []; for (let i = 0; i < cases.length; i++) out.push(await oneCase(cases[i], i)); return out; })();
} finally {
    await restoreBypass(bypassSet);
    if (browser) await browser.close().catch(() => {});
}

const icon: Record<Result['fin'], string> = { cerro: '✓', listo: '✓', trabado: '⚠', malo: '✗' };
for (const r of results) {
    console.log(`  ${icon[r.fin]} ${r.caso} · uReq ${r.ur ?? '—'} · tel ${r.tel} · doc ${r.doc} · ${r.pantallas} pantallas · ${(r.ms / 1000).toFixed(1)}s`);
    for (const l of r.lineas) console.log(l);
    console.log(`      ${r.fin === 'cerro' ? 'CERRÓ' : r.fin === 'listo' ? 'LISTÓ' : r.fin === 'malo' ? 'DESENLACE MALO' : 'NO cerró'}: ${r.motivo}`);
    /* ⚠ Y SI FALLÓ, decir si la causa del backend quedó registrada en alguna parte.
     * En local la respuesta suele ser NO: con `LOG_CHANNEL=loki` y Loki abajo el handler se traga su
     * propio fallo y el fallback a `storage/logs` no dispara. Medido el 2026-09-15: el último
     * `laravel.log` era de dos días antes, o sea que los errores de todas las corridas del día se
     * perdieron — incluido un 422 que hubo que ir a buscar con `curl`. Va acá y no en la cabecera
     * porque es cuando se va a buscar la causa; en una corrida que cierra no aporta. */
    if (r.fin === 'trabado' || r.fin === 'malo') {
        for (const l of await backendLogsNotice(TARGET, r.ur)) console.log(`      ${l}`);
    }
    console.log('');
}
// `--result-file <ruta>`: la tanda en JSON, para que otro runner (p. ej. `dev/vtex-run.ts`) siga desde acá sin leer el texto.
if (arg('result-file')) {
    const { writeFileSync } = await import('node:fs');
    writeFileSync(arg('result-file'), JSON.stringify(results.map(({ lineas: logLines, ...rest }) => rest), null, 2));
}
const closedOnes = results.filter((r) => r.fin === 'cerro' || r.fin === 'listo').length;
console.log(`  ${closedOnes}/${results.length} ${flag('close') ? 'cerraron' : 'listaron'} · ${((Date.now() - t0) / 1000).toFixed(1)}s`);

/* LO QUE LA CORRIDA LE HIZO A LA BASE, del registro directo de `pkg/db.ts`.
 *
 * ⚠ Es distinto del veredicto: una corrida puede decir «0/N cerraron» y haber dejado la base llena
 * —ya pasó tres veces (F-176, F-180)—, y repetirla entonces DUPLICA los datos. Contra una base
 * compartida eso es lo primero que hay que ver antes de volver a lanzar.
 * Y ve los DELETEs, que `dbops activity` admite que no puede ver porque reconstruye mirando filas
 * que existen. */
const lines = writeLines('  ');
if (lines.length) { console.log(''); for (const l of lines) console.log(l); }

// Ruta relativa al repo, igual que el resto de la evidencia del runner (`.runs/caminar-…`).
const dump = `.runs/escrituras-${new Date(t0).toISOString().slice(0, 19).replace(/[:T]/g, '')}.json`;
if (dumpWrites(dump)) console.log(`     detalle sentencia por sentencia → ${dump}`);

/* LA CORRIDA COMO ANOTACIÓN, con `MD=1`. Ver el porqué completo en `pkg/annotation.ts`: el tablero
 * parsea la evidencia de una anotación y deriva con QUÉ se comprobó, pero sólo si lo que se pega trae
 * el comando — y medido, el 86 % no lo trae. Emitirla es lo que hace que salga el comando en vez de
 * prosa.
 *
 * ⚠ SE IMPRIME AL FINAL Y SOLA, sin el resto del informe: el destino es un `Ctrl-C` hacia el `.md` de
 * una tarea, y mezclarla con las cien líneas de la corrida obliga a recortar a mano — que es
 * exactamente la fricción que hace que nadie la pegue. */
if (process.env.MD === '1' || (process.env.BLOCK || process.env.BLOQUE)) {
      const cerró = (r: Result) => r.fin === 'cerro' || r.fin === 'listo';
      const summary = `${closedOnes}/${results.length} ${flag('close') ? 'cerraron' : 'listaron'}`
            + ` en \`${TARGET}\` · motor ${ENGINE} · ${cases.length} caso(s)`
            + (flag('close') ? '' : ' (sin `CERRAR`: llega al listado, no al desenlace)') + '.';
      // Una línea por caso: qué se pidió y dónde terminó. El `uReq` va porque es la llave con la que
      // se sigue investigando (`harness-loki`, `harness-posthog` y la base entran por ahí), y el motivo porque «no cerró» sin el motivo
      // manda a repetir la corrida para volver a leerlo.
      const evidence = results.map((r) => {
            const where = cerró(r)
                  ? `cerró${r.estado !== null ? ` en estado ${r.estado}` : ''}`
                  : `NO cerró: ${r.motivo || 'sin motivo registrado'}`;
            return `${cerró(r) ? '✔' : '✘'} ${r.caso}${r.ur ? ` (uReq ${r.ur})` : ''} — ${r.pantallas} pantalla(s), ${where}`;
      });
      const { emit, cmdMake } = await import('../pkg/annotation.ts');
      emit(summary, cmdMake('harness-walk-wizard', TARGET, {
            CASES: arg('cases'), MERCHANT: arg('cases') ? '' : arg('merchant'), LENDER: arg('cases') ? '' : arg('lender'),
            AMOUNT: AMOUNT === 2000000 ? '' : AMOUNT, DOWN_PAYMENT: DOWN_PAYMENT, INSTALLMENTS: INSTALLMENTS ?? '',
            FLOW: FLOW === 'self-service' ? '' : FLOW, ENGINE: ENGINE === 'http' ? '' : ENGINE,
            PARALLEL: flag('parallel') ? 1 : '', CLOSE: flag('close') ? 1 : '', MANUAL: flag('manual') ? 1 : '',
      }), evidence);
}
// EL REGISTRO DE FALLAS (`pkg/failure-log.ts`), igual que el runner de casos: cada caso, verde o rojo, con la PUERTA y
// el motor como canal (el mismo comercio por la tienda y por el asesor son dos filas). Nunca cambia la salida.
await (async () => {
    const { appendCases, repoRef, repoPath } = await import('../pkg/failure-log.ts');
    const { cmdMake } = await import('../pkg/annotation.ts');
    const command = cmdMake('harness-walk-wizard', TARGET, {
        CASES: arg('cases'), MERCHANT: arg('cases') ? '' : arg('merchant'), LENDER: arg('cases') ? '' : arg('lender'),
        AMOUNT: AMOUNT === 2000000 ? '' : AMOUNT, DOWN_PAYMENT: DOWN_PAYMENT, INSTALLMENTS: INSTALLMENTS ?? '',
        FLOW: FLOW === 'self-service' ? '' : FLOW, ENGINE: ENGINE === 'http' ? '' : ENGINE,
        CLOSE: flag('close') ? 1 : '', MANUAL: flag('manual') ? 1 : '', LAMBDA: flag('lambda') ? 1 : '',
    });
    const lb = repoPath('legacy-backend');
    const base = { v: 1 as const, at: new Date().toISOString(), run: `${Date.now().toString(36)}-${process.pid}`,
        runner: 'walk' as const, target: TARGET, suite: null, canal: `${FLOW} · ${ENGINE}`, comando: command,
        backend: lb ? repoRef(lb) : null };
    appendCases(results.map((r) => {
        // `caso` es `<comercio>[:<entidad>]`, como se pidió en CASES.
        const [merchant, lender] = r.caso.split(':');
        const ok = r.fin === 'cerro' || r.fin === 'listo';
        return { ...base, caso: null, comercio: merchant, lender: lender ?? null, ur: r.ur, ok,
            detalle: ok ? null : `${r.fin}: ${r.motivo || 'sin motivo registrado'}`, desvios: [] };
    }));
})().catch(() => {});
console.log('');
// A dónde quiso salir el backend local mientras corría (el vigía, `pkg/egress.ts`).
const egress = await egressLines().catch(() => []);
if (egress.length) console.log(egress.map((l) => `  ${l}`).join('\n') + '\n');
await close();
process.exit(closedOnes === results.length ? 0 : 1);
