# CREDITOP · my-tools — una sola puerta para todo
#
# `make` sin argumentos lista lo que hay. La idea es no tener que recordar en qué carpeta vive cada
# comando ni cómo se llamaba el script.
#
# CONVENCIÓN DE NOMBRES: los NOMBRES PROPIOS se quedan como están (`tablero`, `harness`, `panel` son
# carpetas reales, traducirlas agregaría una capa de traducción mental) y los VERBOS van en inglés
# (`align`, `refs`, `seal`, `check`). Un comando de proyecto se nombra `proyecto-verbo`.
#
# ⚠ Por qué `harness-case` y no `harness case`: para make, dos palabras son dos objetivos distintos
# (correría `harness` y después `case`). Se puede simular con un catch-all, pero entonces un typo
# como `harnes-case` no da error: no hace nada en silencio. Con guion, make avisa y además el guion
# autocompleta con TAB.

SHELL := /bin/bash
.DEFAULT_GOAL := help

# ── AYUDA ────────────────────────────────────────────────────────────────────────────────────────
.PHONY: help
help: ## esta lista
	@echo ""
	@echo "  CREDITOP · my-tools          (make <comando>)"
	@$(call listar,@dia,LO QUE SE USA TODOS LOS DÍAS)
	@$(call listar,@har,HARNESS — validar una tarea corriéndola contra el código real)
	@$(call listar,@expl,EXPLORACIONES — NO son fuente de contexto (ver CLAUDE.md))
	@echo ""

# listar <etiqueta> <título> — imprime los targets de una categoría, alineados.
# El separador es un TABULADOR y no `|`: con pipe, una descripción que contenga `|` (y hay varias,
# tipo `PRODUCT=bnpl|consumo`) se corta en la mitad. Elegir de separador un carácter que puede
# aparecer en el dato es el clásico bug de parseo casero. El color va sólo a una terminal y sin NO_COLOR:
# por un pipe, un agente lo limpiaba con sed en cada llamada.
define listar
	echo ""; echo "  $(2)"; \
	if [ -t 1 ] && [ -z "$$NO_COLOR" ]; then on=$$(printf '\033[36m'); off=$$(printf '\033[0m'); else on=; off=; fi; \
	grep -hE "^[a-z][a-zA-Z0-9_-]*:.*## $(1) " $(MAKEFILE_LIST) \
	  | sed -E 's/^([a-z][a-zA-Z0-9_-]*):.*## $(1) /\1\t/' \
	  | awk -F'\t' -v on="$$on" -v off="$$off" '{printf "    %s%-18s%s %s\n", on, $$1, off, $$2}'
endef

# ── DÍA A DÍA ────────────────────────────────────────────────────────────────────────────────────
.PHONY: flow keyring keyring-ui ui-shot sentinel ecommerce chat cockpit status tablero tasks task-guard cuadrilla-publish sprint worklog task-block task-context-add task-context tablero-db panel
status: ## @dia ¿está el contexto al día? (resumen, no escribe nada)
	@st=0; $(MAKE) --no-print-directory traps || st=1; echo ""; $(MAKE) --no-print-directory knowledge-check || st=1; exit $$st

tablero: ## @dia abre el tablero: las tareas a realizar (:5191)
	@cd tablero && npm run dev

# El tablero por CONSOLA. El store ya había resuelto la mitad —pasó a archivos porque «era el único
# rincón de my-tools que un modelo no puede leer sin levantar un server»— pero preguntar EN QUÉ SE
# TRABAJA seguía obligando a parsear los frontmatters a mano, y el GUARD sólo corría al publicar,
# cuando ya es tarde para decidir cómo escribir.
tasks: ## @dia las tareas abiertas, sin abrir la UI. N=<slug|id> · STAGE=work · ALL=1 · JSON=1
	@cd tablero/server && go run ./cmd/tasks $(if $(N),-n $(N)) $(if $(STAGE),-stage $(STAGE)) $(if $(ALL),-all) $(if $(JSON),-json)

task-json: ## @dia proyección JSON tipada de UNA tarea (v3): el documento y su pila. N=<slug|id> · CONTENT=1 incluye borrador Jira
	@test -n "$(N)" || { echo "falta N=<slug|id>  ·  ej: make task-json N=tablero"; exit 2; }
	@cd tablero/server && go run ./cmd/tasks -n "$(N)" -json $(if $(CONTENT),-content)

# ⚠ Lee el SNAPSHOT de Jira, no el estado vivo — e imprime cuándo se tomó, porque un tablero
# presentado como actual siendo de hace días es peor que no tenerlo: se decide sobre él.
sprint: ## @dia el sprint activo con sus tareas y puntos, del snapshot (dice cuándo se tomó). JSON=1
	@cd tablero/server && go run ./cmd/tasks -sprint $(if $(JSON),-json)

worklog: ## @dia el tiempo registrado, agrupado por día. DAYS=7 · JSON=1 (la nota entera va en el json)
	@cd tablero/server && go run ./cmd/tasks -worklog $(or $(DAYS),7) $(if $(JSON),-json)

# ⚠ Sale 1 si el texto NO puede salir: sirve para frenar antes de publicar, no sólo para informar.
# Mide contra los repos LOCALES lo que el último `fetch` dejó: no habla con la red a propósito (un
# comando de lectura que sale a internet sorprende, y en 13 repos nadie lo correría). Por patch-id, así
# que detecta un cambio que llegó por SQUASH — donde el nombre de la rama ya no existe.
task-branches: ## @dia ¿en qué ramas vive cada tarea y hasta dónde llegó (y si ya está en main)? mide git + PRs. N=<id|slug|trozo del título> mide y muestra sólo esa, en segundos · SUGGEST=1 propone patrón a las que no declaran ramas · JSON=1
	@cd tablero/server && go run ./cmd/branches $(if $(N),-n "$(N)") $(if $(SUGGEST),-suggest) $(if $(JSON),-json)

# Publica en CUADRILLA (el tablero del EQUIPO) las ramas de una tarea de acá. Viaja lo que se MIDE
# —repo y rama— y nada más: quién está en la épica y la rama base se deciden allá. Sin APPLY=1 sólo
# dice qué haría. No crea épicas: la épica es un acuerdo del equipo.
cuadrilla-publish: ## @dia publica en cuadrilla las ramas de una tarea (a tu parte de la épica). N=<id|título> · APPLY=1 escribe · EPIC=<url>
	@cd tablero/server && go run ./cmd/cuadrilla -n "$(N)" $(if $(APPLY),-apply) $(if $(EPIC),-epic $(EPIC))

today: ## @dia la agenda derivada de las tareas: en movimiento (último bloque, lo que espera a alguien, entrega) y dormidas (≥14 d sin tocar). STAGE=work · JSON=1
	@cd tablero/server && go run ./cmd/today $(if $(STAGE),-stage $(STAGE)) $(if $(JSON),-json)

daily: ## @dia lo que decís en la daily, escrito por el modelo de segundo plano (Claude) a partir de la bitácora, sin lo de my-tools. Queda en tablero/data/daily y en el home del tablero. DAY=AAAA-MM-DD (sin él, el último día con registro) · PRINT=1 sin guardar · PROMPT=1 lo que se le manda
	@cd tablero/server && go run ./cmd/daily $(if $(DAY),-day $(DAY)) $(if $(PRINT),-print) $(if $(PROMPT),-prompt)

daily-install: ## @dia agenda la daily de lunes a viernes a las 7:30 (LaunchAgent): la del último día con registro, con aviso de macOS. Volvé a correrlo después de cambiar su código
	@mkdir -p tablero/server/bin && cd tablero/server && go build -o bin/daily ./cmd/daily && ../../bin/sign bin/daily com.creditop.my-tools.daily && bin/daily -install

daily-status: ## @dia ¿la daily está agendada, y cuál es la última?
	@cd tablero/server && go run ./cmd/daily -status

daily-uninstall: ## @dia saca la daily de lo agendado (las guardadas se quedan)
	@cd tablero/server && go run ./cmd/daily -uninstall

resume: ## @dia retomar UNA tarea: pila, documento, pendientes, ramas y conocimiento LOCAL declarado en knowledge:. N=<id|slug>
	@test -n "$(N)" || { echo "falta N=<id|slug>  ·  ej: make resume N=84"; exit 2; }
	@cd tablero/server && go run ./cmd/today -n "$(N)" $(if $(JSON),-json)

agent: ## @dia ARRANCAR una tarea como agente, en una sola salida: la tarea (retomar), las trampas que pueden tocarla (por síntoma y citadas), si las fuentes de sus temas de knowledge: siguen al día y qué suites los comprueban, y el recorrido de trabajo con los comandos puestos. N=<id|slug> [ENV=1 corre harness-doctor contra local] [JSON=1 tablero.agent-brief/v1]
	@test -n "$(N)" || { echo "falta N=<id|slug>  ·  ej: make agent N=86"; exit 2; }
	@cd tablero/server && go run ./cmd/agent -n "$(N)" $(if $(JSON),-json) $(if $(ENV),-env)

task-verify: ## @dia el VEREDICTO de una tarea por spec: corre el comando de cada S# de su `## Specs` y contesta S1 ✓ · S2 ✗. Sólo comandos de una lista cerrada (harness local, chequeos, lecturas de bin/pg), sin shell. N=<id|slug> [ONLY=S1,S3] [JSON=1 tablero.verify/v1]
	@test -n "$(N)" || { echo "falta N=<id|slug>  ·  ej: make task-verify N=86"; exit 2; }
	@cd tablero/server && go run ./cmd/verify -n "$(N)" $(if $(ONLY),-only "$(ONLY)") $(if $(JSON),-json)


deploys: ## @dia ¿qué se desplegó y a qué ambiente? FAILURES=1 deja SÓLO lo que falló, con el error del log. DAYS=7 · REPO=legacy-backend · JSON=1
	@cd tablero/server && go run ./cmd/deploys $(if $(DAYS),-days $(DAYS)) $(if $(REPO),-repo $(REPO)) $(if $(FAILURES),-failures) $(if $(JSON),-json)

keyring_comma := ,
keyring: ## @dia el llavero: ¿a qué tengo acceso AHORA y cuándo vence? Primero, qué servicios de AWS lee cada perfil; después VPN, bases, Loki, PostHog, servicios, sesiones de asesor y los servicios de fondo de my-tools; sólo lee y nunca muestra un secreto. ONLY=network,aws,databases,logs,events,services,sessions,agent,background (la matriz de AWS, sólo sin ONLY o con aws) · JSON=1 · sale 1 si algo falla y 2 con un grupo que no existe
	@$(if $(or $(if $(strip $(ONLY)),,all),$(filter aws,$(subst $(keyring_comma), ,$(ONLY)))),go run ./keyring/server -aws $(if $(JSON),-json),true)
	@go run ./keyring/server $(if $(ONLY),-only "$(ONLY)") $(if $(JSON),-json)
keyring-ui: ## @dia abre keyring, el llavero, visual (:5182 · API :5183): las mismas filas que `make keyring`, cada grupo apenas contesta
	@cd keyring && npm run dev
.PHONY: goldfish goldfish-list goldfish-run goldfish-check goldfish-runs
goldfish: ## @dia abre goldfish (:5216 · API :5217): tus PRs abiertos por repo (y los de otros que pegaste, como «externos») y su validación Elephant-Goldfish: dos goldfish revisan el PR en frío y el elephant, con tu contexto local, le da veredicto a cada hallazgo contra el código. Pegás la URL de un PR y se valida. No comenta en GitHub ni aprueba. Cada validación corre 3 agentes con `claude -p` (gasta el asiento del plan)
	@cd goldfish && npm run dev
goldfish-list: ## @dia tus PRs abiertos por repo y los externos que pegaste, con su tarea del tablero. Sólo lee. [JSON=1]
	@go run ./goldfish/server -list $(if $(JSON),-json)
goldfish-runs: ## @dia las validaciones ya hechas, de la más nueva a la más vieja, con sus veredictos: «¿qué dijo Goldfish de esta rama?» sin la app. Con ID=<id>, el informe de una (el report.md; JSON=1 la validación entera). Sólo lee. [REPO=<carpeta>] [GIT_BRANCH=<rama>] [LIMIT=20, 0 todas] [JSON=1]
	@if [ -n "$(ID)" ]; then go run ./goldfish/server -show "$(ID)" $(if $(JSON),-json); \
	else go run ./goldfish/server -runs $(if $(REPO),-repo "$(REPO)") $(if $(GIT_BRANCH),-branch "$(GIT_BRANCH)") $(if $(LIMIT),-limit $(LIMIT)) $(if $(JSON),-json); fi
goldfish-run: ## @dia ⚠ valida un PR con Elephant-Goldfish (3 agentes con `claude -p`: unos minutos, gasta el asiento del plan). Trae el PR al clon (sólo refs), deja el informe en goldfish/.runs y, si su rama es de una tarea, en sus artifacts y un bloque en su pila. Si es de otro, queda como externo. PR=<url del PR> [RECHECK=1 sólo lo nuevo desde la validación anterior del PR]
	@test -n "$(PR)" || { echo "falta PR=<url>  ·  ej: make goldfish-run PR=https://github.com/Creditop-SAS/legacy-backend/pull/1693  (los tuyos: make goldfish-list)"; exit 2; }
	@go run ./goldfish/server -run -pr "$(PR)" $(if $(RECHECK),-recheck)
goldfish-impact: ## @dia el mapa de impacto de una rama, en segundos y sin agentes: qué trampas y secciones de knowledge toca, cuánto depende de cada archivo, sus arreglos en 90 días, migraciones y rutas, y qué vigilar después del deploy. REPO=<carpeta> [GIT_BRANCH=<rama>, por defecto la del clon] BASE=qa en monolitos y front · develop en microservicios (sin BASE, main: casi nunca es la del PR; goldfish/CLAUDE.md) [JSON=1]
	@test -n "$(REPO)" || { echo "falta REPO=  ·  ej: make goldfish-impact REPO=legacy-backend BASE=qa"; exit 2; }
	@go run ./goldfish/server -impact -repo "$(REPO)" $(if $(GIT_BRANCH),-branch "$(GIT_BRANCH)") $(if $(BASE),-base "$(BASE)") $(if $(JSON),-json)
goldfish-calibrate: ## @dia ¿el nivel del mapa de impacto separa los cambios que dieron problemas? lo mide sobre los PRs ya mergeados (con las trampas y knowledge de ese día) contra los arreglos que entraron después sobre sus archivos. Sin agentes, unos minutos. REPO=<carpeta> [BASE=<la rama a la que se mergean los PRs: qa en monolitos y front, develop en microservicios; sin BASE, main>] [DAYS=180] [HORIZON=21 días] [JSON=1]
	@test -n "$(REPO)" || { echo "falta REPO=  ·  ej: make goldfish-calibrate REPO=legacy-backend"; exit 2; }
	@go run ./goldfish/server -calibrate -repo "$(REPO)" $(if $(BASE),-base "$(BASE)") $(if $(DAYS),-days $(DAYS)) $(if $(HORIZON),-horizon $(HORIZON)) $(if $(JSON),-json)
goldfish-check: ## @dia el paso previo a publicar un PR: Goldfish sobre la rama local (la que tenga el clon), sin el PR todavía. Dos goldfish la revisan en frío y el elephant le da veredicto a cada hallazgo, sin ser estricto: sólo lo de este cambio; lo que no es de la tarea sale como «fuera de alcance». Escribe un resumen corto (qué atender, qué mirar). REPO=<carpeta o ruta> [GIT_BRANCH=] BASE=qa en monolitos y front · develop en microservicios (sin BASE, main: casi nunca es la del PR; goldfish/CLAUDE.md) [DESC=<md con la descripción del PR: 1.ª línea, el título>] [PROVE=1 además comprueba corriendo con el harness en local] [RECHECK=1 segunda vuelta: sólo los commits nuevos desde la validación anterior de la rama, y si se atendió lo que quedó abierto]
	@test -n "$(REPO)" || { echo "falta REPO=  ·  ej: make goldfish-check REPO=legacy-backend DESC=/tmp/pr.md BASE=qa"; exit 2; }
	@go run ./goldfish/server -check -repo "$(REPO)" $(if $(GIT_BRANCH),-branch "$(GIT_BRANCH)") $(if $(BASE),-base "$(BASE)") $(if $(DESC),-desc "$(DESC)") $(if $(PROVE),-prove) $(if $(RECHECK),-recheck)
ecommerce: ## @dia abre ecommerce (:5178 · API :5179): escribís el celular de la prueba (o la URL del wizard o el número de solicitud) y dice de qué comercio viene, qué mandó la tienda, a qué usuario quedó pegada y con qué datos, y por qué estados pasó, contra local, qa o prod (prod sólo lee); también cierra la compra (aprobada, negada, cancelada) y dicta las centrales. Lleva su .env propio (las bases de cada ambiente); la llave de VTEX la lee de ahí si está y, si no, de connectors/.env. ⚠ El icono de basura BORRA de verdad la solicitud y lo que cuelga de ella (y, si era la última, puede dar de baja al usuario), en local o qa, con confirmación y copia en ecommerce/.backups/. Por consola, sin levantar nada: make ecommerce-lookup
	@cd ecommerce && npm run dev

.PHONY: ecommerce-lookup
ecommerce-lookup: ## @dia ecommerce por consola, sin levantar nada y SÓLO LECTURA: de qué comercio viene una compra de tienda, qué mandó la tienda, a qué usuario quedó pegada y por qué estados pasó, en JSON (para un agente). Q=<celular|URL del wizard|número de solicitud> TARGET=local|qa|prod (obligatorio; prod va por Redash y tarda ~20 s). Borrar y dar de baja siguen en la app o en `cd ecommerce && go run ./server -h`
	@test -n "$(Q)" -a -n "$(TARGET)" || { echo "faltan Q= y TARGET=  ·  ej: make ecommerce-lookup Q=504073 TARGET=qa"; exit 2; }
	@cd ecommerce && go run ./server -target '$(TARGET)' -q '$(Q)'
.PHONY: captura
captura: ## @dia captura de pantalla (Captura.app nativa, captura/main.swift): oscurece las pantallas; pasás el mouse y CLIC captura lo iluminado (con Accesibilidad, la sección de la app y la RUEDA sube o baja de nivel; sin ella, la ventana), o ARRASTRÁS un rectángulo; queda en captura/shots/, en el portapapeles y su ruta sale por stdout. Esc cancela (sale 1). [OUT=<carpeta>] [NO_CLIP=1] [NO_SOUND=1 sin el sonido de obturador] [DEBUG=1 log + una foto de la pantalla por segundo durante 7 s, en captura/.build/debug-*] [SPELL=1 modo ORTOGRAFÍA: seleccionás un texto como siempre en cualquier app, al soltar aparece «Corregir» junto al cursor y Haiku (por `claude -p` aislado, como el chat: gasta el asiento del plan) corrige ortografía y redacción; el texto corregido queda en el portapapeles y las palabras mal escritas se suman sin repetir a captura/ortografia/errores.jsonl. Esc cancela]. La 1.ª vez macOS pide «Grabación de pantalla» para Captura (una sola vez, no por terminal)
	@captura/build.sh
	@r=$(CURDIR)/captura/.build/result.txt; : > $$r; \
	 $(if $(DEBUG),dbg=$(CURDIR)/captura/.build/debug-$$(date +%Y%m%d-%H%M%S); echo "  · debug: 7 fotos y el log en $$dbg (se cierra sola a los 8 s)" >&2;) \
	 open -W -n captura/.build/Captura.app --args --out "$(abspath $(or $(OUT),captura/shots))" --result $$r --watch $$$$ --spell-log "$(CURDIR)/captura/ortografia/errores.jsonl" $(if $(SPELL),--spell) $(if $(NO_CLIP),--no-clip) $(if $(NO_SOUND),--no-sound) $(if $(DEBUG),--debug "$$dbg"); \
	 l=$$(cat $$r); \
	 case "$$l" in "ok "*) echo "$${l#ok }";; cancel) exit 1;; "") echo "  ✗ Captura se cerró sin resultado" >&2; exit 2;; *) echo "  ✗ $${l#error }" >&2; exit 2;; esac
