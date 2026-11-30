<script setup lang="ts">
// La revisión de un documento, página por página: a la izquierda las páginas, al centro la hoja con los campos encima
// (datos demo, los campos con su id, o la plantilla vacía) y abajo lo que va haciendo Claude, y a la derecha los
// campos. La usan el asistente (lo recién detectado) y la vista de un documento guardado (su mapper).
//
// No se edita a mano. Claude la maneja desde la terminal (`bin/studio`, por el puente de la app de escritorio): mira
// la hoja, cambia un id, mueve o agrega un campo, y cada cambio se ve aquí mientras lo hace.
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { Sparkles, Check, X, Loader2, Maximize2, Minimize2, Eraser, FileText } from 'lucide-vue-next'
import { vResize, reopenSize, readSize, saveSize, type ResizeOptions } from '../services/resize'
import { isDesktop } from '../services/desktop'
import { registerRemote, studioState, activity, lastClaudeAt, logUser } from '../services/remote'
import type { PageSize } from '../auto/mapper'
import { labelFor } from '../auto/names'
import { useStudio } from '../store/studio'
import StatusBar from './StatusBar.vue'
import type { Box, Detected } from '../auto/detect'
import { demoText as dText, demoCheck as dCheck, demoCell as dCell } from '../auto/demo'

// `roomFor`: el ancho máximo (pt) de un dato en su página, hasta la próxima letra o raya de la referencia. Lo da el
// asistente, que tiene la referencia; en un documento guardado no está.
const props = defineProps<{ pageImages: string[]; pageDetected: Detected[][]; pageSizes: PageSize[]; fileName: string; editable?: boolean; roomFor?: (page: number, box: Box) => number | null }>()
const store = useStudio()

const pageCount = computed(() => props.pageImages.length || 1)
const all = computed(() => props.pageDetected.flatMap((list, page) => list.map(d => ({ ...d, page }))))
const isData = (d: Detected) => d.kind !== 'signature' && d.kind !== 'note'
const isNew = (d: Detected) => isData(d) && !store.catalogById[d.id]
const distinctIds = computed(() => [...new Set(all.value.filter(isData).map(d => d.id))])
const newIds = computed(() => distinctIds.value.filter(id => !store.catalogById[id]))
const countKind = (k: Detected['kind']) => all.value.filter(d => d.kind === k).length
const summary = computed(() => `${countKind('text')} de texto · ${countKind('checkbox')} casillas · ${countKind('table')} tablas · ${countKind('signature')} firmas${countKind('note') ? ` · ${countKind('note')} enlaces` : ''}`)

const demoText = (id: string) => dText(store.catalogById, id)
const demoCheck = (id: string, o: { value: string }[]) => dCheck(store.catalogById, id, o)

const currentPage = ref(0)
const currentDetected = computed(() => props.pageDetected[currentPage.value] || [])
const fieldsOnPage = (n: number) => (props.pageDetected[n] || []).filter(isData).length
const labelOf = (id: string) => store.catalogById[id]?.label || ''

type View = 'demo' | 'markers' | 'template'
const view = ref<View>('demo')
const VIEWS: { key: View; label: string }[] = [
  { key: 'demo', label: 'Datos demo' },
  { key: 'markers', label: 'Campos' },
  { key: 'template', label: 'Plantilla' },
]
const selectedId = ref<string | null>(null)

