---
title: Mandatos CreditopX en vivo, como lo hace Tempo
summary: Guía para Andrew sobre cómo tener su tablero de mandatos casi en tiempo real con Redash, un servidor local chico y un HTML que se actualiza solo, con el código probado contra prod.
date: 2026-12-21
kind: guide
---

# Mandatos CreditopX en vivo, como lo hace Tempo

Andrew, esta guía es para tu tablero de mandatos. Lo que querés es ver cómo se va gastando el cupo de cada perfil
(Premium, Recuperar mejores…) de cada entidad CreditopX, enterarte antes de que uno se agote y reiniciarlo antes de que
los asesores se queden sin oferta. Abajo está cómo lo resuelve Tempo, la herramienta de Miguel que muestra producción
casi en vivo, adaptado a tu caso y con el código listo para correr. El código se probó contra prod el 2026-12-21 y dio lo
mismo que tu captura: CrediPullman con 58,9 % en total y su perfil Premium con $80 M usados de $80 M.

## La idea en una frase

**No es tiempo real: es preguntar seguido, guardar la respuesta y avisar sólo cuando algo cambia.** Nadie empuja los
cambios de la base hacia afuera, así que «en vivo» quiere decir que **UN solo proceso** le pregunta a Redash cada
minuto y todas las pantallas leen de lo que ese proceso guardó. La página nunca le pregunta a Redash.

Por eso Duncan te dijo que Credibot no podía estar consultando todo el tiempo. Si cada pestaña o cada persona le
pregunta a Redash, son N consultas por minuto. Con un intermediario es una sola, y abrir diez pestañas no cuesta nada.

```
 Redash (prod, sólo lectura)
        │  1 consulta por minuto
        ▼
 server.mjs  (en tu Mac)
   ├─ memoria: la última foto de los cupos + los movimientos de los últimos 7 días
   ├─ cache/state.json: la misma foto en disco, para arrancar con datos
   ├─ GET  /api/state   → la foto entera (JSON)
   └─ GET  /api/stream  → Server-Sent Events: empuja la foto y cada cambio apenas llegan
        │
        ▼
 index.html  (en el navegador, servido por el mismo server.mjs)
   └─ EventSource('/api/stream'): repinta y avisa (notificación del sistema) sin recargar
```

## Por qué así y no de otra forma

- **No un HTML que llame a Redash directo.** Tendrías que meter tu API key de Redash en el HTML (cualquiera que lo abra
  la ve), Redash no deja que el navegador le pregunte desde otra página (CORS), y cada pestaña sería otra consulta.
- **No un artifact ni algo publicado.** Redash es interno (pide la VPN) y los datos son de producción: el servidor y la
  página viven en tu Mac (`localhost`).
- **No recargar la página cada minuto.** El servidor empuja los cambios por **SSE** (`text/event-stream`), que es HTTP
  normal: el navegador lo trae nativo (`EventSource`) y se reconecta solo si reiniciás el servidor. No hace falta
  WebSocket ni librerías.

## Cómo lo hace Tempo (lo que conviene copiar)

Tempo tiene unas 20 consultas, cada una a su ritmo: las solicitudes cada minuto, el mes cada 10 minutos, los nombres
cada hora, la historia cada 6 horas. Un reloj mira cada 5 segundos cuál toca, corre esa y guarda el resultado en
memoria. Todo lo que se ve (cifras, alertas, la pantalla de la oficina) se calcula **sólo con la memoria**, nunca
consultando de nuevo. Las ideas que le sirven a tu tablero:

1. **Cada consulta con su ritmo.** Lo que cambia seguido (los cupos), cada minuto; lo que casi no cambia (nombres de
   entidades), cada hora. No todo al mismo ritmo.
2. **Traer sólo lo nuevo.** Tempo recuerda la última hora que vio y pide desde ahí, con 3 minutos de solape por si una
   transacción confirmó tarde, y descarta repetidos por `id`. En tu caso es más fácil todavía: la tabla de movimientos
   del cupo tiene un `id` que sólo crece, así que se pide `WHERE id > <el último que vi>`.
3. **La primera carga no avisa.** Al arrancar se carga todo lo que ya pasó, pero sin notificar; si no, cada reinicio
   dispararía «se agotó Premium» por cosas de ayer.
4. **Se avisa sobre el cambio, no sobre el estado.** Se compara la foto nueva con la anterior: «Premium pasó de 98 % a
   100 %», «entró en alerta», «se reinició». Eso es lo que se empuja como evento.
