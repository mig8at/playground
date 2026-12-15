# Eco (`wa-templates/`)

Los templates de WhatsApp de Twilio por **grupo**: cada grupo es una cuenta de Twilio con su número de WhatsApp, y
adentro sus templates en árbol por el prefijo del nombre; de cada uno, cómo le llega al cliente y en qué quedó la
aprobación de Meta. Es la app
`wa-templates` de Cockpit (`make wa-templates`: interfaz :5264, API :5265). **Prototipo** (2026-11-30), pensado para la
tarea de onboarding que pide crear templates.

En Cockpit se llama **Eco** (2026-12-01, antes «Templates WA» y «Mensajería»: el mensaje que se difunde y llega), con el
megáfono; por dentro la carpeta, el id de la app y el `make` siguen
siendo `wa-templates`. Cada template se ve **como le llega al cliente en WhatsApp** (`src/WaPreview.vue`): el chat con el
remitente (el grupo), la burbuja con su hora, el formato de WhatsApp (`*negrita*`, `_cursiva_`, `~tachado~`), el
adjunto arriba y los botones abajo; el OTP con el texto fijo que pone Meta.

**«ver en Twilio»**, al lado del Content SID, abre el template en la consola (`console.twilio.com/us1/develop/sms/content-template-builder/template/<HX>`, medido). La consola abre en la cuenta que tenga elegida: si está en otra, no lo encuentra.

**El sidebar derecho tiene dos pestañas.** **Variables**: las `{{n}}` del template (o ejemplo) elegido, con dónde aparece
cada una (texto, adjunto, botón, título) y un campo para probar valores; el preview del centro cambia en vivo. Es sólo de la
pantalla: no toca Twilio ni la spec, y «Volver a los ejemplos» lo deshace. **Galería**: lo de abajo.

**La galería** (pestaña del sidebar derecho, `wa-templates/gallery.json`, 2026-12-01): templates de EJEMPLO, uno por tipo que admite
WhatsApp (texto, OTP, media, botón de enlace, respuesta rápida, tarjeta, carrusel, y el menú de lista, que sólo sirve como
respuesta dentro de las 24 h), cada uno con lo que exige Meta para ese tipo —sacado de lo medido en
`connectors/twilio/README.md` §4 y §4b, no de la doc— y su `spec` lista para `bin/pg twilio create` cambiando `{grupo}`.
No están en Twilio ni se mandan a Meta. Ruta: `#/gallery/<id>`. Un tipo nuevo o una regla nueva medida se agrega ahí.

**Qué mensajes tiene el flujo de crédito y cómo se llama cada uno**: [`FLOW_TEMPLATES.md`](FLOW_TEMPLATES.md) — el catálogo
`{grupo}_{mensaje}` (otp, otp_complement, continue_on_mobile, terms_copy, …), qué pide hoy el backend, su tipo y categoría,
y cómo sale un WhatsApp (backend → messaging-service → Twilio). Un comercio nuevo arranca de ahí.

⚠ **Antes de proponer o crear un template, leé [`TEMPLATE_GUIDE.md`](TEMPLATE_GUIDE.md)**: el nombre, la categoría, las
variables, los límites de cada parte, la lista de chequeo antes de mandar a Meta y qué hacer si lo rechaza. Cada regla dice
si es medida, oficial (Meta o Twilio, con enlace) o convención nuestra. Una regla nueva que aparezca en un rechazo se anota ahí.

## Lo que decide una tarea

- **En el backend los templates NO son por comercio.** El messaging-service identifica un template por **nombre + país**
  (su tabla de DynamoDB, `internal/infra/storage/dynamodb/whatsapp_config_repository.go` en su main), y legacy-backend /
  legacy-application mandan Content SID quemados (`TwilioController.php`, `OtpService.php`). **Qué template va en cada
  grupo lo gestiona Claude, no la interfaz** (decisión de Miguel, 2026-11-30: se quitaron los comercios y el «+»): la
  interfaz sólo muestra; el orden dentro de cada grupo lo dan los prefijos.
- **Los templates son POR CUENTA de Twilio.** Se leen de TODAS las cuentas configuradas en `connectors/.env`: la
  subcuenta «Support» y las de `TWILIO_ACCOUNTS` (Grupo Alianza / onvacation desde el 2026-11-30;
  `connectors/twilio/README.md` §2b). Cada template dice su cuenta, y una cuenta sin credencial sale con su error en
  el catálogo (no como vacía).
