# Finandina en el riel 4: ¿qué hereda de Credifamilia? (2026-11-27)

Revisión de sólo lectura sobre `origin/qa`:
- legacy-backend `079388331`;
- frontend-monorepo `ce827237f`.

Se cruzó con la base de qa (y con prod sólo para comparar la configuración de las entidades). Cubre cuatro áreas: el cálculo del plan y la oferta; la formalización (documentos, pagaré, firma y radicación); el front del recorrido; y el resto del backend (onboarding, riesgo, backoffice y validaciones).

## En una línea

Hoy Finandina (149) no usa ningún **valor** ni ningún **paso** de Credifamilia (24 y 216):
- la tasa, el seguro, el FGA, los días de pago, el cupo y los plazos son suyos;
- no radica, no firma con Netco, no usa Deceval ni las plantillas de Credifamilia, y el front no tiene ramas por entidad.

Lo que hereda son **reglas fijas del riel 4**, escritas para Credifamilia, y **defaults que caen en Credifamilia** si a Finandina le falta un dato o se le cambia una columna. El pagaré es el por defecto de Creditop, y es lo acordado hasta que Finandina defina el suyo; sólo le falta el NIT del autorizado (`originator_nit`).

## A. Lo que hoy afecta a Finandina

| # | qué | dónde | gravedad |
|---|---|---|---|
| A1 | **El pagaré no nombra a Finandina.** No hay plantilla `lender_149`, así que usa `creditopxpdf.lenders.default`: el deudor se declara deudor de «CREDITOP COLOMBIA S.A.S», NIT 901.329.011-3, y autoriza a `{{allied_name}}` con NIT `{{originator_nit}}`. `lenders.originator_nit` es NULL para la 149, así que ese NIT sale en blanco. En qa hay 45 pagarés de la 149, todos `traditional`. | `BladePdfGenerator.php:35` (fallback) · `resources/views/creditopxpdf/lenders/default.blade.php:85,109,173,183` | baja: usar el pagaré por defecto es lo acordado hasta que Finandina defina el suyo (Miguel, 2026-11-27); lo único es el NIT en blanco, que se completa cargando `originator_nit` |
| A2 | **FGA cobrado dos veces en solicitudes viejas de qa.** Del 20 al 25 de noviembre el front guardaba `amount` = monto × (1 + FGA): 5.450.000 con `original_amount` 5.000.000. Varias quedaron en estado 10 y 11 (505194, 505197, 505199, 505222, 505284, 505316…). El aval se calcula sobre `user_requests.amount`, así que el plan, el resumen y los documentos de esas solicitudes cobran el FGA sobre un monto que ya lo trae. Lo corrigió el front el 25 de noviembre (`frontend-monorepo` ea2f29d8e), pero el backend no tiene ninguna guarda. | `PaymentPlanPayloadBuilder.php:80` · base de qa | alta para esos datos · media como riesgo |
| A3 | **El plan se recalcula en cada paso con insumos vivos:** desembolso hoy, la tasa actual de la línea (que se carga a mano cada mes) y una preaprobación nueva, cuyo FGA depende de la categoría que gane hoy. `OfferStillStandsGuard` / `DelegatedOfferCheck` sólo comparan el cupo: un cambio de tasa o de FGA (5 → 9) entre la elección y la firma no se detecta. En Credifamilia lo sostiene su preaprobación; en Finandina, nada. | `DelegatedOfferCheck.php:59-72` | media (inferencia de leer código) |
| A4 | **El resumen y el comprobante pierden lo de Finandina.** `personal_data` y `loan_number` salen del preaprobado de Credifamilia: para la 149 vienen null y el número cae a `user_requests.id`. Tampoco muestran la **última cuota**, que en Finandina lleva los días de más, y el detalle por cuota omite `daily_interest`. | `PaymentPlanSummaryService.php:66-78,102-112` · `PaymentPlanVoucherService.php:79,83,100` | media |
| A5 | **Un convenio de Finandina sin seguro.** El 1262 («PRUEBA AUTO Backoffice», allied 369) tiene `insurance_percentage_per_million` y `life_insurance_percentage` en 0, así que calcula sin seguro y sin avisar. | `CreditopXPreApprovalInputs.php:142-151` · base de qa | media (es de prueba; vigilar al dar de alta en prod) |
| A6 | **`knowledge/` dice «sin 4x1000» y qa lo cobra.** El perfil de la 149 tiene `applies_four_per_thousand=1`, y con 5.000.000 al 5 % da 5.298.690, igual que el simulador de Finandina. Hay que decidir cuál vale antes de prod y corregir `knowledge/finandina-policy` («Lo que se carga a mano»). | base de qa · `knowledge/finandina-policy/rules.md:114` | media |

