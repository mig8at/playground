# office — la llamada en papel cortado y los personajes

Una videollamada en grilla, ilustrada en papel cortado, donde se ve trabajar a las personas y a sus agentes. Por ahora
es solo visual: lo que dicen sale de un guion de ejemplo (`SCRIPT` en `index.html`), no del chat real.

| qué | dónde | cómo se abre |
|---|---|---|
| la llamada | `index.html` | `make office` → http://localhost:5218 |
| el editor de personajes | `editor.html` | http://localhost:5218/editor.html (botón «Editar personajes») |
| el CLI de personajes | `cli/character.mjs` | `make office-character SPECIES=gato NAME=Miso` (`OPTIONS=1` lista todo) |
| el paquete para compartir | `package/` → `package/dist/` | `make office-package`; se comparte la carpeta `dist/` (un JS, `example.html`, README; se arma de cero cada vez) |
| el dibujo, compartido por los tres | `characters.js` · `characters.css` | — |
| hojas de referencia de Gemini (no se calcan) | `generation/` | `node office/generation/sheet.mjs <personaje> <salida.jpg>` |

## Cómo está armado

- **Un solo dibujo para todo.** `characters.js` arma un personaje (`person(p)`) a partir de un objeto plano: especie,
  piel o pelaje, cara, ojos, nariz, dientes, peinado, gorro, extras, chaqueta y fondo. La llamada, el editor y el CLI
  lo cargan tal cual (en Node con `require`), así que lo que sale del CLI es lo que se ve en la llamada.
- **Los gestos los decide el CSS**, no el SVG. El recuadro lleva la clase `tile idle|typing|thinking|talking` y
  `characters.css` elige la boca que se ve, adónde miran las pupilas, cómo van las cejas y qué se anima. La cabeza y
  el cuerpo se balancean por separado, poquito, como títeres de recortes. El CLI lee ese CSS para escribir las
  animaciones del JSON: no hay una segunda lista que pueda desincronizarse.
- **Cada personaje tiene su ritmo** (`personRhythm` en `characters.js`, 2026-11-12): de su nombre y sus rasgos sale cuándo
  arranca (`--d`) y qué tan rápido se mece, cabecea, parpadea y mira (`--kb`, `--kh`, `--ke`, `--kl`, que
  `characters.css` multiplica por la duración base). Va dentro del dibujo, así vale igual en la llamada, en el chat y
  en el paquete; antes en el chat todos se movían y parpadeaban al compás.
- **Las manos** (`personHands`) sólo se ven en dos gestos: tecleando asoman abajo y golpean alternadas; pensando, una sube a
  la barbilla y la cabeza se ladea. Son del color de la piel o del pelaje, con la manga más clara y su puño.
- **Lo que falta se completa** (`completePerson`): una especie, un peinado o una nariz que no existe, o un animal sin color
  de pelaje, caen a un valor por defecto en vez de romper el recuadro.
- **Lo que tienen a mano** (`personProps`, 2026-11-12): todos los personajes traen dibujados y escondidos su portátil
  (tapa oscura y lisa, sin marca), la taza de tinto, los audífonos, los brazos y el confeti. Qué se ve lo deciden las
  clases del recuadro, que pone `setTileActivity(el, actividad, portátil)`: `has-laptop`, `lid-closed` y
  `act-coffee|music|wave|thumb|celebrate` (`ACTIVITIES`). Tomar tinto cierra la tapa; con audífonos salen notas y la
  cabeza lleva el ritmo; celebrar levanta los dos brazos y llueve confeti. En la llamada (`index.html`, `activities` y
  `react`) cada uno hace su pausa a su ritmo, el nombrado saluda y con una buena noticia unos celebran y otros dan el
  visto bueno. En el componente del paquete son los atributos `activity="coffee|music|wave|thumb|celebrate"` y
  `laptop="open|closed"`, que es lo que usa la videollamada del chat (`CallView.vue`: `laptopOf`, `doingOf`): ya no
  dibuja su propio portátil ni su taza encima, y al nombrado no le sale un 👋 sino que levanta la mano. En el chat,
  además, una buena noticia en lo que se dice («listo», «quedó», 🎉…) hace que unos celebren y otros den el visto bueno.
