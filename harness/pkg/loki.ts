// loki.ts — FORENSE de una solicitud contra los logs de legacy-backend.
//
// POR QUÉ EXISTE, y por qué NO es una fuente de aserción:
//   `trace.ts` contrasta el front con la BD: dice DÓNDE estuvo el usuario y en qué estado quedó la
//   solicitud. Lo que no puede decir es POR QUÉ. Una regla que excluyó un lender no mueve ningún estado;
//   un reintento de KYC que agotó el rate limit tampoco. Eso solo existe en los logs.
//   Acá se responde "por qué", y NADA más: el veredicto sigue siendo el de `trace.ts`. Afirmar sobre
//   logs fabrica tests flaky, porque la ausencia de una línea tiene cuatro causas indistinguibles
//   (no se logueó · el level la filtró · el batch no hizo flush · lag de ingesta). Por eso este módulo
//   IMPRIME y DEVUELVE, nunca lanza ni falla.
//
// EL JOIN ES DE DOS FASES, y no hay atajo (medido el 2026-08-04 contra producción):
//   · el `user_request_id` es lo que abarca el flujo, pero solo aparece en ~8% de las líneas, dentro del
//     `context` — no es etiqueta, así que no se puede buscar por índice;
//   · el `trace_id` SÍ es etiqueta (búsqueda indexada, barata), pero cubre UNA petición HTTP: ~18 líneas,
//     ~15s. Una solicitud real usa entre 6 y 15 traces distintos.
//   Entonces: (1) ANCLAS — buscar las líneas que traen el uReq y quedarse con sus trace_id; (2) EXPANSIÓN
//   — traer esos traces completos por etiqueta. En la medición eso llevó 85 líneas a 405 (×4.8).
//
// ⚠ SOLO legacy-backend. El trace_id NO se propaga entre servicios: `legacy-backend` y
//   `legacy-application` no comparten ni un trace, y los microservicios Go no emiten `trace_id` en
//   absoluto. Prometer "cruza los 15 servicios" sería mentira; se declara el límite y se muestra.
//
// ⚠ LA COBERTURA NO SE PUEDE PROBAR. Solo se descubren traces que tengan al menos UNA línea con el uReq
//   en su context. Una petición que nunca lo loguea es invisible acá, y no hay forma de contar las que
//   faltan. Por eso el bloque de cobertura dice de qué anclas salió cada trace: es lo único honesto.
//
// CONVENCIÓN: identificadores en inglés, comentarios y texto visible en español.

