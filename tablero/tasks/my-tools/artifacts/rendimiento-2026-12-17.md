# Rendimiento de las herramientas de my-tools (2026-12-17)

Análisis de sólo lectura, sin arreglos. Hay que irlo trabajando. Lo medido sale de `ps`, `top`, `lsof -sTCP:LISTEN`, `launchctl print`,
`docker stats`, `du`, los logs de `~/Library/Logs` y una corrida de `bin/repos list` con `GIT_TRACE`. Lo marcado
INFERIDO sale de leer el código, sin medirlo. Durante la medición Cockpit se reinstaló: de las apps sólo estaban
arriba harness y tempo, así que de los Vite de las demás no hay medición en reposo.

Se volvieron a comprobar a mano: el vite de legacy-application, con 166 % de CPU y 10 días arriba; la consulta del
chat cada 5 s (`chat/server/main.go:442`); el escaneo de Muelle cada 30 s (`repos/src/App.vue:682`); que la base
compartida no atiende `visible` (sólo `chat/src/desktop.js:32` lo hace); el reintento de Tempo cada minuto
(`tempo/server/main.go:88`), y los 2,2 GB de `harness/.runs` y los 1,1 GB de `visor/.cache`.

## Lo más caro

1. **El `vite` de `legacy-application`** (no es de my-tools) lleva 10 días al 140–166 % de CPU, con un promedio
   del 64 % de un núcleo. Arrancó junto a `php artisan serve --port=8000`, que es lo que piden
   `harness/dev/admin-cities.spec.ts:23` y `admin-merchant-country.spec.ts:17` (INFERIDO).
2. **Una app oculta en Cockpit sigue consultando.** Cockpit esconde el iframe (`cockpit/shell/index.html:439`), pero
   adentro `document.hidden` sigue en falso. Sólo el chat y Wally escuchan el mensaje `visible`.
3. **Muelle**: cada escaneo lanza 506 procesos `git` y gasta ~8 s de CPU, y se repite cada 30 s. Con la app abierta
   son ~27 % de un núcleo. La causa es un `rev-parse` por rama (`repos/server/branches.go:72`).
4. **El servicio de fondo del chat** lanza `playground messages --json` cada 5 s, las 24 horas, aunque ya tiene el
   stream `--follow`. Son ~17.000 procesos `node` y ~25 min de CPU por día.
5. **Tempo** hace ~190 consultas por hora a Redash. Cuando una falla, todas reintentan cada minuto (309 y 707
   errores por hora con la VPN caída).
6. **El harness** levanta ~1,8 GB al abrirlo: el panel y los mocks (521 MB), los Chromium de reserva (274 MB) y el
   wizard (966 MB). El wizard sale de `preboot` con `detached: true` y sobrevive al panel.
7. **Disco que crece sin límite**: `harness/.runs` (2,2 GB; 2,0 GB son 64 `traza.zip`), `visor/.cache` (1,1 GB, 7
   versiones del mismo archivo de Figma) y `jarvis/.data/runs` (351 MB).
8. **Los servicios de fondo son baratos**: entre 0,04 % y 0,66 % de CPU de promedio y menos de 50 MB cada uno (Tempo,
   hasta 105 MB).

## Otros hallazgos

- Las apps con Tailwind recargan la página entera al editar `.go`, `.md` o `.json` de su árbol: jarvis 597 recargas,
  tempo 502, tablero 485 y sentinel 271, según los logs. La causa probable es el escaneo automático de fuentes de
  Tailwind v4, sin `@source` (INFERIDO).
- Procesos huérfanos: `go run ./marketplace/server` en :5279 (15 días), los mocks `financial-health`, `pdf-mapper` y
  `forms-g2` (8–17 días), la pila de `bo-local` y el `preboot` del wizard.
- La copia `make <app>` de las 6 apps con LaunchAgent compila y se queda esperando el puerto
  (`lib/launchagent/launchagent.go:70-83`).
- Tempo: el front pide 123 KB cada 15 s (`tempo/src/App.vue:626`) aunque ya recibe el vivo por SSE, y su Vite no
  ignora `.data`, que tiene 4.367 archivos.
- Candado con el modo qa cargado consulta el teléfono real aunque la app esté detrás de otra (INFERIDO). Ecommerce
  hace una consulta a MySQL cada 3 s y Eco una a Twilio por minuto (INFERIDO).

## Propuestas, por prioridad

1. Llevar el mensaje `visible` a `tools/ui/workbench.js`, como en `chat/src/desktop.js:25-33`, y controlar los
   timers que no lo hacen (`jarvis/src/App.vue:122,600`, `goldfish/src/App.vue:62`, `harness/panel/index.html:2675`).
   Impacto alto, esfuerzo bajo.
2. Muelle: un solo `for-each-ref` en vez de un `rev-parse` por rama, y escanear sólo los repos que cambiaron. Impacto
   alto, esfuerzo medio.
3. Chat: la consulta de cada 5 s, sólo de respaldo cuando el `--follow` se corta. Impacto medio, esfuerzo bajo.
4. Tempo: espera creciente por fuente cuando falla, y que no salgan todas juntas al volver la VPN. Impacto medio,
   esfuerzo bajo.
5. Harness: que `preboot` no sobreviva al panel ni arranque solo al abrirlo. Libera ~1 GB.
6. Limpieza automática de `harness/.runs` (últimas N corridas o 14 días), de `visor/.cache` y de `jarvis/.data/runs`.
   Libera 2–3 GB, que hoy crecen ~120 MB por día.
7. Tailwind: `@source` limitado a `src/`.
8. `watch.ignored` para `tempo/.data` y `pdf-studio/server/target`.
9. Tempo: no volver a pedir el estado entero cada 15 s.
10. Fuera de my-tools: bajar el vite de legacy-application al terminar las pruebas `admin-*`.

## Relación con «prender al usar» (Cockpit, 2026-12-17)

Desde ese día cada app tiene un interruptor de servidor (engranaje → Apps, `bin/cockpit server`). Con las mediciones
de arriba, lo que falta es que Cockpit apague las apps abiertas que nadie mira, que el harness declare sus
dependencias (el wizard y Docker) para que Cockpit las prenda y las apague, y que todo CLI que necesite un servidor se
lo pida a Cockpit (`bin/cockpit ensure`), como ya hacen `bin/wally` y `bin/jarvis`.
