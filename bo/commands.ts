// La tabla de comandos de bo, por sustantivo (merchant, branch, lender…) y verbo. Cada uno dice si escribe: en prod
// esos piden --yes-prod. Por ahora son todos de lectura, más `get` para explorar; los que escriben se suman de a uno.
import { must, type Client } from './client.ts';

export interface Ctx { json: boolean }
export interface Command { summary: string; usage: string; group: string; writes?: boolean; run: (c: Client, args: string[], ctx: Ctx) => Promise<void> }

const M = '/api/backoffice/merchants';
const print = (x: unknown) => console.log(JSON.stringify(x, null, 2));
const yes = (b: unknown) => (b ? 'sí' : 'no');

/** Una tabla de texto: columnas alineadas, sin bordes. */
function table(rows: Record<string, unknown>[], cols?: string[]) {
    if (rows.length === 0) { console.log('  (nada)'); return; }
    const keys = cols ?? Object.keys(rows[0]);
    const cell = (v: unknown) => (v === null || v === undefined ? '—' : String(v));
    const w = keys.map((k) => Math.min(48, Math.max(k.length, ...rows.map((r) => cell(r[k]).length))));
    const line = (vals: string[]) => '  ' + vals.map((v, i) => v.slice(0, w[i]).padEnd(w[i])).join('  ').trimEnd();
    console.log(line(keys));
    for (const r of rows) console.log(line(keys.map((k) => cell(r[k]))));
}

/** El comercio por id, o por texto si es uno solo (nombre, slug). */
async function merchantId(c: Client, ref: string | undefined): Promise<number> {
    if (!ref) throw new Error('falta el comercio: un id o un nombre');
    if (/^\d+$/.test(ref)) return Number(ref);
    const q = new URLSearchParams({ q: ref, perPage: '10', page: '1' });
    const list: any[] = (await must(c, 'GET', `${M}?${q}`))?.merchants ?? [];
    const exact = list.find((m) => m.name.toLowerCase() === ref.toLowerCase() || m.slug === ref) ?? (list.length === 1 ? list[0] : null);
    if (!exact) throw new Error(`«${ref}» no es un comercio único (${list.length}: ${list.slice(0, 6).map((m) => `${m.id} ${m.name}`).join(' · ') || 'ninguno'})`);
    return exact.id;
}

/** Lectura simple: con --json la respuesta, si no la vista. */
const read = (path: (id: number, rest: string[]) => string, view: (d: any) => void) =>
    async (c: Client, [ref, ...rest]: string[], { json }: Ctx) => {
        const d = await must(c, 'GET', path(await merchantId(c, ref), rest));
        json ? print(d) : view(d);
    };

