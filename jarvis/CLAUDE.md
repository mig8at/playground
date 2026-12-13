# Jarvis · reglas de trabajo

> **Para qué existe:** aprender y automatizar el uso de **herramientas complejas** (un panel de administración, un
> backoffice, una tienda en VTEX o Shopify). Le decís a Claude qué querés hacer en una app; lo hace en **tu Chrome**,
> con la extensión Jarvis, mientras lo ves trabajar, y lo que aprende queda como **flujo**: un JSON en `jarvis/flows/`
> que se **reproduce** navegando de nuevo (con sus datos precargados, parando donde tiene que actuar la persona) o se
> **enseña** paso a paso. El login lo hacés **a mano**. Leer o investigar páginas públicas NO es para esto: Claude lo
> hace mejor directo. No es el harness: el wizard de Creditop con datos de dominio se prueba allá.
>
> Se llamó **navegador** hasta el 2026-11-07 (`navegador/`, `bin/navegador`, `make navegador`, `NAVEGADOR_*`): una cita
> vieja con ese nombre es esto mismo. Las mediciones y la historia de cada pieza están en [`HISTORY.md`](HISTORY.md).

## Para un agente

### Los comandos que se usan

`bin/jarvis help` tiene todos; la ayuda y un comando mal escrito no levantan nada. Lo demás levanta la API de fondo si
está apagada (por Cockpit), salvo `docs`, `recipe` y `recordings`, que no la usan.

- `bin/jarvis chrome`: tus perfiles de Chrome, conectados, con Jarvis pero cerrados, o sin Jarvis. `start --profile
  <cuenta o nombre de Chrome>` elige uno (sin eso, el activo) y, si está cerrado, lo abre solo, sin ventana.
- `bin/jarvis start [--url U] [--group G] [--aside] [--keep none|run|flow|recipe] '<meta>'` → `think '<texto>'` →
  `finish 'LISTO: …'`: trabajar a la vista de Miguel (el panel de Claude de Cockpit). `--keep` dice qué queda (por
  defecto `run`: la corrida, sin flujo).
- `open <url>` · `look [--search t | --all]` · `click|dblclick|hover|check|uncheck <n>` · `fill|select|press <n> <valor>`
  · `text [buscar]` · `wait <texto>` · `read` · `shot [--full] <archivo.png>` · `close`. `<n>` es el número del último
  `look` o un texto visible.
- `console [--errors]` · `network [--failed]` (y `--run <id|last>` para una corrida terminada).
- `attention '<motivo>'` cuando hace falta la persona (un código, una llave, un login); `--clear` lo saca.
- `flows [app]` · `flows show <app>/<id>` · `flows rm|rename <app>/<id>` · `flows repairs <app>/<id> [--apply|--discard]`.
- `batch <app>/<flujo> --data datos.csv [--parallel 3] [--mode auto|fill] [--confirm-production]`: un flujo con cada
  fila de un CSV, en varias sesiones a la vez.
- `docs [herramienta [apis|screens|cases|overview]]` y `recipe <herramienta> <receta>` (o
  `make jarvis-recipe APP=… RECIPE=… ARGS='…'`): lo que Jarvis sabe de cada herramienta y sus recetas, sin servidor.
- `record start [--keep-frames]` · `record stop [video.mp4]` · `recordings [prune-frames [--apply]]`.
- `tabs` · `groups` · `cleanup [--apply]` · `focus [check | set <sitio> front|background|auto | follow on|off]`.
- `project list` · `project site <id> <host>` · `flows move <app>/<id> <proyecto>` · `start --project <id>`: los
  proyectos son el trabajo con una herramienta, con varios sitios (ver «Proyectos y apps de práctica»).
- `levels [proyecto] [--json]`: hasta dónde llegamos con cada tarea de una herramienta (la
  escalera, ver «Proyectos y la escalera») y cuál es el siguiente escalón, con el comando que lo prueba.
- `ask [--url U] [--guide] '<meta>'`: Claude Code (`claude -p`) maneja la sesión solo; gasta el asiento del plan.

### Las reglas que cambian una decisión

- **Sólo en el Chrome de Miguel**, con la extensión (decisión del 2026-11-07: el Chromium propio, `--chromium`,
  `--movil`, `device`, `JARVIS_MOTOR` y las evals se sacaron). El login lo hace él.
- **Contraseñas, llaves y documentos reales: nunca.** Una llave es un paso que hace la persona; su valor no queda ni en
  el script ni en el flujo.
- **Lo que pesa frena, con un criterio único** (`irreversible/`, ver «Lo que frena»): borrar, apagar o desactivar,
  pagar, comprar, reembolsar, enviar, publicar, desinstalar, revocar, elegir «production» o «master». Claude con `ask`
  frena con CONFIRMAR; una repetición automática espera el sí de la persona, y ahí también frena guardar o aplicar
  (salvo en las apps de práctica). **Un flujo `"production": true` no arranca en auto sin `--confirm-production`**, y
  aun así cada paso que cambia algo espera el sí. Hoy lo están los dos de VTEX en master
  (`flows/vtex/pasar-la-app-creditop-master…` y `apagar-el-auto-onboarding…`).
- **Un muro anti-bots o un captcha no se pasa** ni se investiga cómo pasarlo: es un NO PUDE.
- **Un flujo nace de una corrida, no se escribe a mano**: sus pasos traen localizadores verificados. Se edita lo que
  decide la persona (datos, pausas, nombre) y la marca `"production"`.
- **Claude trabaja de fondo**: un comando no trae su pestaña al frente; sólo lo que necesita a la persona (`point`, el
  modo guía) y los sitios marcados `front`.
- **Para un flujo largo, el motor del harness y no `look`/`act`**: analizar antes de cada acción cuesta segundos.
- Después de cambiar el **servidor**: `bin/cockpit restart jarvis --wait`. ⚠ **No alcanza con `make jarvis-install`** si
  Cockpit tiene Jarvis abierto: su copia (`go run`, compilada cuando se abrió) espera el puerto y toma el relevo en el
  hueco del reinicio, con el código viejo (la API nueva da 404 o 400; pasó dos veces el 2026-12-13). `lsof -nP
  -iTCP:5203 -sTCP:LISTEN` dice quién lo tiene: `jarvis-se` es la de fondo, `server` la de Cockpit. Después de cambiar
  la **extensión**: recargarla en `chrome://extensions`. El **CLI** se recompila solo al cambiar `cli/`, `docs/` o
  `irreversible/`.
