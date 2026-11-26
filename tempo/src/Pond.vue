<script setup>
/* EL ESTANQUE, EN MODO PRUEBA: reproduce un día de la memoria de Tempo con los sapitos de la pantalla de notificaciones.
 * Cada solicitud es un sapito que entra a la hora en que entró; salta a «Entidad» si eligió una; llega a «Venta» a la
 * hora exacta de su venta. El que no compra, se cae al agua.
 *
 * Qué es real y qué no: la hora de entrada y la de venta salen de la base. La memoria no tiene la hora del paso a la
 * entidad ni la del abandono: el salto intermedio y la caída se ubican unos minutos después de entrar (ver `plan`).
 * El tiempo va comprimido (×60 = un minuto por segundo); las animaciones duran lo mismo a cualquier velocidad. */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const which = ref('today')
const day = ref(null)
const error = ref('')
const speed = ref(300)
const playing = ref(true)
const t = ref(0)          // la hora simulada, en ms
const canvas = ref(null)
const SPEEDS = [60, 300, 900, 1800]
const IDLES = [5, 15]
const idle = ref(5) // minutos quieto en una hoja antes de darlo por perdido

async function load() {
  error.value = ''
  try {
    const res = await fetch(`/api/day?d=${which.value}`)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const d = await res.json()
    day.value = { start: new Date(d.start).getTime(), end: new Date(d.end).getTime(), requests: d.requests.map(plan) }
    // Arranca a las 6 de la mañana: antes casi no pasa nada.
    t.value = Math.min(day.value.start + 6 * 3600e3, day.value.end)
    playing.value = true
  } catch (e) { error.value = `No pude leer el día: ${e.message}` }
}
watch(which, load)

// EL PLAN DE CADA SAPITO: en qué momento (simulado) hace cada cosa. MIN es un minuto.
const MIN = 60e3
function plan(r) {
  const sold = !!r.d
  const p = { id: r.id, in: r.c, sold, sale: r.d || 0, lender: r.l || sold }
  if (sold) {
    // del día anterior: aparece ya en «Entidad» al empezar el día
    p.toEntity = r.c + Math.max(1 * MIN, 0.4 * (r.d - r.c))
  } else {
    p.toEntity = p.lender ? r.c + 3 * MIN : 0
  }
  return p
}

// ── el dibujo ──
const W = 1200, H = 440, TY = 300, RX = 92, RY = 22
const PADS = [230, 640, 1040]
const LABELS = ['Entran', 'Entidad', 'Venta']
const hash = (n) => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x) }
const ease = (x) => (x < 0 ? 0 : x > 1 ? 1 : 1 - (1 - x) ** 3)

function frog(c, x, y, pose, rot = 0, sc = 1.05) {
  c.save(); c.translate(x, y); c.rotate(rot); c.scale(sc, sc)
  c.fillStyle = '#4c962b'
  if (pose === 'hop') { for (const s of [-1, 1]) { c.beginPath(); c.ellipse(s * 20, 6, 8, 20, s * -0.5, 0, 6.283); c.fill(); c.beginPath(); c.ellipse(s * 30, 22, 11, 5, 0, 0, 6.283); c.fill() } }
  else { for (const s of [-1, 1]) { c.beginPath(); c.ellipse(s * 24, -8, 15, 10, 0, 0, 6.283); c.fill(); c.beginPath(); c.ellipse(s * 30, -1, 12, 4, 0, 0, 6.283); c.fill() } }
  c.fillStyle = '#8ad94f'; c.beginPath(); c.ellipse(0, -24, 29, 22, 0, 0, 6.283); c.fill()
  c.fillStyle = '#dcf6ad'; c.beginPath(); c.ellipse(0, -16, 17, 11, 0, 0, 6.283); c.fill()
  for (const s of [-1, 1]) {
    c.fillStyle = '#8ad94f'; c.beginPath(); c.arc(s * 14, -42, 10, 0, 6.283); c.fill()
    c.fillStyle = '#fff'; c.beginPath(); c.arc(s * 14, -43, 6.5, 0, 6.283); c.fill()
    c.fillStyle = '#15181d'; c.beginPath(); c.arc(s * 14 + 1.5, -42, 3.4, 0, 6.283); c.fill()
  }
  c.strokeStyle = '#4c962b'; c.lineWidth = 2.5; c.lineCap = 'round'; c.beginPath(); c.arc(0, -30, 9, 0.35, 2.79); c.stroke()
  c.restore()
}

