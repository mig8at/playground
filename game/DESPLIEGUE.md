# Poner mycity en producción

Guía para montar el juego en un servidor propio (2026-12-10). La recomendación de fondo está en la conversación
de ese día: un servidor privado virtual (VPS) con Cloudflare gratis adelante, porque lo caro es el tráfico de
salida, no la CPU.

## Lo que hay

| archivo | qué es |
|---|---|
| `Dockerfile` | La imagen: compila el juego con vite y corre `servidor/produccion.mjs`, que escucha en el puerto 8080 |
| `.dockerignore` | Lo que no entra a la imagen: `harness`, `blender`, `assets-fuente`, `fuentes` y `public/models/pelos-ia` (445 MB que el juego no usa) |
| `docker-compose.yml` | Tres piezas: `mycity` (el juego), `tunel` (Cloudflare Tunnel) y `respaldo`/`restaurar` (Litestream) |
| `despliegue/litestream.yml` | La copia continua de la base a un almacenamiento S3 |

Medido el 2026-12-10, con la imagen corriendo en local y `medir-carga --contra`:

- 2000 jugadores en una ciudad: 26 % de un núcleo, 76 kbit/s por jugador, ~1,1 GB de memoria.
- Al arrancar, la ciudad 1|3 queda armada en 2,6 s.

Falta medirlo en un servidor de verdad y desde Colombia (paso 8).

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
- **Dónde:**
  - Hetzner en EE. UU. (Ashburn o Hillsboro) si se busca precio;
  - un proveedor con región en Bogotá si se busca la menor demora.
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
