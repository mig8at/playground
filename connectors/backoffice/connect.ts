// `pg backoffice connect` (atajo: `bin/bo connect`): toma la sesión del backoffice de la pestaña de Chrome de Miguel (por
// Jarvis) y se la pasa al conector por stdin, que la guarda en connectors/.auth/sessions. Miguel entra una vez en su
// Chrome como siempre; esto no ve ni escribe contraseñas: sólo copia las cookies de la sesión ya abierta, y no las imprime.
//
// Uso (lo llama `pg`): node connectors/backoffice/connect.ts <ambiente> <origen>
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openChrome } from '../../jarvis/recipes/recorder.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const [env, origin] = process.argv.slice(2);
if (!env || !origin) {
    console.error('uso: node connectors/backoffice/connect.ts <ambiente> <origen>');
    process.exit(2);
}

const { page, close } = await openChrome();
try {
    await page.goto(`${origin}/merchants`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
    if (new URL(page.url()).pathname.startsWith('/login')) {
        console.error(`✗ tu Chrome no tiene sesión en ${origin}: entrá ahí una vez y volvé a correr «bin/bo connect --env ${env}»`);
        process.exit(3);
    }
    const cookies = await page.context().cookies([origin]);
    const session = cookies.find((c: any) => c.name === 'bo_session');
    if (!session) {
        console.error(`✗ no encontré la cookie de sesión (bo_session) de ${origin}`);
        process.exit(3);
    }
    // Se guardan las de sesión del BFF (httpOnly); las de analítica no hacen falta.
    const header = cookies.filter((c: any) => c.httpOnly).map((c: any) => `${c.name}=${c.value}`).join('; ');
    const args = ['backoffice', 'connect', '--env', env, '--from-stdin'];
    if (session.expires > 0) args.push('--expires', String(Math.floor(session.expires)));
    const r = spawnSync(path.join(ROOT, 'bin', 'pg'), args, { input: header + '\n', stdio: ['pipe', 'inherit', 'inherit'] });
    process.exitCode = r.status ?? 1;
} finally {
    await close();
}
