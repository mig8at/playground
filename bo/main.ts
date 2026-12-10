// bo — el backoffice de Creditop por consola: las operaciones del día (comercios, puntos de venta, entidades, flags,
// usuarios) contra la misma API que usa la pantalla, con la sesión de Miguel. Ver bo/CLAUDE.md.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ENVS, NotConnected, client, cookieKey, type Client, type Env } from './client.ts';
import { COMMANDS, HELP } from './commands.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);

function takeFlag(name: string): string | undefined {
    const i = argv.indexOf(`--${name}`);
    if (i < 0) return undefined;
    const v = argv[i + 1];
    argv.splice(i, 2);
    return v;
}

if (argv.length === 0 || ['help', '-h', '--help'].includes(argv[0])) {
    console.log(HELP);
    process.exit(0);
}

const env = (takeFlag('env') ?? process.env.BO_ENV ?? 'dev') as Env;
if (!(env in ENVS)) {
    console.error(`no conozco el ambiente «${env}» (hay: ${Object.keys(ENVS).join(', ')})`);
    process.exit(2);
}

// El comando: la frase más larga de palabras que esté en la tabla («merchant show» antes que «merchant»).
let key = '';
for (let n = Math.min(3, argv.length); n > 0; n--) {
    const k = argv.slice(0, n).join(' ');
    if (COMMANDS[k] || k === 'connect') { key = k; argv.splice(0, n); break; }
}
if (!key) {
    const near = Object.keys(COMMANDS).filter((k) => k.startsWith(argv[0])).slice(0, 6);
    console.error(`no conozco «${argv.slice(0, 2).join(' ')}»${near.length ? ` · ¿quisiste: ${near.join(' · ')}?` : ''} · bin/bo help`);
    process.exit(2);
}

try {
    if (key === 'connect' && env === 'local') {
        const { localLogin, LOCAL_EMAIL } = await import('./client.ts');
        await localLogin(ENVS.local.origin);
        console.log(`  ✓ el backoffice local contesta en ${ENVS.local.origin} y entra como ${LOCAL_EMAIL}: no hay nada que guardar`);
        process.exit(0);
    }
    if (key === 'connect') {
        const { connect } = await import('./connect.ts');
        await connect(env);
        process.exit(0);
    }
    // La sesión viene del Llavero como variable de entorno: si no está, el mismo comando se vuelve a correr dentro de
    // `pg vault run`, que la pone sin mostrarla.
    if (env !== 'local' && !process.env[cookieKey(env)] && !process.env.BO_IN_VAULT) {
        const r = spawnSync(path.join(ROOT, 'bin', 'pg'), ['vault', 'run', '--ring', 'backoffice', '--', process.execPath, ...process.execArgv, fileURLToPath(import.meta.url), ...process.argv.slice(2)], {
            stdio: 'inherit', env: { ...process.env, BO_IN_VAULT: '1' },
        });
        if (r.status !== 0 && !process.env[cookieKey(env)]) {
            // vault run falla si el llavero no existe todavía: eso es «no te conectaste nunca».
        }
        process.exit(r.status ?? 1);
    }
    const c: Client = client(env);
    if (env === 'prod' && COMMANDS[key].writes && !argv.includes('--yes-prod')) {
        console.error(`«${key}» escribe en PRODUCCIÓN: agregá --yes-prod si es lo que querés (sólo Miguel, a mano)`);
        process.exit(2);
    }
    const json = argv.includes('--json');
    const args = argv.filter((a) => a !== '--json' && a !== '--yes-prod');
    await COMMANDS[key].run(c, args, { json });
} catch (e: any) {
    console.error(e instanceof NotConnected ? `✗ ${e.message}` : `✗ ${e.message ?? e}`);
    process.exit(e instanceof NotConnected ? 3 : 1);
}
