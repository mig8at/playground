---
name: harness-panel
description: Tocar el panel del harness harness (:5195, panel/index.html + panel/server.ts). Usala cuando la tarea toque los pasos del recorrido del wizard (panel/steps.json), el gate de perillas por target (CAPS), el selector de comercio y sucursal, el switch de Frontend local vs desplegado y su pool de Cognito, la comprobación de BD al cerrar la corrida (dbops activity), o los internals de bin/advisor.
---

# El panel del harness

**Qué es:** una UI sobre `bin/advisor` (`npm run dev` → **:5195**). No es un segundo motor: todo lo que
hace, lo hace lanzando el mismo launcher que usás por terminal. Si algo se puede resolver en `bin/advisor`,
va ahí y el panel lo consume — duplicar la lógica en la UI es como empiezan a derivar.

**Su límite, y es una decisión:** el panel **corre flujos** (inyecta + bypass) y nada más. Validar negocio
va aparte, por consola. **No metas el modo rápido (`dev/sweep.ts`) en el panel** — ya se intentó y se
revirtió: mezclarlos confunde para qué sirve cada uno.

⚠ **El :5195 suele estar YA arriba**: lo levanta Cockpit cuando Miguel abre la app Harness (`bin/cockpit
status`; `bin/cockpit open harness /<ambiente>/<comercio>/<canal>` lo lleva a un caso). Si contesta, usá ése. Si
lo levantás vos, bajalo al terminar: una instancia tuya colgada deja a Miguel sin el suyo (ya pasó dos veces). Para
probar sin tocar el suyo, un panel aparte: `PANEL_PORT=5196 HARNESS_MOCKS=0 HARNESS_DEVICES_SLOT=1`.

**Esto es lo VIGENTE.** Cómo se llegó a cada cosa —las fechas, las mediciones, lo que se probó y se sacó, y el texto
largo de esta skill hasta el 2026-12-12— está en [`harness/HISTORY.md`](../../../harness/HISTORY.md) §«De la skill
`harness-panel`». Leelo cuando una regla de acá no alcance o quieras saber por qué algo NO está.

## La forma: un editor, y el contrato es el `id`

Barra de título (ambiente · front · Lanzar) · **sidebar izquierdo** (los comercios y las vistas fijas, con los modos en
su cabecera) · **centro** = las pestañas del editor (`#runTabs`) con los celulares, la PC o la ficha · **sidebar
derecho** = configuración · **la consola** abajo del editor · barra de estado. La consola, su manija (`#rszB`) y
`#bottomPanel` viven en `.center`, así que los dos sidebars ocupan el alto entero; maximizar la consola
(`bindPanelMaximize`, `root: .center`) tapa el editor, no los sidebars. Ninguna zona scrollea a las otras.

- **El script direcciona el DOM por `id`** casi siempre: mover marcado no toca la lógica *mientras los `id` no
  cambien*. Lo nuevo, enganchalo por `id`. ⚠ Nunca dos elementos con el mismo `id`: `$('adminView')` devolvía el de la
  barra y la pestaña Admin dejaba el editor en blanco (la de la barra ahora es `#adminSide`).
- ⚠ **La configuración se deshabilita durante la corrida por `fieldset.cfg`** (hay varios). Un control de
  configuración que quede fuera de todos **se puede tocar con la corrida andando**. No es una clase decorativa.
- ⚠ **Cada zona declara su `grid-row` explícito**: un elemento en `display:none` no ocupa celda, y con auto-placement
  todo lo de abajo se corre un renglón.
- ⚠ **El CSS manda el `display`, no el script**: se oculta con `hidden` y se muestra borrando la declaración inline
  (`style.display = ''`). Una declaración inline le gana siempre a la hoja y rompe el layout de la zona.
- **El color dice estado, no jerarquía.** El cromo va en grises (lo seleccionado, lo más CLARO); el verde es de `--ok`
  — corre · sesión ok · servicio arriba · entidad ON —, y ámbar y rojo para lo suyo. Cromo pintado con `--ok` apaga la
  única señal del panel.
- ⚠ **Las manijas colapsan su panel a 0 al pasarse del mínimo** (28 px de histéresis) y se marcan cuando su panel está
  plegado. **La zona de agarre son 16 px aunque la línea se vea de 4** (`::before` con `left:-6/right:-6`): es lo ÚNICO
  que trae de vuelta un panel colapsado.
- ⚠ **Cirugía de marcado en `index.html`: contá las etiquetas del tramo** (`<div`/`</div>`, `<details`/`</details>`)
  antes de darla por buena. Cortar por marcadores no respeta el anidado: así se perdieron tres campos y quedaron
  bloques sin cerrar, y el navegador no protesta. Si se rompe, reconstruí el bloque desde `git show HEAD:…` en vez de
  seguir parchando.
- ⚠ **El script es clásico: una función declarada después PISA a la anterior del mismo nombre sin avisar** (ya pasó
  con `restoreCase`). Nombres propios para lo nuevo.

