# Revisión de la tanda F: herramientas de dominio y laboratorios

Fecha: 2026-12-12. Todo lo corrido fue de SÓLO LECTURA (help, status, list/show contra dev o qa, `go vet`, `go test`,
`node --check`, `ast.parse`). No se levantó ningún servidor, no se corrió goldfish-run/check, no se escribió en ningún
ambiente ni en el repo. Los tiempos son reales de reloj (helper con `perl alarm 90`).

Nota de método: `go vet` de cada paquete dio 0,2–0,5 s porque estaba en la caché de build; ninguno reportó nada.
Se cortó una corrida por el clasificador de permisos (un lote que incluía `make visor-links`): no se volvió a intentar.

---

### bo (backoffice por consola: `bin/bo` → `bin/pg backoffice`; `bin/bo-local`)

Qué hace: las operaciones del backoffice nuevo (comercios, pdv, entidades, flags, usuarios, clientes, cambio de equipo)
contra el BFF con la cookie de la sesión de Miguel; `bo-local` levanta el backoffice entero en la Mac.

Medición:
- `bin/bo help` → 0,04 s → 129 líneas, exit 0, sin red. `bin/bo` pelado → igual. `bin/bo foo bar` → 0,05 s, exit 2.
- `bin/bo status` → 0,02 s → «dev · guardada el 2026-12-09 · vale hasta —» (sin vencimiento conocido).
- `bin/bo merchant show 372` (dev) → 3,72 s → ficha de CeluTest correcta.
- `bin/bo lender list 372` → 1,46 s · `merchant health 372` → 1,61 s · `merchant list celu` → 1,42 s ·
  `lender find credi` → 1,61 s · `activation list 372` → 1,61 s · `rules show 372` → 1,36 s. Todo OK.
- `bin/bo lender list` (sin comercio) → 0,05 s → «✗ falta el comercio», **exit 1**.
- `bin/bo-local status` → 0,89 s → las 6 piezas arriba, copias de main del 2026-12-09.
- `bin/bo-local help` → 0,03 s → la ayuda **más dos líneas de código** (`set -u`, `root=…`).
- `go vet ./cmd/pg/ ./connectors/backoffice/` → OK · `go test ./connectors/backoffice/` → ok · tests de apply → ok (0,7 s).

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| 1 | `bin/bo-local` sin argumentos hace `up`: levanta Temporal, merchant-api, un contenedor de legacy, Vite y dos mocks. Viola la regla «el comando sin argumentos muestra la ayuda y no arranca nada». Un agente que lo prueba pelado levanta 6 procesos | riesgo | alto | S | `bin/bo-local:189` `case "${1:-up}" in`; regla en `tools/CLAUDE.md:112-117`. El `make bo-local` puede seguir con `CMD=up` por defecto |
| 2 | La salud sugiere un comando que no hace lo que dice: con dos pdv sin dirección imprime `→ bo branch update 372 2268 2267 --address '…'`, pero `branch update` toma UN pdv (`a.arg(1)`) e ignora el resto sin avisar: el agente arregla uno y cree que arregló los dos | roto | alto | S | salida real de `bin/bo merchant health 372`; `cmd/pg/backoffice.go:871` (plantilla `<pdv>`), `:913-918` (une todos los pdv con espacio); `cmd/pg/backoffice_config.go:221-233` (sólo `a.arg(1)`) |
| 3 | `merchant health` corta en silencio a 6 los pdv que nombra cada regla (`i < 6`) y toma sólo la PRIMERA entidad: con más pdv o entidades, el comando sugerido queda incompleto sin decirlo | riesgo | medio | S | `cmd/pg/backoffice.go:909-918` |
| 4 | La sesión cargada con `--from-env` (como la de dev del 2026-12-09) no guarda vencimiento: `bo status` dice «vale hasta —». La doc promete «dice … hasta cuándo valen»; el agente sólo se entera con un 401 | doc desfasada | bajo | S | salida de `bin/bo status`; `cmd/pg/backoffice.go:1047-1061` (sólo con `--expires`); `connectors/.auth/sessions/backoffice-dev.json` sin `expiresAt` ni `expires` en las cookies; `bo/CLAUDE.md` §«Cómo se conecta» punto 2 |
| 5 | `bin/bo-local help` imprime dos líneas de código (`set -u`, `root=$(…)`): el rango del `sed` está corrido | roto | bajo | S | `bin/bo-local:195` `sed -n '2,22p'` (la ayuda termina en la línea 20) |
| 6 | Faltó un argumento → exit 1 sin el uso. La regla pide el uso por stderr y exit 2; el agente no distingue «falta un argumento» de «falló el pedido» | doc desfasada / CLI | bajo | S | `bin/bo lender list` → «✗ falta el comercio», exit 1; `tools/CLAUDE.md:120` |
| 7 | `bo/CLAUDE.md` dice que el backoffice local se prueba contra Candado y que `bin/candado backend status` lo dice y `backend on` lo pone. Pero `backend on/off/status` sólo toca `~/Desktop/CREDITOP/github/legacy-backend/.env`, no la copia `legacy-backend-bo-local` que usa `bo-local`. Hoy las dos apuntan a Candado porque alguien las editó; un `backend off` devuelve una y deja la otra colgada de Candado | doc desfasada / riesgo | medio | M | `candado/cli/candado.mjs:13-14` (`BACKEND_DIR` = `github/legacy-backend`, contenedor `legacy-backend-laravel.test-1`); `bin/bo-local:24,123` (contenedor `bo-local-legacy` sobre `legacy-backend-bo-local`); `grep MERCHANT_GATEWAYS_HOST` de los dos `.env`: los dos en `:5274` |
| 8 | Lo más usado (`merchant show`, `health`, `lender list`) tarda 1,4–3,7 s por pedido, y cada comando se compila al cambiar `cmd/pg`. Está bien; para un agente que encadena 5 lecturas, un `bo merchant show --all` (ficha + salud + entidades + activaciones en un pedido) ahorraría ~6 s y 4 llamadas | CLI que falta | bajo | M | tiempos medidos arriba |

