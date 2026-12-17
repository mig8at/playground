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
