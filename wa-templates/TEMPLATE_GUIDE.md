# Cómo se crea un template de WhatsApp que Meta aprueba

La guía de **Eco** para escribir, crear y mandar a Meta un template de WhatsApp sin que lo rechacen. Léela ANTES de
proponer o crear uno. Junta tres fuentes, y cada regla dice de cuál sale:

- **[medido]**: lo que probamos contra Twilio y Meta y quedó registrado — `connectors/twilio/README.md` §4b (2026-08-26),
  `twilio-para-santi.md` (2026-10-08) y lo que pasó con onvacation (2026-11-30, `wa-templates/CLAUDE.md`).
- **[oficial]**: la documentación de Meta y de Twilio, con su enlace en §9.
- **[nuestro]**: una convención de Eco, decidida por Miguel.

Si algo de aquí choca con un rechazo nuevo, el rechazo gana: se anota aquí con la fecha.

## 1. Antes de escribir: ¿hace falta un template?

- Si el cliente escribió en las **últimas 24 horas**, se le contesta con **texto libre**, sin template. Los templates son
  para **iniciar** la conversación. **[medido]**
- Un template vive **en una cuenta de Twilio** y sale por **su número**. Se crea en la cuenta del grupo que lo va a mandar
  (Grupo Alianza para onvacation): creado en otra, el envío da «template not found». **[medido]**
- Mira primero si ya existe uno igual en el grupo (Eco, sidebar izquierdo) y la **galería** de Eco (sidebar derecho): un
  ejemplo por tipo, que ya cumple estas reglas.

## 2. El nombre

- Sólo **minúsculas, números y `_`**. Ni `-`, ni espacios, ni mayúsculas. Meta admite hasta 512 caracteres; la consola de
  Twilio, 450: manda el menor. **[medido + oficial: Meta, templates]**
- Convención: **`{grupo}_{mensaje…}`** — `onvacation_otp`, `onvacation_continue_on_mobile`. Un grupo por entidad, un solo
  nivel: después del primer `_` todo es el mensaje. El grupo se declara en `wa-templates/groups.json`. **[nuestro]**
- **Twilio no deja renombrar.** Cambiar el nombre es borrar y crear otro.
- ⛔ **El nombre de un template borrado no se puede reusar durante 30 días.** Lo dice Twilio; y en agosto Meta contestó
  «There is already Spanish content for this template» a un nombre ya registrado. (Ojo: el «Unknown rejection reason» de
  `onvacation_continue_on_mobile` NO era el nombre — el `_v2`, con nombre nuevo, se rechazó igual; ver §9.) Ante un rechazo, Twilio recomienda crear uno **con
  otro nombre** y borrar el rechazado: para nosotros, la siguiente versión. **[medido + oficial: Twilio, approvals]**
- Límite de cantidad: 250 templates por cuenta con el portafolio de Meta sin verificar (6.000 verificado), y 100 creaciones
  por hora. **[oficial: Meta, templates]**
- Un template **nunca mandado a Meta** sí se puede borrar y crear de nuevo con el mismo nombre (medido 2026-12-01 con
  `onvacation_payment_date_change`): la reserva del nombre es de Meta. **[medido]**
- **Rehacer un template = la siguiente versión** (decisión de Miguel, 2026-12-01). El primero va sin versión
  (`onvacation_otp`, que se entiende como `v1`); cada vez que hay que rehacerlo —Meta lo rechazó, cambió el texto— el
  siguiente es `_v2`, `_v3`… (`onvacation_otp_v2`), **aunque el anterior no lo use nadie**: como el nombre no se puede
  reusar, la versión es la forma normal de rehacer, y no se inventan sinónimos (`continue_mobile`). El rechazado o el viejo
  se borra cuando nada lo usa. **[nuestro]**
- El nombre de Twilio NO es el que pide el backend: el backend pide `continue_on_mobile_co` y el messaging-service lo
  traduce a un Content SID con su tabla. Crear el template no lo conecta al flujo. **[medido]**

## 3. La categoría: la causa número uno de rechazo y de costo

