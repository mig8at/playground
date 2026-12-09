---
id: 100
title: "Incidencias"
nivel: creditop
clase: proyecto
stage: evaluation
created: "2026-10-09T15:30:00-05:00"
knowledge: [weekly-collection-reminders, field-scoring-policy, motai-renting, kyc-pipeline, ecommerce-context, creditopx-portfolio-servicing, creditopx-quota, deceval-promissory-note]
jira: []
jira_title: ""
ramas: fix/cuota-inicial-no-supera-el-total
---

## Pendientes

Cada casilla es un defecto de los sistemas de Creditop encontrado al verificar `main`. Se cierra cuando
se reproduce (o se descarta con evidencia) y, si es real, cuando tiene su tarea con Jira o su PR.
Salvo donde se dice «corrido», salen de LEER el código: falta reproducirlos.

### Alta — el cliente o el dinero se ven afectados

- [ ] Que la continuidad laboral caiga a Mareigua cuando Ágil Data vino vacía en el pipeline de KYC v2. **Corrido en
  local (2026-11-03):** con Ágil Data sin información, el pipeline guarda `user_summaries.agildata = []`
  (`AgildataExtractor::summarise` devuelve `[]`). `LenderUserCategoryService::getContinuity` hace `agildata ?? mareigua`
  sobre una colección vacía que no es null, y da **0** aunque Mareigua traiga continuidad 6. Los perfiles con regla de
  continuidad dejan afuera a ese cliente. legacy-application sí cae a Mareigua. En prod se escriben así ~2.700 resúmenes por
  mes. Termina cuando el `??` mira «vacía» y no sólo null, o cuando el pipeline guarda null, y la corrida da 6.
