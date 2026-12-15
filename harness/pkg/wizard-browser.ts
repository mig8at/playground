// wizard-browser.ts — operar el wizard con NAVEGADOR, pantalla por pantalla, sin ventana.
//
// Es el segundo motor del caminador (`dev/walk-wizard.ts --motor navegador`). El primero habla el
// protocolo del front por HTTP y corre todo el lado servidor; éste abre Chromium sin ventana y clickea,
// así que además corre **el JavaScript del cliente**: hidratación, estado de React, validaciones del
// componente, máscaras de input. Ahí viven los bugs que el otro motor no puede ver (F-88: el runner por
// consola en verde con el visual roto).
//
// NO HAY UN SELECTOR POR PANTALLA, y es a propósito. Las pantallas del cierre del wizard
// —confirmación, fecha de pago, plan, firma, OTP— **no tienen `data-testid`**: verificado el 2026-09-03
// contra la rama de qa. Así que la estrategia es la que ya probó el caminador del canal QR en nueve
// pantallas: llenar todo lo que se reconozca y clickear el primer botón de avance habilitado. Eso lo
// hace `pkg/autofill-qr.ts`, compartido por los dos caminadores.
//
// Lo único que SÍ necesita puntería es elegir una entidad concreta del listado, porque ahí el caminador
// no puede tomar «la primera»: el caso pide una. Se resuelve por el NOMBRE de la entidad, que se lee de
// la base — el listado lo muestra y es lo único estable sin testids.
import fs, { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { blockDevOverlays } from './dev-overlays.ts';
import { chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { autofill, clickAdvance, validationErrors, readToEnd, HANDS, waitForPerson, type Field } from './autofill-qr.ts';
import { installWompiWidget } from './wompi-widget.ts';
import { OTP_ASK, askOtp, forgetOtp } from './otp-ask.ts';

export type WizardData = {
    tel: string; doc: string; amount: number; income: number;
    nombre?: string; apellido?: string; email?: string; direccion?: string;
    /** La cuota inicial que pide el caso (`--cuota-inicial`). Sin ella se cae al 20 % — ver el campo. */
    cuotaInicial?: number;
    /** El OTP real que tecleó la persona (`E2E_OTP_ASK=1`): pisa el del bypass en la pantalla de OTP. */
    otpCode?: string;
};

/** El mapa de campos del wizard. Lo específico del canal; el motor de llenado es compartido.
 *  Los `tecleado: true` son los inputs con máscara: `fill()` salta el transformer y pierde caracteres
 *  (la convención está documentada en `pkg/wizard-steps.ts`, que usa el mismo criterio). */
export const WIZARD_FIELDS = (d: WizardData, sheet = ''): Field[] => [
    { testId: 'amount-input', label: /monto|cu[aá]nto/i, valor: String(d.amount), tecleado: true },
    { testId: 'phone-input', label: /celular|tel[eé]fono/i, name: 'phoneNumber', valor: d.tel },
    // ⚠ SON DOS OTP DISTINTOS Y NO SE PARECEN EN NADA SALVO EL NOMBRE DEL CAMPO. El del onboarding son
    // los ÚLTIMOS 4 del teléfono; el de la FIRMA del pagaré son los últimos 6 (`case.ts` usa el mismo
    // criterio en su cierre). Con 4 dígitos en la pantalla de firma el campo se llena, no da error, y el
    // botón simplemente nunca se habilita: se lee como «pantalla trabada» (2026-09-03).
    { testId: 'otp-input', name: 'otp', valor: d.otpCode ?? (sheet === 'otp-validation' ? d.tel.slice(-6) : d.tel.slice(-4)) },
    /* ⚠ El documento NO se llama igual en todos lados: Colombia dice «Número de documento» y el funnel
     * dinámico de RD dice «Número de identidad». Con el patrón atado a «documento», el recorrido de
     * CeluRD moría en `request-personal-info` repitiendo «Ingresa tu número de identidad para
     * continuar» — un mensaje del producto para un hueco del harness. Medido el 2026-09-18. */
    { testId: 'docnum-input', label: /n[uú]mero de (documento|identidad)|c[eé]dula/i, name: 'documentNumber', valor: d.doc, tecleado: true },
    { testId: 'name-input', label: /^nombre/i, name: 'name', valor: d.nombre ?? 'CARLOS' },
    { testId: 'surname-input', label: /apellido/i, name: 'surname', valor: d.apellido ?? 'RUIZ' },
    { testId: 'email-input', label: /correo|email/i, name: 'email', valor: d.email ?? `qa${d.doc}@gmail.com` },
    { label: /direcci[oó]n/i, name: 'address', valor: d.direccion ?? 'Calle 1 # 2-3' },
    { testId: 'monthly-income-input', label: /ingreso/i, name: 'monthlyIncome', valor: String(d.income), tecleado: true },
    /* La CUOTA INICIAL del formulario del vehículo (BCP). Va un 20 % del valor — el runner por HTTP usa
     * 10.000 absolutos sobre 60.000, que es del mismo orden; acá tiene que escalar porque el caminador
     * corre con el monto que le pidan.
     *
     * ⚠ NO se llena «Monto a financiar» a propósito: `bcp-return.ts` anota que ese campo lo calcula el
     * JAVASCRIPT DEL CUSTOMER, que es justo lo que el camino HTTP no puede ver. Dejarlo vacío convierte
     * al caminador en la prueba de si de verdad se autocalcula — llenarlo a mano taparía la respuesta. */
    /* ⚠ EL 20 % ES UN RESPALDO, NO LA REGLA — y cuando el caso pide un valor, MANDA EL CASO.
     * `--cuota-inicial` existía y este motor la ignoraba en silencio: la bandera sólo alimentaba el
     * payload que arma el camino HTTP, así que con navegador se tecleaba igual el 20 % pasara lo que
     * pasara. Medido el 2026-09-18 contra Motai C (168): sobre $2.000.000 la entidad exige **36 %**, el
     * caminador escribía $400.000 y la pantalla repetía «La cuota inicial mínima es $ 720.000» hasta
     * agotar los intentos — con `CUOTA=720000` puesto en la línea de comandos. Una perilla documentada
     * que no mueve nada es peor que no tenerla: manda a buscar el problema en el producto.
     * El respaldo se queda porque el vehicular de BCP no declara mínimo y ahí cualquier valor sirve. */
    { label: /cuota inicial|pago inicial/i, name: 'down_payment', valor: String(d.cuotaInicial ?? Math.round(d.amount * 0.2)), tecleado: true },
    /* Los dos campos del SEGUNDO formulario del vehículo de BCP (`bcp-vehiculo-paso-2`), el que va
     * DESPUÉS del gate manual. Su esquema los declara `text` sin regex y con `minLength: 1`, así que
     * cualquier cadena sirve; se les da igual la FORMA de un chasis y un motor de verdad —17 caracteres
     * el primero— porque una captura con «CARLOS RUIZ» en el número de chasis no se puede mirar y
     * decir si la pantalla está bien. Derivados del documento: distintos por caso y reproducibles. */
    /* El formulario adicional de Credifamilia (paso «Información Financiera»): activos y pasivos son obligatorios, y
     * Credifamilia valida activos > 1 SMLMV y pasivos <= activos. Los mismos valores que `credifamilia-form.ts`
     * siembra por HTTP. Medido el 2026-12-15: sin ellos el navegador se quedaba en «Total activos es requerido». */
    { label: /total activos/i, name: 'total_assets', valor: '30000000', tecleado: true },
    { label: /total pasivos?/i, name: 'total_liabilities', valor: '5000000', tecleado: true },
    { label: /n[uú]mero de chasis/i, name: 'chassis_number', valor: `9BWZZZ377VT${d.doc.slice(-6)}`, tecleado: true },
    { label: /n[uú]mero de motor/i, name: 'engine_number', valor: `ABC${d.doc.slice(-9)}`, tecleado: true },
];

/** Un navegador para toda la tanda; UN CONTEXTO POR CASO.
 *  El contexto es el perfil aislado (cookies, storage), o sea «un cliente distinto», y cuesta ~50-100 MB
 *  contra los cientos de un navegador entero: es lo que hace viable correr varios a la vez. */
/* JARVIS_CHROME=1: el caminador no lanza un Chromium, maneja el CHROME DE LA PERSONA a través del puente de Jarvis
 * (`jarvis/server/chrome.go`, la extensión Jarvis): mismo motor, mismas pantallas, pero en una pestaña real de su
 * Chrome (grupo «Jarvis»), que se cierra al terminar. Lo usa `make jarvis-vtex-purchase`. Diferencias, todas en
 * `openContext`/`closeContext`: el contexto es el de su Chrome (no se crea otro ni se cierra), el agente de iPhone se
 * pone por CDP a esa pestaña, y no hay traza de Playwright. */
const JARVIS_CHROME = process.env.JARVIS_CHROME === '1';
const JARVIS_CDP = process.env.JARVIS_CDP || 'ws://127.0.0.1:5203/api/chrome/cdp';
const jarvisPages = new WeakMap<BrowserContext, Page[]>();

/* HARNESS_SLOW=<ms> (o JARVIS_SLOW): una pausa antes de cada acción, para que se vea cada campo y cada clic, en el Chrome
 * de la persona (`make jarvis-walk SLOW=1200`) o en la ventana y el video del Chromium propio (`make harness-run`). */
const SLOW = Number(process.env.HARNESS_SLOW || process.env.JARVIS_SLOW || 0);
/* HARNESS_VIDEO=<carpeta>: graba cada caso (un .webm por pestaña, del tamaño del celular) y al cerrar lo pasa a .mp4,
 * que se comparte en Slack o WhatsApp. Sólo con el Chromium propio: Playwright no graba un contexto que no creó, y el
 * del Chrome de la persona no lo crea él (`make harness-run`). */
const VIDEO_DIR = process.env.HARNESS_VIDEO || '';
const PHONE = { width: 420, height: 900 };

export async function openBrowser(opts: { headed?: boolean } = {}): Promise<Browser> {
    const slow = SLOW > 0 ? { slowMo: SLOW } : {};
    if (JARVIS_CHROME) return chromium.connectOverCDP(JARVIS_CDP, slow);
    // Con ventana, del tamaño del celular (más la barra de la ventana), para que se vea como uno.
    return chromium.launch({ headless: !opts.headed, ...slow, ...(opts.headed ? { args: [`--window-size=${PHONE.width},${PHONE.height + 90}`] } : {}) });
}

const UA_MOBILE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15 '
    + '(KHTML, like Gecko) Version/16.5 Mobile/15E148 Safari/604.1';

/** Lo que el navegador vio y un log de consola no cuenta: los errores del cliente y las llamadas que
 *  fallaron. Se recolecta SIEMPRE (cuesta nada) y se imprime sólo si el caso sale mal. */
export type Evidence = { consola: string[]; red: string[] };

/**
 * ¿Es ruido conocido del ambiente LOCAL, y por lo tanto no es evidencia de nada?
 *
 * Vive acá y se exporta porque **la usan los dos caminadores con navegador** (éste y `walk-qr.ts`).
 * Tener dos listas era la forma segura de que una aprendiera algo que la otra no: pasó: la del canal QR
 * no conocía `ws.credito` y tapaba su informe con cuatro líneas de WebSocket.
 *
 * ⚠ Recibe el mensaje COMPLETO, nunca uno recortado — ver el comentario del handler de consola.
 *
 * ⚠ Y la hidratación va ACOTADA AL `nonce`, no entera. Antes el patrón era `hydrat` a secas y se comía
 * TODOS los avisos de hidratación, que es justo el modo de falla nº1 de este canal: si el DOM del
 * servidor y el del cliente no coinciden, react-hook-form monta con sus defaults, el formulario queda
 * inválido y **el botón nunca se habilita, sin un solo mensaje de error**. Lo único que de verdad es
 * ruido es el `nonce`, y está medido por qué (2026-09-18): `applySecurityHeaders` hace
 * `if (!import.meta.env.PROD) return`, así que `react-router dev` no manda cabecera CSP; el navegador
 * sólo vacía el atributo `nonce` cuando hay una CSP entregada por cabecera; y el cliente renderiza
 * `nonce=""` porque `useNonce()` no tiene proveedor fuera del servidor. Desplegado no pasa.
 */
/**
 * Bloquea las herramientas de DEPURACIÓN que el front carga sólo en dev.
 *
 * ⚠ NO ES COSMÉTICO: `react-scan` monta un `<div id="react-scan-root">` que cubre el viewport y
 * **INTERCEPTA LOS CLICKS**. Medido el 2026-09-18 en `entidad/simulador` con viewport de 420×900: el
 * botón estaba visible, habilitado y estable, y Playwright reintentó 15 veces hasta el timeout con
 * «<div id="react-scan-root"></div> intercepts pointer events». A ancho de escritorio el mismo click
 * funcionaba, así que parecía un defecto de MÓVIL del producto — y no lo era.
 *
 * Y el argumento de fondo: `entry.client.tsx` lo inyecta bajo `import.meta.env.DEV`, o sea que **en
 * producción ese script no existe**. Caminar con él cargado es probar una pantalla que ningún cliente
 * ve. Bloquearlo no es hacerle trampa al test: es acercarlo a lo real.
 */
/**
 * Lo que el caminador aborta A PROPÓSITO. Una sola definición para las dos cosas que la usan —el
 * bloqueo y el filtro del informe de red—, porque tenerla escrita dos veces es exactamente como
 * empiezan a derivar: se agrega una herramienta al bloqueo y su aborto reaparece como «falla».
 */
const DEV_TOOLS = /react-scan|react-grab/;

export async function blockDevTools(page: Page): Promise<void> {
    await page.route(DEV_TOOLS, (path) => path.abort()).catch(() => {});
}

export function isLocalNoise(fullMessage: string): boolean {
    if (/hydrat/i.test(fullMessage)) return /nonce/.test(fullMessage);
    return /React DevTools|PostHog|Lit is in dev|react-scan|react-grab|Download the React|Select is changing|ws\.credito|WebSocket connection|ERR_NAME_NOT_RESOLVED|ERR_FAILED|favicon/i
        .test(fullMessage);
}

/**
 * Las líneas que se imprimen cuando un caso **cerró bien pero el navegador registró errores**.
 *
 * Existe como función aparte —y pura— porque es la rama más difícil de alcanzar corriendo: hace falta un
 * caso que cierre Y que además haya ensuciado la consola, y en local los casos que ensucian suelen ser
 * justo los que no cierran. Sin esta costura la rama quedaba escrita y sin ejercitar, que es como se
 * cuelan los errores que nadie ve hasta que importan.
 *
 * Devuelve `[]` cuando no hay nada que decir, así el caso feliz no imprime ruido.
 */
export function evidenceNotice(consoleOut: string[], red: string[], maximum = 3): string[] {
    if (!consoleOut.length && !red.length) return [];

    const account = [
        consoleOut.length ? `${consoleOut.length} de consola` : '',
        red.length ? `${red.length} de red` : '',
    ].filter(Boolean).join(' y ');

    // ⚠ NO dice «falló» ni cambia el veredicto: el caso cerró. Es una invitación a mirar, no un
    // resultado — si fuera un volcado entero en cada caso feliz, la tanda se volvería ilegible y se
    // aprendería a saltearlo, que es exactamente como muere una señal.
    return [
        `⚠ cerró, pero el navegador registró ${account} — no cambia el veredicto, pero mirá:`,
        ...[...consoleOut, ...red].slice(0, maximum).map((l) => `   ${l}`),
    ];
}

export async function openContext(browser: Browser, baseURL: string, opts: { traza?: string; storageState?: string } = {})
: Promise<{ ctx: BrowserContext; page: Page; evidencia: Evidence }> {
    const ctx = JARVIS_CHROME ? browser.contexts()[0] : await browser.newContext({
        baseURL, userAgent: UA_MOBILE, viewport: PHONE,
        ...(VIDEO_DIR ? { recordVideo: { dir: VIDEO_DIR, size: PHONE } } : {}),
        ...(opts.storageState ? { storageState: opts.storageState } : {}),
    });
    await blockDevOverlays(ctx);
    // La TRAZA de Playwright: DOM por acción, red y consola, en un zip que se abre con
    // `npx playwright show-trace`. Es la evidencia que un log no puede dar, y se guarda SÓLO si el caso
    // falla (quien llama decide en `closeContext`).
    if (opts.traza && !JARVIS_CHROME) await ctx.tracing.start({ screenshots: true, snapshots: true, sources: false }).catch(() => {});
    // La cuota inicial: el widget de Wompi simulado, que acá paga solo (`pkg/wompi-widget.ts`). Sin esto la
    // compra con cuota inicial se quedaba en `/down-payment`, frente al checkout real de Wompi.
    await installWompiWidget(ctx, { auto: true });
    const page = await ctx.newPage();
    await blockDevTools(page);
    if (JARVIS_CHROME) {
        await asJarvisTab(ctx, page, baseURL);
        // La sesión del asesor (canal de asesor): en su Chrome no hay `newContext({ storageState })`, así que se cargan
        // las cookies en el contexto y el localStorage del wizard en esta pestaña, al abrir su origen. Es la cuenta de
        // prueba del comercio (`c<hash>-fake@`), y sólo para el origen del wizard que dice el archivo.
        if (opts.storageState) {
            const state = JSON.parse(readFileSync(opts.storageState, 'utf8')) as { cookies?: any[]; origins?: { origin: string; localStorage: { name: string; value: string }[] }[] };
            if (state.cookies?.length) await ctx.addCookies(state.cookies);
            await page.addInitScript((origins) => {
                const mine = origins.find((o) => o.origin === location.origin);
                for (const { name, value } of mine?.localStorage ?? []) localStorage.setItem(name, value);
            }, state.origins ?? []);
        }
    }

    // ⚠ ESTO FALTABA Y SE NOTÓ EN LA PRIMERA CORRIDA REAL (2026-09-03): el caminador reportó «Error al
    // cargar los documentos» —un muro que el motor HTTP no ve— y no pudo decir POR QUÉ, porque no
    // miraba ni la consola ni la red. Un caminador con navegador que no recoge las dos cosas tira a la
    // basura la mitad de lo que el navegador sabe.
    // Se DEDUPLICA con contador: el mismo error repetido cuatro veces gasta el cupo y tapa el que
    // aparece una sola vez, que suele ser el importante (así casi se perdió el «No routes matched»).
    const evidence: Evidence = { consola: [], red: [] };
    const seen = new Map<string, number>();
    const annotate = (where: 'consola' | 'red', line: string) => {
        const n = (seen.get(line) ?? 0) + 1;
        seen.set(line, n);
        if (n === 1) evidence[where].push(line);
        else {
            const i = evidence[where].findIndex((l) => l.startsWith(line));
            if (i >= 0) evidence[where][i] = `${line}   ×${n}`;
        }
    };
    page.on('console', (m) => {
        if (m.type() !== 'error' && m.type() !== 'warning') return;
        // ⚠ SE DECIDE SOBRE EL TEXTO COMPLETO Y SE RECORTA DESPUÉS. Antes se recortaba a 220 y se
        // filtraba sobre eso: funcionaba de casualidad porque los patrones caían al principio, pero
        // cualquier regla que mire más adentro del mensaje —como la del `nonce`, que aparece en el diff
        // de React pasado el carácter 400— no mordería nunca. Y un filtro que no filtra no falla: deja
        // pasar el ruido y parece que la regla no sirve.
        const complete = m.text();
        if (isLocalNoise(complete)) return;
        // ⚠ 600 Y NO 220. Los errores de React que MÁS sirven —«cannot contain a nested», los avisos de
        // hidratación— ponen la pila de componentes DESPUÉS del encabezado, así que 220 daba el título y
        // se comía el único dato que ubica el problema. Medido el 2026-09-18: un `<button>` anidado en la
        // tarjeta de entidad se pudo ver pero no localizar. No hay riesgo de volumen: esto deduplica con
        // contador y corta a 40 entradas.
        if (evidence.consola.length < 40) annotate('consola', `${m.type()}: ${complete.slice(0, 600)}`);
    });
    page.on('pageerror', (e) => {
        if (evidence.consola.length < 40) annotate('consola', `pageerror: ${String(e.message).slice(0, 220)}`);
    });
    page.on('requestfailed', (r) => {
        // ⚠ LO QUE ABORTAMOS NOSOTROS NO ES UNA FALLA, y reportarlo cuesta caro: el informe de la
        // corrida del 2026-09-18 encabezaba «llamadas que FALLARON» con
        // `falló GET /react-scan/dist/auto.global.js — net::ERR_FAILED`, que es el bloqueo del arreglo
        // de F-233 haciendo su trabajo. Un caminador que denuncia su propia decisión como un fallo del
        // producto gasta la atención justo donde se mira primero.
        if (DEV_TOOLS.test(r.url())) return;
        if (evidence.red.length < 40) annotate('red', `falló ${r.method()} ${shorten(r.url())} — ${r.failure()?.errorText ?? '?'}`);
    });
    page.on('response', (r) => {
        if (r.status() < 400) return;
        if (evidence.red.length < 40) annotate('red', `HTTP ${r.status()} ${r.request().method()} ${shorten(r.url())}`);
    });
    return { ctx, page, evidencia: evidence };
}

const shorten = (u: string) => { try { const x = new URL(u); return x.pathname.slice(0, 90) + (x.search ? '?…' : ''); } catch { return u.slice(0, 90); } };

/** Cierra el contexto y, sólo si el caso salió mal, deja la traza en disco. */
/** Una pestaña del caminador en el Chrome de la persona: agente de celular por CDP, `goto` relativos a la base, sin
 *  las herramientas de desarrollo, y anotada para cerrarla al final. */
async function asJarvisTab(ctx: BrowserContext, page: Page, baseURL: string): Promise<void> {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setUserAgentOverride', { userAgent: UA_MOBILE });
    const goto = page.goto.bind(page);
    page.goto = ((url: string, o?: any) => goto(/^https?:/.test(url) ? url : baseURL.replace(/\/$/, '') + url, o)) as typeof page.goto;
    jarvisPages.set(ctx, [...(jarvisPages.get(ctx) ?? []), page]);
}

/** JARVIS_CHROME: el CLIENTE en su propia pestaña. En el canal de asesor, al elegir una CreditopX el backend le manda
 *  al cliente el enlace para seguir desde su celular; con Jarvis eso se ve como lo que es: la pestaña del asesor se
 *  queda en «se envió un mensaje» y el cliente sigue en otra. Fuera de Jarvis devuelve null (el caminador sigue en la
 *  misma página, como siempre). */
export async function openCustomerTab(ctx: BrowserContext, baseURL: string): Promise<Page | null> {
    if (!JARVIS_CHROME) return null;
    const page = await ctx.newPage();
    await blockDevTools(page);
    await asJarvisTab(ctx, page, baseURL);
    return page;
}

export async function closeContext(ctx: BrowserContext, saveTo: string | null): Promise<void> {
    if (JARVIS_CHROME) {
        // Su Chrome no se cierra: sólo las pestañas que abrió el caminador.
        for (const p of jarvisPages.get(ctx) ?? []) await p.close().catch(() => {});
        return;
    }
    if (saveTo) await ctx.tracing.stop({ path: saveTo }).catch(() => {});
    else await ctx.tracing.stop().catch(() => {});
    // El video se escribe al cerrar el contexto: se piden antes las rutas y se espera el archivo después.
    const videos = VIDEO_DIR ? ctx.pages().map((p) => p.video()).filter((v) => v !== null) : [];
    await ctx.close().catch(() => {});
    for (const v of videos) {
        const webm = await v!.path().catch(() => null);
        if (webm) console.log(`  🎬 video: ${toMp4(webm)}`);
    }
}

/** CUÁNTO DEL PRINCIPIO ES BLANCO: la página vacía mientras carga el wizard (medido el 2026-11-19: ~1 s en local, ~7 s
 *  contra qa). Se mira un cuadro cada medio segundo de los primeros 30, en gris y chiquito, y el primero que no es casi
 *  todo blanco es donde empieza el video. Sin ffmpeg o sin contenido en ese tramo, 0: no se corta nada. */
export function blankLead(file: string): number {
    const W = 24, H = 52, STEP = 0.5;
    const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-t', '30', '-i', file, '-vf', `fps=${1 / STEP},scale=${W}:${H}`, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 64 * 1024 * 1024 });
    const buf: Buffer | undefined = r.stdout as any;
    if (r.status !== 0 || !buf?.length) return 0;
    const frame = W * H;
    for (let i = 0; i * frame < buf.length; i += 1) {
        let sum = 0;
        for (let j = i * frame; j < Math.min((i + 1) * frame, buf.length); j += 1) sum += buf[j];
        if (sum / frame < 250) return Math.max(0, i * STEP - 0.3);
    }
    return 0;
}

/** El .webm de Playwright a .mp4 (H.264, que abre cualquier teléfono). Sin ffmpeg queda el .webm y se dice. */
export function toMp4(webm: string): string {
    const mp4 = webm.replace(/\.webm$/, '.mp4');
    const lead = blankLead(webm);
    const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...(lead > 0 ? ['-ss', lead.toFixed(1)] : []), '-i', webm, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4]);
    if (r.status !== 0) return `${webm} (sin pasar a mp4: ${r.error ? 'falta ffmpeg' : String(r.stderr).trim().slice(0, 120)})`;
    fs.rmSync(webm, { force: true });
    return mp4;
}