Arreglos triviales y seguros:
- `bin/bo-local:195`: `sed -n '2,20p'`.
- `bin/bo-local:189`: `case "${1:-help}"` (y que `make bo-local` siga pasando `CMD=up` explícito).
- `cmd/pg/backoffice.go:871`: que la plantilla de `pdv_sin_direccion` se imprima una línea por pdv (o «uno por uno: …»).

---

### Goldfish (`goldfish/`, `make goldfish-*`)

Qué hace: valida un PR o una rama local con Elephant-Goldfish (dos `claude -p` en frío + el elephant) y da un mapa de
impacto sin agentes (`goldfish-impact`).

Medición:
- `make goldfish-list` → 4,19 s y 4,10 s → 13 PRs en 4 repos. El binario compilado tarda 4,75 s: casi todo es `gh`
  (ya va en paralelo, `goldfish/review/prs.go:316-354`); `go run` no agrega casi nada.
- `goldfish -impact -repo legacy-backend -base main` (binario, sin agentes, sin fetch) → 6,05 s → «Impacto: ALTO ·
  336 archivos, +33202 −3513» (ver punto 2).
- `go vet ./goldfish/...` → OK · `go test ./goldfish/...` → ok (3,8 s).
- `goldfish/.runs`: 90 validaciones, 12 MB.

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| 1 | **La base por defecto es `main`, pero los PRs de Miguel no van a main** (van a `qa`/`lab` en los monolitos y el front, a `develop` en los microservicios). Un `goldfish-check` de una rama que salió de qa, con la base por defecto, revisa también todo lo que qa tiene y main no: hoy, qa contra main son 336 archivos y +33.202 líneas. Gasta tres `claude -p` en un diff ajeno y llena el informe de ruido | riesgo | alto | S | `goldfish/server/main.go:52` (`-base` por defecto `"main"`); `Makefile:133` y el ejemplo de `goldfish/CLAUDE.md` (tabla y §«El uso principal»), skill `.claude/skills/goldfish/SKILL.md:19` y la tabla del CLAUDE.md raíz (`BASE=main`); memoria `produccion-llega-con-el-paso-a-produccion` («No armamos PRs a main»); medición del impacto de `qa` contra `origin/main` |
| 2 | `goldfish-impact` sin `GIT_BRANCH` toma la rama en la que esté el clon. Si es una rama base (`qa`, como ahora en legacy-backend), da «ALTO» de un diff que no es de nadie, sin avisarlo | riesgo | medio | S | `git -C ~/Desktop/CREDITOP/github/legacy-backend rev-parse --abbrev-ref HEAD` → `qa`; salida «legacy-backend · HEAD → origin/main … ALTO»; `goldfish/server/main.go:190-215` |
| 3 | El impacto compara contra `origin/<base>` del clon de trabajo sin fetch. La doc del bo cuenta que el fetch por SSH de esos clones «falla en silencio»: la base puede estar vieja y el informe no dice de cuándo es | riesgo | medio | S | `goldfish/server/main.go:190-191`; `bo/CLAUDE.md` §«Local» («los clones de github/ traían un main viejo»). Hoy `origin/main` de legacy-backend es del 2026-12-11 (bien); el de `main-clones/frontend-monorepo` es del 2026-11-17 |
| 4 | `goldfish-list` no tiene `--json`: un agente tiene que parsear texto con emojis y URLs en dos renglones | CLI que falta | bajo | S | `goldfish/server/main.go:57` (`-json` sólo para `-impact` y `-calibrate`) |
| 5 | No hay comando para leer una validación ya hecha («¿qué dijo Goldfish de esta rama?»): el agente tiene que buscar entre 90 carpetas de `.runs/` o levantar la app | CLI que falta | medio | S | `goldfish/server/main.go:45-60` (las banderas: serve, list, run, check, impact, calibrate); `ls goldfish/.runs \| wc -l` → 90 |
| 6 | Las validaciones del primer día «quedan en `.runs/` pero ya no se listan»: datos muertos que el código todavía tiene que esquivar | muerto | bajo | S | `goldfish/CLAUDE.md` §«Lo que hay que saber» |