- **El código en inglés, la interfaz y la prosa en español**; los nombres viejos siguen andando como alias
  (`cli/legacy.go`, ver «Decisiones que no se deshacen»).

### Dónde está cada cosa

| qué | dónde |
|---|---|
| el CLI (`bin/jarvis`) | `cli/` (`main.go` despacha; un archivo por tema: `batch.go`, `flows.go`, `record.go`, `recordings.go`…) |
| la API (:5203) | `server/` (`main.go` las rutas; `live.go`, `replay.go`, `flows.go`, `chrome.go`…) |
| qué frena (lo irreversible) | `irreversible/` (lo usan el CLI y el servidor) |
| la interfaz (:5202, Vue) | `src/App.vue`, `src/RunViewer.vue` |
| la extensión de Chrome | `extension/` (`background.js` el puente, `side-panel.*` el panel lateral) |
| los flujos | `flows/<app>/<id>.json` |
| las recetas y los mapas | `recipes/<app>/*.ts` (catálogo y trampas: `recipes/README.md`), `maps/<app>/` |
| la documentación por herramienta | `docs/` (se genera de las recetas y los mapas) |
| el método para aprender una herramienta | `GUIDE.md` |
| las apps de práctica | `apps/<id>/` |
| scripts de prueba y demos | `dev/` |
| lo que no va a git | `.data/` (corridas en `runs/`, grabaciones en `recordings/`, descargas; los perfiles de Chromium por host, de antes del 2026-11-07, se borraron el 2026-12-13) |
| la historia y las mediciones | `HISTORY.md` |

## Referencia

### La API, la interfaz y el tiempo real

- **La API** es Go en **:5203** (`server/main.go`): sesión en vivo, Claude, corridas, flujos, apps. `make jarvis`
  levanta todo (en Cockpit es la app Jarvis). **Corre además de fondo** desde el 2026-11-18 (`make jarvis-install`,
  LaunchAgent `com.creditop.my-tools.jarvis`, binario `jarvis/bin/jarvis-server`): `bin/jarvis` anda con Cockpit
  cerrado; el servidor de `make jarvis` espera el puerto y la interfaz usa la de fondo. `make jarvis-status` ·
  `make jarvis-uninstall`; su salida, `~/Library/Logs/my-tools-jarvis.log`. Al reiniciarse, la extensión se reconecta
  sola.
- **La interfaz** es Vue en **:5202**, para MIRAR y reproducir: lo que hay que hacer se le pide a Claude. Izquierda,
  «Abrir una página» y el árbol de **proyectos** con sus **flujos** (borrar un flujo o un proyecto entero:
  `DELETE /api/projects/<app>`, con sus corridas). Con un flujo abierto: su video y, a la derecha, Reproducir y lo
  que se edita (nombre, texto de cada paso, sacar pasos, datos, dónde para). Centro: el navegador en vivo, con sus
  controles en el pie (atrás, el punto de conexión, la URL, escritorio o teléfono, seguir a Claude, el tema y las
  regiones). Derecha: **Claude trabajando**. Abajo: Pasos, Script, Consola y Red.
- **El panel de abajo habla de lo mismo que el editor** (2026-12-13): con un flujo abierto, de su corrida guardada (sus
  pasos, su script, su consola y su red, `GET /api/runs/<id>/devlog`); en vivo, de la sesión que se mira si es de la
  cuenta elegida; si no, de nada, y lo dice. Su rótulo dice de qué habla. Antes seguía siempre a la última sesión
  mirada: con un flujo abierto mostraba la consola de otra cosa. Los filtros (sólo errores, todo) van en su menú, que
  queda marcado mientras filtran. Los proyectos de la barra arrancan cerrados, salvo el que se mira.
- **La portada es «Lo último»** (2026-12-13): sin sesiones (también en «Todas» y en una cuenta sin sesiones) muestra
  las 8 corridas más nuevas, con su palabra clave, su proyecto y su sitio, y «Ver el flujo» si dejó uno (o es una
  repetición de uno) o «Abrir la página» si no. Antes repetía «Abrir una página» y las tarjetas de los proyectos, que
  ya están en la barra: ahora sólo salen con la barra oculta.
- **Tiempo real**: UN stream SSE (`/api/events`) con las pestañas, el estado de cada sesión, los eventos de Claude, las
  corridas y los flujos; los cuadros van por `/api/live/frames?tab=N`. Los streams mandan un evento `ping` cada 10 s y
  la interfaz reabre el que pase 25 s sin traer nada.
- **Las pestañas de arriba son las CUENTAS** (decisión de Miguel, 2026-12-13: una pestaña por página sobraba, las
  vistas previas ya las muestran): una por perfil de Chrome con Jarvis (también los cerrados, más tenues; salen de
  `GET /api/chrome`), con la inicial en un círculo (no un color: los colores son de los grupos), el nombre, cuántas
  sesiones tiene y el punto si alguna trabaja o te necesita. Tocar una muestra sus sesiones en vista previa; con una
  sola sesión, ésa en grande, y otro toque vuelve a las vistas previas. Una tarjeta abre la sesión en grande. El «+»
  abre una sesión en la cuenta que se mira y abrir una página desde las vistas previas de una cuenta crea una sesión
  nueva ahí (`?profile=`; un perfil cerrado se abre solo). El botón de la derecha es «Todas»: las sesiones de todas
  las cuentas, con una franja por cuenta. Sin ninguna cuenta conocida, la tira vuelve a una pestaña por sesión.
- **La vista «Todas»** (el botón a la derecha de las pestañas; `#/all`): una grilla con cada sesión en vivo, su grupo,
  la meta y el último paso. Sus miniaturas van por UN stream (`/api/live/thumbs`, `server/thumbs.go`: un cuadro por
  segundo y sólo si cambió), porque un navegador abre a lo sumo 6 por servidor, y no cuentan como mirar.
- La skill **`jarvis`** (`.claude/skills/jarvis/`) lleva el ciclo a una conversación normal.

### Pestañas, grupos y limpieza

