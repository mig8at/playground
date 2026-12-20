// 2026-12-20 · tarea 159. Se corre desde harness/: E2E_TARGET=local node ../tablero/tasks/ecommerce/artifacts/probe-refurbi-payment-link.ts
// Prueba local de las tres celdas de Refurbi (enlace de pago) en la matriz de seguridad:
//   · Monto fijo: ¿se puede volver a mandar el mismo pedido con otro total?
//   · Llave oculta: ¿la dirección que recibe el comprador lleva el token de la tienda?
//   · Aviso autenticado: ¿el aviso que Creditop le manda a la tienda lleva alguna llave o firma?
// Sólo contra local. Emite un token de payment-link en la base local (no se imprime) y crea un pedido de prueba.
// El aviso se manda con `ecommerce:test-notify --url` a un servidor que levanta este mismo script, nunca a la tienda.
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';

const H = '/Users/miguelochoa/Desktop/CREDITOP/my-tools/harness/pkg';
const { listEcommerce } = await import(`${H}/merchants.ts`);
const { config } = await import(`${H}/config.ts`);
const { query, TARGET } = await import(`${H}/db.ts`);
if (TARGET !== 'local') throw new Error(`sólo local, no ${TARGET}`);

const APP = 'legacy-backend-laravel.test-1';
const artisan = (...args: string[]) => execFileSync('docker', ['exec', APP, 'php', 'artisan', ...args], { encoding: 'utf8' });

const branches = await listEcommerce('Refurbi');
const b = branches.find((x: any) => !String(x.name).toLowerCase().includes('creditop')) ?? branches[0];
// El token se emite como lo emite operaciones y queda sólo en memoria: nunca se imprime.
const token = /\d+\|[A-Za-z0-9]{20,}/.exec(artisan('ecommerce:issue-token', b.hash))?.[0];
if (!token) throw new Error('no se pudo emitir el token de payment-link');
console.log('sucursal', b.name, b.hash, '· token emitido (no se muestra)');

const n = String(Date.now()).slice(-7);
const orderKey = `pl_prueba_${n}`;
const link = async (total: number) => {
  const r = await fetch(`${config.mockUrl}/api/ecommerce/payment-link`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({
      hash: b.hash, order_key: orderKey, total,
      billing: { first_name: 'PRUEBA', last_name: 'ENLACE', phone: `318${n}`, email: `prueba.enlace.${n}@example.com`, document_type: 'CC', document_number: `18${n}` },
      products: [{ name: 'Producto de prueba', quantity: 1, price: total }],
      return_url: 'https://tienda-prueba.test/return', webhook_url: 'https://tienda-prueba.test/webhook',
    }),
  });
  return { status: r.status, body: await r.json().catch(() => null) as any };
};

// 1) Monto fijo y llave oculta
const first = await link(2000000);
const url = String(first.body?.redirect_url ?? '');
console.log('1. pedido por el enlace de pago (2.000.000):', first.status, '· dirección para el comprador:', url.replace(/ref=[^&]+/, 'ref=<referencia>'));
console.log('   ¿la dirección lleva el token?', url.includes(token) || url.includes(token.split('|')[1]) ? 'SÍ' : 'no', '· parámetros:', [...new URL(url).searchParams.keys()].join(', '));
const second = await link(200000);
console.log('2. mismo pedido con el total cambiado (200.000):', second.status, JSON.stringify(second.body));
const [row] = await query(`SELECT id, ecommerce_id, origin, LEFT(data, 300) data FROM ecommerce_requests WHERE order_key = ?`, [orderKey]);
console.log('   fila', row.id, '· ecommerce_id', row.ecommerce_id, '· origen', row.origin, '· total guardado:', /"total":"?(\d+)/.exec(String(row.data))?.[1]);

// 2) Aviso a la tienda: lo que llega a un servidor de prueba en la Mac
const got: { headers: Record<string, unknown>; body: string }[] = [];
const server = createServer((req, res) => {
  let body = ''; req.on('data', (c) => (body += c));
  req.on('end', () => { got.push({ headers: req.headers, body }); res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"ok":true}'); });
});
await new Promise<void>((ok) => server.listen(8199, '0.0.0.0', ok));
try {
  artisan('ecommerce:test-notify', `--ecommerce-request-id=${row.id}`, '--status=completed', '--force-branch=normal', '--url=http://host.docker.internal:8199/webhook', '--send');
} catch (e: any) { console.log('   test-notify:', String(e.stdout || e.message).slice(0, 300)); }
await new Promise((ok) => setTimeout(ok, 500));
server.close();
for (const g of got) {
  const names = Object.keys(g.headers);
  console.log('3. aviso recibido · cabeceras:', names.join(', '));
  console.log('   ¿lleva llave o firma?', names.some((h) => /authorization|signature|hmac|token|x-creditop/i.test(h)) ? 'SÍ' : 'no', '· cuerpo:', g.body);
}
if (!got.length) console.log('3. no llegó ningún aviso al servidor de prueba');
process.exit(0);
