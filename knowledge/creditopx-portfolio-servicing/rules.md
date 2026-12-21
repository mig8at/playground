# Cartera CreditopX: noche, cobranza, colilla y beneficios

Después de originar, un crédito CreditopX vive en `creditop_x_requests_history`: una cadena de filas
por crédito donde la vigente tiene `status = 1` y cada movimiento (corte, pago, condonación) apaga la
anterior y deja la nueva. El estado del crédito es `creditop_x_requests_status_id` (1 al día, 2 en
mora, 3 paz y salvo, 6 producto recuperado, 7 recuperado por fondo de garantías). Este tema cubre lo
que le pasa a esa cartera **sin que el cliente pague**: la cadena nocturna, el gasto de cobranza y su
lugar en el saldo total, la condonación de colillas, las acciones del admin y el subsidio de
intereses. Cómo se aplica un pago está en `creditopx-payment-application`; los cortes semanales y
recordatorios, en `weekly-collection-reminders`.

## La noche de cartera la corre loan-servicing

La cartera se mueve con comandos artisan de **legacy-application**. Su `Kernel` tiene comentados seis
de ellos con la nota «la corre el worker de loan-servicing (CRED-497)»; los beneficios
(`app:apply-credit-benefits`) nunca estuvieron en el `Kernel`. loan-servicing es un worker de
Temporal en Go que no reimplementa nada: lanza cada comando como una tarea de ECS de una sola
corrida, en orden y a hora fija de Bogotá:

| paso | comando | no antes de | se puede repetir |
|---|---|---|---|
| pagos de Wompi no aplicados | `app:update-creditop-x-not-applied-wompi-payment-command` | 00:02 | sí |
| colillas y regularización | `app:update-creditop-x-remove-outstanding-balances` | 00:10 | sí |
| **causación diaria** | `app:update-creditop-x-requests-command` | 00:30 | **no** |
| pagos retenidos | `app:update-creditop-x-apply-payment-command` | 03:30 | sí |
| cupos rotativos | `app:update-creditop-x-revolving-credits-command` | 04:00 | sí |
| beneficios del crédito | `app:apply-credit-benefits` | 04:15 | sí |
| recordatorios | `app:reminder-creditop-x-requests-command` | 10:15 | sí |

Un paso espera a su hora y no se lanza mientras haya otra tarea nocturna viva (espera y reintenta);
si ya no es la fecha de negocio en la zona horaria de la aplicación, se salta. Además, algunos pasos
**dependen** de otros y sólo se lanzan si el paso del que dependen terminó completo (código de
salida 0); si falló, se saltó o terminó con errores parciales (código de salida 1), el dependiente
no corre y queda una alerta:

- la causación depende de las colillas;
- los cupos rotativos y los beneficios dependen de la causación;
- los recordatorios dependen de la causación, los pagos retenidos, los rotativos y los beneficios.

Los pagos de Wompi no aplicados y los pagos retenidos no dependen de nadie. Se relanzan una vez si el
contenedor muere (137/143) los pasos con `RelaunchOnCrash`: todos los repetibles salvo los
recordatorios. La causación no, porque causar dos veces el mismo
día duplica intereses. La excepción es una tarea que nunca arrancó (`TaskFailedToStart`): no corrió
nada y se puede relanzar aunque el paso no sea repetible. Si los beneficios no terminaron a las
06:00 hay una alerta crítica aparte.

Qué código devuelve cada comando lo decide el comando, no el worker. Las colillas salen siempre con
0, aunque fallen créditos (quedan en `creditop_x_log` y en el correo), para no frenar la causación.
La causación sale con 0 si los créditos fallidos no superan `MAX_FAILED_RATIO` (1 %) de la corrida,
y con 2 (`INVALID`, fallo: alerta crítica y no corren sus dependientes) si lo superan o si la
corrida se corta fuera del bucle por crédito; una corrida manual con `--user-request` sale con
error si falla alguno. Los pagos retenidos salen con 0; los de Wompi, con 1 si falla alguno.