## Los modos: Pruebas · Backoffice · Admin

Tres íconos en la cabecera del sidebar izquierdo (`#activityBar`, `.mode-switch`). **El modo SIGUE a la pestaña
activa** (`syncMode`, al principio de `renderTabs`): `.shell[data-mode]` es `admin` o `backoffice` según el `kind` de
la pestaña y `tests` para lo demás. No es un estado aparte, así que no se desincroniza, y la URL lo restaura.

- **Todo por CSS sobre `.shell[data-mode]`**: en Pruebas se ocultan las secciones Admin y Backoffice de la barra; en los
  otros dos sólo queda la suya, abierta, y cambia `#leftTitle`. En Backoffice el sidebar derecho es `#boSide`; en Admin
  no se dibuja (columna en 0, sin tocar el ancho guardado).
- ⚠ **El modo lo dicen la pestaña y la URL**: la vista guardada (`harness.stageView`) ya no se restaura al arrancar
  (abría Admin aunque el enlace pidiera Backoffice), y `showStageView('prod')` cae en `orig`.

## La barra izquierda: el registro, y las vistas fijas

**`harness/harness.json`, versionado, es la ÚNICA fuente de comercios** (`pkg/flows.ts`; sin él, el `.flows.json` de
antes, cuyo formato viejo se sigue leyendo). Las entradas con `panel: true` son la barra, en el orden del archivo, con
`country` y `note` (lo que ejercita, al tooltip); `MERCHANTS` se llena de `/api/registry`, que se lee en cada pedido.
Las curadas lo están por lo que **ejercitan** (Motai = renting/RTO, CeluRD = SmartPay/IMEI, Sonría = el listado más
rico, Mediarte = rt2 al 0% con Credifamilia rt4 al lado, Alkosto = el canal QR): es conocimiento, no comodidad.

- **Por base y no por ambiente** (`bases.local`, `bases.shared`, `bases.prod`): dev, qa y staging comparten base. Cada
  base guarda lo que identifica al comercio AHÍ (`branch`, `branch_id`, `allied_id`, `allied_slug`, `advisor`), porque
  no coincide entre bases (Alta Fleet es el 527 en local y el 339 en la compartida). ⚠ **Lo que cambia NO se guarda**
  (entidades, si el asesor tiene Cognito): el panel lo mide al abrir. Tampoco claves ni `sub`.
- **Agregar y asociar es SÓLO por consola**: `make harness-merchants` (`add` · `associate` · `check` · `refresh` ·
  `remove`); `make harness-flows` lo muestra en crudo. ⚠ Un id no es el mismo comercio en prod: por id se busca en local
  o la compartida y con el slug en las otras. El panel escribe el registro sólo para **RENOMBRAR** la fila y **QUITARLA**
  de la barra (`panel: false`; la entrada sigue para la consola). Los curados no se borran desde la UI.
- **La sucursal se elige UNA vez**: el mismo comercio puede estar varias veces con otra sucursal, y por eso se renombra.
  Lo que se lanza es un hash de **sucursal**, nunca «una sucursal cualquiera» del comercio (`MIN(hash)` ya hizo que la
  fila mostrara una y el flujo corriera contra otra). Un slug que parece hash de 8 hex, es el hash.
- **Sin rescate por slug**: si su sucursal no está en la base del ambiente, la fila sale opaca en su país (no en una
  vista aparte), con el comando `associate` en el tooltip. Prod busca por la sucursal de prod del registro.
- ⚠ **Un panel arrancado con código viejo no entiende un formato nuevo del registro**: reiniciá el panel antes de
  migrar el archivo. `HARNESS_FLOWS_FILE` apunta a otro registro para probar sin tocar el de la máquina.

**Las vistas** son como el Explorer de VS Code (`sideView`, `.view`): una por país, más las fijas **Admin**
(`#adminSide`), **Corridas**, **Grabaciones** (`#recordingsSide`) y **Backoffice**. Ninguna cambia de lugar al
plegarse; abierta por defecto sólo la primera. Las fijas viven en el marcado: `renderMerchants` las saca antes de
limpiar y las vuelve a poner. El buscador **filtra** la barra (también en prod), sin guardar la preferencia.

- **Admin lista cuatro secciones fijas** (`ADMIN_SECTIONS`: Usuarios `/usuarios`, Solicitudes `/solicitudes`,
  Comercios `/aliados`, Entidades `/entidades`); el menú leído del admin abierto (`/api/device/admin/menu`) sólo les
  pone el nombre de ese ambiente. Con la PC abierta se va por `POST /api/device/admin/goto` (en fila, manda el último).
  ⚠ El lector del menú va como TEXTO, no como función: el transpilador le agrega a las funciones anidadas un ayudante
  (`__name`) que en la página no existe, el `evaluate` tira y `deviceEval` lo traga. Lo mismo vale para todo JS que se
  evalúa en un celular (`BLOCKERS_JS`).

## Las pestañas del editor

