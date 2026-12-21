<script setup>
/* BANDEJA (por dentro, `correo`): lo que te llega de afuera y te pide algo, sin estar mirando Gmail ni Slack. El sidebar
 * va en secciones: «Correo», los correos de los remitentes que importan (Shopify, VTEX…), y «Slack», tus menciones
 * (`#/slack`, slackStore.js). De un seguimiento de correo: a la izquierda los
 * seguimientos, como la lista de chats de WhatsApp; al centro, TODO lo que se habló con el elegido (todos sus hilos, en
 * orden y en español) como un chat de grupo; a la derecha, el desglose de una conversación y los archivos del chat.
 * Avisa macOS el servidor (correo/server), aunque esto esté cerrado.
 *
 * Sólo lee: «visto» es de esta herramienta, no toca Gmail. La ruta es `#/w/<seguimiento>[/<id de correo o de hilo>]`:
 * el aviso trae el id de un correo (Cockpit lleva el iframe a esa ruta) y el chat baja hasta ese mensaje. */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { vResize, readSize, saveSize, fitRegions, cssSize, bindThemeToggle, confirmDialog, toast } from './workbench.js'
import { slack, startSlack, refreshSlack, markSlackRead, isSlackUnread, slackHtml } from './slackStore.js'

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
  sendBadge()
}
// El numerito de Cockpit: los correos sin ver más las menciones de Slack sin leer.
function sendBadge() { toCockpit({ type: 'badge', count: (data.value?.unread || 0) + (slack.unread || 0) }) }
watch(() => slack.unread, sendBadge)
async function load() {
  try { take(await api('/api/overview')) } catch { apiError.value = 'No contesta la API. ¿Está arriba? (make correo, o make correo-install para que corra de fondo)' }
}

// La ruta: #/w/<seguimiento>[/<correo>], o #/slack.
const slackOpen = ref(false)
function readRoute() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent)
  slackOpen.value = parts[0] === 'slack'
  watchId.value = parts[0] === 'w' ? parts[1] || '' : ''
  messageId.value = parts[0] === 'w' ? parts[2] || '' : ''
}
function goSlack() { if (location.hash !== '#/slack') location.hash = '#/slack'; else readRoute() }
function go(w, m = '') {
  const hash = `#/w/${encodeURIComponent(w)}${m ? `/${encodeURIComponent(m)}` : ''}`
  if (location.hash !== hash) location.hash = hash
  else readRoute()
}

const watches = computed(() => data.value?.watches || [])
const current = computed(() => watches.value.find((w) => w.id === watchId.value) || watches.value[0] || null)
const allMessages = computed(() => current.value?.messages || [])
// EL CHAT del seguimiento: todos sus hilos juntos y en orden (server/chat_api.go, GET /api/timeline). Es la única vista:
// la lista de conversaciones y la conversación sola se sacaron el 2026-12-10 (Miguel: «yo quiero ver solo el chat»).
const chatKey = computed(() => (slackOpen.value ? '' : current.value?.id || ''))
const thread = ref(null)     // { key, messages: [ChatMessage], pending: [ids], threads: {id: {subject, url, count}} }
const openError = ref('')
const threadLoading = ref(false)
const translating = ref(false)
const translateError = ref('')
const chatBody = ref(null)
const chatURL = (key) => `/api/timeline/${encodeURIComponent(key)}`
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
    if (fresh) { if (!focusMessage()) scrollToEnd() }
    // Entrar da por vistos los correos del seguimiento.
    const unseen = allMessages.value.filter((m) => m.status === 'unread').map((m) => m.id)
    if (unseen.length) take(await api('/api/read', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids: unseen }) }))
    if (t.pending?.length) translateChat(key)
    // Si hay conversaciones desglosándose de fondo (para saber qué espera algo tuyo), se vuelve a pedir al rato.
    clearTimeout(digestPoll)
    if (t.digesting) digestPoll = setTimeout(() => { if (chatKey.value === key) loadChat(key) }, 20_000)
  } catch (e) { openError.value = e.message } finally { threadLoading.value = false }
}
let digestPoll = null
// Tocar un mensaje (no un enlace ni un botón, ni al seleccionar texto) lleva el desglose de su conversación a la derecha.
function pickThread(m, ev) {
  if (ev.target.closest('a, button') || String(window.getSelection?.() || '')) return
  digestPick.value = m.threadId
  auxTab.value = 'digest'
}

// LO QUE ESPERA ALGO TUYO: los mensajes de ellos que te piden algo y nadie contestó (lo juzga el desglose; server/
// chat_api.go). Van con el borde naranja; el contador de la subbanda lleva de uno en uno, y «Ya está» los apaga.
const waiting = computed(() => chatMessages.value.filter((m) => m.attention))
let waitingAt = -1
function nextWaiting() {
  const list = waiting.value
  if (!list.length) return
  waitingAt = (waitingAt + 1) % list.length
  goToMessage(list[waitingAt].id)
}
async function settle(m) {
  await noReply([m.id])
  if (chatKey.value) loadChat(chatKey.value)
}
// Lo que falte traducir se traduce al entrar (lo nuevo ya llega traducido de fondo); mientras, se ve el original.
async function translateChat(key) {
  translating.value = true
  try {
    const t = await api(`${chatURL(key)}/translate`, { method: 'POST' })
    if (chatKey.value === key) { thread.value = { ...t, key }; translateError.value = t.translateError || '' }
  } catch (e) { if (chatKey.value === key) translateError.value = e.message } finally { if (chatKey.value === key) translating.value = false }
}
// Se vuelve a pedir si cambia el seguimiento o si llegó otro mensaje.
watch(() => [chatKey.value, allMessages.value.length], ([key]) => loadChat(key))
function scrollToEnd() { requestAnimationFrame(() => { const el = chatBody.value; if (el) el.scrollTop = el.scrollHeight }) }
// El aviso de macOS trae el id de un correo (o de un hilo): el chat baja hasta ese mensaje y su desglose va a la derecha.
function focusMessage() {
  const id = messageId.value
  if (!id || !thread.value) return false
  const list = thread.value.messages || []
  const m = list.find((x) => x.id === id) || [...list].reverse().find((x) => x.threadId === id)
  if (!m) return false
  digestPick.value = m.threadId
  requestAnimationFrame(() => goToMessage(m.id))
  return true
}
watch(messageId, () => focusMessage())

