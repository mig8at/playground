/**
 * Prende los contenedores que el guardián de Cockpit detuvo por estar quietos y que este harness necesita en local
 * (`cockpit/guard.json`, los de `wake: "harness"`). El guardián los detiene tras horas sin tráfico para que la Mac
 * rinda (Miguel, 2026-12-17); quien los usa los vuelve a prender, y en el harness eso pasa acá, desde `wireLocal`.
 * Sólo `docker start` de un contenedor que ya existe: nada se crea ni se borra. Sin Docker, o con el contenedor
 * corriendo, no dice nada.
 *
 * Un contenedor con `ready` (una URL) se espera hasta que conteste 200, porque arrancar no es estar listo: Loki
 * arranca en 0,3 s y recién recibe logs a los ~16 s (medido el 2026-12-17). Sin esperarlo, el backend (con
 * `LOG_CHANNEL=loki`) perdía en silencio los logs de los primeros segundos de la corrida.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REGISTRY = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'cockpit', 'guard.json');

export async function wakeContainers(target: string): Promise<string | null> {
    if (target !== 'local') return null;
    let names: string[];
    const readyUrl: Record<string, string> = {};
    try {
        const reg = JSON.parse(readFileSync(REGISTRY, 'utf8'));
        const mine = (reg.containers || []).filter((c: any) => c.wake === 'harness');
        names = mine.map((c: any) => String(c.name));
        for (const c of mine) if (c.ready) readyUrl[c.name] = String(c.ready);
    } catch {
        return null;
    }
    if (!names.length) return null;
    let stopped: string[];
    try {
        const out = execFileSync('docker', ['ps', '-a', '--format', '{{.Names}}|{{.State}}'], { encoding: 'utf8', timeout: 10_000 });
        stopped = out.split('\n').map((l) => l.split('|')).filter(([n, s]) => names.includes(n) && s !== 'running').map(([n]) => n);
    } catch {
        return null; // Docker apagado: el prevuelo de cada runner dice lo que falta
    }
    if (!stopped.length) return null;
    try {
        const t0 = Date.now();
        execFileSync('docker', ['start', ...stopped], { encoding: 'utf8', timeout: 60_000, stdio: 'pipe' });
        const late: string[] = [];
        for (const name of stopped.filter((n) => readyUrl[n])) {
            let ok = false;
            while (!ok && Date.now() - t0 < 45_000) {
                ok = await fetch(readyUrl[name], { signal: AbortSignal.timeout(2_000) }).then((r) => r.ok).catch(() => false);
                if (!ok) await new Promise((r) => setTimeout(r, 500));
            }
            if (!ok) late.push(name);
        }
        const secs = ((Date.now() - t0) / 1000).toFixed(1);
        return `prendí ${stopped.join(', ')} en ${secs} s (el guardián de Cockpit los había detenido por estar quietos)`
            + (late.length ? ` · ⚠ ${late.join(', ')} todavía no contesta: sus logs de los primeros segundos pueden perderse` : '');
    } catch (e: any) {
        return `⚠ no pude prender ${stopped.join(', ')}: ${String(e?.stderr || e?.message || e).trim().slice(0, 200)}`;
    }
}