| categoría | para qué | costo y efecto |
|---|---|---|
| **AUTHENTICATION** | sólo códigos de un solo uso (OTP) | el texto lo pone WhatsApp; se aprueba en minutos |
| **UTILITY** | lo que dispara una acción o un pedido del cliente, específico de él o esencial (seguridad): estado de su solicitud, pago recibido, cambio de fecha, comprobante | lo de un flujo de crédito cae casi todo aquí |
| **MARKETING** | promociones, ventas, retargeting, promoción de la app, relación con el cliente; **lo mixto o ambiguo cae aquí por defecto** | más caro, más rechazos, y el cliente puede darse de baja |

Definiciones de Meta: **[oficial: Meta, guías de categorías]**.

- **Meta recategoriza sin avisar**: un `quick-reply` pedido como UTILITY volvió aprobado como MARKETING. Después de aprobado,
  compara la categoría con la que pediste (en Eco el template se muda de carpeta y cambia el ícono). **[medido]**
- **Lo que empuja a MARKETING** según Meta: un aviso de pedido o de cuenta con una promoción, un upsell, una oferta o una
  invitación a renovar; una encuesta que no está atada a una interacción concreta; un template genérico o que es sólo un
  placeholder («¡Felicitaciones!»); seguir la conversación por WhatsApp sin que el cliente lo haya pedido. **[oficial]**
  Y lo que vimos nosotros: emojis y tono de promoción («Es rápido y seguro 👉») — `continue_user_flow_for_mobile` quedó
  MARKETING. Para UTILITY: tono neutro, sobre algo concreto que el cliente ya inició. **[medido]**
- ⛔ **«Continuá tu solicitud» es MARKETING para Meta, aunque el cliente lo haya pedido.** Entre los ejemplos oficiales de
  MARKETING / *Retargeting* está «Your loan application is {{pending_approval}}! Please log in to pick up where you left off»,
  con la aclaración «These are marketing even if requested by users». También lo son: un carrito abandonado, «encontramos
  algo que coincide con tu búsqueda», renovar una suscripción, y **«fuiste pre-aprobado para nuestra tarjeta de crédito»**
  (*Sales*). Para que algo de un crédito sea UTILITY tiene que ser un **hecho concreto de SU trámite**: su pago se recibió,
  su cuota vence el {{fecha}}, su solicitud cambió de estado, su comprobante; sin invitación a hacer algo para avanzar.
  `onvacation_continue_on_mobile` y su `_v2` se rechazaron pedidos como UTILITY (2026-12-01): la explicación más probable
  es ésta, y Meta marca ese rechazo como `INCORRECT_CATEGORY`. **[oficial: Meta, categorización + medido]**
- **Cómo SÍ se escribe un paso del trámite como UTILITY** — el ejemplo oficial de *Account alerts or updates*: «To finish
  setting up your {{new_profile}}, you need to upload a {{photo}}. Please click below to upload». Un **paso pendiente y
  concreto** que el cliente necesita hacer, sin «retomá donde lo dejaste», y con el enlace en un **botón**.
  `onvacation_continue_on_mobile_v3` («para terminar tu solicitud… necesitas continuar desde tu celular. Toca el botón…») pasó
  el filtro automático que había frenado en segundos a las dos versiones de texto… y Meta lo **aprobó como MARKETING**: aun
  bien escrito, «seguí tu solicitud» Meta lo cuenta como marketing. Se puede pedir revisión de la categoría (60 días, desde el
  WhatsApp Manager → Business Support). **[oficial + medido]**
- La única forma de UTILITY para «seguí por WhatsApp/el celular» es *Continue a Conversation*: **sólo si el cliente pidió
  pasar la conversación a WhatsApp**, y como seguimiento de esa interacción concreta («Hola {{name}}, le damos seguimiento a
  tu llamada sobre {{issue}}: tu caso pasó al siguiente paso. Ingresa a tu cuenta para continuar»). **[oficial]**
- **Desde el 9 de abril de 2025** un UTILITY que Meta juzga MARKETING se **aprueba directamente como MARKETING**: sigue
  `APPROVED` y se puede mandar, sólo cambió el precio. La API expone la categoría esperada en `correct_category`. Una
  reclasificación se puede apelar (hasta 60 días); un rechazo, no. **[oficial: Meta, guías de categorías]**