.PHONY: minutes
minutes: ## @dia abre Minutes (:5248 · API :5249): grabar una reunión sin tomar notas. La pantalla (las capturas que cambian), el micrófono y el audio del sistema sin quitarle el micrófono a la reunión, la transcripción en vivo con Cohere (Whisper de respaldo) y un recordatorio que cruza lo dicho con lo visto (Qwen3-VL), todo en esta Mac; queda en minutes/recordings/. Por consola (bin/minutes): CMD=start|stop|status|live|list|open|summarize [TITLE='…'] [DIRECT=1 con los permisos de la terminal]; para un agente CMD=show|context|wait [ID=<grabación>] y CMD=search Q='…' [JSON=1] [LOCAL=1 el resumen con el modelo local, sin sacar el texto de la Mac; por defecto lo escribe Claude Haiku 5.5 por claude -p, con el asiento del plan]
	@$(if $(CMD),bin/minutes $(CMD) $(if $(filter start,$(CMD)),$(if $(TITLE),--title '$(TITLE)') $(if $(DIRECT),--direct)) $(if $(filter summarize,$(CMD)),$(if $(LOCAL),--local)) $(if $(filter show context wait,$(CMD)),$(ID)) $(if $(filter search,$(CMD)),$(if $(Q),--q '$(Q)')) $(if $(JSON),$(if $(filter show wait search status list stop,$(CMD)),--json)),cd minutes && npm run dev)

.PHONY: pdf-studio
pdf-studio: ## @dia abre PDF Mapper Studio (:5260 · servidor :5261): armar la plantilla PDF y el mapper de un documento de firma desde la referencia de la entidad (PDF o Word), revisarlo página por página y guardarlo en el pdf-mapper-service del ambiente. Por consola, Claude lo maneja a la vista con bin/studio
	@cd pdf-studio && npm run dev

.PHONY: wa-templates
wa-templates: ## @dia abre Eco (:5264 · API :5265): los templates de WhatsApp de Twilio por grupo: cada cuenta con su número, y adentro sus templates en árbol por el prefijo del nombre; cada uno como le llega al cliente en WhatsApp y en qué quedó la aprobación de Meta. Sólo lee de Twilio
	@cd wa-templates && npm run dev

.PHONY: repos
repos: ## @dia abre Code (:5280 · API :5281): tus repos de ~/Desktop/CREDITOP/github y my-tools con tus ramas y PRs (verde lleno: todo en el PR; hueco: algo local sin subir; anillo rojo: un check falló o choca, naranja: comentarios por contestar), a la derecha lo que cambió la rama y en el editor su diff; sin copias (worktrees) ni clones de knowledge (main-clones). Abajo, una consola de verdad con pestañas. Por consola: bin/repos list|show|changes|diff|guide|update|base|prune. Leer no sale a la red
	@cd repos && npm run dev

.PHONY: captura-panel
captura-panel: ## @dia deja Captura como un PANEL flotante y movible (siempre encima, recuerda dónde lo dejaste): 📷 abre el selector de `make captura` y al terminar el panel vuelve · Abc la ORTOGRAFÍA de `make captura SPELL=1` (seleccionás un texto y «Corregir») · 📁 abre captura/shots/ · ✕ lo cierra. Se queda corriendo aunque cierres la terminal; un `make captura` suelto no lo cierra. [OUT=<carpeta>] [NO_CLIP=1] [NO_SOUND=1] [DEBUG=1 tres fotos de la pantalla con el panel]
	@captura/build.sh
	@$(if $(DEBUG),dbg=$(CURDIR)/captura/.build/debug-$$(date +%Y%m%d-%H%M%S); echo "  · debug: 3 fotos y el log en $$dbg" >&2;) \
	 open -n captura/.build/Captura.app --args --panel --out "$(abspath $(or $(OUT),captura/shots))" --spell-log "$(CURDIR)/captura/ortografia/errores.jsonl" $(if $(NO_CLIP),--no-clip) $(if $(NO_SOUND),--no-sound) $(if $(DEBUG),--debug "$$dbg") && \
	 echo "  · panel de Captura abierto (✕ lo cierra)"

chat: ## @dia PARA DESARROLLAR el chat: la interfaz en Vite (:5184, recarga al guardar) contra el servidor de Cockpit (:5185) o, si está cerrado, uno con go run. Para usarlo: Cockpit, `make cockpit`
	@cd chat && npm run dev

cockpit: ## @dia compila Cockpit (cockpit/), la instala en Aplicaciones y la abre: las herramientas de my-tools en una app con barra de aplicaciones como VS Code (hoy chat, tablero, el panel del harness, Jarvis, Designer —el visor—, ecommerce y knowledge). Trae adentro el servidor del chat (de respaldo si corre de fondo, `make chat-install`, que también recompila), sigue en segundo plano al cerrar la ventana y arranca al iniciar sesión. Necesita Rust (rustup)
	@cd cockpit && npm run build && { \
	  for id in com.creditop.my-tools.cockpit; do osascript -e "quit app id \"$$id\"" 2>/dev/null || true; done; sleep 1; \
	  rm -rf /Applications/Chat.app "$$HOME/Library/LaunchAgents/Chat.plist" /Applications/Cockpit.app; \
	  ditto src-tauri/target/release/bundle/macos/Cockpit.app /Applications/Cockpit.app && open /Applications/Cockpit.app; }
	@if [ -f "$$HOME/Library/LaunchAgents/com.creditop.my-tools.chat.plist" ]; then $(MAKE) --no-print-directory chat-install; fi

chat-install: ## @dia deja el servidor del chat corriendo DE FONDO (LaunchAgent): junta el historial, avisa y contesta el llavero aunque Cockpit esté cerrado del todo. Cockpit usa ése. `make cockpit` lo recompila solo
	@mkdir -p chat/bin && go build -o chat/bin/chat-server ./chat/server && bin/sign chat/bin/chat-server com.creditop.my-tools.chat-server && chat/bin/chat-server -install

chat-status: ## @dia ¿el servidor del chat corre de fondo?
	@go run ./chat/server -status

chat-uninstall: ## @dia saca el servidor del chat de fondo (vuelve a traerlo Cockpit; el historial se queda)
	@go run ./chat/server -uninstall

anatomy: ## @dia ¿cuánto pesa el documento de cada tarea, cuántos bloques tiene su pila, y qué sección con fecha parece historia fuera de lugar? N=<id|slug>
	@cd tablero/server && go run ./cmd/today -anatomy $(if $(N),-n "$(N)")

worklog-add: ## @dia ⚠ ESCRIBE la bitácora con minutos MEDIDOS por el comando. TASK=<id|slug> TITLE='…' [NOTE='…'|NOTE_FILE=archivo] y UNA fuente: SPAN=HH:MM-HH:MM · PULSE=HH:MM · MIN=N SOURCE='…'. [DAY=AAAA-MM-DD trabajo de un día anterior: con LAPSO, o con MIN y SINCE=HH:MM] [KIND=progress] [DRY=1]
	@test -n "$(TASK)" -a -n "$(TITLE)" || { echo "faltan TASK= y TITLE=  ·  ej: make worklog-add TASK=84 SPAN=21:58-22:11 TITLE='…' NOTE='…'"; exit 2; }
	@cd tablero/server && go run ./cmd/worklog -task "$(TASK)" -title "$(TITLE)" $(if $(NOTE),-note "$(NOTE)") $(if $(NOTE_FILE),-note-file ../../$(NOTE_FILE)) \
	  $(if $(SPAN),-span $(SPAN)) $(if $(PULSE),-pulse $(PULSE)) $(if $(MIN),-min $(MIN)) $(if $(SOURCE),-source "$(SOURCE)") $(if $(DAY),-day $(DAY)) $(if $(SINCE),-since $(SINCE)) $(if $(KIND),-kind $(KIND)) $(if $(DRY),-n)

task-block: ## @dia ⚠ ESCRIBE un bloque en la pila de una tarea: `# título` y la descripción, en un Markdown. N=<id|slug> FILE=<bloque.md> (o `-`: por stdin, como lo usan las herramientas con BLOCK=) · [VIA=harness|db] · [DRY=1]
	@test -n "$(N)" -a -n "$(FILE)" || { echo "faltan N= y FILE=  ·  ej: make task-block N=84 FILE=tablero/docs/task-context-block.example.md DRY=1"; exit 2; }
	@cd tablero/server && go run ./cmd/task-context -task "$(N)" -block $(if $(filter -,$(FILE)),-,$(if $(filter /%,$(FILE)),$(FILE),../../$(FILE))) $(if $(VIA),-via $(VIA)) $(if $(DRY),-n)

# El formato de hitos se retiró el 2026-09-23. El target queda para que quien siga una guía vieja
# reciba el camino nuevo en vez de un «No rule to make target».
task-context-add:
	@echo "el formato de hitos se retiró el 2026-09-23: la pila es de bloques. Usá make task-block N=<tarea> FILE=<bloque.md>"; exit 2

task-context: ## @dia la pila de una tarea: sus últimos bloques. N=<id|slug>
	@test -n "$(N)" || { echo "falta N=<id|slug>  ·  ej: make task-context N=84"; exit 2; }
	@cd tablero/server && go run ./cmd/task-context -task "$(N)" -show

pg: ## @dia la puerta a los CONECTORES: base y logs de un ambiente, con la fuente que contestó. ARGS='sql --target prod --query "SELECT …"' · ARGS='logs --target qa --query "{…}" --since 1h' · ARGS=help
	@bin/pg $(or $(ARGS),help)

tablero-db: ## @dia SQL de SOLO LECTURA (atajo de `bin/pg sql`, con TARGET obligatorio). TARGET=local|dev|qa|staging|prod SQL='SELECT …' [CSV=1] [MD=1 anotación + tabla, para pegar en la tarea] [BLOCK=<id|slug> la consulta y lo que dio, como bloque de la pila de esa tarea]
	@test -n "$(TARGET)" || { echo "falta TARGET=local|dev|qa|staging|prod"; exit 2; }
	@test -n $$'$(subst ','\'',$(SQL))' || { echo "falta SQL='SELECT …'"; exit 2; }
	@# La consulta la hace el conector (`bin/pg sql`): una sola implementación del formato, la anotación y el bloque.
	@bin/pg sql --target "$(TARGET)" --query $$'$(subst ','\'',$(SQL))' $(if $(CSV),--csv) $(if $(MD),--md) $(if $(BLOCK),--block $(BLOCK))

closeout: ## @dia el cierre del día: qué tareas tocaste (git, la pila y el pulso) y a cuál le falta el bloque del día, la bitácora o ramas. Sale 1 si falta algo. Avisa (▲, no frena) los pendientes abiertos que citan un PR ya mergeado o cerrado. DAY=YYYY-MM-DD · JSON=1 · NO_PRS=1 no consulta GitHub · TASK=<id|slug> propone el cierre de esa tarea (lapso, commits y los comandos del bloque y la bitácora) sin escribir nada
	@cd tablero/server && go run ./cmd/closeout $(if $(DAY),-day $(DAY)) $(if $(JSON),-json) $(if $(NO_PRS),-no-prs) $(if $(TASK),-task $(TASK))

traps: ## @dia las TRAMPAS del sistema (`F-xx`, en knowledge/traps/traps.md): ¿el índice está completo y sus citas siguen apuntando bien? INDEX=1 sólo el índice (sin tocar los repos)
	@go run ./cmd/traps $(if $(INDEX),-index)

citations: ## @dia ¿las citas `archivo:línea` de un documento siguen apuntando a lo que dicen? (ancla por contenido contra `main`) DOC=<doc.md …> · OK=1 lista también las sanas
	@test -n "$(DOC)" || { echo "falta DOC=<doc.md>  ·  ej: make citations DOC=knowledge/traps/traps.md"; exit 2; }
	@cd tablero/server && go run ./cmd/citations $(if $(OK),-ok) $(addprefix ../../,$(DOC))

task-guard: ## @dia ¿este texto puede salir a Jira? (el cuerpo de una tarea NO: nombra repos y rutas). F=<archivo>
	@test -n "$(F)" || { echo "falta F=<archivo>  ·  ej: make task-guard F=tablero/tasks/x/task.md"; exit 2; }
	@cd tablero/server && go run ./cmd/tasks -guard ../../$(F)

# ── JIRA, por consola ────────────────────────────────────────────────────────────────────────────
# Existían desde hace rato en `tablero/server/cmd/` y NO figuraban acá: el único target del tablero
# abría la UI: capacidad real, invisible en el catálogo, y por lo tanto inexistente para quien no la
# conociera de memoria. Corren SIN el server.
#
# `jira` y no `tablero-issue-…` por la misma razón que `pulso` y `panel`: es un nombre propio más, y
# los nombres largos desalinean la ayuda.
#
# ⚠ ESTOS ESCRIBEN EN JIRA, que es hacia afuera y lo ve el equipo. Pedí confirmación antes de correr
# cualquiera de los tres. Y necesitan `ATLASSIAN_*` en `tablero/.env` — hoy ese archivo NO existe.
.PHONY: jira-create jira-move jira-edit
jira-create: ## @dia ⚠ ESCRIBE: crea una tarea en Jira y la mete al SPRINT ACTIVO. JSON={summary,description,points?,status?,sprint?} [Y=1 publica sin preguntar: sin terminal es obligatorio]
	@test -n "$(JSON)" || { echo "falta JSON=<archivo.json>  ·  {summary, description, points?, status?, sprint?}"; exit 2; }
	@cd tablero/server && go run ./cmd/issue-create $(if $(Y),-y) $(JSON)

# ⚠ `status` es una lista ORDENADA de subcadenas, no un destino suelto: el workflow de CORE no deja
# saltar estados — para «pruebas» hay que pasar por «progreso» primero.
jira-move: ## @dia ⚠ ESCRIBE: mueve un issue de estado (subcadena del nombre). KEY=CORE-309 A=prueba
	@test -n "$(KEY)" -a -n "$(A)" || { echo "faltan KEY=<CORE-309> y A=<subcadena del estado>"; exit 2; }
	@cd tablero/server && go run ./cmd/issue-transition $(KEY) $(A)

jira-edit: ## @dia ⚠ ESCRIBE: edita título y/o descripción de un issue. JSON={key,summary?,description?}
	@test -n "$(JSON)" || { echo "falta JSON=<archivo.json>  ·  {key, summary?, description?}"; exit 2; }
	@cd tablero/server && go run ./cmd/issue-update $(JSON)

panel: ## @dia abre el panel del harness para probar flujos (:5195)
	@cd harness && npm run dev


# El VISOR de Figma: el recorrido de un diseño, pantalla por pantalla y con el prototipo navegable.
# Lee por connectors/figma (el mismo `figma map` de bin/pg) y guarda las imágenes en visor/.cache/.
.PHONY: visor visor-test
visor: ## @dia ¿CÓMO ES el diseño de este flujo, y qué tan bien pasa a HTML? un diseño de Figma pantalla por pantalla, al lado de su HTML traducido (:5193 · API :5194). El modelo usa los visor-* de abajo
	@cd visor && npm run dev

visor-test: ## @dia las pruebas del visor: la traducción a HTML (flex, absolutas, recortes, dibujos) y el server (rutas de disco, una sola bajada)
	@go test ./visor/...

visor-fidelity: ## @dia ¿cuánto se parece el HTML traducido a Figma? R=<clave/nodo>: una pantalla, sin contar el suavizado de las letras [FRESH=1 vuelve a medir]; sin el visor corriendo. REF='<url de la sección>': el flujo entero [ONLY=id,id] [ALL=1 también las web], con `make visor` corriendo
	@test -n "$(R)$(REF)" || { echo "falta R=<clave/nodo> (una pantalla) o REF='<url de la sección de Figma>' (el flujo)"; exit 2; }
	@if [ -n "$(R)" ]; then cd visor/server && go run . fidelity '$(R)' $(if $(FRESH),--fresh); \
	else node visor/tools/fidelity.mjs --ref '$(REF)' $(if $(ONLY),--only $(ONLY)) $(if $(ALL),--all); fi

# La API del visor POR CONSOLA (visor/server/cli.go): la interfaz es para mirar, el modelo trabaja con
# comandos, como con el harness. No necesitan el visor corriendo. La pantalla se nombra como en su ruta
# por IDS de Figma —`<clave del archivo>/<nodo>`, o la URL de Figma—; también acepta el proyecto por su
# nombre (`altafinanciera/266-1279`) o el enlace `visor:` de una tarea, pero contesta en ids.
visor-url: ## @dia ⚠ LA PUERTA: lo que Miguel pegó —la URL de una pantalla o de una capa, del visor, de Figma o el enlace de una tarea— entendido: qué es, a qué tarea está asociada, si cambió, y lo que hace falta (el paquete de la pantalla, o el HTML y los recortes de la capa). U='<lo que pegó>'
	@test -n "$(U)" || { echo "falta U='<lo que pegó Miguel>'  ·  ej: make visor-url U='http://localhost:5193/uO5zJoYjnJnfDCTqOSG1uR/1-6660?capa=I1-6711_1265-1238'"; exit 2; }
	@cd visor/server && go run . url '$(U)'

visor-search: ## @dia ¿qué pantalla es? busca en los flujos por título, carril o proyecto; si nada tiene todas las palabras, da las que abren cada carril del proyecto nombrado. Q='alta bienvenida'
	@test -n "$(Q)" || { echo "falta Q='<palabras>'  ·  ej: make visor-search Q='alta bienvenida'"; exit 2; }
	@cd visor/server && go run . search $(Q)

visor-screens: ## @dia el flujo de un proyecto: carriles y pantallas, cada una con su ruta. P=<clave> (sin P, los proyectos con su clave)
	@cd visor/server && go run . screens $(P)

visor-screen: ## @dia el PAQUETE PARA EL MODELO de una pantalla: textos en orden, a dónde lleva, imágenes, componentes, tokens y el HTML traducido. R=<clave/nodo>
	@test -n "$(R)" || { echo "falta R=<clave/nodo>  ·  ej: make visor-screen R=RkyauDfqEsFbJZBBoqChAV/266-1279"; exit 2; }
	@cd visor/server && go run . screen '$(R)'

visor-html: ## @dia el HTML traducido de una pantalla (fiel a Figma, con los tokens). R=<clave/nodo> [OUT=<archivo>]
	@test -n "$(R)" || { echo "falta R=<clave/nodo>"; exit 2; }
	@cd visor/server && go run . html '$(R)' $(if $(OUT),--out "$(abspath $(OUT))")

