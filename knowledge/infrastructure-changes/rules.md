# Infraestructura: cómo se propone y se aplica un cambio

El repo `infrastructure` (Terraform + Terragrunt) declara los recursos de AWS de las cuentas de
development y producción. Su README es la regla de contribución del equipo de infra y pide pasárselo
a un agente antes de pedirle cambios: lo que sigue lo resume, y ante una duda manda el README de `main`.

## Qué es el repo y qué cuentas maneja

Hay dos ambientes, cada uno en su cuenta y siempre en `us-east-2`: `environments/development` (cuenta
`697767917359`, perfil `creditop-dev`) y `environments/prod` (cuenta `299276669008`, perfil
`creditop-leg`). Cada carpeta de `environments/<ambiente>/` es un stack de Terragrunt independiente; el
backend, el provider y los tags los genera el `root.hcl` del ambiente, no se declaran en cada stack.
La lógica reutilizable vive en `modules/` y los valores de cada ambiente en `environments/`.

## Un cambio entra por PR; development e internal se aplican al mergear, prod a mano

1. Rama desde `main` actualizado; nunca push directo a `main`.
2. PR. Cada ambiente tiene su workflow (`development.yml`, `production.yml`, `internal.yml`), que se dispara en el PR
   por los paths de su ambiente (`environments/development/**`, `environments/prod/**` o `environments/internal/**`),
   por `modules/**` o por un cambio en su propio archivo de workflow. En el PR corren primero `pre-commit.yml` y
   `guard-single-environment.yml`, y sólo si los dos pasan, `terragrunt run --all plan` de ese ambiente
   (`terragrunt-run.yml`); el plan se revisa entero. Mientras el PR es borrador (draft) no corre nada de eso:
   pre-commit y el guard se saltan y, con ellos, el plan. Corren cuando el PR se marca listo para revisión
   (`ready_for_review`) y en cada push que le sigue.
3. Nadie mergea su propio PR sin revisión del equipo de infra. Los cambios en `.github/` tienen dueño en `CODEOWNERS`
   (`@Creditop-SAS/admins`).
4. El `apply` depende del ambiente. En **development** e **internal**, mergear SÍ despliega: el push a `main` que toca
   sus paths (o `modules/**`) corre `terragrunt run --all apply` solo, y también se puede lanzar a mano
   (`workflow_dispatch`) desde `refs/heads/main`. En **production** el workflow del PR (`production.yml`, «Production
   Plan») sólo hace el plan: el apply está aparte, en `production-apply.yml`, que se lanza a mano
   (`workflow_dispatch`) y sólo aplica desde `refs/heads/main`; mergear no despliega prod. Los applies de un mismo
   ambiente se serializan (`concurrency` por ambiente, sin cancelar el que está en curso).

No se corre `terragrunt plan`, `apply` ni `destroy` en local, ni se propone como paso: el trabajo local es editar
archivos. Como en development e internal el merge aplica, el plan del PR es la última revisión antes de que el cambio
llegue a la cuenta. Los cambios en recursos base (VPC, RDS, DynamoDB, S3, KMS, SQS, Cognito, WAF, IAM compartido) se
conversan con infra antes de abrir el PR, y un `destroy` o un reemplazo de un recurso con datos pide la confirmación
explícita del dueño de infra.

## Un PR toca un solo ambiente: primero development, después prod

El workflow reutilizable `guard-single-environment.yml` (job «Guard single environment per PR»), que llama cada workflow de ambiente en el PR, falla si el PR cambia `environments/development/**` y `environments/prod/**` a la vez, o `environments/internal/**` junto con cualquiera de los otros dos. Si falla, el plan no corre (depende del guard y de pre-commit). El orden es: un PR para development, se aplica (al mergear) y se valida allí, y la promoción a prod va en otro PR que sólo toca `environments/prod`. Al promover se copia del equivalente de **prod**, no del de development: cambian cuenta, ARNs, hostnames (`*.production.internal.creditop.com`) y secrets.

Un cambio en `modules/**` dispara el plan de los tres ambientes (development, production e internal: los tres workflows incluyen `modules/**` en sus paths), y hay que comprobar que ninguno tenga diff inesperado. Al mergearlo se aplica solo en development e internal; prod espera su `workflow_dispatch`.