- **Una pestaña es una sesión**: su página, su Claude, sus pasos, su corrida y su flujo (un `Runner` + un `Asker`).
  Qué pestaña atiende un pedido lo dice `X-Jarvis-Tab` (por consola, `--session N` o `JARVIS_SESSION=N`); sin él, la
  última que se abrió. `tabs [new [url] | close N]`; `ask` fija la suya.
- **Grupos** (`server/groups.go`, `cli/groups.go`): cada meta de `start` va a su grupo de pestañas de Chrome
  (`--group 'VTEX' [--color blue]`, o uno con el nombre de la meta). La sesión la elige y la reserva el SERVIDOR
  (`POST /api/tabs/claim`, 90 s hasta que arranca su Claude). Un pedido con `--group G` y sin `--session` va a la
  última sesión de ese grupo; un grupo sin sesiones es 404. `groups [close G [--force] | move N G | color G C]`. Sólo
  se mueven al grupo las pestañas que abrió Jarvis.
- **Seguir a Claude** (el punto del pie: naranja sigue, gris quieto): la vista salta a la pestaña donde Claude actúa;
  si la persona eligió una a mano, se respeta 20 s.
- **Reutilizar** (`Tabs.Claim`): `start --url U` toma primero una sesión libre que ya está en el sitio de U; después
  una libre del grupo; después la vacía inicial; recién ahí una nueva.
- **Cerrar** (`server/cleanup.go`; el barrido de cada 30 s y `cleanup [--apply]` usan la misma regla): de lo que abrió
  Claude, una sesión terminada sin uso hace 3 min (`JARVIS_TAB_DONE_IDLE`), una con su meta abierta sin un comando
  hace 10 min (`JARVIS_TAB_IDLE`, `0` apaga el barrido) y las pestañas **huérfanas** (las abrió Jarvis, están en un
  grupo suyo y no las maneja ninguna sesión), con 60 s de gracia. **Nunca**: lo que abrió o compartió la persona, lo
  que la interfaz mira, un `ask`, una reproducción, un paso de la guía, un login en curso (`inFlight`) ni la ventana
  aparte de Wally. La última sesión no se borra: queda vacía.

### Chrome y la extensión

- **La extensión Jarvis** (`extension/`, MV3, versión 0.2.20; se carga «descomprimida» en `chrome://extensions`) se
  conecta a `/api/chrome/bridge` y pasa el CDP de las pestañas con `chrome.debugger`; `/api/chrome/cdp` le habla a
  Playwright como si fuera un Chrome (`ConnectOverCDP`). Playwright no baja ningún navegador. `server/chrome.go`.
- **Cada sesión es una pestaña real.** Las que abre Claude van al grupo «Jarvis» (violeta) y se cierran al terminar;
  cerrar una a mano termina su sesión. Jarvis sólo toca las pestañas que abrió él (lo niega la extensión, no sólo el
  servidor) y las que la persona compartió. Al terminar la última sesión se suelta el depurador.
- **Varios clientes de Playwright a la vez**: las sesiones de Jarvis y, en paralelo, el motor del harness u otro.
  Cada pestaña tiene dueño (`chromeTab.owner`): sus eventos van sólo a él y al irse suelta sólo las suyas.
- **Varios perfiles de Chrome a la vez** (`server/profiles.go`, desde la 0.2.19): cada extensión dice su perfil al
  conectarse (la cuenta, o un id propio si no tiene) y le toca su propio puente; nada se comparte entre perfiles. Cada
  sesión queda atada al perfil donde abrió: `start --profile <cuenta, una parte o nombre>` (`JARVIS_PROFILE`; también
  `open` y `tabs new`) lo elige; sin eso, el de la ventana con el foco. `bin/jarvis chrome` los lista y
  `chrome name <perfil> 'Trabajo'` le pone otro nombre. Lo que no sabe de perfiles (el motor del harness, una
  extensión anterior) va al activo. Andando en el Chrome de Miguel desde el 2026-12-13 (sus dos perfiles conectados).
- **Los perfiles con Jarvis instalado, aunque estén cerrados** (`server/installed.go`, 2026-12-13): el servidor lee los
  archivos de Chrome de la Mac (`Local State` y `Secure Preferences` de cada perfil, sólo lectura) y sabe qué perfiles
  hay, con su nombre y su cuenta, y en cuáles está Jarvis prendido. Un perfil toma el nombre que tiene en Chrome, y un
  nombre exacto gana sobre una parte de una cuenta (`--profile miguel` es el perfil «miguel», no
  `miguel@creditop.com`). `--profile <perfil cerrado>` lo abre con `--no-startup-window` (se carga sin ventana; la
  extensión se conecta en menos de 1 s) y espera hasta 20 s; la primera pestaña abre una ventana propia sin el foco
  (desde la 0.2.20). Entre varios conectados, uno con ventana gana como activo sobre uno cargado sin ventanas.
  `JARVIS_CHROME_DIR` cambia la carpeta de Chrome (las pruebas usan una de mentira). Los alias de `chrome name` se
  guardan por cuenta y sirven también con el perfil cerrado: Miguel tiene «personal» (`mig8at@gmail.com`) y
  «creditop» (`miguel@creditop.com`).
- **De fondo** (`server/focus.go`, `cli/focus.go`): una pestaña nueva se abre SIEMPRE detrás; al frente sólo va lo que
  necesita a la persona, los sitios marcados `front` en `focus.json` y todo con `focus follow on`. `focus check` mide si
  el sitio anda de fondo y lo guarda; `focus set` lo fija a mano. La extensión avisa qué pestaña mira la persona
  (`server/view.go`): una sesión de un sitio `front` que tiene que activarse mientras ella mira otra se muda a la
  ventana aparte.
- **La ventana aparte** (`server/aside.go`): `start --aside` abre la sesión en una ventana propia de Jarvis, sin foco
  y reusada (la misma del pool de AI Studio de Wally); nunca toma una pestaña compartida.
- **Cuándo una sesión necesita a la persona** (`server/attention.go`): Claude lo pide (`attention '<motivo>'`) o la
  sesión espera sola (un paso de la guía, una reproducción que espera, un login, un captcha). Se ve: 🔔 en el título,
  su grupo en rojo con «⚠», el número en el ícono de Jarvis y la tarjeta marcada en Cockpit.
