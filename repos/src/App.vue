<!-- Repos: a la izquierda los repos y sus copias, con la rama y si están atrasados; abajo, la consola.
     El editor queda vacío por ahora (Miguel, 2026-12-10), y sin sidebar derecho: una región existe cuando tiene
     contenido propio (tools/ui/CLAUDE.md). -->
<template>
  <div class="workbench" :class="{ 'panel-max': panelMax }" :style="layoutVars">
    <aside v-show="shown.sidebar" class="sidebar" aria-label="Repos y copias">
      <div class="rsz rsz-edge-right" v-resize="sidebarResize"></div>
      <div class="side-search">
        <input v-model="query" class="input input-sm" placeholder="Filtrar por repo o rama" aria-label="Filtrar por repo o rama" />
        <button type="button" class="region-action" :disabled="fetching === '*'" :title="fetching === '*' ? 'Trayendo de GitHub…' : 'Traer de GitHub todos los repos (git fetch: no toca tus archivos)'" aria-label="Traer de GitHub todos los repos" @click="fetchRepo('')"><span class="ui-icon" :class="{ spin: fetching === '*' }" data-icon="download" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :disabled="loading" title="Volver a leer el estado" aria-label="Volver a leer el estado" @click="load(true)"><span class="ui-icon" :class="{ spin: loading }" data-icon="refresh" aria-hidden="true"></span></button>
      </div>

      <!-- LOS REPOS: los clones de verdad -->
      <section class="view" :class="{ open: open.repos }">
        <div class="region-head">
          <button type="button" class="view-tog" :aria-expanded="open.repos" @click="toggleView('repos')">
            <span class="ui-icon chev" :class="{ open: open.repos }" data-icon="chevron" aria-hidden="true"></span><span>Repositorios</span>
          </button>
          <span class="count" :title="`${repos.length} repos${query ? ' que coinciden' : ''}`">{{ repos.length }}</span>
        </div>
        <div v-if="open.repos" class="region-body">
          <RepoRow v-for="r in repos" :key="r.path" :repo="r" :selected="selected === r.path" :fetching="fetching === r.path || fetching === '*'"
                   @select="selected = r.path" @terminal="openTerminal(r.path)" @fetch="fetchRepo(r.path)" />
          <div v-if="!repos.length" class="nav-row muted"><span class="nav-name">{{ loading ? 'Leyendo…' : query ? 'Ninguno coincide' : 'No hay repos' }}</span></div>
        </div>
      </section>

      <!-- LAS COPIAS: los worktrees, agrupados por el repo del que salen -->
      <section class="view" :class="{ open: open.copies }">
        <div class="region-head">
          <button type="button" class="view-tog" :aria-expanded="open.copies" @click="toggleView('copies')">
            <span class="ui-icon chev" :class="{ open: open.copies }" data-icon="chevron" aria-hidden="true"></span><span>Copias</span>
          </button>
          <span v-if="orphanCount" class="count warn" :title="`${orphanCount} copias cuya carpeta ya no existe: git worktree prune las saca`">{{ orphanCount }} huérfanas</span>
          <span class="count" :title="'Worktrees: una rama abierta en otra carpeta, también las que abre una sesión de Claude'">{{ copies.length }}</span>
        </div>
        <div v-if="open.copies" class="region-body">
          <template v-for="g in copyGroups" :key="g.origin">
            <div class="region-head group" :title="g.origin">{{ g.name }} <span class="count">{{ g.items.length }}</span></div>
            <RepoRow v-for="r in g.items" :key="r.path" :repo="r" copy :selected="selected === r.path"
                     @select="selected = r.path" @terminal="openTerminal(r.path)" />
          </template>
          <div v-if="!copies.length" class="nav-row muted"><span class="nav-name">{{ loading ? 'Leyendo…' : query ? 'Ninguna coincide' : 'No hay copias: todo se trabaja en los repos' }}</span></div>
        </div>
      </section>
    </aside>

    <main class="editor" aria-label="Editor">
      <div class="region-body editor-empty"></div>
    </main>

    <section v-show="panelShown" class="panel term-panel" :style="{ height: panelMax ? null : panelShown + 'px' }" aria-label="Consola">
      <div v-if="!panelMax" class="rsz rsz-edge-top" v-resize="panelResize"></div>
      <div class="tabs" role="tablist" aria-label="Consolas">
        <div v-for="t in terms" :key="t.id" class="tab" :class="{ on: t.id === activeTerm, dead: !t.alive }" role="presentation">
          <button type="button" class="tab-label" role="tab" :aria-selected="t.id === activeTerm" :title="t.cwd" @click="pickTerm(t.id)">
            <span class="ui-icon" data-icon="terminal" aria-hidden="true"></span><span>{{ termLabel(t) }}</span>
          </button>
          <button type="button" class="tab-close" :title="`Cerrar ${termLabel(t)} (apaga la shell)`" :aria-label="`Cerrar ${termLabel(t)}`" @click="closeTerm(t.id)"><span class="ui-icon" data-icon="close" aria-hidden="true"></span></button>
        </div>
        <div class="region-actions">
          <button type="button" class="region-action" title="Nueva consola en my-tools" aria-label="Nueva consola" @click="openTerminal('')"><span class="ui-icon" data-icon="plus" aria-hidden="true"></span></button>
          <button type="button" class="region-action" :aria-pressed="panelMax" :title="panelMax ? 'Restaurar la consola' : 'Maximizar la consola'" :aria-label="panelMax ? 'Restaurar la consola' : 'Maximizar la consola'" @click="panelMax = !panelMax"><span class="ui-icon" :data-icon="panelMax ? 'restore' : 'maximize'" aria-hidden="true"></span></button>
          <button type="button" class="region-action" title="Ocultar la consola (las shells siguen andando)" aria-label="Ocultar la consola" @click="togglePanel"><span class="ui-icon" data-icon="close" aria-hidden="true"></span></button>
        </div>
      </div>
      <div class="term-stack">
        <Terminal v-for="t in terms" v-show="t.id === activeTerm" :key="t.id" :id="t.id" :active="t.id === activeTerm && !!panelShown"
                  @exit="markExited(t.id)" @gone="dropTerm(t.id)" />
        <div v-if="!terms.length" class="term-empty">
          <button type="button" class="btn btn-sm" @click="openTerminal('')">Abrir una consola en my-tools</button>
        </div>
      </div>
    </section>

    <footer class="statusbar">
      <span v-if="error" class="bad-text">{{ error }}</span>
      <span v-else-if="scan">
        {{ scan.repos.length }} repos · {{ scan.worktrees.length }} copias · {{ scan.ignored_count }} clones de knowledge fuera de la lista ·
        leído {{ clock(scan.scanned_at) }}
      </span>
      <span v-if="fetchNote" :class="fetchNote.bad ? 'bad-text' : 'muted'" :title="fetchNote.detail">{{ fetchNote.text }}</span>
      <div class="layout-controls" role="group" aria-label="Tema y regiones visibles">
        <button ref="themeToggle" type="button" class="region-action theme-toggle"><span class="ui-icon" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="!!shown.sidebar" title="Mostrar u ocultar los repos" aria-label="Mostrar u ocultar los repos" @click="toggleSidebar"><span class="ui-icon" data-icon="sidebar" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="!!panelShown" title="Mostrar u ocultar la consola" aria-label="Mostrar u ocultar la consola" @click="togglePanel"><span class="ui-icon" data-icon="console" aria-hidden="true"></span></button>
      </div>
    </footer>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import RepoRow from './RepoRow.vue'
