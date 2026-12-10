<script setup>
/* Eco: los templates de WhatsApp de Twilio. A la izquierda, los GRUPOS: cada uno es una cuenta de Twilio con su
 * número («Grupo Alianza +57 312 777 2989»), y adentro sus templates en árbol por el prefijo del nombre (los grupos
 * internos, como onvacation, salen de ahí). Al centro, el template elegido como lo ve el cliente en WhatsApp.
 * Qué template va en cada grupo lo gestiona Claude, no esta interfaz: aquí se mira. */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import WaPreview from './WaPreview.vue'
// la galería: ejemplos que no se mandan a Meta pero cumplen lo que exige cada tipo (gallery.json)
import gallery from '../gallery.json'
import { vResize, readSize, saveSize, fitRegions, cssSize, bindThemeToggle } from './workbench.js'

const templates = ref([])
const fetched = ref(null)
// las cuentas de Twilio configuradas (connectors/.env): { name, sid, templates, error }
const accounts = ref([])
const apiError = ref('')

// lo elegido: { kind: 'template', id: <HX…> }
const picked = ref(parseHash())
function parseHash() {
  const m = location.hash.match(/^#\/(template|gallery)\/([^/?]+)/)
  return m ? { kind: m[1], id: decodeURIComponent(m[2]) } : null
}
const onHash = () => { picked.value = parseHash() }

const STATUS = { draft: 'borrador local', approved: 'aprobado', pending: 'en revisión', received: 'en revisión', rejected: 'rechazado', unsubmitted: 'sin mandar a Meta', paused: 'pausado', disabled: 'deshabilitado' }
const statusClass = (s) => (s === 'approved' ? 'ok' : s === 'rejected' || s === 'disabled' ? 'bad' : s === 'draft' ? 'draft' : 'warn')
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
// Lo que se muestra (decisión de Miguel, 2026-12-01): sin los rechazados y, de un mismo mensaje, sólo la ÚLTIMA versión
// aprobada (`otp`, `otp_v2`… son versiones de `otp`); si hay una más nueva en revisión, también, para verla llegar. Así se
// sabe cuál es la vigente. «Ver todo» (el ojo) muestra el historial completo.
const showAll = ref(localStorage.getItem('wa-templates.show-all') === '1')
function toggleShowAll() { showAll.value = !showAll.value; try { localStorage.setItem('wa-templates.show-all', showAll.value ? '1' : '0') } catch {} }
const versionOf = (t) => { const m = t.name.match(/^(.*)_v(\d+)$/); return m ? { base: m[1], n: Number(m[2]) } : { base: t.name, n: 1 } }
const DEAD = new Set(['rejected', 'disabled'])
function currentVersions(list) {
  const alive = list.filter((t) => !DEAD.has(t.status))
  const byBase = new Map()
  for (const t of alive) {
    const k = t.account + ':' + versionOf(t).base
    if (!byBase.has(k)) byBase.set(k, [])
    byBase.get(k).push(t)
  }
  const out = []
  for (const items of byBase.values()) {
    items.sort((a, b) => versionOf(b).n - versionOf(a).n)
    const approved = items.find((t) => t.status === 'approved')
    // la última aprobada, y las más nuevas que ella que siguen en camino (en revisión o sin mandar)
    for (const t of items) if (!approved || t === approved || versionOf(t).n > versionOf(approved).n) out.push(t)
  }
  return out
}
const visible = computed(() => (showAll.value ? templates.value : currentVersions(templates.value)))
const hiddenCount = computed(() => templates.value.length - visible.value.length)
const catalog = computed(() => visible.value.filter((t) => !query.value || norm(t.name).includes(norm(query.value)) || norm(t.body).includes(norm(query.value))))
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
// segmento del nombre, p. ej. onvacation en alianza), como carpeta padre; adentro, sus mensajes, cada uno con el ÍCONO
// de su categoría de Meta (2026-12-01: antes la categoría era otra carpeta; Miguel prefirió el ícono). SÓLO es grupo lo declarado en groups.json (2026-11-30): que dos nombres compartan el
// primer segmento no lo hace un grupo (en la principal salían `copy`, `confim`, `app`…). Todo lo demás va a la carpeta
// «sin grupo», al final, donde los prefijos compartidos siguen armando carpetas adentro.
// La categoría es lo único que Twilio da para agrupar, además del nombre: dice para qué es y cuánto cuesta. Un template
// sin mandar a Meta no tiene; Meta puede cambiarla al aprobar, y entonces el template se muda de carpeta
// (connectors/twilio/README.md: UTILITY que vuelve MARKETING).
// La categoría como ícono al lado del nombre: escudo, campana o megáfono; sin categoría (sin mandar a Meta), ninguno.
const CATEGORIES = {
  AUTHENTICATION: { label: 'Autenticación', icon: 'shield' },
  UTILITY: { label: 'Utilidad', icon: 'bell' },
  MARKETING: { label: 'Marketing', icon: 'megaphone' },
}
const CATEGORY_ORDER = { AUTHENTICATION: 0, UTILITY: 1, MARKETING: 2 }
const categoryOf = (t) => CATEGORIES[t.category] || null
// Los nodos de un número: sus grupos (declarados primero, después por nombre; abiertos los declarados) y al final la
// carpeta «sin grupo» con los sueltos, por categoría.
function groupNodes(g) {
  const declared = g.groups || []
  const inGroup = (t, grp) => t.name === grp || t.name.startsWith(grp + '_')
  const groups = declared.map((grp) => {
    const items = g.templates.filter((t) => inGroup(t, grp))
    // dentro de un grupo, el resto del nombre es UN mensaje: va entero, sin más carpetas
    const children = items.map((t) => ({ leaf: t, label: t.name.split('_').slice(1).join('_') || t.name })).sort(byLeaf)
    return { path: 'grp:' + grp, label: grp, count: items.length, children, internal: true }
  }).filter((n) => n.count || !query.value)
  const loose = g.templates.filter((t) => !declared.some((grp) => inGroup(t, grp)))
  // los sueltos también van en una carpeta, al final: así cada número tiene la misma forma (grupos y «sin grupo»)
  if (loose.length) groups.push({ path: 'pre:\u0000loose', label: 'sin grupo', count: loose.length, children: buildTree(loose, 0, 'loose/'), loose: true })
  return groups
}
// El orden de las hojas: primero lo que se puede mandar (aprobado), después lo que está en revisión, y al final lo que
// no se puede usar (sin mandar, rechazado, pausado o deshabilitado), atenuado.
const STATUS_RANK = { approved: 0, received: 1, pending: 1, paused: 2, unsubmitted: 3, draft: 3, rejected: 4, disabled: 4 }
const rank = (t) => STATUS_RANK[t.status] ?? 2
const usable = (t) => rank(t) < 2
// las hojas: primero lo que se puede mandar, después por categoría (autenticación, utilidad, marketing), después por nombre
const catRank = (t) => CATEGORY_ORDER[t.category] ?? 3
// La versión (`_v2`, `_v3`) no se muestra en la lista, por limpieza: está en el título al pasar el mouse y en el detalle.
// Con «ver todo» sí, porque ahí conviven varias versiones del mismo mensaje.
const leafLabel = (label) => (showAll.value ? label : label.replace(/_v\d+$/, ''))
const byLeaf = (a, b) => rank(a.leaf) - rank(b.leaf) || catRank(a.leaf) - catRank(b.leaf) || a.label.localeCompare(b.label)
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
  return out.sort((a, b) => (!!b.children - !!a.children) || (a.leaf && b.leaf ? byLeaf(a, b) : a.label.localeCompare(b.label)))
}
const openNodes = ref(new Set(JSON.parse(localStorage.getItem('wa-templates.open-nodes') || '[]')))
// Los grupos internos arrancan abiertos; las carpetas de prefijo, cerradas. El mismo conjunto guarda la
// excepción de cada una.
const openByDefault = (path) => path.startsWith('grp:')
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

