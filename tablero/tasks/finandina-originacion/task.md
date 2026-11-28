---
id: 107
title: "Finandina: originación completa en Creditop"
stage: work
created: "2026-10-28T10:38:26-05:00"
knowledge: [lender-response-types, lender-credential-sources, lender-listing, field-scoring-policy, creditopx-quota, kyc-pipeline, identity-name-validation, credifamilia-origination, client-profiling, deceval-promissory-note, finandina-policy, signing-document-generation]
jira: [CORE-845, CRED-519]
jira_title: "Finandina: originación completa en Creditop"
ramas: legacy-backend:finandina-originacion, legacy-backend:mareigua-cuenta-por-entidad, CORE-845, frontend-monorepo:finandina-formulario-figma, frontend-monorepo:no-fga-on-card
---

## Pendientes

En qa Finandina funciona de punta a punta, y en local también (2026-11-28). Lo único abierto:

- [ ] Mareigua: la URL del servicio de Finandina. La cuenta ya está cargada (qa: credencial 14; local: 8) y el backend la usa. Mientras tanto, lo probado es que la consulta sale con esa cuenta, que el proveedor la rechaza en la URL que tenemos y que la cascada sigue por TusDatos. Depende de: Finandina — la URL.
- [ ] Preguntar a Finandina si su producto de Experian cubre Quanto. Cuando Ágil Data y Mareigua no traen ingresos, el backend compra Acierta+Quanto, y para eso la 149 no tiene cuenta: sale con la de Creditop. Depende de: Finandina.
- [ ] Producción (Oscar o Laura), cuando se haga la carga de qa a main:
  - las migraciones `2026_11_25_160000_add_extra_days_interest…` y `2026_11_28_100000_add_shows_confirmation_detail…`;
  - la 149 en `response_type = 4`, con perfil en `delegated_origination_profiles`: días 5/10/15/20, aval anticipado desde la preaprobación, 4x1000, días de más en la última cuota y `shows_confirmation_detail = 0`;
  - sus categorías, credenciales (Experian REST, Mareigua), plantillas del pdf-mapper (`finandina`) y catálogo de firma;
  - el formulario `finandina-creditop-x-additional-info` con la pregunta PEP A sin campos;
  - los convenios con los comercios.
  - `main` no se revisa desde acá: la carga de qa la hacen ellos.

## Objetivo

Que Banco Finandina salga en los comercios habilitados como crédito de libre inversión y que Creditop origine el crédito entero con la política y las cuentas de Finandina:
- decide;
- arma el plan;
- genera y firma los documentos;
- autoriza.

La cartera, el recaudo y el desembolso son de Finandina. La tarea se da por cerrada cuando funciona de punta a punta en qa; producción la cargan Oscar o Laura.

## Cómo quedó (al 2026-11-28)

- **Riel 4, originación delegada.** La preaprobación la contesta el motor de cupo de Creditop con la política de Finandina (alias `banco-finandina` → `creditop_x` en pre-approvals-service). El plan sale del motor del riel 4 con el perfil de la 149 en `delegated_origination_profiles`: días 5/10/15/20, aval anticipado del FGA de la categoría, 4x1000, días de más en la última cuota (`last_installment`) y confirmación sin detalle (`shows_confirmation_detail = 0`).
- **Primera cuota a 30 días o más,** regla fija del riel 4. Finandina confirmó en la reunión del 2026-11-27 que también le aplica: con desembolso el 27, la primera fecha es el 5 del mes subsiguiente.
- **Centrales:**
  - Experian consulta con el **REST (OAuth)** de Finandina (qa: credencial 15, «Experian - Acierta»; local: 11), ya no con el SOAP HC2.
  - Mareigua consulta con la cuenta de Finandina (qa: 14; local: 8); falta la URL.
  - Ágil Data y TusDatos van con las de Creditop.
