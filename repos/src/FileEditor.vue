<!-- Un archivo de la Mac en el editor de Code (Miguel, 2026-12-18: «que Code sea la predeterminada para abrir archivos
     de texto, código…», y con resaltado). Llega por un doble clic en el Finder: macOS se lo da a Cockpit, que lleva a
     Code a #/open?path=<ruta>. CodeMirror 6 con el lenguaje según la extensión (se carga sólo el que hace falta), números
     de línea, buscar y reemplazar (⌘F), deshacer y plegado. NO autocompleta ni salta a la definición: no es un IDE.
     Se guarda con ⌘S, y solo al cambiar de pestaña, al salir de la ventana o al cerrar la pestaña: lo sin guardar no se
     pierde. Si el archivo cambió afuera (otra app, una sesión de Claude): sin cambios tuyos, toma lo nuevo; con
     cambios tuyos, no pisa nada y pregunta cuál queda. El servidor: server/files.go. -->
<template>
  <div class="note">
    <div class="region-head note-head">
      <span class="note-name mono" :title="path">{{ name }}</span>
      <span class="file-dir mono" :title="path">{{ dir }}</span>
      <span class="note-state" :class="{ 'bad-text': !!error }" :title="error">{{ stateText }}</span>
    </div>
    <div v-if="conflict" class="aux-confirm warn" role="alert">
      <span class="aux-confirm-text">{{ name }} cambió afuera mientras lo editabas ({{ clock(conflict.modified) }}). ¿Cuál queda?</span>
      <span class="aux-confirm-actions">
        <button type="button" class="btn btn-sm btn-destructive" @click="keepMine">Guardar el mío</button>
        <button type="button" class="btn btn-sm btn-outline" @click="takeTheirs">Usar el de afuera</button>
      </span>
    </div>
    <div v-if="!loaded && error" class="region-body editor-empty"><span class="bad-text">{{ error }}</span></div>
    <div ref="host" class="file-code" :class="{ hidden: !loaded }"></div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { EditorView, keymap } from '@codemirror/view'
import { Compartment, EditorState, Transaction } from '@codemirror/state'
import { basicSetup } from 'codemirror'
import { indentWithTab } from '@codemirror/commands'
import { HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language'
import { tags as t } from '@lezer/highlight'

const props = defineProps({ path: { type: String, required: true }, active: { type: Boolean, default: false } })
const emit = defineEmits(['dirty'])

const host = ref(null)
const saved = ref('') // lo último que está en disco
const current = ref('') // lo que hay en el editor
const version = ref('')
const modified = ref('')
const loaded = ref(false)
const saving = ref(false)
const error = ref('')
const conflict = ref(null)
let view = null
const language = new Compartment()

const name = computed(() => props.path.split('/').pop())
const dir = computed(() => props.path.slice(0, -name.value.length - 1).replace(/^\/Users\/[^/]+/, '~'))
const dirty = computed(() => loaded.value && current.value !== saved.value)
watch(dirty, (d) => emit('dirty', d), { immediate: true })

function clock(iso) {
  return iso ? new Date(iso).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }) : ''
}
const stateText = computed(() => {
  if (error.value) return error.value
  if (!loaded.value) return 'Leyendo…'
  if (conflict.value) return 'sin guardar: cambió afuera'
  if (saving.value) return 'Guardando…'
  if (dirty.value) return 'sin guardar · ⌘S'
  return modified.value ? `guardado ${clock(modified.value)}` : ''
})

