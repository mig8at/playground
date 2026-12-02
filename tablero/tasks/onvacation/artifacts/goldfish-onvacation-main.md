# Goldfish · legacy-backend-onvacation-main · feature/onvacation-own-line (antes del PR)

- Commit validado: `2b267f1e86` contra `origin/main`
- Corrida: 2026-12-02T18:13:36-05:00 → 2026-12-02T18:18:05-05:00 · costo equivalente: US$3.05

**11 hallazgos**: 3 confirmados · 2 plausibles · 5 descartados · 0 sin veredicto

## Impacto: ALTO

Sin modelo: sale del diff, de la historia de la base y de lo que my-tools ya sabe. 13 archivos, +518 −34 · Modules/Loans, Modules/Onboarding, Modules/System.

- `config/services.php` viene con 10 arreglos en 90 días
- `config/services.php` lo nombran 248 archivos de la base
- `Modules/Loans/App/Services/OtpService.php` lo nombran 16 archivos de la base
- `Modules/Onboarding/App/Services/OtpService.php` lo nombran 16 archivos de la base
- toca archivos de 6 trampa(s) ya vividas: mirá si este cambio las arregla o las vuelve a pisar

**Trampas ya vividas en estos archivos** (`knowledge/traps/traps.md`):

- F-135 · El OTP real de staging no se puede validar: el proveedor manda el SMS y el código no vuelve de la caché — Modules/Onboarding/App/Services/OtpService.php
- F-142 · Una entidad con host nulo tira el listado ENTERO del comercio, y el síntoma parece «no ofrece nada» — config/services.php
- F-170 · El webhook de las entidades rt=1 NO vive en `legacy-backend` — y la mitad que sí está, rechaza siempre — config/services.php
- F-175 · El mismo celular se guarda con indicador o sin él según por dónde entre: el flujo normal lo pega, el alta por asesor del formulario dinámico no — Modules/Onboarding/App/Services/OtpService.php
- F-208 · Dos claves de configuración apuntan a PRODUCCIÓN por defecto, y el ambiente que olvide la variable escribe allá — config/services.php
- F-243 · El OTP de un comercio del pipeline de KYC no pasa con un teléfono del bypass de QA — Modules/Onboarding/App/Services/OtpService.php

**Los archivos que más pesan** (dependen de ellos · commits y arreglos en 90 días):

- `config/services.php` · configuración · lo nombran 248 · 35 commits, 10 arreglos
- `Modules/Loans/App/Services/OtpService.php` · lo nombran 16 · 5 commits, 2 arreglos
- `Modules/Loans/App/Services/VoucherService.php` · lo nombran 13 · 9 commits, 2 arreglos
- `Modules/Onboarding/App/Services/OtpService.php` · lo nombran 16 · 5 commits, 1 arreglos
- `Modules/Loans/App/Services/NotificationService.php` · lo nombran 14 · 3 commits, 1 arreglos
- `Modules/Loans/Contracts/Repositories/LoanMessagingRepositoryInterface.php` · lo nombran 10
- `Modules/Loans/App/Services/TwilioMessagingService.php` · lo nombran 5 · 1 commits, 0 arreglos
- `Modules/Loans/App/Repositories/LoanMessagingServiceRepository.php` · lo nombran 3

«Lo nombran» cuenta archivos de la base, sin pruebas ni migraciones, que mencionan el nombre de la clase o lo importan: una aproximación.

---

## CONFIRMADO · media — Los mismos avisos que manda legacy-application siguen saliendo por la línea principal, y la propuesta no lo dice

`Modules/Loans/App/Services/TwilioMessagingService.php:84` · elephant · contexto

La tabla promete que la confirmación de cambio de fecha y el comprobante de pago de On Vacation salen por Grupo Alianza. Pero legacy-application manda su propia confirmación de cambio de fecha directo a Twilio, con el content SID y el Messaging Service de la cuenta principal y sin pasar por el messaging-service. Lo hace desde el admin: app/Http/Controllers/Admin/RevolvingCreditManagementController.php:64 y Admin/CreditopXRequestHistoryController.php:2150 → Customer/TwilioController.php:902. También tiene su propio `sendPaymentVoucher` con SID fijo (Customer/TwilioController.php:556-576; app/Services/MessagingService.php:42). Si un crédito de On Vacation cambia de fecha desde el admin de application, el cliente recibe el aviso desde el número de Creditop. No hace falta tocar application en este PR: basta con una línea en «Límites conocidos» que diga que esto cubre sólo los envíos de legacy-backend.