- **El nombre va arriba a la izquierda** del recuadro: abajo tapaba el portátil y las manos. En la grilla de la llamada
  el letrero de estado no se muestra (lo dicen el gesto y la lista).
- **Caras de reacción** (2026-11-13): tres actividades más en `ACTIVITIES`, `laugh` (ojos en arco, boca que salta, se
  sacude), `surprise` (respingo, ojos más abiertos, boca en «o» y un «!») y `confused` (una ceja arriba, boca torcida,
  cabeza ladeada y un «?» que flota). En el componente: `activity="laugh|surprise|confused"`. La llamada y el chat las
  disparan por lo que se dice (un «jajaja», un «¿cómo así?», un «uy, se cayó»).
- **Los ojos van hacia quien habla** (`setTileLook(el, dx, dy)` y `lookVector`; en el componente, `look="dx,dy"`): la
  dirección sale de dónde quedó cada recuadro en la grilla. Sin argumentos vuelve a mirar por su cuenta.
- **Cada especie se mueve a su manera**: el grupo del personaje lleva `sp-<especie>` y las orejas van sueltas (`ear
  ear-l|r`, con su bisagra). El gato, el zorro y los de oreja redonda tienen un tic cada tanto; al conejo se le caen al
  pensar y le saltan al celebrar; al perro le aletean y saca la lengua; las aves mueven la cabeza a saltitos y el búho
  la gira de lado al pensar; el pingüino se mece más; el gato y el perezoso parpadean despacio. El tempo de la especie
  (`SPECIES_TEMPO`: el perezoso lento, el ratón rápido) multiplica el ritmo de cada uno.
- **Cada cabeza con su forma** (2026-11-13). Los animales ya no comparten una elipse: `SPECIES_HEAD` le da a cada
  especie su silueta (el zorro triangular, el ratón de hocico en punta, el perro alargado con papada, el gorila de
  mandíbula ancha, el búho casi cuadrado…) y las orejas, el hocico, los gorros y la cara se acomodan solos porque
  salen de `pt()`. La máscara y el rubor se recortan a la silueta. `pt()` acepta `nB` (otra cuadratura abajo: menos de
  2 afila el mentón) y `smooth` (el ancho baja de a poco hasta la mandíbula `rxB`, sin escalón). Con `taper` los cachetes
  aguantan llenos antes de cerrarse hacia el mentón: las caras de persona lo llevan, porque sin él una mandíbula angosta
  se ve demacrada. Los animales de mentón fino (zorro, ratón, mapache, gato, mico, león, jaguar) también lo llevan:
  sin él se veían igual de flacos. Las tres especies que
  dibujan su propia cabeza (oveja, rana, capibara) llevan `ownHead`. Para las personas hay cinco formas más (`diamante`,
  `triangular`, `pera`, `ovalada`, `menton`), cejas (`brows`: gruesas, finas, arqueadas, rectas) y forma de ojo
  (`eyeShape`: almendrados, grandes); están en el editor y en «Al azar».
- **Los accesorios no se confunden con el pelo** (2026-11-13). `wearHat` pone el gorro con su color corrido si queda muy
  cerca del pelo (o del pelaje): `apart(color, referencia)` lo aclara u oscurece hasta que se distingan. `hatTrim` le
  suma a todo gorro una costura punteada y una sombra bajo el borde, que es lo que lo hace leerse como prenda. Las gafas
  llevan lente con brillo y patillas, y el marco va claro sobre piel oscura. Accesorios nuevos en `extras`: `sunglasses`,
  `headband` (diadema), `bow` (lazo), `scarf` (bufanda) y `bowtie` (corbatín, los dos del cuello en `neckwear`, dentro
  del torso: los animales también los usan); y el gorro `sombrero`. La diadema y el lazo no salen con gorro puesto. «Al
  azar» no junta dos gafas, bufanda con corbatín ni diadema con lazo.