Arreglos triviales y seguros:
- Que `goldfish-impact`/`-check` avisen (stderr) cuando la rama es `main`, `qa`, `lab`, `develop` o `staging`.
- Cambiar los ejemplos de la doc y de la skill a `BASE=qa` (y `lab`/`develop` según el repo). Cambiar el default es
  una decisión de Miguel: no es trivial.

---

### Flow (`flow/`, `bin/flow`)

Qué hace: simulador editable (Vue) de cómo camina una solicitud por los rieles, más la pista «Cartera». `bin/flow` le
manda comandos a la app abierta y lee las bases por `bin/pg` (sólo lectura, qa por defecto).

Medición:
- `bin/flow` → 0,09 s → la ayuda, exit 0. `bin/flow foo` → 0,08 s, exit 2.
- `bin/flow status` → 0,16 s → 6 entidades (app abierta).
- `bin/flow branches --target qa --lender 149` → 0,89 s → 4 sucursales.
- `python3 flow/tools/flow_context.py map --text` → 0,07 s · `route "…" --text` → 0,06 s.
- `python3 flow/tools/test_flow_context.py` → OK (no hay pytest instalado: el archivo corre con unittest).
- `node --check flow/cli/flow.mjs flow/server/bridge.mjs` → OK.

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| 1 | El «Por consola, para un modelo» que recomienda el CLAUDE.md (`flow_context.py map/route/brief`) manda al modelo a fuentes que el mismo CLAUDE.md declara históricas (`docs/`), y su frontera dice «Harness/Trazador», borrado el 2026-10-13. La etapa 5 sigue siendo «selección, reevaluación», que el CLAUDE.md dice que se quitó por dibujar una consulta que no existe. Tampoco conoce el riel 4 separado ni la Cartera | doc desfasada | alto | M | `flow/tools/flow_context.py:39-123` (todas las `sources` en `docs/…`), `:109,119,165,181` («Trazador»), `:163` («reevaluación»); `flow/CLAUDE.md` §«Lo que conviene saber» («`docs/` es histórico…») y §«Los rieles» |
| 2 | `flow/README.md` está entero en la época de `playground`: `cd …/CREDITOP/playground/flow`, puerto 5190 (`vite.config.js:7`), «2.ª instancia con `PORT=5191`» (:5191 es el tablero), `make flow-context` (no existe en el Makefile), `playground/context/`. El CLAUDE.md raíz pide corregir esas citas al verlas | doc desfasada | medio | S | `flow/README.md:33-56,61,201-204`; `flow/vite.config.js:9` (puerto 5252); `grep -c flow-context Makefile` → 0 |
| 3 | La CLI dice lo contrario que la doc sobre dos apps abiertas: la CLI «cada una guarda su propio escenario» / «escenarios propios»; la doc «las dos escriben el mismo escenario del servidor: gana la última que guardó» (desde que el escenario vive en `.data/storage.json`) | doc desfasada | bajo | S | `flow/cli/flow.mjs:78` y el `case 'status'` («apps abiertas con escenarios propios»); `flow/CLAUDE.md` §«Por consola» (⚠ de las dos apps) |
| 4 | La doc dice que la CLI «si no hay ninguna [app], la abre». `status` no la abre (sale con «Flow no está arriba»), pero `import`, `add`, `client`… sí la abren por Cockpit sin avisar (`ensureApp` → `bin/cockpit open flow`): un `import` en una sesión sin Cockpit levanta la app | doc desfasada / riesgo | bajo | S | `flow/cli/flow.mjs:62-68` (`ensureApp`), `case 'status'` (no la abre) |
| 5 | Sólo `status` acepta `--json`; `branches` e `import` imprimen texto. Para un agente que encadena `branches` → `import`, el JSON de `branches` ahorra parsear | CLI que falta | bajo | S | `flow/cli/flow.mjs`, `case 'branches'` |

