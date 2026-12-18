# Plataforma de bloqueo de equipos: de legacy-backend a Trustonic

Explica la capa que está debajo del bloqueo por mora y del registro del IMEI. Cuando `legacy-backend` le pide algo a
un equipo financiado (registrarlo, consultarlo, bloquearlo, desbloquearlo o liberarlo), la orden recorre esta cadena:

1. `legacy-backend`;
2. `merchant-gateways`, el servicio en Go que hace de capa anticorrupción;
3. la API de la plataforma de bloqueo (LB One);
4. Trustonic.

El tema cubre:
- cómo viaja la tenant de cada comercio;
- qué operaciones expone el gateway;
- qué estados devuelve;
- cómo se traducen los errores;
- qué no tiene vuelta atrás.

Describe el código de `main`. Qué URL de la plataforma usa un ambiente desplegado y qué tenants carga su secreto es
configuración del ambiente, y este tema no la acredita. Cuándo se bloquea y se desbloquea por mora está en
`device-locking`; el registro del IMEI en la originación, en `device-imei-validation`.

El cambio de equipo por garantía desde el backoffice (CORE-654) agrega a `legacy-backend` un `enrollDevice` en el
cliente y la tabla `device_swaps`. Al 2026-12-03 está en `qa` y `lab`, no en `main`: vive en la tarea
`cambio-imei-garantia` hasta que se mergee.

## La cadena y quién llama

`legacy-backend` llega al gateway por `config('services.merchant_gateways.host')`, que sale de la variable
`MERCHANT_GATEWAYS_HOST`. El timeout es `MERCHANT_GATEWAYS_TIMEOUT` (30 s por defecto). Hay tres clientes, y los tres
apuntan a ese mismo host:

- `app/Services/DeviceLockingApiClient.php`, del motor legacy, de los comandos diarios y del cambio de equipo por
  garantía. Bloquea, consulta el lote, consulta el estado, desbloquea, registra un equipo (`enrollDevice`, que sólo
  llama a la plataforma y no escribe en la base) y libera (`releaseDevices`, con un `reason` opcional).
- `Modules/DeviceLockingV1/App/Http/Clients/DeviceLockingClient.php`, del motor V1. Bloquea, consulta y desbloquea.
- `Modules/Partner/App/Services/AlliedProductService.php`, que en la originación registra el equipo
  (`POST /device-locking/devices/enroll`) y después consulta su estado, y en la misma llamada escribe
  `user_request_products`. También atiende los endpoints manuales `/api/partners/*`.

`DeviceLockingApiClient` manda `Authorization: Bearer` con `MERCHANT_GATEWAYS_API_KEY` sólo si existe. En `main` el
gateway no lo valida: el único middleware de sus rutas (`/api/v1/device-locking`) es el de la tenant. Quien llega al
servicio con una tenant válida opera sobre esa tenant.

## La tenant de cada comercio

Cada comercio tiene su tenant de Trustonic en `allieds.trustonic_tenant_key`. Viaja en el header `X-Lb-Tenant-Id` de
**cada** pedido.

- El cliente V1 arma ese header por pedido y no lo deja fijo en el cliente base: un `PendingRequest` reutilizado
  acumula los valores y el gateway recibe una lista.
- En el gateway, `NewTenantMiddleware` responde 400 «X-Lb-Tenant-Id header is required» si el header falta, y si no
  pone la tenant en el contexto.
- Con esa tenant, `AWSSecretsProvider` busca la API key en un secreto de Secrets Manager (`lbonetest.secret_id`), que
  es un mapa de tenant a llave y se guarda en memoria. Una tenant que no está en el mapa da `ErrInvalidTenant`, que
  llega a `legacy-backend` como 400 «Invalid tenant».
- `TokenManager` cambia esa llave por un token de la plataforma y lo guarda **por tenant**. Lo renueva 5 minutos
  antes de que venza. Si la plataforma contesta 401, el cliente lo descarta y ese pedido falla sin
  reintentarse; el siguiente pide un token nuevo.

Desde el backoffice, la tenant se edita en la sección «extras» del comercio (`trustonicTenantKey` en
`MerchantsController`). La tarjeta «Trustonic» de `MerchantSectionsService` la muestra completa.

## Las operaciones del gateway

`module.go` registra estas rutas bajo `/api/v1/device-locking`. Cada una llama a un endpoint de la plataforma
(`lbonetest_client.go`):

