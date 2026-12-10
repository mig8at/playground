// La pantalla de IMEI del ASESOR, recorrida con navegador: `/merchant/<hash>/<ur>/imei` del wizard local, con la
// sesión del asesor de prueba que deja `make harness-login`. Escribe el IMEI (con su confirmación) y el teléfono,
// envía y sigue hasta donde lleve la pantalla; saca una captura por paso y, al final, mira la solicitud en la base.
//
//   node dev/imei-screen.ts --hash 1bfb8cd0 --ureq 468520 --imei 352096324231101 [--phone 8091440900] [--inspect]
//
// --inspect sólo abre la pantalla, saca la captura y lista los campos: no envía nada.
// La solicitud tiene que estar firmada y sin equipo (`STOP_BEFORE_DEVICE=1 make harness-suite …`). Sólo LOCAL.
import { chromium } from 'playwright';
import { readdirSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
const hash = arg('hash'), ureq = arg('ureq'), imei = arg('imei'), phone = arg('phone');
const inspect = process.argv.includes('--inspect');
const out = arg('out') || join(process.cwd(), '.runs', `imei-screen-${ureq}`);
if (!hash || !ureq || (!inspect && !imei)) {
    console.error('uso: node dev/imei-screen.ts --hash <comercio> --ureq <solicitud> --imei <15 dígitos> [--phone …] [--inspect]');
    process.exit(2);
}
if ((process.env.E2E_TARGET || 'local') !== 'local') { console.error('imei-screen: sólo local'); process.exit(2); }

// La sesión del asesor de prueba más nueva para el front local.
const dir = join(process.cwd(), '..', 'connectors', '.auth', 'sessions');
const sess = readdirSync(dir).filter((f) => f.startsWith('advisor-dev-localhost_5174')).map((f) => join(dir, f))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
if (!sess) { console.error('imei-screen: no hay sesión de asesor; corré `make harness-login TARGET=local MERCHANT=<hash>`'); process.exit(1); }

mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ storageState: sess, baseURL: 'http://localhost:5174', viewport: { width: 420, height: 900 } });
const page = await ctx.newPage();
let n = 0;
const shot = async (name: string) => { const f = join(out, `${String(++n).padStart(2, '0')}-${name}.png`); await page.screenshot({ path: f, fullPage: true }); console.log(`  captura: ${f}`); };

await page.goto(`/merchant/${hash}/${ureq}/imei`, { waitUntil: 'networkidle' });
console.log(`pantalla: ${new URL(page.url()).pathname}`);
if (page.url().includes('/login') || page.url().includes('amazoncognito')) {
    console.error('imei-screen: la sesión del asesor no sirve (fue al login); `make harness-login TARGET=local MERCHANT=…`');
    await browser.close(); process.exit(1);
}
await shot('imei');
const fields = await page.locator('input, select, button').evaluateAll((els) => els.map((e: any) => ({
    tag: e.tagName.toLowerCase(), name: e.name || '', type: e.type || '', id: e.id || '',
    label: (e.labels?.[0]?.innerText || e.getAttribute('aria-label') || e.placeholder || e.innerText || '').trim().slice(0, 60),
})));
console.log('campos:'); for (const f of fields) console.log(`  ${f.tag}${f.type ? `[${f.type}]` : ''} name=${f.name} id=${f.id} · ${f.label}`);
if (inspect) { await browser.close(); process.exit(0); }

// El overlay de react-scan del front local intercepta clicks (F-233): se saca antes de tocar nada.
await page.evaluate(() => document.querySelectorAll('#react-scan-root, [id^="react-scan"]').forEach((e) => e.remove())).catch(() => {});
await page.fill('#imei', imei!);
await page.fill('#confirm-imei', imei!);
if (phone) {
    // República Dominicana: +1 (el selector sólo aparece si el comercio es de RD).
    const code = page.locator('select').first();
    if (await code.count()) await code.selectOption({ label: '+1' }).catch(() => {});
    await page.fill('#phone-number', phone);
}
await shot('lleno');
const t0 = Date.now();
await page.getByRole('button', { name: 'Confirmar' }).click();
// El action registra el equipo y desembolsa: con éxito va a imei/scan/success; con error se queda con el mensaje.
await page.waitForURL((u) => !u.pathname.endsWith('/imei'), { timeout: 90_000 }).catch(() => {});
await page.waitForLoadState('networkidle').catch(() => {});
console.log(`después de Confirmar (${((Date.now() - t0) / 1000).toFixed(1)} s): ${new URL(page.url()).pathname}`);
const heading = await page.locator('h1, h2').first().innerText().catch(() => '');
if (heading) console.log(`  título: ${heading.replace(/\s+/g, ' ').trim()}`);
const alert = await page.locator('[role="alert"], .text-destructive, [data-error]').allInnerTexts().catch(() => []);
for (const a of alert.filter(Boolean)) console.log(`  aviso: ${a.replace(/\s+/g, ' ').trim()}`);
await shot('despues');
await browser.close();
