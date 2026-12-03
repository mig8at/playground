// LOS CUADROS DE LA PARED: el formato, la compresión y las salidas, compartidos por el que dibuja (render.mjs) y el que
// recibe (receive.mjs). Un cuadro son 384 × 64 LEDs × 3 bytes (R, G, B), fila por fila desde arriba a la izquierda.
//
// EL ENVÍO POR LA RED (Miguel, 2026-11-30: «la Pi sólo recibe, como un televisor de antes; con compresión, que casi
// todo es negro y casi no cambia»). Por TCP, un mensaje por cuadro:
//
//     1 byte   'K' cuadro completo · 'D' sólo lo que cambió (el cuadro XOR el anterior: lo igual queda en cero)
//     4 bytes  CRC-32 del cuadro ya armado (para saber que llegó bien)
//     4 bytes  largo de lo que sigue
//     N bytes  el cuadro, o la diferencia, comprimido con zlib (deflate, el de PNG)
//
// Los números van en big-endian. Un receptor que se conecta recibe primero un 'K'; después, 'D', y otro 'K' cada pocos
// segundos. Si el CRC no da, el receptor descarta hasta el siguiente 'K'. Medido con la TV (2026-11-30, 20 cuadros/s):
// sin comprimir 11.800 kbps; cada cuadro comprimido ~420; sólo los cambios ~85.

import { deflateSync, inflateSync } from 'node:zlib'

export const W = 384, H = 64, FRAME = W * H * 3
export const HEADER = 9

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
export function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }

function message(type, frame, payload) {
  const z = deflateSync(payload, { level: 6 })
  const head = Buffer.alloc(HEADER)
  head.write(type, 0, 'latin1'); head.writeUInt32BE(crc32(frame), 1); head.writeUInt32BE(z.length, 5)
  return Buffer.concat([head, z])
}
// el mensaje de un cuadro completo, y el de lo que cambió contra el anterior
export const keyMessage = (frame) => message('K', frame, frame)
export function deltaMessage(frame, prev) {
  const x = Buffer.allocUnsafe(FRAME)
  for (let i = 0; i < FRAME; i++) x[i] = frame[i] ^ prev[i]
  return message('D', frame, x)
}

// EL QUE RECIBE: junta los pedazos que llegan por TCP y devuelve cada cuadro armado (o null si hay que esperar un 'K').
export function decoder() {
  let pending = Buffer.alloc(0), frame = null
  const stats = { frames: 0, keys: 0, bad: 0, bytes: 0 }
  function push(chunk, onFrame) {
    pending = pending.length ? Buffer.concat([pending, chunk]) : chunk
    stats.bytes += chunk.length
    while (pending.length >= HEADER) {
      const len = pending.readUInt32BE(5)
      if (pending.length < HEADER + len) return
      const type = String.fromCharCode(pending[0]), crc = pending.readUInt32BE(1), body = pending.subarray(HEADER, HEADER + len)
      pending = pending.subarray(HEADER + len)
      let next = null
      try {
        const raw = inflateSync(body)
        if (raw.length !== FRAME) throw new Error('largo')
        if (type === 'K') { next = Buffer.from(raw); stats.keys++ }
        else if (type === 'D' && frame) { next = Buffer.allocUnsafe(FRAME); for (let i = 0; i < FRAME; i++) next[i] = frame[i] ^ raw[i] }
      } catch { next = null }
      if (next && crc32(next) === crc) { frame = next; stats.frames++; onFrame(frame) }
      else if (type === 'K' || frame) { stats.bad++; frame = null } // se perdió el hilo: hasta el próximo 'K'
    }
  }
  return { push, stats }
}

// ── las salidas para mirar ──
export function png(bytes) {
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, c]) }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2
  const rows = Buffer.alloc(H * (W * 3 + 1))
  for (let y = 0; y < H; y++) bytes.copy(rows, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3)
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))])
}
// La terminal: cada carácter ▀ lleva dos LEDs de alto (arriba el color del texto, abajo el del fondo) y se toma uno de
// cada dos de ancho, así la pared entra en 192 columnas × 32 líneas.
export function term(bytes) {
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
