/*
 * El panel lateral de Probeta v0: sólo onboarding, sólo Mimic.
 *
 * Lo que mira: la URL de la pestaña activa (de ahí salen el ambiente, la sucursal, la solicitud y la pantalla).
 * Lo que recuerda: la caché por ambiente (lib/person.js). Con quién habla: Mimic (lib/mimic.js). Nada más.
 *
 * Con `?preview=<estado>` pinta con los datos de preview.js y no toca Chrome ni Mimic: así se miran las vistas.
 */
const { detect, mimicFor, STEPS, LABELS, CHANNELS, isStore, storeOnboarding } = ProbetaEnv;
const { CENTRAL_MODES } = ProbetaMimic;

const SETTINGS = { mimic: 'https://mimic.creditop.com' };
// El código no se pudo leer del servicio de OTP (casi siempre, sin la VPN de dev): queda el de #qa-messages.
const MANUAL_OTP = 'Sin VPN: el código está en #qa-messages';
const PREVIEW = new URLSearchParams(location.search).get('preview');

const state = {
  tab: null,          // detect(url) de la pestaña activa
  person: null,       // la persona de la prueba en curso en este ambiente
  mimic: 'checking',  // checking · ok · down · none
  view: localStorage.getItem('probeta.view') || 'journey',
  visits: {},         // pantalla → hora, para el recorrido
  requests: [],       // lo que el backend le pidió a Mimic por esta cédula
  recent: [],         // la caché del ambiente
  openCentral: null,  // la central abierta para editar, o ninguna
  lenders: [],        // las entidades del listado en pantalla: { name, status }
  lendersAt: 0,       // cuándo apareció el listado, para no marcar antes de que Mimic alcance a registrar
  reached: new Set(), // proveedor:ruta que le llegaron a Mimic con la cédula de la persona
  polledAt: 0,
  // Relleno automático: prendido, cada pantalla del wizard que termina de cargar se rellena sola, en todo el flujo.
  // Se recuerda entre aperturas del panel.
  autoFill: localStorage.getItem('probeta.autoFill') === '1',
  lastAutoFill: null, // { screen, fields, at } del último relleno automático
};

const $app = document.getElementById('app');
const $env = document.getElementById('env');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = (n) => '$ ' + Number(n || 0).toLocaleString('es-CO');
const hhmm = (t) => new Date(t).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hour12: false });

// ── pintar ─────────────────────────────────────────────────────────

function render() {
  renderEnv();
  const t = state.tab;
  if (!t || t.kind === 'other') return ($app.innerHTML = emptyState());
  if (t.env === 'prod') return ($app.innerHTML = prodState());
  $app.innerHTML = [personPanel(), centralsPanel(), actions(), lowerPanel()].join('');
}

function renderEnv() {
  const t = state.tab;
  if (!t || t.kind === 'other') return ($env.innerHTML = '<span class="chip"><span class="dot"></span>sin wizard</span>' + ProbetaTheme.button());
  const mimicDot = { ok: 'ok', down: 'bad', checking: 'warn', none: '' }[state.mimic];
  const mimicTitle = { ok: 'Mimic contesta', down: 'Mimic no contesta', checking: 'mirando Mimic…', none: 'sin Mimic' }[state.mimic];
  $env.innerHTML = `
    <span class="chip env-${t.env}" title="${esc(t.host)}">${esc(LABELS[t.env])}</span>
    ${t.env !== 'prod' ? `<span class="chip" title="${mimicTitle}"><span class="dot ${mimicDot}"></span>Mimic</span>` : ''}
    ${ProbetaTheme.button()}`;
}

function emptyState() {
  return `<section class="panel"><div class="empty-state">
    <div class="big">🧪</div>
    <h3>Abrí el wizard de Creditop</h3>
    <div class="envs">
      <span>qa</span><span class="mono">originaciones-qa.dev.creditop.com</span>
      <span>dev</span><span class="mono">originaciones-dev.dev.creditop.com</span>
      <span>staging</span><span class="mono">originaciones-staging.dev.creditop.com</span>
      <span>local</span><span class="mono">localhost:5174</span>
    </div>
  </div></section>`;
}

function prodState() {
  return `<div class="notice bad"><span>⛔</span><div><strong>Producción</strong>Probeta no actúa acá.</div></div>`;
}

