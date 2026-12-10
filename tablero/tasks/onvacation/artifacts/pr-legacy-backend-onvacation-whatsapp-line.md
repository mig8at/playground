feat(messaging): los comercios con línea de WhatsApp propia piden sus plantillas con su sufijo

## Qué cambia

Hoy el backend pide cada plantilla de WhatsApp como `<base>_<país>` (`whatsapp_auth_otp_co`, `payment_voucher_co`…) y
el messaging-service busca esa fila (nombre, país) para saber con qué cuenta de Twilio, número y template mandarla.
Como el sufijo es el del país, todos los comercios de Colombia salen por la misma línea.

On Vacation (Elite Vacances) tiene su propia línea: la subcuenta de Twilio de Grupo Alianza (+57 312 777 2989), con sus
plantillas aprobadas por Meta y su Messaging Service. Con este cambio, un comercio que declara un sufijo propio pide sus
plantillas como `<base>_<sufijo>`:

| mensaje | hoy | On Vacation, con el cambio |
|---|---|---|
| OTP (lo arma el otp-service con el sufijo que le pasa el backend) | `whatsapp_auth_otp_co` | `whatsapp_auth_otp_onvacation` |
| Seguir en el celular | `continue_on_mobile_co` | `continue_on_mobile_onvacation` |
| Comprobante de desembolso | `disbursement_voucher_co` | `disbursement_voucher_onvacation` |
| Comprobante de pago | `payment_voucher_co` | `payment_voucher_onvacation` |
| Confirmación de cambio de fecha | `payment_date_confirmation_co` | `payment_date_confirmation_onvacation` |

- El comercio se reconoce por su **hash** (`6da709d1`), que es el mismo en todos los ambientes (el id cambia: 313 en
  producción, 335 en los demás). Se declara en `config/services.php` → `messaging_service.allied_template_suffixes`.
- **La ruta de QA no cambia**: si el número de prueba va al sink (`QA`), sigue yendo ahí, sea del comercio que sea.
- **Seguir en el celular**: la plantilla de On Vacation lleva el enlace en un botón con el dominio fijo (Meta sólo deja la
  variable al final de una URL fija), así que por esa línea se manda sólo la ruta y la consulta del enlace.
- **El país es el del comercio**: sus filas existen sólo para el país del comercio (CO), así que «seguir en el celular» y
  la confirmación de cambio de fecha, que no pasaban país (se deducía del teléfono), lo pasan cuando el comercio tiene
  línea propia. Para los demás comercios esos dos envíos siguen sin país, como hoy. (En producción, las 36 solicitudes
  de On Vacation tienen celular colombiano.)
- El otp-service no cambia: ya arma `whatsapp_auth_otp_<sufijo>` con lo que recibe.
- Los demás comercios no cambian: sin sufijo propio, se pide `<base>_<país>` como hoy.

## Qué se tocó

- `Modules/System/App/Services/AlliedTemplateSuffix.php` (nuevo): decide el sufijo (el del comercio, salvo la ruta QA).
- `config/services.php`: `messaging_service.allied_template_suffixes`.
- `Modules/Loans/App/Repositories/LoanMessagingServiceRepository.php`: `getRoutingData` aplica el sufijo; los cuatro
  envíos reciben `?string $alliedHash = null` (opcional, al final: los llamadores existentes no cambian).
- `Modules/Loans/App/Repositories/LoanMessagingRepository.php` y `Modules/Loans/Contracts/Repositories/LoanMessagingRepositoryInterface.php`: el mismo parámetro.
- `Modules/Loans/App/Services/TwilioMessagingService.php` y `Modules/Loans/App/Services/VoucherService.php`: pasan el hash del comercio de la solicitud (y, con línea propia, su país).
- `Modules/Onboarding/App/Services/OtpService.php`: el sufijo del OTP se resuelve con el comercio de la sucursal del pedido.
- `Modules/Loans/tests/Unit/AlliedTemplateSuffixTest.php` y `Modules/Loans/tests/Unit/TwilioMessagingOwnLineTest.php` (nuevos).

## Cómo se comprobó

- Pruebas: `AlliedTemplateSuffixTest` y `TwilioMessagingOwnLineTest` (10 nuevas) más las existentes de OTP, ruteo, cambio de fecha y comprobantes
  (`OtpServiceTest`, `OtpTemplateCountryTest`, `OtpServiceSendOtpCodeFreezeTest`, `LoanMessagingRoutingTest`,
  `CreditChangeControllerTest`, `VoucherResponseTypeGateTest`): 46 pasan; en `main` las existentes pasan (36).
  `tests/Unit/Loans/LoanMessagingServiceRepositoryTest.php` ya falla en `main` (arma el repositorio con 1 argumento de 4); no se tocó.
- En local, de punta a punta: backend en esta rama + otp-service + messaging-service locales, con las filas
  `<base>_onvacation` apuntando a la cuenta de Grupo Alianza. Pedir el OTP a la sucursal de On Vacation mandó a un
  celular de prueba el OTP y su complemento por +57 312 777 2989 (los dos entregados en Twilio); el otp-service registró
  el código con `template = whatsapp_auth_otp_onvacation`. Una confirmación de cambio de fecha con el comercio de On
  Vacation también salió por esa línea.

## Cambios en datos (antes de que tenga efecto)

Sin estas filas, los mensajes de On Vacation fallarían con «template not found» (la tabla no tiene filas `_onvacation`
hoy), así que **las filas tienen que estar antes de desplegar** en cada ambiente:

- En la tabla de configuración de WhatsApp del messaging-service (dev/qa/staging y producción): cinco filas
  `whatsapp_auth_otp_onvacation`, `continue_on_mobile_onvacation`, `disbursement_voucher_onvacation`,
  `payment_voucher_onvacation` y `payment_date_confirmation_onvacation`, país CO, con la cuenta, el auth token, el
  número y el Messaging Service de Grupo Alianza.
- El complemento del OTP (`elite_vacations_otp_complement`, que ya se pide sólo para On Vacation) hoy apunta a la línea
  principal: pasarlo a Grupo Alianza para que el OTP y su complemento lleguen del mismo número.

## Límites conocidos

- El botón de «seguir en el celular» de la plantilla de On Vacation tiene fijo el dominio de producción: en dev/qa el
  enlace abre producción.
- Si falta una fila `_onvacation` en un ambiente, ese mensaje de On Vacation falla (no vuelve a la plantilla del país):
  las filas son también el interruptor; repuntarlas a la línea principal revierte sin desplegar (salvo «seguir en el
  celular», que manda sólo la ruta).
- El recordatorio de cobro, los cambios de cuota y el pago retenido no se tocan (salen por plantillas fijas o no aplican hoy a On Vacation).
