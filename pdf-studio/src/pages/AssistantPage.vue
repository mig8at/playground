<script setup lang="ts">
// Crear un documento desde la referencia de la entidad, sin ubicar nada a mano:
// 1 cargar la referencia · 2 prepararla (leer el PDF, encontrar los campos, armar plantilla y mapper) · 3 revisarla
// página por página · 4 guardarla en el servicio del ambiente de la barra de abajo.
// La detección es la de `auto/detect.ts`. En la app de escritorio Claude puede hacer todo esto desde la terminal
// (`bin/studio open|next|save|lines`): se ve aquí mismo, a medida que lo hace.
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useStudio } from '../store/studio'
import { ChevronLeft, Upload, FileText, FileType, Check, Loader2, Circle, MinusCircle, XCircle, ArrowRight, RotateCcw, FolderOpen } from 'lucide-vue-next'
import { REFERENCE_ACCEPT, referenceKind, workflowFor, suggestName, type ReferenceKind, type WorkflowStep } from '../auto/workflow'
import { detectPage, pageRules, pageRoom, type Detected, type Box } from '../auto/detect'
import { buildMapper, newCatalogFields, type PageSize } from '../auto/mapper'
import { buildTemplate } from '../auto/template'
import { demoText } from '../auto/demo'
import DocReview from '../components/DocReview.vue'
import StatusBar from '../components/StatusBar.vue'
import { currentEnv } from '../services/env'
import { api } from '../services/api'
import { isDesktop, convertOnThisMac, libreOfficeStatus, type LibreOfficeStatus } from '../services/desktop'
import { registerRemote, studioState, takePendingReference } from '../services/remote'
import { withPdf, pageCount } from '../services/pdf'

const props = defineProps<{ projectId: string }>()
const router = useRouter()
const store = useStudio()
const lo = ref<LibreOfficeStatus | null>(null)
onMounted(async () => {
  if (!store.catalogLoaded) store.loadCatalog()
  // Una referencia que abrió Claude (`bin/studio open`): se prepara sola y pasa a la revisión.
  const pending = takePendingReference()
  if (pending) {
    takeFile(pending)
    await startPrepare()
    if (prepared.value) step.value = 'review'
  }
  if (isDesktop) lo.value = await libreOfficeStatus().catch(() => null)
})

type Step = 'reference' | 'prepare' | 'review' | 'save'
const STEPS: { key: Step; label: string }[] = [
  { key: 'reference', label: 'Referencia' },
  { key: 'prepare', label: 'Preparación' },
  { key: 'review', label: 'Revisión' },
  { key: 'save', label: 'Guardar' },
]
const step = ref<Step>('reference')
const stepIndex = computed(() => STEPS.findIndex(s => s.key === step.value))

// ── 1 · referencia ──────────────────────────────────────────────────────────
const fileInput = ref<HTMLInputElement | null>(null)
const dragging = ref(false)
const file = ref<File | null>(null)
const kind = ref<ReferenceKind | null>(null)
const pickFile = () => fileInput.value?.click()
const takeFile = (f: File) => { file.value = f; kind.value = referenceKind(f.name) }
const onPick = (e: Event) => {
  const f = (e.target as HTMLInputElement).files?.[0]
  ;(e.target as HTMLInputElement).value = ''
  if (f) takeFile(f)
}
const onDrop = (e: DragEvent) => {
  dragging.value = false
  const f = e.dataTransfer?.files?.[0]
  if (f) takeFile(f)
}
const fileSize = computed(() => file.value ? `${(file.value.size / 1024).toFixed(0)} KB` : '')

// ── 2 · preparación: cada paso corre de verdad ──────────────────────────────
const workflow = ref<WorkflowStep[]>([])
const prepared = computed(() => workflow.value.length > 0 && workflow.value.every(s => s.state === 'done' || s.state === 'skipped'))
const failed = computed(() => workflow.value.some(s => s.state === 'failed'))
const reference = ref<ArrayBuffer | null>(null)
const pageImages = ref<string[]>([])
const pageDetected = ref<Detected[][]>([])
const pageSizes = ref<PageSize[]>([])
const template = ref<Uint8Array | null>(null)
const mapper = ref<any>(null)

