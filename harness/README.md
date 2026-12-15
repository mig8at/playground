# harness · el arnés que MANEJA el wizard

> Harness de pruebas del onboarding de Creditop: **Playwright + TypeScript manejando el wizard real**
> (`loan-request-wizard`, :5174) de punta a punta — desde el monto hasta el cierre del crédito.
> Su camino headless es `dev/sweep.ts` (mismo modelo de aserción, sin navegador).

> 🔒 Convención de `my-tools/`: **commit local; el push lo decide Miguel.**

## Por qué existe

Probar un flujo de originación a mano cuesta 10 minutos y es irrepetible: hay que loguear un asesor por
Cognito, conseguir un teléfono que bypasee el OTP, pasar un KYC que llama a centrales reales (Experian,
TusDatos, AgilData, Mareigua) y esquivar media docena de proveedores externos que en local no resuelven.

Este harness **corta todo eso sin falsear el producto**:

- El perfil aprobado **no se consigue, se inyecta**: `pkg/inject.ts::synthFill` escribe identidad +
  summaries + field values + **la fila Experian encriptada** (cripto Laravel portada en
  `pkg/laravel-crypt.ts`) directo en el `user_request`. El wizard de ahí en adelante corre REAL.
- Lo que no se puede automatizar (foto del documento / ADO, checkout hosted de Wompi) se **intercepta**,
  no se saltea a ciegas.
- Los proveedores que en local apuntan a hosts `*.fake` tienen su **mock con puerto propio** (§Mocks).

Es autosuficiente en TS: habla MySQL directo con `mysql2` (`pkg/db.ts`), sin shellear a nada.

---

## Arranque rápido

Pre-requisitos: **Node 22.18+ (o 23.6+)** y npm — el harness corre `.ts` con node nativo, sin `tsx`
(`panel/server.ts`, `bin/dbops.ts`, `dev/sweep.ts`, `close-lender.ts`, `create3.ts`). Con Node 20 no hay
type-stripping y no arranca ni `npm run dev` (`ERR_UNKNOWN_FILE_EXTENSION`).

```bash
npm install
npx playwright install chromium

npm run dev            # ← LA ENTRADA: Panel del harness en http://localhost:5195
```

El panel es un `node panel/server.ts` sin dependencias. Elegís comercio → definís el usuario sintético
(nombre / documento / edad / ingreso / score / negativos / consultas) → prendés y apagás lenders de la
sucursal → "Preparar + Lanzar ▶". Por debajo shellea `bin/dbops.ts` y `bin/advisor`, y te muestra la
consola de la corrida en vivo.

### Diagnóstico antes de una corrida

```bash
make harness-environment TARGET=local LIVE=1
make harness-environment TARGET=local LIVE=1 MOCKS=bureaus,pdf-mapper JSON=1
```

Sin `LIVE=1`, conserva el chequeo estático de configuración. Con él añade sondas de **sólo lectura**:
el ping real de la API (`GET /api/`, `ping=Pong!`), una petición al wizard sin seguir redirecciones,
y conexión/autenticación de MySQL con `SELECT 1`. No crea clientes, inicia sesiones ni reinicia procesos.
Consulta los servicios en paralelo, con cinco segundos de espera por sonda
(`TIMEOUT_MS=10000` para ampliar la espera; máximo 60000).

En local también consulta los puertos del registro de mocks que comparte con el panel.
Los mocks son **opcionales** salvo los ids declarados en `MOCKS=`: exige los que use tu caso.
Un puerto accesible sólo demuestra que hay un proceso escuchando; no valida su contrato.
La respuesta del wizard tampoco comprueba sus rutas, login ni configuración:
para eso está `make harness-wizard TARGET=local` (sólo diagnostica; `FIX=1` lo reinicia).

El diagnóstico distingue una conexión rechazada, una espera agotada, un HTTP de error y un 200
que no identifica al backend. Cada fallo lleva el comando o la configuración que revisar.
`TARGET=local` rechaza URLs/hosts remotos antes de consultarlos.
El programa devuelve **0** cuando la configuración y las sondas requeridas pasan, **1** si hay fallos y **2** si los argumentos son inválidos.
`JSON=1` añade `health.checks` con estado, motivo, duración y recomendación.
Con `make`, un fallo del programa se informa con código 2 (la convención de Make).
Esto comprueba el entorno; el desenlace del crédito sigue comprobándose con una corrida.

