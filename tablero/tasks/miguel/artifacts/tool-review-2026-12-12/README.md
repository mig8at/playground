# Revisión de las herramientas de my-tools · 2026-12-12

Revisión de 37 herramientas en seis tandas, todas de sólo lectura. En cada una se leyó su `CLAUDE.md` y su código, y se
corrieron su CLI o sus `make` de lectura midiendo cuánto tardan. No se cambió nada del repo, salvo un accidente que ya
se deshizo: `node office/cli/character.mjs` sin argumentos generó `office/generados/`, y se movió fuera del repo.
Los hallazgos marcados ✔ los volvió a comprobar en el código la sesión que juntó el informe.

El detalle de cada herramienta está en su tanda: el qué hace, las mediciones, la tabla de puntos con impacto, esfuerzo y
evidencia (archivo:línea o comando), y la lista de «arreglos triviales y seguros».

| tanda | herramientas | archivo |
|---|---|---|
| A | tablero (hooks, daily, closeout, naming) · tools/ (ui, style, ui-shot) · knowledge como herramienta y knowledge-drift · traps y citas | [a-tablero-tools-knowledge-traps.md](a-tablero-tools-knowledge-traps.md) |
| B | harness · ecommerce · tienda-simple · captura | [b-harness-ecommerce-tienda-captura.md](b-harness-ecommerce-tienda-captura.md) |
| C | Cockpit · Muelle · chat · Llavero · keyring · lib/ · connectors (`bin/pg`) | [c-cockpit-muelle-chat-vault-keyring-lib-connectors.md](c-cockpit-muelle-chat-vault-keyring-lib-connectors.md) |
| D | Jarvis · Wally y los modelos por web · point · speech · models · Minutes · Office | [d-jarvis-wally-point-speech-models-minutes-office.md](d-jarvis-wally-point-speech-models-minutes-office.md) |
| E | Sentinel · Tempo · Correo · Knowledge (vigía) · News · Sabueso · Radar | [e-sentinel-tempo-correo-knowledge-news-sabueso-radar.md](e-sentinel-tempo-correo-knowledge-news-sabueso-radar.md) |
| F | bo · Goldfish · Flow · Vitrina · Candado · PDF Studio · Eco · Designer/visor | [f-bo-goldfish-flow-vitrina-candado-pdfstudio-eco-visor.md](f-bo-goldfish-flow-vitrina-candado-pdfstudio-eco-visor.md) |

Lo que anda bien, para no reabrirlo: todos los `go vet` y `go test` de las seis tandas pasan; `make harness-check` (tsc)
da 0 errores en 2 s; casi todas las lecturas por consola contestan en menos de 0,5 s; las ayudas de `bin/jarvis`,
`bin/minutes`, `bin/flow`, `bin/candado`, `bin/sentinel` y `bin/tempo` salen bien y con el código de salida correcto.

---

## 0 · Decisiones tuyas, fuera de las herramientas

| # | Qué | Por qué importa |
|---|---|---|
| D1 | ✔ **El remoto de my-tools, `mig8at/playground`, es PÚBLICO** (`gh repo view` → PUBLIC, sin nada por subir) | Publica `knowledge/`, las tareas, hosts internos, terragrunt y hashes de sucursales. No se encontraron llaves en lo versionado con una búsqueda de patrones, pero la historia de git entera no se revisó. Se cambia en GitHub → Settings → Change visibility |
| D2 | `CANON_POSTGRES_*` (6 claves de una base de prod) siguen en `connectors/.env.prod` y nadie las lee | Credenciales de prod sin uso |
| D3 | La llave de VTEX está en tres lugares (`connectors/.env`, `ecommerce/.env`, `harness/.env.vtex`), y la de `ecommerce/.env` gana | Una copia vence sin avisar. Tres documentos dicen tres cosas distintas sobre los workspaces (uno puede llevar a comprar en producción) |
| D4 | La llave de Gemini por API da 401 desde el 24/11 | `make keyring` sale siempre en 1 |
| D5 | `bin/kimi` manda texto a Moonshot (China) y no está en las tablas de «modelos por la web», que sólo avisan de DeepSeek | Un agente no ve el ⚠ |
| D6 | `tienda-simple/VTEX.md:117` pide sacar la sucursal «Creditop qa» de `auto_onboarding_allied_branches` en qa. No se sabe si se hizo | Limpieza pendiente en la base compartida |
| D7 | Disco recuperable: cuadros de Jarvis 4,9 GB (ya tienen su mp4) · `harness/.runs` 4,5 GB · modelos sin uso 9,1 GB · perfiles viejos de Chromium con sesiones de Gmail, Shopify y VTEX prod (175 MB) · `captura/.build` 43 MB | ~19 GB. Los perfiles, además, son sesiones abiertas guardadas en disco |
| D8 | La salida de varios CLI (sentinel, tempo, correo, sabueso) sigue en español, y la regla pide inglés | Es deuda conocida: falta decidir si se paga |

## 1 · Lo que cruza varias herramientas