import Terminal from './Terminal.vue'
import { vResize, readSize, saveSize, readPref, savePref, cssSize, bindThemeToggle } from './workbench.js'

const scan = ref(null)
const loading = ref(false)
const error = ref('')
const query = ref('')
const selected = ref('')
const fetching = ref('') // '' nada · '*' todos · la ruta de uno
const fetchNote = ref(null)
const open = ref(readPref('repos.views', { repos: true, copies: true }))
function toggleView(id) { open.value = { ...open.value, [id]: !open.value[id] }; savePref('repos.views', open.value) }

function matches(r) {
  const q = query.value.trim().toLowerCase()
  if (!q) return true
  return [r.name, r.branch, r.origin].some((s) => (s || '').toLowerCase().includes(q))
}
const repos = computed(() => (scan.value?.repos || []).filter(matches))
const copies = computed(() => (scan.value?.worktrees || []).filter(matches))
const orphanCount = computed(() => (scan.value?.worktrees || []).filter((w) => w.missing).length)
const copyGroups = computed(() => {
  const by = new Map()
  for (const w of copies.value) {
    if (!by.has(w.origin)) by.set(w.origin, { origin: w.origin, name: w.origin.split('/').pop(), items: [] })
    by.get(w.origin).items.push(w)
  }
  return [...by.values()]
})

async function load(fresh = false) {
  loading.value = true
  try {
    const r = await fetch(`/api/repos${fresh ? '?fresh=1' : ''}`)
    if (!r.ok) throw new Error(`la API contestó ${r.status}`)
    scan.value = await r.json()
    error.value = ''
  } catch (e) {
    error.value = `No se pudo leer el estado de los repos: ${e.message}`
  } finally {
    loading.value = false
  }
}

async function fetchRepo(path) {
  if (fetching.value) return
  fetching.value = path || '*'
  fetchNote.value = { text: path ? `Trayendo ${path.split('/').pop()}…` : 'Trayendo todos los repos de GitHub…' }
  try {
    const r = await fetch('/api/fetch', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Repos': '1' }, body: JSON.stringify({ path }) })
    const d = await r.json()
    if (!r.ok) throw new Error(d.error || r.status)
    const errs = Object.entries(d.errors || {})
    fetchNote.value = errs.length
      ? { bad: true, text: `Traídos ${d.fetched}; fallaron ${errs.length}: ${errs.map(([k]) => k).join(', ')}`, detail: errs.map(([k, v]) => `${k}: ${v}`).join('\n') }
      : { text: `Traídos de GitHub a las ${clock(new Date().toISOString())}` }
  } catch (e) {
    fetchNote.value = { bad: true, text: `No se pudo traer: ${e.message}` }
  } finally {
    fetching.value = ''
    await load(true)
  }
}

function clock(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })
}

