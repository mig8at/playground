# Transacciones de caja del comercio

API servidor a servidor de `Modules/MerchantTransactionsV1` (legacy-backend) con la que la caja de un comercio consulta el código que presenta el cliente, confirma el resultado de la compra y reporta cancelaciones. Describe el código de la ref local de `main`; no certifica despliegue, publicación en el gateway ni que el servicio de códigos de un ambiente tenga el recurso que el módulo consume. No es el código de compra de Corbeta/Bancolombia (`purchase-code-lifecycle`) ni el código plano de autogestión de la app (`/api/v1/generate/code` del mismo servicio): comparte con este último sólo la URL base.

## El token es del comercio y lleva una sola habilidad

`RouteServiceProvider` monta `routes/api.php` bajo el prefijo `v1` (sin `api/`) con los middleware `otel` y `api`, y
registra el alias `merchant-transactions.token` → `EnsureMerchantTransactionsToken`. Las cuatro rutas de la caja van
dentro de ese middleware y excluyen `AddOriginationFlowType`: `GET v1/transactions/{codeId}`,
`POST v1/transactions/{codeId}/confirm`, `POST v1/transactions/{codeId}/cancellations` y `POST v1/qa/transactions`.

Una quinta, `POST v1/self-service/transactions` (`IssueTransactionController@issueTransaction`), no es del comercio: la
llama el servidor del wizard en nombre de un cliente anónimo y va fuera de ese middleware (excepción `MTV1AE005`). No
lleva token de comercio ni authorizer, también excluye `AddOriginationFlowType`, no se publica en el API Gateway y su
llave es el id de la solicitud, como en el resto de endpoints del cliente que usa el wizard. Responde 404 salvo que la
simulación esté habilitada y el comercio de la solicitud tenga prendido el flag `cashier_code`.

El middleware resuelve el portador con el guard `sanctum` y responde él mismo, sin lanzar. Si `currentAccessToken()` no
es un `PersonalAccessToken` (sin token, o una sesión que resuelve a `TransientToken`) devuelve 401 `Unauthenticated.`.
Si el dueño no es un `Allied`, o `merchant:transactions` (`EnsureMerchantTransactionsToken::ABILITY`) no figura
literalmente en `abilities`, devuelve 403 `Invalid ability provided.`. Compara con `in_array` sobre el arreglo, no con
`tokenCan()`: un token comodín `*` no pasa, y un token de sucursal u otro modelo tampoco.

El token se emite con `php artisan merchant-transactions:issue-token {allied_id} {--name=}`
(`IssueMerchantTransactionsTokenCommand`): `Allied::createToken` con esa única habilidad; el texto plano se imprime una
vez. `Allied` usa `HasApiTokens` y `personal_access_tokens` es polimórfica. El token es del aliado entero: los servicios
toman `$request->user()->id` como `alliedId` y la caja no envía sucursal; la transacción queda en la `allied_branch_id`
con que se creó.

Las respuestas no usan el sobre `{code, message, data}` de los módulos nuevos. El trait `MerchantContractResponse` arma
`{message, ...}` con las llaves del contrato del comercio y manda el código interno (`MTV11xxx` consulta, `MTV12xxx`
confirmación, `MTV13xxx` cancelación, `MTV14xxx` simulación, `MTV16xxx` emisión self-service) en la cabecera
`X-Creditop-Code`. Una excepción no controlada en cualquier servicio sale como el `…003` de su serie, HTTP 500.

## Los códigos de caja los emite el servicio de códigos

`TransactionLifecycle` fija tres formatos: `qr_code` (por defecto), `code_128` y `ean_13`. `normalizeCodeId` recorta,
pasa a mayúsculas y quita espacios y guiones. `isValidCodeId` acepta 16 caracteres Base32 (`[A-Z2-7]{16}`) para `qr_code`
y `code_128`, o 13 dígitos cuyo último es el dígito verificador EAN (`ean13CheckDigit`) para `ean_13`. La consulta valida
contra el `code_type` del query; confirmación y cancelación no reciben `code_type` y aceptan cualquiera de los dos
formatos (`isValidAnyCodeId`). Un formato inválido es 422 antes de salir del monolito.