// Lo que se pinta sobre la hoja: un pedazo por dato de texto, por opción de casilla, por celda y por zona de firma.
interface Piece { key: string; di: number; type: 'text' | 'check' | 'cell' | 'sign' | 'rows'; id: string; box: Box; isNew: boolean; text: string; checked?: boolean; tag?: string; title: string }
const pieces = computed<Piece[]>(() => {
  const out: Piece[] = []
  currentDetected.value.forEach((d, di) => {
    const nw = isNew(d)
    if (d.kind === 'text') {
      out.push({ key: `t${di}`, di, type: 'text', id: d.id, box: d.box, isNew: nw, text: demoText(d.id), tag: d.id, title: `${d.id} · ${d.source}` })
    } else if (d.kind === 'checkbox') {
      const pick = demoCheck(d.id, d.options)
      d.options.forEach((o, oi) => out.push({
        key: `c${di}-${oi}`, di, type: 'check', id: d.id, box: o.box, isNew: nw, text: 'X', checked: o.value === pick,
        tag: oi === 0 ? d.id : undefined, title: `${d.id} = ${o.value} · ${o.label}`,
      }))
    } else if (d.kind === 'table') {
      const first = d.columns[0]?.box
      d.columns.forEach((c, ci) => {
        for (let r = 0; r < d.rows; r++) {
          out.push({
            key: `g${di}-${ci}-${r}`, di, type: 'cell', id: d.id, isNew: nw || !c.known, text: dCell(store.catalogById, d.id, c.col, c.known, r),
            box: { ...c.box, top: c.box.top + r * d.rowPitch },
            tag: r === 0 ? (c.known ? `col ${c.col}` : `${c.name} · nueva`) : undefined, title: `${d.id} · ${c.source} → ${c.known ? `columna ${c.col}` : 'columna nueva'}`,
          })
        }
      })
      if (first && d.rows > 1) {
        const last = d.columns[d.columns.length - 1].box
        out.push({
          key: `r${di}`, di, type: 'rows', id: d.id, isNew: nw, text: '', title: `${d.rows} filas`,
          box: { left: first.left, top: first.top, width: last.left + last.width - first.left, height: d.rowPitch * d.rows, font: first.font },
          tag: `${d.id} · ${d.rows} filas`,
        })
      }
    } else if (d.kind === 'note') {
      out.push({ key: `n${di}`, di, type: 'sign', id: d.id, box: d.box, isNew: false, text: 'enlace', title: `${d.source}: ${d.reason}` })
    } else {
      out.push({ key: `s${di}`, di, type: 'sign', id: d.id, box: d.box, isNew: false, text: 'firma', title: `${d.source}: zona de firma, no es un dato` })
    }
  })
  return out
})

// El tamaño de la letra del dato depende de lo ancha que se vea la hoja.
const pageEl = ref<HTMLElement | null>(null)
const pagePx = ref(0)
let ro: ResizeObserver | null = null
watch(pageEl, el => {
  ro?.disconnect()
  if (!el) return
  ro = new ResizeObserver(([e]) => { pagePx.value = e.contentRect.width })
  ro.observe(el)
})
onBeforeUnmount(() => ro?.disconnect())

// Un dato demo más ancho que su espacio no cabe: en la plantilla se montaría sobre el texto de al lado.
const overflowKeys = ref<Set<string>>(new Set())
const measure = async () => {
  await nextTick()
  const out = new Set<string>()
  if (view.value === 'demo' && pageEl.value) {
    pageEl.value.querySelectorAll<HTMLElement>('.as-box[data-fit]').forEach(el => {
      if (el.scrollWidth > el.clientWidth + 2) out.add(el.dataset.key!)
    })
  }
  overflowKeys.value = out
}
watch([pieces, view, pagePx, () => store.catalog], measure)
const boxStyle = (p: Piece) => ({
  left: `${p.box.left * 100}%`,
  top: `${p.box.top * 100}%`,
  width: p.type === 'check' ? undefined : `${p.box.width * 100}%`,
  height: `${p.box.height * 100}%`,
  fontSize: `${p.box.font * pagePx.value}px`,
})

