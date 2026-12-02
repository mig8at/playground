# Goldfish · legacy-backend · feature/onvacation-whatsapp-line (antes del PR)

- Commit validado: `29e946bbbc` contra `origin/main`
- Corrida: 2026-12-02T10:27:41-05:00 → 2026-12-02T10:30:51-05:00 · costo equivalente: US$3.00

**11 hallazgos**: 0 confirmados · 1 plausibles · 10 descartados · 0 sin veredicto

## Impacto: ALTO

Sin modelo: sale del diff, de la historia de la base y de lo que my-tools ya sabe. 9 archivos, +260 −26 · Modules/Loans, Modules/Onboarding, Modules/System.

- `config/services.php` viene con 10 arreglos en 90 días
- `config/services.php` lo nombran 248 archivos de la base
- `Modules/Onboarding/App/Services/OtpService.php` lo nombran 16 archivos de la base
- toca archivos de 6 trampa(s) ya vividas: mirá si este cambio las arregla o las vuelve a pisar
- toca lo que explican 18 sección(es) de knowledge

**Trampas ya vividas en estos archivos** (`knowledge/traps/traps.md`):

- F-135 · El OTP real de staging no se puede validar: el proveedor manda el SMS y el código no vuelve de la caché — Modules/Onboarding/App/Services/OtpService.php
- F-142 · Una entidad con host nulo tira el listado ENTERO del comercio, y el síntoma parece «no ofrece nada» — config/services.php
- F-170 · El webhook de las entidades rt=1 NO vive en `legacy-backend` — y la mitad que sí está, rechaza siempre — config/services.php
- F-175 · El mismo celular se guarda con indicador o sin él según por dónde entre: el flujo normal lo pega, el alta por asesor del formulario dinámico no — Modules/Onboarding/App/Services/OtpService.php
- F-208 · Dos claves de configuración apuntan a PRODUCCIÓN por defecto, y el ambiente que olvide la variable escribe allá — config/services.php
- F-243 · El OTP de un comercio del pipeline de KYC no pasa con un teléfono del bypass de QA — Modules/Onboarding/App/Services/OtpService.php

**Lo que explica knowledge de estos archivos**:

- `advisor-accounts#el-token-se-quita-en-lo-que-sale-y-se-conserva-en-lo-guardado` · El token se quita en lo que sale y se conserva en lo guardado
- `vouchers#como-le-llega-al-cliente` · Cómo le llega al cliente
- `vouchers#el-voucher-de-pago-cuando-sale` · El voucher de pago: cuándo sale
- `creditopx-payment-application#wompi-intencion-y-webhook` · Wompi: intención y webhook
- `creditopx-payment-application#wompi-vista-previa-publica` · Wompi: vista previa pública
- `deceval-promissory-note#la-credencial-del-depositante` · La credencial del depositante
- `merchant-cashier-transactions#los-codigos-de-caja-los-emite-el-servicio-de-codigos` · Los códigos de caja los emite el servicio de códigos
- `onboarding-origin#donde-se-escribe-en-legacy-backend` · Dónde se escribe en legacy-backend
- … y 10 más

**Los archivos que más pesan** (dependen de ellos · commits y arreglos en 90 días):

- `config/services.php` · configuración · lo nombran 248 · 35 commits, 10 arreglos
- `Modules/Loans/App/Services/VoucherService.php` · lo nombran 13 · 9 commits, 2 arreglos
- `Modules/Onboarding/App/Services/OtpService.php` · lo nombran 16 · 5 commits, 1 arreglos
- `Modules/Loans/Contracts/Repositories/LoanMessagingRepositoryInterface.php` · lo nombran 10
- `Modules/Loans/App/Services/TwilioMessagingService.php` · lo nombran 5 · 1 commits, 0 arreglos
- `Modules/Loans/App/Repositories/LoanMessagingServiceRepository.php` · lo nombran 3
- `Modules/Loans/App/Repositories/LoanMessagingRepository.php` · lo nombran 1
- `Modules/Loans/tests/Unit/AlliedTemplateSuffixTest.php` · prueba

