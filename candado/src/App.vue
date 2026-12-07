<script setup>
/* CANDADO — el laboratorio del bloqueo de equipos, en una sola vista (decisión de Miguel, 2026-12-03).
 *
 * Izquierda: el celular del crédito, su estado y su paso a paso (cada cambio de estado de sus IMEI).
 * Centro: cambiar el IMEI, con pausas como en la realidad, y los pasos del cambio.
 * Derecha: el flujo del cambio con un punto por paso: tocar un punto marca «falla acá» (una caída de la plataforma o
 * la red en ese paso); después de cada cambio, cada punto dice cómo le fue y debajo aparece lo que se deshizo. Abajo,
 * las hipótesis sobre lo que Trustonic no documenta (los rechazos por reglas).
 * Abajo, en la barra, «local · qa»: en qa el celular es el teléfono de pruebas REAL de la tenant de qa/lab, que se consulta,
 * bloquea y desbloquea por el merchant-gateways del modo QA (server/qa.go, `make candado-qa`), sin backend ni backoffice.
 * Lo de antes (créditos reales, llamadas, mensajes, fallas por operación) sigue por consola: `bin/candado`.
 * Todo lo que cambia lo cambia el servidor (`candado/server`); acá sólo se muestra y se pide.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { readSize, saveSize, fitRegions, cssSize, vResize, bindThemeToggle } from './workbench.js'

const EMPTY = { phoneStart: null, focus: '', lineage: [], devices: [], knobs: {}, events: [], gatewayUp: false, gateway: '', failAt: [], paceMs: 0, messages: [], otp: null, wire: [], swaps: [] }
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
const clock = (t) => new Date(t).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
const pretty = (v) => JSON.stringify(v, null, 2)
function readPref(key, fallback) { try { return localStorage.getItem(key) ?? fallback } catch { return fallback } }
function savePref(key, value) { try { localStorage.setItem(key, value) } catch { /* sin almacenamiento: queda en esta pestaña */ } }

