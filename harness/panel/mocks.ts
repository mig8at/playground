// EL SUPERVISOR DE LOS MOCKS LOCALES. El servidor del panel es su dueño: los levanta al arrancar, los
// reinicia si se caen o si cambia su código, guarda sus logs y los expone por `/api/mocks`.
//
// Por qué existe. Hasta el 2026-09-25 cada mock se levantaba por un camino distinto —`bin/advisor` seis o
// siete y sólo en local, otros por su `make`, los cuatro de Credifamilia por nadie— y nadie los vigilaba.
// Ese día el de centrales estaba abajo y la categoría de una corrida la decidió el backend sin avisar; y un
// mock editado sigue sirviendo el código viejo hasta que alguien lo reinicia a mano (F-87).
//
// Tres reglas, y las tres cuidan que el supervisor no pelee con lo que ya existe:
//  1. ADOPTA, no duplica. Si el puerto ya responde (lo levantó `bin/advisor`, un `make` o una terminal), se
//     marca «externo» y no se toca. Al apagarse el panel, sólo mueren los procesos que levantó él.
//  2. Cada mock sigue siendo un proceso aparte, el MISMO `server.mjs` que corre su launcher: si uno se cae no
//     tira el panel, y `bin/mock-<x> start|stop|logs` sigue andando igual. El log va al mismo
//     `/tmp/mock-<x>.log` que usa el launcher.
//  3. Si al morir un hijo el puerto queda tomado por otro proceso, no se lo reinicia: pasó a ser externo.
//     Es el caso de `bin/advisor`, que mata y relanza el de pre-aprobaciones cuando cambia la demora.
//
// Y tres arreglos del 2026-12-11, cuando preaprobaciones y Deceval aparecieron caídos en medio de corridas:
//  4. La salida de cada mock va DIRECTO a su `/tmp/mock-<x>.log`, no por una tubería al panel. Con tubería, un panel
//     que moría de golpe (sin pasar por `shutdown`) dejaba a sus mocks huérfanos, escuchando pero escribiendo a un
//     socket sin lector, y un proceso de Node así se muere la primera o segunda vez que escribe una línea: el mock
//     contestaba un pedido y caía en el siguiente. Reproducido aparte; los del panel del 2026-12-07 duraron así 4 días.
//  5. Al adoptar uno, se mira a dónde escribe: si es un huérfano de esos (`unix ->(none)` en `lsof`), se lo reinicia.
//  6. Un externo que se cae se vuelve a levantar (`watchdog`). Antes sólo se lo marcaba caído, y quedaba así.
import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { watch, appendFileSync, writeFileSync, openSync, closeSync, readSync, fstatSync, type FSWatcher } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';

import { MOCKS } from '../pkg/mock-registry.ts';
import { mockMode, realUp } from '../pkg/mock-modes.ts';
export { MOCKS, type MockDef } from '../pkg/mock-registry.ts';

export type MockState = 'up' | 'starting' | 'down' | 'stopped' | 'failing';
type Runtime = {
    state: MockState;
    owner: 'panel' | 'external' | null;
    child: ChildProcess | null;
    pid: number | null;
    startedAt: number | null;
    restarts: number[];          // cuándo se reinició solo, para cortar un bucle de caídas
    misses: number;              // sondeos seguidos del vigilante sin que el externo conteste
    stopping: boolean;           // lo apagó alguien a propósito: no se reinicia
    codeChangedAt: number | null;
    staleCode: boolean;          // cambió su código y el que corre es el viejo (sólo si no es nuestro)
    lastExit: string | null;
    log: string[];
};

const LOG_LINES = 300;
// Los mocks que leen o escriben la base local están en TypeScript (importan pkg/db.ts).
const TS_MOCKS = new Set(['financial-health', 'payment-link']);
const entryOf = (root: string, id: string) => join(root, `mock-${id}`, TS_MOCKS.has(id) ? 'server.ts' : 'server.mjs');
const logFileOf = (id: string) => `/tmp/mock-${id}.log`;