El monolito no genera ni guarda el código. `TransactionCodeClient` llama al servicio configurado en
`services.code_generation_service` (`CODE_GENERATION_SERVICE_BASE_URL`, con respaldo en `CODE_GENERATION_SERVICE_HOST`):
`POST /api/v1/transaction-codes` (`generate`), `GET /api/v1/transaction-codes/{code}` (`find`) y
`POST /api/v1/transaction-codes/{code}/consume` (`consume`). Devuelve el status y el cuerpo crudos para cualquier
respuesta HTTP y sólo relanza si no hay conexión. Del cuerpo usa `merchant_id`, `status` (`ACTIVE`), `reference` (el
`user_requests.id`, enviado como texto al generar), `code_id`, `code_type`, `expires_at` e `image_base64`.

En `origin/main` de `self-manager-api`, su `openapi.yaml` publica `/api/v1/generate/qr`, `/generate/barcode`,
`/generate/code`, `/generate/code/consult`, `/generate/code/consumConfirm`, `/api/v1/codes/{code}`, las rutas de salud
(`/health`, `/ready`, `/api-info`) y el grupo `transaction-codes`: `POST /api/v1/transaction-codes` (201),
`GET /api/v1/transaction-codes/{code_id}` (200 o 404), `POST /api/v1/transaction-codes/{code_id}/consume` (200, 404, 409
o 410) y `GET /api/v1/transaction-codes/{code_id}/image` (PNG), sin `users` ni `todos`. Un 404 de `find` se lee en los
servicios del monolito como código inexistente (409 en consulta y confirmación, 404 en cancelación) y cualquier otro
status como error interno.

## Consultar no gasta el código y confirmar lo consume antes de escribir

`GetTransactionService::getTransactionOrchestrator` sólo lee: `find` y luego `MerchantTransactionRepository::findTransaction(reference)`.
Responde `MTV11002`/409 si el código no existe, si su `merchant_id` no es el aliado del token, si `status` no es
`ACTIVE` o si la transacción ya no está en `pending`; `MTV11004`/404 si la solicitud referida no tiene fila de
transacción. En 200 devuelve `transaction_id`, `lender` (`TransactionData::lender()`: `lending_product_id` y
`lending_product_name`), los datos del cliente y `available_amount`. Como no llama a `consume`, se puede repetir hasta
que la caja confirme.

`lending_product_id` no es una columna de `lenders`: lo resuelve `TransactionData::lendingProductId()`. Si el comercio
tiene configurado `lenders_by_allieds.merchant_lender_code` para esa entidad (`findTransaction` lo lee con el aliado y la
entidad de la solicitud y lo recorta; en blanco cuenta como ausente), ése es el valor. Si no, cae a
`TransactionLifecycle::lendingProductId`, un UUIDv5 de `lender:<id>` bajo `LENDING_PRODUCT_NAMESPACE`. Cambiar esa
constante cambia los identificadores públicos de las entidades que no tienen código del comercio.

`ConfirmTransactionService::confirmTransactionOrchestrator` repite las mismas guardas y agrega las suyas, en este orden:
`transaction_id` distinto → `MTV12004`/404; transacción no `pending` → `MTV12002`/409; `lending_product_id` que no
coincide con `TransactionData::lendingProductId()`, `available_amount` que no coincide con la transacción, o
`status: completed` con `purchase_amount` mayor que el cupo → `MTV12005`/422 con `errors`. La comparación del
`lending_product_id` no distingue mayúsculas: la fachada baja a minúsculas el valor recibido y el servicio el esperado.
`ConfirmTransactionRequest` ya no exige UUID para ese campo: acepta de 1 a 36 caracteres `[0-9A-Za-z_-]`, para poder
devolver el código del comercio. El tope de cupo sólo se evalúa para `completed`.

Sólo después llama a `consume`, y antes de cualquier escritura local. Un 404, 409 o 410 del servicio es `MTV12002`/409:
ese consumo es el candado de un solo uso contra dos confirmaciones simultáneas. Si `applyOutcome` falla después, el
código queda usado y la transacción sigue `pending` (`MTV1TD002`): no hay compensación, y esa transacción ya no se puede
confirmar con ese código.

## Qué escribe confirmar en cada resultado

`applyOutcome` corre en una transacción de base con `lockForUpdate` sobre la solicitud y escribe tres cosas: el `status_id` de `lender_transactions`, la solicitud y el `data_json` de la fila de estado.

En los tres resultados la solicitud recibe `purchase_amount` e `invoice_number`. El estado se busca por nombre con `UserRequestStatus::idByName`: `completed` → «Autorizada», `failed` → «No desembolsada», `cancelled` → «Cancelado». Sólo `completed` escribe además `final_amount` con la compra y `request_number` con el identificador de aprobación, `APPR-` más diez caracteres aleatorios en mayúsculas (`ConfirmTransactionServiceConstants`), que también vuelve como `lender_approval_id`. En `failed` y `cancelled` la respuesta trae `loaned_amount` 0 y `lender_approval_id` nulo.