- **El panel lateral** (`extension/side-panel.*`): el ícono de Jarvis lo abre con los grupos de la ventana y sus
  pestañas; la cruz de un grupo lo cierra con un segundo clic. Vista previa: `preview_start jarvis-side-panel` (:5299).
  El ícono sale de `extension/images/icon.svg` con `node jarvis/dev/icons.cjs`.
- **Que Chrome no las descarte**: cada pestaña de Jarvis va con `autoDiscardable: false`. El ahorro de energía (Chrome
  133+) igual puede congelar una de fondo que gaste mucho CPU.
- **`control.html`, la «pestaña Jarvis», ya no es un camino vigente.** Sigue en `extension/` (~540 líneas con
  `control.js` y `control.css`), pero nada la abre salvo `focus check`, que la usa como pantalla para dejar otra pestaña
  detrás (`chrome.tabs.sendBehind`). Con ella quedaron sin camino su bloque «Herramientas» (lo vigente es `bin/jarvis
  docs`) y el «Compartir» de pestañas: **hoy no hay forma vigente de compartir una pestaña tuya con Jarvis**; trabaja
  en las que abre. Qué hacer con ella (borrarla, o volver a abrirla desde el panel lateral) está pendiente de decidir.
- **Pruebas sin el Chrome de la persona**: `node jarvis/dev/chrome-stand-in.cjs` (un Chromium con la extensión
  cargada) y `dev/two-sessions.cjs`; con dos clientes en su Chrome, `dev/two-clients.cjs`.

### La sesión en vivo, el análisis y lo que se ve

- **Sesión en vivo** (`server/live.go`, `server/browser.go`): una pestaña transmitida por CDP, acciones por
  localizador, diálogos y descargas. Para que un sitio se vea como en un teléfono: `bin/jarvis ua iphone`.
- **Análisis** (`server/analyze.js`, `server/locators.go`, `server/frames.go`): lo interactivo de la pantalla con sus
  localizadores verificados (también en iframes) y los avisos (incluido MURO ANTI-BOTS). No saca captura. Verificar es
  lo que pesa: una consulta por candidato (`EvaluateAll`: cuántos encuentra y de qué control es cada uno), se para en
  el primero que sirve y se prueban 12 controles a la vez. En YouTube (150 elementos) `look` pasó de 12,5 s a 0,9 s
  (2026-12-13). Un análisis de más de 2 s deja en el log cuánto fue el script, los iframes y la verificación.
- **Consola y red por sesión** (`server/devlog.go`, `cli/devlog.go`): lo que la página dice en la consola y sus
  pedidos (tope de 500 por lista). Al `finish` o al cerrarse la sesión quedan con la corrida
  (`.data/runs/<id>/devlog.json`) y se leen con `--run <id|last>`.
- **`shot --full`** (`server/fullshot.go`): baja el elemento que de verdad se desplaza y deja una página por pantalla
  (`captura-01.png`, `-02`…), a la resolución real, con 48 px repetidos entre una y otra; lo que flota se esconde.
  Tope: 20 000 px CSS.

### Grabar en video

`bin/jarvis record start` … `record stop [video.mp4]` (y `record status`) graba la pestaña de la sesión en un mp4: sólo
la página, sin otras ventanas ni notificaciones de la Mac (`server/record.go`, `cli/record.go`). Pide ffmpeg
(`brew install ffmpeg`).

- Usa los cuadros del screencast: cada uno se guarda como JPEG con su hora en `.data/recordings/<id>/frames/`; al parar,
  ffmpeg los une (cada cuadro dura hasta el siguiente), a 30 cuadros por segundo, H.264, hasta 1920 px de ancho. Si la
  sesión se cierra grabando, el video se arma igual.
- **Los cuadros se borran solos** cuando ffmpeg termina bien y el mp4 no está vacío (desde el 2026-12-12: pesaban mil
  veces el video). `record start --keep-frames` (o `JARVIS_KEEP_FRAMES=1` en el servidor) los deja; si ffmpeg falla,
  quedan para volver a armarlo.
- **Las grabaciones de antes** se limpian a mano: `bin/jarvis recordings` lista lo que pesa cada una y
  `bin/jarvis recordings prune-frames` dice cuánto se libera (sin `--apply` no borra nada; con `--apply` borra sólo los
  cuadros de las que tienen su mp4). Lee el disco directo, sin la API.

### Claude: `ask` y la sesión desde la conversación

- **`bin/jarvis ask`** corre Claude Code (`claude -p`) sobre la sesión, desde una carpeta neutra (sin el `CLAUDE.md` de
  este repo, sus hooks ni los MCP) y con permiso sólo para el binario de Jarvis y `Read` (`cli/ask.go`, `cli/ask.md`,
  `server/ask.go`). Termina con una palabra clave: LISTO, NO PUDE, NECESITO o CONFIRMAR. Lo que termina en LISTO se
  guarda como flujo. Desde la interfaz, la API corre el mismo comando con `JARVIS_EVENTS=1`.
- **Desde la conversación** (`cli/main.go`, `cli/keep.go`, `server/keep.go`): `start` abre una sesión en el panel,
  cada comando aparece solo, `think` muestra lo que piensa (y es el subtítulo del próximo paso) y `finish` cierra.
  **Qué se guarda** lo dice `--keep`, en niveles que se incluyen: `none` (sólo investigar: se borra la corrida con sus
  fotos, consola y red), `run` (la corrida, el defecto), `flow` (además el flujo, si terminó en LISTO) y `recipe`
  (además la receta por API de esa corrida, `finish --recipe <nombre>`). `finish --keep …` lo cambia al final. El
  servidor ignora los comandos si no hay sesión abierta.
- **Modo guía** («Enseñame», `ask --guide`): Claude no toca la página; marca cada paso con `point` y la persona lo hace
  (`server/guide.go`).

### Lo que frena: `irreversible/` y los flujos de producción

Un solo criterio, en `irreversible/irreversible.go` (desde el 2026-12-12; antes eran dos regex copiadas en el CLI y el
servidor que no veían «SAVE», «apagar» ni elegir «production»). Pesa cada paso por su acción, el nombre del elemento y
el valor:

- **Irreversible**: un clic en algo que empieza con borrar/eliminar/quitar/vaciar, desactivar/deshabilitar/apagar/
  desconectar/desinstalar, revocar/dar de baja/cancelar la cuenta, pagar/comprar/reembolsar, enviar/publicar/
  despublicar/desplegar/promover (y sus pares en inglés: delete, remove, disable, turn off, uninstall, revoke, pay,
  buy, purchase, refund, send, submit, publish, deploy, promote…); elegir en un desplegable `production`,
  `producción`, `prod`, `master` o `live`, o un valor que apaga (`inactivo`, `disabled`, `off`…); marcar un casillero
  cuyo nombre es uno de esos verbos; desmarcar «Activo», «Habilitado» o «Enabled».
- **Commit**: un clic en guardar/save o aplicar/apply.
- El verbo tiene que ser la palabra entera: «Payment method», «Pagaré» o «Sendero» no cuentan.

Quién frena con qué:

- **Claude con `ask`** (`saveGuard`, `cli/main.go`): en un sitio real, lo **irreversible** se niega sin el sí de la
  persona en esa vuelta y Claude termina con CONFIRMAR. Guardar y aplicar van solos (Miguel, 2026-11-05). Qué sitio es
  de práctica lo decide el CLI (`JARVIS_PRACTICE`, por defecto `*.test`).
- **Una repetición** (`server/replay.go`, `stepDanger`): en `auto` (y en `fill`, para lo que llena sola) espera el sí
  de la persona en lo **irreversible** y en lo **commit**, salvo commit en una app de práctica de `apps/` (ahí un lote
  sigue de un tirón; borrar frena igual). El sí se da en Cockpit («Sí, hacelo (irreversible)») o en su pestaña;
  `batch` avisa con 🔔 y el motivo.
- **Un flujo de producción** (`"production": true` en su JSON, al lado de `device`; se marca a mano y una grabación
  nueva no se lo saca): en `auto` **no arranca** sin `--confirm-production` en `batch` (o `confirmProduction` en
  `POST /api/flows/<app>/<id>/replay` y `/api/live/replay/start`), y aun confirmado **cada paso que cambia algo**
  (clic, escribir, elegir, marcar, teclear) espera el sí. Una corrida que salió de uno pesa igual. `flows` lo marca
  «⚠ PRODUCCIÓN».

### Flujos

`flows/<app>/<id>.json` (`server/flows.go`, `server/repair.go`, `cli/flows.go`): meta, inicio, dispositivo, si es de
producción y los pasos (acción, localizador estructurado, valor, instrucción, porqué).

- Un paso que escribe o elige es un **dato** (`param`: se cambia antes de reproducir); `pause` lo deja para la persona.
  Una reproducción completa sin arreglos lo marca **verificado**.
- **Un flujo, no dos iguales**: una grabación con el mismo recorrido que uno de la app (los mismos pasos sobre los
  mismos elementos, sin mirar los datos) o con el mismo nombre ACTUALIZA ése; quedan su id, su nombre, cuándo se creó,
  si es de producción y lo que decidió la persona. `finish --flow <app>/<id>` elige cuál; `--new-flow` fuerza uno
  aparte.
- `flows [app]` los lista, `flows show <app>/<id>` muestra uno (pasos, datos, cuándo se creó, actualizó y verificó;
  `flows <app>/<id>` también anda), `flows rm` lo borra y `flows rename` le cambia el nombre (el id no cambia).
- **Se repara solo**: si al repetir un elemento ya no está, busca uno del mismo tipo con un nombre parecido y, si UNO
  gana claro (al menos 0,5 de parecido y 0,15 sobre el segundo), sigue con ése. El arreglo queda PROPUESTO en el flujo
  (`repairs`) y se aprueba con `flows repairs <app>/<id> --apply` (o `--discard`), o en Cockpit. Lo que pesa frena
  igual (mira el nombre nuevo). No repara un elemento sin nada parecido ni dos igual de parecidos.

### Reproducir, lotes y corridas

- **Reproducir** (`server/replay.go`) es sin Claude. La interfaz usa `fill`, «autorrellenar»: escribe, elige y marca
  sola con los datos del JSON, y cada botón o enlace lo toca la persona; también para en una llave, en un «lo hago
  yo», en un campo sin valor o si el elemento ya no está. El servidor tiene además `auto` (todo salvo lo que pesa) y
  `teach` (todo la persona). Cada reproducción es una corrida nueva.
- **Lotes** (`cli/batch.go`): `batch <app>/<flujo> --data datos.csv [--parallel 3] [--group G] [--aside]
  [--start /ruta] [--mode auto|fill] [--timeout 10m] [--confirm-production] [--json]`. Cada columna del CSV es un dato
  del flujo por su nombre (tildes y mayúsculas no importan; una columna que no existe se niega y dice cuáles hay). Las
  filas se reparten entre N sesiones de un grupo (por defecto «Lote · <flujo>»). Un flujo que entra por una página que
  borra lo anterior (el «/?reset» de la demo) necesita `--start`. Al final, un resumen por fila: cómo terminó, pasos
  de la herramienta y de la persona, errores de consola y de red, segundos y su corrida.
- **Corridas** (`server/report.go`): cada trabajo o reproducción guarda en `.data/runs/<id>/` sus fotos de antes y
  después de cada paso, el punto de la interacción, el porqué, el script y la consola y la red. No se muestran
  sueltas: son el video («Cómo se hizo») del flujo. **Al tablero llegan por el cierre**: `make closeout TASK=N` las
  pone en el bloque del día como `jarvis:<id>` (Jarvis no escribe en el tablero).

### Proyectos y la escalera

Cada proyecto mide **hasta dónde llegamos con cada tarea** (decisión de Miguel, 2026-12-13): cuanto más arriba, menos
depende de la pantalla.

| nivel | nombre | la vara |
|---|---|---|
| 0 | Entendida | la tarea está declarada con su pantalla (`where`) |
| 1 | A mano con Claude | hay flujo: se hizo en vivo al menos una vez |
| 2 | Interfaz automatizada | el flujo (o una variante) se repitió solo, sin Claude y sin arreglos, o una receta por pantalla corrió bien |
| 3a | API con tu sesión | una receta repite los pedidos desde tu Chrome, con tu login, y corrió bien |
| 3b | API propia | una receta llama a la API con una llave, sin navegador, y corrió bien |

