<!-- Una nota de Code en el editor (Miguel, 2026-12-14: «un editor para notas, y más adelante para correr scripts»).
     Texto plano en repos/.data/notes (fuera de git), que se guarda solo al dejar de escribir. Si el archivo cambió
     afuera (la consola, `bin/repos notes write`, otra ventana): sin cambios tuyos, toma lo nuevo; con cambios tuyos, no
     pisa nada y pregunta cuál queda. -->
<template>
  <div class="note">
    <div class="region-head note-head">
      <form v-if="renaming" class="note-rename" @submit.prevent="doRename">
        <input ref="renameInput" v-model="newName" class="input input-xs mono" aria-label="Nombre nuevo de la nota"
               @keydown.esc.prevent="renaming = false" @blur="renaming = false" />
      </form>
      <span v-else class="note-name mono" :title="`${name} · doble clic para renombrar`" @dblclick="startRename">{{ name }}</span>
      <span class="note-state" :class="{ 'bad-text': !!error }" :title="error">{{ stateText }}</span>
      <div class="region-actions">
        <button type="button" class="region-action" title="Renombrar la nota" aria-label="Renombrar la nota" @click="startRename"><span class="ui-icon" data-icon="edit" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :class="{ danger: deleteAsk }" :title="`Mandar ${name} a la papelera: primero pregunta, y con el segundo toque la manda`" :aria-label="`Mandar ${name} a la papelera`" @click="askDelete"><span class="ui-icon" data-icon="trash" aria-hidden="true"></span></button>
      </div>
    </div>
    <div v-if="conflict" class="aux-confirm warn" role="alert">
      <span class="aux-confirm-text">{{ name }} cambió afuera mientras la editabas ({{ clock(conflict.modified) }}). ¿Cuál queda?</span>
      <span class="aux-confirm-actions">
        <button type="button" class="btn btn-sm btn-destructive" @click="keepMine">Guardar la mía</button>
        <button type="button" class="btn btn-sm btn-outline" @click="takeTheirs">Usar la de afuera</button>
      </span>
    </div>
    <div v-else-if="deleteAsk" class="aux-confirm warn" role="status">
      <span class="aux-confirm-text">Mandar {{ name }} a la papelera (repos/.data/notes/.trash). Se recupera desde ahí, a mano.</span>
      <span class="aux-confirm-actions">
        <button type="button" class="btn btn-sm btn-destructive" @click="doDelete">Mandar a la papelera</button>
        <button type="button" class="btn btn-sm btn-outline" @click="deleteAsk = false">Cancelar</button>
      </span>
    </div>
    <textarea ref="area" v-model="text" class="note-text mono" spellcheck="false" :aria-label="`Contenido de ${name}`"
              :placeholder="loaded ? 'Escribí acá: se guarda solo.' : 'Leyendo…'" :disabled="!loaded"
              @input="onInput" @keydown="onKey"></textarea>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps({ name: { type: String, required: true }, active: { type: Boolean, default: false } })
const emit = defineEmits(['dirty', 'saved', 'renamed', 'removed'])

const text = ref('')
const saved = ref('') // lo último que está en disco
const version = ref('')
const modified = ref('')
const loaded = ref(false)
const saving = ref(false)
const error = ref('')
const conflict = ref(null) // la nota como está afuera, si chocó al guardar
const deleteAsk = ref(false)
const renaming = ref(false)
const newName = ref('')
const renameInput = ref(null)
const area = ref(null)

const url = () => `/api/notes/${encodeURIComponent(props.name)}`
const dirty = computed(() => loaded.value && text.value !== saved.value)
watch(dirty, (d) => emit('dirty', d), { immediate: true })

function clock(iso) {
  return iso ? new Date(iso).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }) : ''
}
const stateText = computed(() => {
  if (error.value) return error.value
  if (!loaded.value) return 'Leyendo…'
  if (conflict.value) return 'sin guardar: cambió afuera'
  if (saving.value) return 'Guardando…'
  if (dirty.value) return 'sin guardar'
  return modified.value ? `guardada ${clock(modified.value)}` : ''
})