const pause = (ms: number) => new Promise(r => setTimeout(r, ms))
const run = async (key: string, fn: () => Promise<string | void>) => {
  const s = workflow.value.find(w => w.key === key)!
  s.state = 'running'
  // Lo justo para que se vea pasar cada paso: el trabajo de verdad de un PDF tarda menos de 150 ms en total.
  await pause(60)
  try {
    const detail = await fn()
    if (detail) s.detail = detail
    s.state = 'done'
  } catch (e: any) {
    s.detail = e?.message || String(e)
    s.state = 'failed'
    throw e
  }
}

const startPrepare = async () => {
  if (!file.value || !kind.value || kind.value === 'unsupported') return
  step.value = 'prepare'
  workflow.value = workflowFor(kind.value, file.value.name)
  try {
    await run('validate', async () => {
      reference.value = await file.value!.arrayBuffer()
      if (kind.value === 'pdf') {
        return `${await pageCount(reference.value)} páginas · ${fileSize.value}`
      }
    })
    if (kind.value === 'word') {
      // El servicio lo convierte con LibreOffice; desde acá se sigue como si hubieran cargado ese PDF.
      await run('convert', async () => {
        const t0 = performance.now()
        // En la app de escritorio convierte esta Mac; en el navegador, el servicio del ambiente.
        const { pdf, acceptedChanges } = isDesktop ? await convertOnThisMac(file.value!) : await api.convertToPdf(file.value!)
        reference.value = pdf
        const numPages = await pageCount(pdf)
        const changes = acceptedChanges ? ` · ⚠ el Word tenía ${acceptedChanges} cambios sin aceptar: se aceptaron` : ''
        return `${numPages} páginas · ${(pdf.byteLength / 1024).toFixed(0)} KB · en ${((performance.now() - t0) / 1000).toFixed(1)} s con LibreOffice ${isDesktop ? 'en esta Mac' : 'en el servicio'}${changes}`
      })
    } else {
      workflow.value.find(w => w.key === 'convert')!.state = 'skipped'
    }
    await run('markers', async () => {
      await readPages()
      const all = pageDetected.value.flat()
      const n = (k: Detected['kind']) => all.filter(d => d.kind === k).length
      return `${n('text')} de texto · ${n('checkbox')} grupos de casillas · ${n('table')} tablas · ${n('signature')} zonas de firma${n('note') ? ` · ${n('note')} que no son datos` : ''}`
    })
    await run('template', async () => {
      template.value = await buildTemplate(reference.value!.slice(0), pageDetected.value)
      return `Marcadores tapados sobre el original · ${(template.value.length / 1024).toFixed(0)} KB`
    })
    await run('mapper', async () => {
      mapper.value = buildMapper(pageDetected.value, pageSizes.value)
      const ids = new Set(pageDetected.value.flat().filter(d => d.kind !== 'signature' && d.kind !== 'note').map(d => d.id))
      const nuevos = [...ids].filter(id => !store.catalogById[id]).length
      return `${ids.size} ids${nuevos ? ` · ${nuevos} nuevos en el catálogo` : ' · todos en el catálogo'}`
    })
  } catch { /* el paso que falló ya lo dice */ }
}

// El ancho máximo de un dato en cada página (hasta la próxima letra o raya de la referencia): la revisión lo usa para
// decir qué no cabe y para no dejar que un cambio pise el texto.
let rooms: ReturnType<typeof pageRoom>[] = []
const roomFor = (page: number, box: Box): number | null => {
  const room = rooms[page]
  const size = pageSizes.value[page]
  if (!room || !size) return null
  const x = box.left * size.w
  const fpt = box.font * size.w
  const baseline = size.h - (box.top * size.h + fpt * 0.9)
  const skip = box.markerX != null && box.marker != null ? (box.markerX + box.marker) * size.w : x
  return room(x, baseline, fpt, skip)
}