«Lo nombran» cuenta archivos de la base, sin pruebas ni migraciones, que mencionan el nombre de la clase o lo importan: una aproximación.

**Después de mergear**:

- releer las secciones de knowledge que toca y actualizarlas si cambió la regla (`make knowledge-touch F='legacy-backend:origin/main..<merge>'`)
- después del despliegue, `bin/sentinel deploy legacy-backend`: las señales antes y después contra lo normal de esa franja

---

## PLAUSIBLE · media — El sufijo propio se aplica sin mirar el país, pero las filas que se piden son sólo de CO

`Modules/Loans/App/Repositories/LoanMessagingServiceRepository.php:364` · goldfish · propuesta vs cambio

`AlliedTemplateSuffix::apply` cambia el sufijo por 'onvacation' sea cual sea el país de la ruta. Sólo respeta la ruta QA. El país que se manda al messaging-service sigue siendo `$routing['country']`. En «seguir en el celular» y en el cambio de fecha no se pasa `countryIso`, así que ese país se deduce del teléfono. Si un cliente de On Vacation tiene un número que resuelve a otro país (o un '+' que activa la lógica DO), se pide (`continue_on_mobile_onvacation`, US/DO…). La sección de datos dice que las cinco filas se crean «país CO», así que esa búsqueda daría «template not found» donde hoy sale por `_<país>`. La propuesta no dice que On Vacation sólo atiende teléfonos colombianos, y el cambio depende de eso.

> Veredicto: Es cierto en el código: `AlliedTemplateSuffix::apply` (Modules/System/App/Services/AlliedTemplateSuffix.php:28-36) no mira el país, y en `getRoutingData` (LoanMessagingServiceRepository.php:339-363 de la rama) el país sale de `resolveCountry('+57', teléfono)` cuando no llega `countryIso`, que es lo que pasa en `sendContinueLinkWhenDesktop` y `sendPaymentDateConfirmation` (TwilioMessagingService.php:23-30 y 88-93). En la práctica el riesgo es casi cero. El indicativo por defecto es +57, y en el OTP el país lo pone el comercio: `rutaDelEnvio` en OtpService.php:1143-1158 resuelve por la sucursal, y `buildOtpDeliveryContext` rechaza el celular que no sirve para el país del comercio (OtpService.php:1095-1100). Así, un cliente de On Vacation entra con un celular colombiano. Falta comprobar en prod que On Vacation (allied 313) no tenga solicitudes con `users.cell_phone` con '+' o de otro país. No pude correr esa consulta porque pidió aprobación. Si el conteo da 0, alcanza con escribir el supuesto («On Vacation sólo atiende celulares de CO») en la descripción. El arreglo barato también sirve: pasar `countryIso` del comercio, como ya hace VoucherService.php:106.

## DESCARTADO · media — El sufijo está fijo en el código y se activa a la vez en todos los ambientes

`config/services.php:469` · goldfish · propuesta vs cambio

`allied_template_suffixes` es un arreglo literal en `config/services.php`, no una variable de entorno. Al desplegar, On Vacation empieza a pedir `<base>_onvacation` en dev, qa, staging y producción al mismo tiempo, y la única forma de apagarlo es otro despliegue. La propuesta pide crear las filas antes de desplegar, pero no aclara que eso tiene que estar hecho en los cuatro ambientes. Tampoco dice que en dev/qa esas filas usan la cuenta y el número reales de Grupo Alianza: desde esos ambientes saldrían mensajes reales por la línea del cliente.

> Veredicto: La propuesta ya dice que las filas se cargan antes de desplegar «en cada ambiente» y nombra los cuatro: «dev/qa/staging y producción» (proposal.md:55-60). Tener el mapa fijo en `config/services.php` (rama, config/services.php:669-674) es una decisión de diseño: el hash es el mismo en todos los ambientes y no hace falta una variable que se pueda olvidar. Que desde dev/qa salgan mensajes reales a números que no son de prueba ya pasa hoy con la línea principal; la ruta QA (los números de prueba al sink) se mantiene: AlliedTemplateSuffix.php:30. Una mejora opcional, que no frena el PR: anotar en la descripción que las filas `_onvacation` son el interruptor. Si se repuntan a la cuenta principal, el rollback se hace sin desplegar, salvo en `continue_on_mobile`, que manda sólo la ruta.

