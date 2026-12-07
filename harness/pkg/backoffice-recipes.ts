/* LAS RECETAS DE BACKOFFICE (2026-12-07): hacer algo en el backoffice LOCAL (frontend-monorepo `apps/backoffice`, :5175)
 * como lo haría una persona, escrito en JSON y no en código. Cada receta es un archivo de `harness/backoffice/` con sus
 * parámetros y sus pasos; este módulo la valida y la corre sobre una página de Playwright. La corren dos caminos, con el
 * MISMO motor:
 *   - la consola: `make harness-backoffice RECIPE=<clave> P='--merchant 270 …'` (`dev/backoffice.ts`), Chromium sin
 *     ventana, una captura por paso;
 *   - el panel: la vista «Backoffice» de la barra abre la receta en una PC del editor y la corre ahí, a la vista.
 *
 * Los pasos (`do`), y lo que lleva cada uno; `{param}` y `{var}` se reemplazan en todo texto:
 *   login                                    el login local del backoffice (BACKOFFICE_LOCAL_LOGIN=1: cualquier correo)
 *   goto      path                           una ruta del backoffice
 *   fill      label|placeholder, value       escribe en un campo (por su rótulo o su placeholder, texto o /regex/)
 *   click     role+name | text               toca un botón o un texto (`text` con /regex/ si empieza y termina con /)
 *   wait      text | anyOf: [text…] | label | placeholder   espera a que aparezca (timeout en ms, por defecto 30 s)
 *   response  url, [then: paso], save        espera la respuesta de una URL (/regex/), opcionalmente disparada por `then`,
 *                                            y la guarda en una variable; `print` la muestra, `expect` la exige;
 *                                            con `settle` (ms) sigue escuchando y se queda con la ÚLTIMA (una revisión
 *                                            en dos tramos, como la del IMEI nuevo: créditos y después plataforma)
 *   otp       save                           el último código que el backend mandó al buzón de Candado (:5273), posterior
 *                                            al arranque de la receta o al código anterior
 *   stop      when: "inspect"                corta acá cuando la receta corre en modo inspección (no escribe)
 * Y en cualquiera: `if` / `unless` (un texto que tiene que estar o no a la vista para correr el paso), `optional` (si
 * falla, sigue), `note` (lo que dice la consola), `shot` (la captura con ese nombre).
 *
 * Corren en LOCAL y, las que dicen `"targets": [..., "lab"]`, en LAB (desde el 2026-12-07): el backoffice desplegado,
 * con la sesión de una persona (el panel la guarda la primera vez que entra) y la base compartida. Una receta que escribe se marca `writes: true`: el panel la confirma y la CLI la deja correr sólo con
 * `--yes` o en modo inspección. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page, Locator, Response } from '@playwright/test';

export const RECIPES_DIR = join(import.meta.dirname, '..', 'backoffice');
export const BACKOFFICE_URL = process.env.BACKOFFICE_URL || 'http://localhost:5175';
/** Los backoffice donde corre una receta. `local` entra solo (el atajo de staff); `lab` es el DESPLEGADO
 *  (backoffice.dev.creditop.com, cuyo API apunta a legacy-backend de lab): entra con Cognito, con la sesión de una
 *  persona que el panel guarda la primera vez, su base es la compartida y el código del cliente no pasa por Candado. */
export const BACKOFFICE_URLS: Record<string, string> = {
    local: BACKOFFICE_URL,
    lab: process.env.BACKOFFICE_LAB_URL || 'https://backoffice.dev.creditop.com',
};
export const CANDADO_URL = process.env.CANDADO_URL || 'http://127.0.0.1:5273';

export interface RecipeParam { key: string; label: string; default?: string; hint?: string; pattern?: string; generate?: 'imei' }
type Match = string;   // texto exacto, o /regex/ (con flags opcionales: /…/i)
export interface Step {
    do: 'login' | 'goto' | 'fill' | 'click' | 'wait' | 'response' | 'otp' | 'stop';
    note?: string; shot?: string; optional?: boolean; if?: Match; unless?: Match; timeout?: number;
    path?: string; label?: Match; placeholder?: Match; value?: string; role?: string; name?: Match; text?: Match;
    anyOf?: Match[]; url?: Match; then?: Step; save?: string; print?: Record<string, string>; settle?: number;
    expect?: { path: string; equals: string }; when?: 'inspect';
}
export interface Recipe {
    key: string; name: string; description: string; writes: boolean; targets: string[];
    params: RecipeParam[]; steps: Step[]; result?: { var: string; status: string; steps?: string; ok?: string; say?: string };
}

