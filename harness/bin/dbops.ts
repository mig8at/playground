#!/usr/bin/env node
// dbops — CLI de operaciones de DB para harness (sin shellear a backend-mcp). Salida JSON, igual
// que el Go que reemplaza, para que bin/advisor siga parseando con node json_pick. Target = E2E_TARGET
// (default local desde el 2026-12-12; antes dev). Las escrituras a la compartida exigen I_KNOW_THIS_TOUCHES_SHARED_DEV=1 exportado A MANO en la
// shell (ya NO vive en .env.dev — F-53); el panel lo inyecta solo para sus corridas (panel/server.ts).
//   node bin/dbops.ts whois <email|sub>
//   node bin/dbops.ts assign <email|sub> <merchant> [branchHash] [realSub]
//   node bin/dbops.ts revoke
//   node bin/dbops.ts scrubphone <telefono>
//   node bin/dbops.ts scrub-sinteticos          (SÓLO LOCAL: borra los usuarios sintéticos que creó el arnés)
//   node bin/dbops.ts list [merchant]
//   node bin/dbops.ts ecommerce-url <merchant> [phone] [amount]
//   node bin/dbops.ts test-advisor <hash|comercio>   (SÓLO LECTURA: el asesor de prueba c<hash>-fake@ del comercio → {ok, email, sub, …})
//   node bin/dbops.ts branch-facts <hash…>           (SÓLO LECTURA: id, comercio y asesor de prueba de cada sucursal, para harness.json)
//   node bin/dbops.ts otp-bypass-add <tel…>        (suma los teléfonos al bypass del OTP → {ok, puesto})
//   node bin/dbops.ts otp-bypass-restore '<puesto>' (saca SÓLO lo que puso ese `add`)
//   node bin/dbops.ts synth-fill <uReqID> [lender] [income] [score]
//   node bin/dbops.ts sucursal-check <merchant|hash> <sub>   (SÓLO LECTURA: ¿la sucursal que vamos a anunciar es la que el backend le da a ese asesor?)
import { close, one, query, scalar, exec, assertWriteAllowed, TARGET, withSeedScope } from '../pkg/db.ts';
import { whois, assign, revoke, scrubphone, scrubHarnessUsers, ensureLocalTestAdvisor } from '../pkg/advisor.ts';
import { listMerchants, listEcommerce, listCatalog } from '../pkg/merchants.ts';
import { buildEcommerceUrl } from '../pkg/ecommerce.ts';
import { execFile } from 'node:child_process';
import { registerBypass, restoreBypass } from '../pkg/otp-bypass.ts';
import { findTestAdvisor } from '../pkg/login-probe.ts';
import { resolveMerchant } from '../pkg/merchants.ts';
import { branchCorbeta } from '../pkg/merchants.ts';
import { preflightBranch, mismatchNotice } from '../pkg/preflight-branch.ts';
import { synthFill, requestStatus11, manualValidation } from '../pkg/inject.ts';
import { synthIdImageUrl } from '../pkg/synth-id-images.ts';
import { verifyLaravelMac } from '../pkg/laravel-crypt.ts';
import { appKey } from '../pkg/db.ts';

const [cmd, ...a] = process.argv.slice(2);

/** Los flags del comercio que el panel deja prender y apagar: nombre → columna de `allieds`. Una lista
 *  blanca a propósito: el nombre llega del panel y termina en un UPDATE. */
// Los flags del comercio que el panel deja tocar. Viven en `allied_flags` (la columna de `allieds` ya no está), y se
// leen y escriben por el conector del backoffice (`bin/pg backoffice`), la misma API que la pantalla.
const MERCHANT_FLAGS = ['initial_fee'];

/** `bin/pg backoffice …` con salida JSON; el ambiente del backoffice sale del target (dev, qa y staging son el de dev). */
function backoffice(args: string[]): Promise<{ ok: boolean; data: any; msg: string }> {
    const env = TARGET === 'local' ? 'local' : TARGET === 'prod' ? 'prod' : 'dev';
    const pg = new URL('../../bin/pg', import.meta.url).pathname;
    return new Promise((ok) => execFile(pg, ['backoffice', ...args, '--env', env, '--json'], { timeout: 60_000 }, (err, stdout, stderr) => {
        if (err) return ok({ ok: false, data: null, msg: String(stderr || err.message).trim().split('\n')[0] });
        try { ok({ ok: true, data: JSON.parse(stdout), msg: '' }); } catch { ok({ ok: false, data: null, msg: 'el backoffice no devolvió JSON' }); }
    }));
}
const num = (s: string | undefined): number => (s ? Number(s) : 0);

