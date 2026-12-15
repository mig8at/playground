# Jarvis — la historia y el porqué

Cómo se llegó a cada pieza de Jarvis: lo que se midió, lo que costó, lo que se probó y se descartó. Vivía en
[`CLAUDE.md`](CLAUDE.md) hasta el 2026-12-12, en una tabla con celdas de hasta 12.700 caracteres; se mudó acá **sin
cambiar lo que dice** (sólo partido en párrafos, `flujos/` → `flows/` y unas notas *[2026-12-12: …]* donde algo dejó de
valer), para que `CLAUDE.md` diga cómo se usa y qué reglas rigen. **Lo vigente manda en `CLAUDE.md`**: si algo de
acá lo contradice, acá está viejo.

## 2026-12-13: quién hizo cada paso

Miguel: «saber cuándo un cambio es de uno o de Claude». Hasta acá sólo quedaban los pasos de Claude (sus comandos): lo
que la persona hacía a mano en la página no aparecía en ningún lado, y el campo `manual` de los pasos ya no lo marcaba
nadie desde que se fue el modo guía. Ahora `manual.js` escucha en la página los clics y los campos al soltarse y el
servidor los anota como pasos de la persona, con su localizador verificado si el elemento sigue ahí. Probado en Demo
Tareas, desde el editor (`/api/live/input`): Claude abrió el formulario, la persona escribió título y notas y tocó
«Crear tarea», Claude buscó y la persona recargó; los siete pasos salieron en orden y con su dueño, y el flujo los
marcó «lo hiciste vos». El primer intento dejaba el campo después del clic que lo soltaba (se procesaban en paralelo):
ahora van de a uno. Un clic real en la pestaña de Chrome pasa por los mismos eventos, pero no se probó con la mano.

## 2026-12-13: sin repetición, lotes, arreglos ni foco por sitio

La segunda tanda del mismo día. Medido sobre los 47 flujos guardados y la configuración:

- **Repetir un flujo sin Claude** (`server/replay.go`, `POST /api/flows/<app>/<id>/replay`, `/api/live/replay/*`, el
  «Reproducir» de la interfaz que autorrellenaba, el modo `auto`): sólo 6 flujos se repitieron alguna vez entero, los
  6 de Demo Tareas e Inventario. Ningún flujo de un proyecto real.
- **Lotes** (`bin/jarvis batch` con un CSV): todas sus corridas fueron de práctica.
- **La autorreparación** (`server/repair.go`, `flows repairs`): nunca propuso un arreglo en ningún flujo.
- **Las pausas** (`pause`, «lo hago yo») y la marca **verificado**: sólo tenían sentido para la repetición.
- **El foco por sitio** (`server/focus.go`, `cli/focus.go`, `focus check|set|follow`, `focus.json`, y en la extensión
  `chrome.tabs.surface` y `chrome.tabs.sendBehind`): `focus.json` nunca guardó un sitio. Claude trabaja siempre detrás.

Lo que quedó: el flujo es el registro de cómo se hizo y la base de su receta. En la escalera, el nivel 2 pasa a ser
sólo «una receta por pantalla corrió bien» (con flujo y sin esa receta queda pendiente, con el comando que la
escribe); Demo Tareas bajó de 2 a 1 porque su 2 venía de flujos verificados por repetición. Las ayudas que guardan un
paso y lo dicen en palabras (`Ref`, `replayable`, `stepInstruction`) pasaron a `server/steps.go`; lo que guide.go
conservaba (lo que cambió en cada campo, el «por qué» de Claude) pasó a `server/changes.go`. La ventana aparte
(`--aside`) queda: la usa Wally. La extensión pasa a la 0.2.22.

## 2026-12-13: Jarvis se enfoca en Claude manejando tu Chrome

Medido sobre las 252 corridas guardadas: 115 salieron de Claude desde la conversación, 27 son repeticiones (todas en
apps de práctica) y ninguna de `bin/jarvis ask` ni del modo guía. Miguel eligió sacar lo que no se usaba:

- `bin/jarvis ask` (Claude Code por consola, `claude -p`, ~1.000 líneas: `cli/ask.go`, `cli/ask.md`, el proceso en
  `server/ask.go`, `/api/ask` POST, `/answer` y `/stop`, la tarjeta de pregunta y «Frenar» del panel). El panel
  «Claude» queda para la conversación. Con él se fueron `saveGuard` y `JARVIS_PRACTICE`, que sólo valían dentro de
  `ask`. Sus reglas de manejo pasaron a `.claude/skills/jarvis/driving.md`.
- El modo guía (`point`, `ask --guide`, «Hecho / No lo encuentro») y el modo `teach` de la repetición. El cuadro que
  marca el paso de la persona sigue: lo usa la repetición en `fill`.
- La «pestaña Jarvis» (`extension/control.*`, ~600 líneas) y su «Compartir»: nada la abría. `focus check` activa otra
  pestaña de la ventana. La extensión pasa a la 0.2.21.
- Panel Andino y Verificación (nivel 0, sin flujos) y las demos que las usaban.
- El enlace «ver la repetición» de un arreglo, que llevaba a una ruta que no existe.

## 2026-12-13: sin escalón CLI, y el panel sigue al editor

- Se sacó el nivel 4 (CLI): Miguel lo vio como trabajo extra que no aporta; la receta por API ya es el comando.
- Recorriendo la interfaz por regiones: el panel de abajo mostraba la consola de la última sesión mirada aunque el
  editor tuviera un flujo o una cuenta sin sesiones. Ahora muestra lo mismo que el editor (la corrida del flujo o la
  sesión), con su rótulo. Los filtros pasaron al menú de la región (la barra desbordaba a 1024 px), la barra lateral
  arranca con los proyectos cerrados y «1 flujos» dice «1 flujo».
- La portada repetía la barra lateral («Abrir una página» y los proyectos). Ahora es «Lo último»: las corridas más
  nuevas, con su flujo o su página, y es también el vacío de «Todas» y de una cuenta sin sesiones (antes, tres textos
  sueltos sin nada que tocar).
- ⚠ Un `watch` lee su fuente en el acto: uno nuevo leía `viewedTab` antes de su declaración y la página no cargaba en un
  navegador limpio (en el que ya estaba abierto no se veía). Lo atrapó `make style-contrast`; se pasó a `onMounted`.

## 2026-12-13: la escalera de VTEX

- Primer catálogo de una herramienta real: 13 tareas de VTEX, con su pantalla, sus flujos y sus recetas. Hicieron falta
  dos cambios en el cálculo: las variantes de una tarea (`flows`: las cuatro compras con auto-onboarding son una) y
  las recetas por pantalla, que cuentan para el 2 (manejan la interfaz solas, sin Claude).
- Evidencia real con lo que no deja rastro: la colección y el cupón por API (creada y borrada, creado y archivado), la
  configuración de pagos y el último pedido (sólo leen). Cuatro tareas quedaron en 3b. Las compras y los productos no
  se corrieron: la cuenta cobra en producción.

## 2026-12-13: los proyectos son el trabajo, no el dominio

- La barra lateral mostraba carpetas por host (`admin-shopify-com`, `creditop-myvtex-com`…): Shopify estaba partido en
  cuatro y el correo de Shopify vivía en `mail-google-com`. Miguel pidió nombres claros y que un proyecto junte las
  páginas por las que pasa su trabajo, aunque no sean de su dominio (subir a YouTube el video de Shopify).
- Ya existía `project.json` con varios hosts, sin usar. Se le sumaron comodines, descripción, el proyecto de la sesión
  (`start --project`, que gana al primer sitio), `flows move` y los sitios de cada flujo. Los 41 flujos de sitios
  reales pasaron con `git mv` a diez proyectos (VTEX 14, Shopify 16, Harness 4…), con el mismo id que sus recetas.
- Probado de punta a punta: una sesión que arrancó en Inventario con `--project tasks` guardó su flujo en Demo Tareas,
  `flows move` lo pasó a Inventario y se borró. En la interfaz, el selector «Proyecto» del flujo y «también pasa por»
  en la portada.
- ⚠ Al reinstalar con `make jarvis-install`, la copia de Cockpit (compilada al abrirse) tomó el puerto en el hueco del
  reinicio, dos veces: la API nueva daba 404. Se reinicia con `bin/cockpit restart jarvis --wait`.

## 2026-12-13: las cuentas en la interfaz y la escalera de cada proyecto

- **Las pestañas son las cuentas.** Primero se probó separar la tira de pestañas por cuenta con un rótulo; Miguel
  prefirió que las pestañas fueran directamente las cuentas, porque las vistas previas ya muestran las páginas. Una
  cuenta con una sola sesión la abre en grande; con varias, muestra sus vistas previas.
- **La escalera.** Miguel propuso cuatro niveles (cursor, comandos sin cursor, APIs sin interfaz y CLI). Se ajustaron:
  la línea entre el 1 y el 2 no es el cursor (Jarvis ya toca por localizador), sino si hace falta Claude cada vez;
  el nivel de API se partió en «con tu sesión» y «propia» (sin navegador); se sumó el 0 (entendida); el nivel va por
  tarea y lo calcula Jarvis. Se prototipó en las apps de práctica antes de las herramientas reales. «Crear un
  producto» de Inventario subió los seis escalones corriendo cada pieza: el flujo verificado por `batch` en
  automático, la receta con tu sesión, la receta nueva por API con la llave de práctica y el CLI nuevo. Con una llave
  equivocada, el 3b quedó en rojo y volvió a verde al corregirla.

