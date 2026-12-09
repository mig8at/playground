<script setup lang="ts">
// El catálogo de campos del ambiente: qué ids hay, cómo es cada uno y en qué documentos se usa. Se consulta; no se
// edita a mano. Los ids nuevos los agrega el asistente al guardar un documento, o se traen de otro ambiente con
// «Importar catálogo» (sólo se agregan los que faltan: uno que existe no se cambia ni se borra, porque lo usan
// documentos). «Exportar catálogo» baja el del ambiente como .json.
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { ChevronLeft, Search, Download, Upload, Loader2, Copy, Check, FileText, List, Type, SquareCheck, Table2, CircleCheck, CircleDashed, Folder, MousePointerClick } from 'lucide-vue-next'
import { useStudio } from '../store/studio'
import { currentEnv } from '../services/env'
import StatusBar from '../components/StatusBar.vue'
import type { CatalogField } from '../services/types'

const router = useRouter()
const store = useStudio()

// Dónde se usa cada id: se lee de los mappers de todos los documentos del ambiente.
const usage = ref<Record<string, string[]> | null>(null)
const usageProgress = ref('')
const loadUsage = async () => {
  usage.value = null
  usage.value = await store.catalogUsage((done, total) => { usageProgress.value = `${done} de ${total} documentos` })
}
onMounted(async () => {
  if (!store.catalogLoaded) await store.loadCatalog()
  loadUsage()
})
const usesOf = (id: string) => usage.value?.[id] || []

// Los grupos de la izquierda: todos, por tipo, por uso y por familia (el prefijo del id, si junta 3 o más).
type Group = { key: string; label: string; test: (f: CatalogField) => boolean; icon?: unknown; prefix?: string }
// El nombre de cada familia de ids (su prefijo), para no mostrar «birth_…», que parece un texto cortado. Una familia
// nueva sin nombre acá muestra su prefijo.
const FAMILY_LABELS: Record<string, string> = {
  birth: 'Nacimiento', codebtor: 'Codeudor', document: 'Identidad', fatca: 'FATCA', fee: 'Cuota',
  fianza: 'Fianza', filing: 'Radicación', first: 'Primeros', funds: 'Origen de fondos', gender: 'Género',
  monthly: 'Mensual', payment: 'Plan de pagos', pep: 'PEP', proxy: 'Apoderado', signature: 'Firma',
  supplier: 'Proveedor', total: 'Totales', work: 'Trabajo', credit: 'Crédito', interview: 'Entrevista',
  promissory: 'Pagaré', document_issue: 'Expedición', insurance: 'Seguro', financial: 'Protección financiera',
}
const TYPE_LABEL: Record<CatalogField['type'], string> = { text: 'texto', checkbox: 'casillas', table: 'tabla' }
const families = computed(() => {
  const count: Record<string, number> = {}
  for (const f of store.catalog.fields) { if (!f.id.includes('_')) continue; const p = f.id.split('_')[0]; count[p] = (count[p] || 0) + 1 }
  return Object.entries(count).filter(([, n]) => n >= 3).map(([p]) => p).sort()
})
const groups = computed<{ title: string; items: Group[] }[]>(() => [
  { title: '', items: [{ key: 'all', label: 'Todos los ids', icon: List, test: () => true }] },
  {
    title: 'Por tipo', items: [
      { key: 'text', label: 'Texto', icon: Type, test: f => f.type === 'text' },
      { key: 'checkbox', label: 'Casillas', icon: SquareCheck, test: f => f.type === 'checkbox' },
      { key: 'table', label: 'Tablas', icon: Table2, test: f => f.type === 'table' },
    ],
  },
  {
    title: 'Por uso', items: [
      { key: 'used', label: 'En uso', icon: CircleCheck, test: f => usesOf(f.id).length > 0 },
      { key: 'unused', label: 'Sin usar', icon: CircleDashed, test: f => usage.value != null && usesOf(f.id).length === 0 },
    ],
  },
  {
    title: 'Familias', items: families.value
      .map(p => ({ key: `fam:${p}`, label: FAMILY_LABELS[p] || p, prefix: `${p}_`, test: (f: CatalogField) => f.id.startsWith(`${p}_`) }))
      .sort((a, b) => a.label.localeCompare(b.label)),
  },
])
const allGroups = computed(() => groups.value.flatMap(g => g.items))
const groupKey = ref('all')
const group = computed(() => allGroups.value.find(g => g.key === groupKey.value) || allGroups.value[0])
const countOf = (g: Group) => store.catalog.fields.filter(g.test).length

