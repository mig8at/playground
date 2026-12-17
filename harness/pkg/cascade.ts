/**
 * LA CASCADA DE LAS CENTRALES DE UNA SOLICITUD (`/api/ext/cascade`, la pestaña «Cascada» de Probeta): qué contestó cada
 * central —Ágil Data, Mareigua, TusDatos, Experian—, quién contestó de verdad (el lambda de mocks, el proveedor o el
 * fixture) y de qué central salió el ingreso. Sólo lectura, por `bin/pg`.
 *
 * - Lo que contestó: `risk_central_user_data` del cliente (`additional_info`, que no va cifrado; la respuesta entera de
 *   TusDatos sí, y para ésa sólo se dice que se consultó).
 * - Quién contestó: las marcas `risk_central.source` que deja cada Action de `app/Actions/RiskCentrals` en Loki. Si el
 *   lambda falla, el backend sigue con el fixture SIN avisar (F-139): eso es lo que esta lectura destapa. Se busca por
 *   ventana de tiempo (la de las filas): en un ambiente compartido otra prueba en el mismo minuto puede mezclarse, y si
 *   una central dejó dos marcas distintas se dice.
 * - El ingreso: como `IncomeFieldsConstants::FORMAL_INCOME_SOURCES` de legacy-backend, la primera de Ágil Data,
 *   Mareigua y Quanto con un monto real (> 0) en `user_summaries`, y los campos 87 (total) y 234 (formal).
 */
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { bureauSourceOf } from './loki.ts';

const PG = fileURLToPath(new URL('../../bin/pg', import.meta.url));
const MY_TOOLS = fileURLToPath(new URL('../../', import.meta.url));

function pg(args: string[]): Promise<any> {
    return new Promise((ok, fail) => {
        execFile(PG, args, { cwd: MY_TOOLS, timeout: 60_000, maxBuffer: 32 * 1024 * 1024 }, (err, stdout, stderr) => {
            if (err) return fail(new Error(String(stderr || err.message).trim().split('\n').pop() || 'bin/pg no contestó'));
            try { ok(JSON.parse(stdout)); } catch { fail(new Error('bin/pg no devolvió JSON')); }
        });
    });
}
const sql = async (target: string, query: string): Promise<any[]> => { const j = await pg(['sql', '--target', target, '--json', '--query', query]); return j.rows ?? j; };

export const CASCADE = ['agildata', 'mareigua', 'tusdatos', 'experian'] as const;
export type CascadeCentral = typeof CASCADE[number];
const CENTRAL_OF: Record<number, CascadeCentral> = { 3: 'agildata', 6: 'mareigua', 4: 'tusdatos', 2: 'tusdatos', 1: 'experian', 9: 'experian', 8: 'experian' };

const money = (n: unknown) => '$ ' + Math.round(Number(n) || 0).toLocaleString('es-CO');
const json = (v: unknown) => { if (v == null) return null; if (typeof v === 'object') return v; try { return JSON.parse(String(v)); } catch { return null; } };

/** Lo que dijo una central, en una línea, y si trajo información. */
function summarize(central: CascadeCentral, row: any): { info: boolean; text: string } {
    const a: any = json(row.additional_info);
    if (central === 'agildata') {
        if (!a) return Number(row.data_len) > 0 ? { info: true, text: 'respuesta guardada cifrada, sin resumen (así la deja el camino real): el ingreso, abajo' } : { info: false, text: 'sin respuesta guardada' };
        if (!['01', '21'].includes(String(a.codRespuesta))) return { info: false, text: `sin información (codRespuesta ${a.codRespuesta})` };
        const job = a.respuesta?.detalladoEmpleos?.[0];
        const selfEmployed = job?.nombreEmpleador && job.nombreEmpleador === a.respuesta?.datosBasicos?.nombre;
        return { info: true, text: `${a.respuesta?.datosBasicos?.nombre ?? '¿?'} · ${money(job?.pagos?.[0]?.ibc)} · ${selfEmployed ? 'independiente' : 'empleado'} · ${job?.pagos?.length ?? 0} meses` };
    }
    if (central === 'mareigua') {
        if (!a) return Number(row.data_len) > 0 ? { info: true, text: 'respuesta guardada cifrada, sin resumen (así la deja el camino real): el ingreso, abajo' } : { info: false, text: 'sin respuesta guardada' };
        if (Number(a.respuesta_id) !== 4) return { info: false, text: `sin información (respuesta_id ${a.respuesta_id})` };
        const ap = a.aportantes?.[0];
        return { info: true, text: `${[a.primer_nombre_persona_natural, a.primer_apellido_persona_natural].filter(Boolean).join(' ')} · ${money(ap?.media_ingresos)} · ${ap?.resultado_pagos?.length ?? 0} meses` };
    }
    if (central === 'experian') {
        const neg = a?.negativeAccounts?.total;
        return { info: row.score != null, text: `${row.central_name} · score ${row.score == null ? 'sin score' : Math.round(Number(row.score))}${neg != null ? ` · ${neg} cuentas negativas` : ''}` };
    }
    return { info: Number(row.data_len) > 0, text: `${row.central_name} · consultada (la respuesta va cifrada: pestaña Base)` };
}