// Dónde está cada sapito a la hora `now`. hop = cuánto dura un salto en tiempo simulado (0,6 s de pared). idle = cuánto
// puede quedarse quieto en una hoja: pasado eso, la persona se fue y el sapito SE PIERDE (se cae al agua). Si después
// retoma (salta a la hoja siguiente o compra), REAPARECE en su hoja un momento antes de saltar.
function place(p, now, hop, idle, dayStart) {
  const jx = (k) => (hash(p.id * 7 + k) - 0.5) * RX * 1.3
  const at0 = PADS[0] + jx(0), at1 = PADS[1] + jx(1), at2 = PADS[2] + jx(2)
  const early = p.in < dayStart // entró antes del día: aparece en «Entidad»
  const start = early ? dayStart : p.in
  if (now < start) return null
  const lerp = (a, b, f) => a + (b - a) * f
  const jump = (xa, xb, f) => ({ x: lerp(xa, xb, f), y: TY - 6 - 110 * 4 * f * (1 - f), pose: 'hop' })
  // Esperar en una hoja desde `from` hasta `until` (0: no hay siguiente paso). null = se fue; undefined = ya siguió.
  const wait = (x, stage, from, until) => {
    if (until && now >= until) return undefined
    const lost = from + idle
    if (now < lost || (until && until - from <= idle)) return { x, y: TY - 6, pose: 'sit', stage }
    const f = (now - lost) / hop
    if (f < 0.8) return { x: x + f * 70, y: TY - 6 - 140 * f + 420 * f * f, pose: 'hop', rot: f * 6, stage, lost: true }
    if (f < 2) return { x: x + 56, y: TY + 60, splash: (f - 0.8) / 1.2, stage, lost: true }
    const back = until ? (now - (until - hop * 1.2)) / (hop * 1.2) : -1
    if (back >= 0) return { x, y: TY - 6, pose: 'sit', stage, back }
    return null
  }
  let x = early ? at1 : -60, stage = early ? 1 : -1, cursor = start
  if (!early) {
    const run = Math.min(1, (now - start) / (hop * 1.4))
    if (run < 1) return { x: lerp(-60, at0, run), y: TY - 6 - Math.abs(Math.sin(run * 9)) * 16, pose: 'hop', stage: -1 }
    x = at0; stage = 0; cursor = start + hop * 1.4
  }
  if (stage === 0) {
    const s = p.toEntity ? Math.max(p.toEntity, cursor) : 0
    const w = wait(x, 0, cursor, s)
    if (w !== undefined) return w
    if (now < s + hop) return { ...jump(x, at1, (now - s) / hop), stage: 0.5 }
    x = at1; stage = 1; cursor = s + hop
  }
  const s = p.sold ? Math.max(p.sale, cursor) : 0
  const w = wait(x, 1, cursor, s)
  if (w !== undefined) return w
  if (now < s + hop) return { ...jump(x, at2, (now - s) / hop), stage: 1.5 }
  if (now < s + hop * 2.6) return { x: at2, y: TY - 6, pose: 'sit', stage: 2, sale: (now - s - hop) / (hop * 1.6) }
  return null
}

