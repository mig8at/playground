<script setup lang="ts">
// Un documento guardado, tal como está en el servicio del ambiente: su plantilla con los campos del mapper encima.
// No se edita a mano ni por Claude: para cambiarlo se vuelve a armar con el asistente (Claude puede mirarlo con
// `bin/studio fields|shot`). «Exportar» lo baja como .zip (plantilla, mapper y sus ids del catálogo) para importarlo en
// otro ambiente.
import { ref, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ChevronLeft, Download, Loader2, Trash2 } from 'lucide-vue-next'
import { useStudio } from '../store/studio'
import { api } from '../services/api'
import { currentEnv } from '../services/env'
import { mapperToDetected, type PageSize } from '../auto/mapper'
import { withPdf } from '../services/pdf'
import type { Detected } from '../auto/detect'
import DocReview from '../components/DocReview.vue'

const props = defineProps<{ projectId: string; docId: string }>()
const router = useRouter()
const store = useStudio()

const loading = ref(true)
// Cuánto va de la carga, para decirlo mientras tanto.
const progress = ref('')
const error = ref('')
const pageImages = ref<string[]>([])
const pageDetected = ref<Detected[][]>([])
const pageSizes = ref<PageSize[]>([])
const mapper = ref<any>(null)
const exporting = ref(false)

const load = async () => {
  loading.value = true
  error.value = ''
  try {
    progress.value = 'Leyendo la plantilla y el mapper'
    if (!store.catalogLoaded) await store.loadCatalog()
    const [tpl, map] = await Promise.all([api.getTemplate(props.projectId, props.docId), api.getMapper(props.projectId, props.docId)])
    mapper.value = map
    const images: string[] = []
    const sizes: PageSize[] = []
    await withPdf(tpl, async doc => { for (let n = 1; n <= doc.numPages; n++) {
      progress.value = `Pintando la página ${n} de ${doc.numPages}`
      const page = await doc.getPage(n)
      const base = page.getViewport({ scale: 1 })
      sizes.push({ w: base.width, h: base.height })
      const viewport = page.getViewport({ scale: 1.4 })
      const canvas = document.createElement('canvas')
      canvas.width = viewport.width
      canvas.height = viewport.height
      // `intent: 'print'`: pdf.js pinta sin esperar requestAnimationFrame, que no llega con la ventana oculta o detrás
      // de otra.
      await page.render({ canvasContext: canvas.getContext('2d')!, viewport, intent: 'print' }).promise
      images.push(canvas.toDataURL('image/png'))
    } })
    pageImages.value = images
    pageDetected.value = mapperToDetected(map, sizes)
    pageSizes.value = sizes
  } catch (e: any) {
    error.value = `No se pudo abrir «${props.docId}» en ${currentEnv.label}: ${e?.message || e}`
  } finally {
    loading.value = false
  }
}
onMounted(load)
watch(() => [props.projectId, props.docId], load)

const exportDoc = async () => {
  exporting.value = true
  await store.exportZip(props.projectId, props.docId)
  exporting.value = false
}

const remove = async () => {
  if (await store.deleteDocument(props.projectId, props.docId)) router.push(`/project/${props.projectId}`)
}
</script>

<template>
  <div class="assistant">
    <header class="as-head">
      <button class="as-icon" title="Volver al proyecto" @click="router.push(`/project/${props.projectId}`)"><ChevronLeft class="w-4 h-4" /></button>
      <a class="as-crumb link" title="Todos los proyectos" @click="router.push('/')">Proyectos</a>
      <span class="as-crumb-sep">/</span>
      <a class="as-crumb link" :title="`Los documentos de ${props.projectId}`" @click="router.push(`/project/${props.projectId}`)">{{ props.projectId }}</a>
      <span class="as-crumb-sep">/</span>
      <span class="as-crumb strong">{{ props.docId }}</span>
      <span class="grow" style="flex: 1" />
      <button class="as-ghost" :disabled="!mapper || exporting" title="La plantilla, el mapper y sus ids del catálogo, en un .zip para importar en otro ambiente" @click="exportDoc">
        <Loader2 v-if="exporting" class="w-3.5 h-3.5 spin" /><Download v-else class="w-3.5 h-3.5" /> Exportar
      </button>
      <button class="as-ghost danger" @click="remove"><Trash2 class="w-3.5 h-3.5" /> Eliminar</button>
    </header>

    <main v-if="loading" class="as-center as-loading">
      <Loader2 class="w-5 h-5 spin" />
      <div class="as-intro"><h1>Abriendo {{ props.docId }}</h1><p>{{ progress || '…' }} · {{ currentEnv.label }}</p></div>
    </main>
    <main v-else-if="error" class="as-center">
      <div class="as-intro"><h1>No se pudo abrir</h1><p>{{ error }}</p></div>
      <button class="as-ghost" @click="load">Reintentar</button>
    </main>
    <DocReview v-else :page-images="pageImages" :page-detected="pageDetected" :page-sizes="pageSizes" :file-name="`${props.docId}.pdf`">
    </DocReview>

  </div>
</template>