### Preparar y observar una corrida en el panel

La configuración se agrupa en **Dónde**, **Qué recorrido** y **Con qué persona**. La barra de
lanzamiento resume el caso elegido; el mapa empieza plegado y se abre al ejecutar. Los cambios
globales de entidades están en **Configuración del entorno**, separados de los datos de la persona.

**Perfiles reutilizables** guarda ingreso, ocupación, score, negativos y consultas en este navegador.
No guarda identidad ni cambia el ambiente. Aplicar un perfil carga sus valores; guardar con el mismo
nombre lo actualiza. Si faltan servicios locales, el aviso junto a Lanzar lleva a sus comandos,
que se pueden copiar sin ejecutarlos desde el panel.

Durante la corrida, la tarjeta de actividad muestra los mensajes del runner y los datos para tipear.
La configuración queda bloqueada hasta completar la recolección de evidencia. **Proceso terminado**
describe el proceso: el desenlace del crédito se consulta en la consola y su evidencia de BD.

Por terminal, lo mismo (los bins son *plumbing*, no una segunda entrada):

```bash
bin/advisor pullman              # MANUAL: login asesor (Cognito real) → queda en monto, manejás vos
bin/advisor pullman auto         # GUIADO: siembra cada pantalla, vos das "Continuar"
bin/advisor pullman auto rejected  # 3er arg (solo con auto): success (default) | rejected | pending
bin/ecommerce pullman [auto]    # igual, pero entra por el CHECKOUT de la tienda (sin asesor)
#  equivalente por make:  make run|auto <asesor|ecommerce> <merchant>
```

**El comercio va PRIMERO.** `bin/advisor auto` es el error típico y el script lo rechaza explícitamente.

### Los dos targets

| | `dev` (default) | `local` |
|---|---|---|
| Backend | `legacy-backend.inertia-develop` (**necesita VPN**) | `http://localhost` (Docker/Sail) |
| DB | RDS compartido | mysql local |
| Login | Cognito Hosted UI real (`login.creditop.com`) | el mismo pool (es compartido) |
| Escrituras | **guardadas** por `I_KNOW_THIS_TOUCHES_SHARED_DEV=1` | libres |
| Mocks locales | solo `mock-preapprovals` | + payvalida · mdm · lenders · forms (abaco y pdf-mapper: a mano; redirect: solo entrada ecommerce) |

Lo elige `E2E_TARGET`/`CFE_TARGET` y `pkg/db.ts` lee el `.env.<target>` correspondiente (`.env.dev` /
`.env.local`, ambos gitignored: credenciales de DB + `APP_KEY`, que es lo que cifra la fila Experian).
**El panel fuerza `local`, `dev` o `staging`** y agrega el guard solo cuando el target NO es local.

⚠ **`staging` comparte la BD con `dev`, pero NO el backend.** En el cluster `inertia-develop` conviven
dos servicios: `legacy-backend` (sirve `develop`) y `legacy-backend-qa` (sirve **`qa`**) — el detalle y
el costo de confundirlos está en [`CLAUDE.md`](CLAUDE.md) §targets. Consecuencia práctica: **lo que
verificás en BD es el mismo dato en dev y en staging** (dos corridas simultáneas se pisan — separalas
por teléfono/documento), pero **el código que responde es otro**. La config vive en `.env.staging`
autosuficiente (la capa compartida `env/` se eliminó el 2026-07-22).

---

## La cadena: panel → bin/advisor → guided.spec.ts

Todo el flujo interactivo vive en **un solo spec**: [`dev/guided.spec.ts`](dev/guided.spec.ts) (893 líneas).
`bin/advisor` es el que prepara el terreno y lo lanza; el panel es el que lanza a `bin/advisor`.