visor-assets: ## @dia BAJA las imágenes de una pantalla en su resolución ORIGINAL, con el nombre de su capa. R=<clave/nodo> [DIR=<carpeta>] [SVG=1 también los dibujos]
	@test -n "$(R)" || { echo "falta R=<clave/nodo>  ·  ej: make visor-assets R=RkyauDfqEsFbJZBBoqChAV/266-1279 DIR=./recursos"; exit 2; }
	@cd visor/server && go run . assets '$(R)' $(if $(DIR),--dir "$(abspath $(DIR))") $(if $(SVG),--svg)

visor-layer: ## @dia UNA capa de una pantalla, la que se señaló en el visor: qué es, qué dice Figma, el HTML que la dibuja y los recortes de Figma y del HTML en esa zona, con cuánto se parecen. R='<ruta o enlace con ?capa=>' [LAYER=<id>] [DIR=<carpeta>]
	@test -n "$(R)" || { echo "falta R='<ruta con ?capa=>'  ·  ej: make visor-layer R='uO5zJoYjnJnfDCTqOSG1uR/1-6660?capa=I1-6711_1265-1238'"; exit 2; }
	@cd visor/server && go run . layer '$(R)' $(if $(LAYER),--layer '$(LAYER)') $(if $(DIR),--dir "$(abspath $(DIR))")

visor-tokens: ## @dia los tokens del diseño de un proyecto: colores y textos con su nombre del sistema. P=<clave> [FORMAT=css|tailwind|json]
	@test -n "$(P)" || { echo "falta P=<clave del archivo>  ·  ej: make visor-tokens P=7M01d0CZPzzJs0iZeKhwvf FORMAT=tailwind"; exit 2; }
	@cd visor/server && go run . tokens '$(P)' --$(or $(FORMAT),css)

visor-components: ## @dia los componentes del sistema de diseño que usa un flujo, con sus variantes y en qué pantallas. P=<clave>
	@test -n "$(P)" || { echo "falta P=<clave del archivo>"; exit 2; }
	@cd visor/server && go run . components '$(P)'

visor-links: ## @dia ¿siguen vivas las pantallas que enlazan las tareas? recorre el tablero y dice, por cada enlace del visor, si la pantalla sigue igual, CAMBIÓ o la BORRARON (por su huella). Sale ≠0 si hay alguno roto. DIR=<carpeta> (default: las tareas)
	@cd visor/server && go run . -links "$(abspath $(or $(DIR),tablero/tasks))"






style-ui: ## @dia verifica teclado, arrastre y persistencia, con datos de prueba, en las apps de cockpit/apps.json con `ui.interaction` (hoy tablero, harness y keyring; las demás no tienen datos de prueba y se nombran al final). Necesita las UIs CORRIENDO. ONLY=<app,…> · LIST=1 dice cuáles mediría y dónde, sin abrir el navegador
	@ONLY="$(ONLY)" node tools/ui-check.mjs $(if $(LIST),--list)

style-minimal: ## @dia «mínimo o nada» en las apps de la base visual (cockpit/apps.json, `ui.base` panels, con URL): ninguna región mide entre 0 y su mínimo, en cuatro anchos de ventana ni con el teclado. Necesita las UIs CORRIENDO; la que no contesta sale SIN VERIFICAR. ONLY=<app,…> · LIST=1 dice cuáles mediría y dónde, sin abrir el navegador
	@$(if $(LIST),,node --test tools/ui/workbench.test.mjs >/dev/null && echo '  ✓  workbench.js: la lógica, sin navegador')
	@ONLY="$(ONLY)" node tools/ui-minimum.mjs $(if $(LIST),--list)

style-components: ## @dia ¿la base pinta lo que dice? dibuja cada componente de tools/ui/spec.json con workbench.css y compara alto, padding, letra, radio e icono contra la especificación. No necesita las herramientas encendidas
	@node tools/ui-spec.mjs

style-guide: ## @dia catálogo interactivo de la UI compartida en http://127.0.0.1:5198
	@python3 -m http.server 5198 --bind 127.0.0.1 --directory tools/ui

style-sync: ## @dia distribuye tools/ui a las apps de la base visual: las de cockpit/apps.json con `ui.base` panels, cada una a su `ui.shared` (dice cuántas)
	@node tools/ui-icons.mjs
	@python3 tools/ui-sync.py

style-icons: ## @dia genera el bloque de iconos de la base desde Lucide (tools/ui/icons.json); CHECK=1 sólo comprueba
	@node tools/ui-icons.mjs $(if $(CHECK),--check,)

style-check: ## @dia ¿las apps de la base visual (cockpit/apps.json, `ui.base` panels; la salida dice cuántas) comparten de verdad UN tema? md5 de los `theme.css`, mezclas `in oklch` (que tiñen de rojo), contraste y variables usadas sin declarar; al final, las que tienen interfaz sin la base (pdf-studio con su Tailwind, office)
	@python3 tools/ui-sync.py --check
	@node tools/ui-icons.mjs --check
	@python3 tools/style.py

style-contrast: ## @dia [THEME=light|dark] [PALETTE=nord|catppuccin|vintage|monokaipro|ristretto] [ONLY=<app> ROUTE=/ruta] mide el contraste de lo que SE PINTA en las apps con interfaz de trabajo de cockpit/apps.json (`ui.base` panels o tailwind, con URL) — lo que `style-check` no puede ver: el color viene de un ancestro y el fondo de otro. Necesita las UIs CORRIENDO. ONLY=<app> · THEME=light|dark fija el tema de las que tienen botón · LIST=1 dice cuáles mediría y dónde, sin abrir el navegador
	@THEME="$(THEME)" PALETTE="$(PALETTE)" ONLY="$(ONLY)" ROUTE="$(ROUTE)" node tools/contrast.mjs $(if $(LIST),--list)

style-theme: ## @dia cambia el tema de TODAS las apps de la base visual (cockpit/apps.json, `ui.base` panels) de un saque: pegás un export de tweakcn en un archivo y esto lo reparte. FROM=<archivo.css> (sin FROM, sólo dice cuál está puesto)
	@python3 tools/style.py --theme $(if $(FROM),$(FROM))




# ── PULSO ────────────────────────────────────────────────────────────────────────────────────────
# Cuándo toqué los repos de la compañía, en tramos de 5'. Alimenta «Mi jornada» del tablero y se
# registra SOLO: es un LaunchAgent, no algo que haya que arrancar cada día.
#
# `pulso` y no `tablero-pulso` por dos razones: es un nombre propio más (como `panel`, que tampoco es
# una carpeta), y los nombres de 23 caracteres desalinean la ayuda de `make`.
.PHONY: sentinel-install sentinel-status sentinel-uninstall chat-install chat-status chat-uninstall
.PHONY: models point news marketplace marketplace-scrape candado candado-qa ariete vault sabueso wally correo correo-install correo-status correo-uninstall tempo tempo-install tempo-test tempo-status tempo-uninstall knowledge-flow knowledge-flow-install knowledge-flow-status knowledge-flow-uninstall wally-install wally-status wally-uninstall jarvis-install jarvis-status jarvis-uninstall
.PHONY: pulse pulse-install pulse-status pulse-uninstall
pulse: ## @dia mi jornada REAL: cuándo toqué los repos de la compañía, en tramos de 5'. DAYS=7
	@cd tablero/server && go run ./cmd/pulse report -days $(or $(DAYS),7)

pulse-install: ## @dia deja el pulso registrando solo (cada 5 min, arranca con la sesión) + siembra el pasado
	@cd tablero && npm run --silent server:build && ../bin/sign server/bin/pulse com.creditop.my-tools.pulso && server/bin/pulse seed && server/bin/pulse install

pulse-status: ## @dia ¿el pulso está vivo? último tick y actividad de hoy
	@cd tablero && server/bin/pulse status

pulse-uninstall: ## @dia saca el agente del pulso (lo ya registrado se queda)
	@cd tablero && server/bin/pulse uninstall

# ── CONTEXTO ─────────────────────────────────────────────────────────────────────────────────────
# ⚠ Acá vivían los 14 comandos del árbol `context/` (align, refs, seal, lint, diff, triar, jev…). Ese
# árbol se apagó el 2026-09-21: el contexto curado es CANON y vive en otro repo (`github/playground/
# tools/canon`), con sus propios comandos —`go run . -ronda`, `-peso`, `-lint`, `-pregunta`—. Lo que
# quedó acá de aquel conjunto es `confluence`. (`repos` también quedó, y se retiró el 2026-09-23:
# generaba el snapshot de la consola de ramas que sólo leía la vista del árbol. Y `entidades`, con
# workers, el 2026-09-24.)
.PHONY: jev-test

jev-test: ## @dia la conexión con la API de Jev, sin uso encima hasta que aterrice uno (connectors/jev): pruebas offline, sin red
	@go test -count=1 ./connectors/jev

# El código del tablero se nombra en inglés (decisión de Miguel del 2026-09-23): identificadores,
# archivos y carpetas; los comentarios siguen en español. La vara del inglés es la stdlib de Go y de
# Python, NO el diccionario del sistema, que deja pasar `aviso` o `leer`. Lo legítimo que la vara no
# conoce va a tablero/tools/naming-allow.txt, con su categoría.
tablero-naming: ## @dia ¿el código de my-tools nombra algo en español? el tablero, lo compartido (connectors, cmd, lib, tools), el harness, el visor y las apps del registro (cockpit/apps.json: cada una dice qué se lee o por qué no). identificadores de Go, Vue/JS y Python, claves JSON, archivos y carpetas, SÓLO de lo que git sigue. Sale 1 si sí. Falla sólo con un nombre NUEVO: los de antes son deuda conocida (tablero/tools/naming-debt.txt). ALL=1 muestra también la deuda · FREEZE=1 la vuelve a congelar (después de renombrar, para que baje) · WORDS=1 lista las palabras desconocidas · UNTRACKED=1 mira también lo nuevo que todavía no agregaste
	@cd tablero/server && go run ./cmd/naming $(if $(WORDS),-words) $(if $(ALL),-all) $(if $(FREEZE),-freeze) $(if $(UNTRACKED),-untracked)

tablero-naming-test: ## @dia pruebas del chequeo de nombres: la vara, las formas derivadas y un nombre español inventado en cada lenguaje
	@cd tablero/server && go test -count=1 ./internal/naming

sentinel: ## @dia abre Sentinel, el vigía de producción (:5210 · API :5211): por entidad, comercio, errores de los logs y la cola, la última hora contra la misma hora de los días comparables (4 semanas guardadas, se pide sólo lo que falta), la curva del día y los despliegues a producción. SÓLO LECTURA (Redash y Loki). ONCE=1 hace una pasada por consola y sale
	@$(if $(ONCE),go run ./sentinel/server -once,cd sentinel && npm run dev)

sentinel-now: ## @dia Sentinel por consola: cómo está producción AHORA (lo que pide atención, lo que seguís, los servicios con su versión). Lee lo guardado, sin la API. JSON=1 para un agente
	@bin/sentinel now $(if $(JSON),--json)

sentinel-day: ## @dia Sentinel por consola: el resumen de un DÍA (cuánto entró contra lo normal, qué se salió y cuándo, despliegues, avisos). DAY=AAAA-MM-DD (hoy por defecto); queda escrito en sentinel/.data/days/. JSON=1
	@bin/sentinel day $(DAY) $(if $(JSON),--json)

sentinel-signal: ## @dia Sentinel por consola: UNA señal hora por hora, hoy contra lo normal (y los errores de una entidad). S='credifamilia' o S=merchant:94. JSON=1
	@bin/sentinel signal $(S) $(if $(JSON),--json)

sentinel-deploy: ## @dia Sentinel por consola: ¿se DAÑÓ algo después de un despliegue a producción? REPO=legacy-backend [VERSION=v0.6.46] [HOURS=2]: las horas de después contra las de antes y contra lo normal de esa franja. JSON=1
	@bin/sentinel deploy $(REPO) $(VERSION) --hours $(or $(HOURS),2) $(if $(JSON),--json)

office: ## @dia abre Office (:5218), la llamada en papel cortado donde se ven las personas y sus agentes, y su editor de personajes (/editor.html). Servidor sin caché
	@python3 office/serve.py $(or $(PORT),5218)

office-character: ## @dia genera un personaje de Office por consola: un JSON con su configuración y sus animaciones, y un SVG animado por gesto (idle, typing, thinking, talking: escucha, teclea, piensa, habla). SPECIES=gato NAME=Miso [OWNER=Miguel] [RANDOM=1 SEED=7] [SET='hat=lana hatColor=#c5381f'] [OUT=dir] [JSON=1]; OPTIONS=1 lista lo que se puede elegir. Queda en office/generated/<nombre>/. Las variables de antes (ESPECIE, NOMBRE, DUENO, AZAR, SEMILLA, SALIDA, OPCIONES) siguen andando
	@node office/cli/character.mjs $(if $(or $(OPTIONS),$(OPCIONES)),--options) $(if $(or $(SPECIES),$(ESPECIE)),--species $(or $(SPECIES),$(ESPECIE))) $(if $(or $(NAME),$(NOMBRE)),--name '$(or $(NAME),$(NOMBRE))') $(if $(or $(OWNER),$(DUENO)),--owner '$(or $(OWNER),$(DUENO))') $(if $(or $(RANDOM),$(AZAR)),--random) $(if $(or $(SEED),$(SEMILLA)),--seed $(or $(SEED),$(SEMILLA))) $(foreach kv,$(SET),--set '$(kv)') $(if $(or $(OUT),$(SALIDA)),--out $(or $(OUT),$(SALIDA))) $(if $(JSON),--json)

office-package: ## @dia arma el paquete para compartir los personajes de Office: office/package/dist/ con office-characters.js (un solo archivo: dibujo, estilo, logo y el componente <office-character>), example.html (armar el tuyo y copiar su JSON) y README.md. DEST=<carpeta> además lo publica ahí (también como office-personajes.js, el nombre de antes); JS=<archivo> deja sólo el JS (el chat: JS=chat/src/characters/office-characters.js). DESTINO= sigue andando
	@node office/package/build.mjs $(if $(or $(DEST),$(DESTINO)),--dest $(or $(DEST),$(DESTINO))) $(if $(JS),--js $(JS))

sentinel-install: ## @dia deja la API de Sentinel corriendo DE FONDO (LaunchAgent: arranca con la sesión, mide aunque Cockpit esté cerrado). Volvé a correrlo después de cambiar su servidor
	@mkdir -p sentinel/bin && go build -o sentinel/bin/sentinel ./sentinel/server && bin/sign sentinel/bin/sentinel com.creditop.my-tools.sentinel && sentinel/bin/sentinel -install

sentinel-status: ## @dia ¿Sentinel corre de fondo, y hasta dónde llegó lo guardado?
	@go run ./sentinel/server -status

sentinel-uninstall: ## @dia saca Sentinel de fondo (lo guardado se queda)
	@go run ./sentinel/server -uninstall

wally-install: ## @dia deja la API de Wally DE FONDO (LaunchAgent): bin/wally y sus agentes andan con Cockpit cerrado o con Wally oculto. Volvé a correrlo después de cambiar su servidor (o bin/cockpit restart wally)
	@mkdir -p wally/bin && go build -o wally/bin/wally-server ./wally/server && bin/sign wally/bin/wally-server com.creditop.my-tools.wally && wally/bin/wally-server -install

wally-status: ## @dia ¿la API de Wally corre de fondo?
	@go run ./wally/server -status

wally-uninstall: ## @dia saca la API de Wally de fondo (lo guardado se queda)
	@go run ./wally/server -uninstall

jarvis-install: ## @dia deja la API de Jarvis DE FONDO (LaunchAgent): bin/jarvis anda con Cockpit cerrado o con Jarvis oculto. Volvé a correrlo después de cambiar su servidor (o bin/cockpit restart jarvis)
	@mkdir -p jarvis/bin && go build -o jarvis/bin/jarvis-server ./jarvis/server && bin/sign jarvis/bin/jarvis-server com.creditop.my-tools.jarvis && jarvis/bin/jarvis-server -install

jarvis-status: ## @dia ¿la API de Jarvis corre de fondo?
	@go run ./jarvis/server -status

jarvis-uninstall: ## @dia saca la API de Jarvis de fondo (las corridas y los flujos se quedan)
	@go run ./jarvis/server -uninstall

models: ## @dia los modelos de IA en la Mac y qué herramienta usa cada uno (bin/models; el registro en models/registry.json). CMD=list|unused|path ARGS='…'
	@bin/models $(or $(CMD),list) $(value ARGS)
point: ## @dia dónde tocar en una captura: IMG=captura.png Q='¿dónde le doy para continuar?' → el punto en píxeles, con Qwen3-VL-4B en la Mac (se levanta y se apaga solo) [JSON=1]
	@test -n "$(IMG)" -a -n "$(Q)" || { echo "faltan IMG= y Q='…'  ·  ej: make point IMG=captura.png Q='el botón de pagar'"; exit 2; }
	@bin/point '$(IMG)' '$(Q)' $(if $(JSON),--json)
news: ## @dia abre News (:5240 · API :5241): lo que pasó en Hugging Face cada semana — lo más innovador, los modelos nuevos por tipo con su ficha documentada, los que siguen subiendo y los papers más votados en español (los textos, con el modelo de fondo). ONCE=1: actualiza la semana de hoy por consola (WEEK=2026-W49: rellena una que ya pasó)
	@$(if $(ONCE),MY_TOOLS_ROOT=$(CURDIR) go run ./news/server -once $(if $(WEEK),-week $(WEEK)),cd news && npm run dev)

marketplace: ## @dia abre Vitrina (:5268 · API :5269), el PROTOTIPO del marketplace por cupo, al revés: la persona escribe sus datos, se la perfila (centrales simuladas), cada entidad le pone un tope y cada producto de cada comercio muestra con qué entidades se puede pagar. Simulado; los datos reales (Pullman y prod) van detrás de «Mostrar datos reales»
	@cd marketplace && npm run dev

marketplace-scrape: ## @dia trae el catálogo de Amoblando Pullman de su tienda (pullman.com.co) para el modo «Reales» de Vitrina: recorre su sitemap de a una página y lee los datos estructurados (JSON-LD) que publica para los buscadores; respeta su robots.txt (~5 min). Escribe marketplace/data/pullman.json
	@go run ./marketplace/scrape -sitemap https://www.pullman.com.co/sitemap.xml -out marketplace/data/pullman.json

candado: ## @dia abre Candado (:5272 · API y LB One simulado :5273 · gateway :5274): el laboratorio del bloqueo de equipos. Simula LB One (la API delante de Trustonic) con estado, corre el merchant-gateways REAL en local contra esa simulación y ensaya el cambio de IMEI paso a paso, con hipótesis sobre lo que Trustonic no documenta y fallas inyectadas. Necesita ministack (:4566) y el clon del gateway. Por consola: bin/candado
	@cd candado && npm run dev

candado-qa: ## @dia el modo QA de Candado: un segundo merchant-gateways (:5276) contra la plataforma de bloqueo REAL, con la llave de la tenant de pruebas del Llavero (anillo trustonic-qa). Candado le pasa consultar, bloquear y desbloquear los teléfonos de pruebas de candado/qa-phones.json, y el cambio de IMEI entre ellos sólo con release en ese archivo: bin/candado qa
	@bin/pg vault run --ring trustonic-qa -- ./candado/gateway-qa.sh

