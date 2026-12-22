# Rieles de una entidad: response_type

`lenders.response_type` dice **de quién es la política de crédito** y **por qué riel se origina**.
Antes de modelar una entidad nueva, la pregunta no es quién ejecuta la evaluación sino quién define
cómo se presta. Con los tipos 2 y 3, Creditop define las reglas. Con 0, 1 y 4, la entidad dice cómo
presta. La cobranza es otro eje: la marca `externally_serviced`.

Cada tipo es un **riel** y se nombra por lo que hace, no por la entidad que lo usa hoy:

| riel | nombre | en el código | política | preaprobación | origina y firma |
|---|---|---|---|---|---|
| 0 | **Redirección** | `STANDARD` (referido, UTM) | de la entidad | no se consulta | la entidad, en su sitio |
| 1 | **Integrada** | `PRE_APPROVED` / `INTEGRATED_API` | de la entidad | su API, por el `slug` | la entidad, en su flujo |
| 2 | **CreditopX consumo** | `CREDITOP_X` | de Creditop | motor de cupo (`creditop_x`) | rieles de Creditop |
| 3 | **CreditopX rotativo** | `CREDITOP_X_REVOLVING` | de Creditop | motor de cupo (`creditop_x`) | rieles de Creditop |
| 4 | **Originación delegada** | `EXTERNALLY_MANAGED`, `RESPONSE_TYPE_CREDIFAMILIA` | de la entidad | por el `slug` | rieles de Creditop, y se radica ante la entidad |

En originación delegada, la entidad le delega a Creditop originar con su política: Creditop pone
identidad, firma, pagaré y radicación, y la entidad desembolsa y cobra. No se le dice «gestión externa»
ni «riel de Credifamilia»: lo primero se confunde con `externally_serviced`, que es la cobranza, y lo
segundo confunde el riel con su primera entidad.

## La política es lo que separa a los rieles

Es el criterio del equipo: si la entidad nos dice cómo presta, no es CreditopX,
aunque Creditop ejecute la evaluación. Por eso una entidad que entrega su política para que la
apliquemos, sin una API que decida, sigue siendo de originación delegada (riel 4) y no CreditopX (riel 2).

El código lo refleja en tres lugares:

- El asistente pide la preaprobación con la clave `creditop_x` sólo para los tipos 2 y 3. Con
  cualquier otro tipo usa el `slug` de la entidad (salvo las variantes de Welli, que comparten la clave
  `welli`), y con el 0 no la pide.
- El motor de cupo (`POST /api/loans/lender/available-quota`, el que consulta el adaptador
  `creditop_x` de pre-approvals-service) rechaza los tipos 0 y 1 porque no tienen cupo financiado por
  Creditop, desvía el 3 al cupo rotativo y deja pasar el 2 y el 4.
- `originatesThroughFlow` del asistente considera originación externa sólo a los tipos 0 y 1: con 2,
  3 y 4 la solicitud se origina por nuestro flujo.

## Tipos 0 y 1: la entidad origina en su flujo

Con la redirección (tipo 0) el asistente no consulta preaprobación: el cliente sigue por la URL de la entidad
(`url_utm` de la sucursal o del comercio). Con la integrada (tipo 1), `pre-approvals-service` consulta la API de la
entidad por su `slug` (las variantes de Welli comparten la clave `welli` y las distingue el id; Brilla usa `brilla` o
`brilla-<distribuidora>` bajo el predicado `IsBrilla`, manteniendo la clave por distribuidora en solicitud y DynamoDB),
y sólo responde si conoce esa clave; antes de validarla normaliza los alias conocidos (`LendingProductKey::Canonical`,
como `credifamilia-materiales` → `credifamilia` y `banco-finandina` → `creditop_x`). En `legacy-backend`,
`UserRequestService` habilita `validateLenderOtp` en la rama integrada cuando se selecciona una entidad Brilla
(`Brilla::isActionOf`) sin `lenderErrorCode` y sin espera de webhook (`SALE_TYPE_SELF_MANAGED`, que enciende
`expressSaleWait`).

