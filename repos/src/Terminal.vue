<!-- Una pestaña de la consola: xterm.js enganchado por websocket a una shell que vive en el servidor (server/term.go).
     Si el websocket se corta (el servidor se reinició, la app se recargó) se vuelve a enganchar solo; la shell sigue
     y al volver se ve lo último que escribió. -->
<template>
  <div ref="host" class="term-host" @mousedown="focus"></div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { WebLinksAddon } from '@xterm/addon-web-links'

const props = defineProps({ id: { type: String, required: true }, active: Boolean })
const emit = defineEmits(['exit', 'gone'])

const host = ref(null)
let term, fit, ws, ro, retry
let closed = false
let displaced = false // otra ventana tomó la shell: se recupera con un clic, no sola (dos ventanas se la pelearían)
let exited = false
let pending = '' // lo que se pidió pegar antes de que el websocket abriera (una consola recién creada)
/* Lo pegado antes de abrir espera a que la shell se quede quieta (350 ms sin escribir nada, con tope de 4 s): un tiempo
 * fijo no alcanzaba, y en una consola recién creada el texto llegaba antes del prompt de zsh, que lo mostraba arriba y
 * dibujaba otro prompt vacío (medido el 2026-12-10). */
let flushTimer = null
let openedAt = 0
function flushSoon() {
  if (!pending) return
  clearTimeout(flushTimer)
  const wait = Date.now() - openedAt > 4000 ? 0 : 350
  flushTimer = setTimeout(() => { const p = pending; pending = ''; term.paste(p); term.focus() }, wait)
}