- [x] ~~Abrir los PRs del tope de la cuota inicial~~ — [legacy-backend#1643](https://github.com/Creditop-SAS/legacy-backend/pull/1643)
  y [frontend-monorepo#1169](https://github.com/Creditop-SAS/frontend-monorepo/pull/1169), contra `qa`: la pantalla dejaba
  pagar una cuota inicial mayor que la compra y el backend la cobraba; la solicitud recién se frenaba al firmar.
- [ ] Probar en `qa` el tope de la cuota inicial cuando se mergeen #1643 y #1169. Termina con una compra donde una
  cuota inicial mayor que el total se rechaza en la pantalla y, por API, con `AMOUNT_ABOVE_TOTAL`.
- [x] ~~Reproducir que, en el sistema nuevo, los estados 8, 9 y 16 de ADO terminan en error de servidor~~ — descartado
  corriendo (2026-11-03): `mapAdoState` tiene `default => 'unknown'` desde `3f7ee90ad` (2026-10-28), y en local
  `check-status` contesta 200 «unknown», terminado y no validado, para los tres; el wizard lo trata como rechazo
  (`completed && !validated`). legacy-application los atiende aparte (`[8, 9, 16]` en `ValidateIdentityController`).
- [x] ~~Reproducir que fuera de la tienda se firma el pagaré sin la cuota inicial pagada~~ — descartado corriendo
  (2026-10-13): fuera de la tienda el asistente NUNCA manda a la pasarela, porque sólo va a la cuota inicial cuando el
  backend contesta «cuota inicial pendiente», y eso sólo pasa con orden de tienda. No hay pago que saltarse.
- [ ] Decidir con producto quién registra la cuota inicial fuera de la tienda. Corrido en local (asesor y autogestión,
  CrediPullman «Segunda oportunidad», 25 %): el crédito sale por el 75 % (`final_amount` 1.500.000 de 2.000.000) pero
  `initial_fee` queda en 0 y nada pide ni anota el cobro de esos 500.000. Termina con la decisión: ¿lo cobra el
  comercio por fuera (y alguien lo registra), o la compuerta de pago debe aplicar a todos los canales?
- [ ] Reproducir que, al pasarse del tope de ADO (5 validaciones por persona en 24 horas), el asistente
  manda a «solicitud cancelada» y cancela la solicitud del titular sin decir por qué ni dejar un código
  que distinga el tope. Termina con el caso corrido y la decisión de cómo mostrarlo. **Corrido en local (2026-11-03):**
  el enroll da 429 `TOO_MANY_ATTEMPTS` (tope 8 en 24 h, de `ado_validation_config`); el wizard manda toda falla del enroll
  a `request-canceled`, cuyo loader cancela (`DELETE identity/request`): la solicitud quedó en 8 con el mensaje 5001 de
  políticas internas. Va al borrador 8; falta la decisión.
- [x] ~~Confirmar que, si al autorizar ningún perfil aplica, el sistema viejo autoriza el crédito CreditopX sin cargarle
  cupo mensual~~ — confirmado en el código de los dos monolitos y medido en prod (2026-10-13): el viejo lo deja pasar a
  propósito con un aviso en el log; el nuevo rechaza con 422. El camino viejo está vivo (338 créditos en 60 días, 31 en
  octubre), pero el aviso no apareció en los logs de prod en 16 días.
- [ ] Decidir si el sistema viejo debe rechazar como el nuevo cuando ningún perfil aplica al autorizar, o si el nuevo
  debe dejar pasar como el viejo: hoy el mismo caso da resultados distintos según por cuál firma el cliente. Baja
  frecuencia (el listado ya filtra por categoría; sólo pasa si la política cambia entre el listado y la firma).

- [ ] Decidir qué pasa en el flujo nuevo (pipeline de KYC v2) cuando caen Ágil Data, Mareigua y TusDatos: ninguna
  confirma la identidad, el cliente queda temporal, el pipeline pide los datos laborales y el endpoint los rechaza con
  ONB002 («temporal user found»), así que la solicitud espera hasta vencer. CORRIDO en local (2026-10-19, caso 19 de
  `make harness-pipeline-run`). En el flujo viejo, según el código, se guarda el nombre escrito y sigue. Termina con la
  decisión y su tarea. Origen: `OnboardingController::storeLaboralInfoOrchestrator` rechaza temporales.

- [ ] Decidir quién activa los recordatorios de cobranza de Motai (renting y Rent to Own). MEDIDO en prod
  (2026-10-28): las 22 plantillas semanales están inactivas y el comando general ya excluye el corte semanal, así
  que desde el 2026-09-17 ningún crédito de Motai recibe recordatorio; hoy hay 6 vivos, todos en mora. Termina
  con las plantillas activas (aprobadas en Meta y registradas en el servicio de mensajería) o con la decisión de
  no enviarlas. Depende de: producto/cobranza — el go-live de la cadencia semanal.
- [ ] Corregir los dos textos de respuesta de SmartPay que no puntúan. MEDIDO en prod (2026-10-28): el asistente
  manda «RD$40,001 - RD$50,000» (guion) y la política espera «RD$40,001 – RD$50,000» (raya), y manda «Conductor de
  plataforma digital» donde la política espera «Trabajo en delivery o plataformas»; esas respuestas suman 0 (26 y 2
  en 90 días). **Medido otra vez el 2026-11-03:** sobre la última evaluación de cada uno de los 38 clientes con ese
  rango, sumar los 15 puntos cambia la categoría de 14, y los 14 mejoran (menos inicial y menos tasa). En la misma
  política, los rangos de capacidad se pisan en 50 (15 o 10 puntos según el orden de las filas: `first()` sin orden).
  Termina cuando la política o el asistente usan el mismo texto y una consulta de 90 días no muestra
  respuestas sin pareja.
- [ ] Decidir qué firma un cliente del Rent to Own sin codeudor. MEDIDO en prod (2026-10-28): la categoría
  «Codeudor» del RTO tiene `requires_cosigner = 0`, esa rama firma el contrato de renting (sin opción de compra) y
  una solicitud llegó al estado 10 por ahí. Termina con plantillas propias para esa rama o la categoría cerrada.
  Depende de: legal — las versiones sin codeudor del contrato RTO.

- [ ] Crear en Jira el defecto de identidad «registrada previamente», con el borrador ya revisado por el guard en
  `artifacts/jira-identidad-registrada-previamente.json` (`make jira-create JSON=…`). Verificado en el código de `main`
  (2026-11-02): identity-service cierra el estado 14 de ADO como rechazo terminal no reintentable y su regla de
  elegibilidad responde «requiere verificación» sin dejar reintentar; la app lo aprueba sólo en memoria, así que al volver
  la persona premium queda bloqueada hasta una aprobación de soporte. Falta reproducirlo. Termina con el issue creado y su
  clave aquí. Depende de: Miguel — revisar el borrador y decidir el proyecto (la app y la identidad son de otro equipo).

### Media — comportamiento distinto al esperado

- [ ] Que la salud del comercio en el backoffice no cuente una entidad sacada del comercio. **Corrido en local
  (2026-12-09):** al sacar Creditop X (37) del comercio 550 (`DELETE /api/backoffice/merchants/550/lenders/37`),
  `lenders_by_allieds` y su fila del pdv 2315 en `lenders_by_allied_branches` quedan en `status 0`, a propósito, para
  que volver a agregarla devuelva lo que se apagó. Pero `MerchantHealthService::paresPrendidos`
  (legacy-backend `main` fd8fa24ed, `Modules/Backoffice/App/Services/MerchantHealthService.php:209-219`) toma los pares
  apagados del pdv sin mirar si la entidad sigue en el comercio, y la salud sigue pidiendo «Sin reglas de DataCrédito»,
  «Sin reglas duras» y «Entidad sin DataCrédito base» de la 37: el comercio queda en 23/26 sin forma de llegar a 26
  salvo volver a agregarla. Termina cuando la salud filtra por `lenders_by_allieds.status = 1` (como ya hacen otras de
  sus consultas) y el 550 llega a 26/26, o con la decisión de que así se quiere.

- [ ] Que el cupo CreditopX no se caiga con `creditCard: null` en el reporte de Experian. **Causa (2026-11-03):**
  `LenderUserCategoryService.php:1298`, en `main`, `qa` y `develop`, pregunta `->has('creditCard')`, que da verdadero
  aunque el valor sea null, y recorre ese null: `QUOTA_CHECK_ERROR` («foreach() … null given», sale como
  `internal_error`), y lo mismo `stampCreditopXApproval` en el listado. Las líneas 1133 y 1225 del mismo archivo sí lo
  toleran (`?? []`, `isset`). El lambda de mocks de qa y dev contesta `"creditCard": null` en `hdcplus/acierta-quanto`
  y `hdcplus/quanto`; Experian real no lo manda (0 errores en prod contra 18.889 consultas de cupo en 24 h). Termina
  cuando la línea 1298 tolera el null (o el mock manda `[]`, como Experian real) y el cupo de CrediPullman responde en
  qa. Depende de: backend (una línea) o de quien mantiene `risk-services-mockery-lambda`. En qa lo disparaba el harness:
  el runner de casos no le dictaba Experian al lambda y el backend recibía su default. Ya corregido en el harness, el
  cupo responde en qa; la línea 1298 sigue sin tolerar el null, y queda para cuando el equipo decida tocarla.
- [ ] Que una solicitud de un comercio con pipeline de KYC no llegue al listado ni se autorice sin la corrida
  `COMPLETED`. El único que lee `kyc_pipeline_allieds` es `ResolveKycFlowService`; ni el listado ni la solicitud miran
  la corrida, así que la única guarda es el wizard. **Medido en prod (2026-11-03):** en el comercio 26, que va por el
  pipeline, 5 solicitudes llegaron a estado 11 desde octubre con el cliente todavía como `TEMPORAL USER` (entidades
  6, 19, 23 y 39). Esas cuatro son de riel 0 y 1 (Addi, Brilla, Welli, Meddipay): originan y validan de su lado, así
  que no hubo crédito originado por Creditop sin identidad. **Corrido en local (2026-11-03, uReq 468088):** con la
  identidad pendiente y la cuenta en `TEMPORAL USER`, `lenders` y `lenders-v2` devuelven el listado, con 24 y 216
  incluidas. **Y llega a 11:** por API, la misma solicitud eligió Credifamilia Salud (24), firmó con OTP y la
  autorización la dejó en 11 con la cuenta todavía en `TEMPORAL USER`; sólo la radicación dio 422 por la cédula que
  falta. Con una CreditopX (Mediarte, 46) no llega: la autorización exige categoría vigente y queda en 28; pero el
  backend aceptó elegirla sin que estuviera en el listado. Termina cuando se decide con producto
  si el backend tiene que frenar el listado sin identidad, y se corrige o se descarta con el motivo.
- [ ] Que dos altas en el mismo segundo no den el mismo hash de sucursal o de comercio. Los dos monolitos lo arman con
  `hash('crc32', date('Y-m-d H:i:s'))`, sin unicidad, y el backend resuelve la sucursal por hash con `->first()`.
  **Medido en prod (2026-11-03):** hay 4 pares de sucursales y 1 de comercios con el mismo hash. En cada par, la segunda
  tiene 0 solicitudes, también las activas «CC CENTRO MAYOR» (comercio 76) y «1402-Bqlla Cl 76» (comercio 41): su URL
  lleva a la otra sucursal. Termina con un hash único y las dos activas con su propio enlace.
- [ ] Reproducir los tres defectos del registro IMEI que salen de LEER `main`:
  - si el desembolso falla después de un registro exitoso, el wizard no puede reintentarlo sin volver a inscribir el
    equipo;
  - `enroll` inscribe en el MDM antes de exigir modelo, y si después lo rechaza el equipo queda inscrito sin fila en la
    base;
  - un rechazo de negocio del gateway (422 «TAC not found», 409 «Device UID already exists») vuelve como 500.
  Termina con cada uno corrido en local con `mock-mdm` o descartado. **Corridos los tres en local (2026-11-03)**, con el
  mock dictando el registro (`POST /admin/dictar-registro`): 409 y 422 del gateway → 500; sin modelo → 500 con el
  enroll hecho y 0 filas con ese IMEI; registro bien y reintento → 500 «ya está registrado» con la solicitud en 28.
  Borrador 9. Falta medir qué contesta el gateway real a una reinscripción (en local es dictado).
- [ ] Que la sucursal ecommerce de un comercio que no es colombiano nazca en una ciudad de su país. **Corrido en local
  (2026-11-03):** `storeEcommerceCredential` de Partner sobre un comercio peruano crea la sucursal en la 1123, «TODAS LAS
  CIUDADES» de Colombia. `EcommerceBranchCreator` de legacy-application la tiene igual de fija. Los documentos imprimen
  «BOGOTÁ» sobre la 1123. Termina cuando la ciudad sale del comodín del país del comercio.
- [x] ~~Sembrar en prod la comisión FNG de Credifamilia Materiales (214)~~ — descartado como incidencia (2026-11-03):
  Materiales está en desarrollo y lo valida otra sesión de Miguel; que su tabla esté vacía en prod es esperable. Para
  cuando se despliegue: la siembra elige 214 o 216 con `app()->isProduction()` y en prod la 216 es Keygo, así que
  tiene que correr con `APP_ENV=production`.
- [ ] Validar en el backoffice que una entidad cuyas categorías exigen codeudor tenga catálogo de documentos para esa
  rama. Verificado en `main` (2026-11-02): sin filas `requires_cosigner = 1` en `lender_signing_documents`, la
  autorización del titular difiere al codeudor sin numerar ni generar y la solicitud queda en el estado intermedio con
  HTTP 200, sin error. Visto en la base local con AltaX (sus categorías piden codeudor y su catálogo no); en prod AltaX
  es coherente. Termina con la validación en el readiness o con la decisión de no hacerla. **Medido (2026-11-03): hoy no
  pasa** ni en prod ni en la base compartida de dev/qa/staging; en prod sólo Motai Renting (158) y Rent to Own (193)
  exigen codeudor y las dos tienen catálogo para esa rama. Queda latente: la validación sería para la próxima.
  ⚠ Lo que haría el caso si apareciera (`knowledge/cosigner-signature`, 2026-11-03): sin catálogo tampoco corre la
  compuerta del codeudor (`LoanAuthorizationService.php:128-132`), así que sin codeudor activo la solicitud llega a 11
  aunque la categoría lo exija.

- [ ] Decidir con producto si el asistente nuevo debe ocultar Sistecrédito al cliente moroso. Verificado en `main`
  (2026-11-02): el camino viejo (`PreApprovedLenderService`, listado v1 y legacy-application) lo quita si Sistecrédito
  lo marca `defaulter` y también en Energiteca (153) si no es aprobado; el adaptador de pre-approvals-service, que usa
  el asistente nuevo, lee `defaulter` y no lo usa, así que el moroso con cuenta activa sale aprobado. Termina con la
  decisión y, si aplica, la regla portada al adaptador. Depende de: producto — si el moroso se oculta o lo decide Sistecrédito.

- [ ] Decidir con negocio a qué estado va `pendiente_desembolso` de Welli. Verificado en `main` (2026-11-02):
  legacy-application lo lleva a 28 (Pendiente desembolso) y legacy-backend a 11 (Autorizada), con un TODO de paridad
  que advierte que marca como desembolsado un crédito que no lo está y llena `final_amount`. El de legacy-backend corre
  cuando el asistente nuevo reselecciona Welli. Termina con los dos mapas iguales. Depende de: negocio — confirmar el estado.
- [ ] Decidir qué hacer con la auditoría de cambios de usuarios y solicitudes en la migración. Verificado en `main`
  (2026-11-02): legacy-application registra antes y después, IP y agente en la tabla `log` con `ModelActivityLogger`
  sobre `User` y `UserRequest`; legacy-backend no tiene ese trait, así que lo que se edita por el sistema nuevo no
  queda auditado. Termina con la decisión de portarlo o reemplazarlo.

- [ ] Crear en Jira el defecto del registro de dispositivos para push sin servicio, con el borrador ya revisado por el
  guard en `artifacts/jira-push-tokens-sin-servicio.json`. Verificado en el código (2026-11-02): la app (`main-pro`) llama
  a alta, refresco y baja en `/v1/devices/push-tokens`, y ningún repo implementa esa ruta en `main`; messaging-service
  sólo envía desde el admin. Termina con el issue creado y su clave aquí. Depende de: Miguel — revisar el borrador y
  decidir el proyecto.


- [ ] Corregir los avisos de entidades del monolito viejo que no son idempotentes ni seguros (legacy-application):
  la guarda de autogestión `$lender->id == 68 && $lender->id == 133` nunca se cumple, así que no rechaza un código
  de compra ya usado (`SelfManagerController.php:87`); un «aprobado» repetido de Meddipay o Bancolombia rehace y
  reenvía el voucher, y Meddipay y Welli pueden sacar de 11 una solicitud autorizada; Payvalida marca como
  desembolsante el id fijo 8, que en la base local es Bancolombia; la ruta de Banco de Bogotá se llama
  `approbe.webhook`; un voucher sin `request_number` se guarda como `<documento>-.pdf` y lo pisan las demás
  solicitudes del cliente. Termina con cada caso corregido o descartado con evidencia.

- [ ] Revisar que editar el convenio de UN comercio con una entidad borra y recrea las garantías y los medios de
  pago de la ENTIDAD (`lender_guarantee_criteria` y `payment_methods_by_lender` no tienen comercio), así que
  cambia los de todos sus comercios; y que quitar un convenio no corre en transacción. Está en los dos
  monolitos (`knowledge/merchant-lender-agreement`). Termina con la decisión de producto y su tarea.
- [ ] Corregir que el guardado de datos personales v1 rechace con ONB005 al dueño que reenvía su propio
  documento: el pre-chequeo de duplicado sólo exime al codeudor; el v2 sí exime al dueño
  (`knowledge/returning-client-personal-info`). Termina con el caso corrido y la corrección o el descarte. **Corrido en
  local (2026-11-03):** reenviar el propio formulario por v1 da 422 por el correo (`unique:users,email` sin excepción)
  y, con otro correo, ONB005 con el celular enmascarado del propio cliente. Borrador 10 (Baja): falta medir si el
  wizard lleva de vuelta al formulario fuera del botón atrás o el doble envío.

- [ ] Ponerle a `user_requests_by_ecommerce_request` una restricción única sobre (`ecommerce_request_id`,
  `user_request_id`) y dejar escrito en el código que `ecommerce_requests.user_request_id` es «la solicitud actual
  del pedido» y la tabla el historial. Hoy sólo el `updateOrCreate` evita duplicados (en qa no hay; en prod no se
  midió). Termina con la migración en un PR y el conteo de duplicados de prod en 0 antes de aplicarla. La tabla se
  queda: un pedido pasa por varias solicitudes (499 en prod probaron otra entidad) y la usan unos 74 archivos de
  los dos monolitos; cambiarla por una columna en `user_requests` no compensa por ahora.
- [ ] Corregir el `redirect-url` del cobro de cuota inicial, quemado a la ruta de ecommerce aunque la solicitud sea
  del asesor. CONFIRMADO (2026-10-13): en local el canal del asesor llega al cobro viejo (`initial-fee-payment`) con
  una entidad que no es CreditopX y cuota inicial tecleada en el listado (Pullman + Sistecrédito, 467337), y
  `InitialFeePaymentService` arma la vuelta como `ecommerce/<hash>/<solicitud>/down-payment-validation/<tx>` sin
  mirar el canal. Termina cuando la vuelta de la pasarela de un cobro del asesor cae en su flujo.
- [ ] Decidir qué ve el comprador cuando la sucursal no tiene credencial de pasarela. Corrido en local (2026-10-13): el
  backend ya NO contesta 500 —desde el 2026-09-09 rechaza con 422 `LENDER_CONFIGURATION_NOT_FOUND` antes de crear nada,
  y el preview manda `payment_enabled`—, pero la pantalla de cuota inicial no usa ese dato y muestra el error genérico
  «No pudimos iniciar tu pago. Intenta de nuevo.», que invita a reintentar algo que nunca va a funcionar.
- [ ] Revisar la elección de credencial de Deceval: crear y firmar el pagaré eligen la credencial cada uno
  por su cuenta y al azar (`inRandomOrder`) cuando califican varias, así que la firma puede usar otra que la
  que creó el pagaré. Termina sabiendo si Deceval lo rechaza y cuántos comercios tienen más de una. **Medido en prod
  (2026-11-03): hoy no pasa.** Hay 5 credenciales de Deceval, ninguna repetida por dueño: comercios 24, 189 y 346,
  entidades 24 y 181, ninguna de sucursal; cada solicitud califica para una sola. Queda latente (una segunda
  credencial lo activa); no va al borrador.
- [ ] Corregir el resumen de una refinanciación, que cuenta dos veces los gastos de cobranza (como concepto
  propio y dentro del descuadre, porque el total ya los incluye). Lo que se escribe en el crédito sale bien;
  lo que se ve en la simulación y en la bitácora, no. **Medido en prod (2026-11-03):** sobre el último registro de cada
  crédito con cobranza, los movidos en noviembre (1.113, estado 2) traen la cobranza dentro de `total_payment_amount` y
  los movidos hasta agosto no; el comentario de `RefinanceCredit::preview` («NO entran», del 2026-08-31) quedó viejo.
  Borrador 11. La causa: `c24b9316` (2026-09-16) sumó la cobranza al total en `UpdateCreditopXRequestsCommand.php:333`;
  `RefinanceCredit` es de dos semanas antes y no se actualizó (`knowledge/creditopx-portfolio-servicing`).
- [ ] Decidir si la regla `NonOverlappingCollectionChargeRange` se usa: existe, nada la invoca, y los tramos
  de cobranza no tienen pantalla, así que dos tramos traslapados se cobrarían los dos. **Medido en prod (2026-11-03): hoy no
  hay traslapes** en `creditop_x_lender_collection_charges` (380 tramos de 95 entidades). Queda latente.
- [ ] Revisar que la refinanciación calcula la primera fecha con lógica mensual aun en créditos semanales o
  quincenales. Termina con la decisión de si debe usar el calendario de cortes de la entidad.
- [ ] Revisar los avisos de CreditopX que quedan pendientes: ya no hay tarea programada que los reintente,
  y sólo salen si otra petición toca a la misma persona o alguien llama la ruta interna. Termina con la
  decisión de quién los recupera (Entitlement por Temporal, según su repo) y la guía actualizada. **Medido en prod
  (2026-11-03): hoy no quedan colgados.** Los 11.973 eventos de `creditop_x_event_outbox` (desde el 2026-10-02) están
  entregados, 0 pendientes y 0 en cuarentena; el máximo de intentos es 13, así que algo los reintenta. Falta saber qué.
- [x] ~~Sacar del front la llamada a las rutas de cambio de celular de la firma, que se revirtieron del
  backend~~ — descartado (2026-11-03): el revert se revirtió el mismo 2026-10-07 (`57283ffa4`); `phone-change` y
  `change-phone` están en `main` de legacy-backend y en el tag `v0.6.41`, y en local la ruta que llama el front
  contesta 200.

- [ ] Que el auto-onboarding use el pipeline de KYC cuando el comercio va por él: hoy `auto-onboarding/verifying.tsx` y
  `otp.tsx` (frontend-monorepo) usan sólo los repositorios v1, y el formulario normal elige por `resolveKycFlow`. Leído en
  `main` (2026-11-03); falta correrlo en local con un comercio en el pipeline y con auto-onboarding. Borrador 22.

- [ ] Que el código de autogestión no venza antes el último día del mes: `self-manager-api` compara el vencimiento
  (último día del mes) contra la fecha de hoy en UTC (`qr-generator.go` `currentTime`, `isStoredCodeExpired`), así que desde
  las 19:00 de Colombia de ese día lo da por vencido. Leído en `main` f1d8002 (2026-11-03). Borrador 23.

### Baja — documentación y comentarios que dicen lo contrario del código

- [ ] Corregir el comentario de `ValidateInitialFeePaid` («fuera de ecommerce la cuota inicial nunca pasa
  por la pasarela»): el front nuevo y la autogestión del viejo sí la cobran por la pasarela. Sigue en `main`
  (2026-11-03), línea 82.
- [ ] Corregir el comentario de `RefinanceCredit` que dice que el total no incluye la cobranza (sí la
  incluye desde que el proceso nocturno la suma al total). Sigue en `main` de legacy-application (2026-11-03); medido en
  prod: los créditos movidos desde septiembre la traen (borrador 11).
- [x] ~~Actualizar la guía y la configuración del outbox de CreditopX, que describen una entrega cada minuto
  que ya no existe~~ — ya corregido en `main` (2026-11-03): `docs/creditopx-event-outbox.md` no habla de cada minuto
  y dice que Temporal pide el envío cada 30 segundos (cambio del 2026-10-06); la config no trae intervalo.
- [x] ~~Corregir el comentario de `LenderRetrievalService` (legacy-backend, cerca de la línea 62), que dice que
  el motor suma lo colocado en memoria~~ — ya no está en `main` (2026-11-03): ese bloque ahora explica la memoización
  de categorías por instancia.
- [ ] Corregir el comentario de `AbacoConsultStateResolver` («vale 1 mes»): el código usa 7 días por defecto. Sigue
  en `main` (2026-11-03): `AbacoConsultRepository::DEFAULT_VALIDITY_DAYS = 7`, y prod no define
  `consult_validity_days`.

### Seguridad — decidir con el equipo

- [ ] Que el desembolso IMEI (`POST api/loans/requests/device/{id}/disburse`) mire el estado de la solicitud y quién
  lo pide. La ruta quita al grupo `requests` sus tres middlewares, entre ellos `validate.authorized.status`, y ese grupo
  no tiene autenticación. El controlador sólo exige un IMEI guardado. Para SmartPay, `disburseImeiRequest` lleva la
  solicitud a estado 11 sin mirar el estado previo; `createFirstRegister` no duplica el histórico, pero con la solicitud
  ya en 11 se repiten el registro de estado, el PDF, el plan de pagos, el correo, el voucher y la cancelación de los
  otros créditos del cliente. Para las demás entidades, `authorize()` tampoco mira el estado y toma el último OTP
  validado del usuario, sin atarlo a la solicitud. El id es secuencial. **Corrido en local (2026-11-03, uReq 468087,
  SmartPay 152):** repetido sobre una autorizada da 200 y deja otro registro de «Desembolso IMEI»; sobre una cancelada
  (8) la vuelve a 11 con 200; la ruta normal de autorización la frena con 403 `CREDIT_ALREADY_DISBURSED`. Todo sin
  sesión. Termina cuando se decide con el equipo qué guarda va (estado esperado, sesión o token del flujo) y está.
- [ ] Rotar y borrar de Jira los secretos en texto plano que vio el barrido del 2026-11-02 (no se copió ningún valor):
  credenciales de Twilio para República Dominicana en CRED-46, la llave interna del bloqueo de equipos en CRED-134 y un
  certificado de Deceval en CRED-69. Termina con los secretos rotados y los issues editados. Depende de: Miguel /
  infraestructura — rotar.

- [ ] ⚠ URGENTE · Cerrar la inyección de objetos PHP del checkout ecommerce: `POST ecommerce-request/create/{partner_id}`
  (legacy-backend, grupo sin autenticación en `Modules/Onboarding/routes/api.php`) llama a `unserialize()` sin
  `allowed_classes` sobre el pedido, la vuelta, la config y la URL de proceso que llegan en base64 en la dirección
  (`EcommerceRequestService::deserialize*`), antes de validar la credencial. Igual en legacy-application
  (`WoocommerceController`, líneas 732-767). El checkout de Corbeta ya usa `allowed_classes => false`. No se probó
  la explotación. Termina con `allowed_classes => false` (o JSON) en los dos monolitos y el contrato de los
  complementos revisado. Depende de: el equipo — priorizar y avisar a seguridad. **Confirmado por lectura de `main`
  (2026-11-03):** los cuatro `unserialize()` de `EcommerceRequestService` (640, 651, 660, 670) y los de
  `WoocommerceController` (732-767) no pasan `allowed_classes`, en un grupo sin auth y antes de validar la credencial;
  `CorbetaCheckoutController` (950) ya usa `allowed_classes => false`. NO se intentó explotarlo. Borrador 12.
- [ ] Revisar la credencial de tienda ecommerce: se arma como `bin2hex(allied_id . hash . fecha)` y el hash de la
  sucursal es público (viaja en las direcciones), así que es predecible; igual en los dos monolitos. Termina con
  credenciales aleatorias y la rotación de las existentes decidida. **Confirmado por lectura de `main` (2026-11-03):**
  `AlliedManagementService.php:1418` (legacy-backend) y `EcommerceBranchCreator.php:91` (legacy-application) hacen
  `bin2hex($allied->id . $branch->hash . date('Y-m-d'))`. Borrador 13.
- [ ] Sacar la contraseña del certificado de Credifamilia Consumo del log: `CredifamiliaConsumo::makeClient`
  (legacy-backend) manda `certPassword` al tracer en cada radicación. Termina cuando el log no la incluye y se
  decide si hay que rotar el certificado. De paso: el comando de siembra de esa credencial escribe
  `credifamilia_consumo_cert/key/cert_password`, pero la acción lee `credifamilia_cert/key/password`. **Confirmado y
  ACTIVO (2026-11-03):** `CredifamiliaConsumo::makeClient` (línea 438) loguea `certPassword` al tracer; la traza
  «making SoapClient for CredifamiliaConsumo» salió 14 veces en 24 h en prod (sin traer el cuerpo). Borrador 14.

- [ ] Decidir cómo frenar el abuso del pre-registro de comercios: el token de servicio viaja en la página y
  el único límite es por correo, así que un programa que cambie el correo en cada envío no tiene freno.
  Termina con la decisión (captcha, límite por origen detrás del gateway u otro). **Confirmado en `main` (2026-11-03):** token Sanctum `PUBLIC_MERCHANT_SIGNUP_TOKEN` en el bundle de la landing;
  `throttle` 10/min sólo por email (`AlliedV1/RouteServiceProvider`); sin captcha; cada envío crea una fila y loguea
  los datos personales. El propio código pide captcha. Falta mirar el gateway/WAF. Borrador 16.
- [ ] Encender el interruptor que exige el identificador firmado en la vista previa del pago: apagado por
  omisión, el número de solicitud (consecutivo) sigue devolviendo el nombre completo del titular. **Confirmado por
  lectura de `main` (2026-11-03):** `WompiPaymentController` acepta un id numérico cuando
  `services.wompi.payments.require_credit_token` es falso (default en `config/services.php:352`), y
  `PaymentIntentService::preview` devuelve `user_full_name`; la ruta `payments/{credit}/preview` es pública. En local
  una llamada sin sesión llegó a la lógica. Borrador 15.

### Seguridad — el admin de legacy-application (salen de LEER `main` 05e6ad4d; mapa en `knowledge/admin-panel`)

- [ ] Poner chequeo de permiso a las acciones del admin que ESCRIBEN y hoy sólo exigen estar logueado: la baja de
  Usuarios (`UserController::disableUser`, además por GET) y la de usuarios comerciales, desactivar una entidad
  (`LenderController::destroy`), borrar credenciales de integración (`CredentialsController::destroy`, borrado real),
  las reglas y la frecuencia de Datacrédito, el disparador del punto de venta (`updateTrigger`), cambiar el estado de
  una solicitud al gestionarla (`UserRequestController::update`), la validación manual (`/validacion-manual`, pasa a
  10 o a 6) y los envíos de mensajes de marketing. Termina cuando cada una tiene su FormRequest o policy con el
  permiso que ya usa el menú, o se descarta con el motivo. **Confirmadas las nueve en `main` 1755ab4f = tag v1.2.8
  (2026-11-03):** sin `can:` ni `authorize`; las bajas van por GET (`admin.php:37`, `:50`); `CredentialsController::destroy`
  es borrado duro; la validación manual además manda Twilio. legacy-backend tiene cuatro equivalentes en Partner sin
  permiso, detrás de `auth.cognito`, que no rechaza. Borrador 21.
- [ ] Cerrar el alcance de las lecturas y acciones por id en la URL: el detalle de un crédito CreditopX y el
  bloqueo, desbloqueo y PIN del celular financiado (`deviceManagement`, `devicePinUnlock`), los documentos de
  identidad de un usuario (`getUserDocument`), su formulario y sus solicitudes. Termina cuando un rol de comercio no
  puede abrirlas para un cliente de otro comercio. **Confirmado en `main` (2026-11-03):** ninguna compara el comercio;
  `getUserDocument` devuelve AML e imágenes de ADO. **Y más grave:** en legacy-backend `lock-device`, `unlock-device`,
  `unlock-pin-device` y `get-device-status` (`Partner/routes/api.php:211-214`) están FUERA de `auth.cognito` y toman el
  tenant del request. Borradores 19 (equipos) y 20 (datos por id).
- [ ] Revisar las listas que no filtran por rol: Usuarios (sólo recorta a Entidad Comercio), Links de pago (sólo al
  perfil 6) y Revisión de perfilamiento. Termina con la decisión de qué ve cada rol. **Confirmado en `main` (2026-11-03):** Revisión de
  perfilamiento además no tiene permiso y filtra por el `allied_id` del request (el rol sólo recorta el desplegable).
  Borrador 17.
- [ ] Sacar las rutas de desarrollo del admin o protegerlas: `/test-perfilamiento`, `/create-profiling` (termina en
  `dd()` y sube el límite de memoria) y `/pruebas-modelo`, las tres sin chequeo. Termina cuando no responden en un
  ambiente desplegado. **PARCIAL en `main` = tag v1.2.8 (2026-11-03):** las tres piden sesión y
  `create-profiling` además `view dashboard module`; pero no hay chequeo de ambiente, `create-profiling` escribe
  (`Profiling::create`) y `/pruebas-modelo` llama a un servicio externo de replit. Borrador 18.

### Admin — comportamiento distinto al esperado

- [ ] Alinear los permisos del menú con los del backend: «Usuarios» se muestra con `view list of users` y su listado
  exige `view users`; Reportes y las vistas de CreditopX tienen el mismo desfase. Termina con una lista de los pares
  y la decisión de cuál manda.
- [ ] Corregir el filtro de Autorizaciones para Admin comercio: compara `allied_branch_id` con una colección
  (`where` en vez de `whereIn`, `AuthorizationController` ~28). Termina reproducido o descartado con un Admin comercio
  de varias sucursales.
- [ ] Sacar el `dd($exception)` de `PaymentLinkController::store` (~86): si falla el alta, el admin muestra el volcado
  de la excepción en vez de un error. Termina cuando un fallo forzado muestra un mensaje.

## Objetivo

Que ningún defecto encontrado al verificar el código se pierda en una conversación. Este contenedor junta
los que salen al recontextualizar el corpus del equipo o al contestar una pregunta, con la evidencia para
reproducirlos, hasta que cada uno pase a su propia tarea con Jira o se descarte.

## Dónde se toca

| defecto | repo | dónde |
|---|---|---|
| ADO 8/9/16 → error de servidor | legacy-backend | `Modules/Identity/App/Services/AdoService.php` (`mapAdoState`, ~202-219; catch en ~121) y `ValidationStatusService.php` (~217) |
| tope de ADO cancela sin motivo | frontend-monorepo · legacy-backend | `identity-validation.repository.ts` (~286-292), `identity-validation-instructions.tsx` (~240-242), `retry-validation.tsx` (~65), `request-canceled.tsx` (~47-54); `app/Http/Middleware/ValidateRiskCentralAttempts.php` |
| firma sin cuota inicial fuera de tienda | legacy-backend · frontend-monorepo | `Modules/Loans/App/Http/Middleware/ValidateInitialFeePaid.php` (~82-86); `available-lenders.tsx` (~711) |
| `redirect-url` y 500 del cobro | legacy-backend | `Modules/Loans/App/Services/InitialFeePaymentService.php` (~294 credencial, ~327 redirect) |
| autorizar sin cargar cupo | legacy-application | `CreditopXRequestHistoryController` / servicio de autorización (~1104-1115) |
| credencial de Deceval al azar | legacy-backend · legacy-application | `app/Models/RiskCentralCredential.php` (~82-107); `Modules/Loans/App/Actions/DecevalSoap.php` (~55-59 y ~162-166) |
| refinanciación (doble conteo, fecha mensual) | legacy-application | `app/Actions/CreditopX/RefinanceCredit.php` (~57-79, ~273-290) |
| tramos de cobranza | legacy-application | `LenderCollectionChargeService.php`; la regla `NonOverlappingCollectionChargeRange` |
| avisos pendientes de CreditopX | legacy-backend · legacy-application | `CreditopXEventPublisher.php`, `CreditopXDeliveryWake.php`, `app/Console/Kernel.php`; `docs/creditopx-event-outbox.md`, `config/creditop_x_events.php` |
| cambio de celular en la firma | frontend-monorepo | `promissory-note.repository.ts` (~190-240), `otp-validation.tsx` (~100-130) |
| pre-registro de comercios | legacy-backend · frontend-monorepo | `EnsureAlliedPreRegistrationToken.php`, `Modules/AlliedV1/App/Providers/RouteServiceProvider.php`; `apps/landing/src/lib/merchant-signup-form.ts` |
| vista previa del pago | legacy-backend | `Modules/Loans/routes/api.php` (~179), `WompiPaymentController.php` (~82-103), `config/services.php` (~352) |

Las líneas son de `origin/main` del 2026-10-09 (legacy-backend `7d0be305`, legacy-application `d0a3a430`,
frontend-monorepo `33941936`): se mueven, así que se ubican por el nombre.

## Cómo se ataca

1. Reproducir antes de abrir nada: `make harness-case` con el caso que corresponda, contra `local`
   (`TARGET=local` explícito), y dictando la central de riesgo por cédula cuando el defecto depende de ADO.
2. Si se reproduce: tarea propia con Jira (`make jira-create`), y la casilla de acá se marca con el issue.
3. Si no se reproduce: la casilla se marca con la corrida que lo descarta, y la regla correcta va al
   conocimiento local si hace falta.

## Lo que NO entra

- Las mejoras de las herramientas (de my-tools o del playground compartido): van a su contenedor (`canon`, `harness`, `tablero`…).
- Lo que ya tiene tarea con Jira: se enlaza, no se duplica.
- La prosa del corpus del equipo: lo que ya quedó corregido en canon no es una incidencia.

## Referencias

- [ADO: tope por persona](knowledge:identity-validation) ·
  [ADO: estados](knowledge:identity-validation)
- [Cuota inicial y compuerta de la firma](knowledge:creditopx-payment-application)
- [Refinanciación](knowledge:creditopx-portfolio-servicing) ·
  [Cobranza por tramo](knowledge:creditopx-portfolio-servicing)
- [Cupo mensual](knowledge:creditopx-quota) ·
  [Avisos de CreditopX](knowledge:creditopx-portfolio-servicing)
- [Emisor del pagaré](knowledge:deceval-promissory-note)
