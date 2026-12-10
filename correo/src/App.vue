<script setup>
/* CORREO: los correos de los remitentes que importan (Shopify, VTEX…), sin estar mirando Gmail. A la izquierda SÓLO
 * los seguimientos; al centro, las conversaciones del elegido (una por hilo, como chats) y, al tocar una, la
 * conversación entera como un chat (ellos a la izquierda, vos a la derecha, en español) con «←» en la barra para
 * volver; a la derecha, su desglose en español.
 * Avisa macOS el servidor (correo/server), aunque esto esté cerrado.
 *
 * Sólo lee: «visto» es de esta herramienta, no toca Gmail. La ruta es `#/w/<seguimiento>[/<id de correo o de hilo>]`:
 * el aviso al tocarlo trae el id del correo (Cockpit lleva el iframe a esa ruta) y abre su conversación. */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { vResize, readSize, saveSize, fitRegions, cssSize, bindThemeToggle, confirmDialog, toast } from './workbench.js'

const data = ref(null)
const apiError = ref('')
const watchId = ref('')
const messageId = ref('')
const adding = ref(false)
const form = ref({ name: '', query: '' })
const formError = ref('')

const inCockpit = window.parent !== window
function toCockpit(message) { if (inCockpit) window.parent.postMessage({ cockpit: true, ...message }, '*') }

async function api(path, options) {
  const res = await fetch(path, options)
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`)
  return body
}
function take(o) {
  data.value = o
  apiError.value = ''
  toCockpit({ type: 'badge', count: o.unread || 0 })
}
async function load() {
  try { take(await api('/api/overview')) } catch { apiError.value = 'No contesta la API. ¿Está arriba? (make correo, o make correo-install para que corra de fondo)' }
}

// La ruta: #/w/<seguimiento>[/<correo>].
function readRoute() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent)
  watchId.value = parts[0] === 'w' ? parts[1] || '' : ''
  messageId.value = parts[0] === 'w' ? parts[2] || '' : ''
}
function go(w, m = '') {
  const hash = `#/w/${encodeURIComponent(w)}${m ? `/${encodeURIComponent(m)}` : ''}`
  if (location.hash !== hash) location.hash = hash
  else readRoute()
}

const watches = computed(() => data.value?.watches || [])
const current = computed(() => watches.value.find((w) => w.id === watchId.value) || watches.value[0] || null)
const allMessages = computed(() => current.value?.messages || [])
const STATUS = { unread: 'Sin ver', pending: 'Por responder', replied: 'Respondido', noreply: 'No hace falta' }
const READER_STATUS = {
  unread: () => 'Sin ver',
  pending: () => 'Por responder: lo último del hilo es de ellos',
  replied: (c) => `Respondiste el ${full(c.repliedAt)}`,
  noreply: () => 'No hace falta responder',
}

// LAS CONVERSACIONES: una por hilo. El estado es el de lo último que escribieron ellos (sin ver si hay alguno sin ver).
const conversations = computed(() => {
  const byThread = new Map()
  for (const m of allMessages.value) {
    let c = byThread.get(m.threadId)
    if (!c) { c = { threadId: m.threadId, url: m.url, msgs: [] }; byThread.set(m.threadId, c) }
    c.msgs.push(m)
  }
  return [...byThread.values()].map((c) => {
    c.msgs.sort((a, b) => new Date(b.date) - new Date(a.date))
    const last = c.msgs[0]
    const names = [...new Set(c.msgs.map((m) => senderName(m.from)))]
    const status = c.msgs.some((m) => m.status === 'unread') ? 'unread' : last.status
    // Quiénes están en la conversación: ellos y vos, si respondiste (el círculo de la fila).
    // ⚠ Go manda «sin respuesta» como 0001-01-01 (time.Time no se omite): una cadena, o sea verdadera.
    const people = c.msgs.some((m) => isSet(m.repliedAt)) ? [...names, 'vos'] : names
    return { threadId: c.threadId, url: c.url, subject: last.subject, snippet: last.snippet, date: last.date, names, people,
      count: c.msgs.length, status, repliedAt: last.repliedAt, lastId: last.id, ids: c.msgs.map((m) => m.id) }
  }).sort((a, b) => new Date(b.date) - new Date(a.date))
})

