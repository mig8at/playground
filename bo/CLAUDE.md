# bo — el backoffice de Creditop por consola

`bin/bo` hace por consola las operaciones del día del backoffice nuevo (comercios, puntos de venta, entidades, flags,
usuarios) contra la misma API que usa la pantalla, con la sesión de Miguel. **Es un atajo de `bin/pg backoffice`**: el
cliente vive en el conector [`connectors/backoffice`](../connectors/backoffice) y los comandos en
[`cmd/pg/backoffice.go`](../cmd/pg/backoffice.go), así que cualquier herramienta o agente lo usa igual
(`bin/pg backoffice merchant show 372 --json`). La tarea con el plan de comandos:
[`tablero/tasks/bo/task.md`](../tablero/tasks/bo/task.md).

⚠ **Cargar o activar un comercio de verdad (no probar la herramienta) se anota en la tarea #153 «Carga de comercios»**
([`tablero/tasks/carga-de-comercios`](../tablero/tasks/carga-de-comercios/task.md); decisión de Miguel, 2026-12-14):
su fila en la tabla, sus pendientes y un bloque con lo que se hizo y se midió. A la tarea `bo` va sólo lo que cambia la
herramienta.

## Cómo se conecta

El backoffice no deja pegarle a los servicios desde afuera: su servidor (el BFF) adjunta el token de staff de la sesión y
reenvía `/api/backoffice/*` a legacy-backend y `/backoffice/merchant-api-service/*` a merchant-api (knowledge:
[backoffice-merchants](../knowledge/backoffice-merchants/rules.md)). El conector le habla a ese BFF por HTTP con la
cookie de la sesión:

1. `bin/bo connect [--env dev|prod]` abre una pestaña del backoffice en el Chrome de Miguel (por Jarvis,
   `connectors/backoffice/connect.ts`), lee las cookies httpOnly de la sesión (`bo_session`, `_session`,
   `merchant_context`…) y se las pasa al conector por stdin, que las guarda en
   `connectors/.auth/sessions/backoffice-<ambiente>.json` (600, fuera de git), con su vencimiento. No ve ni escribe
   contraseñas: si Chrome no tiene sesión, lo dice y Miguel entra a mano. `--from-env` toma la cookie de
   `COOKIE_<AMBIENTE>` (así se pasó la del Llavero el 2026-12-09, sin mostrarla).
2. `bin/bo status` dice qué sesiones hay y hasta cuándo valen (una cargada con `--from-env` o `--from-stdin` sin
   `--expires` dice «vencimiento desconocido»: se entera con el primer 401); `bin/bo logout --env dev` borra una. Un pedido tarda
   unos 2 s, sin navegador.
3. Si la sesión venció (401 o redirección al login), el comando sale con 3 y dice que hay que volver a conectarse.
   Medido el 2026-12-09: `bo_session` dura un mes.

## Ambientes

- `dev` (por defecto): `backoffice.dev.creditop.com`. La base es la compartida de dev, qa y staging, y legacy-backend es
  el despliegue de `lab`. **Escribir acá es escribir en la base del equipo**: se hace con el sí de Miguel, y el conector
  lo niega sin `I_KNOW_THIS_TOUCHES_SHARED_DEV=1` exportada a mano en la shell (F-53). `qa` y `staging` son alias de dev.
- `prod`: `backoffice.creditop.com`. Leer, sí. Un comando que escribe se niega sin `--yes-prod`, y ese flag lo pone
  Miguel a mano: Claude no escribe en producción.
- `local`: el backoffice corriendo en tu Mac contra la base local de Docker (`BO_LOCAL_URL`, por defecto
  `http://127.0.0.1:5177`). Su login local acepta cualquier correo sin Cognito, así que no hay `connect` ni Llavero: `bo`
  entra solo en cada corrida (como `BO_LOCAL_EMAIL`, por defecto `bo-local@creditop.com`). Es donde se prueba lo que escribe.

## Local: `make bo-local` lo levanta

