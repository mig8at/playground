# Goldfish · legacy-backend-selfmgmt · feature/onvacation-self-management-qa (antes del PR)

- Commit validado: `9cdbf6b41e` contra `origin/qa`
- Corrida: 2026-12-02T15:28:13-05:00 → 2026-12-02T15:33:37-05:00 · costo equivalente: US$3.71

**9 hallazgos**: 1 confirmados · 2 plausibles · 4 descartados · 0 sin veredicto

## Impacto: BAJO

Sin modelo: sale del diff, de la historia de la base y de lo que my-tools ya sabe. 6 archivos, +33 −7 · Modules/Loans.

- no trae ninguna de las señales que, medidas, anticipan un arreglo

**Los archivos que más pesan** (dependen de ellos · commits y arreglos en 90 días):

- `Modules/Loans/App/Services/NotificationService.php` · lo nombran 14 · 3 commits, 1 arreglos
- `Modules/Loans/Contracts/Repositories/LoanMessagingRepositoryInterface.php` · lo nombran 10 · 1 commits, 0 arreglos
- `Modules/Loans/App/Services/TwilioMessagingService.php` · lo nombran 5 · 3 commits, 1 arreglos
- `Modules/Loans/App/Repositories/LoanMessagingServiceRepository.php` · lo nombran 3 · 1 commits, 0 arreglos
- `Modules/Loans/App/Repositories/LoanMessagingRepository.php` · lo nombran 1 · 1 commits, 0 arreglos
- `Modules/Loans/tests/Unit/AlliedTemplateSuffixTest.php` · prueba

«Lo nombran» cuenta archivos de la base, sin pruebas ni migraciones, que mencionan el nombre de la clase o lo importan: una aproximación.

---

## CONFIRMADO · media — Hasta que Meta apruebe la plantilla, On Vacation deja de recibir el enlace de la entidad

`Modules/Loans/App/Repositories/LoanMessagingServiceRepository.php:244` · goldfish · propuesta vs cambio

La propuesta reconoce que, mientras la plantilla `onvacation_self_management` siga en revisión, «este aviso de On Vacation falla al enviarse en vez de salir por la línea principal». Hoy ese aviso llega por la línea de Creditop con la plantilla `_co`. Con el cambio, el cliente no recibe el enlace para seguir con la entidad y no se marca `whatsapp_handoff_sent_at` (NotificationService.php:320). Para On Vacation esto es un retroceso: hoy el aviso llega y después no. La sección «Cambios en datos (antes de que tenga efecto)» da a entender que el cambio no tiene efecto hasta que estén los datos. No es así: entra en vigor apenas se despliega. Además, la fila de producción «va junto con las otras filas de On Vacation», sin decir si ya está cargada. Falta decir explícitamente si este PR espera a que Meta apruebe la plantilla y a que la fila esté en producción, o si se acepta que el aviso falle mientras tanto.

> Veredicto: Es cierto. El código no espera a nada: desde que se despliega, todo envío de On Vacation pide `lenders_message_self_management_onvacation` (LoanMessagingServiceRepository.php:242-244, con el sufijo de AlliedTemplateSuffix::apply en :366). Si falla, no se marca `whatsapp_handoff_sent_at` (NotificationService.php:320-323). La fila ya está en la tabla de dev/qa/staging, pero la plantilla `onvacation_self_management` está en revisión de Meta desde el 2026-12-02 (tablero/tasks/onvacation/artifacts/onvacation-prod-dynamo.md:19). La propuesta reconoce la falla, pero el título «Cambios en datos (antes de que tenga efecto)» da a entender que el cambio queda inerte hasta entonces. Hay que corregir la descripción con dos cosas: que en qa el aviso de On Vacation falla hasta que Meta apruebe la plantilla, y que este cambio no puede pasar de qa a main mientras Meta no la apruebe y la fila no esté cargada en la tabla de prod (la carga Oscar). Alcanza con decirlo; no hace falta tocar el código.

## PLAUSIBLE · media — legacy-application manda su propio aviso de entidad elegida, por la línea principal y sin ruteo por comercio

`Modules/Loans/App/Services/NotificationService.php:295` · elephant · contexto

