<script setup>
/* La línea de un período: un valor por tramo, `null` donde no hubo medición (Cockpit cerrado), que corta la línea en vez
   de inventar una recta. `max` fija el techo (la capacidad); sin él, el mayor valor. Con `interactive`, pasar el mouse
   dice qué tramo se mira (`hover`, -1 al salir) y una raya lo marca (`mark`). */
import { computed } from 'vue'

const props = defineProps({
  values: { type: Array, default: () => [] },
  max: { type: Number, default: 0 },
  interactive: { type: Boolean, default: false },
  mark: { type: Number, default: -1 },
})
const emit = defineEmits(['hover'])
const W = 120
const H = 36
const xOf = (i) => (props.values.length < 2 ? 0 : (i / (props.values.length - 1)) * W)
// los tramos seguidos con medición, cada uno su línea y su área
const segments = computed(() => {
  const v = props.values
  const real = v.filter((y) => y != null)
  if (real.length < 2) return []
  const top = Math.max(props.max || 0, ...real, 1e-9)
  const out = []
  let run = []
  v.forEach((y, i) => {
    if (y == null) { if (run.length) out.push(run); run = []; return }
    run.push(`${xOf(i).toFixed(1)},${(H - (y / top) * (H - 2) - 1).toFixed(1)}`)
  })
  if (run.length) out.push(run)
  return out.map((r) => {
    const first = r[0].split(',')[0]
    const last = r[r.length - 1].split(',')[0]
    return { line: r.join(' '), area: `${first},${H} ${r.join(' ')} ${last},${H}` }
  })
})
function onMove(e) {
  if (!props.interactive || props.values.length < 2) return
  const box = e.currentTarget.getBoundingClientRect()
  const i = Math.round(((e.clientX - box.left) / box.width) * (props.values.length - 1))
  emit('hover', Math.max(0, Math.min(props.values.length - 1, i)))
}
</script>

<template>
  <svg class="spark" :class="{ interactive }" :viewBox="`0 0 ${W} ${H}`" preserveAspectRatio="none" aria-hidden="true"
       @mousemove="onMove" @mouseleave="interactive && emit('hover', -1)">
    <template v-for="(s, k) in segments" :key="k">
      <polygon class="area" :points="s.area" />
      <polyline v-if="s.line.includes(' ')" :points="s.line" />
    </template>
    <line v-if="mark >= 0" class="mark" :x1="xOf(mark)" :x2="xOf(mark)" y1="0" :y2="H" />
  </svg>
</template>
