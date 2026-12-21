# correo — la Bandeja: los correos que importan y tus menciones de Slack, con aviso

**Se llama «Bandeja»** en Cockpit y en la interfaz desde el 2026-12-21 (Miguel: lo que te llega de afuera y te pide
algo). Por dentro sigue siendo `correo`: la carpeta, `make correo`, `bin/correo`, el LaunchAgent `com.creditop.correo`
y el id de la app en Cockpit. No se llama «Notificaciones» porque ese nombre ya es de la campana de Cockpit y de la
pantalla de Tempo. El sidebar va en secciones: **Correo** (los seguimientos de Gmail, todo lo de abajo) y **Slack**
(§«Slack»). Google Calendar se pensó y quedó para cuando haya algo concreto que avise: una agenda no es un chat.

**Para qué existe:** no estar mirando Gmail mientras corre un trámite por correo (la revisión de la app de Shopify, la
homologación de VTEX). Se le dice qué remitentes seguir y avisa por macOS cuando llega algo nuevo de ellos, aunque
Cockpit esté cerrado. Es la tarea `correo` (#130, nivel miguel).

`make correo` (UI :5224 · API :5225) o la app Bandeja de Cockpit. En la sección Correo, a la izquierda, los **seguimientos** (un nombre y
una búsqueda de Gmail), como la lista de chats de WhatsApp: la inicial en un círculo, el nombre, la hora del último y lo
último que se dijo en español (del desglose guardado); un número si hay sin ver, un punto ámbar si hay por responder.
**Al pasar el mouse, una tarjeta dice de qué trata cada conversación** (en qué está y qué sigue, de su desglose; sin
desglose todavía, lo dice: la lista no gasta modelo). En el chat, la inicial de quien escribe va al lado de su burbuja.
**Al centro, el chat del seguimiento: TODO lo que se habló con ellos**, de todas sus conversaciones juntas, en orden y en
español, como un chat de grupo (abajo). Es la única vista: la lista de conversaciones una por una y la conversación
sola se sacaron el 2026-12-10 (Miguel: «yo quiero ver solo el chat, limpio»). A la derecha, dos pestañas: **Desglose**
(la conversación desglosada en español, más abajo) y **Archivos** (las imágenes, los archivos y los enlaces del chat). `make correo ONCE=1` lee una vez por consola.

## La conversación, como un chat y en español (`server/chat.go`, `server/translate.go`)

Pedido de Miguel (2026-12-10): leer los trámites en inglés como un chat de WhatsApp, siempre en español.

- **El chat del seguimiento** (`#/w/<seguimiento>`; `GET /api/timeline/<seguimiento>`):
  todos los hilos del seguimiento juntos y en orden, como un chat de grupo donde cada persona es alguien distinto (como
  los agentes en el chat del equipo). Sin el asunto de cada hilo en el chat (Miguel, 2026-12-10: era ruido, el borde
  ya dice qué necesita atención): **tocar un mensaje lleva el desglose de su conversación al panel derecho** (por
  defecto, el del último mensaje), con «Marcar que no hace falta responder» si está por responder. Lo que responde a algo lleva
  su cita; lo que abre una conversación nueva no cita nada. Los mensajes seguidos de la misma persona en el mismo hilo,
  con menos de 10 minutos entre uno y otro, van juntos (el nombre una vez). Los largos se ven cortados con «Leer más»,
  salvo el último. Entrar da por vistos los correos del seguimiento. Los hilos enteros quedan en memoria mientras Gmail
  diga que tienen los mismos mensajes. El aviso de macOS lleva a `#/w/<seguimiento>/<id de correo>`: el
  chat baja hasta ese mensaje y lo resalta. (`GET /api/thread/<hilo>` sigue para `bin/correo chat`.)
- **Se ve igual que el chat del equipo** (Miguel, 2026-12-10: «que todas las herramientas tengan una estandarización»):
  el mismo patrón tenue de fondo (`--chat-wallpaper`) sobre la superficie del panel, no sobre el lienzo, que es más
  oscuro; las mismas burbujas (`--bubble-theirs`, `--bubble-mine`, sin borde y con la sombra de un píxel); y **un color
  por persona, como los agentes del chat**: los mismos ocho colores (`AGENT_COLORS`), la inicial en su tinta oscura, el
  nombre y el filo de la cita en ese color (en claro, mezclado con la tinta del texto para llegar a AA); dentro de un
  chat dos personas no lo comparten. Los seguimientos de la izquierda también llevan el suyo. Los
  tokens están copiados de `chat/src/style.css`: si cambian allá, se copian acá. `make style-contrast` pasa.
- **Lo que espera algo tuyo, con el borde naranja** (Miguel, 2026-12-10: una sola marca y no alta/media/baja, «más
  entendible y menos ruido»). El desglose de cada conversación dice, de cada mensaje de ellos, qué te pide (`ask`, «Te
  pide corregir el token…») y **qué mensaje posterior lo atendió** (`answered_by`); sin ninguno, sigue esperando. Al
  pasar el mouse por la burbuja se ve qué te piden y «Ya está», que lo apaga (es la marca «no hace falta responder» del
  correo). La subbanda dice «N esperan tu respuesta» y lleva de uno en uno; el punto naranja de la izquierda cuenta lo
  mismo (`attention`). Reemplaza el «Por responder» que iba al pie de cada burbuja de ellos, que sólo miraba si lo último
  del hilo era de ellos. ⚠ Pedirle al modelo un sí o no («open») marcaba pedidos que Miguel había contestado a los 20
  minutos (tres en VTEX); pedirle QUÉ mensaje lo contestó lo hace leer lo que sigue: VTEX quedó en cero y Shopify en dos
  (los de verdad). Lo decide un modelo: puede errar, y para eso está «Ya está».
  Los desgloses que faltan o quedaron viejos **se arman de fondo al entrar al chat** (dos a la vez, `warm`, 20 a 45 s
  cada uno) y el chat vuelve a preguntar solo; mientras, la subbanda dice «revisando qué espera tu respuesta…». Uno que
  falla (un `claude -p` que muere: «signal: killed» el 11/12/2026) queda en el log y se vuelve a intentar la próxima
  vez que el chat pregunte: no hay otro reintento. Un
  desglose viejo calla sus marcas si escribiste después de lo que vio (puede que ya lo hayas contestado).
 (con su nombre y su inicial, en su color), lo tuyo a la derecha (con el
  acento), un separador por día y al pie la hora y el estado: de ellos, el de Correo (sin ver, por responder,
  respondido); tuyos, ✓ enviado o ✓✓ si después escribieron ellos. Al abrirla queda abajo, en lo último.
- **Sólo lo que dijo cada uno** (`ownText`): sin lo citado («El … escribió:» y «On … wrote:», también partidos en dos
  renglones, y las líneas «>»), sin la firma («-- ») y, en los avisos de ticket (el Zendesk de VTEX, el soporte de
  Shopify), sólo el comentario nuevo: va entre las dos primeras rayas largas, sin «Your request # has been updated» ni
  el historial entero que Zendesk repite abajo. **El autor de un aviso de ticket es el de la línea «Nombre, fecha»**: un
  comentario tuyo hecho en la web del ticket llega desde Zendesk pero es tuyo (va a la derecha). ⚠ **Un agente
  de Zendesk a veces pega arriba de su comentario el mensaje al que contesta** (Juan, el 20-nov: «Hi Juan, We tried to
  open…», tu correo copiado, y abajo «Hi Miguel, good afternoon…»): se leía como si Juan hubiera dicho lo tuyo, y su
  respuesta quedaba detrás de «Leer más». Si un comentario abre saludando a su propio autor, se corta hasta el primer
  párrafo que saluda a otro (`dropEcho`); sin un segundo saludo, queda entero.
- **«Respondiendo a…»**: arriba de la burbuja, una cita corta (dos renglones) del mensaje al que contesta; tocarla
  lleva a ese mensaje y lo resalta. Se decide por In-Reply-To si apunta al mensaje anterior o al último de la otra
  parte; si no, el último de la otra parte. ⚠ **Zendesk pone en In-Reply-To siempre el mismo correo tuyo viejo**
  (medido en los dos hilos de VTEX y Shopify): tomarlo tal cual hacía que Juan «respondiera» a un mensaje del 17-nov.
- **Reenvíos desenvueltos**: un «---------- Forwarded message ---------» (los de la App Store de Shopify, que Viviana
  reenvía desde soporte@creditop.com) se muestra como del remitente original («Shopify App Store») con la etiqueta
  «Reenviado por Viviana» y su nota («Psi»), sin el bloque del reenvío ni la firma de ella. El nombre corto sale de su
  correo: «Erika Viviana Gómez Torres» con viviana@ es «Viviana».
- **Adjuntos**: las imágenes en miniatura dentro de la burbuja; lo demás, una ficha (nombre, tipo, tamaño). Tocarlos los
  abre en la pestaña **Archivos** del panel derecho (las imágenes, los PDF y los textos se ven ahí; lo demás se baja).
  El servidor lo pide a Gmail (`messages.attachments.get`, el mismo `gmail.readonly`); HTML, SVG y XML siempre se bajan
  y todo va con `Content-Security-Policy: sandbox`, salvo las imágenes y los PDF que se abren en el panel (Chrome no
  muestra un PDF aislado). No cuentan las imágenes incrustadas (el logo de una firma).
- **Los enlaces no ensucian el chat**: Gmail los deja como «texto <https://…>» y Zendesk en Markdown; el servidor los
  pasa a marcas ⟦n⟧ con su lista aparte y la interfaz las borra del texto. Van a la pestaña **Archivos**, cada uno con
  el texto que lo acompañaba como nombre («Acceder al Panel de Socios»: los de Shopify son redireccionadores que no
  dicen nada); los que no tenían texto (un logo, las redes del pie) no van. Una URL escrita a la vista queda en el
  chat, corta (el dominio). Una línea que es sólo enlaces se va.
- **Todo en español**: cada mensaje que no está en español se traduce **entero** (no resumido), y por defecto se ve
  la traducción. El botón «T» de la barra pasa todo el chat al original (sin botón por burbuja: el chat queda limpio). Lo tuyo en español no se traduce (se detecta por palabras comunes, `language`).

### La traducción: con qué y cuándo (decidido el 2026-12-10)

- **Con `claude -p` y haiku** (`CORREO_TRANSLATE_MODEL`, por defecto `haiku`), el mismo camino que el desglose
  (`askClaude`). No con el modelo de fondo de Cockpit (Gemini por AI Studio): ése maneja una pestaña del Chrome de
  Miguel con Jarvis, contesta de a una pregunta y se pausa sin cupo, y una conversación que se abre tiene que
  traducirse en segundos, también con Chrome cerrado. Haiku y no sonnet: traducir no necesita más y gasta menos del
  asiento. ⚠ El texto sale a Anthropic, como el del desglose.
- **Se guarda por mensaje** (`correo/.data/translations/<id>.json`, con la huella del texto que se tradujo): un
  mensaje se traduce una vez. Si cambia la limpieza (otra huella) o `translateVersion`, se rehace solo.
- **Lo nuevo, de fondo al llegar**: la lectura de cada minuto encola el hilo de cada correo nuevo y se traduce solo,
  así que al abrirlo ya está. **Lo viejo, al abrir la conversación**: se ve el original con «Traduciendo N mensajes…»
  en la subbanda y se reemplaza al volver. Va en tandas de ~9.000 caracteres, tres a la vez; dos pedidos del mismo
  mensaje no traducen dos veces. Medido: los 21 mensajes en inglés del hilo de VTEX, 93 s la primera vez.
- Si falla, la burbuja queda en el original y la conversación lo dice arriba.

## La consola: `bin/correo` (para Miguel y para un agente)

Es lo que se usa para contestar «¿contestó VTEX?» sin abrir nada. Lo que se sigue sale de la API de fondo si está
arriba (lee cada minuto) y si no, de lo guardado; `read` y `search` van directo a Gmail. Todo acepta `--json`.

| comando | contesta |
|---|---|
| `bin/correo watches` | qué se sigue: id, nombre, búsqueda, cuántos sin ver, por responder y de esta semana |
| `bin/correo list [seguimiento] [--unread \| --pending] [--n 10]` | los correos de lo que se sigue, con su estado, id y enlace al hilo en Gmail |
| `bin/correo latest <seguimiento>` | el último de ellos, hace cuánto, y **quién escribió último en el hilo**: si fuiste vos, «se espera a ellos»; si fueron ellos, «te toca contestar» |
| `bin/correo read <id>` | un correo entero |
| `bin/correo digest <id> [--refresh]` | **el hilo desglosado en español**: resumen, en qué está, qué sigue y cada mensaje en puntos (Claude; guardado por hilo). ⚠ Si no está guardado o quedó viejo, **gasta el asiento del plan** (`claude -p` con sonnet, ~20 s) |
| `bin/correo chat <id> [--original]` | **la conversación entera, cada mensaje completo en español** (traduce lo que falte y lo guarda), con quién lo dijo, a qué responde, el reenvío desenvuelto, los enlaces como `[n]` y los adjuntos. ⚠ Lo que falte traducir **gasta el asiento** (`claude -p` con haiku); `--original` no |
| `bin/correo search --q '<búsqueda de Gmail>'` | cualquier búsqueda, se siga o no |
| `bin/correo follow --name … --query …` · `unfollow <seguimiento>` | seguir otro; con el nombre de uno que ya se sigue, le cambia la búsqueda |
| `bin/correo noreply <id> [--undo]` | «no hace falta responder»: un acuse automático deja de figurar como por responder |
| `bin/correo refresh` | que lo de fondo lea ya |

**Los seguimientos de hoy** (2026-11-13): `shopify` (`{from:support@shopify.com from:paymentspartners@shopify.com from:noreply@shopify.com} OR
(from:viviana@creditop.com shopify)`: el ticket 72090155 y, desde el 2026-12-01, la revisión de la App Store, que Shopify
manda a soporte@creditop.com y Viviana le reenvía a Miguel) y `vtex` (`{from:vtexhelp.zendesk.com from:vtex.com} -from:ct.vtex.com.br`, el ticket #1484435 de la
homologación). ⚠ **El soporte de VTEX escribe desde Zendesk** (`support@vtexhelp.zendesk.com`), no desde `vtex.com`:
con `from:vtex.com` la homologación no salía y la lista quedaba vacía, lo que se lee igual que «no contestaron».

## El desglose del hilo, en español (`server/digest.go`)

Al abrir un correo, el panel derecho muestra su hilo entero digerido: un resumen, **en qué está**, **qué sigue** (qué
te toca o qué se espera de ellos) y cada mensaje (ellos / vos) en puntos cortos, en español aunque venga en inglés.
Abajo, **la respuesta**: si conviene responder y por qué y, cuando sí, **la sugerencia** (para leer y copiar; no se
edita acá) con «Responder en Gmail», que abre la conversación para contestarla a mano. Sin área de texto desde el
2026-11-13: Miguel contesta en Gmail.

- **Sólo propone respuesta si el último mensaje es de ellos y te piden algo** (un dato, una decisión, una confirmación,
  un archivo) o te preguntan algo. No: si lo último es tuyo (eso lo fuerza el código, diga lo que diga el modelo), si
  es un acuse o un aviso, o si sólo cabría un «gracias» (en Zendesk y en Shopify Support un «gracias» suelto reabre el
  ticket). Decisión de Miguel, 2026-11-13.
- **El borrador va en el idioma del hilo** (en inglés con VTEX y Shopify), firmado «Miguel», con **su traducción al
  español** debajo; lo que no está en el hilo queda entre [corchetes] para completar. Se copia y se
  pega en Gmail: **nada se envía desde acá**.
- Un desglose guardado con una versión anterior (sin borrador, `version` < 2) se rearma solo al abrirlo.
- `CORREO_LIVE=1 go test ./correo/server -run TestLive` lo prueba contra `claude -p` con un hilo inventado donde VTEX
  pide dos cosas (unos 7 s).

- **Lo arma Claude con `claude -p`** (Claude Code de consola, la sesión de Miguel; modelo `CORREO_CLAUDE_MODEL`, por
  defecto `sonnet`), desde una carpeta neutra, **sin herramientas ni MCP** (`--tools "" --strict-mcp-config`) y sin las
  variables de una sesión anfitriona (como Jarvis): sólo lee el texto y contesta un JSON. ~20 s por hilo. Fue Gemini
  primero; Miguel pidió Claude el mismo día. ⚠ El texto del hilo sale a Anthropic.
- **Quién escribió y cuándo no los decide el modelo**: salen de Gmail, con la misma regla que el chat (un comentario
  tuyo hecho en la web de Zendesk es tuyo; un reenvío es del remitente original); el modelo sólo resume cada mensaje por
  índice. Hasta el 2026-12-10 el desglose miraba el From pelado y el ticket que abriste salía como de VTEX.
- **De cada mensaje va sólo lo que dijo quien lo escribió** (`ownRaw`, lo mismo que el chat): sin lo citado, la firma
  ni el historial del ticket; un reenvío va con su nota y «[Reenviado de …]». Cada mensaje va hasta 6000 caracteres.
- **Se guarda por hilo** (`correo/.data/digests/<hilo>.json`) y se reusa mientras el hilo tenga los mismos mensajes:
  si llega uno nuevo, se rearma solo al abrirlo. ↻ en el panel lo rearma a mano.
- Por consola: `bin/correo digest <id> [--refresh]` (también para un agente: «¿qué dijo VTEX?»).

## Slack: tus menciones, como un chat (`server/slack.go`, 2026-12-21)

La sección **Slack → Menciones** junta los mensajes que te nombran (`<@tu id>`) en cualquier canal, grupo o directo que
puedas ver, como burbujas (`#/slack`): la foto y el nombre de quien te nombró, el canal, la hora, «Abrir en Slack» y,
arriba, los canales como filtro. **Sólo lee**: contestar es en Slack.

- La API busca cada 2 minutos (`CORREO_SLACK_EVERY`) con `search.messages` y el token de USUARIO del conector
  (`SLACK_USER_TOKEN` en `connectors/.env`; `connectors/slack/search.go`), que necesita el permiso **`search:read`**
  (agregado el 2026-12-21 en la app de Slack, *OAuth & Permissions → User Token Scopes*). Sin él, la sección lo dice.
- Guarda hasta 400 en `correo/.data/slack.json`, con hasta dónde leíste: mirarla con la pestaña a la vista las marca.
  La primera búsqueda deja todo como leído. Lo que escribiste vos nombrándote no cuenta; un directo sin `@`, tampoco.
- Lo nuevo avisa por `lib/notice` como un correo (importante, «Slack · Ana en #canal»), y tocarlo abre la sección. El
  numerito de la barra suma los correos sin ver y las menciones sin leer.
- Por consola: `bin/correo slack [--all] [--refresh] [--read] [--json]` (pide la API arriba).
- Vivió en el chat del equipo sólo el 2026-12-21: Miguel lo pasó acá para que el chat quede con lo del CLI `playground`.

## En el tablero: `correo:` de la tarea

Una tarea declara sus seguimientos en el frontmatter (`correo: [vtex]` en integracion-vtex, `correo: [shopify]` en
integracion-shopify). Correo no escribe en el tablero; el tablero lo lee:

- `make resume N=…` y `make agent N=…` muestran el correo de la tarea y cómo consultarlo (`bin/correo latest <seguimiento>`).
- `make closeout TASK=N` pone en el bloque del día los correos de esos seguimientos que **llegaron** o que **respondiste** en
  el lapso, con el enlace a la conversación en Gmail (`tablero/server/cmd/closeout/correo.go`, lee
  `correo/.data/state.json`; `CORREO_DATA` lo cambia).
- Para un agente que retoma: `bin/correo latest <seguimiento>` dice si se espera a ellos o te toca, y
  `bin/correo digest <id>` resume la conversación en español. Lo que se decida a partir de un correo va a la pila de la
  tarea como cualquier hallazgo (un bloque), citando la conversación con su enlace a Gmail.

## Sólo lee

Usa la sesión de **`bin/pg gmail login`** (`connectors/gmail`, permiso `gmail.readonly`, el mismo cliente OAuth que
Drive): no puede mandar, borrar ni marcar nada en Gmail. «Visto» es de esta herramienta (`correo/.data/state.json`) y
no cambia el leído de Gmail. Para contestar, el enlace ↗ abre el hilo en Gmail.

## Sin ver, por responder, respondido

Cada correo tiene uno de tres estados (`MessageView.Status`, en `server/store.go`):

- **Sin ver**: no se abrió en la herramienta.
- **Por responder**: se vio, y en su hilo no hay nada tuyo después.
- **Respondido**: en el hilo hay un correo tuyo posterior (`RepliedAt`). Cuenta aunque se haya contestado desde Gmail
  sin abrirlo acá.
- **No hace falta responder**: se marcó a mano (botón en el correo abierto, o `bin/correo noreply <id>`). Es para los
  acuses automáticos («Ticket #1484435 received»), que si no quedan para siempre por responder. No se adivina por el
  asunto: lo decide Miguel. Una respuesta tuya posterior gana igual (pasa a respondido).

Para eso, cada lectura pide en Gmail el hilo entero de lo que se muestra (`format=metadata`, `connectors/gmail`
`Thread`) y guarda la última vez que escribiste vos y la última que escribieron ellos (`state.json`, `threads`). Cada
seguimiento cuenta sus sin ver, sus por responder y los de los últimos 7 días; la lista se filtra por estado.

## Cómo decide qué avisar

- **Cada minuto** (`-every`) busca en Gmail cada seguimiento (`<búsqueda> newer_than:60d`) y pide los encabezados sólo
  de los correos que no tenía. El cuerpo se pide al abrir uno.
- **Un aviso por correo, una vez** (`Notified`). Sobrevive a un reinicio.
- **La primera lectura de un seguimiento no avisa** (`Primed`): lo que ya estaba se da por visto. Cambiar la búsqueda de
  un seguimiento lo vuelve a estrenar. Si no, agregar `from:vtex.com` mandaba decenas de avisos viejos.
- **El aviso dice si te contestaron**: «VTEX · Juan Alzate (VTEX) te contestó» si en esa conversación ya habías escrito
  vos, «… te escribió» si es nueva; el cuerpo es el asunto. Sale por `lib/notice`, como todos los avisos (Cockpit
  aplica el silencio y lo guarda en su campana; es importante), y **tocarlo abre Cockpit en esa conversación** (`cockpit://correo/#/w/<seguimiento>/<hilo>`, con su
  desglose). Los de un mismo hilo se agrupan: uno nuevo reemplaza al anterior.
  `correo/bin/correo -notify-test` manda uno de prueba que apunta a la conversación más reciente (2026-11-13: desde el
  tablero, el enlace llevó a Correo en la homologación de VTEX).
- El numerito de la barra de Cockpit son los sin ver (`badge`).
- **Un seguimiento que falla no frena a los otros** (2026-12-12, `readAll`): cada uno se lee con su propio plazo y su
  error se anota aparte. Antes, el primero que fallaba cortaba la pasada: con Shopify en 401 (del 14/11 al 07/12, 1.306
  errores en el log) VTEX casi no se leyó, y «no llegó nada» se veía igual que «no contestaron». El error de la pasada
  (`error` de `/api/overview`, el «⚠» de `bin/correo list`) dice cuál falló: «Shopify: Gmail: HTTP 401».
- **Un seguimiento que no se lee hace media hora avisa** (`trackFailures`, `failingFor`): con la pasada de cada
  minuto, 30 seguidas fallidas (nunca menos de 3, si `-every` es largo). Es un aviso importante, uno por seguimiento y
  una sola vez hasta que se vuelva a leer bien; tocarlo abre ese seguimiento. Sin la sesión de Gmail fallan todos. Los
  cortes de red cortos no llegan a avisar. La cuenta vive en memoria: un reinicio la empieza de cero.

## De fondo

`make correo-install` deja la API como **LaunchAgent** (`com.creditop.correo`, binario `correo/bin/correo`, fuera de
git): arranca con la sesión y avisa aunque Cockpit esté cerrado. **Después de cambiar el servidor, `make
correo-install` de nuevo.** `make correo-status` · `make correo-uninstall`. Su salida: `~/Library/Logs/correo.log`.
Como Sentinel, dos APIs no se pisan: la que llega después espera el puerto y toma el relevo, así que no avisan dos.

## La interfaz sigue la base (`tools/ui`)

La conversación abierta lleva su estado en la **subbanda** (`.subband`, 32), los iconos de cada banda en
`.region-actions`, los errores son `.alert.alert-destructive` (con el icono `alert`, no «⚠»), los estados vacíos son
`.empty`, y el texto de los correos es prosa del editor: `--text-body` (14), interlineado 1,6, 72 caracteres de ancho y el
margen de documento (24). Anchos por defecto: seguimientos 240, desglose 380.

## Cómo está construido

| pieza | dónde |
|---|---|
| la lectura de Gmail (OAuth, búsqueda, un correo con su texto, sus cabeceras de respuesta y sus adjuntos) | `connectors/gmail/gmail.go` · por consola, `bin/pg gmail me\|search\|read` |
| lo guardado: seguimientos, correos, visto y avisado | `server/store.go` (con test) |
| las lecturas, la API y el LaunchAgent | `server/main.go` |
| el aviso de macOS | `server/notify.go` |
| la consola (`bin/correo`) | `server/cli.go` |
| el desglose en español (`claude -p`, guardado por hilo) | `server/digest.go` |
| la conversación como chat: lo propio de cada correo, el autor, el reenvío, a qué responde, los enlaces | `server/chat.go` (con test) |
| la traducción por mensaje (`claude -p` con haiku, guardada por mensaje, de fondo al llegar) | `server/translate.go` |
| la API del chat (`GET /api/thread/{hilo}`, `GET /api/timeline/{seguimiento}`, `POST …/translate` de cada uno, `GET /api/attachments/{correo}/{n}`) | `server/chat_api.go` |
| las menciones de Slack (la búsqueda, lo guardado, el aviso y su API) | `server/slack.go` (con test) · `src/slackStore.js` |
| la interfaz | `src/App.vue`, con la base de `tools/ui` (`make style-sync`) |
