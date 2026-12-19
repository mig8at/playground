# Mimic · cómo usarlo rápido (para un modelo)

Mimic (`Creditop-SAS/mimic-service`, clon en `~/Desktop/CREDITOP/github/mimic-service`) contesta, fuera de producción,
lo que en producción contestan los de afuera: centrales, OTP, identidad, las APIs de las entidades, la firma y el
pagaré. Además tiene **páginas**: la tienda de un comercio y la página de una entidad por redirección. Esta guía dice
cómo usarlo sin leer el código, y esta carpeta tiene su herramienta: **`bin/mimic`**, que recorta y sube las imágenes
y dicta las páginas desde un JSON. **Cómo decide** (qué dato de qué central mueve qué decisión) está en
[`knowledge/mimic-service/rules.md`](../knowledge/mimic-service/rules.md); cómo le dicta el harness, en
[`harness/CLAUDE.md`](../harness/CLAUDE.md).

## Dónde está

| | URL | cuándo |
|---|---|---|
| el desplegado | `https://mimic.creditop.com` (pide la VPN) | lo que usan local y qa. **Lo dictado es común a todos los ambientes** |
| uno en la Mac | `http://localhost:8114`: `cd ~/Desktop/CREDITOP/github/mimic-service && go run ./cmd/http-server -addr :8114 -dir .` | para probar un cambio de Mimic antes de publicarlo. Sin `BACKUP_BUCKET`, lo dictado y las imágenes viven en memoria |

- **La UI** es la raíz (`/`): el catálogo a la izquierda, lo dictado y los pedidos en vivo. Las «Páginas» (la tienda v1
  y v2, Redirección) muestran sus rutas como cualquier servicio, y la página misma en el detalle de la derecha.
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
| la venta exprés de Brilla | `{url}/{espacio}/brilla/express/{idRequest}` (la `expressSaleUrl` que da el cupo) | `brilla` · ruta `webhook`: el token del aviso | el slug de la entidad (`brilla`) |
| la caja de Corbeta (canal QR) | `{url}/{espacio}/corbeta/caja` | no se dicta | — |

- **Sin dictado**, la tienda es Pullman (`e86f76fb`) y Redirección es Addi (6).
- **Lo dictado a una página vence siempre** (decisión de Miguel, 2026-12-19): una semana si no se dice `ttl`, y como
  mucho **30 días** (`1d`, `7d`, `30d`; más se recorta). No hay `never`: una página olvidada vuelve sola a la de por
  defecto. Para que dure más se **alarga antes de que venza**, con `bin/mimic extend store <hash>` (o un `PATCH` a la
  ruta de dictado con `{"ttl": "30d"}`): vence a 30 días desde ese momento, no sumado, así no se juntan meses. Lo vencido
  se vuelve a dictar. Al terminar una prueba que no tiene que quedar, se borra con el `DELETE` de arriba.
  ⚠ Hasta que se publique la rama de Mimic con esta regla, el desplegado sigue dejando sin vencer lo dictado sin `ttl`.
- **Redirección** necesita dos cosas fuera de Mimic: que el enlace de la entidad en la sucursal
  (`lenders_by_allied_branches.url_utm`) apunte a la página, y `MIMIC_ENABLED` en el backend. En local se cambia la
  base; en qa escribe en la base compartida: se le pregunta a Miguel.

### Brilla y Corbeta: lo que pasa después de aprobado

- **Brilla** (venta exprés): el cupo abre la venta y manda al cliente a la página de Mimic, donde completa, rechaza o
  anula la compra. Mimic le manda al backend el aviso de Brilla y muestra el OTP que el asesor escribe en Creditop; la
  validación del OTP formaliza (11). Necesita **el token del aviso dictado**: se emite en el backend del ambiente
  (`artisan lender-webhooks:issue-brilla-token brilla`, sale una sola vez) y se dicta en `brilla` · `webhook` sin
  mostrarlo en el chat. Para usarlo en un ambiente, además: la credencial comercio-entidad con
  `api_url` `{url}/{espacio}/brilla/api` y `BRILLA_ALLOWED_HOSTS` del backend con `creditop.com` (exige https: en la Mac
  sólo sirve el Mimic desplegado).
- **Corbeta** (el código de compra de Alkosto, K-TRONIX y Alkomprar): `CORBETA_HOST={url}/{espacio}/corbeta` en los dos
  monolitos. El backend genera la orden y su PIN; en la caja se factura, y desde ahí el código deja de mostrarse y la
  conciliación la ve facturada. Las órdenes viven 2 horas.

El detalle de los dos, con lo medido, en el README de mimic-service.

### Los campos, en corto (el detalle, en la especificación)

