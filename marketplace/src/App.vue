<script setup>
/* VITRINA — el prototipo del marketplace por cupo, en el orden INVERTIDO.
 *
 * Hoy una solicitud arranca por el comercio y el monto, y después dice qué entidades lo aprueban. Acá va al revés: la
 * persona escribe sus datos, se simulan las centrales (Experian, Ágil Data, TusDatos), cada entidad la perfila UNA vez
 * y le pone un tope, y recién al final se recorren los comercios: cada producto muestra con qué entidades de SU
 * comercio se puede pagar, y cuánto quedaría la cuota con cada una. El motor es server/engine.go.
 *
 * El modo de datos reales (el catálogo traído de la tienda de Pullman y el cupo de prod por los conectores) queda
 * escondido detrás de «Mostrar datos reales» en el menú.
 *
 * Los datos de la persona no se guardan en ningún lado: ni en la URL ni en el navegador. Sólo se recuerdan las
 * preferencias de la interfaz (anchos, el perfil de prueba, si se ven los productos que no alcanzan).
 */
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { vResize, readSize, saveSize, readPref, savePref, fitRegions, cssSize, bindThemeToggle, bindMenu } from './workbench.js'

const PROFILES = [
  { id: 'auto', label: 'Según la cédula' },
  { id: 'good', label: 'Bueno' },
  { id: 'medium', label: 'Medio' },
  { id: 'independent', label: 'Independiente sin aportes' },
  { id: 'rejected', label: 'Con negativos' },
]
const KIND_ICON = { vehicle: 'move', accessory: 'shield', phone: 'phone', laptop: 'code', tablet: 'image', console: 'play', watch: 'clock', tv: 'video', health: 'plus' }
const DECISION = { approved: 'Aprobada', rejected: 'Rechazada', own_flow: 'Decide en su flujo', unknown: 'Sin evaluar' }
/* Los dos modos. «De ejemplo» (el de siempre): comercios y productos de catalog.json y el cupo del motor simulado; no
 * toca ninguna base. «Reales»: sólo los comercios con su catálogo traído de la tienda (marketplace/scrape) y el cupo del
 * motor de conectores (prod por Redash, sólo lectura). */
const MODES = [
  { id: 'demo', label: 'De ejemplo', hint: 'Comercios, productos y cupo simulados: no toca ninguna base' },
  { id: 'real', label: 'Reales', hint: 'Catálogo traído de la tienda y cupo leído de prod (sólo lectura)' },
]
const TARGETS = ['prod', 'qa']
const RAIL = { 0: 'riel 0', 1: 'riel 1 · externa', 2: 'riel 2 · CreditopX', 3: 'riel 3', 4: 'riel 4 · en casa' }

const money = (v) => `$${Math.round(v).toLocaleString('es-CO')}`
const installment = (amount, rate, n) => (rate ? (amount * rate) / (1 - (1 + rate) ** -n) : amount / n)
const percent = (rate) => `${(rate * 100).toFixed(2).replace('.', ',')} %`
/** A lo sumo cuatro plazos repartidos, siempre con el más largo: la tabla de cuotas no necesita los dieciocho de Su+pay. */
function someTerms(terms = []) {
  if (terms.length <= 4) return terms
  const out = [0, 1, 2, 3].map((i) => terms[Math.round((i * (terms.length - 1)) / 3)])
  return [...new Set(out)]
}

// ── el cliente ──
/* La persona de EJEMPLO con que abre el modo simulado (con el nombre de Miguel y una cédula ficticia, elegida porque su cédula da un resultado variado: 10
 * de 14 entidades le dan cupo y otras la rechazan). En el modo de datos reales el formulario arranca vacío: esa cédula
 * se consultaría en prod. */
const DEMO_CLIENT = { firstName: 'Miguel Ángel', lastName: 'Ochoa Torres', document: '1000000006', issueDate: '2012-03-15',
  email: 'miguel.ochoa@example.com', phone: '3001234567', authorized: true }
