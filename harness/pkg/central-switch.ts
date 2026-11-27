/**
 * EL CONMUTADOR DE CENTRALES desde el harness (la pestaña «Cascada» de Probeta): pedirle al backend que, para UNA cédula
 * y UNA central, la próxima consulta falle (`fail`) o vaya al proveedor real (`real`), o quitar el pedido para que vuelva
 * a contestar el mock. Lo decide `App\Services\RiskCentrals\RiskCentralOverrides` de legacy-backend (tabla
 * `risk_central_overrides`); acá sólo se le pide.
 *
 * Sólo LOCAL, por el comando `risk-centrals:override` dentro del contenedor (no pide token). En qa el conmutador existe
 * pero está apagado hasta que el servicio tenga `RISK_CENTRAL_OVERRIDES_SCOPE`, y su API pide un token del pool de
 * STAFF que el harness no tiene: se dice por qué, sin intentarlo.
 *
 * `real` sólo vale para las cédulas de `RISK_CENTRAL_OVERRIDES_REAL_DOCUMENTS` (personas de prueba de cada proveedor): la
 * consulta es de verdad y se paga. El backend lo niega para otra cédula; acá se avisa antes.
 */
import { execFile } from 'node:child_process';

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
    /** Si esa cédula puede ir al proveedor real. */
    realAllowed: boolean;
    /** Las cédulas que pueden ir al real (personas de prueba de los proveedores; vacía, ninguna). */
    realDocuments: string[];
};

const digits = (s: unknown) => String(s ?? '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();

function artisan(args: string[], timeout = 60_000): Promise<{ ok: boolean; out: string }> {
    return new Promise((res) => execFile('docker', ['exec', CONTAINER, 'php', 'artisan', ...args], { timeout, maxBuffer: 8 << 20 },
        (err, stdout, stderr) => res({ ok: !err, out: (String(stdout) + String(stderr)).split('\n').filter((l) => l.trim() && !/^Restricted Mode/.test(l)).join('\n').trim() })));
}

const notLocal = (target: string): SwitchState => ({
    available: false, overrides: {}, realAllowed: false, realDocuments: [],
    why: `en ${target} el conmutador está apagado hasta que el servicio tenga RISK_CENTRAL_OVERRIDES_SCOPE, y su API pide un token de staff que el harness no tiene: falla y real, sólo en local`,
});

/** Si se puede usar y qué pidió ya esa cédula. Una sola llamada a tinker (~2 s). */
export async function switchState(target: string, doc: string): Promise<SwitchState> {
    if (target !== 'local') return notLocal(target);
    const d = digits(doc);
    const php = `$s = app(App\\Services\\RiskCentrals\\RiskCentralOverrides::class);`
        + ` echo json_encode(['enabled' => $s->enabled(), 'scope' => $s->scope(), 'real' => $s->allowsReal('${d}'), 'docs' => $s->realDocuments(),`
        + ` 'rows' => '${d}' === '' ? [] : $s->active('${d}')->map(fn ($o) => ['central' => $o->central, 'mode' => $o->mode, 'expires' => (string) $o->expires_at])->values()]);`;
    const r = await artisan(['tinker', '--execute', php]);
    const line = r.out.split('\n').reverse().find((l) => l.startsWith('{'));
    if (!line) {
        const missing = /RiskCentralOverrides|not found|Class .* does not exist/i.test(r.out);
        return { available: false, overrides: {}, realAllowed: false, realDocuments: [],
            why: missing ? 'el backend local no tiene el conmutador: la rama que corre no lo trae (está en qa desde el 2026-11-27)' : `el backend local no contestó: ${r.out.split('\n').pop() || 'docker no responde'}` };
    }
    const j = JSON.parse(line);
    if (!j.enabled) return { available: false, overrides: {}, realAllowed: false, realDocuments: [], why: 'el backend local tiene el conmutador apagado: falta RISK_CENTRAL_OVERRIDES_SCOPE=local en su .env' };
    const overrides: SwitchState['overrides'] = {};
    for (const o of j.rows ?? []) overrides[o.central as SwitchCentral] = { mode: o.mode, expiresAt: o.expires };
    return { available: true, why: '', scope: j.scope, overrides, realAllowed: !!j.real, realDocuments: j.docs ?? [] };
}

/** Pide `fail` o `real` para esa cédula y central, o quita el pedido (`mock`). */
export async function setSwitch(target: string, doc: string, central: SwitchCentral, mode: SwitchMode): Promise<{ ok: boolean; detail: string }> {
    if (target !== 'local') return { ok: false, detail: notLocal(target).why };
    const d = digits(doc);
    if (d.length < 6) return { ok: false, detail: 'falta la cédula' };
    if (!SWITCH_CENTRALS.includes(central)) return { ok: false, detail: `central desconocida: ${central}` };
    const r = mode === 'mock'
        ? await artisan(['risk-centrals:override', d, central, '--clear'])
        : await artisan(['risk-centrals:override', d, central, mode]);
    return { ok: r.ok, detail: r.out.split('\n').filter((l) => !/^\s*$/.test(l)).pop() || (r.ok ? 'hecho' : 'el comando falló') };
}
