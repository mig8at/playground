<script setup>
/* La línea de la última hora: un punto por minuto. `max` fija el techo (la capacidad); sin él, el mayor valor. */
import { computed } from 'vue'

const props = defineProps({ values: { type: Array, default: () => [] }, max: { type: Number, default: 0 } })
const W = 120
const H = 36
const points = computed(() => {
  const v = props.values
  if (v.length < 2) return ''
  const top = Math.max(props.max || 0, ...v, 1e-9)
  return v.map((y, i) => `${((i / (v.length - 1)) * W).toFixed(1)},${(H - (y / top) * (H - 2) - 1).toFixed(1)}`).join(' ')
})
</script>

<template>
  <svg class="spark" :viewBox="`0 0 ${W} ${H}`" preserveAspectRatio="none" aria-hidden="true">
    <template v-if="points">
      <polygon class="area" :points="`0,${H} ${points} ${W},${H}`" />
      <polyline :points="points" />
    </template>
  </svg>
</template>
