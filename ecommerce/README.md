# ecommerce · probar una compra de tienda en qa de punta a punta

Una compra de prueba en Shopify o VTEX contra qa, mirada y cerrada desde `ecommerce`: qué comercio, qué mandó la tienda,
a qué usuario quedó pegada, sus tablas, y pasarla a aprobada, negada o cancelada como si la entidad hubiera
contestado. Todo contra la base compartida de dev, qa y staging: **hace falta la VPN de dev**.

## 1 · Levantar ecommerce

Es un proyecto suelto: no necesita ningún otro repo para mirar y cerrar solicitudes. Pide Go (1.25+), Node (20+), la
VPN de dev y el archivo `.env` de la raíz, que trae las claves de cada ambiente (ver los comentarios del archivo).

```bash
npm install
npm run dev
```

Abre http://localhost:5178 (la API queda en :5179). Dentro de my-tools es `make ecommerce`, y la app
Ecommerce de Cockpit lo levanta sola. Abajo a la izquierda, `Base: qa`, `local` o `prod`.

`prod` **sólo lee**, por Redash: busca la solicitud y sus tablas, pero el servidor rechaza borrar, dar de baja, pasar de
estado y dictar las centrales, y la interfaz no los ofrece. Es lento (cada consulta pasa por Redash: una búsqueda
tarda ~20 s y las tablas un poco más). Pide `PROD_REDASH_URL` y `PROD_REDASH_TOKEN` en el `.env`, con tu propio token.

En la cuenta VTEX `creditop` hay dos workspaces (registrado el 2026-11-12 en la tarea `integracion-vtex`; el `develop`
que nombraban versiones viejas de este README ya no existe):

- **`master` es PRODUCCIÓN.** Su app está en el ambiente Producción y la condición de pago «Creditop» de la tienda
  `creditop.myvtex.com` apunta a la afiliación «Creditop · producción», una sucursal de prod: **una compra hecha a mano
  en esa tienda crea una solicitud REAL en producción.** `master` no se toca.
- **`pruebas` es el de desarrollo**, con la app en QA: sus afiliaciones («Creditop · pruebas» y «Creditop · pruebas
  Mario») van a qa. Ahí se linkea al desarrollar el conector.

## 2 · Antes de comprar: dictarle tu persona a las centrales

El mock de centrales de qa contesta una persona por defecto (JUAN CARLOS PEREZ GOMEZ) para la cédula que no conoce.
En el panel derecho de `ecommerce` («Centrales de prueba», sin tabla abierta): cédula, nombres y apellidos tal como los
vas a escribir en el wizard → **Cargar en las centrales de qa**. Cargalo justo antes de comprar.

⚠ **Cada cédula guarda datos personales 4 veces por hora**, como mucho. La quinta cae en la pantalla «Límite de
intentos alcanzado» (`/rate-limit-exceeded`). El contador vive en el Redis del backend, no en la base: borrar
solicitudes o usuarios no lo reinicia, y desde acá no hay acceso para borrarlo. Cada intento que pasa vuelve a
contar la hora. Salida: esperar, o usar otra cédula (y cargarla en el paso 2).

## 3 · Comprar en VTEX

⚠ **No compres a mano en https://creditop.myvtex.com**: la condición de pago activa, «Creditop», va a PRODUCCIÓN (§1).
Qué conector y qué ambiente atienden lo decide la afiliación de esa condición, no la tienda.

La compra de prueba contra qa la hace el harness, que apunta la condición a una afiliación del workspace `pruebas` sólo
mientras compra, la devuelve al terminar (también con Ctrl-C) y se niega a comprar con una afiliación de `master`:

```bash
make harness-vtex TARGET=qa                 # por API: aprobada, negada, cancelada y tienda-cancela
make jarvis-vtex-purchase TARGET=qa         # una compra entera en tu Chrome, con Jarvis
```

Comprar a mano contra qa pide cambiar antes la afiliación de la condición de pago, que es configuración de la cuenta:
lo decide Miguel. Si al pagar el wizard no es el de qa (`originaciones-qa…`), no sigas: es producción.

Datos de la persona: un celular y un correo de prueba tuyos. El correo no puede ser el de una cuenta de administrador en
qa (el registro dice «correo ya registrado»): usá uno aparte, como `tu-nombre-test@creditop.com`. El código OTP llega a
Slack, canal `#qa-messages`.

Para ver el pedido y su estado del lado de la tienda: el admin de VTEX (enlaces del sidebar), con un usuario en la cuenta
`creditop`. Si al pagar no aparece Creditop, alguien cambió la condición de pago: avisale a Miguel.

## 3b · Comprar en la tienda de Shopify

La tienda de desarrollo, **creditop-dev-store** (enlaces en el bloque **Shopify** del sidebar: la tienda, sus pedidos y
la pantalla de la app). Paga con la app de Creditop del repo `shopify`, **desplegada en dev**
(`https://shopify-app.dev.creditop.com`, contra qa): la despliega la CI al mergear a `develop` y la versión publicada de
la app apunta ahí. No hay nada que levantar en ninguna máquina.

