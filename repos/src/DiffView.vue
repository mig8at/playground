<!-- El editor: qué cambió en un archivo, como en un PR (las líneas que salen en rojo, las que entran en verde, con los
     números de antes y de ahora), o el archivo entero si no cambió. Con los colores del lenguaje, como el editor de
     archivos (syntax.js; Miguel, 2026-12-18): el lado nuevo (lo que queda y lo que entra) y el viejo (lo que sale) se
     pintan por separado, cada uno como un texto seguido, y cada línea toma sus piezas. -->
<template>
  <div class="region-head diff-head">
    <span class="diff-path mono" :title="view.file">{{ view.file }}</span>
    <span v-if="view.change" class="diff-status" :class="view.change.status">{{ STATUS_TEXT[view.change.status] }}</span>
    <span v-if="view.change && !view.binary" class="diff-stat mono"><span class="plus">+{{ view.change.add }}</span> <span class="minus">−{{ view.change.del }}</span></span>
    <span v-else-if="!view.change" class="muted">sin cambios</span>
    <!-- Editar: sólo si lo que se ve es lo que está en la carpeta (la rama en la que está el repo); el archivo se abre en
         una pestaña del editor (Miguel, 2026-12-18). -->
    <button v-if="editable" type="button" class="region-action" title="Editarlo: se abre en una pestaña del editor (⌘S guarda)" aria-label="Editar este archivo" @click="emit('edit')"><span class="ui-icon" data-icon="edit" aria-hidden="true"></span></button>
  </div>
  <div class="region-body diff-body mono">
    <div v-if="view.binary" class="diff-note muted">Es un archivo binario: no se muestra.</div>
    <div v-else-if="view.change?.old" class="diff-note muted">Renombrado: antes era {{ view.change.old }}</div>
    <table v-if="lines.length" class="diff-table">
      <tbody>
        <tr v-for="(l, i) in lines" :key="i" :class="l.kind">
          <td class="ln">{{ l.a }}</td><td class="ln">{{ l.b }}</td>
          <td class="code"><span class="sign">{{ l.sign }}</span><template v-if="painted(l)"><span v-for="(p, j) in painted(l)" :key="j" :class="p[1]">{{ p[0] }}</span></template><template v-else>{{ l.text }}</template></td>
        </tr>
      </tbody>
    </table>
    <div v-else-if="view.change && !view.binary && !view.change.old" class="diff-note muted">Sin diferencias de texto (cambió sólo el modo o es un archivo vacío).</div>
    <div v-if="view.truncated" class="diff-note muted">Recortado: el archivo pasa de 2 MB.</div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'

const props = defineProps({ view: { type: Object, required: true }, editable: Boolean })
const emit = defineEmits(['edit'])
const STATUS_TEXT = { added: 'nuevo', modified: 'cambiado', deleted: 'borrado', renamed: 'renombrado' }

const lines = computed(() => {
  const v = props.view
  if (v.binary) return []
  if (!v.change) {
    const body = (v.content || '').replace(/\n$/, '')
    return body ? body.split('\n').map((text, i) => ({ kind: 'ctx', a: '', b: i + 1, sign: ' ', text })) : []
  }
  const out = []
  let a = 0
  let b = 0
  let inHunk = false
  for (const raw of (v.diff || '').split('\n')) {
    const m = raw.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@ ?(.*)$/)
    if (m) {
      a = +m[1]
      b = +m[2]
      inHunk = true
      out.push({ kind: 'hunk', a: '', b: '', sign: '', text: m[3] ? `⋯ ${m[3]}` : '⋯' })
      continue
    }
    if (!inHunk) continue // la cabecera del diff (diff --git, index, ---, +++)
    if (raw.startsWith('+')) out.push({ kind: 'add', a: '', b: b++, sign: '+', text: raw.slice(1) })
    else if (raw.startsWith('-')) out.push({ kind: 'del', a: a++, b: '', sign: '−', text: raw.slice(1) })
    else if (raw.startsWith(' ')) out.push({ kind: 'ctx', a: a++, b: b++, sign: ' ', text: raw.slice(1) })
    else if (raw.startsWith('\\')) out.push({ kind: 'hunk', a: '', b: '', sign: '', text: 'sin salto de línea al final' })
  }
  return out
})

// Los colores: el lado nuevo son las líneas con número de ahora (b), el viejo las que sólo tienen el de antes (a). Se
// pinta cada lado como un texto seguido, así un comentario o un string de varias líneas sale bien dentro de un trozo.
const paint = ref(null)
let seq = 0
watch(lines, async (ls) => {
  const my = ++seq
  paint.value = null
  const newer = ls.filter((l) => l.kind === 'ctx' || l.kind === 'add')
  const older = ls.filter((l) => l.kind === 'del')
  const path = props.view.file || ''
  // syntax.js (y lo que arrastra de CodeMirror) se baja la primera vez que se pinta un diff.
  const { highlightLines } = await import('./syntax.js')
  const [n, o] = await Promise.all([
    highlightLines(path, newer.map((l) => l.text).join('\n')),
    highlightLines(path, older.map((l) => l.text).join('\n')),
  ])
  if (my !== seq || (!n && !o)) return
  const map = new Map()
  newer.forEach((l, i) => n && map.set(l, n[i]))
  older.forEach((l, i) => o && map.set(l, o[i]))
  paint.value = map
}, { immediate: true })
const painted = (l) => paint.value?.get(l)
</script>
