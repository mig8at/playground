# Revisión D: Jarvis · Wally (y modelos por web) · point · speech · models · Minutes · Office

Revisado el 2026-12-12 sobre `main` (worktree limpio al empezar). Mediciones con un medidor propio (perl, tope de 90 s; en la Mac no hay `timeout`). Todo lo corrido fue de sólo lectura, con **dos excepciones**:
- `bin/point` se corrió UNA vez con `point/eval/tasks.png` (lo permitía el encargo) y después `bin/point stop` para apagar el llama-server que levantó.
- ⚠ **Sin querer creé archivos**: `node office/cli/character.mjs` SIN argumentos no muestra la ayuda: genera un personaje por defecto y lo escribió en **`office/generados/personaje/`** (6 archivos, sin seguimiento en git y fuera del `.gitignore`). No lo borré porque las reglas lo prohíben: **Miguel tiene que borrarlo a mano** (`rm -r office/generados`). Destapó el bug O2.

---

### Jarvis

Maneja el Chrome de Miguel con la extensión Jarvis (API Go :5203 de fondo, interfaz :5202). Lo que aprende queda como flujos (`jarvis/flows`), recetas (`jarvis/recipes`) y corridas en `.data`.

Mediciones:
- `bin/jarvis` / `--help` / `help` → 0,02–0,04 s → rc 0, ~50 líneas de ayuda.
- `bin/jarvis chrome` → 0,03 s → «conectado (versión 0.2.18) · 0 pestañas».
- `bin/jarvis tabs` → 0,02 s → 1 sesión vacía.
- `bin/jarvis flows` → 0,08 s → 48 flujos.
- `bin/jarvis docs` → 0,04 s → 10 herramientas.
- `bin/jarvis foo` → 0,02 s → rc 2 con «lo más usado».
- `go vet ./jarvis/cli ./jarvis/docs ./jarvis/server` → 0,2 s (en caché) → sin hallazgos.

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| J1 | **4,9 GB de cuadros JPEG de grabaciones que nunca se borran.** El mp4 ya está armado: los 8 mp4 suman ~17 MB y sus `frames/` 4,9 GB. Una sola grabación tiene 14.491 cuadros (4,4 GB) para un mp4 de 10,5 MB. | lento/disco | alto | S | `du -sh jarvis/.data/recordings/*/frames`: `2026-11-23_17-25-13` frames=4.4G, mp4=10577287 B. `server/record.go:45` corre ffmpeg y no hay ningún `Remove` de `frames/` después |
| J2 | **Perfiles de Chromium muertos (de antes del 2026-11-07) con sesiones guardadas**: `mail-google-com` (48 MB), `creditop-myvtex-com` (49 MB, el admin de producción de VTEX), `admin-shopify-com` y otros, ~175 MB. La doc dice que «ya no se usan», pero siguen en disco con cookies. | muerto · riesgo | medio | S | `ls jarvis/.data` → `mail-google-com`, `creditop-myvtex-com`, `admin-shopify-com`… con fecha del 2026-11-06. `jarvis/CLAUDE.md:192` |
| J3 | **Hay flujos de PRODUCCIÓN que se pueden repetir en automático sin que nada pida confirmación.** `creditop-myvtex-com/pasar-la-app-creditop-master-a-ambiente-produccion…` (select production + SAVE) y `apagar-el-auto-onboarding…master…` (uncheck + click). «SAVE» o «apagar» no figuran en `destructiveLike`, así que `bin/jarvis batch … --mode auto` cambia la configuración de master (producción, según la memoria de Miguel) sin pedir el sí. Además 43 de 48 flujos nunca se verificaron. | riesgo | medio | M | `flows/creditop-myvtex-com/*.json` (`"value": "production"`, `"target": "SAVE"`). Regex en `cli/main.go:1230` y `server/guide.go:293` (no incluye `apagar` ni `save`). `grep '"verified"'`: 43 con `0001-01-01` |
| J4 | **El puerto 5220 está repetido**: el Inventario de práctica de Jarvis y `make office` usan el mismo. Hoy :5220 lo tiene `jarvis-server`, así que `make office` choca. | roto | medio | S | `jarvis/apps/inventory/app.json:3` `"port": 5220` · `Makefile:414` `office … 5220` · `lsof -iTCP:5220 -sTCP:LISTEN` → `jarvis-se 63928` |
| J5 | **`control.html` (la «pestaña Jarvis») ya no se puede abrir**: sólo la abre `focus check` como efecto lateral. Con ella quedan inalcanzables el bloque «Herramientas» (que la doc vende como la vista de `/api/docs`) y el «Compartir» de pestañas, que la doc todavía da como la forma de que Jarvis toque una pestaña tuya. Son ~540 líneas muertas. | muerto · doc desfasada | medio | M | `extension/background.js:239` (único `getURL('control.html')`, dentro de `sendBehind`) y `:458` («ya no se abre sola»). `CLAUDE.md:35` («La pestaña Jarvis de la extensión lo muestra…») |
| J6 | **`jarvis/CLAUDE.md` pesa 54 KB (~15 mil tokens)**, con celdas de tabla de hasta 12,7 mil caracteres en una sola línea. Un agente paga todo eso para usar 5 comandos, y el `Read` del archivo entero falla por tamaño. Lo histórico («Medido el…», trampas viejas) podría ir a un `HISTORY.md`, como ya hace Wally. | doc | medio | M | `awk` → línea 24 = 12.722 car., línea 21 = 4.288. `wc -c jarvis/CLAUDE.md` = 54.219 (`AGENTS.md` es un enlace a él) |
| J7 | Nombres viejos en la doc: la fila «Proyectos» cita `flujos/` (hoy `flows/`), y la doc dice `flows <app>/<id>` cuando la ayuda dice `flows show <app>/<id>`. | doc desfasada | bajo | S | `jarvis/CLAUDE.md:179` («`apps/`, `flujos/`») · `bin/jarvis help` («flows show <app>/<id>») |
| J8 | `bin/jarvis docs` dice «aistudio 4 recetas», pero `bin/aistudio` expone 5 (`ask`, `speak`, `transcribe`, `image`, `usage`) y la carpeta tiene 8 `.ts`. El inventario por herramienta no coincide con lo que se ofrece. | doc desfasada | bajo | S | `bin/jarvis docs` · `ls jarvis/recipes/aistudio` |