- **Cierre del 2026-11-13.** La silla se aclara sólo detrás de una cabeza casi negra (`chairFor`: el pingüino, el tucán,
  el oso de anteojos, el pelo negro), que se fundía con el respaldo; por eso las escenas reciben al personaje
  (`sceneOf(p)`, que es lo que hay que llamar en vez de `SCENES[...]()`). El peinado `beanie` ya no se ofrece:
  `completePerson` lo convierte en pelo corto con el gorro `lana`. `faceMarks` dibuja el rasgo de las caras que se
  parecían (pómulos en `diamante`, línea de mandíbula en `triangular`, pliegue en `menton`). Las reacciones arrancan
  corridas y a la velocidad de cada uno (una fracción de `--d`, y `--kh`/`--kb`): medido en la llamada, ocho riéndose
  van de 167 a 355 ms por vaivén, cada uno en su fase. Con `prefers-reduced-motion` sólo se mueve la boca de quien
  habla, el confeti queda repartido y quieto, y la tapa y la mirada cambian sin recorrido.
- **Las piezas se arman sobre la elipse de la cara** (`pt`, `arc`): el pelo y los gorros abrazan la cabeza en vez de
  flotar. Los gorros son una capa aparte, apoyada según cuánto abulta el peinado (`HAIR_VOL`, `hatLine`).
- **Los animales** (`SPECIES`) cambian la cabeza y conservan la cara animable y la chaqueta. Comparten piezas
  (`ANIMAL`: orejas, bigotes, melena, hocico) y narices (`NOSES`). El pico va aparte (`beak`) y habla como mandíbula.
- **Los fondos son cuartos** (`ROOMS`, 2026-11-12: oficina, estudio, noche, sala, reunión): pared con zócalo, una ventana
  con su vista recortada por el marco, un mueble a un lado y el respaldo de la silla detrás de los hombros. Los
  paisajes de antes siguen en `SCENES` (el editor los ofrece), pero para el trabajo se usan los cuartos.
- **Agregar una pieza** (un peinado, un gorro, una especie) es dibujarla una vez y nombrarla en `OPTIONS`: aparece
  sola en el editor, en el CLI y en «Al azar».

## Reglas

- ⛔ **Personajes originales, siempre.** Nada de personajes con derechos ni sus rasgos (gorras con la inicial,
  corbatas con siglas, overoles…). Se descartaron unos inspirados en un videojuego y se eligieron animales propios.
- **Colores planos de la paleta** (`P` y `--*` en `characters.css`), sin degradados. La textura de papel es opcional
  (botón «Papel», preferencia en `localStorage`).
- **El servidor no cachea** (`serve.py`): con el servidor simple de Python el navegador mostraba versiones viejas de
  `characters.js`. Si igual ves algo viejo, recargá con Cmd+Shift+R.
- Los personajes armados en el editor quedan en ese navegador (`office:custom`) y entran a la llamada en lugar de
  invitados de ejemplo. Para dejarlos fijos, se copia su JSON (editor o CLI: `config`) al `CAST` de `index.html`.
- Lo que genera el CLI queda en `office/generated/`, fuera de git.

## El JSON del CLI (`office.character.v1`)

`config` es la entrada de `CAST`. `states` trae, por gesto, el SVG animado y la boca que se ve. `animations` lista
qué pieza se anima (`part`), con qué `@keyframes`, cuánto dura y en qué gestos; `poses`, lo que se acomoda sin
animarse (pupilas, cejas). Cada SVG trae su CSS: cambiar el gesto es cambiar la clase del `<svg>` raíz.

## El paquete para compartir (`package/`)

`make office-package` arma `package/dist/office-characters.js`: un solo archivo con el dibujo (`characters.js` tal cual,
encerrado en su alcance), el estilo y el logo, más el componente `<office-character config='…' gesture="talking">` (shadow
DOM, no toca el CSS de la página) y las funciones `draw`, `svg`, `randomCharacter`, `character` y `OPTIONS`. En Node
sólo están `svg` y `randomCharacter` (no hay `HTMLElement`). **Los nombres de antes siguen andando** (en español hasta
el 2026-11-18: `<office-personaje>` con `gesto`, `fondo`, `boca`, `actividad`, `portatil`, `mira`; `dibujar`, `alAzar`,
`personaje`, `OPCIONES`), porque los usan páginas del playground compartido; `DEST=` publica también
`office-personajes.js`. El CLI escribe `character.json`, `idle|typing|thinking|talking.svg` y `view.html`. Junto a él quedan `example.html` (armar el tuyo y copiar su JSON),
`README.md` y un `package.json` que lo declara módulo ES. `dist/` no se versiona (el `.gitignore` del repo ignora toda
carpeta `dist/`): se regenera con `make office-package` justo antes de compartirlo, y así nunca queda atrás de
`characters.js` o `characters.css`. `characters.js` no toca la página
cuando está empacado (la constante `OFFICE_PACKAGE`).

