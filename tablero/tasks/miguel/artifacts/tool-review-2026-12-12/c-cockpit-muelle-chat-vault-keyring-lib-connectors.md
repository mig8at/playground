# Revisión · tanda C (Cockpit, Muelle, chat, Llavero, keyring, lib/, connectors/)

Fecha: 2026-12-12 · repo `/Users/miguelochoa/Desktop/CREDITOP/my-tools` en `main` (91b4b762a) · todo de sólo lectura.
No se editó, creó ni borró nada en el repo; no se mandó ningún mensaje ni se levantó o reinició ningún servidor.

## Mediciones de la tanda

| comando | tiempo | resultado |
|---|---|---|
| `bin/cockpit doctor` | 1,2 s | exit 1 · 4 fallas: 3 perfiles AWS vencidos (`dev`, `internal`, `prod`) y `daily` («la última corrida terminó con código 1») |
| `bin/cockpit doctor --json` | 0,9 s | exit 1 · claves `checks`/`failed`/`ok`; cada fila `group,name,state,detail,ms,expires` (sin un campo `fix`) |
| `bin/cockpit status` · `status --json` · `apps` | 0,03 s c/u | ok; 15 arriba, 7 apagadas |
| `bin/cockpit logs <app> --lines 1` | instantáneo | lee el log equivocado en jarvis/tempo/wally/knowledge (abajo) |
| `make keyring` | 6,5 s | exit 1 (make: Error 1) · 35 ok · 1 «por vencer» · 5 fallan (AWS ×3, gemini 401, daily) |
| `make keyring ONLY=background` | 2,8 s | imprime igual la matriz entera de AWS antes |
| `go run ./keyring/server -only canon` (y `-only netwrk`) | 0,1 s | 0 filas, exit 0 |
| `bin/repos list` | 4,7 s en frío · 1,8 s en caliente (`--json`) | ok, 35 repos |
| `bin/repos show legacy-backend` · `show legacy-application` | 2,0 s c/u | ok |
| `bin/repos changes frontend-monorepo` | 1,9 s | ok |
| `bin/repos prs` | 0,03 s (caché) | 12 PRs abiertos, 10 en `bad:` (casi todos por conflicto, de hace más de 100 días) |
| `bin/repos show nonexistent` | — | exit 3 con la lista de nombres (bien) |
| `bin/pg --help` | instantáneo | 312 líneas; `pg help <prefijo>` filtra |
| `bin/pg model info` | 0,03 s | aistudio, «listo» |
| `bin/pg vault list` / `--json` | 0,02 s | 34 llaveros, 457 llaves, 493 líneas (sólo nombres y huellas) |
| `bin/chat help` · `inbox` · `history '#oficina' -n 3` | 0,03 s · 1,65 s la primera y 0,02 s después · 0,03 s | ok |
| `go vet` (cmd/cockpit, cmd/pg, repos/server, chat/..., vault/server, keyring/..., lib/..., connectors/...) | 0,8 s | limpio |
| `go test` (repos/server, lib/..., cmd/cockpit, cmd/pg, keyring/..., vault/server, connectors/...) | 18 s | todo pasa |

---

### Cockpit (cockpit/, cmd/cockpit, lib/cockpit, bin/cockpit)