5. **Si falla, espera más.** Sin VPN o con Redash lento, reintentar cada minuto llena la cola de Redash para todos.
   Tempo espera 1, 2, 4, 8… minutos (con un tope). Lo midió: con la VPN caída llegó a 700 errores por hora antes de esto.
6. **Lo último queda en disco.** Al reiniciar, la página muestra al instante lo guardado (marcado como viejo) mientras
   llega la primera lectura.
7. **`max_age: 0` en Redash.** Si no, Redash te puede devolver un resultado cacheado de hace rato y el tablero
   «en vivo» muestra datos viejos sin que nadie se dé cuenta.

## Tu caso: qué es cada número

Lo que tu captura llama «mandato» por categoría es el **cupo mensual de cada perfil**, una fila de
`lender_users_categories`. Las cuentas son las mismas que hace el código del backend (`MonthlyQuota`):

| en tu tablero | columna |
|---|---|
| el tope del mes | `COALESCE(period_loan_limit, loan_limit, 0)`: `period_loan_limit` es un tope sólo de este mes, que pone el backoffice; si no hay, el permanente |
| lo usado | `already_used_loan` |
| lo disponible | `max(0, tope − usado)`. Lo usado puede pasar el tope: autorizar no se frena por cupo |
| el % | `usado / tope`, con tope en 0 contando como 100 % si tiene algo usado |

Cosas que conviene saber antes de decidir qué alertar:

- **Un perfil no es de un comercio**: lo comparten todos los comercios y clientes de esa entidad. Por eso cuando se
  agota corta para todos a la vez.
- **Cuando un perfil se queda sin disponible, el motor deja de ofrecerlo.** Esa es la interrupción que ven los
  asesores. Una entidad que «rechaza por cupo» agotó el cupo de un perfil.
- **`lenders.amount_to_lend` (el mandato de la entidad) es otra cosa**: no frena ninguna originación, sólo se muestra.
  Si en algún lado sumás eso, no es lo que corta.
- **El día 1 a las 00:00 (Bogotá) se reinicia solo**: lo usado vuelve a 0 y se descarta el tope del mes. En el medio
  del mes se reinicia a mano desde el **backoffice**, en la pantalla de cupos de la entidad (`/lenders/<id>/quota`):
  «reiniciar lo usado» o «cambiar el tope del mes». Cualquier usuario staff puede.
- **Cada movimiento queda en `creditop_x_quota_events`**, con un `id` que crece y `type`: `credit_booked` (se cargó un
  crédito: `used_before` → `used_after`), `limit_reached` (se agotó), `month_reset` (el del día 1), `used_reset` y
  `limit_changed` (los del backoffice). Con esa tabla sacás **a qué ritmo se gasta** cada perfil y, de ahí, **en cuántas
  horas se acaba**, que es justo lo que te deja reiniciar a tiempo.

Medido en prod el 2026-12-21 a las 11:12: 338 perfiles activos en 112 entidades CreditopX o de originación delegada;
del 1 al 21 de diciembre, 616 créditos cargados al cupo (unos 30 por día), 8 reinicios a mano y 3 perfiles que se
agotaron. Es poco movimiento: **una consulta por minuto sobra**. No bajes de 30 segundos: la cola de Redash es de todos.

### Cuándo avisar

El ejemplo de abajo usa una regla simple: **agotado** si no le queda nada, **en alerta** si pasó el 90 % o si lo que
le queda no alcanza para un crédito promedio de ese perfil (sacado de sus movimientos).

El backoffice usa una regla más precisa, y conviene que la mires si querés que tu tablero y el suyo digan lo mismo.
Pone un perfil «en alerta» cuando lo que le queda es menor que el monto mínimo más alto de un crédito en esa entidad
(el mínimo de la línea de la entidad o el mayor mínimo de sus comercios), descontada la cuota inicial del perfil. Un
perfil con 95 % usado de un tope grande puede seguir dando créditos; uno con 60 % de un tope chico, no. El % sólo
no lo dice.

### Reiniciar desde el tablero

Las consultas por Redash son **sólo lectura**, así que el tablero no puede reiniciar nada. En el ejemplo, cada perfil
en alerta tiene un enlace a su pantalla de cupo en el backoffice, y el reinicio se hace ahí, con tu usuario, y queda
registrado quién lo hizo en los movimientos.

