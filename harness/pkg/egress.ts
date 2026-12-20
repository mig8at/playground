// egress.ts — el VIGÍA de salidas del harness en local: qué quiso alcanzar el backend FUERA de la Mac.
//
// POR QUÉ EXISTE (2026-12-20). En la tarea `vulnerabilidades` una ruta de prueba mandó WhatsApp reales y compró en
// Experian sin que nadie se enterara. En local todo lo externo debería contestarlo Mimic; lo que no, sale a internet
// sin avisar. Miguel: «que el harness esté alerta a cualquier cosa que salga del entorno local, y de esa manera
// podemos incluso mockear las cosas que salen».
//
// CÓMO. Un contenedor, `harness-egress`, corre `egress/sink.py`: es el DNS de los contenedores del backend (se les
// reescribe `/etc/resolv.conf`; Docker no lo vuelve a tocar una vez editado, así que sobrevive a los reinicios, no a
// recrearlos). Los nombres de adentro (otro contenedor, `host.docker.internal`, donde vive el Mimic de la Mac) los
// resuelve el DNS de Docker sin anotar; cada nombre de AFUERA queda en `.runs/egress/egress.jsonl`.
//   · seal (encierro, POR DEFECTO desde el 2026-12-20, decisión de Miguel): lo de afuera que no esté en `seal_allow`
//     de `egress/config.json` se contesta con la IP del sumidero, que anota a qué host iba (Host o SNI) y corta. Lo que
//     falla en encierro es la lista de lo que falta mockear en Mimic.
//   · watch (vigía): se resuelve de verdad y se anota. Nada se frena. Se elige a mano (`CMD=watch`), queda elegido
//     hasta `CMD=seal`, y cada corrida avisa que el encierro está apagado.
// Cada corrida del harness termina con un renglón por destino: ✓ conocido (`known` en `egress/config.json`, con el
// porqué) · ⚠ nuevo · ✗ atajado.
//
// LÍMITES, dichos: ve a DÓNDE (el nombre), no QUÉ (ni ruta ni cuerpo de un HTTPS). Una conexión a una IP escrita a mano
// no pasa por el DNS y no se ve. Cubre los contenedores de `containers`, no el navegador del caminador ni los
// servicios que corren en la Mac (el pre-approvals-service).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const HARNESS = resolve(import.meta.dirname, '..');
export const EGRESS_DIR = resolve(HARNESS, '.runs', 'egress');
export const LOG_PATH = resolve(EGRESS_DIR, 'egress.jsonl');
const MODE_PATH = resolve(EGRESS_DIR, 'mode');
const RUNTIME_CONFIG = resolve(EGRESS_DIR, 'config.json');
const ORIGINALS = resolve(EGRESS_DIR, 'resolv');
export const CONFIG_PATH = resolve(HARNESS, 'egress', 'config.json');
export const SINK = 'harness-egress';
// Una red propia, sin salida, con la IP del sumidero FIJA: el guardián de Cockpit lo detiene y lo vuelve a prender con
// el backend, y en las redes del backend la IP podría cambiar y dejar el resolv.conf apuntando a nadie.
export const NET = 'harness-egress-net';
const SUBNET = '172.31.253.0/24';
export const SINK_IP = '172.31.253.53';
const MARK = '# harness-egress';

export type Mode = 'watch' | 'seal';
export interface EgressConfig {
    containers: string[];
    known: Record<string, string>;
    seal_allow: string[];
}

export function readConfig(): EgressConfig {
    const c = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));
    return { containers: c.containers ?? [], known: c.known ?? {}, seal_allow: c.seal_allow ?? [] };
}

export function writeConfig(c: EgressConfig) {
    const raw = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));
    writeFileSync(CONFIG_PATH, JSON.stringify({ ...raw, ...c }, null, 2) + '\n');
}

export function readMode(): Mode {
    try { return readFileSync(MODE_PATH, 'utf8').trim() === 'watch' ? 'watch' : 'seal'; } catch { return 'seal'; }
}

