<!-- Muelle: a la izquierda los repos, con la rama y un ícono que dice si se pueden poner al día; un clic en uno lo elige,
     el editor muestra su estado (y el paso a paso si no se puede) y abajo se abre su consola. Las copias (worktrees) no
     se muestran (Miguel, 2026-12-10). Sin sidebar derecho: una región existe cuando tiene contenido propio
     (tools/ui/CLAUDE.md). -->
<template>
  <div class="workbench" :class="{ 'panel-max': panelMax }" :style="layoutVars">
    <aside v-show="shown.sidebar" class="sidebar" aria-label="Repositorios">
      <div class="rsz rsz-edge-right" v-resize="sidebarResize"></div>
      <div class="region-head">
        <span>Repositorios</span>
        <span class="count" :title="`${repos.length} repos${query ? ' que coinciden' : ''}`">{{ repos.length }}</span>
        <div class="region-actions">
          <button type="button" class="region-action" :disabled="fetching === '*'" :title="fetching === '*' ? 'Trayendo de GitHub…' : 'Traer de GitHub todos los repos para ver cuáles están atrasados (no mueve ninguna rama)'" aria-label="Traer de GitHub todos los repos" @click="fetchRepo('')"><span class="ui-icon" :class="{ spin: fetching === '*' }" data-icon="download" aria-hidden="true"></span></button>
          <button type="button" class="region-action" :disabled="loading" title="Volver a leer el estado" aria-label="Volver a leer el estado" @click="load(true)"><span class="ui-icon" :class="{ spin: loading }" data-icon="refresh" aria-hidden="true"></span></button>
        </div>
      </div>
      <div class="side-search">
        <input v-model="query" class="input input-sm" placeholder="Filtrar por repo o rama" aria-label="Filtrar por repo o rama" />
      </div>
      <div class="region-body">
        <template v-for="(r, i) in repos" :key="r.path">
          <!-- los repos sin nada tuyo (ni PR ni ramas) van al final, debajo de esta línea -->
          <div v-if="!r.work && (i === 0 || repos[i - 1].work)" class="repos-idle-label">Sin PRs ni ramas tuyas</div>
          <RepoRow :repo="r" :selected="selected === r.path"
                   :updating="updating.has(r.path) || fetching === '*'" :result="results[r.path]"
                   @select="choose(r.path)" @guide="choose(r.path, true)" @update="updateRepo(r.path)" @base="(b) => switchBase(r.path, b)" />
          <BranchTree :repo="r" @select="choose(r.path)" @switch="(b) => switchTo(r.path, b)" />
        </template>
        <div v-if="!repos.length" class="nav-row muted"><span class="nav-name">{{ loading ? 'Leyendo…' : query ? 'Ninguno coincide' : 'No hay repos' }}</span></div>
      </div>
    </aside>

    <main class="editor" aria-label="Editor">
      <GuideView v-if="current" :repo="guideData?.repo?.path === current.path ? guideData.repo : current" :guide="guideData?.repo?.path === current.path ? guideData.guide : null"
                 :loading="guideLoading" :updating="updating.has(current.path)" :fetch-error="guideData?.fetch_error"
                 @refresh="loadGuide(current.path, true)" @update="updateRepo(current.path)" @paste="pasteInConsole" />
      <div v-else class="region-body editor-empty"><span class="muted">Elegí un repo a la izquierda</span></div>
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
        <Terminal v-for="t in terms" v-show="t.id === activeTerm" :key="t.id" :ref="(el) => setTermRef(t.id, el)" :id="t.id" :active="t.id === activeTerm && !!panelShown"
                  @exit="markExited(t.id)" @gone="dropTerm(t.id)" />
        <div v-if="!terms.length" class="term-empty">
          <button type="button" class="btn btn-sm" @click="openTerminal('')">Abrir una consola en my-tools</button>
        </div>
      </div>
    </section>

    <footer class="statusbar">
      <span v-if="error" class="bad-text">{{ error }}</span>
      <span v-else-if="scan">
        {{ scan.repos.length }} repos · {{ behindCount }} atrasados · leído
        {{ clock(scan.scanned_at) }}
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
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import RepoRow from './RepoRow.vue'
import BranchTree from './BranchTree.vue'
import GuideView from './GuideView.vue'
import Terminal from './Terminal.vue'
import { vResize, readSize, saveSize, readPref, savePref, cssSize, bindThemeToggle } from './workbench.js'

const scan = ref(null)
const loading = ref(false)
const error = ref('')
const query = ref('')
const selected = ref(readPref('repos.selected', ''))
const fetching = ref('') // '' nada · '*' todos · la ruta de uno
const fetchNote = ref(null)
const updating = ref(new Set()) // las rutas que se están poniendo al día
const results = ref({}) // ruta → lo que pasó la última vez que se puso al día (en esta visita)

function matches(r) {
  const q = query.value.trim().toLowerCase()
  if (!q) return true
  return [r.name, r.branch, ...(r.branches || []).map((b) => b.name)].some((s) => (s || '').toLowerCase().includes(q))
}
const repos = computed(() => (scan.value?.repos || []).filter(matches))
const behindCount = computed(() => (scan.value?.repos || []).filter((r) => r.behind).length)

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