Para exigir credencial propia de la entidad en el punto de venta, `LenderIntegrationRules::requiresOwnCredentialFor`
decide con `lenders.requires_credential`: `true` la exige y `false` la exime, en cualquier riel. Con `null` ya no cae
al catálogo del riel (`response_types.requires_credential` y `REQUIRES_OWN_CREDENTIAL`, que sólo usa
`requiresOwnCredential` por tipo): sólo la exige el riel 1 (`RESPONSE_TYPE_INTEGRATED_API`), porque sin ella
`LenderAlliedCredential::findOrFailByLenderAndAlly` responde 404. `requiresOwnCredentialSql` aplica la misma regla en
los `where`. Así, por defecto la exige el tipo 1; el 4 sólo si la entidad la declara en `true`.

Una entidad de un riel que lee credencial propia también puede dejarla como opcional configurando
`lenders.response_type_without_credential` (`LenderIntegrationRules::OPTIONAL_CREDENTIAL_COLUMN`): donde el comercio
tiene credencial activa opera en su riel y donde no la tiene `UserRequestService` resuelve su `$responseType` vía
`LenderResponseTypeResolver::forCredential` hacia ese riel alterno. `LenderIntegrationRules::optionalCredentialFor`
considera opcional la credencial cuando la columna no es null, es distinta del `response_type` de la entidad y ese
riel lee credencial propia según `requiresOwnCredential` (el 1 y el 4 por defecto del catálogo, no sólo el 1).
`optionalCredentialSql` aplica lo mismo en un `where`, con un `in (...)` armado por `ownCredentialRails()` (los rieles
del catálogo que leen credencial; sin catálogo, `REQUIRES_OWN_CREDENTIAL`; si no queda ninguno devuelve `0`).

Con esa columna presente en `lenders` (`supportsOptionalCredential`), `excludeOptionalCredentialLenders` excluye a
esas entidades de los chequeos de credenciales sin lector para no apagarlas; sin la columna no filtra nada. Quedan
fuera de lo opcional, y siguen sujetas a esos chequeos, dos casos distintos: una entidad de riel 0 con la columna
llena, porque su riel no lee credencial propia; y una con la columna igual a su propio `response_type`, en cualquier
riel, porque no tiene un riel alterno a dónde caer (en el 1 o el 4 la credencial se sigue leyendo, y no es
opcional). El 0 no la usa, y CreditopX cobra con la credencial de Wompi del comercio.

## Tipos 2 y 3: Creditop define la política

El motor de cupo evalúa crédito activo, el tope de créditos del cliente con la entidad en el mes
(`max_credits_per_client_month`, `ClientMonthlyCreditRuleEvaluator`), `lender_rules`, buró y categoría,
con las reglas que configura Creditop. Si la entidad tiene tope de desembolsos del mes
(`monthly_disbursement_limit`) y lo que le queda no alcanza, el rechazo sale como
`lender_quota_exhausted` en vez de `below_min_amount` o `zero_quota_calculated`. Son los únicos tipos
que el listado saca cuando fallan las reglas duras (`dropsWhenRulesFail`: el 3 se queda si el cliente ya
tiene cupo rotativo aprobado); el listado saca además a un tipo 2 que pasó las reglas duras si el cliente
ya llegó a su tope de créditos del mes. Las reglas duras del listado comparan campos de formulario
(`field_id`) y, por tabla, sólo `age`, `gender` y `document_type`. Las demás entidades quedan con «Probabilidad muy baja», salvo cuatro ids fijos en el
código (5, 135, 136 y 137) que quedan con «0% de probabilidad». Al autorizar un tipo 2 se cancelan las
otras solicitudes del mismo cliente en el mismo comercio cuya entidad también es tipo 2 y que no están
en el estado 11 ni tienen fila `CREACIÓN`; las de otros tipos no se tocan. El desembolso IMEI de
SmartPay la corre sin mirar el tipo de la entidad. El selector del editor de reglas del backoffice lista como
CreditopX sólo el tipo 2 (`LenderRulesMap::CREDITOPX_RESPONSE_TYPES`); la política dura del 3 se
edita aparte, en la pantalla del rotativo. El admin viejo (`legacy-application`) crea la configuración CreditopX de la
entidad con 2 y 3 al editarla, pero sólo con 2 al darla de alta.