// ---- la galería (el sidebar derecho) ----
// Un ejemplo de gallery.json en la forma que espera WaPreview (la misma que arma el servidor para un template de Twilio).
function fromSpec(item) {
  const types = item.spec.types || {}
  const kinds = Object.keys(types)
  const first = (k) => kinds.map((t) => types[t][k]).find((v) => v !== undefined)
  const media = first('media')
  return {
    name: item.spec.friendly_name, types: kinds, detail: types, variables: item.spec.variables || {},
    body: first('body') || '', media: Array.isArray(media) ? media : media ? [media] : [],
    actions: (first('actions') || []).map((a) => ({ type: a.type || 'QUICK_REPLY', title: a.title || a.copy_code_text || '', value: a.url || a.phone || a.id || '' })),
    category: item.category, status: item.notApprovable ? 'disabled' : 'approved',
  }
}
const examples = gallery.items.map((it) => ({ ...it, template: fromSpec(it) }))
const example = computed(() => (picked.value?.kind === 'gallery' ? examples.find((e) => e.id === picked.value.id) : null))
const specJSON = (e) => JSON.stringify(e.spec, null, 2)
// `{{n}}` armado en JS: escrito dentro de una interpolación del template, Vue lo lee como el cierre de la suya.
const brace = (v) => '{' + '{' + v + '}' + '}'
const shortDate = (s) => (s ? new Date(s).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')
const clock = (s) => (s ? new Date(s).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }) : '')
// La pestaña de Variables: los valores con que se ve el preview, por template (sólo en esta pantalla: no cambia Twilio).
const overrides = ref({})
const shownTemplate = computed(() => example.value?.template || template.value)
const shownKey = computed(() => (example.value ? `gallery:${example.value.id}` : template.value?.sid))
const valuesFor = (t, key) => ({ ...(t?.variables || {}), ...(overrides.value[key] || {}) })
const previewValues = computed(() => valuesFor(shownTemplate.value, shownKey.value))
// Dónde aparece cada variable: en el texto, el adjunto, un botón o el título de la tarjeta.
const VAR_RE = /\{\{(\w+)\}\}/g
function varsOf(t) {
  if (!t) return []
  const found = new Map()
  const scan = (text, where) => { for (const m of String(text || '').matchAll(VAR_RE)) { if (!found.has(m[1])) found.set(m[1], new Set()); found.get(m[1]).add(where) } }
  scan(t.body, 'texto')
  ;(t.media || []).forEach((m) => scan(m, 'adjunto'))
  ;(t.actions || []).forEach((a) => scan(JSON.stringify(a), 'botón'))
  for (const d of Object.values(t.detail || {})) { scan(d?.title, 'título'); scan(d?.subtitle, 'subtítulo'); (d?.cards || []).forEach((c) => scan(JSON.stringify(c), 'tarjeta')) }
  if ((t.types || []).includes('whatsapp/authentication') && !found.has('1')) found.set('1', new Set(['código (lo pone WhatsApp en su texto fijo)']))
  for (const k of Object.keys(t.variables || {})) if (!found.has(k)) found.set(k, new Set(['sin uso en el texto']))
  return [...found].sort((a, b) => Number(a[0]) - Number(b[0]) || a[0].localeCompare(b[0])).map(([n, w]) => ({ n, where: [...w].join(' · ') }))
}
const shownVars = computed(() => varsOf(shownTemplate.value))
function setVar(n, v) { const k = shownKey.value; overrides.value = { ...overrides.value, [k]: { ...(overrides.value[k] || {}), [n]: v } } }
const varsChanged = computed(() => Object.keys(overrides.value[shownKey.value] || {}).length > 0)
function resetVars() { const { [shownKey.value]: _, ...rest } = overrides.value; overrides.value = rest }
const auxTab = ref((() => { try { return localStorage.getItem('wa-templates.aux-tab') || 'variables' } catch { return 'variables' } })())
function pickAuxTab(t) { auxTab.value = t; try { localStorage.setItem('wa-templates.aux-tab', t) } catch { /* sin storage */ } }

