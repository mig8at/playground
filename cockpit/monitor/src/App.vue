<script setup>
/* Monitor: qué gasta CPU y memoria en la Mac, agrupado por herramienta. Lo mide Cockpit desde Rust
 * (src-tauri/src/monitor.rs) y lo sirve en esta misma dirección: /api/now (ahora) y /api/history?hours=N (hasta 24 h,
 * minuto a minuto, que sobreviven a cerrar Cockpit). A la izquierda la Mac entera, al centro lo que gasta, a la derecha el detalle de lo elegido.
 * Sólo se mira: no apaga nada. */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import Spark from './Spark.vue'
import RingCard from './RingCard.vue'
import { vResize, readSize, saveSize, fitRegions, cssSize, bindThemeToggle, readPref, savePref } from './workbench.js'

const now = ref(null)
const minutes = ref([])
const error = ref('')

async function api(path) {
  const r = await fetch(path, { cache: 'no-store' })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return r.json()
}
async function loadNow() {
  try { now.value = await api('/api/now'); error.value = '' } catch (e) { error.value = `Cockpit no contesta (${e.message})` }
}
async function loadHistory() {
  try { minutes.value = (await api(`/api/history?hours=${range.value}`)).minutes || [] } catch {}
  loadGuard()
}
// Lo que apagó solo el guardián de Cockpit (guard.rs): el resultado, para mirarlo; no hay nada que decidir.
const guard = ref({ enabled: true, actions: [] })
async function loadGuard() {
  try { guard.value = await api('/api/guard') } catch {}
}
const GUARD_KIND = { 'container-stop': 'contenedor detenido', 'server-stop': 'servidor apagado', 'app-stop': 'app de Cockpit apagada', 'panes-release': 'páginas soltadas', 'docker-stop': 'Docker cerrado', 'docker-restore': 'contenedores prendidos al volver Docker', 'wake-return': 'prendido al volver a la Mac' }
const guardActions = computed(() => (guard.value.actions || []).slice(0, 8))

// ---- el período de los gráficos: 1 h, 6 h o 24 h (Miguel, 2026-12-17: «ayer en la tarde la Mac iba lenta, ¿qué la
// cargaba?»). Cada gráfico tiene unos 60–96 tramos: 1 min, 5 min o 15 min, el promedio de los minutos de cada uno.
const RANGES = [
  { hours: 1, step: 1, label: 'La última hora', short: '1 h' },
  { hours: 6, step: 5, label: 'Las últimas 6 horas', short: '6 h' },
  { hours: 24, step: 15, label: 'Las últimas 24 horas', short: '24 h' },
]
const range = ref(Number(readPref('monitor.range', 1)) || 1)
const rangeDef = computed(() => RANGES.find((r) => r.hours === range.value) || RANGES[0])
function setRange(h) { range.value = h; savePref('monitor.range', h); hovered.value = -1; loadHistory() }
const slots = computed(() => {
  const { hours, step } = rangeDef.value
  const stepMs = step * 60_000
  const end = Math.floor(Date.now() / stepMs) * stepMs
  const n = Math.round((hours * 60) / step)
  const start = end - (n - 1) * stepMs
  const list = Array.from({ length: n }, (_, i) => ({ at: start + i * stepMs, minutes: [] }))
  for (const m of minutes.value) {
    const i = Math.floor((m.at - start) / stepMs)
    if (i >= 0 && i < n) list[i].minutes.push(m)
  }
  return list
})
const avg = (list, f) => (list.length ? list.reduce((t, m) => t + f(m), 0) / list.length : null)
const slotSeries = (f) => slots.value.map((s) => avg(s.minutes, f))
const hovered = ref(-1)
const hourMin = (ms) => new Date(ms).toLocaleString('es-CO', { weekday: range.value > 6 ? 'short' : undefined, hour: '2-digit', minute: '2-digit' })
// lo que más gastó: en el tramo que se mira (el mouse sobre el gráfico) o en todo el período
const topOf = (list, n = 3) => {
  const by = new Map()
  for (const m of list) for (const [name, [cpu, memMb]] of Object.entries(m.groups || {})) {
    const e = by.get(name) || { name, cpu: 0, mem_mb: 0 }
    e.cpu += cpu; e.mem_mb += memMb; by.set(name, e)
  }
  const k = Math.max(1, list.length)
  return [...by.values()].map((e) => ({ ...e, cpu: e.cpu / k, mem_mb: e.mem_mb / k })).sort((a, b) => b.cpu - a.cpu).slice(0, n)
}
const periodTop = computed(() => topOf(minutes.value))
const hoveredSlot = computed(() => (hovered.value >= 0 ? slots.value[hovered.value] : null))