function personPanel() {
  const p = state.person;
  const t = state.tab;
  const locked = !!t.request;
  // En la tienda la persona es la del pedido: Probeta la muestra, pero no se cambia ni se dicta desde acá.
  const store = isStore(t.flow);
  const f = (label, value, wide) => `<div class="field${wide ? ' wide' : ''}"><label>${label}</label><div class="value">${esc(value)}</div></div>`;
  return `<section class="panel ${locked ? 'locked' : ''}${store ? ' off' : ''}">
    <header><h2>Persona</h2><span class="aside">
      ${p.fromStore ? '<span class="tag" title="La cédula y el celular vienen del pedido de la tienda">del pedido</span>' : ''}
      <button class="icon-btn" data-act="copy" title="Copiar los datos">⧉</button>
    </span></header>
    <div class="body"><div class="fields">
      ${f('Cédula', p.document)}${f('Celular', p.phone)}
      ${f('Nombre', `${p.firstName} ${p.lastName}`, true)}
      ${f('Correo', p.email, true)}
      ${f('Monto', money(p.amount))}${f('Expedición', p.issuedAt)}
    </div>
    ${locked ? `<div class="lock-note">🔒 Solicitud <span class="mono">${esc(t.request)}</span></div>` : ''}
    </div></section>`;
}

function centralsPanel() {
  const p = state.person;
  const c = p.centrals;
  const order = ['agildata', 'mareigua', 'tusdatos', 'experian'];
  const store = isStore(state.tab.flow);
  const cells = order.map((id) => {
    const mode = c.modes[id] || 'ok';
    const changed = mode === 'ok' && changedIn(id).length;
    const label = mode !== 'ok' ? CENTRAL_MODES[id].modes[mode].label : changed ? '●' : '';
    const open = state.openCentral === id;
    return `<button class="central ${mode}${changed ? ' changed' : ''}${open ? ' open' : ''}" data-act="central" data-central="${id}" aria-expanded="${open}"
      ${store ? 'disabled' : `title="${open ? 'Ocultar' : 'Cambiar'}"`}>
      <div class="name">${CENTRAL_MODES[id].label}</div>${label ? `<div class="mode">${label}</div>` : ''}</button>`;
  }).join('');
  const d = p.dictation;
  const factory = !Object.keys(c.values).length && !Object.keys(c.modes).length;
  const dictated = factory ? ''
    : d ? `<div class="dictated"><span class="dot ok"></span>Dictado · ${hhmm(d.at)}</div>`
      : `<div class="dictated pending"><span class="dot warn"></span>Sin dictar</div>`;
  return `<section class="panel${store ? ' off' : ''}">
    <header><h2>Centrales</h2></header>
    <div class="body">
      <div class="cascade">${cells}</div>
      ${state.openCentral && !store ? centralEditor(state.openCentral) : ''}
      ${dictated}
    </div></section>`;
}

// Los campos de una central que la persona cambió (los que se dictan).
const changedIn = (id) => ProbetaMimic.CENTRAL_FIELDS[id].fields.filter((f) => f.field in state.person.centrals.values);

