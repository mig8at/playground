<script setup>
/* Templates WA: los templates de WhatsApp de Twilio ordenados por comercio. A la izquierda, los GRUPOS: cada uno es una
 * cuenta de Twilio (Support, Grupo Alianza…) con sus comercios y su catálogo de templates; al centro, lo elegido. Qué template usa cada comercio lo lleva esta
 * herramienta (el backend no lo guarda: el messaging-service los busca por nombre + país), en assignments.json. */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { vResize, readSize, saveSize, fitRegions, cssSize, bindThemeToggle } from './workbench.js'

const templates = ref([])
const fetched = ref(null)
// las cuentas de Twilio configuradas (connectors/.env): { name, sid, templates, error }
const accounts = ref([])
const assignments = ref([])
const merchants = ref([])
const target = ref(localStorage.getItem('wa-templates.target') || 'qa')
const apiError = ref('')
const saving = ref(false)
const saveError = ref('')

// lo elegido: { kind: 'merchant', id } · { kind: 'template', sid }
const picked = ref(parseHash())
function parseHash() {
  const m = location.hash.match(/^#\/(merchant|template)\/([^/?]+)/)
  return m ? { kind: m[1], id: decodeURIComponent(m[2]) } : null
}
function go(kind, id) { location.hash = `#/${kind}/${encodeURIComponent(id)}` }
const onHash = () => { picked.value = parseHash() }

const STATUS = { approved: 'aprobado', pending: 'en revisión', received: 'en revisión', rejected: 'rechazado', unsubmitted: 'sin mandar a Meta', paused: 'pausado', disabled: 'deshabilitado' }
const statusClass = (s) => (s === 'approved' ? 'ok' : s === 'rejected' || s === 'disabled' ? 'bad' : 'warn')
const bySid = computed(() => Object.fromEntries(templates.value.map((t) => [t.sid, t])))
const usedBy = (sid) => assignments.value.filter((a) => a.templates.some((u) => u.sid === sid))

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
async function loadAssignments() {
  try { assignments.value = (await api('/api/assignments')).merchants } catch (e) { apiError.value = e.message }
}
async function loadMerchants() {
  try { merchants.value = (await api(`/api/merchants?target=${target.value}`)).merchants } catch (e) { merchants.value = []; apiError.value = `Comercios de ${target.value}: ${e.message}` }
}
watch(target, (t) => { localStorage.setItem('wa-templates.target', t); loadMerchants() })

let saveTimer = null
function save() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(async () => {
    saving.value = true
    try { assignments.value = (await api('/api/assignments', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ merchants: assignments.value }) })).merchants; saveError.value = '' }
    catch (e) { saveError.value = e.message }
    finally { saving.value = false }
  }, 400)
}

// ---- la izquierda ----
const query = ref('')
const adding = ref(false)
const norm = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const assignedList = computed(() => assignments.value.filter((a) => !query.value || norm(a.name).includes(norm(query.value)) || String(a.merchantId) === query.value))
const catalog = computed(() => templates.value.filter((t) => !query.value || norm(t.name).includes(norm(query.value)) || norm(t.body).includes(norm(query.value))))
const candidates = computed(() => {
  if (!adding.value || !query.value) return []
  const taken = new Set(assignments.value.map((a) => a.merchantId))
  return merchants.value.filter((m) => !taken.has(m.id) && (norm(m.name).includes(norm(query.value)) || String(m.id) === query.value)).slice(0, 30)
})
// ---- los grupos: una cuenta de Twilio, con sus comercios y sus templates ----
const groupLabel = (name) => { const a = accounts.value.find((x) => x.name === name); return a?.label || (name ? name[0].toUpperCase() + name.slice(1) : 'Sin grupo') }
// El grupo de un comercio: el que se le eligió; si no, la cuenta de su primer template; si no, ninguno.
const groupOf = (m) => m.account || bySid.value[m.templates[0]?.sid]?.account || ''
const groups = computed(() => {
  const list = accounts.value.map((a) => ({ ...a, label: groupLabel(a.name),
    merchants: assignedList.value.filter((m) => groupOf(m) === a.name),
    templates: catalog.value.filter((t) => t.account === a.name) }))
  const loose = assignedList.value.filter((m) => !accounts.value.some((a) => a.name === groupOf(m)))
  if (loose.length) list.push({ name: '', label: 'Sin grupo', merchants: loose, templates: [] })
  return list
})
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
    if (key === null || items.length === 1 || depth >= MAX_DEPTH) {
      for (const t of items) out.push({ leaf: t, label: t.name.split('_').slice(depth).join('_') })
    } else {
      const path = prefix + key + '_'
      out.push({ path, label: key, count: items.length, children: buildTree(items, depth + 1, path) })
    }
  }
  // carpetas primero, cada parte por nombre
  return out.sort((a, b) => (!!b.children - !!a.children) || a.label.localeCompare(b.label))
}
const openNodes = ref(new Set(JSON.parse(localStorage.getItem('wa-templates.open-nodes') || '[]')))
const nodeOpen = (g, path) => !!query.value || openNodes.value.has(g + ':' + path)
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
  walk(buildTree(g.templates), 0)
  return rows
}