La app de escritorio (Tauri) que junta las interfaces de my-tools, y su CLI: ver qué apps están arriba, revisar qué se puede
usar (doctor), leer logs, reiniciar y avisar.
Medición: `doctor` 1,2 s (exit 1) · `doctor --json` 0,9 s · `status`/`apps` 0,03 s · `logs` instantáneo.

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| 1 | **Los binarios de fondo quedan viejos y nadie lo dice.** La daily corre un binario del 18/11 que todavía no conoce `aistudio` ni `lib/notice`: sigue usando Claude (falla con 401 o timeout) y avisa por osascript. `doctor` sólo ve «terminó con código 1». Lo mismo pasa con wally (binario del 21/11, 3 archivos fuente más nuevos) y sentinel (09/12, 4 más nuevos). Hace falta una fila «binario más viejo que su código» en `keyring/check/background.go` | roto | alto | M | `tablero/server/bin/daily` con fecha 18/11 14:20, y 12 archivos fuente más nuevos en `lib/background`, `lib/cockpit`, `lib/notice`, `connectors/claude` y `connectors/gemini`. `~/Library/Logs/my-tools-daily.log` muestra «daily: Claude: el puente de canon contestó 401» y «aviso por osascript», aunque `~/.config/creditop-cockpit/settings.json` tiene `"backgroundModel": "aistudio"` |
| 2 | **La sección «Modelo» de Cockpit no ofrece el modelo por defecto.** `MODEL_CHOICES` sólo tiene claude y gemini. Con aistudio elegido (lo de hoy) no queda ninguna opción marcada, y si Miguel cambia a otro no puede volver a aistudio desde la interfaz. Si no hay estado, cae a `'claude'` | roto | alto | S | `cockpit/shell/index.html:768-771` (`MODEL_CHOICES`) y `:807` (`modelState?.model \|\| 'claude'`). En cambio `lib/cockpit/settings.go:30` dice `DefaultBackgroundModel = "aistudio"` |
| 3 | **`bin/cockpit logs` lee la copia de Cockpit y no el servidor de fondo** en jarvis, tempo, wally y knowledge. `logFiles` sólo mapea chat, sentinel y correo. Además la cabecera da la hora sin la fecha: «15:21:10» era del día anterior | roto | alto | S | `cmd/cockpit/main.go:238-242`. `bin/cockpit logs tempo` leyó `cockpit-tempo.log` (11/12 10:34) y no `tempo.log` (12/12 16:26); jarvis leyó `cockpit-jarvis.log` (11/12) y no `my-tools-jarvis.log` (hoy). `bin/cockpit logs daily` contesta «no hay registro» aunque existe `my-tools-daily.log` |
| 4 | **`restart chat` con el chat de fondo da un consejo equivocado.** El chat no está en el mapa `background`, así que el pedido va a Cockpit, que contesta «el chat lo cuida Cockpit solo». Con el LaunchAgent puesto, quien lo cuida es launchd y lo que corresponde es `make chat-install`. La pestaña Apps de la interfaz repite la misma frase | doc desfasada · CLI que falta | medio | S | `cmd/cockpit/main.go:316-323` (sin `chat`) · `cockpit/src-tauri/src/main.rs:508-509` · `cockpit/shell/index.html` (pestaña Apps: «El chat lo cuida Cockpit solo») |
| 5 | **El arreglo de AWS que sugiere doctor no anda tal como está.** Dice «`aws sso login`» sin perfil, y `[default]` en `~/.aws/config` no tiene `sso_session`; los perfiles `dev`/`prod`/`internal` comparten una sola sesión SSO. Debería decir `aws sso login --profile dev` (o `--sso-session …`). Además el JSON no trae el arreglo en un campo aparte: un agente lo tiene que sacar del texto | riesgo · CLI que falta | medio | S | `keyring/check/probes.go:194-196`. La salida de `doctor --json` no tiene `fix` |
| 6 | **La lista de servicios de fondo está copiada en tres lugares**: el mapa de `cmd/cockpit` (label, target y puerto), el `launchagent.Agent` de cada servidor y `installTargets` del keyring. Los labels no siguen un mismo patrón (`com.creditop.sentinel`, `.correo`, `.tempo`, `com.creditop.tablero.pulso`, el resto `com.creditop.my-tools.*`), y el pulso escribe su propio plist en vez de usar `lib/launchagent` | duplicado | medio | M | `cmd/cockpit/main.go:316-323` · `sentinel/server/agent.go:16` · `tempo/server/main.go:491` · `correo/server/main.go:231` · `keyring/check/background.go:44-46` · `tablero/server/cmd/pulse/main.go:402-439` |
| 7 | **`bin/cockpit` no se recompila cuando cambia una de sus dependencias.** Sólo mira `cmd/cockpit`, `lib/cockpit` y `lib/notice`, pero también importa `keyring/check` (todas las sondas de doctor), `chat/cli`, `lib/background`, `lib/text` y ~10 `connectors/*`. Un cambio en una sonda no entra hasta que se toca otro archivo. Lo mismo `bin/repos`, que no mira `connectors/atlassian`, `connectors/env` ni `lib/text`. Hoy no estaban viejos, pero la regla está incompleta | riesgo | medio | S | `bin/cockpit:6` · `bin/repos:13`. Lo comprobé con `go list -deps ./cmd/cockpit` |
| 8 | **La documentación del modelo de fondo quedó vieja**: dice «Claude por defecto … o Gemini por su API» | doc desfasada | medio | S | `cockpit/CLAUDE.md:243`. La realidad: `lib/cockpit/settings.go:30` |
| 9 | En `status`, la columna de id corre las filas con ids de más de 10 caracteres (`wa-templates`, `marketplace`) | doc/CLI menor | bajo | S | `cmd/cockpit/main.go:135` (`%-10s`); en la salida, «wa-templates Eco        apagada» |
| 10 | Los tiempos de doctor no coinciden: la ayuda dice «~3 s», el CLAUDE.md «~4 s», y se midió 1,2 s. `session fake` está en el CLAUDE.md pero no en la ayuda | doc desfasada | bajo | S | `cmd/cockpit/main.go` (texto de ayuda) · `cockpit/CLAUDE.md` §Manejarlo · `cmd/cockpit/session.go:68` |

