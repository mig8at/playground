---
id: 155
title: "mimic: los servicios externos simulados en qa, escalón por escalón"
clase: proyecto
nivel: creditop
stage: work
created: "2026-12-15T18:45:00-05:00"
knowledge: [pre-approvals-service, mimic-service]
jira: []
jira_title: ""
ramas: [pre-approvals-service:refactor/lender-hosts-by-env-only, mimic-service:feat/formalization-netco-deceval, mimic-service:feat/ecommerce-store, legacy-backend:feat/mimic-testing-endpoints, mimic-service:feat/lender-pages-and-orders]
---

## Pendientes

Los escalones van en el orden en que el cliente pasa por la solicitud. Cada uno se arma y se prueba primero en LOCAL
(mimic en su espacio `local`, el backend y los servicios de la Mac apuntados a él, el caminador hasta el desenlace) y
recién después se lleva a qa, de a un servicio, con la aprobación de Miguel para cada cambio compartido. Un escalón no
empieza en qa hasta que el anterior pasa en qa.

### El lunes (2026-12-22): publicar, desplegar y probar en qa

Todo lo del viernes 19 quedó commiteado en local, sin subir, en tres ramas (medido contra su base ese día). Cada PR
pasa antes por Goldfish (`make goldfish-check … BASE=<base>`), lleva una descripción sin herramientas internas y se
publica sólo con el permiso de Miguel. Mimic y legacy-backend van juntos: los botones de Redirección y de Meddipay,
Welli y Prami usan el endpoint de pruebas del backend, que todavía no está en qa.

- [ ] **Publicar el PR de mimic-service**: rama `feat/lender-pages-and-orders` → `main`, 54 commits (punta `b26048c`).
  Trae las páginas con el estilo de shadcn/ui y el cambio de tema (sólo el ícono), la tienda con su ficha, los colores
  en la tarjeta y las fotos en PNG sin fondo sobre la base del tema, «Mis pedidos» en vivo con el recorrido por las
  entidades, la página de Redirección (que elige entre entidades), Brilla y Corbeta, el vencimiento de lo dictado a una
  página con su alargue, el `GET` del estado de una página, y que una tienda no se dicte sin lo obligatorio (el
  nombre, un producto y el token de la v1 o el de la v2), con el pie de la tienda que muestra los datos de la prueba. Termina con el PR mergeado. Depende de: Miguel — permiso.
- [ ] **Publicar el PR de legacy-backend**: rama `feat/mimic-testing-endpoints` → `qa`, 7 commits (punta `f06f2ee31`):
  el endpoint de pruebas que anota el resultado de una entidad (por pedido o por cédula, con `LenderConfirmed`), sólo con
  `MIMIC_ENABLED`, y la validación de pruebas con ADO. Termina con el PR mergeado en `qa`. Depende de: Miguel — permiso.
- [ ] **Publicar el PR de pre-approvals-service** (tarea 156): rama `feat/preapproval-reuse-live-order` → `develop`, 2
  commits (punta `87c280c`). Antes, lo que la 156 pide: preguntarle a Oscar por el `TODO` de Meddipay y avisarle a Joel
  el cambio de plan. Depende de: Miguel.
- [ ] **Comprobar el despliegue de Mimic**: `https://mimic.creditop.com/api/openapi.json` con el `GET` en la ruta de
  dictado de `ecommerce/store`, y `bin/mimic status store <hash>` contestando contra el desplegado. Lo dictado tiene que
  sobrevivir el despliegue, como con el #15.
- [ ] **Prender en qa lo que necesita el endpoint de pruebas**: `MIMIC_ENABLED` en el secreto de legacy-backend de qa.
  Depende de: Miguel — aprobar el cambio del secreto compartido.
- [ ] **Apuntar en qa el enlace de Addi a la página de Redirección de Mimic**, sólo en una sucursal de prueba (el
  `url_utm` de su credencial, base compartida de dev, qa y staging). Sistecrédito está apagada en qa (`status=0`). Al
  enlace no se le agrega nada (decisión de Miguel). Depende de: Miguel — aprobar el cambio en la base compartida.
- [ ] **Volver a dictar las tiendas de qa con fotos PNG**, si Miguel quiere: hoy sólo la de Pullman local (`e9409aff`)
  las tiene. Desde el despliegue, una tienda sin token no se puede dictar; las ya dictadas sin token siguen hasta vencer. Lo dictado al Mimic desplegado vale para todos los ambientes. Depende de: Miguel — tocar las tiendas de qa.
- [ ] **Probar en qa de punta a punta**: una compra por la tienda de Mimic que elija Addi, se apruebe en Redirección y le
  llegue el aviso a la tienda. Otra con Meddipay o Prami cerrada con el botón de «Mis pedidos», mirando que el modal del
  wizard cierre solo por el socket con `LenderConfirmed` (en local no se pudo ver: el backend lo manda al log). Termina
  con las solicitudes en un bloque.

Avisos que quedaron debiendo, sin fecha: a Santi, el #127 de pre-approvals (Bancolombia manda la cédula real fuera del
sandbox; lo hace Miguel). A Oscar, que su migración de Prami se aplicó a mano en qa el 2026-12-18. A Santiago, que Nequi
va a Mimic en qa. A infra, el permiso `s3:DeleteObject` de Mimic sobre su balde.