- **Se organiza por GRUPOS: un grupo es una cuenta de Twilio y su número de WhatsApp** («Grupo Alianza +57 312 777
  2989»), con su catálogo. Adentro, los grupos internos (onvacation dentro de Grupo Alianza) salen del
  prefijo del nombre, en el árbol. El número sale de los senders de la cuenta si la llave alcanza
  (`twilio/messaging/whatsapp-senders/list`); si no, de `TWILIO_<NOMBRE>_PHONE`; en una foto, de `-phone` al importar. Un
  template sólo se puede mandar desde la cuenta donde vive. El nombre del grupo sale de Twilio o de
  `TWILIO_<NOMBRE>_LABEL`.
- **Dentro de cada número, el mismo orden para todos: GRUPO → mensaje, con la CATEGORÍA de Meta como ÍCONO** (2026-12-01:
  antes la categoría era una carpeta; Miguel prefirió el ícono: escudo = autenticación, campana = utilidad, megáfono =
  marketing; sin categoría, ninguno). Así: Grupo Alianza → onvacation → 🛡 otp.
  El grupo es el primer segmento del nombre, y **sólo lo es si está declarado en `groups.json`**: que dos nombres
  compartan el primer segmento no lo hace un grupo (en la principal salían `copy`, `confim`, `app`, `late`). Todo lo
  demás va a la carpeta «sin grupo», al final, donde los prefijos compartidos siguen armando carpetas adentro. Dentro de
  cada carpeta, primero lo que se puede mandar (aprobado, después en revisión) y al final, atenuado, lo que no (sin
  mandar, rechazado, pausado); a igual estado, autenticación, utilidad y marketing, y después el nombre. Twilio no tiene
  carpetas ni etiquetas (un template trae `friendly_name`, `language`, `variables`, `types` y la aprobación, nada más):
  lo único que agrupa además del nombre es la categoría de la aprobación: Autenticación · Utilidad ·
  Marketing · Sin categoría (los que no se mandaron a Meta). ⚠ Meta puede cambiar la categoría al aprobar (UTILITY que
  vuelve MARKETING, `connectors/twilio/README.md`): el template se muda de carpeta, y eso avisa que cambió el precio.
  Dentro de un grupo declarado, el resto del nombre es UN mensaje y va entero (`continue_on_mobile`, no continue › on ›
  mobile): Twilio sólo admite minúsculas, números y `_` (ni `-` ni otro separador), así que el nivel lo da la posición.
  En «sin grupo», como un explorador de claves de Redis: un prefijo que comparten dos o más es carpeta; uno solo queda como hoja;
  hasta 3 niveles.
- **La convención para los nuevos: `{grupo}_{mensaje…}`**, p. ej. `onvacation_otp` (decisión de Miguel, 2026-11-30). Sin
  área (la da la categoría), sin país (cada grupo es un número, y el número ya es de un país) y **sin versión la
  primera vez**; **rehacerlo es siempre la siguiente versión**, `_v2`, `_v3`…, aunque el anterior no lo use nadie
  (decisión de Miguel, 2026-12-01: el nombre de uno borrado no se reusa en 30 días, así que la versión es la forma normal
  de rehacer; nada de sinónimos). Las versiones sí pasan: en la cuenta principal
  `lenders_message_self_management` va por `_v5` y hay 34 rechazados. Twilio sólo admite minúsculas, números y `_`,
  hasta 450, y no deja renombrar: cambiar un nombre es borrar y crear. Este nombre es el de Twilio, NO el que pide el
  backend (ése lo traduce la tabla del messaging-service, abajo).
- **Un grupo por entidad, y un solo nivel** (decisión de Miguel, 2026-11-30). El grupo es el primer segmento del nombre
  y todo lo que sigue es el mensaje: en `onvacation_continue_on_mobile`, `continue` NO es un subgrupo. No hay subgrupos en
  el nombre; el segundo nivel es la categoría de Meta. Qué es grupo no se deduce del nombre: lo dice `groups.json`.
- **Los grupos internos de cada cuenta se declaran en `wa-templates/groups.json`** (`"alianza": ["onvacation"]`,
  `"otp": ["pullman", "tuboleta", "tedu"]`), y los mantiene Claude. **Un grupo es un COMERCIO**, como onvacation; no
  un producto ni un flujo (decisión de Miguel, 2026-11-30: `weekly`, `revolving`, `marketing`… quedan en «sin grupo»): sin una marca en el nombre, es la única forma de saber que `onvacation` es un grupo y no un prefijo
  suelto. Un grupo declarado es la carpeta padre dentro de su número, desde el primer template.
