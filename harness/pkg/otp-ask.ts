// pkg/otp-ask.ts — el OTP REAL, tecleado por una persona, en vez del bypass de qa.
//
// POR QUÉ EXISTE. Con el celular en `qa_otp_bypass_phones` el backend NO manda el código (lo acepta por los
// últimos dígitos del teléfono), así que una corrida con bypass no puede comprobar QUÉ MENSAJES le llegan al
// cliente ni por qué línea salen. Con `E2E_OTP_ASK=1` (`OTP_ASK=1` en make) el caminador no toca el bypass y,
// en cada pantalla de OTP, se detiene a esperar el código que le llegó a la persona.
//
// CÓMO SE LE DA EL CÓDIGO. La corrida suele ir en segundo plano (sin terminal donde teclear), así que espera un
// ARCHIVO: escribe `<dir>/<tel>.wanted` con qué código pide y lee `<dir>/<tel>.code` en cuanto aparece:
//
//     echo 1234 > harness/.runs/otp-ask/3001234567.code
//
// El archivo se borra al leerlo, para que el código de la firma no se confunda con el del ingreso.

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const OTP_ASK = process.env.E2E_OTP_ASK === '1';
export const OTP_ASK_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '.runs', 'otp-ask');

/** Cuánto se espera a la persona por cada código (default 15 min). */
const WAIT_MS = Number(process.env.E2E_OTP_ASK_WAIT_MS || 15 * 60_000);

/** El último código por pantalla: `advance` puede reintentar la misma pantalla y no hay que volver a pedirlo. */
const lastByScreen = new Map<string, string>();

/** Olvida el código de esa pantalla (el backend lo rechazó): el próximo `askOtp` vuelve a pedirlo. */
export function forgetOtp(screen: string): void {
    lastByScreen.delete(screen);
}

/**
 * Espera el código que la persona recibió. `kind` dice cuál es (el de ingreso tiene 4 dígitos, el de la firma 6).
 * `screen` es la URL de la pantalla: un reintento en la misma URL reusa el código ya leído.
 */
export async function askOtp(tel: string, kind: 'ingreso' | 'firma', screen: string): Promise<string> {
    const cached = lastByScreen.get(screen);
    if (cached) return cached;

    mkdirSync(OTP_ASK_DIR, { recursive: true });
    const wanted = join(OTP_ASK_DIR, `${tel}.wanted`);
    const codeFile = join(OTP_ASK_DIR, `${tel}.code`);
    const digits = kind === 'firma' ? 6 : 4;
    writeFileSync(wanted, `${kind} · ${digits} dígitos · ${new Date().toISOString()}\n`);
    console.log(`  ⏳ OTP de ${kind} (${digits} dígitos) para ${tel}: esperando el código en ${codeFile}`);

    const until = Date.now() + WAIT_MS;
    while (Date.now() < until) {
        if (existsSync(codeFile)) {
            const code = readFileSync(codeFile, 'utf8').replace(/\D/g, '');
            rmSync(codeFile, { force: true });
            if (code.length === digits) {
                rmSync(wanted, { force: true });
                lastByScreen.set(screen, code);
                console.log(`  ✓ OTP de ${kind} recibido`);
                return code;
            }
            console.log(`  ⚠ el código tiene ${code.length} dígitos y el de ${kind} lleva ${digits}: sigo esperando`);
        }
        await new Promise((r) => setTimeout(r, 1_000));
    }
    rmSync(wanted, { force: true });
    throw new Error(`nadie dio el OTP de ${kind} en ${Math.round(WAIT_MS / 60_000)} min`);
}