Arreglos triviales y seguros:
- `record.go`: borrar `frames/` cuando ffmpeg termina bien, o con una opción para guardarlos.
- Corregir `flujos/` → `flows/` en `jarvis/CLAUDE.md:179`.
- Mover el Inventario a un puerto libre, o Office (ver O1).
- Borrar a mano los perfiles viejos de `jarvis/.data/<host>` (lo decide Miguel).

---

### Wally (y `bin/aistudio`, `deepseek`, `chatgpt`, `groq`, `kimi`)

Chat con agentes (API Go :5229 de fondo). Contesta Claude por el puente de canon; Gemini va por la web con Jarvis. Los `bin/<modelo>` son envoltorios de sh sobre las recetas de `jarvis/recipes/<modelo>/ask.ts`.

Mediciones:
- `bin/wally` / `--help` → 0,14–0,16 s → ayuda.
- `bin/wally agents` → **1,7 s** (la API sola 0,8–1,3 s: `git cat-file` por repo).
- `bin/wally skills` → 0,14 s.
- `bin/wally conversations` → 0,16 s.
- `bin/wally topics kyc` → **80,3 s** → 2 temas.
- `bin/wally foo` → rc 2.
- `bin/aistudio --help` → 0,02 s.
- `bin/aistudio` sin argumentos (stdin no-TTY) → rc 2 con el «uso» de ask, no la ayuda.
- `bin/aistudio foo` → rc 2 (bien).
- `bin/aistudio usage --days 30` → 0,14 s.
- `bin/{deepseek,chatgpt,groq,kimi} --help` → 0,27–0,32 s.
- Sin argumentos → rc 2 con el uso.
- `node --check` de `wally/cli.ts` y de todas las recetas de modelos → 0,7 s, todas OK.
- `go vet ./wally/server` → OK.

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| W1 | **`bin/wally topics` tarda 80 s**: `pendingTopics` lanza un `git rev-parse` por fuente (1.750 fuentes en 62 temas). Las fuentes se piden al servidor y se filtran DESPUÉS, en el cliente, así que filtrar por palabra no ayuda. `agents.go` ya resolvió esto mismo con `blobsAtMain` (un `git cat-file --batch-check` por repo): «uno por fuente tardaba 16 s». | lento | alto | S | `bin/wally topics kyc` → 80,265 s. `wally/server/topics.go:31` (`git(ctx, dir, "rev-parse", …)` por fuente) contra `agents.go:155-166` |
| W2 | **`bin/kimi` existe y manda texto a Moonshot (China), pero no está en la tabla de «modelos por su web» del CLAUDE.md raíz ni en la de Wally**: esas tablas sólo avisan de DeepSeek. Wally lo da como «Próximamente». Un agente que lo encuentra en `bin/` no ve el ⚠ (sólo está en el encabezado de `kimi/ask.ts`). | riesgo · doc | medio | S | `ls bin/kimi` · `CLAUDE.md` raíz (fila «preguntarle a un modelo por su web») · `wally/CLAUDE.md:48` y `:75-83` (tabla sin kimi). `bin/aistudio usage` muestra `kimi-web` usado el 2026-11-17 |
| W3 | **Descripciones viejas que llevan a error**: `make wally` dice «un chat con Gemini POR LA WEB de AI Studio», pero desde el 2026-11-18 contesta Claude por defecto. El CLAUDE.md raíz (párrafo de Cockpit) repite «Wally (un chat con Gemini por la web…)». | doc desfasada | medio | S | `Makefile:494` · CLAUDE.md raíz, §Cockpit · `wally/CLAUDE.md:25` |
| W4 | **Los cuatro envoltorios `bin/{deepseek,chatgpt,groq,kimi}` son copias de 12 líneas.** Su `*) recipe=ask` sin `shift` hace que `bin/deepseek pregunta` no falle y pase la palabra suelta como argumento, el error que `bin/aistudio` ya corrigió («antes caía en ask y se perdía»). Lo mismo con los `ask.ts`: 34-36 líneas que difieren sólo en nombres y opciones (45 líneas de diff entre deepseek y groq). | duplicado | bajo | S | `diff bin/deepseek bin/groq` → sólo cambian nombres. `bin/aistudio:18-19` vs `bin/deepseek:10` |
| W5 | La ayuda de `bin/wally` da de ejemplo `--skill pruebas`, el nombre viejo (hoy `sandbox`). Anda sólo por la traducción de `legacy.go` y le enseña al agente el nombre que se quiere retirar. `wally/CLAUDE.md:20` lista 6 habilidades, pero hay 9 (faltan `knowledge`, `rust`, `sentinel`). | doc desfasada | bajo | S | `wally/cli.ts:7` · `ls wally/skills` (9) · `server/legacy.go:24` |
| W6 | `bin/aistudio usage` titula «AI Studio por la web» pero mezcla deepseek, chatgpt, groq y kimi en `aistudio-uso.jsonl`. Hace falta un `--provider`, o que el título diga «modelos por la web». | doc/CLI | bajo | S | Salida de `bin/aistudio usage --days 30` (filas `deepseek-web`, `chatgpt-web`, `groq-web`, `kimi-web`) |
| W7 | `bin/aistudio` sin argumentos desde un agente (stdin no-TTY) sale con rc 2 y el uso de `ask`. En una terminal sale la ayuda con rc 0. El mismo comando da resultados distintos según quién lo corre. | CLI | bajo | S | `bin/aistudio:14` (`if [ -t 0 ]`). Medido: rc=2 con `</dev/null` |
| W8 | Proveedores escondidos (DeepSeek, ChatGPT, Groq, Kimi): siguen su código de pool y modelos, sus nombres en la interfaz y sus recetas. «Deshabilitados, no borrados» fue decisión de Miguel; anotarlo con fecha de revisión para que no quede para siempre. | muerto | bajo | — | `wally/server/config.go:50,166` · `src/App.vue:192,277` |