const readPages = async () => {
  const pdfjs = (window as any).pdfjsLib
  const images: string[] = []
  const detected: Detected[][] = []
  const sizes: PageSize[] = []
  const nextRooms: ReturnType<typeof pageRoom>[] = []
  await withPdf(reference.value!, async doc => { for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n)
    const base = page.getViewport({ scale: 1 })
    sizes.push({ w: base.width, h: base.height })
    const content = await page.getTextContent()
    const rules = await pageRules(page, pdfjs.OPS)
    detected.push(detectPage(content.items as any, base.width, base.height, rules))
    nextRooms.push(pageRoom(content.items as any, base.width, rules))
    const viewport = page.getViewport({ scale: 1.4 })
    const canvas = document.createElement('canvas')
    canvas.width = viewport.width
    canvas.height = viewport.height
    // `intent: 'print'`: pdf.js pinta sin esperar requestAnimationFrame, que no llega con la ventana oculta o detrás de
    // otra (Claude prepara un documento sin que la app esté al frente).
    await page.render({ canvasContext: canvas.getContext('2d')!, viewport, intent: 'print' }).promise
    images.push(canvas.toDataURL('image/png'))
  } })
  pageImages.value = images
  pageDetected.value = detected
  pageSizes.value = sizes
  rooms = nextRooms
}

// ── 4 · guardar ─────────────────────────────────────────────────────────────
const docName = ref('')
const saving = ref(false)
const fresh = computed(() => newCatalogFields(pageDetected.value, store.catalogById, id => demoText(store.catalogById, id)))
const fieldCount = computed(() => new Set(pageDetected.value.flat().filter(d => d.kind !== 'signature' && d.kind !== 'note').map(d => d.id)).size)
// La plantilla y el mapper se vuelven a armar con los campos como quedaron en la revisión (Claude pudo cambiarlos).
const rebuild = async () => {
  template.value = await buildTemplate(reference.value!.slice(0), pageDetected.value)
  mapper.value = buildMapper(pageDetected.value, pageSizes.value)
}
const goSave = async () => {
  await rebuild()
  if (!docName.value) docName.value = suggestName(file.value?.name || '')
  step.value = 'save'
}
const save = async () => {
  const id = docName.value.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '')
  if (!id || !template.value || !mapper.value) return false
  saving.value = true
  const ok = await store.saveDocument(props.projectId, id, template.value, mapper.value, fresh.value)
  saving.value = false
  if (ok) router.push(`/project/${props.projectId}/doc/${id}`)
  return ok ? id : false
}
const restart = () => {
  docName.value = ''
  file.value = null
  kind.value = null
  workflow.value = []
  pageImages.value = []
  pageDetected.value = []
  template.value = null
  mapper.value = null
  step.value = 'reference'
}

// ── el puente con Claude ────────────────────────────────────────────────────
watch([step, workflow, file], () => {
  studioState.assistant = {
    project: props.projectId,
    step: step.value,
    file: file.value?.name || null,
    prepared: prepared.value,
    failed: failed.value,
    workflow: workflow.value.map(w => ({ step: w.key, title: w.title, state: w.state, detail: w.detail })),
  }
}, { deep: true, immediate: true })

// El texto de una página, en renglones con su geometría en pt (origen arriba a la izquierda), para ubicar un campo.
const lines = async (a: { page?: number }) => {
  if (!reference.value) throw new Error('todavía no hay referencia cargada')
  return withPdf(reference.value, async doc => {
  const n = Number(a.page || 1)
  if (n < 1 || n > doc.numPages) throw new Error(`la página va de 1 a ${doc.numPages}`)
  const page = await doc.getPage(n)
  const { width: W, height: H } = page.getViewport({ scale: 1 })
  const content = await page.getTextContent()
  const rows: { y: number; size: number; parts: { x: number; w: number; s: string }[] }[] = []
  for (const it of content.items as any[]) {
    if (!it.str?.trim()) continue
    const size = Math.hypot(it.transform[2], it.transform[3])
    const y = H - it.transform[5]
    let row = rows.find(r => Math.abs(r.y - y) < size * 0.4)
    if (!row) rows.push(row = { y, size, parts: [] })
    row.parts.push({ x: it.transform[4], w: it.width, s: it.str })
  }
  rows.sort((p, q) => p.y - q.y)
  const r1 = (v: number) => Math.round(v * 10) / 10
  return {
    page: n, width: r1(W), height: r1(H), coords: 'pt; x desde la izquierda, baseline desde arriba',
    lines: rows.map(r => {
      r.parts.sort((p, q) => p.x - q.x)
      const last = r.parts[r.parts.length - 1]
      return { x: r1(r.parts[0].x), baseline: r1(r.y), size: r1(r.size), w: r1(last.x + last.w - r.parts[0].x), text: r.parts.map(p => p.s).join(' ').replace(/\s+/g, ' ') }
    }),
  }
  })
}
let unregister = () => {}
onMounted(() => {
  unregister = registerRemote({
    lines,
    next: async () => {
      if (step.value !== 'review') throw new Error(`se pasa a guardar desde la revisión; el asistente está en «${step.value}»`)
      await goSave()
      return { note: `Listo para guardar como ${docName.value}`, name: docName.value }
    },
    save: async (a: { name?: string }) => {
      if (step.value === 'review') await goSave()
      if (step.value !== 'save') throw new Error(`todavía no hay nada para guardar (el asistente está en «${step.value}»)`)
      if (a.name) docName.value = a.name
      const id = await save()
      if (!id) throw new Error('no se guardó (Miguel lo canceló, o el servicio falló: mirá el aviso en la app)')
      return { note: `Guardado: ${props.projectId}/${id} en ${currentEnv.label}`, project: props.projectId, doc: id, env: currentEnv.key }
    },
    restart: () => { restart(); return { note: 'De vuelta a cargar la referencia' } },
  })
})
onBeforeUnmount(() => { unregister(); delete studioState.assistant })
</script>

