# Goldfish · legacy-backend · conmutador-centrales (antes del PR)

- Commit validado: `5be16f9c69` contra `origin/qa`
- Corrida: 2026-11-27T12:11:15-05:00 → 2026-11-27T12:14:21-05:00 · costo equivalente: US$3.03

**12 hallazgos**: 4 confirmados · 0 plausibles · 7 descartados · 0 sin veredicto

## Impacto: ALTO

Sin modelo: sale del diff, de la historia de la base y de lo que my-tools ya sabe. 12 archivos, +628 −0 · Modules/Backoffice.

- `config/services.php` viene con 12 arreglos en 90 días
- `Modules/Backoffice/routes/backoffice.php` viene con 7 arreglos en 90 días
- `config/services.php` lo nombran 247 archivos de la base
- `app/Actions/RiskCentrals/Experian.php` lo nombran 154 archivos de la base
- `Modules/Backoffice/routes/backoffice.php` lo nombran 114 archivos de la base
- toca archivos de 4 trampa(s) ya vividas: mirá si este cambio las arregla o las vuelve a pisar
- toca lo que explican 12 sección(es) de knowledge
- (no cambia el nivel) cambia rutas: `Modules/Backoffice/routes/backoffice.php`
- (no cambia el nivel) `app/Actions/RiskCentrals/Experian.php` tiene su par en legacy-application:app/Actions/RiskCentrals/Experian.php: la regla puede vivir en los dos monolitos

**Trampas ya vividas en estos archivos** (`knowledge/traps/traps.md`):

- F-142 · Una entidad con host nulo tira el listado ENTERO del comercio, y el síntoma parece «no ofrece nada» — config/services.php
- F-158 · Escribir el INGRESO de Experian pisa la OCUPACIÓN con «Empleado» quemado, y con eso ninguna regla que exija «Independiente» puede cumplirse — app/Actions/RiskCentrals/Experian.php
- F-170 · El webhook de las entidades rt=1 NO vive en `legacy-backend` — y la mitad que sí está, rechaza siempre — config/services.php
- F-208 · Dos claves de configuración apuntan a PRODUCCIÓN por defecto, y el ambiente que olvide la variable escribe allá — config/services.php

**Lo que explica knowledge de estos archivos**:

- `deceval-promissory-note#la-credencial-del-depositante` · La credencial del depositante
- `lender-credential-sources#quien-usa-certificado-y-como-lo-lee` · Quién usa certificado y cómo lo lee
- `lender-credential-sources#credencial-de-central-la-entidad-primero-solo-en-legacy-backend` · Credencial de central: la entidad primero, sólo en legacy-backend
- `creditopx-payment-application#wompi-intencion-y-webhook` · Wompi: intención y webhook
- `creditopx-payment-application#wompi-vista-previa-publica` · Wompi: vista previa pública
- `merchant-cashier-transactions#los-codigos-de-caja-los-emite-el-servicio-de-codigos-y-su-recurso-no-esta-en-main` · Los códigos de caja los emite el servicio de códigos y su recurso no está en main
- `backoffice-merchants#la-ubicacion-de-las-sedes-es-de-merchant-api` · La ubicación de las sedes es de merchant-api
- `backoffice-merchants#lo-que-hace-legacy-backend-con-un-comercio` · Lo que hace legacy-backend con un comercio
- … y 4 más

**Los archivos que más pesan** (dependen de ellos · commits y arreglos en 90 días):