## 2026-12-13: los perfiles de Chrome y el análisis rápido

- **Los perfiles con Jarvis instalado** (`server/installed.go`): el servidor lee los archivos de Chrome de la Mac y ve
  también los perfiles cerrados. `--profile <perfil cerrado>` lo carga con `--no-startup-window`. Medido en el Chrome
  de Miguel: la extensión se conecta en menos de 1 s y no aparece ninguna ventana. La primera pestaña ahí fallaba con
  «No current window»; la 0.2.20 abre una ventana propia sin el foco. Los alias de `chrome name` se guardan por cuenta
  y sirven con el perfil cerrado («personal» y «creditop»). Con Chrome cerrado del todo, `start --profile personal` y
  `--profile creditop` con YouTube anduvieron los dos.
- **El análisis** tardaba en esa prueba 57 s en «creditop». No era el perfil (example.com: 2,3 s en los dos), sino
  verificar los localizadores: en YouTube, 154 elementos y 684 candidatos, de a uno y con dos consultas cada uno, el
  95 % del análisis (6 s con la página quieta, 45 s mientras cargaba). Tres cambios: parar en el primer candidato que
  sirve (los demás no se usaban), 12 controles a la vez y una sola consulta por candidato con `EvaluateAll`. Se
  comprobó que no cambia lo que se elige: `look --all` dio idéntico antes y después en 11 pantallas de las apps de
  práctica (con un `nth` en Pagos y un iframe en creditoya). Resultado en YouTube: `look` de 12,5 s a 0,9 s, `open`
  de 24,8 s a 6 s y el `start` de la prueba de 57,7 s a 6,5 s. Gmail queda en ~6 s por `look`: la página nunca se
  queda quieta y la espera llega a su tope (a propósito, `settle`).

## 2026-12-12: lo que frena y los cuadros de las grabaciones

De la revisión de herramientas de ese día (`tablero/tasks/miguel/artifacts/tool-review-2026-12-12/`, J1 y J3):

- **Flujos de producción que se repetían solos.** Dos flujos grabados sobre el admin de VTEX en master
  (`creditop-myvtex-com/pasar-la-app-creditop-master-a-ambiente-produccion…`: elegir `production` y SAVE;
  `apagar-el-auto-onboarding…`: desmarcar y SAVE) se podían repetir con `bin/jarvis batch … --mode auto` sin que nada
  pidiera el sí: la regex de lo irreversible (`destructiveLike`, copiada en `cli/main.go` y `server/guide.go`) miraba
  sólo el nombre de un botón y no tenía «save», «apagar» ni el valor elegido. Se unificó en `irreversible/` (dos
  niveles: irreversible y commit; mira la acción, el nombre y el valor), un flujo puede marcarse `"production": true`
  (los dos quedaron marcados) y en auto no arranca sin `--confirm-production`. De paso: `batch` mandaba
  `{"answer": "stop"}` al vencer una fila y la API lee `choice`, así que la fila vencida no se frenaba.
- **Los cuadros de las grabaciones nunca se borraban.** `server/record.go` armaba el mp4 y dejaba `frames/`: 8
  grabaciones sumaban ~16 MB de video y 4,9 GB de JPEG (una sola, `2026-11-23_17-25-13`, 14.491 cuadros y 4,4 GB para
  un mp4 de 10 MB). Desde ese día se borran al armar bien el mp4; las de antes, con
  `bin/jarvis recordings prune-frames --apply` (lo decide Miguel).
- **Este archivo**: `CLAUDE.md` pesaba 54 KB con una celda de 12.700 caracteres; se reorganizó y lo histórico vino acá.

## Las piezas, como estaban descritas el 2026-12-12

### Interfaz

Vue en **:5202**, para MIRAR y reproducir: lo que hay que hacer se le pide a Claude en la conversación (él maneja todo
por la API y el CLI). Izquierda: «Abrir una página» (cualquier URL en vivo, para loguearse a mano: cada host guarda su
login en su perfil) y un árbol: cada **proyecto** es una carpeta con sus **flujos**; abrir la carpeta muestra la
portada del proyecto (sus flujos con play). Un flujo se borra desde el árbol o su sidebar; un proyecto, desde el árbol
o su portada (`DELETE /api/projects/<app>`: sus flujos y sus corridas en .data; una app de práctica queda en la lista,
vacía). Con un flujo abierto, el editor muestra sólo su video y el sidebar derecho su información: el botón Reproducir
y lo que se edita a gusto (nombre, texto de cada paso, sacar pasos, sus datos y dónde para); si Claude está
trabajando, ese sidebar tiene las pestañas Flujo y Claude. Las corridas no se muestran: son el material del video de
cada flujo. Centro: el navegador en vivo, sin franja arriba: sus controles viven en el pie, en una línea — atrás, un
punto verde (conectada) o gris (sin conexión con la API) que con el mouse se vuelve ⟳ y recarga, y la URL (un campo
que se lee como texto y se edita con Enter; al lado, el estado sólo si es otro: Claude trabajando, una reproducción)
y, a la derecha, escritorio, teléfono y cerrar la sesión, el punto de seguir a Claude y, al final como en todas las
herramientas, el tema y las regiones (con la barra del paso de la guía o de la reproducción), el video de una corrida
o un flujo con sus datos. Derecha: **Claude trabajando**. Abajo: Pasos y Script

Archivos: `src/App.vue`, `src/RunViewer.vue`

### Tiempo real

UN stream SSE (`/api/events`): las pestañas, el estado de cada sesión cuando cambia, cada evento de Claude (todos
llevan su `tab`), las corridas y los flujos al guardarse. Los cuadros del navegador van por `/api/live/frames?tab=N`.

**La vista «Todas»** (2026-11-20, el botón a la derecha de las pestañas; se recuerda en `jarvis.liveMode`): una grilla
con cada sesión en vivo a la vez —su grupo con su color, la meta, el último paso; la tarjeta donde Claude actuó
último, marcada—, y un clic la abre en grande. Sus miniaturas van por UN solo stream (`/api/live/thumbs`,
`server/thumbs.go`: el último cuadro de cada sesión, uno por segundo y sólo si cambió), porque un navegador abre a lo
sumo 6 streams por servidor en HTTP/1.1, y NO cuentan como mirar (no frenan el cierre automático)

Archivos: `server/events.go`, `server/thumbs.go`

### Pestañas

Varias sesiones a la vez, cada una con su página, su Claude, sus pasos, su corrida y su flujo: una pestaña es un
`Runner` + un `Asker`. Qué pestaña atiende un pedido lo dice el encabezado `X-Jarvis-Tab` (o `?tab=`); sin él, **la
última que se abrió**. Por consola, `--session N` (o `JARVIS_SESSION=N`) en cualquier comando, y `tabs [nueva [url] |
close N]`; `ask` fija la suya para él y sus comandos.

**Grupos** (2026-11-20, `server/groups.go`, `cli/groups.go`): cada meta de `start` va a su grupo de pestañas de Chrome
—`--group 'VTEX' [--color blue]`, o sin él uno con el nombre de la meta (numerado si otro Claude ya trabaja en uno
igual)—, con un color libre por grupo. La sesión la elige y la reserva el SERVIDOR (`POST /api/tabs/claim`, en fila
con `claimMu`, reservada 90 s hasta que arranca su Claude): una libre del grupo, la vacía que siempre queda o una
nueva; antes la elegía el CLI con una lista de recién y dos `start` a la vez tomaban la misma sesión vacía (el segundo
chocaba con «ya hay un live corriendo»). Un pedido con `--group G` (encabezado `X-Jarvis-Group`, escapado) y sin
`--session` va a la última sesión de ESE grupo; un grupo sin sesiones es 404, no la última en silencio. `bin/jarvis
groups [close G [--force] | move N G | color G C]`; `PUT /api/tabs/<id> {group, color}` mueve una. Sólo se mueven al
grupo las pestañas que abrió Jarvis (una compartida por la persona queda donde está); la extensión 0.2.3 o anterior no
sabe agrupar (`chrome.tabs.setGroup`) y la sesión lo dice en su registro: se recarga en `chrome://extensions`. La
interfaz elige cuál MIRA (barra arriba del navegador, «+» abre una vacía) sin cambiar ese default: un clic de la
persona no manda los comandos de Claude a otra página.

**Siguiendo a Claude** (el punto del pie, antes del tema y las regiones: naranja sigue, gris quieto; clic alterna, el
tooltip explica; se recuerda): la vista salta a la pestaña donde Claude actúa —un comando o un pensamiento suyo, un
paso nuevo, otra página—; si la persona eligió una a mano, se respeta 20 s. «Quieto» lo apaga.

