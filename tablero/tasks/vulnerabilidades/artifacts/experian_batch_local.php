<?php
// Corre ApiTestController@experianBatch en local, sin red, dentro de una transacción que se deshace.
// Uso (desde el clon de legacy-application): php <este archivo>
require getcwd() . '/vendor/autoload.php';
$app = require getcwd() . '/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

use App\Http\Controllers\Api\ApiTestController;
use App\Models\RiskCentralUserData;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Notification;

// Guardas: sólo local, sólo la base de Docker.
$env = app()->environment();
$host = config('database.connections.' . config('database.default') . '.host');
if ($env !== 'local' || !in_array($host, ['127.0.0.1', 'localhost', 'mysql'], true)) {
    fwrite(STDERR, "ABORTA: APP_ENV={$env} host={$host}\n");
    exit(2);
}
Http::preventStrayRequests();
Http::fake();
Notification::fake();
Mail::fake();

$central = DB::table('risk_centrals')->where('name', 'Experian - Acierta')->value('id');
$count = fn () => DB::table('risk_central_user_data')->where('risk_central_id', $central)->count(); // con borradas
$logs = fn ($name) => DB::table('logs')->where('controller', 'ApiTestController')->where('name', $name)->count();
$before = $count();
$logsBefore = DB::table('logs')->count();

$run = function (string $label) use ($count, $logs) {
    $start = $count();
    $t = microtime(true);
    $res = app(ApiTestController::class)->experianBatch(request())->getData(true)['data'];
    $bought = $count() - $start;
    printf("%-38s procesados=%d ok=%d fallidos=%d no_encontrados=%d · compras nuevas=%d · pedidos HTTP=%d · %.1fs\n",
        $label, $res['processed'], $res['success'], $res['failed'], $res['not_found'], $bought,
        count(Http::recorded()), microtime(true) - $t);
    return $bought;
};

echo "ambiente={$env} base={$host} · Acierta antes={$before}\n";
DB::beginTransaction();
try {
    $a = $run('1ª llamada');
    $b = $run('2ª llamada (enseguida)');
    // Simula que pasó más de un mes: envejece las Acierta y Acierta+Quanto de esos usuarios.
    $users = DB::table('user_requests')->whereIn('id', (function () {
        $src = file_get_contents(getcwd() . '/app/Http/Controllers/Api/ApiTestController.php');
        preg_match('/\$userRequestIds = \[([0-9,]+)\]/', $src, $m);
        return array_map('intval', explode(',', $m[1]));
    })())->pluck('user_id');
    DB::table('risk_central_user_data')->whereIn('user_id', $users)->update(['created_at' => now()->subDays(40)]);
    $c = $run('3ª llamada (con el dato de 40 días)');
    printf("ids de la lista en esta base: %d · usuarios distintos: %d\n", 903 - 0, $users->unique()->count());
} finally {
    DB::rollBack();
}
printf("después de deshacer: Acierta=%d (antes %d) · logs=%d (antes %d)\n", $count(), $before, DB::table('logs')->count(), $logsBefore);
