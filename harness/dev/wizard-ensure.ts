// dev/wizard-ensure.ts — ¿el wizard local (:5174) está al día? Por defecto SÓLO lo diagnostica; con `--fix`, lo reinicia.
//
//   make harness-wizard                      diagnostica (local) y no toca nada
//   make harness-wizard TARGET=dev           diagnostica, y dice cómo reiniciarlo contra dev
//   make harness-wizard FIX=1                si hace falta, lo baja y lo vuelve a levantar contra local
//   make harness-wizard FIX=1 TARGET=dev MERCHANT=motai   …contra dev, con ese comercio en `bin/advisor … preboot`
//
// Hasta el 2026-12-12 reiniciaba por defecto, y sin `TARGET` contra dev: un chequeo («¿local está listo?») que bajaba el
// wizard de quien lo estaba usando y lo levantaba contra la base compartida. `CHECK=1` (`--check`), el modo de antes para
// sólo diagnosticar, sigue aceptado: ahora es lo que hace por defecto.
//
// El juicio vive en `pkg/wizard-health.ts`; el arranque, en `bin/advisor <comercio> preboot`, el mismo que usa
// el panel. Exit code: 0 sano o reiniciado · 1 falló · 2 uso · 3 hay motivos y no se pidió reiniciar.
import { parseArgs } from 'node:util';
import { ensureWizard } from '../pkg/wizard-health.ts';
import { TARGET } from '../pkg/env.ts';

const { values: args } = parseArgs({ options: {
    fix: { type: 'boolean', default: false },
    check: { type: 'boolean', default: false },
    merchant: { type: 'string' },
} });
if (args.fix && args.check) {
    console.error('  ✗ FIX=1 y CHECK=1 se contradicen: sin nada, sólo diagnostica; con FIX=1, además lo reinicia');
    process.exit(2);
}

const r = await ensureWizard({ merchant: args.merchant, restart: args.fix, out: 'inherit' });
const mark = { sano: '✅', reiniciado: '🔄', 'no reiniciado': '⚠ ', falló: '✖ ' }[r.estado];
console.log(`\n  ${mark} wizard (${TARGET}) · ${r.estado} — ${r.detalle}`);
for (const reason of r.reasons) console.log(`     · ${reason}`);
if (r.estado === 'no reiniciado') {
    console.log(`\n  Para reiniciarlo contra ${TARGET}: make harness-wizard TARGET=${TARGET} FIX=1${args.merchant ? ` MERCHANT=${args.merchant}` : ''}`);
}
console.log('');
process.exit(r.estado === 'falló' ? 1 : r.estado === 'no reiniciado' ? 3 : 0);