// ── Claude, por el puente ─────────────────────────────────────────────────────────────────────────────────────
// Las posiciones que ve y escribe Claude van en pt de la hoja, con el origen arriba a la izquierda y la LÍNEA BASE del
// texto (como `lines`): x, baseline, w, size. Un campo se nombra `p<página>#<n>` (lo da `fields`) o por su id si es único.
const r1 = (v: number) => Math.round(v * 10) / 10
const sizeOf = (page: number): PageSize => props.pageSizes[page] || { w: 612, h: 792 }
const boxToPt = (b: Box, page: number) => {
  const { w: W, h: H } = sizeOf(page)
  const size = b.font * W
  return { x: r1(b.left * W), baseline: r1(b.top * H + size * 0.9), w: r1(b.width * W), size: r1(size) }
}
const ptToBox = (base: Box | null, a: { x: number; baseline: number; w: number; size: number }, page: number): Box => {
  const { w: W, h: H } = sizeOf(page)
  return { ...(base || {}), left: a.x / W, top: (a.baseline - a.size * 0.9) / H, width: a.w / W, height: (a.size * 1.25) / H, font: a.size / W }
}
const refOf = (page: number, index: number) => `p${page + 1}#${index}`
// Lo que mide el dato demo en pt, con la letra con la que se pinta (Helvetica) y los 2 px de aire de cada lado.
let demoCtx: CanvasRenderingContext2D | null = null
const demoWidth = (text: string, size: number) => {
  demoCtx ||= document.createElement('canvas').getContext('2d')
  if (!demoCtx) return 0
  demoCtx.font = `${size}px Helvetica, Arial, sans-serif`
  return demoCtx.measureText(text).width + 3
}
const maxOf = (box: Box, page: number) => {
  const m = props.roomFor?.(page, box)
  if (m == null) return null
  // Un dato sobre una raya (un blanco, o el Word preparado) tiene por espacio la raya entera: el máximo nunca es menos.
  const line = box.rule && box.marker != null ? box.marker * sizeOf(page).w : 0
  return r1(Math.max(m, line))
}
const fieldInfo = (d: Detected, page: number, index: number) => {
  const base = { ref: refOf(page, index), page: page + 1, kind: d.kind, id: d.id, source: d.source, inCatalog: isData(d) ? !isNew(d) : undefined }
  if (d.kind === 'checkbox') {
    const { w: W, h: H } = sizeOf(page)
    return { ...base, options: d.options.map(o => ({ value: o.value, label: o.label, cx: r1((o.box.left + o.box.width / 2) * W), cy: r1((o.box.top + o.box.height / 2) * H) })) }
  }
  if (d.kind === 'table') {
    return { ...base, rows: d.rows, rowPitch: r1(d.rowPitch * sizeOf(page).h), columns: d.columns.map(c => ({ col: c.col, name: c.name, known: c.known, ...boxToPt(c.box, page) })) }
  }
  const pt = boxToPt(d.box, page)
  if (d.kind !== 'text') return { ...base, ...pt, rule: d.box.rule || undefined }
  const demo = r1(demoWidth(demoText(d.id), pt.size))
  return { ...base, ...pt, rule: d.box.rule || undefined, max: maxOf(d.box, page) ?? undefined, demo, fits: demo <= pt.w + 0.5 }
}
// Un ancho de más pisaría la letra o la raya de al lado: se niega, con el máximo.
const checkMax = (box: Box, page: number) => {
  const max = maxOf(box, page)
  const w = r1(box.width * sizeOf(page).w)
  if (max != null && w > max + 0.5) throw new Error(`el máximo ahí es ${max} pt (hasta la próxima letra o raya del PDF); con --w ${max} o menos`)
}
const resolve = (ref: string) => {
  const m = /^p(\d+)#(\d+)$/.exec(String(ref || '').trim())
  if (m) {
    const page = Number(m[1]) - 1, index = Number(m[2])
    const d = props.pageDetected[page]?.[index]
    if (!d) throw new Error(`no hay campo ${ref}`)
    return { d, page, index }
  }
  const hits = props.pageDetected.flatMap((list, page) => list.map((d, index) => ({ d, page, index }))).filter(h => h.d.id === ref)
  if (!hits.length) throw new Error(`no hay ningún campo «${ref}» (los refs salen de \`fields\`)`)
  if (hits.length > 1) throw new Error(`«${ref}» está ${hits.length} veces: ${hits.map(h => refOf(h.page, h.index)).join(', ')}`)
  return hits[0]
}
const mustEdit = () => {
  if (!props.editable) throw new Error('es un documento guardado: no se cambia aquí (se vuelve a armar con `open`)')
}
// Lo que tocó Claude: se va a su página, queda elegido y titila un momento.
const touched = ref<string | null>(null)
let touchTimer: number | undefined
const touch = (page: number, index: number, id: string) => {
  currentPage.value = page
  selectedId.value = id
  touched.value = `${page}:${index}`
  window.clearTimeout(touchTimer)
  touchTimer = window.setTimeout(() => { touched.value = null }, 1600)
}
const pageArg = (a: any) => {
  const n = Number(a?.page ?? currentPage.value + 1)
  if (!Number.isInteger(n) || n < 1 || n > pageCount.value) throw new Error(`la página va de 1 a ${pageCount.value}`)
  return n - 1
}