// COMO UN CHAT: ellos a la izquierda, vos a la derecha, en español. «T» en la barra pasa todo al original.
const original = ref(readSize('correo.original', 0) === 1)
watch(chatKey, () => { translating.value = false; digestPick.value = ''; preview.value = null })
function toggleOriginal() { original.value = !original.value; saveSize('correo.original', original.value ? 1 : 0) }
const isPending = (m) => !!thread.value?.pending?.includes(m.id)
function showsOriginal(m) { return !m.spanish || original.value }
// «Leer más», como WhatsApp: un mensaje largo (un aviso de Shopify ocupa pantallas) se ve cortado hasta tocarlo. El
// último se ve entero: es el que se viene a leer.
const LONG = 900
const opened = ref({})
watch(chatKey, () => { opened.value = {} })
function isClamped(m) {
  if (opened.value[m.id] || (shownText(m) || '').length <= LONG) return false
  return chatMessages.value.indexOf(m) < chatMessages.value.length - 1
}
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
// Los renglones del chat: separador de día y los mensajes seguidos de la misma persona en el mismo hilo, con menos de
// 10 minutos entre uno y otro, juntos (el nombre sólo en el primero), como en WhatsApp. Sin el asunto de cada hilo: era
// ruido (Miguel, 2026-12-10); el de un mensaje se ve al tocarlo, en el desglose de la derecha.
const GROUP_GAP = 10 * 60 * 1000
const items = computed(() => {
  const out = []
  let day = ''
  let prev = null
  for (const m of chatMessages.value) {
    const d = new Date(m.date).toDateString()
    if (d !== day) { out.push({ kind: 'day', key: `d-${d}`, label: dayLabel(m.date) }); day = d; prev = null }
    const grouped = !!prev && prev.threadId === m.threadId && prev.mine === m.mine && prev.name === m.name && !m.forwarded && new Date(m.date) - new Date(prev.date) < GROUP_GAP
    out.push({ kind: 'msg', key: m.id, m, grouped })
    prev = m
  }
  return out
})
const subjectOf = (id) => thread.value?.threads?.[id]?.subject || ''
// El estado de cada mensaje tuyo: enviado y, si después escribieron ellos, «contestaron».
function msgState(m) {
  const list = chatMessages.value
  if (m.mine) {
    const i = list.indexOf(m)
    return list.slice(i + 1).some((x) => !x.mine) ? { label: 'Contestaron', tone: 'replied', icon: '✓✓' } : { label: 'Enviado', tone: 'sent', icon: '✓' }
  }
  // De ellos no se dice nada: lo que espera algo tuyo ya lo dice el borde naranja (menos ruido que una etiqueta en cada
  // burbuja; Miguel, 2026-12-10).
  return null
}
// UN COLOR POR PERSONA, como los agentes en el chat del equipo (chat/src/App.vue, AGENT_COLORS): los mismos ocho y la
// inicial en la misma tinta oscura (de 4,64:1 a 7,40:1 en los ocho). Cada nombre tiene su color fijo; dentro de un
// chat, dos personas no comparten color: en orden de nombre, la que choca toma el siguiente libre.
const PERSON_COLORS = ['#e8735a', '#d99a2b', '#4fae6e', '#2fa3c4', '#5b7fe6', '#9a68dd', '#cf5aa8', '#3fb3a3']
function baseColor(name) {
  let h = 0
  for (const ch of String(name || '')) h = (h * 31 + ch.codePointAt(0)) >>> 0
  return h % PERSON_COLORS.length
}
const chatColors = computed(() => {
  const names = [...new Set(chatMessages.value.filter((m) => !m.mine).map((m) => m.name))].sort()
  const used = new Set()
  const out = {}
  for (const n of names) {
    let i = baseColor(n)
    for (let k = 0; k < PERSON_COLORS.length && used.has(i); k++) i = (i + 1) % PERSON_COLORS.length
    used.add(i)
    out[n] = PERSON_COLORS[i]
  }
  return out
})
const colorOf = (name) => chatColors.value[name] || PERSON_COLORS[baseColor(name)]
// El color de quien escribió un mensaje, como variable de CSS (--who): la inicial, el nombre y el filo de su cita.
const whoStyle = (m) => (m.mine ? null : { '--who': colorOf(m.name) })

