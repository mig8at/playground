# Revisión de herramientas · tanda B (harness · ecommerce · tienda-simple · captura)

Fecha: 2026-12-12. Sólo lectura: no se editó nada del repo, no se corrió nada contra un ambiente, no se ejecutó ni
importó ningún script de `harness/dev` salvo por `make harness-recipe` (sólo lista), que la consigna permitía.
Sin `timeout` en la Mac (no está instalado): los cortes se hicieron con `perl -e 'alarm N; exec …'`.

---

### harness

Qué hace: valida una tarea corriéndola contra el código real. Runners por consola (`dev/`), el panel visual (:5195),
mocks de proveedores, suites JSON, recetas PHP en la app local y forense (Loki, PostHog). Es la herramienta más
grande de la tanda: 40.092 líneas de TS en `dev/ bin/ pkg/ panel/`, 92 entradas `harness-*` en `make`.

Mediciones:

| comando | tiempo | resultado |
|---|---|---|
| `make` (el catálogo entero) | 0,03 s | 245 líneas, 92 con «harness» |
| `make harness-check` (`tsc --noEmit`) | 2,1 s | 0 errores |
| `node --check` sobre `dev/ bin/ pkg/ panel/ mock-*/` y los dos `.ts` de la raíz | 9,2 s | **6 «errores» falsos** (abajo, #6) |
| `make harness-recipe` (la lista) | 0,1 s | 11 recetas, bien |
| `make harness-plan` | 0,18 s | sólo dice que se reemplazó y lista `runs.json` |
| `make harness-failures` | 0,21 s | 446 corridas desde el 2026-11-03: 25 rojos · 35 intermitentes · 88 verdes |
| `make harness-flows` / `harness-merchants` | 0,22 s / 0,15 s | bien |
| `node panel/log-lines.selftest.mjs` | 0,16 s | 11/11 pasan |
| `make tablero-naming` | 4,7 s | harness, ecommerce y captura sin nombres nuevos en español (falla por `office/`, no de esta tanda) |

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| 1 | **`make harness-wizard` sin `TARGET` levanta o reinicia el wizard LOCAL configurado para dev.** El CLAUDE.md lo da como un chequeo en la fila «¿local está listo para decir la verdad?», pero el target cae a `dev`. Si el wizard está caído o «viejo», lo vuelve a levantar con `CFE_TARGET=dev` por `bin/advisor <comercio> preboot`. Además reinicia por defecto: sólo diagnostica con `CHECK=1`. | riesgo | alto | S | `Makefile:836` `E2E_TARGET=$(or $(TARGET),dev)`; `pkg/wizard-health.ts:175-177` `spawnSync(bin/advisor, [merchant,'preboot'], {env:{…CFE_TARGET: TARGET}})`; `dev/wizard-ensure.ts:15` `restart: !args.check`; `harness/CLAUDE.md:63` |
| 2 | **`bin/advisor` corre el scrub y el `assign` con el permiso GENERAL `I_KNOW_THIS_TOUCHES_SHARED_DEV=1` puesto en el código.** El CLAUDE.md dice que el arnés ya no lo necesita porque usa «permisos angostos». En un target remoto, `scrubphone` BORRA (no archiva) los usuarios del teléfono y sus `user_requests`, con `FOREIGN_KEY_CHECKS=0`. | riesgo | alto | M | `bin/advisor:254` y `:287`; `pkg/advisor.ts:389` (sólo archiva si `TARGET === 'local'`) y `:189-197`; contradice `harness/CLAUDE.md:395-411` |
| 3 | **El default de toda la librería sigue siendo `dev`.** Cada runner lo tapa con su propio `E2E_TARGET ||= 'local'` (case, sweep, ecommerce, mount-rto…). Pero 33 scripts que importan `pkg/db\|env\|config` no lo fijan, entre ellos `dev/mount-peru.ts`, `dev/mount-merchant.ts`, `create3.ts` y `close-lender.ts`, que escriben y dicen «LOCAL» en su cabecera. Por `make` reciben `local`; llamados con `node` caen a dev, y sólo los frena la guarda de la base. Lo mismo causó el comercio 351 (memoria `no-ejecutar-scripts-para-chequear-sintaxis`). | riesgo | alto | M | `pkg/env.ts:16` `process.env.E2E_TARGET \|\| 'dev'`; `pkg/db.ts:2`; `create3.ts:1-8` (dice «LOCAL», importa `pkg/db.ts` sin fijar el target) |
| 4 | **`make harness-run` sin `TARGET` escribe en qa.** Toma el primer ambiente de la corrida: `finandina`, `finandina-asesor`, `onvacation` y `rogans` empiezan con `qa`. Es la única de las que crean solicitudes que no pasa por la macro `harness_target`, que exige `TARGET`. | riesgo | medio | S | `dev/run.ts:84` `const target = wantTarget \|\| r.targets[0]`; `Makefile:824` (sin `harness_target`); `runs.json`: `finandina ['qa','local']` |
| 5 | **`harness/Makefile` es una segunda puerta: nadie la cita y va contra las reglas.** Dice «Apunta a DEV por defecto». Su `make test` sin argumentos corre `npx playwright test` entero, que el CLAUDE.md prohíbe porque incluye `dev/guided.spec.ts`, que es interactivo. `make login`/`wizard`/`run`/`auto` duplican `harness-login`, `harness-wizard` y `bin/advisor`. | duplicado · riesgo | medio | S | `harness/Makefile:2,96-97`; `git grep "harness/Makefile\|make -C harness"` → 0 resultados; `harness/CLAUDE.md:381` |
| 6 | **`node --check` no sirve para los `.ts` del harness, y la regla de la memoria lo recomienda.** Marca 6 errores de sintaxis que no existen: `dev/qa-code.ts`, `bin/client-code.ts`, `bin/probeta-cli.ts`, `pkg/dynamic-form-answers.ts`, `pkg/otp-bypass.ts` y `pkg/phones.ts` (en ellos no le quita los tipos al TS). `tsc` los acepta. El chequeo que sí sirve es `make harness-check` (2,1 s, no ejecuta nada), y no figura ni en `harness/CLAUDE.md` ni en el README. | doc desfasada | medio | S | `node --check pkg/phones.ts` → `SyntaxError: await is only valid…`. Reproducido con un `.ts` mínimo con tipos y sin `import`: falla igual (`Missing initializer in const declaration`); con un `import` pasa. `grep harness-check harness/CLAUDE.md README.md` → nada |
| 7 | **`harness-walk` y `harness-qr` usan `npx tsx`, que no es dependencia del harness.** Se resuelve con una copia de tsx@4 bajada del registro de npm a la caché de `npx`. Todo lo demás corre con `node` (Node 25 quita los tipos solo), y la cabecera de `qr-corbeta.ts` dice `node dev/qr-corbeta.ts`. tsx además resuelve los imports de otra forma que `node`, que es justo la trampa F-187. | riesgo · duplicado | medio | S | `Makefile:677,680`; `ls harness/node_modules/tsx` → no existe; `~/.npm/_npx/17e7e13df003209e/package.json` → `tsx ^4.23.13`; `dev/qr-corbeta.ts:3` |
| 8 | **Citas `archivo:línea` del CLAUDE.md que ya no apuntan a lo que dicen.** `panel/server.ts:153` ya no lanza `bin/advisor` (es un `JSON.parse`). El scrub está en `bin/advisor:287`, no en `:99`. El `trap EXIT` está en `:570`, no en `:198-201`. `testIgnore` está en `playwright.config.ts:46`, no en `:28`. | doc desfasada | medio | S | `sed -n 153p panel/server.ts`; `grep -n scrubphone bin/advisor` → 287; `grep -n trap bin/advisor` → 570; `grep -n testIgnore playwright.config.ts` → 46. Contra `harness/CLAUDE.md:199,414,417,381` |
| 9 | **Los conteos y la tabla de mocks del CLAUDE.md están viejos.** Dice «los 11 `mock-*`»: hay 17 launchers en `bin/` y 22 carpetas. Dice «13 suites» en `channel/`: hay 16. Dice que `npm test` «colecta 98 tests en 35 archivos»: hoy hay 71 `*.spec.ts`. A la tabla de puertos le faltan `cuotealo` (:8110), `codes` (:8111) y `wompi` (:8112), que sí están en `pkg/mock-registry.ts`. El launcher se llama `bin/advisor`, no `asesor` (`CLAUDE.md:19`, `README.md:263`). | doc desfasada | medio | S | `ls bin \| grep -c ^mock-` → 17; `ls channel/*.spec.ts \| wc -l` → 16; `find . -name '*.spec.ts' -not -path './node_modules/*' \| wc -l` → 71; `grep port: pkg/mock-registry.ts` |
| 10 | **La skill `harness-panel` pesa 116 KB (~30 mil tokens) y la mitad es historia.** Cada vez que un agente la carga paga la sección entera del «plan de corrida», que se reemplazó el 2026-11-19. Para colmo se contradice: la línea 511 dice que `pkg/run-plan.ts` y `bin/plan.ts` «siguen», y la 1243 que se borraron. No existen. Las cinco skills del harness más CLAUDE, HISTORY y README suman 316 KB. | lento (contexto) · doc desfasada | medio | M | `wc -c .claude/skills/harness-panel/SKILL.md` → 116.672; `SKILL.md:511,515,1243`; `ls harness/pkg/run-plan.ts harness/bin/plan.ts` → no existen |
| 11 | **`.runs/` ocupa 4,5 GB, con 4.091 entradas, y nada lo poda.** 3.678 tienen más de 30 días. Lo que pesa son las carpetas `caminar-*` (entre 70 y 157 MB cada una). Falta un `make harness-runs-prune` que respete los `ureq-*.json` y `escrituras-*`, que la forense necesita (F-52). | CLI que falta | medio | S | `du -sh harness/.runs` → 4.5G; `find .runs -maxdepth 1 -mtime +30 \| wc -l` → 3678; `grep prune\|rotat pkg/*.ts bin/*.ts` → nada |
| 12 | **Código muerto: specs y scripts que nadie llama ni cita.** `dev/check-amount-button.spec.ts`, `dev/countries-local-probe.spec.ts`, `dev/shot-waiting.spec.ts`, `e2e/marketplace-select.spec.ts` y `merchant/pullman-skips-experian.spec.ts` no tienen ninguna referencia y los levanta `npm test` (`testDir: '.'`). `dev/backfill-country-local.sh` y `dev/test-country-guard.sh` tampoco tienen referencias. Las ~40 specs de Playwright en `channel/ merchant/ lender/ e2e/` (casi todas del 2026-07-31 y del 2026-09-24) no tienen ningún target en el `make` raíz: sólo se llegan por el `harness/Makefile` del punto 5. | muerto | medio | S | `git grep -l -F <nombre>` → 0 para cada uno; `git log -1 --format=%ad` de cada spec |
| 13 | **Hay copias de funciones entre runners, que es lo que la propia regla del CLAUDE.md prohíbe.** `useAdvisorOf` está idéntica en 3 archivos (`dev/listing.ts:69`, `dev/qr-corbeta.ts:83`, `dev/sweep.ts:85`). El parser de flags `arg`/`opt` está copiado en 19 runners, aunque `pkg/cli-aliases.ts` ya normaliza el argv. Además, `case.ts` fuerza `local` en la línea 89 pero conserva fallbacks a `'dev'` que nunca corren (`:1934,2197,2292,2318`) y confunden al que lo lee. | duplicado | bajo | M | el comando de `HISTORY.md:58` corrido sobre `dev/ bin/ panel/`: `useAdvisorOf 3`, `seed 4`, `runCase 3`; `grep -l "const arg = (n\|const opt = (n"` → 19 archivos |
| 14 | **`make harness-failures` no tiene ventana por defecto.** Sin `DAYS` mezcla todo desde el 2026-11-03: muestra como «rojo» casos de hace 18 días (el 2026-11-24) junto a los de ayer. El catálogo muestra `[DAYS=7]` y se lee como el default, pero el default es 0 (todo). | doc desfasada · riesgo de lectura | bajo | S | `bin/failures.ts:21` `Number(opt('days') \|\| … \|\| 0)`; la salida: «25 rojo(s)… rojo desde 2026-11-24» |
| 15 | **El texto del `make` dice otra cosa que la receta.** `harness-loki` promete «por defecto LOCAL» y la receta sale con 2 si falta `TARGET`. Encima de `harness-ssr` quedó huérfano un comentario viejo sobre Loki: «el harness no tiene `.env.prod`», y hoy sí lo tiene. `harness-posthog-errors` repite `$(or $(DAYS),$(DAYS),7)`. `harness-plan` ocupa una entrada entera del catálogo para decir que ya no existe. El Makefile dice que `harness-allied-create` exige el ambiente, pero cae a `local` (`$(or $(TARGET),local)`). | doc desfasada | bajo | S | `Makefile:949-950`, `:933-936`, `:868`, `:794-795`, `:848` |

**Créditos honestos** (para no reabrir lo que está bien): `make harness-check` corre limpio en 2 s; los anclas de
`HISTORY.md` que cita el CLAUDE.md existen todas; cada `make harness-*` que nombran las skills y los README existe;
los JSON (`runs.json`, `journeys.json`, `harness.json`, `suites/`, `backoffice/`, `merchant-specs/`) parsean; la macro
`harness_target` frena bien `TARGET=prod` y la mezcla de `TARGET` con un `E2E_TARGET` distinto.

Arreglos triviales y seguros:
- `Makefile:677,680`: `npx tsx` → `node` (como el resto, y como dice la cabecera de `qr-corbeta.ts`).
- `Makefile:868`: `$(or $(DAYS),$(DAYS),7)` → `$(or $(DAYS),7)`.
- `Makefile:949`: sacar «por defecto LOCAL…» del texto de `harness-loki`. Borrar el comentario huérfano de las líneas
  933-936.
- `Makefile:794`: pasar `harness-plan` a `HARNESS_OLD_TARGETS` (`harness-plan:harness-run`) y sacarle la entrada del
  catálogo.
- `Makefile:836`: `harness-wizard` con `$(or $(TARGET),local)` en vez de `dev`, y que `CHECK=1` sea el default.
- `harness/CLAUDE.md`: corregir las cuatro citas de línea (#8), los conteos y la tabla de mocks (#9), `asesor` →
  `advisor`, y agregar «sintaxis: `make harness-check` (tsc, 2 s); `node --check` da falsos errores en `.ts` sin
  imports estáticos».
- `.claude/skills/harness-panel/SKILL.md:511-515`: cambiar «Siguen» por «Se borraron» (o sacar la sección entera, que
  ya está en `HISTORY.md`).
- `pkg/env.ts:35-36`: hay un docblock huérfano («Un `harness/.env.<nombre>`…») pegado arriba del de `credential()`.

---

### ecommerce

Qué hace: una app Vue (:5178) con una API en Go (:5179). Busca una compra de tienda (VTEX o Shopify) por celular, URL o
solicitud; muestra el comercio, lo que mandó la tienda, las tablas y el diagnóstico del lado de VTEX; la cierra
(aprobada, negada o cancelada) por el simulador de qa; dicta las centrales; y borra o da de baja con respaldo. Mira
local, qa y prod (prod sólo lee, por Redash). No tiene `CLAUDE.md`: sólo un `README.md` escrito para una persona.

Mediciones:

| comando | tiempo | resultado |
|---|---|---|
| `go vet ./server` | 0,17 s | limpio |
| `go test ./server` | 0,73 s | `ok` (16 tests puros: parseo, VTEX, caché de esquema, «prod sólo lee») |
| `go run ./server -h` | 0,44 s | 11 flags, todos explicados |
| `npx vite build --outDir <scratchpad>` | 1,15 s | compila: 159 KB de JS, 99 KB de CSS |

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| 1 | **Credenciales copiadas fuera de su conector.** `ecommerce/.env` trae la base de qa y la de local, el token de Redash de prod y la llave de VTEX. La llave de VTEX que está ahí GANA sobre la de `connectors/.env`, el lugar único. Hoy la llave de VTEX está en TRES lugares: `connectors/.env`, `ecommerce/.env` y `harness/.env.vtex`, que es un fallback viejo. El CLAUDE.md raíz lo dice: «una copia de una credencial vence sin avisar». | riesgo · duplicado | medio | M | las claves (sólo los nombres) de `ecommerce/.env`: `QA_DB_* LOCAL_DB_* PROD_REDASH_TOKEN VTEX_APP_KEY VTEX_APP_TOKEN…`; `server/env.go:18-19,59`; `grep -c ^VTEX_ connectors/.env` → 3 |
| 2 | **No hay `make` para el modo consola, que es el que le sirve a un agente.** `go run ./server -target T -q …` devuelve JSON y anda bien, pero el catálogo sólo tiene `make ecommerce`, que levanta dos servidores. A un agente le falta, por ejemplo, `make ecommerce-lookup Q=… TARGET=qa`, y también un target para `go test ./server`. | CLI que falta | medio | S | `make \| grep ecommerce` → sólo `ecommerce` y `harness-ecommerce`; `server/main.go:96-101` |
| 3 | **El texto del `make` dice lo contrario que el código.** «Es una copia suelta: su .env propio, sin connectors», pero `env.go` lee `connectors/.env` para la llave de VTEX y el README dice que ése es «el lugar único». | doc desfasada | bajo | S | `Makefile:136`; `server/env.go:18-19`; `README.md` §4b |
| 4 | **El README promete una reposición que no existe.** El código respalda cada fila borrada en `.backups/` «para poder reponerla» (32 respaldos hoy), pero no hay comando ni botón para reponer. `-rollback` es un ensayo dentro de la transacción, no una restauración. | CLI que falta | medio | M | `server/delete.go:16-17,837-840`; `go run ./server -h` (no hay `-restore`); `ls .backups \| wc -l` → 32 |
| 5 | **El README contradice a los otros dos documentos sobre la cuenta VTEX.** Dice que hay `develop` y `master` y que «Creditop qa» usa el conector del workspace `develop`. `tienda-simple/VTEX.md:23` dice que sólo queda `master` y que `develop` se borró. `harness/CLAUDE.md:83` dice que la condición de pago apunta a PRODUCCIÓN (`master`). Un agente que compra puede terminar en prod. | doc desfasada · riesgo | medio | S | `ecommerce/README.md:24,42`; `tienda-simple/VTEX.md:23,29,38`; `harness/CLAUDE.md:83` |
| 6 | **Hay dos cosas que se llaman «ecommerce».** Esta app (`make ecommerce`) y, en el harness, el canal de tienda: `make harness-ecommerce`, `harness/bin/ecommerce`, `dev/ecommerce.ts` y `pkg/ecommerce.ts`. Las dos se usan para la misma tarea (probar una compra), y ningún documento remite de una a la otra. | doc desfasada | bajo | S | `ls harness/bin/ecommerce harness/dev/ecommerce.ts`; `grep -n harness ecommerce/README.md` → nada |
| 7 | **Código muerto.** `src/RegionMenu.vue` no lo importa nadie (es copia del de chat, keyring y tablero). `dist/` es una build del 2026-11-21 que el servidor no sirve: `npm run dev` va por Vite. | muerto | bajo | S | `grep -rn RegionMenu src index.html` → sólo el archivo; `ls -la dist` (21 nov); `grep dist server/*.go` → nada |

Arreglos triviales y seguros:
- Borrar `VTEX_ACCOUNT`, `VTEX_APP_KEY` y `VTEX_APP_TOKEN` de `ecommerce/.env`, para que lea los de `connectors/.env`.
  Antes, Miguel tiene que comprobar que los valores son iguales. Es un archivo fuera de git.
- `Makefile:136`: «sin connectors» → «la llave de VTEX sale de connectors/.env».
- Borrar `ecommerce/src/RegionMenu.vue` (nadie lo importa) y `ecommerce/dist/` (está ignorado y no se usa).

---

### tienda-simple

Qué hace: el tema VTEX `creditop.tienda-simple` 0.2.2 de la tienda de pruebas `creditop.myvtex.com` (grilla de
bicicletas, checkout con estilo y script propios). `VTEX.md` es la bitácora del 2026-11-06 al 2026-11-09: el estado de
la cuenta y el auto-onboarding. No tiene código que correr fuera de VTEX.

Mediciones:

| comando | tiempo | resultado |
|---|---|---|
| `node --check checkout-ui-custom/checkout6-custom.js` | < 0,1 s | OK |
| parseo de `store/blocks/*.jsonc`, `manifest.json` y `styles/configs/style.json` | < 0,5 s | los 8 parsean |
| `gh repo view mig8at/playground --json visibility` (el remoto de my-tools) | ~1 s | `{"visibility":"PUBLIC"}` |

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| 1 | **El remoto de my-tools es PÚBLICO, y este archivo (como el resto del repo) describe infraestructura interna.** Están los hosts internos (`leg-qa.develop.internal`, `legacy-backend.production.internal`), las líneas de terragrunt, los hashes de sucursales, las afiliaciones y el nombre del setting que salta el SMS. `VTEX.md:6` lo sabe («Este repo es público») y sólo excluye los tokens. `main` está sin nada por subir respecto de `origin/main`, o sea que todo esto ya está publicado. Excede la tanda (vale para `knowledge/` y `tablero/tasks/`), pero se midió acá. | riesgo | alto | M | `gh repo view mig8at/playground --json visibility` → PUBLIC; `git rev-list --count origin/main..main` → 0; `VTEX.md:6,47-50` |
| 2 | **El «Estado de la cuenta» quedó congelado el 2026-11-06 y lo contradicen los otros dos documentos.** Dice «sólo `master`, se borró `develop`». `ecommerce/README.md:24,42` habla del workspace `develop` vivo, y `harness/CLAUDE.md:83` de la condición de pago en prod. También dice que el conector instalado es el 5.1.0, «hasta correr `vtex deploy …@5.1.3`». El CLAUDE.md raíz manda a este archivo para «la tienda VTEX de pruebas». | doc desfasada · riesgo | medio | S | `VTEX.md:21-36,48-50`; `CLAUDE.md` raíz, la fila `tienda-simple/VTEX.md` |
| 3 | **Una limpieza que quedó pendiente en la base compartida, sin verificar.** «Se agregó la sucursal de «Creditop qa» a `auto_onboarding_allied_branches`… **Sacarla al terminar**». No se ve si se sacó (no consulté qa, por la consigna). | riesgo | medio | S | `VTEX.md:117-118`. Comprobarlo con una lectura: `bin/pg settings diff --targets dev --key auto_onboarding` |
| 4 | **Rutas y workspaces que ya no existen.** `~/Workspace/Work/creditop/tienda-simple` y `~/Workspace/Work/creditop/vtex` no están (el conector vive en `~/Desktop/CREDITOP/github/vtex`). El README manda a `vtex use pruebatema`, un workspace que `VTEX.md:23` dice que se borró. | doc desfasada | bajo | S | `ls` → `No such file or directory`; `README.md:17-20` |
| 5 | **La tabla «Qué hay en esta carpeta» no lista dos archivos.** `checkout-ui-custom/checkout6-custom.js` (el script del auto-onboarding) y `store/blocks/orderplaced.jsonc` (la página de pedido realizado de la 0.2.2) no figuran. | doc desfasada | bajo | S | `VTEX.md:11-16` contra `find tienda-simple -type f` |
| 6 | **Tres cuartos del archivo son historia marcada como tal.** «Lo que sigue en esta sección y las dos siguientes es historia» (resuelto el 2026-11-06). Debería pasar a la pila de la tarea `integracion-vtex` y dejar acá sólo cómo está y cómo se prueba hoy. | doc desfasada | bajo | S | `VTEX.md:85-90` y las secciones siguientes |

Arreglos triviales y seguros:
- `VTEX.md:11-16`: agregar las filas de `checkout6-custom.js` y `orderplaced.jsonc`.
- `VTEX.md`: cambiar las dos rutas `~/Workspace/Work/creditop/…` por `~/Desktop/CREDITOP/github/vtex`, o borrarlas.
- `README.md:17-20`: cambiar `pruebatema` por «un workspace de desarrollo (`vtex use <nombre>`)».

---

### captura

Qué hace: una app nativa de Swift (`captura/main.swift`, 1.287 líneas) que oscurece las pantallas y captura lo que se
ilumina o un rectángulo, y lo deja en `captura/shots/` y en el portapapeles. Tiene un modo panel flotante
(`make captura-panel`) y un modo ORTOGRAFÍA (`SPELL=1`, con Haiku por `claude -p`, que gasta el asiento del plan).
`build.sh` la compila sólo si cambió y la firma con un certificado propio.

Mediciones:

| comando | tiempo | resultado |
|---|---|---|
| `swiftc -typecheck main.swift` | 1,3 s | sin errores ni avisos |
| `build.sh`, sin cambios | — | no se corrió: sale 0 si el binario es más nuevo que el código (`build.sh:17`). No se levantó la app |

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| 1 | **No tiene `CLAUDE.md`, y su tarea dice que sí.** «cómo funciona está en su CLAUDE.md, que es lo que tiene que sobrevivir…». No existió nunca, y el CLAUDE.md raíz no la nombra en la tabla «al tocar…». Lo único que hay es la descripción del `make`, de más de 1.000 caracteres. | doc desfasada | medio | S | `ls captura/CLAUDE.md` → no existe; `git log --all -- captura/CLAUDE.md` → vacío; `tablero/tasks/captura/task.md:13` |
| 2 | **Está en «LO QUE SE USA TODOS LOS DÍAS» (`@dia`), pero la última captura es del 2026-11-10.** `ortografia/errores.jsonl` tiene 11 líneas, la última del 10 de noviembre. Para un agente, la captura de una UI es `make ui-shot` y la de un punto, `bin/point`. Habría que bajarla de grupo, o confirmar con Miguel que la usa con otra carpeta (`OUT=`). | doc desfasada | bajo | S | `ls -la captura/shots` (la última, 2026-11-10 09:53); `git log -1 -- captura` → 2026-11-14 |
| 3 | **`.build/` acumula 43 MB de fotos de depuración.** Son 19 carpetas `debug-*` del 2026-11-10 que dejó `DEBUG=1` y nada borra. | muerto | bajo | S | `du -sh captura/.build` → 43M; `ls captura/.build \| wc -l` → 21 |
| 4 | **La ruta de `claude` es una lista fija copiada del chat.** Si `claude` se instala en otro lado, el modo ortografía falla con «no está `claude`». Es la tercera copia de esa búsqueda (`chat/server/servers.go`, Minutes). | duplicado | bajo | S | `main.swift:646-650` («los mismos lugares que mira el chat») |
| 5 | **`.DS_Store` suelto en la carpeta.** Está ignorado en git, pero es ruido. | muerto | bajo | S | `ls -la captura` |

Arreglos triviales y seguros:
- Borrar `captura/.build/debug-*` (43 MB, fuera de git, sólo diagnóstico viejo).
- Agregar una fila de Captura en la tabla «al tocar…» del CLAUDE.md raíz, o corregir `tablero/tasks/captura/task.md:13`
  para que no prometa un CLAUDE.md que no existe.