// La hoja como imagen, con una cuadrícula en pt (cada 50, rotulada cada 100) y los campos con su ref encima: el plano
// donde Claude ubica las cosas.
const shot = async (a: { page?: number; grid?: boolean }) => {
  const page = pageArg(a)
  const src = props.pageImages[page]
  if (!src) throw new Error('esa página no tiene imagen')
  const img = new Image()
  await new Promise((ok, ko) => { img.onload = ok; img.onerror = ko; img.src = src })
  const { w: W, h: H } = sizeOf(page)
  const k = img.width / W
  const canvas = document.createElement('canvas')
  canvas.width = img.width
  canvas.height = img.height
  const c = canvas.getContext('2d')!
  c.drawImage(img, 0, 0)
  if (a.grid !== false) {
    c.font = `${Math.round(9 * k / 1.4)}px monospace`
    for (let v = 0; v <= Math.max(W, H); v += 50) {
      const major = v % 100 === 0
      c.strokeStyle = major ? 'rgba(0,120,255,0.35)' : 'rgba(0,120,255,0.15)'
      c.lineWidth = 1
      if (v <= W) { c.beginPath(); c.moveTo(v * k, 0); c.lineTo(v * k, img.height); c.stroke() }
      if (v <= H) { c.beginPath(); c.moveTo(0, v * k); c.lineTo(img.width, v * k); c.stroke() }
      if (major && v > 0) {
        c.fillStyle = 'rgba(0,90,200,0.9)'
        if (v <= W) c.fillText(String(v), v * k + 2, 10 * k / 1.4)
        if (v <= H) c.fillText(String(v), 2, v * k - 2)
      }
    }
  }
  ;(props.pageDetected[page] || []).forEach((d, index) => {
    const boxes = d.kind === 'checkbox' ? d.options.map(o => o.box) : d.kind === 'table' ? d.columns.map(col => col.box) : [d.box]
    const color = d.kind === 'signature' || d.kind === 'note' ? 'rgba(150,150,150,0.9)' : isNew(d) ? 'rgba(220,90,0,0.95)' : 'rgba(0,150,80,0.95)'
    c.strokeStyle = color
    c.fillStyle = color
    c.lineWidth = 1.5
    boxes.forEach((b, bi) => {
      c.strokeRect(b.left * img.width, b.top * img.height, b.width * img.width, b.height * img.height)
      if (bi === 0) c.fillText(`${refOf(page, index)} ${d.id}`, b.left * img.width, b.top * img.height - 3)
    })
  })
  return { page: page + 1, width: r1(W), height: r1(H), png: canvas.toDataURL('image/png').split(',')[1] }
}

