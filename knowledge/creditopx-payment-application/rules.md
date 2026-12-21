# Cómo entra y se aplica un pago CreditopX

Qué hace el código cuando entra dinero a un crédito CreditopX: cómo se reparte, qué registros escribe y
por qué canal llega (pasarela Wompi, el registro en la caja del comercio, caja de Pullman). Describe `legacy-backend` y `legacy-application` en las
refs de `sources.json`. No describe la causación nocturna (está en `creditopx-portfolio-servicing`) ni
los recordatorios (están en `weekly-collection-reminders`), ni certifica qué canal, credencial o
interruptor está activo en un ambiente.

## Dos motores con la misma cascada

El pago lo aplican dos implementaciones sobre la misma base: `CreditopXPaymentController::processPayment`
en legacy-application y `CreditopXPaymentService::processPayment` en legacy-backend. Las dos crean un registro en
`creditop_x_payment_register` (el dinero recibido) y uno o varios `creditop_x_payments` (las
imputaciones), y por cada movimiento una fila nueva de `creditop_x_requests_history` que deja la anterior
en `status = 0`. Diferencias: legacy-backend rechaza los pagos de ciclo de vida de una entidad
`externally_serviced` y lanza si no hay cartera activa (`status` 1 u 8); legacy-application lee sólo `status = 1`
y es el único que aplica el descuento por pronto pago (registro tipo 9). legacy-backend calcula ese
descuento para mostrarlo, pero su `processPayment` no lo aplica.

Los dos bloquean la fila vigente antes de aplicar (`CreditopXRequestHistoryRepository::lockActiveForPayment` en
legacy-backend, `lockLiveRegister` en el controlador de legacy-application): primero, por llave primaria, la fila
que acaban de leer y, si mientras esperaban dejó de ser la vigente, la que lo sea ahora. Las lecturas siguientes
del mismo pago (la fila sobre la que sigue después del mínimo y la de los retenidos) también van con
`lockForUpdate`. La causación nocturna (`UpdateCreditopXRequestsCommand`) relee su fila bloqueada, así que un pago
y la causación sobre el mismo crédito pasan uno detrás del otro.

Un crédito en estado especial no tiene fila vigente. legacy-application lo detecta con
`SpecialStateGate::paymentRejection` (Fallecido, Fraude, Incapacidad, sus recuperaciones por reclamación, Cancelado
y Producto recuperado; Insolvencia sí recibe pagos): el registro de pago del admin (`store`) y el pendiente de caja
(`storePending`) lo rechazan con un mensaje, y `processPayment`, con la plata ya cobrada y sin `revolving_credit_id`,
no sigue el camino normal. Si el crédito está suspendido con saldo, `ApplyPaymentToSuspendedCredit` descuenta el
monto de los saldos en el orden de la cascada, en una fila nueva que sigue suspendida (`movement_type`
`PAGO EN ESTADO ESPECIAL`); lo que no se puede aplicar (el sobrante, o todo si no hay saldo o no es un suspendido)
queda como aviso en `creditop_x_log` con tipo `UNAPPLIED PAYMENT SPECIAL STATE`, uno por transacción o recaudo. El
mismo chequeo se repite, con lectura bloqueada, si la fila vigente desaparece mientras el pago esperaba el
bloqueo. legacy-backend no aplica nada a un crédito así: su `processPayment` lanza por falta de cartera activa, y
el webhook de Wompi deja el mismo aviso (`SpecialStateUnappliedPayment`).

En los dos modelos `CreditopXRequestHistory`, una fila nueva que llega con estado Al día (1) o En mora (2) sobre un
crédito cuya fila anterior está en Insolvencia (13) conserva Insolvencia, salvo que la marque `leavesInsolvency`.

## El pago mínimo va en cascada

