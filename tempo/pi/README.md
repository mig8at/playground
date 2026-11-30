# El programa de la Raspberry Pi (`tempo/pi/`)

Lo que corre en la Pi de los 12 paneles (Miguel, 2026-11-30: «la Pi sólo recibe, como un televisor de antes»). Es **un
solo binario en C++**, `wall-pi`:

1. se conecta por TCP a la pared servida (`make tempo-wall-serve`, `tempo/wall/render.mjs --out serve`);
2. arma cada cuadro con el formato de `tempo/wall/frames.mjs` (`K` completo o `D` sólo lo que cambió, con zlib);
3. lo comprueba con su CRC-32: si no da, descarta hasta el próximo `K` y la pared se queda con el último cuadro bueno;
4. prende los LEDs con [`rpi-rgb-led-matrix`](https://github.com/hzeller/rpi-rgb-led-matrix).

No sabe nada de Tempo: un panel nuevo o una TV distinta se cambian en el servidor. En la Pi no hace falta Node, sólo
este binario.

## Probarlo sin la Pi

    make tempo-pi                        # compilado en la Mac, la pared en la terminal (Ctrl-C)
    make tempo-pi OUT=none               # sólo las cuentas
    make tempo-pi-arm                    # compilado como en la Pi: Debian ARM en Docker, con la librería real

En la Mac se compila sin la librería (`make -C tempo/pi test`): sólo tiene las salidas de prueba (`--out term|png|raw|none`).
`make tempo-pi-arm` lo compila para la Pi con la librería de los paneles, fija en el commit `a8dd685` (2026-11-16), y
deja el binario en `tempo/pi/build/wall-pi-arm64`. En Docker no hay pines, así que no prende nada.

**Medido el 2026-11-30**, con la TV servida en la Mac:

| | cuadros/s | kbps | descartados |
|---|---|---|---|
| en la Mac (`--out none`, 12 s) | 19,8 | 91 | 0 |
| el binario ARM, en Docker contra la Mac (10 s) | 19,7 | 106 | 0 |

- El PNG que arma (`--out png --at 3`) es el mismo cuadro que muestra la pestaña Raspberry.
- Sin pines, el modo de paneles falla con «Must run as root…» y su mensaje: «no se pudo abrir los paneles (¿corre como
  root? ¿el audio de la placa apagado?)».

## En la Pi (cuando llegue)

    sudo apt install -y build-essential git zlib1g-dev
    git clone <este repo> && cd tempo/pi && make     # baja la librería en ese commit y compila build/wall-pi
    sudo ./build/wall-pi --from <ip del que dibuja>:5258 --led-brightness=60

- Por defecto: 2 cadenas de 6 paneles de 64 × 32, una por fila (`--led-rows=32 --led-cols=64 --led-chain=6
  --led-parallel=2`, `--led-gpio-mapping=regular`). Cualquier `--led-*` de la librería las cambia.
- Lo que se ajusta mirando los paneles, y no se puede antes:
  - `--led-slowdown-gpio` (en la Pi 4 suele hacer falta 2 o más);
  - `--led-gpio-mapping`, según la placa adaptadora;
  - `--led-brightness`;
  - `--led-multiplexing` o `--led-row-addr-type`, si un panel sale en franjas o en otro orden;
  - si una fila sale espejada o al revés, `--led-pixel-mapper`.
- Corre como root (la librería abre `/dev/mem`) y choca con el audio de la placa: `dtparam=audio=off` en
  `/boot/firmware/config.txt`.
- Lo cuenta cada 30 s por stderr: cuadros/s, kbps, completos y descartados. Si el servidor se cae, la pared se queda
  con el último cuadro y reintenta cada 2 s.

## Lo que falta

- El kit de instalación: el servicio que lo arranca solo al prender, y la configuración (IP del servidor, brillo).
- Una clave entre el servidor y la Pi: con `HOST=0.0.0.0` cualquiera en la red de la oficina ve las cifras del día.
- Ajustar las opciones de arriba con los paneles colgados, y ver si parpadea en cámara (si sí, la tarjeta Colorlight
  5A-75B: ver `tempo/wall/README.md`).
