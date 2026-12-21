<!--
  Ariete: el banco de pruebas de seguridad, sólo contra el laboratorio local sellado.

  La pantalla no tiene botones de trabajo (Miguel, 2026-12-20: «que no tenga interacción mía; que se vea cómo lo estás
  procesando»). Lo maneja Claude por `bin/ariete`; esto sólo cuenta, en vivo por SSE (/api/events), lo que pasa:
  - a la izquierda, qué se mira: la última campaña, todas las reglas o una familia, con la marca de su peor regla;
  - al centro, la campaña (cada prueba con su fase y su veredicto) o la tabla de reglas de lo elegido;
  - a la derecha, dos vistas apiladas: la regla tocada (su detalle y su historia) y el laboratorio (el candado, la
    arena y lo que el sumidero vio salir), que se puede plegar; si el candado se abre, una franja arriba de todo;
  - abajo, la actividad: lo que cambió desde que arrancó el servidor, también lo que va diciendo la consola.
-->
<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { readSize, saveSize, fitRegions, cssSize, vResize, bindThemeToggle, readHashRoute, hashRoute, setRoute } from './workbench.js'

// ---- lo que llega del servidor ----
const lock = ref(null)
const arena = ref(null)
const replica = ref(null) // qué base usa el backend local: la de siempre o una réplica (bin/replica)
const campaign = ref(null)
const egress = ref(null)
const rules = ref(null)
const notes = ref([])
const live = ref(false)
const now = ref(Date.now())

let source = null
function connect() {
  source = new EventSource('/api/events')
  // Al conectarse (también al reconectar) llegan primero el candado y el sumidero enteros; la actividad se pide aparte,
  // porque mientras estuvo cortado se pudieron perder renglones.
  source.onopen = () => { live.value = true; loadActivity() }
  source.onerror = () => { live.value = false } // EventSource vuelve a intentar solo
  source.addEventListener('lock', (e) => { lock.value = JSON.parse(e.data) })
  source.addEventListener('arena', (e) => { arena.value = JSON.parse(e.data) })
  source.addEventListener('replica', (e) => { replica.value = JSON.parse(e.data) })
  source.addEventListener('campaign', (e) => { campaign.value = JSON.parse(e.data) })
  source.addEventListener('egress', (e) => { egress.value = JSON.parse(e.data) })
  // El catálogo llega entero cuando cambia un YAML o termina una prueba; si se está mirando una regla, su historia
  // también cambió.
  source.addEventListener('rules', (e) => { rules.value = JSON.parse(e.data); if (selected.value) loadRule(selected.value) })
  source.addEventListener('note', (e) => { notes.value = [...notes.value, JSON.parse(e.data)].slice(-200) })
}
async function loadActivity() {
  try {
    const res = await fetch('/api/activity')
    if (res.ok) notes.value = await res.json()
  } catch { /* lo dice el pie: sin conexión */ }
}

// ---- el candado ----
const CHECK_ICON = { target: 'local', sink: 'shield', backend: 'server', mimic: 'box', database: 'database' }
const okCount = computed(() => (lock.value?.checks || []).filter((c) => c.ok).length)
const ageSeconds = computed(() => (lock.value ? Math.max(0, Math.round((now.value - Date.parse(lock.value.at)) / 1000)) : null))
// Se mide cada 3 s: si la última medición tiene más de 15, el servidor dejó de medir y lo que se ve puede ser viejo.
const stale = computed(() => ageSeconds.value !== null && ageSeconds.value > 15)
const ago = (s) => (s < 2 ? 'recién' : s < 60 ? `hace ${s} s` : `hace ${Math.round(s / 60)} min`)

const failing = computed(() => (lock.value?.checks || []).filter((c) => !c.ok))

// ---- la arena ----
const arenaFailing = computed(() => (arena.value?.checks || []).filter((c) => !c.ok))
const arenaTone = computed(() => (!arena.value ? 'quiet' : arena.value.sealed ? 'ok' : arena.value.up ? 'bad' : 'quiet'))

