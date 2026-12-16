// El mock de centrales de riesgo (Agildata, Experian…): se le DICTA qué contestar para una cédula.
//
// Lo comparten los dos runners que recorren el flujo real —`dev/case.ts` y `dev/walk-wizard.ts`—, y por
// eso vive acá y no en ninguno de los dos: hasta el 2026-09-25 estaba sólo en `case.ts`, y el caminador
// dejaba que el mock contestara su default para una cédula desconocida —una persona sin empleo—, así
// que el cliente caía en la categoría de la entidad que exige cuota inicial y la corrida no cerraba.


// La lambda de mocks de la empresa. Su `enableAdminApi: true` es TODO el mecanismo: se le PIDE de
// antemano qué tiene que contestar para una cédula (`POST /mockoon-admin/global-vars`) y después el
// flujo corre normal. No hace falta ningún fixture: la respuesta se pide, no se inyecta.
// ⚠ POR DEFECTO, EL MOCK LOCAL — no el lambda de la empresa. El lambda hace lo mismo pero es
// infraestructura de OTRO: a mitad de sesión lo redesplegaron, dejó de honrar lo dictado y empezó a
// devolver datos aleatorios con períodos viejos (F-149). Y además es serverless, así que dictar en
// paralelo pierde escrituras (F-139). El local es un proceso, responde en milisegundos y el estado es
// compartido. Mismo contrato: para volver al lambda alcanza con `RISK_LAMBDA_URL=<su url>`.
/* ── EL MOCK DE CENTRALES QUE CONSULTA EL BACKEND DE CADA AMBIENTE REMOTO ──────────────────────────────────
 * Sólo qa tiene uno con dictado. Desde el 2026-12-15 es mimic (espacio `qa` de https://mimic.creditop.com): ese día se
 * apuntaron a mimic los hosts de Ágil Data, Mareigua, TusDatos y Experian del secreto de `legacy-backend-qa`. Antes
 * (desde el 2026-10-08) era el lambda `9b6r8ticg0` de risk-services-mockery-lambda (F-149). dev y staging siguen en
 * `ub79ck0htd`, sin admin API: dictarles no cambia nada, y se dice en vez de fingir que se dictó. */
import { MIMIC_DEPLOYED, mimicUrl } from './mimic.ts';
export { MIMIC_DEPLOYED };
export const COMPANY_LAMBDA: Record<string, string> = {
    qa: `${MIMIC_DEPLOYED}/qa`,
};

// ⚠ FUERA DE LOCAL SE DICTA AL LAMBDA DEL AMBIENTE, no al mock local. Hasta el 2026-10-15 el default era
// siempre `localhost:8105`: en qa el dictado se confirmaba contra el mock local («7/7 dictados») y al
// backend de qa nunca le llegaba —ni el nombre, ni una central caída—. Mismo síntoma que F-139.
// ⚠ EN LOCAL, MIMIC (desde el 2026-12-15): el mimic-service desplegado, https://mimic.creditop.com (pide la VPN), en
// su espacio `local`. Entiende el mismo dictado que el lambda (`/{espacio}/mockoon-admin/global-vars`), y
// legacy-backend tiene que apuntar al mismo (`*_MOCK_HOST` en su `.env`). Con `MIMIC_URL=http://localhost:8131` se usa
// el mimic compilado en la Mac (`bin/mock-mimic`), para probar un cambio de mimic antes de desplegarlo. El mock viejo
// del harness (:8105, `make harness-bureaus`) sigue a mano con `RISK_LAMBDA_URL=http://localhost:8105`.
// Cuál de los dos lo decide `make harness-mimic USE=local|deployed` (`pkg/mimic.ts`), que además apunta el backend al mismo.
export const MIMIC_URL = mimicUrl();
export const MIMIC_LOCAL = `${MIMIC_URL}/local`;
export const LAMBDA = process.env.RISK_LAMBDA_URL
    ?? COMPANY_LAMBDA[(process.env.E2E_TARGET || 'local').toLowerCase()]
    ?? MIMIC_LOCAL;

/** ¿La base es mimic? Mimic no tiene la clave `experian_profile` del mock viejo: a Experian se le dicta el reporte
 *  entero, como al lambda de la empresa. Es un solo proceso: lo dictado se lee al instante, sin repartirlo. */
export const isMimic = (base: string = LAMBDA): boolean => /mimic|:8131\//.test(base);
const MIMIC_SPREAD = { writes: 1, reads: 1, rounds: 2 };

/** Le dicta a la lambda qué contesta cada central PARA ESA CÉDULA. Es el paso que vuelve el caso
 *  hipotético: se pide de antemano la respuesta que se quiere recibir. */
/** ⚠ LEE DESPUÉS DE ESCRIBIR, y reintenta. La lambda es serverless y sus global-vars viven en la
 *  MEMORIA DEL CONTAINER: el POST puede caer en un contenedor y la lectura del backend en otro, y
 *  entonces se sirve la respuesta POR DEFECTO como si nada. No es sólo un problema de concurrencia
 *  —medido el 2026-08-18 con UN caso solo— y el síntoma no se parece a la causa: la default trae
 *  períodos de hace diez meses, así que el backend calcula `employed: false` y `personal-info`
 *  responde `ONB004 laboral information is required`. Uno sale a buscar por qué el comercio pide
 *  información laboral y el problema es que el buró nunca contestó lo que se le pidió.
 *
 *  Confirmar cuesta una petición y convierte un fallo intermitente en uno que no ocurre. */
