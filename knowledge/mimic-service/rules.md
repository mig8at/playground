# Mimic: los proveedores externos simulados, y cómo probar la cascada con ellos

Fuera de producción, las centrales de riesgo, el OTP, la biometría, las APIs de las entidades y la formalización las
contesta **Mimic** (`Creditop-SAS/mimic-service`, `https://mimic.creditop.com`, detrás de la VPN), el servicio que
reemplaza a los lambdas de mocks. Este tema cubre qué contesta Mimic y cómo se le dicta, cómo elige `legacy-backend`
entre Mimic, su fixture y el proveedor real, y **qué dato de cada central termina moviendo qué decisión**: la cascada,
las respuestas laborales que leen las reglas duras y los criterios del motor de perfiles. Es la base para que QA arme
casos a fondo. Describe `main` de los dos repos; qué variable tiene cada ambiente es configuración y se mide en él.
Las herramientas que le dictan (el harness, Probeta) se documentan en `harness/CLAUDE.md`.

## Qué es Mimic y qué contesta

Cada pedido llega a `/{espacio}/{proveedor}/{ruta real del proveedor}`. El **espacio** (`local`, `dev`, `qa`, `staging`,
`lab`) sólo dice de dónde vino el pedido y arma las variables de ese ambiente: **no separa lo dictado**. El catálogo vive
en `providers/*.json`, un archivo por proveedor con su `kind`:

| `kind` | quiénes |
|---|---|
| `bureau` | Ágil Data, Mareigua, TusDatos, Experian (HDC+, Quanto, Acierta+Quanto, Credit Info), Ábaco |
| `identity` | OTP, ADO, Evidente, CrossCore con Jumio |
| `lender` | Crédito 365, Credifamilia, Meddipay, Welli, Prami, Bancolombia (BNPL y Consumo), Brilla, Flamingo, Sistecrédito |
| `formalization` | Netco (firma) y Deceval (pagaré) |

Además hay proveedores que no son una central ni una entidad que preaprueba: Nequi, que **cobra** (notificación push al
celular o QR, con su `token`, `status`, `cancel` y `reverse`), y las tiendas de prueba `ecommerce` y `ecommerce-v2`
(`kind: page`, con su `page` en la UI).

Cada ruta trae **un solo happy path**; lo particular de una prueba se dicta. Una ruta puede tener además una guarda (lo
que la API real rechaza siempre, como un pedido sin `Authorization`), `scenarios` con nombre (el rechazo de preaprobación
de cada entidad, que sólo sale si se dicta) y `value_response` (el código del OTP). Una ruta con `keep` guarda sus
pedidos aparte, con su propio plazo (el aviso `notify` de la tienda, una semana). La respuesta se elige en este orden, y
el encabezado `X-Mock-Answered` dice cuál ganó: la guarda → lo dictado para la cédula del pedido (para esa ruta o, sin
ruta, para todas las rutas de su `group`) → lo dictado para cualquier pedido (`*`, en las rutas que no sacan cédula) → el
happy path.

- **Lo dictado es común a todos los espacios** (dev, qa y staging comparten la base, y la cédula es única en `users`): un
  dictado hecho para qa contesta igual en staging o en local. Incluye lo dictado para cualquier pedido (`*`): el de la
  ruta `qr` de Nequi vale para todos los QR de todos los espacios hasta que vence.
- Vence a las 24 h por defecto, con tope de 7 días. `DELETE /api/dictations` y `POST /{espacio}/mockoon-admin/state/purge`
  borran **todo** lo dictado, de todos.
- La llave es la cédula que cada ruta saca de su pedido (`document` en el catálogo). Las excepciones son las rutas cuyo
  pedido no la trae: el OTP y `push` de Nequi se dictan por celular, y `qr` de Nequi, que no trae ni celular ni cédula,
  se dicta para cualquier pedido a la ruta.
- La API se describe sola en `{url}/api/openapi.json`; `GET {url}/api/spaces/{espacio}` devuelve las variables de
  entorno que Mimic propone para cada servicio (lo que propone, no lo que el ambiente tiene puesto).

Lo que Mimic **no** imita: el cupo de CreditopX (y Finandina por alias), que contesta el motor de `legacy-backend`; BCP,
que no llama a ninguna API; Wompi, Payvalida y la API de Corbeta.

## La persona por defecto