El worker arranca en modo sombra por defecto (cada tarea corre `php artisan --version`); el valor de
producción vive en su secreto (`prod/loan-servicing`), no en el código, así que salir de sombra es
configuración y se comprueba en los logs del worker (cada lanzamiento registra `shadow`).

legacy-backend tiene copias viejas de la causación, los pagos retenidos y los cupos rotativos. Su
`Kernel` no las programa y además se niegan a correr: `handle()` pasa por
`RefusesOutdatedNightlyCopy`, avisa y sale con error, y la lógica vieja queda en un método que nada
llama. El worker invoca los de legacy-application: su familia de tarea por defecto es la del
scheduler de ese monolito, y en producción su rol de IAM sólo puede lanzar
`legacy-application-worker-production`.

## La causación por dentro: corte, interés del día y mora

`UpdateCreditopXRequestsCommand` recorre toda fila vigente (`status = 1`), compras de cupos rotativos incluidas. Cada
crédito va en su propia transacción: si falla, se deshace sólo ese, queda en `creditop_x_log` y la corrida sigue. Las
filas se cargan al empezar la corrida, sin bloqueo, así que antes de causar cada una se relee bloqueada
(`liveRowFor`): si sigue vigente, se causa sobre ella; si dejó de serlo y el crédito no tiene otra fila vigente
(suspendido, cancelado, en paz y salvo), esa noche no se causa y queda «Causación omitida» en `creditop_x_log`; si
hay otra vigente (entró un pago mientras corría), se causa sobre esa, salvo que el crédito ya tenga una causación de
hoy posterior a la fila cargada. Por cada crédito escribe una fila nueva con todos los saldos y apaga la anterior, en
este orden:

1. **El corte**, si `next_billing_date` ya llegó (movimiento `FECHA DE CORTE`). La próxima fecha de corte la da
   `CutoffCalendar::nextBillingDate` según el tipo de corte de la entidad: en mensual, el mismo día del mes siguiente;
   en quincenal, se alterna entre el 11 y el fin de mes; en semanal, 7 días después. Suma una cuota y arma el pago
   mínimo **acumulando** sobre lo que quedó sin pagar: interés y capital de la cuota (el capital, topado al saldo),
   seguro de vida, fianza, gasto de cobranza y mora. En la última cuota el mínimo es todo el saldo. Baja el capital por
   facturar en el capital de la cuota, recalcula el seguro por millón sobre lo que queda y declara el FGA del mínimo en
   la proporción del saldo (`GuaranteeAttribution`; informativo, no suma al mínimo).
2. **El interés del día**, siempre: capital por facturar × tasa diaria (`CutoffCalendar::dailyRate`: la mensual / 30;
   en semanal, `((1 + mensual)^(7/30) − 1) / 7`). La tasa es la menor entre la de la línea y la de la solicitud, salvo
   en las entidades con `country_id = 60`, que usan la de la solicitud. Con cuotas congeladas, mientras no empieza a
   amortizar, el interés es 0 (`InstallmentFreeze`). Se suma al interés de la cuota y al saldo de intereses.
3. **La mora**, si `next_payment_date` ya pasó: un día más de mora, estado 2, y la mora del día = (capital del mínimo −
   capital recién facturado) × tasa de mora de la entidad / 30, que se suma al mínimo. El capital recién facturado no
   causa mora los primeros días del ciclo (`latePrincipalExcludeDays`: 7 en mensual y quincenal, 2 en semanal). Un
   crédito en Insolvencia (13) causa intereses y mora igual, pero conserva el 13: la guardia de
   `CreditopXRequestHistory` no deja que una fila nueva con 1 o 2 lo saque de ahí. Después la colilla y el gasto de
   cobranza de las secciones siguientes (en Insolvencia no se carga gasto de cobranza).
4. **El cierre:** rearma el saldo total desde los componentes, la fianza crece sólo en el corte
   (`GuaranteeInsuranceBalance`), condona intereses si la cuota está dentro de `installments_waived_interest` y deja el
   rastro en `creditop_x_log` (si condonó, si entró en mora, si fue corte). El subsidio de Creditop no se aplica acá.

