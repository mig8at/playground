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

## La clave

Desde el 2026-11-30 la pared servida pide una clave para abrirse a la red: con `HOST=0.0.0.0` y sin clave, no escucha
por TCP (la pestaña Raspberry sigue, que va por HTTP en la misma máquina). Con clave, un receptor tiene que mandar
`TEMPO-WALL <clave>\n` apenas se conecta; si no la manda en 3 s, o no es la suya, se corta sin recibir nada.

    make tempo-wall-token                     # la arma en tempo/.data/wall-token (no se muestra) y dice cómo llevarla
    make tempo-wall-serve HOST=0.0.0.0        # ya con la clave

- `wall-pi` la toma de la variable `TEMPO_WALL_TOKEN` (así la pasa el servicio) o de `--token-file`;
  `tempo/wall/receive.mjs` y `make tempo-pi`, del mismo archivo.
- Un receptor con clave entra también en un servidor sin clave: el servidor no lee lo que le llega.
- ⚠ **Es una llave de paso, no cifrado**: la clave y los cuadros viajan en claro por la red de la oficina. Alcanza para que
  no cualquiera se cuelgue de la pared; no esconde las cifras de quien escucha la red.
- La pared servida que ya corre la toma al reiniciarse (`bin/cockpit restart tempo --wait`); desde ahí también
  `make tempo-pi` la necesita, y la usa sola.

**Probado el 2026-11-30** contra una pared servida con clave: sin clave y con una equivocada, 0 cuadros, y el servidor
anota «mandó una clave que no es: cortado»; con la buena, 19,9 cuadros/s desde `wall-pi` y desde `receive.mjs`. Abierta a
la red sin clave: «no abro 0.0.0.0:5269 sin clave».

## En la Pi: el kit

Con Raspberry Pi OS Lite de 64 bits, la carpeta `tempo/pi` y la clave copiadas a la Pi:

    scp -r tempo/pi tempo/.data/wall-token <usuario>@<ip de la pi>:
    # en la Pi:
    cd pi && sudo ./install.sh --from <ip del que dibuja>:5258 --token-file ../wall-token
    sudo reboot                                    # una vez, por el audio de la placa

`install.sh` (se puede volver a correr: no pisa la configuración):

1. instala lo que hace falta para compilar;
2. compila `wall-pi` con la librería en su commit fijo y lo deja en `/usr/local/bin`;
3. escribe `/etc/tempo-wall.conf` (sólo para root, a partir de `tempo-wall.conf`): `FROM`, `TEMPO_WALL_TOKEN` y
   `LED_FLAGS`;
4. apaga el audio de la placa (`dtparam=audio=off` y el módulo en la lista negra);
5. instala el servicio `tempo-wall` (`tempo-wall.service`), que arranca al prender y vuelve a los 3 s si se cae.

Después:

    journalctl -u tempo-wall -f                    # lo que cuenta: cuadros/s, kbps, descartados
    sudo nano /etc/tempo-wall.conf && sudo systemctl restart tempo-wall     # cambiar el servidor o el brillo
    sudo systemctl disable --now tempo-wall        # apagarla

**Probado el 2026-11-30 en el contenedor ARM** (Debian bookworm, sin systemd corriendo ni pines):
- el kit compiló e instaló, dejó la configuración en 600 con la clave sin mostrarla, apagó el audio en un
  `config.txt` de prueba y la segunda corrida no pisó nada;
- `systemd-analyze verify` aceptó la unidad;
- el binario instalado, con la clave de la configuración, recibió 19,9 cuadros/s sin descartar ninguno; sin ella,
  «el servidor cortó sin mandar nada: pide una clave», una sola vez.

Sin probar: que el servicio arranque al prender y el reinicio por el audio. Eso pide la Pi.

## Por HTTPS, desde el playground (2026-11-30)

Miguel: «para el playground dejalo con HTTPS con token». Si `--from` es una dirección, `wall-pi` lee `/frames` de la
herramienta `tempo` del playground compartido por HTTPS (libcurl), con el token de servicio en `Authorization: Bearer`:

    wall-pi --from https://tempo.playground.creditop.com/frames      # TEMPO_WALL_TOKEN = el token de servicio
    wall-pi --from 192.168.20.101:5260                               # por TCP a una máquina de la red, como hasta ahora

