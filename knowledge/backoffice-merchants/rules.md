# Comercios en el backoffice nuevo

El backoffice nuevo es la aplicación `apps/backoffice` de `frontend-monorepo`, y es lo que reemplaza al admin de
`legacy-application` (tema [`admin-panel`](knowledge:admin-panel) y, para el alta vieja,
[`merchant-onboarding`](knowledge:merchant-onboarding)). Este tema describe lo que hay en `main` de cada repo, que ya
incluye el trabajo de CORE-562: crear el comercio y configurarlo (entidades, reglas, credenciales, flags, marca, el
asesor de prueba y los usuarios del comercio) desde el backoffice. Las pantallas equivalentes del admin viejo quedaron
cerradas para el perfil Administrador (ver [`merchant-onboarding`](knowledge:merchant-onboarding#el-admin-anterior-tiene-su-propia-alta)).

## Quién atiende cada pantalla

El navegador nunca le pega directo a un servicio. El servidor del front (React Router, el «BFF») publica proxies en
`apps/backoffice/app/routes.ts`; para comercios atiende dos:

- `api/backoffice/*` → legacy-backend, con el prefijo `/api/backoffice` (`routes/api-backoffice-proxy.ts`).
- `backoffice/merchant-api-service/*` → `merchant-api` (`routes/api-merchant-api-proxy.ts`).

Además publica `backoffice/access-service/*`, `backoffice/pdf-mapper-service/*` y
`backoffice/self-manager-api/*` (`routes/api-self-manager-api-proxy.ts`, `SELF_MANAGER_API_UPSTREAM`) con el mismo
esquema. Los proxies usan `proxyWithStaffToken`: el BFF adjunta el token del usuario de staff, y el navegador no lo ve.
El prefijo `/backoffice/merchant-api-service` es el mismo con que el API gateway publica `merchant-api`
(`providers/merchants/merchant-api-url.ts`, `PREFIJO_DE_MERCHANT_API` / `resolveMerchantApiUpstream`). Fuera de local el
front va siempre al gateway; en local, a `MERCHANT_API_LOCAL_URL`, y sin esa variable el proxy responde 503.

En `main`, las pantallas de comercios son el listado (`merchants`), el alta (`merchants/new`, declarada antes de la ruta
con parámetro para que `new` no entre como id de comercio), la de superadministradores (`merchants/superadmins`) y la
ficha (`merchants/:merchantId`).

## Lo que hace legacy-backend con un comercio

`Modules/Backoffice/routes/backoffice.php`, con el prefijo `/api/backoffice`. Todo el grupo exige `cognito.token:staff`
(`EnsureCognitoAccessToken`, registrado en `app/Http/Kernel.php`): un access token Bearer firmado por el pool de
STAFF. También exige `ResolveBackofficeActor` (carga la fila de `users` que el gateway nombra en `x-principal-id` para
que la auditoría sepa quién escribió; sin un actor de staff responde 401), junto con `SetBackofficeAuditActor` y
`TraceBackofficeWrites`.

En `main`, sobre comercios (`Route::prefix('merchants')`):

- `GET /merchants`, `GET /merchants/filter-options`, `GET /merchants/{merchant}`, `GET /merchants/{merchant}/health` y
  `PUT /merchants/{merchant}`: el padrón (el listado trae `missingIntegrations`, las entidades que exigen credencial
  propia y no la tienen en ningún nivel), la ficha, la salud y la edición del comercio.
- `GET /merchants/{merchant}/branches`, `PUT /merchants/{merchant}/branches/{branch}`,
  `POST /merchants/{merchant}/branches/{branch}/seed` (`seedBranch`) y `POST /merchants/{merchant}/zones`:
  las sedes, la edición y siembra de una y las zonas.
- `GET /merchants/{merchant}/lenders`, `GET /merchants/{merchant}/lenders/available`, `POST /merchants/{merchant}/lenders`,
  `PUT` y `DELETE /merchants/{merchant}/lenders/{lender}` (`updateLenderByAllied`, `removeLender`),
  `GET /merchants/{merchant}/lenders/{lender}/removal-preview`, `GET /merchants/{merchant}/products`,
  `GET/PUT /merchants/{merchant}/activations`, `GET/PUT /merchants/{merchant}/extras` y `GET /merchants/{merchant}/ranking`.
- `GET /merchants/{merchant}/branches/{branch}/rules`, `PUT …/rules/{lender}/bureau`, `PUT …/rules/{lender}/hard`,
  `DELETE /merchants/{merchant}/branches/{branch}/rules/{groupRule}`, `GET /merchants/{merchant}/rule-scopes`,
  `GET/PUT /merchants/{merchant}/lenders/{lender}/rule-scope`, `POST …/rule-scope/reset`, `POST …/rule-scope/normalize`,
  `POST …/bureau-scope/normalize`, `GET /merchants/{merchant}/rules-overview` y `POST …/rules-overview/trigger`.
- `GET/PUT /merchants/{merchant}/lenders/{lender}/credential`, `DELETE …/credential/key`,
  `POST /merchants/{merchant}/lenders/{lender}/integration-request`, `GET/POST /merchants/{merchant}/corporate-users`,
  `GET/POST /merchants/superadmins`, `GET/POST /merchants/{merchant}/test-advisor` (con `…/ecommerce` y `…/password`),
  `GET/POST /merchants/{merchant}/ecommerce`, `PUT/DELETE /merchants/{merchant}/ecommerce/{branch}` y
  `GET /merchants/{merchant}/ecommerce/{branch}/credential`.
- `GET /merchants/{merchant}/logo` (`markerLogo`): lo que el mapa del listado pone dentro del pin;
  `POST /merchants/{merchant}/logo` y `POST /merchants/{merchant}/images/{imagen}` (`updateImage`).
- `POST`, `DELETE` y `PUT …/footnote` en `/merchants/{merchant}/app-banner`: la foto del banner de la app.
- El cambio de equipo por garantía, en `DeviceSwapsController`: `GET /merchants/{merchant}/devices`,
  `GET …/devices/{userRequest}`, `GET …/devices/{userRequest}/imei-check` y `POST …/devices/{userRequest}/swap`
  (`start`: pide el cambio y manda el OTP al titular) sobre los créditos con IMEI del comercio; y
  `GET /merchants/{merchant}/device-swaps`, `GET …/device-swaps/{swap}`, `POST …/device-swaps/{swap}/confirm`,
  `POST …/retry-release` y `POST …/retry-undo`: el historial, la confirmación y el reintento de lo que quedó
  pendiente en la plataforma de bloqueo. Cada una necesita su ruta y su permiso en el API gateway.

No tiene ruta para crear un comercio ni una sede física. merchant-api sí expone su propia creación
(`POST /merchants` y `POST /merchants/:merchant_id/branches`, en `internal/modules/merchant/module.go`).

## La ubicación de las sedes es de merchant-api

`legacy-backend` (`Modules/Backoffice/routes/backoffice.php`) no expone rutas para consultar o escribir ubicaciones de
sedes (`allied_locations`). En `main`, `merchant-api` sirve las ubicaciones (`internal/modules/merchant/module.go`):

- `GET /v1/merchants/:merchant_id/branches/locations`
- `GET /v1/merchants/:merchant_id/branches/:branch_id/location` y `…/location/history`
- `POST …/location/resolve`
- `PUT …/location/confirmation` y `DELETE …/location/confirmation`

Además de `GET /v1/merchants/creditop-x` y `GET /v1/merchants/storefronts`, `merchant-api` también expone el padrón,
alta y edición de comercios y sedes (`GET/POST /v1/merchants`, `PUT /v1/merchants/:merchant_id`,
`GET /v1/merchants/alta-catalogs`, `GET /v1/merchants/filter-options`, `GET /v1/merchants/:merchant_id/cities`,
`POST /v1/merchants/:merchant_id/branches`, `PUT /v1/merchants/:merchant_id/branches/:branch_id`), reglas por sede,
zonas, costos por entidad, imágenes, activaciones, entidades del comercio, `rule-scope`, credenciales, tiendas
(`storefronts`) y gobernanza de disparador.

## El gateway del backoffice

En `infrastructure`, `environments/development/api-gateway-backoffice/terragrunt.hcl` publica
`backoffice-api.dev.creditop.com` (stage `dev`). Las rutas protegidas pasan por el authorizer `backoffice-authorizer`,
la lambda `backoffice-cognito-authorizer-development`, que decide endpoint por endpoint. Detrás de las rutas
`{proxy+}` el `routeKey` es el mismo para todos los endpoints, así que en development y en prod el authorizer cachea
por token, método HTTP y path (`identity_sources`: `$request.header.Authorization`, `$context.httpMethod`,
`$context.path`). El gateway reescribe el host hacia el servicio interno y agrega cabeceras que salen de lo que
devuelve el authorizer.

En `development`, las cinco cabeceras `x-cognito-identity-id`, `x-cognito-username`, `x-user-profile-id`,
`x-principal-id` y `x-user-id` (estas dos últimas con `$context.authorizer.principal_id`) se declaran una sola vez en
el mapa `authorizer_request_parameters` de `backoffice-authorizer`, y el módulo `api-gateway` las aplica a todas las
rutas que usan ese authorizer; cada ruta lleva solo `overwrite:header.host` y `overwrite:path`. En
`routes_backoffice_legacy`, todo el backoffice legacy va detrás de cinco rutas comodín por método (`GET`, `POST`,
`PUT`, `PATCH` y `DELETE /legacy-api/backoffice/{proxy+}`, sin `ANY` ni `OPTIONS` para no devolver 401 al preflight
CORS): el authorizer resuelve el endpoint por método y path contra `authz-policies` y niega lo que no esté en ella.

En `prod` (`environments/prod/api-gateway-backoffice/terragrunt.hcl`, `backoffice-api.creditop.com`, stage `prod`,
authorizer `backoffice-cognito-authorizer-production`) también existe `authorizer_request_parameters`, con cuatro
cabeceras: `x-cognito-identity-id`, `x-user-profile-id`, `x-principal-id` y `x-user-id` (esta última con
`$context.authorizer.principal_id`); no hay `x-cognito-username`. `routes_backoffice_legacy` lleva las rutas públicas
`/legacy-api/auth/…` (`password-policy`, `forgot`, `forgot/confirm`, `login`, `refresh`, `register`,
`register/confirm`, `resend`, `reset` y `verify-code`, con `authorizer_name = null`) y las mismas cinco rutas comodín
`/legacy-api/backoffice/{proxy+}`, todas hacia `legacy-backend.production.internal.creditop.com`.

Las rutas de `routes_backoffice` en prod (servicios como messaging-service, access-service o merchant-api-service)
siguen repitiendo las cabeceras de identidad en su `request_parameters`: `x-cognito-identity-id` y
`x-principal-id` siempre, y `x-user-profile-id` en todas salvo las de `access-service` y las cinco de ubicación de
sucursales de `merchant-api-service` (`…/branches/locations`, `…/{branch_id}/location`, `…/location/resolve` y el
`PUT`/`DELETE` de `…/location/confirmation`); las dos rutas de campañas de WhatsApp suman `x-user-id`.

- En dev, lo de legacy-backend va al host `leg-lab.develop.internal.creditop.com`: el despliegue de la rama `lab`, no el de
  `develop` ni el de `qa`. La base es la compartida de dev, qa y staging.
- En dev, lo de `merchant-api` va a `merchant-api.develop.internal.creditop.com`.

El front de dev es `backoffice.dev.creditop.com`, y el de producción, `backoffice.creditop.com`, con su gateway
`backoffice-api.creditop.com`.

## El alta va a merchant-api

El formulario de `merchants/new` (`CreateMerchantView`) manda `POST /merchants` al proveedor de datos «merchants» del
front, que lo resuelve con `handleAlta` contra `merchant-api` (`/v1/merchants`, y antes `/v1/merchants/alta-catalogs`
para lo que pide el país como identificador tributario y la lista de KAM). Crear el comercio y crear un punto de venta
son lo único que `merchant-api` escribe de un comercio; configurarlo sigue entrando por las rutas de legacy-backend de
arriba. Si viene un logo, el front lo sube después con `POST /merchants/{id}/images/logo`, y un fallo ahí no deshace el
alta: la ficha queda con la sección de marca para reintentarlo. Al terminar, el front lleva a la ficha, donde la salud
dice qué falta configurar.

El alta no deja al comercio listo para originar. Lo que queda por hacer va por las otras pestañas: prender entidades
(`POST /merchants/{m}/lenders` exige `activationMode` y los costos), sus reglas por sucursal, la tenant y el bloqueo de
equipos en Extras (`PUT /merchants/{m}/extras`) y los flags. ⚠ Un comercio nuevo nace **sin filas en `allied_flags`**, y
sin fila un flag vale `false` aunque el código del formulario diga que por defecto se pide: el comercio no pide la
fecha de expedición ni la información laboral hasta que se prenden en la pestaña Flags (trampa F-252 en
`knowledge/traps/traps.md`). Esa pestaña avisa antes de guardar si un cambio lo ve el comprador, y frena «Forzar a
Refactor» a nivel de comercio cuando una sucursal vende por ecommerce, porque ese flujo todavía no existe en el front
nuevo.

## El asesor de prueba y los usuarios del comercio

El alta no crea el asesor de prueba. Se crea a pedido en la pestaña Usuarios corporativos, en el panel «Asesor de
prueba» (`TestAdvisorPanel`): «Crear asesor de prueba» llama a `POST /merchants/{m}/test-advisor`, que en
legacy-backend corre `TestAdvisorProvisioner::provision`. Crea, como lo hacía el admin viejo, la sucursal física
`p<hash>-fake`, el asesor Comercial `c<hash>-fake@` con su cuenta en el pool de comercios, y la sucursal ecommerce
`e<hash>-fake` con hash `e<hash>`. El panel muestra el correo con el que se entra y los dos puntos de venta. «Clave
nueva» (`POST …/test-advisor/password`, `resetPassword`) fija una clave en el pool (crea la cuenta si faltaba) y en
`users.password`. Si el ambiente define la clave compartida de los asesores de prueba, vuelve a poner ésa y la marca
`passwordFixed`; si no, genera una aleatoria y la devuelve para mostrarla. Como el asesor de prueba es uno por comercio,
una clave aleatoria nueva deja sin efecto la anterior para cualquiera que la usara (la clave compartida:
[`merchant-onboarding`](knowledge:merchant-onboarding#la-clave-del-asesor-de-prueba-puede-ser-compartida-por-el-ambiente)).

`POST /merchants/{m}/corporate-users` (`MerchantCorporateUsersService::create`) es el alta de una persona del comercio,
y es otra cosa:

- Acepta los perfiles Comercial (4), Superadmin comercio (6) y Admin comercio (7). Un Comercial va atado a
  exactamente un punto de venta del comercio, y uno apagado o de otro comercio se rechaza.
- El documento y el celular se guardan con el perfil adelante (`4-<número>`, `CreateCorporateUserRequest::conPerfil`),
  así la misma persona puede tener un usuario por perfil sin chocar con su fila de cliente.
- La contraseña en la base es el hash del número de documento que se escribió.
- **No crea cuenta en Cognito**: el usuario queda sólo en la base, y el panel lo lista con `hasCognitoId` para saber
  si ya la tiene.

Para probar un comercio, el asesor de prueba es el camino corto: su cuenta en el pool sale con el alta.

## Para automatizarlo

Una herramienta que quiera hacer por API lo que hace el backoffice necesita un access token del pool de STAFF y que
su usuario tenga fila de staff en `users`, porque si no, `ResolveBackofficeActor` responde 401. Por el gateway, el
authorizer además decide ruta por ruta. El BFF del front no sirve de atajo: toma el token de la sesión del navegador.
