<?php
// Solicitud 662918 (Pullman, tienda en línea): aplica la aprobación de Meddipay que el webhook no pudo aplicar.
// Se corre como archivo en legacy-application en producción, desde la raíz del proyecto:
//   php artisan tinker fix-662918.php
// (pegarlo en tinker lo desarma; en legacy-backend no existen las clases del aviso a la tienda). Hace lo mismo que el webhook con
// un «Aprobado»: transacción y solicitud, voucher, entidad desembolsadora y aviso «completed» a la tienda.
// Si algo no está como se espera, no cambia nada y dice por qué.

$urId          = 662918;
$txId          = 241761;
$meddipayId    = 39;
$approvedOrder = '3D368051-D3A2-461B-AACC-F92BD257E629'; // la orden que Meddipay aprobó y desembolsó
$currentOrder  = '6652AED7-5E8C-4E04-8558-DDC2D86849BB'; // la que quedó guardada al volver a elegir
$approvedId    = 45;                                     // lender_transaction_statuses «Aprobado» de Meddipay
$amount        = 1529000;
$installments  = 12;
$requestNumber = '74043067';                             // número de solicitud de Meddipay
$sideEffects   = true;                                   // false: sólo la base, sin voucher ni aviso a la tienda

$tx = \Illuminate\Support\Facades\DB::transaction(function () use ($urId, $txId, $meddipayId, $approvedOrder, $currentOrder, $approvedId, $amount, $installments, $requestNumber) {
    $tx = \App\Models\LenderTransaction::lockForUpdate()->findOrFail($txId);
    $ur = \App\Models\UserRequest::lockForUpdate()->findOrFail($urId);

    if ((int) $tx->user_request_id !== $urId || (int) $tx->lender_id !== $meddipayId || strcasecmp($tx->order_id, $currentOrder) !== 0) {
        throw new \RuntimeException("La transacción {$txId} no es la esperada: solicitud {$tx->user_request_id}, entidad {$tx->lender_id}, orden {$tx->order_id}. No se cambió nada.");
    }
    if ((int) $ur->user_request_status_id !== 3) {
        throw new \RuntimeException("La solicitud {$urId} ya no está en 3 (está en {$ur->user_request_status_id}). No se cambió nada.");
    }
    if (\App\Models\LenderTransaction::where('lender_id', $meddipayId)->where('order_id', $approvedOrder)->exists()) {
        throw new \RuntimeException("La orden {$approvedOrder} ya está en otra transacción. No se cambió nada.");
    }

    $tx->update(['order_id' => $approvedOrder, 'status_id' => $approvedId]);
    $ur->update([
        'user_request_status_id' => 11,
        'final_amount'           => $amount,
        'fee_number'             => $installments,
        'request_number'         => $requestNumber,
    ]);

    return $tx->fresh('userRequest');
});

echo "Base actualizada: solicitud {$tx->userRequest->id} en {$tx->userRequest->user_request_status_id}, orden {$tx->order_id}.\n";

if ($sideEffects) {
    $ur = $tx->userRequest;

    try {
        (new \App\Http\Controllers\Customer\VoucherController())->generateVoucher($ur);
        echo "Voucher generado y enviado.\n";
    } catch (\Throwable $e) {
        echo "⚠ Voucher: {$e->getMessage()}\n";
    }

    try {
        (new \App\Http\Controllers\Customer\ProfilingReviewController())->updateDisbursedLender($ur, $meddipayId);
        echo "Entidad desembolsadora guardada en el perfilamiento.\n";
    } catch (\Throwable $e) {
        echo "⚠ Perfilamiento: {$e->getMessage()}\n";
    }

    try {
        $link = \App\Models\UserRequestsByEcommerceRequest::where('user_request_id', $urId)->first();
        if ($link) {
            (new \App\Http\Controllers\Customer\WoocommerceController())->process('completed', $ur->final_amount, $link->ecommerceRequest, $urId);
            echo "Aviso «completed» enviado a la tienda (pedido {$link->ecommerceRequest->order_key}).\n";
        } else {
            echo "La solicitud no viene de una tienda en línea: no hay aviso que mandar.\n";
        }
    } catch (\Throwable $e) {
        echo "⚠ Aviso a la tienda: {$e->getMessage()}\n";
    }
}
