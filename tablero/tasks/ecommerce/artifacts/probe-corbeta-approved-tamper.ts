// 2026-12-20 · tarea 159. Se corre desde harness/: E2E_TARGET=local node ../tablero/tasks/ecommerce/artifacts/probe-corbeta-approved-tamper.ts
// Prueba local: con la solicitud de Corbeta YA APROBADA (estado 25, Bancolombia BNPL, código de compra emitido),
// ¿qué pasa si la caja vuelve a mandar el mismo pedido con otro total? La aprobación se simula en la base local:
// no se recorre Bancolombia.
// Sólo contra local (E2E_TARGET=local). Crea un pedido, un cliente y una solicitud de prueba en la base local.
const H = '/Users/miguelochoa/Desktop/CREDITOP/my-tools/harness/pkg';
const { ecommerceContract } = await import(`${H}/ecommerce.ts`);
const { corbetaBranch } = await import(`${H}/qr.ts`);
const { config } = await import(`${H}/config.ts`);
const { query, exec, TARGET } = await import(`${H}/db.ts`);

if (TARGET !== 'local') throw new Error(`sólo local, no ${TARGET}`);
const b = await corbetaBranch();
if (!b) throw new Error('no hay sucursal Corbeta en la base local');
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.5 Mobile/15E148 Safari/604.1';
// Celular, cédula y correo nuevos en cada corrida: la puerta rechaza un celular ya registrado con otra cuenta.
const n = String(Date.now()).slice(-7);
const p = { docType: 'CC', doc: `19${n}`, name: 'PRUEBA', surname: 'CORBETA', email: `prueba.corbeta.${n}@example.com` };
const phone = `319${n}`;

// La puerta lee los parámetros de la query (o, p, t, u, ps, config), como los manda la caja.
const resolve = async (c: Record<string, string>) => {
  const qs = new URLSearchParams({ o: c.order, p: c.products, t: c.token, u: c.returnUrl, ps: c.processUrl, ...(c.config ? { config: c.config } : {}) });
  const r = await fetch(`${config.mockUrl}/api/onboarding/checkout/${b.hash}/resolve?${qs}`, {
    method: 'POST', headers: { accept: 'application/json', 'user-agent': UA },
  });
  return { status: r.status, body: (await r.text()).slice(0, 300) };
};
const state = async (orderKey: string) => {
  const rows = await query(`SELECT e.id, e.user_request_id, LEFT(e.data, 600) data, ur.amount, ur.original_amount, ur.final_amount, ur.lender_id, ur.user_request_status_id
    FROM ecommerce_requests e LEFT JOIN user_requests ur ON ur.id = e.user_request_id WHERE e.order_key = ? ORDER BY e.id`, [orderKey]);
  for (const r of rows) console.log('   fila', r.id, '· total en el pedido:', /"total":"?(\d+)/.exec(String(r.data))?.[1],
    '· solicitud', r.user_request_id, 'estado', r.user_request_status_id, 'amount', r.amount, 'original', r.original_amount, 'final', r.final_amount, 'entidad', r.lender_id);
};

// 1) El pedido tal como lo arma la caja: 2.000.000. El token no se valida en esta puerta: va uno cualquiera.
const real = ecommerceContract(b.hash, 'token-de-prueba', phone, 'https://tienda-mcp.test/webhook/', 'https://tienda-mcp.test/return', p, 2000000);
const orderKey = /order_key";s:\d+:"([^"]+)"/.exec(Buffer.from(real.order, 'base64').toString())![1];
console.log('sucursal Corbeta', b.id, b.hash, '· order_key', orderKey);
console.log('1. pedido de la caja (2.000.000):', JSON.stringify(await resolve(real)));
await state(orderKey);

// 1b) La solicitud se aprueba: estado 25 «Pendiente de facturación» con Bancolombia BNPL (68) por 2.000.000,
//     y su código de compra, como la deja el canal QR antes de facturar en la caja.
const [{ user_request_id: ur }] = await query(`SELECT user_request_id FROM ecommerce_requests WHERE order_key = ?`, [orderKey]);
await exec(`UPDATE user_requests SET user_request_status_id = 25, lender_id = 68, final_amount = 2000000 WHERE id = ?`, [ur]);
console.log('1b. solicitud', ur, 'aprobada a mano en la base local (estado 25, entidad 68, final 2.000.000)');
await state(orderKey);

// 2) El mismo pedido con el total cambiado a 200.000, con la misma clave
const ser = Buffer.from(real.order, 'base64').toString().replace('s:5:"total";s:7:"2000000"', 's:5:"total";s:6:"200000"');
if (!ser.includes('"200000"')) throw new Error('no se pudo cambiar el total');
console.log('2. mismo pedido con el total cambiado (200.000):', JSON.stringify(await resolve({ ...real, order: Buffer.from(ser).toString('base64') })));
await state(orderKey);
process.exit(0);