## B. Reglas fijas del riel 4 que vienen de Credifamilia (Finandina las hereda)

| # | regla | dónde | estado |
|---|---|---|---|
| B1 | Primera cuota a 30 días o más | `Math/DateCalculator.php:52` | **Finandina confirmó** que le aplica (2026-11-27) |
| B2 | IVA del aval 19 % fijo | `PaymentPlanPayloadBuilder.php:21,78` | coincide con el simulador de Finandina; sus T&C dicen «IVA incluido» (abierto) |
| B3 | Seguro fijo por cuota sobre todo lo financiado (aval incluido) | `CalculationContext.php:206` · `ScheduleGenerator.php:76` | la política de Finandina dice «por millón desembolsado»: sin confirmar |
| B4 | Interés de cada cuota en meses de 30 días; los días de más sobre el total inicial | `FinancialMath.php:88-103` | los T&C de Finandina hablan de «días reales cobrados»: sin confirmar |
| B5 | La cuota que se muestra es la 2 (`installments[1]`), porque en Credifamilia la 1 es distinta | `ExternallyManagedPaymentScheduleService` (`extractFeeValue`) | con plazo 1 mostraría 0; hoy los plazos de Finandina son de 6 a 36 |
| B6 | El backoffice no deja cargar el comprobante de desembolso ni cambiar el estado a mano en el riel 4 (decisión de Joel sobre Credifamilia, 2026-11-09) | `LenderIntegrationRules.php:36` · `ApplicationVoucherService.php:25` · `ApplicationStatusService.php:407` | **preguntar si Finandina lo necesita**: no tiene API que devuelva estados |
| B7 | El congelamiento de cuotas no corre en el riel 4 | `PaymentDateService.php:59` | sin efecto hoy |

## C. Defaults latentes: hoy no pasan, pero caen en Credifamilia si cambia un dato

| # | qué dispara | qué pasaría | dónde |
|---|---|---|---|
| C1 | Ponerle `signing_provider_id = netco` a la 149 | Firmaría las seis plantillas de Credifamilia (proyecto pdf-mapper de la 24) con la cuenta Netco de configuración, la de Credifamilia: `engineLenderIdFor(149)` devuelve 24. La previsualización sí exige `CredifamiliaLenders::supports()`; la firma no. | `DocumentSigningProviderFactory.php` · `DocumentSigningService.php:131-140` · `CredifamiliaDocumentsBuilder.php:84` |
| C2 | Pasar la 149 a rt=4 en prod sin crear su perfil | El plan se calcula con el perfil de Credifamilia (días 2 y 16, `credifamilia_pre_approval`). En prod hoy la 149 es rt=1 y sin perfil. | `DelegatedOriginationLenders.php:37-43` · `PaymentPlanPayloadBuilder.php:216-225` |
| C3 | Prod sin la columna `extra_days_interest` | Los días de más volverían a la primera cuota (default de Credifamilia) sin avisar | `PaymentPlanInput.php:37` · `DelegatedOriginationLenderProfile.php:142-144` |
| C4 | Pasar el pagaré de Finandina a Deceval sin su credencial | Usaría la credencial Deceval del comercio. En prod la tienen los comercios 24 «Creditop», 189 «DENTIX» y 346 «Alta», probablemente armadas para Credifamilia (cifradas: no se pudo ver). | `RiskCentralCredential.php:83-110` · `DecevalSoap.php:56` |
| C5 | Una categoría de Finandina sin FGA | El aval cae a `lenders_by_allieds.guarantee_fund_percentage`, que está en 0: crédito sin aval, sin aviso | `CreditopXPreApprovalInputs.php:111` |
| C6 | Un comercio con Credifamilia y Finandina | El `client_code` de los documentos se busca en una transacción de la 24 fija: Finandina recibiría el de Credifamilia. En qa, 0 de 70 solicitudes de la 149 lo tienen; sólo el comercio 91 tiene las dos entidades. No se pudo ver si las plantillas `finandina.*` usan `client_code`. | `OnboardingPayloadBuilder.php:21,148,689` |
| C7 | Un comercio con las dos entidades | El cliente acepta los T&C de Credifamilia antes de elegir entidad (los términos se resuelven por comercio). La 149 no está en `ENABLED_LENDERS_FOR_LEGAL`; si se la agrega sin su caso, recibe el documento de Credifamilia por default. | `LegalService.php:40,192-201` |
| C8 | Un sufijo de tasa `EA` sin puntos | Cualquier sufijo que no contenga `E.A` se trata como mensual: una tasa anual se compondría ×12 | `CreditopXPreApprovalInputs.php:131` |
| C9 | El front, si algún perfil de Finandina pasa a aval vencido | El cliente vería «Fianza» (término de Credifamilia; Finandina dice «aval» o «FGA») | `PaymentPlanBreakdown.tsx:92-94` |
| C10 | Si alguien «arregla» la fuente del seguro del plan | Aparecería «No incluye el seguro de vida…», que para el riel 4 es falso (el plan ya lo suma). Hoy lee una columna que no existe en `lenders` y llega 0. | front `PaymentScheduleScreen.tsx:151-162` · `ExternallyManagedPaymentScheduleService.php:94` |