`make bo-local` (o `bin/bo-local up`) levanta lo que esté abajo, en orden, y termina probando que el backoffice deje entrar
(~15 s con todo compilado). `CMD=status` dice qué está arriba y de qué commit de `main` es cada copia (`ARGS=--fetch`:
cuántos commits se atrasó); `CMD=down` baja lo propio y deja los mocks del harness (`ARGS=--all` los baja también);
`CMD=logs ARGS=<pieza>`; `CMD=update` trae `main` a las tres copias, vuelve a poner el atajo local de legacy y recompila
merchant-api (avisa si cambió `composer.lock`, `pnpm-lock.yaml` o hay migraciones nuevas: eso no lo hace solo).
`bin/bo-local` sin argumentos (o `help`) muestra la ayuda y no levanta nada (antes hacía `up`: un agente que lo probaba
pelado levantaba seis procesos); `make bo-local` sin `CMD` sigue haciendo `up`.

Las copias de los repos son worktrees sobre `main`, sin rama, en `~/Desktop/CREDITOP/github/<repo>-bo-local`
(`frontend-monorepo`, `legacy-backend`, `merchant-api`): no se commitea desde ahí. El atajo local de legacy es
[`local/legacy-local-staff.patch`](local/legacy-local-staff.patch) y queda aplicado sin commitear. Los logs, los pid, el
binario de merchant-api y la base de Temporal, en `~/.cache/my-tools/bo-local`. Necesita Docker con el sail de
legacy-backend arriba (la base local) y el Postgres de merchant-api (`merchant-api-local-postgres-1`, lo prende solo).

Lo que levanta, y por qué cada pieza (medido el 2026-12-09, con el `main` de cada repo; los clones de `github/` traían un
`main` viejo: el fetch por SSH falla en silencio, se trae por https con `gh`, que es lo que hace `update`):

| pieza | dónde | lo que no es obvio |
|---|---|---|
| backoffice (frontend-monorepo `apps/backoffice`) | :5177, `react-router dev --port 5177` | `.env`: `APP_ENV=local`, `BACKOFFICE_LOCAL_LOGIN=1`, `VITE_API_URL` al legacy de abajo, `MERCHANT_API_LOCAL_URL=http://localhost:8084`. Sin esta última, todo lo de merchant-api da 503 |
| legacy-backend | un contenedor `sail-8.4/app` en la red `legacy-backend_sail` | legacy exige un token REAL de Cognito de staff también en local. Hace falta el atajo local sin commitear de `EnsureCognitoAccessToken` y `ResolveBackofficeActor` (token `local-staff`, `BACKOFFICE_ACCEPT_LOCAL_STAFF=1`, `BACKOFFICE_LOCAL_PRINCIPAL_ID`), el mismo de la copia `legacy-backend-qa-imei`. Con un `vendor` copiado, `composer dump-autoload` |
| merchant-api | :8084 | `config/config.yaml` (gitignoreado) contra el MySQL local (:3306), `go generate ./internal/openapi` antes de compilar, Temporal local (`temporal server start-dev`), las llaves locales de Soketi (`local-key`/`local-secret`) y el Postgres de onboarding migrado (`go run ./cmd/onboarding-migrate`) |
| el mock de PDF y Mimic | :8100 (`bin/mock-pdf-mapper`) y las centrales en Mimic (`https://mimic.creditop.com/local`, con la VPN; `make harness-mimic`; desde el 2026-12-17 ya no hay mock :8105) | sin el de PDF, la firma da 500 («pdf-mapper-service connection failure»). Sin dictado a Mimic, Experian contesta su reporte por defecto, que el motor de cupo puede rechazar (el mock viejo traía 59 consultas en 6 meses): el `consulted=0` del caso sólo llega con `LAMBDA=1` |
| base local (F-254) | `legacy-backend-mysql-1` | atrasada respecto de `main`: el backoffice de entidades pidió seis migraciones (`--path`, sólo esas). La tabla `merchant_health_rules` venía VACÍA: la salud decía «0/0, completa» de cualquier comercio. Sus 26 filas son datos: se copian de dev |

## El orden del alta, según la pantalla y la salud

La pantalla «Crear comercio» pide lo mínimo y dice que lo demás lo señala la salud («Lo mínimo para que exista. La salud
dice qué le falta después»). La salud es la lista ordenada de `merchant_health_rules` (columna `sort`): primero lo que
impide operar (`blocks`), cada regla con la pestaña que la arregla. Con eso, el alta por consola es:

### El alta por archivo: `bo apply` y `bo export`

**Lo más simple para armar o completar un comercio es un archivo**: `bo apply <archivo.json>` lo lleva a lo que el archivo
describe, en el orden de la salud, y cierra mostrándola. Un comando, sin saber el orden ni las banderas de cada paso.

    bin/bo apply bo/examples/merchant.json --env local --dry    # qué haría, sin escribir
    bin/bo apply bo/examples/merchant.json --env local          # lo hace
    bin/bo export 372 --env dev > celutest.json                 # el archivo de un comercio que ya existe
    bin/bo export 372 --env dev | bin/bo apply - --env local    # copiarlo de un ambiente a otro

El archivo ([`examples/merchant.json`](examples/merchant.json)); sólo `merchant` es obligatorio:

| clave | qué lleva |
|---|---|
| `merchant` | `name` (o `id` de uno que existe); para crearlo, además `country`, `industry`, `size`, `nit`. Opcionales: `description`, `logo` (ruta a un archivo, relativa al JSON) |
| `lenders` | lista de `{"lender": id o nombre, "costs": {admin_pct, admin_fixed, iva, commission, life_pct, life_fixed, guarantee_pct}, "credential": {"campo": "@env:VARIABLE"}, "self_management": true\|false}`. Sin `self_management`, apply prende la autogestión («La gestiona el usuario») en las CreditopX y el riel 3, y no toca las demás |
| `branches` | lista de `{"name", "type": physical\|assisted_sale\|both, "city", "address", "whatsapp", "phone", "storefront", "lenders"}`; `lenders` es `"all"` (por defecto: las del archivo), `"none"` o una lista |
| `ecommerce` | lista de `{"name", "url", "platform": vtex\|shopify\|woocommerce\|custom}` (WooCommerce, además `customer_key` y `customer_secret` como `@env:VARIABLE`). Crea el pdv `Ecommerce-<nombre>` con las entidades del comercio; el token va al portapapeles |
| `test_advisor` | `true` (por defecto), `false`, o `{"address", "lenders"}`. A su punto de venta, que nace sin dirección, le pone la del primer pdv del archivo, y al prenderle las entidades lo siembra |
| `flags` | `{"clave": true\|false}`. Para un comercio nuevo, los dos de F-252 |
| `datacredito` | `{"frequency": "always"\|"never"\|N, "trigger": "derived"}` |
| `extras` | `{"device_locking": true\|false, "days_past_due": N, "tenant": "@env:VARIABLE"}` |

Cuatro reglas:

- **Sólo hace lo que falta.** Lee cómo está el comercio y salta lo que ya coincide: correrlo dos veces no cambia nada, y
  si se corta a la mitad se vuelve a correr y sigue desde ahí. `--dry` dice qué haría (`+`) y qué ya está (`·`).
- **Nunca apaga ni saca.** Una entidad o un punto de venta que el archivo no nombra queda como está; un flag sólo se
  apaga si el archivo lo trae en `false`. Sacar una entidad es `bo lender remove`.
- **Un secreto nunca va escrito.** La credencial y la llave del tenant van como `"@env:VARIABLE"`; una variable vacía
  frena todo antes de escribir, salvo con `--skip-secrets`, que deja esos secretos sin tocar. `export` no saca valores.
  Como no se pueden comparar, la credencial y el tenant se mandan en cada corrida.
- **Una clave mal escrita es un error**, no «no hacía falta»: el archivo se rechaza entero antes de tocar nada.

Medido el 2026-12-09 en local: el comercio 552 «Apply Local», creado con un solo `bo apply` (dos pdv, uno sin
entidades), quedó en 26/26 y su caso cerró en 11 (solicitud 468545); la segunda corrida dio «nada que hacer». Copiar
CeluTest de dev a local frenó en su entidad (159 CREDIMOVIL), que la base local no tiene: el archivo viaja entre
ambientes, los ids de las entidades tienen que existir en el destino.