const EMPTY_CLIENT = { firstName: '', lastName: '', document: '', issueDate: '', email: '', phone: '', authorized: false }
const form = reactive({ ...EMPTY_CLIENT })
const fieldErrors = ref({})
const profile = ref(readPref('marketplace.profile', 'auto'))
const pickProfile = (id) => { profile.value = id; savePref('marketplace.profile', id); if (evaluation.value) evaluate() }
/* «Mostrar datos reales» (apagado por defecto): sin él no se ve el selector y el modo es siempre el de ejemplo. */
const showReal = ref(readPref('marketplace.show-real', false) === true)
const mode = ref(showReal.value && readPref('marketplace.mode', 'demo') === 'real' ? 'real' : 'demo')
function toggleShowReal() {
  showReal.value = !showReal.value; savePref('marketplace.show-real', showReal.value)
  if (!showReal.value) pickMode('demo')
}
const engine = computed(() => (mode.value === 'real' ? 'connectors' : 'sim'))
async function pickMode(id) {
  if (mode.value === id) return
  const again = !!evaluation.value
  mode.value = id; savePref('marketplace.mode', id)
  evaluation.value = null; selectedId.value = ''; merchantFilter.value = 'all'; fieldErrors.value = {}
  await loadCatalog()
  if (id === 'demo') { loadDemoClient(); return }
  Object.assign(form, EMPTY_CLIENT) // la persona de ejemplo no se consulta en prod
  if (again) evaluate()
}
const target = ref(readPref('marketplace.target', 'prod'))
const pickTarget = (t) => { target.value = t; savePref('marketplace.target', t); if (evaluation.value) evaluate() }
const engineLabel = computed(() => engine.value === 'sim'
  ? `todo simulado · perfil ${PROFILES.find((p) => p.id === profile.value)?.label}`
  : `cupo de ${target.value} (sólo lectura) · catálogo de la tienda`)
/** El nombre de un comercio: el real si el motor de conectores lo trajo, si no el del catálogo. */
const merchantName = (m) => evaluation.value?.merchantNames?.[m.id] || m.name
const merchantById = computed(() => Object.fromEntries(catalog.value.merchants.map((m) => [m.id, m])))

const catalog = ref({ merchants: [] })
const evaluation = ref(null)
const loading = ref(false)
const apiError = ref('')
const activity = ref([])
const engines = ref([])

async function loadCatalog() {
  try {
    const r = await fetch(`/api/catalog?source=${mode.value}`)
    if (!r.ok) throw new Error((await r.json()).error || r.statusText)
    catalog.value = await r.json()
    apiError.value = ''
  } catch (e) { apiError.value = `Sin API: ${e.message}` }
}
async function loadSide() {
  try { activity.value = await (await fetch('/api/activity')).json() } catch { /* la consola puede esperar */ }
  try { engines.value = await (await fetch('/api/engines')).json() } catch { /* idem */ }
}

async function evaluate() {
  loading.value = true
  fieldErrors.value = {}
  apiError.value = ''
  try {
    const r = await fetch('/api/evaluate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client: { ...form, document: form.document.trim(), phone: form.phone.trim(), email: form.email.trim() }, profile: profile.value, engine: engine.value, target: target.value }),
    })
    const body = await r.json()
    if (r.status === 422) { fieldErrors.value = body.fields || {}; return }
    if (!r.ok) throw new Error(body.error || r.statusText)
    evaluation.value = body
    selectedId.value = ''
  } catch (e) { apiError.value = e.message } finally { loading.value = false; loadSide() }
}
function reset() {
  Object.assign(form, EMPTY_CLIENT)
  evaluation.value = null; fieldErrors.value = {}; selectedId.value = ''
}
/** Carga la persona de ejemplo y la evalúa: es como abre el modo simulado. */
function loadDemoClient() {
  Object.assign(form, DEMO_CLIENT)
  fieldErrors.value = {}; selectedId.value = ''
  evaluate()
}

// ── los productos ──
const merchantFilter = ref('all')
const showOut = ref(readPref('marketplace.show-out', false))
const selectedId = ref('')

/** Las formas de pagar un producto: las entidades de SU comercio que le dieron cupo para al menos su precio, de la
 *  cuota más baja (al plazo más largo) a la más alta. Las demás entidades del comercio van aparte, con su porqué. */