Sin dictar, todas las centrales contestan a la **misma persona con la cédula que se pidió**: JUAN CARLOS PEREZ GOMEZ,
CC, masculino, 35 años, expedición 2009-06-16 en Bogotá; score 826 en HDC+, 5 consultas en 6 meses, sin moras ni
negativos. Los períodos de Ágil Data y Mareigua son relativos a hoy (el último es el mes pasado), así que la serie no
envejece. La cédula no es fija a propósito: el backend guarda al cliente por cédula, y cada prueba necesita una nueva
(cliente activo, solicitudes abiertas, reuso de centrales).

**Hay que escribir ese nombre en el formulario.** En la cascada vieja el nombre de Ágil Data gana sobre el tecleado si
tienen palabras en común (`NameSimilarity::alignedSplit`); si no, `AgildataService::validateUserAgildataV2` devuelve
`errors` de nombre y la cascada salta directo a TusDatos (abajo). TusDatos contesta «coincide» a cualquiera. Mimic no
tiene perillas de edad ni de género: para cambiarlas se dicta la respuesta entera de Ágil Data (`datosBasicos.edad`,
`genero`).

## Dictar: la respuesta entera o el perfil

- **La respuesta entera** de un proveedor, para una cédula: `PUT {url}/api/dictations/{proveedor}/{cédula}` con
  `{"route"?, "status", "body", "ttl"?}`; o la ruta con contrato, `POST {url}/api/providers/{proveedor}/routes/{ruta}/dictations`
  con `{"request": {el ancla}, "response": {…}}`, que es estricta y rechaza un campo que no existe.
- **Un escenario** con nombre: `{"route": "run-risk", "scenario": "rejected"}` (los de cada entidad, en
  `GET {url}/api/providers/{id}`).
- **Una ruta que no saca la cédula**: el PUT genérico no puede dictarle por cédula (400), salvo con `*`. Nequi `push` se
  dicta por **celular** (`PUT {url}/api/dictations/nequi/{celular}` con `{"route":"push","scenario":"rejected","ttl":"2h"}`).
  `qr` de Nequi, que no trae ni celular ni cédula, se dicta para **cualquier pedido** a la ruta
  (`POST {url}/api/providers/nequi/routes/qr/dictations` con `{"request":{},"scenario":"pending","ttl":"15m"}`) y se borra
  con `DELETE {url}/api/providers/nequi/routes/qr/dictations`. Ese dictado vale para todos los QR de todos los espacios
  hasta que vence: conviene un `ttl` corto.
- **El perfil** de una cédula: `PUT {url}/api/profiles/{cédula}`, o la URL `{url}/{espacio}/profile?document=…&income=…`.
  No elige la respuesta: lo leen las plantillas del happy path de Ágil Data y Experian (HDC+, Quanto y Acierta+Quanto).
  Lo que no se manda queda como en el happy path, y un dictado entero (`agildata`, `experian`) le gana. Sus campos:
  `name`, `income`, `months`, `occupation`, `score`, `inquiries`, `cards`, `arrears`, `negatives` (los nombres en
  español del `/dictar` del lambda, `ingreso`, `meses`, `consultas`…, se siguen aceptando). Sin `income`, Ágil Data
  contesta su happy path aunque haya perfil.

Los casos que los lambdas traían fijos por cédula (1234512345 «sin información», 1000000561 «empleador sin pagos») ya
no existen: contestan el happy path y el caso se dicta. Sus cuerpos están en el README de `mimic-service` («Los casos de
siempre, para dictar»).

## Cómo elige legacy-backend entre Mimic, el fixture y el proveedor real

En `app/Actions/RiskCentrals/{Agildata,Mareigua,Tusdatos,Experian}.php` cada consulta decide en este orden:

1. **Reuso.** Si la persona ya tiene una fila de esa central de menos de un mes (`whereDate('created_at', '>',
   now()->subMonths(1))`), se usa esa y no se consulta a nadie. En Experian, un combinado vigente responde por Acierta.
   ⚠ **Un dictado hecho después de la primera consulta de una cédula no llega**: hay que dictar antes, o usar una cédula
   nueva.
