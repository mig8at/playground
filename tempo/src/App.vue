<script setup>
/* TEMPO: el motor de tiempo de la pantalla de notificaciones. El servidor (tempo/server) trae de producción, por Redash
 * y sólo lectura, lo que pasa cada minuto y lo guarda en memoria; esto lo muestra:
 *   · a la izquierda, LA MEMORIA: qué fuentes la llenan, cada cuánto y cómo les fue;
 *   · al centro, las cifras del día (calculadas sólo con la memoria) y LOS EVENTOS EN VIVO, cada uno con su hora real;
 *   · a la derecha, LAS REGLAS: «avisame cuando…», y cuándo se cumplieron. Avisa el servidor, por Cockpit.
 * La ruta es `#/rules/<id>`: el aviso de una regla, al tocarlo, abre Tempo con esa regla marcada. */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import Pond from './Pond.vue'
import PaperView from './PaperView.vue'
import LedBoard from './LedBoard.vue'
import { PANELS, GENRES, buildChannel, isMilestone, MILESTONE_GROUPS, milestonePreview, RETIRED_MILESTONES, LINEUP_IDLE, LINEUP_MIN, TV_MINUTES, tvSlotAt, PRIORITY_LABEL, MILESTONE_SECONDS, milestonePriority, milestoneSeconds } from './led/panels.js'
import { vResize, readSize, saveSize, fitRegions, cssSize, bindThemeToggle, confirmDialog, toast } from './workbench.js'

// EL ESTADO VA EN shallowRef (2026-11-28, optimización): el tablero lo lee 20 veces por segundo, propiedad por propiedad,
// y con `ref` cada lectura pasaba por el proxy reactivo de Vue (`get`, lo segundo que más gastaba después de pintar).
// Siempre se reemplaza entero (nunca se cambia por dentro), así que Vue se entera igual.
const data = shallowRef(null)
const apiError = ref('')
const events = shallowRef([])  // los más nuevos primero
const freshSeq = ref(new Set()) // los que llegaron en vivo desde que se abrió (se resaltan un momento)
const filter = ref('')
const ruleId = ref('')
const view = ref('panels') // panels (el tablero LED) · live · pond (el estanque en modo prueba)
const panelId = ref(PANELS[0].id)
function setView(v) { location.hash = v === 'panels' ? `#/panels/${panelId.value}` : `#/${v}` }
function choosePanel(id) { location.hash = `#/panels/${id}` }
// LAS MEZCLAS (Miguel, 2026-11-27: un FONDO que se ve siempre más los MOMENTOS que lo cortan cuando pasa algo). Se
// guardan en el servidor (`/api/channels`, tempo/.data/channels.json): la pantalla de verdad va a leer las mismas.
const channels = ref([])
// CADA FONDO ES UNA MEZCLA (Miguel, 2026-11-27: «hay varios Todo: Ventas de hoy es el único fondo, pero podría ir el de
// las ranitas con los momentos también»). Los momentos son UNA lista, la misma para todos los fondos: la de la mezcla
// guardada (la primera, «Todo», en /api/channels). Cada fondo se abre como `mix-<fondo>` con esos momentos encima.
const sharedChannel = computed(() => channels.value[0] || null)
const channelMilestones = computed(() => (sharedChannel.value?.milestones || []).filter((id) => !RETIRED_MILESTONES.has(id)))
// LOS PROGRAMADOS (Miguel, 2026-11-27: «momentos programados que se muestran cada cierto tiempo, por ejemplo suben y
// bajan»): un panel que corta el fondo cada tantos minutos. También son una lista para todas las mezclas.
const channelBulletins = computed(() => sharedChannel.value?.bulletins || [])
const EVERY_MIN = [5, 10, 15, 30, 60]
function setBulletins(list) { if (sharedChannel.value) editChannel(sharedChannel.value.id, { bulletins: list }) }
function addBulletin(id) { if (id && !channelBulletins.value.some((s) => s.panel === id)) setBulletins([...channelBulletins.value, { panel: id, everyMin: 10, seconds: 15 }]) }
function editBulletin(i, change) { setBulletins(channelBulletins.value.map((s, j) => (j === i ? { ...s, ...change } : s))) }
function removeBulletin(i) { setBulletins(channelBulletins.value.filter((_, j) => j !== i)) }
const channelPanels = computed(() => PANELS.filter((p) => p.draw && !p.external && !isMilestone(p))
  .map((p) => buildChannel({ id: `channel-${p.id}`, label: p.label, program: p.id, milestones: channelMilestones.value, bulletins: channelBulletins.value, priority: sharedChannel.value?.priority, seconds: sharedChannel.value?.seconds, lineup: channelLineup.value, lineupIdleSec: sharedChannel.value?.lineupIdleSec, lineupMinSec: sharedChannel.value?.lineupMinSec })))
