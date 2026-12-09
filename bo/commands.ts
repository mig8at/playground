// La tabla de comandos de bo, por sustantivo (merchant, branch, lender…) y verbo. Cada uno dice si escribe: en prod
// esos piden --yes-prod. Por ahora son todos de lectura, más `get` para explorar; los que escriben se suman de a uno.
import { spawnSync } from 'node:child_process';
import { must, type Client } from './client.ts';

export interface Ctx { json: boolean }
export interface Command { summary: string; usage: string; group: string; writes?: boolean; run: (c: Client, args: string[], ctx: Ctx) => Promise<void> }

const M = '/api/backoffice/merchants';

// ── ayudas de los comandos que escriben ─────────────────────────────────────────────────────────────────────
const MS = '/backoffice/merchant-api-service';

/** Los flags `--clave valor` y los sueltos `--clave`, separados de los argumentos posicionales. */
function opts(args: string[]): { pos: string[]; o: Record<string, string | true> } {
    const pos: string[] = []; const o: Record<string, string | true> = {};
    for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a.startsWith('--')) {
            const k = a.slice(2); const v = args[i + 1];
            if (v !== undefined && !v.startsWith('--')) { o[k] = v; i++; } else o[k] = true;
        } else pos.push(a);
    }
    return { pos, o };
}
const str = (o: Record<string, string | true>, k: string) => (typeof o[k] === 'string' ? (o[k] as string) : undefined);
function need(o: Record<string, string | true>, k: string, usage: string): string {
    const v = str(o, k);
    if (!v) throw new Error(`falta --${k} · uso: ${usage}`);
    return v;
}

/** Con --dry muestra el pedido y no lo manda; si no, lo manda y devuelve `data`. */
async function send(c: Client, o: Record<string, string | true>, method: string, path: string, body?: unknown): Promise<any> {
    if (o.dry) {
        console.log(`  (--dry) ${method} ${c.origin}${path}`);
        if (body !== undefined) console.log(JSON.stringify(body, null, 2).replace(/^/gm, '  '));
        return null;
    }
    return must(c, method, path, body);
}

/** Un valor de catálogo por id o por nombre (sin tildes ni mayúsculas): exacto, o el único que lo contenga. */
function pick(list: { value: number; label: string }[], ref: string, what: string): number {
    const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    if (/^\d+$/.test(ref)) {
        const byId = list.find((x) => x.value === Number(ref));
        if (byId) return byId.value;
    }
    const exact = list.filter((x) => norm(x.label) === norm(ref));
    if (exact.length === 1) return exact[0].value;
    const near = exact.length > 1 ? exact : list.filter((x) => norm(x.label).includes(norm(ref)));
    if (near.length === 1) return near[0].value;
    const show = (l: typeof list) => l.slice(0, 12).map((x) => `${x.value} ${x.label}`).join(' · ') + (l.length > 12 ? ` · … (${l.length})` : '');
    if (near.length > 1) throw new Error(`«${ref}» coincide con varias (${what}): ${show(near)} · usá el id`);
    throw new Error(`no conozco ${what} «${ref}»${list.length <= 30 ? ` (hay: ${show(list)})` : ''}`);
}

