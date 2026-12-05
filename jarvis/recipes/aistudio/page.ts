// Lo que comparten las recetas de AI Studio (ask, speak, transcribe): abrir la página en el Chrome de la persona con
// Jarvis, esperar a que el botón Run termine, leer el texto de un argumento, un archivo o stdin, y sacar bytes de la
// página. No es una receta: no tiene línea de uso.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openChrome as openJarvisChrome } from '../recorder.ts';

export const argv = process.argv.slice(2);
export const flag = (n: string) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : undefined; };
export const has = (n: string) => argv.includes(`--${n}`);
export const JSON_OUT = has('json');
/** El avance va por stderr: stdout queda para la respuesta. */
export const say = (s: string) => { if (!JSON_OUT) console.error(`  ${s}`); };
/** Las rutas se resuelven desde donde se corrió el comando. */
export const resolvePath = (p: string) => path.resolve(process.env.INIT_CWD || process.cwd(), p);

/** El texto de entrada: `--file`, después stdin (sólo si de verdad viene un `|` o un `<`) y al final `--<name>`. */
export function readInput(name: string): string {
    const parts: string[] = [];
    const file = flag('file');
    if (file) parts.push(fs.readFileSync(resolvePath(file), 'utf8'));
    // Desde un agente o un IDE stdin suele ser un socket vacío, y leerlo da EAGAIN.
    const piped = (() => { try { const st = fs.fstatSync(0); return st.isFIFO() || st.isFile(); } catch { return false; } })();
    if (!file && piped) {
        const s = fs.readFileSync(0, 'utf8');
        if (s.trim()) parts.push(s);
    }
    if (flag(name)) parts.push(flag(name)!);
    return parts.join('\n\n').trim();
}

// ⚠ Las esperas van como FUNCIÓN, no como texto: la página exige Trusted Types y niega evaluar un string.
export const generating = () => /Stop/.test(document.querySelector('ms-run-button button')?.textContent || '');
export const idle = () => !/Stop/.test(document.querySelector('ms-run-button button')?.textContent || '');

// Una generación TRABADA: «Stop» sigue pero la página no cambia. Pasó el 2026-11-17 con preguntas de 49 a 77 mil
// caracteres que otras veces, iguales, contestaban en segundos: es de AI Studio y no del texto. Sin esto se esperaban
// los 10 min enteros sin saber nada.
const STALL_MS = Number(process.env.AISTUDIO_STALL || 240) * 1000;

/** Run y la espera: «Stop» mientras genera, «Run» al terminar. Devuelve si llegó a generar. */
export async function runAndWait(page: any, timeoutMs: number): Promise<boolean> {
    await page.locator('ms-run-button button').click();
    const started = await page.waitForFunction(generating, null, { timeout: 60_000 }).then(() => true, () => false);
    const until = Date.now() + timeoutMs;
    let last = '';
    let changedAt = Date.now();
    while (await page.evaluate(generating)) {
        const now: string = await page.evaluate(() => {
            const turns = document.querySelectorAll('ms-chat-turn');
            return (turns[turns.length - 1] as HTMLElement | undefined)?.innerText || '';
        });
        if (now !== last) { last = now; changedAt = Date.now(); }
        if (Date.now() - changedAt > STALL_MS) {
            const shown = await captureFailure(page, `generando sin cambios hace ${STALL_MS / 1000} s`);
            await page.locator('ms-run-button button').click().catch(() => {}); // Stop
            throw new Error(`AI Studio se trabó: ${STALL_MS / 1000} s generando sin que cambie la respuesta (foto en ~/.cache/my-tools/aistudio-fallas). Al final: ${shown.slice(-200)}`);
        }
        if (Date.now() > until) throw new Error(`AI Studio siguió generando más de ${timeoutMs / 1000} s`);
        await new Promise((r) => setTimeout(r, 3000));
    }
    return started;
}

