<?php

/**
 * ¿Pueden dos comercios, o dos puntos de venta, quedar con el mismo hash?
 *
 * El hash es lo que va en el enlace del comercio, y el backend resuelve por hash con `->first()`: dos iguales mandan los
 * clientes del segundo al primero. Los dos monolitos lo arman con `crc32(date('Y-m-d H:i:s'))`, así que dos altas en el
 * mismo segundo dan el mismo. Adentro de una transacción que se deshace siempre, intenta darle a un comercio el hash de
 * otro, y lo mismo a un punto de venta. De control, cuenta cuántos repetidos ya hay en la base.
 *
 * Escribe y lo deshace.
 *
 * @repo legacy-backend
 * @writes
 */

use Illuminate\Support\Facades\DB;

$try = function (string $table): array {
    $rows = DB::table($table)->whereNotNull('hash')->orderByDesc('id')->limit(2)->get(['id', 'hash']);
    if ($rows->count() < 2) {
        throw new RuntimeException("no hay dos filas con hash en {$table}");
    }
    DB::beginTransaction();
    try {
        DB::table($table)->where('id', $rows[1]->id)->update(['hash' => $rows[0]->hash]);
        $allowed = 1;
    } catch (\Illuminate\Database\QueryException $e) {
        $allowed = 0;
    } finally {
        DB::rollBack();
    }
    $dup = DB::table($table)->whereNotNull('hash')->count() - DB::table($table)->whereNotNull('hash')->distinct()->count('hash');
    return [$allowed, $dup];
};

[$merchantAllowed, $merchantDup] = $try('allieds');
[$branchAllowed, $branchDup] = $try('allied_branches');

return [
    'merchant_duplicate_allowed' => $merchantAllowed,
    'merchant_duplicates_now' => $merchantDup,
    'branch_duplicate_allowed' => $branchAllowed,
    'branch_duplicates_now' => $branchDup,
];
