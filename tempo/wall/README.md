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

## El contrato con el puente (`--out raw`)

Cada cuadro son **73.728 bytes** seguidos por la salida estándar: 384 × 64 LEDs × 3 (R, G, B, de 0 a 255), fila por
fila, empezando arriba a la izquierda. Sin cabecera ni separador; 20 por segundo (`--fps`). `--bright 40` baja el
brillo antes de mandarlo. Si el puente se cierra, el dibujo sale.

El puente es un programa chico que lee cuadros de 73.728 bytes y los pasa a la librería de los paneles. **Está por
hacer**, cuando esté la Pi: en C++ con `rpi-rgb-led-matrix` (un `FrameCanvas`, `SetPixel` por LED y
`SwapOnVSync`), o en Python con `SetImage` para probar el armado.

## El hardware recomendado (sin probar todavía)

- **Raspberry Pi 4** (2 o 4 GB). La Pi 5, no por ahora: la librería estándar de los paneles no la soporta, que se sepa.
- **Una placa adaptadora de varias salidas** (Electrodragon «RGB Matrix Panel Drive Board», o la «active-3» del autor
  de la librería): pasa las señales de 3,3 a 5 V y deja dos cadenas en paralelo.
- **Dos cadenas de 6 paneles, una por fila** (`--led-rows=32 --led-cols=64 --led-chain=6 --led-parallel=2`).
- **Una fuente de 5 V y ~60 A** (Mean Well LRS-350-5) sólo para los paneles, con la tierra común con la Pi.
- Raspberry Pi OS Lite, con el audio de la placa apagado (choca con la librería).
- Si parpadea en cámara: una tarjeta receptora (Colorlight 5A-75B) con la Pi por HDMI; el dibujo no cambia.