/** Las últimas `n` líneas de un archivo, leyendo sólo su cola (el log de pre-aprobaciones crece con cada pedido). */
function tailLines(file: string, n: number): string[] {
    let fd: number;
    try { fd = openSync(file, 'r'); } catch { return []; }
    try {
        const size = fstatSync(fd).size, len = Math.min(size, Math.max(4096, n * 400));
        const buf = Buffer.alloc(len);
        readSync(fd, buf, 0, len, size - len);
        const lines = buf.toString('utf8').split('\n').filter((l) => l.trim());
        if (len < size) lines.shift();   // la primera puede venir cortada
        return lines.slice(-n);
    } finally { closeSync(fd); }
}

/** ¿El proceso escribe a un socket sin lector? Es el huérfano de un panel que se cerró de golpe (arreglo 4 de arriba):
 *  sigue escuchando, pero se muere al escribir su próxima línea. Una tubería con lector o un archivo no cuentan. */
function orphanedOutput(pid: number): Promise<boolean> {
    return new Promise((ok) => execFile('lsof', ['-a', '-p', String(pid), '-d', '1', '-F', 'tn'], (err, out) => {
        ok(!err && /^tunix$/m.test(String(out)) && /^n->\(none\)$/m.test(String(out)));
    }));
}

/** ¿Algo escucha en el puerto? Por TCP y no por HTTP: no todos los mocks contestan `GET /`. */
function listening(port: number): Promise<boolean> {
    return new Promise((ok) => {
        const s = connect({ host: '127.0.0.1', port });
        const done = (v: boolean) => { s.destroy(); ok(v); };
        s.setTimeout(400, () => done(false));
        s.once('connect', () => done(true));
        s.once('error', () => done(false));
    });
}

/** El proceso que escucha en un puerto, por `lsof` (sólo para apagar a pedido uno externo). */
function pidOnPort(port: number): Promise<number | null> {
    return new Promise((ok) => execFile('lsof', ['-ti', `tcp:${port}`, '-sTCP:LISTEN'], (err, out) => {
        const pid = Number(String(out).trim().split('\n')[0]);
        ok(err || !pid ? null : pid);
    }));
}

export class MockSupervisor {
    private readonly rt = new Map<string, Runtime>();
    private readonly watchers: FSWatcher[] = [];
    private watchdogTimer: NodeJS.Timeout | null = null;

    private readonly root: string;

    constructor(root: string) {
        this.root = root;
        for (const m of MOCKS) this.rt.set(m.id, {
            state: 'down', owner: null, child: null, pid: null, startedAt: null, restarts: [], misses: 0, stopping: false,
            codeChangedAt: null, staleCode: false, lastExit: null, log: [],
        });
    }

    private push(id: string, line: string): void {
        const r = this.rt.get(id)!;
        r.log.push(line);
        if (r.log.length > LOG_LINES) r.log.splice(0, r.log.length - LOG_LINES);
        try { appendFileSync(logFileOf(id), line + '\n'); } catch { /* el log en archivo es de conveniencia */ }
    }

    /** Levanta el mock si su puerto está libre; si ya responde, lo adopta como externo. */
    async start(id: string, why = ''): Promise<void> {
        const m = MOCKS.find((x) => x.id === id);
        const r = this.rt.get(id);
        if (!m || !r) throw new Error(`no conozco el mock «${id}»`);
        if (r.child) return;
        r.stopping = false;
        let note = why;
        if (await listening(m.port)) {
            const pid = await pidOnPort(m.port);
            if (!pid || !(await orphanedOutput(pid))) {
                r.state = 'up'; r.owner = 'external'; r.pid = pid; r.misses = 0;
                return;
            }
            // Huérfano de un panel que se cerró de golpe: contesta hasta que escribe, y ahí se muere. Se lo reemplaza.
            note = `── el proceso ${pid} era huérfano de un panel anterior (su salida iba a un socket sin lector): lo reemplacé`;
            try { process.kill(pid, 'SIGTERM'); } catch { /* ya no estaba */ }
            for (let i = 0; i < 15 && (await listening(m.port)); i++) await new Promise((w) => setTimeout(w, 200));
            if (await listening(m.port)) { try { process.kill(pid, 'SIGKILL'); } catch { /* idem */ } await new Promise((w) => setTimeout(w, 300)); }
        }
        r.state = 'starting'; r.owner = 'panel'; r.staleCode = false; r.misses = 0;
        // La salida va al archivo y no al panel (arreglo 4): si el panel muere, el mock sigue sano.
        // Se vacía y se abre en modo «agregar»: el mock y las notas del supervisor escriben al mismo archivo sin pisarse.
        let out: number;
        try { writeFileSync(logFileOf(id), ''); out = openSync(logFileOf(id), 'a'); } catch { out = openSync('/dev/null', 'a'); }
        let child;
        try {
            child = spawn(process.execPath, [entryOf(this.root, id)], {
                cwd: this.root, env: { ...process.env, [m.portEnv]: String(m.port) }, stdio: ['ignore', out, out],
            });
        } finally { closeSync(out); }
        r.child = child; r.pid = child.pid ?? null; r.startedAt = Date.now();
        if (note) this.push(id, note);
        child.on('exit', (code, signal) => { void this.onExit(id, code, signal); });
        // Arriba cuando el puerto responde; si en 8 s no respondió, queda como caído con su log a la vista.
        for (let i = 0; i < 40 && r.child === child; i++) {
            if (await listening(m.port)) { r.state = 'up'; return; }
            await new Promise((w) => setTimeout(w, 200));
        }
        if (r.child === child && r.state === 'starting') r.state = 'failing';
    }