// Lo que se le puede cambiar a la central abierta: qué contesta y, si responde, sus valores.
function centralEditor(id) {
  const c = state.person.centrals;
  const mode = c.modes[id] || 'ok';
  const spec = ProbetaMimic.CENTRAL_FIELDS[id];
  const modes = Object.keys(CENTRAL_MODES[id].modes).map((m) => {
    const label = m === 'ok' ? 'responde' : CENTRAL_MODES[id].modes[m].label;
    return `<button class="${m === mode ? 'on ' + m : ''}" data-act="mode" data-central="${id}" data-mode="${m}">${label}</button>`;
  }).join('');
  const input = (f) => {
    const changed = f.field in c.values;
    const v = c.values[f.field];
    if (f.type === 'select') {
      const cur = changed ? v : f.factory;
      return `<select data-field="${f.field}" class="${changed ? 'changed' : ''}">${f.options.map((o) => `<option ${o === cur ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
    }
    const fmt = (n) => (f.type === 'money' ? Number(n).toLocaleString('es-CO') : n);
    const placeholder = f.factoryLabel || fmt(f.factory);
    return `<input data-field="${f.field}" data-type="${f.type}" class="${changed ? 'changed' : ''}" value="${changed ? esc(fmt(v)) : ''}"
      placeholder="${esc(placeholder)}" inputmode="numeric">`;
  };
  const fields = mode === 'ok' && spec.fields.length
    ? `<div class="editor-fields">${spec.fields.map((f) => `<div class="field${f.wide ? ' wide' : ''}"><label>${f.label}</label>${f.type === 'money' ? '<div class="money">$ ' + input(f) + '</div>' : input(f)}</div>`).join('')}</div>`
    : '';
  const touched = changedIn(id).length || mode !== 'ok';
  const reset = touched ? `<button class="icon-btn" data-act="factory" data-central="${id}" title="Deshacer">↺</button>` : '';
  return `<div class="central-editor ${id}">
    <div class="editor-head"><div class="seg small">${modes}</div>${reset}</div>
    ${fields}
  </div>`;
}

function actions() {
  const t = state.tab;
  const fillable = t.step && t.step !== 'loan-approved';
  return `<div class="actions">
    <button class="btn primary${storeOnboarding(t) ? ' solo' : ''}" data-act="new-request" ${isStore(t.flow) ? 'title="Otra compra en esta tienda, con una persona nueva"' : ''}>＋ ${isStore(t.flow) ? 'Nueva compra' : 'Nueva solicitud'}</button>
    ${storeOnboarding(t) ? '' : `<div class="btn fill ${state.autoFill ? 'auto' : ''}">
      <button class="fill-main" data-act="fill" ${fillable && !state.autoFill ? '' : 'disabled'}>✎ Rellenar</button>
      <button class="switch" role="switch" aria-checked="${state.autoFill}" data-act="auto"
        title="${state.autoFill ? 'Apagar el relleno automático' : 'Rellenar solo cada pantalla que cargue, durante todo el flujo'}">
        <span class="track"><span class="knob"></span></span><span class="switch-label">Auto</span>
      </button>
    </div>`}
    ${state.error ? `<div class="auto-note ${state.error === MANUAL_OTP ? 'warn' : 'error'}">${esc(state.error)}</div>` : ''}
    ${state.lastAutoFill ? `<div class="auto-note">✓ ${esc(state.lastAutoFill.screen)}</div>` : ''}
    ${stepButton()}
  </div>`;
}

// El botón del paso: sólo en las pantallas que en una prueba no se resuelven como la persona. Hoy, la foto del documento:
// la revisa un proveedor real y la persona de prueba no tiene cómo pasarla. Se aprueba (o rechaza) como el backoffice.
const onIdentityPhoto = (t) => t.step === 'identity-validation' && t.request && !/identity-validation-status|additional-identity/.test(t.path || '');
function stepButton() {
  const t = state.tab;
  if (!onIdentityPhoto(t)) return '';
  const busy = state.identityBusy;
  return `<div class="step-actions">
    <button class="btn" data-act="identity" data-action="approve" ${busy ? 'disabled' : ''}>✓ Aprobar identidad</button>
    <button class="btn" data-act="identity" data-action="reject" ${busy ? 'disabled' : ''}>✕ Rechazar</button>
  </div>`;
}

function lowerPanel() {
  const tabs = [
    ...(state.lenders?.length ? [['lenders', 'Entidades', state.lenders.length]] : []),
    ['journey', 'Recorrido'],
    ['mimic', 'Mimic', state.requests.length],
    ['cache', 'Caché', state.recent.length],
  ];
  const body = { lenders: lendersView, journey: journey, mimic: requestsView, cache: cacheView }[state.view]();
  return `<section class="panel">
    <nav class="tabs">${tabs.map(([k, l, n]) => `<button class="${state.view === k ? 'on' : ''}" data-act="view" data-view="${k}">${l}${n ? `<span class="count">${n}</span>` : ''}</button>`).join('')}</nav>
    ${body}</section>`;
}

/* ENTIDADES: las del listado de la pantalla, con lo que muestra cada una y lo que se le dicta en Mimic. Sin dictado
 * aprueba; lo cambiado se pinta y se dicta al «Volver a consultar», que recarga el listado para que el backend pregunte
 * de nuevo. Las CreditopX se mueven desde Centrales; las que no pasan por Mimic no tienen control. */
function lendersView() {
  const chosen = state.person?.lenders || {};
  const badge = (st) => {
    const cls = /pre ?aprobad|aprobad/i.test(st) ? 'ok' : /sin cupo|rechaz|no disponible/i.test(st) ? 'bad' : 'info';
    return st ? `<span class="lstatus ${cls}">${esc(st)}</span>` : '';
  };
  const rows = state.lenders.map((l) => {
    const spec = ProbetaLenders.lenderOf(l.name);
    const mode = chosen[l.name] || 'ok';
    let control;
    // No obedece: el listado ya está y Mimic se consultó después, pero el pedido de su ruta no le llegó con esta cédula
    // (el servicio no lo manda, o lo manda con otra cédula). El dictado no le cambia nada.
    const deaf = spec.kind === 'mimic' && state.lendersAt && state.polledAt > state.lendersAt + 3000
      && !state.reached.has(spec.key);
    if (deaf) {
      control = `<span class="deaf" title="El pedido de esta entidad no le llegó a Mimic con esta cédula: el dictado no la cambia">no le llega</span>`;
    } else if (spec.kind === 'mimic') {
      control = `<div class="seg small">${spec.modes.map((m) => `<button class="${mode === m.id ? 'on' : ''} ${m.id !== 'ok' && mode === m.id ? 'bad' : ''}"
        data-act="lender" data-lender="${esc(l.name)}" data-mode="${m.id}">${m.label}</button>`).join('')}</div>`;
    } else if (spec.kind === 'centrals') {
      control = `<button class="link muted" data-act="central" data-central="experian" title="La decide el motor de cupo con las centrales">centrales</button>`;
    } else {
      control = `<span class="muted" title="No pasa por Mimic">—</span>`;
    }
    return `<li class="lender ${mode !== 'ok' ? 'changed' : ''}"><div class="lname">${esc(l.name)}${badge(l.status)}</div>${control}</li>`;
  }).join('');
  const pending = state.person?.lendersPending;
  const foot = pending ? `<div class="lenders-foot"><button class="btn small" data-act="requery">↻ Volver a consultar</button></div>` : '';
  return `<ul class="lenders">${rows}</ul>${foot}`;
}

function journey() {
  const t = state.tab;
  const at = STEPS.findIndex((s) => s.key === t.step);
  // En la tienda no hay pantalla de monto: lo trae el pedido.
  const items = STEPS.filter((s, i) => (!s.optional || state.visits[s.key] || i === at) && !(isStore(t.flow) && s.key === 'solicitar')).map((s) => {
    const i = STEPS.indexOf(s);
    const cls = i < at ? 'done' : i === at ? 'now' : 'todo';
    const when = state.visits[s.key] ? `<time>${hhmm(state.visits[s.key])}</time>` : '<span></span>';
    return `<li class="${cls}"><span class="bead"></span><span>${s.label}</span>${when}</li>`;
  }).join('');
  // En la tienda, antes de la solicitud ya hay un pedido (`?erId=`).
  const id = t.request ? `<span class="mono">${esc(t.request)}</span>` : t.order ? `pedido <span class="mono">${esc(t.order)}</span>` : '';
  const head = id || isStore(t.flow)
    ? `<div class="hint" style="padding:10px 12px 0">${id ? id + ' · ' : ''}${CHANNELS[t.flow] || 'autogestión'}</div>`
    : '';
  return head + `<ol class="timeline">${items}</ol>`;
}

function requestsView() {
  if (!state.requests.length) {
    return `<div class="empty-state"><p>Sin pedidos todavía</p></div>`;
  }
  const answered = (a) => a === 'dictation' ? '<span class="tag dictation">dictado</span>'
    : a === 'default + profile' ? '<span class="tag profile">perfil</span>' : `<span class="tag">${esc(a || 'default')}</span>`;
  return `<table class="requests"><thead><tr><th>hora</th><th>central · ruta</th><th></th><th></th></tr></thead><tbody>
    ${state.requests.map((r) => `<tr>
      <td class="mono">${hhmm(r.time)}</td>
      <td><div>${esc(CENTRAL_MODES[r.provider]?.label || r.provider)}</div><div class="route">${esc(r.route)}</div></td>
      <td>${answered(r.answered)}</td>
      <td class="status s${String(r.status)[0]}">${r.status}</td></tr>`).join('')}
    </tbody></table>`;
}

function cacheView() {
  if (!state.recent.length) return `<div class="empty-state"><p>Vacía</p></div>`;
  return `<ul class="recent">${state.recent.map((r) => `<li class="${r.document === state.person.document ? 'current' : ''}">
      <span class="who">${esc(r.document)} · ${esc(r.phone)}</span>
      <span class="where">${r.request ? `solicitud ${esc(r.request)} · ` : ''}${esc(stepLabel(r.step) || 'sin empezar')} · ${hhmm(r.createdAt)}</span>
      ${r.document === state.person.document ? '<button disabled>actual</button>' : `<button data-act="resume" data-document="${esc(r.document)}">Retomar</button>`}
    </li>`).join('')}</ul>`;
}


const stepLabel = (k) => STEPS.find((s) => s.key === k)?.label;

// ── acciones ───────────────────────────────────────────────────────

$env.addEventListener('click', (e) => {
  if (e.target.closest('[data-act="theme"]')) { ProbetaTheme.toggle(); renderEnv(); }
});

$app.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  if (act === 'view') { state.view = el.dataset.view; localStorage.setItem('probeta.view', state.view); return render(); }
  if (act === 'auto') {
    state.autoFill = !state.autoFill;
    localStorage.setItem('probeta.autoFill', state.autoFill ? '1' : '0');
    if (!PREVIEW) chrome.storage.local.set({ 'probeta.autoFill': state.autoFill });
    return render();
  }
  if (act === 'central') {
    // Tocar una central la abre; tocarla otra vez la cierra. Una abierta a la vez.
    state.openCentral = state.openCentral === el.dataset.central ? null : el.dataset.central;
    return render();
  }
  if (act === 'factory') {
    const id = el.dataset.central;
    for (const f of ProbetaMimic.CENTRAL_FIELDS[id].fields) delete state.person.centrals.values[f.field];
    delete state.person.centrals.modes[id];
    state.person.dictation = null;
    persist();
    return render();
  }
  if (act === 'lender') {
    const p = state.person;
    p.lenders = { ...(p.lenders || {}) };
    if (el.dataset.mode === 'ok') delete p.lenders[el.dataset.lender]; else p.lenders[el.dataset.lender] = el.dataset.mode;
    p.lendersPending = true;
    persist();
    return render();
  }
  if (act === 'mode') {
    const { central, mode } = el.dataset;
    if (mode === 'ok') delete state.person.centrals.modes[central];
    else state.person.centrals.modes[central] = mode;
    state.person.dictation = null;
    persist();
    return render();
  }
  if (PREVIEW) return; // en la vista previa, lo demás no hace nada
  const run = { copy, 'new-request': newRequest, fill, requery, identity: () => identity(el.dataset.action), resume: () => resume(el.dataset.document) }[act];
  if (run) Promise.resolve(run()).catch((err) => { state.error = err.message; render(); });
});