/* El lenguaje, por la extensión o el nombre. Cada uno se baja la primera vez que hace falta. */
const legacy = (load) => async () => StreamLanguage.define(await load())
const LANGS = {
  js: async () => (await import('@codemirror/lang-javascript')).javascript(),
  jsx: async () => (await import('@codemirror/lang-javascript')).javascript({ jsx: true }),
  ts: async () => (await import('@codemirror/lang-javascript')).javascript({ typescript: true }),
  tsx: async () => (await import('@codemirror/lang-javascript')).javascript({ typescript: true, jsx: true }),
  json: async () => (await import('@codemirror/lang-json')).json(),
  md: async () => (await import('@codemirror/lang-markdown')).markdown(),
  py: async () => (await import('@codemirror/lang-python')).python(),
  php: async () => (await import('@codemirror/lang-php')).php(),
  go: async () => (await import('@codemirror/lang-go')).go(),
  rs: async () => (await import('@codemirror/lang-rust')).rust(),
  sql: async () => (await import('@codemirror/lang-sql')).sql(),
  yaml: async () => (await import('@codemirror/lang-yaml')).yaml(),
  html: async () => (await import('@codemirror/lang-html')).html(),
  css: async () => (await import('@codemirror/lang-css')).css(),
  vue: async () => (await import('@codemirror/lang-vue')).vue(),
  xml: async () => (await import('@codemirror/lang-xml')).xml(),
  sh: legacy(async () => (await import('@codemirror/legacy-modes/mode/shell')).shell),
  toml: legacy(async () => (await import('@codemirror/legacy-modes/mode/toml')).toml),
  dockerfile: legacy(async () => (await import('@codemirror/legacy-modes/mode/dockerfile')).dockerFile),
  properties: legacy(async () => (await import('@codemirror/legacy-modes/mode/properties')).properties),
}
const ALIASES = {
  mjs: 'js', cjs: 'js', mts: 'ts', cts: 'ts', jsonc: 'json', json5: 'json', jsonl: 'json', markdown: 'md',
  yml: 'yaml', htm: 'html', scss: 'css', less: 'css', svg: 'xml', plist: 'xml', xsd: 'xml', bash: 'sh', zsh: 'sh',
  env: 'properties', ini: 'properties', conf: 'properties', cfg: 'properties',
}
function langOf(file) {
  const low = file.toLowerCase()
  if (low === 'dockerfile' || low.startsWith('dockerfile.')) return 'dockerfile'
  if (low.startsWith('.env') || low === '.npmrc' || low === '.editorconfig') return 'properties'
  if (['.zshrc', '.bashrc', '.zprofile', '.bash_profile', '.profile'].includes(low)) return 'sh'
  const ext = low.includes('.') ? low.split('.').pop() : ''
  return ALIASES[ext] || (LANGS[ext] ? ext : '')
}
async function applyLanguage() {
  const key = langOf(name.value)
  if (!key || !view) return
  try { view.dispatch({ effects: language.reconfigure(await LANGS[key]()) }) } catch { /* sin colores: igual se edita */ }
}

/* Los colores salen de los tokens --syn-* (style.css), que cambian con el tema claro u oscuro. */
const highlight = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.operatorKeyword, t.definitionKeyword, t.moduleKeyword, t.modifier, t.self], color: 'var(--syn-keyword)' },
  { tag: [t.string, t.special(t.string), t.regexp, t.character, t.escape], color: 'var(--syn-string)' },
  { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], color: 'var(--syn-comment)', fontStyle: 'italic' },
  { tag: [t.number, t.bool, t.null, t.atom, t.unit], color: 'var(--syn-number)' },
  { tag: [t.typeName, t.className, t.namespace, t.standard(t.typeName)], color: 'var(--syn-type)' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.macroName], color: 'var(--syn-function)' },
  { tag: [t.propertyName, t.attributeName, t.labelName], color: 'var(--syn-property)' },
  { tag: [t.tagName, t.angleBracket], color: 'var(--syn-tag)' },
  { tag: t.heading, color: 'var(--syn-keyword)', fontWeight: '600' },
  { tag: [t.link, t.url], color: 'var(--syn-string)', textDecoration: 'underline' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strong, fontWeight: '600' },
  { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: [t.meta, t.processingInstruction, t.documentMeta], color: 'var(--syn-comment)' },
  { tag: t.invalid, color: 'var(--destructive)' },
])
const look = EditorView.theme({
  '&': { height: '100%', backgroundColor: 'var(--background)', color: 'var(--foreground)', fontSize: 'var(--text-sm)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: '1.55' },
  '.cm-content': { caretColor: 'var(--foreground)', padding: 'var(--space-2) 0' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--foreground)' },
  '.cm-gutters': { backgroundColor: 'var(--background)', color: 'var(--fg-3)', border: 'none' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'color-mix(in oklab, var(--foreground) 5%, transparent)' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection':
    { backgroundColor: 'color-mix(in oklab, var(--primary) 28%, transparent)' },
  '.cm-selectionMatch, .cm-searchMatch': { backgroundColor: 'color-mix(in oklab, var(--primary) 18%, transparent)' },
  '.cm-searchMatch-selected': { backgroundColor: 'color-mix(in oklab, var(--primary) 40%, transparent)' },
  '.cm-matchingBracket': { backgroundColor: 'color-mix(in oklab, var(--foreground) 12%, transparent)', outline: 'none' },
  '.cm-foldPlaceholder': { backgroundColor: 'var(--muted)', color: 'var(--fg-3)', border: 'none' },
  '.cm-panels': { backgroundColor: 'var(--sidebar)', color: 'var(--foreground)' },
  '.cm-panels.cm-panels-top': { borderBottom: '1px solid var(--border)' },
  '.cm-panels.cm-panels-bottom': { borderTop: '1px solid var(--border)' },
  '.cm-textfield': { backgroundColor: 'var(--background)', color: 'var(--foreground)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)' },
  '.cm-button': { backgroundImage: 'none', backgroundColor: 'var(--muted)', color: 'var(--foreground)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)' },
  '.cm-tooltip': { backgroundColor: 'var(--popover)', color: 'var(--popover-foreground)', border: '1px solid var(--border)' },
  '.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'var(--accent)', color: 'var(--accent-foreground)' },
})

function makeView(text) {
  view = new EditorView({
    parent: host.value,
    state: EditorState.create({
      doc: text,
      extensions: [
        basicSetup,
        keymap.of([indentWithTab, { key: 'Mod-s', preventDefault: true, run: () => { save(); return true } }]),
        language.of([]),
        syntaxHighlighting(highlight),
        look,
        EditorView.updateListener.of((u) => { if (u.docChanged) current.value = u.state.doc.toString() }),
      ],
    }),
  })
  applyLanguage()
}

// Reemplaza el contenido sin perder el cursor (si sigue cabiendo) ni dejar el cambio en el deshacer como algo tuyo.
function setText(text) {
  if (!view) return makeView(text)
  const pos = Math.min(view.state.selection.main.head, text.length)
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text }, selection: { anchor: pos },
    annotations: Transaction.addToHistory.of(false) })
}