- ⚠ **Categorizar mal tiene sanciones escalonadas**: advertencia; tope de envíos de UTILITY por al menos 7 días; todos los
  UTILITY de la cuenta pasan a MARKETING por 7 días (30 si se repite); y la misma restricción para todo el portafolio. Por
  eso no se pide UTILITY «a ver si pasa» para algo promocional. **[oficial: Meta, guías de categorías]**
- **El tipo y la categoría van juntos**: el carrusel **obliga MARKETING** («Carousel is not supported on template with
  UTILITY category»); el de autenticación obliga AUTHENTICATION. **[medido]**

## 4. Las variables

- Se escriben `{{1}}`, `{{2}}`… **en orden**, sin saltos de número. Meta también admite variables con nombre
  (`{{first_name}}`); Eco usa las numeradas, que es lo que manda el backend. **[medido + oficial: Meta, review]**
- ⛔ **No pueden ir al principio ni al final del texto.** «Variables can’t be at the start or end of the template» (subCode
  2388299). La regla es **de mediados de 2025**: los 12 templates de la cuenta principal que terminan en variable son de
  sept 2023 a mayo 2025 y siguen aprobados; los 5 creados desde agosto de 2025 se rechazaron todos (`lenders_message_self_
  management_v2…v5`). Un template nuevo, o una versión nueva de uno viejo, siempre lleva texto antes de la primera y después
  de la última. **[medido]**
- ⛔ **Nunca dos variables pegadas**, ni separadas sólo por un espacio (`{{1}} {{2}}`): siempre palabras entre ellas.
  **[medido + oficial: Twilio]**
- ⛔ **Proporción mínima de texto**: por cada `x` variables, al menos `2x + 1` palabras que no sean variables. Un mensaje
  que es casi todo variables («Hola {{1}}, {{2}} {{3}}») se rechaza por «demasiadas variables para su largo». **[oficial: Twilio
  y Meta; el número lo da Twilio]**
- Los valores no pueden traer **saltos de línea**, y el texto no puede tener **tabs ni más de 4 espacios seguidos**.
  **[medido + oficial: Twilio]**
- Nada de `#`, `$` o `%` **dentro de una variable**, ni llaves mal cerradas. El `$` va en el texto fijo o en el valor que
  manda el backend, no en el nombre de la variable. **[oficial: Meta, review]**
- **Hasta 10 emojis**; con más se rechaza. **[oficial: Twilio]**
- Cada variable lleva un **valor de ejemplo** (`variables` en la spec): Meta lo usa para entender el mensaje. Que sea
  realista (`Miguel`, `$150.000`), no `xxx`. **[medido]**
- En un **botón de enlace**, la variable sólo puede ir **al final de una URL fija**
  (`…/continuar-solicitud?user_request_id={{2}}`): el backend manda la parte que cambia, no la URL entera. **[medido]**

### Qué es variable y qué es texto fijo

- **Una variable sólo puede ser algo que el backend manda.** Lo que manda cada mensaje está en `FLOW_TEMPLATES.md` (p. ej.
  el comprobante de pago: `{1: nombre, 2: ruta del PDF}`; nada de entidad, comercio, monto ni medio de pago). Si hace falta
  otro dato, es un cambio de backend, no del template.
- **Todo lo demás es texto fijo, y tiene que ser verdadero para TODOS los mensajes que salen por ese número.** «tu compra en
  Elite Vacances» lo es para el número de Elite Vacances; «tu crédito **con** Elite Vacances» no: el contrato es de Creditop
  Colombia SAS. El remitente ya se ve como el comercio en WhatsApp: nombrarlo en el texto casi no suma. **[nuestro]**

## 5. Los límites de cada parte **[oficial: Meta, components]**

| parte | límite |
|---|---|
| encabezado de texto | 60 caracteres, 1 variable con ejemplo, sin formato |
| cuerpo | 1.024 caracteres (obligatorio) |
| pie | 60 caracteres, sólo texto |
| botones | hasta 10 en total: respuesta rápida hasta 10; enlace hasta 2 (etiqueta 25, URL 2.000, 1 variable sólo al final); teléfono 1 (etiqueta 25, número 20); copiar código 1 |
| etiqueta de un botón | 25 caracteres |

