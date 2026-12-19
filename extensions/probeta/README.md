# Probeta v0 · extensión de Chrome

Pruebas a mano del **onboarding** del wizard en **cualquier ambiente** de Creditop (local, dev, qa, staging, lab), con
las centrales dictadas en **Mimic**. Es la versión nueva de la Probeta de `harness/extension`, y se separó de ella:

- **No usa la base de datos** ni el panel del harness ni ninguna herramienta local. Habla sólo con Mimic.
- **Reconoce el ambiente por la URL** (`lib/environment.js`): el mismo wizard con otro prefijo o subdominio es otro
  ambiente (`originaciones-qa.dev.creditop.com` → qa; `localhost:5174` → local). En producción no dicta ni rellena.
- **Recuerda** las personas que usó, por ambiente, en `chrome.storage.local` (la caché): cédula, celular, solicitud y
  la pantalla donde quedó.

## Qué hace (v0)

| | |
|---|---|
| Persona | cédula de pruebas (`2997` + 6 dígitos) que no repite las de la caché, celular, correo, monto y expedición. Mimic contesta con JUAN CARLOS PEREZ GOMEZ |
| Centrales | cuatro tarjetas: Ágil Data, Mareigua, TusDatos y Experian, que arrancan **de fábrica**: lo que Mimic contesta sin dictado (su happy path), con esos valores a la vista en gris (Experian: score 826, 5 consultas, 0 en mora, 0 negativos; Ágil Data: 11 aportes entre 1.246.667 y 3.880.081). Tocar una la abre (queda resaltada) con qué contesta —responde · sin aportes · falla, un dictado en `/api/dictations/{proveedor}/{cédula}`— y sus valores. Lo que se cambia queda marcado «cambiado» y es **lo único que se dicta** (`PUT /api/profiles/{cédula}`); «Volver a fábrica» lo borra. En Ágil Data, cambiar el ingreso, los meses o la ocupación manda los tres (los no tocados con su valor de fábrica; el ingreso, 3.451.000), porque Mimic sólo arma la historia con perfil si trae ingreso. Mareigua y TusDatos no tienen valores: contestan la persona de arriba. Tocarla otra vez la cierra |
| Nueva solicitud | persona nueva, dicta en Mimic y lleva la pestaña a `/<flujo>/<sucursal>/solicitar?amount=…` |
| Rellenar | escribe la persona en la pantalla; el OTP lo acepta Mimic con cualquier código. Con el interruptor **Auto** (dentro del botón, a la derecha) prendido, cada pantalla del wizard que termina de cargar y tiene algo que rellenar se rellena sola, sin tocar el botón, durante todo el flujo; abajo dice qué pantalla rellenó, cuántos campos y a qué hora. El interruptor se recuerda entre aperturas del panel. Nunca aprieta «Continuar»: avanzar lo hace la persona. No toca un campo marcado para que no lo rellenen (`data-1p-ignore`, `data-lpignore`, `data-form-type="other"`, las marcas de los gestores de contraseñas): desde la 0.1.7, porque Auto corre en cualquier página de `localhost` y de `creditop.com` y escribía la cédula de la persona en el buscador de la consola de Mimic, que quedaba filtrada al recargar. **En la tienda** (`/ecommerce/…` y `/auto/…`) no aparecen ni rellena hasta que se elige la entidad: hasta el listado los datos vienen del pedido y el front los pone solo (decisión de Miguel, 2026-12-18) |
| Entidades | aparece sola al llegar al listado (`/lenders`): cada entidad con lo que muestra la pantalla, leída de su tarjeta (el logo trae el id: `<img alt="64 logo">`). Las que pasan por Mimic tienen sus escenarios de preaprobación (aprueba · rechaza · pendiente · en curso · no elegible, según la ruta; `lib/lenders.js`); «aprueba» no dicta nada. Lo cambiado se pinta y aparece «Volver a consultar», que dicta `PUT /api/dictations/{proveedor}/{cédula}` `{route, scenario}` (o borra con `?route=`) y recarga el listado. Lo elegido pasa a la próxima persona y se dicta con «Nueva solicitud». Las CreditopX dicen «centrales» (las decide el motor de cupo); las que no pasan por Mimic, «—». Una entidad de Mimic cuyo pedido no le llegó a Mimic con la cédula de la persona (el servicio no la consulta o la consulta con otra cédula) dice «no le llega», en ámbar, sin botones: dictarle no cambia nada. Medido en qa (Rogans, 2026-12-17): las dos de Bancolombia (el servicio cambia la cédula por una del sandbox) y Welli (al servicio le falta su credencial). Medido en qa (Amoblando, 2026-12-17): Prami en «rechaza» pasó de «Pre aprobado» a «Sin cupo disponible» al volver a consultar. ⚠ Bancolombia BNPL no responde al dictado hasta que el servicio de preaprobados mande la cédula real fuera del sandbox (Creditop-SAS/pre-approvals-service#127) |
| Identidad | en la foto del documento (`/identity-validation`) aparecen «Aprobar identidad» y «Rechazar»: llaman al endpoint de pruebas de legacy-backend (`POST /api/identity/testing/manual-validation`, Creditop-SAS/legacy-backend#2428), que hace lo mismo que el backoffice al validar a mano, y si la pantalla no se movió sola la lleva al estado de la validación (`identity-validation-status?provider=aws`). Con Auto, aprueba sola una vez por solicitud. **Con ADO** (Refurbicredit, entre otras), desde la rama `feat/identity-testing-ado-approval` de legacy-backend (sin publicar al 2026-12-18), el mismo endpoint deja el veredicto de ADO para esa solicitud (aprobado, o rechazado por el rostro) sin llamar a ADO y contesta `provider: ado` con el id de la validación; Probeta lleva el wizard a `identity-validation-status?provider=ado&risk_central_user_id=…`, que lo lee y sigue sola. Medido en local (2026-12-18, solicitud 469018 de Refurbicredit ecommerce): de «sin validación de ADO» a validada y el wizard pasó solo a la cuota inicial. Sirve también en qa, con su ADO de verdad intacto, cuando esa rama llegue allá. Con un backend sin esa rama, el de antes: el backend no tiene aprobación manual para ADO, y Probeta deja el pedido (`probeta.ado`), aprieta «Continuar» en las instrucciones y, en la página de ADO de Mimic (`/{espacio}/ado/validar-persona`), escribe la cédula y toca «Aprobar» o «Rechazar · el rostro no coincide». Sólo si el backend del ambiente tiene `ADO_HOST` en Mimic (local). En qa ADO es el de verdad (`adocolumbia.ado-tech.com`) y se queda así: Miguel lo quiere para la experiencia visual de la validación (2026-12-18). Ahí la página pide las fotos y Probeta no aprueba. Medido en la página de Mimic de qa (2026-12-18): escribió 2997634776, tocó «Aprobar» y volvió con `IdState 2`. Va por la VPN al backend interno (qa: `legacy-backend-qa.inertia-develop`, dev: `legacy-backend.inertia-develop`, local: `localhost`). Sólo funciona donde el backend tiene Mimic prendido: `MIMIC_ENABLED` (desde la rama `feat/identity-testing-ado-approval`; antes, y todavía en qa, `IDENTITY_TESTING_MANUAL_VALIDATION`, que sigue valiendo); si no, lo dice. Medido en local (2026-12-17): aprueba con 200 una solicitud de `aws` y contesta 422 a una de ADO, igual que el backoffice |
| Firma | con Auto, en `/sign-documents` el documento del diálogo se lleva hasta el final (y otra vez si crece o pasa al siguiente), que es lo que habilita «Firmar»; apretarlo queda para la persona. El código de firma (6 dígitos, `/otp-validation`) sale del servicio de OTP como el del ingreso. Medido en qa (Rogans X, solicitud 506117, 2026-12-17): de punta a punta hasta el estado 11 «Autorizada», con la identidad aprobada por Probeta |
| Tienda | la compra por una tienda (el canal ecommerce, `/ecommerce/{sucursal}/checkout?o=…`). Esa URL redirige en el servidor a `/ecommerce/{sucursal}/solicitar?erId=…` y la pestaña no llega a mostrarla, así que la lee el service worker antes de navegar (`webNavigation`, `lib/store.js`). De ahí salen dos cosas: **la persona del pedido** pasa a ser la de Probeta («del pedido»), porque el wizard bloquea su cédula y su celular, y a esa cédula se le dicta en Mimic y se le busca el código; y **«Nueva compra»** arma otra compra de esa sucursal con una persona de Probeta: el mismo token de la tienda (`t`) y las mismas URLs de vuelta, con un pedido nuevo (serialización de PHP, como el plugin) por el monto de la persona. El token sólo está en una URL de la tienda: hace falta abrir una vez una compra de cada sucursal (la arma el harness: `E2E_TARGET=qa node bin/dbops.ts ecommerce-url <comercio>`). El recorrido dice «pedido N · tienda» y empieza en el celular (el monto viene del pedido); reconoce también el auto-onboarding (`/auto/{sucursal}/inicio`). Una firma de la tienda (`sig`) no se copia: sin ella el backend sigue por el OTP. Una compra con `?ref=` (VTEX, pedidos por API) no trae el pedido en la URL: no se adopta ni se copia. Medido en qa (Salitre Mágico, `4bd014d9`, 2026-12-18): tomó a la persona del pedido 8410 y «Nueva compra» abrió el 8411 con una persona de Probeta. **En la tienda de Mimic** (v1 y v2), al tocar «Pagar» Probeta lee al comprador de la tienda y lo toma como la persona del pedido, también en la v2 (enlace de pago, `?ref=`), que no lo trae en la URL; medido en qa (2026-12-18): la compra 506376 quedó con 2997634776, la cédula del pedido. **En la tienda la persona y las centrales se ven en gris y no se tocan**: son las del pedido (decisión de Miguel, 2026-12-18) |
| Recorrido | las pantallas por las que pasó la pestaña, con su hora (sale de la URL) |
| Mimic | lo que el backend le preguntó a Mimic por esa cédula y quién contestó (perfil, dictado, happy path) |
| Caché | las personas recientes del ambiente, para retomarlas |

**Apagado en v0**, para después: todo lo que leía o escribía la base (la pestaña Base, documentos, voucher,
categorías, aprobar la identidad como el admin). Después de onboarding siguen preaprobados y CreditopX.

## Pocas palabras

El panel lleva el mínimo de texto (decisión de Miguel, 2026-12-17): lo normal no se nombra —sin «fábrica» ni «default»:
las centrales arrancan con lo que Mimic contesta sin dictado y se ve neutro— y lo que cambió se marca con color (violeta lo
cambiado, amarillo «sin aportes», rojo «falla»). Sin notas ni descripciones; ↺ deshace lo de una central.

## Colores y tema

Usa los colores de Mimic (`mimic-service/ui/theme.css`): el violeta Creditop y el verde de la marca, en claro y en
oscuro. El botón de sol y luna, arriba a la derecha, cambia el tema y lo recuerda (`probeta.theme`); sin elegir, sigue al
sistema (`theme.js`, que corre antes de pintar).

## Estado

Conectada (2026-12-17). Probado contra qa en un Chromium con la extensión cargada, comercio Amoblando (`13874eb6`), por
autogestión: con Auto prendido rellena sola el monto, el celular, los datos personales, la fecha de nacimiento y la de
expedición con la casilla de titular, hasta el listado de entidades; con el score de Experian cambiado, Mimic contestó
Ágil Data y Experian «default + profile» por esa cédula.

- **El panel** sigue a la pestaña activa: ambiente, sucursal, solicitud y pantalla, y el recorrido con la hora de cada
  pantalla (`chrome.storage.session`, por pestaña). La persona de cada ambiente y las 15 recientes, en
  `chrome.storage.local` (`probeta.cache.v0`); la que está en uso se copia a `probeta.active` para la página.
- **«Nueva solicitud»** arma otra persona si la de ahora ya empezó (conserva lo de las centrales), dicta en Mimic sólo lo
  cambiado y lleva la pestaña a `/<canal>/<sucursal>/solicitar?amount=…`.
- **El relleno** (`content.js`, heredado de la Probeta vieja sin el harness ni la base) escribe con el setter nativo para
  que React lo vea, abre los combos de Radix para cada trío de fecha (de cuál es cada uno lo dice el rótulo que va
  primero: la expedición muestra la cédula con el nacimiento) y marca la casilla de titular. Nunca aprieta «Continuar».
  Auto rellena cada pantalla una vez, cuando sus campos dejan de cambiar 700 ms; una fecha que quedó vacía se reintenta.
- **El código del celular**: si Mimic lo simula en ese ambiente (le pidieron generar uno en los últimos dos minutos),
  cualquiera vale. Si no —qa, dev y staging hoy—, `background.js` lee el de verdad del servicio de OTP de la empresa
  (`POST /api/otp/latest` y `/api/otp/decrypt` en `otp-service.inertia-develop:8083`, el mismo que publica en
  #qa-messages; el harness lo usa igual en `harness/pkg/otp-service.ts`). Es interno: pide la VPN de dev. Sin VPN no se
  escribe nada y el panel dice «Sin VPN: el código está en #qa-messages». Sólo se piden los celulares de las personas de
  Probeta; nunca en producción ni local. Probado en qa con Rogans (`86b07b16`) hasta el listado, sin tocar el código.
- **Las fechas**: cuál trío es cuál lo dice primero el título de la pantalla (la de expedición muestra la cédula, y su
  reverso dice «lugar de nacimiento»); si el título no nombra ninguna, el rótulo que encabeza el trío.
- **La cuota inicial** (CreditopX): si el listado muestra «La cuota inicial mínima es $ …», escribe ese mínimo en
  «Cuota inicial» (el campo es uno para todas: con varias que la piden, el mayor). Con Auto la vuelve a mirar si aparece
  un mínimo nuevo, por ejemplo al abrir otra tarjeta. Probado con Rogans X en qa: 600.001 y la tarjeta calculó la cuota.
- **Al recargar la extensión**, el script viejo de las pestañas abiertas se apaga solo (antes tiraba «Extension context
  invalidated» cada 300 ms) y el panel les pone el nuevo.
- **La pestaña Mimic** trae cada 4 s los pedidos de ese espacio por la cédula.
- La persona nace con 35 años (la de Mimic), el 15 de marzo.

Las vistas se miran sin Chrome ni Mimic con datos de ejemplo: abrí `sidepanel.html?preview=<estado>` (`no-wizard`,
`start`, `in-progress`, `auto-fill`, `store`, `central-agildata`, `central-dictated`, `central-mareigua`, `centrals`, `mimic`,
`cache`, `prod`; `preview.js`).

Falta: probar el resto del recorrido (elegir entidad, plan, documentos y la firma con su código de 6 dígitos), el canal
de asesor y local; en la tienda, pasar del celular en adelante.

## Cargarla

`chrome://extensions` → Modo de desarrollador → Cargar descomprimida → esta carpeta. Antes, quitar la Probeta vieja
(`harness/extension`) para no tener dos con el mismo nombre.

## Para el equipo: se descarga desde Mimic

Probeta se mantiene acá. Mimic sirve una copia para que el equipo la baje sin este repo: el ícono de Probeta, a la izquierda
de la barra de abajo de Mimic, la descarga (`/assets/downloads/probeta.zip`). Para publicar una versión
nueva: `extensions/probeta/package.sh` arma el .zip en `mimic-service/ui/downloads/probeta.zip`, y va en un PR de
mimic-service (el .zip queda dentro del binario, como el resto de la interfaz).