// TRES VISTAS por seguimiento, según la ruta:
//   #/w/<seguimiento>            TODO lo que se habló, de todos sus hilos, en orden: un chat de grupo (por defecto)
//   #/w/<seguimiento>/threads    la lista de conversaciones, una por hilo
//   #/w/<seguimiento>/<id>       una conversación sola (el id de un correo, como trae el aviso, o de un hilo)
const listMode = computed(() => messageId.value === 'threads')
const openThreadId = computed(() => {
  const id = messageId.value
  if (!id || id === 'threads') return ''
  return allMessages.value.find((m) => m.id === id)?.threadId || id
})
const timelineMode = computed(() => !openThreadId.value && !listMode.value && !!current.value)
const openedConv = computed(() => conversations.value.find((c) => c.threadId === openThreadId.value) || null)
// Lo que se muestra como chat: la conversación sola o la línea de tiempo del seguimiento (server/chat_api.go).
const chatKey = computed(() => (openThreadId.value ? `t:${openThreadId.value}` : timelineMode.value ? `w:${current.value.id}` : ''))
const chatURL = (key) => (key.startsWith('t:') ? `/api/thread/${encodeURIComponent(key.slice(2))}` : `/api/timeline/${encodeURIComponent(key.slice(2))}`)
const thread = ref(null)     // { key, messages: [ChatMessage], pending: [ids], threads? } (server/chat.go, chat_api.go)
const openError = ref('')
const threadLoading = ref(false)
const translating = ref(false)
const translateError = ref('')
const chatBody = ref(null)
async function loadChat(key) {
  if (!key) { thread.value = null; return }
  openError.value = ''
  translateError.value = ''
  const fresh = !thread.value || thread.value.key !== key
  threadLoading.value = fresh
  if (fresh) thread.value = null
  try {
    const t = await api(chatURL(key))
    if (chatKey.value !== key) return
    thread.value = { ...t, key }
    if (fresh) scrollToEnd()
    // Abrirla la da por vista: la conversación sola, sus correos; la línea de tiempo, todos los del seguimiento.
    const ids = key.startsWith('t:') ? (openedConv.value?.ids || []) : allMessages.value.map((m) => m.id)
    const unseen = ids.filter((x) => allMessages.value.find((m) => m.id === x)?.unread)
    if (unseen.length) take(await api('/api/read', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids: unseen }) }))
    if (t.pending?.length) translateChat(key)
  } catch (e) { openError.value = e.message } finally { threadLoading.value = false }
}
// Lo que falte traducir se traduce al abrirla (lo nuevo ya llega traducido de fondo); mientras, se ve el original.
async function translateChat(key) {
  translating.value = true
  try {
    const t = await api(`${chatURL(key)}/translate`, { method: 'POST' })
    if (chatKey.value === key) { thread.value = { ...t, key }; translateError.value = t.translateError || '' }
  } catch (e) { if (chatKey.value === key) translateError.value = e.message } finally { if (chatKey.value === key) translating.value = false }
}
// Se vuelve a pedir si cambia lo que se mira o si llegó otro mensaje.
watch(() => [chatKey.value, openThreadId.value ? openedConv.value?.count : allMessages.value.length], ([key]) => loadChat(key))
function back() { go(current.value?.id || '') } // a la línea de tiempo
function showList() { go(current.value?.id || '', 'threads') }
function scrollToEnd() { requestAnimationFrame(() => { const el = chatBody.value; if (el) el.scrollTop = el.scrollHeight }) }

// COMO UN CHAT: ellos a la izquierda, vos a la derecha, en español. `original` muestra todos en su idioma; `flipped`
// guarda los mensajes que se dieron vuelta a mano (uno en original con los demás en español, o al revés).
const original = ref(readSize('correo.original', 0) === 1)
const flipped = ref({})
watch(chatKey, () => { flipped.value = {}; translating.value = false; digestPick.value = '' })
function toggleOriginal() { original.value = !original.value; flipped.value = {}; saveSize('correo.original', original.value ? 1 : 0) }
const isPending = (m) => !!thread.value?.pending?.includes(m.id)
function showsOriginal(m) { return !m.spanish || (original.value !== !!flipped.value[m.id]) }
// «Leer más», como WhatsApp: un mensaje largo (un aviso de Shopify ocupa pantallas) se ve cortado hasta tocarlo. El
// último se ve entero: es el que se viene a leer.
const LONG = 900
const opened = ref({})
watch(chatKey, () => { opened.value = {} })
function isClamped(m) {
  if (opened.value[m.id] || (shownText(m) || '').length <= LONG) return false
  return chatMessages.value.indexOf(m) < chatMessages.value.length - 1
}
function flip(m) { flipped.value = { ...flipped.value, [m.id]: !flipped.value[m.id] } }
const shownText = (m) => (showsOriginal(m) ? m.text : m.spanish)

const chatMessages = computed(() => thread.value?.messages || [])
const byId = computed(() => Object.fromEntries(chatMessages.value.map((m) => [m.id, m])))
// Los separadores de día, como WhatsApp.
function dayLabel(iso) {
  const d = new Date(iso)
  const now = new Date()
  const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1)
  if (d.toDateString() === now.toDateString()) return 'Hoy'
  if (d.toDateString() === yesterday.toDateString()) return 'Ayer'
  return d.toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' })
}
// Los renglones del chat: separador de día; en la línea de tiempo, el asunto cada vez que se pasa a otro hilo; y los
// mensajes seguidos de la misma persona en el mismo hilo, con menos de 10 minutos entre uno y otro, juntos (el nombre
// sólo en el primero), como en WhatsApp.
const GROUP_GAP = 10 * 60 * 1000
const items = computed(() => {
  const out = []
  let day = ''
  let prev = null
  let lastThread = ''
  const many = !!thread.value?.threads
  for (const m of chatMessages.value) {
    const d = new Date(m.date).toDateString()
    if (d !== day) { out.push({ kind: 'day', key: `d-${d}`, label: dayLabel(m.date) }); day = d; prev = null }
    if (many && m.threadId !== lastThread) {
      const t = thread.value.threads[m.threadId] || {}
      out.push({ kind: 'thread', key: `t-${m.id}`, threadId: m.threadId, subject: t.subject || '(sin asunto)', count: t.count })
      lastThread = m.threadId
      prev = null
    }
    const grouped = !!prev && prev.mine === m.mine && prev.name === m.name && !m.forwarded && new Date(m.date) - new Date(prev.date) < GROUP_GAP
    out.push({ kind: 'msg', key: m.id, m, grouped })
    prev = m
  }
  return out
})
const subjectOf = (id) => thread.value?.threads?.[id]?.subject || ''
// El estado de cada mensaje. De ellos: el de Correo (sin ver, por responder, respondido); tuyos: enviado y, si después
// escribieron ellos, «contestaron».
function msgState(m) {
  const list = chatMessages.value
  if (m.mine) {
    const i = list.indexOf(m)
    return list.slice(i + 1).some((x) => !x.mine) ? { label: 'Contestaron', tone: 'replied', icon: '✓✓' } : { label: 'Enviado', tone: 'sent', icon: '✓' }
  }
  const s = allMessages.value.find((x) => x.id === m.id)?.status
  return { unread: { label: 'Sin ver', tone: 'unread' }, pending: { label: 'Por responder', tone: 'pending' },
    replied: { label: 'Respondido', tone: 'replied' }, noreply: { label: 'No hace falta responder', tone: 'noreply' } }[s] || null
}
function nameTone(m) {
  if (m.mine) return 'me'
  let h = 0
  for (const ch of (m.name || '')) h = (h * 31 + ch.codePointAt(0)) >>> 0
  return `t${(h % 4) + 1}`
}

