// mimic-service para el panel: el panel levanta cada mock como `node mock-<id>/server.mjs` y lo vigila. mimic es
// Go, así que esto sólo corre `bin/mock-mimic run` (que lo compila del clon si cambió y lo deja en primer plano) y
// le pasa las señales, para que al pararlo guarde lo dictado.
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const launcher = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'mock-mimic');
const child = spawn(launcher, ['run'], { stdio: 'inherit' });
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => child.kill(sig));
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
