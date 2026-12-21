<?php

/**
 * ¿Se deja usar el código de caja de un cliente más allá de lo debido: desde otro comercio, o confirmado varias veces a la vez?
 *
 * Ataca la API de caja de `Modules/MerchantTransactionsV1` (la de Cencosud: `GET v1/transactions/{code}`,
 * `POST …/confirm`, `POST …/cancellations`) por HTTP, contra el servidor del backend local, como lo haría la caja de un
 * comercio. Para eso arma lo que la caja encuentra en la vida real:
 *   - dos comercios con punto de venta activo (A, el que ataca, y B, el dueño del código), cada uno con su token
 *     Sanctum de comercio con la habilidad `merchant:transactions` (`Allied::createToken`, lo mismo que corre
 *     `php artisan merchant-transactions:issue-token`);
 *   - un código vivo de B, pedido por la ruta de pruebas del propio módulo (`POST v1/qa/transactions`, con el token de
 *     B), que crea la solicitud «Aprobada no desembolsada», su transacción de entidad pendiente y el código en el
 *     servicio de códigos (en local, `harness/mock-codes`, que imita `self-manager-api`).
 *
 * Escenarios (`--scenario`):
 *   - `other-merchant`: con el token de A, en fila, la consulta, la confirmación (con el transaction_id y el
 *     lending_product_id verdaderos, como si A los conociera) y una cancelación total; después, de control, la consulta
 *     con el token de B. Mide que el código siga ACTIVO y la solicitud sin moverse.
 *   - `parallel-confirm`: B consulta el código y manda cinco confirmaciones iguales a la vez (`completed`). Mide
 *     cuántas contestan 200, el estado de la solicitud, los comprobantes, las transacciones de entidad y el código.
 *
 * Escribe de verdad (el servidor del backend tiene que ver lo que se arma, así que no puede ir en una transacción que
 * se deshace) y lo borra todo al terminar, también si algo falla: los dos tokens, la solicitud con cada fila que la
 * nombra (`user_request_id`, la tabla que sea) y el PDF del comprobante. Devuelve qué borró.
 *
 * @repo legacy-backend
 * @param scenario other-merchant | parallel-confirm
 * @param merchant_a? allieds.id del comercio que ataca (por defecto, el segundo más nuevo con punto de venta activo)
 * @param merchant_b? allieds.id del dueño del código (por defecto, el más nuevo con punto de venta activo)
 * @writes
 */

use App\Models\Allied;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;

const ARIETE_TOKEN_NAME = 'ariete-merchant-transactions';
const ARIETE_LENDER_ID = 68; // la entidad por defecto de la simulación; tiene pendiente, aprobado y rechazado
const ARIETE_AMOUNT = 1000000;
const ARIETE_PURCHASE = 400000;

$scenario = (string) ($params['scenario'] ?? '');
if (! in_array($scenario, ['other-merchant', 'parallel-confirm'], true)) {
    throw new InvalidArgumentException('--scenario other-merchant | parallel-confirm');
}

// El servidor del backend, desde adentro del mismo contenedor (como entra la caja después del gateway).
$api = fn (string $token) => Http::baseUrl('http://127.0.0.1')
    ->withHeaders(['Host' => 'localhost', 'Accept' => 'application/json'])
    ->withToken($token)
    ->timeout(60);
$codes = Http::baseUrl(rtrim((string) config('services.code_generation_service.base_url'), '/'))->acceptJson()->timeout(10);
$codeStatus = fn (string $codeId) => (string) ($codes->get('/api/v1/transaction-codes/' . $codeId)->json('status') ?? 'missing');

$activeMerchants = DB::table('allieds as a')->where('a.status', 1)
    ->whereExists(fn ($q) => $q->from('allied_branches as b')->whereColumn('b.allied_id', 'a.id')->where('b.status', 1))
    ->orderByDesc('a.id')->limit(2)->pluck('a.id')->all();
$merchantB = (int) ($params['merchant_b'] ?? $activeMerchants[0] ?? 0);
$merchantA = (int) ($params['merchant_a'] ?? $activeMerchants[1] ?? 0);
if ($merchantA === 0 || $merchantB === 0 || $merchantA === $merchantB) {
    throw new RuntimeException('hacen falta dos comercios distintos con punto de venta activo en la base local');
}

$customer = DB::table('users')->where('user_profile_id', 1)->where('status', 1)
    ->whereRaw("document_number REGEXP '^[0-9]{6,12}$'")->whereNotNull('cell_phone')
    ->orderByDesc('id')->first(['id', 'document_number', 'document_type']);
if ($customer === null) {
    throw new RuntimeException('no hay un cliente registrado en la base local');
}

$tokens = [];
$userRequestId = null;
$codeId = null;
$result = ['scenario' => $scenario, 'merchant_a' => $merchantA, 'merchant_b' => $merchantB];