**Qué se reutiliza y qué se cierra** (2026-11-20, `server/cleanup.go`, `Tabs.Claim` en `server/groups.go`,
`cli/cleanup.go`). *Reutilizar*: `start --url U` toma primero una sesión LIBRE (su meta terminó o nunca tuvo, nada en
curso) que ya está en el sitio de U y usa su pestaña («reutilizo la sesión N…»); sin `--group` queda en el grupo que
ya tenía. Después, una libre del grupo; después, la vacía inicial (que pasa a ser de Claude); recién ahí una nueva.
`finish` y el arranque de una meta sueltan la reserva de Claim (`Tabs.Release`): antes una meta que empezaba y
terminaba en menos de 90 s dejaba su sesión sin reutilizar. *Cerrar* (una regla para el barrido de cada 30 s y para
`bin/jarvis cleanup [--apply]`, que dice qué y por qué): de lo que abrió Claude, una sesión terminada sin uso hace más
de 3 min (`JARVIS_TAB_DONE_IDLE`; `cleanup` la cierra ya), una con su meta abierta sin un comando hace 10 min
(`JARVIS_TAB_IDLE`, `0` apaga el barrido) y las pestañas **huérfanas**: las abrió Jarvis, están en un grupo que puso
Jarvis y no las maneja ninguna sesión (un reinicio del servidor o una recarga de la extensión), con 60 s de gracia
para una recién abierta. Nunca: lo que abrió o compartió la persona, lo que la interfaz mira, un `ask`, una
reproducción, un paso de la guía o un login en curso (`inFlight`), ni la ventana aparte de Wally (no va en grupo). La
última sesión no se borra: se le cierra la pestaña y queda vacía. La extensión guarda sus listas en `storage.local`
(desde la 0.2.7: con `storage.session` se borraban al recargarla y sus pestañas parecían de la persona), las vacía al
arrancar Chrome (los ids empiezan de nuevo) y anota los nombres de grupo que puso (`groupTitles`): una huérfana tiene
que estar en uno de ésos, así un id viejo nunca apunta a una pestaña de un grupo tuyo. Un grupo que ya existe en OTRA
ventana recibe la pestaña nueva (se muda), en vez de armarse otro con el mismo nombre. El CLI se identifica con
`X-Jarvis-Client: cli` y `tabs` dice hace cuánto no se usa cada una. Playwright es uno solo para todas

Archivos: `server/tabs.go`, `cli/main.go` (`takeTabFlag`, `pinTab`)

### API

Go en **:5203**. Sesión en vivo, Claude, corridas, flujos, apps

Archivos: `server/main.go`

### Sesión en vivo

Una pestaña de tu Chrome transmitida por CDP, acciones por localizador, diálogos, descargas. Para que un sitio se vea
como en un teléfono, `bin/jarvis ua iphone` cambia el agente de la pestaña

Archivos: `server/live.go`, `server/browser.go`

### Chrome · la extensión Jarvis

**Jarvis corre SÓLO en el Chrome de la persona** (decisión de Miguel, 2026-11-07): el Chromium propio —con
`--chromium`, `--movil`, `device` y `JARVIS_MOTOR`— se sacó, y con él las evals. Si la extensión no está conectada,
`open`, `start` y `ask` lo dicen y no abren nada; un flag viejo explica que ya no existe. Playwright sigue: es el que
habla con el puente (`ConnectOverCDP`), sin bajar ningún navegador. La extensión **Jarvis** (`extension/`, MV3, se
carga «descomprimida» en `chrome://extensions`) se conecta a `/api/chrome/bridge` y pasa el CDP de las pestañas con
`chrome.debugger`; `/api/chrome/cdp` le habla a Playwright como si fuera un Chrome (`ConnectOverCDP`), así look,
pasos, flujos, script y reproducción son los mismos. **Cada sesión del navegador es una pestaña real de Chrome**: las
que abre Claude van al grupo de pestañas «Jarvis» (violeta) y se cierran al terminar; cerrar una a mano termina su
sesión.

**Claude trabaja de fondo** (2026-11-20, `server/focus.go`, `cli/focus.go`): un comando ya NO trae su pestaña al
frente; sólo van al frente lo que necesita a la persona (`point`, el modo guía), los sitios marcados `front` en
`jarvis/focus.json` y todo si `bin/jarvis focus follow on` (lo de antes: seguir a Claude). Un sitio sin perfil va de
fondo; `focus check` lo mide con la pestaña detrás de verdad (la extensión pone al frente la pestaña Jarvis de esa
ventana, `chrome.tabs.sendBehind`, desde la 0.2.5) y lo guarda; `focus set <sitio> front|background|auto` lo pone a
mano y ni una medición ni una falla lo pisan. Una acción de fondo que vence por tiempo mide la página en ese momento y
marca el sitio `front` sólo si la medición falla (un botón deshabilitado vence igual al frente). Las pruebas:
`visibilityState`, `hasFocus()`, animaciones (rAF, que Playwright usa para saber si un elemento está quieto antes de
un clic: >20 en 1 s) y temporizadores (>50 de 100 en 1 s). Sólo se tocan las pestañas que la persona **comparte** y
las que abre Claude (lo niega la extensión, no sólo el servidor); si hay una compartida del mismo sitio, la sesión
trabaja en ésa y la deja abierta. Al terminar la última sesión en Chrome se suelta el depurador (se va la barra
amarilla).

**La ventana aparte** (2026-11-17): un `Target.createTarget` con `newWindow` abre la pestaña en una ventana propia de
Jarvis, que se reusa mientras exista (`createInAsideWindow`; con `background`, minimizada), para trabajo que la
persona no necesita ver —el pool de AI Studio de Wally—; ésas no entran al grupo ni traen la pestaña Jarvis.

**El panel lateral** (2026-11-20, `extension/side-panel.*`, desde la 0.2.6): el ícono de Jarvis abre el panel lateral
de Chrome con los grupos de pestañas abiertos en esa ventana y sus pestañas (color, nombre, cuántas; un clic va a la
pestaña; la cruz de cada grupo lo cierra con sus pestañas —también los tuyos y los que Jarvis ya no reconoce—, con un
segundo clic de confirmación, desde la 0.2.9), leído directo de `chrome.tabGroups` y `chrome.tabs` y al día solo. Es
lo mínimo a propósito (Miguel: lo de ver está en Cockpit; se suma después de verlo). La pestaña Jarvis
(`control.html`) ya no se abre sola: sigue en la extensión, sin nada que la abra, y con ella quedó sin lugar el
«Compartir» de tus pestañas. *[2026-12-12: lo único que la abre es `focus check`, como pantalla para dejar otra pestaña
detrás (`chrome.tabs.sendBehind`); qué hacer con ella está pendiente: `CLAUDE.md`, «La extensión».]*

**El ícono** (desde la 0.2.10): una J blanca sobre el violeta del grupo «Jarvis», en `extension/images/` (`icon.svg`;
`icon-small.svg` es su versión para 16 px, sin el punto y con el trazo más grueso). Los PNG salen de ahí con `node
jarvis/dev/icons.cjs` (el Chromium del harness): se cambia el SVG y se corre. Vista previa con datos de ejemplo:
`preview_start jarvis-side-panel` (`.claude/launch.json`, :5299, `/side-panel.html`). `bin/jarvis chrome` dice si está
conectado.

**Varios clientes de Playwright a la vez** (2026-11-20): el puente acepta más de una conexión a `/api/chrome/cdp` —las
sesiones de Jarvis (la del propio servidor, `?client=jarvis`) y, en paralelo, el motor del harness (`jarvis-walk`,
`jarvis-vtex-purchase`) u otro—, y cada pestaña tiene DUEÑO (`chromeTab.owner`): sus eventos van sólo a él, sus
comandos sólo llegan a las suyas, al irse suelta sólo las suyas, y `dropPlaywright` (la última sesión de Jarvis
terminó) corta sólo la del servidor. Antes había una sola y la segunda salía con «ya hay otra conexión de Playwright».
Una pestaña compartida nueva le toca al servidor (`autoAttachClient`); una que abrió un cliente es de ése (el reparto
espera a que termine `createTarget`: la extensión avisa «compartida nueva» antes de devolver el id), y las que abrió
Jarvis para otra sesión no se adoptan al reconectar (son huérfanas y van a la limpieza). Medido el 2026-11-20 con
`node jarvis/dev/two-clients.cjs`: el segundo cliente abrió el Panel Andino en 124-140 ms sin ver ninguna pestaña
ajena y la usó 10 s, mientras la sesión de Jarvis hacía 3 acciones en 3 s; al irse, Jarvis siguió.

**Lotes: un flujo con muchos datos, en paralelo** (2026-11-20, `cli/batch.go`): `bin/jarvis batch <app>/<flujo> --data
datos.csv [--parallel 3] [--group G] [--aside] [--start /ruta] [--mode auto|fill] [--timeout 10m] [--json]`. Cada
columna del CSV es un dato del flujo por su nombre (su `param`; tildes y mayúsculas no importan; una columna que no
existe se niega y dice cuáles hay). Las filas se reparten entre N sesiones de un grupo (por defecto «Lote · <flujo>»),
reservadas por el servidor; cada una reproduce el flujo con su fila (`POST /api/flows/<app>/<id>/replay` con `values`
y, si hace falta, `start`: un lote no puede entrar por una página que borra lo anterior, como el «/?reset» de la demo,
y lo avisa). En `auto` lo irreversible espera el sí de la persona y la avisa (🔔). Al final, un resumen por fila: cómo
terminó, pasos de la herramienta y de la persona, errores de consola y de red mientras corría, segundos y su corrida.
Medido el 2026-11-20 con «Crear una tarea» y 6 filas en 3 sesiones: 6 de 6 en 16-22 s, en la ventana de Miguel y en la
aparte. Lo que destapó: dos corridas que arrancaban en el mismo segundo compartían carpeta (ahora el nombre lleva la
sesión, `…_s3`: `newRunDir`), en auto la reproducción pasa un instante por «waiting» (el lote sólo avisa si sigue
esperando 2,5 s), y el servidor reusaba la conexión de Playwright después de que el puente la había cortado (ahora la
confirma: `chromeContext`).