// Los colores del tema pueden venir en oklch, que xterm no entiende y Chrome deja sin resolver en el estilo
// computado: se pintan en un canvas y se lee el píxel (la misma trampa que mide `tools/contrast.js`).
const canvas = document.createElement('canvas')
canvas.width = canvas.height = 1
const ctx = canvas.getContext('2d', { willReadFrequently: true })
function resolve(cssVar, fallback) {
  const probe = document.createElement('span')
  probe.style.color = `var(${cssVar}, ${fallback})`
  document.body.appendChild(probe)
  const value = getComputedStyle(probe).color
  probe.remove()
  ctx.clearRect(0, 0, 1, 1)
  ctx.fillStyle = fallback
  ctx.fillStyle = value
  ctx.fillRect(0, 0, 1, 1)
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
  return '#' + [r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')
}

// Los 16 colores ANSI de VS Code, uno por tema: los de xterm por defecto se pierden sobre un fondo claro.
const ANSI = {
  dark: { black: '#000000', red: '#cd3131', green: '#0dbc79', yellow: '#e5e510', blue: '#2472c8', magenta: '#bc3fbc', cyan: '#11a8cd', white: '#e5e5e5',
    brightBlack: '#666666', brightRed: '#f14c4c', brightGreen: '#23d18b', brightYellow: '#f5f543', brightBlue: '#3b8eea', brightMagenta: '#d670d6', brightCyan: '#29b8db', brightWhite: '#e5e5e5' },
  light: { black: '#000000', red: '#cd3131', green: '#107c10', yellow: '#949800', blue: '#0451a5', magenta: '#bc05bc', cyan: '#0598bc', white: '#555555',
    brightBlack: '#666666', brightRed: '#cd3131', brightGreen: '#14ce14', brightYellow: '#b5ba00', brightBlue: '#0451a5', brightMagenta: '#bc05bc', brightCyan: '#0598bc', brightWhite: '#a5a5a5' },
}
function theme() {
  const dark = document.documentElement.classList.contains('dark')
  return {
    ...ANSI[dark ? 'dark' : 'light'],
    background: resolve('--card', '#1e1e1e'),
    foreground: resolve('--foreground', '#e5e5e5'),
    cursor: resolve('--primary', '#3b82f6'),
    cursorAccent: resolve('--card', '#1e1e1e'),
    selectionBackground: dark ? '#264f78' : '#add6ff',
  }
}
const repaint = () => { if (term) term.options.theme = theme() }

function fontFamily() {
  const f = getComputedStyle(document.documentElement).getPropertyValue('--font-mono').trim()
  return f || 'ui-monospace, Menlo, monospace'
}

function sendSize() {
  if (ws?.readyState === WebSocket.OPEN && term) ws.send(JSON.stringify({ type: 'resize', cols: term.cols, rows: term.rows }))
}
function refit() {
  if (!props.active || !host.value?.offsetWidth || !host.value?.offsetHeight) return
  try { fit.fit() } catch { /* el host todavía no mide */ }
  sendSize()
}

function connect() {
  if (closed) return
  const proto = location.protocol === 'https:' ? 'wss' : 'ws'
  ws = new WebSocket(`${proto}://${location.host}/api/terms/${encodeURIComponent(props.id)}/ws`)
  ws.binaryType = 'arraybuffer'
  let opened = false
  ws.onopen = () => {
    opened = true
    term.reset()
    sendSize()
    openedAt = Date.now()
    flushSoon()
  }
  ws.onmessage = (e) => {
    if (typeof e.data !== 'string') { term.write(new Uint8Array(e.data)); flushSoon(); return }
    let msg = {}
    try { msg = JSON.parse(e.data) } catch { return }
    if (msg.type === 'exit') {
      exited = true
      term.write(`\r\n\x1b[2m[la shell terminó${msg.code ? ` con código ${msg.code}` : ''} · cerrá la pestaña o abrí otra]\x1b[0m\r\n`)
      emit('exit', msg.code)
    }
  }
  ws.onclose = (e) => {
    if (closed || exited) return
    // 1008: otra ventana la tomó. Sin haber abierto nunca: la sesión ya no existe en el servidor (se reinició).
    if (e.code === 1008) { displaced = true; term.write('\r\n\x1b[2m[abierta en otra ventana · hacé clic acá para traerla]\x1b[0m\r\n'); return }
    if (!opened) {
      fetch('/api/terms').then((r) => r.json()).then((d) => {
        if (!d.terms?.some((t) => t.id === props.id)) emit('gone')
        else retry = setTimeout(connect, 1500)
      }).catch(() => { retry = setTimeout(connect, 2000) })
      return
    }
    retry = setTimeout(connect, 1000)
  }
}

function focus() {
  if (displaced) { displaced = false; connect() }
  term?.focus()
}
// paste: como si se pegara con ⌘V (con bracketed paste la shell no lo corre): el texto queda en la línea, sin Enter.
function paste(text) {
  if (displaced) { displaced = false; pending += text; connect(); return }
  if (ws?.readyState !== WebSocket.OPEN) { pending += text; return }
  term.paste(text)
  term.focus()
}
defineExpose({ focus, paste })

onMounted(() => {
  term = new Terminal({
    fontFamily: fontFamily(),
    fontSize: 12.5,
    lineHeight: 1.2,
    cursorBlink: true,
    scrollback: 10000,
    allowProposedApi: true,
    macOptionIsMeta: true,
    theme: theme(),
  })
  fit = new FitAddon()
  term.loadAddon(fit)
  // Los enlaces los abre el navegador (dentro de Cockpit, Rust atrapa `_blank` y los manda al navegador de Miguel).
  term.loadAddon(new WebLinksAddon((_e, uri) => window.open(uri, '_blank', 'noopener')))
  term.open(host.value)
  term.onData((d) => { if (ws?.readyState === WebSocket.OPEN) ws.send(new TextEncoder().encode(d)) })
  term.onBinary((d) => {
    if (ws?.readyState !== WebSocket.OPEN) return
    const buf = new Uint8Array(d.length)
    for (let i = 0; i < d.length; i++) buf[i] = d.charCodeAt(i) & 255
    ws.send(buf)
  })
  ro = new ResizeObserver(() => refit())
  ro.observe(host.value)
  addEventListener('ui-theme', repaint)
  addEventListener('message', onCockpitMessage)
  refit()
  connect()
  if (props.active) requestAnimationFrame(() => term.focus())
})

// Cockpit avisa el tema y la paleta por postMessage; workbench.js los aplica al documento y acá se repinta después.
function onCockpitMessage(e) { if (e.data?.type === 'theme' || e.data?.type === 'palette') setTimeout(repaint, 0) }

watch(() => props.active, (on) => { if (on) requestAnimationFrame(() => { refit(); term?.focus() }) })

onBeforeUnmount(() => {
  closed = true
  clearTimeout(retry)
  ro?.disconnect()
  removeEventListener('ui-theme', repaint)
  removeEventListener('message', onCockpitMessage)
  ws?.close()
  term?.dispose()
})
</script>