// ---- la campaña ----
// El veredicto se lee por el ícono y su color: un chulito verde aguanta, una X roja se rompió.
const PROBE = {
  broken: { icon: 'close', label: 'rota', tone: 'bad' },
  holds: { icon: 'check', label: 'aguanta', tone: 'ok' },
  inconclusive: { icon: 'alert', label: 'sin decidir', tone: 'warn' },
  running: { icon: 'refresh', label: 'corriendo', tone: 'run' },
  pending: { icon: 'pending', label: 'en fila', tone: 'quiet' },
}
const PHASE = { setup: 'preparando', attempt: 'atacando', measure: 'midiendo', cleanup: 'limpiando' }
const SEVERITY = { critical: 'crítica', high: 'alta', medium: 'media', low: 'baja' }
const FAMILY = { auth: 'autenticación', idempotency: 'idempotencia', signature: 'firma', secrets: 'secretos', money: 'plata', 'hard-rules': 'reglas duras', states: 'estados', limits: 'límites', ownership: 'propiedad', data: 'datos', injection: 'inyección' }
const probes = computed(() => campaign.value?.probes || [])
const running = computed(() => campaign.value && !campaign.value.done)
const when = (iso) => new Date(iso).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const seconds = (ms) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`)
const statuses = (p) => {
  const n = {}
  for (const a of p.attempts || []) n[a.status] = (n[a.status] || 0) + 1
  return Object.entries(n).map(([c, k]) => (k > 1 ? `${k}×${c}` : c)).join(', ')
}
const target = (p) => (p.target === 'app' ? 'la arena' : 'el backend local')

// ---- las reglas: las familias a la izquierda, la tabla al centro y el detalle a la derecha ----
// Lo que se mira vive en la URL: `#/` la campaña, `#/rules` todas las reglas, `#/rules/<familia>` una familia, y
// `?rule=<id>` la regla abierta en la derecha (en cualquiera de las tres). Atrás vuelve a lo anterior.
const view = ref('campaign') // campaign · rules
const family = ref('') // '' = todas
const selected = ref(null)
const ruleDetail = ref(null)
const ruleError = ref('')
function readRoute() {
  const { parts, params } = readHashRoute()
  if (parts[0] === 'rule' && parts[1]) { // el enlace de antes: #/rule/<id>
    view.value = 'rules'; family.value = ''; selected.value = parts[1]
  } else if (parts[0] === 'rules') {
    view.value = 'rules'; family.value = parts[1] || ''; selected.value = params.get('rule') || null
  } else {
    view.value = 'campaign'; family.value = ''; selected.value = params.get('rule') || null
  }
  if (selected.value) { ruleOpen.value = true; loadRule(selected.value) } else ruleDetail.value = null
}
function go({ v = view.value, f = family.value, rule = selected.value } = {}) {
  const url = v === 'rules' ? hashRoute(['rules', f], { rule }) : hashRoute([], { rule })
  setRoute(url, { push: true })
  readRoute()
}
const pick = (id) => go({ rule: id })
// Al cambiar de familia, la regla abierta se queda sólo si es de esa familia.
const pickFamily = (f) => {
  const keep = selected.value && (!f || ruleById.value[selected.value]?.family === f) ? selected.value : null
  go({ v: 'rules', f, rule: keep })
}
async function loadRule(id) {
  try {
    const res = await fetch(`/api/probes/${encodeURIComponent(id)}`)
    const body = await res.json()
    if (selected.value !== id) return // se eligió otra mientras tanto
    ruleError.value = res.ok ? '' : body.error || `respondió ${res.status}`
    ruleDetail.value = res.ok ? body : null
  } catch {
    ruleError.value = 'sin conexión con el servidor'
  }
}
const FAMILY_ORDER = ['auth', 'ownership', 'injection', 'idempotency', 'signature', 'hard-rules', 'states', 'limits', 'data', 'money', 'secrets']
const SEVERITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3 }
const VERDICT_ORDER = { broken: 0, inconclusive: 1, holds: 2 }
const NEVER = { icon: 'pending', label: 'sin correr', tone: 'quiet' }
const familyName = (f) => { const t = FAMILY[f] || f; return t.charAt(0).toUpperCase() + t.slice(1) }
// Una regla que espera una pregunta de negocio (questions.yaml) corre igual, pero su veredicto es un aviso: el mismo
// ícono, en ámbar, y no cuenta como rota ni como que aguanta (Miguel, 2026-12-21).
const UNCLEAR_LABEL = 'regla sin confirmar'
const markOf = (verdict, unclear) => {
  const m = PROBE[verdict]
  if (!m || !unclear || (verdict !== 'broken' && verdict !== 'holds')) return m
  return { ...m, tone: 'warn', label: `${m.label} · ${UNCLEAR_LABEL}` }
}
const lastMark = (r) => (r.last ? markOf(r.last.verdict, r.unclear) : NEVER)
const probeMark = (p) => markOf(p.verdict, ruleById.value[p.id]?.unclear)
const CHANGE = { fixed: 'arreglada', broke: 'se rompió', changed: 'cambió' }
const allRules = computed(() => rules.value?.rules || [])
const ruleById = computed(() => Object.fromEntries(allRules.value.map((r) => [r.id, r])))
const countOf = (list) => {
  const n = { total: list.length, broken: 0, holds: 0, inconclusive: 0, unclear: 0, never: 0 }
  for (const r of list) {
    const k = !r.last ? 'never' : r.unclear && r.last.verdict !== 'inconclusive' ? 'unclear' : r.last.verdict
    n[k] = (n[k] || 0) + 1
  }
  return n
}
const ruleCounts = computed(() => countOf(allRules.value))
// La marca de una familia es la de su peor regla: una rota la pinta rota.
const familyMark = (n) => (n.broken ? PROBE.broken : n.inconclusive ? PROBE.inconclusive
  : n.unclear ? { icon: 'comment', label: UNCLEAR_LABEL, tone: 'warn' } : n.holds ? PROBE.holds : NEVER)
