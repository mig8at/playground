# Servicio de preaprobaciones: una puerta para todas las entidades

`pre-approvals-service` (Go) es la puerta única de las preaprobaciones del asistente: `POST /v1/preapprovals/check`
con la clave del producto (`lending_product_key`), el id de la entidad, el cliente, el comercio y la sucursal. No lista
ni ordena entidades y no tiene política de crédito: le pregunta a quien decide (la API de la entidad, o el motor de cupo
de legacy-backend para CreditopX) y traduce la respuesta a un formato común. Describe `pre-approvals-service` en `main`.

## Cada consulta vuelve a la entidad: no hay caché de preaprobaciones

`CheckPreApprovalUseCase::Execute` vuelve a consultar a la entidad en cada pedido. Lee la última fila guardada en
`preapprovals` para esa combinación (cliente, comercio, clave, entidad, sucursal), pero sólo para dos cosas:

- **Continuar una sesión o reenviar contexto previo:** si hay una fila previa (sin filtrar por estado al leer), copia
  `RawResponse`, `RequestedAmount`, `CheckedAt`, `TransactionID` y `LenderSessionID` al `PreApprovalRequest`. Si la
  última fila estaba `pending` (la emiten Credifamilia y Flamingo, aunque el comentario del caso de uso dice que sólo
  Credifamilia), conserva el id y la fecha de creación, reemplaza la
  fila y suma la latencia hasta que la sesión llega a aprobada o rechazada.
- **Las entidades manuales (BCP consumo y vehicular):** si el pedido no trae una decisión nueva (`lender_decision`) y hay
  una fila previa con `Status != StatusError`, devuelve esa fila sin llamar a nadie. Es el único caso en que reusa.

Una consulta que falla no escribe fila en `preapprovals`: devuelve el error y sólo deja su pata de auditoría
(`auditLeg`, en la tabla `preapproval_workflow_audit`), como también la deja cada veredicto antes de guardar su fila.
Una fila de error que exista nunca se toma como veredicto anterior de una entidad manual. Las filas de `preapprovals` traen `expires_at` (el adaptador de CreditopX la pone a 60 minutos), pero ese
vencimiento no decide si se vuelve a consultar.

La consecuencia para quien llama desde el backend: pedir la misma preaprobación dos veces es evaluar dos veces. El plan
del riel 4 que lee la preaprobación del motor (`creditop_x_pre_approval`) hace que el motor vuelva a evaluar al cliente;
si entre la tarjeta y el plan cambió el cupo, el plan puede salir con otro monto.

## El flujo de cada entidad: credenciales, autenticación, llamada y adaptación

Cada clave tiene su cliente, su estrategia de autenticación y su adaptador, armados en `factory.go`: Bancolombia (compra y
paga después, y consumo), Sistecrédito, Meddipay, CreditopX, Welli, Prami, Credifamilia, BCP consumo y vehicular,
Crédito365, Flamingo y Brilla (una única implementación que atiende `brilla` y cualquier clave con prefijo `brilla-`,
donde endpoint, token y CIIU llegan en la credencial del comercio y el tipo de venta, `saleType`, ya no sale de la
credencial sino de `brillaSaleTypeFor`, que hoy devuelve `assisted` para cualquier canal). `PreApprovalWorkflow` los corre en cuatro etapas: pide las credenciales, se
autentica (OAuth2, API key, token o nada), llama a la API y adapta la respuesta al formato común (aprobada, rechazada o
pendiente, con el monto aprobado y la respuesta cruda en `transaction_data`).

Reglas propias del servicio, antes o alrededor de esas etapas:

- **Alias de clave:** `Canonical()` traduce un alias a su clave base antes de validarla. En `main` existen
  `credifamilia-materiales` → `credifamilia` y `banco-finandina` → `creditop_x`. Una clave desconocida responde 400.
- **Welli:** las variantes 141 y 142 se consultan como la 23.
- **El perfil del cliente:** para toda clave salvo `creditop_x` lo pide a legacy-backend (`GET {user_service}/user/{id}`)
  y lo pasa a la entidad. El motor de CreditopX ya tiene al cliente y no lo necesita.
- **CreditopX:** llama a `POST /api/loans/lender/available-quota` de legacy-backend, sin autenticación. Es aprobada sólo
  si la respuesta trae `has_quota` y `status = approved` (el monto aprobado y `available` truncan
  `quota_details.max_requestable` hacia abajo a unidades enteras con `Floor()`, conservando la cifra exacta en
  `transaction_data`); los rechazos preservan `rejection_reason` desde `data.reason` o el `reason` raíz.