import { execFile, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { env, TARGET } from './env.ts';

// ─── configuración ──────────────────────────────────────────────────────────────────────────────────
//
// QUÉ Loki atiende cada ambiente, con qué credenciales y con qué filtro de `environment` NO lo decide el
// harness: lo decide `connectors/logs`, y se le pregunta por `bin/pg`. Hasta el 2026-09-24 el harness
// tenía su propio cliente HTTP y sus propias claves (`E2E_LOKI_URL/USER/TOKEN/ENV`), y ya no coincidían
// con las del trazador: para `qa` el harness filtraba `environment=qa`, un valor que ese stack no tiene
// (los hay `development`, `local` y `testing`), así que el forense de qa leía CERO siempre.
// Lo que sigue siendo del harness son sus perillas: si la forense corre, cuánto espera el flush y cuánto
// ensancha la ventana.

const PG = fileURLToPath(new URL('../../bin/pg', import.meta.url));
const pgAsync = promisify(execFile);

/** Lo que `pg logs config` dice del ambiente. Sin secretos: el token no sale del conector. */
type PgLogsConfig = { url: string; env: string; service: string; local: boolean; hasCredentials: boolean; missing: string };

function pgLogsConfig(): PgLogsConfig {
    try {
        const out = execFileSync(PG, ['logs', 'config', '--target', TARGET], { encoding: 'utf8', timeout: 120_000 });
        return JSON.parse(out) as PgLogsConfig;
    } catch (e) {
        const err = e as { stderr?: string; message?: string };
        const why = (err.stderr || err.message || String(e)).trim().split('\n').pop();
        return { url: '', env: '', service: '', local: false, hasCredentials: false, missing: `bin/pg no pudo decir qué Loki atiende ${TARGET}: ${why}` };
    }
}

/** El cuerpo de Loki tal cual, por el conector. Un error trae el motivo que ya tradujo el conector. */
async function lokiRaw(path: string, params: Record<string, string>): Promise<string> {
    const args = ['logs', 'raw', '--target', TARGET, '--path', path];
    for (const [k, v] of Object.entries(params)) args.push('--param', `${k}=${v}`);
    try {
        const { stdout } = await pgAsync(PG, args, { encoding: 'utf8', timeout: 90_000, maxBuffer: 64 << 20 });
        return stdout;
    } catch (e) {
        const err = e as { stderr?: string; message?: string };
        throw new Error((err.stderr || err.message || String(e)).trim().replace(/^pg: /, ''));
    }
}

export type LokiConfig = {
    enabled: boolean;
    /** La URL que atiende este ambiente, para mostrar y para saber si es el Loki de esta máquina. */
    url: string;
    /** ¿Tiene credenciales? (Un Loki local no las pide.) El valor no sale del conector. */
    hasCredentials: boolean;
    /** Por qué el conector dice que no se puede leer, o vacío. Incluye la guarda de `local` → remoto. */
    missing: string;
    /** Espera antes de consultar: LokiHandler batchea de a 100 y flushea al morir el proceso. */
    settleMs: number;
    /** Ensancha la ventana a los dos lados: el reloj del Mac y el del servidor no coinciden. */
    padMs: number;
    /**
     * Valores de `environment` de ESTE target, como alternativa de regex (`development|develop`).
     *
     * NO es un lujo: dev, qa y staging comparten el stack de Loki Y la base de datos, así que un mismo uReq
     * puede tener líneas de más de uno, y sin distinguirlas el forense mezcla qué CÓDIGO atendió la
     * solicitud. Vacío = no filtrar. El desglose por ambiente se reporta SIEMPRE, filtre o no.
     */
    env: string;
};

export function lokiConfig(): LokiConfig {
    const pc = pgLogsConfig();
    return {
        enabled: env('E2E_LOKI_ENABLED', 'false') === 'true',
        url: pc.url,
        hasCredentials: pc.hasCredentials,
        missing: pc.missing,
        settleMs: Number(env('E2E_LOKI_SETTLE_MS', '10000')) || 0,
        padMs: Number(env('E2E_LOKI_PAD_MS', '60000')) || 0,
        env: (pc.env || '').trim(),
    };
}

/**
 * Por qué no se puede consultar, en una frase lista para imprimir. `null` = se puede.
 *
 * Qué falta y la guarda de `local` leyendo un Loki REMOTO —que mostraría la solicitud de otra persona,
 * porque la base local es un dump de dev y los ids se solapan— las decide el conector (`Missing`, en
 * `connectors/logs`): acá sólo se suma la perilla propia del harness.
 */
export function whyNot(c: LokiConfig): string | null {
    if (!c.enabled) return 'E2E_LOKI_ENABLED no está en true';
    if (c.missing) return c.missing;
    return null;
}

/** ¿La URL apunta a un Loki de esta máquina? `host.docker.internal` cuenta: es cómo lo ve el contenedor. */
export const isLocalLoki = (u: string) =>
    /(^|\/\/)(localhost|127\.0\.0\.1|\[::1\]|host\.docker\.internal)(:|\/|$)/.test(u.trim());

// ─── transporte ─────────────────────────────────────────────────────────────────────────────────────

/** Una línea de Loki, ya parseada. `ctx` es el `context` de LokiHandler cuando es objeto. */
export type Line = {
    ts: number;                   // epoch ms
    service: string;
    level: string;
    traceId: string;
    spanId: string;
    /** Convención Laravel (`LokiHandler`, viene de `APP_ENV`). */
    environment: string;
    /** Convención OTel de los microservicios Go. Conviven las dos, así que se guardan las dos. */
    deploymentEnvironment: string;
    msg: string;
    ctx: Record<string, unknown>;
    raw: string;
};

const ns = (ms: number) => `${Math.round(ms)}000000`;

/**
 * Los valores REALES de una etiqueta en la ventana. Existe para poder contestar la pregunta que un
 * filtro vacío no contesta: ¿no hay líneas, o el filtro no puede encontrarlas?
 *
 * ⚠ Loki devuelve los valores de la VENTANA pedida, no del stack: una etiqueta cuyo servicio no logueó
 * en esas horas no aparece. Por eso esto sólo sirve para DESMENTIR un filtro (si el valor no está en una
 * ventana donde sí hay líneas, ese filtro no matcheó nada acá), no para afirmar que no existe nunca.
 */
async function labelValues(c: LokiConfig, label: string, fromMs: number, toMs: number): Promise<string[]> {
    try {
        const body = JSON.parse(await lokiRaw(`label/${label}/values`, { start: ns(fromMs), end: ns(toMs) })) as { data?: string[] };
        return (body.data ?? []).sort();
    } catch {
        return [];   // el diagnóstico es un extra: si falla, se sigue como antes
    }
}

async function query(c: LokiConfig, logql: string, fromMs: number, toMs: number, limit = 5000): Promise<Line[]> {
    const rawText = await lokiRaw('query_range', {
        query: logql, start: ns(fromMs), end: ns(toMs), limit: String(limit), direction: 'forward',
    });
    const body = JSON.parse(rawText) as { data?: { result?: Array<{ stream: Record<string, string>; values: [string, string][] }> } };

    const out: Line[] = [];
    for (const st of body.data?.result ?? []) {
        for (const [tsNano, raw] of st.values) {
            let msg = raw, ctx: Record<string, unknown> = {};
            try {
                const obj = JSON.parse(raw) as { message?: string; context?: unknown };
                if (typeof obj.message === 'string') msg = obj.message;
                if (obj.context && typeof obj.context === 'object' && !Array.isArray(obj.context)) {
                    ctx = obj.context as Record<string, unknown>;
                }
            } catch { /* línea no-JSON: se muestra cruda */ }
            out.push({
                ts: Number(tsNano.slice(0, 13)),
                service: st.stream.service_name ?? st.stream.app ?? '?',
                level: st.stream.level ?? st.stream.detected_level ?? '?',
                traceId: st.stream.trace_id ?? '',
                spanId: st.stream.span_id ?? '',
                environment: st.stream.environment ?? '',
                deploymentEnvironment: st.stream.deployment_environment ?? '',
                msg: msg.trim(), ctx, raw,
            });
        }
    }
    return out.sort((a, b) => a.ts - b.ts);
}

// ─── el join de dos fases ───────────────────────────────────────────────────────────────────────────

export type Coverage = {
    lineasConTexto: number;                        // cuántas líneas mencionaban el uReq
    anclas: Record<string, string[]>;              // traceId → campos del context donde apareció
    traces: string[];
    lineas: number;
    /** Cuántas líneas por valor de `environment`. Si hay más de uno, el uReq lo tocaron dos ambientes. */
    ambientes: Record<string, number>;
    /** El filtro que se aplicó, para poder decir qué se dejó afuera. */
    filtroEnv: string;
    /**
     * El filtro CONFIGURADO, cuando resultó no existir como valor de `environment` en este stack.
     *
     * Existe porque un filtro que no matchea nada no falla: devuelve vacío, y el vacío se lee como «el
     * backend no logueó». Medido el 2026-09-18: `E2E_LOKI_ENV=qa` —el que traen `.env.staging` y
     * `.env.qa`— no existe entre los valores del stack (`development`, `local`, `testing`), así que esos
     * targets leían CERO siempre y el runner lo atribuía a «la atendió otra rama de código».
     */
    filtroInexistente?: string;
    /** Los valores reales de `environment` en la ventana, cuando hubo que desmentir al filtro. */
    valoresEnv?: string[];
    /** true = no había `trace_id`, así que solo se ven las líneas que nombran el uReq (ver `anclar`). */
    degradado: boolean;
    /** true = correlación por VENTANA DE TIEMPO, no por uReq. Solo con Loki local (ver `forense`). */
    porVentana: boolean;
};

/** El ambiente de una línea, mirando las DOS convenciones: Laravel usa `environment`, OTel
 *  `deployment_environment`, y en este stack conviven (más `develop` vs `development`, ya en los datos). */
const environmentOf = (l: Line) => l.environment || l.deploymentEnvironment || '(sin ambiente)';

/**
 * FASE 1 — anclas. Busca el uReq como TEXTO (es lo único que Loki puede filtrar sin índice) y después
 * confirma que aparezca como VALOR de un campo del context. Ese segundo filtro no es paranoia: sin él,
 * un `document_number` o un `user_id` que contenga los mismos dígitos ancla un trace ajeno, y el forense
 * termina explicando la solicitud de otra persona.
 */
async function anchor(c: LokiConfig, ureq: string, fromMs: number, toMs: number) {
    const rawOnes = await query(c, `{service_name=~".+"} |= "${ureq}"`, fromMs, toMs);
    const anchors: Record<string, string[]> = {};
    const withoutTrace: Line[] = [];
    for (const l of rawOnes) {
        const fields = Object.entries(l.ctx).filter(([, v]) => String(v) === ureq).map(([k]) => k);
        if (!fields.length) continue;
        // Sin `trace_id` no se puede expandir, pero la línea igual es del uReq: se guarda para el modo
        // degradado en vez de descartarla. Descartarla era decir "cero anclas" habiendo evidencia.
        if (!l.traceId) { withoutTrace.push(l); continue; }
        anchors[l.traceId] = [...new Set([...(anchors[l.traceId] ?? []), ...fields])];
    }
    return { crudas: rawOnes, anclas: anchors, sinTrace: withoutTrace };
}

/** FASE 2 — expansión: cada trace anclado, completo, por etiqueta (indexado y barato). */
export async function forensic(c: LokiConfig, ureq: string | number, windowMs: number) {
    const toMs = Date.now() + c.padMs;
    const fromMs = toMs - windowMs - c.padMs;
    const id = String(ureq);

    const { crudas: rawOnes, anclas: anchors, sinTrace: withoutTrace } = await anchor(c, id, fromMs, toMs);
    const traces = Object.keys(anchors);

    /**
     * Filtra por ambiente, y si el filtro se lleva TODO por delante pregunta si ese valor existe.
     *
     * La consulta extra se paga sólo cuando cambiaría la respuesta: si el filtro dejó algo, no hay nada
     * que desmentir. Y cuando no existe se cae a NO filtrar —un filtro que no matchea nada es peor que
     * ninguno— y se deja escrito en la cobertura para que el resumen lo diga en vez de dejar creer que
     * el backend no logueó. Es la misma guarda que el trazador ya tenía y a este runner le faltaba.
     */
    const byEnvironment = async (ls: Line[]): Promise<{ lineas: Line[]; extra: Partial<Coverage> }> => {
        if (!c.env || !ls.length) return { lineas: ls, extra: { filtroEnv: c.env } };
        const re = new RegExp(`^(?:${c.env})$`);
        const filtered = ls.filter((l) => re.test(environmentOf(l)));
        if (filtered.length) return { lineas: filtered, extra: { filtroEnv: c.env } };
        const values = await labelValues(c, 'environment', fromMs, toMs);
        if (values.length && !c.env.split('|').some((v) => values.includes(v.trim()))) {
            return { lineas: ls, extra: { filtroEnv: '', filtroInexistente: c.env, valoresEnv: values } };
        }
        return { lineas: filtered, extra: { filtroEnv: c.env } };
    };
    const emptyOne = (extra: Partial<Coverage> = {}): Coverage => ({
        lineasConTexto: rawOnes.length, anclas: {}, traces: [], lineas: 0,
        ambientes: {}, filtroEnv: c.env, degradado: false, porVentana: false, ...extra,
    });

    // MODO VENTANA — último recurso, y SOLO con un Loki local. Si no hay ni una línea que nombre el uReq,
    // en un Loki local igual se puede mostrar lo que se logueó en la ventana de la corrida: sos el único
    // que escribe ahí, así que "lo que pasó en esos minutos" es tu corrida. Contra un Loki compartido esto
    // sería una fuente de diagnósticos falsos (verías la corrida de otro), y por eso está atado a
    // `isLocalLoki` y NO a una perilla: una opción que se puede prender es una opción que alguien prende.
    // Se marca como correlación por TIEMPO, no por uReq, para que nadie lo lea como lo mismo.
    if (!traces.length && !withoutTrace.length && isLocalLoki(c.url)) {
        const sel = c.env ? `{environment=~"${c.env}"}` : '{service_name=~".+"}';
        const all = await query(c, sel, fromMs, toMs);
        if (all.length) {
            const environments: Record<string, number> = {};
            for (const l of all) { const a = environmentOf(l); environments[a] = (environments[a] ?? 0) + 1; }
            return {
                lineas: all,
                cobertura: {
                    lineasConTexto: rawOnes.length, anclas: {}, traces: [], lineas: all.length,
                    ambientes: environments, filtroEnv: c.env, degradado: true, porVentana: true,
                },
            };
        }
    }

    // MODO DEGRADADO — sin `trace_id` no hay fase 2, pero las líneas del uReq siguen siendo evidencia.
    // Pasa de verdad y no es un caso raro: el `trace_id` solo entra al log si Tempo/OTel está inicializado
    // (`GrafanaServiceProvider::configureLogging` lo agrega SOLO si `grafana.tempo.enabled`, y
    // `initializeOpenTelemetry` sale temprano sin `GRAFANA_TEMPO_ENDPOINT`). O sea: un backend que empuja a
    // Loki sin Tempo —el caso de una máquina local— produce líneas perfectamente útiles y no joinables.
    // Devolver "cero anclas" ahí sería mentir teniendo la evidencia en la mano.
    if (!traces.length) {
        if (!withoutTrace.length) return { lineas: [] as Line[], cobertura: emptyOne() };
        const environments: Record<string, number> = {};
        for (const l of withoutTrace) { const a = environmentOf(l); environments[a] = (environments[a] ?? 0) + 1; }
        const { lineas: lines, extra } = await byEnvironment(withoutTrace);
        return {
            lineas: lines,
            cobertura: {
                lineasConTexto: rawOnes.length, anclas: {}, traces: [],
                lineas: lines.length, ambientes: environments, filtroEnv: c.env, degradado: true, porVentana: false, ...extra,
            },
        };
    }

    const all = await query(c, `{trace_id=~"${traces.join('|')}"}`, fromMs, toMs);

    // El desglose por ambiente se calcula sobre TODO lo traído, antes de filtrar: es la única forma de
    // poder decir "también hay líneas de qa para este uReq" en vez de esconderlas.
    const environments: Record<string, number> = {};
    for (const l of all) {
        const a = environmentOf(l);
        environments[a] = (environments[a] ?? 0) + 1;
    }
    const { lineas: lines, extra } = await byEnvironment(all);

    return {
        lineas: lines,
        cobertura: {
            lineasConTexto: rawOnes.length, anclas: anchors, traces, lineas: lines.length, ambientes: environments,
            filtroEnv: c.env, degradado: false, porVentana: false, ...extra,
        },
    };
}

// ─── el resumen ─────────────────────────────────────────────────────────────────────────────────────
//
// Las reglas de colapso NO son de gusto: salen de medir una solicitud real (405 líneas). Cada
// invocación de controller escribe 3-6 líneas ceremoniales (`entered` · `received input parameters` ·
// `forwarding to X`), el mismo error se repite en cada reintento, y cada lender evaluado gasta dos
// líneas (`Evaluando` + `Resultado`). Colapsando eso se pasa de 405 líneas a ~35 sin perder señal.

/** `Clase::metodo` al inicio del mensaje — es el nombre del paso. */
const STEP = /^([A-Za-z][\w\\]*?(?:Controller|Service|Repository|Orchestrator))::(\w+)/;

export type Step = { ts: number; nombre: string; lineas: number; durMs: number; error?: string };
export type Failure = { code: string; sub?: string; msg: string; veces: number; desde: number; hasta: number; ctx: Record<string, unknown> };

/**
 * Una entidad evaluada. `ruleId` es la regla del VEREDICTO y sale SOLO de la línea «Resultado de
 * evaluación de reglas para entidad» — no de cualquier línea que traiga un `rule_id`.
 *
 * Esa distinción no es cosmética: un lender puede tener además `CATEGORY_RULE_REJECTED` con OTRA regla.
 * Tomar el último `rule_id` visto mostraba «regla 95 · aprobado» para el lender 139, emparejando el
 * veredicto con la regla que justamente había rechazado una categoría. Las rechazadas van aparte, que es
 * su lugar: son un detalle interesante (una categoría cayó aunque la entidad quedó aprobada), no el fallo.
 */
export type Entity = {
    lenderId: string;
    nombre?: string;
    ruleId?: string;
    result?: string;
    categoriasRechazadas: string[];
};

export type Summary = {
    ureq: string;
    identidad: Record<string, string>;
    pasos: Step[];
    fallas: Failure[];
    entidades: Entity[];
    tramos: Array<{ traceId: string; ts: number; lineas: number; durMs: number; huecoMs: number }>;
    porNivel: Record<string, number>;
    cobertura: Coverage;
};

/**
 * Etiqueta para una falla que NO trae `error_code`. Existe porque «(sin código)» repetido tres veces no
 * distingue un rate limit de un 401 de un proveedor — y son diagnósticos opuestos. Se saca del mensaje,
 * que en esos casos ya dice lo que pasó.
 */
function failureLabel(msg: string): string {
    const http = /status code (\d{3})/.exec(msg);
    if (http) return `HTTP ${http[1]}`;
    const onbValue = /\b(ONB\d{3}|[A-Z]{2,}_[A-Z_]{3,})\b/.exec(msg);
    if (onbValue) return onbValue[1];
    return msg.split(/[:\n]/)[0].slice(0, 44).trim() || '(sin código)';
}

/** Saca el primer valor no vacío de una lista de claves del context. */
function pick(ctx: Record<string, unknown>, keys: string[]): string | undefined {
    for (const k of keys) {
        const v = ctx[k];
        if (v !== undefined && v !== null && String(v) !== '') return String(v);
    }
    return undefined;
}

export function summarize(ureq: string, lines: Line[], coverage: Coverage): Summary {
    const identity: Record<string, string> = {};
    const byLevel: Record<string, number> = {};
    const stepsMap = new Map<string, Step>();
    const failuresMap = new Map<string, Failure>();
    const entities = new Map<string, Entity>();
    const byTrace = new Map<string, Line[]>();

    for (const l of lines) {
        byLevel[l.level] = (byLevel[l.level] ?? 0) + 1;
        byTrace.set(l.traceId, [...(byTrace.get(l.traceId) ?? []), l]);

        // Identidad: lo primero que aparezca gana; sirve para saber DE QUIÉN es esta solicitud.
        for (const [dst, keys] of [
            ['user_id', ['user_id', 'user.id']], ['documento', ['document_number']],
            ['tipo_doc', ['document_type']], ['sucursal', ['partner_branch_id']],
            ['telefono', ['cell_phone']], ['monto', ['amount']],
        ] as const) {
            if (!identity[dst]) { const v = pick(l.ctx, keys as unknown as string[]); if (v) identity[dst] = v; }
        }

        // ── pasos: una línea por invocación de controller/servicio, no 3-6 ──
        const m = STEP.exec(l.msg);
        if (m) {
            const name = `${m[1].split('\\').pop()}::${m[2]}`;
            const prev = stepsMap.get(name);
            const err = pick(l.ctx, ['error_code']);
            stepsMap.set(name, {
                ts: prev?.ts ?? l.ts,
                nombre: name,
                lineas: (prev?.lineas ?? 0) + 1,
                durMs: l.ts - (prev?.ts ?? l.ts),
                error: err ?? prev?.error,
            });
        }

        // ── fallas: deduplicadas por código, con contador y rango ──
        const code = pick(l.ctx, ['error_code']) ?? failureLabel(l.msg);
        const isError = l.level === 'error';
        if (isError || pick(l.ctx, ['error_code'])) {
            const sub = pick(l.ctx, ['error_subcode', 'subcode']);
            const key = `${code}|${sub ?? ''}`;
            const prev = failuresMap.get(key);
            const cleanOne: Record<string, unknown> = {};
            for (const [k, v] of Object.entries(l.ctx)) {
                if (k === 'headers' || typeof v === 'object') continue;
                cleanOne[k] = v;
            }
            failuresMap.set(key, {
                code, sub, msg: prev?.msg ?? l.msg,
                veces: (prev?.veces ?? 0) + 1,
                desde: prev?.desde ?? l.ts, hasta: l.ts,
                ctx: prev?.ctx ?? cleanOne,
            });
        }

        // ── entidades: `Evaluando`+`Resultado` colapsan a una fila por lender ──
        const lenderId = pick(l.ctx, ['lender_id']);
        if (lenderId && /reglas para entidad|CATEGORY_|RULE_|QUOTA_/i.test(l.msg)) {
            const prev = entities.get(lenderId) ?? { lenderId, categoriasRechazadas: [] };
            const rule = pick(l.ctx, ['rule_id']);
            // El veredicto SOLO se lee de la línea «Resultado de evaluación»; las demás no lo tienen.
            const isVerdict = /Resultado de evaluaci/i.test(l.msg);
            const categoryRejection = /CATEGORY_RULE_REJECTED/i.test(l.msg);
            entities.set(lenderId, {
                lenderId,
                nombre: pick(l.ctx, ['lender_name']) ?? prev.nombre,
                ruleId: isVerdict ? (rule ?? prev.ruleId) : prev.ruleId,
                result: isVerdict ? (pick(l.ctx, ['result', 'resultado']) ?? prev.result) : prev.result,
                categoriasRechazadas: categoryRejection && rule && !prev.categoriasRechazadas.includes(rule)
                    ? [...prev.categoriasRechazadas, rule]
                    : prev.categoriasRechazadas,
            });
        }
    }

    // ── tramos: los traces en orden, con el silencio entre uno y otro (= el usuario en una pantalla) ──
    const segments = [...byTrace.entries()]
        .map(([traceId, ls]) => ({ traceId, ts: ls[0].ts, fin: ls[ls.length - 1].ts, lineas: ls.length }))
        .sort((a, b) => a.ts - b.ts)
        .map((t, i, arr) => ({
            traceId: t.traceId, ts: t.ts, lineas: t.lineas,
            durMs: t.fin - t.ts,
            huecoMs: i === 0 ? 0 : t.ts - arr[i - 1].fin,
        }));

    return {
        ureq, identidad: identity, porNivel: byLevel, cobertura: coverage,
        pasos: [...stepsMap.values()].sort((a, b) => a.ts - b.ts),
        fallas: [...failuresMap.values()].sort((a, b) => a.desde - b.desde),
        entidades: [...entities.values()],
        tramos: segments,
    };
}

// ─── expectativa por ramal ──────────────────────────────────────────────────────────────────────────
//
// El mapa del recorrido NO se duplica acá: los nombres de ramal son los de `panel/steps.json`
// (agregador · creditopx · redirect) y el ramal se resuelve del `response_type` del lender en la BD,
// como ya lo hace `pkg/close.ts`. Lo único que vive acá es qué se WAIT ver en los logs por ramal, y a
// nivel `service_name` —no de clase— porque la instrumentación no es global: `Modules\Loans` no emite
// Starting/Ending, así que exigir clases produciría falsas alarmas en cascada.

export type Lane = 'creditopx' | 'agregador' | 'redirect';

export function laneOfRt(rt: number): Lane {
    if (rt === 2 || rt === 3 || rt === 4) return 'creditopx';
    if (rt === 1) return 'agregador';
    return 'redirect';
}

export const EXPECTED: Record<Lane, { nota: string }> = {
    creditopx: { nota: 'decide in-platform en legacy-backend; preapprovals-service no es central' },
    agregador: { nota: 'la API externa del lender decide: debería haber consulta al proveedor' },
    redirect: { nota: 'el desenlace es externo (UTM/redirect): puede no haber decisión en los logs' },
};

// ─── disparo automático al cerrar una corrida ───────────────────────────────────────────────────────

/**
 * La forma del veredicto de `trace.ts`, declarada estructuralmente en vez de importada a propósito:
 * `trace.ts` arrastra `db.ts` (driver de MySQL) y este módulo es HTTP puro. La dependencia iría al revés
 * de lo que conviene — el forense no debe poder romperse porque la BD no responde.
 */
export type MinVerdict = { existe: boolean; ok: boolean; malo: boolean; miente: string[] };

/**
 * Lo llaman los dos runners DESPUÉS de `veredicto()`, y no cambia nada de él: si la corrida cerró bien,
 * ni consulta. Explicar un éxito no le sirve a nadie y cada corrida pagaría el settle + la query.
 *
 * Es best-effort de punta a punta: cualquier error se traga. Un forense que tumba la corrida que venía a
 * explicar es peor que no tenerlo.
 */
export async function forensicOnClose(
    ureq: number | string,
    v: MinVerdict,
    opts: { ramal?: Lane; ventanaMs?: number; pii?: boolean } = {},
): Promise<void> {
    const failed = !v.existe || v.malo || v.miente.length > 0;
    const halfway = v.existe && !v.ok && !v.malo;
    if (!failed && !halfway) return;                       // cerró como se pedía: no hay nada que explicar
    if (!ureq || Number(ureq) <= 0) return;

    const c = lokiConfig();
    const no = whyNot(c);
    if (no) {
        console.log('');
        log(gray(`(sin forense de logs: ${no})`));
        return;
    }

    try {
        if (c.settleMs > 0) {
            // El aviso importa: 10s de silencio después del veredicto se leen como que el proceso se colgó.
            log(gray(`esperando ${Math.round(c.settleMs / 1000)}s el flush de logs antes de consultar Loki…`));
            await new Promise((r) => setTimeout(r, c.settleMs));
        }
        const { lineas: lines, cobertura: coverage } = await forensic(c, ureq, opts.ventanaMs ?? 2 * 3600_000);
        if (!lines.length) {
            console.log('');
            log(gray(`(el forense no encontró logs para el uReq ${ureq}: `
                + `${coverage.lineasConTexto} líneas lo mencionaban, ${coverage.traces.length} traces anclados)`));
            return;
        }
        printForensic(summarize(String(ureq), lines, coverage), opts.ramal, { pii: opts.pii });
    } catch (e) {
        console.log('');
        log(gray(`(el forense de logs falló, y no afecta el veredicto: ${(e as Error).message.slice(0, 120)})`));
    }
}

// ─── render ─────────────────────────────────────────────────────────────────────────────────────────
//
// El renderer vive acá y no en el runner por la misma razón que `veredicto()` vive en trace.ts: si el
// camino rápido y el post-mortem imprimen distinto, comparar dos corridas deja de ser diagnóstico.

const useColor = process.env.FORCE_COLOR !== '0' && (!!process.stdout.isTTY || !!process.env.FORCE_COLOR);
const c = (code: string, s: string) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s);
const bold = (s: string) => c('1', s);
const gray = (s: string) => c('90', s);
const red = (s: string) => c('31', s);
const yellow = (s: string) => c('33', s);
const green = (s: string) => c('32', s);

