<?php
/*
 * CAMBIO DE IMEI POR GARANTÍA, A MANO — para producción mientras el cambio del backoffice no esté desplegado.
 *
 * Usa sólo lo que ya está en main (sin la tabla device_swaps): el gateway de la plataforma de bloqueo por las mismas
 * rutas que el registro del equipo, DeviceProviderState para leer el estado, y user_request_products / device_locks.
 * El orden es el seguro: enrolar el nuevo → (si el actual está bloqueado: bloquear el nuevo, desbloquear el actual)
 * → guardar en la base → liberar el actual al final, porque liberar no tiene vuelta atrás.
 *
 * Se corre desde la raíz de legacy-backend, dentro del contenedor de la app:
 *
 *   php imei-swap.php casos.csv                  # SÓLO MIRA: valida cada caso y consulta la plataforma; no cambia nada
 *   php imei-swap.php casos.csv --apply          # hace los cambios, de a un caso
 *   php imei-swap.php casos.csv --apply --leave-old   # además pasa los que tienen una orden en cola en el equipo actual
 *   php imei-swap.php --retry-release <solicitud> <imei_anterior> --apply   # vuelve a intentar liberar el anterior
 *
 * casos.csv: una línea por caso, `solicitud,imei_registrado,imei_nuevo` (las líneas con # se ignoran).
 * Cada paso va a la pantalla y a storage/logs/imei-swap-AAAAMMDD.jsonl. Sale 0 si todos quedaron bien, 1 si no.
 */

use App\Models\DeviceLock;
use App\Models\Product;
use App\Models\UserRequest;
use App\Models\UserRequestProduct;
use App\Services\DeviceLockingApiClient;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Modules\DeviceLockingV1\App\Domain\DeviceProviderState;

require getcwd().'/vendor/autoload.php';
$app = require getcwd().'/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

$args = array_slice($argv, 1);
$apply = in_array('--apply', $args, true);
// --leave-old: si el equipo actual tiene una orden en cola (el teléfono dañado no se conecta y nunca la aplica), el
// crédito pasa igual al nuevo y el anterior se queda enrolado, sin desbloquearlo ni liberarlo: la plataforma lo rechaza.
$leaveOld = in_array('--leave-old', $args, true);
$args = array_values(array_filter($args, fn ($a) => ! in_array($a, ['--apply', '--leave-old'], true)));
$logFile = storage_path('logs/imei-swap-'.date('Ymd').'.jsonl');
$gateway = new DeviceLockingApiClient();

function out(string $line): void { fwrite(STDOUT, $line.PHP_EOL); }

function logStep(string $file, array $row): void
{
    file_put_contents($file, json_encode(['at' => date('c')] + $row, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES).PHP_EOL, FILE_APPEND);
}

function luhn(string $imei): bool
{
    if (! preg_match('/^\d{15}$/', $imei)) return false;
    $sum = 0;
    foreach (array_reverse(str_split($imei)) as $i => $d) {
        $d = (int) $d;
        if ($i % 2) { $d *= 2; if ($d > 9) $d -= 9; }
        $sum += $d;
    }
    return $sum % 10 === 0;
}