/** Un banner de error a la vista. Es el muro que el motor HTTP no ve: el front puede responder 200 y
 *  pintar «Error al cargar la información» (F-88). */
export async function errorBanner(page: Page): Promise<string | null> {
    const t = await page.getByText(/Error al cargar|no pudimos|hubo un problema|intenta de nuevo|algo sali[oó] mal/i)
        .first().textContent({ timeout: 400 }).catch(() => null);
    return t ? t.trim().slice(0, 90) : null;
}

/**
 * Elige una entidad del listado por su NOMBRE (el caso pide una concreta, no «la primera»).
 * Devuelve lo que encontró: la lista de nombres visibles sirve para reportar por qué no estaba.
 */
/** ¿El botón se puede clickear de verdad? `isVisible` no alcanza: una tarjeta CERRADA deja su botón en
 *  el DOM, con tamaño, recortado por el `overflow-hidden` de la tarjeta — Playwright lo da por visible y
 *  el click se queda 15 s esperando porque «la tarjeta intercepta el puntero». Se mira qué elemento hay
 *  en el centro del botón: si no es él, no está a la vista. */
async function reachable(btn: ReturnType<Page['getByRole']>): Promise<boolean> {
    // Al CENTRO de la pantalla y no «a la vista»: en el front local la barra flotante de desarrollo
    // («120 FPS», abajo a la derecha) tapa justo el borde inferior, donde `scrollIntoViewIfNeeded` deja
    // el botón. Medido el 2026-09-25 con «Validar Pre aprobado» de Creditop X.
    await btn.evaluate((b) => b.scrollIntoView({ block: 'center' })).catch(() => {});
    return btn.evaluate((b) => {
        const r = b.getBoundingClientRect();
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !!top && (top === b || b.contains(top));
    }).catch(() => false);
}

