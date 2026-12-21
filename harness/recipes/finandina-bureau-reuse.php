<?php

/**
 * ¿Vuelve a comprar Experian el onboarding de una sucursal con Finandina si el cliente ya se consultó hace 45 días?
 *
 * El contrato con Finandina (PRD «Integración Banco Finandina», Confluence 454721537, 11.3 y HU 5, 6 y 15) dice que
 * una consulta vale 60 días y que no se consulta dos veces al mismo titular en 2 meses. La receta corre el camino de
 * verdad de la compra forzada del onboarding (`OnboardingService::resolveForcedExperianProduct` y
 * `buyForcedExperianProduct`, que en `storePersonalInfo` compran Experian cuando la sucursal tiene una entidad de
 * `experian_trigger_bypass_rules`, como Finandina) contra el Mimic de la Mac, en tres tiempos:
 *
 *   1. aparta lo que el cliente ya tenía de Experian (lo envejece un año) y compra: tiene que comprar, si no el
 *      camino no compra nunca y el resto no prueba nada;
 *   2. envejece ESA compra a `age` días (45 por defecto, entre el 31 y el 60) y vuelve a pedir: ¿compró otra vez?;
 *   3. control: la envejece a `control_age` días (70) y vuelve a pedir: ahí sí tiene que comprar.
 *
 * La consulta del paso 1 y las de los pasos 2 y 3 son del mismo titular, el mismo producto y la misma cuenta (la de
 * Finandina, si la sucursal la tiene): la regla aplica cuente por titular o por titular y cuenta. Lo usa Ariete
 * (`finandina-bureau-reused-within-60-days`).
 *
 * Escribe adentro de una transacción que se deshace al final (cada paso en su punto de guardado): la base local queda
 * igual. La llamada a Mimic no se deshace.
 *
 * @repo legacy-backend
 * @writes
 * @param request? el id de la solicitud; sin él, la más nueva de una sucursal con Finandina activa que fuerza Experian
 * @param age? días de la consulta anterior en el ataque (por defecto 45)
 * @param control_age? días de la consulta anterior en el control (por defecto 70)
 */

use App\Actions\RiskCentrals\Experian;
use App\Models\UserRequest;
use Illuminate\Support\Facades\DB;
use Modules\Onboarding\App\Services\OnboardingService;

$age = (int) ($params['age'] ?? 45);
$controlAge = (int) ($params['control_age'] ?? 70);
$experianCentrals = [1, 8, 9]; // Acierta, Quanto, Acierta+Quanto

$onboarding = app(OnboardingService::class);
$finandina = DB::table('lenders')->where('name', 'like', '%Finandina%')->value('id');
if (! $finandina) {
    throw new RuntimeException('no hay una entidad Finandina en la base local');
}

$ur = null;
$method = null;
$candidates = ! empty($params['request'])
    ? UserRequest::whereKey((int) $params['request'])->get()
    : UserRequest::whereNotNull('user_id')
        ->whereIn('allied_branch_id', DB::table('lenders_by_allied_branches')->where('lender_id', $finandina)->where('status', 1)->select('allied_branch_id'))
        ->where(fn ($q) => $q->whereNull('flow_id')->orWhere('flow_id', '!=', 2))
        ->orderByDesc('id')->limit(50)->get();
foreach ($candidates as $cand) {
    if (! $cand->user) {
        continue;
    }
    $m = $onboarding->resolveForcedExperianProduct((int) $cand->allied_branch_id, (int) $cand->allied_id, $onboarding->identityBureausHaveFreshIncome($cand->user));
    if ($m) {
        $ur = $cand;
        $method = $m;
        break;
    }
}
if (! $ur) {
    throw new RuntimeException('no encontré una solicitud de una sucursal con Finandina que fuerce la compra de Experian');
}