Arreglos triviales y seguros:
- `flow/cli/flow.mjs:78` y el mensaje de `status`: «comparten el escenario del servidor: gana la última que guarda».
- `flow/tools/flow_context.py`: «Harness/Trazador» → «el harness, `bin/pg` y, en prod, el tracer del repo compartido».
- Un renglón al principio de `flow/README.md`: «histórico (de cuando vivía en playground); lo vigente está en CLAUDE.md».

---

### Vitrina (`marketplace/`)

Qué hace: prototipo del marketplace por cupo (la originación al revés), con un motor simulado (`server/engine.go`) y un
modo «Reales» escondido que lee el cupo de prod por Redash.

Medición:
- No tiene CLI ni comandos de sólo lectura sin levantar el servidor.
- `go vet ./marketplace/...` → OK · `go test ./marketplace/...` → ok (0,6 s).
- La consulta a prod por cédula va parametrizada (`marketplace/server/connectors.go:130`, `document_number = ?`): bien.

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| 1 | Sin CLI: para preguntarle al motor («¿qué productos paga el perfil Medio?») hay que levantar la app o pegarle a `POST /api/evaluate`. El motor es Go puro: un `go run ./marketplace/server -evaluate --profile medio` saldría sin servidor. Es un prototipo: prioridad baja | CLI que falta | bajo | M | `marketplace/server/main.go:159-160` (sólo `-serve`), rutas en `:166-190` |
| 2 | Los números de la doc no cuadran entre sí: «10 de 14 entidades … hasta $10.230.000 con Motai X» (perfil Medio, catálogo de 26) y, para la persona de ejemplo, «10 de 14 … hasta $15.000.000». Son perfiles distintos, pero no se dice cuál es cuál ni con qué catálogo (hoy 50 productos) | doc desfasada | bajo | S | `marketplace/CLAUDE.md` §«El motor simulado» (último párrafo) y §«Cómo está armada la pantalla» |
| 3 | `catalog.json` (entidades por comercio y líneas «medidos el 2026-12-01») y `data/pullman.json` (246 productos) son fotos versionadas sin comando que diga cuánto se desviaron de prod | riesgo | bajo | M | `git ls-files marketplace/data marketplace/catalog.json`; `marketplace/CLAUDE.md` §«Qué es real» |

Arreglos triviales y seguros: ninguno.

---

### Candado (`candado/`, `bin/candado`)

Qué hace: laboratorio del bloqueo de equipos: LB One simulado con estado, el merchant-gateways real en local, el ensayo
del cambio de IMEI y el modo QA contra la plataforma real.