Si la fila vigente tiene `next_payment_amount > 0`, el dinero se imputa en este orden, cada componente
hasta lo que se debe: gasto de cobranza, interés de mora, interés corriente, seguro de vida (sólo si
queda saldo de seguro), seguro de garantía y capital. Se crea un pago tipo 3 (PAGO A CUOTA); su
`paid_amount` no suma el seguro de garantía. Lo que sobra sigue al paso siguiente.

La garantía FGA no es un paso ni toma dinero propio: vive dentro del capital. De cada peso de capital
que se mueve, es garantía la proporción que tienen los saldos, `guarantee_amount_balance /
principal_amount_balance`, topada por el propio capital y por el saldo de garantía y redondeada a dos
decimales (`GuaranteeAttribution::forPrincipal`, una copia idéntica en cada monolito). Es la misma regla
para la cuota, el abono a capital, el pago total, la liberación de retenidos y el pronto pago de
legacy-application, y el pago a cuota guarda la suya en `paid_guarantee`. `next_payment_guarantee` ya no topa
nada: es informativo, la garantía que lleva el capital del mínimo con esa misma proporción.

Cada fila nueva recalcula `total_payment_amount` como capital + interés + seguro de vida + seguro de
garantía + mora + gasto de cobranza; si la suma no supera el umbral residual queda en cero. Es la misma
composición que usa la causación nocturna.

Cuando el pago deja el mínimo en cero, los dos motores mueven la fecha igual, cada uno con su
`CutoffCalendar::paymentDateAfterSettling`: salta hasta la primera cuota sin facturar. Si el mínimo traía
más de una cuota (mora con un corte de por medio), `next_payment_date` queda en la primera fecha de pago
que no cae antes del próximo corte agendado (`next_billing_date`) y `last_payment_date` en la última cuota
saldada; sin corte agendado avanza un ciclo, como antes.

## Qué pasa con el sobrante

Si sobrante + umbral residual ≥ total con promociones, es pago total: se condonan los intereses cuando
la cuota está dentro de `installments_waived_interest` (tipo 5), se aplican los retenidos y el resto va a
capital (tipo 4 si salda el capital, tipo 2 si no). Al liberar un retenido, la cuota y el abono salen
del mismo movimiento: el abono mide su garantía sobre lo que dejó la cuota y el saldo de garantía baja
por la suma de las dos. Cuando la fila nueva queda en `status` 3 o sin capital, el saldo de garantía se
escribe en cero sin sumar ese resto a lo pagado. El umbral sale de `creditop_x_lender_residual_balances`
con 5000 por defecto, en los dos monolitos; legacy-backend usa 1 en una utilización de cupo rotativo,
legacy-application sigue usando el de la entidad.

Si no alcanza, decide el tipo de abono (`principal_payment_type`). Con 3 el sobrante queda RETENIDO
(tipo 1, con `request_history_id = 0`), esté o no en mora. Con 1 o 2 y el crédito al día, se abona a
capital: 1 reduce plazo y 2 reduce cuota. Con mora y tipo 1 o 2, el sobrante no se imputa: queda sólo en
el registro del cobro y legacy-backend lo traza como `payment.unapplied`. Un pago de pasarela cuya
transacción tiene el tipo en 0 llega sin tipo y se trata como 1. Cuando el total queda en cero la fila
nueva lleva `status` 3 y estado de crédito 3 (paz y salvo).

## Un cobro de pasarela se acredita una sola vez

Si ya existe un registro en `creditop_x_payment_register` con ese `payment_gateway_transaction_id`,
`processPayment` sale sin efectos en los dos monolitos. Ese chequeo sólo corre en el camino directo
(consumo, sin `revolving_credit_id`); en legacy-backend va antes del rechazo de `externally_serviced`,
para que reintentar una transacción ya acreditada no lance.

En un cupo rotativo el chequeo lo hace el reparto (`CreditopXRevolvingCreditPaymentController`, en
cada monolito) antes de llamar por cada utilización, porque todas comparten la transacción y el
reparto las llama pasando el id del pago del cupo, con lo que `processPayment` no vuelve a chequear.
El reparto lo hace dentro de su transacción, después de bloquear la cabecera del cupo
(`lockForUpdate`): dos entregas del mismo pago se serializan en ese bloqueo y la segunda ve el
registro que dejó la primera. legacy-application además hace el mismo chequeo antes de abrir la
transacción, como atajo.