Arreglos triviales y seguros:
- W1: que `pendingTopics` use `a.blobsAtMain(ctx, all)` como `listAgents`.
- W3: cambiar la descripción de `make wally` y la línea del CLAUDE.md raíz.
- W5: `--skill pruebas` → `--skill sandbox`.
- W2: sumar `bin/kimi` con su ⚠ a la tabla de modelos por la web.
- W4: un solo envoltorio con enlaces, o copiar el `case` de `bin/aistudio` que rechaza la palabra desconocida.

---

### point

Dice dónde tocar en una captura con Qwen3-VL-4B en un llama-server propio (:5251) que se levanta y se apaga solo.

Mediciones:
- `bin/point` → 1,03 s (recompiló) → ayuda, rc 0.
- `--help` / `help` → 0,02 s.
- `bin/point status` → 0,03 s → «apagado».
- `bin/point point/eval/tasks.png '¿Dónde edito la tarea Revisar inventario?' --json` → **6,5 s en frío** (3,4 s del modelo) → `{"found":true,"x":857,"y":194}`. Correcto: la caja real del eval es x 823–891, y 176–213.
- `bin/point stop` → apagado.
- `go test ./point` → OK.
- RSS del llama-server: **4,5 GB**.

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| P1 | **Dos llama-server con el MISMO modelo**: point (:5251, `-c 8192`) y minutes-vision (:5252, `-c 16384`) cargan cada uno Qwen3-VL-4B. Si los dos están arriba, son ~9 GB de memoria. Point además reimplementa a mano lo que `lib/llamaserve` ya hace: `ensure`, `serve`, `touch`, `stop`, ~120 líneas. Si usara `llamaserve.Spec` con una sola spec «qwen3vl» compartida, se carga una vez y se borra el código repetido. | duplicado · lento | medio | M | `point/main.go:249-371` contra `lib/llamaserve/llamaserve.go:64-127`. `minutes/summarize.go:360-368` (`visionPort = 5252`, mismo GGUF). `ps` → RSS 4.539.696 KB |
| P2 | La doc dice «ocupa ~3 GB de memoria» y medí 4,5 GB de RSS. | doc desfasada | bajo | S | `ps -o rss` del llama-server de point |
| P3 | **`bin/point` decide si recompilar mirando sólo `point/` y `lib/models`, pero el binario depende también de `lib/machine`.** Un cambio ahí deja un binario viejo sin aviso. Pasa lo mismo en `bin/models` y `bin/minutes` (ver M3); `bin/pg` mira todo `lib/`. | riesgo | bajo | S | `bin/point:10` · `go list -deps ./point` → `lib/machine`, `lib/models` |
| P4 | No hay un comando para saber qué servidores de modelos están arriba ni cuánta memoria usan: point :5251, minutes-vision :5252, speech :5253/:5255 y knowledge :5250. Sólo existe `bin/point status`, y `bin/cockpit doctor` no los nombra. | CLI que falta | medio | M | `grep -i 'speech\|llama\|5251' cmd/cockpit/main.go` → nada |

