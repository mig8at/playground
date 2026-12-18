/*
 * La compra por la tienda (el canal ecommerce): leer el pedido que trae la URL y armar uno nuevo.
 *
 * La tienda manda al comprador a `/ecommerce/{sucursal}/checkout?o=…&p=…&t=…&u=…&ps=…&config=…` (el contrato del
 * plugin de WooCommerce; en my-tools lo imita `harness/pkg/ecommerce.ts`). El front se lo pasa al backend, que crea el
 * pedido, y redirige a `/ecommerce/{sucursal}/solicitar?erId=…` (o a `/auto/{sucursal}/inicio` en el auto-onboarding):
 * la URL de la compra no llega a quedar en la pestaña. Por eso la ve el service worker antes de navegar
 * (`webNavigation.onBeforeNavigate`) y la guarda.
 *
 * Con lo guardado, Probeta hace dos cosas:
 * - toma a la persona del pedido (`o.billing`): su cédula y su celular son los que el wizard bloquea en pantalla, y
 *   son los que hay que dictar en Mimic y buscar en el servicio de OTP;
 * - arma la próxima compra de esa sucursal con una persona suya: el mismo token de la tienda (`t`) y las mismas URLs de
 *   vuelta (`u`, `ps`), con otro pedido (`o`) y otros productos (`p`). El token es la credencial de la sucursal y sólo
 *   se consigue en una URL de la tienda o en la base: Probeta no lee la base, así que necesita ver una vez una URL.
 *
 * El pedido va en serialización de PHP (como el plugin): el backend acepta también JSON, pero el plugin es la fuente.
 * Una firma de la tienda (`sig`/`ts`) no se copia: firma el `o` viejo, y sin firma el backend sigue por el OTP.
 */
(function (root) {
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  const b64ToBytes = (s) => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const bytesToB64 = (bytes) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));
  const b64 = (text) => bytesToB64(enc.encode(text));
  const unb64 = (s) => dec.decode(b64ToBytes(s));

  /* serialize() de PHP, lo justo para el pedido: textos, números, booleanos, nulos y arreglos. El largo de un texto
   * va en BYTES (una tilde son dos). */
  function phpSerialize(v) {
    if (v === null || v === undefined) return 'N;';
    if (typeof v === 'boolean') return `b:${v ? 1 : 0};`;
    if (typeof v === 'number') return Number.isInteger(v) ? `i:${v};` : `d:${v};`;
    if (typeof v === 'string') return `s:${enc.encode(v).length}:"${v}";`;
    const entries = Array.isArray(v) ? v.map((x, i) => [i, x]) : Object.entries(v);
    return `a:${entries.length}:{${entries.map(([k, x]) => phpSerialize(k) + phpSerialize(x)).join('')}}`;
  }

  /* unserialize() de PHP sobre los bytes (por el largo de los textos). Los arreglos vuelven como objetos. Tira si el
   * texto no es serialización de PHP. */
  function phpUnserialize(bytes) {
    let i = 0;
    const until = (ch) => {
      const at = bytes.indexOf(ch.charCodeAt(0), i);
      if (at < 0) throw new Error('serialización cortada');
      const s = dec.decode(bytes.subarray(i, at));
      i = at + 1;
      return s;
    };
    const value = () => {
      const type = String.fromCharCode(bytes[i]);
      i += 2; // el tipo y «:» (o «;» en N)
      if (type === 'N') return null;
      if (type === 'b') return until(';') === '1';
      if (type === 'i' || type === 'd') return Number(until(';'));
      if (type === 's') {
        const n = Number(until(':'));
        const s = dec.decode(bytes.subarray(i + 1, i + 1 + n));
        i += n + 3; // las comillas y «;»
        return s;
      }
      if (type === 'a') {
        const n = Number(until(':'));
        i += 1; // «{»
        const out = {};
        for (let k = 0; k < n; k++) { const key = value(); out[key] = value(); }
        i += 1; // «}»
        return out;
      }
      throw new Error(`tipo de PHP desconocido: ${type}`);
    };
    return value();
  }

  // Un parámetro del contrato: base64 de serialización de PHP o de JSON (el backend acepta los dos).
  function readParam(s) {
    if (!s) return null;
    const bytes = b64ToBytes(s);
    try { return phpUnserialize(bytes); } catch { /* no era PHP */ }
    try { return JSON.parse(dec.decode(bytes)); } catch { return dec.decode(bytes); }
  }

  const CHECKOUT = /^\/ecommerce\/([A-Za-z0-9]{4,64})\/checkout\/?$/;

  /* La URL de una compra de la tienda: la sucursal, lo que se copia para la próxima (`t`, `u`, `ps`, `config`, `b`) y el
   * pedido leído. Con `?ref=` (VTEX y los pedidos creados por API) el pedido ya está guardado en Creditop: no se puede
   * leer ni copiar. Devuelve null si no es una compra. */
  function parseCheckout(rawUrl) {
    let url;
    try { url = new URL(rawUrl); } catch { return null; }
    const m = CHECKOUT.exec(url.pathname);
    if (!m) return null;
    const q = url.searchParams;
    const base = { origin: url.origin, branch: m[1], at: Date.now() };
    if (q.get('ref') && !q.get('o')) return { ...base, ref: q.get('ref') };
    if (!q.get('o') || !q.get('t')) return null;
    const keep = {};
    for (const k of ['t', 'u', 'ps', 'config', 'b']) if (q.get(k)) keep[k] = q.get(k);
    let order = null;
    try { order = readParam(q.get('o')); } catch { /* un pedido ilegible igual deja el contrato */ }
    const billing = order?.billing || {};
    return {
      ...base,
      contract: keep,
      orderKey: order?.order_key || null,
      total: Number(order?.total) || null,
      billing: {
        document: billing.document_number ? String(billing.document_number) : null,
        documentType: billing.document_type || null,
        phone: billing.phone ? String(billing.phone).replace(/\D/g, '').slice(-10) : null,
        firstName: billing.first_name || null,
        lastName: billing.last_name || null,
        email: billing.email || null,
        birthDate: billing.birth_date || null,
        issuedAt: billing.document_expedition_date || null,
      },
    };
  }

  /* La próxima compra de la sucursal, con la persona de Probeta: un pedido nuevo (su `order_key` es único, así el
   * backend crea otro pedido y no reusa uno ya procesado) y un producto por el monto. */
  function buildCheckout(origin, branch, contract, person) {
    const total = Math.round(Number(person.amount) || 2000000);
    const order = {
      id: Math.floor(Math.random() * 900000) + 100000,
      order_key: `wc_probeta_${branch}_${Date.now().toString(36)}`,
      total: String(total),
      currency: 'COP',
      billing: {
        first_name: person.firstName,
        last_name: person.lastName,
        phone: person.phone,
        email: person.email,
        document_type: 'CC',
        document_number: person.document,
      },
    };
    const products = [{ product_id: 101, name: 'Compra de prueba (Probeta)', sku: 'PROBETA-1', price: String(total), quantity: 1 }];
    const q = new URLSearchParams({ o: b64(phpSerialize(order)), p: b64(JSON.stringify(products)), ...contract });
    return `${origin}/ecommerce/${branch}/checkout?${q}`;
  }

  root.ProbetaStore = { parseCheckout, buildCheckout, phpSerialize, phpUnserialize, readParam, b64, unb64 };
})(typeof globalThis !== 'undefined' ? globalThis : window);