- `database/migrations/2026_11_27_120000_create_risk_central_overrides_table.php` · migración
- `config/services.php` · configuración · lo nombran 247 · 36 commits, 12 arreglos
- `app/Actions/RiskCentrals/Experian.php` · lo nombran 154 · 6 commits, 2 arreglos · par en legacy-application:app/Actions/RiskCentrals/Experian.php
- `Modules/Backoffice/routes/backoffice.php` · rutas · lo nombran 114 · 102 commits, 7 arreglos
- `app/Actions/RiskCentrals/Mareigua.php` · lo nombran 74 · 4 commits, 0 arreglos · par en legacy-application:app/Actions/RiskCentrals/Mareigua.php
- `app/Actions/RiskCentrals/Agildata.php` · lo nombran 33 · 1 commits, 0 arreglos · par en legacy-application:app/Actions/RiskCentrals/Agildata.php
- `app/Actions/RiskCentrals/Tusdatos.php` · lo nombran 21 · 2 commits, 0 arreglos · par en legacy-application:app/Actions/RiskCentrals/Tusdatos.php
- `tests/Unit/RiskCentrals/RiskCentralOverridesTest.php` · prueba

«Lo nombran» cuenta archivos de la base, sin pruebas ni migraciones, que mencionan el nombre de la clase o lo importan: una aproximación.

**Después de mergear**:

- las migraciones no se aplican al mergear: en local y qa, sólo la de la tarea con `--path`; en producción, a mano
- releer las secciones de knowledge que toca y actualizarlas si cambió la regla (`make knowledge-touch F='legacy-backend:origin/qa..<merge>'`)
- después del despliegue, `bin/sentinel deploy legacy-backend`: las señales antes y después contra lo normal de esa franja

---

## CONFIRMADO · media — No se cumple la parte del intent de «ver qué central contesta y si está sana»

`Modules/Backoffice/App/Http/Controllers/RiskCentralOverridesController.php:31` · goldfish · propuesta vs cambio

intent.md pide dos cosas: elegir por cédula quién contesta y además «ver, por ambiente, quién está contestando cada central y si está sana» (la línea publicable lo repite: «ver en qué estado está cada central en cada ambiente»). El diff resuelve sólo lo primero. El GET /risk-central-overrides y `--list` muestran los pedidos vigentes, no qué contesta cada central en el ambiente (mock por host, real o fixture) ni su salud. La propuesta no dice que eso quede afuera ni para otro PR, así que el PR parece cerrar la tarea entera y deja la mitad del objetivo sin hacer y sin mencionar.

> Veredicto: Falta en la descripción, no en el código. La vista del estado es la Parte 1 de la tarea y va en otro repo, a propósito (task.md, «Cómo se ataca» → «Parte 1 · El estado (sólo lectura…)»). El PR de legacy-backend no tenía que traerla. Pero la propuesta no dice que queda afuera, y su título y su «Qué cambia» se leen como si cerraran todo el objetivo. Alcanza con una línea: «No incluye la vista del estado de cada central por ambiente; esa vista no vive en este repo». No hay que nombrar la herramienta.

## CONFIRMADO · media — La lista de `real` es una sola para las cuatro centrales, no «de cada proveedor»

`app/Services/RiskCentrals/RiskCentralOverrides.php:488` · goldfish · propuesta vs cambio

La propuesta dice que `real` es «sólo para las cédulas de RISK_CENTRAL_OVERRIDES_REAL_DOCUMENTS (personas de prueba de cada proveedor)». Pero `allowsReal()` mira una lista global sin central. Una persona de la base de pruebas de Experian también queda habilitada para ir en real a Ágil Data, Mareigua o TusDatos, donde no es persona de prueba y la consulta se paga. El criterio «la consulta real sólo sale para personas de la lista» se cumple, pero con una lista que no distingue proveedor, y la propuesta no explica ese supuesto.

> Veredicto: Es cierto: `allowsReal()` mira una sola lista sin central (RiskCentralOverrides.php, `realDocuments()`/`allowsReal()`, y config/services.php `risk_central_overrides.real_documents`). Esto lo decidió la tarea («RISK_CENTRAL_OVERRIDES_REAL_DOCUMENTS (cédulas separadas por coma)»), así que el código está bien. Lo que engaña es la frase «personas de prueba de cada proveedor» de la propuesta. Hay que escribir que la lista es una sola para las cuatro centrales y que lo que evita una consulta paga a otro proveedor es el pedido `real` explícito por central. Una lista por central sería una mejora que nadie pidió.