const log = (s = '') => console.log(s ? `  ▸ ${s}` : '');
const time = (ms: number) => new Date(ms).toLocaleTimeString('es-CO', { hour12: false }) +
    '.' + String(ms % 1000).padStart(3, '0');
const dur = (ms: number) => (ms >= 10_000 ? `${(ms / 1000).toFixed(0)}s` : ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${ms}ms`);

/**
 * Imprime el bloque forense. NO decide nada: el veredicto es el de `trace.ts`. El orden está pensado
 * para leerse de arriba hacia abajo y parar cuando ya entendiste — primero QUÉ falló, después el
 * recorrido, y al final la cobertura con sus límites.
 */
export function printForensic(r: Summary, lane?: Lane, opts: { pii?: boolean } = {}): void {
    console.log('');
    log(bold(`── FORENSE · uReq ${r.ureq} · Loki (legacy-backend) ──`));

    // Cédula y teléfono van enmascarados por default: contra producción esto es data de una persona
    // real, y un bloque forense termina pegado en un ticket o en una captura. El sidecar de .runs/
    // guarda el valor completo (es local y ya es el convenio para el volcado), y `--pii` lo muestra
    // acá cuando de verdad hace falta correlacionar a mano.
    const mask = (v: string) => (v.length <= 6 ? v : `${v.slice(0, 3)}${'*'.repeat(v.length - 6)}${v.slice(-3)}`);
    // Por NOMBRE de clave y no por lista fija de campos: el mismo dato aparece como `documento` en la
    // cabecera y como `document_number` dentro del context de una falla. Enmascarar solo uno de los dos
    // es no enmascarar nada.
    // Las dos lenguas a propósito: las claves del context son en inglés (`document_number`, `cell_phone`)
    // y las de la cabecera que arma `resumir()` son en español (`documento`, `telefono`). Cubrir solo una
    // deja la mitad de los datos sensibles al aire — que es justo lo que pasó en la primera versión.
    const isSensitive = (k: string) => /document|cedula|phone|cell|telefono|email|correo/i.test(k);
    const vista = (k: string, v: string) => (!opts.pii && isSensitive(k) ? mask(v) : v);
    // Los mensajes traen JSON multilínea (el 401 de un proveedor, por ejemplo) y eso rompe el bloque.
    const plain = (s: string, n: number) => s.replace(/\s+/g, ' ').trim().slice(0, n);

    const idParts = Object.entries(r.identidad).map(([k, v]) => `${k} ${vista(k, v)}`);
    if (idParts.length) log(`   ${idParts.join(' · ')}${!opts.pii ? gray('   (--pii para ver cédula/teléfono)') : ''}`);
    if (lane) log(gray(`   ramal ${lane}: ${EXPECTED[lane].nota}`));

    const levels = Object.entries(r.porNivel).map(([k, v]) => `${k} ${v}`).join(' · ');
    log(gray(`   ${r.cobertura.lineas} líneas en ${r.cobertura.traces.length} traces · ${levels}`));

    // ── FALLAS primero: es la razón por la que alguien abre esto ──
    if (r.fallas.length) {
        console.log('');
        log(red(bold(`── ${r.fallas.length} FALLA(S) ──`)));
        for (const f of r.fallas) {
            const range = f.veces > 1 ? ` ${yellow(`×${f.veces}`)} (${time(f.desde)} → ${time(f.hasta)})` : ` (${time(f.desde)})`;
            const codeValue = f.code + (f.sub ? `/${f.sub}` : '');
            log(`   ${red(codeValue)}${range}`);
            log(gray(`      ${plain(f.msg, 130)}`));
            const ctx = Object.entries(f.ctx).filter(([k]) => !/^(user_request_id|user_id)$/.test(k));
            if (ctx.length) log(gray(`      ${plain(ctx.map(([k, v]) => `${k}=${vista(k, String(v))}`).join(' '), 160)}`));
        }
    } else {
        console.log('');
        log(green('── sin fallas en los logs de esta solicitud ──'));
    }

    // ── decisiones por entidad: la cascada que la BD no muestra ──
    if (r.entidades.length) {
        console.log('');
        log(bold(`── ${r.entidades.length} ENTIDAD(ES) EVALUADA(S) ──`));
        for (const e of r.entidades) {
            const res = e.result === 'aprobado' ? green(e.result) : e.result ? yellow(e.result) : gray('(sin veredicto)');
            const cat = e.categoriasRechazadas.length
                ? gray(`  ${e.categoriasRechazadas.length} categoría(s) rechazada(s): regla ${e.categoriasRechazadas.join(', ')}`)
                : '';
            log(`   ${String(e.lenderId).padStart(4)} ${(e.nombre ?? '?').slice(0, 38).padEnd(38)} regla ${String(e.ruleId ?? '—').padEnd(6)} ${res}${cat}`);
        }
    }

    // ── recorrido del backend: un renglón por paso, no las 3-6 líneas ceremoniales ──
    if (r.pasos.length) {
        console.log('');
        log(bold('── RECORRIDO (backend) ──'));
        for (const p of r.pasos) {
            const err = p.error ? red(`  ← ${p.error}`) : '';
            log(`   ${time(p.ts)}  ${p.nombre.slice(0, 52).padEnd(52)} ${gray(`${p.lineas} líneas`)}${err}`);
        }
    }

    // ── tramos: los huecos son el usuario mirando una pantalla ──
    if (r.tramos.length > 1) {
        console.log('');
        log(bold('── TRAMOS (una petición HTTP cada uno) ──'));
        for (const t of r.tramos) {
            const gap = t.huecoMs > 3000 ? yellow(`  +${dur(t.huecoMs)} de silencio antes`) : '';
            log(gray(`   ${time(t.ts)}  ${t.traceId.slice(0, 12)}…  ${String(t.lineas).padStart(3)} líneas  ${dur(t.durMs).padStart(6)}`) + gap);
        }
    }

    // ── cobertura: lo que NO se puede probar, dicho ──
    console.log('');
    log(bold('── COBERTURA (leer antes de concluir de una ausencia) ──'));
    log(gray(`   ${r.cobertura.lineasConTexto} líneas mencionaban «${r.ureq}» → ${r.cobertura.traces.length} traces anclados → ${r.cobertura.lineas} líneas`));
    const fields = [...new Set(Object.values(r.cobertura.anclas).flat())];
    log(gray(`   anclado por: ${fields.join(', ') || '(ninguno)'}`));

    // Dev y staging comparten stack Y base de datos: si el mismo uReq tiene líneas de dos ambientes, eso
    // NO es ruido — es que dos ramas de código tocaron la misma solicitud, y hay que saberlo.
    const envName = Object.entries(r.cobertura.ambientes);
    log(gray(`   ambientes: ${envName.map(([k, v]) => `${k} ${v}`).join(' · ') || '(ninguno)'}` +
        (r.cobertura.filtroEnv ? `  · filtro LOKI_ENV=${r.cobertura.filtroEnv}` : '  · sin filtro')));
    // ⚠ EL FILTRO QUE NO MATCHEA NADA. Va ANTES que el resto porque cambia qué significan las otras dos
    // líneas: sin esto, un `E2E_LOKI_ENV` que no existe se lee como «esta solicitud no dejó rastro en tu
    // ambiente» —y peor, el runner lo atribuía a que la atendió otra rama de código—. No es hipotético:
    // `.env.staging` y `.env.qa` traen `qa`, que no es un valor de `environment` en este stack.
    if (r.cobertura.filtroInexistente) {
        log(yellow(`   ⚠ LOKI_ENV=${r.cobertura.filtroInexistente} NO existe como valor de \`environment\` en esta ventana`));
        log(yellow(`     (los que hay: ${(r.cobertura.valoresEnv ?? []).join(' · ') || '(ninguno)'}) — se consultó SIN filtrar.`));
        log(yellow('     Un filtro que no matchea nada devuelve vacío y ese vacío se lee como «no logueó»: por eso'));
        log(yellow(`     esto se dice en vez de contestar cero. Arreglalo en connectors/.env.${TARGET}, o dejalo vacío.`));
        log(yellow('     ⚠ Y mientras tanto estás viendo dev y qa MEZCLADOS: comparten stack y no hay etiqueta que los separe.'));
    }
    const outside = envName.filter(([k]) => r.cobertura.filtroEnv && !new RegExp(`^(?:${r.cobertura.filtroEnv})$`).test(k));
    if (outside.length) {
        log(yellow(`   ⚠ este uReq TAMBIÉN tiene líneas en ${outside.map(([k, v]) => `${k} (${v})`).join(', ')} — `
            + 'dev y staging comparten la BD, así que lo tocaron dos ramas de código. Filtradas acá.'));
    } else if (envName.length > 1 && !r.cobertura.filtroEnv && !r.cobertura.filtroInexistente) {
        log(yellow('   ⚠ hay más de un ambiente y no hay filtro: estás mirando dos ramas de código mezcladas. '
            + `Definí LOKI_ENV en connectors/.env.${TARGET}.`));
    }
    if (r.cobertura.porVentana) {
        log(yellow('   ⚠ CORRELACIÓN POR VENTANA DE TIEMPO, no por uReq: ninguna línea nombra la solicitud,'));
        log(yellow(`     así que esto es TODO lo que se logueó en esos minutos. Vale porque el Loki es local`));
        log(yellow('     y sos el único que escribe; en un Loki compartido serían corridas ajenas.'));
    } else if (r.cobertura.degradado) {
        log(yellow('   ⚠ MODO DEGRADADO: estas líneas NO tienen trace_id, así que no se pudo expandir — solo'));
        log(yellow('     ves las que nombran el uReq, no la petición completa. Falta Tempo/OTel en el backend'));
        log(yellow('     que las emitió (sin GRAFANA_TEMPO_ENDPOINT no se inicializa y el trace nunca entra).'));
    }
    log(gray('   ⚠ solo legacy-backend: el trace_id no se propaga a otros servicios (los Go no lo emiten).'));
    log(gray('   ⚠ solo se ven traces con al menos una línea que traiga el uReq; los demás son invisibles'));
    log(gray('     y no se pueden contar. Una ausencia acá NO prueba que no pasó.'));
}