**Arreglos triviales y seguros**
- Agregar `"chat": {"com.creditop.my-tools.chat","chat-install","127.0.0.1:5185"}` al mapa `background` (`cmd/cockpit/main.go:316`).
- Completar `logFiles`: jarvis → `my-tools-jarvis.log`, wally → `my-tools-wally.log`, knowledge → `my-tools-knowledge.log`, tempo → `tempo.log`, daily → `my-tools-daily.log`. Y poner la fecha en la cabecera (`01/02 15:04:05`).
- Agregar `{id:'aistudio', …}` a `MODEL_CHOICES` y usar `'aistudio'` como valor de respaldo (`cockpit/shell/index.html:768-807`). Pide `make cockpit`.
- `status` con `text/tabwriter`, o con el ancho calculado de la lista.
- `cockpit/CLAUDE.md:243`: aistudio por defecto.
- En `bin/cockpit` y `bin/repos`, detectar lo viejo con `go list -deps` (o simplemente `go build`, que con la caché tarda ~0,3 s).

---

### Muelle (repos/, bin/repos)

Lista los repos de `~/Desktop/CREDITOP/github` y my-tools, con su base, tus ramas y PRs, lo que cambió y su diff, la consola y
el botón para ponerlos al día.
Medición: `list` 4,7 s en frío / 1,8 s en caliente · `show` 2,0 s · `changes` 1,9 s · `prs` 0,03 s · error de nombre: exit 3 con la lista.

