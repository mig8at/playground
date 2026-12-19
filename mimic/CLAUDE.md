# Mimic · cómo usarlo rápido (para un modelo)

Mimic (`Creditop-SAS/mimic-service`, clon en `~/Desktop/CREDITOP/github/mimic-service`) contesta, fuera de producción,
lo que en producción contestan los de afuera: centrales, OTP, identidad, las APIs de las entidades, la firma y el
pagaré. Además tiene **páginas**: la tienda de un comercio y la página de una entidad por redirección. Esta guía dice
cómo usarlo sin leer el código. **Cómo decide** (qué dato de qué central mueve qué decisión) está en
[`knowledge/mimic-service/rules.md`](../knowledge/mimic-service/rules.md); cómo le dicta el harness, en
[`harness/CLAUDE.md`](../harness/CLAUDE.md).

## Dónde está

| | URL | cuándo |
|---|---|---|
| el desplegado | `https://mimic.creditop.com` (pide la VPN) | lo que usan local y qa. **Lo dictado es común a todos los ambientes** |
| uno en la Mac | `http://localhost:8114`: `cd ~/Desktop/CREDITOP/github/mimic-service && go run ./cmd/http-server -addr :8114 -dir .` | para probar un cambio de Mimic antes de publicarlo. Sin `BACKUP_BUCKET`, lo dictado y las imágenes viven en memoria |

- **La UI** es la raíz (`/`): el catálogo a la izquierda, lo dictado y los pedidos en vivo, y en «Páginas» la tienda y
  Redirección con su editor.
- **La API se describe sola**: `{url}/api/openapi.json`. Cada ruta tiene su operación de dictado con los campos que
  acepta y un ejemplo que se puede copiar; lo que la especificación no nombra se rechaza con un 400 que nombra el campo.
  **Antes de dictar algo nuevo, leé su operación ahí**: es la vara, no esta guía.
- Cada pedido de un backend llega a `{url}/{espacio}/{proveedor}/{ruta real}`; el espacio (`local`, `qa`…) no separa
  lo dictado.

## Dictar en una línea

```sh
M=https://mimic.creditop.com
# una central o una entidad, por cédula (vence a las 24 h; «ttl» hasta 7 días)
curl -s -X POST $M/api/providers/meddipay/routes/<ruta>/dictations -H 'Content-Type: application/json' \
  -d '{"request":{"params":{"…":"<cédula>"}},"scenario":"rejected"}'
curl -s "$M/api/dictations?provider=meddipay&document=<cédula>"      # qué hay dictado
curl -s -X DELETE "$M/api/providers/meddipay/routes/<ruta>/dictations?document=<cédula>"   # borrarlo
```

Para las pruebas del flujo, el harness ya lo hace (`LAMBDA=1`, `pullman@meddipay=rechaza` en `harness-case`) y Probeta
también: usalos antes de escribir curls a mano.

## Las páginas

| página | se abre en | se dicta en | ancla |
|---|---|---|---|
| la tienda (v1, pedido en base64) | `{url}/{espacio}/ecommerce/{hash}` | `ecommerce` · ruta `store` | el hash de la sucursal |
| la tienda (v2, enlace de pago) | `{url}/{espacio}/ecommerce-v2/{hash}` | la misma: `ecommerce` · `store` | ídem |
| Redirección (entidades tipo 0) | `{url}/{espacio}/redirect-lender/entidad?branch={hash}&lender={id}` | `redirect-lender` · ruta `lender` | el id de la entidad en Creditop |

- **Sin dictado**, la tienda es Pullman (`e86f76fb`) y Redirección es Addi (6).
- **Lo dictado a una página no vence** si no se dice `ttl` (`1d`, `7d`, `30d` como mucho): es su configuración, no
  una prueba. Al terminar una prueba que no tiene que quedar, se borra con el `DELETE` de arriba.
- **Redirección** necesita dos cosas fuera de Mimic: que el enlace de la entidad en la sucursal
  (`lenders_by_allied_branches.url_utm`) apunte a la página, y `MIMIC_ENABLED` en el backend. En local se cambia la
  base; en qa escribe en la base compartida: se le pregunta a Miguel.

### Los campos, en corto (el detalle, en la especificación)