ariete: ## @dia abre Ariete (:5284 · API :5285): el banco de pruebas de seguridad, SÓLO contra el laboratorio local sellado (el sumidero en encierro, el Mimic de la Mac, la base local). Fase 0: el candado en vivo y lo que el sumidero vio salir; las pruebas llegan en la fase 1. Por consola: bin/ariete status
	@cd ariete && npm run dev

bo-local: ## @dia el backoffice de Creditop en tu Mac contra la base local (:5177), con todo lo que pide: Temporal, merchant-api, legacy-backend de main y los mocks del harness. Es lo que usa `bin/bo … --env local`. CMD=up (por defecto) | status | down | logs | update · ARGS='--fetch' (status: cuánto se atrasó de main), '--all' (down: también los mocks), o la pieza de logs
	@bin/bo-local $(or $(CMD),up) $(ARGS)

vault: ## @dia abre el Llavero (:5236 · API :5237): tus llaves en llaveros, cifradas con tu llave personal, con tarjetas, ver, copiar, exportar e importar. Por consola, sin servidor: bin/pg vault
	@cd vault && npm run dev

flow: ## @dia abre Flow (:5252): el simulador de cómo camina una solicitud —comercio, burós, reglas, perfilamiento, listado y lo que pasa después de elegir—, con el riel 4 (originación delegada) aparte. Para entender, no para medir
	@cd flow && npm run dev

sabueso: ## @dia abre Sabueso (:5244 · API :5245): encontrar comercios (y entidades) que no trabajan con Creditop en el registro mercantil abierto, su encaje medido en prod, y llevar la relación con cada uno (etapa, próximo paso, bitácora, a quién se le pasa). Sólo de Miguel
	@cd sabueso && npm run dev

knowledge-flow: ## @dia abre Knowledge (:5232 · API :5233): el vigía de knowledge/. Mira main cada 30 min y, si una fuente cambió, la pone al día SOLO con los diez pasos de knowledge-drift (el modelo de segundo plano lee, verifica, aplica y commitea), como un workflow de GitHub. ONCE=1: una mirada y, si hace falta, una corrida, por consola
	@$(if $(ONCE),MY_TOOLS_ROOT=$(CURDIR) go run ./knowledge-flow/server -once,cd knowledge-flow && npm run dev)

knowledge-flow-install: ## @dia deja Knowledge mirando main DE FONDO (LaunchAgent: corre aunque Cockpit esté cerrado). Volvé a correrlo después de cambiar su servidor
	@mkdir -p knowledge-flow/bin && go build -o knowledge-flow/bin/knowledge-flow ./knowledge-flow/server && bin/sign knowledge-flow/bin/knowledge-flow com.creditop.my-tools.knowledge && MY_TOOLS_ROOT=$(CURDIR) knowledge-flow/bin/knowledge-flow -install

knowledge-flow-status: ## @dia ¿Knowledge corre de fondo?
	@MY_TOOLS_ROOT=$(CURDIR) go run ./knowledge-flow/server -status

knowledge-flow-uninstall: ## @dia saca Knowledge de fondo (las corridas guardadas se quedan)
	@MY_TOOLS_ROOT=$(CURDIR) go run ./knowledge-flow/server -uninstall

wally: ## @dia abre Wally (:5228 · API :5229): un chat con agentes. Contesta CLAUDE por defecto (el Bedrock de Creditop, por el puente de canon); Gemini por la web de AI Studio (en tu Chrome con Jarvis) es opcional. Por consola: bin/wally. Las conversaciones quedan en wally/.data
	@cd wally && npm run dev

correo: ## @dia abre Correo (:5224 · API :5225): los correos de los remitentes que seguís en Gmail (Shopify, VTEX…), con aviso de macOS cuando llega uno nuevo. SÓLO LECTURA (la sesión de `bin/pg gmail login`). ONCE=1 hace una lectura por consola y sale
	@$(if $(ONCE),go run ./correo/server -once,cd correo && npm run dev)

correo-install: ## @dia deja Correo mirando Gmail DE FONDO (LaunchAgent: avisa aunque Cockpit esté cerrado). Volvé a correrlo después de cambiar su servidor
	@mkdir -p correo/bin && go build -o correo/bin/correo ./correo/server && bin/sign correo/bin/correo com.creditop.my-tools.correo && correo/bin/correo -install

correo-status: ## @dia ¿Correo corre de fondo?
	@go run ./correo/server -status

correo-uninstall: ## @dia saca Correo de fondo (lo guardado se queda)
	@go run ./correo/server -uninstall

tempo: ## @dia abre Tempo (:5256 · API :5257): el motor de tiempo de la pantalla de notificaciones (tarea #142). Trae de producción por Redash, SÓLO LECTURA, las solicitudes y ventas cada minuto (y lo del mes cada 10), las guarda EN MEMORIA y avisa por Cockpit cuando se cumple una regla («la primera venta de Finandina»). ONCE=1 hace una pasada por consola y sale. La consola: bin/tempo
	@$(if $(ONCE),go run ./tempo/server -once,cd tempo && npm run dev)

tempo-install: ## @dia deja Tempo DE FONDO (LaunchAgent: lee y avisa aunque Cockpit esté cerrado). Volvé a correrlo después de cambiar su servidor
	@mkdir -p tempo/bin && go build -o tempo/bin/tempo ./tempo/server && bin/sign tempo/bin/tempo com.creditop.my-tools.tempo && tempo/bin/tempo -install

tempo-test: ## @dia las pruebas de Tempo: el servidor (go test) y la TV sin navegador (turnos, propagandas por suceso y por reloj, última hora)
	@go test ./tempo/server && node --test tempo/src/led/tv.test.mjs

tempo-wall: ## @dia la pared LED de Tempo SIN navegador, en la terminal (el mismo dibujo que irá a la Raspberry Pi). CHANNEL=<programa> (por defecto la TV); más opciones: node tempo/wall/render.mjs --help
	@node tempo/wall/render.mjs --channel $(or $(CHANNEL),tv)

tempo-wall-serve: ## @dia dibuja la pared y SIRVE los cuadros por la red, comprimidos (sólo lo que cambió, ~70 kbps), para la Pi. HOST=0.0.0.0 la abre a la red de la oficina; PORT (5258), CHANNEL
	@node tempo/wall/render.mjs --out serve --channel $(or $(CHANNEL),tv) --host $(or $(HOST),127.0.0.1) --port $(or $(PORT),5258)

tempo-wall-receive: ## @dia recibe la pared servida y la muestra en la terminal (lo mismo que corre la Pi). FROM=host:puerto (127.0.0.1:5258)
	@node tempo/wall/receive.mjs --from $(or $(FROM),127.0.0.1:5258)

tempo-pi: ## @dia el programa de la Raspberry Pi (C++, tempo/pi) compilado en la Mac y recibiendo la pared servida en la terminal. FROM=host:puerto (127.0.0.1:5258), OUT=term|png|none
	@$(MAKE) -s -C tempo/pi test && tempo/pi/build/wall-pi-test --from $(or $(FROM),127.0.0.1:5258) --out $(or $(OUT),term) $(if $(wildcard tempo/.data/wall-token),--token-file tempo/.data/wall-token) $(if $(MIRROR),--mirror $(MIRROR))

tempo-wall-cert: ## @dia el certificado de la pared (mTLS) para el puerto 8443 del balanceador: la autoridad (ca.pem va al PR de infra; ca.key no sale de la Mac) y el certificado de la Raspberry, en tempo/.data/wall-certs. NAME=pared-oficina
	@tempo/pi/cert.sh $(if $(NAME),--name $(NAME))

tempo-wall-token: ## @dia la clave de la pared (tempo/.data/wall-token): la arma si no está y dice cómo llevarla a la Pi. Sin clave, la pared servida no se abre a la red
	@f=tempo/.data/wall-token; mkdir -p tempo/.data; \
	if [ -s $$f ]; then echo "la clave ya está en $$f (no se muestra)"; \
	else (umask 077; openssl rand -hex 24 > $$f) && echo "clave nueva en $$f (sólo para vos; no se muestra)"; fi; \
	echo "a la Pi:  scp $$f <usuario>@<ip de la pi>:  y allá  sudo ./install.sh --from <esta ip>:5258 --token-file wall-token"; \
	echo "⚠ la pared servida que ya corre la toma al reiniciarse (bin/cockpit restart tempo --wait)"

tempo-pi-arm: ## @dia compila el programa de la Pi como en la Pi (Debian ARM en Docker, con la librería real de los paneles): prueba que compila, no prende nada
	@$(MAKE) -s -C tempo/pi arm

tempo-status: ## @dia ¿Tempo corre de fondo?
	@go run ./tempo/server -status

tempo-uninstall: ## @dia saca Tempo de fondo (las reglas se quedan)
	@go run ./tempo/server -uninstall

ui-shot: ## @dia ¿cómo se VE esta interfaz? una captura de una app de my-tools en un Chromium sin ventana, más los errores de consola y los pedidos fallidos (lo que el navegador de la sesión no muestra con el pane oculto). APP=<id o carpeta de cockpit/apps.json: tablero|harness|chat|designer|…> [ROUTE='#/…' o '/…'] [CLICK='selector;;otro'] [WAIT_FOR=selector] [SELECTOR=sólo ese elemento] [WIDTH=1440] [HEIGHT=900] [SCALE=1|2|3] [THEME=dark|light] [PALETTE=nord|catppuccin|vintage|monokaipro|ristretto] [FULL=1] [OUT=archivo.png] · URL=http://… otra página · COCKPIT=1 la ventana de Cockpit tal como la ve Miguel. No levanta servidores
	@node tools/ui-shot/main.mjs

tablero-ui-offline: ## @dia prueba la interfaz del tablero SIN servidores: compila, sirve el dist/ desde disco y simula la API en Chromium. No toca datos
	@cd tablero && npx vite build --logLevel error && node tools/ui-offline.mjs



# jarvis: Chromium por playwright-go (o tu Chrome, con la extensión Jarvis); el perfil (la sesión) de cada sitio vive en jarvis/.data.
.PHONY: jarvis
jarvis: ## @dia abre Jarvis (:5202 · API :5203): manejar herramientas complejas (VTEX, admins) en TU Chrome con la extensión Jarvis (jarvis/extension). Le decís qué querés hacer y Claude lo hace (sólo frena antes de algo irreversible) o te enseña paso a paso; queda como flujo JSON en jarvis/flows y como video. Levanta también las apps locales de práctica (jarvis/apps). Por consola: bin/jarvis
	@cd jarvis && npm run dev
.PHONY: jarvis-recipe
jarvis-recipe: ## @dia ⚠ ESCRIBE: corre una RECETA de Jarvis, una tarea completa de una herramienta (VTEX, …) con parámetros, por su API cuando la tiene. Las recetas viven en jarvis/recipes/<app>/ y su catálogo en jarvis/recipes/README.md. APP=vtex RECIPE=create-product ARGS='--nombre "Casco urbano" --precio 350000 --stock 20' [JSON=1]
	@test -n "$(APP)" -a -n "$(RECIPE)" || { echo "  ✗ APP=<app> RECIPE=<receta> (ver jarvis/recipes/README.md)"; exit 2; }
	@test -f jarvis/recipes/$(APP)/$(call jarvis_recipe,$(RECIPE)).ts || { echo "  ✗ no existe jarvis/recipes/$(APP)/$(call jarvis_recipe,$(RECIPE)).ts"; exit 2; }
	@node jarvis/recipes/$(APP)/$(call jarvis_recipe,$(RECIPE)).ts $(ARGS) $(if $(JSON),--json)

.PHONY: jarvis-recipe-from
jarvis-recipe-from: ## @dia escribe el ESQUELETO de una receta de Jarvis a partir de un FLUJO (el registro de un día → cómo se hace siempre): cada paso con su localizador, lo escrito como parámetros. Si ya hay una receta de ese flujo, la actualiza (NEW=1: otra aparte). FLOW=jarvis/flows/<sitio>/<id>.json APP=<herramienta> [NAME=<receta>] [FORCE=1] [NEW=1]
	@node jarvis/recipes/from-flow.ts --flow "$(FLOW)" --app "$(APP)" $(if $(NAME),--name "$(NAME)") $(if $(FORCE),--force) $(if $(NEW),--new)

.PHONY: jarvis-recipe-api
jarvis-recipe-api: ## @dia escribe una RECETA POR API a partir de un FLUJO y de la red de su corrida: repite con tu sesión los pedidos que hizo la página, sin clics, con los datos del flujo como parámetros y los ids que devuelve un pedido encadenados al siguiente (si el flujo no hizo pedidos que escriben, lo dice). VERIFY=1 la corre una vez (ESCRIBE) y la compara con la grabación. Si ya hay una receta de ese flujo, la actualiza (NEW=1: otra aparte). FLOW=jarvis/flows/<sitio>/<id>.json APP=<herramienta> [NAME=<receta>] [FORCE=1] [VERIFY=1] [NEW=1]
	@node jarvis/recipes/api-from-flow.ts --flow "$(FLOW)" --app "$(APP)" $(if $(NAME),--name "$(NAME)") $(if $(FORCE),--force) $(if $(VERIFY),--verify) $(if $(NEW),--new)

# Los nombres de las recetas de antes del 2026-11-07 (en castellano) siguen andando: las tareas guardan el comando.
JARVIS_OLD_RECIPES := crear-producto:create-product crear-producto-pantalla:create-product-screen coleccion:collection \
  coleccion-pantalla:collection-screen sinonimo:synonym sinonimo-pantalla:synonym-screen cupon:coupon cupon-pantalla:coupon-screen \
  pedido:order pago-creditop:creditop-payment compra-con-descuento:discount-purchase
jarvis_recipe = $(or $(word 2,$(subst :, ,$(filter $(1):%,$(JARVIS_OLD_RECIPES)))),$(1))

.PHONY: jarvis-map
jarvis-map: ## @dia el MAPA de una herramienta (jarvis/maps/<app>/map.json): sus pantallas y sus elementos con el localizador que Jarvis verificó. A=show (default) · A=verify abre cada pantalla en la sesión de Jarvis y dice qué elemento ya no está (sale 1) · A=save SCREEN=<nombre> [FRAME='#iframe'|NO_FRAME=1] guarda la pestaña de Jarvis tal como está. APP=vtex [SESSION=N]
	@test -n "$(APP)" || { echo "  ✗ APP=<app> (vtex, …)"; exit 2; }
	@JARVIS_SESSION=$(or $(SESSION),$(SESSION)) node jarvis/dev/map.ts $(or $(A),show) $(APP) $(SCREEN) $(if $(FRAME),--frame '$(FRAME)') $(if $(NO_FRAME),--no-frame)

.PHONY: jarvis-walk
jarvis-walk: ## @dia ⚠ ESCRIBE (en TARGET): cualquier caso del caminador del harness, pero en TU Chrome por Jarvis (el motor de navegador maneja una pestaña del grupo «Jarvis»). Por defecto en LOCAL, con la identidad a mano y el buró dictado al mock: sin qa ni copias de comercios. Es `harness-walk-wizard ENGINE=browser` con JARVIS_CHROME=1, así que acepta sus mismas variables. Medido el 2026-11-07: CrediPullman por la tienda en local, 10 pantallas hasta el 11. CASES='#13874eb6:77' [TARGET=local] [FLOW=ecommerce|self-service|merchant] [CLOSE=1] [MANUAL=1 por defecto] [LAMBDA=1 por defecto en local] [HANDS=1 el motor rellena y marca cada botón: lo tocás vos, hasta una hora] [SLOW=<ms> una pausa antes de cada acción, para verlo paso a paso] [AMOUNT=…] [FLOW=merchant ADVISOR=c<hash>-fake@creditop.com el canal de asesor con la sesión de prueba del comercio (bin/pg advisor status la lista): el asesor en una pestaña y, al elegir una CreditopX, el cliente sigue en otra]
jarvis-walk:
	@test -n "$(CASES)" || { echo "  ✗ CASES='#hash:entidad' (como en harness-walk-wizard)"; exit 2; }
	@curl -s http://127.0.0.1:5203/api/chrome | grep -q '"connected":true' || { echo "  ✗ Jarvis no está conectado en Chrome (make jarvis y la extensión cargada)"; exit 2; }
	@curl -s http://127.0.0.1:5203/api/chrome | grep -q '"driving":false' || { echo "  ✗ hay una sesión de Jarvis manejando Chrome: cerrala (bin/jarvis close) antes"; exit 2; }
	@$(if $(ADVISOR),E2E_ADVISOR_ACCOUNT=$(ADVISOR)) JARVIS_CHROME=1 JARVIS_HANDS=$(HANDS) JARVIS_SLOW=$(SLOW) $(MAKE) --no-print-directory harness-walk-wizard ENGINE=browser TARGET=$(or $(TARGET),local) CASES='$(CASES)' FLOW=$(FLOW) CLOSE=$(or $(CLOSE),1) MANUAL=$(or $(MANUAL),1) LAMBDA=$(or $(LAMBDA),$(if $(filter local,$(or $(TARGET),local)),1,)) AMOUNT=$(AMOUNT) $(if $(MANOS),TIMEOUT=3600)

.PHONY: jarvis-vtex-purchase
jarvis-vtex-purchase: ## @dia ⚠ ESCRIBE (qa): una compra VTEX ENTERA en TU Chrome, sola y a la velocidad del harness: es `harness-vtex CASES=rotativo` (comprador sintético con sus centrales dictadas, la tienda apuntada a la copia de Mario mientras dura y devuelta sola, el pedido por API, el wizard hasta el crédito con la identidad aprobada a mano en qa, VTEX aprobado) con el motor de navegador del caminador manejando una pestaña de tu Chrome por Jarvis (JARVIS_CHROME=1). Necesita la extensión Jarvis conectada y ninguna otra sesión de Jarvis en Chrome. Lanzarlo ES el OK. Medido el 2026-11-07: 2 min 44 s, solicitud en 11 y VTEX Approved. TARGET=qa [HANDS=1 el motor rellena todo y marca cada botón en violeta: lo tocás vos] [VERBOSE=1 el detalle del caminador]
	@test "$(TARGET)" = qa || { echo "  ✗ TARGET=qa (corre sólo contra qa)"; exit 2; }
	@curl -s http://127.0.0.1:5203/api/chrome | grep -q '"connected":true' || { echo "  ✗ Jarvis no está conectado en Chrome (make jarvis y la extensión cargada)"; exit 2; }
	@curl -s http://127.0.0.1:5203/api/chrome | grep -q '"driving":false' || { echo "  ✗ hay una sesión de Jarvis manejando Chrome: cerrala (bin/jarvis close) antes"; exit 2; }
	@cd harness && JARVIS_CHROME=1 JARVIS_HANDS=$(HANDS) E2E_TARGET=qa VERBOSE=$(VERBOSE) node dev/vtex-run.ts --cases rotativo

# radar: cómo se usan DE VERDAD las herramientas, leído de las transcripciones de Claude Code de este
# repo (my-tools). Sin modelo y sin copias: todo sale de las transcripciones, este Makefile (con sus alias) y
# su historia en git. Guarda un índice en radar/.cache (una transcripción se relee sólo si cambió).
RADAR = go run ./radar/server $(if $(DAYS),-days $(DAYS),) $(if $(JSON),-json,)
.PHONY: radar-usage radar-friction radar-drift radar-session
radar-usage: ## @dia ¿qué herramientas se usan de verdad? targets, skills, subagentes y conectores, del último mes. DAYS=30 · JSON=1
	@$(RADAR) -view usage