/** El botón que ELIGE la entidad dentro de su tarjeta desplegada: el más cercano por debajo del
 *  encabezado. Por posición y no por el DOM, porque la tarjeta no tiene un contenedor con nombre. */
// «Tu crédito está listo →»: el botón de una tarjeta ya preaprobada que entrega al cliente a la entidad (`LenderCard.tsx`, `isReady`); medido el 2026-12-15 con Crédito 365.
const CARD_CTA = /validar pre ?aprobado|activar mi cr[eé]dito|tu cr[eé]dito est[aá] listo|continuar|solicitar|elegir|seleccionar/i;
async function ctaInCard(page: Page, header: ReturnType<Page['getByRole']>) {
    const cands = page.getByRole('button', { name: CARD_CTA });
    const n = await cands.count().catch(() => 0);
    let best: ReturnType<Page['getByRole']> | null = null;
    let bestDy = Infinity;
    for (let i = 0; i < n; i++) {
        const c = cands.nth(i);
        if (!(await c.isVisible().catch(() => false)) || !(await c.isEnabled().catch(() => false))) continue;
        if (!(await reachable(c))) continue;
        // El encabezado se mide DESPUÉS de `reachable`, que mueve la página: medido antes, la distancia
        // comparaba dos coordenadas de pantallas distintas y el botón de la tarjeta quedaba descartado.
        const hb = await header.boundingBox().catch(() => null);
        const box = await c.boundingBox().catch(() => null);
        if (!hb || !box) continue;
        const dy = box.y - (hb.y + hb.height);
        // Hasta 600 px: lo que mide una tarjeta abierta con su aviso de cuota inicial. Más lejos ya es
        // otra tarjeta.
        if (dy >= 0 && dy <= 600 && dy < bestDy) { best = c; bestDy = dy; }
    }
    return best;
}