let raf = 0, last = 0
function frame(ts) {
  raf = requestAnimationFrame(frame)
  const dt = last ? Math.min(100, ts - last) : 0
  last = ts
  const d = day.value
  const el = canvas.value
  if (!el || !d) return
  if (playing.value) {
    t.value = Math.min(d.end, t.value + dt * speed.value)
    if (t.value >= d.end) playing.value = false
  }
  const dpr = window.devicePixelRatio || 1
  const cw = el.clientWidth, ch = el.clientHeight
  if (el.width !== Math.round(cw * dpr) || el.height !== Math.round(ch * dpr)) { el.width = Math.round(cw * dpr); el.height = Math.round(ch * dpr) }
  const c = el.getContext('2d')
  const k = Math.min((cw * dpr) / W, (ch * dpr) / H)
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, el.width, el.height)
  c.setTransform(k, 0, 0, k, (cw * dpr - W * k) / 2, (ch * dpr - H * k) / 2)
  const css = getComputedStyle(document.documentElement)
  const ink = css.getPropertyValue('--foreground').trim() || '#eee'
  const mut = css.getPropertyValue('--muted-foreground').trim() || '#999'
  const good = css.getPropertyValue('--status-ok').trim() || '#4ade80'
  const now = t.value, hop = 0.6 * speed.value * 1000
  const wall = ts / 1000

  // los contadores: lo que ya pasó a esta hora
  const counts = [0, 0, 0], glow = [0, 0, 0], frogs = []
  for (const p of d.requests) {
    if (p.in >= d.start && p.in <= now) counts[0]++
    if (p.toEntity && p.toEntity <= now && p.in >= d.start) counts[1]++
    if (p.sold && p.sale <= now) counts[2]++
    const st = place(p, now, hop, idle.value * MIN, d.start)
    if (!st) continue
    if (st.stage === 0.5 || st.stage === 1.5) glow[Math.ceil(st.stage)] = 1
    frogs.push(st)
  }

  // el agua
  const g = c.createLinearGradient(0, TY - 40, 0, H); g.addColorStop(0, '#10293a'); g.addColorStop(1, 'rgba(16,41,58,0)')
  c.fillStyle = g; c.beginPath(); c.moveTo(0, H)
  for (let x = 0; x <= W; x += 20) c.lineTo(x, TY - 30 + Math.sin(x / 90 + wall * 1.6) * 5)
  c.lineTo(W, H); c.fill()
  c.strokeStyle = 'rgba(130,200,235,.16)'; c.lineWidth = 3
  for (let r = 0; r < 3; r++) { c.beginPath(); for (let x = 0; x <= W; x += 16) { const y = TY + 14 + r * 32 + Math.sin(x / (60 + r * 20) - wall * (1.2 + r * 0.3)) * 5; x ? c.lineTo(x, y) : c.moveTo(x, y) } c.stroke() }
  // las hojas
  PADS.forEach((x, q) => {
    c.fillStyle = 'rgba(0,0,0,.2)'; c.beginPath(); c.ellipse(x + 6, TY + 10, RX, RY, 0, 0, 6.283); c.fill()
    c.fillStyle = '#1f6b3f'; c.beginPath(); c.moveTo(x, TY); c.ellipse(x, TY, RX, RY, 0, -0.2, 6.283 - 0.75); c.closePath(); c.fill()
    c.strokeStyle = glow[q] ? good : '#46b06c'; c.lineWidth = glow[q] ? 5 : 3; c.beginPath(); c.ellipse(x, TY, RX, RY, 0, -0.2, 6.283 - 0.75); c.stroke()
    if (q === 2) { c.fillStyle = '#ff8ec2'; for (let a = 0; a < 6.28; a += 1.047) { c.beginPath(); c.ellipse(x - 52 + Math.cos(a) * 10, TY - 12 + Math.sin(a) * 6, 11, 6, a, 0, 6.283); c.fill() } c.fillStyle = '#f7d34a'; c.beginPath(); c.arc(x - 52, TY - 12, 5, 0, 6.283); c.fill() }
    c.textAlign = 'center'
    c.fillStyle = q === 2 ? good : ink; c.font = '600 54px "Space Grotesk", system-ui, sans-serif'
    c.fillText(counts[q].toLocaleString('es-CO'), x, 92)
    c.fillStyle = mut; c.font = '400 22px Inter, system-ui, sans-serif'
    c.fillText(LABELS[q], x, 124)
  })
  // los sapitos (atrás los de más arriba) y lo que dejan
  frogs.sort((a, b) => a.y - b.y)
  for (const f of frogs) {
    if (f.splash != null) {
      const s = f.splash
      c.strokeStyle = `rgba(130,200,235,${(0.8 * (1 - s)).toFixed(2)})`; c.lineWidth = 3
      c.beginPath(); c.ellipse(f.x, f.y, 14 + s * 90, 4 + s * 18, 0, 0, 6.283); c.stroke()
      continue
    }
    if (f.back != null) {                                    // reaparece: sube del agua, con su onda
      const b = Math.min(1, f.back)
      c.strokeStyle = `rgba(130,200,235,${(0.7 * (1 - b)).toFixed(2)})`; c.lineWidth = 3
      c.beginPath(); c.ellipse(f.x, f.y + 6, 20 + b * 50, 5 + b * 10, 0, 0, 6.283); c.stroke()
      c.globalAlpha = b; frog(c, f.x, f.y + (1 - b) * 30, 'sit', 0, 1.05 * (0.5 + 0.5 * b)); c.globalAlpha = 1
      continue
    }
    if (f.lost) c.globalAlpha = 0.75
    frog(c, f.x, f.y, f.pose, f.rot || 0)
    c.globalAlpha = 1
    if (f.sale != null && f.sale < 1) {
      c.globalAlpha = 1 - f.sale; c.fillStyle = good; c.font = '700 34px "Space Grotesk", system-ui, sans-serif'; c.textAlign = 'center'
      c.fillText('+1', f.x, f.y - 90 - f.sale * 40); c.globalAlpha = 1
    }
  }
}

