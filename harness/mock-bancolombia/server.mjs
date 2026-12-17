// Mock de la API de BANCOLOMBIA — los dos productos: BNPL (lender 68) y Consumo (lender 100).
//
// POR QUÉ EXISTE (2026-07-31):
//   En local `BANCOLOMBIA_HOST=https://bancolombia.fake` — un placeholder PUESTO A PROPÓSITO: nadie
//   espera que resuelva. Sin mock, los 8 pasos de BNPL y los 11 de Consumo mueren todos con
//   `cURL error 6: Could not resolve host`, el flujo nunca llega al estado 25 y el código de compra
//   no se puede ejercitar. Con esto el canal QR corre entero en local.
//
//   Dato que importa: el backend llega HASTA el DNS. O sea la credencial se desencripta bien, el
//   certificado se exporta y el JWT se firma — lo único que falta es alguien del otro lado.
//
// CONTRATO — leído de las Actions en origin/main, no inventado:
//   `app/Actions/Lenders/Bancolombia.php`          → OAuth2 `POST {AUTH_HOST}{AUTH_PREFIX}/oauth2/token`
//                                                    (form-encoded, client_credentials)
//   `app/Actions/Lenders/BancolombiaBnpl.php`      → 9 rutas bajo `{HOST}{BNPL_PREFIX}`
//   `app/Actions/Lenders/BancolombiaConsumerLoan.php` → 11 rutas bajo `{HOST}{CONSUMER_LOAN_PREFIX*}`
//                                                    (usa TRES prefijos distintos: base, -v1 y -v2)
//
// CÓMO RUTEA (y por qué así): **por la COLA del path, ignorando el prefijo**. Los prefijos salen de
//   variables de entorno (`BANCOLOMBIA_BNPL_PREFIX`, `…_CONSUMER_LOAN_PREFIX{,_V1,_V2}`) y el mock no
//   tiene por qué conocerlos: matchear el sufijo lo hace inmune a que cambien. Ojo con el ORDEN:
//   `/disbursements/confirm` tiene que evaluarse antes que `/disbursements`.
//
// LOS DOS STRINGS QUE SELLAN EL ESTADO 25 (el desenlace del canal Corbeta):
//   · BNPL:    `data.status = "PENDIENTE DESEMBOLSO"`   → `BancolombiaBnplController.php:1395`
//   · Consumo: `data.payment.status = "pendiente"`      → `BancolombiaLoanController.php:1796`
//   En los dos casos el controller ADEMÁS exige que el allied esté en `Setting('corbeta_allieds')`.
//   Cambiá esos strings con el control de abajo y podés ejercitar la rama NO-Corbeta.
//
// EL `bnplTransactionId` ROUND-TRIPPEA: se mintea en `/auth/provide-authentication` y, si el backend
//   lo manda de vuelta en un paso posterior, se ECHOA tal cual. Si no round-trippeara, el controller
//   escribiría basura en `lender_integration_flows` y los pasos siguientes fallarían por una razón que
//   no es la del flujo.
//
// LAS RESPUESTAS SON UN SUPERSET a propósito: los controllers leen con `data_get`, así que una clave
//   de más es inocua y una de menos es un 500. Cuando dos productos comparten cola de path
//   (`/terms/retrieve` existe en BNPL y en Consumo-v2) se devuelve una respuesta que sirve a los dos.
//
// APUNTÁ EL BACKEND (legacy-backend/.env) — Docker, así que NO es localhost, y va por HTTP:
//   BANCOLOMBIA_HOST=http://host.docker.internal:8104
//   BANCOLOMBIA_AUTH_HOST=http://host.docker.internal:8104
//
// USO:  node mock-bancolombia/server.mjs   (o  bin/mock-bancolombia start)
//   env: MOCK_BC_PORT (8104) · MOCK_BC_FAIL=1 → todo responde 500 SP500
// CONTROL en caliente:
//   GET  /                              → estado + escenario + últimas llamadas
//   POST /_control/escenario  {hasQuota?, balance?, bnplStatus?, consumoStatus?, errorCode?}
//   POST /_control/reset

// ⚠ EN LOS ÉXITOS NO VA LA CLAVE `errors` — NI VACÍA.
//   El controller decide con `if (isset($quotaResponse['errors']))` (BancolombiaBnplController, bloque de
//   retrieve-quota): un `"errors": []` **está set**, así que un array vacío se lee como ERROR y sale
//   `BNPL001 error retrieving quota` con la respuesta feliz en la mano. Costó una corrida entera.
//   (De paso: es una trampa latente de la integración real, no sólo del mock — si el banco algún día
//   devuelve `errors: []` en un éxito, el flujo se cae igual.)

