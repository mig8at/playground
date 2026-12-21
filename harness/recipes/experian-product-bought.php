<?php

/**
 * ¿Qué producto de Experian compra el onboarding para una solicitud que tiene que comprar Acierta?
 *
 * Es la decisión de `DatacreditoQueryByAlliedController::validateDatacreditoQuery`, corrida de verdad contra el Mimic de
 * la Mac: toma una solicitud de Sonría (o la de `--request`) de una sucursal con una entidad de preaprobación activa, le
 * envejece 60 días lo que ya tenía de Experian (para que no reutilice) y le pone a su comercio la frecuencia de
 * producción (`frequency` NULL: compra siempre). Dice qué centrales quedaron compradas (1 Acierta, 9 Acierta+Quanto) y
 * qué anotó la traza. Lo correcto es comprar Acierta: entre el 24-nov y el 15-dic de 2026 un merge hizo comprar
 * Acierta+Quanto mientras la traza seguía diciendo `creditScore` (tarea #160). Lo usa Ariete
 * (`experian-buys-decided-product`).
 *
 * Escribe adentro de una transacción que se deshace al final: la base local queda igual.
 *
 * @repo legacy-backend
 * @writes
 * @param request? el id de la solicitud; sin él, la más nueva de Sonría con una entidad de preaprobación en su sucursal
 */

use Illuminate\Support\Facades\DB;
use Modules\Risk\App\Http\Controllers\DatacreditoQueryByAlliedController;

$c = app(DatacreditoQueryByAlliedController::class);

$ur = null;
if (! empty($params['request'])) {
    $ur = App\Models\UserRequest::find((int) $params['request']);
} else {
    $allied = DB::table('allieds')->where('name', 'like', 'Sonr%')->value('id');
    $candidates = App\Models\UserRequest::where('allied_id', $allied)->whereNotNull('user_id')->orderByDesc('id')->limit(300)->get();
    foreach ($candidates as $cand) {
        if ($c->hasActiveIntegratedPreapprovalGatedLender($cand)) {
            $ur = $cand;
            break;
        }
    }
}
if (! $ur) {
    throw new RuntimeException('no encontré una solicitud de Sonría con una entidad de preaprobación activa en su sucursal');
}

DB::beginTransaction();
try {
    DB::table('risk_central_user_data')->where('user_id', $ur->user_id)->whereIn('risk_central_id', [1, 8, 9])
        ->update(['created_at' => DB::raw('created_at - INTERVAL 60 DAY')]);
    DB::table('datacredito_frequencies')->where('allied_id', $ur->allied_id)->update(['frequency' => null, 'every' => 1]);
    $maxRc = (int) DB::table('risk_central_user_data')->max('id');
    $maxLog = (int) DB::table('logs')->max('id');
    $gated = $c->hasActiveIntegratedPreapprovalGatedLender($ur);
    $error = null;
    try {
        $c->validateDatacreditoQuery($ur, false, $gated);
    } catch (Throwable $e) {
        $error = substr($e->getMessage(), 0, 200);
    }
    $bought = DB::table('risk_central_user_data')->where('id', '>', $maxRc)->pluck('risk_central_id')->map(fn ($x) => (int) $x)->all();
    $trace = DB::table('logs')->where('id', '>', $maxLog)->whereIn('name', ['EXPERIAN_TRIGGERED', 'EXPERIAN_NOT_TRIGGERED'])->get(['name', 'request'])
        ->map(fn ($l) => trim($l->name . ' ' . (json_decode($l->request, true)['experian_method'] ?? '')))->all();
} finally {
    DB::rollBack();
}

$aq = in_array(9, $bought, true) ? 1 : 0;
$acierta = in_array(1, $bought, true) ? 1 : 0;
echo ($aq ? '✗ compró Acierta+Quanto' : ($acierta ? '✓ compró Acierta' : '· no compró Experian')) . " · traza: " . (implode(', ', $trace) ?: '—') . "\n";

return [
    'request' => $ur->id,
    'allied' => $ur->allied_id,
    'gated' => $gated ? 1 : 0,
    'bought' => count($bought),
    'acierta' => $acierta,
    'acierta_quanto' => $aq,
    'trace' => implode(', ', $trace),
    'error' => $error,
];