/** `lookOnly`: sólo confirma que la entidad está en el listado, SIN abrir ni elegir su tarjeta (elegir escribe en la
 *  solicitud). Es lo que necesita una corrida que termina en el listado y pidió una entidad concreta. */
export async function chooseEntity(page: Page, name: string, opts: { lookOnly?: boolean } = {}): Promise<{ ok: boolean; found?: boolean; visibles: string[]; motivo?: string }> {
    // El listado se arma con las tarjetas ya resueltas: se espera a que aparezca alguna antes de mirar.
    // ⚠ Y NO SÓLO A UN BOTÓN «continuar/solicitar/elegir»: en los listados de tarjetas desplegables no
    // hay ninguno, y esta espera se comía sus 30 s enteros en cada caso (medido el 2026-09-25). La señal
    // de que el listado está completo la da la pantalla: «Hemos terminado de consultar…».
    // ⚠ TAMBIÉN LOS BOTONES DE ELEGIR DE UNA TARJETA y el NOMBRE de la entidad: el listado de una sola opción («Opción más
    // adecuada según tu perfil», Finandina) no dice «Hemos terminado…» ni tiene «continuar»: su botón es «Activar mi
    // crédito». Sin esto la espera se comía sus 30 s enteros en cada corrida (medido el 2026-11-19: 30–35 s en local y qa).
    // ⚠ Y LISTO, NO SÓLO DIBUJADO: la tarjeta aparece con su nombre mientras todavía consulta, con el botón apagado; mirar
    // ahí daba «no se pudo elegir». Se espera a que termine: el texto final, o un botón de elegir HABILITADO.
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // ⚠ Y LA PEDIDA, NO CUALQUIERA: el botón habilitado de OTRA tarjeta cortaba la espera. Medido el 2026-12-11 en qa
    // (Rogans, 505658): Addi (rt=0) se habilitó primero, la pantalla seguía en «Estamos cargando las opciones…» y el
    // caminador dijo «Rogans X no está en el listado» con su cupo ya aprobado en el backend. Si el nombre todavía no
    // se ve, se sigue esperando hasta el tope.
    const cta = /continuar|solicitar|elegir|seleccionar|activar mi cr[eé]dito|validar pre ?aprobado/i;
    const wanted = new RegExp(escaped, 'i');
    for (const until = Date.now() + 30_000; Date.now() < until;) {
        if (await page.getByText(/hemos terminado de consultar/i).first().isVisible().catch(() => false)) break;
        const ready = await page.getByRole('button', { name: cta }).evaluateAll((bs) =>
            bs.some((b) => !(b as HTMLButtonElement).disabled && (b as HTMLElement).offsetParent !== null)).catch(() => false);
        const shown = await page.getByText(wanted).first().isVisible().catch(() => false);
        if (ready && shown) break;
        await page.waitForTimeout(300);
    }
    /* ⚠ UN CREDITOPX ROTATIVO MUESTRA ANTES SU PRESENTACIÓN: «Así funciona tu cupo rotativo» con un solo «Continuar»,
     * que tapa el listado. Sin pasarla, el nombre de la entidad no está en la pantalla y el caminador decía «no está en
     * el listado» (2026-11-06, la copia de Mario Hernández en qa, entidad 200). Se pasa como la pasaría el cliente. */
    const revolvingIntro = page.getByText(/así funciona tu\s+cupo rotativo/i).first();
    if (await revolvingIntro.isVisible().catch(() => false)) {
        await page.getByRole('button', { name: /^continuar$/i }).first().click({ timeout: 10_000 }).catch(() => {});
        await revolvingIntro.waitFor({ state: 'hidden', timeout: 10_000 }).catch(() => {});
        await page.waitForTimeout(700);
    }
    // JARVIS_HANDS: la entidad la elige la persona; se marca su tarjeta y se espera a que la página siga.
    if (HANDS && !opts.lookOnly) {
        const card = page.getByRole('button', { name: new RegExp(escaped, 'i') }).first();
        if (await card.isVisible().catch(() => false)) {
            return (await waitForPerson(page, card)) ? { ok: true, visibles: [name] } : { ok: false, visibles: [name], motivo: `nadie eligió «${name}» en 15 min` };
        }
    }
    const buttons = page.getByRole('button');
    const n = await buttons.count().catch(() => 0);
    const visibles: string[] = [];
    /* ⚠ UN NOMBRE PUEDE ESTAR ADENTRO DE OTRO: «Rogans X» está en «Rogans X 0% Interés». Elegir la primera tarjeta que
     * lo CONTIENE eligió la otra entidad dos veces seguidas (medido el 2026-12-11 en qa: 505659 y 505660 quedaron con la
     * 148 pidiendo la 64, y el caminador imprimía «elegí Rogans X»). Un botón donde el nombre sigue con otra palabra
     * («Rogans X 0% Interés…») es de otra entidad y no cuenta; el texto de una tarjeta pega la tasa sin espacio
     * («Rogans X1.88% M.V…»). */
    const lowerName = name.toLowerCase();
    const candidates: number[] = [];
    let preferred = -1;
    for (let i = 0; i < n; i++) {
        const b = buttons.nth(i);
        if (!(await b.isVisible().catch(() => false))) continue;
        const txt = ((await b.textContent().catch(() => '')) ?? '').replace(/\s+/g, ' ').trim();
        if (txt) visibles.push(txt.slice(0, 40));
        const at = txt.toLowerCase().indexOf(lowerName);
        if (at < 0 || !(await b.isEnabled().catch(() => false))) continue;
        // El nombre sigue con otra palabra: es OTRA entidad de nombre más largo, no ésta. Se descarta, no se deja de
        // respaldo: era la única candidata cuando la pedida es la tarjeta destacada (que no es un botón) y se elegía igual.
        if (/^ [^\s]/.test(txt.slice(at + name.length))) continue;
        candidates.push(i);
        if (preferred < 0) preferred = i;
    }
    const pick = preferred >= 0 ? preferred : candidates[0];
    for (const i of pick === undefined ? [] : [pick]) {
        const b = buttons.nth(i);
        {
            if (opts.lookOnly) return { ok: true, visibles };
            /* ⚠ UNA TARJETA QUE SE DESPLIEGA: el botón con el nombre sólo la ABRE, y el que elige la
             * entidad es otro botón, debajo, adentro de la tarjeta («Validar Pre aprobado», «Activar mi
             * crédito»). Clickear sólo el encabezado decía «elegí X» sin elegir nada, y la vuelta siguiente
             * la cerraba: cinco intentos y «la pantalla no avanza». Medido el 2026-09-25 con Compucredit,
             * Creditop X y Credifamilia por la tienda.
             * Se decide por lo que SE VE y no por `aria-expanded`, que esta tarjeta no tiene: si ya hay un
             * botón de elegir pegado debajo, está abierta y no se vuelve a clickear (la cerraría). */
            let cta = await ctaInCard(page, b);
            if (!cta) {
                const before = page.url();
                await b.click({ timeout: 15_000 }).catch(() => {});
                await page.waitForTimeout(700);   // la animación de apertura
                if (page.url() !== before) return { ok: true, visibles };   // la tarjeta misma navegó
                cta = await ctaInCard(page, b);
            }
            if (cta) {
                // Que el click falle NO puede quedar en silencio (ver `clickAdvance`): se devuelve el motivo.
                const failure = await cta.click({ timeout: 15_000 }).then(() => null)
                    .catch((e) => String(e?.message ?? e).replace(/\s+/g, ' ').slice(0, 300));
                if (failure) return { ok: true, visibles, motivo: `el click sobre el botón de la tarjeta falló: ${failure}` };
            }
            return { ok: true, visibles };
        }
    }
    // La tarjeta puede no ser un `button`: se prueba por texto y se clickea su botón de avance.
    /* ⚠ POR EL TEXTO EXACTO PRIMERO: la tarjeta DESTACADA («Opción más adecuada según tu perfil») no es un botón, y por
     * subcadena «Rogans X» encontraba también «Rogans X 0% Interés». Si el nombre exacto está, se busca el botón de
     * elegir debajo de él (`ctaInCard`) en vez de clickear cualquier botón de avance de la pantalla. */
    /* El PRIMER visible, no el primero: puede haber una copia oculta del nombre antes que la tarjeta (medido el
     * 2026-12-15 con Credifamilia en DENTIX: la tarjeta destacada a la vista y el caminador sin encontrarla). */
    const exacts = page.getByText(name, { exact: true });
    let exact = exacts.first();
    for (let i = 0, k = await exacts.count().catch(() => 0); i < k; i++) {
        if (await exacts.nth(i).isVisible().catch(() => false)) { exact = exacts.nth(i); break; }
    }
    if (await exact.isVisible().catch(() => false)) {
        if (opts.lookOnly) return { ok: true, visibles };
        /* La tarjeta puede seguir CONSULTANDO con su botón apagado: se espera hasta 20 s a que se habilite. Sin esto se
         * caía al respaldo de abajo, que apretaba el primer botón de avance de la página —el de una tarjeta cerrada,
         * tapado— (medido el 2026-12-15 con Credifamilia en DENTIX, preaprobación «pending»). */
        let cta = await ctaInCard(page, exact as ReturnType<Page['getByRole']>);
        for (let t = 0; !cta && t < 10; t++) {
            await page.waitForTimeout(2000);
            cta = await ctaInCard(page, exact as ReturnType<Page['getByRole']>);
        }
        if (cta) {
            const failure = await cta.click({ timeout: 15_000 }).then(() => null)
                .catch((e) => String(e?.message ?? e).replace(/\s+/g, ' ').slice(0, 300));
            if (failure) return { ok: true, visibles, motivo: `el click sobre el botón de la tarjeta falló: ${failure}` };
            return { ok: true, visibles };
        }
    }
    const card = page.getByText(new RegExp(escaped, 'i')).first();
    if (await card.count().catch(() => 0)) {
        if (opts.lookOnly) return { ok: true, visibles };
        await card.click({ timeout: 5_000 }).catch(() => {});
        const av = await clickAdvance(page);
        if (av.ok) return { ok: true, visibles };
        /* ⚠ ESTÁ, PERO NO SE PUEDE ELEGIR: no es «no está en el listado». Medido el 2026-11-19: Finandina en el listado
         * con «Activar mi crédito» apagado porque el monto superaba su cupo, y el caminador decía que no estaba. Se dice
         * lo que la tarjeta muestra (el monto mínimo o máximo, «no pudimos consultar…»). */
        const said = await card.locator('xpath=ancestor::*[.//button][1]').innerText().catch(() => '');
        const why = said.split('\n').map((l) => l.trim())
            .find((l) => /sin cupo|m[ií]nimo|m[aá]ximo|supera|inferior|no pudimos|no est[aá] disponible|no cumple/i.test(l)) ?? '';
        return { ok: false, found: true, visibles, motivo: `está en el listado pero no se pudo elegir${why ? `: ${why}` : ` (${av.motivo ?? 'su botón no responde'})`}` };
    }
    return { ok: false, visibles };
}

