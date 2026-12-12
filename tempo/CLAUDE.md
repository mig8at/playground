# tempo — el motor de tiempo de la pantalla de notificaciones

**Para qué existe:** que la pantalla de la oficina (tarea #142, Paneles) muestre casi en vivo lo que pasa en producción,
sin tocar el código de legacy. Tempo trae de la base, por Redash y **sólo lectura**, lo que pasó cada minuto, lo guarda
**en memoria** y, encima de esa memoria, calcula las cifras y corre las reglas («avisame cuando Finandina haga su
primera venta»). Es la tarea `tempo` (nivel miguel). El servicio de verdad, el que alimente la TV, se arma después con
Dani en el playground compartido; Tempo es donde se prueba la idea.

`make tempo` (UI :5256 · API :5257) o la app Tempo de Cockpit. `make tempo ONCE=1` hace una pasada por consola.
`make tempo-test` corre las pruebas (el servidor con `go test` y la TV sin navegador).

**Este archivo es el motor**: qué trae, de dónde y cada cuánto, qué guarda en disco, la consola, el servicio de fondo y
qué archivo hace qué. **Lo que se VE** —el tablero LED, la pared y la Raspberry Pi, canales y programas, «lo normal», los
hitos, la línea de tiempo, Papel y El estanque— está en [`panels.md`](panels.md).

## La idea: memoria que se llena sola, y todo lo demás lee de ahí

    Redash (prod, sólo lectura) ──cada fuente a su ritmo──► MEMORIA ──► métricas (sólo leen la memoria)
                                                               │
                                                               └─ cada fila nueva = un EVENTO con su hora real ──► reglas ──► aviso de Cockpit
                                                                                                                 └─► /api/stream (SSE, en vivo)

- **La ventana** son las solicitudes de los últimos 32 días desde las 00:00 (Bogotá; `WindowDays`, en
  `server/memory.go`): ~40.000 filas, ~4 s al arrancar (antes, 8 días; y al principio, desde ayer). Al cambiar el día se
  corre sola. Lo más viejo que eso no está en la memoria: lo arma la línea de tiempo con lo guardado en disco (abajo).
- **Los eventos** (`server/memory.go`): `request.created`, `sale` (cuando aparece su `disbursed_at`, una sola vez),
  `first_sale.lender`, `first_sale.merchant` y `rule.fired`. Cada uno con la hora de la base, no la de la consulta.
  Los de la primera carga salen marcados `replay`: se listan, no avisan.
- **Las métricas** (`server/metrics.go`) se calculan sólo con la memoria: hoy, última hora, ayer a esta hora, el mes y
  los tops del día. Sus nombres son los que usa una regla de umbral.
- **Las reglas** (sin interfaz desde el 2026-11-27, Miguel: «quitá la sección Reglas, no la veo útil»; siguen en el
  servidor y por `bin/tempo rule …`. `server/rules.go`, guardadas en `tempo/.data/rules.json`): `first_sale` · `sale` · `request` (con
  parte del nombre de la entidad o del comercio) y `threshold` (una métrica llega a un valor: una vez por día). `--once`
  la apaga después de cumplirse. Avisan por `lib/notice` (importante, con sonido). El aviso abre
  `cockpit://tempo/#/live/rule.fired` (`server/main.go`): los eventos en vivo filtrados a las reglas que se cumplieron
  (`#/live/<tipo>` filtra por cualquier tipo de la barra de En vivo; hasta el 2026-12-12 apuntaba a `#/rules/<id>`, que
  ya no tenía vista).

⚠ **La hora**: la base guarda en Bogotá aunque MySQL corre en UTC (F-183). Las consultas no usan `NOW()`: las horas van
como texto armado en Go, en Bogotá.

## Las fuentes: qué trae y cada cuánto

Cada fuente es una consulta a Redash (prod) que se repite a su ritmo; la lista vive en `server/sources.go` (`sources()`)
y `bin/tempo status` dice cuándo leyó cada una, cuánto tardó, cuántas filas trajo y si falló. Todas pasan por
`ValidateReadOnly`, con el mismo conector de `bin/pg sql`.

| fuente (id) | cada | qué trae | dónde |
|---|---|---|---|
| `names` | 1 h | `lenders` y `allieds` (id → nombre) | `sources.go` |
| `baseline` | 6 h | entidades y comercios con alguna venta ANTES de la ventana: sin esto, la primera carga anunciaría como «primera venta» la de Addi | `sources.go` |
| `month` | 10 min | solicitudes y ventas del mes (no caben en la ventana) | `sources.go` |
| `requests` | 1 min | lo nuevo desde la última hora vista, con 3 min de solape (deduplicado por id) | `sources.go` |
| `tops` | 10 min | los tops del año | `sources.go` |
| `history` | 6 h | la historia, mes a mes | `sources.go` |
| `pace` | 1 h | el ritmo de los últimos 95 días (de 15 en 15 minutos) | `sources.go` |
| `record-curve` | 6 h | el récord a cada minuto del día, de toda la historia | `normal.go` |
| `attention` | 10 min | lo que pide mirar: sin uso, sin venta, que frenan, el trimestre | `attention.go` |
| `lives` | 6 h | comercios y entidades en el tiempo: la carrera del año, mes a mes | `attention.go` |
| `portfolio` | 10 min | la cartera CreditopX: mora, recaudo, la noche, vouchers | `portfolio.go` |
| `firsts` | 1 h | la primera venta de cada entidad y de cada comercio | `firsts.go` |
| `markers` | 1 h | los hitos de la línea de tiempo (primeras compras en la app y por e-commerce) | `markers.go` |
| `milestones` | 10 min | los topes: del total de ventas, de cada comercio, de la app y de créditos pagados | `milestones.go` |
| `reach` | 30 min | los hitos del crecimiento: clientes, plata colocada, comercios, ciudades, mes récord en plata | `reach.go` (su carga, `loadReachSource`, está en `milestones.go`) |
| `activity-history` | 1 h | las montañitas de la barra: solicitudes y ventas de cada hora desde el origen (en disco) | `activity_history.go` |
| `centrals` | 5 min | las consultas a las centrales de riesgo, hoy y en el mes | `centrals.go` |
| `preapproved` | 5 min | los preaprobados de CreditopX de hoy (personas evaluadas, con perfil y que compraron) | `creditopx_preapproved.go` |
| `preapproved-times` | 1 min | la hora de cada preaprobación de CreditopX de hoy (para El estanque) | `creditopx_preapproved.go` |
| `app-sales` | 10 min | las compras desde la app | `group4.go` |

Además, **a pedido** (no a ritmo fijo): la memoria de un día viejo (`day_memory.go`) y las fotos de la línea de tiempo
(`timeline.go`), que se precargan de fondo de la más nueva a la más vieja, con una pausa entre una y otra para no cargar
Redash. Cómo las usa la interfaz: [`panels.md`](panels.md) §«La línea de tiempo».

## Lo que guarda en disco (`tempo/.data/`, fuera de git)

La memoria de 32 días NO se guarda: al reiniciar se rearma desde Redash. Lo que sí queda en disco, y se lee al arrancar:

| archivo | qué es | quién lo escribe |
|---|---|---|
| `rules.json` | las reglas y cuándo se cumplieron (lo que ya avisó no vuelve a avisar) | `rules.go` |
| `goals.json` | la meta de cada mes (ventas y monto), cargada a mano; no existe hasta la primera | `goals.go` |
| `channels.json` | los canales de la TV (`mixes.json` es el archivo de antes, que se lee si falta el nuevo) | `channels.go` |
| `milestone-moments.json` | el instante de cada hito ya encontrado (la venta número N, la que llevó a un escalón): no se vuelve a pedir a Redash al reiniciar | `moments_store.go` |
| `activity-hourly.json` | las solicitudes y ventas de cada hora desde el origen (las montañitas de la barra) | `activity_history.go` |
| `request-days/<fecha>.json.gz` | las solicitudes que entraron o se vendieron cada fecha cerrada, con lo que usa un día viejo | `request_days.go` |
| `pace-days/<fecha>.json` | el ritmo de cada fecha cerrada, para «lo normal» de un día viejo | `pace_days.go` |
| `snapshots/` | las fotos de la línea de tiempo de las horas y los días que ya terminaron (las de la hora o el día en curso, no) | `timeline.go` |
| `wall-token` · `wall-certs/` | la clave y los certificados de la pared LED (`make tempo-wall-token`, `make tempo-wall-cert`) | el Makefile y `tempo/pi/cert.sh`, no el servidor |

Medido el 2026-12-12: 33 MB en total (snapshots 15 MB, request-days 10 MB con 1.227 fechas desde el 2023-08-01,
pace-days 7,3 MB). Nada se poda.

## La consola: `bin/tempo` (para Miguel y para un agente)

Habla con la API: la memoria vive en el servidor (sin él no hay nada que leer). Todo acepta `--json`. La ayuda entera:
`bin/tempo help`.

| comando | contesta |
|---|---|
| `bin/tempo status` | qué hay en la memoria y cómo le fue a cada fuente (cuándo leyó, cuántas filas) |
| `bin/tempo metrics` | los números de hoy, de la última hora y del mes, y los tops del día |
| `bin/tempo events [--n 20] [--type sale\|request\|first_sale\|rule]` | lo último que pasó, con su hora real en la base; con la fecha delante (`11/12 13:53:00`) si no es de hoy. En `--json`, `at` entero |
| `bin/tempo rules` | las reglas, prendidas o no, y cuándo se cumplieron |
| `bin/tempo rule add --when first-sale\|sale\|request\|threshold …` | una regla nueva: `--lender` o `--merchant` con parte del nombre; `threshold` con `--metric` y `--value`; `--once`, `--name`. Avisa por Cockpit |
| `bin/tempo rule off\|on\|rm <id>` | apagarla, prenderla o borrarla |
| `bin/tempo goal [--sales 5000] [--amount 30000] [--month 2026-11]` | la meta del mes: ventas (créditos) y monto en MILLONES de pesos; sin opciones, la muestra. La usan los paneles de meta y de proyección |
| `bin/tempo refresh` | que lea ya, sin esperar su turno |
| `bin/tempo watch` | los eventos en vivo, a medida que entran (Ctrl-C para salir) |

Las métricas que acepta `threshold`: `requests_today` · `sales_today` · `requests_last_hour` · `sales_last_hour` ·
`requests_yesterday` · `sales_yesterday` · `requests_month` · `sales_month`.

## De fondo: corre aunque Cockpit esté cerrado

**Corre de fondo desde el 2026-11-27** (Miguel: «que Tempo corra aparte, sin necesidad de Cockpit para estar prendido»).
`make tempo-install` lo instala: un LaunchAgent (`com.creditop.tempo`, binario `tempo/bin/tempo`, log
`~/Library/Logs/tempo.log`) que lee, avisa y precarga el pasado aunque Cockpit esté cerrado. `make tempo-status` dice si
corre; `make tempo-uninstall` lo saca (las reglas se quedan).

- Cuando Cockpit abre la app, su copia del servidor espera el puerto (`launchagent.Listen`) y la interfaz usa la API de
  fondo.
- Para que tome un cambio en el servidor: `bin/cockpit restart tempo --wait`, que recompila y recarga el de fondo.
- ⚠ Al instalarlo con Cockpit ya abierto, la copia de Cockpit tenía el puerto y el de fondo esperaba. Se pasó al de
  fondo frenando sólo el proceso que escuchaba en :5257, por su número.
- ⚠ **El motor tiene una copia en el playground compartido** (`tools/tempo`, rama `feat/tempo`: `tempo/server` →
  `core/`, `tempo/src/led` → `wall/led`), la que sirve los cuadros a la pared de la oficina. Un cambio al motor se hace
  acá y se copia allá: [`panels.md`](panels.md) §«Los paneles del tablero LED» (el servidor de la pared en el
  playground).

## Medido (2026-11-26, contra prod)

- La fuente de Redash va al segundo (la última solicitud tenía 1 s) y cada consulta tarda ~1–2 s; la carga entera al
  arrancar, ~10 s.
- Una pasada: 2.477 solicitudes en la ventana, 636 nombres, 121 entidades y 194 comercios que ya vendían; hoy 1.121
  solicitudes y 172 ventas a las 18:18. Ese día salieron dos primeras ventas reales (Crediteame y Wifiredes).
- Banco Finandina (149) no tenía ninguna venta en prod. La regla «Primera venta de Finandina» se borró el 2026-11-27 (Miguel: «ya lo hace el momento de primera venta»): su primera venta la muestra el momento de primera venta de una entidad.

(Ese día la ventana era más corta; hoy es de 32 días, arriba.)

## Lo que NO es

- No escribe en ninguna base ni toca legacy: cada consulta pasa por `ValidateReadOnly`.
- No guarda la memoria de 32 días: al reiniciar la rearma desde Redash (~10 s la carga entera, medido el 2026-11-26).
  **Sí guarda en disco** lo que no cambia o lo que
  carga Miguel (las reglas, la meta, los canales, los momentos de los hitos, el pasado por hora y por fecha y las fotos
  de la línea de tiempo: la tabla de arriba), así que un reinicio no vuelve a pedir el pasado.
- No es el servicio de la TV: es el motor para probar qué se calcula y qué se avisa antes de llevarlo al playground.
- No es Sentinel: los dos leen de Redash las solicitudes y ventas de hoy y del mes, cada uno con su consulta, y sus
  números difieren por unas pocas filas (el 2026-12-12, al mismo tiempo, el mes: 11.975 solicitudes y 1.672 ventas en
  Tempo contra 11.949 y 1.674 en `bin/sentinel month`; revisión de esa fecha en la tarea `miguel`).

## Cómo está construido

El servidor es un solo paquete Go (`tempo/server`, 36 archivos y 4 pruebas). Cada archivo abre con un comentario que dice
qué hace, por qué y lo que se midió: leelo antes de tocarlo.

| grupo | archivos | qué hacen |
|---|---|---|
| **el motor** | `main.go` | la API (`/api/state`, `/api/metrics`, `/api/events`, `/api/stream` SSE, `/api/day`, `/api/activity`, `/api/markers`, `/api/goal`, `/api/channels`, `/api/rules`, `/api/refresh`), las pasadas, los avisos de las reglas, los flags (`-serve`, `-once`, `-install`, `-uninstall`, `-status`) y el LaunchAgent |
| | `sources.go` | la lista de fuentes con su ritmo y las consultas base (nombres, quién ya vendía, el mes, las solicitudes, los tops, la historia, el ritmo) |
| | `memory.go` | la memoria de 32 días y los eventos que produce cada fila nueva |
| | `metrics.go` | las métricas, sólo con la memoria |
| | `rules.go` · `goals.go` · `channels.go` | las reglas, la meta del mes y los canales de la TV, cada uno guardado en su JSON |
| | `cli.go` | la consola (`bin/tempo` compila este paquete y lo corre con el comando) |
| **el pasado y la línea de tiempo** | `timeline.go` | las fotos de lo que no sale de la memoria (atención, cartera, el mes, el año), por hora en los últimos 7 días y por día más atrás, precargadas y en disco |
| | `day_memory.go` | la memoria de UN día viejo, a pedido (el día y el anterior, más su ritmo), con las últimas 40 en memoria; lee del disco si `request_days.go` ya guardó esas fechas |
| | `request_days.go` · `pace_days.go` · `activity_history.go` | lo guardado por fecha: las solicitudes, el ritmo y la actividad por hora desde el origen |
| | `normal.go` | «lo normal» por defecto (el mismo día de la semana en el mes en curso y el anterior) y la curva del récord |
| **los hitos y los momentos** | `milestones.go` | los topes del total de ventas, de cada comercio, de la app y de créditos pagados; también la carga de la fuente `reach` |
| | `levels.go` · `records.go` · `reach.go` | qué es un hito (los escalones, el nivel de ventas al día), los récords y los hitos del crecimiento (clientes, plata colocada, comercios, ciudades) |
| | `request_milestones.go` · `sales_month.go` · `paid_off.go` · `alliances.go` · `city_collect.go` | los momentos del mes (solicitudes, ventas y monto, créditos pagados), los topes de cada entidad, el mes récord de un comercio, las alianzas nuevas, la primera venta en una ciudad y los topes de recaudo |
| | `firsts.go` · `markers.go` · `stories.go` · `promos.go` | la primera venta de cada entidad y comercio, las marcas de la línea de tiempo, las historias y las propagandas por suceso |
| | `moments_store.go` | los instantes de los hitos ya encontrados, en disco |
| **los paneles con fuente propia** | `attention.go` · `portfolio.go` · `centrals.go` · `creditopx_preapproved.go` · `group4.go` | atención y comercios y entidades en el tiempo, la cartera CreditopX, la cascada de las centrales, los preaprobados de CreditopX y las compras desde la app |
| | `industries.go` · `spread.go` · `extra.go` | las industrias, los montos y la velocidad, y los paneles que salen de la memoria (la venta más grande, el ticket promedio, por ciudad…) |
| **las pruebas** | `memory_test.go` · `levels_test.go` · `promos_test.go` · `cli_test.go` | el solape sin eventos repetidos, los récords por escalones y los momentos que sobreviven a un reinicio, los sucesos del día, la fecha de un evento viejo en la consola |

Fuera del servidor:

| pieza | dónde |
|---|---|
| la interfaz: paneles, en vivo, Raspberry y El estanque (las reglas ya no tienen sección) | `src/App.vue` y sus vistas (`LedBoard.vue`, `Pond.vue`, `Raspberry.vue`, `RaspberryStream.vue`, `PaperView.vue`), con la base de `tools/ui` (`make style-sync`) |
| los paneles y la TV (el mismo código en el navegador y en la pared) | `src/led/panels.js` · `src/led/engine.js` (prueba: `src/led/tv.test.mjs`) |
| la pared sin navegador y la Raspberry Pi | `wall/` (`make tempo-wall`, `tempo-wall-serve`, `tempo-wall-receive`) · `pi/` (`make tempo-pi`, `tempo-pi-arm`): [`panels.md`](panels.md) |
| la consola | `bin/tempo` → `server/cli.go` (lo compila a `~/.cache/my-tools/tempo` cuando cambia el código) |
