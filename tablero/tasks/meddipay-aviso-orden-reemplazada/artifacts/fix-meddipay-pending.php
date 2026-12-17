<?php
// Aprobaciones de Meddipay que el aviso no pudo aplicar porque el cliente volvió a elegir la entidad y la orden
// aprobada quedó reemplazada (el mismo caso de la 662918). Medido en producción el 2026-12-17: desde octubre quedan
// DOS sin aplicar, la 601698 y la 631017. La 662148 no va: su crédito de Meddipay (31777713) ya está en la 662283.
//
// Se corre como archivo en legacy-application en producción, desde la raíz del proyecto:
//   php artisan tinker fix-meddipay-pending.php            sólo revisa cada caso y dice qué haría
//   APPLY=1 php artisan tinker fix-meddipay-pending.php    aplica
//
// Hace con cada una lo mismo que el aviso con un «Aprobado»: transacción y solicitud, con la fecha de desembolso real
// (la del aviso de Meddipay, no la de hoy), y la entidad desembolsadora en el perfilamiento. Ninguna viene de una
// tienda en línea, así que no hay aviso a la tienda. El voucher va aparte (SEND_VOUCHER=1): le llega al cliente un mes
// después. Si un caso no está como se espera, no lo toca y sigue con el siguiente.

$apply       = getenv('APPLY') === '1';        // sin APPLY=1 sólo revisa
$sendVoucher = getenv('SEND_VOUCHER') === '1'; // con SEND_VOUCHER=1 además le manda el voucher al cliente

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

    try {
        (new \App\Http\Controllers\Customer\ProfilingReviewController())->updateDisbursedLender($ur, $meddipayId);
        echo "  entidad desembolsadora guardada en el perfilamiento.\n";
    } catch (\Throwable $e) {
        echo "  ⚠ perfilamiento: {$e->getMessage()}\n";
    }

    if ($sendVoucher) {
        try {
            (new \App\Http\Controllers\Customer\VoucherController())->generateVoucher($ur);
            echo "  voucher generado y enviado.\n";
        } catch (\Throwable $e) {
            echo "  ⚠ voucher: {$e->getMessage()}\n";
        }
    }
}