const addTo = ref(localStorage.getItem('wa-templates.add-to') || 'support')
watch(addTo, (g) => { try { localStorage.setItem('wa-templates.add-to', g) } catch {} })
function startAdding(group) { if (group !== undefined) addTo.value = group; adding.value = true; query.value = '' }

function addMerchant(m) {
  assignments.value = [...assignments.value, { merchantId: m.id, name: m.name, account: addTo.value, target: target.value, notes: '', templates: [] }]
  adding.value = false; query.value = ''
  save(); go('merchant', m.id)
}

// ---- el centro ----
const merchant = computed(() => (picked.value?.kind === 'merchant' ? assignments.value.find((a) => String(a.merchantId) === picked.value.id) : null))
const template = computed(() => (picked.value?.kind === 'template' ? bySid.value[picked.value.id] : null))
const toAdd = ref('')
function addTemplate() {
  if (!merchant.value || !toAdd.value) return
  merchant.value.templates.push({ sid: toAdd.value, purpose: '', variables: {} })
  toAdd.value = ''; save()
}
function removeTemplate(i) { merchant.value.templates.splice(i, 1); save() }
const confirmRemove = ref(false)
function removeMerchant() {
  assignments.value = assignments.value.filter((a) => a !== merchant.value)
  confirmRemove.value = false; save(); location.hash = ''
}
// Lo que se le puede asignar, por grupo: primero el del comercio (de esa cuenta salen sus mensajes).
const available = computed(() => {
  const free = templates.value.filter((t) => !merchant.value?.templates.some((u) => u.sid === t.sid))
  const own = merchant.value ? groupOf(merchant.value) : ''
  return accounts.value.map((a) => ({ name: a.name, label: groupLabel(a.name) + (a.name === own ? ' · su grupo' : ''), templates: free.filter((t) => t.account === a.name) }))
    .filter((g) => g.templates.length).sort((x, y) => (y.name === own) - (x.name === own))
})
function setGroup(e) { merchant.value.account = e.target.value; save() }
const varKeys = (t) => {
  const keys = new Set(Object.keys(t?.variables || {}))
  for (const m of (t?.body || '').matchAll(/\{\{(\w+)\}\}/g)) keys.add(m[1])
  for (const a of t?.actions || []) for (const m of (a.value || '').matchAll(/\{\{(\w+)\}\}/g)) keys.add(m[1])
  return [...keys].sort((a, b) => Number(a) - Number(b) || a.localeCompare(b))
}
// El texto partido en trozos: lo fijo y cada {{n}}, para pintar la variable con lo que va en ella.
const pieces = (body) => (body || '').split(/(\{\{\w+\}\})/g).filter(Boolean).map((p) => { const m = p.match(/^\{\{(\w+)\}\}$/); return m ? { v: m[1] } : { t: p } })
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
  loadAssignments(); loadTemplates(); loadMerchants()
  timer = setInterval(() => { if (!document.hidden) loadTemplates() }, 60000)
})
onBeforeUnmount(() => { clearInterval(timer); window.removeEventListener('resize', onResize); window.removeEventListener('hashchange', onHash); themeBinding?.destroy?.() })
</script>