Lo que hace `bin/advisor` antes de correr el spec, en orden (cada fase imprime `○ pendiente` / `● hecha`
— si algo se cuelga, **la última línea con `○` sin su `●` es el paso exacto**):

1. **load-permiso** — asocia la fila `users` del asesor al comercio (`dbops assign`), *sólo si no está ya
   ahí*. Un asesor = un comercio: `bin/advisor motai` lo mueve, `bin/advisor pullman` lo devuelve.
2. **scrub-cliente** — borra el usuario del teléfono de bypass para que vuelva a ser "TEMPORAL USER" y
   caiga en `/personal-info`.
3. **backend** — un `curl` al endpoint allied ANTES del cold-boot. Un 5xx del backend mata el dev server
   del wizard (react-router SSR + Node 25: un `UnhandledPromiseRejection` lo tumba), así que se corta acá
   en vez de perder 3 minutos booteando un wizard condenado.
4. **frontend** — levanta el wizard en :5174 con `VITE_API_URL` apuntando al target. Si ya estaba arriba
   contra OTRO backend, lo reinicia (marca el valor en `/tmp/asesor-wizard.api`).
5. `npx playwright test dev/guided.spec.ts --headed --workers=1`.

Dentro del spec: monto → teléfono (`qa_otp_bypass_phones`) → **OTP = últimos 4 dígitos** → y en
`/personal-info` la jugada central: en vez de enviar el formulario (que dispararía el KYC REAL), llama a
`synthFill` in-process y navega a `/lenders`. De ahí elegís el lender y el demo ramifica.

### Las dos ventanas (A / B)

El flujo real de CreditopX es de **dos dispositivos**, así que el demo abre dos ventanas en mitades
([`pkg/windows.ts`](pkg/windows.ts) es la fuente única de tamaño y posición — el tiling va por CDP y solo
funciona headed):

| | Qué es | Qué corre ahí |
|---|---|---|
| **A** (izq.) | el dispositivo del **comercio** (el asesor) | login → monto → tel → OTP → datos → `/lenders` → queda en el handoff `/continue` (QR o "link por WhatsApp") |
| **B** (der.) | el **celular del cliente** | espera en un placeholder hasta que A resuelva, y ahí abre lo que le toca al cliente |

| Rama que toma A | Qué muestra B | Por qué |
|---|---|---|
| **rt=2 in-platform** (CreditopX) | `/self-service/{hash}/{ur}/confirmation` → journey real hasta la firma | handoff genuino de 2 dispositivos |
| **Modal self-management** (Sistecrédito, Meddipay) | portal del lender ([`mock-bank/index.html`](mock-bank/index.html), genérico por `?lender=`) | el modal cierra el flujo *para A*, pero el cliente sigue por WhatsApp en su celular |
| **Redirect externo rt=1** (Bancolombia) | una tarjeta que **explica**, no simula | ese redirect ocurre de verdad en la MISMA ventana A; mandarlo a B enseñaría un modelo equivocado |

Tres cosas que no son obvias:

- **B no hereda la sesión de A, a propósito**: `/self-service/*` cae en el layout público del wizard
  (`requireUserWithSession` solo lo exige `/merchant/*`). Es el celular del cliente, que en la vida real
  no tiene la sesión del asesor.
- **A también usa user-agent de iPhone**: el wizard gatea validación y `loan-approved` por
  `onlyMobileValidation` — con UA de escritorio responde 403 y el loader queda en blanco.
- **El ADO (captura de identidad) está mockeado** en B: es una foto del documento, no automatizable. Se
  intercepta `**/validation-status`. La firma del pagaré sí es real (OTP con el teléfono de bypass).

### El registro de comercios: `harness.json` (versionado)

Cada comercio con su sucursal POR BASE (local, la compartida de dev/qa/staging y prod). Los que llevan `panel: true` son
la barra del panel, en el orden del archivo, con su país y una nota de lo que ejercitan. El formato y el porqué:
`pkg/flows.ts`.