<template>
  <div class="assistant">
    <header class="as-head">
      <button class="as-icon" title="Volver al proyecto" @click="router.push(`/project/${props.projectId}`)">
        <ChevronLeft class="w-4 h-4" />
      </button>
      <a class="as-crumb link" title="Todos los proyectos" @click="router.push('/')">Proyectos</a>
      <span class="as-crumb-sep">/</span>
      <a class="as-crumb link" :title="`Los documentos de ${props.projectId}`" @click="router.push(`/project/${props.projectId}`)">{{ props.projectId }}</a>
      <span class="as-crumb-sep">/</span>
      <span class="as-crumb strong">Nuevo documento</span>
      <ol class="as-steps">
        <li v-for="(s, i) in STEPS" :key="s.key" :class="{ on: i === stepIndex, done: i < stepIndex }">
          <span class="dot"><Check v-if="i < stepIndex" class="w-3 h-3" /><template v-else>{{ i + 1 }}</template></span>
          {{ s.label }}
        </li>
      </ol>
      <button v-if="step !== 'reference'" class="as-ghost" @click="restart"><RotateCcw class="w-3.5 h-3.5" /> Empezar de nuevo</button>
    </header>

    <!-- 1 · Cargar la referencia -->
    <main v-if="step === 'reference'" class="as-center">
      <div class="as-intro">
        <h1>¿De qué documento partimos?</h1>
        <p>Cargá la referencia que mandó la entidad. Se encuentran solos sus campos y se arman la plantilla y el mapper; vos sólo revisás.</p>
      </div>
      <div
        class="as-drop" :class="{ dragging, filled: !!file }" role="button" tabindex="0" aria-label="Cargar referencia"
        @click="pickFile" @keydown.enter.prevent="pickFile" @keydown.space.prevent="pickFile"
        @dragover.prevent="dragging = true" @dragleave="dragging = false" @drop.prevent="onDrop"
      >
        <template v-if="!file">
          <Upload class="w-6 h-6 text-text3" stroke-width="1.5" />
          <span class="t1">Cargar referencia</span>
          <span class="t2">Arrastrá el archivo o hacé clic · PDF o Word (DOC, DOCX, ODT, RTF)</span>
        </template>
        <template v-else>
          <component :is="kind === 'word' ? FileType : FileText" class="w-7 h-7" stroke-width="1.5" />
          <span class="t1">{{ file.name }}</span>
          <span class="t2">{{ fileSize }}</span>
          <span class="chip" :class="kind === 'unsupported' ? 'bad' : ''">
            {{ kind === 'pdf' ? 'PDF' : kind === 'word' ? 'Word · se convierte a PDF' : 'Formato no soportado' }}
          </span>
        </template>
        <input ref="fileInput" type="file" class="hidden" :accept="REFERENCE_ACCEPT" @change="onPick" />
      </div>
      <p v-if="isDesktop && lo" class="as-lo" :class="{ bad: !lo.available }">
        <template v-if="lo.available">Los Word se convierten en esta Mac con LibreOffice{{ lo.fonts.includes('Selawik') ? '' : ' · falta Selawik (brew install --cask font-selawik): Segoe UI va a salir con otra fuente' }}.</template>
        <template v-else>Para cargar un Word falta LibreOffice en esta Mac: brew install --cask libreoffice</template>
      </p>
      <div class="as-actions">
        <button class="as-primary" :disabled="!file || kind === 'unsupported'" @click="startPrepare">
          Continuar <ArrowRight class="w-4 h-4" />
        </button>
      </div>
    </main>

    <!-- 2 · Preparación -->
    <main v-else-if="step === 'prepare'" class="as-center">
      <div class="as-intro">
        <h1>{{ failed ? 'No se pudo preparar' : prepared ? 'Listo para revisar' : 'Preparando la plantilla' }}</h1>
        <p>{{ file?.name }}</p>
      </div>
      <ul class="as-flow">
        <li v-for="s in workflow" :key="s.key" :class="s.state">
          <span class="ic">
            <Loader2 v-if="s.state === 'running'" class="w-4 h-4 spin" />
            <Check v-else-if="s.state === 'done'" class="w-4 h-4" />
            <MinusCircle v-else-if="s.state === 'skipped'" class="w-4 h-4" />
            <XCircle v-else-if="s.state === 'failed'" class="w-4 h-4" />
            <Circle v-else class="w-4 h-4" />
          </span>
          <div>
            <div class="t1">{{ s.title }}</div>
            <div class="t2">{{ s.detail }}</div>
          </div>
        </li>
      </ul>
      <div class="as-actions">
        <button v-if="failed" class="as-ghost" @click="restart"><RotateCcw class="w-3.5 h-3.5" /> Cargar otra referencia</button>
        <button v-else class="as-primary" :disabled="!prepared" @click="step = 'review'">
          Revisar el resultado <ArrowRight class="w-4 h-4" />
        </button>
      </div>
    </main>

    <!-- 3 · Revisión -->
    <DocReview v-else-if="step === 'review'" :page-images="pageImages" :page-detected="pageDetected" :page-sizes="pageSizes" :room-for="roomFor" :file-name="file?.name || ''" editable>
      <template #actions>
        <button class="as-ghost" @click="restart">Rechazar</button>
        <button class="as-primary sm" @click="goSave">Se ve bien · Siguiente <ArrowRight class="w-3.5 h-3.5" /></button>
      </template>
    </DocReview>

    <!-- 4 · Nombre y guardar -->
    <main v-else class="as-center">
      <div class="as-intro">
        <h1>Guardar el documento</h1>
        <p>Se guarda en <b>{{ currentEnv.label }}</b>: la plantilla, su mapper y los ids nuevos en el catálogo.</p>
      </div>
      <label class="as-field">
        <span>Nombre del documento</span>
        <input v-model="docName" @keydown.enter="save" />
        <small>Así lo pide el backend: {{ props.projectId }}/{{ docName || '…' }}</small>
      </label>
      <div class="as-summary">
        <div><b>{{ pageImages.length }}</b><span>páginas</span></div>
        <div><b>{{ fieldCount }}</b><span>campos</span></div>
        <div><b>{{ fresh.length }}</b><span>ids nuevos</span></div>
      </div>
      <ul class="as-out">
        <li><FileText class="w-4 h-4" /> {{ docName || 'documento' }}.pdf <span>la plantilla</span></li>
        <li><FileType class="w-4 h-4" /> {{ docName || 'documento' }}.json <span>el mapper</span></li>
        <li v-if="fresh.length"><FileType class="w-4 h-4" /> catálogo + {{ fresh.length }} <span>{{ fresh.map(f => f.id).join(', ') }}</span></li>
      </ul>
      <div class="as-actions">
        <button class="as-ghost" @click="step = 'review'"><ChevronLeft class="w-4 h-4" /> Volver a revisar</button>
        <button class="as-primary" :disabled="!docName.trim() || saving" @click="save">
          <Loader2 v-if="saving" class="w-4 h-4 spin" /> Guardar en {{ currentEnv.label }}
        </button>
      </div>
    </main>
    <StatusBar v-if="step !== 'review'">
      <span class="sb-item"><FolderOpen class="w-3 h-3" /><b>{{ props.projectId }}</b></span>
      <span class="sb-item">Nuevo documento · {{ STEPS[stepIndex]?.label }}</span>
      <span v-if="file" class="sb-item"><FileText class="w-3 h-3" />{{ file.name }}</span>
    </StatusBar>
  </div>
</template>