- **Lo creado en Grupo Alianza → onvacation** (2026-11-30). Cada uno tiene su especificación en
  `wa-templates/specs/alianza/<nombre>.json`, el cuerpo de la Content API: se crea con
  `bin/pg twilio create --account alianza --file <spec> --apply`, y es lo que se copia para un `_v2`.

  | template | SID | tipo | categoría | de dónde sale |
  |---|---|---|---|---|
  | `onvacation_otp` | `HXf81fe7ff…` | authentication | AUTHENTICATION, aprobado el mismo día | copia del OTP de producción `otp_message` (`HXbe5ecfa…`, el que quema `OtpService.php`) |
  | `onvacation_otp_complement` | `HX82587a61…` | text | UTILITY, aprobado | copia de `elite_vacations_otp_complement`, que `OtpService.php` manda tras el OTP sólo al allied 313 |
  | `onvacation_continue_on_mobile` y `_v2` | `HXd26deca4…` · `HX78a8776a…` | text, `{{1}}` nombre `{{2}}` enlace | rechazados: el primero por terminar en variable; el recreado y el `_v2`, «Unknown rejection reason» en segundos (el texto, no el nombre) | el «sigue en tu celular» (`sendContinueOnMobileLink`), más sobrio que `continue_user_flow_for_mobile` de la principal, que Meta pasó a MARKETING por los emojis |
  | `onvacation_continue_on_mobile_v3` | `HXd72267a5…` | **call-to-action**: `{{1}}` nombre en el texto; botón «Continuar en mi celular» a `https://originaciones.creditop.com/{{2}}` (`{{2}}` = `self-service/<hash>/<id>/confirmation`) | **aprobado como MARKETING**: pedido UTILITY, Meta lo recategorizó (regla de abril de 2025) — pasó la revisión, pero cuesta como marketing y el cliente puede darse de baja | reescrito como el ejemplo UTILITY de Meta «To finish setting up X, you need to Y. Please click below»: un paso pendiente y concreto, con botón. ⚠ El backend hoy manda la URL entera (`front_end_url` + ruta): para usarlo tiene que mandar sólo la ruta |
  | `onvacation_disbursement_voucher` | `HX79c750a666da627c0fb8125ee049bab8` | media: PDF en `https://ct-app-dev.s3.us-east-2.amazonaws.com/{{1}}` (la base que usa producción) | UTILITY, **aprobado** el 2026-12-01 (antes, borrador local revisado con Miguel) | comprobante y plan de pagos del desembolso (`disbursement_voucher_co`) |
  | `onvacation_payment_voucher` | `HXb3faec3462eacbfe6f2f2cc21d073879` | media: `{{1}}` nombre, PDF en la misma base con `{{2}}` | UTILITY, **aprobado** el 2026-12-01 | comprobante de una cuota (`payment_voucher_co`); sin «con Elite Vacances» (el contrato es de Creditop) ni el «¡Gracias por confiar en Creditop!» que llevó a MARKETING al de producción |
  | `onvacation_payment_date_change` | `HX449743fefb7914a10756b4cd8dc8e31c` | texto: `{{1}}` nombre, `{{2}}` fecha | UTILITY, **aprobado** el 2026-12-01 | cambio de fecha de pago (`payment_date_confirmation_co`, que no tiene fila en prod). Twilio dejó reusar el nombre de uno NUNCA mandado |
  | `onvacation_self_management` | `HXbc383ad29cf7f2fc0572a0e299df37fc` | **call-to-action**: `{{1}}` monto, `{{2}}` comercio, `{{3}}` entidad; botón «Completar mi solicitud» a `https://originaciones.creditop.com/{{4}}` | UTILITY, aprobado (pedido el 2026-12-02; visto aprobado el 2026-12-12 con `bin/pg twilio templates --account alianza`) | el aviso al elegir entidad (`lenders_message_self_management_co`), que en qa le llegó a Duncan por la línea principal |

  ⚠ `onvacation_continue_on_mobile` lo **rechazó Meta** en minutos: «Variables can’t be at the start or end of the
  template» (subCode 2388299). La regla vale aunque en la principal haya aprobados viejos que terminan en variable: un
  template nuevo no puede empezar ni terminar con `{{n}}`. Como nada lo usaba, se borró (`HXe03c59b5…`) para recrearlo
  con el mismo nombre; recreado (`HXd26deca4…`), Meta lo rechazó en segundos con «Unknown rejection reason». Se supuso que
  era el nombre (Twilio documenta que el de uno borrado no se reusa en 30 días), pero **la suposición quedó refutada**: el
  `_v2` (`HX78a8776a…`), con nombre nuevo y el MISMO texto, también se rechazó en menos de un minuto con el mismo motivo
  (2026-12-01). **El problema es el texto**, y Meta no dice cuál: el detalle está en el WhatsApp Manager / Business Support
  Home de la cuenta. Hipótesis sin probar: el enlace como variable en el cuerpo, o la variable al final de una línea
  (`{{2}}` + salto de línea). La regla de versiones sigue valiendo (el nombre de uno borrado no se reusa).

  El OTP se creó en la consola (antes de tener una llave con escritura) y se borraron dos nombres anteriores
  (`onvacation_auth_otp_co_v1`, `onvacation_otp_co_v1`) al acortar la convención; los demás, por API.