<template>
  <div class="workbench" :style="layoutVars">
    <aside v-show="shown.sidebar" class="sidebar" aria-label="Comercios y catálogo">
      <div class="rsz rsz-edge-right" v-resize="sidebarResize"></div>
      <div class="region-head">
        <span>Templates WA</span>
        <div class="region-actions">
          <button type="button" class="region-action" :aria-pressed="adding" title="Agregar un comercio de la base" aria-label="Agregar un comercio" @click="adding ? (adding = false, query = '') : startAdding()"><span class="ui-icon" data-icon="plus" aria-hidden="true"></span></button>
          <button type="button" class="region-action" title="Volver a leer Twilio" aria-label="Volver a leer Twilio" @click="loadTemplates(true)"><span class="ui-icon" data-icon="refresh" aria-hidden="true"></span></button>
        </div>
      </div>
      <div class="side-search">
        <input v-model="query" class="input input-sm" :placeholder="adding ? `Buscar un comercio en ${target}…` : 'Filtrar comercios y templates'" />
        <select v-if="adding" v-model="target" class="input input-sm target" title="De qué base salen los comercios">
          <option v-for="t in ['local', 'dev', 'qa', 'staging', 'prod']" :key="t" :value="t">{{ t }}</option>
        </select>
      </div>
      <div class="region-body">
        <template v-if="adding">
          <div class="add-to">
            <span>Al grupo</span>
            <select v-model="addTo" class="input input-xs">
              <option v-for="a in accounts" :key="a.name" :value="a.name">{{ groupLabel(a.name) }}</option>
            </select>
          </div>
          <div class="region-head group"><span>Comercios de {{ target }}</span><span class="count">{{ merchants.length }}</span></div>
          <button v-for="m in candidates" :key="m.id" type="button" class="nav-row" @click="addMerchant(m)">
            <span class="ui-icon" data-icon="plus" aria-hidden="true"></span><span class="nav-name">{{ m.name }}</span><span class="count">{{ m.id }}</span>
          </button>
          <div v-if="!query" class="nav-row muted"><span class="nav-name">Escribí el nombre o el id del comercio</span></div>
          <div v-else-if="!candidates.length" class="nav-row muted"><span class="nav-name">Ningún comercio sin asignar con «{{ query }}»</span></div>
        </template>
        <template v-else>
          <section v-for="g in groups" :key="g.name" class="group-block" :class="{ open: isOpen(g.name), broken: g.error }">
            <div class="group-head">
              <button type="button" class="group-tog" :aria-expanded="isOpen(g.name)" :title="g.sid || ''" @click="toggleGroup(g.name)">
                <span class="ui-icon chev" data-icon="chevron" aria-hidden="true"></span>
                <span class="group-name">{{ g.label }}</span>
                <span v-if="g.snapshot" class="snap" :title="`Foto del ${shortDate(g.snapshot)}, leída con la sesión de la consola: no se actualiza sola (wa-templates/CLAUDE.md)`">foto</span>
              </button>
              <span class="group-counts" :title="`${g.merchants.length} comercios · ${g.error ? 'sin leer' : g.templates.length + ' templates'}`">
                <span class="ui-icon" data-icon="merchant" aria-hidden="true"></span>{{ g.merchants.length }}
                <span class="ui-icon" data-icon="text" aria-hidden="true"></span>{{ g.error ? '!' : g.templates.length }}
              </span>
              <button v-if="g.name" type="button" class="region-action" :title="`Agregar un comercio a ${g.label}`" :aria-label="`Agregar un comercio a ${g.label}`" @click="startAdding(g.name)"><span class="ui-icon" data-icon="plus" aria-hidden="true"></span></button>
            </div>
            <div v-if="isOpen(g.name)" class="group-body">
              <div v-if="g.error" class="group-error" :title="g.error">No se pudo leer la cuenta: {{ g.error }}</div>
              <div class="sub-head">Comercios</div>
              <a v-for="a in g.merchants" :key="a.merchantId" class="nav-row" :class="{ on: picked?.kind === 'merchant' && picked.id === String(a.merchantId) }" :href="`#/merchant/${a.merchantId}`">
                <span class="ui-icon" data-icon="merchant" aria-hidden="true"></span><span class="nav-name">{{ a.name }}</span><span class="count">{{ a.templates.length }}</span>
              </a>
              <div v-if="!g.merchants.length" class="nav-row muted"><span class="nav-name">{{ query ? 'Ninguno coincide' : 'Ninguno todavía' }}</span></div>
              <template v-if="g.name">
                <div v-if="!g.error" class="sub-head">Templates</div>
                <template v-for="r in treeRows(g)" :key="r.path || r.leaf.sid">
                  <button v-if="r.children" type="button" class="nav-row tree-node" :style="{ '--depth': r.depth }" :aria-expanded="nodeOpen(g.name, r.path)" :title="`${r.path}… · ${r.count} templates`" @click="toggleNode(g.name, r.path)">
                    <span class="ui-icon chev" :class="{ open: nodeOpen(g.name, r.path) }" data-icon="chevron" aria-hidden="true"></span><span class="nav-name mono">{{ r.label }}</span><span class="count">{{ r.count }}</span>
                  </button>
                  <a v-else class="nav-row tree-leaf" :style="{ '--depth': r.depth }" :class="{ on: picked?.kind === 'template' && picked.id === r.leaf.sid }" :href="`#/template/${r.leaf.sid}`" :title="`${r.leaf.name} · ${STATUS[r.leaf.status] || r.leaf.status}`">
                    <span class="dot" :class="statusClass(r.leaf.status)" aria-hidden="true"></span><span class="nav-name mono">{{ r.label }}</span><span class="count">{{ usedBy(r.leaf.sid).length || '' }}</span>
                  </a>
                </template>
                <div v-if="!g.error && !g.templates.length" class="nav-row muted"><span class="nav-name">{{ query ? 'Ninguno coincide' : 'La cuenta no tiene templates todavía' }}</span></div>
              </template>
            </div>
          </section>
        </template>
      </div>
    </aside>

    <main class="editor">
      <!-- UN COMERCIO -->
      <template v-if="merchant">
        <div class="region-head">
          <span class="ui-icon" data-icon="merchant" aria-hidden="true"></span><strong>{{ merchant.name }}</strong>
          <span class="count">id {{ merchant.merchantId }} · {{ merchant.target }}</span>
          <select class="input input-xs group-select" :value="groupOf(merchant)" title="El grupo: la cuenta de Twilio desde la que se le escribe a sus clientes" @change="setGroup">
            <option value="" disabled>Sin grupo</option>
            <option v-for="a in accounts" :key="a.name" :value="a.name">{{ groupLabel(a.name) }}</option>
          </select>
          <div class="region-actions">
            <button type="button" class="region-action" title="Sacar el comercio de la lista" aria-label="Sacar el comercio" @click="confirmRemove = true"><span class="ui-icon" data-icon="trash" aria-hidden="true"></span></button>
          </div>
        </div>
        <div class="region-body">
          <div class="page">
            <div v-if="confirmRemove" class="confirm">
              <span>¿Sacar a {{ merchant.name }} de la lista? Se pierde lo anotado de sus {{ merchant.templates.length }} templates (los templates de Twilio no se tocan).</span>
              <span class="actions"><button type="button" class="btn btn-sm btn-destructive" @click="removeMerchant">Sacar</button><button type="button" class="btn btn-sm btn-outline" @click="confirmRemove = false">Cancelar</button></span>
            </div>
            <label class="field-label">Notas</label>
            <textarea v-model="merchant.notes" class="input notes" rows="2" placeholder="Para qué le escribimos a sus clientes, quién lo pidió, qué falta…" @input="save"></textarea>

            <div class="add-row">
              <select v-model="toAdd" class="input input-sm">
                <option value="">Asignarle un template de la cuenta…</option>
                <optgroup v-for="g in available" :key="g.name" :label="g.label">
                  <option v-for="t in g.templates" :key="t.sid" :value="t.sid">{{ t.name }} · {{ STATUS[t.status] || t.status }}</option>
                </optgroup>
              </select>
              <button type="button" class="btn btn-sm" :disabled="!toAdd" @click="addTemplate">Asignar</button>
            </div>

            <p v-if="!merchant.templates.length" class="empty">Todavía no tiene templates asignados.</p>
            <article v-for="(u, i) in merchant.templates" :key="u.sid" class="card">
              <template v-if="bySid[u.sid]">
                <header class="card-head">
                  <a class="tpl-name mono" :href="`#/template/${u.sid}`">{{ bySid[u.sid].name }}</a>
                  <span class="chip" :class="statusClass(bySid[u.sid].status)">{{ STATUS[bySid[u.sid].status] || bySid[u.sid].status }}</span>
                  <span class="chip plain" :class="{ warn: bySid[u.sid].account !== groupOf(merchant) }" :title="bySid[u.sid].account !== groupOf(merchant) ? 'Vive en otro grupo: el comercio no lo puede mandar desde su cuenta' : 'El grupo (la cuenta de Twilio) donde vive'">{{ groupLabel(bySid[u.sid].account) }}</span>
                  <span class="chip plain">{{ bySid[u.sid].category || 'sin categoría' }}</span>
                  <span class="chip plain">{{ bySid[u.sid].types.join(' · ') }}</span>
                  <button type="button" class="region-action push" title="Quitarle este template" aria-label="Quitar template" @click="removeTemplate(i)"><span class="ui-icon" data-icon="close" aria-hidden="true"></span></button>
                </header>
                <input v-model="u.purpose" class="input input-sm" placeholder="¿Para qué lo usa este comercio? (p. ej. continuar la solicitud tras validación)" @input="save" />
                <div class="bubble"><template v-for="(p, k) in pieces(bySid[u.sid].body)" :key="k"><span v-if="p.t">{{ p.t }}</span><mark v-else :title="`Ejemplo en Twilio: ${bySid[u.sid].variables[p.v] || '—'}`">{{ u.variables?.[p.v] || brace(p.v) }}</mark></template></div>
                <div v-if="bySid[u.sid].actions?.length" class="buttons"><span v-for="a in bySid[u.sid].actions" :key="a.title + a.type" class="wa-button" :title="a.value">{{ a.title || a.type }}</span></div>
                <table v-if="varKeys(bySid[u.sid]).length" class="vars">
                  <thead><tr><th>Variable</th><th>Qué va (en este comercio)</th><th>Ejemplo en Twilio</th></tr></thead>
                  <tbody>
                    <tr v-for="k in varKeys(bySid[u.sid])" :key="k">
                      <td class="mono">{{ brace(k) }}</td>
                      <td><input :value="u.variables?.[k] || ''" class="input input-xs" placeholder="p. ej. nombre del cliente" @input="(e) => { u.variables = { ...(u.variables || {}), [k]: e.target.value }; save() }" /></td>
                      <td class="example">{{ bySid[u.sid].variables[k] || '—' }}</td>
                    </tr>
                  </tbody>
                </table>
                <p v-if="bySid[u.sid].rejection" class="warn-line">Meta lo rechazó: {{ bySid[u.sid].rejection }}</p>
              </template>
              <template v-else>
                <header class="card-head"><span class="mono">{{ u.sid }}</span><span class="chip bad">no está en esta cuenta</span>
                  <button type="button" class="region-action push" aria-label="Quitar template" @click="removeTemplate(i)"><span class="ui-icon" data-icon="close" aria-hidden="true"></span></button></header>
                <p class="warn-line">Ninguna cuenta configurada lo devuelve: o se borró, o vive en una cuenta sin credencial en connectors/.env (los templates son por cuenta).</p>
              </template>
            </article>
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
              <dt>Grupo</dt><dd>{{ groupLabel(template.account) }}<span v-if="accounts.find((a) => a.name === template.account)?.snapshot" class="snap">foto del {{ shortDate(accounts.find((a) => a.name === template.account).snapshot) }}</span> <span class="muted mono">{{ accounts.find((a) => a.name === template.account)?.sid }}</span></dd>
              <dt>Estado</dt><dd><span class="chip" :class="statusClass(template.status)">{{ STATUS[template.status] || template.status }}</span></dd>
              <dt>Categoría</dt><dd>{{ template.category || '—' }}</dd>
              <dt>Tipo</dt><dd>{{ template.types.join(' · ') }}</dd>
              <dt>Content SID</dt><dd><button type="button" class="btn-link mono" title="Copiar" @click="copy(template.sid)">{{ template.sid }}</button><span v-if="copied === template.sid" class="count"> copiado</span></dd>
              <dt>Creado</dt><dd>{{ shortDate(template.created) }} · cambiado {{ shortDate(template.updated) }}</dd>
              <dt>Lo usan</dt><dd><template v-if="usedBy(template.sid).length"><a v-for="a in usedBy(template.sid)" :key="a.merchantId" class="used" :href="`#/merchant/${a.merchantId}`">{{ a.name }}</a></template><span v-else class="muted">ningún comercio de la lista</span></dd>
            </dl>
            <p v-if="template.rejection" class="warn-line">Meta lo rechazó: {{ template.rejection }}</p>
            <div class="field-label">Cómo se ve, con los ejemplos de Twilio</div>
            <div class="bubble"><template v-for="(p, k) in pieces(template.body)" :key="k"><span v-if="p.t">{{ p.t }}</span><mark v-else :title="brace(p.v)">{{ template.variables[p.v] || brace(p.v) }}</mark></template></div>
            <div v-if="template.actions?.length" class="buttons"><span v-for="a in template.actions" :key="a.title + a.type" class="wa-button" :title="a.value">{{ a.title || a.type }}</span></div>
            <template v-if="template.media?.length"><div class="field-label">Adjunto</div><p class="mono small">{{ template.media.join(' · ') }}</p></template>
            <template v-if="template.actions?.length"><div class="field-label">Botones</div>
              <ul class="small"><li v-for="a in template.actions" :key="a.title + a.type"><span class="mono">{{ a.type }}</span> · {{ a.title || '—' }}<span v-if="a.value" class="mono muted"> → {{ a.value }}</span></li></ul></template>
            <div class="field-label">Texto crudo</div>
            <pre class="raw">{{ template.body }}</pre>
          </div>
        </div>
      </template>

      <template v-else>
        <div class="region-head"><span>Templates de WhatsApp por comercio</span></div>
        <div class="region-body"><div class="page intro">
          <p>Elegí un comercio para ver qué templates usa, para qué y qué va en cada variable, o un template del catálogo para ver cómo se ve y quién lo usa.</p>
          <p class="muted">Cada grupo es una cuenta de Twilio ({{ accounts.map((a) => groupLabel(a.name)).join(', ') || '—' }}), con sus comercios y sus templates, leídos en vivo (o de una foto, las marcadas así): un template sólo se puede mandar desde la cuenta donde vive. Qué template usa cada comercio lo lleva esta herramienta: en el backend los templates no son por comercio.</p>
        </div></div>
      </template>
    </main>

    <footer class="statusbar">
      <span v-if="apiError" class="bad-text">{{ apiError }}</span>
      <span v-else-if="accounts.some((a) => a.error)" class="bad-text">No se pudo leer la cuenta {{ accounts.filter((a) => a.error).map((a) => a.name).join(', ') }} de Twilio</span>
      <span v-else-if="saveError" class="bad-text">No se guardó: {{ saveError }}</span>
      <span v-else>Twilio al {{ clock(fetched) }} · {{ templates.length }} templates · {{ assignments.length }} comercios{{ saving ? ' · guardando…' : '' }}</span>
      <div class="layout-controls" role="group" aria-label="Tema y regiones visibles">
        <button ref="themeToggle" type="button" class="region-action theme-toggle"><span class="ui-icon" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="!!shown.sidebar" title="Mostrar u ocultar la lista" aria-label="Mostrar u ocultar la lista" @click="toggleSidebar"><span class="ui-icon" data-icon="sidebar" aria-hidden="true"></span></button>
      </div>
    </footer>
  </div>
</template>