## DESCARTADO · media — El sufijo del comercio reemplaza el de cualquier país, pero las filas `_onvacation` sólo existen para CO

`Modules/Loans/App/Repositories/LoanMessagingServiceRepository.php:364` · goldfish · riesgos

`AlliedTemplateSuffix::apply` cambia el sufijo sin mirar el país que resolvió la ruta. Sólo deja pasar la ruta QA. Hay envíos que no reciben `countryIso`: `sendContinueOnMobileLink` y `sendPaymentDateConfirmation` desde `TwilioMessagingService`. En ellos el país sale del teléfono. Si un cliente de On Vacation tiene un número de otro país (DO, PE, US…), `country` llega como ese país y `template` como `<base>_onvacation`. El messaging-service busca la fila (nombre, país), y según la propuesta esa fila sólo se carga con país CO. El envío falla con «template not found». Antes de este cambio, ese mensaje salía por la plantilla del país del cliente. Tampoco hay vuelta a la plantilla del país cuando la del comercio no existe.

> Veredicto: Duplicado del 1.

## DESCARTADO · media — Entra en efecto en todos los ambientes al desplegar y no se puede apagar sin otro despliegue

`config/services.php:669` · goldfish · riesgos

El mapa `allied_template_suffixes` está fijo en `config/services.php`. No hay variable de entorno ni flag. Al desplegar, todos los OTP de la sucursal de On Vacation pasan a pedir `whatsapp_auth_otp_onvacation`, en dev, qa, staging y producción. Si en algún ambiente falta una de las cinco filas, o el token o el Messaging Service de Grupo Alianza están mal, ningún cliente de On Vacation recibe el OTP y no puede seguir con la solicitud. Para volver atrás hay que revertir el código y desplegar otra vez, porque no hay un interruptor. La propuesta pide cargar las filas antes, pero nada en el código lo comprueba ni avisa si faltan.

> Veredicto: Duplicado del 2. La parte nueva, que no hay vuelta a la plantilla del país si falta la fila, es la misma condición que la propuesta pone como requisito de despliegue (proposal.md:54-60). Además, las filas mismas sirven para revertir sin desplegar.

## DESCARTADO · baja — El OTP sólo cambia en el camino de OtpService, no en `sendOtp` del repositorio

`Modules/Loans/App/Repositories/LoanMessagingServiceRepository.php:30` · goldfish · propuesta vs cambio

La tabla dice que el OTP de On Vacation pasa a `whatsapp_auth_otp_onvacation`. El diff sólo lo logra en `OtpService::buildOtpDeliveryContext`, que se lo pasa al otp-service. `LoanMessagingServiceRepository::sendOtp` y `LoanMessagingRepository::sendOtp` no reciben `alliedHash` y siguen pidiendo `whatsapp_auth_otp_<país>`. Si algún flujo todavía manda OTP por ahí, ese OTP de On Vacation seguiría saliendo por la línea principal. La propuesta no lo menciona ni en los límites conocidos.

> Veredicto: `LoanMessagingRepository::sendOtp` y `LoanMessagingServiceRepository::sendOtp` no tienen llamadores en producción. En la rama, `->sendOtp(` sólo aparece en la delegación de LoanMessagingRepository.php:22, en un test viejo (tests/Unit/Loans/LoanMessagingServiceRepositoryTest.php:36) y en Admin/OtpController.php:20. Ese último llama a otro servicio (`$this->otpService->sendOtp($user, $action)`), no a este repositorio. El OTP del onboarding sale por el otp-service, con el contexto que arma `OtpService::buildOtpDeliveryContext`, y ese camino es el que cambia el diff.

## DESCARTADO · baja — La confirmación de cambio de fecha ahora consulta la solicitud antes de enviar

`Modules/Loans/App/Services/TwilioMessagingService.php:85` · goldfish · propuesta vs cambio