// Un valor cambiado vuelve a dejar la persona «sin dictar»: se dicta otra vez con «Nueva solicitud».
$app.addEventListener('change', (e) => {
  const el = e.target.closest('[data-field]');
  if (!el) return;
  const field = el.dataset.field;
  const raw = el.value.trim();
  const factory = Object.values(ProbetaMimic.CENTRAL_FIELDS).flatMap((c) => c.fields).find((f) => f.field === field)?.factory;
  const value = el.tagName === 'SELECT' ? raw : raw === '' ? null : Number(raw.replace(/\D/g, ''));
  if (value === null || value === factory) delete state.person.centrals.values[field];
  else state.person.centrals.values[field] = value;
  state.person.dictation = null;
  persist();
  render();
});

// ── arranque ───────────────────────────────────────────────────────

if (PREVIEW) window.__state = state; // para las pruebas de la vista previa
if (PREVIEW) {
  Object.assign(state, ProbetaPreview[PREVIEW]());
  render();
} else {
  boot();
}

// ── en Chrome ──────────────────────────────────────────────────────
//
// La pestaña activa manda: su URL dice el ambiente, la sucursal, la solicitud y la pantalla. La persona de cada
// ambiente y las recientes viven en la caché (lib/person.js); la que está en uso se copia a `probeta.active` para que
// la página (content.js) la tenga a mano al rellenar.

