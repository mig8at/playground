# tempo — el motor de tiempo de la pantalla de notificaciones

**Para qué existe:** que la pantalla de la oficina (tarea #142, Paneles) muestre casi en vivo lo que pasa en producción,
sin tocar el código de legacy. Tempo trae de la base, por Redash y **sólo lectura**, lo que pasó cada minuto, lo guarda
**en memoria** y, encima de esa memoria, calcula las cifras y corre las reglas («avisame cuando Finandina haga su
primera venta»). Es la tarea `tempo` (nivel miguel). El servicio de verdad, el que alimente la TV, se arma después con
Dani en el playground compartido; Tempo es donde se prueba la idea.

`make tempo` (UI :5256 · API :5257) o la app Tempo de Cockpit. `make tempo ONCE=1` hace una pasada por consola.
**Corre de fondo desde el 2026-11-27** (Miguel: «que Tempo corra aparte, sin necesidad de Cockpit para estar prendido»).
`make tempo-install` lo instala: un LaunchAgent (`com.creditop.tempo`, binario `tempo/bin/tempo`, log
`~/Library/Logs/tempo.log`) que lee, avisa y precarga el pasado aunque Cockpit esté cerrado.
- Cuando Cockpit abre la app, su copia del servidor espera el puerto (`launchagent.Listen`) y la interfaz usa la API de
  fondo.
- Para que tome un cambio en el servidor: `bin/cockpit restart tempo --wait`, que recompila y recarga el de fondo.
- ⚠ Al instalarlo con Cockpit ya abierto, la copia de Cockpit tenía el puerto y el de fondo esperaba. Se pasó al de
  fondo frenando sólo el proceso que escuchaba en :5257, por su número.

## La idea: memoria que se llena sola, y todo lo demás lee de ahí

    Redash (prod, sólo lectura) ──cada fuente a su ritmo──► MEMORIA ──► métricas (sólo leen la memoria)
                                                               │
                                                               └─ cada fila nueva = un EVENTO con su hora real ──► reglas ──► aviso de Cockpit
                                                                                                                 └─► /api/stream (SSE, en vivo)

| fuente (`server/sources.go`) | cada | qué trae |
|---|---|---|
| Nombres de entidades y comercios | 1 h | `lenders` y `allieds` (id → nombre) |
| Quién ya había vendido | 6 h | entidades y comercios con alguna venta ANTES de la ventana: sin esto, la primera carga anunciaría como «primera venta» la de Addi |
| Lo del mes | 10 min | solicitudes y ventas del mes (no caben en la ventana) |
| Solicitudes y ventas | 1 min | lo nuevo desde la última hora vista, con 3 min de solape (deduplicado por id) |

- **La ventana** son las solicitudes de los últimos 32 días desde las 00:00 (Bogotá): ~40.000 filas, ~4 s al arrancar (antes, 8 días; y al principio, desde ayer). Al cambiar el día se corre sola.
- **Los eventos** (`server/memory.go`): `request.created`, `sale` (cuando aparece su `disbursed_at`, una sola vez),
  `first_sale.lender`, `first_sale.merchant` y `rule.fired`. Cada uno con la hora de la base, no la de la consulta.
  Los de la primera carga salen marcados `replay`: se listan, no avisan.
- **Las métricas** (`server/metrics.go`) se calculan sólo con la memoria: hoy, última hora, ayer a esta hora, el mes y
  los tops del día. Sus nombres son los que usa una regla de umbral.
- **Las reglas** (sin interfaz desde el 2026-11-27, Miguel: «quitá la sección Reglas, no la veo útil»; siguen en el
  servidor y por `bin/tempo rule …`. `server/rules.go`, guardadas en `tempo/.data/rules.json`): `first_sale` · `sale` · `request` (con
  parte del nombre de la entidad o del comercio) y `threshold` (una métrica llega a un valor: una vez por día). `--once`
  la apaga después de cumplirse. Avisan por `lib/notice` (importante, con sonido); tocar el aviso abre
  `cockpit://tempo/#/rules/<id>`.

⚠ **La hora**: la base guarda en Bogotá aunque MySQL corre en UTC (F-183). Las consultas no usan `NOW()`: las horas van
como texto armado en Go, en Bogotá.

## Los paneles del tablero LED (la vista por defecto, `#/panels/<id>`)

El tablero de la versión 3 del artifact de la tarea #141: **12 paneles P4 (6 × 2), 384 × 64 LEDs, 1,54 m × 26 cm**, con sus
costuras. El sidebar agrupa los paneles **por el tramo de tiempo del que hablan** (Miguel, 2026-11-27): En vivo · Por
días · Por semanas · Por meses · Por trimestre · Por año. Los tramos y su orden son `GENRES`, en `src/led/panels.js`; un
panel nuevo se suma a la lista de su tramo (si no está en ninguna, aparece en «Sin tramo»).

**Al final, «Pendientes»** (Miguel, ese día: «lo que no podamos obtener de la base de datos»):
- lo que no tiene fuente (cada uno dice qué le falta en `need`);
- lo que depende de algo fuera de la base, marcado con `external` (el motivo se ve en el panel):
  - la meta cargada a mano: Desembolsos y meta, Meta cumplida, Proyección del cierre;
  - el clima de Open-Meteo: Hora y clima;
- la **alerta de Sentinel**: leer otra herramienta acoplaba las dos, así que su fuente se sacó de Tempo.

La fuente del clima tampoco corre (`loadWeather` queda en el código para retomarla). ● es un panel con datos de la base;
○, uno pendiente.

- **El tablero pinta por píxeles y sólo los LEDs que cambiaron** (`paint` en `src/LedBoard.vue`, 2026-11-28): una
  máscara del punto por tamaño, un ImageData y `putImageData` del rectángulo que cambió; las costuras son CSS
  (`.board-screen`). Con `arc` por LED era el 90 % del trabajo (~35 % del hilo, cuadros de 300 ms); ahora 4–8 % y ~10 ms.
  ⚠ Un efecto nuevo del tablero (brillo, parpadeo) va en la máscara o en el búfer, no dibujando encima del lienzo: lo
  que no cambia de color no se vuelve a pintar.
- **El estado del tablero va en `shallowRef`** (`data`, `events`, en `src/App.vue`) y la mezcla arma su lista de hitos
  sólo cuando cambian los datos (`buildChannel`, `st.evs`): el tablero lee el estado 20 veces por segundo y con `ref`
  cada lectura pasaba por el proxy de Vue. Siempre se reemplaza entero, nunca se cambia por dentro: si algún día hay que
  cambiar algo adentro, se arma un objeto nuevo.
- El motor (fuente 5×7, búfer y piezas de dibujo) es `src/led/engine.js`, copiado sin cambios del artifact (v62). Los
  paneles, con su `draw(b, t, data)` y lo que les falta, están en `src/led/panels.js`. El tablero es `src/LedBoard.vue`.
- Un panel lee sólo lo que da la API (la memoria): nunca la base.
- **Estilo Bloomberg** (Miguel, 2026-11-27: «hacer más paneles con el estilo Bloomberg»). Se toman las IDEAS de un
  terminal y el diseño usa el panel RGB entero (Miguel, ese día: «Bloomberg tenía colores escasos; aprovechemos mejor el
  espacio y los colores»). Cada panel lleva:
  - una cabecera violeta de la marca (`strip`), con CREDITOP en verde, el título en blanco y un dato a la derecha;
  - nombres en blanco y cifras en verde marca;
  - la variación en una pastilla de color (`pill`, `delta`): verde si sube, roja si baja, violeta si es nueva.

  Y el detalle de cada uno:
  - la tabla, con barras de volumen y la marca de ayer;
  - los movers, con cada mitad en su tinte;
  - el intradía, con el área entre hoy y ayer en verde o rojo;
  - el índice, con un velocímetro de rojo a verde. El primero es el **Ticker**: dos cintas, entidades y comercios, con
  las ventas de hoy de cada uno y la variación contra ayer a esta misma hora; abajo, el total. Sale de
  `metrics.tickers`, que arma el servidor desde la memoria (los 15 primeros de cada clase, cada uno con sus ventas de
  hoy hora por hora en `hours`). El segundo es la **Tabla de mercado**: las 5 entidades y los 5 comercios que más venden
  hoy, con hoy, ayer a esta hora, la variación y una mini curva por hora; alterna entre los dos cada 10 s. El tercero es
  **Suben y bajan hoy**: dos columnas con los que más suben y más bajan contra ayer a esta hora, de TODAS las entidades
  y comercios (`metrics.movers`), ordenados por diferencia de ventas y no por porcentaje, porque con números chicos «de
  1 a 2» es +100 % y no dice nada. El cuarto es el **Gráfico intradía**: las ventas acumuladas de hoy de 15 en 15
  minutos como la línea de una acción, con la de ayer entera y punteada detrás, y el último valor con su variación contra
  ayer a esta hora (`metrics.intraday`: 96 tramos; hoy, hasta el tramo en curso). El quinto es el **Índice del día**
  (`metrics.index`): 100 es lo que solían llevar a esta hora los mismos días de la semana de las últimas 4 semanas; sale
  de la fuente «El ritmo de los últimos 28 días» (cada hora, ~1.400 filas en ~1,6 s), que la memoria guarda pero no
  manda a la interfaz. La curva del día arranca cuando «lo normal» pasa de 3 ventas: antes, una sola venta lo movía 50
  puntos. De madrugada, sin base, el panel dice «TODAVÍA SIN BASE».
- **Con datos de la base: 41 de 56** (al 2026-11-27). Lo hecho, en orden:
  - **Ventas de hoy**: las ventas y su monto de hoy contra ayer a la misma hora. El monto es
    `COALESCE(final_amount, amount, purchase_amount)`, el mismo que midió la #141.
  - **Solicitudes en vivo**: los sapitos con los eventos reales, reproducidos con 2 minutos de retraso, cada uno a la
    hora en que pasó. Tres hojas: Entran · Entidad · Venta.
  - **Primera venta (entidad y comercio)**: la más reciente hasta ese momento, con su hora o su fecha (vienen aparte en
    el estado, `firsts`: las de la memoria más la lista de todas, `server/firsts.go`).
  - **Marca.**
  - **Top de entidades y de comercios** (fuente «Tops del año», cada 10 min).
  - **Récord** y **Crecimiento por mes** (fuente «La historia, mes a mes», cada 6 h). El récord se mide sobre meses
    cerrados.
  - **Resumen del día** (decisión de Miguel, 2026-11-26): solicitudes, las que eligieron entidad y las ventas contra
    ayer a esta hora. Sin descargas de la app ni «aprobadas», que piden otra fuente.
  - **Desembolsos y meta**, **Meta cumplida** y **Proyección del cierre**, contra **la meta del mes, que se carga a
    mano** (decisión de Miguel): el formulario de esos paneles o `bin/tempo goal --sales N --amount M` (monto en
    millones). Se guarda en `tempo/.data/goals.json`, una por mes. Sin meta, el panel dice «SIN META CARGADA».
  - **Hora y clima**: el clima de Bogotá sale de Open-Meteo (gratis, sin llave; sólo se le manda la ubicación), cada
    30 min.
  - **Cinco más con lo que sale de la base** (Miguel, 2026-11-27: «haz más paneles con lo que sí sale de la base»;
    `server/extra.go`). Todos salen de la memoria, así que viajan solos con la línea de tiempo, también a días viejos:
    - **La venta más grande de hoy**: monto, comercio, entidad y hora.
    - **Ticket promedio**: el de hoy, con su variación contra ayer a esta hora, y el del mes.
    - **Ventas por ciudad**: las cinco que más venden hoy. La ciudad es la de la sucursal (`allied_branches.
      country_city_id`; la memoria guarda la sucursal de cada solicitud desde ese día). Tienen ciudad 2.616 de 2.619
      sucursales.
    - **Quién vende hoy**: cuántas entidades y comercios vendieron, contra ayer a esta hora.
    - **El mes día por día**: las ventas de cada día del mes en barras, con el mejor día en verde. En un día viejo, los
      días anteriores del mes salen de la actividad diaria. Medido: el 1-nov-2026 dio 63, igual que la base; en octubre
      de 2025 se ve la ola de fin de mes (891 el día 30).
  - **El resto del grupo 2** (2026-11-27), con dos fuentes nuevas (`server/attention.go`), todas sin comercios de prueba
    (nombre con «prueba» o «test»):
    - «Lo que pide mirar», cada 10 min (~5 s, siete consultas):
      - **Comercios sin uso**: activos que usaron alguna vez y no tienen solicitudes en 30 días, y cuántos tenían en los 30 anteriores.
      - **Entidades sin uso**: activas y asignadas a comercios activos, sin solicitudes en 30 días; las 3 con más comercios.
      - **Solicitudes sin venta**: entidades con 100+ solicitudes y la peor conversión, contra los 30 días anteriores.
      - **Aprobadas sin desembolsar**: estado 20, de solicitudes de 30 días, con su monto pedido.
      - **Comercios que frenan**: los últimos 7 días contra el promedio de las 4 semanas anteriores (8+ por semana).
      - **Suben y bajan (Q)**: el trimestre contra el mismo tramo del anterior (10+ ventas antes).
      - **Primera venta e-commerce**: la primera venta de un comercio por una plataforma (WooCommerce, VTEX…). No cuenta
        «Desarrollo propio» (integraciones a la medida, como el QR de Corbeta) ni la tienda VTEX de pruebas de Creditop,
        que era la única venta por VTEX.
    - «Comercios y entidades en el tiempo», cada 6 h (~3 s): la **Carrera del año** (ventas acumuladas por semana de
      los 7 primeros) y **Un comercio o entidad en el tiempo**, que elige solo a tres: el comercio que más vende en el
      año, el que más cayó entre los diez primeros contra los mismos meses del año pasado y la entidad que más vende.
    - **Buen trabajo** no pide fuente: el hito redondo de las solicitudes del mes (de 5.000 en 5.000).
    - Medido al cargarlas: 73 de 195 comercios sin uso (16 dejaron de usar); 82 de 149 entidades sin uso; Bancolombia
      consumo 1.999 solicitudes → 11 ventas; 69 aprobadas sin desembolsar por $248 M.
  - **El grupo 3, la cartera CreditopX** (2026-11-27), con la fuente «La cartera CreditopX» (`server/portfolio.go`,
    cada 10 min, ~9 s, sin solicitudes de prueba). La clave: **la causación de cada noche deja una fila por crédito
    vigente** (`movement_type` NULL, de 00:30 a 00:37, ~9.760), así que la foto de cualquier día pasado (la mora del
    día 1 de cada mes, la del mismo día del mes pasado) se lee de ahí. La vista `VW_CtopX_Credits_Summary` del reporte
    de riesgo tarda más de 60 s en Redash y no se usa.
    - **Crédito pagado**: los créditos que pasaron a paz y salvo (estado 3) en el mes, contra el pasado al mismo día.
    - **Recaudo del mes**: el dinero recibido (registros Recibido, sin la cuota inicial), contra el mes pasado a la
      misma hora; «de clientes en mora» es lo que pagó interés de mora.
    - **Vencen hoy**: el próximo día con cuotas (caen en días fijos: hoy 27 no vence nada y mañana 28, 1.320), y del
      último que venció, cuántos pagaron a tiempo (al día siguiente no amanecieron en mora).
    - **Mora por días, hoy** (antes «al corte»): las franjas del reporte de riesgo y el % del saldo con +30 días.
    - **Clientes en mora, mes contra mes** (antes «corte contra corte»): hoy contra el mismo día del mes pasado, en
      número y en % de la cartera, que crece.
    - **Cartera al cierre**: la causación del día 1 y el % del saldo con +30 días en los últimos 7 cierres.
    - **Pagos sin aplicar**: transacciones de la pasarela aprobadas sin registro de pago (30 días, de más de 15 min).
    - **Vouchers que no llegaron**: de compra, los generados y no avisados (los que genera legacy-application no
      escriben `request_vouchers`, así que «sin fila» no es «no llegó»); de pago, los pagos de cartera sin voucher.
    - **Subsidio de intereses**: los pagos «SUBSIDIO INTERESES CREDITOP» del mes (hoy, $0).
    - **La noche de cartera**: si hoy hubo causación, cuántos créditos y de qué hora a qué hora; sin causación pasada
      la 01:30, alerta.
    - **Quedan por hacer, porque no están en la base**: *Ingresos del mes* y *Revenue por componente* (qué cuenta como
      ingreso hay que acordarlo con finanzas) y *Comisión por revisar*: `lenders_by_allieds.comission_percentage` está en
      0 en 116 parejas que desembolsaron $8.353 M en noviembre, así que no es la comisión.
    - Medido al cargarla: 9.760 créditos por $17.699 M, 2.642 en mora y 16,1 % del saldo con +30 días; el 16-nov
      vencían 3.268 cuotas y 976 pagaron a tiempo; recaudo de noviembre $1.384 M (+6 %); 306 a paz y salvo.
  - **El grupo 4** (2026-11-27, `server/group4.go`): de nueve, dos tienen fuente.
    - **Alerta de Sentinel** (antes «Alerta crítica»; **pendiente desde ese mismo día**: acoplaba Tempo a Sentinel y su
      fuente se sacó): leía lo que Sentinel marcaba como «Pide atención» en la
      originación. Lo lee de `bin/sentinel now --json` cada minuto (~0,6 s, lo que Sentinel guardó). Sin alertas, «TODO
      EN ORDEN» y cuántas señales vigila; con alertas, parpadea en rojo y las pasa de a una con su porqué.
    - **Primera compra en la app**: los créditos CreditopX que nacieron de canjear el código de la app (`is_app` en la
      fila CREACIÓN). Muestra el comercio más reciente con su primera compra por la app y las compras del mes. Medido:
      60 en total, la primera el 30-oct, 59 en noviembre, y la última primera fue la de Motai el 24-nov.
    - **Sin fuente** (lo que falta, en su `need`):
      - Uptime: Sentinel no mide uptime y sólo guarda episodios abiertos.
      - Proyectos: en Jira hay una sola épica en curso, así que hay que decidir qué mostrar.
      - Descargas de la app: no hay conector a las tiendas.
      - En vivo: `allieds.production_date` la tiene 1 de 407 comercios.
      - Bienvenida, cumpleaños y aniversario: RR. HH., y son datos personales.

**La pared sin navegador** (`tempo/wall/`, 2026-11-30, para la Raspberry Pi de los 12 paneles HUB75): `make tempo-wall`
dibuja la TV en la terminal con el mismo `panels.js`, y `node tempo/wall/render.mjs --out raw` saca los cuadros RGB
(73.728 bytes cada uno) para el puente que prende los LEDs, que está por hacer. Un panel nuevo no usa nada del navegador
(ni `window` ni `document`): si lo usa, la pared se cae. El hardware recomendado y el contrato: `tempo/wall/README.md`.
Por la red (ese día: «la Pi sólo recibe, como un televisor»): `make tempo-wall-serve` sirve los cuadros por TCP con sólo
lo que cambió, comprimido (`frames.mjs`; medido ~70 kbps contra 11.800 sin comprimir) y la Pi los recibe con
`receive.mjs`, que no sabe nada de Tempo. La pestaña **Raspberry** (`#/raspberry`) muestra esos cuadros como los armaría la
Pi: `make tempo` levanta la pared servida sola (`dev:wall`), que también los saca por HTTP (:5259, proxy `/wall`). Con
esa pestaña, el sidebar derecho muestra **el stream tal como llega** (`RaspberryStream.vue`; la conexión es una sola,
`src/wallStream.js`): el último mensaje como JSON, sus primeros bytes con la cabecera marcada y los últimos 80 mensajes
(hora, K o D, bytes, LEDs que cambiaron y CRC). Visto: con la TV quieta un D pesa ~100–200 bytes; en el fundido entre
canales cambian ~12.000 LEDs por cuadro y sube a ~2.400 bytes (~350 kbps) durante 1,2 s.
**El programa de la Pi** (`tempo/pi/`, 2026-11-30): un solo binario en C++ (`wall-pi`) que recibe, arma, comprueba y
prende los LEDs con `rpi-rgb-led-matrix`; en la Pi no va Node. `make tempo-pi` lo corre en la Mac contra la pared
servida (sale a la terminal) y `make tempo-pi-arm` lo compila como en la Pi, en Docker ARM con la librería real.
⚠ Un cambio del formato de `frames.mjs` se hace también en `tempo/pi/wall-pi.cc`: son dos receptores del mismo envío.
**La clave y el kit** (ese día): abierta a la red, la pared servida pide una clave (`make tempo-wall-token`, en
`tempo/.data/wall-token`; el receptor manda `TEMPO-WALL <clave>` al conectarse) y sin ella no escucha. Viaja en claro: es
una llave de paso, no cifrado. `tempo/pi/install.sh` deja `wall-pi` como servicio (`tempo-wall`) con su configuración
en `/etc/tempo-wall.conf`; probado en el contenedor ARM, no en una Pi.
**El espejo** (ese día: «la Pi conectada al servidor, y el PC como panel»): `wall-pi --mirror 8080` sirve por HTTP lo
que la Pi armó (`tempo/pi/mirror.h` y `mirror.html`, metida en el binario) y un navegador de la red lo dibuja como los 12
paneles, con las cuentas de la Pi abajo. `install.sh --no-panels` la deja sólo como receptor y espejo (la Zero W de prueba).
**El servidor de la pared en el playground** (ese día): `tools/tempo` en el playground compartido (rama `feat/tempo`), el
motor de Tempo en Go más un server de Node que sirve `/frames` con la sesión del playground. La Pi lo lee por HTTPS con un
token de servicio: `wall-pi --from https://tempo.playground.creditop.com/frames` (libcurl). **Desde la oficina, fuera de la VPN** (2026-12-01): el 8443 del balanceador con certificado de cliente (mTLS) y la ruta `/wall/frames`; `make tempo-wall-cert` y `tempo/pi/README.md` §«Desde la oficina». ⚠ Un cambio al motor o a los
paneles se hace acá y se copia allá: son dos copias (`tempo/server` → `core/`, `tempo/src/led` → `wall/led`).

## Canales, programas, parrilla, boletines, hitos e historias (el vocabulario de la tele)

**Los tres conceptos de la tele** (Miguel, 2026-11-28: «manejemos el concepto de la televisión: un programa, una
propaganda y una última hora, que es como cuando uno está viendo algo y de repente "última hora" y cambia»):
- **Canal** (programa): lo que se ve casi todo el tiempo; se mueve cuando entran solicitudes y ventas.
- **Propaganda**: entra un rato y se va; cuándo (cada cierto tiempo, o cuando pasa algo en los datos) está por decidir.
- **Última hora**: los hitos; cortan cualquier cosa cuando pasa algo grande. En la interfaz se dice «Última hora»; en el
  código sigue siendo `milestone`.

Decisión de Miguel (2026-11-28): «me gusta el concepto de canales de televisión; usá los conceptos en inglés y
clasificalos». La pantalla funciona como un canal de tele: un programa corre y, cuando pasa algo grande, entra la
«propaganda». Lo que estaba en español en el código pasó a inglés (sin alias: el código es de esta herramienta sola):

| en la pantalla | en el código | qué es | antes se llamaba |
|---|---|---|---|
| **Canal** | `channel` (`buildChannel`, `/api/channels`, `server/channels.go`) | lo que sale en la pantalla: un programa principal con su parrilla, sus boletines y sus hitos | mezcla (`mix`) |
| **Programa** | `program` (un panel que no es hito; `GENRES`) | lo que se ve mientras no pasa nada | fondo |
| **TV** | `tv` (`tvSlotAt`, `TV_MINUTES`; el canal `channel-tv`) | la programación FIJA por reloj: los programas se turnan, cada uno sus minutos, desde la medianoche | (nuevo, 2026-11-28) |
| **Parrilla** | `lineup` (`lineupIdleSec`, `lineupMinSec`) | los programas que se turnan con el principal cuando está quieto | canales, fondos que rotan (`rotation`) |
| **Boletín** | `bulletin` | un programa que sale a hora fija, cada tantos minutos | programado (`scheduled`) |
| **Última hora** (antes «hito») | `milestone` (`MILESTONE_DEFS`, `isMilestone`, `data.milestones`) | lo que corta cualquier programa cuando pasa algo grande | momento (`moment`), `hitos` |
| **Historia** | `stories` (`server/stories.go`) | lo que ya pasó, contado con su fecha | (nuevo) |

- **La TV** (Miguel, 2026-11-28: «como si cambiáramos de canal cada cierto tiempo, le damos un tiempo a cada canal, y en
  la línea de tiempo se ven secciones de color de lo que se está mostrando; ponelo en el sidebar derecho como TV; en vez
  de "en vivo", ponle canales»). Va arriba de todo en el sidebar izquierdo, en su propio grupo **TV** (Miguel, ese día: «la TV debe ir fuera de
  canales, al inicio: la que va a contener todo lo de abajo; quiero empezar poco a poco»; `#/panels/channel-tv`); debajo,
  **Canales** (antes «En vivo»), cada programa solo. Sus programas se turnan en orden, cada uno sus minutos, y la vuelta arranca a la
  medianoche (`tvSlotAt` en `src/led/panels.js`): a cualquier hora se sabe qué sale. Por eso, a diferencia de la
  parrilla (que cambia cuando no pasa nada), se puede dibujar: en la línea de tiempo, franjas a casi todo el alto de la barra, detrás de las
  montañitas, con un color por programa (`--tv-1…5`, de los colores de gráficos del tema) y su leyenda, que marca el que
  está saliendo; el mouse sobre la barra muestra el programa de ese momento. Al pasar de uno a otro con el reloj
  andando, el zapping de 0,7 s. Los hitos y los boletines la cortan igual que a cualquier canal.
  - **Sin zapping: un fundido** (Miguel, 2026-11-28: «quitar el ruido ese de cambio de canal; simplemente una
    transición del uno al otro»). Al cambiar de programa, la TV funde el que sale con el que entra en 1,2 s
    (`TV_FADE_MS`); un salto en la línea de tiempo cambia de una. La última hora corta igual (comprobado en simulación).
    Los minutos de un programa ahora pueden ser 1, 2, 3, 5, 10, 15, 30 o 60.
  - **La programación cargada** (Miguel, 2026-11-28: «sí, cárgala»; manda sobre lo de «dos programas» de abajo): los
    once canales en turnos cortos, una vuelta de 24 minutos: El marcador 3 · El estanque 3 · Hora por hora 2 · Las
    vitrinas 2 · La curva del día 2 · El latido 2 · Las ventanillas 2 · El pronóstico 2 · El mosaico 2 · Las últimas 2 ·
    La cinta 2. Guardada en `channels.json` y de fábrica (`defaultTV`). Con turnos así las franjas de la línea de tiempo
    no se distinguen en la semana (1 px ≈ 11 min). Cada programa tiene su color: una paleta armónica de doce
    (`--tv-1…12` en `src/style.css`: oklch con la misma claridad y saturación, el tono saltando de a 137,5° desde el
    verde de la marca, para que dos seguidos no se parezcan).
  - **Las propagandas entran en el cambio de canal** (Miguel, 2026-11-28: «hay propagandas que podrían activarse bajo
    un suceso: un acumulado y de repente, ¡pum!»; «sí, dale, y vas probando y cuadrando»). Al terminar el turno de un
    canal sale UNA propaganda de 12 s (con el mismo fundido) y después el canal siguiente; nunca corta un canal a la
    mitad, y la última hora le gana a todo. Cuál sale (`buildChannel`, constantes `AD_*` en `src/led/panels.js`):
    - **por suceso** (`State.promos`, `server/promos.go`, que recorre las ventas de hoy de la memoria, así que existe
      también en un día viejo): La venta del día (entra una más grande que todas las de hoy, desde la sexta), La carrera
      de hoy (cambia la entidad que va primera), Suben y bajan (una entidad o un comercio dobla su normal con 5+ ventas),
      La semana (cierra la mejor hora de la semana) y El mes día por día (hoy pasa al mejor día del mes). Espera al
      siguiente cambio de canal; vence a los 15 min, y un mismo panel descansa 20 min;
    - **por reloj**, si no hay suceso: una cada 6 cambios de canal (~13 min), turnándose: Historias, Ranking de
      entidades, Los preaprobados, Ranking de comercios, La cascada, La carrera del año, El mapa del día, El cielo.
    - Al abrir la TV no salen los sucesos viejos, y un salto en la línea de tiempo vacía la fila.
    - **Con qué se decidió** (simulado sobre los 28 días de `request-days/`, mediana por día): venta más grande 4,
      cambia el líder de entidades 2 (de comercios, 0), dobla su normal 4 entidades y 4 comercios, mejor hora de la
      semana y mejor día del mes 0 a 1. Descartados por demasiado frecuentes: cambia el orden de los cinco primeros (22)
      y la primera venta del día de cada uno (24 + 24). El sábado 28 hubo 16 sucesos hasta las 14:14.
    - Salieron del sidebar La pizarra (la cubre La carrera de hoy), Ticket promedio, Trayectoria y El trimestre.
    - El sidebar derecho, con la TV abierta, lista las propagandas (sólo lectura por ahora). Probado en simulación:
      el suceso sale en el primer cambio de canal, 12 s, y la de reloj cada 6 cambios. Falta verlo correr en pantalla.
    - **Segunda tanda** (ese día: «dale, continúa y ve agregando y descartando»; manda sobre las listas de arriba):
      tres sucesos más, con lo que ya traen otras fuentes y sólo para hoy: El mapa del día (cambia la ciudad que va
      primera, desde la décima venta: 0 a 2 al día en cinco días medidos, 3 el sábado 28), Los preaprobados (cada 100
      preaprobadas de CreditopX: 5 ese día) y Créditos pagados (el último crédito a paz y salvo que ve la fuente de
      cartera, cada 10 min). **Descartados:** el recaudo como suceso («pasa al mes pasado a la misma fecha» compara
      contra una base que se mueve todo el día: va por reloj) y En la cancha (salió del sidebar: no tiene suceso ni dice
      algo que no digan Las vitrinas y Las ventanillas). **Por reloj quedan:** Historias, Ranking de entidades, La
      cascada, Ranking de comercios, Recaudo del mes, La carrera del año, Crecimiento mes a mes y El cielo. Así toda
      propaganda del sidebar sale por una vía o la otra.
    - **El sidebar izquierdo refleja cómo entra cada cosa** (ese día: «volvé a reordenar el sidebar para mostrar lo que
      realmente encaja como canal, como propaganda o como momento, y lo vamos afinando»; manda sobre los grupos de
      «clase» de arriba): TV · **Canales** (los once, en el orden de la TV) · **Propagandas**, en dos grupos, «Cuando
      pasa algo» (las ocho por suceso, cada fila con su suceso escrito debajo) y «Por reloj» (las ocho) · **Última hora**
      (topes, récords, niveles) · Para mirar aparte · Pendientes. Los grupos de propagandas de `GENRES` (`ads-event`,
      `ads-clock`) repiten las listas `AD_EVENTS` y `AD_CLOCK`: al mover una, se mueve en los dos lugares.
    - **Tercera tanda** (ese día: «sigue mirando qué agregar y qué descartar, y qué métricas pueden activar la
      secuencia»), simulada antes sobre los 28 días guardados: **Volvió** (`comeback`, panel nuevo: vende una entidad o
      un comercio que no vendía hace 7 días o más; 1 + 1 al día; el 25-nov, cinco, de 14 a 26 días), **una ráfaga** (8
      ventas en 10 minutos, con 30 min de descanso: 3 al día, 6 el sábado 28; muestra El latido) y **hoy ya vendió lo de
      un día normal entero** (0 a 1; el 28 fue a las 16:31 con 217; muestra El pronóstico). Descartados: «pasa su día
      normal entero» por entidad o comercio (3 + 3 al día, repite a «dobla su normal»), la ráfaga de 5 en 5 minutos
      (5,5 al día, demasiado) y las centenas de ventas del día (ya lo dice El marcador). `Promo` lleva ahora `name` y
      `count`. Por suceso quedan once.
    - **La propaganda dice por qué salió** (2026-11-28, con Miguel fuera: «documentate de internet, tomá ideas y andá
      ajustando»). Una propaganda por suceso abre con una tarjeta de 3,5 s, «AHORA» y el texto del suceso en grande
      («ADDI LLEVA 7 VENTAS / EL DOBLE DE LO NORMAL», `whyCard` y `withWhy` en `src/led/panels.js`), y se funde con su
      panel, que dura sus 12 s. Los textos de `promos.go` usan el nombre corto (`short`: sin lo que va tras « - »).
    - **La racha** (idea de las guías de tableros de ventas: mostrar constancia, no sólo quién va primero, porque los
      primeros son siempre los mismos): `streak_days` (`streakDays` en `promos.go`) cuenta los días seguidos, hasta ayer,
      que cerraron sobre lo normal de su día de la semana (el promedio de ese día en las 4 semanas anteriores). El
      pronóstico la muestra abajo a la izquierda desde 2 días («RACHA 9 DIAS SOBRE LO NORMAL» el 28-nov, contando hoy).
    - **Lo que se leyó y no se aplicó:** no señalar a los de peor desempeño en una pantalla pública (acá los que bajan
      son comercios y entidades, no personas: Suben y bajan y las pastillas rojas se quedan, pero es para revisar si la
      pantalla la ven comercios) y horas de silencio para las celebraciones (la pantalla es de oficina).
    - **Pruebas guardadas:** `make tempo-test` corre `go test ./tempo/server` (con `TestPromosAt`: venta más grande,
      cambio de líder, ráfaga) y `node --test tempo/src/led/tv.test.mjs` (la TV sin navegador: turnos, suceso con su
      tarjeta, propaganda de reloj, sucesos viejos al abrir y la última hora que corta).
    - **Dos propagandas más, por reloj** (ese día: «los rangos de montos que más pide la gente; buscá otras que puedan
      encajar»), de `server/spread.go` (`metrics.amounts` y `metrics.speed`, de la memoria, así que viajan con la línea
      de tiempo) y dibujadas con `spreadCols` (seis columnas, una por panel físico): **Los montos** (`amounts`: las
      solicitudes de hoy por rango del monto pedido, con lo dorado de las ya vendidas) y **La velocidad** (`speed`: las
      ventas de hoy por cuánto pasó entre la solicitud y la venta, con la mediana). Las dos contra LO USUAL, la rayita
      blanca: el mismo reparto en los demás días que la memoria guarda (el último mes). Medido el 28-nov: lo más pedido
      es de 2 a 5 millones (34 %, usual 31 %) y de 5 a 10 (23 %, usual 20 %); la mediana de solicitud a venta fue 22
      minutos (usual 29), con el 47 % de las ventas entre 10 y 30 minutos (usual 36 %). «Las entidades que más
      preaprueban» ya es la segunda vista de Los preaprobados (cambia cada 15 s).
    - **El rango de tiempo de cada gráfica** (ese día: «buscá los rangos de tiempo para cada gráfica: las medidas
      diarias no dan indicadores valiosos»; manda sobre lo de «hoy» de arriba donde lo contradiga). Medido con los días
      guardados en disco, cuánto se mueve cada medida sólo por azar:

      | medida | por día | por 7 días |
      |---|---|---|
      | ventas de una entidad contra su normal | ±46 % | ±21 % |
      | ventas de un comercio contra su normal | ±50 % | ±23 % |
      | un rango de La velocidad contra lo usual | 5,5 puntos | 2,6 |
      | un rango de Los montos contra lo usual | 3,3 puntos | 2,6 |

      La mediana de solicitud a venta va de 21 a 42 minutos según el día. Lo que cambió:
      - **Las vitrinas y Las ventanillas:** la cifra sigue siendo la de hoy (es lo que se mueve en vivo), pero la pastilla
        es la TENDENCIA DE 7 DÍAS: los últimos 7 días cerrados contra el promedio de las 4 semanas anteriores
        (`tickers[].week` y `weekBase`, del ritmo); sin base de 7 ventas por semana, no hay pastilla. Antes salían cosas
        como ▲433 % con 2 ventas.
      - **Los montos y La velocidad:** los últimos 7 días con hoy, contra los ~25 días anteriores de la memoria.
      - **Se quedan por día**, porque son el día en vivo y el total alcanza: El marcador, El estanque, La curva del día,
        Hora por hora, El latido, El pronóstico, El mosaico y Las últimas (el total del día se aleja ±14 % de lo normal).
      - **También pasaron a 7 días, y se quedan** (ese día: «intentalo; si aporta lo dejamos y si no lo quitamos»):
        **Suben y bajan** (`metrics.moversWeek`: los últimos 7 días cerrados contra el promedio de las 4 semanas
        anteriores, de todas las entidades y comercios; el 28-nov, Addi +124 (435 contra 311) y CREDIMOVIL −31), **La
        cinta** (la pastilla de cada uno es su tendencia de 7 días; el total del día sigue contra lo normal) y **El mapa
        del día** (las ventas de hoy por ciudad, con la pastilla de 7 días contra las 3 semanas anteriores, que es lo que
        cubre la memoria: `extra.cities[].week` y `weekBase`). Sin el ritmo cargado, Suben y bajan cae a lo de hoy contra
        lo normal.
      - ⚠ Una «ciudad» de los datos se llama «TODAS LAS CIUDADES» (sucursales sin ciudad propia): sale tercera en El mapa.
      - **La cascada y Los preaprobados se quedan por día, pero muestran la TASA** (ese día: «continuá buscando mejores
        configuraciones»). Medido en prod con 28 días: la parte en que Ágil Data responde va de 36 a 45 % (mediana 40,8,
        ±2,1 puntos por día) y la tasa de preaprobación de CreditopX de 77 a 93 % (mediana 81,9, ±2,3 puntos): son
        estables, así que el día alcanza; lo que no decía nada era comparar el CONTEO, que sólo sigue al volumen. Ahora
        cada fila de La cascada dice qué parte de las que entran resolvió esa central y la pastilla va en puntos contra
        la parte usual (`deltaPts`: «▲5 PT»); Los preaprobados muestra la tasa (de las evaluadas, las preaprobadas; de
        las preaprobadas, las que compraron) con su pastilla en puntos. El 28-nov: 91 % de preaprobación, ▲13 puntos.
      - **Sucesos más exigentes**, simulados antes con los días guardados: la venta más grande cuenta desde la venta 21
        (antes la 6ª: de 4,5 a 2,5 al día) y «dobla su normal» pide 10 ventas (antes 5: de 8 a 3 al día; con 5 saltaba
        por azar). El 28-nov pasaron de 8 y 10 a 4 y 4.
      - El comodín «TODAS LAS CIUDADES» ya no cuenta como ciudad en El mapa del día.
    - **Por tipo de comercio** (Miguel, 2026-11-30: «gráficas por tipo de comercio»; la idea salió de leer el paquete
      de RevOps del equipo de growth, que deducía el sector por el nombre: acá sale de la base). Cada comercio tiene su
      industria (`allieds.allied_industry_id` → `allied_industries`; la trae la fuente de nombres, `Memory.industries`) y
      `server/industries.go` arma `metrics.industries` de la memoria: por industria, las ventas de los últimos 7 días
      cerrados, el promedio de las 3 semanas anteriores, y la conversión de las solicitudes que ENTRARON en esos 7 días
      (cohorte, no ventas de la semana) con la de las 3 semanas anteriores. Dos propagandas por reloj, `live: true`
      (miran semanas, no viajan con la línea de tiempo): **Las industrias** (`industries`: las seis que más venden, una
      por panel físico, con su pastilla) y **La conversión** (`industry-conversion`: las seis con más solicitudes, con la
      rayita de su conversión usual; usa `spreadCols`). Medido el 30-nov: Odontología 590 ventas (▲28 %), Hogar y
      Descanso 460 (▲95 %), Celulares 172 (▼30 %); convierten Hogar 27 %, Odontología 24 %, Retail 7 %, Movilidad 4 %.
      **Descartado:** el suceso «una industria se despega de su semana»: la semana cerrada sólo cambia a la medianoche,
      así que no hay un instante del día que disparar.
    - **Quién presta y La concentración** (2026-11-30, del diagnóstico de RevOps del equipo de growth: su palanca es
      CreditopX y su métrica de riesgo, la concentración en los comercios más grandes). Dos propagandas por reloj,
      `live: true`, de `metrics.lenderMix` y `metrics.concentration` (`sharesOf` en `server/industries.go`, de la
      memoria: los últimos 7 días cerrados contra las 3 semanas anteriores), dibujadas con `shareBar` (una barra partida):
      **Quién presta** (`lender-mix`: las ventas por riel de la entidad, que la fuente de nombres trae en
      `Memory.lenderKinds`: `response_type` 2 y 3 CreditopX, 4 delegada, el resto terceros) y **La concentración**
      (`concentration`: los cinco comercios que más venden y el resto, con «TOP 5» y su cambio en puntos). Medido el
      30-nov, igual que una consulta directa a la base: Entidades 1.027 ventas (63 %, ▲7 puntos), CreditopX 562 (35 %,
      ▼6 puntos), Delegada 39; los cinco primeros comercios suman 74 % (▲3 puntos): Sonría 32 % y Amoblando Pullman 25 %.
    - **Del paquete, lo que no se pudo o no se hizo:** los asesores activos y su productividad (`user_requests` no
      tiene una columna de asesor con los nombres que se buscaron; hay que ubicar dónde queda), los clientes que
      repiten (la memoria no guarda el cliente) y la rampa por cohorte de comercio (es un análisis, no una pantalla).
    - **Pendiente:** editar listas y tiempos desde el sidebar, y verlo correr un rato en pantalla.
  - **La interfaz de la TV, repasada** (Miguel, 2026-11-28: «mejorá la interfaz de Tempo donde veas partes de mejora»):
    - **La vuelta de la TV** (`.tv-cycle`, debajo de la línea de tiempo, en vez de la leyenda): una barra con un tramo
      por canal, tan ancho como su turno y de su color; el que está saliendo va encendido, una raya dice por dónde va, y
      debajo «Ahora X · sigue Y en 40 s · una vuelta son 24 min» (`tvCycle`).
    - Las franjas de la línea de tiempo sólo se dibujan si cada turno mide 3 px o más (con turnos de 2 minutos eran un
      borrón) y van recortadas a la pista (`.tl-tv-clip`): antes se salían por los dos lados.
    - En el sidebar derecho, cada canal de la TV muestra su nombre (el selector lo aplastaba a cero).
    - La descripción de la TV dice lo que hace hoy (canales, propagandas y última hora), no la lista de hitos.
    - La pestaña «Estanque · prueba» salió de la barra de arriba (la ruta `#/pond` sigue): lo cubre El estanque.
  - **Por ahora, sólo dos programas y los hitos** (Miguel, ese día: «el televisor por ahora sólo va a tener 2 canales, el
    marcador y el estanque; saca el resto, deja sólo los hitos; vamos paso a paso, que ya no sé cómo estamos armando
    todo»). La TV no lleva boletines (Suben y bajan) ni parrilla: ni cortan, ni salen en la barra, ni en el sidebar
    derecho, que con la TV abierta muestra sólo **TV** y **Hitos del canal**. Los demás canales los conservan.
  - **Los demás canales, también limpios** (Miguel, ese día: «limpia también los otros canales, quita La cinta y
    Cortina»). Ningún canal lleva boletines ni parrilla: un canal es un programa (o la TV) con los hitos encima. Salieron
    del sidebar derecho las secciones Boletines y Parrilla, y de la barra las rayitas de los boletines. Lo que queda en el
    grupo **Canales** es El marcador y El estanque; La cinta pasó a **Mercado** y Cortina (el eslogan, sin datos) salió del sidebar
    (`RETIRED_PROGRAMS` en `src/led/panels.js`; el código sigue). Lo de abajo sobre boletines y parrilla es historia: `buildChannel` todavía sabe correrlos si un canal
    los trae, y `channels.json` conserva los de antes, pero la interfaz ya no los manda.
  - Se arma en el sidebar derecho, sección **TV**: cada programa con sus minutos (1, 5, 10, 15, 30 o 60), sacar y
    «Sumar un programa…». Se guarda en el canal (`tv` en `channels.json`); de fábrica, El marcador y El estanque, 30 min
    cada uno.
  - Con la semana entera en la barra, 1 px son ~11 min: dos programas de 30 min se ven como rayitas que alternan.
  - Comprobado: a las 10:10 del jueves 26 sale El marcador (18 ventas) y a las 10:40 El estanque (22); a las 10:30 cambia
    con el zapping.
- **Los programas van por CLASE** (Miguel, 2026-11-28: «ordenemos de lo que podría ir durante mucho tiempo, los canales,
  a las propagandas; en canales, lo que uno podría ver todo el día, así sea animándolo»; `GENRES` en `src/led/panels.js`,
  cada grupo con su `kind`). El sidebar izquierdo va, de arriba abajo:
  - **TV**;
  - **Canales** (`channel`, se pueden ver todo el día porque se mueven cuando entran solicitudes y ventas; es lo que va
    a la TV): El marcador, El estanque, La curva del día, La cinta, La pizarra, Índice Creditop, El latido, La semana y
    La carrera de hoy, La cascada, El cielo y Los preaprobados. Cada uno se abre como canal, con la última hora encima;
  - **Propagandas** (`ad`, dicen una cosa en 10–20 s y cambian despacio): *Del día* (Suben y bajan, La venta del día,
    Ticket promedio, El mapa del día, En la cancha, El cierre del día, El mes día por día), *Del año y la historia*
    (los rankings, La carrera del año, Crecimiento mes a mes, Trayectoria, El trimestre, Historias) y *Buenas noticias de
    la cartera* (Créditos pagados, Recaudo del mes);
  - **Hitos** (por familia, abajo);
  - **Para mirar aparte** (`aside`, avisos internos y operación, para quien tiene que actuar; no van a la pantalla de la
    oficina): *Comercios y entidades* (dormidos, que frenan, sin venta, aprobadas sin desembolsar), *Operación*
    (vouchers, pagos sin aplicar, la noche de cartera) y *Cartera y mora*;
  - **Pendientes**.
  El Cierre del día quedó como propaganda porque repite lo de El marcador y El estanque. Un programa nuevo se suma a la
  lista de su grupo; si no está en ninguno, sale en «Sin clase».
- **El barrido de la tarde** (Miguel, 2026-11-28: «dejemos en canales lo que sí realmente valga la pena y otras cosas
  pueden ir en otros lugares; da más valor comparar contra el día hacia atrás y el mes anterior»). La vara de un canal:
  se mueve con CADA solicitud o venta y, si muestra una cifra, la compara contra lo normal. **Manda esta lista sobre las
  de arriba y abajo:**
  - **Canales (11):** El marcador, El estanque, La curva del día, La cinta, El latido y, hechos después del barrido con
    esa vara, **Hora por hora** (`hourly`: una barra por hora de hoy, verde o roja contra la rayita de lo normal de esa
    hora, que sale de restar `index.curve`; la hora en curso titila y se compara contra la parte de lo normal que ya
    debería llevar a ese minuto) y **Las últimas** (`latest-sales`: las últimas cinco ventas como un tablero de salidas,
    hora · comercio · entidad; la nueva entra arriba encendida y empuja a las demás).
    Y **El pronóstico** (`day-forecast`, el octavo): a cuánto cierra el día si sigue al ritmo que lleva = ventas de hoy
    × (cierre de un día normal ÷ lo normal a esta hora), con `index.curve`. La barra lleva lo vendido, lo que falta
    (rayado, corriendo) y la raya de un día normal; antes de 3 ventas normales dice que es temprano. Medido a las 14:25
    (reloj): lleva 149 contra 101 normales, un sábado normal cierra en 217 y el pronóstico da 319 (▲47 %).
    Y **Las vitrinas** (`storefronts`, el noveno): los doce comercios que más venden hoy, uno por cada panel físico
    (6 × 2, 64 × 32 LEDs cada uno, sin cabecera): nombre, ventas de hoy, pastilla contra su normal (si cabe al lado de
    la cifra) y un punto por solicitud de la última media hora. Una solicitud enciende el marco 5 s; una venta prende la
    vitrina en verde 10 s. Las solicitudes salen de los eventos, por nombre de comercio.
    Y **El mosaico** (`mosaic`, el décimo): un punto por cada solicitud de hoy, en el orden en que entró: gris la que
    entró, azul la que eligió entidad, dorada la que se vendió; los últimos laten. A la izquierda, las tres cifras del
    día con su pastilla contra lo normal. Sale de `metrics.mosaic` (una letra por solicitud, de la memoria), así que
    viaja con la línea de tiempo. «VENTAS» cuenta todas las de hoy, también las de solicitudes de días anteriores, que
    no tienen punto (a las 14:35 por reloj: 811 puntos, 131 dorados y 152 ventas).
    Y **Las ventanillas** (`counters`, el undécimo): Las vitrinas del lado de las entidades, las doce que más venden
    hoy, una por panel físico; los puntos son las solicitudes que la eligieron en la última media hora. Las dos usan
    `tileGrid(b, t, data, kind)`.
  - **El repaso de los canales** (Miguel, ese día: «mejorá los que existen, borrá los que no aporten, y si hace falta
    agregá el cómo se lee en su apartado para aprovechar el espacio del panel»):
    - **Cómo se lee, por canal:** un panel puede traer `read` (pares «qué se ve → qué significa», en
      `src/led/panels.js`) y la guía «Cómo se lee la pantalla» los muestra arriba, bajo «En <canal>», antes de lo común
      («En toda la pantalla»). Un canal muestra lo de su programa. **Una leyenda nueva va en `read`, no en el tablero.**
      La tienen El estanque, La curva del día, El latido, Hora por hora, Las últimas, El pronóstico, Las vitrinas, La
      cascada y Los preaprobados.
    - Las últimas pasó a dos columnas y diez ventas (la mitad del tablero estaba vacía); Hora por hora lleva la cifra
      sobre cada barra; El latido, su eje (−30 min … ahora); La curva del día, las horas de 3 en 3 y el número donde
      cierra un día normal.
    - Salieron del sidebar (`RETIRED_PROGRAMS`) El cierre del día e Índice Creditop: repetían lo de El marcador y El
      estanque. De los nueve canales no salió ninguno.
  - ⚠ Las horas «medido a las…» de las notas de esa tarde (13:40 a 14:55) son aproximadas: no se tomaron con `date`.
    A las 14:20 por reloj la última tanda de capturas ya estaba hecha.
  - **Pasaron a Propagandas, «Del día y la semana»:** La pizarra, La carrera de hoy y El cielo (los tres dicen «quién
    vende más hoy»), Índice Creditop (un número que El marcador ya da) y La semana (cambia una vez por hora).
  - **Propagandas, grupo nuevo «CreditopX y centrales»:** Los preaprobados y La cascada (se leen cada 5 minutos y
    al barrido todavía no se comparaban contra lo normal).
  - **Lo normal en La cascada, Los preaprobados y la hoja PREAPROB. del estanque** (Miguel, ese día: «sí, hazlo»):
    cada cifra lleva su pastilla contra lo normal a esta hora, sin rótulo como en los demás paneles. Sale de las mismas
    fuentes de 5 minutos, que repiten su cuenta sobre los días de `normalDays` hasta esta hora (`normalRanges` en
    `normal.go`; `Preapproved.Normal`, `Centrals.ChainNormal`); necesita el ritmo cargado, así que recién reiniciado
    tarda una pasada. Las fuentes pasaron a ~4 s (centrales) y ~5,4 s (preaprobados). Medido a las 14:55 con 8 sábados:
    preaprobadas 442 contra 361 normales (▲22 %), compraron 41 contra 34 (▲19 %); Ágil Data resolvió 232 contra 172
    (▲35 %), Mareigua 105 contra 87 (▲21 %), TusDatos 205 contra 202 (▲2 %).
  - **Pendiente:** pasar a última hora lo que es un instante (una venta del día nueva).
- **Los canales nuevos** (Miguel, 2026-11-28: «trabajemos en canales, lo que se va a mostrar casi todo el tiempo;
  gráficas de cosas que no cambian mucho, porque la demanda no es tan alta»). Cada uno vive aunque no llegue nada y
  cambia de verdad cuando entra algo:
  - **El latido** (`heartbeat`): el monitor de un hospital con los últimos 30 minutos (con el retraso de 2 min de El
    estanque): cada solicitud, un latido chico; cada venta, un pico grande con su moneda. La grilla corre con el tiempo y
    un barrido de luz cruza la pantalla cada 4 s. Medido ese día a las 13:30: 57 solicitudes y 21 ventas en la ventana.
  - **La semana** (`week-heat`): las ventas de cada hora de los últimos 7 días, una fila por día (hoy abajo), en verde
    según cuánto; la hora en curso titila y a la derecha va el total del día. Sin cabecera: las 7 filas necesitan las 64
    de alto. Sale de `metrics.week` (los días pasados del ritmo, hoy de la memoria), así que viaja con la línea de tiempo.
  - **La carrera de hoy** (`race-today`): las cinco entidades que más venden hoy, cada una corriendo en su carril; la
    meta es la que va primera (con corona), así que un adelantamiento se ve. Cada 15 s, los cinco comercios.
  - **La cascada** (`cascade`): cómo se valida hoy a las personas que entran, como una **cadena de respaldo** (Miguel,
    ese día: «si pasa por Ágil Data no cae en Mareigua ni en TusDatos; si Ágil Data no devuelve datos, toma Mareigua, y
    así»; knowledge: origination-paths, identity-name-validation). Primero Ágil Data; si no trae datos, Mareigua; si
    tampoco resuelve (o los nombres no coinciden), TusDatos. Cada fila empieza donde la de arriba dejó de resolver: verde
    lo que resolvió, azul lo que baja a la siguiente (con el agua cayendo), y abajo las personas sin consulta hoy
    (reusaron un dato de menos de un mes o no llegaron a los datos). Experian va aparte, en la cabecera: lo decide la
    sucursal.
    - La primera versión sumaba CONSULTAS por central (Experian quedaba por encima de Mareigua): no servía, porque una
      persona no pasa por todas.
    - De dónde sale (`server/centrals.go`, fuente «centrals», cada 5 min): por cada persona con una solicitud hoy, su
      camino por `risk_central_user_data` (A Ágil Data respondió, a sin datos, M Mareigua, T TusDatos, «-» sin
      consulta). Ágil Data «respondió» es `additional_info.codRespuesta = '01'` (con respuesta); 99, 16 y 19 vuelven
      vacías. El contenido (`data`) va cifrado con la llave de la app: no se lee. Mareigua y TusDatos no guardan un
      código parecido, así que «resolvió» es «no bajó a la siguiente».
    - Medido el 2026-11-28 a las 14:40: entran 691; Ágil Data resolvió 228 y bajaron 304; Mareigua resolvió 102 y
      bajaron 199; TusDatos 203 (199 + 4 de Ágil Data con nombres que no coinciden); 158 sin consulta hoy
      (228 + 102 + 203 + 158 = 691). Experian, 526 consultas aparte.
  - **El cielo** (`sky`): las ocho entidades que más venden hoy como estrellas (más ventas, más grande; la primera en
    amarillo), con su nombre corto y sus ventas; cada 20 s, los ocho comercios. Cuando entra una venta (con el retraso
    de 2 min de El estanque), una estrella fugaz cruza hasta la de esa entidad y la enciende unos segundos. El cielo de
    fondo titila siempre.
  - **Los preaprobados** (`preapproved`; Miguel, ese día: «canales sobre CreditopX: cuántos preaprobados se generaron,
    aunque nunca lleguen a un cierre»). Cada punto es una persona que el motor de cupo evaluó hoy para una entidad
    CreditopX (consumo y rotativo, `response_type` 2 y 3), en el orden en que llegó: verde preaprobada (le salió un
    perfil), rojo sin perfil, dorado y titilando la preaprobada que compró. El punto toma el tamaño más grande con el que
    entran todos, así el tablero se ve lleno a cualquier hora. Cada 15 s, por entidad: evaluadas, preaprobadas y
    compraron. Sale de la fuente «preapproved» (`server/creditopx_preapproved.go`, cada 5 min, tres consultas de ~2 s):
    `users_category_log` (una fila por evaluación; con perfil = `lender_users_category_id > 0`) y las ventas de hoy de
    esas entidades. El monto de la fila es la bolsa del perfil, no el cupo de la persona: no se usa. `live: true`.
    Medido el 2026-11-28 a las 14:00: 461 personas, 419 preaprobadas, 39 compraron; Mediarte X Tunja evaluó 208 y
    preaprobó 197 sin ventas todavía; CrediPullman, 159 · 112 · 10.
  - *(Retirado ese mismo día: lo cubre El estanque con su hoja de preaprobadas; `RETIRED_PROGRAMS`, el código sigue.)*
    **El embudo de CreditopX** (`cx-funnel`; Miguel, ese día: «haz el embudo de CreditopX»): de izquierda a derecha,
    las personas con una solicitud hoy, las que el motor evaluó para una entidad CreditopX, las preaprobadas, las que
    eligieron una entidad CreditopX en una solicitud de hoy y las que compraron, con el porcentaje sobre las que
    entraron. El embudo se angosta (raíz, para que las etapas chicas se vean) y las personas corren por adentro; las que
    no siguen caen por el borde. Misma fuente que Los preaprobados, más una consulta (`entered`, `chose`). Medido a las
    14:25: 660 · 465 (70 %) · 421 (64 %) · 56 (8 %) · 39 (6 %): la caída grande es de preaprobada a elegir CreditopX.
    «Compraron» cuenta las ventas de hoy aunque la solicitud sea de antes.
  - **El estanque, con cuatro hojas** (Miguel, ese día: «el embudo puede encajar con el de los sapitos: se le agregan
    más hojitas»): ENTRAN · PREAPROB. · ENTIDAD · VENTA. Cada sapito sigue siendo un evento real a su hora, con el
    retraso de 2 min: una solicitud corre a ENTRAN y, si eligió entidad, salta derecho a ENTIDAD por encima de
    PREAPROB.; una preaprobación de CreditopX aparece en ENTRAN y salta a PREAPROB.; una venta va de ENTIDAD a VENTA. La
    hora de cada preaprobación viene de la fuente «preapproved-times» (cada minuto, ~1,1 s): la primera fila con perfil
    de cada persona hoy en `users_category_log`, que guarda hora de Bogotá como las solicitudes (comprobado: la 482362
    pidió a las 13:54 y la evaluó a las 13:59). La hoja de PREAPROB. no lleva comparación (no hay un normal todavía) y
    sólo vale el día que trae la fuente. No es un embudo estricto: PREAPROB. cuenta CreditopX y ENTIDAD cualquier
    entidad (a las 14:05, 421 y 353).
  - **El mapa no se pudo**: ni las sucursales (`allied_branches`, 0 de 2.619) ni `allied_locations` (0 de 490) tienen
    latitud y longitud en prod (medido el 2026-11-28). Para dibujar dónde se vende habría que cargar las coordenadas.
- **Los hitos van por FAMILIA** (`MILESTONE_GROUPS`), con la regla para nombrar uno nuevo: un **Tope** es una cifra
  redonda de toda la historia (de ventas, clientes, plata colocada, comercios, ciudades, la app, un comercio, una
  entidad); un **Récord** supera al mejor de antes (del día, del mes en ventas, en plata y en solicitudes, de un
  comercio); un **Nivel** es el ritmo que sube de escalón (ventas al día, comercios activos, entidades activas). Las
  marcas de la línea de tiempo llevan el mismo nombre que su hito.
- **El canal guardado** pasó de `tempo/.data/mixes.json` a `channels.json`: al arrancar sin `channels.json`, el servidor
  convierte el viejo una vez (`base`→`program`, `moments`→`milestones`, `scheduled`→`bulletins`, `rotation`→`lineup`).
  El `mixes.json` queda ahí, sin uso.
- **Historias** (`stories`, en la parrilla de fábrica): el servidor arma desde las marcas de la línea de tiempo tres
  listas para el momento que se muestra (`State.stories`, `server/stories.go`), sin consultas nuevas:
  - **Así va el año** (`year`): los hitos del año, en orden. El 2026-11-28: 30, de «Sistecrédito llegó a 15.000 ventas»
    (14-ene) a «Llegamos a 125.000 ventas» (16-nov).
  - **Hace un año** (`ago`): lo de ±7 días alrededor de ese día un año antes (o el más cercano en ±30). Ese día: 7,
    del mes récord de noviembre de 2025 a «Mes récord en plata: $13.296 M».
  - **Así empezó** (`origin`): «Arranca Creditop» (agosto de 2023) y el primer tope o nivel de cada clase. Los récords
    de los primeros meses («2 ventas en un día») no cuentan.
  Van los hitos de la compañía; de un comercio o una entidad, sólo llegar a 10.000 ventas o más. El panel cuenta una
  cada 8 s (rótulo «ASÍ VA 2026 · ENERO», la frase en grande y la fecha con «3/46»); la que toca sale del reloj de
  verdad, así que cada vez que la parrilla vuelve a Historias sigue con la siguiente.
- `make tablero-naming` vigila Tempo desde el 2026-11-28 (lo que quedaba en español —`hito`, `mora`, `mes`, `sapito`,
  `hoy`, `fondo`, `proy`— se renombró; las palabras inglesas que el diccionario no trae están en
  `tablero/tools/naming-allow.txt`).

### Contra qué se compara: «lo normal», por defecto y sin rotular (2026-11-28)

**La regla:** toda comparación de los paneles es contra LO NORMAL: el promedio del **mismo día de la semana en el mes
en curso y el anterior** (antes de hoy), hasta esa misma hora. Es la de por defecto y **no se rotula**. Sólo se rotula lo
que mide otra cosa: «SAB PASADO» en El marcador, el récord a esta hora, y «VS AYER» si el ritmo todavía no cargó.

Cómo se llegó (Miguel, ese día): primero «en vez de compararnos con ayer, ¿con el mejor día de la historia, con el mismo
día de la semana pasada a la misma hora, o con el mismo día del mes anterior?», y después «que por defecto sea el promedio
de los días del mes actual y el anterior, para no especificarlo todo el tiempo, y que sí se muestre lo que es una medición
diferente». Medido en prod con las ventas de cada día (179 días desde junio; 150 desde julio para las bases de dos meses),
cuánto se aleja un día normal de su comparación:

| contra | diferencia típica |
|---|---|
| el mismo día del mes pasado | ±34 % |
| todos los días del mes actual y el anterior | ±24 %, y **todos los domingos salían −57 %** (el domingo vende un tercio) |
| ayer | ±23 % (y los lunes salían +150 % contra el domingo) |
| el mismo día de la semana pasada | ±18 % |
| **el mismo día de la semana en el mes actual y el anterior** | **±14 %** (los domingos, +6 %) |
| el mismo día de la semana de las 4 semanas anteriores | ±14 % |

El mejor día (913 ventas, el 31-oct-2025) lo dejaría en rojo casi siempre, y como dato chico al lado de «20 ventas a
las 9:42» tampoco decía nada (Miguel: «¿récord 913 es a esa hora?»). Quedó **el récord A ESTA HORA**: lo máximo que llevó
cualquier día de toda la historia (desde agosto de 2023, cualquier día de la semana), antes de hoy, a esta misma hora.
En pantalla dice sólo «RÉCORD 96» (Miguel: «mejor que diga sólo récord y que exista una documentación para entender,
para aprovechar el espacio: esto lo vamos a ver todo el tiempo»); si hoy ya lo pasó, «RÉCORD!» en amarillo. El mejor día
entero es un hito («Récord del día») o una historia, no una referencia para el marcador.

**«Cómo se lee la pantalla»** (debajo de la descripción del panel, se abre y cierra, se recuerda por navegador): la
guía de las convenciones que la pantalla no escribe, para no gastar espacio en el tablero: el porcentaje y las pastillas
son contra lo normal; la rayita blanca y la línea punteada, dónde va lo normal; RÉCORD, el de toda la historia a esta
hora; SAB PASADO, NUEVO, VS AYER, los colores, y canal, parrilla, boletín, hito e historia. **Una convención nueva de la
pantalla se agrega ahí**, no como texto en el tablero.

- **De dónde sale** (`server/normal.go`): del RITMO, que se trae cada hora (`loadPace`, `paceDays` = 95): las ventas y
  las solicitudes de cada día de 15 en 15 minutos, también por entidad y comercio (`PaceDetail`, tres consultas). No
  depende de la memoria (32 días: no alcanza para dos meses) y existe también para un día viejo de la línea de tiempo
  (`day_memory.go` trae 62 días de ritmo). `normalDays` elige los días (un día sin ventas cuenta con cero) y `upToNow`
  cuenta hasta el minuto exacto dentro del tramo en curso. El 28-nov-2026 (sábado) son los 8 sábados de octubre y
  noviembre (`TestNormalDays`).
- **Lo que queda en el estado:** `requests_normal`, `requests_lender_normal`, `sales_normal`, `tickers[].normal` (cada
  entidad y comercio), `*_last_week`, `normal_days` (cuántos días; 0 = el ritmo no cargó y los paneles comparan contra
  ayer, con «VS AYER») e `index` (el Índice Creditop, con la misma base, y `index.curve`: lo normal acumulado del día entero).
- **Cada panel:**
  - **El marcador:** el porcentaje grande contra lo normal, una rayita blanca donde va lo normal sobre la barra de hoy,
    abajo «SAB PASADO» (el mismo día de la semana pasada a esa hora) y «RÉCORD» al lado del monto
    (`metrics.recordAtHour`, `loadRecordCurve` en `normal.go`): MINUTO A MINUTO, de la base, porque hay tandas de
    desembolsos (el 9-feb-2026, ~30 ventas a las 9:46 y 33 a las 9:59) y repartir parejo un tramo de 15 minutos daba
    83,5 donde eran 89. Una consulta cada 6 horas (~1,8 s, ~1.200 filas) trae para cada minuto el día que más llevaba
    acumulado; el máximo corrido da la curva del día entero. Vale para hoy; en un momento del pasado no se muestra.
    Medido el sábado 28 a las 9:51: 96, del lunes 9-feb-2026, igual que contar en la base (`TestRecordAtHour`).
  - **El estanque:** la variación de cada cifra (entran, entidad, venta) al lado del rótulo.
  - **La cinta:** la pastilla de cada entidad y comercio contra su normal («NUEVO»: no suele vender a esta hora) y el total.
  - **Suben y bajan:** ordena por diferencia contra lo normal de cada uno; entran también los que suelen vender a esa hora
    y hoy no llevan nada (`moversOf` con `normal`; `base` dice contra qué se comparó). Menos de media venta no cuenta, y
    las diferencias chicas van con un decimal («−0,5»).
  - **La pizarra:** la rayita de cada barra y la pastilla contra lo normal de cada entidad o comercio.
  - **La curva del día:** detrás, punteada, la curva de lo normal para el día entero (`index.curve`).
- ⚠ «Con entidad» de los días anteriores cuenta las que eligieron entidad después de esa hora también (el dato es el de
  hoy): esa base sale un poco alta. Casi todas eligen en minutos.
- Medido el sábado 28 a las 9:39: ventas 19 contra 10,5 normales (+81 %; el sábado pasado, 10), entran 168 contra 125
  (+34 %).

Lo de abajo es la historia de cómo se armó, con los nombres de ese momento (mezcla = canal, fondo = programa, momento =
hito, programado = boletín).

## Fondos, momentos y mezclas (2026-11-27)

Pedido de Miguel: «debe haber dos cosas: fondos de pantalla que no cambian, como las solicitudes en vivo o el reloj, y
los momentáneos, como los topes cuando se cumple una meta; así podemos cambiar los fijos y agregarles los momentáneos».

- **Fondo:** un panel que la pantalla puede mostrar siempre. Son los del sidebar izquierdo bajo **Fondos**, por tramo de
  tiempo.
- **Momento:** un panel que aparece un rato cuando pasa algo y se va. Lleva `moment` en `src/led/panels.js`
  (`MILESTONE_DEFS`: qué evento lo dispara, cuántos segundos dura y cómo se dibuja ese evento); suelto, muestra el último.
  Están bajo **Momentos**:
  - primera venta de un comercio y de una entidad (12 s);
  - primera venta por e-commerce (12 s);
  - primera compra en la app (12 s; desde el 2026-11-27 viaja con la línea de tiempo, de los hitos);
  - topes del total de ventas (15 s, con confeti);
  - topes de cada comercio (12 s).
  - **récord de ventas en un día** (15 s, la fiesta en rojo; desde el 2026-11-27, Miguel: «el récord desde el origen,
    cuando un día tenga el día con más ventas»; `server/records.go`): un día es récord cuando vende más que cualquier día
    anterior desde el origen (desde el segundo mes). El momento es el exacto en que se rompió: la venta número «récord
    anterior + 1» de ese día (~1,4 s por récord, una vez; se guardan). Hoy se mira en la memoria, así que un récord de hoy
    se ve en cuanto pasa. El mensaje dice cuál superó («supera las 891 del 30 oct 2025»). Medido: 29 récords desde el
    origen; el último, el 31-oct-2025 a las 20:57, cuando la venta 892 superó las 891 del día anterior (ese día cerró en
    913). Las marcas de récord también pasaron a ese momento (antes caían a las 23:59);
  - **De fondo a momento** (Miguel, 2026-11-27: «ve mirando qué encaja mejor como momentos para sacarlos de fondos;
    solicitudes o ventas sí son fondos, es lo que más cambia en el día»). La vara: un momento es algo que PASA en un
    instante y se festeja; un fondo es algo que ESTÁ y cambia de a poco. De los 34 fondos, dos hablaban de un instante y
    pasaron a momento (`server/request_milestones.go`), con su diseño de antes:
    - **Topes de solicitudes del mes** (antes «Buen trabajo», 12 s): de 1.000 en 1.000 hasta 10.000 y después de 5.000 en
      5.000, en la hora de la solicitud número N del mes. Una consulta los trae todos (~4 s). En vivo dice «VAMOLA!!!»;
      en el pasado, cuándo fue.
    - **Récord de solicitudes en un mes** (antes «Récord», 15 s): el mes que pasa al mejor mes anterior, en la hora de la
      solicitud que lo superó, con el récord que superó. Se busca una vez por récord y se guarda.
    - Medido: noviembre llegó a 30.000 el 25 a las 12:12. El último récord es octubre de 2026 (35.140, sobre las 32.405
      de abril). Noviembre va en 33.186.
    - Van en el grupo «Solicitudes» del sidebar derecho.
    - **Récord de ventas en un mes** (15 s, el mismo diseño): el gemelo del de solicitudes, con `disbursed_at`
      (`loadMonthRecords(a, col)`). El último fue noviembre de 2025 (11.377 ventas): hoy no salta seguido, pero la barra
      marca cada vez que se rompió. Va en «Todas las ventas».
    - Comprobado en prod: el récord de solicitudes de octubre se rompió el 29-oct-2026 a las 16:07:56 (la solicitud
      32.406), igual que en la base; hay 15 récords de mes y 386 topes de solicitudes desde el origen.
    - La primera pasada de la fuente después de reiniciar tarda ~2 min (busca cada récord una vez, en memoria);
      después, ~10 s.
    - **Dos más que no eran paneles** (`server/city_collect.go`):
      - **Primera venta en una ciudad** (12 s, tarjeta rosada; grupo «Ciudades»): la primera venta hecha en una sucursal
        de esa ciudad, con el comercio que la hizo (~2 s, todas las ciudades). Medido: 104 ciudades con ventas; llegan
        casi cada mes (Chiriguaná el 23-nov, Toro el 31-oct, Ovejas el 29-oct).
      - **Topes de recaudo del mes** (15 s, fiesta azul; grupo «Cartera»): el dinero recibido en cuotas en el mes (como
        el panel «Recaudo del mes») llega a $500 M, $1.000 M, $1.500 M…, en el momento del pago que lo pasó (~1,4 s).
        Medido: el recaudo pasó los $1.000 M por primera vez en julio de 2026; octubre llegó a $1.500 M el 29 a las
        18:48; noviembre pasó los $1.000 M el 18 a las 10:00.
    - **Los gemelos de las ventas** (`server/sales_month.go`, grupo «Todas las ventas»):
      - **Topes de ventas del mes** (15 s, fiesta naranja): 500 y después cada 1.000 ventas en el mes, en la venta número
        N (~4 s). Medido: noviembre llegó a 4.000 el 23 a las 19:22.
      - **Topes de monto vendido del mes** (15 s, fiesta violeta): cada $5.000 M vendidos en el mes. Se venden unos
        $13.000 M por mes (octubre de 2026, $15.581 M).
      - El récord de solicitudes en un día NO entró: son las 3.597 del 10-abr-2026, un pico raro de tres días, así que
        casi nunca saltaría.
      - El récord de la venta más grande de la historia no entró: la consulta no terminó en Redash en 60 s, y el último
        récord es de abril de 2025 ($79,8 M), así que casi nunca saltaría.
    - **De quién vende con quién** (`server/alliances.go`; Miguel, 2026-11-27, la tercera vuelta de «sigue mirando
      cuáles más encajan como momentos»). Una consulta de ~1,5 s cada uno, todos desde el origen:
      - **Topes de cada entidad** (12 s, fiesta celeste; grupo «Entidades»): como los de un comercio, a 100, 500, 1.000,
        2.500, 5.000, 10.000 y después cada 5.000 ventas en su historia. Medido: 90 desde el origen, 3 o 4 por mes; el
        último, Credi Free llegó a 500 el 24-nov a las 19:37.
      - **Mes récord de un comercio** (12 s, tarjeta naranja con el trofeo; grupo «Comercios»): un comercio vende en el
        mes más que en cualquier mes anterior suyo, si ese mejor mes ya pasaba las 50 ventas (si no, salta cada comercio
        chico). El momento es la venta «récord anterior + 1» de ese mes. Arriba va cuándo; abajo, «89 VENTAS EN
        NOVIEMBRE · SU RECORD ERA 88». Medido: entre 2 y 5 por mes en 2026; Motai pasó sus 88 de enero el 27-nov a
        las 17:28.
      - **Nueva alianza** (12 s, tarjeta celeste con la mano; grupo «Entidades»): la primera venta de una entidad en un
        comercio, cuando ni el comercio ni la entidad son nuevos (esas ya tienen su momento). Medido: 249 desde el
        origen, 7 en noviembre; la última, BodyBrite con Welli el 25-nov a las 14:57.
      - «Meta cumplida» sería un momento natural, pero hoy no salta: la meta se carga a mano (`/api/goal`) y no hay
        ninguna cargada.
    - **Lo que se miró y sigue como fondo**, porque muestra un estado y no hay un instante que festejar:
      - «La venta más grande»: cambia muchas veces en un mes.
      - La mora, el recaudo, los tops, la carrera, el índice y los paneles de atención.
      - Quedan para pensar, porque son alertas más que festejos: «Pagos sin aplicar», «Vouchers que no llegaron» y «La
        noche de cartera» cuando no corre.
  - **topes de créditos pagados del mes** (15 s, la fiesta en verde menta; desde el 2026-11-27, Miguel: «los créditos
    pagados deberían ser momentos y verse como hitos: 100 créditos pagados este mes»; `server/paid_off.go`). Un crédito
    CreditopX que pasa a paz y salvo (estado 3) cuenta en el mes en que pasó, como en el panel «Crédito pagado». Los topes
    son 50, 100, 200, 300 y después cada 100, mes por mes, en el momento del crédito que lo alcanzó; una consulta los trae
    todos (~1,5 s). Medido: el primer mes con 100 fue diciembre de 2025 (107); octubre de 2026 llegó a 341 y noviembre
    va en 317. Va en el grupo «Cartera» del sidebar derecho y su marca es una ★ verde. «Crédito pagado» (la cifra del
    mes) salió de Mezclas y pasó a «Por meses»;
  - topes de la app (15 s, con confeti; desde el 2026-11-27): cuando el total de compras desde la app llega a 100, 500,
    1.000, 5.000, 10.000 y después cada 10.000 (`loadAppMilestones`). Medido ese día: 60 compras, así que el primero
    todavía no llega; el panel dice cuántas van y cuántas faltan para las 100.
- **El tramo «En vivo» se llama Mezclas** (Miguel, 2026-11-27, después: «cuando hablaba de mezclas es lo que tenés en
  vivo: cambiale el nombre y quitá Mezclas»). Sólo esos fondos (Solicitudes en vivo, Ventas de hoy —sumada ese día—, Ticker, Crédito pagado, Marca) se
  abren como mezcla, con los momentos encima; los demás tramos vuelven a ser paneles sueltos. La sección «Mezclas» de
  arriba y su lista «Encima de cada fondo» se quitaron; Momentos lista todos, y cuáles van encima se marca en el
  sidebar derecho. Lo de abajo es el paso anterior:
- **Sólo hitos** (Miguel, 2026-11-28: «que lo que se muestre sea realmente algo que celebrar, como que pasó de vender
  aprox 100 al día a 500 al día; valida y quita los que realmente no sean hitos»). Medido en prod ese día: la línea de
  tiempo marcaba ~18 cosas por semana (1.624 desde el origen) y casi todo era el día a día. Quedan 173, ~1,2 por semana
  en los últimos 90 días. El criterio vive en `server/levels.go` (`isMilestone`) y vale para las marcas y para los hitos que
  cortan las mezclas:
  - **Quedan:** los topes del total de ventas (cada 25.000), el **nivel nuevo de ventas al día** (abajo), los récords
    de un día y de un mes (ventas y solicitudes), los topes de la app, los topes de un comercio o una entidad **desde
    1.000 ventas** y el mes récord de un comercio que ya vendía **300 o más** en su mejor mes.
  - **Salen** (de la línea de tiempo, las mezclas y los sidebars; los paneles siguen en el código, en
    `RETIRED_MILESTONES`): primera venta de un comercio, de una entidad, en una ciudad, en la app y por e-commerce; las
    alianzas nuevas; y los topes de cada mes (solicitudes, ventas, monto, pagados, recaudo), que vuelven todos los meses
    y ya los cubre el récord del mes. Desde el 2026-11-28 tampoco se consultan (`unlessRetired` en `milestones.go`: eran
    ~7 s de Redash cada 10 min); para volver a una clase, se la saca de `notMilestoneKinds`.
  - **El nivel nuevo de ventas al día** (`daily_level`, panel `daily-level`): el promedio de los últimos 7 días pasa por
    primera vez 10, 25, 50, 100, 150, 200, 300, 400, 500, 750, 1.000… El momento es la venta que lo hizo pasar.
    Medido: 9 desde el origen; 100 el 28-nov-2024, 150 el 25-ago-2025, 200 el 27-sep-2025, y 300, 400 y 500 entre el
    29 y el 31-oct-2025. Hoy el promedio va en ~213. Prioridad alta, 15 s.
- **Los récords, por escalones** (Miguel, 2026-11-28: «felicitar cuando algo realmente superó un tope, escalonados, no por
  cada nuevo crédito»; venía de ver «CREDIMOVIL: 635 ventas en octubre, su récord era 634»). Un récord (el del día, el
  mes en ventas, en solicitudes y en plata, el mes de un comercio) cuenta sólo cuando llega por PRIMERA VEZ a un escalón
  de `recordLadder` (`levels.go`: 10, 25, 50, 100, 150, 200, 250, 300, 400, 500, 750, 1.000, 1.500, 2.000, 2.500, 3.000,
  4.000, 5.000, 7.500, 10.000…) que el mejor de antes no había alcanzado. El momento es la venta o la solicitud que llegó
  al escalón, y se dice así: «Primer día con 500 ventas (cerró en 697 · el mejor era 410)», «Primer mes con 30.000
  solicitudes», «Seven seven: primer mes con 2.000 ventas». El mes de un comercio, desde el escalón 300.
  - El récord de El marcador sigue saliendo de todos los días récord (`Board.RecordDays`, no de los escalones).
  - Medido en prod ese día: de 221 marcas a 165 (en los últimos 90 días, de 20 a 14). El día récord, de 29 a 10; el mes
    de un comercio, de 19 a 7 (los tres de CREDIMOVIL de 2026 salen: 512, 603 y 635 no cruzan escalón); el mes en
    ventas, de 18 a 10; en solicitudes, de 15 a 9; en plata, de 15 a 4. Los topes y los niveles ya eran escalonados.
  - El 29-oct-2025 llegó a 500 ventas a las 18:29 y cerró en 697; el 30-oct, a 750 a las 19:12 y cerró en 891; el 31-oct
    (913) fue récord del día pero no cruzó escalón (`TestLadderStep`).
- **Más hitos: el crecimiento** (Miguel, 2026-11-28: «sigue buscando más hitos que valga la pena celebrar»). Siete
  clases nuevas, en `server/reach.go`, con el mismo criterio (pasan una vez en la historia y dicen que Creditop creció).
  Medidas en prod ese día; cada una es una consulta de ~3 s por pasada y el momento es la venta que lo hizo pasar:
  - **Clientes** (`client-milestones`): la persona número 1.000, 5.000, 10.000, 25.000 y cada 25.000 con su primer
    crédito. 100.000 el 21-ago-2026; hoy ~116.000.
  - **Plata colocada** (`amount-milestones`): el total desembolsado pasa $1.000 M, $5.000 M, $10.000 M, $25.000 M y
    cada $50.000 M. $300.000 M el 19-sep-2026; hoy ~$337.700 M.
  - **Mes récord en plata** (`month-amount-record`): el mes con más plata vendida, desde que el mejor mes pasó
    $1.000 M. 15; el último, octubre de 2026 ($16.627 M sobre los $15.721 M de septiembre). La tarjeta muestra lo
    que vendió ese mes.
  - **Comercios que ya vendieron** (`merchant-count`): el número 10, 25, 50, 100, 150, 200… con su nombre. Van 194: el
    200 está cerca.
  - **Ciudades con ventas** (`city-count`): la número 10, 25, 50, 75, 100… 100 el 21-oct-2026 (Montelíbano).
  - **Comercios vendiendo en un mes** y **entidades con ventas en un mes** (`active-merchants`, `active-lenders`): la
    primera vez que un mes llega a 10, 25, 50, 75, 100… 50 comercios en diciembre de 2025; 50 entidades en octubre de
    2026.
  **Los momentos de los hitos se guardan en disco** (`tempo/.data/milestone-moments.json`, `moments_store.go`, desde el
  2026-11-28): el instante de cada tope, escalón y nivel se busca una vez en la base y se guarda al terminar cada pasada.
  Al arrancar se lee, así que la primera pasada tarda lo mismo que las demás (medido: de 41,7 s a 9 s la de los topes, y
  de 25 s a 15 s la del crecimiento). Si un instante quedara mal, se borra el archivo y se rearma solo.
  Van en su propia fuente, «reach», cada 30 min (~15 s; dentro de la de los topes eran la mitad de su tiempo).
  Suman 48 hitos a la historia: quedan 221, ~1,6 por semana en los últimos 90 días. Clientes, plata colocada y el mes
  récord en plata van con prioridad alta; los demás, media. Se excluyen los comercios de prueba y `is_test`.
- **Los fondos rotan como canales de TV** (Miguel, 2026-11-28: «que las mezclas funcionen como los canales de
  televisión: una novela y pum, una propaganda, que son los momentos. Hay fondos que se quedan estáticos porque en
  Creditop pasan pocas operaciones: cuando lleva 5 o 10 segundos sin cambiar, cambiamos de canal a otro más dinámico,
  encadenándolos de forma orgánica, que se pueda leer y no canse»). El fondo de la mezcla es el canal 1; los de la
  lista «Canales» del sidebar derecho son el 2, el 3… (de fábrica: Solicitudes en vivo —los sapitos—, Suben y bajan,
  Gráfico intradía e Índice del día). La regla, en `buildChannel`:
  - en el principal: si no llegó nada nuevo (una solicitud o una venta) en «tras N s quieto» (10 de fábrica) y ya
    lleva el mínimo (25 s), pasa al siguiente canal;
  - en otro canal: al cumplir el mínimo, si mientras tanto llegó algo vuelve al principal; si no, sigue al siguiente,
    y la vuelta termina en el principal;
  - el cambio es un zapping de 0,7 s: estática con «2 · SOLICITUDES EN VIVO», como un televisor;
  - un momento gana en cualquier canal, y al terminar el canal vuelve a contar su mínimo.
  Se guarda en la mezcla (`lineup`, `lineupIdleSec`, `lineupMinSec`). Probado sin navegador (quieto: principal →
  sapitos a los 25 s → Suben y bajan a los 50 s; llega una venta a los 60 s → vuelve al principal a los 75 s) y en
  Chromium con datos reales (zapping a los ~25 s y los sapitos después).
- **La fila de los momentos, por prioridad** (Miguel, 2026-11-28: «si se pisan, que aparezca primero uno y luego el que
  quedó pendiente, asignándoles tiempos de mostrar»). Antes un hito nuevo reemplazaba al que se estaba mostrando. Ahora,
  si caen varios a la vez o llega uno mientras se muestra otro, hacen fila: sale el de mayor prioridad (Alta · Media ·
  Baja) y, a igual prioridad, el que pasó antes; ninguno corta al que se está mostrando. Un salto en la línea de tiempo
  vacía la fila. El play espera también lo que queda en la fila (`cutRemaining`).
  - **Dónde se eligen:** en cada momento del sidebar derecho, la prioridad y los segundos (6 a 30). Se guardan en la
    mezcla (`priority` y `seconds`, por id de momento, en `/api/channels`) y valen para todos los fondos.
  - **De fábrica** (`DEFAULT_PRIORITY` en `src/led/panels.js`): alta, los topes y récords grandes (total de ventas, día y
    mes récord, ventas del mes récord), la primera venta de una entidad y la nueva alianza; baja, los topes de un
    comercio, los de solicitudes del mes y la primera venta en una ciudad; el resto, media. Los segundos, los de cada
    momento (12 o 15).
  - Probado sin navegador con tres hitos al mismo minuto: sale el tope del total (alta, 15 s), después el tope de un
    comercio (baja, 6 s elegidos) y la primera venta en una ciudad (baja, 12 s), y vuelve el fondo.
- **Los programados** (Miguel, 2026-11-27: «momentos programados que se muestran cada cierto tiempo, por ejemplo suben y
  bajan»). Un panel entero corta el fondo de las mezclas cada tantos minutos por unos segundos. De fábrica: Suben y bajan
  hoy, cada 10 min, 15 s.
  - **Cuándo sale:** en horas fijas del reloj del tablero (:00, :10…), así también salen al reproducir la línea de
    tiempo, pero sólo si el reloj avanza sin saltar.
  - **Contra los momentos:** un hito le gana a un programado, y un programado no frena el play.
  - **Dónde se guardan:** como los momentos, una sola lista para todas las mezclas, en `bulletins` del canal guardado
    (`server/channels.go`: panel, cada cuántos minutos de 1 a 1440, de 5 a 120 s). Una mezcla guardada antes arranca con
    los de fábrica.
  - **Dónde se editan:** en el sidebar derecho, sección «Programados»: cada cuánto, sacar y «Programar otro panel…»,
    con vista previa.
  - **Prender y apagar** (Miguel, ese día): cada momento y cada programado lleva un switch en el sidebar derecho. Un
    programado apagado queda en la lista sin salir (`off` en `channels.json`).
  - **Sus líneas en la barra** (Miguel, ese día: «deberían aparecer las líneas de suben y bajan»): una franja de rayitas
    sobre la pista, una en cada hora en que sale, con su ítem en la leyenda (se oculta tocándolo). Con el mes a la vista,
    cada 10 min son menos de un píxel: si las rayitas quedan a menos de 3 px, la franja se ve pareja.
  - **Comprobado** simulando el reloj:
    - a las 12:10 salió el programado y siguió los 15 s;
    - al saltar a 15:31 no salió;
    - a las 15:40 con un hito a la vez, ganó el hito.
- **El sidebar derecho, agrupado y con vista previa** (Miguel, 2026-11-27: «el preview de los momentos cuando llega a un
  hito, y agrupalos por entidades, comercios, e-commerce…»). Los momentos van por de quién hablan (`MILESTONE_GROUPS`, hoy por familia: topes, récords y niveles):
  Entidades, Comercios, E-commerce, App y Todas las ventas (los topes del total y el récord). Cada uno lleva un tablero
  chico con su corte (`momentPreview`): es la PLANTILLA de la tarjeta, siempre con datos de ejemplo («Comercio»,
  «Entidad», 1.000 ventas) y el estado en vivo aunque la barra esté atrás, no un hito que pasó (Miguel, ese día: «muestra las posibles tarjetas, no las que se
  registran: como los templates»). Se dibuja quieto en el segundo 3,5 y se anima con el mouse
  encima (`LedBoard` con `still`): ocho tableros animados a la vez gastaban la máquina. Los que no van encima se ven en
  gris.
- *(Paso anterior)* **Cada fondo es una mezcla** (Miguel, 2026-11-27: «hay varios Todo: Ventas de hoy es el único fondo, pero podría ir
  el de las ranitas con los momentos también»). Los momentos son UNA lista, la misma para todos los fondos (la de la
  mezcla guardada, «Todo»). En el sidebar izquierdo, **Mezclas** lista arriba esos momentos («Encima de cada fondo») y
  debajo cada fondo por tramo; al abrir uno (`#/panels/channel-<programa>`, p. ej. `channel-funnel`, el estanque; la ruta vieja `mix-<…>` sigue abriendo) se ve con los
  momentos encima. La ruta vieja `#/panels/all` abre `mix-today-sales`. En el sidebar derecho se suman o se sacan los
  momentos (casillas); ya no hay nombre, fondo, «Nueva mezcla» ni borrar. Comprobado: las ranitas cortaron con la fiesta
  del tope 125.000 al tocar su marca.
- *(Hasta ese mismo día)* **Lo que ya está en una mezcla sale de las secciones** (Miguel, ese día: «todo lo que vayas metiendo a Todo sácalo
  del sidebar, para ir viendo cómo va encajando»). Se ve debajo de la mezcla, como su cadena (fondo y momentos; cada uno
  se abre solo), y Fondos y Momentos quedan con lo que falta encajar. El editor de la derecha sigue listando todos, para
  sacar o poner.
- **Las mezclas van arriba de todo en el sidebar izquierdo** (Miguel, ese día: «no veo el panel que trae todo»: en su
  Cockpit el sidebar derecho estaba cerrado). Al elegir una se abre sola la edición en el sidebar derecho.
- **Mezcla:** un fondo más los momentos que lo cortan, como la pantalla de verdad. En el sidebar derecho («Mezclas y
  reglas»), la mezcla abierta se edita ahí mismo: nombre, fondo (una lista) y momentos (casillas, con cuánto dura cada
  uno); «Nueva mezcla» crea otra y se puede borrar.
- **Dónde se guardan:** en el servidor, `tempo/.data/channels.json` (`server/channels.go`, `GET` y `PUT /api/channels`; la primera vez convierte el `mixes.json` de antes), no en el
  navegador, porque la pantalla de verdad va a leer las mismas. La que viene de fábrica es **Todo**: fondo Ventas de hoy
  con ocho momentos (desde el 2026-11-27 también la primera compra en la app, los topes de la app y el récord de ventas en un día).
- **Cómo corre una mezcla** (`buildChannel`):
  - corta cuando el reloj del tablero pasa la hora del hito (en vivo o reproduciendo la línea de tiempo);
  - también cuando llega un hito nuevo y reciente: los datos llegan un poco después que el reloj (en vivo, hasta un
    minuto; al reproducir rápido, el pedido de ese momento tarda), así que su hora ya pasó;
  - y al saltar en la barra (arrastrar o tocar una marca) hasta 3 minutos después de un hito.
  Al abrirla no corta: sólo cuenta lo que pase después. Lo ya visto se toma de los primeros datos que llegan: antes se tomaba del primer
  cuadro, sin datos, y al llegar cortaba sola con cualquier hito de las últimas 2 h (se vio con la primera venta de B J
  Dental). El corte dura lo mismo a cualquier velocidad.
- **La aguja y las formas** (Miguel, ese día: «una línea para saber en qué parte está, como los radios viejos, y que los
  indicadores sean de colores para diferenciar lo que es entidad, comercio, e-commerce…»):
  - Una aguja vertical atraviesa el fondo de actividad y las marcas en el momento que se muestra: roja en vivo, del color
    de la marca en el pasado.
  - Cada clase de marca tiene color y forma (en la leyenda también):
    - ● comercio, naranja;
    - ■ entidad, turquesa;
    - ◆ e-commerce, ámbar;
    - ▲ app, verde;
    - ★ topes: oro el del total, rosado el de un comercio, verde el de la app;
    - ▮ récord, rojo.
  - Los colores salen del tema (el revisor de estilos no deja colores sueltos), así que la forma ayuda cuando dos se
    parecen.
- **Los mensajes, distintos por clase** (Miguel, ese día: «los de 100 a 1.000 ventas deben ser mucho más bonitos»):
  - Las primeras ventas y compras van en una tarjeta del color de su clase (`momentCard`): el marco se enciende desde el
    centro, el rótulo va en una pastilla de ese color y los brillitos también.
    - comercio, naranja;
    - entidad, celeste;
    - e-commerce, amarillo;
    - app, verde lima.
  - Los topes son una fiesta (`topParty`): fuegos artificiales detrás, el marco que late, dos trofeos y la cifra en
    arcoíris que cuenta.
    - oro el del total («Nuevo tope · ¡Felicitaciones, equipo!»);
    - rosado el de un comercio («¡Felicitaciones, Motai!»);
    - verde el de la app.
  - Los colores de las clases están en `KIND_COLOR` (`src/led/panels.js`).
  - **En el pasado, cuentan lo que pasó** (Miguel, ese día: «si vuelvo en el tiempo, los mensajes cambian de "felicidades,
    hoy tal cosa" a "felicidades, tal día a tal hora pasó esto"»). Con la barra atrás (el estado trae su `clock`):
    - la fecha y la hora van enteras: «EL 25 NOV 2026 A LAS 15:54» (`whenOf`);
    - el rótulo pasa a pasado: «ASÍ FUE SU PRIMERA VENTA · COMERCIO», «ESE DÍA LLEGAMOS AL TOPE · FELICITACIONES, EQUIPO!»,
      «ESE DÍA LLEGÓ AL TOPE · FELICITACIONES, MOTAI!», «ESE DÍA FUE RÉCORD · EL DÍA CON MÁS VENTAS HASTA ENTONCES».
    En vivo siguen diciendo «HOY A LAS…» y «NUEVO TOPE». Comprobado dibujando las ocho tarjetas en vivo y en el pasado:
    todas entran en el tablero.
  - **Los topes, sin ruido** (Miguel, 2026-11-28: «en vez de "ese día llegó al tope · felicitaciones", simplemente
    felicitaciones, Amoblando Pullman; quitar "en su historia": para aprovechar el espacio»). Un tope dice arriba sólo
    «FELICITACIONES, <COMERCIO o ENTIDAD>!» o «FELICITACIONES, EQUIPO!», igual en vivo y en el pasado; en el medio la
    cifra, y abajo la fecha (y sólo lo que suma: el nombre del comercio o la ciudad número N, «COLOCADOS», el mes). Vale
    para los topes del total, de un comercio, de una entidad, de la app y los del crecimiento. Lo de arriba sobre los
    rótulos en pasado («ESE DÍA LLEGAMOS AL TOPE…») ya no corre para los topes.
- **El imán y la pausa** (Miguel, ese día: «al mover el círculo no veo el mensaje temporal; debería parar como un tope que
  me permita ver qué pasó en ese momento»):
  - Al arrastrar la barra, si el círculo pasa a menos de 8 px de una marca visible, se pega exactamente a su momento
    (la más cercana), y la mezcla muestra ese corte.
  - Si después se arrastra lejos, el corte se suelta enseguida y vuelve el fondo.
  - **Igual hacia atrás que hacia adelante** (Miguel, 2026-11-27: «de derecha a izquierda se queda pegado en el fondo»).
    El estado de un momento trae sólo las 3 primeras ventas más recientes de cada clase, así que al ir hacia atrás el
    hito al que se salta no viene en el estado que está en pantalla: llega con el pedido de ese momento, y para entonces
    la aguja ya no «saltaba». Ahora el salto queda armado mientras la aguja siga quieta ahí, y corta cuando llega el dato.
    Comprobado simulando la secuencia: antes quedaba en el fondo, ahora corta.
  - Con play, mientras una mezcla muestra un corte, el reloj se detiene (`cutRemaining`) y después sigue.
- **Los hitos:** el estado trae `hitos` (los 12 más recientes de cada clase: con un tope para todos, una clase con muchos hitos nuevos tapaba a las otras) (primera por e-commerce, primera compra en la app, topes del total y de cada
  comercio, hasta ese momento) además de `firsts` y `events`.
- **Los topes:**
  - **Del total** (`server/milestones.go`, fuente «Los topes del total de ventas y de cada comercio», cada 10 min): 100,
    500, 1.000, 5.000, 10.000, 25.000, 50.000, 75.000, 100.000 y después cada 25.000. El momento es el de la venta que lo
    alcanzó (la N-ésima por `disbursed_at`, ~1,4 s por tope; los encontrados no se vuelven a buscar). Medido: 127.051 en
    total; la 100.000, el 13-jun-2026; la 125.000, el 16-nov-2026 a las 15:59.
  - **De cada comercio:** 100, 500, 1.000, 2.500, 5.000, 10.000 y después cada 5.000 hasta 50.000. Una consulta con
    `ROW_NUMBER()` por comercio los trae todos (~1,5 s), sin comercios de prueba. Medido: Motai llegó a 1.000 el 25-nov;
    Amoblando Pullman a 25.000 el 9-nov.
- **Comprobado:**
  - Reproduciendo el 23-nov desde las 18:40, a las 19:00 cortó a Sercell Chiriguana.
  - Al tocar las marcas de Wifiredes, 125.000, Crediteame y Motai, cortó a cada una.
  - Una mezcla de prueba (fondo Solicitudes en vivo, con la primera compra en la app y los topes) se guardó por la API y
    se vio; después se borró.

## La línea de tiempo: volver atrás en los paneles (2026-11-27)

**Desde el 2026-11-28, siempre en vivo, con hover y scroll** (Miguel: «quitar el play y la velocidad: eso ya lo hace el
hover, puedo ver cómo cambió a la velocidad con que paso el mouse; y la perillita que uno corre tampoco hace falta»). El
tablero muestra siempre lo de ahora. El pasado se mira **pasando el mouse** sobre la barra (la vista previa, que se pega a
las marcas) y la semana se corre con el **scroll**; «Ahora →» la devuelve. Salieron el play y su velocidad, −10/+10 min,
la perilla que se arrastraba y fijaba un momento, el clic en la barra o en una marca para saltar ahí y el teclado (← →).
EN VIVO quedó como indicador, no como botón. Lo de abajo que hable de play, de la perilla, del clic, de `seek` o de
`/api/state?at=` desde la perilla es historia; el hover sigue usando `/api/state?at=`.

Pedido de Miguel: «como en los directos de YouTube». Debajo del tablero hay una barra que va de hace un mes (31 días;
hasta el 2026-11-27 eran 7) hasta ahora. Con más de 10 días, la barra marca cada día y rotula sólo los lunes.
- **Al final está EN VIVO** (punto rojo). Arrastrada hacia atrás, la interfaz pide `GET /api/state?at=<ms>` y todos los
  paneles se dibujan con el estado y la HORA de ese momento: un panel mira el reloj con `nowOf(data)` /
  `dateOf(data)` (`src/led/panels.js`), nunca con `new Date()` suelto.
- **Play** avanza el tiempo (tiempo real, 1 min/s, 10 min/s o 1 h/s) y, al llegar al final, vuelve al vivo. **En vivo
  play está apagado** (Miguel, 2026-11-27): no hay nada que reproducir; se va atrás arrastrando, con −10 min o tocando
  una marca. ±10 min salta.
- **La pista es propia, no un `<input range>`** (Miguel, ese día: «que sea más precisa y que al llegar al final quede en
  vivo»). La perilla del range nativo se corre medio ancho hacia adentro en los bordes: no caía donde la aguja y las
  marcas, y el final no llegaba al vivo. Ahora el puntero se mide contra el ancho de toda la pista (también el fondo de
  actividad se puede tocar y arrastrar), la perilla y el relleno salen del mismo porcentaje que la aguja, y los últimos
  6 px (`LIVE_PX`) son EN VIVO. Teclado: ← → una hora (Mayús, un día), Inicio y Fin.
- **Una semana fija que se corre hasta el origen** (Miguel, 2026-11-28: «una sola línea de tiempo, sin zoom, sólo el
  scroll; entre más muevo a la izquierda más carga el pasado»). La barra muestra siempre 7 días; el origen es agosto de
  2023, el primer mes con solicitudes. Reemplazó al zoom del 27 (abajo, como historia).
  - **El scroll la corre**: de lado (trackpad) como el dedo, y la rueda del mouse hacia abajo va al pasado. Pegada al
    borde derecho sigue al vivo; corrida al pasado queda quieta, al lado de la velocidad dice qué semana es
    («25 de dic de 2025 – 1 de ene») y **Ahora →** la devuelve sin salir del momento elegido. EN VIVO también la
    devuelve. Si el play o un salto saca la aguja de la ventana, la ventana la sigue. Si el mouse está sobre la barra
    mientras corre, la vista previa sigue al tiempo que queda debajo.
  - Con la semana en el pasado, la aguja y la perilla del vivo quedan afuera y no se dibujan; la barra de progreso no
    pasa del borde.
  - **Rótulos**: un día cada ~185 px y una rayita por hora (la misma regla de escalas de antes, que con 7 días cae ahí).
  - **Las montañitas, precargadas** (2026-11-28, Miguel: «al hacer scroll se demoran en cargar; dejémoslas en local»;
    `server/activity_history.go`). Cada semana vieja se pedía a Redash al entrar en la barra (~1,3 s, dos consultas) y
    mientras llegaba se veía la de días. Ahora la fuente «activity-history» trae una vez todas las horas desde el origen
    (en tramos de 90 días: 25 s, 29.160 horas), las guarda en `tempo/.data/activity-hourly.json` y después suma cada día
    que termina; al arrancar se lee del disco. La interfaz la pide una vez (`GET /api/activity/history`, 135 KB, 3 ms) y
    la barra arma cualquier semana sola. Medido en Chromium, 30 semanas hacia atrás: el dibujo cambia en 32 ms (antes
    ~1,3 s más la espera) y no sale ningún pedido de semanas. Una semana, comparada hora por hora con la consulta de
    antes, dio igual (3.990 solicitudes, 840 ventas). Lo de abajo es cómo era antes.
  - **El fondo de actividad va por hora siempre.** El último mes sale de la memoria; para lo anterior la barra pide
    tramos de 7 días alineados a la época (`GET /api/activity?step=60&from=<ms>&to=<ms>`, `activityHourly` en
    `server/day_memory.go`): los dos que toca la ventana y el anterior, por si se sigue hacia atrás. Medido: ~2 s un tramo
    nuevo; un tramo que ya terminó queda guardado para siempre en el servidor (y en el navegador mientras la página está
    abierta). Mientras llega, se dibuja el de días.
  - **Ver sin tocar** (Miguel, 2026-11-27: «que sólo con pasar el mouse por encima vea cómo va cambiando, sin coger la
    perilla; y que al pasar por encima de un momento me lo muestre»). El puntero sobre la pista muestra en el tablero ese
    momento como vista previa: una aguja fantasma punteada con la hora encima. A 8 px de una marca se pega a ella (la
    aguja se vuelve sólida y arriba dice la marca), así que la mezcla corta con ese momento. Al salir de la barra vuelve a
    donde está la perilla (el vivo o el punto elegido). Hacer clic o arrastrar deja la perilla ahí, como antes. Con el
    dedo no hay vista previa.
    - **Sin latencia** (Miguel, ese día: «hay latencia; que el panel reaccione a la misma velocidad»). Lo que la
      frenaba, medido: cada movimiento cambiaba un ref y Vue redibujaba la página entera (cientos de marcas), y el
      tablero esperaba el estado del momento (`/api/state?at=`: ~20 ms dentro del mes; ~6 s la primera vez de un día
      viejo, porque trae ese día de la base). Ahora la aguja fantasma se mueve directo en el DOM, el reloj del tablero
      es una variable que el dibujo lee en cada cuadro, y el estado del momento tampoco pasa por Vue: el tablero recibe
      un objeto (`hoverView`, un Proxy) que mira las variables del hover, así que un estado que llega cada ~20 ms no
      redibuja la página. Vue sólo se entera al entrar y al salir. Las marcas, los rótulos, la leyenda y el fondo de
      actividad van con `v-memo`. Los estados se guardan por minuto en el navegador (los últimos 300).
      Medido en Chromium, de un movimiento al cuadro siguiente: antes ~26 ms con el mes a la vista y ~109 ms desde el
      origen (1.623 marcas); ahora 8,3 ms en los dos, lo mismo que un cuadro sin mover nada.
    - **Sobre una marca, el momento se queda** (Miguel, 2026-11-28: «al pasar el mouse sobre un momento no me muestra
      el momento»). El corte de una mezcla dura 12 s y después vuelve el fondo: con el mouse quieto sobre la marca, el
      momento se iba. Ahora el hover pasa la marca al tablero (`pin` en `hoverView`) y la mezcla la muestra mientras el
      puntero siga ahí, sin la lógica de saltos ni el tope de 12 s, aunque esa clase no esté en la mezcla. Al salir,
      vuelve el fondo. Medido: a los 14 s sigue el momento.
      **Y en cualquier panel, no sólo en las mezclas** (Miguel, ese día: «sigue sin funcionar; los momentos tienen más
      prioridad que el fondo»): en Cockpit estaba en el panel suelto «Ventas de hoy», que no es una mezcla, y ahí la marca
      no hacía nada. `LedBoard` dibuja el momento de la marca (`momentOf(tipo)`) encima del panel que sea; las mezclas lo
      siguen haciendo solas.
    - **Cada marca trae su hito** (`/api/markers` → `event`, de `allMilestones`, sin el tope de 12 por clase): sobre una marca,
      la mezcla corta al instante con ese hito aunque el estado de ese día no haya llegado.
  - *(Historia, sacado el 2026-11-28)* **El zoom con la rueda** (Miguel, 2026-11-27: «que la línea de tiempo sea un scroll: hacia atrás se va alejando hasta
    el origen; acercándola va por años, trimestres, meses, semanas»). La barra muestra una ventana dentro de
    [origen, ahora]. La rueda hacia atrás (o pellizcar para afuera) aleja; hacia adelante acerca, y el momento bajo el
    cursor queda quieto. De lado la corre. Lo más cerca son 3 h; lo más lejos, el origen. **Semana · Mes · Año · Desde
    el origen** quedaron como atajos (se marcan si la ventana coincide) y el ancho se recuerda por navegador
    (`tempo.tl-zoom`).
    - Pegada al borde derecho, la ventana sigue al vivo y los últimos 6 px son EN VIVO; corrida al pasado, queda quieta.
      Si el play o un salto saca la aguja de la ventana, la ventana la sigue.
    - Los rótulos eligen solos la escala: la más fina (horas, 6 h, días, semanas, meses, trimestres, años) cuyas
      etiquetas quedan a 64 px o más, con rayitas sin rótulo de la siguiente si caben a 6 px. Al lado de los atajos dice
      «por semanas · 2025» (el año, cuando la ventana no está en el de hoy).
    - El fondo de actividad se pide una vez por hora (memoria, el último mes) y una por día (desde el origen); se dibuja el
      de horas si la ventana es de 45 días o menos y cae en el mes, y la altura va contra el máximo de lo que se ve. Las
      marcas se piden desde el origen; la leyenda cuenta las de la ventana.
  - Velocidad «1 día / s» para recorrerlo.
  - **Un día viejo sale del disco, sin consultar** (2026-11-28, Miguel: «al hacer scroll con el mouse encima ya no veo el
    panel en ese momento; a veces funciona»). Un día que no estaba armado tardaba 8,5–9,4 s (siete consultas en fila) y el
    tablero se quedaba con el estado de antes; «a veces funciona» eran los días ya armados (40, en memoria, se perdían al
    reiniciar). Medido: Redash tarda ~2,4 s por consulta aunque sea `SELECT 1` y no corre muchas a la vez, así que en
    paralelo bajó sólo a ~4,5 s y a 6–10 s con los vecinos compitiendo. Lo que quedó:
    - **el pasado en disco** (`request_days.go`, `pace_days.go`): por fecha, las solicitudes que entraron o se vendieron
      (`tempo/.data/request-days/<fecha>.json.gz`) y el ritmo de 15 en 15 minutos con cada entidad y comercio
      (`pace-days/<fecha>.json`). Un trabajo de fondo los llena una vez, del más nuevo al más viejo, de a 7 días (~16 min,
      ~30 MB) y cada hora suma las fechas que se cierran (sólo fechas cerradas hace 2 días o más);
    - **quién ya vendía** sale de la primera venta de cada uno (`firsts.go`, ahora con su id), sin las dos consultas que
      recorrían la tabla entera;
    - **los días de al lado, de fondo**: al pedir un día viejo se preparan los 3 de cada lado (de a 2), y se guardan 80;
    - lo que todavía no está en disco se consulta como antes, en paralelo.
    Medido: un día desde el disco se arma en 10 ms; corriendo el scroll día por día con el mouse encima, 10 pedidos y
    ninguno lento (mediana 2 ms). Comparado con el armado por consultas, tres días (mar-2025, sep-2025, jun-2026) dieron
    lo mismo: ventas, lo normal, el índice y lo normal de cada entidad.
  - **La memoria de un día viejo** (`server/day_memory.go`): más atrás que la memoria, el servidor trae a pedido el día de
    ese momento y el anterior (~2.500 solicitudes), quién ya vendía antes y el ritmo de sus 4 semanas anteriores (el
    índice). Así funcionan ventas de hoy, intradía, ticker, movers, índice y los sapitos. Se guardan las últimas 40. La
    primera vez de un día tarda ~6 s.
    Si los nombres de entidades y comercios todavía no cargaron (recién arrancó el servidor), los trae antes: si no, ese día
    quedaba guardado con «entidad 123» en el ticker.
  - **Los demás paneles** salen de la foto por hora, que sirve para cualquier fecha.
  - **La actividad de fondo** va por día, de la base (`GET /api/activity?from=<ms>`, ~5 s, guardada una hora).
  - Medido: el 20-may-2026 a las 16:00, 490 solicitudes, igual que la base; el 13-dic-2024 a las 17:00, 49 ventas
    (58 el día anterior a esa hora).
  - **Las primeras ventas en cualquier fecha** (`server/firsts.go`): la primera venta de cada entidad y comercio es fija
    (su `MIN(disbursed_at)`), así que se trae una vez por hora para todos (~2 s, 314). El estado suma a lo que vio la
    memoria las 3 más recientes de cada clase hasta ese momento. Así «Primera venta» muestra la última aunque haya sido
    hace meses, con su fecha. Medido: al 13-dic-2024 a las 17:00, Corona (comercio, 9-dic) y Mediarte X Tunja (entidad,
    29-nov), igual que la base.
- **La memoria guarda 32 días** (`WindowDays`, ~40.000 solicitudes): se vuelve atrás 31, y el día 32 es el «ayer» del
  primero. `maxEvents` es 100.000. El ritmo del índice guarda 60 días (`paceDays`): un día de hace un mes se compara
  con sus 4 semanas anteriores.
- **Qué viaja en el tiempo**: todo lo que sale de la memoria (cifras del día, tickers, movers, intradía, índice,
  eventos y primeras ventas, hasta ese momento). **Lo del mes** viene de su fuente tal como está ahora: se le resta lo
  que entró y se vendió después del momento elegido; si el momento es de otro mes, lo trae la foto por hora
  (`computeMonth`: el mes de esa hora, hasta esa hora). Medido: el 30-oct a las 17:30 iban 33.899 solicitudes y 5.164
  ventas (octubre cerró en 35.140 y 5.411). Los tops del año, la historia mes a mes y el clima no viajan: muestran lo de ahora.
- **Los paneles sin línea de tiempo** (Miguel, ese día): los que llevan `live: true` en `panels.js` (hoy: Hora y clima,
  Marca, la alerta de Sentinel y la primera compra en la app) y los que están por hacer. Con ellos la barra queda
  apagada, con una nota, y si estaba en el pasado vuelve al vivo. Un panel nuevo cuya fuente no viaja lleva `live: true`.
- **Los que salen de la base también viajan** (Miguel, ese día: «que la línea de tiempo también funcione en los de mes»;
  `server/timeline.go`).
  - **Qué paneles:** los de atención y los de cartera: los de 30 días, el mes, la semana, el trimestre, la cartera y la noche.
  - **La foto por hora:** para un momento del pasado, el servidor repite sus consultas cortadas a esa hora
    (`computeAttention` y `computePortfolio(…, live=false)`) y guarda una FOTO POR HORA en memoria. Muestra cómo estaba al
    cerrar la hora; se pierde al reiniciar el servidor.
  - **Cuánto tarda:** ~10 s la primera vez (atención y cartera en paralelo). Mientras tanto el panel dice «TRAYENDO ESA
    HORA» y la interfaz vuelve a preguntar cada 3 s.
  - **En qué orden:** primero la última hora pedida. De paso adelanta las dos siguientes, para el play. Al arrastrar,
    sólo quedan en fila las últimas 9 pedidas.
  - **La cartera de un momento pasado:** no puede salir de las filas vigentes, que son las de ahora. Sale de la
    causación de ese día, o de la noche anterior si el momento es antes de las 00:40.
  - **Lo que la base sólo guarda como está hoy:**
    - qué comercios y entidades están activos y asignados;
    - el estado de una solicitud (las aprobadas sin desembolsar);
    - si una transacción de la pasarela fue aprobada.
  - Medido: hace 3 días a las 10:00, 9.635 créditos y 2.803 en mora; el recaudo del mes iba en $1.244 M.
- **Las marcas de los hitos** (Miguel, ese día: «unas líneas o topes cuando sucede la primera venta de un comercio o
  la primera venta desde la app»; `server/markers.go`, `GET /api/markers?from=<ms>`). Como los capítulos de un video:
  una rayita de color por hito sobre la barra; al pasar el mouse dice qué fue y al tocarla la barra salta a ese
  momento. Abajo, la leyenda con cuántas hay de cada clase, y cada clase se apaga tocándola. Las clases:
  - la primera venta de un comercio y de una entidad (la lista de `firsts.go`);
  - la primera compra desde la app en un comercio (`is_app`);
  - la primera venta por e-commerce de un comercio en una plataforma;
  - los récords: el día que se vendió más que cualquier día anterior (desde el segundo mes).
  Medido: 26 marcas en el último mes y 356 desde el origen, con 29 récords. El último récord es de 913 ventas, el
  31-oct-2025.
- **Precargadas y guardadas en disco** (Miguel, ese día: «veo mucho "trayendo esa hora"; deberíamos tenerlo
  precargado»; `server/timeline.go`).
  - **Qué fotos:** una por hora en los últimos 7 días y una por día más atrás. La de un día muestra cómo estaba al
    cerrarlo, porque lo del mes, la cartera y el año casi no cambian en unas horas.
  - **El trabajo de fondo:** las arma de la más nueva a la más vieja (las horas de la semana, después los días hasta
    agosto de 2023), de a una, con 5 s de pausa entre una y otra. Unos 17 s por foto, así que para ~1.380 fotos son unas
    6,5 h la primera vez. Si falla, espera más (hasta 6 min), por si cayó la VPN o Redash. Lo que pide alguien en la
    interfaz pasa primero.
  - **En disco:** cada foto de una hora o un día ya cerrado se guarda en `tempo/.data/snapshots/<llave>.json` (~12 KB;
    unos 16 MB en total) y se lee al arrancar: no se vuelve a armar. La llave de un día es su 00:00 + 1, para no chocar
    con la foto de la hora 00:00.
  - **El avance:** la barra dice «Precargando el pasado: N listas, faltan M» (`snapshots` en el estado). Precarga
    el servicio de fondo, con Cockpit abierto o cerrado.
- **Los del año también** (Miguel, ese día): la foto por hora suma lo del año, en paralelo.
  - Los tops, hasta esa hora.
  - La historia mes a mes: sólo se recuenta el mes de esa hora, porque los cerrados no cambian. Si la historia todavía
    no cargó, se cuenta entera.
  - La carrera y las vidas mes a mes.
  - Una hora nueva sigue en ~10 s. Medido: al 22-nov a las 14:30 Sonría llevaba 20.353 ventas en el año (hoy, 20.699).
  - Quedan sin línea de tiempo sólo Hora y clima, Marca, la alerta de Sentinel y la primera compra en la app.
- **La actividad de fondo** (Miguel, ese día: «como YouTube, donde más se vio»): detrás de la barra, dos áreas
  suavizadas con las solicitudes que entraron y las ventas de cada hora (`GET /api/activity?step=60`, de la
  memoria; se pide cada 5 min). Lo ya recorrido va en color (rojo en vivo, el de la marca en el pasado) y lo que sigue en
  gris. Cada día se ve como una loma: de un vistazo se nota dónde hubo movimiento.
- Medido: hace 3 días a las 09:14 daba 1 venta (10 el día anterior a esa hora) y el mes en 4.013; en vivo, 4.679.

## Papel: el motor de render de papel en capas (`#/paper`)

⚠ **Oculto desde el 2026-11-27** (Miguel: «olvidemos por el momento el estilo papel»): la pestaña no se ve y `#/paper`
lleva a Paneles. El código sigue en `src/paper/` y `src/PaperView.vue`; para volver, se agrega `paper` en `readRoute` y
su botón en `App.vue`.

Pedido de Miguel (2026-11-26): un motor para armar diseños de papel cortado como los de referencia, en el marco de un
televisor, con profundidad. Por ahora sin datos de Creditop: un diseño de prueba («Valle»).

- **Three.js** (`three` 0.170.0, fijo). `src/paper/engine.js` arma la escena: el marco del televisor (un anillo
  extruido) y detrás, hasta 6,4 unidades de fondo, cada capa del diseño como un recorte extruido con grosor de papel
  (0,04) y un borde apenas redondeado, con textura de grano (bumpMap) y sombras (una luz de costado más un relleno).
- **Sin caja** (Miguel, 2026-11-26: las paredes se veían mal). Las capas son más anchas que la boca (hasta x = ±12,5;
  con la cámara inclinada al máximo, por la boca se ve hasta ~10,7 en el fondo) y una MÁSCARA al ras del marco (un plano
  enorme del color de alrededor, con un hueco del tamaño de la boca) tapa lo de afuera: el papel sólo se ve a través del
  televisor y nunca se ve su corte.
- **Las medidas**: la boca mide 16 × 9 unidades centrada en el origen; el frente del marco está en z = 0 y el fondo
  (un plano del color del cielo, mucho más grande que la boca) en z = -6,4. La cámara se aleja sola para que entre el marco entero.
- **El paralaje**: el mouse sobre la escena inclina la cámara (±3,2 de lado, ±1,9 de alto) y, al salir, vuelve al
  centro: así se ve la profundidad.
- **La luz entra casi de frente** (Miguel, 2026-11-26: «la sombra tiene que pegar en las capas posteriores, con la
  silueta»). Viene un poco de arriba a la izquierda, así que cada recorte proyecta su silueta sobre las hojas de atrás:
  por cada unidad de profundidad entre dos hojas, la sombra se corre ~0,2 a la derecha y ~0,4 hacia abajo. Por eso los
  objetos van en su propia hoja, con aire entre capas. Detalles medidos:
  - el mapa de sombras es de 4096, para que las siluetas salgan nítidas;
  - la sombra tiene intensidad 0,62, porque en papel no es negra;
  - el marco no tira sombra: la suya caía como una franja negra sobre el cielo.
- **Un diseño** (`src/paper/designs.js`) es una lista de capas de atrás hacia adelante: color, z y sus formas. Las formas
  (`src/paper/shapes.js`) son:
  - nubes esponjosas: la unión de lomos de distinto tamaño sobre una base plana, en pares (oscura atrás, clara adelante);
  - montañas con su cara en sombra (`ridges`) y nieve en zigzag;
  - pinos de 5 pisos con las puntas caídas y árboles de copa esponjosa con ramas;
  - arbolitos ovalados, flores (pétalos y centro), colinas, sol con rayos, pasto y un camino.
- **Lo que va encima de una colina se APOYA en ella** (Miguel, 2026-11-26: «pareciera que estuvieran flotando»). `hillY`
  da la altura del borde de una colina en una x, con la misma cuenta con que se dibuja. Cada árbol se pone ahí, hundido
  0,18. A una altura fija flotaba donde la colina bajaba. Las flores llevan tallo, que nace detrás del pasto.
- **Dos diseños** (Miguel eligió «más capas de profundidad» y «la paleta de las referencias», 2026-11-26):
  - **Valle**: verdes, montañas con nieve y bosque. Ahora suma una colina lejana con su bosquecito y matorrales al frente.
  - **Atardecer**: la paleta de la primera referencia. Tiene cielo petróleo, sol en seis anillos del vino al naranja,
    nubes petróleo, menta y crema, y diez colinas onduladas en rojos, naranjas y petróleo. Dos de ellas son
    esponjosas (`puffs`: bolitas grandes sobre el piso).
- **Las formas las mejoró Gemini** (Miguel, 2026-11-26: «usá AI Studio para las mejoras visuales»). Se le pasó
  `shapes.js`, `designs.js` y las reglas del motor con `bin/aistudio --file … --thinking high`. Devolvió el módulo
  entero, con las firmas de antes, más ~30 formas nuevas:
  - cada pieza en tres hojas: la base, su lado en sombra (`*Shade`, +0,05) y su lado con luz (`*Highlight`, +0,1);
  - rocas, piedritas, cipreses con vena, arbustos, cordillera lejana y nieve con sombra;
  - nubes con su sombra debajo y nube larga;
  - rayos ondulados y en dos coronas, y sol festoneado;
  - luna creciente, luna llena con cráteres y estrellas de 4 y 5 puntas.

  Antes de usarlo se extruyeron las 47 funciones sin ventana: ninguna dio una forma vacía ni con NaN. Para volver a
  pedirle, armá el contexto igual: el código, las reglas (unidades, capas, luz de frente, determinista) y qué mejorar.
- **Planos y piezas pegadas** (Miguel, 2026-11-26: «hay papeles que deberían estar pegados y otros distanciados»).
  Un diseño dice qué es cada capa:
  - Un **plano** lleva `id` y `z`, tiene aire detrás y tira su silueta larga: el cielo, el sol, las nubes, cada
    cordillera, cada fila de colinas, las flores y el pasto.
  - Una **pieza pegada** lleva `glue: '<id del plano>'`. El motor la apila encima de su plano, tocándolo, sube
    `GLUE_STEP` = 0,066 (el grosor con su bisel) por cada pieza pegada al mismo plano, y sólo deja la sombrita del
    canto. Van pegadas:
    - lo plegado de una pieza: su sombra, su luz, la nieve, la vena;
    - lo que vive sobre una colina: los árboles, las piedras, el camino, los arbustos.
  - Una pieza pegada va siempre después de su plano en la lista; si no, el motor lo dice.
  - Lo que sobresale de su colina, como la copa de un árbol, igual tira su silueta sobre el plano de atrás.
- **El calco: de una imagen a hojas de papel, sin dibujar** (`src/paper/trace.js`; Miguel, 2026-11-26: «que el motor
  analice la imagen y saque un calco directo»). La idea sale del «robot de papel» (`temp/robot-papel`, exploración
  fuera de git: un editor de calco y un refinador con imagetracerjs). Va en cuatro pasos:
  1. **La referencia.** `bin/aistudio image --prompt '…' --aspect 16:9 --out ref.png` (8 s, 1376 × 768). Se le piden
     colores planos, sin sombras ni textura, porque el motor pone las suyas.
  2. **Los papeles.** La imagen se reduce a N papeles con la cuantización de imagetracerjs (`imagetracerjs` 1.2.6, fijo).
     Se juntan los casi iguales (distancia < 18) y un filtro de mayoría se lleva las astillas.
  3. **El orden.** Va primero por la altura media de cada papel (lo de arriba, atrás). Lo que está rodeado casi todo
     por un papel más grande va delante de ese papel; si no, un pino se ve hundido en su colina.
  4. **Cada hoja.** Es su papel más lo que tiene adelante, metido 4 px hacia adentro (`TUCK`). Si se calcara cada color
     suelto, encajarían como un mosaico y se abrirían rendijas. Si se metiera hasta el borde, asomaría un filete de
     otro color.

  Los diseños calcados llevan `trace: '<imagen en public/paper/>'`. Calcar tarda un par de segundos y se guarda mientras
  la pestaña está abierta. **Por mejorar:** se pierden los anillos del sol (tonos muy cercanos), queda alguna línea
  naranja en el borde de una colina y la estrellita de Gemini abajo a la derecha.
- **Lo siguiente que pidió Miguel**: el paso de la mañana a la noche.

## El estanque, en modo prueba (`src/Pond.vue`, ruta `#/pond`)

Reproduce un día de la memoria (`GET /api/day?d=today|yesterday`) con los sapitos de la pantalla: cada solicitud
entra a la hora en que entró, salta a «Entidad» si eligió una y llega a «Venta» a la hora exacta de su venta; la que no
compra se cae al agua. El tiempo va comprimido (×60 a ×1800, con una barra para moverse por el día) y arranca a las 6.

**Un sapito quieto se pierde** (Miguel, 2026-11-26: «para que no se vea todo ese tumulto»). Si pasa más de 5 o 15
minutos quieto en una hoja (se elige arriba; 5 por defecto), la persona se fue: se cae al agua. Si después retoma (salta a
«Entidad» o compra), reaparece en su hoja, subiendo del agua, justo antes de saltar.

⚠ **Qué es real y qué no.** Son reales la hora de entrada y la de venta. Es aproximado el salto a «Entidad», que va unos
minutos después de entrar, porque la memoria no tiene esa hora. Por eso son tres hojas y no
cuatro: «Perfil» no tiene dato. Una venta de hoy de una solicitud de ayer aparece ya en «Entidad» al empezar el día.

## Medido (2026-11-26, contra prod)

- La fuente de Redash va al segundo (la última solicitud tenía 1 s) y cada consulta tarda ~1–2 s; la carga entera al
  arrancar, ~10 s.
- Una pasada: 2.477 solicitudes en la ventana, 636 nombres, 121 entidades y 194 comercios que ya vendían; hoy 1.121
  solicitudes y 172 ventas a las 18:18. Ese día salieron dos primeras ventas reales (Crediteame y Wifiredes).
- Banco Finandina (149) no tenía ninguna venta en prod. La regla «Primera venta de Finandina» se borró el 2026-11-27 (Miguel: «ya lo hace el momento de primera venta»): su primera venta la muestra el momento de primera venta de una entidad.

## La consola: `bin/tempo` (para Miguel y para un agente)

Habla con la API: la memoria vive en el servidor. Todo acepta `--json`.

| comando | contesta |
|---|---|
| `bin/tempo status` | qué hay en la memoria y cómo le fue a cada fuente |
| `bin/tempo metrics` | hoy, la última hora, el mes y los tops del día |
| `bin/tempo events [--n 20] [--type sale\|request\|first_sale\|rule]` | lo último que pasó, con su hora real |
| `bin/tempo rules` · `rule add --when first-sale --lender Finandina [--once]` · `rule off\|on\|rm <id>` | las reglas |
| `bin/tempo refresh` · `bin/tempo watch` | leer ya · los eventos en vivo |

## Lo que NO es

- No escribe en ninguna base ni toca legacy: cada consulta pasa por `ValidateReadOnly`.
- No persiste la memoria: al reiniciar la rearma en ~10 s. Sólo se guardan las reglas y cuándo se cumplieron.
- No es el servicio de la TV: es el motor para probar qué se calcula y qué se avisa antes de llevarlo al playground.

## Cómo está construido

| pieza | dónde |
|---|---|
| la memoria y los eventos | `server/memory.go` (con test) |
| las fuentes (las consultas y su ritmo) | `server/sources.go` |
| las métricas | `server/metrics.go` |
| las reglas | `server/rules.go` |
| la API, el SSE, el motor y el LaunchAgent | `server/main.go` |
| la consola | `server/cli.go` · `bin/tempo` |
| la interfaz (memoria · en vivo · reglas) | `src/App.vue`, con la base de `tools/ui` (`make style-sync`) |