## Wompi: intención y webhook

La API nueva vive en legacy-backend (`/api/loans/payments`), sin login. La intención acepta
`down_payment`, `installment` y `revolving_installment`; el monto en centavos debe ser múltiplo de 100 y,
en cuota o cupo, al menos 100.100 centavos. La cuota exige cartera activa y rechaza una compra de cupo;
el cupo exige utilizaciones vigentes y un monto que no pase su saldo. Una cuota reutiliza un PENDING del
TTL sólo con igual monto y tipo de abono; la cuota inicial reutiliza cualquier PENDING suyo. El pago de
cupo bloquea la fila del cupo, revalida el tope contra su saldo y recién ahí busca el PENDING más
reciente con concepto `revolving_installment`, igual monto y tipo de abono, para que dos intenciones
simultáneas no creen dos. La firma usa la credencial activa (`status = 1`, alcance global
`credencialVigente` de `LenderAlliedCredential`) de la sucursal y, si no tiene, la del comercio (en un
cupo, la sucursal de su utilización más reciente); una credencial apagada (`status` distinto de 1) se
ignora, y sin llaves pública, privada y de integridad no se cobra.

El crédito se identifica con `credit_token` o con el id crudo (`loan_request_id` o
`revolving_credit_id`, cada uno prohibido en el concepto del otro); con
`services.wompi.payments.require_credit_token` encendido el token es obligatorio. El mismo interruptor
gobierna la vista previa (sección siguiente).

El webhook valida el checksum con `wompi_events` de esa credencial activa, bloquea la transacción y no
repite un estado terminal: un replay o una transacción sin `concept` (creada por legacy-application) no
hace nada. Una misma referencia puede tener varios intentos en Wompi (el cliente reintenta con otro medio):
una vez APPROVED, sólo el evento del intento que aprobó puede moverla; los de otro intento, o todos si
no se conoce el id aprobado, se ignoran y se registran como `wompi.webhook.foreign_transaction_ignored`.
En APPROVED rutea dentro de la misma transacción de base (si el post-proceso lanza, todo vuelve atrás):
por la columna del cupo si la tiene y, si no, por concepto. Una cuota sin cartera activa, un cupo sin
utilizaciones vigentes o un concepto desconocido se registra en el log y se corta, para reconciliar a
mano. Si la cuota no tiene cartera porque el crédito está en un estado especial (Fallecido, Fraude,
Incapacidad o una recuperación por reclamación), `SpecialStateUnappliedPayment::flag` deja además, una vez
por transacción, el aviso `UNAPPLIED PAYMENT SPECIAL STATE` en `creditop_x_log` (el mismo que escribe y lee
legacy-application en la tarjeta de estados del crédito) y lo traza como
`wompi.webhook.special_state_unapplied_payment`; el pago no se aplica.

## Wompi: vista previa pública

`GET /api/loans/payments/{credit}/preview` (legacy-backend; responde igual bajo `/api/loans/customer`)
no pide login, no tiene límite de frecuencia y no crea transacción. `{credit}` se interpreta así:

- Un token firmado `{tipo}_{id}_{vencimiento}_{firma}` (HMAC con la clave de la app, tipo `con` o `rev`,
  vence a los `credit_token_ttl_minutes`, 60 por defecto) se acepta siempre. El tipo elige la tabla y el
  `concept` sólo puede confirmarlo. Lo emiten, entre otros, la consulta pública por documento
  (`credits/{document_number}`) y el resumen de deuda.
