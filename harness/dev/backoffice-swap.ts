// El cambio de equipo por garantía (CORE-654) desde el backoffice LOCAL: desde el 2026-12-07 es un atajo de la receta
// `backoffice/device-swap.json`, que corre `dev/backoffice.ts` (el mismo motor que la vista «Backoffice» del panel).
//
//   node dev/backoffice-swap.ts --merchant 270 --search 8096000100 --imei 350009770468525 [--inspect]
//
// --inspect busca el crédito, escribe el IMEI y para antes de pedir el cambio: no escribe nada. Sin él, ESCRIBE (como
// antes de ser receta: este atajo no pide --yes).
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const args = process.argv.slice(2);
const r = spawnSync(process.execPath, [join(import.meta.dirname, 'backoffice.ts'), 'device-swap', ...args, ...(args.includes('--inspect') ? [] : ['--yes'])], { stdio: 'inherit' });
process.exit(r.status ?? 1);