/** El estado de un equipo según la plataforma, leído como en el backoffice (stateInfo y la cola, no lockStatus). */
function status(DeviceLockingApiClient $gw, string $imei, string $tenant): array
{
    try {
        $r = $gw->getDevicesStatus([$imei], $tenant);
    } catch (Throwable $e) {
        return ['reachable' => false, 'found' => false, 'detail' => $e->getMessage()];
    }
    $body = (array) $r->json();
    $dev = $body['devices'][0] ?? null;
    // Un IMEI que la plataforma no tiene vuelve igual, pero sin fecha de alta ni estado: no existe.
    if (is_array($dev) && empty($dev['createdAt']) && empty($dev['stateInfo'])) $dev = null;
    $st = DeviceProviderState::fromStatusResponse(['statusCode' => $r->status(), 'payload' => $body]);
    $released = is_array($dev) && (($dev['stateInfo'] ?? null) === 'Released' || ($dev['enrollmentStatus'] ?? null) === 'RELEASED');
    $locked = $st->readable ? (bool) $st->locked : false;
    // La orden en cola se lee SIEMPRE: DeviceProviderState sólo la da si stateInfo es Active o Locked, y un equipo
    // «Ready For Use» con un bloqueo pedido quedaba como desbloqueado (visto en la simulación del 2026-12-09).
    $pending = null;
    foreach (array_reverse((array) ($dev['transitionQueue'] ?? [])) as $t) {
        if (in_array($t, [DeviceProviderState::LOCKED, DeviceProviderState::ACTIVE], true)) { $pending = $t; break; }
    }

    return [
        'reachable' => $r->status() < 500,
        'http' => $r->status(),
        'found' => is_array($dev),
        'enrolled' => is_array($dev) && ($dev['enrollmentStatus'] ?? null) === 'COMPLETED' && ! $released,
        'released' => $released,
        'state' => is_array($dev) ? ($dev['stateInfo'] ?? null) : null,
        'locked' => $locked,
        'lockedAfter' => $pending !== null ? $pending === DeviceProviderState::LOCKED : $locked,
        'pending' => $pending,
        // enrolado y sin activar: «Ready For Use» todavía en la cola; la plataforma no deja liberarlo
        'activating' => is_array($dev) && (($dev['transitionState'] ?? null) === 'Ready For Use'
            || in_array('Ready For Use', (array) ($dev['transitionQueue'] ?? []), true)),
        'device' => $dev,
    ];
}

/** El resultado por equipo de una llamada de lock/unlock/release: HTTP < 400 y `success` del equipo. */
function result($response): array
{
    $body = (array) $response->json();
    $dev = $body['results'][0] ?? $body['devices'][0] ?? null;
    $ok = $response->status() < 400 && (! is_array($dev) || ($dev['success'] ?? true) !== false);
    $detail = is_array($dev) ? trim(($dev['resultCode'] ?? '').' '.($dev['resultMessage'] ?? '')) : ($body['error'] ?? '');

    return ['ok' => $ok, 'http' => $response->status(), 'detail' => $detail, 'body' => $body];
}

function call(callable $fn): array
{
    try { return result($fn()); } catch (Throwable $e) { return ['ok' => false, 'http' => null, 'detail' => $e->getMessage(), 'body' => null]; }
}

function enroll(string $imei, string $tenant): array
{
    try {
        $r = Http::acceptJson()->withHeaders(['X-Lb-Tenant-Id' => $tenant])
            ->baseUrl(config('services.merchant_gateways.host'))
            ->post('/device-locking/devices/enroll', ['imei' => $imei]);
        $body = (array) $r->json();

        return ['ok' => $r->status() < 400, 'http' => $r->status(), 'detail' => $body['error'] ?? ($body['enrollmentStatus'] ?? ''), 'body' => $body];
    } catch (Throwable $e) {
        return ['ok' => false, 'http' => null, 'detail' => $e->getMessage(), 'body' => null];
    }
}

const LOCK_MESSAGE = ['title' => 'Pago Vencido', 'message' => 'Por favor complete su pago para desbloquear el dispositivo'];