- Un id numérico crudo se acepta sólo con `require_credit_token` apagado, que es el valor por defecto
  (`WOMPI_PAYMENTS_REQUIRE_CREDIT_TOKEN`, `false`). Ahí el `concept` decide la tabla: `user_requests` por
  defecto, el cupo con `revolving_installment`. Con el interruptor encendido, o con un valor que no es
  token ni número, responde `InvalidCreditTokenException`.

Las dos formas devuelven lo mismo: entidad, comercio, `user_full_name` (el nombre completo del titular),
documento enmascarado salvo los últimos 4 dígitos, fecha y estado del crédito, si el comercio puede
cobrar y los montos del concepto (próxima cuota y total, o mínimo y base de la cuota inicial). Con ids
crudos cualquier entero secuencial devuelve esos datos de la solicitud o cupo que le corresponda; con el
interruptor encendido sólo se llega a un crédito cuyo token ya entregó otro endpoint, y mientras no venza.

En una solicitud (`PaymentIntentService::preview`), si el estado actual del crédito (el de su última fila sin
contar las de `status` 0 ni 5, `CreditopXRequestHistory::currentCreditStatusId`) está en
`CreditopXUserRequestStatus::HIDDEN_FROM_CLIENT` (Fallecido y su recuperación), responde
`LoanRequestNotFoundException`, como si no existiera. En Fraude o Incapacidad no hay fila vigente: el estado
sale de la última fila suspendida (`clientVisibleSuspendedRow`) y los montos quedan vacíos. Para los
suspendidos y sus recuperaciones `credit_status_id` sale en null (`clientStatusId`) y `credit_status` con la
etiqueta neutra de `clientLabel` (`config('creditop_x_states.client_label')`, «En revisión» por defecto).

## Wompi: consulta de estado y reconciliación

`Wompi::updateStatus` consulta a Wompi por la referencia y, en legacy-backend, delega lo que guarda y aplica en
`recordQueriedStatus`: el pago se aplica sólo al pasar a APPROVED, y sale si el estado ya era APPROVED o si ya hay
registro con esa transacción. No mira `concept` para aplicar. Tipo 1 de `creditop_x_payment_type_id` es cuota inicial;
si no, cuota de consumo o pago de cupo. Es el camino de las transacciones de legacy-application (sin `concept`), por su
poller.

En legacy-backend, `recordQueriedStatus` corre bajo `lockForUpdate` de la fila de `payment_gateway_transactions` (y del
cupo, si es rotativo), como el webhook; la consulta a Wompi queda fuera del lock. El estado previo se lee después del
lock, así que dos actores concurrentes no aplican el mismo pago, y una consulta por referencia no saca una transacción
de APPROVED (`PaymentStatusTransition::leavesApproval`). La cuota inicial se asienta en ese mismo nivel y la aplicación
del pago va en una transacción anidada: si ésta falla, el APPROVED queda guardado y el error se relanza afuera. Los
DECLINED, VOIDED y ERROR disparan `BackgroundJobResolved` sólo al cambiar de estado.

La `Wompi::updateStatus` de legacy-application no delega en `recordQueriedStatus`: hace lo mismo en línea. Tras consultar
a Wompi (fuera del lock) abre `DB::transaction`, bloquea con `lockForUpdate` la fila de `payment_gateway_transactions` y
después la del `RevolvingCredit` si la transacción es de cupo (el mismo orden que legacy-backend), y lee el estado previo
de la fila bloqueada. Una consulta no saca una transacción de APPROVED (compara contra el id del estado APPROVED de
`lender_id` 52). Al pasar a APPROVED, si no hay `CreditopXPaymentRegister` para esa transacción, `applyApprovedPayment`
(cuota inicial, pago de consumo o pago de cupo) corre en una transacción anidada: si falla, el APPROVED queda guardado y
el error se relanza afuera, al catch que avisa por correo y devuelve PENDING. Los avisos (`BackgroundJobResolved` y
`SendReturnInitialFeeMessage` de la cuota inicial) salen con `DB::afterCommit`; los DECLINED, VOIDED y ERROR disparan
`BackgroundJobResolved` sólo al cambiar de estado.

