<script setup>
/* Una herramienta en una tarjeta con dos anillos (Miguel, 2026-12-17, entre tres estilos probados con sus datos):
   afuera el procesador, lleno = un núcleo entero; adentro la memoria, lleno = toda la memoria de la Mac. El color sigue
   las barras de «La Mac»: el de siempre, ámbar desde el 60 % y rojo desde el 85 %. */
import { computed } from 'vue'

const props = defineProps({
  name: { type: String, required: true },
  tag: { type: String, default: '' },
  cpu: { type: Number, default: 0 },     // 100 = un núcleo
  memMb: { type: Number, default: 0 },
  memTotalMb: { type: Number, default: 1 },
  cpuText: { type: String, default: '' },
  memText: { type: String, default: '' },
  on: { type: Boolean, default: false },
})
const level = (f) => (f >= 0.85 ? 'bad' : f >= 0.6 ? 'warn' : '')
const rings = computed(() => [
  { r: 34, f: Math.min(1, props.cpu / 100) },
  { r: 23, f: Math.min(1, props.memMb / Math.max(1, props.memTotalMb)) },
].map((x) => ({ ...x, c: 2 * Math.PI * x.r, level: level(x.f) })))
</script>

<template>
  <button type="button" class="ring-card" :class="{ on }"
          :title="`${name}: ${cpuText} de procesador (el anillo de afuera lleno es un núcleo entero) y ${memText} de memoria (el de adentro lleno es toda la Mac)`">
    <svg viewBox="0 0 80 80" aria-hidden="true">
      <template v-for="x in rings" :key="x.r">
        <circle class="ring-track" cx="40" cy="40" :r="x.r" />
        <!-- sin consumo no se dibuja: el extremo redondeado dejaría un punto -->
        <circle v-if="x.c * x.f >= 1" class="ring-fill" :class="x.level" cx="40" cy="40" :r="x.r"
                :stroke-dasharray="`${(x.c * x.f).toFixed(1)} ${x.c.toFixed(1)}`" transform="rotate(-90 40 40)" />
      </template>
    </svg>
    <span class="ring-body">
      <span class="ring-head"><span class="ring-name">{{ name }}</span><span v-if="tag" class="ring-tag">{{ tag }}</span></span>
      <span class="ring-kv"><span>procesador</span><b class="num">{{ cpuText }}</b></span>
      <span class="ring-kv"><span>memoria</span><b class="num">{{ memText }}</b></span>
    </span>
  </button>
</template>
