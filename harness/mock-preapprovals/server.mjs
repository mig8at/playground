// Mock del MS de pre-aprobaciones (github/pre-approvals-service · POST /v1/preapprovals/check).
// Devuelve respuestas DETERMINISTAS para un happy path: todas las cards pre-aprobadas con
// cupo + cuotas, sin depender de los proveedores externos (tars-dev/welli intermitentes) ni
// de la frontera synth (rechazos reales). Cero dependencias.
//
// Contrato (LenderPreApprovalResultSchema del wizard + openapi del MS):
//   req:  { applicant_id, merchant_id, lending_product_key, lending_product_id, amount?, allied_branch_hash?, user_request_id? }
//   resp: { id, applicant_id, lending_product_key, lending_product_id, status, approved_amount?, available?,
//           probability?, probability_color?, sort?, pre_approved_lender?, transaction_id?, checked_at, transaction_data }
//
// Estado: por defecto "approved". Override global por env MOCK_PA_STATUS, o por request
// (?status=rejected|pending|approved  ·  header x-mock-status  ·  body.force_status).
//
// ⚠ Salvo `creditop_x`, que lo decide el motor del backend local como en el servicio real (abajo, ENGINE_LENDERS).
//
// Uso:  node mock-preapprovals/server.mjs   (o  bin/mock-preapprovals start)
//   env: MOCK_PA_PORT (8095) · MOCK_PA_STATUS (approved) · MOCK_PA_CUPO (25000000) · MOCK_PA_RATE (0.0188)
//        · MOCK_PA_ENGINE_LENDERS (sin definir: toda creditop_x por el motor · lista de ids · none)

import http from "node:http";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

// status POR lender: el panel escribe un JSON { "<lender_id>": "approved|rejected|pending", ... } acá.
// El mock lo lee en CADA request (para cambiar sin reiniciar) y matchea por lending_product_id (= lender.id).
const STATUS_FILE = process.env.MOCK_PA_STATUS_FILE || "/tmp/mock-pa-statuses.json";
function lenderStatusFor(req) {
      try {
            const map = JSON.parse(readFileSync(STATUS_FILE, "utf8"));
            return map[String(req.lending_product_id)] || map[String(req.lending_product_key)] || null;
      } catch {
            return null;
      }
}

const PORT = Number(process.env.MOCK_PA_PORT || 8095);
const FORCE = (process.env.MOCK_PA_STATUS || "approved").toLowerCase();
const QUOTA = Number(process.env.MOCK_PA_CUPO || 25_000_000);
const RATE = Number(process.env.MOCK_PA_RATE || 0.0188); // 1.88% M.V — lo que muestran las cards
// Tipo de fianza de Credifamilia: "2" Anticipada (la medida en prod) · "1" Vencida, que se radica como «Mensual».
const CF_GUARANTEE = process.env.MOCK_PA_CF_GUARANTEE_TYPE === "1" ? "1" : "2";
const DELAY = Number(process.env.MOCK_PA_DELAY_MS || 0); // ms antes de responder → ver el loader de pre-aprobado en las cards rt≠0
const TERMS = [12, 24, 36, 48];

// cuota mensual por amortización francesa (mismo formato que muestran las cards)
const installment = (amount, term) => Math.round((amount * RATE) / (1 - Math.pow(1 + RATE, -term)));

