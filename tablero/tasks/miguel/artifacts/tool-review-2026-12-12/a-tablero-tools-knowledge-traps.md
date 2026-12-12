# Revisión de herramientas · tanda A (tablero, tools/, knowledge como herramienta, traps)

Fecha: 2026-12-12 (sábado). Repo en `main` limpio (91b4b762a). Todo corrido en SÓLO LECTURA: no se editó, creó ni
borró nada del repo; las salidas quedaron en `/private/tmp/claude-501/s/650189095689/scratchpad/out/`. Tiempos con
`perl alarm 90` (no hay `timeout` en la Mac). La caché de `go build` estaba caliente: los `go run` cuestan ~0,1 s.

No corrí (escriben o levantan algo): `task-block`, `worklog-add`, `task-branches` (reescribe `data/cache/ramas.json`),
`daily` sin `PRINT`, `knowledge-search` por significado (levanta el llama-server de :5250), `style-guide`,
`style-contrast`/`style-ui`/`style-minimal` (necesitan las UIs con datos de prueba), `knowledge-drift STEP=paquete…`.

---

### tablero

Las tareas por consola (`make tasks|resume|agent|closeout|today|sprint|worklog|anatomy`), los hooks de Claude Code
(`tablero/server/internal/hooks`), la daily, el pulso y el chequeo de nombres (`make tablero-naming`).

**Medición**