**Consola y red por sesión** (2026-11-20, `server/devlog.go`, `cli/devlog.go`): cada sesión anota lo que su página
dice en la consola (con su nivel, y archivo:línea si lo hay) y sus pedidos de red (método, URL, tipo, estado o por qué
falló, y cuánto tardó), con tope de 500 por lista. Por consola: `bin/jarvis console [--errors] [--search t] [--all]` y
`bin/jarvis network [--failed] [--search t] [--all]` (por defecto documento, fetch y xhr). En Cockpit, el panel de
abajo suma las pestañas **Consola** y **Red** (con cuántos problemas hay) junto a Pasos y Script, y muestran la sesión
elegida: cambiar de pestaña arriba o abrir una tarjeta de la grilla cambia lo que muestran; «Sólo errores» / «Sólo
fallidos» y «Todo» filtran. Se escucha con `OnResponse`/`OnRequestFailed` y sólo se lee lo que trae el evento (pedir
algo desde el manejador traba el driver). **Queda con la corrida**: al escribir su reporte (`finish`) y al cerrarse la
sesión, lo anotado desde que empezó esa corrida va a `.data/runs/<id>/devlog.json`, al lado de sus pasos y fotos
(antes se perdía al cerrar la sesión o reiniciar el servidor); `bin/jarvis console --run <id|last>` y `network --run
…` lo leen (`last`: la más nueva con consola y red, con o sin `finish`), `finish` imprime el comando, y el Claude de
`ask` sabe que existen (`cli/ask.md`). Medido el 2026-11-20: una corrida con `finish` y otra cerrada sin él dejaron su
error, su aviso y su 404 legibles después de reiniciar el servidor. De paso: los tres botones de regiones del pie
(barra lateral, panel de abajo, panel de Claude) no hacían nada desde el 2026-11-07 —la plantilla les pasaba el valor
del ref, no el ref—; ahora nombran la región.

**Cuándo una sesión necesita a la persona** (2026-11-20, `server/attention.go`, `cli/attention.go`, desde la 0.2.17):
a una pestaña de Jarvis no le hace falta el foco para funcionar (de fondo sigue visible), así que lo que «exige foco»
es que necesite a la PERSONA: Claude lo pide (`bin/jarvis attention '<motivo>'`, se borra con `--clear`, con `finish`
o al cerrar la sesión), o la sesión está esperando por sí misma (un paso del modo guía, una reproducción que espera,
una pregunta de Claude, un login en ventana emergente, un captcha o muro anti-bots). Se avisa a simple vista: 🔔
delante del título de la pestaña (el servidor lo pone en la página y lo repone si la página lo pisa), su grupo pasa a
«⚠ <grupo>» en rojo y vuelve a como estaba al terminar, el ícono de Jarvis lleva el número de pestañas que te
necesitan (y los motivos al pasar el mouse), el panel lateral las cuenta, y en Cockpit la tarjeta va con borde rojo y
el motivo («⚠ Te necesita: …») y la pestaña de arriba con un punto rojo; `tabs` también lo dice. Para practicarlo: la
app **Verificación** (:5208, `apps/verify`: un código de un solo uso que «llega al celular», `/phone.html`, y un
«mantené apretado 2 segundos»), y `jarvis/dev/attention-demo.sh [N]`, que lleva N sesiones a ese paso, avisa y va
actualizando el motivo hasta que cada una queda verificada.

**Qué pestaña está mirando la persona** (2026-11-20, `server/view.go`, desde la 0.2.13): la extensión avisa
(`user.view`) la pestaña activa de la ventana con foco y si Chrome tiene el foco (en otra app, no mira ninguna). Con
eso Jarvis no le roba la vista: una pestaña nueva de una sesión se abre SIEMPRE DETRÁS (`createTarget`; antes, con
Chrome sin foco se abría activa y la persona encontraba una de Jarvis al volver), y cuando una sesión de un sitio
«front» tiene que activarse mientras en la ventana de la persona —la última con foco, la tenga delante o no, desde la
0.2.14— está activa OTRA pestaña, se muda a la ventana aparte y se activa ahí (`chrome.tabs.surface`), con su grupo
adentro; el modo guía sí se le trae (le toca actuar). `bin/jarvis chrome` dice qué está mirando, `tabs` marca «la
estás mirando» y la vista «Todas» también. Medido el 2026-11-20 con Miguel en Chrome: la sesión nueva no le cambió la
pestaña (qa de originaciones, antes y después), y con el sitio marcado «front» la sesión se mudó a la ventana aparte
mientras él seguía en Gmail, y siguió trabajando ahí. Medido de nuevo el 2026-11-20 con Chrome sin foco (Miguel en la
app de Claude): se abrieron cinco sesiones en cuatro grupos y su pestaña activa siguió siendo la misma; en 4 pruebas
controladas ninguna le dio el foco a la ventana de Chrome (dos saltos previos no se reprodujeron). La demo
(`parallel-demo.sh`) ya no trae Cockpit al frente: `bin/cockpit ensure`. Con una extensión anterior a la 0.2.13 todo
funciona como antes.

**La ventana aparte para el trabajo de fondo** (2026-11-20, `server/aside.go`): `bin/jarvis start --aside '<meta>'`
abre la pestaña de la sesión en la ventana aparte de Jarvis (la misma que usa Wally: nace sin foco y se reusa), no en
la de la persona; nunca toma una pestaña que ella compartió. Playwright no sabe pedir «en otra ventana», así que el
servidor le pide la pestaña al puente (`createTarget` con `newWindow`, para su propio cliente) y toma la página que
Playwright ve llegar. Su grupo se arma DENTRO de esa ventana (desde la 0.2.12 la extensión no la muda a la de la
persona aunque haya un grupo igual), `tabs` la marca «ventana aparte» y `start` reutiliza una sesión del mismo sitio
sólo si está en el mismo modo. Se mira en la vista «Todas» de la interfaz o yendo a esa ventana; el panel lateral
muestra los grupos de la ventana donde se abre. Medido el 2026-11-20: una sesión aparte y otra en la ventana de Miguel
arrancaron en paralelo y la aparte hizo 3 acciones en 3 s, con capturas de 1920 px (las de la ventana de Miguel,
~1456).

**Que Chrome no las descarte** (desde la 0.2.11): cada pestaña que abre Jarvis va con `autoDiscardable: false` (el
ahorro de memoria descarta las de fondo, justo donde trabaja Claude); el ahorro de energía (Chrome 133+) igual puede
congelar una de fondo que gaste mucho CPU, y eso no tiene llave para una extensión. Pruebas sin el Chrome de la
persona: `dev/chrome-stand-in.cjs` y `dev/two-sessions.cjs`; con dos clientes en el Chrome de la persona:
`dev/two-clients.cjs`

Archivos: `server/chrome.go`, `extension/`

**Varios perfiles de Chrome a la vez** (2026-12-12, `server/profiles.go`, desde la 0.2.19): Miguel tiene abiertos el perfil «Trabajo» (Google Workspace de `local-mart.com`) y el de su Gmail, con la extensión en los dos; antes el puente aceptaba UNA extensión (la primera ganaba y la otra se cerraba con «ya hay una extensión conectada») y `start --url https://admin.google.com/…` abrió en el perfil del Gmail y pidió contraseña. Ahora cada extensión dice de qué perfil es al conectarse (`/api/chrome/bridge?email=…&profile=<id>`: la cuenta del perfil con `chrome.identity.getProfileUserInfo({accountStatus:'ANY'})` —permisos `identity` e `identity.email`— y un id propio de la instalación en `storage.local`, para un perfil sin cuenta) y le toca **su propio `ChromeBridge`**: pestañas compartidas y abiertas, enganchadas, alias, lo que mira la persona, su conexión de Playwright (`/api/chrome/cdp?profile=<clave>`) y las pestañas tomadas por una sesión. Nada se comparte entre perfiles: así no hace falta suponer que los ids de pestaña son únicos entre perfiles (en el código de Chrome salen de un contador del proceso, pero no se verificó), y una sesión no ve ni toca pestañas de otro perfil. La clave de un perfil es su cuenta (en minúsculas) o, sin cuenta, ese id; dos extensiones en el MISMO perfil se siguen rechazando. **Cada sesión queda atada al perfil donde abrió** (`live.chrome`): `start --profile <cuenta, una parte o nombre>` (`--perfil` también; `JARVIS_PROFILE`; sirve igual a `open` y `tabs new`) elige uno; sin eso, el **activo**: el de la ventana con el foco (cada extensión avisa `user.view` con `focused`), o si Chrome no lo tiene, el que lo tuvo último. El servidor resuelve el perfil al reservar la sesión (`Tabs.Claim`, que no reutiliza por su sitio una sesión de otro perfil) y la abre ahí aunque la persona cambie de ventana después; una sesión de otro perfil en el mismo sitio se cierra y se abre en el pedido. `bin/jarvis chrome` lista los perfiles conectados (cuenta, nombre, versión, pestañas, cuál tiene el foco; `*` el activo) y `tabs` dice el perfil de cada sesión cuando hay más de uno. El nombre del perfil en Chrome no lo puede leer una extensión: `bin/jarvis chrome name <perfil> 'Trabajo'` le pone uno (`.data/chrome-profiles.json`) y `--profile trabajo` lo elige. Lo que no sabe de perfiles va al activo: el motor del harness (`/api/chrome/cdp` sin `profile`), una extensión anterior a la 0.2.19 (clave vacía: dos viejas en dos perfiles chocan como antes). El aviso de atención y la limpieza de huérfanas van por perfil. Probado con pruebas (`server/profiles_test.go`: dos extensiones a la vez, el foco, `--profile`, nombres, Playwright por perfil); en el Chrome de Miguel, todavía no.

