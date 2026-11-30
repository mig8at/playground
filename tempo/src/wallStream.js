// LA CONEXIÓN CON LA PARED SERVIDA, compartida por la pestaña Raspberry (el tablero armado) y el sidebar derecho (el
// stream tal como llega; Miguel, 2026-11-30: «en el sidebar derecho ver el stream, como el JSON o como lo estás
// enviando»). Una sola conexión a /wall/frames mientras alguno de los dos la use (`useWallStream`), con el mismo formato
// que la Pi (`wall/frames.mjs`): un byte 'K' (completo) o 'D' (sólo lo que cambió), el CRC-32 del cuadro armado, el
// largo y el cuerpo comprimido con zlib.
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'

export const W = 384, H = 64, FRAME = W * H * 3, HEADER = 9
const LOG_SIZE = 80

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
async function inflate(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))
  return new Uint8Array(await new Response(s).arrayBuffer())
}
// cuántos LEDs no son negro (en un completo) o cambiaron (en una diferencia): de a tres bytes
function ledsOn(buf) { let n = 0; for (let i = 0; i < buf.length; i += 3) if (buf[i] | buf[i + 1] | buf[i + 2]) n++; return n }

let frame = null // el último cuadro armado: lo que muestra la pared
export const wallFrame = () => frame
export const status = ref('connecting') // connecting · live · stalled · down
export const info = ref({ fps: 0, kbps: 0, keys: 0, deltas: 0, bad: 0, channel: '', key: 0, fpsServed: 0 })
// los últimos mensajes tal como llegaron (más nuevo primero) y el último entero, con sus primeros bytes
export const messages = shallowRef([])
export const latest = shallowRef(null)
export const paused = ref(false) // sólo congela lo que se lee: la pared sigue

let total = { frames: 0, keys: 0, deltas: 0, bad: 0, seq: 0 }, lastFrameAt = 0
let ctrl = null, timer = 0, retry = 0, users = 0, pending = []
let win = { frames: 0, bytes: 0, at: performance.now() }

async function connect() {
  status.value = frame ? 'stalled' : 'connecting'
  ctrl = new AbortController()
  try {
    const res = await fetch('/wall/frames', { signal: ctrl.signal, cache: 'no-store' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    info.value = { ...info.value, channel: res.headers.get('x-wall-channel') || '', key: Number(res.headers.get('x-wall-key') || 0), fpsServed: Number(res.headers.get('x-wall-fps') || 0) }
    const reader = res.body.getReader()
    let buf = new Uint8Array(0)
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      win.bytes += value.length
      const joined = new Uint8Array(buf.length + value.length)
      joined.set(buf); joined.set(value, buf.length); buf = joined
      while (buf.length >= HEADER) {
        const v = new DataView(buf.buffer, buf.byteOffset)
        const len = v.getUint32(5)
        if (buf.length < HEADER + len) break
        const msg = buf.slice(0, HEADER + len)
        buf = buf.slice(HEADER + len)
        await take(msg)
      }
    }
  } catch { /* sin la pared servida, o se cortó */ }
  if (!users) return
  status.value = frame ? 'stalled' : 'down'
  retry = setTimeout(connect, 3000)
}

async function take(msg) {
  const v = new DataView(msg.buffer, msg.byteOffset)
  const type = String.fromCharCode(msg[0]), crc = v.getUint32(1), len = v.getUint32(5)
  let next = null, raw = null
  try {
    raw = await inflate(msg.subarray(HEADER))
    if (raw.length !== FRAME) throw new Error('largo')
    if (type === 'K') next = raw
    else if (type === 'D' && frame) { next = new Uint8Array(FRAME); for (let i = 0; i < FRAME; i++) next[i] = frame[i] ^ raw[i] }
  } catch { next = null }
  const ok = !!next && crc32(next) === crc
  if (ok) {
    frame = next; lastFrameAt = performance.now(); win.frames++; total.frames++
    if (type === 'K') total.keys++; else total.deltas++
    status.value = 'live'
  } else if (type === 'K' || frame) { total.bad++; frame = null } // como la Pi: hasta el próximo cuadro completo
  // lo que se muestra del mensaje: su cabecera, cuánto pesó y cuántos LEDs movió
  const entry = {
    seq: ++total.seq, at: Date.now(), type, ok,
    crc: `0x${crc.toString(16).padStart(8, '0')}`, length: len, bytes: msg.length,
    leds: raw && raw.length === FRAME ? ledsOn(raw) : null,
  }
  pending.push(entry)
  if (!paused.value) latest.value = { ...entry, head: Array.from(msg.subarray(0, 32)) }
}

function tick() {
  const now = performance.now(), secs = (now - win.at) / 1000
  info.value = { ...info.value, fps: win.frames / secs, kbps: (win.bytes * 8) / 1000 / secs, keys: total.keys, deltas: total.deltas, bad: total.bad }
  win = { frames: 0, bytes: 0, at: now }
  if (status.value === 'live' && now - lastFrameAt > 2000) status.value = 'stalled'
}
// la lista se refresca 4 veces por segundo (20 mensajes por segundo no se alcanzan a leer, y redibujarla en cada uno
// gasta la página)
function flush() {
  if (!pending.length) return
  if (!paused.value) messages.value = [...pending.reverse(), ...messages.value].slice(0, LOG_SIZE)
  pending = []
}

function start() {
  if (users++) return
  connect()
  timer = setInterval(() => { tick() }, 1000)
  flush.timer = setInterval(flush, 250)
}
function stop() {
  if (--users) return
  ctrl?.abort(); clearTimeout(retry); clearInterval(timer); clearInterval(flush.timer)
}
// un componente que la usa la mantiene abierta mientras esté montado
export function useWallStream() {
  onMounted(start)
  onBeforeUnmount(stop)
}
