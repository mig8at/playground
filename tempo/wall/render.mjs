#!/usr/bin/env node
// LA PARED SIN NAVEGADOR (Miguel, 2026-11-30: «arma el dibujo en Node sin navegador», pensando en la Raspberry Pi que va a
// manejar los 12 paneles HUB75 P4 de 64 × 32, 6 × 2 = 384 × 64 LEDs). Dibuja la TV (o un canal) con el MISMO código de
// la interfaz (`src/led/panels.js` y `engine.js`: JavaScript puro, sin DOM), con los datos de la API de Tempo:
//   - el estado, cada 15 s (`/api/state`), como la interfaz;
//   - los eventos en vivo por el SSE (`/api/stream`), para que El estanque, El latido y la última hora no esperen;
//   - la programación de la TV y los hitos encima, de `/api/channels` (la misma que se arma en el sidebar derecho).
// Saca los cuadros a 20 por segundo. Adónde, según `--out`:
//   raw   cada cuadro son 73.728 bytes RGB seguidos (384 × 64 × 3, fila por fila, de arriba a la izquierda) por la salida
//         estándar: es lo que lee el puente que prende los LEDs en la Pi (ver tempo/wall/README.md);
//   term  la pared en la terminal, con colores (un carácter ▀ por dos LEDs de alto, a la mitad de ancho): para mirarla
//         por SSH en la Pi o en la Mac sin abrir nada;
//   png   un cuadro a un archivo (`--file`, después de `--at` segundos), para comparar con la interfaz;
//   none  sólo dibuja y mide (con `--seconds`): cuánto tarda un cuadro.
// Lo que no hace: no toca la base ni Redash (todo sale de la API), ni prende LEDs (eso es del puente).

import { writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { PANELS, buildChannel, RETIRED_MILESTONES } from '../src/led/panels.js'
import { makeBuf } from '../src/led/engine.js'

const W = 384, H = 64, FRAME = W * H * 3

function args(argv) {
  const o = { api: 'http://127.0.0.1:5257', channel: 'tv', out: 'term', fps: 20, seconds: 0, at: 3, file: 'wall.png', bright: 100 }
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i].replace(/^--/, ''), v = argv[i + 1]
    if (k === 'help' || k === 'h') o.help = true
    else if (k in o) { o[k] = typeof o[k] === 'number' ? Number(v) : v; i++ }
    else throw new Error(`no conozco --${k} (mirá --help)`)
  }
  return o
}
const HELP = `tempo/wall/render.mjs: dibuja la pared LED de Tempo sin navegador.

  --channel tv|<programa>   la TV (por defecto) o un programa con los hitos encima (p. ej. today-sales, funnel)
  --out term|raw|png|none   la terminal (por defecto), los cuadros RGB por la salida estándar, un PNG o nada
  --api URL                 la API de Tempo (por defecto http://127.0.0.1:5257)
  --fps N                   cuadros por segundo (por defecto 20)
  --seconds N               cuánto corre (0 = siempre; png sale solo)
  --at N                    con --out png: el segundo que se guarda (por defecto 3)
  --file RUTA               con --out png: adónde (por defecto wall.png)
  --bright N                brillo en % (por defecto 100): la pared de noche o en una oficina chica encandila`

const log = (m) => process.stderr.write(`tempo-wall: ${m}\n`)

async function api(base, path) {
  const res = await fetch(base + path)
  if (!res.ok) throw new Error(`${path} → HTTP ${res.status}`)
  return res.json()
}

// EL VIVO: el SSE de Tempo (`event: tempo`, un evento por mensaje). Se reconecta solo si se corta.
function listen(base, onEvent) {
  let stop = false
  ;(async function loop() {
    while (!stop) {
      try {
        const res = await fetch(base + '/api/stream')
        const reader = res.body.getReader(), dec = new TextDecoder()
        let buf = ''
        for (;;) {
          const { value, done } = await reader.read()
          if (done) break
          buf += dec.decode(value, { stream: true })
          let cut
          while ((cut = buf.indexOf('\n\n')) >= 0) {
            const msg = buf.slice(0, cut); buf = buf.slice(cut + 2)
            const data = msg.split('\n').filter((l) => l.startsWith('data: ')).map((l) => l.slice(6)).join('\n')
            if (data && /^event: tempo$/m.test(msg)) { try { onEvent(JSON.parse(data)) } catch { /* un mensaje roto no tumba el vivo */ } }
          }
        }
      } catch { /* la API se cayó o se reinició: se vuelve a intentar */ }
      if (!stop) await new Promise((r) => setTimeout(r, 3000))
    }
  })()
  return () => { stop = true }
}