Un botón que reinicie desde tu HTML significaría llamar a la API del backoffice
(`POST /api/backoffice/lenders/{lender}/quota/profiles/{category}/reset`) con un token de staff. Eso es escribir en
producción desde una herramienta local: decidilo con quien sea dueño del backoffice antes de hacerlo. Mientras tanto,
el enlace te ahorra el 90 % del camino.

## El código

Son dos archivos en una carpeta. Node 18 o más nuevo, sin `npm install`.

```bash
mkdir mandatos && cd mandatos
# pegá server.mjs e index.html (abajo)
REDASH_URL=https://<tu-redash> \
REDASH_API_KEY=<tu llave: Redash → tu perfil → API Key> \
BACKOFFICE_URL=https://<el backoffice> \
node server.mjs
# abrí http://localhost:5300
```

- `REDASH_DS` es el id de la base de prod en Redash (por defecto `1`, el que se usó en la prueba). Si tus consultas en
  Redash usan otro, cambialo.
- La llave va **como variable de entorno**, nunca dentro de un archivo que compartas.
- Necesita la VPN: Redash es interno. Sin ella el error es un timeout, no un 401.
- Abrí la página por `http://localhost:5300`, no con doble clic en el `index.html`: la sirve el servidor.

### server.mjs

```js
// Mandatos en vivo: un servidorcito local que le pregunta a Redash cada minuto, guarda lo último en memoria
// (y en un JSON, para arrancar con datos) y se lo empuja al navegador apenas algo cambia.
//
//   REDASH_URL=https://… REDASH_API_KEY=… node server.mjs      → abrí http://localhost:5300
//
// Node 18 o más nuevo. Sin dependencias.

import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";

const CONFIG = {
  redashUrl: process.env.REDASH_URL,            // la de Redash, sin la barra del final
  apiKey: process.env.REDASH_API_KEY,           // tu llave de usuario: Redash → tu perfil → API Key
  dataSourceId: Number(process.env.REDASH_DS || 1), // la base de prod en Redash
  port: Number(process.env.PORT || 5300),
  everyMs: 60_000,                              // cada cuánto se pregunta (los cupos cambian ~30 veces al día)
  cacheFile: new URL("./cache/state.json", import.meta.url),
  backofficeQuotaUrl: (lenderId) => `${process.env.BACKOFFICE_URL || ""}/lenders/${lenderId}/quota`,
};

if (!CONFIG.redashUrl || !CONFIG.apiKey) {
  console.error("Faltan REDASH_URL y REDASH_API_KEY");
  process.exit(1);
}

// ─── Redash: correr una consulta y traer las filas ──────────────────────────────────────────────────
// POST /api/query_results arranca la consulta (max_age: 0 = no me des la cacheada) y devuelve un
// trabajo; se pregunta por él hasta que termina (estado 3) y se traen las filas.
async function redash(sql) {
  const call = async (method, path, body) => {
    const res = await fetch(CONFIG.redashUrl + path, {
      method,
      headers: { Authorization: `Key ${CONFIG.apiKey}`, "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return res.json();
  };
  const start = await call("POST", "/api/query_results", { query: sql, data_source_id: CONFIG.dataSourceId, max_age: 0 });
  if (start.query_result) return start.query_result.data.rows; // ya estaba
  let resultId = null;
  for (let i = 0; i < 60 && !resultId; i++) {
    await new Promise((r) => setTimeout(r, i < 3 ? 200 * (i + 1) : 1000));
    const { job } = await call("GET", `/api/jobs/${start.job.id}`);
    if (job.status === 3) resultId = job.query_result_id;          // 3 = terminó
    if (job.status === 4 || job.status === 5) throw new Error(`Redash: ${job.error}`); // 4 falló · 5 cancelada
  }
  if (!resultId) throw new Error("Redash no terminó en ~60 s");
  return (await call("GET", `/api/query_results/${resultId}`)).query_result.data.rows;
}

// ─── Las consultas ──────────────────────────────────────────────────────────────────────────────────
// La foto de cada perfil: cuánto puede colocar en el mes y cuánto lleva. Es chica (cientos de filas),
// así que se trae entera cada vez.
const PROFILES_SQL = `
SELECT c.id, c.lender_id, l.name AS lender, c.name AS profile, c.\`order\` AS ord,
       COALESCE(c.period_loan_limit, c.loan_limit, 0) AS cap,
       c.already_used_loan AS used
FROM lender_users_categories c
JOIN lenders l ON l.id = c.lender_id
WHERE c.active = 1 AND l.response_type IN (2, 4)`;

