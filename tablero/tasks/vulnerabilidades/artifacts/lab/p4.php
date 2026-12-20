<?php
// Corre la decisión de compra de Experian del onboarding para UNA solicitud de la copia, dentro de una transacción
// que se deshace al final. Dice qué producto se compró (1 Acierta, 9 Acierta+Quanto) y qué anotó la traza.
require '/app/vendor/autoload.php';
$app = require '/app/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
use Illuminate\Support\Facades\DB;
if (! in_array(app()->environment(), ['local']) || config('database.connections.mysql.database') !== 'creditop_lab') { fwrite(STDERR, "no es el laboratorio\n"); exit(1); }
$ur = App\Models\UserRequest::find((int) $argv[1]);
DB::beginTransaction();
try {
    // que no haya Experian vigente para esa persona: si no, reutiliza y no compra
    DB::table('risk_central_user_data')->where('user_id', $ur->user_id)->whereIn('risk_central_id', [1, 8, 9])->update(['created_at' => DB::raw('created_at - INTERVAL 60 DAY')]);
    // la frecuencia de Sonría como en producción (frequency NULL: compra siempre), medida el 2026-12-20
    DB::table('datacredito_frequencies')->where('allied_id', $ur->allied_id)->update(['frequency' => null, 'every' => 1]);
    $maxRc = DB::table('risk_central_user_data')->max('id'); $maxLog = DB::table('logs')->max('id');
    $c = app(Modules\Risk\App\Http\Controllers\DatacreditoQueryByAlliedController::class);
    $gated = $c->hasActiveIntegratedPreapprovalGatedLender($ur);
    try { $c->validateDatacreditoQuery($ur, false, $gated); } catch (Throwable $e) { echo "excepción: ", substr($e->getMessage(), 0, 200), "\n"; }
    $bought = DB::table('risk_central_user_data')->where('id', '>', $maxRc)->pluck('risk_central_id')->all();
    $trace = DB::table('logs')->where('id', '>', $maxLog)->whereIn('name', ['EXPERIAN_TRIGGERED', 'EXPERIAN_NOT_TRIGGERED'])->get(['name', 'request'])
        ->map(fn ($l) => $l->name . ' ' . (json_decode($l->request, true)['experian_method'] ?? '') . ' ' . (json_decode($l->request, true)['reason'] ?? ''))->all();
    echo json_encode(['solicitud' => $ur->id, 'comercio' => $ur->allied_id, 'sucursal_con_entidad_gate' => $gated, 'compro_centrales' => $bought, 'traza' => $trace], JSON_UNESCAPED_UNICODE), "\n";
} finally {
    DB::rollBack();
}
