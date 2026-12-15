---
id: 143
title: "Tempo: el motor de tiempo de la pantalla de notificaciones"
clase: proyecto
nivel: miguel
stage: work
created: "2026-11-26T18:30:00-05:00"
jira: []
jira_title: ""
ramas: [feat/tempo, fix/tempo-arranque, fix/trivy-npm, feat/seguridad-sin-vpn, feat/internal-tempo]
---

## Pendientes

- [ ] Dejarlo de fondo con `make tempo-install`. Termina cuando `make tempo-status` dice que está activo. Lo corre
      Miguel: la sesión no pudo instalar el LaunchAgent.
- [x] ~~Reinstalar Cockpit con `make cockpit` para que Tempo aparezca en la barra~~. Hecho el 2026-11-26: en la barra,
      con la memoria, el vivo y la regla de Finandina a la vista (`make ui-shot COCKPIT=1 APP=tempo`).
- [ ] Ver avisar la regla «Primera venta de Finandina» (Banco Finandina, id 149, sin ventas en prod al 2026-11-26).
      Termina con el aviso en la campana de Cockpit.
- [x] ~~Hacer que el fondo de una mezcla cambie solo, como cambiar de canal, cuando lleva un rato sin novedades~~.
      Hecho el 2026-11-28: la «Parrilla» del sidebar derecho, con zapping; probado en Chromium.
- [ ] Ver la rotación de canales un rato en Cockpit con datos reales y ajustar los tiempos (10 s quieto, 25 s mínimo)
      si cansa o si cambia de más. Termina con Miguel conforme.
- [ ] Publicar el servidor de la pared en el playground compartido. **Hecho el 2026-11-30 en local**: la herramienta
      `tools/tempo` (rama `feat/tempo`, worktree `~/Desktop/CREDITOP/github/playground-tempo`) pasa `task check` y
      `task conforme`, y corrida en la Mac contra Redash dio las mismas cifras que este Tempo. **PR abierto el 2026-11-30:
      https://github.com/Creditop-SAS/playground/pull/456** (un solo commit, aed3286), para Dani. Y los dos de infra
      (repo `Creditop-SAS/infrastructure`, `environments/internal`), en el orden que pide su README:
      https://github.com/Creditop-SAS/infrastructure/pull/406 (ECR `creditop/tempo`, el secret `tempo` y su patrón en
      el portal de sólo lectura) y https://github.com/Creditop-SAS/infrastructure/pull/407 (el servicio en
      `internal-tools`, sin `oidc` en el ALB para que entre la Pi). Al 2026-11-30: playground#456 y #406
      mergeados; la imagen `creditop/tempo:20665e6-internal` publicada (el job `production / push` falló: no hay
      `creditop/tempo` en el ECR de la cuenta legacy); #407 actualizado con ese tag y listo para revisión.
      Falta además: cargar el secret, que el ALB acepte la red de la oficina (hoy sólo 3 IPs, las de la VPN) y el token
      de servicio de la Pi. Termina cuando la Pi de la oficina pinte la TV desde el playground con la Mac apagada.
      Depende de: Dani — quitar la VPN del playground (dejar sólo Google; lo está validando) y crear lo de AWS.