// El canal, armado igual que en la interfaz (App.vue: tvChannel y channelPanels): los hitos de la primera lista guardada.
function channelFrom(saved, which) {
  const shared = saved[0] || {}
  const milestones = (shared.milestones || []).filter((id) => !RETIRED_MILESTONES.has(id))
  const common = { milestones, bulletins: [], priority: shared.priority, seconds: shared.seconds }
  if (which === 'tv') {
    const tv = shared.tv || []
    return buildChannel({ id: 'channel-tv', label: 'TV', program: tv[0]?.program || 'today-sales', tv, ...common })
  }
  const p = PANELS.find((x) => x.id === which)
  if (!p?.draw) throw new Error(`no hay un programa «${which}» con dibujo`)
  return buildChannel({ id: `channel-${p.id}`, label: p.label, program: p.id, ...common })
}

// ── las salidas ──
function toBytes(b, bright) {
  if (bright >= 100) return Buffer.from(b.d.buffer, b.d.byteOffset, FRAME)
  const out = Buffer.allocUnsafe(FRAME), k = bright / 100
  for (let i = 0; i < FRAME; i++) out[i] = b.d[i] * k
  return out
}
function png(bytes) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
  const crc = (buf) => { let c = 0xffffffff; for (const x of buf) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]) }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2
  const rows = Buffer.alloc(H * (W * 3 + 1))
  for (let y = 0; y < H; y++) bytes.copy(rows, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3)
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))])
}
// La terminal: cada carácter ▀ lleva dos LEDs de alto (arriba el color del texto, abajo el del fondo) y se toma uno de
// cada dos de ancho, así la pared entra en 192 columnas × 32 líneas.
function term(bytes) {
  let s = '\x1b[H'
  for (let y = 0; y < H; y += 2) {
    for (let x = 0; x < W; x += 2) {
      const a = (y * W + x) * 3, b = ((y + 1) * W + x) * 3
      s += `\x1b[38;2;${bytes[a]};${bytes[a + 1]};${bytes[a + 2]}m\x1b[48;2;${bytes[b]};${bytes[b + 1]};${bytes[b + 2]}m▀`
    }
    s += '\x1b[0m\n'
  }
  return s
}

async function main() {
  const o = args(process.argv.slice(2))
  if (o.help) { console.log(HELP); return }
  let state = null
  const events = new Map()
  const addEvents = (list) => { for (const e of list || []) events.set(e.seq, e) }
  const sorted = () => [...events.values()].sort((a, b) => b.seq - a.seq).slice(0, 600)
  let eventList = []
  const loadState = async () => {
    try { state = await api(o.api, '/api/state?n=300'); addEvents(state.events); eventList = sorted() } catch (e) { log(`el estado no llegó (${e.message}); se sigue con el de antes`) }
  }
  let channel
  try { channel = channelFrom(await api(o.api, '/api/channels'), o.channel) } catch (e) {
    if (/no hay un programa/.test(e.message)) throw e
    log(`sin /api/channels (${e.message}): la TV de fábrica`); channel = channelFrom([], o.channel)
  }
  await loadState()
  if (!state) throw new Error(`la API de Tempo no contesta en ${o.api}: ¿está arriba? (make tempo, o make tempo-install)`)
  const timers = [setInterval(loadState, 15_000), setInterval(async () => { try { channel = channelFrom(await api(o.api, '/api/channels'), o.channel) } catch { /* queda el de antes */ } }, 60_000)]
  const stopListen = listen(o.api, (e) => { if (!events.has(e.seq)) { events.set(e.seq, e); eventList = sorted(); if (e.type === 'rule.fired') loadState() } })

  const t0 = performance.now(), period = 1000 / o.fps
  let frames = 0, busy = 0, worst = 0
  if (o.out === 'term') process.stdout.write('\x1b[2J\x1b[?25l')
  const finish = (code = 0) => {
    for (const t of timers) clearInterval(t)
    stopListen()
    if (o.out === 'term') process.stdout.write('\x1b[0m\x1b[?25h\n')
    if (frames) log(`${frames} cuadros; cada uno tardó ${(busy / frames).toFixed(1)} ms en promedio y ${worst.toFixed(1)} ms el peor (hay ${period.toFixed(0)} ms por cuadro)`)
    process.exit(code)
  }
  process.on('SIGINT', () => finish(0))
  process.on('SIGTERM', () => finish(0))
  process.stdout.on('error', () => finish(0)) // el puente se cerró

  for (let next = performance.now(); ; next += period) {
    const t = (performance.now() - t0) / 1000
    const s = performance.now()
    const b = makeBuf(W, H)
    channel.draw(b, t, { ...state, events: eventList })
    const ms = performance.now() - s
    busy += ms; worst = Math.max(worst, ms); frames++
    const bytes = toBytes(b, o.bright)
    if (o.out === 'raw') { if (!process.stdout.write(bytes)) await new Promise((r) => process.stdout.once('drain', r)) }
    else if (o.out === 'term') process.stdout.write(term(bytes))
    else if (o.out === 'png' && t >= o.at) { writeFileSync(o.file, png(bytes)); log(`guardado ${o.file} (segundo ${t.toFixed(1)})`); finish(0) }
    if (o.seconds && t >= o.seconds) finish(0)
    const wait = next + period - performance.now()
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    else next = performance.now() - period // atrasado: no se acumula
  }
}

main().catch((e) => { log(e.message); process.exit(1) })
