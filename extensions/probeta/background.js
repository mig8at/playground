// Tocar el ícono abre el panel lateral.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

importScripts('lib/environment.js', 'lib/store.js');
const SETTINGS = { mimic: 'https://mimic.creditop.com' };

/* LA COMPRA DE LA TIENDA: `/ecommerce/{sucursal}/checkout?o=…` redirige en el servidor, así que la pestaña nunca la
 * muestra. Se la ve antes de navegar y se guarda: el contrato de la sucursal (para armar la próxima compra) en
 * `probeta.checkouts`, por ambiente y sucursal, y el pedido con su persona en `probeta.lastCheckout`, que el panel toma
 * (lib/store.js). Nunca en producción. */
chrome.webNavigation?.onBeforeNavigate.addListener(async ({ url, frameId, tabId }) => {
  if (frameId !== 0) return;
  const c = ProbetaStore.parseCheckout(url);
  if (!c) return;
  const env = ProbetaEnv.detect(url).env;
  if (!env || env === 'prod') return;
  const got = await chrome.storage.local.get('probeta.checkouts');
  const all = got['probeta.checkouts'] || {};
  if (c.contract) all[`${env}:${c.branch}`] = { origin: c.origin, contract: c.contract, at: c.at };
  await chrome.storage.local.set({ 'probeta.checkouts': all, 'probeta.lastCheckout': { ...c, contract: undefined, env, tabId } });
});

/* ¿El código del celular lo simula Mimic en este ambiente? Sí, si el backend le pidió a Mimic generar uno en los últimos
 * dos minutos: entonces cualquier código vale. Si no (qa y dev hoy usan el servicio de verdad), la página no escribe un
 * código que va a ser rechazado. */
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.type !== 'otpViaMimic') return false;
  const m = ProbetaEnv.mimicFor(msg.env, SETTINGS);
  if (!m) { reply(false); return false; }
  fetch(`${m.base}/api/requests?limit=300`)
    .then((r) => r.json())
    .then((rows) => reply(rows.some((r) => r.provider === 'otp' && r.space === m.space && r.route === 'generate'
      && Date.now() - Date.parse(r.time) < 120000)))
    .catch(() => reply(false));
  return true;
});

/* Si Mimic no simula el código (qa, dev y staging hoy), se lee del servicio de OTP de la empresa, que lo guarda y lo
 * publica en #qa-messages: `POST /api/otp/latest` (el último del celular, sin el código) y `POST /api/otp/decrypt` (el
 * código, por celular y `created_at`). Es interno: se llega con la VPN de dev. Sólo se piden los celulares de las
 * personas de Probeta (los manda la página con la persona activa), nunca en producción ni local. Mismo camino que el
 * harness (harness/pkg/otp-service.ts). */
const OTP_SERVICE = 'http://otp-service.inertia-develop:8083';
const otpPost = (path, body) => fetch(OTP_SERVICE + path, { method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body), signal: AbortSignal.timeout(6000) }).then(async (r) => ({ status: r.status, json: await r.json().catch(() => null) }));

async function otpCode(env, phone) {
  if (!['qa', 'dev', 'staging'].includes(env) || !/^3\d{9}$/.test(phone || '')) return { error: 'no aplica' };
  // El código se genera justo antes de abrir la pantalla: se espera hasta 20 s uno de los últimos 10 minutos.
  for (let i = 0; i < 10; i++) {
    let latest;
    try { latest = await otpPost('/api/otp/latest', { identifier: phone }); } catch { return { error: 'sin VPN' }; }
    const at = latest.json?.created_at;
    if (latest.status === 200 && at && Date.now() - Date.parse(at) < 600000) {
      const r = await otpPost('/api/otp/decrypt', { identifier: phone, created_at: at }).catch(() => null);
      if (r?.status === 200 && r.json?.code) return { code: String(r.json.code) };
      return { error: 'no lo reveló' };
    }
    await new Promise((ok) => setTimeout(ok, 2000));
  }
  return { error: 'no llegó' };
}

/* LA IDENTIDAD DE PRUEBA: aprueba (o rechaza) la identidad de la solicitud como el backoffice, por el endpoint de
 * pruebas de legacy-backend (`POST /api/identity/testing/manual-validation`), que sólo existe donde el backend tiene
 * MIMIC_ENABLED prendida (antes IDENTITY_TESTING_MANUAL_VALIDATION, que sigue valiendo). Por la VPN, como el OTP; nunca en producción. */
const BACKEND = {
  local: 'http://localhost/api',
  dev: 'http://legacy-backend.inertia-develop/api',
  qa: 'http://legacy-backend-qa.inertia-develop/api',
};

async function identity(env, request, action) {
  const base = BACKEND[env];
  if (!base || !/^\d+$/.test(String(request || ''))) return { error: `En ${env || 'este ambiente'} no hay cómo` };
  let res;
  try {
    res = await fetch(`${base}/identity/testing/manual-validation`, {
      method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ user_request_id: Number(request), action }), signal: AbortSignal.timeout(20000),
    });
  } catch { return { error: env === 'local' ? 'El backend local no contesta' : 'Sin VPN: no llego al backend' }; }
  const json = await res.json().catch(() => null);
  if (res.status === 404 && !json?.message?.includes('Solicitud')) return { error: `El backend de ${env} no tiene prendida la validación de pruebas` };
  if (!res.ok) return { error: json?.message || `El backend contestó ${res.status}` };
  // Con una entidad que valida con ADO el backend deja el veredicto de ADO y dice qué validación abrir en la pantalla de
  // estado (`provider: ado`, `riskCentralUserId`).
  return { ok: true, status: json?.data?.status, provider: json?.data?.provider, adoId: json?.data?.riskCentralUserId };
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.type === 'identity') { identity(msg.env, msg.request, msg.action).then(reply); return true; }
  if (msg?.type !== 'otpCode') return false;
  otpCode(msg.env, msg.phone).then(reply);
  return true;
});