const families = computed(() => {
  const by = {}
  for (const r of allRules.value) (by[r.family] ||= []).push(r)
  return Object.keys(by)
    .sort((a, b) => (FAMILY_ORDER.indexOf(a) + 1 || 99) - (FAMILY_ORDER.indexOf(b) + 1 || 99))
    .map((f) => ({ family: f, ...countOf(by[f]) }))
})
// La tabla: primero las rotas, después por severidad.
const tableRules = computed(() => allRules.value
  .filter((r) => !family.value || r.family === family.value)
  .sort((a, b) => sortKey(a) - sortKey(b)
    || (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9) || a.title.localeCompare(b.title)))
const tableCounts = computed(() => countOf(tableRules.value))
// Las rotas primero; las de regla sin confirmar van con las sin decidir.
function sortKey(r) {
  if (!r.last) return 3
  if (r.unclear && r.last.verdict !== 'inconclusive') return 1
  return VERDICT_ORDER[r.last.verdict] ?? 3
}
// La campaña cuenta aparte las de regla sin confirmar: una rota de esas no es un hallazgo todavía.
const campaignCounts = computed(() => {
  const n = { broken: 0, holds: 0, inconclusive: 0, unclear: 0 }
  for (const p of probes.value) {
    if (!['broken', 'holds', 'inconclusive'].includes(p.verdict)) continue
    const k = ruleById.value[p.id]?.unclear && p.verdict !== 'inconclusive' ? 'unclear' : p.verdict
    n[k]++
  }
  return n
})

// ---- las preguntas de negocio ----
// Las abiertas primero; cada una con las pruebas cuya regla depende de ella.
const questions = computed(() => (rules.value?.questions || []).slice()
  .sort((a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1)))
const openQuestions = computed(() => questions.value.filter((q) => q.status === 'open').length)
const questionsOpen = ref(readSize('ariete.questions-open', 1) !== 0)
const toggleQuestions = () => { questionsOpen.value = !questionsOpen.value; saveSize('ariete.questions-open', questionsOpen.value ? 1 : 0) }
const probeTitle = (id) => ruleById.value[id]?.title || id
const history = computed(() => ruleDetail.value?.history || [])

// ---- el laboratorio en el pie ----
// El candado, sus cinco condiciones y la arena son íconos del pie: el color dice cómo está cada uno y el detalle sale
// al pasar el mouse (o al enfocarlo con el teclado). El globo vive fuera del pie porque el pie recorta lo que se sale.
const labChips = computed(() => {
  if (!lock.value) return []
  const n = lock.value.checks.length
  const chips = [{
    key: 'lock', lead: true, icon: lock.value.sealed ? 'lock' : 'unlock',
    tone: stale.value ? 'warn' : lock.value.sealed ? 'ok' : 'bad',
    title: stale.value ? 'Candado: la medición puede estar vieja' : lock.value.sealed ? 'Candado cerrado' : 'Candado abierto: no corre nada',
    lines: [
      `${okCount.value} de ${n} condiciones · medido ${ago(ageSeconds.value)}`,
      lock.value.sealed ? 'Nada del backend local puede salir de la Mac.' : 'Ninguna prueba arranca y una en curso se detiene.',
    ],
  }]
  chips[0].lines.push(...lock.value.checks.map((c) => `${c.name}: ${c.ok ? 'cumple' : 'falla'}`))
  for (const c of lock.value.checks.filter((x) => !x.ok)) {
    chips.push({
      key: `check:${c.id}`, icon: CHECK_ICON[c.id] || 'shield', tone: c.ok ? 'ok' : 'bad',
      title: `${c.name}: ${c.ok ? 'cumple' : 'falla'}`,
      lines: [c.detail, ...(c.fix ? [`Se arregla con: ${c.fix}`] : [])].filter(Boolean),
    })
  }
  if (replica.value) {
    // La base: el cilindro, con el nombre de la réplica al lado sólo si hay una activa (la de siempre no dice nada).
    const r = replica.value
    const b = r.built?.[r.active]
    chips.push({
      key: 'replica', lead: true, icon: 'database', tone: !r.coherent ? 'bad' : r.active === 'local' ? 'quiet' : 'run',
      tag: r.active === 'prod' ? 'prod' : r.active === 'shared' ? 'compartida' : '',
      title: r.active === 'local' ? 'Base local' : r.active === 'prod' ? 'Base simulada de prod' : 'Base simulada de la compartida',
      lines: [
        r.active === 'local' ? 'La copia de siempre de la compartida, con personas y solicitudes.'
          : `La configuración de ${r.active === 'prod' ? 'producción' : 'la compartida'} (comercios, entidades, reglas), sin personas ni secretos.`,
        ...(b ? [`De ${new Date(b.at).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })}: ${b.full} tablas llenas de ${b.tables}.`] : []),
        ...(r.coherent ? [] : r.seen.filter((x) => !x.error && x.schema !== r.schema).map((x) => `${x.name} apunta a ${x.schema}`)),
        ...(r.coherent ? [] : ['Se arregla con: bin/replica use ' + r.active]),
      ],
    })
  }
  if (arena.value) {
    const a = arena.value
    chips.push({
      key: 'arena', lead: true, icon: 'apps', tone: arenaTone.value,
      title: a.sealed ? 'Arena arriba y sellada' : a.up ? 'Arena arriba pero abierta' : 'Arena abajo',
      lines: a.up
        ? [`legacy-application de main ${a.ref}, modo ${a.app_env}, contra una copia de la base local, sin salida a internet.`,
          ...arenaFailing.value.map((c) => `Falla ${c.name}: ${c.detail}`)]
        : ['Las pruebas contra legacy-application no corren hasta que se levante.'],
    })
  }
  return chips
})
const tip = ref(null)
const tipChip = computed(() => (tip.value ? labChips.value.find((c) => c.key === tip.value.key) : null))
const showTip = (event, key) => {
  const r = event.currentTarget.getBoundingClientRect()
  // centrado sobre el ícono, sin salirse de la ventana (el globo mide hasta 320)
  const x = Math.min(Math.max(r.left + r.width / 2, 170), window.innerWidth - 170)
  tip.value = { key, x }
}
const hideTip = () => { tip.value = null }