| # | Qué | Dónde | Impacto · esfuerzo |
|---|---|---|---|
| X1 | ✔ **Los servicios de fondo corren binarios viejos y nada lo avisa.** La daily corre el binario del 18/11, todavía usa Claude, falla con 401 y **no hubo daily el 10 ni el 11/12**. Sentinel está 5 commits atrás y Wally también quedó detrás. `doctor` sólo dice «corre (pid)» o «código 1» | `keyring/check/background.go`; tanda C #1, E X1, A #9 | alto · S |
| X2 | ✔ **Puertos repetidos sin un registro.** El :5252 es de Flow (Vite, `strictPort`) **y** del modelo de visión de Minutes. `llamaserve.Healthy` acepta cualquier 200, así que con Flow abierto Minutes le manda los pedidos a Vite. Además, el :5220 lo usan `make office` y el Inventario de Jarvis | `lib/llamaserve/llamaserve.go:43`, `minutes/summarize.go:360`, `flow/vite.config.js:9`; tanda D S1, S4, J4 | alto · S |
| X3 | **«El modelo de fondo es Claude» sigue escrito en ~9 lugares**, y desde el 24/11 es AI Studio. Además, la sección Modelo de Cockpit **no ofrece aistudio**: con aistudio elegido no queda nada marcado, y si se cambia a otro no hay cómo volver | `cockpit/shell/index.html:768`, `cmd/pg/registry.go:152,155`, `cockpit/CLAUDE.md:243`, `sentinel/CLAUDE.md:329`, `news/CLAUDE.md:202`, `knowledge-flow/CLAUDE.md:92,128`, `tablero/CLAUDE.md` y `daily.go:3`, la descripción de `make wally` y el CLAUDE.md raíz (Wally) | alto · S |
| X4 | **Las listas de apps están escritas a mano en 8 lugares y ya no coinciden**: cada chequeo mide entre 3 y 24 apps. `tablero-naming` no ve 7 apps, y el hook `verify` deja 12 apps de Go (158 archivos) sin `gofmt`, `vet` ni `test`. Sólo `ui-shot` lee el registro de Cockpit | tanda A tools/ #1, tablero #3 y #8 | alto · M |
| X5 | ✔ **Los `bin/<tool>` deciden si recompilar con una lista de carpetas incompleta.** `.claude/hooks/run` vigila `internal/shell`, que no existe: un arreglo en `lib/shell` (el parser de las guardas) no llega. Lo mismo pasa con `bin/cockpit`, `bin/repos`, `bin/point`, `bin/models`, `bin/minutes` y `bin/chat`. Además, el envoltorio está copiado en 13 scripts | tanda A #4, C Cockpit #7, D P3 y M3, E X5 | alto · S |
| X6 | **Comandos que arrancan algo cuando se les pide ayuda o se corren sin argumentos**: `bin/bo-local` levanta 6 servicios · `bin/studio help` abre la app · `node office/cli/character.mjs` genera un personaje y lo escribe en una carpeta que no está ignorada · `bin/sabueso list` levanta el servidor · `bin/flow import` abre la app | tanda F bo #1, PDF #1; D O2; E Sabueso #5 | alto · S |
| X7 | **Documentos que un agente no puede leer enteros**: `tempo/CLAUDE.md` pesa 121 KB (95 % son paneles) · la skill `harness-panel` 116 KB · `sentinel/CLAUDE.md` 57 KB · `jarvis/CLAUDE.md` 54 KB, con una línea de 12.700 caracteres | tanda E Tempo #1, B #10, E Sentinel #8, D J6 | medio · M |
| X8 | `claude -p` está copiado en 5 lugares y Whisper en 2 (chat, Minutes). point y Minutes cargan cada uno su propio Qwen3-VL-4B (~9 GB con los dos arriba) | tanda E X4, D P1 y S5 | bajo/medio · M |
| X9 | Sentinel, Knowledge y News comparten el cupo diario de AI Studio y nadie lo reparte: hubo 14 cortes en el log de Sentinel, y los papers de la W50 de News quedaron sin traducir | tanda E X3 | medio · M |

## 2 · Prioridad sugerida

### Tanda 1: rápidos (esfuerzo S) que evitan errores o ahorran mucho tiempo