const q = ref('')
const rows = computed(() => {
  const n = q.value.trim().toLowerCase()
  return store.catalog.fields
    .filter(group.value.test)
    .filter(f => !n || f.id.includes(n) || (f.label || '').toLowerCase().includes(n))
    .slice().sort((a, b) => a.id.localeCompare(b.id))
})

const selectedId = ref<string | null>(null)
const selected = computed(() => store.catalog.fields.find(f => f.id === selectedId.value) || null)
const demo = (f: CatalogField) => f.options?.length ? f.options.join(' · ') : Array.isArray(f.defaultValue) ? `${f.defaultValue.length} celdas` : (f.defaultValue || '—')
// La tabla de un campo de tabla, con sus valores demo (filas × columnas).
const tableOf = (f: CatalogField) => {
  if (!Array.isArray(f.defaultValue)) return null
  const cells = f.defaultValue
  const rowsN = Math.max(0, ...cells.map(c => c.row || 0))
  const colsN = Math.max(0, ...cells.map(c => c.col || 0))
  return Array.from({ length: rowsN }, (_, r) => Array.from({ length: colsN }, (_, c) => cells.find(x => x.row === r + 1 && x.col === c + 1)?.value ?? ''))
}
const copied = ref(false)
const copyId = async () => {
  if (!selected.value) return
  try { await navigator.clipboard.writeText(selected.value.id); copied.value = true; setTimeout(() => { copied.value = false }, 1200) } catch { /* sin portapapeles */ }
}
// Los documentos que usan el id elegido, juntos por proyecto.
const usesByProject = computed(() => {
  const out: Record<string, string[]> = {}
  for (const r of selected.value ? usesOf(selected.value.id) : []) { const [p, d] = r.split('/'); (out[p] ||= []).push(d) }
  return Object.entries(out)
})
const openDoc = (r: string) => { const [p, d] = r.split('/'); router.push(`/project/${p}/doc/${d}`) }

const busy = ref<'export' | 'import' | null>(null)
const exportCatalog = async () => { busy.value = 'export'; await store.exportCatalog(); busy.value = null }
const importCatalog = async () => {
  busy.value = 'import'
  const res = await store.importCatalog()
  busy.value = null
  if (res?.added.length) { groupKey.value = 'all'; q.value = ''; selectedId.value = res.added[0] }
}
const unusedCount = computed(() => usage.value ? store.catalog.fields.filter(f => !usesOf(f.id).length).length : null)
</script>

