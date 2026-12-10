<!-- El editor: qué cambió en un archivo, como en un PR (las líneas que salen en rojo, las que entran en verde, con los
     números de antes y de ahora), o el archivo entero si no cambió. -->
<template>
  <div class="region-head diff-head">
    <span class="diff-path mono" :title="view.file">{{ view.file }}</span>
    <span v-if="view.change" class="diff-status" :class="view.change.status">{{ STATUS_TEXT[view.change.status] }}</span>
    <span v-if="view.change && !view.binary" class="diff-stat mono"><span class="plus">+{{ view.change.add }}</span> <span class="minus">−{{ view.change.del }}</span></span>
    <span v-else-if="!view.change" class="muted">sin cambios</span>
  </div>
  <div class="region-body diff-body mono">
    <div v-if="view.binary" class="diff-note muted">Es un archivo binario: no se muestra.</div>
    <div v-else-if="view.change?.old" class="diff-note muted">Renombrado: antes era {{ view.change.old }}</div>
    <table v-if="lines.length" class="diff-table">
      <tbody>
        <tr v-for="(l, i) in lines" :key="i" :class="l.kind">
          <td class="ln">{{ l.a }}</td><td class="ln">{{ l.b }}</td>
          <td class="code"><span class="sign">{{ l.sign }}</span>{{ l.text }}</td>
        </tr>
      </tbody>
    </table>
    <div v-else-if="view.change && !view.binary && !view.change.old" class="diff-note muted">Sin diferencias de texto (cambió sólo el modo o es un archivo vacío).</div>
    <div v-if="view.truncated" class="diff-note muted">Recortado: el archivo pasa de 2 MB.</div>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({ view: { type: Object, required: true } })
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
</script>