/** La hora de la base, a milisegundos UTC. La compartida guarda la de Colombia sin zona (el conector le pone «Z»); la
 *  LOCAL guarda UTC (medido el 2026-11-27: filas a las 20:00 a las 15:00 de Bogotá). Leída como Colombia, la ventana de
 *  Loki quedaba 5 h corrida en local y ninguna central decía quién contestó. */
const colToUtc = (v: unknown, target: string) => new Date(String(v).replace(/Z$|\s\+0000 UTC$/, '').replace(' ', 'T') + (target === 'local' ? 'Z' : '-05:00')).getTime();

export async function requestCascade(target: string, ureq: number) {
    const [req] = await sql(target, `SELECT r.id, r.user_id, r.user_request_status_id, r.created_at, b.hash FROM user_requests r LEFT JOIN allied_branches b ON b.id = r.allied_branch_id WHERE r.id = ${ureq}`);
    if (!req) throw new Error(`no existe la solicitud ${ureq} en ${target}`);
    const uid = Number(req.user_id);
    const [rows, summaries, fields] = await Promise.all([
        sql(target, `SELECT d.id, d.risk_central_id, rc.name AS central_name, d.score, d.additional_info, LENGTH(d.data) AS data_len, d.created_at, d.updated_at
            FROM risk_central_user_data d LEFT JOIN risk_centrals rc ON rc.id = d.risk_central_id WHERE d.user_id = ${uid} ORDER BY d.id`),
        sql(target, `SELECT JSON_EXTRACT(agildata, '$.approximate_real_salary') AS agildata, JSON_EXTRACT(mareigua, '$.approximate_real_salary') AS mareigua,
            JSON_EXTRACT(quanto, '$.average_monthly_income') AS quanto FROM user_summaries WHERE user_id = ${uid} ORDER BY id DESC LIMIT 1`),
        sql(target, `SELECT field_id, value FROM user_field_values WHERE user_id = ${uid} AND field_id IN (87, 234) ORDER BY id`),
    ]);
    // Las filas son del CLIENTE, no de la solicitud: un cliente que vuelve trae las de una solicitud anterior, y el backend
    // las usa sin consultar de nuevo (medido el 2026-11-28 en qa: la 505361 reusó las de la 505354 del día antes y no llamó a
    // ninguna central, aunque el conmutador tenía pedidos). Cuentan como de ESTA solicitud las que se escribieron desde que se
    // creó (un minuto de margen); las otras se dicen aparte, con su fecha.
    const created = colToUtc(req.created_at, target);
    const isMine = (r: any) => colToUtc(r.updated_at, target) >= created - 60_000;
    const older = rows.filter((r: any) => !isMine(r));
    rows.splice(0, rows.length, ...rows.filter(isMine));
    // Las marcas de Loki en la ventana de las filas (un minuto de margen a cada lado).
    let sources: { central: string; source: string; ts: number }[] = [];
    // Lo que pidió el conmutador de centrales (`pkg/central-switch.ts`): «Risk central override applied», con la central y el modo.
    const overrides: { central: string; mode: string }[] = [];
    // Las llamadas a cada proveedor («Llamada saliente»: host y estado): dicen qué contestó el real, también cuando falló
    // y no dejó fila.
    const calls: { central: string; host: string; status: number | null; outcome: string; lambda: boolean; ts: number }[] = [];
    // La cuenta con la que salió cada central (Experian por producto: Acierta o Acierta+Quanto): la de una entidad de la
    // sucursal («using the account of a lender of the branch», con la credencial) o la de Creditop por configuración.
    const accounts: { central: CascadeCentral; product: string; credentialId: number | null; lenderId: number | null }[] = [];
    let lokiError = '';
    {
        // La ventana: la de las filas y, si una central real falló sin dejar fila, desde que se creó la solicitud.
        const times = [...rows.flatMap((r: any) => [colToUtc(r.created_at, target), colToUtc(r.updated_at, target)]), created].filter(Number.isFinite);
        if (!rows.length) times.push(created + 15 * 60_000);
        try {
            const j = await pg(['logs', '--target', target, '--json', '--limit', '300', '--start', new Date(Math.min(...times) - 60_000).toISOString(), '--end', new Date(Math.max(...times) + 60_000).toISOString(),
                '--query', '{service_name=~".+"} |~ "risk_central.source|Resolved response source|falling back to the local fixture|Risk central override applied|Llamada saliente|using the account of a lender|using the default account|getCredentials finished"']);
            for (const st of j.streams ?? []) for (const [ns, line] of st.values ?? []) {
                let msg = String(line), ctx: Record<string, unknown> = {};
                try { const o = JSON.parse(line); msg = String(o.message ?? line); ctx = o.context ?? {}; } catch { /* línea sin JSON */ }
                const m = /\{.*\}\s*$/.exec(msg); const tail = m ? (() => { try { return JSON.parse(m[0]); } catch { return {}; } })() : {};
                const get = (k: string) => ctx[k] ?? tail[k];
                if (/Risk central override applied/.test(msg)) {
                    const central = String(get('risk_central.name') ?? ''), mode = String(get('risk_central.override') ?? '');
                    // La marca trae el usuario: en un ambiente compartido, sólo la de este cliente.
                    const who = get('user.id');
                    if (central && mode && (who == null || Number(who) === uid)) overrides.push({ central, mode });
                    continue;
                }
                const accountMark = /(Experian|Mareigua): using the account of a lender|Mareigua: using the default account|Experian::getCredentials finished/.exec(msg);
                if (accountMark) {
                    // Sólo las de esta solicitud: en un ambiente compartido hay otras en la misma ventana.
                    if (Number(get('user_request.id')) !== ureq) continue;
                    const central: CascadeCentral = /^Experian/.test(accountMark[0]) ? 'experian' : 'mareigua';
                    const product = central === 'experian' ? String(get('risk_central.name') ?? '') : '';
                    const lenderId = get('credential.lender_id'), credentialId = get('credential.id');
                    // «getCredentials finished» repite lo que ya dijo «using the account…»: sólo cuenta si salió por config.
                    if (/getCredentials finished/.test(accountMark[0]) && get('credential.source') !== 'config') continue;
                    accounts.push({ central, product, credentialId: credentialId == null ? null : Number(credentialId), lenderId: lenderId == null ? null : Number(lenderId) });
                    continue;
                }
                if (/Llamada saliente/.test(msg)) {
                    const prov = String(get('saliente.proveedor') ?? '').toLowerCase(), route = String(get('saliente.ruta') ?? '').toLowerCase();
                    // El proveedor se reconoce por su nombre o por la ruta: el host de varias es Mimic (`mimic.creditop.com`,
                    // `/<espacio>/<central>/…`, desde 2026-12-15; antes el API Gateway del lambda, `…execute-api…/development/…`),
                    // y ahí el proveedor que se anota es el host. `lambda` quiere decir «el mock contestó», sea cual sea.
                    const central = (CASCADE as readonly string[]).find((c) => prov.includes(c) || route.includes(`/${c}/`));
                    const host = String(get('saliente.host') ?? '');
                    if (central) calls.push({ central, host, status: get('saliente.estado') == null ? null : Number(get('saliente.estado')),
                        outcome: String(get('saliente.desenlace') ?? ''), lambda: /(^|\.)mimic\.creditop\.com$/.test(host) || (/execute-api\.[a-z0-9-]+\.amazonaws\.com$/.test(host) && route.startsWith('/development/')),
                        ts: Number(String(ns).slice(0, 13)) });
                    continue;
                }
                const s = bureauSourceOf(msg, ctx);
                if (s.central !== '?') sources.push({ ...s, ts: Number(String(ns).slice(0, 13)) });
            }
        } catch (e) { lokiError = (e as Error).message; }
    }
    // El nombre de cada entidad dueña de una cuenta, para decir «la de Banco Finandina» y no un número.
    const lenderIds = [...new Set(accounts.map((a) => a.lenderId).filter((x): x is number => x != null))];
    const lenderName: Record<number, string> = {};
    if (lenderIds.length) for (const l of await sql(target, `SELECT id, name FROM lenders WHERE id IN (${lenderIds.join(',')})`)) lenderName[Number(l.id)] = String(l.name);
    const accountText = (a: typeof accounts[number]) => `${a.product ? `${a.product}: ` : ''}${a.lenderId != null
        ? `la de ${lenderName[a.lenderId] ?? `la entidad ${a.lenderId}`}${a.credentialId != null ? ` (credencial ${a.credentialId})` : ''}`
        : 'la de Creditop (configuración)'}`;
    const SOURCE_TEXT: Record<string, string> = { lambda: 'Mimic (el mock de centrales)', real: 'el proveedor real', real_experian: 'el proveedor real', fixture: 'el fixture (mock_rules)', fixture_fallback: 'el fixture: el lambda falló' };
    const centrals = CASCADE.map((c) => {
        const mine = rows.filter((r: any) => CENTRAL_OF[Number(r.risk_central_id)] === c);
        const marks = [...new Set(sources.filter((s) => s.central === c).map((s) => s.source))];
        const winningSource = marks.includes('fixture_fallback') ? 'fixture_fallback' : marks.find((m) => m !== '?' ) ?? null;
        return {
            central: c, consulted: mine.length > 0,
            answers: mine.map((r: any) => ({ central: r.central_name, at: r.updated_at, ...summarize(c, r) })),
            // Lo guardado de una solicitud anterior de este cliente, que el backend reusó sin consultar.
            reused: mine.length ? [] : older.filter((r: any) => CENTRAL_OF[Number(r.risk_central_id)] === c).map((r: any) => ({ central: r.central_name, at: r.updated_at, ...summarize(c, r) })),
            source: winningSource,
            // El backend marca «real» cuando sale por el host del proveedor; si ese host es el lambda (qa hoy, en Ágil Data,
            // Mareigua y Experian), contestó el mock.
            sourceText: winningSource?.startsWith('real') && calls.some((k) => k.central === c) && calls.filter((k) => k.central === c).every((k) => k.lambda)
                ? 'Mimic: en este ambiente el host «real» de esta central es el mock'
                : winningSource ? (SOURCE_TEXT[winningSource] ?? winningSource) : null,
            mixed: marks.filter((m) => m !== '?').length > 1,
            override: overrides.filter((o) => o.central === c).map((o) => o.mode).pop() ?? null,
            accounts: [...new Set(accounts.filter((a) => a.central === c).map(accountText))],
            calls: calls.filter((k) => k.central === c).sort((a, b) => a.ts - b.ts).map(({ host, status, outcome, lambda }) => ({ host, status, outcome, lambda })),
        };
    });
    const s = summaries[0] ?? {};
    const real = (v: unknown) => Number(v) > 0;
    const winner = (['agildata', 'mareigua', 'quanto'] as const).find((k) => real(s[k])) ?? null;
    const field = (id: number) => fields.filter((f: any) => Number(f.field_id) === id).pop()?.value ?? null;
    return {
        ureq, status: Number(req.user_request_status_id), hash: req.hash ?? null, centrals, lokiError,
        income: { source: winner, amount: winner ? Number(s[winner]) : null, bySource: { agildata: s.agildata ?? null, mareigua: s.mareigua ?? null, quanto: s.quanto ?? null },
            total: field(87), formal: field(234) },
    };
}

/** Si la sucursal consulta Experian (`bin/pg experian check`): «SIEMPRE», «NUNCA» o según periodicidad, con el motivo. */
export async function branchExperian(target: string, hash: string): Promise<{ verdict: string; why: string } | null> {
    if (!/^[0-9a-z]{4,16}$/i.test(hash)) return null;
    try { const j = await pg(['experian', 'check', '--target', target, '--hash', hash, '--json']); return { verdict: String(j.verdict ?? ''), why: String(j.why ?? '') }; }
    catch { return null; }
}