> Veredicto: Verifiqué los dos monolitos: legacy-application (main-clones, origin/main) manda esos avisos por Twilio directo, sin sufijo. La descripción tiene que acotarlo.

## CONFIRMADO · baja — Línea con sangría de más en `sendContinueLinkWhenDesktop`

`Modules/Loans/App/Services/TwilioMessagingService.php:24` · goldfish · propuesta vs cambio

La línea que ahora carga `['user', 'allied.country']` quedó con 16 espacios de sangría en vez de 8. Es un detalle de forma que se coló en el cambio y la propuesta dice que los commits se aplicaron "sin modificaciones".

> Veredicto: TwilioMessagingService.php:24 de la rama tiene 16 espacios de sangría en vez de 8. Es cosmético y se arregla en una línea antes de abrir el PR (o se deja: no cambia nada).

## CONFIRMADO · baja — El OTP de ingreso con línea propia no tiene prueba y sus errores no se registran

`Modules/Onboarding/App/Services/OtpService.php:1124` · goldfish · riesgos

La tabla de la propuesta pone primero el OTP de ingreso, pero ninguna prueba nueva cubre `alliedHashDeLaSucursal` ni que `buildOtpDeliveryContext` devuelva `onvacation` cuando llega el `partner_branch_hash` de On Vacation. Además, el `catch (\Throwable)` devuelve null sin dejar log: si `findByHash` falla o la sucursal no carga el comercio, el OTP sale por la línea de Creditop sin avisar, y nadie puede explicar después por qué un cliente de On Vacation recibió el código desde otro número.

> Veredicto: Onboarding/App/Services/OtpService.php, `alliedHashDeLaSucursal`: el `catch (\Throwable)` devuelve null sin registrar nada, mientras que su gemelo de Loans (`alliedHashOfUser`) sí deja un `Log::error`. Agregar un `Log::warning` cuesta una línea y explica después por qué un cliente de On Vacation recibió el OTP desde otro número. Que no haya una prueba unitaria de este camino no frena el PR: la prueba de punta a punta de la propuesta cubre el OTP de ingreso.

## PLAUSIBLE · media — Sin respaldo si faltan las filas `_onvacation`: todos los WhatsApp de On Vacation fallan

`config/services.php:836` · goldfish · riesgos

`AlliedTemplateSuffix::apply` cambia el sufijo sin consultar si la plantilla existe, y el messaging-service responde «template not found» sin volver a la plantilla `_co`. El código no deja un interruptor de emergencia: el sufijo está fijo en `config/services.php` y no se lee de una variable de entorno. Si en producción falta una de las siete filas, o tiene un dato mal (auth token, Messaging Service, plantilla sin aprobar por Meta), ese mensaje deja de llegar a los clientes de On Vacation: el OTP de ingreso, el OTP de la firma del pagaré, los comprobantes, etc. Para la mayoría de los mensajes, repuntar las filas revierte el cambio sin desplegar. Pero si una fila no existe o la línea de Grupo Alianza se cae, sacar a On Vacation de la línea propia exige otro despliegue. Además, el OTP y su complemento quedan bien sólo si `elite_vacations_otp_complement` se repunta junto con el despliegue: si se repunta antes, durante un rato el OTP sale de la línea principal y el complemento de la de Grupo Alianza.

> Veredicto: Que no haya respaldo está escrito a propósito en la propuesta («Cambios en datos» y «Límites conocidos»), y el sufijo fijo en config/services.php:673 es la decisión de diseño: eso no es un hallazgo. Lo que falta por escribir es el orden del complemento. `OtpComplementService` manda siempre `elite_vacations_otp_complement`, sin sufijo (Onboarding/App/Services/OtpComplementService.php:9 y :40). Si esa fila se repunta a Grupo Alianza antes de desplegar, mientras tanto el OTP sale de la línea principal y el complemento de la de Grupo Alianza. Habría que confirmar con quien carga las filas en producción que el repunte de esa fila va junto al despliegue, y decirlo en la descripción.