async function load(force = false) {
  try {
    const r = await fetch(url())
    const d = await r.json()
    if (!r.ok) throw new Error(d.error || r.status)
    if (!force && loaded.value && d.version === version.value) return
    if (!force && dirty.value) return // la guardada va a chocar y preguntar
    const pos = area.value?.selectionStart
    text.value = d.content || ''
    saved.value = text.value
    version.value = d.version
    modified.value = d.modified
    loaded.value = true
    error.value = ''
    if (pos != null && props.active) nextTick(() => area.value?.setSelectionRange(pos, pos))
  } catch (e) {
    error.value = `No se pudo leer: ${e.message}`
  }
}

let timer = 0
function onInput() {
  deleteAsk.value = false
  clearTimeout(timer)
  if (!conflict.value) timer = setTimeout(() => save(), 700)
}
// ⌘S guarda ya. Tab mete un tab (es un editor de texto: para salir del campo, Esc y después Tab).
function onKey(e) {
  if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); clearTimeout(timer); save() }
  else if (e.key === 'Escape') area.value?.blur()
  else if (e.key === 'Tab' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
    e.preventDefault()
    document.execCommand('insertText', false, '\t') // deja el deshacer andando
  }
}

async function save(opts = {}) {
  if (!loaded.value || (!dirty.value && !opts.force)) return
  if (saving.value) { clearTimeout(timer); timer = setTimeout(() => save(opts), 300); return }
  saving.value = true
  const content = text.value
  try {
    const r = await fetch(url(), {
      method: 'PUT', keepalive: !!opts.keepalive,
      headers: { 'Content-Type': 'application/json', 'X-Repos': '1' },
      body: JSON.stringify({ content, version: opts.overwrite ? '' : version.value }),
    })
    const d = await r.json()
    if (r.status === 409 && d.conflict) { conflict.value = d.current || {}; return }
    if (!r.ok) throw new Error(d.error || r.status)
    saved.value = content
    version.value = d.version
    modified.value = d.modified
    conflict.value = null
    error.value = ''
    emit('saved', d)
  } catch (e) {
    error.value = `No se pudo guardar: ${e.message}`
  } finally {
    saving.value = false
  }
}
const keepMine = () => save({ force: true, overwrite: true })
async function takeTheirs() { conflict.value = null; await load(true) }

function startRename() {
  newName.value = props.name
  renaming.value = true
  nextTick(() => {
    const el = renameInput.value
    if (!el) return
    el.focus()
    const dot = props.name.lastIndexOf('.')
    el.setSelectionRange(0, dot > 0 ? dot : props.name.length)
  })
}
async function doRename() {
  const to = newName.value.trim()
  renaming.value = false
  if (!to || to === props.name) return
  clearTimeout(timer)
  await save()
  try {
    const r = await fetch(`${url()}/rename`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Repos': '1' }, body: JSON.stringify({ to }) })
    const d = await r.json()
    if (!r.ok) throw new Error(d.error || r.status)
    emit('renamed', d.name)
  } catch (e) {
    error.value = `No se pudo renombrar: ${e.message}`
  }
}

function askDelete() {
  if (deleteAsk.value) return doDelete()
  deleteAsk.value = true
}
async function doDelete() {
  clearTimeout(timer)
  try {
    const r = await fetch(url(), { method: 'DELETE', headers: { 'X-Repos': '1' } })
    if (!r.ok && r.status !== 404) throw new Error((await r.json().catch(() => ({}))).error || r.status)
    saved.value = text.value // nada que guardar al desmontarse
    emit('removed')
  } catch (e) {
    deleteAsk.value = false
    error.value = `No se pudo borrar: ${e.message}`
  }
}

// Al volver a la pestaña o a la ventana, trae lo que haya cambiado afuera (si no tenés cambios sin guardar).
watch(() => props.active, (a) => { if (a) { load(); nextTick(() => area.value?.focus()) } })
const onFocus = () => { if (props.active && document.visibilityState === 'visible') load() }
const flush = () => { if (dirty.value && !conflict.value) save({ keepalive: true }) }
let poll = 0
onMounted(() => {
  load().then(() => { if (props.active) area.value?.focus() })
  window.addEventListener('focus', onFocus)
  window.addEventListener('beforeunload', flush)
  poll = setInterval(onFocus, 10000)
})
onBeforeUnmount(() => {
  clearTimeout(timer)
  clearInterval(poll)
  window.removeEventListener('focus', onFocus)
  window.removeEventListener('beforeunload', flush)
  flush()
})
defineExpose({ save })
</script>