- **El canal de venta:** `POST /check` acepta `sale_channel` (`assisted` o `self_service`; si no viene, `saleChannelFrom`
  lo toma como `assisted`, y un valor desconocido responde 400). `/me/check` no lo lee: por ahí el canal queda
  desconocido. El caso de uso le pasa a la entidad el canal junto con la solicitud y, de la fila anterior, su solicitud,
  su canal y su `transaction_data`. Brilla elige el `saleType` con `brillaSaleTypeFor(canal)`, que hoy ignora el canal y
  devuelve siempre `assisted` (`self_managed`, que se cierra por el webhook, no lo abre ningún canal). Brilla sólo
  reutiliza su `idRequest` (`recalculableIDRequest`) dentro de la ventana de recálculo, con la misma solicitud, el mismo
  canal conocido y el mismo `saleType` guardado en la fila anterior: un canal desconocido de un lado u otro (filas
  viejas o `/me/check`) abre una consulta nueva.
- **Auditoría y errores:** ninguna clave guarda una fila de error en `preapprovals` cuando la entidad falla. Toda
  consulta, sea un veredicto o un fallo en cualquier etapa, graba una pata de auditoría (`auditLeg`, en el repositorio
  `workflowAudit`) con el tiempo y el estado de cada etapa y el último intercambio crudo que junta `StageRecorder`
  (lo registran los clientes de cada entidad, `runAPICall` y `CredentialsService`). La fila de un veredicto guarda la
  referencia a esa pata.
- **El aviso del resultado a legacy-backend** (`lender-result`, para el perfilamiento) está apagado
  (`legacyLenderResultEnabled = false`).

## Lo que guarda: historia en DynamoDB y credenciales en memoria

Guarda en DynamoDB, no en MySQL, en tres tablas:

| tabla | qué guarda |
|---|---|
| `preapprovals` | cada consulta o snapshot: cliente, comercio, sucursal, clave, entidad, estado, monto pedido y aprobado, `leg_ref`, `rejection_reason`, `lender_session_id`, la solicitud (`user_request_id`), el canal de venta (`sale_channel`), latencia y vencimiento |
| `preapproval_attempts` | qué solicitud consultó a qué entidad (`LENDER#<entidad>` / `REQUEST#<solicitud>`) |
| `preapproval_workflow_audit` | la pata de auditoría de cada consulta (veredicto o fallo), referenciada por `leg_ref`, con `run_id`, estado/duración de etapas y cuerpos crudos |

Las filas nuevas de `preapprovals` ya no escriben `raw_request` ni `raw_response` (esas columnas quedan sólo de lectura
para filas históricas): los cuerpos crudos viven en `preapproval_workflow_audit` y se enlazan mediante `leg_ref`. La
clave de ordenación de `preapprovals` convive en dos formatos controlados en caliente por `features`:
`snapshot_keys_enabled: true` escribe un único ítem por combinación (`SNAP#<clave>#<id>#<comercio>#<sucursal>`)
sobrescribiendo en sitio sin transacción; `false` escribe una fila por consulta con estado y fecha en la clave, y
`legacy_key_fallback_enabled` mantiene legibles las filas históricas. Es historia y auditoría, no caché: ver la primera
sección.

Las credenciales de cada entidad las pide a legacy-backend (`POST /api/onboarding/credentials/get-by-lender`, que las
devuelve descifradas) y las guarda en un mapa en memoria (`CredentialsService.cache`) por clave, entidad, comercio y
sucursal. Cada entrada es un `cachedCredentials` con su `expiresAt`: vive 5 minutos por defecto, configurable con
`legacy_backend_service.credentials_cache_ttl_seconds` (sin definir o <= 0 aplica el default). Al vencer, una sola
recarga por clave consulta a legacy-backend y las consultas concurrentes comparten su resultado. Si la recarga falla y
hay una entrada vencida, se sirve esa (stale-on-error) y se la extiende 30 segundos antes de reintentar. Una
credencial rotada en el admin se ve cuando vence la entrada, sin reinicio, salvo que legacy-backend esté caído y se siga
sirviendo la vencida.

`ClearCache` y `ClearCacheForLender` existen pero nadie las llama, y la segunda borra por el id de la entidad, que no es
la clave con la que se guarda.

## Sin credencial, la entidad falla antes de llamarla

