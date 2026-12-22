# Ecommerce: entrada, contexto y monto

Para #6 y #95. Cubre la entrada y el contexto del pedido; el cierre, el cobro y la notificación
al comercio se comprueban en sus tareas. «Sin cookie» se refiere al contexto del pedido, no a
la ausencia de cookies o autenticación en todo el wizard. Los resultados de una rama o ambiente
no sustituyen el mecanismo de las refs de `main` indicadas en las fuentes.

## El monolito anterior decide si envía al wizard

`legacy-application` conserva una entrada en `WoocommerceController::show`: hay una salida anterior
para los ids de comercio `[24, 209, 210, 211, 311]`. Para los demás decide
`App\Support\NewFrontend::cubre($alliedBranch)`, la misma regla que usa originaciones, que ya no lee
`settings` sino las columnas booleanas `allied_branches.new_screens` y `allieds.new_screens`.

Sin sucursal no se habilita. El `new_screens` propio de la sucursal habilita siempre; si la sucursal
no lo tiene, decide el `new_screens` de su comercio, que arrastra a todas sus sucursales (también las
de ecommerce: `cubre` no distingue el tipo de sucursal). Las constantes `new_frontend_allied_branches`
y `new_frontend_allieds` siguen declaradas en `NewFrontendUrlService` (y el comentario del controlador
todavía las nombra), pero esta entrada no las consulta.

La URL stateless la arma `NewFrontendUrlService::ecommerceStatelessCheckout` y necesita una base de
frontend no vacía (`services.new_frontend.base_url`, de `NEW_FRONTEND_BASE_URL`); si no puede
construirse, continúa el checkout anterior. Se reenvía el query original del contrato
(`getQueryString()`), sin decodificar y recomponer su base64.
El código permite leer el mecanismo; qué comercios están habilitados se mide en la base.

## El contrato se deserializa después de validar la credencial

En legacy-backend, `POST api/onboarding/ecommerce-request/create/{partner_id}`
(`Modules/Onboarding/routes/api.php`) no lleva middleware propio: el grupo del módulo sólo agrega `otel` y
`auth.cognito` (`RouteServiceProvider::mapApiRoutes`), sin parámetro de etapa. `ResolveCognitoUser` deja pasar las
peticiones sin usuario resuelto, pero cuando resuelve un usuario consulta `UserAvailability::reasonFor($user)` y
responde HTTP 403 si encuentra un motivo; el middleware ya no recibe parámetros que relajen eso por etapa.
`CreateEcommerceRequest::validate` sólo exige cadenas.

El orquestador (`createEcommerceRequestOrchestrator`) valida primero la sucursal (`findByHash`) y la credencial:
`findValidCredential` recibe el token `t` sólo decodificado de base64 (`decodeToken`), sin deserializar nada. Recién
después llama a `unserializeCreateEcommerceRequest`: decodifica de base64 `order`, `returnUrl`, `processUrl`,
`config` y, si viene, `backUrl`, y los reconstruye con `unserialize()` con `allowed_classes` limitado a `stdClass`
(`UNSERIALIZE_OPTIONS`; cualquier otra clase queda como `__PHP_Incomplete_Class`; `processUrl` sólo si contiene `"`).
`products` pasa por `json_decode`. Dentro de la deserialización, `validateOrderData` exige `billing`, `order_key` y un
total válido (`EcommerceRequest::validOrderTotal`: numérico, finito y mayor que cero); si no, lanza
`InvalidOrderTotalException`, que la fachada responde ERS002 (400) sin guardar nada. El orquestador repite luego el
chequeo `total <= 0`. Así lo que manda el navegador no se deserializa hasta saber que viene de una tienda con
credencial válida. La entrada del wizard (`checkout.tsx`) reenvía esos parámetros sin tocarlos (junto con `appToken`
si está presente) a este endpoint.

legacy-application repite el patrón en `WoocommerceController::show` (`GET /checkout/{allied_branch_hash}`, fuera del
grupo `auth` de `routes/customer.php`). Corbeta y las sucursales habilitadas para el wizard según
`NewFrontend::cubre($alliedBranch)` salen antes sin decodificar; el resto decodifica y deserializa (con
`unserialize()` sin `allowed_classes`) antes de comparar la credencial. En cambio, el checkout de Corbeta en
legacy-backend deserializa con `['allowed_classes' => false]` y cae a JSON si falla (`CorbetaCheckoutController.php`).

## El pedido se relee por id antes y después del OTP