let unregister = () => {}
onMounted(() => {
  unregister = registerRemote({
    fields: (a: { page?: number }) => {
      const pages = a?.page ? [pageArg(a)] : props.pageDetected.map((_, i) => i)
      return {
        coords: 'pt; origen arriba a la izquierda; y = línea base del texto',
        pages: pages.map(p => ({ page: p + 1, ...sizeOf(p) })),
        fields: pages.flatMap(p => (props.pageDetected[p] || []).map((d, i) => fieldInfo(d, p, i))),
        newIds: newIds.value,
        editable: !!props.editable,
      }
    },
    shot,
    page: (a: { page: number }) => { currentPage.value = pageArg(a); return { note: `Página ${currentPage.value + 1}` } },
    view: (a: { view: View }) => {
      if (!VIEWS.some(v => v.key === a.view)) throw new Error(`vistas: ${VIEWS.map(v => v.key).join(', ')}`)
      view.value = a.view
      return { note: `Vista ${VIEWS.find(v => v.key === a.view)!.label}` }
    },
    select: (a: { ref: string }) => {
      const { d, page, index } = resolve(a.ref)
      touch(page, index, d.id)
      return fieldInfo(d, page, index)
    },
    'set-id': (a: { ref: string; id: string }) => {
      mustEdit()
      const id = String(a.id || '').trim()
      if (!/^[a-z][a-z0-9_]*$/.test(id)) throw new Error('el id va en inglés y snake_case (a-z, 0-9, _)')
      const { d, page, index } = resolve(a.ref)
      const before = d.id
      d.id = id
      touch(page, index, id)
      return { note: `${refOf(page, index)}: ${before} → ${id}${store.catalogById[id] ? '' : ' (nuevo en el catálogo)'}`, field: fieldInfo(d, page, index) }
    },
    move: (a: { ref: string; x?: number; baseline?: number; w?: number; size?: number; dx?: number; dy?: number }) => {
      mustEdit()
      const { d, page, index } = resolve(a.ref)
      if (d.kind === 'checkbox' || d.kind === 'table') throw new Error('mover sirve para texto, firma y notas; una casilla o tabla se rehace')
      const now = boxToPt(d.box, page)
      const next = {
        x: (a.x ?? now.x) + (a.dx ?? 0),
        baseline: (a.baseline ?? now.baseline) + (a.dy ?? 0),
        w: a.w ?? now.w,
        size: a.size ?? now.size,
      }
      if (next.w <= 0 || next.size <= 0) throw new Error('el ancho y el tamaño van en pt, mayores que 0')
      checkMax(ptToBox(d.box, next, page), page)
      d.box = ptToBox(d.box, next, page)
      touch(page, index, d.id)
      return { note: `${refOf(page, index)} ${d.id}: x ${now.x}→${r1(next.x)}, base ${now.baseline}→${r1(next.baseline)}, ancho ${now.w}→${r1(next.w)}`, field: fieldInfo(d, page, index) }
    },
    remove: (a: { ref: string }) => {
      mustEdit()
      const { d, page, index } = resolve(a.ref)
      props.pageDetected[page].splice(index, 1)
      currentPage.value = page
      return { note: `Quitado ${refOf(page, index)} ${d.id} (los refs de esa página después de él bajan uno)` }
    },
    // Estira cada dato de texto hasta su máximo (o uno, con ref): todo el ancho libre, sin pisar nada. Dice cuáles
    // siguen sin caber aun así.
    fit: (a: { ref?: string }) => {
      mustEdit()
      if (!props.roomFor) throw new Error('sin la referencia no se sabe el máximo')
      const targets = a?.ref ? [resolve(a.ref)] : props.pageDetected.flatMap((list, page) => list.map((d, index) => ({ d, page, index })))
      const changed: string[] = []
      const tight: string[] = []
      for (const { d, page, index } of targets) {
        if (d.kind !== 'text') continue
        // Sobre una raya, el espacio ya es la raya: no se estira ni se achica; sólo se avisa si no cabe.
        if (d.box.rule) {
          const info = fieldInfo(d, page, index) as { fits?: boolean; demo?: number; w?: number }
          if (info.fits === false) tight.push(`${refOf(page, index)} ${d.id} (el demo mide ${info.demo} y la raya ${info.w})`)
          continue
        }
        const max = maxOf(d.box, page)
        if (max == null) continue
        const before = r1(d.box.width * sizeOf(page).w)
        if (Math.abs(max - before) > 0.5) {
          d.box = { ...d.box, width: max / sizeOf(page).w }
          changed.push(`${refOf(page, index)} ${d.id}: ${before}→${max}`)
        }
        const info = fieldInfo(d, page, index) as { fits?: boolean; demo?: number }
        if (info.fits === false) tight.push(`${refOf(page, index)} ${d.id} (el demo mide ${info.demo} y el máximo es ${max})`)
      }
      if (targets.length === 1 && targets[0]) touch(targets[0].page, targets[0].index, targets[0].d.id)
      return { note: `${changed.length} estirados al máximo (los que van sobre una raya no se tocan)${tight.length ? ` · ${tight.length} no caben ni así` : ' · todo cabe'}`, changed, tight }
    },
    'add-text': (a: { id: string; page?: number; x: number; baseline: number; w: number; size?: number }) => {
      mustEdit()
      const page = pageArg(a)
      const id = String(a.id || '').trim()
      if (!/^[a-z][a-z0-9_]*$/.test(id)) throw new Error('el id va en inglés y snake_case (a-z, 0-9, _)')
      if ([a.x, a.baseline, a.w].some(v => typeof v !== 'number')) throw new Error('add-text pide x, baseline y w en pt')
      const field: Detected = { kind: 'text', id, source: 'Claude', box: ptToBox(null, { x: a.x, baseline: a.baseline, w: a.w, size: a.size ?? 9 }, page) }
      checkMax(field.box, page)
      if (!props.pageDetected[page]) props.pageDetected[page] = []
      props.pageDetected[page].push(field)
      const index = props.pageDetected[page].length - 1
      touch(page, index, id)
      return { note: `Agregado ${refOf(page, index)} ${id}`, field: fieldInfo(field, page, index) }
    },
  })
})
onBeforeUnmount(() => { unregister(); delete studioState.review; window.clearTimeout(touchTimer) })