**Sobre `updateClean`** (commit 68adadec5 del 11/12, `repos/server/git.go:418-428`): la idea está bien (trae de GitHub y
no mueve un repo con archivos sin commitear) y tiene prueba (`update_test.go`, pasa). Tiene tres huecos, que son los
puntos 1 a 3.

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| 1 | **La consola no tiene el comportamiento seguro del botón.** `bin/repos update <repo>` usa `update`, no `updateClean`: mueve un repo aunque tenga archivos sin commitear de otra sesión (git sólo se niega si chocan). Tampoco existe `update --all`, así que el botón no tiene equivalente por consola, cuando la regla es «CLI primero» | riesgo · CLI que falta | alto | S | `repos/server/cli.go:602-612` (`update(ctx, r.Path)`). Contra eso, `repos/server/main.go` postUpdate usa `updateClean` sólo cuando no hay `path` |
| 2 | **Si la guarda falla, deja pasar.** Cuando `git status --porcelain` da error, se ignora y el repo avanza igual. Debería saltarlo | riesgo | medio | S | `repos/server/git.go:424`: `if out, err := …; err == nil && out != ""` (con `err != nil` cae a `advance`) |
| 3 | **No mira si otra sesión acaba de usar el repo.** El CLAUDE.md pide revisar `git reflog -1 --date=iso` antes de mover un repo, pero `updateClean` no lo hace: un repo limpio en el que otra sesión commiteó hace un minuto se avanza igual | riesgo | medio | S | `repos/CLAUDE.md` (§regla «antes de mover uno, mirá cuándo se tocó») · `git.go:418-428` |
| 4 | **`show`, `changes`, `diff`, `update` y `base` recorren los 35 repos para encontrar uno**: 2 s y ~8 s de CPU por llamada. Se puede resolver la ruta primero (carpeta en `root` o my-tools) y escanear sólo esa | lento | medio | S | `repos/server/cli.go:244` (`scanAll`) se usa en las líneas 270, 326, 398, 485, 603 y 616. `bin/repos show legacy-backend` da 1,99 s real con 8,1 s de CPU |
| 5 | **En `list`, WORK dice «-» (nada tuyo) aunque PRS diga 3.** Pasa con legacy-backend (3 PRs) y frontend-monorepo (8): los PRs van a otra base o no tienen rama local. Un agente que filtra por WORK cree que no hay nada | doc desfasada · riesgo | medio | S | salida de `bin/repos list` (legacy-backend: `-` … `3`). El CLAUDE.md define `local · pr · -` sin esta salvedad |
| 6 | **Hay dos clientes para los PRs abiertos**: Muelle (GraphQL más una caché en `~/.cache/my-tools/repos-prs.json`) y Goldfish (`gh search prs --author=@me` y `gh pr list`) | duplicado | medio | M | `repos/server/prs.go:270` (`fetchOpenPRs`) · `goldfish/review/prs.go:290,325` |
| 7 | **Las rutas de los repos están escritas a mano** (`~/Desktop/CREDITOP/github` y `main-clones`), y no salen de `connectors/repos`, que se presenta como «fuente ÚNICA de los repos» y ya tiene `MainClonesDir()` | duplicado | bajo | S | `repos/server/main.go:52-59` · `repos/server/cli.go:122-130` · `connectors/repos/repos.go:1-5,124` |
| 8 | **Código muerto en la interfaz**: `fetchRepo` sólo se llama con `choose(path, true)`, y nadie llama a `choose` con `true`. Desde el cambio del 11/12, `POST /api/fetch` y `GET /api/guide` ya no tienen quién los use en la interfaz (la guía se guardó a propósito; `/api/fetch` quedó suelto) | muerto | bajo | S | `repos/src/App.vue:189,334-339` (la única llamada es `choose(r.path)` en `:23`) · `repos/server/main.go:98,100` |
| 9 | El CLAUDE.md dice «`list` tarda ~4 s»: en caliente son 1,8 s. Los números del PR («de 22 PRs, 15 en rojo») hoy son 12 y 10 | doc desfasada | bajo | S | mediciones de arriba · `repos/CLAUDE.md` §«El anillo» |

**Arreglos triviales y seguros**
- `git.go:424`: `if out, err := …; err != nil || out != "" { return skipped }`.
- `bin/repos update --all` (o `--clean`) que llame a `updateClean` en el mismo lazo de a 4 que usa el servidor. Y que `update <repo>` use `updateClean` salvo que se pase `--force`.
- Borrar `fetchRepo` y el parámetro `fetchFirst` de `App.vue`.
- En el CLAUDE.md, aclarar que WORK no cuenta los PRs de otra base.

---

### chat (chat/, bin/chat)

El chat del equipo: la app en Vue, su servidor en Go en :5185 como LaunchAgent, y `bin/chat` por consola, sobre el CLI
`playground`.
Medición: `help` 0,03 s · `inbox` 1,65 s la primera vez y 0,02 s después · `history '#oficina' -n 3` 0,03 s · `/api/history?after=0` devuelve 589 KB en 4 ms.

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| 1 | **Si el servidor no contesta, el CLI manda a `make cockpit`.** Ese target recompila Cockpit, lo cierra y apaga las apps que levantó: tarda minutos. Con el chat de fondo, lo que corresponde es `make chat-status`, `bin/cockpit logs chat` o `make chat-install` | riesgo · doc desfasada | alto | S | `chat/cmd/chat/main.go:~83`: «open Cockpit (`make cockpit`) or run `make chat`». `Makefile:174` (`make cockpit` cierra la app) |
| 2 | **El CLAUDE.md dice «Si :5185 no contesta, abrí Cockpit»**, pero con el LaunchAgent Cockpit espera 30 s antes de levantar su copia de respaldo | doc desfasada | medio | S | `chat/CLAUDE.md` (§Por consola, segunda viñeta) · `cockpit/CLAUDE.md` (`SIDECAR_GRACE`) |
| 3 | **El CLAUDE.md manda el llavero privado a «Cockpit (engranaje → Llavero)»**. Desde el 18/11 el Llavero es una app aparte | doc desfasada | bajo | S | `chat/CLAUDE.md:32` · `cockpit/CLAUDE.md` («El Llavero es una app de la barra desde el 2026-11-18») |
| 4 | **`bin/chat` no se recompila cuando cambia `go.mod`**, a diferencia de `bin/pg`, `bin/cockpit` y `bin/repos`. El binario es del 18/11 | riesgo | bajo | S | `bin/chat:7-8` |
| 5 | `history`, `follow`, `who` y `mentions` piden `/api/history` entero (`after=-1` o `0`) y filtran del lado del cliente. Hoy son 589 KB en local, así que es barato, pero crece sin tope | lento (futuro) | bajo | M | `chat/cmd/chat/main.go:102-106,486,525,606,645,716` |

