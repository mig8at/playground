/* LOS IMEI LISTOS PARA PROBAR EL CAMBIO DE EQUIPO EN LAB (2026-12-07). Lo corre `bin/candado qa ready|assign`.
 *
 * En lab el cambio de equipo libera el equipo ACTUAL del crédito, y la plataforma real sólo deja liberar uno «listo»
 * (Ready For Use, sin nada en cola). Los equipos de los créditos de lab casi nunca lo están, así que antes de mostrar el
 * cambio se le pone al crédito un virtual listo de Candado (`candado/qa-phones.json`, que junta «+ Buscar»).
 *
 *   ready                         los virtuales listos en la plataforma y si alguno ya es el equipo de un crédito
 *   assign <solicitud> [--imei X] muestra qué cambiaría; con --yes lo escribe (base compartida: pide
 *                                 I_KNOW_THIS_TOUCHES_SHARED_DEV=1 exportado a mano, F-53) y anota el IMEI en qa-phones.json
 *
 * El estado de cada IMEI lo da Candado (`GET /api/qa/inventory?fresh=1`, el gateway QA consultando la plataforma real);
 * la base es la compartida de dev, qa, staging y lab (E2E_TARGET=qa). Nunca enrola, libera, bloquea ni desbloquea. */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { TARGET, query, exec, close } from '../pkg/db.ts';

const CANDADO = process.env.CANDADO_URL || 'http://127.0.0.1:5273';
const PHONES = join(import.meta.dirname, '..', '..', 'candado', 'qa-phones.json');
const args = process.argv.slice(2);
const flag = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const json = args.includes('--json');

type Item = { imei: string; name: string; virtual: boolean; kind: string; credit?: string };

async function inventory(): Promise<Item[]> {
    const r = await fetch(`${CANDADO}/api/qa/inventory?fresh=1`).catch(() => null);
    if (!r?.ok) throw new Error(`Candado no contesta en ${CANDADO}: levantalo (make candado) y el gateway QA (make candado-qa)`);
    const items = ((await r.json()) as { items: Item[] }).items;
    if (items.length && items.every((i) => i.kind === 'unknown')) throw new Error('el gateway QA no contesta: make candado-qa');
    return items;
}

/** Los virtuales listos, con el crédito que ya los usa en la base (si alguno). */
async function ready(): Promise<{ imei: string; name: string; ureq: number | null }[]> {
    const list = (await inventory()).filter((i) => i.virtual && i.kind === 'ready');
    if (!list.length) return [];
    const used = await query<{ imei: string; ureq: number }>(
        `SELECT imei, user_request_id AS ureq FROM user_request_products WHERE imei IN (${list.map(() => '?').join(',')})`, list.map((i) => i.imei));
    const by = new Map(used.map((u) => [u.imei, u.ureq]));
    return list.map((i) => ({ imei: i.imei, name: i.name, ureq: by.get(i.imei) ?? null }));
}