Hubo un nivel 4 (un CLI propio sobre la API) y se sacó el mismo día (Miguel: «trabajo extra que no aporta»): la receta
por API ya es el comando que repite la tarea. La escalera termina en la API.

- **Se mide por TAREA, no por herramienta** (en VTEX, crear un producto va por API y lo que sólo existe en el admin
  va por pantalla). **Lo calcula Jarvis con la evidencia** (`server/levels.go`): nadie lo marca a mano. Cada escalón se
  mide por separado (una tarea puede tener API sin flujo): el nivel es el más alto que anda, y uno que falló queda en
  rojo y se avisa (⚠) sin bajarlo.
- **El catálogo** es `jarvis/levels/<proyecto>.json`: cada tarea con `id`, `name`, `where`, `flow` (y `flows`, sus
  variantes: comprar en otro workspace es la misma tarea), `recipes` (el camino
  de cada una lo dice su código: `docs`) y, si hace falta, `ceiling` (el techo, con el
  porqué). Un flujo que el catálogo no nombra también cuenta como tarea: los proyectos reales sin catálogo se ven por
  sus flujos.
- **La evidencia** está en `.data/evidence.jsonl`: cada receta anota al terminar si salió bien (`recipes/args.ts`, sólo
  las que lo importan). El 2 sale del flujo verificado (una repetición completa en automático o con `batch`) o de una
  receta por pantalla que corrió bien.
- **Dónde se ve**: la portada de cada proyecto («Hasta dónde llegamos»: una fila por tarea, un punto por escalón y su
  detalle al tocarla) y el nivel más alto en la barra lateral (`N3b`). `GET /api/levels[/<proyecto>]`.
- **VTEX es el primero real** (`levels/vtex.json`, 2026-12-13): 13 tareas que cubren sus 14 flujos. Colección, cupón,
  pedido y configuración de pagos están en 3b (sus recetas por API corrieron bien); las compras, el ambiente y el
  auto-onboarding de la app siguen en 1 (falta repetir sus flujos solos); los sinónimos tienen techo 3a (no hay API
  con la llave). Para juntar evidencia sin riesgo se corren las recetas reversibles y las de sólo lectura; las que
  compran (la cuenta `creditop` cobra en producción) o crean productos, no.
- **El prototipo** son las apps de práctica: Inventario llega al 3b en «Crear un producto» (su API pide la sesión de
  la página o la llave de práctica `practice-inventory`); Demo Tareas tiene el techo en 2
  (guarda en el navegador); Verificación, en 1 (el código lo escribe la persona); Panel Andino está en 0. Lo que
  sigue es catalogar las herramientas reales (VTEX, Shopify, el backoffice).

### Proyectos y apps de práctica

**Un proyecto es el TRABAJO con una herramienta, no un dominio** (decisión de Miguel, 2026-12-13): VTEX, Shopify, AI
Studio, el backoffice. Vive en `flows/<id>/project.json` (`name`, `description`, `hosts`, `start`), al lado de sus
flujos; el id es el mismo de su carpeta de recetas (`recipes/vtex`, `recipes/shopify`).

- **Sus sitios** (`hosts`) aceptan comodín (`*.myvtex.com` toma las tres tiendas) y puerto (`localhost:5195`). Una
  sesión que arranca en uno de ellos guarda ahí sola; un host que no es de nadie queda en una carpeta con su nombre
  (`www-youtube-com`), que se ve entre los proyectos hasta que se mueve.
- **Un flujo puede pasar por sitios que no son del proyecto**: el correo de Shopify se mandó desde Gmail, la compra de
  VTEX se cierra en la originación. Se abre la sesión con `start --project <id>` (el flujo va ahí aunque arranque en
  YouTube) o se mueve después: `flows move <app>/<id> <proyecto>`, o el selector «Proyecto» del flujo en la interfaz.
  La portada del proyecto muestra sus sitios y, aparte, «también pasa por» los demás, con cuántos flujos.
- `bin/jarvis project list` (con los sitios y lo que queda sin proyecto) · `project <id> '<nombre>' <url>` (uno nuevo)
  · `project site <id> <host|*.dominio>` (un sitio más). En la interfaz, los proyectos van arriba y las apps de
  práctica abajo, bajo «Práctica».

Las apps de práctica viven en `apps/<id>/app.json` (`name`, `port`,
`description`, `start`): la API las sirve al arrancar y las trata como sitios REALES, y un flujo guarda sus URLs
relativas a la app.

- **Demo · Tareas** (:5207): crear, actualizar, borrar; trae flujos en `flows/tasks/`.
- **Panel Andino** (:5206): un admin de tienda con medios de pago, envíos y una app en iframe.
- **Verificación** (:5208, `apps/verify`): un código de un solo uso que «llega al celular» y un «mantené apretado»,
  para practicar `attention`.
- **Inventario** (:5220, `apps/inventory`): la única con API (`"api": true`, `server/practiceapi.go`), para practicar
  las recetas por API. Su API pide credenciales como un admin real: la cookie que deja la página al abrirse o la llave
  de práctica (`apiKey` en su `app.json`, `Authorization: Bearer`); sin ninguna, 401.
- Para practicar sesiones en paralelo: `dev/parallel-tasks.sh [N]`, `dev/two-groups.sh`; para mirarlas,
  `dev/parallel-demo.sh [pausa]` (2 grupos × 3 sesiones, abre Cockpit en «Todas»); `dev/attention-demo.sh [N]`.

### Recetas, mapas y documentación por herramienta

- Una **receta** es una tarea completa de una herramienta con parámetros, sin clics:
  `make jarvis-recipe APP=vtex RECIPE=create-product ARGS='--name … --price …'`. Va por la **API** cuando la
  herramienta la tiene y por pantalla lo que sólo existe en el admin. Catálogo y trampas: `recipes/README.md`.
- El **mapa** de una herramienta (`maps/<app>/map.json`) son sus pantallas y elementos con un nombre nuestro y el
  localizador verificado: `make jarvis-map APP=vtex A=save SCREEN=… FRAME='#raccoon-iframe'` lo arma sobre la pestaña
  tal como está y `A=verify` falla si un elemento ya no está. Antes va el **barrido de secciones**
  (`node jarvis/dev/sweep.ts <app> <url>` → `maps/<app>/sections.json`; el método: `GUIDE.md`).
