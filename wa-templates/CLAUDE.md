# Mensajería (`wa-templates/`)

Los templates de WhatsApp de Twilio por **grupo**: cada grupo es una cuenta de Twilio con su número de WhatsApp, y
adentro sus templates en árbol por el prefijo del nombre; de cada uno, cómo le llega al cliente y en qué quedó la
aprobación de Meta. Es la app
`wa-templates` de Cockpit (`make wa-templates`: interfaz :5264, API :5265). **Prototipo** (2026-11-30), pensado para la
tarea de onboarding que pide crear templates.

En Cockpit se llama **Mensajería** (con el avión de papel); por dentro la carpeta, el id de la app y el `make` siguen
siendo `wa-templates`. Cada template se ve **como le llega al cliente en WhatsApp** (`src/WaPreview.vue`): el chat con el
remitente (el grupo), la burbuja con su hora, el formato de WhatsApp (`*negrita*`, `_cursiva_`, `~tachado~`), el
adjunto arriba y los botones abajo; el OTP con el texto fijo que pone Meta.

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
- **Dentro de cada grupo, los templates van en árbol por el prefijo del nombre**, como un explorador de claves de Redis:
  Twilio no tiene carpetas ni etiquetas (un template trae `friendly_name`, `language`, `variables`, `types` y la
  aprobación, nada más), así que el único lugar para ordenar es el nombre. Un prefijo que comparten dos o más es una
  carpeta; uno solo queda como hoja; hasta 3 niveles. Un nombre que sigue la convención (termina en `_v<n>`) arma siempre
  sus carpetas de grupo y área aunque sea el único: así el grupo interno existe desde su primer template. La convención para los nuevos, por posiciones fijas (el `_` ya
  aparece dentro de las palabras): `{grupo}_{área}_{mensaje…}_{país}_v{n}` — p. ej. `alianza_auth_otp_co_v1`. La
  versión, porque un template ya mandado a Meta no se puede volver a mandar. Este nombre es el de Twilio, NO el que pide
  el backend (ése lo traduce la tabla del messaging-service, abajo).
- **Una cuenta sin credencial entra como FOTO** (`wa-templates/.data/snapshots/<nombre>.json`, fuera de git: son textos
  internos). La consola de Twilio lee todas las cuentas del usuario con su sesión; su endpoint
  `https://www.twilio.com/console/channels/api/v2/content/approvals?PageSize=200` devuelve el mismo JSON que
  `ContentAndApprovals`. Se baja con Jarvis, con la cuenta elegida en la consola, y se importa:

      bin/jarvis download 'https://www.twilio.com/console/channels/api/v2/content/approvals?PageSize=200'
      go run ./wa-templates/server -import jarvis/.data/descargas/approvals -account otp -label 'WhatsApp OTP (principal)' -phone +57…

  El grupo sale con la marca «foto» y su fecha: no se actualiza solo. Si después esa cuenta tiene credencial en
  `connectors/.env` con el mismo nombre, la lectura en vivo gana. La primera foto: la cuenta principal «WhatsApp OTP»,
  182 templates (139 aprobados, 34 rechazados, 9 sin mandar) el 2026-11-30.
- **Lo creado** (con la sesión de Miguel en la consola, no con la llave, para no darle escritura a una llave cuyo
  secret se vio): `onvacation_auth_otp_co_v1` (`HX1acf9cf3747f9fb78c1996c18c837856`) en Grupo Alianza, el 2026-11-30, copia
  del OTP de producción `otp_message` (`HXbe5ecfa…`, el que quema `OtpService.php`): Authentication, es_MX, botón
  «Copiar», con la recomendación de seguridad y sin vencimiento. Quedó **sin mandar a Meta**.
- ⚠ **El nombre que pide el backend NO es el nombre del template en Twilio.** El backend pide `whatsapp_auth_otp_co`,
  `continue_on_mobile_co`… y el messaging-service lo traduce a un Content SID con su tabla de DynamoDB
  (`messaging_service_twilio_whatsapp_configs`). En Twilio esos templates tienen otro `friendly_name`: de los 12 del
  flujo de onvacation, sólo `elite_vacations_otp_complement` y `payment_voucher` coinciden. Sin leer esa tabla (pide
  AWS) no se sabe cuál de los 182 es cuál.
- **Sólo lee.** Twilio por el conector (`connectors/twilio`, `ContentAndApprovals` y los senders). No escribe nada fuera
  de las fotos. Crear un template o mandarlo a Meta sigue siendo a mano, con la receta de `connectors/twilio/README.md`.
- Un cambio en `server/` se toma con `bin/cockpit restart wa-templates --wait`.

## La API

    GET /api/templates[?fresh=1]   los templates de todas las cuentas (caché de 1 min), cada uno con su `account`: texto,
                                   variables con su ejemplo, botones, adjunto, estado y categoría de Meta, motivo del
                                   rechazo; y `accounts`, cada cuenta con su nombre, número, SID, cuántos trajo, si es
                                   foto, o su error

Ruta de la interfaz: `#/template/<HX…>`.