const clock = computed(() => (day.value ? new Date(t.value).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hour12: false }) : '--:--'))
const progress = computed({
  get: () => (day.value ? (t.value - day.value.start) / (day.value.end - day.value.start) : 0),
  set: (v) => { if (day.value) t.value = day.value.start + v * (day.value.end - day.value.start) },
})
function restart() { if (day.value) { t.value = day.value.start + 6 * 3600e3; playing.value = true } }

onMounted(() => { load(); raf = requestAnimationFrame(frame) })
onBeforeUnmount(() => cancelAnimationFrame(raf))
</script>

<template>
  <div class="pond">
    <div class="pond-bar">
      <div class="toggle-group" role="group" aria-label="Qué día">
        <button type="button" class="btn btn-ghost btn-xs" :aria-pressed="which === 'today'" @click="which = 'today'">Hoy</button>
        <button type="button" class="btn btn-ghost btn-xs" :aria-pressed="which === 'yesterday'" @click="which = 'yesterday'">Ayer</button>
      </div>
      <span class="pond-clock">{{ clock }}</span>
      <button type="button" class="btn btn-outline btn-xs" @click="playing = !playing">{{ playing ? 'Pausa' : 'Seguir' }}</button>
      <button type="button" class="btn btn-ghost btn-xs" title="Volver a las 6 de la mañana" @click="restart">Desde las 6</button>
      <div class="toggle-group" role="group" aria-label="Cuándo se pierde un sapito quieto">
        <span class="pond-label">Se pierde a los</span>
        <button v-for="m in IDLES" :key="m" type="button" class="btn btn-ghost btn-xs" :aria-pressed="idle === m" :title="`Un sapito quieto ${m} minutos en una hoja se da por perdido; si retoma, reaparece`" @click="idle = m">{{ m }} min</button>
      </div>
      <div class="toggle-group" role="group" aria-label="Velocidad">
        <button v-for="s in SPEEDS" :key="s" type="button" class="btn btn-ghost btn-xs" :aria-pressed="speed === s" :title="`${s / 60} min por segundo`" @click="speed = s">×{{ s }}</button>
      </div>
    </div>
    <input v-model.number="progress" class="pond-scrub" type="range" min="0" max="1" step="0.001" aria-label="La hora del día" />
    <div v-if="error" class="alert alert-destructive" role="alert"><div class="alert-desc"><p>{{ error }}</p></div></div>
    <canvas ref="canvas" class="pond-canvas" aria-label="El estanque: las solicitudes del día como sapitos"></canvas>
    <p class="hint pond-note">Modo prueba. Reales: la hora en que entra cada solicitud y la hora de cada venta. Aproximado: el salto a «Entidad», unos minutos después de entrar (la memoria no tiene esa hora). Un sapito quieto en su hoja más de lo elegido se da por perdido y se cae; si después retoma, reaparece justo antes de saltar.</p>
  </div>
</template>

<style scoped>
.pond { display: flex; flex-direction: column; gap: var(--space-2); height: 100%; padding: var(--space-3); box-sizing: border-box }
.pond-bar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3) }
.pond-label { font-size: var(--text-xs); color: var(--fg-3); margin-right: 2px }
.pond-clock { font-size: 22px; font-weight: 600; font-variant-numeric: tabular-nums; min-width: 4.5ch }
.pond-scrub { width: 100%; accent-color: var(--primary) }
.pond-canvas { flex: 1; min-height: 260px; width: 100%; border-radius: var(--radius-md); background: color-mix(in oklab, var(--foreground) 3%, transparent) }
.pond-note { margin: 0 }
</style>