### Grabar en video

`bin/jarvis record start` … `record stop [video.mp4]` (y `record status`) graba la pestaña de la sesión en un mp4:
sólo la página, sin otras ventanas ni notificaciones de la Mac. Usa los cuadros que el screencast ya manda al editor
(`Page.screencastFrame`): mientras se graba, cada uno se encola y un solo trabajador lo guarda como JPEG con su hora
en `.data/recordings/<id>/frames/`; al parar, ffmpeg los une con el demuxer concat y cada cuadro dura hasta el
siguiente (el screencast sólo manda uno cuando la pantalla cambia), a 30 cuadros por segundo, H.264, hasta 1920 px de
ancho. Si la sesión se cierra grabando, el video se arma igual. Nació para el screencast que pidió Shopify en la
revisión de la app de pagos (2026-11-23). Medido ese día en la demo de tareas: 16 s de reloj dieron un video de 14,8
s, 1920 × 968, 216 KB. Lo que costó: el demuxer concat ignora la duración del PRIMER archivo (9 s de página quieta al
empezar se perdían: 13 s de video para 21 de grabación), así que el primero va repetido con 0,034 s. Pide ffmpeg
(`brew install ffmpeg`)

Archivos: `server/record.go`, `cli/record.go`

### Análisis

Lo interactivo de la pantalla con sus localizadores verificados (también en iframes) y los avisos (incluido MURO
ANTI-BOTS)

Archivos: `server/analyze.js`, `server/locators.go`, `server/frames.go`

### Claude

`bin/jarvis ask` corre Claude Code (`claude -p`) sobre la sesión. Desde la interfaz, la API corre el mismo comando con
`JARVIS_EVENTS=1` y le pasa las respuestas por stdin. Lo que termina en LISTO se guarda solo como flujo

Archivos: `cli/ask.go`, `cli/ask.md`, `server/ask.go`

### Claude desde la conversación

`bin/jarvis start [--url U] '<meta>'` abre una sesión en el panel; cada comando aparece solo, `think '<texto>'`
muestra lo que piensa (y es el subtítulo del próximo paso), y `finish 'LISTO: …'` guarda lo que la meta pidió.

**Qué se guarda** (2026-11-20, `--keep`, `server/keep.go`, `cli/keep.go`): Claude usa Jarvis casi siempre para
investigar y guardar todo llenaba `flows/` de flujos que nadie reproduce, así que cada meta lo dice al arrancar, en
niveles que se incluyen: `none` (sólo investigar: al terminar, o si la sesión se cierra sin `finish`, se borra la
corrida con sus fotos, consola y red), `run` (la corrida, sin flujo: el defecto de `start`), `flow` (además el flujo,
si terminó en LISTO: lo de antes) y `recipe` (además la receta por API de esa corrida, `finish --recipe <nombre>`; sin
nombre, el del flujo). `finish --keep …` lo cambia al final (algo que empezó como investigación y salió útil). El
nivel se ve en la tarjeta de la vista «Todas» y en el panel de Claude; una meta sin nivel (de antes, o un `ask`)
guarda como siempre. Medido el 2026-11-20 con el Inventario: los cuatro niveles dejaron lo suyo (none: 0 corridas
nuevas, también abandonada; run: la corrida y ningún flujo; flow: el flujo; recipe: el flujo y
`recipes/inventory/<nombre>.ts` con su POST). El servidor ignora los comandos si no hay sesión abierta

Archivos: `cli/main.go`, `cli/keep.go`, `server/ask.go` (`Begin`, `Event`, `End`), `server/keep.go`

### Automático / Enseñame

Automático: Claude hace todo; guardar y activar van solos y **sólo lo irreversible** (eliminar, desactivar, pagar,
enviar) frena con CONFIRMAR, y el CLI niega ese clic sin el sí (`saveGuard`). Enseñame: Claude no toca; marca cada
paso con `point` y la persona lo hace

Archivos: `cli/main.go`, `server/guide.go`

### Flujos

JSON en `jarvis/flows/<app>/<id>.json`: meta, inicio, dispositivo y pasos (acción, localizador estructurado, valor,
instrucción, porqué). Un paso que escribe o elige es un **dato** (se cambia antes de reproducir); «pausa» lo deja para
la persona. Una reproducción completa lo marca **verificado**.

**Un flujo, no dos iguales** (2026-11-20): cada flujo es `<app>/<id>`, y una grabación con el MISMO recorrido que uno
de la app —los mismos pasos sobre los mismos elementos, sin mirar los datos escritos (tampoco dentro de un nombre:
«Publicar Bicicleta urbana» y «Publicar Casco» son el mismo botón) ni la ida a la página de entrada— o con el mismo
nombre ACTUALIZA ése: sus pasos, datos y corrida nuevos; quedan su id, su nombre, cuándo se creó y lo que la persona
decidió (dónde para, un texto que escribió a mano). `finish` dice cuál actualizó; `finish --flow <app>/<id>` elige
cuál y `--new-flow` fuerza uno aparte. Antes quedaban `crear-producto` y `crear-producto-2` con los mismos pasos.
`bin/jarvis flows [app]` los lista, `flows <app>/<id>` muestra uno (pasos, datos, cuándo se creó, actualizó y
verificó), `flows rm` lo borra y `flows rename` le cambia el nombre (el id no cambia: los lotes y las recetas lo
siguen nombrando igual). Un elemento cuyo nombre lleva un dato del flujo se busca, al repetir con otro dato, con el de
esa repetición (`flowSteps`).

**Se repara solo** (`server/repair.go`): si al repetir un elemento ya no está, busca uno del mismo tipo (campo, botón
o enlace) con un nombre parecido y, si UNO gana claro (al menos 0,5 de parecido y 0,15 sobre el segundo), sigue con
ése; el arreglo queda PROPUESTO en el flujo (`repairs`, con el nombre viejo, el nuevo y la corrida) y se aprueba con
`bin/jarvis flows repairs <app>/<id> --apply` (o `--discard`), o en Cockpit: el flujo lleva «N arreglo(s)» y su marca
en ámbar en el árbol, y su barra muestra cada arreglo («Guardar» → «Guardar producto», el parecido y la repetición
donde salió) con Aplicar y Descartar; el paso afectado dice «arreglo propuesto». Un flujo repetido con arreglos no
queda verificado, y lo destructivo frena igual (mira el nombre nuevo). Medido el 2026-11-20 en el Inventario: con
«Guardar» cambiado a «Guardar producto», la repetición propuso «Guardar» → «Guardar producto» (85 %) y creó el
producto; aplicado, la siguiente pasó sin arreglos; con el botón de vuelta, propuso el arreglo inverso. Lo que no
repara: un elemento sin nada parecido, o dos igual de parecidos (para: mejor que tocar otro botón)

Archivos: `server/flows.go`, `server/repair.go`, `cli/flows.go`

### Reproducir

Sin Claude y siempre **autorrellenando** (como el harness con un formulario): escribe, elige y marca sola con los
datos del JSON, y cada botón o enlace lo toca la persona. También para en una llave, en un «lo hago yo», en un campo
sin valor (raro) o si el elemento ya no está. Es una corrida nueva. (El servidor conserva los modos `auto` y `teach`,
sin botón en la interfaz)

Archivos: `server/replay.go`

### Corridas

Cada trabajo o reproducción guarda en `.data` sus fotos de antes y después de cada paso, el punto de la interacción,
el porqué y el script. No se muestran sueltas: son el video («Cómo se hizo») del flujo que salió de ahí o de su última
reproducción. **Al tablero llegan por el cierre**: `make closeout TASK=N` lista las corridas del lapso y las pone en
el bloque del día como `jarvis:<id>` (Jarvis no escribe en el tablero; `tablero/server/cmd/closeout/jarvis.go` lee
`run.json` y el `run` de cada flujo)

Archivos: `server/report.go`

### Proyectos

Cada app es un **proyecto** con sus flujos (la barra lateral los agrupa así, también los que todavía no tienen
ninguno). Las apps de práctica viven en `jarvis/apps/<id>/` con su `app.json` (`name`, `port`, `description`,
`start`): la API las sirve al arrancar y las trata como sitios REALES.

**Demo · Tareas** (:5207, lo más simple: crear, actualizar, borrar; trae flujos en `flows/tasks/`) y **Panel Andino**
(:5206, un admin de tienda con medios de pago, envíos y una app en iframe). Las dos aguantan varias pestañas a la vez
(una clave de `localStorage` por registro y por sección: ver Trampas) y sirven para probar sesiones en paralelo:
`jarvis/dev/parallel-tasks.sh [N]` y `jarvis/dev/two-groups.sh`; para MIRARLAS, `jarvis/dev/parallel-demo.sh [pausa]`
(2 grupos × 3 sesiones, ~30 s, abre Cockpit en la vista «Todas» con `#/all` y anota qué pestaña mira la persona
mientras corre: el 2026-11-20 tardó 31,4 s, guardó 9 de 9 tareas y 4 de 4 invitaciones, y Miguel cambió de pestaña
cinco veces sin cortar nada ni que Jarvis le activara una). En una app local, el flujo guarda sus URLs relativas a la
app