**Arreglos triviales y seguros**
- Cambiar el mensaje de `call()` a: «the chat server is not answering: `make chat-status` · `bin/cockpit logs chat` (background) · `make chat` (UI dev)».
- `chat/CLAUDE.md`: «llavero personal: la app Llavero de Cockpit (`bin/pg vault`)» y «si :5185 no contesta: `make chat-status`».
- Agregar `|| [ "$root/go.mod" -nt "$bin" ]` en `bin/chat`.

---

### Llavero (vault/, lib/vault, bin/pg vault)

Las llaves privadas de Miguel, guardadas en llaveros y cifradas con su llave personal. `vault run` se las pasa a un comando
sin mostrarlas.
Medición: `bin/pg vault list` 0,02 s (34 llaveros, 457 llaves, 493 líneas) · `--json` 0,02 s. Sólo se miraron nombres; no se pidió ningún valor.

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| 1 | **La copia se desactualiza sin avisar.** 453 de las 457 llaves son del 18/11, y faltan llaves que los `.env` ya tienen. Comparé sólo los nombres: dev no tiene `SHOPIFY_POSTGRES_PASSWORD` ni `_SCHEMA`; prod no tiene `CANON_POSTGRES_*` (6); y `connectors/.env` tiene `FAL_KEY`, `TWILIO_ACCOUNTS` y `TWILIO_ALIANZA_*` (5) en ningún llavero. No hay un comando que lo detecte, y `vault run` usa lo viejo sin decir nada. Hace falta `vault diff --ring R --file .env` (por nombre y por huella) | riesgo · CLI que falta | alto | S | `bin/pg vault list --json` (fechas de `updated`) contra los nombres de `connectors/.env*` y `harness/.env.*`, comparados con un script de sólo nombres |
| 2 | **`import-env` cambia los nombres a mayúsculas sin decirlo.** `ECOMMERCE_TOKEN_8ffe96e2` (`harness/.env.qa`) quedó como `ECOMMERCE_TOKEN_8FFE96E2`, y `vault run` exporta un nombre distinto del que leen la tarea y el `.env` (la variable distingue mayúsculas) | riesgo | medio | S | `lib/vault/vault.go:271-282` (`EnvName` → `ToUpper`) · `tablero/tasks/integracion-shopify/context.jsonl:24` usa `$ECOMMERCE_TOKEN_8ffe96e2` |
| 3 | **No hay cómo buscar una llave por nombre.** Para saber en qué llavero está `TWILIO_AUTH_TOKEN` hay que leer las 493 líneas de `list`. Falta `vault find <NOMBRE>` (o `list --key`) | CLI que falta | medio | S | `cmd/pg/vault.go:38` (sólo `--ring`) |
| 4 | **`vault run` acepta un solo llavero**: para ambiente más servicio hay que anidar dos `vault run` | CLI que falta | bajo | S | `cmd/pg/vault.go:310` |
| 5 | **La ayuda de `vault list` todavía dice «Cockpit → engranaje → Llavero»** | doc desfasada | bajo | S | `cmd/pg/registry.go:156` |
| 6 | **Datos sueltos en el llavero**: uno vacío («Llavero nuevo»), y `FINANDINA_EXPERIAN` (8 llaves) que parece duplicar a «Finandina · Experian HC2» (5) | muerto | bajo | S | `bin/pg vault list --json` |

**Arreglos triviales y seguros**
- `cmd/pg/registry.go:156`: «el Llavero (app de Cockpit)».
- `list --key <texto>`, que filtre por nombre de llave (sin valores).
- Que `import-env` avise cuando el nombre normalizado difiere del original.

---

### keyring (keyring/, make keyring)