    private async onExit(id: string, code: number | null, signal: NodeJS.Signals | null): Promise<void> {
        const m = MOCKS.find((x) => x.id === id)!;
        const r = this.rt.get(id)!;
        r.child = null; r.pid = null;
        r.lastExit = signal ? `señal ${signal}` : `código ${code}`;
        this.push(id, `── el proceso terminó (${r.lastExit})`);
        if (r.stopping) { r.state = 'stopped'; r.owner = null; return; }
        // Otro tomó el puerto (bin/advisor relanzando el de pre-aprobaciones): es externo, no se pelea.
        if (await listening(m.port)) { r.state = 'up'; r.owner = 'external'; r.pid = await pidOnPort(m.port); return; }
        // Se cayó solo: se reinicia, salvo que ya se haya caído tres veces en un minuto.
        const now = Date.now();
        r.restarts = r.restarts.filter((t) => now - t < 60_000);
        if (r.restarts.length >= 3) { r.state = 'failing'; r.owner = null; this.push(id, '── tres caídas en un minuto: no se reinicia solo'); return; }
        r.restarts.push(now);
        r.owner = null;
        await new Promise((w) => setTimeout(w, 500));
        await this.start(id);
    }

    /** Lo apaga a pedido. Uno externo se apaga por su puerto: es una acción explícita desde el panel. */
    async stop(id: string): Promise<void> {
        const m = MOCKS.find((x) => x.id === id);
        const r = this.rt.get(id);
        if (!m || !r) throw new Error(`no conozco el mock «${id}»`);
        r.stopping = true;
        if (r.child) {
            const child = r.child;
            child.kill('SIGTERM');
            await new Promise<void>((ok) => { const t = setTimeout(() => { child.kill('SIGKILL'); ok(); }, 2000); child.once('exit', () => { clearTimeout(t); ok(); }); });
        } else {
            const pid = await pidOnPort(m.port);
            if (pid) { try { process.kill(pid, 'SIGTERM'); } catch { /* ya no estaba */ } }
            for (let i = 0; i < 15 && (await listening(m.port)); i++) await new Promise((w) => setTimeout(w, 200));
        }
        r.state = 'stopped'; r.owner = null; r.pid = null; r.staleCode = false;
    }

    async restart(id: string): Promise<void> {
        await this.stop(id);
        this.rt.get(id)!.restarts = [];
        await this.start(id);
    }

    /** Arranca todos los que no estén arriba, vigila el código de cada uno y que los externos sigan vivos. */
    async startAll(): Promise<void> {
        for (const m of MOCKS) {
            await this.start(m.id).catch((e) => this.push(m.id, `── no arrancó: ${e instanceof Error ? e.message : String(e)}`));
            this.watchCode(m.id);
        }
        if (!this.watchdogTimer) this.watchdogTimer = setInterval(() => { void this.watchdog(); }, 5000);
    }

