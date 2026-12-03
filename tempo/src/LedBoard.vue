<script setup>
/* EL TABLERO LED: la pared de 6 × 2 paneles P4 (384 × 64 LEDs, 1,54 m × 26 cm), con las costuras entre paneles, como en el
 * artifact de la tarea #141. Dibuja el panel elegido con lo que trae la API de Tempo (`data`): nada le pregunta a la base.
 * Cada vez que cambia el panel, la escena empieza de nuevo (las cifras cuentan desde cero). */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { makeBuf } from './led/engine.js'
import { drawPending, milestoneOf } from './led/panels.js'

// `still`: la vista previa chica (el sidebar derecho) se dibuja quieta en ese segundo y se anima sólo con el mouse encima:
// ocho tableros animados a la vez gastan la máquina. `caption` saca el rótulo de las medidas.
const props = defineProps({ panel: { type: Object, required: true }, data: { type: Object, default: null }, still: { type: Number, default: null }, caption: { type: Boolean, default: true } })
const canvas = ref(null)
const W = 384, H = 64
let start = performance.now(), raf = 0
watch(() => props.panel.id, () => { start = performance.now() })

// Un LED SMD2121 mide ~2,1 mm en un paso de 4 mm: el punto ocupa ~53 % del paso.
//
// PINTAR POR PÍXELES Y SÓLO LO QUE CAMBIÓ (2026-11-28, Miguel: «mira qué optimizaciones harías»). Antes cada cuadro
// dibujaba los 24.576 LEDs con `arc` + `fill` y un color armado como texto: medido en Chromium, el 90 % del trabajo del
// hilo principal (fill 17 %, arc 3 %, paint 2 % de 20 s) y ~35 % del hilo ocupado con un solo tablero. Dibujar el
// panel costaba menos del 1 %. Ahora el punto es una máscara de cobertura calculada una vez por tamaño (4 × 4 muestras
// por píxel, el mismo borde suave), cada LED se escribe en un ImageData sólo si su color cambió desde el cuadro anterior,
// y se sube nada más que el rectángulo que cambió. Las costuras van encima por CSS (`.board-seams`), así no hay que
// repintarlas.
const BG = [5, 5, 6], OFF = [20, 20, 24], GLOW = 0.22
let pitch = 0, img = null, px32 = null, prev = null, mask = null, ctx = null
function setup(cv, p) {
  pitch = p; cv.width = W * p; cv.height = H * p
  ctx = cv.getContext('2d'); img = ctx.createImageData(cv.width, cv.height); px32 = new Uint32Array(img.data.buffer)
  prev = new Int32Array(W * H).fill(-1)
  mask = new Float32Array(p * p)
  const r = (p * 0.53) / 2, c = p / 2
  for (let y = 0; y < p; y++) for (let x = 0; x < p; x++) {
    let hit = 0
    for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) {
      const dx = x + (sx + 0.5) / 4 - c, dy = y + (sy + 0.5) / 4 - c
      if (dx * dx + dy * dy <= r * r) hit++
    }
    mask[y * p + x] = hit / 16
  }
}
function paint(buf) {
  const cv = canvas.value
  if (!cv) return
  const dpr = window.devicePixelRatio || 1
  const p = Math.max(2, Math.floor((cv.clientWidth * dpr) / W))
  if (p !== pitch || cv.width !== W * p || !ctx) setup(cv, p)
  const d = buf.d, rowPx = W * p
  let x0 = W, y0 = H, x1 = -1, y1 = -1
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = y * W + x, i = k * 3, R = d[i], G = d[i + 1], B = d[i + 2], key = (R << 16) | (G << 8) | B
    if (prev[k] === key) continue
    prev[k] = key
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y
    const lit = key !== 0
    // el fondo de la celda: el halo del color (22 %) si está prendido; si no, el negro del tablero
    const bR = lit ? BG[0] + (R - BG[0]) * GLOW : BG[0], bG = lit ? BG[1] + (G - BG[1]) * GLOW : BG[1], bB = lit ? BG[2] + (B - BG[2]) * GLOW : BG[2]
    const fR = lit ? R : OFF[0], fG = lit ? G : OFF[1], fB = lit ? B : OFF[2]
    let o = y * p * rowPx + x * p
    for (let my = 0, m = 0; my < p; my++, o += rowPx) for (let mx = 0; mx < p; mx++, m++) {
      const a = mask[m]
      px32[o + mx] = 0xff000000 | ((bB + (fB - bB) * a) << 16) | ((bG + (fG - bG) * a) << 8) | (bR + (fR - bR) * a)
    }
  }
  if (x1 >= 0) ctx.putImageData(img, 0, 0, x0 * p, y0 * p, (x1 - x0 + 1) * p, (y1 - y0 + 1) * p)
}

