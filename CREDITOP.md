# CREDITOP · índice de knowledge/

Qué tema de `knowledge/` contesta cada pregunta, en el orden en que pasa una solicitud. Este archivo **no explica
reglas**: dice dónde están. Cada entrada es un `tema#ancla` que se lee con `make knowledge-read ID=tema#ancla`
(sin `#ancla`, el tema entero) y una línea con lo que contesta. Lo que dice cada tema está verificado contra `main`
de los repos; este índice no.

Si la pregunta no aparece acá, `make knowledge-search Q='…'`. Si tampoco la encuentra, no está escrita: se investiga
en el código de `main` (los dos monolitos) y se suma a knowledge.

## El mapa en una pantalla

- **Quién es quién** (cliente, comercio y sucursal, asesor, entidad, solicitud) y qué sistema hace qué:
  [business-overview](knowledge/business-overview/rules.md).
- **Cómo gana plata Creditop** (SaaS, comisión del agregador y comisión CreditopX; nunca intereses) y quién pone el
  capital de CreditopX (el comercio): [business-overview#como-gana-plata-creditop](knowledge/business-overview/rules.md).
- **Los rieles** (`lenders.response_type`): de quién es la política y por dónde se origina.
  [lender-response-types#la-politica-es-lo-que-separa-a-los-rieles](knowledge/lender-response-types/rules.md)

  | riel | política | se origina | ejemplos |
  |---|---|---|---|
  | 0 | la entidad | en su flujo (referido, UTM) | Addi, PayJoy, Sistecrédito |
  | 1 | la entidad, por API | en su flujo | Welli, Meddipay, Prami |
  | 2 | Creditop (motor de perfiles) | en casa, cartera CreditopX | CreditopX, SmartPay |
  | 3 | Creditop | en casa, cupo rotativo | |
  | 4 | la entidad, aplicada por Creditop | en casa, se entrega a la entidad | Credifamilia, Finandina (qa) |

- **El vocabulario de un recorrido** (canal, tramo común, riel, producto, variaciones, desenlace):
  [origination-paths](knowledge/origination-paths/rules.md).

- **Quién decide en una solicitud**, en cuatro pasos: [origination-paths#quien-decide-en-el-tramo-comun-datos-listado-y-preaprobacion](knowledge/origination-paths/rules.md).
  1. Datos personales: se consultan y guardan las centrales; no se decide nada.
  2. Listado: las reglas duras sólo sacan a los rieles 2 y 3.
  3. Preaprobación: la entidad, o el motor de cupo, aprueba o rechaza.
  4. Plan del riel, al elegir.

### Las palabras que se confunden, en una línea

- **Estado 11 «Autorizada»:** es el éxito de la originación, porque el crédito existe. Los desembolsos se cuentan con `user_requests.disbursed_at`, no con el estado: [user-request-lifecycle#el-catalogo-no-esta-versionado-y-se-lee-por-nombre](knowledge/user-request-lifecycle/rules.md).
- **Los estados se leen por nombre:** los ids nuevos cambian entre ambientes. La tabla de ids de producción está en la misma sección.
- **Cupo, valor a financiar y total financiado:**
  - el cupo (`available`) es cuánto le alcanza al cliente;
  - el valor a financiar es el monto menos la cuota inicial, más costos;
  - el total financiado suma además la garantía que se financia (FGA o aval anticipado).
  - Enlaces: [creditopx-offer-calculation#el-cupo-que-llega-como-available](knowledge/creditopx-offer-calculation/rules.md) y `#valor-a-financiar-fga-y-cuota`.
- **Preaprobación o categoría:**
  - la preaprobación es la respuesta de la entidad o del motor, y no se guarda: cada consulta vuelve a evaluar ([pre-approvals-service#cada-consulta-vuelve-a-la-entidad-no-hay-cache-de-preaprobaciones](knowledge/pre-approvals-service/rules.md));
  - la categoría (o perfil) es la fila de reglas del motor que gana primero ([lender-profile-rules#gana-la-primera-regla-que-se-cumple](knowledge/lender-profile-rules/rules.md)).
- **Tasa M.V. (o N.M.) y E.A.:** mensual y efectiva anual. El plan del riel 4 pasa de una a otra con `(1+TEA)^(1/12) − 1`: [credifamilia-financing#el-plan-de-pagos-tasas-fechas-y-cuotas](knowledge/credifamilia-financing/rules.md).
- **FGA, seguro de garantía y fianza o aval:** son tres garantías distintas (ver «La plata», más abajo).
- **Mock, fixture y real:** fuera de producción contesta **Mimic** (`mimic.creditop.com`), al que se le dicta por cédula. Si el mock contesta un error, el backend sigue en silencio con un fixture (otra persona), así que el flujo «termina bien» con datos que nadie pidió: para simular una central caída va el conmutador de centrales, no un error dictado. [mimic-service#como-elige-legacy-backend-entre-mimic-el-fixture-y-el-proveedor-real](knowledge/mimic-service/rules.md) y F-139 en [traps](knowledge/traps/traps.md).

### Los estados que más se ven

| id | estado | qué significa |
|---|---|---|
| 9 | Formulario de perfil | pasó datos personales; está en el listado |
| 3 | Seleccionó entidad | eligió una entidad |
| 10 | Pendiente de autorización | firmó o está por firmar |
| 11 | Autorizada | crédito creado (éxito) |
| 28 o 30 | Autorizado pendiente desembolso | intermedio; se busca por nombre, porque el id cambia |
| 6 · 8 · 12 · 24 | Negada · Cancelado · Autorización negada · Rechazado por identidad | cerradas sin crédito |

Cuáles cierran y cuáles se pueden retomar: [user-request-lifecycle#que-estados-cierran-una-solicitud](knowledge/user-request-lifecycle/rules.md).

### Las centrales de riesgo, en una línea

- **Ágil Data:** empleo e ingreso por aportes. Es la primera de la cascada.
- **Mareigua:** lo mismo, sólo si Ágil Data no trajo información. El nombre que devuelve puede reemplazar al tipeado: [identity-name-validation#agil-data-y-mareigua-pueden-devolver-una-version-adoptada](knowledge/identity-name-validation/rules.md).
- **TusDatos:** identidad. Las listas restrictivas (AML) sólo frenan con hallazgos «alto»: [identity-validation#las-listas-restrictivas-tusdatos-aml-solo-frenan-con-hallazgos-alto](knowledge/identity-validation/rules.md).
- **Experian:**
  - Acierta trae score y obligaciones; Quanto, el ingreso estimado;
  - cuándo se compra cada uno: [kyc-path-and-experian-trigger#el-disparador-etapa-por-etapa](knowledge/kyc-path-and-experian-trigger/rules.md);
  - con qué cuenta: [lender-credential-sources#credencial-de-central-la-entidad-primero-solo-en-legacy-backend](knowledge/lender-credential-sources/rules.md).
- **ADO:** documento y selfie, después de elegir una entidad que origina en casa: [identity-validation#ado-documento-y-selfie-y-la-re-validacion-solo-con-selfie](knowledge/identity-validation/rules.md).
- **Deceval:** el pagaré desmaterializado: [deceval-promissory-note](knowledge/deceval-promissory-note/rules.md).
- **Probarlas fuera de producción (QA):** qué contesta Mimic, la persona por defecto, qué dictar para recorrer cada rama de la cascada y qué perilla mueve qué criterio del motor: [mimic-service](knowledge/mimic-service/rules.md) (`#la-cascada-vieja-con-mimic-que-dictar-para-recorrer-cada-rama`, `#del-dato-de-la-central-a-la-decision`).
- **Dictarle a mano una central o tumbarla en QA:** el conmutador de centrales (fail, real, mock; por API y por consola): [mimic-service#el-conmutador-de-centrales-prenderlo-mirarlo-y-apagarlo](knowledge/mimic-service/rules.md); qué campos de la respuesta entera lee el backend (pagos y ocupación de Ágil Data, Mareigua, las cuotas agregadas y por cuenta de Experian, Quanto): [mimic-service#dictar-la-respuesta-entera-que-campos-lee-el-backend-de-cada-central](knowledge/mimic-service/rules.md).

## El recorrido de una solicitud, paso a paso

### 1. Entrada: por dónde llega el cliente

- [origination-paths#canal-por-donde-entra-la-solicitud](knowledge/origination-paths/rules.md): asesor, autogestión, ecommerce, QR.
- [onboarding-origin](knowledge/onboarding-origin/rules.md): quién escribe el canal y el backend del usuario.
- Ecommerce:
  - [ecommerce-store-api](knowledge/ecommerce-store-api/rules.md): enlace de pago, estado y cancelación con el token de sucursal.
    Por dónde la llama la tienda (`/legacy-api/ecommerce/…` en el gateway) y en qué se aparta la doc v1.0.2 de Confluence: `#la-tienda-llama-al-gateway-por-legacy-api-y-llega-a-legacy-backend`.
  - [ecommerce-context](knowledge/ecommerce-context/rules.md): el pedido sin cookie, sus tres vínculos con la solicitud, el monto.
  - [ecommerce-platform-connectors](knowledge/ecommerce-platform-connectors/rules.md): VTEX (y lo de Shopify).
- Códigos y caja:
  - [client-code-redemption](knowledge/client-code-redemption/rules.md): el código de preaprobado.
  - [purchase-code-lifecycle](knowledge/purchase-code-lifecycle/rules.md): el PIN de compra y la conciliación.
  - [merchant-cashier-transactions](knowledge/merchant-cashier-transactions/rules.md): la API de caja del comercio.
    El contrato de Cencosud (Confluence) y sus puntos abiertos: `#el-contrato-de-cencosud-pide-el-proceso-de-la-entidad-antes-del-codigo`;
    lo que `main` todavía no cumple: `#donde-main-se-aparta-del-contrato-de-cencosud`.
- [creditop-mobile](knowledge/creditop-mobile/rules.md): la app del cliente final.

### 2. OTP y datos personales

- [otp-source-and-bypass#el-otp-de-onboarding](knowledge/otp-source-and-bypass/rules.md), y `#el-bypass-de-qa`.
- [returning-client-personal-info](knowledge/returning-client-personal-info/rules.md): usuario temporal o consolidado, qué se puede corregir.
- [country-context](knowledge/country-context/rules.md): país, documentos, largo del celular.

### 3. Centrales de riesgo, antes del listado (todavía no se decide nada)

- [origination-paths#quien-decide-en-el-tramo-comun-datos-listado-y-preaprobacion](knowledge/origination-paths/rules.md): el resumen de quién decide qué.
- [kyc-pipeline](knowledge/kyc-pipeline/rules.md): cascada en legacy-backend o pipeline de customer-profiling-service, por comercio.
  - nombre que no coincide o documento que TusDatos no encuentra: 3 correcciones en 2 horas y el perdón `kyc_document_not_found_bypass`: [kyc-pipeline#las-correcciones-dentro-de-la-corrida](knowledge/kyc-pipeline/rules.md).
- [kyc-path-and-experian-trigger](knowledge/kyc-path-and-experian-trigger/rules.md): el grafo por sucursal, el dato vigente y **cuándo se consulta Experian** (`#el-disparador-etapa-por-etapa`, `#frecuencia-uno-de-cada-n`).
- [identity-name-validation](knowledge/identity-name-validation/rules.md): Ágil Data, Mareigua y TusDatos comparando nombres.
- [abaco-requirements](knowledge/abaco-requirements/rules.md): ingresos gig (Rappi, Didi) y el salto de buró.
- [mimic-service#del-dato-de-la-central-a-la-decision](knowledge/mimic-service/rules.md): Ágil Data reescribe las respuestas 29, 87 y 160 (las que leen las reglas duras y el disparador de Experian), y qué dato de Experian mueve cada criterio de un perfil.
- [lender-credential-sources](knowledge/lender-credential-sources/rules.md): con qué cuenta se consulta cada central.
  - si la credencial de una entidad va al comercio o a cada punto de venta (`integration_scope`, `requires_credential`): [lender-credential-sources#el-alcance-de-integracion-donde-se-escribe-una-credencial-nueva](knowledge/lender-credential-sources/rules.md).
  - `#credencial-de-central-la-entidad-primero-solo-en-legacy-backend`: Experian y Mareigua usan la cuenta de una entidad de la sucursal. Cada producto de Experian es una central con sus credenciales: con cuenta sólo de Acierta, Acierta+Quanto sale con la de Creditop.
- **De dónde sale el ingreso:**
  - Ágil Data → Mareigua → Quanto, más Ábaco; si da 0, lo declarado (campo 87): [lender-profile-rules#la-continuidad-laboral-va-por-escalones](knowledge/lender-profile-rules/rules.md).
  - La compra forzada de Experian en legacy-backend es siempre Acierta (sin Quanto), traigan o no ingreso Ágil Data y Mareigua: [kyc-pipeline#que-cambia-en-el-wizard-segun-el-camino](knowledge/kyc-pipeline/rules.md).
  - Una entidad con `income_sources` (Finandina: `agildata|mareigua`) ignora Quanto y lo declarado, y sin esas dos niega la categoría: misma sección de lender-profile-rules.

### 4. El listado de entidades

- [lender-listing](knowledge/lender-listing/rules.md): las puertas del listado y el monto.
  - `#las-reglas-duras-solo-sacan-del-listado-a-algunas-entidades`: las reglas duras sacan a los rieles 2 y 3, no al 4.
- [client-profiling](knowledge/client-profiling/rules.md): la probabilidad de cada entidad (demográfica, matriz, ML) y la aprobación manual.
- [lender-integrations#probabilidad-oculta-por-convenio-o-por-comercio](knowledge/lender-integrations/rules.md).

### 5. La decisión: preaprobación o motor

- **Cualquier riel con tarjeta que espera:** [pre-approvals-service](knowledge/pre-approvals-service/rules.md).
  - [pre-approvals-service#sin-credencial-la-entidad-falla-antes-de-llamarla](knowledge/pre-approvals-service/rules.md): de dónde salen las credenciales de cada entidad y qué pasa sin una (404 `LCS004`, `missing_credentials`).
  - `#cada-consulta-vuelve-a-la-entidad-no-hay-cache-de-preaprobaciones`.
  - `#lo-que-hace-el-asistente-con-cada-respuesta-el-estado-de-la-tarjeta`: approved, rejected, processing, policy_blocked…
- **Rieles 2 y 3, el motor de perfiles:**
  - [lender-profile-rules](knowledge/lender-profile-rules/rules.md): gana la primera regla, de la capacidad al cupo, continuidad, lo que niega antes de los perfiles.
  - [creditopx-quota](knowledge/creditopx-quota/rules.md): el cupo mensual por perfil y el mandato.
  - [field-scoring-policy](knowledge/field-scoring-policy/rules.md): la categoría por puntaje cuando ninguna regla aprueba.
  - [creditopx-setup-diagnosis](knowledge/creditopx-setup-diagnosis/rules.md): **por qué una entidad CreditopX no salió, salió sin cupo o no deja autorizar**.
  - [creditopx-revolving-credit](knowledge/creditopx-revolving-credit/rules.md): el riel 3.
  - [creditopx-policy-decision](knowledge/creditopx-policy-decision/rules.md): **qué evaluó la política para el cupo**, en cada momento, y la pestaña Perfilamiento que lo muestra.
- **Riel 1 y entidades integradas:** [lender-integrations](knowledge/lender-integrations/rules.md): Prami, Welli, Meddipay, Sistecrédito, Bancolombia BNPL, Crédito 365, UMA; lo que Bancolombia recibe fuera de producción: [lender-integrations#bancolombia-fuera-de-produccion-cedula-y-seguimiento-fijos](knowledge/lender-integrations/rules.md).
- **Riel 4:** [lender-response-types#tipo-4-politica-de-la-entidad-rieles-de-creditop](knowledge/lender-response-types/rules.md).
- **Contratos estándar propuestos en Confluence** (integración directa, originación delegada, API para comercios), sin implementar: [lender-response-types#los-contratos-estandar-que-creditop-propone-todavia-no-estan-en-main](knowledge/lender-response-types/rules.md).

### 6. Elegir la entidad: oferta, cuota inicial y plan

- [creditopx-offer-calculation](knowledge/creditopx-offer-calculation/rules.md): cupo, cuota inicial, FGA, valor a financiar y plazos de la tarjeta.
  - `#fga-seguro-de-garantia-y-fianza-tres-garantias-que-no-son-lo-mismo`.
- [lender-response-types#el-plan-del-riel-4-una-ruta-por-pantalla-y-un-solo-calculo](knowledge/lender-response-types/rules.md).
- [renting-plans](knowledge/renting-plans/rules.md) y [motai-renting](knowledge/motai-renting/rules.md): renting y RTO.

### La plata: cómo calcula Creditop cuotas, garantías y costos

Montos en pesos colombianos. Cada línea es el comportamiento; el detalle y las fuentes, en el enlace.

- **Cuota:** cuota francesa (PMT) sobre lo financiado, más los cargos fijos de cada cuota.
  - CreditopX: tasa `rate/100` (quincenal, `rate/200`), base = (monto − cuota inicial + costos) + FGA: [creditopx-offer-calculation#valor-a-financiar-fga-y-cuota](knowledge/creditopx-offer-calculation/rules.md).
  - Riel 4: la M.V. del preaprobado o la TEA llevada a mensual; la última cuota cierra el saldo en cero: [credifamilia-financing#el-plan-de-pagos-tasas-fechas-y-cuotas](knowledge/credifamilia-financing/rules.md).
- **Tres garantías distintas:** [creditopx-offer-calculation#fga-seguro-de-garantia-y-fianza-tres-garantias-que-no-son-lo-mismo](knowledge/creditopx-offer-calculation/rules.md).
  - **FGA** (CreditopX): subtotal × FGA% × (1 + IVA), y vive **dentro del capital**.
  - **Seguro de garantía** (CreditopX): un cargo fijo por mes, con su propio saldo.
  - **Fianza o aval** (riel 4): monto × %, más IVA del 19 %, más 4x1000 sobre los dos si el perfil lo cobra. Anticipada, se suma a lo financiado; vencida, se reparte en las cuotas: [lender-response-types#el-plan-del-riel-4-una-ruta-por-pantalla-y-un-solo-calculo](knowledge/lender-response-types/rules.md).
- **Seguro de vida:** fijo en cada cuota. En el riel 4, sobre todo lo financiado (aval incluido). En el plan CreditopX, sobre `original_amount`; en su tarjeta, sobre la base con FGA.
- **La tarjeta y el plan de CreditopX no dan la misma cuota** si aplica alguno de estos: IVA del FGA fijo en 19 % en el plan, factor de plazo, seguro sobre `original_amount`, tasa semanal o cuotas congeladas: [creditopx-offer-calculation#el-backend-repite-la-regla-con-iva-fijo](knowledge/creditopx-offer-calculation/rules.md).
- **Primera cuota (riel 4):**
  - el día de pago del mes siguiente; si quedan menos de 30 días calendario, un mes más;
  - los días que pasan de 30 se cobran con tasa diaria en la cuota 1 (en `qa` la entidad elige primera o última; Finandina, la última): [credifamilia-financing#el-plan-de-pagos-tasas-fechas-y-cuotas](knowledge/credifamilia-financing/rules.md) y [finandina-policy#la-fianza-el-seguro-y-la-cuota-los-documentos-de-finandina-contra-el-plan](knowledge/finandina-policy/rules.md).
- **Cuota inicial mínima:** el mayor entre lo que el monto pasa del cupo y el % de política sobre el monto con costos: [creditopx-offer-calculation#la-cuota-inicial-minima-es-el-mayor-de-dos-pisos](knowledge/creditopx-offer-calculation/rules.md).
  - ⚠ **El campo «Cuota inicial» del listado** exige la mínima MÁS ALTA de todas las tarjetas, no la de la elegida, y con menos corta la elección (`INVALID_INITIAL_FEE`): [creditopx-offer-calculation#el-campo-del-listado-pide-el-minimo-mas-alto-de-todas-las-entidades](knowledge/creditopx-offer-calculation/rules.md).
- **De la capacidad al cupo:**
  - la cuota que aguanta el cliente, llevada a monto con la anualidad del plazo máximo, o N veces la capacidad si la categoría tiene multiplicador;
  - después se topa con el cupo del perfil, la línea y el tope del mes;
  - Finandina tiene su propia fórmula: [lender-profile-rules#de-la-capacidad-mensual-al-cupo](knowledge/lender-profile-rules/rules.md).
- **Pago de una cuota (CreditopX):**
  - en cascada: gasto de cobranza → interés de mora → interés corriente → seguro de vida → seguro de garantía → capital;
  - el FGA no tiene paso propio: sale en proporción del capital: [creditopx-payment-application#el-pago-minimo-va-en-cascada](knowledge/creditopx-payment-application/rules.md).
- **Cada noche (CreditopX):** el corte suma la cuota y acumula el mínimo sin pagar; el interés se causa por día: [creditopx-portfolio-servicing#la-causacion-por-dentro-corte-interes-del-dia-y-mora](knowledge/creditopx-portfolio-servicing/rules.md).

### 7. Formulario dinámico

- [origination-paths#campos-que-pide-el-formulario-en-cada-comercio](knowledge/origination-paths/rules.md).
- [dynamic-form-schema](knowledge/dynamic-form-schema/rules.md): esquema, caché y respuestas en form-service.
- [country-geography](knowledge/country-geography/rules.md): país, zona y ciudad.

### 8. Validación de identidad (después de elegir una entidad que origina en casa)

- [identity-validation](knowledge/identity-validation/rules.md): qué proveedor y en qué orden.
  - ADO: `#ado-documento-y-selfie-y-la-re-validacion-solo-con-selfie` y `#ado-paso-a-paso-enroll-callback-y-estado`.
  - `#la-validacion-manual-quien-la-escribe-y-que-la-frena`: ⚠ el admin manda un WhatsApp real.
  - `#las-listas-restrictivas-tusdatos-aml-solo-frenan-con-hallazgos-alto`.
- [credifamilia-origination#crosscore-con-jumio-y-los-pasos-de-evidente](knowledge/credifamilia-origination/rules.md).

### 9. Firma, pagaré y equipo

- [origination-paths#la-firma-en-casa-que-documentos-se-muestran-y-se-firman](knowledge/origination-paths/rules.md).
- [signing-document-generation](knowledge/signing-document-generation/rules.md): cómo se hace cada PDF de firma, **Blade o pdf-mapper**, quién elige el motor y de dónde salen los datos · [signing-document-generation#que-llena-el-builder-generico-y-que-no](knowledge/signing-document-generation/rules.md) (por qué un campo del formulario o un monto sale vacío en el documento).
- [deceval-promissory-note](knowledge/deceval-promissory-note/rules.md): el pagaré desmaterializado.
  - ⚠ `#la-credencial-del-depositante`: la búsqueda puede traer la credencial de otra central.
- [otp-source-and-bypass#el-otp-del-pagare-se-genera-en-el-servicio-de-otp](knowledge/otp-source-and-bypass/rules.md).
- [cosigner-signature](knowledge/cosigner-signature/rules.md): la firma y el cierre del codeudor.
- [device-imei-validation](knowledge/device-imei-validation/rules.md): el IMEI y su desembolso (sin auth ni chequeo de estado).

### 10. Autorización y formalización: el estado 11

- [origination-paths#la-autorizacion-del-otp-de-la-firma-al-estado-11](knowledge/origination-paths/rules.md): guardas, transacción, formalización y efectos.
- [user-request-lifecycle](knowledge/user-request-lifecycle/rules.md): los estados (se leen por nombre), qué cierra una solicitud.
  - `#al-autorizar-se-cancelan-las-solicitudes-hermanas-creditopx`.
  - `#con-originacion-delegada-11-se-confirma-antes-de-radicar`: el riel 4 entrega después del commit.
- [creditopx-payment-application#cuota-inicial](knowledge/creditopx-payment-application/rules.md).
- [vouchers#el-voucher-de-compra-cuando-sale](knowledge/vouchers/rules.md): el comprobante que sale al quedar en 11 y que el comercio mira para entregar.

### 11. Después del 11

- [origination-paths#despues-del-11-quien-administra-el-credito](knowledge/origination-paths/rules.md).
- **Cartera CreditopX:**
  - [creditopx-portfolio-servicing](knowledge/creditopx-portfolio-servicing/rules.md): la noche, la causación, la mora y la cobranza, las acciones del admin.
  - [creditopx-payment-application](knowledge/creditopx-payment-application/rules.md): la cascada del pago y Wompi.
  - [creditopx-payment-application#el-comercio-registra-el-pago-en-su-caja](knowledge/creditopx-payment-application/rules.md): el pago en la caja del comercio, «Registrar pago» del portal, y quién lo ve (`enable_collection`, el permiso, la lista de comercios sin pagos de comerciales); qué queda registrado (`'Cajas'`, la sucursal del crédito y la de quien lo recibe) y que ningún código lo liquida con el comercio.
  - [vouchers#el-voucher-de-pago-cuando-sale](knowledge/vouchers/rules.md): el comprobante de cada cuota pagada, y las reglas para generarlo a mano.
  - [creditopx-portfolio-servicing#cartera-por-riesgo-el-reporte-del-admin](knowledge/creditopx-portfolio-servicing/rules.md): las franjas de mora y la «castigada» del reporte.
  - [creditopx-portfolio-servicing#las-columnas-de-la-fianza-y-el-desborde-que-cortaba-la-noche](knowledge/creditopx-portfolio-servicing/rules.md): el `double(8,2)` de la fianza y la ampliación que le falta a legacy-application.
  - [creditopx-revolving-credit#pagar-y-liberar](knowledge/creditopx-revolving-credit/rules.md).
  - [creditopx-credit-states](knowledge/creditopx-credit-states/rules.md): **los estados del crédito** (al día, mora, Insolvencia, Fallecido, Fraude, Incapacidad y sus recuperaciones, cancelado): quién los cambia y qué cambian en pagos, cobranza, cupo y pantallas.
- **Cobranza y avisos:** [weekly-collection-reminders](knowledge/weekly-collection-reminders/rules.md) y [whatsapp-campaigns](knowledge/whatsapp-campaigns/rules.md).
- **Cambiar fecha de pago o plazo por WhatsApp (el bot de soporte):** [support-bot-api](knowledge/support-bot-api/rules.md): las rutas `/api/support/*` del módulo SupportBot, el token compartido, la sesión por número con su OTP por SMS, qué créditos se pueden gestionar (sólo CreditopX) y los motivos de rechazo; el asesor que pide y el cliente que autoriza en [support-bot-api#el-recorrido-del-asesor](knowledge/support-bot-api/rules.md).
- **Equipos IMEI en mora:** [device-locking](knowledge/device-locking/rules.md).
- **La plataforma de bloqueo debajo de todo lo anterior** (legacy → merchant-gateways → Trustonic): [device-lock-platform](knowledge/device-lock-platform/rules.md): la tenant por comercio, las operaciones, los estados, los errores; cuándo se llama cada operación en [device-lock-platform#cuando-se-llama-cada-operacion-en-la-vida-del-credito](knowledge/device-lock-platform/rules.md) (compra, scheduler diario, admin) y en qué estados no se puede liberar en [device-lock-platform#lo-que-no-tiene-vuelta-atras](knowledge/device-lock-platform/rules.md).
  - ⚠ `#lo-que-no-tiene-vuelta-atras`: liberar saca al equipo de la tenant.
  - ⚠ `#un-servicio-por-cuenta-de-aws`: dev, qa y lab comparten un solo gateway.

## Por entidad

| entidad | dónde |
|---|---|
| Credifamilia (riel 4) | [credifamilia-origination](knowledge/credifamilia-origination/rules.md) (preaprobación, identidad, radicación SOAP) · [credifamilia-financing](knowledge/credifamilia-financing/rules.md) (fianza y plan) · [origination-paths#el-riel-4-paso-a-paso-que-es-del-riel-y-que-es-de-credifamilia](knowledge/origination-paths/rules.md) |
| Finandina | [finandina-policy](knowledge/finandina-policy/rules.md) (la política en el motor) · [finandina-policy#el-orden-en-que-decide](knowledge/finandina-policy/rules.md) (el crédito activo no la frena; de dónde salen la ocupación y la edad) · [finandina-policy#experiencia-crediticia-y-zonas](knowledge/finandina-policy/rules.md) (la ciudad sólo en la etapa extendida; la firma no la vuelve a mirar) · [finandina-policy#la-fianza-el-seguro-y-la-cuota-los-documentos-de-finandina-contra-el-plan](knowledge/finandina-policy/rules.md) (aval, seguro y días de más: sus T&C contra el plan) · [finandina-policy#los-documentos-de-firma-finandinapayloadbuilder-y-su-formulario](knowledge/finandina-policy/rules.md) (qué llena su builder en la vinculación y los T&C, y el formulario con PEP y pensionado) · [finandina-policy#lo-que-el-contrato-pide-y-el-codigo-no-tiene](knowledge/finandina-policy/rules.md) (lo del contrato que no está en código: tope diario, topes de consultas, XML, conciliación, 60 días) · [lender-profile-rules#de-la-capacidad-mensual-al-cupo](knowledge/lender-profile-rules/rules.md) (capacidad) |
| SmartPay (República Dominicana, IMEI) | [smartpay](knowledge/smartpay/rules.md) · [device-imei-validation](knowledge/device-imei-validation/rules.md) · [device-locking](knowledge/device-locking/rules.md) · [device-lock-platform](knowledge/device-lock-platform/rules.md) |
| Motai (renting y RTO) | [motai-renting](knowledge/motai-renting/rules.md) · [renting-plans](knowledge/renting-plans/rules.md) |
| Alta Fleet (RTO de motos) | [alta-fleet](knowledge/alta-fleet/rules.md) · [alta-fleet#la-firma-nueve-documentos-y-el-pagare-por-deceval](knowledge/alta-fleet/rules.md) (firma y pagaré) · `#netco-queda-configurado-pero-apagado` · `#la-aprobacion-manual-el-link-de-3-horas-y-la-edad-de-30-dias` · `#el-calendario-martes-con-corte-el-lunes` · `#el-prd-frente-a-main` |
| Nequi (cobro de contado) | [nequi-payments](knowledge/nequi-payments/rules.md) · [nequi-payments#la-via-sale-del-contexto-push-en-autogestion-qr-con-asesor](knowledge/nequi-payments/rules.md) (push o QR) · `#el-comercio-en-cada-cobro-commercename-y-las-referencias` · `#estados-del-pago-cancelar-y-reversar` · `#el-barrido-de-vencidos-existe-pero-no-esta-agendado` · `#lo-que-pide-el-prd-de-confluence-y-donde-main-se-aparta` |
| Cuotéalo de BCP (Perú) | [bcp-cuotealo](knowledge/bcp-cuotealo/rules.md) · [bcp-cuotealo#un-checkout-por-redirect-no-una-api](knowledge/bcp-cuotealo/rules.md) · `#el-sobre-de-ida-moneda-comercio-cifrado-y-urls-de-vuelta` · `#la-vuelta-el-canal-manda-y-solo-approve-aprueba` · `#el-prd-de-confluence-que-preguntas-cerro-el-codigo-y-donde-se-aparta` |
| Flamingo (piloto) | [pre-approvals-service#flamingo-el-adaptador-del-piloto-sin-tienda-real-ni-webhook](knowledge/pre-approvals-service/rules.md) |
| Pullman | [kyc-path-and-experian-trigger#pullman-y-dfs-un-override-en-el-servicio](knowledge/kyc-path-and-experian-trigger/rules.md) · [creditopx-payment-application#pago-en-caja-de-pullman](knowledge/creditopx-payment-application/rules.md) |
| Welli, Prami, Meddipay, Sistecrédito, Bancolombia BNPL, Crédito 365, UMA | [lender-integrations](knowledge/lender-integrations/rules.md) |

## Configurar y administrar

- **Alta de comercios y convenios:**
  - [merchant-onboarding](knowledge/merchant-onboarding/rules.md): alta y baja de comercios.
  - [merchant-lender-agreement](knowledge/merchant-lender-agreement/rules.md): el convenio comercio–entidad y su habilitación por sucursal.
  - [backoffice-merchants](knowledge/backoffice-merchants/rules.md): el comercio en el backoffice nuevo.
    - `#el-alta-va-a-merchant-api`: crear un comercio y lo que queda por configurar; el alta prende tres flags y el resto nace apagado (F-252).
    - `#el-asesor-de-prueba-y-los-usuarios-del-comercio`: el asesor `c<hash>-fake` y su «Clave nueva», y el alta de usuarios corporativos (sin Cognito).
- **Alta de una entidad CreditopX:** [creditopx-setup-diagnosis#alta-plantilla-copias-y-perfiles](knowledge/creditopx-setup-diagnosis/rules.md).
- **Credenciales de entidades y centrales:** [lender-credential-sources](knowledge/lender-credential-sources/rules.md).
- **Personas y permisos:**
  - [user-roles](knowledge/user-roles/rules.md): los perfiles y qué puede cada uno.
  - [advisor-accounts](knowledge/advisor-accounts/rules.md): el asesor, su alta, su baja y el token de su celular.
  - [admin-panel](knowledge/admin-panel/rules.md): el admin de legacy-application.
- **Lo que la base hace sola y quién cambió qué:** [database-triggers](knowledge/database-triggers/rules.md): los triggers que no están en las migraciones (viven en `creditop-db-toolkit`).
  - `#quien-hizo-el-cambio`: leer `comercios_audit`, `entidades_audit`, `solicitudes_audit` y `users_audit`, y por qué `DB` no prueba un acceso a mano.
  - `#los-triggers-de-negocio`: `disbursed_at`, la entidad que desembolsó, el hash de la sucursal, `is_test`.
  - `#que-esta-vivo-en-un-ambiente`: dev y prod no tienen los mismos (F-251).
- **Seguridad: qué le llega al backend desde internet y en quién confía:** [api-exposure](knowledge/api-exposure/rules.md).
  - `#los-dos-gateways-y-lo-que-publican`: las rutas publicadas una por una; lo que no está (desembolso IMEI, bloqueo manual, admin) sólo se alcanza por dentro de la VPC.
  - `#dentro-de-la-vpc-el-backend-confia-en-quien-llama`: `auth.cognito` lee `x-user-id` sin validar token; las rutas de servicio sin credencial.
  - `#la-propiedad-del-credito`: `VerifyCreditOwnership`, el 404 igual para ajeno e inexistente, la sombra de `actor_unresolved`.
  - `#los-limites-por-numero-y-por-cliente-no-por-origen`: el tope del OTP por número (abierto si Redis cae) y que no hay límite por origen («SMS pumping»).
- **Infraestructura:** [infrastructure-changes](knowledge/infrastructure-changes/rules.md): cómo se propone y aplica un cambio, rutas del API Gateway.
  - `#mergear-un-pr-a-la-vez-con-la-rama-al-dia`: **un PR a la vez** (el siguiente, cuando el anterior está mergeado), la rama al día y la re-aprobación tras cada push; un servicio con secreto nuevo son dos PRs.
  - `#un-pr-toca-un-solo-ambiente-primero-development-despues-prod`: development, internal y prod nunca en el mismo PR.
  - `#las-herramientas-internas-solo-responden-a-la-vpn`: `internal-tools` es público pero filtra por IP (la VPN); lo que llama desde development necesita su NAT en la lista.
  - `#el-backoffice-de-development-vive-en-la-rama-lab`: por qué el backoffice de dev (front, gateway y legacy-backend) pega a `leg-lab` y no a `qa`.

## Fuera de los temas

- **¿Ya nos pasó?** [knowledge/traps/traps.md](knowledge/traps/traps.md): las trampas `F-xx`, se entra por el índice de síntomas.
  - Las que confunden la lectura de un resultado:
    - **F-162:** una regla de grupo clasifica y no excluye a los tipos 0, 1 y 4; al 2 lo saca, y al 3 sin cupo aprobado también.
    - **F-139:** el mock cae al fixture sin avisar.
    - **F-176:** el runner dice «0 cerraron» y la base igual se escribió.
    - **F-187:** el target por defecto es `dev`, no `local`.
- **Los ambientes** (local, dev, qa, staging, prod), en el [harness](harness/CLAUDE.md), sección «Qué es real en cada target»:
  - qué rama sirve cada uno y qué es real y qué es mock;
  - dev, qa y staging comparten la base, no el backend: una solicitud de qa se ve desde dev, pero la atiende otro código.
- **El porqué del negocio, según Jira** (intenciones, no código): [knowledge/business-context.md](knowledge/business-context.md).
- **Qué se quiere y qué se decidió** (cosas dichas, no medidas): [knowledge/meetings/weekly-ct.md](knowledge/meetings/weekly-ct.md).

## Cómo se mantiene

Un tema nuevo, renombrado o con secciones nuevas se suma acá en el mismo commit, en el paso donde ocurre.
`make knowledge-index` comprueba que cada `tema#ancla` de este archivo exista y lista los temas que no aparecen.