// Cuando AI Studio no contesta, lo que mostraba: foto y texto en ~/.cache/my-tools/aistudio-fallas/, para ver el
// porqué en vez de adivinarlo (2026-11-17: Pikachu, con sus temas de KYC, se quedó dos veces sin que «Run» llegara a
// «Stop», mientras otros agentes con más texto contestaban). Devuelve lo visible del final de la página.
export async function captureFailure(page: any, why: string): Promise<string> {
    const dir = path.join(os.homedir(), '.cache', 'my-tools', 'aistudio-fallas');
    fs.mkdirSync(dir, { recursive: true });
    const base = path.join(dir, new Date().toISOString().replace(/[:.]/g, '-'));
    const text: string = await page.evaluate(() => document.body.innerText).catch(() => '');
    fs.writeFileSync(base + '.txt', `${why}\n\n${text}`);
    await page.screenshot({ path: base + '.png' }).catch(() => {});
    return text.trim().split('\n').filter(Boolean).slice(-12).join(' · ').slice(-600);
}

/**
 * El aviso «Start creating with media in Google AI Studio» sale la primera vez que se sube o genera multimedia: dice que
 * lo subido puede usarse para mejorar productos de Google. Aceptarlo es una decisión de la persona: la receta NO lo
 * toca. Trae la pestaña al frente, avisa y espera (5 min) a que la persona lo acepte en su Chrome; después sigue.
 */
export async function waitMediaConsent(page: any) {
    const dialog = page.locator('mat-dialog-container', { hasText: 'Start creating with media' });
    // Ya aceptado, AI Studio igual lo arma un instante y lo cierra solo: sólo cuenta si sigue a la vista 2 s después.
    if (!(await dialog.isVisible().catch(() => false))) return;
    await page.waitForTimeout(2000);
    if (!(await dialog.isVisible().catch(() => false))) return;
    await page.bringToFront().catch(() => {});
    say('⚠ AI Studio pide aceptar su aviso de multimedia (lo que subas o generes puede usarse para mejorar productos de Google).');
    say('  Si estás de acuerdo, tocá «Acknowledge» en la pestaña de AI Studio de tu Chrome; espero 5 min.');
    try {
        await dialog.waitFor({ state: 'hidden', timeout: 5 * 60_000 });
    } catch {
        throw new Error('nadie aceptó el aviso de multimedia de AI Studio en 5 min');
    }
    say('aviso aceptado: sigo');
}

// ── LO DE SIEMPRE: Gemini 4 Hydrogen con «Thinking level: High» (Miguel, 2026-11-17) ──────────────────────────────
// Hasta ese día era 3.8 Flash; Hydrogen razona mejor y Miguel lo prefiere siempre. El nivel se pone en CADA pregunta:
// cada modelo trae el suyo (Hydrogen nace en High, Flash en Medium). `AISTUDIO_THINKING` (low|medium|high) o
// `--thinking` lo cambian.
export const DEFAULT_MODEL = 'gemini-4-hydrogen';
export type Thinking = 'Low' | 'Medium' | 'High';
export const thinkingLevel = (): Thinking => {
    const v = (process.env.AISTUDIO_THINKING || 'high').toLowerCase();
    return v === 'low' ? 'Low' : v === 'medium' ? 'Medium' : 'High';
};

// ── EL USO: cada pregunta queda en ~/.cache/my-tools/aistudio-uso.jsonl, para saber cuánto deja Google por día ──────
// (`bin/aistudio uso`). Una línea por pregunta: hora, modelo, nivel, caracteres, ms y cómo terminó (ok · corte ·
// error). Nunca el texto: sólo su tamaño.
export const USAGE_FILE = path.join(os.homedir(), '.cache', 'my-tools', 'aistudio-uso.jsonl');
export function recordUse(entry: { model: string; thinking?: string; chars?: number; ms?: number; result: 'ok' | 'corte' | 'cupo-diario' | 'error'; error?: string }) {
    try {
        fs.mkdirSync(path.dirname(USAGE_FILE), { recursive: true });
        fs.appendFileSync(USAGE_FILE, JSON.stringify({ at: new Date().toISOString(), ...entry, error: entry.error?.split('\n')[0].slice(0, 200) }) + '\n');
    } catch { /* el registro no frena una pregunta */ }
}