## PLAUSIBLE · media — El aviso de entidad elegida pierde el dominio del enlace aunque el enlace no sea de originaciones

`Modules/Loans/App/Repositories/LoanMessagingServiceRepository.php:246` · goldfish · riesgos

Por la línea propia, `sendSelfManagement` manda sólo `pathOf($url)`: se quedan la ruta y la consulta, y el dominio lo pone el botón de la plantilla. Ese botón tiene fijo el dominio de originaciones de producción. El log describe este mensaje como «Mensaje con link de la entidad», y en este diff no se ve quién arma `$url`. Si en algún flujo de On Vacation el enlace es de otro dominio (el sitio de la entidad o un acortador), el cliente termina en `originaciones.creditop.com/<ruta ajena>` y llega a una página rota. Además, `pathOf` descarta el fragmento (`#...`): un enlace con ruta en el hash (`/#/flujo/...`) llegaría sin su destino. Las pruebas sólo cubren URLs `self-service/...` de originaciones.

> Veredicto: La URL no siempre es de originaciones. En UserRequestService.php (~l.796) `$data['url'] = $url` puede ser el enlace de la integración de la entidad, y en app/Notifications/Sistecredito/TransactionUpdate.php:41-44 llega el `paymentRedirectUrl` de Sistecrédito, de otro dominio. Con la línea propia, `pathOf` (LoanMessagingServiceRepository.php, `pathOf`) pegaría esa ruta ajena al dominio fijo del botón. El problema existe sólo si alguna entidad de On Vacation con `user_self_management` devuelve un enlace externo, o si On Vacation trabaja con Sistecrédito. Hay que comprobarlo en la base de producción (las entidades del comercio 313 con autogestión y su tipo de redirección). Si alguna lo hace, `pathOf` tendría que mandar la ruta sólo cuando el host es el de originaciones y, si no, la URL entera.

## FUERA DE ALCANCE · baja — El complemento del OTP de On Vacation ignora la ruta de QA y va a salir de la línea de Grupo Alianza

`Modules/Onboarding/App/Services/OtpComplementService.php:35` · elephant · contexto

`OtpComplementService::sendEliteVacationsComplement` (Onboarding/App/Services/OtpComplementService.php:35-46) manda `elite_vacations_otp_complement` sin pasar por `QaMessageRoutingService`. Con un número de prueba, el OTP va al sink de QA, pero el complemento sale de verdad. Con el repunte, va a salir del número de Grupo Alianza. Además, el comercio se reconoce por id según `APP_ENV` (313/335, :11-12, :29-32), mientras que este cambio usa el hash. Ya era así antes del cambio.

> Veredicto: Está igual en origin/main y el diff no lo toca. Se anota nada más.

## DESCARTADO · media — La confirmación de cambio de fecha sólo sale por la línea propia si el llamador pasa la solicitud

`Modules/Loans/App/Services/TwilioMessagingService.php:297` · goldfish · propuesta vs cambio

En la tabla, `payment_date_confirmation_co` pasa a `payment_date_confirmation_onvacation` para On Vacation sin ninguna condición. En el código, `TwilioMessagingService::sendPaymentDateConfirmation` busca el comercio sólo cuando `$userRequestId !== null`. Si no llega, `$allied` queda en null y el mensaje sale con `_co` por la línea principal. El parámetro sigue siendo opcional y el diff no toca a quienes llaman este método, así que no se sabe qué llamadores pasan la solicitud. La prueba de punta a punta dice que "la confirmación de cambio de fecha también salió por esa línea", pero eso prueba un solo camino. La propuesta tendría que decir qué llamadores pasan `userRequestId` o reconocer que con los demás el mensaje sigue saliendo por la línea del país.

> Veredicto: Los tres llamadores vivos pasan la solicitud: Consumer/CreditChangeController.php:210, Customer/CreditChangeController.php:212 y Customer/CreditopXRequestHistoryController.php:218-221 (con `$creditopXRequest->user_request_id`). Hay otro `TwilioController::sendPaymentDateConfirmation` (app/Http/Controllers/Customer/TwilioController.php:684), pero en legacy-backend no lo llama nadie (git grep en app, routes y Modules). La rama sin solicitud no la usa ningún camino real.

