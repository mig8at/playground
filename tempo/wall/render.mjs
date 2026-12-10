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
//   serve los cuadros por la red, comprimidos y sólo con lo que cambió (`--port`, `--host`): la Pi se conecta con
//         receive.mjs y no dibuja nada (el formato, en frames.mjs);
//   none  sólo dibuja y mide (con `--seconds`): cuánto tarda un cuadro.
// Lo que no hace: no toca la base ni Redash (todo sale de la API), ni prende LEDs (eso es del puente).

import { readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { createServer as createHttpServer } from 'node:http'
import { createHash, timingSafeEqual } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { PANELS, buildChannel, RETIRED_MILESTONES } from '../src/led/panels.js'
import { makeBuf } from '../src/led/engine.js'
import { W, H, FRAME, png, term, keyMessage, deltaMessage } from './frames.mjs'

function args(argv) {
  const o = { api: 'http://127.0.0.1:5257', channel: 'tv', out: 'term', fps: 20, seconds: 0, at: 3, file: 'wall.png', bright: 100, port: 5258, http: 5259, host: '127.0.0.1', key: 2, 'token-file': fileURLToPath(new URL('../.data/wall-token', import.meta.url)) }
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
  --out term|raw|png|serve|none
                            la terminal (por defecto), los cuadros RGB por la salida estándar, un PNG, por la red o nada
  --port N, --host H        con --out serve: dónde escucha (por defecto 127.0.0.1:5258; 0.0.0.0 para la red de la oficina)
  --http N                  con --out serve: los mismos cuadros por HTTP, para la pestaña Raspberry de Tempo (por defecto
                            5259, siempre en 127.0.0.1; 0 lo apaga)
  --key N                   con --out serve: un cuadro completo cada N segundos (por defecto 2)
  --token-file RUTA         con --out serve: la clave que tiene que mandar un receptor por TCP (por defecto
                            tempo/.data/wall-token, de \`make tempo-wall-token\`; TEMPO_WALL_TOKEN gana). Sin clave, la
                            pared sólo se sirve en esta máquina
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
// EL ENVÍO POR LA RED: cada receptor recibe primero el cuadro completo y después sólo lo que cambió. Si un receptor se
// atrasa (la red no da abasto), se saltan sus cuadros y vuelve a empezar con uno completo: nunca se acumula la demora.
//
// LA PESTAÑA RASPBERRY (Miguel, 2026-11-30: «una pestaña para ver cómo se renderizaría al final en los paneles»): los
// mismos mensajes salen también por HTTP (`GET /frames`, en 127.0.0.1:--http), porque el navegador no abre TCP. La
// pestaña los arma igual que la Pi, así que muestra lo que llega por la red, no lo que dibuja la interfaz.
// Sin nadie mirando no se dibuja: la pared servida no gasta máquina hasta que alguien se conecta.
// la clave de la pared: TEMPO_WALL_TOKEN, o el archivo de `--token-file` (por defecto tempo/.data/wall-token, que arma
// `make tempo-wall-token`). Sin ninguno, sin clave.
function wallToken(o) {
  if (process.env.TEMPO_WALL_TOKEN) return process.env.TEMPO_WALL_TOKEN.trim()
  try { return readFileSync(o['token-file'], 'utf8').trim() || '' } catch { return '' }
}
// se comparan los resúmenes, de largo fijo, para que el tiempo no diga cuánto acertó
const sameToken = (a, b) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest())

function wallServer(o) {
  const clients = new Set()
  let prev = null, sinceKey = 0, sent = 0, sentAt = Date.now()
  const join = (out, peer, onClose) => {
    const c = { out, fresh: true, peer }
    clients.add(c); log(`se conectó ${peer} (${clients.size} mirando)`)
    out.on('drain', () => { c.busy = false })
    const bye = () => { if (clients.delete(c)) log(`se fue ${peer} (${clients.size} mirando)`) }
    onClose(bye)
    return c
  }
  // LA CLAVE (2026-11-30): con clave, un receptor por TCP tiene que mandar primero «TEMPO-WALL <clave>\n» en 3 s; si
  // no, se corta sin mandarle nada. Sin clave, el servidor no lee lo que llega, así que un receptor con clave también
  // entra. Abierto a la red (`--host` que no es local) sin clave, no escucha: la pared son las cifras del día.
  const token = wallToken(o)
  const local = ['127.0.0.1', '::1', 'localhost'].includes(o.host)
  const server = createServer((sock) => {
    sock.setNoDelay(true)
    const peer = `${sock.remoteAddress}:${sock.remotePort}`
    const enter = () => join(sock, peer, (bye) => { sock.on('close', bye); sock.on('error', bye) })
    if (!token) { enter(); return }
    let got = Buffer.alloc(0)
    const timer = setTimeout(() => { log(`${peer} no mandó la clave: cortado`); sock.destroy() }, 3000)
    const onData = (chunk) => {
      got = Buffer.concat([got, chunk])
      const nl = got.indexOf(10)
      if (nl < 0 && got.length < 512) return
      clearTimeout(timer); sock.off('data', onData)
      if (nl >= 0 && sameToken(got.subarray(0, nl).toString('latin1'), `TEMPO-WALL ${token}`)) enter()
      else { log(`${peer} mandó una clave que no es: cortado`); sock.destroy() }
    }
    sock.on('data', onData)
    sock.on('error', () => clearTimeout(timer))
  })
  if (!local && !token) log(`no abro ${o.host}:${o.port} sin clave (las cifras del día quedarían a la vista de la red): \`make tempo-wall-token\`; sigue sólo la pestaña`)
  else server.listen(o.port, o.host, () => log(`sirviendo la pared en ${o.host}:${o.port} (un cuadro completo cada ${o.key} s${token ? ', con clave' : ''})`))
  // sin el puerto (otra pared servida ya lo tiene) sigue igual para la pestaña: `make tempo` la levanta sola y no debe
  // tumbar lo demás
  server.on('error', (e) => log(`no se pudo escuchar en ${o.host}:${o.port} (${e.message}): sin la Pi, sólo la pestaña`))
  const web = o.http ? createHttpServer((req, res) => {
    if (req.url !== '/frames') { res.writeHead(404).end(); return }
    res.writeHead(200, { 'content-type': 'application/octet-stream', 'cache-control': 'no-store', 'x-wall-fps': String(o.fps), 'x-wall-key': String(o.key), 'x-wall-channel': o.channel })
    res.socket?.setNoDelay(true)
    join(res, `navegador ${req.socket.remotePort}`, (bye) => { res.on('close', bye); res.on('error', bye) })
  }) : null
  web?.listen(o.http, '127.0.0.1', () => log(`y para la pestaña Raspberry en http://127.0.0.1:${o.http}/frames`))
  web?.on('error', (e) => log(`sin la pestaña Raspberry (${o.http}: ${e.message}); la Pi sigue igual`))
  return {
    send(frame) {
      const keyNow = !prev || ++sinceKey >= o.key * o.fps
      if (keyNow) sinceKey = 0
      let key = null, delta = null
      for (const c of clients) {
        if (c.busy) { c.fresh = true; continue } // atrasado: se salta y retoma con un cuadro completo
        const needKey = keyNow || c.fresh
        const msg = needKey ? (key ||= keyMessage(frame)) : (delta ||= deltaMessage(frame, prev))
        c.fresh = false
        if (!c.out.write(msg)) c.busy = true
        sent += msg.length
      }
      prev = Buffer.from(frame)
      if (Date.now() - sentAt >= 30_000) {
        if (clients.size) log(`${((sent * 8) / (Date.now() - sentAt)).toFixed(0)} kbps en los últimos 30 s, a ${clients.size} receptor(es)`)
        sent = 0; sentAt = Date.now()
      }
    },
    watching: () => clients.size,
    close() { for (const c of clients) c.out.destroy(); server.close(); web?.close() },
  }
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
  // servida, espera a la API (con `make tempo` arrancan juntas); suelta, avisa y sale
  while (!state && o.out === 'serve') { await new Promise((r) => setTimeout(r, 5000)); await loadState() }
  if (!state) throw new Error(`la API de Tempo no contesta en ${o.api}: ¿está arriba? (make tempo, o make tempo-install)`)
  const timers = [setInterval(loadState, 15_000), setInterval(async () => { try { channel = channelFrom(await api(o.api, '/api/channels'), o.channel) } catch { /* queda el de antes */ } }, 60_000)]
  const stopListen = listen(o.api, (e) => { if (!events.has(e.seq)) { events.set(e.seq, e); eventList = sorted(); if (e.type === 'rule.fired') loadState() } })

  const t0 = performance.now(), period = 1000 / o.fps
  let frames = 0, busy = 0, worst = 0
  if (o.out === 'term') process.stdout.write('\x1b[2J\x1b[?25l')
  const wall = o.out === 'serve' ? wallServer(o) : null
  const finish = (code = 0) => {
    for (const t of timers) clearInterval(t)
    stopListen()
    wall?.close()
    if (o.out === 'term') process.stdout.write('\x1b[0m\x1b[?25h\n')
    if (frames) log(`${frames} cuadros; cada uno tardó ${(busy / frames).toFixed(1)} ms en promedio y ${worst.toFixed(1)} ms el peor (hay ${period.toFixed(0)} ms por cuadro)`)
    process.exit(code)
  }
  process.on('SIGINT', () => finish(0))
  process.on('SIGTERM', () => finish(0))
  if (o.out === 'raw') process.stdout.on('error', () => finish(0)) // el puente se cerró

  for (let next = performance.now(); ; next += period) {
    const t = (performance.now() - t0) / 1000
    if (wall && !wall.watching()) { if (o.seconds && t >= o.seconds) finish(0); await new Promise((r) => setTimeout(r, 200)); next = performance.now(); continue }
    const s = performance.now()
    const b = makeBuf(W, H)
    channel.draw(b, t, { ...state, events: eventList })
    const ms = performance.now() - s
    busy += ms; worst = Math.max(worst, ms); frames++
    const bytes = toBytes(b, o.bright)
    if (o.out === 'raw') { if (!process.stdout.write(bytes)) await new Promise((r) => process.stdout.once('drain', r)) }
    else if (o.out === 'term') process.stdout.write(term(bytes))
    else if (wall) wall.send(bytes)
    else if (o.out === 'png' && t >= o.at) { writeFileSync(o.file, png(bytes)); log(`guardado ${o.file} (segundo ${t.toFixed(1)})`); finish(0) }
    if (o.seconds && t >= o.seconds) finish(0)
    const wait = next + period - performance.now()
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    else next = performance.now() - period // atrasado: no se acumula
  }
}

main().catch((e) => { log(e.message); process.exit(1) })