**Obligatorio en una tienda**: `name`, al menos un producto y un token: `token` (la v1) o `link_token` (la v2), al
menos uno, el de la versión que se va a probar. Sin eso Mimic no la deja dictar (400 que nombra lo que falta). La
página de Redirección sólo pide su nombre.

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
    { "name": "Lámpara de pie", "sku": "lamp", "price": 890000, "description": "…", "image": "/api/images/<id>.jpg" },
    { "name": "Sofá tres puestos", "sku": "sofa", "price": 2490000, "images": ["/api/images/<id>.jpg"],
      "colors": [ { "name": "Verde salvia", "hex": "#3f6b5c", "images": ["/api/images/<id>.jpg"] } ],
      "reviews": [ { "author": "Laura M.", "rating": 5, "text": "Cómodo.", "date": "2026-11-30" } ] }
  ]
}
```

- **Cada producto tiene su ficha**: al tocar su foto o su nombre se abre, con las fotos en grande (`images`, hasta 8),
  los **colores** (`colors`: `name`, `hex` de la muestra y sus `images`; el color elegido cambia las fotos y va al
  pedido en el nombre, «Sofá tres puestos · Terracota», y en el sku, `sofa-terracota`), la descripción entera (hasta
  600 letras; en la vitrina se ven dos líneas) y las **opiniones** (`reviews`: `author`, `rating` de 1 a 5, `text?`,
  `date?` como AAAA-MM-DD) con su promedio. Un producto con colores se elige en la ficha («Elegir color»). Sin
  `image`, la portada es la primera de `images` o del primer color.
- **El carrito arranca vacío.** `quantity` lo carga sólo si se dice (para probar una compra puntual; con colores, va
  del primero).

- **`theme`** usa los nombres de un tema de [shadcn/ui](https://ui.shadcn.com/themes): `primary`, `secondary`,
  `background`, `foreground`, `card`, `muted`, `border`, cada uno con su `-foreground` donde aplica, en `light` y `dark`.
  Hexadecimal, `rgb()`, `hsl()` u `oklch()`. Si el oscuro no dice la marca, usa la del claro. El morado de Creditop no
  cambia.
- **Las imágenes tienen tamaño fijo**: el logo **256×256** (PNG) y la foto de un producto **800×800** (JPG, o PNG si tiene
  transparencia), hasta un mega. Otro tamaño se rechaza. Van como la ruta que devuelve la subida, o como data URL adentro del dictado; con
  `bin/mimic page`, como archivo o URL, y el CLI las recorta y las sube.
- Redirección acepta `title`, `logo` y `theme`.
- Los precios van en pesos, enteros: `890000` son 890 mil pesos.

## `bin/mimic`: la herramienta

El CLI de esta carpeta (`mimic/main.go`; `bin/mimic` lo compila solo cuando cambia). Habla con el Mimic de
`MIMIC_URL` o `--mimic` (por defecto el desplegado; `http://localhost:8114` el de la Mac). `bin/mimic help` da todo.

| para | comando |
|---|---|
| llevar una imagen a su tamaño | `bin/mimic image logo\|product <archivo o URL> [salida] [--fit cover\|contain] [--upload]` |
| subir una que ya tiene su tamaño | `bin/mimic upload <archivo>` |
| ver qué campos tiene una página y un cuerpo para copiar | `bin/mimic example store\|lender` |
| dictar la tienda de una sucursal | `bin/mimic page store <hash> tienda.json [--ttl 7d]` |
| dictar la página de una entidad | `bin/mimic page lender <id> entidad.json` |
| cómo está, en una línea (cuánto le queda, cuántos productos, colores y fotos) | `bin/mimic status store <hash>` · `status lender <id>` |
| ver lo dictado (el token, tapado) y la URL | `bin/mimic show store <hash>` · `show lender <id> --branch <hash>` |
| la URL de la página | `bin/mimic url store <hash> [--v2] [--space local]` · `url lender <id> --branch <hash>` |
| alargar lo dictado (30 días desde ahora, el tope) | `bin/mimic extend store <hash>` · `extend lender <id> [--ttl 7d]` |
| volver al default | `bin/mimic rm store <hash>` · `rm lender <id>` |

**Cambiar algo de una página es volver a dictarla entera** con `page` y el mismo JSON corregido: un producto, el
nombre, una foto. No hay cambios por partes a propósito, así lo dictado es siempre un JSON completo. Guardá el JSON de
cada tienda sin el token (es la credencial de la sucursal): el token se pone la primera vez y `page` conserva el que ya
tiene lo dictado cuando el JSON no lo trae. Sin token ni dictado previo, `page` frena antes de subir las fotos.