export const COMMANDS: Record<string, Command> = {
    // ── comercios ────────────────────────────────────────────────────────────────────────────────────────
    'merchant list': {
        group: 'Comercios', usage: 'bo merchant list [texto]', summary: 'buscar comercios por nombre (los 25 primeros)',
        run: async (c, [q], { json }) => {
            const p = new URLSearchParams({ perPage: '25', page: '1', ...(q ? { q } : {}) });
            const d = await must(c, 'GET', `${M}?${p}`);
            if (json) return print(d);
            table((d.merchants ?? []).map((m: any) => ({ id: m.id, nombre: m.name, país: m.country, industria: m.industry, activo: yes(m.active), pdv: m.branchCount, entidades: m.lenderCount, sinIntegración: m.missingIntegrations || '' })));
        },
    },
    'merchant show': {
        group: 'Comercios', usage: 'bo merchant show <comercio>', summary: 'la ficha: país, NIT, tenant, contadores y los flags prendidos',
        run: read((id) => `${M}/${id}`, ({ merchant: m }) => {
            const cl = m.classification ?? {};
            console.log(`  ${m.id} · ${m.name} (${m.slug}) · ${m.active ? 'activo' : 'INACTIVO'}`);
            console.log(`  ${cl.country?.name ?? '—'} · ${cl.industry?.name ?? '—'} · ${cl.type?.name ?? '—'} · NIT ${m.taxIdFormatted ?? '—'}`);
            console.log(`  tenant de bloqueo: ${m.trustonicTenantKey ? 'puesta' : 'sin poner'} · logo: ${m.logoUrl ? 'sí' : 'no'}`);
            const k = m.counters ?? {};
            console.log(`  ${k.branches} pdv (${k.ecommerceBranches} ecommerce) · ${k.lenders} entidades · ${k.users} usuarios · ${k.applications} solicitudes · ${k.missingIntegrations} sin integración`);
            const on = (m.flowFlags ?? []).filter((f: any) => f.value).map((f: any) => f.label);
            console.log(`  flags prendidos: ${on.join(' · ') || 'ninguno'}`);
        }),
    },
    'merchant health': {
        group: 'Comercios', usage: 'bo merchant health <comercio>', summary: 'qué le falta configurar (la salud de la ficha)',
        run: read((id) => `${M}/${id}/health`, (d) => {
            console.log(`  ${d.headline} · ${d.passing}/${d.total} en orden`);
            for (const r of d.rules ?? []) console.log(`  ✗ ${r.title} — ${r.what}${r.branches?.length ? ` (${r.branches.length} pdv)` : ''}`);
        }),
    },
    'merchant flags': {
        group: 'Comercios', usage: 'bo merchant flags <comercio>', summary: 'todos los flags con su valor, por categoría',
        run: read((id) => `${M}/${id}`, ({ merchant: m }) => {
            table((m.flowFlags ?? []).map((f: any) => ({ clave: f.key, flag: f.label, categoría: f.category, valor: f.value ? 'SÍ' : 'no', bloqueado: f.locked ? (f.lockReason ?? 'sí') : '' })));
        }),
    },
    // ── puntos de venta ──────────────────────────────────────────────────────────────────────────────────
    'branch list': {
        group: 'Puntos de venta', usage: 'bo branch list <comercio>', summary: 'los puntos de venta: hash, ciudad, entidades prendidas',
        run: read((id) => `${M}/${id}/branches`, (d) => {
            table((d.branches ?? []).map((b: any) => ({ id: b.id, nombre: b.name, hash: b.hash, ciudad: b.city, activo: yes(b.active), entidades: b.lendersOn, frontNuevo: yes(b.newScreens) })));
        }),
    },
    // ── entidades del comercio ───────────────────────────────────────────────────────────────────────────
    'lender list': {
        group: 'Entidades', usage: 'bo lender list <comercio>', summary: 'las entidades del comercio: tipo, en cuántos pdv, credencial',
        run: read((id) => `${M}/${id}/lenders`, (d) => {
            table((d.lenders ?? []).map((l: any) => ({ id: l.lenderId, entidad: l.lenderName, rt: l.responseType, activa: yes(l.active), global: yes(l.globallyActive), pdv: `${l.branchesOn}/${l.branchesTotal}`, credencial: l.credential?.state ?? l.credential?.status ?? '—' })));
        }),
    },
    'lender available': {
        group: 'Entidades', usage: 'bo lender available <comercio>', summary: 'las entidades que se le pueden agregar',
        run: read((id) => `${M}/${id}/lenders/available`, (d) => {
            const list = Array.isArray(d) ? d : d.lenders ?? d.available ?? [];
            table(list.map((l: any) => ({ id: l.id ?? l.lenderId, entidad: l.name ?? l.lenderName, rt: l.responseType ?? l.response_type, país: l.country ?? '' })));
        }),
    },
    'activation list': {
        group: 'Entidades', usage: 'bo activation list <comercio>', summary: 'la matriz entidad × punto de venta: prendida o qué le falta',
        run: read((id) => `${M}/${id}/activations`, ({ activations: a }) => {
            const branch = new Map((a.branches ?? []).map((b: any) => [b.id, b.name]));
            const lender = new Map((a.lenders ?? []).map((l: any) => [l.id, l.name]));
            table((a.cells ?? []).map((x: any) => ({ entidad: `${x.lenderId} ${lender.get(x.lenderId) ?? ''}`, pdv: `${x.branchId} ${branch.get(x.branchId) ?? ''}`, prendida: x.on ? 'SÍ' : 'no', sePuede: yes(x.canEnable), falta: (x.missing ?? []).join(', ') || x.reason || '' })));
        }),
    },
    // ── usuarios ─────────────────────────────────────────────────────────────────────────────────────────
    'user list': {
        group: 'Usuarios', usage: 'bo user list <comercio>', summary: 'los usuarios corporativos: perfil, pdv, si tienen acceso (Cognito)',
        run: read((id) => `${M}/${id}/corporate-users`, (d) => {
            table((d.users ?? []).map((u: any) => ({ id: u.id, nombre: u.fullName, correo: u.email, perfil: u.profile, pdv: u.branch ?? '', activo: yes(u.active), prueba: u.isTest ? 'sí' : '', acceso: u.cognito?.hasCognitoId ? 'sí' : 'no' })));
        }),
    },
    'test-advisor show': {
        group: 'Usuarios', usage: 'bo test-advisor show <comercio>', summary: 'el asesor de prueba: correo, sus dos pdv, si la clave es la compartida',
        run: read((id) => `${M}/${id}/test-advisor`, ({ testAdvisor: t }) => {
            if (!t?.exists) return console.log('  el comercio no tiene asesor de prueba (bo test-advisor create, cuando exista)');
            console.log(`  ${t.email} · acceso en Cognito: ${yes(t.cognito)} · clave ${t.passwordShared ? 'COMPARTIDA del ambiente (no se muestra)' : 'propia'}`);
            console.log(`  pdv físico ${t.branchName} (hash ${t.branchHash}) · ecommerce ${t.ecommerceBranchName ?? 'sin crear'}${t.ecommerceHash ? ` (hash ${t.ecommerceHash})` : ''}`);
        }),
    },
    // ── extras ───────────────────────────────────────────────────────────────────────────────────────────
    'extras show': {
        group: 'Extras', usage: 'bo extras show <comercio>', summary: 'las tarjetas de Extras (bloqueo de equipos, tenant…) y si están prendidas',
        run: read((id) => `${M}/${id}/extras`, (d) => {
            table((d.cards ?? []).map((x: any) => ({ clave: x.key, extra: x.title, prendido: x.enabled ? 'SÍ' : 'no', bloqueado: x.locked ? (x.lockedReason ?? 'sí') : '' })));
        }),
    },
    // ── crudo ────────────────────────────────────────────────────────────────────────────────────────────
    get: {
        group: 'Crudo', usage: 'bo get <ruta>', summary: 'GET a cualquier ruta (/api/backoffice/… o /backoffice/merchant-api-service/…), en JSON',
        run: async (c, [p]) => { if (!p) throw new Error('uso: bo get <ruta>'); print(await must(c, 'GET', p)); },
    },
};

const groups = [...new Set(Object.values(COMMANDS).map((x) => x.group))];
export const HELP = `bo — el backoffice de Creditop por consola, con tu sesión

  bin/bo connect [--env dev|prod]      toma la sesión de tu Chrome (por Jarvis) y la guarda en el Llavero
${groups.map((g) => `\n  ${g}\n` + Object.values(COMMANDS).filter((x) => x.group === g).map((v) => `    ${v.usage.padEnd(36)}${v.summary}`).join('\n')).join('\n')}

  <comercio> es el id o el nombre (si da uno solo).
  --env dev (por defecto) · prod       dev es la base compartida de dev, qa y staging
  --json                               la respuesta tal cual, para un agente
`;
