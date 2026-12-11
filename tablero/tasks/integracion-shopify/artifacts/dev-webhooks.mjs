// Pruebas de los webhooks contra la app de dev. El secreto llega por stdin y no se imprime.
import { createHmac } from "node:crypto";
const secret = (await new Promise((r) => { let s = ""; process.stdin.on("data", (d) => (s += d)); process.stdin.on("end", () => r(s.trim())); }));
const BASE = "https://shopify-app.dev.creditop.com";
const SHOP = "creditop-prueba-inexistente.myshopify.com";
const OTHER = "otra-tienda-inexistente.myshopify.com";
const sign = (b, k = secret) => createHmac("sha256", k).update(b, "utf8").digest("base64");
const send = async (path, topic, body, { hmac, shop = SHOP } = {}) => {
  const r = await fetch(BASE + path, { method: "POST", headers: {
    "Content-Type": "application/json", "X-Shopify-Topic": topic, "X-Shopify-Hmac-Sha256": hmac ?? sign(body),
    "X-Shopify-Shop-Domain": shop, "X-Shopify-API-Version": "2025-10", "X-Shopify-Webhook-Id": crypto.randomUUID(),
    "X-Shopify-Triggered-At": new Date().toISOString() }, body });
  return r.status;
};
const uninstall = JSON.stringify({ id: 1, name: "Prueba", myshopify_domain: SHOP, domain: SHOP });
const redact = JSON.stringify({ shop_id: 1, shop_domain: SHOP });
const dataReq = JSON.stringify({ shop_id: 1, shop_domain: SHOP, customer: { id: 7 }, orders_requested: [] });
const cases = [
  ["desinstalación firmada", "/webhooks/app/uninstalled", "app/uninstalled", uninstall, {}, 200],
  ["desinstalación con firma falsa", "/webhooks/app/uninstalled", "app/uninstalled", uninstall, { hmac: sign(uninstall, "otro") }, 401],
  ["desinstalación sin firma", "/webhooks/app/uninstalled", "app/uninstalled", uninstall, { hmac: "" }, 401],
  ["desinstalación: cuerpo de una tienda, encabezado de otra", "/webhooks/app/uninstalled", "app/uninstalled", uninstall, { shop: OTHER }, 400],
  ["shop/redact firmado", "/webhooks/compliance", "shop/redact", redact, {}, 200],
  ["shop/redact: cuerpo de una tienda, encabezado de otra", "/webhooks/compliance", "shop/redact", redact, { shop: OTHER }, 400],
  ["shop/redact con firma falsa", "/webhooks/compliance", "shop/redact", redact, { hmac: sign(redact, "otro") }, 401],
  ["customers/data_request firmado", "/webhooks/compliance", "customers/data_request", dataReq, {}, 200],
  ["customers/redact firmado", "/webhooks/compliance", "customers/redact", dataReq, {}, 200],
];
let bad = 0;
for (const [name, path, topic, body, opts, want] of cases) {
  const got = await send(path, topic, body, opts);
  if (got !== want) bad++;
  console.log(`${got === want ? "ok " : "MAL"} ${got} (esperado ${want})  ${name}`);
}
process.exit(bad ? 1 : 0);