### Escalón 1 · Onboarding (centrales y validación de identidad)

- [x] (2026-12-15, lo cuenta Miguel) Dejar en qa el onboarding contra mimic: Ágil Data, Mareigua, TusDatos, Experian,
  CrossCore/Jumio, Evidente, ADO y el OTP. Las variables están en `GET mimic.creditop.com/api/spaces/qa`; mimic tenía
  189 dictados en qa ese día.

### Escalón 2 · Preaprobados (lo de mañana)

En local ya pasan, contra mimic y con la rama por host: Credifamilia, CrediPullman y Finandina cierran en 11; Crédito
365, Prami, Welli y Meddipay le pasan el cliente a la entidad (tarea 154, bloques del 2026-12-15). Al elegir la entidad,
el BACKEND también le habla: Prami recotiza y confirma (`PRAMI_HOST`), Meddipay confirma la orden (`MEDDIPAY_HOST`,
`MEDDIPAY_AUTH_HOST`), Welli consulta la solicitud (`WELLI_HOST`) y Crédito 365 su estado (`CREDITO365_API_URL`). En qa
hay que revisar esas variables además de las del servicio.

- [ ] En qa, apuntar a mimic por variable de entorno, de a una, las entidades que el servicio de
  preaprobados consulta afuera (medido el 2026-12-15 en la base de qa y en `GET mimic.creditop.com/api/spaces/qa`):
  - con mock en mimic y variable lista: Prami (12), Welli (23 y sus variantes 141, 142, 166, 215), Meddipay (39),
    Bancolombia BNPL (68) y Consumo (100), Flamingo (171), Credifamilia (24 y 216, rt=4, que también consulta por el
    servicio);
  - con mock en mimic pero SIN la variable del host en su lista: Crédito 365 (212). Hay que agregar
    `lending_products.credito365.api_url` en mimic antes;
  - Brilla (19, 123): su URL viene en la credencial de cada distribuidora, no en una variable;
  - sin mock en mimic: BCP Consumo (206) y BCP vehicular (207), que son de Perú;
  - tipo 1 en qa pero NO en prod: Banco de Bogotá (5, 133) y Su+pay (11) son tipo 0 en prod; SmartPay (153) es tipo 2.
    En local ya están como en prod. Compensar (47) es tipo 1 en los dos pero sin uso ni cliente en el servicio.
  Se lleva de a una (2026-12-16): ✔ Prami · ✔ Welli y Meddipay · Flamingo apuntada a mimic, probada sólo en local (en qa no tiene
  reglas para salir en una sucursal) · ✔ Bancolombia, BNPL y Consumo. ✔ Crédito 365 y Credifamilia, con el #126 ya desplegado (y una de Credifamilia cerrada entera en qa: 11 y radicada en mimic, con Deceval también en mimic). Siguen CreditopX y Finandina (sólo verificar).
  Termina con cada entidad del primer grupo consultando mimic en qa y aprobando y rechazando por dictado. Depende de:
  Miguel — aprobar cada cambio en los secretos compartidos.
- [ ] Llevar a qa las preaprobaciones de Credifamilia, Finandina y CrediPullman, de a una entidad (no todo el servicio
  de una vez). En local ya aprueban y rechazan con el servicio real. Termina con las tres aprobando y rechazando en qa por
  dictado. Depende de: Miguel — aprobar cada cambio en la configuración o los datos compartidos de qa.
- [ ] Decidir si Banco de Bogotá (5 y 133) y Su+pay (11) pasan a `response_type` 0, y SmartPay (153) a 2, en la base
  compartida, como en prod (medido el 2026-12-15 por nombre contra prod: son las únicas que difieren, además de Finandina,
  que en qa es 4 a propósito y en prod no tiene solicitudes). Con 1 el wizard
  la consulta al servicio de preaprobados, que no la conoce, y la tarjeta sale con error (29 veces en 7 días en qa;
  Rogans la tiene prendida). Depende de: Miguel — aprobar el cambio en la base compartida.
- [ ] Hacer más pruebas en local con la rama por host antes de publicarla. Termina con las
  corridas de las cuatro entidades en verde por los dos motores, el día del PR.
