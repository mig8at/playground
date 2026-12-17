# Poner mycity en producción

Guía para montar el juego en un servidor propio (2026-12-10). La recomendación de fondo está en la conversación
de ese día: un servidor privado virtual (VPS) con Cloudflare gratis adelante, porque lo caro es el tráfico de
salida, no la CPU.

## Lo que hay

| archivo | qué es |
|---|---|
| `Dockerfile` | La imagen: compila el juego con vite y corre `servidor/produccion.mjs`, que escucha en el puerto 8080 |
| `.dockerignore` | Lo que no entra a la imagen: `harness`, `blender`, `assets-fuente`, `fuentes` y `public/models/pelos-ia` (445 MB que el juego no usa) |
| `docker-compose.yml` | Tres piezas: `mycity` (el juego), `tunel` (Cloudflare Tunnel) y `respaldo`/`restaurar` (Litestream); y `tunel-rapido`, el túnel sin dominio de la prueba de concepto |
| `despliegue/litestream.yml` | La copia continua de la base a un almacenamiento S3 |
| `despliegue/subir.sh` | Prepara un servidor Ubuntu, sube `game/` y lo levanta; dice la dirección (la prueba de concepto, abajo) |

Medido el 2026-12-10, con la imagen corriendo en local y `medir-carga --contra`:

- 2000 jugadores en una ciudad: 26 % de un núcleo, 76 kbit/s por jugador, ~1,1 GB de memoria.
- Al arrancar, la ciudad 1|3 queda armada en 2,6 s.

Medido el 2026-12-15 en el de la prueba de concepto (Vultr Miami, 2 vCPU, 4 GB), desde Colombia, todos amontonados en un mismo
lugar (`--radio=10`, el peor caso):

- **Por el túnel rápido (trycloudflare) no entran más de ~200 jugadores a la vez**: de 500, 1000 y 2000, se conectaron ~200 y el
  resto falló. Es el tope de los túneles sin dominio; antes de abrir, el túnel con dominio (`TUNNEL_TOKEN`).
- **Directo al servidor** (por un túnel SSH a su 8080): la presencia llega en 67 ms p95 con 100 jugadores y en 89 ms con 1000 (la
  ida a Miami es de ~37 ms); 63–75 kbit/s por jugador; la CPU, 18 % de un núcleo con 500 y 25 % con 1000; la memoria, ~1 GB.
- **No pasaba de ~1000 jugadores** con la CPU sobrada: Docker deja al contenedor 1024 archivos abiertos y cada conexión es uno.
  `docker-compose.yml` sube el tope a 65 536 (`ulimits`).
- **Con el tope subido, por seis túneles SSH** (`--contra=a,b,…`; cada `sshd` deja ~1000): 1000 jugadores aguantan (99 ms p95, 27 %
  de un núcleo, 9,4 MB/s); desde 2000 la salida se queda en ~17 MB/s y la presencia se atrasa (200 ms p95 con 2000, 356 con 3000).
  No es el juego: con 2000, los dos núcleos al 100 % —el juego 44 %, los seis `sshd` cifrando ~70 % y el proxy de Docker 25 %—, y la
  red da más (Vultr → aquí, 45 MB/s por seis conexiones). Lo que de verdad aguanta esta máquina se mide por el túnel con dominio:
  `cloudflared` también cifra y gasta CPU, pero no seis veces.
- **El dominio: https://mycity.place** (comprado en Cloudflare el 2026-12-15; túnel «mycity», ruta `mycity.place → http://mycity:8080`,
  `TUNNEL_TOKEN` en el `.env` del servidor). Por ahí, desde una sola casa, la carga no pasa: de 500 a 3000 jugadores casi todo falló y
  el servidor no subió del 3 % de CPU —no le llegaba—; 150 conexiones a la vez abren bien (146 de 150). Miles de conexiones cifradas
  desde una misma IP las frena Cloudflare (parece un ataque) o el enrutador de la casa. El tope real por el dominio se mide con la
  carga REPARTIDA en varias máquinas (paso 8, «simulador no da abasto»).
