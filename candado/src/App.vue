<script setup>
/* CANDADO — el laboratorio del bloqueo de equipos.
 *
 * Izquierda: los equipos que conoce el LB One simulado, con su estado (enrolado, bloqueado, liberado).
 * Centro: el ensayo del cambio de IMEI contra el gateway real, paso a paso, y la lista de llamadas.
 * Derecha: las hipótesis sobre Trustonic (lo que no está documentado) y las fallas inyectadas.
 * Todo lo que cambia lo cambia el servidor (`candado/server`); acá sólo se muestra y se pide.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { readSize, saveSize, fitRegions, cssSize, vResize, bindThemeToggle } from './workbench.js'

const EMPTY = { phoneStart: null, focus: '', lineage: [], messages: [], messaging: '', devices: [], knobs: {}, knobChoices: {}, faults: [], tenants: [], events: [], gatewayUp: false, gateway: '' }
const state = ref({ ...EMPTY })
const apiError = ref('')
async function api(method, path, body) {
  const res = await fetch(`/api${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
  const out = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(out.error || `HTTP ${res.status}`)
  return out
}
async function load() {
  // Lo que no venga (o venga null) queda vacío: la plantilla recorre las listas sin preguntar.
  try { const got = await api('GET', '/state'); state.value = Object.fromEntries(Object.entries(EMPTY).map(([k, v]) => [k, got[k] ?? v])); apiError.value = '' } catch (e) { apiError.value = `Candado no contesta: ${e.message}` }
}

// ---- los equipos ----
const newImei = ref('')
const newLocked = ref(false)
const newTenant = ref('candado-tenant-a')
const formError = ref('')
async function addDevice() {
  formError.value = ''
  try { await api('POST', '/devices', { imei: newImei.value.trim(), tenant: newTenant.value, locked: newLocked.value }); newImei.value = ''; await load() } catch (e) { formError.value = e.message }
}
async function removeDevice(imei) { await api('DELETE', `/devices/${imei}`); await load() }
function deviceState(d) {
  const pending = d.transition === 'lock' ? ' · bloqueo pendiente' : d.transition === 'unlock' ? ' · desbloqueo pendiente' : ''
  if (d.enrollment === 'released') return d.locked ? { label: 'liberado y bloqueado' + pending, cls: 'bad' } : { label: 'liberado' + pending, cls: 'muted' }
  return d.locked ? { label: 'bloqueado' + pending, cls: 'warn' } : { label: 'enrolado' + pending, cls: pending ? 'warn' : 'ok' }
}
// Ejemplos con IMEI válidos (pasan Luhn) y TAC del catálogo.
const SAMPLES = ['353327113147235', '350032462856807', '354380116783612', '352096324231101']
function pickSample() { newImei.value = SAMPLES.find((s) => !state.value.devices.some((d) => d.imei === s)) || '' }

// ---- la vista simple: un solo celular, cambiarle el IMEI y ver sus estados paso a paso ----
// Es la que abre por defecto; lo demás (créditos, qa, llamadas, mensajes, fallas) queda en «Avanzado».
function readView() { try { return localStorage.getItem('candado.view') === 'advanced' ? 'advanced' : 'simple' } catch { return 'simple' } }
const view = ref(readView())
const simple = computed(() => view.value === 'simple')
function setView(v) { view.value = v; try { localStorage.setItem('candado.view', v) } catch { /* sin almacenamiento */ } }
const phone = computed(() => state.value.devices.find((d) => d.imei === state.value.focus) || null)
const lineage = computed(() => state.value.lineage || [])
const OP_LABEL = { upload: 'Enrolar', lock: 'Bloquear', unlock: 'Desbloquear', release: 'Liberar', phone: 'Vendido a crédito', focus: 'Pasa a ser el celular del crédito', checkin: 'El teléfono aplicó la acción' }
// Cada cambio de estado de los IMEI de este celular, en orden: lo que pidió el gateway y lo que respondió la plataforma.
const timeline = computed(() => {
  // Mientras corre un cambio, también el equipo de reemplazo: así se lo ve enrolarse (y bloquearse) en vivo.
  const imeis = new Set([...lineage.value, ...(running.value && liveNew.value ? [liveNew.value] : [])])
  return state.value.events
    .filter((e) => imeis.has(e.imei) && ((e.source === 'lbone' && ['upload', 'lock', 'unlock', 'release'].includes(e.op)) || (e.source === 'seed' && ['phone', 'focus'].includes(e.op)) || (e.source === 'phone' && e.op === 'checkin')))
    .map((e) => ({ seq: e.seq, at: e.at, imei: e.imei, label: OP_LABEL[e.op] || e.op, ok: e.source === 'seed' || e.code === 'REQUEST_SUCCESS',
      after: e.after || '', code: e.code, detail: e.detail }))
})
const newPhoneImei = ref('')
const phoneBusy = ref(false)
const phoneError = ref('')
const newImeiSimple = ref('')
const simpleResult = ref(null)
// Un IMEI de prueba válido: TAC de un Galaxy A51, seis dígitos al azar y el dígito de control de Luhn.
function randomImei() {
  const body = '35438011' + String(Math.floor(Math.random() * 1e6)).padStart(6, '0')
  let sum = 0
  for (let i = 0; i < 14; i++) { let d = Number(body[13 - i]); if (i % 2 === 0) { d *= 2; if (d > 9) d -= 9 } sum += d }
  return body + String((10 - (sum % 10)) % 10)
}
async function setPhone() {
  phoneError.value = ''
  try { await api('POST', '/phone', { imei: newPhoneImei.value.trim(), tenant: 'candado-tenant-a', locked: false }); newPhoneImei.value = ''; simpleResult.value = null; await load() } catch (e) { phoneError.value = e.message }
}
async function phoneAction(op) {
  if (!phone.value) return
  phoneBusy.value = true
  phoneError.value = ''
  const body = op === 'lock'
    ? { devices: [{ deviceId: phone.value.imei, title: 'Pago Vencido', message: 'Por favor complete su pago para desbloquear el dispositivo' }] }
    : { deviceIds: [phone.value.imei] }
  try {
    const call = await api('POST', '/gateway', { method: 'POST', path: `/devices/${op}`, tenant: phone.value.tenant, body })
    if (!call.ok) phoneError.value = `El gateway respondió HTTP ${call.status}${call.code ? ' · ' + call.code : ''}`
  } catch (e) { phoneError.value = e.message }
  phoneBusy.value = false
  await load()
}
// Las transiciones pendientes de los IMEI de este celular (el viejo puede quedar con una después del cambio).
const pendingImeis = computed(() => state.value.devices.filter((d) => d.transition && lineage.value.includes(d.imei)))
async function checkinImei(imei) {
  phoneError.value = ''
  try { await api('POST', '/checkin', { imei }) } catch (e) { phoneError.value = e.message }
  await load()
}
// Empezar de cero con el mismo celular, para una prueba limpia. Las hipótesis no se tocan.
async function resetPhone() {
  phoneError.value = ''
  try {
    await api('POST', '/phone/reset')
    simpleResult.value = null
    newImeiSimple.value = ''
    openStep.value = null
  } catch (e) { phoneError.value = e.message }
  await load()
}
// «Como en la realidad»: el servidor hace una pausa entre pasos y la interfaz lee el estado mientras tanto, así los
// pasos, el celular y el equipo de reemplazo cambian a la vista. Sin pausas, el cambio sale de una.
function readPace() { try { return localStorage.getItem('candado.pace') !== 'fast' } catch { return true } }
const realPace = ref(readPace())
function setPace(v) { realPace.value = v; try { localStorage.setItem('candado.pace', v ? 'real' : 'fast') } catch { /* sin almacenamiento */ } }
const STEP_DELAY_MS = 1500
const liveFrom = ref(0)
const liveNew = ref('')
// Los pasos del cambio en curso, leídos de las llamadas a medida que pasan.
const liveSteps = computed(() => state.value.events
  .filter((e) => e.source === 'swap' && e.seq > liveFrom.value)
  .map((e, i) => ({ n: i + 1, name: e.op, ok: e.ok !== false, kind: e.kind, note: e.detail })))
