<script setup>
/* PAPEL: el motor de render de papel en capas (paper/engine.js) con un diseño de prueba. El televisor es sólo el marco;
 * detrás, una caja con profundidad donde cada recorte tiene grosor y tira sombra sobre el de atrás. Pasar el mouse por
 * encima inclina la cámara y se ve la profundidad. Sin datos de Creditop todavía. */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { mountPaper } from './paper/engine.js'
import { DESIGNS } from './paper/designs.js'
import { traceDesign } from './paper/trace.js'

const canvas = ref(null)
const designId = ref(DESIGNS[0].id)
const layers = ref(0)
const error = ref('')
let scene = null

const status = ref('')
const traced = {} // los calcos ya hechos, por diseño: calcar tarda un par de segundos
async function mount() {
  scene?.dispose()
  scene = null
  error.value = ''
  let design = DESIGNS.find((d) => d.id === designId.value) || DESIGNS[0]
  try {
    if (design.trace) {
      const t0 = performance.now()
      status.value = 'Calcando la imagen…'
      traced[design.id] ||= await traceDesign(design)
      status.value = `calcada en ${((performance.now() - t0) / 1000).toFixed(1)} s · ${traced[design.id].traced.colors} papeles`
      design = traced[design.id]
    } else status.value = ''
    if (design.id !== designId.value && !design.id.startsWith(designId.value)) return
    scene = mountPaper(canvas.value, design)
    layers.value = scene.layers
  } catch (e) { error.value = `No se pudo armar la escena: ${e.message}`; status.value = '' }
}
watch(designId, mount)
onMounted(mount)
onBeforeUnmount(() => scene?.dispose())
</script>

<template>
  <div class="paper">
    <div class="paper-bar">
      <div class="toggle-group" role="group" aria-label="Diseño">
        <button v-for="d in DESIGNS" :key="d.id" type="button" class="btn btn-ghost btn-xs" :aria-pressed="designId === d.id" @click="designId = d.id">{{ d.name }}</button>
      </div>
      <span class="hint">{{ layers }} capas de papel<template v-if="status"> · {{ status }}</template> · pasa el mouse por encima para ver la profundidad</span>
    </div>
    <div v-if="error" class="alert alert-destructive" role="alert"><div class="alert-desc"><p>{{ error }}</p></div></div>
    <canvas ref="canvas" class="paper-canvas" aria-label="Un diseño de papel en capas dentro del marco de un televisor"></canvas>
  </div>
</template>

<style scoped>
.paper { display: flex; flex-direction: column; gap: var(--space-2); height: 100%; padding: var(--space-3); box-sizing: border-box }
.paper-bar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3) }
.paper-canvas { flex: 1; min-height: 300px; width: 100%; border-radius: var(--radius-md); cursor: grab; touch-action: none }
</style>
