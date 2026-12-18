<?php
// Aprobaciones de Meddipay que el aviso no pudo aplicar porque el cliente volvió a elegir la entidad y la orden
// aprobada quedó reemplazada (el mismo caso de la 662918). Medido en producción el 2026-12-17: desde octubre quedan
// DOS sin aplicar, la 601698 y la 631017. La 662148 no va: su crédito de Meddipay (31777713) ya está en la 662283.
//
// Se corre como archivo en legacy-application en producción, desde la raíz del proyecto:
//   php artisan tinker fix-meddipay-pending.php            sólo revisa cada caso y dice qué haría
//   APPLY=1 php artisan tinker fix-meddipay-pending.php    aplica
//
// Hace con cada una todo lo que hace el aviso de Meddipay con un «Aprobado» (Api/MeddipayController::webhook), menos
// avisarle al cliente, porque son de octubre y noviembre:
//   - la transacción queda con la orden aprobada y en «Aprobado»; la solicitud, en 11 con el monto, las cuotas y el
//     crédito de Meddipay, y con la fecha de desembolso real (la del aviso, no la de hoy);
//   - el voucher se genera y queda guardado, SIN mandarlo: ni WhatsApp ni correo al cliente, ni al asesor;
//   - la entidad desembolsadora queda en el perfilamiento;
//   - los avisos en vivo a la pantalla del cliente (TransactionUpdate, LenderConfirmed), que no le llegan a nadie
//     porque nadie tiene abierta esa pantalla;
//   - el registro «Final transacción de Meddipay» en logs, marcado como aplicado a mano;
//   - el aviso a la tienda, si la solicitud viniera de una tienda en línea (ninguna de las dos viene).
// Si un caso no está como se espera, no lo toca y sigue con el siguiente.

$apply = getenv('APPLY') === '1'; // sin APPLY=1 sólo revisa

$meddipayId = 39;
$approvedId = 45; // lender_transaction_statuses «Aprobado» de Meddipay

$cases = [
    [
        'request'        => 601698, // Ramguiflex
        'tx'             => 236877,
        'current_order'  => '23F34184-4431-43EB-B5D0-6208B5CDD9F0', // la que quedó guardada al volver a elegir
        'approved_order' => 'E5283B9D-DA8B-4A2B-8E7A-DF04A7F2AA10', // la que Meddipay aprobó
        'request_number' => '74544197',
        'amount'         => 2960000,
        'installments'   => 24,
        'approved_at'    => '2026-10-23 16:32:20',
    ],
    [
        'request'        => 631017, // godentist
        'tx'             => 239108,
        'current_order'  => 'D47305B9-5D20-4F86-A18A-73E887CB6B43',
        'approved_order' => 'E4C46C21-75F8-4847-9B65-CB237C8C5BB9',
        'request_number' => '22148785',
        'amount'         => 2000000,
        'installments'   => 12,
        'approved_at'    => '2026-11-18 10:51:40',
    ],
];