- **`image`** lee PNG, JPG y GIF, y con `sips` también WebP, HEIC, AVIF y TIFF (lo que suelen servir las tiendas). Un
  SVG no entra: buscá el PNG o sacale una captura. Avisa si la original era más chica que el tamaño (se ve borrosa).
  - `logo` sale de 256×256 en PNG y **entero** (`contain`): centrado y rellenado con el color de su esquina, para que
    un logo ancho no pierda las letras.
  - `product` sale de 800×800 y **llena el cuadrado** (`cover`): recorta lo que sobra a los costados. Para un
    producto alto sobre fondo blanco (una lámpara, una nevera), `--fit contain` lo deja entero. Sale en JPG, salvo
    que la foto tenga transparencia: entonces sale en **PNG**, que la tienda pone sobre la base de su tema. Pasarla a
    PNG no le saca el fondo a una foto que lo trae pegado (la de casi cualquier tienda): eso pide recortarla antes.
- **`page`** lee el cuerpo de un JSON. Ahí `logo` y la `image` de cada producto pueden ser **un archivo** (relativo al
  JSON) **o una URL**: el CLI los recorta a su campo, los sube y dicta con su ruta. Lo que ya es `/api/images/…` queda.
  Un campo mal escrito vuelve con el 400 de Mimic, que lo nombra. `--json` da la salida para un programa.
- `bin/mimic-image` es el nombre viejo de `bin/mimic image`.

## Las fotos modeladas: el catálogo genérico

Cuando no hay una foto del comercio, o para una tienda de pruebas genérica, el producto se **modela** con
[Sculta](https://github.com/wrong-nebula/sculta), un motor 3D sin interfaz (lo instaló Miguel en la Mac con su script;
un agente no instala programas de internet). `bin/mimic` lo renderiza siempre con la misma cámara —desde adelante a la
derecha y un poco arriba, angosta— **encuadrada sola** según la caja del producto, así todo el catálogo sale con la
misma luz, el mismo ángulo y aire alrededor, a 800×800. Sculta no suaviza las orillas: se renderiza a 2048×2048 (su
máximo) y se achica a 800 promediando, para que los bordes no salgan en escalera.

| para | comando |
|---|---|
| la foto de un modelo | `bin/mimic model <sku o archivo.sculta> [salida.png] [--color #hex] [--angle …] [--upload]` |
| las fotos de todo el catálogo | `bin/mimic catalog [--out carpeta] [--upload] [--json]` |
| una tienda entera con fotos modeladas, por color y ángulo | `bin/mimic page store <hash> tienda.json` con `model` en cada producto |

Los modelos están en [`catalog/`](catalog/), uno por producto, con su sku de nombre: `bed` (cama), `mattress`
(colchón), `sofa`, `fridge` (nevera), `washer` (lavadora), `tv`, `phone` (dos celulares, frente y espalda), `laptop`,
`motorcycle`, `bicycle` y `blender` (licuadora: lo más barato, 289 mil pesos en el ejemplo, para probar el monto mínimo de una entidad).

- **El color**: la línea `# paint: material, …` de cada modelo dice qué piezas cambian con `--color`. El primer
  material toma el color tal cual y los demás guardan la proporción que tenían con él (el frente de un celular sigue
  más oscuro que su espalda). Lo que no está en la línea (patas, pantallas, un cojín de acento) no cambia.
- **Los ángulos**: `three-quarter` (la de siempre, la portada), `front`, `side` y `back`.
- **En una tienda, lo más corto es `model`**: un producto con `"model": "sofa"` (un sku del catálogo, o un `.sculta`
  relativo al JSON) se fotografía solo al dictarlo: tres fotos (`three-quarter`, `front`, `side`; otros con
  `"angles"`) por cada color de `colors` que no traiga fotos, pintadas de su `hex`, o en `images` si no hay colores.
  `model` y `angles` son del CLI: no llegan a Mimic. Cada foto tarda ~0,2 s: una tienda de 11 productos con colores
  (72 fotos) se dicta en ~10 s. El ejemplo, con todo el catálogo, colores y opiniones:
  [`examples/home-store.json`](examples/home-store.json) (sin el `token` de la sucursal: se agrega para dictarla, o
  se dicta sobre una tienda que ya lo tiene).

**Para modelar uno nuevo** (`catalog/<sku>.sculta`; `sculta spec` es la referencia del lenguaje):

- Metros, Z arriba, el piso en `z=0` y **el frente del producto hacia +y** (los vehículos, de costado: el frente hacia
  +x). La cámara ya mira desde ahí: no se pone cámara en el modelo.
- Cada parte es una línea con nombre: una primitiva (`box`, `cyl`, `torus`, `tube`, `extrude2d`…), sus operaciones con
  `|` (`bevel(all, ancho, segs=4)` para cantos suaves, `rot`, `move`) y su `mat("nombre", color=(r,g,b), metallic=…,
  roughness=…)`. La tela va mate (`roughness` 0,9), el metal con `metallic` 0,6–0,9.
