/* `make style-contrast` — mide el contraste de lo que SE PINTA, en las apps del registro (cockpit/apps.json).
 *
 * El chequeo 3 de `estilo-check` sólo puede mirar reglas que fijan color Y fondo en la MISMA regla.
 * Todo lo demás hereda el color de un ancestro y el fondo de otro, y eso no se resuelve leyendo CSS:
 * hay que renderizar. Esto abre cada herramienta con el Chromium de Playwright, le inyecta
 * `tools/contrast.js` y junta lo que reporta.
 *
 * ⚠ NO LEVANTA LOS SERVIDORES, y es deliberado: los puertos son de Miguel y arrancar un segundo Vite
 *   encima le tumba el suyo (ya pasó dos veces con el panel). Audita lo que esté corriendo y **dice
 *   cuál no lo estaba** — una herramienta apagada sale `SIN VERIFICAR`, nunca en verde.
 *
 * ⚠ Playwright vive en `harness/node_modules` (my-tools no tiene node_modules propio), así que
 *   se importa por ruta absoluta. Si algún día el harness deja de tenerlo, esto falla diciendo por
 *   qué, no en silencio.
 *
 * Exit, con la misma convención que el resto de los chequeos del repo:
 *   0  todo verde
 *   1  hay texto activo abajo del umbral
 *   2  alguna herramienta no se pudo consultar → SIN VERIFICAR (no cuenta como OK)
 */
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { loadApps, onlyFilter, printList, urlsOf } from './apps.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const require = createRequire(join(ROOT, 'harness', 'package.json'));

/* Las apps salen del registro único (cockpit/apps.json): toda app con interfaz de trabajo y una URL, use la base visual
 * (`ui.base` panels) o su propio Tailwind (pdf-studio): el contraste se mide en lo que se pinta, sea cual sea la hoja.
 * Se prueba primero la URL de su `make` (`dev_url`) y después la de Cockpit, y se audita la primera que conteste: la vara
 * mide lo que está abierto en el día a día y no sólo lo que se levantó desde una sesión. */
const REGISTRY_APPS = loadApps();
const MEASURED = (app) => ['panels', 'tailwind'].includes(app.ui?.base) && urlsOf(app).length > 0;
const UIS = REGISTRY_APPS.filter(MEASURED).map((app) => ({ tool: app.id, dir: app.dir, urls: urlsOf(app) }));
if (process.argv.includes('--list')) {
  printList('style-contrast', REGISTRY_APPS.filter(MEASURED).filter(onlyFilter()), [
    ['no tener interfaz de trabajo (ui.base own o none)', REGISTRY_APPS.filter((app) => !['panels', 'tailwind'].includes(app.ui?.base)).map((app) => `${app.id} (${app.ui?.base})`)],
    ['no tener URL (ni cockpit.url ni dev_url)', REGISTRY_APPS.filter((app) => ['panels', 'tailwind'].includes(app.ui?.base) && !urlsOf(app).length).map((app) => app.id)],
  ]);
  process.exit(0);
}

/* Algunas vistas no existen hasta que alguien toca algo. Lo mínimo para que el barrido vea el
 * contenido de verdad y no sólo el estado vacío. Si falla, no es un error del chequeo: se anota. */
const PREPARE = {
  tablero: async (page) => {
    /* ⚠ Sus tareas llegan después del HTML, por `fetch` a su server Go. Recién cargado el sidebar
     * tiene UNA vista («Traer de Jira») y cero filas: con 600ms de espera el barrido medía una app
     * vacía y decía ✓. Se espera la SEÑAL —que aparezcan las vistas de estado— en vez de dormir un
     * número, que es lo que hace que el chequeo mida lo mismo en una máquina lenta. */
    await page.locator('.sidebar .view-tog').nth(1).waitFor({ state: 'visible', timeout: 12000 })
      .catch(() => {});
    /* Y el contexto de Playwright arranca SIN localStorage, así que el acordeón no está como lo
     * dejaste vos: sólo «En curso» abierta. Se abren todas antes de buscar una fila. */
    for (const v of await page.locator('.sidebar .view-tog').all()) {
      if ((await v.getAttribute('aria-expanded')) !== 'true') await v.click().catch(() => {});
    }
    const row = page.locator('.sidebar .region-body button').filter({ hasText: /CORE-\d+|local · \d+/ }).first();
    if (!(await row.count())) return 'sin tareas en el sidebar';
    await row.click(); await row.click();          // doble = fija la pestaña
    await page.locator('.editor .region-body').first().waitFor({ timeout: 4000 });
    return null;
  },
};