Arreglos triviales y seguros:
- P3: en `bin/point`, `find "$root/point" "$root/lib"` como `bin/pg`.
- P2: corregir «~3 GB» por «~4,5 GB».

---

### speech (`speech/`, `lib/speech`, `lib/llamaserve`)

Servidores de python para Libra-TTS (:5253) y Cohere ASR (:5255), que se levantan a pedido por `lib/llamaserve`. `lib/llamaserve` también levanta el llama-server de knowledge (:5250) y el de minutes-vision (:5252).

Mediciones:
- `go test ./lib/speech ./lib/llamaserve` → 0,8 s. OK, pero `llamaserve` **no tiene pruebas** y las pruebas en vivo se saltan sin `SPEECH_LIVE=1`.
- `ast.parse` de `tts_server.py` y `asr_server.py` → OK.
- Salud de los puertos: 5250, 5253 y 5255 apagados; **5252 contesta 200 y no es Minutes** (ver S1).

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| S1 | **`Healthy()` acepta cualquier 200 en `/health`.** Hoy **:5252 lo ocupa el Vite de Flow** (`strictPort`), que contesta `index.html` con 200 a cualquier ruta. Con Flow abierto, Minutes cree que su modelo de visión está listo, no lo levanta y le manda los pedidos de chat a Vite. Al revés, con minutes-vision arriba, Flow no arranca. Habría que verificar el cuerpo (llama-server devuelve `{"status":"ok"}`) y mover uno de los dos puertos. | roto | **alto** | S | `lsof -iTCP:5252 -sTCP:LISTEN` → `node 84333` (cwd `my-tools/flow`). `curl :5252/health` → `<!doctype html>`. `lib/llamaserve/llamaserve.go:43-51`. `minutes/summarize.go:360`. `flow/vite.config.js:9`. `.claude/launch.json:423` |
| S2 | **`Ensure` arranca un segundo servidor si `/health` tarda más de 2 s.** El de Libra atiende en UN hilo (`HTTPServer`, a propósito), así que durante una síntesis larga `/health` no contesta. Entonces `Ensure`: (a) trunca el `server.log` del servidor vivo (`O_TRUNC`), (b) lanza otro proceso que choca con el puerto y muere, y (c) **pisa el `pid`** con el del muerto. `Stop()` queda apuntando a un pid ajeno o reciclado. | riesgo | medio | S | `llamaserve.go:66-94` (`Healthy` con `Timeout: 2s`, `O_TRUNC`, `WriteFile(pid)`). `speech/tts_server.py:80` (`HTTPServer`) |
| S3 | El comentario de `commandTTL` justifica una caché de 10 min con «models.Scan … ~13 s», pero `models.For` usa `Locate` desde el 2026-12-10. La caché ya no hace falta, y deja 10 min sin notar un modelo recién instalado o borrado. | doc desfasada · muerto | bajo | S | `lib/speech/speech.go:52-54` · `lib/models/registry.go:154-175` |
| S4 | No hay una vista central de puertos: los de fondo (5250-5255) y los de las apps de práctica (5206-5208, 5220) no están en `.claude/launch.json`, que es donde se ven los demás. Así nacieron S1 y J4. Hace falta un test o un `make ports-check` que junte `launch.json`, `jarvis/apps/*/app.json` y las constantes `Port:` de Go. | CLI que falta | medio | M | `.claude/launch.json` (5220 office, 5252 flow) · `jarvis/apps/inventory/app.json` · `minutes/summarize.go:360` · `lib/speech/speech.go:41,45` |
| S5 | Whisper de respaldo está implementado dos veces: `chat/server/dictation.go` y `minutes/transcribe.go`, cada uno con su `findTool("whisper-cli")`, su búsqueda en el registro y su manejo de errores. Podría vivir en `lib/speech` como `speech.Whisper`. | duplicado | bajo | M | `minutes/transcribe.go:274` · `chat/server/dictation.go:77` |