// ---- el celular ----
function deviceState(d) {
  const pending = d.transition === 'lock' ? ' · bloqueo pendiente' : d.transition === 'unlock' ? ' · desbloqueo pendiente' : ''
  if (d.enrollment === 'released') return d.locked ? { label: 'desenrolado y bloqueado' + pending, cls: 'bad' } : { label: 'desenrolado' + pending, cls: 'muted' }
  if (d.ready && !d.locked) return { label: 'enrolado, sin configurar' + pending, cls: 'warn' }
  return d.locked ? { label: 'bloqueado' + pending, cls: 'warn' } : { label: 'enrolado' + pending, cls: pending ? 'warn' : 'ok' }
}
const phone = computed(() => state.value.devices.find((d) => d.imei === state.value.focus) || null)
const lineage = computed(() => state.value.lineage || [])
const running = ref(false)
const liveNew = ref('')
const OP_LABEL = { upload: 'Enrolar', lock: 'Bloquear', unlock: 'Desbloquear', release: 'Desenrolar', phone: 'Vendido a crédito', focus: 'Pasa a ser el celular del crédito', checkin: 'El teléfono se conectó' }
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
// Un IMEI de prueba válido: TAC de un Galaxy A51, seis dígitos al azar y el dígito de control de Luhn.
function randomImei() {
  const body = '35438011' + String(Math.floor(Math.random() * 1e6)).padStart(6, '0')
  let sum = 0
  for (let i = 0; i < 14; i++) { let d = Number(body[13 - i]); if (i % 2 === 0) { d *= 2; if (d > 9) d -= 9 } sum += d }
  return body + String((10 - (sum % 10)) % 10)
}
async function setPhone() {
  phoneError.value = ''
  try { await api('POST', '/phone', { imei: newPhoneImei.value.trim(), tenant: 'candado-tenant-a', locked: false }); newPhoneImei.value = ''; result.value = null; await load() } catch (e) { phoneError.value = e.message }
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
// Equipos que quedaron en la plataforma sin ser el celular del crédito: un cambio que no se pudo deshacer deja el
// nuevo enrolado (y quizás bloqueado) sin crédito. Mientras corre un cambio, el de reemplazo no cuenta.
// Sólo los de la tenant del celular: uno enrolado en otra tenant es de otro cliente de la plataforma, no algo que dejó un cambio.
const orphans = computed(() => state.value.devices.filter((d) => d.enrollment === 'enrolled' && d.tenant === phone.value?.tenant && !lineage.value.includes(d.imei) && !(running.value && d.imei === liveNew.value)))
// Las transiciones pendientes de los IMEI de este celular (el viejo puede quedar con una después del cambio).
const pendingImeis = computed(() => state.value.devices.filter((d) => (d.transition || (d.ready && d.enrollment !== 'released')) && lineage.value.includes(d.imei)))
async function checkinImei(imei) {
  phoneError.value = ''
  try { await api('POST', '/checkin', { imei }) } catch (e) { phoneError.value = e.message }
  await load()
}
// Empezar de cero con el mismo celular, para una prueba limpia. Las hipótesis y las fallas marcadas no se tocan.
async function resetPhone() {
  phoneError.value = ''
  try { await api('POST', '/phone/reset'); result.value = null; newImei.value = ''; imeiCheck.value = null; otpError.value = ''; openStep.value = null } catch (e) { phoneError.value = e.message }
  await load()
}

// ---- el ambiente: local (el simulador) o qa (la plataforma real, el teléfono de pruebas) ----
const env = ref(readPref('candado.env', 'local') === 'qa' ? 'qa' : 'local')
function setEnv(v) { env.value = v; savePref('candado.env', v); qaConfirm.value = ''; if (v === 'qa') { loadQa(); loadInventory() } }
const qa = ref({ up: false, gateway: '', imeis: [], phones: [], focus: '', release: false, releaseWhy: '', releasePending: '', config: '', device: null, calls: [], error: '' })
const qaBusy = ref(false)
const qaConfirm = ref('') // 'lock' o 'unlock' mientras espera la confirmación
const qaImei = computed(() => qa.value.focus || qa.value.imeis[0] || '')
let qaFastUntil = 0 // después de una orden se consulta seguido, para ver cuándo la aplica el teléfono
function qaDev(body) { const l = body?.devices; return Array.isArray(l) && l.length ? l[0] : null }
// El estado real es stateInfo (Active · Locked) y lo pendiente, la última entrada de transitionQueue: el lockStatus del
// gateway dice `unlocked` también con el teléfono bloqueado (medido el 2026-12-03).
function qaState(d) {
  if (!d) return { label: 'no está en la plataforma', cls: 'muted', locked: false, pending: null }
  const locked = d.stateInfo === 'Locked'
  const queue = Array.isArray(d.transitionQueue) ? d.transitionQueue : []
  const pending = queue.length ? queue[queue.length - 1] : null
  const p = pending === 'Locked' ? ' · bloqueo pendiente' : pending === 'Active' ? ' · desbloqueo pendiente' : ''
  if (d.enrollmentStatus && d.enrollmentStatus !== 'COMPLETED') return { label: `registro ${d.enrollmentStatus}`, cls: 'muted', locked, pending }
  return { label: (locked ? 'bloqueado' : 'desbloqueado') + p, cls: locked || p ? 'warn' : 'ok', locked, pending }
}
const qaNow = computed(() => qaState(qa.value.device))
async function loadQa() {
  try {
    const info = await api('GET', '/qa')
    Object.assign(qa.value, { up: info.up, gateway: info.gateway, imeis: info.imeis || [], phones: info.phones || [], focus: info.focus || '',
      release: !!info.release, releaseWhy: info.releaseWhy || '', releasePending: info.releasePending || '', config: info.config || '' })
    if (info.up && info.imeis?.[0]) {
      const e = await api('GET', `/qa/status?imei=${encodeURIComponent(info.focus || info.imeis[0])}`)
      qa.value.device = e.ok ? qaDev(e.body) : null
      qa.value.error = e.ok ? '' : `La plataforma respondió HTTP ${e.status || '—'}${e.error ? ' · ' + e.error : ''}`
    }
    qa.value.calls = await api('GET', '/qa/calls?n=300')
  } catch (err) { qa.value.error = err.message }
}
// Bloquear o desbloquear el teléfono de verdad: el primer toque pide confirmar, el segundo lo manda.
async function qaAction(op) {
  if (qaConfirm.value !== op) { qaConfirm.value = op; return }
  qaConfirm.value = ''
  qaBusy.value = true
  qa.value.error = ''
  try {
    const e = await api('POST', `/qa/${op}`, { imei: qaImei.value, confirm: qaImei.value })
    if (!e.ok) qa.value.error = `La plataforma respondió HTTP ${e.status || '—'}${e.code ? ' · ' + e.code : ''}${e.error ? ' · ' + e.error : ''}`
  } catch (err) { qa.value.error = err.message }
  qaBusy.value = false
  qaFastUntil = Date.now() + 90000
  await loadQa()
}
// Las llamadas de este teléfono desde el último «empezar de cero» (la marca `reset` del registro).
const qaSince = computed(() => {
  const calls = qa.value.calls.filter((c) => c.imei === qaImei.value)
  let i = calls.length - 1
  while (i >= 0 && calls[i].op !== 'reset') i--
  return calls.slice(i + 1)
})
// Empezar de cero en qa: la plataforma es la real y no se recrea. Deja el teléfono desbloqueado (si hace falta, con
// confirmación, como «Desbloquear») y el paso a paso arranca de nuevo; lo de antes queda en el registro.
const qaNeedsUnlock = computed(() => qaNow.value.pending ? qaNow.value.pending === 'Locked' : qaNow.value.locked)
async function qaReset() {
  if (qaNeedsUnlock.value && qaConfirm.value !== 'reset') { qaConfirm.value = 'reset'; return }
  qaConfirm.value = ''
  qaBusy.value = true
  qa.value.error = ''
  try {
    const out = await api('POST', '/qa/reset', { imei: qaImei.value, confirm: qaNeedsUnlock.value ? qaImei.value : '' })
    if (out.unlock && !out.unlock.ok) qa.value.error = `El desbloqueo falló: HTTP ${out.unlock.status || '—'}${out.unlock.code ? ' · ' + out.unlock.code : ''}`
    if (out.unlocked) qaFastUntil = Date.now() + 90000
  } catch (err) { qa.value.error = err.message }
  qaBusy.value = false
  await loadQa()
}
// El paso a paso del teléfono real: cada orden y cada cambio de estado que vio una consulta, en orden.
const qaTimeline = computed(() => {
  const out = []
  let prev = ''
  let prevContact = ''
  qaSince.value.forEach((c, i) => {
    if (c.op === 'lock' || c.op === 'unlock') {
      out.push({ key: i, at: c.at, label: c.op === 'lock' ? 'Bloquear' : 'Desbloquear', ok: c.ok, after: 'la plataforma la aceptó', code: c.code || c.error || `HTTP ${c.status}` })
      return
    }
    if (!c.ok) { out.push({ key: i, at: c.at, label: 'Consultar', ok: false, after: '', code: c.error || `HTTP ${c.status}` }); prev = ''; return }
    const d = qaDev(c.body)
    const st = qaState(d).label
    const contact = d?.lastCheckIn || ''
    if (st !== prev) out.push({ key: i, at: c.at, label: prev && contact !== prevContact ? 'El teléfono se conectó' : 'Estado', ok: true, after: st })
    prev = st
    prevContact = contact
  })
  return out.slice(-40)
})

// La última orden como un flujo: no hay más llamadas que una (el gateway pide el token y le pasa la orden a la
// plataforma); lo que pasa después es en el tiempo: la plataforma la deja en cola y el teléfono la aplica al conectarse.
const qaTab = ref(readPref('candado.qa-tab', 'lock') === 'swap' ? 'swap' : 'lock')
function setQaTab(v) { qaTab.value = v; savePref('candado.qa-tab', v) }
const qaOrder = computed(() => {
  const calls = qaSince.value
  let i = calls.length - 1
  while (i >= 0 && calls[i].op !== 'lock' && calls[i].op !== 'unlock') i--
  if (i < 0) return null
  const o = calls[i]
  const want = o.op === 'lock' ? 'Locked' : 'Active'
  const verb = o.op === 'lock' ? 'bloqueo' : 'desbloqueo'
  const t0 = Date.parse(o.at)
  const secs = (t) => Math.max(0, Math.round((Date.parse(t) - t0) / 1000))
  const later = calls.slice(i + 1).filter((c) => c.op === 'status' && c.ok).map((c) => qaDev(c.body)).filter(Boolean)
  const queued = later.find((d) => (d.transitionQueue || []).includes(want))
  const applied = later.find((d) => d.stateInfo === want && !(d.transitionQueue || []).length)
  const steps = [{ n: 1, name: `Pedir el ${verb} al gateway`, state: o.ok ? 'ok' : 'bad', http: o.status, code: o.code,
    note: o.ok ? `la plataforma lo aceptó (${o.ms} ms)` : `falló: ${o.code || o.error || 'HTTP ' + o.status}` }]
  if (o.ok) {
    steps.push({ n: 2, name: 'La plataforma lo deja en cola', state: queued ? 'ok' : applied ? 'skip' : 'wait',
      note: queued ? `en transitionQueue (${want})` : applied ? 'no se vio en cola: el teléfono lo aplicó antes de la siguiente consulta' : 'consultando…' })
    steps.push({ n: 3, name: 'El teléfono lo aplica', state: applied ? 'ok' : 'wait',
      note: applied ? `stateInfo ${want} a los ${secs(applied.lastChanged)} s de pedirlo, cuando el teléfono se conectó` : 'esperando que el teléfono se conecte: apagado o sin datos, queda en cola' })
  }
  return { op: o.op, at: o.at, steps, done: !o.ok || !!applied }
})
// El cambio de IMEI en qa: el mismo orden seguro de local contra la plataforma real, del teléfono en foco a otro de la
// lista (candado/qa-phones.json). Liberar el actual no tiene vuelta atrás: el servidor no empieza sin `release` en ese
// archivo, y acá se confirma con dos toques.
const qaNewImei = ref('')
// Los que sirven como IMEI nuevo: los libres según el inventario (enrolado, un IMEI ya no sirve como nuevo). Sin
// inventario todavía, todos menos el actual.
const qaOthers = computed(() => {
  const all = (qa.value.phones.length ? qa.value.phones : qa.value.imeis.map((imei) => ({ imei }))).filter((p) => p.imei && p.imei !== qaImei.value)
  if (!inv.value.items.length) return all
  const free = new Set(inv.value.items.filter((x) => x.kind === 'free').map((x) => x.imei))
  return all.filter((p) => free.has(p.imei))
})
const qaPhoneName = (imei) => qa.value.phones.find((p) => p.imei === imei)?.name || ''
// Un IMEI virtual (sin teléfono físico) se enrola y se libera, pero nunca se bloquea; liberarlo no pide `release`.
const qaIsVirtual = (imei) => !!qa.value.phones.find((p) => p.imei === imei)?.virtual
const qaFocusVirtual = computed(() => qaIsVirtual(qaImei.value))
async function qaSetFocus(imei) {
  qa.value.error = ''
  try { await api('POST', '/qa/focus', { imei }) } catch (e) { qa.value.error = e.message }
  qaSwapResult.value = null
  await loadQa()
}
// El inventario (la barra derecha en qa): el estado en la plataforma REAL de cada teléfono de la lista, para elegir el
// equipo actual (uno enrolado) y el nuevo (uno libre). Lo consulta el servidor de a ocho y lo guarda un minuto.
const inv = ref({ at: '', items: [], loading: false, error: '' })
async function loadInventory(fresh = false) {
  inv.value.loading = true
  try {
    const out = await api('GET', `/qa/inventory${fresh ? '?fresh=1' : ''}`)
    Object.assign(inv.value, { at: out.at, items: out.items || [], error: '' })
  } catch (e) { inv.value.error = e.message }
  inv.value.loading = false
}
const INV_KIND = {
  ready: { label: 'listo', cls: 'ok', title: 'Enrolado y en Ready For Use: un cambio llega hasta desenrolarlo (con SOLD_FOR_CASH)' },
  active: { label: 'activo', cls: 'ok', title: 'Enrolado y activo' },
  locked: { label: 'bloqueado', cls: 'bad', title: 'Enrolado y bloqueado' },
  transition: { label: 'enrolado · en cola', cls: 'warn', title: 'Enrolado, con una transición en cola: mientras tanto la plataforma no deja desenrolarlo' },
  released: { label: 'desenrolado', cls: 'muted', title: 'Desenrolado: no sirve ni como actual ni como nuevo (volver a enrolarlo da 409)' },
  free: { label: 'libre', cls: 'muted', title: 'La plataforma no lo tiene: sirve como equipo nuevo' },
  unknown: { label: 'sin respuesta', cls: 'bad', title: 'La consulta falló' },
}
// Las secciones de la barra derecha: el teléfono real aparte y los virtuales por modelo. Un nombre «Samsung Galaxy S26 · 3»
// va a «Samsung Galaxy S26»; los «Virtual N» de la lista vieja son todos del mismo TAC, que la plataforma reporta como
// Samsung Q8 (SM-F976B).
const invModel = (x) => (/^Virtual \d+$/.test(x.name || '') ? 'Samsung Q8 · Virtual' : (x.name || '').split(' · ')[0] || 'Sin nombre')
const invShort = (x) => (/^Virtual \d+$/.test(x.name || '') ? x.name : (x.name || '').split(' · ')[1] || x.name || x.imei)
const INV_ORDER = ['ready', 'active', 'locked', 'transition', 'free', 'released', 'unknown']
const invGroups = computed(() => {
  const groups = []
  // Primero los enrolados de cualquier origen: son los que pueden ser el equipo actual de un cambio.
  const enrolled = inv.value.items.filter((x) => ['ready', 'active', 'locked', 'transition'].includes(x.kind))
    .sort((a, b) => INV_ORDER.indexOf(a.kind) - INV_ORDER.indexOf(b.kind))
  if (enrolled.length) groups.push({ key: 'enrolled', title: 'Enrolados', open: true, full: true,
    note: 'Están en la plataforma. Sólo los «listo» se pueden cambiar: los «en cola» esperan una transición y mientras tanto no se liberan.', items: enrolled })
  const real = inv.value.items.filter((x) => !x.virtual)
  if (real.length) groups.push({ key: 'real', title: real.length === 1 ? `Real · ${real[0].name || real[0].model || 'teléfono'}` : 'Reales', note: 'Teléfono de verdad: se bloquea en la mano.', items: real })
  for (const x of inv.value.items.filter((y) => y.virtual)) {
    const m = invModel(x)
    let g = groups.find((y) => y.key === m)
    if (!g) groups.push(g = { key: m, title: `Virtual · ${m.replace(/ · Virtual$/, ' (1–10)')}`, items: [] })
    g.items.push(x)
  }
  for (const g of groups) {
    const n = {}
    for (const x of g.items) n[x.kind] = (n[x.kind] || 0) + 1
    g.counts = INV_ORDER.filter((k) => n[k]).map((k) => `${n[k]} ${k === 'transition' ? 'en cola' : INV_KIND[k].label}${n[k] > 1 && (k === 'free' || k === 'released') ? 's' : ''}`).join(' · ')
    g.hasCurrent = g.items.some((x) => x.imei === qaImei.value || x.imei === qaNewImei.value)
  }
  return groups
})
const invRole = (x) => (['ready', 'active', 'locked', 'transition'].includes(x.kind) ? 'old' : x.kind === 'free' ? 'new' : '')
function invPick(x) { if (invRole(x) === 'old') invPickOld(x); else if (invRole(x) === 'new') invPickNew(x) }
const invPicked = (imei) => inv.value.items.find((x) => x.imei === imei)
const invShortFull = (x) => (x.virtual ? `${invModel(x).replace(/ · Virtual$/, '')} · ${invShort(x)}` : x.name || x.imei)
// «qa: el equipo del crédito 501917 …» → 501917 (sólo si HOY es su equipo, no «fue el equipo»)
const invCredit = (x) => (/^qa: el equipo del crédito (\d+)/.exec(x.credit || '') || [])[1] || ''
const invAgo = computed(() => {
  if (!inv.value.at) return ''
  const s = Math.max(0, Math.round((Date.now() - new Date(inv.value.at).getTime()) / 1000))
  return s < 60 ? `hace ${s} s` : `hace ${Math.round(s / 60)} min`
})
function invPickOld(x) { setQaTab('swap'); if (x.imei !== qaImei.value) qaSetFocus(x.imei) }
function invPickNew(x) { setQaTab('swap'); qaNewImei.value = x.imei }
// La barra izquierda en qa: el teléfono real y UN virtual para pruebas. El virtual es el que está listo y tiene crédito
// en qa; si no hay, cualquiera listo; si tampoco, el actual si es virtual.
// Si no hay uno listo, se queda el último virtual que fue el actual (aunque esté en cola), para ver si cambia de estado.
const qaLastVirtual = ref(readPref('candado.qa-virtual', ''))
watch(qaImei, (v) => { if (v && qaIsVirtual(v)) { qaLastVirtual.value = v; savePref('candado.qa-virtual', v) } }, { immediate: true })
const qaTestVirtual = computed(() => {
  const v = inv.value.items.filter((x) => x.virtual && x.kind !== 'free')
  const ready = v.filter((x) => x.kind === 'ready')
  return ready.find((x) => x.imei === qaImei.value) || ready.find((x) => invCredit(x)) || ready[0]
    || v.find((x) => x.imei === qaImei.value) || v.find((x) => x.imei === qaLastVirtual.value)
    || v.find((x) => x.imei === [...qa.value.calls].reverse().find((c) => c.op === 'swap:enroll' || c.op === 'enroll')?.imei) || null
})
const qaCards = computed(() => {
  const real = inv.value.items.find((x) => !x.virtual)
    || (qa.value.phones.find((p) => !p.virtual) && { ...qa.value.phones.find((p) => !p.virtual), kind: 'unknown' })
  // Los virtuales: primero los que se pueden cambiar, los más recientes arriba (por la última vez que Candado los enroló).
  const enrolledAt = {}
  for (const c of qa.value.calls) if (c.op === 'swap:enroll' || c.op === 'enroll') enrolledAt[c.imei] = c.at
  const rank = { ready: 0, active: 1, locked: 1, transition: 2 }
  // Sólo los que se pueden cambiar; uno en cola aparece únicamente si es el actual (el nuevo de un cambio recién hecho).
  const virtuals = inv.value.items.filter((x) => x.virtual && (x.kind === 'ready' || (x.kind in rank && x.imei === qaImei.value)))
    .sort((a, b) => (rank[a.kind] - rank[b.kind]) || String(enrolledAt[b.imei] || '').localeCompare(String(enrolledAt[a.imei] || '')))
  if (!virtuals.length && qaTestVirtual.value) virtuals.push(qaTestVirtual.value)
  return [real, ...virtuals].filter(Boolean)
})
// El libre de la barra: el elegido como IMEI nuevo si es libre; si no, el primero libre de la lista.
const qaTopOpen = ref(readPref('candado.qa-top-open', '1') !== '0')
function toggleQaTop() { qaTopOpen.value = !qaTopOpen.value; savePref('candado.qa-top-open', qaTopOpen.value ? '1' : '0') }
const qaNewOpen = ref(readPref('candado.qa-new-open', '1') !== '0')
function toggleQaNew() { qaNewOpen.value = !qaNewOpen.value; savePref('candado.qa-new-open', qaNewOpen.value ? '1' : '0') }
const qaWatching = ref({})
// El cronómetro de las tarjetas que se esperan: corre sólo mientras haya alguna.
const qaTick = ref(Date.now())
let qaTickTimer = null
function qaTickRun() {
  if (qaTickTimer || !Object.keys(qaWatching.value).length) return
  qaTickTimer = setInterval(() => {
    qaTick.value = Date.now()
    if (!Object.keys(qaWatching.value).length) { clearInterval(qaTickTimer); qaTickTimer = null }
  }, 1000)
}
const qaElapsed = (imei) => {
  const s = Math.max(0, Math.round((qaTick.value - (qaWatching.value[imei] || qaTick.value)) / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
// Lo que dijo la consulta se pone en el inventario al momento: el que llega a listo sube a «Enrolados en Trustonic» sin
// esperar la próxima lectura entera, que se hace una sola vez al final aunque terminen muchos juntos.
function qaPatchItem(imei, kind, extra = {}) {
  inv.value.items = inv.value.items.map((x) => (x.imei === imei ? { ...x, kind, ...extra } : x))
}
let qaRefreshTimer = null
function qaRefreshSoon() {
  clearTimeout(qaRefreshTimer)
  qaRefreshTimer = setTimeout(() => loadInventory(true), 2000)
}
const qaFreeList = computed(() => inv.value.items.filter((x) => x.virtual && x.kind === 'free'))
// En la vista de nuevos también quedan los que se enrolaron y quedaron en cola (menos el actual), para quitarlos.
// Arriba los que se están esperando (el más reciente primero), después los que quedaron en cola y al final los libres.
const qaNewList = computed(() => {
  const w = qaWatching.value
  const waiting = inv.value.items.filter((x) => x.virtual && w[x.imei] && x.imei !== qaImei.value).sort((a, b) => w[b.imei] - w[a.imei])
  const stuck = inv.value.items.filter((x) => x.virtual && !w[x.imei] && x.kind === 'transition' && x.imei !== qaImei.value)
  return [...waiting, ...stuck, ...qaFreeList.value.filter((x) => !w[x.imei])]
})

// La consola de qa (el panel de abajo): lo que pasó al generar, enrolar, esperar y quitar, lo último arriba.
const qaConsole = ref([])
function qaLog(what, imei, result, tone = 'ok') {
  qaConsole.value.unshift({ seq: Date.now() + Math.random(), at: new Date().toISOString(), what, imei, result, tone })
  if (qaConsole.value.length > 200) qaConsole.value.length = 200
  panelOpen.value = true
}
const shortName = (imei) => { const x = inv.value.items.find((y) => y.imei === imei); return x ? invShortFull(x).replace(/^Samsung (Galaxy )?/, '') : imei }

const qaGenerating = ref(false)
async function qaGenerate() {
  qaGenerating.value = true
  try {
    const out = await api('POST', '/qa/generate', { count: 10 })
    for (const g of out.generated || []) qaLog('Generar', g.imei, `${g.name.replace(/^Generado /, 'Gen. ')} · TAC ${g.tac}: libre en la lista, sin enrolar`)
    await loadQa()
  } catch (e) { qaLog('Generar', '', e.message, 'bad') }
  qaGenerating.value = false
  await loadInventory(true)
}

// Después de enrolar, se consulta cada 20 s durante 4 minutos (algunos llegan a «Ready For Use» pasado el minuto).
const QA_WATCH_POLLS = 12
const kindOfStatus = (c) => {
  const d = c?.body?.devices?.[0]
  if (!c?.ok || !d) return { kind: 'unknown', label: c?.error || `HTTP ${c?.status || '—'}` }
  const q = d.transitionQueue || []
  if (d.stateInfo === 'Released') return { kind: 'released', label: 'desenrolado' }
  if (q.length) return { kind: 'transition', label: `${d.stateInfo || '—'}, con «${q.join(', ')}» en cola` }
  if (d.stateInfo === 'Ready For Use') return { kind: 'ready', label: 'Ready For Use: listo para cambiar' }
  return { kind: d.stateInfo ? 'active' : 'free', label: d.stateInfo || 'la plataforma no lo tiene' }
}
function qaStopWatch(imei) {
  const { [imei]: _, ...rest } = qaWatching.value
  qaWatching.value = rest
}
async function qaWatch(imei) {
  const name = shortName(imei)
  qaWatching.value = { ...qaWatching.value, [imei]: qaWatching.value[imei] || Date.now() }
  qaTick.value = Date.now()
  qaTickRun()
  let last = ''
  for (let i = 0; i < QA_WATCH_POLLS; i++) {
    if (i) await new Promise((r) => setTimeout(r, 20000))
    if (!qaWatching.value[imei]) return
    let k
    try { k = kindOfStatus(await api('GET', `/qa/status?imei=${imei}`)) } catch (e) { k = { kind: 'unknown', label: e.message } }
    const secs = Math.round((Date.now() - qaWatching.value[imei]) / 1000)
    if (k.label !== last) qaLog('Esperar', imei, `${name} a los ${secs} s: ${k.label}`, k.kind === 'ready' ? 'ok' : k.kind === 'transition' ? 'warn' : k.kind === 'unknown' ? 'bad' : 'ok')
    last = k.label
    if (k.kind !== 'unknown') qaPatchItem(imei, k.kind)
    if (k.kind === 'ready') qaLog('Listo', imei, `${name} llegó a «Ready For Use» en ${qaElapsed(imei)}: subió a «Enrolados en Trustonic» y sirve como equipo actual`)
    if (k.kind !== 'transition') break
    if (i === QA_WATCH_POLLS - 1) qaLog('Esperar', imei, `${name} quedó en cola a los 4 minutos: no se puede desenrolar. Lo podés quitar de la lista con el tacho.`, 'warn')
  }
  const { [imei]: _, ...rest } = qaWatching.value
  qaWatching.value = rest
  qaRefreshSoon()
}

const retireConfirm = ref('')
async function qaRetire(x) {
  if (retireConfirm.value !== x.imei) { retireConfirm.value = x.imei; return }
  retireConfirm.value = ''
  try {
    await api('POST', '/qa/retire', { imei: x.imei, confirm: x.imei })
    qaLog('Quitar', x.imei, `${shortName(x.imei)} salió de la lista (queda en «retired» de qa-phones.json); en la plataforma sigue enrolado`)
    await loadQa()
  } catch (e) { qaLog('Quitar', x.imei, e.message, 'bad') }
  await loadInventory(true)
}
const qaTestFree = computed(() => {
  const free = inv.value.items.filter((x) => x.virtual && x.kind === 'free')
  return free.find((x) => x.imei === qaNewImei.value) || free[0] || null
})
function cardPick(x) {
  if (x.kind === 'free') { invPickNew(x); return }
  if (x.imei !== qaImei.value) invPickOld(x)
}
const cardRole = (x) => (x.imei === qaImei.value ? 'actual' : x.imei === qaNewImei.value ? 'nuevo' : '')
// El estado de bloqueo de una tarjeta: el del actual sale de su consulta (con la cola); el otro, del inventario.
function cardLock(x) {
  if (x.imei === qaImei.value && qa.value.device) return qaNow.value
  if (x.kind === 'locked') return { label: 'bloqueado', cls: 'bad', locked: true }
  return { label: x.kind === 'free' ? 'sin enrolar' : 'desbloqueado', cls: x.kind === 'free' ? 'muted' : 'ok', locked: false }
}
const cardEnroll = (x) => (x.kind === 'free' ? 'no enrolado' : x.kind === 'released' ? 'desenrolado' : x.kind === 'unknown' ? 'sin consultar'
  : x.kind === 'transition' ? 'enrolado · en cola' : x.kind === 'ready' ? 'enrolado · listo para cambiar' : 'enrolado')
// El candado de la tarjeta: cerrado si está bloqueado (o va a quedar bloqueado), abierto si no. Un virtual, uno sin
// enrolar o uno con una orden en cola no se puede tocar.
const cardLocked = (x) => (x.imei === qaImei.value && qaNow.value.pending ? qaNow.value.pending === 'Locked' : cardLock(x).locked)
const cardCanToggle = (x) => !x.virtual && !qaBusy.value && !qaSwapRunning.value && ['active', 'locked', 'ready'].includes(x.kind)
  && !(x.imei === qaImei.value && qaNow.value.pending)
// Todo lo que no entra en la tarjeta va en el tooltip.
function cardTip(x) {
  const t = [`${x.name || x.imei} · ${x.virtual ? 'IMEI virtual: sin teléfono físico, se enrola y se desenrola, nunca se bloquea' : 'teléfono real'}`,
    `${cardLock(x).label} · ${cardEnroll(x)}`]
  if (invCredit(x)) t.push(`equipo del crédito ${invCredit(x)} en qa`)
  if (x.holder) t.push(`lo tiene ${x.holder}: no se desenrola`)
  if (x.imei === qaImei.value && qa.value.device) t.push(qa.value.device.lastCheckIn ? `último contacto ${clock(qa.value.device.lastCheckIn)}` : 'nunca se conectó')
  if (x.kind === 'free') t.push(x.imei === qaNewImei.value ? 'es el IMEI nuevo del cambio' : 'libre: tocalo para usarlo como IMEI nuevo del cambio (el cambio lo enrola)')
  else t.push(x.imei === qaImei.value ? 'es el equipo actual del cambio' : 'tocalo para que sea el equipo actual del cambio')
  return t.join('\n')
}
async function cardAct(x, op) {
  if (x.imei !== qaImei.value) await qaSetFocus(x.imei)
  qaAction(op)
}
async function cardStatus(x) {
  if (x.kind === 'free') { loadInventory(true); return }
  if (x.imei !== qaImei.value) await qaSetFocus(x.imei)
  else await loadQa()
  loadInventory(true)
}

// Enrolar un libre desde la lista de nuevos, para conseguir otro equipo listo: dos toques (el primero arma la
// confirmación). Enrolado, el IMEI ya no sirve como nuevo.
const freeEnrollConfirm = ref('')
const freeEnrolling = ref('')
async function freeEnroll(x) {
  if (freeEnrollConfirm.value !== x.imei) { freeEnrollConfirm.value = x.imei; return }
  freeEnrollConfirm.value = ''
  await enrollOne(x)
}
// Los de la cabecera de «Por enrolar»: enrolar todos los libres (de a uno; cada uno entra a la espera) y
// quitar todos los que quedaron en cola (también los que se esperan). Quitar pide dos toques; lanzar, uno.
const bulkConfirm = ref('')
const bulkRunning = ref('')
// Los que el tacho de la cabecera quita: todos los enrolados en cola, también los que se están esperando (se corta la espera).
const qaStuckList = computed(() => qaNewList.value.filter((x) => x.kind === 'transition'))
function armBulk(kind) {
  if (bulkConfirm.value === kind) { bulkConfirm.value = ''; return true }
  bulkConfirm.value = kind
  setTimeout(() => { if (bulkConfirm.value === kind) bulkConfirm.value = '' }, 5000)
  return false
}
async function enrollAll() {
  const free = [...qaFreeList.value], stuck = [...qaStuckList.value]
  if (!free.length && !stuck.length) return
  bulkRunning.value = 'enroll'
  qaLog('Lanzar todos', '', `${free.length} libres a enrolar y ${stuck.length} en cola a esperar otros 4 minutos`)
  // Todos arrancan el cronómetro y el reload ya; se enrolan de a 4 a la vez.
  const now = Date.now()
  qaWatching.value = { ...qaWatching.value, ...Object.fromEntries(free.map((x) => [x.imei, now])) }
  qaTick.value = now
  qaTickRun()
  for (const x of stuck) qaWatch(x.imei)
  const queue = [...free]
  await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await enrollOne(queue.shift(), { quiet: true }) }))
  freeEnrolling.value = ''
  bulkRunning.value = ''
}
async function retireAll() {
  const list = [...qaStuckList.value]
  if (!list.length || !armBulk('retire')) return
  bulkRunning.value = 'retire'
  let n = 0
  for (const x of list) {
    qaStopWatch(x.imei)
    try {
      await api('POST', '/qa/retire', { imei: x.imei, confirm: x.imei })
      n++
      qaLog('Quitar', x.imei, `${shortName(x.imei)} salió de la lista; en la plataforma sigue enrolado`)
    } catch (e) { qaLog('Quitar', x.imei, e.message, 'bad') }
  }
  qaLog('Quitar todos', '', `${n} de ${list.length} en cola quitados de la lista`, n === list.length ? 'ok' : 'warn')
  bulkRunning.value = ''
  await loadQa()
  await loadInventory(true)
}
async function enrollOne(x, { quiet = false } = {}) {
  if (!quiet) freeEnrolling.value = x.imei
  qa.value.error = ''
  let ok = false
  try {
    const e = await api('POST', '/qa/enroll', { imei: x.imei, confirm: x.imei })
    ok = !!e.ok
    qaLog('Enrolar', x.imei, ok ? `${shortName(x.imei)}: la plataforma lo aceptó (HTTP ${e.status})` : `la plataforma respondió HTTP ${e.status || '—'}${e.code ? ' · ' + e.code : ''}`, ok ? 'ok' : 'bad')
  } catch (err) { qaLog('Enrolar', x.imei, err.message, 'bad') }
  if (qaNewImei.value === x.imei) qaNewImei.value = ''
  if (!quiet) freeEnrolling.value = ''
  if (ok) qaPatchItem(x.imei, 'transition')
  // Se espera aunque haya fallado: la consulta dice lo que es de verdad (p. ej. ya lo enroló otra ventana) y, si sigue
  // libre, la espera termina en la primera consulta.
  if (ok || quiet) qaWatch(x.imei)
  else await loadInventory(true)
}
async function qaEnroll() {
  qaBusy.value = true
  qa.value.error = ''
  try {
    const e = await api('POST', '/qa/enroll', { imei: qaImei.value, confirm: qaImei.value })
    if (!e.ok) qa.value.error = `La plataforma respondió HTTP ${e.status || '—'}${e.code ? ' · ' + e.code : ''}`
  } catch (err) { qa.value.error = err.message }
  qaBusy.value = false
  await loadQa()
  loadInventory(true)
}
const qaSwapConfirm = ref(false)
const qaSwapRunning = ref(false)
const qaSwapResult = ref(null)
const qaSwapBlocked = computed(() => !qa.value.up ? 'el gateway QA no contesta'
  : qa.value.releasePending ? `el último cambio dejó sin desenrolar ${qa.value.releasePending}: desenrolalo primero`
  : qa.value.device?.transitionQueue?.length ? `el actual tiene «${qa.value.device.transitionQueue.join(', ')}» en cola y la plataforma no lo deja desenrolar mientras tanto: hace falta un virtual enrolado que no esté en cola`
  : !qaOthers.value.length ? `hace falta un segundo teléfono de pruebas en ${qa.value.config || 'qa-phones.json'}`
    : !qa.value.release && !qaFocusVirtual.value ? `desenrolar está apagado en ${qa.value.config || 'qa-phones.json'}${qa.value.releaseWhy ? ': ' + qa.value.releaseWhy : ''}`
      : '')
async function qaSwap() {
  if (!qaSwapConfirm.value) { qaSwapConfirm.value = true; return }
  qaSwapConfirm.value = false
  qaSwapRunning.value = true
  qaSwapResult.value = null
  liveFrom.value = state.value.events.reduce((m, e) => Math.max(m, e.seq), 0)
  const poll = setInterval(load, 500)
  try {
    const out = await api('POST', '/qa/swap', { old: qaImei.value, new: qaNewImei.value, confirm: qaImei.value, relockNew: true })
    // un rechazo del servidor (sin lista, sin permiso de liberar, sin confirmar) llega como {error}
    qaSwapResult.value = Array.isArray(out?.steps) ? out : { ok: false, outcome: out?.error || 'no empezó', steps: [] }
    if (qaSwapResult.value.ok) qaNewImei.value = ''
  } catch (e) { qaSwapResult.value = { ok: false, outcome: e.message, steps: [] } }
  clearInterval(poll)
  qaSwapRunning.value = false
  qaFastUntil = Date.now() + 90000
  await load()
  await loadQa()
  loadInventory(true)
}
// Liberar el IMEI que dejó pendiente el último cambio (y sólo ése), con dos toques: como el retry-release del backoffice.
const qaRetryConfirm = ref(false)
const qaRetryError = ref('')
const qaForgetConfirm = ref(false)
async function qaForgetRelease() {
  if (!qaForgetConfirm.value) { qaForgetConfirm.value = true; return }
  qaForgetConfirm.value = false
  qaRetryError.value = ''
  try { await api('POST', '/qa/forget-release', { confirm: qa.value.releasePending }) } catch (e) { qaRetryError.value = e.message }
  await loadQa()
}
async function qaRetryRelease() {
  if (!qaRetryConfirm.value) { qaRetryConfirm.value = true; return }
  qaRetryConfirm.value = false
  qaRetryError.value = ''
  qaBusy.value = true
  try {
    const out = await api('POST', '/qa/retry-release', { confirm: qa.value.releasePending })
    if (!out.ok) qaRetryError.value = `La plataforma no lo desenroló: HTTP ${out.call?.status || '—'}${out.call?.code ? ' · ' + out.call.code : ''}`
  } catch (e) { qaRetryError.value = e.message }
  qaBusy.value = false
  await loadQa()
  loadInventory(true)
}
function qaFlowStatus(node) {
  const st = qaSwapRunning.value ? liveSteps.value : qaSwapResult.value?.steps
  if (!st) return null
  const x = st.find((y) => y.name === node.name && y.kind !== 'compensation')
  return x ? (x.ok ? 'ok' : 'bad') : 'skip'
}

// ---- el flujo y dónde falla ----
// Los pasos del orden seguro, con el nombre con que los cuenta el servidor. Los de la mora sólo existen si el celular
// está bloqueado. Marcar uno = la plataforma (o la red) se cae una vez en ese paso.
const FLOW = [
  { id: 'revalidate', label: 'Revalidar crédito y tenant', name: 'Revalidar el crédito y el tenant' },
  { id: 'status_old', label: 'Consultar el actual', name: 'Consultar el IMEI actual' },
  { id: 'enroll_new', label: 'Enrolar el nuevo', name: 'Enrolar el IMEI nuevo' },
  { id: 'status_new', label: 'Consultar el nuevo', name: 'Consultar el IMEI nuevo' },
  { id: 'lock_new', label: 'Bloquear el nuevo', name: 'Bloquear el IMEI nuevo', mora: true },
  { id: 'unlock_old', label: 'Desbloquear el actual', name: 'Desbloquear el IMEI actual', mora: true },
  { id: 'save', label: 'Guardar en la base', name: 'Guardar el cambio en la base' },
  { id: 'release_old', label: 'Desenrolar el actual', name: 'Desenrolar el IMEI actual' },
]
// Las marcas viven en el servidor: valen también para un cambio que llega de afuera (el backoffice por el gateway).
const failAt = computed(() => new Set(state.value.failAt || []))
async function setFails(next) { await api('POST', '/fail-at', { steps: [...next] }); await load() }
function toggleFail(id) {
  const next = new Set(failAt.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  return setFails(next)
}
function clearFails() { return setFails(new Set()) }
const isMora = computed(() => !!phone.value?.locked)
// Cómo le fue a cada paso en el cambio en curso o en el último: ok · bad · skip (no llegó). Null si no hubo cambio.
const steps = computed(() => (running.value ? liveSteps.value : result.value?.steps) || null)
function flowStatus(node) {
  if (!steps.value) return null
  const s = steps.value.find((x) => x.name === node.name && x.kind !== 'compensation')
  if (!s) return running.value ? 'wait' : 'skip'
  return s.ok ? 'ok' : 'bad'
}
const undoSteps = computed(() => (steps.value || []).filter((s) => s.kind === 'compensation'))

// ---- el cambio ----
const newImei = ref('')
const result = ref(null)
const openStep = ref(null)
// La pausa también vive en el servidor: frena cada llamada a la plataforma, venga de donde venga.
const realPace = computed(() => (state.value.paceMs || 0) > 0)
async function setPace(v) { await api('POST', '/pace', { ms: v ? STEP_DELAY_MS : 0 }); await load() }
const STEP_DELAY_MS = 1500
const KIND = { check: 'consulta', action: 'acción', compensation: 'deshacer', save: 'base', stop: 'corte' }
const liveFrom = ref(0)
// Los pasos del cambio en curso, leídos de las llamadas a medida que pasan.
const liveSteps = computed(() => state.value.events
  .filter((e) => e.source === 'swap' && e.seq > liveFrom.value)
  .map((e, i) => ({ n: i + 1, name: e.op, ok: e.ok !== false, kind: e.kind, note: e.detail })))
const replacement = computed(() => (liveNew.value && state.value.devices.find((d) => d.imei === liveNew.value)) || null)
// ---- el IMEI nuevo: se revisa solo, al pegarlo o al teclear el último dígito ----
// Primero lo que se sabe sin preguntar (15 dígitos, Luhn); si pasa, se consulta la plataforma, que sólo puede decir si
// YA está enrolado. Si se PUEDE enrolar no lo dice nadie hasta enrolarlo, después del código.
const imeiCheck = ref(null) // {state: 'checking'|'ok'|'bad', text}
let checkSeq = 0
function luhnOK(v) {
  if (!/^\d{15}$/.test(v)) return false
  let sum = 0
  for (let i = 0; i < 15; i++) { let d = Number(v[14 - i]); if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9 } sum += d }
  return sum % 10 === 0
}
async function onNewImei(v) {
  const imei = String(v ?? '').replace(/\D/g, '').slice(0, 15)
  newImei.value = imei
  const seq = ++checkSeq
  if (imei.length < 15) { imeiCheck.value = imei ? { state: 'idle', text: `faltan ${15 - imei.length} dígitos` } : null; return }
  if (!luhnOK(imei)) { imeiCheck.value = { state: 'bad', text: 'el último dígito no cuadra (Luhn): revisá que esté bien copiado' }; return }
  if (phone.value && imei === phone.value.imei) { imeiCheck.value = { state: 'bad', text: 'es el mismo IMEI que tiene hoy el crédito' }; return }
  // Dos pasos, como el backend: primero la base (¿es el equipo de otro crédito?) y, si no, la plataforma.
  imeiCheck.value = { state: 'checking', text: 'buscando el IMEI en los créditos de Creditop…' }
  try {
    const c = await api('POST', '/imei-credits', { imei })
    if (seq !== checkSeq) return
    if (c.taken) { imeiCheck.value = { state: 'bad', text: 'ya está asociado a otro crédito vigente' }; return }
  } catch (e) { if (seq === checkSeq) imeiCheck.value = { state: 'bad', text: e.message }; return }
  imeiCheck.value = { state: 'checking', text: 'consultando la plataforma…' }
  setTimeout(load, 150) // para que la consola alcance a mostrar la consulta en curso
  try {
    const r = await api('POST', '/imei-check', { tenant: phone.value?.tenant, old: phone.value?.imei, imei })
    if (seq !== checkSeq) return
    imeiCheck.value = { state: r.ok ? 'ok' : 'bad', text: r.name ? `${r.reason} (${r.name})` : r.reason }
  } catch (e) { if (seq === checkSeq) imeiCheck.value = { state: 'bad', text: e.message } }
}
function generateNew() { caseNote.value = ''; activeCase.value = ''; onNewImei(randomImei()) }
// Los casos de la regla de tenant y del IMEI ocupado: el servidor arma el IMEI y la interfaz lo revisa como uno pegado.
const caseNote = ref('')
// El caso que está puesto en el campo: su botón queda prendido hasta que el IMEI cambie. Tocarlo de nuevo lo apaga.
const activeCase = ref('')
watch(newImei, (v) => { if (!v) { activeCase.value = ''; caseNote.value = '' } })
async function makeCase(kind) {
  if (activeCase.value === kind) { activeCase.value = ''; caseNote.value = ''; onNewImei(''); return }
  activeCase.value = kind
  try {
    const r = await api('POST', '/case', { kind, tenant: phone.value?.tenant })
    caseNote.value = r.note
    await load()
    onNewImei(r.imei)
  } catch (e) { caseNote.value = e.message }
}

// ---- el código del cliente (simulado: le llega al celular de la izquierda) ----
const otpCode = ref('')
const otpError = ref('')
const otpBusy = ref(false)
const otp = computed(() => state.value.otp)
const otpWaiting = computed(() => otp.value?.status === 'pending')
// Los mensajes del código que le llegaron al titular, el último pedido primero.
const otpMessages = computed(() => (state.value.messages || []).filter((m) => m.path === '/candado/otp').slice(-2).reverse())
const now = ref(Date.now())
const tick = setInterval(() => { now.value = Date.now() }, 1000)
onBeforeUnmount(() => clearInterval(tick))
const otpLeft = computed(() => {
  if (!otp.value) return ''
  const ms = new Date(otp.value.expiresAt).getTime() - now.value
  if (ms <= 0) return 'vencido'
  const m = Math.floor(ms / 60000); const sec = Math.floor((ms % 60000) / 1000)
  return `${m}:${String(sec).padStart(2, '0')}`
})
async function requestSwap() {
  if (!phone.value || imeiCheck.value?.state !== 'ok') return
  otpBusy.value = true
  otpError.value = ''
  otpCode.value = ''
  result.value = null
  try { await api('POST', '/otp', { tenant: phone.value.tenant, old: phone.value.imei, new: newImei.value }) } catch (e) { otpError.value = e.message }
  otpBusy.value = false
  await load()
}
async function confirmOtp() {
  otpBusy.value = true
  otpError.value = ''
  try {
    await api('POST', '/otp/confirm', { code: otpCode.value.trim() })
    otpBusy.value = false
    otpCode.value = ''
    await load()
    await runSwap()
  } catch (e) { otpError.value = e.message; otpBusy.value = false; await load() }
}
async function cancelOtp() {
  otpError.value = ''
  otpCode.value = ''
  await api('DELETE', '/otp')
  await load()
}

async function runSwap() {
  if (!phone.value) return
  running.value = true
  openStep.value = null
  result.value = null
  liveFrom.value = state.value.events.reduce((m, e) => Math.max(m, e.seq), 0)
  liveNew.value = newImei.value.trim()
  const poll = setInterval(load, 500)
  try {
    result.value = await api('POST', '/swap', { tenant: phone.value.tenant, old: phone.value.imei, new: liveNew.value, order: 'safe',
      unlockFirst: true, relockNew: true, stepDelayMs: 0, fromOtp: true, failAt: ['save', 'revalidate'].filter((x) => failAt.value.has(x)) })
    if (result.value.ok) { newImei.value = ''; imeiCheck.value = null }
  } catch (e) { result.value = { ok: false, outcome: e.message, steps: [] } }
  clearInterval(poll)
  running.value = false
  liveNew.value = ''
  await load()
}

// ---- el registro del cambio, para auditoría (lo que pide CORE-654) ----
const SWAP_STATUS = { completed: 'completado', release_pending: 'falta desenrolar el anterior', failed: 'no se hizo', inconsistent: 'inconsistente' }
const fullTime = (t) => (t ? new Date(t).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'medium', hour12: false }) : '—')
function auditFields(r) {
  return [
    ['Crédito', r.credit],
    ['IMEI anterior', r.oldImei],
    ['IMEI nuevo', r.newImei],
    ['Producto anterior', r.oldProduct],
    ['Producto nuevo', r.newProduct],
    ['Tenant', r.tenant],
    ['Tenant en las llamadas', !r.tenantCalls ? 'ninguna llamada a la plataforma' : (r.tenantsUsed || []).length === 1 && r.tenantsUsed[0] === r.tenant ? `✓ sólo ${r.tenant}, en las ${r.tenantCalls} llamadas` : `⚠ ${(r.tenantsUsed || []).join(', ')} (${r.tenantCalls} llamadas)`],
    ['Pedido', fullTime(r.requestedAt)],
    ['Código validado', fullTime(r.otpValidatedAt)],
    ['Canales del código', (r.otpChannels || []).map((c) => (c === 'whatsapp' ? 'WhatsApp' : 'SMS')).join(' y ')],
    ['Mensaje enviado', r.otpMessage],
    ['Resultado del código', r.otpResult],
    ['Quién lo pidió y confirmó', r.actor],
    ['Desenrolar el anterior', r.releaseResult],
    ['Enrolar el nuevo', r.enrollResult],
    ['Cambio efectivo', r.effectiveAt ? fullTime(r.effectiveAt) : 'no se hizo'],
    ['Estado', SWAP_STATUS[r.status] || r.status],
  ]
}
const swapHistory = computed(() => (state.value.swaps || []).slice().reverse())

