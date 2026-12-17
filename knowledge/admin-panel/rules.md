# Admin de legacy-application: secciones, roles y escrituras

El mapa del panel `admin.<host>` de `legacy-application` para entender qué hace cada sección por el
negocio, quién la ve y qué escribe, antes de tocarlo o de usarlo para preparar una prueba. Describe el
código de `main`; no dice qué permisos tiene cada rol en una base concreta (eso vive en la base, ver
abajo) ni mide el uso de nada.

## Quién entra y qué es cada perfil

Al admin entran sólo los usuarios con alguno de estos roles (`FortifyServiceProvider::shouldAuth`):
Administrador, Operaciones, Entidad, Superadmin comercio, Admin comercio, Mesa de servicio, Tesoreria,
Contabilidad, Analista, Logistica y Entidad Comercio. **Cliente y Comercial (el asesor) no entran**: el
asesor trabaja en el wizard, no acá.

El perfil del usuario (`users.user_profile_id`) es el mismo número que su rol de Spatie. El orden sale
del seeder de roles: 1 Cliente, 2 Administrador, 3 Operaciones, 4 Comercial, 5 Entidad, 6 Superadmin
comercio, 7 Admin comercio, 8 Mesa de servicio, 9 Tesoreria, 10 Contabilidad, 11 Analista, 12 Logistica.
El 13, Entidad Comercio (el usuario de una entidad, atado por `users.lender_id`), está como constante
en `UserProfile` y no en el seeder. Las cuentas internas llevan su perfil como prefijo de la cédula y
del celular (`2-…`, `4-…`); las de cliente, no.

**Qué permiso tiene cada rol no se puede saber desde git**: el seeder de permisos está incompleto y
asigna por ids numéricos, que dependen del orden de inserción de cada base, y muchos permisos se dan
directo por usuario. Para el reparto real hay que leer `role_has_permissions` y `model_has_permissions`
en la base del ambiente.

## El menú y el backend piden permisos distintos

El menú lateral se arma en `resources/js/navigation/vertical/` en este orden: Dashboard, Reportes,
Gestión, Créditos de consumo (CreditopX), Configuración y Tecnología. Cada ítem pide un permiso para
MOSTRARSE, pero la acción del backend suele pedir otro, o ninguno: por ejemplo, «Usuarios» se muestra con
`view list of users` y su listado exige `view users`. El grupo de rutas `admin` (`RouteServiceProvider`
y el grupo `admin` del `Kernel`) exige estar autenticado y pasa por `moved.to.backoffice`
(`MovedToBackoffice`), que bloquea las pantallas declaradas en `MovedScreen` como migradas al nuevo
backoffice: no hay `can:` de grupo, ni chequeo en el controlador base, ni `Gate::before`. Lo que limita
es el login, ese bloqueo por pantalla migrada, el `can:` que lleve cada ruta (los vouchers, los pagos,
recuperación, subsidio, refinanciación y condonación de CreditopX, bloqueo de dispositivos y «Validar
usuario»), el `authorize()` de cada FormRequest y el alcance que arma cada controlador (por rol,
`allied_id`, `multiple_allieds` o `lender_id`). Que un ítem no aparezca no prueba que su URL esté
cerrada.

## Gestión: usuarios, solicitudes y autorizaciones

- **Usuarios** (`/usuarios`) busca a CUALQUIER usuario —clientes y cuentas internas— por nombre, id,
  cédula, correo o celular, con una expresión regular. Desde ahí se ven sus solicitudes, su formulario y
  sus documentos de identidad, se edita (`update user`; una ficha temporal no se edita), se valida o
  rechaza su identidad a mano (`validate identity manually`, delegada al microservicio de `legacy-backend`)
  y se da de baja, salvo que la guarda de baja lo impida (ver «Las bajas son lógicas»).
- **Solicitudes** (`/solicitudes`) es la bandeja operativa: cada perfil gestiona su etapa (documentación,
  autorización, facturación, logística) y cambia el estado. Al «gestionar», el estado nuevo NO lo elige
  quien gestiona: sale de la fila de `status_per_profiles` del comercio (`allied_id`) y del perfil del
  usuario QUE GESTIONA —no del comercio de la solicitud—, salvo que se pida 6, 7 o 20, que se aplican
  tal cual. Cambiar los módulos de un comercio (su pestaña «Módulos») cambia el flujo operativo de sus
  usuarios.