La primera etapa de cada consulta son las credenciales (`workflow.go`): pre-approvals las pide a legacy-backend
(`POST /api/onboarding/credentials/get-by-lender`, con la entidad, el comercio y el hash de la sucursal). legacy-backend
(`LenderCredentialService`) busca primero una credencial del **comercio** y, si no hay, la de la **sucursal** (la del
hash, o la primera del comercio si no viene). Contesta **404** con el código `LCS004` en cinco casos que sólo distingue
el `message`: el comercio no existe, la entidad no existe, el hash no es de ese comercio, el comercio no tiene
sucursales, o **no hay credencial** («No existe la credencial configurada»). Una credencial apagada cuenta como
inexistente: `LenderAlliedCredential` lleva un scope global `status = 1`. Ese endpoint sólo existe en legacy-backend.

Con cualquier respuesta distinta de 200, `CredentialsService.load` loguea «credentials service returned non-200 status»
(con la entidad, el comercio y el cuerpo) y la recarga falla. Si no hay una credencial previa para esa clave, la entidad
termina en la etapa `credentials` con el código `missing_credentials`, sin llegar a la API de la entidad.

Sólo se cachean las credenciales buenas, y los fallos nunca: la caché en memoria vence a los 5 minutos por defecto
(`legacy_backend_service.credentials_cache_ttl_seconds`). Mientras la entrada está vigente no se vuelve a pedir; al
vencer, una única recarga por clave es compartida por las consultas concurrentes. Si esa recarga falla (legacy-backend
caído, 404, error de red) y existe una entrada vencida, `reload` sirve la credencial vencida con un warning («serving
the expired credentials») y la extiende 30 segundos antes de reintentar, así que una caída de legacy-backend no
tumba las consultas cuya credencial ya era conocida. Sin entrada previa (primera consulta tras un reinicio o clave
nunca cargada), cada consulta vuelve a pedirla y falla con `missing_credentials`.