Una pestaña es una CORRIDA: un comercio con su canal y su caso. **Un comercio es UNA pestaña por ambiente** (`tabKey`):
el canal es de la pestaña, no su identidad.

- **Click en un comercio abre su pestaña en VISTA PREVIA** (itálica), que pregunta el canal (`#tabStart`,
  `#channelOptions`). La pregunta es una VISTA de los controles reales del canal: copia su `disabled` y su `title`, así
  el gate de canales sigue siendo uno. Hasta que llegan los canales de ESE comercio dice «midiendo».
- **Sin asesor de prueba (fuera de local) la pregunta no muestra canales**: sólo «Crear asesor de prueba»
  (`POST /api/test-advisor` → `bin/pg admin test-advisor`: vista previa del conector, y con confirmación `--apply`;
  fuera de local avisa que es la base COMPARTIDA; qa usa el admin de dev; prod no).
- **La pestaña no es otro estado**: al activarla aplica el que existe (`chooseEntry`, el botón del canal, cada campo con
  su `input`). Guarda el caso Y las perillas del sidebar derecho (`captureTabConfig`); una NUEVA arranca con
  `defaultTabConfig` (los `value` del marcado, más el `amount` del registro si el comercio lo trae: Finandina pide
  $5.000.000). ⚠ La vista «Comercio» NO es de la pestaña: vale para el comercio entero.
- ⚠ **Con canal elegido, la sugerencia del servidor no aplica**: `activateTab` deja `channelTouched` antes de que
  conteste `/api/canales`.
- **Cada ambiente tiene su juego** (`harness.tabs.v2`; `switchTabSet`). Producción también, en modo prod. Si el ambiente
  no está disponible (sin VPN), el panel vuelve a local con su juego. Con Admin activa, sólo se sigue la ruta si cambió
  el comercio o el canal (`followKey`).
- **La URL es la pestaña**: `/<ambiente>/<comercio>/<canal>` (`/local/admin`, `/<ambiente>/backoffice/<receta>`), sin
  `#`; la vista va de query y sólo si no es la de por defecto (`?vista=buros`, `?consola=mocks`). La escribe la pestaña
  activa (`routeUrl`); `push` al cambiar de pestaña, `replace` al cambiar la vista. `tabsBoot` corre ANTES que la primera
  `applyRoute` (`restoring` arranca en `true`) para que gane la URL. Los enlaces viejos `#/…` se traducen al cargar. El
  servidor sirve la página para todo camino que empiece con un ambiente; `/api/…` mal escrito sigue en 404.

## Los carriles: N corridas a la vez

`LANES` (`panel/devices.ts`) sale de `HARNESS_LANES` (4 por defecto, 1 a 8). Cada pestaña que arranca toma el primero
libre; los ids son el rol con su letra (`advisor`, `advisor-b`, `client-c`; `laneOf`/`roleOf`/`inLane`/`isDeviceId`) y
un id de un carril que no existe da 404. El techo es el backend local (workers de PHP) y la memoria, no Chromium.

- **Todo lo del carril sale de su número**, y es lo que evita que dos corridas se pisen: el celular (local `…0101`,
  `…0102`…; en la compartida `…0103`, `…0104`…, FUERA del bypass), la cédula (local `1096734490 + i`; en la compartida
  una nueva por corrida, porque el guardado v2 acepta 4 por cédula y por hora, `OBV21009`) y el correo
  (`qa.harness+<letra>@`). Con el mismo celular, abrir una corrida limpiaba al cliente de la otra; con la misma cédula
  en la compartida, la segunda se trababa en la identidad. En local, el celular de un carril que no es el A se suma al
  bypass al abrir y se saca al cerrar. Fuera de local también el A lleva su cédula, para que se le DICTE a la lambda.
- **Una consola por carril** (`RUN_LOGS`, `?lane=`), y `autoRuns`, `lastAdvanceWhy` y `followCancelledAt` por carril.
  `/api/lanes` dice en UNA consulta qué hay abierto, su solicitud (`requests`, de la URL de los celulares: segmento
  ENTERO de 5 a 9 cifras) y `lastUsed`; `pollLanes` la pide cada 3 s.
- ⚠ **El carril se elige con el estado del servidor de AHORA** (`claimDevices` llama a `pollLanes`).
- **Con todos ocupados se cierra el que más tiempo lleva sin usarse**, sin preguntar, y su pestaña queda con la nota
  `evicted`. «Usado» lo anota `touchDevice` (abrir, cambiar de pantalla, cada toque o avance).
- ⛔ **En local, el mismo comercio en OTRA sucursal no va a otro carril**: su asesor de prueba es uno y abrir la segunda
  lo movería. `claimDevices` lo frena ANTES de cerrar nada. Con la misma sucursal sí se puede.
- **La tarjeta «esperando a la entidad» es del carril de la pestaña** (`/api/estado?lane=`); el volcado de
  `.runs/ureq-*.json` es uno por máquina y queda sólo para las corridas por consola.