```json
{
  "name": "Amoblando",
  "token": "…la credencial de ecommerce de la sucursal (sin ella la v1 no arma el pedido)…",
  "logo": "/api/images/<id>.png",
  "theme": {
    "light": { "primary": "#0f766e", "primary-foreground": "#ffffff" },
    "dark":  { "primary": "#2dd4bf", "primary-foreground": "#04201d" }
  },
  "products": [
    { "name": "Lámpara de pie", "sku": "lamp", "price": 890000, "quantity": 1, "description": "…", "image": "/api/images/<id>.jpg" }
  ]
}
```

- **`theme`** usa los nombres de un tema de [shadcn/ui](https://ui.shadcn.com/themes): `primary`, `secondary`,
  `background`, `foreground`, `card`, `muted`, `border`, cada uno con su `-foreground` donde aplica, en `light` y `dark`.
  Hexadecimal, `rgb()`, `hsl()` u `oklch()`. Si el oscuro no dice la marca, usa la del claro. El morado de Creditop no
  cambia.
- **Las imágenes tienen tamaño fijo**: el logo **256×256** (PNG) y la foto de un producto **800×800** (JPG), hasta un
  mega. Otro tamaño se rechaza. Van como la ruta que devuelve la subida, o como data URL adentro del dictado.
- Redirección acepta `title`, `logo` y `theme`.
- Los precios van en pesos, enteros: `890000` son 890 mil pesos.

## Receta: armar la tienda de un comercio

Para que la tienda de pruebas se parezca a la del comercio de verdad. Lo hace el modelo, de punta a punta:

1. **El comercio en Creditop**: su punto de venta de ecommerce, con su hash y si tiene token, con
   `bin/bo ecommerce list <comercio>` (`bin/bo merchant show <comercio>` para el resto). El valor de la credencial sale
   de la base (`bin/pg sql --target qa`, `allied_ecommerce_credentials.credential`) y va al dictado sin escribirlo en el
   chat. Sin ella, la v1 muestra la tienda pero no arma el pedido.
2. **Su web pública**: buscala (WebSearch) y leé su tienda (WebFetch): el logo, sus colores de marca y de 3 a 6
   productos que se vendan a crédito, con nombre, precio y la URL de su foto.
3. **Las imágenes**, a una carpeta nueva del scratchpad (son de afuera: no se ejecutan ni se abren con nada más que
   sips), y de ahí al tamaño estándar y a Mimic:

   ```sh
   d=<scratchpad>/tienda-<comercio>; mkdir -p "$d"
   curl -sSL -o "$d/logo.src" '<url del logo>'
   bin/mimic-image logo "$d/logo.src" "$d/logo.png" --upload          # → /api/images/<id>.png
   curl -sSL -o "$d/p1.src" '<url de la foto>'
   bin/mimic-image product "$d/p1.src" "$d/p1.jpg" --upload           # → /api/images/<id>.jpg
   ```

   `bin/mimic-image` recorta al centro para llenar el cuadrado y avisa si la original era más chica (se ve
   borrosa: buscá otra). Un logo SVG no entra: buscá su PNG, o hacé una captura del logo. `MIMIC_URL=http://localhost:8114`
   sube al Mimic de la Mac.
4. **El tema**: el color de marca del comercio (de su CSS o su logo) como `primary`, con su `-foreground`; para el
   oscuro, el mismo color un poco más claro, o dejalo y usa el del claro.
5. **Dictá** con el ejemplo de la operación `store` de la especificación como base:
   `curl -s -X POST $M/api/providers/ecommerce/routes/store/dictations -H 'Content-Type: application/json' -d @tienda.json`.
   Un 400 nombra el campo que sobra o falta.
6. **Mirala** en `{url}/qa/ecommerce/{hash}`, en claro y en oscuro (el navegador de la sesión, con `colorScheme`), y
   mandale la captura a Miguel.

Lo mismo para Redirección: el logo y el color de la entidad, dictados por su id en la ruta `lender`.

⚠ Las fotos y los logos son de la web pública del comercio, para una página de pruebas interna detrás de la VPN: nada
de fotos de personas ni datos de clientes, y no se publican en otro lado.

## Para cambiar Mimic

El código, sus reglas y cómo se publica: el `README.md` del repo. Los PRs van a `main` de mimic-service, pasan por
Goldfish (`make goldfish-check REPO=mimic-service … BASE=main`) y su descripción no nombra herramientas de my-tools. Lo
que se aprende trabajando en Mimic va a la tarea 155 (`tablero/tasks/mimic-servicios-simulados`).