El loader `/ecommerce/:partner_hash/checkout` tiene dos entradas. Con el contrato en la URL reenvía `o`, `p`, `t`, `u`,
`ps` y `config` al backend (`create/<hash>`) como `order`, `products`, `token`, `returnUrl`, `processUrl` y `config`,
y `b` como `backUrl` si viene; necesita hash válido, orden y token. El backend valida la sucursal y su credencial y,
después, que el total sea numérico, finito y positivo (`EcommerceRequest::validOrderTotal`; si no, `ERS002`), y
devuelve `ecommerceRequestId`. Con `?ref=` (pedido creado por la tienda con `payment-link`) envía esa
referencia a `by-reference/<hash>`; el backend exige que sea de esa sucursal y abre el pedido ya guardado, sin crearlo
(`EcommerceRequestService::openByCheckoutReferenceOrchestrator`). En ambas entradas el loader reenvía además el
`appToken` (`appTokenOf(request)`, `checkout.tsx:158,174`), que `EcommerceRequestService::markAppOrigin` usa con
`EcommerceRequestRepository::markOriginChannel` para fijar una sola vez (`whereNull('origin_channel')`)
`origin_channel` (`'mobile_app'` si el token de la app es válido, si no `'no_token'`) y `app_user_id`, sin lanzar error
si falla. Las dos entradas siguen igual (`continueCheckout`, `checkout.tsx:186`): el redirect lleva `?erId=`; sólo usa
`?amount=` como respaldo cuando la respuesta no contiene ese id.

En la entrada por contrato el loader también reenvía `sig` y `ts` como `signature` y `signatureTimestamp` cuando vienen
los dos (`checkout.tsx:53`). El backend verifica esa firma del comercio sobre el `o` recibido
(`EcommerceRequestService`, `MerchantOrderSignatureService`) y, si vale, marca el pedido y devuelve `merchantVerified`
con un `verificationToken` de un solo uso. Si la tienda manda otra versión del mismo pedido sin firma válida, la
verificación anterior se borra y con ella su token si no se usó (`EcommerceRequestRepository::clearMerchantVerification`).
En la entrada por referencia el token sale sólo si el pedido no está
cancelado, la sucursal tiene auto-onboarding, el pedido trae teléfono y aceptaciones (`termAccepted`, `policyAccepted`)
y la referencia está vigente y sin usar, que se gasta en ese momento; si falta algo el pedido se abre igual y el
comprador sigue por OTP. Un pedido que la tienda canceló no gasta la referencia ni da token. Las dos devuelven
`autoOnboarding` según el setting `auto_onboarding_allied_branches` (`{"hashes": [...]}`; ausente o con otra forma no
habilita). Con id de pedido y `autoOnboarding` verdadero, el redirect va a `/auto/<hash>/inicio?erId=` en vez de
`solicitar` (`checkout.tsx:190-191`); sólo en ese camino el token se guarda en la cookie de sesión para entrar sin OTP.
Un pedido verificado en una sucursal sin auto-onboarding sigue por `solicitar` y el token no se usa. Esa cookie lleva la
verificación, no el contexto del pedido, que se sigue releyendo por `erId`.

`ecommerce-context.server.ts` consulta `detail/<erId>` antes del OTP (`getEcommerceContextById`) y
`by-user-request/<loan_request_id>` después (`getEcommerceContextByLoanRequest` y
`lookupEcommerceContextByLoanRequest`). Valida ids de uno a diecinueve dígitos antes del fetch. Los POST pueden
recuperar `erId` desde el Referer si no viene en su URL. Para prellenar (`fetchContext`), ante error HTTP, red o
respuesta sin `id` devuelve `null`. Para distinguir ausencia de pedido de un fallo pasajero (como al decidir si se puede
editar el monto), `lookupEcommerceContextByLoanRequest` (`lookupContext`) devuelve `EcommerceContextLookup`: `found`,
`absent` ante 404 (`ERS004`) o id inválido, y `unavailable` ante otro estado HTTP, fallo de red o respuesta sin `id`.
Ninguno de esos fallos demuestra que la solicitud no tenga pedido: al depurar, contrastar el vínculo en backend.

`detail`, `by-user-request` y `by-reference` devuelven además `cancellation` (`cancelledAt`, `reasonCode`, `reasonMessage`;
`null` mientras el pedido siga vivo), que la tienda fija con `POST /api/ecommerce/orders/{orderKey}/cancel`
(`cancelled_at`, `cancellation_reason` en `ecommerce_requests`). El wizard la relee en cada pantalla por
`/api/ecommerce/order-state` (por solicitud si existe, si no por `erId`) y también la escucha en vivo por el canal
`EcommerceRequest.{id}`; con ella tapa el flujo con «La tienda canceló tu compra».

## El vínculo con la solicitud vive en tres lugares

`EcommerceRequest::existsForUserRequest` considera `user_request_id`,
`original_user_request_id` y la tabla `user_requests_by_ecommerce_request`.
`latestForUserRequest` toma el mayor id de pedido entre los tres vínculos; el endpoint
`by-user-request` utiliza esa misma resolución. Buscar sólo el primer campo puede perder
una solicitud recreada o vinculada por la tabla puente.