// transaction_data por-lender (lo que leen los extractores del marketplace). Para el resto,
// null → la card usa el camino genérico (credit_lines + CalculateLoanFinancialsUc).
function txData(key, amount) {
      const k = String(key || "").toLowerCase();
      if (k === "welli" || k.includes("welli")) {
            const plan = {};
            for (const t of TERMS) plan[t] = { resultado: true, cuota_asignacion: installment(amount, t) };
            return { plan_de_cuotas: plan }; // extractWelliInstallments
      }
      if (k === "credifamilia" || k.includes("credifamilia")) {
            // CredifamiliaPayloadBuilder lee EXACTAMENTE estas cinco claves y revienta sin ellas:
            // sin `transaction_data` lanza RuntimeException, y con un `guarantee_type` fuera del par
            // esperado también. El síntoma que se ve desde afuera es `CP050 · error durante el cálculo
            // del plan de pagos` — un mensaje que no nombra ninguno de estos campos.
            //
            // MEDIDO en producción (2026-08-23):
            //   · la tasa dominante de sus créditos cerrados es 1,82 % MENSUAL (950 de ~1.700),
            //     y acá va el EFECTIVO ANUAL porque el builder lo divide entre 100:
            //     (1,0182^12 − 1) × 100 ≈ 24,18
            //   · `max_amount` = 12.000.000, el tope de su línea de crédito
            //
            // ⚠ NO MEDIDO — valor plausible, no real: `life_insurance_percentage`. `guarantee_type` y
            // `guarantee_percentage` sí se midieron: la respuesta queda en `logs`
            // (name='credifamilia.pre-approval.check'). Si algún día
            // importan para lo que se está probando, sacalos de una respuesta real y actualizá esto.
            return {
                  annual_effective_rate: 24.18,      // medido (derivado del 1,82 % mensual)
                  max_amount: 12000000,              // medido (tope de la línea de crédito)
                  guarantee_type: CF_GUARANTEE,      // medido — '2' = FIANZA_ANTICIPADA (22 radicaciones en prod, 2026-09-28)
                  guarantee_percentage: 0.18,        // medido — DECIMAL (0.18 = 18 %) en logs credifamilia.pre-approval.check de prod
                  life_insurance_percentage: 0.1,    // NO medido
            };
      }
      if (k === "meddipay") {
            // extractMeddipayTermOptions: [{term:minTerm, installment:maxInstallment}, {term:maxTerm, installment:minInstallment}]
            return {
                  commercialOffer: [
                        {
                              idGroup: "MOCK_STD",
                              displayTextGroup: "Oferta mock",
                              minTerm: 12,
                              maxTerm: 36,
                              minInstallment: installment(amount, 36), // término largo → cuota baja
                              maxInstallment: installment(amount, 12), // término corto → cuota alta
                        },
                  ],
            };
      }
      if (k === "prami") {
            return { quotas: TERMS.map((t) => ({ term: t, quotaValue: installment(amount, t) })) }; // extractPramiQuotas
      }
      return null; // genérico
}

function build(req, status) {
      const amount = Number(req.amount) > 0 ? Number(req.amount) : 600_000;
      const base = {
            id: randomUUID(),
            applicant_id: String(req.applicant_id ?? ""),
            lending_product_key: String(req.lending_product_key ?? ""),
            lending_product_id: String(req.lending_product_id ?? ""),
            status,
            checked_at: new Date().toISOString(),
            transaction_id: `mock-${req.lending_product_key ?? "x"}-${Date.now()}`,
      };
      if (status === "pending") {
            return { ...base, approved_amount: null, available: null, transaction_data: null };
      }
      if (status === "rejected") {
            return {
                  ...base,
                  approved_amount: null,
                  available: 0,
                  pre_approved_lender: false,
                  probability: "Rechazado",
                  probability_color: "text-info",
                  sort: 2,
                  transaction_data: null,
            };
      }
      // approved
      return {
            ...base,
            approved_amount: String(amount),
            available: QUOTA,
            pre_approved_lender: true,
            probability: "Pre aprobado",
            probability_color: "text-success",
            sort: 1,
            transaction_data: txData(req.lending_product_key, amount),
      };
}