Piden credencial así (`factory.go`, con su alcance): Bancolombia BNPL y crédito de consumo, Meddipay y Brilla, de
comercio (Credito365 también, con un comentario que dice que el alcance está pendiente de confirmar con ellos);
Sistecrédito, Welli, Prami, Credifamilia y Flamingo, de sucursal. Brilla, además, saca de la credencial la URL del
distribuidor, el token y el ciiu (el `saleType` sale del canal de venta de la consulta, no de la credencial). No la
piden CreditopX, BCP consumo y BCP vehicular. Una entidad que pasa a consultarse por pre-approvals empieza a exigir la
credencial: el síntoma, en [F-250](../traps/traps.md#f-250).

## Flamingo: el adaptador del piloto, sin tienda real ni webhook

La clave `flamingo` (`internal/infra/lending_products/flamingo/`) es la consulta de crédito del hub de Grupo Flamingo.
Pide credencial de **sucursal** (`CredentialScopeBranch`, con el hash de la sucursal obligatorio:
`lendersRequiringAlliedBranchHash`), no exige monto ni tiene mínimo. Son dos llamadas, con las URL y el timeout de
`lending_products.flamingo` en la configuración del servicio:

- **El token** (`OAuth2Strategy`): `POST token_url` con un JSON (no un formulario) `grant_type = client_credentials`,
  `client_id` y `client_secret`, que salen de la credencial de la sucursal; si falta alguno, la consulta corta en la
  etapa de autenticación sin llamar. Lleva además el encabezado `X-Flamingo-ApiKey`, que **no** es el `client_id`: es
  un parámetro del ambiente (`lending_products.flamingo.api_key`), el mismo para todos los comercios, que la estrategia
  pasa al cliente en los `Metadata` del token. El token llega en `data.token` y se le pone `ExpiresAt` a 3 minutos
  (`tokenTTL`), pero no se reusa: `PreApprovalWorkflow` se autentica en cada consulta.
- **La consulta** (`FlamingoClient`): `POST api_url` (`/credito/consulta`) con el token y la misma `X-Flamingo-ApiKey`.
  El cuerpo lleva tipo y número de documento, el nombre partido en primer y segundo nombre y apellido (sólo las dos
  primeras palabras de cada uno: una tercera se pierde), la fecha de nacimiento normalizada a `AAAA-MM-DD`, teléfono y
  correo, y dos valores fijos del piloto: `accepted_habeas_data: true` (Flamingo contesta 401 si va en falso; el
  consentimiento real queda como pendiente, CORE-10) y `store: 3` (`flamingoStore`), porque el servicio de
  credenciales no trae la tienda. El comentario de `config.example.yaml` dice que la tienda sale de la credencial: el
  código no la lee. El cuerpo, con datos personales, no se loguea.

`FlamingoAdapter` lee `data.credits`, ofertas agrupadas por entidad con `min_amount`, `max_amount` y `max_term_months`,
y decide así (`resolveOutcome`):

- **aprobada** si alguna oferta, de cualquier entidad, trae `max_amount` mayor que 0; el monto aprobado es el mayor
  `max_amount`. El mínimo y el plazo no entran en el veredicto;
- **pendiente** si no hay ofertas pero viene `data.url`, la URL de autogestión de un cliente nuevo;
- **rechazada** en cualquier otro caso.

`transaction_data` guarda `credits` y `url` y deja afuera `data.client` (los datos del prospecto). La fila sale con
`expires_at` a 30 días (`preApprovalTTLDays`), que como en las demás no decide una nueva consulta. La forma de la
respuesta está marcada como provisional en el código (CORE-10) y se lee con tolerancia: un campo desconocido se ignora.
Un 5xx o un fallo de red se marca reintentable; un 4xx, no.

**Lo que no hay.** El adaptador dice que el asistente hace polling de la pendiente, pero el asistente sólo vuelve a
preguntar a las entidades del riel de originación delegada (`supportsDynamicPaymentPlan`, tipo 4, en
`fetch-lender-preapproval.ts`); a cualquier otra, un `pending` le llega como error `unexpected_processing` y la tarjeta
queda inerte. No hay webhook de estados: el servicio no expone ninguno, y ni legacy-backend ni legacy-application
nombran a Flamingo, así que tampoco hay formalización. En producción no había el 2026-12-21 ninguna entidad con
«flamingo» en el slug o el nombre (`bin/pg sql`); dev y qa no se midieron.

**Lo que dice Confluence (documental).** El «PRD — Conexión Crédito Flamingo (Piloto de Integración)» (id 579731458,
v3 del 2026-06-03, borrador) coincide en el token de 3 minutos, los campos del cuerpo y la respuesta no binaria por
entidad con URL de autogestión. Difiere del código en cuatro puntos: dice que `X-Flamingo-ApiKey` es el `client_id`
(de la colección de Postman), y el código manda un parámetro aparte, así que para que coincidan el valor del ambiente
tiene que ser ese `client_id`; trata `store` como la tienda o el comercio real, y el código manda siempre 3; pide
capturar el habeas data en el punto de venta, y el código lo fija en verdadero; y pone en el alcance un webhook de
cambios de estado, que el mismo PRD deja sin contrato y `main` no tiene.

## La auditoría por pata es de mejor esfuerzo

Si guardar la pata de auditoría en DynamoDB falla, la consulta no se entera: «failed to save workflow audit leg»
(`check_preapproval.go`) y «failed to save preflight rejection leg» (`record_preflight_rejection.go`) se loguean y
la preaprobación contesta igual, sólo sin la referencia a la pata (`leg_ref` vacío). El comentario del rechazo previo lo
dice así: fallar al auditar nunca convierte un 400 en un 500. Un alud de esos errores (el 24/11/2026, casi 2.000 por
hora) es ruido de la auditoría, no preaprobaciones caídas.

## Lo que hace el asistente con cada respuesta: el estado de la tarjeta

El listado (`lenders-v2`) llega primero y cada tarjeta que no es tipo 0 arranca en `processing`. El asistente
(`available-lenders.tsx`) lanza la consulta de cada una sin esperarlas, y cada tarjeta cambia cuando llega su respuesta.
Pasan tres cosas, en este orden.

**Antes de preguntar, el backend puede vetar la consulta.** El listado marca cada entidad con `can_check_preapproval`
(`LenderListingService`). Sólo puede quedar en `false` una entidad con `requires_preapproval_gate` (hoy Prami): nace en
`false` y sólo la sube a `true` una de dos rutas. La primera es `RiskCentralValidationService`, si su regla de Datacrédito
en la sucursal está apagada (`status = 0`) o si está activa, las reglas duras no la dejaron en «Probabilidad muy baja» o
«0% de probabilidad» y ve pasadas sus tres validaciones con el Experian guardado: score, cuentas negativas y antigüedad
en el sector. Una validación sin dato cuenta como no pasada. La segunda es
`LenderListingService::openPreapprovalGateWithoutBureau`, que corre después de las reglas duras y sólo aplica a las
entidades con `lenders.preapproval_gate_only_with_bureau` (Prami): si el cliente no tiene reporte de Datacrédito
(`$user->datacredito` vacío) y la entidad no quedó en una de esas dos bandas de reglas duras, la sube a `true`, porque no
hay reporte contra qué evaluarla; con reporte no toca el flag y manda lo que resolvió `RiskCentralValidationService`.
Si falta la regla, o el servicio no corre (comercio sin fila activa en `datacredito_frequencies`, cliente sin score) y la
entidad no cae en la segunda ruta, queda en `false`; `preapproval_gate_reason` vale `missing_configuration` cuando falta
la regla o la frecuencia activa del comercio. El asistente no consulta las vetadas: les pone `policy_blocked`
(`preapproval-gate.service.ts` compara `=== false`; un campo ausente se consulta).

**La respuesta decide el estado** (`statusToState`, en `fetch-lender-preapproval.ts`):

| respuesta del servicio | estado | la tarjeta |
|---|---|---|
| `approved` | `approved` | completa y elegible; toma el monto aprobado y, en `creditop_x`, la tasa y el FGA del perfil y el % de cuota inicial (`mergeLenderWithResolution`) |
| `rejected` | `rejected` | inerte, «Sin cupo disponible» |
| `not_eligible` | `not_eligible` | inerte, «No elegible por cupo desembolsado»; con `transaction_data.reason === 'no_quotas'` (aprobó sin planes de pago, `isNoQuotasResolution`) cambia el copy (`NO_PAYMENT_PLANS_MESSAGE` / `NoPaymentPlansPill`) y, si trae `maxApprovedAmount` (`noQuotasApprovedAmount`), ofrece reintento cuando el monto pedido no lo supera (`canRetryInertResolution`); ese monto también cuenta para la destacada, el vacío y `lender-results` (ver abajo) |
| `frontend_response` | `frontend_response` | completa y elegible, «Probabilidad media» |
| `pending` | `processing` | sigue esperando; para Credifamilia vuelve a preguntar hasta 6 veces en 3 minutos |
| timeout, 4xx, 5xx o un cuerpo que no valida | `error` | inerte, con reintento si `isRetryableResolution` lo permite (o bajo `minimumAmount`, si el monto pedido lo alcanza) |
| (vetada antes) | `policy_blocked` | inerte, sin reintento |

Para el polling de respuestas transitorias (`isTransientError`), `isRetryableResolution` prioriza el campo `retryable`
del servicio y sólo cae a `http_5xx` o `timeout` cuando no viene. Los reintentos de `error` bajo `minimumAmount` y de
`not_eligible` con `no_quotas` y `maxApprovedAmount` no consumen `MAX_RETRY_ATTEMPTS` (`useProgressiveLenderResolution`). Un
401 de Meddipay no queda en error: la tarjeta pasa a tipo 0 y el cliente sigue por el sitio de la entidad.

**Después, qué se ve y en qué orden** (`marketplace-view.service.ts`):

- Ninguna entidad se oculta por haber fallado (`visibles` no filtra por error): los errores, incluidos los 5xx, se
  muestran con su tarjeta inerte.
- Una entidad de respaldo (`is_fallback_lender`) se oculta apenas una entidad principal la cubre: si está aprobada
  alguna de `fallback_removal_specific_lender_ids`, o si una principal aprobó un monto mayor o igual al umbral
  (`fallback_removal_min_amount`, o el monto pedido si no hay umbral) (`fallback-lender.service.ts`).
- Una de las variantes de Welli se oculta según la comisión del aliado.
- La destacada (`destacada`) es la mejor aprobada; si ésa quedó oculta, la primera aprobada visible. Sin ninguna
  aprobada, cuando ya terminaron todas las consultas, es la primera visible con `no_quotas` y monto aprobado
  (`firstWithQuotaOnly`); con la consulta en curso no se destaca ninguna.
- La pantalla no se considera vacía (`vacio` devuelve `none`) si alguna entidad terminó en `no_quotas` con monto
  aprobado, aunque ninguna esté `approved`.
- El orden se recalcula a medida que llegan las respuestas (`computeLenderProbabilityBucket`): aprobadas arriba;
  rechazadas, no elegibles, con error o vetadas abajo; las que esperan se ordenan por la probabilidad del listado.

Cuando todas terminan, el asistente manda a legacy-backend las tarjetas que el cliente vio, sin las ocultas
(`lender-results`, ver [el listado](knowledge:lender-listing)). `buildLenderResultsPayload` pone `is_approved` sólo para
`approved`; `available_amount` es el cupo de la aprobada o, en una `no_quotas`, su `maxApprovedAmount`
(`noQuotasApprovedAmount`), y `null` en el resto. `probability` refleja lo que el cliente ve
(`deriveProbabilityLabelForResults`): para `no_quotas` es `NO_PAYMENT_PLANS_MESSAGE` y para el resto de `not_eligible`
«No elegible por cupo desembolsado».

Como las tarjetas con error siguen visibles, también viajan en ese snapshot con su razón, taxonomía (`error_code`,
`failure_category`, `lender_http_status`, `retryable`) y `leg_ref` (`buildLenderErrorFields`), salvo un 401 de Meddipay
que se reporta como `not_registered` sin detalle.