// Dónde está la revisión, para `bin/studio state`.
watch([currentPage, view, selectedId, () => props.pageDetected], () => {
  studioState.review = {
    page: currentPage.value + 1, pages: pageCount.value, view: view.value, selected: selectedId.value,
    fields: all.value.length, newIds: newIds.value, editable: !!props.editable,
  }
}, { deep: true, immediate: true })
// Lo que elige Miguel, para que Claude lo vea en `bin/studio watch`.
const pick = (id: string, page = currentPage.value) => {
  selectedId.value = selectedId.value === id ? null : id
  if (selectedId.value) logUser(`eligió ${id} (página ${page + 1})`)
}
const goPage = (n: number) => {
  currentPage.value = n
  logUser(`pasó a la página ${n + 1}`)
}

// La consola de Claude: lo que dijo e hizo, con el resultado de cada cosa. Es una región como las demás (estilo
// Workbench): se agranda o achica con la manija de arriba, se cierra arrastrándola por debajo del mínimo, con su ✕ o
// con el botón del pie, y se maximiza un rato (no se guarda; Escape la restaura). El alto se recuerda en este equipo.
const PANEL_KEY = 'pdf_mapper.claude_panel_h'
const PANEL_MIN = 96
const PANEL_DEFAULT = 200
const EDITOR_MIN = 220
const colEl = ref<HTMLElement | null>(null)
const panelH = ref(readSize(PANEL_KEY, PANEL_DEFAULT))
let lastOpenH = panelH.value || PANEL_DEFAULT
const panelMax = ref(false)
const panelOpen = computed(() => panelH.value > 0 || panelMax.value)
const maxPanelH = () => Math.max(0, (colEl.value?.clientHeight ?? 800) - 8 - EDITOR_MIN)
const commitPanel = (v: number) => {
  if (v > 0) lastOpenH = v
  saveSize(PANEL_KEY, v)
}
const resizeOpts: ResizeOptions = {
  axis: 'y', sign: -1, label: 'Alto de la consola de Claude',
  min: PANEL_MIN, max: maxPanelH, defaultValue: PANEL_DEFAULT,
  get: () => panelH.value, set: v => { panelH.value = v }, commit: commitPanel, reopen: () => lastOpenH,
}
const togglePanel = () => {
  panelMax.value = false
  panelH.value = panelH.value ? 0 : reopenSize(lastOpenH, PANEL_MIN, maxPanelH(), PANEL_DEFAULT)
  commitPanel(panelH.value)
}
const closePanel = () => { panelMax.value = false; panelH.value = 0; commitPanel(0) }
const toggleMax = () => {
  if (!panelMax.value && !panelH.value) panelH.value = reopenSize(lastOpenH, PANEL_MIN, maxPanelH(), PANEL_DEFAULT)
  panelMax.value = !panelMax.value
}
const onPanelKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && panelMax.value) panelMax.value = false }
// Si la ventana se achica, la consola no deja a la hoja sin su mínimo.
const fitPanel = () => { if (panelH.value > maxPanelH()) { panelH.value = Math.max(0, maxPanelH() >= PANEL_MIN ? maxPanelH() : 0) } }
onMounted(() => window.addEventListener('resize', fitPanel))
onBeforeUnmount(() => window.removeEventListener('resize', fitPanel))

const threadEl = ref<HTMLElement | null>(null)
const now = ref(Date.now())
const ticker = window.setInterval(() => { now.value = Date.now() }, 1000)
onBeforeUnmount(() => window.clearInterval(ticker))
const working = computed(() => now.value - lastClaudeAt.value < 4000)
const recent = computed(() => activity.slice(-80))
// Cerrada, la consola no se abre sola: el botón del pie cuenta lo que llegó mientras tanto.
const seen = ref(activity.length)
const unseen = computed(() => panelOpen.value ? 0 : activity.length - seen.value)
const scrollDown = async () => { await nextTick(); threadEl.value?.scrollTo({ top: threadEl.value.scrollHeight }) }
watch([() => activity.length, panelOpen], () => {
  if (!panelOpen.value) return
  seen.value = activity.length
  scrollDown()
}, { immediate: true })
const clearActivity = () => { activity.splice(0); seen.value = 0 }
const hhmm = (t: number) => new Date(t).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })

defineExpose({ distinctIds, newIds })
</script>

<template>
  <div class="wb as-review">
    <aside class="wb-region">
      <div class="region-head"><span class="region-title">Páginas</span><span class="region-count">{{ pageCount }}</span></div>
      <div class="region-body as-pages">
        <button v-for="n in pageCount" :key="n" class="as-thumb" :class="{ on: currentPage === n - 1 }" @click="goPage(n - 1)">
          <img v-if="pageImages[n - 1]" :src="pageImages[n - 1]" alt="" />
          <div v-else class="sheet"><i v-for="l in 9" :key="l" /></div>
          <span class="meta">
            <span>Página {{ n }}</span>
            <span v-if="fieldsOnPage(n - 1)" class="count">{{ fieldsOnPage(n - 1) }} campos</span>
          </span>
        </button>
      </div>
    </aside>

    <div ref="colEl" class="as-col" :class="{ 'panel-max': panelMax }">
    <main class="wb-region as-editor">
      <div class="region-head">
        <span class="region-title">Página {{ currentPage + 1 }} de {{ pageCount }}</span>
        <span class="region-count">{{ fieldsOnPage(currentPage) }} campos</span>
        <div class="region-actions"><slot name="actions" /></div>
      </div>
      <div class="as-views">
        <button v-for="v in VIEWS" :key="v.key" :class="{ on: view === v.key }" @click="view = v.key">{{ v.label }}</button>
        <span class="legend">
          <span v-if="overflowKeys.size" class="nofit">{{ overflowKeys.size }} no caben</span>
          <i class="sw catalog" /> en el catálogo <i class="sw new" /> nuevo <i class="sw sign" /> firma
        </span>
      </div>
      <div class="region-body as-page">
        <div v-if="pageImages[currentPage]" ref="pageEl" class="as-sheet">
          <img :src="pageImages[currentPage]" alt="" />
          <button
            v-for="p in pieces" :key="p.key" :data-key="p.key" :data-fit="p.type === 'text' || p.type === 'cell' ? '' : undefined"
            class="as-box" :class="[view, p.type, { new: p.isNew, sel: selectedId === p.id, touched: touched === `${currentPage}:${p.di}`, overflow: overflowKeys.has(p.key), checked: p.checked }]"
            :style="boxStyle(p)" :title="p.title + (overflowKeys.has(p.key) ? ' · el dato demo no cabe' : '')"
            @click="pick(p.id)"
          >
            <template v-if="view === 'demo' && p.type !== 'rows' && p.type !== 'sign' && (p.type !== 'check' || p.checked)">{{ p.text }}</template>
            <span v-if="view === 'markers' && p.tag" class="tag">{{ p.tag }}</span>
          </button>
        </div>
        <div v-else class="sheet big">
          <b>Sin vista previa</b>
          <small>La conversión de Word a PDF todavía no está: sin ella no hay hojas ni campos que mostrar.</small>
          <i v-for="l in 20" :key="l" />
        </div>
      </div>
    </main>
    <template v-if="isDesktop">
      <div v-show="!panelMax" v-resize="resizeOpts" class="as-rsz" :class="{ closed: !panelOpen }" />
      <section v-show="panelOpen" class="wb-region as-claude" :style="panelMax ? undefined : { height: `${panelH}px` }" @keydown="onPanelKey">
        <div class="region-head">
          <Sparkles class="w-3.5 h-3.5" />
          <span class="region-title">Claude</span>
          <span class="region-count">{{ activity.length }}</span>
          <span v-if="working" class="live"><Loader2 class="w-3 h-3 spin" /> trabajando</span>
          <div class="region-actions">
            <button class="region-action" title="Limpiar la consola" :disabled="!activity.length" @click="clearActivity"><Eraser class="w-3.5 h-3.5" /></button>
            <button class="region-action" :title="panelMax ? 'Restaurar la consola (Esc)' : 'Maximizar la consola'" :aria-pressed="panelMax" @click="toggleMax">
              <Minimize2 v-if="panelMax" class="w-3.5 h-3.5" /><Maximize2 v-else class="w-3.5 h-3.5" />
            </button>
            <button class="region-action" title="Cerrar la consola (se abre desde el pie)" @click="closePanel"><X class="w-3.5 h-3.5" /></button>
          </div>
        </div>
        <div ref="threadEl" class="region-body as-thread">
          <p v-if="!recent.length" class="as-muted">Pedíselo a Claude en la terminal: mira la hoja y la cambia aquí, a la vista (bin/studio).</p>
          <div v-for="(a, i) in recent" :key="i" class="act" :class="a.kind">
            <span class="t">{{ hhmm(a.at) }}</span>
            <template v-if="a.kind === 'say'"><span class="msg claude">{{ a.text }}</span></template>
            <template v-else>
              <span class="ic">
                <Check v-if="a.kind === 'command' && a.ok === true" class="w-3 h-3" />
                <X v-else-if="a.kind === 'command' && a.ok === false" class="w-3 h-3" />
                <Loader2 v-else-if="a.kind === 'command'" class="w-3 h-3 spin" />
              </span>
              <span class="txt">{{ a.text }}</span>
            </template>
          </div>
        </div>
      </section>
    </template>
    </div>

    <aside class="wb-region">
      <div class="region-head"><span class="region-title">Campos</span><span class="region-count">{{ distinctIds.length }}</span></div>
      <div class="region-body as-ids">
        <h4>En esta página</h4>
        <p v-if="!currentDetected.length" class="as-muted">Sin campos en esta página.</p>
        <div v-for="(d, i) in currentDetected" :key="i" class="as-id" :class="[d.kind, { sel: selectedId === d.id, touched: touched === `${currentPage}:${i}` }]" @click="pick(d.id)">
          <span class="ref">{{ `p${currentPage + 1}#${i}` }}</span>
          <code>{{ d.id }}</code>
          <span v-if="isNew(d)" class="chip bad">nuevo</span>
          <span class="kind">{{ { text: 'texto', checkbox: 'casillas', table: 'tabla', signature: 'firma', note: 'no es dato' }[d.kind] }}</span>
          <span class="lbl" :title="labelOf(d.id) || labelFor(d.id, d.source)">{{ labelOf(d.id) || labelFor(d.id, d.source) }}<template v-if="d.kind === 'text'"> · <b>{{ demoText(d.id) }}</b></template></span>
          <div v-if="d.kind === 'checkbox'" class="opts">
            <span v-for="o in d.options" :key="o.value" class="opt" :class="{ on: o.value === demoCheck(d.id, d.options) }">{{ o.label }} → {{ o.value }}</span>
          </div>
          <div v-else-if="d.kind === 'table'" class="opts">
            <span v-for="c in d.columns" :key="c.source" class="opt" :class="{ bad: !c.known }">{{ c.name }} → {{ c.known ? `col ${c.col}` : 'nueva' }}</span>
            <span class="lbl">{{ d.rows }} filas{{ d.rowsFromGrid ? ', contadas en la cuadrícula' : '' }}</span>
          </div>
          <span v-else-if="d.kind === 'note'" class="lbl">{{ d.reason }}</span>
          <span v-else-if="d.kind === 'signature'" class="lbl">No es un dato: la llave de firma la pone el proceso de firma.</span>
        </div>
        <h4>Todo el documento</h4>
        <div v-for="(d, i) in all" :key="'all' + i" class="as-id small" :class="{ dim: d.page !== currentPage }" @click="goPage(d.page)">
          <code>{{ d.id }}</code><span class="pg">p. {{ d.page + 1 }}</span>
        </div>
        <div v-if="newIds.length" class="as-warn">{{ newIds.length }} ids no están en el catálogo: se agregan al guardar. {{ newIds.join(', ') }}.</div>
      </div>
    </aside>
    <StatusBar>
      <span class="sb-item"><FileText class="w-3 h-3" /><b>{{ fileName }}</b></span>
      <span class="sb-item">{{ summary }}</span>
      <span v-if="newIds.length" class="sb-item">{{ newIds.length }} ids nuevos</span>
      <slot name="status" />
      <template #right>
        <button v-if="isDesktop" class="sb-action sb-toggle" :class="{ on: panelOpen }" :title="panelOpen ? 'Cerrar la consola de Claude' : 'Abrir la consola de Claude'" @click="togglePanel">
          <Sparkles class="w-3 h-3" /> Claude
          <span v-if="unseen" class="unseen">{{ unseen }}</span>
        </button>
      </template>
    </StatusBar>
  </div>
</template>
