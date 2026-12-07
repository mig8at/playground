// El cambio de equipo por garantía (CORE-654) desde la UI del BACKOFFICE local, con Chromium sin ventana: entra con el
// login local (cualquier correo y contraseña, sin Cognito), abre la pestaña «Cambio de equipo» del comercio, busca el
// crédito por celular (o IMEI o solicitud), escribe el IMEI nuevo, pide el cambio, lee el código del buzón de Candado
// (el OTP no sale de la Mac) y lo confirma. Saca una captura por paso y deja el estado final del cambio.
//
//   node dev/backoffice-swap.ts --merchant 270 --search 8096000100 --imei 350009770468525 [--inspect]
//
// --inspect busca el crédito, escribe el IMEI y para antes de pedir el cambio: no escribe nada.
// Sólo LOCAL, contra la simulación de Candado (`bin/candado backend on`) o, una vez, la plataforma real (`--real`).
// El backoffice es el de :5175 (BACKOFFICE_URL) y el backend, el que diga su VITE_API_URL (lb-serve :8020).
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
const merchant = arg('merchant'), search = arg('search'), imei = arg('imei');
const inspect = process.argv.includes('--inspect');
const base = process.env.BACKOFFICE_URL || 'http://localhost:5175';
const candado = process.env.CANDADO_URL || 'http://127.0.0.1:5273';
if (!merchant || !search || !imei) {
    console.error('uso: node dev/backoffice-swap.ts --merchant <id> --search <celular|imei|solicitud> --imei <15 dígitos> [--inspect]');
    process.exit(2);
}
if ((process.env.E2E_TARGET || 'local') !== 'local') { console.error('backoffice-swap: sólo local'); process.exit(2); }
const out = arg('out') || join(process.cwd(), '.runs', `backoffice-swap-${Date.now()}`);
mkdirSync(out, { recursive: true });

// El último código que el backend le pidió mandar a la mensajería: lo guarda el buzón de Candado (:5275).
const lastCode = async (): Promise<{ seq: number; code: string | null }> => {
    const s = await (await fetch(`${candado}/api/state`)).json() as { messages?: { seq: number; text?: string }[] };
    const m = (s.messages || []).at(-1);
    return { seq: m?.seq ?? 0, code: m?.text?.match(/código (\d{4,8})/)?.[1] ?? null };
};

const browser = await chromium.launch({ headless: true });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 1000 } })).newPage();
let n = 0;
const shot = async (name: string) => {
    const f = join(out, `${String(++n).padStart(2, '0')}-${name}.png`);
    await page.screenshot({ path: f, fullPage: true });
    console.log(`  captura: ${f}`);
};
const fail = async (why: string) => { await shot('falla'); console.error(`backoffice-swap: ${why}`); await browser.close(); process.exit(1); };

await page.goto(`${base}/merchants/${merchant}?tab=devices`, { waitUntil: 'networkidle' });
if (await page.locator('input[type="password"]').count()) {
    // El login local (BACKOFFICE_LOCAL_LOGIN=1): acepta cualquier correo y contraseña.
    await page.locator('input[type="email"], input[name="email"]').first().fill('staff-local@creditop.com');
    await page.locator('input[type="password"]').first().fill('local');
    await page.locator('button[type="submit"]').first().click();
    await page.waitForLoadState('networkidle');
    await page.goto(`${base}/merchants/${merchant}?tab=devices`, { waitUntil: 'networkidle' });
}
if (await page.locator('input[type="password"]').count()) await fail('no entró: ¿el backoffice local tiene BACKOFFICE_LOCAL_LOGIN=1?');