radar-friction: ## @dia ¿qué pidió aprobación y no la tuvo, qué rechazó Miguel, qué frenó un hook, qué falló? DAYS=30 · JSON=1
	@$(RADAR) -view friction
radar-drift: ## @dia ¿qué se sigue usando después de borrado, qué nombres viejos siguen vivos, qué nadie usa? (con fechas) DAYS=30 · JSON=1
	@$(RADAR) -view drift
radar-session: ## @dia el recorrido de UNA sesión: cada herramienta, en orden, con cómo terminó. SESSION=<id o su comienzo> (sin él, la última)
	@$(RADAR) -view session $(if $(SESSION),-session $(SESSION),)


# ── PRUEBAS (harness) ────────────────────────────────────────────────────────────────────────────
# ── los nombres VIEJOS (en español) del harness: siguen andando, y avisan ─────────────────────────
# Los targets, sus variables y los flags de los scripts pasaron a inglés el 2026-09-25. Los viejos NO se
# borran: las tareas del tablero guardan el comando EXACTO de cada medición —es lo que permite volver a
# correrla y desmentirla—, y sin el nombre viejo cada una quedaría sin forma de repetirse. Una variable
# vieja llena la nueva; un target viejo corre el nuevo. Ninguno aparece en el catálogo.
# `SOLO` y `DIAS` no están acá: desde el 2026-11-18 los traduce para todo my-tools `MYTOOLS_OLD_VARS`, al final
# (`ONLY` y `DAYS`). Los flags viejos de los scripts los traduce `harness/pkg/cli-aliases.ts`.
HARNESS_OLD_VARS := CASOS:CASES CERRAR:CLOSE COMERCIO:MERCHANT ENTIDAD:LENDER CODIGO:CODE MONTO:AMOUNT CUOTA:DOWN_PAYMENT PAGO:PAYMENT PLAZO:INSTALLMENTS MOTOR:ENGINE PAR:PARALLEL GRUPO:GROUP FOTO:SNAPSHOT CONTRA:COMPARE DESDE:SINCE PANTALLAS:SCREENS NIEGA:DENY INICIAL:DOWN_PAYMENT BONO:BONUS FILTRO:FILTER SEGUIR:FOLLOW SIN_ENDPOINTS:NO_ENDPOINTS RECETA:RECIPE PANTALLA:SCREEN MARCO:FRAME SIN_MARCO:NO_FRAME MANOS:HANDS USUARIO:USER_ID LOTE:BATCH
define harness_old_var
ifneq ($$(origin $(1)),undefined)
$(2) ?= $$($(1))
$$(shell printf '  ⚠ %s= se llama %s= (el nombre viejo sigue andando)\n' $(1) $(2) >&2)
endif
endef
$(foreach p,$(HARNESS_OLD_VARS),$(eval $(call harness_old_var,$(word 1,$(subst :, ,$(p))),$(word 2,$(subst :, ,$(p))))))

HARNESS_OLD_TARGETS := \
  harness-codigo-qa:harness-qa-code \
  harness-centrales:harness-bureaus \
  harness-codigo-prueba:harness-code-redeem \
  harness-codigo:harness-code \
  harness-admin-ciudades:harness-admin-cities \
  harness-pais-comercio:harness-merchant-country-fix \
  harness-telefono-duplicado:harness-duplicate-phone \
  harness-pais-usuario:harness-user-country \
  harness-comercio-pais:harness-merchant-api-country \
  harness-volver-a-entrar:harness-reentry \
  harness-dni-choca:harness-dni-clash \
  harness-suite-paises:harness-suite-countries \
  harness-ambiente:harness-environment \
  harness-restauracion:harness-restore \
  harness-listado:harness-listing \
  harness-caso:harness-case \
  harness-caminar:harness-walk-wizard \
  harness-sesion:harness-session \
  harness-posthog-errores:harness-posthog-errors \
  harness-comercio:harness-merchant \
  harness-bcp-volver:harness-bcp-return \
  harness-pantallas:harness-screens \
  harness-paises:harness-countries \
  harness-plan:harness-run \
  jarvis-receta:jarvis-recipe \
  jarvis-mapa:jarvis-map \
  jarvis-caminar:jarvis-walk \
  jarvis-compra-vtex:jarvis-vtex-purchase
define harness_old_target
.PHONY: $(1)
$(1):
	@echo "  ⚠ make $(1) se llama make $(2) (el nombre viejo sigue andando)" >&2
	@$$(MAKE) --no-print-directory $(2)
endef
$(foreach p,$(HARNESS_OLD_TARGETS),$(eval $(call harness_old_target,$(word 1,$(subst :, ,$(p))),$(word 2,$(subst :, ,$(p))))))

.PHONY: harness-bureaus-set harness-bureaus-show harness-bureaus-reset harness-wompi harness-restore harness-ecommerce harness-contract harness-sandbox harness-walk harness-qr harness-mocks harness-bureaus harness-rto harness-peru harness-merchant harness-forms-g2 harness-bcp-return tests-cosigner harness-listing harness-journey harness-case harness-check support-qa
harness-contract: ## @har ¿el mock de Bancolombia cumple los esquemas zod del front? (sin browser ni BD)
	@cd harness && npm run --silent contrato:bancolombia

harness-sandbox: ## @har ¿el BANCO DE VERDAD acepta lo que mandamos? pega contra el gateway real. GROUP=A|B|C|D|E [TARGET=dev la base de la que LEE la credencial del banco; default dev, explícito: el harness ya no cae a dev solo]
	@cd harness && E2E_TARGET=$(or $(TARGET),dev) node dev/sandbox-bancolombia.ts $(if $(GROUP),--group $(GROUP)) $(if $(CRED),--cred $(CRED))

harness-walk: ## @har recorre las pantallas del canal QR clickeando. PRODUCT=bnpl|consumo
	@cd harness && E2E_TARGET=local node dev/walk-qr.ts --product $(or $(PRODUCT),bnpl)

harness-qr: ## @har el canal QR por API, sin browser: ¿cierra en estado 25 con código? PRODUCT=bnpl|consumo
	@cd harness && E2E_TARGET=local node dev/qr-corbeta.ts --product $(or $(PRODUCT),bnpl)

harness-bureaus: ## @har ya no levanta nada: el mock local de centrales (:8105) se borró el 2026-12-17 y las contesta Mimic (https://mimic.creditop.com). Dice a dónde ir
	@echo "  las centrales las contesta Mimic (https://mimic.creditop.com, pide la VPN), también en local:"; \
	 echo "    make harness-mimic            ¿el backend local le pregunta a Mimic? (USE=deployed lo alinea)"; \
	 echo "    make harness-bureaus-set DOC=…   qué contesta cada central para una cédula"; exit 2

harness-bureaus-set: ## @har ⚠ qué contesta cada BURÓ para la cédula de una prueba (se le dicta a Mimic, https://mimic.creditop.com; lo dictado vale en todos los ambientes). Lo no dicho queda POR DEFECTO. DOC=<cédula> SET='agildata=fail mareigua.income=3800000 experian.score=580' (estados ok|empty|fail) · CATEGORY='CrediPullman:Segunda oportunidad' (busca con el simulador del backend los valores que caen en esa categoría) · JSON=1. Sin DOC: la ayuda y los valores por defecto
	@cd harness && node bin/bureaus.ts $(if $(DOC),set "$(DOC)" $(SET) $(if $(CATEGORY),"category=$(CATEGORY)",),) $(if $(JSON),--json,)

harness-bureaus-show: ## @har qué contesta HOY cada buró para una cédula, leído de Mimic. DOC=<cédula> · JSON=1
	@cd harness && node bin/bureaus.ts show "$(DOC)" $(if $(JSON),--json,)

harness-bureaus-reset: ## @har ⚠ todos los burós responden con los valores por defecto para esa cédula. DOC=<cédula>
	@cd harness && node bin/bureaus.ts reset "$(DOC)" $(if $(JSON),--json,)

harness-mocks: ## @har levanta los mocks del canal QR (Bancolombia :8104 + Corbeta :8103)
	@cd harness && bin/mock-bancolombia start && bin/mock-corbeta start

harness-queue: ## @har la COLA REAL del backend local (Redis + worker) para el cobro viejo de la cuota inicial: con `sync` se consulta a sí mismo sin fin y da 500. El panel la prende sola con un comercio con `initial_fee` y la apaga al cerrarse. A=on|off|status (por defecto status)
	@cd harness && bin/queue-local $(or $(A),status)

harness-payment-link: ## @har ⚠ ESCRIBE: crea un pedido como lo hará la API payment-link (la tienda pide la URL; Creditop guarda el pedido) y devuelve la URL con ?ref=. TARGET=local (obligatorio) [HASH=c390eed9] [NO_ACCEPTANCE=1 → pide el código] [NO_EXPEDITION=1 → formulario] [EXPIRED=1 → pide el código] [PHONE=… fuera de local, uno de qa_otp_bypass_phones] [JSON=1]
	@test -n "$(TARGET)" || { echo "falta TARGET=local: escribe en la base"; exit 2; }
	@cd harness && E2E_TARGET=$(TARGET) node dev/payment-link.ts $(if $(HASH),--hash $(HASH)) $(if $(NO_ACCEPTANCE),--sin-aceptacion) $(if $(NO_EXPEDITION),--sin-expedicion) $(if $(EXPIRED),--vencida) $(if $(PHONE),--phone $(PHONE)) $(if $(JSON),--json)

harness-store: ## @har ⚠ ESCRIBE en local (o en qa por su API): tienda demo que hace de VTEX o Shopify — paga, recibe el aviso y, con VTEX, cobra (settle) con el conector real — contra payment-link (mock del contrato en :8113, o la API de verdad) → http://localhost:8113/. A=start|stop|restart|status|logs · PAYMENT_LINK_URL=… PAYMENT_LINK_TOKEN=… · modo qa: STORE_BRANCHES=<json privado con hash y token> MOCK_PAYMENT_LINK_PUBLIC=https://<túnel a :8113> y el conector con CREDITOP_API_URL=https://api.dev.creditop.com/legacy-api
	@cd harness && $(if $(PAYMENT_LINK_URL),PAYMENT_LINK_URL=$(PAYMENT_LINK_URL)) $(if $(PAYMENT_LINK_TOKEN),PAYMENT_LINK_TOKEN=$(PAYMENT_LINK_TOKEN)) bin/mock-payment-link $(or $(A),start)

harness-wompi: ## @har levanta el mock LOCAL de Wompi (:8112) — la pasarela de la cuota inicial: el backend le pregunta el estado del pago y el caminador «paga» ahí. Pide WOMPI_HOST=http://host.docker.internal:8112/v1 en el .env del backend (y `php artisan config:clear`)
	@cd harness && node mock-wompi/server.mjs

harness-codes: ## @har levanta el mock LOCAL del servicio de códigos (:8111) — el que resuelve el código que el cliente trae de la app. Pide CODE_GENERATION_SERVICE_BASE_URL=http://host.docker.internal:8111 en el .env del backend
	@cd harness && node mock-codes/server.mjs

harness-code: ## @har siembra un código de preaprobado para probar la pantalla del asesor en local (pide `harness-codes` arriba). MERCHANT=<hash|slug> [CODE=<AA0000> sin él se inventa uno] [LENDER=<lender_id>]
	@test -n "$(MERCHANT)" || { echo "falta MERCHANT=<hash de sucursal o slug de .flows.json>"; exit 2; }
	@cd harness && bin/seed-code "$(MERCHANT)" "$(CODE)" "$(LENDER)"

harness-qa-code: ## @har genera un código de preaprobado REAL en qa (el que emitiría la app) para probar el canje en la pantalla del asesor. Pide la VPN de dev. [MERCHANT=<hash> default Pullman ec977139] [LENDER=<lender_id>] [USER_ID=<user_id> default un cliente sintético] [BATCH=<n>]
	@cd harness && MERCHANT="$(MERCHANT)" LENDER="$(LENDER)" USER_ID="$(USER_ID)" BATCH="$(BATCH)" node dev/qa-code.ts
# BATCH=10 genera 10 por comercio de Colombia (los que tienen asesores en qa) y deja harness/.runs/qa-codes.json
# para cargar la lista de QA. Vencen a fin de mes: se corre de nuevo cada mes.

harness-code-redeem: ## @har redime un código sembrado desde la UI del asesor y comprueba que sólo quede su entidad. HASH=<sucursal> CODE=<4 dígitos> LENDER='<nombre>'
	@test -n "$(HASH)" || { echo "uso: make harness-code-redeem HASH=<hash> CODE=<4 dígitos> LENDER='<nombre>'"; exit 2; }
	@test -n "$(CODE)" || { echo "uso: make harness-code-redeem HASH=<hash> CODE=<4 dígitos> LENDER='<nombre>'"; exit 2; }
	@test -n "$(LENDER)" || { echo "uso: make harness-code-redeem HASH=<hash> CODE=<4 dígitos> LENDER='<nombre>'"; exit 2; }
	@cd harness && E2E_AUTORELLENO=0 E2E_CLIENT_CODE_HASH="$(HASH)" E2E_CLIENT_CODE="$(CODE)" E2E_CLIENT_CODE_LENDER="$(LENDER)" npx playwright test channel/client-code.spec.ts --project=chromium

harness-admin-cities: ## @har ¿el selector de ciudad del admin filtra por país? Pide `harness/.admin.json` + el admin en :8000
	@cd harness && E2E_TARGET=local npx playwright test dev/admin-cities.spec.ts --reporter=list

harness-merchant-country-fix: ## @har ¿el país de un comercio se puede corregir hasta la primera SOLICITUD? Pide `harness/.admin.json` + el admin en :8000
	@cd harness && E2E_TARGET=local npx playwright test dev/admin-merchant-country.spec.ts --reporter=list