El estado de `lender_transactions` sale de `resolveLenderStatusName`: recorre `LENDER_STATUS_CANDIDATES` del resultado en orden de prioridad y devuelve el primer nombre que la entidad tenga en `lender_transaction_statuses`, comparando sin distinguir mayúsculas. Si la entidad no tiene ninguno devuelve null y `applyOutcome` no toca esa fila; la solicitud y el estado sí se escriben.

La fila de estado pasa a `status` del resultado y agrega `purchase_amount`, `invoice_number`, `loaned_amount`, `remaining_amount` (igual a `loaned_amount`), `lender_approval_id`, `reversed: false`, `cancellations: []` y `confirmed_at`.

Sólo en `completed` corre `runDisbursementSideEffects`, fuera de esa transacción y dentro de un único `try`: `VoucherService::generateVoucher` (que genera y guarda el comprobante, un PDF con visibilidad pública, y lo notifica por celular y por correo; la notificación va en su propio `try/catch`, que registra el fallo y lo relanza) y luego `RequestCompletionService::updateDisbursedLender`, que escribe `disbursed_lender` en la última `ProfilingReview` de esa solicitud si existe. Una excepción en el primero salta el segundo; cualquiera se registra como advertencia y la confirmación responde 200 igual.

## Cancelar exige una compra completada y se aplica después de responder

`CreateCancellationService::createCancellationOrchestrator` no mira el `status` del código (ya está usado), sólo su `merchant_id`. Código desconocido, de otro comercio o `transaction_id` distinto es `MTV13002`/404. Después, en orden: transacción no `completed` → `MTV13008`/409 `transaction_not_completed`; `invoice_number` distinto del de la confirmación → `MTV13009`/422; `reversed` verdadero → `MTV13004`/409 `already_reversed`; reverso con cancelaciones previas o fuera del día de `confirmed_at` → `MTV13006`/409 `not_reversible`; `remaining_amount` en cero → `MTV13005`/409 `already_cancelled`; parcial mayor que el saldo → `MTV13007`/409 `amount_exceeds_available`. Los 409 llevan ese texto en la llave `code` del cuerpo.

El «mismo día» del reverso compara fechas de calendario en `America/Bogota` (`CreateCancellationServiceConstants::OPERATING_TIMEZONE`), no 24 horas. `reversal` y `total` cancelan todo `remaining_amount`; `partial` exige `amount` y cancela ese valor.

Aceptar es `saveState`: baja `remaining_amount`, marca `reversed` si es reverso y agrega a `cancellations` una entrada `queued` con `cancellation_id` y `lender_cancellation_id`, dos UUIDv4 generados acá. Responde 201 con ambos. Es leer, decidir y escribir sin candado (`MTV1TD003`): dos cancelaciones simultáneas pueden pasar las dos la validación del saldo.

Los efectos sobre la solicitud los aplica `ProcessCancellationJob`, despachado con `dispatch(...)->afterResponse()`: corre en el mismo proceso después de enviar la respuesta, no en una cola. El job declara `tries` y `backoff`, pero por ese camino no hay worker que reintente (`MTV1TD004`): si el proceso muere antes, la entrada queda `queued` con el saldo ya descontado y la solicitud sin tocar.

`ProcessCancellationService::processCancellationOrchestrator` marca la entrada `processed` y llama a `applyOutcome` con `final_amount` igual al saldo restante. Si el saldo es cero, además pasa la solicitud a «Cancelado» y `lender_transactions` al estado equivalente a cancelado de la entidad, si lo tiene; con saldo, no cambia ningún estado. Una entrada ya `processed` responde `MTV15002` sin escribir. No modifica `purchase_amount` ni `request_number`.

## Ninguna entidad se llama y la transacción la crean la simulación y la emisión de autogestión

Ni `ConfirmTransactionService`, ni `CreateCancellationService`, ni `ProcessCancellationService` tienen un cliente de
entidad: sus dependencias son `TransactionCodeClientInterface`, `MerchantTransactionRepositoryInterface` y los dos
servicios de `Modules\Loans`. `lender_approval_id` y `lender_cancellation_id` se generan en el monolito y los estados se
aplican como lo haría el aviso de una entidad. No hay configuración que lo cambie; el módulo lo registra como
`MTV1TD005`, bloqueante para producción.

