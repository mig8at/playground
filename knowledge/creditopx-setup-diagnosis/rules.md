# CreditopX: alta de una entidad y por qué no aparece

Qué tablas tiene que tener una entidad CreditopX para que el listado la muestre y el cupo la apruebe,
y cómo leer en la base por qué un cliente no la vio, la vio sin cupo o no pudo autorizar. Describe
`legacy-backend` (listado `lenders-v2`, `available-quota`, la autorización y el backoffice nuevo) y
`legacy-application` donde copia reglas y escribe categorías. No certifica la configuración de
ninguna entidad ni el estado de un ambiente: eso se consulta en su base. El listado general está en
`lender-listing`, el cupo mensual del perfil en `creditopx-quota`, la cascada de proveedores de
identidad en `credifamilia-origination` y cuándo se consulta Experian en
`kyc-path-and-experian-trigger`.

## Dos puertas evalúan la misma política

El listado y el cupo leen filas y tablas distintas:

- El listado `lenders-v2` (`LenderValidationService`) evalúa las `lender_rules` activas (`status = 1`) de los
  `group_rules` activos (`status = 1`) de la sucursal de la solicitud, y sólo si la sucursal tiene algún `group_rule`
  activo (`LenderListingService`). Una entidad sin ningún `group_rule` activo con reglas activas en la sucursal
  desaparece del listado (`no_rules_for_lender_in_branch`, no queda ni aprobada ni rechazada), salvo que su base
  (`lender_base_rules`) tenga filas y todas con `status = 0`: así declara el backoffice que la entidad no filtra por
  política (`LenderValidationService::waivesHardRules`, con caché de 30 s). En ese caso pasa sin filtrar, se registra
  `base_policy_waives_hard_rules` y queda en `responseRules` una entrada con `all_rules_disabled`. Una base sin ninguna
  fila no es una decisión (es una base sin sembrar) y la entidad desaparece igual. Como la consulta ya filtra
  `lenderRules` por `status = 1`, una regla con `status = 0` no se carga y un grupo con todas sus reglas apagadas no
  cuenta como grupo de la entidad; basta un grupo con reglas activas que pase. Las reglas por `specific_table` sólo
  leen `age`, `gender` y `document_type`; otra columna se compara contra vacío. Este listado no evalúa reglas de buró
  para excluir: lee `lender_datacredito_rules` por sucursal en `RiskCentralValidationService` para la probabilidad y
  `can_check_preapproval`, ignorando la regla si tiene `status = 0` (en ese caso deja `can_check_preapproval = true`).
- `available-quota` (`LenderRuleEvaluator`, vía `LenderRuleRepository::findGenericByLender`) evalúa la base de la
  entidad: las filas de `lender_base_rules` con `status = 1`. Lee cualquier columna de `specific_table` y compara con
  `LenderRuleEvaluator::matches` (los mismos operadores que el listado). Si al cliente le falta el valor de un campo de
  la regla, rechaza (`missing_field_value_<id>`, o `missing_specific_table_value`). `DatacreditoRuleEvaluator` (vía
  `LenderDatacreditoRulesRepository::findGenericByLender`) lee una fila de `lender_base_datacredito_rules` con
  `status = 1` (la primera que devuelva la base, sin orden); sin esa fila el filtro no aplica. Sin datos de buró rechaza
  con `no_datacredito_data`, y con un registro sin puntaje o sin `principals`, con `datacredito_data_incomplete`. En
  `no_datacredito_data` el log dice además si alguna consulta de DataCrédito (Acierta o Acierta+Quanto) de esa persona
  falló en las últimas 24 horas (`datacredito_consult_failed`, un marcador en caché que no se borra al consultar bien),
  para separar un timeout o un 503 de alguien sin historial. La razón y el resultado no cambian.

Las dos puertas aplican el tope de créditos del cliente en el mes (`lender_requirements.max_credits_per_client_month`,
`ClientMonthlyCreditRuleEvaluator`) a las entidades 2: el listado saca a la entidad de las que pasaron y
`available-quota` rechaza con `client_monthly_credits_exhausted` antes de evaluar la base.

Por eso una entidad puede salir en el listado y fallar al pedir cupo, o al revés, cuando las tablas base
(`lender_base_rules`, `lender_base_datacredito_rules`) y las copias de la sucursal (`lender_rules`,
`lender_datacredito_rules`) no coinciden.

