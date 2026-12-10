# La pared sin navegador (`tempo/wall/`)

El dibujo de la pared LED de Tempo en Node, sin navegador, para la Raspberry Pi que va a manejar los paneles
(Miguel, 2026-11-30). Usa el MISMO código de la interfaz (`src/led/panels.js` y `engine.js`), así que lo que se ve en
Cockpit es lo que sale en la pared: un panel se cambia una sola vez.

    make tempo-wall                              # la TV en la terminal, en vivo (Ctrl-C para salir)
    make tempo-wall CHANNEL=funnel               # un programa, con los hitos encima
    node tempo/wall/render.mjs --out png --file wall.png --at 5
    node tempo/wall/render.mjs --out raw | <el puente que prende los LEDs>
    node tempo/wall/render.mjs --help

Lee de la API de Tempo (`--api`, por defecto `http://127.0.0.1:5257`): el estado cada 15 s, los eventos en vivo por
el SSE (`/api/stream`) y la programación de la TV de `/api/channels`. No toca la base.

**Medido en la Mac (2026-11-30):** un cuadro tarda 0,6–0,9 ms en promedio y ~13 ms el peor, de los 50 ms que hay a
20 cuadros por segundo. En una Pi 4 debería entrar con margen (unas 5 a 10 veces más lenta); está por medir allá.

## Por la red: la Pi sólo recibe (2026-11-30)

Miguel: «la Pi sólo recibe, como un televisor de antes; así los cambios se hacen en el servidor y no hay que
reprogramarla». El que dibuja sirve los cuadros por TCP y la Pi los recibe con `receive.mjs`, que no sabe nada de Tempo:
un panel nuevo o una TV distinta no la tocan.

    make tempo-wall-serve                                  # dibuja y sirve en 127.0.0.1:5258
    make tempo-wall-serve HOST=0.0.0.0                     # para que la Pi llegue por la red de la oficina
    make tempo-wall-receive FROM=<ip del que dibuja>:5258  # mirarla en una terminal
    node tempo/wall/receive.mjs --from <ip>:5258 --out raw | <el puente de los LEDs>   # en la Pi

**El formato** (`frames.mjs`): un mensaje por cuadro, con un byte `K` (cuadro completo) o `D` (sólo lo que cambió: el
cuadro XOR el anterior, que deja en cero lo igual), el CRC-32 del cuadro armado, el largo y el cuerpo comprimido con
zlib. Un receptor nuevo recibe primero un `K`, y hay otro cada 2 s (`--key`). Un receptor que se atrasa se salta
cuadros y retoma con un `K`: la demora no se acumula.

**Medido en la Mac (2026-11-30, 20 cuadros/s, la TV):**

| | kbps |
|---|---|
| sin comprimir | 11.800 |
| cada cuadro comprimido | ~420 |
| **sólo los cambios, comprimidos** (lo que se manda) | **66–71** |

- 640 cuadros en 32 s, 0 descartados: cada cuadro llegó idéntico (lo dice el CRC).
- Dos receptores a la vez: cada uno recibe su `K` al conectarse.
- Con el que dibuja apagado 5 s, el receptor siguió con el último cuadro y se reconectó solo.

**La pestaña Raspberry de Tempo** (`#/raspberry`, `src/Raspberry.vue`): muestra lo que recibiría la Pi. `make tempo`
levanta la pared servida sola (`npm run dev:wall`) y ésta saca los mismos mensajes también por HTTP
(`127.0.0.1:5259/frames`, por el proxy `/wall` de Vite), porque el navegador no abre TCP. La pestaña los arma con el
mismo formato y el mismo CRC, así que se ve lo que llega por la red, no lo que dibuja la interfaz. Sin nadie mirando
(ni la Pi ni la pestaña), la pared servida no dibuja. Medido: 19 cuadros/s, ~37 kbps, 0 descartados.

⚠ `HOST=0.0.0.0` abre la pared (las cifras del día) a esa red: sólo en la de la oficina. Desde el 2026-11-30 no se
abre sin clave (`make tempo-wall-token`; un receptor la manda apenas se conecta), y la clave viaja en claro: es una
llave de paso, no cifrado. Detalle en `tempo/pi/README.md` §«La clave».
⚠ El que dibuja tiene que quedar prendido: hoy es la Mac de Miguel; si se duerme, la pared se queda quieta.

## El contrato con el puente (`--out raw`)

Cada cuadro son **73.728 bytes** seguidos por la salida estándar: 384 × 64 LEDs × 3 (R, G, B, de 0 a 255), fila por
fila, empezando arriba a la izquierda. Sin cabecera ni separador; 20 por segundo (`--fps`). `--bright 40` baja el
brillo antes de mandarlo. Si el puente se cierra, el dibujo sale.

Sirve para otro puente o para mirar los cuadros. **Lo que va en la Pi es `tempo/pi/`** (2026-11-30): un solo binario
en C++ que recibe por la red, arma, comprueba y prende los LEDs con `rpi-rgb-led-matrix`, sin Node ni este contrato.
Ver `tempo/pi/README.md`.

## El hardware recomendado (sin probar todavía)

- **Raspberry Pi 4** (2 o 4 GB). La Pi 5, no por ahora: la librería estándar de los paneles no la soporta, que se sepa.
- **Una placa adaptadora de varias salidas** (Electrodragon «RGB Matrix Panel Drive Board», o la «active-3» del autor
  de la librería): pasa las señales de 3,3 a 5 V y deja dos cadenas en paralelo.
- **Dos cadenas de 6 paneles, una por fila** (`--led-rows=32 --led-cols=64 --led-chain=6 --led-parallel=2`).
- **Una fuente de 5 V y ~60 A** (Mean Well LRS-350-5) sólo para los paneles, con la tierra común con la Pi.
- Raspberry Pi OS Lite, con el audio de la placa apagado (choca con la librería).
- Si parpadea en cámara: una tarjeta receptora (Colorlight 5A-75B) con la Pi por HDMI; el dibujo no cambia.