## Las columnas de la fianza y el desborde que cortaba la noche

`next_payment_guarantee` y las demás columnas de fianza del historial nacieron como `float()` de Laravel
(`2025_08_04_180510_add_fg_fixed_value_to_creditop_x_requests_history`), que es `double(8,2)`: no entra un valor de
$1.000.000 o más. El 30/10/2026 un crédito desbordó esa columna en su corte y, como entonces el error cortaba la corrida
entera, miles de créditos quedaron sin causar hasta que se reanudó a mano (el comentario del comando dice 5.714; el
commit, unos 5.400). Desde ese día cada crédito va en su propia transacción (la sección anterior), y la migración
`2026_10_30_120000_widen_guarantee_columns_to_double_15_4` de legacy-backend las amplía a `double(15,4)` donde siguen
angostas: en `creditop_x_requests_history`, `next_payment_guarantee`, `guarantee_amount_balance`,
`guarantee_fixed_value`, `paid_guarantee` y `late_payment_principal_exclude`; en `creditop_x_payments`, `paid_guarantee`.
Su comentario dice que en producción se amplió a mano ese día y que legacy-application lleva una migración espejo;
**esa migración no está en legacy-application**: una base armada sólo con sus migraciones deja las columnas angostas.

## Gasto de cobranza por días de mora

Cada entidad configura en `creditop_x_lender_collection_charges` tramos de días de mora con un monto
fijo; los tramos son inclusivos. Existe una regla de validación para que no se solapen
(`NonOverlappingCollectionChargeRange`), pero ningún formulario ni servicio la invoca, y ningún
código de los dos monolitos escribe esa tabla: el código asume que no se solapan y no lo garantiza.

En la causación, si el crédito está vencido y sus días de mora **coinciden exactamente** con el
inicio de un tramo (`min_due_days`), se aplica ese monto: se suma al pago mínimo exigible
(`next_payment_amount` y `next_payment_collection_charge`) y al saldo de cobranza
(`collection_charge_amount_balance`). No queda registro de qué tramo ya se cobró. Los días de mora
suben de a uno por causación, pero un pago parcial que baja capital o interés los reconstruye: si
con eso el crédito vuelve a pasar por el inicio de un tramo, el cargo se repite, y si lo saltea, ese
tramo no se cobra.

Un crédito en Insolvencia (`creditop_x_requests_status_id = 13`) sigue contando días de mora, pero la
causación no le carga gasto de cobranza: con ese estado ni siquiera busca el tramo.

En cada corte, el gasto de cobranza pendiente del mínimo se arrastra y vuelve a entrar al nuevo pago
mínimo, como cualquier otro componente.

El PRD de Confluence «Modelo de Cobro de Gastos en Cartera en Mora para Creditop X» (id 587268098, v1 del 2026-06-09)
propone otro modelo: días de gracia, tarifas por tramo (8.000, 20.000, 30.000 y 40.000 pesos), un solo cargo por
ciclo con llave (crédito, ciclo), exclusiones, un historial propio del gasto y condonación. **No es lo implementado**:
`main` cobra al pasar exactamente por el inicio del tramo, sin llave por ciclo, sin historial y con la Insolvencia
como única exclusión. Las tarifas son configuración de cada entidad y no se verificaron en ninguna base.

## Saldo total y gasto de cobranza

`total_payment_amount` incluye el gasto de cobranza. Quién lo escribe y cómo:

- **Causación** (legacy-application, `UpdateCreditopXRequestsCommand`, que programa el worker de
  loan-servicing en su paso `daily_causation`, no el `Kernel`): capital + interés + seguro de
  vida + fianza + mora + `collection_charge_amount_balance`, llevado a 0 si no supera el umbral de
  colilla. Recalcula el total desde los componentes cada noche, así que corrige lo que haya dejado
  cualquier otro camino.
