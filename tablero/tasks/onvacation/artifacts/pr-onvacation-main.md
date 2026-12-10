feat(messaging): los WhatsApp de On Vacation salen por su línea propia (Grupo Alianza)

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

Junta los tres cambios que ya están en `qa` (#2176, #2180 y #2181): los mismos commits, aplicados sobre `main` sin
conflictos, más un ajuste nuevo (abajo, «Enlaces de la entidad»).

- El comercio se reconoce por su **hash** (`6da709d1`), que es el mismo en todos los ambientes (el id cambia: 313 en
  producción, 335 en los demás). Se declara en `config/services.php` → `messaging_service.allied_template_suffixes`.
- **La ruta de QA no cambia**: si el número de prueba va al sink (`QA`), sigue yendo ahí, sea del comercio que sea.
- **Enlaces en botón**: las plantillas de On Vacation de «seguir en el celular» y del aviso de entidad elegida llevan el
  enlace en un botón con el dominio fijo (Meta sólo deja la variable al final de una URL fija), así que por esa línea se
  manda sólo la ruta y la consulta del enlace.
- **Enlaces de la entidad**: si el enlace del aviso de entidad elegida no es de Creditop (el de Addi, que en On Vacation
  tiene autogestión, es `https://aliados.addi.com/`), el botón de la línea propia lo rompería; ese aviso sale entonces
  con la plantilla del país y el enlace entero, como hoy.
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
- `Modules/Onboarding/App/Services/OtpService.php`: si no se puede resolver el comercio de la sucursal, se registra
  (`Log::warning`) y el OTP sale con el sufijo del país.
- Pruebas nuevas: `Modules/Loans/tests/Unit/AlliedTemplateSuffixTest.php`, `TwilioMessagingOwnLineTest.php` y
  `PromissoryOtpOwnLineTest.php`.

## Cómo se comprobó

- Pruebas sobre esta rama (base `main`): las nuevas más las existentes de OTP, ruteo, cambio de fecha y comprobantes
  (`OtpServiceTest`, `OtpTemplateCountryTest`, `OtpServiceSendOtpCodeFreezeTest`, `LoanMessagingRoutingTest`,
  `CreditChangeControllerTest`, `VoucherResponseTypeGateTest`): 53 pasan, entre ellas la del enlace de Addi.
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
- **Orden del complemento**: `elite_vacations_otp_complement` se pide siempre con ese nombre, sin sufijo. Si se repunta a
  Grupo Alianza antes de este despliegue, mientras tanto el OTP sale de la línea principal y su complemento de la de
  Grupo Alianza: esa fila se repunta junto con el despliegue. Las otras seis se pueden cargar antes (ningún código
  las pide hasta el despliegue).

## Límites conocidos

- Los botones de «seguir en el celular» y del aviso de entidad elegida tienen fijo el dominio de producción: en dev/qa
  el enlace abre producción.
- Las filas son también el interruptor: repuntarlas a la línea principal revierte sin desplegar (salvo los dos mensajes
  con enlace en botón, que mandan sólo la ruta).
- Cubre sólo los envíos de este backend. El admin de legacy-application manda por su cuenta, directo a Twilio con la
  línea principal, la confirmación de cambio de fecha y el comprobante de pago: si un crédito de On Vacation cambia de
  fecha desde ahí, el aviso sale desde el número de Creditop.
- El recordatorio de cobro, los cambios de cuota y el pago retenido no se tocan (salen por plantillas fijas o no aplican
  hoy a On Vacation).

🤖 Generated with [Claude Code](https://claude.com/claude-code)