En legacy-application (origin/main cb3e2f541), `TwilioController::sendSelfManagement` (app/Http/Controllers/Customer/TwilioController.php:178) manda por Twilio directo, con `contentSid` y `messagingServiceSid` quemados (:186, :194), sin país ni hash del comercio. Ese envío se dispara desde `POST /actualizar-solicitud` (UserRequestController.php:966-978) y desde `/enviar-mensaje-autogestion` (routes/customer.php:146). Lo agrava F-189: ahí, en un rt=2 el aviso sale aunque `user_self_management` esté apagado. Si On Vacation pasa por el monolito viejo, el cliente sigue recibiendo el aviso por la línea de Creditop aunque este PR esté desplegado. Tiene que decirlo la descripción: el cambio cubre sólo el envío de legacy-backend.

> Veredicto: Depende de qué monolito atiende la selección de entidad de On Vacation en cada ambiente, y eso no se ve leyendo. Se comprueba con la solicitud de qa después del despliegue: si el aviso llega desde +57 312 777 2989 o si aparece un TwilioLog de `TwilioController::sendSelfManagement` del monolito viejo. El código lo verificó main-verifier.

## PLAUSIBLE · baja — El enlace se reduce a la ruta sin comprobar que el dominio sea el del botón

`Modules/Loans/App/Repositories/LoanMessagingServiceRepository.php:246` · goldfish · riesgos

`pathOf` le quita el host a la URL siempre que el sufijo sea el de la línea propia, sin mirar cuál es el host. La plantilla le antepone un dominio fijo de producción. Si la URL de autogestión se arma con otro host (otro subdominio, un dominio de marca o un cambio futuro de `originaciones`), el cliente recibe un botón que abre otro sitio, y nadie se entera porque el envío no falla. En dev y qa ya pasa: el PR lo admite y el enlace abre producción. Eso hace que en qa no se pueda probar de punta a punta el flujo de la solicitud de prueba (por ejemplo, la 505516): el enlace lleva a producción, donde esa solicitud no existe o es otra.

> Veredicto: Es cierto que `pathOf` (LoanMessagingServiceRepository.php:328-338) no mira el host. La URL llega tal cual en el pedido del front (ConfirmationController.php:79, `$request->url`), y en legacy-backend el envío real sale por UserRequestService. En prod se ven enlaces con `originaciones.creditop.com/self-service/…` (Modules/Backoffice/tests/Unit/ApplicationLinksSplitTest.php:120), que es el mismo dominio del botón. Falta comprobar en prod que todos los avisos de On Vacation se arman con ese host, por ejemplo con el host de `twilio_logs.request->url` donde `method='sendSelfManagement'`. No la pude correr: la consulta no fue aprobada en esta sesión. En dev/qa abre producción, y eso ya está declarado.

## FUERA DE ALCANCE · media — Los botones de los comprobantes de Grupo Alianza apuntan al bucket de dev

elephant · contexto

Las specs `onvacation_disbursement_voucher.json:11` y `onvacation_payment_voucher.json:12` fijan `https://ct-app-dev.s3.us-east-2.amazonaws.com/{{n}}`. En producción, el comprobante abriría el bucket de dev.

> Veredicto: Es de #2176 y de las plantillas de Twilio, no de este diff. Habría que comprobar en Twilio que la plantilla creada tenga ese dominio antes de cargar las filas de prod.

## FUERA DE ALCANCE · baja — La rama no figura en `ramas:` de la tarea onvacation

elephant · contexto

tablero/tasks/onvacation/task.md:6 sólo declara `legacy-backend:onvacation-whatsapp-line`.

> Veredicto: Es de my-tools, no del PR.

## DESCARTADO · alta — Al desplegarse, On Vacation deja de recibir el aviso hasta que Meta apruebe la plantilla y exista la fila en prod

`Modules/Loans/App/Repositories/LoanMessagingServiceRepository.php:28` · goldfish · riesgos