- **Comercio**, **Autorizaciones**, **Perfilamiento usuarios** y **Mensajes marketing** completan la
  sección; los mensajes se mandan por Twilio a una lista de teléfonos. Autorizaciones se oculta del menú
  para usuarios de comercios de República Dominicana.

## Créditos CreditopX

«Créditos de consumo» (`/solicitudes-originadas`) es la cartera de los créditos que originó Creditop:
estado, amortización y pagos; registrar o reversar pagos; cambiar fecha de pago o plazo; anular,
condonar o refinanciar; marcar el producto recuperado; bloquear o desbloquear el celular financiado y
mandar el link de pago. Con `manage creditop interest subsidy` se fija el subsidio de intereses de un
crédito y se descarga la liquidación del subsidio para conciliar con cada comercio. El listado exige
`view creditop x requests`; sin `see all ctopx request` se ve sólo el buscador por cédula. Funnel,
Gestión de cartera, Pagos y facturación y Cupos rotativos son vistas de la misma cartera.

El listado muestra el botón «Reporte Créditos renting» sólo a quien lo puede bajar
(`EntityReportCatalog::rentingReportFor`): el permiso `download entity reports` y, además, ser
Administrador o estar vinculado a la entidad del reporte por su lender o su comercio (`allied_id` o
`multiple_allieds`), buscados por slug. La descarga va por `reportes-entidad/{report}/descarga`.

Una utilización de cupo rotativo (`revolving_credit_id` no nulo) no se gestiona desde su detalle: el
servidor rechaza plazo, refinanciación, condonación, recuperación y anulación, y la vista lo avisa
(`isRevolvingUtilization`). El envío y la validación del OTP de cambio de fecha y plazo exigen
`update creditop x requests`, el mismo permiso que el cambio.

El cupo rotativo entero sí se gestiona, desde su propia vista (`/cupos-rotativos/{revolvingCredit}/…`,
`RevolvingCreditManagementController`): cambiar la fecha de pago (`update creditop x requests`, con el
OTP del cliente) y simular y aplicar una condonación (`condone creditop x credit balances`) o una
refinanciación (`refinance creditop x credit`), los mismos permisos que en un crédito de consumo. La
refinanciación deja el cupo bloqueado para compras hasta que se salde.

Las prórrogas de bloqueo (DeviceLockingV1) son días de mora extra antes de bloquear el equipo de un crédito,
por acuerdo de pago. Todas las rutas exigen `manage device lock graces` (la usa el Superadmin comercio) y
`DeviceLockGraceScope` aplica el alcance por comercio. Por crédito: `solicitudes-originadas/{userRequest}/prorroga-bloqueo`
(`DeviceLockGraceController@show`, `upsert` con PUT, `revoke` con DELETE). En bloque, desde la página «Prórrogas
de bloqueo» (`device-locking/prorrogas`, ítem del menú de Créditos de consumo, oculto para el país 60):
prórrogas activas, previsualización y aplicación de lotes, historial y reversión de un lote, y tope por comercio
(`device-locking/prorrogas/topes/{alliedId}`).

Al bloquear manualmente (`deviceManagement`), si el backend responde 409 con `message` `LOCK_GRACE_ACTIVE`
porque hay una prórroga vigente, el controlador devuelve 409 con `code` `LOCK_GRACE_ACTIVE` y sólo las fechas
de la prórroga (`grace.lockFrom`, `grace.grace.expiresAt`, `grace.grace.lockFrom`): no manda el crédito, la
mora, el motivo ni quién la dio, porque el IMEI llega en la petición sin comprobar el alcance del usuario. El
front lo muestra y ofrece «Quitar prórroga y bloquear»; no es un error del servicio. Con 503 y
`LOCK_GRACE_UNVERIFIED` (el backend no pudo leer la prórroga y no bloqueó a propósito) devuelve 503 con ese
`code`, y se puede reintentar. Cualquier otro 409 o 503 sigue como error. El intento se audita igual
(`DeviceLockAuditor::record`).

## El historial de un crédito CreditopX lleva dos estados