/* ── LAS CLAVES QUE EL SERVICE REAL RECONOCE ────────────────────────────────────────────────────
 *
 * ⚠ ESTE MOCK ACEPTABA CUALQUIER CLAVE, Y ESO LO VOLVÍA UN ORÁCULO FALSO. El servicio de verdad las
 * valida contra un registro CERRADO (`internal/core/domain/lending_product.go`,
 * `LendingProductKey.Validate`) y su handler corta con **400 «invalid lending product key»** ANTES de
 * mirar nada más — antes del caso de uso, así que no llega al 404 genérico de «not found». Acá se
 * echaba de vuelta lo que llegara, siempre aprobado — así que una corrida local con la clave
 * equivocada se veía idéntica a una sana. Costó un caso concreto: los slugs de BCP en la base local eran
 * `bcp-consumo`/`bcp-vehicular` con guion medio (dev y producción los tienen con guion BAJO), el front
 * arma la clave con el slug del lender, y el registro de la decisión no llegaba a ningún lado sin que
 * nada se pusiera rojo.
 *
 * La lista se copia a mano del registro del microservicio. Es duplicación, sí — pero de un CONTRATO
 * que es el mismo en todos los ambientes, no de un id que difiere por base; y no tenerla es peor: un
 * mock que acepta lo que el original rechaza no está simulando, está tapando. */
const KNOWN_KEYS = new Set([
      "bancolombia_bnpl",
      "bancolombia_consumer_loan",
      "sistecredito",
      "meddipay",
      "creditop_x",
      "welli",
      "credifamilia",
      "prami",
      "flamingo",
      "bcp_consumo",
      "bcp_vehicular",
      "credito365",
]);

/* Los alias de entrada, como `lendingProductKeyAliases` del servicio (en `develop` desde su #97): el
 * front manda `lenders.slug` como clave, y Materiales tiene slug propio. El servicio lo normaliza a
 * `credifamilia` ANTES de validar, así que Salud y Materiales comparten la fila y se distinguen por
 * `lending_product_id`. Hacé lo mismo acá: sin esto el preaprobado de Materiales da 400 en local. */
const KEY_ALIASES = { "credifamilia-materiales": "credifamilia", "banco-finandina": "creditop_x" };

/* ── LAS ENTIDADES QUE SE DECIDEN CON EL MOTOR DE VERDAD ───────────────────────────────────────────
 * Para `creditop_x` el servicio real NO inventa: llama a `POST /api/loans/lender/available-quota` del backend y
 * adapta la respuesta (`internal/infra/lending_products/creditop_x/adapter.go`): aprobada si `has_quota` y
 * `status = approved`, con `approved_amount = quota_details.max_requestable` y la respuesta entera como
 * `transaction_data`. El mock hace lo mismo contra el backend LOCAL, para TODA clave `creditop_x` (las CreditopX y
 * Finandina por alias): aprobar con un cupo fijo escondía la política de la entidad. Hasta el 2026-12-11 sólo lo hacía
 * con Finandina (149): Rogans X salía aprobada sin la respuesta del motor, la tarjeta llegaba sin cuota mínima, el
 * campo «Cuota inicial» del listado no aparecía y la solicitud se elegía con `initial_fee` 0 (en qa, 600.001).
 *
 * `MOCK_PA_ENGINE_LENDERS` acota: sin definir, todas; `149,64`, sólo esas; `none`, ninguna (todo con cupo fijo). Un
 * estado pedido para la entidad (`?status`, `x-mock-status`, `force_status` o el archivo del panel) sigue mandando
 * sobre el motor: así se fuerza un rechazo. `MOCK_PA_STATUS` (el global) no: el motor decide. */
const ENGINE_SPEC = process.env.MOCK_PA_ENGINE_LENDERS;
const ENGINE_LENDERS = ENGINE_SPEC === undefined ? null
      : new Set(String(ENGINE_SPEC).toLowerCase() === "none" ? [] : String(ENGINE_SPEC).split(",").map((v) => v.trim()).filter(Boolean));
const byEngine = (req) => ENGINE_LENDERS === null || ENGINE_LENDERS.has(String(req.lending_product_id));
const BACKEND = process.env.MOCK_PA_BACKEND || "http://localhost";