// «Respondiendo a…»: la cita corta del mensaje al que contesta; tocarla lleva a ese mensaje.
function quoteOf(m) {
  const t = m.replyTo && byId.value[m.replyTo]
  if (!t) return null
  const text = shownText(t).replace(/⟦\d+⟧/g, '').replace(/[*_`]+/g, '').replace(/\s+/g, ' ').trim()
  return { id: t.id, name: t.mine ? 'Vos' : t.name, tone: nameTone(t), text: text.length > 140 ? `${text.slice(0, 140)}…` : text }
}
const flash = ref('')
function goToMessage(id) {
  const el = document.getElementById(`msg-${id}`)
  if (!el) return
  el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  flash.value = id
  setTimeout(() => { if (flash.value === id) flash.value = '' }, 1600)
}

// El texto de una burbuja a HTML, sin confiar en nada: se escapa todo y después se agregan sólo los enlaces (las marcas
// ⟦n⟧ del servidor y las URLs a la vista) y las negritas (**…**).
const escapeHTML = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
function render(m) {
  let html = escapeHTML(shownText(m) || '')
  html = html.replace(/https?:\/\/[^\s<>"'⟦]+[^\s<>"'⟦.,;:!?)]/g, (u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`)
  html = html.replace(/⟦(\d+)⟧/g, (all, n) => {
    const u = m.links?.[Number(n) - 1]
    if (!u) return ''
    const safe = /^https?:\/\//.test(u) ? escapeHTML(u) : '#'
    return `<a class="link-mark" href="${safe}" target="_blank" rel="noopener noreferrer" title="${safe}">enlace</a>`
  })
  html = html.replace(/\*\*([^*\n]{1,300})\*\*/g, '<b>$1</b>')
  // Gmail escribe en texto plano las negritas con un asterisco (*2.1.1. Build apps…*).
  html = html.replace(/(^|[\s(])\*([^*\s][^*\n]{0,300}?[^*\s])\*(?=[\s.,;:)]|$)/gm, '$1<b>$2</b>')
  // Un párrafo por bloque: la línea en blanco entre párrafos pesa medio renglón, no uno entero.
  return html.split(/\n[ \t]*\n/).map((p) => `<p>${p}</p>`).join('')
}

// Los adjuntos: una ficha con el nombre, el tipo y el tamaño; se abren (o se bajan) por el servidor, con el permiso de
// sólo lectura de Gmail.
const attachURL = (m, i, download = false) => `/api/attachments/${encodeURIComponent(m.id)}/${i}${download ? '?download=1' : ''}`
function fileKind(a) {
  const ext = (a.filename.split('.').pop() || '').toUpperCase()
  if (a.mimeType?.startsWith('image/')) return `Imagen ${ext}`
  if (a.mimeType === 'application/pdf') return 'PDF'
  return ext && ext.length <= 5 ? ext : (a.mimeType || 'Archivo')
}
function fileSize(n) {
  if (!n) return ''
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`
  return `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`
}
const hhmm = (iso) => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}` }

// EL DESGLOSE del hilo abierto, en español (el servidor lo arma con `claude -p` y lo guarda por hilo: la segunda vez
// sale al instante; se rearma solo si llegó un mensaje nuevo).
const digest = ref(null)
const digestError = ref('')
const digestLoading = ref(false)
// La sugerencia de respuesta se lee, se copia y se contesta en Gmail (Miguel decidió no editarla acá, 2026-11-13).
const copied = ref(false)
async function copyReply() {
  try { await navigator.clipboard.writeText(digest.value?.draft || ''); copied.value = true; setTimeout(() => { copied.value = false }, 1500) } catch { /* sin portapapeles */ }
}
let digestFor = ''
async function loadDigest(thread, refresh = false) {
  if (!thread) { digest.value = null; return }
  if (thread !== digestFor) digest.value = null
  digestFor = thread
  digestError.value = ''
  digestLoading.value = true
  try {
    const g = await api(`/api/digest/${encodeURIComponent(thread)}${refresh ? '?refresh=1' : ''}`)
    if (digestFor === thread) digest.value = g
  } catch (e) {
    if (digestFor === thread) digestError.value = e.message
  } finally {
    if (digestFor === thread) digestLoading.value = false
  }
}
// Cuando cambia el correo abierto, o llega otro mensaje a su hilo (el servidor lo dice en la vista), se pide de nuevo:
// el servidor devuelve lo guardado si el hilo no cambió.
// En la línea de tiempo, el desglose es el del hilo que se elija (tocando su asunto), o el del último mensaje.
const digestPick = ref('')
const digestThreadId = computed(() => openThreadId.value || (timelineMode.value ? (digestPick.value || chatMessages.value.at(-1)?.threadId || '') : ''))
watch(() => [digestThreadId.value, openThreadId.value ? openedConv.value?.count : thread.value?.threads?.[digestThreadId.value]?.count], ([id]) => loadDigest(id))

// «No hace falta responder»: un acuse automático o un aviso deja de figurar como por responder (y queda visto).
async function noReply(ids, undo = false) {
  try { take(await api('/api/noreply', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids, undo }) })) } catch (e) { apiError.value = e.message }
}
async function markAll() {
  if (!current.value) return
  try { take(await api('/api/read', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ watch: current.value.id }) })) } catch (e) { apiError.value = e.message }
}
async function refresh() {
  try { await api('/api/refresh', { method: 'POST' }) } catch { /* lo dice load */ }
  setTimeout(load, 2500)
}
async function addWatch() {
  formError.value = ''
  try {
    take(await api('/api/watches', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(form.value) }))
    form.value = { name: '', query: '' }
    adding.value = false
    setTimeout(load, 3000)
  } catch (e) { formError.value = e.message }
}
async function removeWatch(w) {
  // confirmDialog y no confirm(): dentro de Cockpit el del navegador no aparece y contesta «no» en silencio.
  if (!(await confirmDialog({ title: `¿Dejar de seguir «${w.name}»?`, description: 'Lo guardado de ese seguimiento se olvida; Gmail no se toca.', confirm: 'Dejar de seguir', destructive: true }))) return
  try { take(await api(`/api/watches?id=${encodeURIComponent(w.id)}`, { method: 'DELETE' })); go(watches.value[0]?.id || ''); toast('Seguimiento quitado', { icon: 'check', description: w.name }) } catch (e) { apiError.value = e.message }
}