El ruteo usa `AlliedTemplateSuffix` desde la configuración que ya está activa por #2176. Apenas se despliega este código, toda solicitud de On Vacation pide `lenders_message_self_management_onvacation`. Pero la plantilla de Twilio (`onvacation_self_management`) sigue en revisión de Meta y la fila de producción «va junto con las otras filas». Si este PR llega a producción antes que las dos cosas, el envío falla en vez de salir por la línea principal, como salía hasta ahora. El PR lo reconoce. En `NotificationService::sendSelfManagement` hay un efecto más: con la respuesta fallida no se marca `whatsapp_handoff_sent_at`, así que el cliente se queda sin el enlace de la entidad y la solicitud queda como no entregada. Nada en el código condiciona el cambio a que la plantilla esté aprobada. Depende sólo del orden en que se despliegue.

> Veredicto: Duplicado del 1: dice lo mismo sobre el orden de despliegue frente a la aprobación de Meta y la fila de prod. Una precisión sobre la gravedad: la fila de prod ya depende del mismo paso de carga que las de #2176, así que lo único nuevo es esperar a Meta.

## DESCARTADO · media — El caso de qa que motiva el PR (505516) queda con un enlace que abre producción

`Modules/Loans/tests/Unit/AlliedTemplateSuffixTest.php:96` · goldfish · propuesta vs cambio

El problema se encontró en qa con la solicitud 505516. Con el cambio, por la línea propia sólo se manda la ruta (`self-service/56fd30ab/505516/confirmation`) y el botón tiene fijo el dominio de producción. Entonces, al reprobarlo en qa, el enlace abre en producción una solicitud de qa que allá no existe o es otra. La prueba nueva usa justo la URL `originaciones-qa...` y sólo verifica que se recorte la ruta. Así deja como esperado un enlace que en ese ambiente está roto. Los «Límites conocidos» lo mencionan en general, pero no dicen que la verificación en qa del mismo caso que originó el PR va a dar un enlace inservible, ni cómo se va a validar entonces el flujo completo antes de producción.

> Veredicto: Ya lo dice la propuesta en «Límites conocidos». Es el mismo diseño de `continue_on_mobile` que ya está en qa (LoanMessagingServiceRepository.php:53): la plantilla lleva fijo `https://originaciones.creditop.com/{{4}}` (wa-templates/specs/alianza/onvacation_self_management.json:17), porque Meta sólo acepta la variable al final de la URL. La prueba verifica lo que le toca al backend, que es recortar a la ruta. Lo que pide la tarea en qa es que el aviso llegue desde +57 312 777 2989, no que se abra el enlace.

## DESCARTADO · baja — Las dos pruebas nuevas no cubren los cambios en NotificationService ni en TwilioMessagingService

`Modules/Loans/App/Services/TwilioMessagingService.php:67` · goldfish · propuesta vs cambio

La propuesta dice que NotificationService y TwilioMessagingService ahora pasan el hash del comercio y, en Twilio, el país de la línea propia. Pero las dos pruebas nuevas llaman directo a `LoanMessagingServiceRepository::sendSelfManagement` con el hash ya puesto. Ninguna comprueba que los dos servicios lo pasen de verdad. Por ejemplo, en TwilioMessagingService antes no se pasaba `countryIso`, y ahora se pasa por nombre junto con `alliedHash`. El «48 pasan, 2 nuevas» puede hacer pensar que la cadena completa quedó probada, y no es así.

> Veredicto: Es cierto que las pruebas nuevas llaman directo al repositorio. Pero en los servicios el cambio es pasar un argumento: NotificationService.php:305 y TwilioMessagingService.php:67-68. Los nombres `countryIso` y `alliedHash` coinciden con la interfaz y con sus dos únicas implementaciones (LoanMessagingRepositoryInterface.php:31, LoanMessagingRepository.php:75, LoanMessagingServiceRepository.php:241), así que no hay riesgo de que falle la firma. La propuesta tampoco dice que la cadena entera esté probada. Si se quiere, sale barato agregar un caso de `sendSelfManagement` en TwilioMessagingOwnLineTest, que ya tiene el molde (:64). No frena el PR.

## DESCARTADO · baja — No se prueba que los servicios pasen el hash ni el país

`Modules/Loans/tests/Unit/AlliedTemplateSuffixTest.php:92` · goldfish · riesgos