const replacement = computed(() => (liveNew.value && state.value.devices.find((d) => d.imei === liveNew.value)) || null)
async function runSimpleSwap() {
  if (!phone.value) return
  running.value = true
  openStep.value = null
  simpleResult.value = null
  liveFrom.value = state.value.events.reduce((m, e) => Math.max(m, e.seq), 0)
  liveNew.value = newImeiSimple.value.trim()
  const poll = setInterval(load, 500)
  try {
    simpleResult.value = await api('POST', '/swap', { tenant: phone.value.tenant, old: phone.value.imei, new: liveNew.value, order: 'safe',
      unlockFirst: true, relockNew: true, stepDelayMs: realPace.value ? STEP_DELAY_MS : 0 })
    if (simpleResult.value.ok) newImeiSimple.value = ''
  } catch (e) { simpleResult.value = { ok: false, outcome: e.message, steps: [] } }
  clearInterval(poll)
  running.value = false
  liveNew.value = ''
  await load()
}

// ---- los créditos de la base (local o qa) ----
// qa es SÓLO LECTURA: allá el gateway le habla al LB One real con teléfonos físicos y liberar es irreversible, así que en
// qa se apagan el ensayo, las perillas, las fallas y «Traer a Candado». La elección se recuerda en este navegador.
function readTarget() { try { return localStorage.getItem('candado.target') === 'qa' ? 'qa' : 'local' } catch { return 'local' } }
const target = ref(readTarget())
const isQa = computed(() => !simple.value && target.value === 'qa')
const sideTab = ref('credits')
const creditsData = ref(null)
const creditsError = ref('')
const creditsLoading = ref(false)
const creditQuery = ref('')
const pickedCredit = ref(null)
const adopting = ref(0)
async function loadCredits(fresh = false) {
  creditsLoading.value = true
  try {
    const params = new URLSearchParams({ target: target.value })
    if (creditQuery.value.trim()) params.set('q', creditQuery.value.trim())
    if (fresh) params.set('fresh', '1')
    const res = await fetch(`/api/credits?${params}`)
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
    if (data.target === target.value) { creditsData.value = data; creditsError.value = '' }
  } catch (e) { creditsError.value = `No pude leer la base de ${target.value}: ${e.message}` }
  creditsLoading.value = false
}
function setTarget(t) {
  if (t === target.value) return
  target.value = t
  try { localStorage.setItem('candado.target', t) } catch { /* sin almacenamiento: queda sólo en esta pestaña */ }
  creditsData.value = null
  pickedCredit.value = null
  sideTab.value = 'credits'
  loadCredits(true)
}
function useCredit(c) {
  pickedCredit.value = c
  if (!isQa.value && c.ready) { oldImei.value = c.imei; tenant.value = c.tenant; centerTab.value = 'swap' }
}
async function adoptCredit(c) {
  adopting.value = c.userRequestId
  try {
    await api('POST', '/credits/adopt', { userRequestId: c.userRequestId, target: 'local' })
    await Promise.all([load(), loadCredits(true)])
  } catch (e) { creditsError.value = e.message }
  adopting.value = 0
}
const creditsReady = computed(() => creditsData.value?.ready ?? 0)