// Los movimientos del cupo, de a pedacitos: sólo los que tienen un id mayor al último que vimos.
// Sirven para saber a qué ritmo se gasta cada perfil (y cuándo se acaba).
const eventsSql = (afterId, since) => `
SELECT id, lender_users_category_id AS profile_id, type,
       used_before, used_after, created_at
FROM creditop_x_quota_events
WHERE ${afterId ? `id > ${Number(afterId)}` : `created_at >= '${since}'`}
ORDER BY id LIMIT 5000`;

// ⚠ La base guarda la hora de Bogotá aunque MySQL corre en UTC: NOW() queda corrido 5 horas.
// Por eso la fecha va como texto, armada acá en hora de Bogotá.
// Redash devuelve las fechas sin zona («2026-12-21T10:45:25»), en hora de Bogotá: se le pega el -05:00.
const ms = (s) => new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s + "-05:00").getTime();

function bogota(date) {
  return new Date(date).toLocaleString("sv-SE", { timeZone: "America/Bogota" }); // «2026-12-21 11:06:00»
}

// ─── La memoria ─────────────────────────────────────────────────────────────────────────────────────
let state = { updatedAt: null, error: null, profiles: [], lenders: [] };
let lastEventId = 0;
let events = []; // los movimientos de los últimos 7 días
const clients = new Set();

function compute(rows) {
  const now = Date.now();
  const dayAgo = now - 24 * 3600_000;
  const profiles = rows.map((r) => {
    const cap = Number(r.cap), used = Number(r.used);
    const booked = events.filter((e) => e.profile_id === r.id && e.type === "credit_booked");
    const last24 = booked.filter((e) => ms(e.created_at) >= dayAgo);
    const perHour = last24.reduce((s, e) => s + (Number(e.used_after) - Number(e.used_before)), 0) / 24;
    const avgCredit = booked.length ? booked.reduce((s, e) => s + (Number(e.used_after) - Number(e.used_before)), 0) / booked.length : 0;
    const available = Math.max(0, cap - used);
    const pct = cap > 0 ? Math.min(100, (100 * used) / cap) : used > 0 ? 100 : 0;
    // agotado: ya no le queda; alerta: lo que queda no alcanza para un crédito promedio, o pasó el 90%
    const level = available <= 0 ? "off" : (avgCredit && available < avgCredit) || pct >= 90 ? "warn" : "ok";
    return {
      id: r.id, lenderId: r.lender_id, lender: r.lender, profile: r.profile, order: r.ord,
      cap, used, available, pct: Math.round(pct * 10) / 10, level,
      perHour: Math.round(perHour),
      hoursLeft: perHour > 0 && available > 0 ? Math.round((available / perHour) * 10) / 10 : null,
      resetUrl: CONFIG.backofficeQuotaUrl(r.lender_id) + `?profile=${r.id}`,
    };
  });
  const byLender = new Map();
  for (const p of profiles) {
    const l = byLender.get(p.lenderId) || { id: p.lenderId, name: p.lender, cap: 0, used: 0, profiles: [] };
    l.cap += p.cap; l.used += p.used; l.profiles.push(p);
    byLender.set(p.lenderId, l);
  }
  const lenders = [...byLender.values()].map((l) => ({
    ...l,
    pct: l.cap > 0 ? Math.round((1000 * l.used) / l.cap) / 10 : 0,
    worst: Math.max(...l.profiles.map((p) => p.pct)),
    profiles: l.profiles.sort((a, b) => a.order - b.order),
  }));
  lenders.sort((a, b) => b.worst - a.worst);
  return { profiles, lenders };
}

// Qué cambió entre una foto y la otra: eso es lo que se avisa.
function diff(before, after) {
  const old = new Map(before.map((p) => [p.id, p]));
  const out = [];
  for (const p of after) {
    const o = old.get(p.id);
    if (!o) continue;
    if (p.used < o.used) out.push({ type: "reset", id: p.id, text: `${p.lender} · ${p.profile} se reinició` });
    else if (p.used > o.used) out.push({ type: "moved", id: p.id, text: `${p.lender} · ${p.profile}: ${o.pct}% → ${p.pct}%` });
    if (p.level !== o.level && p.level !== "ok") out.push({ type: p.level, id: p.id, text: `${p.lender} · ${p.profile} ${p.level === "off" ? "se agotó" : "entró en alerta"}` });
  }
  return out;
}

