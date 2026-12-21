<!--
  Ariete: el banco de pruebas de seguridad, sólo contra el laboratorio local sellado.

  La pantalla no tiene botones de trabajo (Miguel, 2026-12-20: «que no tenga interacción mía; que se vea cómo lo estás
  procesando»). Lo maneja Claude por `bin/ariete`; esto sólo cuenta, en vivo por SSE (/api/events), lo que pasa:
  - al centro, el candado: las cinco condiciones del laboratorio, que se miden cada 3 s;
  - a la derecha, lo que el sumidero vio salir del backend en la última hora;
  - abajo, la actividad: lo que cambió desde que arrancó el servidor.
  Fase 0: todavía no hay pruebas (tablero/tasks/ariete/task.md).
-->
<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { readSize, saveSize, fitRegions, cssSize, vResize, bindThemeToggle } from './workbench.js'

// ---- lo que llega del servidor ----
const lock = ref(null)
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
const auxW = ref(readSize('ariete.aux-w', 340))
const shown = computed(() => {
  const [aux] = fitRegions(viewportW.value - cssSize('--editor-min', 420), [
    { size: auxOpen.value ? auxW.value : 0, min: cssSize('--sidebar-min', 220) },
  ])
  return { aux }
})
const auxResize = {
  label: 'Ancho de las salidas', sign: -1, defaultValue: 340,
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
    <main class="editor" aria-label="El candado del laboratorio">
      <div class="region-head">
        <span>Candado del laboratorio</span>
        <span v-if="lock" class="badge badge-xs" :class="lock.sealed ? 'badge-outline' : 'badge-destructive'">{{ okCount }} de {{ lock.checks.length }}</span>
      </div>
      <div class="region-body">
        <div v-if="!lock" class="empty-note">Midiendo el laboratorio…</div>
        <template v-else>
          <section class="lock-hero" :class="stale ? 'warn' : lock.sealed ? 'ok' : 'bad'">
            <span class="ui-icon lock-icon" :data-icon="lock.sealed ? 'lock' : 'unlock'" aria-hidden="true"></span>
            <div>
              <div class="lock-title">{{ lock.sealed ? 'Cerrado: el laboratorio está sellado' : 'Abierto: Ariete no corre nada' }}</div>
              <div class="lock-sub">
                <template v-if="stale">La última medición es de {{ ago(ageSeconds) }}: el servidor dejó de medir y esto puede estar viejo.</template>
                <template v-else-if="lock.sealed">Nada del backend local puede salir de la Mac. Medido {{ ago(ageSeconds) }}; se mide cada 3 s.</template>
                <template v-else>Hasta que se arregle lo marcado, ninguna prueba arranca y una en curso se detiene. Medido {{ ago(ageSeconds) }}.</template>
              </div>
            </div>
          </section>
          <ol class="checks">
            <li v-for="c in lock.checks" :key="c.id" class="check" :class="c.ok ? 'ok' : 'bad'">
              <span class="check-mark" :aria-label="c.ok ? 'bien' : 'falla'">{{ c.ok ? '✓' : '✗' }}</span>
              <span class="ui-icon check-icon" :data-icon="CHECK_ICON[c.id] || 'shield'" aria-hidden="true"></span>
              <div class="check-text">
                <div class="check-name">{{ c.name }}</div>
                <div class="check-detail">{{ c.detail }}</div>
                <div v-if="!c.ok && c.fix" class="check-fix"><span class="check-fix-label">Se arregla con</span> <code>{{ c.fix }}</code></div>
              </div>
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

    <aside v-show="shown.aux" class="auxiliarybar" aria-label="Lo que intentó salir">
      <div class="rsz rsz-edge-left" v-resize="auxResize"></div>
      <div class="region-head">
        <span>Salidas · última hora</span>
        <span class="count" :title="`${outbound.length} destinos fuera de la Mac`">{{ outbound.length || '' }}</span>
      </div>
      <div class="region-body">
        <div v-if="!egress" class="empty-note">Leyendo el sumidero…</div>
        <div v-else-if="egress.error" class="empty-note bad-text">{{ egress.error }}</div>
        <template v-else>
          <div v-if="!outbound.length" class="empty-note">Nada del backend intentó salir de la Mac en la última hora.</div>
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
      <span class="status-item muted">fase 0: todavía sin pruebas</span>
      <div class="layout-controls" role="group" aria-label="Tema y regiones visibles">
        <button ref="themeToggle" type="button" class="region-action theme-toggle"><span class="ui-icon" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="panelOpen" title="Mostrar u ocultar la actividad" aria-label="Mostrar u ocultar la actividad" @click="togglePanel"><span class="ui-icon" data-icon="console" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="!!shown.aux" title="Mostrar u ocultar las salidas" aria-label="Mostrar u ocultar las salidas" @click="toggleAux"><span class="ui-icon" data-icon="detail" aria-hidden="true"></span></button>
      </div>
    </footer>
  </div>
</template>