let cache = { byEnv: {}, current: {} };
let tabId = null;
let mimicTimer = null;

async function boot() {
  cache = await ProbetaPerson.load();
  const got = await chrome.storage.local.get('probeta.autoFill');
  // Auto viene prendido: si nunca se tocó el interruptor, rellena solo.
  state.autoFill = got['probeta.autoFill'] !== false;
  if (got['probeta.autoFill'] === undefined) await chrome.storage.local.set({ 'probeta.autoFill': true });
  chrome.tabs.onActivated.addListener(({ tabId: id }) => chrome.tabs.get(id).then((t) => onTab(t)));
  chrome.tabs.onUpdated.addListener((id, info, t) => { if (t.active && (info.url || info.status === 'complete')) onTab(t); });
  chrome.windows?.onFocusChanged?.addListener(() => activeTab().then(onTab));
  // La compra de la tienda la guarda el service worker antes de que la pestaña llegue al wizard: si es de esta pestaña,
  // el panel toma a su persona.
  chrome.storage.onChanged.addListener((changes, area) => {
    const lc = area === 'local' && changes['probeta.lastCheckout']?.newValue;
    if (lc && !lc.adopted && lc.tabId === tabId) chrome.tabs.get(tabId).then(onTab).catch(() => {});
  });
  chrome.runtime.onMessage.addListener((msg, sender) => {
    if (msg?.type === 'lenders' && sender.tab?.id === tabId) {
      const had = state.lenders.length;
      state.lenders = msg.list || [];
      if (!had && state.lenders.length) state.lendersAt = Date.now();
      if (!had && state.lenders.length) state.view = 'lenders';
      if (!state.lenders.length && state.view === 'lenders') state.view = 'journey';
      render();
    }
    if (msg?.type === 'autoFilled' && sender.tab?.id === tabId) {
      state.lastAutoFill = msg.fields ? { screen: stepLabel(state.tab?.step) || msg.screen, fields: msg.fields, at: Date.now() }
        : msg.screen === 'documento leído' ? { screen: 'Documento leído', at: Date.now() } : state.lastAutoFill;
      state.error = msg.manualOtp ? MANUAL_OTP : null;
      render();
    }
  });
  setInterval(pollMimic, 4000);
  onTab(await activeTab());
}