/** Pone el «Thinking level» del panel; si el modelo no lo tiene, sigue sin él. Devuelve el que quedó. */
export async function ensureThinking(page: any, level: Thinking, log: (s: string) => void = () => {}): Promise<string> {
    const combo = page.getByRole('combobox', { name: 'Thinking Level' });
    if (!(await combo.count())) return '';
    // El valor elegido, sin la lista: con la lista abierta el texto del combo trae todas las opciones.
    const value = async () => ((await combo.first().locator('.mat-mdc-select-value').innerText().catch(() => '')) || (await combo.first().innerText())).trim();
    const now = await value();
    if (now === level) return now;
    await combo.first().click();
    await page.getByRole('option', { name: level, exact: true }).click();
    await page.getByRole('listbox').waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
    const got = await value();
    if (got !== level) throw new Error(`el Thinking level quedó en «${got}», no en «${level}»`);
    log(`thinking: ${now} → ${got}`);
    return got;
}

// ── LA PAUSA: no insistirle a Google cuando corta ─────────────────────────────────────────────────────────────────
// El 2026-11-17 AI Studio contestó «Permiso denegado. Verifica los permisos de tu cuenta…» con Hydrogen (tras ~40
// consultas de prueba en una hora), con la imagen y, después, con Flash Lite: a las 9:48 contestó y a las 9:49, la
// pregunta siguiente, ya no. No es por modelo: es la CUENTA, por el ritmo. Seguir pidiendo es la forma de que dure
// más (Miguel: «no intentar durante un tiempo»), así que un error así pausa TODO (`*`) y anota el modelo; mientras
// dure, ninguna receta abre AI Studio (`--force` la saltea). Cuánto: AL AZAR ENTRE 1 Y 5 MIN (Miguel, 2026-11-17: la
// primera versión fijaba 30 min, un número sin medir, y era demasiado). Nadie sabe cuánto dura el corte de Google; la
// pausa sólo evita insistir en el acto.
export const PAUSE_FILE = path.join(os.homedir(), '.cache', 'my-tools', 'aistudio-pausa.json');
/** La pausa: entre 1 y 5 min, al azar (que no vuelva todo al mismo segundo). */
const pauseMs = () => (60 + Math.floor(Math.random() * 241)) * 1000;
const LIMIT_ERROR = /permiso denegado|permission|denied|\b403\b|\b429\b|quota|cuota|rate.?limit|l[ií]mite|exceeded|too many|resource.?exhausted/i;

type Pause = { until: number; reason: string; at: string };

/** Si el aviso es el del cupo diario («daily limit … resets in 11 horas y 30 minutos»), cuándo vuelve (ms); si no, 0. */
export function dailyReset(message: string, now = Date.now()): number {
    if (!/daily limit|l[ií]mite diario|generaciones gratuitas/i.test(message)) return 0;
    const m = message.match(/resets? in ([^)]*)/i) || message.match(/se restablece en ([^)]*)/i);
    if (!m) return now + 60 * 60_000; // sin hora: una hora, y se vuelve a ver
    const n = (re: RegExp) => Number((m[1].match(re) || [])[1] || 0);
    const ms = (n(/(\d+)\s*(?:d[ií]as?|days?)/i) * 24 * 60 + n(/(\d+)\s*(?:horas?|hours?|h\b)/i) * 60 + n(/(\d+)\s*(?:minutos?|minutes?|mins?|m\b)/i)) * 60_000;
    return now + (ms || 60 * 60_000);
}
function readPauses(): Record<string, Pause> {
    try { return JSON.parse(fs.readFileSync(PAUSE_FILE, 'utf8')); } catch { return {}; }
}

