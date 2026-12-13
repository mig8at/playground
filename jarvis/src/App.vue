<script setup>
// Qué se guarda de una meta (bin/jarvis start --keep, server/keep.go): se ve en la tarjeta y en el panel de Claude.
const KEEP_LABEL = { none: 'sólo investiga', run: 'guarda la corrida', flow: 'guarda el flujo', recipe: 'guarda flujo y receta' }
const KEEP_SAYS = {
  none: 'Al terminar no queda nada: ni la corrida ni el flujo',
  run: 'Al terminar queda la corrida (fotos, consola y red), sin flujo',
  flow: 'Al terminar queda la corrida y, si terminó bien, el flujo',
  recipe: 'Al terminar queda la corrida, el flujo y su receta por API',
}
/* Jarvis · la interfaz. Flujos para usar herramientas complejas: le decís a Claude qué querés hacer en una app,
 * lo ves trabajar en vivo (el navegador real en el editor y lo que piensa a la derecha) y lo que aprende queda como
 * FLUJO (jarvis/flows, JSON en git): se reproduce navegando de nuevo, con sus datos precargados o abiertos, y
 * para donde tiene que actuar la persona (o en lo irreversible).
 *
 * Todo llega por UN stream en tiempo real (/api/events, server/events.go); los cuadros del navegador, por el suyo
 * (/api/live/frames). La ruta: #/ (en vivo), #/project/<app> (su portada), #/flow/<app>/<id>. */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { vResize, readSize, saveSize, readPref, savePref, fitRegions, cssSize, bindThemeToggle, readHashRoute, hashRoute, setRoute, confirmDialog, toast, registerCommands, bindCommandPalette } from './workbench.js'
import RunViewer from './RunViewer.vue'
import RegionMenu from './RegionMenu.vue'

