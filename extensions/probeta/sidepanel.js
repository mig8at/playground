/*
 * El panel lateral de Probeta v0: sólo onboarding, sólo Mimic.
 *
 * Lo que mira: la URL de la pestaña activa (de ahí salen el ambiente, la sucursal, la solicitud y la pantalla).
 * Lo que recuerda: la caché por ambiente (lib/person.js). Con quién habla: Mimic (lib/mimic.js). Nada más.
 *
 * Con `?preview=<estado>` pinta con los datos de preview.js y no toca Chrome ni Mimic: así se miran las vistas.
 */
const { detect, mimicFor, STEPS, LABELS } = ProbetaEnv;
const { CENTRAL_MODES } = ProbetaMimic;

const SETTINGS = { mimic: 'https://mimic.creditop.com', localMimic: 'http://localhost:8131' };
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
  const f = (label, value, wide) => `<div class="field${wide ? ' wide' : ''}"><label>${label}</label><div class="value">${esc(value)}</div></div>`;
  return `<section class="panel ${locked ? 'locked' : ''}">
    <header><h2>Persona</h2><span class="aside">
      <button class="icon-btn" data-act="copy" title="Copiar los datos">⧉</button>
      <button class="icon-btn" data-act="new-person" title="Otra persona" ${locked ? 'disabled' : ''}>↻</button>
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
  const cells = order.map((id) => {
    const mode = c.modes[id] || 'ok';
    const changed = mode === 'ok' && changedIn(id).length;
    const label = mode !== 'ok' ? CENTRAL_MODES[id].modes[mode].label : changed ? '●' : '';
    const open = state.openCentral === id;
    return `<button class="central ${mode}${changed ? ' changed' : ''}${open ? ' open' : ''}" data-act="central" data-central="${id}" aria-expanded="${open}"
      title="${open ? 'Ocultar' : 'Cambiar'}">
      <div class="name">${CENTRAL_MODES[id].label}</div>${label ? `<div class="mode">${label}</div>` : ''}</button>`;
  }).join('');
  const d = p.dictation;
  const factory = !Object.keys(c.values).length && !Object.keys(c.modes).length;
  const dictated = factory ? ''
    : d ? `<div class="dictated"><span class="dot ok"></span>Dictado · ${hhmm(d.at)}</div>`
      : `<div class="dictated pending"><span class="dot warn"></span>Sin dictar</div>`;
  return `<section class="panel">
    <header><h2>Centrales</h2></header>
    <div class="body">
      <div class="cascade">${cells}</div>
      ${state.openCentral ? centralEditor(state.openCentral) : ''}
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
    <button class="btn primary" data-act="new-request">＋ Nueva solicitud</button>
    <div class="btn fill ${state.autoFill ? 'auto' : ''}">
      <button class="fill-main" data-act="fill" ${fillable && !state.autoFill ? '' : 'disabled'}>✎ Rellenar</button>
      <button class="switch" role="switch" aria-checked="${state.autoFill}" data-act="auto"
        title="${state.autoFill ? 'Apagar el relleno automático' : 'Rellenar solo cada pantalla que cargue, durante todo el flujo'}">
        <span class="track"><span class="knob"></span></span><span class="switch-label">Auto</span>
      </button>
    </div>
    ${state.autoFill && state.lastAutoFill ? `<div class="auto-note">✓ ${esc(state.lastAutoFill.screen)}</div>` : ''}
    ${stepButton()}
  </div>`;
}

// El botón del paso: sólo en las pantallas que en una prueba no se resuelven como la persona.
function stepButton() {
  const t = state.tab;
  if (t.step === 'identity-validation') {
    return `<button class="btn step" data-act="ado">Aprobar identidad</button>`;
  }
  if (t.step === 'otp' || t.step === 'otp-validation') {
    return `<button class="btn step" data-act="fill">Poner el código</button>`;
  }
  return '';
}

function lowerPanel() {
  const tabs = [
    ['journey', 'Recorrido'],
    ['mimic', 'Mimic', state.requests.length],
    ['cache', 'Caché', state.recent.length],
  ];
  const body = { journey: journey, mimic: requestsView, cache: cacheView }[state.view]();
  return `<section class="panel">
    <nav class="tabs">${tabs.map(([k, l, n]) => `<button class="${state.view === k ? 'on' : ''}" data-act="view" data-view="${k}">${l}${n ? `<span class="count">${n}</span>` : ''}</button>`).join('')}</nav>
    ${body}</section>`;
}

function journey() {
  const t = state.tab;
  const at = STEPS.findIndex((s) => s.key === t.step);
  const items = STEPS.filter((s, i) => !s.optional || state.visits[s.key] || i === at).map((s) => {
    const i = STEPS.indexOf(s);
    const cls = i < at ? 'done' : i === at ? 'now' : 'todo';
    const when = state.visits[s.key] ? `<time>${hhmm(state.visits[s.key])}</time>` : '<span></span>';
    return `<li class="${cls}"><span class="bead"></span><span>${s.label}</span>${when}</li>`;
  }).join('');
  const head = t.request
    ? `<div class="hint" style="padding:10px 12px 0"><span class="mono">${esc(t.request)}</span> · ${t.flow === 'merchant' ? 'asesor' : 'autogestión'}</div>`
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
      ${r.document === state.person.document ? '<button disabled>actual</button>' : '<button data-act="resume">Retomar</button>'}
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
    return render();
  }
  if (act === 'mode') {
    const { central, mode } = el.dataset;
    if (mode === 'ok') delete state.person.centrals.modes[central];
    else state.person.centrals.modes[central] = mode;
    state.person.dictation = null;
    return render();
  }
  if (PREVIEW) return; // en la vista previa, lo demás no hace nada
  // v0: lo que toca la pestaña o Mimic se conecta en el paso siguiente, cuando las vistas estén aprobadas.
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
  render();
});

// ── arranque ───────────────────────────────────────────────────────

if (PREVIEW) window.__state = state; // para las pruebas de la vista previa
if (PREVIEW) {
  Object.assign(state, ProbetaPreview[PREVIEW]());
  render();
}