function docker(args: string[], input?: string) {
    const r = spawnSync('docker', args, { encoding: 'utf8', input, timeout: 60_000 });
    return { ok: r.status === 0, out: (r.stdout ?? '').trim(), err: (r.stderr ?? '').trim() };
}

const running = (name: string) => docker(['container', 'inspect', '-f', '{{.State.Running}}', name]).out === 'true';
const exists = (name: string) => docker(['container', 'inspect', name]).ok;
const networksOf = (name: string): Record<string, string> => {
    const r = docker(['container', 'inspect', '-f', '{{json .NetworkSettings.Networks}}', name]);
    if (!r.ok) return {};
    const nets = JSON.parse(r.out || '{}') as Record<string, { IPAddress: string }>;
    return Object.fromEntries(Object.entries(nets).map(([k, v]) => [k, v.IPAddress]));
};

/** Lo que el sumidero lee en cada consulta: el modo y la lista que pasa en encierro (cambiar no pide reiniciar). */
function syncRuntime(mode?: Mode) {
    mkdirSync(EGRESS_DIR, { recursive: true });
    if (mode || !existsSync(MODE_PATH)) writeFileSync(MODE_PATH, (mode ?? 'seal') + '\n');
    writeFileSync(RUNTIME_CONFIG, JSON.stringify({ seal_allow: readConfig().seal_allow }) + '\n');
}

/** Levanta el sumidero (si no está) y lo conecta a las redes de los contenedores vigilados (para resolver sus nombres)
 *  y a la suya, donde los vigilados le preguntan. */
function ensureSink(containers: string[]): { ok: boolean; said?: string } {
    syncRuntime();
    if (!docker(['network', 'inspect', NET]).ok) {
        const r = docker(['network', 'create', '--internal', '--subnet', SUBNET, '--label', 'owner=harness', NET]);
        if (!r.ok) return { ok: false, said: `no pude crear la red ${NET}: ${r.err.split('\n').pop()}` };
    }
    if (!exists(SINK)) {
        // La imagen del propio backend: ya está en la Mac y trae python3. Nada que bajar de internet.
        const image = docker(['container', 'inspect', '-f', '{{.Config.Image}}', containers[0]]).out;
        if (!image) return { ok: false, said: `no encontré la imagen de ${containers[0]}` };
        // `unless-stopped`: si Docker se reinicia, vuelve solo. En encierro el backend no tiene otro DNS, y sin el
        // sumidero no resolvería ni la base.
        const r = docker(['run', '-d', '--name', SINK, '--network', NET, '--ip', SINK_IP, '--restart', 'unless-stopped', '--label', 'owner=harness',
            '-v', `${EGRESS_DIR}:/egress`, '-v', `${resolve(HARNESS, 'egress', 'sink.py')}:/sink.py:ro`,
            '--entrypoint', 'python3', image, '/sink.py']);
        if (!r.ok) return { ok: false, said: `no pude crear ${SINK}: ${r.err.split('\n').pop()}` };
    } else if (!running(SINK)) {
        const r = docker(['start', SINK]);
        if (!r.ok) return { ok: false, said: `no pude prender ${SINK}: ${r.err.split('\n').pop()}` };
    }
    const mine = networksOf(SINK);
    for (const c of containers) {
        const theirs = networksOf(c);
        for (const net of Object.keys(theirs)) {
            if (net !== NET && !(net in mine)) { docker(['network', 'connect', net, SINK]); mine[net] = ''; }
        }
        if (!(NET in theirs)) {
            const r = docker(['network', 'connect', NET, c]);
            if (!r.ok) return { ok: false, said: `no pude conectar ${c} a ${NET}: ${r.err.split('\n').pop()}` };
        }
    }
    return { ok: true };
}

/** La IP del sumidero para un contenedor: la fija, si está en la red del vigía. */
function sinkIpFor(container: string): string | null {
    return NET in networksOf(container) ? SINK_IP : null;
}

function resolvFor(sinkIp: string, mode: Mode): string {
    // En vigía, si el sumidero se cae, el DNS de Docker contesta igual (un segundo tarde): el backend sigue andando. En
    // encierro no hay segundo: sin sumidero no se resuelve nada, que es lo que se pidió.
    return [MARK, `nameserver ${sinkIp}`, ...(mode === 'watch' ? ['nameserver 127.0.0.11'] : []),
        'options ndots:0 timeout:1 attempts:2', ''].join('\n');
}