/** Llena lo que haya y clickea para avanzar. Devuelve qué llenó y qué botón apretó.
 *
 *  ⚠ REINTENTA UNA VEZ si no hay botón habilitado, y no es por las dudas: mientras el formulario se
 *  está enviando el botón queda deshabilitado, así que un caminador que mira una sola vez concluye
 *  «sin botón para avanzar» sobre una pantalla que está funcionando. Y si tras el reintento sigue sin
 *  haberlo, devuelve los MENSAJES DE VALIDACIÓN, que es lo que dice qué campo falta. */
export async function advance(page: Page, d: WizardData, sheet = ''): Promise<{ ok: boolean; hechos: string[]; boton?: string; candidatos?: string[]; errores?: string[]; motivo?: string }> {
    // `preferirRadio: /^no$/i` — la pregunta de «confirmación de cupo» se contesta NO, que es el flujo
    // estándar y lo mismo que manda el motor HTTP (`confirmQuota: 'no'`). Contestar «Sí» sería probar otro
    // flujo sin haberlo pedido: firma `already-confirmed-pre-approval`, salta el buró y recorta el listado.
    /* ⚠ LA CASILLA-SONDA SE ESPERA 1,5 s Y NO 10: medido el 2026-09-25, en una corrida de 276 s se iban
     * 100 s en diez pantallas SIN casilla esperándola hasta el tope. Acá alcanza con poco porque el bucle
     * ya esperó a que la red se calmara antes de llegar: si la pantalla tiene casilla, ya está. */
    // `E2E_OTP_ASK=1`: en las pantallas de OTP el código lo da la persona que lo recibió (`pkg/otp-ask.ts`).
    if (OTP_ASK && (sheet === 'otp' || sheet === 'otp-validation') && !d.otpCode) {
        // Si la pantalla ya dice que el código no sirvió, se pide otro (no se reusa el que se rechazó).
        if (await page.getByText(/no es correcto|expir|vencid/i).first().isVisible().catch(() => false)) forgetOtp(page.url());
        d = { ...d, otpCode: await askOtp(d.tel, sheet === 'otp-validation' ? 'firma' : 'ingreso', page.url()) };
    }
    const facts = await autofill(page, WIZARD_FIELDS(d, sheet), { preferirRadio: /^no$/i, sondaAparece: 1_500 }).catch(() => [] as string[]);
    let av = await clickAdvance(page);
    if (!av.ok) {
        // Antes de darlo por trabado: puede estar enviando (botón deshabilitado un instante) o puede
        // haber un modal que exige LEER hasta el final para habilitar el botón — el caso de la firma.
        await page.waitForTimeout(2_500);
        const readOnes = await readToEnd(page);
        if (readOnes) { facts.push(`leí ${readOnes} documento(s) hasta el final`); await page.waitForTimeout(600); }
        av = await clickAdvance(page);
    }
    /* ⚠ UN ENVÍO EN CURSO NO ES «SIN BOTÓN». Al confirmar la entidad de un CreditopX el botón queda con los puntitos
     * mientras el backend consulta listas restrictivas (TusDatos, sondeando) y el cupo: medido el 2026-11-06 con la copia
     * de Mario en qa, el POST de `confirmation` tardó más de 12 s y el caminador cortaba antes, con la solicitud sana.
     * Si hay red pendiente, se espera a que se calme (hasta 60 s) y se vuelve a mirar: la pantalla puede haber cambiado
     * sola (el action redirige) o puede aparecer el botón. */
    // ⚠ No con `waitForLoadState('networkidle')`: si la página ya llegó a ese estado una vez, vuelve AL INSTANTE, y
    // la espera era de 0 s. Se mira de verdad: cada 2 s, si la URL cambió o si apareció un botón para avanzar.
    if (!av.ok) {
        const before = page.url();
        const until = Date.now() + 60_000;
        let reread = 0;
        while (!av.ok && Date.now() < until) {
            await page.waitForTimeout(2_000);
            if (page.url() !== before) return { ok: true, hechos: [...facts, 'esperé el envío en curso: la pantalla avanzó sola'], boton: '(envío en curso)' };
            /* Y se vuelve a LEER en cada vuelta: un documento que termina de cargar después de la primera lectura (o el
             * siguiente, si el diálogo los muestra de a uno) crece y el gate de «leído hasta el final» vuelve a cerrarse.
             * Medido el 2026-12-11 con el contrato del rotativo de Champions Motos en qa (505679): una sola lectura a los
             * 2,5 s dejó «Firmar» apagado los 60 s siguientes. */
            const more = await readToEnd(page);
            if (more) reread += 1;
            av = await clickAdvance(page);
        }
        if (reread) facts.push(`volví a leer los documentos ${reread} vez/veces mientras esperaba`);
    }
    if (av.ok) return { ok: true, hechos: facts, boton: av.nombre };
    return { ok: false, hechos: facts, candidatos: av.candidatos, motivo: av.motivo, errores: await validationErrors(page).catch(() => []) };
}

