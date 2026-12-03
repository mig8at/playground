/**
 * EL CONMUTADOR DE CENTRALES desde el harness (la pestaña «Cascada» de Probeta): pedirle al backend que, para UNA cédula
 * y UNA central, la próxima consulta falle (`fail`) o vaya al proveedor real (`real`), o quitar el pedido para que vuelva
 * a contestar el mock. Lo decide `App\Services\RiskCentrals\RiskCentralOverrides` de legacy-backend (tabla
 * `risk_central_overrides`); acá sólo se le pide.
 *
 * Por el comando `risk-centrals:override` dentro del contenedor local (no pide token):
 *  - en LOCAL, contra la base local;
 *  - en QA, el mismo comando apuntado a la base compartida (`E2E_DB_*` de `harness/.env.qa`, como las migraciones) y con
 *    `RISK_CENTRAL_OVERRIDES_SCOPE=qa`: el pedido queda en la tabla con `scope=qa` y lo aplica el backend de qa, que tiene
 *    la variable desde el 2026-11-27. dev y staging comparten la base pero no lo ven (otro `scope`, y no la tienen).
 *    La API del backoffice pediría un token de staff que el harness no tiene.
 * Producción, nunca.
 *
 * `real` vale para cualquier cédula: las pruebas se hacen con datos propios, la consulta es de verdad (y se paga), y con
 * datos inventados el proveedor contesta su error, que la cascada muestra.
 */
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const CONTAINER = 'legacy-backend-laravel.test-1';
export const SWITCH_CENTRALS = ['agildata', 'mareigua', 'tusdatos', 'experian'] as const;
export type SwitchCentral = typeof SWITCH_CENTRALS[number];
/** `mock` quita el pedido: la central vuelve a contestar como siempre (el lambda, con lo dictado). */
export type SwitchMode = 'mock' | 'fail' | 'real';

export type SwitchState = {
    available: boolean;
    why: string;
    scope?: string;
    /** El pedido vigente de esa cédula por central (sin pedido, no aparece). */
    overrides: Partial<Record<SwitchCentral, { mode: string; expiresAt: string }>>;
};

const digits = (s: unknown) => String(s ?? '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();

/** Los ambientes remotos donde se puede pedir: su servicio tiene la variable con este mismo nombre. */
const REMOTE = new Set(['qa']);

/** Las variables que apuntan el contenedor a la base del target (`E2E_DB_*` del harness) y le dan su `scope`. */
function remoteEnv(target: string): Record<string, string> {
    const file = fileURLToPath(new URL(`../.env.${target}`, import.meta.url));
    const kv: Record<string, string> = {};
    for (const line of readFileSync(file, 'utf8').split('\n')) {
        const m = /^(E2E_DB_[A-Z_]+)=(.*)$/.exec(line.trim());
        if (m) kv[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
    if (!kv.E2E_DB_HOST || !kv.E2E_DB_PASS) throw new Error(`harness/.env.${target} no trae la base (E2E_DB_*)`);
    return { DB_HOST: kv.E2E_DB_HOST, DB_PORT: kv.E2E_DB_PORT || '3306', DB_DATABASE: kv.E2E_DB_NAME || 'creditop',
        DB_USERNAME: kv.E2E_DB_USER, DB_PASSWORD: kv.E2E_DB_PASS, RISK_CENTRAL_OVERRIDES_SCOPE: target,
        // El vencimiento se escribe en la hora de la app: la de qa es Bogotá (`TZ` de su secreto) y la del contenedor local,
        // UTC. Sin esto, un pedido hecho desde acá vencía en qa 5 h después de lo pedido.
        TZ: 'America/Bogota' };
}

function artisan(target: string, args: string[], timeout = 60_000): Promise<{ ok: boolean; out: string }> {
    // Las variables pasan una por una (`-e NOMBRE`) y su valor por el entorno del proceso: nunca en la línea de comandos.
    const extra = target === 'local' ? {} : remoteEnv(target);
    const flags = Object.keys(extra).flatMap((k) => ['-e', k]);
    return new Promise((res) => execFile('docker', ['exec', ...flags, CONTAINER, 'php', 'artisan', ...args], { timeout, maxBuffer: 8 << 20, env: { ...process.env, ...extra } },
        (err, stdout, stderr) => res({ ok: !err, out: (String(stdout) + String(stderr)).split('\n').filter((l) => l.trim() && !/^Restricted Mode/.test(l)).join('\n').trim() })));
}

const unsupported = (target: string): SwitchState => ({
    available: false, overrides: {},
    why: target === 'prod' ? 'en producción el conmutador no existe' : `en ${target} el servicio no tiene el conmutador encendido: falla y real, en local y qa`,
});
const supported = (target: string) => target === 'local' || REMOTE.has(target);

/** Si se puede usar y qué pidió ya esa cédula. Una sola llamada a tinker (~2 s). */
export async function switchState(target: string, doc: string): Promise<SwitchState> {
    if (!supported(target)) return unsupported(target);
    const d = digits(doc);
    const php = `$s = app(App\\Services\\RiskCentrals\\RiskCentralOverrides::class);`
        + ` echo json_encode(['enabled' => $s->enabled(), 'scope' => $s->scope(),`
        + ` 'rows' => '${d}' === '' ? [] : $s->active('${d}')->map(fn ($o) => ['central' => $o->central, 'mode' => $o->mode, 'expires' => (string) $o->expires_at])->values()]);`;
    const r = await artisan(target, ['tinker', '--execute', php]).catch((e) => ({ ok: false, out: (e as Error).message }));
    const line = r.out.split('\n').reverse().find((l) => l.startsWith('{'));
    if (!line) {
        const missing = /RiskCentralOverrides|not found|Class .* does not exist/i.test(r.out);
        return { available: false, overrides: {},
            why: missing ? 'el backend local no tiene el conmutador: la rama que corre no lo trae (está en qa desde el 2026-11-27)' : `no contestó: ${r.out.split('\n').pop() || 'docker no responde'}` };
    }
    const j = JSON.parse(line);
    if (!j.enabled) return { available: false, overrides: {}, why: 'el backend local tiene el conmutador apagado: falta RISK_CENTRAL_OVERRIDES_SCOPE=local en su .env' };
    const overrides: SwitchState['overrides'] = {};
    for (const o of j.rows ?? []) overrides[o.central as SwitchCentral] = { mode: o.mode, expiresAt: o.expires };
    return { available: true, why: '', scope: j.scope, overrides };
}

/** Pide `fail` o `real` para esa cédula y central, o quita el pedido (`mock`). */
export async function setSwitch(target: string, doc: string, central: SwitchCentral, mode: SwitchMode): Promise<{ ok: boolean; detail: string }> {
    if (!supported(target)) return { ok: false, detail: unsupported(target).why };
    const d = digits(doc);
    if (d.length < 6) return { ok: false, detail: 'falta la cédula' };
    if (!SWITCH_CENTRALS.includes(central)) return { ok: false, detail: `central desconocida: ${central}` };
    const r = await artisan(target, mode === 'mock' ? ['risk-centrals:override', d, central, '--clear'] : ['risk-centrals:override', d, central, mode])
        .catch((e) => ({ ok: false, out: (e as Error).message }));
    return { ok: r.ok, detail: r.out.split('\n').filter((l) => !/^\s*$/.test(l)).pop() || (r.ok ? 'hecho' : 'el comando falló') };
}
