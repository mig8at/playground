<script setup>
/* Mensajería: los templates de WhatsApp de Twilio. A la izquierda, los GRUPOS: cada uno es una cuenta de Twilio con su
 * número («Grupo Alianza +57 312 777 2989»), y adentro sus templates en árbol por el prefijo del nombre (los grupos
 * internos, como onvacation, salen de ahí). Al centro, el template elegido como lo ve el cliente en WhatsApp.
 * Qué template va en cada grupo lo gestiona Claude, no esta interfaz: aquí se mira. */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import WaPreview from './WaPreview.vue'
import { vResize, readSize, saveSize, fitRegions, cssSize, bindThemeToggle } from './workbench.js'

const templates = ref([])
const fetched = ref(null)
// las cuentas de Twilio configuradas (connectors/.env): { name, sid, templates, error }
const accounts = ref([])
const apiError = ref('')

// lo elegido: { kind: 'template', id: <HX…> }
const picked = ref(parseHash())
function parseHash() {
  const m = location.hash.match(/^#\/(template)\/([^/?]+)/)
  return m ? { kind: m[1], id: decodeURIComponent(m[2]) } : null
}
const onHash = () => { picked.value = parseHash() }

const STATUS = { approved: 'aprobado', pending: 'en revisión', received: 'en revisión', rejected: 'rechazado', unsubmitted: 'sin mandar a Meta', paused: 'pausado', disabled: 'deshabilitado' }
const statusClass = (s) => (s === 'approved' ? 'ok' : s === 'rejected' || s === 'disabled' ? 'bad' : 'warn')
const bySid = computed(() => Object.fromEntries(templates.value.map((t) => [t.sid, t])))

async function api(path, opts) {
  const r = await fetch(path, opts)
  const body = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(body.error || `HTTP ${r.status}`)
  return body
}
async function loadTemplates(fresh = false) {
  try {
    const d = await api(`/api/templates${fresh ? '?fresh=1' : ''}`)
    templates.value = d.templates || []
    fetched.value = d.fetched
    accounts.value = d.accounts || []
    apiError.value = ''
  } catch (e) { apiError.value = `Twilio: ${e.message}` }
}
// ---- la izquierda ----
const query = ref('')
const norm = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const catalog = computed(() => templates.value.filter((t) => !query.value || norm(t.name).includes(norm(query.value)) || norm(t.body).includes(norm(query.value))))
// ---- los grupos: una cuenta de Twilio y su número, con sus templates ----
const groupLabel = (name) => { const a = accounts.value.find((x) => x.name === name); return a?.label || (name ? name[0].toUpperCase() + name.slice(1) : 'Sin grupo') }
// +573127772989 → +57 312 777 2989 (Colombia); otro país, tal cual.
const phoneLabel = (p) => (/^\+57\d{10}$/.test(p) ? `+57 ${p.slice(3, 6)} ${p.slice(6, 9)} ${p.slice(9)}` : p)
const groups = computed(() => accounts.value.map((a) => ({ ...a, label: groupLabel(a.name),
  templates: catalog.value.filter((t) => t.account === a.name) })))
const closed = ref(new Set(JSON.parse(localStorage.getItem('wa-templates.closed') || '[]')))
const isOpen = (name) => !!query.value || !closed.value.has(name)
function toggleGroup(name) {
  const next = new Set(closed.value)
  next.has(name) ? next.delete(name) : next.add(name)
  closed.value = next
  try { localStorage.setItem('wa-templates.closed', JSON.stringify([...next])) } catch {}
}
// ---- el árbol por prefijo: dentro de cada grupo, los templates por los segmentos de su nombre ----
// Twilio no tiene carpetas ni etiquetas: el único lugar para ordenar es el nombre, por posiciones fijas
// ({grupo}_{área}_{mensaje…}_{país}_v{n}, wa-templates/CLAUDE.md). Como en un explorador de claves de Redis, un
// prefijo que comparten dos o más templates es una carpeta; uno solo queda como hoja. Hasta MAX_DEPTH niveles.
const MAX_DEPTH = 3
// El orden dentro de cada número (decisión de Miguel, 2026-11-30), el MISMO para todos: primero el GRUPO (el primer
// segmento del nombre, p. ej. onvacation en alianza), como carpeta padre; adentro, la CATEGORÍA de Meta; adentro, el
// resto del nombre por prefijo. SÓLO es grupo lo declarado en groups.json (2026-11-30): que dos nombres compartan el
// primer segmento no lo hace un grupo (en la principal salían `copy`, `confim`, `app`…). Todo lo demás va a la carpeta
// «sin grupo», al final, donde los prefijos compartidos siguen armando carpetas adentro.
// La categoría es lo único que Twilio da para agrupar, además del nombre: dice para qué es y cuánto cuesta. Un template
// sin mandar a Meta no tiene; Meta puede cambiarla al aprobar, y entonces el template se muda de carpeta
// (connectors/twilio/README.md: UTILITY que vuelve MARKETING).
const CATEGORIES = [
  { id: 'AUTHENTICATION', label: 'Autenticación' },
  { id: 'UTILITY', label: 'Utilidad' },
  { id: 'MARKETING', label: 'Marketing' },
  { id: '', label: 'Sin categoría' },
]
// `scope` separa las carpetas de un grupo interno de las de otro (y de las sueltas); `depth` es desde qué segmento del
// nombre se arma el árbol (1 dentro de un grupo interno: el primero es el grupo, ya dicho por la carpeta padre).
// `whole`: dentro de un grupo declarado el resto del nombre es UN mensaje (`continue_on_mobile`), no más carpetas: la
// convención es {grupo}_{mensaje…} y Twilio no admite `-` ni otro separador para distinguir niveles.
function categoryNodes(list, scope = '', depth = 0, whole = false) {
  const known = new Set(CATEGORIES.map((c) => c.id))
  return CATEGORIES.map((c) => {
    const items = list.filter((t) => (known.has(t.category || '') ? (t.category || '') : '') === c.id)
    const id = c.id || 'none'
    // la carpeta de la categoría es `cat:…`; sus carpetas de prefijo van con `…/`, que no empieza con `cat:`
    const children = whole
      ? items.map((t) => ({ leaf: t, label: t.name.split('_').slice(depth).join('_') || t.name })).sort((a, b) => rank(a.leaf) - rank(b.leaf) || a.label.localeCompare(b.label))
      : buildTree(items, depth, scope + id + '/')
    return { path: 'cat:' + scope + id, label: c.label, count: items.length, children, category: true }
  }).filter((n) => n.count)
}
// Los nodos de un número: sus grupos (declarados primero, después por nombre; abiertos los declarados) y al final la
// carpeta «sin grupo» con los sueltos, por categoría.
function groupNodes(g) {
  const declared = g.groups || []
  const inGroup = (t, grp) => t.name === grp || t.name.startsWith(grp + '_')
  const groups = declared.map((grp) => {
    const items = g.templates.filter((t) => inGroup(t, grp))
    return { path: 'grp:' + grp, label: grp, count: items.length, children: categoryNodes(items, grp + ':', 1, true), internal: true }
  }).filter((n) => n.count || !query.value)
  const loose = g.templates.filter((t) => !declared.some((grp) => inGroup(t, grp)))
  // los sueltos también van en una carpeta, al final: así cada número tiene la misma forma (grupos y «sin grupo»)
  if (loose.length) groups.push({ path: 'pre:\u0000loose', label: 'sin grupo', count: loose.length, children: categoryNodes(loose, 'loose:'), loose: true })
  return groups
}
// El orden de las hojas: primero lo que se puede mandar (aprobado), después lo que está en revisión, y al final lo que
// no se puede usar (sin mandar, rechazado, pausado o deshabilitado), atenuado.
const STATUS_RANK = { approved: 0, received: 1, pending: 1, paused: 2, unsubmitted: 3, rejected: 4, disabled: 4 }
const rank = (t) => STATUS_RANK[t.status] ?? 2
const usable = (t) => rank(t) < 2
function buildTree(list, depth = 0, prefix = '') {
  const buckets = new Map()
  for (const t of list) {
    const segs = t.name.split('_')
    const key = depth < segs.length - 1 ? segs[depth] : null // el último segmento nunca es carpeta
    const k = key ?? '\u0000' + t.sid
    if (!buckets.has(k)) buckets.set(k, { key, items: [] })
    buckets.get(k).items.push(t)
  }
  const out = []
  for (const { key, items } of buckets.values()) {
    if (key === null || depth >= MAX_DEPTH || items.length === 1) {
      for (const t of items) out.push({ leaf: t, label: t.name.split('_').slice(depth).join('_') || t.name })
    } else {
      const path = prefix + key + '_'
      out.push({ path, label: key, count: items.length, children: buildTree(items, depth + 1, path) })
    }
  }
  // carpetas primero, por nombre; después las hojas, primero las que se pueden mandar
  return out.sort((a, b) => (!!b.children - !!a.children) || (a.leaf && b.leaf ? rank(a.leaf) - rank(b.leaf) : 0) || a.label.localeCompare(b.label))
}
const openNodes = ref(new Set(JSON.parse(localStorage.getItem('wa-templates.open-nodes') || '[]')))
// Los grupos internos y las categorías arrancan abiertos; las carpetas de prefijo, cerradas. El mismo conjunto guarda la
// excepción de cada una.
const openByDefault = (path) => path.startsWith('cat:') || path.startsWith('grp:')
const nodeOpen = (g, path) => !!query.value || (openByDefault(path) !== openNodes.value.has(g + ':' + path))
function toggleNode(g, path) {
  const k = g + ':' + path, next = new Set(openNodes.value)
  next.has(k) ? next.delete(k) : next.add(k)
  openNodes.value = next
  try { localStorage.setItem('wa-templates.open-nodes', JSON.stringify([...next])) } catch {}
}
// Las filas visibles del árbol de un grupo, aplanadas con su profundidad (más simple que un componente recursivo).
function treeRows(g) {
  const rows = []
  const walk = (nodes, depth) => {
    for (const n of nodes) {
      rows.push({ ...n, depth })
      if (n.children && nodeOpen(g.name, n.path)) walk(n.children, depth + 1)
    }
  }
  walk(groupNodes(g), 0)
  return rows
}

// ---- el centro ----
const template = computed(() => (picked.value?.kind === 'template' ? bySid.value[picked.value.id] : null))
// `{{n}}` armado en JS: escrito dentro de una interpolación del template, Vue lo lee como el cierre de la suya.
const brace = (v) => '{' + '{' + v + '}' + '}'
const shortDate = (s) => (s ? new Date(s).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')
const clock = (s) => (s ? new Date(s).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }) : '')
const copied = ref('')
function copy(text) { navigator.clipboard?.writeText(text); copied.value = text; setTimeout(() => { if (copied.value === text) copied.value = '' }, 1200) }

