<!-- Code: a la izquierda los repos, con su base, sus ramas y un ícono que dice si se pueden poner al día. Un clic en
     un repo o en una de sus ramas la elige: a la derecha el árbol del repo en esa rama con lo que cambió en verde, en
     el editor el diff del archivo que toques, y abajo la consola del repo (Miguel, 2026-12-10). Las copias (worktrees)
     no se muestran. La guía paso a paso (GuideView.vue) salió del editor ese día y queda para retomarla. -->
<template>
  <div class="workbench" :class="{ 'panel-max': panelMax }" :style="layoutVars">
    <aside v-show="shown.sidebar" class="sidebar" aria-label="Repositorios">
      <div class="rsz rsz-edge-right" v-resize="sidebarResize"></div>
      <div class="region-head">
        <span>Repositorios</span>
        <span class="count" :title="`${repos.length} repos${query ? ' que coinciden' : ''}`">{{ repos.length }}</span>
        <div class="region-actions">
          <button type="button" class="region-action" :disabled="fetching === '*'" :title="fetching === '*' ? 'Poniendo al día los repos…' : 'Poner al día los repos: trae de GitHub y avanza los que sólo están atrasados (no mueve uno con cambios sin commitear ni uno que otra sesión acaba de usar)'" aria-label="Poner al día los repos" @click="updateAll"><span class="ui-icon" :class="{ spin: fetching === '*' || loading }" data-icon="refresh" aria-hidden="true"></span></button>
        </div>
      </div>
      <div class="side-search">
        <input v-model="query" class="input input-sm" placeholder="Filtrar por repo o rama" aria-label="Filtrar por repo o rama" />
      </div>
      <div class="region-body">
        <template v-for="r in repos" :key="r.path">
          <RepoRow :repo="r" :selected="selected === r.path" :expanded="isExpanded(r)" @toggle="toggleExpanded(r.path)"
                   :updating="updating.has(r.path) || fetching === '*'" :result="results[r.path]"
                   @select="choose(r.path)" @base="(b) => switchBase(r.path, b)" />
          <BranchTree v-if="isExpanded(r)" :repo="r" :active="view.path === r.path ? view.branch : ''" @pick="(b) => pickBranch(r.path, b)" />
        </template>
        <div v-if="!repos.length" class="nav-row muted"><span class="nav-name">{{ loading ? 'Leyendo…' : query ? 'Ninguno coincide' : 'No hay repos' }}</span></div>
      </div>
      <!-- Las notas (Miguel, 2026-12-14): archivos de texto en repos/.data/notes, fuera de git. Un clic abre la nota en
           una pestaña del editor; el + crea una. Plegable, como las ramas. -->
      <section class="notes-side" :class="{ open: notesOpen }" aria-label="Notas">
        <div class="region-head notes-head">
          <button type="button" class="notes-toggle" :aria-expanded="notesOpen" :title="notesOpen ? 'Plegar las notas' : 'Ver las notas'" @click="toggleNotes">
            <span class="ui-icon" data-icon="chevron" aria-hidden="true"></span><span>Notas</span>
          </button>
          <span class="count">{{ notes.length }}</span>
          <div class="region-actions">
            <button type="button" class="region-action" title="Nota nueva (se guarda en repos/.data/notes, fuera de git)" aria-label="Nota nueva" @click="startNewNote"><span class="ui-icon" data-icon="plus" aria-hidden="true"></span></button>
          </div>
        </div>
        <div v-show="notesOpen" class="region-body notes-list">
          <form v-if="newNote !== null" class="note-new" @submit.prevent="createNote">
            <input ref="newNoteInput" v-model="newNote" class="input input-xs" placeholder="Nombre (sin extensión: .md)" aria-label="Nombre de la nota nueva"
                   @keydown.esc.prevent="newNote = null; noteNote = ''" @blur="newNote !== null && !newNote.trim() && (newNote = null)" />
          </form>
          <div v-if="noteNote" class="note-msg bad-text">{{ noteNote }}</div>
          <div v-for="n in notes" :key="n.name" class="nav-row note-row" :class="{ on: editorTab === n.name }" role="button" tabindex="0"
               :title="`${n.name} · ${n.size} bytes · ${clock(n.modified)}`" @click="openNote(n.name)" @keydown.enter="openNote(n.name)">
            <span class="ui-icon" data-icon="text" aria-hidden="true"></span>
            <span class="nav-name">{{ n.name }}</span>
            <span v-if="noteDirty[n.name]" class="note-dot" title="Sin guardar" aria-label="sin guardar">●</span>
          </div>
          <div v-if="!notes.length && newNote === null" class="nav-row muted"><span class="nav-name">Sin notas todavía: el + crea una</span></div>
        </div>
      </section>
    </aside>

    <main class="editor" aria-label="Editor">
      <!-- Con notas abiertas, el editor tiene pestañas: la primera es el diff de siempre y después cada nota (Miguel,
           2026-12-14). Sin notas abiertas no hay banda de pestañas: el editor queda como era. -->
      <div v-if="openNotes.length || openFiles.length || openFile" class="tabs editor-tabs" role="tablist" aria-label="Lo abierto en el editor">
        <div class="tab" :class="{ on: editorTab === 'diff' }" role="presentation">
          <button type="button" class="tab-label" role="tab" :aria-selected="editorTab === 'diff'" :title="openFile || 'Los cambios del repo elegido'" @click="setEditorTab('diff')">
            <span class="ui-icon" data-icon="compare" aria-hidden="true"></span><span>{{ openFile ? openFile.split('/').pop() : 'Cambios' }}</span>
          </button>
          <span v-if="diffDirty" class="note-dot" title="Sin guardar (⌘S; se guarda solo al cambiar de archivo o de pestaña)" aria-label="sin guardar">●</span>
        </div>
        <div v-for="n in openNotes" :key="n" class="tab" :class="{ on: editorTab === n }" role="presentation">
          <button type="button" class="tab-label" role="tab" :aria-selected="editorTab === n" :title="n" @click="setEditorTab(n)">
            <span class="ui-icon" data-icon="text" aria-hidden="true"></span><span>{{ n }}</span>
          </button>
          <span v-if="noteDirty[n]" class="note-dot" title="Sin guardar" aria-label="sin guardar">●</span>
          <button type="button" class="tab-close" :title="`Cerrar ${n} (lo sin guardar se guarda)`" :aria-label="`Cerrar ${n}`" @click="closeNote(n)"><span class="ui-icon" data-icon="close" aria-hidden="true"></span></button>
        </div>
        <div v-for="f in openFiles" :key="f" class="tab" :class="{ on: editorTab === fileTab(f) }" role="presentation">
          <button type="button" class="tab-label" role="tab" :aria-selected="editorTab === fileTab(f)" :title="f" @click="setEditorTab(fileTab(f))">
            <span class="ui-icon" data-icon="code" aria-hidden="true"></span><span>{{ f.split('/').pop() }}</span>
          </button>
          <span v-if="fileDirty[f]" class="note-dot" title="Sin guardar" aria-label="sin guardar">●</span>
          <button type="button" class="tab-close" :title="`Cerrar ${f.split('/').pop()} (lo sin guardar se guarda)`" :aria-label="`Cerrar ${f.split('/').pop()}`" @click="closeFile(f)"><span class="ui-icon" data-icon="close" aria-hidden="true"></span></button>
        </div>
      </div>
      <div v-show="editorTab === 'diff'" class="editor-pane">
        <!-- El diff ES el editor (Miguel, 2026-12-18): en la rama en la que está el repo se escribe y se guarda (⌘S, o solo al
             cambiar de archivo o de pestaña) y lo sin guardar es un punto en la pestaña; en otra rama, sólo se lee.
             DiffView queda para lo que el editor no muestra: un binario, uno recortado o un renombrado sin cambios. -->
        <FileEditor v-if="diffInEditor" :key="diffKey" :path="diffPath" :active="editorTab === 'diff'"
                    :original="fileView.original ?? null" :content="canEditFile ? null : (fileView.content ?? '')"
                    @dirty="(d) => { diffDirty = d }" @saved="loadChanges(true)">
          <template #head><DiffHead :view="fileView" /></template>
        </FileEditor>
        <DiffView v-else-if="fileView && fileView.file === openFile" :view="fileView" />
        <div v-else class="region-body editor-empty">
          <span v-if="fileLoading" class="muted">Leyendo {{ openFile }}…</span>
          <span v-else-if="fileError" class="bad-text">{{ fileError }}</span>
          <span v-else-if="!current" class="muted">Elegí un repo a la izquierda</span>
          <span v-else-if="changes?.files?.length" class="muted">Elegí un archivo a la derecha para ver qué cambió</span>
          <span v-else-if="changes" class="muted">{{ changes.worktree && changes.branch === changes.base ? `${current.name} no tiene cambios sin commitear` : `${changes.branch} no tiene cambios contra ${changes.base}` }}</span>
        </div>
      </div>
      <NoteEditor v-for="n in openNotes" v-show="editorTab === n" :key="n" :name="n" :active="editorTab === n"
                  @dirty="(d) => setNoteDirty(n, d)" @saved="loadNotes" @renamed="(to) => renamedNote(n, to)" @removed="removedNote(n)" />
      <FileEditor v-for="f in openFiles" v-show="editorTab === fileTab(f)" :key="f" :path="f" :active="editorTab === fileTab(f)"
                  @dirty="(d) => { fileDirty = { ...fileDirty, [f]: d } }" />
    </main>

    <aside v-show="auxShown" class="auxiliarybar" aria-label="Cambios">
      <div class="rsz rsz-edge-left" v-resize="auxResize"></div>
      <!-- Con issue de Jira, la banda son dos pestañas: los cambios y el issue de la rama (Miguel, 2026-12-11; sin
           issue no hay pestaña, ni la tarea del tablero). Las acciones de la banda son de los cambios: sólo salen ahí. -->
      <div :class="hasTicket ? 'tabs' : 'region-head'" :role="hasTicket ? 'tablist' : null">
        <template v-if="hasTicket">
          <button type="button" class="tab" role="tab" :aria-selected="auxTab === 'changes'" :title="changesTip" @click="setAuxTab('changes')">
            Cambios<span v-if="changes?.files?.length" class="count">{{ changes.files.length }}</span>
          </button>
          <button type="button" class="tab" role="tab" :aria-selected="auxTab === 'ticket'" :title="ticketTip" @click="setAuxTab('ticket')">
            <span class="mono">{{ viewBranch.jira.key }}</span>
          </button>
        </template>
        <template v-else>
          <span class="aux-title" :title="changesTip">{{ changes ? changesTitle : 'Cambios' }}</span>
          <span v-if="changes?.files?.length" class="aux-stat mono" :title="`${changes.files.length} archivos`"><span class="plus">+{{ changes.add }}</span> <span class="minus">−{{ changes.del }}</span></span>
        </template>
        <div v-show="showChanges" class="region-actions">
          <button v-if="viewPR" type="button" class="region-action" :class="{ danger: closeAsk }" :disabled="closing" :title="`Cerrar el PR #${viewPR.number} sin borrar la rama: primero pregunta, cierra con el segundo toque`" :aria-label="`Cerrar el PR #${viewPR.number}`" @click="askClose"><span class="ui-icon" data-icon="ban" aria-hidden="true"></span></button>
          <button v-if="canDelete" type="button" class="region-action" :class="{ danger: delPlan }" :disabled="deleting" :title="`Borrar ${changes.branch}: primero dice qué borra, y borra con el segundo toque`" :aria-label="`Borrar ${changes.branch}`" @click="askDelete"><span class="ui-icon" data-icon="trash" aria-hidden="true"></span></button>
          <button type="button" class="region-action" :aria-pressed="onlyChanged" :title="onlyChanged ? 'Ver todo el árbol del repo' : 'Ver sólo lo que cambió'" aria-label="Sólo lo que cambió" @click="toggleOnlyChanged"><span class="ui-icon" data-icon="collapse" aria-hidden="true"></span></button>
          <button type="button" class="region-action" :disabled="changesLoading" title="Volver a leer los cambios" aria-label="Volver a leer los cambios" @click="loadChanges(true)"><span class="ui-icon" :class="{ spin: changesLoading }" data-icon="refresh" aria-hidden="true"></span></button>
        </div>
      </div>
      <!-- La caneca pregunta en la línea antes de borrar (Miguel, 2026-12-10): qué se va a borrar y si se pierde algo
           que main no tiene. Borra con «Borrar» o con un segundo toque a la caneca. -->
      <TicketView v-if="!showChanges" :jira-key="viewBranch.jira.key" />
      <div v-if="showChanges && (delPlan || closeAsk || delNote)" class="aux-confirm" :class="{ warn: delPlan && !delPlan.in_main }" role="status">
        <template v-if="closeAsk && viewPR">
          <span class="aux-confirm-text">Cerrar el PR #{{ viewPR.number }} → {{ viewPR.base }}: {{ viewPR.title }}. La rama queda, acá y en GitHub; borrarla es la caneca.</span>
          <span class="aux-confirm-actions">
            <button type="button" class="btn btn-sm btn-destructive" :disabled="closing" @click="doClose">{{ closing ? 'Cerrando…' : 'Cerrar PR' }}</button>
            <button type="button" class="btn btn-sm btn-outline" :disabled="closing" @click="closeAsk = false">Cancelar</button>
          </span>
        </template>
        <template v-else-if="delPlan">
          <span class="aux-confirm-text">{{ delText }}</span>
          <span class="aux-confirm-actions">
            <button type="button" class="btn btn-sm btn-destructive" :disabled="deleting" @click="doDelete">{{ deleting ? 'Borrando…' : 'Borrar' }}</button>
            <button type="button" class="btn btn-sm btn-outline" :disabled="deleting" @click="delPlan = null">Cancelar</button>
          </span>
        </template>
        <span v-else class="aux-confirm-text">{{ delNote }}</span>
      </div>
      <ChangesTree v-if="showChanges && changes" :changes="changes" :file="openFile" :only-changed="onlyChanged" @open="openFileView" />
      <div v-else-if="showChanges" class="region-body editor-empty">
        <span v-if="changesError" class="bad-text">{{ changesError }}</span>
        <span v-else class="muted">{{ changesLoading ? 'Leyendo los cambios…' : current ? (current.branch ? '' : 'El repo está en un commit suelto: elegí una rama') : 'Elegí un repo o una rama' }}</span>
      </div>
    </aside>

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
        <button type="button" class="region-action" :aria-pressed="!!auxShown" title="Mostrar u ocultar los cambios" aria-label="Mostrar u ocultar los cambios" @click="toggleAux"><span class="ui-icon" data-icon="detail" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="!!panelShown" title="Mostrar u ocultar la consola" aria-label="Mostrar u ocultar la consola" @click="togglePanel"><span class="ui-icon" data-icon="console" aria-hidden="true"></span></button>
      </div>
    </footer>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, defineAsyncComponent } from 'vue'