## Mergear: un PR a la vez, con la rama al día

Las reglas de `main` no están en el repo (son un ruleset de GitHub; leídas con
`gh api repos/Creditop-SAS/infrastructure/rules/branches/main` el 2026-12-15): piden la rama **al día con `main`**
antes de mergear, una aprobación, y la aprobación **posterior al último push**; un push nuevo la descarta. Como infra
mergea seguido, una rama aprobada queda atrás enseguida: «Update branch» es un push, se cae la aprobación y hay que
pedirla de nuevo, y después mergear sin esperar.

Por eso un cambio que necesita varios PRs se abre **de a uno**: el siguiente, cuando el anterior está mergeado y
aplicado (lo pide el equipo de infra). Dos PRs abiertos a la vez terminan uno desactualizado, y dos planes o applies
del mismo ambiente al mismo tiempo chocan en el lock del state: el backend es S3 con `use_lockfile`, y el que llega
segundo falla con `Error acquiring the state lock` (`PreconditionFailed`), aunque no toque esos stacks.

**Un servicio de ECS con un secreto nuevo son dos PRs.** El módulo `ecs-application` lee el secreto de cada servicio
con un `data "aws_secretsmanager_secret"` al planear: si el secreto se crea en el mismo PR, el plan falla con
`couldn't find resource`. Primero va el PR con el secreto (y lo demás que el servicio necesita: ECR, bucket, host),
se aplica, y después el del servicio. Un servicio sin `secret` (con sus variables en `environment`) entra en un solo PR.

## Las herramientas internas sólo responden a la VPN

El ALB de `internal-tools` (cuenta interna) es público (`internal = false`) y sirve `*.creditop.com`, pero sólo acepta
las IPs de su `cidr_blocks`: el módulo crea una regla de entrada por cada una. Entre ellas está la salida de la VPN,
así que una herramienta ahí es «interna» por la red, sin login, aunque su dominio sea público; las que lo piden suman
Google en el balanceador (`oidc`). Lo que llama desde la cuenta de development (legacy-backend, pre-approvals-service)
sale por el NAT de esa cuenta: su IP (`16.58.21.90/32`) ya está en la lista, agregada para llegar a `mimic-service`
(`mimic.creditop.com`). La lista contiene además otras salidas (IPs `/32`), cada una como entrada propia de
`cidr_blocks`. Cualquier otra salida que deba llegar hay que agregarla a `cidr_blocks`.

## Qué se exige dentro del PR

- Alcance mínimo: sólo lo que el PR necesita; no reordenar listas, reformatear ni «limpiar» código ajeno.
  Las listas se anexan al final (`services[]`) o en orden alfabético (ECR, secrets).
- Sin comentarios nuevos en HCL, YAML ni código; las explicaciones van en la descripción del PR. Los
  comentarios que ya estaban se conservan.
- Sin secretos en el diff: se declara el nombre del secret y el valor se carga fuera del repo.
- IAM de mínimo privilegio, nada interno expuesto a internet, versiones fijas, y README al día en el
  módulo cuyos inputs u outputs cambian.
- pre-commit pasa (`terraform_fmt`, `terragrunt_fmt`, fin de archivo, espacios, conflictos, YAML), y la
  descripción dice qué cambia, por qué y qué se verificó.

## Publicar una ruta en el API Gateway