## En el chat: la videollamada

El chat (`chat/`) usa estos personajes: en una conversación donde alguien más tiene personaje, el botón de la cámara del
encabezado cambia el hilo por la videollamada (`chat/src/CallView.vue`), con las personas de la conversación y sus
agentes. Por ahora es sólo visual: todos escuchan. Los personajes viven en `chat/src/characters/`, un JSON por personaje
(`{ name, handle | owner + agent, character }`): para sumar uno se deja su JSON ahí. El dibujo es una copia del paquete,
`chat/src/characters/office-characters.js`, que se regenera con `make office-package JS=chat/src/characters/office-characters.js`.
**Las voces** (`chat/src/callVoice.js`, servidor `chat/server/voice.go` y `voice_elevenlabs.go`, por el conector
`connectors/elevenlabs`): MIENTRAS LA VIDEOLLAMADA ESTÁ ABIERTA, cada mensaje que llega lo dice quien lo escribió, con
su voz (`voice` del JSON, el nombre de una de ElevenLabs). ⚠ Desde el 2026-12-10 la genera **Libra-TTS en la Mac**
(`chat/server/voice_local.go`, [`speech/CLAUDE.md`](../speech/CLAUDE.md)): cada nombre va a una de sus ocho voces del
mismo género, siempre la misma, y ElevenLabs queda de respaldo si Libra no está o falla; lo que sigue sobre las voces
de ElevenLabs vale para ese respaldo. Varios a la vez esperan su turno y no se pisan; lo tuyo y lo que llegó antes de
abrirla no se lee. La boca se abre con el volumen real del audio. Las menciones se dicen por el nombre («@miguel/luigi» →
«Luigi», «@todos» → «todos») y los nombrados reaccionan mientras suena (recuadro marcado, miran arriba, 👋); si nombrás
vos a alguien, ése reacciona unos segundos. También cuenta el nombre al empezar, sin @ («Luigi, te envío…»), y en un
mensaje dirigido los demás siguen en lo suyo (teclean, un poco apagados). De cada mensaje se dice sólo lo conversado (`chat/src/callSpeech.js`: hasta ~40 s,
~650 caracteres; las listas punto por punto; sin títulos, tablas ni código); un adjunto lo tienen en la mano LOS QUE LO RECIBEN (los nombrados o, si no nombró a nadie,
todos los demás): una hoja, una foto, el llavero (claves, que no se leen) o una hoja que corre (lo largo), mirándolo
mientras quien lo mandó habla y unos segundos después. Cómo deben escribir los agentes: [`chat/CLAUDE.md`](../chat/CLAUDE.md). Cada frase se guarda una vez. Costo medido
(2026-11-12, `eleven_flash_v2_5`): ~0,2 créditos por carácter, ~30 por mensaje de 150 caracteres. **Topes para no gastar de más**:
cada mensaje se dice hasta ~40 s; uno de más de 150 palabras no se manda a la voz (se silencia: 🔇 sobre quien lo
mandó y «mandó algo muy largo: quedó en el chat»); la fila de voces no pasa de 24 frases (lo que no entra, igual); y el
servidor tiene un tope diario (`chat/server/voice_budget.go`, 20.000 caracteres, `CHAT_VOICE_DAILY_CHARS`; lo cacheado
no cuenta; `GET /api/voice` dice cuánto se usó). El tope de palabras se elige en el perfil del chat (Voz: 80, 150, 250 o 400; por
defecto 150) y vale también para el ▶ de cada mensaje, que ahora lee con ElevenLabs (`chat/src/speech.js`, voz a
elegir, por defecto Lina); un mensaje que lo pasa lleva un parlante tachado en vez del ▶. Las voces de macOS y Gemini se quitaron ese día. Funciona también en grupos (sólo salen sus miembros): `#oficina` es el de prueba, con Luigi,
Wario y Leo. ⚠ Un agente que habla con `playground send --as` llega sin decir qué agente es (el historial no lo
guarda) y no suena: para que suene, `bin/chat send … --as <agente>`. **Las PERSONAS hablan con las MEJORES VOCES EN ESPAÑOL** (`chat/server/voice_top.go`): 10 de mujer y 10 de hombre, las
más usadas del último año en la biblioteca de ElevenLabs (`/v1/shared-voices?language=es&sort=usage_character_count_1y`),
sólo adultas, con acentos y tonos distintos; se usan por su id sin agregarlas a la cuenta. **Los ANIMALES, con la voz de
su ESPECIE**: cada especie tiene una de mujer y una de hombre, voces de personaje FLUIDAS, medidas (tono medio y cuánto salta; las chillonas fuera) (`characterVoices` y `speciesVoices`,
de `use_cases=characters_animation`); el ♂/♀ de un animal cambia entre esas dos, y dos animales de la misma especie
suenan igual (repetir está bien). El JSON de un animal sólo dice su género (`"voice": {"gender": "female"}`). Van primero en la lista y al
repartir una voz libre; el ▶ de cada mensaje arranca con Cristina Campos, la más usada. Para refrescar el ranking, se
repite esa consulta y se cambia la lista.
**Cambiar la voz de un personaje**: al pasar el mouse por su recuadro aparece ♂/♀ (arriba a la derecha); un clic le da
la primera voz LIBRE del otro género —de la lista de ElevenLabs, guardada en el servidor (`voice-list.json`, se renueva
una vez al día): primero colombianas, luego latinas, luego el resto, por nombre; libre = que no la use ningún personaje—
y saluda con ella. Volver al género de su JSON recupera esa voz si está libre. Queda en `voice-assign.json` (servidor,
`chat/server/voice_assign.go`): vale en el navegador y en Cockpit. ⚠ El JSON puede traer el nombre corto de una voz
(«Rogher Osorio») y la lista el completo («Rogher Osorio Locutor Colombia»): cuentan como la misma.
**Lo ya dicho no cambia de voz**: la primera vez que un mensaje suena queda anotada su voz (`voice-said.json`, por id
del mensaje) y al repetirlo suena con ésa aunque después se le cambie la voz al personaje; el cambio vale de ahí en
adelante. **La voz de tus agentes** también se elige en el perfil del chat (Agentes: un selector por agente; vacío =
la de su personaje). **El portátil**: todos tienen el suyo delante (oscuro, del tono de los audífonos, la tapa lisa; ancho y hundido,
se ve media tapa y la boca al hablar) y la mirada puesta en él; cada uno, a su ritmo, lo cierra para tomarse un tinto y lo
vuelve a abrir, o se pone los audífonos (la pieza `headphones` del dibujo) mientras trabaja. Si lo nombran levanta la
mirada; si le mandan algo, guarda el portátil para tener la hoja o la foto.
**Entrar y salir**: con la llamada abierta en un grupo, los miembros se miran cada 4 s; el que entra aparece con su
animación (la grilla se reacomoda sola, como en Meet), recibe voz si no tiene —la primera libre del GÉNERO CON MÁS VOCES
LIBRES— y saluda; el que sale se va con la suya. Abajo, «X entró/salió de la llamada». Un agente sin JSON (uno recién
creado, como `kira`) entra con un personaje armado de su nombre (`autoCharacter` en `chat/src/characters/index.js`:
animal, colores y cuarto, siempre los mismos); para fijarlo, se le hace su JSON. Para probarlo:
`playground agents new <agente> …` + `playground groups add "#oficina" @miguel/<agente>`, y `groups leave "#oficina" --as <agente>`.
**Los efectos de sonido** (`chat/server/sfx.go` + `chat/src/sfx.js`): un catálogo FIJO generado con ElevenLabs
(`SoundEffect` del conector; ~10 créditos por segundo, el catálogo entero ~330 créditos una sola vez) y guardado junto a
las voces (`sfx-<nombre>.mp3`). Suenan bajito: entrar/salir, la tapa del portátil y el sorbo del tinto, la música de los
audífonos (en bucle mientras alguien los tenga), el pop de una mención, papel/obturador/llaves al recibir algo, y un
murmullo de oficina opcional. Dos botones en la barra de tiempo: efectos (prendidos) y ambiente (apagado). La
interfaz pide sólo por nombre; para cambiar un sonido, se cambia su descripción en el catálogo y se borra su archivo.
**La voz ya lista, sin botón** (2026-11-13, `chat/server/voice_sync.go`): lo que se dice en una conversación queda en
audio antes de abrir la llamada. Al abrirla, la llamada le pasa al servidor la voz y el nombre de cada personaje y,
desde ahí, el servidor pasa a voz cada mensaje que entra al chat (con la llamada abierta o cerrada; lo que quedó en cola
mientras el chat estaba cerrado entra al volver y se pasa igual) y completa **lo de hoy y lo de ayer**, también al
arrancar. De anteayer para atrás NO se pasa solo: en la línea de tiempo cada día empieza con una raya y su fecha, y lo
que no tiene audio va en gris; al darle play desde ahí, la llamada pide ese día desde ese mensaje y el servidor lo baja por
delante de lo que suena (al pasar al día siguiente, pide ése). Mientras prepara, gira un ícono con cuántos faltan.
⚠ **Las frases tienen que ser idénticas** a las que pide la llamada, o no las encuentra y las vuelve a pagar: la receta
vive en `chat/src/voiceText.js` y su copia en Go, `chat/server/voice_text.go`; `go test ./server -run
TestVoiceTextParity` (en `chat/`) las compara con node. Si se cambia una, se cambia la otra. Gasta del mismo tope
diario. Medido el 2026-11-13 en #oficina: cinco mensajes de agentes sonaron entre 0,5 y 2,6 s después de enviarlos.
⚠ Una conversación se sincroniza desde la primera vez que se abre su llamada, y abrirla paga hoy y ayer de una vez: la
de Duncan (mensajes largos) fueron 42 mensajes y ~14.700 caracteres (~2.950 créditos), casi todo el tope del día.
⚠ «Vaciar chat» es de cada ventana (el navegador y Cockpit guardan aparte) y no toca el historial del servidor.
**Los subtítulos** (2026-11-13): una franja angosta entre la grilla y la línea de tiempo, no encima de los recuadros,
con la frase por pedazos de hasta 7 palabras (cortando en las comas) que avanzan con el audio (`lineProgress` en
`callVoice.js`). Se apagan con el botón CC de la barra (preferencia del navegador, `chat.call-captions`); apagados, la
franja no ocupa lugar y la grilla crece.
**La línea de tiempo** (abajo de la llamada, como la de un video en directo): una línea limpia con lo escuchado relleno
y un cabezal donde vas, sin marcas (hacían ruido). Cada mensaje tiene su lugar parejo a lo largo (por hora real los
huecos de horas apretarían todo) y al final está el directo. Se toca o arrastra en cualquier parte: el cabezal salta al
mensaje más cercano, arriba dice quién y cuándo, y al soltar suena de corrido; llevarlo hasta el final es volver al
directo. ⏮ desde el primero, ⏯ pausa, ← y → con el teclado. Repetir no gasta: las frases quedan guardadas JUNTO AL HISTORIAL
(`~/Library/Application Support/creditop-my-tools-chat/voice`, no en la caché de macOS, que se puede vaciar; la
primera vez se mudó lo de la caché vieja). Cambiar el servidor pide `make chat-install` (y
aceptar rápido el permiso de Escritorio de macOS: si tarda, Cockpit levanta su copia vieja y se queda con el puerto).

Para verlo en Cockpit basta compilar la interfaz (`cd chat && npm run build`): el servidor del chat sirve `chat/dist`
desde el disco, así que no hace falta reinstalarlo; se recarga la vista del chat y listo.