// El template en la consola de Twilio (medido en la consola, 2026-12-01). La consola abre en la cuenta que tenga elegida:
// si está en otra, no lo encuentra.
const twilioURL = (t) => `https://console.twilio.com/us1/develop/sms/content-template-builder/template/${t.sid}`
const copied = ref('')
function copy(text) { navigator.clipboard?.writeText(text); copied.value = text; setTimeout(() => { if (copied.value === text) copied.value = '' }, 1200) }

// ---- la forma ----
const viewportW = ref(window.innerWidth)
const sidebarOpen = ref(readSize('wa-templates.sidebar-open', 1) !== 0)
const sidebarW = ref(readSize('wa-templates.sidebar-w', 300))
const auxOpen = ref(readSize('wa-templates.aux-open', 1) !== 0)
const auxW = ref(readSize('wa-templates.aux-w', 380))
const shown = computed(() => {
  const min = cssSize('--sidebar-min', 220)
  const [aux, sidebar] = fitRegions(viewportW.value - cssSize('--editor-min', 420), [
    { size: auxOpen.value ? auxW.value : 0, min },
    { size: sidebarOpen.value ? sidebarW.value : 0, min },
  ])
  return { sidebar, aux }
})
const layoutVars = computed(() => ({ '--sidebar-w': `${shown.value.sidebar}px`, '--auxiliarybar-w': `${shown.value.aux}px` }))
const auxResize = {
  label: 'Ancho de la galería', sign: -1, defaultValue: 380,
  min: () => cssSize('--sidebar-min', 220), max: () => viewportW.value - shown.value.sidebar - cssSize('--editor-min', 420),
  get: () => shown.value.aux,
  set: (v) => { if (!v) auxOpen.value = false; else { auxOpen.value = true; auxW.value = v } },
  reopen: () => auxW.value,
  commit: (v) => { saveSize('wa-templates.aux-open', v ? 1 : 0); if (v) saveSize('wa-templates.aux-w', auxW.value) },
}
const toggleAux = () => { auxOpen.value = !shown.value.aux; saveSize('wa-templates.aux-open', auxOpen.value ? 1 : 0) }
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
        <span>Eco</span>
        <div class="region-actions">
          <button type="button" class="region-action" :aria-pressed="showAll" :title="showAll ? 'Ocultar rechazados y versiones viejas' : `Ver todo: también ${hiddenCount} rechazados o versiones viejas`" :aria-label="showAll ? 'Ocultar rechazados y versiones viejas' : 'Ver rechazados y versiones viejas'" @click="toggleShowAll"><span class="ui-icon" :data-icon="showAll ? 'eye' : 'eye-off'" aria-hidden="true"></span></button>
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
                  <a v-else class="nav-row tree-leaf" :style="{ '--depth': r.depth }" :class="{ on: picked?.kind === 'template' && picked.id === r.leaf.sid, off: !usable(r.leaf) }" :href="`#/template/${encodeURIComponent(r.leaf.sid)}`" :title="`${r.leaf.name} · versión ${versionOf(r.leaf).n} · ${categoryOf(r.leaf)?.label || 'sin categoría'} · ${STATUS[r.leaf.status] || r.leaf.status}`">
                    <span class="dot" :class="statusClass(r.leaf.status)" aria-hidden="true"></span><span class="ui-icon cat-icon" :data-icon="categoryOf(r.leaf)?.icon" :title="categoryOf(r.leaf)?.label || 'Sin categoría'" :aria-label="categoryOf(r.leaf)?.label || 'Sin categoría'"></span><span class="nav-name mono">{{ leafLabel(r.label) }}</span><span v-if="r.leaf.backend?.length" class="in-use" :class="{ off: !r.leaf.backend.some((u) => u.enabled) }" :title="`Lo pide el backend: ${r.leaf.backend.map((u) => u.name + ' · ' + u.country + (u.enabled ? '' : ' (deshabilitada)')).join(', ')}`">en uso</span>
                  </a>
                </template>
                <div v-if="!g.error && !g.templates.length" class="nav-row muted"><span class="nav-name">{{ query ? 'Ninguno coincide' : 'La cuenta no tiene templates todavía' }}</span></div>
              </template>
            </div>
          </section>
      </div>
    </aside>

    <main class="editor">
      <!-- UN EJEMPLO DE LA GALERÍA -->
      <template v-if="example">
        <div class="region-head">
          <span class="ui-icon cat-icon" :data-icon="categoryOf(example.template)?.icon" aria-hidden="true"></span><strong>{{ example.title }}</strong>
          <span class="count mono">{{ example.type }}</span>
        </div>
        <div class="region-body">
          <div class="page">
            <p class="example-note">Ejemplo de la galería: no está en Twilio ni se manda a Meta. Para usarlo, Claude lo crea con <span class="mono">bin/pg twilio create</span> cambiando <span class="mono">{grupo}</span> por el grupo.</p>
            <dl class="facts">
              <dt>Tipo</dt><dd class="mono">{{ example.type }}</dd>
              <dt>Categoría</dt><dd>{{ example.notApprovable ? 'no se puede mandar a aprobación' : (categoryOf(example.template)?.label || '—') }}</dd>
              <dt>Para qué</dt><dd>{{ example.use }}</dd>
            </dl>
            <div class="field-label">Lo que cumple para Meta</div>
            <ul class="rules"><li v-for="r in example.rules" :key="r">{{ r }}</li></ul>
            <div class="field-label">Cómo se ve</div>
            <WaPreview :template="example.template" :values="previewValues" sender="Grupo de ejemplo" />
            <div class="field-label">Especificación <button type="button" class="btn-link" @click="copy(specJSON(example))">{{ copied === specJSON(example) ? 'copiada' : 'copiar' }}</button></div>
            <pre class="raw">{{ specJSON(example) }}</pre>
          </div>
        </div>
      </template>

      <!-- UN TEMPLATE -->
      <template v-else-if="template">
        <div class="region-head">
          <span class="dot" :class="statusClass(template.status)" aria-hidden="true"></span><strong class="mono">{{ template.name }}</strong>
          <span class="count">{{ template.language }}</span>
        </div>
        <div class="region-body">
          <div class="page">
            <dl class="facts">
              <dt>Grupo</dt><dd>{{ groupLabel(template.account) }}<span v-if="accounts.find((a) => a.name === template.account)?.phone" class="mono muted"> {{ phoneLabel(accounts.find((a) => a.name === template.account).phone) }}</span><span v-if="accounts.find((a) => a.name === template.account)?.snapshot" class="snap">foto del {{ shortDate(accounts.find((a) => a.name === template.account).snapshot) }}</span> <span class="muted mono">{{ accounts.find((a) => a.name === template.account)?.sid }}</span></dd>
              <template v-if="template.draft"><dt>Borrador</dt><dd><span class="mono">{{ template.draft }}</span><span class="muted">— todavía no está en Twilio: se crea con <span class="mono">bin/pg twilio create</span> cuando esté aprobado</span></dd></template>
              <dt>Lo pide el backend</dt><dd><template v-if="template.backend?.length"><span v-for="u in template.backend" :key="u.name + u.country" class="chip" :class="u.enabled ? 'ok' : 'bad'" :title="u.enabled ? 'Habilitada en la tabla del messaging-service' : 'DESHABILITADA en la tabla del messaging-service: no se manda'"><span class="mono">{{ u.name }}</span> · {{ u.country }}{{ u.enabled ? '' : ' · deshabilitada' }}</span></template><span v-else class="muted">ninguna fila del messaging-service lo usa (según la foto de la tabla)</span></dd>
              <dt>Estado</dt><dd><span class="chip" :class="statusClass(template.status)">{{ STATUS[template.status] || template.status }}</span></dd>
              <dt>Categoría</dt><dd>{{ template.category || '—' }}</dd>
              <dt>Tipo</dt><dd>{{ template.types.join(' · ') }}</dd>
              <dt>Content SID</dt><dd v-if="template.draft" class="muted">—</dd><dd v-else><button type="button" class="btn-link mono" title="Copiar" @click="copy(template.sid)">{{ template.sid }}</button><span v-if="copied === template.sid" class="count"> copiado</span> <a class="btn-link" :href="twilioURL(template)" target="_blank" rel="noopener" :title="`Abre la consola de Twilio. Se ve si la consola está en la cuenta ${groupLabel(template.account)}`">ver en Twilio</a></dd>
              <dt>Creado</dt><dd>{{ shortDate(template.created) }} · cambiado {{ shortDate(template.updated) }}</dd>
            </dl>
            <p v-if="template.rejection" class="warn-line">Meta lo rechazó: {{ template.rejection }}</p>
            <div class="field-label">{{ varsChanged ? 'Cómo se ve con tus valores (pestaña Variables)' : template.draft ? 'Así se verá en WhatsApp cuando esté publicado (borrador local, con los ejemplos de la spec)' : 'Cómo se ve, con los ejemplos de Twilio' }}</div>
            <WaPreview :template="template" :values="previewValues" :sender="groupLabel(template.account)" />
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

    <aside v-show="shown.aux" class="auxiliarybar" aria-label="Variables y galería">
      <div class="rsz rsz-edge-left" v-resize="auxResize"></div>
      <div class="tabs" role="tablist">
        <button type="button" class="tab" role="tab" :aria-selected="auxTab === 'variables'" @click="pickAuxTab('variables')"><span class="tab-label"><span>Variables</span></span><span v-if="shownVars.length" class="count">{{ shownVars.length }}</span></button>
        <button type="button" class="tab" role="tab" :aria-selected="auxTab === 'gallery'" @click="pickAuxTab('gallery')"><span class="tab-label"><span>Galería</span></span><span class="count">{{ examples.length }}</span></button>
      </div>
      <div v-if="auxTab === 'variables'" class="region-body vars">
        <template v-if="shownTemplate">
          <p class="gallery-note">Lo que cambia en cada envío de <span class="mono">{{ shownTemplate.name }}</span>. Probá valores: el preview del centro cambia en vivo. No toca Twilio; el valor real lo pone el backend al mandar.</p>
          <p v-if="!shownVars.length" class="gallery-note">Este template no tiene variables: sale siempre igual.</p>
          <label v-for="v in shownVars" :key="v.n" class="var-row">
            <span class="var-head"><span class="mono var-n">{{ '{' + '{' + v.n + '}' + '}' }}</span><span class="muted small">{{ v.where }}</span></span>
            <input class="input" type="text" :value="previewValues[v.n] ?? ''" :placeholder="v.where.startsWith('código') ? '483920' : 'vacío'" @input="setVar(v.n, $event.target.value)" />
            <span v-if="shownTemplate.variables?.[v.n] !== undefined && (overrides[shownKey] || {})[v.n] !== undefined && (overrides[shownKey] || {})[v.n] !== shownTemplate.variables[v.n]" class="muted small">ejemplo: <span class="mono">{{ shownTemplate.variables[v.n] }}</span></span>
          </label>
          <button v-if="varsChanged" type="button" class="btn-link" @click="resetVars">Volver a los ejemplos</button>
          <p v-if="shownVars.length" class="gallery-note">Para Meta: ninguna variable al principio ni al final del texto, ni dos pegadas; en un botón o un adjunto, sólo al final de una URL fija.</p>
        </template>
        <p v-else class="gallery-note">Elegí un template (o un ejemplo de la galería) para ver y probar sus variables.</p>
      </div>
      <div v-else class="region-body gallery">
        <p class="gallery-note">Templates de ejemplo que cumplen lo que exige Meta para cada tipo. No se mandan: son para copiar.</p>
        <a v-for="e in examples" :key="e.id" class="gallery-item" :class="{ on: picked?.kind === 'gallery' && picked.id === e.id }" :href="`#/gallery/${e.id}`">
          <div class="gallery-head">
            <span class="ui-icon cat-icon" :data-icon="categoryOf(e.template)?.icon" aria-hidden="true"></span>
            <strong>{{ e.title }}</strong>
            <span class="chip" :class="e.notApprovable ? 'warn' : 'plain'">{{ e.notApprovable ? 'sólo respuesta' : (categoryOf(e.template)?.label || '') }}</span>
          </div>
          <WaPreview :template="e.template" :values="e.template.variables" sender="Grupo de ejemplo" />
        </a>
      </div>
    </aside>

    <footer class="statusbar">
      <span v-if="apiError" class="bad-text">{{ apiError }}</span>
      <span v-else-if="accounts.some((a) => a.error)" class="bad-text">No se pudo leer la cuenta {{ accounts.filter((a) => a.error).map((a) => a.name).join(', ') }} de Twilio</span>
      <span v-else>Twilio al {{ clock(fetched) }} · {{ accounts.length }} grupos · {{ visible.length }} templates{{ hiddenCount && !showAll ? ` · ${hiddenCount} ocultos (rechazados o versiones viejas)` : '' }}</span>
      <div class="layout-controls" role="group" aria-label="Tema y regiones visibles">
        <button ref="themeToggle" type="button" class="region-action theme-toggle"><span class="ui-icon" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="!!shown.sidebar" title="Mostrar u ocultar la lista" aria-label="Mostrar u ocultar la lista" @click="toggleSidebar"><span class="ui-icon" data-icon="sidebar" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="!!shown.aux" title="Mostrar u ocultar variables y galería" aria-label="Mostrar u ocultar variables y galería" @click="toggleAux"><span class="ui-icon" data-icon="detail" aria-hidden="true"></span></button>
      </div>
    </footer>
  </div>
</template>
