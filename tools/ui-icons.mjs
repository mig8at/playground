// El bloque de iconos de workbench.css sale de Lucide, no se dibuja. Lee tools/ui/icons.json (nombre de la
// base → icono de Lucide), toma cada SVG de lucide-static tal cual y escribe el bloque entre los marcadores
// `<icons>` y `</icons>`. Con --check no escribe: sale ≠0 si el bloque no es el que saldría, si queda un
// icono definido fuera del bloque, o si una herramienta pide un `data-icon` que no está en la lista.
//
//   make style-icons          genera el bloque
//   make style-check           lo comprueba (junto con lo demás)
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadApps, usesSharedBase } from './apps.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(root, 'harness/package.json'));
const cfg = JSON.parse(readFileSync(join(root, 'tools/ui/icons.json'), 'utf8'));
const lucideDir = dirname(require.resolve('lucide-static/package.json'));
const installed = JSON.parse(readFileSync(join(lucideDir, 'package.json'), 'utf8')).version;
const check = process.argv.includes('--check');
const fail = (msg) => { console.error(`  ✗ iconos: ${msg}`); process.exitCode = 1; };

if (installed !== cfg.version) fail(`icons.json fija ${cfg.library}@${cfg.version} y está instalado ${installed} (harness/node_modules)`);

// El SVG de la biblioteca, sin licencia, clase ni tamaño, con el trazo en negro: la máscara sólo lee el alfa.
function uri(name) {
  const svg = readFileSync(join(lucideDir, 'icons', `${name}.svg`), 'utf8')
    .replace(/<!--[\s\S]*?-->/g, '')
    // Sólo la etiqueta <svg> pierde clase y tamaño: un <rect> necesita su width y su height.
    .replace(/<svg\b[^>]*>/, (tag) => tag.replace(/\s(class|width|height)="[^"]*"/g, ''))
    .replace('stroke="currentColor"', 'stroke="black"')
    .replace(/\s+/g, ' ').replace(/> </g, '><').replace(/ \/>/g, '/>').replace(/ >/g, '>').trim();
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

// La vara: el INTERIOR de cada icono generado tiene que ser, byte a byte y normalizado el espacio, el del
// archivo de Lucide. Sin esto, una limpieza de más (le borró width y height a los <rect>) pasa verde.
const norm = (x) => x.replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ').replace(/> </g, '><').replace(/ ?\/>/g, '/>').trim();
const innerOf = (svg) => norm(svg).match(/<svg\b[^>]*>(.*)<\/svg>/)[1];
for (const [name, lucide] of Object.entries(cfg.icons)) {
  const generated = decodeURIComponent(uri(lucide).slice('url("data:image/svg+xml,'.length, -2));
  if (innerOf(generated) !== innerOf(readFileSync(join(lucideDir, 'icons', `${lucide}.svg`), 'utf8')))
    fail(`«${name}» no dibuja lo mismo que ${lucide}.svg de Lucide`);
}

const lines = [`/* <icons> — generado por tools/ui-icons.mjs desde ${cfg.library}@${cfg.version} según tools/ui/icons.json.`,
  `   No se edita a mano: un icono nuevo se ELIGE en Lucide y se suma a icons.json. */`];
for (const [name, lucide] of Object.entries(cfg.icons)) lines.push(`.ui-icon[data-icon="${name}"] { --ui-icon: ${uri(lucide)} } /* ${lucide} */`);
lines.push(`:root { --ui-icon-select: ${uri(cfg.select)} } /* ${cfg.select}: la flecha del .select */`);
lines.push('/* </icons> */');
const block = lines.join('\n');

const cssPath = join(root, 'tools/ui/workbench.css');
const css = readFileSync(cssPath, 'utf8');
const re = /\/\* <icons>[\s\S]*?\/\* <\/icons> \*\//;
if (!re.test(css)) { fail('workbench.css no tiene los marcadores <icons> … </icons>'); process.exit(1); }
if (check) {
  if (css.match(re)[0] !== block) fail('el bloque de workbench.css no es el que sale de icons.json (corré make style-icons)');
} else if (css.match(re)[0] !== block) {
  writeFileSync(cssPath, css.replace(re, block));
  console.log(`  iconos: ${Object.keys(cfg.icons).length} desde ${cfg.library}@${cfg.version} → tools/ui/workbench.css`);
}

// Nada define un icono fuera del bloque, y nadie pide uno que no existe. En la base y en las apps del registro
// (cockpit/apps.json) que la usan con `ui.icons: true`; una que no, lleva en `ui.icons` el motivo, y se dice.
const registry = loadApps().filter(usesSharedBase);
const checked = registry.filter((app) => app.ui.icons === true);
const skipped = registry.filter((app) => app.ui.icons !== true);
const tracked = execFileSync('git', ['ls-files', 'tools/ui', ...checked.map((app) => app.ui.shared)], { cwd: root, encoding: 'utf8' })
  .split('\n').filter((f) => /\.(css|vue|js|html)$/.test(f) && !f.endsWith('workbench.css'));
const known = new Set(Object.keys(cfg.icons));
const unknown = new Map();
for (const f of tracked) {
  const src = readFileSync(join(root, f), 'utf8');
  if (/--ui-icon:\s*url\(/.test(src)) fail(`${f} define un icono propio: se elige en Lucide y va a icons.json`);
  for (const m of src.matchAll(/(?<![:\w-])data-icon="([a-z0-9-]+)"|\bicon:\s*'([a-z0-9-]+)'/g)) {
    const n = m[1] || m[2];
    if (!known.has(n)) unknown.set(n, [...(unknown.get(n) || []), f]);
  }
}
for (const [n, files] of unknown) fail(`«${n}» no está en icons.json (${[...new Set(files)].join(', ')})`);
if (!process.exitCode) console.log(`  ✓ iconos: ${known.size} de ${cfg.library}@${cfg.version}, ninguno dibujado a mano ni pedido sin existir (la base y ${checked.length} apps)`);
if (skipped.length) console.log(`    · sin revisar: ${skipped.map((app) => app.id).join(', ')} (el motivo, en ui.icons de cockpit/apps.json)`);