- `cloudflared` en 2026.12.0: el panel marcaba la 2024.12.2 como «Unsupported».
- La demora se mide con la hora del servidor: contra otra máquina se corrige el desfase de los relojes (`medir-carga.mjs`).

## Lo de producción, por variables de entorno

Van en `game/.env`, que git no sube.

| variable | por defecto | para qué |
|---|---|---|
| `MYCITY_CONEXIONES_POR_IP` | 8 | Conexiones de presencia a la vez desde una dirección. Con 0 no hay tope: sólo para la prueba de carga |
| `MYCITY_GUARDADO_DIRECTO` | cerrado | Con 1 se abre el guardado de paredes sin obra (sin reserva ni cupo). No abrirlo en producción |
| `MYCITY_LIMITE_MB` | 64 | El tamaño máximo de un pedido |
| `MYCITY_PRECALENTAR` | `1|3` | Las ciudades que se arman al arrancar, separadas por coma. Con `no`, ninguna |
| `MYCITY_GOOGLE_CLIENT_ID` | — | El ID de cliente de Google. Sin él no hay botón de entrar con Google |
| `MYCITY_PAGOS_SIMULADO` | — | Con 1, la compra de monedas con pago simulado. **No en producción**: no cobra nada |
| `TUNNEL_TOKEN` | — | El token del túnel de Cloudflare (paso 4) |
| `LITESTREAM_BUCKET`, `LITESTREAM_ENDPOINT`, `LITESTREAM_REGION`, `LITESTREAM_ACCESS_KEY_ID`, `LITESTREAM_SECRET_ACCESS_KEY` | — | El almacenamiento de las copias (paso 5) |

## La prueba de concepto: Vultr en Miami, sin dominio (2026-12-12)

Miguel: «el más fácil, el que se pueda probar… un servidor en Miami también puede ser rápido».

**Por qué Vultr en Miami.** Se compararon seis proveedores en sus páginas oficiales el 2026-12-12, con el plan de 4 GB de cada uno:

| proveedor (región) | precio/mes | máquina | tráfico incluido | demora desde Colombia |
|---|---|---|---|---|
| **Vultr (Miami)** | $24 (High Performance AMD) · $20 (Regular, 3 TB) | 2 vCPU, 4 GB, 100 GB NVMe | 5 TB | 74 ms |
| Akamai/Linode (Miami) | $24 | 2 vCPU, 4 GB, 80 GB | 4 TB (TB extra: $5) | no se pudo medir |
| DigitalOcean (NYC) | $24 | 2 vCPU, 4 GB, 80 GB | 4 TB (GB extra: $0,01) | no se pudo medir |
| AWS Lightsail (Virginia) | $24 | 2 vCPU, 4 GB, 80 GB | 4 TB | 86 ms |
| Hetzner (Ashburn) | €32,49 sin IVA | 3 vCPU, 4 GB, 80 GB | 1 o 2 TB (su página se contradice) | 79 ms |
| Oracle (Bogotá, `sa-bogota-1`) | gratis si la cuenta nace en Bogotá (ARM, 2 núcleos, 12 GB) | — | 10 TB | 7 ms |

- Las demoras se midieron como el tiempo de abrir una conexión desde la conexión de Miguel, una sola.
- No se confirmó cuánto cobra Vultr por TB extra.
- Vultr además tiene Ciudad de México, São Paulo y Santiago, que sirven para «una ciudad por país».
- Hetzner subió sus precios en EE. UU. en 2026, y su página decía «no disponible por ahora».
- Oracle es lo más rápido, pero lo gratis sólo se crea en la región principal de la cuenta y las máquinas ARM gratis suelen estar agotadas.
- 5 TB alcanzan para unas 146.000 horas de juego al mes, con los 76 kbit/s por jugador medidos.

**Lo que hace Miguel** (la cuenta y el pago son suyos):

1. Crear la cuenta en vultr.com.
2. Deploy → Cloud Compute (Shared CPU) → **Miami** → **Ubuntu 24.04** → **High Performance AMD, 2 vCPU, 4 GB, 100 GB NVMe ($24)**.
3. En «SSH Keys», pegar la llave pública de este computador (`~/.ssh/id_ed25519.pub`).
4. Deploy, y pasar la IP.