const STEP_KINDS = new Set(['login', 'goto', 'fill', 'click', 'wait', 'response', 'otp', 'stop']);
function checkStep(s: any, where: string, errors: string[]): void {
    if (!s || !STEP_KINDS.has(s.do)) { errors.push(`${where}: \`do\` tiene que ser uno de ${[...STEP_KINDS].join(', ')}`); return; }
    const need = (cond: boolean, what: string) => { if (!cond) errors.push(`${where} (${s.do}): falta ${what}`); };
    if (s.do === 'goto') need(!!s.path, '`path`');
    if (s.do === 'fill') need((!!s.label || !!s.placeholder) && s.value !== undefined, '`label` o `placeholder`, y `value`');
    if (s.do === 'click') need(!!s.text || (!!s.role && !!s.name), '`text`, o `role` y `name`');
    if (s.do === 'wait') need(!!s.text || Array.isArray(s.anyOf) || !!s.label || !!s.placeholder, '`text`, `anyOf`, `label` o `placeholder`');
    if (s.do === 'response') { need(!!s.url && !!s.save, '`url` y `save`'); if (s.then) checkStep(s.then, `${where}.then`, errors); }
    if (s.do === 'otp') need(!!s.save, '`save`');
}

/** Todas las recetas de `harness/backoffice/`, validadas. Una con errores no se ofrece, y los errores dicen dónde. */
export function loadRecipes(): { recipes: Recipe[]; errors: string[] } {
    const recipes: Recipe[] = [], errors: string[] = [];
    let files: string[] = [];
    try { files = readdirSync(RECIPES_DIR).filter((f) => f.endsWith('.json')).sort(); } catch { return { recipes, errors: [`no existe ${RECIPES_DIR}`] }; }
    for (const f of files) {
        const key = f.replace(/\.json$/, '');
        let r: any;
        try { r = JSON.parse(readFileSync(join(RECIPES_DIR, f), 'utf8')); } catch (e) { errors.push(`${f}: no es JSON (${(e as Error).message})`); continue; }
        const mine: string[] = [];
        if (!r.name || !r.description) mine.push(`${f}: faltan \`name\` y \`description\``);
        if (!Array.isArray(r.steps) || !r.steps.length) mine.push(`${f}: sin \`steps\``);
        for (const [i, p] of (r.params || []).entries()) if (!p?.key || !p?.label) mine.push(`${f}: el parámetro ${i + 1} necesita \`key\` y \`label\``);
        (r.steps || []).forEach((s: any, i: number) => checkStep(s, `${f} paso ${i + 1}`, mine));
        if (mine.length) { errors.push(...mine); continue; }
        recipes.push({ ...r, key, writes: !!r.writes, targets: r.targets?.length ? r.targets : ['local'], params: r.params || [] } as Recipe);
    }
    return { recipes, errors };
}
export const findRecipe = (key: string): Recipe | undefined => loadRecipes().recipes.find((r) => r.key === key);

/** Un IMEI válido (15 dígitos con Luhn) del TAC de un Samsung ya probado; como el «Generar» de Candado. */
export function generateImei(): string {
    const tacs = ['35003045', '35003246', '35000977', '35925786', '35200732'];
    const body = tacs[Math.floor(Math.random() * tacs.length)] + String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
    let sum = 0;
    for (let i = 0; i < 14; i++) { let d = Number(body[13 - i]); if (i % 2 === 0) { d *= 2; if (d > 9) d -= 9; } sum += d; }
    return body + ((10 - (sum % 10)) % 10);
}