`bo merchant health` dice además, debajo de cada regla que falla, **el comando que la arregla** con el comercio, el pdv y
la entidad ya puestos (`→ bo branch seed 550 2315`); lo que no tiene comando, la pestaña de la pantalla. Un comando que
toma UN pdv o UNA entidad (`branch update`, `lender add`, `credential set`…) sale una línea por cada uno; `branch seed`,
que toma varios, en una. Hasta 6 por regla, y lo que queda afuera lo dice («… y 3 pdv más»; todos con `--json`).

**`bo merchant setup` es lo mismo por banderas**, para el caso de un solo punto de venta: arma el archivo y llama a
`apply`. Hace los pasos 1 a 6 de una vez, en este orden, y salta lo que ya está (con un comercio que ya
existe, completa lo que le falta). Cierra mostrando la salud. Medido el 2026-12-09 en local: el comercio 551 quedó en
23/26 y su primer caso llegó a 11 (solicitud 468543).

    bin/bo merchant setup --env local --name 'Setup Local' --country Colombia --industry Celulares --type Pequeño \
      --nit 900111222 --lender 129 --branch-name 'Tienda Norte' --whatsapp +573001112233 --city Bogotá --address '…'

Los pasos, uno por uno:

1. `bo merchant create` — la fila. La salud de un comercio vacío dice «0/0»: no evalúa hasta que hay algo.
2. `bo branch create` — reglas 0 y 20-21. Si el comercio ya tiene entidades, la sede las hereda (la siembra); si no, la
   siembra contesta `merchant_without_lenders` y no hace nada.
3. `bo lender add` — regla 1; después, credenciales (reglas 2-3, todavía sin comando) y costos (16). Para un comercio
   CreditopX, su PROPIA entidad CreditopX, con pagaré propio (`promissory_types.ownership`). Creditop X (37) firma el
   pagaré en Deceval con una credencial de Deceval de la entidad o del comercio. En dev sólo la usa el comercio
   «Creditop» (24), que tiene esa credencial, y el backoffice no tiene dónde cargarla. Un comercio nuevo con la 37
   llega a la firma y cae (`DecevalSoap::createGirador()` con credencial nula), y la salud no lo avisa (F-253).
4. `bo activation set … all on` — la entidad, prendida en cada punto de venta.
5. `bo test-advisor create` — regla 19 («Sin usuarios comerciales»). Crea además su propio punto de venta
   (`p<hash>-fake`), con las entidades APAGADAS: hay que prenderlas ahí también si se quiere usar ese pdv.
6. `bo flag set … collect_expedition_date on` y `collect_employment_info on` — F-252: desde el 2026-12-17 el alta ya los
   prende; hace falta en un comercio creado antes, que quedó sin flags. Sin información laboral el listado v2 saca a la CreditopX sin dejar log. El backend tarda en ver el flag recién
   prendido: el caso que corrió en el mismo segundo todavía lo leyó apagado.
7. Lo que queda en la salud es de configuración: el nivel 3. Cada regla se arregla con un comando:

   | regla de la salud | comando |
   |---|---|
   | sin reglas de DataCrédito o duras en un pdv (7, 8) | `bo branch seed <comercio> <pdv…\|all>`: le copia las reglas base de la entidad, como al crearlo |
   | credencial de la entidad (2, 3) | `bo credential show` y `bo credential set … clave=@env:VARIABLE`: el valor sale del entorno y nunca se imprime |
   | CreditopX sin costo administrativo (16) | `bo lender costs <comercio> <entidad> --admin-pct N` |
   | disparador y frecuencia (17, 18) | `bo datacredito set <comercio> --frequency always\|never\|<n> --trigger derived` |
   | pdv sin dirección (20) | `bo branch update <comercio> <pdv> --address '…'` |
   | sin logo (22) | `bo merchant logo <comercio> <archivo>` |
   | bloqueo de equipos y tenant (23, 24) | `bo extras set <comercio> --device-locking on --tenant @env:VARIABLE` |
   | una entidad que no va | `bo lender remove <comercio> <entidad>` (antes dice qué arrastra) |

   `bo rules show <comercio> [<pdv>]` muestra cómo está cada cosa. Medido el 2026-12-09 en local: el comercio 551 llegó
   a 26/26 sólo por consola, y su caso siguió cerrando en 11 (solicitud 468544).

   ⚠ **Una entidad sacada sigue en la salud.** `lender remove` deja su fila del pdv apagada a propósito (volver a
   agregarla devuelve lo que se apagó), y la salud cuenta los pares apagados de `lenders_by_allied_branches` sin mirar
   si la entidad sigue en el comercio (`MerchantHealthService::paresPrendidos`, legacy-backend `main` fd8fa24ed): el
   550, sin Creditop X, sigue con tres reglas de la 37. No lo arregla nada del CLI.