// ---- la forma ----
const viewportW = ref(window.innerWidth)
const sidebarOpen = ref(readSize('wa-templates.sidebar-open', 1) !== 0)
const sidebarW = ref(readSize('wa-templates.sidebar-w', 300))
const shown = computed(() => {
  const [sidebar] = fitRegions(viewportW.value - cssSize('--editor-min', 420), [{ size: sidebarOpen.value ? sidebarW.value : 0, min: cssSize('--sidebar-min', 220) }])
  return { sidebar }
})
const layoutVars = computed(() => ({ '--sidebar-w': `${shown.value.sidebar}px` }))
const sidebarResize = {
  label: 'Ancho de la lista', sign: 1, defaultValue: 300,
  min: () => cssSize('--sidebar-min', 220), max: () => viewportW.value - cssSize('--editor-min', 420),
  get: () => shown.value.sidebar,
  set: (v) => { if (!v) sidebarOpen.value = false; else { sidebarOpen.value = true; sidebarW.value = v } },
  reopen: () => sidebarW.value,
  commit: (v) => { saveSize('wa-templates.sidebar-open', v ? 1 : 0); if (v) saveSize('wa-templates.sidebar-w', sidebarW.value) },
}
const toggleSidebar = () => { sidebarOpen.value = !shown.value.sidebar; saveSize('wa-templates.sidebar-open', sidebarOpen.value ? 1 : 0) }
const onResize = () => { viewportW.value = window.innerWidth }
const themeToggle = ref(null)
let themeBinding = null
let timer = null
onMounted(() => {
  window.addEventListener('resize', onResize)
  window.addEventListener('hashchange', onHash)
  if (themeToggle.value) themeBinding = bindThemeToggle(themeToggle.value)
  loadTemplates()
  timer = setInterval(() => { if (!document.hidden) loadTemplates() }, 60000)
})
onBeforeUnmount(() => { clearInterval(timer); window.removeEventListener('resize', onResize); window.removeEventListener('hashchange', onHash); themeBinding?.destroy?.() })
</script>