const activeTab = async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0];

async function onTab(t) {
  if (!t) return;
  const prevEnv = state.tab?.env;
  tabId = t.id;
  state.tab = detect(t.url || '');
  state.error = null;
  const env = state.tab.env;
  if (state.tab.kind === 'other' || !env || env === 'prod') { state.mimic = 'none'; return render(); }

  if (env !== prevEnv || !state.person) {
    state.person = cache.current[env] || ProbetaPerson.newPerson(usedDocs(env), state.tab.amount || 2000000);
    remember(state.person);
    checkMimic();
  }
  // En la tienda la persona la trae el pedido: la cédula y el celular que el wizard bloquea son los suyos.
  if (await adoptCheckout()) state.visits = {};
  // La solicitud que aparece en la URL es de la persona en uso, si todavía no tenía; si es de otra reciente, se pasa a ésa.
  const t2 = state.tab;
  if (t2.request && state.person.request !== t2.request) {
    const known = recent(env).find((r) => r.request === t2.request);
    if (known) state.person = known;
    else if (!state.person.request) state.person.request = t2.request;
  }
  ensureContent(t.id).then(() => chrome.tabs.sendMessage(t.id, { type: 'lenders' }).catch(() => null)).then((list) => {
    if (Array.isArray(list)) { state.lenders = list; if (!list.length && state.view === 'lenders') state.view = 'journey'; render(); }
  });
  if (t2.step) {
    state.person.step = t2.step;
    await visit(t2);
  }
  await persist();
  render();
  pollMimic();
  // Con Auto, la foto del documento se aprueba sola, una vez por solicitud.
  if (state.autoFill && onIdentityPhoto(t2) && !identityDone.has(t2.request) && !state.identityBusy) {
    identityDone.add(t2.request);
    identity('approve').catch((err) => { state.error = err.message; render(); });
  }
}

// El recorrido: qué pantalla y a qué hora, por pestaña y solicitud (en la sesión del navegador).
async function visit(t) {
  const key = `probeta.visits.${tabId}`;
  const got = (await chrome.storage.session.get(key))[key] || { id: null, steps: {} };
  const id = t.request || `${t.branch}:new`;
  if (got.id !== id && !(got.id?.endsWith(':new') && t.request)) got.steps = {};
  got.id = id;
  if (!got.steps[t.step]) got.steps[t.step] = Date.now();
  await chrome.storage.session.set({ [key]: got });
  state.visits = got.steps;
}

/* LA PERSONA DEL PEDIDO: la última compra de la tienda que vio el service worker (lib/store.js), si es de este ambiente,
 * de hace menos de 10 minutos y nadie la tomó. Si su cédula es la de la persona en uso (una compra que armó Probeta), no
 * cambia nada; si es otra, pasa a ser la persona: la de la caché con esa cédula, o una nueva con los datos del pedido. */
async function adoptCheckout() {
  const t = state.tab;
  if (!isStore(t.flow)) return false;
  const lc = (await chrome.storage.local.get('probeta.lastCheckout'))['probeta.lastCheckout'];
  if (!lc || lc.adopted || lc.env !== t.env || !lc.billing?.document || Date.now() - lc.at > 10 * 60000) return false;
  await chrome.storage.local.set({ 'probeta.lastCheckout': { ...lc, adopted: true } });
  if (lc.billing.document === state.person?.document) return false;
  const b = lc.billing;
  const known = recent(t.env).find((r) => r.document === b.document);
  const base = ProbetaPerson.newPerson([], lc.total || 2000000);
  const person = known || Object.assign(base, {
    document: b.document,
    phone: b.phone || base.phone,
    email: b.email || base.email,
    firstName: b.firstName || base.firstName,
    lastName: b.lastName || base.lastName,
    birthDate: b.birthDate || base.birthDate,
    issuedAt: b.issuedAt || base.issuedAt,
    fromStore: true,
  });
  if (lc.total) person.amount = lc.total;
  person.orderKey = lc.orderKey;
  state.person = person;
  remember(person);
  return true;
}

const recent = (env) => (cache.byEnv[env] ||= []);
const usedDocs = (env) => recent(env).map((r) => r.document);

function remember(person) {
  const env = state.tab.env;
  const list = recent(env).filter((r) => r.document !== person.document);
  list.unshift(person);
  cache.byEnv[env] = list;
  state.recent = cache.byEnv[env];
}