Para consultar Wompi necesita la credencial de la sucursal que firmó el cobro (`credentialFor`), porque Wompi sólo
devuelve la transacción con esa llave: en una solicitud, su sucursal; en un cupo rotativo, legacy-application sí mira
`concept`. Con `concept` (la creó legacy-backend) toma la sucursal de la utilización más reciente del cupo; sin él, la
primera sucursal del aliado, y ninguna si el cupo no tiene aliado. Sin sucursal lanza `ModelNotFoundException`, como un
aliado sin pasarela.

En legacy-backend también lo llaman el `GET {reference}/status` del flujo nuevo (con la transacción en PENDING desde hace
más de 20 s, como mucho una consulta cada 15 s por transacción; ese cooldown sólo espacia las consultas, el lock de fila
es el que protege el doble cobro) y la cuota inicial. Además, `queryForWatch` lo usa el vigilante de pagos de
loan-servicing (rutas `api/internal/wompi-watch`): consulta con timeout, distingue `found`, `not_found` y `failed`, y
reporta si queda algún intento PENDING sin aprobado, pero guarda y aplica por `recordQueriedStatus`.

Entre los intentos que Wompi devuelve para la referencia, legacy-backend decide por el aprobado si hay alguno (si no, el
primero de la lista) y toma de él estado y monto; legacy-application lee siempre el primero.
`app:reconcile-wompi-transactions` de legacy-backend reconsulta los PENDING de las últimas horas, pero no está agendado.

## Cuota inicial

En la intención de legacy-backend el mínimo lo fija `InitialFeePolicyResolver` en las entidades de
categoría (respuesta 2) o de cupo (3): el mayor entre el porcentaje de la categoría o del cupo y el
exceso sobre el cupo disponible, ambos sobre `original_amount` más costos administrativos. Una entidad
sin categorías no exige mínimo; en los demás casos vuelve a `ceil(min_initial_fee% × amount) × 100`
centavos. Debe quedar algo por financiar. No se cobra con la solicitud en 6, 8, 12 o 24 ni con otra
aprobada.

El cupo disponible de una entidad de cupo es `approved_limit − used_limit`, el mismo que el listado
publica como `max_amount`. Al autorizar, el `final_amount` de la solicitud entra en `used_limit` y se
abre su cadena en el histórico; mientras esa cadena esté viva, `availableRevolvingQuota` le devuelve
su propio monto, así que volver a medir la solicitud autorizada no la cuenta como ya usada. En las de
categoría, la evaluación se hace con la solicitud (`userRequestId`), para que su propia cuota en el
histórico CreditopX no entre como deuda al reevaluar al cliente.

Al aprobarse, los dos monolitos recalculan sobre `original_amount`: costos administrativos =
(original − pagado) × porcentaje de la entidad en ese comercio, y `amount` = (original − pagado) +
costos. legacy-backend, además, omite el recálculo si falta `original_amount` y registra el pago como
tipo 7.

## El comercio registra el pago en su caja

Además de pagar solo en línea (Wompi, abajo), el cliente puede pagar una cuota en la **caja del comercio**: en
CreditopX el comercio es el dueño del crédito y puede recibir la plata en el punto de venta. Un usuario del comercio la
registra en el portal de comercio de legacy-application, con el botón «Registrar pago» del detalle del crédito (ya
otorgado: no es parte del wizard ni de la cuota inicial). El mismo botón está en la vista del admin de Creditop.
Sólo existe en application: legacy-backend no tiene ese registro ni el permiso que lo abre.

Qué tiene que pasar para que el botón aparezca (`canRegisterPayment` en la vista admin; la misma condición en línea en
la del comercio):

- el saldo del crédito supera el residual de la entidad (5.000 si no tiene), `register_status = 1` y, en la vista
  admin, que no sea una utilización de cupo rotativo;