- **Aplicación de pagos**, en los dos monolitos (`applyPayment` de legacy-application y
  `CreditopXPaymentService` de legacy-backend): misma suma, con el saldo de cobranza que queda tras
  el pago.
- **Condonación libre** (`CondoneCreditBalances`): suma los saldos remanentes, cobranza incluida.
- **Copian o restan sin recalcular**: colillas (copia el total), condonación de intereses
  (`waiveInterests`: total menos interés, que llaman la causación, la aplicación de pagos en los dos
  monolitos y la re-causación al reversar), recuperaciones (copia), paz y salvo (0) y
  refinanciación (el monto refinanciado).
- **Lo dejan afuera**: la re-causación de `amortization()` que corre al reversar un pago
  (`CreditopXRequestHistoryController`) y los comandos manuales `creditopx:correct-negative-*`. Ese
  total queda corto hasta la causación siguiente. La copia de la causación en legacy-backend también
  lo dejaba afuera, pero se niega a correr.

La **vista previa de la refinanciación** (`RefinanceCredit::preview`) cuenta con que el total
incluye la cobranza: calcula el «descuadre» como total − (capital + interés + mora + seguros +
cobranza), así que la cobranza se condona una sola vez y el descuadre sólo recoge la diferencia
real entre el total y sus componentes.

## Colilla: el residuo se condona en el corte

Una colilla es un exigible tan chico que no vale cobrarlo. El umbral es por entidad
(`creditop_x_lender_residual_balances`) y, sin fila, $5.000. A las 00:10, para los créditos de
consumo (no utilizaciones de rotativo) que cortan hoy o antes:

- si el exigible es mayor que 0 y no supera el umbral de su entidad, se limpian el pago mínimo y la
  mora del período, el capital exigido vuelve a quedar por facturar, la fecha de pago avanza un ciclo
  y el crédito queda al día y puede cortar;
- si el exigible ya es 0 pero el crédito sigue en mora con la fecha de pago vencida, se regulariza
  igual: vuelve a al día. Cuenta como «en mora» el estado 2 y también Insolvencia (13), que cuenta
  días de mora sin cambiar de estado (`PAST_DUE_CAPABLE_STATUSES`).

Un crédito en Insolvencia que pasa por cualquiera de las dos ramas queda con los días de mora en 0
pero conserva el 13: la fila nueva se escribe como al día y la guardia de `CreditopXRequestHistory`
le devuelve el estado de Insolvencia de la fila anterior.

El gasto de cobranza no se condona como colilla: su saldo y su componente del mínimo se arrastran.
El saldo total se copia sin recalcular; la causación de las 00:30 lo rearma desde los componentes.

La causación aplica el mismo umbral dos veces: a un exigible vencido (fuera de rotativos), que limpia
igual que la colilla, y al saldo total, que por debajo lleva a 0. Las entidades de corte semanal
suelen configurar un umbral menor, porque $5.000 sería una fracción grande de la cuota.

## Cambio de fecha de pago

El admin de legacy-application deja cambiar la fecha de pago de un crédito sólo si la fila es la
vigente (`status = 1`; se bloquea junto con la solicitud y, si dejó de ser la más reciente, se
rechaza), no es una utilización de cupo rotativo (la fecha la define el cupo), no tiene cuotas
congeladas (`amortization_start_date` futura), su entidad no es de República Dominicana
(`dominicanRepublicRejection`, por el `country_id` de la entidad: el OTP y los avisos del cambio
salen con indicativo +57) ni de corte semanal (pago fijo: viernes, o martes en el semanal de
martes), y el pago mínimo pendiente es 0: primero se paga, después se cambia la fecha, porque el
exigible quedaría colgado de un ciclo que no es el suyo.