<template>
  <div class="wb cat-wb">
    <aside class="wb-region">
      <div class="region-head">
        <button class="region-action" title="Volver a proyectos" @click="router.push('/')"><ChevronLeft class="w-4 h-4" /></button>
        <span class="region-title">Catálogo</span>
        <span class="region-count">{{ store.catalog.fields.length }}</span>
      </div>
      <nav class="region-body cat-groups">
        <template v-for="g in groups" :key="g.title">
          <h4 v-if="g.title && g.items.length">{{ g.title }}</h4>
          <button
            v-for="it in g.items" :key="it.key" :class="{ on: groupKey === it.key, fam: !!it.prefix }"
            :title="it.prefix ? `Los ids que empiezan con ${it.prefix}` : it.label" @click="groupKey = it.key; selectedId = null"
          >
            <component :is="it.icon" v-if="it.icon" class="ic w-3.5 h-3.5" />
            <span class="name">{{ it.label }}</span>
            <code v-if="it.prefix" class="prefix">{{ it.prefix }}</code>
            <span class="n">{{ it.key === 'used' || it.key === 'unused' ? (usage ? countOf(it) : '…') : countOf(it) }}</span>
          </button>
        </template>
      </nav>
    </aside>

    <main class="wb-region cat-main">
      <div class="region-head">
        <span class="region-title">{{ group.label }}</span>
        <code v-if="group.prefix" class="head-prefix">{{ group.prefix }}</code>
        <span class="region-count">{{ rows.length }}</span>
        <div class="region-actions">
          <button class="cat-btn" :disabled="!!busy" title="Agregar a este ambiente los ids que falten de un catálogo exportado (.json, o el fields.json de un .zip de documentos)" @click="importCatalog">
            <Loader2 v-if="busy === 'import'" class="w-3.5 h-3.5 spin" /><Upload v-else class="w-3.5 h-3.5" /><span class="txt">Importar catálogo</span>
          </button>
          <button class="cat-btn" :disabled="!!busy" :title="`El catálogo de ${currentEnv.label} en un .json`" @click="exportCatalog">
            <Loader2 v-if="busy === 'export'" class="w-3.5 h-3.5 spin" /><Download v-else class="w-3.5 h-3.5" /><span class="txt">Exportar catálogo</span>
          </button>
        </div>
      </div>
      <div class="subband">
        <label class="cat-search"><Search class="w-3.5 h-3.5" /><input v-model="q" placeholder="Buscar por id o nombre" /></label>
      </div>
      <div class="region-body cat-list">
        <div class="cat-cols"><span>Id</span><span>Tipo</span><span class="nm">Nombre</span><span class="r">Usos</span><span class="demo">Valor demo</span></div>
        <button v-for="f in rows" :key="f.id" class="cat-row" :class="{ on: selectedId === f.id }" @click="selectedId = f.id">
          <code>{{ f.id }}</code>
          <span class="type" :class="f.type">{{ TYPE_LABEL[f.type] }}</span>
          <span class="label">{{ f.label || '—' }}</span>
          <span class="uses" :class="{ zero: usage && !usesOf(f.id).length }" :title="usage ? `${usesOf(f.id).length} documentos lo usan` : ''">{{ usage ? (usesOf(f.id).length || '—') : '' }}</span>
          <span class="demo">{{ demo(f) }}</span>
        </button>
        <p v-if="!rows.length" class="cat-empty">{{ q ? `Nada con «${q}».` : 'No hay ids en este grupo.' }}</p>
      </div>
    </main>

    <aside class="wb-region">
      <div class="region-head"><span class="region-title">Detalle</span></div>
      <div class="region-body cat-detail">
        <template v-if="selected">
          <section class="hero">
            <span class="type" :class="selected.type">{{ TYPE_LABEL[selected.type] }}</span>
            <div class="id-line">
              <code>{{ selected.id }}</code>
              <button class="region-action" :title="copied ? 'Copiado' : 'Copiar el id'" @click="copyId"><Check v-if="copied" class="w-3.5 h-3.5" /><Copy v-else class="w-3.5 h-3.5" /></button>
            </div>
            <p class="lbl">{{ selected.label || 'Sin nombre' }}</p>
          </section>

          <section v-if="selected.options?.length" class="block">
            <h4>Opciones</h4>
            <div class="chips"><span v-for="o in selected.options" :key="o">{{ o }}</span></div>
          </section>
          <section v-else-if="tableOf(selected)" class="block">
            <h4>Valores demo</h4>
            <div class="tbl-wrap">
              <table class="tbl"><tr v-for="(r, i) in tableOf(selected)" :key="i"><td v-for="(c, j) in r" :key="j">{{ c }}</td></tr></table>
            </div>
          </section>
          <section v-else class="block">
            <h4>Valor demo</h4>
            <div class="demo-box">{{ selected.defaultValue || '—' }}</div>
          </section>

          <section class="block">
            <h4>Se usa en <span v-if="usage && usesOf(selected.id).length" class="sub">{{ usesOf(selected.id).length }} documentos · {{ usesByProject.length }} proyecto{{ usesByProject.length > 1 ? 's' : '' }}</span></h4>
            <p v-if="!usage" class="muted"><Loader2 class="w-3 h-3 spin" /> Leyendo los documentos… {{ usageProgress }}</p>
            <p v-else-if="!usesOf(selected.id).length" class="muted">Ningún documento de {{ currentEnv.label }} lo usa.</p>
            <div v-for="[p, docs] in usesByProject" v-else :key="p" class="proj">
              <div class="proj-name"><Folder class="w-3.5 h-3.5" /> {{ p }}</div>
              <button v-for="d in docs" :key="d" class="use" @click="openDoc(`${p}/${d}`)"><FileText class="w-3.5 h-3.5" /> {{ d }}</button>
            </div>
          </section>
        </template>
        <div v-else class="empty-detail">
          <MousePointerClick class="w-5 h-5" />
          <p>Elegí un id para ver cómo es y en qué documentos se usa.</p>
        </div>
      </div>
    </aside>

    <StatusBar>
      <span class="sb-item"><List class="w-3 h-3" /><b>{{ store.catalog.fields.length }} ids</b>{{ store.catalogIsDefault ? ' · el servicio no tiene catálogo: el de por defecto' : '' }}</span>
      <span class="sb-item">{{ usage ? `${store.catalog.fields.length - (unusedCount || 0)} en uso · ${unusedCount} sin usar` : `leyendo documentos ${usageProgress}` }}</span>
    </StatusBar>
  </div>