// «Respondiendo a…»: la cita corta del mensaje al que contesta; tocarla lleva a ese mensaje.
function quoteOf(m) {
  const t = m.replyTo && byId.value[m.replyTo]
  if (!t) return null
  const text = cleanText(shownText(t)).replace(/[*_`]+/g, '').replace(/\s+/g, ' ').trim()
  return { id: t.id, name: t.mine ? 'Vos' : t.name, mine: t.mine, style: whoStyle(t), text: text.length > 140 ? `${text.slice(0, 140)}…` : text }
}
const flash = ref('')
function goToMessage(id) {
  const el = document.getElementById(`msg-${id}`)
  if (!el) return
  el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  flash.value = id
  setTimeout(() => { if (flash.value === id) flash.value = '' }, 1600)
}

// El texto de una burbuja a HTML, sin confiar en nada: se escapa todo y después se agregan sólo las negritas (**…**) y
// las URLs escritas a la vista, cortas (el dominio). Los enlaces de Gmail y Zendesk (las marcas ⟦n⟧) no se pintan: el
// chat queda limpio y van todos a la pestaña «Archivos».
const escapeHTML = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const shortURL = (u) => { try { const x = new URL(u); return x.hostname.replace(/^www\./, '') + (x.pathname.length > 1 ? '/…' : '') } catch { return u } }
const cleanText = (t) => (t || '').replace(/[ \t]*⟦\d+⟧/g, '').replace(/ +([.,;:])/g, '$1').replace(/([.,;:])[.,;:]+/g, '$1').replace(/\(\s*\)/g, '')
function render(m) {
  let html = escapeHTML(cleanText(shownText(m)))
  html = html.replace(/https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)]/g, (u) => `<a href="${u}" target="_blank" rel="noopener noreferrer" title="${u}">${escapeHTML(shortURL(u.replace(/&amp;/g, '&')))}</a>`)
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
const isImage = (a) => a.mimeType?.startsWith('image/') && !/svg/.test(a.mimeType)
const canPreview = (a) => isImage(a) || a.mimeType === 'application/pdf' || a.mimeType?.startsWith('text/plain')

// LA PESTAÑA «ARCHIVOS» del panel derecho: todo lo que se mandó en el chat (imágenes en miniatura, archivos y enlaces),
// lo más nuevo arriba. Tocar una imagen, un PDF o un texto lo abre ahí mismo; lo demás se baja.
const auxTab = ref(readSize('correo.aux-tab', 0) === 1 ? 'files' : 'digest')
watch(auxTab, (t) => saveSize('correo.aux-tab', t === 'files' ? 1 : 0))
const chatFiles = computed(() => {
  const out = []
  for (const m of chatMessages.value) (m.attachments || []).forEach((a, i) => out.push({ key: `${m.id}-${i}`, a, m, url: attachURL(m, i), down: attachURL(m, i, true) }))
  return out.reverse()
})
const chatImages = computed(() => chatFiles.value.filter((f) => isImage(f.a)))
const chatDocs = computed(() => chatFiles.value.filter((f) => !isImage(f.a)))
// Cada enlace con su nombre: el texto que lo acompaña en el mensaje («Acceder al Panel de Socios ⟦1⟧»), porque la
// dirección de un correo de Shopify es un redireccionador que no dice nada. Sin texto, el dominio.
function linkLabel(m, n) {
  const text = shownText(m) || ''
  const i = text.indexOf(`⟦${n}⟧`)
  if (i < 0) return ''
  let before = text.slice(0, i).split('\n').pop().replace(/⟦\d+⟧/g, '').replace(/[*_`]+/g, '')
  before = before.split(/[.!?:]\s+|\s[-–—]\s/).pop().replace(/^[\s\-–•·(]+|[\s(]+$/g, '').trim()
  return before
}
const chatLinks = computed(() => {
  const seen = new Set()
  const out = []
  for (const m of [...chatMessages.value].reverse()) {
    (m.links || []).forEach((u, i) => {
      if (!/^https?:\/\//.test(u) || seen.has(u)) return
      seen.add(u)
      let host = u
      try { host = new URL(u).hostname.replace(/^www\./, '') } catch { /* tal cual */ }
      const label = linkLabel(m, i + 1)
      if (!label) return // un logo o un ícono del pie: nada que leer
      if (seen.has(`${label}|${m.threadId}`)) return
      seen.add(`${label}|${m.threadId}`)
      out.push({ u, host, label, m })
    })
  }
  return out
})
const preview = ref(null) // { url, down, a, m } el archivo abierto en el panel
function openFile(f) {
  if (!canPreview(f.a)) { window.open(f.down, '_blank'); return }
  preview.value = f
  auxTab.value = 'files'
  if (!shown.value.aux) toggleAux()
}
const fileFrom = (m) => `${m.mine ? 'Vos' : m.name} · ${new Date(m.date).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}`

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
const digestThreadId = computed(() => digestPick.value || chatMessages.value.at(-1)?.threadId || '')
watch(() => [digestThreadId.value, thread.value?.threads?.[digestThreadId.value]?.count], ([id]) => loadDigest(id))
// El estado de la conversación del desglose (por responder, no hace falta…) y sus correos, para «No hace falta responder».
const digestConv = computed(() => {
  const msgs = allMessages.value.filter((m) => m.threadId === digestThreadId.value).sort((a, b) => new Date(b.date) - new Date(a.date))
  if (!msgs.length) return null
  const status = msgs.some((m) => m.status === 'unread') ? 'unread' : msgs[0].status
  return { status, ids: msgs.map((m) => m.id) }
})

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

// LA LISTA DE LA IZQUIERDA, como la de WhatsApp: la inicial (un color fijo por nombre, colorOf), lo último que se dijo y, al
// pasar el mouse, de qué trata cada conversación.
function initialOf(name) { return (name || '?').replace(/^[^\p{L}\p{N}]+/u, '').charAt(0).toUpperCase() || '?' }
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

// ── SLACK: tus menciones, como un chat (server/slack.go) ──
// Los canales sirven de filtro, arriba del chat; las seguidas de la misma persona en el mismo canal se pegan.
const slackFilter = ref('')
const slackChannels = computed(() => {
  const by = new Map()
  for (const m of slack.mentions) {
    const c = by.get(m.channelId) || { id: m.channelId, name: m.channel, kind: m.kind, unread: 0, last: '' }
    if (isSlackUnread(m)) c.unread++
    c.last = m.ts
    by.set(m.channelId, c)
  }
  return [...by.values()].sort((a, b) => Number(b.last) - Number(a.last))
})
const slackLast = computed(() => slack.mentions[slack.mentions.length - 1] || null)
const slackWhere = (m) => (m.kind === 'im' ? `directo con ${m.channel}` : m.channel)
const slackItems = computed(() => {
  const out = []
  let day = ''
  let prev = null
  for (const m of slack.mentions) {
    if (slackFilter.value && m.channelId !== slackFilter.value) continue
    const d = new Date(m.time).toDateString()
    if (d !== day) { out.push({ kind: 'day', key: `d-${d}`, label: dayLabel(m.time) }); day = d; prev = null }
    const grouped = !!prev && prev.author === m.author && prev.channelId === m.channelId && new Date(m.time) - new Date(prev.time) < GROUP_GAP
    out.push({ kind: 'msg', key: m.id, m, grouped, unread: isSlackUnread(m) })
    prev = m
  }
  return out
})
const slackBody = ref(null)
// Al mirarla (la pestaña a la vista), lo que hay queda leído y el chat baja a lo último.
function seeSlack() {
  if (!slackOpen.value) return
  requestAnimationFrame(() => { const el = slackBody.value; if (el) el.scrollTop = el.scrollHeight })
  if (!document.hidden) markSlackRead()
}
watch(slackOpen, (open) => { if (open) { slackFilter.value = ''; seeSlack() } })
watch(() => slack.mentions.length, seeSlack)
watch(slackFilter, seeSlack)

// ── las regiones, con el contrato de la base ──
const viewportW = ref(window.innerWidth)
const sidebarOpen = ref(readSize('correo.sidebar-open', 1) !== 0)
const sidebarW = ref(readSize('correo.sidebar-w2', 240))
const auxOpen = ref(readSize('correo.aux-open', 1) !== 0)
const auxW = ref(readSize('correo.aux-w', 380))
const shown = computed(() => {
  const min = cssSize('--sidebar-min', 240)
  const [aux, sidebar] = fitRegions(viewportW.value - cssSize('--editor-min', 360), [
    { size: auxOpen.value && !slackOpen.value ? auxW.value : 0, min }, // Slack no tiene desglose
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
const onVisibility = () => { if (!document.hidden) { load(); seeSlack() } }

const themeToggle = ref(null)
let themeBinding = null
onMounted(() => {
  window.addEventListener('resize', onWindowResize)
  window.addEventListener('hashchange', readRoute)
  document.addEventListener('visibilitychange', onVisibility)
  if (themeToggle.value) themeBinding = bindThemeToggle(themeToggle.value)
  readRoute()
  load().then(schedule)
  startSlack()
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
    <aside v-show="shown.sidebar" class="sidebar" aria-label="Bandeja">
      <div class="rsz rsz-edge-right" v-resize="sidebarResize"></div>
      <div class="region-head">
        <span>Bandeja</span>
      </div>
      <div class="region-body">
        <!-- CORREO: los seguimientos de Gmail. -->
        <div class="region-head group side-group">
          <span>Correo</span>
          <span v-if="data?.unread" class="count">{{ data.unread }}</span>
          <div class="region-actions">
            <button type="button" class="region-action" :aria-pressed="adding" title="Seguir otro remitente" aria-label="Seguir otro remitente" @click="adding = !adding">
              <span class="ui-icon" data-icon="plus" aria-hidden="true"></span>
            </button>
          </div>
        </div>
        <form v-if="adding" class="add" @submit.prevent="addWatch">
          <input v-model="form.name" class="input" placeholder="Nombre (Soporte de Shopify)" aria-label="Nombre del seguimiento" />
          <input v-model="form.query" class="input" placeholder="from:support@shopify.com" aria-label="Búsqueda de Gmail" />
          <p class="hint">La misma búsqueda que en Gmail: <code>from:</code>, <code>subject:</code>, <code>OR</code>…</p>
          <p v-if="formError" class="hint warn-text">{{ formError }}</p>
          <button type="submit" class="btn">Seguir</button>
        </form>
        <!-- Como la lista de chats de WhatsApp: la inicial, el nombre, lo último que se dijo y la hora. Al pasar el mouse,
             una tarjeta dice de qué trata cada conversación (del desglose guardado). -->
        <button v-for="w in watches" :key="w.id" type="button" class="chat-row" :class="{ on: !slackOpen && current?.id === w.id, unread: w.unread }"
          @click="go(w.id)" @mouseenter="showCard(w, $event)" @mouseleave="hideCard" @focus="showCard(w, $event)" @blur="hideCard">
          <span class="avatar" :style="{ '--who': colorOf(w.name) }" aria-hidden="true">{{ initialOf(w.name) }}</span>
          <span class="chat-row-main">
            <span class="chat-row-top">
              <b class="chat-row-name">{{ w.name }}</b>
              <span v-if="lastOf(w)" class="chat-row-time" :class="{ 'is-pending': w.attention }">{{ when(lastOf(w).date) }}</span>
            </span>
            <span class="chat-row-bottom">
              <span class="chat-row-preview">{{ previewOf(w) }}</span>
              <b v-if="w.unread" class="badge-count" :title="`${w.unread} sin ver`">{{ w.unread }}</b>
              <i v-else-if="w.attention" class="pending-dot" :title="`${w.attention} ${w.attention === 1 ? 'espera' : 'esperan'} tu respuesta`"></i>
            </span>
          </span>
        </button>
        <p v-if="data && !watches.length" class="none">Sin seguimientos: agregá uno con +.</p>

        <!-- SLACK: tus menciones (server/slack.go). Sólo lectura: se contesta en Slack. -->
        <div class="region-head group side-group">
          <span>Slack</span>
          <span v-if="slack.unread" class="count">{{ slack.unread }}</span>
          <div class="region-actions">
            <button type="button" class="region-action" :disabled="slack.busy" title="Buscar menciones ya (busca sola cada 2 minutos)" aria-label="Buscar menciones ya" @click="refreshSlack()">
              <span class="ui-icon" data-icon="refresh" aria-hidden="true"></span>
            </button>
          </div>
        </div>
        <button type="button" class="chat-row" :class="{ on: slackOpen, unread: slack.unread }" @click="goSlack">
          <span class="avatar avatar-slack" aria-hidden="true">@</span>
          <span class="chat-row-main">
            <span class="chat-row-top">
              <b class="chat-row-name">Menciones</b>
              <span v-if="slackLast" class="chat-row-time">{{ when(slackLast.time) }}</span>
            </span>
            <span class="chat-row-bottom">
              <span class="chat-row-preview" :class="{ 'warn-text': slack.needsScope || !slack.configured }">{{
                slack.needsScope ? `falta el permiso ${slack.needsScope}` : !slack.configured ? 'falta el token de Slack'
                : slackLast ? `${slackLast.author} en ${slackWhere(slackLast)}: ${slackLast.text}`
                : slack.loaded ? 'nadie te mencionó todavía' : 'buscando…' }}</span>
              <b v-if="slack.unread" class="badge-count" :title="`${slack.unread} sin leer`">{{ slack.unread }}</b>
            </span>
          </span>
        </button>
        <div v-if="card" class="hover-card" role="tooltip" :style="{ top: `${card.top}px`, left: `${card.left}px` }">
          <div class="hover-card-head"><span class="avatar" :style="{ '--who': colorOf(card.w.name) }" aria-hidden="true">{{ initialOf(card.w.name) }}</span><b>{{ card.w.name }}</b><span>{{ convCount(card.w) }} {{ convCount(card.w) === 1 ? 'conversación' : 'conversaciones' }}</span></div>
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
      <!-- SLACK: tus menciones como un chat; los canales, de filtro en la subbanda. -->
      <template v-if="slackOpen">
        <div class="region-head">
          <span class="avatar head-avatar avatar-slack" aria-hidden="true">@</span>
          <span class="head-title">Menciones en Slack</span>
          <div class="region-actions">
            <button type="button" class="region-action" :disabled="slack.busy" title="Buscar menciones ya" aria-label="Buscar menciones ya" @click="refreshSlack()">
              <span class="ui-icon" data-icon="refresh" aria-hidden="true"></span>
            </button>
            <a v-if="slack.teamUrl" class="region-action" :href="slack.teamUrl" target="_blank" rel="noopener" title="Abrir Slack" aria-label="Abrir Slack">
              <span class="ui-icon" data-icon="external" aria-hidden="true"></span>
            </a>
          </div>
        </div>
        <div class="subband slack-filters">
          <button type="button" class="chip" :class="{ on: !slackFilter }" @click="slackFilter = ''">Todas · {{ slack.mentions.length }}</button>
          <button v-for="c in slackChannels" :key="c.id" type="button" class="chip" :class="{ on: slackFilter === c.id }"
                  @click="slackFilter = slackFilter === c.id ? '' : c.id">{{ c.name }}<b v-if="c.unread" class="chip-count">{{ c.unread }}</b></button>
        </div>
        <div ref="slackBody" class="region-body chat-body">
          <div v-if="slack.needsScope" class="alert alert-destructive" role="alert"><span class="ui-icon alert-icon" data-icon="alert" aria-hidden="true"></span><div class="alert-desc"><p>Tu token de Slack (<code>SLACK_USER_TOKEN</code> en <code>connectors/.env</code>) no puede buscar: le falta el permiso <b>{{ slack.needsScope }}</b>. Se agrega en la app de Slack, <b>OAuth &amp; Permissions → User Token Scopes</b>, y se reinstala.</p></div></div>
          <div v-else-if="!slack.configured" class="alert alert-destructive" role="alert"><span class="ui-icon alert-icon" data-icon="alert" aria-hidden="true"></span><div class="alert-desc"><p>Falta <code>SLACK_USER_TOKEN</code> (un token de usuario, <code>xoxp-…</code>, con el permiso <b>search:read</b>) en <code>connectors/.env</code>.</p></div></div>
          <div v-else-if="slack.error || slack.requestError" class="alert alert-destructive" role="alert"><span class="ui-icon alert-icon" data-icon="alert" aria-hidden="true"></span><div class="alert-desc"><p>{{ slack.error || `No contesta la API: ${slack.requestError}` }}</p></div></div>
          <div v-if="slack.loaded && !slackItems.length" class="empty">
            <div class="empty-head">
              <div class="empty-media"><span class="ui-icon" data-icon="bell" aria-hidden="true"></span></div>
              <div class="empty-title">Nadie te mencionó todavía</div>
              <div class="empty-desc">Cada mensaje de Slack que te nombre, en cualquier canal o directo, aparece acá. Se busca cada 2 minutos.</div>
            </div>
          </div>
          <ol class="chat">
            <template v-for="it in slackItems" :key="it.key">
              <li v-if="it.kind === 'day'" class="chat-day"><span>{{ it.label }}</span></li>
              <li v-else class="bubble-row" :class="{ grouped: it.grouped, 'slack-unread': it.unread }">
                <span class="avatar bubble-avatar" :class="{ blank: it.grouped }" :style="it.grouped || it.m.avatar ? null : { '--who': colorOf(it.m.author) }" :title="it.grouped ? '' : it.m.author" aria-hidden="true">
                  <template v-if="!it.grouped"><img v-if="it.m.avatar" class="avatar-img" :src="it.m.avatar" alt="" referrerpolicy="no-referrer"><template v-else>{{ initialOf(it.m.author) }}</template></template>
                </span>
                <article class="bubble">
                  <div v-if="!it.grouped" class="bubble-name" :style="{ '--who': colorOf(it.m.author) }">{{ it.m.author }} <span class="slack-where">· {{ slackWhere(it.m) }}</span></div>
                  <div class="bubble-text slack-text" v-html="slackHtml(it.m.text)"></div>
                  <div class="bubble-foot">
                    <a v-if="it.m.permalink" class="slack-open" :href="it.m.permalink" target="_blank" rel="noopener">Abrir en Slack</a>
                    <span class="bubble-time" :title="full(it.m.time)">{{ hhmm(it.m.time) }}</span>
                  </div>
                </article>
              </li>
            </template>
          </ol>
        </div>
      </template>

      <!-- El chat: todo lo que se habló con el seguimiento, de todas sus conversaciones, en orden. -->
      <template v-else-if="current">
        <div class="region-head">
          <span class="avatar head-avatar" :style="{ '--who': colorOf(current.name) }" aria-hidden="true">{{ initialOf(current.name) }}</span>
          <span class="head-title" :title="current.query">{{ current.name }}</span>
          <div class="region-actions">
          <button v-if="chatMessages.some((m) => m.spanish)" type="button" class="region-action" :aria-pressed="original" :title="original ? 'Ver en español' : 'Ver el original'" :aria-label="original ? 'Ver en español' : 'Ver el original'" @click="toggleOriginal">
            <span class="ui-icon" data-icon="text" aria-hidden="true"></span>
          </button>
          <button v-if="current.unread" type="button" class="region-action" title="Marcar todo como visto" aria-label="Marcar todo como visto" @click="markAll">
            <span class="ui-icon" data-icon="check" aria-hidden="true"></span>
          </button>
          <button type="button" class="region-action" title="Dejar de seguir" aria-label="Dejar de seguir" @click="removeWatch(current)">
            <span class="ui-icon" data-icon="trash" aria-hidden="true"></span>
          </button>
          </div>
        </div>
        <div class="subband">
          <span class="grow">
            <template v-if="thread?.threads">{{ Object.keys(thread.threads).length }} {{ Object.keys(thread.threads).length === 1 ? 'conversación' : 'conversaciones' }} · {{ chatMessages.length }} mensajes</template>
            <template v-if="waiting.length"> · <button type="button" class="waiting-link" title="Ir al siguiente que espera tu respuesta" @click="nextWaiting">{{ waiting.length }} {{ waiting.length === 1 ? 'espera' : 'esperan' }} tu respuesta</button></template>
            <template v-else-if="thread?.digesting"> · <span class="hint-inline">revisando qué espera tu respuesta…</span></template>
          </span>
          <span v-if="translating" class="translating" :title="`Con ${thread?.translateWith}; queda guardado por mensaje`">Traduciendo {{ thread?.pending?.length }} {{ thread?.pending?.length === 1 ? 'mensaje' : 'mensajes' }}…</span>
        </div>
        <div ref="chatBody" class="region-body chat-body">
          <div v-if="openError" class="alert alert-destructive" role="alert"><span class="ui-icon alert-icon" data-icon="alert" aria-hidden="true"></span><div class="alert-desc"><p>{{ openError }}</p></div></div>
          <div v-if="translateError" class="alert alert-destructive" role="alert"><span class="ui-icon alert-icon" data-icon="alert" aria-hidden="true"></span><div class="alert-desc"><p>No se pudo traducir todo: {{ translateError }}. Lo que falta se ve en el original.</p></div></div>
          <div v-if="data?.error" class="alert alert-destructive" role="alert"><span class="ui-icon alert-icon" data-icon="alert" aria-hidden="true"></span><div class="alert-desc"><p>{{ data.error }}</p></div></div>
          <p v-if="threadLoading" class="none">Abriendo el chat…</p>
          <div v-if="thread && !chatMessages.length" class="empty">
            <div class="empty-head">
              <div class="empty-media"><span class="ui-icon" data-icon="bell" aria-hidden="true"></span></div>
              <div class="empty-title">Nada en los últimos 60 días</div>
              <div class="empty-desc">Cuando {{ current.name }} escriba, avisa macOS y aparece acá.</div>
            </div>
          </div>
          <ol v-if="thread" class="chat">
            <template v-for="it in items" :key="it.key">
              <li v-if="it.kind === 'day'" class="chat-day"><span>{{ it.label }}</span></li>
              <li v-else :id="`msg-${it.m.id}`" class="bubble-row" :class="{ mine: it.m.mine, flash: flash === it.m.id, grouped: it.grouped, waiting: it.m.attention }">
                <!-- La inicial de quien escribe, como en los grupos de WhatsApp: sólo de ellos y en el primero de una tanda. -->
                <span v-if="!it.m.mine" class="avatar bubble-avatar" :class="{ blank: it.grouped }" :style="whoStyle(it.m)" :title="it.grouped ? '' : `${it.m.name} · ${it.m.address}`" aria-hidden="true">{{ it.grouped ? '' : initialOf(it.m.name) }}</span>
                <article class="bubble" :title="it.m.attention || null" @click="pickThread(it.m, $event)">
                  <div v-if="it.m.forwarded" class="bubble-forward" :title="`Lo reenvió ${it.m.forwarded.byFull}`">
                    <span class="ui-icon" data-icon="reply" aria-hidden="true"></span>Reenviado por {{ it.m.forwarded.by }}<template v-if="it.m.forwarded.note"> · «{{ it.m.forwarded.note }}»</template>
                  </div>
                  <div v-if="!it.m.mine && !it.grouped" class="bubble-name" :style="whoStyle(it.m)" :title="it.m.address">{{ it.m.name }}</div>
                  <button v-if="quoteOf(it.m)" type="button" class="bubble-quote" :class="{ 'is-me': quoteOf(it.m).mine }" :style="quoteOf(it.m).style" title="Ir al mensaje al que responde" @click="goToMessage(quoteOf(it.m).id)">
                    <b>Respondiendo a {{ quoteOf(it.m).name }}</b>
                    <span>{{ quoteOf(it.m).text }}</span>
                  </button>
                  <div class="bubble-text" :class="{ clamped: isClamped(it.m) }" v-html="render(it.m)"></div>
                  <button v-if="isClamped(it.m)" type="button" class="read-more" @click="opened = { ...opened, [it.m.id]: true }">Leer más</button>
                  <!-- Los adjuntos: las imágenes en miniatura, lo demás como ficha; tocarlos los abre en el panel derecho. -->
                  <div v-if="it.m.attachments?.some(isImage)" class="thumbs">
                    <template v-for="(a, i) in it.m.attachments" :key="i">
                      <button v-if="isImage(a)" type="button" class="thumb" :title="a.filename" @click="openFile({ a, m: it.m, url: attachURL(it.m, i), down: attachURL(it.m, i, true) })">
                        <img :src="attachURL(it.m, i)" :alt="a.filename" loading="lazy">
                      </button>
                    </template>
                  </div>
                  <ul v-if="it.m.attachments?.some((a) => !isImage(a))" class="files">
                    <template v-for="(a, i) in it.m.attachments" :key="i">
                    <li v-if="!isImage(a)" class="file">
                      <button type="button" class="file-open" :title="canPreview(a) ? `Ver ${a.filename}` : `Bajar ${a.filename}`" @click="openFile({ a, m: it.m, url: attachURL(it.m, i), down: attachURL(it.m, i, true) })">
                        <span class="ui-icon" data-icon="attach" aria-hidden="true"></span>
                        <span class="file-main"><span class="file-name">{{ a.filename }}</span><span class="file-meta">{{ fileKind(a) }}<template v-if="a.size"> · {{ fileSize(a.size) }}</template></span></span>
                      </button>
                    </li>
                    </template>
                  </ul>
                  <div class="bubble-foot">
                    <span v-if="isPending(it.m) && translating" class="bubble-lang">traduciendo…</span>
                    <button v-if="it.m.attention" type="button" class="settle" title="Ya lo atendiste (o no hace falta): deja de esperar tu respuesta" @click="settle(it.m)">Ya está</button>
                    <span class="bubble-time" :title="full(it.m.date)">{{ hhmm(it.m.date) }}</span>
                    <span v-if="msgState(it.m)" class="bubble-state" :class="`is-${msgState(it.m).tone}`" :title="msgState(it.m).label">{{ msgState(it.m).icon || msgState(it.m).label }}</span>
                  </div>
                </article>
              </li>
            </template>
          </ol>
        </div>
      </template>

      <div v-else class="region-body">
        <div class="empty">
          <div class="empty-head">
            <div class="empty-media"><span class="ui-icon" data-icon="bell" aria-hidden="true"></span></div>
            <div class="empty-title">Sin seguimientos</div>
            <div class="empty-desc">Agregá uno con + a la izquierda: un nombre y una búsqueda de Gmail.</div>
          </div>
        </div>
      </div>
    </main>

    <aside v-show="shown.aux && !slackOpen" class="auxiliarybar" aria-label="El desglose y los archivos del chat">
      <div class="rsz rsz-edge-left" v-resize="auxResize"></div>
      <nav class="tabs" role="tablist">
        <button type="button" class="tab" role="tab" :aria-selected="auxTab === 'digest'" @click="auxTab = 'digest'">Desglose</button>
        <button type="button" class="tab" role="tab" :aria-selected="auxTab === 'files'" @click="auxTab = 'files'">Archivos <span v-if="chatFiles.length + chatLinks.length" class="count">{{ chatFiles.length + chatLinks.length }}</span></button>
        <div class="region-actions">
        <button v-if="auxTab === 'digest' && digestThreadId" type="button" class="region-action" :disabled="digestLoading" title="Volver a armar el desglose" aria-label="Volver a armar el desglose" @click="loadDigest(digestThreadId, true)">
          <span class="ui-icon" data-icon="refresh" aria-hidden="true"></span>
        </button>
        <a v-if="auxTab === 'files' && preview" class="region-action" :href="preview.down" :title="`Bajar ${preview.a.filename}`" :aria-label="`Bajar ${preview.a.filename}`"><span class="ui-icon" data-icon="download" aria-hidden="true"></span></a>
        <button v-if="auxTab === 'files' && preview" type="button" class="region-action" title="Volver a los archivos" aria-label="Volver a los archivos" @click="preview = null"><span class="ui-icon" data-icon="close" aria-hidden="true"></span></button>
        </div>
      </nav>
      <div v-show="auxTab === 'digest'" class="region-body">
        <div v-if="!digestThreadId" class="empty">
          <div class="empty-head">
            <div class="empty-media"><span class="ui-icon" data-icon="detail" aria-hidden="true"></span></div>
            <div class="empty-title">Desglose</div>
            <div class="empty-desc">Tocá un mensaje en el chat: acá queda en español el resumen, en qué está, qué te toca y cada mensaje en puntos.</div>
          </div>
        </div>
        <p v-else-if="digestLoading && !digest" class="none">Armando el desglose con Claude… (unos 20 s la primera vez; después queda guardado)</p>
        <div v-if="digestError" class="alert alert-destructive" role="alert"><span class="ui-icon alert-icon" data-icon="alert" aria-hidden="true"></span><div class="alert-desc"><p>{{ digestError }}</p></div></div>
        <div v-if="digest && digestThreadId" class="digest">
          <p class="digest-of">De la conversación <b>{{ subjectOf(digestThreadId) || digest.subject }}</b> · tocá un mensaje de otra en el chat para ver la suya</p>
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
                <a class="btn btn-xs" :class="digest.reply ? '' : 'btn-outline'" :href="thread?.threads?.[digestThreadId]?.url" target="_blank" rel="noopener" title="Abrir la conversación en Gmail para contestar">Responder en Gmail</a>
              </div>
            </div>
            <p class="reply-why"><b>{{ digest.reply ? 'Conviene responder:' : 'No hace falta responder:' }}</b> {{ digest.replyWhy }}</p>
            <p v-if="digestConv && digestConv.status !== 'replied'" class="hint">
              <button v-if="digestConv.status === 'pending' || digestConv.status === 'unread'" type="button" class="btn btn-ghost btn-xs" title="Un acuse automático o un aviso: deja de contar como por responder" @click="noReply(digestConv.ids)">Marcar que no hace falta responder</button>
              <button v-else-if="digestConv.status === 'noreply'" type="button" class="btn btn-ghost btn-xs" @click="noReply(digestConv.ids, true)">Volver a por responder</button>
            </p>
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
      <!-- Los archivos del chat: imágenes, documentos y enlaces; un archivo abierto se ve acá mismo. -->
      <div v-show="auxTab === 'files'" class="region-body files-body">
        <template v-if="preview">
          <div class="viewer">
            <p class="viewer-head"><b>{{ preview.a.filename }}</b><span>{{ fileKind(preview.a) }}<template v-if="preview.a.size"> · {{ fileSize(preview.a.size) }}</template> · {{ fileFrom(preview.m) }}</span></p>
            <img v-if="isImage(preview.a)" class="viewer-img" :src="preview.url" :alt="preview.a.filename">
            <iframe v-else class="viewer-frame" :src="preview.url" :title="preview.a.filename"></iframe>
            <button type="button" class="btn btn-ghost btn-xs" @click="goToMessage(preview.m.id)">Ir al mensaje</button>
          </div>
        </template>
        <template v-else>
          <div v-if="!chatFiles.length && !chatLinks.length" class="empty">
            <div class="empty-head">
              <div class="empty-media"><span class="ui-icon" data-icon="attach" aria-hidden="true"></span></div>
              <div class="empty-title">Sin archivos</div>
              <div class="empty-desc">Las imágenes, los archivos y los enlaces que se manden en el chat quedan acá.</div>
            </div>
          </div>
          <section v-if="chatImages.length" class="files-group">
            <div class="region-head group"><span>Imágenes</span><span class="count">{{ chatImages.length }}</span></div>
            <div class="gallery">
              <button v-for="f in chatImages" :key="f.key" type="button" class="thumb" :title="`${f.a.filename} · ${fileFrom(f.m)}`" @click="openFile(f)">
                <img :src="f.url" :alt="f.a.filename" loading="lazy">
              </button>
            </div>
          </section>
          <section v-if="chatDocs.length" class="files-group">
            <div class="region-head group"><span>Archivos</span><span class="count">{{ chatDocs.length }}</span></div>
            <button v-for="f in chatDocs" :key="f.key" type="button" class="file-row" :title="canPreview(f.a) ? `Ver ${f.a.filename}` : `Bajar ${f.a.filename}`" @click="openFile(f)">
              <span class="ui-icon" data-icon="attach" aria-hidden="true"></span>
              <span class="file-main"><span class="file-name">{{ f.a.filename }}</span><span class="file-meta">{{ fileKind(f.a) }}<template v-if="f.a.size"> · {{ fileSize(f.a.size) }}</template> · {{ fileFrom(f.m) }}</span></span>
            </button>
          </section>
          <section v-if="chatLinks.length" class="files-group">
            <div class="region-head group"><span>Enlaces</span><span class="count">{{ chatLinks.length }}</span></div>
            <a v-for="l in chatLinks" :key="l.u" class="file-row" :href="l.u" target="_blank" rel="noopener noreferrer" :title="l.u">
              <span class="ui-icon" data-icon="external" aria-hidden="true"></span>
              <span class="file-main"><span class="file-name">{{ l.label }}</span><span class="file-meta">{{ l.host }} · {{ fileFrom(l.m) }}</span></span>
            </a>
          </section>
        </template>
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
