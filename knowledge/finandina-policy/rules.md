# Política de Finandina en el motor de CreditopX

Cómo corre la política de otorgamiento de Banco Finandina dentro del motor de perfiles de CreditopX en `legacy-backend`
(main): qué piezas la activan, en qué orden decide y qué se carga a mano. Las decisiones y sus porqués están en el ADR
del repo (`docs/finandina-policy-adr.md`). Los valores de un ambiente (qué perfiles tiene, con qué tasas) se miden en su
base. La fórmula de capacidad y el monto están en [la capacidad mensual al cupo](knowledge:lender-profile-rules#de-la-capacidad-mensual-al-cupo);
el riel por el que llega, en [el tipo 4](knowledge:lender-response-types).

## Qué la activa: configuración del motor, no un código aparte

La política no tiene clase de decisión propia: son perfiles del motor (`lender_users_categories` y sus filas de reglas)
con campos que agregó la migración `2026_10_29_120100_add_finandina_policy_columns`. Lo que la enciende es una fila de
reglas con `capacity_method = finandina_v1` (`FinandinaPolicy::CAPACITY_METHOD`); en `NULL`, el perfil usa la fórmula de
siempre. Las piezas puras viven en `Modules/Loans/App/Services/RiskPolicy/Finandina/`, y las comparten el motor
(`LenderUserCategoryService`), el simulador del editor de reglas del backoffice y la revisión de capacidad del detalle de
la solicitud, para que den el mismo número.

El ADR fija la forma de la configuración: un perfil por letra de riesgo (AA, A, B, C, S, Y) y por ocupación (empleado,
pensionado), cada uno con su etapa base y extendida, ordenados por prioridad. La letra es el `min_score` del perfil; Y va
última y sin mínimo. El FGA y las veces el ingreso son de cada perfil.

## El orden en que decide

1. **Compuertas de la entidad**, antes de los perfiles: el score de `lender_datacredito_rules` (con `allow_0_score`), las
   `lender_rules` (cédula, por `users.document_type`), el crédito activo y el tope de créditos del cliente en el mes
   (`ClientMonthlyCreditRuleEvaluator`, `client_monthly_credits_exhausted`; ver la sección de los topes).
   - **El crédito activo no frena a Finandina.** `ActiveCreditRuleEvaluator` busca con
     `ActiveCreditRepository::findActiveCreditopXForUserAndLender`, que sólo cuenta entidades con `response_type = 2` y
     filas de `creditop_x_requests_history` en estado 1 o suspendidas (Fallecido, Fraude, Incapacidad). Finandina va por
     el riel 4 y tiene `externally_serviced = 1`, así que su crédito nace en el estado 8, «gestionado externamente»
     (`CreditopXUserRequestStatus::EXTERNALLY_MANAGED`, en `CreditopXRequestHistoryService`). Por eso un cliente con un
     crédito de Finandina ya autorizado vuelve a salir preaprobado.
   - El tope del mes sí lo frena: cuenta por entidad y por `disbursed_at`, sin mirar el riel.
   - Sumar el estado 8 a la regla no alcanza: como la cartera la lleva la entidad, el saldo de esa fila no baja con los
     pagos y el cliente quedaría bloqueado para siempre. Es una decisión de producto, no un ajuste.
2. **El primer perfil que se cumple.** Con `finandina_v1`, `min_score` se compara contra el **Advance 1.1** del reporte
   (`BureauScore::advance`, modelo `Z0`), no contra `risk_central_user_data.score`, que es el promedio de los modelos del
   reporte. Sin Advance en el reporte, usa el score guardado.
3. **Lo que exige el perfil:**
   - ingreso y continuidad sólo de las centrales de `income_sources` (`agildata|mareigua`, en ese orden); sin ninguna,
     el perfil no aplica (`verified_income`);
   - ocupación (campo 29) y edad, como cualquier perfil (de dónde salen, abajo);
   - un reporte de Experian de no más de `FinandinaPolicy::MAX_REPORT_AGE_DAYS` (60) días (`finandina_report_fresh`);
     el motor lee el último Acierta guardado sin mirar su fecha, así que esta guarda es la que lo frena;
   - en la **etapa extendida**, la ciudad de residencia dentro de las zonas de la entidad (ver abajo).
4. **El monto**, con `FinandinaAmountCalculator`: sin SMMLV del año, con bandas inválidas o con un ingreso bajo la
   primera banda, el perfil no aplica.

El SMMLV sale del setting `smmlv_by_year` (`Smmlv::forDate`) y falla cerrado: sin el año en curso, ningún perfil de
Finandina aplica y el motor lo deja en el log como error. `SmmlvNextYearCheck` avisa desde el 15 de diciembre si falta el
año siguiente.

**De dónde salen la ocupación y la edad.**

- **Ocupación (campo 29).** Al terminar la cascada de identidad, `OnboardingService` («Flow A») la reescribe desde el
  resumen de la central en `user_summaries`: el de Ágil Data o, sin él, el de Mareigua. `employed` queda Empleado,
  `self_employed` Independiente y `retired` Pensionado.
  - Antes, `AgildataService` y `MareiguaService` guardan «Desempleado» para el pensionado, porque sólo distinguen
    empleado e independiente. Ese valor dura sólo hasta la reescritura.
  - Ágil Data marca al pensionado con `codRespuesta = 21`. Mareigua lo marca por aportante, con
    `tipo_cotizante_persona_natural = 3`.
- **Edad.** Es `users.age`. Cuando la identidad la resuelve Ágil Data, es la `datosBasicos.edad` que devuelve
  (`IdentityCentralRebuildService::applyIdentity`). Con Mareigua o TusDatos, se calcula con la fecha de nacimiento.
  - Si el comercio no pide la fecha de expedición, no hay de dónde sacar la edad y el criterio se salta
    (`LenderUserCategoryService`, `collectsExpeditionDateForUser`).

## Experiencia crediticia y zonas

**Experiencia** (`CreditExperienceEvaluator`, modo «cualquiera»): tiene experiencia quien cumple una de dos.
- Una obligación abierta hace más de 12 meses en el sector financiero o cooperativo, con valor inicial o cupo de al
  menos el mínimo del perfil.
- Una obligación de cualquier sector, abierta o cerrada en los últimos 48 meses, del mismo mínimo.

Sin experiencia, el monto se topa con `without_experience_max_amount` del perfil.

**Zonas.** `ResidenceCityResolver` traduce la respuesta del formulario dinámico (departamento y ciudad, por nombre,
por id de `country_cities` o por código DANE, siempre dentro del departamento respondido) y la compara con
`cities_by_lender`. La lista la carga `finandina:sync-zones` con los códigos DANE de `FinandinaPolicy::ZONE_DANE_CODES`.
Sin respuesta o con una ciudad desconocida, el criterio `residence_city` niega. Sólo se evalúa en la etapa extendida
(`/available-quota/extended`), que el asistente llama después de identidad para cualquier entidad: el listado muestra a
Finandina a personas fuera de las zonas.

- **Quién llama a la etapa extendida.** El paso posterior a la validación del titular (`post-validation-step.server.ts`
  del asistente, en frontend-monorepo). Corre al terminar la validación de identidad, o al enviar el formulario
  adicional si la identidad ya estaba validada, y según su respuesta lleva a la fecha de la primera cuota, al codeudor
  o a «solicitud cancelada». Entrar a la fecha de la primera cuota por URL no la corre.
- **La firma no vuelve a mirar la ciudad.** En el riel 4 la autorización reevalúa el perfil (`getUserCategory`, en
  `CreditopXRequestHistoryService`) sin las reglas de la etapa extendida. Además, sin categoría vigente no corta:
  la decisión ya la tomó la preaprobación. Una solicitud que se saltó la etapa extendida llega a la firma sin que
  nadie haya evaluado la ciudad.

## Del cupo a la firma: el plazo y la oferta

- **El plazo.** El monto se calcula al plazo máximo, porque el cliente todavía no eligió. `CapacityTermPolicy` recorta
  los plazos que publican la tarjeta del listado y el plan de pagos a los que caben en la capacidad, con lo financiado
  sin FGA (`original_amount − initial_fee`). Lee la capacidad de la última evaluación guardada; `confirm()` rechaza un
  plazo que no cabe.
- **La oferta se sostiene hasta firmar.** Al elegir la entidad, `OfferSnapshotRecorder` guarda la cuota inicial que pide
  el resolutor para esa oferta. `OfferStillStandsGuard` vuelve a preguntarle en el plan, los documentos, el OTP y la
  autorización: si ahora pide más (bajó el cupo), contesta 409 `OFFER_CHANGED`. El mismo guard recuenta el tope de
  créditos del cliente en el mes. Para entidades del riel 4 con preaprobación `creditop_x` (Finandina),
  `assertDelegatedOfferStillStands` (`DelegatedOfferCheck`, llamado también en `simulate()` y `confirm()` de
  `ExternallyManagedPaymentScheduleService`) reevalúa el cupo vigente en el motor vía
  `CreditopXPreApprovalInputs::approvedAmountNow` (0 si `rejected` o `not_eligible`; `null` si el servicio falla o
  responde `pending`, caso en que no frena) y responde 409 si `user_requests.amount` supera lo aprobado hoy, incluso
  cuando `initial_fee > 0`. No es exclusivo de Finandina: cubre cualquier perfil cuyo cupo pueda bajar.

## Los topes del mes: de la entidad y por cliente

`LenderMonthlyLimits` lee dos columnas de `lender_requirements` (`NULL` = sin tope), con el mes calendario en hora de
Bogotá y contando al autorizar, no al desembolsar:

- **`monthly_disbursement_limit`**, el de la entidad: el tope menos la suma de `already_used_loan` de sus perfiles.
  Entra como uno de los topes del monto y, agotado, rechaza con `lender_quota_exhausted`. En riel 4 con
  preaprobación `creditop_x`, `OfferStillStandsGuard` (`assertDelegatedOfferStillStands`) vuelve a consultar el motor en
  el plan de pagos, documentos, OTP y autorización y frena con 409 (`OfferChangedException`) si el motor rechaza o
  aprueba menos que `user_requests.amount` (salvo fallo de consulta, donde deja seguir). El bloqueo es por fila de
  perfil, así que dos autorizaciones en perfiles distintos pueden pasarse por un crédito.
- **`max_credits_per_client_month`**, por cliente: cuenta las solicitudes con `disbursed_at` en el mes, sin los estados
  6, 8 y 12. Frena en el motor antes de los perfiles, en `OfferStillStandsGuard` (plan de pagos —incluido el riel 4—,
  cuota inicial, documentos, OTP y autorización) y en el listado.

El filtro del listado sigue atado al tipo 2, mientras que la reserva del cupo mensual ya cubre al riel 4:
- El filtro del listado (`LenderValidationService::validateRulesByLender`, con `ClientMonthlyCreditRuleEvaluator`)
  sólo saca al cliente cuando la entidad es `response_type === 2`; con el riel 4 la tarjeta sale y la rechaza la
  preaprobación. No pasa por `dropsWhenRulesFail`, que sólo decide la salida por reglas duras (tipo 2, o 3 sin cupo
  rotativo aprobado).
- `CreditopXRequestHistoryService::createFirstRegister` reserva el cupo del perfil tanto en `response_type == 2` como en
  el riel 4 (`DelegatedOriginationLenders::RESPONSE_TYPE`) cuando la entidad tiene categorías configuradas
  (`hasCategories`). Así, en Finandina `already_used_loan` sí sube y el tope de la entidad se consume (a diferencia del
  tipo 2, si falta categoría vigente en riel 4 no lanza 422 y sólo registra un warning).

## Qué queda guardado

`users_category_log` guarda, para una evaluación con `finandina_v1` que registre log (`logResult: true`, como
`CreditopXQuotaController::resolveQuota`), el reporte usado y su fecha, el SMMLV, la versión de las reglas del editor,
el tope que ató y la capacidad con sus componentes (`finandina_*` en `category_rules_acceptance`).

`LenderRetrievalService::resolveCategory` llama al motor con `logResult: false`, por lo que los listados v1 y v2 no
escriben en `users_category_log`; la tarjeta de `LenderRetrievalService` lee los datos del plazo desde
`$user_category?->finandina_evaluation` vía `FinandinaEvaluationLog::fromEvaluation`, mientras que el plan de pagos
consulta la última evaluación en `users_category_log` (`FinandinaEvaluationLog`).

## Lo que se carga a mano

Según el runbook y las decisiones de configuración del ADR (`docs/finandina-policy-adr.md:66`):
- **Cada año:** el SMMLV en `settings.smmlv_by_year`.
- **Cada mes:** `rate` y `capacity_rate` de la línea, y el texto de la tasa de la tarjeta.
- **Por comercio:** el seguro de vida en `lenders_by_allieds`. En el plan del riel 4 manda
  `insurance_percentage_per_million` si está cargado, y si no `life_insurance_percentage` (ver la sección de la fianza y
  el seguro).
- **Una vez por ambiente:** por SQL, el alta en el riel (`response_type = 4`, `validation_type = 2`, la fila de
  `delegated_origination_profiles` con `inputs_source = creditop_x_pre_approval`, sin formalización, `forced_bond_type =
  Anticipada`, sin 4x1000 y días de pago `[5, 10, 15, 20]`, manteniendo `promissory_type_id = 1` hasta cargar la
  credencial de Deceval), el tipo de validación de identidad, la ubicación del formulario de residencia y los textos de
  la tarjeta; las zonas con `finandina:sync-zones`.
- **Una letra nueva o una tabla de riesgo nueva:** `min_score` y las bandas desde el editor de reglas.

## La fianza, el seguro y la cuota: los documentos de Finandina contra el plan

**Lo que dicen los documentos.** Son documentos de negocio de la carpeta «Finandina» del Drive (revisados el
2026-11-25), sin comprobación en código:

- **T&C del crédito de libre inversión.** Numeral 5: todas las cuotas valen lo mismo, y la última recoge el saldo por
  «días reales cobrados». Numeral 6: la comisión de aval, «IVA incluido, calculado sobre el valor aprobado», se
  incorpora al monto a financiar y se paga con las cuotas, cuando la política de riesgo exige el aval. Numeral 8: no
  se devuelve en prepago ni en retracto. Numeral 12: los cobros (estudio, ACH, GMF y el aval) se cargan al capital.
  Numeral 14: se paga el 5, 10, 15 o 20.
- **«Politicas Creditop.pdf», página 2.** FGA del 5 % con Advance 1.1 de 856 o más, y del 9 % para los demás perfiles
  elegibles; seguro de vida de $1.660 por millón desembolsado.
- **«Simulacion Aval Libre Inversion FGA».** Aval = valor solicitado más cobros administrativos × el % del perfil; IVA
  del 19 % aparte; 4x1000 sobre aval más IVA; todo se financia, y al cliente le llega el valor solicitado. Con 5.000.000
  al 5 %: 5.298.690 financiados.

**Lo que hace el plan del riel 4 en main.**

- **La fianza cuadra con el simulador.** El % es el FGA de la categoría ganadora (`CreditopXPreApprovalInputs`), con
  tipo anticipada. `BondBreakdown` calcula base × %, le suma el IVA del 19 % (`PaymentPlanPayloadBuilder::DEFAULT_IVA_RATE`)
  y el 4x1000 sobre base más IVA si el perfil lo aplica, y la anticipada se suma a lo que se financia.
- **El seguro va sobre todo lo financiado.** `CreditopXPreApprovalInputs` pasa el valor por millón del convenio a
  porcentaje, y el motor lo multiplica por el total financiado, aval incluido (`CalculationContext`). La política dice
  «por millón desembolsado». Si eso significa lo que recibe el cliente, la base sería otra; está sin confirmar con
  Finandina.
- **Los días de más son configurables por perfil.** `delegated_origination_profiles.extra_days_interest`
  (`DelegatedOriginationLenderProfile::extraDaysInterest`, enviado al motor por `PaymentPlanPayloadBuilder`) permite
  cobrar el interés de los días que pasan de 30 hasta la primera fecha en la última cuota (`last_installment`, la regla
  de los T&C de Finandina) o en la primera (`first_installment`, por defecto, la regla de Credifamilia) mediante
  `CalculationContext::extraDaysInterestPeriod()` y `ScheduleGenerator`.
- **Queda abierto «IVA incluido».** El numeral 6 dice que el IVA va dentro, pero el simulador y el plan lo suman aparte.
- **La primera cuota, a 30 días o más: también para Finandina.** `DateCalculator::firstPaymentDate` pone la primera
  cuota el día de pago del mes siguiente al desembolso y, si quedan menos de 30 días calendario, la corre un mes más.
  Es la celda «Fecha primer cuota» de la calculadora de Credifamilia, y está fija para todo el riel 4: no es un campo del
  perfil. Los documentos de Finandina no la mencionan: los T&C sólo dicen que la primera cuota cae en la fecha que elija
  el cliente (5, 10, 15 o 20). Finandina confirmó de palabra que también le aplica (conversación con el equipo,
  2026-11-27; sin documento).

## Los documentos de firma: `FinandinaPayloadBuilder` y su formulario

Los documentos de Finandina (el formulario de vinculación y los T&C del crédito de libre inversión, plantillas del
proyecto `finandina` de pdf-mapper) se llenan con `FinandinaPayloadBuilder`. `CatalogDocumentPayloadResolver` lo elige
por el slug `banco-finandina`. Parte del [builder genérico](knowledge:signing-document-generation#que-llena-el-builder-generico-y-que-no)
y le pisa o le suma esto:

- **Lo que el cliente contestó en el formulario de Finandina.** Lee sólo las respuestas de ESTA solicitud al form type
  `finandina-creditop-x-additional-info` (`status = 1`; gana la última de cada campo). Busca el campo por su NOMBRE,
  sin tildes ni mayúsculas, y no por id, porque el formulario se cargó a mano en cada ambiente.
  - `economic_activity`: la clave de la opción, en mayúscula.
  - `company_name`: lo que escribió el cliente, sólo si es empleado o no respondió la actividad.
  - `pep_self_or_family` y `pep_shareholder`: «SÍ» o «NO», por el nombre de cada pregunta (cónyuge o familiar,
    participación accionaria).
  - Si alguna es «Sí», `pep_entity`, `pep_start_date` y `pep_end_date` (en `d/m/Y`) salen de los campos que cuelgan
    de la primera pregunta con «Sí» que traiga la entidad.
- **`monthly_income`**: el ingreso formal de las centrales (`MonthlyIncomeResolver::formalIncome`: Ágil Data, Mareigua y
  Quanto, en ese orden). Sin él, el del genérico (campo 87). El formulario de Finandina no pide ingresos.
- **`credit_amount`**: el total financiado del plan del riel 4 (monto más el aval anticipado, su IVA y el 4x1000), pero
  sólo si lo calculó el motor (`fianza_type` lleno). Si no, el monto solicitado y un aviso en el log, para no imprimir
  el total del desglose genérico.
- **`supplier_transfer_amount`**: el monto solicitado. El código lo marca por confirmar con Finandina.
- **Los montos en letras de los T&C** (`credit_amount_letters`, `fee_value_letters`, `fianza_amount_letters` e
  `insurance_quota_letters`): con `NumberToWords` en español, en mayúscula y sin «PESOS».
- **`signature_city`**: la ciudad de la sucursal (`FinandinaPayloadBuilder::signatureCity`). Con la ciudad genérica de
  las sucursales virtuales y de ecommerce (id 1123, «TODAS LAS CIUDADES») firma en «BOGOTÁ». `signature_month` va con
  mayúscula inicial.

No salen del builder la Protección Financiera, que va fija en «N/A» en la plantilla, ni `otp_signature`, que llega por
el contexto de la firma.

**El formulario.** La migración `2026_11_24_150000_finandina_form_asks_pensioners_and_pep_details` completa el
formulario de Finandina, también por nombre:
- agrega la opción «Pensionado» a la actividad económica;
- condiciona la pregunta de la empresa a la actividad «empleado» (`parent_value`);
- cuelga de cada pregunta PEP, cuando responde «si», tres campos: el nombre de la entidad, la fecha de vinculación y la
  de retiro (opcional). Van debajo de cada pregunta porque un campo tiene un solo padre.

Si el formulario o un campo no existe, la migración lo deja en el log y sigue. Después hay que reconstruir el esquema
en form-service (`PUT /v1/dynamic-form/<id>/schema`), que lo sirve desde su caché.

## Lo que el ADR deja fuera o da por supuesto

- El ADR pone a Finandina en el riel de originación delegada (`response_type = 4`, con `externally_serviced = 1`): en el
  riel 4 la decisión llega por la preaprobación, y el adaptador `creditop_x` de pre-approvals-service llama al mismo
  motor por `/available-quota` (en un rechazo de negocio guarda `RejectionReason` desde `data.reason` o, si no, desde
  el `reason` del sobre). Algunas piezas siguen atadas al tipo 2 (ver la sección de los topes).
- Fuera del alcance del ADR quedan la formalización: el pagaré Deceval (pendiente de la credencial de Finandina), la
  entrega del crédito a Finandina, los documentos y la fianza FGA.
- No hay reglas negativas (compra de cartera, retanqueo, mora, castigos): no están configuradas.
- El riesgo del empleador que trae Mareigua no lo lee ningún criterio.
- Los dos plazos de 60 días (reporte y cuotas recientes) están marcados en el código como «por confirmar» con Finandina.

## Lo que el contrato pide y el código no tiene

**La fuente.** El PRD de Confluence «PRD – Integración Banco Finandina» (id 454721537, versión 13, editada el
2026-10-23; dice seguir el contrato Creditop–Finandina v18) fija obligaciones operativas que van más allá de la política
de otorgamiento. Lo que dice el PRD es documental: no se contrastó con el contrato firmado. Cada punto se buscó en `main`
de legacy-backend, legacy-application y pre-approvals-service (columnas, constantes y textos). El ADR deja fuera de su
alcance, a propósito, la reutilización de 60 días, los topes de consultas, la conciliación semanal y el envío de los XML.

**Lo que tiene código, pero con otra forma:**

- **El tope de desembolsos es mensual, no diario.** El PRD (7.3 y la HU 1) pide un tope de 500.000.000 de pesos por
  día para Creditop. El único tope de monto de la entidad en código es `lender_requirements.monthly_disbursement_limit`,
  por mes calendario y contado al autorizar (ver la sección de los topes del mes). La migración
  `2026_10_29_120100_add_finandina_policy_columns` y `LenderMonthlyLimits` lo describen como 2.000.000.000 de pesos al
  mes; el valor de cada ambiente se mide en su base. Ninguna columna ni constante cuenta desembolsos por día. El tope de
  2 créditos por cliente en el mes sí coincide (`max_credits_per_client_month`).
- **El reporte existe; el ciclo de conciliación no.** El PRD (sección 12 y HU 16) dice que Finandina extrae los créditos
  del portal admin los lunes y confirma la conciliación por correo los martes. legacy-application tiene el reporte
  «Créditos Finandina» (`FinandinaCreditsReportExport`): un xlsx con una fila por crédito autorizado y cómo calculó el
  cupo la política, que se baja desde `/solicitudes-originadas`. Lo bajan el Administrador y los usuarios con rol de
  entidad de Finandina, con el permiso `download entity reports` (`EntityReportCatalog`). El propio archivo dice que el
  formato es una propuesta que Finandina no ha confirmado. No hay nada agendado los lunes, ni registro de la
  conciliación ni del correo de aceptación.

**Lo que no aparece en el código:**

- los topes mensuales de 6.700 consultas a Experian y 6.700 a Mareigua, y el aviso al acercarse a ellos;
- el ratio mínimo de 1 crédito desembolsado por cada 10 consultas;
- el envío a Finandina de los XML de las consultas a Experian, Mareigua y Deceval por una ruta compartida;
- la aprobación previa de cada subcomercio (HU 18: estado pendiente, aprobado o rechazado y bloqueo de la activación).
  Ningún campo del comercio ni del par entidad–comercio la guarda.

**La reutilización de 60 días: pregunta abierta, sin medir.** El PRD (11.3 y HU 5, 6 y 15) dice que una consulta vale
60 días calendario, que dentro de ese plazo se reutiliza y que no se puede consultar más de una vez al mismo titular en
2 meses. En legacy-backend, Experian (`Experian.php`, por producto) y Mareigua (`Mareigua::verifyAnalytics`) reutilizan
lo guardado sólo si se consultó en el último mes (`now()->subMonths(1)` sobre `created_at`), sin mirar con qué cuenta se
hizo; pasado el mes, compran otra vez. `OnboardingService::IDENTITY_BUREAU_FRESHNESS_MONTHS = 1` es la misma ventana,
pero decide si Ágil Data o Mareigua ya trajeron ingreso vigente (`identityBureausHaveFreshIncome`), dato que ya no
elige el producto de la compra forzada (`resolveForcedExperianProduct` devuelve siempre `creditScore`), y no si se
reutiliza Experian. El pipeline de KYC conserva los mismos 30 días en risk-service (ver
[el dato vigente](knowledge:kyc-path-and-experian-trigger#antes-de-cada-central-el-dato-vigente)).

Así, un cliente que vuelve entre el día 31 y el 60 podría provocar una segunda consulta al mismo titular dentro de los
2 meses que el PRD prohíbe. No está medido cuántas veces pasa, ni confirmado si la prohibición cuenta por titular o por
titular y cuenta. La guarda de la política (`FinandinaPolicy::MAX_REPORT_AGE_DAYS`, 60 días) va en la otra dirección:
rechaza un reporte más viejo, no evita consultar.