import RepoRow from './RepoRow.vue'
import BranchTree from './BranchTree.vue'
import ChangesTree from './ChangesTree.vue'
import TicketView from './TicketView.vue'
import DiffView from './DiffView.vue'
import DiffHead from './DiffHead.vue'
import Terminal from './Terminal.vue'
import NoteEditor from './NoteEditor.vue'
// CodeMirror pesa: se baja la primera vez que se abre un archivo.
const FileEditor = defineAsyncComponent(() => import('./FileEditor.vue'))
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

/* Las ramas de cada repo, plegadas por defecto (Miguel, 2026-12-10: «que se colapse para que quede más limpio y que
 * por defecto esté todo colapsado»). Lo que abras queda abierto entre visitas. Mientras filtrás, se abren todas: el
 * filtro también busca en los nombres de las ramas. */
const saved = readPref('repos.expanded', [])
const expanded = ref(new Set(Array.isArray(saved) ? saved : []))
function isExpanded(r) { return expanded.value.has(r.path) || !!query.value.trim() }
function toggleExpanded(path) {
  const s = new Set(expanded.value)
  if (s.has(path)) s.delete(path)
  else s.add(path)
  expanded.value = s
  savePref('repos.expanded', [...s])
}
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

// El botón de recargar: trae todos los repos de GitHub (y tus PRs) y avanza los que sólo están atrasados. El servidor
// no mueve un repo con cambios sin commitear o con un commit de hace menos de 10 min (puede ser el de otra sesión) ni
// uno con commits propios.
async function updateAll() {
  if (fetching.value) return
  fetching.value = '*'
  fetchNote.value = { text: 'Poniendo al día los repos…' }
  try {
    const r = await fetch('/api/update', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Repos': '1' }, body: JSON.stringify({ path: '' }) })
    const d = await r.json()
    if (!r.ok) throw new Error(d.error || r.status)
    const all = Object.entries(d.results || {})
    const moved = all.filter(([, u]) => u.result === 'updated')
    const left = all.filter(([, u]) => u.result === 'skipped' || u.result === 'error')
    const parts = [moved.length ? `${moved.length} ${moved.length === 1 ? 'avanzó' : 'avanzaron'}` : 'ninguno tenía que avanzar']
    if (left.length) parts.push(`${left.length} sin mover`)
    fetchNote.value = {
      bad: all.some(([, u]) => u.result === 'error'),
      text: `Al día a las ${clock(new Date().toISOString())}: ${parts.join(' · ')}`,
      detail: [...moved, ...left].map(([k, u]) => `${k}: ${u.detail}`).join('\n'),
    }
  } catch (e) {
    fetchNote.value = { bad: true, text: `No se pudo poner al día: ${e.message}` }
  } finally {
    fetching.value = ''
    await load(true)
    if (selected.value) loadChanges(true)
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
    if (path === selected.value) loadChanges(true)
  }
}

/* ── EL REPO ELEGIDO: su guía en el editor y su consola abajo ─────────────────────────────────── */
const current = computed(() => (scan.value?.repos || []).find((r) => r.path === selected.value) || null)
/* La rama que se mira: la del repo al elegirlo, u otra de su árbol. Sus cambios van a la derecha (contra la base del
 * repo; si el repo está parado en su base, lo sin commitear) y el archivo que toques, al editor. */
const view = ref({ path: '', branch: '' })
const changes = ref(null)
const changesLoading = ref(false)
const changesError = ref('')
const openFile = ref('')
const fileView = ref(null)
const fileLoading = ref(false)
const fileError = ref('')
const onlyChanged = ref(readPref('repos.only-changed', '') === '1')
function toggleOnlyChanged() { onlyChanged.value = !onlyChanged.value; savePref('repos.only-changed', onlyChanged.value ? '1' : '') }

const viewRepo = computed(() => (scan.value?.repos || []).find((r) => r.path === view.value.path) || null)
const changesQuery = () => {
  const r = viewRepo.value
  return `path=${encodeURIComponent(view.value.path)}&branch=${encodeURIComponent(view.value.branch)}&base=${encodeURIComponent(r?.trunk || '')}`
}
let changesSeq = 0
async function loadChanges(keepFile = false) {
  const seq = ++changesSeq
  if (!view.value.path || !view.value.branch) { changes.value = null; changesError.value = ''; return }
  changesLoading.value = true
  try {
    const r = await fetch(`/api/changes?${changesQuery()}`)
    const d = await r.json()
    if (seq !== changesSeq) return
    if (!r.ok) throw new Error(d.error || r.status)
    changes.value = d
    changesError.value = ''
    if (keepFile && openFile.value) openFileView(openFile.value, true)
    else { openFile.value = ''; fileView.value = null; fileError.value = '' }
  } catch (e) {
    if (seq !== changesSeq) return
    changes.value = null
    changesError.value = `No se pudieron leer los cambios: ${e.message}`
  } finally {
    if (seq === changesSeq) changesLoading.value = false
  }
}
let fileSeq = 0
async function openFileView(file, quiet = false) {
  const seq = ++fileSeq
  if (!quiet) setEditorTab('diff')
  openFile.value = file
  if (!quiet) fileLoading.value = true
  fileError.value = ''
  try {
    const r = await fetch(`/api/file?${changesQuery()}&file=${encodeURIComponent(file)}`)
    const d = await r.json()
    if (seq !== fileSeq) return
    if (!r.ok) throw new Error(d.error || r.status)
    fileView.value = d
  } catch (e) {
    if (seq !== fileSeq) return
    fileView.value = null
    fileError.value = `No se pudo leer ${file}: ${e.message}`
  } finally {
    if (seq === fileSeq) fileLoading.value = false
  }
}
/* El diff que se edita (Miguel, 2026-12-18): sólo en la rama en la que está el repo, porque lo que se escribe es el
 * archivo de la carpeta; el de otra rama no está ahí. Un borrado o un binario no se edita. */
const canEditFile = computed(() => !!(changes.value?.current && fileView.value && !fileView.value.binary && fileView.value.change?.status !== 'deleted'))
const diffInEditor = computed(() => {
  const v = fileView.value
  return !!(v && v.file === openFile.value && !v.binary && !v.truncated && (!v.change || v.original != null))
})
const diffPath = computed(() => `${view.value.path}/${openFile.value}`)
const diffKey = computed(() => `${view.value.branch}\x00${diffPath.value}\x00${canEditFile.value ? 'rw' : 'ro'}`)
const diffDirty = ref(false)
watch(diffKey, () => { diffDirty.value = false })
function showBranch(path, branch) {
  if (view.value.path === path && view.value.branch === branch) return
  view.value = { path, branch }
  changes.value = null
  loadChanges()
  if (!auxShown.value) toggleAux()
}

// Un clic en la fila: la elige, muestra a la derecha los cambios de la rama en la que está y trae su consola. (Traer un
// repo solo de GitHub salió de la interfaz el 2026-12-11; queda `bin/repos fetch <repo>` y POST /api/fetch.)
function choose(path) {
  selected.value = path
  savePref('repos.selected', path)
  const r = (scan.value?.repos || []).find((o) => o.path === path)
  showBranch(path, r?.branch || '')
  return consoleFor(path)
}
// Un clic en una rama del árbol de la izquierda: sus cambios, sin cambiar de rama. Borrarla es la caneca de la barra
// derecha.
function pickBranch(path, branch) {
  if (selected.value !== path) { selected.value = path; savePref('repos.selected', path); consoleFor(path) }
  showBranch(path, branch)
}
/* La caneca de la barra derecha (Miguel, 2026-12-10: «en vez del ícono de ramitas, la canequita para borrar esa rama
 * directamente desde ahí»; antes ese lugar dejaba `git switch` en la consola). Sólo en una rama de trabajo que no es la
 * del repo. El primer toque le pregunta al servidor qué borraría (la local, la de GitHub, su PR) y lo dice en la línea;
 * el segundo borra. El servidor vuelve a decidir al borrar y se niega con una base, una rama en uso o una de otro. */
const canDelete = computed(() => !!(changes.value && current.value && changes.value.branch !== changes.value.base && !changes.value.current))
const delPlan = ref(null)
const delNote = ref('')
const deleting = ref(false)
let delNoteTimer = 0
// Un aviso en la línea de la caneca; el que explica un «no se puede» queda hasta que cambies de rama (hay que leerlo).
function note(text, keep = false) {
  delNote.value = text
  clearTimeout(delNoteTimer)
  if (!keep) delNoteTimer = setTimeout(() => { delNote.value = '' }, 6000)
}
const delText = computed(() => {
  const p = delPlan.value
  if (!p) return ''
  const what = [p.local && 'la rama local', p.remote && 'la de GitHub', p.pr && `cierra el PR #${p.pr.number}`].filter(Boolean)
  const list = what.length > 1 ? `${what.slice(0, -1).join(', ')} y ${what.at(-1)}` : what[0]
  const lost = p.in_main ? 'Todo lo suyo ya está en main.' : `⚠ Tiene cambios que no están en main (${p.own} ${p.own === 1 ? 'commit propio' : 'commits propios'}): quedan sólo en el respaldo.`
  return `Borrar ${p.branch}: ${list}. ${lost}`
})
/* El círculo tachado, antes de la caneca (Miguel, 2026-12-10: «si está como PR abierto, el circulito tachado para
 * cancelar el PR antes de borrar la rama»): cierra tu PR abierto de esa rama y la deja. Pregunta en la misma línea. */
// La rama que se mira, con su issue de Jira (server/tickets.go): si tiene, la barra derecha suma su pestaña. Sin issue
// no hay pestaña (Miguel, 2026-12-11: «si no tiene Jira, que no aparezca»). La elegida queda entre ramas y visitas.
const viewBranch = computed(() => (viewRepo.value?.branches || []).find((b) => b.name === view.value.branch) || null)
const hasTicket = computed(() => !!viewBranch.value?.jira)
const auxTab = ref(readPref('repos.aux-tab', 'changes'))
const setAuxTab = (t) => { auxTab.value = t; savePref('repos.aux-tab', t) }
const showChanges = computed(() => !hasTicket.value || auxTab.value === 'changes')
const ticketTip = computed(() => {
  const j = viewBranch.value?.jira
  return j ? (j.summary ? `${j.key} · ${j.summary}` : `El issue ${j.key} de Jira`) : ''
})
const viewPR = computed(() => (viewRepo.value?.prs || []).find((pr) => pr.head === view.value.branch) || null)
const closeAsk = ref(false)
const closing = ref(false)
function askClose() {
  if (closeAsk.value) return doClose()
  delPlan.value = null
  delNote.value = ''
  closeAsk.value = true
}
async function doClose() {
  const pr = viewPR.value
  if (!pr || closing.value) return
  closing.value = true
  try {
    const r = await fetch('/api/pr/close', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Repos': '1' }, body: JSON.stringify({ path: view.value.path, branch: view.value.branch }) })
    const d = await r.json()
    if (!r.ok) throw new Error(d.error || r.status)
    closeAsk.value = false
    note(`PR #${pr.number} cerrado; la rama queda.`)
    await load(true)
  } catch (e) { closeAsk.value = false; note(`No se pudo cerrar el PR #${pr.number}: ${e.message}`) } finally { closing.value = false }
}

// Otra rama u otro repo: la pregunta pendiente ya no es de lo que se ve.
watch(() => `${view.value.path}|${view.value.branch}`, () => { delPlan.value = null; closeAsk.value = false; delNote.value = '' })
/* Por qué no se puede borrar, en español (el servidor manda el motivo; su texto en inglés es para la consola). La copia
 * se nombra por su carpeta: Code no lista las copias, y sin el nombre no hay cómo saber cuál es (Miguel, 2026-12-10). */
function refusalText(branch, d) {
  const name = (d.worktree || '').split('/').filter(Boolean).at(-1)
  switch (d.reason) {
    case 'busy': return d.here
      ? `No se puede borrar ${branch}: el repo está en esa rama. Pasalo a su base primero.`
      : `No se puede borrar ${branch}: la copia «${name}» (${(d.worktree || '').replace(/^\/Users\/[^/]+/, '~')}) está en esa rama. Pasá esa copia a otra rama, o quitala con «git worktree remove», y después borrala.`
    case 'base': return `${branch} es una rama base: no se borra.`
    case 'theirs': return `No se puede borrar ${branch}: tiene commits de otra persona.`
    case 'nothing': return `No hay nada tuyo que borrar en ${branch}.`
  }
  return `No se puede borrar ${branch}: ${d.error || 'error desconocido'}`
}
async function askDelete() {
  if (delPlan.value) return doDelete()
  closeAsk.value = false
  const { path, branch } = view.value
  try {
    const r = await fetch(`/api/branch?path=${encodeURIComponent(path)}&branch=${encodeURIComponent(branch)}`)
    const d = await r.json()
    if (!r.ok) { note(refusalText(branch, d), true); return }
    delNote.value = ''
    delPlan.value = d
  } catch (e) { note(`No se pudo preguntar qué borrar de ${branch}: ${e.message}`) }
}
async function doDelete() {
  const p = delPlan.value
  if (!p || deleting.value) return
  deleting.value = true
  try {
    const r = await fetch(`/api/branch?path=${encodeURIComponent(p.path)}&branch=${encodeURIComponent(p.branch)}`, { method: 'DELETE', headers: { 'X-Repos': '1' } })
    const d = await r.json()
    if (!r.ok) { delPlan.value = null; note(refusalText(p.branch, d), true); return }
    delPlan.value = null
    if (d.done?.includes('FAILED')) note(`${p.branch}: ${d.done}`)
    else note(`Borrada ${p.branch}${d.pr ? ` y cerrado el PR #${d.pr.number}` : ''}. Se recupera desde refs/prune-backup.`)
    await load(true)
    showBranch(p.path, (scan.value?.repos || []).find((o) => o.path === p.path)?.branch || '')
  } catch (e) { delPlan.value = null; note(`No se pudo borrar ${p.branch}: ${e.message}`) } finally { deleting.value = false }
}
const changesTitle = computed(() => {
  const c = changes.value
  if (!c) return ''
  return c.branch === c.base ? `${c.branch} · sin commitear` : c.branch
})
const changesTip = computed(() => {
  const c = changes.value
  if (!c) return ''
  const what = c.branch === c.base ? `lo que no está commiteado en ${c.branch}` : `lo que cambió ${c.branch} desde que salió de ${c.base} (${c.from})${c.worktree ? ', más lo sin commitear' : ''}`
  return `${c.repo}: ${what}\n${c.files.length} ${c.files.length === 1 ? 'archivo' : 'archivos'}, +${c.add} −${c.del}`
})

// Si el estado del repo que se mira cambia (la relectura de cada 30 s, se puso al día, cambiaste de rama en la
// consola), los cambios se vuelven a pedir; si cambió de rama y mirabas la de antes, pasa a la nueva.
const viewKey = computed(() => {
  const r = viewRepo.value
  return r ? [r.path, r.branch, r.head, r.trunk, r.changed, r.untracked, r.conflicts].join('|') : ''
})
watch(viewKey, (k, old) => {
  if (!k || !old || k.split('|')[0] !== old.split('|')[0]) return
  const [, branch] = k.split('|')
  const [, oldBranch] = old.split('|')
  if (branch !== oldBranch && view.value.branch === oldBranch) { view.value = { ...view.value, branch }; loadChanges() } else loadChanges(true)
})
// Al arrancar: la rama del repo que estaba elegido.
watch(scan, (sc) => {
  if (sc && !view.value.path && selected.value) {
    const r = sc.repos.find((o) => o.path === selected.value)
    if (r) showBranch(r.path, r.branch || '')
  }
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

/* ── LAS NOTAS (NoteEditor.vue; el servidor, server/notes.go) ─────────────────────────────────── */
const notes = ref([])
const savedNotes = readPref('repos.open-notes', [])
const openNotes = ref(Array.isArray(savedNotes) ? savedNotes : [])
const editorTab = ref(readPref('repos.editor-tab', 'diff'))
const notesOpen = ref(readPref('repos.notes-open', '1') === '1')
const noteDirty = ref({})
const newNote = ref(null) // null: sin el campo de nombre; '' o texto: creando
const newNoteInput = ref(null)
const noteNote = ref('')
function setEditorTab(t) { editorTab.value = t; savePref('repos.editor-tab', t) }
// Al volver al diff desde un archivo abierto (del Finder) se relee: lo que guardaste allá ya sale en el diff.
watch(() => editorTab.value, (t, old) => { if (t === 'diff' && old?.startsWith('file:') && openFile.value) loadChanges(true) })
function saveOpenNotes() { savePref('repos.open-notes', openNotes.value) }
function toggleNotes() { notesOpen.value = !notesOpen.value; savePref('repos.notes-open', notesOpen.value ? '1' : '') }
function setNoteDirty(n, d) { noteDirty.value = { ...noteDirty.value, [n]: d } }
async function loadNotes() {
  try {
    const r = await fetch('/api/notes')
    const d = await r.json()
    if (!r.ok) throw new Error(d.error || r.status)
    notes.value = d.notes || []
    // Las pestañas de notas que ya no existen (se borraron por consola) se cierran, salvo una con cambios sin guardar.
    const names = new Set(notes.value.map((n) => n.name))
    const keep = openNotes.value.filter((n) => names.has(n) || noteDirty.value[n])
    if (keep.length !== openNotes.value.length) { openNotes.value = keep; saveOpenNotes() }
    if (editorTab.value !== 'diff' && !editorTab.value.startsWith('file:') && !keep.includes(editorTab.value)) setEditorTab('diff')
  } catch { /* la API todavía no levantó: la barra lo dice */ }
}
function openNote(name) {
  if (!openNotes.value.includes(name)) { openNotes.value = [...openNotes.value, name]; saveOpenNotes() }
  setEditorTab(name)
}
function closeNote(name) {
  const i = openNotes.value.indexOf(name)
  openNotes.value = openNotes.value.filter((n) => n !== name)
  saveOpenNotes()
  const { [name]: _, ...rest } = noteDirty.value
  noteDirty.value = rest
  if (editorTab.value === name) setEditorTab(openNotes.value[Math.min(i, openNotes.value.length - 1)] || 'diff')
}
function renamedNote(from, to) {
  openNotes.value = openNotes.value.map((n) => (n === from ? to : n))
  saveOpenNotes()
  if (editorTab.value === from) setEditorTab(to)
  loadNotes()
}
function removedNote(name) { closeNote(name); loadNotes() }
function startNewNote() {
  if (!notesOpen.value) toggleNotes()
  newNote.value = ''
  noteNote.value = ''
  nextTick(() => newNoteInput.value?.focus())
}
async function createNote() {
  const name = (newNote.value || '').trim()
  if (!name) { newNote.value = null; return }
  try {
    const r = await fetch('/api/notes', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Repos': '1' }, body: JSON.stringify({ name, content: '' }) })
    const d = await r.json()
    if (!r.ok) throw new Error(d.error || r.status)
    newNote.value = null
    noteNote.value = ''
    await loadNotes()
    openNote(d.name)
  } catch (e) {
    noteNote.value = `No se pudo crear: ${e.message}`
  }
}

/* ── LOS ARCHIVOS DE LA MAC (FileEditor.vue; el servidor, server/files.go) ──────────────────────────────────────────
   Code es la app predeterminada de macOS para el texto y el código (Miguel, 2026-12-18): un doble clic en el Finder
   llega a Cockpit, que trae Code a #/open?path=<ruta>. Cada archivo es una pestaña del editor, después de las notas. */
const savedFiles = readPref('repos.open-files', [])
const openFiles = ref(Array.isArray(savedFiles) ? savedFiles : [])
const fileDirty = ref({})
const fileTab = (p) => `file:${p}`
function saveOpenFiles() { savePref('repos.open-files', openFiles.value) }
function openFileTab(p) {
  if (!openFiles.value.includes(p)) { openFiles.value = [...openFiles.value, p]; saveOpenFiles() }
  setEditorTab(fileTab(p))
}
function closeFile(p) {
  const i = openFiles.value.indexOf(p)
  openFiles.value = openFiles.value.filter((f) => f !== p)
  saveOpenFiles()
  const { [p]: _, ...rest } = fileDirty.value
  fileDirty.value = rest
  if (editorTab.value === fileTab(p)) {
    const next = openFiles.value[Math.min(i, openFiles.value.length - 1)]
    setEditorTab(next ? fileTab(next) : openNotes.value[openNotes.value.length - 1] || 'diff')
  }
}
// #/open?path=<ruta>: abre el archivo y saca el hash, para que abrir el mismo otra vez vuelva a llegar.
function openFromHash() {
  const m = location.hash.match(/^#\/open\?(.*)$/)
  if (!m) return
  const p = new URLSearchParams(m[1]).get('path')
  history.replaceState(null, '', location.pathname + location.search)
  if (p && p.startsWith('/')) openFileTab(p)
}
if (editorTab.value.startsWith('file:') && !openFiles.value.includes(editorTab.value.slice(5))) editorTab.value = 'diff'

/* ── LAS MEDIDAS ────────────────────────────────────────────────────────────────────────────── */
const viewportW = ref(window.innerWidth)
const viewportH = ref(window.innerHeight)
const sidebarW = ref(readSize('repos.sidebar-w', 320))
const sidebarOpen = ref(readSize('repos.sidebar-open', 1) > 0)
const panelH = ref(readSize('repos.panel-h', 300))
const panelOpen = ref(readSize('repos.panel-open', 1) > 0)
const auxW = ref(readSize('repos.aux-w', 300))
const auxOpen = ref(readSize('repos.aux-open', 1) > 0)
const shown = computed(() => ({ sidebar: sidebarOpen.value ? sidebarW.value : 0 }))
const auxShown = computed(() => (auxOpen.value ? auxW.value : 0))
const panelShown = computed(() => (panelOpen.value ? panelH.value : 0))
const layoutVars = computed(() => ({ '--sidebar-w': `${shown.value.sidebar}px`, '--auxiliarybar-w': `${auxShown.value}px`, '--panel-h': `${panelShown.value}px` }))
const sidebarResize = {
  label: 'Ancho de los repos', axis: 'x', sign: 1,
  min: () => cssSize('--sidebar-min', 240), max: () => viewportW.value - auxShown.value - cssSize('--editor-min', 360),
  get: () => shown.value.sidebar, reopen: () => sidebarW.value, defaultValue: 320,
  set: (v) => { if (!v) sidebarOpen.value = false; else { sidebarW.value = v; sidebarOpen.value = true; saveSize('repos.sidebar-w', v) } saveSize('repos.sidebar-open', sidebarOpen.value ? 1 : 0) },
}
const auxResize = {
  label: 'Ancho de los cambios', axis: 'x', sign: -1,
  min: () => cssSize('--sidebar-min', 240), max: () => viewportW.value - shown.value.sidebar - cssSize('--editor-min', 360),
  get: () => auxShown.value, reopen: () => auxW.value, defaultValue: 300,
  set: (v) => { if (!v) auxOpen.value = false; else { auxW.value = v; auxOpen.value = true; saveSize('repos.aux-w', v) } saveSize('repos.aux-open', auxOpen.value ? 1 : 0) },
}
const panelResize = {
  label: 'Alto de la consola', axis: 'y', sign: -1,
  min: () => cssSize('--panel-min', 124), max: () => viewportH.value - 160,
  get: () => panelShown.value, reopen: () => panelH.value, defaultValue: 300,
  set: (v) => { if (!v) panelOpen.value = false; else { panelH.value = v; panelOpen.value = true; saveSize('repos.panel-h', v) } saveSize('repos.panel-open', panelOpen.value ? 1 : 0) },
}
const toggleSidebar = () => { sidebarOpen.value = !shown.value.sidebar; saveSize('repos.sidebar-open', sidebarOpen.value ? 1 : 0) }
const toggleAux = () => { auxOpen.value = !auxShown.value; saveSize('repos.aux-open', auxOpen.value ? 1 : 0) }
const togglePanel = () => { panelOpen.value = !panelShown.value; if (!panelOpen.value) panelMax.value = false; saveSize('repos.panel-open', panelOpen.value ? 1 : 0) }
const onResize = () => { viewportW.value = window.innerWidth; viewportH.value = window.innerHeight }

// El estado se relee cada 30 s mientras la app está a la vista (un escaneo son ~80 `git status` locales).
const themeToggle = ref(null)
let themeBinding, timer
const tick = () => { if (document.visibilityState === 'visible' && !fetching.value) { load(); loadNotes() } }
onMounted(() => {
  themeBinding = bindThemeToggle(themeToggle.value)
  window.addEventListener('resize', onResize)
  window.addEventListener('hashchange', openFromHash)
  openFromHash()
  document.addEventListener('visibilitychange', tick)
  load()
  loadTerms()
  loadNotes()
  timer = setInterval(tick, 30000)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  window.removeEventListener('resize', onResize)
  window.removeEventListener('hashchange', openFromHash)
  document.removeEventListener('visibilitychange', tick)
  themeBinding?.destroy?.()
})
</script>
