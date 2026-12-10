// LAS RECETAS DE BACKOFFICE por consola (`pkg/backoffice-recipes.ts`; las recetas, en `harness/backoffice/*.json`).
// Corre una receta en el backoffice LOCAL (:5175) con Chromium sin ventana y deja una captura por paso. El panel corre
// las mismas recetas en la PC de su vista «Backoffice», a la vista.
//
//   node dev/backoffice.ts                                   la lista, con sus parámetros
//   node dev/backoffice.ts device-check --search 8096000100 --imei 350009770468525
//   node dev/backoffice.ts device-swap --search 468525 --yes  ⚠ escribe: pide el cambio y lo confirma
//   … --inspect   corre hasta el primer «stop» (antes de escribir) · --json   el resultado como JSON
//
// Una receta que escribe (`writes: true`) sólo corre con --yes o con --inspect.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { loadRecipes, resolveParams, runRecipe } from '../pkg/backoffice-recipes.ts';

const argv = process.argv.slice(2);
const flag = (k: string) => argv.includes(`--${k}`);
const { recipes, errors } = loadRecipes();
for (const e of errors) console.error(`⚠ ${e}`);
const key = argv[0] && !argv[0].startsWith('--') ? argv[0] : '';

if (!key) {
    console.log('Recetas de backoffice (harness/backoffice/*.json):\n');
    for (const r of recipes) {
        console.log(`  ${r.key}${r.writes ? '  ⚠ escribe' : ''}  —  ${r.name}`);
        for (const p of r.params) console.log(`      --${p.key}  ${p.label}${p.default ? ` (por defecto ${p.default})` : ''}${p.generate ? ' (vacío: se genera)' : ''}`);
    }
    console.log('\nmake harness-backoffice RECIPE=<clave> P=\'--search … --imei …\' [INSPECT=1] [YES=1]');
    process.exit(0);
}
const recipe = recipes.find((r) => r.key === key);
if (!recipe) { console.error(`no hay una receta «${key}»: ${recipes.map((r) => r.key).join(', ')}`); process.exit(2); }
const target = process.env.E2E_TARGET || 'local';
if (!recipe.targets.includes(target)) { console.error(`«${key}» corre en ${recipe.targets.join(', ')}, no en ${target}`); process.exit(2); }
// Lab entra con la sesión de una persona y el código del cliente lo escribe alguien: se corre desde el panel.
if (target !== 'local') { console.error(`por consola, sólo local: en ${target} corrélo desde el panel (vista Backoffice, selector «lab»)`); process.exit(2); }
const inspect = flag('inspect');
if (recipe.writes && !inspect && !flag('yes')) {
    console.error(`«${recipe.name}» ESCRIBE (en el backoffice local y la plataforma de bloqueo a la que apunte). Con --inspect corre hasta antes de escribir; con --yes, entera.`);
    process.exit(2);
}
const given: Record<string, string> = {};
for (let i = 1; i < argv.length; i++) if (argv[i].startsWith('--') && argv[i + 1] && !argv[i + 1].startsWith('--')) given[argv[i].slice(2)] = argv[++i];
const { values, problems } = resolveParams(recipe, given);
if (problems.length) { for (const p of problems) console.error(`✗ ${p}`); process.exit(2); }

const out = given.out || join(process.cwd(), '.runs', `backoffice-${key}-${Date.now()}`);
mkdirSync(out, { recursive: true });
console.log(`${recipe.name}${inspect ? ' (inspección)' : ''} · ${Object.entries(values).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
const browser = await chromium.launch({ headless: true });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 1000 }, locale: 'es-CO' })).newPage();
let n = 0;
const res = await runRecipe(page, recipe, values, {
    log: (l) => console.log(l),
    shot: async (name) => {
        const f = join(out, `${String(++n).padStart(2, '0')}-${name}.png`);
        await page.screenshot({ path: f, fullPage: true }).catch(() => { });
        console.log(`  captura: ${f}`);
    },
}, { inspect });
await browser.close();
if (flag('json')) console.log(JSON.stringify({ recipe: key, params: values, ...res, vars: undefined }, null, 2));
if (res.failed) console.error(`backoffice: ${res.failed}`);
process.exit(res.ok ? 0 : 1);