/** Pone el sumidero de DNS en un contenedor; guarda antes el `resolv.conf` original para `down`. */
function attach(container: string, mode: Mode): string | null {
    const ip = sinkIpFor(container);
    if (!ip) return `${container}: no comparte red con el sumidero`;
    const current = docker(['exec', container, 'cat', '/etc/resolv.conf']).out;
    const want = resolvFor(ip, mode);
    if (current.trim() === want.trim()) return null;
    mkdirSync(ORIGINALS, { recursive: true });
    const orig = resolve(ORIGINALS, `${container}.conf`);
    if (!current.startsWith(MARK)) writeFileSync(orig, current + '\n');
    const r = docker(['exec', '-i', '-u', 'root', container, 'sh', '-c', 'cat > /etc/resolv.conf'], want);
    return r.ok ? null : `${container}: no pude escribir su resolv.conf (${r.err.split('\n').pop()})`;
}

export interface UpResult { ok: boolean; mode: Mode; attached: string[]; skipped: string[]; problems: string[] }

/** Vigía arriba y enchufado a los contenedores que estén corriendo. Idempotente: lo llama cada corrida local. */
export function egressUp(mode?: Mode): UpResult {
    const cfg = readConfig();
    if (mode) syncRuntime(mode);
    const m = mode ?? readMode();
    const live = cfg.containers.filter(running);
    const out: UpResult = { ok: true, mode: m, attached: [], skipped: cfg.containers.filter((c) => !live.includes(c)), problems: [] };
    if (!live.length) return { ...out, ok: false, problems: ['ninguno de los contenedores vigilados está corriendo'] };
    const s = ensureSink(live);
    if (!s.ok) return { ...out, ok: false, problems: [s.said!] };
    for (const c of live) {
        const p = attach(c, m);
        if (p) out.problems.push(p); else out.attached.push(c);
    }
    out.ok = out.problems.length === 0;
    return out;
}

/** Devuelve cada contenedor a su DNS de Docker y apaga el sumidero. */
export function egressDown(): string[] {
    const said: string[] = [];
    for (const c of readConfig().containers) {
        if (!running(c)) continue;
        const current = docker(['exec', c, 'cat', '/etc/resolv.conf']).out;
        if (!current.startsWith(MARK)) continue;
        const orig = resolve(ORIGINALS, `${c}.conf`);
        const text = existsSync(orig) ? readFileSync(orig, 'utf8') : 'nameserver 127.0.0.11\noptions ndots:0\n';
        const r = docker(['exec', '-i', '-u', 'root', c, 'sh', '-c', 'cat > /etc/resolv.conf'], text);
        said.push(r.ok ? `${c}: vuelve al DNS de Docker` : `${c}: no pude devolverle su resolv.conf`);
    }
    for (const c of readConfig().containers) if (NET in networksOf(c)) docker(['network', 'disconnect', NET, c]);
    if (exists(SINK)) { docker(['rm', '-f', SINK]); said.push(`${SINK}: borrado`); }
    if (docker(['network', 'inspect', NET]).ok) { docker(['network', 'rm', NET]); said.push(`red ${NET}: borrada`); }
    return said;
}

export interface EgressStatus { sink: boolean; mode: Mode; containers: { name: string; running: boolean; watched: boolean }[] }

export function egressStatus(): EgressStatus {
    const cfg = readConfig();
    const sinkUp = running(SINK);
    return {
        sink: sinkUp, mode: readMode(),
        containers: cfg.containers.map((name) => {
            const up = running(name);
            const rc = up ? docker(['exec', name, 'cat', '/etc/resolv.conf']).out : '';
            const ip = sinkUp && up ? sinkIpFor(name) : null;
            return { name, running: up, watched: Boolean(ip && rc.startsWith(MARK) && rc.includes(`nameserver ${ip}`)) };
        }),
    };
}