function push(event, data) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) res.write(msg);
}

let fails = 0;
async function tick() {
  try {
    const since = bogota(Date.now() - 7 * 24 * 3600_000);
    const fresh = await redash(eventsSql(lastEventId, since));
    if (fresh.length) {
      events.push(...fresh);
      lastEventId = Math.max(lastEventId, ...fresh.map((e) => e.id));
      const cutoff = Date.now() - 7 * 24 * 3600_000;
      events = events.filter((e) => ms(e.created_at) >= cutoff);
    }
    const rows = await redash(PROFILES_SQL);
    const next = compute(rows);
    const changes = state.updatedAt ? diff(state.profiles, next.profiles) : []; // la primera carga no avisa
    state = { ...next, updatedAt: new Date().toISOString(), error: null };
    fails = 0;
    push("state", state);
    for (const c of changes) push("change", c);
    await mkdir(new URL("./cache/", import.meta.url), { recursive: true });
    await writeFile(CONFIG.cacheFile, JSON.stringify({ state, lastEventId, events }));
    console.log(`${bogota(Date.now())}  ${rows.length} perfiles · ${fresh.length} movimientos nuevos · ${changes.length} cambios`);
  } catch (err) {
    fails++;
    state = { ...state, error: String(err.message || err) };
    push("state", state);
    console.error("falló:", state.error);
  }
  // si falla (la VPN, Redash lento) espera más: 1, 2, 4… hasta 15 min, para no martillar Redash
  const wait = fails ? Math.min(15 * 60_000, CONFIG.everyMs * 2 ** (fails - 1)) : CONFIG.everyMs;
  setTimeout(tick, wait);
}

// ─── El servidor: la página, la foto y el canal en vivo ─────────────────────────────────────────────
createServer(async (req, res) => {
  if (req.url === "/api/state") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(state));
  }
  if (req.url === "/api/stream") {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
    res.write(`event: state\ndata: ${JSON.stringify(state)}\n\n`);
    clients.add(res);
    const ping = setInterval(() => res.write(": ping\n\n"), 25_000);
    req.on("close", () => { clearInterval(ping); clients.delete(res); });
    return;
  }
  if (req.url === "/" || req.url === "/index.html") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(await readFile(new URL("./index.html", import.meta.url)));
  }
  res.writeHead(404).end();
}).listen(CONFIG.port, () => console.log(`http://localhost:${CONFIG.port}`));

