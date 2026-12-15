// SÓLO LECTURA · ¿en qué tiendas está instalada una app de Shopify de Creditop? Lo que se miraba entrando al Dev
// Dashboard → la app → «Ver todas las instalaciones». Sirve antes de un release o de desinstalar: dice qué tiendas toca.
//
//   make jarvis-recipe APP=shopify RECIPE=app-installs
//   make jarvis-recipe APP=shopify RECIPE=app-installs ARGS='--app 317076176897'
//
// Salió del flujo jarvis/flows/shopify/ver-en-que-tiendas-esta-instalada-la-app-creditop-ecommerce.json (2026-11-09).
// Parámetros: --app <id de la app en el Dev Dashboard> (por defecto 317076176897, CREDITOP-ECOMMERCE-PAYMENTS) ·
// --org <organización del Dev Dashboard> (por defecto 167881494) · --json
// Necesita: Jarvis conectado en Chrome y la sesión del Dev Dashboard abierta en Chrome.
// Sólo lectura: navega y mira, no guarda nada.
import '../args.ts';
import { openChrome } from '../recorder.ts';
import { DEV_ORG } from './partners.ts';

const argv = process.argv.slice(2);
const JSON_OUT = argv.includes('--json');
const say = (s: string) => { if (!JSON_OUT) console.log(`  ${s}`); };
const flag = (n: string, def: string) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : def; };
const appId = flag('app', '317076176897');
const org = flag('org', DEV_ORG);

// Shopify frena antes de la pantalla si la cuenta no cumple su seguridad: la organización pide verificación en dos
// pasos («Two-step authentication required») o el admin pide registrar una passkey (/challenges/user_verification).
// Eso lo activa la persona en su cuenta; la receta lo dice en vez de vencer por tiempo (medido el 2026-12-13).
async function signedIn(page: any, where: string) {
    await page.waitForTimeout(3000);
    const url = page.url();
    const text = await page.locator('body').innerText().catch(() => '');
    if (/challenges\/user_verification|enforce-passkey/.test(url)) throw new Error(`${where} pide verificar tu usuario (registrar una passkey): hacelo en tu Chrome y volvé a correrla`);
    if (/two-step authentication required|verificación en dos pasos/i.test(text)) throw new Error(`${where} pide verificación en dos pasos para la organización: activala en tu cuenta de Shopify y volvé a correrla`);
    if (/accounts\.shopify\.com|\/login/.test(url)) throw new Error(`${where} pide iniciar sesión: entrá en tu Chrome y volvé a correrla`);
}

const { page, close } = await openChrome();
try {
    const url = `https://dev.shopify.com/dashboard/${org}/apps/${appId}`;
    say(`Abro la app en el Dev Dashboard: ${url}`);
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90_000 });
    await signedIn(page, 'el Dev Dashboard');
    const link = page.getByRole('link', { name: 'Ver todas las instalaciones', exact: true });
    await link.waitFor({ timeout: 60_000 });
    say('Abro la lista de instalaciones');
    await link.click();
    await page.waitForLoadState('domcontentloaded');
    // La lista es una tabla (una fila por tienda); si la pantalla cambia y no hay tabla, el texto de la página.
    await page.locator('table tr, [role="row"]').first().waitFor({ timeout: 30_000 }).catch(() => {});
    const rows: string[] = await page.$$eval('table tr, [role="row"]', (trs: any[]) =>
        trs.map((tr) => [...tr.querySelectorAll('th, td, [role="cell"], [role="columnheader"]')].map((c: any) => c.innerText.trim().replace(/\s+/g, ' ')).filter(Boolean).join(' · ')).filter(Boolean));
    const lines = rows.length ? rows : (await page.locator('main').innerText().catch(() => '')).split('\n').map((s: string) => s.trim()).filter(Boolean).slice(0, 40);
    const result = { recipe: 'shopify/app-installs', app: appId, url: page.url(), rows: lines };
    if (JSON_OUT) console.log(JSON.stringify(result));
    else {
        say(`${rows.length ? `${Math.max(rows.length - 1, 0)} instalación(es)` : 'sin tabla: el texto de la página'} · ${page.url()}`);
        for (const l of lines) say(`  ${l}`);
    }
    if (!lines.length) throw new Error('la página de instalaciones no mostró nada: ¿cambió la pantalla?');
} finally {
    await close();
}