En `creditop_x_requests_history`, `creditop_x_requests_status_id` es el estado del crédito, del catálogo
`creditop_x_user_request_statuses`. `CreditopXUserRequestStatus`, con las mismas constantes en los dos monolitos,
nombra 1 al día, 2 en mora, 3 paz y salvo, 4 cancelado (lo escriben la anulación y la anulación de un cupo
rotativo), 6 producto recuperado, 7 recuperado por fondo de garantías, 8 administrado externamente, 9 fallecido,
11 fraude, 12 incapacidad total o permanente, 13 insolvencia y 14, 15 y 16 los recuperados por reclamación
(fallecido, incapacidad y fraude). No hay 5, y el 10 (`RESERVED_PARKED`) no tiene fila en el catálogo. Fallecido,
fraude e incapacidad (`SUSPENDED`) suspenden el crédito; 1, 2 y 13 (`LIVE`) son los vivos, y sólo 1 y 2
(`COLLECTABLE`) reciben cobranza. `status` es el de la fila: 1 la vigente, 0 una reemplazada o desactivada, 2 una
anulada (`CancelCredit::ANNULLED_REGISTER_STATUS`), 5 una reversada por un pago revertido, 8 la de un crédito de
entidad `externally_serviced` (en los dos monolitos) y, en la fila que cierra un crédito, el mismo número de su
estado: 6 y 7 las de recuperación, 9, 11 y 12 la de un suspendido y 14 a 16 la de un recuperado por reclamación.
Insolvencia no cierra: el crédito sigue en una fila con `status` 1 y estado 13.

Anular desde este admin (`disable`, con `cancel creditop x requests`; las reglas viven en `CancelCredit`) exige el
motivo (`reason`: `retracto` u `operativa`, de `CreditopXCreditStateChange::CANCELLATION_REASONS`) y admite una
nota. Rechaza primero las utilizaciones de cupo rotativo (`revolving_credit_id` no nulo: se gestionan desde el
cupo). Dentro de la transacción, `CreditStateWriter::lockCurrent` bloquea la solicitud y la fila, que tiene que ser
la más reciente del crédito sin contar las de `status` 0 y 5 (si no, pide recargar), y rechaza el cambio si el
crédito tiene otra fila viva (`status` 1 u 8). Después rechaza un crédito ya anulado, uno cuya fila no está en
`status` 1 y uno con plata en camino (`MoneyInTransit`: pagos retenidos, un pago en caja pendiente o una
transacción de pasarela abierta, o aprobada sin aplicar, de los últimos `WINDOW_DAYS` días). Si pasa, pone la
solicitud en 8, deja en cero los saldos de esa misma fila (`ZeroBalances`, también los días de mora), la pasa a
`status` 2 y estado 4, y deja el rastro en `creditop_x_credit_state_changes` (acción `cancel`, con el motivo y el
saldo que tenía) y un `ANNULMENT` en `creditop_x_log`. Los rechazos vuelven como 422 con el mensaje a una petición
JSON y como flash a una de Inertia.

La cancelación del monolito nuevo (`CreditopXRequestHistoryService::disableCreditopXRequest`) sólo pone
la fila en `status` 0 y registra un `CANCELLATION`: no toca la solicitud ni el estado del crédito. Para
saber si un crédito se anuló o canceló hay que mirar también `creditop_x_log`. Marcar producto recuperado
(`MarkProductRecovered`) pasa por el mismo bloqueo y la misma revisión de plata en camino y cierra el crédito en
una fila nueva con 6 en `status` y en el estado y los saldos en cero, y deja la anterior en 0. Recuperado por fondo
de garantías (`applyRecovery`) sólo se puede sobre la fila vigente y nunca sobre una utilización de cupo rotativo
(`manageRejection`): la replica con 7 en `status` y en el estado, sin tocar los saldos, y deja la anterior en 0.

Los estados especiales los gestiona `CreditopXCreditStateController` (rutas `estado-especial`, `reclamacion`,
`condonar-perdida` y `quitar-estado-especial`), que escribe por `CreditStateWriter`. Marcar fallecido, fraude o
incapacidad (`MarkSpecialState`) aplica antes el saldo a favor retenido y cierra el crédito en una fila con el
mismo saldo, sin fila vigente; marcar insolvencia lo reemplaza por otra fila vigente con estado 13. Una reclamación
pagada (`SettleClaim`) aplica lo indemnizado, condona el resto y cierra en el recuperado que corresponde (14 a 16);
condonar la pérdida (`WaiveSuspendedLoss`) deja el saldo en cero sin cambiar el estado; quitar el estado
(`ReleaseSpecialState`) devuelve el crédito a al día o en mora según sus días de mora.