- `rot` gira alrededor del origen: una pieza que va girada se arma en el origen, se gira y **después** se mueve
  (`… | rot(0,0,-30) | move(x,y,0)`), si no termina en otro lado.
- `bevel(vertical, …)` redondea los cantos verticales, no las esquinas de una cara: un rectángulo de esquinas
  redondeadas (un celular) se arma con `extrude2d` de su contorno (ver `phone.sculta`).
- **`cyl` y `cone` van centrados en su altura** (un `box` con `z0=` se apoya en el piso; ellos no): se suben con
  `move(0, 0, h/2)` o la pieza queda hundida o flotando (ver `blender.sculta`).
- Mirá cada render antes de darlo por bueno: `bin/mimic model <sku> /tmp/x.png` y abrilo. `go test ./mimic` renderiza
  todo el catálogo.
- **La foto sale sin fondo**, en PNG y con una sombra suave debajo (`cutout.go`): Sculta pinta detrás un degradé
  vertical (cada fila de un solo color) y no sabe dejarlo transparente, así que se saca lo que en su fila es de ese
  color, sobre el render grande, y al achicarlo las orillas quedan suaves. Así el producto se ve sobre la base de la
  tienda en claro y en oscuro, sin un recuadro blanco. Recortar suma ~0,3 s por foto: una tienda de 72 fotos se dicta
  en ~30 s. Las fotos dictadas antes siguen en JPG con su fondo; se pasan a PNG volviendo a dictar la tienda.

Se ve como un catálogo ilustrado (sombreado suave, sin reflejos ni texturas), no como una foto: para la tienda de un
comercio real, mejor sus fotos (la receta de abajo).


## Receta: armar la tienda de un comercio

Para que la tienda de pruebas se parezca a la del comercio de verdad. Lo hace el modelo, de punta a punta:

1. **El comercio en Creditop**: su punto de venta de ecommerce, con su hash y si tiene token, con
   `bin/bo ecommerce list <comercio>` (`bin/bo merchant show <comercio>` para el resto). El valor de la credencial sale
   de la base (`bin/pg sql --target qa`, `allied_ecommerce_credentials.credential`) y va al JSON sin escribirlo en el
   chat. Sin ella (ni el `link_token` de la v2) Mimic no deja dictar la tienda.
2. **Su web pública**: buscala (WebSearch) y leé su tienda (WebFetch): el logo, su color de marca y de 3 a 6 productos
   que se vendan a crédito, con nombre, precio en pesos y **la URL de su foto** (la de la imagen, no la de la página
   del producto).
3. **El JSON**, partiendo de `bin/mimic example store`: las URLs de las fotos van tal cual en `image` y la del logo en
   `logo`; el color de marca como `primary` (con el texto sobre él se encarga Mimic si va en hexadecimal). Guardalo en
   una carpeta nueva del scratchpad:

   ```json
   {
     "name": "Amoblando",
     "logo": "https://amoblando.com/logo.png",
     "theme": { "light": { "primary": "#0f766e" } },
     "products": [
       { "name": "Sofá tres puestos", "sku": "sofa-3", "price": 2500000, "image": "https://amoblando.com/img/sofa.webp" }
     ]
   }
   ```

4. **Dictá**: `bin/mimic page store <hash> tienda.json`. Recorta y sube cada imagen, dicta y devuelve la URL. Si una
   imagen avisa que se agrandó, buscá una más grande; si una URL no baja (la tienda bloquea), bajala con el navegador
   de la sesión a la carpeta y poné el archivo en el JSON.
5. **Mirala** en la URL que dio, en claro y en oscuro (el navegador de la sesión, con `colorScheme`), y mandale la
   captura a Miguel. Si algo no queda, cambiá el JSON y volvé a dictar: lo dictado se reemplaza.

Lo mismo para Redirección: `bin/mimic example lender`, un JSON con `title`, `logo` y `theme`, y
`bin/mimic page lender <id> entidad.json`.

⚠ Las fotos y los logos son de la web pública del comercio, para una página de pruebas interna detrás de la VPN: nada
de fotos de personas ni datos de clientes, y no se publican en otro lado.

## Para cambiar Mimic

El código, sus reglas y cómo se publica: el `README.md` del repo. Los PRs van a `main` de mimic-service, pasan por
Goldfish (`make goldfish-check REPO=mimic-service … BASE=main`) y su descripción no nombra herramientas de my-tools. Lo
que se aprende trabajando en Mimic va a la tarea 155 (`tablero/tasks/mimic-servicios-simulados`).