**Lo que hace el script**, desde este computador:

```bash
game/despliegue/subir.sh <ip>
```

- La primera vez instala Docker y deja abierto sólo SSH.
- Sube `game/` (~154 MB) sin lo de trabajo ni lo guardado, compila y levanta el juego.
- Termina con la dirección: `https://….trycloudflare.com`, un túnel rápido de Cloudflare que no pide dominio ni cuenta.
- Para subir una versión nueva, se vuelve a correr. Lo guardado (el volumen `datos`) no se toca.

**El servidor de la prueba (creado el 2026-12-15):** `mycity-miami`, IP `45.77.73.173`, vhp-2c-4gb con respaldos automáticos
($28,80/mes). Se creó con Jarvis (el flujo: `jarvis/flows/console-vultr-com/`) y `subir.sh` lo dejó andando en ~5 min: la dirección del
túnel rápido sale con `ssh root@45.77.73.173 'cd mycity && docker compose logs tunel-rapido' | grep trycloudflare`.
Al elegir el sistema, Vultr ofrece primero Ubuntu 26.10: hay que cambiarlo a 24.04 LTS.

**Lo que la prueba de concepto todavía no tiene:**

- **Una dirección fija:** la del túnel rápido cambia cada vez que el túnel arranca. Con dominio, el túnel con nombre (pasos 3 y 4).
- **Copias de la base:** lo guardado vive sólo en el disco del servidor. Para la prueba alcanza con los respaldos automáticos de Vultr, que
  se prenden en el panel y se pagan aparte. Litestream es el paso 5.
- **Entrar con Google y los pagos** (abajo, «Lo que todavía no está»). Se entra con cuenta y clave, y las monedas son las de bienvenida y
  las diarias.

## Pasos

### 0. Probar la imagen en local, antes de subir

Con el código de hoy, en otro puerto y con un volumen vacío, sin tocar `game-mycity` ni sus datos. La imagen de prueba se compila con
`GANCHOS=1`: lleva los ganchos de prueba del juego (`src/lib/ganchos.js`), que los recorridos usan para leer el juego. La de producción se
compila sin ellos. El pago simulado se prende sólo en la de prueba, porque los recorridos compran monedas.

```bash
cd game && docker build --build-arg GANCHOS=1 -t mycity-prueba:ganchos .
```

```bash
docker run -d --name mycity-prueba -p 127.0.0.1:8091:8080 -v mycity-prueba-datos:/datos -e MYCITY_PAGOS_SIMULADO=1 mycity-prueba:ganchos
```

```bash
node harness/recorridos/correr.mjs --contra=http://127.0.0.1:8091 --borrable
```

Al terminar: `docker rm -f mycity-prueba && docker volume rm mycity-prueba-datos`.

El 2026-12-12 pasaron los 4 recorridos (entrar, comprar monedas, pintar con el cupo de baldosas, quedarse sin monedas). La imagen arranca
en 2 s, arma Bogotá en 2,7 s y usa ~1 GB. Lo guardado sigue igual después de `docker restart`. La imagen de producción no trae
`window.__demo`.

### 1. El servidor

- **Tamaño:** 2 vCPU, 4 GB de RAM y 40 GB de disco, con Ubuntu 24.04. El proceso usa ~1 GB y un solo núcleo.
- **Dónde:** Vultr en Miami para la prueba de concepto (arriba). Si hiciera falta menos demora, Oracle en Bogotá.
- **Docker:** instalarlo (`curl -fsSL https://get.docker.com | sh`).
- **Sin puertos abiertos:** el túnel de Cloudflare sale desde adentro. Basta con SSH.

### 2. El juego en el servidor

La ciudad publicada (`datos/ciudades`) no está en git. Hay dos caminos.

**a) Compilar allá.** Copiar el repo y esa carpeta:

```bash
rsync -a --exclude node_modules --exclude dist --exclude harness --exclude assets-fuente --exclude blender game/ usuario@servidor:mycity/
```

**b) Compilar acá y mandar la imagen:**

