// 2026-12-19 · tarea 158. Se corre desde harness/: E2E_TARGET=local node ../tablero/tasks/ownership-ecommerce/artifacts/probe-order-total-tamper.ts Refurbi
// Prueba local: ¿el backend acepta un pedido de tienda al que el comprador le cambió el monto en la URL?
// Sólo contra local (E2E_TARGET=local). Crea pedidos de prueba en la base local, nada más.
const H = '/Users/miguelochoa/Desktop/CREDITOP/my-tools/harness/pkg';
const { listEcommerce } = await import(`${H}/merchants.ts`);
const { branchToken, ecommerceContract } = await import(`${H}/ecommerce.ts`);
const { config } = await import(`${H}/config.ts`);
const { query, TARGET } = await import(`${H}/db.ts`);

if (TARGET !== 'local') throw new Error(`sólo local, no ${TARGET}`);
const q = process.argv[2] || 'Refurbi';
const branches = await listEcommerce(q);
const b = branches.find((x: any) => !String(x.name).toLowerCase().includes('creditop')) ?? branches[0];
const token = await branchToken(b.hash);
const p = { docType: 'CC', doc: '1000000001', name: 'PRUEBA', surname: 'MONTO', email: 'prueba.monto@example.com' };

const post = async (c: Record<string, string>) => {
  const r = await fetch(`${config.mockUrl}/api/onboarding/ecommerce-request/create/${b.hash}`, {
    method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ order: c.order, products: c.products, token: c.token, returnUrl: c.returnUrl, processUrl: c.processUrl, config: c.config }),
  });
  return { status: r.status, body: (await r.text()).slice(0, 300) };
};

// 1) El pedido tal como lo arma la tienda: 2.000.000
const real = ecommerceContract(b.hash, token, '3131010101', 'https://tienda-mcp.test/webhook/', 'https://tienda-mcp.test/return', p, 2000000);
const orderKey = /order_key";s:\d+:"([^"]+)"/.exec(Buffer.from(real.order, 'base64').toString())![1];
console.log('sucursal', b.name, b.hash, '· order_key', orderKey);
console.log('1. pedido de la tienda (2.000.000):', JSON.stringify(await post(real)));

// 2) El comprador decodifica la URL, cambia el total a 200.000 y la vuelve a armar, con el mismo token y la misma clave
const ser = Buffer.from(real.order, 'base64').toString().replace('s:5:"total";s:7:"2000000"', 's:5:"total";s:6:"200000"');
if (!ser.includes('"200000"')) throw new Error('no se pudo cambiar el total');
const tampered = { ...real, order: Buffer.from(ser).toString('base64') };
console.log('2. mismo pedido con el total cambiado (200.000):', JSON.stringify(await post(tampered)));

// 3) Lo que quedó guardado
const rows = await query(`SELECT id, order_key, merchant_verified_at, created_at, updated_at, LEFT(data, 400) data FROM ecommerce_requests WHERE order_key = ? ORDER BY id`, [orderKey]);
for (const r of rows) console.log('fila', r.id, r.order_key, 'firmado', r.merchant_verified_at, '· total en la fila:', /total";s:\d+:"(\d+)"|"total":"?(\d+)/.exec(String(r.data))?.slice(1).find(Boolean));
process.exit(0);
