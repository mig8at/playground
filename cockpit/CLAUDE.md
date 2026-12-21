# cockpit — la app de escritorio que junta las herramientas

Cockpit (`/Applications/Cockpit.app`, Tauri) es **donde Miguel mira las herramientas de my-tools**: una
barra de aplicaciones a la izquierda, como la de VS Code, y a la derecha cada herramienta en su panel. No
reemplaza a ninguna: cada app es la interfaz de siempre, servida por su propio servidor en localhost y
abierta en un iframe que queda vivo al cambiar de app, hasta que lleva una hora sin estar al frente (abajo, «Las apps
que no mirás se sueltan»). Lo que sigue vale para USARLO desde una sesión y
para CAMBIARLO; cómo se ve (tema, regiones) está en `tools/ui/CLAUDE.md`.

## Qué apps tiene

La lista vive en UN lugar: **`cockpit/apps.json`**, el registro único de las apps de my-tools (2026-12-12). Cockpit lo
lee al compilar (`src-tauri/build.rs` arma `APPS` de main.rs: un registro mal escrito frena el build, no el arranque), y
lo leen también la naming y los chequeos de la base visual (`tools/apps.mjs`, `tools/apps.py`; qué atributo usa cada uno:
`tools/ui/CLAUDE.md`). Tiene además las que no están en la barra pero se miden (keyring, office, captura, radar, point,
la extensión de Jarvis y la carcasa). `bin/cockpit status` dice cuáles están arriba.

| id (`bin/cockpit open <id>`) | qué es | carpeta | puerto · API | la levanta |
|---|---|---|---|---|
| `chat` | el chat del equipo | `chat/` | :5185 | de fondo (`make chat-install`); si no está instalado, Cockpit, adentro (Go, `chat-server`) |
| `tablero` | las tareas y el sprint | `tablero/` | :5191 · :8787 | `make tablero` |
| `harness` | el panel del harness | `harness/panel/` | :5195 | `make panel` |
| `jarvis` | Jarvis | `jarvis/` | :5202 · :5203 | `make jarvis` |
| `designer` | el visor de diseños de Figma | `visor/` | :5193 · :5194 | `make visor` |
| `ecommerce` | qué le pasó a una prueba de tienda | `ecommerce/` | :5178 · :5179 | `make ecommerce` |
| `sentinel` | el vigía de producción: entidades y comercios contra lo normal | `sentinel/` | :5210 · :5211 | `make sentinel`; su API también de fondo (`make sentinel-install`, ver `sentinel/CLAUDE.md`) |
| `goldfish` | tus PRs abiertos por repo y su validación Elephant-Goldfish (también de los PRs de otros) | `goldfish/` | :5216 · :5217 | `make goldfish` |
| `correo` | los correos de los remitentes que seguís en Gmail, con aviso de macOS | `correo/` | :5224 · :5225 | `make correo`; su API también de fondo (`make correo-install`, ver `correo/CLAUDE.md`) |
| `tempo` | Tempo: el motor de tiempo de la pantalla de notificaciones; trae de producción lo que pasa cada minuto a memoria y avisa cuando se cumple una regla | `tempo/` | :5256 · :5257 | `make tempo`; su API también de fondo (`make tempo-install`, ver `tempo/CLAUDE.md`) |
| `knowledge` | Knowledge: el vigía de `knowledge/`; mira main y la pone al día sola, paso a paso, como un workflow | `knowledge-flow/` | :5232 · :5233 | `make knowledge-flow`; su API también de fondo (`make knowledge-flow-install`, ver `knowledge-flow/CLAUDE.md`) |
| `wally` | el asistente y sus agentes, con Claude (el Bedrock de Creditop) o Gemini por su web (`bin/wally`); manda el numerito de las corridas automáticas que terminaron sin verse | `wally/` | :5228 · :5229 | `make wally` |
| `flow` | Flow: el simulador de cómo camina una solicitud (rieles CreditopX, delegado, agregador, redirect); para entender, no mide nada | `flow/` | :5252 | `make flow` |
| `news` | News: lo nuevo de Hugging Face cada semana, con lo más innovador, los modelos documentados y los papers en español | `news/` | :5240 · :5241 | `make news` |
| `sabueso` | Sabueso: comercios y entidades que no trabajan con Creditop, buscados en el registro mercantil, con su encaje y la relación con cada uno | `sabueso/` | :5244 · :5245 | `make sabueso` |
| `vault` | el Llavero: tus llaves que no se comparten, en llaveros como tarjetas, cifradas con tu llave personal; exportar e importar para otra máquina | `vault/` | :5236 · :5237 | `make vault` |
| `minutes` | Minutes: grabar una reunión sin tomar notas (pantalla, micrófono y sistema), la transcripción en vivo y un recordatorio que cruza lo dicho con lo visto | `minutes/` | :5248 · :5249 | `make minutes` |
| `pdf-studio` | PDF Mapper Studio: armar la plantilla PDF y el mapper de un documento de firma desde la referencia de la entidad; Claude lo maneja con `bin/studio` | `pdf-studio/` | :5260 · :5261 | `make pdf-studio` |
| `wa-templates` | Eco: los templates de WhatsApp de Twilio por grupo (cada cuenta con su número), en árbol por prefijo y como los ve el cliente. Prototipo | `wa-templates/` | :5264 · :5265 | `make wa-templates` |
| `marketplace` | Vitrina: la originación al revés, simulada; la persona escribe sus datos, se la perfila, cada entidad le pone un tope y cada producto muestra con qué entidades de su comercio se puede pagar. Prototipo | `marketplace/` | :5268 · :5269 | `make marketplace` |
| `candado` | Candado: el laboratorio del bloqueo de equipos; LB One simulado con estado, el merchant-gateways real en local contra él y el ensayo del cambio de IMEI (CORE-654) | `candado/` | :5272 · :5273 (y el gateway :5274) | `make candado` (necesita ministack en :4566) |
| `ariete` | Ariete: el banco de pruebas de seguridad, sólo contra el laboratorio local sellado; las campañas de pruebas (hoy seis, de la tarea de vulnerabilidades) con su veredicto y su evidencia, la arena de legacy-application, el candado del laboratorio y lo que el sumidero vio salir. Sólo mira: lo maneja Claude con `bin/ariete` | `ariete/` | :5284 · :5285 | `make ariete` |
| `monitor` | Monitor: qué gasta CPU y memoria en la Mac, agrupado por herramienta (las apps de Cockpit, los repos, Docker con sus contenedores, las apps de macOS), con la última hora y lo que lleva rato gastando. Sólo mira | `cockpit/monitor/` | :5290 | **Cockpit mismo, desde Rust** (`cockpit.internal`): no tiene servidor ni `make`; abajo |
| `repos` | Code (antes Muelle): la terminal, lo que cambió cada rama y su diff, en vez de VS Code; los repos de `~/Desktop/CREDITOP/github` y my-tools con su rama, si están atrasados y un botón para ponerlos al día (sin copias ni clones de knowledge); abajo, una consola con pestañas que arranca en my-tools | `repos/` | :5280 · :5281 | `make repos` |

En la barra el visor se llama **Designer**; por dentro la carpeta y sus `make` siguen siendo `visor`. Lo mismo **Code** (Muelle hasta el 2026-12-17), que
por dentro es `repos`.

## Cuáles usa Miguel, y cómo (2026-12-18)

