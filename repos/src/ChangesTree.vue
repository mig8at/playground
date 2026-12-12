<!-- La barra derecha: el árbol de carpetas del repo en la rama elegida, con lo que cambió en verde (Miguel, 2026-12-10:
     «cuando le dé clic a la rama, en el sidebar derecho el árbol de carpetas de ese repo con los archivos que cambiaron
     en verdecito; al darle clic al archivito, en el editor qué cambió»). Se abren solas las carpetas que tienen
     cambios; las demás quedan cerradas (legacy-backend tiene ~6000 archivos y sólo se dibuja lo abierto). Un borrado
     va tachado en rojo. «Sólo lo que cambió» deja el árbol con los cambiados y sus carpetas. -->
<template>
  <div class="region-body changes-tree" role="tree" :aria-label="`Archivos de ${changes.branch}`">
    <div v-for="row in rows" :key="row.path" class="ct-row" :class="[row.dir ? 'ct-dir' : 'ct-file', row.status, { on: row.path === file }]"
         :style="{ paddingLeft: `calc(var(--space-2) + ${row.depth * 12}px)` }" role="treeitem" :aria-expanded="row.dir ? row.open : null"
         tabindex="0" :title="rowTip(row)" @click="activate(row)" @keydown.enter="activate(row)">
      <span v-if="row.dir" class="ui-icon ct-chevron" :class="{ open: row.open }" data-icon="chevron" aria-hidden="true"></span>
      <span v-else class="ct-mark" aria-hidden="true"></span>
      <span class="ct-name">{{ row.name }}</span>
      <span v-if="row.dir && row.changed" class="ct-count">{{ row.changed }}</span>
      <span v-if="!row.dir && row.change" class="ct-stat mono">
        <template v-if="row.change.binary">bin</template>
        <template v-else><span v-if="row.change.add" class="plus">+{{ row.change.add }}</span> <span v-if="row.change.del" class="minus">−{{ row.change.del }}</span></template>
      </span>
    </div>
    <div v-if="!rows.length" class="ct-empty muted">{{ onlyChanged ? 'Nada cambió en esta rama' : 'El repo está vacío' }}</div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'

const props = defineProps({
  changes: { type: Object, required: true },
  file: { type: String, default: '' },
  onlyChanged: { type: Boolean, default: false },
})
const emit = defineEmits(['open'])

const STATUS_TEXT = { added: 'nuevo', modified: 'cambiado', deleted: 'borrado', renamed: 'renombrado' }

// El árbol, armado una vez por respuesta: cada carpeta con sus hijos y cuántos archivos cambiados hay adentro.
const tree = computed(() => {
  const byPath = new Map((props.changes.files || []).map((f) => [f.path, f]))
  const root = { path: '', children: new Map(), changed: 0 }
  const paths = props.onlyChanged ? [...byPath.keys()] : props.changes.tree || []
  for (const p of paths) {
    const parts = p.split('/')
    const change = byPath.get(p) || null
    let node = root
    if (change) root.changed++
    parts.forEach((name, i) => {
      const path = parts.slice(0, i + 1).join('/')
      const leaf = i === parts.length - 1
      let child = node.children.get(name)
      if (!child) {
        child = leaf ? { path, name, dir: false, change } : { path, name, dir: true, children: new Map(), changed: 0 }
        node.children.set(name, child)
      }
      if (change && !leaf) child.changed++
      node = child
    })
  }
  return root
})

// Abiertas: las carpetas con cambios, al llegar otra rama; después, lo que abras o cierres vos.
const open = ref(new Set())
function openChanged() {
  const s = new Set()
  for (const f of props.changes.files || []) {
    const parts = f.path.split('/')
    for (let i = 1; i < parts.length; i++) s.add(parts.slice(0, i).join('/'))
  }
  open.value = s
}
watch(() => [props.changes.repo, props.changes.branch], openChanged, { immediate: true })

// Lo que se dibuja: carpetas primero, después archivos, cada grupo por nombre; sólo los hijos de lo abierto.
const rows = computed(() => {
  const out = []
  const walk = (node, depth) => {
    const kids = [...node.children.values()].sort((a, b) => (a.dir !== b.dir ? (a.dir ? -1 : 1) : a.name.localeCompare(b.name)))
    for (const k of kids) {
      const isOpen = k.dir && open.value.has(k.path)
      out.push({ path: k.path, name: k.name, depth, dir: k.dir, open: isOpen, changed: k.changed, change: k.change,
        status: k.dir ? (k.changed ? 'has-changes' : '') : k.change ? k.change.status : '' })
      if (isOpen) walk(k, depth + 1)
    }
  }
  walk(tree.value, 0)
  return out
})

function activate(row) {
  if (!row.dir) return emit('open', row.path)
  const s = new Set(open.value)
  if (s.has(row.path)) s.delete(row.path)
  else s.add(row.path)
  open.value = s
}
function rowTip(row) {
  if (row.dir) return row.changed ? `${row.path}: ${row.changed} ${row.changed === 1 ? 'archivo cambiado' : 'archivos cambiados'}` : row.path
  if (!row.change) return `${row.path}: sin cambios`
  const c = row.change
  const lines = [`${row.path}: ${STATUS_TEXT[c.status] || c.status}${c.untracked ? ' (sin seguir por git)' : ''}`]
  if (c.old) lines.push(`antes: ${c.old}`)
  if (!c.binary) lines.push(`+${c.add} −${c.del}`)
  return lines.join('\n')
}
</script>