function paymentOptions(merchantId, price) {
  const offers = (evaluation.value?.offers || []).filter((o) => o.merchantId === merchantId)
  const options = offers
    .filter((o) => o.decision === 'approved' && o.terms?.length && o.maxAmount >= price && price >= (o.minAmount || 0))
    .map((o) => { const longest = Math.max(...o.terms); return { ...o, longest, from: installment(price, o.monthlyRate, longest) } })
    .sort((a, b) => a.from - b.from)
  const blocked = offers
    .filter((o) => !options.some((x) => x.lenderId === o.lenderId))
    .map((o) => ({ ...o, why: o.decision !== 'approved' ? o.reason
      : price < (o.minAmount || 0) ? `Financia desde ${money(o.minAmount)}: el producto vale menos`
      : `Su cupo es de ${money(o.maxAmount)}, no alcanza` }))
  return { options, blocked }
}
const products = computed(() => catalog.value.merchants.flatMap((m) => m.products.map((p) => {
  const { options, blocked } = evaluation.value ? paymentOptions(m.id, p.price) : { options: [], blocked: [] }
  return { ...p, merchantId: m.id, merchantName: merchantName(m), options, blocked, fits: options.length > 0, best: options[0] || null }
})))
const fitCount = (id) => products.value.filter((p) => (id === 'all' || p.merchantId === id) && p.fits).length
const totalCount = (id) => products.value.filter((p) => id === 'all' || p.merchantId === id).length
const visible = computed(() => products.value
  .filter((p) => merchantFilter.value === 'all' || p.merchantId === merchantFilter.value)
  .filter((p) => showOut.value || p.fits)
  .sort((a, b) => (b.fits - a.fits) || a.price - b.price))
const realCount = computed(() => products.value.filter((p) => p.url).length)
const selected = computed(() => products.value.find((p) => p.id === selectedId.value) || null)
const merchantOffers = computed(() => (evaluation.value?.offers || []).filter((o) => !selected.value || o.merchantId === selected.value.merchantId))
/** Las entidades evaluadas (una vez cada una), con los comercios donde están. */
const entities = computed(() => (evaluation.value?.entities || []).map((e) => ({
  ...e, where: e.merchants.map((id) => merchantById.value[id]?.name || id).join(' · '),
})).sort((a, b) => (b.decision === 'approved') - (a.decision === 'approved') || b.maxAmount - a.maxAmount))
const bureau = computed(() => evaluation.value?.bureau || null)

function pick(p) { if (!p.fits && !showOut.value) return; selectedId.value = p.id; if (!shown.value.aux) toggle('aux', auxOpen) }

// ── el menú del editor ──
const editorMenu = ref(null)
let menuBinding = null

// ── la disposición (como el resto: anchos guardados, lo que se pinta se deriva) ──
const viewportW = ref(window.innerWidth)
const viewportH = ref(window.innerHeight)
const sidebarOpen = ref(readSize('marketplace.sidebar-open', 1) !== 0)
const sidebarW = ref(readSize('marketplace.sidebar-w', 300))
const auxOpen = ref(readSize('marketplace.aux-open', 1) !== 0)
const auxW = ref(readSize('marketplace.aux-w', 340))
const panelOpen = ref(readSize('marketplace.panel-open', 0) !== 0)
const panelH = ref(readSize('marketplace.panel-h', 200))
const shown = computed(() => {
  const min = cssSize('--sidebar-min', 240)
  const [aux, sidebar] = fitRegions(viewportW.value - cssSize('--editor-min', 360), [
    { size: auxOpen.value ? auxW.value : 0, min },
    { size: sidebarOpen.value ? sidebarW.value : 0, min },
  ])
  const [panel] = fitRegions(viewportH.value - 240, [{ size: panelOpen.value ? panelH.value : 0, min: cssSize('--panel-min', 124) }])
  return { sidebar, aux, panel }
})
const layoutVars = computed(() => ({ '--sidebar-w': `${shown.value.sidebar}px`, '--auxiliarybar-w': `${shown.value.aux}px`, '--panel-h': `${shown.value.panel}px` }))
const resizeOf = (key, w, open, sign, other, label, def) => ({
  label, sign, defaultValue: def,
  min: () => cssSize('--sidebar-min', 240), max: () => viewportW.value - shown.value[other] - cssSize('--editor-min', 360),
  get: () => shown.value[key],
  set: (v) => { if (!v) open.value = false; else { open.value = true; w.value = v } },
  reopen: () => w.value,
  commit: (v) => { saveSize(`marketplace.${key}-open`, v ? 1 : 0); if (v) saveSize(`marketplace.${key}-w`, w.value) },
})
const sidebarResize = resizeOf('sidebar', sidebarW, sidebarOpen, 1, 'aux', 'Ancho del cliente', 300)
const auxResize = resizeOf('aux', auxW, auxOpen, -1, 'sidebar', 'Ancho del detalle', 340)
const panelResize = {
  label: 'Alto de la consola', axis: 'y', sign: -1, defaultValue: 200,
  min: () => cssSize('--panel-min', 124), max: () => viewportH.value - 240,
  get: () => shown.value.panel,
  set: (v) => { if (!v) panelOpen.value = false; else { panelOpen.value = true; panelH.value = v } },
  reopen: () => panelH.value,
  commit: (v) => { saveSize('marketplace.panel-open', v ? 1 : 0); if (v) saveSize('marketplace.panel-h', panelH.value) },
}
const toggle = (key, open) => { open.value = !shown.value[key]; saveSize(`marketplace.${key}-open`, open.value ? 1 : 0) }
function togglePanel(open = !shown.value.panel) { panelOpen.value = open; saveSize('marketplace.panel-open', open ? 1 : 0); if (open) loadSide() }
const consoleTab = ref(readPref('marketplace.console-tab', 'steps'))
const pickConsoleTab = (id) => { consoleTab.value = id; savePref('marketplace.console-tab', id) }