harness-recipe: ## @har RECETAS DE CÓDIGO: corre PHP adentro de la app LOCAL (sus clases, sus modelos, su base) y devuelve lo que da, sin armar un flujo. Sin NAME, la lista. NAME=<receta> [ARGS='--param valor'] · CODE='return …;' [REPO=legacy-application] · [JSON=1] [BLOCK=<tarea>]. Sólo local: no corre si la app apunta a otra base
	@test -z "$(TARGET)" -o "$(TARGET)" = local || { echo "las recetas corren sólo en local (TARGET=local)"; exit 2; }
	@cd harness && node dev/recipe.ts $(if $(NAME),$(NAME)) $(value ARGS) $(if $(CODE),--code '$(subst ','"'"',$(value CODE))') $(if $(REPO),--repo $(REPO)) $(if $(JSON),--json)

harness-backoffice: ## @har RECETAS DE BACKOFFICE: hace algo en el backoffice LOCAL (:5175) como una persona, desde una receta JSON (harness/backoffice/*.json: device-swap, device-check, device-retry-release), con Chromium sin ventana y una captura por paso. Sin RECIPE, la lista con sus parámetros. RECIPE=<clave> P='--search 468525 --imei <15>' [INSPECT=1 hasta antes de escribir] [YES=1 ⚠ una receta que escribe sólo corre con esto] [JSON=1]. En el panel: la vista «Backoffice» de la barra
	@cd harness && E2E_TARGET=local node dev/backoffice.ts $(RECIPE) $(value P) $(if $(INSPECT),--inspect) $(if $(YES),--yes) $(if $(JSON),--json)

harness-duplicate-phone: ## @har ¿dos altas del MISMO teléfono (una con indicativo y otra sin) crean dos usuarios? Escribe en LOCAL y limpia
	@cd harness && node dev/recipe.ts duplicate-phone

harness-user-country: ## @har ¿el usuario temporal nace con el país del COMERCIO o nace afgano? Los dos caminos de alta. Escribe en LOCAL y limpia
	@cd harness && node dev/recipe.ts user-country

harness-merchant-api-country: ## @har ¿el POST de comercios de la API exige país y lo guarda, o el comercio nace afgano? Escribe en LOCAL y limpia
	@cd harness && node dev/recipe.ts merchant-api-country

harness-reentry: ## @har el cliente llega a /lenders, se sale y vuelve con el MISMO número: ¿retoma o le nace otro usuario? Escribe en LOCAL y limpia
	@cd harness && node dev/recipe.ts reentry

harness-dni-clash: ## @har ¿un DNI peruano se puede registrar si el número ya existe como cédula colombiana? Muestra las 3 guardas. LOCAL
	@cd harness && node dev/recipe.ts dni-clash

harness-suite-countries: ## @har ¿el cliente nace con el país de su comercio, su documento y su celular? La suite de internacionalización, contra la base. [PARALLEL=1]
	@cd harness && node dev/case.ts --suite suites/paises.json $(if $(PARALLEL),--parallel)

harness-ecommerce: ## @har EL CANAL ECOMMERCE de punta a punta: ¿el carrito de la tienda entra, el comercio queda atado al crédito y sus datos llegan al formulario? [SUITE=suites/ecommerce.json] [MERCHANT=amoblar] [TEL=<uno de qa_otp_bypass_phones> — obligatorio contra un ambiente desplegado: el OTP sólo es predecible para los teléfonos de esa lista]
	@cd harness && node dev/ecommerce.ts $(if $(SUITE),--suite '$(patsubst harness/%,%,$(SUITE))',--suite suites/ecommerce.json) $(if $(MERCHANT),--merchant $(MERCHANT)) $(if $(TEL),--tel $(TEL))

harness-vtex: ## @har LA TIENDA VTEX DE VERDAD, sin nadie en el checkout: compra en la tienda de pruebas con Creditop por API, entra al wizard de qa por el ?ref= del checkout, le da el desenlace (simulador o cancelación desde la tienda) y comprueba en qué quedó VTEX, cuánto tardó el authorize y con qué versión del conector. ESCRIBE pedidos en VTEX y en qa. TARGET=qa [CASES=aprobada,negada,cancelada,tienda-cancela,rotativo — rotativo sólo si se pide: cierra de verdad con el CreditopX rotativo de la copia de Mario, sin simulador, apuntando la condición de pago a su afiliación mientras dura (~3 min)] [JSON=1] [VERBOSE=1 la salida del caminador]
	@cd harness && E2E_TARGET=$(harness_target) JSON=$(JSON) VERBOSE=$(VERBOSE) node dev/vtex-run.ts $(if $(CASES),--cases '$(CASES)') $(if $(BRANCH),--branch $(BRANCH))

harness-auto-onboarding: ## @har ¿UN PEDIDO COMPLETO SALTA EL SMS Y EL FORMULARIO? Crea pedidos por la API de payment-link con el token de la sucursal y abre la URL como teléfono: «con» (celular, documento, nombres, correo, fechas y las dos aceptaciones) tiene que ir a validar y al listado sin pedir celular, código ni formulario y sin OTP; «sin» (sin aceptaciones) tiene que pedir el celular. La sucursal tiene que estar en auto_onboarding_allied_branches (harness-setting). Fotos en harness/.runs/auto-onboarding-*. ESCRIBE pedidos, clientes y solicitudes. TARGET=local|qa [BRANCH=<hash>, por defecto la de la última copia de comercio del ambiente] [AMOUNT=500000] [CASES=con,sin]
	@test -n "$(TARGET)" || { echo "  ✗ TARGET es obligatorio: escribe"; exit 2; }
	@cd harness && E2E_TARGET=$(TARGET) node dev/auto-onboarding-link.ts $(if $(BRANCH),--branch $(BRANCH)) $(if $(AMOUNT),--amount $(AMOUNT)) $(if $(CASES),--cases $(CASES))

harness-revolving: ## @har EL CREDITOPX ROTATIVO DE PUNTA A PUNTA, con la copia de Mario Hernández (comercio slug mario-hernadez, entidad 200; se trae de prod con dev/copy-creditopx.ts): dos compras por tienda que cierran por el wizard en navegador hasta loan-approved, una BAJO y otra SOBRE la mitad del cupo (1.500.000). La de arriba es la que fallaba con 403 de cuota inicial (legacy-backend#1881). Identidad a mano (la entidad valida con ADO). Sale 1 si alguna no llega al final. TARGET=local|qa [BELOW=500000] [ABOVE=1000000]
	@test -n "$(TARGET)" || { echo "  ✗ TARGET es obligatorio: escribe"; exit 2; }
	@ok=0; for a in $(or $(BELOW),500000) $(or $(ABOVE),1000000); do \
	  echo "\n  ── rotativo · compra de $$a ──"; \
	  $(MAKE) -s harness-walk-wizard TARGET=$(TARGET) CASES='mario-hernadez:200' FLOW=ecommerce CLOSE=1 MANUAL=1 LAMBDA=1 ENGINE=browser AMOUNT=$$a || ok=1; \
	done; exit $$ok

harness-environment: ## @har ¿la config del target es coherente? [TARGET=local|dev|qa|staging; sin él, local] [JSON=1] [LIVE=1 consulta API, wizard, MySQL y puertos de mocks; sólo lectura] [MOCKS=bureaus,pdf-mapper exige esos mocks, sólo local] [TIMEOUT_MS=5000 por sonda; máximo 60000]
	@cd harness && node bin/preflight.ts $(if $(TARGET),$(TARGET)) $(if $(JSON),--json) $(if $(LIVE),--live) $(if $(MOCKS),--mocks '$(MOCKS)') $(if $(TIMEOUT_MS),--timeout-ms '$(TIMEOUT_MS)')

harness-table-restore: ## @har ⚠ RECREA en la base compartida una tabla que sus migraciones dan por creada y no existe (p. ej. netco_signing_documents en dev/qa, 2026-10-15), con el DDL de la base local y sólo si es idéntico al de producción (VPN de prod). Sin APPLY=1 sólo muestra; con APPLY=1 pide I_KNOW_THIS_TOUCHES_SHARED_DEV exportado a mano. TABLE=<tabla> TARGET=qa|dev|staging [APPLY=1]
	@cd harness && E2E_TARGET=$(or $(TARGET),qa) node dev/table-restore.ts --table '$(TABLE)' $(if $(APPLY),--apply)

harness-env-drift: ## @har ¿el ambiente remoto está al día con su rama? migraciones de la rama desplegada sin correr en la base compartida y rutas que el backend le pide al lambda de centrales y el lambda no tiene (404). Sólo lectura. TARGET=qa|dev|staging [JSON=1]. Sale 1 si hay desfase
	@cd harness && E2E_TARGET=$(or $(TARGET),qa) node bin/env-drift.ts $(if $(JSON),--json)

harness-restore: ## @har ¿la base de dev/QA sigue teniendo lo que NUESTRAS TAREAS necesitan (ecommerce, Alta, códigos)? solo lectura. SNAPSHOT=1 la guarda en harness/.runs/ ANTES de una restauración · COMPARE=.runs/qa-restore-….json dice qué se PERDIÓ después
	@cd harness && node dev/restore-check.ts $(if $(SNAPSHOT),--snapshot) $(if $(COMPARE),--compare $(COMPARE)) $(if $(TARGET),--target $(TARGET))

harness-flows: ## @har el registro de comercios (harness/harness.json) en crudo: A=show (default) · A=branch M=<comercio> TARGET=<ambiente> dice contra qué sucursal se corre. Formato: harness/pkg/flows.ts
	@cd harness && node bin/flows.ts $(or $(A),show) $(if $(filter branch,$(A)),$(M) $(or $(TARGET),local))

harness-merchants: ## @har los comercios del panel (harness/harness.json): el ÚNICO camino para agregarlos. A=list (default) · A='check [ambiente]' (¿lo guardado sigue siendo cierto?) · A='refresh [clave] [--all]' · A='add <slug|id|nombre> [--name N] [--note T]' (lo busca en las tres bases y toma la sucursal del asesor de prueba) · A='associate <clave> <ambiente> <hash|comercio>' · A='remove <clave> [--purge]'. Lee las bases; sólo escribe el registro
	@cd harness && node bin/merchants.ts $(or $(A),list)

# EL AMBIENTE DE LOS RUNNERS DEL HARNESS: `TARGET=` manda y es obligatorio. Hasta el 2026-11-02 estos cuatro
# targets no lo pasaban: el runner sólo lee `E2E_TARGET`, cuyo default era `dev`, así que `make harness-case
# TARGET=local` corría contra la base COMPARTIDA y el bloque de la tarea decía `local`. `E2E_TARGET` exportado
# sigue valiendo solo, pero si los dos están y no coinciden, no se corre. Y `prod` no se acepta: todos crean algo
# (`pkg/target-policy.ts` lo frena también dentro del proceso). Desde el 2026-12-12 el default de la librería
# (`harness/pkg/env.ts`) es `local`, pero lo que crea solicitudes igual pide el ambiente: no se adivina.
harness_target = $(strip $(if $(filter prod,$(TARGET) $(E2E_TARGET)),$(error TARGET=prod: estos comandos crean solicitudes y prod es de sólo lectura. Para leer prod: bin/pg sql · request timeline · client state))$(if $(and $(TARGET),$(E2E_TARGET)),$(if $(filter-out $(TARGET),$(E2E_TARGET)),$(error TARGET=$(TARGET) y E2E_TARGET=$(E2E_TARGET) no coinciden: dejá uno)))$(or $(TARGET),$(E2E_TARGET),$(error falta TARGET=local|dev|qa|staging: esto crea solicitudes y el ambiente no se adivina)))

harness-journey: ## @har en qué RECORRIDO cae cada entidad de un comercio (canal · riel · producto · variaciones · desenlace), medido en la base del ambiente; sólo lee. MERCHANT=sonria | LENDER=149,172 [CHANNEL=advisor|self-service|store|bancolombia] [JSON=1] [TARGET=local|dev|qa|staging obligatorio: el ambiente]. Los nombres: harness/journeys.json · el porqué: knowledge/origination-paths
	@cd harness && E2E_TARGET=$(harness_target) node dev/journey.ts $(if $(MERCHANT),--merchant $(MERCHANT)) $(if $(LENDER),--lender $(LENDER)) $(if $(CHANNEL),--channel $(CHANNEL)) $(if $(JSON),--json)

harness-listing: ## @har del COMERCIO al listado de entidades, por API y sin browser: ¿cuáles le salen a un cliente y por qué NO las otras? [MERCHANT=pullman] [AMOUNT=2000000] [MD=1 la corrida como anotación fechada, con su comando adentro, para pegar en la tarea] [BLOCK=<id|slug> la agrega sola, como bloque, a la pila de esa tarea] [TARGET=local|dev|qa|staging obligatorio: el ambiente]
	@cd harness && E2E_TARGET=$(harness_target) MD=$(MD) BLOCK=$(BLOCK) node dev/listing.ts $(if $(MERCHANT),--merchant $(MERCHANT)) $(if $(AMOUNT),--amount $(AMOUNT)) $(if $(BRANCH),--branch $(BRANCH)) $(if $(V2),--v2)

harness-case: ## @har CASOS hipotéticos de punta a punta, en PARALELO. CASES='pullman@meddipay=rechaza;pullman@income=900000;pullman@negatives=2,months=8' (por caso: amount · income · score · negatives · delinquencies · consulted · cards · months de empleo · maturation=AAAA-MM-DD; lo no dicho es el cliente por defecto del panel) [PARALLEL=1] [LAMBDA=1 buró y proveedores dictados] [PRE=1 simula la consulta de PRE-APROBADOS del front] [CLOSE=1 = cierra por el lender CreditopX hasta estado 11] [STOP_BEFORE_DEVICE=1 con CLOSE=1 y una entidad IMEI: para después de la firma, lista para registrar el equipo en la pantalla /imei] [MANUAL=1 identidad aprobada a mano, como en el admin] [CF_GUARANTEE=anticipada|mensual la pre-aprobación de Credifamilia aprobada con fianza 0.18, por la cédula 2997…/2998… que el mock responde sin estado · CF_GUARANTEE=1:0.035 con LAMBDA=1 la dicta a la lambda con ese tipo y porcentaje (puede caer en otro contenedor)] [MD=1 la corrida como anotación fechada, con su comando adentro, para pegar en la tarea] [BLOCK=<id|slug> la agrega sola, como bloque, a la pila de esa tarea] [TARGET=local|dev|qa|staging obligatorio: el ambiente]
	@cd harness && E2E_TARGET=$(harness_target) MD=$(MD) BLOCK=$(BLOCK) $(if $(STOP_BEFORE_DEVICE),STOP_BEFORE_DEVICE=1) node dev/case.ts $(if $(SUITE),--suite '$(SUITE)') $(if $(CASES),--cases '$(CASES)') $(if $(MERCHANT),--merchant $(MERCHANT)) $(if $(LENDER),--lender $(LENDER)) $(if $(AMOUNT),--amount $(AMOUNT)) $(if $(PARALLEL),--parallel) $(if $(LAMBDA),--lambda) $(if $(PRE),--preapprovals) $(if $(CLOSE),--close) $(if $(MANUAL),--manual) $(if $(CF_GUARANTEE),--cf-fianza $(CF_GUARANTEE)) $(if $(JSON),--json)

harness-cencosud-qa: ## @har ⚠ ESCRIBE (el lambda de centrales de qa, por cédula): una persona NUEVA para probar a mano Cencosud en qa desde el asesor. Autocontenido (bash, curl, python3 y mysql o Docker): es el que se le pasa a otra persona con las llaves de la base puestas arriba; acá las toma de connectors/.env.qa. Revisa la autogestión de Credifamilia, saca una cédula 2997… y un celular sin cliente activo (los dos mocks de preaprobación la aprueban por regla fija), le dicta las centrales con su nombre e imprime los datos para el wizard y lo que debería pasar con cada entidad. ~15 s. [AMOUNT=1000000] [CMD=otp el código del celular de la última persona, después de tocar «Continuar» · CMD=last vuelve a imprimirla] [PHONE=… con CMD=otp, otro celular]
	@if [ "$(CMD)" = otp ] || [ "$(CMD)" = last ]; then harness/bin/cencosud-qa.sh $(CMD) $(PHONE); else \
	  qa_db() { sed -n "s/^E2E_DB_$$1=//p" connectors/.env.qa | tr -d "\"'"; }; \
	  DB_HOST="$$(qa_db HOST)" DB_PORT="$$(qa_db PORT)" DB_NAME="$$(qa_db NAME)" DB_USER="$$(qa_db USER)" DB_PASSWORD="$$(qa_db PASS)" \
	  harness/bin/cencosud-qa.sh new $(if $(AMOUNT),--amount $(AMOUNT)); fi

harness-extension: ## @har la EXTENSIÓN de Chrome «Probeta» (harness/extension): un panel lateral junto al wizard que arranca cada prueba con una persona nueva, le dicta las centrales, rellena (también el OTP y la expedición), aprueba la identidad y muestra el recorrido y la base de la solicitud. Habla con el panel del harness (:5195). Dice cómo cargarla
	@echo "  Probeta · extensión de Chrome (harness/extension, ver su README.md)"
	@echo "  1. chrome://extensions → Modo de desarrollador → Cargar descomprimida → $(CURDIR)/harness/extension"
	@echo "  2. Abrí el wizard (qa o local) y tocá el ícono de la extensión: se abre el panel lateral."
	@echo "  3. El panel del harness tiene que estar arriba (Cockpit → Harness, o make panel)."

	@echo "  Después de cambiarla: recargala desde chrome://extensions."

harness-run: ## @har ⚠ ESCRIBE (en el ambiente de la corrida): una o varias CORRIDAS CON NOMBRE (harness/runs.json: finandina, pullman…) en un celular de 420×900, despacio, y deja el VIDEO de cada una en .mp4 para compartir (harness/.runs/videos/). Es el caminador con el navegador, sin ventana. Sin RUN, la lista. RUN=finandina o RUN=finandina,pullman (a la vez) TARGET=uno de sus targets (obligatorio para correrla: ESCRIBE) [PANEL=1 en vez de correrla, la deja ARMADA en el panel para avanzarla vos tocando Continuar; ahí TARGET es opcional: sin él, el primero de los suyos] [SLOW=600 ms por acción] [HEADED=1 con ventana] [VIDEO=0 sin video] [BLOCK=<tarea>]
	@cd harness && TARGET=$(if $(and $(RUN),$(if $(PANEL),,1)),$(harness_target),$(TARGET)) PANEL=$(PANEL) SLOW=$(SLOW) HEADED=$(HEADED) VIDEO=$(VIDEO) BLOCK=$(BLOCK) node dev/run.ts $(RUN)

harness-walk-wizard: ## @har el WIZARD entero por HTTP, sin navegador: pasa por cada pantalla del FRONT (loaders, actions, zod) y la contrasta con la BD. En PARALELO. Si un caso sale mal, consulta PostHog (qué pantalla registró el error). CASES='#e9409aff:77;pullman:77' [FLOW=self-service|merchant|ecommerce — ecommerce entra por el checkout de la tienda y comprueba que la solicitud quede atada al pedido y personal-info bloqueado] [PARALLEL=1] [CLOSE=1 hasta loan-approved] [MANUAL=1 identidad aprobada a mano] [AMOUNT=2000000] [DOWN_PAYMENT=300000 la cuota inicial que carga el asesor: con >0 el action toma la rama del cobro por pasarela, que con 0 no se ejecuta nunca] [PAYMENT=DECLINED qué contesta el mock de Wompi en `/down-payment` —default APPROVED—; esa pantalla se paga contra `make harness-wompi`, con el mínimo o con CUOTA] [INSTALLMENTS=6 en cuántas cuotas cerrar; sin esto toma el MÁS LARGO que ofrezca la entidad, que es el que más ejercita. ⚠ no confundir con CUOTA, que es plata] [ENGINE=browser Chromium sin ventana, corre el JS del cliente y guarda evidencia] [FORENSE=1 consultar PostHog aunque cierre bien] [LAMBDA=1 le dicta al mock de centrales LOCAL, para la cédula y ANTES de arrancar, un empleo (Empleado · el ingreso del caso) y un buró (score del caso, 1 consulta, 1 tarjeta): sin eso Agildata contesta «sin empleo», Experian su reporte fijo, y el cliente cae en la categoría que exige cuota inicial] [BUREAUS=0|1 el buró de las centrales (el lambda dictado, sin sembrar) o sembrado en la base. Por defecto: centrales donde haya lambda con dictado —hoy qa—; sembrado en local, dev y staging] [GATE=approved|rejected qué contestar en un gate MANUAL —una pantalla de decisión, no de avance, como `entidad/resultado` de BCP—. Sin esto el caminador se detiene ahí a propósito: no elige por nadie. ⚠ `rejected` deja la solicitud NEGADA] [MD=1 la corrida como anotación fechada, con su comando adentro, para pegar en la tarea] [BLOCK=<id|slug> la agrega sola, como bloque, a la pila de esa tarea] [DOC=<cédula> NAME='…' SURNAME='…' la persona del caso, en vez de la sintética · AGILNAME='…' el nombre completo que devuelve Ágil Data · EXPEDITION=AAAA-MM-DD la fecha de expedición que se escribe (default 2019-05-10)] [INCOME=<pesos> el ingreso que se le dicta a Ágil Data] [SCORE=<puntaje> el score del buró que se dicta (default 700); una entidad con regla de datacrédito más alta sale bloqueada] [AGE=<años> la edad que devuelve Ágil Data, la que evalúa la regla de edad] [PHONE=<celular> con DOC, el MISMO cliente de una corrida anterior: un segundo crédito, para el crédito activo y el tope del mes] [IDENTITY_LATE=1 la identidad se aprueba en la pantalla de la foto, después del formulario adicional, y se sigue por la acción que corre la etapa extendida, como un cliente real (en vez de MANUAL=1, que la aprueba antes)] [OTP_ASK=1 con ENGINE=browser: el OTP REAL, sin bypass —el backend manda los mensajes de verdad al celular de PHONE— y la corrida espera cada código en harness/.runs/otp-ask/<celular>.code] [TARGET=local|dev|qa|staging obligatorio: el ambiente]
	@cd harness && E2E_TARGET=$(harness_target) MD=$(MD) BLOCK=$(BLOCK) $(if $(OTP_ASK),E2E_OTP_ASK=1) node dev/walk-wizard.ts $(if $(TIMEOUT),--timeout $(TIMEOUT)) $(if $(CASES),--cases '$(CASES)') $(if $(MERCHANT),--merchant $(MERCHANT)) $(if $(LENDER),--lender $(LENDER)) $(if $(AMOUNT),--amount $(AMOUNT)) $(if $(DOWN_PAYMENT),--down-payment $(DOWN_PAYMENT)) $(if $(PAYMENT),--payment $(PAYMENT)) $(if $(INSTALLMENTS),--installments $(INSTALLMENTS)) $(if $(PARALLEL),--parallel) $(if $(CLOSE),--close) $(if $(MANUAL),--manual) $(if $(FLOW),--flow $(FLOW)) $(if $(ENGINE),--engine $(ENGINE)) $(if $(GATE),--gate $(GATE)) $(if $(LAMBDA),--lambda) $(if $(filter 1,$(BUREAUS)),--centrales) $(if $(filter 0,$(BUREAUS)),--sembrado) $(if $(HEADED),--headed) $(if $(DOC),--doc $(DOC)) $(if $(NAME),--name '$(NAME)') $(if $(SURNAME),--surname '$(SURNAME)') $(if $(AGILNAME),--agilname '$(AGILNAME)') $(if $(EXPEDITION),--expedition $(EXPEDITION)) $(if $(INCOME),--income $(INCOME)) $(if $(SCORE),--score $(SCORE)) $(if $(AGE),--age $(AGE)) $(if $(PHONE),--phone $(PHONE)) $(if $(IDENTITY_LATE),--identity-late)

harness-session: ## @har ¿sirve la sesión de ASESOR cacheada para este ambiente? Un fetch contra /merchant, sin navegador ni login: valid · invalid · missing · unreachable. TARGET=local|dev|qa|staging (default local; local y dev comparten la misma sesión)
	@cd harness && E2E_TARGET=$(or $(TARGET),local) node bin/session-check.ts

harness-login: ## @har ⚠ abre una ventana y guarda la sesión del ASESOR DE PRUEBA de un comercio (c<hash>-fake@, el que crea el admin) en connectors/.auth/sessions, con la clave compartida del ambiente. MERCHANT=<slug|hash> TARGET=local|dev|qa|staging (default local; front local :5174 usa dev) [ORIGIN=https://…]
	@cd harness && E2E_TARGET=$(or $(TARGET),local) node dev/session.ts signin --kind advisor --target '$(or $(TARGET),local)' $(if $(MERCHANT),--merchant '$(MERCHANT)') $(if $(ORIGIN),--origin '$(ORIGIN)')

harness-wizard: ## @har ¿el WIZARD local (:5174) está al día con SU configuración? Mide tres cosas —que conteste, que su `.env` no se haya editado después de arrancar (Vite lo lee una sola vez) y que el login que sirve sea el que dice su `.env`—. Por defecto SÓLO diagnostica y no toca nada (sale 3 si hay motivos). [FIX=1 si algo falla, lo baja y lo vuelve a levantar con `bin/advisor <comercio> preboot`, el mismo arranque del panel] [MERCHANT=pullman el comercio con que arranca] [TARGET=local|dev con qué backend lo levanta FIX=1; default local] (CHECK=1, el modo de antes, sigue aceptado: ya es lo que hace solo)
	@cd harness && E2E_TARGET=$(or $(TARGET),local) node dev/wizard-ensure.ts $(if $(FIX),--fix) $(if $(CHECK),--check) $(if $(MERCHANT),--merchant $(MERCHANT))

harness-sessions: ## @har ¿qué SESIONES de login hay guardadas (admin y asesor), de quién y si siguen sirviendo? Una sola tabla por tipo y ambiente; pregunta al servidor, no se fía de la fecha del archivo. No imprime ningún valor de sesión. [KIND=admin|advisor] [TARGET=local|dev|qa|staging] [ORIGIN=https://… el wizard, para el asesor]
	@cd harness && node dev/session.ts status $(if $(KIND),--kind $(KIND)) $(if $(TARGET),--target $(TARGET)) $(if $(ORIGIN),--origin $(ORIGIN))

harness-signin: ## @har ENTRA y guarda la sesión (admin o asesor) de un ambiente, con Chrome por debajo y las credenciales de `connectors/.env.<ambiente>` (admin: ADMIN_USER/ADMIN_PASS, una cuenta por persona; asesor: el de prueba del comercio con ALLIED_TEST_ADVISOR_PASSWORD, exige MERCHANT). Admin local no pide credencial: la propia app emite la sesión. El asesor local usa el pool del front. Lo corre una persona: es el paso que teclea la contraseña. qa y staging abren ventana (F-66). Producción no. KIND=admin|advisor TARGET=local|dev|qa|staging [MERCHANT=<slug|hash> con advisor] [ORIGIN=https://… el wizard del asesor] [HEADLESS=1]
	@cd harness && node dev/session.ts signin --kind '$(KIND)' --target '$(TARGET)' $(if $(MERCHANT),--merchant '$(MERCHANT)') $(if $(ORIGIN),--origin $(ORIGIN)) $(if $(HEADLESS),--headless)

harness-signout: ## @har borra la sesión guardada (admin o asesor) de un ambiente. KIND=admin|advisor TARGET=local|dev|qa|staging [MERCHANT=<slug|hash> con advisor] [ORIGIN=https://…]
	@cd harness && node dev/session.ts signout --kind '$(KIND)' --target '$(TARGET)' $(if $(MERCHANT),--merchant '$(MERCHANT)') $(if $(ORIGIN),--origin $(ORIGIN))

harness-allied-create: ## @har Crea un COMERCIO de prueba por el admin real (el mismo formulario, por HTTP y sin ventana), comprueba en la BASE que su asesor de prueba quedó bien —sucursal, cognito_id— y, si se pide, prueba su login y lo borra por id exacto. El alta ESCRIBE (en dev, la base compartida): lo creado lleva el prefijo «PRUEBA AUTO», lo único que se borra. Sesión: local la emite la app; dev y staging salen del perfil donde entraste una vez con `node dev/open-admin.ts /aliados dev`. Producción no; qa usa el admin de dev. Exit 0 bien · 1 algo mal · 2 no se pudo empezar. TARGET=local|dev|staging (default local) [NAME='PRUEBA AUTO x'] [CLEANUP=1 lo borra al terminar] [LOGIN=1 prueba el login del asesor, abre una ventana] [CLEANUP_ID=349 sólo borra uno que creó esta herramienta] [CHECK=1 sólo comprueba la sesión y lee el formulario, no crea nada] [JSON=1] [BLOCK=<id|slug>]
	@cd harness && E2E_TARGET=$(or $(TARGET),local) MD=$(MD) BLOCK=$(BLOCK) node dev/allied-create.ts $(if $(NAME),--name '$(NAME)') $(if $(CLEANUP),--cleanup) $(if $(LOGIN),--login) $(if $(CLEANUP_ID),--cleanup-id $(CLEANUP_ID)) $(if $(CHECK),--check) $(if $(JSON),--json)

harness-prod-run: ## @har la corrida PÚBLICA en PRODUCCIÓN (registro → OTP por SMS → datos personales, para antes del listado) con una cédula de PROD_ALLOWED_DOCS en la sucursal de prueba. Sin APPLY sólo comprueba y muestra el plan; APPLY=1 crea la solicitud de verdad y pide el código del SMS en la terminal. Los datos, de harness/.env.prod [APPLY=1]
	@cd harness && E2E_TARGET=prod node dev/prod-run.ts $(if $(APPLY),--apply)

harness-prod-advisor: ## @har ¿el ASESOR DE PRUEBA de un comercio de PRODUCCIÓN está bien armado para entrar al wizard? SIN entrar, SOLO LECTURA y sin clave: 1) el asesor, su sucursal, is_test y cognito_id en la base de prod (conector sql), 2) la cuenta en el pool de comercios de prod (aws cognito-idp admin-get-user, perfil `prod`), 3) a qué login manda el wizard de prod. Dice qué hacer con lo que salga mal. NO prueba el login: en prod no se hace. Pide la sesión de AWS de prod al día y la VPN de prod. ALLIED=<id del comercio>|EMAIL=<correo exacto> [JSON=1] [BLOCK=<id|slug> agrega la corrida a la pila de esa tarea]. Exit 0 lista · 1 con problemas · 2 sin comprobar
	@cd harness && MD=$(MD) BLOCK=$(BLOCK) node dev/prod-advisor-check.ts $(if $(ALLIED),--allied $(ALLIED)) $(if $(EMAIL),--email '$(EMAIL)') $(if $(JSON),--json)

harness-login-check: ## @har ¿el ASESOR DE PRUEBA de un comercio ENTRA al wizard de cada ambiente? Por ambiente: 1) a qué login alojado manda el front (sin clave ni navegador), 2) el asesor `c…-fake@` del comercio en la base, 3) con clave, entra de verdad en una ventana limpia —acomodada como la del panel—, sin tocar el cache de sesión del harness. La clave compartida sale de ALLIED_TEST_ADVISOR_PASSWORD de connectors/.env.<target>, nunca de la línea de comandos. Sin ALLIED/ACCOUNT sólo descubre el login. Con ventana por defecto (HEADLESS=1 la quita, salvo en qa y staging, F-66); prod no se prueba. Exit 0 todos entraron · 1 alguno no · 2 alguno sin probar. TARGETS=dev,qa,staging [ALLIED=346|last last = el asesor de prueba más reciente del ambiente] [ACCOUNT=correo] [HEADLESS=1] [NORESTART=1 no reinicia el wizard local aunque esté viejo] [JSON=1] [BLOCK=<id|slug> agrega la corrida a la pila de esa tarea, sólo si hubo un intento real de login]
	@cd harness && MD=$(MD) BLOCK=$(BLOCK) node dev/login-check.ts --targets '$(or $(TARGETS),dev)' $(if $(ALLIED),--allied $(ALLIED)) $(if $(ACCOUNT),--user '$(ACCOUNT)') $(if $(HEADLESS),--headless) $(if $(NORESTART),--no-restart) $(if $(JSON),--json)

# ⚠ TEL sólo sirve para sesiones de hasta el 2026-10-29: hasta ahí el wizard identificaba la fase de AUTH (antes de que
# exista la solicitud) por `phone_<e164>`. Desde el despliegue del 2026-10-30 (frontend-monorepo 8fc1a6b15) ya no lo
# hace: esos eventos quedan con el id anónimo de la sesión y TEL no los trae (medido en prod: 2 eventos de AUTH con
# `phone_` contra ~7.500 anónimos en dos días). Lo de la solicitud sigue llegando por `loan_request_id`.
harness-posthog: ## @har ¿qué VIO el cliente y en qué PANTALLA se rompió? eventos del front, su bitácora y el replay (`bin/pg events request`). UREQ=n [TARGET=qa|staging|prod] [WINDOW=1d] [TEL=3001234567 sólo sesiones hasta el 2026-10-29] [LIMIT=n]
	@test -n "$(UREQ)" || { echo "falta UREQ=<n>  ·  ej: make harness-posthog UREQ=502060 TARGET=qa"; exit 2; }
	@bin/pg events request --target $(or $(TARGET),qa) --ureq $(UREQ) --since $(or $(WINDOW),1d) $(if $(TEL),--tel $(TEL)) $(if $(LIMIT),--limit $(LIMIT))

harness-posthog-errors: ## @har qué pantallas del front fallan en el ambiente y con qué mensaje (`bin/pg events errors`). [TARGET=qa|staging|prod] [DAYS=7]
	@bin/pg events errors --target $(or $(TARGET),qa) --days $(or $(DAYS),7)

harness-knowledge: ## @har ¿las reglas de knowledge/ que tienen suite siguen en pie CORRIENDO? Corre cada suite que un tema cita (`SUITE=harness/suites/x.json` en su prosa) y dice, por tema, cuál cumple. TARGET=local [TOPIC=lender-profile-rules] [LIST=1 sólo qué temas tienen suite y cuáles sólo están leídos]
	@cd harness && $(if $(LIST),,E2E_TARGET=$(harness_target)) node dev/knowledge-suites.ts $(if $(TOPIC),--topic $(TOPIC)) $(if $(LIST),--list)

harness-doctor: ## @har ¿el ambiente LOCAL está listo para que una corrida diga la verdad? Ramas de legacy-backend y del front contra origin/main, backend que contesta, artisan y migraciones pendientes, mocks caídos y perfiles CreditopX agotados, cada uno con el comando que lo arregla. Sólo lectura. Sale 1 si algo frena. TARGET=local [JSON=1 harness.doctor/v1 en stdout]
	@cd harness && E2E_TARGET=$(harness_target) node dev/doctor.ts $(if $(JSON),--json)

harness-cognito: ## @har los pools de Cognito del backend LOCAL en ministack (:4566), sin tocar su código: el login nuevo de staff y de comercios y los usuarios del backoffice funcionan en local, encerrado. A=on|off|status (por defecto status) · A=user AUD=comercios|staff EMAIL=<correo de users> le da login con una clave de prueba (queda en harness/.runs/cognito-local-users.json). ⚠ on/off escriben el .env local de legacy-backend (con copia en harness/.runs/env-backups). El registro del canal móvil no pasa por acá: lo hace identity-service
	@cd harness && bin/cognito-local $(or $(A),status) $(AUD) $(EMAIL)

harness-identity: ## @har identity-service de main en la Mac (:8087) contra ministack, para que el registro del canal móvil cierre en local: lo compila del clon sólo-main, levanta su Postgres y apunta el backend. A=on|off|status|logs (por defecto status). ⚠ on/off escriben el .env local de legacy-backend (con copia). Prende antes `harness-cognito` si hace falta
	@cd harness && bin/identity-local $(or $(A),status)

harness-mimic: ## @har ¿el harness y el backend LOCAL le hablan al MISMO mimic? Por defecto, desde el 2026-12-20, el de la Mac (bin/mimic-local, :8131, compilado de origin/main de mimic-service, sin VPN); los remotos dictan siempre al desplegado. Sin USE muestra a dónde apunta cada variable de legacy-backend y sale 1 si lo que se dicta (centrales, OTP) no va al elegido. USE=local|deployed los alinea: guarda la elección (harness/.mimic.json), escribe en el .env de legacy-backend las variables que publica ese mimic (con copia en harness/.runs/env-backups), corre config:clear y apunta el perfil lenders-mimic del pre-approvals-service. ⚠ escribe el .env local de legacy-backend
	@cd harness && node dev/mimic-use.ts $(if $(USE),--use $(USE))

harness-egress: ## @har el VIGÍA de salidas del backend local: qué quiso alcanzar FUERA de la Mac (el sumidero de DNS harness-egress, puesto de DNS del contenedor del backend). Cada corrida local lo enchufa sola, EN ENCIERRO por defecto (lo de afuera que no está en seal_allow se ataja), y termina con un renglón por destino (✓ conocido · ⚠ nuevo · ✗ atajado). CMD=status (default) · up · seal (vuelve al encierro) · watch (vigía: todo pasa y se anota) · report [SINCE=24h] · known HOST=… WHY='…' · allow HOST=… · down. [JSON=1]. Ve el nombre, no la ruta ni el cuerpo; no ve el navegador ni lo que corre en la Mac
	@cd harness && node dev/egress.ts $(or $(CMD),status) $(if $(SINCE),--since $(SINCE)) $(if $(HOST),--host '$(HOST)') $(if $(WHY),--why '$(WHY)') $(if $(JSON),--json)

harness-regression: ## @har ¿mi cambio rompió OTRO flujo? Corre TODAS las suites del runner de casos (en serie: comparten la base local) después de harness-doctor, y compara cada una con la corrida anterior (`harness/.runs/regression-last.json`): nueva · igual · SE ROMPIÓ · SE ARREGLÓ. Sale 1 si alguna falla, 2 si el ambiente frena. TARGET=local [RESET=1 reinicia antes el cupo local de los perfiles] [ONLY=texto sólo las suites cuyo nombre lo contiene; no guarda] [JSON=1 harness.regression/v1]
	@cd harness && E2E_TARGET=$(harness_target) node dev/regression.ts $(if $(RESET),--reset) $(if $(ONLY),--only $(ONLY)) $(if $(JSON),--json)

harness-failures: ## @har ¿qué FALLA, desde cuándo, en qué ambiente y con qué comercio? Resume el registro que deja cada corrida del runner de casos (`.runs/registry/cases.ndjson`, de esta máquina): por caso y ambiente, rojo · intermitente · sin veredicto · verde, con la historia, el último desvío y el comando para repetirlo. Sólo lectura. [TARGET=qa] [STATUS=rojo|intermitente|verde|todos — default: lo que no está verde] [DAYS=7 la ventana en días; sin DAYS, TODO el registro, que mezcla rojos de hace semanas con los de ayer] [JSON=1 para un agente] [HTML=1 escribe el dashboard y dice dónde]
	@cd harness && node bin/failures.ts $(if $(TARGET),--target $(TARGET)) $(if $(STATUS),--status $(STATUS)) $(if $(DAYS),--days $(DAYS)) $(if $(JSON),--json) $(if $(HTML),--html)

harness-quota-reset: ## @har ⚠ ESCRIBE (sólo local): reinicia el cupo mensual de los perfiles CreditopX (`already_used_loan` en 0), que en local nadie reinicia y las corridas que cierran van agotando. TARGET=local [LENDER=169] [APPLY=1 escribe; sin él sólo muestra]
	@cd harness && E2E_TARGET=$(harness_target) node dev/quota-reset.ts $(if $(LENDER),--lender $(LENDER)) $(if $(APPLY),--apply)

harness-suite: ## @har corre una SUITE de casos declarada en JSON y falla si alguno no cumple lo que declara. SUITE=harness/suites/x.json [PARALLEL=1] [CLOSE=1] [LAMBDA=1] [MANUAL=1] [MD=1 la corrida como anotación fechada, con su comando adentro, para pegar en la tarea] [BLOCK=<id|slug> la agrega sola, como bloque, a la pila de esa tarea] [TARGET=local|dev|qa|staging obligatorio: el ambiente]
	@cd harness && E2E_TARGET=$(harness_target) MD=$(MD) BLOCK=$(BLOCK) node dev/case.ts --suite '$(patsubst harness/%,%,$(SUITE))' $(if $(PARALLEL),--parallel) $(if $(CLOSE),--close) $(if $(LAMBDA),--lambda) $(if $(PRE),--preapprovals) $(if $(MANUAL),--manual) $(if $(JSON),--json)

support-qa: ## @har el chat del cliente contra la API real, con cada respuesta al costado (:5199). Para QA
	@echo "  → http://localhost:5199/agente-soporte-modificacion-datos.cliente-qa.html    (Ctrl-C para cortar)"
	@cd tablero/tasks/agente-soporte-modificacion-datos/artifacts && python3 -m http.server 5199

tests-cosigner: ## @har corre la suite del CODEUDOR (desactivada en el repo por CORE-431) en un schema DESECHABLE. PREPARE=1 la primera vez
	@cd harness && bash bin/tests-cosigner.sh $(if $(PREPARE),--preparar)

harness-rto: ## @har deja el lender Rent to Own usable en LOCAL (categorías, reglas, identidad) — config de PRUEBA, no de negocio
	@cd harness && node dev/mount-rto.ts

harness-kyc-flow: ## @har deja el resolvedor de KYC usable en LOCAL: siembra la setting `kyc_pipeline_allieds` vacía (= todos por el flujo legacy, como en qa). Sin ella `kyc-flow/{hash}` da 500 y el front cae al v1 sin avisar. Sólo local, idempotente
	@cd harness && E2E_TARGET=local node dev/mount-kyc-flow.ts

harness-pipeline: ## @har el pipeline de KYC v2 en LOCAL: Temporal (Docker) + customer-profiling-service + kyc-gateway apuntando SÓLO al mock de centrales, y la base local lista. A=start|stop|status|logs (default start) · [PIPELINE_ALLIED=26]. Sólo local
	@cd harness && PIPELINE_ALLIED=$(or $(PIPELINE_ALLIED),26) bin/pipeline-local $(or $(A),start)

harness-pipeline-run: ## @har corre casos por el pipeline de KYC v2 en LOCAL (OTP v2 → datos personales v2 → workflow) y dice qué nombre quedó y dónde frenó. [CASES=1,3] (todos si no) · CASES=list los lista. Pide `make harness-pipeline` arriba. Sale 1 si alguno no dio lo esperado
	@cd harness && E2E_TARGET=local PIPELINE_ALLIED=$(or $(PIPELINE_ALLIED),26) node dev/pipeline-local.ts $(if $(filter list,$(CASES)),cases,run $(CASES))

harness-client-reset: ## @har ⚠ deja LIBRE la cédula de un cliente de prueba para repetir el registro: lo da de baja por la papelera del admin (sólo la cuenta activa con la cédula exacta y perfil de cliente) y muestra el antes y el después. TARGET=local|dev|qa|staging (obligatorio; qa usa el admin de dev; nunca prod) · DOC=<cédula> o PHONE=<celular> · [APPLY=1]
	@test -n "$(TARGET)" || { echo "  ✗ TARGET es obligatorio: escribe"; exit 2; }
	@cd harness && E2E_TARGET=$(TARGET) node dev/client-reset.ts $(if $(DOC),--document $(DOC)) $(if $(PHONE),--phone $(PHONE)) $(if $(APPLY),--apply)

harness-setting: ## @har ⚠ toca una setting de legacy-backend para una prueba, con foto y vuelta atrás. TARGET obligatorio · A=set KEY=… VALUE='json' (sólo local) · A=add|remove KEY=… LIST=allieds ALLIED=<id> (o LIST=hashes ALLIED=<hash de sucursal>; en dev/qa/staging sólo comercios «PRUEBA AUTO» y settings de comportamiento) · A=undo SNAP=<foto> · [APPLY=1]
	@test -n "$(TARGET)" || { echo "  ✗ TARGET es obligatorio: escribe"; exit 2; }
	@cd harness && E2E_TARGET=$(TARGET) node dev/setting.ts $(A) $(if $(filter set,$(A)),$(KEY) '$(VALUE)') $(if $(filter add remove,$(A)),$(KEY) $(or $(LIST),allieds) $(ALLIED)) $(if $(filter undo,$(A)),$(SNAP)) $(if $(APPLY),--apply)

harness-peru: ## @har deja un COMERCIO PERUANO usable en LOCAL para mirar el wizard con su país (S/, +51, 9 dígitos). Sólo local, idempotente
	@cd harness && E2E_TARGET=local node dev/mount-peru.ts

harness-merchant: ## @har siembra un COMERCIO ENTERO en LOCAL desde su spec (`harness/merchant-specs/*.json`): sucursales, entidades, reglas duras, perfiles, bienvenida y autogestión. Sin COMERCIO lista los que hay. [CLEAN=1 lo borra]
	@cd harness && E2E_TARGET=local node dev/mount-merchant.ts $(MERCHANT) $(if $(CLEAN),--clean)

harness-forms-g2: ## @har levanta el mock del FORM-SERVICE (:8109) — el formulario del VEHÍCULO de BCP. ⚠ Sin esto, en local ese formulario ESCRIBE en la BD compartida de dev. [CMD=start|stop|status|logs|capturar]
	@cd harness && bin/mock-forms-g2 $(if $(CMD),$(CMD),start)

harness-bcp-return: ## @har el flujo VEHICULAR de BCP por HTTP y qué se PIERDE al volver atrás (el monto, el gate, la etapa). local · dev · qa · staging [TARGET=qa] [MERCHANT=#hash] [AMOUNT=60000] [TEL=a,b obligatorio fuera de local: el OTP sólo se salta con los del bypass] [FRONT=url] [DENY=1 el recorrido B, que deja una solicitud NEGADA]. En local pide `harness-peru` + `harness-forms-g2`; contra qa el comercio YA existe (`#a8221e67`)
	@cd harness && E2E_TARGET=$(or $(TARGET),local) node dev/bcp-return.ts $(if $(TEL),--tel $(TEL)) $(if $(DENY),--deny) $(if $(MERCHANT),--merchant '$(MERCHANT)') $(if $(AMOUNT),--amount $(AMOUNT)) $(if $(DOWN_PAYMENT),--down-payment $(DOWN_PAYMENT)) $(if $(BONUS),--bonus $(BONUS)) $(if $(FRONT),--front $(FRONT))

harness-screens: ## @har ¿por qué PANTALLAS habría pasado el cliente? el recorrido del wizard derivado del router en main. AL REVÉS con ENDPOINT=confirm-payment-schedule. [FILTER=texto] [JSON=1]
	@cd harness && node dev/screens.ts $(if $(FILTER),--filter '$(FILTER)') $(if $(ENDPOINT),--endpoint '$(ENDPOINT)') $(if $(JSON),--json) $(if $(NO_ENDPOINTS),--no-endpoints)

harness-check: ## @har typecheck del harness
	@cd harness && npm run --silent typecheck

harness-ssr: ## @har la consola del SSR del wizard: a qué servicio llamó, con qué código y cuánto tardó (`[outbound]`). ERRORS=1 filtra a lo saliente y los errores · N=120 líneas de cola · FOLLOW=1 se queda mirando. ⚠ lo escribe `bin/advisor` al levantar el wizard: si lo arrancaste a mano con `pnpm dev`, su salida se fue a esa terminal
	@f=/tmp/asesor-wizard.log; \
	if [ ! -f "$$f" ]; then \
	  echo "  ✗ no existe $$f"; \
	  echo "     lo escribe bin/advisor al levantar el wizard (lo trunca en cada arranque)."; \
	  echo "     Si levantaste el wizard a mano con 'pnpm dev', su salida se fue a ESA terminal y acá no hay nada que mirar."; \
	  exit 1; \
	fi; \
	filtro='.'; [ -n "$(or $(ERRORS),$(ONLY))" ] && filtro='\[outbound\]|[Ee]rror|ELIFECYCLE|ECONN|failed'; \
	if [ -n "$(FOLLOW)" ]; then tail -n $(or $(N),120) -f "$$f" | grep -E --line-buffered "$$filtro"; \
	else tail -n $(or $(N),120) "$$f" | grep -E "$$filtro"; fi

harness-loki: ## @har ¿por qué terminó así esta solicitud? forense en los logs. ⚠ dev/staging/local, NO prod. UREQ=519245 TARGET=local|dev|staging|qa (obligatorio: sin él sale 2; F-234) [SINCE=12h]. Para producción: bin/pg logs --target prod --query '{…}' --since 1h
	@test -n "$(TARGET)" || { echo "falta TARGET=local|dev|qa|staging: el forense de logs no adivina el ambiente (antes caía en local y consultaba otro ambiente, F-234)"; exit 2; }
	@cd harness && E2E_TARGET=$(TARGET) node dev/loki-trace.ts $(UREQ) $(if $(SINCE),--since $(SINCE))

harness-countries: ## @har ¿de qué país es cada entidad? inferencia DRY-RUN desde el cableado. No escribe. [SQL=1] [TARGET=dev la base que lee; default dev, explícito: el harness ya no cae a dev solo]
	@cd harness && E2E_TARGET=$(or $(TARGET),dev) node dev/countries.ts $(if $(SQL),--sql,)

# Observabilidad LOCAL: Loki (logs) + Tempo (el que le pone trace_id a esos logs). Misma decisión que con
# MySQL — se corre el servicio real en Docker, no un mock. Un mock obligaría a reimplementar LogQL y el
# forense quedaría validado contra la imitación en vez de contra Loki.
.PHONY: harness-obs-up harness-obs-down
harness-obs-up: ## @har levanta Loki (:3100) + Tempo (:4318) locales para observar el camino rápido
	@cd harness && bin/loki-local start && bin/tempo-local start

harness-obs-down: ## @har baja Loki y Tempo locales (se llevan sus datos)
	@cd harness && bin/loki-local stop; bin/tempo-local stop

.PHONY: confluence
# El trazador personal se retiró el 2026-10-13: la base, Loki y PostHog se consultan por los conectores
# (`bin/pg sql` · `bin/pg logs` · `bin/pg events`), y la traza por etapas de una solicitud de PRODUCCIÓN
# la da el tracer del equipo (`tools/tracer` en el playground compartido). Este atajo lo dice en vez de
# fallar con «no rule to make target» cuando alguien corre un comando viejo de una nota.
# Un target normal y un patrón no pueden compartir regla (GNU make lo marca como sintaxis obsoleta en cada
# corrida): la receta va en una variable y cada uno tiene la suya.
define TRAZADOR_RETIRADO
@echo "  el trazador se retiró (2026-10-13). En su lugar:"
@echo "    SQL           bin/pg sql --target T --query 'SELECT …' [--md] [--bloque TAREA]   (o make tablero-db)"
@echo "    logs (Loki)   bin/pg logs --target T --query '{…}' --since 1h"
@echo "    PostHog       bin/pg events request --target T --ureq N [--tel CEL]  ·  bin/pg events errors --target T"
@echo "    una solicitud de prod, por etapas: el tracer del equipo (tools/tracer del playground compartido)"
@exit 2
endef
trazador:
	$(TRAZADOR_RETIRADO)
trazador-%:
	$(TRAZADOR_RETIRADO)

# El «por qué» del negocio (política de riesgo, contratos con lenders, PRDs) no está en el código:
# está en Confluence. Solo lectura: no hay verbo que escriba.
# ⚠ Nada de ahí entra a canon sin pasar por el código: el corpus describe lo que corre en `main`, y
# un PRD describe lo que se quiso. La regla de admisión está en las `skills/` del repo de canon.
confluence: ## @har el POR QUÉ del negocio, que el código no tiene (sólo lectura). Sin CMD muestra su ayuda. CMD='search cupo rotativo' | 'spaces' | 'pages Creditop' | 'read <id>'
	@$(if $(CMD),bin/pg confluence $(CMD),bin/pg help | grep -A1 confluence)

# ── KNOWLEDGE ───────────────────────────────────────────────────────────────────────────────────
.PHONY: knowledge-map knowledge-search knowledge-read knowledge-check knowledge-confluence knowledge-test knowledge-index

knowledge-map: ## @dia los temas de conocimiento LOCAL, editable y versionado en knowledge/. Sin red [JSON=1]
	@go run ./cmd/knowledge map $(if $(JSON),--json)
knowledge-search: ## @dia buscar en el conocimiento LOCAL, por significado (las preguntas) y por palabras (lo que parece código). Q='monto listado' [LIMIT=10, 0: todas] [JSON=1]
	@test -n "$(Q)" || { echo "falta Q='<consulta>'"; exit 2; }
	@go run ./cmd/knowledge search $(if $(JSON),--json) $(if $(LIMIT),--limit $(LIMIT)) '$(Q)'
knowledge-read: ## @dia leer un tema o sección local. ID='lender-listing[#ancla]' [JSON=1]
	@test -n "$(ID)" || { echo "falta ID='<tema[#ancla]>'"; exit 2; }
	@go run ./cmd/knowledge read $(if $(JSON),--json) '$(ID)'
knowledge-touch: ## @dia ¿qué secciones respaldan estos archivos? F='legacy-backend:ruta …' (archivos) o F='legacy-backend:origin/main~20..origin/main' (lo que cambió entre dos refs: qué releer tras un merge). Sin red [JSON=1]
	@go run ./cmd/knowledge touch $(if $(JSON),--json) $(F)
go-fmt: ## @dia ¿qué archivos Go del repo están sin gofmt? Sale 1 si hay. FIX=1 los formatea (el hook de Stop lo chequea en lo que tocó la sesión)
	@files=$$(git ls-files '*.go' | xargs gofmt -l); \
	if [ -z "$$files" ]; then echo "  ✔ todo el Go del repo tiene gofmt"; exit 0; fi; \
	if [ -n "$(FIX)" ]; then echo "$$files" | xargs gofmt -w; echo "$$files" | sed 's/^/  formateado: /'; exit 0; fi; \
	echo "$$files" | sed 's/^/  ✗ sin gofmt: /'; echo "  → make go-fmt FIX=1"; exit 1
wally-rust: ## @dia construye la imagen de Docker donde los agentes de Wally compilan y corren Rust, con sus bibliotecas fijas ya compiladas (después todo corre sin red). Tarda unos minutos; hace falta Docker abierto
	@docker build -t wally-rust wally/rust
knowledge-check: ## @dia contrastar fuentes con el main de los clones sólo-main (main_clones, en ~/Desktop/CREDITOP/main-clones). Sin fetch; muestra lo que cambió y un resumen con la fecha de main por repo; un cambio o fuente ilegible sale 1 [FETCH=1 trae main a esos clones antes, sin tocar los de trabajo] [V=1 también las fuentes sin cambios] [JSON=1, todas]
	@$(if $(FETCH),go run ./cmd/knowledge fetch &&) go run ./cmd/knowledge check $(if $(JSON),--json) $(if $(V),-v)
knowledge-confluence: ## @dia ¿cambió en Confluence algo que knowledge/ ya leyó? Las páginas modificadas desde el último barrido contra knowledge/confluence-reviewed.json: cambiadas de texto (con las secciones que respaldan), nuevas, retocadas. Red [SINCE=AAAA-MM-DD] [SPACE=clave] [ALL=1 también las iguales] [JSON=1]
	@go run ./cmd/knowledge confluence $(if $(SINCE),--since $(SINCE)) $(if $(SPACE),--space $(SPACE)) $(if $(ALL),--all) $(if $(JSON),--json)
knowledge-index: ## @dia ¿CREDITOP.md (el índice de knowledge/ por paso del recorrido) sigue al día? Comprueba que cada tema#ancla exista y lista los temas que no nombra. Sale 1 con un enlace roto
	@python3 tools/knowledge-index/check.py
knowledge-drift: ## @dia poner knowledge/ al día contra main con el método jerárquico, de lo barato a lo caro. STEP=paquete|codigo|final|aplicar|calibrate (la deriva por símbolo contra las corridas de Knowledge) · [GROUPS=8]. Los pasos de modelo arman paquetes + instrucciones (prompts/): tools/knowledge-drift/CLAUDE.md
	@test -n "$(STEP)" || { echo "falta STEP=paquete|codigo|final|aplicar|calibrate  ·  el recorrido: tools/knowledge-drift/CLAUDE.md"; exit 2; }
	@python3 tools/knowledge-drift/drift.py $(STEP) $(if $(GROUPS),--groups $(GROUPS)) $(if $(RUN),--run '$(RUN)')
meetings-fetch: ## @dia baja las notas de reuniones que falten (Gemini en Drive, Read AI en Gmail) a knowledge/meetings/raw/ (fuera de git), por reunión y fecha, con su índice. Después se cura a mano knowledge/meetings/weekly-ct.md
	@python3 tools/meetings/fetch.py "$(CURDIR)"
knowledge-test: ## @dia comprobar lectura, fuentes, retoma local y ausencia de consultas automáticas a Canon
	@go test ./knowledge ./cmd/knowledge ./tablero/server/cmd/today ./tablero/server/cmd/tasks ./tablero/server/internal/hooks ./tablero/server/internal/layout ./tablero/server/internal/store ./tablero/server/cmd/web

# ── CANON SE MUDÓ ──────────────────────────────────────────────────────────────────
# Canon es del equipo y se mantiene en SU repo (2026-11-18): my-tools ya no tiene nada de canon. El recorrido para
# ponerlo al día y su cliente viven en ~/Desktop/CREDITOP/github/playground/tools/canon/recontext (README.md), con
# `task recontextualizar-canon` y `task canon-cli`. Para consultarlo: `playground canon search|read|ask`.
# Los nombres de antes quedan sólo para decir adónde ir.
CANON_MOVED := canon-search canon-read canon-route canon-map canon-mapa canon-propose canon-write canon-round canon-eval \
  canon-restructure canon-clones canon-drift canon-deriva canon-export canon-patch sweep-canon barrido-canon
.PHONY: $(CANON_MOVED)
$(CANON_MOVED):
	@echo "  ✗ make $@ ya no existe: canon se mantiene en el repo compartido (playground)." >&2
	@echo "    consultar:  playground canon search|read|ask" >&2
	@echo "    mantener:   cd ~/Desktop/CREDITOP/github/playground && task canon-cli -- <comando>   ·   task recontextualizar-canon -- <paso>" >&2
	@echo "    el paso a paso: tools/canon/recontext/README.md (en ese repo)" >&2
	@exit 2

# ── EXPLORACIONES ────────────────────────────────────────────────────────────────────────────────
# Están acá para poder abrirlas, NO porque sean fuente. No se citan para decidir (ver CLAUDE.md).
# Ya no vive acá: el 2026-09-10 cuadrilla se mudó al repo COMPARTIDO
# (`github/playground/tools/cuadrilla`) y se rehizo en Go + Vue. El target se queda porque la puerta
# es una sola: lo que cambió es a dónde apunta. Levanta la API en :8080 y el front en :5197 — NO en
# el :5173 que anuncia `task dev`, porque ese lo tiene el Vite de legacy-backend.
.PHONY: cuadrilla
cuadrilla: ## @expl las épicas del equipo — ramas por persona. Vive en el repo COMPARTIDO (API :8080 · front :5197)
	@cd ../github/playground && task dev TOOL=cuadrilla

# LOS NOMBRES DE ANTES (2026-11-18: los comandos pasaron a inglés). Siguen andando porque las tareas guardan el
# comando exacto de cada medición; avisan el nombre nuevo. Radar los lee de este bloque (`*_OLD_TARGETS`).
MYTOOLS_OLD_TARGETS := \
  tareas:tasks \
  tarea-json:task-json \
  tareas-ramas:task-branches \
  tarea-verify:task-verify \
  tarea-bloque:task-block \
  tarea-context:task-context \
  tarea-context-add:task-context-add \
  tareas-guard:task-guard \
  bitacora:worklog \
  bitacora-add:worklog-add \
  hoy:today \
  retomar:resume \
  agente:agent \
  anatomia:anatomy \
  cierre:closeout \
  trampas:traps \
  citas:citations \
  cuadrilla-publicar:cuadrilla-publish \
  estilo-ui:style-ui \
  estilo-minimo:style-minimal \
  estilo-componentes:style-components \
  estilo-guia:style-guide \
  estilo-sync:style-sync \
  estilo-iconos:style-icons \
  estilo-check:style-check \
  estilo-contraste:style-contrast \
  estilo-tema:style-theme \
  pulso:pulse \
  pulso-install:pulse-install \
  pulso-status:pulse-status \
  pulso-uninstall:pulse-uninstall \
  radar-uso:radar-usage \
  radar-friccion:radar-friction \
  radar-deriva:radar-drift \
  radar-sesion:radar-session \
  visor-buscar:visor-search \
  visor-pantallas:visor-screens \
  visor-pantalla:visor-screen \
  visor-capa:visor-layer \
  visor-componentes:visor-components \
  visor-enlaces:visor-links \
  visor-fidelidad:visor-fidelity \
  visor-recursos:visor-assets \
  harness-fallas:harness-failures \
  harness-recorrido:harness-journey \
  harness-rotativo:harness-revolving \
  soporte-qa:support-qa \
  tests-codeudor:tests-cosigner \
  knowledge-deriva:knowledge-drift \

$(foreach p,$(MYTOOLS_OLD_TARGETS),$(eval $(call harness_old_target,$(word 1,$(subst :, ,$(p))),$(word 2,$(subst :, ,$(p))))))

# Y las variables (2026-11-18): la de antes llena la nueva y avisa por stderr.
MYTOOLS_OLD_VARS := BLOQUE:BLOCK SOLO:ONLY DIAS:DAYS DIA:DAY HORAS:HOURS TAREA:TASK TITULO:TITLE NOTA:NOTE NOTA_F:NOTE_FILE LAPSO:SPAN PULSO:PULSE FUENTE:SOURCE ESTADO:STATUS FALLAS:FAILURES INDICE:INDEX TOPE:CAP TOPE_VERIFICADOR:VERIFIER_CAP TEMAS:TOPICS SESION:SESSION TANDA:BATCH SUGERIR:SUGGEST ASESOR:ADVISOR CENTRALES:BUREAUS VENTANA:WINDOW SOBRE:ABOVE BAJO:BELOW VENCIDA:EXPIRED TODAS:ALL SECO:DRY APLICAR:APPLY ARCHIVO:FILE PASO:STEP GRUPOS:GROUPS RAMA:GIT_BRANCH EN:EPIC DE:FROM CAPA:LAYER FORMATO:FORMAT NUEVA:FRESH CONTENIDO:CONTENT PROBAR:PROVE PREPARAR:PREPARE SIN_PRS:NO_PRS SIN_EXPEDICION:NO_EXPEDITION SIN_ACEPTACION:NO_ACCEPTANCE CF_FIANZA:CF_GUARANTEE
$(foreach p,$(MYTOOLS_OLD_VARS),$(eval $(call harness_old_var,$(word 1,$(subst :, ,$(p))),$(word 2,$(subst :, ,$(p))))))