Lo contó Miguel. Sirve para decidir qué queda prendido o a la vista, y en una limpieza qué se puede apagar, ocultar o
mover. Lo medido está en `bin/cockpit usage`, que se compara contra esto: una app de las primeras que no se abre en
semanas, o una de las últimas que sí se abre, merece la pregunta.

- **El día a día:**
  - **Harness**: la mesa de herramientas para probar en Creditop. Se usa a ratos: se prende para una prueba y después
    se apaga. Las dependencias las prende solo y el guardián las apaga.
  - **Knowledge**: cómo está construido Creditop (los servicios, qué hace cada uno, cómo se comunican). Sirve para
    darle contexto a Claude antes de una tarea.
  - **Tablero**: las tareas y la bitácora de cada día. Casi no gasta: escribe archivos. La interfaz se abre de vez en
    cuando, para leer.
  - **Jarvis**: el trabajo en el navegador, sobre todo en los paneles de VTEX y Shopify, que no son de Creditop.
  - **Chat**: las pruebas con QA y las soluciones que se pasan con los desarrolladores. Muy usado.
- **Por momentos:** **Designer** (el visor de Figma) es la base del trabajo de frontend, cuando lo haya. Al
  2026-12-18 la API estaba rota.
- **De casos puntuales, apagadas casi siempre:**
  - **Ecommerce**: se hizo para probar el canal de tienda.
  - **Flow**: entender visualmente cómo funciona la compañía. Casi no se abre. Un día podría pasar a knowledge, como
    su parte visual; no hay que borrarla.
  - **Tempo**: el prototipo de los paneles de la oficina. No es de uso diario.
  - Las demás que no figuran acá, mientras `bin/cockpit usage` no diga lo contrario.

Mimic contesta los proveedores en local desde el 2026-12-17, así que el harness levanta menos servicios propios para
probar.

## Quién levanta cada servidor (esto decide qué hacés antes de arrancar uno)

- **El chat corre de fondo** (`make chat-install`, desde el 2026-11-12): un LaunchAgent (`com.creditop.my-tools.chat`,
  binario `chat/bin/chat-server`) que junta el historial, avisa y contesta el llavero aunque Cockpit esté cerrado del
  todo o reinstalándose. Con él instalado Cockpit NO levanta el suyo; sólo de respaldo si el chat no contesta 30 s
  (`chat_agent_installed`, `SIDECAR_GRACE`). Sin él, el servidor viene adentro como antes: arranca con Cockpit, se
  vuelve a levantar si se cae y se apaga al salir. `make chat-status` · `make chat-uninstall`. `make chat` es sólo para
  desarrollar su interfaz.
- **Sentinel, Correo, Knowledge, Wally, Jarvis y Tempo también corren de fondo** (`make <app>-install`; todos con
  `lib/launchagent`). **Wally y Jarvis desde el 2026-11-18** (`com.creditop.my-tools.wally` · `.jarvis`): sus API andan
  con Cockpit cerrado o con la app oculta, así `bin/wally`, `bin/jarvis` y lo agéntico no dependen de la ventana. Cuando
  Cockpit abre la app con su `make`, el servidor de esa copia no choca: **espera el puerto** (`launchagent.Listen`) y la
  interfaz usa la API de fondo; si la de fondo se saca, toma el relevo.
- **`bin/cockpit restart <app>` de una app de fondo (el chat incluido) la recompila y la recarga** (`make
  <app>-install`), y reinicia también la copia de Cockpit si la tenía; sirve con Cockpit cerrado. Es el mismo comando de
  siempre para «que tome un cambio en su servidor».
- **Dos servidores de la misma app no se pisan**: el chat y Sentinel, si su puerto ya lo tiene otro de los suyos,
  esperan y toman el relevo cuando se suelta. Sólo el que escucha escribe el historial o lo guardado.
- **Las demás se levantan la primera vez que Miguel las abre** en la barra, con su `make <app>`, y se apagan
  al salir de Cockpit (todo su grupo de procesos). Su salida queda en `~/Library/Logs/cockpit-<id>.log`
  (el chat: `creditop-my-tools-chat.log`).
- **Si el puerto de una app ya contesta, Cockpit usa ésa y no la toca.** Vale en los dos sentidos: lo que
  levantaste vos en una terminal lo muestra Cockpit, y lo que levantó Cockpit ya te sirve a vos.
- ⚠ **Antes de levantar un servidor, mirá si ya está arriba** (`bin/cockpit status`, o el aviso COCKPIT del
  arranque de la sesión). Dos `make tablero` chocan por el puerto.
- **Una app que se cae vuelve sola.** Cockpit vigila cada 5 s las apps que se abrieron (`watchdog`): si una deja
  de contestar la tapa con un aviso y, tras 3 revisiones seguidas, la levanta de nuevo con su `make` y la
  recarga. Medido el 2026-11-11: el tablero, apagado a la fuerza, volvió en 16 s. Espera esas revisiones a
  propósito: un servidor que se reinicia solo (Vite al cambiar su config) deja el puerto un par de segundos.
- **Para que una app tome un cambio en su servidor Go: `bin/cockpit restart <app> --wait`.** Sin `--wait` el comando
  vuelve cuando la app SOLTÓ el puerto, no cuando levantó: lo que corra enseguida le pega a un servidor que no está.
  Apaga la de Cockpit, o la
  de una terminal sólo si el líder de su grupo de procesos es el `make` de esa app; si no, lo dice y no toca
  nada. No mates servidores a mano: nunca `pkill` con patrón, ni por puerto sin `-sTCP:LISTEN`.
- Lo que corre es el **código del working tree**: un cambio en el Vue de una app se ve al guardar (Vite); un
  cambio en su servidor Go pide reiniciar esa app. Sólo el chat y la carcasa piden reinstalar (abajo).

## Cockpit abre el texto y el código de la Mac (2026-12-18)

Miguel: «que Code sea la predeterminada para abrir archivos de texto, código…». Un doble clic en el Finder abre el
archivo en Code, en una pestaña del editor con colores (cómo lo edita: [`repos/CLAUDE.md`](../repos/CLAUDE.md)).

- **Cockpit declara los tipos** en su Info.plist (`bundle.fileAssociations` de `src-tauri/tauri.conf.json`): por tipo
  de contenido (texto plano, código fuente, scripts, JSON, YAML, XML, Markdown, CSV, CSS, JS, Python, PHP, Ruby) y por
  extensión los que macOS no conoce (`.go`, `.vue`, `.rs`, `.sql`, `.ts`, `.toml`, `.env`…). Con rango `Alternate`: por
  declararlos no le quita nada a otra app, sólo sale en «Abrir con».
- **`bin/cockpit editor on`** lo deja como la app de esos tipos (`cmd/cockpit/editor.go`, que compila y corre
  `scripts/default-editor.swift` con LaunchServices) y guarda antes qué app abría cada uno en
  `~/Library/Application Support/creditop-my-tools/editor-backup.json`. **`off`** los devuelve a esa app (a TextEdit si
  no había ninguna) y **`status`** dice cuál abre cada tipo. HTML y `.log` se declaran pero `on` no los toma: una
  página se mira en el navegador y un log suele pasar de los 5 MB que abre Code. ⚠ macOS puede pedir confirmación en
  una ventana suya para algunos tipos: la contesta Miguel; hasta entonces `status` los muestra con la app de antes.
  Después de reinstalar Cockpit no hace falta volver a correrlo: macOS recuerda la app por su id.