// ---- las hipótesis ----
const KNOBS = {
  releaseLocked: {
    title: 'Desenrolar un equipo bloqueado',
    options: {
      reject_request: 'Rechaza el pedido entero: HTTP 422, DEVICE_STATE_NOT_PERMIT_ACTION (lo que documenta la colección del gateway)',
      reject: 'Lo rechaza equipo por equipo: HTTP 200 con success false, DEVICE_NOT_ALLOWED_DEREGISTER',
      release_unlocked: 'Lo desenrola y el equipo queda desbloqueado',
      release_still_locked: 'Lo desenrola pero queda bloqueado, y ya nadie lo puede desbloquear',
    },
  },
  transitions: {
    title: 'Cuándo aplica el teléfono un bloqueo o desbloqueo',
    options: {
      instant: 'Al instante (no es como funciona: sólo para ver el flujo sin esperas)',
      delay: 'A los 10 segundos; mientras tanto la plataforma rechaza otra acción (ASSIGNED_ACTION_INVALID)',
      checkin: 'Cuando el teléfono se conecta (el botón del celular); mientras tanto, igual. La premisa, por defecto',
    },
  },
  reenroll: {
    title: 'Volver a enrolar un IMEI desenrolado',
    options: { allow: 'Se puede', reject: 'No se puede (DEVICE_UID_EXIST)' },
  },
}
async function setKnob(k, v) { await api('POST', '/knobs', { [k]: v }); await load() }
const knobsOpen = ref(readPref('candado.knobs-open', '1') === '1')
function onKnobsToggle(e) { knobsOpen.value = e.target.open; savePref('candado.knobs-open', e.target.open ? '1' : '0') }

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
const layoutVars = computed(() => ({ '--sidebar-w': `${shown.value.sidebar}px`, '--auxiliarybar-w': `${shown.value.aux}px`, '--panel-h': `${panelOpen.value ? panelH.value : 0}px` }))
const auxResize = {
  label: 'Ancho del flujo', sign: -1, defaultValue: 340,
  min: () => cssSize('--sidebar-min', 220), max: () => viewportW.value - shown.value.sidebar - cssSize('--editor-min', 420),
  get: () => shown.value.aux,
  set: (v) => { if (!v) auxOpen.value = false; else { auxOpen.value = true; auxW.value = v } },
  reopen: () => auxW.value,
  commit: (v) => { saveSize('candado.aux-open', v ? 1 : 0); if (v) saveSize('candado.aux-w', auxW.value) },
}
const sidebarResize = {
  label: 'Ancho del celular', sign: 1, defaultValue: 300,
  min: () => cssSize('--sidebar-min', 220), max: () => viewportW.value - cssSize('--editor-min', 420),
  get: () => shown.value.sidebar,
  set: (v) => { if (!v) sidebarOpen.value = false; else { sidebarOpen.value = true; sidebarW.value = v } },
  reopen: () => sidebarW.value,
  commit: (v) => { saveSize('candado.sidebar-open', v ? 1 : 0); if (v) saveSize('candado.sidebar-w', sidebarW.value) },
}
// La consola de abajo: las llamadas a la plataforma (LB One, la API de Trustonic).
const panelOpen = ref(readSize('candado.panel-open', 1) !== 0)
const panelH = ref(readSize('candado.panel-h', 220))
const panelResize = {
  label: 'Alto de la consola', axis: 'y', sign: -1, defaultValue: 220,
  min: () => cssSize('--panel-min', 124), max: () => window.innerHeight - 260,
  get: () => (panelOpen.value ? panelH.value : 0),
  set: (v) => { if (!v) panelOpen.value = false; else { panelOpen.value = true; panelH.value = v } },
  reopen: () => panelH.value,
  commit: (v) => { saveSize('candado.panel-open', v ? 1 : 0); if (v) saveSize('candado.panel-h', panelH.value) },
}
// El alto de «Por enrolar» (abajo del sidebar en qa): se arrastra desde su borde de arriba, como la consola.
const qaNewH = ref(readSize('candado.qa-new-h', 320))
const qaNewResize = {
  label: 'Alto de «Por enrolar»', axis: 'y', sign: -1, defaultValue: 320, collapsible: false,
  min: () => 120, max: () => window.innerHeight - 220,
  get: () => qaNewH.value,
  set: (v) => { qaNewH.value = v },
  commit: (v) => saveSize('candado.qa-new-h', v),
}
const togglePanel = () => { panelOpen.value = !panelOpen.value; saveSize('candado.panel-open', panelOpen.value ? 1 : 0) }
// Qué es cada servicio de LB One y qué pedido del gateway lo dispara (merchant-gateways, lbonetest_client.go).
const WIRE_OP = {
  token: { label: 'Pedir el token', from: 'ninguno: el gateway lo pide solo, con la llave de la tenant' },
  upload: { label: 'Enrolar el equipo', from: 'POST /devices/enroll' },
  query: { label: 'Consultar el equipo', from: 'GET /devices/status' },
  lock: { label: 'Bloquear', from: 'POST /devices/lock' },
  unlock: { label: 'Desbloquear', from: 'POST /devices/unlock' },
  release: { label: 'Desenrolar (Trustonic: release)', from: 'PUT /devices/release' },
  pinunlock: { label: 'Desbloquear con PIN', from: 'POST /devices/pin-unlock' },
  notify: { label: 'Mandar un aviso al equipo', from: 'POST /devices/notify' },
  'query/batchAction': { label: 'Ver un lote de bloqueos', from: 'GET /batch/{id}' },
}
const wireRows = computed(() => (state.value.wire || []).slice().reverse().map((c) => {
  const short = { 'device/upload': 'upload', 'query/devices': 'query', 'device/lock': 'lock', 'device/unlock': 'unlock', 'device/release': 'release', 'device/pinunlock': 'pinunlock', 'device/notify': 'notify', 'authorization/token': 'token' }[c.op] || c.op
  const info = WIRE_OP[short] || { label: c.op, from: '' }
  const tone = !c.status ? 'warn' : c.status < 400 && (!c.code || c.code === 'REQUEST_SUCCESS') ? 'ok' : 'bad'
  return { ...c, label: info.label, from: info.from, tone, ok: tone !== 'bad',
    toneLabel: tone === 'warn' ? 'esperando la respuesta' : tone === 'ok' ? 'respondió bien' : 'respondió con error' }
}))
// Mientras una llamada espera respuesta, la consola se refresca cada medio segundo para verla cambiar de color.
const wirePending = computed(() => (state.value.wire || []).some((c) => !c.status))
let fastTimer = null
watch(wirePending, (v) => {
  clearInterval(fastTimer)
  fastTimer = v ? setInterval(() => { if (!running.value) load() }, 500) : null
})
onBeforeUnmount(() => clearInterval(fastTimer))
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
  if (env.value === 'qa') { loadQa(); loadInventory() }
  // Lo que cambia desde la consola (`bin/candado`) o desde el gateway aparece solo. En qa, el teléfono real se consulta
  // cada 15 s, y cada 3 s durante el minuto y medio después de una orden.
  let tick = 0
  timer = setInterval(() => {
    if (document.hidden || running.value) return
    tick++
    load()
    if (env.value === 'qa' && !qaBusy.value && (Date.now() < qaFastUntil || tick % 5 === 0)) loadQa()
  }, 3000)
})
onBeforeUnmount(() => { clearInterval(timer); window.removeEventListener('resize', onResize); themeBinding?.destroy?.() })
</script>