**Para comprar** sólo hace falta la contraseña de la tienda (te la da Miguel). Se elige «Creditop» en el checkout, se
hace la solicitud en el wizard de qa y, al aprobarse, el pedido queda pagado solo: el aviso de qa llega a la app, y si
no llegara, la app lo concilia en unos minutos. Con la solicitud negada o cancelada, Shopify no crea el pedido. Con
«Volver a la tienda» a mitad del wizard, el comprador ve la confirmación de Shopify y el pedido queda **pendiente** de
pago.

En la consola de abajo, pestaña **Conexiones**, se ve si la **Tienda** y la **App de pagos (dev)** contestan (el punto
de la pestaña lo resume; el botón lo vuelve a mirar). Si al pagar la tienda manda a un `trycloudflare.com`, quedó una
vista previa de `shopify app dev` en la tienda: avisale a Miguel.

## 4 · Mirar y cerrar la compra en ecommerce

Escribí el celular (`3016992677`) o pegá la URL del wizard. Se ven las solicitudes del celular, y de la abierta sus
tablas; tocar el título de una tabla muestra abajo qué es en palabras de negocio, y a la derecha su consulta.

En la barra del editor, si la solicitud vino de una tienda:

| botón | estado | la tienda recibe |
|---|---|---|
| Aprobar | 11 · Autorizada | `completed` (Shopify: pagado · VTEX: `approved`) |
| Negar | 6 · Negada | `failed` (VTEX: `denied`) |
| Cancelar | 8 · Cancelado | `cancelled` |

Va por el simulador del backend de qa, que le avisa a la tienda (un `UPDATE` a mano no le avisa). **Una sola vez por
solicitud**: la tienda no acepta un segundo resultado, así que después queda sólo **Volver a la tienda ↗**, que lleva
a donde vuelve el comprador y ahí se ve en qué quedó la compra. El bloqueo se recuerda en el navegador.

- VTEX: aprobada, el pedido queda 30 minutos en `window-to-cancel` y no cobra hasta facturarlo (`start-handling` +
  `invoice`; pedile el comando a Miguel).

## 4b · El lado de VTEX: qué pasó en la tienda y qué no cuadra

Una solicitud que vino de VTEX muestra arriba la sección **VTEX**: el pedido y la transacción en la cuenta `creditop`,
cuánto tardó el conector en contestar el authorize del checkout, el historial de la transacción (hora UTC) y las
**incidencias**, dichas en palabras de negocio. En el bloque **VTEX** del sidebar, **Pedidos con incidencias** lista los
pedidos VTEX de los últimos 7 días que tienen alguna, también los que no tienen solicitud (que no se pueden buscar por
celular); cada fila se despliega con su detalle.

El mismo bloque dice **qué versión del conector** corre en cada workspace: `master` (la publicada e instalada, en
producción) y `pruebas`, el que atiende las compras contra qa. Si `pruebas` dice **linkeada**, alguien la subió desde su
máquina con `vtex link` para probar una versión sin publicar; sigue así hasta que se deslinkee. La lista de versiones
publicadas del registro no se puede ver: VTEX la niega a la llave y a los usuarios de la cuenta. **Admin · apps
instaladas** abre lo mismo en el admin.

| incidencia | qué quiere decir |
|---|---|
| el conector no contestó a tiempo | el authorize del checkout cortó (`ProxyTimeout`): VTEX negó el pago y el comprador volvió al checkout sin aviso |
| tardó N s en contestar | el authorize del checkout pasó de 1,5 s: el comprador esperó, y VTEX a veces corta a los ~2 s |
| reintento sin contestar a tiempo | un authorize posterior (tras el aviso de Creditop, o el de cada hora) cortó: el resultado llegó tarde a la tienda |
| cancelación trabada | VTEX pidió cancelar, el conector contestó `cancellation-not-supported` y la transacción quedó en `Cancelling` |
| estados distintos | Creditop en 11 y VTEX sin aprobar; Creditop en 6, 7 u 8 y VTEX aprobado; VTEX cancelado y la solicitud viva |
| otro resultado ignorado | Creditop mandó un segundo resultado después de que VTEX canceló (`cannot advance from Cancelled`) |
| nunca llegó al wizard | el pedido de Creditop no tiene solicitud, con la causa si se sabe |

Sólo lee (OMS y la API de pagos de VTEX), sólo en `local` y `qa`, y necesita la llave de la cuenta: `VTEX_ACCOUNT`,
`VTEX_APP_KEY` y `VTEX_APP_TOKEN`. Se busca en este orden y gana el primero que la tenga (`server/env.go`, `env()`): el
proceso, el `.env` de ecommerce y `connectors/.env`, el lugar único de las credenciales. ⚠ Si el `.env` de ecommerce
todavía trae una copia, esa copia gana aunque `connectors/.env` tenga otra más nueva. Sin ninguna, la sección lo dice y
lo demás anda igual.
Los mensajes de VTEX se recortan en el servidor: el cuerpo de cada llamada (el comprador) no llega al navegador.