- ⚠ **El nombre que pide el backend NO es el nombre del template en Twilio.** El backend pide `whatsapp_auth_otp_co`,
  `continue_on_mobile_co`… y el messaging-service lo traduce a un Content SID con su tabla de DynamoDB
  (`messaging_service_twilio_whatsapp_configs`). En Twilio esos templates tienen otro `friendly_name`: de los 12 del
  flujo de onvacation, sólo `elite_vacations_otp_complement` y `payment_voucher` coinciden. Sin leer esa tabla (pide
  AWS) no se sabe cuál de los 182 es cuál.
- **Qué usa el backend de verdad**: `wa-templates/.data/backend-map.json` es una foto de la tabla del messaging-service
  (`messaging_service_twilio_whatsapp_configs-prod`, sin los tokens): Eco marca «en uso» cada template al que apunta una
  fila (tachado si está deshabilitada) y muestra en la ficha con qué nombre y país lo pide el backend. Se vuelve a tomar
  con el perfil de **sólo lectura** de AWS (`aws sso login --profile internal` abre la sesión; el perfil `prod` es
  `ReadOnlyAccess`), proyectando sólo `template_name, country_iso2, template_sid, whatsapp_number, account_sid, enabled`.
  ⚠ La cuenta **Support SÍ es de producción**: atiende Perú y `whatsapp_auth_otp_global` (2026-12-01).
- **Borradores locales**: una spec de `specs/<cuenta>/` cuyo nombre no está en esa cuenta de Twilio aparece en su grupo como
  «borrador local» (punto gris: verde publicado, naranja en revisión), con la vista previa de WhatsApp. Su SID es `draft-<cuenta>-<nombre>`, sin `/`: la ruta `#/template/<sid>` corta en la barra. Se escribe, se revisa con Miguel y recién después se crea en Twilio.
- **Qué se muestra**: sin los rechazados y, de cada mensaje, sólo la última versión aprobada (y las más nuevas en revisión);
  el ojo del encabezado muestra todo el historial (decisión de Miguel, 2026-12-01).
- **Leer por consola, sin la app**: `bin/pg twilio templates --account <cuenta>` (cada template con su SID, estado de
  Meta y categoría; ~1,5 s) y `bin/pg twilio accounts` (las cuentas configuradas y si su llave lee). La cuenta `otp`
  (pullman, tuboleta, tedu en `groups.json`) no está en `TWILIO_ACCOUNTS`: Eco la muestra de su foto
  (`.data/snapshots/otp.json`), que no se renueva sola; mirá su fecha antes de concluir. Qué template usa el backend
  (`backend-map.json`) sólo se ve en la interfaz.
- **Sólo lee.** Twilio por el conector (`connectors/twilio`, `ContentAndApprovals` y los senders). No escribe nada fuera
  de las fotos. Crear, mandar a Meta o borrar un template es `bin/pg twilio create|submit|delete` (con `--apply`; `connectors/twilio/README.md`).
- Un cambio en `server/` se toma con `bin/cockpit restart wa-templates --wait`.

## La API

    GET /api/templates[?fresh=1]   los templates de todas las cuentas (caché de 1 min), cada uno con su `account`: texto,
                                   variables con su ejemplo, botones, adjunto, estado y categoría de Meta, motivo del
                                   rechazo; y `accounts`, cada cuenta con su nombre, número, SID, cuántos trajo, si es
                                   foto, o su error

Rutas de la interfaz: `#/template/<HX…>` · `#/gallery/<id>`.