## DESCARTADO · media — El OTP de la firma supone que su consulta elige la misma solicitud que `resolveForUser`, y nada lo prueba

`Modules/Loans/App/Services/OtpService.php:230` · goldfish · propuesta vs cambio

La propuesta dice que el comercio sale de "la misma solicitud de la que ya sale el país (`PhoneRoutingService::resolveForUser`)". Pero `alliedHashOfUser` no reutiliza ese resolvedor: hace su propia consulta (`user_requests` unido con `allieds`, ordenado por `user_requests.id` de mayor a menor, sin ningún filtro). Que las dos consultas elijan la misma solicitud depende de cómo ordena y filtra `resolveForUser`, que está fuera del diff. Si un usuario tiene solicitudes en dos comercios y las consultas eligen distinto, se puede pedir `whatsapp_auth_otp_onvacation` con un país que no es CO. Las filas existen sólo para CO, así que el OTP de la firma fallaría con «template not found». Además, `PromissoryOtpOwnLineTest` reemplaza `alliedHashOfUser` con un mock, así que ni la consulta ni la coincidencia están probadas. Que "52 pasan" no cubre esta afirmación.

> Veredicto: `alliedHashOfUser` (Loans/OtpService.php:174-179 de la rama) es la misma consulta que `PhoneRoutingService::paisDelAliadoDelUsuario` (PhoneRoutingService.php:184-189): mismo join con `allieds`, mismo `where user_id` y mismo `orderByDesc(user_requests.id)`. Sólo cambia el join con `countries`, que lo único que podría hacer es saltar un comercio sin país, y On Vacation tiene CO. Las dos eligen la misma solicitud. Es cierto que la consulta sólo se prueba con un mock, pero es una copia literal de otra que ya está en producción: no frena el PR.

## DESCARTADO · baja — OTP de la firma: el comercio y el país pueden salir de solicitudes distintas

`Modules/Loans/App/Services/OtpService.php:237` · goldfish · riesgos

`alliedHashOfUser` busca la última solicitud con `user_requests.allied_id` y un INNER JOIN con `allieds`. Así ignora en silencio las solicitudes sin `allied_id` y las de un comercio que ya no existe. La descripción dice que es «la misma solicitud» de la que `resolveForUser` saca el país, pero esto no se verifica en ningún lado: en el mismo código base, `dialCodePorUltimaSolicitud` filtra por `allied_branch_id` y llega al comercio por la sucursal. Si las dos consultas eligen solicitudes distintas, el país puede salir de un comercio y el sufijo de otro. Por ejemplo, un país DO o PE con `whatsapp_auth_otp_onvacation`, que sólo existe para CO, termina en «template not found». O al revés: un cliente de On Vacation sale por la línea principal. La prueba nueva reemplaza `alliedHashOfUser` con un mock, así que la consulta real (join, orden, filtros) no la prueba nadie.

> Veredicto: Duplicado del 2: las dos consultas son la misma (PhoneRoutingService.php:184-189 contra el `alliedHashOfUser` de la rama).

## DESCARTADO · baja — La confirmación de cambio de fecha ahora consulta una solicitud que antes no se tocaba

`Modules/Loans/App/Services/TwilioMessagingService.php:88` · goldfish · riesgos

`sendPaymentDateConfirmation` ahora llama a `findWithRelations($userRequestId, ['allied.country'])` cada vez que llega un `userRequestId`, y no hay try/catch. Si ese método usa `findOrFail`, o si el id viene de una solicitud que ya no existe, se lanza una excepción y la confirmación, que antes se mandaba sin depender de la solicitud, no sale. Para todos los comercios, no sólo para On Vacation. El `?->allied` hace pensar que se espera un null, pero eso depende de la implementación del repositorio, que no está en el diff.

> Veredicto: `findWithRelations` es `UserRequest::with(...)->find($id)` (Modules/Loans/App/Repositories/UserRequestRepository.php:37): devuelve null, no lanza, y el `?->allied` lo cubre. Además, los dos CreditChangeController envuelven el envío en try/catch (Consumer:208-211, Customer:210-213).