- **El navegador de reserva sólo en el carril A**; los demás lo preparan al abrir (`warmDevice`).

**El OTP fuera de local se lee del SERVICIO DE OTP**, no del bypass (con el bypass los comercios del pipeline de KYC no
pasan, F-243): `otpFromService` mira la pantalla después de abrir, del traspaso y de retomar, espera un código generado
DESPUÉS (`waitForOtp`, `pkg/otp-service.ts`, con la VPN de dev) y lo escribe. Sólo de los teléfonos del panel.

## Los celulares

- **▶ en el celular por el que ENTRA el canal** (`entryPhone`): «Iniciar», o ↺ «Reiniciar» si ya corrió (por asesor
  cierra también el cliente de la anterior). Autogestión entra por el del cliente a `/self-service/<sucursal>/solicitar`;
  sólo el QR no tiene ▶. Lo decide `syncPlay()` con `phoneModes`; la columna marca `data-live` en vez de ocultarse.
- **El alto es el del editor** (`--phone-h`), la carcasa escala en proporción, y si no entran a lo ancho `.devices`
  scrollea de costado. ⚠ Con `justify-content: safe center`: con `center` a secas el desborde se reparte y el de la
  izquierda queda cortado sin forma de llegar.
- **La pestaña que abrió los celulares es su dueña** (el punto verde: hay solicitud en curso; contorno gris: abiertos
  sin solicitud). Mirando otra, el centro lo dice y ofrece ir o cerrar.
- **Una consola por pestaña**: `freshConsole` guarda la anterior en `.runs/consoles/<id>.log` (las últimas 200); la
  pestaña que arranca anota sus ids (`claimConsole`/`noteConsole`) y al mirarla se pinta la suya (`syncConsoleView`).
  ⚠ **`copiar` copia la consola que estás mirando MÁS la del SSR del wizard**, cada una con su encabezado: sin el SSR
  faltan las llamadas salientes (`[outbound]`), que son las que explican un 500 o un timeout.

## Avanzar: la corrida completa vive en el SERVIDOR

El panel es para mirar paso a paso; de punta a punta se corre por consola. Lo que usan los agentes para manejar los
celulares: `/api/device/<id>/advance-all` con `{lender, follow}`, `GET /api/autorun` y
`GET /api/device/<id>/blockers`.

- **Con `lender`**, en `/lenders` elige ESA entidad (`chooseEntity`, `pkg/wizard-browser.ts`); **con `follow`**, cuando
  el asesor llega a `…/continue|confirmation` espera a que el traspaso abra el cliente y sigue ahí.
- ⚠ **Si la entidad no está en el listado, PARA y dice cuáles había**: elegir otra en silencio es justo lo que tiene que
  saltar a la vista (F-162). Si está pero no se puede elegir, dice lo que muestra la tarjeta («Sin cupo», el monto).
  `chooseEntity` espera a que el listado TERMINE (texto final o un botón de elegir habilitado, «Activar mi crédito»
  incluido), no a que aparezca el nombre.
- **El servidor dice si sigue** (`/api/autorun`); no se infiere por silencio: durante el traspaso ningún celular avanza
  hasta ~90 s. «Detener» corta también esa espera.
- ⚠ **El motivo de una corrida trabada es lo que MUESTRA la pantalla** (`screenError`, y `deviceBlockers`: los mensajes
  de validación, los `aria-invalid`, los obligatorios vacíos; ⚠ nunca un `<label>`). Sale tras un toque a mano que no
  avanzó, en «Avanzar» con el botón apagado y cuando «Hasta el final» se traba.
- **«Hasta el final» rellena con CLICS REALES** cuando una pantalla no avanza (`autofill` de `pkg/autofill-qr.ts`,
  hasta 6 veces). El autorrelleno contesta «No» en las declaraciones del formulario adicional (sólo `dynamic-form/<n>` y
  `additional-info/<n>`; fuera de ahí los radios de Radix no se tocan, F-214) y prefiere Bogotá en los desplegables sin
  valor pedido (con Amazonas, Finandina cancelaba con 5001).
- **El pipeline de KYC** (Mediarte): espera 30 s desde `kyc-processing` antes de guardar personal-info, también en local;
  si sale «No pudimos verificar tu información», toca «Intentar nuevamente» UNA vez (F-244); y se DICTA de nuevo antes de
  guardar y de reintentar, con el nombre que teclea el autorrelleno. En local pide `make harness-pipeline` arriba.
- ⚠ **Los mocks los levanta el panel de :5195**: si se detiene, se caen pdf-mapper y los formularios, y la firma falla.
- **El dictamen al llegar al final**: cuando un celular entra a una pantalla final, `setTerminalHook` escribe en la
  consola de su carril «◆ dictamen de la solicitud N» (`requestVerdict` de `pkg/backend-reads.ts`, el mismo de
  `bin/pg request verdict`), una vez por solicitud.

## Las corridas con nombre (`harness/runs.json`)

