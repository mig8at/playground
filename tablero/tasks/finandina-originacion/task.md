---
id: 107
title: "Finandina: originación completa en Creditop"
stage: evaluation
created: "2026-10-28T10:38:26-05:00"
knowledge: [lender-response-types, lender-credential-sources, lender-listing, field-scoring-policy, creditopx-quota, kyc-pipeline, identity-name-validation, credifamilia-origination, client-profiling, deceval-promissory-note, finandina-policy, signing-document-generation]
jira: [CORE-845, CRED-519, CORE-1344, CORE-1076]
jira_title: "Finandina: originación completa en Creditop"
ramas: legacy-backend:finandina-originacion, CORE-845
chat: ['#finandina', duncan.estrada]
---

## Pendientes

El plan va por fases, y cada requisito está trazado a su documento en
`artifacts/finandina-matriz-requisitos.md`. La política de Finandina ya la construyó Abel en CRED-519 (en `main`
desde el 2026-11-12, pensada para el tipo 2). Desde el 2026-11-17 Miguel sigue CRED-519 y Abel audita. Abel
decidió que Finandina va por el riel 4 y dejó a Miguel cómo se hace. Las fases 1 y 2 se pueden hacer sin esperar
a producto; de la 3 en adelante dependen de las respuestas de la fase 0.

### Lo que falta (al 2026-12-01)

**Dónde está cada cosa (medido el 2026-12-01).**

- **Código:** todo en **qa y en producción**. El despliegue del 30 de noviembre (qa → main) subió legacy-backend
  `v0.6.72` y frontend `v1.11.21`. Adentro están los 10 PR de legacy-backend (#1922, #2054, #2100, #2101, #2102, #2115,
  #2149 y el conmutador #2142-#2144) y los 6 del front (#1537, #1562-#1565, #1590). Las tres migraciones (días de más
  en la última cuota, `risk_central_overrides` y `shows_confirmation_detail`) ya corrieron en producción.
- **Configuración:** sólo en qa. En producción la 149 existe, pero:
  - sigue en `response_type = 1`;
  - no tiene perfil del riel 4, credenciales de Experian ni Mareigua, categorías, ciudades ni sucursales;
  - su línea es otra: de 1.000.000 a 20.000.000, con plazos 3, 6, 12, 18, 24, 36, 48 y 60.

  Es el alta en producción, de abajo.

En qa Finandina funciona de punta a punta, con los ajustes de la reunión del 2026-11-27 adentro. Duncan la probó el
2026-12-01 (reporte en `artifacts/duncan-qa-2026-12-01/`): cerró en 11 con mocks (505440) y con Experian real
(505445, puntaje 870 con la credencial 15). `main` no se audita: Laura u Oscar cargan qa → main. Lo único abierto:

- [x] Selector de plazos (riel 4, también Credifamilia): llegan los 31 plazos (6 a 36) en la fila que se desliza de
  lado (así está en el diseño), pero la pantalla arranca en el primero (6) aunque en el listado se eligiera 36 (Duncan,
  505445). **Decisión de Miguel (2026-12-01): por ahora no se corrige.** En los comercios el asesor elige cualquier
  plazo en el listado y el plazo real se acuerda con el cliente en esta pantalla. El arreglo mínimo (arranca en el plazo del listado,
  `user_request.fee_number`, y abre la fila mostrándolo) nunca se subió y su rama se borró el 2026-12-11 por no ser
  urgente; el commit queda en `refs/prune-backup/fix/CORE-845-payment-schedule-all-terms` de frontend-monorepo.
- [x] Que Duncan corra la lista de `artifacts/duncan-finandina-pruebas-pendientes.md` y reporte por caso: corrió en
  qa toda la lista, de A1 a F5, coordinada en el grupo `#finandina` del chat. El reporte con capturas está en
  CORE-1344 (2026-12-14). Las centrales reales costaron dos consultas, las dos con el visto bueno de Miguel:
  - E3: Experian real con una cédula inventada, rechazada por reporte incompleto (505827);
  - E5: Mareigua real con la cédula de Duncan, aprobada con el ingreso de Mareigua (505842).

  Al cierre no queda ninguna central prendida en qa.
- [ ] Decidir los tres hallazgos de CORE-1344. Termina con cada uno decidido: se arregla (con su PR a `qa`) o se
  deja así a propósito. Depende de: Miguel y producto.
  - **A6:** «Confirma tu plazo» arranca en el primer plazo y no en el que se eligió en el listado. Ya está decidido
    no corregirlo por ahora (la casilla del selector de plazos, arriba).
  - **F4:** la confirmación sólo muestra la entidad y el monto, que es `shows_confirmation_detail = 0`, pedido por
    Finandina el 2026-11-27.
  - **C1:** la regla de crédito activo cuenta sólo créditos del tipo 2 en los estados 1, 9, 11 y 12, así que no
    frena a un cliente con un crédito de Finandina (riel 4) en estado 8.

- [x] Experian: Finandina entregó las credenciales REST (OAuth) y están vinculadas en qa (credencial 15, «Experian - Acierta»: client id y secret, usuario, clave y shortcode). La corrida del 2026-11-28 consultó con ella; en local el UAT de Experian contestó con esa cuenta (score 776, 2026-11-27).
- [x] Mareigua: la cuenta NUEVA de Finandina (llavero «Finandina · Mareigua») está en la credencial 14 (qa), la 8 (local) y `connectors/.env.finandina` (2026-12-14). La URL nunca faltó: el 400 era la cuenta vieja. En qa, con Mareigua real y la cédula de Miguel (505727), token y consulta dan 200 y Finandina aprueba con `verified_income: true`. En producción la cuenta va con el alta de la 149 (abajo).
- [ ] Preguntar a Finandina si su cuenta REST de Experian puede comprar **Acierta+Quanto**, no sólo Acierta. Para el backend son dos centrales con credenciales separadas, y la 149 sólo tiene «Experian - Acierta» (la 15). Cuando Ágil Data y Mareigua no traen ingreso, el paso laboral compra Acierta+Quanto. Sin credencial de la entidad para esa central, sale con la de Creditop (`Experian::getCredentials` cae a config: «credential.source: config» en local, 468471). Quanto es la estimación de ingreso de Experian, la tercera fuente del ingreso general (Ágil Data → Mareigua → Quanto → campo 87, `MonthlyIncomeResolver`). **Corrección (2026-11-28):** para Finandina Quanto **no cuenta**. Sus categorías declaran `income_sources = agildata|mareigua` (`FinandinaPolicy::INCOME_SOURCES` sólo admite esas dos), y sin ingreso de alguna de ellas el criterio `verified_income` niega la categoría (`LenderUserCategoryService::evaluateEligibility`). Lo mismo para la capacidad (`DebtCapacityReviewService`) y el ingreso de los documentos. La pregunta a Finandina es entonces de negocio: si aceptan Quanto como fuente de ingreso. Si dicen que sí, hay que cambiar el código (sumar `quanto` a las fuentes) y que su cuenta de Experian lo traiga. Mientras tanto, sin Ágil Data ni Mareigua (hoy Mareigua no responde por la URL) el cliente no recibe oferta de Finandina. Depende de: Finandina.
  **Medido el 2026-11-28 en el UAT con la cuenta REST de Finandina, las 50 cédulas de `BASE_DEMO_CASUISTICAS_CC_50.xlsx`:**
  - 0 de 50 traen Quanto (`productValueList` vacío, ningún `productCode 62`);
  - las 50 traen un solo modelo de score, `DF`, aunque el Excel les da Advance Score y Advance Score 1.1;
  - el resto del reporte llega completo.

  El pedido es el mismo que hace el backend para Acierta y para Acierta+Quanto (`ProductId 64`, `codigos TOM-001`): lo que trae lo decide la cuenta. Todo indica que la cuenta de Finandina está configurada sólo con Acierta. No se pudo comparar con una cuenta de Creditop en el UAT, así que la pregunta a Finandina queda así: si su producto incluye Quanto (y Advance 1.1, que su política pide para el corte 646).
- [ ] Alta en producción (el código y las migraciones ya están): la 149 en riel 4 con su perfil como el de qa (`shows_confirmation_detail = 0`, `shows_bond_detail = 1`, `shows_interest_detail = 1`, días de más en la última cuota), su línea como la de qa (3.000.000 a 15.000.000, plazos 6 a 36), categorías, ciudades, credenciales de Experian y Mareigua (la de Mareigua, la cuenta nueva del llavero «Finandina · Mareigua»), plantillas del pdf-mapper, catálogo de firma, el formulario adicional con la PEP A sin campos, y las sucursales y convenios. Al 2026-12-17 sigue sin cargar: la 149 está en riel 1, sin perfil, comercios ni solicitudes (ver la pila). Depende de: Oscar o Laura.

