// RECETA POR API · Crear un producto en el inventario sin navegador: con la llave de práctica, sin Chrome ni sesión.
// (El paso siguiente a create-product, que repite los mismos pedidos desde tu Chrome con tu sesión: nivel 3b de la
// escalera, levels/inventory.json.)
//
//   make jarvis-recipe APP=inventory RECIPE=create-product-api ARGS='--name "Casco urbano" --price 350000 --stock 20'
//
// Crear un producto en el inventario por su API
//
// Parámetros: --name (por defecto "Casco urbano") · --price (por defecto 350000) · --stock (por defecto 20) · --json
// Necesita: la API de Jarvis arriba (sirve la app de práctica en :5220). La llave es la de práctica de apps/inventory/app.json.
// ESCRIBE: POST /api/products y POST /api/skus (con el id que devolvió el primero, como hace la página)
import '../args.ts';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const argv = process.argv.slice(2);
const JSON_OUT = argv.includes('--json');
const DEFAULTS: Record<string, string> = { name: 'Casco urbano', price: '350000', stock: '20' };
const arg = (n: string) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : DEFAULTS[n]; };
const say = (s: string) => { if (!JSON_OUT) console.log(`  ${s}`); };

const appFile = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'apps', 'inventory', 'app.json');
const app = JSON.parse(readFileSync(appFile, 'utf8')) as { port: number; apiKey: string };
const base = process.env.JARVIS_INVENTORY_URL || `http://127.0.0.1:${app.port}`;
const headers = { 'content-type': 'application/json', authorization: `Bearer ${process.env.JARVIS_INVENTORY_KEY || app.apiKey}` };

async function call(method: string, path: string, body: unknown) {
    const res = await fetch(base + path, { method, headers, body: JSON.stringify(body) });
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${text.slice(0, 200)}`);
    return JSON.parse(text);
}

const stock = Number(arg('stock'));
const product = await call('POST', '/api/products', { name: arg('name'), price: Number(arg('price')), stock });
say(`producto ${product.id} creado: ${product.name}`);
const sku = await call('POST', '/api/skus', { productId: product.id, code: `SKU-${product.id}`, stock });
say(`SKU ${sku.code} creado`);
if (JSON_OUT) console.log(JSON.stringify({ product, sku }));