/* ⚠ Se pregunta por HTTP, no con un socket a `127.0.0.1`. Tres razones, las tres medidas:
 *   1. **Vite escucha sólo en IPv6** (`[::1]:5192`), así que un TCP a `127.0.0.1` da «no hay nada»
 *      sobre un servidor que está perfecto. `localhost` resuelve las dos familias.
 *   2. Un puerto ocupado no es una app: con HTTP se sabe que del otro lado hay algo que responde.
 *   3. Un 500 TAMPOCO es «nada escuchando»: el servidor está, y no puede servir su página. El 2026-12-09 Cockpit
 *      había perdido el permiso de leer la carpeta y trece apps daban 500 en su `index.html`; dicho como «nada
 *      escuchando», mandaba a levantar lo que ya estaba levantado. Se devuelve el estado para decirlo como es. */
const statusOf = async (url) => {
  try {
    return (await fetch(url, { method: 'GET', signal: AbortSignal.timeout(1500) })).status;
  } catch { return 0 }
};

const AUDITOR = join(ROOT, 'tools', 'contrast.js');
if (!existsSync(AUDITOR)) { console.error('  ✗ falta tools/contrast.js'); process.exit(2) }
/* El archivo termina llamándose a sí mismo para poder pegarlo en la consola; acá sólo se define. Si la última línea
   deja de ser esa llamada, el recorte no encuentra nada y la auditoría correría dos veces: se corta acá. */
const rawAuditor = readFileSync(AUDITOR, 'utf8');
const selfCall = /\nwindow\.__contrast\(\);?\s*$/;
if (!selfCall.test(rawAuditor)) { console.error('  ✗ tools/contrast.js tiene que terminar con `window.__contrast()`'); process.exit(2) }
const source = rawAuditor.replace(selfCall, '\n');

let chromium;
try { ({ chromium } = require('playwright')); }
catch (e) {
  console.error('  ✗ no encontré Playwright en harness/node_modules.');
  console.error('     Es donde vive (my-tools no tiene node_modules propio):  cd harness && npm i');
  process.exit(2);
}

const onlyTool = (process.env.ONLY || process.env.SOLO) || null;
const wanted = onlyFilter(onlyTool || '');
const belowThreshold = [];
let unverified = 0;

console.log(`\n  contraste de lo que SE PINTA · AA: 4,5:1 (texto grande, 3:1)${process.env.THEME ? ` · tema ${process.env.THEME}` : ''}${process.env.PALETTE ? ` · paleta ${process.env.PALETTE}` : ''}`);
console.log('  ⚠ audita lo que está CORRIENDO; no levanta servidores\n');

