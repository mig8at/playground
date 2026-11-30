<script setup>
/* LA PESTAÑA RASPBERRY (Miguel, 2026-11-30: «una pestaña para ver cómo se renderizaría al final en los paneles»).
 * Muestra lo que recibe la Pi, no lo que dibuja la interfaz: se conecta a la pared servida (`wall/render.mjs --out serve`,
 * que `make tempo` levanta sola; por HTTP en /wall/frames) y arma cada cuadro con el mismo formato que la Pi
 * (`wall/frames.mjs`: 'K' completo, 'D' sólo lo que cambió, CRC-32 y zlib). Si algo se pierde en el camino, se ve acá
 * igual que allá: la pared se queda con el último cuadro. */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import LedBoard from './LedBoard.vue'

const W = 384, H = 64, FRAME = W * H * 3, HEADER = 9
let frame = null // el último cuadro armado (lo que la pared muestra)
// el tablero dibuja este «panel» 20 veces por segundo: copia el último cuadro que llegó
const wallPanel = { id: 'raspberry', label: 'Raspberry', draw(b) { if (frame) b.d.set(frame) } }

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
async function inflate(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))
  return new Uint8Array(await new Response(s).arrayBuffer())
}

const status = ref('connecting') // connecting · live · stalled · down
const info = ref({ fps: 0, kbps: 0, keys: 0, deltas: 0, bad: 0, channel: '', key: 0 })
let total = { frames: 0, keys: 0, deltas: 0, bad: 0 }, lastFrameAt = 0
let ctrl = null, timer = 0, retry = 0, alive = true
// la cuenta de cada segundo, para cuadros por segundo y kbps
let win = { frames: 0, bytes: 0, at: performance.now() }