// ---- el ensayo ----
const oldImei = ref('')
const nextImei = ref('')
const tenant = ref('candado-tenant-a')
const order = ref('safe')
const unlockFirst = ref(true)
const relockNew = ref(false)
const running = ref(false)
const swapResult = ref(null)
const openStep = ref(null)
const enrolledDevices = computed(() => state.value.devices.filter((d) => d.enrollment === 'enrolled' && d.tenant === tenant.value))
async function runSwap() {
  running.value = true
  openStep.value = null
  try {
    swapResult.value = await api('POST', '/swap', { tenant: tenant.value, old: oldImei.value.trim(), new: nextImei.value.trim(), order: order.value, unlockFirst: unlockFirst.value, relockNew: relockNew.value })
  } catch (e) { swapResult.value = { ok: false, outcome: e.message, steps: [] } }
  running.value = false
  await load()
}
const KIND = { check: 'consulta', action: 'acción', compensation: 'deshacer', save: 'base', stop: 'corte' }
const pretty = (v) => JSON.stringify(v, null, 2)

// ---- las hipótesis y las fallas ----
const KNOBS = {
  releaseLocked: {
    title: 'Liberar un equipo bloqueado',
    options: {
      reject_request: 'Rechaza el pedido entero: HTTP 422, DEVICE_STATE_NOT_PERMIT_ACTION (lo que documenta la colección del gateway)',
      reject: 'Lo rechaza equipo por equipo: HTTP 200 con success false, DEVICE_NOT_ALLOWED_DEREGISTER',
      release_unlocked: 'Lo libera y el equipo queda desbloqueado',
      release_still_locked: 'Lo libera pero queda bloqueado, y ya nadie lo puede desbloquear',
    },
  },
  transitions: {
    title: 'Cuándo aplica el teléfono un bloqueo o desbloqueo',
    options: {
      instant: 'Al instante',
      delay: 'A los 10 segundos; mientras tanto la plataforma rechaza otra acción (ASSIGNED_ACTION_INVALID)',
      checkin: 'Cuando el teléfono se conecta (el botón del celular); mientras tanto, igual',
    },
  },
  reenroll: {
    title: 'Volver a enrolar un IMEI liberado',
    options: { allow: 'Se puede', reject: 'No se puede (DEVICE_UID_EXIST)' },
  },
}
async function setKnob(k, v) { await api('POST', '/knobs', { [k]: v }); await load() }
const faultOp = ref('upload')
const faultStatus = ref(500)
const faultCode = ref('INTERNAL_ERROR')
const faultTimes = ref(1)
const OPS = { upload: 'enrolar', query: 'consultar', lock: 'bloquear', unlock: 'desbloquear', release: 'liberar' }
async function addFault() { await api('POST', '/faults', { op: faultOp.value, status: Number(faultStatus.value), code: faultCode.value, times: Number(faultTimes.value) }); await load() }
async function clearFaults() { await api('DELETE', '/faults'); await load() }
async function resetAll() { await api('POST', '/reset'); swapResult.value = null; await load() }

// ---- las llamadas ----
const centerTab = ref('swap')
const events = computed(() => [...state.value.events].reverse())
const SOURCE = { lbone: 'LB One', swap: 'ensayo', seed: 'a mano', message: 'buzón' }
const clock = (t) => new Date(t).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
const codeClass = (c) => (!c ? '' : c === 'REQUEST_SUCCESS' ? 'ok' : 'bad')

// ---- la forma ----
const viewportW = ref(window.innerWidth)
const sidebarOpen = ref(readSize('candado.sidebar-open', 1) !== 0)
const sidebarW = ref(readSize('candado.sidebar-w', 300))
const auxOpen = ref(readSize('candado.aux-open', 1) !== 0)
const auxW = ref(readSize('candado.aux-w', 340))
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
  label: 'Ancho de las hipótesis', sign: -1, defaultValue: 340,
  min: () => cssSize('--sidebar-min', 220), max: () => viewportW.value - shown.value.sidebar - cssSize('--editor-min', 420),
  get: () => shown.value.aux,
  set: (v) => { if (!v) auxOpen.value = false; else { auxOpen.value = true; auxW.value = v } },
  reopen: () => auxW.value,
  commit: (v) => { saveSize('candado.aux-open', v ? 1 : 0); if (v) saveSize('candado.aux-w', auxW.value) },
}
const sidebarResize = {
  label: 'Ancho de los equipos', sign: 1, defaultValue: 300,
  min: () => cssSize('--sidebar-min', 220), max: () => viewportW.value - cssSize('--editor-min', 420),
  get: () => shown.value.sidebar,
  set: (v) => { if (!v) sidebarOpen.value = false; else { sidebarOpen.value = true; sidebarW.value = v } },
  reopen: () => sidebarW.value,
  commit: (v) => { saveSize('candado.sidebar-open', v ? 1 : 0); if (v) saveSize('candado.sidebar-w', sidebarW.value) },
}
const toggleSidebar = () => { sidebarOpen.value = !shown.value.sidebar; saveSize('candado.sidebar-open', sidebarOpen.value ? 1 : 0) }
const toggleAux = () => { auxOpen.value = !shown.value.aux; saveSize('candado.aux-open', auxOpen.value ? 1 : 0) }
const onResize = () => { viewportW.value = window.innerWidth }
const themeToggle = ref(null)
let themeBinding = null
let timer = null
onMounted(() => {
  window.addEventListener('resize', onResize)
  if (themeToggle.value) themeBinding = bindThemeToggle(themeToggle.value)
  load()
  loadCredits()
  // Lo que cambia desde la consola (`bin/candado`) o desde el gateway aparece solo.
  timer = setInterval(() => { if (!document.hidden && !running.value) load() }, 3000)
})
onBeforeUnmount(() => { clearInterval(timer); window.removeEventListener('resize', onResize); themeBinding?.destroy?.() })
</script>