const onWindowResize = () => { viewportW.value = window.innerWidth; viewportH.value = window.innerHeight }
const themeToggle = ref(null)
let themeBinding = null
onMounted(() => {
  window.addEventListener('resize', onWindowResize)
  if (themeToggle.value) themeBinding = bindThemeToggle(themeToggle.value)
  if (editorMenu.value) menuBinding = bindMenu(editorMenu.value, {
    label: 'Opciones de los productos',
    getItems: () => [
      { id: 'show-out', label: 'Ver los que no alcanzan', checked: showOut.value },
      { id: 'show-real', label: 'Mostrar datos reales (Pullman y prod)', checked: showReal.value },
      { separator: true },
      ...(engine.value === 'sim'
        ? PROFILES.map((p) => ({ id: `profile:${p.id}`, label: `Perfil de prueba: ${p.label}`, selected: profile.value === p.id }))
        : TARGETS.map((t) => ({ id: `target:${t}`, label: `Ambiente: ${t}`, selected: target.value === t }))),
    ],
    // bindMenu pasa el id de la opción, no la opción
    onSelect: (id) => {
      if (id === 'show-out') { showOut.value = !showOut.value; savePref('marketplace.show-out', showOut.value) }
      else if (id === 'show-real') toggleShowReal()
      else if (id.startsWith('profile:')) pickProfile(id.slice(8))
      else if (id.startsWith('target:')) pickTarget(id.slice(7))
    },
  })
  loadCatalog().then(() => { if (mode.value === 'demo') loadDemoClient() })
  loadSide()
})
onBeforeUnmount(() => { window.removeEventListener('resize', onWindowResize); themeBinding?.destroy?.(); menuBinding?.destroy?.() })
</script>

