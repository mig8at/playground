// El panel lateral de Probeta (la extensión de pruebas a mano del wizard). Lo que se escribe queda en chrome.storage (una persona y un perfil por máquina);
// lo que cambia la base o el mock lo hace el panel del harness (`/api/ext/*` en localhost:5195), que sabe dictarle al
// lambda de cada ambiente. Cada prueba es una persona nueva: no se da de baja ni se borra a nadie. Sin credenciales acá.
const API = 'http://localhost:5195/api/ext';
const $ = (id) => document.getElementById(id);
const PERSON = ['doc', 'firstName', 'lastName', 'phone', 'email', 'amount', 'issueDate'];
// La fecha de expedición por defecto: la del harness (`syntheticDates` en `pkg/date-trio.ts`), posterior a la mayoría de edad.
const ISSUE_DATE = '2010-08-20';
// `quanto`: el ingreso que estima Experian (Acierta+Quanto). Vacío = el mismo ingreso de arriba; 0 = no estima.
const PROFILE = ['occupation', 'income', 'months', 'score', 'negatives', 'consulted', 'quanto'];
const PRESETS = {
  approves: { occupation: 'Empleado', income: '2500000', months: '13', score: '700', negatives: '0', consulted: '1', quanto: '', experian: 'ok' },
  unemployed: { occupation: 'Sin empleo', income: '0', months: '0', score: '650', negatives: '0', consulted: '1', quanto: '', experian: 'ok' },
  lowScore: { occupation: 'Empleado', income: '2500000', months: '13', score: '420', negatives: '3', consulted: '6', quanto: '', experian: 'ok' },
  noExperian: { occupation: 'Empleado', income: '2500000', months: '13', score: '700', negatives: '0', consulted: '1', quanto: '', experian: 'empty' },
};
let target = null;       // el ambiente de la pestaña activa (local, dev, qa, staging) o null si no es el wizard
let tabId = null;
let experian = 'ok';
let lastUreq = null;

// ── el ambiente, por el host de la pestaña ──────────────────────────────────────────────────────────────────────
function targetOf(url) {
  try {
    const h = new URL(url).host;
    if (/^(localhost|127\.0\.0\.1):5174$/.test(h)) return 'local';
    if (!/\.dev\.creditop\.com$/.test(h) || !/originaciones/.test(h)) return null;
    if (/-qa\./.test(h)) return 'qa';
    if (/-stg\.|staging/.test(h)) return 'staging';
    return 'dev';
  } catch { return null; }
}
const ureqOf = (url) => { try { const m = /\/(\d{5,9})(?=\/|$)/.exec(new URL(url).pathname); return m ? Number(m[1]) : null; } catch { return null; } };

// La entrada del flujo de la pestaña: `{origen}/{flujo}/{sucursal}` (autogestión o asesor), como arranca el caminador.
let entryBase = null;
const entryOf = (url) => { try { const u = new URL(url); const m = /^\/([a-z-]+)\/([0-9a-f]{8})(?=\/|$)/.exec(u.pathname); return m ? `${u.origin}/${m[1]}/${m[2]}` : null; } catch { return null; } };
// EN CURSO: la pestaña ya pasó de la pantalla del monto (`…/solicitar`). Desde ahí la persona es la de esa solicitud: sus
// datos se bloquean, para no rellenar ni leer el OTP de otra. El perfil de las centrales sigue editable: se vuelve a dictar
// antes de enviar los datos personales. Para otra persona, «Nueva solicitud».
const inProgress = (url) => { try { return /^\/[a-z-]+\/[0-9a-f]{8}\/(?!solicitar\/?$)[^/]/.test(new URL(url).pathname); } catch { return false; } };
function lockPerson(locked) {
  for (const k of PERSON) $(k).disabled = locked;
  $('newPerson').disabled = locked || !target;
  $('lockNote').hidden = !locked;
}

// `#tab=<id>`: el panel atado a UNA pestaña (abierto como página, o para probarlo) en vez de seguir a la activa.
const pinnedTab = Number(new URLSearchParams(location.hash.slice(1)).get('tab')) || null;
async function syncTab() {
  const [tab] = pinnedTab ? [await chrome.tabs.get(pinnedTab).catch(() => null)] : await chrome.tabs.query({ active: true, currentWindow: true });
  tabId = tab?.id ?? null;
  target = tab?.url ? targetOf(tab.url) : null;
  const env = $('env');
  env.textContent = target ?? 'no es el wizard';
  env.className = 'chip ' + (target === 'qa' || target === 'local' ? 'ok' : target ? 'warn' : '');
  const note = $('envNote');
  note.hidden = !(target === 'dev' || target === 'staging');
  note.className = 'note warn';
  note.textContent = `En ${target} las centrales no se dictan (F-149).`;
  for (const b of ['ready', 'fill']) $(b).disabled = !target;
  entryBase = tab?.url ? entryOf(tab.url) : null;
  lockPerson(!!target && inProgress(tab?.url));
  const u = tab?.url ? ureqOf(tab.url) : null;
  if (u !== lastUreq) {
    lastUreq = u; lastStatus = null; $('reqLine').textContent = u ? String(u) : '';
    renderDb(); renderDocs(); renderVoucher();
    restore(u).finally(() => { refreshDb(); refreshDocs(true); refreshVoucher(true); });
  }
  renderStep(tab?.url);
  await trackScreen(tab?.url);
  renderFlow();
}

// ── EL PASO: un solo botón a todo el ancho, debajo de «Nueva solicitud» y «Rellenar», que aparece según la pantalla de
// la pestaña y desaparece cuando se pasó. Cada paso es una pantalla que en las pruebas no se puede resolver como la persona:
//   · `…/<solicitud>/continue` («Solicitud en validación de usuario»): el asesor terminó y el cliente seguiría desde el link
//     del WhatsApp, que no le llega a nadie. «Continuar aquí» lleva la pestaña a `/self-service/<sucursal>/<solicitud>/
//     confirmation`, como si lo hubiera abierto (lo mismo que el harness en el traspaso).
//   · `…/<solicitud>/identity-validation` («Estamos validando tus datos»): la selfie de ADO no se puede hacer desde un
//     Chrome de escritorio. «Aprobar identidad» la aprueba a mano como el admin (`/api/ext/identity` → `dbops
//     identity-approve`, lo mismo que el panel con sus celulares) y vuelve a `…/confirmation`, que ya la saltea.
function stepOf(url) {
  try {
    const u = new URL(url || '');
    let m = /^\/(?:merchant|self-service)\/([0-9a-f]{8})\/(\d{5,9})\/continue/.exec(u.pathname);
    if (m) return { kind: 'handoff', label: 'Continuar aquí', note: 'Como el cliente, con el link que le llegaría por WhatsApp.',
      url: `${u.origin}/self-service/${m[1]}/${m[2]}/confirmation` };
    m = /^(\/[^/]+\/[0-9a-f]{8}\/\d{5,9})\/(identity-validation|validar-persona)/.exec(u.pathname);
    if (m) return { kind: 'identity', label: 'Aprobar identidad', note: 'A mano, como el admin: la selfie no se puede hacer desde acá. No prueba la validación real.',
      url: `${u.origin}${m[1]}/confirmation` };
  } catch { /* sin URL */ }
  return null;
}
let step = null;
function renderStep(url) {
  step = target ? stepOf(url) : null;
  $('step').hidden = !step;
  if (!step) return;
  $('stepBtn').textContent = step.label;
}
$('stepBtn').onclick = async () => {
  if (!step) return;
  const btn = $('stepBtn'), current = step;
  btn.disabled = true;
  try {
    if (current.kind === 'identity') {
      const r = await api('/identity', { ureq: lastUreq, phone: $('phone').value });
      if (!r.ok) return say(`No se aprobó: ${r.detail || r.error}`, 'bad');
      say('');
    } else {
      say('');
    }
    // En la MISMA pestaña; al cambiar la ruta el botón desaparece solo.
    await chrome.tabs.update(tabId, { url: current.url });
  } catch (e) { say(`No se pudo: ${e.message}`, 'bad'); }
  finally { btn.disabled = false; }
};

// ── lo guardado ─────────────────────────────────────────────────────────────────────────────────────────────────
async function load() {
  const s = await chrome.storage.local.get(['person', 'profile', 'preset']);
  const p = s.person || {};
  for (const k of PERSON) $(k).value = p[k] || (k === 'amount' ? '5000000' : k === 'issueDate' ? ISSUE_DATE : '');
  applyPreset(s.preset || 'approves', s.profile);
}
const save = () => chrome.storage.local.set({
  person: Object.fromEntries(PERSON.map((k) => [k, $(k).value.trim()])),
  profile: Object.fromEntries(PROFILE.map((k) => [k, $(k).value.trim()])),
  preset: document.querySelector('#presets .on')?.dataset.p || '',
});
function applyPreset(name, values) {
  const v = values || PRESETS[name] || PRESETS.approves;
  for (const k of PROFILE) $(k).value = v[k] ?? PRESETS.approves[k];
  experian = (PRESETS[name] || {}).experian || 'ok';
  document.querySelectorAll('#presets button').forEach((b) => b.classList.toggle('on', b.dataset.p === name));
}