Medición:
- `bin/candado` → 0,08 s → la ayuda, exit 0. `bin/candado foo` → 0,08 s, exit 2.
- `bin/candado status` → 0,11 s → gateway arriba, 23 equipos.
- `bin/candado qa` → 0,12 s → gateway QA abajo, 36 IMEI permitidos, `release` apagado.
- `bin/candado backend status` → 0,08 s → legacy-backend local apunta a Candado.
- `bin/candado credits --target qa` → 10 de 10 listos (sólo lectura).
- `node --check candado/cli/candado.mjs` → OK · `go vet ./candado/...` → OK · `go test ./candado/...` → ok (4,5 s).
- El clon `merchant-gateways` está en `develop` (93ccc2d, 2026-12-11), como pide la doc.

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| 1 | `backend on/off/status` sólo conoce `github/legacy-backend` y su contenedor sail; no ve la copia `legacy-backend-bo-local` (contenedor `bo-local-legacy`), que es contra la que se prueba `bo device`. `status` dice «→ Candado» aunque la copia de bo-local apunte a otro lado, y `off` deja la de bo-local colgada de Candado | riesgo | medio | M | `candado/cli/candado.mjs:13-14`; ver bo #7. Arreglo: aceptar `--dir`/`--container` o recorrer las dos |
| 2 | La doc lista mal los valores de una perilla: `knob release-locked reject\|release_unlocked\|release_still_locked`, sin `reject_request`, que es el DEFAULT (la tabla de la misma doc lo dice). Faltan también `knob transitions` y `knob shelf` en ese bloque | doc desfasada | bajo | S | `candado/CLAUDE.md:225` contra la tabla de hipótesis y `candado/cli/candado.mjs` (HELP: `reject_request\|reject\|…`) |
| 3 | En la ayuda, la descripción de `knob transitions` («cuándo aplica el teléfono un bloqueo…») quedó debajo de `pace <ms>`, que no tiene nada que ver: un agente lee que `pace` controla las transiciones | doc desfasada | bajo | S | `candado/cli/candado.mjs`, HELP: renglones de `pace <ms>` y el siguiente |
| 4 | `bin/candado qa` dice «sólo status, lock, unlock, reset, swap, retry-release, enroll (virtual), focus», pero el modo QA también tiene `hunt`, `ready`, `assign` y `otp` (la ayuda los lista). Un agente que lee la línea del estado cree que no existen | doc desfasada | bajo | S | salida de `bin/candado qa` contra HELP en `candado/cli/candado.mjs` |
| 5 | El motivo de `release: false` en `qa-phones.json` («Falta: un segundo teléfono … y que Duncan confirme…») sigue igual, aunque la lista ya tiene 36 IMEI permitidos y la doc cuenta virtuales enrolados desde el 2026-12-04. Si el motivo ya no vale, frena el `qa swap` sin razón; si vale, conviene fecharlo | doc desfasada | bajo | S | `candado/qa-phones.json:244-245`; salida de `bin/candado qa` |
| 6 | `server/main.go` tiene 1.673 líneas (LB One simulado, ensayo, API y buzón juntos). No es urgente, pero cada cambio en Candado pasa por ahí | duplicado / mantenimiento | bajo | L | `wc -l candado/server/main.go` |

Arreglos triviales y seguros:
- `candado/CLAUDE.md:225`: `reject_request|reject|release_unlocked|release_still_locked`, más los renglones de `knob transitions` y `knob shelf`.
- En el HELP de `candado.mjs`, mover el renglón «cuándo aplica el teléfono…» debajo de `knob transitions`.

---

### PDF Mapper Studio (`pdf-studio/`, `bin/studio`)

Qué hace: arma la plantilla PDF y el mapper de un documento de firma desde la referencia de la entidad y los guarda en
el pdf-mapper-service del ambiente; Claude lo maneja a la vista con `bin/studio`.

Medición:
- `bin/studio` (pelado) → 0,15 s → **error de argparse, exit 2** («the following arguments are required: cmd»).
- `bin/studio help` → 0,15 s → un JSON con los 12 comandos DEL PUENTE (no la ayuda de la CLI); pasa por `connect()`.
- `bin/studio foo` → 0,11 s, exit 2. `bin/studio status` → 0,11 s → «abierto · ambiente develop».
- `python3 -m py_compile bin/studio` y `ast.parse` de `skills/pdf-template/scripts/*.py` → OK.
- No se corrió `cargo check` (compila 208 MB en `server/target`).

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| 1 | **`bin/studio help` abre la app**: todo comando que no es `status` pasa por `connect()`, y con el estudio cerrado hace `bin/cockpit open pdf-studio` (levanta Vite y el servidor de Rust, que compila con cargo) y espera hasta 2 min. Viola «la ayuda no arranca nada» | riesgo | alto | S | `bin/studio:287` (`info = connect()` antes del despacho), `:112-127` (`connect` → `cockpit open`); `tools/CLAUDE.md:116-117` |
| 2 | `bin/studio` pelado no «dice todo», como promete el CLAUDE.md: sale con el error de argparse y exit 2. La ayuda real está en `-h` | doc desfasada / roto | medio | S | `pdf-studio/CLAUDE.md` §«Lo que decide una tarea» («`bin/studio` sin argumentos dice todo»); `bin/studio:243` (`required=True`) |
| 3 | Tres subcomandos no están en la ayuda: `restart`, `go <ruta>` y `documents <proyecto>` | doc desfasada | bajo | S | `bin/studio:245,267,270` contra el docstring (`grep -c "studio go"` → 0) |
| 4 | La skill `pdf-template` que el CLAUDE.md recomienda «para posiciones y documentos sin PDF» no se puede cargar: vive en `pdf-studio/skills/` y no está en `.claude/skills/` ni en `~/.claude/skills/` (su propio SKILL.md dice que hay que copiarla ahí). Un agente que la busca con Skill no la encuentra | muerto / doc desfasada | medio | S | `ls .claude/skills` (no está); `ls ~/.claude/skills` → `playground synced`; `pdf-studio/skills/pdf-template/SKILL.md:25-26` |
| 5 | `server/target` pesa 208 MB dentro del repo (gitignoreado, pero lo arrastran los `find`/`grep` sin exclusiones y los backups) | riesgo | bajo | S | `du -sh pdf-studio/server/target` → 208M |