// Cada pedido va a la pestaña que se está mirando (server/tabs.go): sin el encabezado, el servidor usaría la última
// que se abrió, que puede ser la de Claude.
async function api(path, opts = {}) {
  const headers = { ...(opts.headers || {}) }
  if (viewTab.value) headers['X-Jarvis-Tab'] = viewTab.value
  const res = await fetch(path, { ...opts, headers })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`)
  return body
}

// ── la ruta ──
const view = ref({ kind: 'live' }) // live · run {id} · flow {app, id}
function parseRoute() {
  const p = readHashRoute().parts
  if (p[0] === 'flow' && p[1] && p[2]) return { kind: 'flow', app: p[1], id: p[2] }
  if (p[0] === 'project' && p[1]) return { kind: 'project', app: p[1] }
  return { kind: 'live' }
}
view.value = parseRoute()
function go(v) {
  view.value = v
  const parts = v.kind === 'flow' ? ['flow', v.app, v.id] : v.kind === 'project' ? ['project', v.app] : []
  setRoute(hashRoute(parts), { push: true })
}
const onHashChange = () => { view.value = parseRoute() }

// ── las pestañas: varias sesiones a la vez, cada una con su página, su Claude y sus pasos ──
const tabs = ref([])
const viewTab = ref('') // la que se está mirando; elegirla no cambia a qué pestaña le hablan los comandos de Claude
const liveStates = ref({})
const askStates = ref({})
const askEventsBy = ref({})
const tabLabel = (t) => (t.active ? t.title || t.site || t.url : 'Vacía')
let tabsSeen = null
function onTabs(list) {
  const ids = list.map((t) => t.id)
  // Una pestaña que aparece después de cargar (la abrió Claude o «+») se sigue: es lo que hay que mirar.
  const fresh = tabsSeen ? ids.filter((id) => !tabsSeen.has(id)) : []
  tabsSeen = new Set(ids)
  tabs.value = list
  if (fresh.length) viewTab.value = fresh[fresh.length - 1]
  else if (!ids.includes(viewTab.value)) viewTab.value = (list.find((t) => t.last) || list[list.length - 1])?.id || ''
}
// ── seguir a Claude: la vista salta a la pestaña donde está actuando ──
// Con varias pestañas, Claude trabaja en una mientras se mira otra. Cada señal de trabajo en una pestaña (un comando o
// un pensamiento suyo, un paso nuevo, otra página) la trae al frente, para ver cómo trabaja sin buscarla. Si la persona
// eligió una pestaña a mano, se respeta un rato (FOLLOW_PAUSE_MS): seguir no puede pelearle la pantalla.
const FOLLOW_PAUSE_MS = 20_000
const followClaude = ref(readPref('jarvis.follow', '1') === '1')
watch(followClaude, (on) => savePref('jarvis.follow', on ? '1' : '0'))
let manualUntil = 0
function pickTab(id) {
  viewTab.value = id
  manualUntil = Date.now() + FOLLOW_PAUSE_MS
}
function followTo(id) {
  lastActed.value = id
  if (liveMode.value === 'grid') return // en la grilla se marca la tarjeta; no se cambia de vista
  if (!followClaude.value || !id || id === viewTab.value || Date.now() < manualUntil) return
  if (!tabs.value.some((t) => t.id === id)) return
  viewTab.value = id
  go({ kind: 'live' })
}
/** Lo que cuenta como «Claude trabajó acá»: un paso más o una página distinta (no el análisis de fondo, que sube solo). */
function liveMoved(prev, st) {
  if (!prev) return false
  return (st.steps?.length ?? 0) > (prev.steps?.length ?? 0) || (!!st.url && st.url !== prev.url)
}

// ── la vista «Todas»: cada sesión en vivo a la vez (miniaturas, server/thumbs.go) ──
// Un solo stream con el último cuadro de cada sesión, uno por segundo: la que se abre en grande sigue por el suyo, a
// velocidad completa. Las miniaturas no cuentan como mirar: no frenan el cierre automático de las sesiones.
const liveMode = ref(readPref('jarvis.liveMode', 'one') === 'grid' ? 'grid' : 'one')
watch(liveMode, (m) => savePref('jarvis.liveMode', m))
// #/all abre directo la vista «Todas» (bin/cockpit open jarvis '#/all': la demo de paralelismo la usa).
const wantsAll = () => readHashRoute().parts[0] === 'all'
if (wantsAll()) liveMode.value = 'grid'
window.addEventListener('hashchange', () => { if (wantsAll()) { accountFilter.value = ''; liveMode.value = 'grid'; view.value = { kind: 'live' } } })
const thumbs = ref({}) // id de la sesión → la imagen (data URL)
const lastActed = ref('') // la sesión donde Claude hizo algo por última vez: su tarjeta se marca
// Los colores de los grupos de pestañas, como los pinta Chrome (chrome.tabGroups.Color).
const GROUP_COLORS = { grey: '#5f6368', blue: '#1a73e8', red: '#d93025', yellow: '#f9ab00', green: '#188038', pink: '#d01884',
  purple: '#9334e6', cyan: '#007b83', orange: '#fa903e' }
const gridTabs = computed(() => tabs.value.filter((t) => t.active || thumbs.value[t.id]))

// ── las cuentas ──
// Las pestañas de arriba son las CUENTAS (los perfiles de Chrome con Jarvis): cada una muestra sus sesiones en vista
// previa y una tarjeta abre la sesión en grande. Los grupos siguen siendo de las tareas, adentro de cada cuenta.
// Decisión de Miguel (2026-12-13): una pestaña por página sobraba, las vistas previas ya las muestran.
const tabProfile = ref({}) // id → la cuenta de una sesión todavía vacía (la abrió «+» o una página desde una cuenta)
const accountKey = (t) => t?.profileKey || tabProfile.value[t?.id] || ''
const chromeProfiles = ref([]) // los perfiles de Chrome con Jarvis, conectados o cerrados (GET /api/chrome)
async function loadProfiles() {
  try {
    const d = await fetch('/api/chrome').then((r) => r.json())
    chromeProfiles.value = (d.profiles || []).filter((p) => p.jarvis && p.key)
  } catch { /* la API no contesta: quedan las cuentas de las sesiones */ }
}
loadProfiles()
setInterval(loadProfiles, 15_000)
const accountInfo = computed(() => {
  const m = {}
  const add = (key, name, email, connected) => {
    if (!key) return
    const cur = m[key] || { key, name: '', email: '', connected: false }
    cur.name ||= name || (email || key).split('@')[0]
    cur.email ||= email || ''
    cur.connected ||= !!connected
    m[key] = cur
  }
  for (const p of chromeProfiles.value) add(p.key, p.name, p.email, p.connected)
  for (const t of tabs.value) add(t.profileKey, t.profileName, t.profileEmail, true)
  return m
})
// accountList: una pestaña por cuenta, con cuántas sesiones tiene y si alguna trabaja o te necesita.
const accountList = computed(() => Object.values(accountInfo.value).map((a) => {
  const mine = tabs.value.filter((t) => accountKey(t) === a.key && (t.active || t.busy))
  return { ...a, count: mine.length, busy: mine.some((t) => t.busy), attention: mine.find((t) => t.attention)?.attention || '' }
}))
const multiAccount = computed(() => Object.keys(accountInfo.value).length > 1)
const accountFilter = ref('') // la cuenta cuyas sesiones se ven; vacío, todas («Todas»)
watch(accountInfo, (m) => { if (accountFilter.value && !m[accountFilter.value]) accountFilter.value = '' })
// sections parte las sesiones de «Todas» por cuenta, en el orden de las pestañas; las vacías sin cuenta, al final.
function sections(list) {
  const f = accountFilter.value
  if (f) return [{ id: f, account: accountInfo.value[f] || null, tabs: list.filter((t) => accountKey(t) === f) }]
  if (!multiAccount.value) return [{ id: '-', account: null, tabs: list }]
  const order = Object.keys(accountInfo.value)
  const by = {}
  for (const t of list) {
    const k = accountInfo.value[accountKey(t)] ? accountKey(t) : ''
    ;(by[k] ||= []).push(t)
  }
  return [...order, ''].filter((k) => by[k]?.length).map((k) => ({ id: k || '-', account: accountInfo.value[k] || null, tabs: by[k] }))
}
const accountInitial = (a) => (a.name || a.email || '?').trim().charAt(0).toUpperCase()
// La pestaña de la cuenta está prendida si se ven sus vistas previas o una sesión suya en grande.
function accountOn(k) {
  if (view.value.kind !== 'live') return false
  return liveMode.value === 'grid' ? accountFilter.value === k : accountKey(viewedTab.value) === k
}
// pickAccount: sus sesiones en vista previa; con una sola, ésa en grande. Otro toque estando en grande vuelve a las
// vistas previas.
function pickAccount(k) {
  const mine = tabs.value.filter((t) => accountKey(t) === k && (t.active || t.busy))
  const showingIt = liveMode.value === 'one' && view.value.kind === 'live' && accountKey(viewedTab.value) === k
  accountFilter.value = k
  if (mine.length === 1 && !showingIt) {
    pickTab(mine[0].id)
    liveMode.value = 'one'
  } else liveMode.value = 'grid'
  go({ kind: 'live' })
}
function showAll() {
  const on = liveMode.value === 'grid' && !accountFilter.value
  accountFilter.value = ''
  liveMode.value = on ? 'one' : 'grid'
  go({ kind: 'live' })
}
// emptyTab: una sesión vacía para la cuenta k (reusa una vacía si hay; si no, crea una) y la deja a la vista.
async function emptyTab(k) {
  let t = tabs.value.find((x) => !x.active && !x.busy && !x.profileKey)
  if (!t) t = await api('/api/tabs', { method: 'POST' })
  if (k) tabProfile.value = { ...tabProfile.value, [t.id]: k }
  viewTab.value = t.id
  return t
}
const gridSections = computed(() => sections(gridTabs.value))
function lastStep(id) {
  const steps = liveStates.value[id]?.steps || []
  const s = steps[steps.length - 1]
  return s ? (s.ok === false ? '✗ ' : '✓ ') + (s.target || s.code || '') : ''
}
function openFromGrid(id) {
  pickTab(id)
  liveMode.value = 'one'
}
let thumbStream = null
let thumbsSeenAt = Date.now()
setInterval(() => { if (thumbStream && Date.now() - thumbsSeenAt > STREAM_STALE_MS) openThumbs() }, 5_000)
function openThumbs() {
  thumbStream?.close()
  thumbsSeenAt = Date.now()
  thumbStream = new EventSource('/api/live/thumbs')
  thumbStream.addEventListener('ping', () => { thumbsSeenAt = Date.now() })
  thumbStream.addEventListener('thumb', (e) => {
    thumbsSeenAt = Date.now()
    try {
      const { tab, frame } = JSON.parse(e.data)
      thumbs.value = { ...thumbs.value, [tab]: 'data:image/jpeg;base64,' + frame.data }
    } catch { /* cuadro roto */ }
  })
  thumbStream.addEventListener('gone', (e) => {
    try {
      const { tab } = JSON.parse(e.data)
      const next = { ...thumbs.value }
      delete next[tab]
      thumbs.value = next
    } catch { /* evento roto */ }
  })
}
const gridShown = computed(() => liveMode.value === 'grid' && view.value.kind === 'live')
watch(gridShown, (on) => {
  if (on) openThumbs()
  else { thumbStream?.close(); thumbStream = null }
}, { immediate: true })

async function newTab() {
  // La sesión nueva es de la cuenta que se está mirando (la de las vistas previas, o la de la sesión a la vista).
  try {
    await emptyTab(accountFilter.value || accountKey(viewedTab.value))
    liveMode.value = 'one'
    go({ kind: 'live' })
  } catch (e) { liveError.value = e.message }
}
async function closeTab(id) {
  const t = tabs.value.find((x) => x.id === id)
  if (t?.busy && !(await confirmDialog({ title: '¿Cerrar la pestaña?', description: `En esta pestaña está trabajando Claude («${t.meta}»). Si la cerrás, se frena.`, confirm: 'Cerrar', destructive: true }))) return
  try { await api(`/api/tabs/${id}`, { method: 'DELETE' }) } catch (e) { liveError.value = e.message }
}

// ── el estado, en tiempo real (el de la pestaña que se mira) ──
const liveState = computed(() => liveStates.value[viewTab.value] || { active: false, steps: [] })
const askState = computed(() => askStates.value[viewTab.value] || { running: false, waiting: false, meta: '', total: 0 })
const askEvents = computed(() => askEventsBy.value[viewTab.value] || [])
const flows = ref([])
const apps = ref([])
// Las corridas guardadas, para la portada («Lo último»): llegan al arrancar y por el stream cuando cambian.
const runs = ref([])
const connected = ref(false)
// La lista de proyectos nace vacía y llega por el stream: «vacía» sólo quiere decir «no hay» después de la primera
// entrega (loaded). Antes de eso se está conectando, o la API no contesta (offline): tres estados, tres textos.
const loaded = ref(false)
const offline = ref(false)
let events = null
let reconnectTimer = 0
// Vigía del stream: el servidor manda algo al menos cada 10 s (un `ping`, o la lista de sesiones, que cambia cada
// segundo). Si pasan STREAM_STALE_MS sin nada, la conexión quedó colgada (pasaba tras reiniciar el servidor: seguía
// «abierta» por el proxy sin traer nada, y la interfaz mostraba sesiones viejas) y se reabre.
const STREAM_STALE_MS = 25_000
let eventsSeenAt = Date.now()
setInterval(() => { if (events && Date.now() - eventsSeenAt > STREAM_STALE_MS) connect() }, 5_000)
function connect() {
  eventsSeenAt = Date.now()
  clearTimeout(reconnectTimer)
  events?.close()
  events = new EventSource('/api/events')
  const source = events
  events.onopen = () => { connected.value = true; offline.value = false }
  events.onerror = () => {
    connected.value = false
    offline.value = true
    // EventSource se reconecta solo cuando se corta la conexión, pero NO cuando le contestan un error HTTP (el proxy
    // de Vite devuelve uno con la API caída): queda cerrado para siempre y había que recargar la página.
    if (source.readyState === EventSource.CLOSED && events === source) reconnectTimer = setTimeout(connect, 2000)
  }
  const on = (kind, fn) => events.addEventListener(kind, (e) => { eventsSeenAt = Date.now(); try { fn(JSON.parse(e.data)) } catch { /* evento roto */ } })
  events.addEventListener('ping', () => { eventsSeenAt = Date.now() })
  on('tabs', onTabs)
  on('live', (st) => {
    const prev = liveStates.value[st.tab]
    liveStates.value = { ...liveStates.value, [st.tab]: st }
    if (liveMoved(prev, st)) followTo(st.tab)
  })
  on('askstate', (st) => {
    const evs = askEventsBy.value
    if (st.total === 0) askEventsBy.value = { ...evs, [st.tab]: [] } // una meta nueva
    if (st.events?.length && st.events.length === st.total) askEventsBy.value = { ...askEventsBy.value, [st.tab]: st.events } // al conectarse: todo
    askStates.value = { ...askStates.value, [st.tab]: st }
  })
  on('ask', (ev) => {
    const list = askEventsBy.value[ev.tab] || []
    if (ev.n === list.length) askEventsBy.value = { ...askEventsBy.value, [ev.tab]: [...list, ev] }
    if (ev.k === 'act' || ev.k === 'think') followTo(ev.tab)
  })
  on('flows', (v) => { flows.value = v; if (view.value.kind === 'flow') loadView(view.value) })
  on('apps', (v) => { apps.value = v; loaded.value = true })
  on('runs', (v) => { runs.value = v || [] })
}
fetch('/api/runs').then((r) => (r.ok ? r.json() : [])).then((v) => { if (!runs.value.length) runs.value = v || [] }).catch(() => {})


// ── Claude trabajando ──
const askReply = ref('')
const askError = ref('')
async function answerAsk(text) {
  askError.value = ''
  try { await api('/api/ask/answer', { method: 'POST', body: JSON.stringify({ text }) }); askReply.value = '' } catch (e) { askError.value = e.message }
}
async function stopAsk() { try { await api('/api/ask/stop', { method: 'POST' }) } catch (e) { askError.value = e.message } }
const KW_CLASS = { LISTO: 'kw-ok', 'NO PUDE': 'kw-bad', NECESITO: 'kw-ask', CONFIRMAR: 'kw-ask' }
const plainText = (t) => (t || '').replace(/(\*\*|__)(.+?)\1/g, '$2')
const keywordOf = (t) => ['LISTO', 'NO PUDE', 'NECESITO', 'CONFIRMAR'].find((k) => (t || '').replace(/^[\s*_#>`]+/, '').toUpperCase().startsWith(k)) || ''
const stripKeyword = (t) => plainText(t).replace(/^\s*[*_#>`]*\s*(LISTO|NO PUDE|NECESITO|CONFIRMAR)\s*:?[*_]*\s*/i, '')
const askKeyword = computed(() => [...askEvents.value].reverse().find((e) => e.k === 'ask')?.t || '')
const askQuestion = computed(() => (askState.value.waiting ? stripKeyword([...askEvents.value].reverse().find((e) => e.k === 'result')?.t) : ''))
const askFlow = computed(() => askEvents.value.find((e) => e.k === 'flow')?.t || '')
const timeline = computed(() => askEvents.value.filter((e) => !['out', 'ask', 'report', 'flow', 'site'].includes(e.k)))
function guideText(cmd) { return cmd.match(/^jarvis point\s+(?:\S+|'[^']*')\s+'(.*)'\s*$/)?.[1] || '' }
const agentShown = computed(() => askState.value.running || askEvents.value.length > 0)
// El sidebar derecho: la información del flujo abierto, o Claude trabajando (con pestañas si hay las dos).
const flowOpen = computed(() => view.value.kind === 'flow' && !!flowData.value)
const auxTab = ref('flow')
const auxShows = computed(() => (flowOpen.value && (auxTab.value === 'flow' || !agentShown.value) ? 'flow' : 'agent'))
// Cuando Claude arranca (por ask o desde la conversación), su panel se abre aunque se haya cerrado antes.
watch(() => askState.value.running, (on) => { if (on) { auxOpen.value = true; auxTab.value = 'agent'; saveSize('jarvis.aux-open', 1) } })

// ── la sesión en vivo: el navegador real en el editor ──
const isLive = computed(() => !!liveState.value.active)
const liveError = ref('')
const liveURL = ref('')
watch(() => liveState.value.url, (u) => { if (u && document.activeElement?.id !== 'live-url') liveURL.value = u })
const liveCanvas = ref(null)
const frameMeta = ref(null)
const editorBody = ref(null)
const editorBox = ref({ w: 0, h: 0 })
let resizeObs = null
let frames = null
// Cada cuadro se decodifica aparte y sin orden garantizado (uno liviano puede terminar antes que el pesado que
// llegó antes): llevan número, y el que termina tarde no se pinta sobre uno más nuevo. Reabrir el stream (otra
// pestaña, otro dispositivo) sigue la misma cuenta, así que un cuadro del stream anterior tampoco pisa al nuevo.
let frameSeq = 0
let framePainted = 0
function openFrames() {
  frames?.close()
  frames = new EventSource(`/api/live/frames?tab=${encodeURIComponent(viewTab.value)}`)
  const source = frames
  frames.onmessage = (e) => {
    try {
      const msg = JSON.parse(e.data)
      const canvas = liveCanvas.value
      if (!canvas) return
      const seq = ++frameSeq
      const img = new Image()
      img.onload = () => {
        if (seq < framePainted || frames !== source) return
        framePainted = seq
        if (canvas.width !== img.width || canvas.height !== img.height) { canvas.width = img.width; canvas.height = img.height }
        canvas.getContext('2d').drawImage(img, 0, 0)
      }
      img.src = 'data:image/jpeg;base64,' + msg.data
      frameMeta.value = msg.meta
    } catch { /* cuadro roto */ }
  }
  frames.addEventListener('end', () => { frames?.close(); frames = null })
}
const showLive = computed(() => isLive.value && view.value.kind === 'live' && liveMode.value === 'one')
watch(showLive, (on) => {
  if (on) requestAnimationFrame(() => { openFrames(); watchEditor() })
  else { frames?.close(); frames = null }
}, { immediate: true })
watch(() => liveState.value.device, () => { if (showLive.value) openFrames() }) // cambiar de dispositivo reabre el navegador
watch(viewTab, () => { if (showLive.value) requestAnimationFrame(openFrames) }) // otra pestaña: sus cuadros
function watchEditor() {
  resizeObs?.disconnect()
  if (!editorBody.value) return
  const measure = () => { editorBox.value = { w: editorBody.value.clientWidth, h: editorBody.value.clientHeight } }
  measure()
  resizeObs = new ResizeObserver(measure)
  resizeObs.observe(editorBody.value)
}
const isMobile = computed(() => liveState.value.device === 'mobile')
const guide = computed(() => (isLive.value ? liveState.value.guide : null))
const replay = computed(() => (isLive.value ? liveState.value.replay : null))
const replayHidden = ref('')
const replayShown = computed(() => replay.value && replay.value.report !== replayHidden.value)
const replayActive = computed(() => replay.value && !['done', 'stopped'].includes(replay.value.status))
// El navegador tiene el tamaño FIJO de su dispositivo: acá se escala para entrar entero (sin agrandarse).
const liveFit = computed(() => {
  // El tamaño de lo que se está transmitiendo: la página, o una ventana emergente (más chica) mientras está abierta.
  const w = (liveState.value.popup && frameMeta.value?.deviceWidth) || liveState.value.width || 1280
  const h = (liveState.value.popup && frameMeta.value?.deviceHeight) || liveState.value.height || 800
  const pad = (isMobile.value ? 48 : 16) + (guide.value || replayShown.value || liveState.value.popup ? 76 : 0)
  const sc = Math.min((editorBox.value.w - pad) / w, (editorBox.value.h - pad) / h, 1)
  return sc > 0 ? { width: `${Math.floor(w * sc)}px`, height: `${Math.floor(h * sc)}px` } : {}
})
const guideStyle = computed(() => {
  const g = guide.value
  if (!g?.box || !g.view?.w) return null
  const pct = (n, d) => `${(n / d) * 100}%`
  return { left: pct(g.box.x, g.view.w), top: pct(g.box.y, g.view.h), width: pct(g.box.w, g.view.w), height: pct(g.box.h, g.view.h) }
})
function toPage(e) {
  const r = liveCanvas.value.getBoundingClientRect()
  const w = frameMeta.value?.deviceWidth || liveState.value.width || 1280
  const h = frameMeta.value?.deviceHeight || liveState.value.height || 800
  return { x: ((e.clientX - r.left) / r.width) * w, y: ((e.clientY - r.top) / r.height) * h }
}
function sendInput(ev) { api('/api/live/input', { method: 'POST', body: JSON.stringify(ev) }).catch((e) => { liveError.value = e.message }) }
// Pegar en el campo con el foco: el texto copiado se escribe tal cual (una contraseña larga, un código). No queda
// en ningún paso ni registro: sólo viaja a la API local y se teclea en la página.
function onCanvasPaste(e) {
  const text = e.clipboardData?.getData('text/plain') || ''
  if (!text) return
  e.preventDefault()
  sendInput({ type: 'text', text })
}
function onCanvasClick(e) { liveCanvas.value.focus(); sendInput({ type: 'click', ...toPage(e) }) }
let wheelAcc = 0, wheelTimer = null, wheelAt = null
function onCanvasWheel(e) {
  wheelAcc += e.deltaY
  wheelAt = toPage(e)
  clearTimeout(wheelTimer)
  wheelTimer = setTimeout(() => { sendInput({ type: 'wheel', ...wheelAt, dy: wheelAcc }); wheelAcc = 0 }, 60)
}
const KEYS = new Set(['Enter', 'Backspace', 'Tab', 'Escape', 'Delete', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'])
function onCanvasKey(e) {
  const mod = e.ctrlKey || e.metaKey || e.altKey
  // Ctrl+V / Cmd+V: no se manda el atajo (el Chromium del navegador tiene su propio portapapeles, vacío); el
  // navegador de la interfaz dispara «paste» con lo que la persona copió, y onCanvasPaste lo escribe.
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'v') return
  if (e.key.length === 1 && !mod) { e.preventDefault(); sendInput({ type: 'text', text: e.key }); return }
  if (KEYS.has(e.key) || (mod && e.key.length === 1)) {
    e.preventDefault()
    const prefix = (e.ctrlKey ? 'Control+' : '') + (e.metaKey ? 'Meta+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey && e.key.length > 1 ? 'Shift+' : '')
    sendInput({ type: 'key', key: prefix + e.key })
  }
}
async function liveNav(action, url = '') { liveError.value = ''; try { await api('/api/live/nav', { method: 'POST', body: JSON.stringify({ action, url }) }) } catch (e) { liveError.value = e.message } }
async function liveStop() { try { await api('/api/live/stop', { method: 'POST' }) } catch (e) { liveError.value = e.message } }
// Abrir cualquier página en vivo: en una pestaña de tu Chrome (la extensión Jarvis), con tu sesión.
const urlInput = ref('')
const opening = ref(false)
// Una página se abre en la cuenta que se mira. Desde las vistas previas de una cuenta, en una sesión nueva de esa
// cuenta (no encima de la que quedó a la vista); si no, en la sesión a la vista y en su cuenta.
async function profileParam() {
  if (liveMode.value === 'grid' && view.value.kind === 'live' && accountFilter.value) await emptyTab(accountFilter.value)
  const k = viewedTab.value?.profileKey || tabProfile.value[viewTab.value] || ''
  liveMode.value = 'one'
  return k ? `&profile=${encodeURIComponent(k)}` : ''
}
async function openURL(raw) {
  let u = raw.trim()
  if (!u) return
  if (!/^https?:\/\//i.test(u)) u = (/^(localhost|127\.|\[::1\])/.test(u) ? 'http://' : 'https://') + u
  opening.value = true
  liveError.value = ''
  try { await api(`/api/live/start?url=${encodeURIComponent(u)}${await profileParam()}`, { method: 'POST' }); urlInput.value = ''; go({ kind: 'live' }) } catch (e) { liveError.value = e.message } finally { opening.value = false }
}
async function openApp(a) {
  liveError.value = ''
  try { await api(`/api/live/start?url=${encodeURIComponent(a.url)}${await profileParam()}`, { method: 'POST' }); go({ kind: 'live' }) } catch (e) { liveError.value = e.message }
}
// La guía de Claude (modo enseñame): «Hecho» / «No lo encuentro».
const guideNote = ref('')
const guideStuck = ref(false)
async function answerGuide(done) {
  try { await api('/api/live/guide/answer', { method: 'POST', body: JSON.stringify({ done, note: done ? '' : guideNote.value }) }); guideNote.value = ''; guideStuck.value = false } catch (e) { liveError.value = e.message }
}
// La reproducción de un flujo.
async function replayAnswer(choice) { try { await api('/api/live/replay/answer', { method: 'POST', body: JSON.stringify({ choice }) }) } catch (e) { liveError.value = e.message } }
const viewError = ref('')

// ── un flujo abierto (su video es el de su última corrida, que vive en .data) ──
const flowData = ref(null)
const flowVideo = ref(null)
async function loadView(v) {
  viewError.value = ''
  try {
    if (v.kind === 'flow') {
      flowData.value = await api(`/api/flows/${v.app}/${v.id}`)
      const src = flowData.value.flow.lastRun || flowData.value.flow.run
      flowVideo.value = src ? await api(`/api/runs/${encodeURIComponent(src)}`).catch(() => null) : null
    }
  } catch (e) { viewError.value = e.message }
}
watch(view, (v) => { flowData.value = flowVideo.value = null; if (v.kind === 'flow') auxTab.value = 'flow'; loadView(v) }, { immediate: true })
// Lo que se edita de un flujo: el valor de cada dato y si el paso para para que lo haga la persona.
const flowSteps = computed(() => flowData.value?.flow.steps || [])
const flowParams = computed(() => flowSteps.value.map((s, i) => ({ ...s, i })).filter((s) => s.param))
async function saveFlowStep(i, patch) {
  const steps = flowSteps.value.map((_, j) => (j === i ? patch : {}))
  try { await api(`/api/flows/${view.value.app}/${view.value.id}`, { method: 'PUT', body: JSON.stringify({ steps }) }) } catch (e) { viewError.value = e.message }
}
async function renameFlow(name) {
  name = name.trim()
  if (!name || name === flowData.value.flow.name) return
  try { await api(`/api/flows/${view.value.app}/${view.value.id}`, { method: 'PUT', body: JSON.stringify({ name }) }) } catch (e) { viewError.value = e.message }
}
function editStepText(i, el) {
  const t = el.innerText.trim()
  if (t && t !== flowSteps.value[i].instruction) saveFlowStep(i, { instruction: t })
  else el.innerText = flowSteps.value[i].instruction || flowSteps.value[i].action
}
async function removeStep(i) {
  if (await confirmDialog({ title: `¿Sacar el paso ${i + 1} del flujo?`, description: `«${flowSteps.value[i].instruction || flowSteps.value[i].action}»`, confirm: 'Sacar', destructive: true })) saveFlowStep(i, { delete: true })
}
// Los arreglos que propuso una repetición (server/repair.go): un elemento había cambiado y se siguió con uno
// parecido. No se escriben solos en el flujo: se aplican o se descartan acá (o con bin/jarvis flows repairs).
const flowRepairs = computed(() => flowData.value?.flow.repairs || [])
const repairOf = (i) => flowRepairs.value.find((r) => r.step === i)
async function resolveRepairs(action) {
  viewError.value = ''
  try {
    await api(`/api/flows/${view.value.app}/${view.value.id}/repairs`, { method: 'POST', body: JSON.stringify({ action }) })
    toast(action === 'apply' ? 'Arreglo aplicado' : 'Arreglo descartado', { icon: 'check', description: action === 'apply' ? 'La próxima repetición usa los elementos nuevos' : 'El flujo queda como estaba' })
  } catch (e) { viewError.value = e.message }
}
async function playFlow(m) {
  viewError.value = ''
  try { await api(`/api/flows/${view.value.app}/${view.value.id}/replay`, { method: 'POST', body: JSON.stringify({ mode: m }) }); go({ kind: 'live' }) } catch (e) { viewError.value = e.message }
}
// Borrar lo que ya no hace falta (algo que sólo se quería entender): un flujo, o un proyecto entero.
async function deleteFlowOf(f) {
  if (!(await confirmDialog({ title: `¿Borrar el flujo «${f.name}»?`, description: 'Se borra su archivo de jarvis/flows.', confirm: 'Borrar', destructive: true }))) return
  try {
    await api(`/api/flows/${f.app}/${f.id}`, { method: 'DELETE' })
    toast('Flujo borrado', { icon: 'trash', description: f.name })
    if (view.value.kind === 'flow' && view.value.app === f.app && view.value.id === f.id) go({ kind: 'project', app: f.app })
  } catch (e) { viewError.value = e.message }
}
async function deleteProject(g) {
  const n = g.list.length
  const keeps = g.url && !g.real ? ' La app de práctica sigue en la lista, vacía.' : ''
  if (!(await confirmDialog({ title: `¿Borrar el proyecto «${appName(g.app)}»?`, description: `Se borran ${n === 1 ? 'su flujo' : `sus ${n} flujos`} y sus corridas guardadas (los videos).${keeps}`, confirm: 'Borrar', destructive: true }))) return
  try {
    await api(`/api/projects/${g.app}`, { method: 'DELETE' })
    toast('Proyecto borrado', { icon: 'trash', description: appName(g.app) })
    if (view.value.app === g.app) go(g.url && !g.real ? { kind: 'project', app: g.app } : { kind: 'live' })
  } catch (e) { viewError.value = e.message }
}
async function deleteFlow() {
  const name = flowData.value.flow.name
  if (!(await confirmDialog({ title: `¿Borrar el flujo «${name}»?`, description: 'Se borra su archivo de jarvis/flows.', confirm: 'Borrar', destructive: true }))) return
  try { await api(`/api/flows/${view.value.app}/${view.value.id}`, { method: 'DELETE' }); go({ kind: 'live' }); toast('Flujo borrado', { icon: 'trash', description: name }) } catch (e) { viewError.value = e.message }
}

// ── la barra lateral ──
const appName = (id) => apps.value.find((a) => a.id === id)?.name || id

// ── la portada: lo último que se hizo ──
// Cuando no hay sesiones, la portada mostraba «Abrir una página» y las tarjetas de los proyectos: lo mismo que la
// barra lateral, dos veces. Ahora muestra lo último que se hizo (las corridas guardadas, de la más nueva), cada una
// con su flujo si dejó uno, o para volver a abrir su página. Las dos cosas de antes quedan sólo con la barra oculta.
const RUN_KW = { LISTO: 'kw-ok', 'NO PUDE': 'kw-bad', NECESITO: 'kw-ask', CONFIRMAR: 'kw-ask' }
const recentRuns = computed(() => {
  const byRun = new Map(flows.value.map((f) => [f.run, f]))
  return [...runs.value].sort((a, b) => String(b.id).localeCompare(String(a.id))).slice(0, 8).map((r) => {
    // El flujo: el que nació de esta corrida o, si es una repetición («flujo app/id»), el repetido.
    const rep = /^flujo (\S+)\/(\S+)$/.exec(r.source || '')
    const f = byRun.get(r.id) || (rep && flows.value.find((x) => x.app === rep[1] && x.id === rep[2]))
    const project = f?.app || r.project || ''
    return { id: r.id, title: r.meta || hostOf(r.start) || r.id, kw: r.keyword || '', kwClass: RUN_KW[r.keyword] || 'kw-none', replay: !!rep, flow: f || null, project: project ? appName(project) : '', host: hostOf(r.start), start: r.start, when: ago(r.at), failed: r.failed || 0 }
  })
})
function ago(t) {
  const d = (Date.now() - new Date(t).getTime()) / 1000
  if (!(d >= 0)) return ''
  if (d < 90) return 'recién'
  if (d < 3600) return `hace ${Math.round(d / 60)} min`
  if (d < 86400) return `hace ${Math.round(d / 3600)} h`
  if (d < 2 * 86400) return 'ayer'
  return new Date(t).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })
}
// Los proyectos: cada app del registro (aunque todavía no tenga flujos) y los sitios reales que ya tienen alguno.
const flowGroups = computed(() => {
  const g = Object.fromEntries(apps.value.map((a) => [a.id, []]))
  for (const f of flows.value) (g[f.app] ||= []).push(f)
  return Object.entries(g).map(([app, list]) => ({ app, list, url: apps.value.find((a) => a.id === app)?.url, real: apps.value.find((a) => a.id === app)?.real }))
})
// La barra lateral en dos partes: los proyectos de verdad (VTEX, Shopify…: el trabajo con una herramienta, que puede
// pasar por varios sitios) y, abajo, las apps de práctica. Un sitio que todavía no es de ningún proyecto sale con su
// carpeta (el host) entre los de verdad: se pasa a uno con «Mover a otro proyecto».
const isPractice = (id) => apps.value.some((a) => a.id === id && !a.real)
const byName = (a, b) => appName(a.app).localeCompare(appName(b.app), 'es')
const sidebarSections = computed(() => [
  { key: 'real', title: '', groups: flowGroups.value.filter((g) => !isPractice(g.app)).sort(byName) },
  { key: 'practice', title: 'Práctica', groups: flowGroups.value.filter((g) => isPractice(g.app)).sort(byName) },
].filter((s) => s.groups.length))
// hostMatches: «*.myvtex.com» toma cualquier subdominio (igual que server/apps.go).
function hostMatches(pattern, host) {
  pattern = pattern.toLowerCase(); host = host.toLowerCase()
  if (pattern.startsWith('*.')) { const base = pattern.slice(2); return host === base || host.endsWith('.' + base) }
  return pattern === host
}
// projectSites: los sitios del proyecto y, aparte, por cuáles más pasan sus flujos (con cuántos flujos cada uno).
function projectSites(id) {
  const own = apps.value.find((a) => a.id === id)?.hosts || []
  const count = {}
  for (const f of flows.value) if (f.app === id) for (const h of f.sites || []) count[h] = (count[h] || 0) + 1
  const outside = Object.entries(count).filter(([h]) => !own.some((p) => hostMatches(p, h))).map(([host, n]) => ({ host, n })).sort((a, b) => b.n - a.n)
  return { own, outside }
}
// Mover un flujo a otro proyecto (el trabajo de Shopify que se grabó en YouTube, por ejemplo).
const projectChoices = computed(() => [...apps.value].sort((a, b) => (a.real === b.real ? a.name.localeCompare(b.name, 'es') : a.real ? -1 : 1)))
async function moveFlow(to) {
  if (!to || to === view.value.app) return
  viewError.value = ''
  try {
    const out = await api(`/api/flows/${view.value.app}/${view.value.id}/move`, { method: 'POST', body: JSON.stringify({ project: to }) })
    toast('Flujo movido', { icon: 'folder', description: `Ahora está en ${appName(out.app)}` })
    projectOpen.value[out.app] = true
    go({ kind: 'flow', app: out.app, id: out.id })
  } catch (e) { viewError.value = e.message }
}
// Qué carpetas están abiertas (los proyectos, abiertos por defecto; sus Corridas, cerradas).
// Cerrados por defecto, salvo el que se está mirando (con 13 proyectos y 40 flujos, todos abiertos no entraban). La
// clave cambió el 2026-12-13 para empezar limpia: la vieja tenía todos en true.
const projectOpen = ref(readPref('jarvis.projects-open', {}))
watch(projectOpen, (v) => savePref('jarvis.projects-open', v), { deep: true })
const isOpen = (key, def = true) => projectOpen.value[key] ?? def
const toggleOpen = (key, def = true) => { projectOpen.value[key] = !isOpen(key, def) }
function openProject(app) { projectOpen.value[app] = true; go({ kind: 'project', app }) }
async function playFlowOf(f, m) {
  viewError.value = ''
  try { await api(`/api/flows/${f.app}/${f.id}/replay`, { method: 'POST', body: JSON.stringify({ mode: m }) }); go({ kind: 'live' }) } catch (e) { viewError.value = e.message }
}
// ── la escalera: hasta dónde llegamos con cada tarea de cada proyecto (server/levels.go) ──
const RUNGS = [
  { id: '0', short: 'Entendida', long: 'Entendida: se sabe qué hace y en qué pantalla' },
  { id: '1', short: 'A mano', long: 'A mano con Claude: se hizo en vivo al menos una vez' },
  { id: '2', short: 'Interfaz', long: 'Interfaz automatizada: el flujo se repite solo, sin Claude' },
  { id: '3a', short: 'Tu sesión', long: 'API con tu sesión: una receta repite los pedidos desde tu Chrome' },
  { id: '3b', short: 'API', long: 'API propia: una receta llama a la API con su llave, sin navegador' },
]
const rungName = (id) => RUNGS.find((r) => r.id === id)?.long.split(':')[0] || ''
const STATE_SAYS = { ok: 'logrado', failed: 'falló la última vez', pending: 'falta que corra', missing: 'todavía no', blocked: 'no se puede' }
const levels = ref({}) // app → su escalera
async function loadLevels(app) {
  try {
    if (app) levels.value = { ...levels.value, [app]: await fetch(`/api/levels/${app}`).then((r) => r.json()) }
    else levels.value = Object.fromEntries((await fetch('/api/levels').then((r) => r.json())).map((p) => [p.app, p]))
  } catch { /* la API no contesta: queda la última */ }
}
loadLevels()
setInterval(() => loadLevels(), 30_000)
watch(() => view.value.kind === 'project' && view.value.app, (app) => { if (app) loadLevels(app) })
const openTask = ref('') // la tarea con su detalle abierto
// levelSummary: «CLI: 1 · A mano con Claude: 1», de lo más alto a lo más bajo.
function levelSummary(p) {
  if (!p?.tasks?.length) return ''
  return [...RUNGS].reverse().filter((r) => p.histogram?.[r.id]).map((r) => `${rungName(r.id)}: ${p.histogram[r.id]}`)
    .concat(p.histogram?.[''] ? [`Sin empezar: ${p.histogram['']}`] : []).join(' · ')
}
const project = computed(() => (view.value.kind === 'project' ? {
  id: view.value.app, app: apps.value.find((a) => a.id === view.value.app),
  flows: flows.value.filter((f) => f.app === view.value.app),
} : null))

const hostOf = (u) => { try { return new URL(u).host } catch { return u } }
const fmtDate = (t) => (t && !t.startsWith('0001') ? new Date(t).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '')

// ── el panel de abajo: los pasos de la sesión y su script ──
const panelTab = ref('steps')
const script = ref('')
// ── de qué habla el panel de abajo: de lo mismo que muestra el editor ──
// En un flujo, de su corrida guardada (sus pasos, su script, su consola y su red, como quedaron); en vivo, de la sesión
// que se mira, si es de la cuenta elegida; si no, de nada (y lo dice). Antes seguía siempre a la última sesión mirada:
// abrías un flujo o una cuenta sin sesiones y abajo seguía «sesión 1», de otra cosa.
const panelOf = computed(() => {
  if (view.value.kind === 'flow') {
    const id = flowVideo.value?.run?.id
    return id ? { kind: 'run', id, label: `la corrida del flujo · ${id}` } : { kind: 'none', label: 'el flujo sin corrida en esta máquina' }
  }
  if (view.value.kind === 'live' && !gridShown.value && viewedTab.value && (!accountFilter.value || accountKey(viewedTab.value) === accountFilter.value)) {
    const t = viewedTab.value
    return { kind: 'session', id: t.id, label: `sesión ${t.id}${t.group ? ' · ' + t.group : ''}` }
  }
  return { kind: 'none', label: view.value.kind === 'project' || gridShown.value ? 'abrí un flujo o una sesión' : 'ninguna sesión' }
})
const panelSteps = computed(() => (panelOf.value.kind === 'run' ? flowVideo.value?.steps || [] : panelOf.value.kind === 'session' ? liveState.value.steps || [] : []))
async function loadScript() {
  if (panelOf.value.kind === 'run') { script.value = flowVideo.value?.script || ''; return }
  if (panelOf.value.kind !== 'session') { script.value = ''; return }
  try { script.value = await fetch('/api/live/script', { headers: { 'X-Jarvis-Tab': viewTab.value } }).then((r) => r.text()) } catch { script.value = '' }
}
// Al montar: panelOf lee viewedTab, que se declara más abajo (un watch lee su fuente en el acto).
onMounted(() => watch([panelTab, () => liveState.value.steps?.length, () => panelOf.value.kind + panelOf.value.id], () => { if (panelTab.value === 'script') loadScript() }))

// ── la consola y la red de la sesión elegida (server/devlog.go) ──
// Siguen a la sesión que se mira (viewTab): elegir otra pestaña arriba, o abrir una tarjeta de la grilla, cambia lo que
// muestran. Se pide sólo lo nuevo (since) cada 1,5 s mientras una de las dos pestañas está a la vista.
const devCon = ref([])
const devNet = ref([])
const devOnlyBad = ref(false) // consola: sólo errores y avisos · red: sólo fallidos y 4xx/5xx
const devAllNet = ref(false) // red: también imágenes, estilos, fuentes…
let devLast = 0
let devFor = ''
let devTimer = 0
async function loadDev() {
  const of = panelOf.value
  const key = of.kind + ':' + (of.id || '')
  if (key !== devFor) { devFor = key; devLast = 0; devCon.value = []; devNet.value = [] }
  if (of.kind === 'none') return
  if (of.kind === 'run') { // lo guardado de la corrida: se pide una vez, no cambia
    if (devLast) return
    try {
      const d = await fetch(`/api/runs/${encodeURIComponent(of.id)}/devlog`).then((r) => (r.ok ? r.json() : {}))
      if (key !== devFor) return
      devCon.value = d.console || []
      devNet.value = d.network || []
    } catch { /* sin registro guardado */ }
    devLast = 1
    return
  }
  const tab = of.id
  try {
    const d = await fetch(`/api/live/devlog?since=${devLast}`, { headers: { 'X-Jarvis-Tab': tab } }).then((r) => r.json())
    if (key !== devFor) return
    if (d.console?.length) devCon.value = [...devCon.value, ...d.console].slice(-500)
    if (d.network?.length) devNet.value = [...devNet.value, ...d.network].slice(-500)
    devLast = d.last || devLast
  } catch { /* la API se reinicia: se reintenta */ }
}
const devShown = computed(() => shown.value.panel && (panelTab.value === 'console' || panelTab.value === 'network'))
// Al montar: `shown` (las regiones visibles) se declara más abajo.
onMounted(() => watch([devShown, () => panelOf.value.kind + panelOf.value.id], ([on]) => {
  clearInterval(devTimer)
  if (on) { loadDev(); devTimer = setInterval(loadDev, 1500) }
}, { immediate: true }))
onBeforeUnmount(() => clearInterval(devTimer))
const isBadLevel = (l) => l === 'error' || l === 'warning' || l === 'excepción'
const isBadNet = (e) => !!e.failed || e.status >= 400
// Los filtros van en el menú de la región (la guía: lo secundario, en los tres puntos), y su botón queda marcado
// mientras alguno está puesto (has-options, como en el tablero): así no se cortan las pestañas en un panel angosto.
const devMenu = computed(() => [
  { id: 'bad', label: panelTab.value === 'console' ? 'Sólo errores y avisos' : 'Sólo fallidos (y 4xx/5xx)', checked: devOnlyBad.value },
  ...(panelTab.value === 'network' ? [{ id: 'all', label: 'También imágenes, estilos y fuentes', checked: devAllNet.value }] : []),
])
const devFiltered = computed(() => devOnlyBad.value || (panelTab.value === 'network' && devAllNet.value))
function devMenuPick(id) { if (id === 'bad') devOnlyBad.value = !devOnlyBad.value; else if (id === 'all') devAllNet.value = !devAllNet.value }
const conShown = computed(() => devCon.value.filter((e) => !devOnlyBad.value || isBadLevel(e.level)))
const netShown = computed(() => devNet.value.filter((e) => (devAllNet.value || ['document', 'fetch', 'xhr'].includes(e.type)) && (!devOnlyBad.value || isBadNet(e))))
const conBad = computed(() => devCon.value.filter((e) => isBadLevel(e.level)).length)
const netBad = computed(() => devNet.value.filter(isBadNet).length)
const hhmmss = (t) => new Date(t).toLocaleTimeString('es-CO', { hour12: false })
const viewedTab = computed(() => tabs.value.find((t) => t.id === viewTab.value))

// ── las regiones (workbench) ──
const sidebarOpen = ref(readSize('jarvis.sidebar-open', 1) !== 0)
const sidebarW = ref(readSize('jarvis.sidebar-w', 320))
const auxOpen = ref(readSize('jarvis.aux-open', 1) !== 0)
const auxW = ref(readSize('jarvis.aux-w', 380))
const panelOpen = ref(readSize('jarvis.panel-open', 0) !== 0)
const panelH = ref(readSize('jarvis.panel-h', 200))
const viewportW = ref(window.innerWidth)
const viewportH = ref(window.innerHeight)
const onWindowResize = () => { viewportW.value = window.innerWidth; viewportH.value = window.innerHeight }
const shown = computed(() => {
  const min = cssSize('--sidebar-min', 240)
  const [aux, sidebar] = fitRegions(viewportW.value - cssSize('--editor-min', 360), [
    { size: auxOpen.value && (agentShown.value || flowOpen.value) ? auxW.value : 0, min },
    { size: sidebarOpen.value ? sidebarW.value : 0, min },
  ])
  const [panel] = fitRegions(viewportH.value - 200, [{ size: panelOpen.value ? panelH.value : 0, min: cssSize('--panel-min', 124) }])
  return { sidebar, aux, panel }
})
const layoutVars = computed(() => ({ '--sidebar-w': `${shown.value.sidebar}px`, '--auxiliarybar-w': `${shown.value.aux}px`, '--panel-h': `${shown.value.panel}px` }))
const sidebarResize = {
  label: 'Ancho de la barra lateral', sign: 1, defaultValue: 320,
  min: () => cssSize('--sidebar-min', 240), max: () => viewportW.value - shown.value.aux - cssSize('--editor-min', 360),
  get: () => shown.value.sidebar,
  set: (v) => { if (!v) sidebarOpen.value = false; else { sidebarOpen.value = true; sidebarW.value = v } },
  reopen: () => sidebarW.value,
  commit: (v) => { saveSize('jarvis.sidebar-open', v ? 1 : 0); if (v) saveSize('jarvis.sidebar-w', sidebarW.value) },
}
const auxResize = {
  label: 'Ancho del panel de Claude', sign: -1, defaultValue: 380,
  min: () => cssSize('--sidebar-min', 240), max: () => viewportW.value - shown.value.sidebar - cssSize('--editor-min', 360),
  get: () => shown.value.aux,
  set: (v) => { if (!v) auxOpen.value = false; else { auxOpen.value = true; auxW.value = v } },
  reopen: () => auxW.value,
  commit: (v) => { saveSize('jarvis.aux-open', v ? 1 : 0); if (v) saveSize('jarvis.aux-w', auxW.value) },
}
const panelResize = {
  label: 'Alto del panel de pasos', axis: 'y', sign: -1, defaultValue: 200,
  min: () => cssSize('--panel-min', 124), max: () => viewportH.value - 200,
  get: () => shown.value.panel,
  set: (v) => { if (!v) panelOpen.value = false; else { panelOpen.value = true; panelH.value = v } },
  reopen: () => panelH.value,
  commit: (v) => { saveSize('jarvis.panel-open', v ? 1 : 0); if (v) saveSize('jarvis.panel-h', panelH.value) },
}
// Se nombra la región, no se pasa su ref: desde la plantilla Vue desenvuelve el ref y llegaba el valor (false), así que
// los tres botones del pie no abrían ni cerraban nada (pasaba desde el 2026-11-07; visto el 2026-11-20).
const regionRefs = { sidebar: sidebarOpen, panel: panelOpen, aux: auxOpen }
const toggle = (key, name) => { const r = regionRefs[name]; r.value = !r.value; saveSize(key, r.value ? 1 : 0) }

// ── la paleta de comandos (⌘K, tools/ui): lo que se hace en Jarvis sin mouse, y cada flujo para abrirlo ──
const urlField = ref(null)
registerCommands([
  { id: 'open-page', label: 'Abrir una página', group: 'Navegador', icon: 'external', keywords: ['url', 'sitio'], run: () => { sidebarOpen.value = true; setTimeout(() => urlField.value?.focus(), 0) } },
  { id: 'new-tab', label: 'Abrir una pestaña nueva', group: 'Navegador', icon: 'plus', run: () => newTab() },
  { id: 'grid', label: 'Ver todas las sesiones a la vez', group: 'Navegador', icon: 'apps', keywords: ['todas', 'grilla', 'paralelo'], run: () => showAll() },
  { id: 'follow', label: 'Seguir a Claude (o dejar de seguirlo)', group: 'Navegador', icon: 'eye', run: () => { followClaude.value = !followClaude.value } },
  { id: 'replay', label: 'Reproducir este flujo', group: 'Flujo', icon: 'play', when: () => flowOpen.value, run: () => playFlow('fill') },
  { id: 'sidebar', label: 'Mostrar u ocultar los proyectos', group: 'Disposición', icon: 'sidebar', run: () => toggle('jarvis.sidebar-open', 'sidebar') },
  { id: 'panel', label: 'Mostrar u ocultar los pasos, la consola y la red', group: 'Disposición', icon: 'console', run: () => toggle('jarvis.panel-open', 'panel') },
  { id: 'aux', label: 'Mostrar u ocultar el panel de Claude', group: 'Disposición', icon: 'detail', run: () => toggle('jarvis.aux-open', 'aux') },
])
// Cada flujo y cada proyecto, para ir directo («crear producto» y Enter); se rearman cuando cambia la lista.
let unregisterFlows = () => {}
watch([flows, apps], () => {
  unregisterFlows()
  unregisterFlows = registerCommands([
    ...flows.value.map((f) => ({ id: `flow:${f.app}/${f.id}`, label: f.name, group: 'Flujos', icon: 'play', hint: appName(f.app), keywords: [f.app], run: () => go({ kind: 'flow', app: f.app, id: f.id }) })),
    ...flowGroups.value.map((g) => ({ id: `project:${g.app}`, label: appName(g.app), group: 'Proyectos', icon: 'folder', hint: `${g.list.length} flujos`, run: () => openProject(g.app) })),
  ])
}, { immediate: true })

const themeToggle = ref(null)
let themeBinding = null
onMounted(() => {
  connect()
  window.addEventListener('hashchange', onHashChange)
  window.addEventListener('resize', onWindowResize)
  if (themeToggle.value) themeBinding = bindThemeToggle(themeToggle.value)
  bindCommandPalette()
})
onBeforeUnmount(() => {
  clearTimeout(reconnectTimer); events?.close(); frames?.close(); resizeObs?.disconnect(); themeBinding?.()
  window.removeEventListener('hashchange', onHashChange)
  window.removeEventListener('resize', onWindowResize)
})
// En vivo el pie muestra la URL en su campo: el rótulo va sin ella.
const liveStatusLabel = computed(() => {
  if (!connected.value) return 'sin conexión con la API'
  if (askState.value.running) return askState.value.waiting ? 'Claude espera tu respuesta' : 'Claude trabajando'
  if (replayActive.value) return `reproduciendo · paso ${replay.value.index + 1} de ${replay.value.total}`
  return 'en vivo'
})
const status = computed(() => {
  if (!connected.value) return 'sin conexión con la API'
  if (askState.value.running) return askState.value.waiting ? 'Claude espera tu respuesta' : 'Claude trabajando…'
  if (replayActive.value) return `reproduciendo · paso ${replay.value.index + 1} de ${replay.value.total}`
  if (isLive.value) return `en vivo · ${liveState.value.url}`
  return 'listo'
})
</script>

<template>
  <div class="workbench" :style="layoutVars">
    <aside v-if="shown.sidebar" class="sidebar" aria-label="Proyectos y flujos">
      <div class="rsz rsz-edge-right" v-resize="sidebarResize"></div>

      <!-- abrir cualquier página en vivo (por ejemplo, para loguearse a mano con Google) -->
      <form class="open-url" @submit.prevent="openURL(urlInput)">
        <input ref="urlField" v-model="urlInput" class="input input-sm" type="text" inputmode="url" placeholder="Abrir una página: https://…" aria-label="Abrir una página" spellcheck="false" />
        <button type="submit" class="region-action" title="Abrirla en vivo" aria-label="Abrirla en vivo" :disabled="!urlInput.trim() || opening"><span class="ui-icon" data-icon="play" aria-hidden="true"></span></button>
      </form>
      <div class="region-head"><span>Proyectos</span><span class="count">{{ flowGroups.length }}</span></div>
      <div class="region-body tree" role="tree" aria-label="Proyectos">
        <template v-if="!flowGroups.length">
          <p v-if="offline && !connected" class="none" role="status">Sin conexión con la API de Jarvis. Levantala con <code>make jarvis</code>: se reconecta sola.</p>
          <p v-else-if="!loaded" class="none" role="status">Conectando con la API…</p>
          <p v-else class="none">No hay proyectos: las apps de jarvis/apps aparecen acá.</p>
        </template>
        <template v-for="sec in sidebarSections" :key="sec.key">
        <div v-if="sec.title" class="tree-section">{{ sec.title }}</div>
        <template v-for="g in sec.groups" :key="g.app">
          <!-- la carpeta del proyecto: abrirla muestra su portada en el editor -->
          <div class="tree-row folder" role="treeitem" :aria-expanded="isOpen(g.app, view.app === g.app)" :class="{ on: view.kind === 'project' && view.app === g.app }" @click="openProject(g.app)">
            <button type="button" class="twisty" :aria-label="isOpen(g.app, view.app === g.app) ? 'Cerrar' : 'Abrir'" @click.stop="toggleOpen(g.app, view.app === g.app)"><span class="ui-icon" data-icon="chevron" :style="{ transform: isOpen(g.app, view.app === g.app) ? 'rotate(90deg)' : '' }" aria-hidden="true"></span></button>
            <span class="node-name">{{ appName(g.app) }}</span>
            <span v-if="levels[g.app]?.best" class="node-level" :title="`Nivel más alto: ${levels[g.app].best} · ${rungName(levels[g.app].best)} (${levelSummary(levels[g.app])})`">N{{ levels[g.app].best }}</span>
            <span class="node-flag">{{ g.list.length }}</span>
            <span class="node-actions">
              <button v-if="g.url" type="button" class="region-action" title="Abrirlo en vivo" aria-label="Abrirlo en vivo" @click.stop="openApp({ url: g.url })"><span class="ui-icon" data-icon="play" aria-hidden="true"></span></button>
              <button v-if="g.list.length || !g.url || g.real" type="button" class="region-action" title="Borrar el proyecto: sus flujos y sus corridas" aria-label="Borrar el proyecto" @click.stop="deleteProject(g)"><span class="ui-icon" data-icon="trash" aria-hidden="true"></span></button>
            </span>
          </div>
          <template v-if="isOpen(g.app, view.app === g.app)">
            <!-- sus flujos -->
            <div v-for="f in g.list" :key="f.id" class="tree-row leaf" role="treeitem" :class="{ on: view.kind === 'flow' && view.app === f.app && view.id === f.id }" :title="f.meta" @click="go({ kind: 'flow', app: f.app, id: f.id })">
              <span class="leaf-mark" :class="{ ok: fmtDate(f.verified) && !f.repairs, fix: f.repairs }" aria-hidden="true"></span>
              <span class="node-name">{{ f.name }}</span>
              <span v-if="f.repairs" class="node-fix" :title="`${f.repairs} arreglo(s) propuesto(s): un elemento había cambiado`">{{ f.repairs }} arreglo{{ f.repairs > 1 ? 's' : '' }}</span>
              <span class="node-flag">{{ f.steps }}</span>
              <span class="node-actions">
                <button type="button" class="region-action" title="Reproducir: los campos se llenan solos, los botones los tocás vos" aria-label="Reproducir" @click.stop="playFlowOf(f, 'fill')"><span class="ui-icon" data-icon="play" aria-hidden="true"></span></button>
                <button type="button" class="region-action" title="Borrar el flujo" aria-label="Borrar el flujo" @click.stop="deleteFlowOf(f)"><span class="ui-icon" data-icon="trash" aria-hidden="true"></span></button>
              </span>
            </div>
            <p v-if="!g.list.length" class="none tree-none">Sin flujos todavía.</p>
          </template>
        </template>
        </template>
      </div>
    </aside>

    <main class="editor">
      <!-- la portada de un proyecto: sus flujos para reproducir y abrirlo en vivo -->
      <template v-if="view.kind === 'project' && project">
        <div class="region-head">
          <span class="ellipsis">Proyecto</span>
          <div class="region-actions">
            <button v-if="project.app" type="button" class="region-action" title="Abrirlo en vivo" aria-label="Abrirlo en vivo" @click="openApp(project.app)"><span class="ui-icon" data-icon="play" aria-hidden="true"></span></button>
            <button v-if="project.flows.length || !project.app || project.app.real" type="button" class="region-action" title="Borrar el proyecto: sus flujos y sus corridas" aria-label="Borrar el proyecto" @click="deleteProject({ app: project.id, list: project.flows, url: project.app?.url, real: project.app?.real })"><span class="ui-icon" data-icon="trash" aria-hidden="true"></span></button>
            <button type="button" class="region-action" title="Volver al navegador en vivo" aria-label="Cerrar" @click="go({ kind: 'live' })"><span class="ui-icon" data-icon="close" aria-hidden="true"></span></button>
          </div>
        </div>
        <div class="region-body run-body">
          <p v-if="viewError" class="err pad">{{ viewError }}</p>
          <article class="flow">
            <header class="flow-head">
              <h1>{{ appName(project.id) }}</h1>
              <p v-if="project.app" class="muted">{{ project.app.description }}</p>
              <div v-if="projectSites(project.id).own.length || projectSites(project.id).outside.length" class="project-sites">
                <span v-for="h in projectSites(project.id).own" :key="h" class="site-chip" title="Un sitio del proyecto: lo que arranca ahí se guarda acá">{{ h }}</span>
                <template v-if="projectSites(project.id).outside.length">
                  <span class="muted small">también pasa por</span>
                  <span v-for="o in projectSites(project.id).outside" :key="o.host" class="site-chip other" :title="`${o.n} flujo(s) de ${appName(project.id)} pasan por acá`">{{ o.host }}<span class="site-n">{{ o.n }}</span></span>
                </template>
              </div>
            </header>
            <section v-if="levels[project.id]?.tasks?.length" class="ladder">
              <h2>Hasta dónde llegamos</h2>
              <p class="muted small">{{ levelSummary(levels[project.id]) }}<template v-if="!levels[project.id].catalog"> · sin catálogo de tareas: cada flujo cuenta como una (jarvis/levels/{{ project.id }}.json las declara)</template></p>
              <p v-if="levels[project.id].ceiling" class="ladder-ceiling small"><span class="ui-icon" data-icon="alert" aria-hidden="true"></span>Techo: {{ levels[project.id].ceiling.level }} · {{ rungName(levels[project.id].ceiling.level) }}. {{ levels[project.id].ceiling.why }}</p>
              <table class="ladder-table">
                <thead>
                  <tr>
                    <th scope="col">Tarea</th>
                    <th v-for="r in RUNGS" :key="r.id" scope="col" class="rung-col" :title="r.long"><span class="rung-num">{{ r.id }}</span><span class="rung-short">{{ r.short }}</span></th>
                    <th scope="col">Nivel</th>
                  </tr>
                </thead>
                <tbody>
                  <template v-for="t in levels[project.id].tasks" :key="t.id">
                    <tr class="ladder-row" :class="{ open: openTask === t.id }" @click="openTask = openTask === t.id ? '' : t.id">
                      <th scope="row" class="ladder-task">
                        <span class="ui-icon twisty-icon" data-icon="chevron" :style="{ transform: openTask === t.id ? 'rotate(90deg)' : '' }" aria-hidden="true"></span>
                        <span class="ellipsis">{{ t.name }}</span>
                      </th>
                      <td v-for="r in t.rungs" :key="r.id" class="rung-col">
                        <span class="rung-dot" :class="r.state" :title="`${rungName(r.id)} · ${STATE_SAYS[r.state]}${r.says ? ': ' + r.says : ''}${r.at ? ' (' + r.at + ')' : ''}`" :aria-label="`${rungName(r.id)}: ${STATE_SAYS[r.state]}`"></span>
                      </td>
                      <td class="ladder-level">
                        <span v-if="t.level" class="level-chip">{{ t.level }} · {{ rungName(t.level) }}</span>
                        <span v-else class="muted small">sin empezar</span>
                        <span v-if="t.broken" class="level-broken" :title="`${t.broken} escalón(es) fallaron la última vez`">⚠ {{ t.broken }}</span>
                      </td>
                    </tr>
                    <tr v-if="openTask === t.id" class="ladder-detail">
                      <td :colspan="RUNGS.length + 2">
                        <ol class="rung-list">
                          <li v-for="r in t.rungs" :key="r.id" :class="r.state">
                            <span class="rung-dot" :class="r.state" aria-hidden="true"></span>
                            <span class="rung-name">{{ r.id }} · {{ rungName(r.id) }}</span>
                            <span class="muted">{{ STATE_SAYS[r.state] }}<template v-if="r.says">: {{ r.says }}</template><template v-if="r.at"> · {{ r.at }}</template></span>
                            <code v-if="r.cmd" class="rung-cmd">{{ r.cmd }}</code>
                          </li>
                        </ol>
                      </td>
                    </tr>
                  </template>
                </tbody>
              </table>
            </section>
            <section>
              <h2>Flujos</h2>
              <p v-if="!project.flows.length" class="muted">Todavía no tiene. Pedíselo a Claude en la conversación: lo que aprenda en {{ appName(project.id) }} queda acá.</p>
              <div class="project-flows">
                <div v-for="f in project.flows" :key="f.id" class="pflow">
                  <button type="button" class="pflow-shot" :title="`Abrir «${f.name}»`" @click="go({ kind: 'flow', app: f.app, id: f.id })">
                    <img v-if="f.photo" :src="f.photo" alt="" loading="lazy" />
                    <span class="pflow-play" aria-hidden="true"><span class="ui-icon" data-icon="play"></span></span>
                  </button>
                  <div class="pflow-body">
                    <button type="button" class="pflow-name" @click="go({ kind: 'flow', app: f.app, id: f.id })">{{ f.name }}</button>
                    <span class="muted small">{{ f.steps }} pasos<template v-if="f.params"> · {{ f.params }} datos</template> · {{ fmtDate(f.verified) ? `verificado ${fmtDate(f.verified)}` : `creado ${fmtDate(f.created)}` }}</span>
                    <div class="flow-actions">
                      <button type="button" class="btn btn-outline btn-sm" title="Llena los campos solo; los botones los tocás vos" @click="playFlowOf(f, 'fill')">Reproducir</button>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          </article>
        </div>
      </template>

      <!-- un flujo: en el editor, sólo su video (su información y sus pasos van en el sidebar derecho) -->
      <template v-else-if="view.kind === 'flow'">
        <div class="region-head">
          <span class="ellipsis">{{ flowData?.flow.name || 'Flujo' }} · {{ appName(view.app) }}</span>
          <div class="region-actions">
            <button type="button" class="region-action" title="Volver al navegador en vivo" aria-label="Cerrar" @click="go({ kind: 'live' })"><span class="ui-icon" data-icon="close" aria-hidden="true"></span></button>
          </div>
        </div>
        <div class="region-body run-body">
          <p v-if="viewError" class="err pad">{{ viewError }}</p>
          <RunViewer v-if="flowVideo" :run="flowVideo" :replayable="false" :bare="true" />
          <div v-else-if="flowData" class="home">
            <h1>Sin video todavía</h1>
            <p class="muted">Este flujo no tiene su corrida en esta máquina. Reproducilo una vez (a la derecha) y queda el video.</p>
          </div>
        </div>
      </template>

      <!-- en vivo -->
      <template v-else>
        <nav class="tabs live-tabs" aria-label="Pestañas">
          <template v-if="accountList.length">
            <div v-for="a in accountList" :key="a.key" class="tab account-tab" :class="{ on: accountOn(a.key), closed: !a.connected }"
              :title="a.attention ? `Te necesita: ${a.attention}` : `${a.email || a.name}: ${a.count === 1 ? '1 sesión' : a.count + ' sesiones'}${a.connected ? '' : ' (perfil cerrado: se abre solo al abrir una página)'}`">
              <button type="button" class="tab-label" @click="pickAccount(a.key)">
                <span class="account-avatar" aria-hidden="true">{{ accountInitial(a) }}</span>
                <span>{{ a.name }}</span>
                <span v-if="a.attention" class="tab-attention" :aria-label="`Te necesita: ${a.attention}`"></span>
                <span v-else-if="a.busy" class="tab-busy" aria-label="Claude trabajando"></span>
                <span v-if="a.count" class="account-count">{{ a.count }}</span>
              </button>
            </div>
          </template>
          <template v-else>
            <div v-for="t in tabs" :key="t.id" class="tab" :class="{ on: t.id === viewTab }" :title="t.attention ? `Te necesita: ${t.attention}` : t.busy ? `Claude: ${t.meta}` : t.url">
              <button type="button" class="tab-label" @click="pickTab(t.id)">
                <span v-if="t.attention" class="tab-attention" :aria-label="`Te necesita: ${t.attention}`"></span>
                <span v-else-if="t.busy" class="tab-busy" aria-label="Claude trabajando"></span>
                <span>{{ tabLabel(t) }}</span>
              </button>
              <button type="button" class="tab-close" :aria-label="`Cerrar la pestaña ${tabLabel(t)}`" @click="closeTab(t.id)"><span class="ui-icon" data-icon="close" aria-hidden="true"></span></button>
            </div>
          </template>
          <button type="button" class="region-action new-tab" title="Sesión nueva en esta cuenta" aria-label="Sesión nueva" @click="newTab"><span class="ui-icon" data-icon="plus" aria-hidden="true"></span></button>
          <span class="grow"></span>
          <button type="button" class="region-action grid-toggle" :class="{ on: liveMode === 'grid' && !accountFilter }" :aria-pressed="liveMode === 'grid' && !accountFilter"
            :title="liveMode === 'grid' && !accountFilter ? 'Ver una sesión en grande' : 'Todas: las sesiones de todas las cuentas a la vez'"
            :aria-label="liveMode === 'grid' && !accountFilter ? 'Ver una sesión' : 'Ver todas las sesiones'" @click="showAll">
            <span class="ui-icon" data-icon="apps" aria-hidden="true"></span>
          </button>
        </nav>
        <div ref="editorBody" class="region-body live-body">
          <p v-if="liveError" class="err pad">{{ liveError }}</p>
          <p v-if="viewError" class="err pad">{{ viewError }}</p>
          <div v-if="gridShown && gridSections.some((x) => x.tabs.length)" class="live-grid" aria-label="Todas las sesiones en vivo">
            <template v-for="sec in gridSections" :key="sec.id">
              <div v-if="sec.account && sec.tabs.length && !accountFilter" class="grid-account">
                <span class="account-avatar" aria-hidden="true">{{ accountInitial(sec.account) }}</span>
                <span class="grid-account-name">{{ sec.account.name }}</span>
                <span v-if="sec.account.email" class="muted small">{{ sec.account.email }}</span>
                <span class="muted small">· {{ sec.tabs.length }} {{ sec.tabs.length === 1 ? 'sesión' : 'sesiones' }}</span>
              </div>
              <button v-for="t in sec.tabs" :key="t.id" type="button" class="grid-card" :class="{ acted: t.id === lastActed, busy: t.busy, attention: !!t.attention }"
                :title="`Abrir en grande: ${t.meta || tabLabel(t)}`" @click="openFromGrid(t.id)">
                <span class="grid-head">
                  <span class="grid-swatch" :style="{ '--group-color': GROUP_COLORS[t.color] || 'var(--fg-3)' }" aria-hidden="true"></span>
                  <span class="grid-group">{{ t.group || 'Jarvis' }}</span>
                  <span class="grid-id">sesión {{ t.id }}</span>
                  <span v-if="t.busy" class="tab-busy" aria-label="Claude trabajando"></span>
                </span>
                <span v-if="t.attention" class="grid-attention" role="status"><span class="ui-icon" data-icon="alert" aria-hidden="true"></span>Te necesita: {{ t.attention }}</span>
                <span v-if="t.viewing" class="grid-viewing">la estás mirando en Chrome</span>
                <span class="grid-shot">
                  <img v-if="thumbs[t.id]" :src="thumbs[t.id]" :alt="`La página de la sesión ${t.id}`" />
                  <span v-else class="muted small">esperando el primer cuadro…</span>
                </span>
                <span class="grid-goal">{{ t.meta || tabLabel(t) }}<span v-if="t.meta && t.keep" class="grid-keep muted" :title="KEEP_SAYS[t.keep]"> · {{ KEEP_LABEL[t.keep] }}</span></span>
                <span class="grid-step muted small">{{ lastStep(t.id) || t.url }}</span>
              </button>
            </template>
          </div>
          <div v-else-if="isLive && !gridShown" class="live-wrap" :class="{ guiding: guide || replayShown || liveState.popup }">
            <div v-if="liveState.popup" class="guide-bar popup-bar">
              <span class="bar-what">Ventana emergente: {{ hostOf(liveState.popup) }}</span>
              <span class="muted small">La manejás acá como cualquier página; cuando termina (un login), se cierra sola y vuelve la página.</span>
            </div>
            <!-- La reproducción: el paso, cómo salió el anterior y qué hacer con éste. -->
            <div v-if="replayShown" class="guide-bar">
              <div class="bar-text">
                <span class="bar-count">{{ replayActive ? `Reproduciendo · paso ${replay.index + 1} de ${replay.total}` : replay.status === 'done' ? 'Terminado' : 'Frenado' }}</span>
                <span v-if="replayActive && guide" class="bar-what">👉 {{ guide.instruction }}</span>
                <span v-else-if="replayActive" class="muted">{{ replay.status === 'person' ? 'Hacelo en la página…' : 'llenando…' }}</span>
                <span v-else class="muted">{{ replay.did }} los hizo la herramienta · {{ replay.byHand }} vos · {{ replay.skipped }} saltados</span>
                <span v-if="replay.note && replayActive" class="bar-note">{{ replay.note }}</span>
              </div>
              <template v-if="replayActive && replay.status === 'waiting'">
                <button v-if="replay.choices?.includes('do')" type="button" class="btn btn-sm" :class="{ 'btn-destructive': replay.danger }" @click="replayAnswer('do')">{{ replay.danger ? 'Sí, hacelo (irreversible)' : 'Hacelo vos' }}</button>
                <button type="button" class="btn btn-outline btn-sm" @click="replayAnswer('self')">Lo hago yo</button>
                <button type="button" class="btn btn-ghost btn-sm" @click="replayAnswer('skip')">Saltar</button>
              </template>
              <template v-else-if="replayActive && replay.status === 'person'">
                <button type="button" class="btn btn-sm" @click="replayAnswer('done')">Hecho</button>
                <button type="button" class="btn btn-ghost btn-sm" @click="replayAnswer('skip')">Saltar</button>
              </template>
              <button v-if="replayActive" type="button" class="btn btn-ghost btn-sm" @click="replayAnswer('stop')">Terminar</button>
              <template v-else>
                <button v-if="replay.flow" type="button" class="btn btn-outline btn-sm" @click="go({ kind: 'flow', app: replay.flow.split('/')[0], id: replay.flow.split('/')[1] })">Ver el flujo</button>
                <button type="button" class="region-action" title="Cerrar" aria-label="Cerrar" @click="replayHidden = replay.report"><span class="ui-icon" data-icon="close" aria-hidden="true"></span></button>
              </template>
            </div>
            <!-- El paso que marca Claude en modo enseñame: va AFUERA de la página, para no tapar lo que hay que tocar. -->
            <div v-else-if="guide" class="guide-bar">
              <span class="bar-what">👉 {{ guide.instruction }}</span>
              <template v-if="!guideStuck">
                <button type="button" class="btn btn-sm" @click="answerGuide(true)">Hecho</button>
                <button type="button" class="btn btn-ghost btn-sm" @click="guideStuck = true">No lo encuentro</button>
              </template>
              <form v-else class="bar-form" @submit.prevent="answerGuide(false)">
                <input v-model="guideNote" class="input input-sm" placeholder="Qué ves (opcional)" aria-label="Qué ves" />
                <button type="submit" class="btn btn-sm">Avisar</button>
              </form>
            </div>
            <div class="live-stage" :class="{ phone: isMobile }" :style="liveFit">
              <canvas ref="liveCanvas" class="live-canvas" tabindex="0" aria-label="La página en vivo: hacé clic y escribí como en un navegador"
                @click="onCanvasClick" @wheel.prevent="onCanvasWheel" @keydown="onCanvasKey" @paste="onCanvasPaste"></canvas>
              <div v-if="guideStyle" :key="guide.id" class="guide-box" :style="guideStyle"></div>
            </div>
          </div>
          <div v-else class="home">
            <!-- La portada es también el vacío de «Todas» y de una cuenta sin sesiones: el mismo «Lo último» debajo. -->
            <template v-if="gridShown && accountFilter">
              <h1>Ninguna sesión en {{ accountInfo[accountFilter]?.name }}</h1>
              <p class="muted">Abrí una página a la izquierda o tocá + y se abre en esta cuenta{{ accountInfo[accountFilter]?.connected ? '' : ' (el perfil está cerrado: Jarvis lo abre solo, sin ventana)' }}.</p>
            </template>
            <h1 v-else>Jarvis</h1>
            <p v-if="!(gridShown && accountFilter)" class="muted">Pedile a Claude en la conversación qué querés hacer o aprender en una app: lo hace en tu Chrome y lo ves trabajar acá. Lo que aprende queda como flujo en su proyecto, a la izquierda.</p>
            <template v-if="!shown.sidebar">
              <form class="open-url big" @submit.prevent="openURL(urlInput)">
                <input v-model="urlInput" class="input" type="text" inputmode="url" placeholder="https://… (si pide login, entrás vos acá; el perfil lo recuerda)" aria-label="Abrir una página" spellcheck="false" />
                <button type="submit" class="btn" :disabled="!urlInput.trim() || opening">Abrir en vivo</button>
              </form>
            </template>
            <template v-if="recentRuns.length">
              <h2>Lo último</h2>
              <ul class="recent">
                <li v-for="r in recentRuns" :key="r.id" class="recent-row">
                  <span class="kw badge badge-xs" :class="r.kwClass">{{ r.kw || (r.replay ? 'REPETICIÓN' : 'CORRIDA') }}</span>
                  <span class="recent-what">
                    <span class="ellipsis" :title="r.title">{{ r.title }}</span>
                    <span class="muted small ellipsis">{{ [r.project, r.host].filter(Boolean).join(' · ') }}{{ r.failed ? ` · ${r.failed} paso${r.failed === 1 ? '' : 's'} con error` : '' }}</span>
                  </span>
                  <span class="muted small recent-when">{{ r.when }}</span>
                  <button v-if="r.flow" type="button" class="btn btn-outline btn-xs" :title="`Abrir el flujo «${r.flow.name}»`" @click="go({ kind: 'flow', app: r.flow.app, id: r.flow.id })">Ver el flujo</button>
                  <button v-else-if="r.start" type="button" class="btn btn-ghost btn-xs" :title="`Abrir ${r.start} en una sesión`" :disabled="opening" @click="openURL(r.start)">Abrir la página</button>
                </li>
              </ul>
            </template>
            <p v-else class="muted">Todavía no hay nada hecho en esta máquina.</p>
            <template v-if="!shown.sidebar">
              <h2>Proyectos</h2>
              <div class="apps">
                <button v-for="a in apps" :key="a.id" type="button" class="card app-card" @click="openApp(a)">
                  <strong>{{ a.name }}</strong>
                  <span class="muted small">{{ a.description }}</span>
                  <span class="muted small">{{ flows.filter((f) => f.app === a.id).length === 1 ? '1 flujo' : flows.filter((f) => f.app === a.id).length + ' flujos' }} · abrir en vivo</span>
                </button>
              </div>
            </template>
          </div>
        </div>
      </template>
    </main>

    <aside v-if="shown.aux" class="auxiliarybar" :aria-label="auxShows === 'flow' ? 'El flujo' : 'Claude trabajando'">
      <div class="rsz rsz-edge-left" v-resize="auxResize"></div>
      <nav v-if="flowOpen && agentShown" class="tabs">
        <button type="button" class="tab" :class="{ on: auxShows === 'flow' }" @click="auxTab = 'flow'">Flujo</button>
        <button type="button" class="tab" :class="{ on: auxShows === 'agent' }" @click="auxTab = 'agent'">Claude</button>
      </nav>
      <template v-if="auxShows === 'flow'">
        <div class="region-head">
          <span>Flujo</span>
          <div class="region-actions">
            <button type="button" class="region-action" title="Eliminar el flujo" aria-label="Eliminar el flujo" @click="deleteFlow"><span class="ui-icon" data-icon="trash" aria-hidden="true"></span></button>
          </div>
        </div>
        <div class="region-body">
      <article class="flow side">
        <header class="flow-head">
          <h1 class="editable" contenteditable="plaintext-only" spellcheck="false" title="Clic para cambiarle el nombre" @keydown.enter.prevent="$event.target.blur()" @blur="renameFlow($event.target.innerText)">{{ flowData.flow.name }}</h1>
          <p class="muted">{{ flowSteps.length }} pasos<template v-if="flowData.flow.device === 'mobile'"> · móvil</template> · creado {{ fmtDate(flowData.flow.created) }}
            <template v-if="fmtDate(flowData.flow.verified)"> · verificado {{ fmtDate(flowData.flow.verified) }}</template></p>
          <p class="muted small"><code>jarvis/flows/{{ flowData.app }}/{{ flowData.id }}.json</code></p>
          <label class="flow-project small">
            <span class="muted">Proyecto</span>
            <select class="input input-sm" :value="flowData.app" aria-label="Mover a otro proyecto" title="Mover a otro proyecto: el flujo es del trabajo, no del sitio donde se grabó" @change="moveFlow($event.target.value)">
              <option v-if="!projectChoices.some((a) => a.id === flowData.app)" :value="flowData.app">{{ flowData.app }} (sin proyecto)</option>
              <option v-for="a in projectChoices" :key="a.id" :value="a.id">{{ a.name }}{{ a.real ? '' : ' · práctica' }}</option>
            </select>
          </label>
          <div class="flow-actions">
            <button type="button" class="btn" title="Llena los campos solo con estos datos; en cada botón para y lo tocás vos" @click="playFlow('fill')">Reproducir</button>
          </div>
        </header>

        <div v-if="flowRepairs.length" class="alert alert-warn" role="status">
          <span class="alert-icon ui-icon" data-icon="alert" aria-hidden="true"></span>
          <div class="alert-title">{{ flowRepairs.length === 1 ? 'Un arreglo propuesto' : `${flowRepairs.length} arreglos propuestos` }}</div>
          <div class="alert-desc">
            <p>Al repetir el flujo, un elemento ya no estaba y Jarvis siguió con uno parecido. El flujo no cambió: aplicalo si es el correcto.</p>
            <ul class="repair-list">
              <li v-for="r in flowRepairs" :key="r.step">Paso {{ r.step + 1 }}: «{{ r.old }}» por <strong>«{{ r.new }}»</strong> · parecido {{ Math.round(r.score * 100) }} %<template v-if="r.run"> · <a :href="`#/corrida/${r.run}`">ver la repetición</a></template></li>
            </ul>
            <div class="flow-actions">
              <button type="button" class="btn btn-outline btn-sm" title="Los pasos usan los elementos nuevos desde la próxima repetición" @click="resolveRepairs('apply')">Aplicar</button>
              <button type="button" class="btn btn-ghost btn-sm" title="El flujo queda como estaba" @click="resolveRepairs('discard')">Descartar</button>
            </div>
          </div>
        </div>

        <section v-if="flowParams.length" class="flow-data">
          <h2>Datos del flujo</h2>
          <p class="muted small">Al reproducir se escriben solos y los botones los tocás vos. Cambialos acá; marcá «lo escribo yo» para que pare y lo escribas vos.</p>
          <div v-for="p in flowParams" :key="p.i" class="data-row">
            <label :for="`dato-${p.i}`">{{ p.param }}</label>
            <input :id="`dato-${p.i}`" class="input input-sm" :value="p.value" :disabled="p.pause" @change="saveFlowStep(p.i, { value: $event.target.value })" />
            <label class="check"><input type="checkbox" :checked="p.pause" @change="saveFlowStep(p.i, { pause: $event.target.checked })" /> lo escribo yo</label>
          </div>
        </section>

        <section>
          <h2>Pasos</h2>
          <ol class="flow-steps">
            <li v-for="(s, i) in flowSteps" :key="i" :class="{ stop: s.pause }">
              <span class="flow-n">{{ i + 1 }}</span>
              <div class="flow-step-body">
                <div class="flow-what editable" contenteditable="plaintext-only" spellcheck="false" title="Clic para cambiar el texto del paso" @keydown.enter.prevent="$event.target.blur()" @blur="editStepText(i, $event.target)">{{ s.instruction || s.action }}</div>
                <div v-if="s.why" class="muted small">{{ s.why }}</div>
                <div v-if="repairOf(i)" class="step-fix small">arreglo propuesto: «{{ repairOf(i).new }}»</div>
              </div>
              <label v-if="!s.param && !s.secret && ['click', 'dblclick', 'check', 'uncheck', 'select', 'press'].includes(s.action)" class="check small" title="Que pare acá y lo haga la persona">
                <input type="checkbox" :checked="s.pause" @change="saveFlowStep(i, { pause: $event.target.checked })" /> lo hago yo
              </label>
              <span v-else-if="s.secret" class="muted small">lo escribe la persona</span>
              <button type="button" class="region-action step-del" title="Sacar este paso del flujo" :aria-label="`Sacar el paso ${i + 1}`" @click="removeStep(i)"><span class="ui-icon" data-icon="trash" aria-hidden="true"></span></button>
            </li>
          </ol>
        </section>
          </article>
        </div>
      </template>
      <template v-else>
      <div class="region-head">
        <span>Claude</span>
        <span v-if="askState.running" class="badge badge-xs" :class="askState.waiting ? 'kw-ask' : 'kw-none'">{{ askState.waiting ? 'espera tu respuesta' : askState.external ? 'desde la conversación' : 'trabajando…' }}</span>
        <span v-if="askState.running && askState.keep" class="badge badge-xs kw-none" :title="KEEP_SAYS[askState.keep]">{{ KEEP_LABEL[askState.keep] }}</span>
        <div class="region-actions">
          <button v-if="askState.running" type="button" class="region-action" title="Frenar" aria-label="Frenar" @click="stopAsk"><span class="ui-icon" data-icon="stop" aria-hidden="true"></span></button>
          <button v-else type="button" class="region-action" title="Limpiar" aria-label="Limpiar" @click="askEvents = []"><span class="ui-icon" data-icon="close" aria-hidden="true"></span></button>
        </div>
      </div>
      <div class="region-body agent">
        <p class="agent-goal">{{ askState.meta }}</p>
        <template v-for="e in timeline" :key="e.n">
          <p v-if="e.k === 'think'" class="ev-think">{{ plainText(e.t) }}</p>
          <p v-else-if="e.k === 'act' && guideText(e.t)" class="ev-guide">👉 {{ guideText(e.t) }}</p>
          <code v-else-if="e.k === 'act'" class="ev-act">{{ e.t }}</code>
          <p v-else-if="e.k === 'look'" class="ev-note">mira la pantalla</p>
          <code v-else-if="e.k === 'fail' || e.k === 'err'" class="ev-fail">✗ {{ e.t }}</code>
          <div v-else-if="e.k === 'result'" class="ev-result">
            <span class="badge badge-xs kw" :class="KW_CLASS[keywordOf(e.t)] || 'kw-none'">{{ keywordOf(e.t) || '¿?' }}</span>
            <div class="ev-result-text">{{ stripKeyword(e.t) }}</div>
          </div>
          <p v-else-if="e.k === 'answer'" class="ev-answer">› {{ e.t }}</p>
          <p v-else class="ev-note">{{ e.t }}</p>
        </template>
        <div v-if="askState.waiting" class="alert alert-warn ask-card" role="status">
          <span class="alert-icon ui-icon" data-icon="help" aria-hidden="true"></span>
          <div class="alert-title">{{ askKeyword === 'CONFIRMAR' ? 'Te pide confirmar' : 'Te pregunta' }}</div>
          <div class="alert-desc">
          <div class="ev-result-text">{{ askQuestion }}</div>
          <div v-if="askKeyword === 'CONFIRMAR'" class="bar-form">
            <button type="button" class="btn btn-destructive btn-sm" @click="answerAsk('sí')">Sí, hacelo</button>
            <button type="button" class="btn btn-outline btn-sm" @click="answerAsk('no')">No</button>
          </div>
          <form class="bar-form" @submit.prevent="askReply.trim() && answerAsk(askReply)">
            <input v-model="askReply" class="input input-sm" :placeholder="askKeyword === 'CONFIRMAR' ? 'u otra respuesta…' : 'tu respuesta…'" aria-label="Tu respuesta" />
            <button type="submit" class="btn btn-outline btn-sm" :disabled="!askReply.trim()">Enviar</button>
          </form>
          <button type="button" class="btn btn-ghost btn-sm" @click="answerAsk('')">Terminar sin contestar</button>
          </div>
        </div>
        <p v-if="askError" class="err">{{ askError }}</p>
        <p v-if="!askState.running && askState.exit" class="err">El proceso terminó: {{ askState.exit }}</p>
        <div v-if="!askState.running && askFlow" class="agent-done">
          <button v-if="askFlow" type="button" class="btn btn-sm" @click="go({ kind: 'flow', app: askFlow.split('/')[0], id: askFlow.split('/')[1] })">Abrir el flujo</button>
        </div>
      </div>
      </template>
    </aside>

    <section v-if="shown.panel" class="panel" aria-label="Pasos, script, consola y red de la sesión">
      <div class="rsz rsz-edge-top" v-resize="panelResize"></div>
      <nav class="tabs">
        <button type="button" class="tab" :class="{ on: panelTab === 'steps' }" @click="panelTab = 'steps'">Pasos <span class="count">{{ panelSteps.length }}</span></button>
        <button type="button" class="tab" :class="{ on: panelTab === 'script' }" @click="panelTab = 'script'">Script</button>
        <button type="button" class="tab" :class="{ on: panelTab === 'console' }" @click="panelTab = 'console'">Consola <span v-if="conBad" class="count bad">{{ conBad }}</span></button>
        <button type="button" class="tab" :class="{ on: panelTab === 'network' }" @click="panelTab = 'network'">Red <span v-if="netBad" class="count bad">{{ netBad }}</span></button>
        <span class="grow"></span>
        <span class="dev-of muted small" :title="`Lo que muestra el panel: ${panelOf.label}`">{{ panelOf.label }}</span>
        <template v-if="panelOf.kind !== 'none' && (panelTab === 'console' || panelTab === 'network')">
          <RegionMenu :items="devMenu" :active="devFiltered" :title="panelTab === 'console' ? 'Qué mensajes se ven' : 'Qué pedidos se ven'" icon="filter" @toggle="devMenuPick" />
        </template>
      </nav>
      <div class="region-body">
        <template v-if="panelTab === 'steps'">
          <p v-if="!panelSteps.length" class="none">{{ panelOf.kind === 'none' ? 'Abrí un flujo o una sesión: acá van sus pasos, con su línea de Playwright.' : 'Sin pasos todavía.' }}</p>
          <div v-for="(s, i) in panelSteps" :key="i" class="log-line" :data-kind="s.ok ? 'ok' : 'warn'">
            <span class="what wrap"><span class="ui-icon step-icon" :data-icon="s.manual ? 'pick' : s.ok ? 'check' : 'close'" :title="s.manual ? 'lo hizo la persona' : s.ok ? 'salió bien' : 'falló'" aria-hidden="true"></span> {{ s.code }}<template v-if="s.error"> · {{ s.error }}</template></span>
          </div>
        </template>
        <template v-else-if="panelTab === 'console'">
          <p v-if="!conShown.length" class="none">{{ devCon.length ? 'Ningún error ni aviso.' : 'Lo que la página dijo en su consola.' }}</p>
          <div v-for="e in conShown" :key="e.seq" class="log-line dev-line" :data-kind="isBadLevel(e.level) ? 'warn' : 'ok'">
            <span class="dev-time">{{ hhmmss(e.at) }}</span><span class="dev-level" :class="{ bad: isBadLevel(e.level) }">{{ e.level }}</span>
            <span class="what wrap">{{ e.text }}<span v-if="e.where" class="muted"> · {{ e.where }}</span></span>
          </div>
        </template>
        <template v-else-if="panelTab === 'network'">
          <p v-if="!netShown.length" class="none">{{ devNet.length ? 'Nada con ese filtro.' : 'Los pedidos de red: documento, fetch y xhr («Todo» suma imágenes y estilos).' }}</p>
          <div v-for="e in netShown" :key="e.seq" class="log-line dev-line" :data-kind="isBadNet(e) ? 'warn' : 'ok'" :title="e.url">
            <span class="dev-time">{{ hhmmss(e.at) }}</span><span class="dev-method">{{ e.method }}</span>
            <span class="dev-status" :class="{ bad: isBadNet(e) }">{{ e.failed ? '✗' : e.status }}</span><span class="dev-type muted">{{ e.type }}</span>
            <span class="dev-ms muted">{{ e.ms }} ms</span><span class="what dev-url">{{ e.url }}<span v-if="e.failed" class="bad"> · {{ e.failed }}</span></span>
          </div>
        </template>
        <pre v-else class="script">{{ script || (panelOf.kind === 'none' ? 'Abrí un flujo o una sesión: acá va su script de Playwright.' : 'Sin pasos todavía.') }}</pre>
      </div>
    </section>

    <footer class="statusbar">
      <!-- En vivo, la URL vive acá: un campo que se lee como texto y se edita como dirección (Enter navega). -->
      <template v-if="isLive && view.kind === 'live'">
        <div class="layout-controls nav-controls" role="group" aria-label="Navegación">
          <button type="button" class="region-action" title="Atrás" aria-label="Atrás" @click="liveNav('back')"><span class="ui-icon" data-icon="chevron" aria-hidden="true" style="transform: rotate(180deg)"></span></button>
        </div>
        <!-- El punto dice si la página en vivo está conectada (verde) o no (gris). El texto aparece sólo cuando dice
             algo más que «en vivo»: Claude trabajando, una reproducción. -->
        <!-- El punto también recarga: en reposo dice el estado y, con el mouse o el foco encima, se vuelve ⟳. -->
        <button type="button" class="sb-dot-btn" :class="{ on: connected }" :title="`${connected ? liveStatusLabel : 'sin conexión con la API'} · clic para recargar`" :aria-label="`${connected ? liveStatusLabel : 'sin conexión con la API'}: recargar la página`" @click="liveNav('reload')">
          <span class="sb-dot" aria-hidden="true"></span>
          <span class="ui-icon" data-icon="refresh" aria-hidden="true"></span>
        </button>
        <span v-if="liveStatusLabel !== 'en vivo'" class="sb-state">{{ liveStatusLabel }} ·</span>
        <form class="sb-url" @submit.prevent="liveNav('goto', liveURL)">
          <input id="live-url" v-model="liveURL" aria-label="URL de la página en vivo (Enter para ir)" spellcheck="false" autocomplete="off" />
        </form>
      </template>
      <span v-else class="ellipsis">{{ status }}</span>
      <div v-if="isLive && view.kind === 'live'" class="layout-controls device-controls" role="group" aria-label="Sesión en vivo">
        <button type="button" class="region-action" title="Cerrar la sesión en vivo" aria-label="Cerrar la sesión en vivo" @click="liveStop"><span class="ui-icon" data-icon="stop" aria-hidden="true"></span></button>
      </div>
      <!-- Seguir a Claude: un punto antes del tema y las regiones (ésos van al final del pie, como en todas las herramientas). Naranja sigue, gris quieto; el clic alterna y el tooltip explica. -->
      <button type="button" class="follow-dot-btn" :class="{ on: followClaude }" :aria-pressed="followClaude"
        :title="followClaude ? 'Siguiendo a Claude: la vista salta a la pestaña donde trabaja (si elegís una a mano, se respeta 20 s). Clic para quedarte quieto' : 'Quieto: la vista no cambia de pestaña sola. Clic para seguir a Claude'"
        :aria-label="followClaude ? 'Siguiendo a Claude (clic para quedarte quieto)' : 'Quieto (clic para seguir a Claude)'" @click="followClaude = !followClaude">
        <span class="follow-dot" aria-hidden="true"></span>
      </button>
      <div class="layout-controls" role="group" aria-label="Tema y regiones visibles">
        <button ref="themeToggle" type="button" class="region-action theme-toggle"><span class="ui-icon" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="!!shown.sidebar" title="Proyectos y flujos" aria-label="Mostrar u ocultar la barra lateral" @click="toggle('jarvis.sidebar-open', 'sidebar')"><span class="ui-icon" data-icon="sidebar" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="!!shown.panel" title="Pasos, script, consola y red" aria-label="Mostrar u ocultar los pasos" @click="toggle('jarvis.panel-open', 'panel')"><span class="ui-icon" data-icon="console" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="!!shown.aux" :disabled="!agentShown && !flowOpen" title="El flujo o Claude trabajando" aria-label="Mostrar u ocultar el panel de Claude" @click="toggle('jarvis.aux-open', 'aux')"><span class="ui-icon" data-icon="detail" aria-hidden="true"></span></button>
      </div>
    </footer>
  </div>
</template>

<style scoped>
/* Lo que la base no da. Regiones, filas, pestañas, grupos, líneas y pie son de workbench.css. */
.theme-toggle { margin-right: var(--space-1) }
.none { margin: 0; padding: var(--space-2) var(--gutter); color: var(--fg-3); font-size: var(--text-sm) }
.muted { color: var(--fg-3) }
.small { font-size: var(--text-sm) }
.err { color: var(--status-bad); font-size: var(--text-sm); margin: 0 }
.pad { padding: var(--space-3) var(--gutter) }
.ellipsis { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0 }
code { font-family: var(--font-mono); font-size: var(--text-sm) }
.check { display: inline-flex; align-items: center; gap: var(--space-1); white-space: nowrap }
.kw { flex: none }
.kw-ok { background: var(--status-ok); color: var(--kw-ink) }
.kw-bad { background: var(--status-bad); color: var(--kw-ink) }
.kw-ask { background: var(--kw-ask); color: var(--kw-ink) }
.kw-none { background: var(--hover); color: var(--fg-2) }

.run-top { display: flex; align-items: center; gap: var(--space-2); min-width: 0 }

/* abrir una página */
.open-url { display: flex; gap: var(--space-1); align-items: center; padding: var(--space-2) var(--gutter); border-bottom: 1px solid var(--border) }
.open-url .input { flex: 1; min-width: 0; font-family: var(--font-mono); font-size: var(--text-sm) }
.open-url.big { padding: 0; border: 0; gap: var(--space-2) }
.popup-bar { border-color: var(--kw-ask) }
/* el árbol: proyectos como carpetas, con sus flujos adentro */
.tree { padding: var(--space-1) 0 var(--space-3) }
.tree-row { display: flex; align-items: center; gap: var(--space-1); min-height: 28px; padding: 0 var(--space-2) 0 var(--gutter); cursor: pointer; min-width: 0 }
.tree-row:hover { background: var(--hover) }
.tree-row.on { background: var(--selection, var(--hover)); box-shadow: inset 2px 0 0 var(--primary) }
.tree-row.folder > .node-name { font-weight: 600 }
.tree-row.folder.sub > .node-name { font-weight: 400; color: var(--fg-2) }
.tree-row.sub, .tree-row.leaf { padding-left: calc(var(--gutter) + 18px) }
.tree-row.deep { padding-left: calc(var(--gutter) + 36px) }
.twisty { flex: none; width: var(--icon-size); height: var(--icon-size); display: inline-flex; align-items: center; justify-content: center; padding: 0; border: 0; background: none; color: var(--fg-2); cursor: pointer }
.twisty .ui-icon { transition: transform .15s }
.node-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.node-flag { flex: none; font-size: var(--text-xs); color: var(--fg-3) }
.node-actions { display: none; flex: none; gap: 2px }
.tree-row:hover > .node-actions, .tree-row.on > .node-actions { display: inline-flex }
.tree-row:hover > .node-flag, .tree-row.on > .node-flag { display: none }
.tree-row.leaf .node-flag { font-variant-numeric: tabular-nums }
.leaf-mark { flex: none; width: 8px; height: 8px; margin: 0 4px; border-radius: 2px; border: 1.5px solid var(--fg-3) }
.leaf-mark.ok { background: var(--status-ok); border-color: var(--status-ok) }
.leaf-mark.fix { background: var(--kw-ask); border-color: var(--kw-ask) }
.node-fix { flex: none; font-size: var(--text-xs, 11px); color: var(--kw-ask); white-space: nowrap }
.step-fix { color: var(--kw-ask) }
/* El aviso de la base (.alert) en ámbar: espera a la persona. El color semántico va en la hoja de Jarvis, no en la base. */
.repair-list { margin: 0; padding-left: var(--space-4); display: grid; gap: var(--space-1) }
.step-icon { vertical-align: -3px }
.run-dot { flex: none; width: 8px; height: 8px; margin: 0 4px; border-radius: 50% }
.tree-none { padding-left: calc(var(--gutter) + 22px) }
/* la portada de un proyecto */
/* Los proyectos: las apps de práctica van abajo, con su título; los sitios de un proyecto, como fichas. */
.tree-section { padding: var(--space-3) var(--space-3) var(--space-1); font-size: var(--text-xs); font-weight: 600; color: var(--fg-3); text-transform: uppercase; letter-spacing: .04em }
.project-sites { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1); margin-top: var(--space-2) }
.site-chip { display: inline-flex; align-items: center; gap: var(--space-1); padding: 1px var(--space-2); border: 1px solid var(--border); border-radius: var(--radius-sm); font-family: var(--font-mono); font-size: var(--text-xs); color: var(--fg-2) }
.site-chip.other { border-style: dashed }
.site-n { color: var(--fg-3) }
.flow-project { display: flex; align-items: center; gap: var(--space-2); margin-top: var(--space-2) }
.flow-project select { max-width: 220px }
/* La escalera: una fila por tarea y un punto por escalón. Lleno es logrado; rojo, falló la última vez; un aro, está la
   pieza y falta que corra; tenue, todavía no; tachado, no se puede (el techo de la herramienta). */
.ladder { margin-bottom: var(--space-6) }
.ladder-ceiling { display: flex; gap: var(--space-1); align-items: flex-start; color: var(--fg-2) }
.ladder-ceiling .ui-icon { flex: none; margin-top: 2px }
.ladder-table { width: 100%; border-collapse: collapse; font-size: var(--text-sm); margin-top: var(--space-2) }
.ladder-table th, .ladder-table td { padding: var(--space-1) var(--space-2); border-bottom: 1px solid var(--border); text-align: left; font-weight: 400 }
.ladder-table thead th { color: var(--fg-3); font-size: var(--text-xs); vertical-align: bottom }
.rung-col { width: 64px; text-align: center !important }
.rung-num { display: block; font-weight: 600; color: var(--fg-2) }
.rung-short { display: block; white-space: nowrap }
.ladder-row { cursor: pointer }
.ladder-row:hover { background: var(--hover) }
.ladder-task { display: flex; align-items: center; gap: var(--space-1); min-width: 0; max-width: 320px; color: var(--foreground) }
.twisty-icon { flex: none; color: var(--fg-3) }
.ladder-level { white-space: nowrap }
.level-chip { font-size: var(--text-xs); font-weight: 600; color: var(--foreground) }
.level-broken { margin-left: var(--space-2); font-size: var(--text-xs); color: var(--status-bad) }
.rung-dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; vertical-align: middle; box-sizing: border-box }
.rung-dot.ok { background: var(--status-ok) }
.rung-dot.failed { background: var(--status-bad) }
.rung-dot.pending { border: 2px solid var(--fg-2) }
.rung-dot.missing { background: var(--muted) }
.rung-dot.blocked { width: 12px; height: 2px; border-radius: 1px; background: var(--fg-3) }
.ladder-detail td { background: var(--card); padding: var(--space-2) var(--space-3) }
.rung-list { margin: 0; padding: 0; list-style: none; display: grid; gap: var(--space-1) }
.rung-list li { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) }
.rung-name { font-weight: 600; min-width: 190px }
.rung-cmd { flex-basis: 100%; margin-left: 18px; font-family: var(--font-mono); font-size: var(--text-xs); color: var(--fg-2); overflow-wrap: anywhere }
.node-level { flex: none; margin-left: auto; padding: 0 5px; border-radius: var(--radius-sm); background: var(--muted); font-size: var(--text-xs); font-weight: 600; color: var(--fg-2) }
.node-level + .node-flag { margin-left: var(--space-1) }
.project-flows { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: var(--space-3) }
.pflow { display: flex; flex-direction: column; border: 1px solid var(--border); border-radius: var(--radius-control); overflow: hidden; background: var(--card) }
.pflow-shot { position: relative; padding: 0; border: 0; background: var(--stage-bg); aspect-ratio: 16 / 9; cursor: pointer; overflow: hidden }
.pflow-shot img { width: 100%; height: 100%; object-fit: cover; object-position: top; display: block; opacity: .85 }
.pflow-shot:hover img { opacity: 1 }
.pflow-play { position: absolute; inset: 0; margin: auto; width: 46px; height: 46px; border-radius: 50%; display: grid; place-items: center; background: var(--stage-chip); color: var(--stage-ink) }
.pflow-body { display: flex; flex-direction: column; gap: var(--space-1); padding: var(--space-3) }
.pflow-body .flow-actions { margin-top: var(--space-2) }
.pflow-name { padding: 0; border: 0; background: none; color: inherit; font: inherit; font-weight: 600; text-align: left; cursor: pointer }
.pflow-name:hover { text-decoration: underline }

/* en vivo */
/* La URL en el pie: casi imperceptible hasta que se la toca. Hereda el tamaño y el color del pie. */
.sb-state { flex: none; white-space: nowrap; margin-left: var(--space-1) }
.sb-dot-btn { flex: none; display: grid; place-items: center; width: var(--control-xs); height: var(--control-xs); padding: 0; border: 0; border-radius: var(--radius-control);
  background: none; color: var(--fg-2); cursor: pointer }
.sb-dot-btn > * { grid-area: 1 / 1 }
.sb-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--fg-3) }
.sb-dot-btn.on .sb-dot { background: var(--status-ok) }
.sb-dot-btn .ui-icon { visibility: hidden }
.sb-dot-btn:hover, .sb-dot-btn:focus-visible { background: var(--hover); color: var(--foreground) }
.sb-dot-btn:hover .sb-dot, .sb-dot-btn:focus-visible .sb-dot { visibility: hidden }
.sb-dot-btn:hover .ui-icon, .sb-dot-btn:focus-visible .ui-icon { visibility: visible }
.sb-url { flex: 1; min-width: 0; display: flex; margin-left: var(--space-1) }
.sb-url input { flex: 1; min-width: 0; height: 22px; padding: 0 var(--space-1); border: 1px solid transparent; border-radius: var(--radius-control);
  background: transparent; color: inherit; font: inherit; text-overflow: ellipsis }