## Tipo 4: política de la entidad, rieles de Creditop

Es la originación delegada. La solicitud recorre nuestro flujo: identidad, firma y pagaré. La decisión sale de la
preaprobación de la entidad. Las reglas duras del listado no lo excluyen: la política de la entidad tiene que
expresarse en la preaprobación. En `legacy-backend` la pertenencia al riel se decide por el tipo
(`DelegatedOriginationLenders::RESPONSE_TYPE`, 4), no por una lista de ids, y el tipo 4 dispara tres ramas propias:

- **Fechas de pago:** `PaymentDateService` le pide las fechas a `PaymentPlanDatesService` (devuelve tantas fechas
  próximas como días tenga `payment_days` en el perfil de la entidad).
- **Plan de cuotas:** `ExternallyManagedPaymentScheduleService` (su `supports()` pregunta por el tipo 4) simula el
  plan con `InstallmentPlanService` (con el día de `selected_payment_date`) y al confirmar sólo guarda `fee_number`
  en la solicitud, sin recalcular. Tanto en `simulate()` como en `confirm()` llama primero a `assertOfferStillStands`
  cuando aplica `DelegatedOfferCheck` (entidades que toman el cupo de la preaprobación `creditop_x`, como Banco
  Finandina; Credifamilia no pasa por ahí), delegando en `OfferStillStandsGuard` (409 si el cupo bajó o ya no
  aprueba). Al confirmar valida además que el plazo sea uno de los que la simulación ofrece para `user_requests.amount`
  (`assertFeeNumberAllowed`): si no, lanza `FeeNumberNotAllowedException` (código `INVALID_TERM`, HTTP 422) con los
  plazos permitidos (sólo si la entidad tiene bandas de monto, `AmountBandTerms::hasBands`; sin bandas acepta el plazo
  que llegue). Después pregunta a `CapacityFittingTerms::fits` si la cuota al plazo elegido cabe en la capacidad de
  pago y, si no cabe, responde 422; sólo frena cuando hay una evaluación de la política de Finandina
  (`FinandinaEvaluationLog`) para el cliente y la entidad.
- **Formalización al autorizar:** después del commit de la autorización y en su propia transacción,
  `LoanAuthorizationService::formalizeExternalManagedIfApplicable` lee la clave `formalization` del perfil de la
  entidad. Con null no radica y lo deja en el log; con una clave, `DelegatedOriginationFormalizations::for` devuelve la
  clase que implementa `DelegatedOriginationFormalization` (hoy sólo `credifamilia_radication` →
  `CredifamiliaFormalizationService`). Un `FormalizationException` sale como 422 con la autorización ya persistida.
  `CredifamiliaFormalizationService` reúne los documentos y pide a `LenderServiceFactory::make(lender_id)` un
  servicio que implemente `LenderFinalizationServiceInterface`. Ese servicio es el punto de extensión por entidad: se
  registra con el tag `lender.services` y declara qué ids atiende con `supports()`.

Lo que cambia entre las entidades del riel vive en `delegated_origination_profiles`, una fila por entidad leída por
`DelegatedOriginationLenderProfile::forLender`, que tira si la entidad no tiene fila o si la fila no trae días de
pago (nunca toma el perfil de otra). Sus columnas son de dos clases:

- **Las que eligen qué código corre.** `inputs_source` y `formalization` son una clave que un registro traduce a una
  clase con un `match`: `DelegatedOriginationInputsSources::for` devuelve una `DelegatedOriginationInputs` y
  `DelegatedOriginationFormalizations::for`, una `DelegatedOriginationFormalization`. Una clave desconocida tira
  `InvalidArgumentException`; `formalization` en null significa «no formalizar» (el crédito termina en el 11 al
  firmar). `bond_percentage_source` no elige una clase sino de dónde leer un número: es el enum `BondPercentageSource`
  y lo resuelve un `if` en `PaymentPlanPayloadBuilder::resolveBond` (`pre_approval`, el `guarantee_percentage` que
  trajo la fuente de insumos, o `fng_table`, el % por plazo de `lender_term_fng_percentages`).
- **Las que se usan tal cual.** `payment_days` (JSON; el primero es el que se usa cuando el cliente todavía no eligió),
  `forced_bond_type` (pisa el tipo de fianza de la preaprobación; null lo deja en el de la preaprobación),
  `applies_four_per_thousand`, `extra_days_interest` (`first_installment` por defecto si falta o está vacío, o
  `last_installment` para cobrar en la última cuota el interés de los días que pasan de 30; un valor desconocido tira
  `InvalidArgumentException`), `shows_bond_detail` (boolean, `false` si falta o es null; indica si mostrar el detalle de
  la fianza en la confirmación) y `shows_interest_detail` (boolean, `true` si falta o es null; indica si mostrar el
  detalle de los intereses de la primera cuota).

Así, sumar una entidad que se comporta como otra ya registrada es agregar una fila; una que trae sus números o entrega
la operación de otra forma pide escribir su clase y sumar su clave al registro.

Hay dos fuentes de insumos (`fetch()` devuelve la tasa, el seguro, el monto máximo y, si los da, el % y el tipo de
fianza, o null con el motivo en `failureReason()`):

- `credifamilia_pre_approval` → `CredifamiliaPreApprovalInputs` (en `App\Services\PaymentPlan\Credifamilia`): la
  preaprobación de Credifamilia en pre-approvals-service, para Salud y Materiales.
- `creditop_x_pre_approval` → `CreditopXPreApprovalInputs`: para una entidad sin servicio de preaprobación propio
  cuya política vive en el motor de CreditopX (Banco Finandina). El monto máximo es el cupo que aprobó la preaprobación
  `creditop_x` (pre-approvals-service no la guarda: cada consulta llama a `available-quota` y vuelve a evaluar al
  cliente); la tasa, la de la línea de crédito activa (`credit_line_by_lenders`, guardada N.M. y pasada a E.A.); el
  seguro, el del convenio con el comercio (`lenders_by_allieds`, por millón o, si no hay, su % mensual); el % de
  fianza, el FGA de la categoría que eligió el motor (`category.fga`) o, si no viene, el `guarantee_fund_percentage`
  del convenio; el tipo, siempre anticipada salvo que el perfil fuerce otro. Sin línea activa, sin convenio o sin
  preaprobación aprobada devuelve null. Expone además `approvedAmountNow()` para `OfferStillStandsGuard` (0 si el motor
  responde `rejected` o `not_eligible`; `null` si falla o está `pending`).

La migración que siembra los perfiles deja a Salud con fianza de la preaprobación y 4x1000, y a Materiales con fianza
de la tabla FNG, anticipada y con 4x1000; los dos pagan el 2 o el 16, toman los insumos de la preaprobación de
Credifamilia y radican por su SOAP. Sólo siembra las entidades que existen en esa base. La fila de Banco Finandina no
la siembra ninguna migración de main: se carga por datos. El código la da como ejemplo en comentarios: paga el 5, 10, 15
o 20 (`PaymentPlanDatesService::nextPaymentDates`) y toma los insumos de `creditop_x_pre_approval`.