Archivos: `server/apps.go`, `apps/`, `flows/`

### Recetas y mapas

Una **receta** es una tarea completa de una herramienta con parámetros, sin clics: `make jarvis-recipe APP=vtex
RECIPE=create-product ARGS='--name … --price …'`. Va por la **API** cuando la herramienta la tiene, y por pantalla lo
que sólo existe en el admin. Catálogo y trampas: `recipes/README.md`. El **mapa** de una herramienta
(`maps/<app>/map.json`) son sus pantallas y elementos con un nombre nuestro y el localizador que el análisis de Jarvis
ya verificó; se arma con un barrido (`make jarvis-map APP=vtex A=save SCREEN=… FRAME='#raccoon-iframe'`, sobre la
pestaña de Jarvis tal como está) y se comprueba con `A=verify`, que abre cada pantalla y falla si un elemento ya no
está. Fuera del mapa: lo que se repite por fila de una lista y los enlaces «Nombre id» (son datos); marcado `fragil`:
lo que sólo tiene CSS por posición. Una receta puede nacer de un **flujo** (el registro de un día): `make
jarvis-recipe-from FLOW=… APP=… NAME=…` escribe su esqueleto (`recipes/from-flow.ts`), con lo escrito como parámetros.
O, si la herramienta guarda por una API, `make jarvis-recipe-api FLOW=… APP=… NAME=…` (`recipes/api-from-flow.ts`,
2026-11-20) escribe una receta que repite los pedidos que ESCRIBIERON en la corrida del flujo (su red con cuerpos y
respuestas, tapados los secretos), sin pantalla, encadena los ids que devuelve un pedido al siguiente, comprueba en
cada corrida que las respuestas traigan los mismos campos y con `VERIFY=1` se corre una vez al generarse:
`recipes/README.md`. Para practicarlo, el **Inventario** (`apps/inventory`, :5220), la única app de práctica con API
(`"api": true`, `server/practiceapi.go`). VTEX hoy: `admin` (el armazón), `products` y `new-product`. Antes del mapa
va el **barrido de secciones** (nivel 1 de `GUIDE.md`, el método para aprender una herramienta): `node
jarvis/dev/sweep.ts <app> <url>` recorre todo el menú sólo navegando y deja por pantalla sus encabezados, iframes y
APIs al cargar (`maps/<app>/sections.json`, sin el armazón ni las precargas); lo que se aprende de ahí va en
`maps/<app>/README.md` (VTEX: 97 pantallas en 9 secciones, 2026-11-07)

Archivos: `recipes/`, `maps/`, `dev/map.ts`, `dev/sweep.ts`, `GUIDE.md`

### Documentación por herramienta

Lo que Jarvis sabe de cada herramienta, **generado del repo** (no se escribe aparte): `docs/` (paquete Go) arma, por
herramienta, sus **APIs** —cada receta con su camino (`api`: la llave de la cuenta, corre en cualquier máquina;
`session`: las llamadas del admin con tu sesión; `screen`: la pantalla), qué escribe, sus avisos (⚠ de la cabecera) y
las llamadas que hace en su código (`must`/`call`)—, lo que el admin escribe en cada **caso grabado**, sus
**pantallas** (el mapa y el barrido del menú) y sus **flujos** (los de los hosts de `maps/<app>/tool.json`). Por
consola y SIN servidor (sirve desde la nube): `bin/jarvis docs [vtex [apis|screens|cases|overview]] [--json]`, y
`bin/jarvis recipe vtex <receta> [args]` corre una. La pestaña Jarvis de la extensión lo muestra en el bloque
«Herramientas» (VTEX → APIs · Pantallas · Flujos) por `GET /api/docs[/<app>]`, con copia en IndexedDB para cuando el
servidor está apagado. *[2026-12-12: la pestaña Jarvis ya no se abre (ver «Chrome · la extensión Jarvis»), así que
ese bloque no tiene camino; lo vigente es `bin/jarvis docs`.]* Para que una receta salga bien documentada: su primer párrafo es el título, `make jarvis-recipe
…` el uso, una línea con «ESCRIBE» lo que escribe, y cada «⚠» un aviso

Archivos: `docs/`, `cli/docs.go`, `server/main.go`, `extension/control.js`, `maps/<app>/tool.json`

### Cualquier caso del harness en su Chrome

`make jarvis-walk CASES='#hash:entidad' [TARGET=local] [FLOW=…] [HANDS=1]`: `harness-walk-wizard ENGINE=browser` con
`JARVIS_CHROME=1`. Por defecto en LOCAL, con identidad a mano y el buró dictado al mock (sin qa ni copias de
comercios). Antes de la primera corrida local: `make harness-doctor TARGET=local` y que el wizard tenga su
`.env.local` (si sólo está `.env.local.asesor-bak`, el wizard lee el `.env`, que apunta a dev). Medido el 2026-11-07:
CrediPullman por la tienda, 10 pantallas en 52 s hasta el 11. **Canal de asesor con dos pestañas**: `FLOW=merchant
ADVISOR=c<hash>-fake@creditop.com` carga la sesión de prueba del comercio en la pestaña del asesor (cookies al
contexto y `localStorage` del wizard) y, en el handoff de una CreditopX, el cliente sigue en una pestaña propia
(`openCustomerTab`) mientras la del asesor queda en «se envió un mensaje»; las dos se cierran al final. Medido:
Amoblando Pullman con CrediPullman, 12 pantallas en 54 s hasta el 11 (468371)

Archivos: `Makefile`, `harness/dev/walk-wizard.ts`, `harness/pkg/wizard-browser.ts`

### Compra automática (motor del harness)

`make jarvis-vtex-purchase TARGET=qa [HANDS=1]`: una compra VTEX entera en el Chrome de la persona a la velocidad del
harness. No pasa por el análisis de Jarvis: es `harness-vtex CASES=rotativo` con `JARVIS_CHROME=1`, y el motor de
navegador del caminador (`harness/pkg/wizard-browser.ts`) se conecta por `/api/chrome/cdp` a una pestaña nueva (grupo
«Jarvis») con el agente de iPhone puesto por CDP, y la cierra al terminar. `HANDS=1` (`JARVIS_HANDS`): el motor
rellena todo y marca en violeta el botón o la entidad que toca; espera a que lo toque la persona (15 min por
pantalla). Medido el 2026-11-07: 10 pantallas en 2 min 44 s, solicitud 504729 en 11 y VTEX Approved. El primer intento
—manejar el wizard con `look` y `act`— se descartó: el análisis por acción lo hacía lento y frágil

Archivos: `harness/pkg/wizard-browser.ts`, `harness/pkg/autofill-qr.ts`, `Makefile`

## La API de fondo, la validación y las decisiones, como estaban el 2026-12-12

### La API de fondo

`make jarvis` levanta todo (en Cockpit es la app Jarvis, que lo levanta sola). **La API corre además de fondo**
(`make jarvis-install`, LaunchAgent `com.creditop.my-tools.jarvis`, binario `jarvis/bin/jarvis-server`, desde el
2026-11-18): `bin/jarvis` anda con Cockpit cerrado o con Jarvis oculto; el servidor de `make jarvis` espera el puerto y
la interfaz usa la de fondo. Después de cambiar el servidor: `bin/cockpit restart jarvis --wait` (la recompila y la
recarga). `make jarvis-status` · `make jarvis-uninstall`; su salida, `~/Library/Logs/my-tools-jarvis.log`. Al
reiniciarse, la extensión de Chrome se reconecta sola. La skill **`jarvis`** (`.claude/skills/jarvis/`) lleva el ciclo a una
conversación normal. Lo que se guarda fuera de git vive en `jarvis/.data/` (las corridas en `runs/`, con sus fotos; las descargas; los
perfiles de Chromium que quedaron de antes del 2026-11-07 ya no se usan).

### Cómo se valida

- **Go**: `go build ./... && go vet ./... && go test ./...` en `server/` y en `cli/`. **La interfaz**: `npx vite
  build`, y contra el estándar de `tools/ui` `make style-check` y `make style-contrast ONLY=jarvis` (en los dos temas,
  con `THEME=light`; Jarvis entró a esa auditoría el 2026-11-20). Lo que se alineó ese día: los avisos (arreglos
  propuestos, la pregunta de Claude) son el `.alert` de la base en ámbar (`.alert-ask`), las secciones de la barra del
  flujo se separan por su banda a sangre, un solo botón primario por región, las acciones del proyecto son iconos en
  su banda, el modo «Todas» es el icono solo (encendido en la tinta, sin caja), iconos de Lucide en vez de ⚠ 👉 ✓ ✗ y
  sin la banda que sólo decía «Jarvis».
- **En la práctica, en tu Chrome**: `bin/jarvis open <url>` y `look`. Las recetas se prueban corriéndolas.
- **La extensión sin tu Chrome**: `node jarvis/dev/chrome-stand-in.cjs` (un navegador de prueba con la extensión
  cargada; no es un motor para trabajar).
- **Las evals se sacaron** el 2026-11-07 (decisión de Miguel: gastaban tokens). Su historia está en git
  (`jarvis/evals/`, `cli/evals.go`). Para probar `ask` sin gastar sigue `JARVIS_CLAUDE=<script>`, un Claude simulado
  que habla `stream-json`.

### Decisiones que no se deshacen

