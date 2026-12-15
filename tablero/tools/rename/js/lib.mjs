// lib: parsea JS y SFC de Vue y enumera los identificadores con su ROL, para renombrar sin romper
// claves de objeto ni propiedades (que son el contrato JSON y siguen en español hasta la fase 4b).
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../../package.json', import.meta.url));
const babel = require('@babel/parser');
const sfc = require('@vue/compiler-sfc');

const PARSE = { sourceType: 'module', plugins: [], errorRecovery: false };
// TypeScript (el harness): el mismo parser con su plugin. Los tipos traen identificadores nuevos —el
// campo de una interface, el miembro de un enum—, que `role` trata como propiedades: son contrato.
const PARSE_TS = { ...PARSE, plugins: ['typescript'] };

// HTML: los <script> inline del archivo, con su desplazamiento. Se salta el tramo que sincroniza `make
// estilo-sync` (entre `// <workbench-shared>` y su cierre): es una copia de tools/ui/workbench.js y tiene
// que quedar idéntica a su fuente. Lo que viene después en el mismo <script> es del panel y se lee.
export function htmlScripts(src) {
  const out = [];
  const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;
  let m;
  while ((m = re.exec(src))) {
    const content = m[1];
    const offset = m.index + m[0].indexOf('>') + 1;
    // la copia compartida va entre marcas; lo que viene después es código del panel y se lee
    const end = content.indexOf('// </workbench-shared>');
    if (content.includes('// <workbench-shared>') && end >= 0) {
      const tail = end + '// </workbench-shared>'.length;
      out.push({ content: ' '.repeat(tail) + content.slice(tail), offset });
      continue;
    }
    out.push({ content, offset });
  }
  return out;
}

// visita genérica: llama cb(node, parent, key) sobre todo el árbol
function walk(node, cb, parent = null, key = null) {
  if (!node || typeof node.type !== 'string') return;
  cb(node, parent, key);
  for (const k of Object.keys(node)) {
    if (k === 'loc' || k === 'start' || k === 'end' || k === 'extra' || k === 'leadingComments' || k === 'trailingComments' || k === 'innerComments') continue;
    const v = node[k];
    if (Array.isArray(v)) v.forEach((c) => c && typeof c.type === 'string' && walk(c, cb, node, k));
    else if (v && typeof v.type === 'string') walk(v, cb, node, k);
  }
}

// rol de un Identifier: 'prop' (no se toca), 'shorthand' (clave+valor), 'binding'/'ref' (se toca)
function role(node, parent, key) {
  if (!parent) return 'ref';
  if ((parent.type === 'MemberExpression' || parent.type === 'OptionalMemberExpression') && key === 'property' && !parent.computed) return 'prop';
  if ((parent.type === 'ObjectProperty' || parent.type === 'ObjectMethod' || parent.type === 'ClassMethod' || parent.type === 'ClassProperty') && key === 'key' && !parent.computed) {
    return parent.shorthand ? 'shorthand' : 'prop';
  }
  if (parent.type === 'ObjectProperty' && key === 'value' && parent.shorthand) return 'skip'; // lo cubre la clave
  if (parent.type === 'LabeledStatement' || parent.type === 'BreakStatement' || parent.type === 'ContinueStatement') return 'prop';
  if ((parent.type === 'TSPropertySignature' || parent.type === 'TSMethodSignature') && key === 'key' && !parent.computed) return 'prop';
  if (parent.type === 'TSEnumMember' && key === 'id') return 'prop';
  if (parent.type === 'TSQualifiedName' && key === 'right') return 'prop';
  if (parent.type === 'ClassPrivateProperty' || parent.type === 'ClassAccessorProperty') return key === 'key' ? 'prop' : 'ref';
  if (parent.type === 'ImportSpecifier' && key === 'imported' && parent.imported !== parent.local) return 'prop';
  if (parent.type === 'ExportSpecifier' && key === 'exported' && parent.exported !== parent.local) return 'prop';
  return 'ref';
}

