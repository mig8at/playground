<script setup>
/* LA PESTAÑA RASPBERRY (Miguel, 2026-11-30: «una pestaña para ver cómo se renderizaría al final en los paneles»).
 * Muestra lo que recibe la Pi, no lo que dibuja la interfaz: se conecta a la pared servida (`wall/render.mjs --out serve`,
 * que `make tempo` levanta sola; por HTTP en /wall/frames) y arma cada cuadro con el mismo formato que la Pi
 * (`wall/frames.mjs`: 'K' completo, 'D' sólo lo que cambió, CRC-32 y zlib). Si algo se pierde en el camino, se ve acá
 * igual que allá: la pared se queda con el último cuadro. */
import { computed } from 'vue'
import LedBoard from './LedBoard.vue'
import { info, status, useWallStream, wallFrame } from './wallStream.js'

// la conexión es compartida con el sidebar derecho (el stream tal como llega): wallStream.js
useWallStream()
// el tablero dibuja este «panel» 20 veces por segundo: copia el último cuadro que llegó
const wallPanel = { id: 'raspberry', label: 'Raspberry', draw(b) { const f = wallFrame(); if (f) b.d.set(f) } }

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
.rpi-status { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); font-size: var(--text-base); color: var(--fg-2) }
.rpi-status b { color: var(--foreground) }
.rpi-nums { font-variant-numeric: tabular-nums; color: var(--fg-3) }
.rpi-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--fg-3) }
.rpi-status[data-status='live'] .rpi-dot { background: var(--primary) }
.rpi-status[data-status='stalled'] .rpi-dot { background: var(--chart-4) }
.rpi-status[data-status='down'] .rpi-dot { background: var(--destructive) }
.rpi-section { display: grid; gap: var(--space-2); max-width: 72ch }
.rpi-section h3 { margin: 0; font-size: var(--text-body); font-weight: 600; color: var(--foreground) }
.rpi-section p { margin: 0; font-size: var(--text-base); line-height: 1.5; color: var(--fg-2) }
.rpi-wall { display: grid; grid-template-columns: repeat(6, 1fr); gap: 3px; max-width: 560px }
.rpi-panel { aspect-ratio: 2 / 1; display: grid; place-content: center; text-align: center; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--muted); font-size: var(--text-xs); color: var(--fg-3) }
.rpi-panel b { font-size: var(--text-xs); color: var(--foreground) }
.rpi-path { margin: 0; padding-left: var(--space-4); display: grid; gap: var(--space-1); font-size: var(--text-base); color: var(--fg-2) }
</style>
