# Candado (`candado/`)

El laboratorio del bloqueo de equipos: para **entender** cómo responde la cadena legacy-backend → `merchant-gateways` →
LB One → Trustonic antes de tocar código (nació para CORE-654, el cambio de IMEI por garantía; tarea #147). Es la app
`candado` de Cockpit (`make candado`: interfaz :5272, API y LB One simulado :5273, gateway :5274). Tarea de la
herramienta: #148.

⚠ **Lo que muestra Candado no es evidencia de Trustonic.** Es el `merchant-gateways` REAL frente a una HIPÓTESIS de
cómo responde LB One. No hay documentación pública de Trustonic ni de LB One; lo que se sabe está en el gateway
(`openapi.yaml`, `infra/client/acl/*`) y lo que no se sabe es una perilla. Una hipótesis se confirma en qa (que le
habla al LB One real con tenants de prueba) o con quien maneje la cuenta, nunca acá.

## La pantalla (una sola vista, desde el 2026-12-03)

Una sola vista, sin «Avanzado» (decisión de Miguel, 2026-12-03: la vista simple ya muestra las reglas del flujo, cómo
falla y qué error da). Lo que tenía la vista avanzada sigue **por consola**: créditos reales de la base local y qa
(`bin/candado credits`, `adopt`), el buzón de mensajes (`messages`), las llamadas crudas (`calls`), las fallas por
operación (`fault`) y el ensayo con otro orden o tenant (`swap`). El servidor no cambió: sus rutas siguen.

- **Izquierda, el celular:** modelo, IMEI, estado, «Bloquear» / «Desbloquear» por el gateway, los IMEI que tuvo, y
  **Paso a paso**: cada cambio de estado de sus IMEI en orden, con lo que respondió la plataforma o el código con que
  falló (una caída dice «(caída)»). Debajo del celular, **Equipos sueltos en la plataforma**: los enrolados que no son el
  celular de ningún crédito, que es lo que deja un cambio que no se pudo deshacer.
- **Centro, cambiar el IMEI:** el IMEI nuevo («Generar» da uno válido), «Pedir el cambio», el código del cliente, las
  fallas marcadas y los pasos del cambio con su HTTP y su código.
- **El IMEI nuevo se revisa solo** (desde el 2026-12-04, `server/otp.go`), al pegarlo o al teclear el dígito 15: primero
  sin preguntar (15 dígitos, Luhn, distinto del actual); si pasa, en dos pasos como el backend: la búsqueda en los
  créditos de Creditop (`POST /api/imei-credits`, «buscando el IMEI en los créditos de Creditop…», 300 ms ±20 %,
  SUPUESTO: no se midió) y, si no es de otro crédito, una consulta a la plataforma por el gateway
  (`POST /api/imei-check`, «consultando la plataforma…»), que tarda lo que la consulta real (la demora de la plataforma simulada, abajo). Mientras consulta, el botón dice «Consultando…» y está apagado; «Pedir el cambio» se
  habilita sólo con ✓. ⚠ La consulta sólo dice si el IMEI **ya está
  enrolado**: si se PUEDE enrolar no lo sabe nadie hasta enrolarlo (en la plataforma real un IMEI inventado contesta igual
  que uno libre, medido con los teléfonos de prueba de qa). El backend hace la misma revisión, pero al pedir el cambio.
- **El código del cliente, simulado** (`POST /api/otp`, `/api/otp/confirm`, `DELETE /api/otp`): como
  `DeviceSwapService::start`/`confirm` de CORE-654 —6 dígitos, vence a los 10 min, 3 intentos, por WhatsApp y SMS con
  el mismo texto del backend—. No sale de la Mac: llega al buzón y se ve en el celular de la izquierda. Con el código
  bien, la interfaz corre el ensayo del cambio; mal, no se llama a la plataforma. Sólo en local; «Empezar de cero» lo
  borra. Medido el 2026-12-04 en el navegador: incompleto («faltan 5 dígitos»), Luhn mal, uno ya enrolado («ya está
  enrolado … (Galaxy S26 Plus)», botón apagado), código equivocado («quedan 2 intentos») y con el bueno, «cambiado».
- **La ejecución, como la pide CORE-654** (desde el 2026-12-04, `server/record.go`), sólo para el cambio pedido con el
  código (`fromOtp` del ensayo):
  - **Primer paso, «Revalidar el crédito y el tenant»** (punto nuevo arriba del flujo, `revalidate`): el código
    validado es el de este cambio, el crédito sigue con el IMEI actual y ese IMEI sigue en la tenant. No llama a la
    plataforma. Marcado, corta con «no empezó… no se tocó la plataforma» (como `DeviceSwapService::execute`, que corta
    si el crédito cambió de equipo o de tenant).
  - **«Registro del cambio»**: al terminar, una tarjeta con los campos de «Trazabilidad y auditoría» de la historia
    (crédito, los dos IMEI y productos, tenant, pedido, código validado, canales, mensaje sin el código, resultado del
    código, quién, resultado de liberar y de enrolar, hora efectiva y estado: completado · falta liberar · no se hizo ·
    inconsistente). En el backend es la fila de `device_swaps`. Queda en **«Cambios de equipo»**, debajo del celular,
    con el registro entero al abrir cada uno. El código se consume: otro cambio pide otro. «Empezar de cero» lo borra.
  - El orden es el seguro (enrolar, guardar, liberar al final), no el de la historia, que lista liberar antes de
    enrolar: la misma historia pide que el anterior nunca quede liberado sin el nuevo enrolado.
  Medido el 2026-12-04 en el navegador: el cambio completo con un código equivocado antes («válido, después de 1
  intento(s) equivocado(s)», HTTP 201 al enrolar y 200 al liberar, «completado»); con `revalidate` marcado, sólo ese
  paso, «no se hizo», y ninguna llamada a la plataforma después del código.
- **La regla de tenant y el IMEI ocupado** (desde el 2026-12-04, `server/rules.go`; CORE-654, «Regla de tenant» y
  «Consideraciones de control»). El centro muestra la **tenant del crédito** («todo el cambio va con ésta») y el registro
  dice con qué tenants se llamó a la plataforma («✓ sólo local-270, en las 4 llamadas»; sale de la consola). En el celular,
  **«Probar con un IMEI nuevo»** (desde el 2026-12-04 a la izquierda; antes debajo del IMEI nuevo) arma dos casos y los
  pone en el campo del centro (`POST /api/case {kind}`). Los botones están apagados (con borde) y el del caso puesto se
  colorea; se apaga al escribir otro IMEI, al generar uno, al terminar el cambio o al tocarlo de nuevo (vacía el campo):
  - **de otro crédito**: el equipo de otro crédito vigente (una lista simulada, `otherCredits`). La revisión lo corta
    con «ya está asociado a otro crédito vigente», sin llamar a la plataforma, como el backend (`assertNewImei`,
    `imei_in_use`, que lo busca en la base).
  - **de otra tenant**: un IMEI enrolado en otra tenant del simulador. La consulta va con la tenant del crédito y no lo
    ve, así que la revisión pasa; lo frena la plataforma al enrolar. El ✓ (en naranja: no garantiza que se pueda enrolar) dice «no está enrolado en la tenant del crédito
    (local-270)» también en este caso: **Candado no avisa lo que el backend no puede saber** (decisión de Miguel,
    2026-12-04). El cambio se rompe donde se rompería en el backoffice, al enrolar, y lo dice en palabras
    (`enrollProblem`): con el 403 «Device belongs to another customer», «ese IMEI ya está registrado con otro cliente
    de la plataforma de bloqueo y no se puede usar»; con una caída, «no contestó bien»; con cualquier otro rechazo, «no
    aceptó ese IMEI: puede estar en uso por otro equipo o no ser válido». Siempre con «No se cambió nada». Si el código
    de otro cliente existe en la plataforma real no se sabe: está en la tabla de códigos del gateway (`result_codes.go`)
    y no se vio en una respuesta real. Un crédito de Creditop en otra tenant sí lo frena la revisión, por la base (el caso de arriba). ⚠ Que LB One conteste `DEVICE_UID_OWNED_BY_OTHER`
    es una HIPÓTESIS (con la plataforma real no se probó); el gateway real lo traduce a **HTTP 403 «Device belongs to
    another customer»**, y el cambio queda «no se hizo» sin tocar nada.
  Un equipo de otra tenant no sale en «Equipos sueltos»: es de otro cliente de la plataforma, no lo dejó un cambio.
  Medido el 2026-12-04 en el navegador: los dos casos y un cambio normal («completado», «✓ sólo local-270, en las 4
  llamadas»).
- **Abajo, la consola «Llamadas a Trustonic (LB One)»** (desde el 2026-12-04, `server/wire.go`; se muestra y se oculta con
  el ícono de la barra de abajo): cada pedido que el gateway le hizo a la plataforma, el último arriba, con el servicio de
  LB One (`/device/upload`, `/query/devices`, `/device/lock|unlock|release`, `/authorization/token`…), el pedido al
  gateway que lo disparó (`POST /devices/enroll`, `GET /devices/status`…, las rutas de `merchant-gateways`), la tenant, el
  IMEI, la respuesta (HTTP y `resultCode`) y los ms. La primera columna es un círculo: **naranja** (late) mientras la
  plataforma no contesta, **verde** si contestó bien, **rojo** con un error (HTTP ≥ 400 o un `resultCode` que no es
  `REQUEST_SUCCESS`). Con una llamada en curso, la consola se refresca cada medio segundo.
- **Cada servicio de la plataforma simulada tarda como el real** (desde el 2026-12-04, `latency` en `server/wire.go`, con
  ±20 % al azar), aunque «Con pausas» esté apagado; las pausas le suman 1,5 s. Medido en el modo QA el 2026-12-03 (la
  mediana del gateway): consultar 710 ms (47), bloquear 1.536 ms (4), desbloquear 1.409 ms (4). **Supuestos**, sin medir:
  enrolar y liberar 1,5 s, el token 0,4 s. Un cambio sin mora tarda así unos 4 s. En local la plataforma es la simulada, pero las rutas y los cuerpos
  son los del cliente del gateway (`lbonetest_client.go`): dice a qué servicios de Trustonic le pegaría el gateway de
  verdad. Vale para todo lo que pase por el gateway local (la revisión del IMEI, el ensayo, el backoffice local). En qa no
  se ve: la plataforma es la real y sus llamadas salen en el paso a paso. «Empezar de cero» la vacía.
- **Derecha, el flujo:** un punto por paso del orden seguro (consultar el actual, enrolar el nuevo, consultar el nuevo,
  bloquear el nuevo y desbloquear el actual —éstos dos sólo con mora—, guardar en la base, liberar el actual). **Tocar un
  punto lo marca «falla acá»**: la plataforma (o la red) se cae una vez en ese paso (`failAt` del ensayo; HTTP 500
  `INTERNAL_ERROR`). Se pueden marcar varios. Después de cada cambio, cada punto dice ✓, ✗, «no llegó» (o «pendiente»
  mientras corre), y debajo aparece **Lo que se deshizo**. Las caídas son de los puntos; los rechazos por reglas salen de
  las **Hipótesis**, plegables debajo. Las marcas y la preferencia de pausas se recuerdan en el navegador.
- «Guardar en la base» es simulado en Candado (el ensayo no tiene base): su falla deshace como el backend (libera el
  nuevo y, si se desbloqueó, vuelve a bloquear el actual).

Medido el 2026-12-03 en el navegador: sin mora y con «Liberar el actual» marcado, «⚠ cambiado, pero el anterior sigue
enrolado: falta liberarlo», con ✓ en los demás puntos; con mora, la hipótesis 422 y «Desbloquear el actual» marcado,
«⚠ INCONSISTENTE», «Lo que se deshizo: ✗ Liberar el IMEI nuevo» y el nuevo como equipo suelto, bloqueado.

- **El estado limpio es el de un celular recién vendido: enrolado y desbloqueado** (decisión de Miguel, 2026-12-02). Es el
  caso normal del cambio por garantía, sin ningún bloqueo. La mora es un caso aparte que se arma encima con «Bloquear».
- **Empezar de cero** (el ícono de reinicio del encabezado «Celular», o `bin/candado phone-reset`): el mismo celular
  (IMEI y tenant, guardados en `phoneStart`) vuelve enrolado y desbloqueado, y se borran los demás equipos, las llamadas,
  los mensajes y las fallas. Las hipótesis se quedan: son la condición de la prueba. `bin/candado phone <imei>` pone
  otro celular (`--locked` sólo por consola, para arrancar ya en mora).
- **«Con pausas»** (casilla al lado de «Pedir el cambio»; hasta el 2026-12-04 se llamaba «Con pausas, como en la realidad»): el servidor espera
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

| `transitions`: cuándo aplica el teléfono un bloqueo o desbloqueo | `instant` · `delay` (a los 10 s) · `checkin` (cuando «el teléfono se conecta»: `bin/candado checkin <imei>` o el botón del celular) | `checkin` (desde el 2026-12-03, por la premisa P1) |
| `shelf`: qué le pasa a un recién enrolado sin teléfono | `ready` (listo: stateInfo «Ready For Use», sin cola, POSTPAID; se desenrola sólo con `SOLD_FOR_CASH`) · `queue` (en cola: Idle con «Ready For Use» en la cola, INVENTORY; desenrolarlo da `DEVICE_INVALID_STATE`) · `random` (1 de cada 5 listo) | `ready` (desde el 2026-12-07). Las tres formas, medidas en la plataforma real con los virtuales del 2026-12-04. `bin/candado shelf <imei> ready\|queue` fija uno a mano |

**Las premisas (2026-12-03).** Trustonic no publica cómo se comporta su plataforma; Samsung sí publica la de Knox Guard,
que hace lo mismo (Trustonic es socio de Samsung y en los demás Android usa el Device Lock Controller de Google). Se
toman como ciertas hasta que Trustonic diga otra cosa:

- **P1 · La orden va al servidor, no al teléfono.** Bloquear o desbloquear se acepta en la plataforma y el teléfono lo
  aplica cuando se conecta; mientras tanto el equipo está en un estado de paso (Knox: *Locking*, *Unlocking*) y el
  servidor recuerda el último estado pedido. Un teléfono apagado o sin datos NO hace fallar la llamada: la deja
  pendiente. Lo que falla en el cambio es la plataforma (un 500, un rechazo por estado), nunca «el celular».
- **P2 · Liberar es irreversible.** Knox lo llama *Complete*: se puede cancelar dos días y después el servicio se
  desactiva en el equipo. Volver a subir el equipo se puede, con condiciones.
- **P3 · Un equipo bloqueado no admite operaciones de gestión.** Knox no permite el intercambio de IMEI (*Exchanging*,
  con soporte de Samsung) sobre un equipo bloqueado, y la colección del gateway documenta el 422 al liberar uno. Por
  eso el cambio desbloquea el viejo antes de liberarlo.

Lo que NO dice ninguna fuente y queda para preguntarle a Trustonic: si otra acción se rechaza mientras hay una
transición pendiente (hoy es hipótesis, apoyada en los 17.763 `DEVICE_INVALID_STATE` de producción), cuánto tarda en
aplicarse, si liberar un equipo con un desbloqueo pendiente se acepta, y si Trustonic tiene su propio intercambio de IMEI.
Fuentes: docs.samsungknox.com/admin/knox-guard (get-started/knox-guard-status-flow, how-to-guides/manage-devices/
complete-device-management, kbas/kba-1733).

**Las transiciones (2026-12-02).** La plataforma acepta un bloqueo o desbloqueo, pero el teléfono lo aplica cuando se
conecta. Mientras tanto el equipo está «en transición» (`transitionState` / `transitionQueue` en la consulta, con
`Locked` o `Active`) y cualquier otra acción se rechaza con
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

**La consulta, como la real (desde el 2026-12-03, medido con el modo QA).** El estado va en `stateInfo` (`Active` o
`Locked`) y lo pendiente en `transitionState` / `transitionQueue` con los mismos valores. `lockStatus` llega 0 siempre, así
que el gateway dice `unlocked` también con el equipo bloqueado: hasta ese día el simulador mandaba `lockStatus` 1 o 2 y
`stateInfo` `LOCKED`/`UNLOCKED`, y por eso el cambio de IMEI de CORE-654 decidía con `lockStatus` sin que nada fallara.
El ensayo (`statusOf`) y el backend lo leen de `stateInfo`. El `stateInfo` de un equipo liberado no está medido.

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
    bin/candado knob release-locked reject_request|reject|release_unlocked|release_still_locked
    bin/candado knob reenroll allow|reject
    bin/candado knob transitions instant|delay|checkin
    bin/candado knob shelf ready|queue|random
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

## Los créditos de la base (por consola)

Hasta el 2026-12-03 tenían su pestaña y un modo qa en la pantalla; hoy son sólo de la consola. Se leen por `bin/pg sql`,
sólo lectura (`server/credits.go`).

    bin/candado credits [--target qa] [--q <solicitud|imei>]   # los créditos vigentes con equipo, y si están listos
    bin/candado adopt <solicitud>                              # sólo local: trae su IMEI a Candado

- **«Listo» es lo mismo que pide el backend del cambio** (`DeviceSwapService::context` de CORE-654): crédito vigente,
  path IMEI, con IMEI, comercio con tenant de Trustonic y sin bloqueo en vuelo (`pending`, `pending_release`); además
  un IMEI con Luhn y, en local, que esté en Candado. Cada uno que no está listo dice por qué.
- **`adopt`** inscribe el IMEI de un crédito local en el LB One simulado con el alias de la tenant de su comercio,
  bloqueado si la base tiene un bloqueo abierto. Medido el 2026-12-02: 6 de los 9 créditos locales de CeluRD tienen IMEI
  que armó el harness antes de la corrección de Luhn, y el gateway real los rechazaría.
- **Los créditos de qa son SÓLO LECTURA**: allá el gateway le habla a la plataforma real con teléfonos físicos y liberar
  es irreversible. El servidor rechaza con 403 cualquier escritura con `target: qa`. Bloquear y desbloquear un teléfono de
  pruebas de verdad es otra cosa, aparte: el modo QA (abajo).

## legacy-backend local contra Candado

    bin/candado backend status      a qué gateway y a qué mensajería le habla legacy-backend local
    bin/candado backend on          MERCHANT_GATEWAYS_HOST=http://host.docker.internal:5274/api/v1 (el gateway) y
                                    MESSAGING_SERVICE_HOST=http://host.docker.internal:5275 (el buzón) en su .env
    bin/candado backend on --real   igual, pero el gateway es la PUERTA de Candado a la plataforma real
                                    (…:5273/relay-qa/api/v1 → el gateway QA :5276, `make candado-qa` arriba)
    bin/candado backend off         devuelve los valores anteriores (guardados en candado/.data/backend.json)
    bin/candado messages [--n 10]   lo que el backend le pidió mandar a la mensajería · `messages clear` lo vacía

**Simulado primero, real una vez** (decisión de Miguel, 2026-12-07). Cada prueba contra la plataforma real gasta IMEI:
uno enrolado no vuelve a ser nuevo, y sólo ~1 de cada 5 llega a listo. Así que el flujo del crédito IMEI y el cambio se
ensayan en local contra la simulación (`backend on`, con `knob shelf` y las fallas), hasta saber qué esperar; al final
se corre UNA vez con `--real`. La puerta (`server/relay.go`) pone las guardas que el backend local no tiene: sólo pasan
IMEI de `qa-phones.json` (sólo virtuales para enrolar o desenrolar; el teléfono real sólo se consulta), bloquear y
desbloquear no pasan nunca, la tenant se cambia por la de pruebas y cada llamada sale en la consola como `backend:<op>`.
⚠ El gateway de la simulación corre del clon `github/merchant-gateways`: tiene que estar en `develop` (con
merchant-gateways#7, que reenvía el motivo). En `main` (2026-06-23) un listo nunca se desenrola.

**El buzón** (`:5275`, flag `-messaging` del servidor) imita al messaging-service: cualquier ruta contesta 200 con un id,
y guarda lo que le pidieron mandar (pestaña «Mensajes» de la interfaz). Con `backend on`, nada de lo que manda el
backend local sale de la Mac. ⚠ El 2026-12-02 en `:8082` corría el messaging-service REAL (levantado desde su clon):
sin el buzón, el registro le habría mandado el aviso al titular por ahí. Las otras salidas del backend local no mandan:
las credenciales de Twilio del `.env` local son de relleno (ceros) y el correo va al log (`MAIL_MAILER=log`).

`on` cambia sólo esas líneas del `.env` de `~/Desktop/CREDITOP/github/legacy-backend` (`CANDADO_BACKEND_DIR`), guarda la
anterior y corre `config:clear` en el contenedor; `artisan serve` se reinicia solo al cambiar el `.env`. El contenedor
llega al gateway (que escucha en 127.0.0.1) por `host.docker.internal`. `off` sólo devuelve el valor si el `.env` sigue
apuntando a Candado: si alguien lo cambió, no lo toca. ⚠ La copia del backoffice local (`github/legacy-backend-bo-local`,
contenedor `bo-local-legacy`, de `bin/bo-local`) tiene su propio `.env`: `on` y `off` no la tocan (se edita a mano);
`status` la muestra aparte.

**Las tenants de la base local.** El gateway real exige `X-Lb-Tenant-Id`, y legacy-backend manda
`allieds.trustonic_tenant_key`. `candado/tenants.py` (lo corre `gateway.sh` al arrancar) lee de la base local los
comercios con tenant y los mete en el secreto del gateway con un alias, `local-<id>`: la tenant real va sólo al secreto,
el LB One simulado ve el alias y la interfaz también (medido el 2026-12-02: uno, CeluRD Test, `local-270`). Desde la
interfaz o `bin/candado swap --tenant local-270` se trabaja sobre los mismos equipos que enroló el backend. Un comercio
al que le pongas tenant después necesita reiniciar Candado (`bin/cockpit restart candado --wait`).

⚠ **Candado es el único MDM de local**: el `mock-mdm` del harness (:8098), que imitaba al GATEWAY sin exigir tenant y
respondiendo éxito, se borró el 2026-12-17. Acá el gateway es el real y una tenant que no está en el secreto da
`invalid_tenant`. El `.env` local apuntaba a `mock-mdm` antes del 2026-12-02.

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

## El backoffice local contra Candado (el cambio de IMEI, CORE-654)

La pestaña «Cambio de equipo» de la ficha del comercio (rama `feature/CORE-654-imei-change` de frontend-monorepo y de
legacy-backend) se prueba en local contra el gateway real y Candado. Las piezas y por qué:

- **El backend de la rama, en `:8020`**: `tablero/tasks/cambio-imei-garantia/artifacts/lb-serve.sh` corre el worktree
  `legacy-backend-CORE-654-imei` con el vendor y el `.env` del checkout principal (con `backend on`) y `php -S` (no
  `artisan serve`: no le pasa a los workers las variables propias). `:8010` está tomado por el admin de DynamoDB.
- **El staff local**: el login local del backoffice (`BACKOFFICE_LOCAL_LOGIN=1`, ADR-0009) manda el token
  `local-staff`, que el legacy rechaza a propósito, y en local no hay gateway que ponga `x-principal-id`. El parche
  `artifacts/legacy-local-staff.patch` lo acepta sólo con `APP_ENV=local` y `BACKOFFICE_ACCEPT_LOCAL_STAFF=1`, y usa
  `BACKOFFICE_LOCAL_PRINCIPAL_ID` (el users.id 2) como actor. **No se commitea**: vive sin commitear en el worktree.
- **El backoffice**: `apps/backoffice/.env` del worktree con `APP_ENV=local`, `VITE_API_URL=http://localhost:8020` y
  `BACKOFFICE_LOCAL_LOGIN=1`; se levanta con el preview `backoffice-core654` (:5175). Entra cualquier correo.
- **El crédito**: `bin/candado adopt <solicitud>` lo trae con la tenant del comercio (`local-270`) y
  `bin/candado phone <imei> --tenant local-270 [--locked]` lo deja como el celular de la izquierda.

**Las marcas de falla y las pausas valen para el backoffice** (desde el 2026-12-03). Los puntos del flujo viven en el
servidor (`bin/candado fail-at <paso…>|clear`) y, mientras un paso está marcado, toda llamada que le corresponde falla
con un 500: el gateway lo devuelve como 502 «External service error». La llamada se reconoce por la operación y el
equipo (el celular en foco es el actual): `query` del actual → `status_old`, `upload` → `enroll_new`, `query` de otro →
`status_new`, `lock` de otro → `lock_new`, `unlock` del actual → `unlock_old`, `release` del actual → `release_old`.
«Guardar en la base» sólo existe en el ensayo. `bin/candado pace 1500` (o «Con pausas») hace esperar cada llamada,
para ver el flujo del backoffice avanzar. Cuando se libera el celular en foco y hay uno más nuevo enrolado en la misma
tenant, el celular pasa a ser ese.

Medido el 2026-12-03 en el backoffice local, solicitud 468520 de CeluRD Test (celular 8091440900): sin fallas, los
siete pasos y «Equipo cambiado»; con `enroll_new` marcado, «Se rompió en Registrar el equipo nuevo» (HTTP 502) y nada
que deshacer; con el actual bloqueado y `release_old` marcado, el crédito quedó en el nuevo y «falta liberar el
anterior»; el reintento chocó con `DEVICE_INVALID_STATE` (el desbloqueo del viejo seguía pendiente) y, después de
`bin/candado checkin <viejo>`, terminó «Equipo cambiado».

## El modo QA: la plataforma REAL (desde el 2026-12-03)

Para bloquear y desbloquear de verdad el teléfono de pruebas de Trustonic de qa, sin pasar por el backoffice ni por un
crédito. A Trustonic sólo le importan el IMEI y la tenant; si el crédito está vigente es una regla del producto, no de
la plataforma. Sirve para medir lo que el simulador supone: cuánto tarda el teléfono en aplicar una orden y qué contesta
la plataforma mientras tanto (las premisas P1 y la de las transiciones).

- **Un segundo gateway** (`gateway-qa.sh`, :5276): el mismo `merchant-gateways` del clon, con el URL de la plataforma
  real (`LBONE_QA_BASE_URL`, por defecto el del ejemplo de config) y, en su secreto de ministack
  (`local/candado/lbonetest-qa`), la llave de API de la tenant de pruebas con el alias `qa`. La plataforma reconoce la
  tenant por la llave (el gateway la cambia por un token), así que la tenant real no pasa por Candado.
- **La llave viene del Llavero**, anillo `trustonic-qa`, clave `LBONE_QA_API_KEY`; `make candado-qa` arranca el gateway
  con `bin/pg vault run`. El script la escribe al secreto por un archivo temporal privado y no la imprime. Sale del
  secreto `dev/lbonetest/secrets` de la cuenta de desarrollo (el mismo que usa el gateway de dev, qa y lab): la entrada
  de la tenant del comercio de pruebas.
- **Los candados** (`server/qa.go`), que no se aflojan desde la interfaz:
  - sólo los teléfonos de **`candado/qa-phones.json`** (versionado; `CANDADO_QA_IMEIS` lo pisa): hoy el Redmi 14C,
    `866572078715985`, el IMEI 1 del teléfono de pruebas que tiene Duncan (el IMEI 2 no es el principal y la plataforma
    lo rechaza). Se lee en cada pedido: editarlo no pide reiniciar;
  - consultar, bloquear y desbloquear sueltos; **registrar y liberar sólo dentro del cambio de IMEI** (`/qa/swap`) entre
    dos teléfonos de la lista, y sólo con `"release": true` en ese archivo (hoy `false`, con el motivo en `releaseWhy`):
    sin eso el cambio no empieza, en vez de enrolar y quedarse sin poder liberar. Liberar suelto no existe;
  - bloquear y desbloquear exigen `confirm` igual al IMEI; el cambio, `confirm` igual al IMEI que se libera; la CLI
    exige `--yes` y la interfaz, dos toques;
  - cada llamada queda en `candado/.data/qa-calls.jsonl`, con la hora y lo que contestó la plataforma.

**En la interfaz** (desde el 2026-12-03): el selector **local · qa** de la barra de abajo (se recuerda en el navegador).
En qa, la izquierda es el teléfono de pruebas real (estado de `stateInfo`, lo pendiente de `transitionQueue`, último
contacto y tenant) con «Bloquear» y «Desbloquear»: el primer toque pide confirmar («Sí, bloquearlo») y el segundo lo
manda. El paso a paso sale de `qa-calls.jsonl` (cada orden y cada cambio de estado). El centro tiene dos pestañas:
- **Bloquear y desbloquear:** la última orden como flujo de tres pasos —pedirla al gateway (HTTP y ms), que la plataforma
  la deje en cola (`transitionQueue`) y que el teléfono la aplique (los segundos hasta `lastChanged`)—, más la consulta
  entera. No hay más llamadas que una por orden: el resto pasa en el tiempo.
- **Cambiar el IMEI** (desde el 2026-12-04): el cambio de local contra la plataforma real, del teléfono en foco a otro
  de la lista, con el mismo `swap` de `server/main.go` (`QA: true`: el gateway QA, la tenant `qa`, cada llamada en
  `qa-calls.jsonl` como `swap:<op>`). Sin crédito ni código del cliente: no revalida y «Guardar en la base» no guarda
  nada. Si sale bien, el teléfono nuevo pasa a ser el celular de la izquierda (`qaFocus` en el estado). Si liberar falla
  después de guardar (lo que el backoffice deja en «falta liberar» y reintenta solo), queda marcado
  (`qaReleasePending`): no se pide otro cambio hasta liberarlo con **«Reintentar liberar»** (`/qa/retry-release`, sólo
  ese IMEI, y no lo pide si el teléfono tiene una orden en cola). Mientras falte el segundo teléfono o el permiso, el
  formulario dice qué falta. A la derecha, los pasos, y después de un cambio, cómo le fue a cada uno.
Las fallas marcadas y las hipótesis son sólo de local.

**Empezar de cero en qa** (el ícono de reinicio del encabezado del teléfono, `POST /api/qa/reset`): la plataforma es la
real y no se recrea. Si el teléfono está bloqueado o su última orden en cola es un bloqueo, lo desbloquea, con la misma
confirmación de dos toques (el servidor contesta 409 sin `confirm`). Después anota una marca `reset` en
`qa-calls.jsonl`: el paso a paso y la última orden arrancan desde ahí, y lo de antes queda en el registro. Liberar no
está, así que siempre vuelve a enrolado y desbloqueado (`Active`). Se consulta cada 15 s, y cada 3 s el minuto y medio después de una
orden; una consulta que no cambió nada no se anota en el registro.

    make candado-qa                            # el gateway QA (deja la terminal ocupada)
    bin/candado qa                             # si está arriba y qué IMEI acepta
    bin/candado qa status                      # el estado del teléfono (sólo lectura)
    bin/candado qa watch --every 15 --for 900  # avisa cada cambio, con los segundos desde que arrancó
    bin/candado qa lock --yes                  # BLOQUEA el teléfono: avisale antes a quien lo tiene
    bin/candado qa unlock --yes
    bin/candado qa calls
    bin/candado qa swap <imei nuevo> --yes     enrola el nuevo y LIBERA el actual (los dos en qa-phones.json, release)
    bin/candado qa retry-release --yes         libera el que dejó pendiente el último cambio

La prueba, en orden: `status` (que el teléfono esté en la tenant y desbloqueado), `watch` en otra terminal, `lock`,
esperar a que el teléfono lo aplique, un `unlock` mientras el bloqueo está pendiente (¿lo rechaza la plataforma?),
`unlock` cuando ya está bloqueado, y que vuelva a `unlocked`.

Ensayado el 2026-12-03 con el mismo gateway QA apuntado al LB One simulado (`LBONE_QA_BASE_URL=http://127.0.0.1:5273`,
la llave `candado-key:candado-tenant-a`): consultar, bloquear, el desbloqueo rechazado con `DEVICE_INVALID_STATE`
mientras el bloqueo estaba pendiente, `watch` viendo el bloqueo pendiente, aplicado y desbloqueado, y las guardas (IMEI fuera
de la lista 403, liberar 403, `confirm` equivocado 400, sin gateway 503). Ese registro quedó aparte, en
`.data/qa-calls-ensayo-simulador.jsonl`.

**Contra la plataforma real, el 2026-12-03** (la llave sale de AWS con `candado/qa-key-from-aws.sh`, que la guarda en el
Llavero sin mostrarla): la tenant se llama `lbl-creditop-lab` y el teléfono es un Redmi 14C. Dos bloqueos y dos
desbloqueos: la plataforma acepta la orden (200, `success: true`), la deja en `transitionQueue` y el teléfono, prendido y
con datos, la aplica en 3 a 6 s (le llega al instante: llevaba 5 h sin conectarse y se conectó 5 s después). Un
desbloqueo 1 s después de aplicado el bloqueo se aceptó. `lockStatus` dijo `unlocked` en las 25 consultas, también
bloqueado. Queda sin medir si se rechaza una orden con otra todavía en cola: habría que repetirlo con el teléfono sin
datos. `watch` mira `stateInfo` desde ese día (antes miraba `lockStatus` y no veía el bloqueo).

**El cambio en qa, ensayado contra el simulador el 2026-12-04** (un Candado aparte en :5283 con
`CANDADO_QA_PHONES` apuntando a una lista de ensayo y un gateway QA en :5277 con `CANDADO_QA_SECRET` propio, para no
pisar la llave del que corre contra la plataforma real; la llave `candado-key:candado-tenant-a`): los candados (sin
confirmar 400, IMEI fuera de la lista 403, el mismo IMEI 400, `release: false` 403, liberar suelto 403, sin `--yes`
sale 2); el cambio con el Redmi en mora hasta enrolar, bloquear el nuevo y desbloquear el actual, y liberar rechazado
con `DEVICE_INVALID_STATE` porque el desbloqueo seguía en cola; el pedido de otro cambio frenado con 409; «Reintentar
liberar» frenado mientras había cola y bien después de que el teléfono se conectó; y la vuelta al Redmi liberado. Que
un IMEI liberado se re-enrole y que liberar falle con un desbloqueo en cola son HIPÓTESIS del simulador: la plataforma
real todavía no lo dijo.

**Los IMEI virtuales** (`"virtual": true` en `qa-phones.json`): diez IMEI válidos de un generador (imei.info) que pasó
Oscar el 2026-12-04, sin teléfono físico. Se enrolan sueltos (`bin/candado qa enroll <imei> --yes`, «Enrolarlo» en la
interfaz), entran a un cambio y se liberan sin `release` (no hay teléfono que perder), pero **nunca se bloquean ni se
desbloquean** (si coincidiera con el teléfono de alguien, le llegaría la orden; a un virtual nuevo tampoco se le manda el
bloqueo de la mora). `bin/candado qa focus <imei>` (o el selector de la izquierda) elige cuál es el celular.

**Lo que contestó la plataforma REAL con ellos, el 2026-12-04** (`qa-calls.jsonl`):
- **Un IMEI que no tiene vuelve igual, como enrolado.** La consulta de los diez dio HTTP 200 con
  `{"id", "enrollmentStatus": "COMPLETED", "lockStatus": "unlocked", "tenantName"}` y nada más: la plataforma devuelve un
  ítem sin estado y el gateway lee el `enrollmentStatus` vacío como 0, que traduce `COMPLETED`
  (`merchant-gateways` `response_mapper.go`, `mapEnrollmentStatus`). «No está» se distingue porque no trae `createdAt`,
  `stateInfo` ni modelo. ⚠ **El backend toma `COMPLETED` como enrolado** (`DeviceSwapService::deviceStatus`, ya en qa y
  lab): con la plataforma real, la revisión en vivo del backoffice diría «ya está enrolado» para cualquier IMEI libre.
  Candado (`statusOf`) ya lo distingue.
- **Enrolar uno sin teléfono:** HTTP 201, `enrollmentStatus` COMPLETED, `serviceStatus` INPROGRESS, en 1,7–2,3 s. Después
  la consulta trae `createdAt`, el modelo que la plataforma deduce del TAC (35031479: Samsung SM-F976B), `stateInfo`
  **Idle**, «Ready For Use» en `transitionState` y `transitionQueue`, y `serviceDetails` INVENTORY.
- **Liberar un equipo así no se puede por el gateway:** HTTP 200 con `success: false`, `external_service_error` y «Releasing
  a device in READY_FOR_USE state under POSTPAID requires reason='SOLD_FOR_CASH' to confirm the device was sold for
  cash». El pedido del gateway tiene `reason` (`dto/release.go`) pero su API no lo expone y nunca lo manda
  (`ToReleaseRequest`). En un cambio de verdad el equipo viejo está activo (`Active`), no `READY_FOR_USE`: liberar uno
  activo sigue sin medir.
- Quedaron enrolados en la tenant de pruebas los virtuales 1 (`350314793142820`, sin poder liberarse por lo de arriba:
  queda como «falta liberar» en Candado, que no deja otro cambio en qa mientras tanto) y 2 (`350314792195282`, hoy el
  celular). Los otros ocho sólo se consultaron.

El simulador quedó igual a eso: un IMEI desconocido vuelve como un ítem sin estado, un equipo enrolado por la API queda
`Idle` con «Ready For Use» hasta que el teléfono se conecta («El teléfono se conectó», que ahora también lo configura) y
liberarlo antes da el mismo rechazo. Ensayado así con un Candado y un gateway QA aparte.

**La barra izquierda en qa y los virtuales listos (desde el 2026-12-04, `server/qa_inventory.go`, `server/qa_generate.go`).**
La barra se titula «Teléfonos · qa» y tiene dos vistas plegables, como el Explorer de VS Code. Arriba, **«Enrolados en Trustonic»** (los que están en la lista de la plataforma): el Redmi y los virtuales **listos** (Ready For Use), que son los únicos que sirven como
equipo actual de un cambio; tocar una tarjeta la pone de actual. Un candado (apagado en un virtual) y un ícono de estado.
En su cabecera, **«+ Buscar»** busca equipos listos
(desde el 2026-12-07, decisión de Miguel; `server/qa_hunt.go`, `POST /api/qa/hunt`, `bin/candado qa hunt --yes`). Llegar a
listo es azar, así que en vez de enrolar de a uno y esperar:
- arma **50 IMEI virtuales** que no están en la lista (los mismos TAC del +) y los enrola **de a 8** a la vez, sin
  escribirlos todavía en `qa-phones.json`; un 429 se reintenta a los 5 s;
- consulta cada 10 s a todos los que esperan; el que llega a listo entra a la lista («Generado <modelo> · N», con la nota
  de cuánto tardó) y sube a «Enrolados en Trustonic»;
- **no tiene tope** (desde el 2026-12-07, segunda decisión de Miguel; hasta ese momento paraba al juntar 3 y se llamaba
  «+3»): si pasa **un minuto** desde el último enrolado de la tanda, va otra, y así hasta que la frenen (techo de 20
  tandas, ~1.000 IMEI, por si nadie lo hace). Por consola `--want N` sigue parando en N; `--want 0` es como el botón;
- los virtuales de la lista que ya estaban en cola (menos el actual) entran a la espera desde el principio y cuentan;
- al frenarla, los que quedaron en cola se miran **4 minutos** más (el que llega entra igual) y los demás van a
  `retired` con el motivo: enrolados y en cola, no sirven ni como actual ni como nuevo.
Mientras busca, el botón dice **listos/lanzados** («2/150») y **un toque la frena** (no se mandan más tandas): pasa a un
reloj con lo que le queda a la cola, y ahí ya no hace nada. Una recarga de la página la retoma. Nunca bloquea ni
desbloquea: sólo enrola y consulta.

Abajo, la vista **«Por enrolar»**: sólo los **libres** (la plataforma no los tiene), que son los IMEI nuevos que gasta un
cambio; plegable y con el alto arrastrable desde su borde de arriba, como la consola. Uno se toca para usarlo como IMEI
nuevo. Su único ícono, el **+**, agrega 10 IMEI virtuales a `qa-phones.json` (`POST /api/qa/generate`): el TAC de un
modelo Samsung ya probado (S26 35003045, S26+ 35003246, S26 Ultra 35000977, Z Flip 8 35925786, S25 Edge 35200732), 6 de
serie al azar y el dígito de Luhn. Hasta el 2026-12-07 también había un ▶ (enrolar todos los libres y esperarlos 4
minutos), un escudo por tarjeta y un tacho para los que quedaban en cola: los reemplazó la búsqueda («+ Buscar»). `POST /api/qa/retire`
sigue en el servidor.
Lo que pasa va a la **«Consola · equipos de prueba»** de abajo (generar, cada tanda de la búsqueda, cada listo, los que quedaron en cola).
`vite.config.js` ignora `qa-phones.json`, para que escribirlo no recargue la página.

⚠ **Llegar a listo es azar.** Enrolar siempre da 201 y deja el equipo Idle con «Ready For Use» en cola; esa transición
se completa en algunos y en otros nunca. Medido el 2026-12-04: ~1 de cada 5 en tandas chicas, 3 de 56 en una grande;
los generados igual que los de imei.info, y ningún modelo se destaca. Algunos llegan pasado el minuto. El 2026-12-07,
con el +3: **0 de 160** (150 nuevos en 3 tandas más los 10 que ya estaban en cola) al minuto de cada tanda, y los 160
seguían Idle con «Ready For Use» en cola un minuto después de frenarla; ese día la plataforma no pasó ninguno a listo. Cada cambio de
IMEI gasta un listo (se libera, con `reason=SOLD_FOR_CASH`, que en Ready For Use es obligatorio) y un libre (queda
enrolado). Candado no deja pedir un cambio si el actual tiene algo en cola (liberar falla con `DEVICE_INVALID_STATE`).

**Los listos para mostrar el cambio en LAB** (desde el 2026-12-07; `harness/dev/lab-imei.ts`, por `bin/candado`):
`bin/candado qa ready` lista los virtuales listos (de `/api/qa/inventory?fresh=1`) y si alguno ya es el equipo de un
crédito en la base compartida; `bin/candado qa assign <solicitud> [--imei <listo>]` muestra qué cambiaría y, con `--yes`
e `I_KNOW_THIS_TOUCHES_SHARED_DEV=1` exportado a mano, le pone a esa solicitud un listo como equipo actual (una fila de
`user_request_products`) y lo anota en `qa-phones.json` (`credit`). `bin/candado qa otp <solicitud>` trae el código del último cambio pedido: el backend sólo guarda el hash, así que se lee de Slack #qa-messages con `bin/pg slack history` (desde el 2026-12-09). Nunca enrola, libera, bloquea ni desbloquea. El
recorrido de la demostración, en la tarea `cambio-imei-garantia` §«Cómo se comprueba». Medido el 2026-12-07: 16
listos (varios de los que el +3 dejó en cola pasaron a listo después).

**Para correrlo en la plataforma real con el Redmi** (decisión de Miguel, 2026-12-04: el cambio completo en qa): un segundo
teléfono de pruebas en `qa-phones.json`, que Duncan confirme si un IMEI liberado se puede volver a enrolar (si no, el
Redmi sale para siempre de la tenant), y `"release": true` a mano en ese archivo. Avisarle antes a quien tenga los dos
teléfonos.

## Lo que falta

- El escaneo con cámara (`imei/scan`): `imei-screen` va por el formulario manual.
- Contrastar con LB One real lo que falta: una orden con otra en cola (con el teléfono sin datos) y liberar, que en qa
  sólo corre dentro del cambio y espera el segundo teléfono y el permiso (arriba).