Con más de 3 botones WhatsApp muestra 2 y el resto en «Ver todas las opciones»; con 4 o más, o mezclando respuesta rápida con
otro tipo, el template **no se ve en WhatsApp de escritorio**. Un template con **el mismo cuerpo y pie que otro** de la
cuenta se rechaza por duplicado (salvo autenticación). Twilio rechaza enlaces `wa.me` en los botones. **[oficial]**

## 6. Cada tipo, y su trampa

| tipo | sirve para | trampa |
|---|---|---|
| `twilio/text` | casi todo | ninguna: el que casi siempre alcanza |
| `whatsapp/authentication` | OTP | el texto es fijo («<código> es tu código de verificación.»); sólo se elige la recomendación de seguridad, el vencimiento (1 a 90 minutos) y el botón (copiar código, autocompletar en Android o sin botón); sin enlaces, adjuntos ni emojis, y **el código, de hasta 15 caracteres**. **Sólo un template de autenticación puede mandar un código**: uno UTILITY o MARKETING que lo haga se pasa a REJECTED el primer día del mes siguiente **[oficial: Meta, authentication y categorización]** |
| `twilio/media` | un PDF o una imagen | **un** adjunto, URL **pública**: Meta la descarga al revisar |
| `twilio/call-to-action` | un enlace o una llamada | hasta 2 botones; la variable del enlace, al final de la URL |
| `twilio/quick-reply` | elegir entre pocas opciones | hasta 3; la respuesta llega como mensaje entrante: **sin webhook se pierde**; suele volver MARKETING |
| `twilio/card` | un aviso destacado | el **subtítulo no admite variables** |
| `twilio/carousel` | varias opciones deslizables | obliga MARKETING; ≥2 tarjetas; en cada tarjeta `media` va como **texto**, no lista |
| `twilio/catalog` | catálogo | se aprueba, pero el envío falla (63013) sin catálogo en Meta Commerce |
| `twilio/list-picker`, `twilio/location` | menú, ubicación | ⛔ **no se pueden aprobar**: sólo como respuesta dentro de las 24 h |
| `twilio/flows` | formularios | no sale a mano: se arma en el editor de la consola |

Truco para saber los campos obligatorios de un tipo: crear con el objeto vacío (`"types":{"twilio/carousel":{}}`) y el
validador los enumera. **[medido]**

## 7. El ciclo, y lo que no tiene vuelta

0. **Borrador local** (decisión de Miguel, 2026-12-01): se escribe la spec en `wa-templates/specs/<cuenta>/<nombre>.json` y
   **Eco la muestra en su grupo como «borrador local»** (punto vacío) con la vista previa, sin tocar Twilio. Ahí se revisa el
   texto con Miguel: qué es variable y qué es fijo (abajo). Recién aprobado, se crea.
1. **Crear** (`bin/pg twilio create --account <grupo> --file <spec> --apply`): queda «sin mandar a Meta», se puede borrar.
2. **Revisar en Eco** cómo se ve en WhatsApp, con los valores de ejemplo.
3. **Mandar a Meta** (`bin/pg twilio submit … --category …`). ⚠ **Un template mandado no se puede volver a mandar
   nunca**, ni con otra categoría. Si lo rechazan, se crea otro. **[medido]**
4. **Mirar el estado** (`received` → `pending` → `approved` / `rejected`): OTP y MARKETING en minutos; algunos UTILITY
   ricos tardan más. Meta revisa en hasta 24 h; Twilio dice que una revisión humana puede llegar a 48 h. **[medido +
   oficial]** (Meta permite editar y reenviar un rechazado por su API; por la Content API de Twilio no se puede: ver 3.)
5. ⚠ **`approved` no es final**: un aprobado y entregado pasó a `rejected` después. Si un envío empieza a fallar sin que se
   toque nada, mirar el template antes que el código. **[medido]**
6. ⚠ **Aprobado no es enviable**: la aprobación valida el formato, no que el canal esté listo (el catálogo). **[medido]**
7. **La calidad**: si los clientes lo bloquean o lo reportan, la calidad baja a Low y Meta lo **pausa** solo: 3 horas la
   primera vez, 6 la segunda, y a la tercera lo **deshabilita**. Un template **sin uso por 12 meses** se archiva y se borra
   28 días después. **[oficial: Meta, pausing y archival]**

## 8. La lista de chequeo antes de mandar a Meta

