/**
 * Prende los contenedores que el guardián de Cockpit detuvo por estar quietos y que este harness necesita en local
 * (`cockpit/guard.json`, los de `wake: "harness"`). El guardián los detiene tras horas sin tráfico para que la Mac
 * rinda (Miguel, 2026-12-17); quien los usa los vuelve a prender, y en el harness eso pasa acá, desde `wireLocal`.
 * Sólo `docker start` de un contenedor que ya existe: nada se crea ni se borra. Sin Docker, o con el contenedor
 * corriendo, no dice nada.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REGISTRY = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'cockpit', 'guard.json');

export async function wakeContainers(target: string): Promise<string | null> {
    if (target !== 'local') return null;
    let names: string[];
    try {
        const reg = JSON.parse(readFileSync(REGISTRY, 'utf8'));
        names = (reg.containers || []).filter((c: any) => c.wake === 'harness').map((c: any) => String(c.name));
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
        execFileSync('docker', ['start', ...stopped], { encoding: 'utf8', timeout: 60_000, stdio: 'pipe' });
        return `prendí ${stopped.join(', ')} (el guardián de Cockpit los había detenido por estar quietos)`;
    } catch (e: any) {
        return `⚠ no pude prender ${stopped.join(', ')}: ${String(e?.stderr || e?.message || e).trim().slice(0, 200)}`;
    }
}
