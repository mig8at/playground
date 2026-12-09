<script setup lang="ts">
import { onMounted } from 'vue'
import { useStudio } from './store/studio'
import { CheckCircle2, AlertCircle } from 'lucide-vue-next'
import DialogManager from './components/DialogManager.vue'
import StatusBar from './components/StatusBar.vue'
import { useRoute } from 'vue-router'
import { computed, watch } from 'vue'
import { useRouter } from 'vue-router'
import { startRemote, registerRemote, studioState, publishState, setPendingReference } from './services/remote'
import { currentEnv } from './services/env'
import { packBundle, unpackBundle, toBase64, fromBase64, catalogFromFile } from './services/bundle'
import { api } from './services/api'

const store = useStudio()
const route = useRoute()
// El editor y el asistente traen su propia barra de abajo; las listas usan esta.
const listPage = computed(() => !route.path.includes('/doc/') && !route.path.endsWith('/new') && route.path !== '/catalog')
onMounted(() => { store.loadCatalog() })

// El puente con Claude (sólo en la app de escritorio): lo que se puede hacer en cualquier página.
const router = useRouter()
startRemote().catch(() => { /* sin la app de escritorio no hay puente */ })
registerRemote({
  state: () => ({ ...JSON.parse(JSON.stringify(studioState)) }),
  go: async (a: { path: string }) => { await router.push(a.path); return { note: `En ${a.path}` } },
  projects: async () => { await store.loadProjects(); return store.projects },
  documents: async (a: { project: string }) => (await api.getDocuments(a.project)).documents || [],
  // Exportar e importar como .zip (lo mismo que los botones), para pasar documentos de un ambiente a otro.
  export: async (a: { project: string; doc?: string }) => {
    if (!a.project) throw new Error('export pide el proyecto (--project)')
    const bundle = await store.exportBundle(a.project, a.doc ? [a.doc] : undefined)
    return {
      note: `Exportados ${bundle.docs.length} de ${a.project} (${currentEnv.label})`,
      env: currentEnv.key, docs: bundle.docs.map(d => `${d.project}/${d.doc}`), fields: bundle.fields.map(f => f.id),
      zip: toBase64(packBundle(bundle)),
    }
  },
  // Los documentos de un proyecto llenos con datos demo (generados por el servicio), para compartir con el equipo.
  examples: async (a: { project: string; docs?: string[] }) => {
    if (!a.project) throw new Error('examples pide el proyecto (--project)')
    const { zip, docs, failed } = await store.examplesZip(a.project, a.docs)
    return { note: `Ejemplos de ${a.project} (${currentEnv.label}): ${docs.length} documentos${failed.length ? `; no se generaron: ${failed.join(', ')}` : ''}`, env: currentEnv.key, docs, failed, zip: toBase64(zip) }
  },
  // El catálogo del ambiente: exportarlo como .json e importar uno (sólo se agregan los ids que faltan).
  'catalog-export': async () => {
    const read = await api.readCatalog()
    if (read.state === 'error') throw new Error(`no se pudo leer el catálogo de ${currentEnv.label}: ${read.reason}`)
    const catalog = read.state === 'ok' ? read.catalog : store.catalog
    return { note: `Catálogo de ${currentEnv.label}: ${catalog.fields.length} ids`, env: currentEnv.key, catalog }
  },
  'catalog-import': async (a: { name: string; data: string }) => {
    const res = await store.importCatalogFields(catalogFromFile(a.name, fromBase64(a.data)), a.name)
    if (!res) throw new Error('Miguel no confirmó: no se agregó nada')
    return { note: res.added.length ? `Agregados ${res.added.length} ids al catálogo de ${currentEnv.label}` : `Nada que agregar en ${currentEnv.label}`, env: currentEnv.key, ...res }
  },
  import: async (a: { name: string; data: string; project?: string }) => {
    const bundle = unpackBundle(fromBase64(a.data), a.name.replace(/\.zip$/i, ''))
    const { saved, skipped } = await store.importBundle(bundle, a.project || undefined)
    if (!saved.length) throw new Error(`no se importó nada en ${currentEnv.label}${skipped.length ? ` (cancelado o falló: ${skipped.join(', ')})` : ''}`)
    return { note: `Importados ${saved.length} de ${bundle.docs.length} en ${currentEnv.label}`, env: currentEnv.key, saved, skipped }
  },
  open: async (a: { project: string; name: string; data: string }) => {
    if (!a.project) throw new Error('open pide el proyecto (--project)')
    setPendingReference(a.name, a.data)
    const target = `/project/${a.project}/new`
    // Si el asistente ya está abierto, se vuelve a montar para que tome la referencia nueva.
    if (route.path === target) await router.replace('/')
    await router.push(target)
    return { note: `Preparando ${a.name} en ${a.project}` }
  },
})
watch(() => route.fullPath, p => { studioState.route = p }, { immediate: true })
studioState.env = currentEnv.key
watch(studioState, s => publishState(JSON.parse(JSON.stringify(s))), { deep: true, immediate: true })
</script>

<template>
  <router-view />
  <StatusBar v-if="listPage" class="app-statusbar">
    <span v-if="route.path === '/'" class="sb-item"><b>{{ store.projects.length }} proyectos</b></span>
    <template v-else-if="route.params.projectId">
      <span class="sb-item"><b>{{ route.params.projectId }}</b></span>
      <span class="sb-item">{{ store.documents.length }} documentos</span>
    </template>
  </StatusBar>
  <DialogManager />
  <Transition name="toast">
    <div v-if="store.isToastVisible" class="fixed bottom-6 right-6 z-[999] flex items-center gap-3 px-4 py-3 rounded-lg border shadow-lg bg-surface text-sm font-medium" :class="store.toastType === 'error' ? 'border-danger text-danger' : 'border-border text-text'">
      <AlertCircle v-if="store.toastType === 'error'" class="w-4 h-4" />
      <CheckCircle2 v-else class="w-4 h-4 text-text2" />
      {{ store.toastMsg }}
    </div>
  </Transition>
</template>

<style>
.app-statusbar { position: fixed; left: 0; right: 0; bottom: 0; z-index: 40; }
.toast-enter-active,
.toast-leave-active {
  transition: all var(--motion-base) ease;
}
.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(10px) scale(0.95);
}
</style>