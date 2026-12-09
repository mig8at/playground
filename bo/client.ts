// El cliente HTTP del backoffice: le habla al servidor del front (el BFF) con la cookie de sesión de Miguel, igual que
// la pantalla. El BFF adjunta el token de staff y reenvía `/api/backoffice/*` a legacy-backend y
// `/backoffice/merchant-api-service/*` a merchant-api (knowledge: backoffice-merchants). No hay token propio que pedir.
//
// La cookie la deja `bo connect` en el Llavero (llavero «backoffice», clave COOKIE_<AMBIENTE>) y llega acá como variable
// de entorno por `pg vault run`: nunca se imprime ni se escribe en un archivo.

export const ENVS = {
    dev: { origin: 'https://backoffice.dev.creditop.com', note: 'dev, qa y staging comparten esta base; legacy-backend es el despliegue de lab' },
    prod: { origin: 'https://backoffice.creditop.com', note: 'PRODUCCIÓN' },
} as const;
export type Env = keyof typeof ENVS;

export const cookieKey = (env: Env) => `COOKIE_${env.toUpperCase()}`;

export interface Reply<T = any> { status: number; ok: boolean; body: T | null; text: string; ms: number }

export class NotConnected extends Error {}

export function client(env: Env) {
    const cookie = process.env[cookieKey(env)];
    if (!cookie) throw new NotConnected(`no hay sesión guardada para ${env}: corré «bin/bo connect --env ${env}»`);
    const { origin } = ENVS[env];
    async function call<T = any>(method: string, path: string, body?: unknown): Promise<Reply<T>> {
        const t0 = Date.now();
        const res = await fetch(origin + path, {
            method,
            redirect: 'manual',
            headers: {
                Cookie: cookie!,
                Accept: 'application/json',
                ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
            },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        const text = await res.text();
        // Sin sesión, el BFF redirige al login (o devuelve 401): eso es «conectate de nuevo», no un error del pedido.
        if (res.status === 401 || (res.status >= 300 && res.status < 400 && (res.headers.get('location') ?? '').includes('/login'))) {
            throw new NotConnected(`la sesión de ${env} venció: corré «bin/bo connect --env ${env}»`);
        }
        let parsed: any = null;
        try { parsed = JSON.parse(text); } catch { /* no es JSON */ }
        return { status: res.status, ok: res.ok, body: parsed, text: text.slice(0, 2000), ms: Date.now() - t0 };
    }
    return { call, origin, env };
}
export type Client = ReturnType<typeof client>;

/** `data` de un sobre `{success, data}` de legacy-backend, o el cuerpo tal cual (merchant-api no usa sobre). */
export const dataOf = (r: Reply) => (r.body && typeof r.body === 'object' && 'data' in (r.body as any) ? (r.body as any).data : r.body);

/** El mensaje de error del servidor, en una línea (con los errores de validación, si vinieron). */
export function errorOf(r: Reply): string {
    const b: any = r.body;
    const msg = b?.message ?? b?.error ?? r.text;
    const fields = b?.errors && typeof b.errors === 'object'
        ? ' · ' + Object.entries(b.errors).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join(' · ')
        : '';
    return String(msg + fields).replace(/\s+/g, ' ').slice(0, 600);
}

/** El pedido o el error: corta el comando con el estado y el mensaje del servidor. */
export async function must<T = any>(c: Client, method: string, path: string, body?: unknown): Promise<T> {
    const r = await c.call(method, path, body);
    if (!r.ok) throw new Error(`${method} ${path} → ${r.status} ${errorOf(r)}`);
    return dataOf(r) as T;
}