- **Formulario adicional** (`finandina-creditop-x-additional-info`, el 25 en dev/qa): residencia y actividad, y dos preguntas PEP. Los campos de entidad y fechas sólo van en la B, porque el PDF de vinculación tiene un solo renglón (en dev/qa, `forms` 469-471 en `status = 0`).
- **Documentos** (pdf-mapper, proyecto `finandina`): vinculación y T&C, más el pagaré genérico de Creditop con OTP (`promissory_type_id = 1`), que es lo acordado hasta que Finandina defina el suyo.
  - El **valor del crédito** es el total financiado (monto + aval + IVA + 4x1000).
  - El **valor a girar** es el monto solicitado.
- **Confirmación:** sólo la tarjeta de la entidad, sin «Detalle de tu primera cuota» ni «Monto total».
- **Sin formalización** (`formalization` NULL): al autorizar no se le entrega nada a Finandina; llega a 11 y queda en el log.

## Dónde se toca

- legacy-backend:
  - `app/Services/PaymentPlan/DelegatedOrigination/**` (motor del riel 4 y perfil de la entidad);
  - `CreditopXPreApprovalInputs` (insumos desde la preaprobación);
  - `Modules/Loans/App/Services/DocumentGeneration/Payload/FinandinaPayloadBuilder.php` (documentos);
  - `Modules/Loans/App/Http/Controllers/Customer/ContinueUserFlowController.php` (detalle de la confirmación);
  - `app/Actions/RiskCentrals/{Experian,Mareigua}.php` (cuenta de la entidad de la sucursal);
  - `Modules/Loans/App/Services/RiskPolicy/Finandina/*` (capacidad y experiencia).