## DESCARTADO · baja — Reglas de PR de la casa: se cumplen

elephant · contexto

La descripción no nombra herramientas internas: messaging-service y otp-service son servicios de la compañía. Junta los tres PRs de qa en uno solo hacia main, como pide la regla de un PR por tarea y por repo. Las pruebas que cita van por archivo, y ni las tres nuevas ni Modules/Loans/tests (que no tiene Pest.php) arrastran RefreshDatabase. Que la rama no esté declarada en ninguna tarea del tablero es cosa de my-tools, no del PR.

> Veredicto: No hay nada que corregir. Lo de la tarea es fuera de alcance.

---

## La descripción que se revisó

### feat(messaging): los WhatsApp de On Vacation salen por su línea propia (Grupo Alianza)

## Qué cambia

Hoy el backend pide cada plantilla de WhatsApp como `<base>_<país>` (`whatsapp_auth_otp_co`, `payment_voucher_co`…) y
el messaging-service busca esa fila (nombre, país) para saber con qué cuenta de Twilio, número y template mandarla.
Como el sufijo es el del país, todos los comercios de Colombia salen por la línea principal de Creditop.

On Vacation (Elite Vacances) tiene su propia línea: la subcuenta de Twilio de Grupo Alianza (+57 312 777 2989), con sus
plantillas aprobadas por Meta y su Messaging Service. Con este cambio, un comercio que declara un sufijo propio pide sus
plantillas como `<base>_<sufijo>`:

| mensaje | hoy | On Vacation, con el cambio |
|---|---|---|
| OTP de ingreso (lo arma el otp-service con el sufijo que le pasa el backend) | `whatsapp_auth_otp_co` | `whatsapp_auth_otp_onvacation` |
| OTP de la firma del pagaré | `whatsapp_auth_otp_co` | `whatsapp_auth_otp_onvacation` |
| Seguir en el celular | `continue_on_mobile_co` | `continue_on_mobile_onvacation` |
| Aviso de entidad elegida (gestión en su propio flujo) | `lenders_message_self_management_co` | `lenders_message_self_management_onvacation` |
| Comprobante de desembolso | `disbursement_voucher_co` | `disbursement_voucher_onvacation` |
| Comprobante de pago | `payment_voucher_co` | `payment_voucher_onvacation` |
| Confirmación de cambio de fecha | `payment_date_confirmation_co` | `payment_date_confirmation_onvacation` |

