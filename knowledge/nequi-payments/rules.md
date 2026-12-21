# Cobro con Nequi

Cómo cobra Nequi en `main` de legacy-backend: la vía (push o QR) que se elige por contexto, el transporte (token, sobre,
rutas), los datos del comercio que viajan en cada operación, los estados del pago, el reverso y su barrido sin agendar,
la simulación interna y en qué se aparta del PRD técnico de Confluence. Describe el código de la ref local de `main`; no
certifica qué credenciales, `commerce_code` ni sucursales habilitadas tiene cada ambiente. Lo que pasa con la solicitud
al cobrar (el sellado a 11 y la salida a 8) y la pantalla que pregunta el estado viven en
[user-request-lifecycle](../user-request-lifecycle/rules.md#nequi-un-pago-de-contado-que-puede-salir-de-autorizada) y
[su sección siguiente](../user-request-lifecycle/rules.md#nequi-nadie-pregunta-el-estado-cuando-se-cierra-la-pantalla):
acá no se repiten.

## Dónde vive y qué enlaza

Todo el cobro está en legacy-backend. legacy-application no tiene esta integración: sólo la nombra en comentarios
(`UserDisableGuard` cuenta el estado `reversed` como cierre). Nequi no presta: figura en el listado como entidad de riel
0 y cobra la compra completa ([lender-response-types](../lender-response-types/rules.md#tipos-0-y-1-la-entidad-origina-en-su-flujo)
para qué es un riel 0). El comando de reverso la busca por `lenders.slug = 'nequi'`, no por id.

El asistente habla con cuatro rutas del módulo Onboarding, bajo `api/onboarding/loan-application/{user_request_id}`:
`POST nequi-payment` (crear el intento, `NequiPaymentController@store`), `GET nequi-payment/status`, `POST
nequi-payment/cancel` y `GET nequi-payment/qr.svg`. La imagen del QR la arma el propio monolito
(`QrService::generatePayloadSvg` sobre `NequiPaymentService::qrValueForActiveIntent`) y sale con `Cache-Control:
no-store`, porque el QR muere con el intento.

El reparto de clases: `App\Actions\Lenders\Nequi` lee la credencial y decide qué vías corren; `NequiPaymentService`
carga la solicitud, normaliza monto, celular y comercio, y persiste; `NequiPush` y `NequiQr` arman el cuerpo de cada vía;
`NequiClient` es la única salida HTTP; `NequiPaymentIntentRepository` guarda los intentos en `lender_transactions` (con
`channel`, `message_id` y `expires_at`); `NequiStatusCatalog` interpreta los códigos. `App\Actions\Lenders\Nequi` no
extiende `Integration`, porque Nequi devuelve sus errores de negocio con HTTP 200 dentro del sobre y
`Integration::handleException` nunca los vería.

En local y qa el proveedor lo atiende Mimic, que dicta `push` por celular y `qr` para cualquier pedido:
[mimic-service](../mimic-service/rules.md#dictar-la-respuesta-entera-o-el-perfil).

## La vía sale del contexto: push en autogestión, QR con asesor

`NequiPaymentService::createIntent` primero exige que la solicitud esté en el estado cobrable
(`CHARGEABLE_STATUS_ID = 3`, `assertChargeable`); fuera de 3 lanza sin reservar ninguna fila. Después resuelve el
contexto con `isSelfManagement`: si hay un usuario autenticado (`auth()->user()`, el asesor) es punto de venta; si no,
manda `lenders_by_allieds.user_self_management` de esa entidad y ese comercio.

`Nequi::modeFor` traduce el contexto con `modeFromContext`: autogestión → `push`, punto de venta → `qr`. La credencial de
la sucursal en `lender_allied_credentials` (cascada sede → comercio de `findOrFailByLenderAndAlly`) es **obligatoria pero
sólo como habilitación**: sin fila, `assertEnabledFor` lanza y no hay cobro. Dentro de la credencial, la clave opcional
`nequi_payment_method` (`CREDENTIAL_MODE_KEY`: `push`, `qr` o `both`) pisa al contexto y deja un aviso en la traza si lo
contradice; un valor desconocido lanza.

`Nequi::createIntents` corre sólo las vías que el modo habilita. En `both` una vía que falla no tumba la otra (un
celular que no normaliza deja el QR vivo y el fallo viaja en `failures`); en una sola vía el error se propaga. El
celular se normaliza dentro de la closure de push (`NequiPhoneNumber::normalize`) y `NequiPush` exige
`^3[0-9]{9}$`. El monto sale de `user_requests.amount` con `NequiAmount::format`: mayor que cero, hasta dos decimales,
sin separadores de miles.

## Token, sobre y rutas del transporte

`NequiAuthService` pide el token con `POST {oauth_host}/oauth2/token?grant_type=client_credentials`, autenticación
`Basic` (`client_id:client_secret`) y cuerpo de formulario vacío. Lo guarda en la caché de Laravel con la clave
`nequi_access_token:` + `sha1(oauth_host|client_id)` y un TTL de `expires_in` menos 60 segundos
(`cacheTtlFromExpiresIn`, con piso de 60 s y 3000 s si `expires_in` no es numérico). Un fallo del token queda además
en la tabla `logs` (`NequiDiagnosticLog`).

`NequiClient::send` arma el sobre con `NequiEnvelopeBuilder::build` y hace `POST {api_host}{ruta}` con sólo dos
encabezados, `Authorization: Bearer` y `x-api-key`. Las rutas (`NequiClient::PATHS`):

| operación | ruta |
|---|---|
| `unregisteredPayment` (push) | `/payments/v2/-services-paymentservice-unregisteredpayment` |
| `generateCodeQR` | `/payments/v2/-services-paymentservice-generatecodeqr` |
| `getStatusPayment` | `/payments/v2/-services-paymentservice-getstatuspayment` |
| `cancelUnregisteredPayment` | `/payments/v2/-services-paymentservice-cancelunregisteredpayment` |
| `reverseTransaction` | `/payments/v2/-services-reverseservices-reversetransaction` |

El sobre es `RequestMessage.RequestHeader` + `RequestBody.any.<operación>RQ`. El `Channel` depende de la familia
(`CHANNELS`): `PNP04-C001` para push, `PQR03-C001` para QR y `MF-001` para reportes; `ServiceRegion` es siempre `C001`.
`MessageID` son 10 caracteres `[A-Z0-9]` (`generateMessageId`) que el llamador persiste antes de enviar, porque es la
llave del reverso. `ClientID` es `services.nequi.trace_client_id` (`NEQUI_TRACE_CLIENT_ID`, `CREDITOP` por defecto)
cortado a 20. `RequestDate` va en UTC con tres decimales. Para `cancelUnregisteredPayment` el `ServiceOperation` que
viaja es `unregisteredPayment`, a propósito (el del request del Swagger).

Reintenta hasta 3 veces, cada 1 s, sólo ante falta de conexión o HTTP 5xx; nunca un 4xx. Un 403 invalida el token
(`NequiAuthService::forget`) y reintenta una sola vez. La respuesta se normaliza aceptando las dos formas, con sobre
(`ResponseMessage.ResponseHeader.Status.StatusCode`) o plana (`statusCode`, `responseData`). Tiempos por defecto: 35 s
de respuesta y 10 s de conexión (`timeout`, `connect_timeout`). El sobre enviado viaja en `sent` y se guarda en
`lender_transactions.request`, sin los encabezados.

## El comercio en cada cobro: commerceName y las referencias

Creditop es el agregador: su código va en el campo `code` de cada operación (`services.nequi.commerce_code`,
`NEQUI_COMMERCE_CODE`; sin él, `NequiPush` y `NequiQr` lanzan). El comercio que cobra viaja aparte, en tres campos que
arma `NequiCommerceResolver::resolveFor` desde el **comercio** (`allieds`), no desde la sucursal:

- `commerceName`: `allieds.name` pasado por `NequiCommerceName::truncate`: translitera acentos, quita todo lo que no sea
  letra, número o espacio, colapsa espacios y corta a 15 caracteres en el último límite de palabra (si la primera
  palabra ya supera 15, corte duro). Si queda vacío, lanza.
- `commerceDocumentType`: la constante `NIT` (`DOCUMENT_TYPE`); no hay columna de tipo de documento del comercio.
- `commerceDocumentNumber`: `allieds.nit` en dígitos (`TaxId::digits`). Sin NIT lanza `missingCommerceNit`, sin
  respaldo al NIT de Creditop: un comercio sin `allieds.nit` no puede cobrar con Nequi.

`NequiCommerceData` vuelve a validar los tres (nombre de hasta 15 en `[A-Za-z0-9 ]`, tipo en `CC`, `CE`, `NIT`, `PPT`,
`PS`, número de 1 a 15 dígitos).

Las referencias las arma `NequiPaymentService::referencesFor`, iguales para push y QR, cada una saneada y cortada por
palabra a 45 (`REFERENCE_MAX_LENGTH`):

| campo | qué lleva en `main` |
|---|---|
| `reference1` | el nombre **completo** del comercio (`allieds.name`), que recupera lo que el `commerceName` cortó |
| `reference2` | el nombre de la **sucursal** (`allied_branches.name`) |
| `reference3` | nada: no se envía (decisión de negocio pendiente, dice el código) |

`NequiPush` y `NequiQr` vuelven a sanear con su propio patrón, que además deja pasar el guion, y cortan a 45 como red de
seguridad.

## Estados del pago, cancelar y reversar

`getStatusPayment` contesta dos vocabularios que `NequiStatusCatalog` no mezcla. El campo `status` del cuerpo dice en
qué quedó el pago (`PAYMENT_STATES`): `33` pendiente, `35` aprobado, `10-455` rechazado, `10-454` vencido, `71` fallido.
El `StatusCode` del encabezado dice si la llamada se procesó; sólo `10-454` y `10-455` se leen además como estado del
pago (`HEADER_PAYMENT_STATES`). Los códigos de «no encontrado» (`11-9L`, `3-455`, `20-08A`, `2-CCSB000079`) caen a
`unknown`, que no es terminal, porque el primer sondeo de un cobro recién creado todavía no lo ve; el código registra
que mapearlos como fallidos se probó y se revirtió el mismo día. Cada código del catálogo dice además si pide reverso
(`20-07A`, `11-18L`, `11-20L`) y si se puede reintentar.

La consulta usa otra llave según la vía: push manda el `transactionId` en el campo `codeQR`; QR manda el `qrValue`.

Cancelar sólo existe para push (`NequiPush::cancel`, con `code`, `phoneNumber` y `transactionId`). `NequiQr::cancel`
siempre lanza `operationNotAvailable`: el Swagger de QR no documenta cancelar, así que un QR emitido sólo se deja
vencer o, si ya se pagó, se reversa. El reverso tiene dos cuerpos: push manda `phoneNumber`, `value`, `code`, el
`messageId` original y `type: payment`; QR manda `qrValue`, `phoneNumber`, `value` y `code`.

## El barrido de vencidos existe pero no está agendado

Un intento vence a los 45 minutos de creado (`NequiPaymentIntentRepository::DEFAULT_TTL_MINUTES`, ajustable con
`services.nequi.intent_ttl_minutes` / `NEQUI_INTENT_TTL_MINUTES`). `ReverseExpiredNequiIntentsCommand`
(`nequi:reverse-expired`, con `--limit`, `--dry-run` y `--backoff-base`) recorre los pendientes vencidos
(`findExpiredPendingIntents`) y, por cada uno, **primero consulta en Nequi**:

- si está aprobado, no reversa: sólo pasa el intento a aprobado con `updateStatus`. **No llama al sellador**, así que
  la solicitud no pasa a 11 por este camino;
- si no se pudo consultar, no reversa y lo deja para la próxima corrida;
- si pide reverso o está vencido o fallido, reversa con hasta 4 intentos y espera exponencial (`MAX_ATTEMPTS`), toma
  `2-CCSB000078` (ya reversada) como éxito, marca el intento `REVERSED` y saca la solicitud de 11 a 8 sólo si no queda
  otra vía aprobada (`NequiIntentResolver::revertSealIfNoApprovedIntentRemains`);
- en cualquier otro estado guarda lo observado y sigue.

**No está en `app/Console/Kernel.php`**: su docblock lo deja como decisión de despliegue y sugiere cada 5 minutos con
`withoutOverlapping`. Mientras no se agende, el reverso automático no corre y un cobro aprobado con la pantalla cerrada
no llega a la solicitud: el síntoma y el caso,
[user-request-lifecycle](../user-request-lifecycle/rules.md#nequi-nadie-pregunta-el-estado-cuando-se-cierra-la-pantalla)
y [F-247](../traps/traps.md#f-247).

## Simular sin Nequi

Además de Mimic, el monolito trae un simulador propio, `NequiMockResponder`. Se enciende sólo con
`services.nequi.mock_enabled` (`NEQUI_MOCK_ENABLED`) **y** `app.env` en `local`, `staging` o `testing`
(`ALLOWED_ENVIRONMENTS`); en cualquier otro `APP_ENV` se ignora. Intercepta en `NequiClient::send` después de armar el
sobre y pasa su respuesta por el mismo normalizador; la fila queda marcada en `lender_transactions.request`. El
escenario sale de `NEQUI_MOCK_SCENARIO` (por defecto `approved_after_n_polls`, aprobado tras `NEQUI_MOCK_APPROVE_AFTER`
consultas, 2 por defecto) y hay escenarios de rechazo, vencido, fondos insuficientes, límite, error técnico y servicio
denegado con el código de Nequi de cada uno.

## Lo que pide el PRD de Confluence y dónde main se aparta

DOCUMENTAL: Confluence «NEQUI», PRD técnico «Integración Nequi en el Agregador», versión 2.0 del documento (página id
646873090, versión 1 de Confluence, del 2026-08-11). El propio PRD advierte que sus rutas y cuerpos salen de
documentación pública y que había que validarlos contra QA. Contrastado con `main`:

| tema | el PRD | `main` |
|---|---|---|
| referencias | `reference1` = referencia de Creditop (llave de conciliación), `reference2` = código del comercio, `reference3` = canal (`POSA`, `POSG`, `ECOM`, `TLMK`, `APP`) | `reference1` = nombre completo del comercio, `reference2` = nombre de la sucursal, `reference3` sin enviar. No hay referencia de Creditop en ninguna: la conciliación por `reference1` que propone el PRD no tiene con qué cruzar |
| vía por canal | punto de venta con asesor: push, con QR de respaldo; autogestión: QR, con push de respaldo; ecommerce: QR o enlace profundo | al revés en los dos canales de punto de venta: asesor → QR, autogestión → push, sin respaldo automático salvo `both` por credencial. El código de Nequi no tiene enlace profundo |
| token | caché compartida, renovación al 80 % de `expires_in`, renovar ante 401 | caché de Laravel, `expires_in` menos 60 s, renovar ante 403 |
| encabezado | `MessageID` como UUID, `ClientID` = id del aliado | `MessageID` de 10 caracteres; `ClientID` = `trace_client_id` (Creditop), y el comercio viaja en los campos `commerce*`, que el PRD no menciona |
| resultado | webhook más sondeo con retroceso (cada 3 s, 10 s, 30 s) | sólo sondeo desde la pantalla de cobro; no hay webhook de Nequi |
| reverso | automático si la venta no se confirma en la ventana (R-05), y ante un aprobado sobre un local vencido (R-04) | el barrido existe pero no está agendado, y cuando encuentra un aprobado no sella la solicitud |
| canal y rutas | `Channel: PNP04-C001`, rutas `/payments/v2/...` | coinciden para push; QR usa `PQR03-C001` |
| imagen del QR | la renderiza Creditop, sin llamar al servicio de imagen de Nequi | coincide (`qr.svg` del monolito) |

Lo que el PRD dice del negocio (canales de la fase 1, tolerancias de monto, conciliación, reportes) no se verificó contra
el código más allá de esta tabla.
