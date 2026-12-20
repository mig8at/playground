// egress.ts — el vigía de salidas del backend local, por consola. El porqué y los límites: `pkg/egress.ts`.
//
//   make harness-egress                    ¿está mirando? y lo que salió en la última hora
//   make harness-egress CMD=up             lo levanta y lo enchufa en el modo elegido (lo hace solo cada corrida local)
//   make harness-egress CMD=seal           encierro, el de siempre: lo de afuera que no está en seal_allow se ataja
//   make harness-egress CMD=watch          vigía: todo pasa y todo se anota, hasta volver con CMD=seal
//   make harness-egress CMD=report SINCE=24h [JSON=1]
//   make harness-egress CMD=known HOST=… WHY='…'      un destino esperado (✓), con el porqué
//   make harness-egress CMD=allow HOST=…              que pase también en encierro
//   make harness-egress CMD=down           devuelve el DNS de Docker y borra el sumidero
//
// Salida: 0 bien · 1 hubo destinos nuevos o atajados en el reporte · 2 uso o no se pudo enchufar.
export {};
import { ICON, egressDown, egressReport, egressStatus, egressUp, readConfig, verdictText, writeConfig, LOG_PATH } from '../pkg/egress.ts';

const [cmd = 'status', ...rest] = process.argv.slice(2);
const opt = (n: string) => { const i = rest.indexOf(`--${n}`); return i >= 0 ? rest[i + 1] : undefined; };
const JSON_OUT = rest.includes('--json');
const parseSince = (s = '1h') => {
    const m = s.match(/^(\d+)([mhd])$/);
    if (!m) { console.error(`  ✗ SINCE=${s}: va como 30m, 2h o 7d`); process.exit(2); }
    return new Date(Date.now() - Number(m[1]) * { m: 60e3, h: 3600e3, d: 86400e3 }[m[2] as 'm' | 'h' | 'd']);
};

function printUp(r: ReturnType<typeof egressUp>) {
    for (const c of r.attached) console.log(`  ✓ ${c}: su DNS es el sumidero (${r.mode === 'seal' ? 'encierro' : 'vigía'})`);
    for (const c of r.skipped) console.log(`  · ${c}: no está corriendo; se enchufa en la próxima corrida`);
    for (const p of r.problems) console.log(`  ✗ ${p}`);
}

function printReport(since: Date) {
    const d = egressReport(since);
    if (JSON_OUT) { process.stdout.write(JSON.stringify({ formato: 'harness.egress/v1', since: since.toISOString(), destinos: d }) + '\n'); return d; }
    console.log(`\n  SALIDAS desde ${since.toLocaleString('es-CO')} (${LOG_PATH.replace(process.cwd() + '/', '')})`);
    if (!d.length) console.log('    ninguna fuera de la Mac');
    for (const x of d) {
        console.log(`    ${ICON[x.verdict]} ${x.host.padEnd(40)} ×${String(x.count).padEnd(4)} ${verdictText(x)}`);
    }
    const pending = d.filter((x) => x.verdict === 'new' || x.verdict === 'blocked');
    if (pending.length) {
        console.log('\n  Con cada ⚠ o ✗, una de tres:');
        console.log('    · mockearlo en Mimic (un proveedor en mimic-service) y apuntar la variable del backend ahí');
        console.log("    · si de verdad tiene que salir: make harness-egress CMD=known HOST=<host> WHY='<por qué>'");
        console.log('    · si además tiene que pasar en encierro: make harness-egress CMD=allow HOST=<host>');
    }
    return d;
}

switch (cmd) {
    case 'status': {
        const s = egressStatus();
        if (JSON_OUT) { process.stdout.write(JSON.stringify({ formato: 'harness.egress-status/v1', ...s }) + '\n'); break; }
        console.log(`  vigía de salidas: ${s.sink ? '● arriba' : '○ apagado'} · modo ${s.mode === 'seal' ? 'ENCIERRO' : 'vigía'}`);
        for (const c of s.containers) console.log(`    ${c.watched ? '✓' : c.running ? '✗' : '·'} ${c.name}${c.watched ? '' : c.running ? ': NO lo mira (make harness-egress CMD=up)' : ': apagado'}`);
        printReport(parseSince(opt('since') ?? '1h'));
        break;
    }
    case 'up': case 'seal': case 'watch': {
        const r = egressUp(cmd === 'up' ? undefined : cmd);
        printUp(r);
        if (!r.ok) process.exit(2);
        break;
    }
    case 'report': {
        const d = printReport(parseSince(opt('since') ?? '1h'));
        process.exit(d.some((x) => x.verdict === 'new' || x.verdict === 'blocked') ? 1 : 0);
    }
    case 'known': case 'allow': {
        const host = opt('host');
        if (!host) { console.error('  ✗ falta HOST=…'); process.exit(2); }
        const c = readConfig();
        if (cmd === 'known') {
            const why = opt('why');
            if (!why) { console.error("  ✗ un destino conocido lleva su porqué: WHY='…'"); process.exit(2); }
            c.known[host] = why;
        } else if (!c.seal_allow.includes(host)) c.seal_allow.push(host);
        writeConfig(c);
        egressUp();   // el sumidero relee la lista
        console.log(`  ✓ ${host} ${cmd === 'known' ? 'es un destino conocido' : 'pasa también en encierro'} (harness/egress/config.json)`);
        break;
    }
    case 'down':
        for (const l of egressDown()) console.log(`  ${l}`);
        break;
    default:
        console.error('  uso: status · up · seal · watch · report · known · allow · down');
        process.exit(2);
}
