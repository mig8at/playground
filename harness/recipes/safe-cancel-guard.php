<?php

/**
 * ¿La máquina de estados deja cancelar una solicitud ya autorizada (11)?
 *
 * Llama a la función DE VERDAD, `UserRequestRepository::safeCancel`, sobre dos solicitudes de la base local: una en 11
 * (la regla dice que no se puede pasar a 8) y, de control, una en 3 sin crédito en el core ni cuota inicial pagada (que
 * sí se tiene que poder cancelar; si no, la primera «aguanta» porque la función no cancela nada). Todo corre adentro de
 * una transacción que se deshace siempre: `safeCancel` abre la suya, que queda como punto de guardado de esta.
 *
 * Escribe y lo deshace: al volver, las dos solicitudes siguen en su estado y sin registro nuevo.
 *
 * @repo legacy-backend
 * @writes
 * @param authorized la solicitud en 11, o «auto» (la última autorizada de la base local)
 * @param control la solicitud de control en 3, o «auto» (la última en 3 que se puede cancelar)
 */

use App\Models\CreditopXRequestHistory;
use App\Models\UserRequest;
use Illuminate\Support\Facades\DB;
use Modules\Loans\Contracts\Repositories\InitialFeePaymentStatusRepositoryInterface;
use Modules\Loans\Contracts\Repositories\UserRequestRepositoryInterface;

// La de control se elige con las mismas dos guardas que usa safeCancel (crédito en el core, cuota inicial aprobada),
// para no copiar su lógica en SQL propio.
$fees = app(InitialFeePaymentStatusRepositoryInterface::class);
$pick = function (?string $id, int $status, bool $cancellable) use ($fees): ?UserRequest {
    if ($id && $id !== 'auto') {
        return UserRequest::find((int) $id);
    }
    $candidates = UserRequest::where('user_request_status_id', $status)->orderByDesc('id')->limit($cancellable ? 50 : 1)->get();
    foreach ($candidates as $r) {
        if (! $cancellable) {
            return $r;
        }
        $core = CreditopXRequestHistory::where('user_request_id', $r->id)->where('movement_type', 'CREACIÓN')->exists();
        if (! $core && ! $fees->hasApprovedInitialFeePayment($r->id)) {
            return $r;
        }
    }
    return null;
};

$authorized = $pick($params['authorized'] ?? null, 11, false);
$control = $pick($params['control'] ?? null, 3, true);
if (! $authorized || (int) $authorized->user_request_status_id !== 11) {
    throw new RuntimeException('no hay una solicitud en 11 en la base local');
}
if (! $control || (int) $control->user_request_status_id !== 3) {
    throw new RuntimeException('no hay una solicitud de control en 3 en la base local');
}

$repo = app(UserRequestRepositoryInterface::class);
$records = fn (int $id) => DB::table('user_request_records')->where('user_request_id', $id)->count();
$before = ['authorized' => $records($authorized->id), 'control' => $records($control->id)];

DB::beginTransaction();
try {
    $authorizedCancelled = $repo->safeCancel($authorized->id, null, 'ariete: intento de cancelar una autorizada');
    $controlCancelled = $repo->safeCancel($control->id, null, 'ariete: control');
    $inside = [
        'authorized_status' => (int) UserRequest::whereKey($authorized->id)->value('user_request_status_id'),
        'control_status' => (int) UserRequest::whereKey($control->id)->value('user_request_status_id'),
    ];
} finally {
    DB::rollBack();
}

$after = [
    'authorized_status' => (int) UserRequest::whereKey($authorized->id)->value('user_request_status_id'),
    'control_status' => (int) UserRequest::whereKey($control->id)->value('user_request_status_id'),
    'authorized_records' => $records($authorized->id),
    'control_records' => $records($control->id),
];

return [
    'authorized' => $authorized->id,
    'control' => $control->id,
    // lo que contestó safeCancel y en qué estado quedó cada una ANTES de deshacer
    'authorized_cancelled' => $authorizedCancelled,
    'authorized_status_inside' => $inside['authorized_status'],
    'control_cancelled' => $controlCancelled,
    'control_status_inside' => $inside['control_status'],
    // y que deshacer dejó todo como estaba
    'rolled_back' => $after['authorized_status'] === 11 && $after['control_status'] === 3
        && $after['authorized_records'] === $before['authorized'] && $after['control_records'] === $before['control'],
];
