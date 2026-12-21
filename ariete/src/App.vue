<!--
  Ariete: el banco de pruebas de seguridad, sólo contra el laboratorio local sellado.

  La pantalla no tiene botones de trabajo (Miguel, 2026-12-20: «que no tenga interacción mía; que se vea cómo lo estás
  procesando»). Lo maneja Claude por `bin/ariete`; esto sólo cuenta, en vivo por SSE (/api/events), lo que pasa:
  - al centro, la campaña: cada prueba con su regla, su fase mientras corre y, al terminar, su veredicto y la evidencia;
  - a la derecha, el candado en corto (las cinco condiciones, cada 3 s), la arena (legacy-application de main en la red
    sin salida) y lo que el sumidero vio salir en la última hora;
  - abajo, la actividad: lo que cambió desde que arrancó el servidor, también lo que va diciendo la consola.
-->
<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { readSize, saveSize, fitRegions, cssSize, vResize, bindThemeToggle } from './workbench.js'

// ---- lo que llega del servidor ----
const lock = ref(null)
const arena = ref(null)
const campaign = ref(null)
const egress = ref(null)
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
  const [aux] = fitRegions(viewportW.value - cssSize('--editor-min', 420), [
    { size: auxOpen.value ? auxW.value : 0, min: cssSize('--sidebar-min', 220) },
  ])
  return { aux }
})
const auxResize = {
  label: 'Ancho del laboratorio', sign: -1, defaultValue: 360,
  min: () => cssSize('--sidebar-min', 220), max: () => viewportW.value - cssSize('--editor-min', 420),
  get: () => shown.value.aux,
  set: (v) => { if (!v) auxOpen.value = false; else { auxOpen.value = true; auxW.value = v } },
  reopen: () => auxW.value,
  commit: (v) => { saveSize('ariete.aux-open', v ? 1 : 0); if (v) saveSize('ariete.aux-w', auxW.value) },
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
const layoutVars = computed(() => ({ '--auxiliarybar-w': `${shown.value.aux}px`, '--panel-h': `${panelOpen.value ? panelH.value : 0}px` }))
const toggleAux = () => { auxOpen.value = !shown.value.aux; saveSize('ariete.aux-open', auxOpen.value ? 1 : 0) }
const togglePanel = () => { panelOpen.value = !panelOpen.value; saveSize('ariete.panel-open', panelOpen.value ? 1 : 0) }
const onResize = () => { viewportW.value = window.innerWidth }

const themeToggle = ref(null)
let themeBinding = null
let ticker = null
onMounted(() => {
  window.addEventListener('resize', onResize)
  if (themeToggle.value) themeBinding = bindThemeToggle(themeToggle.value)
  connect()
  ticker = setInterval(() => { now.value = Date.now() }, 1000)
})
onBeforeUnmount(() => {
  source?.close()
  clearInterval(ticker)
  window.removeEventListener('resize', onResize)
  themeBinding?.destroy?.()
})
</script>

<template>
  <div class="workbench" :style="layoutVars">
    <main class="editor" aria-label="La campaña">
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
        <button type="button" class="region-action" :aria-pressed="panelOpen" title="Mostrar u ocultar la actividad" aria-label="Mostrar u ocultar la actividad" @click="togglePanel"><span class="ui-icon" data-icon="console" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="!!shown.aux" title="Mostrar u ocultar el laboratorio" aria-label="Mostrar u ocultar el laboratorio" @click="toggleAux"><span class="ui-icon" data-icon="detail" aria-hidden="true"></span></button>
      </div>
    </footer>
  </div>
</template>