/** Los parámetros con sus valores por defecto; dice cuáles faltan o no cumplen su patrón. */
export function resolveParams(r: Recipe, given: Record<string, string>): { values: Record<string, string>; problems: string[] } {
    const values: Record<string, string> = {}, problems: string[] = [];
    for (const p of r.params) {
        let v = (given[p.key] ?? '').trim() || p.default || '';
        if (!v && p.generate === 'imei') v = generateImei();
        if (!v) { problems.push(`falta «${p.label}» (--${p.key})`); continue; }
        if (p.pattern && !new RegExp(p.pattern).test(v)) problems.push(`«${p.label}» no tiene la forma esperada: ${v}`);
        values[p.key] = v;
    }
    return { values, problems };
}

const fillIn = (s: string, vars: Record<string, unknown>) =>
    s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k])));
/** `/…/flags` es una regex (con los `{}` reemplazados ESCAPADOS: un IMEI o un celular no son patrones); si no, texto exacto. */
function matcher(m: Match, vars: Record<string, unknown>): string | RegExp {
    const rx = /^\/(.*)\/([gimsuy]*)$/s.exec(m);
    if (!rx) return fillIn(m, vars);
    const esc = Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')]));
    return new RegExp(fillIn(rx[1], esc), rx[2]);
}
const byText = (page: Page, m: Match, vars: Record<string, unknown>): Locator => page.getByText(matcher(m, vars) as any).first();
const pick = (o: any, path: string) => path.split('.').reduce((a, k) => (a == null ? a : a[k]), o);

export type StepState = 'run' | 'ok' | 'fail' | 'skip' | 'stop';
export interface RunEvents {
    log(line: string): void;
    shot?(name: string): Promise<void>;
    /** El estado de cada paso, para quien lo dibuja (el panel): `i` es el índice en `steps`. */
    step?(i: number, state: StepState, label: string): void;
    /** Si devuelve true, la receta para antes del paso siguiente (el «Detener» del panel). */
    cancelled?(): boolean;
}
/** Cómo se lee un paso: su `note` o, sin ella, lo que hace. Sin `vars`, con los `{param}` a la vista. */
export function stepLabel(s: Step, vars: Record<string, unknown> = {}): string {
    const what = s.do === 'click' ? `tocar «${s.name ?? s.text}»` : s.do === 'wait' ? `esperar ${(s.anyOf ?? [s.text ?? s.label ?? s.placeholder]).map((m) => `«${m}»`).join(' o ')}`
        : s.do === 'fill' ? `escribir en «${s.label ?? s.placeholder}»` : s.do === 'stop' ? 'inspección: para antes de escribir' : `${s.do}${s.path ? ' ' + s.path : ''}`;
    return fillIn(s.note ?? what, vars);
}
export interface RunResult { ok: boolean; stopped?: boolean; failed?: string; vars: Record<string, unknown>; status?: string; say?: string; steps?: { ok: boolean; step: string; code?: string; detail?: string }[] }

/** El último mensaje del buzón de Candado: el backend le pide mandar ahí el código del cliente (no sale de la Mac). */
async function lastCode(): Promise<{ seq: number; code: string | null }> {
    const s = await (await fetch(`${CANDADO_URL}/api/state`)).json() as { messages?: { seq: number; text?: string }[] };
    const m = (s.messages || []).at(-1);
    return { seq: m?.seq ?? 0, code: m?.text?.match(/código (\d{4,8})/)?.[1] ?? null };
}

/** Corre la receta sobre la página. `inspect` corta en el primer `stop` (antes de escribir). No tira: devuelve por qué falló. */
/** Si la página está en el login del backoffice LOCAL, entra con el atajo de staff (BACKOFFICE_LOCAL_LOGIN=1: cualquier
 *  correo y contraseña). Devuelve si tuvo que entrar. La usan las recetas y la PC del panel al abrirse, para que la
 *  sesión ya esté iniciada como en las corridas del wizard. */