<template>
  <div class="workbench" :style="layoutVars">
    <aside v-show="shown.sidebar" class="sidebar" aria-label="Grupos y templates">
      <div class="rsz rsz-edge-right" v-resize="sidebarResize"></div>
      <div class="region-head">
        <span>Mensajería</span>
        <div class="region-actions">
          <button type="button" class="region-action" title="Volver a leer Twilio" aria-label="Volver a leer Twilio" @click="loadTemplates(true)"><span class="ui-icon" data-icon="refresh" aria-hidden="true"></span></button>
        </div>
      </div>
      <div class="side-search">
        <input v-model="query" class="input input-sm" placeholder="Filtrar templates (nombre o texto)" />
      </div>
      <div class="region-body">
          <section v-for="g in groups" :key="g.name" class="group-block" :class="{ open: isOpen(g.name), broken: g.error }">
            <div class="group-head">
              <button type="button" class="group-tog" :aria-expanded="isOpen(g.name)" :title="g.sid || ''" @click="toggleGroup(g.name)">
                <span class="ui-icon chev" data-icon="chevron" aria-hidden="true"></span>
                <span class="group-title"><span class="group-name">{{ g.label }}</span><span v-if="g.phone" class="group-phone">{{ phoneLabel(g.phone) }}</span></span>
                <span v-if="g.snapshot" class="snap" :title="`Foto del ${shortDate(g.snapshot)}, leída con la sesión de la consola: no se actualiza sola (wa-templates/CLAUDE.md)`">foto</span>
              </button>
            </div>
            <div v-if="isOpen(g.name)" class="group-body">
              <div v-if="g.error" class="group-error" :title="g.error">No se pudo leer la cuenta: {{ g.error }}</div>
              <template v-if="g.name">
                <template v-for="r in treeRows(g)" :key="r.path || r.leaf.sid">
                  <button v-if="r.children" type="button" class="nav-row tree-node" :style="{ '--depth': r.depth }" :aria-expanded="nodeOpen(g.name, r.path)" :title="`${r.path}… · ${r.count} templates`" @click="toggleNode(g.name, r.path)">
                    <span class="ui-icon chev" :class="{ open: nodeOpen(g.name, r.path) }" data-icon="chevron" aria-hidden="true"></span><span class="nav-name" :class="r.internal ? 'grp mono' : r.loose ? 'loose' : r.path.startsWith('pre:') ? 'head mono' : r.category ? 'cat' : 'mono'">{{ r.label }}</span><span class="count">{{ r.count }}</span>
                  </button>
                  <a v-else class="nav-row tree-leaf" :style="{ '--depth': r.depth }" :class="{ on: picked?.kind === 'template' && picked.id === r.leaf.sid, off: !usable(r.leaf) }" :href="`#/template/${r.leaf.sid}`" :title="`${r.leaf.name} · ${STATUS[r.leaf.status] || r.leaf.status}`">
                    <span class="dot" :class="statusClass(r.leaf.status)" aria-hidden="true"></span><span class="nav-name mono">{{ r.label }}</span>
                  </a>
                </template>
                <div v-if="!g.error && !g.templates.length" class="nav-row muted"><span class="nav-name">{{ query ? 'Ninguno coincide' : 'La cuenta no tiene templates todavía' }}</span></div>
              </template>
            </div>
          </section>
      </div>
    </aside>

    <main class="editor">
      <!-- UN TEMPLATE -->
      <template v-if="template">
        <div class="region-head">
          <span class="dot" :class="statusClass(template.status)" aria-hidden="true"></span><strong class="mono">{{ template.name }}</strong>
          <span class="count">{{ template.language }}</span>
        </div>
        <div class="region-body">
          <div class="page">
            <dl class="facts">
              <dt>Grupo</dt><dd>{{ groupLabel(template.account) }}<span v-if="accounts.find((a) => a.name === template.account)?.phone" class="mono muted"> {{ phoneLabel(accounts.find((a) => a.name === template.account).phone) }}</span><span v-if="accounts.find((a) => a.name === template.account)?.snapshot" class="snap">foto del {{ shortDate(accounts.find((a) => a.name === template.account).snapshot) }}</span> <span class="muted mono">{{ accounts.find((a) => a.name === template.account)?.sid }}</span></dd>
              <dt>Estado</dt><dd><span class="chip" :class="statusClass(template.status)">{{ STATUS[template.status] || template.status }}</span></dd>
              <dt>Categoría</dt><dd>{{ template.category || '—' }}</dd>
              <dt>Tipo</dt><dd>{{ template.types.join(' · ') }}</dd>
              <dt>Content SID</dt><dd><button type="button" class="btn-link mono" title="Copiar" @click="copy(template.sid)">{{ template.sid }}</button><span v-if="copied === template.sid" class="count"> copiado</span></dd>
              <dt>Creado</dt><dd>{{ shortDate(template.created) }} · cambiado {{ shortDate(template.updated) }}</dd>
            </dl>
            <p v-if="template.rejection" class="warn-line">Meta lo rechazó: {{ template.rejection }}</p>
            <div class="field-label">Cómo se ve, con los ejemplos de Twilio</div>
            <WaPreview :template="template" :values="template.variables" :sender="groupLabel(template.account)" />
            <template v-if="template.media?.length"><div class="field-label">Adjunto</div><p class="mono small">{{ template.media.join(' · ') }}</p></template>
            <template v-if="template.actions?.length"><div class="field-label">Botones</div>
              <ul class="small"><li v-for="a in template.actions" :key="a.title + a.type"><span class="mono">{{ a.type }}</span> · {{ a.title || '—' }}<span v-if="a.value" class="mono muted"> → {{ a.value }}</span></li></ul></template>
            <div class="field-label">Texto crudo</div>
            <pre class="raw">{{ template.body }}</pre>
          </div>
        </div>
      </template>

      <template v-else>
        <div class="region-head"><span>Templates de WhatsApp</span></div>
        <div class="region-body"><div class="page intro">
          <p>Elegí un template para ver cómo le llega al cliente en WhatsApp.</p>
          <p class="muted">Cada grupo es una cuenta de Twilio con su número ({{ accounts.map((a) => groupLabel(a.name)).join(', ') || '—' }}), y adentro sus templates ordenados por el prefijo del nombre, leídos en vivo (o de una foto, las marcadas así). Un template sólo se puede mandar desde la cuenta donde vive.</p>
        </div></div>
      </template>
    </main>

    <footer class="statusbar">
      <span v-if="apiError" class="bad-text">{{ apiError }}</span>
      <span v-else-if="accounts.some((a) => a.error)" class="bad-text">No se pudo leer la cuenta {{ accounts.filter((a) => a.error).map((a) => a.name).join(', ') }} de Twilio</span>
      <span v-else>Twilio al {{ clock(fetched) }} · {{ accounts.length }} grupos · {{ templates.length }} templates</span>
      <div class="layout-controls" role="group" aria-label="Tema y regiones visibles">
        <button ref="themeToggle" type="button" class="region-action theme-toggle"><span class="ui-icon" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="!!shown.sidebar" title="Mostrar u ocultar la lista" aria-label="Mostrar u ocultar la lista" @click="toggleSidebar"><span class="ui-icon" data-icon="sidebar" aria-hidden="true"></span></button>
      </div>
    </footer>
  </div>
</template>