Cada corrida es un comercio de `harness.json`, un canal (`asesor` · `autogestion` · `ecommerce`), la entidad (`lender`,
el id; `lenderName`, como sale en el listado), el caso (`case`: los ids de los campos del panel), dónde corre
(`targets`), su recorrido (`journey`, ids de `journeys.json`) y lo propio (`notes`). `pkg/runs.ts` lo valida.

- **En el panel, la vista «Corridas»**: elegir una navega a `/<ambiente>/<comercio>/<canal>?corrida=<clave>` (el
  ambiente de ahora si es uno de sus `targets`; si no, el primero) y `applyNamedRun` carga el caso. La pestaña recuerda
  `run` y `runLender`; los celulares dicen «elegí <entidad>» (`syncRunLender`) y la ficha `#runCard` va arriba de la
  vista Cliente. En el listado la entidad la toca la persona.
- **Por consola**: `make harness-run RUN=finandina TARGET=qa` la corre sola con video y dictamen; **`TARGET=` es
  obligatorio para correrla** (desde el 2026-12-12; ESCRIBE). Con `PANEL=1` no la corre: la deja armada en el panel
  (ahí `TARGET` es opcional). Sin `RUN`, la lista; `CHECK=1` mira el riel en cada ambiente.
- **El plan de corrida ya no existe**: `pkg/run-plan.ts`, `bin/plan.ts`, `/api/plan` y `.runs/plan.json` se borraron el
  2026-11-19 con las corridas con nombre; `make harness-plan` quedó de alias de `make harness-run` (sin `RUN` lista las corridas). No lo revivas: un caso armado
  para mirar es una corrida de `runs.json`, y uno con lo que se espera, una suite.

## Grabaciones y Backoffice

- **«Grabaciones»** lista los videos de `make harness-run` (`pkg/recordings.ts`: `.runs/recordings.json` más los sueltos
  de `.runs/videos/`). **Las agrega el agente al correr**: el panel no agrega ni borra. Elegir una la muestra en el
  sidebar derecho (`#tabRecording`, `?vista=grabacion`) con su dictamen; no es un fieldset, se mira con una corrida
  andando. El video va por `/api/recordings/<id>/video` con `Range` (sin eso no se adelanta). Reproductor propio sin
  `controls`; `#t=0.1` en el `src` para que Safari pinte el primer cuadro; `blankLead` corta el arranque en blanco.
- **«Backoffice»** lista las recetas de `harness/backoffice/*.json`; abrir una es una pestaña `kind: 'backoffice'` con su
  tarjeta y la PC `backoffice` (escritorio, `isDesktop`) en el backoffice LOCAL (:5175), o en **lab** con el selector
  del rótulo de la PC (las reglas de lab: `harness/CLAUDE.md`). **El motor es UNO** (`pkg/backoffice-recipes.ts`): el
  panel y `make harness-backoffice` corren lo mismo; una receta nueva es un JSON. ⚠ Una receta que escribe pide
  confirmación y el servidor la niega sin `confirm: <clave>`. ⚠ La pestaña lee la consola del carril A
  (`setPhoneLane('a')`), y el sondeo sigue mientras `boData.run.running`.

## El sidebar derecho: Cliente · Comercio · Burós

Las mismas pestañas en todos los ambientes, también en prod (más «Grabación» cuando hay una elegida). Cada vista es su
propio `fieldset.cfg`. La elegida se recuerda.

- **Un aviso arriba de cada vista** (`renderViewNotes`, `.view-note`) dice una vez lo que vale en ESE ambiente, sacado
  de `CAPS`. ⚠ `.view-note` lleva `display: block` (el `.alert` de la base es una grilla y el texto caía en la columna
  del icono). ⚠ `renderViewNotes` lee `currentTab()` con `try`: corre antes de que esa `const` exista.
- **Lo que no funciona en un ambiente se APAGA, no se esconde** (`aria-disabled` con el motivo en el tooltip;
  `disabled` no mostraría el tooltip). `showAuxView` no elige una apagada. Sin pestaña de comercio, las tres dicen
  «Elegí un comercio» (`body.aux-empty`).
- **Propiedades, no formulario**: una fila de 24 px, etiqueta en columna fija a la izquierda y control a la derecha, todo
  a la vista y sin plegables. Una fila que se sale de los 24 px es una señal: lo largo va al tooltip.
- **Las pistas largas viven en el tooltip y dejan un renglón** (`.pista`). No se borran: varias son la única explicación
  de una perilla. ⚠ El `title` se sincroniza con el texto por `MutationObserver`: el panel las reescribe al cambiar la
  opción, y un tooltip fijo diría lo de la elección anterior.