    /* El vigilante (arreglo 6). Los del panel ya se reinician por su `exit`; un externo se cae sin avisar. Se lo levanta
     * después de DOS sondeos seguidos sin respuesta (~10 s): `bin/advisor` mata y relanza el de pre-aprobaciones en
     * menos de 2 s, y no hay que ganarle el puerto en ese hueco. */
    private watchdogBusy = false;
    private async watchdog(): Promise<void> {
        if (this.watchdogBusy) return;
        this.watchdogBusy = true;
        try {
            for (const m of MOCKS) {
                const r = this.rt.get(m.id)!;
                if (r.child || r.stopping || r.owner !== 'external') continue;
                if (await listening(m.port)) { r.misses = 0; continue; }
                if (++r.misses < 2) continue;
                r.owner = null; r.state = 'down'; r.pid = null;
                await this.start(m.id, '── el proceso externo se había caído: lo levanté').catch((e) => this.push(m.id, `── no arrancó: ${e instanceof Error ? e.message : String(e)}`));
            }
        } finally { this.watchdogBusy = false; }
    }

    /* Si cambia el código de un mock que es NUESTRO, se reinicia solo (F-87: el proceso viejo seguía
     * sirviendo la versión anterior y nada lo avisaba). Si es externo, no se toca: se marca que el código
     * que corre es viejo, y el panel lo dice. */
    private watchCode(id: string): void {
        let timer: NodeJS.Timeout | null = null;
        try {
            this.watchers.push(watch(join(this.root, `mock-${id}`), { recursive: true }, (_event, filename) => {
                // Sólo el CÓDIGO: hay mocks que escriben en su carpeta (capturas, estado), y mirar todo
                // los dejaría reiniciándose por lo que ellos mismos escriben.
                if (!filename || !/\.(mjs|ts|js)$/.test(String(filename))) return;
                if (timer) clearTimeout(timer);
                timer = setTimeout(() => {
                    const r = this.rt.get(id)!;
                    r.codeChangedAt = Date.now();
                    if (r.owner === 'panel' && r.child) { this.push(id, '── cambió el código: reinicio'); void this.restart(id); }
                    else if (r.owner === 'external') r.staleCode = true;
                }, 400);
            }));
        } catch { /* sin vigilancia de código: el mock igual corre */ }
    }

    /** Lo que ve el panel. Se re-sondea el puerto de cada uno: un externo pudo caerse sin avisar. */
    async list(): Promise<any[]> {
        return Promise.all(MOCKS.map(async (m) => {
            const r = this.rt.get(m.id)!;
            if (!r.child && r.state !== 'stopped' && r.state !== 'failing') {
                const up = await listening(m.port);
                if (up && r.owner !== 'external') { r.state = 'up'; r.owner = 'external'; r.pid = await pidOnPort(m.port); }
                // Un externo caído conserva su dueño: el vigilante (`watchdog`) lo vuelve a levantar.
                if (!up && r.state === 'up') { r.state = 'down'; r.pid = null; if (r.owner !== 'external') r.owner = null; }
            }
            return {
                id: m.id, label: m.label, port: m.port, needs: m.needs, state: r.state, owner: r.owner, pid: r.pid,
                startedAt: r.startedAt, restarts: r.restarts.length, staleCode: r.staleCode, lastExit: r.lastExit,
                lastLine: tailLines(logFileOf(m.id), 1)[0] ?? r.log[r.log.length - 1] ?? '',
                // Los que tienen un servicio de verdad detrás: su modo y si ese servicio contesta.
                real: m.real ? { label: m.real.label, url: m.real.url, up: await realUp(m.real.health), mode: mockMode(m.id) } : null,
            };
        }));
    }

    /** Las últimas líneas, del archivo: ahí escriben el mock (sea del panel o externo) y el supervisor. */
    log(id: string, n = 200): string[] {
        const r = this.rt.get(id);
        if (!r) return [];
        const lines = tailLines(logFileOf(id), n);
        if (lines.length) return lines;
        return r.owner === 'external' ? ['(lo levantó otro proceso y no dejó log en ' + logFileOf(id) + ')'] : r.log.slice(-n);
    }

    /** Al apagarse el panel: sólo los que levantó él. Los externos siguen. */
    shutdown(): void {
        if (this.watchdogTimer) clearInterval(this.watchdogTimer);
        for (const w of this.watchers) w.close();
        for (const r of this.rt.values()) { r.stopping = true; r.child?.kill('SIGTERM'); }
    }
}
