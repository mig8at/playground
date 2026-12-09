<script setup>
/* EL STREAM DE LA PARED, TAL COMO LLEGA (Miguel, 2026-11-30: «en el sidebar derecho ver el stream, como el JSON o como
 * lo estás enviando»). Va en el sidebar derecho con la pestaña Raspberry abierta: el último mensaje como JSON (lo que
 * dice su cabecera y lo que dio armarlo), sus primeros bytes tal como viajan, y la lista de los últimos mensajes. La
 * conexión es la misma de la pestaña (wallStream.js); «Pausar» sólo congela lo que se lee, la pared sigue. */
import { computed } from 'vue'
import { FRAME, HEADER, info, latest, messages, paused, useWallStream } from './wallStream.js'

useWallStream()

const fmt = (n, d = 0) => (n ?? 0).toLocaleString('es-CO', { maximumFractionDigits: d, minimumFractionDigits: d })
const time = (ms) => { const d = new Date(ms); return `${d.toLocaleTimeString('es-CO', { hour12: false })}.${String(d.getMilliseconds()).padStart(3, '0')}` }
const TYPE = { K: 'completo', D: 'sólo lo que cambió' }

// el último mensaje, como JSON: la cabecera que viaja y lo que dio armarlo
const latestJson = computed(() => {
  const m = latest.value
  if (!m) return ''
  return JSON.stringify({
    type: m.type,
    kind: TYPE[m.type] || '?',
    crc32: m.crc,
    length: m.length,
    bytesOnWire: m.bytes,
    decodedBytes: FRAME,
    compression: `${fmt(FRAME / m.bytes, 0)}×`,
    [m.type === 'K' ? 'ledsOn' : 'ledsChanged']: m.leds,
    crcOk: m.ok,
  }, null, 2)
})
// sus primeros bytes, como viajan: la cabecera (tipo, CRC, largo) y el comienzo del cuerpo comprimido
const hexRows = computed(() => {
  const h = latest.value?.head || []
  const rows = []
  for (let i = 0; i < h.length; i += 8) rows.push({ off: i.toString(16).padStart(4, '0'), bytes: h.slice(i, i + 8).map((b, j) => ({ hex: b.toString(16).padStart(2, '0'), part: i + j === 0 ? 'type' : i + j < 5 ? 'crc' : i + j < HEADER ? 'len' : 'body' })) })
  return rows
})
</script>

<template>
  <section class="tier channels">
    <div class="tier-title" title="Lo que llega por la red, como lo recibe la Pi: un mensaje por cuadro">
      El stream <span class="tier-count">{{ fmt(info.fps) }} cuadros/s · {{ fmt(info.kbps) }} kbps</span>
    </div>
    <div class="channel-edit">
      <div class="stream-actions">
        <button type="button" class="btn btn-ghost btn-xs" :aria-pressed="paused" @click="paused = !paused">{{ paused ? 'Seguir' : 'Pausar' }}</button>
        <span class="hint">{{ paused ? 'Congelado: la pared sigue recibiendo.' : 'Se refresca 4 veces por segundo.' }}</span>
      </div>

      <fieldset class="channel-milestones">
        <legend>El último mensaje</legend>
        <pre v-if="latestJson" class="stream-json">{{ latestJson }}</pre>
        <p v-else class="hint">Todavía no llegó ninguno.</p>
      </fieldset>

      <fieldset v-if="hexRows.length" class="channel-milestones">
        <legend>Sus primeros bytes, como viajan</legend>
        <div class="stream-hex" role="table" aria-label="Los primeros 32 bytes del último mensaje, en hexadecimal">
          <div v-for="r in hexRows" :key="r.off" class="stream-hex-row" role="row">
            <span class="stream-off">{{ r.off }}</span>
            <span v-for="(b, i) in r.bytes" :key="i" class="stream-byte" :data-part="b.part">{{ b.hex }}</span>
          </div>
        </div>
        <p class="stream-legend">
          <span data-part="type">tipo</span> <span data-part="crc">CRC-32</span> <span data-part="len">largo</span>
          <span data-part="body">cuerpo (zlib)</span>
        </p>
      </fieldset>

      <fieldset class="channel-milestones">
        <legend>Los últimos {{ messages.length }}</legend>
        <div class="stream-list" role="table" aria-label="Los últimos mensajes recibidos">
          <div class="stream-row stream-head" role="row"><span>hora</span><span>tipo</span><span>bytes</span><span>LEDs</span><span>CRC</span></div>
          <div v-for="m in messages" :key="m.seq" class="stream-row" :class="{ bad: !m.ok }" role="row">
            <span>{{ time(m.at) }}</span>
            <span class="stream-type" :data-type="m.type" :title="TYPE[m.type]">{{ m.type }}</span>
            <span>{{ fmt(m.bytes) }}</span>
            <span :title="m.type === 'K' ? 'LEDs prendidos' : 'LEDs que cambiaron'">{{ m.leds == null ? '—' : fmt(m.leds) }}</span>
            <span :title="m.ok ? 'llegó bien' : 'descartado'">{{ m.ok ? m.crc.slice(2) : '✗' }}</span>
          </div>
        </div>
        <p class="hint">K: cuadro completo ({{ info.key || 2 }} s). D: sólo lo que cambió contra el anterior. Sin comprimir, cada cuadro son {{ fmt(FRAME) }} bytes.</p>
      </fieldset>
    </div>
  </section>
</template>

<style scoped>
.stream-actions { display: flex; align-items: center; gap: var(--space-2) }
.stream-json { margin: 0; padding: var(--space-2); border-radius: var(--radius-sm); background: var(--muted); font-family: var(--font-mono); font-size: var(--text-sm); line-height: 1.45; color: var(--foreground); white-space: pre; overflow-x: auto }
.stream-hex { display: grid; gap: 2px; font-family: var(--font-mono); font-size: var(--text-sm) }
.stream-hex-row { display: flex; gap: 4px }
.stream-off { color: var(--fg-3); margin-right: 4px }
.stream-byte, .stream-legend span { padding: 0 2px; border-radius: 2px }
[data-part='type'] { background: color-mix(in oklab, var(--chart-1) 35%, transparent) }
[data-part='crc'] { background: color-mix(in oklab, var(--chart-2) 35%, transparent) }
[data-part='len'] { background: color-mix(in oklab, var(--chart-4) 35%, transparent) }
[data-part='body'] { color: var(--fg-2) }
.stream-legend { margin: var(--space-1) 0 0; font-size: var(--text-sm); display: flex; flex-wrap: wrap; gap: var(--space-2) }
.stream-list { display: grid; font-family: var(--font-mono); font-size: var(--text-sm); max-height: 360px; overflow-y: auto }
.stream-row { display: grid; grid-template-columns: 12.5ch 3ch 6ch 6ch 1fr; gap: var(--space-2); padding: 1px 0; color: var(--fg-2); font-variant-numeric: tabular-nums }
.stream-head { position: sticky; top: 0; background: var(--sidebar); color: var(--fg-3) }
.stream-row.bad { color: var(--destructive) }
.stream-type[data-type='K'] { color: var(--primary); font-weight: 700 }
</style>