- **Todo lo que es código va en inglés; la interfaz y la prosa, en español** (Miguel, 2026-11-07): carpetas
  (`flows/`, `maps/`, `recipes/`), archivos, comandos de `make` y de `bin/jarvis`, flags y claves JSON de los mapas,
  las grabaciones y lo que imprimen las recetas con `--json`. **Los nombres viejos siguen andando**, porque las tareas
  guardan el comando exacto: los targets y variables de `make` (`jarvis-receta`, `RECETA=`, `MANOS=`…, en
  `HARNESS_OLD_TARGETS`/`HARNESS_OLD_VARS`), los nombres de las recetas (`JARVIS_OLD_RECIPES`), los comandos y flags de
  `bin/jarvis` (`cli/legacy.go`, el único español a propósito del código: `make tablero-naming` lo acepta sólo ahí), los
  flags de las recetas (`recipes/args.ts`), `JARVIS_SESION`, `JARVIS_FLUJOS` y `JARVIS_MANOS`, y un `proyecto.json`
  viejo. **Las claves JSON también, desde el 2026-11-11**: los flujos, las corridas, las apps de práctica y la API entre
  el servidor, la interfaz y la extensión (un contrato de tres partes) hablan en inglés (`steps`, `name`, `action`,
  `value`…: el nombre del campo de Go). Lo guardado se migró una vez —los flujos de `flows/`, las apps y `.data`, donde
  `corridas/` pasó a `runs/` y cada `pasos.json` a `steps.json`—, así que no hay código que lea las claves viejas. Las
  apps de práctica imitan un admin en castellano: sus textos, sus datos y los `id` de su HTML siguen en español a
  propósito (los flujos grabados los usan como selectores).
- **Qué sitio es de práctica lo decide el CLI**, no el modelo (`JARVIS_PRACTICE`, por defecto `*.test`). Las
  apps locales cuentan como reales a propósito: así se entrena el frenar antes de lo irreversible.
- **Sólo lo irreversible frena** (decidido el 2026-11-05): eliminar/borrar, desactivar/desconectar, pagar/comprar,
  enviar/publicar a terceros. El mismo criterio en el CLI (`destructiveLike`) y en la reproducción.
- **Un muro anti-bots o un captcha no se pasa**, ni se investiga cómo pasarlo: es un NO PUDE.
- **Contraseñas, llaves y documentos reales: nunca.** Una llave es un paso que hace siempre la persona; su valor no
  queda ni en el script ni en el flujo.
- **Un flujo nace de una corrida, no se escribe a mano**: sus pasos traen localizadores verificados contra la
  página. Se edita lo que la persona decide (datos, pausas, nombre).
- `ask` corre Claude Code desde una carpeta neutra (sin el CLAUDE.md de este repo, sus hooks ni los MCP), con
  permiso **sólo** para el binario del navegador y `Read`.
- Se sacaron (2026-11-05) el explorador de sitios, la investigación de páginas públicas, las descargas de
  contenido, Credidemo y Tienda Andina: la historia está en git.

## Las trampas, con su historia

Todas las que estaban en `CLAUDE.md` el 2026-12-12, tal como estaban. Las que siguen valiendo están resumidas allá,
en «Trampas vigentes».

- **Una pestaña que se abre detrás y nunca tuvo foco no se termina de armar** (2026-11-20): quedaba con un tamaño que no
  es el de la ventana (381 px de ancho: la página se armaba como en un celular) y su miniatura en la grilla salía negra
  hasta que Miguel entraba a ella. Desde la 0.2.15 una pestaña nueva nace ACTIVA en la ventana aparte (recibe ahí su
  primer foco, se arma y dibuja) y después se muda inactiva al grupo de la ventana de la persona. Medido: las 6
  sesiones de la demo con cuadros de 1920 × 873 y la pestaña activa de Miguel sin cambiar. Una corrida de la demo tardó 76,6 s
  contra ~35 s; se sospechó del tamaño de la ventana aparte y desde la 0.2.16 toma el de la ventana de la persona (así
  las páginas se arman como si las abriera ella), pero la corrida siguiente dio 36,1 s con el MISMO tamaño (1920 px: la
  ventana de Miguel ocupa la pantalla), así que esos 76,6 s no eran el tamaño y no se reprodujeron.

- **La interfaz de Cockpit mostraba sesiones viejas** (2026-11-20): durante la demo de paralelismo tenía 6 sesiones en
  2 grupos y la grilla mostraba una sola, vacía, de antes de empezar. Su stream de eventos (`/api/events`) había quedado
  colgado —«abierto» por el proxy, sin traer nada— desde un reinicio del servidor; las miniaturas andaban porque su
  stream se abrió después. El servidor mandaba su señal de vida como comentario SSE, que la página no ve. Ahora los dos
  streams mandan un evento `ping` cada 10 s y la interfaz reabre el que pase 25 s sin traer nada.

- **Varias sesiones en la misma app comparten su `localStorage`** (es el Chrome de la persona, mismo origen), y Chrome
  NO hace atómico «leer, cambiar, escribir» entre pestañas: cada una lee de su copia y lo que escribe otra le llega
  unos milisegundos después. Medido el 2026-11-20: con la lista entera en una clave, 4 sesiones crearon una tarea a la
  vez y quedó **1 de 4**; releer antes de escribir lo arregló en la demo de tareas por suerte, pero en el Panel Andino
  dos invitaciones a la vez dejaron **una**. Lo que sí funciona: que dos cambios distintos nunca escriban la misma clave
  —una clave por tarea (`tareas.t.<id>`), por invitación (`panel.inv.<id>`) y por sección del panel (`panel.<sección>`,
  y un guardado escribe sólo las que cambió)—, más el evento `storage` para que cada pestaña vea las otras. Con eso,
  `jarvis/dev/two-groups.sh` (dos grupos, cada uno en su app, 6 sesiones a la vez) dio todo completo en 3 corridas
  (6,6 a 7,3 s) y `jarvis/dev/parallel-tasks.sh 6` dio 6 de 6. Los 5 flujos grabados de la demo siguen andando. Al
  probar una app real en paralelo con Jarvis, esto es lo primero que hay que mirar: el paralelismo es de verdad.
- **En la pantalla de usuarios del Panel Andino «Correo» aparece dos veces** (la columna y el campo): `fill 'Correo'`
  se niega y, si no se mira su salida, el envío sale con el campo vacío y el navegador lo frena sin error. Se apunta al
  campo por su número del `look`.

- **`Runner.State().Busy` es true en TODA sesión con página** (2026-11-20): la sesión en vivo corre como un trabajo
  (`kind` «live»), así que no dice si hay algo en curso. El barrido lo usaba como «hay una reproducción» y por eso nunca
  cerró una sesión con página —sólo las vacías—: las pestañas de Claude se juntaban hasta que alguien las cerraba a
  mano. Para «está haciendo algo» va `inFlight` (`cleanup.go`): un `ask`, una reproducción, la guía o un login.

- **Una pestaña de Jarvis detrás NO se oculta para la página** (medido el 2026-11-20 en el Chrome de Miguel, demo de
  tareas, dos sesiones en la misma ventana): la de detrás daba `visibilityState` `visible`, `hasFocus()` true, ~60
  animaciones y ~100 temporizadores por segundo, y escribir, hacer clic, leer y capturar anduvo igual (5 acciones en
  4 s). Lo más probable —no se aisló— es el screencast de cada sesión (una pestaña capturada no se oculta) más la
  emulación de foco que pone Playwright al conectarse. Por eso traer la pestaña en cada comando sobraba y se sacó
  (focus.go). Si el screencast se apaga alguna vez, esto deja de valer: `focus check` lo vuelve a medir.

- **El puente no reenvía `Browser.close` (ni `Browser.crash`, `Target.disposeBrowserContext`)**: es el Chrome de la
  persona, y un cliente de Playwright que «cierra el navegador» al terminar no tiene que poder tirarlo.
- **Para manejar un flujo largo, el motor del harness y no `look`/`act`**: analizar la página antes de cada acción
  cuesta segundos y, recién recargada, no encuentra los campos (dos corridas trabadas en el celular, 2026-11-07).

- **El puente de Chrome imita lo que `chrome.debugger` no tiene** (2026-11-07): Playwright 1.60, al conectarse por
  CDP, pide `Target.getTargetInfo` sin sesión, `Target.attachToBrowserTarget` y, para el screencast,
  `Target.attachToTarget` sobre esa sesión. `chrome.debugger` da UNA sesión por pestaña: la segunda es un alias
  (`pw-alias-N`) que manda a la misma pestaña y recibe una copia de sus eventos. Si una versión nueva de Playwright
  falla al conectar, el error dice qué comando falta: se contesta en `handleCommand`.
- **Las respuestas de Chrome vuelven a Playwright en orden con los eventos** (2026-11-18): la respuesta de un comando
  reenviado se entrega desde el lector de la extensión (`sendThen`), no desde una goroutine aparte. Antes, con dos o
  tres sesiones abriéndose a la vez, un `Runtime.executionContextCreated` le ganaba a la respuesta de
  `Page.getFrameTree`: Playwright no conocía el frame, descartaba el contexto y la primera lectura de la página
  esperaba para siempre («la sesión en vivo no arrancó en 60 s»; y un intento más chocaba con «ya hay otra conexión
  de Playwright»). Fallaba 1 de cada 2 o 3; después, 15 de 15. Para ver qué pasa por el puente: `JARVIS_CDP_LOG=<archivo>`
  anota cada comando (→), cada respuesta (←) y los eventos de navegación; un → sin su ← es el que quedó colgado. Con
  la API de fondo: `launchctl setenv JARVIS_CDP_LOG <archivo>` y `bin/cockpit restart jarvis --wait` (y `unsetenv` al
  terminar).