Los plazos que ofrece el riel salen de `AmountBandTerms::allowed`: los que declara la entidad en
`credit_line_by_lenders.fee_numbers`, recortados por su banda de monto (`creditop_x_conditions_by_amount_by_lender`,
elegida con `AmountConditionTermPolicy`, la misma del plan de pagos regular). El resultado es siempre un subconjunto
de lo declarado: un `mandatory_fee_number` fuera de esa lista se descarta. Lo usan `PaymentPlanLoanOptionsService`
(con el monto que manda el asistente), `InstallmentPlanService` (con `user_requests.amount`) y la confirmación del
plan. Una entidad sin bandas (Salud, 24) recibe exactamente lo declarado. `PaymentPlanLoanOptionsService` e
`InstallmentPlanService` pasan además esos plazos por `CapacityFittingTerms::filter`, que deja los que caben en la
capacidad de pago cuando hay evaluación de Finandina (si ninguno cabe conserva la lista) y no recorta nada para otra
entidad.

El plan de pago corre en `App\Services\PaymentPlan\DelegatedOrigination` (`PaymentPlanLoanOptionsService`,
`PaymentPlanDatesService`, `InstallmentPlanService`, `PaymentPlanContinueRequestService`, `PaymentPlanSummaryService`,
`PaymentPlanVoucherService`, `PaymentPlanPayloadBuilder`). Las rutas son `payment-plan/{lender_slug}/…`
(`continue-request`, `payment-dates`, `installment-plan`, `loan-options`, `payment-plan-summary`, `voucher`): el
controlador resuelve el slug con `DelegatedOriginationLenders::findBySlug` (slug y tipo 4) y responde 404 `CP011` si la
entidad no es del riel; `credifamilia` sigue siendo la URL de Salud y `payment-plan/credifamilia/calculate` quedó
fija. Cada servicio acota la solicitud con `DelegatedOriginationLenders::constrainRequests`: a la entidad de la ruta,
o a cualquier entidad de tipo 4 cuando lo llama un servicio interno sin entidad. `PaymentPlanContinueRequestService`
devuelve, además de las cuotas, `advance_bond_total` y `total_amount` (monto más fianza) sólo cuando el tipo de
fianza es el anticipado y su total es mayor que cero; con fianza vencida, que se cobra repartida en las cuotas, ambos
van en null. Agrega además `first_installment_interest`, `first_installment_extra_days_interest` (0 si el perfil carga
los días extra a la última cuota), `show_bond_detail` y `show_interest_detail` (leídos de `showsBondDetail()` y
`showsInterestDetail()` del perfil resuelto con `DelegatedOriginationLenders::engineLenderIdFor`; los campos de fianza
e intereses se envían igual y estos flags sólo indican al front si pintarlos).

Lo que sigue atado a Credifamilia y cómo entra una entidad sin preaprobado propio:

- **Entidad de cálculo por defecto:** sin entidad de la ruta, `PaymentPlanLoanOptionsService` y
  `PaymentPlanPayloadBuilder` resuelven la entidad con `DelegatedOriginationLenders::engineLenderIdFor`: la de la
  solicitud si tiene perfil del riel; si no, `CredifamiliaLenders::engineLenderIdFor` (el id de la solicitud si es de
  Credifamilia, y si no el 24). Además, `PaymentPlanLoanOptionsService` acepta solicitudes sin entidad (null o 0) o
  del riel, y cualquiera con `skip_lender_validation`.
- **Preaprobación y alias:** `CredifamiliaPreApprovalInputs` consulta pre-approvals-service con la clave fija
  `credifamilia` (`CredifamiliaLenders::LENDING_PRODUCT_KEY`, no el `slug` de la entidad) y el id de la entidad como
  `lending_product_id`. El asistente manda el `slug`; pre-approvals-service normaliza en `LendingProductKey::Canonical`
  el alias `credifamilia-materiales` a `credifamilia` (así front y backend comparten la misma fila, separando Salud y
  Materiales por `lending_product_id`), y `banco-finandina` a `creditop_x` (para entidades del riel 4 cuya política
  vive en el motor de CreditopX).