async function persist() {
  if (PREVIEW || !state.person || !state.tab?.env) return;
  const env = state.tab.env;
  cache.current[env] = state.person;
  const i = recent(env).findIndex((r) => r.document === state.person.document);
  if (i >= 0) recent(env)[i] = state.person; else remember(state.person);
  state.recent = recent(env);
  await ProbetaPerson.save(cache);
  await chrome.storage.local.set({ 'probeta.active': state.person });
}

function mimic() { return mimicFor(state.tab?.env, SETTINGS); }

async function checkMimic() {
  const m = mimic();
  if (!m) { state.mimic = 'none'; return render(); }
  state.mimic = 'checking'; renderEnv();
  try { await ProbetaMimic.health(m.base); state.mimic = 'ok'; } catch { state.mimic = 'down'; }
  renderEnv();
}

async function pollMimic() {
  const m = mimic();
  if (!m || !state.person || state.mimic === 'down') return;
  try {
    const rows = await ProbetaMimic.requestsFor(m.base, state.person.document, m.space);
    const changed = rows.length !== state.requests.length;
    state.requests = rows.slice(-30).reverse();
    state.reached = new Set(rows.map((r) => `${r.provider}:${r.route}`));
    state.polledAt = Date.now();
    if (changed || state.view === 'lenders') render();
  } catch { /* Mimic no contestó: el punto de arriba lo dice */ }
}

// ── las acciones ───────────────────────────────────────────────────

async function copy() {
  const p = state.person;
  const text = [`Cédula: ${p.document}`, `Nombre: ${p.firstName} ${p.lastName}`, `Celular: ${p.phone}`, `Correo: ${p.email}`,
    `Monto: ${p.amount}`, `Nacimiento: ${p.birthDate || ''}`, `Expedición: ${p.issuedAt}`, p.request ? `Solicitud: ${p.request}` : ''].filter(Boolean).join('\n');
  await navigator.clipboard.writeText(text);
}

// Otra persona: lo de las centrales se conserva, porque es lo que se está probando.
function freshPerson() {
  const next = ProbetaPerson.newPerson(usedDocs(state.tab.env), state.person?.amount || 2000000);
  if (state.person) {
    next.centrals = structuredClone(state.person.centrals);
    next.lenders = { ...(state.person.lenders || {}) };
  }
  return next;
}

// Nueva solicitud: persona sin solicitud (la de ahora si no empezó), dicta en Mimic y lleva la pestaña al inicio.
async function newRequest() {
  const t = state.tab;
  if (!t.branch) throw new Error('Abrí el wizard de una sucursal para saber dónde empezar.');
  // En la tienda, la compra nueva lleva el token de la sucursal, que sale de una compra que ya pasó por esta pestaña.
  const saved = isStore(t.flow)
    ? ((await chrome.storage.local.get('probeta.checkouts'))['probeta.checkouts'] || {})[`${t.env}:${t.branch}`]
    : null;
  if (isStore(t.flow) && !saved) throw new Error('Abrí una vez una compra de esta tienda: Probeta guarda su token y arma las siguientes.');
  // La persona de un pedido ajeno no se reusa: la compra nueva es de una persona de Probeta.
  if (state.person.request || (state.person.step && state.person.step !== 'solicitar') || state.person.fromStore) {
    state.person = freshPerson();
    remember(state.person);
  }
  const m = mimic();
  try {
    state.person.dictation = await ProbetaMimic.dictatePerson(m.base, state.person);
    await ProbetaMimic.dictateLenders(m.base, state.person.document, chosenSpecs(), state.person.lenders || {});
    state.person.lendersPending = false;
  } catch (err) {
    state.mimic = 'down';
    throw new Error('Mimic no contestó: no se dictó.');
  }
  await persist();
  await chrome.storage.session.remove(`probeta.visits.${tabId}`);
  state.visits = {};
  const url = saved
    ? ProbetaStore.buildCheckout(t.origin, t.branch, saved.contract, state.person)
    : `${t.origin}/${t.flow || 'self-service'}/${t.branch}/solicitar?amount=${state.person.amount}`;
  await chrome.tabs.update(tabId, { url });
  render();
}

/* Al recargar la extensión, las pestañas ya abiertas se quedan con el script viejo, desconectado: no rellena ni oye al
 * panel hasta recargar la página. Si la pestaña no contesta, se le pone el script de nuevo. */
async function ensureContent(id) {
  const alive = await chrome.tabs.sendMessage(id, { type: 'ping' }).catch(() => false);
  if (!alive) await chrome.scripting.executeScript({ target: { tabId: id }, files: ['lib/environment.js', 'content.js'] }).catch(() => {});
}