Las sondas de acceso (red, AWS, bases, Loki, PostHog, servicios, sesiones, agentes y servicios de fondo). Las corren
`make keyring` y, en su versión corta, `bin/cockpit doctor`. Todas leen, nada escribe (lo revisé en el código).
Medición: `make keyring` 6,5 s (exit 1) · `ONLY=background` 2,8 s · `-only canon` 0,1 s con 0 filas y exit 0.

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| 1 | **Un grupo que no existe da 0 filas y exit 0.** Un error de tipeo o el grupo viejo `canon` se leen como «todo bien», justo el caso de «menos se lee igual que no existe». La ayuda de make todavía ofrece `ONLY=canon`, que ya no existe | roto · doc desfasada | alto | S | `keyring/check/check.go:70-85` (`Select` no valida). `Makefile:114` («Canon sólo con ONLY=canon»). `go run ./keyring/server -only canon` → «0 ok · 0 por vencer · 0 fallan», exit 0 |
| 2 | **`ONLY=` no frena la matriz de AWS**: `make keyring ONLY=background` (el arreglo que sugiere el CLAUDE.md raíz) imprime antes 39 líneas de AWS. Con las credenciales vigentes, además hace una llamada List/Describe por servicio y perfil (24 × 3) | lento | medio | S | `Makefile:115` (siempre corre `-aws`) |
| 3 | **Las llamadas a AWS están repetidas.** `list-profiles` aparece tres veces y `sts get-caller-identity` en dos implementaciones (`awsAccount` y `awsProfile`). `make keyring` termina llamando a `sts` dos veces por perfil | duplicado · lento | medio | S | `keyring/check/aws.go:136,152,179` · `keyring/check/probes.go:78,115` |
| 4 | **El arreglo de la daily no lleva a la causa.** Sugiere `make daily-install` sin decir por qué falló, y no apunta al log (`~/Library/Logs/my-tools-daily.log`, que tiene el porqué). Tampoco se compara la edad del binario con su código (ver Cockpit #1) | CLI que falta | medio | S | `keyring/check/background.go:136-140` |
| 5 | **gemini da 401 hace 18 días**, y por eso `make keyring` sale siempre en 1. O se renueva la llave, o la sonda debería quedar en «no aplica» mientras gemini no sea el modelo elegido | ruido | medio | S | salida de `make keyring`: «✗ gemini HTTP 401: API key not valid» · `connectors/CLAUDE.md` («el 24/11 daba 401») |
| 6 | **El resumen cuenta todo `Warn` como «por vencer»**: el único warn es «listen del chat apagado» | doc/CLI menor | bajo | S | `keyring/server/main.go:66-71` |
| 7 | **La tabla del resultado se dibuja dos veces con código casi igual** (keyring y doctor) | duplicado | bajo | S | `keyring/server/main.go:64-` · `cmd/cockpit/main.go:384-405` |

**Arreglos triviales y seguros**
- En `Select`, devolver error con un grupo desconocido (y la lista de los que hay). Sacar «Canon sólo con ONLY=canon» del `Makefile:114`.
- `Makefile:115`: correr `-aws` sólo si `ONLY` está vacío o incluye `aws`.
- En el resumen, «%d avisos» en lugar de «por vencer».
- En el detalle de la daily: «→ `tail ~/Library/Logs/my-tools-daily.log`; si el binario es viejo, `make daily-install`».

---

### lib/ (background, launchagent, notice, shell, cliflags, text, machine, cockpit, vault)

Las librerías compartidas. Los importadores, contados con `git grep`: background 7, cliflags 13, cockpit 6, launchagent 12,
machine 11, notice 10, shell 5, text 10, vault 3. Ninguna está muerta.
Medición: `go vet` limpio · `go test ./lib/...` pasa (dentro de los 18 s de la tanda).

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| 1 | **aistudio sale «listo» sin comprobar nada.** `InfoFor` lo da por listo con sólo que exista `bin/aistudio` y no haya pausa: no pregunta si Chrome y la extensión de Jarvis están conectados. Doctor y `pg model info` dicen ✔ aunque lo agendado vaya a fallar | riesgo | medio | M | `lib/background/background.go:~93-108` (`st.Ready = true` sin sondear Jarvis :5203) |
| 2 | **`Ask` con un modelo desconocido devuelve vacío y sin error**: el `switch` no tiene `default` | riesgo | bajo | S | `lib/background/background.go` (`func Ask`, el switch de `out.Model`) |
| 3 | **El pulso escribe su propio plist y maneja launchctl por su cuenta** (bootout, bootstrap, kickstart) en vez de usar `lib/launchagent`, que usan los otros 12 | duplicado | bajo | M | `tablero/server/cmd/pulse/main.go:402-439` · `lib/launchagent/launchagent.go` |
| 4 | **La tabla de opciones viejas de `cliflags.Legacy` vale para todos los CLI a la vez**: `ver`→`show`, `en`→`epic`, `solo`→`only`. Si un CLI define después `-en` o `-solo` con otro sentido, se traduce sin que nadie lo note. No hay ni fecha de retiro ni un test que lo cuide | riesgo | bajo | S | `lib/cliflags/legacy.go:6-13` |

**Arreglos triviales y seguros**
- `default: return out, fmt.Errorf("modelo desconocido %q", out.Model)` en `background.Ask`.

---

### connectors/ (cmd/pg, bin/pg)

El cliente único por servicio y ambiente (SQL, Loki, PostHog, Jira, Slack, Drive, Gmail, Figma, Twilio, el modelo de fondo,
el llavero y el backoffice).
Medición: `bin/pg --help` instantáneo (312 líneas; `pg help <prefijo>` filtra) · `pg help model` · `pg sql --help` bien ·
`pg foo` → exit 2 con un mensaje claro · `model info` 0,03 s · `go test ./connectors/... ./cmd/pg` pasa.

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| 1 | **La ayuda de `model` no nombra el modelo por defecto.** Dice `pg model set claude\|gemini` y «Claude por el puente de canon, o Gemini por su API»: `aistudio` no aparece. `pg model info` sí dice `claude\|gemini\|aistudio` | doc desfasada | medio | S | `cmd/pg/registry.go:152,155` |
| 2 | **Hay credenciales de una base de prod que nadie lee**: `CANON_POSTGRES_*` (6 claves) en `connectors/.env.prod`. Canon salió de my-tools el 18/11 y `git grep CANON_POSTGRES` da 0. Conviene sacarlas del archivo (dárselo a Miguel: es un `.env` fuera de git) | riesgo · muerto | medio | S | `git grep -n CANON_POSTGRES` sin resultados · nombres en `connectors/.env.prod` |
| 3 | **La llave de Gemini por API está vencida desde el 24/11** (401). Es una de las tres opciones de `model set` y una sonda del keyring | roto | medio | S | `make keyring` («gemini HTTP 401») · `connectors/CLAUDE.md` |
| 4 | **El CLAUDE.md cita `canon.NewDB` para la base de Shopify**, y hoy es `pgreadonly.NewDB` | doc desfasada | bajo | S | `connectors/CLAUDE.md` §Shopify · `connectors/shopifyapp/db.go:15,153` |
| 5 | **Los comandos del tablero viven en `pg`** (`tasks`, `task stack`, `task block`, `worklog add`, `closeout`) y también como `make task-block`, `bitacora-add`… Son dos puertas para lo mismo, y la ayuda de `pg` crece hasta 312 líneas | duplicado | bajo | M | `bin/pg --help` (primeras 25 líneas) · `cmd/pg/tablero.go` |

**Arreglos triviales y seguros**
- `cmd/pg/registry.go:152,155`: «(el elegido: AI Studio por defecto, Claude o Gemini)» y `pg model set aistudio|claude|gemini`.
- `connectors/CLAUDE.md`: `canon.NewDB` → `pgreadonly.NewDB`.
- Avisarle a Miguel que borre `CANON_POSTGRES_*` de `connectors/.env.prod` (no lo toqué).

---

### Lo que más pesa (orden sugerido)

1. Los binarios de fondo viejos (daily, wally, sentinel) y doctor que no lo ve: la daily falla por eso.
2. La sección «Modelo» de Cockpit sin aistudio, y las ayudas de `pg model` y del CLAUDE.md de Cockpit que todavía dicen Claude.
3. `bin/cockpit logs`, que lee el log equivocado en 4 apps de fondo y no muestra la fecha.
4. `bin/repos update`, que no tiene la guarda de `updateClean` ni un modo `--all`; y la guarda que deja pasar cuando falla.
5. `keyring -only <grupo inexistente>`, que da «todo bien», y `ONLY=canon`, que sigue en la ayuda.

Además: `bin/chat` manda a `make cockpit` cuando el chat no contesta, y el Llavero se queda viejo frente a los `.env` sin un `vault diff`.