// LA TV (Miguel, 2026-11-28: «como si cambiáramos de canal cada cierto tiempo, le damos un tiempo a cada canal; ponelo en
// el sidebar derecho como TV»): un canal más, arriba de todo, que turna sus programas por reloj (tvSlotAt, panels.js) con
// los mismos hitos y boletines. En la línea de tiempo, cada programa es una franja de color.
const channelTV = computed(() => sharedChannel.value?.tv || [])
function setTV(list) { if (sharedChannel.value) editChannel(sharedChannel.value.id, { tv: list }) }
const tvOptions = computed(() => PANELS.filter((p) => ready(p) && !isMilestone(p) && !channelTV.value.some((s) => s.program === p.id)))
// SÓLO SUS PROGRAMAS Y LOS HITOS (Miguel, 2026-11-28: «el televisor por ahora sólo va a tener 2 canales, el marcador y
// el estanque, y los hitos; saca el resto, vamos paso a paso»): sin boletines (Suben y bajan) ni parrilla. Los boletines y
// la parrilla siguen para los demás canales.
const tvChannel = computed(() => buildChannel({ id: 'channel-tv', label: 'TV', program: channelTV.value[0]?.program || 'today-sales', tv: channelTV.value, milestones: channelMilestones.value, bulletins: [], priority: sharedChannel.value?.priority, seconds: sharedChannel.value?.seconds }))
const isTV = computed(() => panel.value?.id === 'channel-tv')
const TV_ENTRY = { id: 'tv', label: 'TV', draw: true, desc: 'La programación fija: los programas se turnan por reloj, cada uno sus minutos, con los hitos y los boletines encima. Se arma en el sidebar derecho; en la línea de tiempo, cada programa es una franja de color.' }
const channelOf = (id) => `channel-${id}`
async function loadChannels() { try { channels.value = await api('/api/channels') } catch { /* sin canales, los programas sirven igual */ } }
async function saveChannels(list) {
  try { channels.value = await api('/api/channels', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(list) }) }
  catch (e) { toast(`No se guardó el canal: ${e.message}`) }
}
function editChannel(id, change) { saveChannels(channels.value.map((m) => (m.id === id ? { ...m, ...change } : m))) }
// la prioridad y los segundos de un momento, para todas las mezclas
function setMilestoneOpt(field, id, v) { const m = sharedChannel.value; if (m) editChannel(m.id, { [field]: { ...(m[field] || {}), [id]: v } }) }
function toggleMilestone(id) {
  const m = sharedChannel.value
  if (!m) return
  editChannel(m.id, { milestones: m.milestones.includes(id) ? m.milestones.filter((x) => x !== id) : [...m.milestones, id] })
}
const allPanels = computed(() => [tvChannel.value, ...channelPanels.value, ...PANELS])
// la mezcla guardada («Todo», id `all`) era Ventas de hoy con los momentos: su ruta vieja abre esa
const panel = computed(() => allPanels.value.find((p) => p.id === (panelId.value === sharedChannel.value?.id ? channelOf(sharedChannel.value.program) : panelId.value)) || PANELS[0])
const panelById = (id) => PANELS.find((p) => p.id === id)
const ready = (p) => p?.draw && !p.external // lo que no sale de la base va a «Pendientes»
// los fondos que se pueden elegir para una mezcla, y los momentos que se le pueden sumar
const milestoneOptions = computed(() => PANELS.filter((p) => ready(p) && isMilestone(p) && !RETIRED_MILESTONES.has(p.id)))
// lo que se puede programar: los paneles que no son momentos (un programado es un panel entero que entra un rato)
// LOS FONDOS QUE ROTAN (Miguel, 2026-11-28: «como cambiar de canal cuando el fondo lleva un rato sin cambiar»): una lista
// para todas las mezclas; el fondo de cada mezcla es su canal principal.
const channelLineup = computed(() => sharedChannel.value?.lineup || [])
function setLineup(list) { if (sharedChannel.value) editChannel(sharedChannel.value.id, { lineup: list }) }
const lineupOptions = computed(() => PANELS.filter((p) => ready(p) && !isMilestone(p) && !channelLineup.value.includes(p.id)))
const bulletinOptions = computed(() => PANELS.filter((p) => ready(p) && !isMilestone(p) && !channelBulletins.value.some((s) => s.panel === p.id)))
// el sidebar derecho: los momentos agrupados por de quién hablan, cada uno con su vista previa
const milestoneGroups = computed(() => {
  const byId = Object.fromEntries(milestoneOptions.value.map((p) => [p.id, p])), placed = new Set(MILESTONE_GROUPS.flatMap((g) => g.ids))
  const groups = MILESTONE_GROUPS.map((g) => ({ ...g, milestones: g.ids.map((id) => byId[id]).filter(Boolean) }))
  const loose = milestoneOptions.value.filter((p) => !placed.has(p.id))
  if (loose.length) groups.push({ id: 'other', title: 'Otros', milestones: loose })
  return groups.filter((g) => g.milestones.length).map((g) => ({ ...g, milestones: g.milestones.map((p) => ({ p, preview: milestonePreview(p) })) }))
})
// EL SIDEBAR IZQUIERDO: los FONDOS, por tramo de tiempo; los MOMENTOS; y al final lo pendiente.
const panelTiers = computed(() => {
  const byId = Object.fromEntries(PANELS.map((p) => [p.id, p])), placed = new Set(GENRES.flatMap((s) => s.ids))
  // EL TRAMO «EN VIVO» SON LAS MEZCLAS (Miguel, 2026-11-27: «cuando hablaba de mezclas es lo que tenés en vivo:
  // cambiale el nombre a En vivo por Mezclas»): sus fondos se abren con los momentos encima (`mix-<fondo>`). Los demás
  // tramos son paneles sueltos.
  const isProgram = (p) => ready(p) && !isMilestone(p)
  const groups = GENRES.map((s) => (s.id === 'live'
    // «en vez de "en vivo", ponle canales» (Miguel, 2026-11-28): cada programa que se abre como canal
    ? { id: s.id, channels: true, title: 'Canales', desc: 'Cada programa solo, como canal: cuando pasa algo grande, un hito corta unos segundos y vuelve.', panels: s.ids.map((id) => byId[id]).filter(isProgram) }
    : { id: s.id, ...(s.id === 'market' ? { section: 'Programas', sectionDesc: 'Lo que se ve mientras no pasa nada, por género. Cualquiera puede ir en la parrilla de un canal.' } : {}), title: s.title, desc: s.desc, panels: s.ids.map((id) => byId[id]).filter(isProgram) }))
  // LA TV, ARRIBA DE TODO (Miguel, 2026-11-28: «la TV debe ir fuera de canales, al inicio: la que va a contener todo lo
  // que hay de ahí para abajo; quiero empezar poco a poco»): hoy turna dos programas, pero es lo que sale en la pantalla
  groups.unshift({ id: 'tv', channels: true, title: 'TV', desc: 'Lo que sale en la pantalla: sus programas se turnan por reloj, con los hitos y los boletines encima. Se arma en el sidebar derecho.', panels: [TV_ENTRY] })
  const loose = PANELS.filter((p) => isProgram(p) && !placed.has(p.id))
  if (loose.length) groups.push({ id: 'loose', title: 'Sin género', desc: 'Programas que todavía no están en ningún género (GENRES, en led/panels.js).', panels: loose })
  MILESTONE_GROUPS.forEach((g, i) => groups.push({ id: `milestones-${g.id}`, ...(i === 0 ? { section: 'Hitos', sectionDesc: 'Lo que corta cualquier programa cuando pasa algo grande, y se va. Suelto, cada uno muestra el último; los que van en el canal se marcan en el sidebar derecho.' } : {}),
    title: g.title, desc: g.desc, panels: g.ids.map((id) => milestoneOptions.value.find((p) => p.id === id)).filter(Boolean) }))
  const unplaced = milestoneOptions.value.filter((p) => !MILESTONE_GROUPS.some((g) => g.ids.includes(p.id)))
  if (unplaced.length) groups.push({ id: 'milestones-other', title: 'Sin familia', desc: 'Hitos que todavía no están en ninguna familia (MILESTONE_GROUPS).', panels: unplaced })
  // al final, lo pendiente (Miguel, 2026-11-27): lo que no sale de la base de datos (la meta cargada a mano, el clima, las
  // celebraciones, las tiendas de apps), lo que leía de otra herramienta (Sentinel) y lo que todavía no tiene fuente
  groups.push({ id: 'pending', section: 'Pendientes', title: 'Sin fuente en la base', desc: 'Lo que no sale de la base de datos o todavía no tiene fuente: cada uno dice qué le falta.', panels: PANELS.filter((p) => !ready(p)) })
  return groups.filter((g) => g.panels.length)
})
const panelRowId = (tier, p) => (tier.channels ? channelOf(p.id) : p.id)
const panelsDone = PANELS.filter((p) => ready(p)).length
const goalForm = ref({ sales: null, amount: null })
const goalNote = ref('')
const monthLabel = new Date().toLocaleDateString('es-CO', { month: 'long', year: 'numeric' })
watch(() => data.value?.goal, (g) => { if (g && goalForm.value.sales == null) goalForm.value = { sales: g.sales || null, amount: g.amount ? Math.round(g.amount / 1e6) : null } })
async function saveGoal() {
  try {
    await api('/api/goal', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sales: Number(goalForm.value.sales) || 0, amount: (Number(goalForm.value.amount) || 0) * 1e6 }) })
    goalNote.value = 'Guardada.'; await load()
  } catch (e) { goalNote.value = e.message }
}
// ── LA LÍNEA DE TIEMPO (Miguel, 2026-11-27: «como en los directos de YouTube») ──
// La barra va del primer día que se puede ver (la memoria guarda 8; se vuelve atrás 7) hasta ahora. Al final está EN
// VIVO; arrastrada hacia atrás, el servidor devuelve el estado de ese momento (`/api/state?at=`) y todos los paneles se
// dibujan con esa hora. Play avanza el tiempo a la velocidad elegida y, si llega al final, vuelve al vivo.
// SIEMPRE EN VIVO (Miguel, 2026-11-28: «quitar el play y la velocidad: eso ya lo hace el hover; y la perilla para mover
// tampoco hace falta»). El tablero muestra siempre lo de ahora; el pasado se mira pasando el mouse sobre la barra (la
// vista previa) y la semana se corre con el scroll. Antes había play (tiempo real a 1 día/s), −10/+10 min, una perilla
// que se arrastraba y fijaba un momento, el teclado (← → una hora) y el clic en una marca para saltar ahí.
// LA BARRA ES UNA SEMANA FIJA (Miguel, 2026-11-28: «una sola línea de tiempo, sin zoom, sólo el scroll; entre más
// muevo a la izquierda más carga el pasado»). Antes tenía zoom hasta el origen; se cambió por una ventana de 7 días que
// se corre con el scroll (de lado o la rueda) y pide las horas de cada semana a medida que entra en pantalla. Pegada al
// borde derecho, sigue al vivo (viewEnd = null); corrida al pasado, queda quieta, y «Ahora» la devuelve.
const DAY = 864e5
const WEEK = 7 * DAY
const tlOrigin = computed(() => {
  const month = data.value?.from ? new Date(data.value.from).getTime() : nowTick.value - DAY
  return data.value?.origin ? new Date(data.value.origin).getTime() : month
})
const viewEnd = ref(null)        // null: el borde derecho es el vivo
const tlNow = computed(() => nowTick.value)
const tlTo = computed(() => Math.min(tlNow.value, viewEnd.value ?? tlNow.value))
const tlFrom = computed(() => Math.max(tlOrigin.value, tlTo.value - WEEK))
const tlSpanMs = computed(() => Math.max(1, tlTo.value - tlFrom.value))
const tlPos = tlNow             // la aguja: siempre el vivo
function setWindow(from) {
  const end = Math.max(tlOrigin.value + WEEK, Math.min(tlNow.value, from + WEEK))
  // a menos de 10 minutos del vivo, se pega
  viewEnd.value = end >= tlNow.value - 10 * 60e3 ? null : end
}
function onWheel(ev) {
  const r = track.value?.getBoundingClientRect()
  if (!r || !r.width) return
  const k = ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? r.width : 1
  // de lado corre la barra como el dedo; la rueda del mouse, hacia abajo, va al pasado
  const d = Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : -ev.deltaY
  setWindow(tlFrom.value + d * k * (WEEK / r.width))
  // el mouse quedó quieto pero el tiempo debajo cambió: la vista previa lo sigue
  hoverMove({ clientX: ev.clientX, pointerType: 'mouse' })
}
const tlRange = computed(() => {
  const a = new Date(tlFrom.value), b = new Date(tlTo.value), y = new Date().getFullYear()
  const f = (d, yr) => d.toLocaleDateString('es-CO', { day: 'numeric', month: 'short', ...(yr ? { year: 'numeric' } : {}) }).replace('.', '')
  return `${f(a, a.getFullYear() !== b.getFullYear())} – ${f(b, b.getFullYear() !== y)}`
})
// LAS MARCAS DE FECHA: de las escalas, la más fina cuyas etiquetas quedan a más de 64 px; la siguiente más fina pone
// rayitas sin rótulo si caben a más de 6 px.
const fmt = (d, o) => d.toLocaleDateString('es-CO', o).replace('.', '')
const SCALES = [
  { id: 'hour', name: 'horas', ms: 3600e3, floor: (d) => d.setMinutes(0, 0, 0), next: (d) => d.setHours(d.getHours() + 1), label: (d) => (d.getHours() === 0 ? fmt(d, { weekday: 'short', day: 'numeric' }) : `${String(d.getHours()).padStart(2, '0')}:00`) },
  { id: '6h', name: 'horas', ms: 6 * 3600e3, floor: (d) => d.setHours(Math.floor(d.getHours() / 6) * 6, 0, 0, 0), next: (d) => d.setHours(d.getHours() + 6), label: (d) => (d.getHours() === 0 ? fmt(d, { weekday: 'short', day: 'numeric' }) : `${String(d.getHours()).padStart(2, '0')}:00`) },
  { id: 'day', name: 'días', ms: DAY, floor: (d) => d.setHours(0, 0, 0, 0), next: (d) => d.setDate(d.getDate() + 1), label: (d) => (d.getDate() === 1 ? fmt(d, { day: 'numeric', month: 'short' }) : fmt(d, { weekday: 'short', day: 'numeric' })) },
  { id: 'week', name: 'semanas', ms: 7 * DAY, floor: (d) => { d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)) }, next: (d) => d.setDate(d.getDate() + 7), label: (d) => fmt(d, { day: 'numeric', month: 'short' }) },
  { id: 'month', name: 'meses', ms: 30.4 * DAY, floor: (d) => { d.setHours(0, 0, 0, 0); d.setDate(1) }, next: (d) => d.setMonth(d.getMonth() + 1), label: (d) => fmt(d, { month: 'short' }) + (d.getMonth() === 0 ? ` ${d.getFullYear()}` : '') },
  { id: 'quarter', name: 'trimestres', ms: 91 * DAY, floor: (d) => { d.setHours(0, 0, 0, 0); d.setDate(1); d.setMonth(Math.floor(d.getMonth() / 3) * 3) }, next: (d) => d.setMonth(d.getMonth() + 3), label: (d) => `T${d.getMonth() / 3 + 1}` + (d.getMonth() === 0 ? ` ${d.getFullYear()}` : '') },
  { id: 'year', name: 'años', ms: 365 * DAY, floor: (d) => { d.setHours(0, 0, 0, 0); d.setMonth(0, 1) }, next: (d) => d.setFullYear(d.getFullYear() + 1), label: (d) => String(d.getFullYear()) },
]
const tlScale = computed(() => {
  const msPerPx = tlSpanMs.value / Math.max(1, trackW.value || 1000)
  const i = SCALES.findIndex((s) => s.ms / msPerPx >= 64)
  return { major: SCALES[i < 0 ? SCALES.length - 1 : i], minor: i > 0 && SCALES[i - 1].ms / msPerPx >= 6 ? SCALES[i - 1] : null }
})
function ticksOf(sc, label) {
  const out = [], d = new Date(tlFrom.value)
  sc.floor(d)
  for (let n = 0; d.getTime() <= tlTo.value && n < 400; sc.next(d), n++) if (d.getTime() >= tlFrom.value) out.push({ at: d.getTime(), label: label ? sc.label(d) : '' })
  return out
}
const tlDays = computed(() => {
  const { major, minor } = tlScale.value
  const big = ticksOf(major, true), seen = new Set(big.map((t) => t.at))
  return [...(minor ? ticksOf(minor, false).filter((t) => !seen.has(t.at)) : []), ...big]
})
const tlPct = (ms) => `${(100 * (ms - tlFrom.value)) / tlSpanMs.value}%`
// LA ACTIVIDAD DE FONDO (Miguel, 2026-11-27: «como YouTube, donde más se vio»): detrás de la barra, cuántas solicitudes
// entraron y cuántas ventas hubo en cada hora. Se ve de un vistazo dónde hubo movimiento y a dónde vale la pena ir.
const activity = ref(null), activityDaily = ref(null)
async function loadActivity() {
  // por hora, de la memoria (el último mes); por día, de la base desde el origen (lo que se ve mientras llegan las horas
  // de una semana vieja)
  try { activity.value = await api('/api/activity?step=60') } catch { /* la barra sirve igual sin fondo */ }
  try { activityDaily.value = await api(`/api/activity?from=${Math.round(tlOrigin.value)}`) } catch { /* idem */ }
  loadMarkers()
}
// LA HISTORIA HORA POR HORA, PRECARGADA (Miguel, 2026-11-28: «las montañitas se demoran al hacer scroll; dejémoslas
// precargadas»): el servidor la guarda en disco (activity_history.go) y acá se pide una vez; con ella, la barra arma
// cualquier semana sin preguntar nada. Los tramos de abajo quedan sólo para cuando todavía no cargó.
const history = shallowRef(null)
async function loadHistory() {
  try { history.value = await api('/api/activity/history') } catch { setTimeout(loadHistory, 30_000) } // cargando: se reintenta
}
// las horas de lo que la memoria no tiene, de a tramos de 7 días (alineados a la época, así dos ventanas comparten tramo)
const weeks = shallowRef(new Map())
const weeksAsked = new Set()
function needWeeks() {
  if (!activity.value) return       // hasta saber desde cuándo tiene horas la memoria, no se pide nada
  const mem = new Date(activity.value.from).getTime()
  const hist = history.value, histFrom = hist ? new Date(hist.from).getTime() : Infinity
  // la de antes también: lo más probable es que se siga corriendo hacia el pasado
  for (const t of [tlFrom.value, tlTo.value, tlFrom.value - WEEK]) {
    if (t >= mem || t >= histFrom) continue  // la memoria o la historia precargada ya la tienen
    const k = Math.floor(t / WEEK) * WEEK
    if (weeksAsked.has(k)) continue
    weeksAsked.add(k)
    api(`/api/activity?step=60&from=${k}&to=${k + WEEK}`)
      .then((a) => { const m = new Map(weeks.value); m.set(k, a); weeks.value = m })
      .catch(() => weeksAsked.delete(k))
  }
}
let weeksWait = 0
// (el watch se arma en onMounted: tlFrom lee nowTick, que se declara más abajo)
// LAS MARCAS (Miguel, 2026-11-27: «unas líneas o topes cuando sucede la primera venta de un comercio o la primera venta
// desde la app»): una rayita por hito, como los capítulos de un video; al tocarla, la barra salta a ese momento. Cada
// clase se puede apagar en la leyenda (se recuerda por navegador).
// sólo los hitos (Miguel, 2026-11-28: «quita los que realmente no sean hitos»; el criterio, en tempo/server/levels.go)
const MARK_KINDS = [
  { id: 'milestone', label: 'Tope de ventas' },
  { id: 'daily_level', label: 'Nivel de ventas al día' },
  { id: 'record', label: 'Récord del día' },
  { id: 'month_sales_record', label: 'Récord del mes en ventas' },
  { id: 'month_record', label: 'Récord del mes en solicitudes' },
  { id: 'client_milestone', label: 'Tope de clientes' },
  { id: 'amount_milestone', label: 'Tope de plata colocada' },
  { id: 'amount_month_record', label: 'Récord del mes en plata' },
  { id: 'merchant_count', label: 'Tope de comercios' },
  { id: 'city_count', label: 'Tope de ciudades' },
  { id: 'active_merchants', label: 'Nivel de comercios activos' },
  { id: 'active_lenders', label: 'Nivel de entidades activas' },
  { id: 'app_milestone', label: 'Tope de la app' },
  { id: 'merchant_milestone', label: 'Tope de un comercio' },
  { id: 'lender_milestone', label: 'Tope de una entidad' },
  { id: 'merchant_month_record', label: 'Récord de un comercio' },
]
const markers = ref([])
const hiddenKinds = ref((() => { try { return JSON.parse(localStorage.getItem('tempo.tl-marks-off') || '[]') } catch { return [] } })())
// Recién reiniciado el servidor, los hitos tardan unos segundos en cargar y la lista llega vacía: antes quedaba así hasta
// el próximo pedido, 5 minutos después, y las estrellitas desaparecían (Miguel, 2026-11-28: «dejé de ver los hitos»).
// Vacía, se vuelve a pedir a los 10 s.
let markersRetry = 0
async function loadMarkers() {
  clearTimeout(markersRetry)
  try { markers.value = await api(`/api/markers?from=${Math.round(tlOrigin.value)}`) } catch { /* sin marcas, la barra sirve igual */ }
  if (!markers.value.length) markersRetry = setTimeout(loadMarkers, 10_000)
}
function toggleKind(id) {
  const off = new Set(hiddenKinds.value)
  if (off.has(id)) off.delete(id); else off.add(id)
  hiddenKinds.value = [...off]
  try { localStorage.setItem('tempo.tl-marks-off', JSON.stringify(hiddenKinds.value)) } catch { /* sólo se recuerda si se puede */ }
}
// las cuentas de la leyenda son las de la ventana que se ve
const marksInView = computed(() => markers.value.map((m) => ({ ...m, ms: new Date(m.at).getTime() })).filter((m) => m.ms >= tlFrom.value && m.ms <= tlTo.value))
const markCounts = computed(() => Object.fromEntries(MARK_KINDS.map((k) => [k.id, marksInView.value.filter((m) => m.kind === k.id).length])))
const shownMarks = computed(() => marksInView.value.filter((m) => !hiddenKinds.value.includes(m.kind)))
const markWhen = (m) => new Date(m.ms).toLocaleString('es-CO', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
const H_ACT = 36
function areaPath(vals, from, stepMs, h) {
  if (!vals?.length) return ''
  const sm = vals.map((_, i) => (2 * vals[i] + (vals[i - 1] ?? vals[i]) + (vals[i + 1] ?? vals[i])) / 4)   // suavizado leve
  // sólo los puntos de la ventana (y uno a cada lado), y la altura contra el máximo de lo que se ve
  const idx = sm.map((_, i) => i).filter((i) => { const t = from + (i + 0.5) * stepMs; return t >= tlFrom.value - stepMs && t <= tlTo.value + stepMs })
  if (!idx.length) return ''
  const max = Math.max(1, ...idx.map((i) => sm[i]))
  const x = (i) => (1000 * (from + (i + 0.5) * stepMs - tlFrom.value)) / tlSpanMs.value
  let d = `M${x(idx[0]).toFixed(1)},${H_ACT}`
  idx.forEach((i) => { d += ` L${x(i).toFixed(1)},${(H_ACT - (h * sm[i]) / max).toFixed(1)}` })
  return d + ` L${x(idx[idx.length - 1]).toFixed(1)},${H_ACT} Z`
}
// la serie por hora de la ventana, armada de la memoria y de los tramos; si falta alguna hora, la de días
function hourlyInView() {
  const H = 3600e3, start = Math.floor(tlFrom.value / H) * H - H, end = tlTo.value + H
  const mem = activity.value, memFrom = mem ? new Date(mem.from).getTime() : Infinity
  const hist = history.value, histFrom = hist ? new Date(hist.from).getTime() : Infinity
  const histTo = hist ? histFrom + hist.requests.length * H : -Infinity
  const req = [], sal = []
  for (let h = start; h <= end; h += H) {
    let src = null, from = 0
    if (h >= memFrom) { src = mem; from = memFrom }
    else if (h >= histFrom && h < histTo) { src = hist; from = histFrom }
    else { src = weeks.value.get(Math.floor(h / WEEK) * WEEK); from = src ? new Date(src.from).getTime() : 0 }
    const i = src ? Math.floor((h - from) / H) : -1
    if (!src || i < 0) { if (h < tlNow.value - H) return null; req.push(0); sal.push(0); continue }
    req.push(src.requests[i] ?? 0); sal.push(src.sales[i] ?? 0)
  }
  return { from: start, step: H, requests: req, sales: sal }
}
const actPaths = computed(() => {
  const h = hourlyInView()
  const a = h || (activityDaily.value && { from: new Date(activityDaily.value.from).getTime(), step: DAY, requests: activityDaily.value.requests, sales: activityDaily.value.sales })
  if (!a) return null
  return { requests: areaPath(a.requests, a.from, a.step, H_ACT - 2), sales: areaPath(a.sales, a.from, a.step, (H_ACT - 2) * 0.7) }
})
// la aguja y la perilla, sólo si el momento cae en la semana que se ve (corrida al pasado, el vivo queda afuera)
const posIn = computed(() => tlPos.value >= tlFrom.value && tlPos.value <= tlTo.value)
const playedW = computed(() => Math.max(0, Math.min(1000, (1000 * (tlPos.value - tlFrom.value)) / tlSpanMs.value)))

// EL IMÁN DE LAS MARCAS (Miguel, 2026-11-27: «al mover el círculo no veo el cambio al mensaje temporal; debería parar
// como un tope que me permita ver qué pasó en ese momento»). Al arrastrar, si el círculo pasa a menos de 8 px de una
// marca que se ve, se pega exactamente a su momento: así la mezcla muestra ese corte.
const SNAP_PX = 8
// LA PISTA PRECISA (Miguel, 2026-11-27: «que la barra sea más precisa y que al llegar al final quede en vivo»). Antes era
// un <input range>: su perilla se corre medio ancho hacia adentro en los bordes, así que no caía donde la aguja y las
// marcas, y el final no llegaba al vivo. Ahora el puntero se mide contra el mismo ancho que usan la aguja y las marcas
// (toda la pista, también el fondo de actividad), y los últimos LIVE_PX del borde derecho son EN VIVO.
const LIVE_PX = 6
const track = ref(null)
// LAS LÍNEAS DE LOS PROGRAMADOS (Miguel, 2026-11-27: «deberían aparecer las líneas de suben y bajan»): una franja de
// rayitas, una en cada hora en que sale (:00, :10…). Con el mes a la vista, cada 10 min son menos de un píxel: si las
// rayitas quedarían a menos de 3 px, la franja se ve pareja (sigue diciendo «acá sale todo el tiempo»).
const trackW = ref(0)
let trackObs = null
watch(track, (el) => { trackObs?.disconnect(); if (el) { trackObs = new ResizeObserver(() => { trackW.value = el.clientWidth }); trackObs.observe(el) } })
const bulletinLanes = computed(() => {
  if (!trackW.value || isTV.value) return [] // la TV no lleva boletines
  const msPerPx = tlSpanMs.value / trackW.value
  return channelBulletins.value.filter((s) => !s.off).map((s, i) => {
    const every = s.everyMin * 60e3, first = Math.ceil(tlFrom.value / every) * every, gap = every / msPerPx
    const label = panelById(s.panel)?.label || s.panel, key = `bulletin:${s.panel}`
    return {
      key, label, everyMin: s.everyMin, hidden: hiddenKinds.value.includes(key), top: 22 - i * 5,
      style: gap >= 3
        ? { left: `${(first - tlFrom.value) / msPerPx}px`, background: `repeating-linear-gradient(90deg, currentColor 0 1px, transparent 1px ${gap}px)` }
        : { left: `${(first - tlFrom.value) / msPerPx}px`, dense: true },
    }
  })
})
// LAS FRANJAS DE LA TV (Miguel, 2026-11-28: «que en la línea de tiempo se vean fragmentos de color según el canal que se
// está mostrando»): detrás de las montañitas, un día por bloque (la vuelta arranca a la medianoche), cada programa en su
// color. Con una semana a la vista, 1 px son ~7 min: un programa de menos de un cuarto de hora apenas se ve.
const TV_COLORS = ['var(--tv-1)', 'var(--tv-2)', 'var(--tv-3)', 'var(--tv-4)', 'var(--tv-5)']
const tvColor = (i) => TV_COLORS[i % TV_COLORS.length]
const tvBands = computed(() => {
  const tv = panel.value?.tv
  if (!tv?.length || !trackW.value) return []
  const cycle = tv.reduce((n, s) => n + s.minutes, 0) * 60e3, msPerPx = tlSpanMs.value / trackW.value
  let at = 0
  const stops = tv.map((s, i) => { const a = at / msPerPx; at += s.minutes * 60e3; const c = `color-mix(in oklab, ${tvColor(i)} 30%, transparent)`; return `${c} ${a}px ${at / msPerPx}px` }).join(', ')
  const out = [], d = new Date(tlFrom.value)
  d.setHours(0, 0, 0, 0)
  for (; d.getTime() < tlTo.value; d.setDate(d.getDate() + 1)) {
    const from = d.getTime(), to = new Date(from).setDate(new Date(from).getDate() + 1)
    out.push({ key: from, style: { left: tlPct(from), width: `${(100 * (to - from)) / tlSpanMs.value}%`, background: `linear-gradient(90deg, ${stops}) 0 0 / ${cycle / msPerPx}px 100% repeat-x` } })
  }
  return out
})
const tvNow = computed(() => { const tv = panel.value?.tv; return tv?.length ? tvSlotAt(tv, tlNow.value)?.i ?? -1 : -1 })
// el momento bajo el puntero: lo que da la pista en ese x, pegado a la marca más cercana (a 8 px) si hay una. `live` si
// cae en el borde del vivo.
function timeAt(clientX) {
  const r = track.value?.getBoundingClientRect()
  if (!r || !r.width) return null
  const x = Math.max(0, Math.min(r.width, clientX - r.left))
  if (viewEnd.value === null && r.width - x <= LIVE_PX) return { live: true, ms: tlNow.value }
  const msPerPx = tlSpanMs.value / r.width
  let v = tlFrom.value + x * msPerPx, best = null
  for (const m of shownMarks.value) {
    const d = Math.abs(m.ms - v)
    if (d <= SNAP_PX * msPerPx && (!best || d < Math.abs(best.ms - v))) best = m
  }
  return { ms: best ? best.ms : v, mark: best }
}
// VER SIN TOCAR (Miguel, 2026-11-27: «que sólo con pasar el mouse por encima vea cómo va cambiando, sin coger la perilla;
// y que al pasar por encima de un momento me lo muestre»). El puntero sobre la pista muestra en el tablero ese momento
// como vista previa (una aguja fantasma y la hora o la marca encima); al pasar por una marca se pega a ella y la mezcla
// corta con ese momento. Al salir, vuelve a donde está la perilla (el vivo o el punto elegido). Hacer clic o arrastrar la
// deja ahí, como antes.
// RÁPIDO (Miguel, 2026-11-27: «hay latencia al pasar el mouse; que el panel reaccione a la misma velocidad»). Medido:
// cada movimiento cambiaba un ref y Vue redibujaba la página entera (cientos de marcas), y el tablero esperaba el estado
// de ese momento (20 ms dentro del mes, ~6 s la primera vez de un día viejo). Ahora:
//   - la aguja fantasma y su rótulo se mueven directo en el DOM, sin pasar por Vue;
//   - el reloj del tablero es una variable que el dibujo lee en cada cuadro: la hora cambia en el mismo cuadro;
//   - Vue sólo se entera al entrar, al salir, al cambiar de marca o cuando llega un estado;
//   - cada marca trae su hito: sobre una marca, la mezcla corta al instante con él, aunque el estado no haya llegado;
//   - los estados se guardan por minuto (los últimos 300): volver a pasar por un lugar no pide nada.
const hoverOn = ref(false)       // el puntero está sobre la pista (y no en el borde del vivo): lo único que ve Vue
const ghost = ref(null), ghostLabel = ref(null)
let hoverMs = 0, hoverWanted = 0, hoverMark = null, hoverRaw = null, hoverMilestones = null, hoverMilestonesOf = null
const hoverCache = new Map()     // minuto → estado
let hoverBusy = false, hoverAgain = false
// lo que se mostraba antes de pasar el mouse (mientras llega el estado del momento)
const shownData = computed(() => (data.value ? { ...data.value, events: events.value } : null))
const hoverBase = () => hoverRaw || shownData.value
// EL ESTADO DEL HOVER, POR FUERA DE VUE: el tablero lee `data` en cada cuadro, así que se le pasa un objeto que mira las
// variables de acá. Que llegue un estado nuevo (uno cada ~20 ms al mover el mouse) no redibuja la página.
const hoverView = new Proxy({}, {
  get(_, k) {
    if (k === 'clock') return () => hoverMs
    if (k === 'pin') return hoverMark?.event || null
    const base = hoverBase()
    if (k === 'milestones') {
      const ev = hoverMark?.event
      if (!ev) return base?.milestones
      if (hoverMilestonesOf !== base || hoverMilestones?.[0] !== ev) { hoverMilestones = [ev, ...(base?.milestones || [])]; hoverMilestonesOf = base }
      return hoverMilestones
    }
    return base?.[k]
  },
  has(_, k) { const base = hoverBase(); return k === 'clock' || k === 'pin' || (!!base && k in base) },
  ownKeys() { return [...Object.keys(hoverBase() || {}), 'clock', 'pin'] },
  getOwnPropertyDescriptor(_, k) { return { enumerable: true, configurable: true, value: this.get(_, k) } },
})
async function loadHover() {
  if (!hoverOn.value) return
  const key = Math.round(hoverMs / 60e3)
  if (hoverCache.has(key)) { hoverRaw = hoverCache.get(key); return }
  if (hoverBusy) { hoverAgain = true; return }
  hoverBusy = true
  hoverWanted = key
  try {
    const st = await api(`/api/state?n=300&at=${key * 60e3}`)
    hoverCache.set(key, st)
    if (hoverCache.size > 300) hoverCache.delete(hoverCache.keys().next().value)
    if (hoverOn.value) hoverRaw = st
  } catch { /* el próximo movimiento lo vuelve a pedir */ }
  hoverBusy = false
  if (hoverAgain || (hoverOn.value && Math.round(hoverMs / 60e3) !== hoverWanted)) { hoverAgain = false; loadHover() }
}
const hoverFmt = (ms) => {
  const d = new Date(ms), other = d.getFullYear() !== new Date().getFullYear()
  return d.toLocaleString('es-CO', { weekday: 'short', day: 'numeric', month: 'short', ...(other ? { year: 'numeric' } : {}), hour: '2-digit', minute: '2-digit', hour12: false })
}
function hoverMove(ev) {
  if (noTimeline.value || ev.pointerType === 'touch') return
  const h = timeAt(ev.clientX)
  if (!h) return
  if (h.live) { hoverEnd(); return }
  hoverMs = h.ms
  const frac = (h.ms - tlFrom.value) / tlSpanMs.value
  if (ghost.value) {
    ghost.value.style.left = `${100 * frac}%`
    ghost.value.classList.toggle('on-mark', !!h.mark)
    ghostLabel.value.textContent = h.mark ? `${h.mark.label} · ${markWhen(h.mark)}` : hoverFmt(h.ms)
    ghostLabel.value.classList.toggle('to-left', frac > 0.7)
    ghostLabel.value.classList.toggle('to-right', frac < 0.3)
  }
  hoverMark = h.mark || null
  if (!hoverOn.value) hoverOn.value = true
  loadHover()
}
function hoverEnd() { if (hoverOn.value) { hoverOn.value = false; hoverMark = null; hoverRaw = null } }
let actTimer = null
// Los paneles sin línea de tiempo (`live: true`, y los que están por hacer) muestran sólo lo de ahora: la barra se
// desactiva.
const noTimeline = computed(() => !panel.value.draw || !!panel.value.live)
const boardData = computed(() => {
  // con el mouse sobre la barra: el estado que haya (el del momento, o el que se mostraba mientras llega) con el reloj del
  // puntero y, sobre una marca, su hito adelante para que la mezcla corte ya
  if (!noTimeline.value && hoverOn.value) return hoverView
  return data.value ? { ...data.value, events: events.value } : null
})
const guideOpen = ref(readSize('tempo.guide-open', 1) === 1)
function onGuideToggle(ev) { guideOpen.value = ev.target.open; saveSize('tempo.guide-open', guideOpen.value ? 1 : 0) }
const dayLabel = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const memOpen = ref(readSize('tempo.mem-open', 0) === 1)
function toggleMem() { memOpen.value = !memOpen.value; saveSize('tempo.mem-open', memOpen.value ? 1 : 0) }

const inCockpit = window.parent !== window
function toCockpit(message) { if (inCockpit) window.parent.postMessage({ cockpit: true, ...message }, '*') }

async function api(path, options) {
  const res = await fetch(path, options)
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`)
  return body
}
async function load() {
  try {
    const s = await api('/api/state?n=300')
    data.value = s
    apiError.value = ''
    // Los eventos los trae el estado al abrir; después llegan solos por el vivo. Se juntan por número.
    const bySeq = new Map(events.value.map((e) => [e.seq, e]))
    for (const e of s.events) bySeq.set(e.seq, e)
    events.value = [...bySeq.values()].sort((a, b) => b.seq - a.seq).slice(0, 600)
  } catch { apiError.value = 'No contesta la API de Tempo. ¿Está arriba?' }
}

// EL VIVO: la API empuja cada evento apenas entra a la memoria.
let stream = null
function listen() {
  stream?.close()
  stream = new EventSource('/api/stream')
  stream.addEventListener('tempo', (msg) => {
    const e = JSON.parse(msg.data)
    if (events.value.some((x) => x.seq === e.seq)) return
    events.value = [e, ...events.value].slice(0, 600)
    freshSeq.value = new Set([...freshSeq.value, e.seq])
    setTimeout(() => { const s = new Set(freshSeq.value); s.delete(e.seq); freshSeq.value = s }, 1500)
    if (e.type === 'rule.fired') load()
  })
}

function readRoute() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean)
  ruleId.value = parts[0] === 'rules' ? parts[1] || '' : ''
  // Papel (el motor de papel en capas) está oculto por ahora (Miguel, 2026-11-27): el código sigue en src/paper/ y se
  // vuelve a mostrar agregando 'paper' acá y su botón.
  view.value = ['pond', 'live'].includes(parts[0]) ? parts[0] : 'panels'
  // un programa o un canal; `mix-<programa>` era la ruta de un canal cuando se llamaban mezclas (2026-11-28)
  if (parts[0] === 'panels' && parts[1]) panelId.value = parts[1].replace(/^mix-/, 'channel-')
  if (ruleId.value) nextTick(() => document.getElementById(`rule-${ruleId.value}`)?.scrollIntoView({ block: 'nearest' }))
}

// ── lo que se muestra ──
const memory = computed(() => data.value?.memory)
const sources = computed(() => data.value?.sources || [])
const values = computed(() => data.value?.metrics?.values || {})
const rules = computed(() => data.value?.rules || [])
const kinds = computed(() => data.value?.kinds || {})
const metricNames = computed(() => data.value?.metricNames || {})

const FILTERS = [
  { id: '', label: 'Todo' },
  { id: 'sale', label: 'Ventas' },
  { id: 'first_sale', label: 'Primeras ventas' },
  { id: 'request.created', label: 'Solicitudes' },
  { id: 'rule.fired', label: 'Reglas' },
]
const shownEvents = computed(() => events.value.filter((e) => !filter.value || e.type.startsWith(filter.value)).slice(0, 300))
const MARK = { 'request.created': '·', sale: '$', 'first_sale.lender': '★', 'first_sale.merchant': '★', 'rule.fired': '!' }
function evClass(e) {
  return {
    'is-sale': e.type === 'sale',
    'is-first': e.type.startsWith('first_sale'),
    'is-rule': e.type === 'rule.fired',
    'is-replay': e.replay,
    'is-new': freshSeq.value.has(e.seq),
  }
}

const num = (n) => Number(n || 0).toLocaleString('es-CO')
function delta(now, before) {
  if (!before) return ''
  const p = Math.round((100 * (now - before)) / before)
  return `${p >= 0 ? '+' : ''}${p}% vs ayer a esta hora`
}
function clock(t) { return t ? new Date(t).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }) : '' }
function short(t) { return t ? new Date(t).toLocaleString('es-CO', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }) : '' }
const nowTick = ref(Date.now())
function ago(t) {
  if (!t || new Date(t).getFullYear() < 2000) return 'todavía no'
  const s = Math.max(0, Math.round((nowTick.value - new Date(t)) / 1000))
  if (s < 60) return `hace ${s} s`
  if (s < 3600) return `hace ${Math.round(s / 60)} min`
  return short(t)
}

// ── las reglas ──
const adding = ref(false)
const form = ref({ when: 'first_sale', lender: '', merchant: '', metric: 'sales_today', value: 200, once: true, name: '' })
const formError = ref('')
const needsWho = computed(() => form.value.when !== 'threshold')
async function addRule() {
  formError.value = ''
  const f = form.value
  const body = { when: f.when, name: f.name.trim(), once: f.once }
  if (f.when === 'threshold') Object.assign(body, { metric: f.metric, value: Number(f.value) })
  else Object.assign(body, { lender: f.lender.trim(), merchant: f.merchant.trim() })
  try {
    const r = await api('/api/rules', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    adding.value = false
    form.value = { ...form.value, lender: '', merchant: '', name: '' }
    toast(`Regla creada: ${r.name}`)
    await load()
  } catch (e) { formError.value = e.message }
}
async function setEnabled(r, on) {
  try { await api(`/api/rules/${r.id}/enabled`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ enabled: on }) }); await load() } catch (e) { toast(e.message) }
}
async function removeRule(r) {
  if (!(await confirmDialog({ title: '¿Borrar la regla?', description: `«${r.name}» deja de avisar y se pierde lo que anotó.`, confirm: 'Borrar', destructive: true }))) return
  try { await api(`/api/rules/${r.id}`, { method: 'DELETE' }); await load() } catch (e) { toast(e.message) }
}
function ruleMeta(r) {
  const what = kinds.value[r.when] || r.when
  if (r.when === 'threshold') return `${metricNames.value[r.metric] || r.metric} ≥ ${num(r.value)} · una vez por día`
  return [what, r.lender && `entidad «${r.lender}»`, r.merchant && `comercio «${r.merchant}»`, r.once && 'avisa una vez'].filter(Boolean).join(' · ')
}
async function refresh() {
  try { await api('/api/refresh', { method: 'POST' }); toast('Leyendo ya'); setTimeout(load, 4000) } catch (e) { toast(e.message) }
}

// ── las regiones, con el contrato de la base ──
const viewportW = ref(window.innerWidth)
const sidebarOpen = ref(readSize('tempo.sidebar-open', 1) !== 0)
const sidebarW = ref(readSize('tempo.sidebar-w', 280))
const auxOpen = ref(readSize('tempo.aux-open', 1) !== 0)
const auxW = ref(readSize('tempo.aux-w', 340))
const shown = computed(() => {
  const min = cssSize('--sidebar-min', 240)
  const [aux, sidebar] = fitRegions(viewportW.value - cssSize('--editor-min', 360), [
    { size: auxOpen.value ? auxW.value : 0, min },
    { size: sidebarOpen.value ? sidebarW.value : 0, min },
  ])
  return { sidebar, aux }
})
const layoutVars = computed(() => ({ '--sidebar-w': `${shown.value.sidebar}px`, '--auxiliarybar-w': `${shown.value.aux}px` }))
const sidebarResize = {
  label: 'Ancho de la memoria', sign: 1, defaultValue: 280,
  min: () => cssSize('--sidebar-min', 240), max: () => viewportW.value - shown.value.aux - cssSize('--editor-min', 360),
  get: () => shown.value.sidebar,
  set: (v) => { if (!v) sidebarOpen.value = false; else { sidebarOpen.value = true; sidebarW.value = v } },
  reopen: () => sidebarW.value,
  commit: (v) => { saveSize('tempo.sidebar-open', v ? 1 : 0); if (v) saveSize('tempo.sidebar-w', sidebarW.value) },
}
const auxResize = {
  label: 'Ancho de las reglas', sign: -1, defaultValue: 340,
  min: () => cssSize('--sidebar-min', 240), max: () => viewportW.value - shown.value.sidebar - cssSize('--editor-min', 360),
  get: () => shown.value.aux,
  set: (v) => { if (!v) auxOpen.value = false; else { auxOpen.value = true; auxW.value = v } },
  reopen: () => auxW.value,
  commit: (v) => { saveSize('tempo.aux-open', v ? 1 : 0); if (v) saveSize('tempo.aux-w', auxW.value) },
}
function toggleSidebar() { sidebarOpen.value = !shown.value.sidebar; saveSize('tempo.sidebar-open', sidebarOpen.value ? 1 : 0) }
// abrir una mezcla: además del tablero, el sidebar derecho con su editor (si estaba cerrado, se abre)
function openChannel(id) {
  choosePanel(id)
  if (!shown.value.aux) { auxOpen.value = true; saveSize('tempo.aux-open', 1) }
}
function toggleAux() { auxOpen.value = !shown.value.aux; saveSize('tempo.aux-open', auxOpen.value ? 1 : 0) }
const onWindowResize = () => { viewportW.value = window.innerWidth }

// El estado (cifras, fuentes, reglas) se relee cada 15 s; los eventos llegan solos por el vivo.
let timer = null
let tick = null
const onVisibility = () => { if (!document.hidden) load() }
const themeToggle = ref(null)
let themeBinding = null
onMounted(() => {
  window.addEventListener('resize', onWindowResize)
  window.addEventListener('hashchange', readRoute)
  document.addEventListener('visibilitychange', onVisibility)
  if (themeToggle.value) themeBinding = bindThemeToggle(themeToggle.value)
  readRoute()
  watch([tlFrom, activity], () => { clearTimeout(weeksWait); weeksWait = setTimeout(needWeeks, 120) })
  load().then(() => { readRoute(); loadActivity(); loadHistory() }) // la actividad, después del estado: el alcance necesita el origen
  loadChannels()
  actTimer = setInterval(() => { if (!document.hidden) loadActivity() }, 300_000)
  listen()
  timer = setInterval(() => { if (!document.hidden) load() }, 15_000)
  tick = setInterval(() => { nowTick.value = Date.now() }, 1000)
  toCockpit({ type: 'badge', count: 0 })
})
onBeforeUnmount(() => {
  trackObs?.disconnect()
  window.removeEventListener('resize', onWindowResize)
  window.removeEventListener('hashchange', readRoute)
  document.removeEventListener('visibilitychange', onVisibility)
  clearInterval(timer); clearInterval(tick); clearInterval(actTimer)
  stream?.close()
  themeBinding?.destroy?.()
})
</script>

<template>
  <div class="workbench" :style="layoutVars">
    <aside v-show="shown.sidebar" class="sidebar" aria-label="Los paneles y la memoria">
      <div class="rsz rsz-edge-right" v-resize="sidebarResize"></div>
      <div class="region-head"><span>Paneles</span><span class="head-count" :title="`${panelsDone} con datos de la base, de ${PANELS.length}`">{{ panelsDone }} / {{ PANELS.length }}</span></div>
      <div class="region-body">
        <!-- LAS MEZCLAS, arriba de todo: lo que va a la pantalla (Miguel, 2026-11-27: «no veo el panel que trae todo»).
             Se editan en el sidebar derecho, que se abre solo al elegir una. -->
        <section v-for="tier in panelTiers" :key="tier.id" class="tier">
          <div v-if="tier.section" class="tier-section" :title="tier.sectionDesc">{{ tier.section }}</div>
          <div class="tier-title" :title="tier.desc">{{ tier.title }} <span class="tier-count">{{ tier.panels.length }}</span></div>
          <button v-for="p in tier.panels" :key="p.id" type="button" class="row panel-row" :class="{ on: view === 'panels' && panelId === panelRowId(tier, p), done: p.draw && !p.external }" :title="p.external ? 'Pendiente: ' + p.external : p.draw ? p.desc : p.need" @click="tier.channels ? openChannel(panelRowId(tier, p)) : choosePanel(p.id)">
            <i class="panel-dot" aria-hidden="true"></i><span>{{ p.label }}</span>
          </button>
        </section>
        <button type="button" class="tier-title mem-toggle" :aria-expanded="memOpen" @click="toggleMem">Memoria · {{ memory ? `${num(memory.requests)} solicitudes` : 'cargando' }}</button>
        <template v-if="memOpen">
          <div v-if="memory" class="mem-facts">
            <span><b>{{ num(memory.requests) }}</b> solicitudes desde el {{ short(memory.windowStart) }}</span>
            <span><b>{{ num(memory.lenders) }}</b> entidades y <b>{{ num(memory.allieds) }}</b> comercios con nombre</span>
            <span>Ya habían vendido <b>{{ num(memory.soldLenders) }}</b> entidades y <b>{{ num(memory.soldAllieds) }}</b> comercios</span>
            <span>Lo más nuevo visto: <b>{{ clock(memory.watermark) }}</b></span>
          </div>
          <div v-for="s in sources" :key="s.id" class="src">
            <div class="src-top"><span class="src-title">{{ s.title }}</span><span class="src-every">cada {{ s.every }}</span></div>
            <span v-if="s.error" class="src-state is-bad" :title="s.error">✗ {{ s.error }}</span>
            <span v-else class="src-state">{{ ago(s.lastRun) }} · {{ num(s.rows) }} filas en {{ (s.tookMs / 1000).toFixed(1) }} s</span>
          </div>
          <p class="hint" style="padding: var(--space-3)">Todo sale de producción por Redash, sólo lectura. Las cifras, los paneles y las reglas leen únicamente esta memoria.</p>
        </template>
      </div>
    </aside>

    <main class="editor">
      <div class="region-head">
        <div class="toggle-group" role="group" aria-label="Vista">
          <button type="button" class="btn btn-ghost btn-xs" :aria-pressed="view === 'panels'" @click="setView('panels')">Paneles</button>
          <button type="button" class="btn btn-ghost btn-xs" :aria-pressed="view === 'live'" @click="setView('live')">En vivo</button>
          <button type="button" class="btn btn-ghost btn-xs" :aria-pressed="view === 'pond'" title="Reproducir el día con los sapitos" @click="setView('pond')">Estanque · prueba</button>
        </div>
        <div v-if="view === 'live'" class="region-actions">
          <div class="toggle-group" role="group" aria-label="Qué eventos mostrar">
            <button v-for="f in FILTERS" :key="f.id" type="button" class="btn btn-ghost btn-xs" :aria-pressed="filter === f.id" @click="filter = f.id">{{ f.label }}</button>
          </div>
        </div>
      </div>
      <div v-if="view === 'pond'" class="region-body"><Pond /></div>
      <div v-else-if="view === 'paper'" class="region-body"><PaperView /></div>
      <div v-else-if="view === 'panels'" class="region-body panel-view">
        <LedBoard :panel="panel" :data="boardData" />
        <div class="timeline is-live" :class="{ 'is-off': noTimeline }">
          <div class="tl-controls" :inert="noTimeline">
            <span class="tl-live" title="El tablero muestra siempre lo de ahora: el pasado se mira pasando el mouse sobre la barra"><span class="tl-dot"></span>EN VIVO</span>
            <span class="tl-scale" title="La barra muestra siempre una semana: con el scroll (de lado, o la rueda) se corre al pasado">{{ tlRange }}</span>
            <button v-if="viewEnd !== null" type="button" class="btn btn-ghost btn-xs" title="Correr la barra hasta hoy" @click="viewEnd = null">Ahora →</button>
          </div>
          <div ref="track" class="tl-track" :inert="noTimeline" aria-label="La semana: pasá el mouse para ver cada momento; el scroll la corre al pasado" @pointermove="hoverMove" @pointerleave="hoverEnd" @wheel.prevent="onWheel">
            <div v-for="b in tvBands" :key="b.key" class="tl-tv" :style="b.style" aria-hidden="true"></div>
            <svg v-if="actPaths" v-memo="[actPaths, playedW]" class="tl-activity" :viewBox="`0 0 1000 ${H_ACT}`" preserveAspectRatio="none" aria-hidden="true">
              <defs><clipPath id="tl-played"><rect x="0" y="0" :width="playedW" :height="H_ACT" /></clipPath></defs>
              <path class="act-req" :d="actPaths.requests" />
              <path class="act-sale" :d="actPaths.sales" />
              <g clip-path="url(#tl-played)">
                <path class="act-req is-played" :d="actPaths.requests" />
                <path class="act-sale is-played" :d="actPaths.sales" />
              </g>
            </svg>
            <div v-for="l in bulletinLanes" v-show="!l.hidden" :key="l.key" class="tl-bulletin" :class="{ dense: l.style.dense }" :style="{ left: l.style.left, background: l.style.background, top: `${l.top}px` }" aria-hidden="true"></div>
            <div v-show="posIn" class="tl-needle" :style="{ left: tlPct(tlPos) }" aria-hidden="true"></div>
            <div v-show="hoverOn" ref="ghost" class="tl-ghost" aria-hidden="true"><span ref="ghostLabel" class="tl-ghost-label"></span></div>
            <div v-memo="[shownMarks, tlFrom, tlSpanMs]" class="tl-marks">
              <span v-for="m in shownMarks" :key="m.kind + m.ms + m.label" class="tl-mark" :class="`mk-${m.kind}`" :style="{ left: tlPct(m.ms) }" :title="`${m.label} · ${markWhen(m)}`"></span>
            </div>
            <div class="tl-rail" aria-hidden="true"><div class="tl-fill" :style="{ width: `${playedW / 10}%` }"></div></div>
            <div v-memo="[tlDays, tlFrom, tlSpanMs]" class="tl-days" aria-hidden="true">
              <span v-for="d in tlDays" :key="d.at" class="tl-day" :class="{ minor: !d.label }" :style="{ left: tlPct(d.at) }">{{ d.label }}</span>
            </div>
          </div>
          <div v-if="panel.tv?.length" class="tl-legend tl-tv-legend" role="group" aria-label="La programación de la TV">
            <span v-for="(s, i) in panel.tv" :key="s.program" class="tl-kind" :class="{ now: i === tvNow }" :title="`Sale ${s.minutes} min en cada vuelta${i === tvNow ? ': es el que está saliendo ahora' : ''}`"><i class="tv" :style="{ background: tvColor(i) }"></i>{{ s.label }} <span>{{ s.minutes }} min</span></span>
          </div>
          <div v-if="markers.length || bulletinLanes.length" v-memo="[markCounts, hiddenKinds, bulletinLanes]" class="tl-legend" role="group" aria-label="Qué marcas se ven">
            <button v-for="l in bulletinLanes" :key="l.key" type="button" class="tl-kind" :class="{ off: l.hidden }" :aria-pressed="!l.hidden" :title="`Boletín: sale cada ${l.everyMin} min. Se prende, se apaga o se cambia en el sidebar derecho.`" @click="toggleKind(l.key)"><i class="sched"></i>{{ l.label }} <span>cada {{ l.everyMin }} min</span></button>
            <button v-for="k in MARK_KINDS" v-show="markCounts[k.id]" :key="k.id" type="button" class="tl-kind" :class="{ off: hiddenKinds.includes(k.id) }" :aria-pressed="!hiddenKinds.includes(k.id)" @click="toggleKind(k.id)"><i :class="`mk-${k.id}`"></i>{{ k.label }} <span>{{ markCounts[k.id] }}</span></button>
          </div>
          <p v-if="data?.snapshots?.missing" class="hint tl-off-note" title="Las fotos de cada hora de la semana y de cada día hasta el origen se arman de fondo y quedan guardadas: las ya listas salen al instante.">Precargando el pasado: {{ num(data.snapshots.ready) }} listas, faltan {{ num(data.snapshots.missing) }}.</p>
          <p v-if="noTimeline" class="hint tl-off-note">Este panel no tiene línea de tiempo: su dato sólo existe como está ahora.</p>
        </div>
        <div class="panel-info">
          <h2>{{ panel.label }} <span class="badge badge-xs" :class="panel.draw && !panel.external ? 'badge-secondary' : 'badge-outline'">{{ panel.draw && !panel.external ? 'con datos reales' : 'pendiente' }}</span></h2>
          <p v-if="panel.external"><b>Pendiente:</b> {{ panel.external }}.</p>
          <p v-if="panel.draw">{{ panel.desc }}</p>
          <p v-else><b>Qué le falta:</b> {{ panel.need }}</p>
          <form v-if="panel.goal" class="goal-form" @submit.prevent="saveGoal">
            <span class="goal-title">Meta de {{ monthLabel }}</span>
            <label>Ventas (créditos)<input v-model.number="goalForm.sales" class="input input-sm" type="number" min="0" placeholder="5000" /></label>
            <label>Monto (millones de pesos)<input v-model.number="goalForm.amount" class="input input-sm" type="number" min="0" placeholder="30000" /></label>
            <button type="submit" class="btn btn-sm">Guardar</button>
            <span v-if="goalNote" class="hint">{{ goalNote }}</span>
          </form>
          <p v-if="panel.id === 'today-sales' && data" class="hint">Ahora: {{ num(values.sales_today) }} ventas por ${{ num(Math.round((values.sales_amount_today || 0) / 1e6)) }} M; lo normal a esta hora, {{ num(Math.round(values.sales_normal || 0)) }} (con {{ values.normal_days || 0 }} días)<template v-if="data.metrics?.recordAtHour">; el récord a esta hora, {{ num(Math.round(data.metrics.recordAtHour.n)) }}, del {{ dayLabel(data.metrics.recordAtHour.day) }}</template>. Se actualiza cada minuto.</p>
        </div>
        <!-- CÓMO SE LEE LA PANTALLA (Miguel, 2026-11-28: «mejor que diga sólo RÉCORD y que exista una documentación para
             entender, para aprovechar el espacio: esto lo vamos a ver todo el tiempo»). El tablero no explica sus
             convenciones (no hay espacio): las explica esto, una vez. -->
        <details class="reading-guide" :open="guideOpen" @toggle="onGuideToggle">
          <summary>Cómo se lee la pantalla</summary>
          <dl>
            <dt>El porcentaje y las pastillas ▲ ▼</dt>
            <dd>Contra <b>lo normal</b>: lo que suele llevar a esta misma hora el mismo día de la semana, en el mes en curso y el anterior (un sábado se compara con los sábados de esos dos meses). Es la comparación de siempre: por eso no se escribe.</dd>
            <dt>La rayita blanca y la línea punteada</dt>
            <dd>Dónde va lo normal: sobre la barra de hoy, o como la curva de un día normal entero detrás de la de hoy.</dd>
            <dt>RÉCORD</dt>
            <dd>Lo máximo que llevó cualquier día de toda la historia a esta misma hora. «RÉCORD!» en amarillo: hoy ya lo pasó. El mejor día entero es un hito, no un récord de la pantalla.</dd>
            <dt>SAB PASADO (o el día que sea)</dt>
            <dd>El mismo día de la semana pasada, a esta hora.</dd>
            <dt>NUEVO</dt>
            <dd>No suele vender a esta hora: lo normal es cero.</dd>
            <dt>VS AYER</dt>
            <dd>Todavía no cargó lo normal (recién arrancó Tempo): mientras tanto, contra ayer a esta hora.</dd>
            <dt>Verde · rojo · violeta</dt>
            <dd>Sube · baja · nuevo.</dd>
            <dt>Canal, parrilla, boletín, hito, historia</dt>
            <dd>La pantalla es un canal: un programa principal; cuando lleva un rato quieto, la parrilla cambia a otro programa; un boletín sale a hora fija; un hito (tope, récord o nivel) corta cualquier programa cuando pasa algo grande; las historias cuentan lo que ya pasó.</dd>
          </dl>
        </details>
      </div>
      <div v-else class="region-body">
        <div v-if="apiError && !data" class="alert alert-destructive" role="alert" style="margin: var(--space-3)"><span class="ui-icon alert-icon" data-icon="alert" aria-hidden="true"></span><div class="alert-desc"><p>{{ apiError }}</p></div></div>
        <template v-if="data">
          <div class="figures">
            <div class="figure"><span class="figure-label">Solicitudes hoy</span><span class="figure-value">{{ num(values.requests_today) }}</span><span class="figure-note">{{ delta(values.requests_today, values.requests_yesterday) }}</span></div>
            <div class="figure"><span class="figure-label">Ventas hoy</span><span class="figure-value">{{ num(values.sales_today) }}</span><span class="figure-note">{{ delta(values.sales_today, values.sales_yesterday) }}</span></div>
            <div class="figure"><span class="figure-label">Última hora</span><span class="figure-value">{{ num(values.sales_last_hour) }}</span><span class="figure-note">ventas · {{ num(values.requests_last_hour) }} solicitudes</span></div>
            <div class="figure"><span class="figure-label">Ventas del mes</span><span class="figure-value">{{ num(values.sales_month) }}</span><span class="figure-note">{{ num(values.requests_month) }} solicitudes</span></div>
          </div>
          <div class="tops">
            <div><h4>Entidades hoy</h4><ol><li v-for="c in data.metrics.topLenders" :key="c.name"><span>{{ c.name }}</span><b>{{ c.n }}</b></li></ol></div>
            <div><h4>Comercios hoy</h4><ol><li v-for="c in data.metrics.topMerchants" :key="c.name"><span>{{ c.name }}</span><b>{{ c.n }}</b></li></ol></div>
          </div>
          <ol class="feed" aria-live="polite">
            <li v-for="e in shownEvents" :key="e.seq" class="ev" :class="evClass(e)" :title="e.replay ? 'De la carga inicial: no avisa' : ''">
              <time class="ev-time">{{ clock(e.at) }}</time>
              <span class="ev-mark" aria-hidden="true">{{ MARK[e.type] || '-' }}</span>
              <span class="ev-text">{{ e.text }}</span>
            </li>
          </ol>
          <p v-if="!shownEvents.length" class="none">Todavía no hay eventos de este tipo.</p>
        </template>
      </div>
    </main>

    <aside v-show="shown.aux" class="auxiliarybar" aria-label="El canal: sus hitos, boletines y parrilla">
      <div class="rsz rsz-edge-left" v-resize="auxResize"></div>
      <div class="region-head">
        <span>Canal</span>
      </div>
      <div class="region-body">
        <!-- LAS MEZCLAS: un fondo y sus momentos. La que está abierta se edita acá mismo; se guarda en el servidor. -->
        <section v-if="sharedChannel && isTV" class="tier channels">
          <div class="tier-title" title="La programación fija de la TV: los programas se turnan en orden, cada uno sus minutos, y la vuelta arranca a la medianoche. En la línea de tiempo, cada uno es una franja de su color.">TV <span class="tier-count">{{ channelTV.length }}</span></div>
          <div class="channel-edit">
            <div v-for="(s, i) in channelTV" :key="s.program" class="channel-milestone-card">
              <div class="channel-row tv-row">
                <i class="tv-chip" :style="{ background: tvColor(i) }" aria-hidden="true"></i>
                <span>{{ i + 1 }} · {{ panelById(s.program)?.label || s.program }}</span>
                <select class="input input-sm" :value="s.minutes" :aria-label="`${panelById(s.program)?.label}: minutos en cada vuelta`" @change="setTV(channelTV.map((x, j) => (j === i ? { ...x, minutes: Number($event.target.value) } : x)))">
                  <option v-for="n in TV_MINUTES" :key="n" :value="n">{{ n }} min</option>
                </select>
                <button type="button" class="region-action" title="Sacar de la TV" aria-label="Sacar de la TV" @click="setTV(channelTV.filter((_, j) => j !== i))"><span class="ui-icon" data-icon="trash" aria-hidden="true"></span></button>
              </div>
              <LedBoard v-if="panelById(s.program)" class="channel-preview" :panel="panelById(s.program)" :data="boardData" :still="3.5" :caption="false" title="Con el mouse encima, se anima" />
            </div>
            <select class="input input-sm" value="" aria-label="Sumar un programa a la TV" @change="setTV([...channelTV, { program: $event.target.value, minutes: 30 }]); $event.target.value = ''">
              <option value="" disabled>Sumar un programa…</option>
              <option v-for="p in tvOptions" :key="p.id" :value="p.id">{{ p.label }}</option>
            </select>
          </div>
        </section>
        <section class="tier channels">
          <div class="tier-title" title="Los hitos que cortan cualquier programa del canal unos segundos cuando pasa algo grande. En la línea de tiempo cortan en el momento en que pasó.">Hitos del canal <span class="tier-count">{{ channelMilestones.length }}</span></div>
          <div v-if="sharedChannel" class="channel-edit">
            <p v-if="isTV" class="hint">La TV: sus programas y estos hitos encima, nada más.</p>
            <p v-else-if="panel.channel" class="hint">Canal {{ panel.label }}: ése es su programa principal, con estos hitos encima.</p>
            <!-- las plantillas, por de quién hablan: cómo corta la pantalla cuando llega un hito, con datos de ejemplo (con el mouse encima, se anima) -->
            <fieldset v-for="g in milestoneGroups" :key="g.id" class="channel-milestones">
              <legend>{{ g.title }}</legend>
              <div v-for="{ p, preview } in g.milestones" :key="p.id" class="channel-milestone-card" :class="{ off: !channelMilestones.includes(p.id) }">
                <div class="channel-row" :title="p.desc">
                  <span>{{ p.label }}</span>
                  <select class="input input-sm channel-opt" :value="milestonePriority(sharedChannel, p.id)" :aria-label="`${p.label}: prioridad`" title="Si se pisa con otro, sale primero el de mayor prioridad y el otro espera su turno" @change="setMilestoneOpt('priority', p.id, Number($event.target.value))">
                    <option v-for="(l, n) in PRIORITY_LABEL" :key="n" :value="Number(n)">{{ l }}</option>
                  </select>
                  <select class="input input-sm channel-opt" :value="milestoneSeconds(sharedChannel, p.id)" :aria-label="`${p.label}: segundos`" title="Cuánto se muestra" @change="setMilestoneOpt('seconds', p.id, Number($event.target.value))">
                    <option v-for="n in MILESTONE_SECONDS" :key="n" :value="n">{{ n }} s</option>
                  </select>
                  <button type="button" role="switch" class="switch switch-sm" :aria-checked="channelMilestones.includes(p.id)" :aria-label="`${p.label}: ${channelMilestones.includes(p.id) ? 'apagar' : 'prender'}`" @click="toggleMilestone(p.id)"></button>
                </div>
                <LedBoard class="channel-preview" :panel="preview" :data="data" :still="3.5" :caption="false" title="Con el mouse encima, se anima" />
              </div>
            </fieldset>
            <!-- los programados: un panel entero que corta el fondo cada tantos minutos, en horas fijas del reloj (la TV no los lleva) -->
            <fieldset v-if="!isTV" class="channel-milestones">
              <legend title="Un programa que sale a hora fija, cada tantos minutos (:00, :10…). Un hito gana sobre un boletín.">Boletines</legend>
              <div v-for="(s, i) in channelBulletins" :key="s.panel" class="channel-milestone-card" :class="{ off: s.off }">
                <div class="channel-row bulletin-row">
                  <span>{{ panelById(s.panel)?.label || s.panel }}</span>
                  <select class="input input-sm" :value="s.everyMin" aria-label="Cada cuánto" @change="editBulletin(i, { everyMin: Number($event.target.value) })">
                    <option v-for="n in EVERY_MIN" :key="n" :value="n">cada {{ n }} min</option>
                  </select>
                  <span class="channel-secs">{{ s.seconds }} s</span>
                  <button type="button" role="switch" class="switch switch-sm" :aria-checked="!s.off" :aria-label="`${panelById(s.panel)?.label || s.panel}: ${s.off ? 'prender' : 'apagar'}`" @click="editBulletin(i, { off: !s.off })"></button>
                  <button type="button" class="region-action" title="Sacar el boletín" aria-label="Sacar el boletín" @click="removeBulletin(i)"><span class="ui-icon" data-icon="trash" aria-hidden="true"></span></button>
                </div>
                <LedBoard v-if="panelById(s.panel)" class="channel-preview" :panel="panelById(s.panel)" :data="boardData" :still="3.5" :caption="false" title="Con el mouse encima, se anima" />
              </div>
              <select class="input input-sm" value="" aria-label="Sumar un boletín" @change="addBulletin($event.target.value); $event.target.value = ''">
                <option value="" disabled>Sumar un boletín…</option>
                <option v-for="p in bulletinOptions" :key="p.id" :value="p.id">{{ p.label }}</option>
              </select>
            </fieldset>
            <!-- los fondos que rotan, cuando el principal lleva un rato sin novedades (la TV no la lleva: turna por reloj) -->
            <fieldset v-if="!isTV" class="channel-milestones">
              <legend title="Cuando el programa principal lleva un rato sin que llegue nada nuevo, pasa a uno de éstos, como cambiar de programa en la tele; si llega algo, vuelve al principal.">Parrilla</legend>
              <div class="channel-row lineup-row">
                <span>Cambia tras</span>
                <select class="input input-sm" :value="sharedChannel.lineupIdleSec || 10" aria-label="Sin novedades durante" @change="editChannel(sharedChannel.id, { lineupIdleSec: Number($event.target.value) })">
                  <option v-for="n in LINEUP_IDLE" :key="n" :value="n">{{ n }} s quieto</option>
                </select>
                <select class="input input-sm" :value="sharedChannel.lineupMinSec || 25" aria-label="Mínimo en cada programa" @change="editChannel(sharedChannel.id, { lineupMinSec: Number($event.target.value) })">
                  <option v-for="n in LINEUP_MIN" :key="n" :value="n">{{ n }} s mín.</option>
                </select>
              </div>
              <div v-for="(id, i) in channelLineup" :key="id" class="channel-milestone-card">
                <div class="channel-row lineup-row">
                  <span>{{ i + 2 }} · {{ panelById(id)?.label || id }}</span>
                  <button type="button" class="region-action" title="Sacar de la parrilla" aria-label="Sacar de la parrilla" @click="setLineup(channelLineup.filter((x) => x !== id))"><span class="ui-icon" data-icon="trash" aria-hidden="true"></span></button>
                </div>
                <LedBoard v-if="panelById(id)" class="channel-preview" :panel="panelById(id)" :data="boardData" :still="3.5" :caption="false" title="Con el mouse encima, se anima" />
              </div>
              <select class="input input-sm" value="" aria-label="Sumar un programa a la parrilla" @change="setLineup([...channelLineup, $event.target.value]); $event.target.value = ''">
                <option value="" disabled>Sumar un programa…</option>
                <option v-for="p in lineupOptions" :key="p.id" :value="p.id">{{ p.label }}</option>
              </select>
            </fieldset>
          </div>
        </section>
      </div>
    </aside>

    <footer class="statusbar">
      <span v-if="memory">Producción · lo más nuevo visto {{ clock(memory.watermark) }} · lee cada minuto</span>
      <span v-else>{{ apiError || 'cargando la memoria…' }}</span>
      <button type="button" class="statusbar-item" title="Que lea ya, sin esperar su turno" @click="refresh">Leer ahora</button>
      <div class="layout-controls" role="group" aria-label="Tema y regiones visibles">
        <button ref="themeToggle" type="button" class="region-action theme-toggle"><span class="ui-icon" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="!!shown.sidebar" title="Mostrar u ocultar la memoria" aria-label="Mostrar u ocultar la memoria" @click="toggleSidebar">
          <span class="ui-icon" data-icon="sidebar" aria-hidden="true"></span>
        </button>
        <button type="button" class="region-action" :aria-pressed="!!shown.aux" title="Mostrar u ocultar el canal" aria-label="Mostrar u ocultar el canal" @click="toggleAux">
          <span class="ui-icon" data-icon="detail" aria-hidden="true"></span>
        </button>
      </div>
    </footer>
  </div>
</template>