- **Una receta desde un flujo**: `make jarvis-recipe-from FLOW=… APP=… NAME=…` escribe su esqueleto
  (`recipes/from-flow.ts`); `make jarvis-recipe-api FLOW=… APP=… NAME=…` (`recipes/api-from-flow.ts`) escribe una que
  repite los pedidos que escribieron en la corrida del flujo, sin pantalla (`VERIFY=1` la corre una vez).
- **La documentación por herramienta** se **genera del repo** (`docs/`, sin escribirse aparte): por herramienta, sus
  recetas (con su camino: `api`, `session` o `screen`; qué escriben; sus avisos ⚠), los casos grabados, las pantallas
  y los flujos de los hosts de `maps/<app>/tool.json`. Por consola y sin servidor: `bin/jarvis docs` (también
  `GET /api/docs[/<app>]`). El conteo sale de los archivos: un `.ts` de `recipes/<app>/` es receta si su cabecera
  tiene la línea `make jarvis-recipe …`; sin ella es un módulo de apoyo (`page.ts`, `pool.ts`). Para que una receta
  salga bien documentada: su primer párrafo es el título, `make jarvis-recipe …` el uso, una línea con «ESCRIBE» lo
  que escribe y cada «⚠» un aviso.

### El harness en tu Chrome

- **Cualquier caso**: `make jarvis-walk CASES='#hash:entidad' [TARGET=local] [FLOW=…] [HANDS=1]` es
  `harness-walk-wizard ENGINE=browser` con `JARVIS_CHROME=1`, por defecto en LOCAL con el buró dictado al mock. Antes
  de la primera corrida local: `make harness-doctor TARGET=local` y que el wizard tenga su `.env.local`. **Canal de
  asesor**: `FLOW=merchant ADVISOR=c<hash>-fake@creditop.com` carga la sesión de prueba del comercio y, en el handoff
  de una CreditopX, el cliente sigue en una pestaña propia.
- **Compra VTEX automática**: `make jarvis-vtex-purchase TARGET=qa [HANDS=1]` es `harness-vtex CASES=rotativo` con
  `JARVIS_CHROME=1`: el motor del caminador (`harness/pkg/wizard-browser.ts`) se conecta por `/api/chrome/cdp` a una
  pestaña nueva con el agente de iPhone. `HANDS=1`: rellena todo y marca en violeta lo que toca la persona.

## Cómo se valida

- **Go**: `go build ./... && go vet ./... && go test ./...` sobre `jarvis/...` (`server/`, `cli/`, `docs/`,
  `irreversible/`). **La interfaz**: `npx vite build`, y contra el estándar de `tools/ui` `make style-check` y
  `make style-contrast ONLY=jarvis` (en los dos temas, con `THEME=light`).
- **En la práctica, en tu Chrome**: `bin/jarvis open <url>` y `look`. Las recetas se prueban corriéndolas.
- **La extensión sin tu Chrome**: `node jarvis/dev/chrome-stand-in.cjs` (un navegador de prueba con la extensión
  cargada; no es un motor para trabajar). JS de la extensión: `node --check`.
- **`ask` sin gastar**: `JARVIS_CLAUDE=<script>`, un Claude simulado que habla `stream-json`; la configuración
  `jarvis-prueba` (`.claude/launch.json`) levanta otra copia de la interfaz con él. Las evals se sacaron el
  2026-11-07 (gastaban tokens; su historia está en git: `jarvis/evals/`, `cli/evals.go`).

## Decisiones que no se deshacen

- **Todo lo que es código va en inglés; la interfaz y la prosa, en español** (Miguel, 2026-11-07): carpetas
  (`flows/`, `maps/`, `recipes/`), archivos, comandos de `make` y de `bin/jarvis`, flags y claves JSON (los flujos, las
  corridas, las apps y la API entre el servidor, la interfaz y la extensión, desde el 2026-11-11; lo guardado se migró
  una vez y no hay código que lea las claves viejas). **Los nombres viejos siguen andando**, porque las tareas guardan
  el comando exacto: los targets y variables de `make` (`jarvis-receta`, `RECETA=`, `MANOS=`…, en
  `HARNESS_OLD_TARGETS`/`HARNESS_OLD_VARS`), los nombres de las
  recetas (`JARVIS_OLD_RECIPES`), los comandos y flags de `bin/jarvis` (`cli/legacy.go`, el único español a propósito
  del código: `make tablero-naming` lo acepta sólo ahí), los flags de las recetas (`recipes/args.ts`),
  `JARVIS_SESION`, `JARVIS_FLUJOS`, `JARVIS_MANOS` y un `proyecto.json` viejo. Las apps de práctica imitan un admin en
  castellano: sus textos, datos e `id` del HTML siguen en español a propósito (los flujos los usan como selectores).
- **Qué sitio es de práctica lo decide el CLI**, no el modelo (`JARVIS_PRACTICE`, por defecto `*.test`). Las apps
  locales cuentan como reales para Claude a propósito: así se entrena el frenar antes de lo irreversible.
- **Sólo lo que pesa frena** (decidido el 2026-11-05, ampliado el 2026-12-12): el criterio es `irreversible/`, el mismo
  en el CLI y en la reproducción. Con Claude, guardar y activar van solos.
- **Un muro anti-bots o un captcha no se pasa.** **Contraseñas, llaves y documentos reales: nunca.**
- **Un flujo nace de una corrida, no se escribe a mano.**
- Se sacaron (2026-11-05) el explorador de sitios, la investigación de páginas públicas, las descargas de contenido,
  Credidemo y Tienda Andina; y (2026-11-07) el Chromium propio y las evals. La historia está en git.

## Trampas vigentes

El detalle y la historia de cada una, con las ya resueltas: [`HISTORY.md`](HISTORY.md) §«Las trampas».

**Del puente y la extensión**

- **El puente imita lo que `chrome.debugger` no tiene**: Playwright pide `Target.getTargetInfo` sin sesión,
  `Target.attachToBrowserTarget` y una segunda sesión para el screencast (`pw-alias-N`, un alias de la misma pestaña).
  Si una versión nueva de Playwright falla al conectar, el error dice qué comando falta: se contesta en
  `handleCommand`.
