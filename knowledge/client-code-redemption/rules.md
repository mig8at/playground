# Canje del código de preaprobado

Para retomar #94 sin confundir el código con una aprobación nueva. Cubre el receptor en
legacy-backend, el wizard y el receptor anterior en application. No documenta la emisión ni el
vencimiento del código: requieren revisar el servicio emisor. Tampoco prueba cupo vigente ni
disponibilidad de una entidad para un cliente concreto.

## El receptor admite dos formatos y consulta por comercio

`POST /api/onboarding/client-code/redeem` (detrás de `auth.cognito`, `RouteServiceProvider::mapApiRoutes`)
acepta cuatro dígitos históricos o dos letras y cuatro dígitos; convierte las letras a mayúsculas
después de validar. Sin sucursal para el hash responde `CCO002` (404).
`ClientCodeRedemptionService` resuelve el comercio desde `partner_branch_hash` y, antes de
consultar el código, pregunta a `OriginationGuard` si la sucursal y su comercio están habilitados
(`ClientCodeRedemptionService.php:127`). Si no, responde 403 con `CCO008` y
`error_subcode: ALLIED_DISABLED`, sin tocar el servicio de códigos; el wizard normaliza ese
rechazo a `ALLIED_DISABLED` (`client-code.repository.ts` con `toAlliedDisabledError`) y muestra
su mensaje propio. Si la consulta de habilitación no da un veredicto conocido, `blockReason` lanza
una excepción en vez del 403 (`OriginationGuard.php:77-78`). En `legacy-application`,
`Customer/ClientCodeController::confirmCode` consulta el código sin esa guarda
(`ClientCodeController.php:51-131`). Habilitado, consulta el código mediante `GenerateServiceProxyService`.
Exige ids positivos de usuario y entidad.
No obtiene la identidad del cliente de la sesión del asesor: proviene de la consulta del código.

Crea la solicitud antes de consumir el código y, al consumirlo, le pasa al servicio de códigos el id de esa
solicitud. Con el código ya consumido registra la traza de estado y enlaza el código con la solicitud
(`PurchaseCodeLink::record`); ninguno de los dos bloquea la redención: si fallan, sólo se registra el error.

Los errores se envuelven en el contrato del onboarding: `{success, message, errors: {success,
error_code, payload}}`; el éxito lleva ese mismo trío en `data`, con la solicitud, la entidad, el
comercio, la sucursal y los importes en `payload`.
Los fallos de consulta o consumo conservan el estado HTTP y mensaje del proxy; no asumir
que cada `CCO003` o `CCO006` tiene siempre un único estado HTTP.

## Se crea la solicitud antes de consumir el código

La solicitud nace en estado `9`, línea de crédito `1`, con usuario, comercio, sucursal y
entidad del canje; `corporate_user_id` queda en `null`. Si no llegan importes positivos,
`amount` queda en cero y `original_amount` usa el importe resuelto. Plazo, cuota y tasa
también nacen en cero: un canje exitoso no prueba que se haya seleccionado una oferta.

Primero se crea la solicitud y después se consume el código. En legacy-backend, si el consumo
devuelve un estado HTTP distinto de 200, se intenta borrar la solicitud y se devuelve el error. En
legacy-application el corte es `success` (2xx sin `success:false`), y el registro con el comentario se
inserta antes del consumo y se borra junto con la solicitud. Si el borrado
falla se registra; no prometer una transacción atómica con el servicio externo.
En legacy-backend el registro de estado se intenta sólo después del consumo y su fallo no
invalida el canje. Al consumir, `ClientCodeRedemptionService` le pasa al servicio de códigos el id de la
solicitud recién creada (segundo argumento de `consumeConfirmPlainCodeFacade`), que es lo que su consulta de
estado devuelve después a la app. Tras el registro de estado llama a `PurchaseCodeLink::record` (módulo
`Loans`, originación embebida) para vincular el código con la solicitud; igual que el registro, su fallo se
logea (sin el código ni el mensaje de la excepción) y no invalida el canje. Su comentario es
`CreditopXRequestHistory::CLIENT_CODE_RECORD_COMMENT` (mismo
texto en los dos monolitos), y la fila CREACIÓN del crédito lo busca para marcar `is_app`
(`appFlagFor`, espejado en los dos modelos `CreditopXRequestHistory`: en legacy-backend vía
`CreditBenefitResolver::forNewCredit`, en legacy-application en
`Admin/CreditopXRequestHistoryController::createFirstRegister`).

`appFlagFor` da `1` en dos casos: la propia solicitud lleva ese registro, o el mismo usuario tiene
en el mismo comercio otra solicitud con el registro, creada dentro de
`APP_CODE_REDEMPTION_WINDOW_MINUTES` (120) antes que esta y sin fila en
`creditop_x_requests_history` (el flujo del comercio terminó el crédito en otra solicitud). La
entidad no importa: el crédito puede salir con otra entidad que la del código. En los dos casos la
redención queda consumida en cuanto existe una fila `CREACIÓN` con `is_app = 1` de otra solicitud
del mismo usuario y comercio creada después de ella: un código marca un solo crédito, y la propia
solicitud canjeada nace sin la marca si otra compra ya la tomó. Sin ningún registro en la ventana,
el crédito canjeado nace sin la marca de app.

La marca entra en la elegibilidad del programa de beneficio (`requires_app_origin` en
`CreditBenefitResolver`, espejado en los dos repos) y es la única vía por la que una utilización
de cupo rotativo recibe programa (`CreditBenefitResolver::revolvingEligible`).

## El recorte del wizard depende de una marca de sesión

La ruta del código sólo se ofrece si el theme del comercio dice país `COL`
(`offersClientCode`); si no, el loader redirige al inicio y la action rechaza el POST. Pasa el
código en mayúsculas y manda importes sólo si el comercio los puso.
La pantalla llama al repositorio de canje y, al tener éxito, guarda
`clientCodeLender:<user_request_id>` en la sesión del funnel antes de redirigir al listado.
El loader de `available-lenders` lee esa clave y recorta las opciones antes de iniciar las
consultas de preaprobación por entidad. El backend sigue devolviendo el catálogo completo.

Sin marca no hay recorte. La sesión conserva sólo las `MAX_PER_REQUEST_KEYS` (20) marcas
`clientCodeLender:` más recientes: al canjear un código nuevo se podan las más viejas
(`session.server.ts:68`, `pruneKeysByPrefix`), así que una solicitud vieja retomada en el mismo
navegador puede quedar sin recorte. Si la entidad del código no aparece en las opciones, el filtro
conserva el listado completo. Por tanto, «el cliente siempre ve una sola entidad» no es una
garantía del comportamiento actual. Perder la cookie o no encontrar la entidad son casos
que deben comprobarse por separado en la tarea.

## El receptor anterior conserva cuatro dígitos y otro estado de sesión

En `legacy-application`, `Customer/ClientCodeController::confirmCode` valida `digits:4`, consulta
por el puente al backend, crea la solicitud y consume el código. A diferencia de legacy-backend,
inserta el registro con `CLIENT_CODE_RECORD_COMMENT` junto con la solicitud, antes del consumo;
si el consumo falla, su limpieza borra registro y solicitud. Tras el éxito guarda el estado del
flujo y marca `LoanFlow::markStarted`.

`ListLenderController::filterClientCodeFlowLenders` sólo usa `client_code.flow` cuando el id
de solicitud coincide; si falta la entidad en la lista, conserva la lista original.
No trasladar la clave del wizard al monolito anterior ni concluir que sus cuatro casillas
aceptan el formato de seis caracteres por haber cambiado el backend.