## El día a día: del admin viejo al backoffice, y su comando

`bo` va a reemplazar al admin de legacy-application ([admin-panel](../knowledge/admin-panel/rules.md)) para lo que se
hace todos los días: comercios, entidades, sus reglas, usuarios y los servicios externos. En QA (alias de dev) cada
escritura va por la misma lógica que la pantalla, en vez de un `INSERT` o un `UPDATE` a mano en la base. Las rutas, del
`main` de legacy-backend fd8fa24ed (`Modules/Backoffice/routes/backoffice.php`); lo probado, en local el 2026-12-10.

| lo que hacés | admin viejo | backoffice | `bo` |
|---|---|---|---|
| un comercio nuevo, para una prueba o porque llegó uno | Comercios (`/aliados`) | Comercios → Crear, y la salud | `bo apply <archivo>` (o `merchant setup`); `merchant health` dice qué falta y con qué comando |
| una tienda (ecommerce) de un comercio | Comercios: pestaña ecommerce | Comercio → Ecommerce | `ecommerce create <comercio> --name … --url … --platform vtex` · `ecommerce list`; o la clave `ecommerce` del archivo |
| la autogestión de una entidad en un comercio («La gestiona el usuario») | Comercios: entidades | Comercio → Entidades → Comportamiento | `lender behavior <comercio> <entidad> --self-management on` (también `--hide-probability`, `--collection`, `--app`) |
| sumarle entidades a un comercio o a un pdv | Comercios: entidades y edición del pdv | Comercio → Entidades · Activaciones | `lender add` · `activation set <comercio> <entidad> <pdv…\|all> on` · `lender remove` |
| un asesor de un comercio | Comercios: usuarios comerciales | Comercio → Usuarios | `user create <comercio> --name … --branch <pdv>` · `user list`; el de prueba, `test-advisor create` |
| una entidad nueva de un riel | Entidades (`/entidades`) | Entidades → Nueva, y su ficha | `lender create <archivo>` ([`examples/lender.json`](examples/lender.json)) · `lender info` · `lender find` |
| qué regla dura deja afuera a alguien | Validar usuario (el perfil de riesgo; no simula la entidad) | Entidades → Reglas → Simulador | `rules check <entidad> --document <cédula> [--all]` |
| reglas duras y de DataCrédito de un pdv | Reglas (`/reglas`) | Comercio → Reglas | `rules show` · `branch seed` · `datacredito set` |
| credenciales entre entidad y comercio | Integraciones | Integraciones → Credenciales · Salud | `credential show\|set` · `credentials health [<comercio>]` |
| Ágil Data, Mareigua, Experian, TusDatos, Ábaco… | Centrales de riesgo | Integraciones → Centrales | `risk-centrals` (sólo lectura). La consulta manual de Experian del admin viejo es facturable: no está en `bo`, a propósito |
| bloqueo de equipos (Trustonic, LB One) | Bloqueo de dispositivos | Comercio → Extras · Equipos | `extras set --device-locking on --tenant @env:VAR` · `device list\|show\|check\|swap\|confirm\|retry\|swaps` |
| buscar un cliente, sus solicitudes y sus códigos (OTP) | Usuarios (`/usuarios`) | Usuarios | `client find <texto>` · `client show <cédula\|id\|solicitud>` · `client otps <cliente>` · `client otp-reveal <cliente> [#]` |
| mover una solicitud de estado | Solicitudes (gestionar) | Solicitudes | `request status <solicitud> [--to <id>]`. Sólo entidades de riel 0 y 1 que no vengan de una tienda: una CreditopX la mueve el flujo |
| cualquier otra ruta | — | — | `bo get <ruta>` para leer · `bo call PUT <ruta> --body archivo.json` para escribir, con la misma guarda |