/** Espera a que la pantalla cambie después de un click. Devuelve la URL nueva, o null si no se movió
 *  (que es legítimo: varias pantallas del wizard tienen PASOS INTERNOS con la misma URL). */
export async function waitForChange(page: Page, since: string, timeout = 25_000, sinceScreen?: string): Promise<string | null> {
    if (sinceScreen === undefined) {
        const ok = await page.waitForURL((u) => u.href !== since, { timeout }).then(() => true).catch(() => false);
        return ok ? page.url() : null;
    }
    // Con la huella de la pantalla: vale que cambie la URL O que cambie lo que se pide llenar.
    const until = Date.now() + timeout;
    while (Date.now() < until) {
        if (page.url() !== since) return page.url();
        const now = await screenPrint(page);
        if (now && now !== sinceScreen) return page.url();
        await page.waitForTimeout(250);
    }
    return null;
}

/** La huella de una pantalla: sus títulos y los campos que pide. Sirve para ver que un paso INTERNO
 *  avanzó (`solicitar`: del monto al teléfono; `personal-info`: de los datos a la fecha de expedición)
 *  cuando la URL no cambia. `null` si la pantalla está a medio pintar (sin títulos ni campos): un
 *  esqueleto de carga no es un paso nuevo. */
export async function screenPrint(page: Page): Promise<string | null> {
    return page.evaluate(() => {
        const titles = [...document.querySelectorAll('h1, h2')].map((e) => (e.textContent || '').trim()).filter(Boolean);
        // ⚠ Los radios y casillas de Radix son BOTONES (`role=radio`), no `input`: sin ellos, pasar del
        // resumen de la tienda a la pregunta de «confirmación de cupo» no cambiaba la huella y la espera
        // se cumplía entera (60 s, medido el 2026-09-25). Y un diálogo abierto también es un paso (la firma).
        const fields = [...document.querySelectorAll('input:not([type=hidden]), select, textarea, [role=combobox], [role=radio], [role=checkbox]')]
            .map((e) => (e as HTMLInputElement).name || e.getAttribute('aria-label') || e.getAttribute('placeholder') || e.getAttribute('value') || e.tagName);
        const dialog = document.querySelector('[role=dialog]') ? 'dialog' : '';
        return titles.length || fields.length || dialog ? `${titles.join('|')}#${fields.join(',')}#${dialog}` : null;
    }).catch(() => null);
}
