// Los colores del código en Code: los mismos en el editor (FileEditor.vue, con CodeMirror) y en el diff del árbol de la
// derecha (DiffView.vue, texto fijo). Un solo lugar dice qué lenguaje tiene cada archivo y qué clase lleva cada pieza;
// los colores son `.syn-*` en style.css, que salen de los tokens `--syn-*` del tema claro u oscuro.
import { StreamLanguage } from '@codemirror/language'
import { highlightCode, tagHighlighter, tags as t } from '@lezer/highlight'

// Cada lenguaje se baja la primera vez que hace falta.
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

// langOf: el lenguaje de un archivo por su nombre ('' si no se conoce: se muestra sin colores).
export function langOf(path) {
  const low = path.split('/').pop().toLowerCase()
  if (low === 'dockerfile' || low.startsWith('dockerfile.')) return 'dockerfile'
  if (low.startsWith('.env') || low === '.npmrc' || low === '.editorconfig') return 'properties'
  if (['.zshrc', '.bashrc', '.zprofile', '.bash_profile', '.profile'].includes(low)) return 'sh'
  const ext = low.includes('.') ? low.split('.').pop() : ''
  return ALIASES[ext] || (LANGS[ext] ? ext : '')
}

// languageFor: el soporte de CodeMirror (para el editor) o null.
const cache = new Map()
export async function languageFor(path) {
  const key = langOf(path)
  if (!key) return null
  if (!cache.has(key)) cache.set(key, LANGS[key]().catch(() => null))
  return cache.get(key)
}

// Qué clase lleva cada pieza del código. El editor la usa con `syntaxHighlighting(synHighlighter)`.
export const synHighlighter = tagHighlighter([
  { tag: [t.keyword, t.controlKeyword, t.operatorKeyword, t.definitionKeyword, t.moduleKeyword, t.modifier, t.self], class: 'syn-keyword' },
  { tag: [t.string, t.special(t.string), t.regexp, t.character, t.escape], class: 'syn-string' },
  { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], class: 'syn-comment' },
  { tag: [t.number, t.bool, t.null, t.atom, t.unit], class: 'syn-number' },
  { tag: [t.typeName, t.className, t.namespace, t.standard(t.typeName)], class: 'syn-type' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.macroName], class: 'syn-function' },
  { tag: [t.propertyName, t.attributeName, t.labelName], class: 'syn-property' },
  { tag: [t.tagName, t.angleBracket], class: 'syn-tag' },
  { tag: t.heading, class: 'syn-heading' },
  { tag: [t.link, t.url], class: 'syn-link' },
  { tag: t.emphasis, class: 'syn-em' },
  { tag: t.strong, class: 'syn-strong' },
  { tag: t.strikethrough, class: 'syn-strike' },
  { tag: [t.meta, t.processingInstruction, t.documentMeta], class: 'syn-meta' },
  { tag: t.invalid, class: 'syn-invalid' },
])

// Más que esto se muestra sin colores: analizar un archivo enorme frena la pantalla.
const HIGHLIGHT_MAX = 400_000

// highlightLines: el texto pintado, línea por línea; cada línea es una lista de [texto, clase]. null si no hay lenguaje
// o el texto es muy largo.
export async function highlightLines(path, text) {
  if (!text || text.length > HIGHLIGHT_MAX) return null
  const support = await languageFor(path)
  if (!support) return null
  const lines = [[]]
  try {
    const tree = support.language.parser.parse(text)
    highlightCode(text, tree, synHighlighter,
      (piece, cls) => lines[lines.length - 1].push([piece, cls]),
      () => lines.push([]))
  } catch {
    return null
  }
  return lines
}