- **Las respuestas vuelven a Playwright en orden con los eventos** (`sendThen`, desde el lector de la extensión). Para
  ver qué pasa por el puente: `JARVIS_CDP_LOG=<archivo>` (con la API de fondo, `launchctl setenv JARVIS_CDP_LOG …` y
  reiniciarla; `unsetenv` al terminar): un → sin su ← es el que quedó colgado.
- **Los eventos de depuración tienen que salir en orden**: la extensión mira las pestañas permitidas en una copia en
  memoria, sin `await`.
- **El puente no reenvía `Browser.close`** (ni `Browser.crash`, `Target.disposeBrowserContext`): es el Chrome de la
  persona.
- **Al reconectarse, la extensión suelta el depurador** de las pestañas; si no, la sesión siguiente no arranca.
- **Con el servidor apagado, la extensión pregunta por HTTP antes de abrir el socket** (desde la 0.2.18): un `new
  WebSocket` fallido se anota como error en `chrome://extensions`. Los errores viejos se borran con «Borrar todo».
- **Probar la extensión con un Chromium de Playwright**: ese Playwright rechaza solo los diálogos que nadie escucha;
  hay que registrarle un `page.on('dialog', () => {})` vacío. Y si el mismo proceso de Node corre `bin/jarvis` con
  `execFileSync`, se traba: las llamadas van con `execFile`.

**De las pestañas y el paralelismo**

- **Varias sesiones en la misma app comparten su `localStorage`** y Chrome no hace atómico «leer, cambiar, escribir»
  entre pestañas. Lo que funciona: que dos cambios distintos nunca escriban la misma clave (una por tarea, por
  invitación, por sección) y el evento `storage`. Al probar una app real en paralelo, es lo primero que hay que mirar.
- **Una pestaña de Jarvis detrás NO se oculta para la página** (`visibilityState` `visible`, animaciones y
  temporizadores andando), probablemente por el screencast. Si el screencast se apaga, deja de valer: `focus check` lo
  vuelve a medir.
- **Una pestaña nueva nace activa en la ventana aparte** y después se muda inactiva a la ventana de la persona (desde la
  0.2.15): abierta detrás y sin foco no se terminaba de armar (381 px de ancho, miniatura negra).
- **`Runner.State().Busy` es true en TODA sesión con página** (la sesión en vivo corre como un trabajo): para «está
  haciendo algo», `inFlight` (`cleanup.go`).
- **Un GET de la interfaz no es uso de una pestaña**: cuenta un pedido del CLI, una acción de la persona (todo lo que no
  es GET) y mirarla (el stream de cuadros abierto).
- **Las ventanas emergentes se escuchan con `page.OnPopup`**, no con `OnPage` del contexto (es el de todo tu Chrome).

**De Playwright y la página**

- **El driver de Playwright se arma desde npm** (`server/driver.go`): el CDN de playwright-go ya no publica los zips.
  Queda en `~/.cache/ms-playwright-go/<versión>/`; `replay.cjs` usa ese mismo `playwright-core`.
- **Vite escucha sólo en IPv6**: las URLs van con `localhost`, nunca `127.0.0.1:5202`.
- **Los manejadores de eventos de playwright-go corren en el hilo del driver**: llamar ahí a algo que espera respuesta
  (Evaluate, Screenshot, Accept de un diálogo) lo traba. Anotan y mandan a un canal o una goroutine.
- `Dblclick` de playwright-go manda un campo que el driver rechaza: se usa `Click` con `ClickCount: 2`.
- **Un `confirm()` sin atender se descarta en silencio** y la acción sale ✓ sin hacer nada: se contestan según
  `dialog accept|dismiss`.
- **`innerText` del body no ve Shadow DOM ni iframes**: `text` los suma.
- **El primer texto de una página grande suele estar oculto**: `wait` espera la primera coincidencia visible.
- **La versión de la página sube sola**: una acción con un número viejo se niega salvo que ese número siga nombrando lo
  mismo (el CLI manda el nombre).
- **El cuadro de un paso se mide ANTES de actuar** (`shotBefore`) y **las fotos esperan a que la página cargue**.
- **El error de una acción suma la causa del registro de Playwright** (`callLogWhy`: quién tapa el clic, no se ve…).
- **En la pantalla de usuarios del Panel Andino «Correo» aparece dos veces**: `fill 'Correo'` se niega; se apunta al
  campo por su número del `look`.

**De Claude (`ask`)**

- **Claude Code de consola necesita su propia sesión**: `CLAUDE_CODE_OAUTH_TOKEN` exportada (de `claude setup-token`).
  Una meta lanzada desde la interfaz hereda el entorno de la API: sin ese token en la shell de `make jarvis`, el panel
  muestra el error de login.
- **Claude Code corre en su propia sesión (`setsid`)**: un Ctrl-C o el «Frenar» no le llegan solos (`runClaude` se los
  pasa a su grupo), y la respuesta a un NECESITO/CONFIRMAR se lee de `/dev/tty`.
- **Sin la palabra clave**, `ask` la pide reescrita una vez, y la reconoce aunque venga con Markdown.
- **`\b` en Go (RE2) es sólo ASCII**: después de la «í» de «sí» no hay límite de palabra. `affirmative` e
  `irreversible/` usan `([^\pL]|$)`.
- **El costo de una corrida depende de la caché de prompts** (US$ 0,066 con 2 400 tokens escritos a caché, US$ 0,325
  con 13 900): la telemetría de `ask` (modelo y tokens) está para comparar eso.
- **`look` muestra primero lo que está en pantalla**, agrupa los repetidos y corta en 40 (`--search`, `--all`).

**De la interfaz**

- **Una ventana emergente que abre la persona a mano** (un «Entrar con Google») se muestra en el editor y recibe su
  clic y su teclado hasta que se cierra (`showPopup`). Lo que se teclea ahí no queda en ningún paso ni registro.
- **Ctrl+V en la página en vivo** pega con el evento `paste` (`onCanvasPaste`): el navegador manejado tiene su propio
  portapapeles, vacío.
- **Dos ediciones de un flujo que llegan juntas se pisaban**: leer, cambiar y escribir un flujo va con `flowsMu`.
- **En automático, la repetición pasa un instante por `waiting`** antes de actuar sola: un cliente que corta en
  `waiting` cree que espera a la persona (`batch` avisa recién a los 2,5 s).