// LA LISTA DE LA IZQUIERDA, como la de WhatsApp: la inicial (un color fijo por nombre), lo último que se dijo y, al
// pasar el mouse, de qué trata cada conversación.
function initialOf(name) { return (name || '?').replace(/^[^\p{L}\p{N}]+/u, '').charAt(0).toUpperCase() || '?' }
function toneOf(name) {
  let h = 0
  for (const ch of (name || '')) h = (h * 31 + ch.codePointAt(0)) >>> 0
  return `t${(h % 4) + 1}`
}
const lastOf = (w) => (w.messages || []).reduce((a, m) => (!a || new Date(m.date) > new Date(a.date) ? m : a), null)
const convCount = (w) => new Set((w.messages || []).map((m) => m.threadId)).size
// Lo último en español, del desglose guardado («Danny: confirma que la app quedó enviada»); si no hay, quién y el asunto.
function previewOf(w) {
  const last = lastOf(w)
  if (!last) return 'Nada en los últimos 60 días'
  const a = w.about?.find((x) => x.threadId === last.threadId)
  if (a?.last) return `${a.lastMine ? 'Vos' : a.lastFrom}: ${a.last}`
  return `${senderName(last.from)}: ${last.subject}`
}
const card = ref(null)
function showCard(w, ev) {
  const r = ev.currentTarget.getBoundingClientRect()
  card.value = { w, top: Math.max(8, Math.min(r.top, window.innerHeight - 320)), left: r.right + 8 }
}
function hideCard() { card.value = null }

const isSet = (iso) => !!iso && new Date(iso).getFullYear() > 2000
const pad = (n) => String(n).padStart(2, '0')
function when(iso) {
  const d = new Date(iso)
  const now = new Date()
  if (d.toDateString() === now.toDateString()) return `${pad(d.getHours())}:${pad(d.getMinutes())}`
  return d.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })
}
function full(iso) { return new Date(iso).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' }) }
function senderName(from) {
  const i = (from || '').indexOf('<')
  return i > 0 ? from.slice(0, i).trim().replace(/^"|"$/g, '') : from
}

// ── las regiones, con el contrato de la base ──
const viewportW = ref(window.innerWidth)
const sidebarOpen = ref(readSize('correo.sidebar-open', 1) !== 0)
const sidebarW = ref(readSize('correo.sidebar-w2', 240))
const auxOpen = ref(readSize('correo.aux-open', 1) !== 0)
const auxW = ref(readSize('correo.aux-w', 380))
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
  label: 'Ancho de los seguimientos', sign: 1, defaultValue: 240,
  min: () => cssSize('--sidebar-min', 240), max: () => viewportW.value - shown.value.aux - cssSize('--editor-min', 360),
  get: () => shown.value.sidebar,
  set: (v) => { if (!v) sidebarOpen.value = false; else { sidebarOpen.value = true; sidebarW.value = v } },
  reopen: () => sidebarW.value,
  commit: (v) => { saveSize('correo.sidebar-open', v ? 1 : 0); if (v) saveSize('correo.sidebar-w2', sidebarW.value) },
}
const auxResize = {
  label: 'Ancho del desglose', sign: -1, defaultValue: 380,
  min: () => cssSize('--sidebar-min', 240), max: () => viewportW.value - shown.value.sidebar - cssSize('--editor-min', 360),
  get: () => shown.value.aux,
  set: (v) => { if (!v) auxOpen.value = false; else { auxOpen.value = true; auxW.value = v } },
  reopen: () => auxW.value,
  commit: (v) => { saveSize('correo.aux-open', v ? 1 : 0); if (v) saveSize('correo.aux-w', auxW.value) },
}
function toggleSidebar() { sidebarOpen.value = !shown.value.sidebar; saveSize('correo.sidebar-open', sidebarOpen.value ? 1 : 0) }
function toggleAux() { auxOpen.value = !shown.value.aux; saveSize('correo.aux-open', auxOpen.value ? 1 : 0) }
const onWindowResize = () => { viewportW.value = window.innerWidth }