- Los cuadros son los mismos (`K`/`D`, CRC, zlib): sólo cambia el camino. Lo que arma y pinta no se tocó.
- El token lo emite el playground (`task token-servicio NOMBRE=pared-oficina DIAS=90`) y **vence a los 90 días**. Un 401
  se dice una vez: «pide el token de servicio» sin token, «el token no vale o venció» con uno; reintenta cada 5 s.
- Sin datos en 5 s (llega un `K` cada 2), da la conexión por caída y vuelve a conectar.
- **Sin las cabeceras de libcurl** (`libcurl4-openssl-dev`) el Makefile compila sólo con TCP y lo avisa; pedirle una
  dirección `https://` dice qué instalar. `install.sh` ya la instala.

**Probado el 2026-11-30**, contra la herramienta del playground corrida en la Mac: con sesión, 19,9 cuadros/s y 0
descartados; sin token y con uno falso, 401 y su mensaje; con un token de servicio firmado como el del playground (un
home de prueba con su llave, como hace `task conforme`), 19,5 cuadros/s, y la herramienta anotó «mira
pared-oficina@servicios.playground.creditop.com». El TLS, contra un sitio público. Compila para ARM64 con libcurl, y en la
Zero (sin las cabeceras todavía) queda sólo con TCP. Falta: contra el playground de verdad, cuando esté publicado.

## Desde la oficina: por la VPN (WireGuard), como una persona (2026-12-01)

**Decisión con Dani** (ese día: «la Raspberry con VPN»): la Raspberry entra por la VPN de la compañía, que es
**WireGuard** (en Raspberry Pi OS: `sudo apt install wireguard`, y el túnel en `/etc/wireguard/wg0.conf`, como servicio
`wg-quick@wg0`). Necesita **su propio par de llaves** en la VPN: no se copia el túnel de una persona. Con el túnel arriba
lee `https://tempo.playground.creditop.com/frames` con su token de servicio, como en «Por HTTPS» de arriba. Tempo no
pide Google: sólo la sesión o el token.

## (Descartado) el 8443 con certificado de cliente

Se cerraron Creditop-SAS/infrastructure#422 y Creditop-SAS/playground#468 cuando Dani prefirió la VPN. Queda el código
de `wall-pi --cert/--key/--cacert` y `make tempo-wall-cert` por si algún día hace falta; lo de abajo es cómo era.