```bash
cd game && docker compose build mycity
```

```bash
docker save game-mycity:latest | gzip | ssh usuario@servidor 'gunzip | docker load'
```

### 3. El dominio en Cloudflare

1. Agregar el dominio a Cloudflare (plan gratis) y poner sus servidores de nombres donde se compró.
2. **Reglas de caché** (Caching → Cache Rules):
   - «cachear todo» para `/assets/*`, `/models/*` y `/pieles/*/b/*`, porque los nombres llevan su versión;
   - nunca para `/api/*`.
3. El WebSocket pasa solo; no hay que activar nada.

### 4. El túnel

1. En Cloudflare, en Zero Trust → Networks → Tunnels: crear un túnel de tipo «Cloudflared» y copiar el token a `TUNNEL_TOKEN`.
2. En el mismo túnel, agregar un *public hostname*: el dominio (o `juego.dominio`) → servicio `http://mycity:8080`.

### 5. Las copias de la base

1. Crear un *bucket* en Cloudflare R2 (o Hetzner Object Storage) y una llave de acceso.
2. Llenar las variables `LITESTREAM_*`. En R2, `LITESTREAM_ENDPOINT` es `https://<cuenta>.r2.cloudflarestorage.com` y la región es `auto`.
3. Así quedan cubiertas la pintura, las cuentas, las monedas y los pedidos. Las baldosas y las ciudades se rehacen solas.

### 6. Arrancar

```bash
cd mycity && docker compose --profile tunel --profile respaldo up -d --build
```

- `restaurar` trae la base de la copia si el volumen está vacío: un servidor nuevo arranca con lo de antes.
- Para ver los registros: `docker compose logs -f mycity`.

### 7. Comprobar

- `curl https://<dominio>/api/salud` debe devolver `ok`, la CPU, la memoria y las conexiones.
- Abrir el juego en el navegador, entrar, caminar y pintar algo.

### 8. La prueba de carga desde Colombia, antes de abrir

Los jugadores simulados toman viviendas y escriben en la base: se hace con el servidor todavía vacío, y después se
borra.

1. En `.env`, poner `MYCITY_CONEXIONES_POR_IP=0` y reiniciar con `docker compose up -d`.
2. Desde un computador en Colombia, con el repo:

   ```bash
   node game/harness/pruebas/medir-carga.mjs --contra=https://<dominio> --borrable --via=ws --jugadores=100,500,1000,2000 --segundos=15
   ```

   Da la demora real (presencia p95), los kbit/s por jugador y la CPU y la memoria del servidor (de `/api/salud`).
   Un solo computador puede no alcanzar a simular miles: si el «simulador no da abasto», repartir entre varios.
3. Limpiar:
   1. `docker compose down`;
   2. `docker volume rm mycity_datos` (o el nombre que muestre `docker volume ls`);
   3. borrar la copia de prueba del *bucket*;
   4. quitar `MYCITY_CONEXIONES_POR_IP` del `.env`;
   5. volver a arrancar (paso 6).

### 9. Actualizar

Traer el código nuevo y correr `docker compose up -d --build mycity`. Las conexiones se cortan unos segundos y el
juego vuelve a conectarse solo.

## Lo que todavía no está

- **Entrar con Google de verdad:** hace falta crear el ID de cliente en Google Cloud con el dominio, y ponerlo en `MYCITY_GOOGLE_CLIENT_ID`.
- **Pagos de verdad:** en producción no se venden monedas mientras no haya un proveedor conectado
  (`servidor/pintura.mjs`, «la compra de monedas»).
  Sin pagos, cada jugador igual tiene, por ciudad, $ 100.000 de bienvenida, $ 10.000 diarios (`src/engine/moneda.js`) y 4 baldosas
  gratis; con eso se puede lanzar una beta sin cobrar.
- **Alertas:** vigilar `/api/salud`, por ejemplo con un monitor externo gratis, y el gráfico de tráfico del proveedor.
- **Más de un proceso:** por encima de ~4.000 jugadores a la vez en una máquina de la nube hay que repartir las ciudades entre procesos.
  Para lanzar no hace falta.