Las dos pruebas nuevas llaman directo al repositorio con `ON_VACATION_HASH` y 'CO'. Ninguna verifica que `NotificationService::sendSelfManagement` y `TwilioMessagingService::sendSelfManagement` pasen `allied->hash` y `ownLineCountry`. Justamente esa omisión en la capa de servicio causó el error de qa que este PR corrige. Si se pierde el argumento, por ejemplo en `TwilioMessagingService`, que usa argumentos nombrados, ninguna prueba falla.

> Veredicto: Duplicado del 3.

---

## La descripción que se revisó

### feat(messaging): el aviso de entidad elegida también sale por la línea propia del comercio

## Qué cambia

Sigue al cambio de la línea propia de WhatsApp por comercio (#2176). Ese cambio pasó a la línea de Grupo Alianza
(+57 312 777 2989) el OTP, su complemento, «seguir en el celular», los comprobantes y el cambio de fecha de On Vacation,
pero dejó afuera el aviso que se manda al elegir una entidad que se gestiona desde su propio flujo
(`lenders_message_self_management`). En qa, la solicitud 505516 de On Vacation recibió ese aviso por la línea principal
de Creditop, con la plantilla `lenders_message_self_management_co`.

Con este cambio:

| | hoy | On Vacation, con el cambio |
|---|---|---|
| plantilla que se pide | `lenders_message_self_management_co` | `lenders_message_self_management_onvacation` |
| variable 4 (el enlace) | la URL entera | sólo la ruta (`self-service/<hash>/<id>/confirmation`) |

- `sendSelfManagement` recibe el hash del comercio de la solicitud (parámetro opcional al final, como en los otros
  envíos de #2176) y usa el mismo ruteo: el sufijo del comercio, salvo la ruta QA.
- La plantilla de On Vacation lleva el enlace en un botón con el dominio fijo (Meta sólo deja la variable al final de una
  URL fija), así que por esa línea se manda sólo la ruta, igual que en «seguir en el celular».
- Con línea propia se pasa el país del comercio (sus filas existen sólo para CO); para los demás, el envío sigue igual.
- Los demás comercios no cambian: siguen pidiendo `lenders_message_self_management_<país>` con la URL entera.

## Qué se tocó

- `Modules/Loans/App/Repositories/LoanMessagingServiceRepository.php`: `sendSelfManagement` pasa el comercio al ruteo y
  arma la variable del enlace según la línea.
- `Modules/Loans/App/Repositories/LoanMessagingRepository.php` y
  `Modules/Loans/Contracts/Repositories/LoanMessagingRepositoryInterface.php`: el parámetro `?string $alliedHash = null`.
- `Modules/Loans/App/Services/NotificationService.php` y `Modules/Loans/App/Services/TwilioMessagingService.php`: pasan
  el hash del comercio de la solicitud (y, con línea propia, su país).
- `Modules/Loans/tests/Unit/AlliedTemplateSuffixTest.php`: dos pruebas nuevas (On Vacation por su línea con sólo la ruta;
  otro comercio igual que antes).

## Cómo se comprobó

- Pruebas de mensajería y OTP (`AlliedTemplateSuffixTest`, `TwilioMessagingOwnLineTest`, `LoanMessagingRoutingTest`,
  `OtpServiceTest`, `OtpTemplateCountryTest`, `OtpServiceSendOtpCodeFreezeTest`, `CreditChangeControllerTest`,
  `VoucherResponseTypeGateTest`): 48 pasan, 2 nuevas.

## Cambios en datos (antes de que tenga efecto)

- La fila `lenders_message_self_management_onvacation` (país CO, cuenta, número y Messaging Service de Grupo Alianza)
  en la tabla de configuración de WhatsApp del messaging-service: ya está en la de dev/qa/staging; para producción va
  junto con las otras filas de On Vacation.
- La plantilla de Twilio a la que apunta (`onvacation_self_management`) está en revisión de Meta: hasta que la apruebe,
  este aviso de On Vacation falla al enviarse en vez de salir por la línea principal.

## Límites conocidos

- Como en «seguir en el celular», el botón tiene fijo el dominio de producción: en dev/qa el enlace abre producción.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