export async function confirmDictation(doc: string, central: string, expected: string): Promise<boolean> {
    const paths: Record<string, string> = {
        agildata: `/agildata/agildata-services/rest/afiliado/historicoDetalladoEmpleo/1/${doc}`,
    };
    const path = paths[central];
    if (!path) return true;                       // sin ruta conocida no se puede confirmar: no se bloquea
    const r = await fetch(`${LAMBDA}${path}`, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
    if (!r?.ok) return false;
    return (await r.text()).includes(expected);
}

export async function dictate(doc: string, central: string, value: unknown, base = LAMBDA): Promise<boolean> {
    // ⚠ Mockoon NO valida el JSON que se le dicta: lo emite tal cual con 200, y un JSON roto se lee
    // después como «respuesta inválida del proveedor». Se serializa acá y se falla acá si no es válido.
    const v = typeof value === 'string' ? value : JSON.stringify(value);
    try { JSON.parse(v); } catch { return false; }
    const r = await fetch(`${base}/mockoon-admin/global-vars`, {
        // El lambda de la empresa exige este token (fijo y público, no es un secreto: Mockoon 9 no arranca
        // el admin API sin uno). Al mock local le sobra y lo ignora.
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer mock-admin' },
        body: JSON.stringify({ key: `${central}_${doc}`, value: v }),
        signal: AbortSignal.timeout(25_000),
    }).catch(() => null);
    return !!r?.ok;
}

/** La respuesta que se le pide a la central para este caso. El ingreso del caso se vuelve el `ibc`
 *  (Ingreso Base de Cotización) de los pagos: el backend NO lo recibe inyectado, lo descubre
 *  consultando. Se emiten 8 períodos para que las reglas de continuidad (3/6/12 meses) tengan de
 *  dónde calcular — con menos, «no continuo» sería un artefacto del mock y no del caso planteado. */
/** ⚠ LA OCUPACIÓN NO SE INYECTA: SE DEDUCE DE ESTE PAYLOAD, y de una comparación de nombres.
 *
 *  `AgildataService::validateContractType` compara el nombre del EMPLEADOR contra el de la persona —los
 *  dos salen de esta misma respuesta— y si coinciden devuelve `2` (**Independiente**); si no, `1`
 *  (**Empleado**). Tiene sentido de negocio: quien se cotiza a sí mismo es independiente.
 *
 *  Y esto NO es un detalle de laboratorio: la regla de Credifamilia exige `ocupación = Independiente`,
 *  así que con el empleador por defecto esa entidad **nunca sale en el listado** — y el síntoma es una
 *  ausencia silenciosa, no un rechazo visible. */
// `age`: la `datosBasicos.edad` que devuelve. Cuando Ágil Data resuelve la identidad, es la edad con que el backend
// evalúa la regla de edad de la entidad (`IdentityCentralRebuildService::applyIdentity`). Sin decir, 25.
export function agildataAnswer(doc: string, ibc: number, occupation?: string, periods = 8, name = 'CARLOS RUIZ MENDOZA', age = 25) {
    // ⚠ EL PERÍODO ES `YYYYMM` Y NO SE PUEDE RESTAR COMO ENTERO. `202603 - k` parece razonable y a
    // partir del cuarto pago da 202599, 202598… meses que no existen. El backend calcula la
    // continuidad (3/6/12 meses) contando períodos, así que con basura ahí devuelve `employed: false`,
    // continuidad en cero y `approximate_real_salary: 0` — el ingreso llega y NO SIRVE. El caso que
    // uno creyó plantar («alguien que gana 15M») termina siendo «alguien sin empleo», y el listado no
    // cambia por la razón equivocada.
    const payments = Array.from({ length: periods }, (_, k) => {
        // ⚠ RELATIVO A HOY, no a una fecha fija. `validateContractType` compara el último período
        // contra la fecha de la solicitud: una serie que termina hace cinco meses da `employed:false`
        // por vieja, no por el caso que se quiso plantear. Una fecha horneada acá envejece sola y
        // rompe el runner en silencio unos meses después.
        const today = new Date();
        const months = today.getFullYear() * 12 + today.getMonth() - k;
        const [y, m] = [Math.floor(months / 12), (months % 12) + 1];
        const mm = String(m).padStart(2, '0');
        return {
            id: k + 1, ibc, periodo: Number(`${y}${mm}`),
            fechaPago: `${y}-${mm}-15 00:00:00`,
            diasCotizados: 30, valorCotizacionObligatoria: Math.round(ibc * 0.115),
        };
    });
    return {
        // `21` es como Ágil Data marca a un pensionado: `AgildataService` (legacy-backend) guarda entonces `retired` y, en
        // la ocupación (campo 29), «Desempleado», porque sólo distingue Empleado e Independiente. Con `01` el pensionado
        // salía Empleado y una regla de ocupación no se podía probar (2026-11-28).
        usuario: null, codRespuesta: /pension/i.test(String(occupation ?? '')) ? '21' : '01', observaciones: 'Consulta Exitosa.',
        codConsulta: 14744568681490196,
        respuesta: {
            type: 'aorg.asofondos.agildata.domain.AfiliadoDetalladoa', fechaVinculacion: null,
            datosBasicos: { edad: age, type: 'org.asofondos.agildata.domain.AfiliadoDatosBasicos',
                            genero: 'M', nombre: name, tipoId: 'CC',
                            numeroId: doc, viabilidad: null },
            detalladoEmpleos: [{
                id: 1, pagos: payments,
                // Empleador = la persona → Independiente. Distinto → Empleado. Ver la cabecera.
                nombreEmpleador: String(occupation ?? '').toLowerCase() === 'independiente'
                    ? name
                    : 'STANGERSON SAS',
                telefonoEmpleador: null,
                direccionEmpleador: null, identifiacionEmpleador: '900101010',
                tipoIdentifiacionEmpleador: 'NI' }],
        },
    };
}

/**
 * Le dicta a Agildata un empleo PARA ESA CÉDULA y confirma que quedó, con hasta 4 intentos.
 *
 * ⚠ HAY QUE HACERLO ANTES DE ENVIAR `personal-info`: es al enviarlo que el backend consulta la central
 * y escribe ocupación, ingreso y continuidad con lo que conteste. Reponer esos campos después no
 * alcanza, porque el perfilamiento ya evaluó las categorías con la respuesta del mock.
 */
export async function dictateEmployment(doc: string, income: number, occupation?: string, periods = 8, name?: string, age?: number): Promise<boolean> {
    for (let attempt = 0; attempt < 4; attempt++) {
        await dictate(doc, 'agildata', agildataAnswer(doc, income, occupation, periods, name, age));
        if (await confirmDictation(doc, 'agildata', String(income))) return true;
    }
    return false;
}

/** Lo que se le puede pedir al reporte de Experian para una cédula. Cada campo es opcional. */
export interface BureauProfile {
    score?: number;
    consultedLast6Months?: number;
    /** Cuántas tarjetas de crédito ACTIVAS trae el reporte. */
    creditCards?: number;
    negativeHistoricalLast12Months?: number;
    /** La mora actual: la que mira el criterio de moras vigentes de cada categoría. */
    currentNegativeCredits?: number;
    /** Desde cuándo está en el sector financiero, `YYYY-MM-DD`. */
    maturationSince?: string;
    /** QUANTO: el ingreso mensual estimado (en pesos). 0 = Quanto no estima, y el backend no pisa el ingreso. */
    quantoIncome?: number;
}

/**
 * Le dicta a Experian un perfil de buró PARA ESA CÉDULA: score, consultas de seis meses y tarjetas.
 *
 * ⚠ Sólo lo entiende el mock LOCAL (`mock-bureaus/server.mjs`, clave `experian_profile_<cédula>`): el
 * lambda de la empresa no tiene esa clave y contestaría su reporte de siempre. Su reporte fijo trae score
 * 654, 59 consultas y ninguna tarjeta, que es un cliente que no entra en la categoría de mejores
 * condiciones de ninguna entidad que las pida.
 */
export async function dictateBureauProfile(doc: string, profile: BureauProfile): Promise<boolean> {
    if (isMimic()) {
        return (await dictateExperianReport(LAMBDA, doc, {
            score: profile.score, consulted: profile.consultedLast6Months, creditCards: profile.creditCards,
            delinquencies: profile.currentNegativeCredits, negatives: profile.negativeHistoricalLast12Months,
            maturationSince: profile.maturationSince, quantoIncome: profile.quantoIncome,
        }, MIMIC_SPREAD)).ok;
    }
    return dictate(doc, 'experian_profile', profile);
}

/** El caso del panel, tal como lo dicta `dictateCase`. Lo que no se dice toma `CASE_BUREAU_DEFAULTS`. */
export interface DictatedCase {
    income: number; occupation?: string; name?: string;
    score: number; negatives?: number; delinquencies?: number; consulted?: number; maturationSince?: string;
    /** Meses de aportes en Agildata: de ahí sale la continuidad laboral (12, 6, 3 o 0). */
    months?: number;
    /** Tarjetas de crédito activas en el reporte de Experian. */
    creditCards?: number;
    /** El ingreso que estima Quanto, en pesos; sin decirlo, `income`. */
    quantoIncome?: number;
}

/**
 * EL CLIENTE POR DEFECTO, UNO SOLO para el panel y para la consola. Hasta el 2026-11-02 `dev/case.ts`
 * dictaba 8 meses de Agildata (continuidad de 6) y sólo el score, así que el resto del reporte quedaba en
 * el fijo del mock (59 consultas, ninguna tarjeta), mientras el panel dictaba 13 meses y el perfil entero:
 * el mismo caso caía en otra categoría según desde dónde se corriera.
 */
export const CASE_BUREAU_DEFAULTS = {
    // La antigüedad es la misma fecha que siembra `pkg/inject.ts` (`MATURATION_SINCE`): el panel decía
    // 2015-03-26 y el guiado 2015-01-01. Las dos superan cualquier regla, pero dos fechas son dos clientes.
    months: 13, consulted: 1, creditCards: 1, delinquencies: 0, negatives: 0, maturationSince: '2015-01-01',
} as const;

/**
 * Le dicta al mock el caso ENTERO del panel —empleo e ingreso a Agildata, el perfil de buró a Experian—
 * para que la consulta real que hace el backend durante el flujo conteste lo mismo que el panel inyecta.
 *
 * ⚠ Sin esto, «Buró inyectado» no gobernaba la categoría: al enviar `personal-info` el backend consulta
 * las centrales y guarda lo que contesten, y el motor de categorías evalúa con ESO. Medido el 2026-09-25
 * en una corrida del panel (cédula 2927492104): el motor puso las cuatro entidades de Motai en «Recuperar
 * mejores» con el reporte fijo del mock (score 654, 59 consultas, sin tarjetas) cuando el caso decía score
 * 700 — la predicción del panel era Premium.
 *
 * Trece períodos de Agildata, no ocho: la continuidad de 12 meses (la que el panel asume) necesita un año
 * entero de pagos. Una tarjeta activa con vector, como la que forja la inyección.
 */
export async function dictateCase(doc: string, c: DictatedCase): Promise<{ employment: boolean; bureau: boolean }> {
    const d = CASE_BUREAU_DEFAULTS;
    // ⚠ EL LAMBDA DE LA EMPRESA NO ENTIENDE `experian_profile_<cédula>`: ese perfil lo mezcla sólo el mock local.
    // Allá hay que dictar el reporte ENTERO bajo `experian_<cédula>`, que leen `hdcplus`, `hdcplus/acierta-quanto` y
    // `hdcplus/quanto`. Hasta el 2026-11-03 el runner de casos dictaba el perfil también en qa: no llegaba, el
    // backend recibía el reporte por defecto del lambda (con `creditCard: null` en Acierta+Quanto) y el cupo
    // CreditopX de Pullman se caía con «foreach() … null given». El caminador ya dictaba bien (dictateCompanyLambda).
    const company = Object.entries(COMPANY_LAMBDA).find(([, url]) => url === LAMBDA)?.[0];
    if (company || isMimic()) {
        const whole = {
            name: c.name ?? 'CARLOS RUIZ MENDOZA', income: c.income, occupation: c.occupation ?? 'Empleado',
            months: c.months ?? d.months, score: c.score, consulted: c.consulted ?? d.consulted,
            creditCards: c.creditCards ?? d.creditCards, delinquencies: c.delinquencies ?? d.delinquencies,
            negatives: c.negatives ?? d.negatives, maturationSince: c.maturationSince ?? d.maturationSince,
            quantoIncome: c.quantoIncome,
        };
        const r = company ? await dictateCompanyLambda(company, doc, whole) : await dictateWholeCase(LAMBDA, doc, whole, MIMIC_SPREAD);
        return { employment: !r.lines.some((l) => l.startsWith('Ágil Data ✗')),
                 bureau: !r.lines.some((l) => l.startsWith('Experian ✗')) };
    }
    const employment = await dictateEmployment(doc, c.income, c.occupation, c.months ?? d.months, c.name);
    const bureau = await dictateBureauProfile(doc, {
        score: c.score, consultedLast6Months: c.consulted ?? d.consulted, creditCards: c.creditCards ?? d.creditCards,
        negativeHistoricalLast12Months: c.negatives ?? d.negatives, currentNegativeCredits: c.delinquencies ?? d.delinquencies,
        maturationSince: c.maturationSince ?? d.maturationSince,
    });
    return { employment, bureau };
}


/* ── LOS TRES ESTADOS DE UNA CENTRAL (la pestaña «Burós» del panel) ─────────────────────────────────────
 * Para probar la CASCADA de identidad y empleo —Agildata → Mareigua → TusDatos, que corta en la primera que
 * resuelve (legacy-backend `Modules/Backoffice/App/Services/UsersService.php:313`)— cada central puede:
 *   · `ok`    responder: Agildata con el ingreso y la ocupación del caso; las demás con su default del mock;
 *   · `empty` contestar 200 «sin información»: la cascada pasa a la siguiente;
 *   · `fail`  caerse (HTTP 500): un fallo técnico, que es OTRA rama del backend.
 * «Sin información» usa las respuestas REALES del lambda de mocks, copiadas por el backend en
 * `Modules/Identity/tests/Fixtures/lambda-riskservices.json`: Agildata `codRespuesta: "02"` (el backend sólo
 * acepta 01 y 21) y Mareigua `respuesta_id: 2` (sólo acepta 4). TusDatos y Experian no tienen una forma
 * verificada de «sin información», así que para ellas ese estado no se ofrece. Todo es POR CÉDULA. */
export type BureauMode = 'ok' | 'empty' | 'fail';
export const BUREAUS = ['agildata', 'mareigua', 'tusdatos', 'experian'] as const;
export type Bureau = typeof BUREAUS[number];

const NO_INFO: Partial<Record<Bureau, (doc: string) => unknown>> = {
    agildata: () => ({ usuario: null, respuesta: null, codConsulta: '10000000000000000', codRespuesta: '02',
        observaciones: 'No se encontró información del afiliado.' }),
    mareigua: (doc) => ({ fecha: new Date().toISOString().slice(0, 19), genero: '', aportantes: [], consulta_id: 1000000000,
        respuesta_id: 2, primer_nombre_persona_natural: '', segundo_nombre_persona_natural: '',
        primer_apellido_persona_natural: '', segundo_apellido_persona_natural: '',
        numero_identificacion_persona_natural: doc, tipo_identificacion_persona_natural_id: 1 }),
};
export const bureauSupports = (central: Bureau, mode: BureauMode): boolean => mode !== 'empty' || !!NO_INFO[central];

/** Mareigua con un ingreso y una cantidad de meses: la misma forma que el default del mock de burós, que es la
 *  del lambda (`respuesta_id: 4`, que es la única que el backend acepta). El ingreso va como media, mínimo y
 *  máximo del aportante y en cada pago. */
export function mareiguaAnswer(doc: string, income: number, months = 8, name?: string, occupation?: string) {
    const ibc = Math.round(income);
    // La ocupación la deduce el backend con `FN_Mareigua_Occupation` (en la base) a partir de cada aportante: su
    // `tipo_cotizante_persona_natural` (1 Empleado, 2 Independiente, 3 Pensionado), que no tenga novedad de retiro y
    // que el último mes reportado esté pagado. Sin esos campos el backend guarda «Desempleado» aunque haya ingreso, y una
    // regla de ocupación (Finandina pide Empleado o Pensionado) rechaza. Medido el 2026-11-28 en qa (505363). La forma es
    // la de `app/Actions/RiskCentrals/MareiguaFixture.php` de legacy-backend: los pagos, del mes anterior hacia atrás.
    const kind = /independ/i.test(occupation || '') ? 2 : /pension/i.test(occupation || '') ? 3 : 1;
    const unemployed = /sin empleo|desemplead/i.test(occupation || '');
    const now = new Date();
    const period = (i: number) => { const d = new Date(now.getFullYear(), now.getMonth() - (i + 1), 1); return { ano_periodo_validado: d.getFullYear(), mes_periodo_validado: d.getMonth() + 1 }; };
    // El nombre que contesta, si se da («NOMBRES APELLIDOS», dos y dos como los arma Probeta): si Ágil Data no tiene
    // información, la identidad compara el de Mareigua con el tecleado. Sin él, CARLOS RUIZ MENDOZA, el de siempre.
    const w = String(name || '').trim().toUpperCase().split(/\s+/).filter(Boolean);
    const [n1, n2, a1, a2] = w.length >= 4 ? w : w.length === 3 ? [w[0], '', w[1], w[2]] : w.length === 2 ? [w[0], '', w[1], ''] : ['CARLOS', '', 'RUIZ', 'MENDOZA'];
    return {
        // `fecha`: sin ella el backend tira la respuesta entera (ver `mareiguaDefault` del mock de burós).
        fecha: new Date().toISOString().slice(0, 19), respuesta_id: 4, consulta_id: 1916660000, genero: 'M',
        primer_nombre_persona_natural: n1, segundo_nombre_persona_natural: n2,
        primer_apellido_persona_natural: a1, segundo_apellido_persona_natural: a2,
        numero_identificacion_persona_natural: doc, tipo_identificacion_persona_natural_id: 1,
        AFP: 'COLPENSIONES', EPS: 'COMPENSAR', servidor_publico: false,
        aportantes: unemployed ? [] : [{
            nivel_riesgo: 'Bajo', media_ingresos: ibc, minimo: ibc, maximo: ibc, promedio_ingresos: ibc, CIIU_aportante: '8412',
            regimen: '', tipo_contrato: '', fecha_ingreso: '',
            tipo_cotizante_persona_natural: kind, tiene_novedad_retiro_actualmente: false, tiene_novedad_ingreso_actualmente: false,
            resultado_pagos: Array.from({ length: months }, (_, i) => ({
                ingresos: ibc, total_ingreso: ibc, ingreso_neto: ibc, realizo_pago: true, retefuente: 0,
                indemnizacion: 0, bonificaciones: 0, deducciones_ley: Math.round(ibc * 0.115), otras_deducciones: 0,
                ...period(i),
            })),
        }],
    };
}

/** Olvida lo dictado para esa central y esa cédula: vuelve a su default. */
export async function forgetDictation(doc: string, central: string, base = LAMBDA): Promise<boolean> {
    const r = await fetch(`${base}/mockoon-admin/global-vars/${encodeURIComponent(`${central}_${doc}`)}`,
        { method: 'DELETE', signal: AbortSignal.timeout(10_000) }).catch(() => null);
    return !!r?.ok;
}

/** Lo que contesta una central cuando RESPONDE: Agildata y Mareigua traen la información laboral (el backend
 *  guarda de ellas el ingreso y la ocupación de la solicitud, campos 87 y 29). Vacío = lo del caso. */
/** `name`: el nombre que contesta Ágil Data. Sin él, el de `agildataAnswer` (CARLOS RUIZ MENDOZA), que no es el que teclea
 *  el autorrelleno: el pipeline de KYC compara los dos y frena la identidad. */
export interface BureauAnswer { income?: number; occupation?: string; months?: number; name?: string }

export async function dictateBureauMode(doc: string, central: Bureau, mode: BureauMode,
    c: BureauAnswer = {}): Promise<{ ok: boolean; detalle: string }> {
    if (!doc) return { ok: false, detalle: 'el caso no tiene cédula' };
    if (!bureauSupports(central, mode)) return { ok: false, detalle: `${central} no tiene una respuesta «sin información» verificada` };
    let ok: boolean;
    if (mode === 'fail') ok = await dictate(doc, central, { __http_status: 500, __body: { error: 'falla simulada por el panel del harness' } });
    else if (mode === 'empty') ok = await dictate(doc, central, NO_INFO[central]!(doc));
    else if (central === 'agildata') ok = await dictate(doc, 'agildata', agildataAnswer(doc, c.income || 2_500_000, c.occupation, c.months || 8, c.name));
    else if (central === 'mareigua') ok = await dictate(doc, 'mareigua', mareiguaAnswer(doc, c.income || 2_500_000, c.months || 8, c.name, c.occupation));
    else ok = await forgetDictation(doc, central);
    const money = (n?: number) => '$' + Math.round(n || 2_500_000).toLocaleString('es-CO');
    const what = mode === 'fail' ? 'falla (HTTP 500)' : mode === 'empty' ? 'sin información'
        : central === 'agildata' ? `responde ${money(c.income)} · ${String(c.occupation || 'Empleado').toLowerCase()} · ${c.months || 8} meses`
        : central === 'mareigua' ? `responde ${money(c.income)} · ${c.months || 8} meses` : 'responde';
    return { ok, detalle: ok ? `${central}: ${what}` : `${central}: el mock de burós (${LAMBDA}) no tomó el dictado` };
}


/* ── LOS VEREDICTOS DE TUSDATOS ───────────────────────────────────────────────────────────────────────────
 * Antes se pedían con un encabezado (`X-Fake-Scenario`) a los drivers «fake» del backend, que se dejaron de usar
 * (F-139): hoy el backend local consulta el lambda, y el encabezado no hace nada. Las formas son las del respaldo
 * de prueba del propio backend (`TusdatosHttpFake::verifyCc*`), para que lo que se prueba sea lo que el backend
 * espera. ⚠ La cascada de identidad corta en la PRIMERA central que responde (Ágil Data → Mareigua → TusDatos):
 * si Ágil Data contesta, TusDatos ni se consulta y el veredicto pedido no se ve. Por eso las otras dos se dictan
 * «sin información», igual que `HttpFakeRegistrar::TUSDATOS_VERDICT_SCENARIOS`. */
export type TusdatosVerdict = 'issue-date-mismatch' | 'name-mismatch' | 'document-not-found';
const TUSDATOS_VERDICTS: Record<TusdatosVerdict, unknown> = {
    // ⚠ COMPLETAS: el backend trata un `match_code` AUSENTE en primer nombre, primer apellido o fecha como «no
    // coincide» (nota en `TusdatosHttpFake::verifyCcSecondSurnameMismatch`). Con sólo `issue_date: 0`, el camino de
    // producción lo leía también como nombres que no coinciden y daba KYC_VALIDATION_FAILED, no la fecha (2026-11-03).
    'issue-date-mismatch': { status: 'success', data: { findings: {
        first_name: { match_code: 1 }, first_surname: { match_code: 1 }, issue_date: { match_code: 0 } } } },
    'name-mismatch': { status: 'success', data: { findings: {
        first_name: { match_code: 0 }, first_surname: { match_code: 2 }, issue_date: { match_code: 1 } } } },
    'document-not-found': { __http_status: 404, __body: { error: { code: 'DOCUMENT_NOT_FOUND',
        message: 'Documento no existe en Registraduría', details: 'no_data' } } },
};

/** Dicta un veredicto de TusDatos para la cédula, con Ágil Data y Mareigua «sin información» para que la
 *  cascada llegue hasta TusDatos. Devuelve false si el mock no tomó alguno de los tres dictados. */
export async function dictateTusdatosVerdict(doc: string, verdict: TusdatosVerdict): Promise<boolean> {
    const agil = await dictate(doc, 'agildata', NO_INFO.agildata!(doc));
    const mareigua = await dictate(doc, 'mareigua', NO_INFO.mareigua!(doc));
    const tusdatos = await dictate(doc, 'tusdatos', TUSDATOS_VERDICTS[verdict]);
    return agil && mareigua && tusdatos;
}


/* ── LA CONFIGURACIÓN DE LOS BURÓS PARA UNA CÉDULA (panel y `bin/bureaus.ts`) ─────────────────────────────
 * Una sola fuente de VALORES POR DEFECTO, para que el panel y un agente que configura su prueba por consola
 * partan del mismo cliente: lo que no se dice queda como acá. Trece meses y no ocho: la continuidad de 12
 * meses necesita un año entero de pagos (ver `dictateCase`). Experian con una tarjeta activa, como la que
 * forja la inyección; su reporte fijo (score 654, 59 consultas, sin tarjetas) no entra en ninguna categoría
 * de mejores condiciones. */
export interface BureauConfig {
    agildata?: { mode?: BureauMode; income?: number; occupation?: string; months?: number; name?: string };
    mareigua?: { mode?: BureauMode; income?: number; months?: number; name?: string; occupation?: string };
    tusdatos?: { mode?: BureauMode };
    experian?: { mode?: BureauMode; score?: number; negatives?: number; consulted?: number; delinquencies?: number; creditCards?: number; quantoIncome?: number };
}
export const BUREAU_DEFAULTS = {
    agildata: { mode: 'ok' as BureauMode, income: 2_500_000, occupation: 'Empleado', months: 13 },
    mareigua: { mode: 'ok' as BureauMode, income: 2_500_000, months: 13 },
    tusdatos: { mode: 'ok' as BureauMode },
    // Quanto en 0 por defecto: así el ingreso del cliente lo deciden Agildata y Mareigua, y Quanto sólo pisa cuando la
    // prueba lo pide (en el backend pisa el ingreso si el comercio dispara Experian: `experian_trigger_allieds`).
    experian: { mode: 'ok' as BureauMode, score: 700, negatives: 0, consulted: 1, delinquencies: 0, creditCards: 1, quantoIncome: 0 },
};
export type FullBureauConfig = typeof BUREAU_DEFAULTS;

/** La configuración completa: lo dicho encima de los valores por defecto (lo vacío o inválido no pisa). */
export function withBureauDefaults(cfg: BureauConfig = {}): FullBureauConfig {
    const out = structuredClone(BUREAU_DEFAULTS) as any;
    for (const c of BUREAUS) for (const [k, v] of Object.entries((cfg as any)[c] || {})) {
        if (v === undefined || v === null || v === '' || (typeof v === 'number' && !Number.isFinite(v))) continue;
        out[c][k] = v;
    }
    return out;
}

/** Aplica la configuración a una cédula: cada central contesta lo suyo. Devuelve una línea por central. */
export async function applyBureauConfig(doc: string, cfg: BureauConfig = {}): Promise<{ ok: boolean; config: FullBureauConfig; lines: string[] }> {
    const full = withBureauDefaults(cfg);
    const results = await Promise.all(BUREAUS.map(async (c) => {
        const r = await dictateBureauMode(doc, c, full[c].mode, full[c] as BureauAnswer);
        if (c !== 'experian' || full.experian.mode !== 'ok') return r;
        const e = full.experian;
        const ok = await dictateBureauProfile(doc, { score: e.score, consultedLast6Months: e.consulted, negativeHistoricalLast12Months: e.negatives,
            currentNegativeCredits: e.delinquencies, creditCards: e.creditCards, quantoIncome: e.quantoIncome });
        const quanto = e.quantoIncome > 0 ? `Quanto $${Math.round(e.quantoIncome).toLocaleString('es-CO')}` : 'Quanto sin estimación';
        return { ok: r.ok && ok, detalle: `experian: responde Acierta score ${e.score} · ${e.negatives} negativos · ${e.consulted} consultas · ${e.delinquencies} moras · ${quanto}` };
    }));
    return { ok: results.every((r) => r.ok), config: full, lines: results.map((r) => r.detalle) };
}

/** Lo dictado en mimic, con la forma del `GET global-vars` de Mockoon (`{proveedor}_{cédula}` → el JSON contestado; una
 *  falla, como `{"__http_status":…}`): así lo lee igual quien leía el mock viejo. */
async function mimicDictations(): Promise<Record<string, string>> {
    const origin = new URL(LAMBDA).origin;
    const r = await fetch(`${origin}/api/dictations`, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
    if (!r?.ok) throw new Error(`mimic no responde en ${origin} (bin/mock-mimic start)`);
    const out: Record<string, string> = {};
    for (const d of await r.json() as { provider: string; document: string; response?: { status?: number; body?: unknown }; value?: string }[]) {
        const body = d.response?.body;
        const text = typeof body === 'string' ? body : JSON.stringify(body ?? d.value ?? '');
        out[`${d.provider}_${d.document}`] = (d.response?.status ?? 200) >= 400
            ? JSON.stringify({ __http_status: d.response!.status, __body: text }) : text;
    }
    return out;
}

/** Qué contesta HOY cada central para esa cédula, leído del mock (no de lo que alguien cree que dictó). */
export async function readBureauConfig(doc: string): Promise<Record<string, string>> {
    const all = isMimic() ? await mimicDictations() : await (async () => {
        const r = await fetch(`${LAMBDA}/mockoon-admin/global-vars`, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
        if (!r?.ok) throw new Error(`el mock de burós no responde en ${LAMBDA} (make harness-bureaus)`);
        return await r.json() as Record<string, string>;
    })();
    const parse = (k: string) => { try { return k in all ? JSON.parse(all[k]) : undefined; } catch { return undefined; } };
    const money = (n: unknown) => '$' + Math.round(Number(n) || 0).toLocaleString('es-CO');
    const out: Record<string, string> = {};
    for (const c of BUREAUS) {
        const v = parse(`${c}_${doc}`);
        if (v === undefined) out[c] = c === 'agildata' || c === 'mareigua' ? 'sin dictar: contesta el default del mock' : 'responde (default del mock)';
        else if (v.__http_status) out[c] = `falla (HTTP ${v.__http_status})`;
        else if (c === 'agildata') out[c] = v.codRespuesta !== '01' ? `sin información (codRespuesta ${v.codRespuesta})`
            : `responde ${money(v.respuesta?.detalladoEmpleos?.[0]?.pagos?.[0]?.ibc)} · ${v.respuesta?.detalladoEmpleos?.[0]?.nombreEmpleador === v.respuesta?.datosBasicos?.nombre ? 'independiente' : 'empleado'} · ${v.respuesta?.detalladoEmpleos?.[0]?.pagos?.length ?? 0} meses`;
        else if (c === 'experian' && v.ReportHDCplus) {
            const r = v.ReportHDCplus, pr = r.agregatedInfo?.overview?.principals ?? {};
            out[c] = `responde Acierta score ${r.models?.[0]?.scoreValue ?? '?'} · ${pr.negativeHistoricalLast12Months ?? '?'} negativos · ${pr.consultedLast6Months ?? '?'} consultas · ${pr.currentNegativeCredits ?? '?'} moras · ${(r.creditCard ?? []).length} tarjeta(s)`;
        }
        else if (c === 'mareigua') out[c] = v.respuesta_id !== 4 ? `sin información (respuesta_id ${v.respuesta_id})`
            : `responde ${money(v.aportantes?.[0]?.media_ingresos)} · ${v.aportantes?.[0]?.resultado_pagos?.length ?? 0} meses`;
        else out[c] = 'dictado a mano';
    }
    const p = parse(`experian_profile_${doc}`);
    if (p && !out.experian.startsWith('falla')) out.experian = `responde Acierta score ${p.score ?? '654 (fijo)'} · ${p.negativeHistoricalLast12Months ?? '?'} negativos · ${p.consultedLast6Months ?? '?'} consultas · ${p.currentNegativeCredits ?? '?'} moras · `
        + (p.quantoIncome == null ? 'Quanto del mock ($2.320.000)' : Number(p.quantoIncome) > 0 ? `Quanto $${Math.round(Number(p.quantoIncome)).toLocaleString('es-CO')}` : 'Quanto sin estimación');
    return out;
}



/** El caso que se le dicta al lambda de la empresa: lo que miran la identidad, el empleo y las categorías. */
export interface CompanyCase {
    name: string; income: number; occupation: string; months: number;
    score: number; consulted: number; creditCards: number; delinquencies: number; negatives: number; maturationSince: string;
    /** Lo que contesta cada central de la cascada del ingreso: «ok» (lo de arriba) o «empty» (sin información, la
     *  respuesta real del lambda: Ágil Data `codRespuesta 02`, Mareigua `respuesta_id 2`). Sin decir, «ok». */
    modes?: { agildata?: 'ok' | 'empty'; mareigua?: 'ok' | 'empty' };
    /** QUANTO, el ingreso que estima Experian (lo trae Acierta+Quanto): en pesos. 0 = no estima. Sin decir, el del caso. */
    quantoIncome?: number;
    /** La edad que devuelve Ágil Data (`datosBasicos.edad`). Sin decir, 25. */
    age?: number;
}

const HDCPLUS = '/experian/cs/credit-history/v1/hdcplus';
const hdcplusFor = (base: string, doc: string) => fetch(`${base}${HDCPLUS}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifyingUser: { person: { personId: { personIdNumber: doc } } } }),
    signal: AbortSignal.timeout(25_000),
}).then((r) => r.ok ? r.json() : null).catch(() => null) as Promise<any>;

/** Las tarjetas activas con la forma que lee `LenderUserCategoryService::validateCreditCards` (la misma del mock local). */
const activeCard = (i: number) => ({
    idNumber: `CC-SYNTH-${i + 1}`,
    status: { account: { businessAccountStatus: '01' }, payment: { businessBureauEvent: '01' } },
    creditCardAccount: { businessBehaviourVectorProduct: 'NNNNNNNNNNNN' },
    values: [{ availableBalance: 1000, debtBalance: 0, valueMonthlyPayment: 0 }],
});

/**
 * Le dicta al lambda de la empresa el empleo (Ágil Data) y el buró (Experian HDCplus) de ESA cédula, y confirma
 * leyendo — hasta 4 intentos cada uno, porque el lambda es serverless y lo dictado vive en la memoria de UN
 * contenedor (F-139).
 *
 * ⚠ Experian no tiene la clave `experian_profile` del mock local: el lambda sólo sirve un reporte ENTERO
 * (~250 KB). Así que se le pide su propio reporte para esa cédula, se le cambia lo que miran las categorías y
 * se le dicta de vuelta.
 */
export async function dictateCompanyLambda(target: string, doc: string, c: CompanyCase): Promise<{ ok: boolean; lines: string[] }> {
    const base = COMPANY_LAMBDA[target];
    if (!base) return { ok: false, lines: [`en ${target} el backend consulta un lambda sin dictado (F-149): las centrales contestan su default`] };
    return dictateWholeCase(base, doc, c, isMimic(base) ? MIMIC_SPREAD : undefined);
}

type Spread = { writes?: number; reads?: number; rounds?: number };

/** El caso entero (Ágil Data, Mareigua y el reporte de Experian) dictado a `base` y confirmado leyendo: el lambda de
 *  la empresa (repartido entre sus contenedores) o mimic (`spread` de a uno: es un solo proceso). */
export async function dictateWholeCase(base: string, doc: string, c: CompanyCase, spread?: Spread): Promise<{ ok: boolean; lines: string[] }> {
    const lines: string[] = [];

    const agilPath = `${base}/agildata/agildata-services/rest/afiliado/historicoDetalladoEmpleo/CC/${doc}`;
    const agilEmpty = c.modes?.agildata === 'empty';
    const mareiguaEmpty = c.modes?.mareigua === 'empty';
    // Mareigua sólo se consulta si Ágil Data no trajo información (la cascada del ingreso), pero se le dicta siempre: con el
    // nombre del caso, para que la identidad no la compare con la persona por defecto del lambda.
    const mareiguaRead = async () => {
        const r = await fetch(`${base}/mareigua/consultas`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ NumeroEmpleado_id: doc }), signal: AbortSignal.timeout(15_000) }).then((x) => x.ok ? x.json() : null).catch(() => null);
        if (!r) return null;
        return mareiguaEmpty ? Number(r.respuesta_id) === 2 : Number(r.respuesta_id) === 4 && Number(r.aportantes?.[0]?.media_ingresos) === Math.round(c.income);
    };
    const [agil, mar] = await Promise.all([
        spreadDictation(
            () => dictate(doc, 'agildata', agilEmpty ? NO_INFO.agildata!(doc) : agildataAnswer(doc, c.income, c.occupation, c.months, c.name, c.age), base),
            async () => {
                const r = await fetch(agilPath, { signal: AbortSignal.timeout(15_000) }).then((x) => x.ok ? x.text() : null).catch(() => null);
                if (r === null) return null;
                return agilEmpty ? /"codRespuesta"\s*:\s*"02"/.test(r) : r.includes(c.name) && r.includes(String(c.income));
            }, spread),
        spreadDictation(() => dictate(doc, 'mareigua', mareiguaEmpty ? NO_INFO.mareigua!(doc) : mareiguaAnswer(doc, c.income, c.months, c.name, c.occupation), base), mareiguaRead, spread),
    ]);
    lines.push(agil.ok ? `Ágil Data ✓ ${agilEmpty ? 'sin información' : `${c.name} · ${c.occupation} · ${c.income} · ${c.months} meses`} · ${agil.hits}/${agil.reads} lecturas`
        : `Ágil Data ✗ sólo ${agil.hits}/${agil.reads} lecturas contestan lo dictado: el resto, su default`);
    lines.push(mar.ok ? `Mareigua ✓ ${mareiguaEmpty ? 'sin información' : `${c.income} · ${c.months} meses`} · ${mar.hits}/${mar.reads} lecturas`
        : `Mareigua ✗ sólo ${mar.hits}/${mar.reads} lecturas contestan lo dictado: el resto, su default`);

    const exp = await dictateExperianReport(base, doc, { ...c, quantoIncome: c.quantoIncome ?? c.income }, spread ?? { writes: 4, reads: 4 });
    lines.push(exp.ok ? `Experian ✓ score ${c.score} · ${c.consulted} consulta(s) · ${c.creditCards} tarjeta(s) · mora ${c.delinquencies} · negativos ${c.negatives} · ${exp.hits}/${exp.reads} lecturas`
        : exp.reads || exp.rounds ? `Experian ✗ sólo ${exp.hits}/${exp.reads} lecturas contestan lo dictado: el resto, su reporte de siempre`
        : 'Experian ✗ no se pudo leer su reporte para dictarlo');
    return { ok: agil.ok && mar.ok && exp.ok, lines };
}

/** Lo que se le cambia al reporte de Experian: lo que miran las categorías. Lo que no se dice queda como venía. */
export interface ExperianReportPatch {
    score?: number; consulted?: number; creditCards?: number; delinquencies?: number; negatives?: number;
    maturationSince?: string;
    /** QUANTO en pesos (los productCode 62, en miles). 0 = no estima. Sin decir, no se toca. */
    quantoIncome?: number;
}

/**
 * Le dicta a `base` el reporte ENTERO de Experian para esa cédula (lo leen `hdcplus`, `hdcplus/acierta-quanto` y
 * `hdcplus/quanto`): se le pide el suyo, se le cambia lo que miran las categorías y se le dicta de vuelta.
 *
 * En mimic, primero se olvida lo dictado a Experian para esa cédula: si quedó una falla (`__http_status`), su reporte
 * no se podría leer para armar el nuevo.
 */
export async function dictateExperianReport(base: string, doc: string, p: ExperianReportPatch,
    spread: Spread = { writes: 4, reads: 4 }): Promise<{ ok: boolean; hits: number; reads: number; rounds: number }> {
    if (isMimic(base)) await forgetDictation(doc, 'experian', base);
    let report: any = null;
    for (let i = 0; i < 4 && !report; i++) {
        const got = await hdcplusFor(base, doc);
        const r = got?.ReportHDCplus;
        if (!r?.models?.[0] || !r.agregatedInfo?.overview?.principals) continue;
        if (p.score !== undefined) r.models[0].scoreValue = p.score;
        const principals = r.agregatedInfo.overview.principals;
        const set = (k: string, v: unknown) => { if (v !== undefined) principals[k] = v; };
        set('consultedLast6Months', p.consulted); set('currentNegativeCredits', p.delinquencies);
        set('negativeHistoricalLast12Months', p.negatives); set('maturationSince', p.maturationSince);
        if (p.creditCards !== undefined) r.creditCard = Array.from({ length: p.creditCards }, (_, k) => activeCard(k));
        // Quanto (el ingreso estimado): este mismo reporte también lo sirve Acierta+Quanto, y el backend pisa el ingreso
        // con el promedio de los productCode 62 (por posición, en miles).
        if (p.quantoIncome !== undefined) {
            const quanto = (r.productValueList?.[0] ?? []).filter((x: any) => Number(x.productCode) === 62);
            const avg = Math.round(p.quantoIncome / 1000);
            [avg, Math.round(avg * 0.7), Math.round(avg * 1.3)].forEach((v, k) => { if (quanto[k]) quanto[k].value = v; });
        }
        report = got;
    }
    if (!report) return { ok: false, hits: 0, reads: 0, rounds: 0 };
    return spreadDictation(() => dictate(doc, 'experian', report, base), async () => {
        const back = await hdcplusFor(base, doc);
        if (!back) return null;
        const r = back?.ReportHDCplus;
        return (p.score === undefined || r?.models?.[0]?.scoreValue === p.score)
            && (p.consulted === undefined || r?.agregatedInfo?.overview?.principals?.consultedLast6Months === p.consulted);
    }, spread);
}

/**
 * Reparte un dictado entre los contenedores del lambda y no lo da por hecho hasta que TODAS las lecturas lo
 * devuelven (F-245). El lambda corre en varios contenedores y cada uno guarda lo dictado en su memoria: un POST
 * llega a uno solo, y una lectura en serie cae siempre en el mismo contenedor caliente, así que la confirmación
 * de a uno salía ✓ con la mitad de los contenedores contestando la persona por defecto. Medido en qa el
 * 2026-10-26 (solicitud 504067): seis lecturas a la vez, cinco con lo dictado y una con JUAN CARLOS PEREZ GOMEZ.
 *
 * Cada ronda dispara `writes` dictados a la vez (llegan a más contenedores) y después `reads` lecturas a la vez.
 * Una lectura que NO CONTESTA (`read` devuelve null) no cuenta: con 12 a la vez el lambda devuelve algunos 500 de
 * 36 bytes por su límite de concurrencia, y eso no es «contestó la default». Queda dictado cuando ninguna lectura
 * contesta otra cosa y al menos la mitad contestó. No es una garantía —un contenedor que el lambda levante
 * después nace vacío—, pero achica mucho la ventana: con 12 dictados y 12 lecturas, tres tandas de 12 lecturas
 * a la vez dieron 10 con lo dictado y 2 errores cada una, ninguna con la persona por defecto.
 */
export async function spreadDictation(write: () => Promise<unknown>, read: () => Promise<boolean | null>,
    { writes = 12, reads = 12, rounds = 6 } = {}): Promise<{ ok: boolean; hits: number; reads: number; rounds: number }> {
    let hits = 0, answered = 0;
    for (let round = 1; round <= rounds; round++) {
        await Promise.all(Array.from({ length: writes }, () => write().catch(() => false)));
        const got = await Promise.all(Array.from({ length: reads }, () => read().catch(() => null)));
        answered = got.filter((g) => g !== null).length;
        hits = got.filter((g) => g === true).length;
        if (hits === answered && answered * 2 >= reads) return { ok: true, hits, reads: answered, rounds: round };
    }
    return { ok: false, hits, reads: answered, rounds };
}