## Facturación y recaudo suma por mes, no cuota por cuota

La pantalla de facturación y recaudo de créditos de consumo (`CreditopXPaymentManageController::index`)
cruza dos sumas mensuales. Facturado es `installment_value + next_payment_insurance` de las filas de
corte del historial, de solicitudes 10 u 11, sin rotativos ni pruebas ni usuarios atípicos, con el mes
de la fecha de corte más cinco días. Recaudado es `valor_pagado` de `VW_CtopX_Payments_Report` por mes
de pago, sin cuota inicial ni rotativos; la vista no filtra por estado del pago, así que pendientes y
reversados suman. El porcentaje es recaudado sobre facturado del mismo mes, y puede pasar de 100. Los
filtros mandan comercio y las dos fechas.

## El comercio ve un crédito por cédula y sus solicitudes por asesor

En la plataforma del comercio, «Créditos propios» (`Customer\CreditopXRequestHistoryController`) no
lista: busca por cédula un registro con `status` distinto de 0, de un cliente, cuya solicitud sea del
mismo comercio del usuario y que no sea un rotativo. No filtra por sucursal, asesor ni estado del
crédito. Los cupos rotativos del cliente salen aparte, filtrados por las entidades habilitadas para el
usuario y no por el comercio donde se originaron. «Solicitudes» (`Customer\UserRequestController`) sólo
muestra las que tienen como `corporate_user_id` al asesor que mira, salvo que el hash de su sucursal
esté en `allowed_comerces_to_se_all` de `express_credit_study_configuration`: las de un asesor que se
fue no las ve nadie más del comercio.

## Configuración: comercios, entidades y reglas

- **Comercios** (`/aliados`): alta y datos del comercio, sus puntos de venta (con QR), zonas, entidades
  habilitadas por comercio y por punto de venta, módulos, credenciales de ecommerce, productos, usuarios
  comerciales y el usuario de prueba. En la pestaña de ecommerce se editan la plataforma, la URL y las
  llaves de una sucursal ecommerce, y se emiten (el token se muestra una sola vez) o revocan los tokens de
  payment-link de la sucursal; revocarlos deja a la tienda sin poder generar enlaces de pago. El alta del
  usuario de prueba crea además una sucursal ecommerce de prueba aparte (ver `merchant-onboarding`), y
  hay una acción para crearla en comercios que no la tienen. Guardar un punto de venta apaga sus
  entidades (`LendersByAlliedBranch::switchOffBranch`) y vuelve a encender (`switchOn`) las
  seleccionadas, conservando los `document_types` que cada una ya tenía ahí; una entidad recién sumada
  toma los de la propia entidad. Pasar un comercio a inactivo por «Churn» o «No implementado» apaga a
  todos sus usuarios activos.
- **Entidades** (`/entidades`): el catálogo de entidades financieras, sus líneas de crédito y tasas, sus
  usuarios Entidad Comercio y el ajuste de la tasa de usura. Desactivar una entidad es `status = 0`.
- **Reglas** (`/reglas`, se abre desde la edición del punto de venta): las reglas duras por entidad,
  comercio y punto de venta; las reglas de Datacrédito por punto de venta y entidad
  (`lender_datacredito_rules`), y la frecuencia de Datacrédito por comercio (`datacredito_frequencies`,
  la periodicidad con que se consulta Experian). El disparador de Experian
  (`allied_branches.datacredito_trigger`) se guarda desde el mismo lugar, para un punto de venta o, con
  `apply_all`, para todos los del comercio.
- **Links de pago**, **Integraciones** (credenciales entre entidad y comercio), **Bloqueo de
  dispositivos**, **Encuestas modales**, **Perfilamiento** (Revisión de perfilamiento y Validar usuario)
  y **Centrales de riesgo** completan la sección. Para usuarios de comercios de República Dominicana se
  oculta el encabezado «Configuración» y el ítem «Video tutoriales», no el resto de los ítems.

## Centrales de riesgo y validación de usuarios