## Alta: plantilla, copias y perfiles

El admin de `legacy-application` (`LenderRulesController::addNewLenderRule`, al asociar entidades a una
sucursal o crear la sucursal de un ecommerce) ya no copia localmente la plantilla: tras confirmar
la transacción (`DB::afterCommit`) delega en `/api/internal/hard-rules` (`HardRulesApiClient::seedBranch`)
y `legacy-backend` (`InternalHardRulesController::seedBranch`) siembra la sucursal: si ya tiene grupo con
reglas de esa entidad no hace nada; si no, copia la regla del comercio y, si el comercio no tiene,
la plantilla de la entidad; si no hay ninguna de las dos, la sucursal queda sin filtro para esa
entidad. Si la llamada falla, `legacy-application` registra un `Log::warning` (o notifica la
excepción) sin revertir la sucursal. Sus acciones `store`, `update` y `destroy` también delegan en
`/api/internal/hard-rules` sobre el comercio entero (ignorando `apply_all`). En `legacy-backend`,
`Partner\LenderRulesController::addNewLenderRule` sigue copiando la plantilla (`lender_rules` con
`group_rule_id` nulo) a un `group_rule` nuevo, con el `status` de cada regla, salvo que la sucursal ya
tenga un grupo con reglas de esa entidad.

El backoffice nuevo (`PUT lenders/{lender}/rules`, `LenderRulesWriterService::save`) ejecuta la
escritura en una transacción (`saveInTransaction`) y, al confirmar, recalcula los disparadores de
cada comercio fuera de ella (`MerchantTriggerService::recalculateEveryMerchantOf`). Rechaza
entidades con política de otorgación especial (`isSpecialPolicy`), y a las entidades sin perfiles
(`isPolicyOnly`: toda entidad con `response_type` distinto de 2, rotativas incluidas) sólo les edita
la política, sin perfiles y exigiendo al menos una regla activa (`hasRuleOn`). Sólo toca las reglas
de su catálogo (`LenderRulesMap::USER_RULES`); las demás se listan como `unmanagedRules`. Sin
`alliedId`, `writeUserPolicy` escribe la base de la entidad en `lender_base_rules` dentro del
`lender_base_rule_group_id` indicado (o crea un `LenderBaseRuleGroup` si falta; rechaza si hay
varios sin indicar cuál) y propaga a las filas por sucursal (`group_rule_id` no nulo) excluyendo los
comercios con `scope = 'merchant'` en `lender_rule_scopes`. Con `alliedId`, actualiza sólo los
`group_rules` activos de ese comercio.

Cada sucursal donde la entidad está habilitada queda alineada con la base, tenga o no filas previas:
`bootstrapBranchGroups` crea un `group_rule` por cada sucursal activa en `lenders_by_allied_branches`
que todavía no tiene reglas de la entidad (acotada a `alliedId` si viene; sin él, salta los comercios
con decisión propia de `scope = 'merchant'`), y esos grupos nuevos entran en la escritura. El nombre del
grupo por sucursal sale de `PlantillaDeLaEntidad::nombreDelGrupo`. Si la entidad tiene varios grupos
base y no viene `alliedId`, los grupos creados llevan el nombre propio del grupo base y sólo se
escriben los de esa alternativa (`branchGroupsOfTheAlternative`). La escritura es en lote
(`bulkUpsertUserRules`): actualiza por ids y inserta por tandas, conserva el `operator` guardado, un
valor vacío deja `status` 0, y al final `switchOnGroupsWithActiveRules` pasa a `status = 1` los
`group_rules` apagados que quedaron con alguna regla activa. Renombrar el grupo base
(`renameBaseGroup`) rechaza con 422 en `baseGroupName` un nombre que otro grupo de la entidad ya
usa, y renombra también los `group_rules` por sucursal que llevaban el nombre anterior
(`renameBranchGroups`; si no había nombre propio, los `AB<id>`).