## 5 · Repetir de cero

- La **basura** de una solicitud la borra con lo que cuelga de ella (con copia en `.backups/`). Si es la última
  del usuario, pregunta si darlo de baja: así su celular, correo y cédula quedan libres para registrarse de nuevo.
- La basura al lado de una **persona** (buscando por celular, correo o cédula) da de baja a un cliente sin
  solicitudes, o lo borra del todo si ya estaba dado de baja. Las cuentas del equipo no se tocan.
- No reinicia el límite de 4 intentos por hora del paso 2.

### Borrar a una persona entera (por consola)

Para dejar un celular, un correo o una cédula de prueba como nuevos, también con créditos (la papelera del admin no
deja dar de baja a quien tiene uno), se borra a la persona entera:

```bash
go run ./server -target qa -purge-person 3000000077                          # el plan: sólo lee
go run ./server -target qa -purge-person 3000000077 -confirm 3000000077 -rollback   # todo, y lo deshace
go run ./server -target qa -purge-person 3000000077 -confirm 3000000077             # borra
```

- **Quién cae:** el dato puede ser un celular, un correo o una cédula, y la búsqueda se expande: las bajas viejas
  de la misma cédula (`-t<n>`), los registros a medias del mismo celular (`TEMP-…`) y las cuentas con el mismo
  correo. Sólo clientes: una cuenta de asesor o de admin con el mismo celular sale en el plan como protegida.
- **Qué se borra:** sus usuarios, sus solicitudes, toda fila con su `user_id` o el `user_request_id` de sus
  solicitudes, y las nietas que cuelgan de esas por otra columna (`otp_id`, `user_request_product_id`,
  `request_history_id`…), descubiertas en el esquema de cada base. Si otra fila apunta a la persona por otra columna
  (la persona como codeudor de otro), esa referencia se vacía. Medido en qa el 2026-12-16: el celular de Oscar
  (3224675745) juntaba 13 cuentas, 65 solicitudes y 3.924 filas en 44 tablas.
- **Qué se queda:** la lista negra de cédulas y los dictados de centrales (configuración de pruebas, se cuentan en el
  plan), la cuenta de Cognito y los archivos en S3. También **las tablas de auditoría** (`*_audit`, `*_audits`): en qa
  las llenan triggers, y al borrar una solicitud o un usuario escriben una fila con la foto completa de lo borrado. Esa
  fila es la constancia del borrado y se queda, así que los datos de la persona siguen en `applications_audit` y
  `users_audit` (el plan las cuenta en `kept`). Las columnas calculadas (`STORED GENERATED`, como
  `device_lock_grace_periods.active_user_request_id`) no se siguen: MySQL no deja escribirlas y salen de otra columna
  de la fila.
- **Guardas:** sólo `local` y `qa`; la confirmación es el mismo dato; topes de 30 usuarios y 300 solicitudes (una
  cédula fija de la automatización de QA junta hasta 57 bajas `-tN` y es la misma persona: después de leer el plan,
  `-max-users 60` o `-max-requests N` los suben); una
  copia de cada fila en `.backups/`; todo en una transacción; y antes de confirmar cuenta los huérfanos (filas que
  todavía apuntan a algo borrado): si hay uno, deshace todo y dice dónde. El código: `server/purge_person.go`.

## Productos de prueba

Las 6 bicicletas están en el catálogo de la cuenta, que es uno solo para todos los workspaces (`master` y
`pruebas`), con el mismo nombre y SKU. Un producto nuevo de VTEX tarda en aparecer en la tienda hasta que VTEX lo indexa.

## Por consola

```bash
go run ./server -target qa -q 504073      # dentro de my-tools: make ecommerce-lookup Q=504073 TARGET=qa (sólo lee)
go test ./server                          # las pruebas puras: parseo, VTEX, caché de esquema, «prod sólo lee»
```

Más: `go run ./server -h` (borrar con plan y `-rollback`, dar de baja, cargar el perfil de
`.profile.json`).

## Lo que ya confundió

- **Hay dos cosas que se llaman «ecommerce».** Esta app MIRA y CIERRA una compra que ya existe. El canal de tienda del
  harness (`make harness-ecommerce`, `harness/bin/ecommerce`, skill `harness-canal-ecommerce`) la CREA: entra al wizard
  por el checkout de una tienda simulada. La compra en la tienda VTEX de verdad es `make harness-vtex TARGET=qa`.

- **La identidad puede pasar con otra persona.** Si Ágil Data devuelve otro nombre, la cadena pregunta a TusDatos, y
  el mock de TusDatos de qa contesta `match` sin nombre (solicitud 504073). Para una prueba limpia, el paso 2 siempre.
- **El monto de VTEX trae centavos** (504073: 242.259,56) y pasa así a la solicitud.
- El simulador no deja fila en el historial de estados: la línea de estados termina en 9 aunque la solicitud esté en 11.