try {
    let r: unknown;
    switch (cmd) {
        case 'scrub-sinteticos': r = await scrubHarnessUsers(); break;
        case 'whois': r = await whois(a[0] ?? ''); break;
        case 'assign': r = await assign(a[0] ?? '', a[1] ?? '', a[2] ?? '', a[3] ?? ''); break;
        case 'revoke': r = await revoke(); break;
        case 'scrubphone': r = await scrubphone(a[0] ?? ''); break;
        case 'list': r = await listMerchants(a[0] ?? ''); break;
        case 'catalog': r = await listCatalog(); break;
        case 'ecommerce-url': r = await buildEcommerceUrl(a[0] ?? '', a[1] ?? '', num(a[2])); break;
        // El bypass del OTP para los celulares del panel: la misma suma y la misma limpieza que las corridas.
        case 'otp-bypass-add': r = await registerBypass(a); break;
        // El asesor de prueba del COMERCIO (tarea #98): con él entra el harness, no con una cuenta de persona.
        case 'test-advisor': {
            const q = (a[0] ?? '').trim();
            const byHash = /^[0-9a-f]{8}$/i.test(q)
                ? await one<{ id: number; allied_id: number }>('SELECT id, allied_id FROM allied_branches WHERE hash = ? LIMIT 1', [q]) : null;
            const alliedId = /^allied:\d+$/.test(q) ? Number(q.slice(7)) : byHash?.allied_id ?? (await resolveMerchant(q)).alliedId;
            let adv = await findTestAdvisor(alliedId);
            let synced: string | null = null;
            // EN LOCAL, el asesor de prueba se trae de la base COMPARTIDA (donde lo crea el alta del comercio, con su
            // cuenta en el pool de dev, el mismo que usa el wizard local). La compartida sólo se lee.
            if (!adv && TARGET === 'local' && byHash) {
                const shared = await new Promise<any>((ok) => execFile(process.execPath, [process.argv[1], 'test-advisor', `allied:${alliedId}`],
                    { env: { ...process.env, E2E_TARGET: 'dev' }, timeout: 30_000 }, (err, out) => { try { ok(JSON.parse(String(out))); } catch { ok(null); } }));
                if (shared?.ok && shared.email && shared.sub) {
                    const made = await ensureLocalTestAdvisor(alliedId, byHash.id, shared.email, shared.sub);
                    synced = made.created ? 'traído de la base compartida' : 'corregido con la base compartida';
                    adv = await findTestAdvisor(alliedId);
                } else if (shared) {
                    r = { ok: false, alliedId, motivo: `tampoco en la base compartida: ${shared.motivo || 'sin asesor de prueba'}` }; break;
                }
            }
            if (!adv) { r = { ok: false, alliedId, motivo: `el comercio no tiene asesor de prueba (c<hash>-fake@): bin/pg admin test-advisor --target ${TARGET === 'qa' ? 'dev' : TARGET} --allied ${alliedId} (sin --apply muestra qué haría)` }; break; }
            const row = await one<{ cognito_id: string | null; fake: string | null }>(
                `SELECT u.cognito_id, (SELECT b.hash FROM allied_branches b WHERE b.allied_id = u.allied_id AND b.name LIKE 'b%-fake' ORDER BY b.id DESC LIMIT 1) AS fake
                   FROM users u WHERE u.id = ?`, [adv.id]);
            r = { ok: !!row?.cognito_id, alliedId, id: adv.id, email: adv.email, sub: row?.cognito_id || null, ...(synced ? { synced } : {}),
                  testBranch: row?.fake || null, assignedBranch: adv.branchHash,
                  ...(row?.cognito_id ? {} : { motivo: 'el asesor de prueba no tiene cognito_id en esta base: no puede entrar' }) };
            break;
        }
        case 'otp-bypass-restore': await restoreBypass(JSON.parse(a[0] || 'null')); r = { ok: true }; break;
        case 'synth-fill':
            r = await synthFill(num(a[0]), { lender: a[1] || undefined, income: num(a[2]) || undefined, score: num(a[3]) || undefined });
            break;
        case 'estado11': case 'creditopx': r = await requestStatus11(num(a[0])); break;
        // F-220 en los celulares del panel: sin `ADO_HOST` en el backend local la validación de identidad queda en
        // una ruta muerta. Se aprueba A MANO como el admin —con las dos fotos sintéticas del documento—, igual que la
        // corrida guiada. SÓLO LOCAL: en un ambiente desplegado la pantalla funciona y aprobar por detrás mentiría.
        // ¿El ambiente remoto está al día con su rama? Migraciones sin correr y rutas del mock de centrales que faltan
        // (`pkg/environment-drift.ts`). Sólo lectura.
        case 'env-drift': {
            const { environmentDrift } = await import('../pkg/environment-drift.ts');
            r = await environmentDrift(TARGET, async () =>
                (await query<{ migration: string }>('SELECT migration FROM migrations')).map((m) => m.migration));
            break;
        }
        // La cuota inicial insertada para ESA solicitud fuera de local (dev/qa/staging), sin pasar por Wompi: `approveInitialFee`.
        case 'initial-fee-approve': {
            const { approveInitialFee } = await import('../pkg/wompi-down-payment.ts');
            if (!a[0] || !a[1]) throw new Error('uso: initial-fee-approve <referencia> <celular>');
            r = await approveInitialFee(String(a[0]), String(a[1]));
            break;
        }
        case 'wompi-pay': { // el comprador «paga» la cuota inicial en el mock LOCAL de Wompi (:8112): el monto sale del intento
            if (TARGET !== 'local') throw new Error('wompi-pay es sólo para local: le habla al mock de Wompi');
            const reference = String(a[0] ?? '');
            const amount = await scalar<number>(
                "SELECT JSON_EXTRACT(request, '$.amount_in_cents') FROM payment_gateway_transactions WHERE order_id = ? ORDER BY id DESC LIMIT 1", [reference]);
            if (!amount) { r = { ok: false, motivo: `no encontré el intento de pago ${reference}` }; break; }
            const { WOMPI_MOCK } = await import('../pkg/wompi-down-payment.ts');
            const res = await fetch(`${WOMPI_MOCK}/__mock/pay`, { method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ reference, amount_in_cents: Number(amount), status: a[1] || 'APPROVED' }) }).catch((e) => ({ ok: false, status: 0, statusText: String(e) }));
            r = res.ok ? { ok: true, reference, amount_in_cents: Number(amount) }
                : { ok: false, motivo: `el mock de Wompi no contestó (${res.status}): ¿está arriba? make harness-wompi` };
            break;
        }
        // La identidad aprobada a mano (sin la selfie): en local porque falta ADO (F-220); en dev/qa/staging porque
        // el celular del panel no puede hacer la selfie (sin ubicación ni cámara). NUNCA en prod.
        // ⚠ Fuera de local la base es compartida: sólo se aprueba si el cliente de la solicitud tiene el celular que
        // abrió el panel (`<solicitud> <celular>`), para no marcar a una persona real que no es la de la prueba.
        case 'identity-approve': {
            if (TARGET === 'prod') throw new Error('identity-approve nunca corre en prod');
            const ur = num(a[0]);
            const phone = String(a[1] ?? '').replace(/\D/g, '');
            if (TARGET !== 'local' && !phone) throw new Error('fuera de local identity-approve pide el celular de la prueba: <solicitud> <celular>');
            const u = await one<{ user_id: number; doc: string | null; phone: string | null }>(
                'SELECT ur.user_id, u.document_number AS doc, u.cell_phone AS phone FROM user_requests ur JOIN users u ON u.id = ur.user_id WHERE ur.id = ? LIMIT 1', [ur]);
            if (!u?.user_id) { r = { ok: false, motivo: `no encontré la solicitud ${ur}` }; break; }
            if (phone && String(u.phone ?? '').replace(/\D/g, '') !== phone) {
                r = { ok: false, motivo: `la solicitud ${ur} no es del celular ${phone}: no se aprueba` }; break;
            }
            const doc = u.doc || String(ur);
            await withSeedScope([u.user_id], () => exec('UPDATE users SET front_url=?, back_url=?, updated_at=NOW() WHERE id=?',
                [synthIdImageUrl('frontal', doc), synthIdImageUrl('reverso', doc), u.user_id], { permiso: 'siembra', usuario: u.user_id })).catch(() => null);
            r = { ok: (await manualValidation(u.user_id)) > 0, userId: u.user_id };
            break;
        }
        case 'lender-rt': // response_type del lender por nombre o id (2=creditopx, 1=integración, 0=estándar)
            r = await one(
                "SELECT id, COALESCE(name,'') AS name, response_type AS rt FROM lenders WHERE status=1 AND (CAST(id AS CHAR)=? OR name LIKE ?) ORDER BY id LIMIT 1",
                [a[0] ?? '', '%' + (a[0] ?? '') + '%'],
            );
            break;
        case 'ecommerce-ok': // ¿el comercio tiene checkout ecommerce (alguna sucursal con credencial)? → {ok}
            r = { merchant: a[0] ?? '', ok: (await listEcommerce(a[0] ?? '')).length > 0 };
            break;
        case 'ecommerce-vinculo': { // ¿la solicitud quedó ATADA al pedido de la tienda, y qué datos entregó el comercio? → lo imprime el panel al cerrar una corrida ecommerce
            const ureq = num(a[0]);
            const link = await one<{ ecommerce_request_id: number }>(
                'SELECT ecommerce_request_id FROM user_requests_by_ecommerce_request WHERE user_request_id = ? ORDER BY id DESC LIMIT 1',
                [ureq],
            );
            const er = link ? await one<{ id: number; order_key: string; processed: number; data: string }>(
                'SELECT id, order_key, processed, data FROM ecommerce_requests WHERE id = ?',
                [link.ecommerce_request_id],
            ) : null;
            // `data` es el JSON del pedido seguido de una cola literal `config[]` (medido el 2026-09-14
            // en la fila 6945), así que un JSON.parse directo falla: se corta en el último `}`.
            let billing: Record<string, unknown> = {};
            try {
                const raw = String(er?.data ?? '');
                billing = JSON.parse(raw.slice(0, raw.lastIndexOf('}') + 1))?.billing ?? {};
            } catch { billing = {}; }
            // LA MISMA REGLA QUE EL FRONT (`resolvePrefillDelComercio`): cuenta como dato lo que no está vacío
            // y no es un «---». Es lo que decide qué campos llegan prellenados y bloqueados.
            const real = (v: unknown) => typeof v === 'string' && v.trim() !== '' && !/^-+$/.test(v.trim());
            const FIELDS: Record<string, string> = {
                first_name: 'nombre', last_name: 'apellido', document_number: 'documento',
                document_type: 'tipo doc', email: 'email', phone: 'celular',
            };
            const withData = Object.entries(FIELDS).filter(([k]) => real(billing[k])).map(([, n]) => n);
            const withoutData = Object.entries(FIELDS).filter(([k]) => !real(billing[k])).map(([, n]) => n);
            r = {
                ureq,
                vinculada: !!link,
                ecommerceRequestId: link?.ecommerce_request_id ?? null,
                orderKey: er?.order_key ?? null,
                processed: er ? Number(er.processed) === 1 : null,
                conDato: withData, sinDato: withoutData,
            };
            break;
        }
        case 'ecommerce-merchants': { // de un set de branch_hashes (coma-sep), cuáles tienen checkout ecommerce
            const hashes = (a[0] ?? '').split(',').filter(Boolean);   // (por allied del branch) → [hash]
            if (!hashes.length) { r = []; break; }
            const ph = hashes.map(() => '?').join(',');
            const rows = await query<{ hash: string }>(
                `SELECT DISTINCT ab0.hash FROM allied_branches ab0
                 WHERE ab0.hash IN (${ph})
                   AND EXISTS (SELECT 1 FROM allied_branches ab JOIN allied_ecommerce_credentials aec ON aec.allied_branch_id = ab.id WHERE ab.allied_id = ab0.allied_id)`,
                hashes,
            );
            r = rows.map((x) => x.hash);
            break;
        }
        case 'lenders-for': // lenders del comercio a NIVEL SUCURSAL (lenders_by_allied_branches), igual que la
            // VISIBILIDAD real del wizard (LenderListingService::resolveLenderIdsByBranch): pluck por
            // allied_branch_id + Lender.status=1 (NO filtra lab.status — lo exponemos como branch_status para
            // poder anotarlo). Difiere del nivel allied (lenders_by_allieds), que sobre-reporta. → [{id,name,rt,branch_status}]
            // `lender_status` = lenders.status (GLOBAL) → ES el que corta la visibilidad del listado
            // (getLenders: Lender::where('status',1)). `branch_status` = lenders_by_allied_branches.status,
            // que el listado NO respeta (resolveLenderIdsByBranch pluckea por branch sin filtrar lab.status) → informativo.
            // `lenders.product` NO existe en todos los ambientes: la agrega una migración que hoy solo
            // está aplicada en local. `COALESCE` no salva eso —maneja NULL, no una columna ausente— así
            // que contra dev la consulta ENTERA moría con "Unknown column 'l.product'" y el panel, que se
            // comía el error, dibujaba el recorrido vacío como si el comercio no tuviera flujos (F-64).
            // Se degrada a `product = NULL`, que el panel sabe leer (agrupa por rt y lo avisa).
            {
            const productExists = (await query(`SHOW COLUMNS FROM lenders LIKE 'product'`)).length > 0;
            const productExpr = productExists ? `COALESCE(l.product,'credit')` : `NULL`;
            r = await query(
                `SELECT l.id, COALESCE(l.name,'') AS name, l.response_type AS rt, ${productExpr} AS product, COALESCE(p.name,'default') AS path, l.status AS lender_status, lab.status AS branch_status, COALESCE(la.sort, 9999) AS allied_sort
                 FROM allied_branches ab
                 JOIN lenders_by_allied_branches lab ON lab.allied_branch_id = ab.id
                 JOIN lenders l ON l.id = lab.lender_id
                 LEFT JOIN paths p ON p.id = l.path_id
                 LEFT JOIN lenders_by_allieds la ON la.allied_id = ab.allied_id AND la.lender_id = l.id
                 WHERE ab.hash = ?
                 ORDER BY COALESCE(la.sort, 9999), l.response_type, l.name`,
                [a[0] ?? ''],
            );
            // Lo que el mapa del panel necesita para dibujar el recorrido de VERDAD de cada entidad, medido por el
            // mismo clasificador que `make harness-journey` (pkg/journeys.ts): si pide Ábaco (la bandera de la
            // entidad, no su producto) y qué formalización le toca a un riel 4. Si la medición falla, las filas
            // salen igual, sin estos dos campos, y el mapa cae a lo que dibujaba antes.
            try {
                const { measureLenders, formalizationCode } = await import('../pkg/journeys.ts');
                const facts = new Map((await measureLenders({ branchHash: a[0] ?? '' })).map((f) => [f.id, f]));
                for (const row of r as any[]) {
                    const f = facts.get(Number(row.id));
                    if (!f) continue;
                    row.abaco = f.abaco ? 1 : 0;
                    row.formalization = formalizationCode(f);
                }
            } catch { /* el mapa sigue con lo de antes */ }
            }
            break;
        case 'cryptocheck': { // ¿el APP_KEY es el de ESTE target? Recomputa el HMAC de una fila Experian
            // REAL y lo compara con el `mac` guardado. Rescatado de backend-mcp antes de borrarlo.
            //
            // EL DETALLE QUE LO HACE SERVIR: se prueba contra una fila NO sintética (documento fuera del
            // rango 2.9B). Contra una fila que forjamos nosotros el MAC SIEMPRE valida —la escribimos con
            // la misma llave— y el chequeo no dice nada.
            //
            // POR QUÉ IMPORTA: con un APP_KEY equivocado, injectDatacredito escribe un blob que Laravel no
            // puede desencriptar. No hay error: /lenders simplemente no ofrece nada, igual que si el perfil
            // no calificara. `appKey()` solo valida PRESENCIA, no que sea la correcta.
            const row = await one<{ data: string; doc: string }>(
                `SELECT CAST(rcud.data AS CHAR) AS data, COALESCE(u.document_number,'') AS doc
                   FROM risk_central_user_data rcud
                   JOIN users u ON u.id = rcud.user_id
                  WHERE rcud.data IS NOT NULL AND COALESCE(u.document_number,'') NOT LIKE '29%'
                  ORDER BY rcud.id DESC LIMIT 1`);
            if (!row) { r = { ok: false, msg: 'no hay ninguna fila Experian REAL para probar (solo sintéticas)' }; break; }
            let payload = row.data;
            try { const j = JSON.parse(row.data); payload = typeof j === 'string' ? j : row.data; } catch { /* ya es el payload */ }
            const ok = verifyLaravelMac(payload, appKey());
            r = {
                ok,
                probado_contra: `documento ${row.doc.slice(0, 4)}… (fila real, no sintética)`,
                msg: ok
                    ? 'el APP_KEY es el de este target: el MAC de una fila real valida'
                    : '⚠ APP_KEY EQUIVOCADO — la inyección de buró va a escribir un blob ilegible y /lenders no va a ofrecer nada, SIN error visible',
            };
            break;
        }
        case 'branch-facts': { // SÓLO LECTURA: lo que el registro (`harness.json`) guarda de cada sucursal, para
            // `bin/merchants.ts`: su id, su comercio (id, slug, nombre) y el correo del asesor de prueba del comercio (el de
            // `findTestAdvisor`, la misma regla que usa una corrida). → [{hash, branch_id, status, allied_id, allied_slug, allied_name, advisor}]
            const hashes = a.filter((h) => /^[0-9a-f]{8}$/i.test(h));
            const rows = hashes.length ? await query<{ hash: string; branch_id: number; status: number; allied_id: number; allied_slug: string; allied_name: string }>(
                `SELECT ab.hash, ab.id AS branch_id, ab.status, al.id AS allied_id, COALESCE(al.slug,'') AS allied_slug, COALESCE(al.name,'') AS allied_name
                   FROM allied_branches ab JOIN allieds al ON al.id = ab.allied_id WHERE ab.hash IN (?)`, [hashes]) : [];
            const advisors = new Map<number, string>();
            for (const id of new Set(rows.map((x) => x.allied_id))) advisors.set(id, (await findTestAdvisor(id))?.email ?? '');
            r = rows.map((x) => ({ ...x, advisor: advisors.get(x.allied_id) || '' }));
            break;
        }
        case 'merchant-tags': { // SÓLO LECTURA: país y canales de VARIAS sucursales, para filtrar la barra del panel.
            // Canales que el comercio TIENE (no los que el panel ofrece): asesor salvo Corbeta (que es QR de caja),
            // tienda si alguna sucursal del comercio tiene credencial de ecommerce, autogestión por su marca y
            // auto si su tienda está en `auto_onboarding_allied_branches`. → {hash: {pais, iso, canales[]}}
            const hashes = a.filter((h) => /^[0-9a-f]{8}$/i.test(h));
            const rows = hashes.length ? await query<{ hash: string; allied_id: number; self_managed: number; pais: string | null; iso: string | null; stores: string | null }>(
                `SELECT ab.hash, al.id AS allied_id,
                        -- allieds.self_managed se borró el 2026-09-21 (drop_self_managed_from_allieds): la autogestión
                        -- la decide cada entidad, lenders_by_allieds.user_self_management. Con la columna vieja esta
                        -- consulta fallaba entera y ningún comercio nuevo del registro recibía su país.
                        EXISTS (SELECT 1 FROM lenders_by_allieds lba WHERE lba.allied_id = al.id AND lba.user_self_management = 1 AND lba.status = 1) AS self_managed,
                        c.name AS pais, c.iso_code_2 AS iso,
                        (SELECT GROUP_CONCAT(sb.hash) FROM allied_ecommerce_credentials aec JOIN allied_branches sb ON sb.id = aec.allied_branch_id
                          WHERE sb.allied_id = al.id) AS stores
                   FROM allied_branches ab JOIN allieds al ON al.id = ab.allied_id LEFT JOIN countries c ON c.id = al.country_id
                  WHERE ab.hash IN (?)`, [hashes]) : [];
            const setting = async (key: string) => (await one<{ value: string }>('SELECT value FROM settings WHERE `key` = ? LIMIT 1', [key]).catch(() => null))?.value;
            let corbeta: number[] = [], autoHashes: string[] = [];
            try { const v: any = await setting('corbeta_allieds'); corbeta = (Array.isArray(v) ? v : JSON.parse(String(v ?? '[]'))).map(Number); } catch { /* sin setting */ }
            try { autoHashes = (JSON.parse(String((await setting('auto_onboarding_allied_branches')) ?? '{}')).hashes ?? []).map(String); } catch { /* sin setting */ }
            r = Object.fromEntries(rows.map((x) => {
                const stores = (x.stores ?? '').split(',').filter(Boolean);
                const isCorbeta = corbeta.includes(Number(x.allied_id));
                const channels = isCorbeta ? ['qr'] : [
                    'asesor',
                    ...(Number(x.self_managed) === 1 ? ['autogestion'] : []),
                    ...(stores.length ? ['ecommerce'] : []),
                    ...(stores.some((h) => autoHashes.includes(h)) ? ['auto'] : []),
                ];
                return [x.hash, { pais: x.pais ?? '', iso: x.iso ?? '', canales: channels }];
            }));
            break;
        }
        case 'branches': // resuelve VARIOS hashes de sucursal de una: nombre del comercio y si existe en
            // este target. Existe para que el panel muestre en la card el hash que REALMENTE se lanza (el de
            // .flows.json) en vez del que devolvía una búsqueda por slug, que podía ser OTRA sucursal del
            // mismo comercio — y entonces la card mostraba una sucursal y el flujo corría contra otra.
            // → [{hash, allied_id, allied_name, lenders}]
            r = await query(
                `SELECT ab.hash, a.id AS allied_id, COALESCE(a.name,'') AS allied_name,
                        (SELECT COUNT(*) FROM lenders_by_allied_branches x
                          JOIN lenders l2 ON l2.id = x.lender_id AND l2.status = 1
                         WHERE x.allied_branch_id = ab.id) AS lenders
                   FROM allied_branches ab
                   JOIN allieds a ON a.id = ab.allied_id
                  WHERE ab.hash IN (?)`,
                [a.length ? a : ['']],
            );
            // ¿LISTO PARA PROBAR? Lo que hoy se descubría recién al lanzar (Refurbi en qa, 2026-10-09: sin asesor de prueba
            // y, ya creado, con su sucursal sin entidades). Por comercio, en UNA consulta más por cosa, no una por fila:
            //   · advisor: el asesor de prueba (`c<sucursal>-fake@`), si tiene cuenta de Cognito, y cuántas entidades
            //     tiene SU sucursal —fuera de local el asesor entra por ésa, no por la de la fila—;
            //   · ecommerce: cuántas credenciales de tienda tiene el comercio y cuántas con secreto de firma.
            {
                const rows = r as { hash: string; allied_id: number }[];
                const ids = [...new Set(rows.map((x) => x.allied_id))];
                if (ids.length) {
                    const advisors = await query<{ allied_id: number; email: string; cognito: number }>(
                        `SELECT u.allied_id, u.email, (u.cognito_id IS NOT NULL AND u.cognito_id <> '') AS cognito FROM users u
                          WHERE u.allied_id IN (?) AND u.email REGEXP '^c[0-9a-f]{8}-fake@' ORDER BY u.id DESC`, [ids]);
                    const byAllied = new Map<number, { email: string; cognito: boolean; branch: string }>();
                    for (const x of advisors) if (!byAllied.has(x.allied_id))
                        byAllied.set(x.allied_id, { email: x.email, cognito: !!Number(x.cognito), branch: x.email.slice(1, 9) });
                    const fakeHashes = [...new Set([...byAllied.values()].map((v) => v.branch))];
                    const lenders = new Map<string, number>((fakeHashes.length ? await query<{ hash: string; n: number }>(
                        `SELECT ab.hash, COUNT(l.id) AS n FROM allied_branches ab
                           LEFT JOIN lenders_by_allied_branches x ON x.allied_branch_id = ab.id
                           LEFT JOIN lenders l ON l.id = x.lender_id AND l.status = 1
                          WHERE ab.hash IN (?) GROUP BY ab.hash`, [fakeHashes]) : []).map((x) => [x.hash, Number(x.n)]));
                    const ecommerce = new Map<number, { credentials: number; signing: number }>((await query<{ allied_id: number; credentials: number; signing: number }>(
                        `SELECT ab.allied_id, COUNT(*) AS credentials, SUM(aec.signing_secret IS NOT NULL AND aec.signing_secret <> '') AS signing
                           FROM allied_ecommerce_credentials aec JOIN allied_branches ab ON ab.id = aec.allied_branch_id
                          WHERE ab.allied_id IN (?) GROUP BY ab.allied_id`, [ids])).map((x) => [x.allied_id, { credentials: Number(x.credentials), signing: Number(x.signing) }]));
                    r = rows.map((x) => {
                        const adv = byAllied.get(x.allied_id);
                        return { ...x,
                            advisor: adv ? { email: adv.email, cognito: adv.cognito, branch: adv.branch, branchLenders: lenders.get(adv.branch) ?? null } : null,
                            ecommerce: ecommerce.get(x.allied_id) ?? { credentials: 0, signing: 0 } };
                    });
                }
            }
            break;
        // La RADICACIÓN de una solicitud: el paso POSTERIOR al estado 11 que no lo mueve. Existe como
        // subcomando propio porque el panel lo pide por uReq —no por usuario— y porque sin él una corrida
        // «Autorizada» es indistinguible de una donde el paquete nunca llegó a la entidad (F-168).
        // La entidad de una solicitud, con su `response_type`: el panel lo necesita para saber si la
        // corrida quedó esperando un webhook y de cuál de las dos formas (rt=0 genérico vs rt=1 por entidad).
        case 'lender-de': {
            const ur = Number(a[0] || 0);
            if (!ur) { r = { id: null, rt: null }; break; }
            // Con el estado de la solicitud: la tarjeta de «esperando a la entidad» lo pide para la del celular abierto.
            const f = await one<{ id: number; rt: number; name: string; estadoId: number; estado: string }>(
                `SELECT l.id, l.response_type rt, l.name, u.user_request_status_id estadoId, s.name estado
                   FROM user_requests u LEFT JOIN lenders l ON l.id = u.lender_id
                   LEFT JOIN user_request_statuses s ON s.id = u.user_request_status_id WHERE u.id = ?`, [ur])
                .catch(() => null);
            r = f ?? { id: null, rt: null };
            break;
        }
        case 'radicacion': {
            const ur = Number(a[0] || 0);
            if (!ur) { r = { estado: null }; break; }
            const f = await one<{ n: string }>(
                `SELECT s.name n FROM lender_transactions t
                   LEFT JOIN lender_transaction_statuses s ON s.id = t.status_id
                  WHERE t.user_request_id = ? ORDER BY t.id DESC LIMIT 1`, [ur]).catch(() => null);
            r = { estado: f?.n ?? null };   // null = esta entidad no radica por transacción
            break;
        }
        case 'activity': { // qué escribió ESTA corrida en la BD, por tabla. → {user, tablas:[{tabla, eventos:[…]}]}
            //
            // La ventana se calcula con el reloj de la BD (`NOW() - INTERVAL n SECOND`), NO con el de
            // node: contra dev la base es remota y una diferencia de reloj de segundos te haría perder
            // eventos o traer basura vieja. El caller pasa CUÁNTOS SEGUNDOS lleva la corrida.
            //
            // ALCANCE, para que no mienta: solo estas tablas y solo filas del usuario de la corrida.
            // No es un tail del binlog — dev es compartida y todo el equipo escribe ahí. Y no ve
            // DELETEs (el scrub borra ANTES de que exista el usuario, así que queda fuera igual).
            const seg = Math.max(1, num(a[0]) || 300);
            const uid = num(a[1]) || (await scalar<number>(
                'SELECT user_id FROM user_requests WHERE created_at >= NOW() - INTERVAL ? SECOND ORDER BY id DESC LIMIT 1', [seg]));
            if (!uid) { r = { user: null, tablas: [] }; break; }
            // `extra` es una expresión SQL opcional que da contexto legible en el hover. Cada tabla va en
            // su propio try: si una columna no existe en este ambiente, se pierde ESA tabla y no la vista
            // entera (la lección de F-64, donde un `l.product` ausente dejaba el panel en blanco).
            const TABLES: Array<{ t: string; where: string; extra?: string }> = [
                { t: 'users', where: 'id = ?', extra: "CONCAT('doc ', COALESCE(document_number,'—'))" },
                { t: 'user_requests', where: 'user_id = ?', extra: "CONCAT('estado ', user_request_status_id, COALESCE(CONCAT(' · flow ', flow_id), ''))" },
                { t: 'user_request_records', where: 'user_id = ?' },
                { t: 'risk_central_user_data', where: 'user_id = ?', extra: "CONCAT('central ', risk_central_id)" },
                { t: 'user_request_risk_central_user_data', where: 'user_request_id IN (SELECT id FROM user_requests WHERE user_id = ?)' },
                { t: 'user_summaries', where: 'user_id = ?' },
                { t: 'user_field_values', where: 'user_id = ?' },
                { t: 'creditop_x_user_requests_records', where: 'user_id = ?' },
                // LA RADICACIÓN al lender: un paso POSTERIOR al estado 11 que NO lo mueve. Sin esta
                // fila, una corrida que quedó en «Autorizada» es indistinguible de una donde el
                // paquete nunca llegó a la entidad (F-168). Sólo `CREDIT_COMPLETED` significa llegó.
                { t: 'lender_transactions',
                  where: 'user_request_id IN (SELECT id FROM user_requests WHERE user_id = ?)',
                  extra: "CONCAT('estado ', COALESCE((SELECT s.name FROM lender_transaction_statuses s WHERE s.id = status_id), 'SIN_ESTADO'))" },
                { t: 'logs', where: 'user_id = ?', extra: 'name' },
            ];
            // Las 9 tablas EN PARALELO: son SELECT independientes (cada uno con su try) y contra dev cada
            // uno paga ~100ms de round-trip. En serie eran ~1s por tick, y el panel pollea cada 2s durante
            // TODA la corrida → cargaba la BD (compartida) casi a la mitad del tiempo. En paralelo baja a
            // ~el más lento. Se preserva el ORDEN de TABLES (mapa por índice) para que la vista no baile.
            const tables = (await Promise.all(TABLES.map(async (d) => {
                try {
                    const rowList = await query(
                        `SELECT id, updated_at AS at,
                                (created_at >= NOW() - INTERVAL ? SECOND) AS nuevo,
                                ${d.extra ?? "''"} AS detalle
                           FROM \`${d.t}\`
                          WHERE ${d.where} AND updated_at >= NOW() - INTERVAL ? SECOND
                          ORDER BY updated_at, id LIMIT 60`, [seg, uid, seg]);
                    if (!rowList.length) return null;
                    return { tabla: d.t, eventos: rowList.map((f: any) => ({
                        id: f.id, at: f.at, op: Number(f.nuevo) === 1 ? 'INSERT' : 'UPDATE', detalle: String(f.detalle ?? ''),
                    })) };
                } catch { return null; /* tabla o columna ausente en este ambiente: se omite, no tumba la vista */ }
            }))).filter(Boolean);
            r = { user: uid, ventanaSeg: seg, tablas: tables };
            break;
        }
        case 'request-tables': { // las filas de UNA solicitud y su cliente, tabla por tabla → {ureq, user, tables:[{table, rows}]}
            // Para la consola de Probeta (la extensión): ver cómo va quedando la base mientras se avanza. SÓLO
            // LECTURA. A diferencia de `activity` no va por ventana de tiempo sino por la solicitud y su usuario, así que
            // en la base compartida no se cuela lo del equipo. No ve DELETEs. Los textos largos (los JSON de las
            // centrales) van completos hasta 40 KB y las credenciales del usuario no se leen.
            const ureq = num(a[0]);
            const uid = await scalar<number>('SELECT user_id FROM user_requests WHERE id = ?', [ureq]);
            if (!uid) { r = { ureq, user: null, tables: [] }; break; }
            const T: Array<{ t: string; where: string; p: number; limit?: number }> = [
                { t: 'user_requests', where: 'id = ?', p: ureq },
                { t: 'users', where: 'id = ?', p: uid },
                { t: 'user_request_records', where: 'user_id = ?', p: uid },
                { t: 'risk_central_user_data', where: 'user_id = ?', p: uid },
                { t: 'user_request_risk_central_user_data', where: 'user_request_id = ?', p: ureq },
                { t: 'user_summaries', where: 'user_id = ?', p: uid },
                { t: 'user_field_values', where: 'user_id = ?', p: uid },
                { t: 'creditop_x_user_requests_records', where: 'user_id = ?', p: uid },
                { t: 'lender_transactions', where: 'user_request_id = ?', p: ureq },
                { t: 'logs', where: 'user_id = ?', p: uid, limit: 40 },
            ];
            const SECRET = /password|remember_token|secret|token$/i;
            // Las columnas JSON llegan como OBJETO (con `String()` daban «[object Object]»): van como JSON completo, para
            // que la consola las muestre formateadas. Un tope alto por celda (40 KB) para que una respuesta enorme de una
            // central no ahogue el panel.
            const clip = (v: unknown) => {
                if (v == null) return null;
                if (v instanceof Date) return v.toISOString().replace('T', ' ').slice(0, 19);
                if (Buffer.isBuffer(v)) return `(${v.length} bytes)`;
                const t = typeof v === 'object' ? JSON.stringify(v) : String(v);
                return t.length > 40_000 ? `${t.slice(0, 40_000)}… (recortado: ${t.length} caracteres)` : t;
            };
            const tables = await Promise.all(T.map(async (d) => {
                try {
                    const rowList = await query(`SELECT * FROM \`${d.t}\` WHERE ${d.where} ORDER BY id DESC LIMIT ${d.limit ?? 30}`, [d.p]);
                    return { table: d.t, rows: rowList.map((row: any) => Object.fromEntries(Object.entries(row)
                        .filter(([k]) => !SECRET.test(k)).map(([k, v]) => [k, clip(v)]))) };
                } catch (e) { return { table: d.t, rows: [], error: (e as Error).message.split('\n')[0].slice(0, 120) }; }
            }));
            // LOS NOMBRES DE LOS NÚMEROS: para cada columna que apunta a un catálogo, el nombre de cada valor que aparece
            // (la consola lo muestra al pasar el mouse: `11` → «Autorizada»). Una consulta por catálogo, sólo con los
            // valores presentes; un catálogo que falte en este ambiente se omite.
            const LOOKUP: Record<string, { from: string; label: string; only?: string }> = {
                user_request_status_id: { from: 'user_request_statuses', label: 'name' },
                lender_id: { from: 'lenders', label: 'name' },
                risk_central_id: { from: 'risk_centrals', label: 'name' },
                creditop_x_user_requests_process_statuses_id: { from: 'creditop_x_user_requests_process_statuses', label: "CONCAT(name, COALESCE(CONCAT(' · ', description), ''))" },
                status_id: { from: 'lender_transaction_statuses', label: 'name', only: 'lender_transactions' },
                field_id: { from: 'fields', label: "CONCAT(name, COALESCE(CONCAT(' · ', description), ''))" },
                allied_branch_id: { from: 'allied_branches', label: 'name' },
                credit_line_id: { from: 'credit_lines', label: 'name' },
                user_profile_id: { from: 'user_profiles', label: 'name' },
            };
            const labels: Record<string, Record<string, string>> = {};
            await Promise.all(Object.entries(LOOKUP).map(async ([col, l]) => {
                const values = [...new Set(tables.filter((t) => !l.only || t.table === l.only)
                    .flatMap((t) => t.rows.map((row: any) => row[col])).filter((v) => v != null && /^\d+$/.test(String(v))))];
                if (!values.length) return;
                try {
                    const found = await query(`SELECT id, ${l.label} AS label FROM \`${l.from}\` WHERE id IN (?)`, [values]);
                    labels[col] = Object.fromEntries(found.map((f: any) => [String(f.id), String(f.label ?? '').slice(0, 160)]));
                } catch { /* catálogo ausente en este ambiente */ }
            }));
            r = { ureq, user: uid, tables, labels };
            break;
        }
        case 'decrypt-central': { // `<solicitud> <id de risk_central_user_data>` → {ok, central, plain} la respuesta de una central, DESCIFRADA
            // Para la consola de Probeta: la columna `data` va cifrada con el APP_KEY del backend (formato de Laravel). Sólo
            // lectura, nunca prod, y sólo una fila que sea del cliente de esa solicitud. La guarda de «cliente de prueba» la
            // pone el panel (`/api/ext/decrypt`).
            if (TARGET === 'prod') throw new Error('decrypt-central nunca corre en prod');
            const ureq = num(a[0]), rid = num(a[1]);
            const row = await one<{ data: string | null; central: string | null }>(
                `SELECT d.data, rc.name AS central FROM risk_central_user_data d
                   JOIN user_requests ur ON ur.user_id = d.user_id AND ur.id = ?
                   LEFT JOIN risk_centrals rc ON rc.id = d.risk_central_id
                  WHERE d.id = ? LIMIT 1`, [ureq, rid]);
            if (!row) { r = { ok: false, motivo: `la fila ${rid} no es del cliente de la solicitud ${ureq}` }; break; }
            if (!row.data) { r = { ok: true, central: row.central, plain: null }; break; }
            const { decryptLaravelString } = await import('../pkg/laravel-crypt.ts');
            const { appKey } = await import('../pkg/db.ts');
            try {
                let plain = decryptLaravelString(String(row.data), appKey());
                // `encrypt()` de Laravel serializa en PHP (`s:123:"…";`): se saca la envoltura si la trae.
                const ser = /^s:\d+:"([\s\S]*)";$/.exec(plain);
                if (ser) plain = ser[1];
                r = { ok: true, central: row.central, plain };
            } catch (e) { r = { ok: false, motivo: `no se pudo descifrar: ${(e as Error).message}` }; }
            break;
        }
        case 'orphans': { // solicitudes que apuntan a un usuario INEXISTENTE. `--fix` las borra.
            // Las produce mezclar ambientes: un `user_id` de una base insertado en otra (F-65). Quedan
            // como minas en la base COMPARTIDA — el siguiente que abra esa solicitud se come un 500
            // opaco de `lenders-v2` sin ningún contexto. Sin `--fix` solo reporta.
            const rowList = await query(
                `SELECT ur.id, ur.user_id, ur.allied_id, ur.user_request_status_id AS estado, ur.created_at
                   FROM user_requests ur LEFT JOIN users u ON u.id = ur.user_id
                  WHERE u.id IS NULL ORDER BY ur.id DESC LIMIT 200`);
            if (a[0] === '--fix' && rowList.length) {
                assertWriteAllowed();
                const ids = rowList.map((x: any) => x.id);
                await exec('DELETE FROM user_requests WHERE id IN (?)', [ids]);
                r = { huerfanas: rowList.length, borradas: ids.length, ids };
            } else {
                r = { huerfanas: rowList.length, filas: rowList,
                      nota: rowList.length ? 'corré con --fix para borrarlas (exige el guard de escritura)' : 'sin huérfanas' };
            }
            break;
        }
        case 'branches-of': // TODAS las sucursales de un comercio, para poder elegir contra CUÁL correr sin
            // depender de que esté quemada en .flows.json. Ordena por status (las activas primero) porque
            // un comercio grande arrastra sucursales viejas apagadas y no son las que se quieren probar.
            // → [{id, hash, name, status, lenders}]
            r = await query(
                `SELECT ab.id, ab.hash, COALESCE(ab.name,'') AS name, ab.status,
                        (SELECT COUNT(*) FROM lenders_by_allied_branches x
                          JOIN lenders l2 ON l2.id = x.lender_id AND l2.status = 1
                         WHERE x.allied_branch_id = ab.id) AS lenders
                   FROM allied_branches ab
                  WHERE ab.allied_id = ?
                  ORDER BY ab.status DESC, ab.id`,
                [num(a[0])],
            );
            break;
        case 'lender-sort': { // fija el ORDEN de los lenders del comercio (lenders_by_allieds.sort) desde una lista de ids
            // en orden. Es la palanca que respeta orderByGroupProbability DENTRO de cada bucket de probabilidad.
            assertWriteAllowed();
            const hash = a[0] ?? '';
            const ids = (a[1] ?? '').split(',').map((s) => Number(s.trim())).filter((n) => n > 0);
            const br = await one<{ allied_id: number }>('SELECT allied_id FROM allied_branches WHERE hash = ? LIMIT 1', [hash]);
            if (!br) throw new Error(`sucursal no encontrada: ${hash}`);
            let updated = 0;
            for (let i = 0; i < ids.length; i++) {
                const res = await exec('UPDATE lenders_by_allieds SET sort = ? WHERE allied_id = ? AND lender_id = ?', [i, br.allied_id, ids[i]]);
                updated += res.affectedRows;
            }
            r = { ok: true, allied_id: br.allied_id, order: ids, updated };
            break;
        }
        case 'lender-set': { // prende/apaga un lender por su status GLOBAL (lenders.status) — lo que el listado filtra.
            // OJO: es global (afecta todas las sucursales/comercios en LOCAL). Reversible. hash = solo para la API.
            assertWriteAllowed();
            const lenderId = num(a[1]);
            const status = a[2] === '1' ? 1 : 0;
            const res = await exec('UPDATE lenders SET status = ? WHERE id = ?', [status, lenderId]);
            r = { ok: true, lender_id: lenderId, status, affected: res.affectedRows, scope: 'global (lenders.status)' };
            break;
        }
        case 'ureq-categories': { // SÓLO LECTURA: la categoría que el motor registró en cada entidad para una solicitud.
            // La misma lectura que `bin/category.ts actual`, por solicitud y sin el simulador (que sólo corre en local): así
            // el panel la muestra también en qa, donde no hay predicción. La ÚLTIMA evaluación de cada entidad es la que vale
            // (confirmar el cupo la vuelve a evaluar). → {ureq, lenders: [{lenderId, lender, category}]}
            const ureq = num(a[0]);
            const rows = await query<{ lender_id: number; lender: string; category: string | null }>(
                `SELECT g.lender_id, l.name AS lender, c.name AS category
                   FROM user_requests ur
                   JOIN users_category_log g ON g.user_id = ur.user_id
                   JOIN lenders l ON l.id = g.lender_id
                   LEFT JOIN lender_users_categories c ON c.id = g.lender_users_category_id
                  WHERE ur.id = ?
                  ORDER BY g.id`, [ureq]);   // por usuario y no por hora: el sintético es nuevo en cada corrida (ver category.ts)
            const last = new Map<number, { lenderId: number; lender: string; category: string | null }>();
            for (const x of rows) last.set(Number(x.lender_id), { lenderId: Number(x.lender_id), lender: x.lender, category: x.category ?? null });
            r = { ureq, lenders: [...last.values()] };
            break;
        }
        case 'flow-id': // flow_id + status de un user_request (para asserts del flujo pre-aprobado/omit-experian)
            r = await one(
                'SELECT id, flow_id AS flowId, user_request_status_id AS status FROM user_requests WHERE id = ?',
                [num(a[0])],
            );
            break;
        case 'merchant-flags': { // los flags del COMERCIO de una sucursal → {hash, alliedId, allied, flags: {initial_fee: bool}}
            // Lectura, por el backoffice. Los flags son del comercio, no de la sucursal: cambiar uno cambia TODAS sus sucursales.
            const br = await one<{ alliedId: number; allied: string }>(
                'SELECT a.id AS alliedId, a.name AS allied FROM allied_branches ab JOIN allieds a ON a.id = ab.allied_id WHERE ab.hash = ? LIMIT 1',
                [String(a[0] ?? '')],
            );
            if (!br) { r = { ok: false, msg: `no encontré la sucursal ${a[0] ?? ''}` }; break; }
            const bo = await backoffice(['merchant', 'flags', String(br.alliedId)]);
            if (!bo.ok) { r = { ok: false, msg: `el backoffice no dio los flags: ${bo.msg}` }; break; }
            const all: any[] = bo.data?.merchant?.flowFlags ?? [];
            const flags = Object.fromEntries(MERCHANT_FLAGS.map((k) => [k, !!all.find((f) => f.key === k)?.value]));
            r = { ok: true, hash: String(a[0]), alliedId: br.alliedId, allied: br.allied, flags };
            break;
        }
        case 'merchant-flag-set': { // prende/apaga un flag del COMERCIO de una sucursal → {ok, alliedId, flag, value}
            // ⚠ Cambia el comercio entero (todas sus sucursales) y queda puesto después de la corrida. Va por el
            // backoffice, con sus validaciones y su auditoría. Sólo los flags de MERCHANT_FLAGS.
            assertWriteAllowed('merchant-flag-set');
            const flag = String(a[1] ?? '');
            if (!MERCHANT_FLAGS.includes(flag)) { r = { ok: false, msg: `flag desconocido: ${flag} — válidos: ${MERCHANT_FLAGS.join(', ')}` }; break; }
            const br = await one<{ allied_id: number }>('SELECT allied_id FROM allied_branches WHERE hash = ? LIMIT 1', [String(a[0] ?? '')]);
            if (!br) { r = { ok: false, msg: `no encontré la sucursal ${a[0] ?? ''}` }; break; }
            const value = a[2] === '1';
            const bo = await backoffice(['flag', 'set', String(br.allied_id), flag, value ? 'on' : 'off']);
            r = bo.ok ? { ok: true, alliedId: br.allied_id, flag, value } : { ok: false, msg: `el backoffice no cambió el flag: ${bo.msg}` };
            break;
        }
        case 'auto-onboarding-ok': { // ¿el COMERCIO de esta sucursal puede entrar por el auto-onboarding? → {ok, motivo, tiendas, habilitadas}
            // SÓLO LECTURA. Hacen falta dos cosas: una sucursal con credencial de tienda (el checkout entra por
            // ahí, no por la sucursal elegida) y que ESA sucursal esté en `auto_onboarding_allied_branches`.
            const branch = await one<{ allied_id: number }>('SELECT allied_id FROM allied_branches WHERE hash = ? LIMIT 1', [String(a[0] ?? '')]);
            const stores = branch
                ? (await query<{ hash: string }>(
                    'SELECT ab.hash FROM allied_ecommerce_credentials aec JOIN allied_branches ab ON ab.id = aec.allied_branch_id WHERE ab.allied_id = ?',
                    [branch.allied_id])).map((s) => s.hash)
                : [];
            const setting = await one<{ value: string }>("SELECT value FROM settings WHERE `key` = 'auto_onboarding_allied_branches' LIMIT 1").catch(() => null);
            let enabledHashes: string[] = [];
            try { enabledHashes = (JSON.parse(setting?.value ?? '{}').hashes ?? []).map(String); } catch { /* forma inesperada: nadie habilitado */ }
            const enabled = stores.filter((h) => enabledHashes.includes(h));
            r = {
                ok: enabled.length > 0, tiendas: stores, habilitadas: enabled,
                motivo: !branch ? 'sucursal no encontrada'
                    : !stores.length ? 'el comercio no tiene tienda online (ninguna sucursal con credencial ecommerce)'
                    : !enabled.length ? `su tienda (${stores.join(', ')}) no está en auto_onboarding_allied_branches`
                    : '',
            };
            break;
        }
        case 'is-corbeta': { // ¿esta SUCURSAL pertenece al grupo Corbeta? → {hash, alliedId, corbeta, selfManaged, allieds}
            // La lógica vive en `pkg/merchants.ts` porque la comparten este subcomando y `guided.spec.ts`.
            const hash = String(a[0] ?? '');
            r = { hash, ...(await branchCorbeta(hash)) };
            break;
        }
        case 'sucursal-check': { // ¿la sucursal ANUNCIADA es la que el backend le da a ese asesor? → {coincide, esperada, asesor, aviso[]}
            // SÓLO LECTURA: le pregunta al backend por el sub (lo mismo que hace el wizard) y lo
            // compara con el hash del catálogo. No escribe, no reasigna, no borra sesiones — devuelve
            // el desajuste y quien llama decide. Ver la cabecera de `pkg/preflight-branch.ts`.
            const d = await preflightBranch(String(a[0] ?? ''), TARGET, String(a[1] ?? ''));
            r = { ...d, aviso: mismatchNotice(d) };
            break;
        }
        default:
            throw new Error(`comando desconocido: ${cmd || '(vacío)'} — whois|assign|revoke|scrubphone|scrub-sinteticos|list|ecommerce-url|ecommerce-vinculo|synth-fill|lender-rt|flow-id|is-corbeta|sucursal-check`);
    }
    process.stdout.write(JSON.stringify(r, null, 2) + '\n');
    await close();
} catch (e) {
    process.stderr.write(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }) + '\n');
    await close();
    process.exit(1);
}