export async function backofficeLogin(page: Page): Promise<boolean> {
    if (!await page.locator('input[type="password"]').count()) return false;
    await page.locator('input[type="email"], input[name="email"]').first().fill('staff-local@creditop.com');
    await page.locator('input[type="password"]').first().fill('local');
    await page.locator('button[type="submit"]').first().click();
    // Entrar lleva a otra pantalla: se espera a que el campo de la contraseña se vaya (networkidle llega antes).
    await page.locator('input[type="password"]').first().waitFor({ state: 'detached', timeout: 15_000 }).catch(() => { });
    await page.waitForLoadState('networkidle').catch(() => { });
    if (await page.locator('input[type="password"]').count()) throw new Error('no entró: ¿el backoffice local tiene BACKOFFICE_LOCAL_LOGIN=1?');
    return true;
}

/** ¿La página está en el login? (el local tiene el campo de contraseña; el de lab, la ruta /login antes de Cognito). */
export async function onLoginPage(page: Page): Promise<boolean> {
    const u = new URL(page.url());
    return u.pathname.startsWith('/login') || /amazoncognito|auth\./.test(u.hostname)
        || (await page.locator('input[type="password"]').count()) > 0;
}

export async function runRecipe(page: Page, r: Recipe, params: Record<string, string>, ev: RunEvents,
    opts: { inspect?: boolean; base?: string; otp?: 'candado' | 'typed'; autoLogin?: boolean } = {}): Promise<RunResult> {
    const base = opts.base || BACKOFFICE_URL;
    const autoLogin = opts.autoLogin ?? true;
    const vars: Record<string, unknown> = { ...params };
    let otpSeq = (await lastCode().catch(() => ({ seq: 0 }))).seq;
    let lastPath = '/';
    const visible = async (m: Match) => byText(page, m, vars).isVisible().catch(() => false);

    const exec = async (s: Step): Promise<void> => {
        const t = s.timeout ?? 30_000;
        switch (s.do) {
            case 'login': {
                await page.goto(base + lastPath, { waitUntil: 'networkidle' }).catch(() => { });
                if (!await backofficeLogin(page)) ev.log('  ya tenía sesión');
                return;
            }
            case 'goto': {
                lastPath = fillIn(s.path!, vars);
                await page.goto(base + lastPath, { waitUntil: 'networkidle' });
                if (await onLoginPage(page)) {
                    if (!autoLogin) throw new Error('el backoffice pide entrar: abrí la PC y entrá vos una vez (el panel guarda la sesión)');
                    await exec({ do: 'login' }); await page.goto(base + lastPath, { waitUntil: 'networkidle' });
                }
                return;
            }
            case 'fill': {
                const f = s.label ? page.getByLabel(matcher(s.label, vars) as any).first() : page.getByPlaceholder(matcher(s.placeholder!, vars) as any).first();
                await f.waitFor({ timeout: t });
                await f.fill(fillIn(s.value!, vars));
                return;
            }
            case 'click': {
                const el = s.text ? byText(page, s.text, vars) : page.getByRole(s.role as any, { name: matcher(s.name!, vars) as any }).first();
                await el.waitFor({ timeout: t });
                await el.click();
                return;
            }
            case 'wait': {
                if (s.label || s.placeholder) {
                    const f = s.label ? page.getByLabel(matcher(s.label, vars) as any).first() : page.getByPlaceholder(matcher(s.placeholder!, vars) as any).first();
                    await f.waitFor({ timeout: t }).catch(() => { throw new Error(`no apareció el campo «${fillIn(s.label ?? s.placeholder!, vars)}»`); });
                    return;
                }
                const all = s.anyOf ?? [s.text!];
                const deadline = Date.now() + t;
                while (Date.now() < deadline) {
                    for (const m of all) if (await visible(m)) return;
                    await page.waitForTimeout(300);
                }
                throw new Error(`no apareció ${all.map((m) => `«${fillIn(m, vars)}»`).join(' ni ')}`);
            }
            case 'response': {
                const want = matcher(s.url!, vars);
                const p = page.waitForResponse((res: Response) => (want instanceof RegExp ? want.test(res.url()) : res.url().includes(want)), { timeout: t });
                if (s.then) await exec(s.then);
                let res = await p;
                if (s.settle) for (;;) {
                    const more = await page.waitForResponse((r2: Response) => (want instanceof RegExp ? want.test(r2.url()) : r2.url().includes(want)), { timeout: s.settle }).catch(() => null);
                    if (!more) break;
                    res = more;
                }
                const body = await res.json().catch(() => null);
                vars[s.save!] = body;
                vars[`${s.save}_http`] = res.status();
                for (const [label, path] of Object.entries(s.print || {})) ev.log(`  ${label}: ${pick(body, path) ?? '—'}`);
                if (s.expect && String(pick(body, s.expect.path)) !== s.expect.equals)
                    throw new Error(`${s.expect.path} dio ${pick(body, s.expect.path) ?? '—'} (HTTP ${res.status()}), se esperaba ${s.expect.equals}`);
                return;
            }
            case 'otp': {
                if (opts.otp === 'typed') {
                    // En lab el código le llega al titular (y a Slack #qa-messages): se espera a que alguien lo escriba.
                    const f = page.getByPlaceholder(matcher(s.placeholder || 'Código', vars) as any).first();
                    ev.log('  esperando el código: escribilo en la PC (sale en Slack #qa-messages)');
                    const deadline = Date.now() + (s.timeout ?? 600_000);
                    while (Date.now() < deadline) {
                        if (ev.cancelled?.()) throw new Error('detenida');
                        const v = (await f.inputValue().catch(() => '')).replace(/\D/g, '');
                        if (v.length >= 6) { vars[s.save!] = v; ev.log(`  código escrito: ${v}`); return; }
                        await page.waitForTimeout(500);
                    }
                    throw new Error('nadie escribió el código a tiempo');
                }
                for (let i = 0; i < 40; i++) {
                    const m = await lastCode();
                    if (m.seq > otpSeq && m.code) { otpSeq = m.seq; vars[s.save!] = m.code; ev.log(`  código del buzón: ${m.code}`); return; }
                    await page.waitForTimeout(500);
                }
                throw new Error('el código no llegó al buzón de Candado (¿`bin/candado backend on`?)');
            }
            case 'stop': return;
        }
    };

    for (const [i, s] of r.steps.entries()) {
        const label = stepLabel(s, vars);
        if (ev.cancelled?.()) { ev.log('■ detenida'); return { ok: false, failed: 'detenida', vars }; }
        if (s.do === 'stop') {
            if (opts.inspect && (s.when ?? 'inspect') === 'inspect') { ev.log(`■ ${label}`); ev.step?.(i, 'stop', label); return { ok: true, stopped: true, vars }; }
            ev.step?.(i, 'skip', label);
            continue;
        }
        if ((s.if && !await visible(s.if)) || (s.unless && await visible(s.unless))) { ev.step?.(i, 'skip', label); continue; }
        ev.log(`▸ ${i + 1}. ${label}`);
        ev.step?.(i, 'run', label);
        try { await exec(s); }
        catch (e) {
            const why = (e as Error).message.split('\n')[0];
            if (s.optional) { ev.log(`  (se salteó: ${why})`); ev.step?.(i, 'skip', label); continue; }
            ev.log(`✗ ${why}`);
            ev.step?.(i, 'fail', label);
            await ev.shot?.('falla');
            return { ok: false, failed: `paso ${i + 1} (${label}): ${why}`, vars };
        }
        ev.step?.(i, 'ok', label);
        if (s.shot) await ev.shot?.(s.shot);
    }
    const out: RunResult = { ok: true, vars };
    if (r.result) {
        const body = vars[r.result.var];
        out.status = pick(body, r.result.status);
        out.steps = r.result.steps ? pick(body, r.result.steps) : undefined;
        if (r.result.ok) out.ok = String(out.status) === r.result.ok;
        if (r.result.say) out.say = pick(body, r.result.say);
        ev.log(`${out.ok ? '✓' : '✗'} resultado: ${out.status ?? '—'}${out.say ? ` · ${out.say}` : ''}`);
        for (const st of out.steps ?? []) ev.log(`  ${st.ok ? '✓' : '✗'} ${st.step}${st.code ? ` ${st.code}` : ''}${st.detail && st.detail !== 'ok' ? ` · ${st.detail}` : ''}`);
    }
    return out;
}
