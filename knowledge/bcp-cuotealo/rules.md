# Cuotéalo de BCP (Perú)

Cómo origina Creditop con Cuotéalo, el producto de BCP en Perú, en `main` de legacy-backend: el checkout por redirect
(consumo y vehicular), el id de la entidad por configuración, el sobre de ida con su moneda y su cifrado campo por campo,
la vuelta del cliente y qué preguntas abiertas del PRD de Confluence quedaron resueltas en el código. Describe el código
de la ref local de `main`; no certifica qué ids, credenciales, llaves ni `settings` tiene cargados cada ambiente. El país
del comercio y sus documentos: [country-context](../country-context/rules.md#pais-del-comercio). El simulador embebido
y por qué se ve en blanco en local: [F-232](../traps/traps.md#f-232).

## Un checkout por redirect, no una API

El monolito no llama a BCP. `App\Actions\Lenders\Bcp\Bcp::register` arma el carrito, cifra los campos que BCP marca y
devuelve un `PostRedirect`: un formulario con un único campo `data` (`CuotealoCheckoutPayload::FIELD`) que el front
postea él mismo, con navegación de página completa, a `services.cuotealo.checkout_url` (`CUOTEALO_CHECKOUT_URL`; por
defecto la URL de certificación `/inicio`). El asistente lo hace en `lender-redirect.tsx` con `submitPostRedirect`. Que
la respuesta traiga un `PostRedirect` es la señal genérica que prende ese camino en el front; no hay un `if` por id de
entidad.

No hay token ni preaprobado: `consult` devuelve una colección vacía (en `pre-approvals-service`, `bcp_consumo` y
`bcp_vehicular` son entidades manuales: [pre-approvals-service](../pre-approvals-service/rules.md)). El `operationId` lo genera Creditop: es el `order_id` de la
`LenderTransaction`, un UUID creado con `firstOrCreate` por (entidad, solicitud), así que volver a pedir el sobre reusa
la misma operación. El payload en claro queda en `lender_transactions.request`. Un pedido del sobre sobre una operación
ya cerrada lo corta `LenderPostRedirectController::closedOutcomeFor` (409), y uno vencido responde 410.

En el módulo Onboarding, `BcpService::supports` reconoce a consumo comparando contra `Bcp::lenderId()`.
legacy-application no arma el checkout ni recibe la vuelta: sólo lee el catálogo de autos de BCP de form-service para los
formularios dinámicos (`RequestDynamicFormsService`, `BCP_CARS_SOURCE`) y cuenta `bcp_rejected`, `bcp_cancelled` y sus
pares vehiculares como estados que cierran (`UserDisableGuard`).

## El id de la entidad sale de la configuración

`Bcp::lenderId()` lee `services.cuotealo.consumo_lender_id` (`CUOTEALO_CONSUMO_LENDER_ID`, **206 por defecto**) y
`BcpVehicular::lenderId()` lee `services.cuotealo.vehicular_lender_id` (`CUOTEALO_VEHICULAR_LENDER_ID`, **207 por
defecto**). La constante `Bcp::LENDER_ID = 206` sigue existiendo, pero su docblock dice que no se use para decidir: estuvo
quemada y en otro ambiente apuntaba a una fila inexistente. Los comentarios de `config/services.php` y de la migración de
simuladores dicen que en producción las filas son 198 (consumo) y 202 (vehicular); eso no se leyó en ninguna
configuración, sólo en esos comentarios.

Lo que no depende del id se resuelve por slug: la migración `2026_11_17_120100_seed_bcp_lender_simulators` siembra
`lender_simulators` para `bcp_consumo` (sin precarga) y `bcp_vehicular` (precarga `cuotealo_vehicular`) con la URL de
`services.cuotealo.simulator_url` (`CUOTEALO_SIMULATOR_URL`); fuera de producción cae a la de certificación y en
producción aborta si falta. Los formularios del vehicular se buscan por nombre en `form_types`.

## Consumo y vehicular son dos comercios ante BCP

BCP registra cada flujo como un e-commerce aparte, con su `ecommerceId` y su par de llaves: son dos entidades y dos
acciones (`Bcp` con `CuotealoEncrypter::FLOW_COMERCIO`, `BcpVehicular` con `FLOW_VEHICULAR`), cada una con su
credencial en `lender_allied_credentials` y su catálogo de estados (`BCP_PENDING`… y `BCP_VEHICULAR_PENDING`…). Las
claves de la credencial (`CREDENTIAL_KEYS`): `cuotealo_ecommerce_id` y `cuotealo_public_key` obligatorias,
`cuotealo_merchant_id`, `cuotealo_merchant_name` y `cuotealo_merchant_logo` opcionales; la vuelta exige además
`cuotealo_private_key`. Las `.pem` de `resources/keys/cuotealo` no son respaldo en tiempo de ejecución.

**Consumo** (`CheckoutPayload`) arma el sobre al seleccionar la entidad: con producto, una línea con su nombre, cantidad 1
y el monto (`hasDetail: true`); sin producto, el mínimo con `hasDetail: false`.

**Vehicular** (`VehicularCheckoutPayload`) no puede armarlo al seleccionar: los datos del vehículo los carga el asesor en
dos formularios dinámicos que viven en form-service (`bcp-vehiculo-paso-1` antes del simulador, `bcp-vehiculo-paso-2`
después). Si todavía no están, `register` atrapa `VehicleDataNotReady` y devuelve la transacción sin sobre; el sobre se
arma cuando el endpoint `post-redirect` lo pide. Según `VehicularCheckoutPayload`, el paso 1 trae vehículo, seguro,
comisión, valor, cuota inicial y bono, y el paso 2 chasis y motor (el docblock de `BcpVehicular` todavía ubica la cuota
inicial en el paso 2). `totalAmount` es `user_requests.amount`, que desde el paso 1 es lo financiado (valor − cuota
inicial − bono); `pricing.vehicleValue` sale del campo del valor. El bloque va dentro de `productDetails[]` con
`hasDetail: true`, `productType: Vehicular` (`PRODUCT_TYPE`), `assetInsuranceDetails`, `pricing`,
`vehicleProductDetails` y `sellerInfo`; chasis y motor topan en 30 caracteres y revientan en vez de truncar.

## El sobre de ida: moneda, comercio, cifrado y URLs de vuelta

`CuotealoCheckoutPayload::build` junta identidad, comercio y carrito:

- **Moneda**: `currency()` la toma de `countries.currency` del país del comercio y sólo acepta `PEN` o `USD`
  (`SUPPORTED_CURRENCIES`). Cualquier otra, o ninguna, lanza: el monto viaja sin conversión, así que mandar `COP` con el
  mismo número cobraría esa cifra en soles. Monto en cero también lanza (`amount()`).
- **Comercio**: `merchantId`, `merchantName` y `merchantLogo` salen de la credencial y, si no están, del comercio
  (`allieds.hash`, `allieds.name`, `allieds.image`); el logo cae además a `CUOTEALO_MERCHANT_LOGO` y, sin ninguno,
  lanza porque BCP lo marca obligatorio.
- **Cifrado**: `CuotealoFieldEncryption::apply` cifra uno por uno los campos de `ENCRYPTED_FIELDS` (identidad, comercio y
  todo el bloque del vehículo), con los decimales formateados a dos posiciones. `ecommerceId` va **en claro** por
  defecto (`services.cuotealo.encrypt_ecommerce_id` en falso): es lo que le dice a BCP qué llave usar. `CuotealoEncrypter`
  arma RSA-OAEP a mano y cifra con `OPENSSL_NO_PADDING`, con el hash OAEP en `sha256` y el de MGF1 en `sha1` por defecto
  (`CUOTEALO_OAEP_HASH`, `CUOTEALO_OAEP_MGF1_HASH`), y lanza si un valor supera el tope de la llave.
- **URLs de vuelta** (`redirectPath`, `backUrl`): en consumo son `{front_end_url}/entidad/retorno/{operationId}` y
  `{front_end_url}/entidad/cancelado/{operationId}` (`return_path`, `cancel_path`; el host sale del setting
  `front_end_url`, o `front_url_local` si `local_env` es 1). En vehicular son fijas: `{host}/lender/success`, con el
  setting `front_end_url` en producción y `services.cuotealo.flows.vehicular.return_host` en cualquier otro ambiente, y
  la cancelación va a la página pública de Cuotéalo (`flows.vehicular.back_url`).

## La vuelta: el canal manda y sólo APPROVE aprueba

BCP devuelve al cliente al asistente, y el servidor del asistente reenvía el `data` a
`POST api/onboarding/lenders/cuotealo/return` (`CuotealoReturnController`, sin Cognito, para red interna). Un error es
422 `cuotealo_return_unprocessable`, nunca 500. La pantalla de resultado consulta
`GET api/onboarding/lenders/cuotealo/return-status/{userRequestId}`. `CuotealoReturnResolver::resolve` decide:

- Busca la operación por `order_id` (de la URL o, si no viene, del `data` descifrado) y descifra con
  `cuotealo_private_key` de la credencial. Si hay `data` y su `operationId` no coincide (`hash_equals`), lanza.
- **Canal de cancelación**: siempre cancelado (solicitud a 8), con o sin `data`.
- **Canal de éxito sin `data`**: pendiente (10); sin `operationId` cifrado no aprueba.
- **`creditStatus`** `APPROVE` o `APPROVED`: aprobado (11), con `final_amount` = `user_requests.amount` y
  `request_number` = `order_id`, voucher (`VoucherController::generateVoucher`) y la entidad marcada como desembolsada
  (`updateDisbursedLender`, la sección de [lender-listing](../lender-listing/rules.md#el-ultimo-guardado-del-perfilamiento-es-lo-que-vio-el-cliente)).
  `REJECTED`/`DENIED` (6) y `CANCELLED`/`CANCELED` (8) quedan mapeados por defensa; cualquier otro valor queda
  pendiente (10) con aviso, sin adivinar.
- Una operación en estado terminal no se reescribe, una solicitud ya en 11 no retrocede, y `disbursed` nunca se escribe
  desde la vuelta (`OUTCOMES_FORBIDDEN_FROM_REDIRECT`): la llave pública es pública, así que el código acepta a sabiendas
  que un `data` forjado podría aprobar y deja la conciliación como control.

Cuando el asesor marca en la pantalla de resultado que BCP no dio oferta, `AlternateFlowRejectionController`
(`alternate-flow-rejected`) registra el rechazo en la transacción de esa entidad; si al cliente no le queda otra
entidad, la solicitud pasa a 6.

## El PRD de Confluence: qué preguntas cerró el código y dónde se aparta

DOCUMENTAL: Confluence «PRD Integración de Cuotealo BCP» (página id 633208833, versión 1, del 2026-07-31). Dejaba
siete preguntas abiertas a BCP. Contra `main`:

| pregunta del PRD | lo que hay en `main` |
|---|---|
| P7: ¿iframe o redirect? | las dos cosas, separadas: el **simulador** se embebe en un `iframe` (`entidad/simulador.tsx`, URL de `lender_simulators`) y el **checkout** es un POST de página completa (`submitPostRedirect`) |
| P1: autorización del iframe | no es código; el estado medido está en [F-232](../traps/traps.md#f-232) |
| P2: IPs de Perú en el WAF | no es código; nada en `main` lo resuelve |
| P3: `hasDetail` en vehicular | `true`, siguiendo los ejemplos del manual y no su tabla; consumo lo pone en `false` sólo sin producto |
| P4: dónde va el bloque vehicular | dentro de `productDetails[]` |
| P5: enum de `creditStatus` y abandono o vencimiento | sigue abierta: sólo `APPROVE`/`APPROVED` aprueban, la cancelación se decide por el canal y lo desconocido queda pendiente (10); no hay detección de abandono ni de vencimiento |
| P6: cuándo se captura la cuota inicial | antes del simulador, en el paso 1, que calcula lo financiado (`totalAmount`) |
| gate manual del asesor | existe como rechazo del flujo alterno (`AlternateFlowRejectionController`) |

Dónde se aparta del PRD:

- **Moneda**: el PRD pone `currency` = `PEN`; `main` la saca del país del comercio y acepta `PEN` o `USD`.
- **`productType`**: el PRD dice `VEHICLE_LOAN`; `main` manda `Vehicular`, según el código porque BCP lo pidió así.
- **Cifrado**: el PRD dice «RSA / ECB / SHA-256 / MGF1Padding» y marca `ecommerceId` como cifrado; `main` usa OAEP
  SHA-256 con MGF1 SHA-1 por defecto (configurable, sin confirmar con BCP) y manda `ecommerceId` en claro.
- **Vuelta vehicular**: el PRD describe la vuelta a `redirectPath`/`backUrl` del sobre; en vehicular `main` usa una URL
  fija registrada en BCP y la cancelación no vuelve al asistente.
- **Desembolso**: el PRD dice que BCP desembolsa a Creditop y Creditop abona al comercio a T+1; `main` pasa la solicitud
  a 11 con la vuelta aprobada y no registra ningún abono.

Lo que el PRD dice del negocio (piloto con concesionarios, link por correo y WhatsApp, administrador para el comercio,
tope de comisión del 6 %) no se verificó contra el código.