2. **El conmutador de centrales** (`RiskCentralOverrides::modeFor`), sólo si el ambiente define
   `RISK_CENTRAL_OVERRIDES_SCOPE` y nunca en producción. Por cédula y central (`agildata`, `mareigua`, `tusdatos`,
   `experian`): `fail` contesta como el proveedor caído (503, o una `ConnectionException` en Experian) **sin caer al
   fixture** y sin los correos de una caída real; `real` va al proveedor de verdad (`<CENTRAL>_REAL_HOST`, o
   `<CENTRAL>_HOST`) y paga. Se pide por `POST /api/backoffice/risk-central-overrides` (`document`, `central`, `mode`,
   `ttl_minutes`; 2 h por defecto, 24 h como mucho) o con el comando `RiskCentralOverrideCommand`; los pedidos se separan
   por el nombre del ambiente, aunque la base sea compartida.
3. **`mock_rules`** (setting `MOBA1002`): si está encendido y el celular coincide con su `phone_number`, contesta el
   fixture local, sin red.
4. **El mock por entorno:** si `services.<central>.mock_host` (`AGILDATA_MOCK_HOST`, `MAREIGUA_MOCK_HOST`,
   `TUSDATOS_MOCK_HOST`, `EXPERIAN_MOCK_HOST`) tiene valor y el ambiente no es producción (`! app()->isProduction()`),
   le pide a `{mock_host}/agildata/…`, `/mareigua/consultas`, `/tusdatos/…` o `/experian/cs/credit-history/v1/hdcplus[/quanto|/acierta-quanto]`.
   Con Mimic, `mock_host` es `{url}/{espacio}` y el proveedor lo agrega el backend.
5. Si nada de lo anterior aplica, el proveedor real.

⚠ **Un error dictado a una central no simula la central caída.** El pedido al mock va con `->throw()`: ante cualquier
respuesta no 2xx el backend cae **al fixture local** (otra persona) y sigue; sólo queda una línea en la traza («lambda
mock failed, falling back to the local fixture», `risk_central.source = fixture_fallback`). El flujo «termina bien» con
datos que nadie pidió (trampa F-139). Para probar una central caída se usa el conmutador con `fail`.

**Dos variables por central.** Las Actions leen `<CENTRAL>_MOCK_HOST`. Los clientes de RiskV2 (`AgildataClient`,
`MareiguaClient`, `TusDatosClient`, `ExperianAciertaClient`), que no tienen host de mock, leen `<CENTRAL>_HOST`: los usan
el refresco de identidad del OTP (`RefreshIdentityBurosService`) y `ValidateUserPersonalInfoAgainstIdentityBurosService`;
las listas restrictivas de TusDatos (`TusDatosService`) también van por `TUSDATOS_HOST`. Por eso el catálogo de Mimic
propone además `AGILDATA_HOST`, `TUSDATOS_HOST` y `EXPERIAN_HOST` con el proveedor en la ruta (`{url}/{espacio}/agildata`).
Mareigua no tiene `MAREIGUA_HOST` en el catálogo, y Experian Credit Info va por su propia variable
(`EXPERIAN_OPEN_CUSTOMER_INFO_HOST`).

**El pipeline nuevo no pasa por estas Actions.** En un comercio de `kyc_pipeline_allieds` (ver
[kyc-pipeline](knowledge:kyc-pipeline)) cada nodo de proveedor es la actividad `AcquireProviderData`, que le pide el
producto a risk-service. risk-service compra por `kyc-gateway` (gRPC), que lleva sus propias URLs de proveedor
(`providers.agildata.base_url`, `providers.mareigua.service_url`…) y no tiene modo mock: visto en el `main` de esos dos
repos el 2026-12-18, que knowledge todavía no cita. El catálogo de Mimic no propone esas variables: si en un ambiente
ese camino llega a Mimic no está verificado acá. Antes de probar la
cascada en un comercio, mirá por cuál de los dos caminos va en ese ambiente.

## La cascada vieja con Mimic: qué dictar para recorrer cada rama

En el flujo viejo la cascada corre al guardar los datos personales (`OnboardingService::storePersonalInfo`):

| lo que contesta Ágil Data | qué hace el backend | cómo se provoca |
|---|---|---|
| código `01` o `21` con pagos y el nombre coincide | **confirma la identidad**: adopta nombre, edad y género de Ágil Data. Mareigua y TusDatos **no se consultan** | el happy path |
| sin dato (`codRespuesta` distinto de `01`/`21`, cuerpo vacío o empleo sin pagos) | pasa a **Mareigua** | dictar el «sin información» de Ágil Data |
| responde, pero el nombre no coincide | `errors` de nombre: salta Mareigua y va **directo a TusDatos** | teclear otro nombre que JUAN CARLOS PEREZ GOMEZ |
| la central no está disponible, o la consulta lanza una excepción | pasa a Mareigua | conmutador `fail` en `agildata` |