.sb-url input:hover { border-color: var(--border) }
.sb-url input:focus { outline: none; border-color: var(--primary); color: var(--foreground) }
.device-controls { margin-left: var(--space-2) }
.sb-url + .device-controls { margin-left: auto }
.nav-controls { flex: none; margin-right: var(--space-1) }
.live-tabs .new-tab { align-self: center; margin-left: var(--space-1) }
/* Como en Chrome: con muchas pestañas (y los rótulos de las cuentas) se angostan en vez de empujar el «+» y el botón
   de «Todas» fuera de la banda. */
.live-tabs .tab { flex: 0 1 auto; min-width: 72px }
.live-tabs .tab-label { flex: 1 1 auto }
.live-tabs .new-tab, .live-tabs .grid-toggle { flex: none }
/* Las cuentas son las pestañas: la inicial en un círculo, como el avatar de Chrome (no un color: los colores son de
   los grupos), el nombre y cuántas sesiones tiene. Un perfil cerrado va en gris y con el círculo punteado (sin opacity:
   la vara de contraste no la ve). */
.account-tab.closed .tab-label { color: var(--fg-3) }
.account-tab.closed .account-avatar { background: none; border: 1px dashed var(--fg-3); color: var(--fg-3) }
.account-avatar { flex: none; display: grid; place-items: center; width: 18px; height: 18px; border-radius: 50%;
  background: var(--muted); font-size: 10px; font-weight: 600; line-height: 1; color: var(--foreground) }
