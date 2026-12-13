// El CLI del Inventario de práctica: el nivel 4 de la escalera (levels/inventory.json). Comandos propios sobre su API
// con la llave de práctica, sin Chrome: lo que en una herramienta real es `bin/bo` para el backoffice.
//
//   node jarvis/apps/inventory/cli.ts list [--json]
//   node jarvis/apps/inventory/cli.ts create --name "Casco" --price 350000 [--stock 20] [--publish]
//   node jarvis/apps/inventory/cli.ts publish <id>
//   node jarvis/apps/inventory/cli.ts delete <id>
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'app.json'), 'utf8')) as { port: number; apiKey: string };
const base = process.env.JARVIS_INVENTORY_URL || `http://127.0.0.1:${app.port}`;
const headers = { 'content-type': 'application/json', authorization: `Bearer ${process.env.JARVIS_INVENTORY_KEY || app.apiKey}` };
const [cmd, ...rest] = process.argv.slice(2);
const flag = (n: string, d = '') => { const i = rest.indexOf(`--${n}`); return i >= 0 ? rest[i + 1] : d; };
const pesos = (n: number) => '$' + Number(n || 0).toLocaleString('es-CO');

async function call(method: string, path: string, body?: unknown) {
    const res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${text.slice(0, 200)}`);
    return text ? JSON.parse(text) : null;
}

try {
    switch (cmd) {
        case 'list': {
            const list = await call('GET', '/api/products');
            if (rest.includes('--json')) { console.log(JSON.stringify(list)); break; }
            if (!list.length) console.log('  el inventario está vacío');
            for (const p of list) console.log(`  ${p.id}  ${p.name}  ${pesos(p.price)}  stock ${p.stock}  ${p.status === 'published' ? 'publicado' : 'borrador'}`);
            break;
        }
        case 'create': {
            const name = flag('name');
            if (!name || !flag('price')) throw new Error('uso: create --name <nombre> --price <precio> [--stock N] [--publish]');
            const stock = Number(flag('stock', '0'));
            const p = await call('POST', '/api/products', { name, price: Number(flag('price')), stock });
            await call('POST', '/api/skus', { productId: p.id, code: `SKU-${p.id}`, stock });
            if (rest.includes('--publish')) await call('PUT', `/api/products/${p.id}`, { ...p, status: 'published' });
            console.log(`  producto ${p.id} creado: ${name}${rest.includes('--publish') ? ' (publicado)' : ''}`);
            break;
        }
        case 'publish': {
            const p = await call('GET', `/api/products/${rest[0]}`);
            await call('PUT', `/api/products/${p.id}`, { ...p, status: 'published' });
            console.log(`  producto ${p.id} publicado`);
            break;
        }
        case 'delete':
            await call('DELETE', `/api/products/${rest[0]}`);
            console.log(`  producto ${rest[0]} borrado`);
            break;
        default:
            console.log('uso: list [--json] · create --name N --price P [--stock S] [--publish] · publish <id> · delete <id>');
            process.exit(cmd ? 2 : 0);
    }
} catch (e) {
    console.error(`  ✗ ${(e as Error).message}`);
    process.exit(1);
}