async function main() {
    if (TARGET !== 'qa') throw new Error(`corre contra la base compartida de lab: E2E_TARGET=qa (vino ${TARGET})`);
    const cmd = args[0];
    if (cmd === 'ready') {
        const rows = await ready();
        if (json) { console.log(JSON.stringify(rows, null, 2)); return; }
        const free = rows.filter((r) => !r.ureq);
        console.log(`${free.length} listos libres · ${rows.length - free.length} ya son el equipo de un crédito`);
        for (const r of rows) console.log(`  ${r.imei}  ${r.name.padEnd(34)} ${r.ureq ? `equipo de la solicitud ${r.ureq}` : 'libre'}`);
        if (!free.length) console.log('Sin listos libres: «+ Buscar» en Candado (o bin/candado qa hunt --yes) busca más.');
        return;
    }
    if (cmd === 'assign') {
        const ureq = Number(args[1]);
        if (!Number.isInteger(ureq) || ureq <= 0) throw new Error('uso: bin/candado qa assign <solicitud> [--imei <listo>] [--yes]');
        const rows = await query<{ id: number; imei: string; allied_id: number; name: string; tenant: number; status: number }>(
            `SELECT p.id, p.imei, ur.allied_id, a.name, a.trustonic_tenant_key IS NOT NULL AS tenant, ur.user_request_status_id AS status
               FROM user_request_products p JOIN user_requests ur ON ur.id = p.user_request_id JOIN allieds a ON a.id = ur.allied_id
              WHERE p.user_request_id = ? AND p.imei IS NOT NULL AND p.imei <> ''`, [ureq]);
        if (rows.length !== 1) throw new Error(`la solicitud ${ureq} tiene ${rows.length} productos con IMEI: tiene que ser uno`);
        const p = rows[0];
        if (!p.tenant) throw new Error(`el comercio ${p.allied_id} (${p.name}) no tiene tenant de Trustonic: el cambio de equipo no corre ahí`);
        const pend = await query<{ id: number; status: string }>(
            `SELECT id, status FROM device_swaps WHERE user_request_id = ? AND status NOT IN ('completed','failed') ORDER BY id DESC LIMIT 1`, [ureq]).catch(() => []);
        if (pend.length) throw new Error(`la solicitud ${ureq} tiene un cambio sin cerrar (device_swaps ${pend[0].id}, ${pend[0].status}): reintentalo o cerralo antes`);
        const list = await ready();
        if (list.some((r) => r.imei === p.imei)) { console.log(`La solicitud ${ureq} ya tiene un equipo listo: ${p.imei}. No hace falta cambiar nada.`); return; }
        const want = flag('--imei');
        const pick = want ? list.find((r) => r.imei === want) : list.find((r) => !r.ureq);
        if (!pick) throw new Error(want ? `${want} no es un virtual listo de Candado (bin/candado qa ready)` : 'no hay listos libres: bin/candado qa hunt --yes');
        if (pick.ureq) throw new Error(`${pick.imei} ya es el equipo de la solicitud ${pick.ureq}`);
        const sql = `UPDATE user_request_products SET imei = '${pick.imei}' WHERE id = ${p.id} AND user_request_id = ${ureq} AND imei = '${p.imei}'`;
        console.log(`Solicitud ${ureq} · ${p.name} (${p.allied_id}) · estado ${p.status}`);
        console.log(`  equipo actual ${p.imei} → ${pick.imei} (${pick.name}, listo)`);
        console.log(`  ${sql}`);
        if (!args.includes('--yes')) { console.log('Sólo lo mostré. Escribe en la base COMPARTIDA: repetí con --yes (y I_KNOW_THIS_TOUCHES_SHARED_DEV=1).'); return; }
        const res = await exec('UPDATE user_request_products SET imei = ? WHERE id = ? AND user_request_id = ? AND imei = ?', [pick.imei, p.id, ureq, p.imei]);
        if (res.affectedRows !== 1) throw new Error(`no cambió (filas: ${res.affectedRows}): ¿alguien tocó la solicitud mientras tanto?`);
        // Que Candado sepa de quién es ese virtual (lo muestra en la tarjeta).
        const doc = JSON.parse(readFileSync(PHONES, 'utf8'));
        const ph = doc.phones.find((x: { imei: string }) => x.imei === pick.imei);
        if (ph) { ph.credit = `lab: equipo de la solicitud ${ureq} desde ${new Date().toISOString().slice(0, 10)} (antes ${p.imei})`; writeFileSync(PHONES, JSON.stringify(doc, null, 2) + '\n'); }
        console.log(`✓ hecho. Ahora: Cockpit → Harness → Backoffice, «lab», «Cambio de equipo por garantía» con comercio ${p.allied_id} y crédito ${ureq}.`);
        return;
    }
    throw new Error('uso: bin/candado qa ready [--json] · bin/candado qa assign <solicitud> [--imei <listo>] [--yes]');
}

main().catch((e) => { console.error('✗ ' + (e as Error).message); process.exitCode = 2; }).finally(() => close());