Las tres rutas de caja dependen de `findTransaction`, que busca en `user_request_additional_information` la última fila
de la solicitud con `type_data = 'MERCHANT_TRANSACTION'` (`TransactionLifecycle::ADDITIONAL_INFORMATION_TYPE`). Esa fila la
crean dos caminos del módulo, los dos en `MerchantTransactionRepository`: `createTransaction`, que usa la simulación
(`POST v1/qa/transactions`) y crea además la solicitud, y `attachTransaction`, que usa la emisión de autogestión
(`POST v1/self-service/transactions`, `IssueTransactionService`) sobre una solicitud que ya existe. Fuera del módulo, ningún
archivo de `main` nombra ese `type_data`. Una solicitud aprobada por un recorrido que no emitió el código no tiene esa fila ni
un código de caja que la referencie: la caja no puede encontrarla.

La emisión de autogestión la llama el servidor del asistente, sin token de comercio (`MTV1AE005`). Responde 404 salvo que la
simulación esté habilitada y el comercio de la solicitud tenga el flag `allied_flags.cashier_code`; 409 si la transacción ya
está cerrada. Sólo emite para solicitudes en un estado previo a la entidad (`ISSUABLE_USER_REQUEST_STATUSES`), toma un lock de
fila sobre la solicitud (`runLocked`) y elige el formato del código por `allieds.barcode_type`
(`TransactionLifecycle::CODE_TYPE_BY_BARCODE_TYPE`, `qr_code` si el comercio no tiene uno). `attachTransaction` escribe en una
transacción de base: la solicitud toma la entidad elegida, el monto en `amount` y `amount_available` y el estado «Aprobada no
desembolsada»; la fila de `lender_transactions` (una por solicitud, que se mueve a la nueva entidad al reemitir, con el literal
`merchant-transactions-v1 self-service`) y la fila de estado, creada o reemplazada, con `corporate_user_id = 1`. Si hay un código
vigente lo devuelve; al cambiar de entidad o de monto emite uno nuevo y el anterior no se anula (`MTV1TD006`).

En el asistente, el comercio con código de caja no sigue el flujo propio de la entidad: al elegirla, la acción de `lenders`
redirige a `codigo-caja` con la entidad y el monto, y esa pantalla emite o recupera el código.

El recurso `transaction-codes` ya figura en el `openapi.yaml` de `main` de `self-manager-api`. Para cobrar compras reales
faltan dos piezas en el monolito, y ninguna es una perilla: la integración de confirmación y cancelación con cada entidad
(`MTV1TD005`), y que el cupo lo apruebe la entidad: hoy el código se emite al elegirla y el cupo es el monto que pidió el
cliente (`MTV1TD007`).

## La simulación escribe filas reales y su perilla depende de APP_ENV

`POST v1/qa/transactions` (`SimulateTransactionService`) reemplaza lo que pasa en el celular del cliente. Con el mismo token recibe
`document_number` y `available_amount` obligatorios, y `document_type`, `code_type`, `lender_id` y `branch_hash` opcionales
(`SimulateTransactionRequest`).

La perilla es `merchanttransactionsv1.simulation.enabled`, definida en `config/config.php` como
`(bool) env('MERCHANT_TRANSACTIONS_SIMULATION_ENABLED', env('APP_ENV') !== 'production')`: sin la variable queda encendida
en todo ambiente cuyo `APP_ENV` no sea `production`, también con `APP_ENV` sin definir. La fachada valida el cuerpo antes:
apagada, un cuerpo inválido responde `MTV14001`/422 y no 404. El orquestador la compara con `!== true` antes de leer nada;
apagada responde `MTV14002`/404 sin escribir. Apaga también `POST v1/self-service/transactions` (`IssueTransactionService`,
la emisión del código desde el asistente del cliente), que responde 404 con la perilla apagada; las tres rutas de caja
(consulta, confirmación y cancelación) siguen respondiendo, sin transacciones nuevas que encontrar.

Valores por defecto y lo que se comprueba, con `MTV14004`/422 cuando falla:

- Sucursal: `findActiveBranchId` toma la sucursal del aliado con `status = 1` y ese `hash`, o sin `branch_hash` la de menor id.
- Cliente: `findCustomerIdByDocument` toma el `users.id` más alto con ese documento y `user_profile_id = 1`, filtrando por
  `document_type` sólo si se envía.