import http from 'node:http';
import { createVerify, randomUUID, randomBytes, X509Certificate } from 'node:crypto';
import { statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Huella del CÓDIGO que este proceso tiene en memoria. `bin/mock-bancolombia start` la compara con el
 *  archivo en disco: si editás el mock y el proceso viejo sigue vivo, `start` decía «ya arriba» y seguía
 *  sirviendo la versión anterior — el arreglo no se aplicaba y nada lo avisaba. */
const CODE = Math.floor(statSync(fileURLToPath(import.meta.url)).mtimeMs / 1000);

const PORT = Number(process.env.MOCK_BC_PORT || 8104);
// El mock NO lee la base, así que no conoce la credencial. Si se le DICE cuál es el secreto que debe
// aceptar, reproduce el 401 que el banco devuelve ante uno equivocado; si no se le dice, sólo exige que
// la cabecera venga. Se declara antes que nada porque `gatewaySecurity` lo consulta.
const EXPECTED_SECRET = process.env.MOCK_BC_CLIENT_SECRET || null;
const FAIL = process.env.MOCK_BC_FAIL === '1';
const log = (...a) => console.log(new Date().toISOString(), ...a);

/** Escenario en caliente. Los defaults son el CAMINO HAPPY del canal Corbeta. */
const esc = {
    hasQuota: true,
    balance: 5_000_000,
    bnplStatus: 'PENDIENTE DESEMBOLSO',   // sella estado 25 en BNPL
    consumoStatus: 'pendiente',           // sella estado 25 en Consumo
    errorCode: null,                      // ej. 'BP40920507' (sin cupo) o 'BP20790'
    // ⚠ DÓNDE falla, y no es un detalle: sin esto el `errorCode` aplica a TODAS las rutas, y lo PRIMERO
    // que hace el canal QR es la compuerta de pre-aprobación → cualquier falla global termina en
    // `no-preapproved` y **nunca** se alcanzan las pantallas de error de más adelante. Verificado: tanto
    // `errorCode: 'BP20790'` como `MOCK_BC_FAIL=1` daban `no-preapproved`, no `business-error` (F-90).
    // Con `errorEn` el error se dispara sólo cuando el path contiene ese texto
    // (ej. 'origination', 'retrieve-quota', 'purchase-intention'). `null` = todas, como antes.
    errorEn: null,
    // QUÉ PRODUCT RESUELVE EL OTP. No es cosmético: `PreApprovedLenderService::validateBancolombiaPreapprove`
    // consulta las DOS compuertas y decide con un match (verificado):
    //   BNPL     → `validateQuota` (monto 100.000, lender 68) con `data.validate === true`
    //   Consumo  → `validate`      (monto 1.000.000, lender 100) con `data.validate === 'Success'`
    //              ('Pending' → pendiente · 409 BP40920507 → no habilitado)
    //   hasBnpl && (hasConsumer||pending) → PLS003 multiproducto (arranca en BNPL, lender 68)
    //   hasBnpl → PLS001 · hasConsumer → PLS002 (lender 100) · pending → PLS004 · nada → PLS005
    // Por eso, para ver las pantallas de CONSUMER hay que apagar la compuerta de BNPL: con las dos
    // prendidas el recorrido arranca siempre en BNPL y las 11 pantallas de Consumo no se alcanzan.
    producto: 'ambos',                    // ambos | bnpl | consumo | pendiente | ninguno
};
/** ¿Contesta la compuerta de este producto que sí hay cupo? */
const enabledIt = (p) => esc.producto === 'ambos' || esc.producto === p;
/** La cuenta del cliente, como SUPERSET de nombres. El controller de `list-accounts-and-quota` lee
 *  `['id']` (verificado: sin esa clave tira `Undefined array key "id"` → BNPL999), y otros consumidores
 *  usan `accountId`/`accountNumber`. Se mandan todos: una clave de más es inocua, una de menos es un 500. */
const ACCOUNT = {
    // ⚠ `id` va NUMÉRICO. El front valida cada cuenta con `BnplAccountSchema` = `{ id: z.number(),
    // type: z.string(), number: z.string() }` (bnpl-api.schema.ts:3): con `id: '1'` zod rechaza la
    // respuesta COMPLETA, el UC devuelve `success:false` y `loan-info` muestra «Error al cargar la
    // información» sin nombrar el campo. El backend es más laxo —sólo exige que la clave exista— así que
    // el número le sirve igual. Cuando el front y el backend piden tipos distintos, gana el más estricto.
    id: 1, accountId: '1',
    // Los valores son los MISMOS que el backend le manda al banco fuera de producción
    // (`selectAccount`: id '1' · type CUENTA_DE_AHORRO · number 9220), para que la cuenta que ve el
    // cliente sea la misma en todas las pantallas del recorrido.
    accountNumber: '9220', maskedAccountNumber: '****9220', number: '9220',
    accountType: 'CUENTA_DE_AHORRO', type: 'CUENTA_DE_AHORRO',
    balance: 5_000_000, name: 'Ahorros ****9220',
};
/** Comisión del banco por la compra. Valor arbitrario: el front la MUESTRA (`commission` / `userCommission`
 *  son `z.number()`) y nadie compara contra un esperado. */
const COMMISSION = 5_000;
/** Cuotas del BNPL. «Compra y paga después» es un pago diferido: una sola cuota, a 30 días. */
const BNPL_INSTALLMENTS = 1;
/** Fecha de la cuota `i` (0-based), un mes por cuota desde una BASE FIJA. Fija a propósito: el front sólo
 *  la muestra como string, y una fecha estable hace comparables las corridas de la suite de
 *  caracterización (con "hoy + n meses" el screenshot cambiaría cada día). */
const installmentDate = (i) => {
    const d = new Date(Date.UTC(2026, 7, 15));       // 2026-08-15
    d.setUTCMonth(d.getUTCMonth() + i);
    return d.toISOString().slice(0, 10);
};
const calls = [];
// códigos emitidos por `generateBillingCode`, para que `retrieve-order-details` pueda contestarlos
const emitted = new Map();
let txId = null;          // el bnplTransactionId vigente (BNPL)
let sessionToken = null;  // el sessionToken vigente (Consumo)
let validateKey = null;   // el customerValidateKey vigente (Consumo)
const newSessionToken = () => `mock-session-${randomBytes(16).toString('hex')}`;
const newValidateKey = () => `mock-validate-key-${randomBytes(48).toString('base64url')}`;
/** A dónde vuelve el cliente después de "autenticarse" en el banco. Lo REGISTRA el harness (ver
 *  `/_control/retorno`), porque deducirlo del `document.referrer` no funciona: el wizard (:5174) y este
 *  mock (:8104) son ORÍGENES DISTINTOS y la política default del browser
 *  (`strict-origin-when-cross-origin`) recorta el referrer a `http://localhost:5174/` — sin path. Con eso
 *  la transformación /start/ → /loan-info/ no aplicaba, el regreso caía en `/`, y `/` → `/merchant` →
 *  **`/login`**: el cliente terminaba en el login de ASESOR en un canal autoasistido. */
let returnValue = null;

const json = (res, code, body) => {
    res.writeHead(code, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
};
const read = (req) => new Promise((ok) => {
    let raw = '';
    req.on('data', (d) => { raw += d; if (raw.length > 2e6) req.destroy(); });
    req.on('end', () => ok(raw));
});
const parse = (raw, ct = '') => {
    if (!raw) return {};
    if (ct.includes('form-urlencoded')) return Object.fromEntries(new URLSearchParams(raw));
    try { return JSON.parse(raw); } catch { return { raw: raw.slice(0, 200) }; }
};
/** Sobre de error del banco: el código va en `errors[0].code` (los controllers lo leen con data_get). */
const err = (res, status, code, detail) => json(res, status, {
    meta: { _messageId: randomUUID(), _requestDateTime: new Date().toISOString() },
    status, title: 'Error', errors: [{ code, detail }],
});
/** Busca el transactionId en el body, en cualquiera de las formas en que el backend lo manda. */
const bodyTx = (b) => b?.data?.security?.transactionId ?? b?.transactionId ?? b?.bnplTransactionId
    ?? b?.data?.info?.bnplTransactionId ?? null;

// ── LA SEGURIDAD DEL GATEWAY, COMO LA DEVOLVIÓ EL BANCO ───────────────────────────────────────────
// Esto NO sale del OpenAPI: sale de las 20 respuestas MEDIDAS contra `gw-sandbox-qa` el 2026-08-04 y
// congeladas en `dev/sandbox-bancolombia.ts`. Se reproduce acá porque ese script hoy **no se puede
// correr**: desde la red de Creditop el WAF (Imperva) devuelve 503 a todo, incluido `HEAD /health`
// pelado, así que el único oráculo que podía contradecirnos quedó fuera de alcance (F-226).
//
// QUÉ SE REPRODUCE Y QUÉ NO — la distinción es lo que hace que esto valga:
//
//   ✔ SÍ, porque es el GATEWAY (APIC) y va a comportarse igual en Development, Testing y producción:
//       · `Client-Secret` equivocado ................ 401
//       · sin `json-web-token` ...................... 403 SA403
//       · JWT ilegible, SIGNED CON OTRA LLAVE o vencido  403 SA403
//       · sin `x-client-certificate` ................ 400 SA500  (sí, 400 con código SA500)
//       · sin `message-id`, o `message-id` que no es UUID v4  400 SA400
//       · `HEAD /health` sin cabeceras .............. 401 · con Client-Id **y** Client-Secret → 200
//
//   ✘ NO, porque es el DISPATCHER del catálogo `Sandbox` (Microcks) y no el banco:
//       · los `billingCode` enlatados (`6cc5078c…`) — acá el código es determinista por transactionId
//       · el 409 `BP12700001`, que es su `DefaultResponse` («no te conozco»), no un conflicto de negocio
//       · el `SA409` de `retrieve-order-details`, que sólo dice que ese catálogo no tiene backend
//     Copiar estos TRES haría el mock MENOS parecido a la realidad, no más. Si alguien cruza el mock
//     contra el sandbox y «corrige» estas diferencias, las está rompiendo.
//
// POR QUÉ IMPORTA QUE VERIFIQUE LA FIRMA DE VERDAD. Que el gateway rechace un JWT firmado con otra
// llave (403) prueba que valida la firma contra NUESTRO certificado. Verificarla acá es lo único que
// puede atrapar en local una regresión de `Bancolombia::generateJsonWebToken` — cambiar el algoritmo,
// romper el base64url, firmar con la llave de otra credencial. Antes eso sólo lo veía el sandbox.
//
// ⚠ NO HAY PERILLA PARA APAGAR ESTO, a propósito. Este archivo ya tiene el precedente escrito unos
// renglones más arriba: el `type` con valor `-` se agregó porque el mock era MÁS PERMISIVO que el
// banco en un campo, y por eso el recorrido cerraba en verde en local y moría en producción.
//
// ⚠ LO QUE NO ESTÁ MEDIDO ES EL ORDEN. Cada caso del sandbox varía UNA sola cosa, así que con dos
// cabeceras mal a la vez no sabemos cuál gana. Acá se evalúa autenticación (401) → certificado →
// firma (403) → `message-id` → cuerpo, que es el orden convencional de un gateway, no un hecho.

/** Rearma el PEM que viaja en `x-client-certificate`: `getCertificateBase64` manda los saltos de línea
 *  como ESPACIOS, y los marcadores («BEGIN CERTIFICATE») también llevan espacios — por eso se extrae el
 *  cuerpo entre marcadores y se reenvuelve, en vez de deshacer el reemplazo. */
const headerCertificate = (value) => {
    const m = /-----BEGIN CERTIFICATE-----([\s\S]*?)-----END CERTIFICATE-----/.exec(value || '');
    if (!m) return null;
    const reqBody = m[1].replace(/\s+/g, '');
    if (!reqBody) return null;
    try {
        return new X509Certificate(
            `-----BEGIN CERTIFICATE-----\n${reqBody.match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`,
        );
    } catch { return null; }
};

const desB64url = (s) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

/** ¿El JWT está firmado con la llave del certificado que vino en la misma petición, y sigue vigente? */
const validSignature = (token, cert) => {
    const parts = String(token).split('.');
    if (parts.length !== 3) return false;
    const [h, p, f] = parts;
    try {
        if (JSON.parse(desB64url(h).toString()).alg !== 'RS256') return false;
        const payload = JSON.parse(desB64url(p).toString());
        if (typeof payload.exp === 'number' && payload.exp <= Math.floor(Date.now() / 1000)) return false;
        return createVerify('RSA-SHA256').update(`${h}.${p}`).verify(cert.publicKey, desB64url(f));
    } catch { return false; }
};

/** Los 5 headers del contrato del billing code. Devuelve `null` si pasa, o el error que dio el banco. */
const gatewaySecurity = (req) => {
    const h = (n) => req.headers[n];

    if (!h('client-id') || !h('client-secret')) return { status: 401, detail: 'falta Client-Id o Client-Secret' };
    if (EXPECTED_SECRET && h('client-secret') !== EXPECTED_SECRET) {
        return { status: 401, detail: 'Client-Secret incorrecto' };
    }

    if (!h('x-client-certificate')) return { status: 400, code: 'SA500', detail: 'falta x-client-certificate' };
    const cert = headerCertificate(h('x-client-certificate'));
    if (!cert) return { status: 400, code: 'SA500', detail: 'x-client-certificate no es un PEM legible' };

    if (!h('json-web-token')) return { status: 403, code: 'SA403', detail: 'falta json-web-token' };
    if (!validSignature(h('json-web-token'), cert)) {
        return { status: 403, code: 'SA403',
            detail: 'json-web-token inválido: ilegible, vencido, o no firmado con la llave de ESE certificado'
                + ' — mirá generateJsonWebToken, no el mock' };
    }

    const mid = h('message-id');
    if (!mid) return { status: 400, code: 'SA400', detail: 'falta message-id' };
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(mid)) {
        return { status: 400, code: 'SA400', detail: `message-id no es UUID v4: ${mid} (¿orderedUuid?)` };
    }
    return null;
};

const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const raw = req.method === 'POST' ? await read(req) : '';
    const body = parse(raw, req.headers['content-type'] || '');

    if (path === '/' && req.method === 'GET') {
        return json(res, 200, { mock: 'bancolombia', puerto: PORT, fail: FAIL, codigo: CODE, escenario: esc, transactionId: txId, retorno: returnValue, llamadas: calls.slice(-25) });
    }
    if (path === '/_control/reset') { calls.length = 0; txId = null; sessionToken = null; validateKey = null; returnValue = null; log('control: reset'); return json(res, 200, { ok: true }); }
    // El harness registra acá a dónde volver: él SÍ conoce el `encryptCode` (lo ve en la URL
    // `/bancolombia/{tipo}/start/{code}` del wizard) y el producto. Sin esto el regreso es adivinanza.
    if (path === '/_control/retorno') {
        returnValue = typeof body.url === 'string' && body.url ? body.url : null;
        log(`control: retorno ${returnValue ?? '(limpio)'}`);
        return json(res, 200, { ok: true, retorno: returnValue });
    }
    if (path === '/_control/escenario') {
        for (const k of Object.keys(esc)) if (body[k] !== undefined) esc[k] = body[k];
        log(`control: escenario ${JSON.stringify(esc)}`);
        return json(res, 200, { ok: true, escenario: esc });
    }

    // ── EL TIPO DE DOCUMENT ──────────────────────────────────────────────────────────────────────
    // El banco valida `type` contra SU lista y contesta `SA400` con este texto exacto ante cualquier
    // valor que no reconozca. Medido en producción el 2026-09-09 (fila `logs.id=12141701`, uReq 552082):
    //
    //     request  {"data":{"customer":{"identification":{"type":"-","number":"1014257745"}},…}}
    //     response 400 · {"code":"SA400","detail":"El valor del parámetro type no hace parte de los
    //                     valores válidos"}
    //
    // El `-` es el centinela con que nace la ficha temporal (`TemporalUserConstants`), y el builder del
    // payload lo manda CRUDO (`ApiBancolombiaLoanRequestBuilder`, op `validate`). Sin esta guarda el mock
    // era más permisivo que el banco en este campo, así que el recorrido cerraba en verde en local y
    // moría en producción — que es exactamente lo que pasó.
    //
    // ⚠ Es una lista de lo CONOCIDO-MALO, no de lo conocido-bueno: la lista blanca real del banco no está
    // documentada de nuestro lado. Se rechaza SÓLO lo que medimos rechazado.
    //
    // Y el campo AUSENTE no se rechaza, a propósito: nunca lo medimos. El banco probablemente lo exija,
    // pero afirmarlo acá sería inventar — y además rompería `npm run contrato:bancolombia`, que sondea
    // los endpoints con un sobre mínimo para validar la forma de la respuesta contra los esquemas zod
    // del front. Un mock que rechaza lo que no midió deja de ser un oráculo y pasa a ser una opinión.
    // Si algún día se conoce el catálogo del banco, esto pasa a ser una lista blanca.
    const TYPES_THE_BANK_REJECTS = ['-'];
    const invalidType = (t) => typeof t === 'string' && TYPES_THE_BANK_REJECTS.includes(t.trim());
    const errType = (t) => err(res, 400, 'SA400',
        'El valor del parámetro type no hace parte de los valores válidos'
        + ` (recibido: ${JSON.stringify(t)})`);

    // ── el contrato ───────────────────────────────────────────────────────────────────────────────
    const tail = (s) => path.endsWith(s);
    calls.push({ at: new Date().toISOString(), path, tx: bodyTx(body) });
    log(`${req.method} ${path}`);

    if (FAIL) return err(res, 500, 'SP500', 'Error interno (MOCK_BC_FAIL=1)');
    if (esc.errorCode && (!esc.errorEn || path.includes(esc.errorEn))) {
        return err(res, 409, esc.errorCode, `Error forzado por escenario del mock${esc.errorEn ? ` (sólo en *${esc.errorEn}*)` : ''}`);
    }

    // ── CÓDIGO DE COMPRA EN CAJA (servicio nuevo · reemplaza la API de Fondos de Corbeta) ─────────
    // Contrato leído del OpenAPI del banco (`api_in-store-billing-code-code-management.yaml`), no
    // inventado: el request va ANIDADO en `data.security` + `data.customer.contactInformation`, y la
    // respuesta pone el código en `data.billingCode` (1-30). Se valida acá lo mismo que valida el banco
    // —el sobre y los 5 headers— para que un sobre plano NO pase en local y sí falle contra el banco.
    // El 409 BP21000 no necesita código propio: `?errorCode=BP21000&errorEn=generateBillingCode`.
// ── LA SONDA DE CONECTIVIDAD ──────────────────────────────────────────────────────────────────
    // ⚠ HASTA HOY ESTA RUTA NO EXISTÍA ACÁ, y el efecto era el peor posible: caía en el catch-all, que
    // contesta `200 {"data":{"status":"OK"}}`, así que `BancolombiaBillingCode::health()` devolvía
    // **`true` siempre** en local — con la credencial equivocada, con el host mal puesto, con el mock
    // abajo no (ahí no resuelve) pero con cualquier ruta escrita mal, sí. Una sonda que sólo sabe
    // contestar que sí es peor que no tenerla, y local es justo donde alguien la probaría.
    //
    // Lo medido el 2026-08-04: pelada → 401 · sólo `Client-Id` → 401 · con Client-Id **y**
    // Client-Secret → 200. El contrato del banco declara `HEAD /health` SIN parámetros y en eso miente;
    // por eso la primera versión del método daba `false` con el servicio sano.
    //
    // Deliberadamente NO exige el JWT ni el certificado: si los exigiera, una firma mala haría fallar la
    // sonda y se perdería la discriminación que la justifica (lo dice su propio docblock).
    if (tail('/health') && (req.method === 'HEAD' || req.method === 'GET')) {
        const authenticated = req.headers['client-id'] && req.headers['client-secret']
            && (!EXPECTED_SECRET || req.headers['client-secret'] === EXPECTED_SECRET);
        if (req.method === 'HEAD') {
            res.writeHead(authenticated ? 200 : 401, { 'content-type': 'application/json' });
            return res.end();
        }
        return authenticated
            ? json(res, 200, { data: { status: 'UP' } })
            : err(res, 401, undefined, 'falta Client-Id o Client-Secret');
    }

    if (tail('/generateBillingCode') && req.method === 'POST') {
        // Antes acá los cinco headers faltantes daban TODOS `400 SA400`. El banco los distingue —401,
        // 403 SA403 y 400 SA500 según cuál falle— y esa distinción es la que usa `health()` para separar
        // «el canal está mal» de «mi firma está mal». Ver `gatewaySecurity`.
        const bad = gatewaySecurity(req);
        if (bad) return err(res, bad.status, bad.code, bad.detail);

        const tx = body?.data?.security?.transactionId;
        const ci = body?.data?.customer?.contactInformation;
        if (!tx || !ci) {
            return err(res, 400, 'SA400',
                'el request no está anidado: se espera data.security.transactionId + data.customer.contactInformation');
        }
        for (const [field, min, max] of [['address', 1, 20], ['cityCode', 5, 20], ['departmentCode', 2, 20]]) {
            const v = ci[field];
            if (typeof v !== 'string' || v.length < min || v.length > max) {
                return err(res, 400, 'SA400', `${field} inválido (${min}-${max}): ${JSON.stringify(v)}`);
            }
        }

        // determinista por transactionId: dos llamadas con el mismo tx dan el mismo código, como el banco
        const code = [...tx].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 0xffffffff, 7)
            .toString(16).padStart(8, '0').repeat(3).slice(0, 20);
        emitted.set(code, { tx, ...ci, at: new Date().toISOString() });
        return json(res, 200, { data: { billingCode: code } });
    }

    if (tail('/retrieve-order-details') && req.method === 'GET') {
        // Los mismos 5 headers que el POST: `BancolombiaBillingCode::billingHeaders` los arma una sola
        // vez y los usa en los dos métodos.
        const badGet = gatewaySecurity(req);
        if (badGet) return err(res, badGet.status, badGet.code, badGet.detail);

        const code = url.searchParams.get('billingCode');
        const order = emitted.get(code);
        if (!order) return err(res, 404, 'BP40421052', `sin orden para billingCode ${code}`);

        return json(res, 200, { data: { orderInformation: {
            invoiceId: `MOCK-${code.slice(0, 8)}`,
            billingCode: code,
            // `billingStatus` NO es enum en el schema (string 35): el mock lo deja configurable para
            // poder ejercitar el camino "todavía no facturada" sin tocar código.
            billingStatus: esc.billingStatus || 'INVOICED',
            totalAmount: 1500000.99,
            createDateTime: order.at,
        } } });
    }

    // ── PÁGINA de autenticación simulada del banco ────────────────────────────────────────────────
    // El flujo de Consumo manda al cliente a autenticarse en Bancolombia (clave dinámica) y vuelve con un
    // `code`. Sin una página real acá, el front navega a un JSON y el recorrido visual muere. Mismo patrón
    // que `mock-bank/index.html` para los otros lenders: no simula la seguridad, simula el REGRESO.
    // ⚠ LAS DOS PATHS, porque cada producto manda a la suya: BNPL devuelve `data.url` →
    // `/_login-simulado` (login del banco) y Consumo devuelve `data.security.urlAuthenticate` →
    // `/_autenticacion` (clave dinámica). Servir sólo una dejaba a la otra cayendo en el catch-all, que
    // responde `{"data":{"status":"OK"}}` — y el cliente veía ESE JSON crudo en el navegador en vez de una
    // pantalla. Es el mismo bug con dos nombres, así que las dos apuntan a la misma página.
    if ((tail('/_autenticacion') || tail('/_login-simulado')) && req.method === 'GET') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        return res.end(`<!doctype html><meta charset=utf-8><title>Bancolombia · autenticación simulada</title>
<style>body{font:16px/1.5 system-ui;margin:0;display:grid;place-items:center;height:100vh;background:#111;color:#eee}
.c{max-width:24rem;text-align:center;padding:2rem}b{color:#ffd400}
button{font:inherit;padding:.7rem 1.4rem;border:0;border-radius:.5rem;background:#ffd400;color:#111;cursor:pointer}</style>
<div class=c><h1>Autenticación Bancolombia</h1>
<p>Autenticación <b>simulada</b> de Bancolombia (mock del harness). No valida nada: reproduce el REGRESO al
flujo con el <code>code</code> que el wizard espera.</p>
<button onclick="volver()">Autenticarme y volver</button>
<p style="opacity:.6;font-size:.8rem" id=d></p></div>
<script>
  // A DÓNDE VOLVER. El wizard espera el regreso en LOAN-INFO con el code en la query (su loader lo exige
  // y tira 400 sin él); volver a /start/ sería un loop, porque start es justamente quien redirige al banco.
  //
  // ⚠ NO se deduce del referrer. El wizard (:5174) y este mock (:8104) son orígenes distintos, y la
  // política default del browser (strict-origin-when-cross-origin) manda SÓLO el origen: el referrer llega
  // como "http://localhost:5174/", sin path. La transformación /start/ -> /loan-info/ no encontraba nada,
  // el destino quedaba en "/", y "/" redirige a /merchant y de ahí a /login: el cliente terminaba en el
  // login de ASESOR dentro de un canal autoasistido. Por eso manda el retorno que REGISTRA el harness
  // (POST /_control/retorno) y el referrer queda sólo como respaldo, y únicamente si trae /start/.
  // (Sin backticks a propósito: este script vive DENTRO de un template literal del server y un backtick
  //  acá lo termina — ya rompió el mock una vez.)
  const fijo = ${JSON.stringify(returnValue)};
  const delReferrer = () => {
    const ref = document.referrer;
    if (!ref || !ref.includes('/start/')) return null;   // sin path útil no se inventa un destino
    const u = new URL(ref);
    u.pathname = u.pathname.replace('/start/', '/loan-info/');
    u.searchParams.set('code', 'mock-auth-code');
    return u.toString();
  };
  const d = fijo || delReferrer();
  document.getElementById('d').textContent = d
    ? 'volverá a: ' + d
    : 'no hay retorno registrado: entrá por el flujo del wizard (el harness lo registra al pasar por /start/)';
  function volver() {
    if (!d) return alert('No hay retorno registrado. Entrá por el flujo del wizard: el harness lo registra al pasar por /start/. Abrir esta URL a mano no alcanza.');
    location.href = d;
  }
</script>`);
    }

    // OAuth2 (form-encoded). El caller lee token_type/expires_in/scope y usa el access_token.
    if (tail('/oauth2/token')) {
        return json(res, 200, {
            access_token: `mock-bc-${randomBytes(12).toString('hex')}`,
            token_type: 'Bearer', expires_in: 3600, scope: body.scope ?? 'mock',
        });
    }

    // ── BNPL ──────────────────────────────────────────────────────────────────────────────────────
    // provide-authentication / session: acá NACE el bnplTransactionId — el único insumo que después
    // Bancolombia exige para emitir el código de compra (`data.security.transactionId`).
    if (tail('/auth/provide-authentication') || tail('/auth/session')) {
        txId = bodyTx(body) ?? txId ?? randomUUID();
        return json(res, 200, {
            data: {
                info: { bnplTransactionId: txId, status: 'OK' },
                security: { transactionId: txId },
                url: `http://localhost:${PORT}/_login-simulado?tx=${txId}`,
            },
        });
    }
    if (tail('/credit-quota-information/retrieve-quota')) {
        txId = bodyTx(body) ?? txId ?? randomUUID();
        return json(res, 200, {
            data: {
                hasQuota: esc.hasQuota, balance: esc.balance, availableQuota: esc.balance,
                info: { bnplTransactionId: txId }, security: { transactionId: txId },
                // El backend hace PASSTHROUGH de este `data` (`'retrieve_quota' => $quotaResponse['data']`),
                // así que las claves de acá las valida el front con `BnplRetrieveQuotaPayloadSchema`:
                // signatureMethod + balance + commission + account.accounts[]. Faltando UNA, zod tumba la
                // respuesta entera y la pantalla dice sólo «Error al cargar la información».
                signatureMethod: 'DYNAMIC_KEY',   // el front lo arrastra, no lo compara con nada
                commission: COMMISSION,
                // ⚠ LAS CUENTAS VAN ANIDADAS EN `account.accounts` — no basta con la lista plana.
                // `list-accounts-and-quota` relee el paso `retrieve_quota` que quedó guardado en
                // `lender_integration_flows` y corta con `!isset($retrieveQuota['account']['accounts'])`
                // → `BNPL010 retrieve quota missing or invalid`. La lista plana se deja además por si
                // algún consumidor la lee así (superset a propósito).
                account: {
                    accounts: [ACCOUNT],
                },
                accounts: [ACCOUNT],
            },
        });
    }
    // COMPUERTA DE BNPL. Dos consumidores: el LISTADO (`validatePreApproveLender` → `validateQuota`, que
    // sólo mira `data.hasQuota`) y la DECISIÓN DE PRODUCT del canal QR, que exige `data.validate === true`
    // (`PreApprovedLenderService::validateBancolombiaPreapprove`). Se responde a los dos.
    if (tail('/prospect-validation/validate-quota')) {
        // Mismo campo, otro sobre (acá va plano en `data`). ⚠ En local esta guarda casi nunca dispara:
        // `legacy-application/app/Actions/Lenders/BancolombiaBnpl.php:707` manda
        // `app()->environment() === 'production' ? $user->document_type : 'CC'`, así que fuera de
        // producción siempre viaja `CC`. Se valida igual para que el día que ese ternario se quite —o
        // que otro consumidor mande el tipo real— el mock no vuelva a tapar el problema.
        const bnplType = body?.data?.documentType;
        if (invalidType(bnplType)) return errType(bnplType);

        const ok = esc.hasQuota && enabledIt('bnpl');
        return json(res, 200, { data: { hasQuota: ok, validate: ok, balance: esc.balance } });
    }
    if (tail('/payments/select-account')) {
        // El front exige `select_account.account.{id,type,number}` con **id STRING**
        // (`BnplSelectAccountPayloadSchema`) — al revés que en el listado de cuentas, donde el id es número.
        // Se devuelve por ECO de lo que mandó el backend: fuera de producción manda fijo
        // `{id:'1', type:'CUENTA_DE_AHORRO', number:'9220'}` (BancolombiaBnpl.php::selectAccount), así que
        // el eco es lo más fiel y además mantiene la cuenta idéntica en todas las pantallas.
        const requested = body?.data?.account ?? {};
        return json(res, 200, {
            data: {
                selected: true, status: 'OK',
                account: {
                    id: String(requested.id ?? ACCOUNT.accountId),
                    type: String(requested.type ?? ACCOUNT.type),
                    number: String(requested.number ?? ACCOUNT.number),
                },
                accountId: String(requested.id ?? ACCOUNT.accountId),
                info: { bnplTransactionId: txId },
            },
        });
    }
    if (tail('/payments/purchase-intention')) {
        // El front valida esto con `BnplListAccountsQuotaPayloadSchema.purchase`: userCommission +
        // numberInstallments + installments[] con {installmentValue, installmentFee: array,
        // installmentTotal, paymentDate}. Sin el plan de cuotas la pantalla del resumen no carga.
        const total = Number(body?.data?.totalPrice ?? body?.data?.amount ?? esc.balance) || esc.balance;
        const installments = Number(body?.data?.numberInstallments) || BNPL_INSTALLMENTS;
        const value = Math.round(total / installments);
        const installmentsList = Array.from({ length: installments }, (_, i) => ({
            installmentNumber: i + 1,
            installmentValue: value,
            installmentFee: [],                       // z.array(z.unknown()): puede ir vacío, no ausente
            installmentTotal: value + Math.round(COMMISSION / installments),
            paymentDate: installmentDate(i),
        }));
        return json(res, 200, {
            data: {
                purchaseId: randomUUID(), status: 'OK',
                userCommission: COMMISSION,
                numberInstallments: installments,
                installments: installmentsList,
                totalPrice: total,
                info: { bnplTransactionId: txId },
            },
        });
    }
    // `/terms/retrieve` la comparten BNPL y Consumo-v2 → superset que sirve a los dos.
    if (tail('/terms/retrieve')) {
        return json(res, 200, {
            data: {
                termsId: randomUUID(), status: 'OK',
                // ⚠ `terms` es un OBJETO, no un string: `register-terms` lo indexa como
                // `$allSteps['retrieve_terms']['terms']['version']` y `['customerAcceptedTerms']`
                // (BancolombiaLoanController.php:711). Con un string sale
                // `Cannot access offset of type string on string`.
                // ⚠ `url` NO es opcional para el front: `BnplTermsPayloadSchema` (y el de Consumo) exigen
                // `terms.terms.{url, version}` — el de Consumo pide además `customerAcceptedTerms`. Sin la
                // url, zod tumba la respuesta y la pantalla de términos no carga. Apunta a una página que el
                // mock SIRVE de verdad (`/_terminos`), así el link del cliente abre algo en vez de romper.
                terms: {
                    version: '1.0',
                    url: `http://localhost:${PORT}/_terminos`,
                    customerAcceptedTerms: true,
                    text: 'Términos simulados por el mock.', id: '1',
                },
                termsAndConditions: 'Términos y condiciones simulados por el mock.',
                documents: [{ id: '1', name: 'terminos.pdf', format: 'pdf', url: `http://localhost:${PORT}/_terminos` }],
                // ⚠ `security` es OPCIONAL en el schema de Consumo, pero si va tiene que ser VÁLIDA:
                // `LoanSecuritySchema` exige `customerValidateKey`. Mandarla a medias (sólo con
                // `transactionId`) rompe más que no mandarla — opcional no significa "cualquier cosa".
                security: {
                    transactionId: txId,
                    customerValidateKey: validateKey ?? (validateKey = newValidateKey()),
                },
            },
        });
    }
    if (tail('/terms/acceptance') || tail('/terms/register')) {
        // `register-terms` (Consumo) se lo pasa al front como `data.security.customerValidateKey`
        // (`LoanRegisterTermsPayloadSchema` lo exige), así que el sobre `security` va con las dos claves.
        return json(res, 200, {
            data: {
                accepted: true, status: 'OK', registered: true,
                security: {
                    transactionId: txId,
                    customerValidateKey: validateKey ?? (validateKey = newValidateKey()),
                    sessionToken: sessionToken ?? (sessionToken = newSessionToken()),
                },
            },
        });
    }
    // ORIGINATION — el que sella el estado 25 en BNPL.
    if (tail('/electronic-signature-management/origination')) {
        return json(res, 200, {
            data: {
                status: esc.bnplStatus,
                // El front exige `origination.{signatureMethod, status}` (`BnplOriginationPayloadSchema`):
                // sin signatureMethod la ÚLTIMA pantalla —la del código de compra— no llega a renderizar,
                // justo después de que el backend ya sellara el estado 25. Un fallo así se lee como "no
                // originó" cuando en realidad originó y sólo se cayó la vista.
                signatureMethod: 'DYNAMIC_KEY',
                authorizationCode: '098734',
                info: { bnplTransactionId: txId }, security: { transactionId: txId },
            },
        });
    }

    // ── CONSUMER ───────────────────────────────────────────────────────────────────────────────────
    // validate: de acá sale el `customerValidateKey`, que es el transactionId del producto Consumo
    // (`BancolombiaLoanController.php:187` lo guarda como `loan_validate_key`).
    if (tail('/customers/validate')) {
        // Lo PRIMERO, antes de la compuerta de producto: el banco valida el sobre antes de decidir.
        const consumerType = body?.data?.customer?.identification?.type;
        if (invalidType(consumerType)) return errType(consumerType);

        // La key se GUARDA (no es local): varios pasos posteriores de Consumo se la devuelven al front y
        // el schema la exige (`LoanSecuritySchema.customerValidateKey`). Que sea la misma en todo el
        // recorrido es lo que hace el flujo coherente.
        const key = validateKey ?? (validateKey = newValidateKey());
        // COMPUERTA DE CONSUMER. Mismo endpoint para la decisión de producto y para el paso del flujo, así
        // que la perilla se aplica acá. `BP40920507@409` es la respuesta REAL del banco para "persona no
        // habilitada" y el servicio la trata como "sin cupo", no como error (por eso no rompe el recorrido).
        if (!enabledIt('consumo') && esc.producto !== 'pendiente') {
            return err(res, 409, 'BP40920507', 'Persona no habilitada (escenario del mock)');
        }
        return json(res, 200, {
            data: {
                status: 'Success',
                validate: esc.producto === 'pendiente' ? 'Pending' : 'Success',
                // ⚠ LA CLAVE ES `urlAuthenticate`, no `urlDynamicKey`. El front la lee exactamente así:
                // `login-redirect.uc.ts:19` → `result.payload.data.security.urlAuthenticate`. Con la otra
                // clave el `url` llega **undefined**, la pantalla `/bancolombia/consumo/start/{code}` explota
                // con `Cannot read properties of undefined (reading 'value')` y muestra el banner genérico
                // «hubo un problema con el proceso» — que no dice nada del campo faltante.
                // (El nodo `ms-preapprovals` ya lo decía: el challenge de Consumo son `urlAuthenticate` +
                // `customerValidateKey`.) Se manda también `urlDynamicKey` por si algún consumidor la usa.
                security: {
                    customerValidateKey: key,
                    sessionToken: sessionToken ?? (sessionToken = `mock-session-${randomBytes(16).toString('hex')}`),
                    urlAuthenticate: `http://localhost:${PORT}/_autenticacion`,
                    urlDynamicKey: `http://localhost:${PORT}/_autenticacion`,
                },
            },
        });
    }
    // ⚠ ACÁ NACE EL `sessionToken`, y es el insumo del que dependen SIETE pasos de Consumo.
    // El controller lo lee como `$allSteps['authenticate']['security']['sessionToken']` (siete sitios:
    // :709 :836 :1102 :1257 :1423 :1569 :1700) desde el paso `authenticate` que guarda en el flow con
    // `$bancolombiaAuthenticate['data']` (:343). Sin él, register-terms / enable-offers / select-insurance
    // / e-sign / origination revientan todos con `Undefined array key "sessionToken"` → LOAN999.
    if (tail('/customers/authenticate')) {
        sessionToken = sessionToken ?? newSessionToken();
        return json(res, 200, {
            data: {
                status: 'Success', authenticated: true,
                security: {
                    sessionToken,
                    customerValidateKey: body?.data?.security?.customerValidateKey ?? validateKey ?? (validateKey = newValidateKey()),
                    // A la página que el mock SÍ sirve. Antes apuntaba a `/_clave-dinamica-simulada`, que no
                    // existe: caía en el catch-all y el cliente veía `{"data":{"status":"OK"}}` crudo.
                    urlDynamicKey: `http://localhost:${PORT}/_autenticacion`,
                },
            },
        });
    }
    if (tail('/customers/eSignDocument')) {
        // ⚠ El backend arma el `url` del front con `data.security.urlDynamicKey`
        // (BancolombiaLoanController.php:1606) y el front lo exige NO nulo
        // (`LoanESignDocumentPayloadSchema.url: z.string()`). Sin esta clave el paso de firma electrónica
        // queda con `url: null` → zod lo rechaza y la pantalla no carga.
        return json(res, 200, {
            data: {
                status: 'Success', signed: true, documentId: randomUUID(),
                security: {
                    urlDynamicKey: `http://localhost:${PORT}/_autenticacion`,
                    customerValidateKey: validateKey ?? (validateKey = newValidateKey()),
                    sessionToken: sessionToken ?? (sessionToken = newSessionToken()),
                },
            },
        });
    }
    if (tail('/enable-offers/preapproved')) {
        return json(res, 200, {
            data: {
                status: 'Success',
                offers: [{ offerId: '1', amount: esc.balance, feeNumber: 12, rate: 1.8, feeValue: Math.round(esc.balance / 12) }],
                // ⚠ `get-detail-simulation` lee `enable_offers['products'][0]['interestRates'][0]['type']`
                // (BancolombiaLoanController.php:1262) → sin `products` sale `Undefined array key "products"`.
                //
                // ⚠⚠ LOS `type` SON ENUMS DEL FRONT, no texto libre. `LoanEnableOffersProductSchema` valida
                // `interestRates[].type` contra ["TASA_FIJA","DEPOSITO_TERMINO_FIJO",
                // "INDICE_BANCARIO_DE_REFERENCIA"] y `insurances[].type` contra ["SEGURO_DE_DESEMPLEO",
                // "SEGURO_DE_VIDA","VIDA_MAS","SEGURO_DE_VEHICULO"] (loan-api.schema.ts:12 y :18). Los
                // valores cortos que había acá ('FIJA' / 'VIDA') le alcanzaban al BACKEND —que sólo los
                // arrastra— pero el front rechazaba la oferta entera. Y `totalAmount`, `expirationDate` y
                // `periodCredits[{min,max}]` son obligatorios: sin ellos no hay pantalla de oferta.
                products: [{
                    productId: '14', id: '14', name: 'Crédito de consumo',
                    totalAmount: esc.balance,
                    expirationDate: installmentDate(6),
                    interestRates: [{
                        type: 'TASA_FIJA',
                        monthOverdue: 2.5, arreas: 2.5, effectiveAnnual: 23.87, nominalAnnual: 21.6,
                        variableInterestRateAdditionalPoints: 0,
                        value: 1.8, rate: 1.8,
                    }],
                    periodCredits: [{ min: 12, max: 48 }],
                    // `get-detail-simulation` también itera `products[0]['insurances']` (:1265) para armar
                    // `insurance_type` → sin la clave sale `Undefined array key "insurances"`.
                    insurances: [{
                        type: 'SEGURO_DE_VIDA', minAmount: 0, maxAmount: 100_000, factor: 0.0024,
                        amount: 12_000, code: 'VIDA', name: 'Seguro de vida', value: 12_000,
                    }],
                    terms: [12, 24, 36, 48], maxAmount: esc.balance, minAmount: 1_000_000,
                }],
                creditLimit: { result: 'APP', amount: esc.balance },
            },
        });
    }
    if (tail('/simulations')) {
        // El front pide `simulation.{security.customerValidateKey, installmentDatas[]}` y cada cuota con
        // `{installment, paymentDay, interestRate{…6 campos…}, expirationDate, insurances[{type,amount}]}`
        // (`LoanDetailSimulationPayloadSchema` + `LoanInstallmentDataSchema`). El `simulation` plano que
        // había acá le servía al backend pero el front no tenía de dónde armar la tabla de cuotas.
        const installments = 12;
        const value = Math.round(esc.balance / installments);
        const rate = {
            monthOverdue: 2.5, arreas: 2.5, effectiveAnnual: 23.87, nominalAnnual: 21.6,
            type: 'TASA_FIJA', variableInterestRateAdditionalPoints: 0,
        };
        // ⚠ LAS CLAVES VAN AL NIVEL DE `data`, no anidadas en `data.simulation`. El controller manda al
        // front `'simulation' => $bancolombiaSimulations['data']` (BancolombiaLoanController.php:1297): el
        // `data` COMPLETO es el objeto `simulation` que valida `LoanDetailSimulationPayloadSchema`. Con las
        // claves un nivel más abajo, la pantalla `consumo/loan-info` **no avanza y no muestra ningún error**:
        // el POST responde 200, el schema falla en silencio y el botón parece no hacer nada. Se deja la copia
        // anidada como superset por si algún paso del backend lee `data.simulation`.
        // ⚠ `installmentDatas` NO es un plan de amortización: **cada elemento es una TARJETA DE COBERTURA**
        // de la pantalla `consumo/loan-summary`. `mapInstallmentToCoveragePlan` (domain/mappers) lo traduce:
        // si entre sus `insurances` hay `SEGURO_DE_DESEMPLEO` la tarjeta se llama **«Plus»** (e incluye
        // "Seguro de empleado protegido" + "Tasa preferencial"); si no, **«Básica»**. La cuota que muestra es
        // `installment + Σ insurances.amount`, y la tasa sale de `interestRate`.
        // Por eso van DOS y no doce: mandar 12 pintaba 12 tarjetas idénticas «Cobertura Básica» (y el propio
        // `CoveragePlansResponseSchema` acota `plans` a `.min(1).max(2)`).
        const simulation = {
            security: { customerValidateKey: validateKey ?? (validateKey = newValidateKey()) },
            installmentDatas: [
                {   // Básica: sólo seguro de vida
                    installment: value,
                    paymentDay: 15,
                    interestRate: rate,
                    expirationDate: installmentDate(0),
                    insurances: [{ type: 'SEGURO_DE_VIDA', amount: 12_000 }],
                },
                {   // Plus: agrega desempleo → nombre «Plus» + tasa preferencial (más baja)
                    installment: value,
                    paymentDay: 15,
                    interestRate: { ...rate, monthOverdue: 2.1, effectiveAnnual: 20.5 },
                    expirationDate: installmentDate(0),
                    insurances: [
                        { type: 'SEGURO_DE_VIDA', amount: 12_000 },
                        { type: 'SEGURO_DE_DESEMPLEO', amount: 9_000 },
                    ],
                },
            ],
            amount: esc.balance, feeNumber: installments, feeValue: value, rate: 1.8, totalAmount: esc.balance,
        };
        return json(res, 200, {
            data: {
                status: 'Success',
                ...simulation,
                simulation: simulation,
                fees: [{ number: 1, value: value }],
            },
        });
    }
    if (tail('/accounts/retrieve')) {
        // `retrieve_accounts.{security.customerValidateKey, depositAccount[{type,number}]}` — el front lo
        // exige así; la lista `accounts` se queda como superset porque el backend la lee con ese nombre.
        return json(res, 200, {
            data: {
                status: 'Success',
                security: { customerValidateKey: validateKey ?? (validateKey = newValidateKey()) },
                depositAccount: [{ type: ACCOUNT.type, number: ACCOUNT.number }],
                accounts: [ACCOUNT],
            },
        });
    }
    // ESTUDIO DE CRÉDITO (`BancolombiaConsumerLoanOfferEvaluation::validateCreditStudy`). Alimenta la
    // pantalla `consumo/loan-offer-evaluation`, que BNPL no tiene. El front exige la cadena completa
    // `validate_credit_study.offerInformationValidate.offer.id` (`LoanValidateCreditStudyPayloadSchema`).
    // Sin esta ruta el mock caía en el catch-all (`{"data":{"status":"OK"}}`) y la pantalla no cargaba.
    if (tail('/validate-credit-study')) {
        return json(res, 200, {
            data: {
                status: 'Success',
                offerInformationValidate: {
                    offer: { id: 'mock-offer-1', amount: esc.balance, status: 'APPROVED' },
                    result: 'APP',
                },
                security: { customerValidateKey: validateKey ?? (validateKey = newValidateKey()) },
            },
        });
    }
    // ⚠ ORDEN: confirm ANTES que /disbursements, porque `/disbursements/confirm` también termina en él.
    if (tail('/disbursements/confirm')) {
        return json(res, 200, {
            data: {
                status: 'Success',
                payment: { status: esc.consumoStatus, reference: randomUUID() },
                // `select-insurance` lo manda al front como `confirm.documents[]`
                // (`LoanSelectAccountPayloadSchema`, opcional). Van con `url` servible para que la pantalla
                // `consumo/document-detail/{code}/{index}` tenga qué abrir.
                documents: [
                    { name: 'Pagaré', format: 'pdf', url: `http://localhost:${PORT}/_terminos` },
                    { name: 'Condiciones del crédito', format: 'pdf', url: `http://localhost:${PORT}/_terminos` },
                ],
                security: { customerValidateKey: validateKey ?? (validateKey = newValidateKey()) },
            },
        });
    }
    // DISBURSEMENT — el que sella el estado 25 en Consumo (lee `data.payment.status`).
    if (tail('/disbursements')) {
        return json(res, 200, { data: { status: 'Success', payment: { status: esc.consumoStatus, reference: randomUUID() } } });
    }

    // PÁGINA DE TÉRMINOS. La `url` que viaja en `/terms/retrieve` tiene que abrir algo: el cliente le da
    // click y con el catch-all veía `{"data":{"status":"OK"}}` en una pestaña. Es HTML y no PDF a propósito
    // — el front la muestra en un iframe o en pestaña nueva, y un PDF falso no renderiza en ninguna.
    if (tail('/_terminos') && req.method === 'GET') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        return res.end(`<!doctype html><meta charset=utf-8><title>Términos y condiciones · simulados</title>
<style>body{font:16px/1.6 system-ui;max-width:40rem;margin:3rem auto;padding:0 1.5rem;color:#222}
h1{font-size:1.3rem}blockquote{border-left:3px solid #ffd400;margin:0;padding:.2rem 0 .2rem 1rem;color:#555}</style>
<h1>Términos y condiciones</h1>
<blockquote>Documento <b>simulado por el harness</b> (mock-bancolombia). No es un texto legal ni se parece al
del banco: existe para que el link de la pantalla de términos abra una página de verdad.</blockquote>
<p>Versión 1.0 · producto Bancolombia · convenio de prueba local.</p>`);
    }

    // ── confirmaciones de la conciliación batch ───────────────────────────────────────────────────
    if (tail('/bnplConfirmed') || tail('/consumoConfirmed')) {
        return json(res, 200, { data: { status: 'Recibida' } });
    }

    // Ruta no mapeada: 200 + log en mayúsculas (la convención de los mocks del harness, F-25). Así aparece en el
    // log en vez de romper el flujo con un 404 que se lee como error del producto.
    log(`⚠ RUTA NO MAPEADA: ${req.method} ${path} · body=${raw.slice(0, 300)}`);
    return json(res, 200, { data: { status: 'OK' } });
});

server.listen(PORT, () => log(`mock-bancolombia escuchando en :${PORT}${FAIL ? ' · MODO FALLO' : ''}`));