Arreglos triviales y seguros:
- S1: que `Healthy` compruebe que el cuerpo contiene `"ok"` o es JSON.
- S2: subir el timeout de `Healthy` dentro de `Ensure`, o mirar si el puerto está tomado antes de lanzar, y no truncar el log ni pisar el `pid` si el lanzamiento falla.
- S3: corregir el comentario.

---

### models (`models/registry.json`, `lib/models`, `cmd/models`, `bin/models`)

Registro de qué modelo usa cada herramienta, y un CLI para listar, ver lo que no se usa, dar rutas, borrar y reemplazar.

Mediciones:
- `bin/models` / `--help` → 0,6 s (recompiló) / 0,02 s.
- `bin/models list` → **4,8 s** → 17 modelos, 19,7 GB.
- `bin/models unused` → 2,2 s → **6 modelos, 9,1 GB sin uso**: `Unlimited-SVG-mlx-8bit` 3,9 GB, `env:audio8` 3,5 GB, `env:unlimited-svg` 1,0 GB, `tessera`, `indra`, `indra-ocr`.
- `bin/models path point` → **2,1 s**.
- `bin/models path minutes` → 2,2 s.
- `bin/models path chat` → 1,3 s.
- `bin/models path speech` → rc 1, «speech no está instalado».
- `go test ./cmd/models ./lib/models` → OK.
- Verifiqué que las 10 fuentes (`source`) del registro existen, y que los 6 modelos sin uso no aparecen en el código (sólo en `news/*.json`).

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| M1 | **`bin/models path` mide toda la caché (`models.Scan`) para devolver una ruta**: tarda 1,3–2,2 s en caliente y, según la propia doc, 6–13 s en frío. Es justo el camino que la doc ofrece a las herramientas que no son de Go («la piden con `bin/models path`»). `models.For`/`Locate` ya lo resuelve sin medir. | lento | medio | S | `cmd/models/main.go:109-113` (`models.Scan(roots)` en `path`) · `models/CLAUDE.md:22-23` |
| M2 | **El dictado del chat busca Whisper con `models.For(…, "chat", "")`**, que devuelve el PRIMER uso de `chat` en el registro. Hoy es Whisper por el orden de `registry.json`; si alguien reordena el archivo o pone Libra o Cohere primero, el dictado le pasa a `whisper-cli` la carpeta de Libra. Minutes ya pide el modelo por nombre. | riesgo | medio | S | `chat/server/dictation.go:68` contra `minutes/transcribe.go:61` (`"openai/whisper-large-v3-turbo"`). `lib/models/registry.go:154` («Con model vacío, el primer uso») |
| M3 | **`bin/models` y `bin/minutes` no recompilan si cambia `lib/machine`**, del que dependen. | riesgo | bajo | S | `bin/models:10` · `bin/minutes:9` · `go list -deps ./cmd/models ./minutes` → `lib/machine` |
| M4 | **No hay una prueba que compare el registro con el código.** La regla «el modelo se agrega al registro en el mismo commit; si no, `unused` lo ofrece para borrar» no la vigila nadie. Una prueba que busque `models.For(…, "<tool>", "<modelo>")` y `speech.*("<tool>")` y exija su par en `registry.json` evitaría borrar el modelo de una herramienta que sí lo usa. | riesgo | medio | S | `grep 'source' lib/models/models_test.go cmd/models/main_test.go` → nada. Llamadas: `point/main.go:45`, `minutes/diarize.go:61`, `summarize.go:363`, `transcribe.go:61`, `sentinel/server/forecast.go:54`, `cmd/knowledge/semantic.go:75`, `lib/speech/speech.go:75` |
| M5 | `bin/models path speech` responde «speech no está instalado» cuando lo que pasa es que `speech` no está en el registro: la doc dice que no es una herramienta. Un agente lee «falta instalar». | CLI | bajo | S | `cmd/models/main.go:126` (mismo mensaje para «no es clave ni herramienta» y para «no está en disco») |
| M6 | **Hay 9,1 GB sin uso** en la Mac (experimentos de News: Unlimited-SVG, audio8, tessera, indra). Según la regla de Miguel, «lo que no está en el registro no lo usa nadie»: candidatos a `bin/models rm` (lo decide él). | disco | medio | S | `bin/models unused` → «6 · 9.1 GB sin uso» |