La regla de datacrédito (`writeBureauPolicy`) se escribe en `lender_base_datacredito_rules` cuando no
viene `alliedId`: la crea si falta con `status = 1` (y `allow_0_score` si el puntaje es 0), y al
actualizarla también deja `status = 1` y borra `probability_levels`. Actualiza
`lender_datacredito_rules` por sucursal, por los ids ya acotados (sólo las del comercio si viene
`alliedId`, o excluyendo comercios con `scope = 'merchant'`), y siembra con `status = 1`
(`seedMissingBranchBureauRules`) las sucursales habilitadas de comercios de Colombia (o sin país) que no
tenían fila, si la entidad aplica a datacrédito (`DatacreditoScope::appliesToLender`). Todo guardado
sin `alliedId` reactiva además las filas base de buró apagadas (`activateBaseBureauRow`), aun sin
cambios en el documento. Los perfiles (`lender_users_categories` y sus
`lender_users_category_rules`) se sincronizan con el orden de la pantalla en `priority`, que es lo
que ordena la evaluación; `order` es sólo un espejo. `already_used_loan` nunca se escribe desde ahí.
Sobre una categoría que otra entidad también usa, el guardado sólo lee y escribe las filas de
criterios con el `lender_id` de la entidad que guarda (`LenderRulesService::ownRuleOf` /
`ownRulesQuery`): si la entidad no tiene fila propia en el tipo, la crea aunque la categoría tenga
una ajena, y nunca reescribe la de otra entidad. `template_key` (p. ej. `premium_plus`) se escribe
sólo al crear el perfil; en uno existente manda la marca guardada.

Un perfil se puede desactivar (`lender_users_categories.active`): conserva sus filas para el
historial, el motor de categorías de `legacy-backend` sólo carga reglas de categorías activas y el
readiness no lo cuenta como perfil evaluable. El servicio de categorías de `legacy-application` no
filtra por `active`. Un perfil con asignaciones, productos o historial de cupo mensual no se puede
borrar; se desactiva. Tampoco se puede borrar el que quita el documento si su categoría también
tiene filas de criterios de otra entidad (`assertCategoriesNotUsedByOtherLenders`): 422 en
`profiles`, con el guardado revertido. Esa validación (`assertProfilesRemovable`) corre antes de
escribir y también en el `/diff`, para que el modal de revisión no muestre un borrado que el
guardado va a rechazar. Un perfil que además tiene fila de codeudor no se borra: se le quitan las
etapas del titular (filas tipo 1 y 2 de la entidad) y la categoría sigue para el codeudor.

Premium Plus: en una entidad de consumo (`response_type` 2) de política genérica (no rotativa ni de
política especial), el guardado del documento de reglas rechaza crear perfiles nuevos con
`templateKey: premium_plus`, incluso si reemplazan a uno existente (`assertNoPremiumPlusCreated`; 422
en `profiles`). Un perfil existente sin marca tampoco la adquiere por enviar la clave, y una entidad
que ya tiene dos marcados sigue guardando con ambos. El perfil Premium Plus no es obligatorio y un
documento puede apagar o quitar uno existente. Cada Premium Plus (`template_key = premium_plus`) que
el guardado deje activo (`active` verdadero, o ausente en un perfil existente ya activo) necesita
`maxAmount` (monto a financiar) y `loanLimit` (cupo mensual) mayores que 0 (`assertActivePremiumPlus`;
422 en `profiles`), mientras que uno apagado no los necesita. El cupo permanente de un Premium Plus
tampoco puede quedar en 0 desde la pantalla de cupos (`saveProfileLoanLimit`); el override del mes
(`period_loan_limit`) no pasa por esa regla.

El guardado puede llevar un documento de soporte (`LenderRulesSupportDocumentService`): sólo se
acepta si el guardado cambia algo, se sube dentro de la misma transacción y queda referenciado en el
snapshot de esa versión (`support_document_key`, `support_document_name`).

Los montos mínimo y máximo de la entidad (`credit_line_by_lenders`, el rango de monto que acepta el
wizard) se editan desde la configuración del backoffice (`PUT lenders/{lender}/config/credit-line`)
y quedan versionados en el mismo historial que la política; una entidad sin fila de línea de crédito
se rechaza en vez de crearle una. El mismo `PUT` acepta opcionalmente `capacityRate`
(`credit_line_by_lenders.capacity_rate`, la tasa con que la política de Finandina modela la
capacidad): sin la clave la columna no se toca. La misma configuración guarda el método de pago de la
entidad (`PUT lenders/{lender}/config/payment-method`, `payment_methods_by_lender`, ver
`lender-response-types`).