// ---- formato ----
const nf1 = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 })
const nf0 = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 })
const pct = (v) => `${v >= 10 ? nf0.format(v) : nf1.format(v)} %`
const mem = (mb) => (mb >= 1024 ? `${nf1.format(mb / 1024)} GB` : `${nf0.format(mb)} MB`)
const clock = (ms) => (ms ? new Date(ms).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—')
// «hace»: 40 min, 3 h, 10 d
const ago = (ms) => {
  const m = Math.round(ms / 60000)
  if (m < 60) return `${m} min`
  const h = Math.round(m / 60)
  return h < 48 ? `${h} h` : `${Math.round(h / 24)} d`
}
const KIND = { app: 'Cockpit', tool: 'my-tools', repo: 'repo', mac: 'app', docker: 'Docker', system: 'macOS', other: '' }
const level = (fraction) => (fraction >= 0.85 ? 'bad' : fraction >= 0.6 ? 'warn' : '')

// ---- la Mac ----
const mac = computed(() => {
  const n = now.value
  if (!n) return null
  const capacity = Math.max(1, n.cores * 100)
  return {
    cpuShare: n.cpu / capacity,
    memShare: n.mem_total_gb ? n.mem_used_gb / n.mem_total_gb : 0,
    swapShare: n.swap_total_mb ? n.swap_used_mb / n.swap_total_mb : 0,
  }
})
const cpuSeries = computed(() => slotSeries((m) => m.cpu))
const memSeries = computed(() => slotSeries((m) => m.mem_used_gb))
// lo que lleva rato sin uso (lo decide Rust: contenedores sin tráfico 2 h, procesos sueltos de más de un día)
const idle = computed(() => now.value?.idle || [])
const idleMem = computed(() => idle.value.reduce((t, i) => t + i.mem_mb, 0))
function pickIdle(i) { pick(i.kind === 'container' ? 'Docker' : i.group) }
const hot = computed(() => (now.value?.groups || []).filter((g) => g.hot_minutes >= 10).sort((a, b) => b.hot_minutes - a.hot_minutes))

// ---- lo que gasta ----
const sortBy = ref(readPref('monitor.sort', 'cpu'))
const showAll = ref(readPref('monitor.show-all', false))
function setSort(v) { sortBy.value = v; savePref('monitor.sort', v) }
function toggleShowAll() { showAll.value = !showAll.value; savePref('monitor.show-all', showAll.value) }
const groups = computed(() => {
  const list = [...(now.value?.groups || [])]
  list.sort((a, b) => (sortBy.value === 'mem' ? b.mem_mb - a.mem_mb : b.cpu - a.cpu || b.mem_mb - a.mem_mb))
  return showAll.value ? list : list.filter((g) => g.cpu >= 0.5 || g.mem_mb >= 150)
})
// LAS TARJETAS: cada herramienta de my-tools que está corriendo (las apps de Cockpit, Cockpit mismo y lo de una carpeta
// de my-tools) y Docker; lo demás (macOS, las apps de la Mac, los repos) queda en la tabla. Las que gastan más, primero.
const toolCards = computed(() => (now.value?.groups || [])
  .filter((g) => g.kind === 'app' || g.kind === 'tool' || g.kind === 'docker' || g.name === 'Cockpit')
  .map((g) => ({
    ...g,
    label: g.kind === 'tool' ? g.name.replace(/^my-tools · /, '') : g.name,
    tag: g.kind === 'tool' ? 'my-tools' : g.kind === 'docker' ? (g.containers?.length ? `${g.containers.length} contenedores` : '') : '',
  }))
  .sort((a, b) => b.cpu - a.cpu || b.mem_mb - a.mem_mb))
const hiddenCount = computed(() => (now.value?.groups?.length || 0) - groups.value.length)
const maxCpu = computed(() => Math.max(100, ...groups.value.map((g) => g.cpu)))
const seriesOf = (name, i) => slotSeries((m) => m.groups?.[name]?.[i] ?? 0)

// ---- lo elegido ----
const picked = ref(decodeURIComponent((location.hash.match(/^#\/g\/(.+)$/) || [])[1] || ''))
function pick(name) {
  picked.value = picked.value === name ? '' : name
  history.replaceState(null, '', picked.value ? `#/g/${encodeURIComponent(picked.value)}` : '#/')
  if (picked.value && !shown.value.aux) { auxOpen.value = true; saveSize('monitor.aux-open', 1) }
}
const pickedGroup = computed(() => (now.value?.groups || []).find((g) => g.name === picked.value) || null)
const projects = computed(() => {
  const by = new Map()
  for (const c of pickedGroup.value?.containers || []) {
    const k = c.project || 'sin proyecto'
    if (!by.has(k)) by.set(k, { name: k, cpu: 0, mem_mb: 0, list: [] })
    const p = by.get(k)
    p.cpu += c.cpu; p.mem_mb += c.mem_mb; p.list.push(c)
  }
  return [...by.values()].sort((a, b) => b.mem_mb - a.mem_mb)
})

// ---- las regiones ----
const viewportW = ref(window.innerWidth)
const sidebarOpen = ref(readSize('monitor.sidebar-open', 1) !== 0)
const sidebarW = ref(readSize('monitor.sidebar-w', 280))
const auxOpen = ref(readSize('monitor.aux-open', 1) !== 0)
const auxW = ref(readSize('monitor.aux-w', 360))
const shown = computed(() => {
  const min = cssSize('--sidebar-min', 220)
  const [aux, sidebar] = fitRegions(viewportW.value - cssSize('--editor-min', 420), [
    { size: auxOpen.value ? auxW.value : 0, min },
    { size: sidebarOpen.value ? sidebarW.value : 0, min },
  ])
  return { sidebar, aux }
})
const layoutVars = computed(() => ({ '--sidebar-w': `${shown.value.sidebar}px`, '--auxiliarybar-w': `${shown.value.aux}px` }))
const regionResize = (key, sign, open, width, label, def) => ({
  label, sign, defaultValue: def,
  min: () => cssSize('--sidebar-min', 220), max: () => viewportW.value - cssSize('--editor-min', 420),
  get: () => shown.value[key],
  set: (v) => { if (!v) open.value = false; else { open.value = true; width.value = v } },
  reopen: () => width.value,
  commit: (v) => { saveSize(`monitor.${key}-open`, v ? 1 : 0); if (v) saveSize(`monitor.${key}-w`, width.value) },
})
const sidebarResize = regionResize('sidebar', 1, sidebarOpen, sidebarW, 'Ancho de la Mac', 280)
const auxResize = regionResize('aux', -1, auxOpen, auxW, 'Ancho del detalle', 360)
const toggleSidebar = () => { sidebarOpen.value = !shown.value.sidebar; saveSize('monitor.sidebar-open', sidebarOpen.value ? 1 : 0) }
const toggleAux = () => { auxOpen.value = !shown.value.aux; saveSize('monitor.aux-open', auxOpen.value ? 1 : 0) }

// ---- la vida de la página: pregunta sólo mientras está a la vista ----
const themeToggle = ref(null)
let themeBinding = null
let fast = null
let slow = null
const onResize = () => { viewportW.value = window.innerWidth }
function onVisibility() {
  if (!document.hidden) { loadNow(); loadHistory() }
}
onMounted(() => {
  window.addEventListener('resize', onResize)
  document.addEventListener('visibilitychange', onVisibility)
  if (themeToggle.value) themeBinding = bindThemeToggle(themeToggle.value)
  loadNow()
  loadHistory()
  fast = setInterval(() => { if (!document.hidden) loadNow() }, 5000)
  slow = setInterval(() => { if (!document.hidden) loadHistory() }, 60000)
})
onBeforeUnmount(() => {
  clearInterval(fast); clearInterval(slow)
  window.removeEventListener('resize', onResize)
  document.removeEventListener('visibilitychange', onVisibility)
  themeBinding?.destroy?.()
})
</script>

<template>
  <div class="workbench" :style="layoutVars">
    <aside v-show="shown.sidebar" class="sidebar" aria-label="La Mac">
      <div class="rsz rsz-edge-right" v-resize="sidebarResize"></div>
      <div class="region-head">
        <span>La Mac</span>
        <div class="toggle-group toggle-joined toggle-xs" role="group" aria-label="El período de los gráficos">
          <button v-for="r in RANGES" :key="r.hours" type="button" class="toggle" :aria-pressed="range === r.hours" :title="r.label" @click="setRange(r.hours)">{{ r.short }}</button>
        </div>
      </div>
      <div class="region-body">
        <template v-if="now && mac">
          <div class="gauge" :title="`100 % es un núcleo entero; la Mac tiene ${now.cores}`">
            <div class="gauge-head"><span>Procesador</span><span class="gauge-value num">{{ pct(mac.cpuShare * 100) }}</span></div>
            <div class="bar" :class="level(mac.cpuShare)"><span :style="{ width: `${Math.min(100, mac.cpuShare * 100)}%` }"></span></div>
            <span class="muted small num">{{ nf1.format(now.cpu / 100) }} de {{ now.cores }} núcleos · carga {{ now.load.map((x) => nf1.format(x)).join(' · ') }}</span>
          </div>
          <div class="gauge">
            <div class="gauge-head"><span>Memoria</span><span class="gauge-value num">{{ nf1.format(now.mem_used_gb) }} de {{ nf0.format(now.mem_total_gb) }} GB</span></div>
            <div class="bar" :class="level(mac.memShare)"><span :style="{ width: `${Math.min(100, mac.memShare * 100)}%` }"></span></div>
          </div>
          <div class="gauge" title="Memoria pasada a disco: cuando sube, la Mac se queda corta de memoria">
            <div class="gauge-head"><span>Memoria en disco (swap)</span><span class="gauge-value num">{{ mem(now.swap_used_mb) }}</span></div>
            <div class="bar" :class="level(mac.swapShare)"><span :style="{ width: `${Math.min(100, mac.swapShare * 100)}%` }"></span></div>
          </div>

          <div class="section-title">{{ rangeDef.label }} · procesador</div>
          <div class="spark-wrap"><Spark :values="cpuSeries" :max="now.cores * 100" interactive :mark="hovered" @hover="hovered = $event" /></div>
          <div class="section-title">{{ rangeDef.label }} · memoria</div>
          <div class="spark-wrap"><Spark :values="memSeries" :max="now.mem_total_gb" interactive :mark="hovered" @hover="hovered = $event" /></div>
          <p v-if="minutes.length < 3" class="note" style="padding: 0 var(--space-3)">Se llena minuto a minuto mientras Cockpit está abierto, y guarda las últimas 24 horas.</p>
          <div v-else class="moment">
            <template v-if="hoveredSlot">
              <div class="moment-head num">{{ hourMin(hoveredSlot.at) }}<template v-if="hoveredSlot.minutes.length"> · {{ pct(avg(hoveredSlot.minutes, (m) => m.cpu) / now.cores) }} del procesador · {{ nf1.format(avg(hoveredSlot.minutes, (m) => m.mem_used_gb)) }} GB</template></div>
              <div v-if="!hoveredSlot.minutes.length" class="muted small">Sin medición: Cockpit estaba cerrado.</div>
              <div v-for="g in topOf(hoveredSlot.minutes)" :key="g.name" class="moment-row" @click="pick(g.name)"><span class="name">{{ g.name }}</span><span class="muted small num">{{ pct(g.cpu) }} · {{ mem(g.mem_mb) }}</span></div>
            </template>
            <template v-else>
              <div class="moment-head">Lo que más gastó en el período</div>
              <div v-for="g in periodTop" :key="g.name" class="moment-row" @click="pick(g.name)"><span class="name">{{ g.name }}</span><span class="muted small num">{{ pct(g.cpu) }} · {{ mem(g.mem_mb) }}</span></div>
              <div class="muted small">Pasá el mouse por el gráfico para ver un momento.</div>
            </template>
          </div>

          <div class="section-title">Sin uso hace rato<span v-if="idle.length" class="num" style="text-transform: none; letter-spacing: 0"> · {{ mem(idleMem) }}</span></div>
          <div v-for="i in idle" :key="i.kind + i.name" class="hot-row idle-row" :title="i.kind === 'container' ? 'Contenedor sin tráfico de red: nadie le está hablando' : 'Proceso suelto: nadie lo cuida (ni Cockpit ni un servicio de fondo)'" @click="pickIdle(i)">
            <span class="name">{{ i.name }}<span class="idle-sub">{{ i.kind === 'container' ? `sin tráfico hace ${i.at_least ? 'al menos ' : ''}${ago(i.for_ms)}${i.group ? ' · ' + i.group : ''}` : `corre hace ${ago(i.for_ms)} · ${i.detail}` }}</span></span>
            <span class="muted small num">{{ mem(i.mem_mb) }}</span>
          </div>
          <p v-if="!idle.length" class="note" style="padding: 0 var(--space-3)">Nada: ningún contenedor lleva 2 h sin tráfico y no hay procesos sueltos de más de un día.</p>

          <div class="section-title">Lleva rato gastando</div>
          <div v-for="g in hot" :key="g.name" class="hot-row" @click="pick(g.name)">
            <span class="name">{{ g.name }}</span>
            <span class="hot small num" :title="`${g.hot_minutes} de los últimos 30 minutos por encima del 50 % de un núcleo`">{{ g.hot_minutes }} min</span>
          </div>
          <p v-if="!hot.length" class="note" style="padding: 0 var(--space-3)">Nada: ninguna herramienta pasó 10 de los últimos 30 minutos por encima de medio núcleo.</p>

          <div class="section-title">Lo que se apagó solo</div>
          <div v-for="a in guardActions" :key="a.at + a.target" class="hot-row idle-row" :title="a.why + (a.error ? ` · no se pudo: ${a.error}` : '')">
            <span class="name">{{ a.target }}<span class="idle-sub">hace {{ ago(Date.now() - a.at) }} · {{ GUARD_KIND[a.kind] || a.kind }}{{ a.ok ? '' : ' (no se pudo)' }} · {{ a.why }}</span></span>
            <span v-if="a.mem_mb" class="muted small num">{{ mem(a.mem_mb) }}</span>
          </div>
          <p v-if="!guard.enabled" class="note" style="padding: 0 var(--space-3)">El guardián está en pausa: no apaga nada.</p>
          <p v-else-if="!guardActions.length" class="note" style="padding: 0 var(--space-3)">Nada todavía. Lo que lleva horas quieto y tiene quién lo vuelva a levantar se apaga solo, y queda acá.</p>
        </template>
        <p v-else class="note" style="padding: var(--space-3)">{{ error || 'Midiendo…' }}</p>
      </div>
    </aside>

    <main class="editor">
      <div class="region-head">
        <span>Qué gasta</span>
        <div class="region-actions">
          <button type="button" class="region-action" :aria-pressed="showAll" :title="showAll ? 'Ocultar lo que casi no gasta' : `Ver todo: también ${hiddenCount} que casi no gastan`" :aria-label="showAll ? 'Ocultar lo que casi no gasta' : 'Ver todo'" @click="toggleShowAll"><span class="ui-icon" :data-icon="showAll ? 'eye' : 'eye-off'" aria-hidden="true"></span></button>
        </div>
      </div>
      <div class="region-body">
        <template v-if="toolCards.length">
          <div class="section-title">Las herramientas de my-tools y Docker</div>
          <div class="ring-cards">
            <RingCard v-for="g in toolCards" :key="g.name" :name="g.label" :tag="g.tag" :cpu="g.cpu" :mem-mb="g.mem_mb"
                      :mem-total-mb="(now?.mem_total_gb || 1) * 1024" :cpu-text="pct(g.cpu)" :mem-text="mem(g.mem_mb)"
                      :on="g.name === picked" @click="pick(g.name)" />
          </div>
          <div class="section-title">Todo lo que gasta</div>
        </template>
        <table v-if="groups.length" class="groups">
          <thead>
            <tr>
              <th>Herramienta</th>
              <th><button type="button" class="sort-btn" :aria-pressed="sortBy === 'cpu'" title="Ordenar por procesador" @click="setSort('cpu')">Procesador</button></th>
              <th class="r"><button type="button" class="sort-btn" :aria-pressed="sortBy === 'mem'" title="Ordenar por memoria" @click="setSort('mem')">Memoria</button></th>
              <th>{{ rangeDef.label }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="g in groups" :key="g.name" class="group-row" :class="{ on: g.name === picked }" @click="pick(g.name)">
              <td class="name" :title="g.name">{{ g.name }}<span v-if="KIND[g.kind] && KIND[g.kind] !== g.name" class="kind">{{ KIND[g.kind] }}</span></td>
              <td class="cpu-cell" :title="'100 % es un núcleo entero'">
                <div class="cpu-line">
                  <div class="bar" :class="g.hot_minutes >= 10 ? 'warn' : ''"><span :style="{ width: `${Math.min(100, (g.cpu / maxCpu) * 100)}%` }"></span></div>
                  <span class="num" :class="{ hot: g.hot_minutes >= 10 }">{{ pct(g.cpu) }}</span>
                </div>
              </td>
              <td class="r num">{{ mem(g.mem_mb) }}</td>
              <td><Spark :values="seriesOf(g.name, sortBy === 'mem' ? 1 : 0)" :max="sortBy === 'mem' ? 0 : 100" /></td>
            </tr>
          </tbody>
        </table>
        <p v-else class="note" style="padding: var(--space-3)">{{ error || 'Midiendo…' }}</p>
      </div>
    </main>

    <aside v-show="shown.aux" class="auxiliarybar" aria-label="El detalle">
      <div class="rsz rsz-edge-left" v-resize="auxResize"></div>
      <div class="region-head"><span>{{ pickedGroup ? pickedGroup.name : 'Detalle' }}</span></div>
      <div class="region-body">
        <div v-if="pickedGroup" class="detail">
          <div class="muted small">{{ pct(pickedGroup.cpu) }} de procesador · {{ mem(pickedGroup.mem_mb) }} · {{ pickedGroup.procs }} procesos<template v-if="pickedGroup.age_ms"> · el más viejo corre hace {{ ago(pickedGroup.age_ms) }}</template></div>
          <p v-for="i in idle.filter((x) => x.kind === 'process' && x.group === pickedGroup.name)" :key="i.name" class="note warn-note">Sueltos hace {{ ago(i.for_ms) }}, sin que nadie los cuide: {{ i.detail }} ({{ mem(i.mem_mb) }}).</p>
          <p v-if="pickedGroup.hot_minutes >= 10" class="note hot">Lleva {{ pickedGroup.hot_minutes }} de los últimos 30 minutos por encima de medio núcleo.</p>
          <div>
            <div class="section-title" style="padding-left: 0">{{ rangeDef.label }} · procesador</div>
            <Spark :values="seriesOf(pickedGroup.name, 0)" :max="100" />
            <div class="section-title" style="padding-left: 0">{{ rangeDef.label }} · memoria</div>
            <Spark :values="seriesOf(pickedGroup.name, 1)" />
          </div>
          <div>
            <div class="section-title" style="padding-left: 0">Por programa</div>
            <table class="items">
              <tr v-for="it in pickedGroup.items" :key="it.label">
                <td>{{ it.label }}<span v-if="it.count > 1" class="muted small"> × {{ it.count }}</span></td>
                <td class="r num">{{ pct(it.cpu) }}</td>
                <td class="r num">{{ mem(it.mem_mb) }}</td>
              </tr>
            </table>
          </div>
          <div v-if="projects.length">
            <div class="section-title" style="padding-left: 0">Adentro de Docker, por proyecto</div>
            <table class="items">
              <template v-for="p in projects" :key="p.name">
                <tr class="project"><td>{{ p.name }}</td><td class="r num">{{ pct(p.cpu) }}</td><td class="r num">{{ mem(p.mem_mb) }}</td></tr>
                <tr v-for="c in p.list" :key="c.name">
                  <td>{{ c.name }}<span v-if="c.idle_ms >= 1800000" class="idle-sub" :title="c.idle_ms >= c.watched_ms ? 'Sin tráfico desde que el monitor lo mira' : ''">sin tráfico hace {{ c.idle_ms >= c.watched_ms ? 'al menos ' : '' }}{{ ago(c.idle_ms) }}</span></td><td class="r num">{{ pct(c.cpu) }}</td><td class="r num">{{ mem(c.mem_mb) }}</td>
                </tr>
              </template>
            </table>
            <p class="note">Los contenedores se miden cada 30 s, adentro de la máquina virtual de Docker: lo que le cuesta a la Mac es la fila de Docker.</p>
          </div>
        </div>
        <p v-else class="note" style="padding: var(--space-3)">Elegí una herramienta para ver qué programas la componen y cómo le fue en el período elegido. Docker muestra además sus contenedores por proyecto.</p>
      </div>
    </aside>

    <footer class="statusbar">
      <span v-if="error" class="bad-text">{{ error }}</span>
      <span v-else-if="now">Medido a las {{ clock(now.at) }} · cada {{ now.interval_s }} s mientras lo mirás · 100 % es un núcleo</span>
      <div class="layout-controls" role="group" aria-label="Tema y regiones visibles">
        <button ref="themeToggle" type="button" class="region-action theme-toggle"><span class="ui-icon" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="!!shown.sidebar" title="Mostrar u ocultar la Mac" aria-label="Mostrar u ocultar la Mac" @click="toggleSidebar"><span class="ui-icon" data-icon="sidebar" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="!!shown.aux" title="Mostrar u ocultar el detalle" aria-label="Mostrar u ocultar el detalle" @click="toggleAux"><span class="ui-icon" data-icon="detail" aria-hidden="true"></span></button>
      </div>
    </footer>
  </div>
</template>