foreach ($cases as $c) {
    $id = $c['request'];

    try {
        $ur = \Illuminate\Support\Facades\DB::transaction(function () use ($c, $meddipayId, $approvedId, $apply) {
            $tx = \App\Models\LenderTransaction::lockForUpdate()->findOrFail($c['tx']);
            $ur = \App\Models\UserRequest::lockForUpdate()->findOrFail($c['request']);

            if ((int) $tx->user_request_id !== $c['request'] || (int) $tx->lender_id !== $meddipayId || strcasecmp($tx->order_id, $c['current_order']) !== 0) {
                throw new \RuntimeException("la transacción {$c['tx']} no es la esperada (solicitud {$tx->user_request_id}, entidad {$tx->lender_id}, orden {$tx->order_id})");
            }
            if ((int) $ur->user_request_status_id !== 3) {
                throw new \RuntimeException("ya no está en 3 (está en {$ur->user_request_status_id})");
            }
            if (\App\Models\LenderTransaction::where('lender_id', $meddipayId)->where('order_id', $c['approved_order'])->exists()) {
                throw new \RuntimeException("la orden {$c['approved_order']} ya está en otra transacción");
            }
            if (\App\Models\UserRequest::where('request_number', $c['request_number'])->exists()) {
                throw new \RuntimeException("el crédito {$c['request_number']} de Meddipay ya está en otra solicitud");
            }

            if (! $apply) {
                return null;
            }

            $tx->update(['order_id' => $c['approved_order'], 'status_id' => $approvedId]);
            // disbursed_at explícito: el disparador de la base sólo lo llena si viene vacío, y con eso quedaría hoy.
            // forceFill porque el modelo no lo tiene en $fillable y update() lo descartaría sin avisar.
            $ur->forceFill([
                'user_request_status_id' => 11,
                'final_amount'           => $c['amount'],
                'fee_number'             => $c['installments'],
                'request_number'         => $c['request_number'],
                'disbursed_at'           => $c['approved_at'],
            ])->save();

            return $ur->fresh();
        });
    } catch (\Throwable $e) {
        echo "✗ {$id}: {$e->getMessage()}. No se cambió nada.\n";
        continue;
    }

    if (! $apply) {
        echo "✓ {$id}: está como se espera. Con APPLY=1 pasa a 11 con el crédito {$c['request_number']} de Meddipay, desembolsado el {$c['approved_at']}.\n";
        continue;
    }

    echo "✓ {$id}: en {$ur->user_request_status_id}, crédito {$ur->request_number}, desembolso {$ur->disbursed_at}.\n";

    $tx = \App\Models\LenderTransaction::findOrFail($c['tx']);

    // Lo mismo que el aviso después de guardar. Cada paso va aparte: si uno falla, la solicitud ya quedó bien y los
    // demás se intentan igual.
    $steps = [
        'voucher generado y guardado, sin mandarlo' => function () use ($ur) {
            return (new \App\Http\Controllers\Customer\VoucherController())->generateVoucher($ur, notify: false);
        },
        'entidad desembolsadora en el perfilamiento' => function () use ($ur, $meddipayId) {
            (new \App\Http\Controllers\Customer\ProfilingReviewController())->updateDisbursedLender($ur, $meddipayId);
        },
        'aviso en vivo de la transacción' => function () use ($tx) {
            \App\Events\Lenders\Meddipay\TransactionUpdate::dispatch($tx);
        },
        'aviso en vivo de desembolso' => function () use ($ur) {
            event(new \App\Events\LenderConfirmed(
                userRequestId: $ur->id,
                title: '¡Desembolso exitoso!',
                message: '¡Gracias por elegir Meddipay! Estamos aquí para apoyarte en cada paso y ayudarte a alcanzar tus metas. Valor desembolsado al cliente: $' . number_format((float) $ur->final_amount, 0, ',', '.') . '.',
                buttonText: 'Entendido',
                userRequestStatusId: $ur->user_request_status_id,
            ));
        },
        'registro en logs' => function () use ($ur, $tx, $c) {
            \App\Models\Log::create([
                'user_id'         => $ur->user_id,
                'user_request_id' => $ur->id,
                'controller'      => 'App\\Http\\Controllers\\Api\\MeddipayController',
                'method'          => 'fix-meddipay-pending',
                'name'            => 'manual',
                'description'     => 'Final transacción de Meddipay (aplicado a mano: orden reemplazada)',
                'headers'         => json_encode([]),
                'request'         => json_encode([
                    'order_id'       => $c['approved_order'],
                    'request_number' => $c['request_number'],
                    'status'         => 'Aprobado',
                    'amount'         => $c['amount'],
                    'installments'   => $c['installments'],
                    'approved_at'    => $c['approved_at'],
                ]),
                'response'        => json_encode($tx),
            ]);
        },
        'tienda en línea' => function () use ($ur) {
            $ecommerce = \App\Models\UserRequestsByEcommerceRequest::where('user_request_id', $ur->id)->first();
            if (! $ecommerce) {
                return 'no viene de una tienda';
            }
            $status = \App\Models\WoocommerceStatus::where('creditop_status_id', $ur->user_request_status_id)->firstOrFail()->woocommerce_status;
            (new \App\Http\Controllers\Customer\WoocommerceController())->process($status, $ur->final_amount, $ecommerce->ecommerceRequest, $ur->id);
            return 'avisada';
        },
    ];

    foreach ($steps as $name => $step) {
        try {
            $out = $step();
            echo "  {$name}" . (is_string($out) ? ": {$out}" : '') . ".\n";
        } catch (\Throwable $e) {
            echo "  ⚠ {$name}: {$e->getMessage()}\n";
        }
    }
}