| gateway | plataforma | para qué |
|---|---|---|
| `POST /devices/enroll` | `POST /integration/api/v2/device/upload` | registrar (subir) un equipo a la tenant |
| `GET /devices/status?deviceIds=` | `POST /integration/api/v2/query/devices` | estado de registro y de bloqueo, modelo, último contacto y transición |
| `POST /devices/lock` | `POST /integration/api/v2/device/lock` | bloquear con título y mensaje |
| `POST /devices/unlock` | `POST /integration/api/v2/device/unlock` | desbloquear |
| `POST /devices/pin-unlock` | `POST /integration/api/v2/device/pinunlock` | generar un PIN de desbloqueo |
| `POST /devices/notify` | `POST /integration/api/v2/device/notify` | mandar una notificación al equipo |
| `PUT /devices/release` | `PUT /integration/api/v2/device/release` | liberar el equipo de la plataforma |
| `GET /batch/:batchId` | `GET /integration/api/v2/query/batchAction` | estado de un lote asíncrono |

El URL base de la plataforma sale de `lbonetest.api.base_url`. El ejemplo de configuración pone el dominio real y
30 s de timeout. El valor desplegado no está en el repo.

## Cuándo se llama cada operación en la vida del crédito

En `main`, `legacy-backend` llama a las operaciones del gateway en cuatro momentos: la compra, la vida del crédito, el
admin y el cambio de equipo por garantía. El gateway tiene `POST /devices/notify`, pero ningún cliente de `legacy-backend`
lo llama.

**En la compra**, al cargar el IMEI después de la autorización:
- la ruta es `POST api/loans/requests/device/register` (`Modules/Loans/routes/api.php`), y
  `DeviceController::registerDevice` llama a `AlliedProductService::enroll`;
- `enroll` **registra** el equipo y enseguida **consulta** su estado para leer `marketName` y `model`;
- con esos dos datos busca o crea el producto (`Product::forDevice`) y le asigna el IMEI a la solicitud;
- después `POST …/device/{user_request_id}/disburse` desembolsa: SmartPay con `disburseImeiRequest`, los demás con
  `authorize`. El desembolso no le habla a la plataforma.

**Durante el crédito**, por el scheduler (`app/Console/Kernel.php`), una vez al día:

| hora | comando | operación |
|---|---|---|
| 03:00 | `app:sync-device-locks` | **consultar**, para alinear `device_locks` con la plataforma |
| 04:00 | `app:lock-devices-past-due`, o el tick del motor V1 (uno solo de los dos, `DeviceLockingEngine::isV1`) | **bloquear** los créditos en mora |
| 05:00 | `app:unlock-devices-paid` | **desbloquear** los que se pusieron al día |
| 06:00 | `app:unroll-devices-paid` | **liberar** los créditos pagados por completo |

Bloquear y liberar pueden volver como lote. `PollDeviceLockBatchJob` y `PollDeviceReleaseBatchJob` lo **consultan**
(`GET /batch/:batchId`) hasta 6 veces, cada 5 minutos. Cuándo entra un crédito en mora y cuándo se libera está en
`device-locking`.

**Desde el admin**, `Modules/Partner/routes/api.php` expone `/lock-device`, `/unlock-device`, `/unlock-pin-device` y
`/get-device-status`, que van a las mismas funciones de `AlliedProductService`. Antes de hablar con el gateway,
`lockDevice` consulta la gracia de bloqueo de DeviceLockingV1 (`CheckManualLockGraceService`): con una gracia vigente
devuelve `LOCK_GRACE_ACTIVE` y, si no puede verificarla, `LOCK_GRACE_UNVERIFIED`; en ambos casos el bloqueo no sale.
Desbloquear con PIN sólo se pide desde ahí: es para el cliente cuyo teléfono no tiene datos.

**En el cambio de equipo por garantía**, desde backoffice (`DeviceSwapsController`, rutas `…/devices` y
`…/device-swaps` bajo `/merchants/{merchant}`): se usa `DeviceLockingApiClient::enrollDevice` (registra el IMEI nuevo
sin tocar la base, a diferencia de `AlliedProductService::enroll`) y `releaseDevices` con un `reason` opcional, que la
plataforma pide en algunos estados (por ejemplo `SOLD_FOR_CASH` para un equipo en Ready For Use). Lo que queda pendiente
en la plataforma lo reintenta el scheduler con `device-swaps:retry`, cada 10 minutos y sin solaparse.

## Los estados de un equipo

La consulta devuelve dos estados numéricos, que `response_mapper.go` traduce:

- **Registro** (`mapEnrollmentStatus`): 0 `COMPLETED`, 1 `PENDING`, 2 `FAILED`, 3 `RELEASED`. Cualquier otro valor
  cuenta como `FAILED`.
- **Bloqueo** (`mapLockStatus`): 0 `unlocked`, 1 `locked`, 2 `lock_pending`. Cualquier otro valor es `unknown`.

Junto a eso trae `StateInfo`, `TransitionState`, `TransitionQueue` (las órdenes en curso), `LastCheckIn` y
`LastChanged`, que el gateway pasa sin traducir.

⚠ **El estado del bloqueo se lee de `stateInfo`, no de `lockStatus`.** `mapLockStatus` traduce un entero que, si no
llega, cuenta como 0 (`helpers.Deref`), o sea `unlocked`. `legacy-backend` no usa `lockStatus` para decidir:
`DeviceProviderState` (`DeviceLockingV1`) toma `stateInfo` como el estado actual (`Locked` o `Active`), la última
entrada de `transitionQueue` como lo que el teléfono todavía no aplicó, y `transitionState` como lo que se pidió, que
no decide nada. Con la tenant de pruebas de lab, el 2026-12-03, la plataforma real devolvió `lockStatus` `unlocked` con
el teléfono bloqueado (`stateInfo` `Locked`): leer `lockStatus` da un equipo en mora como desbloqueado (medición de la
tarea `cambio-imei-garantia`, no una regla de la plataforma).

⚠ **Un IMEI que la plataforma no conoce vuelve como `COMPLETED`.** `mapEnrollmentStatus` recibe
`helpers.Deref(item.EnrollmentStatus)`, y si el campo no llega vale 0, o sea `COMPLETED`. Con la tenant de pruebas de
lab la plataforma devolvió 200 para IMEI nunca subidos, sin `createdAt`, `stateInfo` ni modelo: «no está» se nota sólo
porque falta todo eso (medición de la tarea `cambio-imei-garantia`). Quien lea `enrollmentStatus` solo lo da por
registrado.

Un equipo recién subido que nunca se conectó queda `Idle`, con «Ready For Use» en la `transitionQueue` y
`serviceDetails` en `INVENTORY` (misma medición).

En el dominio del gateway (`device.go`):
- un equipo se puede bloquear si está `COMPLETED` y `unlocked` o `unknown`;
- se puede desbloquear si está `COMPLETED` y `locked`;
- se puede liberar con sólo estar `COMPLETED`.

El caso de uso de liberación no vuelve a comprobar eso: pasa el pedido a la plataforma.

## Órdenes en curso y reintentos

Bloquear y desbloquear no siempre quedan aplicados en la respuesta. La plataforma puede dejar la orden en la cola de
transición del equipo:
- la `TransitionQueue` (con `Locked` o `Active`) muestra que hay una orden en curso; el `lock_pending` (2) de
  `mapLockStatus` depende de un `lockStatus` que la plataforma puede no mandar;
- un bloqueo puede volver como lote, que `legacy-backend` consulta después.

Mientras hay una orden en curso, la plataforma rechaza otra sobre el mismo equipo con `ASSIGNED_ACTION_INVALID`. El
gateway la traduce de dos formas:

- **Por el camino HTTP**, a 422 «Device is in state transition». `GatewayResultCode` lo llama
  `DEVICE_IN_STATE_TRANSITION` y lo trata como transitorio: se reintenta más tarde.
- **Por el camino por equipo** (los `results[]` de un 200), mezclado con `DEVICE_STATE_INVALID`, que es permanente,
  en un único `DEVICE_INVALID_STATE`. Por eso hay que reintentarlo.

Que la orden se aplique cuando el teléfono se conecta (`LastCheckIn`) es la lectura de estos campos. Contra la
plataforma real no se midió cuánto tarda.

## Cómo llegan los errores

El gateway nunca reenvía los códigos crudos de Trustonic. Llegan de dos formas:

1. **Por equipo**, en un 200: `results[]` con `success`. Si `success` es falso, trae el código del gateway; un éxito
   puede no traer código.
2. **Pedido entero**, con HTTP ≥ 400 y cuerpo `{"error": "<mensaje fijo en inglés>"}`, sin código. Lo arma
   `errorStatusMap` (`http_handler.go`) a partir de `error_mapper.go`.