- **El camino del doble clic**: macOS le da los archivos a Cockpit (`RunEvent::Opened`, también si estaba cerrado);
  Rust los pone en una cola (`OPENED`, `take_opened_files`) y la carcasa los toma al arrancar o cuando llegan
  (`window.cockpitTakeOpened`), uno por uno con una pausa, y lleva a Code a `#/open?path=<ruta>`. Se anota en el
  historial de uso como un `link` a Code. Medido el 2026-12-18 con `open -a /Applications/Cockpit.app` y dos archivos
  (uno con espacios en el nombre): los dos en su pestaña, con colores.

## Manejarlo desde una sesión

`bin/cockpit` habla con el puerto de control de Cockpit. Sin Cockpit abierto lo dice y sale 1: no bloquea nada.

    bin/cockpit status [--json]        qué apps hay, cuáles están arriba y cuál está al frente
    bin/cockpit open <app> [ruta]      trae una app al frente, en una ruta
    bin/cockpit doctor [--json] [--all] ¿qué puedo usar AHORA? En 1–3 s: red, AWS, sesiones (playground, gh, asesores de
                                       prueba), el modelo de fondo, Cockpit y sus apps, y los servicios de fondo.
                                       Sirve con Cockpit cerrado; sale 1 si algo falla. Son las sondas rápidas del
                                       llavero (`keyring/check`, grupo `agent` incluido); `--all` es `make keyring`.
                                       En `--json`, una fila que se arregla con un comando lo trae en `fix`
    bin/cockpit ensure <app>           que esté arriba, SIN traerla al frente ni tocar una que ya anda; vuelve cuando
                                       contesta (hasta 90 s; sale 1 si no levantó). Lo llaman solos bin/wally y bin/jarvis
    bin/cockpit restart <app> [--wait] la reinicia (su servidor Go no se recarga solo) y Cockpit la recarga;
                                       --wait vuelve recién cuando contesta de nuevo (hasta 90 s; sale 1 si no levantó)
    bin/cockpit logs <app> [--lines 40] [--errors] [--cockpit]   lo último que escribió una app, de ~/Library/Logs, con
                                       la fecha: en una de fondo, el registro de su LaunchAgent (el servidor que corre);
                                       --cockpit, lo que levantó Cockpit (cockpit-<id>.log). No pasa por Cockpit: sirve
                                       con la app caída o Cockpit cerrado
    bin/cockpit server <app> on|off    su servidor prendido siempre o apagado (el interruptor del engranaje → Apps;
                                       `status` marca los apagados). El chat no se apaga
    bin/cockpit say "<texto>"          cuenta en el panel «Claude» la intención o una conclusión
    bin/cockpit usage [--days 30] [--top 15] [--json]   el historial de uso (abajo): qué apps mira Miguel y cuánto,
                                       cuáles no abrió, lo que usa Claude en cada una y lo que más tarda
    bin/cockpit top [--group Docker] [--idle] [--notify] [--json]   qué gasta CPU y memoria en la Mac AHORA, por herramienta (la
                                       app Monitor), y lo que lleva rato sin uso (--idle, sólo eso); --history [--hours 6],
                                       los resúmenes de cada 5 min, con Cockpit cerrado
    bin/cockpit apps                   los ids

Las rutas son las de cada app:

| app | ruta | ejemplo |
|---|---|---|
| `tablero` | `#/tareas/<slug o clave>[?vista=pendientes\|artifacts]` | `'#/tareas/core-800?vista=artifacts'` |
| `harness` | `/<ambiente>/<comercio>/<canal>[?vista=comercio\|cliente\|buros]` | `/local/motai/asesor` |
| `chat` | `#/c/<correo>` · `#/c/agent:<dueño>/<agente>` | |

**El panel «Claude»** (el asterisco ✳ del pie de cada app, al lado del tema; lo agrega `tools/ui/workbench.js` sólo dentro de Cockpit) muestra en vivo cada herramienta que usa la sesión. No
hay que hacer nada: el hook `cockpit` (`tablero/server/internal/hooks/cockpit.go`, en PreToolUse, PostToolUse
y UserPromptSubmit) le pasa una línea por herramienta. Tres cosas que salen de ahí:

- **Seguir a Claude**: USAR una herramienta trae su app al frente, en su ruta — `make harness-case
  TARGET=local MERCHANT=motai` lleva el panel a ese comercio; escribir en `tablero/tasks/<slug>/` abre esa
  tarea. Editar el CÓDIGO de una herramienta no mueve nada. Qué
  comando lleva a qué app lo decide `cockpitTarget`.
- **`say` es para lo que los comandos no dicen**: qué vas a hacer y qué concluiste. No narres cada paso.
- **Con dos o más sesiones de Claude, Cockpit sigue a UNA** (2026-11-18): la primera que habla. Sólo ésa mueve la
  ventana; las otras se ven en el panel con su etiqueta (los 4 primeros caracteres de su id) pero no cambian la app al
  frente. Cambia sola cuando la que se seguía lleva 90 s sin hacer nada y otra actúa, o cuando Miguel toca la ficha de
  otra sesión en la cabecera del panel.
- **Frenar es por sesión**: si Miguel toca «Frenar», el hook niega la siguiente herramienta (sale 2) de la sesión que
  se sigue, no de las demás («todas» las frena juntas), hasta que reanude o te escriba. Escribirle a una sesión la
  reanuda a ella, no a otra que esté frenada. El hook pregunta por la suya (`POST /stop/check {session}`). Pasan sólo `bin/cockpit say|status|apps` y las herramientas internas de la app (`open` y `restart` hacen algo: no pasan). Si te frena: contá en una línea
  dónde quedaste y esperá.

⚠ En un comando compuesto, un `bin/cockpit open` pisa el «seguir» de lo demás: si querés que Cockpit siga a
una herramienta, corré su comando solo.

## El historial de uso: qué se usa, qué no y cuánto tarda (2026-12-17)

Miguel: «un historial completo de lo que se usa en Cockpit, para tener claridad de qué se usa y qué no, ir mejorando
ciertas herramientas y borrando otras, y el tiempo que tardan ciertas cosas». **Lo anota Cockpit, en Rust, sin
interfaz** (`src-tauri/src/usage.rs`), y lo resume **`bin/cockpit usage`** (`cmd/cockpit/usage.go`), con Cockpit
abierto o cerrado. Se decidió así a propósito: primero juntar datos; una pantalla, si hace falta, después.