## CONFIRMADO · media — La descripción no dice que el conmutador sólo alcanza la cascada de legacy-backend

`app/Services/RiskCentrals/RiskCentralOverrides.php` · elephant · contexto

El pedido lo leen las cuatro Actions de app/Actions/RiskCentrals, que son las que usa la cascada vieja del onboarding (OnboardingService). No alcanza a los comercios del pipeline de KYC (`kyc_pipeline_allieds`; en qa, 91, 196 y 237), que consultan por customer-profiling-service y risk-service. Tampoco alcanza al refresco de identidad del OTP: Modules/RiskV2/App/Services/RefreshIdentityBurosService.php:17-18 usa `AgildataClientInterface` y `MareiguaClientInterface`, no las Actions (verificado en la rama). Quien pida `fail` en qa con un comercio del pipeline va a ver que la central contesta y va a creer que el conmutador no anda. La tarea lo deja escrito en «Lo que NO entra». Falta una línea en la propuesta: «sólo aplica a las consultas que pasan por las Actions de centrales; no a los comercios que validan por el servicio de KYC ni al refresco de identidad del OTP».

> Veredicto: Supuesto que la propuesta tendría que escribir. Sin él, la prueba de «Cómo validar» en qa puede dar un falso «no funciona». El dato de los comercios del pipeline viene de lo medido en la tarea el 2026-11-27; el del refresco de identidad del OTP lo verifiqué en el código de la rama.

## CONFIRMADO · baja — Si la variable se define antes de migrar, se caen todas las consultas a centrales

`app/Services/RiskCentrals/RiskCentralOverrides.php:506` · goldfish · riesgos

`modeFor()` consulta `risk_central_overrides` en cada llamada de Ágil Data, Mareigua, TusDatos y Experian cuando `RISK_CENTRAL_OVERRIDES_SCOPE` tiene valor. Si un ambiente recibe la variable antes de que corra la migración (por ejemplo, un ambiente con base propia o un despliegue en otro orden), la consulta da QueryException y se rompe el onboarding entero en ese ambiente, no sólo el conmutador. Nada protege contra ese orden y la propuesta no lo pide.

> Veredicto: Falta en la descripción, y es barato de arreglar. Con la variable puesta, `modeFor()` consulta la tabla en cada llamada a las cuatro Actions. Si la tabla no está, salta una QueryException y se cae el onboarding de ese ambiente. En qa la migración no corre sola: se corre a mano con `--path`. La sección «Para desplegar» de la propuesta tiene que decir el orden: primero la migración (una vez alcanza, porque dev, qa y staging comparten la base) y después la variable. Un try/catch en `modeFor` sería opcional.

## FUERA DE ALCANCE · baja — Mareigua real con la cuenta de Finandina dio 400 invalid_grant: la propuesta lo cuenta como comprobación

elephant · contexto

«Cómo se comprobó» dice que Mareigua rechazó la cuenta de la entidad (400 `invalid_grant`). Eso prueba que el conmutador mandó la consulta al proveedor real con la cuenta de la entidad, que es lo que pide el PR. Lo que no prueba es que esas credenciales sirvan, y eso es de la tarea de Finandina, no de este cambio. Si se deja así en la descripción, un revisor puede leerlo como una falla del PR.