- **La configuración del comercio (vista «Comercio») va por el backoffice**: `bin/dbops.ts merchant-flags` /
  `merchant-flag-set` → `bin/pg backoffice` (los flags viven en `allied_flags`, F-252), con lista blanca; el panel por
  `/api/merchant-flags` y `/api/merchant-flag`.
  - ⚠ **Sólo en local, y el servidor lo niega**: cambia el comercio ENTERO, y fuera de local la base es del equipo.
  - ⚠ **Queda puesto después de la corrida**: la vista guarda cómo estaba y marca «Modificada» mientras difiera.
  - ⚠ **El front tarda hasta 60 s en verlo** (cachea el perfil del asesor, `USER_DATA_CACHE_TTL_MS`).
  - ⚠ **Sólo decide el listado del ASESOR**: con otro canal, la vista lo avisa.

## Los menús y los controles: lecciones que valen para cualquier componente

- **Un menú que muestra controles es una VISTA de los reales**: lee su `.on`, `disabled` y `title` y les pasa el
  `click()`. Reimplementar el gate en el menú serían dos definiciones de la misma regla, y la del menú es la que se
  olvida de actualizarse.
- ⚠⚠ **El cierre por click-afuera tiene que preguntar si fue AFUERA.** Cerrar en `pointerdown` en fase de CAPTURA sacaba
  el ítem del documento antes del `click`, y su acción no corría nunca; el `stopPropagation` del menú, en burbujeo, no
  alcanzaba. **Y para probar un componente que reacciona a `pointerdown`, despachá la secuencia real** (`pointerdown` →
  `pointerup` → `click`) o mové el mouse: `.click()` solo da verde con el mouse muerto.
- ⚠ **Los nodos que se PRESTAN a un menú vuelven a su casa antes de borrarlo** (la casa se anota al arrancar, `CASA`): si
  se van con el menú, desaparecen del documento y lo que les escribe sigue escribiendo en la nada, sin fallar.
- **El reloj ⏱ cicla la demora del mock de pre-aprobación** (0 → 3 → 5 → 10 → 15 s) y va en el header porque es de la
  CORRIDA (viaja como una sola `MOCK_PA_DELAY_MS`), no de una sucursal. Con el MS real `applyMockPAGate()` lo deja en 0
  y deshabilitado con su motivo.

## El panel no ofrece lo mismo en todos los targets (`CAPS`)

`bin/advisor` **no levanta lo mismo en cada target**, así que el panel no puede ofrecer las mismas perillas. Una perilla
que no mueve nada es peor que no tenerla: te deja creyendo que probaste algo que nunca se aplicó. (La matriz de qué es
real en cada target está en `harness/CLAUDE.md`.) Dos mecanismos, y **no son intercambiables**:

- **`E2E_REAL_PREAPPROVALS`** (en `.env.<target>`) decide si se usa el mock de pre-aprobados. `bin/advisor` lo lee **por
  la cadena (`envget`)**, no del shell. El panel pregunta lo mismo al servidor (`/api/lenders` → `mockPA`) y muestra el
  selector de estado por entidad **sólo cuando el mock contesta**. Atarlo a una lista de targets se desincroniza el día
  que alguien cambia la variable.
- **`const CAPS`** (`panel/index.html`) es para lo que **sí** depende del target: `flotaLocal` (los mocks que
  `bin/advisor` levanta sólo en local) y `lambdaDictado` (hoy sólo qa: dev y staging consultan el lambda viejo, F-149;
  el pedido de infra está en `tablero/tasks/harness/artifacts/pedido-infra-centrales-dev-staging.md`, y hecho eso se
  suman a `COMPANY_LAMBDA` de `pkg/risk-lambda.ts` y a `CAPS.lambdaDictado`). Un target nuevo se agrega ahí: el default
  de `cap()` es el más restrictivo **a propósito**.

**En pantalla se avisa sólo lo que está ROTO**, no lo que es normal en ese ambiente: sin selector de estado por entidad,
la corrida usa el MS real; los CreditopX en un solo carril `rt2`, el ambiente no tiene `lenders.product` (F-64).

## El gate de canales

**La regla la decide el servidor** (`/api/canales?slug=`), no la UI. Corbeta lo resuelve `bin/dbops.ts is-corbeta
<hash>` con el **mismo `Setting('corbeta_allieds')`** del producto.

- **Corbeta → sólo `qr`** (el motivo, que NO es «asesor está roto»: skill `harness-canal-qr`). **Cualquier otro →**
  `asesor` · `ecommerce` · `autogestion` según lo que mida el servidor; el QR no aplica (caería en el mismo tronco del
  asesor).
- **El canal que no aplica se DESHABILITA, no se esconde** (con `title`). Si cambiás de comercio y el canal deja de
  aplicar, se cae al primero permitido; si sigue aplicando, no se toca.
- **Los arranques («saltar a») también se gatean por canal**: `ecommerce` no tiene «Lenders» (`DIRECT_LENDERS` exige
  `ENTRY !== 'ecommerce'`) y `qr` no tiene ni «Inicio» ni «Lenders». Con buró Real no hay sintético que sembrar.