const headless = await chromium.launch();
try {
  for (const { tool, dir, urls } of UIS) {
    if (!wanted({ id: tool, dir })) continue;
    let url = urls[0];
    let status = await statusOf(url);
    for (const alt of urls.slice(1)) {
      if (status && status < 500) break;
      const other = await statusOf(alt);
      if (other && (other < 500 || !status)) { url = alt; status = other; }
    }
    const port = Number(new URL(url).port);
    if (!status || status >= 500) {
      const why = status ? `contesta ${status} en :${port} (su servidor está, y no puede servir la página: mirá su log)` : `nada escuchando en :${port}`;
      console.log(`      ▲ ${tool.padEnd(9)} SIN VERIFICAR — ${why}`);
      unverified++;
      continue;
    }
    const ctx = await headless.newContext({ viewport: { width: 1512, height: 900 } });
    // `THEME=light|dark` fija el tema de la base (`ui.theme`) antes de cargar: la regla es que una
    // herramienta con botón de tema pase en los DOS. Las que fijan `.dark` en su HTML no cambian.
    if (process.env.THEME) await ctx.addInitScript((t) => { try { localStorage.setItem('ui.theme', t); } catch { /* sin almacenamiento */ } }, process.env.THEME);
    // `PALETTE=nord|catppuccin|…` fija la paleta de color (`ui.palette`, los bloques `data-palette` de theme.css).
    if (process.env.PALETTE) await ctx.addInitScript((p) => { try { localStorage.setItem('ui.palette', p); } catch { /* sin almacenamiento */ } }, process.env.PALETTE);
    const page = await ctx.newPage();
    let note = null;
    try {
      /* ⚠ `networkidle` NO sirve acá: el panel del harness pollea el estado de los servicios, así
       * que la red nunca queda quieta y el goto se cae por timeout sobre una página que ya estaba
       * dibujada. Se espera a que el ÁRBOL tenga contenido, que es la señal que importa. */
      /* `ROUTE` mide otra página de la misma app (`ROUTE=/catalog`, `ROUTE='#/report'`): sin él se mide sólo la de entrada. */
      await page.goto(url + (process.env.ROUTE || ''), { waitUntil: 'domcontentloaded', timeout: 15000 });
      await page.locator('.workbench, .wrap, #app > *').first().waitFor({ state: 'visible', timeout: 10000 });
      await page.waitForTimeout(600);   // el último render de Vue/el script del panel
      if (PREPARE[tool]) { try { note = await PREPARE[tool](page) } catch (e) { note = 'no se pudo preparar la vista: ' + e.message.split('\n')[0] } }
      await page.addScriptTag({ content: source });
      const r = await page.evaluate(() => window.__contrast());
      const act = r.activos;
      const queue = `${r.nodos} nodo(s) abajo del umbral · ${r.inactivos} inactivo(s), que WCAG exime`;
      if (act === 0) console.log(`      ✓ ${tool.padEnd(9)} sin texto activo abajo de AA` + (r.inactivos ? `  (${r.inactivos} inactivo(s))` : ''));
      else {
        console.log(`      ✗ ${tool.padEnd(9)} ${act} activo(s) · ${queue}`);
        for (const m of r.detalle) console.log(`          ${String(m.k).padEnd(5)} ${(m.cls || '·').padEnd(26)} ${m.fg} sobre ${m.bg}   «${m.txt}»`);
        belowThreshold.push(tool);
      }
      if (note) console.log(`          ▲ ${note} — lo que esa vista tapa no se midió`);
    } catch (e) {
      console.log(`      ▲ ${tool.padEnd(9)} SIN VERIFICAR — ${e.message.split('\n')[0]}`);
      unverified++;
    } finally { await ctx.close() }
  }
} finally { await headless.close() }

console.log();
if (belowThreshold.length) {
  console.log(`  ✗ ${belowThreshold.join(', ')}: hay texto ACTIVO abajo de AA.`);
  console.log('     La rampa que pasa está en `workbench.css`: `--fg-2` (74%) y `--fg-3` (70%).');
  console.log('     ⚠ Y no le apiles `opacity`: la regla sola queda correcta y el chequeo estático no lo ve.');
  process.exit(1);
}
if (unverified) {
  console.log(`  ▲ ${unverified} herramienta(s) SIN VERIFICAR. Levantalas y volvé a correr —`);
  console.log('     callarlo sería inventar un verde.   make tablero · panel');
  process.exit(2);
}
console.log(`  ✓ ${onlyTool ? onlyTool : `las ${UIS.length}`}, sin texto activo abajo de AA.`);