## Identidad y NIT

`CreditopXFlowService` toma el proveedor de identidad de la fila con `order = 1` de `lender_identity_validation_types`,
sin mirar su estado. Sin esa fila devuelve el paso `error` con tipo `no_validation_configured`, salvo que el cliente
tenga una validación manual de menos de 24 horas. Si el proveedor es ADO y `RecentAdoApprovalResolver` encuentra una
aprobación reusable, devuelve el paso `ado_validation_status` (`validation_flow = ado_recent_approval`, la pantalla de
carga que espera el AML de TusDatos) en vez de un enroll nuevo: el último registro ADO del usuario, de menos de 24
horas, hecho para esta misma solicitud y en el mismo proyecto de ADO que usaría su enroll, aprobado
(`ado_confirmed_state_id = 2`) o, si está pendiente, confirmado por una consulta a ADO (`checkStatus`). El estado de la
validación (`ValidationStatusService`) usa la misma fila: sin ella el tipo queda en desconocido (0) y sólo exige
TusDatos; la columna heredada `lenders.validation_type` (2 AWS, 4 ADO, 5 CrossCore, entre otros) sólo se usa si la
fila trae un tipo fuera del catálogo, y si las dos difieren se registra la deriva. El backoffice de configuración avisa
`no_primary_provider`, `primary_inactive` o `no_active_provider`.

El backoffice (`LenderConfigService::saveIdentity`) recibe `originatorTaxId` y persiste sólo los dígitos en
`lenders.originator_nit` y el dígito de verificación aparte en `lenders.originator_tax_id_check_digit` (conservando el
ya guardado si los dígitos no cambiaron, o calculándolo con `TaxId::verificationDigit` según el país). Para imprimir
pagarés y consentimientos con puntos y dígito de verificación (`901.243.092-9`), el modelo expone el accessor
`originator_nit_printed` (`Lender::getOriginatorNitPrintedAttribute`).

## Diagnóstico: no salió en el listado

Con `response_type` 2, una entidad que no cumple las reglas de la sucursal sale del listado; con 3,
también, salvo que el cliente ya tenga un cupo rotativo aprobado con ella. `LenderValidationService`
sólo carga grupos activos (`group_rules.status = 1`) con reglas activas (`lender_rules.status = 1`);
si una entidad no tiene ningún grupo con al menos una regla activa suya (incluido el caso de tener
todas sus reglas en `status = 0`), sale del listado con `no_rules_for_lender_in_branch`, salvo una
excepción: si la base de la entidad (`lender_base_rules`) tiene filas y todas están en `status = 0`
(`waivesHardRules`; es como el backoffice declara que no filtra por política), la entidad pasa sin
filtrar. Una base sin ninguna fila es una base sin sembrar, no una decisión, y no pasa. El detalle
queda en `profiling_reviews.hard_rules` de la solicitud: por entidad y por `group_rule`, una
entrada por regla con `rule_id`, `field_id` o `specific_table`/`column`, `operator`, `value`,
`data_to_validate` y `response`. Una entidad pasa si cualquiera de sus `group_rule` sale entero en
verdadero, así que una `response` en falso explica la salida sólo si ningún grupo de esa entidad
pasó. Una entrada con `rule_id` nulo y `all_rules_disabled` ocurre en dos casos: una regla activa del
grupo carece de `field_id` y de `specific_table`, o la entidad pasa por `waivesHardRules` (entonces
la entrada cuelga de la clave `base` en vez de un `group_rule`). El reemplazo de la revisión al
guardar los resultados de preaprobación conserva el mismo `hard_rules`.

En `lenders-v2` (`LenderListingService`), una entidad también sale si no tiene configuración activa
en el comercio (`lenders_by_allieds.status = 1`, `dropLendersWithoutAlliedConfig`), si el `flow_id`
de la solicitud acota el universo (en `flow_id` 2 sólo quedan `response_type` 0), o si el cliente
ya llegó al tope de créditos del mes con ella (`lender_requirements.max_credits_per_client_month`,
`ClientMonthlyCreditRuleEvaluator`), salida que no deja rastro en `hard_rules`: sus reglas pueden
figurar todas en verdadero y se confirma pidiendo cupo, que rechaza con
`client_monthly_credits_exhausted`.