async function connect() {
  status.value = frame ? 'stalled' : 'connecting'
  ctrl = new AbortController()
  try {
    const res = await fetch('/wall/frames', { signal: ctrl.signal, cache: 'no-store' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    info.value = { ...info.value, channel: res.headers.get('x-wall-channel') || '', key: Number(res.headers.get('x-wall-key') || 0) }
    const reader = res.body.getReader()
    let pending = new Uint8Array(0)
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      win.bytes += value.length
      const joined = new Uint8Array(pending.length + value.length)
      joined.set(pending); joined.set(value, pending.length); pending = joined
      while (pending.length >= HEADER) {
        const v = new DataView(pending.buffer, pending.byteOffset)
        const len = v.getUint32(5)
        if (pending.length < HEADER + len) break
        const type = String.fromCharCode(pending[0]), crc = v.getUint32(1), body = pending.slice(HEADER, HEADER + len)
        pending = pending.slice(HEADER + len)
        await take(type, crc, body)
      }
    }
  } catch { /* sin la pared servida, o se cortó */ }
  if (!alive) return
  status.value = frame ? 'stalled' : 'down'
  retry = setTimeout(connect, 3000)
}
async function take(type, crc, body) {
  let next = null
  try {
    const raw = await inflate(body)
    if (raw.length !== FRAME) throw new Error('largo')
    if (type === 'K') next = raw
    else if (type === 'D' && frame) { next = new Uint8Array(FRAME); for (let i = 0; i < FRAME; i++) next[i] = frame[i] ^ raw[i] }
  } catch { next = null }
  if (next && crc32(next) === crc) {
    frame = next; lastFrameAt = performance.now(); win.frames++; total.frames++
    if (type === 'K') total.keys++; else total.deltas++
    status.value = 'live'
  } else if (type === 'K' || frame) total.bad++ // como la Pi: se descarta hasta el próximo cuadro completo
}

function tick() {
  const now = performance.now(), secs = (now - win.at) / 1000
  info.value = { ...info.value, fps: win.frames / secs, kbps: (win.bytes * 8) / 1000 / secs, keys: total.keys, deltas: total.deltas, bad: total.bad }
  win = { frames: 0, bytes: 0, at: now }
  if (status.value === 'live' && now - lastFrameAt > 2000) status.value = 'stalled'
}

onMounted(() => { connect(); timer = setInterval(tick, 1000) })
onBeforeUnmount(() => { alive = false; ctrl?.abort(); clearTimeout(retry); clearInterval(timer) })

const STATUS = {
  connecting: 'Conectando con la pared servida…',
  live: 'Recibiendo',
  stalled: 'Sin cuadros nuevos: la pared se queda con el último, como la Pi',
  down: 'La pared no se está sirviendo',
}
const fmt = (n, d = 0) => n.toLocaleString('es-CO', { maximumFractionDigits: d, minimumFractionDigits: d })
// los 12 paneles como van colgados: dos cadenas, una por fila, y la señal entra por la izquierda
const PANELS_LAYOUT = [1, 2].flatMap((chain) => Array.from({ length: 6 }, (_, i) => ({ chain, n: i + 1 })))
const channelLabel = computed(() => (info.value.channel === 'tv' ? 'la TV' : info.value.channel))
</script>

<template>
  <div class="rpi">
    <LedBoard :panel="wallPanel" :data="null" :caption="false" />
    <div class="rpi-status" :data-status="status">
      <span class="rpi-dot"></span><b>{{ STATUS[status] }}</b>
      <span v-if="status === 'live' || status === 'stalled'" class="rpi-nums">
        {{ fmt(info.fps) }} cuadros/s · {{ fmt(info.kbps) }} kbps · {{ fmt(info.keys) }} completos · {{ fmt(info.deltas) }} con sólo lo que cambió · {{ fmt(info.bad) }} descartados
      </span>
    </div>
    <p v-if="status === 'down'" class="hint">
      La levanta <code>make tempo</code> (si Tempo se abrió antes de este cambio, hay que reiniciarlo) o, suelta,
      <code>make tempo-wall-serve</code>. Se reintenta cada 3 s.
    </p>

    <section class="rpi-section">
      <h3>Qué es esto</h3>
      <p>
        Lo que mostrarían los paneles colgados: no lo dibuja esta página, lo arma con los cuadros que llegan por la red,
        con el mismo formato y la misma comprobación que la Raspberry Pi. Sale {{ channelLabel || 'la TV' }}; un cuadro
        completo cada {{ info.key || 2 }} s y, entre medio, sólo lo que cambió, comprimido. Si un cuadro llega mal, se
        descarta hasta el siguiente completo, igual que allá.
      </p>
    </section>

    <section class="rpi-section">
      <h3>Cómo van colgados</h3>
      <div class="rpi-wall" role="img" aria-label="Los 12 paneles en dos filas de 6; cada fila es una cadena y la señal entra por la izquierda">
        <div v-for="p in PANELS_LAYOUT" :key="`${p.chain}-${p.n}`" class="rpi-panel">
          <span>cadena {{ p.chain }}</span><b>{{ p.n }}</b>
        </div>
      </div>
      <p class="hint">12 paneles HUB75 P4 de 64 × 32 LEDs (384 × 64 en total, 1,54 m × 26 cm). Cada fila es una cadena de 6 que
        sale de la placa adaptadora de la Pi; la señal entra por el panel 1 y pasa de uno al siguiente.</p>
    </section>

    <section class="rpi-section">
      <h3>El camino de un cuadro</h3>
      <ol class="rpi-path">
        <li><b>Tempo</b> lee producción y sirve las cifras (API y eventos en vivo).</li>
        <li><b>La pared servida</b> dibuja la TV 20 veces por segundo y manda sólo lo que cambió, comprimido (~70 kbps).</li>
        <li><b>La Raspberry Pi</b> arma cada cuadro, lo comprueba y se lo pasa al programa que prende los LEDs.</li>
      </ol>
    </section>
  </div>
</template>

<style scoped>
.rpi { display: grid; gap: var(--space-4); padding: var(--space-4); align-content: start }
.rpi-status { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); font-size: 0.8125rem; color: var(--fg-2) }
.rpi-status b { color: var(--foreground) }
.rpi-nums { font-variant-numeric: tabular-nums; color: var(--fg-3) }
.rpi-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--fg-3) }
.rpi-status[data-status='live'] .rpi-dot { background: var(--primary) }
.rpi-status[data-status='stalled'] .rpi-dot { background: var(--chart-4) }
.rpi-status[data-status='down'] .rpi-dot { background: var(--destructive) }
.rpi-section { display: grid; gap: var(--space-2); max-width: 72ch }
.rpi-section h3 { margin: 0; font-size: 0.875rem; font-weight: 600; color: var(--foreground) }
.rpi-section p { margin: 0; font-size: 0.8125rem; line-height: 1.5; color: var(--fg-2) }
.rpi-wall { display: grid; grid-template-columns: repeat(6, 1fr); gap: 3px; max-width: 560px }
.rpi-panel { aspect-ratio: 2 / 1; display: grid; place-content: center; text-align: center; border: 1px solid var(--border); border-radius: 3px; background: var(--muted); font-size: var(--text-xs); color: var(--fg-3) }
.rpi-panel b { font-size: var(--text-xs); color: var(--foreground) }
.rpi-path { margin: 0; padding-left: var(--space-4); display: grid; gap: var(--space-1); font-size: 0.8125rem; color: var(--fg-2) }
</style>