/** Las pausas vigentes, por modelo. */
export function currentPauses(): Record<string, Pause> {
    return Object.fromEntries(Object.entries(readPauses()).filter(([, p]) => p && p.until > Date.now()));
}

/** Si el error es de Google cortando (permiso, cuota, límite), pausa ese modelo. Devuelve el mensaje, con la pausa dicha. */
export function noteFailure(message: string, model: string): string {
    const daily = dailyReset(message);
    recordUse({ model, result: daily ? 'cupo-diario' : LIMIT_ERROR.test(message) ? 'corte' : 'error', error: message });
    if (daily) {
        // El cupo diario es POR MODELO y AI Studio dice cuándo vuelve: se pausa ese modelo hasta entonces (+2 min), no
        // la cuenta entera ni 1 a 5 min al azar. Los demás modelos siguen andando.
        const until = daily + 2 * 60_000;
        const pauses = currentPauses();
        pauses[model] = { until, reason: `cupo diario de ${model} agotado: ${message.slice(0, 260)}`, at: new Date().toISOString() };
        fs.mkdirSync(path.dirname(PAUSE_FILE), { recursive: true });
        fs.writeFileSync(PAUSE_FILE, JSON.stringify(pauses, null, 2));
        const when = new Date(until).toLocaleString('es-CO', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
        return `${message}\n  ⏸ Se acabó el cupo DIARIO de ${model} (lo dice AI Studio): queda en pausa hasta ${when}; los otros modelos siguen.`;
    }
    if (!LIMIT_ERROR.test(message)) return message;
    const until = Date.now() + pauseMs();
    const pauses = currentPauses();
    const pause = { until, reason: message.slice(0, 300), at: new Date().toISOString() };
    pauses['*'] = { ...pause, reason: `${model}: ${pause.reason}` };
    pauses[model] = pause;
    fs.mkdirSync(path.dirname(PAUSE_FILE), { recursive: true });
    fs.writeFileSync(PAUSE_FILE, JSON.stringify(pauses, null, 2));
    const hour = new Date(until).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
    const minutes = Math.round((until - Date.now()) / 60_000) || 1;
    return `${message}\n  ⏸ Google está cortando: bin/aistudio queda en pausa ${minutes} min, con todos los modelos (hasta las ${hour}). `
        + 'Antes de volver, probá a mano en aistudio.google.com. --force la saltea';
}

/** Abre una pestaña del Chrome de la persona con Jarvis, salvo que `model` esté en pausa (sale con 3). */
export async function openChrome(model?: string) {
    const all = currentPauses();
    const pause = all['*'] || (model ? all[model] : undefined);
    if (pause && !has('force')) {
        const left = Math.ceil((pause.until - Date.now()) / 1000);
        const wait = left >= 60 ? `${Math.floor(left / 60)} min ${left % 60} s` : `${left} s`;
        console.error(`  ⏸ bin/aistudio está en pausa ${wait} más: ${pause.reason.split('\n')[0]}`);
        console.error(`    (para no insistirle a Google con la cuenta cortada; --force la saltea · ${PAUSE_FILE})`);
        process.exit(3);
    }
    return openJarvisChrome();
}

/** Abre AI Studio en una pestaña nueva del Chrome de la persona; con `prepare`, un script antes de que cargue la página. */
export async function openAIStudio(url: string, model: string, prepare?: () => void) {
    const { page, close } = await openChrome(model);
    if (prepare) await page.addInitScript(prepare);
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    return { page, close };
}

/** El texto visible de la última respuesta (sin los «Thoughts»): las piezas de texto del último turno. */
// ⚠ AI Studio sólo dibuja los turnos que están a la vista: con una pregunta enorme (77 mil caracteres, Pikachu), el
// turno de la respuesta queda fuera de la pantalla y llega VACÍO —sólo sus botones— aunque ya contestó. Se lo trae a la
// vista antes de leerlo (2026-11-17: así se «colgaban» las preguntas largas; AI Studio había contestado en 10 s).
export const lastAnswerText = () => {
    const turns = [...document.querySelectorAll('ms-chat-turn')];
    const last = turns[turns.length - 1];
    if (!last) return '';
    last.scrollIntoView({ block: 'end' });
    return [...last.querySelectorAll('ms-text-chunk')]
        .filter((c) => !c.closest('ms-thought-chunk'))
        .map((c) => (c as HTMLElement).innerText.trim())
        .filter(Boolean)
        .join('\n\n');
};

/**
 * Espera a que la última respuesta quede quieta 1,5 s sin «Stop» y la devuelve como texto. ⚠ «Run» no alcanza: la
 * respuesta sigue llegando un instante después (entre los «Thoughts» y el texto, y en la transcripción por segmentos).
 */
export async function waitStableAnswer(page: any, timeoutMs: number): Promise<string> {
    let seen = '';
    let stableSince = Date.now();
    const until = Date.now() + timeoutMs;
    while (Date.now() < until) {
        // Un error de AI Studio («Failed to generate content: …») sale en un aviso abajo y nunca llega texto: se corta
        // ya, con su mensaje, en vez de esperar al tope.
        // También en rojo dentro del turno (`.model-error`): «Permiso denegado. Verifica los permisos de tu cuenta…» es
        // como Google corta una cuenta que hizo demasiadas consultas seguidas (2026-11-17).
        // Puede haber varios a la vez (2026-11-17, Hydrogen agotado: el turno decía «You've reached your rate limit», el
        // aviso de abajo «Quota exceeded: … daily limit … (resets in 11 horas y 30 minutos)» y una tarjeta «Upgrade»):
        // se juntan todos y el del cupo diario va primero, porque dice cuándo vuelve.
        const failed: string | null = await page.evaluate(() => {
            const clean = (el: Element | null) => ((el as HTMLElement | null)?.innerText || '').replace(/\s+/g, ' ').replace(/\b(error|close)\b/g, '').trim();
            const turns = [...document.querySelectorAll('ms-chat-turn')];
            const inTurn = clean(turns[turns.length - 1]?.querySelector('.model-error') || null);
            const bars = [...document.querySelectorAll('mat-snack-bar-container')].map(clean).filter((t) => /failed|error|quota|limit/i.test(t));
            const daily = [...bars, inTurn].find((t) => /daily limit|resets in/i.test(t));
            const all = [daily, ...bars, inTurn].filter((t, i, a) => t && a.indexOf(t) === i);
            return all.length ? all.join(' · ') : null;
        });
        if (failed) throw new Error(`AI Studio: ${failed}`);
        const now: string = await page.evaluate(lastAnswerText);
        const running: boolean = await page.evaluate(generating);
        if (now !== seen || running) { seen = now; stableSince = Date.now(); }
        else if (now && Date.now() - stableSince >= 1500) break;
        // (2026-12-05: Neon terminó un turno con sólo el bloque «Thought» y ningún texto —«Response ready.»— y esto esperaba
        // hasta el --timeout entero, 30 min. Sin «Stop» y sin texto durante 60 s, el turno terminó vacío: `askOn` lo dice)
        else if (!now && Date.now() - stableSince >= 60_000) break;
        await page.waitForTimeout(300);
    }
    return seen;
}

/** «Copy as markdown» del último turno, interceptado en la página (el portapapeles no se toca). Vacío si no llegó. */
export async function copyLastAsMarkdown(page: any): Promise<string> {
    for (let attempt = 1; attempt <= 2; attempt++) {
        try {
            await page.evaluate(() => {
                const w = window as any;
                w.__jarvisCopied = null;
                if (w.__jarvisHooked) return;
                w.__jarvisHooked = true;
                const exec = document.execCommand.bind(document);
                (document as any).execCommand = (cmd: string, ...rest: any[]) => {
                    if (cmd === 'copy') { const el = document.activeElement as any; w.__jarvisCopied = el?.value ?? String(getSelection()); return true; }
                    return exec(cmd, ...rest);
                };
                if (navigator.clipboard) (navigator.clipboard as any).writeText = async (t: string) => { w.__jarvisCopied = t; };
            });
            const last = page.locator('ms-chat-turn').last();
            await last.scrollIntoViewIfNeeded().catch(() => {});
            await last.hover();
            await last.locator('button[aria-label="Open options"]').click({ timeout: 5_000 });
            await page.getByRole('menuitem', { name: /Copy as markdown/ }).click({ timeout: 5_000 });
            await page.waitForFunction(() => (window as any).__jarvisCopied !== null, null, { timeout: 5_000 });
            const text: string = (await page.evaluate(() => (window as any).__jarvisCopied)) || '';
            if (text.trim()) return text;
        } catch {
            await page.keyboard.press('Escape').catch(() => {});
        }
    }
    return '';
}

/**
 * UNA PREGUNTA en una pestaña ya abierta: chat temporal nuevo con el modelo en la URL, el texto (en pedazos si es
 * grande), Run, la espera hasta que la respuesta quede quieta y «Copy as markdown». Es el núcleo de `ask.ts`; lo usa
 * también `pool.ts`, que reparte varias preguntas en varias pestañas de UNA conexión (el puente de Jarvis acepta una
 * sola conexión de Playwright a la vez: una segunda se rechaza con «ya hay otra conexión de Playwright»).
 */
// DÓNDE SE ABRE EL TRABAJO: `AISTUDIO_WINDOW` = `minimized` (lo de siempre: la ventana aparte de Jarvis, minimizada),
// `aside` (esa ventana, normal pero sin robar el foco: para ponerla en otro escritorio de macOS) o `tab` (una pestaña
// más en la ventana de la persona, como antes del 2026-11-17). La ventana aparte se pide con el `Target.createTarget`
// de CDP (`newWindow`, `background`), que el puente de Jarvis le pasa a la extensión (0.2.3 o más nueva; una vieja la
// abre como pestaña).
export type WindowMode = 'minimized' | 'aside' | 'tab';
export const windowMode = (): WindowMode => {
    const m = (process.env.AISTUDIO_WINDOW || 'minimized') as WindowMode;
    return ['minimized', 'aside', 'tab'].includes(m) ? m : 'minimized';
};
export async function openWorkPage(browser: any, mode: WindowMode = windowMode()): Promise<any> {
    const ctx = browser.contexts()[0];
    if (mode === 'tab') return ctx.newPage();
    const cdp = await browser.newBrowserCDPSession();
    try {
        const page = ctx.waitForEvent('page', { timeout: 20_000 });
        await cdp.send('Target.createTarget', { url: 'about:blank', newWindow: true, background: mode === 'minimized' });
        return await page;
    } finally {
        await cdp.detach().catch(() => {});
    }
}

export async function askOn(page: any, model: string, text: string, timeoutMs: number, log: (s: string) => void = () => {}, thinking: Thinking = thinkingLevel()) {
    const t0 = Date.now();
    // El modelo va por la URL (`?model=`), y SIEMPRE: AI Studio recuerda el último elegido, y si fue uno que no es de
    // chat (la transcripción, después de `transcribe`) la página que abre no tiene el campo para preguntar.
    await page.goto(`https://aistudio.google.com/prompts/new_chat?model=${encodeURIComponent(model)}`, { waitUntil: 'domcontentloaded' });
    const box = page.getByRole('textbox', { name: 'Enter a prompt' });
    try {
        await box.waitFor({ timeout: 30_000 });
    } catch {
        throw new Error(`no apareció el campo para preguntar (¿sesión de Google cerrada, o «${model}» no es un modelo de chat?): ${page.url()}`);
    }
    // El id del elegido: el texto de la tarjeta que empieza con gemini- o gemma- (el nombre va en otro elemento; su
    // texto entero viene pegado, «Hydrogengemini-4-hydrogenAn…»).
    const card = page.locator('ms-model-selector button').first();
    const modelId: string = await card.evaluate((el: Element) => {
        const leaf = [...el.querySelectorAll('*')].find((e) => !e.children.length && /^(gemini|gemma)-[\w.-]+$/.test((e.textContent || '').trim()));
        return (leaf?.textContent || el.textContent || '').trim().slice(0, 60);
    });
    if (modelId !== model) throw new Error(`quedó elegido «${modelId}», no «${model}» (¿existe ese id? son los del selector de AI Studio)`);
    // El chat temporal («Temporary chat»: no queda en el History) es lo que AI Studio abre por defecto; si alguien lo
    // cambió, se avisa en vez de llenar el History con consultas sueltas.
    if (!(await page.getByText('Temporary chat').first().isVisible().catch(() => false))) {
        log('⚠ el chat NO está en modo temporal: esta consulta va a quedar en tu History de AI Studio');
    }
    log(`modelo: ${modelId} · ${text.length.toLocaleString('es-CO')} caracteres`);

    // ⚠ Un texto grande NO va de una: con 1,2 MB en un solo `fill`, el puente de Chrome cortó la conexión (con 280 mil
    // caracteres anduvo). Viaja en pedazos a una variable de la página y al final se pone en el campo, con el evento
    // `input` que escucha Angular.
    const level = await ensureThinking(page, thinking, log);
    // (2026-12-05: hasta 200 mil iba con `fill`, y con 189 mil pasó su tope de 30 s —«locator.fill: Timeout»—, mientras
    // 270 mil por pedazos entraron sin problema. `fill` queda sólo para lo chico)
    const CHUNK = 200_000;
    if (text.length <= 20_000) await box.fill(text);
    else {
        await page.evaluate(() => { (window as any).__jarvisText = ''; });
        for (let i = 0; i < text.length; i += CHUNK) {
            await page.evaluate((piece: string) => { (window as any).__jarvisText += piece; }, text.slice(i, i + CHUNK));
        }
        await box.evaluate((el: HTMLTextAreaElement) => {
            el.focus();
            el.value = (window as any).__jarvisText;
            el.dispatchEvent(new Event('input', { bubbles: true }));
            delete (window as any).__jarvisText;
        });
        const got = await box.evaluate((el: HTMLTextAreaElement) => el.value.length);
        if (got !== text.length) throw new Error(`el campo quedó con ${got} caracteres de ${text.length}`);
    }
    const turnsBefore = await page.locator('ms-chat-turn').count();
    log('esperando la respuesta…');
    if (!(await runAndWait(page, timeoutMs))) {
        const shown = await captureFailure(page, 'Run no pasó a Stop en 60 s');
        throw new Error(`AI Studio no empezó a generar (foto en ~/.cache/my-tools/aistudio-fallas). Al final de la página: ${shown}`);
    }
    // Que vuelva «Run» no alcanza: espera a que el texto quede quieto, y corta ya si AI Studio muestra un error.
    const seen = await waitStableAnswer(page, timeoutMs);
    const turns = await page.locator('ms-chat-turn').count();
    if (turns < turnsBefore + 2 || !seen) throw new Error('AI Studio no contestó');

    // «Copy as markdown»; si no entrega, la respuesta sale del texto de la página (sin el Markdown de origen).
    let answer = await copyLastAsMarkdown(page);
    let format: 'markdown' | 'text' = 'markdown';
    if (!answer.trim()) {
        answer = seen;
        format = 'text';
        log('«Copy as markdown» no entregó la respuesta: sale como texto de la página (sin el Markdown de origen)');
    }
    if (!answer.trim()) throw new Error('la respuesta llegó vacía');
    const ms = Date.now() - t0;
    recordUse({ model: modelId, thinking: level, chars: text.length, ms, result: 'ok' });
    return { answer, format, modelId, thinking: level, ms };
}