<template>
  <div class="workbench" :style="layoutVars">
    <aside v-show="shown.sidebar" class="sidebar" :class="{ 'en-bloques': env === 'qa' }" aria-label="El celular">
      <div class="rsz rsz-edge-right" v-resize="sidebarResize"></div>
      <div class="side-top" :class="{ 'wb-bloque': env === 'qa' }">
      <div class="region-head">
        <span>{{ env === 'qa' ? 'Teléfonos · qa' : 'Celular' }}</span>
        <div v-if="env === 'qa' && qa.up" class="region-actions">
          <button type="button" class="region-action" :disabled="qaBusy || !qa.device" title="Empezar de cero: deja el teléfono desbloqueado (si está bloqueado, pide confirmar) y el paso a paso arranca de nuevo. La plataforma es la real: no se recrea, y lo de antes queda en el registro." aria-label="Empezar de cero con el teléfono de pruebas" @click="qaReset"><span class="ui-icon" data-icon="restart" aria-hidden="true"></span></button>
        </div>
        <div v-if="env === 'local' && state.phoneStart" class="region-actions">
          <button type="button" class="region-action" :disabled="running" :title="`Empezar de cero: el celular ${state.phoneStart.imei} vuelve enrolado y desbloqueado, como recién vendido, sin pasos. Las hipótesis y las fallas marcadas se quedan.`" aria-label="Empezar de cero con el mismo celular" @click="resetPhone"><span class="ui-icon" data-icon="restart" aria-hidden="true"></span></button>
        </div>
      </div>
      <div v-if="env === 'qa'" class="region-body qa-split">
        <section class="view qa-enrolled" :class="{ open: qaTopOpen }">
        <div class="region-head">
          <button type="button" class="view-tog" :aria-expanded="qaTopOpen" @click="toggleQaTop"><span class="chev" aria-hidden="true">{{ qaTopOpen ? '▾' : '▸' }}</span><span>Enrolados en Trustonic</span></button>
          <div class="region-actions">
            <span class="small muted" title="Los que están en la lista de la plataforma y sirven como equipo actual de un cambio: el teléfono real y los virtuales listos">{{ qaCards.length }}</span>
          </div>
        </div>
        <div v-show="qaTopOpen" class="qa-devices">
        <div v-if="!qa.up" class="phone-new">
          <p class="hint">El gateway QA no contesta en <span class="mono">{{ qa.gateway || ':5276' }}</span>. Levantalo con <span class="mono">make candado-qa</span>: necesita la llave de la tenant en el Llavero (<span class="mono">candado/qa-key-from-aws.sh</span>).</p>
        </div>
        <template v-else>
          <p v-if="!qaCards.length" class="hint inv-pad">{{ inv.loading ? 'Consultando la plataforma real…' : 'Sin teléfonos en la lista.' }}</p>
          <div v-for="x in qaCards" :key="x.imei" class="phone-card dev-card" :aria-current="x.imei === qaImei" role="button" tabindex="0"
            :title="cardTip(x)" @click="cardPick(x)" @keydown.enter.self="cardPick(x)">
            <div class="phone-top">
              <span class="ui-icon dev-icon phone-icon" :class="x.virtual ? (INV_KIND[x.kind]?.cls || 'muted') : cardLock(x).cls" :data-icon="x.virtual ? 'phone' : cardLocked(x) ? 'lock' : 'unlock'" aria-hidden="true"></span>
              <div class="dev-main">
                <div class="dev-name">{{ x.virtual ? invShortFull(x).replace(/^Samsung (Galaxy )?/, '') : x.name || 'Teléfono real' }}</div>
                <div class="mono small muted">{{ x.imei }}</div>
              </div>
              <div class="dev-actions" @click.stop>
                <button type="button" class="region-action" :disabled="!cardCanToggle(x)" :aria-pressed="cardLocked(x)"
                  :title="x.virtual ? 'Un virtual no tiene teléfono: no se bloquea ni se desbloquea' : !cardCanToggle(x) ? 'Ahora no se puede: tiene una orden en cola o el equipo está ocupado' : cardLocked(x) ? 'Está bloqueado: tocá para desbloquearlo (pide confirmar)' : 'Está desbloqueado: tocá para bloquearlo (pide confirmar; le llega al teléfono de verdad)'"
                  :aria-label="cardLocked(x) ? 'Desbloquear' : 'Bloquear'" @click="cardAct(x, cardLocked(x) ? 'unlock' : 'lock')"><span class="ui-icon" :data-icon="cardLocked(x) ? 'lock' : 'unlock'" aria-hidden="true"></span></button>
                <button v-if="!x.virtual || x.kind !== 'ready'" type="button" class="region-action" :disabled="qaBusy || inv.loading" title="Volver a consultar la plataforma real: si pasó de estado (enrolado, en cola, bloqueado o desenrolado)" aria-label="Volver a consultar el estado" @click="cardStatus(x)"><span class="ui-icon" :class="{ spin: inv.loading }" data-icon="refresh" aria-hidden="true"></span></button>
              </div>
            </div>
            <div class="dev-chips">
              <span class="dev-tag">{{ x.virtual ? 'virtual' : 'real' }}</span>
              <span class="inv-kind" :class="INV_KIND[x.kind]?.cls">{{ { ready: 'listo', active: 'enrolado', locked: 'bloqueado', transition: 'en cola', free: 'libre', released: 'desenrolado' }[x.kind] || 'sin consultar' }}</span>
              <span v-if="cardRole(x)" class="dev-tag">· {{ cardRole(x) }}</span>
              <span v-if="invCredit(x)" class="small muted">· crédito {{ invCredit(x) }}</span>
            </div>
            <template v-if="x.imei === qaImei && qaConfirm">
              <div v-if="qaConfirm === 'reset'" class="phone-actions">
                <button type="button" class="btn btn-destructive btn-xs" :disabled="qaBusy" @click="qaReset">Sí, desbloquearlo y empezar de cero</button>
                <button type="button" class="btn btn-ghost btn-xs" @click="qaConfirm = ''">Cancelar</button>
              </div>
              <div v-else class="phone-actions">
                <button type="button" class="btn btn-destructive btn-xs" :disabled="qaBusy" @click="qaAction(qaConfirm)">{{ qaConfirm === 'lock' ? 'Sí, bloquearlo' : 'Sí, desbloquearlo' }}</button>
                <button type="button" class="btn btn-ghost btn-xs" @click="qaConfirm = ''">Cancelar</button>
              </div>
              <div class="small">Le llega al teléfono de verdad: avisale antes a quien lo tiene.</div>
            </template>
          </div>
          <div v-if="qa.error" class="field-error side-error">{{ qa.error }}</div>
        </template>
        </div>
        </section>
      </div>
      <div v-else class="region-body">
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
            <button type="button" class="btn btn-secondary btn-xs" :disabled="running || phoneBusy || phone.locked || !!phone.transition || phone.enrollment === 'released'" @click="phoneAction('lock')">Bloquear</button>
            <button type="button" class="btn btn-secondary btn-xs" :disabled="running || phoneBusy || !phone.locked || !!phone.transition || phone.enrollment === 'released'" @click="phoneAction('unlock')">Desbloquear</button>
          </div>
          <div v-for="m in otpMessages" :key="m.seq" class="sms">
            <span class="small muted">{{ m.kind === 'whatsapp' ? 'WhatsApp' : 'SMS' }} · {{ clock(m.at) }}</span>
            <div class="small">{{ m.text }}</div>
          </div>
          <div v-if="running && replacement" class="replacement">
            <span class="small muted">Equipo de reemplazo</span>
            <div class="phone-top">
              <span class="ui-icon dev-icon" :class="deviceState(replacement).cls" :data-icon="replacement.locked ? 'lock' : 'unlock'" aria-hidden="true"></span>
              <div class="dev-main"><div class="mono small">{{ replacement.imei }}</div><div class="small">{{ deviceState(replacement).label }}</div></div>
            </div>
          </div>
          <div v-for="d in pendingImeis" :key="d.imei" class="pending-row">
            <span v-if="d.transition" class="small">…{{ d.imei.slice(-4) }}: {{ d.transition === 'lock' ? 'bloqueo' : 'desbloqueo' }} aceptado, el teléfono todavía no lo aplicó</span>
            <span v-else class="small">…{{ d.imei.slice(-4) }}: enrolado, el teléfono todavía no se configuró (la plataforma no deja desenrolarlo así)</span>
            <button type="button" class="btn btn-ghost btn-xs" @click="checkinImei(d.imei)">El teléfono se conectó</button>
          </div>
          <div v-if="swapHistory.length" class="swap-history">
            <span class="small"><strong>Cambios de equipo</strong></span>
            <details v-for="r in swapHistory" :key="r.seq" class="swap-rec">
              <summary class="small"><span class="dot" :class="r.status === 'completed' ? 'ok' : r.status === 'failed' ? 'bad' : 'warn'" aria-hidden="true"></span>{{ clock(r.requestedAt) }} · …{{ r.oldImei.slice(-4) }} → …{{ r.newImei.slice(-4) }} · {{ SWAP_STATUS[r.status] || r.status }}</summary>
              <dl class="facts small">
                <template v-for="[k, v] in auditFields(r)" :key="k"><dt>{{ k }}</dt><dd :class="{ mono: /IMEI|Tenant/.test(k) }">{{ v }}</dd></template>
              </dl>
            </details>
          </div>
          <div v-if="lineage.length > 1" class="small muted">IMEI anteriores: <span class="mono">{{ lineage.slice(0, -1).join(', ') }}</span></div>
          <div v-if="orphans.length" class="orphans">
            <span class="small"><strong>Equipos sueltos en la plataforma</strong>: enrolados sin ser el celular de ningún crédito</span>
            <div v-for="d in orphans" :key="d.imei" class="phone-top">
              <span class="ui-icon dev-icon bad" :data-icon="d.locked ? 'lock' : 'unlock'" aria-hidden="true"></span>
              <div class="dev-main"><div class="mono small">{{ d.imei }}</div><div class="small">{{ deviceState(d).label }}</div></div>
            </div>
          </div>
        </div>
        <div v-else class="phone-new">
          <p class="hint">Poné el celular del crédito: queda enrolado y desbloqueado, como recién vendido. Para probar la mora, después «Bloquear».</p>
          <div class="add-row">
            <input v-model="newPhoneImei" class="input input-sm mono" maxlength="15" placeholder="IMEI de 15 dígitos" />
            <button type="button" class="btn btn-ghost btn-sm" @click="newPhoneImei = randomImei()">Generar</button>
            <button type="button" class="btn btn-secondary btn-sm" :disabled="newPhoneImei.length !== 15" @click="setPhone">Poner</button>
          </div>
        </div>
        <div v-if="phoneError" class="field-error side-error">{{ phoneError }}</div>
        <template v-if="phone">
          <div class="section-title">Probar con un IMEI nuevo</div>
          <div class="case-box">
            <p class="hint">Arma el IMEI y lo pone en «IMEI nuevo», en el centro.</p>
            <div class="case-row">
              <button type="button" class="btn btn-xs" :class="activeCase === 'other_credit' ? '' : 'btn-outline'" :aria-pressed="activeCase === 'other_credit'" :disabled="running || otpWaiting" title="El equipo de otro crédito vigente: el backend lo corta antes del código, sin llamar a la plataforma" @click="makeCase('other_credit')">De otro crédito</button>
              <button type="button" class="btn btn-xs" :class="activeCase === 'other_tenant' ? '' : 'btn-outline'" :aria-pressed="activeCase === 'other_tenant'" :disabled="running || otpWaiting" title="Enrolado en otra tenant: la consulta con la tenant del crédito no lo ve; lo frena la plataforma al enrolar (hipótesis del simulador)" @click="makeCase('other_tenant')">De otra tenant</button>
            </div>
            <div v-if="caseNote" class="small muted">{{ caseNote }}</div>
          </div>
        </template>
        <div class="section-title">Paso a paso</div>
        <ol class="timeline">
          <li v-for="t in timeline" :key="t.seq" :class="t.ok ? 'ok' : 'bad'">
            <span class="tl-dot" aria-hidden="true"></span>
            <div class="tl-body">
              <div class="tl-head"><strong>{{ t.label }}</strong><span class="mono small muted">…{{ t.imei.slice(-4) }}</span></div>
              <div class="small">{{ t.ok ? t.after : `falló: ${t.code}${t.detail === 'falla inyectada' ? ' (caída)' : ''}` }}</div>
              <div v-if="t.detail && (t.detail.startsWith('hipótesis') || t.detail === 'falla inyectada')" class="small muted">{{ t.detail }}</div>
              <div class="small muted">{{ clock(t.at) }}</div>
            </div>
          </li>
        </ol>
        <div v-if="!timeline.length" class="empty-note">Todavía no pasó nada con este celular.</div>
      </div>
      </div>
      <section v-if="env === 'qa' && qa.up" class="view qa-new wb-bloque" :class="{ open: qaNewOpen, fill: !qaTopOpen }" :style="qaNewOpen && qaTopOpen ? { flexBasis: qaNewH + 'px' } : null">
        <div v-if="qaNewOpen && qaTopOpen" class="rsz rsz-edge-top" v-resize="qaNewResize"></div>
        <div class="region-head">
          <button type="button" class="view-tog" :aria-expanded="qaNewOpen" @click="toggleQaNew"><span class="chev" aria-hidden="true">{{ qaNewOpen ? '▾' : '▸' }}</span><span>Por enrolar</span></button>
          <div class="region-actions">
            <span v-if="Object.keys(qaWatching).length" class="small new-timer" :title="`${Object.keys(qaWatching).length} esperando a ver si llegan a listo`">⏱ {{ Object.keys(qaWatching).length }}</span>
            <span class="small muted" title="Libres: la plataforma no los tiene. El cambio enrola el que elijas; enrolado, ya no sirve como nuevo.">{{ qaFreeList.length }}</span>
            <button type="button" class="region-action" :disabled="qaGenerating || qaSwapRunning" title="Generar 10 IMEI virtuales nuevos (TAC de un modelo Samsung, serie al azar y dígito de Luhn). Quedan libres en la lista; para que sirvan como actual, se enrolan con el escudo" aria-label="Generar 10 IMEI virtuales" @click="qaGenerate"><span class="ui-icon" :class="{ spin: qaGenerating }" :data-icon="qaGenerating ? 'refresh' : 'plus'" aria-hidden="true"></span></button>
            <button type="button" class="region-action" :disabled="(!qaFreeList.length && !qaStuckList.length) || !!bulkRunning || !!freeEnrolling || qaBusy || qaSwapRunning"
              :title="`Lanzar todos: enrola los ${qaFreeList.length} libres y vuelve a esperar a los ${qaStuckList.length} en cola; cada uno se consulta 4 minutos con cronómetro y el que llegue a listo sube a «Enrolados en Trustonic». Enrolados, ya no sirven como nuevos`"
              aria-label="Lanzar todos" @click="enrollAll"><span class="ui-icon" :class="{ spin: bulkRunning === 'enroll' }" :data-icon="bulkRunning === 'enroll' ? 'refresh' : 'play'" aria-hidden="true"></span></button>
            <button type="button" class="region-action" :class="{ 'is-confirm': bulkConfirm === 'retire' }" :disabled="!qaStuckList.length || !!bulkRunning"
              :title="bulkConfirm === 'retire' ? `Tocá otra vez para quitar los ${qaStuckList.length} en cola` : `Quitar todos los que quedaron en cola (${qaStuckList.length}): salen de la lista y en la plataforma siguen enrolados. También los que se están esperando (se corta la espera); los libres no se tocan (pide confirmar)`"
              aria-label="Quitar todos los que quedaron en cola" @click="retireAll"><span class="ui-icon" :class="{ spin: bulkRunning === 'retire' }" :data-icon="bulkRunning === 'retire' ? 'refresh' : 'trash'" aria-hidden="true"></span></button>
          </div>
        </div>
        <div v-show="qaNewOpen" class="region-body">
          <p v-if="!qaNewList.length" class="hint inv-pad">{{ inv.loading ? 'Consultando…' : 'No quedan libres: generá más con el +.' }}</p>
          <div v-for="x in qaNewList" :key="x.imei" class="phone-card dev-card new-card" :class="{ stuck: x.kind === 'transition' && !qaWatching[x.imei], waiting: !!qaWatching[x.imei] }" :role="x.kind === 'free' ? 'button' : null" :tabindex="x.kind === 'free' ? 0 : null"
            :title="x.kind === 'free' ? `${x.name} · libre: la plataforma no lo tiene.\n${x.imei === qaNewImei ? 'Es el IMEI nuevo del cambio.' : 'Tocalo para usarlo como IMEI nuevo (el cambio lo enrola).'}` : `${x.name} · enrolado, pero con «${(x.queue || []).join(', ')}» en cola: no se puede desenrolar ni usar como nuevo.`"
            @click="x.kind === 'free' && !qaWatching[x.imei] && !qaSwapRunning && invPickNew(x)" @keydown.enter.self="x.kind === 'free' && !qaSwapRunning && invPickNew(x)">
            <div class="phone-top">
              <span class="ui-icon dev-icon phone-icon" :class="x.kind === 'transition' ? 'warn' : ''" data-icon="phone" aria-hidden="true"></span>
              <div class="dev-main">
                <div class="dev-name">{{ invShortFull(x).replace(/^Samsung (Galaxy )?/, '').replace(/^Generado (Samsung )?(Galaxy )?/, 'Gen. ') }}</div>
                <div class="mono small muted">{{ x.imei }}</div>
              </div>
              <div class="dev-actions" @click.stop>
                <span v-if="qaWatching[x.imei]" class="region-action" title="Esperando a que llegue a «Ready For Use» (hasta 4 minutos): lo que pasa sale en la consola"><span class="ui-icon spin" data-icon="refresh" aria-hidden="true"></span></span>
                <button v-else-if="x.kind === 'free'" type="button" class="region-action" :class="{ 'is-confirm': freeEnrollConfirm === x.imei }" :disabled="qaBusy || qaSwapRunning || !!freeEnrolling"
                  :title="freeEnrollConfirm === x.imei ? 'Tocá otra vez para enrolarlo en la plataforma real' : 'Enrolar: lo registra en la plataforma real para que quede listo y sirva como equipo actual. Enrolado, ya no sirve como nuevo (pide confirmar)'"
                  aria-label="Enrolar" @click="freeEnroll(x)"><span class="ui-icon" :class="{ spin: freeEnrolling === x.imei }" :data-icon="freeEnrolling === x.imei ? 'refresh' : 'shield'" aria-hidden="true"></span></button>
                <button v-else type="button" class="region-action" :class="{ 'is-confirm': retireConfirm === x.imei }"
                  :title="retireConfirm === x.imei ? 'Tocá otra vez para quitarlo de la lista' : 'Quitar de la lista: quedó en cola y no sirve para las pruebas (en la plataforma sigue enrolado; pide confirmar)'"
                  aria-label="Quitar de la lista" @click="qaRetire(x)"><span class="ui-icon" data-icon="trash" aria-hidden="true"></span></button>
              </div>
            </div>
            <div class="dev-chips">
              <span class="dev-tag">virtual</span>
              <span class="inv-kind" :class="x.kind === 'transition' && !qaWatching[x.imei] ? 'warn' : ''">{{ qaWatching[x.imei] ? 'esperando' : x.kind === 'transition' ? 'en cola' : 'libre' }}</span>
              <span v-if="qaWatching[x.imei]" class="mono small new-timer" title="Desde que se enroló; a los 4:00 deja de esperar">⏱ {{ qaElapsed(x.imei) }}</span>
              <span v-if="x.imei === qaNewImei" class="dev-tag">· nuevo</span>
              <span v-if="freeEnrollConfirm === x.imei" class="small warn-text">· tocá el escudo otra vez para enrolarlo</span>
              <span v-if="retireConfirm === x.imei" class="small warn-text">· tocá el tacho otra vez para quitarlo</span>
            </div>
          </div>
        </div>
      </section>
    </aside>

    <main class="editor">
      <div v-if="env === 'qa'" class="tabs" role="tablist" aria-label="Qué hacer con el teléfono de pruebas">
        <button type="button" class="tab" role="tab" :aria-selected="qaTab === 'lock'" @click="setQaTab('lock')"><span class="tab-label">Bloquear y desbloquear</span></button>
        <button type="button" class="tab" role="tab" :aria-selected="qaTab === 'swap'" @click="setQaTab('swap')"><span class="tab-label">Cambiar el IMEI</span></button>
      </div>
      <div v-else class="region-head"><span>Cambiar el IMEI</span></div>
      <div v-if="env === 'qa' && qaTab === 'swap'" class="region-body">
        <div class="page">
          <p class="intro">El cambio por garantía contra la <strong>plataforma real</strong>, en el mismo orden seguro de local: enrola el teléfono nuevo, lo bloquea si el actual está en mora, desbloquea el actual y lo <strong>desenrola</strong>. Sin crédito ni código del cliente: es la plataforma sola.</p>
          <dl class="facts">
            <dt>IMEI actual</dt><dd class="mono">{{ qaImei || '—' }}<span v-if="qaPhoneName(qaImei)" class="muted"> · {{ qaPhoneName(qaImei) }}</span></dd>
            <dt>Estado</dt><dd>{{ qaNow.label }}</dd>
          </dl>
          <div class="field">
            <label>IMEI nuevo</label>
            <select v-model="qaNewImei" class="input input-sm mono" :disabled="qaSwapRunning || !qaOthers.length">
              <option value="">{{ qaOthers.length ? 'el teléfono de reemplazo' : 'no hay otro teléfono en la lista' }}</option>
              <option v-for="p in qaOthers" :key="p.imei" :value="p.imei">{{ p.imei }}{{ p.name ? ` · ${p.name}` : '' }}{{ p.holder ? ` (lo tiene ${p.holder})` : '' }}</option>
            </select>
          </div>
          <div class="swap-opts">
            <button type="button" class="btn btn-sm" :class="qaSwapConfirm ? 'btn-destructive' : ''" :disabled="qaSwapRunning || qaBusy || !!qaSwapBlocked || !qaNewImei" @click="qaSwap">{{ qaSwapRunning ? 'Cambiando…' : qaSwapConfirm ? `Sí, cambiar y desenrolar ${qaImei}` : 'Cambiar IMEI' }}</button>
            <button v-if="qaSwapConfirm" type="button" class="btn btn-ghost btn-sm" @click="qaSwapConfirm = false">Cancelar</button>
          </div>
          <div v-if="qaSwapConfirm" class="small">Saca el {{ qaImei }} de la plataforma real y no tiene vuelta atrás. Avisale antes a quien tiene los dos teléfonos.</div>
          <div v-if="qa.releasePending" class="alert alert-warn" role="note">
            <span class="alert-icon ui-icon" data-icon="alert" aria-hidden="true"></span>
            <div class="alert-title">Falta desenrolar {{ qa.releasePending }}</div>
            <div class="alert-desc">
              <p>El cambio pasó al teléfono nuevo, pero la plataforma no desenroló el anterior (en el backoffice queda «falta desenrolar» y se reintenta solo). Si todavía tiene una orden en cola, esperá a que el teléfono la aplique.</p>
              <div class="swap-opts">
                <button type="button" class="btn btn-xs" :class="qaRetryConfirm ? 'btn-destructive' : 'btn-secondary'" :disabled="qaBusy" @click="qaRetryRelease">{{ qaRetryConfirm ? `Sí, desenrolar ${qa.releasePending}` : 'Reintentar desenrolar' }}</button>
                <button v-if="qaRetryConfirm" type="button" class="btn btn-ghost btn-xs" @click="qaRetryConfirm = false">Cancelar</button>
                <button v-if="qaIsVirtual(qa.releasePending)" type="button" class="btn btn-xs" :class="qaForgetConfirm ? 'btn-destructive' : 'btn-ghost'" :disabled="qaBusy" :title="'Es virtual: si quedó trabado en cola puede no destrabarse nunca. Deja de frenar los cambios; en la plataforma sigue enrolado.'" @click="qaForgetRelease">{{ qaForgetConfirm ? 'Sí, dejar de esperarlo' : 'Dejar de esperarlo' }}</button>
                <button v-if="qaForgetConfirm" type="button" class="btn btn-ghost btn-xs" @click="qaForgetConfirm = false">Cancelar</button>
              </div>
              <p v-if="qaRetryError" class="field-error">{{ qaRetryError }}</p>
            </div>
          </div>
          <div v-else-if="qaSwapBlocked" class="alert alert-warn" role="note">
            <span class="alert-icon ui-icon" data-icon="alert" aria-hidden="true"></span>
            <div class="alert-title">Todavía no corre</div>
            <div class="alert-desc"><p>{{ qaSwapBlocked }}.</p></div>
          </div>
          <ol v-if="qaSwapRunning" class="steps">
            <li v-for="st in liveSteps" :key="st.n" class="step appear" :class="[st.kind, st.ok ? 'ok' : 'bad']">
              <div class="step-head"><span class="step-n">{{ st.n }}</span><span class="step-mark" aria-hidden="true">{{ st.ok ? '✓' : '✗' }}</span><span class="step-name">{{ st.name }}</span><span class="step-kind">{{ KIND[st.kind] }}</span></div>
              <div class="step-note">{{ st.note }}</div>
            </li>
            <li class="step live appear"><div class="step-head"><span class="spinner" aria-hidden="true"></span><span class="step-name">Siguiente paso…</span></div></li>
          </ol>
          <template v-else-if="qaSwapResult">
            <div class="outcome" :class="qaSwapResult.ok ? (qaSwapResult.outcome.startsWith('⚠') ? 'warn' : 'ok') : qaSwapResult.outcome.startsWith('⚠') ? 'bad' : 'warn'">{{ qaSwapResult.outcome }}</div>
            <ol class="steps">
              <li v-for="st in qaSwapResult.steps || []" :key="st.n" class="step" :class="[st.kind, st.ok ? 'ok' : 'bad']">
                <button type="button" class="step-head" :aria-expanded="openStep === st.n" :disabled="!st.call" @click="openStep = openStep === st.n ? null : st.n">
                  <span class="step-n">{{ st.n }}</span>
                  <span class="step-mark" aria-hidden="true">{{ st.ok ? '✓' : '✗' }}</span>
                  <span class="step-name">{{ st.name }}</span>
                  <span class="step-kind">{{ KIND[st.kind] }}</span>
                  <span v-if="st.call" class="mono small muted">HTTP {{ st.call.status || '—' }}{{ st.call.code ? ` · ${st.call.code}` : '' }}</span>
                </button>
                <div class="step-note">{{ st.note }}</div>
                <pre v-if="openStep === st.n && st.call" class="raw">{{ pretty(st.call.body) }}</pre>
              </li>
            </ol>
          </template>
        </div>
      </div>
      <div v-else-if="env === 'qa'" class="region-body">
        <div class="page">
          <p class="intro">El teléfono de pruebas de la tenant de qa y lab, frente a la <strong>plataforma real</strong>: Candado le habla directo al merchant-gateways del modo QA, sin legacy-backend ni backoffice.</p>
          <template v-if="qaOrder">
            <div class="section-title flush">El último {{ qaOrder.op === 'lock' ? 'bloqueo' : 'desbloqueo' }} · {{ clock(qaOrder.at) }}</div>
            <ol class="steps">
              <li v-for="st in qaOrder.steps" :key="st.n" class="step" :class="st.state === 'ok' ? 'ok' : st.state === 'bad' ? 'bad' : st.state === 'wait' ? 'live' : 'skip'">
                <div class="step-head">
                  <span class="step-n">{{ st.n }}</span>
                  <span v-if="st.state === 'wait'" class="spinner" aria-hidden="true"></span>
                  <span v-else class="step-mark" aria-hidden="true">{{ st.state === 'ok' ? '✓' : st.state === 'bad' ? '✗' : '–' }}</span>
                  <span class="step-name">{{ st.name }}</span>
                  <span v-if="st.http" class="mono small muted">HTTP {{ st.http }}{{ st.code ? ` · ${st.code}` : '' }}</span>
                </div>
                <div class="step-note">{{ st.note }}</div>
              </li>
            </ol>
          </template>
          <div v-else class="empty-note">Todavía no se mandó ninguna orden a este teléfono.</div>
          <dl class="facts">
            <dt>Gateway</dt><dd class="mono">{{ qa.gateway || '—' }} {{ qa.up ? '(arriba)' : '(abajo)' }}</dd>
            <dt>Tenant</dt><dd class="mono">{{ qa.device?.tenantName || '—' }}</dd>
            <dt>IMEI</dt><dd class="mono">{{ qaImei || '—' }}</dd>
            <dt>Equipo</dt><dd>{{ qa.device ? `${qa.device.manufacturer || ''} ${qa.device.marketName || ''} (${qa.device.model || '—'})` : '—' }}</dd>
            <dt>Estado</dt><dd>{{ qaNow.label }} <span class="mono small muted">stateInfo {{ qa.device?.stateInfo || '—' }}</span></dd>
            <dt>En cola</dt><dd class="mono">{{ qa.device?.transitionQueue?.length ? qa.device.transitionQueue.join(', ') : 'nada' }}</dd>
            <dt>Último contacto</dt><dd>{{ qa.device?.lastCheckIn ? clock(qa.device.lastCheckIn) : '—' }}</dd>
            <dt>Último cambio</dt><dd>{{ qa.device?.lastChanged ? clock(qa.device.lastChanged) : '—' }}</dd>
          </dl>
          <p class="hint">El estado sale de <span class="mono">stateInfo</span>: el <span class="mono">lockStatus</span> del gateway dice «unlocked» también con el teléfono bloqueado. Cada orden y cada cambio quedan en <span class="mono">candado/.data/qa-calls.jsonl</span>.</p>
          <details v-if="qa.device" class="raw-details">
            <summary class="small muted">La última consulta, cruda</summary>
            <pre class="raw">{{ pretty(qa.device) }}</pre>
          </details>
        </div>
      </div>
      <div v-else class="region-body">
        <div class="page">
          <p class="intro">El IMEI nuevo se revisa solo al pegarlo o al teclear el último dígito; «Pedir el cambio» le manda un código al cliente y, con el código bien, corre el cambio por garantía, en el orden seguro: enrolar el nuevo, (con mora: bloquear el nuevo y desbloquear el actual), guardar en la base y desenrolar el actual al final. Lo hace el <strong>merchant-gateways real</strong> contra la plataforma simulada. A la derecha, dónde falla y las hipótesis.</p>
          <template v-if="phone">
            <dl class="facts">
              <dt>IMEI actual</dt><dd class="mono">{{ phone.imei }}</dd>
              <dt>Tenant del crédito</dt><dd><span class="mono">{{ phone.tenant }}</span> <span class="muted small">· todo el cambio va con ésta</span></dd>
              <dt>Estado</dt><dd>{{ deviceState(phone).label }}</dd>
              <dt>Fallas marcadas</dt><dd>{{ failAt.size ? FLOW.filter((n) => failAt.has(n.id)).map((n) => n.label).join(' · ') : 'ninguna: el cambio no se cae' }}</dd>
            </dl>
            <div class="field">
              <label>IMEI nuevo</label>
              <div class="add-row">
                <input :value="newImei" class="input input-sm mono" inputmode="numeric" maxlength="15" placeholder="el equipo de reemplazo" :disabled="running || otpWaiting" @input="caseNote = ''; activeCase = ''; onNewImei($event.target.value)" />
                <button type="button" class="btn btn-ghost btn-sm" :disabled="running || otpWaiting" @click="generateNew">Generar</button>
              </div>
              <div v-if="imeiCheck" class="imei-check small" :class="imeiCheck.state">
                <span v-if="imeiCheck.state === 'checking'" class="spinner" aria-hidden="true"></span>
                <span v-else-if="imeiCheck.state !== 'idle'" aria-hidden="true">{{ imeiCheck.state === 'ok' ? '✓' : '✗' }}</span>
                {{ imeiCheck.text }}
              </div>
              <div v-if="imeiCheck?.state === 'ok'" class="small muted">Sólo se ve la tenant del crédito. Si el IMEI está en uso en otro lado, la plataforma lo rechaza al enrolar y no se cambia nada.</div>
            </div>
            <div v-if="otpWaiting" class="otp-box">
              <div class="small">Le mandamos un código al titular por <strong>WhatsApp y SMS</strong> (simulado: le llegó al celular de la izquierda). Vence en <span class="mono">{{ otpLeft }}</span> · quedan {{ otp.attemptsLeft }} intentos.</div>
              <input v-model="otpCode" class="input input-sm mono otp-input" inputmode="numeric" maxlength="6" placeholder="código de 6 dígitos" @keyup.enter="otpCode.length === 6 && confirmOtp()" />
              <div class="swap-opts">
                <button type="button" class="btn btn-sm" :disabled="otpBusy || otpCode.length !== 6" @click="confirmOtp">Confirmar y cambiar</button>
                <button type="button" class="btn btn-ghost btn-sm" :disabled="otpBusy" @click="cancelOtp">Cancelar</button>
              </div>
            </div>
            <div v-if="otpError" class="field-error">{{ otpError }}</div>
            <div class="swap-opts">
              <button v-if="!otpWaiting" type="button" class="btn btn-sm" :disabled="running || otpBusy || !state.gatewayUp || imeiCheck?.state !== 'ok'" @click="requestSwap">{{ running ? 'Cambiando…' : imeiCheck?.state === 'checking' ? 'Consultando…' : 'Pedir el cambio' }}</button>
              <label class="checkbox-row small"><input :checked="realPace" type="checkbox" class="checkbox" :disabled="running" @change="setPace($event.target.checked)" /> Con pausas</label>
            </div>
            <div v-if="!state.gatewayUp" class="alert alert-warn"><div class="alert-title">El gateway no contesta en {{ state.gateway }}</div></div>
            <ol v-if="running" class="steps">
              <li v-for="s in liveSteps" :key="s.n" class="step appear" :class="[s.kind, s.ok ? 'ok' : 'bad']">
                <div class="step-head"><span class="step-n">{{ s.n }}</span><span class="step-mark" aria-hidden="true">{{ s.ok ? '✓' : '✗' }}</span><span class="step-name">{{ s.name }}</span><span class="step-kind">{{ KIND[s.kind] }}</span></div>
                <div class="step-note">{{ s.note }}</div>
              </li>
              <li class="step live appear"><div class="step-head"><span class="spinner" aria-hidden="true"></span><span class="step-name">Siguiente paso…</span></div></li>
            </ol>
            <template v-else-if="result">
              <div class="outcome" :class="result.ok ? (result.outcome.startsWith('⚠') ? 'warn' : 'ok') : result.outcome.startsWith('⚠') ? 'bad' : 'warn'">{{ result.outcome }}</div>
              <ol class="steps">
                <li v-for="s in result.steps" :key="s.n" class="step" :class="[s.kind, s.ok ? 'ok' : 'bad']">
                  <button type="button" class="step-head" :aria-expanded="openStep === s.n" :disabled="!s.call" @click="openStep = openStep === s.n ? null : s.n">
                    <span class="step-n">{{ s.n }}</span>
                    <span class="step-mark" aria-hidden="true">{{ s.ok ? '✓' : '✗' }}</span>
                    <span class="step-name">{{ s.name }}</span>
                    <span class="step-kind">{{ KIND[s.kind] }}</span>
                    <span v-if="s.call" class="mono small muted">HTTP {{ s.call.status || '—' }}{{ s.call.code ? ` · ${s.call.code}` : '' }}</span>
                  </button>
                  <div class="step-note">{{ s.note }}</div>
                  <pre v-if="openStep === s.n && s.call" class="raw">{{ pretty(s.call.body) }}</pre>
                </li>
              </ol>
              <div v-if="result.record" class="record">
                <div class="section-title flush">Registro del cambio</div>
                <dl class="facts small">
                  <template v-for="[k, v] in auditFields(result.record)" :key="k"><dt>{{ k }}</dt><dd :class="{ mono: /IMEI|Tenant/.test(k) }">{{ v }}</dd></template>
                </dl>
              </div>
            </template>
          </template>
          <div v-else class="empty-note">Poné un celular a la izquierda.</div>
        </div>
      </div>
    </main>

    <section v-show="panelOpen" class="panel" aria-label="Las llamadas a la plataforma">
      <div class="rsz rsz-edge-top" v-resize="panelResize"></div>
      <div class="region-head">
        <span :title="env === 'qa' ? 'En qa la plataforma es la real: lo que hacen generar, enrolar y quitar, y lo que contesta.' : 'LB One, la API de Trustonic. En local es la simulada de :5273, con las mismas rutas y cuerpos que usa el gateway.'">{{ env === 'qa' ? 'Consola · equipos de prueba' : 'Llamadas a Trustonic (LB One) · simulada' }}</span>
      </div>
      <div class="region-body wire-body">
        <table v-if="env === 'local' && wireRows.length" class="wire">
          <thead><tr><th class="dot-col"><span class="sr-only">estado</span></th><th>hora</th><th>servicio de LB One</th><th>IMEI</th><th>respuesta</th><th class="num">ms</th></tr></thead>
          <tbody>
            <tr v-for="c in wireRows" :key="c.seq" :class="c.tone === 'bad' ? 'bad' : ''">
              <td class="dot-col"><span class="dot" :class="[c.tone, { pulse: c.tone === 'warn' }]" :title="c.toneLabel" :aria-label="c.toneLabel"></span></td>
              <td class="mono">{{ clock(c.at) }}</td>
              <td class="wire-svc">
                <strong>{{ c.label }}</strong>
                <div class="mono">{{ c.method }} {{ c.path.replace('/integration/api/v2', '') }}</div>
                <div class="muted">pedido al gateway: {{ c.from }}{{ c.tenant ? ` · tenant ${c.tenant}` : '' }}</div>
              </td>
              <td class="mono">{{ (c.imeis || []).join(', ') || '—' }}</td>
              <td class="mono">{{ c.status ? c.status : 'esperando…' }}{{ c.code && c.code !== 'REQUEST_SUCCESS' ? ' · ' + c.code : '' }}</td>
              <td class="mono num">{{ c.status ? c.ms : '' }}</td>
            </tr>
          </tbody>
        </table>
        <div v-else-if="env === 'local'" class="empty-note">Todavía nadie le pidió nada a la plataforma. Cada consulta, enrolamiento, bloqueo o desenrolamiento aparece acá.</div>
        <table v-if="env === 'qa' && qaConsole.length" class="wire">
          <thead><tr><th class="dot-col"><span class="sr-only">estado</span></th><th>hora</th><th>qué</th><th>IMEI</th><th>resultado</th></tr></thead>
          <tbody>
            <tr v-for="c in qaConsole" :key="c.seq" :class="c.tone === 'bad' ? 'bad' : ''">
              <td class="dot-col"><span class="dot" :class="c.tone"></span></td>
              <td class="mono">{{ clock(c.at) }}</td>
              <td><strong>{{ c.what }}</strong></td>
              <td class="mono">{{ c.imei || '—' }}</td>
              <td>{{ c.result }}</td>
            </tr>
          </tbody>
        </table>
        <div v-else-if="env === 'qa'" class="empty-note">Acá sale lo que pasa al generar IMEI con el +, enrolarlos con el escudo, esperar a que queden listos y quitar los que quedaron en cola.</div>
      </div>
    </section>

    <aside v-show="shown.aux" class="auxiliarybar" aria-label="El flujo y las hipótesis">
      <div class="rsz rsz-edge-left" v-resize="auxResize"></div>
      <div v-if="env === 'qa'" class="region-head">
        <span>Paso a paso</span>
      </div>
      <div v-else class="region-head">
        <span>El flujo</span>
        <div v-if="failAt.size" class="region-actions">
          <button type="button" class="btn btn-link btn-xs" :disabled="running" @click="clearFails">Quitar las fallas</button>
        </div>
      </div>
      <div v-if="env === 'qa'" class="region-body inv-body">
          <div class="inv-steps">
            <ol class="inv-howto">
              <li>A la izquierda, tocá el <strong>virtual</strong> (listo) para que sea el <strong>actual</strong>.</li>
              <li>Abajo a la izquierda, en <strong>Por enrolar</strong>, tocá uno para que sea el <strong>nuevo</strong>. No lo enroles antes: el cambio lo enrola.</li>
              <li>Dale «Cambiar IMEI» en «Cambiar el IMEI», al centro.</li>
            </ol>
            <dl class="facts inv-picked">
              <dt>Actual</dt><dd>{{ invPicked(qaImei) ? invShortFull(invPicked(qaImei)) : qaImei || '—' }}<span v-if="invPicked(qaImei)" class="inv-kind" :class="INV_KIND[invPicked(qaImei).kind].cls"> · {{ INV_KIND[invPicked(qaImei).kind].label }}</span></dd>
              <dt>Nuevo</dt><dd>{{ qaNewImei ? (invPicked(qaNewImei) ? invShortFull(invPicked(qaNewImei)) : qaNewImei) : 'sin elegir' }}</dd>
            </dl>
            <div class="section-title">{{ qaTab === 'swap' ? 'Los pasos del cambio' : 'Los pasos de un cambio' }}</div>
            <ol class="flow">
              <li v-for="n in FLOW.filter((x) => x.id !== 'revalidate')" :key="n.id" class="flow-node" :class="[qaFlowStatus(n), { off: n.mora && !qaNow.locked }]">
                <span class="flow-dot" aria-hidden="true"><span class="flow-mark">{{ qaFlowStatus(n) === 'ok' ? '✓' : qaFlowStatus(n) === 'bad' ? '✗' : '' }}</span></span>
                <div class="flow-text">
                  <span class="flow-label">{{ n.label }}</span>
                  <span v-if="n.mora && !qaNow.locked" class="small muted">sólo con mora</span>
                  <span v-else-if="n.id === 'release_old'" class="small muted">no tiene vuelta atrás</span>
                </div>
              </li>
            </ol>
              <div class="section-title">Lo que pasó con el teléfono actual</div>
              <ol class="timeline">
                <li v-for="t in qaTimeline" :key="t.key" :class="t.ok ? 'ok' : 'bad'">
                  <span class="tl-dot" aria-hidden="true"></span>
                  <div class="tl-body">
                    <div class="tl-head"><strong>{{ t.label }}</strong></div>
                    <div class="small">{{ t.ok ? t.after : `falló: ${t.code}` }}</div>
                    <div class="small muted">{{ clock(t.at) }}</div>
                  </div>
                </li>
              </ol>
              <div v-if="!qaTimeline.length" class="empty-note">Todavía no pasó nada con este teléfono.</div>
          </div>
      </div>
      <div v-else class="region-body">
        <div class="aux-pad">
          <p class="hint">Tocá un punto para que la plataforma (o la red) se caiga en ese paso. La marca queda hasta que la quites y vale también para un cambio desde el backoffice local (salvo «Revalidar crédito y tenant» y «Guardar en la base», que sólo existen acá). Los rechazos por reglas salen de las hipótesis, abajo.</p>
          <ol class="flow">
            <li v-for="n in FLOW" :key="n.id" class="flow-node" :class="[flowStatus(n), { fail: failAt.has(n.id), off: n.mora && !isMora }]">
              <button type="button" class="flow-dot" :disabled="running || (n.mora && !isMora)" :aria-pressed="failAt.has(n.id)"
                :title="n.mora && !isMora ? 'Sólo pasa si el celular está bloqueado (mora)' : failAt.has(n.id) ? 'Quitar la falla de este paso' : 'Que falle en este paso'"
                @click="toggleFail(n.id)">
                <span class="flow-mark" aria-hidden="true">{{ flowStatus(n) === 'ok' ? '✓' : flowStatus(n) === 'bad' ? '✗' : '' }}</span>
              </button>
              <div class="flow-text">
                <span class="flow-label">{{ n.label }}</span>
                <span v-if="failAt.has(n.id)" class="flow-tag">falla acá</span>
                <span v-else-if="n.mora && !isMora" class="small muted">sólo con mora</span>
                <span v-if="flowStatus(n) === 'skip' && !(n.mora && !isMora)" class="small muted">no llegó</span>
                <span v-else-if="flowStatus(n) === 'wait' && !(n.mora && !isMora)" class="small muted">pendiente</span>
              </div>
            </li>
          </ol>
          <div v-if="undoSteps.length" class="undo">
            <div class="section-title flush">Lo que se deshizo</div>
            <div v-for="u in undoSteps" :key="u.n" class="undo-row" :class="u.ok ? 'ok' : 'bad'">
              <span class="flow-mark" aria-hidden="true">{{ u.ok ? '✓' : '✗' }}</span>
              <span class="small">{{ u.name }}</span>
            </div>
          </div>

          <details class="knobs" :open="knobsOpen" @toggle="onKnobsToggle">
            <summary class="section-title flush">Hipótesis</summary>
            <p class="hint">Lo que Trustonic hace y no está documentado. Cambiarlo cambia cómo responde la plataforma simulada; el gateway es el real.</p>
            <fieldset v-for="(k, key) in KNOBS" :key="key" class="knob">
              <legend>{{ k.title }}</legend>
              <label v-for="(text, value) in k.options" :key="value" class="radio-row">
                <input type="radio" :name="`knob-${key}`" :value="value" :checked="state.knobs[key] === value" @change="setKnob(key, value)" />
                <span>{{ text }}</span>
              </label>
            </fieldset>
          </details>
        </div>
      </div>
    </aside>

    <footer class="statusbar">
      <div class="toggle-group toggle-joined toggle-outline toggle-xs" role="group" aria-label="Ambiente">
        <button type="button" class="toggle" :aria-pressed="env === 'local'" title="El simulador: la plataforma de mentira y el cambio de IMEI" @click="setEnv('local')">local</button>
        <button type="button" class="toggle" :aria-pressed="env === 'qa'" title="La plataforma real: el teléfono de pruebas de qa" @click="setEnv('qa')">qa</button>
      </div>
      <span v-if="apiError" class="bad-text">{{ apiError }}</span>
      <span v-else-if="env === 'qa'">
        <span class="dot" :class="qa.up ? 'ok' : 'bad'" aria-hidden="true"></span>
        gateway QA {{ qa.up ? 'arriba' : 'abajo' }} ({{ qa.gateway }}) · plataforma REAL
      </span>
      <span v-else>
        <span class="dot" :class="state.gatewayUp ? 'ok' : 'bad'" aria-hidden="true"></span>
        gateway {{ state.gatewayUp ? 'arriba' : 'abajo' }} ({{ state.gateway }}) · plataforma simulada en :5273
      </span>
      <div class="layout-controls" role="group" aria-label="Tema y regiones visibles">
        <button ref="themeToggle" type="button" class="region-action theme-toggle"><span class="ui-icon" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="!!shown.sidebar" title="Mostrar u ocultar el celular" aria-label="Mostrar u ocultar el celular" @click="toggleSidebar"><span class="ui-icon" data-icon="sidebar" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="panelOpen" title="Mostrar u ocultar las llamadas a la plataforma" aria-label="Mostrar u ocultar las llamadas a la plataforma" @click="togglePanel"><span class="ui-icon" data-icon="console" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="!!shown.aux" title="Mostrar u ocultar el flujo" aria-label="Mostrar u ocultar el flujo" @click="toggleAux"><span class="ui-icon" data-icon="detail" aria-hidden="true"></span></button>
      </div>
    </footer>
  </div>
</template>