// ── el servidor del panel ───────────────────────────────────────────────────────────────────────────────────────
async function api(path, body) {
  const sep = path.includes('?') ? '&' : '?';
  const r = await fetch(`${API}${path}${sep}target=${encodeURIComponent(target)}`, body
    ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
  const j = await r.json().catch(() => ({}));
  if (!r.ok && !j.detail && !j.detalle) throw new Error(j.error || `el panel contestó ${r.status}`);
  return j;
}
const say = (text, kind = '') => { const l = $('log'); l.textContent = text; l.className = 'log ' + kind; };
const digits = (s) => String(s || '').replace(/\D/g, '');

async function refreshState() {
  const doc = digits($('doc').value);
  const st = $('state');
  st.hidden = true;
  if (!target || doc.length < 6 || $('doc').disabled) return;
  try {
    const s = await api(`/state?doc=${doc}`);
    if (!s.active) return;
    st.hidden = false;
    const last = s.requests?.[0];
    st.textContent = `Ya tiene cliente: ${s.active.name}${last ? ` · última ${last.id}` : ''}`;
    st.className = 'state warn';
  } catch { /* sin red: no se dice nada */ }
}

const profileBody = () => ({
  doc: digits($('doc').value), firstName: $('firstName').value.trim().toUpperCase(), lastName: $('lastName').value.trim().toUpperCase(),
  occupation: $('occupation').value, income: Number(digits($('income').value)), months: Number(digits($('months').value)),
  score: Number(digits($('score').value)), negatives: Number(digits($('negatives').value)), consulted: Number(digits($('consulted').value)),
  quanto: $('quanto').value.trim() === '' ? undefined : Number(digits($('quanto').value)),
  delinquencies: Number(digits($('negatives').value)), experian, modes: { ...modes },
});
async function dictate() {
  const r = await api('/dictate', profileBody());
  return { ok: !!r.ok, text: r.ok ? 'centrales dictadas' : (r.detalle || 'no se dictó') };
}

// ── los botones ─────────────────────────────────────────────────────────────────────────────────────────────────
async function freshPerson() {
  const p = await api('/person');
  $('doc').value = p.doc; $('phone').value = p.phone; $('firstName').value = p.firstName; $('lastName').value = p.lastName; $('email').value = p.email;
  save(); refreshState(); $('otp').textContent = '—';
}
$('newPerson').onclick = async () => {
  try { await freshPerson(); say(''); }
  catch (e) { say(`No pude armar otra persona: ${e.message}`, 'bad'); }
};
// Copiar la persona: los campos de arriba, una línea por dato, para pegarlos donde haga falta (sigue andando con la persona
// bloqueada por una solicitud en curso: son los datos de esa solicitud).
const PERSON_LABELS = { doc: 'Cédula', firstName: 'Nombre', lastName: 'Apellido', phone: 'Celular', email: 'Correo', amount: 'Monto', issueDate: 'Expedición' };
$('personCopy').onclick = async () => {
  const text = PERSON.map((k) => [PERSON_LABELS[k], $(k).value.trim()]).filter(([, v]) => v).map(([l, v]) => `${l}: ${v}`).join('\n');
  if (!text) { say('No hay datos de la persona para copiar.', 'warn'); return; }
  try {
    await navigator.clipboard.writeText(text);
    const b = $('personCopy'); b.textContent = '✓';
    setTimeout(() => { b.textContent = '⧉'; }, 1200);
  } catch (e) { say(`No pude copiar: ${e.message}`, 'bad'); }
};
// NUEVA SOLICITUD: persona nueva (cédula, celular y correo sin cliente activo), centrales dictadas y la pestaña al inicio del
// flujo con el monto. No da de baja ni borra a nadie: el cliente y la solicitud anteriores quedan en la base.
$('ready').onclick = async () => {
  if (!entryBase) { say('Abrí el wizard de una sucursal en esta pestaña (autogestión o asesor).', 'bad'); return; }
  $('ready').disabled = true; say('…');
  const wanted = { ...modes };
  switchBusy = true;
  try {
    await freshPerson();
    const d = await dictate();
    await refreshSwitch(false); // la cédula es nueva: no tiene pedidos, y lo elegido se le pide ahora
    modes = { ...modes, ...wanted };
    const switched = await applySwitch();
    const amount = digits($('amount').value) || '5000000';
    lockPerson(false);
    await chrome.tabs.update(tabId, { url: `${entryBase}/solicitar?amount=${amount}` });
    // La solicitud anterior ya no es la de la pestaña: la nueva la crea el backend al validar el código.
    lastUreq = null; lastStatus = null; $('reqLine').textContent = '';
    const bad = switched.filter((t) => t.includes(':'));
    say(!d.ok ? d.text : bad.length ? `Conmutador: ${bad.join(' · ')}` : switched.length ? `Conmutador: ${switched.join(' · ')}` : '', !d.ok || bad.length ? 'warn' : '');
  } catch (e) { say(`No se armó la solicitud nueva: ${e.message}`, 'bad'); }
  finally { switchBusy = false; }
  $('ready').disabled = false;
};
$('fill').onclick = async () => {
  if (tabId == null) return;
  const data = Object.fromEntries(PERSON.map((k) => [k, $(k).value.trim()]));
  data.amount = digits(data.amount); data.phone = digits(data.phone); data.doc = digits(data.doc);
  data.firstName = data.firstName.toUpperCase(); data.lastName = data.lastName.toUpperCase();
  await readOtp();   // el de ESTE momento: el de la firma se genera después del del ingreso
  data.otp = digits($('otp').textContent);
  try {
    const r = await chrome.tabs.sendMessage(tabId, { type: 'fill', data });
    const warn = r?.warnings?.length ? ` ⚠ ${r.warnings.join(' · ')}` : '';
    say(r?.warnings?.length ? warn.trim() : r?.filled?.length ? '' : 'Nada que rellenar acá.', r?.warnings?.length ? 'warn' : '');
  } catch { say('La página no contesta: recargala (la extensión se carga al abrirla).', 'warn'); }
};
document.querySelectorAll('#presets button').forEach((b) => b.onclick = () => { applyPreset(b.dataset.p); save(); });
for (const k of [...PERSON, ...PROFILE]) $(k).addEventListener('change', () => { save(); if (k === 'doc') refreshState(); });

// ── el OTP ──────────────────────────────────────────────────────────────────────────────────────────────────────
async function readOtp() {
  const phone = digits($('phone').value);
  if (!target || phone.length < 10) { $('otp').textContent = '—'; return; }
  try { const r = await api(`/otp?phone=${phone}`); $('otp').textContent = r.code || '—'; $('otp').title = r.code ? `${r.source}${r.at ? ` · ${r.at}` : ''}` : 'todavía no se generó'; }
  catch { $('otp').textContent = '—'; }
}
$('otpRefresh').onclick = readOtp;
$('otpCopy').onclick = () => { const c = $('otp').textContent; if (/\d/.test(c)) navigator.clipboard.writeText(c); };

// ── EL RECORRIDO: una línea de tiempo de bolitas que se llenan con las pantallas por las que pasa la pestaña. ─────
// Los pasos FIJOS salen siempre, en el orden del wizard; los OPCIONALES (los que dependen del comercio o la entidad) sólo si
// la pestaña pasó por ahí. Lo anterior a la pantalla actual se da por hecho aunque no se haya visto (el panel se abrió a
// mitad), con la hora sólo si se vio. El último punto, «Autorizada (11)», lo dice la BASE (el estado de la solicitud), y un
// estado de cancelación o rechazo lo pinta en rojo. Las horas viven en `chrome.storage.session` por pestaña: se van al
// cerrar el navegador. Los nombres de las pantallas, los que maneja el caminador (`dev/walk-wizard.ts`).
const FLOW = [
  ['monto', 'Monto', (s, q) => s === 'solicitar' && !/phone/i.test(q.get('step') || '')],
  ['phone', 'Celular', (s, q) => s === 'solicitar' && /phone/i.test(q.get('step') || '')],
  ['otp', 'Código (OTP)', (s) => s === 'otp'],
  ['personal', 'Datos personales', (s) => /^(personal-info|save-personal-info)$/.test(s)],
  ['kyc', 'Validando datos', (s) => /^(kyc-processing|validating|validando)$/.test(s), true],
  ['employment', 'Empleo', (s) => s === 'employment-info'],
  ['abaco', 'Ingresos (Ábaco)', (s) => s === 'abaco', true],
  ['additional', 'Formulario adicional', (s) => /^(dynamic-form|additional-info)$/.test(s), true],
  ['lenders', 'Entidades', (s) => s === 'lenders'],
  ['handoff', 'Traspaso al cliente', (s) => s === 'continue', true],
  ['confirmation', 'Confirmación', (s) => s === 'confirmation'],
  ['identity', 'Identidad', (s) => /^(identity-validation|validar-persona)/.test(s)],
  ['downPayment', 'Cuota inicial', (s) => s === 'down-payment', true],
  ['paymentDate', 'Fecha de pago', (s) => /^(first-payment-date|payment-schedule)$/.test(s)],
  ['documents', 'Documentos', (s) => s === 'sign-documents', true],
  ['signature', 'Firma', (s) => /^(otp-validation|waiting-signature)$/.test(s)],
  ['approved', 'Aprobado', (s) => /^(loan-approved|approved)$/.test(s), true],
];
const ORDER = Object.fromEntries(FLOW.map(([k], i) => [k, i]));
let lastStatus = null;            // { status, statusName } de la solicitud, de la última lectura de la base
let visits = {};                  // { clave: 'HH:MM' } de esta pestaña
let current = null;               // la clave de la pantalla actual, o `{ unknown: segmento }`
function screenOf(url) {
  try {
    const u = new URL(url);
    const segs = u.pathname.split('/').filter(Boolean);
    if (segs.length < 3 || !/^[0-9a-f]{8}$/.test(segs[1])) return null;
    // `/flujo/sucursal/solicitar` o `/flujo/sucursal/<solicitud o celular>/<pantalla>/…`
    const s = /^\d+$/.test(segs[2]) ? (segs[3] || '') : segs[2];
    if (!s) return null;
    const hit = FLOW.find(([, , m]) => m(s, u.searchParams));
    return hit ? hit[0] : { unknown: s };
  } catch { return null; }
}
async function trackScreen(url) {
  if (tabId == null) return;
  const key = `flow:${tabId}`;
  visits = (await chrome.storage.session.get(key))[key] || {};
  current = target ? screenOf(url) : null;
  if (typeof current !== 'string') return;
  // Volver al monto después de haber pasado del código es OTRA solicitud: se empieza de cero.
  if (current === 'monto' && Object.keys(visits).some((k) => ORDER[k] > ORDER.otp)) visits = {};
  if (!visits[current]) {
    visits[current] = new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hour12: false });
    await chrome.storage.session.set({ [key]: visits });
  }
}
function renderFlow() {
  const box = $('flow');
  if (!target || !current) { box.innerHTML = ''; return; }
  const unknown = typeof current === 'object' ? current.unknown : null;
  // El punto de la pantalla actual en el orden: una desconocida va justo después de lo último que se vio.
  const seen = Object.keys(visits).map((k) => ORDER[k]).filter((i) => i != null);
  const at = unknown ? Math.max(-1, ...seen) + 0.5 : ORDER[current];
  const items = FLOW.filter(([k, , , optional]) => !optional || visits[k] || k === current)
    .map(([k, label]) => ({ k, label, pos: ORDER[k], time: visits[k] || '' }));
  if (unknown) items.push({ k: 'unknown', label: unknown.replace(/-/g, ' '), pos: at, time: '' });
  items.sort((a, b) => a.pos - b.pos);
  const st = Number(lastStatus?.status), name = String(lastStatus?.statusName || '');
  const authorized = st === 11, failed = /cancel|rechaz|negad|desist|expir|anulad/i.test(name);
  for (const it of items) it.state = authorized || it.pos < at ? 'done' : it.pos === at ? 'cur' : 'pend';
  items.push({ k: 'end', label: failed ? name : 'Autorizada (11)', state: authorized ? 'done' : failed ? 'bad' : 'pend', time: '' });
  box.innerHTML = '';
  items.forEach((it, i) => {
    const row = document.createElement('div'); row.className = 'st';
    const rail = document.createElement('div'); rail.className = 'rail';
    rail.appendChild(Object.assign(document.createElement('span'), { className: `dot ${it.state}`, textContent: it.state === 'done' ? '✓' : it.state === 'bad' ? '✕' : '' }));
    if (i < items.length - 1) rail.appendChild(Object.assign(document.createElement('span'), { className: `line ${it.state === 'done' ? 'done' : ''}` }));
    const lbl = document.createElement('div'); lbl.className = `lbl ${it.state}`;
    const name = document.createElement('span');
    if (it.state === 'cur') { name.append(Object.assign(document.createElement('b'), { textContent: it.label }), ' ', Object.assign(document.createElement('span'), { className: 'now', textContent: '· ahora' })); }
    else name.textContent = it.label;
    lbl.append(name, Object.assign(document.createElement('time'), { textContent: it.time }));
    row.append(rail, lbl); box.appendChild(row);
  });
}