- [ ] Publicar el PR de pre-approvals-service (publicado el 2026-12-16: Creditop-SAS/pre-approvals-service#126) que deja mock o entidad real sólo por la variable del host de cada
  entidad (rama `refactor/lender-hosts-by-env-only`, probada en local; descripción en
  `artifacts/pr-hosts-by-env.md`). Termina con el PR mergeado en `develop` y, en el mismo despliegue, los hosts de
  Crédito 365 y Credifamilia apuntados a mimic en desarrollo, sin `LENDING_PRODUCTS_MOCK_ROUTING_*` y sin
  `mock_api_url` en las credenciales de Cencosud. Depende de: Miguel — cuándo publicarlo, y el cambio del secreto compartido.
- [x] Agregar a la lista de variables sugeridas de mimic las que faltan (Creditop-SAS/mimic-service#4, mergeado el 2026-12-16): `PRAMI_HOST` de legacy-backend y
  `lending_products.credito365.api_url` de pre-approvals-service, y sacar las de `mock_api_url`. Termina con el PR de
  mimic mergeado y `GET /api/spaces/qa` mostrándolas.

### Escalón 3 · Después de elegir la entidad (primero en local)

Los servicios externos que se llaman entre la elección y el desembolso. Hoy, en local, los contestan los mocks del
harness, no mimic (medido en el `.env` local de legacy-backend el 2026-12-15).

- [x] (2026-12-15) Medir qué servicio externo llama cada paso después del listado: en un cierre de Credifamilia,
  CrediPullman y Finandina en local, sólo Credifamilia llama afuera (Netco para la firma, Deceval para el pagaré); el
  pdf-mapper y form-service son internos. CreditopX cierra sin ningún externo después del listado. Wompi aparece sólo
  con cuota inicial.
- [x] (2026-12-16) Firma con Netco y pagaré con Deceval: en local ya contestan desde mimic (rama `feat/formalization-netco-deceval`
  de mimic-service, commit d0c0c8b, sin publicar) y Credifamilia cierra en 11 por los dos motores. Falta publicar el PR
  de mimic, desplegarlo y, en qa, apuntar `NETCO_BASE_URL` y `DECEVAL_SOAP_HOST` a mimic. Termina con Credifamilia
  cerrando en qa contra mimic. Depende de: Miguel — el cambio del secreto de qa.
- [x] (2026-12-15) Decidir cómo va Wompi (cuota inicial): **en qa, el sandbox real de Wompi**, que no cobra; no va a
  mimic (decisión de Miguel). El backend recalcula la cuota y el monto con lo que Wompi dice que se pagó, y mimic no
  guarda estado. En local sigue el mock del harness (:8112, `make harness-wompi`).
- [ ] Comprobar en qa que la cuota inicial cierra contra el sandbox de Wompi: una compra de CrediPullman con cuota
  inicial llega a 11. Termina con la solicitud en un bloque.
- [x] (2026-12-15) Ver si alguna entidad usa Payvalida: ninguna en prod (no hay lender con ese nombre y el código sólo
  lo cita en comentarios). Sale del plan.
- [x] (2026-12-15) Bancolombia en local contra mimic (rama `feat/formalization-netco-deceval` de mimic-service,
  commit 271afa1, sin publicar): todo lo que el backend le pide al banco en el canal QR, reconocido por el final de la
  ruta (los prefijos cambian por ambiente), y las dos páginas del banco devuelven al cliente al wizard solas. BNPL y
  Consumo cierran en 25 con código, por API y con navegador.
- [ ] En qa, Consumo por el canal QR va a chocar con el backend, no con mimic: fuera de producción el número de
  seguimiento del desembolso es fijo por escenario (`ApiBancolombiaLoanRequestBuilder.php:21`,
  `config/api_bancolombia_loan_requests.php`) y `lender_transactions` no admite dos iguales por entidad. La base
  compartida ya tiene `3mlGuokji` del 2026-06-23: la originación devuelve LOAN999 (llave duplicada) y la pantalla
  se queda en «procesando». Decidir con Miguel: borrar esa fila de prueba en qa, o arreglar el número en el backend.
  Depende de: Miguel.
- [x] (2026-12-15) Registrar la colisión del número de seguimiento de Consumo como trampa: F-255, con su mecanismo en `lender-integrations#bancolombia-fuera-de-produccion-cedula-y-seguimiento-fijos`.
- [x] (2026-12-15) Sistecrédito (rt 0, 256 en prod en 30 días): no necesita nada nuevo en mimic. Al elegirla el
  backend sólo redirige al cliente a la página de la entidad (`url_utm`); en local, Godentist y Amoblar dejan la
  solicitud en 3 sin ninguna llamada. La consulta de cupo del backend (`SistecreditoPos::consult`) la usaba la
  pantalla `lender-otp-verification`, y en prod dejó de llamarse el 2026-11-24 (1.094 en 30 días, casi todas con
  error). La preaprobación ya está en mimic (ruta `credit-limit`, de pre-approvals-service).
- [x] (2026-12-15) Ábaco en local contra mimic (commit ccc999c de la misma rama): iniciar, la cookie de sesión, el
  ingreso a la plataforma en dos pasos y los resultados, con los pedidos como formulario. El backend local apunta
  `ABACO_HOST=http://host.docker.internal:8131/local/abaco` y `ABACO_SCRAPING_PREFIX=/api/scraping` (no puede ir
  vacío: `Abaco.php:33` arma `//init`). Motai Renting validó ingresos y cerró en 11; los rechazos se dictan por cédula.
- [ ] En qa, Ábaco a mimic: `ABACO_HOST={mimic}/qa/abaco` y el prefijo, o el setting `abaco_config` con `use_mock` y
  `mock_host` (la base es compartida: vale para dev, qa y staging). Depende de: Miguel.
- [x] (2026-12-17, visto el 2026-12-18 en `harness/CLAUDE.md` §«Mimic» y §Credifamilia) Al publicar la rama de mimic: actualizar `harness/CLAUDE.md` (las formalizaciones, Bancolombia y Ábaco ya van a
  mimic en local; los mocks :8102, :8104, :8106 y :8107 quedan de respaldo).
- [ ] Formalización y radicación por entidad (Credifamilia SOAP ya está en mimic; Finandina, Bancolombia y las demás
  según la tabla). Termina con cada entidad del escalón 2 llegando a su desenlace en qa sin tocar el sandbox real.
- [ ] Decidir si el bloqueo de equipos (merchant-gateways y LB One) entra en mimic o sigue en Candado.

### Lo que cruza los escalones

- [x] Comprobar la tienda Mimic con una compra real en qa: hecho el 2026-12-18 con Salitre (`4bd014d9`, pedido 8418,
  solicitud 506239): el aviso del backend llegó a Mimic y la vuelta mostró el pedido aprobado. Pullman-pruebas no servía
  en qa (comercio 121 desactivado, `ALLIED_DISABLED`): se prendió el mismo día y su compra abrió la solicitud 506240.

- [x] (2026-12-15) Un comando elige el mimic de local: `make harness-mimic USE=local|deployed` (harness, `.env` de
  legacy-backend y perfil del pre-approvals local, a la vez). Quedó en `local`; tras desplegar la rama, `USE=deployed`.
- [x] (2026-12-15) mimic publica `PRAMI_HOST`, `WELLI_HOST` y `SISTECREDITO_HOST` para legacy-backend (rama, commit
  175069c): Welli con los PATCH de cambio de clínica y de monto, Sistecrédito con el punto de venta del backend.
- [x] (2026-12-19) Corbeta (la API Fondos del canal QR) en mimic, con su caja (`/{espacio}/corbeta/caja`): rama de
  mimic-service, commit fe64da1, sin publicar. En la Mac, el código de legacy-backend generó la orden y el PIN y mostró
  el código hasta facturarlo en la caja.
- [ ] Usar Corbeta de mimic: `CORBETA_HOST={url}/{espacio}/corbeta` en local (los dos monolitos) y, tras desplegar, en
  qa. El caminador del QR le sigue dictando al mock viejo de Bancolombia (:8104). Depende de: Miguel — publicar la rama
  y el cambio del secreto de qa.
- [x] (2026-12-19) Brilla, la venta exprés entera en mimic: la página del cliente, el aviso del resultado al backend y la
  validación del OTP, con un id de venta que no se repite (commit 6e7ccb3, sin publicar). En la Mac, contra el backend
  local: completar, OTP y 11; anular; rechazar.
- [ ] Usar Brilla de mimic en qa, tras desplegar: el `api_url` de la credencial comercio-entidad de Brilla apuntado a
  mimic, `BRILLA_ALLOWED_HOSTS` con `creditop.com`, y el token del aviso emitido en qa y dictado en mimic. Depende de:
  Miguel — la credencial está en la base compartida y el resto en el secreto de qa.

- [ ] Proponer al equipo un servicio único de mocks que reemplace las lambdas por entidad. El prototipo está en
  `Creditop-SAS/mimic-service` (`main`, subido el 2026-12-14; su README tiene el diseño), sin Mockoon: rutas `/{ambiente}/{proveedor}/{ruta
  real}`, un happy path por ruta y el resto dictado por cédula, compatible con el `mockoon-admin/global-vars` de hoy.
  Sin S3: el catálogo va en el binario y lo dictado en memoria, con una sola instancia (falta confirmar que el despliegue
  lo permite; si no, DynamoDB). Faltan las secuencias y portar Credifamilia y los demás. Termina cuando el
  equipo decide si se hace.

### Cambios anotados en otros repos (no se hacen por ahora)

Decisión de Miguel (2026-12-17): por ahora sólo se cambian Mimic y lo local (Probeta, el harness, los `.env` de la Mac).
Lo que una prueba en local muestra que hay que cambiar en legacy-backend, frontend-monorepo o pre-approvals-service
queda anotado acá, con la evidencia, y se decide después.

- [ ] **legacy-backend · que Twilio salga de una variable de entorno, para que Mimic lo pueda contestar.** El SDK de
  Twilio no recibe una dirección: siempre va a `api.twilio.com`, y el backend crea el cliente en 30 lugares
  (`TwilioController` 26, el `OtpService` del onboarding 3, `FetchTwilioMessage` 1). Va como su propio PR, no en
  `feat/mimic-testing-endpoints` (decisión de Miguel, 2026-12-20): un cliente HTTP que cambia la dirección si
  `TWILIO_API_HOST` tiene valor (vacía, todo como hoy), una sola función que arma el cliente, y los 30 lugares usándola;
  junto con un proveedor de Twilio en Mimic (hoy no tiene), para probarlo de punta a punta. Termina cuando, en local,
  el envío del onboarding le llega a Mimic y el sumidero no ataja nada hacia `api.twilio.com`. Mientras tanto no se
  toca nada del OTP. Depende de: Miguel — cuándo.
- [ ] **frontend-monorepo · la cuota inicial de $ 0 deja a la persona trabada.** El campo «Cuota inicial» del listado
  es uno para todas las entidades. Si tiene un valor y la persona elige una entidad que no pide cuota inicial, el front
  la manda igual a pagarla (`available-lenders.tsx`, rama qa: `if (Number(initial_fee) > 0 && !response.data.standBy)`).
  El backend la recalcula con el porcentaje de esa entidad (`InitialFeePaymentService::getInitialFeePaymentData`): da
  0, la pantalla dice «Monto a pagar $ 0» con el botón apagado y no hay salida. Visto en local, Rogans con Bancolombia
  BNPL, solicitudes 468942 y 468945. Depende de: Miguel — decidir si se arregla y dónde (el front debería mirar si la
  entidad elegida pide cuota inicial).
- [ ] **legacy-backend · para mirar, sin concluir: la originación BNPL fuera de Corbeta.** En
  `BancolombiaBnplController` (rama qa, ~l.1590), cuando la confirmación del banco dice `Recibida`, el código pone
  `$bnplRequest->user_request_status_id = 10` y guarda `$userRequest`, que no cambió: la solicitud queda en 3. En prod
  igual llegan a 11 (una de Sonría del 2026-12-17 pasó de 3 a 11 en 20 min sin autor en el historial), así que otra
  cosa las mueve; en local nadie lo hace y la corrida termina en «procesando» (solicitud 468946). Falta saber qué
  proceso las pasa a 11 antes de llamarlo bug.
- [ ] **pre-approvals-service · Creditop-SAS/pre-approvals-service#127** (Bancolombia manda la cédula real fuera del
  sandbox del banco): probado en local contra Mimic; sin desplegar. Depende de: Miguel — hablarlo con Santi.
- [ ] **legacy-backend · para mirar, sin concluir: Credifamilia en autogestión termina en «No pudimos procesar tu
  solicitud».** Al activar, `update-user-request` contesta `standBy: true` sin `continueUrl`, `url` ni modal, y el front
  cae en su caso no contemplado. En `Modules/Onboarding/App/Services/UserRequestService.php` (igual en `qa` y en lo local) la
  continuación en pantalla (`$inPlatformContinueUrl`) sólo se llena en la rama SIN credencial; con credencial (Credifamilia
  la tiene para Élite Dental, comercio 89, en local y en producción) el `case 4` arma `$url` y no la marca, y con
  `user_self_management = 0` (también así en producción) no sale WhatsApp. Local: 468966 y 468969. Falta medir en
  producción si pasa: `self_management` de `user_requests` no distingue el canal (las locales de autogestión dicen 0).
- [ ] **customer-profiling-service ya no consulta centrales sin risk-service** (`:50052`, medido el 2026-12-17): sin él
  todas dan `QUERY_ERROR` y el KYC v2 de Sonría termina en `PENDING_USER_DATA` pidiendo la fecha de expedición, aunque
  la persona ya la escribió. Para correrlo en local hay que levantar risk-service (su Postgres, la MySQL, el backend
  como catálogo y la APP_KEY local); queda anotado en el lanzador del pipeline. No es de Probeta.
- [ ] **Datos de la base local, para mirar en producción: Bancolombia Consumo con credencial de BNPL.** Elegir
  «Bancolombia - Crédito de consumo» (100) en la sucursal `1074b0d2` manda un enlace a `/bancolombia/bnpl/…` y la
  solicitud termina como BNPL (68), en 4 cuotas: el tipo sale de `bancolombia_type` de la credencial, y en local 15 de
  las 88 credenciales de la 100 dicen `bnpl` (local 468983). En producción la credencial está cifrada y no se pudo leer
  desde acá.
- [ ] **Datos de la base local · SmartPay no sale en CeluRD**: los cuatro perfiles de la 153 dan
  `profile_not_in_engine`; la persona pasa la política dura (local 468990).

- [x] (2026-12-19) Las páginas de Mimic con el estilo de shadcn/ui: tokens, componentes y tema compartidos en la UI
  (commit 47651be, sin publicar). Vistas en claro y oscuro en la Mac.
- [x] (2026-12-19) Lo dictado a una página vence siempre: una semana por defecto, 30 días como mucho, sin `never`; se
  alarga con un `PATCH` a la ruta de dictado (desde ahora, no sumado) y con `bin/mimic extend`. Un respaldo con páginas
  que no vencían las carga con 30 días (commit 6da077a, sin publicar). Probado en el Mimic de la Mac.
- [x] «Mis pedidos» de la tienda (commit adee934 de la rama de Mimic, sin publicar): Mimic guarda cada pedido y le
  mueve los pasos con lo que pasa por él (la cédula, dos horas; el número del pedido, siempre). Es una tabla en vivo
  (por SSE), sin comandos en pantalla (decisión de Miguel, 2026-12-19: lo de la API va en el OpenAPI), con botones para
  Redirección y la venta exprés de Brilla; se guarda en `orders.json` del respaldo. Captura: `mis-pedidos-tabla.jpg`.
- [x] Botones de desenlace para Meddipay, Welli y Prami (decisión de Miguel, 2026-12-19: Mimic le habla a
  legacy-backend, no a legacy-application). Usan el endpoint de pruebas de la rama local de legacy-backend
  (`feat/mimic-testing-endpoints`, commit e0ca9bfc9: ahora busca también por la cédula del comprador) y el de
  Mimic (da6cefd). Medido en local: la solicitud 468970 (Meddipay, sucursal ddc769bd) pasó de 3 a 11 con «Aprobar»,
  volvió a 3 con «Deshacer», y la cédula eligió la 468965 donde sin ella habría tomado la 468978. No pasa por el webhook
  real de legacy-application: prueba el recorrido y la tienda, no ese código.
- [x] Una compra entera en local, de la tienda a la tienda (2026-12-19). Tienda de Mimic local (Pullman principal,
  `e9409aff`, con su credencial local) → wizard local → backend local → Meddipay por el Mimic de la Mac → «Aprobar» en
  «Mis pedidos». Solicitud 469086: 3 → 11, el pedido de la tienda quedó procesado y su aviso llegó a Mimic (una sola vez,
  como en producción). Dos hallazgos, arreglados en las ramas locales:
  - **El wizard se quedaba esperando a Meddipay.** Meddipay y Prami (39 y 12) dejan el modal esperando el aviso por
    websocket `LenderConfirmed`, que sólo emite su webhook real en legacy-application. El endpoint de pruebas ahora lo
    emite igual (legacy-backend 3326c6bc0; medido en el Loki local con el texto y el estado 11). En local llega al log y
    no al wizard (el backend transmite con `log` y el wizard escucha un websocket remoto): se le entregó con
    `window.__triggerLenderConfirmation(…)` y el modal cerró con «¡Crédito aprobado!». ⚠ Falta verlo por el socket en qa.
  - **La tienda mostraba `approved` sin traducir**: Pullman avisa como VTEX (`approved`/`denied`). Mimic 4bbfcc7.
  Para repetirla: Mimic local con `PUBLIC_URL=http://host.docker.internal:8114 BROWSER_URL=http://localhost:8114`; el
  `.env` del backend con `https://mimic.creditop.com` cambiado por `http://host.docker.internal:8114` (`config:clear`);
  preaprobados con `LENDER_PROFILE=lenders-mimic-mac` (copia del perfil de Mimic apuntada a `localhost:8114`, excluida de
  git); al terminar, `make harness-mimic USE=deployed`.
- [x] La misma compra con Prami (2026-12-19). Solicitud 469087 (cédula 2997802561): Prami preaprobó 3.500.000 por el
  Mimic de la Mac, Mimic la vio elegida por su `confirm-credit`, «Aprobar» la llevó a 11, la tienda recibió su aviso
  (`approved` → «Autorizada») y el aviso del modal salió con «Prami aprobó la solicitud» (Loki local); entregado con la
  salida de QA, el modal cerró. ⚠ En local ninguna sucursal con tienda tiene Prami: se le activó a Pullman principal a
  mano y se borró al final. Hacen falta CUATRO filas, no tres: la entidad en el comercio (`lenders_by_allieds`), en la
  sucursal (`lenders_by_allied_branches`), su credencial (`lender_allied_credentials`) y **una regla dura de la
  sucursal** (`lender_rules` en un `group_rules` de la sucursal). Sin la regla, el listado la descarta sin avisar en
  pantalla: «Entidad descartada del listado: sin reglas duras configuradas» (`no_rules_for_lender_in_branch`, en Loki).
- [ ] **Idea (Miguel, 2026-12-19), sin hacer: un solo canal de resultado para todas las entidades.** Que el resultado de
  cualquier entidad entre a Creditop por la misma forma de webhook, también las de redirección (Addi), aunque hoy no
  avisen: si algún día una lo hace, entra por ese canal. Hoy, en pruebas, ya pasa así: la página de la entidad, los
  botones de «Mis pedidos» y los de Meddipay/Prami van todos al mismo endpoint de pruebas del backend. En producción no:
  cada entidad con webhook tiene el suyo (Meddipay y Prami en legacy-application; Brilla en legacy-backend). No agregar
  lógica para Redirección: el cliente se va a la página de la entidad, se aprueba ahí y el resultado se ve en «Mis
  pedidos», sin volver a la tienda (esa vuelta sólo la tiene CreditopX). El botón manual de «Mis pedidos» sigue, porque
  es como se hace normalmente: lo marca el comercio.
- [x] **La traza del pedido hasta la página de la entidad (2026-12-19, en local, sin publicar).** Antes, la página de
  Redirección y su desenlace caían en «el pedido más nuevo de la sucursal» y «la última solicitud de la sucursal con esa
  entidad»: con dos compras a la vez, o al recargar después de otra, se pisaban. Ahora la tienda deja el pedido en curso
  en una cookie de Mimic (`mimic_order_{sucursal}`, 2 h, con el path del espacio); la página de la entidad está en el
  mismo Mimic, así que la lee al abrir, al recargar y al volver atrás, muestra «Pedido · CC · Solicitud» y manda
  `order_key` al endpoint de pruebas, que encuentra la solicitud por `ecommerce_requests.order_key` (el número del
  pedido de Mimic es ese mismo). El botón de «Mis pedidos» también lo manda. Sin cookie (otro teléfono, el enlace
  pegado en otro navegador) la página deja elegir entre los pedidos abiertos de la tienda y no adivina; si el elegido no
  tiene solicitud, lo dice. **Medido** con Addi en local: solicitud 469088, pedido `mxur2yi6`; con un pedido más nuevo
  creado en la misma tienda, recargar siguió en `mxur2yi6`, «Aprobar» dejó la solicitud en 11, la tienda recibió
  `approved` y el pedido nuevo quedó sin tocar. Commits: legacy-backend `f06f2ee31`, mimic-service `86564ea`. No toca
  producción: el endpoint existe sólo con `MIMIC_ENABLED`. Pendiente aparte (decisión de Miguel): mandar solicitud y
  pedido como parámetros en el enlace de Addi y Sistecrédito, que sí sería un cambio de producción.
- [x] **La página de la entidad simula su aviso y la vuelta a la tienda (2026-12-19, en local).** Decisión de Miguel: a
  Addi y Sistecrédito no se les manda nada en el enlace (verificado: el backend pasa el `url_utm` tal cual, en
  legacy-backend `qa` y legacy-application `main`) y en producción eso no cambia hasta que producto acuerde un aviso con
  ellas. En Mimic, sólo fuera de producción, la página lo simula: «Aprobar» o «Negar» es la entidad avisándole a
  Creditop, que se lo pasa a la tienda (por dentro, la gestión manual del comercio), y **«Volver a la tienda»** lleva a
  la vista de ese pedido en la tienda (v1 o v2). Probado con el pedido `mxur2yi6`: la vuelta mostró «Tu pedido terminó en
  Creditop · Autorizada». Commit mimic-service `1f52772`.
- [x] **La misma compra con Sistecrédito (2026-12-19, en local).** Sistecrédito (9) es tipo 0 como Addi, en local y en
  prod (en qa está apagada: `status=0`). En Pullman tiene prendida la autogestión (`user_self_management`), así que el
  wizard no muestra el enlace: se lo manda al cliente por WhatsApp («Se ha enviado un mensaje de WhatsApp con un link
  para continuar el proceso»), y es el mismo `url_utm`. Solicitud 469089, pedido `mxurqk5f`: en el mismo navegador la
  página reconoció el pedido; sin la cookie —el caso real del WhatsApp abierto en el teléfono— preguntó de qué pedido es
  y propuso primero el que eligió Sistecrédito; «Aprobar» dejó la solicitud en 11 y la tienda recibió `approved`.
  Dos arreglos que salieron de la prueba (mimic-service `14afe7f`): el servidor de Mimic ya no adivina «el pedido más
  nuevo» cuando la página llega sin cookie (había marcado «Eligió Addi» en un pedido que no la eligió; la entidad
  queda en el pedido cuando la página consulta la solicitud con él), y la entidad toma el nombre que da Creditop (salía
  «Entidad 9»). Para probarlo se apuntó el enlace de la sucursal 389 a Mimic y se devolvió a `NULL`.
- [x] **«Mis pedidos» muestra el recorrido del cliente por las entidades (2026-12-19, en local).** Idea de Miguel: ver
  cómo el cliente elige una entidad, vuelve y elige otra. El pedido guarda ahora cada elección en orden (`choices`,
  con las vueltas); la columna «Entidades» lo muestra en capas —la última al frente y cada anterior debajo, asomando su
  punta izquierda con la inicial— y al pasar el mouse por una punta sale entera (pedido de Miguel: compacto, nada de una
  fila «1, 2, 3»). En el teléfono la punta se toca y Aprobar y Rechazar van debajo. La del frente dice con su borde cómo
  quedó (amarillo pendiente, verde aprobado, rojo negado) y la etapa al pasarle el mouse; por eso la tabla ya no tiene
  columna de estado (Miguel: «sin sobrecargar la tabla»). Commits `378ce5f`, `4eef38a`, `d4a06f2`, `f9bd450`, `f86ba32`
  y `c0b89aa`. Sólo nombres, sin logos
  (Miguel). De paso: `redirectName` perdía el `title` dictado cuando no había `name` (`fmt.Sprint(nil)` da `"<nil>"`),
  por eso Sistecrédito salía «Entidad 9». Probado en local, claro y oscuro, con un pedido de prueba («recorrido»).
  Commit mimic-service `d03f227`.
- [ ] **legacy-backend y legacy-application · el género del cliente no se puede simular.** Los dos le preguntan a
  `https://api.genderapi.io`, con la dirección fija en el código (`GenderService`, `PersonalInfoController`), y el género
  pesa en el onboarding (la lista de géneros que dispara Experian en la sucursal, las reglas de género del monto). Para
  llevarlo a mimic hace falta una variable de host. Depende de: Miguel.
- [ ] **Cuotéalo (BCP) no entra en mimic sólo con mimic**: la ida se cifra con la llave pública de BCP que va en la
  credencial de cada comercio (base compartida) y la vuelta con una de Creditop; el backend ya tiene su propio
  simulador detrás de `CUOTEALO_MOCKS_ENABLED`. Se decide si vale después.
- [ ] **Configuración compartida · dev y staging siguen en la lambda vieja de centrales** (medido el 2026-12-17 en
  `dev/legacy-backend` y `dev/legacy-backend-stg`); sólo qa usa Mimic. Depende de: Miguel — aprobar cada cambio de
  secreto.

#### Rendimiento: de la tienda a autorizada y el aviso al comercio

Lo que hace lenta una compra de punta a punta, medido en local el 2026-12-19 (el detalle y los comandos, en la pila).
Una compra de CrediPullman por la tienda hace **~40 pedidos al backend** y el backend está ocupado ~80% del tiempo
(~17 de ~21 s). Cada pedido cuesta **~300 ms fijos** antes de hacer nada (en qa, ~160 ms): Laravel arranca entero en
cada pedido —110 proveedores, 35 módulos leídos de disco, todas las rutas registradas—. La base casi no pesa (1.342
consultas en el barrido, ~0,1 s). Las centrales (Ágil Data, Experian, TusDatos) van una detrás de otra, ~0,5 s cada
una por la VPN. Nada de esto entra en los PRs de esta tarea:

- [ ] **legacy-backend · el aviso a la tienda espera dentro del pedido que deja la solicitud en 11.**
  `UserRequestObserver` llama a `notifyStoreForUserRequest` sin cola; los notificadores esperan hasta 15 s (Shopify,
  desarrollo propio) o 30 s (VTEX, WooCommerce, sin tiempo propio). Medido: con la tienda en webhook.site, la
  aprobación de la entidad tardó 1,3–1,6 s; con la tienda local, 0,5 s. Una tienda lenta frena la firma del cliente o el
  aviso de la entidad. Propuesta: mandarlo por cola, después de confirmar el 11. Depende de: Miguel — decidir si se
  hace y en qué tarea.
- [ ] **legacy-backend · las centrales se consultan en serie.** En el envío de los datos personales (1,7 s en promedio
  en local, el pedido más caro), Ágil Data, Experian y TusDatos se esperan una por una; son independientes y podrían ir
  a la vez (`Http::pool`). Con las centrales reales, que tardan más que Mimic, es lo que más gana. Depende de:
  Miguel.
- [ ] **legacy-backend · el costo fijo por pedido.** Medido en local, por pedido: ~100 ms por registrar las rutas en
  cada pedido (con `route:cache`, de 301 a 198 ms en una ruta real), los `module.json` de los 35 módulos leídos en cada
  pedido (`config/modules.php` trae `cache.enabled => false`) y el arranque entero de Laravel. Con Octane (la app
  queda arrancada entre pedidos) el piso baja a pocos ms. Antes, comprobar con infra qué hace la imagen base en qa y
  prod (el `Dockerfile` no corre `route:cache` ni `config:cache`; puede hacerlo la imagen base). Depende de: Miguel —
  hablarlo con infra.
- [ ] **legacy-backend y wizard · pedidos repetidos por pantalla.** En 7 compras: `onboarding/user/{id}` 15 veces
  (643 ms c/u), `ecommerce-request/detail` 19 y `by-user-request` 17. Cada pantalla vuelve a pedir lo mismo. Depende
  de: Miguel.
- [x] **Local · el backend de la Mac perdía ~100 ms por pedido mandando trazas a un Tempo que no existe**
  (`host.docker.internal:4318` caído: reintenta y duerme). Apagado en el `.env` local de legacy-backend
  (`GRAFANA_TEMPO_ENABLED=false`, con el visto bueno de Miguel): dos rutas reales bajaron de 425 a 317 ms. Los logs a
  Loki siguen. Para volver a ver trazas en local hace falta levantar un Tempo y prenderlo de nuevo.
- [ ] **harness · el caminador manda el aviso de la tienda a webhook.site**, un servicio público, con un token que ya no
  existe (404): la compra nunca queda avisada y los datos sintéticos salen de la Mac. Apuntarlo a Mimic local
  (`E2E_WEBHOOK_URL`) lo dejó avisado en las 5 compras del barrido.

## Objetivo

Que en qa toda la solicitud —del onboarding al desembolso— se pueda probar sin depender del sandbox de ninguna entidad
ni proveedor, con mimic contestando y cada respuesta dictable por cédula, y que encender o apagar el mock de un servicio
sea cambiar su variable de entorno, como en legacy-backend.

## Cómo se ataca

- **Mock o real se elige por la variable del host del servicio**, en el ambiente. Nada de desvíos por comercio guardados
  como dato (decisión de Miguel, 2026-12-15).
- **Primero local, después qa, de a un servicio**: el escalón se arma en local, el caminador lo lleva hasta el desenlace
  por HTTP y con navegador, y recién ahí se cambia la variable en qa.
- mimic vive en `Creditop-SAS/mimic-service` (`https://mimic.creditop.com`, pide la VPN): rutas
  `/{ambiente}/{proveedor}/{ruta real}`, un camino feliz por ruta y el resto dictado por cédula.

## Lo que NO entra

- Producción: ahí todo va siempre a la entidad real.
- Los servicios internos de Creditop (pdf-mapper, form-service): en qa son los reales.

## Referencias

- Tarea 154 [`mocks-de-preaprobados-por-comercio`](../mocks-de-preaprobados-por-comercio/task.md): el desvío por
  comercio (#121) y las pruebas en local de los preaprobados.
- Tarea 144 [`conmutador-centrales`](../conmutador-centrales/task.md): el conmutador de centrales por cédula.