</template>

<style scoped>
.cat-wb { --wb-cols: 248px minmax(0, 1fr) 340px; }

/* Los grupos: un renglón por grupo, con su ícono o su prefijo, y el conteo a la derecha. */
.cat-groups { padding: 8px 8px 14px; display: flex; flex-direction: column; gap: 1px; }
.cat-groups h4 { font-size: var(--text-xs); color: var(--text3); font-weight: 600; margin: 14px 10px 4px; }
.cat-groups button { display: flex; align-items: center; gap: 8px; min-height: 30px; padding: 0 10px; border-radius: var(--radius-sm); font-size: var(--text-sm); color: var(--text2); text-align: left; transition: background var(--motion-fast), color var(--motion-fast); }
.cat-groups button:hover { background: var(--surface2); color: var(--text); }
.cat-groups button.on { background: color-mix(in oklch, var(--brand) 12%, transparent); color: var(--text); font-weight: 500; }
.cat-groups button.on .ic { color: var(--brand); }
/* Sobre el tinte de la fila elegida, el conteo en `--text3` daba 4,33:1 en oscuro: toma la tinta de la fila. */
.cat-groups button.on .n { color: var(--text2); }
.cat-groups .ic { flex-shrink: 0; color: var(--text3); }
.cat-groups .name { flex: 1 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cat-groups .prefix { flex-shrink: 0; font-family: var(--font-mono); font-size: var(--text-xs); color: var(--text3); display: none; }
/* El prefijo de una familia, sólo al pasar o en la elegida: así el nombre tiene todo el ancho. */
.cat-groups button:hover .prefix, .cat-groups button.on .prefix { display: inline; }
.cat-groups .n { flex-shrink: 0; min-width: 22px; text-align: right; font-family: var(--font-mono); font-size: var(--text-xs); color: var(--text3); }
.head-prefix { font-family: var(--font-mono); font-size: var(--text-xs); color: var(--text3); }

.cat-btn { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border-radius: var(--radius-sm); border: 1px solid var(--border); background: var(--bg); color: var(--text2); font-size: var(--text-sm); transition: color var(--motion-fast), border-color var(--motion-fast); }
.cat-btn:hover { color: var(--text); border-color: var(--border2); }
.cat-btn:disabled { opacity: .5; pointer-events: none; }
/* Angosto, los botones quedan en su ícono (lo dicen en su title) y el título del grupo no se tapa. */
.cat-main { container-type: inline-size; }
.cat-main .region-title { flex-shrink: 0; }
@container (max-width: 560px) {
  .cat-btn { width: 28px; padding: 0; justify-content: center; }
  .cat-btn .txt { display: none; }
}
.cat-search { flex: 1; display: flex; align-items: center; gap: 6px; height: 28px; padding: 0 8px; color: var(--text3); }
.cat-search input { flex: 1; background: transparent; border: 0; padding: 0; box-shadow: none; outline: none; color: var(--text); font-size: var(--text-base); }

/* La lista: columnas con encabezado fijo arriba. */
.cat-list { padding: 0 8px 12px; container-type: inline-size; }
.cat-cols, .cat-row { display: grid; grid-template-columns: minmax(160px, 1.1fr) 70px minmax(100px, 1.2fr) 40px minmax(90px, 1fr); gap: 12px; align-items: center; padding: 0 10px; }
.cat-cols { position: sticky; top: 0; z-index: 1; height: 32px; font-size: var(--text-xs); font-weight: 600; color: var(--text3); background: var(--panel); border-bottom: 1px solid var(--border); margin: 0 -8px 4px; padding: 0 18px; }
.cat-cols .r { text-align: right; }
.cat-row { width: 100%; min-height: 34px; border-radius: var(--radius-sm); font-size: var(--text-sm); text-align: left; border: 1px solid transparent; transition: background var(--motion-fast); }
.cat-row:hover { background: var(--surface2); }
.cat-row.on { background: color-mix(in oklch, var(--brand) 9%, transparent); border-color: color-mix(in oklch, var(--brand) 40%, transparent); }
.cat-row code { font-family: var(--font-mono); font-size: var(--text-sm); color: var(--text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cat-row .label { color: var(--text2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cat-row .demo { color: var(--text3); font-family: var(--font-mono); font-size: var(--text-xs); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cat-row .uses { justify-self: end; min-width: 22px; text-align: center; font-family: var(--font-mono); font-size: var(--text-xs); line-height: 18px; padding: 0 6px; border-radius: var(--radius); background: var(--surface2); color: var(--text); }
.cat-row .uses.zero { background: transparent; color: var(--text3); }
/* Lo que se va al angostar: primero el valor demo, después el nombre (los dos están en el detalle). */
@container (max-width: 620px) {
  .cat-cols, .cat-row { grid-template-columns: minmax(130px, 1fr) 70px minmax(80px, 1fr) 40px; }
  .cat-cols .demo, .cat-row .demo { display: none; }
}
@container (max-width: 420px) {
  .cat-cols, .cat-row { grid-template-columns: minmax(0, 1fr) 70px 40px; }
  .cat-cols .nm, .cat-row .label { display: none; }
}
.type { justify-self: start; display: inline-flex; align-items: center; gap: 5px; font-size: var(--text-xs); padding: 0 7px; line-height: 18px; border-radius: var(--radius); background: var(--surface2); color: var(--text2); }
.type::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: var(--text3); }
.type.checkbox::before { background: var(--secondary); }
.type.table::before { background: var(--brand); }
.cat-empty { padding: 40px; text-align: center; color: var(--text3); font-size: var(--text-base); }

/* El detalle: el id grande arriba, y debajo bloques con su título. */
.cat-detail { padding: 0 0 20px; font-size: var(--text-sm); }
.cat-detail .hero { padding: 16px 16px 14px; border-bottom: 1px solid var(--border); background: color-mix(in oklch, var(--surface2) 60%, transparent); }
.cat-detail .id-line { display: flex; align-items: center; gap: 4px; margin-top: 10px; }
.cat-detail .id-line code { font-family: var(--font-mono); font-size: 15px; font-weight: 600; color: var(--text); overflow-wrap: anywhere; }
.cat-detail .lbl { color: var(--text2); margin-top: 4px; font-size: var(--text-base); }
.cat-detail .block { padding: 14px 16px 0; }
.cat-detail h4 { display: flex; align-items: baseline; gap: 8px; font-size: var(--text-xs); color: var(--text3); font-weight: 600; margin-bottom: 8px; }
.cat-detail h4 .sub { font-weight: 400; }
.cat-detail .demo-box { font-family: var(--font-mono); font-size: var(--text-sm); color: var(--text); padding: 8px 10px; border-radius: var(--radius); border: 1px solid var(--border); background: var(--bg); overflow-wrap: anywhere; }
.cat-detail .chips { display: flex; flex-wrap: wrap; gap: 4px; }
.cat-detail .chips span { font-family: var(--font-mono); font-size: var(--text-xs); padding: 2px 8px; border-radius: var(--radius); background: var(--surface2); color: var(--text); }
.cat-detail .muted { color: var(--text3); display: flex; align-items: center; gap: 6px; }
.cat-detail .proj { margin-bottom: 10px; }
.cat-detail .proj-name { display: flex; align-items: center; gap: 6px; font-size: var(--text-sm); font-weight: 600; color: var(--text); margin-bottom: 2px; }
.cat-detail .proj-name svg { color: var(--text3); }
.cat-detail .use { display: flex; align-items: center; gap: 6px; width: 100%; padding: 5px 8px 5px 20px; border-radius: var(--radius-sm); color: var(--text2); font-family: var(--font-mono); font-size: var(--text-sm); text-align: left; }
.cat-detail .use:hover { background: var(--surface2); color: var(--text); }
.cat-detail .use svg { color: var(--text3); flex-shrink: 0; }
.empty-detail { height: 100%; min-height: 220px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 24px; text-align: center; color: var(--text3); }
.empty-detail p { max-width: 220px; line-height: 1.45; }
.tbl-wrap { overflow: auto; border: 1px solid var(--border); border-radius: var(--radius); }
.tbl { border-collapse: collapse; font-family: var(--font-mono); font-size: var(--text-xs); }
.tbl td { border-bottom: 1px solid var(--border); border-right: 1px solid var(--border); padding: 3px 6px; white-space: nowrap; color: var(--text2); }
</style>
