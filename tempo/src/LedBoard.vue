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
const W = 384, H = 64, SEAM = 64
let start = performance.now(), raf = 0
watch(() => props.panel.id, () => { start = performance.now() })

// Un LED SMD2121 mide ~2,1 mm en un paso de 4 mm: el punto ocupa ~53 % del paso.
function paint(buf) {
  const cv = canvas.value
  if (!cv) return
  const dpr = window.devicePixelRatio || 1
  const pitch = Math.max(2, Math.floor((cv.clientWidth * dpr) / W))
  if (cv.width !== W * pitch) { cv.width = W * pitch; cv.height = H * pitch }
  const g = cv.getContext('2d'), s = pitch * 0.53
  g.fillStyle = '#050506'; g.fillRect(0, 0, cv.width, cv.height)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3, R = buf.d[i], G = buf.d[i + 1], B = buf.d[i + 2], lit = R | G | B
    if (lit) { g.fillStyle = `rgba(${R},${G},${B},.22)`; g.fillRect(x * pitch, y * pitch, pitch, pitch) }
    g.fillStyle = lit ? `rgb(${R},${G},${B})` : '#141418'
    g.beginPath(); g.arc(x * pitch + pitch / 2, y * pitch + pitch / 2, s / 2, 0, 6.2832); g.fill()
  }
  g.fillStyle = 'rgba(120,128,140,.35)'
  for (let x = SEAM; x < W; x += SEAM) g.fillRect(x * pitch - 0.5, 0, 1, cv.height)
  for (let y = 32; y < H; y += 32) g.fillRect(0, y * pitch - 0.5, cv.width, 1)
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
    <div class="board-bezel"><canvas ref="canvas" :aria-label="`El tablero LED mostrando ${panel.label}`"></canvas></div>
    <div v-if="caption" class="board-caption">12 paneles P4 (6 × 2) · 384 × 64 LEDs · 1,54 m × 26 cm</div>
  </div>
</template>

<style scoped>
.board { display: grid; gap: var(--space-2); justify-items: center }
.board-bezel { width: 100%; padding: 6px; border-radius: 4px; background: #2a2c31; box-shadow: 0 0 0 1px #111, 0 18px 36px -18px rgba(0,0,0,.6); box-sizing: border-box }
.board-bezel canvas { display: block; width: 100%; height: auto; aspect-ratio: 6 / 1; image-rendering: pixelated }
.board-caption { font-size: var(--text-xs); color: var(--fg-3); font-variant-numeric: tabular-nums }
</style>