- **`enableCollection`**: el controlador lo lee de `lenders_by_allieds.enable_collection` del par comercio × entidad del
  crédito (si no hay fila, `true`) y, además, exige que el punto de venta propio de quien cobra
  (`User::ownAlliedBranchId`) reciba pagos en caja (`BranchPaymentRegistration::enabledAt`, que lee
  `allied_branches.enable_payment_registration`). Apagado cualquiera de los dos, nadie del comercio ve el botón.
  `enable_collection` se edita en el admin viejo (switch «Habilitar recaudo» de la entidad del comercio) y en el
  backoffice nuevo (la entidad del comercio, grupo «Comportamiento», en `MerchantSectionsService`); el del punto de
  venta, en la sección de puntos de venta del backoffice (`enablePaymentRegistration`; si la columna no existe se lee
  como prendido);
- el permiso Spatie **`register creditop x payments`**: sin él no se pinta el botón del diálogo y las rutas de registro
  y de OTP lo exigen (`can:` en `routes/customer.php` y `routes/admin.php`).

El interruptor del punto de venta también se revisa al registrar, por si alguien manda la petición sin el botón:
`registerPayment` y `storePending` del portal y `store` y `storePending` del admin lo rechazan con
`BranchPaymentRegistration::REJECTION`, también en un cupo rotativo.

Quién tiene el permiso lo decide `CreditopXMerchantAccess`: lo da a Comercial (perfil 4), Superadmin de comercio (6) y
Admin de comercio (7) de todo comercio con una entidad CreditopX o de cupo rotativo (`response_type` 2 o 3), y los
observers lo recalculan. La única excepción es el setting `creditop_x_allieds_without_comercial_payments`, una lista de
`allied_id` a cuyos **Comerciales** se les quita (con él, «bajar el valor de las próximas cuotas»). Esa lista sólo la
cambia el comando `creditopx:register-payment-permission --allied= --revoke|--grant`: no hay pantalla. Para los
perfiles 6 y 7 un retiro no dura, porque la regla se lo devuelve.

El diálogo pide el monto y cómo aplicarlo. Sólo para la entidad 77 con un crédito de consumo (no un cupo) pide además,
antes de confirmar, el medio de pago (los medios salen de `CreditopXLenderPaymentMethod` de la entidad) y la tienda de
Pullman. Antes de registrar le manda un código al cliente para que lo confirme; se lo saltan quien tenga
`register payments without otp` y la entidad 160 (fijo en el código). El registro aplica el pago con `processPayment`
(la misma cascada de arriba); para la entidad 77 va por el camino pendiente de la caja de Pullman (abajo).

### Qué queda registrado y qué no hace el sistema con eso

El registro directo desde el portal no le pasa medio de pago a `processPayment`: el pago queda en
`creditop_x_payment_register` con `payment_method = 'Cajas'` (lo que toma cualquier pago con usuario que registra;
sin él, `'PSE'`). Con él quedan tres datos de sucursal y de persona:

- `allied_branch_id`: la sucursal **del crédito** (si el crédito no tiene, 17);
- `received_by_user_id`: el usuario que lo registró;
- `received_allied_branch_id`: la sucursal **propia de ese usuario** (`User::ownAlliedBranchId`), que puede no ser la del crédito.

`'Caja comercio'` es otra cosa: la cuota inicial pagada en la tienda (`STORE_INITIAL_FEE_METHOD`, `payment_type_id = 7`).

**Ningún código de los dos monolitos liquida esos pagos con el comercio.** Nadie calcula una comisión sobre lo
recaudado ni un giro o un cobro al comercio a partir de `'Cajas'`: fuera de aplicar el pago y emitir el comprobante,
ese valor sólo lo leen las vistas del detalle y el comando de pendientes de Pullman. La única comisión guardada es
`lenders_by_allieds.comission_percentage` (comercio × entidad), y `UserRequest::getCommissionValueAttribute` la aplica
sobre el **monto del crédito** (`final_amount`), no sobre lo recaudado. Lo que sí hay son los reportes de recaudo del
admin: `PaymentCollectReportExport` (medio de pago y referencia por pago; su «Monto retenido» es lo pagado que no se
aplicó a nada) y `CollectionReportExport` («Punto de venta donde se recibió» y el asesor que lo recibió). Si la plata
recibida en caja se concilia con el comercio, se hace fuera del sistema con esos reportes.