/** Un caso: valida, consulta y, con --apply, hace el cambio. Devuelve el estado final. */
function swap(int $ur, string $old, string $new, bool $apply, bool $leaveOld, DeviceLockingApiClient $gw, string $log): string
{
    $say = function (string $step, bool $ok, string $detail, array $extra = []) use ($ur, $log) {
        out(sprintf('  %s %-14s %s', $ok ? '✓' : '✗', $step, $detail));
        logStep($log, ['ur' => $ur, 'step' => $step, 'ok' => $ok, 'detail' => $detail] + $extra);
    };
    out("── solicitud {$ur}: {$old} → {$new}".($apply ? '' : ' (sólo mira)'));

    // 0 · el caso, contra la base
    $req = UserRequest::with('allied')->find($ur);
    $products = UserRequestProduct::where('user_request_id', $ur)->where('imei', $old)->get();
    $tenant = (string) ($req?->allied?->trustonic_tenant_key ?? '');
    $problems = [];
    if (! $req) $problems[] = 'la solicitud no existe';
    elseif ((int) $req->user_request_status_id !== 11) $problems[] = "la solicitud está en estado {$req->user_request_status_id}, no en 11";
    if ($products->count() !== 1) $problems[] = "el crédito no tiene el IMEI {$old} (filas con ese IMEI: {$products->count()})";
    if ($tenant === '') $problems[] = 'el comercio no tiene plataforma de bloqueo';
    if (! luhn($old)) $problems[] = "el IMEI registrado {$old} no es válido";
    if (! luhn($new)) $problems[] = "el IMEI nuevo {$new} no es válido (15 dígitos y dígito de control)";
    if ($old === $new) $problems[] = 'los dos IMEI son iguales';
    if (UserRequestProduct::where('imei', $new)->exists()) $problems[] = "el IMEI nuevo {$new} ya es el equipo de otro crédito";
    if ($problems) { $say('validar', false, implode(' · ', $problems)); return 'no se hizo'; }
    $product = $products->first();
    $say('validar', true, "crédito {$ur} en 11 · {$req->allied->name} · producto {$product->product_id}");

    // 1 · la plataforma: el actual enrolado y activo, el nuevo libre
    $o = status($gw, $old, $tenant);
    if (! $o['reachable']) { $say('consultar_act', false, 'la plataforma no contestó: no se tocó nada', ['status' => $o]); return 'no se hizo'; }
    if (! $o['enrolled']) { $say('consultar_act', false, 'el IMEI registrado no está enrolado en la plataforma ('.($o['state'] ?? 'no está').')', ['status' => $o]); return 'no se hizo'; }
    if ($o['activating']) { $say('consultar_act', false, 'el equipo actual nunca se activó: la plataforma no deja liberarlo', ['status' => $o]); return 'no se hizo'; }
    $oldLocked = (bool) $o['lockedAfter'];
    $stuck = $o['pending'] !== null;
    if ($stuck && ! $leaveOld) {
        $say('consultar_act', false, "el equipo actual tiene una orden «{$o['pending']}» en cola: hasta que el teléfono se conecte, la plataforma no deja desbloquearlo ni liberarlo. Si el teléfono no se va a conectar (dañado), correr con --leave-old: el crédito pasa al nuevo".($oldLocked ? ' (bloqueado)' : '').' y el anterior queda enrolado', ['status' => $o]);
        return 'no se hizo';
    }
    $say('consultar_act', true, "estado {$o['state']}".($o['pending'] ? " · en cola {$o['pending']}" : '').($oldLocked ? ' · BLOQUEADO (el nuevo se bloquea)' : ''), ['status' => $o]);
    $n = status($gw, $new, $tenant);
    if (! $n['reachable']) { $say('consultar_new', false, 'la plataforma no contestó: no se tocó nada', ['status' => $n]); return 'no se hizo'; }
    if ($n['found']) { $say('consultar_new', false, 'el IMEI nuevo ya está en la plataforma ('.($n['state'] ?? '?').'): revisarlo a mano', ['status' => $n]); return 'no se hizo'; }
    $say('consultar_new', true, 'el IMEI nuevo está libre');
    if (! $apply) return 'listo para aplicar';

    // deshacer lo hecho afuera, en orden: volver a bloquear el actual, desbloquear el nuevo, liberar el nuevo
    $undo = function (array $actions) use ($gw, $old, $new, $tenant, $say): string {
        $left = [];
        foreach (['lock_old', 'unlock_new', 'release_new'] as $a) {
            if (! in_array($a, $actions, true)) continue;
            $r = match ($a) {
                'lock_old' => call(fn () => $gw->lockDevices([['deviceId' => $old] + LOCK_MESSAGE], $tenant)),
                'unlock_new' => call(fn () => $gw->unlockDevices([$new], $tenant)),
                'release_new' => call(fn () => $gw->releaseDevices([$new], $tenant)),
            };
            $say("deshacer_{$a}", $r['ok'], "HTTP {$r['http']} {$r['detail']}", ['call' => $r]);
            if (! $r['ok']) $left[] = $a;
        }
        return $left ? 'REVISAR A MANO: falta deshacer '.implode(', ', $left) : 'no se hizo (se deshizo lo hecho)';
    };

    // 2 · enrolar el nuevo y leer su modelo
    $e = enroll($new, $tenant);
    $say('enrolar_nuevo', $e['ok'], "HTTP {$e['http']} {$e['detail']}", ['call' => $e]);
    if (! $e['ok']) {
        $n = status($gw, $new, $tenant);
        return $n['found'] ? 'REVISAR A MANO: falló el enrolamiento pero la plataforma lo tiene' : 'no se hizo';
    }
    $n = status($gw, $new, $tenant);
    $dev = $n['device'] ?? [];
    $name = trim((string) ($dev['marketName'] ?? ''));
    $model = trim((string) ($dev['model'] ?? ''));
    if (! $n['found'] || ($name === '' && $model === '')) {
        $say('consultar_new', false, 'la plataforma no devolvió el equipo nuevo con su modelo', ['status' => $n]);
        return $undo(['release_new']);
    }
    $say('consultar_new', true, trim("{$name} {$model}"));

    // 3 · si el actual está bloqueado: bloquear el nuevo ANTES de desbloquear el actual
    $lockNew = null;
    if ($oldLocked) {
        $lockNew = call(fn () => $gw->lockDevices([['deviceId' => $new] + LOCK_MESSAGE], $tenant));
        $say('bloquear_nuevo', $lockNew['ok'], "HTTP {$lockNew['http']} {$lockNew['detail']}", ['call' => $lockNew]);
        if (! $lockNew['ok']) return $undo(['release_new']);
    }
    if ($oldLocked && ! $stuck) {
        $unlockOld = call(fn () => $gw->unlockDevices([$old], $tenant));
        $say('desbloq_actual', $unlockOld['ok'], "HTTP {$unlockOld['http']} {$unlockOld['detail']}", ['call' => $unlockOld]);
        if (! $unlockOld['ok']) return $undo(['unlock_new', 'release_new']);
    }

    // 4 · la base: el MISMO user_request_product pasa al IMEI y al modelo nuevos (se conserva su id: device_locks lo cita)
    try {
        [$oldProductId, $newProductId] = DB::transaction(function () use ($product, $dev, $name, $model, $req, $new, $oldLocked, $stuck, $lockNew, $tenant) {
            $p = UserRequestProduct::query()->lockForUpdate()->findOrFail($product->id);
            $oldProductId = $p->product_id;
            $catalog = Product::firstOrCreate(
                ['name' => $name, 'model' => $model, 'product_category_id' => 1, 'allied_id' => $req->allied->id],
                ['brand' => $dev['manufacturer'] ?? '', 'status' => 1, 'initial_fee' => 0],
            );
            if ($oldLocked && ! $stuck) {
                DeviceLock::where('user_request_product_id', $p->id)
                    ->whereIn('status', [DeviceLock::STATUS_LOCKED, DeviceLock::STATUS_UNLOCK_FAILED])
                    ->update(['status' => DeviceLock::STATUS_UNLOCKED, 'unlocked_at' => now()]);
            }
            $p->forceFill(['imei' => $new, 'product_id' => $catalog->id])->save();
            if ($oldLocked) {
                DeviceLock::create(['user_request_product_id' => $p->id, 'imei' => $new, 'status' => DeviceLock::STATUS_LOCKED,
                    'locked_at' => now(), 'api_response' => $lockNew['body'] ?? null, 'tenant_key_sent' => $tenant]);
            }

            return [$oldProductId, $catalog->id];
        });
    } catch (Throwable $ex) {
        $say('guardar', false, $ex->getMessage());
        return $undo($oldLocked ? ($stuck ? ['unlock_new', 'release_new'] : ['lock_old', 'unlock_new', 'release_new']) : ['release_new']);
    }
    $say('guardar', true, "user_request_product {$product->id}: imei {$new}, producto {$oldProductId} → {$newProductId}",
        ['urp' => $product->id, 'old_imei' => $old, 'new_imei' => $new, 'old_product_id' => $oldProductId, 'new_product_id' => $newProductId]);

    // 5 · liberar el actual, al final (con la orden en cola no se puede: queda para después)
    if ($stuck) {
        $say('liberar_actual', false, "no se intenta: tiene la orden «{$o['pending']}» en cola");
        return "cambiado; el anterior QUEDA ENROLADO con su orden en cola. Liberarlo cuando la plataforma lo deje: php imei-swap.php --retry-release {$ur} {$old} --apply";
    }
    return releaseOld($ur, $old, $tenant, $gw, $say);
}