| código de Trustonic | qué devuelve el gateway |
|---|---|
| `INVALID_TENANT`, tenant fuera del secreto | 400 «Invalid tenant» |
| `DEVICE_UID_NOT_VALID`, `DEVICE_UID_NOT_VALID_LUHN`, `IMEI1_BLANK`… | 400 «Invalid IMEI» |
| `DEVICE_UID_NOT_FOUND`, nunca se subió | 404 «Device not found» |
| `DEVICE_IS_ASSIGNED` | 409 «Device already enrolled» |
| `DEVICE_UID_DUPLICATE`, `DEVICE_UID_EXIST` | 409 «Device UID already exists» |
| `DEVICE_IS_IDLE_RELEASE_STATE` | 409 «Device already locked» |
| `DEVICE_UID_ARCHIVED`, liberado o archivado | 422 «Device not enrolled» |
| `DEVICE_IS_ALREADY_UNLOCKED` | 422 «Device not locked» |
| `ASSIGNED_ACTION_INVALID` | 422 «Device is in state transition» |
| `DEVICE_STATE_INVALID` | 422 «Device state is invalid» |
| `SMARTPHONE_HAS_TAC_ARCHIVED` · `TAC_NOT_EXIST` (el modelo no está en la base de la plataforma) | 422 «TAC has been archived» · «TAC not found in database» |
| `INTERNAL_ERROR` y lo que no conoce | 502 «External service error» |
| límite de pedidos | 429 «Rate limit exceeded» |

`legacy-backend` deshace esa traducción en un solo lugar, `GatewayResultCode`:
- `fromHttpError()` toma el par (status, mensaje) y lo vuelve un código;
- un par que no conoce queda como `gateway_http_<status>` y se trata como rechazo.

Si el gateway cambia un mensaje, ese mapa deja de reconocerlo sin avisar. El mock de pruebas de legacy
(`tests/mock-server/merchant-gateway.php`) copia ese archivo.

## Lo que no tiene vuelta atrás

**Liberar** (`PUT /devices/release`) saca al equipo del control de la tenant: deja de estar bloqueable. Después la
plataforma lo reporta archivado (`DEVICE_UID_ARCHIVED`, que llega como «Device not enrolled»). `legacy-backend` lo
usa al final del crédito: `app:unroll-devices-paid` libera los créditos pagados (ver `device-locking`).

En `main` ningún código vuelve a registrar un equipo liberado. Con la tenant de pruebas de lab, subir de nuevo un IMEI
liberado dio 409 «Device UID already exists». Cada prueba que libera gasta ese IMEI.

**Liberar tiene estados en que no se puede.** Lo siguiente se midió en lab (tarea `cambio-imei-garantia`); no es un
contrato publicado de la plataforma:
- **bloqueado**: 422. Hay que desbloquear antes;
- **con una orden en curso**: `DEVICE_INVALID_STATE`. Por ejemplo, justo después de un desbloqueo que el teléfono
  todavía no aplicó, o un equipo subido que nunca se conectó;
- **«Ready For Use»**: sólo se libera con el motivo `SOLD_FOR_CASH`.

Ese motivo viaja por el gateway: `ReleaseDevicesRequest` trae `deviceIds` y un `reason` opcional. El handler
(`ReleaseDevices`) lo pasa a `ReleaseDeviceUseCase.Execute` y éste a `ReleaseDevices` del cliente de la plataforma,
que lo pone tal cual en cada equipo de la lista (`dto.ReleaseItem.Reason`, armado en `request_mapper.go`). Sin `reason`
el campo no viaja (`omitempty`). En `legacy-backend`, `DeviceLockingApiClient::releaseDevices` acepta el motivo como
opcional: el cambio de equipo por garantía (`DeviceSwapService`) manda `SOLD_FOR_CASH` sólo cuando el equipo viejo está
en «Ready For Use», y la liberación de los créditos pagados (`DeviceUnrollJob`) no manda motivo (ver `device-locking`).

**Registrar** no se deshace con otra orden de registro. Un equipo ya subido da 409 si se lo vuelve a subir. Por eso
un reintento del registro en la originación choca con «Device UID already exists».

## Un servicio por cuenta de AWS

`infrastructure` define **un** `merchant-gateways-service` en la cuenta de desarrollo y uno en la de producción
(`environments/*/ecs-application`):

- el de desarrollo lee el secreto de tenants `dev/lbonetest/secrets`;
- el de producción lee `prod/lbonetest/secrets`.

No hay un gateway por rama: los backends de `develop`, `qa` y `lab`, que viven en la cuenta de desarrollo, comparten
ese servicio y su secreto. Si ese secreto apunta a la plataforma real, una orden desde cualquiera de esos ambientes
actúa sobre equipos de verdad: por ejemplo, liberar.
