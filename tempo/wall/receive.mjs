#!/usr/bin/env node
// EL QUE RECIBE LA PARED (Miguel, 2026-11-30: «la Pi sólo recibe, como un televisor de antes»). Se conecta al que dibuja
// (`render.mjs --out serve`), arma cada cuadro con lo que llega (frames.mjs) y lo pasa adonde diga `--out`:
//   raw   73.728 bytes por cuadro por la salida estándar, para el puente que prende los LEDs (`… | led-bridge`);
//   term  la pared en la terminal;
//   png   un cuadro a un archivo (después de `--at` segundos);
//   none  sólo cuenta: cuadros, kbps y si alguno llegó mal.
// No sabe nada de Tempo ni de los paneles: lo que cambie en el dibujo no lo toca. Si se corta, vuelve a conectarse solo.

import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { connect } from 'node:net'
import { decoder, png, term } from './frames.mjs'

const o = { from: '127.0.0.1:5258', out: 'term', seconds: 0, at: 3, file: 'wall.png', 'token-file': fileURLToPath(new URL('../.data/wall-token', import.meta.url)) }
const argv = process.argv.slice(2)
for (let i = 0; i < argv.length; i++) {
  const k = argv[i].replace(/^--/, '')
  if (k === 'help' || k === 'h') {
    console.log(`tempo/wall/receive.mjs: recibe la pared de render.mjs --out serve.

  --from HOST:PUERTO        de dónde (por defecto 127.0.0.1:5258)
  --out raw|term|png|none   para el puente de los LEDs, la terminal (por defecto), un PNG o sólo contar
  --seconds N               cuánto corre (0 = siempre)
  --at N, --file RUTA       con --out png: el segundo y el archivo
  --token-file RUTA         la clave de la pared, si la pide (por defecto tempo/.data/wall-token; TEMPO_WALL_TOKEN gana)`)
    process.exit(0)
  }
  if (!(k in o)) { console.error(`no conozco --${k} (mirá --help)`); process.exit(1) }
  o[k] = typeof o[k] === 'number' ? Number(argv[++i]) : argv[++i]
}
const log = (m) => process.stderr.write(`tempo-wall-receive: ${m}\n`)
const [host, port] = [o.from.split(':')[0], Number(o.from.split(':')[1] || 5258)]
// la clave, si hay: se manda apenas se conecta (un servidor sin clave la ignora)
let token = (process.env.TEMPO_WALL_TOKEN || '').trim()
if (!token) { try { token = readFileSync(o['token-file'], 'utf8').trim() } catch { /* sin clave */ } }
const t0 = Date.now()
// lo contado: las conexiones que ya se cerraron más la de ahora
const closed = { frames: 0, keys: 0, bad: 0, bytes: 0 }
let cur = null, sock = null
const count = (k) => closed[k] + (cur ? cur.stats[k] : 0)

function finish(code = 0) {
  sock?.destroy()
  if (o.out === 'term') process.stdout.write('\x1b[0m\x1b[?25h\n')
  const secs = (Date.now() - t0) / 1000
  log(`${count('frames')} cuadros (${count('keys')} completos, ${count('bad')} descartados) · ${((count('bytes') * 8) / 1000 / secs).toFixed(0)} kbps en ${secs.toFixed(0)} s`)
  process.exit(code)
}
process.on('SIGINT', () => finish(0))
process.on('SIGTERM', () => finish(0))
if (o.out === 'raw') process.stdout.on('error', () => finish(0))
if (o.out === 'term') process.stdout.write('\x1b[2J\x1b[?25l')
if (o.seconds) setTimeout(() => finish(0), o.seconds * 1000)

function onFrame(frame) {
  if (o.out === 'raw') process.stdout.write(frame)
  else if (o.out === 'term') process.stdout.write(term(frame))
  else if (o.out === 'png' && Date.now() - t0 >= o.at * 1000) { writeFileSync(o.file, png(frame)); log(`guardado ${o.file}`); finish(0) }
}

function open() {
  if (cur) for (const k of Object.keys(closed)) closed[k] += cur.stats[k]
  const d = (cur = decoder())
  sock = connect({ host, port }, () => { if (token) sock.write(`TEMPO-WALL ${token}\n`); log(`conectado a ${host}:${port}`); open.down = false })
  sock.setNoDelay(true)
  sock.on('data', (chunk) => d.push(chunk, onFrame))
  sock.on('error', () => {})
  sock.on('close', () => {
    if (!open.down) log(`sin conexión con ${host}:${port}; se reintenta cada 2 s (la pared se queda con el último cuadro)`)
    open.down = true
    setTimeout(open, 2000)
  })
}
open()