function releaseOld(int $ur, string $old, string $tenant, DeviceLockingApiClient $gw, callable $say): string
{
    $r = call(fn () => $gw->releaseDevices([$old], $tenant));
    $say('liberar_actual', $r['ok'], "HTTP {$r['http']} {$r['detail']}", ['call' => $r]);

    return $r['ok'] ? 'completado' : "cambiado, FALTA LIBERAR el anterior: php imei-swap.php --retry-release {$ur} {$old}";
}

// ── retry-release
if (($args[0] ?? '') === '--retry-release') {
    [$ur, $old] = [(int) ($args[1] ?? 0), (string) ($args[2] ?? '')];
    $req = UserRequest::with('allied')->find($ur);
    $tenant = (string) ($req?->allied?->trustonic_tenant_key ?? '');
    if (! $req || $tenant === '' || UserRequestProduct::where('imei', $old)->exists()) {
        out('no: la solicitud no existe, su comercio no tiene plataforma, o el IMEI sigue siendo el equipo de un crédito');
        exit(1);
    }
    $say = function (string $step, bool $ok, string $detail, array $extra = []) use ($ur, $logFile) {
        out(sprintf('  %s %-14s %s', $ok ? '✓' : '✗', $step, $detail));
        logStep($logFile, ['ur' => $ur, 'step' => $step, 'ok' => $ok, 'detail' => $detail] + $extra);
    };
    if (! $apply) { out("sólo mira: liberaría {$old} de la solicitud {$ur}; con --apply lo hace"); exit(0); }
    $end = releaseOld($ur, $old, $tenant, $gateway, $say);
    out("  → {$end}");
    exit(str_starts_with($end, 'completado') ? 0 : 1);
}

