<!--
  Ariete: el banco de pruebas de seguridad, sólo contra el laboratorio local sellado.

  La pantalla no tiene botones de trabajo (Miguel, 2026-12-20: «que no tenga interacción mía; que se vea cómo lo estás
  procesando»). Lo maneja Claude por `bin/ariete`; esto sólo cuenta, en vivo por SSE (/api/events), lo que pasa:
  - a la izquierda, las reglas de negocio que se ponen a prueba (el catálogo, por familia), cada una con su último
    veredicto. Tocar una no corre nada: el centro pasa a su historia (#/rule/<id>), y «Campaña» vuelve;
  - al centro, la campaña: cada prueba con su regla, su fase mientras corre y, al terminar, su veredicto y la evidencia;
  - a la derecha, el candado en corto (las cinco condiciones, cada 3 s), la arena (legacy-application de main en la red
    sin salida) y lo que el sumidero vio salir en la última hora;
  - abajo, la actividad: lo que cambió desde que arrancó el servidor, también lo que va diciendo la consola.
-->
<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { readSize, saveSize, fitRegions, cssSize, vResize, bindThemeToggle, readHashRoute, hashRoute, setRoute } from './workbench.js'

// ---- lo que llega del servidor ----
const lock = ref(null)
const arena = ref(null)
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
const CHECK_ICON = { target: 'local', sink: 'shield', backend: 'server', mimic: 'box', database: 'folder' }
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
const PROBE = {
  broken: { mark: '✗', label: 'rota', tone: 'bad' },
  holds: { mark: '✓', label: 'aguanta', tone: 'ok' },
  inconclusive: { mark: '⚠', label: 'sin decidir', tone: 'warn' },
  running: { mark: '…', label: 'corriendo', tone: 'run' },
  pending: { mark: '·', label: 'en fila', tone: 'quiet' },
}
const PHASE = { setup: 'preparando', attempt: 'atacando', measure: 'midiendo', cleanup: 'limpiando' }
const SEVERITY = { critical: 'crítica', high: 'alta', medium: 'media', low: 'baja' }
const FAMILY = { auth: 'autenticación', idempotency: 'idempotencia', signature: 'firma', secrets: 'secretos', money: 'plata', 'hard-rules': 'reglas duras', states: 'estados', limits: 'límites' }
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

// ---- las reglas: el catálogo a la izquierda y la historia de una al centro ----
// La regla elegida vive en la URL (#/rule/<id>): atrás vuelve a la anterior o a la campaña.
const selected = ref(null)
const ruleDetail = ref(null)
const ruleError = ref('')
function readRoute() {
  const { parts } = readHashRoute()
  selected.value = parts[0] === 'rule' && parts[1] ? parts[1] : null
  if (selected.value) loadRule(selected.value)
  else ruleDetail.value = null
}
function pick(id) {
  setRoute(id ? hashRoute(['rule', id]) : hashRoute([]), { push: true })
  readRoute()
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
// Por familia, en el orden del plan; dentro de cada una, primero las rotas y después por severidad.
const FAMILY_ORDER = ['auth', 'idempotency', 'signature', 'hard-rules', 'states', 'limits', 'money', 'secrets']
const SEVERITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3 }
const VERDICT_ORDER = { broken: 0, inconclusive: 1, holds: 2 }
const ruleGroups = computed(() => {
  const by = {}
  for (const r of rules.value?.rules || []) (by[r.family] ||= []).push(r)
  const fams = Object.keys(by).sort((a, b) => (FAMILY_ORDER.indexOf(a) + 1 || 99) - (FAMILY_ORDER.indexOf(b) + 1 || 99))
  return fams.map((f) => ({
    family: f,
    rules: by[f].sort((a, b) => (VERDICT_ORDER[a.last?.verdict] ?? 3) - (VERDICT_ORDER[b.last?.verdict] ?? 3)
      || (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9) || a.title.localeCompare(b.title)),
  }))
})
const ruleCounts = computed(() => {
  const n = { broken: 0, holds: 0, never: 0 }
  for (const r of rules.value?.rules || []) {
    if (!r.last) n.never++
    else if (r.last.verdict === 'broken') n.broken++
    else if (r.last.verdict === 'holds') n.holds++
  }
  return n
})
const lastMark = (r) => (r.last ? PROBE[r.last.verdict] : NEVER)
const NEVER = { mark: '○', label: 'sin correr', tone: 'quiet' }
const CHANGE = { fixed: 'arreglada', broke: 'se rompió', changed: 'cambió' }
const history = computed(() => ruleDetail.value?.history || [])
const runStatuses = (r) => statuses(r)

// ---- el sumidero ----
const VERDICT = {
  blocked: { mark: '✗', label: 'atajado', tone: 'bad' },
  new: { mark: '⚠', label: 'nuevo', tone: 'warn' },
  known: { mark: '✓', label: 'conocido', tone: 'ok' },
  lookup: { mark: '·', label: 'sólo consulta', tone: 'quiet' },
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
const auxW = ref(readSize('ariete.aux-w', 360))
const shown = computed(() => {
  // En orden de sacrificio: si la ventana no alcanza, se pliega primero el laboratorio y después las reglas.
  const [aux, side] = fitRegions(viewportW.value - cssSize('--editor-min', 420), [
    { size: auxOpen.value ? auxW.value : 0, min: cssSize('--sidebar-min', 220) },
    { size: sideOpen.value ? sideW.value : 0, min: cssSize('--sidebar-min', 220) },
  ])
  return { aux, side }
})
const sideOpen = ref(readSize('ariete.side-open', 1) !== 0)
const sideW = ref(readSize('ariete.side-w', 300))
const auxResize = {
  label: 'Ancho del laboratorio', sign: -1, defaultValue: 360,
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
    <nav v-show="shown.side" class="sidebar" aria-label="Las reglas">
      <div class="rsz rsz-edge-right" v-resize="sideResize"></div>
      <div class="region-head">
        <span>Reglas</span>
        <span v-if="rules" class="summary">
          <span v-if="ruleCounts.broken" class="badge badge-xs badge-destructive">{{ ruleCounts.broken }} {{ ruleCounts.broken === 1 ? 'rota' : 'rotas' }}</span>
          <span v-if="ruleCounts.holds" class="badge badge-xs badge-outline">{{ ruleCounts.holds }} {{ ruleCounts.holds === 1 ? 'aguanta' : 'aguantan' }}</span>
        </span>
      </div>
      <div class="region-body">
        <div class="row" :aria-selected="!selected" role="link" tabindex="0" @click="pick(null)" @keydown.enter="pick(null)">
          <span class="ui-icon" data-icon="play" aria-hidden="true"></span><span>Última campaña</span>
          <span v-if="campaign" class="row-meta">{{ when(campaign.started) }}</span>
        </div>
        <div v-if="!rules" class="empty-note">Leyendo el catálogo…</div>
        <div v-else-if="rules.error" class="empty-note bad-text">El catálogo no carga: {{ rules.error }}</div>
        <template v-else>
          <section v-for="g in ruleGroups" :key="g.family" class="rule-group">
            <div class="aux-section">{{ FAMILY[g.family] || g.family }} <span class="count">{{ g.rules.length }}</span></div>
            <div v-for="r in g.rules" :key="r.id" class="row rule-row" :class="lastMark(r).tone" :aria-selected="selected === r.id"
              role="link" tabindex="0" :title="r.rule" @click="pick(r.id)" @keydown.enter="pick(r.id)">
              <b class="rule-mark" :aria-label="lastMark(r).label">{{ lastMark(r).mark }}</b>
              <span class="rule-name">{{ r.title }}</span>
            </div>
          </section>
        </template>
      </div>
    </nav>

    <main v-if="selected" class="editor" aria-label="La historia de una regla">
      <div class="region-head">
        <span>Regla · {{ ruleDetail?.rule?.id || selected }}</span>
        <button type="button" class="region-action" title="Volver a la campaña" aria-label="Volver a la campaña" @click="pick(null)"><span class="ui-icon" data-icon="close" aria-hidden="true"></span></button>
      </div>
      <div class="region-body">
        <div v-if="ruleError" class="empty-note bad-text">{{ ruleError }}</div>
        <div v-else-if="!ruleDetail" class="empty-note">Leyendo la regla…</div>
        <template v-else>
          <section class="campaign-head rule-head">
            <div class="rule-title">{{ ruleDetail.rule.title }}</div>
            <div class="probe-tags">{{ FAMILY[ruleDetail.rule.family] || ruleDetail.rule.family }} · {{ SEVERITY[ruleDetail.rule.severity] || ruleDetail.rule.severity }} · contra {{ target(ruleDetail.rule) }}<template v-if="ruleDetail.rule.finding"> · {{ ruleDetail.rule.finding }}</template></div>
            <div class="rule-text">{{ ruleDetail.rule.rule }}</div>
            <ul class="probe-sources">
              <li v-for="src in ruleDetail.rule.source" :key="src">{{ src }}</li>
            </ul>
            <div class="campaign-refs"><span>{{ ruleDetail.rule.file }}</span></div>
          </section>
          <div class="aux-section">Historia <span class="count">{{ history.length || '' }}</span></div>
          <div v-if="!history.length" class="empty-note">Todavía no corrió. Cuando Claude la corra, cada corrida queda acá con su veredicto.</div>
          <ol v-else class="probes">
            <li v-for="h in history" :key="h.campaign" class="probe" :class="PROBE[h.verdict]?.tone">
              <div class="probe-top">
                <span class="probe-mark" aria-hidden="true">{{ PROBE[h.verdict]?.mark }}</span>
                <span class="probe-verdict">{{ PROBE[h.verdict]?.label }}</span>
                <span v-if="CHANGE[h.change]" class="badge badge-xs" :class="h.change === 'broke' ? 'badge-destructive' : 'badge-outline'">{{ CHANGE[h.change] }}</span>
                <span class="probe-title">{{ when(h.at) }}</span>
                <span class="probe-tags">campaña {{ h.campaign }} · {{ h.selection }}<template v-if="h.ms"> · {{ seconds(h.ms) }}</template><template v-if="h.ref"> · {{ h.ref }}</template></span>
              </div>
              <div v-if="h.why" class="probe-why">{{ h.why }}</div>
              <div v-if="h.attempts?.length && h.attempts[0].body" class="probe-body"><span class="probe-label">respondió {{ runStatuses(h) }}:</span> {{ h.attempts[0].body }}</div>
              <div v-if="h.cleanup && h.cleanup !== 'ok'" class="probe-cleanup">Limpieza: {{ h.cleanup }}</div>
            </li>
          </ol>
        </template>
      </div>
    </main>

    <main v-else class="editor" aria-label="La campaña">
      <div class="region-head">
        <span>Campaña<template v-if="campaign"> · {{ when(campaign.started) }}</template></span>
        <span v-if="campaign" class="summary">
          <span v-if="campaign.summary.broken" class="badge badge-xs badge-destructive">{{ campaign.summary.broken }} {{ campaign.summary.broken === 1 ? 'rota' : 'rotas' }}</span>
          <span v-if="campaign.summary.holds" class="badge badge-xs badge-outline">{{ campaign.summary.holds }} {{ campaign.summary.holds === 1 ? 'aguanta' : 'aguantan' }}</span>
          <span v-if="campaign.done && campaign.summary.inconclusive" class="badge badge-xs badge-secondary">{{ campaign.summary.inconclusive }} sin decidir</span>
        </span>
      </div>
      <div class="region-body">
        <div v-if="!campaign" class="empty-note">Todavía no corrió ninguna campaña. Cuando Claude corra una, se ve acá prueba por prueba.</div>
        <template v-else>
          <section class="campaign-head">
            <div class="campaign-what">
              <template v-if="running">Corriendo {{ probes.length }} {{ probes.length === 1 ? 'prueba' : 'pruebas' }}, de a una, con el candado medido antes de cada una.</template>
              <template v-else>{{ probes.length }} {{ probes.length === 1 ? 'prueba' : 'pruebas' }}, terminada {{ when(campaign.ended) }}.</template>
            </div>
            <div class="campaign-refs">
              <span v-if="campaign.arena_ref">la arena: legacy-application de main {{ campaign.arena_ref }}, modo {{ campaign.arena_env }}</span>
              <span v-if="campaign.backend_ref">el backend local: {{ campaign.backend_ref }}</span>
            </div>
            <div v-if="campaign.stopped" class="campaign-stopped">Se frenó: {{ campaign.stopped }}</div>
          </section>
          <ol class="probes">
            <li v-for="p in probes" :key="p.id" class="probe" :class="PROBE[p.verdict]?.tone">
              <div class="probe-top">
                <span class="probe-mark" aria-hidden="true">{{ PROBE[p.verdict]?.mark }}</span>
                <span class="probe-verdict">{{ p.verdict === 'running' && p.phase ? PHASE[p.phase] : PROBE[p.verdict]?.label }}</span>
                <span class="probe-title">{{ p.title }}</span>
                <span class="probe-tags">{{ FAMILY[p.family] || p.family }} · {{ SEVERITY[p.severity] || p.severity }} · contra {{ target(p) }}<template v-if="p.ms"> · {{ seconds(p.ms) }}</template></span>
              </div>
              <div class="probe-rule">{{ p.rule }}</div>
              <div v-if="p.why" class="probe-why">{{ p.why }}</div>
              <div v-if="p.attempts?.length && p.attempts[0].body" class="probe-body"><span class="probe-label">respondió {{ statuses(p) }}:</span> {{ p.attempts[0].body }}</div>
              <div v-if="p.cleanup && p.cleanup !== 'ok'" class="probe-cleanup">Limpieza: {{ p.cleanup }}</div>
              <ul class="probe-sources">
                <li v-for="src in p.source" :key="src">{{ src }}</li>
              </ul>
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

    <aside v-show="shown.aux" class="auxiliarybar" aria-label="El laboratorio">
      <div class="rsz rsz-edge-left" v-resize="auxResize"></div>
      <div class="region-head">
        <span>Candado</span>
        <span v-if="lock" class="badge badge-xs" :class="lock.sealed ? 'badge-outline' : 'badge-destructive'">{{ okCount }} de {{ lock.checks.length }}</span>
      </div>
      <div class="region-body aux-body">
        <div v-if="!lock" class="empty-note">Midiendo el laboratorio…</div>
        <section v-else class="lock-hero" :class="stale ? 'warn' : lock.sealed ? 'ok' : 'bad'">
          <span class="ui-icon lock-icon" :data-icon="lock.sealed ? 'lock' : 'unlock'" aria-hidden="true"></span>
          <div>
            <div class="lock-title">{{ lock.sealed ? 'Cerrado' : 'Abierto: no corre nada' }}</div>
            <div class="lock-sub">
              <template v-if="stale">La última medición es de {{ ago(ageSeconds) }}: puede estar vieja.</template>
              <template v-else-if="lock.sealed">Nada del backend local puede salir de la Mac. Medido {{ ago(ageSeconds) }}.</template>
              <template v-else>Ninguna prueba arranca y una en curso se detiene. Medido {{ ago(ageSeconds) }}.</template>
            </div>
          </div>
        </section>
        <ol v-if="failing.length" class="checks">
          <li v-for="c in failing" :key="c.id" class="check bad">
            <span class="check-mark" aria-label="falla">✗</span>
            <div class="check-text">
              <div class="check-name">{{ c.name }}</div>
              <div class="check-detail">{{ c.detail }}</div>
            </div>
          </li>
        </ol>
        <ul v-else-if="lock" class="lock-list">
          <li v-for="c in lock.checks" :key="c.id" :title="c.detail"><span class="ui-icon check-icon" :data-icon="CHECK_ICON[c.id] || 'shield'" aria-hidden="true"></span>{{ c.name }}</li>
        </ul>

        <div class="aux-section">Arena</div>
        <div v-if="!arena" class="empty-note">Mirando la arena…</div>
        <section v-else class="arena" :class="arenaTone">
          <div class="arena-title"><span class="dot" aria-hidden="true"></span>{{ arena.sealed ? 'Arriba y sellada' : arena.up ? 'Arriba pero abierta' : 'Abajo' }}</div>
          <div class="arena-sub">
            <template v-if="arena.up">legacy-application de main {{ arena.ref }}, modo {{ arena.app_env }}, contra una copia de la base local, sin salida a internet.</template>
            <template v-else>Las pruebas contra legacy-application no corren hasta que se levante.</template>
          </div>
          <ol v-if="arena.up && arenaFailing.length" class="checks">
            <li v-for="c in arenaFailing" :key="c.id" class="check bad">
              <span class="check-mark" aria-label="falla">✗</span>
              <div class="check-text"><div class="check-name">{{ c.name }}</div><div class="check-detail">{{ c.detail }}</div></div>
            </li>
          </ol>
        </section>

        <div class="aux-section">Salidas · última hora <span class="count">{{ outbound.length || '' }}</span></div>
        <div v-if="!egress" class="empty-note">Leyendo el sumidero…</div>
        <div v-else-if="egress.error" class="empty-note bad-text">{{ egress.error }}</div>
        <template v-else>
          <div v-if="!outbound.length" class="empty-note">Nada intentó salir de la Mac en la última hora.</div>
          <ul class="dests">
            <li v-for="d in destinations" :key="d.host" class="dest" :class="VERDICT[d.verdict]?.tone">
              <span class="dest-mark" aria-hidden="true">{{ VERDICT[d.verdict]?.mark }}</span>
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
    </aside>

    <footer class="statusbar">
      <span class="status-item" :class="live ? 'ok' : 'bad'"><span class="dot" aria-hidden="true"></span>{{ live ? 'en vivo' : 'sin conexión con el servidor; reintentando' }}</span>
      <span v-if="lock" class="status-item">candado {{ lock.sealed ? 'cerrado' : 'abierto' }}</span>
      <span v-if="arena" class="status-item">arena {{ arena.sealed ? 'sellada' : arena.up ? 'abierta' : 'abajo' }}</span>
      <span v-if="campaign" class="status-item muted">{{ running ? 'campaña en curso' : `última campaña: ${campaign.summary.broken} rotas, ${campaign.summary.holds} aguantan` }}</span>
      <div class="layout-controls" role="group" aria-label="Tema y regiones visibles">
        <button ref="themeToggle" type="button" class="region-action theme-toggle"><span class="ui-icon" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="!!shown.side" title="Mostrar u ocultar las reglas" aria-label="Mostrar u ocultar las reglas" @click="toggleSide"><span class="ui-icon" data-icon="sidebar" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="panelOpen" title="Mostrar u ocultar la actividad" aria-label="Mostrar u ocultar la actividad" @click="togglePanel"><span class="ui-icon" data-icon="console" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="!!shown.aux" title="Mostrar u ocultar el laboratorio" aria-label="Mostrar u ocultar el laboratorio" @click="toggleAux"><span class="ui-icon" data-icon="detail" aria-hidden="true"></span></button>
      </div>
    </footer>
  </div>
</template>