.account-count { flex: none; font-size: var(--text-xs); color: var(--fg-3) }
.grid-account { grid-column: 1 / -1; display: flex; align-items: center; gap: var(--space-2); min-width: 0; padding-top: var(--space-1);
  font-size: var(--text-sm) }
.grid-account:not(:first-child) { margin-top: var(--space-2); padding-top: var(--space-3); border-top: 1px solid var(--border) }
.grid-account-name { font-weight: 600 }
/* La vista «Todas»: el botón a la derecha de las pestañas y la grilla de sesiones en vivo. */
.live-tabs .grow { flex: 1 }
/* Un modo: el icono contesta, sin texto; encendido se lee en la tinta, sin caja (README de tools/ui). */
.grid-toggle { align-self: center; flex: none; margin-right: var(--space-1); color: var(--fg-3) }
.grid-toggle.on { color: var(--foreground) }
.live-grid { box-sizing: border-box; height: 100%; overflow: auto; padding: var(--space-3); display: grid; gap: var(--space-3);
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); align-content: start }
.grid-card { display: flex; flex-direction: column; gap: var(--space-1); min-width: 0; padding: var(--space-2); text-align: left; cursor: pointer;
  font: inherit; color: var(--card-foreground); background: var(--card); border: 1px solid var(--border); border-radius: var(--radius) }
