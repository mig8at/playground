/* LOS IMEI LISTOS PARA PROBAR EL CAMBIO DE EQUIPO EN LAB (2026-12-07). Lo corre `bin/candado qa ready|assign`.
 *
 * En lab el cambio de equipo libera el equipo ACTUAL del crédito, y la plataforma real sólo deja liberar uno «listo»
 * (Ready For Use, sin nada en cola). Los equipos de los créditos de lab casi nunca lo están, así que antes de mostrar el
 * cambio se le pone al crédito un virtual listo de Candado (`candado/qa-phones.json`, que junta «+ Buscar»).
 *
 *   ready                         los virtuales listos en la plataforma y si alguno ya es el equipo de un crédito
 *   assign <solicitud> [--imei X] muestra qué cambiaría; con --yes lo escribe (base compartida: pide
 *                                 I_KNOW_THIS_TOUCHES_SHARED_DEV=1 exportado a mano, F-53) y anota el IMEI en qa-phones.json
 *   otp <solicitud>               el código del último cambio pedido de esa solicitud: el backend lo guarda sólo como hash
 *                                 y lo manda al titular; en lab el messaging-service lo publica en Slack #qa-messages, y
 *                                 de ahí se lee (`bin/pg slack history`). Espera hasta 60 s a que llegue (2026-12-09)
 *
 * El estado de cada IMEI lo da Candado (`GET /api/qa/inventory?fresh=1`, el gateway QA consultando la plataforma real);
 * la base es la compartida de dev, qa, staging y lab (E2E_TARGET=qa). Nunca enrola, libera, bloquea ni desbloquea. */
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { TARGET, query, exec, close } from '../pkg/db.ts';

const QA_MESSAGES = 'C0BT3HERYGN';   // Slack #qa-messages: lo que la mensajería de dev, qa y lab «manda»
const ROOT = join(import.meta.dirname, '..', '..');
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
    if (cmd === 'otp') {
        const ureq = Number(args[1]);
        if (!Number.isInteger(ureq) || ureq <= 0) throw new Error('uso: bin/candado qa otp <solicitud>');
        const sw = (await query<{ id: number; status: string; new_imei: string; otp_phone: string; otp_sent_at: string | null }>(
            `SELECT id, status, new_imei, otp_phone, otp_sent_at FROM device_swaps WHERE user_request_id = ? ORDER BY id DESC LIMIT 1`, [ureq]))[0];
        if (!sw) throw new Error(`la solicitud ${ureq} no tiene ningún cambio pedido: pedilo en el backoffice («Cambiar equipo»)`);
        if (sw.status !== 'pending_otp') console.error(`(el último cambio, ${sw.id}, está en ${sw.status}: el código ya no sirve)`);
        const last4 = sw.new_imei.slice(-4), phone = String(sw.otp_phone || '').replace(/\D/g, '').slice(-7);
        const sentAt = sw.otp_sent_at ? new Date(sw.otp_sent_at.replace(' ', 'T') + 'Z').getTime() : 0;
        // La ventana sale de cuándo se mandó (con margen); un cambio ya cerrado no se espera.
        const since = `${Math.max(10, Math.ceil((Date.now() - (sentAt || Date.now())) / 60_000) + 5)}m`;
        const tries = sw.status === 'pending_otp' ? 20 : 1;
        for (let i = 0; i < tries; i++) {
            const out = execFileSync(join(ROOT, 'bin', 'pg'), ['slack', 'history', '--channel', QA_MESSAGES, '--since', since, '--grep', 'cambio de dispositivo', '--json'], { encoding: 'utf8' });
            const msgs = (JSON.parse(out || '[]') || []) as { ts: string; text: string }[];
            const hit = msgs
                .filter((m) => Number(m.ts) * 1000 >= sentAt - 120_000)
                .filter((m) => m.text.includes(`terminado en ${last4}`) || (phone && m.text.replace(/\D/g, '').includes(phone)))
                .map((m) => ({ ts: Number(m.ts), code: /código (\d{6})/.exec(m.text)?.[1] }))
                .filter((m) => m.code)
                .sort((a, b) => b.ts - a.ts)[0];
            if (hit) {
                if (json) console.log(JSON.stringify({ ureq, swap: sw.id, status: sw.status, code: hit.code }));
                else console.log(hit.code);
                return;
            }
            if (i === 0) console.error(`esperando el código del cambio ${sw.id} (IMEI nuevo terminado en ${last4}) en Slack #qa-messages…`);
            await new Promise((ok) => setTimeout(ok, 3000));
        }
        throw new Error(`no apareció en #qa-messages${tries > 1 ? ' en 60 s' : ''}: mirá el canal a mano (cambio ${sw.id}, IMEI nuevo terminado en ${last4})`);
    }
    throw new Error('uso: bin/candado qa ready [--json] · assign <solicitud> [--imei <listo>] [--yes] · otp <solicitud>');
}

main().catch((e) => { console.error('✗ ' + (e as Error).message); process.exitCode = 2; }).finally(() => close());