«Centrales de riesgo» (`view risk centrals module`) guarda las credenciales de los burós, muestra
cuántas consultas hizo cada comercio y tiene la consulta manual de Experian por cédula. ⚠ **Esa
consulta manual no lee caché: dispara una consulta NUEVA y facturable** al buró, a nombre del comercio
«Creditop», y deja un rastro en `logs`.

«Validar usuario» (`can:view user validation module` en la ruta `validacion-usuario`) muestra el perfil
de riesgo de una cédula (score de Datacrédito, Ágil Data, Mareigua, TusDatos, capacidad de
endeudamiento) y deja rastro en `logs` de quién consultó, antes de cualquier recorte. Encima del
permiso, `ProfilingReviewController::userValidation` aplica `RiskProfilePolicy`: el Administrador ve
cualquier cliente; cualquier otro rol con el permiso sólo ve clientes con solicitudes en sus comercios
(`allied_id` o `multiple_allieds`, vía `UserRequestPolicy::alliedIdsOf`) y recibe 403 si no. El corte
va en el servidor, antes de armar el payload, porque Inertia manda los datos aunque la vista los
oculte. Para quien no es Administrador, el historial de perfilamiento por comercio también se limita
a sus comercios.

El botón de consulta manual a Datacrédito dentro de «Validar usuario» sólo se muestra con
`view risk centrals module` (`can_query_datacredito`), el mismo permiso que exige la consulta.

## Las bajas son lógicas

Dar de baja un usuario no borra la fila: la deja con `status = 0`, le agrega a la cédula el sufijo
`-t<n>` (el siguiente libre) y vacía correo y celular. La de **Usuarios** (`/usuarios/{id}/eliminar`)
además vacía `cognito_id`; las de usuarios comerciales y de entidad no. Sus solicitudes y sus datos de
centrales quedan en la cuenta vieja: con la cédula libre, el próximo registro crea un cliente nuevo y
las centrales se consultan otra vez. Por eso se usa para repetir pruebas (`bin/pg admin
client-disable`). Las bajas de Usuarios y de usuarios comerciales son **GET** sin chequeo de permiso;
la de usuarios de entidad sólo frena a un Entidad Comercio que intente dar de baja a alguien de otra
entidad.

`UserDisableGuard` frena las tres bajas (Usuarios, usuarios comerciales y usuarios de entidad) cuando la
persona tiene algo que cuelga de su cuenta: un crédito CreditopX en el historial, un pagaré firmado, una
solicitud en un estado posterior a la decisión (Desembolsada, Pendiente de autorización, Autorizada,
Cuota Inicial, Pendiente de formalización, entre otros, buscados por nombre) o una transacción con una
entidad que no esté en un estado terminal. Que el crédito esté al día, en mora o pagado no cambia nada.
Antes de la baja, `usuarios/{id}/eliminacion` devuelve los motivos para el diálogo. Para repetir una
prueba, la baja sólo funciona con clientes que no llegaron tan lejos.

## Escrituras que no piden permiso

Estas acciones escriben y sólo dependen de que el usuario esté logueado: la ruta no lleva `can:` y el
controlador recibe un `Request` plano o un FormRequest cuyo `authorize()` devuelve `true`.

- Las bajas de Usuarios (`usuarios/{user}/eliminar`) y de usuarios comerciales
  (`aliados/usuarios/{user}/deshabilitar`), las dos por GET.
- Desactivar una entidad (`LenderController::destroy`, `status = 0`).
- Borrar credenciales de integración (`CredentialsController::destroy`): borrado real de la fila de
  `lender_allied_credentials`, sin papelera.
- Guardar las reglas de Datacrédito (`actualizar-reglas-datacredito`) y crear o actualizar la frecuencia
  de Datacrédito (`crear-`/`actualizar-frecuencia-datacredito`).
- Guardar el disparador de Experian (`AlliedAlliedBranchController::updateTrigger`), que con `apply_all`
  pisa el de todos los puntos de venta del comercio.
- Gestionar una solicitud (`UserRequestController::update`): cambia su estado, monto final, número de
  solicitud y de orden, sobre cualquier solicitud por id, sin mirar su comercio.