## Pago en caja de Pullman

Sólo existe en application. El diálogo pide primero el método de pago y la tienda de Pullman y, después de confirmar el
monto y el código, el asesor registra el pago: `storePending` rechaza antes de consultar Pullman si no llega método de
pago (`MISSING_PULLMAN_PAYMENT_METHOD`) y si el punto de venta propio de quien registra no recibe pagos en caja
(`BranchPaymentRegistration::enabledAt`; el portal lo revisa en `Customer\CreditopXRequestHistoryController::storePending`
antes de delegar y el admin lo revisa en el propio `storePending`). Si el crédito está en un estado especial
(`SpecialStateGate::paymentRejection`), también lo rechaza con un mensaje antes de tocar Pullman.

Pasadas esas puertas, se busca el pedido «credipullman» del cliente en la base de Pullman, se inserta un recaudo allí y
se crea un registro pendiente (`status_id = 3`) con el id de ese recaudo como referencia.
`ValidatePullmanPayment` consulta cada 15 s, hasta 30 minutos, los recaudos que Pullman confirmó; el que cruza el monto
con un centavo de tolerancia se aplica con `processPayment` (con la referencia del recaudo y del pendiente como
`cashReference`) y el pendiente se borra. Si el crédito pasó a un estado especial después de generado el código y
`processPayment` no aplicó nada (`leftUnappliedBySpecialState`), el pendiente no se borra: queda con `status_id = 2`
(reversado), para conservar la referencia de Pullman y que no se vuelva a intentar, y el aviso de plata sin aplicar lleva
esa referencia.

Reabrir el sondeo (`retryPendingPayment`, ruta `creditopx.payment.retry-pending`) exige el permiso
`retry pullman payments` (`PullmanService::RETRY_PERMISSION`), no el de registrar pagos. Además `reachesRegister`
limita el alcance: el Administrador llega a cualquier registro; el resto, sólo a los de créditos de los comercios que
`CreditopXMerchantAccess::alliedIdsFor` le asigna. El mismo permiso gobierna lo que muestra el detalle del crédito:
la cuenta regresiva del sondeo, el botón de reintento y el diagnóstico `pending_reason`.

## Límites

En main de los dos monolitos no hay recaudo BHD. Las páginas de Confluence de Hans del 2026-08-03 («Documentación
Técnica: Recaudo Referenciado y Arquitectura de Pagos en Tiempo Real», «Recaudo BHD · Contratos de API» y sus hermanas,
ids 630128641, 638287881, 638287873, 637992962 y 638812162) describen una API para que el banco BHD consulte deuda,
notifique pagos y los reverse (`/api/v1/recaudo`, códigos `MTD…`): es una propuesta que vive en la rama sin mergear
`feature/CRED-101-recaudo-bhd-inbound-api` de legacy-backend (último commit del 2026-10-21), y las páginas se
contradicen entre sí en el código que devuelve un convenio que no coincide. El reverso administrativo (legacy-application) marca el
registro con `status_id = 2` y los retenidos como PAGO REVERSADO. Antes de tocar nada revisa cada pago que no
es retenido con `SpecialStateGate::reversalRejection` y se niega si alguno se aplicó sobre un crédito
suspendido (`movement_type` `PAGO EN ESTADO ESPECIAL`) o es anterior a un cambio de estado del crédito
(`creditop_x_credit_state_changes` con `to_history_id` igual o posterior a su fila), porque reactivar la fila
anterior desharía ese cambio. Ninguno de los dos agenda la cadena nocturna de cartera; legacy-application la
dejó comentada atribuyéndola a otro servicio.
