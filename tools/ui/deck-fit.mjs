// ¿Entra cada lámina? Abre cada presentación (data-format="deck") en un Chromium sin ventana, a varios tamaños de
// editor, y dice qué láminas se desbordan (la lámina corta con overflow: hidden, así que lo que no entra NO se ve).
// Uso: node tools/ui/deck-fit.mjs <ruta a tablero/tasks/<slug>/artifacts/<archivo>.html> […]
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// El Chromium es el del harness, como el de make ui-shot.
const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, '../../harness/package.json'));
const { chromium } = require('playwright');

const SIZES = [[1440, 900], [1100, 760], [760, 800], [420, 780]];
const files = process.argv.slice(2);
if (!files.length) { console.error('uso: node tools/ui/deck-fit.mjs <archivo.html> […]'); process.exit(2); }

const browser = await chromium.launch();
let bad = 0;
for (const file of files) {
  const abs = path.resolve(file);
  const m = abs.match(/tablero\/tasks\/([^/]+)\/artifacts\/(.+)$/);
  if (!m) { console.log(`✗ ${file}: no está en tablero/tasks/<slug>/artifacts/`); bad++; continue; }
  const url = `http://localhost:8787/artifacts/${m[1]}/${m[2]}`;
  const problems = [];
  for (const [width, height] of SIZES) {
    for (const theme of ['dark']) {
      const page = await browser.newPage({ viewport: { width, height } });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
      await page.goto(`${url}?theme=${theme}`, { waitUntil: 'load' });
      await page.waitForTimeout(300);
      const result = await page.evaluate(() => {
        const format = document.documentElement.getAttribute('data-format');
        const slides = [...document.querySelectorAll('.deck > .slide')];
        const over = [];
        slides.forEach((s, i) => {
          const dy = s.scrollHeight - s.clientHeight;
          const dx = s.scrollWidth - s.clientWidth;
          if (dy > 1 || dx > 1) {
            const title = (s.querySelector('h1,h2,blockquote,.fact-value,p')?.textContent || '').trim().slice(0, 50);
            over.push(`lámina ${i + 1} «${title}» se pasa ${dy > 1 ? dy + ' px de alto' : ''}${dx > 1 ? ' ' + dx + ' px de ancho' : ''}`);
          }
        });
        return { format, count: slides.length, over };
      });
      if (result.format !== 'deck') problems.push(`no declara data-format="deck" (dice ${result.format})`);
      if (!result.count) problems.push('no tiene ninguna .deck > .slide');
      for (const o of result.over) problems.push(`${width}×${height}: ${o}`);
      for (const e of errors) problems.push(`${width}×${height}: error de consola: ${e}`);
      await page.close();
    }
  }
  const unique = [...new Set(problems)];
  if (unique.length) { bad++; console.log(`✗ ${m[1]}/${m[2]}`); unique.forEach((p) => console.log(`   ${p}`)); }
  else console.log(`✓ ${m[1]}/${m[2]}: todas las láminas entran en ${SIZES.map((s) => s.join('×')).join(', ')}`);
}
await browser.close();
process.exit(bad ? 1 : 0);