| comando | tiempo | resultado |
|---|---|---|
| `make tasks` · `ALL=1` · `JSON=1` | 0,10–0,13 s | ok, 79 abiertas de 104 |
| `make resume N=90` | 0,43 s (0,91 frío) | ok, pero «No entraron completos en el presupuesto: lender-listing» |
| `make agent N=90` · `JSON=1` | 0,47 · 0,56 s | ok, pero dice «la tarea no declara `knowledge:`» (sí declara) |
| `make today` · `anatomy` · `task-json N=tablero` · `task-context N=90` | 0,11–0,37 s | ok |
| `make sprint` | 0,10 s | «no hay sprint activo en el snapshot» (último sprint: CORE Sprint 21, cerró 2026-10-23) |
| `make closeout` · `NO_PRS=1` · `TASK=90` | 5,4 · 4,5 · 0,2 s | sale 1 (12 piezas; normal un sábado); trae ruido «my-tools/main (la carpeta ya no existe)» |
| `make tablero-naming` | 4,8–5,0 s | **ROJO en main**: `office/generados/personaje` (carpeta SIN seguimiento en git) |
| hook `session-start` (binario cacheado) | 1,13 s | 11 KB / 130 líneas al contexto |
| `go run ./cmd/tasks -lint` sobre las 104 tareas | 11,5 s (0,11 c/u) | todas pasan |
| `make knowledge-test` | 2,6 s | ok |
| `make daily-status` · `pulse-status` · `pulse` | 0,55 · 0,04 · 0,08 s | daily: «la última: 2026-12-09» — faltan la del 10 y la del 11 |

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| 1 | **`make resume`/`make agent` casi nunca traen el conocimiento declarado.** El presupuesto es 12.000 bytes y la mitad de los temas pesa más: de 46 tareas abiertas con `knowledge:`, 44 dejan temas afuera, **23 no traen NINGUNO**, y quedan afuera 108 de 139 temas declarados (78 %). Para esos sólo sale «Leelos con make knowledge-read», sin nombrar ni una sección. Arreglo: subir el tope o, para un tema que no entra, imprimir su `summary` y la lista de secciones con anclas (cientos de bytes) en vez de nada. | roto | alto | S | `tablero/server/cmd/today/knowledge_context.go:13` (`knowledgeContextBytes = 12000`); `knowledge/library.go:267`; 32 de 60 `rules.md` pasan de 12.000 bytes (`origination-paths` 26.850); bucle sobre `today -json` de cada tarea → «tareas 46 · temas inline 31 · pendientes 108 · con 0 inline 23» |
| 2 | **`make agent` miente cuando un tema no entró en el presupuesto**: dice «la tarea no declara `knowledge:`» y además no corre el chequeo de fuentes cambiadas para ese tema. Sólo mira `knowledge.topics` e ignora `knowledge.pending`. Con el punto 1, eso pasa en 23 tareas. | roto | alto | S | `tablero/server/cmd/agent/main.go:297` y `:489`; la tarea 90 dice `knowledge: [lender-listing]` (`tablero/tasks/miguel/task.md:8`) y su JSON trae `"knowledge": {"topics": [], "pending": ["lender-listing"]}`. Encima, `lender-listing` es uno de los 13 con una fuente `changed` en `knowledge-check`: el agente no lo avisa |
| 3 | **El hook de Stop `verify` no prueba el Go de 12 apps.** La zona «go» lista 13 carpetas a mano. Quedan afuera `tempo` (39 archivos), `wally` (29), `repos` (20), `sabueso` (14), `news` (13), `candado` (13), `minutes` (11), `knowledge-flow` (8), `marketplace` (5), `point` (4), `vault` (2) y `wa-templates` (1): 158 archivos (~32 % del módulo raíz) sin `gofmt`/`vet`/`test` al cerrar. Arreglo: sacar las carpetas de `go list ./...` o tomar cualquier `.go` fuera de `ecommerce/`. | riesgo | alto | S | `tablero/server/internal/hooks/verify.go` (`verifyZones`, zona «go», `prefixes`); `git ls-files '*.go' \| cut -d/ -f1 \| uniq -c` |
| 4 | **`.claude/hooks/run` puede correr un binario viejo de las guardas.** Recompila sólo si cambian `cmd/hooks`, `internal/hooks`, `internal/shell` (esa carpeta **no existe**: pasó a `lib/shell`), `lib/text` o `keyring/check`. El binario importa además `lib/shell` (el parser que usan `destructive-tests` e `index-guard`), `knowledge`, `connectors/repos`, `lib/cockpit`, `lib/background` y `chat/cli`. Un arreglo en `lib/shell` no llega a la guarda hasta que se toque otra cosa. Arreglo: vigilar lo que da `go list -deps ./cmd/hooks`, o `go build` siempre (la caché de go lo deja en ~0,2 s). | riesgo | alto | S | `.claude/hooks/run` (línea `stale=$(find …)`); `ls tablero/server/internal/shell` → «No such file or directory»; `go list -deps ./cmd/hooks \| grep creditop/` |
| 5 | **El cruce de Jira de `make closeout` quedó ciego**: busca «mis issues de los últimos 4 sprints», y el board no tiene sprints desde CORE Sprint 21 (cerró 2026-10-23). Por eso no avisa de CORE-1082 («Cambio de linea onvacation»; la tarea #145 `onvacation` tiene `jira: []`) ni de CORE-1076 («Ajustes de finandina»), dos issues de Miguel que ninguna tarea nombra. Es el «menos se lee igual que no existe». Arreglo: JQL `assignee = currentUser() AND updated >= -30d` en vez de los sprints. | roto | alto | S | `tablero/server/cmd/closeout/jira.go:32` (`jiraSprints = 4`) y `:59`; `data/cache/jira.json`: 21 sprints, todos `closed`; `bin/pg jira search --jql 'project = CORE AND sprint in openSprints()'` → 0; con `assignee = currentUser() AND updated >= -14d` → CORE-654, CORE-1082, CORE-1076 |
| 6 | **Hay ocho parsers del frontmatter**, cada uno con sus reglas. El de `cmd/tasks` no desescapa las comillas, así que `make tasks` y su JSON muestran `(pantalla \"Firma realizada con éxito\")`. El de `store.readMD` sí las desescapa. Arreglo: exportar `store.readMD` (o un `store.Frontmatter`) y usarlo en todos. | duplicado | medio | M | `strings.SplitN(…, "---", 3)` en `cmd/tasks/main.go:250,345,435,451`, `cmd/agent/main.go:336`, `cmd/closeout/main.go:172,233`, `cmd/branches/main.go:201,420`, `cmd/cuadrilla/main.go:107`, `internal/agenda/agenda.go:68`, contra `internal/store/store.go:917` (`unescapeYAML`); `make tasks` → «#12 … (pantalla \"Firma…\")» |
| 7 | **Las trampas que `make agent` propone por síntoma son casi todas ruido**: alcanza con 2 palabras de 5+ letras en común, sin filtrar las comunes. Para #90 propone 8 sin relación (F-240, F-227, F-232…) por «pantalla», «sigue», «corriendo», «hacer» o «verdad». Arreglo: descartar las palabras que están en más del ~15 % de los síntomas, como ya hace `knowledge.GenericWords`, o usar la búsqueda por significado. | lento (ruido) | medio | S | `tablero/server/cmd/agent/main.go:190-234` (`len(shared) >= 2`, `wordRe` `{5,}`); salida de `make agent N=90`: «F-227 … [pantalla, sigue, corriendo]», «F-232 … [pantalla, hacer]» |
| 8 | **`make tablero-naming` está rojo en main por una carpeta que no está en git**, y deja afuera 7 apps con código. Mira el disco, no `git ls-files`: `office/generados/` (`??` en `git status`) lo pone en rojo. Además `Apps()` no incluye `candado`, `repos`, `marketplace`, `minutes`, `knowledge-flow`, `pdf-studio` ni `wa-templates` (~140 archivos Go/JS/Vue), aunque el CLAUDE.md raíz dice que es «la vara» de todas. | roto | medio | S | `make tablero-naming` → «✗ 2 nombre(s) NUEVOS … office/generados/personaje»; `git status --short office` → `?? office/generados/`; `tablero/server/internal/naming/check.go:224-246` |
| 9 | **La daily falló dos días seguidos sin que se note.** Faltan `data/daily/2026-12-10.md` y `2026-12-11.md`. El log dice «daily: Claude: el puente de canon contestó 401: el gateway pide la sesión del playground», pero las líneas de error no llevan fecha, y `make daily-status` sólo dice «la última: 2026-12-09» sin mencionar el intento fallido. Además el modelo elegido hoy es `aistudio` (`bin/pg model info`), mientras `tablero/CLAUDE.md` y `daily.go:3` dicen «Claude por defecto» y el CLAUDE.md raíz, «Gemini por AI Studio desde el 2026-11-24». | riesgo | medio | S | `~/Library/Logs/my-tools-daily.log` (las líneas `daily: Claude: …` sin hora); `ls tablero/data/daily`; `make daily-status` |
| 10 | **`make closeout` mete ruido todos los días que se toca my-tools**: el pulso anota el repo `my-tools`, y `goneReason` lo busca en `~/Desktop/CREDITOP/github/my-tools` → «my-tools/main (la carpeta ya no existe)». Además `make status` corta en `traps` (que hoy sale 1) y nunca llega a `knowledge-check`. | roto | bajo | S | `tablero/server/cmd/closeout/main.go:356-378` (`reposRoot` + `goneReason`); el último tick de `data/pulse` trae `{"repo":"my-tools","branch":"main"…}`; `make status` → «make[1]: *** [traps] Error 1 / make: *** [status] Error 2» sin la sección de knowledge (`Makefile:42-45`) |

Otros menores: `make sprint` sin sprint activo no dice cuándo se tomó el snapshot, aunque el comentario de `Makefile:61`
promete que siempre lo imprime. `tablero/CLAUDE.md:153,189` enseña `ARCHIVO=`/`SECO=1`/`LAPSO=`/`PULSO=`/`FUENTE=`,
que andan como alias con aviso, en vez de `FILE`/`DRY`/`SPAN`/`PULSE`/`SOURCE`; el mismo documento usa `FILE=` en
`:282`. `data/cache/` junta 147 marcas `cierre-avisado-*` vacías desde septiembre que nadie limpia. El comentario de
`verify.go` («Hoy falla por 22 nombres en español del harness») está viejo.

**Arreglos triviales y seguros**
- `.claude/hooks/run`: cambiar `"$src/internal/shell"` por `"$root/lib/shell"` y sumar `knowledge`, `connectors/repos`, `lib/cockpit` y `lib/background` a la lista del `find`.
- `cmd/agent/main.go:489`: si `len(b.Knowledge)==0` pero `task.Knowledge.Pending` no está vacío, decir «declara X, no entró en el presupuesto: make knowledge-read ID=X», y no «no declara».
- `Makefile:42-45` (`status`): `-@$(MAKE) … traps` (o `; true`) para que siempre corra `knowledge-check`.
- `closeout/main.go` `goneReason`: si `ref.Folder == "my-tools"`, resolver contra la raíz de my-tools.
- `tablero/CLAUDE.md:153,189`: usar los nombres de variables en inglés.

---

### tools/ (ui, ui-*, style.py, contrast, ui-shot)

La base visual compartida (`tools/ui`: `theme.css`, `workbench.css/js`, `spec.json`). La reparten `ui-sync.py` y
`style.py --tema`, la vigila `make style-*` y `make ui-shot` saca capturas.

**Medición**

| comando | tiempo | resultado |
|---|---|---|
| `make style-check` | 0,55 s | ok: 24 destinos con el mismo md5, sin `in oklch`, contraste estático verde |
| `make style-components` | 0,94 s | ok: 53 componentes · 294 medidas coinciden |
| `make style-icons CHECK=1` | 0,10 s | ok, 74 íconos |
| `make ui-shot APP=tablero OUT=…` | 2,1 s | ok (el tablero estaba arriba) |
| `make ui-shot APP=nope` | 0,07 s | sale 2 con la lista de apps: buen mensaje |

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| 1 | **Hay ocho listas de apps a mano y no coinciden.** `ui-shot` lee las apps del registro de Cockpit (`cockpit/src-tauri/src/main.rs`, 22 apps), pero `ui-check.mjs` mira 3, `ui-minimum.mjs` 5, `contrast.mjs` ~16, `ui-sync.py` 24 destinos, `style.py` tiene tres listas (24/24/22), la naming 19 y la zona «go» de `verify` 13. Cada app nueva hay que sumarla en 6–8 lugares, y lo que se olvida no falla: deja de medirse (ver tablero #3 y #8). Arreglo: un solo registro (el de Cockpit, como `cockpitApps()`) y que todos lo lean. | duplicado | alto | M | `tools/ui-shot/main.mjs:28-37` (lo hace bien); `tools/ui-check.mjs:11-15`; `tools/ui-minimum.mjs:18-23`; `tools/contrast.mjs:31-45`; `tools/ui-sync.py:9`; `tools/style.py:32,33,64` |
| 2 | **Lo dinámico mide sólo una parte, y la ayuda no lo dice.** `make style-ui` prueba teclado, arrastre y persistencia en 3 apps (harness, tablero, keyring), y `style-minimal` en 5, de las 22 de Cockpit. Verde en `style-ui` no dice nada de chat, jarvis, sentinel… | doc desfasada | medio | S | `tools/ui-check.mjs:11-15`; `Makefile:322,325` («las UIs encendidas», «las cuatro UIs») |
| 3 | **Los textos dicen «cuatro» o «tres» y son 24.** Están en la ayuda de `style-sync`/`style-check`/`style-theme`/`style-contrast` («las cuatro UIs»), en la salida de `style.py` («¿los archivos COMPARTIDOS son los mismos en las tres?», justo antes de «las 24») y en `tools/ui/CLAUDE.md:57` («es el MISMO en las tres»). Un agente que lo lee cree que tocar `theme.css` afecta a 3 herramientas. | doc desfasada | bajo | S | `Makefile:325,335,342,347,350`; `make style-check` (salida, línea 4); `tools/ui/CLAUDE.md:34,57` |
| 4 | **La interfaz de `style.py` sigue en español**: la opción `--tema` y la ayuda de `style-theme`, «sin DE» (la variable vieja de `FROM`). La naming no la ve: la opción es un string, no un identificador. | doc desfasada / naming | bajo | S | `tools/style.py:461`; `Makefile:350-351` |
| 5 | **`pdf-studio` no está en ninguna lista de la base visual** (Tailwind, 35 archivos TS/Vue): ni en `ui-sync.py`, ni en `style.py`, ni en la naming. Si es a propósito (otra base), no está escrito en `tools/ui/CLAUDE.md`. Si no, es una app de Cockpit fuera del estándar sin que nada lo diga. | doc desfasada | bajo | S | `tools/ui-sync.py:9`; `tools/style.py:32`; `ls pdf-studio` (`tailwind.config.js`) |
| 6 | El auditor de contraste en el navegador expone una global en español, `window.__contraste`, que `contrast.mjs` recorta con una regex sobre la última línea del archivo. Si alguien agrega algo al final de `contrast.js`, el recorte falla en silencio y la función se ejecuta dos veces. | riesgo (bajo) | bajo | S | `tools/contrast.js:22,70`; `tools/contrast.mjs:98` |

**Arreglos triviales y seguros**
- `tools/style.py` (el título del chequeo 1): «en las tres» → «en las N», con `len(THEMES)`.
- La ayuda de `Makefile` `style-*`: sacar «cuatro» y nombrar cuáles apps mide cada uno (`style-ui`: harness, tablero, keyring).
- `Makefile:350`: «sin DE» → «sin FROM».

---

### knowledge/ como herramienta (cmd/knowledge, make knowledge-*, CREDITOP.md) y tools/knowledge-drift

La biblioteca local: `map`/`read`/`search` (palabras y significado)/`check` (fuentes contra main-clones)/`touch`/
`affects`; el índice `CREDITOP.md` (`make knowledge-index`); y el método de puesta al día `drift.py` (lo corre
Knowledge).

**Medición**

| comando | tiempo | resultado |
|---|---|---|
| `make knowledge-map` · `JSON=1` | 0,11–0,13 s | ok, 60 temas |
| `make knowledge-read ID=lender-listing` | 0,15 s | ok |
| `make knowledge-check` (sin FETCH) | 3,3–3,5 s | sale 1: **1.751 líneas, 1.737 `unchanged`**, 13 `changed` mezcladas adentro |
| `make knowledge-index` | 0,05 s | ok, 60/60 |
| `go run ./cmd/knowledge search --words 'monto listado'` | 0,11 s | 141 líneas (sin tope); con `cupo`, 97 |
| `go run ./cmd/knowledge clones` | 1,3 s | ok; 12 clones con 0 fuentes, traídos 2026-11-10 |
| `make knowledge-touch F='legacy-backend:origin/main~20..origin/main'` | 0,14 s | 534 archivos · 199 secciones (399 líneas) |
| `make knowledge-drift STEP=calibrate` | **41 s** (la doc dice ~30) | ok, 54 corridas, nada perdido |
| `make knowledge-test` | 2,6 s | ok |

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| 1 | **`make knowledge-check` esconde lo único que importa**: imprime una línea por fuente (1.751) y las 13 `changed` quedan entre 1.737 `unchanged`. Cada línea repite «(el local va 1698 detrás)», que es la rama local `main` del clon, no lo que se compara (`origin/main`). Un agente ve un muro, o corta la salida y pierde los cambios. Arreglo: por defecto sólo lo que no es `unchanged`, más un conteo y la fecha de main por repo; `-v` para todo. | CLI que falta | alto | S | `cmd/knowledge/main.go:167-176`; `make knowledge-check \| awk '{print $1}' \| sort \| uniq -c` → «1737 unchanged · 13 changed» |
| 2 | **Dos CLIs se llaman `knowledge` y no se conocen.** `bin/knowledge` es la consola del vigía (status/run/decide…) y `cmd/knowledge` es la biblioteca (map/search/read/check), a la que sólo se llega con `make knowledge-*` o `go run ./cmd/knowledge`. `bin/knowledge search cupo` → «unknown command "search"», sale 2. Lo esperable para un agente es `bin/knowledge search`. Arreglo: que `bin/knowledge` pase `map\|search\|read\|check\|touch\|affects\|clones` a `cmd/knowledge` y lo diga en su `help`. | CLI que falta | medio | S | `bin/knowledge search cupo; echo $?` → 2; `bin/knowledge check` → 2 |
| 3 | **`cmd/knowledge` no cumple la regla de ayuda de `tools/CLAUDE.md`**: sin argumentos sale 2 con el uso por stderr; con `help` o `--help` dice «modo desconocido: help» y sale 2. | CLI que falta | bajo | S | `go run ./cmd/knowledge help` → «modo desconocido: help · exit status 2»; `tools/CLAUDE.md` §«La ayuda de un CLI no arranca nada» |
| 4 | **`knowledge search` no tiene tope**: devuelve todas las secciones con alguna coincidencia (141 para «monto listado» por palabras). `make agent`/`resume` y el CLAUDE.md raíz lo mandan a usar seguido. Arreglo: `--limit` (10 por defecto) y «… N más». | CLI que falta | medio | S | `cmd/knowledge/main.go:53-71` (imprime todos los `hits`); `search --words 'monto listado' \| wc -l` → 141 |
| 5 | Las opciones de `cmd/knowledge` se leen sólo ANTES de la consulta (`flag` de Go se detiene en el primer argumento suelto): `knowledge search 'x' --words` busca «x --words» en lugar de buscar sólo por palabras. Hoy el Makefile las pone delante, pero un agente que lo llama directo se equivoca sin aviso. | riesgo | bajo | S | `cmd/knowledge/main.go:34` (`fs.Parse(args[1:])`) |
| 6 | **`knowledge-drift`: los pasos siguen en español** (`paquete`, `codigo`, `final`, `aplicar`; `calibrate` ya en inglés), y también los archivos (`triaje.json`, `secciones.json`, `reemplazos.json`). La naming no lo ve porque `Shared()` mira `tools/*.py` y no `tools/*/*.py`, y tampoco ve `tools/knowledge-index/check.py` ni `tools/meetings/*.py`. | naming / doc | bajo | M | `tools/knowledge-drift/drift.py:484`; `tablero/server/internal/naming/check.go:166` (`PyGlobs: tools/*.py`) |
| 7 | La doc de `knowledge-drift` quedó vieja contra lo medido hoy: `calibrate` tarda 41 s, no ~30, y lo que sale del triaje es 231 de 1.424 `no_toca` (16 %), no el 23 %. Hoy son 54 corridas, no 49. | doc desfasada | bajo | S | `tools/knowledge-drift/CLAUDE.md` §«La deriva por símbolo»; `make knowledge-drift STEP=calibrate` → «triaje no_toca la toca 1193 · no la toca 231» |
| 8 | `knowledge/CLAUDE.md` nombra `knowledge-deriva`, que hoy sólo existe como alias de `knowledge-drift`. | doc desfasada | bajo | S | `knowledge/CLAUDE.md` §«Revisar y escribir» punto 1; `Makefile:1101` |

**Arreglos triviales y seguros**
- `cmd/knowledge/main.go` `check`: sin `--json`, no imprimir las `unchanged` y cerrar con «N sin cambios · M cambiadas».
- `cmd/knowledge/main.go`: `help`/`-h`/`--help` y sin argumentos → uso por stdout, sale 0.
- `knowledge/CLAUDE.md`: `knowledge-deriva` → `knowledge-drift`. `tools/knowledge-drift/CLAUDE.md`: «~30 s» → «~40 s».

---

### cmd/traps (make traps) y las citas (lib/citations)

Comprueba que el índice de síntomas de `knowledge/traps/traps.md` esté completo y que las citas `archivo:línea` sigan
apuntando bien en `main`. `make citations DOC=…` da el detalle.

**Medición**

| comando | tiempo | resultado |
|---|---|---|
| `make traps` | **16,2–17,6 s** | sale 1: «189 citas · ✓ 73 · · 23 sin ancla · ? 27 no existen», lista 10 |
| `make traps INDEX=1` | 0,07 s | ok, 254 trampas en el índice |
| `make citations DOC=knowledge/traps/traps.md` | 15,2 s | **41 movidas** · 9 corridas · 2 reescritas · 5 ambiguas · 27 no existen |
| traza de git (`GIT_TRACE2_EVENT`) de `traps` | — | 8,8 s en git, de los cuales **6,7 s son 58 `git log --diff-filter=R -M`** (renombres) |

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| 1 | **25 de las 27 citas que «no existen en main» sí existen**: usan el prefijo viejo `application/…` del repo `legacy-application`, y el chequeo no lo traduce. Así quedan sin validar 25 citas de controladores sensibles (Prami, Meddipay, CreditopXPayment, AlliedLender, UserRequest, BancolombiaBnpl…). Arreglo: alias `application` → `legacy-application` en la resolución de prefijos, o reescribir las 25 citas. | roto | alto | S | `make citations DOC=knowledge/traps/traps.md`, bloque «? NO EXISTEN» (traps.md:1681-1827, 1844-1870, 2360, 4164, 6224-6232); `git -C ~/Desktop/CREDITOP/main-clones/legacy-application cat-file -e origin/main:app/Http/Controllers/Api/PramiController.php` → existe (lo mismo con `CreditopXPaymentController.php`, `UserRequest.php`, `UserRequestsCorbetaExport.php`, `routes/customer.php`, `BancolombiaBnpl.php`) |
| 2 | **`make traps` informa menos de lo que hay**: el resumen no cuenta movidas ni reescritas, y la lista corta en 8 por balde sin decir cuántas faltan. Muestra 10 cuando hay **43** (41 movidas + 2 reescritas). Arreglo: sumar «⚠ N movidas · M reescritas» al resumen y «… y N más» al corte. | roto | medio | S | `cmd/traps/main.go:70-87` (`items[:8]` sin aviso; el `Printf` de la línea 71 no cuenta `Moved`/`Rewritten`); `make traps` contra `make citations` (línea 122: «⚠ 41 movidas … ⚠ 2 reescritas») |
| 3 | **`make traps` tarda 16 s** y casi todo es buscar renombres: un `git log --diff-filter=R -M sha..origin/main` por cada fecha distinta en que se escribió una cita (58 shas, 6,7 s). Arreglo: por repo, UN `git log --diff-filter=R -M --name-status --format=%H` desde el sha más viejo, y para cada sha cortar la lista en memoria. Además, correr los repos en paralelo. Llevaría `traps` a ~3 s, y con eso `make status` y el cierre lo pagan menos. | lento | medio | M | `lib/citations/citations.go:262-268` (`renamesSince`); traza `GIT_TRACE2`: «log 69 llamadas 6,67 s · show 285 0,74 s · rev-list 72 0,69 s» |
| 4 | **Las citas se leen de otro clon que el de `knowledge-check`**: `lib/citations` resuelve cada alias con `client.Indexed()`, el clon de trabajo de `github/`, mientras que `knowledge-check`/`touch` usan `MainRoot` (`main-clones`, que es el que se trae con FETCH). Hoy coinciden (mismo `origin/main`), pero un clon de trabajo sin fetch hace que `traps` mida contra un main viejo y salga verde. | riesgo | medio | S | `lib/citations/citations.go:224-236` (`repoOfAlias` → `c.repos.Indexed()[alias]`); `connectors/repos/repos.go:101-104` (`MainRoot`) |
| 5 | Código muerto: después de `traps.Doc(…)` se vuelve a mirar `err`, que es el de `filepath.Abs` y ya se miró. | muerto | bajo | S | `cmd/traps/main.go:32-35` |
| 6 | `cmd/traps` no sigue la regla de ayuda: `--help` imprime «Usage of /Users/…/go-build/…/traps» (la ruta del binario temporal), por stderr. | CLI que falta | bajo | S | `go run ./cmd/traps --help` |

**Arreglos triviales y seguros**
- `cmd/traps/main.go:32-35`: borrar el `if err != nil` muerto.
- `cmd/traps/main.go:71`: sumar `len(b[citations.Moved])` y `len(b[citations.Rewritten])` al resumen, y «… y N más» cuando se corta en 8.
- Alias `application` → `legacy-application` en la resolución de prefijos de `lib/citations` (o en `tools/repos.json`, si ahí se declaran los alias).

---

## Los cinco más importantes de la tanda

1. **`make resume`/`make agent` no traen el conocimiento declarado** (tope de 12 KB): 23 de 46 tareas no traen ningún tema y queda afuera el 78 % de lo declarado. Encima, `make agent` dice «no declara `knowledge:`» y no avisa si sus fuentes cambiaron.
2. **El hook `verify` deja 12 apps sin `gofmt`/`vet`/`test`** (158 archivos Go). **`.claude/hooks/run` vigila una carpeta que no existe** (`internal/shell`) y no ve `lib/shell`, el parser de las guardas.
3. **`make closeout` ya no cruza Jira**: busca por sprints y no hay sprints desde el 2026-10-23. CORE-1082 y CORE-1076 están sin tarea y no salen.
4. **`make traps`: 25 citas «inexistentes» existen** (el prefijo viejo `application/`), muestra 10 de 43 citas corridas y tarda 16 s, 6,7 de ellos en buscar renombres.
5. **Las listas de apps a mano ya divergieron**: hay ocho y cada chequeo mide otra cosa. `make tablero-naming` está rojo en main por una carpeta sin seguimiento (`office/generados/`) y no ve 7 apps. Sólo `ui-shot` lee el registro de Cockpit.
