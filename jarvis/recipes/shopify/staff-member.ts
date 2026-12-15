// SÓLO LECTURA · un usuario de la tienda de pruebas y su acceso: su nombre, su rol y sus permisos, como se ven en
// Admin → Configuración → Usuarios → el usuario. Para revisar qué puede hacer alguien antes de cambiarle algo.
//
//   make jarvis-recipe APP=shopify RECIPE=staff-member
//   make jarvis-recipe APP=shopify RECIPE=staff-member ARGS='--id 292815030'
//
// Salió del flujo jarvis/flows/shopify/ver-el-usuario-de-duncan-y-su-acceso-sin-cambiar-nada.json (2026-11-10).
// Parámetros: --id <id del usuario en la organización> (por defecto 292815030) · --store creditop-dev-store · --json
// Necesita: Jarvis conectado en Chrome y la sesión del admin de la tienda abierta en Chrome.
// Sólo lectura: navega y mira, no guarda nada.
import '../args.ts';
import { openChrome } from '../recorder.ts';

const argv = process.argv.slice(2);
const JSON_OUT = argv.includes('--json');
const say = (s: string) => { if (!JSON_OUT) console.log(`  ${s}`); };
const flag = (n: string, def: string) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : def; };
const id = flag('id', '292815030');
const store = flag('store', 'creditop-dev-store');
// ⚠ Nunca la de producción: `tienda-creditop` es «Transferencia a clientes».
if (/tienda-creditop/.test(store)) throw new Error('esa es la tienda de PRODUCCIÓN: esta receta es para las de pruebas');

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
    const url = `https://admin.shopify.com/store/${store}/settings/organization-account/${id}`;
    say(`Abro el usuario: ${url}`);
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90_000 });
    await signedIn(page, 'el admin de la tienda');
    // El admin dibuja la ficha después de la página: se espera a que haya texto en el cuerpo principal.
    const main = page.locator('main').first();
    await page.waitForFunction(() => (document.querySelector('main')?.textContent || '').trim().length > 200, null, { timeout: 60_000 });
    const lines = (await main.innerText()).split('\n').map((s: string) => s.trim()).filter(Boolean).slice(0, 60);
    const result = { recipe: 'shopify/staff-member', id, url: page.url(), lines };
    if (JSON_OUT) console.log(JSON.stringify(result));
    else for (const l of lines) say(l);
} finally {
    await close();
}