<template>
  <div class="workbench" :style="layoutVars">
    <aside v-show="shown.sidebar" class="sidebar" aria-label="El cliente y los comercios">
      <div class="rsz rsz-edge-right" v-resize="sidebarResize"></div>
      <div class="region-head">
        <span>Cliente</span>
        <div class="region-actions">
          <button v-if="mode === 'demo'" type="button" class="region-action" title="Cargar la persona de ejemplo" aria-label="Cargar la persona de ejemplo" @click="loadDemoClient"><span class="ui-icon" data-icon="person" aria-hidden="true"></span></button>
          <button type="button" class="region-action" title="Empezar con otro cliente" aria-label="Empezar con otro cliente" @click="reset"><span class="ui-icon" data-icon="eraser" aria-hidden="true"></span></button>
        </div>
      </div>
      <div class="region-body">
        <form class="client-form" novalidate @submit.prevent="evaluate">
          <div v-if="showReal" class="field">
            <span class="label">Datos</span>
            <div class="toggle-group toggle-outline toggle-joined" role="radiogroup" aria-label="Datos">
              <button v-for="m in MODES" :key="m.id" type="button" class="toggle" role="radio" :title="m.hint"
                      :aria-checked="mode === m.id" :aria-pressed="mode === m.id" @click="pickMode(m.id)">{{ m.label }}</button>
            </div>
          </div>
          <div class="pair">
            <label class="field"><span class="label">Nombre</span><input v-model="form.firstName" class="input" autocomplete="off" />
              <span v-if="fieldErrors.firstName" class="field-error">{{ fieldErrors.firstName }}</span></label>
            <label class="field"><span class="label">Apellidos</span><input v-model="form.lastName" class="input" autocomplete="off" />
              <span v-if="fieldErrors.lastName" class="field-error">{{ fieldErrors.lastName }}</span></label>
          </div>
          <div class="pair">
            <label class="field"><span class="label">Cédula</span><input v-model="form.document" class="input" inputmode="numeric" autocomplete="off" />
              <span v-if="fieldErrors.document" class="field-error">{{ fieldErrors.document }}</span></label>
            <label class="field"><span class="label">Fecha de expedición</span><input v-model="form.issueDate" class="input" type="date" />
              <span v-if="fieldErrors.issueDate" class="field-error">{{ fieldErrors.issueDate }}</span></label>
          </div>
          <label class="field"><span class="label">Correo</span><input v-model="form.email" class="input" type="email" autocomplete="off" />
            <span v-if="fieldErrors.email" class="field-error">{{ fieldErrors.email }}</span></label>
          <label class="field"><span class="label">Celular</span><input v-model="form.phone" class="input" inputmode="tel" autocomplete="off" />
            <span v-if="fieldErrors.phone" class="field-error">{{ fieldErrors.phone }}</span></label>
          <label class="checkbox-row consent"><input v-model="form.authorized" class="checkbox" type="checkbox" />
            <span>Autorizo el tratamiento de mis datos y la consulta en centrales de riesgo</span></label>
          <span v-if="fieldErrors.authorized" class="field-error">{{ fieldErrors.authorized }}</span>
          <button class="btn" type="submit" :disabled="loading">{{ loading ? 'Evaluando…' : 'Ver lo que puedo llevar' }}</button>
          <span class="field-hint">{{ engineLabel }}</span>
        </form>
        <div class="region-head group"><span>Comercios</span></div>
        <button type="button" class="row" :class="{ on: merchantFilter === 'all' }" @click="merchantFilter = 'all'">
          <span class="ui-icon" data-icon="apps" aria-hidden="true"></span><span>Todos</span>
          <span class="row-meta">{{ evaluation ? `${fitCount('all')} / ${totalCount('all')}` : totalCount('all') }}</span>
        </button>
        <button v-for="m in catalog.merchants" :key="m.id" type="button" class="row" :class="{ on: merchantFilter === m.id }" @click="merchantFilter = m.id">
          <span class="ui-icon" data-icon="merchant" aria-hidden="true"></span><span>{{ merchantName(m) }}</span>
          <span class="row-meta" :title="m.scraped ? `Catálogo de ${m.scraped.source}, traído el ${new Date(m.scraped.fetchedAt).toLocaleDateString('es-CO')}` : 'Productos de ejemplo'">{{ evaluation ? `${fitCount(m.id)} / ${totalCount(m.id)}` : totalCount(m.id) }}</span>
        </button>
      </div>
    </aside>

    <main class="editor">
      <div class="region-head">
        <span>Productos</span>
        <div class="region-actions">
          <button ref="editorMenu" type="button" class="region-action" title="Opciones de los productos" aria-label="Opciones de los productos"><span class="ui-icon" data-icon="more" aria-hidden="true"></span></button>
        </div>
      </div>
      <div v-if="evaluation" class="subband">
        <span class="grow" v-if="evaluation.approved"><strong>Hasta {{ money(evaluation.topAmount) }}</strong> · {{ evaluation.approved }} de {{ evaluation.entities?.length || evaluation.offers.length }} entidades le dan cupo</span>
        <span class="grow" v-else><strong>Sin cupo</strong> · ninguna entidad aprobó con este perfil</span>
        <span class="count" :class="{ filtered: !showOut }">{{ visible.length }} / {{ totalCount(merchantFilter) }}</span>
      </div>
      <div class="region-body">
        <div v-if="apiError" class="alert alert-bad" style="margin: 12px"><div class="alert-title">{{ apiError }}</div></div>
        <div v-if="mode === 'real' && !catalog.merchants.length" class="empty">
          <div class="empty-head">
            <div class="empty-media"><span class="ui-icon" data-icon="merchant" aria-hidden="true"></span></div>
            <div class="empty-title">Todavía no hay catálogo real</div>
            <div class="empty-desc">Se trae de la tienda con <code>make marketplace-scrape</code>. Mientras, el modo «De ejemplo» funciona sin datos reales.</div>
          </div>
        </div>
        <div v-else-if="!evaluation" class="empty">
          <div class="empty-head">
            <div class="empty-media"><span class="ui-icon" data-icon="person" aria-hidden="true"></span></div>
            <div class="empty-title">Escribí los datos del cliente</div>
            <div class="empty-desc">Primero se perfila a la persona y cada entidad le pone un tope; después aparecen los productos de todos los comercios que puede pagar, y con qué entidades. Nadie escribe un monto.</div>
          </div>
        </div>
        <div v-else-if="!visible.length" class="empty">
          <div class="empty-head">
            <div class="empty-title">Ningún producto le alcanza</div>
            <div class="empty-desc">Ninguna entidad le aprueba el precio de los productos de este comercio: mirá el porqué de cada una en el detalle. «Ver los que no alcanzan», en el menú, los muestra igual.</div>
          </div>
        </div>
        <div v-else class="grid">
          <button v-for="p in visible" :key="p.id" type="button" class="product" :class="{ on: selectedId === p.id, out: !p.fits }" :aria-disabled="!p.fits" @click="pick(p)">
            <span class="product-media"><img v-if="p.image" :src="p.image" alt="" loading="lazy" referrerpolicy="no-referrer" /><span v-else class="ui-icon" :data-icon="KIND_ICON[p.kind] || 'box'" aria-hidden="true"></span></span>
            <span class="product-name">{{ p.name }}</span>
            <span class="product-merchant">{{ p.merchantName }}</span>
            <span class="product-price">{{ money(p.price) }} <s v-if="p.listPrice" class="list-price">{{ money(p.listPrice) }}</s></span>
            <template v-if="p.fits">
              <span class="product-offer ok">{{ p.options.length === 1 ? '1 forma de pagar' : `${p.options.length} formas de pagar` }} · desde {{ money(p.best.from) }}/mes</span>
              <span class="lender-chips"><span v-for="o in p.options" :key="o.lenderId" class="badge badge-outline">{{ o.lenderName }}</span></span>
            </template>
            <span v-else class="product-offer">Ninguna entidad de este comercio le alcanza</span>
          </button>
        </div>
      </div>
    </main>

    <section v-if="shown.panel" class="panel" aria-label="Consola del marketplace">
      <div class="rsz rsz-edge-top" v-resize="panelResize"></div>
      <nav class="tabs" role="tablist" aria-label="Consola">
        <button type="button" role="tab" class="tab" :class="{ on: consoleTab === 'steps' }" :aria-selected="consoleTab === 'steps'" @click="pickConsoleTab('steps')">Evaluación</button>
        <button type="button" role="tab" class="tab" :class="{ on: consoleTab === 'engines' }" :aria-selected="consoleTab === 'engines'" @click="pickConsoleTab('engines'); loadSide()">Motores</button>
        <button type="button" role="tab" class="tab" :class="{ on: consoleTab === 'activity' }" :aria-selected="consoleTab === 'activity'" @click="pickConsoleTab('activity'); loadSide()">Actividad</button>
        <div class="region-actions">
          <button type="button" class="region-action" title="Cerrar la consola" aria-label="Cerrar la consola" @click="togglePanel(false)"><span class="ui-icon" data-icon="close" aria-hidden="true"></span></button>
        </div>
      </nav>
      <div class="region-body">
        <template v-if="consoleTab === 'steps'">
          <div v-if="!evaluation" class="log-line"><span>Todavía no se evaluó a nadie.</span></div>
          <div v-for="s in evaluation?.steps || []" :key="s.id" class="step-line">
            <span class="dot" :class="s.status"></span><span>{{ s.label }}</span><span class="step-detail">{{ s.detail }}</span>
          </div>
        </template>
        <template v-else-if="consoleTab === 'engines'">
          <div v-for="e in engines" :key="e.id" class="step-line">
            <span class="dot" :class="e.ready ? 'ok' : 'warn'"></span><span>{{ e.name }}</span><span class="step-detail">{{ e.note }}</span>
          </div>
        </template>
        <template v-else>
          <div v-for="(a, i) in activity" :key="i" class="log-line"><span class="log-time">{{ a.time }}</span><span>{{ a.text }}</span></div>
        </template>
      </div>
    </section>

    <aside v-show="shown.aux" class="auxiliarybar" aria-label="El detalle del cupo y del producto">
      <div class="rsz rsz-edge-left" v-resize="auxResize"></div>
      <div class="region-head"><span>{{ selected ? 'Formas de pagar' : 'Perfil' }}</span>
        <div v-if="selected" class="region-actions">
          <button type="button" class="region-action" title="Volver al perfil" aria-label="Volver al perfil" @click="selectedId = ''"><span class="ui-icon" data-icon="close" aria-hidden="true"></span></button>
        </div>
      </div>
      <div class="region-body">
        <div v-if="!evaluation" class="detail"><p class="note">El perfil y el tope de cada entidad aparecen después de evaluar al cliente.</p></div>
        <div v-else class="detail">
          <template v-if="selected">
            <h2>{{ selected.name }}</h2>
            <dl class="facts">
              <dt>Comercio</dt><dd>{{ selected.merchantName }}</dd>
              <dt>Precio</dt><dd>{{ money(selected.price) }}<template v-if="selected.listPrice"> · antes {{ money(selected.listPrice) }}</template></dd>
            </dl>
            <span class="label">{{ selected.options.length ? `Puede pagarlo con ${selected.options.length === 1 ? '1 entidad' : `${selected.options.length} entidades`}` : 'Ninguna entidad le alcanza' }}</span>
            <div v-for="o in selected.options" :key="o.lenderId" class="pay-option">
              <div class="pay-head"><strong>{{ o.lenderName }}</strong><span class="field-hint">{{ RAIL[o.rail] }} · cupo {{ money(o.maxAmount) }} · {{ percent(o.monthlyRate) }} mes</span></div>
              <table class="installments">
                <tbody>
                  <tr v-for="n in someTerms(o.terms)" :key="n"><td>{{ n }} {{ n === 1 ? 'cuota' : 'cuotas' }}</td><td>{{ money(installment(selected.price, o.monthlyRate, n)) }}/mes</td></tr>
                </tbody>
              </table>
            </div>
            <template v-if="selected.blocked.length">
              <span class="label">No le alcanzan</span>
              <div v-for="o in selected.blocked" :key="o.lenderId" class="decision-row">
                <span class="decision"><span class="dot" :class="o.decision"></span>{{ o.lenderName }}</span>
                <span class="field-hint">{{ o.why }}</span>
              </div>
            </template>
            <p class="note">Cuotas estimadas con la tasa de la línea de cada entidad, sin seguros, FGA ni cuota inicial.</p>
            <a v-if="selected.url" class="btn btn-outline" :href="selected.url" target="_blank" rel="noopener noreferrer"><span class="ui-icon" data-icon="external" aria-hidden="true"></span>Ver en la tienda</a>
          </template>
          <template v-else-if="bureau">
            <span class="label">Lo que dijeron las centrales (simulado)</span>
            <dl class="facts">
              <dt>Experian</dt><dd>puntaje {{ bureau.experian.score }} · {{ bureau.experian.negatives12m }} negativos · {{ bureau.experian.consulted6m }} consultas · {{ bureau.experian.sectorMonths }} meses en el sector</dd>
              <dt>Ya paga</dt><dd>{{ money(bureau.experian.installments) }}/mes en otros créditos</dd>
              <dt>Ágil Data</dt><dd>{{ bureau.agildata.occupation }} · {{ bureau.agildata.income ? money(bureau.agildata.income) : 'sin aportes' }} · {{ bureau.agildata.continuityMonths }} meses de continuidad · {{ bureau.agildata.age }} años</dd>
              <dt>TusDatos</dt><dd>{{ bureau.tusdatos.restrictedList ? 'en listas restrictivas' : 'identidad confirmada, sin listas' }}</dd>
              <dt>Ingreso</dt><dd>{{ money(bureau.income) }} · {{ bureau.incomeSource === 'agildata' ? 'de Ágil Data' : 'el declarado' }}</dd>
            </dl>
            <span class="label">El tope de cada entidad</span>
            <details v-for="e in entities" :key="e.lenderId" class="entity">
              <summary>
                <span class="decision"><span class="dot" :class="e.decision"></span><strong>{{ e.lenderName }}</strong></span>
                <span class="entity-amount">{{ e.decision === 'approved' ? money(e.maxAmount) : 'sin cupo' }}</span>
              </summary>
              <span class="field-hint">{{ e.reason }}</span>
              <span class="field-hint">{{ RAIL[e.rail] }} · en {{ e.where }}</span>
              <span v-if="e.capacity" class="field-hint">Capacidad de pago: {{ money(e.capacity) }}/mes</span>
              <ul class="checks">
                <li v-for="(c, i) in e.checks" :key="i" :class="{ bad: !c.passed }"><span class="dot" :class="c.passed ? 'approved' : 'rejected'"></span>{{ c.label }}: {{ c.rule }} <span class="check-value">({{ c.value }})</span></li>
              </ul>
            </details>
          </template>
          <template v-else>
            <div v-for="o in merchantOffers" :key="o.merchantId + o.lenderId" class="field">
              <span class="label">{{ o.merchantName }} · {{ o.lenderName }}</span>
              <span class="decision"><span class="dot" :class="o.decision"></span>{{ DECISION[o.decision] }}<template v-if="o.decision === 'approved'"> · hasta {{ money(o.maxAmount) }}</template></span>
              <span class="field-hint">{{ o.reason }}</span>
            </div>
          </template>
          <p v-if="evaluation.engine === 'sim'" class="note">Simulado: las centrales salen de la cédula (o del perfil de prueba) y los perfiles de cada entidad son inventados. Los comercios, qué entidades tiene cada uno y las líneas (tasa, plazos, mínimo y máximo) son los de producción. No se consulta ninguna central.</p>
          <p v-else class="note">Leído de {{ evaluation.target }} ({{ evaluation.source }}), sólo lectura: las entidades activas de cada comercio y el cupo de la última vez que el motor evaluó a la persona con cada una. Es una aproximación: no descuenta lo colocado desde entonces ni corre las compuertas de la preaprobación. Los productos son de ejemplo.</p>
        </div>
      </div>
    </aside>

    <footer class="statusbar">
      <span v-if="apiError">{{ apiError }}</span>
      <span v-else-if="evaluation">evaluado {{ new Date(evaluation.evaluated).toLocaleTimeString('es-CO') }} · {{ evaluation.engine === 'sim' ? `simulado · perfil ${evaluation.profile.label}` : `${evaluation.target} · ${evaluation.source}` }} · {{ realCount ? `${realCount} productos de la tienda` : 'productos de ejemplo' }}</span>
      <span v-else>{{ totalCount('all') }} productos en {{ catalog.merchants.length }} comercios</span>
      <div class="layout-controls" role="group" aria-label="Tema y regiones visibles">
        <button ref="themeToggle" type="button" class="region-action theme-toggle"><span class="ui-icon" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="!!shown.sidebar" title="Mostrar u ocultar el cliente" aria-label="Mostrar u ocultar el cliente" @click="toggle('sidebar', sidebarOpen)"><span class="ui-icon" data-icon="sidebar" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="!!shown.panel" title="Mostrar u ocultar la consola" aria-label="Mostrar u ocultar la consola" @click="togglePanel()"><span class="ui-icon" data-icon="console" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="!!shown.aux" title="Mostrar u ocultar el detalle" aria-label="Mostrar u ocultar el detalle" @click="toggle('aux', auxOpen)"><span class="ui-icon" data-icon="detail" aria-hidden="true"></span></button>
      </div>
    </footer>
  </div>
</template>