- **El canal cambia la PUERTA, no el caso**: el usuario sintético viaja adentro de la URL base64, así se compara la
  misma identidad por asesor y por tienda. `asesor` → `bin/advisor`; `ecommerce` → `bin/ecommerce` (skill
  `harness-canal-ecommerce`); `qr` → `bin/qr` (skill `harness-canal-qr`).
- **La precarga** (`preloadMerchantData`): al medir el ambiente se piden los canales y las entidades de cada comercio de
  la barra, de a tres (`channelCache`, `lenderCache`, por ambiente · comercio · si el canal es asesor, porque fuera de
  local el asesor mira la sucursal FALSA). `loadLenders` lee la caché, con COPIA (`structuredClone`), y llama primero
  a `loadChannels` (el canal sugerido decide qué entidades se piden). Prender o reordenar desde el panel llama a
  `forgetLenders(slug)`; lo que falla no se guarda. ⚠ En el servidor `measureChannels` guarda 5 min: un cambio de
  Corbeta o de auto-onboarding en la base tarda eso en verse, y lo que cambie por fuera del panel, hasta recargar.

## El switch de FRONT: el pool de Cognito lo trae el front, no el target

*Del ambiente* (el desplegado) o *Local :5174* (tu working copy), para ver un cambio del front contra `qa` **sin esperar
el deploy**. Por CLI es `CFE_FRONT=local|ambiente`. «Del ambiente» aparece sólo si el target tiene `E2E_BASE_URL`, y lo
resuelve el servidor por la **misma cadena** que `bin/advisor`.

⚠ **Con front local, el pool de Cognito es el de DEV aunque el backend sea el de qa**: el wizard local trae su config de
Cognito y `bin/advisor` sólo le pisa las URLs de API. Por eso la corrida entra con el **asesor de prueba del comercio**
(`c<hash>-fake@creditop.com`) y `ALLIED_TEST_ADVISOR_PASSWORD` de **dev** (`connectors/.env.dev`), y la sesión se
guarda por **front y cuenta**, no por target (`connectors/.auth/sessions/advisor-<t>-<host>-…-<cuenta>.json`): guardarla
por target hacía replayar cookies de otro origen y el login se quedaba en `verifyPassword`. Funciona porque dev y
staging comparten la BD (el `sub` es el mismo); si dejaran de compartirla, se rompe.

**`CFE_FRONT` es un SWITCH, no una ruta**: `local` y `ambiente` son modos; cualquier otro valor sigue siendo una ruta
(compat) y `CFE_FRONT_PATH` la fija explícita, con un guard si el directorio no existe. Y el log del wizard
(`/tmp/asesor-wizard.log`) **se trunca antes de lanzar**: si no, un arranque fallido mostraba el error de la corrida
anterior. No deshagas ninguno de los dos (costaban 8 min por corrida). **Lección:** cuando el arnés espera minutos y
después culpa a un log, sospechá del log antes que del producto.

## Admin: la PC del panel y el botón `admin ↗`

Los dos entran por `pkg/admin-access.ts` (el botón, por `dev/open-admin.ts <ruta> <target>`), contra el admin de
`legacy-application` del ambiente elegido:

| target | qué hace |
|---|---|
| `local` | levanta `artisan serve` y `vite` si hacen falta, y **entra sin contraseña** (`bin/admin-session` emite la sesión con el guard real; el PHP aborta si `APP_ENV` no es `local`) |
| `dev` · `staging` | perfil persistente en `.auth/admin-<target>`, o la sesión de `make harness-signin KIND=admin TARGET=<t>`; si hay credencial, completa el formulario de siempre (no hay puerta trasera) |
| `qa` | abre el de **dev** (`admin.qa.creditop.com` no resuelve; comparten base) |
| producción | **no está, a propósito**: un click al admin de prod al lado de «correr un caso» es un accidente esperando |

- **Los remotos no pueden entrar sin contraseña**: no hay shell en esos contenedores y `SESSION_DRIVER=file`. Si el
  `fill` falla, no rompe: la ventana queda en el login.
- ⚠ **`.auth/` y `.admin.json` están gitignoreados** y guardan una sesión viva y una contraseña: no se commitean.
- ⚠ **`vite` sólo se levanta en local** (sin él se ve el bundle compilado viejo) y **se reconoce por `public/hot`, no por
  el puerto 5173**: preguntar por el puerto daba por arriba al wizard de otra sesión y el admin cargaba en blanco. Si el
  de `hot` no responde, se levanta de nuevo; si no arranca, se borra el `hot`.
- **La PC** es un dispositivo `admin` de `panel/devices.ts` transmitido al lienzo `#adminLive` (un iframe no sirve:
  `X-Frame-Options: SAMEORIGIN`), en su PROPIO Chromium a 1366×768 y 1,5× (`openDesktop`, `HARNESS_DESKTOP_SCALE`), a
  todo el ancho del editor y con scroll hacia abajo. No usa el wizard: lanzar o precalentar no la cierra. El chip va en
  ámbar fuera de local (base COMPARTIDA). ⚠ El admin local necesita `legacy-backend-mysql-1` arriba.