- **Los eventos de depuración tienen que salir en orden**: la extensión mira qué pestañas están permitidas en una
  copia en memoria, sin `await`. Con una lectura asíncrona por evento se pueden desordenar.
- **Con el servidor apagado, la extensión llenaba `chrome://extensions` → Errores** (2026-11-27): cada reintento
  (cada 3 s) hacía un `new WebSocket` que fallaba con `ERR_CONNECTION_REFUSED`, y Chrome lo anota como error de la
  extensión aunque esté en un `try` y haya `onerror`. Desde la 0.2.18 `connect()` pregunta antes por HTTP
  (`GET /api/chrome`, 2 s de tope): un `fetch` fallido no se anota, y el socket se abre sólo si el servidor contestó.
  Medido con una copia apuntando a :5291: apagado queda «desconectado», y al levantar el servidor conecta en 1,5-2,3 s
  (también tras reiniciarlo). La página de errores del Chromium de Playwright no anota nada (ni un `console.error`):
  eso se mira en el Chrome de la persona. Los errores viejos no se borran solos: «Borrar todo».
- **Al reconectarse, la extensión suelta el depurador de las pestañas**: si el servidor se reinició con una sesión
  abierta, la pestaña quedaba enganchada con el estado del Playwright anterior y la sesión siguiente no arrancaba
  («no arrancó en 60 s»).
- **Para probar la extensión sin el Chrome de la persona**, un Chromium de Playwright con `--load-extension`. Pero
  ese Playwright **rechaza solo los diálogos que nadie escucha** y le gana al «aceptar» del navegador (un confirm
  de borrar salía aceptado y no borraba): hay que registrarle un `page.on('dialog', () => {})` vacío. Ese Chromium de prueba ya está armado: `node jarvis/dev/chrome-stand-in.cjs`.
- **Y no se lo bloquea**: si el mismo proceso de Node que lanzó ese Chromium corre `bin/jarvis` de forma
  SINCRÓNICA (`execFileSync`), cada pestaña nueva queda en pausa esperando a ese Playwright, que no atiende hasta que
  el comando termine, y el comando espera a la pestaña: `start` da timeout. Las llamadas van con `execFile`.

- **Un GET de la interfaz no es uso de una pestaña**: la interfaz consulta el estado de todas solas, así que contarlo
  dejaría vivas para siempre las que Claude abandonó. Cuenta un pedido del CLI (cualquiera), una acción de la persona
  (todo lo que no es GET) y mirarla (el stream de cuadros abierto). Nació de un día con diez pestañas viejas del wizard
  abiertas (2026-11-06).

- **Las ventanas emergentes se escuchan con `page.OnPopup`** y no con `OnPage` del contexto: el contexto es el de todo
  tu Chrome, y la página que abre otra pestaña no es un popup de ésta.

- **`shot` sacaba sólo lo visible, y `fullPage` de Playwright no alcanza** (2026-11-13): en Gmail, y en muchos admin, lo
  que se desplaza es un panel interno y el documento mide lo mismo que la ventana. `shot --full captura.png`
  (`server/fullshot.go`) elige el elemento que de verdad se desplaza, lo baja de a una pantalla y deja **una página por
  pantalla**, numeradas (`captura-01.png`, `-02`…), a la resolución real de la pantalla (2x en retina), con 48 px
  repetidos entre una y la siguiente para que ninguna línea quede partida sin verse entera. Tope: 20 000 px CSS. Lo que
  flota (`sticky`/`fixed`, como la barra de «Responder» de Gmail) se esconde mientras tanto: si no, sale en cada foto y
  tapa el texto de abajo. La primera versión pegaba todo en UNA tira (1132×19 560 px, a 1x): ilegible y borrosa
  (Miguel la descartó el mismo día). Medido en un hilo de Gmail: 37 páginas de 2264×1158 px.
- **«Timeout 10000ms exceeded» no decía nada**: el error de una acción suma la causa del registro de Playwright
  (`callLogWhy`: quién tapa el clic, no se ve, fuera de la pantalla).

- **El driver de Playwright se arma desde npm** (`server/driver.go`): playwright-go lo baja de un CDN que ya no
  publica los zips (404). Queda en `~/.cache/ms-playwright-go/<versión>/`; `replay.cjs` usa ese mismo
  `playwright-core`.
- **Vite escucha sólo en IPv6:** las URLs que se dan van con `localhost`, nunca `127.0.0.1:5202`.
- **Los manejadores de eventos de playwright-go corren en el hilo del driver:** llamar ahí a algo que espera
  respuesta (Evaluate, Screenshot, Accept de un diálogo) lo traba. Anotan y mandan a un canal o una goroutine.
- `Dblclick` de playwright-go manda un campo (`steps`) que el driver rechaza: se usa `Click` con `ClickCount: 2`.
- **Un `confirm()` sin atender se descarta en silencio** y la acción sale ✓ sin hacer nada. Se contestan según
  `dialog accept|dismiss` y quedan como `page.once('dialog', …)` antes del paso.
- **`innerText` del body no ve Shadow DOM ni iframes:** `text` los suma; si no, dice «no aparece» sobre algo
  que está. El análisis entra a los dos (`page.frameLocator(…)` para los iframes).
- **El primer texto de una página grande suele estar oculto:** `wait` espera la primera coincidencia visible.
- **La versión de la página sube sola** (lo que carga después, un análisis de fondo): una acción con un número
  viejo se niega salvo que ese número siga nombrando lo mismo (el CLI manda el nombre).
- **El costo de una corrida depende de la caché de prompts:** el mismo caso costó US$ 0,066 con 2 400 tokens
  escritos a caché y US$ 0,325 con 13 900. La telemetría de `ask` (modelo y tokens) está para comparar eso.
- **Una meta lanzada desde la interfaz hereda el entorno de la API**: sin `CLAUDE_CODE_OAUTH_TOKEN` en la shell
  que levantó `make jarvis`, el panel de Claude muestra el error de login. Para probar la interfaz sin gastar,
  la configuración `jarvis-prueba` (`.claude/launch.json`) levanta otra copia con un Claude simulado.
- **Claude Code corre en su propia sesión (`setsid`)**: un Ctrl-C o el «Frenar» no le llegan solos; `runClaude`
  se los pasa a su grupo.
- **Claude Code de consola necesita su propia sesión**: la del Code tab no se hereda. `CLAUDE_CODE_OAUTH_TOKEN`
  exportada (de `claude setup-token`). Corre en una sesión de terminal propia (`setsid`) y la respuesta a un
  NECESITO/CONFIRMAR se lee de `/dev/tty`.
- **Sin la palabra clave** (LISTO, NO PUDE, NECESITO, CONFIRMAR) `ask` no sabe si tiene que preguntar: la pide
  reescrita una vez, y la reconoce aunque venga con Markdown.
- **El cuadro de un paso se mide ANTES de actuar** (`shotBefore`: lleva el elemento a la vista, guarda su caja y
  la foto `NN-antes.png`): después de un clic que navega, el elemento ya no está. Una aserción (`wait`) marca el
  texto sobre la foto de después. Las corridas de antes de esto se ven sin cuadro.
- **Las fotos de los pasos esperan a que la página cargue** (con tope): sin eso salían desplegables a medio
  cerrar y videos en negro.
- **El «sí» no se reconocía**: `\b` en Go (RE2) es sólo ASCII, y después de la «í» de «sí» no hay límite de
  palabra. `affirmative` usa `([^\pL]|$)` (`cli/aff_test.go`).
- **Un `look` sin tope en YouTube eran 28 000 caracteres:** muestra primero lo que está en pantalla, agrupa los
  repetidos y corta en 40 (`look --search`, `look --all`).
- **Una ventana emergente que abre la persona a mano** (un «Entrar con Google») se muestra en el editor y recibe su
  clic y su teclado hasta que se cierra (`showPopup`): antes se cerraba y la página principal iba a esa URL, y un
  login por popup se rompía (la ventana necesita a la página que la abrió). Lo que hacen Claude o una reproducción
  sigue igual. Lo que se teclea a mano en el canvas no queda en ningún paso ni registro.
- **Ctrl+V en la página en vivo no pegaba nada**: el atajo llegaba al navegador manejado, que tiene su propio
  portapapeles (vacío). Ahora la interfaz toma el texto del evento `paste` y lo teclea en el campo con el foco
  (`onCanvasPaste`); sirve para una contraseña o un código largo, y no queda en ningún paso ni registro.
- **«Abrir una página» con otra sesión abierta** fallaba («ya hay un live corriendo»): `/api/live/start` navega si
  es el mismo sitio, o cierra la sesión y abre otra.
- **Dos ediciones de un flujo que llegan juntas se pisaban** (un dato y un «lo escribo yo»): leer, cambiar y
  escribir un flujo va con `flowsMu`.
- **En automático, la repetición pasa un instante por `waiting`** antes de actuar sola: un cliente que corta en
  `waiting` cree que espera a la persona.
- **El análisis ya no saca captura ni guarda la página** (era del explorador y frenaba cada acción): sólo los
  controles, sus localizadores y los avisos.
