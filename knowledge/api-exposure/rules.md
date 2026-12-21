# Qué le llega a legacy-backend desde internet y en quién confía

legacy-backend no tiene dominio público: vive detrás de un balanceador INTERNO de la VPC
(`legacy-backend.production.internal.creditop.com`). Desde internet sólo se llega por los dos API Gateway de prod, y
sólo a las rutas que cada uno publica una por una. Todo lo demás (el wizard, legacy-application, el portal, los
microservicios) lo llama por dentro de la red. De esa división salen las tres reglas de abajo: quién pone la
identidad, qué confía el backend y qué límites hay. Ariete los simula leyendo estos mismos archivos
(`ariete/CLAUDE.md` §«El gateway simulado»).

## Los dos gateways y lo que publican

Están en el repo `infrastructure`, uno por archivo de terragrunt:

- **El de clientes** (`environments/prod/api-gateway`): la app móvil y la tienda. Publica rutas `/legacy-api/…` una por
  una (57 al 2026-12-18) y reescribe cada una a su ruta del backend (`overwrite:path`, de `/legacy-api/x` a `/api/x`).
  Su authorizer es `customer-authorizer` (la lambda `cognito-authorizer-production`, que valida el token de Cognito
  del cliente); las rutas sin authorizer son públicas: el envío y la validación del código del registro, el alta, los
  prerregistros de comercios, el enlace de pago y el estado de una orden de tienda, y los avisos de Wompi y de Brilla.
- **El del backoffice** (`environments/prod/api-gateway-backoffice`, dominio `backoffice-api.creditop.com`): el login
  y la recuperación de clave, públicos, y el comodín `/legacy-api/backoffice/{proxy+}` (GET, POST…) con
  `backoffice-authorizer`, que reescribe a `/api/backoffice/…`. El comodín NO alcanza otras rutas del backend: el
  prefijo `backoffice/` va siempre delante.

Lo que no está en ninguno de los dos no se alcanza desde internet. Por ejemplo, el desembolso con IMEI
(`api/loans/{,customer/}requests/device/{id}/disburse`), el bloqueo manual (`api/partners/*`), el detalle de admin
(`api/loans/admin/*`) y el intento de pago de cuota del wizard (`api/loans/payments/intent`) no están publicados.

El wizard tampoco pasa por el gateway: su build de producción apunta `VITE_API_URL` al nombre interno
`http://legacy-backend.inertia-production`, así que llama al backend desde su servidor, dentro de la VPC.

## La identidad la pone el gateway

En las rutas con authorizer, el gateway PISA (`overwrite`) las cabeceras de identidad con lo que devolvió el
authorizer: `x-user-id` (el `internal_id`, el `users.id`) y `x-cognito-identity-id` (el `sub` de Cognito); el del
backoffice pone además `x-user-profile-id` y `x-principal-id` para todas sus rutas. Lo que mande quien llama con ese
nombre no llega. Antes era `append` y llegaban las dos («la del cliente,la real»); por eso `ResolveCognitoUser` y
`VerifyCreditOwnership` todavía rechazan un `x-user-id` repetido o con coma.

Algunas rutas pisan sólo `X-User-Id` (los datos y la baja del usuario del registro móvil): `x-cognito-identity-id`
pasa como lo mandó quien llama. No es un hueco mientras el authorizer entregue `internal_id`, porque
`ResolveCognitoUser` busca primero por `x-user-id` y sólo si no encuentra a nadie mira el de Cognito.

## Dentro de la VPC el backend confía en quien llama

`auth.cognito` (`ResolveCognitoUser`) no valida ningún token: lee `x-user-id` (y, si no resuelve, `x-cognito-identity-id`)
y entra como esa persona. Nunca rechaza; el 401 lo pone `customer.session` en las rutas que lo llevan. Es correcto
detrás del gateway, que pisa esas cabeceras, pero por dentro de la red cualquiera que llegue al backend puede decir
ser cualquiera, y el portal web lo hace así a propósito (sólo con `x-cognito-identity-id`).

Y hay rutas sin ninguna identidad que sólo llaman otros servicios: el desembolso con IMEI (lo llama el servidor del
wizard), el bloqueo manual de equipos y el detalle de admin (los llama legacy-application, sin credencial). Su única
protección es no estar publicadas. Las que sí se protegen entre servicios usan una llave compartida, como los
comprobantes de pago (`EnsurePaymentVouchersInternalKey`: `Authorization: Bearer` comparado con `hash_equals`).

## La propiedad del crédito

Los ids de las solicitudes son consecutivos, así que con una sesión válida cualquiera basta cambiar el número de la URL
(el ataque más común a una API de crédito). `VerifyCreditOwnership` (CRED-527) compara el dueño de la solicitud de la
URL con quien llama: ajena o inexistente da el mismo 404 `CREDIT_NOT_FOUND`, para no confirmar qué ids existen; un
`x-user-id` repetido, 401. Esos casos se bloquean siempre. El que llega sin usuario resuelto (`actor_unresolved`) va
en SOMBRA por defecto (`loans.credit_ownership_actor_unresolved_mode`): pasa y queda en el log, porque el portal y la
app tienen formas legítimas de no resolverse; las rutas que piden `:enforce` lo rechazan igual.

Lo llevan las rutas de cliente de los créditos de consumo (`consumer/credits/{id}/…`: fechas, plazo, documentos,
descuento por pago anticipado, valor a pagar) y las de originación de la app (`requests/{id}/next-step` y
`requests/{id}/origination/*`, en `enforce`). El resumen de deuda (`customer/{user_id}/debt-summary`) lo hace en el
controlador: un id que no es el de quien llama da 404.

## Los límites: por número y por cliente, no por origen

- **El código del registro móvil** (`onboarding/mobile/send-otp-code` y `validate-otp-code`, públicos):
  `LimitOtpByPhoneNumber` deja 3 envíos por número cada 15 minutos y 10 por día, y 5 validaciones cada 15 minutos.
  Vive en un Redis propio y, si Redis no contesta, deja pasar todo (a propósito, para no dejar a nadie sin código).
- **Las acciones de originación de la app**: `ThrottleOriginationActions`, 30 por minuto por cliente (por IP si no hay
  usuario). No usa `throttle:` en la ruta a propósito: Laravel lo correría antes de resolver al usuario, y detrás del
  gateway la IP es la de quien reenvía, así que todos los clientes compartirían el cupo.
- **Lo que no hay**: un límite por origen. El grupo `api` del backend no trae `throttle`, el gateway de clientes no
  tiene WAF ni throttling (el WAF con reglas de tasa del OTP es el del balanceador de legacy-application) y un límite por
  IP en el backend contaría a todos juntos. Así, pedir el código para muchos números distintos, uno por pedido, no
  encuentra tope: cada uno es un SMS que se paga («SMS pumping»).