// ── LA CONSOLA: las tablas que toca la solicitud, una pestaña por tabla, con sus filas (las de esta solicitud y su cliente,
// no «lo último que se escribió»: la base de qa es compartida), en una tabla horizontal: primero las columnas que importan
// de esa tabla, después las demás. Un objeto JSON o un texto largo se toca y se abre entero, formateado, debajo. Lo que cambió desde la lectura anterior queda resaltado unos segundos. Sólo
// lectura (`/api/ext/tables` → `dbops request-tables`), cada 5 s y sólo con una solicitud en la pestaña.
// LAS COLUMNAS QUE APORTAN, por tabla y en este orden. Afuera lo repetido (el usuario o la solicitud en tablas que ya son
// de ella), lo cifrado (`data` de las centrales) y lo interno. «Todas las columnas», abajo, muestra el resto.
const SHOW = {
  user_requests: ['id', 'user_request_status_id', 'lender_id', 'amount', 'final_amount', 'initial_fee', 'fee_number', 'fee_value', 'rate',
    'selected_payment_date', 'disbursed_at', 'self_management', 'updated_at'],
  users: ['id', 'first_name', 'surname', 'document_type', 'document_number', 'expedition_date', 'date_of_birth', 'cell_phone', 'email',
    'onboarding_channel', 'validated', 'manual_validation', 'status', 'updated_at'],
  user_request_records: ['user_request_status_id', 'comment', 'update_by', 'created_at'],
  risk_central_user_data: ['id', 'risk_central_id', 'score', 'data', 'request', 'additional_info', 'created_at'],
  user_request_risk_central_user_data: ['id', 'risk_central_user_data_id', 'created_at'],
  user_summaries: ['agildata', 'mareigua', 'tusdatos', 'datacredito', 'quanto', 'abaco', 'updated_at'],
  user_field_values: ['field_id', 'form_id', 'value', 'file_name', 'created_at'],
  creditop_x_user_requests_records: ['creditop_x_user_requests_process_statuses_id', 'status', 'updated_at'],
  logs: ['method', 'description', 'request', 'response', 'created_at'],
};
// Para una tabla sin lista (p. ej. `lender_transactions`): todo menos esto.
const NOISE = /^(user_id|user_request_id|allied_id|allied_branch_id|uuid|deleted_at|new_id|is_test|mobile_created|manual_register|headers)$/;
let dbAllCols = false;
const SHORT = { user_request_records: 'ur_records', risk_central_user_data: 'centrales', user_request_risk_central_user_data: 'ur_centrales',
  user_summaries: 'summaries', user_field_values: 'field_values', creditop_x_user_requests_records: 'creditop_x', lender_transactions: 'lender_tx' };
const HOT_MS = 20000;
// ── LO ÚLTIMO QUE SE LEYÓ de cada solicitud (tablas, documentos, voucher), en memoria y en `chrome.storage.session` (vive
// mientras Chrome esté abierto, aunque se cierre el panel). Al volver a una pestaña se pinta eso al instante y se refresca
// detrás; lo que nunca se leyó muestra un esqueleto del tamaño final, para que nada salte al llegar.
const seen = new Map();
const SEEN_MAX = 12;
function remember(ureq, part, value) {
  if (!ureq) return;
  const e = seen.get(ureq) || {};
  e[part] = value; e.at = Date.now();
  seen.delete(ureq); seen.set(ureq, e);
  while (seen.size > SEEN_MAX) seen.delete(seen.keys().next().value);
  try {
    const json = JSON.stringify(e);
    if (json.length < 400000) chrome.storage?.session?.set({ [`probeta.seen.${ureq}`]: e });
  } catch { /* sin almacenamiento de sesión */ }
}
async function recall(ureq) {
  if (!ureq) return null;
  if (seen.has(ureq)) return seen.get(ureq);
  try {
    const got = await chrome.storage?.session?.get(`probeta.seen.${ureq}`);
    const e = got?.[`probeta.seen.${ureq}`];
    if (e) { seen.set(ureq, e); return e; }
  } catch { /* sin almacenamiento de sesión */ }
  return null;
}
/** Pinta lo recordado de `ureq` (si sigue siendo la solicitud de la pestaña) antes de leer de nuevo. */
async function restore(ureq) {
  const e = await recall(ureq);
  if (!e || ureq !== lastUreq) return;
  if (e.db && db.ureq !== ureq) {
    db = e.db; dbPrev = new Map(); dbChanged = new Map(); dbDetail = null;
    for (const t of db.tables || []) for (const row of t.rows) dbPrev.set(`${t.table}:${row.id}`, row);
    applyRequestLine();
    renderDb();
  }
  if (e.docs && docs.ureq !== ureq) { docs = { ...e.docs, error: '' }; renderDocs(); }
  if (e.voucher && voucher.ureq !== ureq) { voucher = { ...e.voucher, error: '' }; renderVoucher(); }
}
/** Una fila gris que late, del alto de lo que va a llegar. */
const bone = (cls = '', style = '') => `<span class="bone ${cls}"${style ? ` style="${style}"` : ''}></span>`;

