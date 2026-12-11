---
id: 147
title: "Cambio de IMEIs"
stage: evaluation
created: "2026-12-02T14:34:24-05:00"
knowledge: [device-lock-platform, device-locking, device-imei-validation, backoffice-merchants]
jira: [CORE-654]
jira_title: "Cambio de IMEIs"
chat: ['#cambio-de-equipo']
ramas: legacy-backend:CORE-654, frontend-monorepo:CORE-654, merchant-gateways:CORE-654, infrastructure:CORE-654
---

## Pendientes

**Lo que queda es producción.** El cambio está probado en qa y en lab: en el backoffice de desarrollo (el gateway del
backoffice apunta a `leg-lab`), Duncan hizo cuatro cambios de punta a punta con la plataforma de bloqueo real y el
código equivocado da el error en el acto (2026-12-10). Falta que llegue a producción y probarlo ahí. No se abren PRs a `main`:
lo lleva el paso a producción de la compañía (`qa` → `main` en los monolitos y el front, `develop` → `main` en los
microservicios, que no tienen qa); las cuatro casillas «Próximo despliegue» se comprueban después de ese paso. Las decisiones de producto de abajo no frenan la salida: ajustan lo que ya anda.

- [x] Backend del cambio en `feature/CORE-654-imei-change` (legacy-backend, local, `ae3a6fa76`): rutas, servicio,
  historial `device_swaps` y los Specs S1–S8 pasando contra Candado (ver la pila).
- [x] Deshacer que puede quedar pendiente (`undo_pending`, con `pending_actions`) y el reintento solo de lo pendiente
  (`device-swaps:retry` cada 10 min, tope `max_retries` = 144 → `needs_attention`): legacy-backend `72473ca2c`, front
  `927c25a8e`. 30 tests; probado en el backoffice local contra Candado con transiciones (ver la pila).
- [ ] Confirmar con producto qué es un crédito «elegible»; hoy: vigente, de path IMEI, con equipo y sin bloqueo en
  vuelo (Cómo se ataca, 2). Termina con la regla confirmada o ajustada.
  Depende de: Manuela Romero — regla de elegibilidad.
- [ ] Decidir si el OTP pasa al `otp-service` (como el del pagaré) o se queda propio del cambio; termina con la
  decisión y, si cambia, el código ajustado. Hoy: propio, con hash, 10 min y 3 intentos.
- [ ] Pedir la plantilla de WhatsApp con el copy de la historia («Continúa con tu solicitud de cambio de
  dispositivo…»); hoy el copy va por SMS y por WhatsApp sale la plantilla de autenticación. Termina con la plantilla
  aprobada y su fila en la tabla del messaging-service.
- [x] Tests de feature del servicio con `Http::fake` — `DeviceSwapServiceTest` (13) en `ce4fb349c`; romper el orden o
  las compensaciones los hace fallar (ver la pila).
- [x] ~~Probar el cambio en Trustonic real con dos teléfonos físicos~~: se deja (decisión de Miguel, 2026-12-10). La
  plataforma real ya se probó con virtuales; liberar un equipo `Active` lo mide la prueba en producción. Lo que se había
  armado: Ya hay: bloquear y desbloquear medidos en el
  teléfono de Duncan desde el modo QA de Candado (`make candado-qa`), y el segundo teléfono de Q confirmado fuera de la
  plataforma (ver la pila). Viejo = `866572078715985` (Duncan), nuevo = `866572078698421` (Q, IMEI 1). Falta, en orden:
  1. ~~preguntarle a Duncan si un IMEI liberado se puede volver a enrolar~~: medido, NO (409 al re-enrolar un
     virtual recién liberado, ver la pila): el teléfono de Duncan no se libera;
  2. armar el cambio en la pestaña «Cambiar el IMEI» de Candado en qa: los dos IMEI en `CANDADO_QA_IMEIS`, enrolar y
     liberar sólo dentro del cambio y con confirmación;
  3. correrlo con los dos teléfonos prendidos y con datos, y Duncan y Q contando qué ven: enrolar el nuevo → consultarlo
     (tiene que traer modelo) → liberar el de Duncan.
  Termina con el cambio medido en la pila. ⚠ Para un IMEI desconocido el gateway dice `COMPLETED`: se mira el modelo.
  Depende de: Duncan — si el IMEI liberado se re-enrola.