```jsonc
{
  "version": 2,
  "otp_bypass_phone": "3131010101",                                 // OTP = 0101
  "merchants": { "sonria": { "name": "Sonría", "panel": true, "country": "Colombia", "note": "…",
                             "bases": { "local": { "branch": "76db47f5", "branch_id": 3, "allied_id": 26, "allied_slug": "sonria",
                                                   "advisor": "c44ed36af-fake@creditop.com" },
                                        "shared": { … }, "prod": { … } } } }
}
```

Cada base guarda lo que identifica al comercio AHÍ —los ids y el slug no coinciden entre bases—. Lo que cambia (las
entidades, la cuenta de Cognito del asesor) no se guarda: lo mide el panel al abrir. Ni claves ni `sub`.

Se agregan y se asocian **por consola**, no desde el panel:

    make harness-merchants                                   # los de la barra, con su sucursal en cada base
    make harness-merchants A='add sonria'                    # lo busca en las tres bases (la sucursal del asesor de prueba)
    make harness-merchants A='associate alta prod <hash|comercio>'   # cuando en esa base se llama distinto
    make harness-merchants A='check dev'                     # ¿lo guardado sigue siendo cierto en su base?
    make harness-merchants A='refresh'                       # lo vuelve a leer de cada base (sin cambiar la sucursal)

Si el comercio no está, `bin/advisor` lo resuelve con `dbops list` y lo anota solo (fuera de la barra).

---

## Mocks locales — puertos verificados

Cada uno existe porque un muro concreto lo pedía. Todos: `bin/mock-X [start|stop|status|logs]`.