Arreglos triviales y seguros:
- M2: `models.For(models.FindRoot(), "chat", "openai/whisper-large-v3-turbo")`.
- M1: que `path` use `models.Locate` por clave.
- M3: `find "$root/lib"` en los envoltorios.
- M5: distinguir «no está en el registro» de «no está instalado».

---

### Minutes

Graba una reunión (pantalla, micrófono y sistema), transcribe en la Mac con Cohere (Whisper de respaldo), separa quién habla con Nemotron y arma el resumen con Haiku por `claude -p`. CLI pensada para agentes, con códigos de salida.

Mediciones:
- `bin/minutes` / `--help` → 0,06–0,11 s, rc 0.
- `bin/minutes status` y `status --json` → 0,06 s.
- `bin/minutes list` → 0,06 s → 8 grabaciones, todas de prueba; la última es del 2026-11-25.
- `bin/minutes search --q credito` → rc 4 (bien).
- `bin/minutes search meeting` (posicional) → rc 0, 3 resultados.
- `bin/minutes show --json` y `context` → 0,05 s.
- `bin/minutes show nope` → rc 4.
- `bin/minutes foo` → rc 2.
- `go test ./minutes` → 0,58 s, OK. Las pruebas de Cohere en vivo se saltan sin `SPEECH_LIVE`.

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| Mi1 | **El modelo de visión usa el puerto 5252, el de Flow** (detalle en S1). Con Flow abierto, `summarize` le habla a Vite: las pantallas salen sin análisis o el paso falla. | roto | **alto** | S | `minutes/summarize.go:360` · `lsof :5252` → Vite de Flow |
| Mi2 | La descripción de `make minutes` dice «transcripción en vivo con Whisper» (desde el 2026-12-10 es Cohere) y sólo nombra `CMD=start\|stop\|status\|live\|list\|open\|summarize`. Para un agente faltan `show`, `context`, `search` y `wait`, y `make minutes CMD=search` sale con rc 2 porque no hay variable para `--q`. | doc desfasada · CLI | medio | S | `Makefile:147-148` · `bin/minutes help` |
| Mi3 | La sección «Lo que falta» de `minutes/CLAUDE.md` dice «…y, si hace falta, diarización», que ya existe desde el 2026-11-23 (la sección «Quién dijo qué»). «Cortar por voz» y «Lo que inventa Whisper» hablan de Whisper como si fuera el motor principal. | doc desfasada | bajo | S | `minutes/CLAUDE.md` (últimas líneas, §«Lo que falta») · §«Quién dijo qué» |
| Mi4 | `context --max-chars N` recorta sólo lo dicho, no el total: con `--max-chars 2000` salieron 4.180 bytes, y con 400, 726 (la reunión entera). Un agente que lo usa para no pasarse de un tope se pasa. | CLI | bajo | S | `bin/minutes context 2026-11-23_20-25-00 --max-chars 2000 \| wc -c` → 4180. `minutes/agent.go:354` |
| Mi5 | Whisper de respaldo repetido con el chat (ver S5), y el resumen local usa su propio llama-server en vez del de point (ver P1). | duplicado | bajo | M | `minutes/transcribe.go:274` · `summarize.go:362-368` |
| Mi6 | Las 8 grabaciones son de prueba (la última del 2026-11-25) y el CLAUDE.md raíz manda a `bin/minutes search` para «¿se habló de X en una reunión?». Un agente que busca algo real va a recibir rc 4 casi siempre: «menos se lee igual que no existe». Conviene que `search` sin resultados diga cuántas grabaciones hay y de qué fechas. | CLI | bajo | S | `bin/minutes list` · `bin/minutes search --q credito` → rc 4 sin contexto |

