# Candado (`candado/`)

El laboratorio del bloqueo de equipos: para **entender** cómo responde la cadena legacy-backend → `merchant-gateways` →
LB One → Trustonic antes de tocar código (nació para CORE-654, el cambio de IMEI por garantía; tarea #147). Es la app
`candado` de Cockpit (`make candado`: interfaz :5272, API y LB One simulado :5273, gateway :5274). Tarea de la
herramienta: #148.

⚠ **Lo que muestra Candado no es evidencia de Trustonic.** Es el `merchant-gateways` REAL frente a una HIPÓTESIS de
cómo responde LB One. No hay documentación pública de Trustonic ni de LB One; lo que se sabe está en el gateway
(`openapi.yaml`, `infra/client/acl/*`) y lo que no se sabe es una perilla. Una hipótesis se confirma en qa (que le
habla al LB One real con tenants de prueba) o con quien maneje la cuenta, nunca acá.

## La vista simple (la que abre por defecto)

Un solo celular, para ver el cambio paso a paso (decisión de Miguel, 2026-12-02: «lo más simple posible; vamos
agregando uno a uno»). Izquierda: el celular (modelo, IMEI, estado, «Bloquear» / «Desbloquear» por el gateway, los IMEI
que tuvo) y **Paso a paso**: cada cambio de estado de sus IMEI en orden (vendido, bloquear, enrolar, desbloquear,
liberar…), con lo que respondió la plataforma o el código con que falló. Centro: cambiar el IMEI, con «Generar» (un IMEI
de prueba válido) y los pasos del cambio. Derecha: las hipótesis. Lo demás (créditos, qa, llamadas, mensajes, fallas)
está en **«Avanzado»**, en la barra de abajo; la elección se recuerda en el navegador.

- **El estado limpio es el de un celular recién vendido: enrolado y desbloqueado** (decisión de Miguel, 2026-12-02). Es el
  caso normal del cambio por garantía, sin ningún bloqueo. La mora es un caso aparte que se arma encima con «Bloquear».
- **Empezar de cero** (el ícono de reinicio del encabezado «Celular», o `bin/candado phone-reset`): el mismo celular
  (IMEI y tenant, guardados en `phoneStart`) vuelve enrolado y desbloqueado, y se borran los demás equipos, las llamadas,
  los mensajes y las fallas. Las hipótesis se quedan: son la condición de la prueba. `bin/candado phone <imei>` pone
  otro celular (`--locked` sólo por consola, para arrancar ya en mora).
- **«Con pausas, como en la realidad»** (casilla al lado de «Cambiar IMEI», encendida por defecto): el servidor espera
  1,5 s entre paso y paso del cambio (`stepDelayMs` del ensayo, máximo 5 s) y la interfaz lee el estado cada medio segundo
  mientras corre. Así los pasos aparecen de a uno con «Siguiente paso…», el panel del celular muestra el **equipo de
  reemplazo** a medida que se enrola y se bloquea, y el paso a paso suma cada cambio de estado con una animación (que se
  apaga si el sistema pide reducir el movimiento). Cada paso del ensayo queda en las llamadas con `ok` y `kind`.
- El celular es el que tiene el crédito: el servidor guarda el IMEI en foco y los que tuvo (`focus`, `lineage`). Cuando
  un cambio sale bien desde el celular, el foco pasa al IMEI nuevo. `POST /api/phone {imei, tenant, locked}` pone uno.
- El cambio de la vista simple usa el orden seguro con «bloquear el nuevo si el actual estaba bloqueado», **en el mismo
  orden que el backend** (bloquear el nuevo ANTES de desbloquear el viejo, desde el 2026-12-02).
- ⚠ **Lo que destapó ese orden** (medido el 2026-12-02, con la hipótesis 422 y una falla al desbloquear el viejo): deshacer
  intenta liberar el nuevo, que ya está BLOQUEADO, y la plataforma lo rechaza: el nuevo queda enrolado y bloqueado sin
  crédito. Candado lo marca «⚠ INCONSISTENTE»; el backend de la rama CORE-654 lo deja `needs_attention`. Arreglo
  propuesto: al deshacer, desbloquear el nuevo antes de liberarlo.

## Las tres piezas

- **El LB One simulado, con estado** (`server/main.go`, `/integration/api/v2/*`): las mismas rutas y cuerpos que usa el
  cliente del gateway (`lbonetest_client.go`): `authorization/token`, `device/upload`, `query/devices`,
  `device/lock|unlock|release|pinunlock|notify`. Cada IMEI tiene su ciclo (enrolado, bloqueado, liberado) y su tenant;
  el nombre del equipo sale del TAC (los 8 primeros dígitos). Dos tenants de prueba: `candado-tenant-a` y `-b`.
  El mock de la empresa, `Creditop-SAS/lbonetest-mockery-lambda`, no sirve para esto: responde éxito siempre.
- **El gateway real** (`gateway.sh`): corre el clon `~/Desktop/CREDITOP/github/merchant-gateways` con `APP_ENV=local`
  y la config por variables de entorno (no toca el repo). Con `local` el gateway busca las llaves de las tenants en
  Secrets Manager de `localhost:4566`, que es **ministack** (el contenedor de legacy-backend): el script deja ahí el
  secreto `local/candado/lbonetest` con credenciales AWS falsas, para que un perfil real de la shell nunca llegue al
  gateway. Sin ministack arriba, el gateway no arranca.
- **La herramienta** (`/api/*`, la interfaz y `bin/candado`): los equipos, las hipótesis, las fallas inyectadas, las
  llamadas, y **el ensayo del cambio de IMEI**, que le habla al GATEWAY (no al mock) con `X-Lb-Tenant-Id`, como lo haría
  legacy-backend.

## Las hipótesis (lo que Trustonic no documenta)

| perilla | valores | por defecto |
|---|---|---|
| `releaseLocked`: liberar un equipo bloqueado | `reject_request` (el pedido entero: HTTP 422, DEVICE_STATE_NOT_PERMIT_ACTION) · `reject` (equipo por equipo: HTTP 200 con `success: false`, DEVICE_NOT_ALLOWED_DEREGISTER) · `release_unlocked` · `release_still_locked` (queda bloqueado y nadie lo desbloquea) | `reject_request` |

**Por qué `reject_request` es el default (2026-12-02):** la colección de Postman del gateway documenta para `release` un 422
con `DEVICE_STATE_NOT_PERMIT_ACTION` (48), «Estado no permite acción». Es documentación, no una medición: la respuesta
real se confirma con un equipo de prueba. El gateway tiene dos caminos para un rechazo y la forma cambia: si LB One
rechaza el pedido entero, contesta 422 con `{error: "Device state does not permit this action"}` y SIN `resultCode`
(su `errorStatusMap`); si lo rechaza por equipo, 200 con `external_service_error`. Medido con Candado: el ensayo sin
desbloquear choca con el 422 y deshace; el orden seguro (desbloquear antes) no lo toca, y el backend del cambio de la
rama CORE-654 cerró `completed` con el equipo bloqueado.
| `reenroll`: volver a enrolar un IMEI liberado | `allow` · `reject` (DEVICE_UID_EXIST) | `allow` |

| `transitions`: cuándo aplica el teléfono un bloqueo o desbloqueo | `instant` · `delay` (a los 10 s) · `checkin` (cuando «el teléfono se conecta»: `bin/candado checkin <imei>` o el botón de la vista simple) | `instant` |

**Las transiciones (2026-12-02).** La plataforma acepta un bloqueo o desbloqueo, pero el teléfono lo aplica cuando se
conecta. Mientras tanto el equipo está «en transición» (`transitionState` / `transitionQueue` en la consulta; un bloqueo
pendiente sale `lockStatus` 2, que el gateway traduce `lock_pending`) y cualquier otra acción se rechaza con
`ASSIGNED_ACTION_INVALID`, que el gateway devuelve por equipo como `DEVICE_INVALID_STATE` — el resultado más común de
`device_locks` en producción (17.763 bloqueos fallidos, medido el 2026-12-02). La documentación del gateway no dice
cuánto tarda una transición: eso se mide con un equipo de prueba. Medido con Candado (`checkin`, viejo bloqueado):

- El ensayo y el backend de la rama CORE-654: liberar el viejo justo después de desbloquearlo choca
  (`DEVICE_INVALID_STATE`), el cambio queda `release_pending` con el crédito ya en el nuevo, y cuando el teléfono viejo se
  conecta el reintento (`retry-release`) lo completa.
- Deshacer, en cambio, hace todo seguido: liberar el nuevo recién bloqueado choca con su propia transición (y desbloquearlo
  antes, también). Deshacer tiene que poder quedar pendiente y reintentarse, como la liberación.

El ensayo sigue el mismo orden que el backend: la base pasa al nuevo antes de liberar el viejo, y si liberar falla el
ensayo dice «cambiado, falta liberar el anterior» en vez de deshacer.

Las **fallas inyectadas** hacen fallar las próximas N llamadas a una operación (`upload`, `query`, `lock`, `unlock`,
`release`): con HTTP 200, como rechazo del equipo; con otro código, en toda la respuesta.

## El ensayo del cambio

`orden seguro` (el de la tarea #147): consultar el actual → enrolar el nuevo → consultar el nuevo (exige nombre o
modelo, como legacy-backend) → desbloquear el actual si está bloqueado → liberar el actual → consultar el actual
después de liberarlo si no se desbloqueó → (opcional) bloquear el nuevo → «guardar». Cada falla deshace lo anterior
(liberar el nuevo, volver a bloquear el actual). `release_first` es el orden ingenuo, para ver qué se rompe: con
`reenroll=reject` y una falla al enrolar, el crédito queda sin equipo gestionado.

Medido el 2026-12-02 con el gateway `d136fff`:

- Un release rechazado (`DEVICE_NOT_ALLOWED_DEREGISTER`) el gateway lo devuelve **HTTP 200** con
  `resultCode: external_service_error` y `resultMessage: "Device is not allowed to deregister"`: el código no está en
  su tabla (`error_mapper.go`), así que legacy-backend sólo puede distinguir el caso por el texto.
- Con `release_still_locked` y sin desbloquear antes, el cambio «sale bien» pero el equipo anterior queda bloqueado
  fuera de la gestión: sólo lo detecta la consulta después de liberar. Por eso el orden seguro desbloquea primero.

## Manejarlo

    bin/candado status
    bin/candado add <imei> [--locked] [--tenant candado-tenant-b]
    bin/candado knob release-locked reject|release_unlocked|release_still_locked
    bin/candado knob reenroll allow|reject
    bin/candado fault <upload|query|lock|unlock|release> [--status 500] [--code INTERNAL_ERROR] [--times 1]
    bin/candado swap --old <imei> --new <imei> [--order safe|release_first] [--no-unlock] [--relock] [--json]
    bin/candado calls [--n 20]
    bin/candado gateway PUT /devices/release --body '{"deviceIds":["…"]}'
    bin/candado reset

`swap` sale 0 si el cambio quedó bien, 3 si no. IMEI de ejemplo que pasan Luhn y tienen TAC conocido:
`353327113147235`, `350032462856807`, `354380116783612`, `352096324231101`.

- El estado vive en `candado/.data/state.json` (fuera de git): sobrevive a un reinicio; `reset` lo vacía.
- Un cambio en `server/` se toma con `bin/cockpit restart candado --wait`. El gateway tarda en compilar la primera vez
  (`go run`, con el módulo privado `Creditop-SAS/platform`): la app abre antes de que conteste, y la barra de abajo
  dice «gateway abajo» hasta entonces.
- Preguntar si el gateway está arriba no ensucia las llamadas: la sonda va sin `X-Lb-Tenant-Id`, y el gateway contesta
  400 desde su middleware sin llegar a LB One.

## Los créditos de la base, y el modo qa

El panel izquierdo tiene dos pestañas: **Créditos** (los vigentes con equipo de la base, los últimos 40 o los que
coinciden con la búsqueda por solicitud o IMEI) y **Equipos** (los del LB One simulado). Se lee por `bin/pg sql`, sólo
lectura (`server/credits.go`).

- **«Listo» es lo mismo que pide el backend del cambio** (`DeviceSwapService::context` de CORE-654): crédito vigente,
  path IMEI, con IMEI, comercio con tenant de Trustonic y sin bloqueo en vuelo (`pending`, `pending_release`); además
  un IMEI con Luhn y, en local, que esté en Candado. Cada uno que no está listo dice por qué.
- **«Traer a Candado»** (local) inscribe el IMEI de un crédito en el LB One simulado con el alias de la tenant de su
  comercio, bloqueado si la base tiene un bloqueo abierto. No aparece para un IMEI sin Luhn: medido el 2026-12-02, 6 de
  los 9 créditos locales de CeluRD tienen IMEI que armó el harness antes de la corrección y el gateway real rechazaría.
- Elegir un crédito listo llena el IMEI actual y la tenant del ensayo.
- **qa, en la barra de abajo («Local · qa»), es SÓLO LECTURA**: allá el gateway le habla a la plataforma real con
  teléfonos físicos y liberar es irreversible. En qa se apagan el ensayo, las perillas, las fallas, el reinicio y «Traer
  a Candado»; el servidor rechaza con 403 cualquier escritura con `target: qa`. La barra lleva la marca «qa · sólo
  lectura» y una línea de advertencia. Sirve para elegir el crédito y el equipo antes de una prueba real y ver después
  cómo quedó en la base (`device_locks`; `device_swaps` cuando el backend llegue a qa). El estado del equipo en la
  plataforma real no se ve: la base dice lo que se intentó. La elección se recuerda en el navegador.

    bin/candado credits [--target qa] [--q <solicitud|imei>]
    bin/candado adopt <solicitud>          # sólo local

## legacy-backend local contra Candado

    bin/candado backend status      a qué gateway y a qué mensajería le habla legacy-backend local
    bin/candado backend on          MERCHANT_GATEWAYS_HOST=http://host.docker.internal:5274/api/v1 (el gateway) y
                                    MESSAGING_SERVICE_HOST=http://host.docker.internal:5275 (el buzón) en su .env
    bin/candado backend off         devuelve los valores anteriores (guardados en candado/.data/backend.json)
    bin/candado messages [--n 10]   lo que el backend le pidió mandar a la mensajería · `messages clear` lo vacía

**El buzón** (`:5275`, flag `-messaging` del servidor) imita al messaging-service: cualquier ruta contesta 200 con un id,
y guarda lo que le pidieron mandar (pestaña «Mensajes» de la interfaz). Con `backend on`, nada de lo que manda el
backend local sale de la Mac. ⚠ El 2026-12-02 en `:8082` corría el messaging-service REAL (levantado desde su clon):
sin el buzón, el registro le habría mandado el aviso al titular por ahí. Las otras salidas del backend local no mandan:
las credenciales de Twilio del `.env` local son de relleno (ceros) y el correo va al log (`MAIL_MAILER=log`).

`on` cambia sólo esas líneas del `.env` de `~/Desktop/CREDITOP/github/legacy-backend` (`CANDADO_BACKEND_DIR`), guarda la
anterior y corre `config:clear` en el contenedor; `artisan serve` se reinicia solo al cambiar el `.env`. El contenedor
llega al gateway (que escucha en 127.0.0.1) por `host.docker.internal`. `off` sólo devuelve el valor si el `.env` sigue
apuntando a Candado: si alguien lo cambió, no lo toca.

**Las tenants de la base local.** El gateway real exige `X-Lb-Tenant-Id`, y legacy-backend manda
`allieds.trustonic_tenant_key`. `candado/tenants.py` (lo corre `gateway.sh` al arrancar) lee de la base local los
comercios con tenant y los mete en el secreto del gateway con un alias, `local-<id>`: la tenant real va sólo al secreto,
el LB One simulado ve el alias y la interfaz también (medido el 2026-12-02: uno, CeluRD Test, `local-270`). Desde la
interfaz o `bin/candado swap --tenant local-270` se trabaja sobre los mismos equipos que enroló el backend. Un comercio
al que le pongas tenant después necesita reiniciar Candado (`bin/cockpit restart candado --wait`).

⚠ **Diferencia con `mock-mdm` del harness (:8098):** aquél imita al GATEWAY, no exige tenant y responde éxito; acá el
gateway es el real y una tenant que no está en el secreto da `invalid_tenant`. Con `backend on`, `mock-mdm` queda sin
usar. El `.env` local apuntaba a `mock-mdm` antes del 2026-12-02.

**El cierre IMEI de punta a punta** es la suite del harness, que llama las mismas rutas que la pantalla del asesor
(`device/register` → `device/{ur}/disburse`):

    make harness-suite SUITE=harness/suites/imei.json TARGET=local CLOSE=1 LAMBDA=1

Medido el 2026-12-02 con `backend on`: CeluRD Test (`#1bfb8cd0`), SmartPay (152), solicitud 468519, 16 s, **estado 11
con el IMEI inscrito**. Por Candado pasaron token, `upload` y `query`; al buzón llegaron el aviso «tu dispositivo ha
sido registrado» y el comprobante `disbursement_voucher_do`. ⚠ Antes de ese día el harness armaba un IMEI que casi nunca
pasaba Luhn (el `mock-mdm` no lo valida; el gateway real sí): `dev/case.ts` le agrega el dígito de control.
**La pantalla del asesor, con navegador** (`/merchant/<hash>/<ur>/imei` del wizard local :5174), con
`harness/dev/imei-screen.ts`. Tres pasos:

    STOP_BEFORE_DEVICE=1 make harness-suite SUITE=harness/suites/imei.json TARGET=local CLOSE=1 LAMBDA=1   # firmada, en 28, sin equipo
    make harness-login TARGET=local MERCHANT=1bfb8cd0                                                    # la sesión del asesor de prueba (abre una ventana)
    cd harness && E2E_TARGET=local node dev/imei-screen.ts --hash 1bfb8cd0 --ureq <ur> --imei <15 dígitos> --phone <celular de la cliente>

`imei-screen` usa la sesión más nueva de `connectors/.auth/sessions/`, llena IMEI, confirmación y celular (+1 en RD),
toca «Confirmar», sigue hasta donde lleve y deja una captura por paso en `harness/.runs/imei-screen-<ur>/`
(`--inspect` sólo abre y lista los campos). Medido el 2026-12-02: la 468520 llegó a «¡Listo! IMEI 1 confirmado»
(`imei/scan/success`) en 7,6 s y quedó en 11 con el Galaxy A51; la 468521 con un IMEI ya enrolado se quedó en `/imei`
con «No pudimos registrar el dispositivo · El dispositivo ya está registrado» (el gateway contestó `DEVICE_UID_EXIST`).
⚠ El celular que se escribe ahí PISA el de la cliente (el action lo actualiza antes de registrar): usá el suyo.
⚠ Sin `apps/loan-request-wizard/.env.local` el wizard le pega a dev al reiniciarse (`harness-local`); el 2026-12-02
faltaba y se restauró de `.env.local.asesor-bak`. Lo que sigue sin recorrerse es el escaneo con la cámara (`imei/scan`).

Para tocar un solo servicio sin el flujo, una receta del harness (corre PHP adentro de la app local):

    make harness-recipe CODE='$s = app(\Modules\Partner\App\Services\AlliedProductService::class); return $s->enroll("352096324231101", <solicitud>);'

Medido el 2026-12-02 sobre la solicitud local 468091 de CeluRD Test: `enroll` inscribió el equipo por el gateway real,
la consulta trajo «HOT 50 Pro» y la fila de `user_request_products` quedó con el IMEI. Con la hipótesis `reject`,
`lockDevice` lo bloqueó y `DeviceLockingApiClient::releaseDevices` recibió HTTP 200 con `success:false`,
`external_service_error` y «Device is not allowed to deregister».

## Lo que falta

- El escaneo con cámara (`imei/scan`): `imei-screen` va por el formulario manual.
- Contrastar las hipótesis con LB One real en qa (sólo consultas de estado; el release es irreversible).