let db = { ureq: null, tables: [], at: '' }, dbTab = 'user_requests', dbPrev = new Map(), dbChanged = new Map(), dbBusy = false;
async function refreshDb() {
  if (!target || !lastUreq || dbBusy) { renderDb(); return; }
  dbBusy = true;
  try {
    const asked = lastUreq;
    const r = await api(`/tables?ureq=${asked}`);
    if (asked !== lastUreq) { dbBusy = false; return refreshDb(); }
    if (db.ureq !== lastUreq) { dbPrev = new Map(); dbChanged = new Map(); dbDetail = null; }
    const now = Date.now(), first = dbPrev.size === 0;
    for (const t of r.tables || []) for (const row of t.rows) {
      const key = `${t.table}:${row.id}`, before = dbPrev.get(key);
      if (!first && !before) dbChanged.set(key, { at: now, cols: new Set(Object.keys(row)), isNew: true });
      else if (before) {
        const cols = Object.keys(row).filter((c) => before[c] !== row[c]);
        if (cols.length) dbChanged.set(key, { at: now, cols: new Set(cols), isNew: false });
      }
      dbPrev.set(key, row);
    }
    db = { ureq: lastUreq, tables: r.tables || [], labels: r.labels || {}, at: new Date().toLocaleTimeString('es-CO', { hour12: false }) };
    // El estado y la entidad de la solicitud salen de aquí mismo (antes, de un dictamen aparte): el final del recorrido y
    // la línea de arriba.
    applyRequestLine();
    remember(lastUreq, 'db', db);
  } catch (e) { db = { ...db, error: e.message }; }
  dbBusy = false;
  renderDb();
}
function applyRequestLine() {
  const ur = db.tables?.find((x) => x.table === 'user_requests')?.rows?.[0];
  if (!ur || db.ureq !== lastUreq) return;
  lastStatus = { status: ur.user_request_status_id, statusName: db.labels?.user_request_status_id?.[String(ur.user_request_status_id)] || '' };
  const lender = db.labels?.lender_id?.[String(ur.lender_id)];
  $('reqLine').textContent = `${lastUreq}${lender ? ` · ${lender}` : ''}`;
  renderFlow();
}
/** ¿Es un objeto o una lista en JSON? Devuelve el valor ya parseado, o `undefined`. */
const jsonOf = (v) => { if (typeof v !== 'string' || !/^[\[{]/.test(v)) return undefined; try { return JSON.parse(v); } catch { return undefined; } };
let dbDetail = null;   // { key, col }: la celda abierta abajo de la tabla
// LO CIFRADO: `risk_central_user_data.data` (la respuesta de la central) va cifrado con el APP_KEY del backend. La celda dice
// «🔒 cifrado» y, al tocarla, el panel la descifra (`/api/ext/decrypt`, sólo clientes de prueba) y se abre debajo. Una vez
// por fila: queda guardado mientras no cambie.
const dbPlain = new Map();   // `${id}:${valor cifrado}` → { plain } | { error } | { loading: true }
const isCipher = (table, col) => table === 'risk_central_user_data' && col === 'data';
async function decryptRow(row) {
  const k = `${row.id}:${row.data}`;
  if (dbPlain.has(k)) return;
  dbPlain.set(k, { loading: true }); renderDb();
  try {
    const r = await api(`/decrypt?ureq=${lastUreq}&id=${row.id}`);
    dbPlain.set(k, r.ok ? { plain: r.plain ?? '' } : { error: r.detail || 'no se pudo' });
  } catch (e) { dbPlain.set(k, { error: e.message }); }
  renderDb();
}
function renderDb() {
  const tabs = $('dbTabs'), rows = $('dbRows'), foot = $('dbFoot');
  $('dbConsole').hidden = !lastUreq || !target;
  $('dbEmpty').hidden = !$('dbConsole').hidden;
  if (!lastUreq || !target) return;
  if (db.ureq !== lastUreq) {
    tabs.innerHTML = Array.from({ length: 6 }, (_, i) => bone('tabbone', `width:${[78, 52, 64, 48, 70, 40][i]}px`)).join('');
    rows.innerHTML = `<div class="skel">${bone('headbone')}${Array.from({ length: 4 }, (_, i) => bone('rowbone', `width:${[92, 70, 84, 60][i]}%`)).join('')}</div>`;
    foot.innerHTML = bone('footbone');
    return;
  }
  const now = Date.now(), hot = (key) => { const c = dbChanged.get(key); return c && now - c.at < HOT_MS ? c : null; };
  tabs.innerHTML = '';
  for (const t of db.tables) {
    const b = Object.assign(document.createElement('button'), { className: `tab${t.table === dbTab ? ' on' : ''}`, title: t.error || t.table });
    const recent = t.rows.some((row) => hot(`${t.table}:${row.id}`));
    b.append(SHORT[t.table] || t.table, Object.assign(document.createElement('span'), { className: `n${t.rows.length ? ' has' : ''}`, textContent: t.error ? '!' : t.rows.length }));
    if (recent) b.append(Object.assign(document.createElement('span'), { className: 'hot', textContent: ' ●' }));
    b.onclick = () => { dbTab = t.table; dbDetail = null; renderDb(); };
    tabs.appendChild(b);
  }
  const t = db.tables.find((x) => x.table === dbTab) || db.tables[0];
  let hidden = 0;
  const keep = rows.querySelector('.grid')?.scrollLeft || 0, keepPre = rows.querySelector('.detail pre')?.scrollTop || 0;
  rows.innerHTML = '';
  if (!t || !t.rows.length) rows.innerHTML = `<div class="empty">${t?.error ? `No se pudo leer: ${t.error}` : 'Sin filas para esta solicitud todavía.'}</div>`;
  else {
    // LAS COLUMNAS: primero las que importan de esa tabla, después las demás; afuera las que están vacías en todas las filas.
    const all = [...new Set(t.rows.flatMap((r) => Object.keys(r)))];
    const filled = all.filter((c) => t.rows.some((r) => r[c] != null && r[c] !== ''));
    const curated = SHOW[t.table] ? SHOW[t.table].filter((c) => filled.includes(c)) : filled.filter((c) => !NOISE.test(c));
    const cols = dbAllCols ? [...curated, ...filled.filter((c) => !curated.includes(c))] : curated;
    hidden = filled.length - curated.length;
    const wrap = Object.assign(document.createElement('div'), { className: 'grid' });
    const table = document.createElement('table');
    const head = table.createTHead().insertRow();
    for (const c of cols) head.appendChild(Object.assign(document.createElement('th'), { textContent: c }));
    const body = table.createTBody();
    for (const row of t.rows) {
      const key = `${t.table}:${row.id}`, chg = hot(key);
      const tr = body.insertRow();
      if (chg?.isNew) tr.className = 'new';
      for (const c of cols) {
        const v = row[c], obj = jsonOf(v);
        const td = tr.insertCell();
        if (chg && !chg.isNew && chg.cols.has(c)) td.classList.add('chg');
        if (v == null) { td.textContent = 'NULL'; td.classList.add('null'); continue; }
        // Un objeto se resume en la celda («{…} 12 claves») y se abre formateado abajo; un texto largo, igual.
        // Un número de catálogo (estado, entidad, central…): se ve el número y, al pasar el mouse, la misma celda dice su
        // NOMBRE en su lugar (sin tooltip). Las dos van en la celda; el CSS muestra una u otra.
        const label = (c !== 'status_id' || t.table === 'lender_transactions') ? db.labels?.[c]?.[String(v)] : undefined;
        if (label) {
          td.classList.add('enum');
          td.append(Object.assign(document.createElement('span'), { className: 'num', textContent: String(v) }),
            Object.assign(document.createElement('span'), { className: 'name', textContent: label }));
          continue;
        }
        if (isCipher(t.table, c)) {
          td.textContent = '🔒 cifrado';
          td.classList.add('open', 'cipher');
          if (dbDetail?.key === key && dbDetail.col === c) td.classList.add('sel');
          td.onclick = () => { const same = dbDetail?.key === key && dbDetail.col === c; dbDetail = same ? null : { key, col: c }; if (!same) decryptRow(row); renderDb(); };
          continue;
        }
        const text = obj !== undefined ? (Array.isArray(obj) ? `[…] ${obj.length}` : `{…} ${Object.keys(obj || {}).length} claves`) : String(v);
        td.textContent = text;
        td.title = obj !== undefined ? 'Ver el objeto' : String(v);
        if (obj !== undefined || String(v).length > 40) {
          td.classList.add('open');
          if (dbDetail?.key === key && dbDetail.col === c) td.classList.add('sel');
          td.onclick = () => { dbDetail = dbDetail?.key === key && dbDetail.col === c ? null : { key, col: c }; renderDb(); };
        }
      }
    }
    wrap.appendChild(table); rows.appendChild(wrap);
    wrap.scrollLeft = keep;
    // EL DETALLE: la celda elegida, entera, con el JSON formateado.
    const row = dbDetail && t.rows.find((r) => `${t.table}:${r.id}` === dbDetail.key);
    if (row && dbDetail.col in row) {
      const cipher = isCipher(t.table, dbDetail.col), dec = cipher ? dbPlain.get(`${row.id}:${row[dbDetail.col]}`) : null;
      const v = cipher ? (dec?.loading ? 'Descifrando…' : dec?.error ? `No se pudo descifrar: ${dec.error}` : dec?.plain ?? '') : row[dbDetail.col];
      const obj = jsonOf(v);
      const det = Object.assign(document.createElement('div'), { className: 'detail' });
      const bar = Object.assign(document.createElement('div'), { className: 'bar' });
      const copy = Object.assign(document.createElement('button'), { textContent: 'Copiar' });
      copy.onclick = () => navigator.clipboard.writeText(obj !== undefined ? JSON.stringify(obj, null, 2) : String(v));
      const close = Object.assign(document.createElement('button'), { textContent: '✕' });
      close.onclick = () => { dbDetail = null; renderDb(); };
      bar.append(Object.assign(document.createElement('span'), { textContent: `${SHORT[t.table] || t.table} · id ${row.id} · ${dbDetail.col}${cipher ? ' · descifrado' : ''}` }), copy, close);
      det.append(bar, Object.assign(document.createElement('pre'), { textContent: obj !== undefined ? JSON.stringify(obj, null, 2) : String(v) }));
      rows.appendChild(det);
      det.querySelector('pre').scrollTop = keepPre;
    }
  }
  const recentCount = [...dbChanged.values()].filter((c) => now - c.at < HOT_MS).length;
  foot.innerHTML = '';
  const all = Object.assign(document.createElement('button'), { className: 'link', textContent: dbAllCols ? 'menos columnas' : `todas las columnas (+${hidden})`, hidden: !hidden && !dbAllCols });
  all.onclick = () => { dbAllCols = !dbAllCols; renderDb(); };
  foot.append(Object.assign(document.createElement('span'), { textContent: `${db.at}${db.error ? ' · ⚠ ' + db.error : ''}${recentCount ? ` · ● ${recentCount} cambio(s)` : ''}` }), all);
}

// ── LA SOLICITUD, abajo, en seis pestañas: Recorrido, Base, Documentos, Voucher, Categorías y Cascada. La elegida se recuerda en esta máquina.
let pane = 'flow';
try { pane = localStorage.getItem('probeta.pane') || 'flow'; } catch { /* sin almacenamiento */ }
function renderPanes() {
  for (const b of document.querySelectorAll('#ptabs button')) {
    const on = b.dataset.pane === pane;
    b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on));
  }
  for (const p of ['flow', 'db', 'docs', 'voucher', 'cats', 'cascade']) $(`pane-${p}`).hidden = p !== pane;
}
document.querySelectorAll('#ptabs button').forEach((b) => b.addEventListener('click', () => {
  pane = b.dataset.pane;
  try { localStorage.setItem('probeta.pane', pane); } catch { /* sin almacenamiento */ }
  renderPanes();
  if (pane === 'docs') refreshDocs(true);
  if (pane === 'voucher') refreshVoucher(true);
  if (pane === 'cats') refreshCats(true);
  if (pane === 'cascade') refreshCascade(true);
}));
renderPanes();

// ── LAS CATEGORÍAS (`/api/ext/categories`): con el hash de la sucursal de la pestaña, cada entidad que decide con
// categorías, cada categoría en orden con lo que pide y lo que tiene el cliente de arriba (el perfil de las centrales), y
// cuál ganaría. Es la réplica de Flow, no el motor: con una solicitud en la pestaña, al lado va lo que el motor REGISTRÓ
// (`users_category_log`), que es lo que vale. Lo que Probeta no dicta (edad, género, historia) es del mock: va marcado.
// Se vuelve a pedir al cambiar el perfil, la pestaña o, con solicitud, cada 15 s.
const hashOf = (url) => { try { return /^\/[a-z-]+\/([0-9a-f]{8})(?=\/|$)/.exec(new URL(url).pathname)?.[1] ?? null; } catch { return null; } };
let cats = { key: '', data: null, error: '' }, catsAt = 0, catsBusy = false;
const catsKey = () => JSON.stringify([target, entryBase && hashOf(entryBase), lastUreq, experian, ...PROFILE.map((k) => $(k).value.trim())]);
async function refreshCats(force = false) {
  if (pane !== 'cats' || catsBusy) return;
  const hash = entryBase ? hashOf(entryBase) : null;
  if (!target || !hash) { cats = { key: '', data: null, error: '' }; renderCats(); return; }
  const key = catsKey();
  if (!force && key === cats.key && (!lastUreq || Date.now() - catsAt < 15000)) return;
  catsBusy = true; catsAt = Date.now();
  if (key !== cats.key) $('catsNote').textContent = 'Leyendo las categorías de la sucursal…';
  const b = profileBody();
  const qs = new URLSearchParams({ hash, occupation: b.occupation, income: b.income, months: b.months, score: b.score, negatives: b.negatives,
    consulted: b.consulted, delinquencies: b.delinquencies, experian: b.experian, ...(lastUreq ? { ureq: lastUreq } : {}) });
  try { const r = await api(`/categories?${qs}`); cats = { key, data: r.error ? null : r, error: r.error || '' }; }
  catch (e) { cats = { key, data: null, error: e.message }; }
  finally { catsBusy = false; }
  renderCats();
}
const el = (tag, cls, text) => Object.assign(document.createElement(tag), cls ? { className: cls } : {}, text != null ? { textContent: text } : {});
function renderCats() {
  const note = $('catsNote'), list = $('catsList');
  list.replaceChildren();
  const d = cats.data;
  if (!target || !(entryBase && hashOf(entryBase))) { note.textContent = 'Abrí el wizard de una sucursal en esta pestaña.'; note.className = 'catnote'; return; }
  if (cats.error) { note.textContent = cats.error; note.className = 'catnote warn'; return; }
  if (!d) return;
  note.className = 'catnote';
  note.textContent = `${d.branch.allied} · ${d.branch.name} (${d.branch.hash}). Predicción de la réplica de Flow con el perfil de arriba`
    + (d.ureq ? `; al lado, lo que registró el motor en ${d.ureq}.` : '; con una solicitud en la pestaña sale lo que registró el motor.')
    + ` Del mock: ${Object.entries(d.shown).map(([k, v]) => `${k} ${v}`).join(' · ')}.`;
  const without = [];
  for (const l of d.lenders) {
    if (!l.rows.length) { without.push(`${l.name} (${l.engine})`); continue; }
    const box = el('section', 'lender');
    const head = el('div', 'lhead');
    head.append(el('strong', '', l.name), el('span', 'rt', `rt${l.rt} · ${l.engine}`));
    box.append(head);
    const verdict = el('p', 'verdict');
    verdict.append(el('span', l.predicted ? 'ok' : 'bad', `Predice: ${l.predicted ?? 'ninguna'}`));
    if (l.registered) {
      verdict.append(document.createTextNode(' · '), el('span', l.match ? 'ok' : 'warn', `motor: ${l.registered.category ?? 'ninguna'}${l.match ? ' ✓' : ' ≠'}`));
    } else if (d.ureq) verdict.append(document.createTextNode(' · '), el('span', 'dim', 'el motor todavía no la evaluó'));
    box.append(verdict);
    for (const row of l.rows) {
      const det = el('details', 'cat' + (row.won ? ' won' : row.ok ? ' ok' : ' no'));
      if (row.won) det.open = true;
      const sum = el('summary');
      const fails = row.requirements.filter((q) => !q.ok);
      sum.append(el('span', 'mark', row.won ? '★' : row.ok ? '✓' : '✗'), el('span', 'cname', row.label),
        el('span', 'why', row.won ? (row.policyAmount != null ? `$ ${Number(row.policyAmount).toLocaleString('es-CO')}` : 'gana') : row.ok ? 'gana otra antes' : fails.map((q) => q.label).join(', ')));
      det.append(sum);
      const ul = el('ul', 'reqs');
      for (const q of row.requirements.filter((x) => x.restricts || !x.ok)) {
        const li = el('li', q.ok ? (q.warn ? 'warn' : 'ok') : 'bad');
        li.append(el('span', 'rl', q.label), el('span', 'rv', `pide ${q.asks} · tiene ${q.has}${q.assumed ? ' (mock)' : ''}`));
        if (q.warn) li.append(el('span', 'rw', q.warn));
        ul.append(li);
      }
      if (!ul.children.length) ul.append(el('li', 'dim', 'No restringe nada.'));
      det.append(ul);
      box.append(det);
    }
    list.append(box);
  }
  if (without.length) list.append(el('p', 'catnote', `Sin categorías (decide otro): ${without.join(' · ')}.`));
}
for (const k of PROFILE) $(k).addEventListener('change', () => refreshCats());
document.querySelectorAll('#presets button').forEach((b) => b.addEventListener('click', () => setTimeout(() => refreshCats(), 0)));

