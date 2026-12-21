<?php

/**
 * ¿Está agendado el barrido que reversa los cobros de Nequi vencidos?
 *
 * El PRD de Nequi pide el reverso automático: si la venta no se confirma en la ventana (R-05), y ante un aprobado
 * sobre un cobro local vencido (R-04). El barrido existe (`nequi:reverse-expired`,
 * `App\Console\Commands\ReverseExpiredNequiIntentsCommand`); esto pregunta si el agendador de Laravel lo corre, con el
 * listado de verdad (`schedule:list`) y no leyendo el Kernel. Sólo lee.
 *
 * @repo legacy-backend
 */

use Illuminate\Support\Facades\Artisan;

$commands = array_keys(Artisan::all());
Artisan::call('schedule:list');
$schedule = Artisan::output();

return [
    // el control: el comando existe; si no, «no agendado» no diría nada
    'command_exists' => in_array('nequi:reverse-expired', $commands, true) ? 1 : 0,
    'scheduled' => str_contains($schedule, 'nequi:reverse-expired') ? 1 : 0,
    'scheduled_tasks' => substr_count($schedule, 'php artisan'),
];
