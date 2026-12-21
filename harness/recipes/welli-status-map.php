<?php

/**
 * ¿A qué estado lleva legacy-backend cada aviso de Welli, en especial «pendiente_desembolso»?
 *
 * El mapa vive en `App\Actions\Lenders\Welli::STATUS_MAP`. legacy-application lleva «pendiente_desembolso» a 28
 * (Pendiente desembolso); legacy-backend, a 11 (Autorizada), con un TODO de paridad: marca como desembolsado un crédito
 * que todavía no lo está y llena `final_amount`. Sólo lee.
 *
 * @repo legacy-backend
 */

$welli = app(\App\Actions\Lenders\Welli::class);

return [
    'pendiente_desembolso' => $welli->getStatusId('pendiente_desembolso'),
    'desembolsado' => $welli->getStatusId('desembolsado'),
    'fulfilled' => $welli->getStatusId('fulfilled'),
];
