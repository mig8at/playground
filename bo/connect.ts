// `bo connect`: toma la sesión del backoffice de la pestaña de Chrome de Miguel (por Jarvis) y la guarda en el Llavero.
// Miguel entra una vez en su Chrome como siempre; esto no ve ni escribe contraseñas: sólo copia la cookie de la sesión
// que ya está abierta, y no la imprime.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openChrome } from '../jarvis/recipes/recorder.ts';
import { ENVS, cookieKey, type Env } from './client.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const RING = 'backoffice';
const pg = path.join(ROOT, 'bin', 'pg');

function ensureRing() {
    const r = spawnSync(pg, ['vault', 'list', '--json'], { encoding: 'utf8' });
    if (r.status === 0 && r.stdout.includes(`"${RING}"`)) return;
    const c = spawnSync(pg, ['vault', 'ring-create', '--name', 'Backoffice'], { encoding: 'utf8' });
    if (c.status !== 0 && !/existe|exists/i.test(c.stderr + c.stdout)) throw new Error(`no se pudo crear el llavero «${RING}»: ${(c.stderr || c.stdout).trim()}`);
}

export async function connect(env: Env) {
    const { origin } = ENVS[env];
    const { page, close } = await openChrome();
    try {
        await page.goto(`${origin}/merchants`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
        if (new URL(page.url()).pathname.startsWith('/login')) {
            throw new Error(`tu Chrome no tiene sesión en ${origin}: entrá ahí una vez y volvé a correr «bin/bo connect --env ${env}»`);
        }
        const cookies = await page.context().cookies([origin]);
        const session = cookies.find((c: any) => c.name === 'bo_session');
        if (!session) throw new Error(`no encontré la cookie de sesión (bo_session) de ${origin}`);
        // Se mandan las de sesión del BFF (httpOnly); las de analítica no hacen falta.
        const header = cookies.filter((c: any) => c.httpOnly).map((c: any) => `${c.name}=${c.value}`).join('; ');
        ensureRing();
        const set = spawnSync(pg, ['vault', 'set', '--ring', RING, '--key', cookieKey(env)], { input: header + '\n', encoding: 'utf8' });
        if (set.status !== 0) throw new Error(`no se pudo guardar la sesión en el Llavero: ${(set.stderr || set.stdout).trim()}`);
        const until = session.expires > 0 ? new Date(session.expires * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : 'el cierre del navegador';
        console.log(`✓ conectado a ${env} (${origin}) · la sesión vale hasta ${until} · guardada en el Llavero «${RING}», ${cookieKey(env)}`);
    } finally {
        await close();
    }
}