- [ ] Dejar tempo andando en el playground. Al 2026-12-01 está desplegado (`tempo.playground.creditop.com`, sólo por VPN)
      pero sin sesión ni datos: el motor se caía por los husos horarios y el registro no decía por qué el 401
      (arreglado en https://github.com/Creditop-SAS/playground/pull/464, sin mergear), el secret `tempo` está vacío y el
      contenedor no llega al home para bajar su llave (sale por el NAT 3.133.27.39, que el ALB no acepta). Termina
      cuando la página muestre la pared con datos. Depende de: Dani — cargar el secret y que el contenedor llegue al home.
- [ ] Seguir el PR de seguridad sin VPN de todas las herramientas del playground
      (https://github.com/Creditop-SAS/playground/pull/465): la sesión de Google como única puerta. Termina cuando se
      mergee y se decidan sus seis pendientes (revocar sesiones, otro dominio para los servicios publicados…).
      Depende de: Dani — la revisión.
- [x] ~~Que `wall-pi` lea `/frames` por HTTPS con el token de servicio~~. Hecho el 2026-11-30: `--from https://…/frames`
      con libcurl; probado contra la herramienta en local con un token firmado como el del playground (19,5 cuadros/s).
- [ ] Instalar `libcurl4-openssl-dev` en la Zero (`sudo apt install libcurl4-openssl-dev`) y recompilar: sin eso queda
      sólo con TCP. Termina cuando `./build/wall-pi --from https://…` no diga «se compiló sin HTTPS».
      Depende de: Miguel o Dani — el `sudo` de la Zero.
- [ ] Apagar el ahorro de energía del WiFi de la Zero e instalar el servicio (`sudo ./install.sh … --no-panels`): las dos
      cosas piden root y `sudo` le pide contraseña al usuario `tempo`. Termina cuando la Zero arranque sola con el espejo
      después de reiniciarla. Depende de: Miguel o Dani — correr esos `sudo` (o darle a `tempo` sudo sin contraseña).
- [ ] Colgar los paneles y ajustar `wall-pi` mirándolos (`--led-slowdown-gpio`, el mapeo de la placa, el brillo, el
      orden de los paneles). Termina con la TV entera y en orden en los 12 paneles, sin parpadeo en cámara.
      Depende de: Miguel — comprar el hardware.

## Objetivo

Que la pantalla de notificaciones (#142) muestre casi en vivo lo que pasa en producción, sin tocar el código de
legacy. Tempo prueba la idea en local:

1. Trae de la base, por Redash y sólo lectura, lo que pasó cada minuto, y lo guarda en memoria.
2. Calcula las cifras leyendo sólo esa memoria.
3. Convierte cada fila nueva en un evento con su hora real, sobre el que corren reglas que avisan por Cockpit.

## Dónde se toca

- `tempo/`: el servidor en Go (`server/`), la consola (`bin/tempo`) y la interfaz (`src/App.vue`).
- `tempo/CLAUDE.md` explica el motor (fuentes, disco, consola, fondo y qué archivo hace qué); `tempo/panels.md`, los
  paneles y lo que se midió de ellos.
- Su registro en Cockpit: `cockpit/src-tauri/src/main.rs` (APPS), el ícono en `cockpit/shell/index.html`, la lista de
  avisos en `cmd/cockpit/notices.go` y el hook `cockpitTarget`.

## Cómo se ataca

- **Cada fuente a su ritmo** (20, en `tempo/server/sources.go`; `bin/tempo status` las lista): las de la base son los
  nombres cada hora, quién ya vendía cada 6 h, el mes cada 10 min y las solicitudes cada minuto, con 3 minutos de
  solape y deduplicadas por id; las demás alimentan paneles (atención, cartera, hitos, centrales, preaprobados…). La
  tabla con el ritmo de cada una, en `tempo/CLAUDE.md` §«Las fuentes».
- **La memoria guarda los últimos 32 días desde las 00:00** (`WindowDays`, ~40.000 solicitudes) y produce los eventos.
- **Las métricas y las reglas leen sólo la memoria.**
- **La primera carga sale marcada como «replay»**: se muestra, pero no avisa.
- **La pantalla es un canal de TV**: un PROGRAMA que se ve siempre (la «novela») y HITOS que lo
  cortan unos segundos cuando pasa algo grande (la «propaganda»). Cuando el programa lleva un rato sin novedades, la
  parrilla pasa a otro más dinámico (El estanque, Suben y bajan, La curva del día, Historias…) y vuelve al principal
  cuando llega algo. Los hitos hacen fila por prioridad (alta, media, baja), cada uno con sus segundos; se eligen en el sidebar derecho y se guardan en el canal (`/api/channels`).
- **Todo con nombres de tele** (en el código, en inglés): **canal** (`channel`) = programa principal + **parrilla**
  (`lineup`) + **boletines** (`bulletin`) + **hitos** (`milestone`); los programas van por género (En vivo, Mercado,
  Cartera, Alertas, Rankings, Historias) y los hitos por familia (Topes, Récords, Niveles). **Historias** (`stories`)
  cuenta lo que ya pasó: así va el año, hace un año y así empezó. La tabla completa, en `tempo/panels.md`.
- **Un momento es un HITO o no sale**: algo que pasa una vez en la historia y dice que Creditop creció. Quedan los topes
  del total de ventas, el nivel nuevo de ventas al día (el promedio de 7 días pasa 100, 150, 200, 300, 500…), los
  récords de día y de mes (ventas, solicitudes y plata), los clientes (cada 25.000), la plata colocada (cada
  $50.000 M), los comercios y ciudades que ya vendieron, los comercios y entidades vendiendo en un mismo mes, y lo
  grande de un comercio o entidad (desde 1.000 ventas; el mes récord de un comercio que ya vendía 300+). Da ~1,6 hitos
  por semana. El criterio vive en `tempo/server/levels.go` y `tempo/server/reach.go`; el detalle medido, en
  `tempo/panels.md` §«Fondos, momentos y mezclas».
- **La línea de tiempo es una semana fija que se corre con el scroll hasta el origen** (agosto de 2023), con una marca
  por hito; con el mouse encima, el tablero muestra ese momento (y sobre una marca, el hito gana a cualquier fondo).
- **Toda comparación es contra «lo normal», y no se rotula**: el promedio del mismo día de la semana en el mes en curso
  y el anterior (antes de hoy), hasta esa misma hora; el sábado 28-nov-2026, los 8 sábados de octubre y noviembre. Es la
  de por defecto en los seis paneles que comparan (El marcador, El estanque, La cinta, Suben y bajan, La pizarra y La
  curva del día) y en el Índice Creditop. Sólo se rotula lo que mide otra cosa: «SAB PASADO» y el récord a esta hora en
  El marcador, y «VS AYER» si el ritmo todavía no cargó.
  - **El récord del marcador es A ESTA HORA**: lo máximo que llevó cualquier día de toda la historia (desde agosto de
    2023, cualquier día de la semana) a esta misma hora; si hoy lo pasa, «RÉCORD!». En pantalla dice sólo «RÉCORD».
    Va minuto a minuto, de la base (una consulta cada 6 horas, ~1,8 s), porque hay tandas de desembolsos. El sábado 28
    a las 9:51: 96, del 9-feb-2026. Vale para el día de hoy: en un momento del pasado de la línea de tiempo no se muestra.
    Debajo del panel, una línea da el detalle: lo normal a esta hora (con cuántos días) y el récord con su fecha.
- **Lo que la pantalla no escribe lo explica «Cómo se lee la pantalla»**, debajo de cada panel: lo normal, la rayita y
  la punteada, RÉCORD, SAB PASADO, NUEVO, VS AYER, los colores, y canal, parrilla, boletín, hito e historia. Una
  convención nueva se agrega ahí, no en el tablero. Se abre y se cierra, y cada navegador recuerda cómo la dejó.
  - Sale del ritmo (`tempo/server/normal.go`): las ventas y las solicitudes de cada día de los últimos 95 días, de 15 en
    15 minutos, también por entidad y comercio, que se traen cada hora. Así existe también para un día viejo de la línea
    de tiempo y cuenta hasta el minuto exacto.
  - En Suben y bajan entran también los que suelen vender a esa hora y hoy no llevan nada (los que más bajan).
- **El tablero se pinta por píxeles y sólo lo que cambió** (2026-11-28, Miguel: «mirá qué optimizaciones harías»).
  Medido en Chromium, 20 s de un canal: pintar los 24.576 LEDs con `arc` + `fill` en cada cuadro era el 90 % del
  trabajo y dejaba el hilo ocupado ~35 %, con cuadros de hasta 300 ms; dibujar los paneles costaba menos del 1 %. Ahora
  el punto es una máscara calculada una vez, cada LED se escribe en un ImageData sólo si cambió de color y se sube el
  rectángulo que cambió; las costuras van por CSS encima (`tempo/src/LedBoard.vue`). Quedó en 4–8 % del hilo y el peor
  cuadro en ~10 ms, con el mismo dibujo (puntos redondos, apagados tenues, costuras).
  Después, el estado del tablero pasó a `shallowRef` y la mezcla arma su lista de hitos sólo cuando cambian los datos:
  el armado del canal y los proxies de Vue salieron del perfil (el script de un canal, de 3,5 % a 1,2 %).
- **Los récords, por escalones** (2026-11-28, Miguel: «felicitar cuando algo realmente superó un tope, escalonados»).
  Un récord cuenta sólo cuando llega por primera vez a una cifra redonda (`recordLadder`): «primer día con 500 ventas»,
  no «635, su récord era 634». De 221 marcas a 165; en 90 días, de 20 a 14.
- **Los momentos de los hitos, en disco** (2026-11-28, Miguel: «guardá en disco lo de los hitos para no rearmarlo al
  reiniciar»): `tempo/.data/milestone-moments.json`. La primera pasada después de reiniciar bajó de 41,7 s a 9 s (topes)
  y de 25 s a 15 s (crecimiento), con las mismas 165 marcas.
- **La TV** (2026-11-28): un canal con programación fija por reloj (de fábrica, El marcador y El estanque, 30 min cada
  uno), que se arma en el sidebar derecho («TV») y se ve en la línea de tiempo como franjas de color. El grupo del
  sidebar izquierdo «En vivo» pasó a llamarse «Canales»; la TV va arriba de todo, en su propio grupo, y sus franjas
  ocupan casi todo el alto de la barra.
  Por ahora la TV lleva sólo El marcador, El estanque y los hitos: sin boletines ni parrilla (paso a paso).
  Después, los demás canales también: ningún canal lleva boletines ni parrilla, y en Canales quedan El marcador y El
  estanque (La cinta pasó a Mercado; Cortina salió del sidebar).
- **Canal, propaganda y última hora** (2026-11-28): los tres conceptos de la tele. Los hitos se dicen «Última hora» en
  la interfaz. Y tres canales nuevos que viven todo el día: El latido (cada solicitud, un latido; cada venta, un pico),
  La semana (las ventas por hora de los últimos 7 días) y La carrera de hoy (las cinco entidades o comercios que más
  venden, corriendo).
  Después, La cascada: cuántas solicitudes entran, cuántas consultas se le hacen a Agildata, Mareigua, TusDatos y
  Experian y cuántas terminan en venta, hoy y en el mes (fuente nueva, `centrals.go`, cada 5 min).
  Corregida el mismo día: las centrales de identidad son una cadena de respaldo (Ágil Data → Mareigua → TusDatos), así
  que cuenta personas por el camino que hicieron, no consultas; Experian va aparte.
  Y El cielo: las entidades (o comercios) de hoy como estrellas, con una estrella fugaz en cada venta. El mapa de
  ventas por ciudad quedó afuera: las sucursales no tienen coordenadas en la base.
  Y el primero de CreditopX, Los preaprobados: cada persona que el motor evaluó hoy es un punto (verde preaprobada,
  rojo sin perfil, dorado si compró), y por entidad (`users_category_log`, cada 5 min).
  Y El embudo de CreditopX: entran → evaluadas → preaprobadas → eligieron CreditopX → compraron (hoy: 660 · 465 · 421
  · 56 · 39; la caída grande es de preaprobada a elegir).
  El estanque sumó la hoja PREAPROB. entre ENTRAN y ENTIDAD: cada preaprobación de CreditopX salta ahí a la hora en que
  pasó (fuente nueva de un minuto).
  Con eso, El embudo de CreditopX salió del sidebar (lo cubre el estanque).
- **El barrido de canales** (2026-11-28, tarde): un canal se mueve con cada solicitud o venta y compara contra lo
  normal. Quedan cinco (El marcador, El estanque, La curva del día, La cinta, El latido); La pizarra, La carrera de hoy,
  El cielo, Índice Creditop y La semana pasaron a propagandas del día, y Los preaprobados y La cascada a un grupo nuevo
  de propagandas, «CreditopX y centrales». Después se les dio lo normal a esos dos y a la hoja PREAPROB. del estanque
  (las mismas fuentes repiten su cuenta sobre los días normales hasta esta hora).
  Y dos canales más con esa vara: Hora por hora (cada hora de hoy contra su normal) y Las últimas (las últimas cinco
  ventas, como un tablero de salidas).
  Y El pronóstico: a cuánto va a cerrar el día si sigue a este ritmo, contra el cierre de un día normal.
  Y Las vitrinas: los doce comercios que más venden hoy, uno por panel físico, que se encienden con cada solicitud y venta.
  Y El mosaico: cada solicitud de hoy es un punto (gris entró, azul eligió entidad, dorado se vendió).
  Y Las ventanillas: Las vitrinas, del lado de las entidades.
  Repaso de los canales: «Cómo se lee la pantalla» muestra arriba lo propio del canal abierto (`read` de cada panel), Las
  últimas pasó a diez ventas en dos columnas, Hora por hora lleva la cifra sobre cada barra, y salieron El cierre del día
  e Índice Creditop por repetir.
- **La TV, con los once canales** (2026-11-28): turnos de 2 y 3 minutos (una vuelta de 24), con un fundido de 1,2 s en
  vez del zapping; la última hora corta igual.
- **Las propagandas** (2026-11-28): entran en el cambio de canal, una de 12 s: por suceso (venta más grande del día,
  cambia el líder, alguien dobla su normal, mejor hora de la semana, mejor día del mes; `tempo/server/promos.go`) o, si
  no pasó nada, una de reloj cada 6 cambios. Las frecuencias se simularon con 28 días guardados antes de elegir.
  Segunda tanda: suman la ciudad que pasa a ir primera, cada 100 preaprobadas de CreditopX y cada crédito a paz y
  salvo; el recaudo quedó por reloj y En la cancha salió. Tercera tanda: Volvió (vende alguien que no vendía hace 7+
  días), una ráfaga de 8 ventas en 10 minutos y «hoy ya vendió lo de un día normal entero». Cada propaganda por suceso abre con una tarjeta que dice qué pasó; El pronóstico muestra la racha
  de días sobre lo normal; y hay pruebas guardadas (`make tempo-test`). Dos propagandas más por reloj: Los montos (qué rangos se
  piden hoy contra lo usual) y La velocidad (cuánto tarda de solicitud a venta). El rango de cada gráfica: lo que por día es ruido pasó a 7 días (las
  pastillas de Las vitrinas y Las ventanillas, Los montos y La velocidad): las ventas de un comercio en un día se alejan
  ±50 % de su normal por azar, y en 7 días, ±23 %. Después también Suben y bajan, La cinta y El mapa del día. La cascada y Los preaprobados quedaron
  por día pero mostrando la tasa en puntos contra la usual (son estables: ±2 puntos por día), y dos sucesos piden más
  evidencia (venta más grande desde la venta 21; «dobla su normal» con 10 ventas). Por tipo de comercio (2026-11-30): Las industrias (ventas de 7
  días por industria) y La conversión (qué parte de las solicitudes se vende, por industria), con la industria que cada
  comercio tiene en la base. Y dos más: Quién presta (entidades de terceros, CreditopX y delegada,
  en 7 días) y La concentración (cuánto pesan los cinco comercios más grandes). El sidebar izquierdo quedó por cómo entra cada cosa: TV, Canales (en el
  orden de la TV), Propagandas «Cuando pasa algo» (con su suceso escrito) y «Por reloj», y Última hora.
- **Los programas, por clase** (2026-11-28): el sidebar va de lo que puede estar todo el día a lo que se mira aparte:
  TV, Canales (El marcador, El estanque, La curva del día, La cinta, La pizarra, Índice), Propagandas (del día, del año
  y la historia, buenas noticias de la cartera), Hitos, Para mirar aparte (avisos internos, operación, cartera y mora) y
  Pendientes. La TV sigue con El marcador y El estanque: lo siguiente es ver cómo se encadenan los canales y las
  propagandas.
- **Las montañitas de la barra, precargadas** (2026-11-28): toda la historia hora por hora en disco
  (`tempo/.data/activity-hourly.json`) y una sola vez a la interfaz. El scroll redibuja en 32 ms sin consultar nada
  (antes, ~1,3 s por semana nueva).
- **El pasado en disco, para el hover** (2026-11-28): un día viejo tardaba ~9 s en armarse (Redash, ~2,4 s por consulta)
  y el tablero se quedaba quieto. Ahora las solicitudes y el ritmo de cada fecha cerrada se guardan en
  `tempo/.data/request-days/` y `pace-days/` (un trabajo de fondo, una vez), quién ya vendía sale de las primeras ventas
  y los días de al lado se preparan de fondo: un día viejo se arma en 10 ms y el scroll con el mouse encima no espera.
- **Las marcas no desaparecen al reiniciar**: si la lista llega vacía (los hitos todavía cargando), se vuelve a pedir a los
  10 s en vez de a los 5 min.
- **La línea de tiempo, siempre en vivo** (2026-11-28, Miguel: «quitar el play y la velocidad, eso ya lo hace el hover;
  la perillita que uno corre tampoco hace falta»). El pasado se mira pasando el mouse y la semana se corre con el scroll.
- **Menos consultas a Redash** (2026-11-28). Medido: las fuentes suman ~345 s de consultas por hora y la de los topes
  sola, ~30 s cada 10 min. De esos 30 s, ~7 s eran de hitos retirados (que se consultaban y se descartaban) y ~15 s de los
  hitos del crecimiento. Lo retirado ya no se consulta (`unlessRetired`) y el crecimiento pasó a su propia fuente, cada
  30 min (`loadReachSource`): un hito que llega hasta 30 min tarde igual corta, porque el canal toma como nuevo lo de las
  últimas 2 h.
- **La pared, de Tempo a los paneles** (2026-11-30, Miguel: «la Pi sólo recibe, como un televisor de antes; así los
  cambios se hacen en el servidor»). Tres piezas:
  - **El que dibuja** (`tempo/wall/render.mjs --out serve`, que `make tempo` levanta solo): la TV con el mismo
    `panels.js`, sin navegador, a 20 cuadros por segundo.
  - **El envío** (`tempo/wall/frames.mjs`): por TCP, un cuadro completo cada 2 s y entre medio sólo lo que cambió,
    comprimido. ~30 kbps con la TV quieta, ~180 en un fundido, contra 11.800 sin comprimir.
  - **El programa de la Pi** (`tempo/pi/`, `make tempo-pi`): un solo binario en C++ que recibe, arma, comprueba con
    el CRC y prende los LEDs con `rpi-rgb-led-matrix`. En la Pi no hace falta Node. Se prueba sin la Pi: en la Mac
    sale a la terminal o a un PNG, y `make tempo-pi-arm` lo compila como en la Pi (Debian ARM en Docker, con la
    librería real, fija en un commit).
  - **La clave y el kit**: abierta a la red, la pared servida pide una clave y sin ella no escucha; `tempo/pi/install.sh`
    deja `wall-pi` como servicio con su configuración. Todo en `tempo/pi/README.md`.
  - **El espejo** (`wall-pi --mirror 8080`): la Pi sirve lo que armó a cualquier navegador de la red, que lo dibuja como
    los 12 paneles. Así el PC hace de panel y se prueba la cadena entera (servidor → WiFi → Pi) sin paneles.
  - **Dónde va el servidor** (2026-11-30, Miguel: «¿la parte del servidor sería en el playground, o dónde?»).
    Recomendado: **el playground compartido**. Hoy dibuja la Mac de Miguel, y si se duerme la pared se queda quieta. En
    el playground corre siempre, en la red de AWS que llega a Redash, con la llave de sólo lectura en su secreto, y lo
    mantiene infra. La Pi de la oficina sólo sale hacia afuera: no hay que abrir puertos en la oficina. Lo que cambia:
    - el playground sólo publica HTTPS por un balanceador (no hay TCP crudo), así que la Pi lee `/frames` por HTTPS, como
      la pestaña Raspberry, y `wall-pi` necesita un cliente HTTPS (libcurl) en vez del TCP de ahora;
    - entra con un token de servicio del playground (`Authorization: Bearer`), que vence a los 90 días y hay que renovar;
    - el balanceador corta una conexión que pasa 60 s sin datos: el stream manda 20 mensajes por segundo, no le pasa;
    - una sola réplica, porque la memoria de Tempo vive en el proceso (igual que forecast con su caché de Redash).
    Lo que falta saber, y es de infra: si el balanceador se alcanza sin VPN. El repo del playground se contradice
    (canon y tracer dicen que sólo por VPN; los ganchos del home lo dan por público) y la Pi no va a tener VPN.
  - La pestaña **Raspberry** de Tempo muestra lo que llega por la red, y su sidebar derecho, el stream mensaje por
    mensaje.
  - El hardware recomendado (Pi 4, placa adaptadora, dos cadenas de 6, fuente de 5 V y ~60 A) está en
    `tempo/wall/README.md`, sin probar.

## Lo que se evaluó y NO se eligió

- **El servidor de la pared en un equipo de la oficina** (un mini PC, o la misma Pi 4 corriendo Tempo y el dibujo): el
  equipo necesitaría llegar a Redash, que según el tracer del playground es interno y sin VPN da timeout, y tener la
  llave de producción en un aparato de la oficina. Y la Pi dejaría de ser «sólo recibe». Queda como plan B si el
  playground no se alcanza sin VPN. (2026-11-30)
- **TCP crudo desde el playground**: no hay balanceador de red ni puertos que no sean HTTPS; todo pasa por el ALB.

- **Capturar el evento en el código de legacy.** No hay un punto único donde cambie una solicitud: el paso a 11 se
  escribe en más de 20 lugares de los dos monolitos. Lo que sí lo ve todo es la base (#142, bloque de arquitectura).
- **Redis o Postgres para guardar.** Con este volumen alcanza la memoria del proceso. Las consultas grandes tardan entre
  1 y 2,3 s, así que se repiten en vez de acumular (#142).
- **RxGo.** Con goroutines, un ticker y un slice ordenado alcanza; RxJS podría tener sentido del lado de la TV, no acá.
- **Contadores incrementales** («2.000 + lo que entró después»). Se descuadran cuando una solicitud cambia después
  (llega a 11 más tarde, o sale de Autorizada). Las métricas se recalculan sobre la ventana.

- **Los momentos del día a día** (primera venta de cada comercio, entidad, ciudad, app o e-commerce; cada alianza
  nueva; los topes de cada mes de solicitudes, ventas, monto, pagados y recaudo; un comercio que llega a 100 ventas).
  Daban ~18 marcas por semana y no eran algo que celebrar. Los paneles siguen en el código (`RETIRED_MOMENTS`).
- **El crédito más grande de la historia como hito.** Los datos no sirven: en mayo de 2026 aparece uno de $1.064 M.
- **El zoom de la línea de tiempo** (de 3 h al origen): se cambió por la semana fija con scroll, que se lee mejor.
- **Otras bases para comparar.** Medido en prod con las ventas de cada día desde junio de 2026: un día normal se aleja de
  su comparación ±34 % contra el mismo día del mes pasado, ±24 % contra todos los días del mes actual y el anterior
  (y todos los domingos salían −57 %: el domingo vende un tercio), ±23 % contra ayer (y los lunes salían +150 %), ±18 %
  contra el mismo día de la semana pasada, y ±14 % contra el mismo día de la semana (de las 4 semanas anteriores, o del
  mes actual y el anterior, que es la que quedó). El mejor día de la historia (913 ventas, el 31-oct-2025) dejaría todo
  en rojo; como dato chico («RÉCORD 913») tampoco servía, porque es el día entero: es un hito o una historia.
- **El récord a esta hora por tramos de 15 minutos** (del ritmo de toda la historia): con las tandas de desembolsos
  erraba (83,5 donde eran 89 el 9-feb-2026 a las 9:49). Va minuto a minuto, de la base.
- **Escribir en el tablero qué es cada cifra** («VS UN SAB NORMAL», «RÉCORD A ESTA HORA»): se ve todo el tiempo y quita
  espacio; las convenciones van en «Cómo se lee la pantalla».
- **Cada récord, aunque supere al anterior por una venta**: el día récord salía cuatro días seguidos (28 al 31-oct-2025)
  y los meses récord de un comercio decían «635, su récord era 634». Se celebran los escalones.
- **El play, la velocidad y la perilla de la línea de tiempo**: el hover ya muestra cada momento a la velocidad del mouse,
  y lo que se ve no cambia tanto como para reproducirlo.
- **Sacar «lo normal» de la memoria.** Guarda 32 días: alcanzaba para 4 semanas, no para dos meses, y no servía para los
  días viejos de la línea de tiempo.

## Lo que NO entra

- Escribir en cualquier base o tocar legacy.
- El servicio de la TV, que se arma con Dani.

## Cómo se comprueba

    make tempo-test     # el servidor y la TV sin navegador (turnos, propagandas, última hora)
    go test ./tempo/server
    curl -s localhost:5257/api/state | jq '.metrics.values | {sales_today, sales_normal, normal_days}'
    make tempo ONCE=1
    bin/tempo status · bin/tempo events --type first_sale
    make tempo-pi OUT=none          # el programa de la Pi contra la pared servida: cuadros/s, kbps, 0 descartados
    make tempo-pi-arm               # el mismo, compilado como en la Pi (Docker ARM, con la librería de los paneles)
    # el costo del tablero: % del hilo principal y el peor cuadro en 10 s (script en la pila del 2026-11-28)

## Referencias

- La tarea de la pantalla: `paneles` (#142).