Junta los tres cambios que ya están en `qa` (#2176, #2180 y #2181), sin modificaciones: los mismos commits, aplicados
sobre `main` sin conflictos.

- El comercio se reconoce por su **hash** (`6da709d1`), que es el mismo en todos los ambientes (el id cambia: 313 en
  producción, 335 en los demás). Se declara en `config/services.php` → `messaging_service.allied_template_suffixes`.
- **La ruta de QA no cambia**: si el número de prueba va al sink (`QA`), sigue yendo ahí, sea del comercio que sea.
- **Enlaces en botón**: las plantillas de On Vacation de «seguir en el celular» y del aviso de entidad elegida llevan el
  enlace en un botón con el dominio fijo (Meta sólo deja la variable al final de una URL fija), así que por esa línea se
  manda sólo la ruta y la consulta del enlace.
- **El país es el del comercio**: sus filas existen sólo para CO, así que los envíos que no pasaban país (se deducía del
  teléfono) lo pasan cuando el comercio tiene línea propia. Para los demás comercios siguen sin país, como hoy.
- **OTP de la firma**: el comercio es el de la última solicitud del usuario, la misma de la que ya sale el país de esa
  ruta (`PhoneRoutingService::resolveForUser`). Sin solicitudes, o si la consulta falla, sale con el sufijo del país.
- El otp-service no cambia: ya arma `whatsapp_auth_otp_<sufijo>` con lo que recibe.
- Los demás comercios no cambian: sin sufijo propio, se pide `<base>_<país>` como hoy.

## Qué se tocó

- `Modules/System/App/Services/AlliedTemplateSuffix.php` (nuevo): decide el sufijo (el del comercio, salvo la ruta QA).
- `config/services.php`: `messaging_service.allied_template_suffixes`.
- `Modules/Loans/App/Repositories/LoanMessagingServiceRepository.php`: `getRoutingData` aplica el sufijo; los envíos
  reciben `?string $alliedHash = null` (opcional, al final: los llamadores existentes no cambian).
- `Modules/Loans/App/Repositories/LoanMessagingRepository.php` y
  `Modules/Loans/Contracts/Repositories/LoanMessagingRepositoryInterface.php`: el mismo parámetro.
- `Modules/Loans/App/Services/TwilioMessagingService.php`, `NotificationService.php` y `VoucherService.php`: pasan el
  hash del comercio de la solicitud (y, con línea propia, su país).
- `Modules/Onboarding/App/Services/OtpService.php`: el sufijo del OTP de ingreso se resuelve con el comercio de la
  sucursal del pedido.
- `Modules/Loans/App/Services/OtpService.php`: `sendOtpPromissoryNote` aplica el sufijo con el comercio de la última
  solicitud del usuario.
- Pruebas nuevas: `Modules/Loans/tests/Unit/AlliedTemplateSuffixTest.php`, `TwilioMessagingOwnLineTest.php` y
  `PromissoryOtpOwnLineTest.php`.

## Cómo se comprobó

- Pruebas sobre esta rama (base `main`): las nuevas más las existentes de OTP, ruteo, cambio de fecha y comprobantes
  (`OtpServiceTest`, `OtpTemplateCountryTest`, `OtpServiceSendOtpCodeFreezeTest`, `LoanMessagingRoutingTest`,
  `CreditChangeControllerTest`, `VoucherResponseTypeGateTest`): 52 pasan.
- En local, de punta a punta (backend + otp-service + messaging-service locales, con las filas `<base>_onvacation`
  apuntando a la cuenta de Grupo Alianza): el OTP de On Vacation y su complemento llegaron a un celular de prueba desde
  +57 312 777 2989 (entregados en Twilio), y la confirmación de cambio de fecha también salió por esa línea.
- En local, con usuarios y solicitudes reales de diez comercios (On Vacation, Amoblar, Amoblando Pullman, Finandina
  Pruebas, Dentix, Motai, Sonría y Creditop en Colombia; CeluRD en República Dominicana; el comercio de pruebas de Perú),
  se registró lo que el backend le pide al messaging-service y al servicio de OTP con y sin el cambio, para el aviso de
  entidad elegida y el OTP de la firma: los nueve que no son On Vacation piden exactamente lo mismo (`_co`, `_do`,
  `_pe`, con la URL entera); On Vacation pasa a `_onvacation` con sólo la ruta.

## Cambios en datos (antes de desplegar a producción)

Sin estas filas, los mensajes de On Vacation fallan con «template not found» (no vuelven a la plantilla del país), así
que **tienen que estar cargadas en producción antes de este despliegue**:

- En la tabla de configuración de WhatsApp del messaging-service, siete filas, país CO, con la cuenta, el auth token, el
  número y el Messaging Service de Grupo Alianza: `whatsapp_auth_otp_onvacation`, `continue_on_mobile_onvacation`,
  `lenders_message_self_management_onvacation`, `disbursement_voucher_onvacation`, `payment_voucher_onvacation`,
  `payment_date_confirmation_onvacation` y `elite_vacations_otp_complement` (este último ya existe y hoy apunta a la
  línea principal: se repunta a Grupo Alianza para que el OTP y su complemento lleguen del mismo número).
- En dev/qa/staging ya están.

## Límites conocidos

- Los botones de «seguir en el celular» y del aviso de entidad elegida tienen fijo el dominio de producción: en dev/qa
  el enlace abre producción.
- Las filas son también el interruptor: repuntarlas a la línea principal revierte sin desplegar (salvo los dos mensajes
  con enlace en botón, que mandan sólo la ruta).
- El recordatorio de cobro, los cambios de cuota y el pago retenido no se tocan (salen por plantillas fijas o no aplican
  hoy a On Vacation).

🤖 Generated with [Claude Code](https://claude.com/claude-code)