La VPN se queda (Dani), y la Raspberry sale por el internet de la oficina, que no es ninguna IP de la VPN. Por eso el
balanceador de internal-tools abre el **8443** a internet con **mTLS** (`verify`) y una sola regla: `tempo` +
`/wall/frames` (Creditop-SAS/infrastructure#422 y, en tempo, Creditop-SAS/playground#468). Dos cerraduras: el
certificado en el balanceador (quien no lo tiene no pasa del saludo TLS) y el token de servicio en tempo.

    make tempo-wall-cert     # tempo/.data/wall-certs: ca.pem (pública, va a infra), ca.key (no sale de la Mac),
                             # pared.crt y pared.key (los de la Raspberry, 2 años)
    scp tempo/.data/wall-certs/pared.{crt,key} <usuario>@<la pi>:certs/
    sudo ./install.sh --from https://tempo.playground.creditop.com:8443/wall/frames --token-file token-servicio --cert-dir certs

- `wall-pi --cert pared.crt --key pared.key` los presenta (libcurl); quedan en `/etc/tempo-wall/` (la llave, sólo root) y
  el servicio los pasa con `TLS_FLAGS`. `--cacert` sirve para probar contra un servidor propio.
- Sin certificado, `wall-pi` lo dice («¿falta el certificado de la pared?»); un 403 es que fue por el 443.
- ⚠ **La llave de la autoridad (`ca.key`) firma certificados que entran a la pared**: guardala en el llavero
  (`bin/pg vault`). Si se pierde la Raspberry, se arma otra autoridad y se cambia `tempo-wall-ca.pem` en infra.
- **Probado** con un balanceador de mentira en local (Node, verify con esta autoridad, la regla única y el token):
  sin certificado, cortado en el saludo; otra autoridad, cortado; sin token, 401; otra ruta, 404; con todo, 99
  cuadros en 5 s y 0 descartados. Falta: contra el 8443 de verdad, cuando infra lo aplique. No se compiló para ARM
  con este cambio (son tres opciones de libcurl).

## El espejo: el PC como panel (2026-11-30)

Miguel: «la Pi conectada al WiFi y al servidor, empieza a transmitir y usa el PC como panel». Con `--mirror 8080`,
`wall-pi` sirve por HTTP lo que está pintando, y cualquier navegador de la red lo muestra como los 12 paneles, con sus
puntos y sus costuras:

    http://<la pi>.local:8080/?key=<la clave de la pared>

- **Es lo que la Pi armó, no lo que mandó el servidor.** La Pi reenvía tal cual los mensajes que llegaron bien (no
  vuelve a comprimir nada), y el navegador los arma con el mismo CRC. Si la Pi pierde el hilo, el navegador espera el
  próximo cuadro completo igual que ella. Un navegador lento se corta: nunca frena a los paneles.
- **Abajo, las cuentas de la Pi** (`/status`): cuadros por segundo, kbps, cuánto tarda en armar un cuadro (lo que hay
  que mirar en una Zero), descartados y si tiene paneles conectados. Doble clic: pantalla completa.
- Con clave, la página, los cuadros y las cuentas piden `?key=`: sin ella, 403.
- El kit lo deja prendido (`EXTRA_FLAGS=--mirror 8080` en `/etc/tempo-wall.conf`). **Sin paneles**:
  `sudo ./install.sh … --no-panels` pone `--out none --mirror 8080`, y la Pi sólo hace de receptor y espejo.
- En la Mac: `make tempo-pi OUT=none MIRROR=8090` y abrir `http://localhost:8090/?key=…`.

**Probado el 2026-11-30 en la Mac**, contra una pared servida con clave de prueba: la Pi armó 20 cuadros/s en 0,2 ms cada
uno (el peor, 0,7), 0 descartados; el navegador mostró la TV a 20 cuadros/s; sin la clave, 403.

La pestaña Raspberry de Tempo es parecida, pero muestra lo que sale del servidor. El espejo muestra lo que llegó a la Pi:
prueba también el WiFi y la Pi.

## Con una Raspberry Pi Zero W

Sirve para probar todo esto, no para los 12 paneles: tiene un solo núcleo y la librería usa uno entero para refrescar
los LEDs.
- **Raspberry Pi OS Lite de 32 bits**: la Zero W no corre 64 bits, así que el binario de `make tempo-pi-arm` no le sirve;
  `install.sh` compila en la misma Pi (más lento: unos 15–20 minutos la primera vez).
- **Compilado para ARM de 32 bits** (2026-11-30): con el compilador cruzado de Debian y la librería de los paneles, enlaza
  sin errores. Es una prueba de que compila, no de que corre en ARMv6: el contenedor ARMv6 emulado (qemu) se cae en su
  propio `apt` («Illegal instruction») y no se pudo usar. Las cuentas del espejo van con un candado y no con atomics de 8
  bytes, que en 32 bits piden `libatomic`.
- **Medido en la Zero de prueba** (2026-11-30, `creditop-tempo`, Raspbian 13 de 32 bits, sin paneles, con el espejo y un
  navegador mirando): compiló en 14 minutos; recibe la TV a 20 cuadros/s, arma cada cuadro en 3,6 ms en promedio (el peor
  15 ms, de 50 ms que hay por cuadro), ~8 % de CPU, 3,4 MB de memoria, 47,6 °C, 0 descartados en 93 s. Falta lo que no se
  pudo sin paneles: cuánto le quita el refresco de la librería, que usa un núcleo entero (la Zero tiene uno solo).
- ⚠ Su WiFi venía con el ahorro de energía prendido (`iw dev wlan0 get power_save`) y la Zero se cayó de la red una vez;
  apagarlo pide root: `sudo iw dev wlan0 set power_save off` (y que quede al reiniciar).
- WiFi sólo de 2,4 GHz; el stream pesa 30–180 kbps.
- `sudo ./install.sh --from <la Mac>:5260 --token-file ../wall-token --no-panels`, y en la Mac
  `make tempo-wall-serve HOST=0.0.0.0 PORT=5260` (el 5258 lo usa la pared que levanta Cockpit).

## Las opciones de los paneles

- Por defecto: 2 cadenas de 6 paneles de 64 × 32, una por fila (`--led-rows=32 --led-cols=64 --led-chain=6
  --led-parallel=2`, `--led-gpio-mapping=regular`). Cualquier `--led-*` de la librería las cambia: en la Pi van en
  `LED_FLAGS` de `/etc/tempo-wall.conf`.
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

- Decidir dónde vive el que dibuja: hoy es la Mac de Miguel, y si se duerme la pared se queda quieta.
- Ajustar las opciones de arriba con los paneles colgados, y ver si parpadea en cámara (si sí, la tarjeta Colorlight
  5A-75B: ver `tempo/wall/README.md`).
