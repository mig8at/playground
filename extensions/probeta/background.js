// Tocar el ícono abre el panel lateral.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

importScripts('lib/environment.js');
const SETTINGS = { mimic: 'https://mimic.creditop.com', localMimic: 'http://localhost:8131' };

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

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.type !== 'otpCode') return false;
  otpCode(msg.env, msg.phone).then(reply);
  return true;
});
