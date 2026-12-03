<script setup lang="ts">
// Los documentos de un proyecto. Uno nuevo se arma con el asistente desde la referencia de la entidad, o se importa
// de otro ambiente («Importar documento», un .zip exportado: entra a este proyecto). Cada tarjeta exporta su documento.
import { ref, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useStudio } from '../store/studio'
import { api } from '../services/api'
import { currentEnv } from '../services/env'
import { Sparkles, Trash2, Library, Download, Upload, Loader2 } from 'lucide-vue-next'
import PdfThumbnail from '../components/PdfThumbnail.vue'

const props = defineProps<{ projectId: string }>()
const router = useRouter()
const store = useStudio()
const loading = ref(true)
const fieldCounts = ref<Record<string, number>>({})

const load = async () => {
  loading.value = true
  await store.loadDocuments(props.projectId)
  loading.value = false
  for (const d of store.documents) {
    api.getMapper(props.projectId, d).then(m => {
      fieldCounts.value[d] = Object.keys(m).filter(k => /^\d+$/.test(k)).reduce((n, k) => n + (m[k]?.fields?.length || 0), 0)
    }).catch(() => {})
  }
}
onMounted(load)
watch(() => props.projectId, load)

const importing = ref(false)
const importHere = async () => {
  importing.value = true
  const saved = await store.importZip(props.projectId)
  importing.value = false
  if (saved.length) load()
}
const exporting = ref<string | null>(null)
const exportDoc = async (e: Event, d: string) => {
  e.stopPropagation()
  exporting.value = d
  await store.exportZip(props.projectId, d)
  exporting.value = null
}

const remove = async (e: Event, d: string) => {
  e.stopPropagation()
  await store.deleteDocument(props.projectId, d)
}
</script>

<template>
  <div class="ls">
    <div class="ls-top">
      <span class="ls-brand"><img class="logo" src="/favicon.svg" alt="" /></span>
      <span class="ls-crumb"><a @click="router.push('/')">Proyectos</a></span>
      <span class="ls-sep">/</span>
      <span class="ls-crumb" style="color: var(--text); font-weight: 600">{{ props.projectId }}</span>
      <span class="grow" />
      <button class="ls-btn" @click="router.push('/catalog')"><Library class="w-3.5 h-3.5" /> Catálogo <span class="n">{{ store.catalog.fields.length }}</span></button>
    </div>
    <main class="ls-main">
      <div class="ls-head">
        <div>
          <h1>Documentos</h1>
          <p>{{ props.projectId }} en {{ currentEnv.label }}. Abrí uno para verlo con datos demo; para pasarlos a otro ambiente, exportalos e importalos allá.</p>
        </div>
        <span class="grow" />
        <button class="ls-btn" :disabled="importing" :title="`Subir a ${props.projectId} el documento de un .zip exportado de otro ambiente`" @click="importHere">
          <Loader2 v-if="importing" class="w-3.5 h-3.5 spin" /><Upload v-else class="w-3.5 h-3.5" /> Importar documento
        </button>
      </div>
      <div class="ls-grid">
        <button class="ls-new" @click="router.push(`/project/${props.projectId}/new`)">
          <span class="ic"><Sparkles class="w-4 h-4" /></span>
          <span class="t1">Nuevo documento</span>
          <span class="t2">Cargá la referencia de la entidad: los campos, la plantilla y el mapper se arman solos.</span>
        </button>
        <template v-if="loading"><div v-for="i in 3" :key="i" class="ls-skel" /></template>
        <div v-for="d in store.documents" v-else :key="d" class="ls-card" @click="router.push(`/project/${props.projectId}/doc/${d}`)">
          <div class="thumb"><PdfThumbnail :project-id="props.projectId" :doc-id="d" /></div>
          <div>
            <div class="name">{{ d }}</div>
            <div class="meta">{{ fieldCounts[d] === undefined ? '…' : `${fieldCounts[d]} campos` }}</div>
          </div>
          <div class="acts">
            <button :title="`Exportar ${d}: la plantilla, el mapper y sus ids del catálogo en un .zip`" :disabled="exporting === d" @click="exportDoc($event, d)">
              <Loader2 v-if="exporting === d" class="w-3.5 h-3.5 spin" /><Download v-else class="w-3.5 h-3.5" />
            </button>
            <button class="danger" title="Eliminar documento" @click="remove($event, d)"><Trash2 class="w-3.5 h-3.5" /></button>
          </div>
        </div>
      </div>
    </main>
  </div>
</template>