- **Firma:** `PromissoryNoteController` usa el proveedor de firma y `CredifamiliaDocumentsBuilder` sólo para las
  entidades de `CredifamiliaLenders` (Salud, 24, y Materiales, 214 en producción y 216 en los demás ambientes según
  `app()->isProduction()`, nunca los dos), y genera los documentos con la configuración de pdf-mapper de la entidad de
  la solicitud; cualquier otra cae a la del 24.
- **Formalización:** el único paquete registrado es el de legalización de Credifamilia; el cierre ante la entidad sí
  se resuelve por entidad.
- **SOAP:** `CredifamiliaLenders::soapVerticalFor` manda `Salud` o `Materiales` y tira con cualquier otro id.

En el asistente, `supportsDynamicPaymentPlan` decide por tipo: toda entidad de tipo 4 calcula la cuota en el backend
(`payment-plan/{slug}/loan-options`). El mismo criterio decide el polling de la preaprobación (`fetchLenderPreApproval`):
sólo las entidades de tipo 4 sondean, porque su primera consulta contesta `pending`; con cualquier otro tipo se resuelve
en un solo intento y un `pending` se trata como error. Son de Credifamilia, y está bien que lo sean, su radicación
SOAP, CrossCore, Evidente y Jumio, y el adaptador `credifamilia` de pre-approvals-service. Para una segunda entidad
de tipo 4 hace falta su fila de perfil, una fuente de insumos y una formalización registradas si no usa las de
Credifamilia, y su clave o alias en pre-approvals-service. `LenderIntegrationRules::requiresOwnCredentialFor` decide la
credencial propia por entidad con `lenders.requires_credential`: `true` la exige y `false` la exime, en cualquier riel
(Banco Finandina entra a pre-approvals-service con `NoAuthStrategy` y no lee credenciales de integración). Con null no
hereda del catálogo del riel y sólo exige el riel 1 (`RESPONSE_TYPE_INTEGRATED_API`): una entidad de tipo 4 que necesite
credencial propia debe declararla en `true`. `requiresOwnCredentialSql` aplica la misma regla en los `where` de
`MerchantsService`. El catálogo por tipo sigue vivo en otros lugares: `requiresOwnCredential` (que pregunta por tipo,
con `response_types.requires_credential` y, si falta, `REQUIRES_OWN_CREDENTIAL`, que incluye
`RESPONSE_TYPE_CREDIFAMILIA`, 4) lo usan el catálogo de entidades, el alta y la edición del backoffice; y los `where` de
`IntegrationsService` (listado, resumen y pares rotos) todavía hacen heredar a una entidad en null los tipos que el
catálogo marca con credencial, mientras el estado de cada par (`stateOf`) usa `requiresOwnCredentialFor`. Una entidad de
tipo 4 en null puede así contar en esos filtros como si pidiera credencial y mostrarse sin exigirla. En
`legacy-application`, `UserController` delega la validación manual en `legacy-backend` y `solicitudesConValidacionManual`
toma como candidata toda solicitud cuya entidad no sea de tipo 0 ni 1 (`whereNotIn('response_type', [0, 1])`), así que
agrupa al 4 con el 2 y el 3; su listado de entidades (`LenderRetrievalService`) sigue tratando al 24 por id, no por
tipo: le reescribe `response_type` a 1 y, con link de pago, lo incluye junto a las de tipo 1.

## El plan del riel 4: una ruta por pantalla y un solo cálculo

El asistente pide cada pantalla del plan a `payment-plan/{lender_slug}/…` (`Modules/Onboarding/routes/api.php`):

| ruta | pantalla | devuelve |
|---|---|---|
| `loan-options/{solicitud}/{monto}` | la tarjeta, antes de elegir | los plazos con su cuota para ese monto |
| `payment-dates/{solicitud}` | fecha de pago | una primera fecha por día de `payment_days` |
| `installment-plan/{solicitud}/{día}` | plan de cuotas | las cuotas con el día elegido |
| `payment-plan-summary/{solicitud}` | resumen antes de firmar | tasa, fianza con IVA, 4x1000, seguro y total |
| `continue-request/{solicitud}` | retomar la solicitud | las cuotas, el total de la fianza anticipada e intereses de cuota 1 |
| `voucher/{solicitud}` | después de autorizar | el comprobante |