- La validación manual por solicitud (`POST /validacion-manual`): su `StoreRequest` autoriza siempre;
  pasa la solicitud a 10 si la validación es «Si» o a 6 si no (a 2 si estaba en 21), manda la respuesta
  por Twilio y guarda la validación. La validación por usuario (`usuarios/{user}/validacion-manual`) sí
  exige `validate identity manually`.
- Desactivar un link de pago y emitir o revocar los tokens de payment-link de una sucursal ecommerce.
- Los envíos de mensajes de marketing, de prueba y masivo: sus FormRequests autorizan siempre; sólo la
  pantalla exige `send marketing messages`.

Cualquier rol que entre al admin puede ejecutarlas llamando a la URL. La única compuerta que se agregó
no mira permisos sino el perfil: el grupo de `routes/admin.php` lleva el middleware `moved.to.backoffice`
(`MovedToBackoffice`, en `RouteServiceProvider`), que **sólo para el perfil Administrador**
(`user_profile_id = 2`) cierra las rutas cuyo nombre está en `MovedScreen::MOVED`: un GET muestra la
pantalla que dice a dónde se mudó en el backoffice y cualquier otro verbo contesta 403 sin ejecutar. De
esta lista quedan cerradas así, sólo para Administrador, la baja de usuarios comerciales
(`allieds.users.disable`), desactivar una entidad (`lenders.destroy`), borrar credenciales
(`credentials.destroy`), las reglas de Datacrédito (`allied-datacredito-rules.update`), el disparador
(`allied-branch.trigger`) y los tokens de ecommerce (`allieds.ecommerce.token.issue`/`.revoke`). La baja
de Usuarios (`users.disable`), la frecuencia de Datacrédito, gestionar una solicitud, la validación
manual, desactivar un link de pago y los mensajes de marketing no están en el mapa y siguen abiertas
también para Administrador; para los demás perfiles toda la lista sigue abierta. Antes de automatizar
una acción del admin, comprobá en el controlador qué chequea y si su ruta está en `MovedScreen`, en vez
de suponer que el menú la protege.

## Lecturas por id sin alcance de comercio

Varias pantallas de detalle cargan el registro por el id de la URL y no comprueban permiso ni que
pertenezca al comercio, la entidad o las sucursales del usuario que mira:

- `usuarios/{user}/documentos` (`getUserDocument`): el resultado de AML con sus datos y, si hubo
  validación ADO, las imágenes del documento (dos caras) y la foto del cliente.
- `usuarios/{user}/formulario` (`getUserForm`): los últimos valores del formulario del cliente.
- `usuarios/{user}/solicitudes` (`getUserRequests`): todas sus solicitudes, de cualquier comercio.
- `solicitudes-originadas/{userRequest}` (`CreditopXRequestHistoryController::show`): el detalle de un
  crédito CreditopX con su amortización, pagos, pagaré y garantía.

El recorte por rol de los listados no protege estas URLs: quien tenga el id llega al detalle.

## Listados que no se recortan por rol

- **Usuarios**: sólo se recorta para Entidad Comercio; cualquier otro rol con `view users` ve a todos.
- **Links de pago**: sólo se recorta para Superadmin comercio (`user_profile_id == 6`, a sus
  `multiple_allieds`); cualquier otro rol con `view list payment links` ve los de todos los comercios.
- **Revisión de perfilamiento** (`revision-de-perfilamiento`): no pide permiso en el backend (el menú la
  muestra con `view risk centrals module`). Los datos se filtran sólo por el `allied_id` que trae la
  consulta, o ninguno; el rol sólo recorta las opciones del selector de comercio.

## Rutas de desarrollo en la versión publicada

`routes/admin.php` registra rutas de prueba del perfilamiento sin ninguna guarda de ambiente, así que
existen en todos los despliegues:

- `/test-perfilamiento` (`ProfilingController::calculateApprovalPercentage`) y `/pruebas-modelo`
  (`ProfilingModelTestController::index`) sólo exigen sesión. `/pruebas-modelo` muestra, por cédula, los
  datos de buró y de perfilamiento del cliente en todos los comercios y llama a un endpoint externo de un
  modelo alojado en replit, con la URL fija en `ProfilingModel`.
- `/create-profiling` (`ProfilingController::createProfiling`) exige `view dashboard module` (por su
  `DashboardRequest`): quita el límite de memoria y de tiempo, escribe con `Profiling::create` y termina
  en `dd()`.
