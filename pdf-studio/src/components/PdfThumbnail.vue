<script setup lang="ts">
// La primera página de la plantilla de un documento, dibujada con pdf.js desde el servicio del ambiente.
import { ref, onMounted, watch } from 'vue'
import { FileText } from 'lucide-vue-next'
import { api } from '../services/api'
import { withPdf } from '../services/pdf'

const props = defineProps<{ projectId: string; docId: string }>()
const src = ref<string | null>(null)
const state = ref<'loading' | 'ok' | 'failed'>('loading')

const load = async () => {
  state.value = 'loading'
  try {
    const data = await api.getTemplate(props.projectId, props.docId)
    src.value = await withPdf(data, async doc => {
    const page = await doc.getPage(1)
    const viewport = page.getViewport({ scale: 0.6 })
    const canvas = document.createElement('canvas')
    canvas.width = viewport.width
    canvas.height = viewport.height
    // `intent: 'print'`: pdf.js pinta sin esperar requestAnimationFrame, que no llega con la ventana oculta o detrás de
    // otra (Claude prepara un documento sin que la app esté al frente).
    await page.render({ canvasContext: canvas.getContext('2d')!, viewport, intent: 'print' }).promise
    return canvas.toDataURL('image/png')
    })
    state.value = 'ok'
  } catch {
    state.value = 'failed'
  }
}
onMounted(load)
watch(() => [props.projectId, props.docId], load)
</script>

<template>
  <div class="w-full h-full bg-surface2 rounded-md overflow-hidden flex items-center justify-center border border-border">
    <div v-if="state === 'loading'" class="w-full h-full bg-surface2 animate-pulse" />
    <img v-else-if="src" :src="src" class="w-full h-full object-cover object-top bg-white" alt="" loading="lazy" />
    <FileText v-else class="w-6 h-6 text-text3" stroke-width="1.5" />
  </div>
</template>