Todas calculan con el mismo motor (`AmortizationEngine`, fórmula `CREDIFAMILIA_V3_FRENCH_PREAPPROVAL_MV_CALENDAR`),
sobre los insumos de la fuente que nombra el perfil:

- **Fianza:** base = monto × % de fianza; IVA sobre la base; 4x1000 sobre base + IVA, si el perfil lo cobra.
- **Lo que se financia:** con fianza anticipada, el monto más la fianza total; con vencida, el monto, y la fianza se
  reparte en partes iguales en las cuotas.
- **Tasa:** usa la `monthly_rate` (M.V.) del preaprobado si llega válida, con tasa diaria `(1 + MV)^(1/30) − 1`;
  si falta o es inválida cae a la efectiva anual, `(1 + TEA)^(1/12) − 1` y diaria `(1 + TEA)^(1/360) − 1`. La
  cuota base es una cuota francesa (PMT) sobre lo financiado.
- **Seguro de vida:** lo financiado por el factor de seguro, en cada cuota.
- **Primer período:** interés diario por los días calendario (`CalendarDaysCalculator`) entre el desembolso y la
  primera fecha que pasan de 30, cargado en una sola cuota (`CalculationContext::extraDaysInterestPeriod`): la cuota 1
  por defecto (`first_installment`), o la última si el perfil configura `extra_days_interest = last_installment`.

Para entidades con preaprobación `creditop_x` (`DelegatedOfferCheck`), tanto `simulate()` como `confirm()` en
`ExternallyManagedPaymentScheduleService` ejecutan `OfferStillStandsGuard` (responde 409 si el cupo cayó o ya no
aprueba). Confirmar el plazo no recalcula: guarda `fee_number` después de validar que la simulación lo ofrece (ver la
sección anterior) y que la cuota del plazo elegido cabe en la capacidad de pago (`CapacityFittingTerms::fits`),
rechazando con 422 si la supera.

La carpeta `app/Services/PaymentPlan/DelegatedOrigination` se ordena en tres capas:

- **Una carpeta por pantalla** (`LoanOptions`, `PaymentDates`, `InstallmentPlan`, `PaymentPlanSummary`,
  `ContinueRequest`, `Voucher`): el servicio que contesta cada ruta de la tabla; los llaman los controladores de
  `Modules/Onboarding/App/Http/Controllers/PaymentPlan` y, desde Loans, `PaymentDateService`,
  `ExternallyManagedPaymentScheduleService`, `ContinueUserFlowController` y el armado de documentos.
- **En la raíz, lo que distingue a las entidades del riel**: quién es del riel (`DelegatedOriginationLenders`), su
  perfil (`DelegatedOriginationLenderProfile`), los registros y contratos de las claves del perfil (los `…Sources`,
  `…Formalizations`, sus interfaces y `BondPercentageSource`), la fuente de CreditopX, los plazos (`AmountBandTerms`,
  `CapacityFittingTerms`) y `PaymentPlanPayloadBuilder`, que junta insumos, perfil y fianza en el payload del motor.
- **El motor, sin nada de entidades**: `PaymentPlanCalculatorService` (la fachada: recibe el payload en array y
  devuelve array o error), `DTO` (entrada validada y resultado), `Engine` (`CalculationContext` deriva todo lo que se
  puede antes del ciclo, `ScheduleGenerator` arma las cuotas, `AmortizationEngine` orquesta y valida que el saldo
  cierre en cero), `Math` (PMT, tasas, fechas; `Days360Calculator` quedó sin uso a propósito), `ValueObjects`
  (`BondBreakdown` es la única fórmula de la fianza, y la usan el motor, el comprobante y la radicación) y
  `Constants`/`Exceptions` (los códigos de error del riel y el 422 de plazo no permitido).