- Entidad: `lender_id` o `merchanttransactionsv1.simulation.default_lender_id`
  (`MERCHANT_TRANSACTIONS_SIMULATION_DEFAULT_LENDER_ID`, 68 por defecto). Es un id de `lenders` fijo en la configuración: a qué
  entidad corresponde depende de la base. Debe existir y tener nombres de estado que resuelvan `pending`, `completed` y
  `failed`; no se exige el de `cancelled`.

No comprueba que la entidad esté habilitada para el comercio o la sucursal, ni que el cliente califique, ni pasa por OTP,
listado, centrales o el proceso de la entidad.

`createTransaction` (sólo lo llama la simulación) escribe en una transacción de base: la solicitud en «Aprobada no
desembolsada» con el cupo en `amount`, `original_amount` y `amount_available` y `credit_line_id = 1`; la fila de
`lender_transactions` con el estado pendiente de la entidad y el `transaction_id` (UUIDv4) como `order_id`; y la fila
`MERCHANT_TRANSACTION` con `corporate_user_id = 1` y el estado inicial `pending`. Los atributos de la solicitud y de la fila de
estado no incluyen ninguna marca de prueba; la única huella es el literal `merchant-transactions-v1 simulation` en `request` y
`response` de `lender_transactions` (la emisión de autogestión deja `merchant-transactions-v1 self-service`).

El código se pide después, fuera de esa transacción: `generate` con `reference` = id de la solicitud y `ttl_seconds` de
`merchanttransactionsv1.code.ttl_seconds` (86400 por defecto). Si el servicio no responde 201 se lanza una excepción y la
respuesta es `MTV14003`/500, con la solicitud ya creada y sin código. Con 201, `saveState` guarda `code_id` y `code_expires_at` y
la respuesta trae el código, `image_base64` e `image_url`; esta última es null si `merchanttransactionsv1.code.image_public_base_url`
(`MERCHANT_TRANSACTIONS_CODE_IMAGE_BASE_URL`, sin valor por defecto) está vacía.

Una simulación confirmada como `completed` es una solicitud «Autorizada» como cualquier otra para lo que lea `user_requests`.

## El contrato de Cencosud pide el proceso de la entidad antes del código

El módulo dice implementar un contrato externo: su `README.md` y su `openapi.yaml` (`version: 1.1.0-qa`) citan el contrato
**Cencosud – Creditop, OpenAPI v1.1.0**, que vive en Confluence, espacio `Cencosud`: la página «Cencosud - Creditop»
(id 232259596, v12 del 2026-10-01) y su hija «Cencosud - Creditop · OpenAPI 3.0.3 (v1.1.0)» (id 663781390, v1 del
2026-09-07). La página «Autogestión de Crédito» (id 447447041, v3 del 2026-10-01, espacio personal de Oscar Rincón) es
el mismo contrato sin el nombre del comercio. Lo que sigue en esta sección es **documental**: lo que el contrato pide,
leído el 2026-12-21; no está verificado contra Cencosud ni contra un despliegue.

El recorrido que el contrato describe para la autogestión en tienda: el cliente escanea un QR en la tienda, entra con su
celular y una OTP de 4 dígitos (WhatsApp y SMS), se registra si es nuevo, ve la oferta de entidades, elige una y ve las
categorías habilitadas para ella (sección, sector y familia); **al completar el proceso interno de la entidad elegida**
se le muestra el código, con el que la caja consulta cliente, entidad y cupo. La caja factura y confirma con los valores
finales y el número de factura, y Creditop «valida en línea para formalizar el desembolso». Las novedades posteriores
(reverso, cancelación total o parcial) van por una sola ruta que se valida sincrónicamente y se procesa después.

Sobre el código, el contrato recomienda código de barras (lectura más robusta, sin dependencia de terceros) y deja a
Cencosud elegir entre `ean_13`, `code_128` y `qr_code`, con una vigencia que fija Cencosud y que por lo general es de un
día. Lista tres servidores: producción (`api.creditop.com`), staging y una instancia de qa.

La v1.1.0 deja cuatro puntos abiertos, todos pendientes de acuerdo entre Cencosud y Creditop:

- `lender_cancellation_id`: opcional y nulable en el 201 de la cancelación, porque la entidad podría no haberlo emitido
  todavía; falta decidir si viaja siempre o llega después (consulta o callback).