## D. Limpieza (nombres, sin efecto)

- `RESPONSE_TYPE_CREDIFAMILIA` = el tipo 4 (`LenderIntegrationRules.php:17`, `LenderReadiness.php:23`).
- `partner` por omisión `'Gaes'`.
- `formula_version 'CREDIFAMILIA_V3_…'`.
- El log `credifamilia.onboarding.form_payload` en cada payload de Finandina.
- `resolveCredifamiliaPlan` y `resolveCredifamiliaVoucherFinancials`, que calculan con el perfil correcto.
- Un warning falso por cálculo («monthly_rate del preaprobado ausente»).
- En el front: `CREDIFAMILIA_LENDER_ID`, `DEFAULT_CREDIFAMILIA_POLL` y comentarios.

## Lo que está bien separado

**Configuración propia de cada entidad**
- **Perfil:** cada entidad tiene su perfil, y una entidad sin fila falla en el cálculo (salvo C2).
- **Días de pago:** 5, 10, 15 y 20, que salen del perfil.
- **Insumos:** la fuente es `creditop_x_pre_approval`.
- **Tasa:** la de la línea propia (1,83 N.M.; la conversión ida y vuelta devuelve 0,0183).
- **FGA:** el de la categoría ganadora; las 12 categorías de la 149 en qa tienen 5 o 9.
- **Plazos:** los de su línea (6 a 36), con su capacidad (`finandina_v1`).

**Formalización**
- **Radicación:** la decide `formalization` del perfil; con NULL, no radica y no hay default a Credifamilia.
- **Payload de documentos:** por plantilla y slug, sin ids (la trampa F-188 ya no aplica).
- **Pagaré:** el tipo sale de `promissory_type_id`.
- **SigningV1:** toma cuenta y certificado sólo de la fila de la entidad.
- **Estado 28:** genérico, para todas las entidades.

**Datos de la entidad en qa**
- **Identidad:** OCR de AWS (Credifamilia: CrossCore + Evidente).
- **Formularios:** `finandina` y `finandina-creditop-x-additional-info`.
- **Experian:** `experian_trigger_bypass_rules` la nombra por su cuenta.
- **Servicio de cartera:** `externally_serviced = 1` (Credifamilia: 0).

**Front**
- Sin ramas por id en el recorrido.
- Nombre, logo, documentos, fechas y plazos vienen del backend.
- «Fondo de Garantías» excluye a propósito al tipo 4.

## Sin comprobar

- El contenido de las plantillas `finandina.*` del pdf-mapper (viven en su base, no en el repo).
- Qué cuenta Deceval tienen las credenciales a nivel comercio (cifradas).
- Las rutas `/api/credifamilia-v2/*`: qué impide que las llame una solicitud de Finandina.
- Si Finandina usa codeudor.