// Poner al día: trae de GitHub y, si la rama sólo está atrás, avanza (el servidor nunca mezcla ni reescribe).
const RESULT_TEXT = { updated: 'al día', current: 'ya estaba al día', skipped: 'no se movió', error: 'falló' }
async function updateRepo(path) {
  if (updating.value.has(path)) return
  updating.value = new Set([...updating.value, path])
  const name = path.split('/').pop()
  try {
    const r = await fetch('/api/update', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Repos': '1' }, body: JSON.stringify({ path }) })
    const d = await r.json()
    if (!r.ok) throw new Error(d.error || r.status)
    const u = d.results?.[name] || { result: 'error', detail: 'el servidor no devolvió nada' }
    results.value = { ...results.value, [path]: u }
    fetchNote.value = { bad: u.result === 'error', text: `${name}: ${u.detail || RESULT_TEXT[u.result]}` }
  } catch (e) {
    results.value = { ...results.value, [path]: { result: 'error', detail: e.message } }
    fetchNote.value = { bad: true, text: `${name}: no se pudo poner al día (${e.message})` }
  } finally {
    const next = new Set(updating.value)
    next.delete(path)
    updating.value = next
    await load(true)
    if (path === selected.value) loadGuide(path)
  }
}

// El selector de base de la fila: pasa el repo a esa base y la pone al día (el servidor se niega si algo se perdería).
async function switchBase(path, base) {
  if (updating.value.has(path)) return
  updating.value = new Set([...updating.value, path])
  const name = path.split('/').pop()
  try {
    const r = await fetch('/api/base', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Repos': '1' }, body: JSON.stringify({ path, base }) })
    const d = await r.json()
    if (!r.ok) throw new Error(d.error || r.status)
    const u = d.result
    results.value = { ...results.value, [path]: u }
    fetchNote.value = { bad: u.result === 'error' || u.result === 'skipped', text: `${name}: ${u.detail}` }
  } catch (e) {
    results.value = { ...results.value, [path]: { result: 'error', detail: e.message } }
    fetchNote.value = { bad: true, text: `${name}: no se pudo pasar a ${base} (${e.message})` }
  } finally {
    const next = new Set(updating.value)
    next.delete(path)
    updating.value = next
    await load(true)
    if (path === selected.value) loadGuide(path)
  }
}

/* ── EL REPO ELEGIDO: su guía en el editor y su consola abajo ─────────────────────────────────── */
const current = computed(() => (scan.value?.repos || []).find((r) => r.path === selected.value) || null)
const guideData = ref(null) // { repo, guide, fetch_error } de /api/guide
const guideLoading = ref(false)
let guideSeq = 0
async function loadGuide(path, fetchFirst = false) {
  const seq = ++guideSeq
  guideLoading.value = true
  try {
    const r = await fetch(`/api/guide?path=${encodeURIComponent(path)}${fetchFirst ? '&fetch=1' : ''}`)
    const d = await r.json()
    if (seq !== guideSeq) return
    if (!r.ok) throw new Error(d.error || r.status)
    guideData.value = d
  } catch (e) {
    if (seq === guideSeq) fetchNote.value = { bad: true, text: `No se pudo leer el estado: ${e.message}` }
  } finally {
    if (seq === guideSeq) guideLoading.value = false
  }
  if (fetchFirst) load(true) // lo traído cambia también la fila
}
// Un clic en la fila: la elige, muestra su estado y trae su consola. Desde el ícono (fetchFirst) trae antes de GitHub,
// para que la guía hable de lo que hay ahora.
function choose(path, fetchFirst = false) {
  selected.value = path
  savePref('repos.selected', path)
  loadGuide(path, fetchFirst)
  return consoleFor(path)
}
// Si el estado del elegido cambia (la relectura de cada 30 s, o se puso al día), la guía se vuelve a pedir.
const currentKey = computed(() => {
  const r = current.value
  return r ? [r.path, r.sync, r.head, r.behind, r.ahead, r.changed, r.untracked, r.conflicts].join('|') : ''
})
watch(currentKey, (k, old) => {
  if (!k || guideLoading.value) return // al elegir, choose ya la pidió
  const path = k.split('|')[0]
  const samePath = old && old.split('|')[0] === path
  if (samePath || guideData.value?.repo?.path !== path) loadGuide(path) // cambió su estado · o el elegido al arrancar
})

function clock(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })
}

/* ── LA CONSOLA ─────────────────────────────────────────────────────────────────────────────── */
const terms = ref([])
const activeTerm = ref(readPref('repos.active-term', ''))
const panelMax = ref(false)
function pickTerm(id) { activeTerm.value = id; savePref('repos.active-term', id) }
const termRefs = {}
function setTermRef(id, el) { if (el) termRefs[id] = el; else delete termRefs[id] }
// La consola de un repo: la que ya está abierta ahí, o una nueva. Devuelve su id.
async function consoleFor(path) {
  const t = terms.value.find((o) => o.cwd === path && o.alive)
  if (!panelShown.value) togglePanel()
  if (t) { pickTerm(t.id); return t.id }
  return openTerminal(path)
}
// «Pegar en la consola» de la guía: el comando va a la consola del repo SIN Enter; Miguel lo lee y lo corre.
async function pasteInConsole(cmd) {
  if (!current.value) return
  const id = await consoleFor(current.value.path)
  if (!id) return
  await nextTick()
  termRefs[id]?.paste(cmd)
}
// Un clic en una rama del árbol: elige el repo y deja el cambio de rama en su consola, sin correrlo.
async function switchTo(path, branch) {
  const id = await choose(path) // una sola consola: pedirla dos veces abría dos (la segunda, antes de que existiera la primera)
  if (!id) return
  await nextTick()
  termRefs[id]?.paste(`git switch ${branch}`)
}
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
    return t.id
  } catch (e) {
    fetchNote.value = { bad: true, text: `No se pudo abrir la consola: ${e.message}` }
    return ''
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
