# ariete — el banco de pruebas de seguridad

**Para qué existe:** encontrar fallas de seguridad y de reglas de negocio en el código de Creditop antes que alguien de
afuera, atacando NUESTRO backend local encerrado. Productiza lo que la tarea #160 «Vulnerabilidades» hizo a mano con
scripts el 2026-12-20 (Miguel: «simular ataques para encontrar esas fallas que ahorita hacemos creando scripts», que se
vea cómo se procesa y sin botones). Es la tarea `ariete` (#161, nivel miguel); el plan entero está en
`tablero/tasks/ariete/artifacts/plan.md`.

`make ariete` (UI :5284 · API :5285) o la app **Ariete** de Cockpit. Por consola: **`bin/ariete status [--json]`**. Las
pruebas: `go test ./ariete/...`.

## Hoy (fase 0): el candado del laboratorio

Todavía no hay pruebas. Lo que hay es lo que las va a hacer seguras: **el candado**, cinco condiciones que tienen que
cumplirse para que Ariete corra algo. Si falla una, no corre nada. **No hay forma de saltárselo**, ni por variable de
entorno: a diferencia del harness, que tiene `HARNESS_EGRESS=0`.

| condición | qué mira | si falla |
|---|---|---|
| Ambiente local | `E2E_TARGET` vacío o `local` en el proceso (lo heredarían los ejecutores) | `unset E2E_TARGET` |
| Sumidero en encierro | `harness/bin/egress status --json`: `harness-egress` arriba y en `seal`; `seal_allow` VACÍO en `harness/egress/config.json` y en el que lee el sumidero (`harness/.runs/egress/config.json`) | `make harness-egress CMD=seal` |
| Backend enchufado al sumidero | `legacy-backend-laravel.test-1` corre, el sumidero lo mira y su `resolv.conf` tiene SÓLO el nameserver del sumidero (el respaldo `127.0.0.11` del modo vigía lo abre) | `make harness-egress CMD=up` |
| Mimic de la Mac | `harness/.mimic.json` en `local`, `127.0.0.1:8131/health` contesta, ninguna variable del `.env` del backend va a `mimic.creditop.com` y alguna va a `host.docker.internal:8131` | `make harness-mimic USE=local` |
| Base local | `DB_HOST` del `.env` del backend y del entorno del contenedor (que le gana) es `mysql`, el contenedor o la Mac; sin `DATABASE_URL` ni `DB_URL` | revisar el `.env` del backend |

- **Por qué `seal_allow` tiene que estar vacío**: lo que está ahí sale a internet aunque el modo sea encierro. Para el
  harness es una excepción razonable; para una herramienta que ataca, no.
- **Sólo lee.** No prende el sumidero, no levanta Mimic, no toca el `.env`: dice qué falta y con qué se arregla.
- **Lo que no ve**: el sumidero ataja por DNS (y corta en 80/443/8080/8443 lo que le llega). Un código que se conecte a
  una IP escrita a mano, sin preguntar un nombre, no pasa por él. Los límites del sumidero están en
  [`harness/CLAUDE.md`](../harness/CLAUDE.md).
- `ariete/lock` repite cuatro constantes de `harness/pkg/egress.ts` (el nombre del sumidero, su red, su IP y la marca
  del `resolv.conf`): `TestConstantsMatchTheHarness` falla si egress.ts las cambia.

## La pantalla: sólo mira

Sin botones de trabajo. El servidor mide el candado cada 3 s y lo transmite por SSE (`/api/events`); la pantalla lo
pinta:

- **al centro, el candado**: cerrado (verde) o abierto (rojo), cada condición con lo que dijo y, si falla, el comando que
  la arregla. Si la última medición tiene más de 15 s, avisa que puede estar vieja.
- **a la derecha, las salidas**: lo que el sumidero anotó en la última hora (`harness/bin/egress report`), con los mismos
  veredictos: ✗ atajado · ⚠ nuevo · ✓ conocido · · sólo consulta (MX, TXT). Se relee cuando cambia
  `harness/.runs/egress/egress.jsonl` y cada minuto.
- **abajo, la actividad**: lo que CAMBIÓ desde que arrancó el servidor (una condición que se cayó o volvió, un destino
  nuevo o atajado de nuevo). Una medición igual a la anterior no deja renglón. Vive en memoria, los últimos 200.

Los eventos del SSE: `lock` (cada medición, `ariete.lock/v1`), `egress` (el reporte) y `note` (un renglón de actividad).
Al conectarse llegan primero el candado y el sumidero enteros; la actividad se pide aparte (`/api/activity`), así que
reconectar no depende de no haber perdido nada. La API sólo contesta con `Host` localhost o 127.0.0.1.

## Cómo se comprobó (2026-12-20)

- `go test ./ariete/...`: cada una de las 16 formas de romper una condición abre el candado y lo dice en la suya.
- Contra el laboratorio real: `bin/ariete status` da cerrado en ~0,4 s, con las cinco en verde.
- En vivo: con una excepción inofensiva en el config del sumidero (`ariete-probe.invalid`, un dominio que no existe), la
  pantalla se puso roja sola y la actividad dijo qué se cayó; al quitarla volvió a verde y dijo «volvió». Se hizo así,
  y no pasando el sumidero a vigía, para no abrirle la salida a otra sesión que estuviera corriendo el harness.

## Cómo está construido

| pieza | dónde |
|---|---|
| el candado: las cinco condiciones (lo comparten la consola y el servidor) | `lock/lock.go` (pruebas en `lock/lock_test.go`) |
| la API, el SSE y la vigilancia del candado y del sumidero | `server/main.go` (pruebas en `server/main_test.go`) |
| la consola (`bin/ariete`) | `cli/main.go` |
| la pantalla | `src/App.vue` · `src/style.css`, con la base de `tools/ui` (`make style-sync`) |

## Lo que viene

Las fases están en el plan (`tablero/tasks/ariete/artifacts/plan.md`) y lo abierto en los pendientes de la tarea:
la fase 1 son los seis hallazgos de la tarea #160 escritos como pruebas declarativas (regla con su fuente, intento,
criterio, limpieza y evidencia), que tienen que dar «rota» en las seis y «aguanta» cuando se deshace una causa.