Las rutas públicas viven en `environments/<ambiente>/api-gateway/terragrunt.hcl` y
`environments/<ambiente>/api-gateway-backoffice/terragrunt.hcl`, dos unidades del mismo módulo `modules/api-gateway`,
repartidas en cuatro listas de `inputs`: `routes`, `routes_customers`, `routes_backoffice_legacy` y `routes_backoffice`.
En `prod`, `api-gateway` lleva sólo `routes` y `routes_customers`, y las dos de backoffice (con las
`/legacy-api/auth/…`) están en `api-gateway-backoffice`; en `development`, `api-gateway` también lleva sólo `routes`
(donde todavía siguen las `/legacy-api/auth/…`) y `routes_customers`, ya sin `routes_backoffice_legacy`,
`routes_backoffice` ni `backoffice-authorizer`. El `backoffice-authorizer` vive sólo en las unidades
`api-gateway-backoffice` de los dos ambientes. El módulo junta las cuatro listas con `concat` y las indexa por
`route_key`; se separan para que cada input quede bajo el límite de 128 KB de una variable de entorno. Las de
legacy-backend para ecommerce, mobile-onboarding y `debt-summary` están en `routes`. Cada ruta es un objeto con
`route_key` (método y ruta pública, por ejemplo `POST /legacy-api/ecommerce/payment-link`), `method`,
`authorizer_name` (`null` cuando la autenticación la hace el backend, como el token de sucursal de las rutas
server-to-server de ecommerce; `customer-authorizer` o `backoffice-authorizer` cuando la hace Cognito) y
`request_parameters` con dos sobrescrituras: `overwrite:header.host` (el servicio interno que contesta, por el ALB
interno) y `overwrite:path` (la ruta en ese servicio, para legacy-backend con `/api/…`). Un parámetro de ruta seguido
de más segmentos se escribe con el `local` del archivo (por ejemplo `${local.order_key_var}`, `${local.placement_var}`,
`${local.user_request_id_var}` o, en prod, `${local.document_var}`), porque API Gateway ignora la forma sin llaves.

El backoffice de legacy-backend no se publica ruta por ruta: en las dos unidades `api-gateway-backoffice`,
`routes_backoffice_legacy` lleva una sola ruta comodín por método (`GET`, `POST`, `PUT`, `PATCH` y `DELETE` sobre
`/legacy-api/backoffice/{proxy+}`, con `overwrite:path` a `/api/backoffice/…`), todas con `backoffice-authorizer`.
El authorizer decide por método y ruta (su caché va por token, método y ruta) contra su tabla de permisos
(authz-policies) y niega lo que no esté ahí, así que un endpoint nuevo del backoffice de legacy pide su permiso en
esa tabla y no toca el archivo. Es una ruta por método y no `ANY` para que el preflight `OPTIONS` del navegador, que no
lleva `Authorization`, lo conteste el CORS del API y no un 401 del gateway.

Las rutas con `customer-authorizer` cuyo backend confía en la identidad que le llega (por ejemplo las de
`/legacy-api/v1/mobile-onboarding/…` y `POST /legacy-api/v1/mobile/ecommerce/store-link`) agregan dos
sobrescrituras más, tomadas del contexto del authorizer: `overwrite:header.x-user-id`
(`$context.authorizer.internal_id`) y `overwrite:header.x-cognito-identity-id` (`$context.authorizer.cognito_sub`).
Así un valor mandado por quien llama no llega al backend. No todas las rutas de cliente las llevan: tanto en `prod`
(`customer-authorizer` con `result_ttl_seconds = 300`) como en `development` (`result_ttl_seconds = 30`),
`GET /legacy-api/loans/debt-summary` (que además arma `overwrite:path` con `internal_id_expr`),
`GET /legacy-api/loans/customer/{user_id}/debt-summary` y
`GET /legacy-api/loans/requests/{user_request_id}/documents` pasan `overwrite:header.x-user-id` y
`overwrite:header.x-cognito-identity-id`, mientras que las otras cuatro rutas de
`/legacy-api/loans/requests/{user_request_id}/…` (`fee-number-options`, `payment-date-options`, `change-payment-date`
y `change-fee-number`) no pasan identidad. En ambos ambientes, `routes_customers` incluye además rutas de `identity`
(`/api/v1/identity/…`): las protegidas con `customer-authorizer` pasan `x-user-id` y `x-cognito-identity-id` (salvo
`GET …/account` y `…/verifications…`, que pasan `X-User-Id`; en `prod`, `POST /api/v1/identity/password/setup` suma
`overwrite:header.x-creditop-client-ip`), y las públicas (`authorizer_name = null`, como `sessions/not-me`,
`sessions/current`, `public/…` y `password-recovery…`) pasan `overwrite:header.x-creditop-client-ip`
(`$context.identity.sourceIp`) y limpian esas cabeceras con `remove:header.x-user-id` y
`remove:header.x-cognito-identity-id` (`"''"`). Una misma ruta de `sessions/current` puede tener variantes de
distinto tipo según el método: en `development`, `DELETE /api/v1/identity/sessions/current` es protegida, lleva
`customer-authorizer` y pasa `x-user-id` y `x-cognito-identity-id` tomadas del contexto del authorizer, sin limpiar
cabeceras ni pasar la IP del cliente.