/** El punto de venta de un comercio por id, hash o nombre. */
async function branchOf(c: Client, merchant: number, ref: string): Promise<any> {
    const list: any[] = (await must(c, 'GET', `${M}/${merchant}/branches`))?.branches ?? [];
    const hit = list.find((b) => String(b.id) === ref || b.hash === ref || b.name === ref);
    if (!hit) throw new Error(`el comercio ${merchant} no tiene el punto de venta «${ref}» (tiene: ${list.map((b) => `${b.id} ${b.name} #${b.hash}`).join(' · ')})`);
    return hit;
}

/** La entidad por id o por nombre, entre las del comercio o (con `available`) entre las que se le pueden agregar. */
async function lenderOf(c: Client, merchant: number, ref: string, available = false): Promise<{ id: number; name: string }> {
    const d = await must(c, 'GET', `${M}/${merchant}/lenders${available ? '/available' : ''}`);
    const raw: any[] = available ? (Array.isArray(d) ? d : d.lenders ?? d.available ?? []) : d.lenders ?? [];
    const list = raw.map((l) => ({ id: Number(l.id ?? l.lenderId), name: String(l.name ?? l.lenderName) }));
    const hit = /^\d+$/.test(ref) ? list.find((l) => l.id === Number(ref)) : list.filter((l) => l.name.toLowerCase() === ref.toLowerCase())[0];
    if (!hit) throw new Error(`«${ref}» no está entre las entidades ${available ? 'que se le pueden agregar a' : 'de'}l comercio ${merchant}${available ? '' : ' (bo lender add primero)'}`);
    return hit;
}

/** La clave que devuelve el servidor va al portapapeles, nunca a la pantalla. */
function clipboard(secret: string): boolean {
    const r = spawnSync('pbcopy', { input: secret });
    return r.status === 0;
}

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

    // ── nivel 2: el alta de un comercio de prueba ───────────────────────────────────────────────────────
    'merchant create': {
        group: 'Comercios', writes: true,
        usage: 'bo merchant create --name N --country C --industry I --type T --nit NIT [--description D] [--kam ID] [--dry]',
        summary: 'crea el comercio en merchant-api (sólo la fila: lo demás, con los otros comandos)',
        run: async (c, args, { json }) => {
            const { o } = opts(args);
            const usage = COMMANDS['merchant create'].usage;
            const f = (await must(c, 'GET', `${M}/filter-options`)).filterOptions;
            const countryId = pick(f.countries, need(o, 'country', usage), 'el país');
            const body: Record<string, unknown> = {
                name: need(o, 'name', usage).trim(),
                description: (str(o, 'description') ?? '').trim(),
                tax_id: need(o, 'nit', usage).split('-')[0].replace(/\D/g, ''),
                country_id: countryId,
                type_id: pick(f.types, need(o, 'type', usage), 'el tamaño'),
                industry_id: pick(f.industries, need(o, 'industry', usage), 'la industria'),
                category_id: 1, // la que manda la pantalla (DEFAULT_CATEGORY_ID)
                kam_id: str(o, 'kam') ? Number(str(o, 'kam')) : null,
            };
            const d = await send(c, o, 'POST', `${MS}/v1/merchants`, body);
            if (!d) return;
            if (json) return print(d);
            console.log(`  ✓ comercio ${d.id ?? ''} «${d.name ?? body.name}» creado${d.slug ? ` (${d.slug})` : ''}`);
            console.log(`  sigue: bo branch create ${d.id} … · bo lender add ${d.id} <entidad> · bo test-advisor create ${d.id}`);
        },
    },
    'branch create': {
        group: 'Puntos de venta', writes: true,
        usage: 'bo branch create <comercio> --name N --whatsapp +57… [--type physical|assisted_sale|both] [--city C --address A] [--phone +57…] [--storefront] [--dry]',
        summary: 'crea un punto de venta en merchant-api y lo siembra con las entidades del comercio, como la pantalla',
        run: async (c, [ref, ...rest], { json }) => {
            const id = await merchantId(c, ref);
            const { o } = opts(rest);
            const usage = COMMANDS['branch create'].usage;
            const type = str(o, 'type') ?? 'physical';
            if (!['physical', 'assisted_sale', 'both'].includes(type)) throw new Error(`--type es physical, assisted_sale o both · uso: ${usage}`);
            const somewhere = type !== 'assisted_sale' && !o.storefront;
            const body: Record<string, unknown> = {
                kind: o.storefront ? 'storefront' : 'physical',
                name: need(o, 'name', usage).trim(),
                whatsapp_number: need(o, 'whatsapp', usage).trim(),
                point_of_sale_type: type,
                city_id: null,
            };
            if (str(o, 'phone')) body.public_phone = str(o, 'phone');
            if (somewhere) {
                const cityRef = need(o, 'city', usage);
                const cities: any[] = (await must(c, 'GET', `${MS}/v1/merchants/${id}/cities`))?.cities ?? [];
                body.city_id = pick(cities.map((x) => ({ value: x.id, label: x.name })), cityRef, 'la ciudad');
                body.address = need(o, 'address', usage).trim();
            }
            const d = await send(c, o, 'POST', `${MS}/v1/merchants/${id}/branches`, body);
            if (!d) return console.log(`  (--dry) y después POST ${M}/${id}/branches/<id nuevo>/seed`);
            // La sede nueva hereda las entidades activas del comercio y su base (idempotente): la pantalla lo hace igual.
            const seed = await c.call('POST', `${M}/${id}/branches/${d.id}/seed`, {});
            if (json) return print({ branch: d, seeded: seed.ok });
            console.log(`  ✓ punto de venta ${d.id} «${d.name ?? body.name}» creado${d.hash ? ` (hash ${d.hash})` : ''} · sembrado: ${seed.ok ? 'sí' : `NO (${seed.status}): corré bo get o reintentá la siembra`}`);
        },
    },
    'lender add': {
        group: 'Entidades', writes: true,
        usage: 'bo lender add <comercio> <entidad> [--mode manual|automatic] [--iva 19] [--admin-pct 0] [--admin-fixed 0] [--with-credential] [--dry]',
        summary: 'agrega una entidad al comercio, con costos en cero salvo el IVA',
        run: async (c, [ref, lref, ...rest], { json }) => {
            const id = await merchantId(c, ref);
            if (!lref) throw new Error(`falta la entidad · uso: ${COMMANDS['lender add'].usage}`);
            const { o } = opts(rest);
            const lender = await lenderOf(c, id, lref, true);
            const mode = str(o, 'mode') ?? 'manual';
            if (!['manual', 'automatic'].includes(mode)) throw new Error('--mode es manual o automatic');
            const body: Record<string, unknown> = {
                lenderId: lender.id,
                activationMode: mode,
                costs: {
                    administrative_costs_percentage: Number(str(o, 'admin-pct') ?? 0),
                    administrative_fixed_value: Number(str(o, 'admin-fixed') ?? 0),
                    iva: Number(str(o, 'iva') ?? 19),
                },
            };
            if (o['with-credential']) body.withCredential = true;
            const d = await send(c, o, 'POST', `${M}/${id}/lenders`, body);
            if (!d) return;
            if (json) return print(d);
            console.log(`  ✓ ${lender.id} ${lender.name} agregada al comercio ${id} · sigue: bo activation set ${id} ${lender.id} <pdv|all> on`);
        },
    },
    'activation set': {
        group: 'Entidades', writes: true,
        usage: 'bo activation set <comercio> <entidad> <pdv…|all> on|off [--dry]',
        summary: 'prende o apaga una entidad en uno, varios o todos los puntos de venta',
        run: async (c, [ref, lref, ...rest], { json }) => {
            const id = await merchantId(c, ref);
            const { pos, o } = opts(rest);
            const state = pos.pop();
            if (!lref || !state || !['on', 'off'].includes(state) || pos.length === 0) throw new Error(`uso: ${COMMANDS['activation set'].usage}`);
            const lender = await lenderOf(c, id, lref);
            const branchIds = pos.length === 1 && pos[0] === 'all'
                ? ((await must(c, 'GET', `${M}/${id}/branches`))?.branches ?? []).map((b: any) => b.id)
                : await Promise.all(pos.map(async (b) => (await branchOf(c, id, b)).id));
            const body = { [state === 'on' ? 'enable' : 'disable']: [{ lenderId: lender.id, branchIds }] };
            const d = await send(c, o, 'PUT', `${M}/${id}/activations`, body);
            if (!d) return;
            if (json) return print(d);
            console.log(`  ✓ ${lender.name} ${state === 'on' ? 'prendida' : 'apagada'} en ${branchIds.join(', ')}`);
            const r = d.result ?? {};
            for (const k of ['skipped', 'rejected', 'failed', 'blocked']) if (Array.isArray(r[k]) && r[k].length) console.log(`  ⚠ ${k}: ${JSON.stringify(r[k]).slice(0, 300)}`);
        },
    },
    'flag set': {
        group: 'Comercios', writes: true,
        usage: 'bo flag set <comercio> <clave> on|off [--dry]',
        summary: 'prende o apaga un flag del comercio (las claves: bo merchant flags)',
        run: async (c, [ref, key, state, ...rest], { json }) => {
            const id = await merchantId(c, ref);
            const { o } = opts(rest);
            if (!key || !state || !['on', 'off'].includes(state)) throw new Error(`uso: ${COMMANDS['flag set'].usage}`);
            const flags: any[] = (await must(c, 'GET', `${M}/${id}`)).merchant.flowFlags ?? [];
            const f = flags.find((x) => x.key === key);
            if (!f) throw new Error(`el comercio no tiene el flag «${key}» (hay: ${flags.map((x) => x.key).join(' · ')})`);
            if (f.locked) throw new Error(`«${f.label}» está bloqueado: ${f.lockReason ?? 'sin motivo'}`);
            if (f.value === (state === 'on')) return console.log(`  «${f.label}» ya está ${state === 'on' ? 'prendido' : 'apagado'}: no hay nada que cambiar`);
            const d = await send(c, o, 'PUT', `${M}/${id}`, { flowFlags: { [key]: state === 'on' } });
            if (!d) return;
            if (json) return print(d);
            console.log(`  ✓ «${f.label}» ${state === 'on' ? 'prendido' : 'apagado'} · ${state === 'on' ? f.whenOn : f.whenOff}`);
        },
    },
    'test-advisor create': {
        group: 'Usuarios', writes: true,
        usage: 'bo test-advisor create <comercio> [--dry]',
        summary: 'crea el asesor de prueba (c<hash>-fake) con sus pdv físico y ecommerce; una clave propia va al portapapeles',
        run: async (c, [ref, ...rest], { json }) => {
            const id = await merchantId(c, ref);
            const { o } = opts(rest);
            const d = await send(c, o, 'POST', `${M}/${id}/test-advisor`, {});
            if (!d) return;
            const t = d.testAdvisor ?? d;
            const secret = t.password; delete t.password;
            const token = t.ecommerceToken; delete t.ecommerceToken;
            if (json) return print(t);
            console.log(`  ✓ ${t.existed ? 'ya tenía' : 'creado el'} asesor de prueba ${t.email ?? ''} · pdv ${t.branchName ?? '—'}`);
            if (secret) console.log(`  la clave ${clipboard(secret) ? 'quedó en tu portapapeles' : 'no se pudo copiar'} (no se muestra)`);
            else if (t.passwordFixed) console.log('  la clave es la compartida del ambiente: no se muestra');
            if (token) console.log(`  el token de la sucursal ecommerce se muestra una sola vez y no se imprime acá: pedilo con «bo get ${M}/${id}/ecommerce/<pdv>/credential»`);
            for (const n of t.notes ?? []) console.log(`  · ${n}`);
        },
    },
    'test-advisor password': {
        group: 'Usuarios', writes: true,
        usage: 'bo test-advisor password <comercio> [--dry]',
        summary: 'una clave nueva para el asesor de prueba (al portapapeles; con la compartida, la vuelve a poner)',
        run: async (c, [ref, ...rest]) => {
            const id = await merchantId(c, ref);
            const { o } = opts(rest);
            const d = await send(c, o, 'POST', `${M}/${id}/test-advisor/password`, {});
            if (!d) return;
            const t = d.testAdvisor ?? d;
            if (t.password) console.log(`  ✓ clave nueva para ${t.email}: ${clipboard(t.password) ? 'quedó en tu portapapeles' : 'no se pudo copiar'} (no se muestra)`);
            else console.log(`  ${t.passwordFixed ? `✓ ${t.email} quedó con la clave compartida del ambiente (no se muestra)` : 'no hubo clave nueva'}`);
            for (const n of t.notes ?? []) console.log(`  · ${n}`);
        },
    },
    // ── crudo ────────────────────────────────────────────────────────────────────────────────────────────
    get: {
        group: 'Crudo', usage: 'bo get <ruta>', summary: 'GET a cualquier ruta (/api/backoffice/… o /backoffice/merchant-api-service/…), en JSON',
        run: async (c, [p]) => { if (!p) throw new Error('uso: bo get <ruta>'); print(await must(c, 'GET', p)); },
    },
};

const groups = [...new Set(Object.values(COMMANDS).map((x) => x.group))];
export const HELP = `bo — el backoffice de Creditop por consola, con tu sesión

  bin/bo connect [--env dev|prod|local] toma la sesión de tu Chrome (por Jarvis) y la guarda en el Llavero; en local sólo prueba que conteste
${groups.map((g) => `\n  ${g}\n` + Object.values(COMMANDS).filter((x) => x.group === g).map((v) => (v.usage.length > 35 ? `    ${v.usage}\n${' '.repeat(40)}${v.summary}` : `    ${v.usage.padEnd(36)}${v.summary}`)).join('\n')).join('\n')}

  <comercio> es el id o el nombre (si da uno solo).
  --env dev (por defecto) · prod · local   dev es la base compartida de dev, qa y staging; local, tu Mac (bo/CLAUDE.md)
  --json                               la respuesta tal cual, para un agente
  --dry                                en los que escriben: muestra el pedido y no lo manda
`;