Mareigua sigue el mismo patrón: confirma, o con sin dato, error de nombre o excepción pasa a TusDatos. **TusDatos sólo
se consulta si ninguna de las dos confirmó**: para verlo en una prueba hay que dictar «sin información» a Ágil Data y a
Mareigua (o teclear otro nombre). Si los intentos de TusDatos se agotaron (`shouldValidateTusDatos`), responde `ONB005`
sin consultarlo; si TusDatos no encuentra el documento, `ONB005`, salvo que la sucursal tenga el bypass de documento no
encontrado. Experian va después, según la sucursal: forzado por `experian_trigger_bypass_rules` o una entidad CreditopX,
o por el disparador con su frecuencia y sus reglas ([kyc-path-and-experian-trigger](knowledge:kyc-path-and-experian-trigger)).

## Del dato de la central a la decisión

Cuando Ágil Data (o Mareigua) confirma, `extractAgildata` arma el resumen laboral de `user_summaries` y
`storeLaboralInformation` **reescribe tres respuestas del formulario** de esa solicitud (`updateOrCreate`): 29
(situación laboral: Empleado, Independiente o Desempleado), 87 (ingreso: el promedio de los últimos tres meses de IBC) y
160 (reportes negativos: «no»). Esas respuestas son las que leen las reglas duras del listado (`lender_rules` por
`field_id`) y el disparador de Experian (campos 29, 87 y 160). O sea: **lo que se le dicta a Ágil Data mueve las reglas
duras, no sólo el motor**, y pisa lo que la persona haya declarado en esos campos.

Experian deja su reporte en `risk_central_user_data`; el motor lee el último de Acierta o Acierta+Quanto
(`User::datacredito`), con el score como el promedio de `models[].scoreValue`. Qué perilla del perfil de Mimic mueve qué
criterio de un perfil (`LenderUserCategoryService::evaluateEligibility`):

| perilla | lo que cambia en la respuesta | criterio del perfil que mueve |
|---|---|---|
| `income` | el IBC de cada pago de Ágil Data y el ingreso estimado de Quanto | `min_income` y el cupo (`MonthlyIncomeResolver`: Ágil Data → Mareigua → Quanto, más Ábaco, y lo declarado si da 0); la respuesta 87 |
| `months` | cuántos pagos hasta el mes actual | `employment_continuity`, por escalones de 12, 6, 3 o 0 meses (`continuity_*_months`) |
| `occupation` = `Independiente` | el empleador es la propia persona | `occupation` (Independiente); la respuesta 29 |
| `score` | `scoreValue` de HDC+ y Acierta+Quanto | `min_score`; el umbral de `lender_datacredito_rules` en los caminos de CreditopX |
| `inquiries` | `consultedLast6Months` | `consulted_last_6_months` (en las entidades CreditopX no cuentan las consultas de Creditop) |
| `arrears` | `currentNegativeCredits` | `current_delinquencies` |
| `negatives` | `negativeHistoricalLast12Months` | `negative_reports_last_12_months` |
| `cards` | cuántas tarjetas activas trae el reporte | `min_credit_cards` |
| `name` | el nombre de Ágil Data | la adopción del nombre y, si no coincide, la rama de TusDatos |

**Sin fila de Experian, el perfil se niega** (`datacredito` en false), salvo que la entidad valide el ingreso con Ábaco
(`lender_requirements.abaco_is_enabled`) o que el país del comercio no tenga centrales habilitadas. Una prueba de perfiles
en una sucursal donde el disparador no compra Experian no llega a los criterios del buró.

Lo que Mimic **no** cambia: la probabilidad del listado y su orden ([client-profiling](knowledge:client-profiling)), las
reglas duras que leen lo que la persona declaró en campos que Ágil Data no reescribe, y la preaprobación del riel 2,
que la decide el motor de cupo con lo guardado ([lender-profile-rules](knowledge:lender-profile-rules)). Las entidades
de riel 1 y 4 sí se dictan en Mimic, con su escenario. Quién decide en cada paso:
[origination-paths#quien-decide-en-el-tramo-comun-datos-listado-y-preaprobacion](knowledge:origination-paths).