// ── EL REPORTE ────────────────────────────────────────────────────────────────────────────────────────────────────
export interface Destination { host: string; count: number; verdict: 'known' | 'new' | 'blocked' | 'lookup'; why?: string; trapped: number }

function isKnown(host: string, known: Record<string, string>): string | undefined {
    for (const [k, why] of Object.entries(known)) {
        if (host === k || host.endsWith('.' + k)) return why;
        if (k.includes('*') && new RegExp('^' + k.split('*').map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^.]+') + '$').test(host)) return why;
    }
}

const ORDER: Destination['verdict'][] = ['blocked', 'new', 'known', 'lookup'];
export const ICON: Record<Destination['verdict'], string> = { blocked: '✗', new: '⚠', known: '✓', lookup: '·' };
export function verdictText(x: Destination): string {
    if (x.verdict === 'known') return x.why ?? '';
    if (x.verdict === 'lookup') return 'sólo una consulta al DNS (MX u otra), sin conectarse';
    if (x.verdict === 'blocked') return `atajado${x.trapped ? ` (${x.trapped} conexión(es) cortadas)` : ''}: falta en Mimic o en seal_allow`;
    return 'NUEVO: no está en egress/config.json';
}

/** Los destinos de afuera desde `since`. Cuenta las consultas A (cada conexión pide A y AAAA: contar las dos duplica);
 *  si un nombre sólo se pidió en AAAA, cuentan esas. */
export function egressReport(since: Date): Destination[] {
    if (!existsSync(LOG_PATH)) return [];
    const { known } = readConfig();
    const t0 = since.toISOString();
    const byHost = new Map<string, { a: number; aaaa: number; blocked: number; trapped: number; lookup: number }>();
    for (const line of readFileSync(LOG_PATH, 'utf8').split('\n')) {
        if (!line) continue;
        let e: any;
        try { e = JSON.parse(line); } catch { continue; }
        if (e.t < t0) continue;
        const host = String(e.kind === 'trap' ? e.host ?? '(sin nombre)' : e.name ?? '').toLowerCase().replace(/\.$/, '');
        if (!host || (e.kind !== 'dns' && e.kind !== 'trap')) continue;
        const h = byHost.get(host) ?? { a: 0, aaaa: 0, blocked: 0, trapped: 0, lookup: 0 };
        if (e.kind === 'trap') h.trapped++;
        else if (e.verdict === 'lookup') h.lookup++;
        else if (e.qtype === 28) h.aaaa++;
        else { h.a++; if (e.verdict === 'blocked') h.blocked++; }
        byHost.set(host, h);
    }
    return [...byHost.entries()].map(([host, h]) => {
        const why = isKnown(host, known);
        const connected = h.a || h.aaaa || h.trapped;
        const verdict: Destination['verdict'] = h.blocked || h.trapped ? 'blocked' : !connected ? 'lookup' : why ? 'known' : 'new';
        return { host, count: connected || h.lookup, verdict, why, trapped: h.trapped };
    }).sort((x, y) => (x.verdict === y.verdict ? y.count - x.count : ORDER.indexOf(x.verdict) - ORDER.indexOf(y.verdict)));
}

/** Las líneas que imprime un runner al terminar. Vacío si el vigía no estaba enchufado. */
export function egressSummary(since: Date): string[] {
    const st = egressStatus();
    if (!st.sink || !st.containers.some((c) => c.watched)) return [];
    const d = egressReport(since);
    const head = `SALIDAS DEL BACKEND (${st.mode === 'seal' ? 'encierro' : 'vigía'})`;
    const conn = d.filter((x) => x.verdict !== 'lookup');
    if (!d.length) return [`${head}: ninguna fuera de la Mac`];
    const lines = [`${head}: ${conn.length ? `${conn.length} destino(s) fuera de la Mac` : 'ninguna conexión fuera de la Mac'}`];
    for (const x of d) lines.push(`  ${ICON[x.verdict]} ${x.host} ×${x.count} — ${verdictText(x)}`);
    if (d.some((x) => x.verdict === 'new' || x.verdict === 'blocked')) lines.push('  → qué hacer con cada uno: make harness-egress (o bin/egress report)');
    return lines;
}