// El sondeo: el servidor mira Gmail cada minuto; acá se lee lo suyo cada 20 s (en el acto al volver a la pestaña).
let timer = null
function schedule() { clearInterval(timer); timer = setInterval(() => { if (!document.hidden) load() }, 20_000) }
const onVisibility = () => { if (!document.hidden) load() }

const themeToggle = ref(null)
let themeBinding = null
onMounted(() => {
  window.addEventListener('resize', onWindowResize)
  window.addEventListener('hashchange', readRoute)
  document.addEventListener('visibilitychange', onVisibility)
  if (themeToggle.value) themeBinding = bindThemeToggle(themeToggle.value)
  readRoute()
  load().then(schedule)
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', onWindowResize)
  window.removeEventListener('hashchange', readRoute)
  document.removeEventListener('visibilitychange', onVisibility)
  clearInterval(timer)
  themeBinding?.destroy?.()
})
</script>

<template>
  <div class="workbench" :style="layoutVars">
    <aside v-show="shown.sidebar" class="sidebar" aria-label="Seguimientos">
      <div class="rsz rsz-edge-right" v-resize="sidebarResize"></div>
      <div class="region-head">
        <span>Correo</span>
        <button type="button" class="region-action" :aria-pressed="adding" title="Seguir otro remitente" aria-label="Seguir otro remitente" @click="adding = !adding">
          <span class="ui-icon" data-icon="plus" aria-hidden="true"></span>
        </button>
      </div>
      <div class="region-body">
        <form v-if="adding" class="add" @submit.prevent="addWatch">
          <input v-model="form.name" class="input" placeholder="Nombre (Soporte de Shopify)" aria-label="Nombre del seguimiento" />
          <input v-model="form.query" class="input" placeholder="from:support@shopify.com" aria-label="Búsqueda de Gmail" />
          <p class="hint">La misma búsqueda que en Gmail: <code>from:</code>, <code>subject:</code>, <code>OR</code>…</p>
          <p v-if="formError" class="hint warn-text">{{ formError }}</p>
          <button type="submit" class="btn">Seguir</button>
        </form>
        <!-- Como la lista de chats de WhatsApp: la inicial, el nombre, lo último que se dijo y la hora. Al pasar el mouse,
             una tarjeta dice de qué trata cada conversación (del desglose guardado). -->
        <button v-for="w in watches" :key="w.id" type="button" class="chat-row" :class="{ on: current?.id === w.id, unread: w.unread }"
          @click="go(w.id)" @mouseenter="showCard(w, $event)" @mouseleave="hideCard" @focus="showCard(w, $event)" @blur="hideCard">
          <span class="avatar" :class="`is-${toneOf(w.name)}`" aria-hidden="true">{{ initialOf(w.name) }}</span>
          <span class="chat-row-main">
            <span class="chat-row-top">
              <b class="chat-row-name">{{ w.name }}</b>
              <span v-if="lastOf(w)" class="chat-row-time" :class="{ 'is-pending': w.pending }">{{ when(lastOf(w).date) }}</span>
            </span>
            <span class="chat-row-bottom">
              <span class="chat-row-preview">{{ previewOf(w) }}</span>
              <b v-if="w.unread" class="badge-count" :title="`${w.unread} sin ver`">{{ w.unread }}</b>
              <i v-else-if="w.pending" class="pending-dot" :title="`${w.pending} por responder`"></i>
            </span>
          </span>
        </button>
        <p v-if="data && !watches.length" class="none">Sin seguimientos: agregá uno con +.</p>
        <div v-if="card" class="hover-card" role="tooltip" :style="{ top: `${card.top}px`, left: `${card.left}px` }">
          <div class="hover-card-head"><span class="avatar" :class="`is-${toneOf(card.w.name)}`" aria-hidden="true">{{ initialOf(card.w.name) }}</span><b>{{ card.w.name }}</b><span>{{ convCount(card.w) }} {{ convCount(card.w) === 1 ? 'conversación' : 'conversaciones' }}</span></div>
          <template v-if="card.w.about?.length">
            <section v-for="a in card.w.about.slice(0, 3)" :key="a.threadId" class="hover-card-conv">
              <b>{{ a.subject }}</b>
              <p>{{ a.status }}</p>
              <p v-if="a.next" class="hover-card-next">Qué sigue: {{ a.next }}</p>
            </section>
          </template>
          <p v-else class="hover-card-next">Todavía sin desglose: se arma la primera vez que entrás.</p>
          <p class="hover-card-query">Sigue: <code>{{ card.w.query }}</code></p>
        </div>
      </div>
    </aside>

    <main class="editor">
      <!-- El chat: todo lo del seguimiento (por defecto) o una conversación sola (← vuelve a todo). -->
      <template v-if="openThreadId || timelineMode">
        <div class="region-head">
          <button v-if="openThreadId" type="button" class="region-action back-action" :title="`Volver a todo ${current?.name || ''}`" :aria-label="`Volver a todo ${current?.name || ''}`" @click="back">
            <span class="ui-icon" data-icon="back" aria-hidden="true"></span>
          </button>
          <span class="head-title" :title="openThreadId ? '' : current?.query">{{ openThreadId ? (openedConv?.subject || thread?.subject || 'Conversación') : current?.name }}</span>
          <div class="region-actions">
          <button v-if="timelineMode" type="button" class="region-action" title="Ver las conversaciones una por una" aria-label="Ver las conversaciones una por una" @click="showList">
            <span class="ui-icon" data-icon="channel" aria-hidden="true"></span>
          </button>
          <button v-if="chatMessages.some((m) => m.spanish)" type="button" class="region-action" :aria-pressed="original" :title="original ? 'Ver en español' : 'Ver el original'" :aria-label="original ? 'Ver en español' : 'Ver el original'" @click="toggleOriginal">
            <span class="ui-icon" data-icon="text" aria-hidden="true"></span>
          </button>
          <a v-if="openThreadId && (thread?.url || openedConv?.url)" class="region-action" :href="thread?.url || openedConv?.url" target="_blank" rel="noopener" title="Abrir el hilo en Gmail para contestar" aria-label="Abrir el hilo en Gmail">
            <span class="ui-icon" data-icon="external" aria-hidden="true"></span>
          </a>
          </div>
        </div>
        <div v-if="openedConv || translating || timelineMode" class="subband">
          <span v-if="timelineMode" class="grow">
            <template v-if="thread?.threads">{{ Object.keys(thread.threads).length }} conversaciones · {{ chatMessages.length }} mensajes</template>
            <template v-if="current?.pending"> · <span class="is-pending-text">{{ current.pending }} por responder</span></template>
          </span>
          <span v-else class="grow"><template v-if="openedConv"><i class="state-dot" :class="`is-${openedConv.status}`" aria-hidden="true"></i>{{ READER_STATUS[openedConv.status]?.(openedConv) }}</template></span>
          <span v-if="translating" class="translating" :title="`Con ${thread?.translateWith}; queda guardado por mensaje`">Traduciendo {{ thread?.pending?.length }} {{ thread?.pending?.length === 1 ? 'mensaje' : 'mensajes' }}…</span>
          <template v-if="openedConv && openThreadId">
          <button v-if="openedConv.status === 'pending' || openedConv.status === 'unread'" type="button" class="btn btn-ghost btn-xs" title="Un acuse automático o un aviso: deja de contar como por responder" @click="noReply(openedConv.ids)">No hace falta responder</button>
          <button v-else-if="openedConv.status === 'noreply'" type="button" class="btn btn-ghost btn-xs" @click="noReply(openedConv.ids, true)">Volver a por responder</button>
          </template>
        </div>
        <div ref="chatBody" class="region-body chat-body">
          <div v-if="openError" class="alert alert-destructive" role="alert"><span class="ui-icon alert-icon" data-icon="alert" aria-hidden="true"></span><div class="alert-desc"><p>{{ openError }}</p></div></div>
          <div v-if="translateError" class="alert alert-destructive" role="alert"><span class="ui-icon alert-icon" data-icon="alert" aria-hidden="true"></span><div class="alert-desc"><p>No se pudo traducir todo: {{ translateError }}. Lo que falta se ve en el original.</p></div></div>
          <p v-if="threadLoading" class="none">Abriendo la conversación…</p>
          <ol v-if="thread" class="chat">
            <template v-for="it in items" :key="it.key">
              <li v-if="it.kind === 'day'" class="chat-day"><span>{{ it.label }}</span></li>
              <!-- En la línea de tiempo, el asunto del hilo cada vez que la charla pasa a otro: tocarlo lleva su desglose
                   al panel de la derecha; la flecha lo abre solo. -->
              <li v-else-if="it.kind === 'thread'" class="chat-thread" :class="{ on: digestThreadId === it.threadId }">
                <button type="button" class="chat-thread-subject" :title="`Ver el desglose de «${it.subject}»`" @click="digestPick = it.threadId">{{ it.subject }}</button>
                <button type="button" class="region-action" title="Abrir esta conversación sola" aria-label="Abrir esta conversación sola" @click="go(current.id, it.threadId)"><span class="ui-icon" data-icon="external" aria-hidden="true"></span></button>
              </li>
              <li v-else :id="`msg-${it.m.id}`" class="bubble-row" :class="{ mine: it.m.mine, flash: flash === it.m.id, grouped: it.grouped }">
                <!-- La inicial de quien escribe, como en los grupos de WhatsApp: sólo de ellos y en el primero de una tanda. -->
                <span v-if="!it.m.mine" class="avatar bubble-avatar" :class="[`is-${nameTone(it.m)}`, { blank: it.grouped }]" :title="it.grouped ? '' : `${it.m.name} · ${it.m.address}`" aria-hidden="true">{{ it.grouped ? '' : initialOf(it.m.name) }}</span>
                <article class="bubble">
                  <div v-if="it.m.forwarded" class="bubble-forward" :title="`Lo reenvió ${it.m.forwarded.byFull}`">
                    <span class="ui-icon" data-icon="reply" aria-hidden="true"></span>Reenviado por {{ it.m.forwarded.by }}<template v-if="it.m.forwarded.note"> · «{{ it.m.forwarded.note }}»</template>
                  </div>
                  <div v-if="!it.m.mine && !it.grouped" class="bubble-name" :class="`is-${nameTone(it.m)}`" :title="it.m.address">{{ it.m.name }}</div>
                  <button v-if="quoteOf(it.m)" type="button" class="bubble-quote" :class="`is-${quoteOf(it.m).tone}`" title="Ir al mensaje al que responde" @click="goToMessage(quoteOf(it.m).id)">
                    <b>Respondiendo a {{ quoteOf(it.m).name }}</b>
                    <span>{{ quoteOf(it.m).text }}</span>
                  </button>
                  <div class="bubble-text" :class="{ clamped: isClamped(it.m) }" v-html="render(it.m)"></div>
                  <button v-if="isClamped(it.m)" type="button" class="read-more" @click="opened = { ...opened, [it.m.id]: true }">Leer más</button>
                  <ul v-if="it.m.attachments?.length" class="files">
                    <li v-for="(a, i) in it.m.attachments" :key="i" class="file">
                      <a class="file-open" :href="attachURL(it.m, i)" target="_blank" rel="noopener" :title="`Abrir ${a.filename}`">
                        <span class="ui-icon" :data-icon="a.mimeType?.startsWith('image/') ? 'image' : 'attach'" aria-hidden="true"></span>
                        <span class="file-main"><span class="file-name">{{ a.filename }}</span><span class="file-meta">{{ fileKind(a) }}<template v-if="a.size"> · {{ fileSize(a.size) }}</template></span></span>
                      </a>
                      <a class="region-action" :href="attachURL(it.m, i, true)" :title="`Bajar ${a.filename}`" :aria-label="`Bajar ${a.filename}`"><span class="ui-icon" data-icon="download" aria-hidden="true"></span></a>
                    </li>
                  </ul>
                  <div class="bubble-foot">
                    <span v-if="isPending(it.m) && translating" class="bubble-lang">traduciendo…</span>
                    <button v-else-if="it.m.spanish" type="button" class="bubble-lang" :title="showsOriginal(it.m) ? 'Ver este mensaje en español' : 'Ver este mensaje como llegó'" @click="flip(it.m)">{{ showsOriginal(it.m) ? 'Ver en español' : 'Ver original' }}</button>
                    <span class="bubble-time" :title="full(it.m.date)">{{ hhmm(it.m.date) }}</span>
                    <span v-if="msgState(it.m)" class="bubble-state" :class="`is-${msgState(it.m).tone}`" :title="msgState(it.m).label">{{ msgState(it.m).icon || msgState(it.m).label }}</span>
                  </div>
                </article>
              </li>
            </template>
          </ol>
        </div>
      </template>

      <!-- Las conversaciones del seguimiento elegido. -->
      <template v-else>
        <div class="region-head">
          <button v-if="current" type="button" class="region-action back-action" :title="`Volver a todo ${current.name}`" :aria-label="`Volver a todo ${current.name}`" @click="back">
            <span class="ui-icon" data-icon="back" aria-hidden="true"></span>
          </button>
          <span class="head-title" :title="current?.query">{{ current ? `${current.name} · conversaciones` : 'Correo' }}</span>
          <div class="region-actions">
          <button v-if="current?.unread" type="button" class="region-action" title="Marcar todo como visto" aria-label="Marcar todo como visto" @click="markAll">
            <span class="ui-icon" data-icon="check" aria-hidden="true"></span>
          </button>
          <button v-if="current" type="button" class="region-action" title="Dejar de seguir" aria-label="Dejar de seguir" @click="removeWatch(current)">
            <span class="ui-icon" data-icon="trash" aria-hidden="true"></span>
          </button>
          </div>
        </div>
        <div class="region-body">
          <div v-if="data?.error" class="alert alert-destructive" role="alert"><span class="ui-icon alert-icon" data-icon="alert" aria-hidden="true"></span><div class="alert-desc"><p>{{ data.error }}</p></div></div>
          <div v-if="current && !conversations.length && !data?.error" class="empty">
            <div class="empty-head">
              <div class="empty-media"><span class="ui-icon" data-icon="bell" aria-hidden="true"></span></div>
              <div class="empty-title">Nada en los últimos 60 días</div>
              <div class="empty-desc">Cuando {{ current.name }} escriba, avisa macOS y la conversación aparece acá.</div>
            </div>
          </div>
          <button v-for="c in conversations" :key="c.threadId" type="button" class="conv" :class="{ unread: c.status === 'unread' }" @click="go(current.id, c.threadId)">
            <span class="people" :title="c.people.join(', ')">{{ c.people.length }}</span>
            <span class="conv-main">
              <span class="conv-top">
                <span class="conv-from">{{ c.names.join(', ') }}</span>
                <span class="conv-time">
                  <i v-if="c.status === 'unread'" class="unread-dot" aria-label="sin ver"></i>
                  <template v-if="c.status === 'replied'"><span class="replied-at" :title="`Respondiste el ${full(c.repliedAt)}`">{{ when(c.repliedAt) }}</span> / </template>
                  <span :class="{ 'is-pending': c.status === 'pending' }" :title="c.status === 'pending' ? 'Por responder' : `Llegó el ${full(c.date)}`">{{ when(c.date) }}</span>
                </span>
              </span>
              <span class="conv-subject">{{ c.subject || '(sin asunto)' }}</span>
              <span class="conv-snippet">{{ c.snippet }}</span>
            </span>
          </button>
        </div>
      </template>
    </main>

    <aside v-show="shown.aux" class="auxiliarybar" aria-label="El desglose de la conversación">
      <div class="rsz rsz-edge-left" v-resize="auxResize"></div>
      <div class="region-head">
        <span>Desglose</span>
        <span v-if="digest" class="count" :title="`armado con ${digest.model} el ${full(digest.at)}`">{{ digest.count }} mensajes</span>
        <button v-if="digestThreadId" type="button" class="region-action" :disabled="digestLoading" title="Volver a armar el desglose" aria-label="Volver a armar el desglose" @click="loadDigest(digestThreadId, true)">
          <span class="ui-icon" data-icon="refresh" aria-hidden="true"></span>
        </button>
      </div>
      <div class="region-body">
        <div v-if="!digestThreadId" class="empty">
          <div class="empty-head">
            <div class="empty-media"><span class="ui-icon" data-icon="detail" aria-hidden="true"></span></div>
            <div class="empty-title">Desglose</div>
            <div class="empty-desc">Al abrir una conversación, acá queda en español: el resumen, en qué está, qué te toca y cada mensaje en puntos.</div>
          </div>
        </div>
        <p v-else-if="digestLoading && !digest" class="none">Armando el desglose con Claude… (unos 20 s la primera vez; después queda guardado)</p>
        <div v-if="digestError" class="alert alert-destructive" role="alert"><span class="ui-icon alert-icon" data-icon="alert" aria-hidden="true"></span><div class="alert-desc"><p>{{ digestError }}</p></div></div>
        <div v-if="digest && digestThreadId" class="digest">
          <p v-if="timelineMode" class="digest-of">De la conversación <b>{{ subjectOf(digestThreadId) || digest.subject }}</b> · tocá el asunto de otra en el chat para ver la suya</p>
          <p class="digest-summary">{{ digest.summary }}</p>
          <dl class="digest-state">
            <dt>En qué está</dt><dd>{{ digest.status }}</dd>
            <dt>Qué sigue</dt><dd>{{ digest.next }}</dd>
          </dl>
          <ol class="turns">
            <li v-for="t in digest.turns" :key="t.id" class="turn" :class="{ mine: t.mine }">
              <div class="turn-head"><b>{{ t.mine ? 'Vos' : senderName(t.from) }}</b><span>{{ full(t.date) }}</span></div>
              <ul><li v-for="(p, i) in t.points" :key="i">{{ p }}</li></ul>
            </li>
          </ol>
          <section class="reply" :class="{ 'is-needed': digest.reply }">
            <div class="reply-head">
              <span>{{ digest.reply ? 'Sugerencia de respuesta' : 'Respuesta' }}</span>
              <div class="region-actions">
                <button v-if="digest.reply" type="button" class="btn btn-ghost btn-xs" @click="copyReply">{{ copied ? 'Copiado' : 'Copiar' }}</button>
                <a class="btn btn-xs" :class="digest.reply ? '' : 'btn-outline'" :href="thread?.threads?.[digestThreadId]?.url || thread?.url || openedConv?.url" target="_blank" rel="noopener" title="Abrir la conversación en Gmail para contestar">Responder en Gmail</a>
              </div>
            </div>
            <p class="reply-why"><b>{{ digest.reply ? 'Conviene responder:' : 'No hace falta responder:' }}</b> {{ digest.replyWhy }}</p>
            <template v-if="digest.reply">
              <pre class="reply-draft">{{ digest.draft }}</pre>
              <p class="hint">Lo que está entre [corchetes] lo completás vos al pegarlo en Gmail.</p>
              <details v-if="digest.draftSpanish" class="reply-es">
                <summary>En español</summary>
                <pre>{{ digest.draftSpanish }}</pre>
              </details>
            </template>
          </section>
          <p v-if="digestLoading" class="hint">Revisando si la conversación cambió…</p>
        </div>
      </div>
    </aside>

    <footer class="statusbar">
      <span v-if="data">{{ data.account || 'sin sesión de Gmail' }} · {{ new Date(data.checkedAt).getFullYear() > 2000 ? `leído a las ${when(data.checkedAt)}` : 'leyendo Gmail…' }} · mira cada {{ data.every }}</span>
      <span v-else>{{ apiError || 'leyendo…' }}</span>
      <span v-if="apiError && data" class="statusbar-item warn-text">{{ apiError }}</span>
      <button type="button" class="statusbar-item" title="Que lea Gmail ya (lee solo cada minuto)" @click="refresh">Leer ahora</button>
      <div class="layout-controls" role="group" aria-label="Tema y regiones visibles">
        <button ref="themeToggle" type="button" class="region-action theme-toggle"><span class="ui-icon" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="!!shown.sidebar" title="Mostrar u ocultar los seguimientos" aria-label="Mostrar u ocultar los seguimientos" @click="toggleSidebar">
          <span class="ui-icon" data-icon="sidebar" aria-hidden="true"></span>
        </button>
        <button type="button" class="region-action" :aria-pressed="!!shown.aux" title="Mostrar u ocultar el desglose" aria-label="Mostrar u ocultar el desglose" @click="toggleAux">
          <span class="ui-icon" data-icon="detail" aria-hidden="true"></span>
        </button>
      </div>
    </footer>
  </div>
</template>