Cuando el listado queda vacío, el log (`logEmptyLenderList`) distingue tres warnings: ninguna entidad
corresponde al `flow_id` de la solicitud; ninguna superó las reglas duras; o las que pasaron no están
configuradas en el comercio. El perfilamiento corre después de ese recorte, sobre las entidades que
quedan.

La falta de categoría no saca a una entidad CreditopX de `lenders-v2`: el listado evalúa la categoría
(`stampCreditopXApproval`) sólo para sellar el estado 11 cuando alguna entidad 2 aprueba con cupo.

## Diagnóstico: salió sin cupo

Si la tarjeta aparece rechazada, decidió `available-quota`. Para `response_type` 2 recorre, en
orden: entidad inactiva, crédito en estado especial o crédito activo, tope de créditos del cliente en
el mes, plantilla de reglas, regla de datacrédito, categoría, bloqueo por categoría de puntaje,
otorgación especial, tope por condiciones de monto, piso de `min_amount` y cupo. Una rotativa (3) va
por su propio cálculo y los tipos 0 y 1 se rechazan con `lender_not_creditop_x`. La razón viaja en
`reason` (`special_state_credit_exists`, `active_credit_exists`, `client_monthly_credits_exhausted`,
`lender_rule_failed`, `missing_field_value_<id>`, `no_datacredito_data`, `datacredito_data_incomplete`,
`score_below_threshold`, `negative_historical_exceeded`, `consulted_6m_exceeded`,
`time_finance_sector_insufficient`, `eligibility_criteria_not_met`,
`scoring_policy_fallback_blocked`, `insufficient_debt_capacity`, `below_min_amount`,
`lender_quota_exhausted`, `profile_quota_exhausted`, `zero_quota_calculated`) y en el log
`QUOTA_CHECK_REJECTED`. Ese log trae `rejection_stage` sólo hasta el bloqueo por puntaje (validación,
crédito activo, tope mensual del cliente, plantilla, datacrédito, puntaje). `profile_quota_exhausted`
es el perfil sin bolsa en el mes, no el cliente.

`special_state_credit_exists` lo da `ActiveCreditRuleEvaluator::evaluateSpecialStates`, antes de
buscar un crédito activo con la entidad y con la misma etapa del log (`active_credit_rule_evaluator`):
la última fila de alguno de los créditos CreditopX de la persona, con **cualquier** entidad, está en
Fallecido, Fraude o Incapacidad o en su recuperación por reclamación
(`ActiveCreditRepository::BLOCKING_SPECIAL_STATES`). Insolvencia no bloquea. El cupo rotativo hace la
misma revisión en su compuerta (`RevolvingHardPolicyGate`).

El tope de créditos del cliente (`ClientMonthlyCreditRuleEvaluator`) sólo aplica si la entidad tiene
`lender_requirements.max_credits_per_client_month`: cuenta los créditos del cliente con esa entidad en
el mes calendario y, al llegar al tope, rechaza con `client_monthly_credits_exhausted`. Va antes del
motor de categorías porque el motor se vuelve a correr después de reservar el cupo. Con
`lender_requirements.monthly_disbursement_limit`, lo que le queda a la entidad en el mes topa el monto
calculado; si por eso el cupo queda bajo `min_amount` o en cero, la razón es `lender_quota_exhausted`
en vez de `below_min_amount` o `zero_quota_calculated`: es el cupo de la entidad, no el del cliente.

`scoring_policy_fallback_blocked` significa que ninguna regla de categoría aprobó y la categoría
salió de la política de puntaje, cosa que sólo se acepta si la entidad no tiene reglas de categoría.

## Sin buró: sin categoría y la autorización rechaza

Sin fila de buró (`User::datacredito`, la última de Acierta o Acierta+Quanto), cada regla de
categoría falla en `datacredito`, salvo que la entidad valide ingresos con Ábaco o el país del
comercio no tenga centrales activas. Si además la política de puntaje no da categoría, el motor
devuelve nula: `available-quota` responde `eligibility_criteria_not_met` y el listado no sella la
aprobación.