await page.getByPlaceholder(/también sirve el IMEI/).fill(search);
await page.getByRole('button', { name: 'Buscar' }).click();
const head = page.getByText(/^Solicitud \d+ · celular/);
// Con más de una coincidencia (un número de solicitud que también es el final de un IMEI, un celular con dos
// créditos) la pantalla lista los créditos y hay que elegir: va la fila con esa solicitud o ese IMEI exactos.
const rows = page.getByText(/ · solicitud \d+$/);
await head.or(rows.first()).waitFor({ timeout: 30_000 }).catch(() => {});
if (!(await head.count()) && await rows.count()) {
    const texts = await rows.allInnerTexts();
    // Primero la solicitud exacta; si no, el IMEI completo (un número corto puede ser el final de otro IMEI). Se hace
    // clic en el texto de la fila: la fila entera es el botón.
    const byRequest = page.getByText(new RegExp(` · solicitud ${search}$`)).first();
    const byImei = page.getByText(new RegExp(`^${search}$`)).first();
    const row = (await byRequest.count()) ? byRequest : byImei;
    console.log(`la búsqueda trajo ${texts.length} créditos: elijo el de «${search}»`);
    if (await row.count()) await row.click(); else await fail(`la búsqueda trajo ${texts.length} créditos y ninguno es exactamente «${search}»`);
    await head.waitFor({ timeout: 30_000 }).catch(() => {});
}
if (!(await head.count())) await fail(`no encontró un crédito con equipo para «${search}»`);
console.log(`crédito: ${await head.innerText()}`);
await shot('credito');

// La revisión en vivo del IMEI nuevo: se lee la respuesta de `imei-check`, no el texto de la pantalla (la columna
// «El flujo» tiene frases parecidas y un aviso suelto del comercio puede aparecer en cualquier momento).
const checked = page.waitForResponse((r) => r.url().includes('imei-check'), { timeout: 30_000 }).catch(() => null);
await page.getByLabel('IMEI del equipo nuevo').fill(imei);
const cr = await checked;
const cj = cr ? await cr.json().catch(() => null) as any : null;
const c = cj?.data?.check ?? cj?.check;
console.log(`revisión del IMEI nuevo: ${c ? `${c.ok ? 'sirve' : 'NO sirve'} · ${c.reason}` : '(sin respuesta)'}`);
await shot('imei-nuevo');
if (inspect) { await browser.close(); process.exit(0); }

const before = await lastCode();
await page.getByRole('button', { name: 'Cambiar equipo' }).click();
await page.getByPlaceholder('Código').waitFor({ timeout: 60_000 }).catch(() => {});
if (!(await page.getByPlaceholder('Código').count())) await fail('no pidió el código: el cambio no arrancó');
let code: string | null = null;
for (let i = 0; i < 20 && !code; i++) {
    const m = await lastCode();
    if (m.seq > before.seq) code = m.code;
    else await page.waitForTimeout(500);
}
if (!code) await fail('el código no llegó al buzón de Candado (¿`bin/candado backend on`?)');
console.log(`código del buzón: ${code}`);
await shot('codigo');

await page.getByPlaceholder('Código').fill(code!);
// El resultado es la respuesta de `confirm` (corre los pasos contra la plataforma: puede tardar).
const confirmed = page.waitForResponse((r) => /device-swaps\/\d+\/confirm/.test(r.url()), { timeout: 150_000 }).catch(() => null);
await page.getByRole('button', { name: 'Confirmar el cambio' }).click();
const fr = await confirmed;
const fj = fr ? await fr.json().catch(() => null) as any : null;
const sw = fj?.data?.swap ?? fj?.swap;
await page.waitForLoadState('networkidle').catch(() => {});
await shot('resultado');
if (!sw) await fail(`confirm no contestó (HTTP ${fr?.status() ?? '—'})`);
console.log(`resultado: ${sw.status} · ${fj?.message ?? ''}${sw.failureReason ? ` · ${sw.failureReason}` : ''}`);
for (const st of sw.steps ?? []) console.log(`  ${st.ok ? '✓' : '✗'} ${st.step}${st.code ? ` ${st.code}` : ''}${st.detail && st.detail !== 'ok' ? ` · ${st.detail}` : ''}`);
await browser.close();
process.exit(sw?.status === 'completed' ? 0 : 1);