async function load(force = false) {
  try {
    const r = await fetch(`/api/fs?path=${encodeURIComponent(props.path)}`)
    const d = await r.json()
    if (!r.ok) throw new Error(d.error || r.status)
    if (!force && loaded.value && d.version === version.value) return
    if (!force && dirty.value) return // guardar va a chocar y preguntar
    saved.value = d.content || ''
    current.value = saved.value
    version.value = d.version
    modified.value = d.modified
    setText(saved.value)
    loaded.value = true
    error.value = ''
  } catch (e) {
    error.value = `No se pudo abrir: ${e.message}`
  }
}

async function save(opts = {}) {
  if (!loaded.value || (!dirty.value && !opts.force)) return
  if (saving.value) return
  saving.value = true
  const content = current.value
  try {
    const r = await fetch('/api/fs', {
      method: 'PUT', keepalive: !!opts.keepalive,
      headers: { 'Content-Type': 'application/json', 'X-Repos': '1' },
      body: JSON.stringify({ path: props.path, content, version: opts.overwrite ? '' : version.value }),
    })
    const d = await r.json()
    if (r.status === 409 && d.conflict) { conflict.value = d.current || {}; return }
    if (!r.ok) throw new Error(d.error || r.status)
    saved.value = content
    version.value = d.version
    modified.value = d.modified
    conflict.value = null
    error.value = ''
  } catch (e) {
    error.value = `No se pudo guardar: ${e.message}`
  } finally {
    saving.value = false
  }
}
const keepMine = () => save({ force: true, overwrite: true })
async function takeTheirs() { conflict.value = null; await load(true) }

// Al volver a la pestaña o a la ventana trae lo que cambió afuera; al dejarla, guarda lo tuyo.
watch(() => props.active, (a) => {
  if (a) { load(); setTimeout(() => view?.focus(), 0) } else flush()
})
const onFocus = () => { if (props.active && document.visibilityState === 'visible') load() }
const flush = (keepalive = false) => { if (dirty.value && !conflict.value) save({ keepalive }) }
const onBlur = () => flush()
const onUnload = () => flush(true)
let poll = 0
onMounted(() => {
  load().then(() => { if (props.active) view?.focus() })
  window.addEventListener('focus', onFocus)
  window.addEventListener('blur', onBlur)
  window.addEventListener('beforeunload', onUnload)
  poll = setInterval(onFocus, 10000)
})
onBeforeUnmount(() => {
  clearInterval(poll)
  window.removeEventListener('focus', onFocus)
  window.removeEventListener('blur', onBlur)
  window.removeEventListener('beforeunload', onUnload)
  flush(true)
  view?.destroy()
})
</script>