`TwilioMessagingService::sendPaymentDateConfirmation` antes no tocaba la solicitud. Ahora, si llega `userRequestId`, llama a `findWithRelations(..., ['allied'])` antes de enviar. Si ese método lanza una excepción cuando no encuentra la solicitud (en vez de devolver null, como supone el `?->`), una confirmación que hoy sale dejaría de salir para cualquier comercio, no sólo On Vacation. La propuesta presenta el cambio como un parámetro opcional que «no cambia a los llamadores existentes» y no cuenta esta consulta nueva.

> Veredicto: `findWithRelations` no lanza excepción. En Modules/Loans/App/Repositories/UserRequestRepository.php:35-38 es `UserRequest::with($relations)->find($id)` y devuelve `?UserRequest`; la interfaz es igual (Modules/Loans/Contracts/Repositories/UserRequestRepositoryInterface.php:20). Si la solicitud no existe, el `?->` da null y el envío sale por la línea del país, como hoy. Los tres llamadores pasan la solicitud de la operación en curso (Consumer/CreditChangeController.php:210, Customer/CreditChangeController.php:212, CreditopXRequestHistoryController.php:218-222).

## DESCARTADO · baja — El cambio en el OTP, que es el camino más crítico, no tiene prueba

`Modules/Onboarding/App/Services/OtpService.php:1109` · goldfish · riesgos

`AlliedTemplateSuffixTest` prueba `apply`/`of` y el repositorio de Loans. Ninguna prueba cubre `OtpService::buildOtpDeliveryContext` con una sucursal de On Vacation. Tampoco hay una que asegure que, si `alliedHashDeLaSucursal` falla o no encuentra la sucursal, se mantiene el sufijo del país. Tampoco se prueba que `TwilioMessagingService` y `VoucherService` pasen el hash, ni que carguen la relación `allied`. Si alguno de esos llamadores deja de pasar el hash, las pruebas siguen en verde y On Vacation vuelve a salir por la línea principal sin que nadie lo note. La única comprobación del OTP fue manual, en local.

> Veredicto: El cambio en el OTP es una línea: `AlliedTemplateSuffix::apply` sobre `$ruta['template']` (OtpService.php:1109). Más un helper que copia el patrón de `dialCodeDeLaSucursal` (OtpService.php:1061-1074), con `try/catch` que deja el sufijo del país si falla (OtpService.php:1116-1128). `apply` y la regla de QA tienen pruebas en AlliedTemplateSuffixTest.php, y el camino entero del OTP se probó de punta a punta en local con el driver real (proposal.md:46-50). Una prueba de `buildOtpDeliveryContext` con la sucursal de On Vacation sería un plus; no frena el PR.

## DESCARTADO · baja — Confirmación de cambio de fecha: consulta nueva que puede cortar un envío que antes funcionaba

`Modules/Loans/App/Services/TwilioMessagingService.php:85` · goldfish · riesgos

`sendPaymentDateConfirmation` ahora llama a `findWithRelations($userRequestId, ['allied'])` antes de enviar. No hay `try/catch`. Si ese método lanza una excepción cuando la solicitud no existe (por ejemplo, con un `findOrFail`), la confirmación deja de enviarse y no se crea el log de Twilio. Antes del cambio, ese mismo caso enviaba el mensaje por la línea del país. En `OtpService`, en cambio, la búsqueda equivalente sí está protegida.

> Veredicto: Duplicado del 4. Además es falso: `find()` devuelve null, no lanza (Modules/Loans/App/Repositories/UserRequestRepository.php:37).

## DESCARTADO · baja — Las dos implementaciones de la interfaz cambian juntas: no hay incompatibilidad de firmas

`Modules/Loans/Contracts/Repositories/LoanMessagingRepositoryInterface.php:11` · elephant · contexto

Si quedara otra clase implementando `LoanMessagingRepositoryInterface` sin el nuevo `?string $alliedHash`, PHP daría un error fatal de compatibilidad al cargarla. En la rama sólo hay dos implementaciones, `LoanMessagingRepository` (LoanMessagingRepository.php:7) y `LoanMessagingServiceRepository` (LoanMessagingServiceRepository.php:13), y el diff actualiza las dos. No hay nada que arreglar: lo dejo anotado porque los revisores en frío no lo podían ver.

