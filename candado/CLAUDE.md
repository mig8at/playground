# Candado (`candado/`)

El laboratorio del bloqueo de equipos: para **entender** cómo responde la cadena legacy-backend → `merchant-gateways` →
LB One → Trustonic antes de tocar código (nació para CORE-654, el cambio de IMEI por garantía; tarea #147). Es la app
`candado` de Cockpit (`make candado`: interfaz :5272, API y LB One simulado :5273, gateway :5274). Tarea de la
herramienta: #148.

⚠ **Lo que muestra Candado no es evidencia de Trustonic.** Es el `merchant-gateways` REAL frente a una HIPÓTESIS de
cómo responde LB One. No hay documentación pública de Trustonic ni de LB One; lo que se sabe está en el gateway
(`openapi.yaml`, `infra/client/acl/*`) y lo que no se sabe es una perilla. Una hipótesis se confirma en qa (que le
habla al LB One real con tenants de prueba) o con quien maneje la cuenta, nunca acá.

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
| `releaseLocked`: liberar un equipo bloqueado | `reject` (DEVICE_NOT_ALLOWED_DEREGISTER) · `release_unlocked` · `release_still_locked` (queda bloqueado y nadie lo desbloquea) | `reject` |
| `reenroll`: volver a enrolar un IMEI liberado | `allow` · `reject` (DEVICE_UID_EXIST) | `allow` |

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
Las pantallas de IMEI del front (`/imei`, `imei/scan`) no las recorre ningún motor del harness todavía: viven después
del handoff por QR al segundo dispositivo.

Para tocar un solo servicio sin el flujo, una receta del harness (corre PHP adentro de la app local):

    make harness-recipe CODE='$s = app(\Modules\Partner\App\Services\AlliedProductService::class); return $s->enroll("352096324231101", <solicitud>);'

Medido el 2026-12-02 sobre la solicitud local 468091 de CeluRD Test: `enroll` inscribió el equipo por el gateway real,
la consulta trajo «HOT 50 Pro» y la fila de `user_request_products` quedó con el IMEI. Con la hipótesis `reject`,
`lockDevice` lo bloqueó y `DeviceLockingApiClient::releaseDevices` recibió HTTP 200 con `success:false`,
`external_service_error` y «Device is not allowed to deregister».

## Lo que falta

- Recorrer las PANTALLAS de IMEI del front local (`/imei` del asesor), no sólo sus rutas: el motor de navegador del
  harness no sigue el handoff por QR.
- Contrastar las hipótesis con LB One real en qa (sólo consultas de estado; el release es irreversible).