## La cobranza es otro eje

`lenders.externally_serviced` dice si el ciclo de vida del crédito lo gestiona Creditop: pagos,
recordatorios y recaudo. Es independiente del tipo. Con `externally_serviced = 1` el chequeo de pagos
del backoffice no aplica y las campañas de recordatorio dejan afuera a la entidad. En
`LenderReadinessService`, el chequeo de `payments` sólo aplica a entidades que originan cartera con
Creditop (`LenderResponseType::holdsPortfolio`, tipos 2 y 3) y no tienen `externally_serviced`; para
los tipos 0, 1 y 4 marca `applicable: false` («No cobra con nuestra pasarela»). Cuando aplica,
depende del método de pago de la entidad (`payment_methods_by_lender`, el que mandan los
recordatorios y que también se guarda desde la configuración del backoffice): sin fila bloquea; si es
externo (el portal de la entidad, o `N/A` con instrucciones) pasa sin pedir cuentas de Wompi; si es
el checkout de Creditop exige al menos un comercio que pueda cobrar. Un tipo 2 con cobranza externa
sigue siendo política de Creditop con cartera administrada por otro. No sirve para modelar una
entidad que dicta su propia política.

## Los contratos estándar que Creditop propone todavía no están en main

Oscar Rincón dejó en su espacio de Confluence tres contratos genéricos, uno por cada forma de integrarse. Son
**documentales y propuestos**: leídos el 2026-12-21, ninguno está implementado de forma genérica en `main`.

- **«Documentación integración directa»** (id 689045506, v9 del 2026-12-06; el documento se declara v0.3). Es para
  las entidades de los tipos 0 y 1, en venta asistida (`assisted_sale`) o en autogestión (`self_managed`). La entidad
  expone `POST /v1/preapproved-quota/check`, `/accept` y `GET /v1/preapproved-quota/{external_credit_id}`, y en
  autogestión una reserva (standby) del monto, `POST /v1/transactions/confirm` y `/cancellations`. Creditop expone
  `POST /webhooks/credit-status`. En `main` no hay webhook `credit-status` ni rutas `accept`. Crédito 365 usa una
  variante con su propia ruta (`/api/affiliate/v1/preapproved-quota/check`, `checkPath` en el cliente de
  pre-approvals-service) y cuerpo en camelCase. Brilla distingue `self_managed` de `assisted` en su adaptador, no de
  `assisted_sale`. La confirmación y la cancelación del lado de la entidad son la pieza que le falta a la caja del
  comercio para cobrar compras reales (`MTV1TD005`, en `merchant-cashier-transactions`).
- **«Documentación originación delegada»** (id 735477762, v5 del 2026-12-04; v0.1, «definición preliminar»). Es para
  el tipo 4: la entidad expone `POST /v1/preapprovals/check` y `POST /v1/disbursements`, que recibe los documentos en
  base64, sin webhooks. ⚠ El `/v1/preapprovals/check` que hoy llama legacy-backend (`CredifamiliaPreApprovalInputs`,
  `CreditopXPreApprovalInputs`) es el del microservicio propio de Creditop, no una ruta de la entidad: el nombre
  coincide y confunde. La única entidad del tipo 4 en `main`, Credifamilia, radica por SOAP (`credifamilia-origination`).
- **«Documentación integración por API para comercios»** (id 739770370, v5 del 2026-12-10; v0.1, «conceptual y no
  funcional»). Es para que el comercio origine sin las pantallas de Creditop: `POST /v1/loan-requests`, `GET …/offers`,
  `POST …/start`, `GET /v1/loan-requests/{id}` y un webhook firmado con HMAC (`X-Creditop-Signature`). Ningún
  repositorio lo expone; el único `/loan-requests` de `main` es el del pipeline de KYC de customer-profiling-service,
  que es interno.