/* ── DE DÓNDE SALIÓ LA RESPUESTA DE CADA CENTRAL ─────────────────────────────────────────────────────────
 * F-139: el backend tiene un respaldo silencioso. Si el lambda de centrales no contesta, cae a un fixture y
 * el flujo sigue igual de rápido, así que una prueba que «dictó» un buró puede dar verde con una respuesta
 * que nadie dictó. La única prueba de que contestó el dictado es la marca que deja cada Action en el log:
 * `risk_central.source` (Ágil Data, Mareigua, TusDatos) o `source` en «Resolved response source» (Experian).
 * ⚠ La marca `lambda` se escribe ANTES de llamar: si la llamada falla, después aparece `fixture_fallback`.
 * Por eso no alcanza con ver `lambda`; tampoco puede haber un respaldo. Las líneas no traen la solicitud
 * (sin Tempo no hay `trace_id`), así que se ancla por VENTANA de tiempo: vale en local con las pruebas en fila. */

export type BureauCentral = 'agildata' | 'mareigua' | 'tusdatos' | 'experian';
export type BureauSourceLine = { ts: number; central: BureauCentral | '?'; source: string; msg: string };

// ⚠ La caída de Experian se escribe sin marca y sin su nombre («Lambda mock failed, falling back to the local
// fixture», `Experian.php`): se reconoce por el mensaje. Medido el 2026-11-03: sin esto, un Experian que cayó al
// fixture se leía como «lambda», porque la marca de resolución se escribe antes de llamar.
const FALLBACK_MSG = /falling back to the local fixture/i;
const centralOf = (msg: string): BureauCentral | '?' =>
    /^Agildata\b/i.test(msg) ? 'agildata' : /^Mareigua\b/i.test(msg) ? 'mareigua'
        : /^Tusdatos\b/i.test(msg) ? 'tusdatos'
        : /Resolved response source|^Lambda mock failed/.test(msg) ? 'experian' : '?';

