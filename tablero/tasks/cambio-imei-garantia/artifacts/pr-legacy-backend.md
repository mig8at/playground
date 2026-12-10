CORE-654: cambio de IMEI por garantía desde el backoffice

## Qué cambia y por qué

Cuando la tienda le cambia el celular a un cliente por garantía, el crédito CreditopX tiene que pasar al equipo nuevo sin quedar desprotegido. Hoy eso se hace a mano. Este PR deja al backoffice hacerlo entero, desde la ficha del comercio.

1. **Pedir el cambio** (`POST …/devices/{userRequest}/swap`):
   - valida el IMEI nuevo: 15 dígitos, dígito de control (Luhn), distinto del actual y no usado por otro crédito vivo;
   - le manda un código al titular por WhatsApp y SMS;
   - el código se guarda con hash, vence a los 10 minutos y admite 3 intentos.
2. **Confirmar con el código** (`POST …/device-swaps/{swap}/confirm`). Corre los pasos contra la plataforma de bloqueo, por el gateway de comercios y con la tenant del comercio. Lo irreversible va al final:
   1. consulta el equipo actual;
   2. registra el nuevo y lo consulta;
   3. si el actual estaba bloqueado (mora), bloquea el nuevo y desbloquea el actual;
   4. en una transacción, el crédito pasa al IMEI nuevo, se actualiza el bloqueo de cada equipo y queda el historial;
   5. libera el equipo actual.
3. **Si algo falla antes de guardar**, se deshace lo hecho en la plataforma, en orden: volver a bloquear el actual, desbloquear el nuevo y liberarlo.
   - El teléfono aplica un bloqueo o un desbloqueo recién cuando se conecta, y mientras tanto la plataforma rechaza otra orden sobre ese equipo.
   - Lo que no se puede deshacer en el momento queda en `undo_pending` con lo que falta.
4. **Si falla sólo liberar el anterior**, el crédito ya quedó bien (con el equipo nuevo) y el cambio queda en `release_pending`.
5. **Reintento automático**: `device-swaps:retry` corre cada 10 minutos y reintenta `release_pending` y `undo_pending`.
   - Después de `backoffice.device_swaps.max_retries` intentos (144 por defecto, un día; `DEVICE_SWAP_MAX_RETRIES`) pasa a `needs_attention`.
   - También se puede reintentar a mano (`retry-release`, `retry-undo`).
6. **Lo que no puede quedar trabado:**
   - confirmar toma un candado por crédito y pasa a `processing` sólo si la fila sigue esperando el código;
   - un código vencido no impide pedir otro, pero un cambio con algo pendiente o a medias sí;
   - si el proceso se corta a mitad (un despliegue, un timeout), el comando lo cierra: con la base ya en el equipo nuevo pasa a liberar el anterior; antes de eso, queda para revisar con los pasos guardados.
7. **Historial** (`device_swaps`): quién pidió y quién confirmó, el código enviado y su resultado, y cada paso con la respuesta de la plataforma.

Lecturas para la pantalla:
- `GET …/devices`: créditos con equipo del comercio, con búsqueda por celular, IMEI o solicitud;
- `GET …/devices/{userRequest}`: el crédito con su estado en la plataforma (bloqueado, desbloqueado o con una orden pendiente);
- `GET …/device-swaps` y `GET …/device-swaps/{swap}`: el historial y un cambio con sus pasos, que la pantalla lee mientras corre.

## Qué se tocó

- `app/Models/DeviceSwap.php`
- `database/migrations/2026_12_02_120000_create_device_swaps_table.php`
- `Modules/Backoffice/App/Services/DeviceSwapService.php`
- `Modules/Backoffice/App/Http/Controllers/DeviceSwapsController.php`
- `Modules/Backoffice/App/Exceptions/DeviceSwapException.php`
- `Modules/Backoffice/routes/backoffice.php`
- `Modules/Backoffice/App/Console/RetryDeviceSwapsCommand.php`
- `Modules/Backoffice/App/Providers/BackofficeServiceProvider.php`
- `app/Console/Kernel.php`
- `config/backoffice.php`
- `app/Services/DeviceLockingApiClient.php`: `enrollDevice`, que registra un equipo sin escribir en la base.
- Tests: `Modules/Backoffice/tests/Feature/DeviceSwapServiceTest.php`, `Modules/Backoffice/tests/Unit/DeviceSwapImeiTest.php`.

## Cómo se comprobó

- **Tests:** 36, con 155 aserciones, corridos sólo esos dos archivos.
  - No usan `RefreshDatabase`.
  - ⚠ Borran y recrean, con sólo las columnas que usa el servicio, las tablas que tocan (`users`, `user_requests`, `allieds`, `device_locks`…) en la base de pruebas. Dependen de que la guarda de `tests/CreatesApplication.php` corte si el host no es local o la base no es `testing`.
  - Simulan la plataforma con estado y cada operación puede fallar.
  - Simulan también la espera del teléfono: un bloqueo o desbloqueo queda pendiente hasta que el equipo «se conecta», y mientras tanto se rechaza otra orden.
  - Cubren el orden de los pasos, cada compensación, el rechazo 422 al liberar, el código equivocado o vencido, la tenant del comercio en cada llamada y el reintento hasta completar o hasta el tope.
  - Cubren también lo que no debe dejar el crédito trabado ni correr dos veces: dos confirmaciones del mismo cambio, un código vencido, un cambio con algo pendiente, la plataforma que no contesta al confirmar, un registro que da error pero quedó hecho y un proceso cortado a mitad.
- **En local:** la ficha del comercio contra el gateway de comercios real y un simulador de la plataforma de bloqueo con esa espera del teléfono.
  - Sin mora: 7 pasos y cambio completo.
  - Falla al registrar el nuevo: corta en ese paso sin tocar nada (502 del gateway).
  - Mora: la liberación del anterior queda pendiente hasta que el teléfono aplica el desbloqueo; el comando la completa.
  - Falla al desbloquear el anterior: queda `undo_pending` y se completa en dos reintentos, a medida que el teléfono nuevo aplica cada orden; el anterior queda bloqueado como estaba.

## Antes de usarlo fuera de local

- **La migración** crea `device_swaps` y no toca tablas existentes.
- **El API gateway y los permisos:** las ocho rutas tienen que publicarse detrás del autorizador del backoffice, con un permiso nuevo. Va aparte, en sus repos.
- **Contra la plataforma real falta probar** liberar un equipo bloqueado y volver a registrar uno liberado, con un equipo de prueba.
- **Sin confirmar con producto:** la regla de qué crédito es elegible y la plantilla de WhatsApp con el texto del cambio. Hoy por WhatsApp sale la plantilla de autenticación y el texto va por SMS.