Además, el crédito no puede tener otro cambio de fecha o de plazo en los últimos 6 meses en
`creditop_x_changes_log` (cuenta también lo que escribe legacy-backend), la fecha elegida tiene que
ser una de las que ofrece `getNextTwoCycles` y hace falta un OTP del cliente validado en la sesión
hace no más de 5 minutos, pedido para ese crédito y ese tipo de cambio (`CreditChangeOtp`), que
queda consumido. `getNextTwoCycles` ancla en la fecha de pago del crédito o en el primer día cuyo
corte no pasó, la más tarde, y ofrece en mensual las dos siguientes entre el 5, el 16 y el 28; en
quincenal, una sola: la siguiente entre el 5 y el 16, así que el cambio corre el pago una quincena;
en semanal, ninguna. La ruta del comercio (`Customer\CreditopXRequestHistoryController`) usa el
mismo `changePaymentDate` sin OTP. A diferencia de la app, Gestionar no exige
`allow_payment_date_selection` de la entidad ni rechaza el corte quincenal (legacy-backend lo
rechaza con `BIWEEKLY_CHANGES_NOT_ALLOWED` en `CreditChangeValidationService::canChangePaymentDate`).
Todo corre en una transacción: si algo falla no queda nada escrito.

## Acciones del admin sobre la cartera

Cada acción está detrás de su propio permiso y deja su movimiento con nombre propio. Las de esta lista
exigen la fila vigente del histórico (`status = 1`). Ninguna se aplica a una utilización de cupo rotativo
(`manageRejection`, o el mismo rechazo dentro de la acción): comparte fecha, plazo y saldo con la cabecera
del cupo y se gestiona desde el cupo. Ninguna toca los acumulados `paid_*`, porque no son pagos del
cliente:

- **Producto recuperado** → estado 6 (`MarkProductRecovered`): deja todos los saldos y el exigible en 0
  (`ZeroBalances`) y se niega si hay plata del cliente sin aplicar (`MoneyInTransit`); el saldo que
  tenía queda en `creditop_x_credit_state_changes` y en el log. **Recuperado por fondo de garantías** →
  estado 7: copia la fila sin tocar saldos. Las dos dejan el crédito sin fila vigente.
- **Condonación libre:** quien la aplica elige monto por ítem (capital, interés, mora, seguro de
  vida, fianza, cobranza), topado al saldo de cada uno redondeado a centavos, sin dejar ningún saldo
  negativo. Si el total queda en 0, paz y salvo; si pide dejarlo al día, se condona toda la mora y
  se limpia el exigible del período. Deja
  `CONDONACIÓN POR ACUERDO DE PAGO AUTORIZADO POR EL COMERCIO`.
- **Refinanciación:** sobrevive sólo el capital (que ya incluye el fondo de garantía) y, si quien la
  aplica lo decide, los seguros; se condonan intereses, mora, cobranza y el descuadre (total menos
  la suma de componentes, cobranza incluida). El plan nuevo es de cuota fija sobre ese capital a la
  tasa del crédito (`user_requests.rate`, mensual vencida) llevada al período del corte
  (`RefinanceCredit::periodRate`): en mensual la misma; en quincenal la de la quincena
  (`CutoffCalendar::dailyRate` × `daysToBill`, la mitad de la mensual), la misma con la que la
  originación calcula la cuota quincenal. La vista previa devuelve `rate` (mensual), `period_rate`,
  `cutoff_type_id` y `periodicity`, y el log registra las dos tasas. El plazo, en cuotas del período,
  no se ata a los plazos de la entidad (de 1 a 120 cuotas). La primera cuota cae en un día de pago
  permitido para el corte de la entidad (`CutoffCalendar::allowedPaymentDays`) que deje al menos 15
  días de facturación: en mensual, el día de ciclo del crédito o el siguiente permitido, nunca uno
  anterior; en quincenal, el 5 o el 16 que llegue primero. El corte de esa primera cuota es el que
  `CutoffCalendar` le parea. Se rechaza un crédito sin capital (lo que le quede se resuelve con la
  condonación), y uno de corte semanal (los dos dentro de `RefinanceCredit::preview`, así que valen
  para la vista previa y para la ejecución). En el controlador se rechaza además uno cuya entidad es de
  República Dominicana (`dominicanRepublicRejection`, por el `country_id` de la entidad), en la
  refinanciación y en la vista previa, y uno con cuotas congeladas (`amortization_start_date` futura,
  `frozenInstallmentsRejection`) sólo al ejecutar: la vista previa de un crédito congelado devuelve el
  plan sin error. Dentro de la transacción se
  bloquean la solicitud y la fila y, si la fila dejó de ser la vigente, se aborta. Deja
  `CONDONACIÓN POR REFINANCIACIÓN` y `REFINANCIACIÓN`; queda al día.
  La refinanciación de un cupo rotativo entero (`RefinanceRevolvingCredit`) pasa cada compra vigente por
  esta misma acción, al mismo plazo y con la misma primera cuota: la que esta regla le daría a la compra
  con la fecha de pago más temprana, que llega a `preview()` y `handle()` como `first_payment_date`
  (llevada al comienzo del día) en lugar de calcularse por compra. Sin ese parámetro, el camino de un
  crédito de consumo, la primera cuota sale como se describe arriba. El cupo queda bloqueado para
  compras hasta que se salde.