> Veredicto: Las credenciales de Finandina son otra tarea (#107). A lo sumo se aclara en una frase que el 400 viene de la cuenta, no del cambio.

## DESCARTADO · media — La prueba crea la tabla dentro de una transacción y en MySQL eso la cierra sola

`tests/Unit/RiskCentrals/RiskCentralOverridesTest.php:684` · goldfish · riesgos

`RiskCentralOverridesTest::setUp` llama a `parent::setUp()`, que con `DatabaseTransactions` ya abrió la transacción. Después, si la tabla no existe, ejecuta el `up()` de la migración. En MySQL un `CREATE TABLE` cierra la transacción abierta en el momento, pero Laravel sigue contando que hay una. La primera vez que se corre la prueba contra una base sin la tabla, las filas que crean `set()` (scope 'qa', cédulas 1234567, PEP4567X…) quedan guardadas, y el rollback del final no deshace nada o falla con «There is no active transaction». Si la base de pruebas es o se parece a la base que comparten dev, qa y staging, quedan pedidos `fail` de verdad para el scope 'qa', que duran 2 horas.

> Veredicto: Es cierto que en MySQL el CREATE TABLE cierra la transacción. Pero lo que el hallazgo saca de ahí no pasa. (a) phpunit.xml:52 fuerza `DB_DATABASE=testing`, y la guarda de tests/CreatesApplication.php:17-26 aborta si el host no es local o el schema no es `testing`: la prueba no puede escribir en la base compartida de dev/qa/staging. (b) Laravel no falla al volver atrás sin una transacción abierta: `performRollBack` revisa `$pdo->inTransaction()` (vendor/…/ManagesTransactions.php:294). Lo único que queda es que, en la primera corrida contra un `testing` local sin la tabla, unas filas de prueba quedan guardadas ahí. Las pruebas usan `updateOrCreate`, así que no se rompen entre sí. Sin consecuencia.

## DESCARTADO · baja — El `fail` de Experian deja un registro de falla de consulta que la propuesta no cuenta

`app/Actions/RiskCentrals/Experian.php:439` · goldfish · propuesta vs cambio

En Experian, la `ConnectionException` del conmutador se lanza dentro del try de `performRequest`. El catch llama a `DatacreditoConsultFailure::record(...)` y la vuelve a lanzar, así que cada falla pedida queda guardada como una falla real de Datacrédito. La propuesta sólo dice «ninguna fila en risk_central_user_data» y, para las otras tres centrales, «sin los correos de alerta». No aclara si ese registro alimenta alertas o métricas de caídas. Además el `fail` pasa por todo `performRequest`, así que afecta igual a Acierta, Quanto y Acierta+Quanto, y eso tampoco se dice.

> Veredicto: El registro existe: el catch de `performRequest` (Experian.php:624-635 en la rama) llama a `DatacreditoConsultFailure::record`. Pero esa clase es una marca en caché, de 24 h y por usuario, que según su propio docblock es «Observability only: it never throws and never changes a rule outcome» (app/Support/RiskCentrals/DatacreditoConsultFailure.php:12-19 en origin/qa). Sólo la lee DatacreditoRuleEvaluator, y sólo para el log (`datacredito_consult_failed`, Modules/Loans/App/Services/DatacreditoRuleEvaluator.php:44). No alimenta alertas ni correos. Que quede igual que con un Experian caído de verdad es justo lo que pide «fail». Tampoco es un problema que aplique a todos los productos de Experian: el pedido es por central (`experian`), no por producto.

## DESCARTADO · baja — «Siempre apagado en producción» depende de que APP_ENV sea `production`

`app/Services/RiskCentrals/RiskCentralOverrides.php:460` · goldfish · propuesta vs cambio

La única barrera es `app()->isProduction()`. Si producción corre con otro APP_ENV y alguien define RISK_CENTRAL_OVERRIDES_SCOPE, el conmutador se enciende: se puede provocar `fail` o mandar a real cualquier cédula de la lista. El criterio «en producción el conmutador no existe, aunque se lo pida» depende de esa configuración, y la propuesta no la nombra como requisito del despliegue.

> Veredicto: Producción ya depende hoy de esa misma barrera: `$useLambdaMock = … && ! app()->isProduction()` en Agildata.php:80, Mareigua.php:106, Tusdatos.php:155 y Experian.php:516 (task.md, «Dónde se toca»). Si producción no tuviera APP_ENV=production, ya estaría consultando los mocks. El conmutador además necesita que alguien defina RISK_CENTRAL_OVERRIDES_SCOPE en producción, y esa variable no tiene valor por defecto (config/services.php, `env('RISK_CENTRAL_OVERRIDES_SCOPE')`). Son dos barreras independientes, y la prueba `test_it_is_off_without_a_scope_and_always_in_production` cubre la de APP_ENV.

## DESCARTADO · baja — La parte de «ver qué central contesta y si está sana» no está

`Modules/Backoffice/App/Http/Controllers/RiskCentralOverridesController.php:32` · goldfish · riesgos

El objetivo en intent.md pide también «ver, por ambiente, quién está contestando cada central y si está sana». El `GET` sólo lista los pedidos vigentes y si una cédula puede ir a `real`. No dice si el ambiente usa mock o el proveedor real para cada central, ni si están sanas. Quien lea el PR como que cierra la tarea se va a quedar sin esa vista.

> Veredicto: Duplicado del 1.

## DESCARTADO · baja — Que el conmutador quede apagado en producción depende de que APP_ENV sea exactamente 'production'

`app/Services/RiskCentrals/RiskCentralOverrides.php:460` · goldfish · riesgos

`scope()` sólo lo apaga si `app()->isProduction()` es verdadero. Si producción tiene la variable de scope (por ejemplo, copiada de staging) y APP_ENV tiene otro valor ('prod'), el conmutador queda encendido. Con eso cualquier token de staff puede forzar `fail` a clientes reales, y `real` para las cédulas de la lista. El criterio «en producción no existe aunque se lo pida» queda en manos de una sola variable de entorno. Ninguna prueba cubre ese caso además del valor 'production'.

> Veredicto: Duplicado del 4.

## DESCARTADO · baja — Un `?document[]=` en el GET da 500 en vez de 422

`Modules/Backoffice/App/Http/Controllers/RiskCentralOverridesController.php:38` · goldfish · riesgos

`index` hace `(string) $request->query('document')` sin validar. Si `document` llega como arreglo, PHP convierte el arreglo con un aviso, Laravel lo vuelve ErrorException y la respuesta es 500. `store` y `destroy` sí validan; `index` no.

> Veredicto: Es real, pero no tiene consecuencias. `index` hace `(string) $request->query('document')` (RiskCentralOverridesController.php, en `index`), y un arreglo da un 500 en vez de un 422. Es una ruta sólo para staff, fuera de producción, y una entrada mal armada no lee ni escribe nada de más. No frena el PR; un `validate(['document' => 'nullable|string'])` es opcional.

## DESCARTADO · baja — Un `--ttl` que no es número en el comando queda en 1 minuto sin avisar

`app/Console/Commands/RiskCentralOverrideCommand.php:355` · goldfish · riesgos

`(int) $this->option('ttl')` convierte '2h' o 'abc' en 0, y `set()` lo sube a 1 minuto. El pedido parece guardado bien (sale «hasta …»), pero vence casi enseguida, y quien prueba puede creer que el conmutador no anda.

> Veredicto: `(int) '2h'` da 2, no 0, y sólo un texto como 'abc' termina en 1 minuto. Es un comando para local, y la salida imprime el vencimiento («… hasta {expires_at}», RiskCentralOverrideCommand.php, en `handle`), así que quien lo corre ve que vence enseguida. Sin consecuencia.

---

## La descripción que se revisó

### feat(risk-centrals): per-document switch to mock, real or failure outside production

## Qué cambia y por qué

Fuera de producción, mock o real lo decide hoy el ambiente entero (`*_MOCK_HOST` + no ser producción), y una falla
dictada al mock no se ve: si el mock contesta un error, cada Action sigue con su fixture local. Eso deja sin probar dos
cosas: las cuentas propias de una entidad contra el proveedor real (Banco Finandina tiene las suyas de Mareigua y
Experian) y cómo se comporta el onboarding cuando una central se cae.

Este PR agrega un pedido por cédula y por central, con vencimiento, que las cuatro Actions de centrales leen antes de
elegir entre el mock y el proveedor:

- `fail`: la central no está disponible. Ágil Data, Mareigua y TusDatos devuelven la misma respuesta que con el
  proveedor caído (`status: error`, 503; TusDatos CC, `code 0`), sin los correos de alerta de una caída real y sin caer
  al fixture. Experian lanza `ConnectionException`, como su HTTP caído, que `creditScore` propaga.
- `real`: el proveedor aunque el ambiente tenga mock (reusa el camino de `$bypassMocks` que ya existía). Sólo para las
  cédulas de `RISK_CENTRAL_OVERRIDES_REAL_DOCUMENTS` (personas de prueba de cada proveedor); si la cédula sale de la
  lista, el pedido deja de valer.
- `mock`: lo de hoy.

Se enciende por ambiente con `RISK_CENTRAL_OVERRIDES_SCOPE` (el nombre del ambiente). Sin la variable está apagado, y en
producción está apagado siempre. El `scope` también separa los pedidos: dev, qa y staging comparten la base, y un pedido
hecho en qa no alcanza a los otros dos. Los pedidos vencen a las 2 horas por defecto, 24 como mucho. El pedido se mira
después de reusar lo guardado del último mes (como con un proveedor caído de verdad) y antes de `mock_rules` y del host
del mock.

Se maneja por `GET`, `POST` y `DELETE /api/backoffice/risk-central-overrides` (token de staff y actor del backoffice;
con el conmutador apagado, 404) y por el comando `risk-centrals:override` para local. Cada pedido aplicado deja en el
log «Risk central override applied» con la central, el modo, el ambiente y quién lo pidió.

## Qué se tocó

- `app/Services/RiskCentrals/RiskCentralOverrides.php` (nuevo): la decisión, la lista de `real`, el vencimiento.
- `app/Models/RiskCentralOverride.php` y la migración `2026_11_27_120000_create_risk_central_overrides_table.php`.
- `app/Actions/RiskCentrals/Agildata.php`, `Mareigua.php`, `Tusdatos.php` (CC y CE) y `Experian.php`: el pedido antes
  de elegir mock o proveedor.
- `config/services.php`: `risk_central_overrides.scope` y `real_documents`.
- `Modules/Backoffice/App/Http/Controllers/RiskCentralOverridesController.php` y `Modules/Backoffice/routes/backoffice.php`.
- `app/Console/Commands/RiskCentralOverrideCommand.php`.
- `tests/Unit/RiskCentrals/RiskCentralOverridesTest.php`.

## Cómo se comprobó (local)

- Por Action, viendo a qué host va cada consulta: sin pedido o con `mock`, al mock; con `fail`, ninguna llamada HTTP y
  ninguna fila en `risk_central_user_data` (Experian: `ConnectionException`); con `real`, rechazado si la cédula no está
  en la lista y, con la cédula en la lista, al host real. Con el ambiente como producción, el conmutador no existe.
- Onboarding entero con Ágil Data sin información y Mareigua en `fail`: Mareigua no guardó nada, el onboarding siguió
  por TusDatos y llegó al listado (estado 9).
- En real, con una persona de la base de pruebas de Experian por la sucursal de pruebas de Banco Finandina: el log
  muestra que Experian y Mareigua consultan con la cuenta de la entidad (credenciales de la base, no las de
  configuración). Experian UAT devolvió el reporte (score 776); Mareigua rechazó la cuenta de la entidad (400
  `invalid_grant`).
- Pruebas: `tests/Unit/RiskCentrals/RiskCentralOverridesTest.php` (7 casos) y
  `Modules/Backoffice/tests/Unit/BackofficeRoutesResolveTheActorTest.php` pasan.

## Para desplegar

- La migración crea `risk_central_overrides`.
- Para usarlo en un ambiente: `RISK_CENTRAL_OVERRIDES_SCOPE` (y, para `real`, los hosts reales y
  `RISK_CENTRAL_OVERRIDES_REAL_DOCUMENTS`).
- Las tres rutas nuevas tienen que agregarse al gateway de la API para que se lleguen desde fuera del backend.
