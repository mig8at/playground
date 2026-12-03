<script setup lang="ts">
// Los proyectos del ambiente (un proyecto agrupa los documentos de una entidad o un flujo). Cada tarjeta exporta su
// proyecto entero como .zip; «Importar proyecto» sube uno exportado de otro ambiente (la carpeta del .zip dice a qué
// proyecto va cada documento).
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useStudio } from '../store/studio'
import { api } from '../services/api'
import { currentEnv } from '../services/env'
import { Folder, Plus, Trash2, Library, Upload, Download, Loader2, FileCheck2 } from 'lucide-vue-next'

const store = useStudio()
const router = useRouter()
const loading = ref(true)
const counts = ref<Record<string, number>>({})

const load = async () => {
  await store.loadProjects()
  loading.value = false
  for (const p of store.projects) api.getDocuments(p).then(r => { counts.value[p] = r.documents?.length || 0 })
}
onMounted(load)
const importing = ref(false)
const importZip = async () => {
  importing.value = true
  const saved = await store.importZip()
  importing.value = false
  if (saved.length) load()
}

// Un proyecto nuevo nace con su primer documento: se va directo al asistente.
const newProject = async () => {
  const name = await store.promptInput('Nombre del proyecto (la entidad o el flujo):', '', { title: 'Nuevo proyecto', confirmText: 'Crear' })
  const id = name?.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  if (id) router.push(`/project/${id}/new`)
}
const exporting = ref<string | null>(null)
const exportProject = async (e: Event, p: string) => {
  e.stopPropagation()
  exporting.value = p
  await store.exportZip(p)
  exporting.value = null
}
// Los documentos del proyecto llenos con datos demo, para compartir con el equipo y que los revisen.
const generating = ref<string | null>(null)
const downloadExamples = async (e: Event, p: string) => {
  e.stopPropagation()
  generating.value = p
  await store.downloadExamples(p)
  generating.value = null
}
const remove = async (e: Event, p: string) => {
  e.stopPropagation()
  await store.deleteProject(p)
}
</script>

<template>
  <div class="ls">
    <div class="ls-top">
      <span class="ls-brand"><img class="logo" src="/favicon.svg" alt="" /> PDF Mapper Studio</span>
      <span class="grow" />
      <button class="ls-btn" @click="router.push('/catalog')"><Library class="w-3.5 h-3.5" /> Catálogo <span class="n">{{ store.catalog.fields.length }}</span></button>
    </div>
    <main class="ls-main">
      <div class="ls-head">
        <div>
          <h1>Proyectos</h1>
          <p>Las plantillas de documentos de firma en {{ currentEnv.label }}. Cada documento se arma solo desde la referencia de la entidad: plantilla y mapper.</p>
        </div>
        <span class="grow" />
        <button class="ls-btn" :disabled="importing" title="Subir los documentos de un .zip exportado, cada uno a su proyecto" @click="importZip">
          <Loader2 v-if="importing" class="w-3.5 h-3.5 spin" /><Upload v-else class="w-3.5 h-3.5" /> Importar proyecto
        </button>
        <button class="ls-btn primary" @click="newProject"><Plus class="w-3.5 h-3.5" /> Nuevo proyecto</button>
      </div>
      <div class="ls-grid">
        <template v-if="loading"><div v-for="i in 4" :key="i" class="ls-skel" /></template>
        <template v-else>
          <div v-for="p in store.projects" :key="p" class="ls-card ls-folder" @click="router.push(`/project/${p}`)">
            <span class="ic"><Folder class="w-4 h-4" /></span>
            <div>
              <div class="name">{{ p }}</div>
              <div class="meta">{{ counts[p] === undefined ? '…' : `${counts[p]} documento${counts[p] === 1 ? '' : 's'}` }}</div>
            </div>
            <div class="acts">
              <button :title="`Exportar ${p}: todos sus documentos en un .zip, para importarlo en otro ambiente`" :disabled="exporting === p" @click="exportProject($event, p)">
                <Loader2 v-if="exporting === p" class="w-3.5 h-3.5 spin" /><Download v-else class="w-3.5 h-3.5" />
              </button>
              <button class="danger" title="Eliminar proyecto" @click="remove($event, p)"><Trash2 class="w-3.5 h-3.5" /></button>
            </div>
            <button
              class="examples" :disabled="generating === p || counts[p] === 0"
              :title="`Los documentos de ${p} llenos con datos demo, como los vería un cliente: un PDF por documento en un .zip, para que el equipo los revise`"
              @click="downloadExamples($event, p)"
            >
              <Loader2 v-if="generating === p" class="w-3.5 h-3.5 spin" /><FileCheck2 v-else class="w-3.5 h-3.5" /> Ejemplos
            </button>
          </div>
          <div v-if="!store.projects.length" class="ls-empty">No hay proyectos en {{ currentEnv.label }}. Creá uno con su primer documento.</div>
        </template>
      </div>
    </main>
  </div>
</template>