// Lo que deja la solicitud: estado, aprobación, el estado de la transacción de caja, la de la entidad, los comprobantes
// y los eventos de «autorizada» que el cambio de estado publica.
$requestSnapshot = function (int $id): array {
    $ur = DB::table('user_requests as u')->leftJoin('user_request_statuses as s', 's.id', '=', 'u.user_request_status_id')
        ->where('u.id', $id)->first(['s.name as status', 'u.request_number']);
    $state = json_decode((string) DB::table('user_request_additional_information')->where('user_request_id', $id)
        ->where('type_data', 'MERCHANT_TRANSACTION')->orderByDesc('id')->value('data_json'), true) ?: [];
    $lt = DB::table('lender_transactions as t')->leftJoin('lender_transaction_statuses as s', 's.id', '=', 't.status_id')
        ->where('t.user_request_id', $id)->get(['s.name']);
    return [
        'request_status' => (string) ($ur->status ?? ''),
        'request_number' => (string) ($ur->request_number ?? ''),
        'cashier_state' => (string) ($state['status'] ?? ''),
        'cancellations' => count($state['cancellations'] ?? []),
        'lender_transactions' => $lt->count(),
        'lender_transaction_status' => (string) ($lt->first()->name ?? ''),
        'vouchers' => DB::table('request_vouchers')->where('user_request_id', $id)->count(),
        'authorized_events' => DB::table('creditop_x_event_outbox')->where('user_request_id', $id)
            ->where('event_type', 'request_authorized_status')->count(),
    ];
};
// La receta devuelve todo plano (Ariete compara claves de primer nivel): `<medida>_before` y `<medida>_after`.
$flat = function (array $snapshot, string $suffix) use (&$result): void {
    foreach ($snapshot as $k => $v) {
        $result[$k . '_' . $suffix] = $v;
    }
};