// ── los casos
$file = $args[0] ?? '';
if ($file === '' || ! is_readable($file)) { out('uso: php imei-swap.php casos.csv [--apply] · php imei-swap.php --retry-release <solicitud> <imei> [--apply]'); exit(2); }
$cases = [];
foreach (file($file, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
    $line = trim($line);
    if ($line === '' || str_starts_with($line, '#')) continue;
    $c = array_map('trim', explode(',', $line));
    if (count($c) !== 3 || ! ctype_digit($c[0])) { out("línea inválida: {$line}"); exit(2); }
    $cases[$c[0].'|'.$c[1].'|'.$c[2]] = $c;   // un caso repetido corre una sola vez
}
out(($apply ? 'APLICANDO' : 'SÓLO MIRA').' · '.count($cases).' caso(s) · '.config('app.env').' · gateway '.config('services.merchant_gateways.host').' · registro '.$logFile);
$summary = [];
$allOk = true;
foreach ($cases as [$ur, $old, $new]) {
    $end = swap((int) $ur, $old, $new, $apply, $leaveOld, $gateway, $logFile);
    out("  → {$end}");
    $summary[] = sprintf('%-8s %s → %s  %s', $ur, $old, $new, $end);
    $allOk = $allOk && in_array($end, ['completado', 'listo para aplicar'], true);
}
out(PHP_EOL.'RESUMEN');
foreach ($summary as $s) out('  '.$s);
exit($allOk ? 0 : 1);