// ids(code, offset) → [{name, start, end, role}] del código JS
export function jsIds(code, offset = 0, asExpression = false, ts = false) {
  let ast;
  const opts = ts ? PARSE_TS : PARSE;
  if (asExpression) ast = babel.parseExpression(code, opts);
  else ast = babel.parse(code, opts);
  const out = [];
  walk(asExpression ? ast : ast.program, (n, p, k) => {
    if (n.type === 'Identifier') {
      const r = role(n, p, k);
      if (r === 'skip') return;
      // un ImportSpecifier sin alias tiene imported === local: se toca una sola vez
      if (p && p.type === 'ImportSpecifier' && k === 'imported' && p.imported.start === p.local.start) return;
      if (p && p.type === 'ExportSpecifier' && k === 'exported' && p.exported.start === p.local.start) return;
      const decl = p && ((p.type === 'VariableDeclarator' && k === 'id') || (/Function/.test(p.type) && (k === 'id' || k === 'params')) || p.type === 'ImportSpecifier' || p.type === 'ImportDefaultSpecifier' || (p.type === 'CatchClause' && k === 'param'));
      // el fin es el del NOMBRE: en TypeScript Babel extiende el nodo hasta el final de su anotación de tipo
      out.push({ name: n.name, start: n.start + offset, end: n.start + offset + n.name.length, role: r, decl: !!decl });
    }
  });
  return out;
}

// piezas de un SFC: bloques <script> y expresiones del <template>, cada una con su offset absoluto
// `<script setup lang="ts">` se lee con el plugin de TypeScript (antes se parseaba como JS y se caía: los .vue de
// pdf-studio quedaban fuera de la naming). Con el script en TS, el template también admite TS (`x as T`, `y!`).
export const sfcTS = (descriptor) => [descriptor.script, descriptor.scriptSetup].some((b) => b && /^tsx?$/.test(b.lang || ''));

export function sfcIds(src, file) {
  const { descriptor, errors } = sfc.parse(src, { filename: file });
  if (errors.length) throw new Error(file + ': ' + errors[0]);
  const ts = sfcTS(descriptor);
  let out = [];
  for (const b of [descriptor.script, descriptor.scriptSetup]) {
    if (b) out = out.concat(jsIds(b.content, b.loc.start.offset, false, ts));
  }
  if (descriptor.template) {
    const tpl = descriptor.template.ast;
    const visit = (node) => {
      if (node.type === 5 /* INTERPOLATION */) out = out.concat(expr(node.content));
      if (node.props) for (const p of node.props) {
        if (p.type === 7 /* DIRECTIVE */) {
          if (p.name === 'for' && p.exp) out = out.concat(forIds(p.exp));
          else if (p.name === 'slot' && p.exp) out = out.concat(paramIds(p.exp));
          else if (p.exp) out = out.concat(p.name === 'on' ? handler(p.exp) : expr(p.exp));
          if (p.arg && !p.arg.isStatic) out = out.concat(expr(p.arg));
        }
      }
      if (node.children) node.children.forEach(visit);
      if (node.branches) node.branches.forEach(visit);
    };
    const expr = (e) => { const c = e.loc.source; return c.trim() ? jsIds(c, e.loc.start.offset, true, ts) : []; };
    const handler = (e) => { const c = e.loc.source; try { return jsIds(c, e.loc.start.offset, true, ts); } catch { return jsIds(c, e.loc.start.offset, false, ts); } };
    const paramIds = (e) => { const c = e.loc.source; const w = '(' + c + ')=>0'; return jsIds(w, e.loc.start.offset - 1, true, ts).filter((x) => x.start >= e.loc.start.offset && x.end <= e.loc.end.offset); };
    const forIds = (e) => {
      const c = e.loc.source; const m = /^\s*([\s\S]*?)\s+(?:in|of)\s+([\s\S]*)$/.exec(c);
      if (!m) throw new Error('v-for raro: ' + c);
      const aliasOff = e.loc.start.offset + c.indexOf(m[1]);
      const srcOff = e.loc.start.offset + c.lastIndexOf(m[2]);
      const alias = m[1].trim().startsWith('(') ? m[1] : '(' + m[1] + ')';
      const shift = m[1].trim().startsWith('(') ? 0 : 1;
      const a = jsIds(alias + '=>0', aliasOff - shift, true, ts).filter((x) => x.start >= aliasOff && x.end <= aliasOff + m[1].length);
      a.forEach((x) => (x.decl = true));
      return a.concat(jsIds(m[2], srcOff, true, ts));
    };
    tpl.children.forEach(visit);
  }
  return out;
}

export function fileIds(src, file) {
  if (file.endsWith('.html')) return htmlScripts(src).flatMap((b) => jsIds(b.content, b.offset));
  return file.endsWith('.vue') ? sfcIds(src, file) : jsIds(src, 0, false, /\.[mc]?ts$/.test(file));
}