- [x] Que revisen y mergeen el arreglo de `stateInfo` (el estado se lee de ahí, no de `lockStatus`):
  [#2210](pr:legacy-backend#2210) a qa y [#2211](pr:legacy-backend#2211) a lab. Termina mergeados.
- [ ] Mandarle a Trustonic las preguntas que la documentación pública no contesta: si rechaza otra acción mientras hay
  una transición pendiente, cuánto tarda en aplicarse, si acepta liberar un equipo con un desbloqueo pendiente y si
  tiene su propio intercambio de IMEI. Hasta entonces mandan las premisas P1–P3 de `candado/CLAUDE.md` (2026-12-03).
  Termina con las respuestas y las perillas de Candado ajustadas a ellas.
  Depende de: quien maneje la cuenta de Trustonic — el canal con ellos.
- [x] La pestaña «Cambio de equipo» en la ficha del comercio (frontend-monorepo `feature/CORE-654-imei-change`,
  `62f282c24`): buscar por celular, estado del equipo en la plataforma, IMEI actual e IMEI nuevo, el código del cliente y
  el flujo de pasos en vivo con el paso donde se rompió. Probada en local contra Candado (ver la pila).
- [x] Revisión en vivo del IMEI nuevo, «Revalidar el crédito» como primer paso y el registro con el historial del
  crédito, primero en Candado y después en el backoffice (legacy-backend `606774c62`, frontend-monorepo `b4375b8ca`,
  locales sobre `feature/CORE-654-imei-change`, sin PR). Probado en el backoffice local contra Candado (ver la pila).
- [x] Pasar esos commits por Goldfish y abrir los PRs contra qa desde `feature/CORE-654-imei-live-check`:
  [#2226](pr:legacy-backend#2226) y [#1674](pr:frontend-monorepo#1674) (ver la pila).
- [x] Llevar los dos a `lab` desde `feature/CORE-654-imei-live-check-lab`: [#2227](pr:legacy-backend#2227) y
  [#1675](pr:frontend-monorepo#1675), con el mismo código y los tests corridos sobre lab (ver la pila).
- [x] Los cuatro mergeados el 2026-12-04: [#2226](pr:legacy-backend#2226) y [#1674](pr:frontend-monorepo#1674) en qa,
  [#2227](pr:legacy-backend#2227) y [#1675](pr:frontend-monorepo#1675) en lab.
- [x] [authz-policies#78](https://github.com/Creditop-SAS/authz-policies/pull/78) (la fila de `imei-check` con
  `merchant:view_devices`) llegó al autorizador de desarrollo: el 2026-12-10 la revisión en vivo del IMEI nuevo dio
  «Válido» en el backoffice de desarrollo en los cuatro cambios de Duncan (ver la pila).
- [x] Mergeado el 2026-12-04 el arreglo del IMEI desconocido: [#2232](https://github.com/Creditop-SAS/legacy-backend/pull/2232)
  (a qa) y [#2233](https://github.com/Creditop-SAS/legacy-backend/pull/2233) (a lab). «Existe» pide `createdAt` o
  `stateInfo`; ya probado contra la plataforma real (ver la pila). Termina con los dos mergeados y la revisión en vivo
  dando verde a un IMEI libre en el backoffice de qa.
- [x] [merchant-gateways#7](https://github.com/Creditop-SAS/merchant-gateways/pull/7) (el `reason` opcional del
  release) mergeado a `develop` el 2026-12-04 y desplegado por «Deploy … to Development Environment» (el gateway sólo
  tiene ese despliegue y el de producción: qa y lab usan el de desarrollo).
- [x] Mergeados el 2026-12-04 el motivo al liberar y el «liberado no es enrolado» en el backend:
  [#2239](https://github.com/Creditop-SAS/legacy-backend/pull/2239) (a qa) y
  [#2240](https://github.com/Creditop-SAS/legacy-backend/pull/2240) (a lab). Se puede desplegar antes que el gateway
  (ignora el campo). Desplegados en qa y lab (Actions ✓, 20:38 y 20:53). La prueba en qa es el pendiente de abajo.
- [x] El cambio de punta a punta en el backoffice de desarrollo con virtuales: el 2026-12-10 Duncan hizo cuatro (cambios
  6 a 9, CeluTest, créditos 505621 a 505624) con IMEI virtuales listos puestos con `bin/candado qa assign`: los cuatro
  `completed`, con los seis pasos en verde y el anterior liberado; el código equivocado y el IMEI de otro crédito se
  frenaron. Su informe, en [CORE-1113](jira:CORE-1113) (ver la pila). ⚠ Un virtual listo está en Ready For Use; liberar
  un equipo real `Active` sigue sin medirse (pide un teléfono físico).
- [x] Mergear el freno del equipo sin activar: legacy-backend [#2267](https://github.com/Creditop-SAS/legacy-backend/pull/2267)
  (qa) y [#2268](https://github.com/Creditop-SAS/legacy-backend/pull/2268) (lab), frontend-monorepo
  [#1705](https://github.com/Creditop-SAS/frontend-monorepo/pull/1705) (qa) y
  [#1706](https://github.com/Creditop-SAS/frontend-monorepo/pull/1706) (lab), mergeados y desplegados el 2026-12-09.
  Visto en lab ese día (CeluRD Test): la 505585 (equipo enrolado el 12-07, en cola) dice «Enrolado → Sin activar»; la
  502008 (virtual listo) dice «Enrolado → Desbloqueado → Liberado», los dos últimos en gris, con el IMEI nuevo
  habilitado. La 505585 tiene además su cambio 2 (`device_swaps` 2) en `release_pending` desde el 12-07: el anterior,
  `352007327140595`, es un virtual que se enroló a las 12:24 y se puso como equipo del crédito un minuto después, antes de
  llegar a listo (Idle con «Ready For Use» en cola). Sin teléfono no se va a activar nunca: es el caso que este freno
  impide ahora, y el de la decisión de producto de abajo. Reintentos: 1 en dos días, aunque `device-swaps:retry` está
  agendado cada 10 min (`app/Console/Kernel.php:35`): el despliegue de lab (`main-lab.yaml`) sólo actualiza el servicio
  web, y el de prod nombra además `legacy-backend-scheduler`. Que lab no tenga scheduler no se confirmó en AWS.
- [ ] Correr en producción los cambios por garantía que pidió Viviana Gómez (6 créditos de CREDIMOVIL) con
  `artifacts/imei-swap/imei-swap.php` (instrucciones en su `README.md`): primero el modo sólo-mirar, Miguel revisa la
  salida, después `--apply`. Termina cuando el resumen dice «completado» (o «el anterior queda enrolado» con
  `--leave-old`) en los seis. Depende de: Viviana — confirmar el IMEI registrado de la 506440 y el nuevo de la 581391
  (los dos que escribió no son válidos); Oscar o Laura — correrlo en producción.
- [ ] Decidir qué se hace con un equipo que no se va a activar nunca (uno dañado de fábrica): los PR de arriba eligen «no
  se cambia hasta que se active» y el caso se resuelve a mano. Depende de: producto — dejarlo así, o cambiarlo igual y
  liberar el anterior con `reason=SOLD_FOR_CASH` (en Idle con cola la plataforma contesta `DEVICE_INVALID_STATE`: está
  por verse si con el motivo pasa).
- [x] Con el código equivocado, la pestaña muestra el error apenas contesta el servidor y no pinta el flujo en curso
  ([#1720](pr:frontend-monorepo#1720) en qa y [#1721](pr:frontend-monorepo#1721) en lab, mergeados): probado en el
  backoffice de desarrollo con el cambio 10 de la 505621 (ver la pila). Duncan lo volvió a probar con el cambio 11 de
  la 505621 y cerró la observación en [CORE-1113](jira:CORE-1113) (ver la pila).
- [ ] Mostrarle la pestaña a Joel y ajustar la forma si la quiere distinta.
  Depende de: Joel — su visto bueno.
- [x] (Andan en desarrollo: los cuatro cambios de Duncan pasaron por ellas el 2026-12-10; los roles `operaciones` y
  `lectura` ya están en `main` de authz-policies.) Pedir el permiso nuevo en `authz-policies` y las rutas en el API gateway (infrastructure); termina con las
  nueve rutas (devices, devices/{ur}, devices/{ur}/imei-check, swap, device-swaps, device-swaps/{id}, confirm,
  retry-release, retry-undo) detrás
  de un permiso en dev. El borrador para cada repo: `artifacts/permisos-y-rutas.md`.
  Depende de: Joel — qué roles ven la pestaña y cuáles pueden cambiar un equipo.
- [x] Pasar las ramas por Goldfish y abrir los PRs contra qa: [#2204](pr:legacy-backend#2204) y
  [#1647](pr:frontend-monorepo#1647) (ver la pila).
- [x] Los dos PRs mergeados en qa y la migración `device_swaps` corrida en la base compartida (sólo la de la tarea).
- [x] Los PRs en `lab` y las nueve rutas en el gateway del backoffice de desarrollo: la pestaña se usa en el backoffice
  de desarrollo y el 2026-12-10 corrieron ahí los cuatro cambios de Duncan (buscar, revisar, pedir, confirmar).
- [x] Producción, backend: el release del 2026-12-09 ([#2278](pr:legacy-backend#2278)) se mergeó y `v0.6.77` se
  desplegó ese día; las dos migraciones de `device_swaps` corrieron (batch 260) y la tabla existe con
  `old_product_id` y `new_product_id` (ver la pila). Revisado esa tarde: legacy-backend no dañó nada (errores a la baja,
  ninguno de base, solicitudes al mismo ritmo) y `device-swaps:retry` corre cada 10 minutos sin error. Lo que sí falló
  ese día es identity-service `v0.0.8`, desplegado aparte (ver la pila).
- [ ] **Próximo despliegue**, pantalla: que el backoffice de producción se despliegue con la pestaña. El front del release
  ([#1709](pr:frontend-monorepo#1709)) se mergeó, pero «Deploy Backoffice Production» falló en el escaneo de
  vulnerabilidades (`cross-spawn` 7.0.6, CVE-2026-137199, con arreglo en 7.1.0) y no llegó a publicar. Termina con ese
  despliegue en verde y la pestaña «Cambio de equipo» visible en la ficha de un comercio en producción.
  Ya está en `qa`: cross-spawn 7.1.2 llegó con «traer lab a qa» ([#1715](pr:frontend-monorepo#1715)); `main` sigue en
  7.0.6 (medido el 2026-12-10). Lo arregla el próximo release `qa` → `main`, que lleva además #1720.
  Depende de: el próximo paso a producción (`qa` → `main`).
- [ ] **Próximo despliegue**, gateway: que las nueve rutas sean alcanzables. Hay dos caminos y sólo va uno:
  1. [infrastructure#464](https://github.com/Creditop-SAS/infrastructure/pull/464) (Joel, abierto, con el plan en
     verde): pasa `/legacy-api/backoffice/` de producción a cinco `{proxy+}` y con eso las publica sin enumerarlas;
  2. **PENDIENTE DE SUBIR**: la rama local `feat/CORE-654-device-swap-routes-prod` de infrastructure (commit
     `cf2e755`, sin push ni PR) las enumera una por una. El texto del PR está en
     `artifacts/pr-infrastructure-device-swap-routes-prod.md` y el parche en
     `artifacts/infrastructure-device-swap-routes-prod.patch`. Choca con #464: si #464 se mergea, se descarta.
  #464 se mergeó el 2026-12-09 (21:17 UTC): la rama local queda descartada. Falta comprobarlo: termina con
  `GET …/merchants/{merchant}/devices` contestando 200 desde el backoffice de producción.
- [ ] **Próximo despliegue**, permiso: que `imei-check` deje de estar negada. Es la única de las nueve que no está en
  `routes.json` de `main` de authz-policies; llega con
  [authz-policies#79](https://github.com/Creditop-SAS/authz-policies/pull/79) (`develop` → `main`, abierto) y el
  workflow «Release policies» sobre `main`. Los roles ya están en `main`: `operaciones` tiene `view_devices` y
  `swap_device`, `lectura` sólo `view_devices`. Termina con la revisión en vivo del IMEI nuevo dando verde en
  producción. #79 se mergeó el 2026-12-09 (21:40 UTC); falta comprobar que «Release policies» la publicó.
- [ ] **Próximo despliegue**, gateway de bloqueo: el motivo al liberar ([#7](pr:merchant-gateways#7)) ya está en
  `develop`, que es donde tiene que estar (el gateway no tiene qa); producción sigue en `v0.0.5` de junio. No se abre PR
  a `main`: lo lleva el paso a producción de la compañía, que pasa `develop` → `main` en los microservicios. Termina con
  un cambio hecho desde el backoffice de producción que libera el equipo anterior sin quedar pendiente.
  Depende de: el próximo paso a producción.
- [ ] **Probar el cambio en producción**, con las cuatro piezas de arriba desplegadas: un cambio por garantía real desde
  la pestaña del backoffice de producción (el primero, uno de los seis de Viviana). Es la primera vez que se libera un
  equipo `Active`. Termina con el cambio `completed` en `device_swaps` de producción, el equipo nuevo enrolado y el
  anterior liberado en la plataforma, en la pila.
  Depende de: Oscar o Laura — hacerlo en producción (Claude sólo lee ahí).

## Objetivo

Desde el **backoffice nuevo, en la sección Comercios** (decisión de Joel, 2026-12-02; no el admin de
legacy-application que nombra la historia), sobre un crédito CreditopX del comercio con IMEI enrolado en Trustonic,
permitir cambiar el dispositivo por garantía: el usuario de staff escribe el IMEI nuevo, el cliente confirma con un OTP (SMS + WhatsApp),
y el backend enrola el nuevo en Trustonic con la **misma tenant del crédito original**, comprueba que quedó
enrolado, asocia el nuevo al crédito, libera el IMEI viejo y conserva el viejo en un histórico auditable. Nunca debe quedar el viejo liberado sin
el nuevo enrolado.

## Dónde se toca

Contexto leído en [knowledge:device-locking](knowledge:device-locking) y
[knowledge:device-imei-validation](knowledge:device-imei-validation); lo siguiente se miró en `origin/main` el
2026-12-02 (legacy-backend `79dd0ff5c`, legacy-application `cb3e2f541`, frontend-monorepo `e7ab1173b`).
Cómo está armado el backoffice: [knowledge:backoffice-merchants](knowledge:backoffice-merchants).

- **La ficha del comercio en el backoffice** (`apps/backoffice`, ruta `merchants/:merchantId`, sólo staff, pool de
  staff): la vista es `MerchantDetailView` del paquete `@creditop/backoffice-merchants`
  (`modules/backoffice/merchants`), y sus pestañas están en
  [MERCHANT_TABS](repo:frontend-monorepo/modules/backoffice/merchants/src/lib/navigation/merchant-tab.ts#L7)
  (`health`, `details`, … `ranking`): ahí entra una pestaña nueva. La ruta exige `merchant:view`.
- **El backend del backoffice**: `Modules/Backoffice/routes/backoffice.php` de legacy-backend, bajo `/api/backoffice`
  (el BFF la publica como `api/backoffice/*` con el token de staff). El grupo exige `cognito.token:staff` y
  `ResolveBackofficeActor`; el permiso de cada ruta lo evalúa el authorizer del gateway con `authz-policies` y la
  pantalla esconde la acción con `useCan`: el controlador no chequea nada propio
  ([backoffice.php](repo:legacy-backend/Modules/Backoffice/routes/backoffice.php#L346)). Las rutas nuevas van en
  `Route::prefix('merchants')`, p. ej. `/merchants/{merchant}/devices…`, y el permiso en
  `authz-policies/policies/resource_policies/merchant.yaml`.
- **Admin de legacy-application (descartado como lugar, sirve de referencia)**: la pestaña «Gestionar» del crédito
  CreditopX en
  [RequestDetail.vue](repo:legacy-application/resources/js/pages/admin/requestsCreditopX/request-detail/RequestDetail.vue#L794),
  que es lo que nombra la historia.
- **Lo que el admin ya hace con equipos**: `deviceManagement` y `devicePinUnlock` en
  [CreditopXRequestHistoryController](repo:legacy-application/app/Http/Controllers/Admin/CreditopXRequestHistoryController.php#L920)
  (rutas `device-management*` en `routes/admin.php`), que reenvían `imei` y `trustonic_tenant_key` del request a
  `/api/partners/*` de legacy-backend y auditan en `device_lock_audits`. Ojo: esos endpoints de legacy-backend no
  autentican ni comprueban que el IMEI sea del comercio (ver [knowledge:device-locking#bloqueo-y-desbloqueo-manual](knowledge:device-locking#bloqueo-y-desbloqueo-manual)).
  La regla de tenant de la historia pide lo contrario: la tenant sale del crédito, no del request.
- **Enrolar**: `AlliedProductService::enroll` en
  [Modules/Partner](repo:legacy-backend/Modules/Partner/App/Services/AlliedProductService.php#L58): `POST
  /device-locking/devices/enroll` y luego `GET /device-locking/devices/status` (de ahí salen nombre/modelo = el
  «producto»). El orden importa: el equipo queda inscrito afuera antes de guardar la fila.
- **Liberar**: [DeviceLockingApiClient::releaseDevices](repo:legacy-backend/app/Services/DeviceLockingApiClient.php#L63)
  (`PUT /device-locking/devices/release`, cabecera `X-Lb-Tenant-Id`). Hoy lo usa el ciclo de liberación de créditos
  pagados (`app:unroll-devices-paid`, estados `pending_release` / `released` en `device_locks`).
- **Dónde vive el IMEI del crédito**: `user_request_products.imei` (no `user_request_device_info`); la tenant en
  `allieds.trustonic_tenant_key`.
- **No existe** en ninguno de los dos monolitos ni en frontend-monorepo nada de «cambio de IMEI» ni histórico de IMEI
  (`git grep` de `change.?imei|imei_history|previous_imei|replace.?imei` sin resultados).

## Cómo se ataca

Rama `feature/CORE-654-imei-change` de legacy-backend, desde `qa` (worktree `legacy-backend-CORE-654-imei`). Decisiones
tomadas el 2026-12-02 tras la revisión en frío (la pila dice por qué); lo que sigue abierto está en Pendientes.

1. **Rutas** (`Modules/Backoffice`, prefijo `merchants`, detrás de `cognito.token:staff` + `ResolveBackofficeActor`):
   - `GET  merchants/{merchant}/devices?q=` — los créditos vigentes del comercio con IMEI (para la pestaña).
   - `POST merchants/{merchant}/devices/{userRequest}/swap` `{new_imei}` — valida y manda el OTP; crea la fila del
     historial en `pending_otp`.
   - `POST merchants/{merchant}/device-swaps/{swap}/confirm` `{otp}` — valida el OTP y ejecuta.
   - `GET  merchants/{merchant}/device-swaps?user_request_id=` — el historial.
2. **Elegible** (hasta que producto diga otra cosa): la solicitud es de ese comercio, su entidad es de path `IMEI`,
   tiene un producto con `imei`, el crédito CreditopX está vigente (`creditop_x_requests_history.status = 1`), el
   comercio tiene `trustonic_tenant_key`, y no hay un bloqueo en vuelo (`pending`, `pending_release`) ni otro cambio
   abierto de esa solicitud.
3. **IMEI nuevo**: 15 dígitos, Luhn, distinto del actual, sin otro crédito vivo con ese IMEI y **no enrolado en la
   tenant** (consulta de estado al gateway en `start`).
4. **Tenant**: la del comercio del crédito (`allieds.trustonic_tenant_key`), nunca del cuerpo. Si el último bloqueo
   del equipo viejo se mandó con otra (`device_locks.tenant_key_sent`), se corta: la tenant cambió y liberar con la
   nueva fallaría o tocaría otra cuenta.
5. **OTP** (propio del cambio, mientras no se decida usar el `otp-service`): 6 dígitos, guardado con hash, vence a
   los 10 minutos, 3 intentos. Va al `users.cell_phone` del titular con el indicativo y el ISO del país del comercio,
   por `sendOtp(…, sendSms: true)` (plantilla de autenticación por WhatsApp + SMS), y aparte el copy de la historia por
   SMS (`sendSms`). Se guarda el texto, los canales y el resultado del envío.
6. **Ejecución** (en `confirm`, con un candado por solicitud), lo irreversible al final:
   1. consultar el viejo y el nuevo en el gateway (el viejo enrolado; el nuevo no);
   2. enrolar el nuevo (`DeviceLockingApiClient::enrollDevice`, nuevo; NO `AlliedProductService::enroll`, que escribe
      la base) y consultar su nombre o modelo → si falla, corte sin cambios afuera;
   3. si el viejo estaba bloqueado: bloquear el nuevo (el crédito sigue en mora) y desbloquear el viejo → si falla,
      liberar el nuevo y, si hacía falta, volver a bloquear el viejo;
   4. **en transacción**: `user_request_products.imei` al nuevo, el bloqueo vivo del viejo a `unlocked`, el del nuevo
      como fila `locked` (si se bloqueó), el historial en `releasing` → si falla, compensar como en 3;
   5. liberar el viejo → si falla, el historial queda en `release_pending` con el error: el crédito ya está bien (el
      nuevo enrolado y en la base) y el viejo sigue gestionado; se reintenta solo (`device-swaps:retry`, cada 10 minutos) o con `retry-release`.
   Deshacer va en orden: volver a bloquear el viejo, desbloquear el nuevo y liberarlo (esto último espera al
   desbloqueo). Lo que la plataforma rechaza porque el teléfono no aplicó todavía una orden queda en `pending_actions`,
   el historial en `undo_pending`, y se reintenta igual. Después de `backoffice.device_swaps.max_retries` intentos
   (144, un día) pasa a `needs_attention`, para resolver a mano.
7. **Historial** (`device_swaps`): solicitud, producto, comercio, tenant usada, IMEI y equipo anterior y nuevo, quién
   pidió y quién confirmó (staff), fechas de pedido, OTP enviado y validado, canales y texto del OTP, resultado del OTP,
   cada paso con la respuesta del gateway, fecha efectiva y el motivo de una falla.
8. Front (frontend-monorepo) y permiso (`authz-policies`): después, con su PR cada uno.

## Specs

- S1 · `start` con un IMEI que no pasa Luhn, igual al actual, o de otro crédito vivo: 422 y sin fila nueva.
- S2 · `start` sobre una solicitud de otro comercio: 404.
- S3 · `start` válido: fila `pending_otp`, y un OTP en el buzón de Candado al celular del titular.
- S4 · `confirm` con OTP equivocado: 422, sin ninguna llamada a `upload`, `unlock` ni `release` en Candado; al tercero,
  la fila queda `otp_failed`.
- S5 · `confirm` correcto con el viejo desbloqueado: el viejo `liberado` y el nuevo `enrolado` en Candado, la solicitud
  con el IMEI nuevo, la fila `completed`.
- S6 · igual con el viejo bloqueado: el nuevo `enrolado · bloqueado`, el viejo `liberado · desbloqueado`.
- S7 · falla al enrolar (`bin/candado fault upload`): nada cambia afuera ni en la base; fila `failed`.
- S8 · falla al liberar (`bin/candado fault release --times 3`): la solicitud con el IMEI nuevo, el viejo sigue
  enrolado en Candado, fila `release_pending`.

## Lo que se evaluó y NO se eligió

- **El admin de legacy-application** (la pestaña «Gestionar» del crédito, que es lo que dice la historia): Joel pidió
  el backoffice, que es lo que reemplaza al admin.
- **Que lo haga el comercio con su propia sesión** (asesor o admin del comercio): se descartó; lo hace staff desde
  la sección Comercios del backoffice.
- Reusar `/api/partners/*` tal cual: no sirve, toma la tenant del cuerpo y no autentica.

## Lo que NO entra

- Cambiar la tenant de la operación (la historia lo prohíbe).
- Créditos sin IMEI enrolado.

## Cómo se comprueba

**La pantalla, de punta a punta en local**: el backoffice de la rama contra el backend de la rama (`:8020`) y Candado;
cómo se arma, en `candado/CLAUDE.md` §«El backoffice local contra Candado». Prueba: la solicitud 468520 de CeluRD
Test, buscada por el celular 8091440900; las fallas se marcan con `bin/candado fail-at <paso>` y las pausas con
`bin/candado pace 1500`.

Local, contra Candado (#148): `bin/candado backend on` (legacy-backend local al gateway real y al buzón), y las
rutas con la sesión de staff del backoffice o una receta del harness que llame al servicio. Las fallas se provocan con
`bin/candado fault <op>`, y el estado afuera se lee con `bin/candado status` y `bin/candado calls`. Los tests del
módulo corren SOLOS y con ruta (`artisan test Modules/Backoffice/tests/Feature/DeviceSwap…`), nunca la suite entera.
En qa NO se libera nada sin un equipo de prueba acordado: liberar es irreversible.

**En lab, para mostrarlo (la sustentación).** Es el backoffice desplegado (`backoffice.dev.creditop.com`, cuyo API va a
legacy-backend de lab) contra la plataforma de bloqueo REAL de pruebas, con la base compartida. La plataforma sólo deja
liberar un equipo «listo» (Ready For Use, sin nada en cola), y los equipos de los créditos de lab casi nunca lo están:
por eso antes se le pone al crédito un IMEI virtual listo de Candado. El IMEI nuevo puede ser cualquiera válido. Cada
demostración gasta un listo (queda liberado) y deja al crédito con el nuevo, que no está listo: para repetir, otro
`assign`. Arriba: `make candado` y `make candado-qa` (Cockpit los levanta con Candado).

1. ¿Hay listos? `bin/candado qa ready` lista los virtuales listos y si alguno ya es el equipo de un crédito. Si no queda
   ninguno libre, «+ Buscar» en Candado busca hasta que la frenes (el botón dice listos/lanzados; `bin/candado qa hunt --yes` para en 3). Llegar a listo es azar y puede no dar.
2. Ponerle uno a la solicitud: `bin/candado qa assign <solicitud>` muestra qué cambiaría (el IMEI actual, el listo que
   toma y el UPDATE) sin escribir. Con el visto bueno de Miguel, en la shell:
   `I_KNOW_THIS_TOUCHES_SHARED_DEV=1 bin/candado qa assign <solicitud> --yes` (escribe UNA fila de
   `user_request_products` y anota el IMEI en `candado/qa-phones.json`; `--imei <listo>` elige cuál). Frena si la
   solicitud no tiene un único producto con IMEI, si el comercio no tiene tenant o si tiene un cambio sin cerrar.
3. El cambio, en el harness: Cockpit → Harness → Backoffice, selector «lab», receta «Cambio de equipo por garantía» con
   el comercio (270, CeluRD Test) y la solicitud; el IMEI nuevo vacío genera uno válido. La primera vez Miguel entra a
   mano y el panel guarda la sesión (`harness/.auth/backoffice-lab.json`). El código del cliente sale en Slack
   **#qa-messages**, y `bin/candado qa otp <solicitud>` lo trae (espera hasta 60 s): se escribe en el campo «Código».
   Termina en «Equipo cambiado».
4. Comprobarlo: `bin/pg sql --target qa --query "SELECT status, old_imei, new_imei FROM device_swaps WHERE user_request_id=<solicitud> ORDER BY id DESC LIMIT 1"`
   → `completed` con los dos IMEI.

Hecho así el 2026-12-07 con la solicitud 501917 (el detalle, en la pila). El panel y sus límites:
`harness/CLAUDE.md` §«Las recetas de backoffice en LAB».

## Referencias

- Jira: [CORE-654](jira:CORE-654) — reportada por Manuela Romero, Sprint 22.
- [knowledge:device-locking](knowledge:device-locking) · [knowledge:device-imei-validation](knowledge:device-imei-validation)


## Tarea (publicable)

## En una línea

Permitir desde el backoffice, en la sección Comercios, cambiar por garantía el dispositivo (IMEI) de un crédito CreditopX con Trustonic, con
confirmación del cliente por OTP.

## Por qué

Cuando un equipo financiado se cambia por garantía, el crédito queda asociado a un IMEI que ya no tiene el cliente, y
el bloqueo por mora apuntaría al equipo equivocado.

## Qué cambia

En la ficha del comercio del backoffice, una acción «Cambiar IMEI» sobre sus créditos con equipo: pide el IMEI nuevo, envía un OTP al cliente por SMS y
WhatsApp y, al validarlo, enrola el nuevo en Trustonic con la misma configuración del comercio y comprueba que
quedó enrolado, lo asocia al crédito, libera el equipo anterior y guarda el historial del cambio. Si el crédito
estaba en mora con el equipo bloqueado, el bloqueo pasa al nuevo.

## Alcance

Sólo créditos CreditopX con un IMEI enrolado en Trustonic. No cambia la tenant de la operación.

## Criterios de aceptación

- Sin OTP válido no se libera ni se enrola nada.
- Si falla Trustonic al enrolar el equipo nuevo, el usuario del backoffice ve el error y el crédito sigue con su IMEI original enrolado.
- Si falla al liberar el equipo anterior, el crédito ya queda con el IMEI nuevo enrolado y el anterior sigue enrolado
  en Trustonic; el usuario del backoffice ve que falta liberarlo y se reintenta solo hasta lograrlo.
- El crédito queda con el IMEI nuevo y el anterior queda en el historial con los datos de auditoría de la historia.
