/* Las apps de my-tools, del registro único: `cockpit/apps.json` (lo que dice cada atributo está en su `about`).
 * Lo usan ui-check, ui-minimum, contrast, ui-icons y ui-shot; cada uno elige por el atributo que le importa, y lo que
 * queda afuera de un chequeo queda afuera por un valor del registro, no porque nadie lo sumó a una lista. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
export const REGISTRY = 'cockpit/apps.json';

export function loadApps() {
  const apps = JSON.parse(readFileSync(join(ROOT, REGISTRY), 'utf8')).apps;
  if (!Array.isArray(apps) || !apps.length) throw new Error(`${REGISTRY}: no tiene apps`);
  return apps;
}

/* Dónde puede estar sirviéndose: primero la de su `make` (dev_url), después la de Cockpit. Sin `?cockpit=1`: el chat se
 * adapta a Cockpit con ese parámetro, y un chequeo la mira como en el navegador. */
export function urlsOf(app) {
  const urls = [];
  for (const raw of [app.dev_url, app.cockpit?.url]) {
    if (!raw) continue;
    const url = new URL(raw);
    url.searchParams.delete('cockpit');
    const href = url.href.replace(/\/$/, '');
    if (!urls.includes(href)) urls.push(href);
  }
  return urls;
}

/* `ONLY=a,b`: por id (el de la barra: `designer`) o por carpeta (`visor`), como se la conoce de las dos formas. */
export function onlyFilter(raw = process.env.ONLY || process.env.SOLO || '') {
  const only = raw.split(',').map((x) => x.trim()).filter(Boolean);
  return (app) => !only.length || only.includes(app.id) || only.includes(app.dir);
}

export const usesSharedBase = (app) => app.ui?.base === 'panels';

/* El estado HTTP de la primera URL que contesta (o la primera, con 0). Por HTTP y no por socket: Vite escucha sólo en
 * IPv6 y un 500 no es «nada escuchando» (ver contrast.mjs). */
export async function firstAnswering(urls, timeout = 1500) {
  let fallback = null;
  for (const url of urls) {
    let status = 0;
    try { status = (await fetch(url, { method: 'GET', signal: AbortSignal.timeout(timeout) })).status; } catch { /* nada */ }
    if (status && status < 500) return { url, status };
    if (!fallback || (status && !fallback.status)) fallback = { url, status };
  }
  return fallback || { url: urls[0], status: 0 };
}

/* `--list` (`make style-ui|style-minimal|style-contrast LIST=1`): qué mediría y dónde, sin abrir un navegador ni
 * preguntarle nada a nadie; y qué deja afuera, con el atributo que lo deja afuera. Sale 0. */
export function printList(check, measured, skipped = []) {
  console.log(`\n  ${check} mediría ${measured.length} app(s), de ${REGISTRY}:`);
  for (const app of measured) console.log(`      ${app.id.padEnd(16)} ${urlsOf(app).join('  ·  ') || '(sin URL)'}`);
  for (const [why, ids] of skipped) if (ids.length) console.log(`  · afuera por ${why}: ${ids.join(', ')}`);
  console.log();
}