Al crear la solicitud en una sucursal ecommerce con el pedido identificado (`ecommerce_request_id`
en la petición o en la sesión), legacy-backend (`UserRequestService::handleEcommerceUserRequest`)
retoma la solicitud más reciente del mismo usuario vinculada a ESE pedido por la tabla puente, sólo
si sigue en 1, 3 o 9; si no la hay, o ya terminó, crea otra. Nunca reutiliza la de otro pedido ni
reabre un estado final. Sin pedido identificado sigue la búsqueda anterior por usuario y monto.

El total se obtiene de la orden guardada en `data` (`json_encode` del pedido, la palabra `config` y
la configuración). `EcommerceRequest::splitData` no corta en el primer `config`: ubica con un solo
recorrido (`endOfLeadingObject`, que salta los textos respetando escapes) la `}` que cierra el objeto con
que empieza `data`, toma como corte el `config` que la sigue (sólo con espacios en medio) y decodifica
ese prefijo una sola vez; si no decodifica, intenta `data` completo, sin configuración. Así un pedido con
esa palabra en un texto (un correo, una dirección) se sigue leyendo; el detalle que relee el front usa el
mismo corte. Si el total no es
numérico, finito y positivo, `orderTotalFromData` devuelve `null` (`validOrderTotal`, la misma regla
con la que el checkout acepta el pedido). `orderTotalForUserRequest` devuelve `null` sólo sin pedido;
con pedido y sin total válido lanza `InvalidOrderTotalException` (422) en vez de dejar seguir con el
monto del navegador, así que el listado y la validación del monto al elegir rechazan esa solicitud.
Ese 422 exige revisar el pedido, no inventar un monto desde un dato del navegador.

## El canal de tienda tiene precedencia y gobierna el monto

`OnboardingOrigin::resolve` recibe dos booleanos y mira el vínculo ecommerce antes que la
autenticación; el vínculo lo calcula el llamador con `existsForUserRequest` (en la selección de entidad,
`UserRequestService`; en el listado, `LenderListingService::alliedBranchForResponse`, con
`OnboardingOrigin::locksAmountFor`).
Con pedido devuelve `ECOMMERCE` incluso si viaja sesión de asesor. Sólo sin pedido distingue
`ADVISOR` y `SELF_SERVICE`. `isCustomerPresent` es falso únicamente para asesor;
`locksAmount` es verdadero únicamente para ecommerce.

El loader del listado relee el pedido por solicitud: con contexto ecommerce ignora el
`?amount=` recibido y usa el total positivo del pedido o cero para que el backend resuelva.
En `LenderListingService` el total del pedido (`EcommerceRequest::orderTotalForUserRequest`)
prevalece sobre el monto de entrada; sólo sin pedido se usa el de entrada. Si hay pedido pero su
total no es válido, no cae al monto de entrada: lanza `InvalidOrderTotalException` (422).
El tema `lender-listing` detalla esa entrada. No extrapolar este bloqueo a una garantía
de todos los endpoints de escritura ni usar una sesión abierta para reclasificar el canal.

## El link «Volver a la tienda» prefiere backUrl

`storeBackUrlOf` del wizard (`ecommerce-context.server.ts`) prefiere `backUrl` y cae en `returnUrl`;
lee los dos del detalle del pedido (`buildEcommerceRequestDetailData`). El `backUrl` es a dónde vuelve
el comprador si sale a pagar con otro medio, y viaja dentro del JSON del pedido en `data` como
`back_url`:

- con la URL armada, el checkout manda `b` como `backUrl` en el create; `CreateEcommerceRequest` lo
  acepta opcional y `unserializeCreateEcommerceRequest` lo decodifica como la `returnUrl` y lo filtra
  con `storeUrlOrNull` (`EcommerceRequestService.php:740-742`); el orquestador lo guarda en el pedido
  después de verificar la firma del comercio, que sigue siendo sobre el `o` recibido (`:558-564` la
  firma, `:576-578` el guardado);
- con `payment-link`, `back_url` debe ser una URL `https://` (`CreatePaymentLinkRequest.php:49`) y
  queda en el pedido sólo si llegó.

El detalle y la respuesta del create devuelven `backUrl` sólo si es una URL absoluta `http` o `https`
(`storeUrlOrNull`); vacía, sin protocolo o con otro esquema llega como `null`, y entonces el link
lleva a la `returnUrl` de la tienda, que suele ser la confirmación del pedido. Los pedidos guardados
antes de este cambio por la URL armada no tienen `back_url`.

Ese destino lo usan el link del listado vacío (`available-lenders.tsx`) y la salida a la tienda de
todo el flujo `/ecommerce/…` (`EcommerceStoreExit`, que lo pide a `/api/ecommerce/order-state` por
solicitud o por `erId`): un link «¿Prefieres pagar de otra forma? Volver a la tienda» al pie de cada
pantalla salvo el listado y la de crédito aprobado, y el botón de la pantalla que tapa el flujo cuando
la tienda canceló el pedido.