Lo que el backoffice tiene y `bo` todavía no (se llega con `get`/`call`): de Usuarios, los documentos, las respuestas de
centrales y la validación manual; el detalle de una solicitud
(`applications/{id}`, con perfilamiento y actividad). Para repetir una prueba sigue siendo `bin/pg admin client-disable`.

**Los códigos de un cliente** (`bo client otps`). Junta dos fuentes, como la pantalla: la base (tabla `otps`, con el
código en claro; en prod `bo` lo tapa) y el otp-service, que indexa por teléfono y correo, guarda el código cifrado y dice
si al cliente le queda cupo para pedir más. `client otp-reveal <cliente> [#]` revela uno del otp-service (el `#` de la
lista) y el backend registra quién lo miró; en prod pide `--yes-prod`. En QA sirve para no esperar el código en
#qa-messages. Medido el 2026-12-10: en local el otp-service no corre (la base sí trae los códigos); en dev, la cédula de
la última solicitud trajo sus dos códigos de la base y diez envíos del otp-service, todos validados y con cupo.
`otp-reveal` no se probó contra un ambiente con otp-service.

Lo que el backoffice NO tiene, entre sus áreas de `main` (applications, commands, flag-catalog, integrations, lenders,
merchants, staff, users…): la cartera de créditos CreditopX («Créditos de consumo» del admin viejo: pagos, plazos,
anulaciones, condonaciones). Eso sigue en el admin viejo.

⚠ **Una CreditopX sin autogestión no se puede elegir desde el asesor.** Al validar el preaprobado, el backend no le manda
el link al cliente ni sigue en la pantalla (`UserRequestService`, legacy-backend), y el front cae en «Unhandled case in
available-lenders.action» («No pudimos procesar tu solicitud»). `lender add` la deja apagada; por eso `apply` la prende en
los rieles 2 y 3. El caso por consola (`harness-case`) no pasa por esa pantalla y cierra igual: no lo detecta. Medido el
2026-12-10 en qa: la solicitud 505621 de CeluTest se trabó ahí y siguió apenas se prendió; en prod, 130 de 137 pares
CreditopX y los 17 del riel 3 la tienen prendida.

**Un comercio de prueba entero con su entidad** (sede física, tienda, asesor y una CreditopX nueva): los archivos y los
comandos de QA están en [`examples/qa-prueba/`](examples/qa-prueba/README.md), ensayados en local hasta un caso en 11.

**Una entidad nueva por archivo** (`bo lender create`). Lleva los datos del catálogo, que piden la pantalla y
`CreateLenderRequest` (`name`, `rt`, `country`, `url`, `logo`, `fees`, `rate`, `min_amount`, `max_amount`; en los rieles
2 y 3, `late_payment_rate`; en el 2, `waived_installments`), y `config` con la ficha: `originator_tax_id`, `cutoff`
(`monthly`, `biweekly` o `weekly`; se traba cuando hay créditos originados), `credit_line`, `requirements`,
`payment_method` e `identity_validation` (proveedores en orden: `aws`, `questions`, `ado`, `crosscore`, `evidente`).
`rules_from: <entidad>` copia la política dura y los perfiles de otra, si la nueva no tiene. Las mismas reglas que
`apply`: sólo hace lo que falta, `--dry` dice qué haría y cierra con lo que le falta para operar (`lender info`).

- La entidad nace apagada para los comercios: después va `lender add` y `activation set` en el comercio que la use.
- ⚠ **Una entidad de consumo no guarda reglas sin un perfil «Premium Plus»** (422). La pantalla lo arma con lo más
  estricto entre la plantilla y su primer perfil (`premium-plus.ts` del monorepo); `bo` no imita esa lógica: copiá de
  una entidad que ya lo tenga, o agregalo en la pantalla. Medido: la 129 de local no tiene, y copiar de ella falla.
- Lo que no se ve en la ficha (`requirements`) se manda en cada corrida.

**Por qué una entidad deja afuera a alguien** (`bo rules check`). Es el simulador del editor de reglas: toma lo que está
guardado de esa cédula (formulario y centrales) y evalúa la política dura y cada perfil, sin escribir ni consultar
centrales. Medido el 2026-12-10 en local: el caso 468546 (score dictado 300) sale «RECHAZA» con `✗ Score mínimo · pide
mínimo 400 · tiene 300`, y los perfiles ni se evalúan. Sirve para las CreditopX (el motor de cupo); una entidad de API
(riel 1) decide en su lado.