// 20 cuadros por segundo alcanzan para un tablero LED y no gastan la máquina.
let last = 0, pinKey = null, pinStart = 0
function frame(now) {
  raf = requestAnimationFrame(frame)
  if (now - last < 50) return
  last = now
  const buf = makeBuf(W, H), t = (now - start) / 1000
  // EL MOMENTO GANA AL FONDO (Miguel, 2026-11-28: «los momentos tienen más prioridad que el fondo»): con el mouse sobre una
  // marca de la línea de tiempo, se muestra ese momento en cualquier panel, no sólo en las mezclas (que lo hacen solas)
  const pin = props.panel.draw && !props.panel.channel ? props.data?.pin : null
  const pinMilestone = pin && milestoneOf(pin.type)
  if (pinMilestone) {
    if (pinKey !== pin) { pinKey = pin; pinStart = now }
    pinMilestone.cut(buf, (now - pinStart) / 1000, props.data, pin)
    paint(buf)
    return
  }
  pinKey = null
  if (props.panel.draw) props.panel.draw(buf, t, props.data)
  else drawPending(buf, t, props.panel)
  paint(buf)
}
function drawStill() {
  const buf = makeBuf(W, H)
  if (props.panel.draw) props.panel.draw(buf, props.still, props.data)
  paint(buf)
}
const hover = ref(false)
function enter() { if (props.still == null) return; hover.value = true; start = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(frame) }
function leave() { if (props.still == null) return; hover.value = false; cancelAnimationFrame(raf); drawStill() }
watch(() => props.data, () => { if (props.still != null && !hover.value) drawStill() })
onMounted(() => { if (props.still == null) raf = requestAnimationFrame(frame); else drawStill() })
onBeforeUnmount(() => cancelAnimationFrame(raf))
</script>

<template>
  <div class="board" @mouseenter="enter" @mouseleave="leave">
    <div class="board-bezel"><div class="board-screen"><canvas ref="canvas" :aria-label="`El tablero LED mostrando ${panel.label}`"></canvas></div></div>
    <div v-if="caption" class="board-caption">12 paneles P4 (6 × 2) · 384 × 64 LEDs · 1,54 m × 26 cm</div>
  </div>
</template>

<style scoped>
.board { display: grid; gap: var(--space-2); justify-items: center }
.board-bezel { width: 100%; padding: 6px; border-radius: 4px; background: #2a2c31; box-shadow: 0 0 0 1px #111, 0 18px 36px -18px rgba(0,0,0,.6); box-sizing: border-box }
/* las costuras entre los 6 × 2 paneles P4 (cada 64 LEDs): encima del lienzo, para no repintarlas en cada cuadro */
.board-screen {
  position: relative;
  --led-seam: #78808c59; /* la costura entre paneles: el tablero es siempre oscuro, no sigue al tema */
}
.board-screen::before, .board-screen::after { content: ''; position: absolute; inset: 0; pointer-events: none; z-index: 1 }
.board-screen::before { right: calc(100% / 6); background: linear-gradient(90deg, transparent calc(100% - 1px), var(--led-seam) 0) 0 0 / 20% 100% }
.board-screen::after { background: linear-gradient(transparent calc(50% - .5px), var(--led-seam) 0 calc(50% + .5px), transparent 0) }
.board-bezel canvas { display: block; width: 100%; height: auto; aspect-ratio: 6 / 1; image-rendering: pixelated }
.board-caption { font-size: var(--text-xs); color: var(--fg-3); font-variant-numeric: tabular-nums }
</style>