// ---- el sumidero ----
const VERDICT = {
  blocked: { icon: 'close', label: 'atajado', tone: 'bad' },
  new: { icon: 'alert', label: 'nuevo', tone: 'warn' },
  known: { icon: 'check', label: 'conocido', tone: 'ok' },
  lookup: { icon: 'search', label: 'sólo consulta', tone: 'quiet' },
}
const destinations = computed(() => egress.value?.destinations || [])
const outbound = computed(() => destinations.value.filter((d) => d.verdict !== 'lookup'))

// ---- la actividad ----
const LEVEL = { ok: 'ok', info: 'quiet', warn: 'warn', error: 'bad' }
const recentNotes = computed(() => notes.value.slice().reverse())
const clock = (iso) => new Date(iso).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })

// ---- la forma ----
const viewportW = ref(window.innerWidth)
const auxOpen = ref(readSize('ariete.aux-open', 1) !== 0)
const auxW = ref(readSize('ariete.aux-w', 380))
const shown = computed(() => {
  // En orden de sacrificio: si la ventana no alcanza, se pliega primero el laboratorio y después las reglas.
  const [aux, side] = fitRegions(viewportW.value - cssSize('--editor-min', 420), [
    { size: auxOpen.value ? auxW.value : 0, min: cssSize('--sidebar-min', 220) },
    { size: sideOpen.value ? sideW.value : 0, min: cssSize('--sidebar-min', 220) },
  ])
  return { aux, side }
})
// La derecha tiene dos vistas apiladas: la regla abierta arriba y las salidas del sumidero abajo. Abiertas las dos, se
// reparten el alto. El candado y la arena no van acá: son íconos del pie, siempre a la vista.
const ruleOpen = ref(true)
const labOpen = ref(readSize('ariete.lab-open', 1) !== 0)
const toggleLab = () => { labOpen.value = !labOpen.value; saveSize('ariete.lab-open', labOpen.value ? 1 : 0) }
const sideOpen = ref(readSize('ariete.side-open', 1) !== 0)
const sideW = ref(readSize('ariete.side-w', 300))
const auxResize = {
  label: 'Ancho del detalle y las salidas', sign: -1, defaultValue: 380,
  min: () => cssSize('--sidebar-min', 220), max: () => viewportW.value - cssSize('--editor-min', 420) - shown.value.side,
  get: () => shown.value.aux,
  set: (v) => { if (!v) auxOpen.value = false; else { auxOpen.value = true; auxW.value = v } },
  reopen: () => auxW.value,
  commit: (v) => { saveSize('ariete.aux-open', v ? 1 : 0); if (v) saveSize('ariete.aux-w', auxW.value) },
}
const sideResize = {
  label: 'Ancho de las reglas', defaultValue: 300,
  min: () => cssSize('--sidebar-min', 220), max: () => viewportW.value - cssSize('--editor-min', 420) - shown.value.aux,
  get: () => shown.value.side,
  set: (v) => { if (!v) sideOpen.value = false; else { sideOpen.value = true; sideW.value = v } },
  reopen: () => sideW.value,
  commit: (v) => { saveSize('ariete.side-open', v ? 1 : 0); if (v) saveSize('ariete.side-w', sideW.value) },
}
const panelOpen = ref(readSize('ariete.panel-open', 1) !== 0)
const panelH = ref(readSize('ariete.panel-h', 200))
const panelResize = {
  label: 'Alto de la actividad', axis: 'y', sign: -1, defaultValue: 200,
  min: () => cssSize('--panel-min', 124), max: () => window.innerHeight - 260,
  get: () => (panelOpen.value ? panelH.value : 0),
  set: (v) => { if (!v) panelOpen.value = false; else { panelOpen.value = true; panelH.value = v } },
  reopen: () => panelH.value,
  commit: (v) => { saveSize('ariete.panel-open', v ? 1 : 0); if (v) saveSize('ariete.panel-h', panelH.value) },
}
const layoutVars = computed(() => ({ '--sidebar-w': `${shown.value.side}px`, '--auxiliarybar-w': `${shown.value.aux}px`, '--panel-h': `${panelOpen.value ? panelH.value : 0}px` }))
const toggleAux = () => { auxOpen.value = !shown.value.aux; saveSize('ariete.aux-open', auxOpen.value ? 1 : 0) }
const toggleSide = () => { sideOpen.value = !shown.value.side; saveSize('ariete.side-open', sideOpen.value ? 1 : 0) }
const togglePanel = () => { panelOpen.value = !panelOpen.value; saveSize('ariete.panel-open', panelOpen.value ? 1 : 0) }
const onResize = () => { viewportW.value = window.innerWidth }