- **Qué se anota**, una línea JSON por suceso, un archivo por día (UTC) en
  `~/Library/Application Support/creditop-my-tools/usage/AAAA-MM-DD.jsonl` (se borra lo de más de 400 días):
  - `view`: una app **a la vista de Miguel** y cuántos segundos. Cuenta sólo con la ventana de Cockpit al frente y
    alguien tocando la Mac: cambiar de app, irse a otra ventana o 5 min sin teclado ni mouse (`ioreg`, HIDIdleTime)
    la cierran. Lo de menos de 2 s (pasar por una app de camino a otra) no se anota.
  - `tool`: cada herramienta que usó Claude (el hook `cockpit` ya mandaba su inicio y su fin): cuánto tardó, si falló, a
    qué app lleva y un resumen de 160 caracteres (el comando, el archivo). En un Bash, además, **de qué se trató**
    (`key`: `make harness-case`, `docker stop`…), que el hook calcula con el comando ENTERO (`lib/usage.CommandKey`):
    el resumen es sólo la primera línea, cortada. Desde el 2026-12-18; antes 297 de 406 comandos llegaban cortados y el
    informe agrupaba por lo que quedaba («for», «t()», «$(date», «wc»).
  - `cli`: **cada CLI de `bin/`** (lo anota `cmd/usage-run`, abajo): cuál y su subcomando (`bin/pg sql`), quién lo
    llamó (`miguel` desde una terminal, `claude` con su sesión, `auto` lo demás: un servicio de fondo, un hook),
    cuánto tardó y su código de salida.
  - `term`: **cada comando que escribís en la terminal de Code**: el programa (`git status`, `make tablero`), cuánto
    tardó, cómo terminó y en qué carpeta (`my-tools`, `legacy-backend`). Ver [`repos/CLAUDE.md`](../repos/CLAUDE.md).
  - `boot`: cuánto tardó en contestar una app que levantó Cockpit. `down`, `revive`, `restart`, `server`, `link`,
    `start`: se cayó, el vigilante la relanzó, se reinició a pedido, su servidor se prendió o apagó, se abrió por un
    aviso, arrancó Cockpit.
- **Qué contesta** `bin/cockpit usage`: lo que mirás por app (tiempo, días, veces) y **las apps que no abriste ni usó
  Claude** en el período; lo que usa Claude por app; **lo que más tarda** (lo que corre Claude agrupado por `make
  <target>`, `bin/<cli> <sub>`, `git <sub>`…, por tiempo total, con mediana y p90; de un comando compuesto cuenta lo
  que pesa —primero `make` y `bin/`, después docker, go, cargo, npm…, después git, después cualquier programa y al
  final los de texto como cat, grep o wc—, sin mirar el cuerpo de un heredoc ni lo que va entre comillas; lo de antes
  del 2026-12-18 sale con « …»: sólo quedó su comienzo); **los CLI de `bin/`** por veces,
  con quién los llama, y **los que nadie usó** en el período; **tu terminal** (qué escribís y dónde); y las apps por
  dentro (cuánto tardan en arrancar, caídas y reinicios).
- **Cómo anota un CLI de `bin/`**: cada envoltorio carga `bin/lib/usage.sh` apenas fija `root`, que lo vuelve a lanzar
  UNA vez adentro de `usage-run` (`cmd/usage-run`, compilado con `gobuild` a `~/.cache/my-tools/usage-run`). usage-run
  corre el envoltorio de nuevo con `MY_TOOLS_USAGE_INNER=1` (esta vez sigue de largo), le pasa TERM y HUP (parar una
  tarea de fondo para al CLI, no lo deja huérfano), anota y sale con el mismo código. Ningún envoltorio cambió su `exec`
  ni lo que imprime; cuesta ~20 ms por llamada. De los argumentos sólo queda el subcomando. Un CLI nuevo de `bin/` suma
  la misma línea después de `root=` (no la llevan `sign`, `studio` ni `rename-root*`, que son de mantenimiento).
  `MY_TOOLS_USAGE=off` lo apaga: lo usa Cockpit en lo que pregunta solo cada minuto, que no es uso. `bin/bo` le pasa
  `MY_TOOLS_USAGE_INNER=1` a `bin/pg` para contarse una sola vez.
- ⚠ **Cockpit saca `CLAUDE_CODE_*` de su entorno al arrancar** (medido el 2026-12-17): `make cockpit` lo abre con
  `open` desde la shell de una sesión de Claude, y heredaba su id; todo lo que levantaba pasaba por esa sesión (el
  historial contaba a Miguel como Claude, y un `bin/chat watch` escrito en la terminal de Code suscribía a la sesión).
- **Con radar se complementan**: radar (`make radar-usage`) cuenta lo que Claude llamó en las transcripciones, desde
  siempre, pero no ve lo que abre Miguel ni cuánto tarda nada; esto ve las dos cosas, desde el 2026-12-17.
- **Límites**: sólo lo que pasa por Cockpit. Una app abierta en el navegador, o un comando que Miguel corre en su
  terminal, no queda. Lo que Claude hace con Cockpit cerrado tampoco (el hook no tiene a quién mandarlo). Una app «sin
  abrir» en 30 días es una señal para preguntarle a Miguel, no un permiso para borrarla.

## El monitor: qué gasta la Mac, por herramienta (2026-12-17)

Miguel: «medir la CPU… una app netamente de Cockpit, Rust y Vue, sin servidor, que muestre cuáles son las herramientas
que más gastan», y que la Mac «esté siempre rindiendo lo mejor, no sobresaturada». **Mide Cockpit desde Rust**
(`src-tauri/src/monitor.rs`) y **sirve él mismo** la página (`cockpit/monitor`, Vue, compilada a `dist/` por
`build.sh`) y sus datos en `127.0.0.1:5290` (`/api/now`, `/api/history`; sólo lee, y rechaza un `Host` que no sea
localhost). En `apps.json` es `"internal": true`: no se levanta, no tiene interruptor de servidor ni Reiniciar.

- **Qué mide**: cada proceso de la Mac con `ps` (memoria y la CPU como diferencia del tiempo acumulado: exacta; 100 % es
  un núcleo) y los AGRUPA: lo que levantó Cockpit y lo que cuelga de ello → su app; una carpeta de my-tools; un repo de
  `~/Desktop/CREDITOP/github`; Docker (su máquina virtual y su app; adentro, `docker stats` cada 30 s, por proyecto de
  compose); Claude Code; una app de `/Applications`; lo de `/System` y `/usr` → macOS. Lo que no se reconoce hereda el
  grupo de su padre. **No guarda argumentos** (pueden traer una clave): sólo el programa.
- **Cuándo**: cada 5 s mientras alguien mira (`/api/now` en los últimos 30 s), cada 15 s si no. **Las últimas 24 h
  quedan minuto a minuto** (2026-12-17, Miguel: «ayer en la tarde la Mac iba lenta, ¿qué la cargaba?»): en memoria y, cada
  minuto, una línea en `~/Library/Application Support/creditop-my-tools/monitor/minutes.jsonl` (~1 KB), que Cockpit lee al
  arrancar y compacta cada hora (lo de más de 24 h se va). Cerrar Cockpit deja un hueco en los gráficos, no borra el día.
  `/api/history?hours=1|6|24`. La interfaz elige **1 h · 6 h · 24 h** (en tramos de 1, 5 y 15 min) y, con el mouse sobre
  el gráfico de la Mac, dice qué gastaba más en ese momento (sin mouse: en todo el período). Probarlo contra el archivo
  de verdad: `cd cockpit/src-tauri && cargo test live_minutes -- --ignored --nocapture`. Y cada 5 min va un resumen al
  historial de uso (`t: res`, la Mac y las 10 que más gastaron), que lee `bin/cockpit top --history`.
- **Las tarjetas de anillos** (2026-12-17; Miguel eligió los anillos entre tres estilos probados con sus datos: medidor
  de gasolina, anillos y barras finas): arriba de «Qué gasta», una tarjeta por cada herramienta de my-tools que está
  corriendo (las apps de Cockpit, Cockpit mismo y lo de una carpeta de my-tools) y Docker, con cuántos contenedores
  tiene. Afuera el procesador (lleno = un núcleo entero) y adentro la memoria (lleno = toda la Mac); ámbar desde el 60 %
  y rojo desde el 85 %, como las barras de «La Mac». Lo demás (macOS, las apps de la Mac, los repos) queda en la tabla
  de abajo, que sigue teniendo todo. `RingCard.vue`.
- **«Lleva rato gastando»**: 10 o más de los últimos 30 minutos por encima de medio núcleo.
- **«Sin uso hace rato»** (Miguel, 2026-12-17: cada herramienta levanta lo suyo y nadie lo apaga; ese día había un
  vite de legacy-application quemando CPU hacía diez días, mocks del harness huérfanos hacía 17 y el pipeline de KYC
  arriba sin usar). Dos cosas, sólo señaladas (no se apaga nada solo):
  - **un contenedor que no contesta nada hace 2 h o más**: los bytes EXACTOS que MANDA por su red, del socket de Docker
    (`~/.docker/run/docker.sock`, `stats?one-shot=true`; `docker stats` los redondea), cada 30 s; menos de 2 KB no
    cuenta. Se mide lo que manda y no lo que recibe desde el 2026-12-17: a cada contenedor de una red de compose le llega
    un ruido parejo (~33 KB por minuto en el backend, que sale de Soketi anunciándose a la red) aunque nadie lo use, y
    con eso el backend nunca salía quieto. Uno sin red cuenta 0. Lo medido queda en `~/Library/Application Support/creditop-my-tools/monitor/activity.json`, así que cerrar
    Cockpit no lo olvida: si los bytes cambiaron mientras estuvo cerrado, cuenta como uso. Un contenedor que el monitor
    mira hace menos de lo que lleva quieto dice «al menos».
  - **un proceso suelto de más de un día**: de un repo o de my-tools, y que NO cuelga de Cockpit ni de un servicio de
    fondo de launchd (`com.creditop…`): ésos tienen quién los apague. Lo que quedó huérfano (un mock con padre launchd,
    el servidor de un `npm run dev` olvidado) sí. Se lista cada programa, no la edad del grupo.
  - ⚠ El tráfico dice que alguien le HABLA, no que alguien lo necesite: un servicio que se sondea solo (un health check
    desde otro contenedor) nunca sale como quieto.
  - Desde ese día los mocks sueltos del harness y su pipeline de KYC se apagan solos tras 3 h sin uso
    ([`harness/CLAUDE.md`](../harness/CLAUDE.md) §«Mocks»): lo que el Monitor siga mostrando es de otra herramienta.
  - **Lo que lleva 3 días o más avisa en la campana** (app `monitor`; 2026-12-17): cada hora Cockpit corre `bin/cockpit
    top --notify` (`idle_watch` en main.rs, `cmd/cockpit/idle_notice.go`). Un aviso por cosa, juntas las nuevas en uno;
    la misma no se vuelve a nombrar hasta una semana después, y lo que se apagó o volvió a usarse se olvida (lo avisado
    queda en `monitor/notified.json`, al lado de `activity.json`). Tocarlo abre el Monitor. Se calla en Avisos, como
    cualquier herramienta.
  - Lo que tiene quién lo vuelva a levantar lo apaga solo el guardián (abajo); el resto sólo se señala. A mano: `bin/cockpit
    top --idle`, y cada cosa se apaga con lo suyo (`docker stop`, el `stop` de su herramienta, por pid exacto); nunca
    `pkill` con patrón.
- **El guardián: la Mac se mantiene sola** (2026-12-17, Miguel: «más que sea algo que yo controle, es algo que Claude
  debe manejar por debajo, capaz de mantener el rendimiento de la computadora»). Vive en el monitor
  (`src-tauri/src/guard.rs`) y actúa una vez por minuto, por reglas, sin preguntarle nada a nadie:
  1. **Un contenedor 3 h sin contestar nada se DETIENE** (`docker stop`, nunca `rm`: sus datos quedan) **si está en
     [`guard.json`](guard.json)**, que dice quién lo vuelve a levantar. Lo que no está ahí no se toca: ministack guarda
     los secretos de las pruebas en memoria y los perdería. Hoy: **el backend local entero** (`group: legacy-backend`:
     MySQL, Redis, Soketi, LocalStack y Laravel, que se detienen JUNTOS y sólo cuando todos están quietos; Soketi lleva
     `chatty`, porque lo que manda es su anuncio a la red y no uso), `harness-loki` y `preapprovals-dynamodb` (todos los
     prende el arranque local del harness, `harness/pkg/wake-containers.ts` desde `wireLocal`),
     `merchant-api-local-postgres-1` (`bin/bo-local`) y `messaging-dynamodb-admin` (el compose de messaging-service).
     Antes de sumar uno, que su dueño lo prenda solo.
  2. **Un servidor suelto 3 h sin conexiones se apaga** (TERM a su pid, nunca por patrón): escucha un puerto (`lsof`),
     es de un repo o de my-tools (o un node, go, python… de desarrollo) y no tiene terminal ni cuelga de Cockpit, de un
     servicio de fondo de launchd ni de una sesión de Claude Code (esas cuidan sus tareas de fondo). Una pestaña abierta
     en un servidor de Vite mantiene su conexión: no cuenta como quieto. El wizard local lo vuelve a levantar el
     caminador del harness si no escucha; el de una app de Cockpit, Cockpit al abrirla.
  3. **Con la Mac corta de memoria** (macOS en presión de memoria, `kern.memorystatus_vm_pressure_level` ≥ 2, dos
     minutos seguidos): la carcasa suelta ya las apps que no se miran hace 10 min (evento `cockpit-release`), se apagan
     los servidores que levantó Cockpit para apps que no se miran hace 2 h (al abrirlas vuelven; no es el interruptor
     del engranaje, que queda como estaba) y las reglas 1 y 2 bajan a 30 min y 1 h. A lo sumo cada 10 min.
  4. **Docker entero se cierra** (`docker desktop stop`; su máquina virtual se queda con ~4,5 GB) tras **6 h sin que
     ningún contenedor conteste nada** (2 h con la Mac corta de memoria; lo `chatty` no cuenta; el plazo arranca, como
     mínimo, cuando arrancó Cockpit). Antes anota en `monitor/guard-docker.json` qué estaba corriendo, y cuando Docker
     vuelve prende lo de esa lista que no está en `guard.json` (`messaging-dynamodb`…; ministack vuelve solo, por su
     `restart: unless-stopped`, y sus documentos están en disco). Lo vuelve a abrir **el harness al correr en local**
     (`docker desktop start`), o Miguel al abrir Docker. **No lo cierra mientras corra un contenedor creado con `--rm`**:
     se borra al cerrar Docker y no hay qué prender (así se perdió `legacy-core654`, un backend de otra sesión que
     servía una carpeta ya borrada). Medido el 2026-12-17: cerrar tardó 12 s y soltó ~7,2 GB de memoria (lo de Docker
     pasó de 7.279 MB a 11 MB); con Docker cerrado, un caso de Pullman lo abrió en 2,4 s, prendió el backend, el Loki y
     el DynamoDB en 18,7 s y cerró en 11 (40 s la corrida entera), y el guardián prendió `messaging-dynamodb` y
     ministack menos de un minuto después.
  5. **Al volver a la Mac, prende lo del harness antes de que lo pidas** (2026-12-18, Miguel: «despertar al empezar»):
     después de 2 h o más sin teclado ni mouse (`ioreg`, como el historial de uso), de lunes a viernes, en el primer
     minuto que volvés a tocarla prende Docker (sólo si lo cerró él: lo que cerraste vos queda cerrado), el backend
     local, su Loki, el DynamoDB y el pre-approvals-service, con el mismo código del harness
     (`harness/pkg/wake-containers.ts`, por `node`). Si todo está arriba no hace nada. Medido: con lo del harness
     detenido, lo prendió en 18 s, y el primer caso de Pullman tardó 19 s en vez de los 34–40 s de prenderlo en la
     corrida. Mientras prende (hasta un minuto), `/api/guard` espera.
  - Nunca borra datos. Lo que hizo queda en `monitor/guard.jsonl` (al lado de `minutes.jsonl`) y se ve en el Monitor,
    «Lo que se apagó solo», y por consola: **`bin/cockpit guard [--json]`** (sirve con Cockpit cerrado). `bin/cockpit
    guard off` lo pone en pausa (el archivo `monitor/guard-off`) y `on` lo vuelve a prender.
  - Las horas de quietud de un servidor se cuentan desde que Cockpit arrancó (las de un contenedor sobreviven a un
    reinicio, en `activity.json`).
  - Probarlo: `cd cockpit/src-tauri && cargo test live_guard -- --ignored --nocapture` dice qué servidores sueltos
    podría apagar hoy y si tienen conexiones (no apaga nada); `cargo test live_tick -- --ignored --nocapture` crea un
    contenedor y un servidor propios y comprueba que los detiene (medido el 2026-12-17: los dos, y el contenedor quedó
    `exited`, no borrado). `cargo test live_group -- --ignored --nocapture` prueba los grupos (con uno `chatty`) y la
    vuelta de Docker con cuatro contenedores propios, sin cerrar Docker; `cargo test live_wake -- --ignored --nocapture`
    corre el despertar de la regla 5 con el registro real (detené antes lo del harness para verlo prender).
- ⚠ **Lo que no puede atribuir**: las páginas de un WKWebView (las de Cockpit mismo) corren en procesos de WebKit que
  lanza macOS, no Cockpit; caen en «macOS». La CPU de un contenedor es adentro de la máquina virtual: lo que le cuesta a
  la Mac es la fila Docker.
- **Trabajar la interfaz**: `cd cockpit/monitor && npm run dev` (:5291, con proxy a :5290; Cockpit abierto). Un cambio
  en el Vue se ve en Cockpit con `npm run build` y recargar; uno en Rust pide `make cockpit`.
- **Probar la agrupación sin reinstalar**: `cd cockpit/src-tauri && cargo test live_sample -- --ignored --nocapture`.

## Verificar una interfaz: Cockpit no es el navegador de la sesión

Lo que Miguel ve es Cockpit (un WKWebView); lo que la sesión maneja es el navegador embebido, que NO es lo
mismo. **Para ver cómo quedó una interfaz, `make ui-shot`** (`tools/ui-shot`): la abre en un Chromium sin
ventana, en la ruta, con tamaño y tema, hace los clics y deja un PNG, más los errores de consola y los pedidos
fallidos. `COCKPIT=1` captura en cambio la ventana de Cockpit, lo que ve Miguel (con `APP=` la trae al frente
en esa app: lo mueve a él también). No levanta servidores.

    make ui-shot APP=tablero ROUTE='#/tareas/core-800?vista=artifacts' CLICK='.artifact-row:has-text("guia")'
    make ui-shot APP=harness ROUTE=/local/motai/asesor THEME=light
    make ui-shot APP=tablero ROUTE='#/tareas/core-800?vista=pendientes' SELECTOR='#task-views'
    make ui-shot COCKPIT=1 APP=tablero

Lo que ya costó, y por qué existe:

- **Un iframe con `src` lo bloquea el navegador embebido** (`ERR_BLOCKED_BY_CLIENT`), también del mismo
  puerto; con `srcdoc` anda en los dos. Por eso la vista previa de Jira y el visor de artifacts del tablero
  van por `srcdoc`.
- **Con el pane oculto las capturas salen viejas**: el DOM cambia y la imagen no. `ui-shot` no depende del pane.
- **La ventana de Cockpit es la MÁS GRANDE de las suyas** (la primera puede ser un tooltip): así la elige
  `tools/ui-shot/cockpit-window.swift`.
- La ventana del pane suele medir menos de 1050 px, y ahí el tablero pliega su sidebar derecho: emulá 1440.

## Cambiarlo

| pieza | dónde |
|---|---|
| qué apps hay y cómo se levantan | `apps.json` (lo vuelve `APPS` `src-tauri/build.rs` al compilar) |
| enlaces `cockpit://`, el puerto de control, el vigilante | `src-tauri/src/main.rs` |
| la carcasa: la barra (con la **campana** de avisos), la configuración (el engranaje abre un modal como el de canon: Apariencia, Claude, **Modelo** —el de segundo plano, abajo—, **Avisos**, Apps —una tabla: su estado, el ojo de la barra, el servidor prendido o apagado y Reiniciar, con `apps_state`,
`set_app_server` y `restart_app`— y Cómo se usa), los iframes, el panel «Claude», el botón Frenar | `shell/index.html` (su tema y taller son copias de `tools/ui`: `make style-sync`) |
| el cliente del puerto de control | `lib/cockpit/` · el CLI: `cmd/cockpit/` (`bin/cockpit`) |
| qué se ve de cada herramienta y a qué app lleva | `tablero/server/internal/hooks/cockpit.go` (con test) |
| lo que una app le dice a la carcasa | `tools/ui/workbench.js` (todas) · `chat/src/desktop.js` (el chat) |

⚠ **La interfaz de Cockpit no muestra comandos** (Miguel, 2026-11-18): ni `bin/…`, ni `make …`, ni rutas de archivos.
Cómo se usa cada cosa por consola es para Claude y va en los `CLAUDE.md`; la interfaz dice qué hace cada cosa, en
palabras.

**La carcasa y las apps se hablan por `postMessage`.** La app manda `badge` (su numerito), `theme` y `palette` (cambió el
tema o la paleta), `open` (abrí otra app) y `claude` (su asterisco: abrí o cerrá el panel); la carcasa manda `route` (ir a una ruta), `claude` (el panel abierto y si hay actividad sin ver), `visible` (si está a la vista: un
iframe escondido no se entera solo, y el chat marcaría leído), `theme` y `palette`. Cockpit tiene UN tema y UNA paleta
para todas (se eligen en el modal del engranaje, Apariencia).
Los enlaces `target="_blank"` de cualquier app los atrapa Rust y los abre en el navegador de Miguel.

**El puerto de control** escucha en 127.0.0.1:5209 y pide la llave que Cockpit deja al arrancar en
`~/.config/creditop-cockpit/control.json` (600, se borra al salir): `GET /status`, `POST /stop {stopped, session}`
(sin sesión: todas), `POST /stop/check {session}`, `POST /open`, `/ensure`, `/restart`, `/say`, `/activity`. La llave existe para que una página web cualquiera no pueda manejar Cockpit.

**Una app oculta o sin abrir sigue sirviendo a Claude** (2026-11-18). Cockpit levanta cada app la primera vez que
Miguel la abre, así que una oculta puede no tener servidor. Los CLI que hablan con la API de su app (`bin/wally`,
`bin/jarvis`) miran antes si el puerto contesta y, si no, corren `bin/cockpit ensure <app>` (`POST /ensure`): la
levanta sin cambiar la app al frente. Medido: Wally apagado, `bin/wally agents` contestó en 2 s. Con `WALLY_API` o
`JARVIS_API` puestos (una prueba) no levantan nada. Con Cockpit cerrado no hay quién la levante: el comando lo dice
y sale 1; por eso Wally y Jarvis además corren de fondo (arriba). Los que tienen servicio de fondo (chat, Sentinel, Correo, Knowledge, Wally, Jarvis) y los que no usan servidor (`bin/pg`,
harness, tablero) no lo necesitan.

**El servidor de cada app, prendido o apagado** (engranaje → «Apps», columna «Servidor»; `bin/cockpit server <app>
on|off`; 2026-12-17, Miguel: «apagar el servidor de Tempo, que casi no miro»). Es aparte del ojo de la barra (abajo).
Prendido: corre siempre; una app con LaunchAgent (`cockpit.agent` en `apps.json`) queda cargada en launchd y anda con
Cockpit cerrado, y una sin él la levanta Cockpit al arrancar y la vigila. Apagado: se apaga ya (la copia de Cockpit, su
LaunchAgent con `launchctl bootout`, y la de una terminal sólo si su líder es el `make` de la app) y Cockpit no la levanta
al arrancar; abrirla en la barra, o `bin/cockpit ensure` desde un CLI, la levanta igual mientras Cockpit siga abierto. El
plist no se borra: prenderla lo vuelve a cargar, y un `make <app>-install` también (Cockpit la descarga de nuevo en su
próximo arranque si quedó apagada). Se guarda en `~/.config/creditop-cockpit/servers.json`; sin entrada, las de fondo
prendidas y las demás apagadas, como antes. **El chat no se apaga.** El aviso KEYRING lee ese archivo: una apagada sale
«apagada a propósito», no como falla (hasta el 2026-12-21 sugería reinstalarla, que la prendía). Código: `set_server` y `apply_servers` en
`src-tauri/src/main.rs`.

**Las apps que no mirás se sueltan** (2026-12-17, Miguel: que la Mac rinda; cada iframe abierto quedaba vivo días con
su memoria). Una app que lleva una hora sin estar al frente se descarga de la carcasa (`releaseIdle` en
`shell/index.html`, con el mismo `unloadApp` del servidor apagado); tocarla en la barra, un aviso o `bin/cockpit open`
la vuelven a cargar donde estaba (su último `src`; lo de adentro lo guarda cada app). Su servidor no se toca. **No se
sueltan las que mandan su numerito a la barra** (chat, Correo, Wally, Tempo): sin la página no lo cuentan. La terminal de
Code vive en su servidor y se reengancha al volver. La memoria de esas páginas es de los procesos de WebKit, que el
Monitor cuenta en «macOS».

**Qué apps se ven en la barra** (engranaje → «Apps», el ojo de cada fila; 2026-11-18): ocultar una la saca de la
barra y de los atajos ⌘1, ⌘2…, nada más: sigue andando (sus avisos, su servidor de fondo) y se abre igual por un aviso o
con `bin/cockpit open`, y mientras está al frente se ve en la barra. Al menos una queda visible. Se guarda en Cockpit
(`localStorage`, `cockpit.hidden-apps`), no en un archivo: es una preferencia de esta ventana.

**El Llavero** es una app de la barra desde el 2026-11-18 (antes una sección del engranaje, que se sacó: con 31
llaveros se veía muy chico). Todo lo suyo está en [`vault/CLAUDE.md`](../vault/CLAUDE.md).

**La sesión del playground** (2026-11-18): mientras Cockpit está abierto, cada 10 min corre `bin/cockpit session check`
(`cmd/cockpit/session.go`): si el token vence en menos de una hora, o ya venció, un aviso de macOS —a lo sumo uno por
hora— que al tocarlo abre `cockpit://session/login`, que corre `playground login`. Con Cockpit cerrado no avisa nadie, a
propósito. **No se renueva sola**: la página del playground pide tocar «Continuar con Google» cada vez (medido el
2026-11-18 con una pestaña minimizada de Jarvis: a los 90 s seguía ahí), y que una herramienta toque ese botón por Miguel
no se hace. ⚠ El aviso abre el enlace sólo si sale por el avisador de Cockpit (con permiso de avisos en Configuración
del Sistema, abajo); por `osascript` se ve, pero tocarlo no hace nada.

## Los avisos: los maneja Cockpit (2026-11-21)

Decisión de Miguel: «que las notificaciones sean manejadas por cockpit». **Cada herramienta decide QUÉ merece un aviso;
Cockpit decide CÓMO llega.** Todo pasa por [`lib/notice`](../lib/notice/notice.go) (`notice.Send`), el único camino: un
test (`lib/notice/guard_test.go`) falla si otro archivo llama a un avisador por su cuenta. Hasta ese día había cuatro
copias (Sentinel, Correo, Wally, chat), los avisos de Sentinel decían «Chat de my-tools» y el no molestar era sólo del chat.

- **Funciona con Cockpit cerrado.** Sentinel, Correo, Knowledge, Wally y la daily corren de fondo: el silencio y la
  bandeja son archivos (`~/Library/Application Support/creditop-my-tools/notices/`: `inbox.jsonl`, `settings.json`,
  `state.json`) que lee `lib/notice` en cada aviso. Cockpit sólo los muestra y los edita, con `bin/cockpit notices … --json`
  (Rust: `notices_state`, `notices_read`, `notices_save`, `notices_clear`, `notices_test`): una sola implementación, en Go.
- **El silencio** (engranaje → **Avisos**, o `bin/cockpit mute|pause`): no molestar de todos los días (nació con el que
  tenía el chat), una pausa (1 h, 3 h) y un nivel por herramienta: **Todos · Importantes · Ninguno**. Importante es lo que
  suena: una alerta de Sentinel, una corrida de Knowledge que frenó o falló, una mención, un correo de quien seguís, la
  sesión que vence. Los importantes atraviesan el no molestar si así está puesto; la pausa no la atraviesa nadie.
- **La bandeja** (la campana de la barra, con el número sin leer): cada aviso de los últimos 30 días, por día, con el
  ícono de su herramienta; tocarlo abre su ruta. Lo callado se ve con el ojo, apagado y con su motivo; lo que no salió,
  con su error. Abrirla la marca leída. Rust mira el archivo cada 2 s y avisa a la carcasa (`cockpit-notices`).
  **La papelera de su cabecera borra el historial** (2026-12-21, Miguel): pide confirmar en la misma hoja (un
  `confirm()` del sistema no sale en el WKWebView), borra los avisos de todas las herramientas, también los callados, y
  deja lo leído en ahora; los ajustes no se tocan. Rust: `notices_clear` → `bin/cockpit notices clear --json`
  (`notice.Clear`, con el mismo candado que los que avisan: uno que entra en ese instante no se pierde).
- **El avisador** es «Cockpit» (`~/Applications/Cockpit Avisos.app`, `cockpit/notifier/`, lo compila `make cockpit`,
  firmado con `bin/sign` como `com.creditop.my-tools.notifier`): tocar un aviso abre `cockpit://<app>/#/<ruta>` y
  `cockpit://cockpit/` abre la campana. Un aviso con `Replace` (una alerta que se repite, el estado de una corrida)
  reemplaza al anterior de su grupo. **Su permiso lo da Miguel una vez**: `bin/cockpit notify --test` (o engranaje →
  Avisos → Probar) lo pide; mientras no lo tenga, `lib/notice` sale por el avisador viejo del chat («Chat de
  my-tools.app», que queda instalado sólo como respaldo) y, si tampoco, por `osascript`.
- **Por consola:** `bin/cockpit notices [--app X] [--unread] [--read]` · `bin/cockpit notices clear [--app X]` (borra el
  historial, todo o el de una herramienta) · `bin/cockpit notify --title … [--important]`
  (lo que manda una sesión de Claude queda como app `claude`) · `bin/cockpit mute <app> [all|important|none]` ·
  `bin/cockpit pause 1h|off`.
- **Una herramienta nueva que avise** usa `notice.Send(notice.Notice{App: "<id de Cockpit>", Title, Body, URL:
  "cockpit://<app>/#/…", Group, Replace, Important, Sound})` y se suma a `noticeApps` (`cmd/cockpit/notices.go`) para
  tener su fila en Avisos.

**Y adentro de Cockpit, imposible de no ver** (2026-11-19, Miguel: «cuando esté caducada debería aparecerme como una
alerta en el centro de la pantalla, con un botoncito de login»; ese día el aviso de macOS pasó de largo y el modelo de
fondo quedó sin sesión media mañana). La carcasa pregunta `bin/cockpit session status --json` cada minuto y al volver a
la ventana (Rust: `session_state`):

- **Vencida o sin sesión:** un modal en el centro con el fondo oscurecido (un `<dialog>` como la configuración): cuándo
  venció, qué se detiene sin ella y **«Iniciar sesión»** (Rust: `session_login`, que corre `playground login` y abre el
  navegador). Mientras tanto dice «Esperando que termines en el navegador…» y pregunta cada 3 s; al entrar muestra
  «Listo» con el nuevo vencimiento y se cierra solo. «Más tarde» (o Escape) lo deja una hora.
- **Por vencer (menos de 60 min):** una franja arriba del panel, «vence en N min · Renovar», que no bloquea; la ✕ la
  oculta hasta que venza.
- **Para probarlo sin esperar:** `bin/cockpit session fake expired|soon` hace que la CARCASA la vea así (la sesión real
  y lo que la usa no cambian); `bin/cockpit session fake off` vuelve a la real. No lo dejes puesto.

**El modelo de segundo plano** (engranaje → «Modelo», 2026-11-18; Miguel: «para tareas en segundo plano que se
ejecutan a ciertas horas»): el modelo que usa lo que corre solo, agendado o sin nadie mirando. **AI Studio por
defecto** desde el 2026-11-24 (Gemini por la web de AI Studio, en tu Chrome con Jarvis; `DefaultBackgroundModel` en
`lib/cockpit/settings.go`), Claude (Sonnet 5.5 en el Bedrock de Creditop, por el puente de canon) o Gemini por su API;
la sección ofrece los tres y, sin estado leído, marca AI Studio. La carcasa no lo implementa:
corre `bin/pg model info --json` y `bin/pg model set <m>` (Rust: `model_state`, `set_model`), que leen y guardan
`~/.config/creditop-cockpit/settings.json` (`lib/cockpit/settings.go`; no se borra al salir, a diferencia del
control). Lo agendado pregunta con `bin/pg model ask` o, desde Go, con `lib/background` (la daily del tablero), y lee la misma elección con Cockpit cerrado. Wally elige el
suyo aparte, en su barra.

**Agregar una app**, en este orden:

1. Que tenga su `make <app>` y sus puertos (`.claude/launch.json` dice cuáles están tomados).
2. Una entrada en `apps.json`, donde va a estar en la barra: `id`, `name`, `dir`, `about`, `cockpit` (`url`, los
   `host:puerto` de `ready` y su `make`), `ui` (`base: "panels"` con `shared`, `sheets` y `tree`, e `icons`) y `naming`
   (qué código se lee, o `skip` con el motivo). Con eso ya la reparten y la miden `make style-sync`, `style-check`,
   `style-icons`, `style-minimal`, `style-contrast`, `ui-shot` y `tablero-naming`: no hay otra lista que tocar. El `about`
   de `apps.json` dice qué es cada atributo.
3. Su ícono en `ICONS` (`shell/index.html`).
4. `make style-sync` + `make style-check` (y `make tablero-naming`). Una que no use la base lo dice en `ui.base`
   (`tailwind`, `own`), no quedándose afuera de una lista.
5. Si tiene comandos de consola, a qué app llevan: `cockpitTarget`, con su caso en el test.
6. La fila de la tabla de arriba, y el id en la fila de `bin/cockpit` del `CLAUDE.md` raíz.

**Reinstalar: `make cockpit`** compila el chat (servidor y interfaz) y la carcasa, cierra Cockpit, lo copia a
Aplicaciones y lo abre; si el chat corre de fondo, también lo recompila y lo recarga (`make chat-install`). Tarda unos minutos. Hace falta cuando cambia `cockpit/` o `chat/`; **no** para un
cambio en tablero, harness, Jarvis, Designer o ecommerce.

- **`apps.json` entra en la app al compilar**: cambiar la barra (agregar una app, su `cockpit`: url, `ready`, `make`,
  `name`, el orden) pide `make cockpit`; cambiar `ui`, `naming`, `dev_url` o `about` no, porque eso lo leen los
  chequeos en cada corrida.
- ⚠ Reinstalar **apaga las apps que Cockpit había levantado** (no las que levantaste vos).
- ⚠ Después de reinstalar, macOS puede volver a pedir permiso para la carpeta Escritorio, y hasta que Miguel
  lo acepta el servidor del chat queda colgado: no es el código. Lo mismo con los de fondo (`chat-server`,
  `sentinel`) al instalarlos: el proceso vive y su log no dice nada hasta que se toca «Permitir».
- ⚠ **Cockpit puede perder ese permiso SIN reinstalar, y nada falla a la vista** (medido el 2026-12-09, con Cockpit
  abierto hacía 6 días): las apps que ya corrían siguieron sirviendo lo que tenían en memoria, pero su `index.html`
  daba 500 (`EPERM: operation not permitted, open …/index.html` en `~/Library/Logs/cockpit-<app>.log`) y una app
  reiniciada no volvía (`make: getcwd: Operation not permitted`, y después `Nothing to be done for '<app>'` en bucle,
  porque `make` no puede leer el Makefile). `bin/cockpit restart <app> --wait` dijo «contesta de nuevo» para las que
  tienen API de fondo aunque la interfaz no levantó. Antes de depurar una app que «no levanta», mirá ese log. La
  causa no quedó identificada; levantar la app por fuera de Cockpit (`make <app>`) funciona, porque el permiso es
  del proceso que la lanza.
- ⚠ **Un Vite sin `fsevents` gasta CPU en reposo** (medido el 2026-12-09): `fsevents` es opcional y faltaba en
  nueve apps aunque está en su `package-lock.json`; sin él, Vite en macOS sondea archivo por archivo, y con los
  datos de la app adentro (723 informes en `goldfish/.runs`, 735 archivos en `knowledge-flow/.data`) quedaba en
  20–30 % de CPU para siempre. `npm install` en la carpeta lo recupera (hay que reiniciar el proceso, no alcanza
  con que Vite recargue su config), y la carpeta de datos va en `server.watch.ignored` de su `vite.config.js`.
  Para ver a cuál le falta: `ls <app>/node_modules/fsevents`.
- **El micrófono** (dictar en el chat): Cockpit concede sólo el micrófono a sus apps (`on_permission_request`), los
  iframes lo piden con `allow="microphone"`, y macOS pregunta una vez (`NSMicrophoneUsageDescription`, en
  `src-tauri/Info.plist`, que Tauri junta con el de la app). La transcripción la hace el servidor del chat con Whisper
  en esta máquina (`chat/server/dictation.go`): pide `brew install whisper-cpp` y el modelo en
  `~/.cache/whisper/ggml-large-v3-turbo-q5_0.bin` (~550 MB, de huggingface.co/ggerganov/whisper.cpp); sin eso, el
  micrófono no aparece.
- Cerrar la ventana la esconde: Cockpit sigue juntando el historial del chat y avisando. Arranca sola al
  iniciar sesión.
