<?php

/**
 * ¿Sigue la salud del comercio pidiendo cosas de una entidad que se sacó del comercio?
 *
 * Busca en la base local un comercio con una entidad activa que la salud nombra en alguna regla que falla. Adentro de
 * una transacción que se deshace siempre, la saca del comercio con el servicio de verdad del backoffice
 * (`MerchantLenderRemoveService::retirar`, lo que corre `DELETE /api/backoffice/merchants/{id}/lenders/{lender}`) y
 * vuelve a pedir la salud (`MerchantHealthService::of`). Una entidad que ya no está en el comercio no debería aparecer:
 * `paresPrendidos(…, false)` toma los pares apagados de los puntos de venta sin mirar `lenders_by_allieds`.
 *
 * Escribe y lo deshace: al volver, la entidad sigue en el comercio.
 *
 * @repo legacy-backend
 * @writes
 */

use App\Models\Allied;
use Illuminate\Support\Facades\DB;
use Modules\Backoffice\App\Services\MerchantHealthService;
use Modules\Backoffice\App\Services\MerchantLenderRemoveService;

$health = app(MerchantHealthService::class);
// Las reglas por par (reglas de DataCrédito, reglas duras, credencial) nombran a la entidad en cada punto de venta
// afectado con `lenderId`: se cuentan esas, con la clave de la regla.
$keysFor = function (array $result, int $lenderId): array {
    $keys = [];
    foreach ($result['rules'] ?? [] as $rule) {
        foreach ($rule['branches'] ?? [] as $b) {
            if ((int) ($b['lenderId'] ?? 0) === $lenderId) {
                $keys[$rule['key']] = ($keys[$rule['key']] ?? 0) + 1;
            }
        }
    }
    return $keys;
};
$mentions = fn (array $result, int $lenderId): int => array_sum($keysFor($result, $lenderId));

$found = null;
$merchants = DB::table('lenders_by_allieds')->where('status', 1)->distinct()->orderByDesc('allied_id')->limit(150)->pluck('allied_id');
foreach ($merchants as $merchantId) {
    $merchant = Allied::find($merchantId);
    if (! $merchant) {
        continue;
    }
    $result = $health->of($merchant);
    $lenders = DB::table('lenders_by_allieds as la')->join('lenders as l', 'l.id', '=', 'la.lender_id')
        ->where('la.allied_id', $merchantId)->where('la.status', 1)->get(['l.id', 'l.name']);
    foreach ($lenders as $lender) {
        $n = $mentions($result, (int) $lender->id);
        if ($n > 0) {
            $found = [$merchant, $lender, $n, $keysFor($result, (int) $lender->id)];
            break 2;
        }
    }
}
if (! $found) {
    throw new RuntimeException('no hay en la base local un comercio cuya salud nombre a una de sus entidades activas en una regla por punto de venta');
}
[$merchant, $lender, $before, $keysBefore] = $found;

DB::beginTransaction();
try {
    app(MerchantLenderRemoveService::class)->retirar($merchant, (int) $lender->id, ['userId' => null, 'name' => 'ariete', 'email' => null]);
    $still = (int) DB::table('lenders_by_allieds')->where('allied_id', $merchant->id)->where('lender_id', $lender->id)->where('status', 1)->count();
    $resultAfter = $health->of($merchant->fresh());
    $after = $mentions($resultAfter, (int) $lender->id);
    $keysAfter = $keysFor($resultAfter, (int) $lender->id);
} finally {
    DB::rollBack();
}

return [
    'merchant_id' => $merchant->id,
    'lender_id' => $lender->id,
    'mentions_before' => $before,
    'removed' => $still === 0 ? 1 : 0,
    'mentions_after' => $after,
    'rules_before' => implode(',', array_keys($keysBefore)),
    'rules_after' => implode(',', array_keys($keysAfter)),
    'rolled_back' => (int) DB::table('lenders_by_allieds')->where('allied_id', $merchant->id)->where('lender_id', $lender->id)->where('status', 1)->count(),
];