## Prod: un MODO de sólo mirar, no un target

`prod · sólo mirar` en el menú de ambiente **no es un `target`, a propósito**: si lo fuera, cualquier camino que escribe
por ambiente (asignar el asesor, sembrar, el bypass, los flags) lo tomaría como uno más, y el servidor cae a `local` con
un target que no conoce. Es `prodMode`: `target` se queda en el de antes y a prod sólo se le piden lecturas
(`/api/prod/*`, `pkg/prod-catalog.ts`, por `bin/pg sql --target prod`). La barra es la misma, contra prod; se sale
eligiendo otro ambiente con su botón real (`exitProdMode` antes que `switchTabSet`), y no se recuerda al recargar.

- ⛔ **En prod el panel NO entra ni maneja: abre el celular y la persona entra A MANO.** Automatizar el login del asesor
  de prueba en prod se pidió y se dejó afuera: es entrar con contraseña a producción, el primer ingreso puede completar
  el `cognito_id`, y desde ahí las centrales y las entidades son reales.
- ⛔ **A ese celular no se le engancha NADA** (sesión guardada, autorrelleno, bypass, aprobar identidad, cuota inicial,
  traspaso, `rememberDevice`): `prodPhones` lo marca y el servidor NIEGA `advance`, `advance-all`, `tap`, `saved` y
  `resume`. `/api/prod/phone` recibe `channel` y `lane`; la URL la resuelve el servidor, no la página. Se abren el
  **Asesor** y la **Autogestión**; Tienda online y Auto quedan apagados (el pedido se arma escribiendo en la base) y QR
  también. El traspaso al cliente no corre: ese link se abre a mano.
- ⚠ **La contraseña del asesor de prueba nunca se escribe en la página**: «Copiar contraseña» la pide a
  `POST /api/prod/advisor-password` (lee `harness/.env.prod`; exige JSON, así un sitio de otro origen no la pide sin
  CORS) y va directo al portapapeles. La ficha (vista «Comercio») queda en lo justo: el correo, la contraseña y los
  avisos que impiden entrar. Sin asesor de prueba, el enlace a la edición del comercio en el admin de prod y
  `make harness-prod-advisor ALLIED=<id>` (sólo lectura) para comprobarlo después.
- **El admin de prod se abre EN TU NAVEGADOR** (`PROD_ADMIN` en la página, `window.open(…, 'noopener,noreferrer')`):
  el conector del admin rechaza una sesión de prod, y en la PC del panel la contraseña pasaría por el panel.
- **La corrida pública de prod NO está en el panel**: es `dev/prod-run.ts`, por consola, y la corre una persona.
- ⚠ **El catálogo de prod tarda** (Redash en cola): se cachea 10 min. `#prodList` se redibuja cada vez que
  `renderMerchants` corre en prod, porque el catálogo llega DESPUÉS de las entradas.

## Comprobación de BD al cerrar la corrida (`dbops activity`)

Al **terminar** la corrida (`child.on('close')` en `panel/server.ts`) el panel hace **UNA** consulta
`dbops activity <duración>`, deriva el veredicto (estado final, flujo, si se consultó o inyectó el buró) y lo deja en la
consola de la corrida y en `.runs/`. Existe porque el modo manual es ciego: la pantalla muestra la *pretensión* y nadie
muestra lo que se persistió (F-50). **No se pollea durante la corrida**: cargaba la BD compartida sin aportar.

- **La ventana la mide la BD** (`NOW() - INTERVAL n SECOND`), no node: contra una base remota el reloj local perdería
  eventos.
- **Las tablas van EN PARALELO, cada una en su propio `try`**: si una columna no existe en ese ambiente se pierde ESA
  fila, no la vista (F-64).
- **Alcance declarado**: tablas curadas y sólo filas del usuario de la corrida; **no ve DELETEs**. Verificá contra el
  esquema antes de sumar una tabla (`displayed_lenders` no existe).

## Los pasos del recorrido (`panel/steps.json`)

Describe las pantallas del wizard (tronco, ramales por `response_type`, desvíos, entradas) y **sigue en uso** aunque ya
no se dibuja: `/api/device/<id>/advance-all` lo lee para «avanzar hasta» un paso (`until`), y `bin/steps-check.ts`
verifica que cada ruta exista (la tarjeta «Pasos del recorrido» de `/api/estado`, campo `mapa`, y `/api/steps`). Si
vuelve a hacer falta ver el recorrido, que sea una vista alimentada por una corrida real, no un dibujo aparte.

## Lo que NO va al panel

- **El modo rápido** (`dev/sweep.ts`, `harness-case`): por consola, con veredicto.
- **Un juego de valores que se usa seguido** es una **suite** (`harness/suites/*.json`, `make harness-suite`): guarda
  los valores más lo que se espera, está en git y corre con veredicto. No una perilla ni un `localStorage`.
- **Agregar comercios**: `make harness-merchants`.
- **Correr de punta a punta sin mirar**: `make harness-run` o el caminador.