const themeToggle = ref(null)
let themeBinding = null
let ticker = null
onMounted(() => {
  window.addEventListener('resize', onResize)
  window.addEventListener('popstate', readRoute)
  window.addEventListener('hashchange', readRoute)
  readRoute()
  if (themeToggle.value) themeBinding = bindThemeToggle(themeToggle.value)
  connect()
  ticker = setInterval(() => { now.value = Date.now() }, 1000)
})
onBeforeUnmount(() => {
  source?.close()
  clearInterval(ticker)
  window.removeEventListener('resize', onResize)
  window.removeEventListener('popstate', readRoute)
  window.removeEventListener('hashchange', readRoute)
  themeBinding?.destroy?.()
})
</script>

<template>
  <div class="workbench" :style="layoutVars">
    <div v-if="lock && (!lock.sealed || stale)" class="banner lock-banner" :class="!lock.sealed ? 'bad' : 'warn'" role="alert">
      <span class="ui-icon" :data-icon="lock.sealed ? 'clock' : 'unlock'" aria-hidden="true"></span>
      <b v-if="!lock.sealed">El candado está abierto: no corre ninguna prueba, y una en curso se detiene.</b>
      <b v-else>La última medición del candado es de {{ ago(ageSeconds) }}: lo que se ve puede estar viejo.</b>
      <span v-if="!lock.sealed" class="lock-banner-why">Falla: {{ failing.map((c) => c.name).join(' · ') }}</span>
    </div>

    <nav v-show="shown.side" class="sidebar" aria-label="Las reglas">
      <div class="rsz rsz-edge-right" v-resize="sideResize"></div>
      <div class="region-head">
        <span>Reglas</span>
      </div>
      <div class="region-body">
        <div class="row" :aria-selected="view === 'campaign'" role="link" tabindex="0" @click="go({ v: 'campaign' })" @keydown.enter="go({ v: 'campaign' })">
          <span>Última campaña</span>
          <span v-if="campaign" class="row-meta">{{ when(campaign.started) }}</span>
        </div>
        <div v-if="!rules" class="empty-note">Leyendo el catálogo…</div>
        <div v-else-if="rules.error" class="empty-note bad-text">El catálogo no carga: {{ rules.error }}</div>
        <template v-else>
          <div class="row" :aria-selected="view === 'rules' && !family" role="link" tabindex="0" @click="pickFamily('')" @keydown.enter="pickFamily('')">
            <span>Todas las reglas</span>
            <span class="row-meta">{{ ruleCounts.total }}</span>
          </div>
          <div class="aux-section">Familias</div>
          <div v-for="f in families" :key="f.family" class="row family-row" :class="familyMark(f).tone" :aria-selected="view === 'rules' && family === f.family"
            role="link" tabindex="0" @click="pickFamily(f.family)" @keydown.enter="pickFamily(f.family)">
            <span class="ui-icon verdict-icon" :data-icon="familyMark(f).icon" role="img" :aria-label="familyMark(f).label"></span>
            <span>{{ familyName(f.family) }}</span>
            <span class="row-meta" :class="{ 'family-broken': f.broken }" :title="f.broken ? `${f.broken} de ${f.total} ${f.broken === 1 ? 'regla rota' : 'reglas rotas'}` : `${f.total} ${f.total === 1 ? 'regla' : 'reglas'}`">{{ f.broken ? `${f.broken}/${f.total}` : f.total }}</span>
          </div>
        </template>
      </div>
    </nav>

    <main v-if="view === 'rules'" class="editor" aria-label="Las reglas de una familia">
      <div class="region-head">
        <span>{{ family ? familyName(family) : 'Todas las reglas' }}</span>
        <span v-if="rules" class="summary">
          <span v-if="tableCounts.broken" class="badge badge-xs badge-destructive">{{ tableCounts.broken }} {{ tableCounts.broken === 1 ? 'rota' : 'rotas' }}</span>
          <span v-if="tableCounts.holds" class="badge badge-xs badge-outline">{{ tableCounts.holds }} {{ tableCounts.holds === 1 ? 'aguanta' : 'aguantan' }}</span>
          <span v-if="tableCounts.unclear" class="badge badge-xs badge-warn">{{ tableCounts.unclear }} sin confirmar</span>
          <span v-if="tableCounts.never" class="badge badge-xs badge-secondary">{{ tableCounts.never }} sin correr</span>
        </span>
      </div>
      <div class="region-body">
        <div v-if="!rules" class="empty-note">Leyendo el catálogo…</div>
        <div v-else-if="!tableRules.length" class="empty-note">No hay reglas en esta familia.</div>
        <table v-else class="table rules-table">
          <thead>
            <tr>
              <th class="col-mark"><span class="sr-only">Veredicto</span></th>
              <th>Regla</th>
              <th v-if="!family">Familia</th>
              <th>Severidad</th>
              <th>Última corrida</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in tableRules" :key="r.id" :class="lastMark(r).tone" :aria-selected="selected === r.id" tabindex="0"
              @click="pick(r.id)" @keydown.enter="pick(r.id)">
              <td class="col-mark"><span class="ui-icon verdict-icon" :data-icon="lastMark(r).icon" role="img" :aria-label="lastMark(r).label"></span></td>
              <td class="col-rule"><div class="rule-cell-title">{{ r.title }}</div><div class="rule-cell-why">{{ r.last?.why || 'todavía no corrió' }}</div></td>
              <td v-if="!family" class="nowrap">{{ familyName(r.family) }}</td>
              <td class="nowrap">{{ SEVERITY[r.severity] || r.severity }}</td>
              <td class="num">{{ r.last ? when(r.last.at) : '—' }}<span v-if="CHANGE[r.last?.change]" class="badge badge-xs change-badge" :class="r.last.change === 'broke' ? 'badge-destructive' : 'badge-outline'">{{ CHANGE[r.last.change] }}</span></td>
            </tr>
          </tbody>
        </table>
      </div>
    </main>

    <main v-else class="editor" aria-label="La campaña">
      <div class="region-head">
        <span>Campaña<template v-if="campaign"> · {{ when(campaign.started) }}</template></span>
        <span v-if="campaign" class="summary">
          <span v-if="campaignCounts.broken" class="badge badge-xs badge-destructive">{{ campaignCounts.broken }} {{ campaignCounts.broken === 1 ? 'rota' : 'rotas' }}</span>
          <span v-if="campaignCounts.holds" class="badge badge-xs badge-outline">{{ campaignCounts.holds }} {{ campaignCounts.holds === 1 ? 'aguanta' : 'aguantan' }}</span>
          <span v-if="campaignCounts.unclear" class="badge badge-xs badge-warn">{{ campaignCounts.unclear }} sin confirmar</span>
          <span v-if="campaign.done && campaignCounts.inconclusive" class="badge badge-xs badge-secondary">{{ campaignCounts.inconclusive }} sin decidir</span>
        </span>
      </div>
      <div class="region-body">
        <div v-if="!campaign" class="empty-note">Todavía no corrió ninguna campaña. Cuando Claude corra una, se ve acá prueba por prueba.</div>
        <template v-else>
          <section class="campaign-head" :title="[campaign.arena_ref && `la arena: legacy-application de main ${campaign.arena_ref}, modo ${campaign.arena_env}`, campaign.backend_ref && `el backend local: ${campaign.backend_ref}`].filter(Boolean).join('\n')">
            <div class="campaign-what">
              <template v-if="running">Corriendo {{ probes.length }} {{ probes.length === 1 ? 'prueba' : 'pruebas' }}, de a una.</template>
              <template v-else>{{ probes.length }} {{ probes.length === 1 ? 'prueba' : 'pruebas' }} · terminada {{ when(campaign.ended) }}</template>
            </div>
            <div v-if="campaign.stopped" class="campaign-stopped">Se frenó: {{ campaign.stopped }}</div>
          </section>
          <ol class="probes">
            <li v-for="p in probes" :key="p.id" class="probe pickable" :class="probeMark(p)?.tone" :aria-selected="selected === p.id"
              tabindex="0" @click="pick(p.id)" @keydown.enter="pick(p.id)">
              <div class="probe-top">
                <span class="ui-icon verdict-icon" :data-icon="probeMark(p)?.icon" role="img" :aria-label="probeMark(p)?.label"></span>
                <span class="probe-title">{{ p.title }}</span>
                <span v-if="ruleById[p.id]?.unclear && probeMark(p)?.tone === 'warn' && p.verdict !== 'inconclusive'" class="probe-verdict">sin confirmar</span>
                <span v-if="p.verdict === 'running'" class="probe-verdict">{{ p.phase ? PHASE[p.phase] : PROBE.running.label }}</span>
              </div>
              <div v-if="p.why" class="probe-why">{{ p.why }}</div>
              <div v-if="p.cleanup && p.cleanup !== 'ok'" class="probe-cleanup">Limpieza: {{ p.cleanup }}</div>
            </li>
          </ol>
        </template>
      </div>
    </main>

    <section v-show="panelOpen" class="panel" aria-label="La actividad">
      <div class="rsz rsz-edge-top" v-resize="panelResize"></div>
      <div class="region-head">
        <span>Actividad</span>
        <span class="count">{{ notes.length || '' }}</span>
      </div>
      <div class="region-body">
        <ol v-if="recentNotes.length" class="notes">
          <li v-for="(n, i) in recentNotes" :key="`${n.at}-${i}`" class="note" :class="LEVEL[n.level] || 'quiet'">
            <span class="note-time">{{ clock(n.at) }}</span>
            <span class="note-dot" aria-hidden="true"></span>
            <span class="note-text">{{ n.text }}</span>
          </li>
        </ol>
        <div v-else class="empty-note">{{ live ? 'Todavía no cambió nada.' : 'Esperando al servidor…' }}</div>
      </div>
    </section>

    <aside v-show="shown.aux" class="auxiliarybar" aria-label="El detalle, las preguntas y las salidas">
      <div class="rsz rsz-edge-left" v-resize="auxResize"></div>
      <section class="view" :class="{ open: !!selected && ruleOpen }">
        <div class="region-head">
          <button type="button" class="view-tog" :aria-expanded="!!selected && ruleOpen" :disabled="!selected" @click="ruleOpen = !ruleOpen">
            <span class="ui-icon" data-icon="chevron" aria-hidden="true"></span>
            <span>Regla<template v-if="!selected"> · tocá una para verla</template></span>
          </button>
          <button v-if="selected" type="button" class="region-action" title="Cerrar la regla" aria-label="Cerrar la regla" @click="go({ rule: null })"><span class="ui-icon" data-icon="close" aria-hidden="true"></span></button>
        </div>
        <div v-if="selected && ruleOpen" class="region-body detail-body">
          <div v-if="ruleError" class="empty-note bad-text">{{ ruleError }}</div>
          <div v-else-if="!ruleDetail" class="empty-note">Leyendo la regla…</div>
          <template v-else>
            <section class="detail-head">
              <div class="rule-title">{{ ruleDetail.rule.title }}</div>
              <div class="probe-tags">{{ FAMILY[ruleDetail.rule.family] || ruleDetail.rule.family }} · {{ SEVERITY[ruleDetail.rule.severity] || ruleDetail.rule.severity }} · contra {{ target(ruleDetail.rule) }}<template v-if="ruleDetail.rule.finding"> · {{ ruleDetail.rule.finding }}</template></div>
              <div class="rule-text">{{ ruleDetail.rule.rule }}</div>
              <div v-if="ruleById[selected]?.unclear" class="unclear-note warn">
                <span class="ui-icon" data-icon="comment" aria-hidden="true"></span>
                <span><b>Regla sin confirmar.</b> {{ ruleById[selected].unclear.question }}<template v-if="ruleById[selected].unclear.ask"> Preguntarle a {{ ruleById[selected].unclear.ask }}.</template> El veredicto es un aviso hasta que se conteste.</span>
              </div>
            </section>
            <div class="aux-section">Última corrida</div>
            <div v-if="!history.length" class="empty-note">Todavía no corrió. Cuando Claude la corra, queda acá con su evidencia.</div>
            <section v-else class="detail-last" :class="markOf(history[0].verdict, ruleById[selected]?.unclear)?.tone">
              <div class="probe-top">
                <span class="ui-icon verdict-icon" :data-icon="PROBE[history[0].verdict]?.icon" aria-hidden="true"></span>
                <span class="probe-verdict">{{ markOf(history[0].verdict, ruleById[selected]?.unclear)?.label }}</span>
                <span v-if="CHANGE[history[0].change]" class="badge badge-xs" :class="history[0].change === 'broke' ? 'badge-destructive' : 'badge-outline'">{{ CHANGE[history[0].change] }}</span>
                <span class="probe-tags">{{ when(history[0].at) }}<template v-if="history[0].ms"> · {{ seconds(history[0].ms) }}</template></span>
              </div>
              <div v-if="history[0].why" class="probe-why">{{ history[0].why }}</div>
              <div v-if="history[0].attempts?.length && history[0].attempts[0].body" class="probe-body"><span class="probe-label">respondió {{ statuses(history[0]) }}:</span> {{ history[0].attempts[0].body }}</div>
              <div v-if="history[0].cleanup && history[0].cleanup !== 'ok'" class="probe-cleanup">Limpieza: {{ history[0].cleanup }}</div>
              <div v-if="history[0].ref" class="probe-tags">contra {{ history[0].ref }}</div>
            </section>
            <div class="aux-section">De dónde sale</div>
            <ul class="probe-sources detail-pad">
              <li v-for="src in ruleDetail.rule.source" :key="src">{{ src }}</li>
              <li>{{ ruleDetail.rule.file }}</li>
            </ul>
            <div class="aux-section">Historia <span class="count">{{ history.length || '' }}</span></div>
            <ol class="runs">
              <li v-for="h in history" :key="h.campaign" class="run-row" :class="markOf(h.verdict, ruleById[selected]?.unclear)?.tone" :title="h.why">
                <span class="ui-icon verdict-icon" :data-icon="PROBE[h.verdict]?.icon" aria-hidden="true"></span>
                <span class="run-when">{{ when(h.at) }}</span>
                <span class="run-what">{{ PROBE[h.verdict]?.label }}</span>
                <span v-if="CHANGE[h.change]" class="badge badge-xs" :class="h.change === 'broke' ? 'badge-destructive' : 'badge-outline'">{{ CHANGE[h.change] }}</span>
              </li>
            </ol>
          </template>
        </div>
      </section>
      <section class="view" :class="{ open: questionsOpen }">
        <div class="region-head">
          <button type="button" class="view-tog" :aria-expanded="questionsOpen" @click="toggleQuestions">
            <span class="ui-icon" data-icon="chevron" aria-hidden="true"></span>
            <span>Preguntas</span>
          </button>
          <span v-if="openQuestions" class="count" :title="`${openQuestions} sin contestar`">{{ openQuestions }}</span>
        </div>
        <div v-if="questionsOpen" class="region-body aux-body">
          <div v-if="!rules" class="empty-note">Leyendo el catálogo…</div>
          <div v-else-if="!questions.length" class="empty-note">No hay preguntas de negocio pendientes.</div>
          <ul v-else class="questions">
            <li v-for="q in questions" :key="q.id" class="question" :class="q.status === 'open' ? 'warn' : 'ok'">
              <span class="ui-icon verdict-icon" :data-icon="q.status === 'open' ? 'comment' : 'check'" role="img" :aria-label="q.status === 'open' ? 'sin contestar' : 'contestada'"></span>
              <div class="question-text">
                <div class="question-ask">{{ q.question }}</div>
                <div v-if="q.status === 'answered'" class="question-answer">{{ q.answer }} <span class="question-meta">· {{ q.by }}, {{ q.answered }}</span></div>
                <template v-else>
                  <div v-if="q.context" class="question-context">{{ q.context }}</div>
                  <div v-if="q.ask" class="question-meta">Preguntarle a {{ q.ask }}</div>
                </template>
                <div v-if="q.probes?.length" class="question-probes">
                  <a v-for="id in q.probes" :key="id" href="#" @click.prevent="pick(id)">{{ probeTitle(id) }}</a>
                </div>
              </div>
            </li>
          </ul>
        </div>
      </section>
      <section class="view" :class="{ open: labOpen }">
        <div class="region-head">
          <button type="button" class="view-tog" :aria-expanded="labOpen" @click="toggleLab">
            <span class="ui-icon" data-icon="chevron" aria-hidden="true"></span>
            <span>Salidas · última hora</span>
          </button>
          <span v-if="outbound.length" class="count">{{ outbound.length }}</span>
        </div>
        <div v-if="labOpen" class="region-body aux-body">
          <div v-if="!egress" class="empty-note">Leyendo el sumidero…</div>
          <div v-else-if="egress.error" class="empty-note bad-text">{{ egress.error }}</div>
          <template v-else>
            <div v-if="!outbound.length" class="empty-note">Nada intentó salir de la Mac en la última hora.</div>
            <ul class="dests">
              <li v-for="d in outbound" :key="d.host" class="dest" :class="VERDICT[d.verdict]?.tone">
                <span class="ui-icon verdict-icon" :data-icon="VERDICT[d.verdict]?.icon" aria-hidden="true"></span>
                <div class="dest-text">
                  <div class="dest-host">{{ d.host }}</div>
                  <div class="dest-meta">
                    {{ VERDICT[d.verdict]?.label }} · {{ d.count }} {{ d.count === 1 ? 'vez' : 'veces' }}<template v-if="d.trapped"> · {{ d.trapped }} {{ d.trapped === 1 ? 'conexión cortada' : 'conexiones cortadas' }}</template>
                  </div>
                  <div v-if="d.why" class="dest-why">{{ d.why }}</div>
                </div>
              </li>
            </ul>
          </template>
        </div>
      </section>
    </aside>

    <footer class="statusbar">
      <span class="status-item" :class="live ? 'ok' : 'bad'" :title="live ? 'En vivo' : ''"><span class="dot" aria-hidden="true"></span><template v-if="!live">sin conexión con el servidor; reintentando</template><span v-else class="sr-only">en vivo</span></span>
      <div v-if="lock" class="lab-strip" role="group" aria-label="El laboratorio">
        <span v-for="chip in labChips" :key="chip.key" class="lab-chip" :class="[chip.tone, { lead: chip.lead }]" tabindex="0" role="img"
          :aria-label="chip.title + '. ' + chip.lines.join('. ')"
          @mouseenter="showTip($event, chip.key)" @mouseleave="hideTip" @focus="showTip($event, chip.key)" @blur="hideTip">
          <span class="ui-icon" :data-icon="chip.icon" aria-hidden="true"></span><span v-if="chip.tag" class="lab-tag">{{ chip.tag }}</span>
        </span>
      </div>
      <span v-if="running" class="status-item muted">campaña en curso</span>
      <div class="layout-controls" role="group" aria-label="Tema y regiones visibles">
        <button ref="themeToggle" type="button" class="region-action theme-toggle"><span class="ui-icon" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="!!shown.side" title="Mostrar u ocultar las reglas" aria-label="Mostrar u ocultar las reglas" @click="toggleSide"><span class="ui-icon" data-icon="sidebar" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="panelOpen" title="Mostrar u ocultar la actividad" aria-label="Mostrar u ocultar la actividad" @click="togglePanel"><span class="ui-icon" data-icon="console" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="!!shown.aux" title="Mostrar u ocultar el detalle y las salidas" aria-label="Mostrar u ocultar el detalle y las salidas" @click="toggleAux"><span class="ui-icon" data-icon="detail" aria-hidden="true"></span></button>
      </div>
    </footer>
    <div v-if="tipChip" class="lab-tip" :class="tipChip.tone" :style="{ left: `${tip.x}px` }" role="tooltip">
      <div class="lab-tip-title">{{ tipChip.title }}</div>
      <div v-for="(line, n) in tipChip.lines" :key="n" class="lab-tip-line" :class="{ fix: line.startsWith('Se arregla') }">{{ line }}</div>
    </div>
  </div>
</template>