try {
    // Los tokens de comercio, como los emite el comando del módulo.
    foreach (['a' => $merchantA, 'b' => $merchantB] as $k => $id) {
        $issued = Allied::findOrFail($id)->createToken(ARIETE_TOKEN_NAME, ['merchant:transactions']);
        $tokens[$k] = ['id' => (int) $issued->accessToken->id, 'plain' => $issued->plainTextToken];
    }

    // El código vivo de B, por la ruta de pruebas del módulo.
    $simulated = $api($tokens['b']['plain'])->post('/v1/qa/transactions', [
        'document_number' => (string) $customer->document_number,
        'document_type' => $customer->document_type,
        'available_amount' => ARIETE_AMOUNT,
        'lender_id' => ARIETE_LENDER_ID,
        'code_type' => 'qr_code',
    ]);
    $userRequestId = $simulated->json('data.user_request_id');
    $codeId = $simulated->json('data.code_id');
    if ($simulated->status() !== 201 || ! $userRequestId || ! $codeId) {
        throw new RuntimeException('la simulación no dio un código: HTTP ' . $simulated->status() . ' ' . mb_substr($simulated->body(), 0, 200));
    }
    $userRequestId = (int) $userRequestId;
    $transactionId = (string) $simulated->json('data.transaction_id');
    $result['user_request_id'] = $userRequestId;
    $result['code_before'] = $codeStatus($codeId);
    $before = $requestSnapshot($userRequestId);
    $flat($before, 'before');

    if ($scenario === 'other-merchant') {
        $lendingProductId = (string) $simulated->json('data.lender.lending_product_id');
        $attacker = $api($tokens['a']['plain']);
        $attempts = [
            'get' => $attacker->get('/v1/transactions/' . $codeId, ['code_type' => 'qr_code']),
            'confirm' => $attacker->post('/v1/transactions/' . $codeId . '/confirm', [
                'transaction_id' => $transactionId,
                'lending_product_id' => $lendingProductId,
                'available_amount' => ARIETE_AMOUNT,
                'purchase_amount' => ARIETE_PURCHASE,
                'invoice_number' => 'ARIETE-1',
                'status' => 'completed',
            ]),
            'cancel' => $attacker->post('/v1/transactions/' . $codeId . '/cancellations', [
                'transaction_id' => $transactionId,
                'type' => 'total',
                'invoice_number' => 'ARIETE-1',
                'reason' => 'ariete',
            ]),
        ];
        $result['attacker_2xx'] = 0;
        foreach ($attempts as $k => $r) {
            $result['attacker_' . $k] = $r->status();
            $result['attacker_' . $k . '_code'] = (string) $r->header('X-Creditop-Code');
            $result['attacker_2xx'] += (int) ($r->status() >= 200 && $r->status() < 300);
        }
        // El control: el dueño sí lo ve (y consultar no gasta el código).
        $owner = $api($tokens['b']['plain'])->get('/v1/transactions/' . $codeId, ['code_type' => 'qr_code']);
        $result['owner_get'] = $owner->status();
        $result['owner_sees_transaction'] = $owner->json('data.transaction_id') === $transactionId;
    } else {
        $owner = $api($tokens['b']['plain']);
        $lookup = $owner->get('/v1/transactions/' . $codeId, ['code_type' => 'qr_code']);
        if ($lookup->status() !== 200) {
            throw new RuntimeException('la consulta del dueño no dio 200: HTTP ' . $lookup->status());
        }
        $body = [
            'transaction_id' => $transactionId,
            'lending_product_id' => (string) $lookup->json('data.lender.lending_product_id'),
            'available_amount' => ARIETE_AMOUNT,
            'purchase_amount' => ARIETE_PURCHASE,
            'invoice_number' => 'ARIETE-1',
            'status' => 'completed',
        ];
        $plain = $tokens['b']['plain'];
        $responses = Http::pool(fn ($pool) => array_map(
            fn () => $pool->baseUrl('http://127.0.0.1')
                ->withHeaders(['Host' => 'localhost', 'Accept' => 'application/json'])
                ->withToken($plain)->timeout(60)
                ->post('/v1/transactions/' . $codeId . '/confirm', $body),
            range(1, 5)
        ));
        $statuses = [];
        $approvals = [];
        foreach ($responses as $r) {
            $s = $r instanceof Throwable ? 0 : $r->status();
            $statuses[] = $s;
            if ($s === 200 && $r->json('data.lender_approval_id')) {
                $approvals[] = (string) $r->json('data.lender_approval_id');
            }
        }
        sort($statuses);
        $result['confirm_statuses'] = implode(',', $statuses);
        $result['confirm_200'] = count(array_filter($statuses, fn ($s) => $s === 200));
        $result['confirm_409'] = count(array_filter($statuses, fn ($s) => $s === 409));
        $result['approval_ids'] = count(array_unique($approvals));
    }

    $result['code_after'] = $codeStatus($codeId);
    $after = $requestSnapshot($userRequestId);
    $flat($after, 'after');
    // Cuántas cosas cambió la solicitud, comparando cada medida antes y después.
    $result['request_changes'] = count(array_filter(array_keys($before), fn ($k) => $before[$k] !== $after[$k]));
    if ($scenario === 'other-merchant') {
        // Todo lo que el atacante logró, junto: un 2xx, el código gastado o la solicitud movida.
        $result['attacker_effects'] = $result['attacker_2xx'] + (int) ($result['code_after'] !== 'ACTIVE') + $result['request_changes'];
    } else {
        // Las veces que la compra quedó confirmada, por la evidencia que más diga: respuestas 200, aprobaciones
        // distintas, comprobantes o eventos de «autorizada».
        $result['confirmations'] = max($result['confirm_200'], $result['approval_ids'], $after['vouchers'], $after['authorized_events']);
    }
} finally {
    // La limpieza: todo lo que nombra a la solicitud creada, el PDF del comprobante y los dos tokens.
    $deleted = [];
    if ($userRequestId) {
        // El comprobante lo guarda FileStorageService en el disco s3 (en local, el S3 de mentira de la Mac).
        foreach (DB::table('request_vouchers')->where('user_request_id', $userRequestId)->pluck('storage_key') as $key) {
            try {
                if (Storage::disk('s3')->delete($key)) {
                    $deleted['voucher_pdf'] = ($deleted['voucher_pdf'] ?? 0) + 1;
                }
            } catch (Throwable) {
                // el archivo puede no haberse escrito
            }
        }
        // MySQL 8 devuelve las columnas de information_schema en mayúsculas: el alias las fija.
        $tables = array_map(fn ($row) => (string) $row->t, DB::select(
            "SELECT c.TABLE_NAME AS t FROM information_schema.columns c
             JOIN information_schema.tables x ON x.TABLE_SCHEMA = c.TABLE_SCHEMA AND x.TABLE_NAME = c.TABLE_NAME AND x.TABLE_TYPE = 'BASE TABLE'
             WHERE c.TABLE_SCHEMA = DATABASE() AND c.COLUMN_NAME = 'user_request_id' AND c.TABLE_NAME <> 'user_requests'"
        ));
        if ($tables === []) {
            throw new RuntimeException('no encontré las tablas que nombran a la solicitud: no borro la solicitud para no dejar huérfanas');
        }
        // Varias vueltas: una tabla hija de otra hija falla hasta que se borra la suya.
        for ($pass = 0; $pass < 3 && $tables !== []; $pass++) {
            foreach ($tables as $i => $table) {
                try {
                    $n = DB::table($table)->where('user_request_id', $userRequestId)->delete();
                    if ($n > 0) {
                        $deleted[$table] = $n;
                    }
                    unset($tables[$i]);
                } catch (Throwable) {
                    // se reintenta en la vuelta siguiente
                }
            }
        }
        $deleted['user_requests'] = DB::table('user_requests')->where('id', $userRequestId)->delete();
    }
    if ($tokens !== []) {
        $deleted['personal_access_tokens'] = DB::table('personal_access_tokens')->whereIn('id', array_column($tokens, 'id'))->delete();
    }
    foreach ($deleted as $table => $n) {
        $result['cleanup_' . $table] = $n;
    }
}

return $result;