/** Las marcas de origen que dejaron las centrales entre `fromMs` y `toMs`. Tira si Loki no se puede leer:
 *  sin el log no hay forma de afirmar que contestó el dictado, y un verde sin evidencia es el que se busca evitar. */
export async function bureauSources(fromMs: number, toMs: number, c: LokiConfig = lokiConfig()): Promise<BureauSourceLine[]> {
    const why = whyNot(c);
    if (why) throw new Error(`no se puede comprobar de dónde salió el buró: ${why}`);
    const lines = await query(c, '{service_name=~".+"} |~ "risk_central.source|Resolved response source|falling back to the local fixture"', fromMs, toMs);
    return lines.map((l) => ({ ts: l.ts, msg: l.msg, ...bureauSourceOf(l.msg, l.ctx as Record<string, unknown>) }));
}

/** De qué central es una línea de log y quién contestó (lambda, real, fixture o fixture_fallback). */
export function bureauSourceOf(msg: string, ctx: Record<string, unknown> = {}): { central: BureauCentral | '?'; source: string } {
    return { central: centralOf(msg), source: FALLBACK_MSG.test(msg) ? 'fixture_fallback' : String(ctx['risk_central.source'] ?? ctx.source ?? '?') };
}

/** `null` si cada central de `expected` contestó desde el lambda en la ventana; si no, el motivo. Falla también
 *  si alguna central cayó al fixture, aunque no esté en `expected`: ese respaldo es justo lo que se esconde. */
export function bureauSourceProblem(lines: BureauSourceLine[], expected: BureauCentral[]): string | null {
    const fallback = lines.filter((l) => l.source === 'fixture_fallback' || l.source === 'fixture');
    if (fallback.length) return `cayó al fixture: ${fallback.map((l) => `${l.central} (${l.source})`).join(', ')}`;
    const missing = expected.filter((c) => !lines.some((l) => l.central === c && l.source === 'lambda'));
    if (missing.length) return `sin la marca «lambda» de ${missing.join(', ')} en el log`
        + (lines.length ? ` (se vio: ${lines.map((l) => `${l.central}=${l.source}`).join(', ')})` : ' (no hubo ninguna marca)');
    return null;
}