- [ ] Está en la cuenta del grupo correcto, y el nombre es `{grupo}_{mensaje}` (o su siguiente `_vN` si se rehace), nunca
      uno ya usado.
- [ ] La categoría es la que corresponde al contenido, y el tono no empuja a MARKETING si se pide UTILITY.
- [ ] Ninguna variable al principio ni al final; ninguna pegada a otra; numeradas en orden; con ejemplo realista.
- [ ] Al menos `2x + 1` palabras de texto para `x` variables; sin tabs, sin más de 4 espacios seguidos, hasta 10 emojis
      (para UTILITY, mejor ninguno).
- [ ] Cuerpo de hasta 1.024 caracteres; botones con etiqueta de hasta 25; no repite el cuerpo de otro template de la cuenta.
- [ ] El texto es concreto (no «Hola {{1}}, gracias»), sin términos de azar («sorteo», «gana un premio») y sin pedir datos
      sensibles completos.
- [ ] Si hay enlace con variable, va en un botón y la variable al final de una URL fija; si va en el texto, con texto después.
- [ ] El adjunto (si hay) tiene URL pública.
- [ ] Se vio en Eco y se lee bien en WhatsApp.
- [ ] La spec quedó en `wa-templates/specs/<cuenta>/<nombre>.json`, y la fila en la tabla de `wa-templates/CLAUDE.md`.

## 9. Si lo rechazan

1. Leer el motivo (`bin/pg twilio templates --account <grupo>`: la línea RECHAZO). Los códigos que manda Twilio:
   `INVALID_FORMAT` (variables o partes mal formadas) y `TAG_CONTENT_MISMATCH` (el idioma o la categoría no coinciden con
   el contenido). Meta no publica códigos: el detalle completo llega por correo y a Business Support Home. Anotarlo aquí si
   es nuevo.
   ⚠ **«Unknown rejection reason» en segundos** (medido 2026-12-01, dos veces con el mismo texto y nombres distintos) es un
   rechazo por el **contenido** que Meta no le pasa a Twilio. El motivo real está en el **WhatsApp Manager** de la cuenta
   (business.facebook.com → la WABA del número → Plantillas de mensajes). Mirarlo ahí antes de crear la siguiente versión:
   rehacer a ciegas sólo gasta versiones.
2. Corregir la spec, crear la **siguiente versión** (`…_v2`, `…_v3`), y mandar de nuevo.
3. Borrar el rechazado si nada lo usa (`bin/pg twilio delete`).

## 10. Fuentes

- `connectors/twilio/README.md` §4 y §4b — los tipos medidos contra la API y los 9 sometidos (2026-08-26).
- `twilio-para-santi.md` — la guía de la API para otra persona (2026-10-08).
- `wa-templates/CLAUDE.md` — lo creado para onvacation y sus rechazos (2026-11-30).
- Documentación oficial, leída el 2026-12-01:
  - Meta, templates (nombre, límites de cantidad, variables): https://developers.facebook.com/docs/whatsapp/business-management-api/message-templates
  - Meta, guías de categorías y recategorización: https://developers.facebook.com/docs/whatsapp/updates-to-pricing/new-template-guidelines
  - Meta, revisión y motivos de rechazo: https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/template-review
  - Meta, límites de cada parte: https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/components
  - Meta, autenticación: https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/authentication-templates/authentication-templates
  - Meta, pausa por calidad: https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/template-pausing
  - Meta, archivado: https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/template-archival
  - Twilio, aprobaciones y estados (nombre borrado, 30 días; motivos): https://www.twilio.com/docs/whatsapp/tutorial/message-template-approvals-statuses
  - Twilio, variables (proporción, espacios, límites): https://www.twilio.com/docs/content/using-variables-with-content-api
- Meta, la guía de categorías completa (la pegó Miguel el 2026-12-01; también en PDF, «Message templates category guidelines
  explainer»): ejemplos por objetivo de MARKETING (awareness, sales, retargeting, app promotion, relación), de UTILITY (opt-in,
  pedidos, alertas de cuenta, encuestas atadas a una interacción, continuar una conversación, y los «esenciales»: seguridad,
  servicio público, fraude, retiros, cumplimiento legal), y el proceso de recategorización y sus sanciones.
- Sin fuente oficial: la regla de «3 palabras por variable» de algunos proveedores. No se usa como regla.