| # | Herramienta | Qué | Evidencia |
|---|---|---|---|
| 1 | speech/Minutes/Flow | X2: `Healthy` que mire el cuerpo y mover el :5252 (y el :5220 de Office o del Inventario) | ✔ arriba |
| 2 | Correo | ✔ **Un error corta la pasada**: con Shopify en 401, VTEX casi no se leyó del 14/11 al 07/12 (1.306 errores contra 4). Además, ese error no avisa a nadie | `correo/server/main.go:88-91` |
| 3 | hooks | X5: arreglar la ruta de `.claude/hooks/run` · que `verify` saque las carpetas de `go list ./...` | ✔ `.claude/hooks/run:12` |
| 4 | Cockpit/keyring | X1: una fila de «binario más viejo que su código» en doctor · que `bin/cockpit logs` lea el log del servidor de fondo (hoy lee la copia de Cockpit en jarvis, tempo, wally y knowledge) · `keyring ONLY=<grupo que no existe>` da «todo bien» | tanda C |
| 5 | tablero | ✔ **`make resume` y `make agent` no traen el conocimiento declarado**: el tope es de 12 KB, 23 de 46 tareas no traen ningún tema, y `agent` dice «no declara `knowledge:`». Para un tema que no entra, imprimir su resumen y sus anclas | `cmd/today/knowledge_context.go:13`, `cmd/agent/main.go:489` |
| 6 | tablero | ✔ **`make closeout` no cruza Jira**: busca por sprints y no hay sprints desde el 23/10. Ya no ve CORE-1082 ni CORE-1076. Cambiar a JQL por asignado y actualizado | `cmd/closeout/jira.go:32` |
| 7 | traps | 25 de las 27 citas que «no existen» sí existen (falta el alias `application` → `legacy-application`) · el informe dice 10 cuando son 43 · tarda 16 s (se puede bajar a ~3 s) | tanda A traps |
| 8 | Muelle | ✔ `bin/repos update` no tiene la guarda de `updateClean` y mueve un repo con trabajo de otra sesión · la guarda deja pasar cuando `git status` falla · falta `update --all` · `show` recorre los 35 repos | `repos/server/cli.go:602`, `git.go:424` |
| 9 | Goldfish | ✔ La base por defecto es `main` y los PRs van a qa, lab o develop: hoy un `goldfish-check` de una rama de qa arrastra 336 archivos ajenos. Avisar cuando la rama es una base | `goldfish/server/main.go:52` |
| 10 | bo | `merchant health` sugiere `branch update 372 2268 2267`, pero `branch update` toma un solo pdv · ✔ `bo-local` sin argumentos hace `up` | `cmd/pg/backoffice_config.go:221`, `bin/bo-local:189` |
| 11 | Wally | `bin/wally topics` tarda 80 s; con `blobsAtMain`, que ya está en `agents.go`, baja a ~1 s | `wally/server/topics.go:31` |
| 12 | knowledge | `make knowledge-check` imprime 1.751 líneas y esconde las 13 que cambiaron · `search` no tiene tope · `bin/knowledge search` no existe (hay dos CLIs con el mismo nombre) | tanda A knowledge |
| 13 | Sentinel | `now --json` devuelve 163 KB (~40 mil tokens): agregar `--brief` | tanda E |
| 14 | Radar | No ve los `bin/<tool>`, así que la «deriva» da 200 targets sin uso · imprime comandos crudos (uno con algo que parece una credencial) | `radar/scan/views.go:97` |
| 15 | Llavero | 453 de 457 llaves son del 18/11 y faltan llaves que los `.env` ya tienen: agregar `vault diff` por nombre y huella · `vault find` | tanda C |

### Tanda 2: medianos (esfuerzo M) de impacto alto

| # | Herramienta | Qué |
|---|---|---|
| 16 | Knowledge (vigía) | Una sola sección sin decidir frena la corrida entera: pasó en 14 de 20 frenos, y la #75 tiene 22 resueltas sin aplicar desde el 11/12. Sellar sólo lo decidido · la copia de Cockpit escribió 18 mil líneas de «address already in use» (cambiarla a `launchagent.Listen`, S) |
| 17 | harness | Los defaults que escriben: `bin/advisor` trae `I_KNOW_THIS_TOUCHES_SHARED_DEV=1` en el código · `pkg/env.ts` cae a dev · `harness-wizard` sin `TARGET` levanta el wizard contra dev y reinicia · `harness-run` sin `TARGET` escribe en qa |
| 18 | X4 | Un solo registro de apps (el de Cockpit), que lean naming, verify, `ui-check`, `ui-minimum`, `contrast`, `ui-sync` y `style` |
| 19 | Jarvis | Los flujos grabados sobre producción (master de VTEX: SAVE, apagar el auto-onboarding) se repiten en `batch --mode auto` sin pedir confirmación · borrar los cuadros cuando se arma el mp4 (S) |
| 20 | Flow | `flow_context.py` (la consola para modelos) cita sólo `docs/` histórico, el Trazador y la etapa «reevaluación» · el README es de la época de playground |
| 21 | X7 | Partir los documentos gigantes: `tempo/CLAUDE.md` → motor más `panels.md`; Sentinel y Jarvis, con un «para un agente» corto arriba y la historia aparte; la skill `harness-panel`, sin la historia |

### Tanda 3: el resto

Está en cada archivo de tanda: documentación desfasada puntual, CLIs sin `--json`, código muerto en las interfaces
(formulario de reglas de Tempo, `fetchRepo` de Muelle, `control.html` de Jarvis, specs del harness) y ayudas que salen
con 2. Cada archivo cierra con sus «arreglos triviales y seguros», que se pueden hacer en una sola pasada de
documentación: unas 40 correcciones de texto, sin cambio de comportamiento.