async function fromEngine(req) {
      const r = await fetch(`${BACKEND}/api/loans/lender/available-quota`, {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json" },
            body: JSON.stringify({
                  user_id: Number(req.applicant_id),
                  lender_id: Number(req.lending_product_id),
                  ...(req.user_request_id ? { user_request_id: Number(req.user_request_id) } : {}),
            }),
      });
      const raw = await r.json().catch(() => null);
      const d = raw?.data ?? {};
      const approved = d.has_quota === true && d.status === "approved";
      const base = build(req, approved ? "approved" : "rejected");
      if (!approved) return { ...base, rejection_reason: d.reason ?? raw?.reason ?? null, transaction_data: raw };
      const amount = Number(d.quota_details?.max_requestable ?? 0);
      return { ...base, approved_amount: String(amount), available: amount, transaction_data: raw };
}

function norm(s) {
      const v = String(s || "").toLowerCase();
      return v === "rejected" || v === "pending" || v === "approved" ? v : "approved";
}

const server = http.createServer((r, res) => {
      if (r.method === "GET") {
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ ok: true, service: "mock-preapprovals", force: FORCE, cupo: QUOTA, delay: DELAY, cfGuarantee: CF_GUARANTEE }));
            return;
      }
      if (r.method === "POST" && r.url.startsWith("/v1/preapprovals/check")) {
            let body = "";
            r.on("data", (c) => (body += c));
            r.on("end", async () => {
                  let req = {};
                  try {
                        req = JSON.parse(body || "{}");
                  } catch {
                        /* payload vacío/ inválido → defaults */
                  }
                  const u = new URL(r.url, "http://x");

                  // La clave primero, como el servicio real: si no está en su catálogo, nada de lo de
                  // abajo llega a pasar. Mismo código y misma forma que devuelve él.
                  const requestedKey = String(req.lending_product_key ?? "");
                  const keyValue = KEY_ALIASES[requestedKey] ?? requestedKey;
                  req.lending_product_key = keyValue;
                  if (!KNOWN_KEYS.has(keyValue)) {
                        console.log(`[mock-pa] ${keyValue || "(vacía)"}#${req.lending_product_id ?? "-"} → 400 clave desconocida`);
                        res.writeHead(400, { "content-type": "application/json" });
                        res.end(
                              JSON.stringify({
                                    error: "invalid lending product key",
                                    details: `lending product not found: ${keyValue}`,
                              }),
                        );
                        return;
                  }

                  // precedencia: override explícito del request → status por lender (archivo del panel) → motor (creditop_x) → global.
                  const asked = u.searchParams.get("status") || r.headers["x-mock-status"] || req.force_status || lenderStatusFor(req);
                  const status = norm(asked || FORCE);
                  const useEngine = keyValue === "creditop_x" && !asked && byEngine(req);
                  let payload;
                  try {
                        payload = useEngine ? await fromEngine(req) : build(req, status);
                  } catch (e) {
                        console.log(`[mock-pa] ${keyValue}#${req.lending_product_id} → 502 el motor no contestó: ${e.message}`);
                        res.writeHead(502, { "content-type": "application/json" });
                        res.end(JSON.stringify({ error: "upstream failed", details: String(e.message) }));
                        return;
                  }
                  console.log(
                        `[mock-pa] ${payload.lending_product_key}#${payload.lending_product_id} amount=${req.amount ?? "-"} ur=${req.user_request_id ?? "-"} → ${payload.status}${useEngine ? ` (motor: ${payload.approved_amount ?? payload.rejection_reason})` : ""}${DELAY ? ` (+${DELAY}ms)` : ""}`,
                  );
                  const send = () => {
                        res.writeHead(200, { "content-type": "application/json" });
                        res.end(JSON.stringify(payload));
                  };
                  // Delay opcional (MOCK_PA_DELAY_MS): retrasa la respuesta para VER el loader de pre-aprobado.
                  if (DELAY > 0) setTimeout(send, DELAY);
                  else send();
            });
            return;
      }
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "not_found", details: `${r.method} ${r.url}` }));
});

server.listen(PORT, () => {
      console.log(
            `mock-preapprovals → http://localhost:${PORT}/v1/preapprovals/check  (force=${FORCE} · cupo=${QUOTA} · rate=${RATE} · delay=${DELAY}ms · fianza CF=${CF_GUARANTEE})`,
      );
});