Lo que sigue abajo es el plan por fases de antes de la reunión; lo que quede abierto ahí y no esté en esta lista no
bloquea el cierre en qa.

### Lo que cierra la tarea en qa (lo nuestro, para el 2026-11-26)

**Decisión.** Miguel, 2026-11-25: la tarea se da por terminada cuando lo nuestro quede listo en qa. El pagaré en
Deceval (Hans, CRED-463) y el paso a producción van al final y no son parte de este cierre.

**Decisión.** Santi, 2026-11-26: por ahora Finandina firma con el OTP de Creditop (pagaré tradicional,
`promissory_type_id` 1, como ya está en qa y prod) para mostrar el flujo de punta a punta. Deceval se conecta si
llega la integración. El pagaré genérico, con CREDITOP COLOMBIA S.A.S como acreedor, se queda así: no es la versión
final y no se hace plantilla propia de la 149.

- [ ] Ajustes de la reunión con Finandina del 2026-11-27, validados en local; termina con los PR a `qa` abiertos y probados allá:
  - [x] El valor del crédito de los T&C y la vinculación es el total financiado (legacy-backend, `FinandinaPayloadBuilder`, en [#2149](https://github.com/Creditop-SAS/legacy-backend/pull/2149)).
  - [x] La confirmación muestra sólo la tarjeta: `delegated_origination_profiles.shows_confirmation_detail` (migración; Finandina en 0) en el mismo PR.
  - [x] El formulario PEP no duplica ni deja campos fantasma: claves de React por id y no por nombre (frontend-monorepo, en [#1590](https://github.com/Creditop-SAS/frontend-monorepo/pull/1590)).
  - [x] Campos de entidad y fechas sólo en la pregunta B en dev/qa: `forms` 469-471 (campos 346-348 de la pregunta 322, formulario 25) en `status = 0` y el esquema regenerado con `PUT /v1/dynamic-form/25/schema` (2026-11-27). Para deshacer: `status = 1` en esas tres filas y el mismo PUT.
  - [ ] Lo mismo en producción, donde los ids de `forms` y `fields` son otros: buscar los hijos de «¿Tú, tu cónyuge o familiar…» en el formulario `finandina-creditop-x-additional-info`, apagarlos y regenerar el esquema. Depende de: Oscar o Laura — escritura en producción.
  - [x] Pasar los dos cambios por Goldfish y abrir los PR a `qa`: [legacy-backend#2149](https://github.com/Creditop-SAS/legacy-backend/pull/2149) y [frontend-monorepo#1590](https://github.com/Creditop-SAS/frontend-monorepo/pull/1590) (2026-11-27; lo que encontró Goldfish, corregido).
  - [x] Después del merge: migrada en qa con `--path` (Finandina en 0) y probado en qa (2026-11-27): la confirmación de 505320 y 505321 llega sin detalle, y los documentos de 505321 dicen el total financiado (6.036.029).
  - [ ] Producción: la migración ya corrió (2026-12-01, `2026_11_28_100000_add_shows_confirmation_detail_to_delegated_origination_profiles` en `migrations`); falta crear el perfil del riel 4 de Finandina con `shows_confirmation_detail = 0` antes de pasarla a ese riel. Depende de: Oscar o Laura.
- [ ] Correr las 10 revisiones del backoffice de la guía: el simulador tiene que dar el mismo perfil y monto que
  `/available-quota` (en qa: 505331 rechazada; 505332 y 505346 en Riesgo Y por 7,5 MM). Bloqueado: con la 149 en tipo
  4, el editor de reglas oculta Perfiles y Simulador (`soloPolitica={!esCreditopX(…)}` en
  `apps/backoffice/app/routes/creditop-x.rules.tsx`), así que la política de Finandina no se ve ni se edita desde el
  backoffice. Termina con el editor mostrando los perfiles y el simulador de una entidad tipo 4 que decide con el
  motor de cupo, y la comparación hecha; o con la decisión de compararlo en local. Depende de: Miguel — cuál de las dos.
- [ ] Ubicar la suite `tests/test_finandina.py` (sin commitear en ningún repo), subirla y dejar los resultados por
  caso en CRED-519. Depende de: quien corrió el QA.
- [ ] Que la vinculación firmada no diga `[aquí]` literal («Términos y Condiciones [aquí]»): el mapa del 10-11 lo
  deja pendiente. Termina con el enlace a los T&C o con un texto acordado. Depende de: Finandina — qué va ahí.
- [ ] Decidir si pre-approvals-service se queda consultando el motor de cupo de qa (desde el 2026-11-26 también para
  dev y staging) o vuelve a develop cuando CRED-519 llegue ahí. Termina con la decisión y, si vuelve, el secreto
  `dev/pre-approvals-service` en develop y el servicio redesplegado. Depende de: Miguel.

### Hecho

- [x] ~~Que un rechazo del motor cancele la solicitud~~ — no era un bug (2026-11-27): con `next_step = rejected` el
  wizard lleva a `request-canceled`, cuyo loader cancela (`DELETE /api/identity/request/{id}` → `safeCancel`, sin
  distinción de riel; deja 8). La 505289 quedó en 3 porque el caminador HTTP se detiene antes de esa pantalla a
  propósito: su loader escribe. En qa la 149 tiene cancelaciones por esa ruta (504837 y otras 5, código 5001).

- [x] ~~Que el backend revise la preaprobación en el riel 4 y no autorice por encima del cupo~~ — ya lo hace el
  [#2115](pr:legacy-backend#2115) en qa: `OfferStillStandsGuard` compara `amount` con lo que aprueba hoy el motor al
  simular y confirmar el plan, en los documentos, en el OTP y al autorizar (`LoanAuthorizationService`, sin condición).
  2026-11-27: la 505346 (12 MM, cupo 7,5 MM) queda en 3 y la simulación del plan responde 409 `OFFER_CHANGED`. La
  505288 del 24-11 era de antes del PR.

- [x] ~~Llevar a qa el formulario 25 y los documentos de Finandina~~ — 2026-11-24/25, [#2053](pr:legacy-backend#2053)
  y [#1537](pr:frontend-monorepo#1537) en qa: migración con `--path` (13 campos, «Pensionado», datos PEP bajo cada
  pregunta), esquema del 25 reconstruido en form-service, plantillas `vinculacion` y `terminos-y-condiciones` en el
  pdf-mapper de develop (con los 11 ids nuevos en su catálogo), y la 149 con slug y sus tres filas de firma. La 505284 y
  la 505325 cierran en 11 con la vinculación y los T&C llenos (montos en letras, valor a girar, PEP «SÍ» con entidad
  y fechas).

- [x] ~~Encontrar por qué el listado ofrece 15 MM (casos 9 y 10)~~ — 2026-11-26: pre-approvals-service (uno solo, en
  `inertia-develop`, para dev, qa y staging) le pedía el cupo al backend de develop, sin CRED-519. Con permiso de Miguel
  se apuntó `LENDING_PRODUCTS_CREDITOP_X_API_URL` (secreto `dev/pre-approvals-service`) a `legacy-backend-qa`: el caso 9
  (505331) queda rechazado («Sin cupo disponible») y el caso 10 (505332) aprobado por 7,5 MM, decididos por el motor de qa.

- [x] ~~Que el recuadro de la huella de los T&C diga «Huella» entero~~ — descartado por Miguel (2026-11-26): con la firma
  electrónica la huella no hace falta, y el recuadro puede quedar como está. El Word corregido queda en
  `artifacts/tyc-finandina-preparado-huella-2026-11-26.docx` por si se retoma.

- [x] ~~Que el riel 4 responda 409 `OFFER_CHANGED` cuando la oferta cambia~~ — 2026-11-26, [#2115](https://github.com/Creditop-SAS/legacy-backend/pull/2115)
  en qa: con la bolsa del perfil agotada, el plan de la 505330 respondió 409 y el wizard la devolvió al listado; con la
  bolsa devuelta, 200.

- [x] ~~Ver en qa la ciudad y la dirección en una firma nueva~~ — 2026-11-26, 505328 desde la sucursal de autogestión
  `a1110f50` (ciudad genérica): los T&C dicen «en la ciudad de BOGOTÁ» (#2102) y el pagaré trae la dirección del
  deudor (#2101). No se probó el pagaré de una entidad sin catálogo.

- [x] ~~Revisar con la 149 los huecos de CORE-918 fuera del plan~~ — 2026-11-26, descartados para qa: los documentos de
  Credifamilia sólo los arma `CredifamiliaLenders::supports` (24 y Materiales), y la 149 va por su catálogo; no tiene
  `netco_lender_settings` y firma con OTP; el 500 sin perfil no aplica en qa (tiene perfil). En prod la 149 es tipo 1 y
  sin perfil: cargar el perfil va con el paso a producción.

- [x] ~~Ligar la tarea a un issue de Jira~~ — CORE-845 (CORE Sprint 21).
- [x] ~~Generalizar el riel 4~~ — CORE-918 (#109), en qa desde el 2026-11-03.
- [x] ~~Sacar del riel 4 los textos que dicen Credifamilia~~ — CORE-918 (legacy-backend 9081bb7fb).
- [x] ~~Armar Finandina en local como entidad del riel 4~~ — comercio «Finandina Pruebas»
  (`harness/merchant-specs/finandina.json`) y la 149 con `artifacts/finandina-local-149.sql`.
- [x] ~~Llegar a 11 sin formalización en local~~ — fuente de insumos `lender_configuration` y plan por la entidad
  de la solicitud (legacy-backend `a666569d4`, que entró a `qa` como `663ec6c65` y ya está en `main`). Suite
  `harness/suites/finandina.json` 3 de 3; Salud y Materiales siguen 3 de 3 con radicación.
- [x] ~~Releer los documentos requisito por requisito~~ — PRD, diagrama, política, formulario, T&C, mapa de
  campos y notas: `artifacts/finandina-matriz-requisitos.md`, y el resumen con la comparación con Credifamilia
  y el plan en `artifacts/finandina-analisis-documentos.html`.
- [x] ~~La política de Finandina en el motor de CreditopX~~ — CRED-519 (Abel): capacidad (Tablas 1, 2 y 3),
  veces el ingreso por rango, experiencia, residencia por las zonas de la Tabla 5, FGA por score, 2 créditos al
  mes por cliente, tope mensual de la entidad, y su editor y simulador en el backoffice. En `main` desde el
  2026-11-12; **no está en `develop`**. Lo reemplaza lo que era la «Fase 2 · Política que no existe».

### Lo nuestro: del monto al listado (Loan Origination)

Lo que pasa antes del listado y queda por hacer es esto, más las casillas de credenciales de la fase 5
(consentimiento, cuándo se consulta y limpieza de qa; Experian ya no: Finandina entregó el REST, ver abajo). Del listado en adelante, la política ya
existe (CRED-519); lo que falta ahí son las fases 1 y 2:

- [x] ~~⏸ En espera por decisión de Oscar (2026-11-17: probar de punta a punta con el Experian de Creditop).
  Experian del onboarding con la cuenta de la sucursal, igual que Mareigua: en el flujo viejo (el único que
  usa prod: `kyc_pipeline_allieds` vacío) la consulta pasa por `Experian.php:73` con `findForUserRequest` sin
  entidad, así que nunca ve la cuenta de una entidad de la sucursal. Como las llaves de Finandina son del HC2, si
  la sucursal tiene una entidad con cuenta HC2 la consulta va por ese cliente. Termina con la misma prueba de
  Mareigua (local y qa). Depende de: el cliente HC2 (fase 5) y que Oscar confirme para Experian las mismas reglas
  que para Mareigua (cuenta de la sucursal; reutilizar la guardada; pasado el plazo, la cuenta vigente).~~
  — **Resuelto (comprobado el 2026-11-28).** `Experian::getCredentials` busca la cuenta de una entidad de la sucursal (`forBranchLenders`, «Experian: using the account of a lender of the branch»), y Finandina ya no es HC2: entregó el REST con OAuth (qa: credencial 15, «Experian - Acierta»; local: 11). La corrida de qa 505355 consultó Acierta con la 15. En local (468476), Experian «real» salió con `credential.source: db` y client id, y el UAT contestó 200. Queda abierto sólo Acierta+Quanto (arriba).
- [x] ~~Decidir si en las sucursales de Finandina se consulta Mareigua siempre~~ — no: sigue la cascada Ágil Data →
  Mareigua → TusDatos, y la cuenta de Finandina sólo se usa si la cascada llega a Mareigua (Miguel, 2026-11-17). El
  riesgo del empleador de Mareigua quedó fuera del alcance por decisión de Abel (ADR §6, 2026-10-29).
- [ ] Llevar al pipeline de KYC nuevo (customer-profiling-service, clientes de RiskV2) la cuenta de la sucursal,
  si los comercios de Finandina van a ir por él. Hoy `MareiguaClient` y `ExperianAciertaClient` leen sólo config;
  prod no tiene comercios en el pipeline y qa tiene 91, 196 y 237. Termina con la decisión de si hace falta.
  Depende de: en qué flujo arrancan los comercios de Finandina.
- [x] ~~Comprobar en qa que la 149 rechaza la cédula de extranjería por el riel 4~~ — `lender_rule_failed` (505119).
- [x] ~~Conseguir de Finandina la URL de Mareigua~~ — no faltaba la URL sino la cuenta: con la cuenta nueva
  (2026-12-14) el `POST /token` a `macia.wikiplata.com:44375`, la misma URL de siempre, devuelve token, y en qa
  (505727) la consulta real responde y Finandina aprueba con ingreso verificado.
- [ ] Cargar en prod la cuenta de Mareigua de Finandina (la del llavero «Finandina · Mareigua», que ya responde en el
  servidor de producción de Mareigua) con el alta de la 149, y comprobar una consulta real con su `credential_id`
  guardado. Depende de: Oscar o Laura — el alta en producción.

### Fase 0 · Decisiones de producto (bloquean las fases 3 a 5)

- [ ] Mandar la ronda 1 de preguntas (las que bloquean empezar): qué documento manda (PRD de enero o política
  de agosto), cómo se compara la capacidad de pago con la cuota, de dónde salen las letras de riesgo AA…Z, y con
  qué cuenta se consulta el buró (si es la de Finandina, el certificado de cliente de Experian). Termina con las
  cuatro respondidas por escrito en «Objetivo». El mensaje está redactado y sin enviar en
  `artifacts/finandina-ronda-1-mensaje.md`. Depende de: producto (Maria Fernanda Parra) y Finandina.
- [ ] Después, la ronda 2 (desembolso, entrega de la operación, FGA, seguros y costos, Deceval y diseño) y la
  ronda 3 (independientes, experiencia, cobertura, Mareigua, identidad, límites y arranque), que arranca con
  los supuestos escritos en el análisis publicado. Depende de: producto.
- [ ] Decidir qué significa «autorizada» para Finandina y cómo se le entrega la operación: el diagrama habla de
  aviso automático, dashboard semanal y PQR masiva. Termina con el estado final y el canal. Depende de:
  producto — el acuerdo con Finandina.
- [ ] Conseguir el diseño de las pantallas (el PRD pide «UX alineado con Figma» y no lo enlaza). Depende de:
  producto.

### Fase 1 · La política de CRED-519 en el riel 4 (sin esperar a producto)

- [x] ~~Conectar la preaprobación de la 149 al motor de cupo~~ — en local cierra en 11 por el riel 4 con el cupo
  del motor, y los negativos se rechazan (2026-11-17). Alias `banco-finandina` → `creditop_x` en
  pre-approvals-service y fuente `creditop_x_pre_approval` más el recorte de plazos por capacidad en legacy-backend.
- [x] ~~Desplegar en qa el riel 4 de Finandina~~ — #1937 y #1939 en `qa` (`aef992814`) y pre-approvals-service#104 en
  `develop` (`a6242041b`), 2026-11-17.
- [x] ~~Llevar a qa la carga del cupo mensual del perfil en el riel 4~~ — [#1939](https://github.com/Creditop-SAS/legacy-backend/pull/1939);
  en qa la 505101 llevó Riesgo Y de 5 MM a 10 MM (2026-11-17).
- [ ] (Más adelante, idea de Miguel) Reemplazar el alias `banco-finandina` de pre-approvals-service por configuración
  de la entidad: el listado publica la clave de preaprobación que sale de su perfil y el front la usa.
- [x] ~~Pasar la 149 a tipo 4 en la base compartida~~ — 2026-11-17, con el pagaré sin Deceval (`promissory_type_id` 1); foto
  en `artifacts/qa-149-antes-riel-4-2026-11-17.json`. Cierra en 11 en qa por el riel 4 (505101).
- [ ] Pagaré digital por Deceval para Finandina en el riel 4 (`promissory_type_id` 2): en qa da 500 al generar los
  documentos porque la 149 no tiene credencial de Deceval (`DecevalSoap::createGirador`, credencial null). Termina
  con la credencial cargada y un cierre en qa con el pagaré digital. Depende de: Hans — CRED-463.
- [x] ~~Correr en qa la guía de Abel sobre el riel 4~~ — 2026-11-17: 11 de 15 con resultado (1–7, 9 por datos, 10, 15). La tabla
  está en la pila.
- [x] ~~Casos 11 y 13 de la guía~~ — 2026-11-17: el tope de la entidad rechaza (`lender_quota_exhausted`); la oferta que
  cambia frena el plan del riel 4 (505130), pero con 500.
- [ ] Cerrar los casos de la guía que el arnés no deja correr:
  - el 8, sin experiencia: hace falta dictarle al lambda un buró sin obligaciones de 3 MM;
  - el 12, tercer crédito: hace falta un cliente que vuelve con el mismo celular;
  - el 14, pantalla final, y el 9 en pantalla: con navegador, contestando las preguntas PEP.
  Termina con los tres con resultado.
- [ ] Que Abel revise el ADR actualizado al riel 4 (D16–D18, en el PR de las fechas). Depende de: Abel.
- [ ] Decidir sobre qué score se aplica el corte 646. La política pide Experian Advance 1.1, y el motor
  (`DatacreditoRuleEvaluator`) evalúa el promedio de los modelos del HDC+ (`Experian.php:547`). Abel encontró que
  la 149 no tiene regla de mínimo y que el perfil Riesgo Y no tiene piso, así que un 600 cae ahí y sale «Sin
  cupo disponible» (Abel lo aceptó el 17-nov). Termina con la decisión escrita y, si es leer el Advance 1.1, con
  su pendiente de código. Depende de: producto / Finandina — si el promedio es aceptable o se lee el Advance 1.1.
- [x] ~~Llevar a qa las cuatro fechas de pago de Finandina y el ADR al riel 4~~ —
  [#1944](https://github.com/Creditop-SAS/legacy-backend/pull/1944); en qa la 505114 ofrece 20-dic, 5, 10 y 15 de enero (2026-11-17).
- [x] ~~Ver en qa que la tarjeta del listado ya no suma el FGA~~ — 2026-11-25: con el
  [#1562](https://github.com/Creditop-SAS/frontend-monorepo/pull/1562) desplegado, la 505322 (Banco Finandina) quedó
  con `amount` 5.000.000 sobre 5.000.000 pedidos.
- [x] ~~Que la fianza se cobre una sola vez y como la calcula Finandina~~ — 2026-11-25: en la confirmación de la 505322
  la fianza es 537.642 (9 % + IVA + 4x1000 sobre 5.000.000) y el monto total 5.537.642, igual que el simulador de
  Finandina al 9 %.
- [x] ~~Que la primera cuota de Finandina valga lo mismo que las demás~~ — 2026-11-25: con el
  [#2100](https://github.com/Creditop-SAS/legacy-backend/pull/2100) desplegado y su migración en qa (la 149 en
  `last_installment`), la 505322 da primera cuota 220.563 igual a la mensual; el detalle con intereses es el
  [#1563](https://github.com/Creditop-SAS/frontend-monorepo/pull/1563).
- [ ] Cargar el perfil del riel 4 de la 149 en producción con `extra_days_interest = last_installment` (y el 4x1000).
  Hoy no tiene perfil y la migración no toca nada ahí; sin ese valor calcularía con la regla de Credifamilia. Depende de:
  Oscar o Laura — la migración y el perfil en producción, a mano.

### Fase 2 · Cerrar el QA de CRED-519 (corrida del 9-nov: 6 pasan, 4 fallan, 5 abiertos)

- [x] ~~Reproducir el «Oops!» de Mediarte X (caso 15)~~ — no se reproduce: cierra en 11 (505128, 2026-11-17).
- [x] ~~Repetir la firma (caso 1)~~ — en qa cierra en 11 con firma y OTP (uReq 505097, 2026-11-17).
- [ ] Decidir si se dejan apagadas las reglas de centrales, ingresos ≥ 0 y género de la 149 (49788–49790,
  49795–49797, 49802–49804). Depende de: Abel.
- [ ] Revisar las diferencias con la política que quedan por confirmar: Abel cuenta 98 zonas en dev y la
  Tabla 5 normalizada daba 99 (con Bosa corregida); y el riesgo del empleador de Mareigua (alto y «document»
  rechazan, según el PRD), que no se nombra en `Modules/Loans/App/Services/RiskPolicy/Finandina/` de `main`.
  Termina con cada una cuadrada o con su pendiente.

### Fase 3 · Documentos, firma y pagaré

- [ ] Poner la actividad económica con los códigos de Finandina: hoy la vinculación dice «EMPLEADO» o «PENSIONADO», y
  el mapa de campos del 10-11 (raíz del Drive) pide «Obtener de códigos Finandina». Termina con la opción del
  formulario 25 (campo 320) y la vinculación con el código. Depende de: Finandina — la lista de códigos.
- [ ] Que la entidad PEP no se monte sobre el rótulo «Fecha Vinculación» en la vinculación: la celda mide 65 pt en el
  PDF de Finandina. Termina con un valor largo que entra en su celda (letra más chica o recorte acordado).
- [ ] Partir el formulario como el diseño: la residencia antes de ADO, y lo laboral y las declaraciones después de
  confirmar el plazo. Termina con dos formularios, cada uno en su lugar del flujo, o con la decisión de dejarlo junto.
- [ ] Mejorar el formulario dinámico para que un campo pueda depender de más de una respuesta. Hoy cada campo tiene
  un solo padre (`fields.parent_id`), y el wizard compara contra él (`field-visibility.ts`). Para Finandina se
  resolvió repitiendo los datos de la vinculación debajo de cada pregunta PEP: si responde «Sí» a las dos, ve los dos
  bloques. Termina con la dependencia de varios padres en form-service y en el wizard, y los datos de la vinculación de
  Finandina en un solo bloque.
- [ ] Confirmar con Finandina lo que quedó resuelto provisionalmente. Depende de: Finandina —
  - si el valor a girar es el monto aprobado (como hoy) o el monto menos el aval y otros cobros;
  - si quieren el monto del aval en la vinculación (su observación 4);
  - si los T&C con los 21 cambios aceptados son la versión final;
  - la Protección Financiera (hoy «N/A») y su prima, que no sale de ningún lado;
  - el subcomercio (hoy el nombre del comercio);
  - el segundo nombre, que su plantilla no tiene (observación 3).
- [ ] Pagaré en Deceval con la credencial real de Finandina y la certificación. Depende de: Hans — CRED-463.

### Fase 4 · Entrega a Finandina y después del 11

- [ ] Clase de formalización de Finandina: el aviso o payload con confirmación de recepción y manejo de errores.
  Depende de: fase 0 (canal y estado).
- [ ] La vista o export para el analista de Finandina (préstamos de la semana, valor a girar) y la vista del
  comercio en el admin. Depende de: fase 0.
- [ ] Pantalla final y mensaje de rechazo. Depende de: diseño.

### Fase 5 · Credenciales y salida a qa

- [x] Consultar Mareigua en el onboarding con la cuenta de una entidad de la sucursal (lo pidió Oscar el
  2026-11-12): si alguna entidad activa de la sucursal tiene credencial de Mareigua, **la primera por id**
  (como `DocumentTypesService::resolver` junta los tipos de documento); si ninguna, la de config. Guarda el
  `credential_id` en el request, como ADO, y deja en el log la sucursal, las entidades con cuenta y la elegida.
  Probado de punta a punta en local. Fuera: mobile (su comando no trae sucursal), legacy-application y el Experian HC2.
- [x] Llevar a qa las credenciales de Mareigua por entidad: [#1922](https://github.com/Creditop-SAS/legacy-backend/pull/1922)
  (mergeado el 2026-11-12) y probado en qa: cada sucursal consultó con la cuenta esperada.
- [ ] Limpiar de la base compartida lo creado para la prueba de qa: comercios 365, 366 y 367 («PRUEBA AUTO
  Mareigua»), entidades 218 y 219, credenciales de Mareigua 12 y 13 y sus asignaciones. Termina con esas filas
  borradas o con la decisión de dejarlas como datos de prueba.
- [x] ~~Revisar el commit local `a666569d4` contra CRED-519~~ — no choca con lo de Abel: entró en
  [#1937](https://github.com/Creditop-SAS/legacy-backend/pull/1937), con la fuente reemplazada por `creditop_x_pre_approval`.
- [ ] Decidir si el comercio puede elegir qué entidad paga la consulta (o usar la de Creditop teniendo
  entidades con cuenta). Por ahora no: decisión de Miguel del 2026-11-12. Depende de: Miguel y Oscar.
- [x] Decidir si una consulta de Mareigua del último mes hecha con la cuenta de Creditop se reutiliza en una
  sucursal de Finandina: sí, se usa la guardada (Oscar, 2026-11-12). La cuenta de la entidad sólo se usa cuando
  hay que consultar: sin dato o con más de un mes.
- [ ] Confirmar CUÁNDO se consulta con las llaves de Finandina: el PRD («10. Flujo funcional») y el diagrama la
  ponen después de que el cliente elige Finandina, y el código la hace antes, en toda sucursal donde está
  asignada (lo hablado con Finandina, sin escrito). Termina con la respuesta por escrito. Depende de: producto o
  Finandina.
- [ ] Revisar el consentimiento del onboarding en las sucursales donde la consulta sale con la cuenta de
  Finandina, antes de elegir entidad: el formulario la pone como responsable de los datos (PRD-72). Depende de:
  producto.
- [x] ~~Integrar Experian con la cuenta de Finandina~~ — PR [#1969](https://github.com/Creditop-SAS/legacy-backend/pull/1969)
  mergeado a qa; credencial 15 en qa y la 149 en `experian_trigger_bypass_rules.lenders`; uReq 505153 en
  BUSINESS_FINANDINA (`c0fca632`) cerró en 11 con `credential_id` 15 (2026-11-19).
- [ ] Probar en qa en BUSINESS_FINANDINA (comercio 368, sucursal `c0fca632`, sólo la 149, sin pipeline nuevo), no en
  Mediarte. Termina con Duncan y Abel avisados del comercio. Para el canal de asesor le falta un asesor de prueba: el
  alta por el admin de dev da 500 desde CORE-562. Depende de: Joel — el alta de comercios en el admin de dev.
- [ ] Preguntar a Finandina si su código de producto de Experian cubre Quanto: la compra es Acierta+Quanto cuando
  Ágil Data y Mareigua no traen ingreso, y sin cuenta para ese producto sale con la de Creditop. Depende de: Finandina.
  (Precisada arriba, en «Lo que falta»: es si la cuenta REST puede comprar Acierta+Quanto.)
- [ ] Cargar las llaves desde el admin en la base compartida: las de prueba (Experian HC2 y Mareigua «Validador
  I/E») están en `connectors/.env.finandina`, sin versionar, y se siguen usando las que entregó Finandina; las
  de Deceval todavía no llegaron. **Actualización (2026-11-28):** Experian ya está cargada como REST (credencial 15 en
  qa) y Mareigua como credencial 14; falta sólo Deceval. Depende de: producto — las de Deceval.
- [ ] Avisar a infra de `POST /api/onboarding/credentials/get-by-lender`: devuelve credenciales descifradas sin
  autenticación. Existe porque pre-approvals-service (Go, aparte) no tiene la `APP_KEY` para descifrar
  `encrypted:collection`. El riesgo es que sea alcanzable desde afuera. Termina con la exposición confirmada o
  descartada, o con un token entre servicios. Queda para después (Miguel, 2026-11-17).
- [ ] Validación de Duncan del riel 4 de Finandina en qa: los PRs ya están en `qa` (#1937, #1939) y `develop` (#104), y la
  149 está en tipo 4 en la base compartida (Mediarte · Principal, `5da24bb1`). Termina con la guía de pruebas verde en
  qa. Depende de: Duncan.
- [ ] Definir quién monitorea que el motor sea «espejo» de la política, y con qué reporte. Depende de: producto.

## Objetivo

Que Banco Finandina se ofrezca como crédito de libre inversión en los comercios de la fase 1 con originación
completa en Creditop: Creditop valida identidad y riesgo con las llaves de Finandina, aplica su política,
calcula la capacidad de pago, decide, muestra las condiciones, hace firmar los documentos y le entrega la
operación aprobada a Finandina, que desembolsa y administra cartera, recaudo y cobranza. Las políticas deben
quedar «espejo» de las de Finandina, con monitoreo.

### La política, regla por regla (agosto 2026; entre paréntesis lo que difiere en el PRD de enero)

- **Perfil:** persona natural con cédula; 21 a 64 años; empleados (CIIU 0010) y pensionados (CIIU 0020), sin
  independientes; ingresos desde 1 SMMLV; empleados con 6 meses de antigüedad (confirmada por Mareigua),
  pensionados sin mínimo.
- **Cobertura:** sólo los municipios de la «Tabla 5: zonas financiables» (unos 100, con código DANE: área
  metropolitana de Medellín, Bogotá y Sabana, Boyacá, Caldas, Cauca, Huila, Meta, Nariño, Eje Cafetero,
  Santander, Tolima y Valle).
- **Experiencia crediticia:** carteras de más de 12 meses en entidades vigiladas con al menos una obligación de
  3 MM, o deudas vigentes o canceladas hace ≤ 48 meses por ≥ 3 MM. Sin experiencia: máximo 5 MM.
- **Score:** Experian Advance 1.1 con corte 646 (antes 756); también se aceptan clientes con score 0. (El PRD
  no trae score.)
- **Mareigua** (PRD): se usa el riesgo del empleador; se aceptan riesgo bajo y medio, se rechazan alto y
  «document».
- **Producto:** monto 3–15 MM (PRD: 1–15 MM); plazo 6–36 meses; tasa que se actualiza cada mes; ticket
  promedio 5 MM; seguro de vida 1.660 por millón desembolsado; aval FGA 5 % con Advance ≥ 856 y 9 % para el
  resto.
- **Monto según riesgo:** de 3 a 10 veces el ingreso (PRD: 3 a 16), sin pasar el máximo, según el segmento de
  riesgo y el ingreso en SMMLV:

  | riesgo | 1–1,5 | 1,5–2 | 2–4 | >4 |
  |---|---|---|---|---|
  | AA (1.ª fila) | 7 | 8 | 10 | 0 |
  | AA (2.ª fila) | 7 | 8 | 10 | 10 |
  | B, C | 5 | 6 | 8 | 8 |
  | S | 4 | 5 | 7 | 8 |
  | Y | 3 | 4 | 6 | 7 |
  | YG, YZ, Z | 0 | 0 | 0 | 0 |

- **Límites:** no más de 2 créditos por Creditop al mes por cliente; tope de desembolsos de Creditop de
  2.000 MM al mes (PRD: 500 MM al día). PRD además: sin compra de cartera ni retanqueos; no clientes con 2
  obligaciones activas de libre inversión con Finandina; si ya tiene una, mínimo 3 cuotas pagas.
- **Capacidad de pago** = ingresos (Mareigua o SOI) − gastos personales − descuentos de ley − cuotas
  financieras, con la tasa de modelación del mes (PRD: 1,79 %), configurable y auditable:
  - gastos personales por ingreso en SMMLV: < 1: 0 %; 1–3: 65 %; 3–4: 60 %; 4–5: 55 %; 5–6: 45 %; 6–10: 40 %;
    ≥ 10: 30 %;
  - descuentos de ley: 8 % con ingreso < 4 SMMLV, 9 % desde 4 (igual para empleado y pensionado);
  - cuotas financieras = máximo entre la cuota real y la potencial de cada obligación del buró («Tabla 3»):
    - **reales:** por tipo de cartera (TDC, CBR, CAU, CAB, COF, CFE, COC, CCL, CCF, CBM, CSA, LBZ, EDU, SFI,
      CON, MCR) se toma la cuota si es menor que el saldo, y el saldo si no; en cooperativas y vivienda (CAC,
      CAV) se suma el 50 % de la cuota o del saldo con la misma regla;
    - **potenciales:** igual, salvo tarjetas de crédito y cartera rotativa (TDC, CBR), que valen
      cupo × 0,022 + cupo / 24, y sobregiros (SBG), que toman el saldo si supera el cupo inicial y si no el cupo.
- **Identidad:** ADO (biometría de rostro, huella e iris, listas restrictivas y prevención de fraude).
- **Pagaré:** digital, con Banco Finandina como beneficiario, generado y custodiado en Deceval, válido por la
  Ley 527 para ser ejecutable.

### El flujo de la fase 1 (diagrama del Drive)

Cliente → app del aliado con los filtros (empleados, +21 años, +1 SMMLV, zonas) → ¿financia Finandina? →
acepta T&C → Mareigua + Experian con las llaves de Finandina y capacidad de pago → ¿aprobado? → validación de
identidad (biometría de Creditop, OTP y listas) → firma de formulario de vinculación, T&C y pagaré → Deceval
genera y custodia el pagaré de Finandina → desembolso en línea al comercio por Creditop → aviso automático a
Finandina → proceso manual de Finandina: su analista descarga del dashboard de Creditop los préstamos de la
semana, concilia el valor a pagar, envía el listado por PQR, y operaciones crea el préstamo, el seguro y hace
el giro al aliado.

### Los documentos que se firman

- **Formulario de vinculación** (Finandina, canal Creditop): datos personales, condiciones del crédito, modo de
  pago «pago en línea» con intermediario Creditop y subcomercio, débito automático, preguntas PEP, autorización
  de datos (Finandina responsable, Creditop encargado; ADO para biometría; Experian y PILA), origen de fondos,
  firma electrónica y pagaré desmaterializado en Deceval, canales de comunicación y pagos.
- **T&C del crédito de libre inversión:** tasa fija N.M.V. y E.A., mora máxima legal, cuota, aval (financiado,
  no se devuelve en prepago ni retracto), aplazamiento de hasta 3 cuotas al año desde el mes 6, libranza
  (Ley 1527), seguro de vida y Protección Financiera opcional, días de pago 5, 10, 15 o 20, medios de
  desembolso. El documento numera dos veces el «8».
- **Mapa de campos** (`Campos_dinamicos_documentos_formalizacion.xlsx`, versión 27-10): 24 marcadores del
  formulario y 15 de los T&C, con su cruce. Pide agregar al formulario dinámico dirección, ciudad y
  departamento de residencia, empleador y las dos preguntas PEP; actividad económica de los códigos de
  Finandina; validar la razón social con Mareigua y Ágil Data; la Protección Financiera va fija en «N/A».

## Dónde se toca

### Modelo de la entidad: tipo 4

El riel lo define de quién es la política (`knowledge/lender-response-types`):
con los tipos 2 y 3 Creditop define cómo se presta; con 0, 1 y 4 la entidad lo dice. Finandina nos entrega su
política para que la apliquemos, la firma va por nuestros rieles y la cartera es suya: **tipo 4**.

La 149 hoy es `response_type = 1`, `product = credit`, sin `promissory_type_id` para Finandina, sin reglas ni
comercios (prod y local). Lo que el tipo 4 trae y lo que le falta (legacy-backend `origin/main` 174120193):

- **Decisión:** el asistente pide la preaprobación por el `slug` (`banco-finandina`), que pre-approvals-service
  no conoce. El motor de cupo (`CreditopXQuotaController`) acepta un tipo 4, así que la clave de Finandina
  puede apuntar al adaptador `creditop_x` y decidir con la política cargada en categorías y reglas.
- **Listado:** las reglas duras no sacan a un tipo 4 (`LenderValidationService::dropsWhenRulesFail`): queda con
  «Probabilidad muy baja». La política tiene que expresarse en la preaprobación.
- **Plan de pago (resuelto por CORE-918, en qa):** opciones, fechas, cuotas, resumen y comprobante van por
  `payment-plan/{slug}/…` y leen el perfil de la entidad en `delegated_origination_profiles` (días de pago,
  origen de la fianza, 4x1000, fuente de insumos, formalización). Sumar Finandina es una fila de perfil y una
  clase de insumos; la entidad tiene que tener slug propio, porque `findBySlug` toma la primera.
- **Formalización al autorizar:** `LoanAuthorizationService` usa la clase que nombra el perfil (registro
  `DelegatedOriginationFormalizations`). Sin formalización la solicitud llega a 11 sin radicar y lo deja en el
  log: Finandina puede llegar a 11 antes de que exista su entrega, que será su clase de formalización.
- **Credencial:** los tipos 1 y 4 exigen credencial propia en el punto de venta (`LenderIntegrationRules`).
- `legacy-application` no tiene ramas del tipo 4: el piloto lo atiende el backend modular.

Cadena del cupo en legacy-backend (`Modules/Loans/App/Http/Controllers/Customer/CreditopXQuotaController.php`):
crédito activo (`ActiveCreditRuleEvaluator`) → `lender_rules` (`LenderRuleEvaluator`) → buró
(`DatacreditoRuleEvaluator`, score con `allow_0_score`) → categoría (`LenderUserCategoryService`). Sin
categoría no aparece y autorizar da 422; al autorizar se carga el cupo mensual del perfil (`knowledge/creditopx-quota`).

### Regla → mecanismo (legacy-backend `origin/main` c03edaff, legacy-application 24dc86eb)

| regla | veredicto | dónde |
|---|---|---|
| cédula | config | tipos de documento de la sucursal (`lenders_by_allied_branches.document_types`) |
| edad 21–64 | config | `lender_users_category_rules.min_age/max_age` (`LenderUserCategoryService.php:590`) |
| empleado o pensionado | config | criterio `occupation` sobre el campo 29 (`:573`); CIIU sólo existe en la radicación de Credifamilia |
| ingreso ≥ 1 SMMLV | config en LB, roto en APP | `monthly_income` en pesos (`:595`, hay que actualizarlo cada año); APP compara una columna `min_income` que no existe y siempre pasa |
| ingreso confirmado por Mareigua | parcial | `MonthlyIncomeResolver`: Ágil Data → Mareigua → Quanto, y cae al declarado; no se puede exigir sólo Mareigua |
| antigüedad 6 meses | parcial | `employment_continuity` (`:601`), sale de Ágil Data o Mareigua: si responde Ágil Data no se mira Mareigua |
| riesgo del empleador (Mareigua) | nuevo | viene en la respuesta (`nivel_riesgo`) y ningún código lo lee |
| cobertura por municipio | nuevo | `cities_by_lender` existe y nadie la lee; la ciudad se guarda por nombre y casi no se captura; `country_cities.code` tiene el DANE |
| experiencia > 12 meses | config | `financial_history_length` (`:699`) o `time_finance_sector` |
| obligación ≥ 3 MM / deudas ≤ 48 meses | nuevo | `min_vigent_obligations` cuenta obligaciones, no monto |
| sin experiencia máx. 5 MM | parcial | categoría aparte con `max_amount`; no hay criterio «sin experiencia» |
| score 646 y score 0 | parcial | `lender_datacredito_rules.score` + `allow_0_score` (`DatacreditoRuleEvaluator.php:86`). ⚠ el score es el PROMEDIO de los modelos del HDC+ (`Experian.php:547`), no el Advance 1.1 filtrado |
| veces el ingreso por riesgo | nuevo | segmentos AA…Z no existen; `available_amount_multiplier` multiplica la capacidad, no el ingreso, y no tiene piso |
| capacidad de pago | parcial | `life_percentage` plano por categoría (`:1374`); las cuotas son las de Experian con el ajuste de CreditopX (descuenta el 70 % de tarjetas, `:1296`); no existe cuota potencial |
| tasa de modelación | parcial | el cupo usa `creditLines->rate` (`:1367`); la de la categoría sólo cambia la tasa mostrada |
| auditable | parcial | `users_category_log` guarda el cupo y los criterios, no los componentes del cálculo |
| monto, plazo, tasa | config | `credit_line_by_lenders` y `max_amount`/`max_fee_number` de la categoría |
| seguro 1.660 por millón | config | `lenders_by_allied.insurance_percentage_per_million`, por comercio |
| FGA 5 % / 9 % por score | config (combinatorio) | `lender_users_categories.FGA` con una regla `min_score=856` primero; multiplica las categorías con la tabla de riesgo; hoy entra al capital |
| 2 créditos al mes por cliente | config (CRED-519) | `lender_requirements.max_credits_per_client_month`; cuenta las solicitudes con `disbursed_at` en el mes sin estados 6, 8 y 12 (`LenderMonthlyLimits::clientCreditsThisMonth`). Frena en el motor de cupo (`ClientMonthlyCreditRuleEvaluator`, `client_monthly_credits_exhausted`), en la cuota inicial (`OfferStillStandsGuard`) y en el listado, pero el filtro del listado sólo mira `response_type === 2`: con el riel 4 la tarjeta sale y la rechaza la preaprobación (main 64e42360 y `origin/qa`) |
| tope de desembolsos (mes o día) | config el mensual (CRED-519) · nuevo el diario | `lender_requirements.monthly_disbursement_limit`: suma `already_used_loan` de los perfiles de la entidad (`LenderMonthlyLimits::remainingDisbursements`), topa la oferta y rechaza con `lender_quota_exhausted`; no frena la autorización y el lock por perfil deja pasarse por un crédito. En main el riel 4 no carga el cupo al autorizar (`createFirstRegister` sólo con `response_type == 2`), así que el tope nunca se consume; lo arregla #1939, en `qa` y no en main. No hay tope diario (el PRD pide 500 MM al día) |
| obligaciones con Finandina | externo | sólo Finandina lo sabe con certeza; el HDC+ trae la entidad de cada obligación pero ningún criterio la filtra |
| identidad ADO | config | `lender_identity_validation_types` de la entidad; `requires_restrictive_list_check` no lo lee nadie |
| pagaré Deceval a Finandina | config + externo | credencial de tipo entidad en `risk_central_credentials` (`DecevalSoap.php:251,441`), como Credifamilia y DFS |
| formulario y T&C | config + plantillas | filas en `lender_signing_documents` con generador blade (como Alta Fleet) y plantillas nuevas |
| entrega a Finandina | nuevo | al autorizar sólo se le avisa al cliente (`NotificationService.php:129`) |

### Credenciales de la entidad (legacy-backend `origin/main` 69920f580)

Detalle de tablas y orden de búsqueda en `knowledge/lender-credential-sources`. Lo que cambia para Finandina:

| central | ¿acepta una cuenta por entidad? | dónde |
|---|---|---|
| Experian, consulta vieja | sí: busca primero la fila de la entidad en `risk_central_credentials`, después la de una entidad de la sucursal (`forBranchLenders`) y cae a config. Acierta y Acierta+Quanto son centrales distintas, con credenciales separadas | `app/Actions/RiskCentrals/Experian.php:73`; sólo una ruta la llama con entidad (`DatacreditoQueryByAlliedController.php:472`) |
| Experian, pipeline nuevo (Acierta) | no: lee sólo config | `Modules/RiskV2/App/Http/Clients/ExperianAciertaClient.php:136`, deuda `RKV2TD024` |
| Mareigua | ~~no: una sola cuenta, global, en los dos clientes~~ → **sí en el onboarding** desde #1922 (2026-11-12): la cuenta de una entidad de la sucursal; el cliente de RiskV2 sigue sólo con config | `app/Actions/RiskCentrals/Mareigua.php` (`forBranchLenders`), `Modules/RiskV2/App/Http/Clients/MareiguaClient.php:206` |
| Deceval | sí, sólo en legacy-backend; si falta, cae a comercio o sucursal | `RiskCentralCredential.php:82`, `Modules/Loans/App/Actions/DecevalSoap.php:55` |
| ADO | sólo en la ruta IMEI: fuera de ella el enroll usa la cuenta de config aunque la entidad tenga la suya (`AdoController::resolveEnrollCredential`); `Ado::getCredentials` busca la entidad primero si se la pasan | `Modules/Identity/App/Http/Controllers/Customer/AdoController.php`, `app/Actions/RiskCentrals/Ado.php:47` |
| la propia entidad (API) | sí, por sucursal o comercio, en `lender_allied_credentials` | `LenderAlliedCredential::findOrFailByLenderAndAlly` |

- Además, los datos del buró se guardan por cliente y el pipeline no vuelve a consultar si ya hay un dato
  vigente (`CheckExperianTriggerService.php:361`). Una consulta con la llave de Finandina tiene que pedirse
  aparte, aunque el cliente ya tenga la de Creditop.
- En prod hay precedentes de credencial colgada de una entidad: ADO (CreditopX 37, Motai X 62, SmartPay 160),
  Deceval (Credifamilia 24, DFS 181) y un Experian de Credifamilia, hoy borrado.
- **Cómo se cargan hoy:** desde el admin de legacy-application (`credenciales` para la entidad,
  `risk-central/credenciales` para las centrales), que cifra el JSON. Las listas de llaves son sólo sugerencia,
  y no traen Deceval ni Mareigua. El backoffice de legacy-backend (`PUT {lender}/config/credentials`) sólo
  escribe las de Wompi. No hay vencimiento en ninguna tabla.

### Trampas para tener en cuenta

- Deceval en legacy-backend busca la credencial de la entidad y, si falta, cae a la del comercio o la sucursal
  (`RiskCentralCredential.php:86-108`): un pagaré podría salir a nombre de otro emisor sin error. legacy-application
  no usa la credencial de la entidad (`app/Actions/DecevalSoap.php:56`).
- Con el tipo 4, fallar `lender_rules` no la saca del listado: sólo la preaprobación la rechaza.
- Por la cascada de KYC, Mareigua sólo se consulta si Ágil Data no trae datos: para esos clientes no hay
  ingreso, antigüedad ni riesgo del empleador de Mareigua.
- La antigüedad en el sector es «<» en el cupo y «<=» en el listado; el criterio de género excluye si la regla
  no lista todos los valores.
- Cargar tabla de riesgo × ingreso × FGA en categorías multiplica las filas, y el cupo mensual se reparte por
  fila, no por entidad.

## Cómo se ataca

1. **Armar Finandina en local, sobre el riel ya generalizado (CORE-918):** la 149 con `response_type = 4`,
   `promissory_type_id = 2` y slug propio; su perfil en `delegated_origination_profiles`; línea de crédito,
   categorías con edad, ocupación, ingreso, antigüedad, experiencia y FGA; regla de buró con score y
   `allow_0_score`; seguro por comercio; identidad ADO; un comercio de prueba con la 149 asignada y credencial.
   Se empieza en local y no en la base compartida para no mostrar la 149 a nadie antes de tiempo.
2. **Su fuente de insumos y la decisión:** la clase de insumos de Finandina sobre el motor de cupo, donde ya
   corre la política de CRED-519, y la clave de Finandina en pre-approvals-service hacia ese motor. Probar con
   el arnés un caso dentro y otro fuera de política, y llegar a 11 sin formalización.
3. **Cerrar las decisiones de producto** (política vigente, estado al autorizar, entrega a Finandina, FGA, días
   de pago, con qué cuenta se consulta el buró).
4. **Credenciales:** las llaves llegan por un canal seguro y se cargan desde el admin como credencial de la 149
   (Deceval y ADO ya la leen). Si la consulta va con la cuenta de Finandina, Experian del pipeline nuevo y
   Mareigua necesitan leer la credencial de la entidad.
5. **Formalización de Finandina:** su clase de formalización (la entrega de la operación), el pagaré con su
   credencial de Deceval, y el formulario y los T&C.
6. **La política ya existe (CRED-519):** se lleva al riel 4 y se termina su QA (fases 1 y 2), en vez de
   construirla.

## Lo que se evaluó y NO se eligió

- **`response_type = 2` con `externally_serviced = 1`** (lo que se propuso el 28-10): decide sin código nuevo,
  pero es el riel de la política de Creditop con cartera de otro (DENTIX, DFS, Alta Fleet). Finandina dicta su
  política y origina con su nombre; además no hay dónde enchufar la entrega de la operación, y autorizar cancela
  las otras solicitudes pendientes del cliente. El criterio lo corrigieron Laura y Joel. CRED-519 se construyó y
  se probó sobre el tipo 2 (su ADR lo dice), y el 2026-11-17 Abel decidió el riel 4.
- **`response_type = 1` (externa):** Finandina no tiene una API que decida ni firma en su propio flujo.
- **Que la entidad cargue sus llaves en un portal propio** (extender el backoffice, que hoy sólo escribe las de
  Wompi): evita que alguien de Creditop las vea, pero no hay portal de entidades en uso ni una segunda entidad
  que lo pida. Para la fase 1 alcanza con el admin y un canal seguro; se reconsidera si las entidades del riel
  4 se multiplican.
- **Guardar las llaves en un gestor de secretos y sólo la referencia en la base:** ninguna integración lee de
  ahí, y las dos tablas de credenciales ya cifran con la llave de la app.
- **La guía de Confluence «Integración originación en línea»:** describe el modelo externo (la entidad crea la
  orden, le manda un enlace al cliente y avisa por webhook). No es el modelo de Finandina.

## Lo que NO entra

- Cartera, recaudo y cobranza: son de Finandina.
- Compra de cartera y retanqueos.

## Cómo se comprueba — y el MATERIAL para volver a hacerlo

**La política de CRED-519 (tipo 2) en local (verificado el 2026-11-17).** Con legacy-backend y frontend-monorepo
en `main`, las migraciones de CRED-519 y la 149 copiada de qa:

    python3 -I tablero/tasks/finandina-originacion/artifacts/copiar-149-de-qa-a-local.py /tmp/149.sql apply
    docker exec -i legacy-backend-mysql-1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" creditop' < tablero/tasks/finandina-originacion/artifacts/finandina-local-formulario-25.sql
    docker exec legacy-backend-laravel.test-1 php artisan finandina:sync-zones 149

Después, en la sucursal 2309 (`03751a1d`): regenerar sus reglas desde las de la entidad (`group_rule_id` 7894),
dejar `document_types` como la entidad y el seguro del convenio en 0,166. El estado anterior (el riel 4) quedó en
`artifacts/local-149-riel4-antes-2026-11-17.sql`. Se comprueba con:

    make harness-walk-wizard TARGET=local LAMBDA=1 CLOSE=1 MANUAL=1 AMOUNT=5000000 CASES='#03751a1d:149'

Tiene que dar estado 11, pasando por `dynamic-form/25`. Para ver además los documentos llenos (2026-11-24):

    docker exec -i legacy-backend-mysql-1 sh -c 'mysql --default-character-set=utf8mb4 -uroot -p"$MYSQL_ROOT_PASSWORD" creditop' < tablero/tasks/finandina-originacion/artifacts/finandina-local-formulario-25-completo.sql
    docker exec -i legacy-backend-mysql-1 sh -c 'mysql --default-character-set=utf8mb4 -uroot -p"$MYSQL_ROOT_PASSWORD" creditop' < tablero/tasks/finandina-originacion/artifacts/finandina-local-documentos.sql
    AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test aws --endpoint-url http://localhost:4566 s3 mb s3://local-mock   # si se perdió
    bin/mock-pdf-mapper stop && bin/mock-pdf-mapper start   # reenvía al pdf-mapper-service real (:8080)
    E2E_ANSWER_YES=1 make harness-walk-wizard TARGET=local LAMBDA=1 CLOSE=1 MANUAL=1 AMOUNT=5000000 CASES='#03751a1d:149'

Con legacy-backend en `qa` (el payload de los documentos ya está ahí) y el pdf-mapper-service corriendo con las plantillas
`finandina/vinculacion` y `finandina/terminos-y-condiciones`. Los documentos firmados quedan en
`user_request_signing_documents` de la solicitud, con su URL y la misma llave de firma. En qa el mismo comando con `#5da24bb1:149` (Mediarte ·
Principal) también cierra en 11.

**El riel 4 en local (verificado el 2026-11-03).** Se arma con:

    make harness-merchant MERCHANT=finandina
    docker exec -i legacy-backend-mysql-1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" creditop' < tablero/tasks/finandina-originacion/artifacts/finandina-local-149.sql

más la credencial de entidad y la de Deceval de prueba (cifradas, por tinker: ver la cabecera del SQL y la pila).
Se comprueba con:

    make harness-suite SUITE=harness/suites/finandina.json CLOSE=1 LAMBDA=1 TARGET=local
    curl -s localhost/api/onboarding/payment-plan/banco-finandina/payment-plan-summary/<uReq>

Lo que tiene que dar: 3 de 3 en 11 sin radicación; en el resumen, tasa 1,79 % N.M., FGA 0,09 con IVA, 4x1000 en
0, seguro de 1.660 por millón y día de pago 5. Salud (`credifamilia.json`) y Materiales
(`credifamilia-materiales.json`) siguen cerrando con radicación.

Falta: un caso fuera de política (necesita la preaprobación por el motor de cupo) y un ambiente compartido.

## Referencias

- Análisis de los documentos, Credifamilia frente a Finandina y plan de acción:
  `artifacts/finandina-analisis-documentos.html`, publicado en https://claude.ai/artifact/9o1MPrSEKsN9vTU7DKiT5L
  (privado). La traza línea a línea: `artifacts/finandina-matriz-requisitos.md`.
- PRD «PRD – Integración Banco Finandina» (Google Doc `1utJdnxfmL8Zre7ihll6Zvq9VraA57JDQpopGYybgUb0`).
- Carpeta de Drive «Finandina» (`17AcO2PoM2U_5MCzpFtvA9bJDbbTwc0th`): «Politicas Creditop.pdf» (la Tabla 3 es
  una imagen en la página 4), `image.png` (el flujo), y «Documentos formalización de crédito» con el formulario,
  los T&C y el mapa de campos (subcarpeta `1HoKX0QkNNOX0U2HNMzuOtD4O2NUqVrOo`; el mapa del 27-10 es `1WOLprjW9qvsqHhDy1Ah555Pyff7Y5oKa`, y hay uno del 10-11 en la raíz; otra versión del 23-10 en la
  raíz). ⚠ `Archivos_credenciales`, `Credenciales de pruebas Experian.docx` y `Mareigua.png` tienen
  credenciales: no se copian.
- Para probar sin nosotros (Duncan y sus agentes, 2026-12-14):
  - `artifacts/duncan-finandina-qa.md`: la URL de qa y las personas de prueba;
  - `artifacts/duncan-mock-y-centrales.md`: dictar el mock por central y prender o apagar las caídas;
  - `artifacts/duncan-paso-a-paso-centrales.md`: las consultas listas, al mock y a la base de qa, probadas en qa.

  El modo real de una central cobra la consulta: sólo con el visto bueno de Miguel.
- Chat del equipo: el grupo `#finandina`, con Duncan y su agente. Ahí se coordinaron las pruebas del 2026-12-14.
- Slack: `#finandina` (pendientes de llaves, CONFE y Deceval, enero–febrero) y el hilo del PRD en `#producto-tech`.
- Jira: CORE-845 (la tarea) y CRED-519 (la política en el motor, de Abel; Miguel la sigue desde el 2026-11-17);
  relacionados: CXCM-533, CXCM-521 (políticas de entidades especiales), CRED-463 (certificación de Deceval),
  CORE-936 (formulario de Finandina, Jose Escobar).
- Traspaso de CRED-519 de Abel (2026-11-17): https://claude.ai/artifact/KUr8gV5nH1WvsNT83r4q6N. Lleva la guía de 15
  casos, los PRs (#1809, #1834, #1844 en legacy-backend; #1312, #1332, #1337, #1360 en frontend-monorepo), los
  tests y el runbook previo a producción del ADR.
- Conocimiento: `knowledge/lender-response-types`, `lender-listing`, `field-scoring-policy`, `creditopx-quota`, `kyc-pipeline`,
  `identity-name-validation`; en canon, `perfilamiento/context` y `creditopx/context`.

## Tarea (publicable)

## En una línea
Ofrecer el crédito de libre inversión de Banco Finandina en los comercios aliados, con toda la originación hecha por Creditop bajo la política de Finandina.

## Por qué
Finandina financia tickets altos que hoy no tienen una opción de libre inversión en el agregador. Para que salga, Creditop tiene que validar, decidir y formalizar el crédito con las reglas y las llaves de Finandina, y entregarle la operación para que desembolse.

## Qué cambia
- Finandina aparece como opción de financiamiento en los comercios habilitados.
- La decisión aplica la política de Finandina: edad, ocupación, ingresos, antigüedad, experiencia crediticia, capacidad de pago y montos.
- El cliente firma el formulario de vinculación, los términos y condiciones y el pagaré a favor de Finandina.
- La operación aprobada se entrega a Finandina para el desembolso.

## Alcance
No incluye cartera, recaudo ni cobranza, que siguen en Finandina, ni compra de cartera o retanqueos.

## Dónde probar
Por definir cuando la entidad esté configurada en un ambiente de prueba.

## Cómo validar
Por definir.

## Criterios de aceptación
- Un cliente que cumple la política ve la oferta de Finandina con monto, plazo y cuota dentro de los límites.
- Un cliente que no la cumple no recibe oferta de Finandina.
- Los documentos firmados salen con los datos del cliente y del crédito completos.

## Dependencias / contraparte
Política vigente y llaves de Experian y Mareigua (producto y Finandina), certificación de Deceval, y el acuerdo de cómo se entrega la operación aprobada.