Si el cliente igual elige la entidad y llega a autorizar, `legacy-backend`
(`CreditopXRequestHistoryService::createFirstRegister`, llamado desde `LoanAuthorizationService`)
vuelve a evaluar la categoría antes de crear el crédito y, con `response_type` 2 y categoría nula,
lanza `LoanAuthorizationException` 422 «El usuario no tiene una categoría vigente con la entidad
para registrar el consumo de cupo.», dentro de la transacción. Ese chequeo no aplica el bloqueo por
puntaje: una categoría que salió sólo de la política de puntaje pasa. `legacy-application`
(`CreditopXRequestHistoryController::createFirstRegister`) no rechaza: si la entidad tiene categorías
y nada aprueba, registra una advertencia y crea el crédito sin descontarlo de ningún cupo.

## Leer `users_category_log`

El motor de categorías escribe una fila por evaluación; el listado (`stampCreditopXApproval`), `available-quota` y la
autorización evalúan cada uno, así que una solicitud deja varias. No toda evaluación escribe: con `logResult` en falso
`getLenderUserCategory` no deja fila, y así evalúan, a través de `InitialFeePolicyResolver`, la foto de la oferta al
elegir la entidad (`OfferSnapshotRecorder`) y la compuerta que la compara en el plan de pagos, los documentos, el OTP y
la autorización (`OfferStillStandsGuard`). La tabla no tiene `user_request_id`: se busca por `user_id` y `lender_id`,
tomando la más reciente anterior al momento que se diagnostica. Cada fila escrita deja además, en los dos monolitos, una
fila en `profiling_category_runs` (`ProfilingCategoryRun::record`) con su `users_category_log_id`, el `source` del flujo
que evaluó (`unknown` si no llegó) y el `engine`; cuando llega un `runId` (el del listado), hereda el
`profiling_review_id` y el `user_request_id` de otra fila de la misma corrida o de la `ProfilingReview` con ese `run_id`,
y si la review se crea después, `ProfilingCategoryRun::attachReview` los estampa por `run_id`. Ese es el cruce con la
solicitud.

`category_rules_acceptance` es un JSON con una clave por id de `lender_users_category_rules` evaluada, en orden de
`priority` y luego id de categoría, y por cada una sus criterios en verdadero o falso (`occupation`, `age`,
`min_income`, `score`, `debt_capacity`, `datacredito`…). Un perfil con `income_sources` suma `verified_income` (si
alguna de esas centrales dio ingreso); una regla de etapa extendida con `residence_city_field_id`, `residence_city`; y
sólo los perfiles con la política de Finandina (`capacity_method = finandina_v1`), `finandina_report_fresh` y
`finandina_capacity`. Gana la primera que cumple todo: las anteriores muestran por qué no. Con aprobación por regla la
fila trae la categoría y, en el JSON, `available_amount` recortado a 0 como mínimo (si el cálculo dio negativo, el valor
sin recortar va en `available_amount_raw`); en la raíz del JSON van, como escalares junto a `available_amount`, las
consultas evaluadas y, si aprobó un perfil de Finandina, las claves `finandina_*` (SMMLV, versión de reglas, capacidad,
ingreso, tasa, plazo, reporte usado…): un lector que tome cada arreglo de la raíz como una regla las ignora. Si aprobó
por puntaje, el JSON lleva `scoring_path`, `final_score` y sus componentes en vez de los criterios (con el mismo
`available_amount` recortado y `available_amount_raw` si fue negativo); si nada aprobó, `lender_users_category_id` es
0. Si la entidad no tiene reglas ni política de puntaje para el tipo evaluado (`hasPolicyForType` en falso), no evalúa y
sólo deja fila cuando es de cupo propio (`response_type` 2 o 3) y se esperaba política para ese tipo (titular inicial,
o codeudor si alguna categoría lo exige): `lender_users_category_id = 0` con `sin_politica_configurada: true` y
`policy_type_id`. Las reglas de un perfil desactivado no aparecen en las filas de `legacy-backend`: no se evalúan. Un
`datacredito` en falso es un cliente sin consulta de buró, que corta la evaluación de esa regla. `legacy-application`
tiene su propio servicio que escribe la misma tabla con su propio juego de criterios (por ejemplo `gender`,
`credit_cards`, `employment_continuity`, `overdue_vector_validation`), y también registra `ProfilingCategoryRun` con su
`source` y su `runId`.