La identidad que se pasa depende del servicio. Las rutas de form-service con `customer-authorizer`
(`/customers/form-service/v1/app-forms/{placement}` y `…/responses`, en prod) pasan sólo
`overwrite:header.X-User-Id`, sin `x-cognito-identity-id`. En el backoffice la identidad no se repite ruta por ruta:
el módulo acepta `authorizer_request_parameters`, sobrescrituras por nombre de authorizer que se aplican a toda ruta
que lo use (las de la propia ruta ganan), y las dos unidades `api-gateway-backoffice` lo usan para
`backoffice-authorizer`: `x-cognito-identity-id` (`$context.authorizer.cognito_sub`), `x-user-profile-id`
(`$context.authorizer.user_profile_id`), `x-principal-id` y `x-user-id` (las dos con
`$context.authorizer.principal_id`); en development, además, `x-cognito-username`. Así las de merchant onboarding
(`…/v1/onboarding-catalog` y `…/v1/admin/merchant-onboardings/…`) reciben también `x-user-id`, aunque en prod repitan
en la ruta las otras tres.

En `environments/prod`, las rutas de cliente bajo `/legacy-api/loans/customer/…` (consumer, revolving —incluida
`GET …/revolving/credits/{revolving_credit_id}/payment-info`—, `customer/payments/{reference}` con su `/receipt` y
las de originación bajo `customer/requests/…`), `GET /legacy-api/loans/debt-summary` y
`GET /legacy-api/loans/requests/{user_request_id}/documents` pasan esas mismas dos cabeceras con
`overwrite:header.x-user-id` y `overwrite:header.x-cognito-identity-id`, igual que `v1/mobile-onboarding`,
`v1/mobile/ecommerce/store-link` y las rutas protegidas de `identity` (salvo `GET …/account` y `…/verifications…`).
Las de originación son `GET …/customer/requests/active`, `GET …/customer/requests/{user_request_id}/next-step` y las
`…/customer/requests/{user_request_id}/origination/…`: `advance`, `confirm-amount`, `confirm-payment-schedule`,
`payment-date-options`, `confirm-payment-date`, `payment-schedule`, `documents`, `documents/{document}`, `signature`,
`otp/send`, `otp/resend`, `otp/verify` y `authorize`. A diferencia de consumer y revolving, que reescriben el path a
`/api/loans/consumer/…` y `/api/loans/revolving/…`, estas conservan el path con `customer/` (`/api/loans/customer/requests/…`);
usan `${local.user_request_id_var}` y, en `documents/{document}`, también `${local.document_var}`.
Las de `messaging-service` (`/api/v1/push/…` y `/v1/devices/push-tokens…`)
pasan sólo `overwrite:header.x-user-id`. Las demás rutas de cliente de `routes` y `routes_customers` que pasan
identidad (`onboarding/mobile/user-data`, `delete-user`, `identity` `account` y `verifications…`, financial-health,
entitlement, `merchant-api-service/…/storefronts` y `…/creditop-x`, preapprovals, self-manager-api, form-service) usan
`overwrite:header.X-User-Id`. En `api-gateway` de prod no queda ninguna con `append:`, que agrega el valor del
contexto al de la cabecera que ya venga en vez de reemplazarlo y por eso no da la garantía de `overwrite:`.

Un servicio sólo sale por el gateway si su ruta está declarada: que el backend tenga el endpoint desplegado no basta
(la excepción es el backoffice de legacy, que cubre el comodín). Una ruta que falta en el gateway responde 404 aunque
el backend la tenga, y la ruta publicada sin token responde lo que diga el backend (401 en las de ecommerce con token
de sucursal; las de ecommerce con `customer-authorizer` las rechaza el authorizer antes de llegar al backend).
Publicar en prod es el segundo PR del apartado anterior, con host `*.production.internal.creditop.com`.

## En development cada ruta elige su backend