// La identidad, como el backoffice: el backend avisa al front por socket; si la pantalla no se movió, se la lleva al
// estado de la validación, que es adonde va el front al terminarla y dice adónde sigue.
const identityDone = new Set();
async function identity(action) {
  const t = state.tab;
  state.identityBusy = true;
  render();
  try {
    const r = await chrome.runtime.sendMessage({ type: 'identity', env: t.env, request: t.request, action });
    // Un backend que todavía no deja el veredicto de ADO contesta que ADO no se aprueba a mano: la identidad se elige
    // en la página de ADO (en Mimic, «Aprobar» o «Rechazar»). Probeta deja el pedido en la caché y aprieta «Continuar»:
    // en la página de ADO de Mimic, content.js escribe la cédula (si la pide) y toca el botón. Sólo con Mimic: un ADO
    // de verdad pide las fotos.
    if (r?.error && /ADO/.test(r.error)) {
      identityDone.add(t.request);
      await chrome.storage.local.set({ 'probeta.ado': { action, env: t.env, request: t.request, document: state.person.document, at: Date.now() } });
      const went = await chrome.tabs.sendMessage(tabId, { type: 'continue' }).catch(() => false);
      state.lastAutoFill = { screen: went ? `Identidad por ADO: ${action === 'reject' ? 'rechazando' : 'aprobando'} en su página`
        : `Identidad por ADO: tocá «Continuar» y Probeta ${action === 'reject' ? 'la rechaza' : 'la aprueba'} en su página`, at: Date.now() };
      return;
    }
    if (r?.error) throw new Error(r.error);
    identityDone.add(t.request);
    // Con ADO el backend ya dejó el veredicto: la pantalla de estado de esa validación lo lee y sigue sola, como al
    // volver de ADO. Se arma con el origen de la pestaña, no con la URL del backend, que puede apuntar a otro front.
    if (r.provider === 'ado' && r.adoId) {
      state.lastAutoFill = { screen: action === 'reject' ? 'Identidad por ADO rechazada' : 'Identidad por ADO aprobada', at: Date.now() };
      await chrome.tabs.update(tabId, { url: `${t.origin}/${t.flow}/${t.branch}/${t.request}/identity-validation-status?provider=ado&risk_central_user_id=${encodeURIComponent(r.adoId)}` });
      return;
    }
    state.lastAutoFill = { screen: action === 'reject' ? 'Identidad rechazada' : 'Identidad aprobada', at: Date.now() };
    await new Promise((ok) => setTimeout(ok, 3000));
    const now = detect((await chrome.tabs.get(tabId)).url || '');
    if (onIdentityPhoto(now) && now.request === t.request) {
      await chrome.tabs.update(tabId, { url: `${t.origin}/${t.flow}/${t.branch}/${t.request}/identity-validation-status?provider=aws` });
    }
  } finally {
    state.identityBusy = false;
    render();
  }
}

// Las entidades que se dictan: las del listado que pasan por Mimic, más las elegidas en otra solicitud.
function chosenSpecs() {
  const names = new Set([...state.lenders.map((l) => l.name), ...Object.keys(state.person?.lenders || {})]);
  return [...names].map((name) => ({ name, ...ProbetaLenders.lenderOf(name) })).filter((l) => l.kind === 'mimic');
}

// Volver a consultar: dicta lo elegido y recarga el listado, para que el backend les pregunte de nuevo a las entidades.
async function requery() {
  const m = mimic();
  if (!m) return;
  try {
    await ProbetaMimic.dictateLenders(m.base, state.person.document, chosenSpecs(), state.person.lenders || {});
  } catch {
    state.mimic = 'down';
    throw new Error('Mimic no contestó: no se dictó.');
  }
  state.person.lendersPending = false;
  await persist();
  state.lenders = [];
  render();
  await chrome.tabs.reload(tabId);
}

async function fill() {
  const msg = { type: 'fill', person: state.person };
  let r;
  try { r = await chrome.tabs.sendMessage(tabId, msg); } catch {
    // La pestaña se abrió antes de instalar Probeta: se le inyecta el script y se reintenta.
    await chrome.scripting.executeScript({ target: { tabId }, files: ['lib/environment.js', 'content.js'] });
    r = await chrome.tabs.sendMessage(tabId, msg);
  }
  state.lastAutoFill = r?.done?.length ? { screen: stepLabel(state.tab.step) || 'Pantalla', fields: r.done.length, at: Date.now() } : null;
  state.error = r?.manualOtp ? MANUAL_OTP : r?.done?.length ? null : 'Nada que rellenar acá.';
  render();
}

async function resume(document) {
  const found = recent(state.tab.env).find((r) => r.document === document);
  if (!found) return;
  state.person = found;
  await persist();
  render();
}
