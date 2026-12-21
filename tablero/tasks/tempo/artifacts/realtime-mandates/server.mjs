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
