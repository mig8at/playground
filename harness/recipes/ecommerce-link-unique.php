<?php

/**
 * ¿Puede un pedido de tienda quedar enlazado dos veces con la misma solicitud?
 *
 * `user_requests_by_ecommerce_request` es el historial de qué solicitud tuvo cada pedido. Sólo un `updateOrCreate` en
 * el código evita repetir el par (pedido, solicitud); la tabla no tiene restricción única. Adentro de una transacción
 * que se deshace siempre, inserta otra vez un par que ya existe.
 *
 * Escribe y lo deshace.
 *
 * @repo legacy-backend
 * @writes
 */

use Illuminate\Support\Facades\DB;

$row = DB::table('user_requests_by_ecommerce_request')->orderByDesc('id')->first();
if (! $row) {
    throw new RuntimeException('no hay pedidos de tienda enlazados en la base local');
}
DB::beginTransaction();
try {
    DB::table('user_requests_by_ecommerce_request')->insert([
        'ecommerce_request_id' => $row->ecommerce_request_id,
        'user_request_id' => $row->user_request_id,
        'created_at' => now(),
        'updated_at' => now(),
    ]);
    $allowed = 1;
} catch (\Illuminate\Database\QueryException $e) {
    $allowed = 0;
} finally {
    DB::rollBack();
}

return [
    'duplicate_allowed' => $allowed,
    'rows_for_pair' => DB::table('user_requests_by_ecommerce_request')
        ->where('ecommerce_request_id', $row->ecommerce_request_id)->where('user_request_id', $row->user_request_id)->count(),
];