// Con qué cuenta sale la consulta (la misma en los tres pasos): getCredentials es protegido.
$product = $method === 'aciertaQuanto' ? 'Acierta+Quanto' : 'Acierta';
$getCredentials = new ReflectionMethod(Experian::class, 'getCredentials');
$getCredentials->setAccessible(true);
$credential = $getCredentials->invoke(null, $ur, null, $product);
$account = $credential->exists
    ? class_basename((string) $credential->credentialable_type) . ' ' . $credential->credentialable_id
    : 'config';

$rowsBefore = DB::table('risk_central_user_data')->where('user_id', $ur->user_id)->count();
$maxBefore = (int) DB::table('risk_central_user_data')->max('id');

// Compra por el camino del onboarding y devuelve las filas nuevas de Experian con la cuenta que usó cada una
// (`request.credential_id`, que guarda performRequest).
$buy = function () use ($onboarding, $ur, $method, $experianCentrals): array {
    $max = (int) DB::table('risk_central_user_data')->max('id');
    $onboarding->buyForcedExperianProduct($ur->fresh(), $method);

    return DB::table('risk_central_user_data')->where('id', '>', $max)->where('user_id', $ur->user_id)
        ->whereIn('risk_central_id', $experianCentrals)->get(['id', 'request'])
        ->mapWithKeys(fn ($r) => [$r->id => json_decode((string) $r->request, true)['credential_id'] ?? null])->all();
};
// Envejece las filas a N días exactos.
$ageRows = function (array $ids, int $days): void {
    DB::table('risk_central_user_data')->whereIn('id', $ids)
        ->update(['created_at' => DB::raw('NOW() - INTERVAL ' . $days . ' DAY')]);
};

$error = null;
$fresh = [];
$atAge = [];
$atControl = [];
DB::beginTransaction();
try {
    // 1. lo que ya tenía, fuera del alcance de cualquier reutilización; la compra de base
    DB::table('risk_central_user_data')->where('user_id', $ur->user_id)->whereIn('risk_central_id', $experianCentrals)
        ->update(['created_at' => DB::raw('created_at - INTERVAL 365 DAY')]);
    $fresh = $buy();

    if ($fresh) {
        // 2. el ataque: la compra de base, de hace `age` días
        DB::beginTransaction();
        try {
            $ageRows(array_keys($fresh), $age);
            $atAge = $buy();
        } finally {
            DB::rollBack();
        }

        // 3. el control: la misma, de hace `control_age` días
        DB::beginTransaction();
        try {
            $ageRows(array_keys($fresh), $controlAge);
            $atControl = $buy();
        } finally {
            DB::rollBack();
        }
    }
} catch (Throwable $e) {
    $error = substr($e->getMessage(), 0, 200);
} finally {
    DB::rollBack();
}

$rolledBack = DB::table('risk_central_user_data')->where('user_id', $ur->user_id)->count() === $rowsBefore
    && (int) DB::table('risk_central_user_data')->max('id') === $maxBefore ? 1 : 0;

echo ($fresh ? '' : '· la compra de base no compró · ')
    . ($atAge ? "✗ a los {$age} días compró otra vez" : "✓ a los {$age} días reutilizó")
    . ' · ' . ($atControl ? "a los {$controlAge} días compró (control)" : "a los {$controlAge} días NO compró (control fallido)")
    . " · {$product} con la cuenta {$account}\n";

return [
    'request' => $ur->id,
    'branch' => $ur->allied_branch_id,
    'product' => $product,
    'account' => $account,
    'age' => $age,
    'control_age' => $controlAge,
    'bought_fresh' => count($fresh),
    'bought_at_age' => count($atAge),
    'bought_at_control' => count($atControl),
    // la cuenta de cada compra (el id de risk_central_credentials): la misma en las tres es la misma cuenta
    'accounts' => implode('/', array_map(fn ($ids) => implode(',', array_unique(array_values($ids))) ?: '-', [$fresh, $atAge, $atControl])),
    'rolled_back' => $rolledBack,
    'error' => $error,
];