// ── LA CASCADA (`/api/ext/cascade`): las centrales en el orden en que el backend las consulta —Ágil Data, Mareigua (sólo si
// Ágil Data no trajo información), TusDatos, Experian (si la sucursal lo compra)— y, al final, de cuál salió el ingreso.
// ANTES de que se consulten, tocar una bolita cambia lo que va a contestar esa central. Ágil Data y Mareigua: «mock» (el lambda
// contesta lo de «Centrales») ↔ «sin datos» (el lambda contesta sin aportes), dictado al lambda. Y, si el backend tiene el CONMUTADOR de centrales (`/api/ext/switch`, sólo local),
// las cuatro suman «falla» (el backend la da por caída: 503, o la excepción de Experian, sin caer al fixture) y «real» (el
// proveedor de verdad, con cualquier cédula: con datos inventados se ve el error del proveedor). DESPUÉS, cada bolita dice lo que pasó: ✓
// contestó el lambda o el real, ! cayó al fixture (F-139) o no trajo información, ✗ falló a propósito, ○ no se consultó.
const MODE_TEXT = { ok: 'mock', empty: 'sin datos', fail: 'falla', real: 'real' };
const DICTATED = ['agildata', 'mareigua'];
let modes = { agildata: 'ok', mareigua: 'ok', tusdatos: 'ok', experian: 'ok' };
chrome.storage.local.get('modes').then((r) => { if (r.modes) modes = { ...modes, ...r.modes }; renderCascade(); }).catch(() => {});
let casc = { key: '', data: null, error: '' }, cascAt = 0, cascBusy = false;
// Lo que dice el conmutador del backend para la cédula del formulario: si se puede usar y qué tiene pedido.
let sw = { available: false, why: '', overrides: {}, key: '' };
// Mientras «Nueva solicitud» o un escenario le piden algo al conmutador, la lectura de cada pocos segundos no adopta lo del
// backend: leería la cédula antes del pedido y devolvería «real» o «falla» a «mock».
let switchBusy = false;
const expByHash = {};
async function refreshSwitch(adopt = true) {
  const doc = digits($('doc').value);
  const key = JSON.stringify([target, doc]);
  try {
    const r = await api(`/switch?doc=${doc}`);
    sw = { ...r, key };
    // El backend manda: un pedido que venció vuelve a «mock»; uno hecho por otro lado se ve. Sin cédula no hay pedidos que
    // leer: lo elegido (una bolita o un escenario) espera a «Nueva solicitud» y no se borra.
    if (adopt && !switchBusy && sw.available && doc.length >= 6) for (const c of Object.keys(modes)) {
      const o = sw.overrides?.[c];
      if (o) modes[c] = o.mode === 'mock' ? (modes[c] === 'empty' ? 'empty' : 'ok') : o.mode;
      else if (modes[c] === 'fail' || modes[c] === 'real') modes[c] = 'ok';
    }
  } catch (e) { sw = { available: false, why: e.message, overrides: {}, key }; }
}
async function refreshCascade(force = false) {
  if (pane !== 'cascade' || cascBusy) return;
  const hash = entryBase ? hashOf(entryBase) : null;
  if (!target) { casc = { key: '', data: null, error: '' }; renderCascade(); return; }
  const key = JSON.stringify([target, hash, lastUreq]);
  const swKey = JSON.stringify([target, digits($('doc').value)]);
  if (!force && key === casc.key && swKey === sw.key && (!lastUreq || Date.now() - cascAt < 10000) && (!hash || expByHash[`${target}|${hash}`] !== undefined)) return;
  cascBusy = true; cascAt = Date.now();
  const needExp = hash && expByHash[`${target}|${hash}`] === undefined;
  const qs = new URLSearchParams({ ...(lastUreq ? { ureq: lastUreq } : {}), ...(needExp ? { hash } : {}) });
  try {
    const [r] = await Promise.all([api(`/cascade?${qs}`), refreshSwitch()]);
    if (needExp) expByHash[`${target}|${hash}`] = r.experian ?? null;
    casc = { key, data: r.cascade ?? null, error: r.error || '' };
  } catch (e) { casc = { key, data: null, error: e.message }; }
  finally { cascBusy = false; }
  renderCascade();
}
/** Los estados que ofrece una central, en el orden en que pasa la bolita. */
function modesOf(central) {
  const base = DICTATED.includes(central) ? ['ok', 'empty'] : ['ok'];
  if (!sw.available) return base;
  return [...base, 'fail', 'real'];
}
/** Le pide al conmutador lo elegido para esa central (o quita el pedido). Devuelve el texto para el aviso. */
async function pushSwitch(central) {
  const m = modes[central];
  const r = await api('/switch', { doc: digits($('doc').value), central, mode: m === 'fail' || m === 'real' ? m : 'mock' });
  if (r.state) sw = { ...r.state, key: JSON.stringify([target, digits($('doc').value)]) };
  if (!r.ok && (m === 'fail' || m === 'real')) modes[central] = 'ok';
  return r;
}
/** Con una cédula nueva («Nueva solicitud»), lo que pide falla o real se vuelve a pedir para ella. */
async function applySwitch() {
  if (!sw.available) return [];
  const asked = Object.keys(modes).filter((c) => modes[c] === 'fail' || modes[c] === 'real');
  const out = [];
  for (const c of asked) { const r = await pushSwitch(c); out.push(r.ok ? `${c} ${MODE_TEXT[modes[c]]}` : `${c}: ${r.detail}`); }
  try { await chrome.storage.local.set({ modes }); } catch { /* sin almacenamiento */ }
  return out;
}
async function cycleMode(central) {
  const list = modesOf(central);
  const before = modes[central];
  modes = { ...modes, [central]: list[(list.indexOf(before) + 1) % list.length] || 'ok' };
  try { await chrome.storage.local.set({ modes }); } catch { /* sin almacenamiento */ }
  renderCascade();
  if (!target || digits($('doc').value).length < 6) { say('Cambiado: se aplica con «Nueva solicitud».'); return; }
  const name = { agildata: 'Ágil Data', mareigua: 'Mareigua', tusdatos: 'TusDatos', experian: 'Experian' }[central];
  say(`${name}: ${MODE_TEXT[modes[central]]}…`);
  try {
    const parts = [];
    // El conmutador: pedir la falla o el real, o quitar el pedido al volver a lo dictado.
    const switched = ['fail', 'real'].includes(modes[central]) || ['fail', 'real'].includes(before);
    if (switched) { const r = await pushSwitch(central); parts.push(r.ok ? `conmutador: ${r.detail}` : `conmutador: ${r.detail}`); if (!r.ok) renderCascade(); }
    if (DICTATED.includes(central) && !['fail', 'real'].includes(modes[central])) { const d = await api('/dictate', profileBody()); parts.push(d.ok ? `dictado · ${(d.burós || []).join(' · ')}` : (d.detalle || 'no se pudo dictar')); }
    try { await chrome.storage.local.set({ modes }); } catch { /* sin almacenamiento */ }
    renderCascade();
    say(`${name}: ${parts.join(' · ')}`, parts.some((t) => /no |falta|apagado|niega|no está/i.test(t)) ? 'warn' : 'ok');
  } catch (e) { say(`${name}: no se aplicó (${e.message})`, 'bad'); }
}
// ── LOS ESCENARIOS: lo que se quiere ver, de un toque, en vez de pasar bolita por bolita. Cada uno deja las cuatro centrales
// como hace falta (mock, sin datos, falla o real) y lo aplica para la cédula de arriba: dicta Ágil Data y Mareigua y le pide
// al conmutador la falla o el real. Los que usan el conmutador sólo se ofrecen si el backend lo tiene.
const SCENARIOS = [
  { id: 'normal', label: 'Todo mock', modes: { agildata: 'ok', mareigua: 'ok', tusdatos: 'ok', experian: 'ok' },
    title: 'Las cuatro contestan el mock con lo de «Centrales»: el camino de siempre' },
  { id: 'noAgil', label: 'Ágil Data sin aportes', modes: { agildata: 'empty', mareigua: 'ok', tusdatos: 'ok', experian: 'ok' },
    title: 'Ágil Data no trae información: se consulta Mareigua y el ingreso sale de ahí' },
  { id: 'noIncome', label: 'Sin ingreso', modes: { agildata: 'empty', mareigua: 'empty', tusdatos: 'ok', experian: 'ok' },
    title: 'Ni Ágil Data ni Mareigua traen información: el ingreso queda en Quanto o en ninguna' },
  { id: 'agilDown', label: 'Ágil Data caída', switch: true, modes: { agildata: 'fail', mareigua: 'ok', tusdatos: 'ok', experian: 'ok' },
    title: 'Ágil Data no está disponible (503): qué hace el flujo sin ella' },
  { id: 'mareiguaDown', label: 'Mareigua caída', switch: true, modes: { agildata: 'empty', mareigua: 'fail', tusdatos: 'ok', experian: 'ok' },
    title: 'Ágil Data sin aportes y Mareigua no disponible: qué hace el flujo sin ingreso verificado' },
  { id: 'experianDown', label: 'Experian caído', switch: true, modes: { agildata: 'ok', mareigua: 'ok', tusdatos: 'ok', experian: 'fail' },
    title: 'Experian no contesta (la excepción de conexión): qué hace el flujo sin score' },
  { id: 'experianReal', label: 'Experian real', switch: true, modes: { agildata: 'ok', mareigua: 'ok', tusdatos: 'ok', experian: 'real' },
    title: 'Experian de verdad, con la cuenta que toque a la sucursal; el resto, mock. Con una cédula inventada contesta su error' },
  { id: 'mareiguaReal', label: 'Mareigua real', switch: true, modes: { agildata: 'empty', mareigua: 'real', tusdatos: 'ok', experian: 'ok' },
    title: 'Ágil Data sin aportes y Mareigua de verdad, con la cuenta que toque a la sucursal' },
];
const sameModes = (a, b) => Object.keys(a).every((k) => a[k] === b[k]);
async function applyScenario(sc) {
  const before = { ...modes };
  modes = { ...modes, ...sc.modes };
  switchBusy = true;
  try { await chrome.storage.local.set({ modes }); } catch { /* sin almacenamiento */ }
  renderCascade();
  if (!target || digits($('doc').value).length < 6) { say(`${sc.label}: se aplica con «Nueva solicitud».`); return; }
  say(`${sc.label}…`);
  try {
    const parts = [];
    // El conmutador: cada central que entra o sale de falla/real.
    for (const c of Object.keys(modes)) {
      if (before[c] === modes[c] || !(['fail', 'real'].includes(modes[c]) || ['fail', 'real'].includes(before[c]))) continue;
      const r = await pushSwitch(c);
      if (!r.ok) parts.push(`${c}: ${r.detail}`);
    }
    // El dictado: Ágil Data y Mareigua, si alguna quedó en mock o sin datos (lo dictado vale para las dos a la vez).
    if (DICTATED.some((c) => !['fail', 'real'].includes(modes[c]))) {
      const d = await api('/dictate', profileBody());
      if (!d.ok) parts.push(d.detalle || 'no se pudo dictar');
    }
    try { await chrome.storage.local.set({ modes }); } catch { /* sin almacenamiento */ }
    const consulted = !!casc.data?.centrals?.some((c) => c.consulted);
    renderCascade();
    // Un cliente que vuelve no consulta las centrales: el backend usa lo guardado y lo pedido no se ve.
    const client = !$('state').hidden;
    say(parts.length ? `${sc.label}: ${parts.join(' · ')}`
      : client ? `${sc.label}: pedido, pero esta cédula ya es cliente y el backend va a usar lo guardado sin consultar. Para verlo, «Nueva solicitud».`
      : `${sc.label}: listo${consulted ? '. Esta solicitud ya consultó las centrales: se ve con «Nueva solicitud»' : ''}.`,
      parts.length || client ? 'warn' : 'ok');
  } catch (e) { say(`${sc.label}: no se aplicó (${e.message})`, 'bad'); }
  finally { switchBusy = false; }
}
function renderScenarios() {
  const box = $('scenarios');
  if (!box) return;
  box.replaceChildren();
  for (const sc of SCENARIOS) {
    const b = el('button', sameModes(sc.modes, modes) ? 'on' : '', sc.label);
    const off = !target || (sc.switch && !sw.available);
    b.disabled = off;
    b.title = off && target ? `${sc.title}. Necesita el conmutador de centrales: ${sw.why || 'el backend no lo tiene'}` : sc.title;
    b.onclick = () => applyScenario(sc);
    box.append(b);
  }
}
function renderCascade() {
  renderScenarios();
  const box = $('cascade'), note = $('cascadeNote');
  if (!box) return;
  box.replaceChildren();
  if (!target) { note.textContent = 'Abrí el wizard en esta pestaña.'; return; }
  const d = casc.data && casc.data.ureq === lastUreq ? casc.data : null;
  const consulted = !!d?.centrals?.some((c) => c.consulted || c.reused?.length);
  const reusedOnly = !!d && !d.centrals.some((c) => c.consulted) && d.centrals.some((c) => c.reused?.length);
  const hash = entryBase ? hashOf(entryBase) : null;
  const exp = hash ? expByHash[`${target}|${hash}`] : null;
  note.className = 'catnote' + (casc.error || d?.lokiError ? ' warn' : '');
  note.textContent = casc.error ? casc.error
    : reusedOnly ? `${d.ureq} no consultó ninguna central: la cédula ya era cliente y el backend usó lo guardado de una solicitud anterior. Lo pedido acá no se aplicó: para probar un escenario, «Nueva solicitud» (persona nueva).`
    : consulted ? `Lo que contestó cada central en ${d.ureq} y quién contestó (las marcas de Loki en esa ventana).${d.lokiError ? ` Loki: ${d.lokiError}.` : ''}`
    : sw.available ? `Tocá una bolita para cambiar lo que contesta: mock, sin datos, falla o real (el proveedor de verdad, con cualquier cédula). Al consultarse, cada una dice lo que pasó.`
    : `Tocá la bolita de Ágil Data o de Mareigua para cambiar lo que contesta; se vuelve a dictar.${sw.why ? ` Falla y real: ${sw.why}.` : ''}`;
  const p = profileBody();
  const FAIL_TEXT = { agildata: 'no disponible: el backend contesta 503, como con el proveedor caído', mareigua: 'no disponible: el backend contesta 503, como con el proveedor caído',
    tusdatos: 'no disponible: el backend contesta como con el proveedor caído', experian: 'no disponible: el backend lanza la excepción de conexión, como con su HTTP caído' };
  const plan = {
    agildata: modes.agildata === 'empty' ? 'contesta codRespuesta 02, como el lambda a una cédula sin aportes' : `$ ${Number(p.income).toLocaleString('es-CO')} · ${p.occupation.toLowerCase()} · ${p.months} meses`,
    mareigua: modes.mareigua === 'empty' ? 'contesta respuesta_id 2, como el lambda a una cédula sin aportes' : `$ ${Number(p.income).toLocaleString('es-CO')} · ${p.months} meses`,
    tusdatos: 'el lambda contesta lo de por defecto',
    experian: experian === 'empty' ? 'sin información (sólo local)' : `score ${p.score} · ${p.negatives} negativos · ${p.consulted} consultas · Quanto ${p.quanto == null ? 'igual al ingreso' : p.quanto ? `$ ${Number(p.quanto).toLocaleString('es-CO')}` : 'no estima'}`,
  };
  for (const k of Object.keys(plan)) {
    if (modes[k] === 'fail') plan[k] = FAIL_TEXT[k];
    if (modes[k] === 'real') plan[k] = 'el proveedor real, con la cuenta que toque (consulta de verdad; con datos inventados contesta su error)';
  }
  const NAMES = { agildata: 'Ágil Data', mareigua: 'Mareigua', tusdatos: 'TusDatos', experian: 'Experian' };
  const rows = ['agildata', 'mareigua', 'tusdatos', 'experian'].map((k) => {
    const c = d?.centrals?.find((x) => x.central === k);
    const clickable = !consulted && modesOf(k).length > 1;
    const failed = c?.override === 'fail' || sw.overrides?.[k]?.mode === 'fail';
    // El real que no dejó respuesta: el proveedor la rechazó o no se llegó (lo dice su llamada saliente).
    const realFailed = c?.override === 'real' && !c?.consulted;
    const OUTCOME = { sin_conexion: 'no se llegó al host', rechazo: 'rechazó', timeout: 'no contestó a tiempo' };
    const callCount = new Map();
    for (const x of c?.calls || []) { const t = `${x.host}: ${x.status ? `${x.status}` : ''}${x.status && OUTCOME[x.outcome] ? ' · ' : ''}${OUTCOME[x.outcome] || (x.status ? '' : x.outcome)}`; callCount.set(t, (callCount.get(t) || 0) + 1); }
    const callText = [...callCount].map(([t, n]) => n > 1 ? `${t} ×${n}` : t).join(' · ');
    let state, mark, sub = '', detail = [];
    if (consulted) {
      const ans = c?.answers || [];
      const fixture = /fixture/.test(c?.source || '');
      const noInfo = ans.length && !ans.some((a) => a.info);
      state = !c?.consulted && c?.reused?.length ? 'warn' : !c?.consulted && (failed || realFailed) ? 'bad' : !c?.consulted ? 'pend' : fixture || c?.mixed ? 'warn' : noInfo ? 'warn' : 'done';
      mark = state === 'done' ? '✓' : state === 'warn' ? '!' : state === 'bad' ? '✗' : '';
      const reusedAt = c?.reused?.[0]?.at ? new Date(String(c.reused[0].at).replace(/Z$|\s\+0000 UTC$/, '').replace(' ', 'T')).toLocaleString('es-CO', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
      sub = !c?.consulted && c?.reused?.length ? `no se consultó: usó lo guardado el ${reusedAt} (otra solicitud de esta cédula) · ${c.reused.map((a) => a.text).join(' · ')}`
        : !c?.consulted && failed ? 'falló a propósito (conmutador): no guardó respuesta'
        : realFailed ? `real sin respuesta: ${callText || 'el proveedor no devolvió nada (sin llamada en Loki)'}`
        : !c?.consulted ? (k === 'mareigua' ? 'no se consultó: Ágil Data trajo la información' : k === 'experian' && exp?.verdict === 'NUNCA' ? 'no se consultó: la sucursal no lo compra' : 'no se consultó')
        : ans.map((a) => a.text).join(' · ');
      if (c?.override) detail.push(`el conmutador pidió ${MODE_TEXT[c.override] || c.override}`);
      if (c?.accounts?.length) detail.push(`cuenta: ${c.accounts.join(' · ')}`);
      if (c?.consulted && callText) detail.push(`llamada: ${callText}`);
      if (c?.consulted) detail.push(c.sourceText ? `contestó ${c.sourceText}${c.mixed ? ' (hubo marcas distintas en la ventana: otra prueba al mismo tiempo)' : ''}` : 'sin marca de origen en el log');
    } else {
      state = ['empty', 'fail', 'real'].includes(modes[k]) && clickable ? modes[k] : 'plan';
      mark = '';
      sub = plan[k];
      if (k === 'mareigua' && modes.agildata === 'ok') detail.push('sólo se consulta si Ágil Data no trae información');
    }
    if (k === 'experian' && exp) detail.push(`esta sucursal: ${exp.verdict.toLowerCase()} · ${exp.why}`);
    return { k, label: NAMES[k], state, mark, sub, detail, clickable };
  });
  // El ingreso: el que guardó el backend, o el que va a salir según lo elegido.
  const inc = d?.income;
  const answers = (k) => modes[k] === 'ok' || modes[k] === 'real';
  const plannedSource = answers('agildata') ? 'Ágil Data' : answers('mareigua') ? 'Mareigua' : 'Quanto (Experian) o ninguna';
  rows.push(consulted
    ? { k: 'income', label: 'Ingreso', state: inc?.source ? 'done' : 'warn', mark: inc?.source ? '✓' : '!', clickable: false,
        sub: inc?.source ? `de ${{ agildata: 'Ágil Data', mareigua: 'Mareigua', quanto: 'Quanto' }[inc.source]} · $ ${Number(inc.amount).toLocaleString('es-CO')}` : 'ninguna central trajo un monto real',
        detail: [`campo 87 (total): ${inc?.total ?? '—'}${inc?.formal != null ? ` · 234 (formal): ${inc.formal}` : ''}`] }
    : { k: 'income', label: 'Ingreso', state: 'plan', mark: '', clickable: false, sub: `saldrá de ${plannedSource}`, detail: [] });
  rows.forEach((it, i) => {
    const row = el('div', 'st');
    const rail = el('div', 'rail');
    const dot = el(it.clickable ? 'button' : 'span', `dot ${it.state}${it.clickable ? ' tap' : ''}`, it.mark);
    if (it.clickable) {
      const list = modesOf(it.k), next = list[(list.indexOf(modes[it.k]) + 1) % list.length];
      dot.title = `Cambiar a: ${MODE_TEXT[next]}`;
      dot.setAttribute('aria-label', `${it.label}: ${MODE_TEXT[modes[it.k]]}. Tocar para cambiar a ${MODE_TEXT[next]}`);
      dot.onclick = () => cycleMode(it.k);
    }
    rail.append(dot);
    if (i < rows.length - 1) rail.append(el('span', `line ${it.state === 'done' ? 'done' : ''}`));
    const lbl = el('div', `lbl ${it.state}`);
    const head = el('div', 'chead');
    head.append(el('b', '', it.label));
    if (it.clickable) head.append(el('span', `mode ${modes[it.k]}`, MODE_TEXT[modes[it.k]]));
    lbl.append(head, el('div', 'csub', it.sub));
    for (const t of it.detail) lbl.append(el('div', 'cdet', t));
    row.append(rail, lbl); box.append(row);
  });
}

// ── LOS DOCUMENTOS FIRMADOS de la solicitud (`/api/ext/documents`): una miniatura de la primera página de cada uno (la
// arma el panel) y, al tocarla, el PDF en una pestaña aparte. «Descargar» lo baja como `<solicitud>_<documento>.pdf`.
// Se vuelve a leer cada 15 s. Fuera de local, sólo de un cliente de prueba (lo decide el panel).
// La base guarda la hora de Colombia sin zona y el conector la marca «Z»: se lee como hora local, no como UTC.
const DOC_NAMES = { promissory_note: 'Pagaré', vinculacion: 'Formulario de vinculación', 'terminos-y-condiciones': 'Términos y condiciones',
  consent: 'Autorización', payment_plan: 'Plan de pagos', fga: 'Garantía' };
let docs = { ureq: null, list: [], error: '' }, docsAt = 0;
const docUrl = (id, mode = '') => `${API}/document?target=${encodeURIComponent(target)}&ureq=${docs.ureq}&id=${id}${mode ? `&${mode}=1` : ''}`;
async function refreshDocs(force = false) {
  if (!target || !lastUreq) { docs = { ureq: null, list: [], error: '' }; renderDocs(); return; }
  if (!force && docs.ureq === lastUreq && Date.now() - docsAt < 15000) return;
  docsAt = Date.now();
  try {
    const asked = lastUreq;
    const r = await api(`/documents?ureq=${asked}`);
    if (asked !== lastUreq) return;
    const same = docs.ureq === lastUreq && JSON.stringify(docs.list) === JSON.stringify(r.documents || []) && !docs.error;
    docs = { ureq: lastUreq, list: r.documents || [], error: r.error || '' };
    if (!r.error) remember(lastUreq, 'docs', docs);
    if (same) return;
  } catch (e) { docs = { ureq: lastUreq, list: [], error: e.message }; }
  renderDocs();
}
function openDoc(id) {
  const url = docUrl(id);
  if (chrome?.tabs?.create) chrome.tabs.create({ url }); else window.open(url, '_blank');
}
function renderDocs() {
  const n = docs.ureq === lastUreq ? docs.list.length : 0;
  $('docsN').textContent = n ? String(n) : '';
  const grid = $('docsGrid');
  grid.innerHTML = '';
  if (lastUreq && target && docs.ureq !== lastUreq) {
    // Todavía sin leer: tres tarjetas vacías del tamaño de las de verdad (vinculación, T&C y pagaré es lo común).
    $('docsAll').hidden = true; $('docsNote').textContent = ''; $('docsNote').className = '';
    grid.innerHTML = Array.from({ length: 3 }, () => `<figure class="doc skel">${bone('thumbbone')}<figcaption>${bone('capbone')}${bone('capbone short')}${bone('capbone link')}</figcaption></figure>`).join('');
    return;
  }
  const files = docs.list.filter((d) => d.hasFile);
  $('docsAll').hidden = files.length < 2;
  $('docsNote').textContent = !lastUreq || !target ? 'Sin solicitud en la pestaña.'
    : docs.error ? docs.error : !n ? 'La solicitud todavía no tiene documentos firmados.' : '';
  $('docsNote').className = docs.error ? 'warn' : '';
  for (const d of docs.list) {
    const name = DOC_NAMES[d.type] || d.type;
    const when = d.signedAt ? new Date(String(d.signedAt).replace(' ', 'T').replace(/Z$/, '')).toLocaleString('es-CO', { hour12: false, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
    const card = document.createElement('figure');
    card.className = 'doc' + (d.hasFile ? '' : ' nofile');
    const thumb = document.createElement('button');
    thumb.className = 'thumb'; thumb.title = d.hasFile ? `Abrir ${name} en otra pestaña` : 'Sin archivo';
    thumb.disabled = !d.hasFile;
    if (d.hasFile) {
      const img = Object.assign(document.createElement('img'), { alt: name, loading: 'lazy', src: docUrl(d.id, 'thumb') });
      img.onerror = () => { img.remove(); thumb.textContent = 'PDF'; };
      thumb.append(img);
      thumb.onclick = () => openDoc(d.id);
    } else thumb.textContent = '—';
    const cap = document.createElement('figcaption');
    cap.append(Object.assign(document.createElement('b'), { textContent: name }),
      Object.assign(document.createElement('small'), { textContent: d.signedAt ? `firmado ${when}` : (d.status || 'sin firmar') }));
    if (d.hasFile) cap.append(Object.assign(document.createElement('a'), { className: 'link', textContent: 'Descargar', href: docUrl(d.id, 'download'), target: '_blank' }));
    card.append(thumb, cap);
    grid.append(card);
  }
}
$('docsAll').onclick = () => { for (const d of docs.list.filter((x) => x.hasFile)) window.open(docUrl(d.id, 'download'), '_blank'); };

// ── EL VOUCHER (`/api/ext/voucher`): la tirilla «¡Transacción exitosa!» que el backend arma al quedar Autorizada (11) y le
// manda al cliente; es lo que el comercio mira para entregar. No queda en la base: el panel lo busca en el bucket por su
// llave fija. Se ve entero (es angosto) y al tocarlo se abre en otra pestaña. Se vuelve a mirar cada 15 s.
let voucher = { ureq: null, info: null, error: '' }, voucherAt = 0;
const voucherUrl = (mode = '') => `${API}/voucher?target=${encodeURIComponent(target)}&ureq=${voucher.ureq}${mode ? `&${mode}=1` : ''}`;
async function refreshVoucher(force = false) {
  if (!target || !lastUreq) { voucher = { ureq: null, info: null, error: '' }; renderVoucher(); return; }
  if (!force && voucher.ureq === lastUreq && Date.now() - voucherAt < 15000) return;
  voucherAt = Date.now();
  try {
    const asked = lastUreq;
    const r = await api(`/voucher?ureq=${asked}&info=1`);
    if (asked !== lastUreq) return;
    const same = voucher.ureq === lastUreq && JSON.stringify(voucher.info) === JSON.stringify(r) && !voucher.error;
    voucher = { ureq: lastUreq, info: r, error: r.error || '' };
    if (!r.error) remember(lastUreq, 'voucher', voucher);
    if (same) return;
  } catch (e) { voucher = { ureq: lastUreq, info: null, error: e.message }; }
  renderVoucher();
}
function openVoucher() {
  const url = voucherUrl();
  if (chrome?.tabs?.create) chrome.tabs.create({ url }); else window.open(url, '_blank');
}
function renderVoucher() {
  if (lastUreq && target && voucher.ureq !== lastUreq) {
    // Todavía sin leer: el hueco del voucher, con su forma (360 × 757 la miniatura).
    $('voucherN').textContent = ''; $('voucherNote').textContent = ''; $('voucherNote').className = '';
    $('voucherActs').hidden = true;
    const thumb = $('voucherThumb');
    thumb.hidden = false; thumb.disabled = true; thumb.classList.add('skel'); thumb.innerHTML = '';
    return;
  }
  $('voucherThumb').disabled = false; $('voucherThumb').classList.remove('skel');
  const v = voucher.ureq === lastUreq ? voucher.info : null;
  const ok = !!v?.exists;
  $('voucherN').textContent = ok ? '1' : '';
  const when = v?.modifiedAt ? new Date(v.modifiedAt).toLocaleString('es-CO', { hour12: false, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  $('voucherNote').textContent = !lastUreq || !target ? 'Sin solicitud en la pestaña.'
    : voucher.error ? voucher.error
    : ok ? `generado ${when}${v.size ? ` · ${Math.round(v.size / 1024)} KB` : ''}`
    : v?.status === 11 && v?.note ? v.note
    : v?.status === 11 ? 'La solicitud está Autorizada pero el voucher no está en el bucket: mirá «Voucher generation failed» en los logs.'
    : 'Todavía no hay voucher: sale solo cuando la solicitud queda Autorizada (11).';
  $('voucherNote').className = voucher.error || (!ok && v?.status === 11) ? 'warn' : '';
  $('voucherActs').hidden = !ok;
  const thumb = $('voucherThumb');
  thumb.hidden = !ok;
  if (!ok) { thumb.innerHTML = ''; return; }
  $('voucherDown').href = voucherUrl('download');
  const src = voucherUrl('thumb') + `&v=${encodeURIComponent(v.modifiedAt || '')}`;
  if (thumb.firstChild?.dataset?.src !== src) {
    thumb.innerHTML = '';
    const img = Object.assign(document.createElement('img'), { alt: 'Voucher', src });
    img.dataset.src = src;
    img.onerror = () => { img.remove(); thumb.textContent = 'PDF'; };
    thumb.append(img);
  }
}
$('voucherThumb').onclick = openVoucher;
$('voucherOpen').onclick = openVoucher;

// ── lo que avisa la página ──────────────────────────────────────────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.tab?.id !== tabId) return false;
  if (msg?.type === 'docTyped' && digits(msg.doc) !== digits($('doc').value)) { $('doc').value = msg.doc; save(); refreshState(); }
  // Antes del «Siguiente» de datos personales: se vuelve a dictar (el lambda lo olvida en minutos) y se suelta el envío.
  if (msg?.type === 'beforeSubmit') {
    if (!target || digits($('doc').value).length < 6) { reply({ ok: false }); return false; }
    dictate().then((d) => { if (!d.ok) say(d.text, 'warn'); reply(d); }).catch((e) => { say(`No se volvió a dictar: ${e.message}`, 'warn'); reply({ ok: false }); });
    return true;
  }
  return false;
});

// ── PROBETA POR CONSOLA (`bin/probeta`, `/api/ext/probeta/*` del panel): en cada vuelta, Probeta mira si hay una
// configuración pedida (escenario de la Cascada, perfil de «Centrales», valores sueltos, «Nueva solicitud») y la aplica
// como si se tocara a mano, una sola vez; después manda lo que toque la persona. Y reporta su estado, para que quien la
// configura sepa cómo está sin abrirla.
let configDone = '';
const probetaApi = (path, body) => fetch(`${API}/probeta/${path}`, body
  ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}).then((r) => r.json());
function probetaSnapshot() {
  return {
    version: chrome.runtime.getManifest().version, target, tab: tabId, url: entryBase, ureq: lastUreq,
    person: Object.fromEntries(PERSON.map((k) => [k, $(k).value.trim()])),
    profile: Object.fromEntries(PROFILE.map((k) => [k, $(k).value.trim()])),
    preset: document.querySelector('#presets .on')?.dataset.p || '', experian,
    modes: { ...modes }, scenario: SCENARIOS.find((sc) => sameModes(sc.modes, modes))?.id || '',
    switch: sw.available ? sw.overrides : null, client: !$('state').hidden ? $('state').textContent : '', log: $('log').textContent,
  };
}
async function applyConsoleConfig(c) {
  const done = [];
  if (c.action === 'next') {
    if (!entryBase) return { ok: false, detail: 'la pestaña no está en el wizard de una sucursal', done };
    const r = await advanceWizard(c.until || 'lenders');
    return { ok: r.ok, detail: r.ok ? `llegó a ${r.reached}` : r.detail, done: [...r.log, `en ${r.path}`] };
  }
  if (c.profile && PRESETS[c.profile]) { applyPreset(c.profile); done.push(`perfil ${c.profile}`); }
  if (c.amount != null && c.amount !== '') { $('amount').value = digits(c.amount); done.push(`monto ${digits(c.amount)}`); }
  for (const k of PROFILE) if (c[k] != null && c[k] !== '') { $(k).value = String(c[k]); done.push(`${k} ${c[k]}`); }
  if (c.experian === 'empty' || c.experian === 'ok') experian = c.experian;
  save();
  let sc = c.scenario ? SCENARIOS.find((x) => x.id === c.scenario || x.label.toLowerCase() === String(c.scenario).toLowerCase()) : null;
  // Lo de cada central suelto (`--agildata empty --mareigua fail`), como las bolitas: sobre el escenario si lo hay, o sobre
  // lo que ya tiene Probeta. «mock» es «ok».
  if (c.modes && typeof c.modes === 'object') {
    const norm = Object.fromEntries(Object.entries(c.modes).map(([k, v]) => [k, v === 'mock' ? 'ok' : v]));
    const base = sc ? sc.modes : modes;
    const custom = { ...base, ...norm };
    sc = { id: 'custom', label: Object.entries(custom).map(([k, v]) => `${k} ${MODE_TEXT[v] || v}`).join(' · '), modes: custom,
      switch: Object.values(custom).some((v) => v === 'fail' || v === 'real') };
  }
  if (c.scenario && !sc) return { ok: false, detail: `escenario desconocido: ${c.scenario} (${SCENARIOS.map((x) => x.id).join(', ')})`, done };
  if (sc && sc.switch && !sw.available) return { ok: false, detail: `«${sc.label}» necesita el conmutador: ${sw.why || 'el backend no lo tiene'}`, done };
  if (c.newRequest) {
    // «Nueva solicitud» pide al conmutador y dicta para la persona nueva con lo elegido: el escenario sólo se marca.
    if (sc) { modes = { ...modes, ...sc.modes }; try { await chrome.storage.local.set({ modes }); } catch { /* sin almacenamiento */ } done.push(`escenario ${sc.label}`); }
    // Si la pestaña activa no es el wizard (quien configura por consola suele tener el wizard en otra, p. ej. la de
    // Jarvis), se trae al frente la última pestaña del wizard de una sucursal: Probeta sigue a la activa.
    if (!entryBase && !pinnedTab) {
      const tabs = (await chrome.tabs.query({})).filter((t) => targetOf(t.url || '') && entryOf(t.url || ''));
      const pick = tabs.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];
      if (pick) {
        await chrome.tabs.update(pick.id, { active: true });
        await chrome.windows.update(pick.windowId, { focused: true }).catch(() => {});
        await syncTab();
        done.push('traje al frente la pestaña del wizard');
      }
    }
    if (!entryBase) return { ok: false, detail: 'para «Nueva solicitud» hace falta una pestaña con el wizard de una sucursal', done };
    await $('ready').onclick();
    done.push(`persona nueva: cédula ${$('doc').value}`);
  } else if (sc) {
    await applyScenario(sc); done.push(`escenario ${sc.label}`);
  } else if (done.length && target && digits($('doc').value).length >= 6) {
    const d = await dictate(); done.push(d.text);
  }
  renderCascade();
  return { ok: true, detail: $('log').textContent, done };
}
// AVANZAR (`bin/probeta next`): pantalla por pantalla en la pestaña del wizard, rellenando y tocando continuar desde la
// página misma (el content script), hasta la pantalla pedida (`until`: lenders, employment-info…) o hasta que no avance.
// La pantalla es la ruta MÁS la búsqueda: del monto al celular el wizard sólo cambia `?step=phoneNumber`.
const screenPath = async () => { try { const u = new URL((await chrome.tabs.get(tabId)).url); return u.pathname + u.search; } catch { return ''; } };
async function advanceWizard(until = 'lenders', maxSteps = 12) {
  const log = [];
  let waits = 0;
  for (let i = 0; i < maxSteps; i++) {
    const path = await screenPath();
    if (new RegExp(`/${until}(/|$|\\?)`).test(path)) return { ok: true, log, path, reached: until };
    // La identidad que pide el admin (canal de asesor): el mismo botón «Aprobar identidad» del panel.
    if (step?.kind === 'identity' && !$('step').hidden) { await $('stepBtn').onclick(); log.push('identidad aprobada'); await new Promise((r) => setTimeout(r, 2000)); continue; }
    if (/\/(otp|otp-validation)(\/|$|\?)/.test(path)) await readOtp();
    const data = Object.fromEntries(PERSON.map((k) => [k, $(k).value.trim()]));
    data.amount = digits(data.amount); data.phone = digits(data.phone); data.doc = digits(data.doc);
    data.firstName = data.firstName.toUpperCase(); data.lastName = data.lastName.toUpperCase();
    data.otp = digits($('otp').textContent); data.occupation = $('occupation').value; data.income = digits($('income').value);
    let r;
    const before = await (async () => { try { return (await chrome.tabs.sendMessage(tabId, { type: 'page' }))?.sig || ''; } catch { return ''; } })();
    try { r = await chrome.tabs.sendMessage(tabId, { type: 'advance', data }); if (r) r.sig = before; }
    catch { return { ok: false, log, path, detail: 'la página no contesta: recargala' }; }
    log.push(`${path.split('?')[0].split('/').pop()}${/step=/.test(path) ? ` (${new URLSearchParams(path.split('?')[1]).get('step')})` : ''}: ${[...(r?.done || []), r?.clicked ? `«${r.clicked}»` : ''].filter(Boolean).join(', ')}${r?.warnings?.length ? ` ⚠ ${r.warnings.join(' · ')}` : ''}`);
    // Una pantalla que todavía carga («Estamos cargando…») no tiene botón: se espera y se vuelve a mirar, hasta 5 veces.
    if (!r?.clicked && (r?.warnings || []).some((w) => /no hay botón/.test(w)) && (waits = (waits || 0) + 1) <= 5) { log.pop(); i--; await new Promise((res) => setTimeout(res, 3000)); continue; }
    if (!r?.clicked) return { ok: false, log, path, detail: r?.warnings?.join(' · ') || 'no avanzó' };
    waits = 0;
    // Que cambie la ruta (el envío de datos personales consulta las centrales: puede tardar).
    const sigOf = async () => { try { return (await chrome.tabs.sendMessage(tabId, { type: 'page' }))?.sig || ''; } catch { return ''; } };
    let moved = false;
    for (let t = 0; t < 60 && !moved; t++) {
      await new Promise((res) => setTimeout(res, 500));
      const now = await screenPath();
      moved = now !== path || (!!r.sig && (await sigOf()) !== r.sig);
    }
    if (!moved) return { ok: false, log, path, detail: `después de «${r.clicked}» la pantalla no cambió en 30 s` };
  }
  return { ok: false, log, path: await screenPath(), detail: `${maxSteps} pantallas sin llegar a ${until}` };
}

async function pollConsole() {
  try {
    const r = await probetaApi('config');
    const c = r.config;
    if (c && !c.done && c.id !== configDone) {
      configDone = c.id;
      say('Configurando desde la consola…');
      const res = await applyConsoleConfig(c).catch((e) => ({ ok: false, detail: e.message, done: [] }));
      say(`Desde la consola: ${res.done.join(' · ') || 'nada'}${res.ok ? '' : ` · ${res.detail}`}`, res.ok ? 'ok' : 'warn');
      await probetaApi('ack', { id: c.id, ...res, state: probetaSnapshot() });
    }
    await probetaApi('state', probetaSnapshot());
  } catch { /* sin panel: no hay consola que atender */ }
}
setInterval(pollConsole, 2000);

chrome.tabs.onActivated.addListener(syncTab);
chrome.tabs.onUpdated.addListener((id, info) => { if (id === tabId && info.url) syncTab(); });
setInterval(() => { syncTab(); readOtp(); refreshDb(); refreshDocs(); refreshVoucher(); refreshCats(); refreshCascade(); }, 5000);
load().then(syncTab).then(() => { refreshState(); readOtp(); });