| Mock | Puerto (env) | Qué destraba | Lo levanta |
|---|---|---|---|
| `mock-preapprovals` | **8095** `MOCK_PA_PORT` | MS de pre-aprobaciones: todas las cards aprobadas con cupo, sin proveedores externos | `bin/advisor` **siempre** (salvo `E2E_REAL_PREAPPROVALS=1`) |
| `mock-redirect` | **8096** `MOCK_REDIRECT_PORT` | shim del redirect de infra `/checkout/{hash}` → wizard, + `/return` (la "tienda" a la que vuelve el cliente) | `bin/ecommerce` |
| `mock-payvalida` | **8097** `MOCK_PV_PORT` | rt=1 Bancolombia (#8, `action = Payvalida`): sin `PAYVALIDA_HOST` la URL sale sin host → cURL error 3 | `bin/advisor` en `local` |
| `mock-mdm` | **8098** `MOCK_MDM_PORT` | IMEI / device-locking de SmartPay (`merchant-gateways.fake`) + los 3 crons de servicing | `bin/advisor` en `local` |
| `mock-lenders` | **8099** `MOCK_LENDERS_PORT` | pasarela de entidades que sí integran (Sistecrédito…). Ruta desconocida → responde 200 y la **loguea en mayúsculas** | `bin/advisor` en `local` |
| `mock-pdf-mapper` | **8100** `MOCK_PDFMAP_PORT` | `vinculacion` de Credifamilia es microservicio **por diseño** (sin fallback Blade) | a mano |
| `mock-forms` | **8101** `MOCK_FORMS_PORT` | schema del flujo DINÁMICO (RD, `country_id=60`) — sin él: "Formulario no encontrado" | `bin/advisor` en `local` |
| `mock-abaco` | **8102** `MOCK_ABACO_PORT` | Ábaco (ingresos gig del renting Motai): solo `init` y `login` — `/results` y `/platforms` ya están resueltos en el código | a mano |
| `mock-financial-health` | **4000** `MOCK_FINHEALTH_PORT` | MS de salud financiera de la pantalla del ASESOR (`financial-profile`, decisión Motai renting/rto). **No inventa**: lee el sintético real de la BD local (ingreso 87, score, `abaco.average_income`). Puerto = el `FINANCIAL_HEALTH_API_URL` que el `.env` del wizard ya trae (F-70) | `bin/advisor` en `local` |
| `mock-bancolombia` | **8104** `MOCK_BC_PORT` | **La API de Bancolombia, los dos productos** (BNPL 68 y Consumo 100). En local `BANCOLOMBIA_HOST=https://bancolombia.fake` es un placeholder a propósito → sin mock los 8 pasos de BNPL y los 11 de Consumo mueren con `cURL error 6`. Rutea **por la cola del path** (los prefijos son env). Control: `POST /_control/escenario {hasQuota,balance,bnplStatus,consumoStatus,errorCode}`. ⚠ En los éxitos **no** manda `errors` ni vacío: el controller usa `isset()` y un `[]` se lee como error | `bin/advisor` en `local` |
| `mock-corbeta` | **8103** `MOCK_CORBETA_PORT` | **API Fondos de Corbeta**: el servicio del COMERCIO que emite el PIN del código de compra en caja (canal QR). Contrato leído de `Allieds/Corbeta.php`: `getToken` · `setOrder` (el PIN va **embebido en el texto**, como lo raspa `CodeGenerationService:72`) · `getOrder` (array plano, filtra por `EstadoOrden`). Control en caliente: `POST /_control/facturar {pin}` pasa la orden a estado 3 → el código **deja de mostrarse** (es la sutileza que hoy sale del filtro, no de una regla). `MOCK_CORBETA_FAIL=1` → 400, que dispara el bug P1 del backend (variable no asignada → `Error` que ningún catch atrapa) | `bin/advisor` en `local` |

Casi todos aceptan un env para **forzar el camino de error** (`MOCK_*_FAIL=1`, `MOCK_MDM_EMPTY=1`,
`MOCK_PV_CODE≠0000`) y `MOCK_PA_DELAY_MS` para poder VER el loader de las cards.

El backend corre en Docker: apuntalo con **`host.docker.internal:<puerto>`**, no `localhost` (excepto
Payvalida, que en su header dice `localhost`; verificá contra tu `.env` de legacy-backend).

Hay además dos mocks *in-process* que no son servidores: [`pkg/wompi-mock.ts`](pkg/wompi-mock.ts)
(intercepta el checkout hosted de la cuota inicial) y [`pkg/pdf-mock.ts`](pkg/pdf-mock.ts) (sirve un PDF
válido en `sign-documents`, porque en local el bucket S3 es `local-mock` y el visor muestra
"Error al cargar el documento" ×3 → no se puede firmar).

---

## Barrido headless: `dev/sweep.ts`

Probar N comercios × M entidades por UI cuesta minutos por corrida; por API son segundos. `sweep` imita
las llamadas del wizard pantalla por pantalla, **sin navegador**, contra el backend local (default
`E2E_TARGET=local`, pero un `E2E_TARGET` ya exportado en tu shell **GANA** — verificá que no tengas `dev`
exportado antes de barrer, porque sweep siembra uReqs):

```bash
node dev/sweep.ts matrix motai pullman        # conducta de CADA entidad: standBy | modal | redirect | otp-lender | ERROR+causa
node dev/sweep.ts close  motai 168 2000000    # cierre rt=2 entero por API, paso por paso con su HTTP status
node dev/sweep.ts abaco  motai 169            # cadena renting: requiere → init → login(1,2) → results
```

Manda `x-cognito-identity-id` en todas sus llamadas — sin ese header, `update-user-request` **borra el
asesor de la solicitud en silencio** (`corporate_user_id = NULL`) y Ábaco después revienta. Los hallazgos
de estos barridos están numerados como `F-xx` en `knowledge/traps/traps.md`.

---

## Estructura

Organizada por los **tres ejes** del modelo `canal → comercio → lender`:

```
harness/
├── panel/{server.ts,index.html}   ← LA ENTRADA (:5195) — wrapper fino sobre dbops + bin/advisor
├── bin/                           ← plumbing por terminal
│   ├── advisor · ecommerce        ← el flujo guiado/manual (ecommerce = wrapper con CFE_ENTRY)
│   ├── dbops.ts                   ← ops de DB: whois|assign|revoke|scrubphone|list|ecommerce-url|
│   │                                 synth-fill|estado11|lender-rt|lenders-for|lender-set|lender-sort|flow-id
│   ├── mock-*                     ← la flota (§Mocks)
│   ├── close-lender               ← → close-lender.ts: clona un rt=2 con min_initial_fee>0 en TODAS las
│   │                                 categorías (el muro del cierre era el scoring, no Wompi)
│   ├── panel                      ← = npm run dev
├── pkg/                           ← infra
│   ├── db.ts (mysql2 + guard) · inject.ts (synthFill) · laravel-crypt.ts (fila Experian)
│   ├── advisor.ts · merchants.ts · ecommerce.ts (contrato base64) · cognito.ts · config.ts
│   ├── windows.ts (A/B) · wompi-mock · pdf-mock · payvalida-mock · mock-control (X-Fake-Scenario)
│   ├── close.ts (cierre rt=2 por secuencia backend) · flow.ts · composer.ts · wizard-steps.ts
│   └── account-lock.ts (mutex de la cuenta 1827080) · error-shape.ts · dynamic.ts (flujo RD)
├── dev/     guided.spec.ts (EL flujo) · sweep.ts (headless) · specs de login/probe
├── channel/ eje CANAL: ecommerce-*, otp-*, kyc-*, vtex-checkout, smoke + steps.ts
├── merchant/ eje COMERCIO: pullman-*, motai*, smartpay-*, corbeta, credifamilia, cupo-rotativo + seed.ts
├── lender/  eje LENDER (cierre por UI): creditopx-close, cierre-x, wompi-close + close.ts
├── e2e/     composición: triplet.{ts,spec.ts}, happy-path, marketplace-select
├── mock-*/  los servidores (server.mjs) + mock-store/ y mock-bank/ (páginas file://)
├── create3.ts  ← LOCAL: crea 3 lenders Motai de prueba (credit/renting/rto). `node create3.ts --clean`
└── _scratch/   specs manuales, excluidos del run
```

---

## Correr los specs sueltos

```bash
npm test                          # ⚠ pelado corre TODO, también lo interactivo (abajo): pasale rutas
npx playwright test e2e/triplet.spec.ts merchant/corbeta.spec.ts   # los que corren verde
npm run test:ui                   # recomendado mientras escribís uno nuevo
npm run show-report
make harness-check                # los tipos (tsc, ~2 s, no ejecuta nada); harness/Makefile ya no corre nada
```

⚠ **`npm test` colecta 380 tests en 68 archivos (`npx playwright test --list`, 2026-12-12), y ahí adentro entran los `dev/*.spec.ts`** — incluido
`dev/guided.spec.ts`, que es **interactivo** (espera tus clicks hasta 5 min por pantalla) y los de login
contra Cognito. `testIgnore` solo excluye `_scratch/`, `node_modules/`, `playwright-report/` y
`test-results/` — ninguna carpeta de specs reales, así que `dev/` entra igual. Si querés un run
desatendido, pasale rutas.

⚠ Muchos specs son **`test.fixme`** (aparecen como `fixme`, ni pasan ni fallan): "todo verde" ≠ cobertura.
El estado por-test, con el motivo de cada fixme, vive en [`VALIDATION.md`](docs/VALIDATION.md).

Al fallar, Playwright deja `test-results/<test>/{trace.zip,screenshot.png,video.webm}`
(`npx playwright show-trace <path>`). El flujo guiado además saca fotos numeradas a `.auth/`
(`guided-NN-*.png`, y `guided-ERROR-NN` cuando la app muestra su banner de error).

---

## Observabilidad local (Loki + Tempo)

`make harness-obs-up` levanta Loki (:3100) y Tempo (:4318) **reales** en Docker (`bin/loki-local` ·
`bin/tempo-local`), igual que MySQL: un mock obligaría a reimplementar LogQL y el forense quedaría
validado contra la imitación. Tempo no es opcional si querés `trace_id`: `initializeOpenTelemetry()`
hace `if (!$endpoint) return;`, y sin SDK no hay span que estampar.

El backend local necesita en su `.env`:

```bash
GRAFANA_ENABLED=true  GRAFANA_LOKI_ENABLED=true  GRAFANA_TEMPO_ENABLED=true
GRAFANA_LOKI_ENDPOINT=http://host.docker.internal:3100
GRAFANA_TEMPO_ENDPOINT=http://host.docker.internal:4318/v1/traces
# usuario/token vacíos, y LOG_CHANNEL=loki — no `stack` (ver CLAUDE.md: rompe el request)
```

## Variables de entorno

| Variable | Default | Para qué |
|---|---|---|
| `E2E_TARGET` / `CFE_TARGET` | `local` (desde el 2026-12-12; antes `dev`) | target del harness; `pkg/db.ts` lee `.env.<target>` |
| `E2E_BASE_URL` | `http://localhost:5174` | dónde corre el wizard |
| `E2E_MOCK_URL` | `http://localhost` | baseURL del backend local |
| `E2E_PARTNER_HASH` | `3e67eade` | hash del aliado para entrar al flujo |
| `E2E_ADVISOR_ACCOUNT` | lo setea `bin/advisor` | el asesor de prueba del comercio (`c<hash>-fake@creditop.com`); entra con `ALLIED_TEST_ADVISOR_PASSWORD` de `connectors/.env.<ambiente>`. Sin él los specs gated **skipean** |
| `I_KNOW_THIS_TOUCHES_SHARED_DEV` | `1` en `.env.dev` | guard de `assertWriteAllowed()` para escrituras a DB compartida |
| `E2E_GUIDED` · `E2E_ENTRY` · `E2E_RESULT` | los setea `bin/advisor` | guiado/manual · cognito/ecommerce · success\|rejected\|pending |
| `E2E_INJECT` · `E2E_STEP_TARGET` · `E2E_AMOUNT` | los setea el panel | inyectar buró sí/no · saltar a monto\|phone\|personal-info\|lenders · monto |
| `E2E_SYNTH_*` | los setea el panel | perfil sintético (INCOME/SCORE/NAME/DOCTYPE/DOC/GENDER/AGE/NEG/CONS/OCC/DOB/EXP/EMAIL) |
| `E2E_REAL_PREAPPROVALS` | `0` | `1` → usa el MS de pre-aprobaciones real (lento, VPN) en vez del mock |
| `E2E_SHOTS` | `1` | fotos del trazo (apagar con `0`) |
| `E2E_PREVIEW` | `0` | tiling A/B; lo pone en `1` `bin/advisor` — con `npx playwright test` no hay preview |
| `E2E_PREVIEW_SLOWMO` | `150` | slow-mo; solo aplica si `E2E_PREVIEW=1` |
| `PANEL_PORT` | `5195` | puerto del panel |
| `CI` | — | activa retries + reporter de GitHub |

---

## Gotchas

- **`/lenders` da "Error al obtener las opciones de financiamiento"** → casi siempre es un **500 de
  `lenders-v2`**, no del harness. En local la causa típica es que falte `H2O_API_HOST` en el `.env` de
  legacy-backend: el profiler ML llama a H2O, `config()` devuelve `null` → `->baseUrl(null)` → **TypeError**
  que ningún `catch (Exception)` atrapa. Fix local (falla rápido y cae al fallback de matrices, que es el
  orden que corre en prod igual): `H2O_API_HOST=http://127.0.0.1:9` + `H2O_API_KEY=local-disabled`.
  El `preflightLenders()` del spec lo detecta ANTES de navegar y te imprime la excepción — sin él no se ve
  nada, porque el loader es **SSR**: el 500 nunca llega al browser como 5xx, llega como HTML del error
  boundary. Y ojo: el health-check de `bin/advisor` pega a `/api/loans/allied/{hash}`, que **responde 200
  aunque `lenders-v2` esté roto** → verde en falso para este fallo.
- **El eje ecommerce solo resuelve Bancolombia (F-54, que corrige a F-40)**: la entrada por checkout
  existe, pero el marketplace de esa vía quedó acotado y en local se degrada — probalo contra `dev`.
  Antes de invertir tiempo ahí, leé F-54 en `knowledge/traps/traps.md`.
- **`npm run test:onboarding` está roto**: apunta a `tests/onboarding`, carpeta que no existe.
- **Un asesor = un comercio.** Cambiar de comercio en `dev` **escribe en la BD compartida** (reversible,
  con guard). `node bin/dbops.ts revoke` restaura desde `.asesor-snapshot.json`.
- **El scrub del teléfono borra la corrida anterior**: cada arranque hace `scrubphone`, que elimina el
  usuario del teléfono de bypass y arrastra sus solicitudes. Si `lenders-v2` te dice que el uReq no existe,
  suele ser eso.
- **`bin/advisor` mueve el `.env.local` del wizard** a `.env.local.asesor-bak` mientras corre (si lo dejara,
  Vite hot-reloadearía valores fake) y lo restaura en un `trap EXIT`. Si matás el proceso con `kill -9`,
  revisá que haya vuelto.
- **`create3.ts`, `close-lender.ts` y `dbops lender-set` escriben datos sintéticos.** Son reversibles
  (`--clean`, `--clean`, status inverso) pero `lender-set` toca `lenders.status`, que es **global**.
- **Los `data-testid` ya viven en el FRONT**, no en un parche local. Eran `bin/testids on|off` sobre
  `patches/e2e-testids.patch`, y los dos se borraron el 2026-09-09 al mergearlos al monorepo
  (`Creditop-SAS/frontend-monorepo#983`). ⚠ El motivo de borrarlos importa más que el ahorro: un parche
  es una SEGUNDA fuente de verdad, y la que estaba rota ganaba por descuido — medido ese día, **3 de
  sus 4 archivos ya no aplicaban** porque el front había cambiado en junio, y nadie se había enterado.
  Los siete de hoy: `amount-input`/`-submit`, `phone-input`/`-submit`, `otp-input`/`-submit` y
  `lender-toggle-<id>`.

---

## Docs de esta carpeta

| Doc | Qué aporta |
|---|---|
| [`VALIDATION.md`](docs/VALIDATION.md) | **estado por-test**: qué corre verde, qué es `fixme` y POR QUÉ. Además: fake del forms-service de SmartPay, mutex de la cuenta de prueba, login Cognito y re-apuntado de comercio |
| [`PLAN-PRUEBAS.md`](docs/PLAN-PRUEBAS.md) | backlog accionable: testids pendientes con rutas reales, helpers por construir, orden de trabajo. Y la premisa corregida (el muro del cierre rt=2 no eran los testids, era la config de lender del mirror) |
| [`lender/README.md`](lender/README.md) | ⚠ **stale**: dice "vacío por ahora", pero el eje ya tiene `close.ts` + 3 specs |
| [`mock-forms/schemas/README.md`](mock-forms/schemas/README.md) | cómo bajar el schema REAL de un comercio del flujo dinámico (con VPN) para que `mock-forms` lo sirva en vez del genérico |

**Contexto técnico** (`response_type`, estados, entidades): `knowledge/` y el código de `main`.
Canon es una consulta opcional de negocio o producto cuando falta algo que no se puede comprobar
en local; no es requisito para preparar ni correr el harness.
`knowledge/traps/traps.md` reúne los muros conocidos: buscá tu síntoma antes de depurarlo.

> ⚠ Varios docs de esta carpeta (`VALIDATION.md`, `PLAN-PRUEBAS.md`, `lender/README.md`) y algunos
> comentarios de specs todavía enlazan `../docs/*.md`. **Esa carpeta fue borrada** de `main` (absorbida por
> el árbol de contexto); son punteros rotos, recuperables con `git show 159906a:docs/<ruta>`.

## Filosofía

- **Bug-compatible con producción**: lo que falla acá debe fallar igual en prod. Si un test pasa contra el
  mock pero el flujo real está roto, el bug es del mock.
- **Mockear lo mínimo, y delatar lo desconocido**: `mock-lenders` responde 200 a rutas que no conoce y las
  loguea en mayúsculas — el próximo muro se documenta solo en vez de aparecer como un error opaco.
- **Lentos pero claros**: 5-30s por test es aceptable. Cuando falla, el video + trace + las fotos de
  `.auth/` tienen que mostrar exactamente qué pasó.
- **Selectores semánticos** (`getByRole`/`getByLabel`/`getByText`). Si Playwright se queja de ambigüedad,
  es señal de que al FE le falta un `aria-label` o un `data-testid`, no de que el test esté mal escrito.