.grid-card:hover { border-color: var(--fg-3) }
.grid-card.acted { border-color: var(--primary); box-shadow: 0 0 0 1px var(--primary) }
.grid-head { display: flex; align-items: center; gap: var(--space-2); min-width: 0; font-size: var(--text-sm) }
.grid-swatch { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--group-color) }
.grid-group { font-weight: 600; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.grid-id { margin-left: auto; flex: none; font-size: var(--text-xs); color: var(--fg-3) }
.grid-shot { display: grid; place-items: center; aspect-ratio: 16 / 10; overflow: hidden; border-radius: var(--radius-sm); background: var(--muted) }
.grid-shot img { width: 100%; height: 100%; object-fit: contain; display: block }
.grid-goal, .grid-step { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.grid-goal { font-size: var(--text-sm) }
.grid-viewing { font-size: var(--text-xs); color: var(--primary-ink) }
/* La consola y la red del panel de abajo: una línea por mensaje o pedido, en columnas que no se desarman. */
/* La barra del panel no se corta en un ancho angosto: las pestañas y los filtros quedan enteros y lo que cede es el
   rótulo de qué se está mostrando (con su texto entero en el tooltip). */
.panel .tabs { min-width: 0 }
.panel .tabs .tab { flex: none }
.panel .tabs .grow { flex: 1; min-width: var(--space-2) }
.panel .tabs .toggle { flex: none; align-self: center; margin-right: var(--space-1) }
.panel .tabs .region-action { flex: none; align-self: center }
.dev-of { align-self: center; margin-right: var(--space-2); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.count.bad { color: var(--status-bad) }
.dev-line { gap: var(--space-2) }
.dev-line > span { flex: none }
.dev-time { color: var(--fg-3) }
.dev-level { width: 6.5em } .dev-method { width: 4em } .dev-status { width: 2.5em; text-align: right } .dev-type { width: 5em } .dev-ms { width: 5em; text-align: right }
.dev-level.bad, .dev-status.bad, .dev-url .bad { color: var(--status-bad) }
.dev-line > .what { flex: 1; min-width: 0 }
.dev-url { overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
/* Una sesión que necesita a la persona (un código, un paso de la guía, un captcha): borde y motivo en la tinta del
   error, que se vea de lejos. Gana al borde de «Claude actuó acá». */
.grid-card.attention, .grid-card.attention.acted { border-color: var(--status-bad); box-shadow: 0 0 0 2px var(--status-bad) }
.grid-attention .ui-icon { vertical-align: -3px; margin-right: var(--space-1) }
.grid-attention { font-size: var(--text-sm); font-weight: 600; color: var(--status-bad); overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.tab-attention { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--status-bad) }
.follow-dot-btn { flex: none; display: grid; place-items: center; width: var(--control-xs); height: var(--control-xs); margin-left: var(--space-1); padding: 0; border: 0;
  border-radius: var(--radius-control); background: none; cursor: pointer }
.follow-dot-btn:hover, .follow-dot-btn:focus-visible { background: var(--hover) }
.follow-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--fg-3) }
.follow-dot-btn.on .follow-dot { background: var(--primary) }
.tab-busy { flex: none; width: 6px; height: 6px; border-radius: 50%; background: var(--primary); animation: tab-pulse 1.4s ease-in-out infinite }
@keyframes tab-pulse { 50% { opacity: .35 } }
@media (prefers-reduced-motion: reduce) { .tab-busy { animation: none } }
.live-body { overflow: hidden }
.live-wrap { height: 100%; display: grid; place-items: center }
.live-wrap.guiding { grid-template-rows: auto 1fr; align-content: start; gap: var(--space-2); padding-top: var(--space-2) }
.live-stage { position: relative; box-shadow: 0 0 0 1px var(--border) }
.live-stage.phone { border-radius: 18px; box-shadow: 0 0 0 8px var(--stage-bg), 0 0 0 9px var(--border) }
.live-stage.phone .live-canvas { border-radius: 18px }
.live-canvas { display: block; width: 100%; height: 100%; background: var(--card); outline: none }
.guide-bar { justify-self: stretch; margin: 0 var(--space-3); display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); padding: var(--space-2) var(--space-3); border: 2px solid var(--primary); border-radius: var(--radius-control); background: var(--card) }
.bar-text { flex: 1; min-width: 200px; display: flex; flex-direction: column; gap: 2px }
.bar-count, .bar-note { font-size: var(--text-sm); color: var(--fg-3) }
.bar-what { flex: 1; min-width: 0; font-weight: 600; line-height: 1.4 }
.bar-form { display: flex; gap: var(--space-2); align-items: center }
.bar-form .input { flex: 1; min-width: 0 }
.guide-box { position: absolute; z-index: 2; pointer-events: none; border: 3px solid var(--primary); border-radius: var(--radius-control); animation: guide-pulse 1.4s ease-in-out infinite }
@keyframes guide-pulse { 50% { outline: 6px solid color-mix(in srgb, var(--primary) 35%, transparent); outline-offset: 2px } }

/* inicio */
.home { padding: var(--space-6); max-width: 900px; display: flex; flex-direction: column; gap: var(--space-3) }
.home h1 { margin: 0; font-size: var(--text-title); font-weight: 600 }
.home h2 { margin: var(--space-3) 0 0; font-size: var(--text-base); font-weight: 600 }
.home p { margin: 0 }
.apps { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: var(--space-3) }
.app-card { display: flex; flex-direction: column; gap: var(--space-1); text-align: left; padding: var(--space-3) var(--space-4); border: 1px solid var(--border); border-radius: var(--radius-control); background: var(--card); color: inherit; font: inherit; cursor: pointer }
.app-card:hover { border-color: var(--primary) }
.recent { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; border: 1px solid var(--border); border-radius: var(--radius-control) }
.recent-row { display: flex; align-items: center; gap: var(--space-3); padding: var(--space-2) var(--space-3); min-width: 0 }
.recent-row + .recent-row { border-top: 1px solid var(--border) }
.recent-what { display: flex; flex-direction: column; flex: 1; min-width: 0 }
.recent-when { flex: none; white-space: nowrap }
.recent-row .btn { flex: none; min-width: 7.5rem; justify-content: center }

/* un flujo */
.run-body { container-type: inline-size }
.flow { padding: var(--space-6); max-width: 1100px; display: flex; flex-direction: column; gap: var(--space-6) }
.flow h1 { margin: 0 0 var(--space-1); font-size: var(--text-title); font-weight: 600 }
.flow h2 { margin: 0 0 var(--space-2); font-size: var(--text-base); font-weight: 600 }
.flow-head p { margin: 0 }
.flow-actions { display: flex; gap: var(--space-2); margin-top: var(--space-3) }
.flow-data { display: flex; flex-direction: column; gap: var(--space-2) }
.flow.side { padding: var(--space-3) var(--gutter); gap: var(--space-4) }
.flow.side h1 { font-size: var(--text-base) }
.flow.side > section > h2 { display: flex; align-items: center; height: var(--view-head-h); margin: 0 calc(-1 * var(--gutter)) var(--space-2);
  padding: 0 var(--gutter); border-top: 1px solid var(--border); font-size: var(--text-sm) }
.flow.side > .alert { margin: 0 calc(-1 * var(--gutter)); width: auto }
.flow.side .flow-actions { flex-wrap: wrap }
.flow.side .data-row { grid-template-columns: 1fr auto }
.flow.side .data-row > label:first-child { grid-column: 1 / -1; margin-bottom: -6px }
.flow-data p { margin: 0 }
.data-row { display: grid; grid-template-columns: minmax(140px, 220px) 1fr auto; gap: var(--space-3); align-items: center }
.data-row > label:first-child { font-weight: 600 }
.flow-steps { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column }
.flow-steps li { display: flex; align-items: flex-start; gap: var(--space-3); padding: var(--space-2) 0; border-top: 1px solid var(--border) }
.flow-steps li.stop { box-shadow: inset 3px 0 0 var(--kw-ask); padding-left: var(--space-2) }
.flow-n { flex: none; width: 24px; color: var(--fg-3); font-variant-numeric: tabular-nums }
.flow-step-body { flex: 1; min-width: 0 }
.flow-what { font-weight: 600 }
.editable { border-radius: var(--radius-control); outline: none; cursor: text }
.editable:hover { box-shadow: 0 0 0 1px var(--border) }
.editable:focus { box-shadow: 0 0 0 2px var(--primary) }
.step-del { visibility: hidden }
.flow-steps li:hover .step-del { visibility: visible }

/* Claude trabajando */
.agent { display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-3) }
.agent p { margin: 0 }
.agent-goal { font-weight: 600 }
.ev-think { line-height: 1.5; white-space: pre-wrap }
.ev-guide { font-weight: 600; line-height: 1.45 }
.ev-act, .ev-fail { font-family: var(--font-mono); font-size: var(--text-sm); overflow-wrap: anywhere; color: var(--fg-2) }
.ev-act::before { content: '→ '; color: var(--fg-3) }
.ev-fail { color: var(--status-bad) }
.ev-note { color: var(--fg-3); font-size: var(--text-sm) }
.ev-answer { color: var(--fg-2) }
.ev-result { display: flex; flex-direction: column; gap: var(--space-1); padding: var(--space-2) var(--space-3); border-left: 2px solid var(--border); background: var(--hover) }
.ev-result .kw { align-self: flex-start }
.ev-result-text { white-space: pre-wrap; line-height: 1.5 }
.ask-card .alert-desc { gap: var(--space-2); color: var(--foreground) }
.agent-done { display: flex; flex-wrap: wrap; gap: var(--space-2) }
.script { margin: 0; padding: var(--space-2) var(--gutter); font-family: var(--font-mono); font-size: var(--text-sm); white-space: pre-wrap }
</style>