Arreglos triviales y seguros:
- `bin/studio`: tratar `help`/sin argumentos ANTES de `connect()` e imprimir `__doc__` con exit 0 (`required=False` y `if not a.cmd or a.cmd == 'help'`).
- Agregar `restart`, `go` y `documents` al docstring.
- Un enlace simbólico `.claude/skills/pdf-template → ../../pdf-studio/skills/pdf-template` (o corregir el CLAUDE.md para que diga que no está cargada).

---

### Eco (`wa-templates/`)

Qué hace: muestra los templates de WhatsApp de Twilio por cuenta y grupo, como le llegan al cliente, con el estado de
Meta y cuál usa el backend. Sólo lee; crear o borrar es `bin/pg twilio …`.

Medición:
- No tiene CLI propia. Lo de consola es `bin/pg twilio`.
- `bin/pg twilio accounts` → 1,53 s → `support` OK; `alianza` lee templates (9) pero «la llave no puede leer la cuenta (401)».
- `bin/pg twilio templates --account alianza` → los 9 de onvacation con su estado.
- `bin/pg twilio help` → exit 2; `bin/pg twilio` pelado → exit 2.
- `go vet ./wa-templates/...` → OK (no hay pruebas).

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| 1 | La tabla de lo creado está vieja: `onvacation_self_management` figura «en revisión» y Twilio lo da **approved / UTILITY** | doc desfasada | medio | S | `wa-templates/CLAUDE.md` (tabla de onvacation, última fila) contra la salida de `bin/pg twilio templates --account alianza` |
| 2 | La CLAUDE.md no dice cómo LEER por consola: un agente cree que necesita la app. `bin/pg twilio templates --account <cuenta>` lo contesta en ~1,5 s sin servidor | doc desfasada | medio | S | `wa-templates/CLAUDE.md` §«Lo que decide una tarea» (sólo nombra `create\|submit\|delete`) |
| 3 | «¿Qué template usa el backend para X?» sólo se contesta en la interfaz: el cruce con `backend-map.json` vive en el servidor, sin comando. Y esa foto es del 2026-12-01, sin comando para renovarla (se toma a mano con AWS) | CLI que falta | medio | M | `wa-templates/server/main.go:51,107,131`; `ls -la wa-templates/.data/backend-map.json` → 1 dic |
| 4 | La cuenta `otp` (pullman, tuboleta, tedu en `groups.json`) existe sólo como foto del 2026-11-30: no está en `TWILIO_ACCOUNTS` (`bin/pg twilio accounts` lista support y alianza). Eco la muestra sin decir que tiene 12 días | riesgo | bajo | S | `wa-templates/groups.json`; `ls -la wa-templates/.data/snapshots/otp.json` (30 nov); salida de `bin/pg twilio accounts` |
| 5 | `bin/pg twilio help` y `bin/pg twilio` pelado salen con 2 («no existe el comando "twilio help"»). La regla pide la ayuda y exit 0 | doc desfasada / CLI | bajo | S | `bin/pg twilio help; echo $?` → 2 |
| 6 | La llave de `alianza` no puede leer la cuenta (401): el número del grupo no sale de los senders y depende de `TWILIO_ALIANZA_PHONE` | riesgo | bajo | S | salida de `bin/pg twilio accounts` |