> Veredicto: Verificado con git grep en la rama: no hay otros implementadores.

## DESCARTADO · baja — F-243 (OTP del pipeline de KYC con teléfono de bypass) y la ruta QA: el cambio no la pisa

`Modules/System/App/Services/AlliedTemplateSuffix.php:30` · elephant · contexto

El mapa de impacto lista F-243 porque toca OtpService.php. En dev/qa el OTP de los números de prueba sale por la ruta QA y se publica en Slack. `AlliedTemplateSuffix::apply` devuelve el sufijo tal cual cuando es `QA` (AlliedTemplateSuffix.php:30-32), y hay prueba de eso (AlliedTemplateSuffixTest.php:56-59 y 118-124). F-135 (la caché del OTP en staging) y F-175 (el indicativo pegado o no) tampoco cambian: el diff no toca ni la caché ni cómo se guarda el celular.

> Veredicto: Las trampas listadas en el mapa no aplican a este cambio.

## DESCARTADO · baja — La prueba nueva no arrastra RefreshDatabase y la descripción no nombra herramientas internas

`Modules/Loans/tests/Unit/AlliedTemplateSuffixTest.php:11` · elephant · contexto

`Modules/Loans/tests/Unit/AlliedTemplateSuffixTest.php` usa sólo `uses(TestCase::class)`. No hay `Modules/Loans/tests/Pest.php`, y el `tests/Pest.php` raíz no aplica `RefreshDatabase` (tests/Pest.php:14). Las pruebas se corrieron por archivo, no la suite entera. La propuesta nombra servicios reales (otp-service, messaging-service) y ninguna herramienta interna ni comando `make`. Se cumplen las reglas de PR del CLAUDE.md.

> Veredicto: Las reglas de la casa para PRs se cumplen.

---

## La descripción que se revisó

### feat(messaging): los comercios con línea de WhatsApp propia piden sus plantillas con su sufijo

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
- El otp-service no cambia: ya arma `whatsapp_auth_otp_<sufijo>` con lo que recibe.
- Los demás comercios no cambian: sin sufijo propio, se pide `<base>_<país>` como hoy.

## Qué se tocó

- `Modules/System/App/Services/AlliedTemplateSuffix.php` (nuevo): decide el sufijo (el del comercio, salvo la ruta QA).
- `config/services.php`: `messaging_service.allied_template_suffixes`.
- `Modules/Loans/App/Repositories/LoanMessagingServiceRepository.php`: `getRoutingData` aplica el sufijo; los cuatro
  envíos reciben `?string $alliedHash = null` (opcional, al final: los llamadores existentes no cambian).
- `Modules/Loans/App/Repositories/LoanMessagingRepository.php` y `Modules/Loans/Contracts/Repositories/LoanMessagingRepositoryInterface.php`: el mismo parámetro.
- `Modules/Loans/App/Services/TwilioMessagingService.php` y `Modules/Loans/App/Services/VoucherService.php`: pasan el hash del comercio de la solicitud.
- `Modules/Onboarding/App/Services/OtpService.php`: el sufijo del OTP se resuelve con el comercio de la sucursal del pedido.
- `Modules/Loans/tests/Unit/AlliedTemplateSuffixTest.php` (nuevo).

## Cómo se comprobó

- Pruebas: `AlliedTemplateSuffixTest` (8 nuevas) más las existentes de OTP, ruteo, cambio de fecha y comprobantes
  (`OtpServiceTest`, `OtpTemplateCountryTest`, `OtpServiceSendOtpCodeFreezeTest`, `LoanMessagingRoutingTest`,
  `CreditChangeControllerTest`, `VoucherResponseTypeGateTest`): 44 pasan; en `main` esas mismas pasan (36).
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
- El recordatorio de cobro, los cambios de cuota y el pago retenido no se tocan (salen por plantillas fijas o no aplican hoy a On Vacation).