<template>
  <div class="workbench" :class="{ 'mode-qa': isQa }" :style="layoutVars">
    <template v-if="simple">
    <aside v-show="shown.sidebar" class="sidebar" aria-label="El celular">
      <div class="rsz rsz-edge-right" v-resize="sidebarResize"></div>
      <div class="region-head">
        <span>Celular</span>
        <div v-if="state.phoneStart" class="region-actions">
          <button type="button" class="region-action" :disabled="running" :title="`Empezar de cero: el celular ${state.phoneStart.imei} vuelve enrolado y desbloqueado, como recién vendido, sin pasos ni llamadas. Las hipótesis se quedan.`" aria-label="Empezar de cero con el mismo celular" @click="resetPhone"><span class="ui-icon" data-icon="restart" aria-hidden="true"></span></button>
        </div>
      </div>
      <div class="region-body">
        <div v-if="phone" class="phone-card">
          <div class="phone-top">
            <span class="ui-icon dev-icon phone-icon" :class="deviceState(phone).cls" :data-icon="phone.locked ? 'lock' : 'unlock'" aria-hidden="true"></span>
            <div class="dev-main">
              <div class="dev-name">{{ phone.marketName }}</div>
              <div class="mono small muted">{{ phone.imei }}</div>
            </div>
          </div>
          <div class="phone-state" :class="deviceState(phone).cls">{{ deviceState(phone).label }}</div>
          <div class="phone-actions">
            <button type="button" class="btn btn-secondary btn-xs" :disabled="phoneBusy || phone.locked || !!phone.transition || phone.enrollment === 'released'" @click="phoneAction('lock')">Bloquear</button>
            <button type="button" class="btn btn-secondary btn-xs" :disabled="phoneBusy || !phone.locked || !!phone.transition || phone.enrollment === 'released'" @click="phoneAction('unlock')">Desbloquear</button>
          </div>
          <div v-if="running && replacement" class="replacement">
            <span class="small muted">Equipo de reemplazo</span>
            <div class="phone-top">
              <span class="ui-icon dev-icon" :class="deviceState(replacement).cls" :data-icon="replacement.locked ? 'lock' : 'unlock'" aria-hidden="true"></span>
              <div class="dev-main"><div class="mono small">{{ replacement.imei }}</div><div class="small">{{ deviceState(replacement).label }}</div></div>
            </div>
          </div>
          <div v-for="d in pendingImeis" :key="d.imei" class="pending-row">
            <span class="small">…{{ d.imei.slice(-4) }}: {{ d.transition === 'lock' ? 'bloqueo' : 'desbloqueo' }} aceptado, el teléfono todavía no lo aplicó</span>
            <button type="button" class="btn btn-ghost btn-xs" @click="checkinImei(d.imei)">El teléfono se conectó</button>
          </div>
          <div v-if="lineage.length > 1" class="small muted">IMEI anteriores: <span class="mono">{{ lineage.slice(0, -1).join(', ') }}</span></div>
        </div>
        <div v-else class="phone-new">
          <p class="hint">Poné el celular del crédito: queda enrolado y desbloqueado, como recién vendido. Para probar la mora, después «Bloquear».</p>
          <div class="add-row">
            <input v-model="newPhoneImei" class="input input-sm mono" maxlength="15" placeholder="IMEI de 15 dígitos" />
            <button type="button" class="btn btn-ghost btn-sm" @click="newPhoneImei = randomImei()">Generar</button>
          </div>
          <div class="add-row">
            
            <button type="button" class="btn btn-secondary btn-sm" :disabled="newPhoneImei.length !== 15" @click="setPhone">Poner</button>
          </div>
        </div>
        <div v-if="phoneError" class="field-error side-error">{{ phoneError }}</div>
        <div class="steps-title">Paso a paso</div>
        <ol class="timeline">
          <li v-for="t in timeline" :key="t.seq" :class="t.ok ? 'ok' : 'bad'">
            <span class="tl-dot" aria-hidden="true"></span>
            <div class="tl-body">
              <div class="tl-head"><strong>{{ t.label }}</strong><span class="mono small muted">…{{ t.imei.slice(-4) }}</span></div>
              <div class="small">{{ t.ok ? t.after : `falló: ${t.code}` }}</div>
              <div v-if="t.detail && t.detail.startsWith('hipótesis')" class="small muted">{{ t.detail }}</div>
              <div class="small muted">{{ clock(t.at) }}</div>
            </div>
          </li>
        </ol>
        <div v-if="!timeline.length" class="empty-note">Todavía no pasó nada con este celular.</div>
      </div>
    </aside>

    <main class="editor">
      <div class="region-head"><span>Cambiar el IMEI</span></div>
      <div class="region-body">
        <div class="page">
          <p class="intro">El cambio por garantía, en el orden seguro: enrolar el nuevo, desbloquear el actual si está bloqueado (y bloquear el nuevo), y liberar el actual al final. Lo hace el <strong>merchant-gateways real</strong> contra la plataforma simulada; el resultado depende de las hipótesis de la derecha.</p>
          <template v-if="phone">
            <dl class="facts">
              <dt>IMEI actual</dt><dd class="mono">{{ phone.imei }}</dd>
              <dt>Estado</dt><dd>{{ deviceState(phone).label }}</dd>
            </dl>
            <div class="field">
              <label>IMEI nuevo</label>
              <div class="add-row">
                <input v-model="newImeiSimple" class="input input-sm mono" maxlength="15" placeholder="el equipo de reemplazo" />
                <button type="button" class="btn btn-ghost btn-sm" @click="newImeiSimple = randomImei()">Generar</button>
              </div>
            </div>
            <div class="swap-opts">
              <button type="button" class="btn btn-sm" :disabled="running || !state.gatewayUp || newImeiSimple.length !== 15" @click="runSimpleSwap">{{ running ? 'Cambiando…' : 'Cambiar IMEI' }}</button>
              <label class="checkbox-row small"><input :checked="realPace" type="checkbox" class="checkbox" :disabled="running" @change="setPace($event.target.checked)" /> Con pausas, como en la realidad ({{ STEP_DELAY_MS / 1000 }} s por paso)</label>
            </div>
            <ol v-if="running" class="steps">
              <li v-for="s in liveSteps" :key="s.n" class="step appear" :class="[s.kind, s.ok ? 'ok' : 'bad']">
                <div class="step-head"><span class="step-n">{{ s.n }}</span><span class="step-mark" aria-hidden="true">{{ s.ok ? '✓' : '✗' }}</span><span class="step-name">{{ s.name }}</span><span class="step-kind">{{ KIND[s.kind] }}</span></div>
                <div class="step-note">{{ s.note }}</div>
              </li>
              <li class="step live appear"><div class="step-head"><span class="spinner" aria-hidden="true"></span><span class="step-name">Siguiente paso…</span></div></li>
            </ol>
            <div v-if="!state.gatewayUp" class="alert alert-warn"><div class="alert-title">El gateway no contesta en {{ state.gateway }}</div></div>
            <template v-if="simpleResult">
              <div class="outcome" :class="simpleResult.ok ? 'ok' : simpleResult.outcome.startsWith('⚠') ? 'bad' : 'warn'">{{ simpleResult.outcome }}</div>
              <ol class="steps">
                <li v-for="s in simpleResult.steps" :key="s.n" class="step" :class="[s.kind, s.ok ? 'ok' : 'bad']">
                  <button type="button" class="step-head" :aria-expanded="openStep === s.n" :disabled="!s.call" @click="openStep = openStep === s.n ? null : s.n">
                    <span class="step-n">{{ s.n }}</span>
                    <span class="step-mark" aria-hidden="true">{{ s.ok ? '✓' : '✗' }}</span>
                    <span class="step-name">{{ s.name }}</span>
                    <span class="step-kind">{{ KIND[s.kind] }}</span>
                  </button>
                  <div class="step-note">{{ s.note }}</div>
                  <pre v-if="openStep === s.n && s.call" class="raw">{{ pretty(s.call.body) }}</pre>
                </li>
              </ol>
            </template>
          </template>
          <div v-else class="empty-note">Poné un celular a la izquierda.</div>
        </div>
      </div>
    </main>

    <aside v-show="shown.aux" class="auxiliarybar" aria-label="Hipótesis">
      <div class="rsz rsz-edge-left" v-resize="auxResize"></div>
      <div class="region-head"><span>Hipótesis</span></div>
      <div class="region-body">
        <div class="aux-pad">
          <p class="hint">Lo que Trustonic hace y no está documentado. Cambiarlo cambia cómo responde la plataforma simulada; el gateway es el real.</p>
          <fieldset v-for="(k, key) in KNOBS" :key="key" class="knob">
            <legend>{{ k.title }}</legend>
            <label v-for="(text, value) in k.options" :key="value" class="radio-row">
              <input type="radio" :name="`simple-${key}`" :value="value" :checked="state.knobs[key] === value" @change="setKnob(key, value)" />
              <span>{{ text }}</span>
            </label>
          </fieldset>
        </div>
      </div>
    </aside>
    </template>
    <template v-else>
    <aside v-show="shown.sidebar" class="sidebar" aria-label="Equipos">
      <div class="rsz rsz-edge-right" v-resize="sidebarResize"></div>
      <div class="tabs" role="tablist">
        <button type="button" class="tab" role="tab" :aria-selected="sideTab === 'credits' || isQa" @click="sideTab = 'credits'"><span class="tab-label">Créditos</span><span class="count">{{ creditsReady }}</span></button>
        <button v-if="!isQa" type="button" class="tab" role="tab" :aria-selected="sideTab === 'devices'" @click="sideTab = 'devices'"><span class="tab-label">Equipos</span><span class="count">{{ state.devices.length }}</span></button>
        <div class="region-actions">
          <button type="button" class="region-action" :title="`Volver a leer la base de ${target}`" :aria-label="`Volver a leer la base de ${target}`" @click="loadCredits(true)"><span class="ui-icon" data-icon="refresh" aria-hidden="true"></span></button>
        </div>
      </div>
      <template v-if="sideTab === 'credits' || isQa">
        <div class="side-search">
          <input v-model="creditQuery" class="input input-sm mono" placeholder="Solicitud o IMEI" @keydown.enter="loadCredits(true)" />
        </div>
        <p class="hint side-hint">{{ isQa
          ? 'Base de qa, sólo lectura: allá la plataforma de bloqueo es la real. Sirve para elegir el crédito y el equipo antes de una prueba.'
          : 'Créditos vigentes con equipo de la base local. Listo = lo que pide el backend del cambio y que el IMEI esté en Candado.' }}</p>
        <div class="region-body">
          <div v-if="creditsLoading && !creditsData" class="empty-note">Leyendo la base de {{ target }}…</div>
          <div v-if="creditsError" class="field-error side-error">{{ creditsError }}</div>
          <div v-for="c in creditsData?.credits || []" :key="c.userRequestId" class="device credit" :class="{ on: pickedCredit?.userRequestId === c.userRequestId }" @click="useCredit(c)">
            <span class="ui-icon dev-icon" :class="c.ready ? 'ok' : 'warn'" :data-icon="c.lockStatus === 'locked' || c.lockStatus === 'unlock_failed' ? 'lock' : 'unlock'" aria-hidden="true"></span>
            <div class="dev-main">
              <div class="dev-name">{{ c.userRequestId }} · {{ c.device || 'equipo' }}</div>
              <div class="mono small muted">{{ c.imei }}</div>
              <div class="small muted">{{ c.allied }}{{ c.lockStatus ? ` · ${c.lockStatus}` : '' }}{{ c.lastSwap ? ` · último cambio: ${c.lastSwap}` : '' }}</div>
              <div v-if="!c.ready" class="small reason">{{ c.reason }}</div>
              <button v-if="!isQa && c.inCandado === 'no está' && c.hasTenant && c.validImei" type="button" class="btn btn-secondary btn-xs adopt" :disabled="adopting === c.userRequestId" @click.stop="adoptCredit(c)">{{ adopting === c.userRequestId ? 'Trayendo…' : 'Traer a Candado' }}</button>
            </div>
            <span class="state-chip" :class="c.ready ? 'ok' : 'warn'">{{ c.ready ? 'listo' : 'no listo' }}</span>
          </div>
          <div v-if="creditsData && !creditsData.credits.length" class="empty-note">Ningún crédito vigente con equipo{{ creditQuery ? ' coincide' : '' }} en {{ target }}.</div>
        </div>
      </template>
      <template v-else>
      <div class="add-device">
        <div class="add-row">
          <input v-model="newImei" class="input input-sm mono" placeholder="IMEI de 15 dígitos" maxlength="15" @keydown.enter="addDevice" />
          <button type="button" class="btn btn-ghost btn-sm" title="Poner un IMEI de ejemplo" @click="pickSample">Ejemplo</button>
        </div>
        <span class="select"><select v-model="newTenant" class="input input-sm" title="Tenant"><option v-for="t in state.tenants" :key="t" :value="t">{{ t }}</option></select></span>
        <div class="add-row">
          <label class="checkbox-row small"><input v-model="newLocked" type="checkbox" class="checkbox" /> bloqueado</label>
          <button type="button" class="btn btn-secondary btn-sm" :disabled="newImei.length !== 15" @click="addDevice">Agregar</button>
        </div>
        <div v-if="formError" class="field-error">{{ formError }}</div>
        <p class="hint">Agregar uno lo pone enrolado sin pasar por el gateway, como un equipo que ya se vendió a crédito.</p>
      </div>
      <div class="region-body">
        <div v-for="d in state.devices" :key="d.imei" class="device">
          <span class="ui-icon dev-icon" :class="deviceState(d).cls" :data-icon="d.locked ? 'lock' : 'unlock'" aria-hidden="true"></span>
          <div class="dev-main">
            <div class="dev-name">{{ d.marketName }}</div>
            <div class="mono small muted">{{ d.imei }}</div>
            <div class="small muted">{{ d.tenant }}</div>
          </div>
          <span class="state-chip" :class="deviceState(d).cls">{{ deviceState(d).label }}</span>
          <div class="dev-actions">
            <button type="button" class="region-action" title="Usarlo como IMEI actual" aria-label="Usarlo como IMEI actual" @click="oldImei = d.imei; tenant = d.tenant"><span class="ui-icon" data-icon="pick" aria-hidden="true"></span></button>
            <button type="button" class="region-action" title="Borrarlo de la simulación" aria-label="Borrarlo de la simulación" @click="removeDevice(d.imei)"><span class="ui-icon" data-icon="trash" aria-hidden="true"></span></button>
          </div>
        </div>
        <div v-if="!state.devices.length" class="empty-note">Ningún equipo todavía. Agregá uno arriba o enrolá desde el ensayo.</div>
      </div>
      </template>
    </aside>

    <main v-if="isQa" class="editor">
      <div class="region-head"><span class="qa-flag">qa · sólo lectura</span></div>
      <div class="region-body">
        <div class="page">
          <p class="intro">En qa el gateway le habla a la plataforma de bloqueo <strong>real</strong>, con teléfonos físicos de prueba, y liberar un equipo no tiene vuelta atrás. Por eso acá no hay ensayo, perillas ni fallas: Candado sólo muestra lo que dice la base de qa (compartida con dev y staging). El cambio en qa se hace desde el backoffice de qa, con un equipo de prueba acordado.</p>
          <template v-if="pickedCredit">
            <dl class="facts">
              <dt>Solicitud</dt><dd class="mono">{{ pickedCredit.userRequestId }}</dd>
              <dt>Comercio</dt><dd>{{ pickedCredit.allied }} ({{ pickedCredit.alliedId }})</dd>
              <dt>Equipo</dt><dd>{{ pickedCredit.device || '—' }}</dd>
              <dt>IMEI</dt><dd class="mono">{{ pickedCredit.imei }}</dd>
              <dt>Bloqueo abierto</dt><dd>{{ pickedCredit.lockStatus || 'ninguno' }}</dd>
              <dt>Último cambio</dt><dd>{{ pickedCredit.lastSwap || 'ninguno (o la base todavía no tiene device_swaps)' }}</dd>
              <dt>Tenant de Trustonic</dt><dd>{{ pickedCredit.hasTenant ? 'sí' : 'no' }}</dd>
              <dt>¿Listo?</dt><dd>{{ pickedCredit.ready ? 'sí, según la base' : pickedCredit.reason }}</dd>
            </dl>
            <p class="hint">El estado del equipo en la plataforma real (bloqueado, enrolado) no se ve desde acá: la base dice lo que se intentó, no lo que pasó afuera.</p>
          </template>
          <div v-else class="empty-note">Elegí un crédito de la izquierda.</div>
        </div>
      </div>
    </main>
    <main v-else class="editor">
      <div class="tabs" role="tablist">
        <button type="button" class="tab" role="tab" :aria-selected="centerTab === 'swap'" @click="centerTab = 'swap'"><span class="tab-label">Cambio de IMEI</span></button>
        <button type="button" class="tab" role="tab" :aria-selected="centerTab === 'calls'" @click="centerTab = 'calls'"><span class="tab-label">Llamadas</span><span class="count">{{ state.events.length }}</span></button>
        <button type="button" class="tab" role="tab" :aria-selected="centerTab === 'messages'" @click="centerTab = 'messages'"><span class="tab-label">Mensajes</span><span class="count">{{ state.messages.length }}</span></button>
      </div>

      <div v-if="centerTab === 'swap'" class="region-body">
        <div class="page">
          <p class="intro">El cambio por garantía de CORE-654, contra el <strong>merchant-gateways real</strong> corriendo en local. El gateway le habla al LB One simulado, que responde según las hipótesis de la derecha. Lo que se ve acá es el gateway real frente a una hipótesis, no lo que hace Trustonic.</p>
          <div class="swap-form">
            <div class="field"><label>IMEI actual</label>
              <input v-model="oldImei" class="input input-sm mono" list="enrolled" maxlength="15" placeholder="el que tiene el crédito" />
              <datalist id="enrolled"><option v-for="d in enrolledDevices" :key="d.imei" :value="d.imei">{{ d.marketName }}</option></datalist>
            </div>
            <div class="field"><label>IMEI nuevo</label><input v-model="nextImei" class="input input-sm mono" maxlength="15" placeholder="el equipo de reemplazo" /></div>
            <div class="field"><label>Tenant</label><span class="select"><select v-model="tenant" class="input input-sm"><option v-for="t in state.tenants" :key="t" :value="t">{{ t }}</option></select></span></div>
            <div class="field"><label>Orden</label><span class="select"><select v-model="order" class="input input-sm">
              <option value="safe">Seguro: enrolar el nuevo, liberar el actual al final</option>
              <option value="release_first">Ingenuo: liberar el actual primero</option>
            </select></span></div>
          </div>
          <div class="swap-opts">
            <label class="checkbox-row small"><input v-model="unlockFirst" type="checkbox" class="checkbox" :disabled="order !== 'safe'" /> Desbloquear el actual antes de liberarlo, si está bloqueado</label>
            <label class="checkbox-row small"><input v-model="relockNew" type="checkbox" class="checkbox" :disabled="order !== 'safe'" /> Bloquear el nuevo si el actual estaba bloqueado</label>
            <button type="button" class="btn btn-sm" :disabled="running || !state.gatewayUp || oldImei.length !== 15 || nextImei.length !== 15" @click="runSwap">{{ running ? 'Ensayando…' : 'Ensayar el cambio' }}</button>
          </div>
          <div v-if="!state.gatewayUp" class="alert alert-warn"><div class="alert-title">El gateway no contesta en {{ state.gateway }}</div><div class="alert-desc">Lo levanta <span class="mono">make candado</span> (<span class="mono">candado/gateway.sh</span>); necesita ministack en :4566.</div></div>

          <template v-if="swapResult">
            <div class="outcome" :class="swapResult.ok ? 'ok' : swapResult.outcome.startsWith('⚠') ? 'bad' : 'warn'">{{ swapResult.outcome }}</div>
            <ol class="steps">
              <li v-for="s in swapResult.steps" :key="s.n" class="step" :class="[s.kind, s.ok ? 'ok' : 'bad']">
                <button type="button" class="step-head" :aria-expanded="openStep === s.n" :disabled="!s.call" @click="openStep = openStep === s.n ? null : s.n">
                  <span class="step-n">{{ s.n }}</span>
                  <span class="step-mark" aria-hidden="true">{{ s.ok ? '✓' : '✗' }}</span>
                  <span class="step-name">{{ s.name }}</span>
                  <span class="step-kind">{{ KIND[s.kind] }}</span>
                  <span v-if="s.call" class="mono small muted">{{ s.call.method }} {{ s.call.path.split('?')[0] }} · {{ s.call.status || '—' }}</span>
                </button>
                <div class="step-note">{{ s.note }}</div>
                <div class="step-states small"><span>actual: <strong>{{ s.oldAfter }}</strong></span><span>nuevo: <strong>{{ s.newAfter }}</strong></span></div>
                <pre v-if="openStep === s.n && s.call" class="raw">{{ pretty(s.call.body) }}</pre>
              </li>
            </ol>
          </template>
        </div>
      </div>

      <div v-else-if="centerTab === 'messages'" class="region-body">
        <div class="page">
          <p class="intro">Lo que legacy-backend local le pidió a la mensajería mientras apunta al buzón de Candado ({{ state.messaging }}, con <span class="mono">bin/candado backend on</span>). Nada de esto salió de la Mac.</p>
          <div v-for="m in [...state.messages].reverse()" :key="m.seq" class="step ok">
            <div class="step-head"><span class="step-n">{{ m.seq }}</span><span class="step-name">{{ m.to || 'sin destinatario' }}</span><span v-if="m.kind" class="step-kind">{{ m.kind }}</span><span class="mono small muted">{{ clock(m.at) }} · {{ m.method }} {{ m.path }}</span></div>
            <div class="step-note">{{ m.text }}</div>
            <pre class="raw">{{ pretty(m.body) }}</pre>
          </div>
          <div v-if="!state.messages.length" class="empty-note">El buzón está vacío.</div>
        </div>
      </div>

      <div v-else class="region-body">
        <table class="table calls">
          <thead><tr><th>#</th><th>Hora</th><th>De</th><th>Operación</th><th>IMEI</th><th>Código</th><th>Antes → después</th><th>Detalle</th></tr></thead>
          <tbody>
            <tr v-for="e in events" :key="e.seq" :class="{ fault: e.fault }">
              <td class="num">{{ e.seq }}</td>
              <td class="mono small">{{ clock(e.at) }}</td>
              <td class="small">{{ SOURCE[e.source] || e.source }}</td>
              <td>{{ e.op }}</td>
              <td class="mono small">{{ e.imei }}</td>
              <td class="mono small" :class="codeClass(e.code)">{{ e.code }}</td>
              <td class="small">{{ e.before && e.after ? `${e.before} → ${e.after}` : '' }}</td>
              <td class="small">{{ e.detail }}</td>
            </tr>
          </tbody>
        </table>
        <div v-if="!events.length" class="empty-note">Todavía no hubo llamadas.</div>
      </div>
    </main>

    <aside v-show="shown.aux" class="auxiliarybar" aria-label="Hipótesis y fallas">
      <div class="rsz rsz-edge-left" v-resize="auxResize"></div>
      <div class="region-head">
        <span>Hipótesis</span>
        <div v-if="!isQa" class="region-actions">
          <button type="button" class="region-action" title="Empezar de cero: sin equipos, sin llamadas, hipótesis por defecto" aria-label="Empezar de cero" @click="resetAll"><span class="ui-icon" data-icon="eraser" aria-hidden="true"></span></button>
        </div>
      </div>
      <div v-if="isQa" class="region-body"><div class="aux-pad"><p class="hint">En qa no hay hipótesis ni fallas: la respuesta la da Trustonic. Volvé a «Local» en la barra de abajo para ensayar.</p></div></div>
      <div v-else class="region-body">
        <div class="aux-pad">
          <p class="hint">Lo que Trustonic hace y no está documentado. Cambiarlo cambia cómo responde el LB One simulado; el gateway es el real.</p>
          <fieldset v-for="(k, key) in KNOBS" :key="key" class="knob">
            <legend>{{ k.title }}</legend>
            <label v-for="(text, value) in k.options" :key="value" class="radio-row">
              <input type="radio" :name="key" :value="value" :checked="state.knobs[key] === value" @change="setKnob(key, value)" />
              <span>{{ text }}</span>
            </label>
          </fieldset>

          <div class="aux-title">Fallas inyectadas</div>
          <p class="hint">La próxima llamada a esa operación falla. HTTP 200 la pone como rechazo del equipo; otro código, en toda la respuesta.</p>
          <div class="fault-form">
            <span class="select"><select v-model="faultOp" class="input input-sm"><option v-for="(t, o) in OPS" :key="o" :value="o">{{ t }}</option></select></span>
            <input v-model="faultStatus" class="input input-sm mono" type="number" title="HTTP" aria-label="HTTP" />
            <input v-model="faultCode" class="input input-sm mono" title="resultCode" aria-label="resultCode" />
            <input v-model="faultTimes" class="input input-sm mono" type="number" min="1" title="veces" aria-label="veces" />
            <button type="button" class="btn btn-secondary btn-sm" @click="addFault">Inyectar</button>
          </div>
          <div v-for="(f, i) in state.faults" :key="i" class="fault small"><span>{{ OPS[f.op] || f.op }}</span><span class="mono">HTTP {{ f.status }} · {{ f.code }}</span><span class="muted">×{{ f.times }}</span></div>
          <button v-if="state.faults.length" type="button" class="btn btn-link btn-sm" @click="clearFaults">Quitar las fallas</button>
        </div>
      </div>
    </aside>

    </template>

    <footer class="statusbar">
      <span v-if="apiError" class="bad-text">{{ apiError }}</span>
      <span v-else-if="isQa">
        <span class="qa-flag">qa · sólo lectura</span> · base de qa (compartida con dev y staging) · {{ creditsData?.credits.length ?? 0 }} créditos con equipo
      </span>
      <span v-else>
        <span class="dot" :class="state.gatewayUp ? 'ok' : 'bad'" aria-hidden="true"></span>
        gateway {{ state.gatewayUp ? 'arriba' : 'abajo' }} ({{ state.gateway }}) · LB One simulado en :5273 · {{ state.devices.length }} equipos
      </span>
      <button type="button" class="btn btn-ghost btn-xs view-switch" :title="simple ? 'Créditos, qa, llamadas, mensajes y fallas' : 'Un solo celular, paso a paso'" @click="setView(simple ? 'advanced' : 'simple')">{{ simple ? 'Avanzado' : 'Simple' }}</button>
      <div v-if="!simple" class="toggle-group toggle-joined target-switch" role="group" aria-label="Base">
        <button type="button" class="toggle toggle-xs" :aria-pressed="!isQa" title="Local: el laboratorio, con el LB One simulado" @click="setTarget('local')">Local</button>
        <button type="button" class="toggle toggle-xs" :aria-pressed="isQa" title="qa: sólo lectura, la plataforma real" @click="setTarget('qa')">qa</button>
      </div>
      <div class="layout-controls" role="group" aria-label="Tema y regiones visibles">
        <button ref="themeToggle" type="button" class="region-action theme-toggle"><span class="ui-icon" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="!!shown.sidebar" title="Mostrar u ocultar los equipos" aria-label="Mostrar u ocultar los equipos" @click="toggleSidebar"><span class="ui-icon" data-icon="sidebar" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="!!shown.aux" title="Mostrar u ocultar las hipótesis" aria-label="Mostrar u ocultar las hipótesis" @click="toggleAux"><span class="ui-icon" data-icon="detail" aria-hidden="true"></span></button>
      </div>
    </footer>
  </div>
</template>