Arreglos triviales y seguros:
- Actualizar la fila de `onvacation_self_management` a «UTILITY, aprobado».
- Una línea en el CLAUDE.md: «Leer por consola: `bin/pg twilio templates --account <cuenta>`».

---

### Designer / visor (`visor/`, `make visor-*`)

Qué hace: un diseño de Figma pantalla por pantalla con su HTML traducido; el modelo trabaja con `make visor-*`
(`visor/server/cli.go`), que no necesitan el visor corriendo.

Medición:
- `make visor-screens` → 1,48 s (frío de build) y 0,42 s; el binario compilado → 0,36 s → 8 proyectos.
- `make visor-search Q="alta bienvenida"` → **39,06 s** la primera vez; después 4,06 s y 4,18 s.
- binario `visor help` → 0,03 s → «no existe «help»», **exit 2**.
- `go test ./visor/...` → ok (en caché) · `go vet ./visor/...` → OK.
- `visor/AGENTS.md` es un enlace simbólico a `CLAUDE.md` (no está duplicado).

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| 1 | `visor-search` recorre los proyectos **de a uno**: con la caché tibia son ~4 s (un pedido de versión por proyecto, 8 proyectos), y en frío fueron 39 s, no los «~24 s» de la doc (que dice siete flujos; hoy son ocho). Con los pedidos en paralelo, lo tibio bajaría a ~0,5 s | lento | medio | S | `visor/server/cli.go:183-211` (`for _, o := range s.libraryKeys()` con `readFlow` secuencial); `visor/CLAUDE.md` («~4 s; la primera vez de los siete flujos, ~24 s») |
| 2 | La doc y los mensajes mezclan nombres viejos y nuevos: el CLAUDE.md dice `visor-buscar` y `visor-recursos` (alias), y el error del CLI lista SÓLO los viejos (`visor-buscar · visor-pantallas · …`) | doc desfasada | bajo | S | `visor/server/cli.go:64`; `visor/CLAUDE.md` (dos menciones de `visor-buscar`, una de `visor-recursos`); aliases en `Makefile:1088-1095`; el CLAUDE.md raíz también dice `visor-buscar` |
| 3 | `help` sale con 2 y el binario pelado levanta el servidor :5194. Por `make` no se nota, pero quien lo llame directo (`go run ./visor/server help`) recibe un error | doc desfasada / CLI | bajo | S | `visor/server/cli.go:61-66`; `visor/server/main.go:40-51` |
| 4 | Cada `make visor-*` es un `go run .`: ~1 s más de compilación la primera vez que cambia el código. Menor, pero `bin/pg` ya resuelve esto con un binario en `~/.cache/my-tools` y el visor podría hacer lo mismo | lento | bajo | S | `Makefile:279-315` (`cd visor/server && go run . …`); 1,48 s por make contra 0,36 s del binario |

Arreglos triviales y seguros:
- `visor/server/cli.go:64`: listar los nombres en inglés (`visor-search · visor-screens · visor-screen · visor-assets · …`).
- `visor/CLAUDE.md`: `visor-buscar` → `visor-search`, `visor-recursos` → `visor-assets`, y «ocho flujos, ~40 s en frío».
- Que `help`/`-h` impriman el comentario de uso de `cli.go:30-46` con exit 0.

---

## Lo más importante de la tanda

1. **Goldfish revisa contra `main` por defecto y los PRs van a qa/lab/develop** (Goldfish #1): un `goldfish-check` de una
   rama de qa arrastra 336 archivos ajenos y gasta tres `claude -p`.
2. **Dos CLIs arrancan cosas desde la ayuda o pelados**: `bin/bo-local` sin argumentos levanta 6 servicios (bo #1), y
   `bin/studio help` abre el estudio en Cockpit (PDF Studio #1).
3. **`bo merchant health` sugiere un comando que arregla sólo el primer pdv** (bo #2), y lo hace sin avisar.
4. **La ayuda para modelos de Flow (`flow_context.py`) y su README apuntan a docs históricas, al Trazador y a
   `make flow-context`**, que ya no existen (Flow #1 y #2).
5. **`bin/candado backend` y `bin/bo … --env local` hablan de dos legacy distintos**: `backend on/off/status` no ve la
   copia de bo-local (bo #7, Candado #1).