En development el gateway público (`api.dev.creditop.com`) no manda todo `/legacy-api` a una sola rama:
cada ruta fija su `overwrite:header.host`. En `environments/development/api-gateway` las rutas de legacy-backend van
casi todas a `leg-qa.develop.internal…` (la rama `qa`); las `/legacy-api/auth/…` van a `leg-lab.develop.internal…`
(la rama `lab`) y `POST /recaudo/consulta` a `legacy-api-rec.develop.internal…`. Ninguna pega a
`legacy-backend.develop.internal…`, el servicio de la rama `develop`. El gateway de backoffice de development
(`backoffice-api.dev.creditop.com`, unidad `api-gateway-backoffice`) manda su legacy a `leg-lab.develop.internal…`
(por qué, en la sección siguiente). Para saber a qué rama pega una ruta pública de development hay que leer el host
de esa ruta, no suponerlo por el dominio. En prod las rutas de legacy van a `legacy-backend.production.internal.creditop.com`.

## El backoffice de development vive en la rama lab

En development el backoffice entero sale de la rama `lab`, el front y su backend:

- **El front**: en frontend-monorepo, `backoffice-dev.yaml` despliega cada push a `lab` (es lo que sirve
  `backoffice.dev.creditop.com`) y `backoffice-prod.yaml`, cada push a `main`. El backoffice no tiene despliegue desde
  `qa` ni desde `develop`.
- **El backend**: en legacy-backend, `main-lab.yaml` despliega cada push a `lab` al servicio ECS `legacy-backend-lab` del
  cluster `inertia-develop`, igual que `main-qa.yaml` despliega `qa` a `legacy-backend-qa`. En infrastructure ese
  servicio está declarado en `environments/development/ecs-application` (familia `legacy-backend-lab`) y el balanceador
  interno (`environments/development/internal-alb`) le da el host `leg-lab.develop.internal.creditop.com`.
- **El gateway**: `environments/development/api-gateway-backoffice` manda a ese host las diez rutas de
  `/legacy-api/auth/…` (el login del personal) y las cinco `/legacy-api/backoffice/{proxy+}` (`GET`, `POST`, `PUT`,
  `PATCH` y `DELETE`). Lo que no es legacy va a su servicio: `merchant-api`, `identity` y `entitlement`
  `.develop.internal…`.

Por eso apuntan juntos: una pantalla nueva que llega a `lab` del front llama rutas que llegan a `lab` de legacy-backend;
si el gateway apuntara a `qa`, las pediría a un código que todavía no las tiene. La base es la compartida de dev, qa y
staging: una migración corrida una vez la ven todas las ramas, pero cada una la lee con su código.

Lo que se sigue de ahí: `lab` y `qa` son dos líneas que git no sincroniza solas. Un cambio del backoffice que se prueba
en `lab` llega a `qa` (y desde ahí a producción) con su propio PR a `qa` o cuando alguien trae `lab` a `qa`; mientras
tanto las dos ramas divergen, en legacy-backend y en frontend-monorepo.

**El porqué no está escrito.** La página «Environments Sites» de Confluence (id 623837185, v4 del 2026-09-01) lo da como
excepción a la regla de ramas («backoffice (repo frontend-monorepo): DEV usa la rama lab, PROD la rama main») sin dar el
motivo, y los commits que lo armaron (el servicio y su secreto, 2026-08-11; el host corto `leg-lab` en la cuenta nueva,
2026-09-28, para que su target group no se llamara igual que el de `legacy-backend`) dicen qué hacen, no por qué. Lo
probable, sin confirmar: que el backoffice, una app nueva, se probara en development sin pasar por el ciclo de `qa` de
la originación. Lo saben quien creó el servicio (Daniel Sánchez, ops) y quien lleva el backoffice (Joel, CORE-562).

## Lo que no está en el repo

No todo AWS está en IaC. En prod quedan fuera, entre otros, el cluster ECS (`inertia-production`), el
cache, Cognito y el RDS de inertia; SES, ACM, AWS Organizations e IAM Identity Center son manuales en las
dos cuentas, y el DNS se administra a mano en Cloudflare (un hostname nuevo pide su registro aparte del
PR). Antes de referenciar un recurso con `dependency` hay que confirmar que está en el repo; uno creado
fuera se importa, no se declara como nuevo. La VPC nueva de prod (`creditop-production`) está declarada
pero los servicios siguen en la red anterior mientras dura la migración.