- **Condonar y pasar a paz y salvo:** todos los saldos y el exigible a 0 (`ZeroBalances`) y estado 3,
  con el movimiento `CONDONACIÓN Y PASO A PAZ Y SALVO`.

Los **estados especiales** (`CreditopXCreditStateController`, rastro en
`creditop_x_credit_state_changes`, escritura por `CreditStateWriter`) también los aplica el admin:

- **Marcar** (`MarkSpecialState`, permiso `mark creditop x credit special state`): Fallecido (9), Fraude
  (11) e Incapacidad total o permanente (12) **suspenden** el crédito desde Al día, En mora o
  Insolvencia: antes se le aplica el saldo a favor del cliente (sus pagos retenidos), y el crédito queda
  en una fila cerrada con el id del estado como `status`, con el mismo saldo y sin fila vigente, así que
  ni la causación ni la cobranza lo toman. Se niega si hay otra plata sin aplicar. Insolvencia (13), desde
  Al día o En mora, deja el crédito vivo en una fila vigente: sigue causando y recibiendo pagos, pero la
  cobranza no lo toma. Movimientos `FALLECIDO`, `FRAUDE`, `INCAPACIDAD TOTAL O PERMANENTE` e
  `INSOLVENCIA`.
- **Recuperación por reclamación** (`SettleClaim`, permiso `settle creditop x credit claim`): el valor
  que pagó la aseguradora o el proveedor de identidad se aplica al saldo suspendido y el resto se
  condona; los saldos quedan en 0 y el crédito pasa al estado de recuperación de su suspensión
  (`CreditopXUserRequestStatus::CLAIM_RECOVERY`: 14, 15 o 16). No crea pagos.
- **Condonar la pérdida** (`WaiveSuspendedLoss`, con el permiso de la condonación a paz y salvo): saldos
  a 0 sin pago; el crédito se queda en su estado suspendido. Es la única condonación que admite un
  suspendido.
- **Quitar el estado** (`ReleaseSpecialState`, permiso `release creditop x credit special state`):
  devuelve el crédito a Al día o En mora según sus días de mora. A uno suspendido le vuelve a dar fila
  vigente con el mismo saldo y le reprograma las fechas, sin causar ni facturar el tiempo suspendido; no
  aplica si ya no tiene saldo.

## Cartera por riesgo: el reporte del admin

`/admin/cartera-por-riesgo` (`CreditopXRiskController@index`, sólo en legacy-application) es la foto de la cartera
CreditopX que ve el admin. Lee la vista `VW_CtopX_Credits_Summary` (una fila por crédito, con su estado por nombre y
sus días de mora), quita las solicitudes marcadas de prueba y acota por rol: el comercial ve sus créditos, la
entidad los suyos, los administradores de comercio sus comercios o sucursales, y Mesa de servicio, Tesorería,
Contabilidad y Logística sólo ciertos estados de la solicitud. Se filtra por comercio, sucursal, ciudad, canal (punto
de venta o ecommerce) y fecha de originación; los selectores sólo ofrecen comercios y sucursales con entidades de
`response_type` 2.