// Al arrancar: lo último guardado (se ve al instante, aunque Redash tarde) y después la primera lectura.
try {
  const saved = JSON.parse(await readFile(CONFIG.cacheFile, "utf8"));
  ({ state, lastEventId, events } = saved);
  state.error = "datos guardados: esperando la primera lectura";
} catch {}
tick();
```

### index.html

```html
<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>Mandatos CreditopX · en vivo</title>
<style>
  body { margin: 0; font: 14px system-ui, sans-serif; background: #111315; color: #e8e8e8; }
  header { display: flex; align-items: baseline; gap: 16px; padding: 16px 24px; border-bottom: 1px solid #26292c; }
  h1 { font-size: 18px; margin: 0; }
  #status { color: #8a8f94; font-size: 12px; }
  #status.err { color: #f07a6a; }
  main { padding: 16px 24px; display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(420px, 1fr)); }
  .lender { background: #181b1e; border: 1px solid #26292c; border-radius: 10px; padding: 12px 14px; }
  .lender h2 { display: flex; justify-content: space-between; font-size: 14px; margin: 0 0 8px; }
  .row { display: grid; grid-template-columns: 1fr 160px 60px; gap: 8px; align-items: center; padding: 4px 6px; border-radius: 6px; }
  .row.warn { background: #3a3016; } .row.off { background: #3d1d1b; }
  .row.flash { outline: 1px solid #6aa9f0; }
  .bar { height: 6px; background: #2b2f33; border-radius: 3px; overflow: hidden; }
  .bar i { display: block; height: 100%; background: #4cc38a; }
  .warn .bar i { background: #e6b450; } .off .bar i { background: #f07a6a; }
  .meta { grid-column: 1 / -1; font-size: 11px; color: #8a8f94; display: flex; justify-content: space-between; }
  .meta a { color: #6aa9f0; }
  #log { position: fixed; right: 16px; bottom: 16px; width: 340px; font-size: 12px; }
  #log div { background: #1f2327; border: 1px solid #33383d; border-radius: 6px; padding: 6px 10px; margin-top: 6px; }
</style>
</head>
<body>
<header><h1>Mandatos CreditopX</h1><span id="summary"></span><span id="status">conectando…</span></header>
<main id="board"></main>
<div id="log"></div>
<script>
const money = (n) => "$" + Math.round(n / 1e6).toLocaleString("es-CO") + " M";
let flash = new Set();

function render(state) {
  const status = document.getElementById("status");
  status.textContent = state.error ? "⚠ " + state.error
    : "actualizado " + new Date(state.updatedAt).toLocaleTimeString("es-CO");
  status.className = state.error ? "err" : "";
  const hot = state.profiles.filter((p) => p.level !== "ok").length;
  document.getElementById("summary").textContent = `${hot} perfiles en alerta o agotados`;
  document.getElementById("board").innerHTML = state.lenders.map((l) => `
    <section class="lender">
      <h2><span>${l.name}</span><span>${l.pct}%</span></h2>
      ${l.profiles.map((p) => `
        <div class="row ${p.level} ${flash.has(p.id) ? "flash" : ""}">
          <span>${p.profile}</span>
          <div class="bar"><i style="width:${p.pct}%"></i></div>
          <b>${p.pct}%</b>
          <div class="meta">
            <span>${money(p.used)} de ${money(p.cap)}${p.hoursLeft == null ? "" : p.hoursLeft < 0.5 ? " · ya casi no le queda" : ` · se acaba en ~${p.hoursLeft} h`}</span>
            ${p.level !== "ok" ? `<a href="${p.resetUrl}" target="_blank">reiniciar en el backoffice →</a>` : ""}
          </div>
        </div>`).join("")}
    </section>`).join("");
}

function note(text) {
  const div = document.createElement("div");
  div.textContent = new Date().toLocaleTimeString("es-CO") + " · " + text;
  document.getElementById("log").prepend(div);
  setTimeout(() => div.remove(), 60_000);
}

// El canal en vivo: el servidor manda la foto entera cada vez que lee, y aparte cada cambio.
// EventSource se reconecta solo si el servidor se reinicia.
const stream = new EventSource("/api/stream");
let last = null;
stream.addEventListener("state", (e) => { last = JSON.parse(e.data); render(last); });
stream.addEventListener("change", (e) => {
  const c = JSON.parse(e.data);
  note(c.text);
  flash.add(c.id); setTimeout(() => { flash.delete(c.id); last && render(last); }, 5000);
  if ((c.type === "warn" || c.type === "off") && Notification.permission === "granted") new Notification("Mandatos", { body: c.text });
});
stream.onerror = () => { document.getElementById("status").textContent = "sin conexión con el servidor, reintentando…"; };
if (Notification.permission === "default") Notification.requestPermission();
</script>
</body>
</html>
```

## Trampas que ya costaron tiempo

- **La hora.** La base guarda la hora de Bogotá aunque MySQL corre en UTC. `NOW()` en una consulta queda corrido 5 horas.
  Armá las fechas en el código, en hora de Bogotá, y pasalas como texto (así lo hace `bogota()` en el ejemplo). Redash
  devuelve las fechas sin zona: el ejemplo les pega `-05:00` al leerlas.
- **Redash cacheado.** Sin `max_age: 0` puede devolverte el resultado de una corrida anterior.
- **Un proceso, no varios.** Si lo corrés dos veces, son dos consultas por minuto y el segundo choca por el puerto.
  Si lo querés prendido siempre, dejalo como servicio de la Mac (un LaunchAgent con `launchd`) en vez de en una
  terminal abierta.
- **Lo que sólo lee, sólo lee.** Si agregás consultas, que sean `SELECT`. Tempo rechaza cualquier otra cosa antes de
  mandarla; vale la pena copiar esa costumbre.

## Si lo querés llevar más lejos

- **Avisar fuera de la pantalla:** donde el ejemplo hace `push("change", c)`, mandá también los `warn` y `off` a un
  canal de Slack con un webhook entrante. Una vez por cambio, no en cada lectura.
- **Varias consultas a distinto ritmo:** convertí el `tick()` en una lista de fuentes `{ id, everyMs, run }` y un reloj
  que cada 5 segundos corre las que tocan. Es exactamente lo que hace Tempo.
- **Para el equipo:** cuando sirva y lo quieran ver más personas, lo natural es llevarlo al playground compartido como
  servicio, no repartir copias locales que le pregunten cada una a Redash.
