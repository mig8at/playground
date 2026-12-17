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
  $app.innerHTML = [personPanel(), centralsPanel(), actions(), lowerPanel(), footer()].join('');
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
    <p>Probeta se prende sola en cualquier ambiente: reconoce el ambiente por la URL y le dicta las centrales a Mimic.</p>
    <div class="envs">
      <span>qa</span><span class="mono">originaciones-qa.dev.creditop.com</span>
      <span>dev</span><span class="mono">originaciones-dev.dev.creditop.com</span>
      <span>staging</span><span class="mono">originaciones-staging.dev.creditop.com</span>
      <span>local</span><span class="mono">localhost:5174</span>
    </div>
  </div></section>${footer()}`;
}

function prodState() {
  return `<div class="notice bad"><span>⛔</span><div><strong>Producción</strong>
    Acá no contesta Mimic: las centrales son las reales. Probeta no dicta ni rellena en producción.</div></div>${footer()}`;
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
    ${locked ? `<div class="lock-note">🔒 Son los datos de la solicitud <span class="mono">${esc(t.request)}</span>. Para otra persona, «Nueva solicitud».</div>` : ''}
    </div></section>`;
}

function centralsPanel() {
  const p = state.person;
  const c = p.centrals;
  const order = ['agildata', 'mareigua', 'tusdatos', 'experian'];
  const cells = order.map((id) => {
    const mode = c.modes[id] || 'ok';
    const label = mode === 'ok' ? 'responde' : CENTRAL_MODES[id].modes[mode].label;
    const open = state.openCentral === id;
    return `<button class="central ${mode}${open ? ' open' : ''}" data-act="central" data-central="${id}" aria-expanded="${open}"
      title="${open ? 'Ocultar' : 'Ver y cambiar lo que contesta'}">
      <div class="name">${CENTRAL_MODES[id].label}</div><div class="mode">${label}</div></button>`;
  }).join('');
  const d = p.dictation;
  const dictated = d
    ? `<div class="dictated"><span class="dot ok"></span>Dictado en Mimic a las ${hhmm(d.at)} · vence en ${Math.max(0, Math.round((d.expiresAt - Date.now()) / 3600000))} h</div>`
    : `<div class="dictated pending"><span class="dot warn"></span>Sin dictar todavía: se dicta al tocar «Nueva solicitud».</div>`;
  return `<section class="panel">
    <header><h2>Centrales</h2><span class="aside">en Mimic · espacio <span class="mono">${esc(state.tab.env)}</span></span></header>
    <div class="body">
      <div class="cascade">${cells}</div>
      ${state.openCentral ? centralEditor(state.openCentral) : ''}
      ${dictated}
    </div></section>`;
}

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
    const v = c.values[f.field];
    if (f.type === 'select') {
      return `<select data-field="${f.field}">${f.options.map((o) => `<option ${o === v ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
    }
    const shown = f.type === 'money' ? Number(v).toLocaleString('es-CO') : v;
    return `<input data-field="${f.field}" data-type="${f.type}" value="${esc(shown)}" inputmode="numeric">`;
  };
  const fields = mode === 'ok' && spec.fields.length
    ? `<div class="editor-fields">${spec.fields.map((f) => `<div class="field${f.wide ? ' wide' : ''}"><label>${f.label}</label>${f.type === 'money' ? '<div class="money">$ ' + input(f) + '</div>' : input(f)}</div>`).join('')}</div>`
    : mode !== 'ok' ? `<p class="hint">Con «${CENTRAL_MODES[id].modes[mode].label}» no hay valores que cambiar.</p>` : '';
  return `<div class="central-editor ${id}">
    <div class="editor-head"><span>Qué contesta</span><div class="seg small">${modes}</div></div>
    ${fields}
    <p class="hint">${spec.note}</p>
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
    ${state.autoFill && state.lastAutoFill ? `<div class="auto-note">✓ ${esc(state.lastAutoFill.screen)} · ${state.lastAutoFill.fields} campos a las ${hhmm(state.lastAutoFill.at)}</div>` : ''}
    ${stepButton()}
  </div>`;
}

// El botón del paso: sólo en las pantallas que en una prueba no se resuelven como la persona.
function stepButton() {
  const t = state.tab;
  if (t.step === 'identity-validation') {
    return `<button class="btn step" data-act="ado">Aprobar identidad en Mimic <small>· la página de ADO de Mimic</small></button>`;
  }
  if (t.step === 'otp' || t.step === 'otp-validation') {
    return `<button class="btn step" data-act="fill">Poner el código <small>· Mimic acepta cualquiera</small></button>`;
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
    ? `<div class="hint" style="padding:10px 12px 0">Solicitud <span class="mono">${esc(t.request)}</span> · sucursal <span class="mono">${esc(t.branch)}</span> · ${t.flow === 'merchant' ? 'asesor' : 'autogestión'}</div>`
    : `<div class="hint" style="padding:10px 12px 0">Sucursal <span class="mono">${esc(t.branch)}</span> · todavía sin solicitud</div>`;
  return head + `<ol class="timeline">${items}</ol>`;
}

function requestsView() {
  if (!state.requests.length) {
    return `<div class="empty-state"><p>El backend todavía no le preguntó nada a Mimic por la cédula <span class="mono">${esc(state.person.document)}</span>.</p>
      <p>Aparece al enviar los datos personales.</p></div>`;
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
  if (!state.recent.length) return `<div class="empty-state"><p>Todavía no hay personas en ${esc(LABELS[state.tab.env])}.</p></div>`;
  return `<ul class="recent">${state.recent.map((r) => `<li class="${r.document === state.person.document ? 'current' : ''}">
      <span class="who">${esc(r.document)} · ${esc(r.phone)}</span>
      <span class="where">${r.request ? `solicitud ${esc(r.request)} · ` : ''}${esc(stepLabel(r.step) || 'sin empezar')} · ${hhmm(r.createdAt)}</span>
      ${r.document === state.person.document ? '<button disabled>actual</button>' : '<button data-act="resume">Retomar</button>'}
    </li>`).join('')}</ul>`;
}

function footer() {
  return `<div class="footer"><span class="off">Base de datos · apagada en v0</span><span>${esc(SETTINGS.mimic.replace('https://', ''))}</span></div>`;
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
  const raw = el.value.trim();
  const value = el.tagName === 'SELECT' ? raw : Number(raw.replace(/\D/g, '')) || 0;
  state.person.centrals.values[el.dataset.field] = value;
  state.person.dictation = null;
  render();
});

// ── arranque ───────────────────────────────────────────────────────

if (PREVIEW) {
  Object.assign(state, ProbetaPreview[PREVIEW]());
  render();
}