Agrupa por **entidad y categoría** (el segmento con que se originó) y por cada grupo cuenta: total, en mora, las
franjas **1-30, 31-60, 61-90, 91-180 y «castigada» (más de 180 días)**, los que están en un estado especial, al día y
en paz y salvo; y suma cuotas iniciales recaudadas, cartera a la fecha (saldo total), saldo de capital, monto
financiado y el saldo del fondo de garantía (`guarantee_amount_balance`). Cada grupo lleva su porcentaje de la
cartera total.

- **«Castigada» es un rótulo del reporte, no un estado del crédito.** No hay estado de castigo: un crédito con 200
  días de mora sigue en «En mora» (2) y cae en esa franja.
- **Un estado especial no entra en las franjas** aunque su fila conserve días de mora (`inArrearsBand` descarta
  Fallecido, Fraude, Incapacidad, Insolvencia y sus recuperaciones con `isSpecialStateName`); se cuentan aparte.
- **«Solicitar venta de cartera»** (`requestLoanPortfolioSale`) sólo manda un correo, con el usuario y el nombre de su
  comercio, a las direcciones del setting `loan_portfolio_sale_emails`: no marca ni mueve ningún crédito.

## Subsidio de intereses Creditop

Un programa de beneficio hace que **Creditop le pague a la entidad el interés corriente** de las
primeras cuotas. Se fija al crear el crédito (fila `CREACIÓN`, `benefit_program_id`) y la decisión
vive espejada en los dos monolitos (`CreditBenefitResolver`):

- gana el programa vigente **del comercio** (y de la entidad, si lo nombra); si no hay uno elegible,
  el programa **global**, sólo con el interruptor `creditop_interest_subsidy` de `settings` prendido;
- un programa con `requires_app_origin` sólo aplica a créditos con `is_app = 1`, los que nacen de
  canjear el código de cliente de la app: la solicitud canjeada o, si el crédito salió de otra
  solicitud, la de un canje del mismo usuario en el mismo comercio dentro de los 120 minutos
  anteriores, y un código marca un solo crédito (`CreditopXRequestHistory::appFlagFor`);
- no aplica a entidades con `externally_serviced`; una utilización de rotativo sólo recibe programa
  si tiene `is_app = 1` (`CreditBenefitResolver::revolvingEligible`), aunque el comercio tenga
  programa propio;
- por defecto cubre 3 cuotas desde la primera, sin pasarse del plazo; si el plazo no deja cuotas que
  cubrir, no se asigna;
- un crédito de la app con programa no lleva además la condonación de intereses configurada en la
  entidad (`installments_waived_interest`): manda la promoción de la app.

Después de originar, el admin de legacy-application puede activar, ajustar o quitar el subsidio de
un crédito activo (permiso propio, con motivo; con la misma regla de `revolvingEligible` para las
utilizaciones): deja una fila `CONFIGURACIÓN SUBSIDIO CREDITOP` con un programa manual y los
parámetros del crédito en `benefit_params`, que pisan a los del programa. Lo que el motor ya decidió
o pagó no se toca.

Cada noche, `app:apply-credit-benefits` decide cuota por cuota con la estrategia `INTEREST_SUBSIDY`
de legacy-application: cubre sólo el interés corriente del ciclo cerrado, topado a lo que sigue
exigible (nunca mora, cobranza ni capital), con el movimiento `PAGO INTERESES CREDITOP`. La cuota se
pierde si en el corte el crédito tenía más días de mora que la tolerancia: la de los parámetros
(del crédito o del programa) o, si no la fijan, los días entre corte y pago del tipo de corte de la
entidad (5 en mensual y quincenal, 2 en semanal de viernes, 1 en semanal de martes). Si la entidad
ya condona esa cuota, no hay nada que cubrir.