- `sector.seccion`: el único campo en español del contrato; renombrarlo a `section` antes de congelar.
- Los valores de `status` de la confirmación (`completed`, `failed`, `cancelled` son «sugeridos»).
- El formato del código: falta la elección de Cencosud.

## Dónde main se aparta del contrato de Cencosud

Contra `main` de legacy-backend (2026-12-21), el módulo cubre las tres rutas de la caja con los mismos nombres de
campos, los mismos tres formatos de código, los mismos tres `status` y los mismos cinco `code` de conflicto de la
cancelación. Se aparta en esto:

- **Cuándo nace el código.** El contrato lo muestra después del proceso de la entidad, con el cupo que ella apruebe. En
  `main` la emisión de autogestión lo pide al elegir la entidad y emite como cupo el monto que pidió el cliente
  (`MTV1TD007`), y confirmar y cancelar no llaman a ninguna entidad (`MTV1TD005`). Las dos deudas figuran en
  `TECHNICAL_DEBT.md` como «Alta (bloquea producción)». El paso de categorías (sección, sector, familia) tampoco existe
  en el módulo. El lado de la entidad que falta (reserva del monto, confirmación y cancelación) tiene un contrato
  propuesto en Confluence, sin implementar: ver `lender-response-types`, «Los contratos estándar que Creditop propone».
- **Los identificadores «de la entidad».** El contrato dice que `lender_approval_id` lo emite la entidad; en `main` es
  `APPR-` más diez caracteres generados en el monolito. `lender_cancellation_id` está abierto en el contrato (nulable);
  en `main` siempre viaja, como un UUIDv4 generado acá, y el `openapi.yaml` del módulo lo declara `uuid` sin `nullable`.
- **`sector`.** El contrato lo trae opcional en la consulta; `TransactionData` y la respuesta de
  `GetTransactionService` no lo arman.
- **`lending_product_id`.** El contrato lo define como UUID. `main` devuelve el código que el comercio le da a la entidad
  (`lenders_by_allieds.merchant_lender_code`, el «ID de submedio» de Cencosud según el `README.md`) y sólo sin él un
  UUIDv5; `ConfirmTransactionRequest` acepta de 1 a 36 caracteres `[0-9A-Za-z_-]`.
- **Respuestas que el contrato no lista.** La confirmación de `main` responde 409 (`MTV12002`) con un código usado,
  vencido o confirmado en paralelo; el contrato sólo le da 200, 401, 403, 404 y 422. La cancelación responde 422
  (`MTV13009`) si la factura no es la confirmada, y el reverso sólo se acepta el mismo día calendario de la
  confirmación en `America/Bogota` y sin cancelaciones previas (si no, `not_reversible`): ninguna de las dos reglas está
  en el contrato.
- **Mensajes de ejemplo.** El 404 del contrato es el texto de Laravel «No query results for model
  [App\Models\UserRequestAdditionalInformation]»; `main` responde `Transaction not found.`. Los ejemplos de 422 nombran
  `verification_token` y `token_type`, campos que ninguna de las tres rutas recibe.
- **El ejemplo de código.** `HA3T-E0BT-GUZD-IMBQ`, el `code_id` de ejemplo del contrato, lleva un `0`, que no es del
  alfabeto Base32 que el mismo contrato fija (`A-Z` y `2-7`): `normalizeCodeId` le quita los guiones y
  `isValidCodeId` lo rechaza con 422.
- **`invoice_number` de la cancelación.** La prosa del contrato lo da como entero y su OpenAPI como texto;
  `CreateCancellationRequest` acepta los dos y compara como texto.
- **Vigencia.** El contrato la deja a Cencosud; en `main` es `merchanttransactionsv1.code.ttl_seconds` (86400 por
  defecto), una perilla del ambiente, no del comercio.
- **Dónde se publica.** El contrato lista producción, staging y qa. En `main` de `infrastructure` las cuatro rutas
  (`GET /v1/transactions/{code_id}`, `/confirm`, `/cancellations` y `POST /v1/qa/transactions`) sólo están en el API
  Gateway de development (`api.dev.creditop.com`, sin authorizer), que las manda a `leg-qa.develop.internal.creditop.com`
  (el legacy-backend de qa) con la misma ruta, y en el ALB interno de development (`/v1/transactions/*`,
  `/v1/qa/transactions`). El gateway de producción no tiene ninguna. El comentario del gateway dice «token Sanctum de la
  sucursal del comercio»; el código exige un token del aliado y responde 403 a uno de sucursal (ver la primera sección).