**El cambio de equipo** (`bo device`, CORE-654). `list` y `show` dicen qué créditos tienen equipo y qué dice AHORA la
plataforma de bloqueo; `check` revisa el IMEI nuevo (que no sea de otro crédito vigente y que la plataforma lo acepte);
`swap` arranca el cambio y le manda el código al cliente por WhatsApp y SMS; `confirm` lo cierra con ese código; si un paso
con la plataforma quedó a medias, `retry … release|undo`. `swaps <comercio> <id>` muestra los pasos uno por uno y qué
falta.

Se prueba en local contra Candado ([`candado/CLAUDE.md`](../candado/CLAUDE.md)): el `.env` del legacy del backoffice
local apunta `MERCHANT_GATEWAYS_HOST` al gateway real frente a la plataforma simulada (:5274) y `MESSAGING_SERVICE_HOST`
al buzón (:5275), así que nada sale de la Mac. ⚠ Ese `.env` es el de la copia `github/legacy-backend-bo-local`, y
`bin/candado backend on|off` sólo cambia el de `github/legacy-backend`: la copia se edita a mano (y se aplica con
`docker exec bo-local-legacy php artisan config:clear`). `bin/candado backend status` muestra las dos. El código se lee con `bin/candado messages --n 1`. Medido el 2026-12-10, crédito 468529 del
comercio 270:

    bin/bo device check 270 468529 <imei-nuevo>       # ✓ en los créditos · ✓ en la plataforma
    bin/bo device swap 270 468529 <imei-nuevo>        # cambio #17, el código al buzón
    bin/bo device confirm 270 17 111111               # 422 «El código no coincide»
    bin/bo device confirm 270 17 <código>             # COMPLETED: revalidate, status_old, enroll_new, status_new, save, release_old

Con `bin/candado phone <imei-actual> --tenant local-270` y `bin/candado fail-at release_old` (la falla sólo pega sobre el
celular «en foco»), el cambio #19 quedó `RELEASE_PENDING` («el crédito ya tiene el equipo nuevo, pero no se pudo liberar
el anterior», 502); después de `fail-at clear`, `bo device retry 270 19 release` lo cerró.

## Reglas al sumar un comando

- Un comando es `sustantivo verbo` (`merchant show`, `branch create`) y vive en `boCommands` de
  `cmd/pg/backoffice.go` con su grupo, su uso, su resumen y `writes: true` si escribe: así pasa por la guarda
  (`backoffice.CheckWrite`). Lo que sirve a más de un comando (buscar el comercio, el pdv, la entidad, un catálogo) va
  en el conector (`connectors/backoffice/lookup.go`).
- Todo comando acepta `--json` (la respuesta tal cual, para un agente) y el comercio por id o por nombre.
- La ruta sale del código de `main` (`Modules/Backoffice/routes/backoffice.php` en legacy-backend, y el proveedor de
  datos de `apps/backoffice` para lo que va a merchant-api), no de adivinar: el cuerpo que pide cada `POST`/`PUT` está
  en su `FormRequest`.
- La ayuda (`help`, `-h`, `--help`, sin argumentos) no toca la red; un comando desconocido sale con 2, y uno al que le
  faltan argumentos también, con su uso por stderr y antes de la red (`boRequired` cuenta los posicionales del `usage`:
  lo que no va entre `[]` ni es el valor de una `--bandera`; un `usage` mal escrito frena un comando que andaba)
  ([`tools/CLAUDE.md`](../tools/CLAUDE.md) §«La ayuda de un CLI no arranca nada»). Sale 1 si el pedido falló y 3 sin
  sesión.
- `bo get <ruta>` es para explorar una ruta antes de volverla comando.
- Un comando que configura algo del comercio se suma también al archivo de `apply`: su clave en `boSpec`, su paso (que
  lee, compara y llama al comando) y su salida en `export` (`cmd/pg/backoffice_apply.go`). Si arregla una regla de la
  salud, va en `boHealthFix` (`<pdv>` o `<entidad>` si el comando toma uno, `<pdv…>` si toma varios).
