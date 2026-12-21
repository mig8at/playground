/* SLACK: tus menciones, como un chat más de la Bandeja (server/slack.go). El servidor las busca cada 2 minutos y las
   guarda; la interfaz pregunta cada 30 s, las pinta como burbujas y corre la marca de leído al mirarlas. Sólo lee:
   contestar es en Slack, desde «Abrir en Slack». */
import { reactive } from 'vue'

export const slack = reactive({
  configured: true,
  needsScope: '',
  error: '',
  teamUrl: '',
  checkedAt: '',
  readTs: '',
  unread: 0,
  mentions: [],
  loaded: false,
  busy: false,
  requestError: '',
})

function apply(v) {
  Object.assign(slack, {
    configured: v.configured !== false, needsScope: v.needsScope || '', error: v.error || '', teamUrl: v.teamUrl || '',
    checkedAt: v.checkedAt || '', readTs: v.readTs || '', unread: v.unread || 0, mentions: v.mentions || [],
    loaded: true, requestError: '',
  })
}

async function call(path, opts) {
  try {
    const r = await fetch(path, opts)
    if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`)
    apply(await r.json())
  } catch (e) {
    slack.requestError = e.message || String(e)
  }
}

export const loadSlack = () => call('/api/slack')

export async function refreshSlack() {
  if (slack.busy) return
  slack.busy = true
  try { await call('/api/slack/refresh', { method: 'POST' }) } finally { slack.busy = false }
}

// Marca leído hasta la última que se ve. Sin pedido si ya está.
export function markSlackRead() {
  const last = slack.mentions[slack.mentions.length - 1]
  if (!last || !slack.unread) return
  slack.unread = 0
  slack.readTs = last.ts
  call('/api/slack/read', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ts: last.ts }) })
}

export const isSlackUnread = (m) => Number(m.ts) > Number(slack.readTs || 0)

let timer = null
export function startSlack(every = 30_000) {
  if (timer) return
  loadSlack()
  timer = setInterval(loadSlack, every)
}

/* EL TEXTO: lo que manda Slack ya viene con @nombres y #canales (el servidor los traduce). Acá se escapa TODO y recién
   después se reconoce lo poco de Slack: *negrita*, _cursiva_, ~tachado~, `código`, ``` bloques ```, [texto](url) y las
   URLs sueltas, que abren afuera. Devuelve HTML para `v-html`. */
const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
const safeUrl = (u) => (/^https?:\/\//i.test(u) ? u : '')
const link = (url, label) => `<a href="${url}" target="_blank" rel="noopener">${label}</a>`

function inline(s) {
  const keep = []
  const hold = (html) => { keep.push(html); return `\u0000${keep.length - 1}\u0000` }
  let out = s.replace(/`([^`\n]+)`/g, (_, c) => hold(`<code>${c}</code>`))
  out = out.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label, url) => hold(link(safeUrl(url), label)))
  out = out.replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)]/g, (url) => hold(link(safeUrl(url), url)))
  out = out.replace(/(^|[^\w*])\*([^*\n]+)\*(?!\w)/g, '$1<strong>$2</strong>')
  out = out.replace(/(^|[^\w])_([^_\n]+)_(?!\w)/g, '$1<em>$2</em>')
  out = out.replace(/(^|[^\w~])~([^~\n]+)~(?!\w)/g, '$1<s>$2</s>')
  out = out.replace(/(^|[\s(])(@[\p{L}\p{N}._-]+(?: [\p{Lu}][\p{L}]+)?)/gu, '$1<span class="mention">$2</span>')
  return out.replace(/\u0000(\d+)\u0000/g, (_, i) => keep[Number(i)])
}

export function slackHtml(text) {
  const parts = escapeHtml(String(text || '')).split(/```/)
  return parts.map((p, i) => (i % 2 ? `<pre><code>${p.replace(/^\n/, '')}</code></pre>` : inline(i ? p.replace(/^\n/, '') : p).replace(/\n/g, '<br>'))).join('')
}