- frontend-monorepo: `modules/loan-request-wizard/backend-driven-form` (formulario adicional; claves por id desde #1590) y las pantallas del riel 4 en `apps/loan-request-wizard`.
- Datos:
  - `delegated_origination_profiles` (149);
  - `lender_users_categories` de la 149;
  - `risk_central_credentials` de la 149;
  - `lender_signing_documents` (39-41 en qa);
  - el formulario 25 (`forms`, `fields`);
  - el proyecto `finandina` del pdf-mapper.

## Lo que se evaluó y NO se eligió

- Una plantilla de pagaré propia de la 149: se queda el genérico hasta que Finandina defina el suyo (Santi, 2026-11-26).
- Pagaré en Deceval: espera la integración (CRED-463); hoy firma con el OTP de Creditop.
- Cambiar los `<CENTRAL>_HOST` de qa para probar «real»: los leen también el refresco de identidad y el KYC, y mandarían todas las pruebas del ambiente al proveedor. Para eso es el host aparte del conmutador (`<CENTRAL>_REAL_HOST`, #2144).

## Lo que NO entra

Cartera, recaudo, cobranza y desembolso (de Finandina); compra de cartera y retanqueos; la entrega de la operación a Finandina al autorizar (no hay clase de formalización todavía).

## Cómo se comprueba — y el MATERIAL para volver a hacerlo

**De punta a punta en qa** (sucursal `c0fca632` de BUSINESS_FINANDINA, comercio 368, sólo la 149):

    make harness-run RUN=finandina TARGET=qa BLOCK=107

Tiene que llegar a «Autorizada» (11) pasando por `confirmation`, `dynamic-form/25`, `first-payment-date`, `payment-schedule`, `sign-documents` y la firma con OTP. El 2026-11-28 dio la 505355, en 4 min 19 s:
- monto 5.000.000 en `amount` y en `original_amount`;
- T&C y vinculación firmados con valor del crédito 5.537.642 y valor a girar 5.000.000;
- PEP en NO, con la entidad en blanco.

Los documentos firmados están en `user_request_signing_documents` de la solicitud.

**De punta a punta en local** (sucursal `03751a1d`, «Finandina Pruebas», 2309): el mismo comando con `TARGET=local`. El 2026-11-28 dio la 468474 en 11, con 12 pantallas. Antes hubo que correr en local la migración de `lender_campaigns`, que el código de `qa` necesita para el listado.

**Las centrales con la cuenta de Finandina, en local** (con el conmutador; `EXPERIAN_HOST` en el UAT y `MAREIGUA_HOST` en la URL que tenemos, en el `.env` local del backend):
- **Mareigua «real», con Ágil Data sin datos:** pedir `mareigua real` para la cédula (`/api/ext/switch` del panel o `risk-centrals:override`) y `make harness-case TARGET=local LAMBDA=1 CASES='#03751a1d@doc=<cédula>,agildata=empty,amount=5000000'`. El 2026-11-28 (468475):
  - Loki: «Mareigua: using the account of a lender of the branch», credencial 8 de la 149;
  - `macia.wikiplata.com` → 400;
  - la cascada siguió por TusDatos y la 149 salió en el listado.
- **Experian «real», con Ágil Data respondiendo** (así compra sólo Acierta, que es la que tiene cuenta de Finandina): el mismo caso sin `agildata=empty` y con `experian real`. El 2026-11-28 (468476):
  - `credential.source: db`, con client id;
  - el UAT de Experian contestó 200;
  - para una cédula inventada, sin score.

**La confirmación y los documentos en qa, sin corrida** (para una solicitud en curso, estado 9 o 10):
- `GET /api/loans/customer/requests/{id}` del backend de qa: `paymentPlan` tiene que venir en null.
- `GET /api/loans/customer/requests/promissory-note/{id}`: genera la vista previa de la vinculación y los T&C.

## Referencias

- La historia de la tarea (decisiones, mediciones, la auditoría frente a Credifamilia y las reuniones) está en su pila (`make task-context N=107`). La versión larga anterior de este documento está en git.
- `knowledge/finandina-policy` (la política y los documentos de Finandina frente al plan) y `knowledge/lender-response-types` (el riel 4).
- PRs de la reunión del 2026-11-27: legacy-backend#2149 y frontend-monorepo#1590.
- Carpeta de Drive «Finandina» (`17AcO2PoM2U_5MCzpFtvA9bJDbbTwc0th`): política, documentos y mapas de campos. Los archivos de credenciales no se copian.
- Slack `#finandina`. Jira CORE-845 (la tarea) y CRED-519 (la política en el motor).

## Tarea (publicable)

## En una línea
Ofrecer el crédito de libre inversión de Banco Finandina en los comercios aliados, con toda la originación hecha por Creditop bajo la política de Finandina.

## Por qué
Finandina financia tickets altos que hoy no tienen una opción de libre inversión en el agregador. Para que salga, Creditop tiene que validar, decidir y formalizar el crédito con las reglas y las llaves de Finandina, y entregarle la operación para que desembolse.

## Qué cambia
- Finandina aparece como opción de financiamiento en los comercios habilitados.
- La decisión aplica la política de Finandina: edad, ocupación, ingresos, antigüedad, experiencia crediticia, capacidad de pago y montos.
- Las centrales de riesgo se consultan con las cuentas de Finandina.
- El cliente firma el formulario de vinculación, los términos y condiciones y el pagaré, con el valor del crédito igual al total financiado.

## Alcance
No incluye cartera, recaudo ni cobranza, que siguen en Finandina, ni compra de cartera o retanqueos.

## Dónde probar
QA, en el comercio BUSINESS_FINANDINA (sólo ofrece Banco Finandina), por autogestión.

## Cómo validar
Hacer una solicitud de 5.000.000 con un cliente que cumpla la política: elegir Banco Finandina, completar el formulario adicional, elegir la fecha de pago y firmar con el código. La solicitud tiene que quedar autorizada, y los documentos firmados tienen que decir como valor del crédito el total financiado (5.537.642 para 5.000.000) y como valor a girar el monto pedido.

## Criterios de aceptación
- Un cliente que cumple la política ve la oferta de Finandina con monto, plazo y cuota dentro de los límites.
- Un cliente que no la cumple no recibe oferta de Finandina.
- La confirmación muestra sólo la tarjeta de la entidad.
- En las preguntas PEP, los datos de la entidad sólo se piden en la segunda.
- Los documentos firmados salen con los datos del cliente y del crédito completos.

## Dependencias / contraparte
La dirección del servicio de Mareigua de Finandina, y la carga de la configuración en producción.