/* ── LA CONSOLA ─────────────────────────────────────────────────────────────────────────────── */
const terms = ref([])
const activeTerm = ref(readPref('repos.active-term', ''))
const panelMax = ref(false)
function pickTerm(id) { activeTerm.value = id; savePref('repos.active-term', id) }
function termLabel(t) {
  const same = terms.value.filter((o) => o.title === t.title)
  return same.length > 1 ? `${t.title} (${same.indexOf(t) + 1})` : t.title
}
async function loadTerms() {
  try {
    const d = await (await fetch('/api/terms')).json()
    terms.value = d.terms || []
    if (!terms.value.some((t) => t.id === activeTerm.value)) activeTerm.value = terms.value.at(-1)?.id || ''
    if (!terms.value.length) await openTerminal('')
  } catch { /* la API todavía no levantó: la barra lo dice */ }
}
async function openTerminal(cwd) {
  try {
    const r = await fetch('/api/terms', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Repos': '1' }, body: JSON.stringify({ cwd }) })
    const t = await r.json()
    if (!r.ok) throw new Error(t.error || r.status)
    terms.value = [...terms.value, t]
    pickTerm(t.id)
    if (!panelShown.value) togglePanel()
  } catch (e) {
    fetchNote.value = { bad: true, text: `No se pudo abrir la consola: ${e.message}` }
  }
}
async function closeTerm(id) {
  await fetch(`/api/terms/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { 'X-Repos': '1' } }).catch(() => {})
  dropTerm(id)
}
function dropTerm(id) {
  const i = terms.value.findIndex((t) => t.id === id)
  terms.value = terms.value.filter((t) => t.id !== id)
  if (activeTerm.value === id) pickTerm(terms.value[Math.min(i, terms.value.length - 1)]?.id || '')
}
function markExited(id) { terms.value = terms.value.map((t) => (t.id === id ? { ...t, alive: false } : t)) }

/* ── LAS MEDIDAS ────────────────────────────────────────────────────────────────────────────── */
const viewportW = ref(window.innerWidth)
const viewportH = ref(window.innerHeight)
const sidebarW = ref(readSize('repos.sidebar-w', 320))
const sidebarOpen = ref(readSize('repos.sidebar-open', 1) > 0)
const panelH = ref(readSize('repos.panel-h', 300))
const panelOpen = ref(readSize('repos.panel-open', 1) > 0)
const shown = computed(() => ({ sidebar: sidebarOpen.value ? sidebarW.value : 0 }))
const panelShown = computed(() => (panelOpen.value ? panelH.value : 0))
const layoutVars = computed(() => ({ '--sidebar-w': `${shown.value.sidebar}px`, '--panel-h': `${panelShown.value}px` }))
const sidebarResize = {
  label: 'Ancho de los repos', axis: 'x', sign: 1,
  min: () => cssSize('--sidebar-min', 240), max: () => viewportW.value - cssSize('--editor-min', 360),
  get: () => shown.value.sidebar, reopen: () => sidebarW.value, defaultValue: 320,
  set: (v) => { if (!v) sidebarOpen.value = false; else { sidebarW.value = v; sidebarOpen.value = true; saveSize('repos.sidebar-w', v) } saveSize('repos.sidebar-open', sidebarOpen.value ? 1 : 0) },
}
const panelResize = {
  label: 'Alto de la consola', axis: 'y', sign: -1,
  min: () => cssSize('--panel-min', 124), max: () => viewportH.value - 160,
  get: () => panelShown.value, reopen: () => panelH.value, defaultValue: 300,
  set: (v) => { if (!v) panelOpen.value = false; else { panelH.value = v; panelOpen.value = true; saveSize('repos.panel-h', v) } saveSize('repos.panel-open', panelOpen.value ? 1 : 0) },
}
const toggleSidebar = () => { sidebarOpen.value = !shown.value.sidebar; saveSize('repos.sidebar-open', sidebarOpen.value ? 1 : 0) }
const togglePanel = () => { panelOpen.value = !panelShown.value; if (!panelOpen.value) panelMax.value = false; saveSize('repos.panel-open', panelOpen.value ? 1 : 0) }
const onResize = () => { viewportW.value = window.innerWidth; viewportH.value = window.innerHeight }

// El estado se relee cada 30 s mientras la app está a la vista (un escaneo son ~80 `git status` locales).
const themeToggle = ref(null)
let themeBinding, timer
const tick = () => { if (document.visibilityState === 'visible' && !fetching.value) load() }
onMounted(() => {
  themeBinding = bindThemeToggle(themeToggle.value)
  window.addEventListener('resize', onResize)
  document.addEventListener('visibilitychange', tick)
  load()
  loadTerms()
  timer = setInterval(tick, 30000)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  window.removeEventListener('resize', onResize)
  document.removeEventListener('visibilitychange', tick)
  themeBinding?.destroy?.()
})
</script>
