<?php

/**
 * ¿Cae a Mareigua la continuidad laboral cuando Ágil Data vino vacía?
 *
 * Arma el caso de la incidencia sobre un cliente cualquiera de la base local, adentro de una transacción que se
 * deshace siempre: su `user_summaries.agildata` queda como lista vacía (lo que guarda el pipeline de KYC v2 cuando Ágil
 * Data no trae información) y `mareigua` con continuidad de 6 meses. Después llama a la función de verdad,
 * `LenderUserCategoryService::getContinuity` (privada, por reflexión). Debería dar 6; con `agildata ?? mareigua` da 0,
 * porque una colección vacía no es null.
 *
 * Escribe y lo deshace: al volver, el resumen del cliente está como estaba.
 *
 * @repo legacy-backend
 * @writes
 */

use App\Models\UserSummary;
use Illuminate\Support\Facades\DB;
use Modules\Loans\App\Services\LenderUserCategoryService;

$summary = UserSummary::whereNotNull('user_id')->orderByDesc('id')->first();
if (! $summary || ! $summary->user) {
    throw new RuntimeException('no hay un resumen de cliente en la base local');
}
$before = DB::table('user_summaries')->where('id', $summary->id)->value('updated_at');

$service = app(LenderUserCategoryService::class);
$method = new ReflectionMethod($service, 'getContinuity');
$method->setAccessible(true);

DB::beginTransaction();
try {
    DB::table('user_summaries')->where('id', $summary->id)->update([
        'agildata' => json_encode([]),
        'mareigua' => json_encode(['continuity_6_months' => true]),
    ]);
    $user = $summary->user->fresh();
    $says = $method->invoke($service, $user);
} finally {
    DB::rollBack();
}

return [
    'summary_id' => $summary->id,
    'service_says' => $says,
    'mareigua_months' => 6,
    'rolled_back' => DB::table('user_summaries')->where('id', $summary->id)->value('updated_at') == $before ? 1 : 0,
];