Arreglos triviales y seguros:
- Mi2: actualizar la descripción de `make minutes` (Cohere; `show`, `context`, `search`, `wait`) y pasar `Q=` como `--q`.
- Mi3: borrar «y, si hace falta, diarización» de «Lo que falta».
- Mi6: sumar al mensaje de rc 4 «(N grabaciones, de F1 a F2)».

---

### Office

Llamada en papel cortado y editor de personajes (estáticos, servidos por `serve.py`), un CLI que genera personajes y el paquete que copia el chat.

Mediciones:
- `node office/cli/character.mjs --help` → 0,07 s → **lista opciones, no el uso**.
- `node office/cli/character.mjs` (sin argumentos) → 0,07 s → **escribió `office/generados/personaje/`** (ver el aviso al principio).
- `node --check` de `cli/character.mjs`, `package/build.mjs`, `generation/sheet.mjs` y `characters.js` → OK.
- `require('./office/characters.js')` → 13 exportaciones.
- `make office` no se corrió (levanta un servidor). Con `lsof` vi que su puerto (:5220) ya está tomado.

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| O1 | **`make office` (:5220) choca con el Inventario de Jarvis (:5220)**, que hoy sirve `jarvis-server`. | roto | medio | S | `Makefile:414-415` · `jarvis/apps/inventory/app.json:3` · `lsof -iTCP:5220` → `jarvis-se` |
| O2 | **El CLI escribe en `office/generados/`, que no está en el `.gitignore`**, mientras su encabezado, el Makefile y la doc dicen `office/generated/` (que sí lo está). Además, sin argumentos no muestra la ayuda: genera un personaje por defecto. Cada corrida deja archivos sin seguimiento en el worktree que comparten varias sesiones. | roto | medio | S | `office/cli/character.mjs:120` (`join(office, 'generados', slug)`) contra `:14` («office/generated/») · `git status` → `?? office/generados/` |
| O3 | **El 42 % de `office/CLAUDE.md` (9,4 KB de 22) documenta la videollamada y las VOCES DEL CHAT** (ElevenLabs, sincronización, presupuesto, efectos), y `chat/CLAUDE.md` no las nombra (0 menciones de ElevenLabs o Libra). Un agente que toca `chat/server/voice*.go` lee `chat/CLAUDE.md` y no las encuentra. Encima se contradice con speech: dice que el ▶ «ahora lee con ElevenLabs», cuando desde el 2026-12-10 lee Libra. | doc desfasada · mal ubicada | medio | M | `office/CLAUDE.md:123-213` · `grep -ci 'elevenlabs\|libra' chat/CLAUDE.md` → 0 · `speech/CLAUDE.md` (tabla: «la videollamada y el ▶ del chat») |
| O4 | Nombres de carpetas viejos en la tabla de arriba de la doc: `paquete/` (es `package/`) y `generacion/` (es `generation/`). | doc desfasada | bajo | S | `office/CLAUDE.md:11,13` |
| O5 | `generation/sheet.mjs` lee `GEMINI_API_KEY` parseando `connectors/.env` a mano (la regla raíz es llegar por `bin/pg`) y, sin argumentos, genera «wario» y gasta la API. | riesgo · duplicado | bajo | S | `office/generation/sheet.mjs:13-16,47` |
| O6 | `make office-package` no limpia `dist/`: queda `ejemplo.html` de antes del renombre (2026-11-13). La copia del chat (`chat/src/characters/office-characters.js`, del 30/11) es distinta de `package/dist` (del 18/11): la de `dist` quedó atrás de `characters.js` (30/11). | muerto | bajo | S | `ls office/package/dist` → `ejemplo.html` + `example.html` · `cmp` → «differ» |

Arreglos triviales y seguros:
- O2: `'generados'` → `'generated'` en `character.mjs:120`, y que sin argumentos muestre el uso. Además, borrar a mano el `office/generados/` que dejé.
- O4: `paquete/` → `package/`, `generacion/` → `generation/`.
- O1: cambiar el puerto por defecto de `make office` (o el del Inventario).
- O6: `rmSync(dist, {recursive: true, force: true})` antes de armar el paquete.
