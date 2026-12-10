# Goldfish · legacy-backend-selfmgmt · feature/onvacation-signing-otp-qa (antes del PR)

- Commit validado: `29ed9015a7` contra `origin/qa`
- Corrida: 2026-12-02T16:15:21-05:00 → 2026-12-02T16:17:26-05:00 · costo equivalente: US$1.33

**11 hallazgos**: 1 confirmados · 1 plausibles · 7 descartados · 0 sin veredicto

## Impacto: MEDIO

Sin modelo: sale del diff, de la historia de la base y de lo que my-tools ya sabe. 2 archivos, +130 −1 · Modules/Loans.

- `Modules/Loans/App/Services/OtpService.php` lo nombran 16 archivos de la base

**Los archivos que más pesan** (dependen de ellos · commits y arreglos en 90 días):

- `Modules/Loans/App/Services/OtpService.php` · lo nombran 16 · 4 commits, 1 arreglos
- `Modules/Loans/tests/Unit/PromissoryOtpOwnLineTest.php` · prueba

«Lo nombran» cuenta archivos de la base, sin pruebas ni migraciones, que mencionan el nombre de la clase o lo importan: una aproximación.

---

## CONFIRMADO · media — El orden de despliegue frente a la carga de datos de producción no está escrito

`Modules/Loans/App/Services/OtpService.php:92` · goldfish · propuesta vs cambio

«Cambios en datos» dice que la fila `whatsapp_auth_otp_onvacation` «va en la carga de producción con las demás de On Vacation», pero no dice si esa carga ya se hizo ni si tiene que hacerse antes de desplegar este PR. Además, para que el sufijo se aplique, el mapa `services.messaging_service.allied_template_suffixes` tiene que traer el hash de On Vacation en cada entorno (la prueba lo pone a mano en `beforeEach`). Si el código llega a producción antes que la fila o que la configuración, la firma del pagaré de On Vacation pide una plantilla que no existe. Ahí no hay respaldo: el respaldo «como hoy» sólo cubre que falle la consulta del comercio, no que falte la plantilla. Y este es el código con el que se firma el pagaré, un paso que corta la originación.

> Veredicto: Es una falta de la descripción y no frena el código. La configuración no depende del ambiente: el mapa `allied_template_suffixes` está escrito en el código (config/services.php:670-672, '6da709d1' => 'onvacation'), así que esa parte del hallazgo no aplica. Lo que sí falta son las filas `<base>_onvacation` en producción. Según la tarea onvacation (task.md:25), las carga Oscar con `load-onvacation-whatsapp-rows.sh`, y hoy todavía no están. El riesgo ya existe desde #2176, mergeado a qa el 2026-12-02: el OTP de ingreso de On Vacation pide la misma fila y fallaría antes. Hay que escribir en «Cambios en datos» que las filas tienen que estar en producción antes de que qa pase a main y que, si no están, no hay respaldo.

## PLAUSIBLE · baja — La firma reusa la plantilla del OTP de ingreso

`Modules/Loans/App/Services/OtpService.php:90` · goldfish · riesgos

Para On Vacation, el código de la firma del pagaré se manda con la misma plantilla del OTP de ingreso (`whatsapp_auth_otp_onvacation`). Si esa plantilla de WhatsApp dice algo propio del ingreso (por ejemplo «tu código para ingresar»), el cliente recibe un texto que no corresponde a la firma de un pagaré. Eso confunde y puede pesar en la evidencia de la firma. Con la plantilla del país no pasa, porque ya se usaba para los dos casos. Conviene confirmar que el texto aprobado sirve para los dos usos.

> Veredicto: La plantilla del país (`whatsapp_auth_otp_co`) ya se usaba para el ingreso y para la firma, así que reusar una sola plantilla para los dos usos no es nuevo. Falta saber si el texto aprobado de `whatsapp_auth_otp_onvacation` en Grupo Alianza es genérico, del tipo «tu código es…», como suelen ser las plantillas de la categoría autenticación de Meta, o si dice «para ingresar». Se comprueba leyendo esa plantilla en la subcuenta de Grupo Alianza (Eco o Twilio).

## FUERA DE ALCANCE · baja — Las pruebas nuevas no ejercitan la consulta del comercio

`Modules/Loans/tests/Unit/PromissoryOtpOwnLineTest.php:127` · goldfish · propuesta vs cambio

Las cuatro pruebas reemplazan `alliedHashOfUser` con un mock, así que la consulta real nunca se ejecuta en las pruebas: el join, el orden por id, el fallo con log y el null sin solicitudes. Lo único que la valida es la verificación manual en local. Cuando la propuesta dice «Sin solicitudes, o si la consulta falla, sale con el sufijo del país», la parte de la consulta que falla no tiene ninguna prueba.

> Veredicto: Es cierto que las pruebas mockean `alliedHashOfUser`. Pero la consulta repite tal cual la del resolvedor (PhoneRoutingService.php:184-189), que tampoco tiene prueba de base, y la corrida en local con diez usuarios reales sí la ejerció. Una prueba de integración de la consulta sería una mejora; no frena el PR.

## FUERA DE ALCANCE · baja — La rama no está declarada en `ramas:` de la tarea onvacation

`tablero/tasks/onvacation/task.md:7` · elephant · contexto

tablero/tasks/onvacation/task.md:7 lista onvacation-whatsapp-line y onvacation-self-management, pero no feature/onvacation-signing-otp-qa. Es un asunto de la casa (my-tools), no del PR.

> Veredicto: Es de my-tools, no del cambio: se arregla agregando la rama a la tarea.

## DESCARTADO · media — Se da por hecho, sin mostrarlo, que el comercio sale de la misma solicitud que usa resolveForUser

`Modules/Loans/App/Services/OtpService.php:169` · goldfish · propuesta vs cambio

La propuesta dice que el comercio es «la misma solicitud de la que ya sale el país (`PhoneRoutingService::resolveForUser`)». Pero el diff no usa ese resolvedor: hace una consulta aparte (`user_requests` unida con `allieds`, ordenada por `user_requests.id` desc, sin ningún otro filtro). El diff no incluye `resolveForUser`, así que no se puede comprobar que elija la misma fila: mismo orden (¿id o created_at?), mismos filtros (borrado lógico, estado, solicitudes sin allied) y misma tabla. Si no coinciden, pueden salir el país de un comercio y el sufijo de otro. Por ejemplo, plantilla `onvacation` con país PE, o al revés. La única prueba de esa equivalencia es la corrida manual en local.

> Veredicto: La consulta nueva es copia exacta de la del resolvedor. `alliedHashOfUser` (OtpService.php:174-180 en la rama) y `paisDelAliadoDelUsuario`, que es lo que usa `resolveForUser` (Modules/Onboarding/App/Services/PhoneRoutingService.php:177-189), hacen lo mismo: `user_requests` JOIN `allieds`, `where user_id`, `orderByDesc('user_requests.id')`, sin otros filtros y con el mismo catch que devuelve null. Eligen la misma fila. La única diferencia es que el resolvedor además une `countries`, y eso no puede emparejar el país de un comercio con el sufijo de otro.

## DESCARTADO · media — La consulta del comercio repite la de `resolveForUser` sin garantía de que elija la misma solicitud

`Modules/Loans/App/Services/OtpService.php:169` · goldfish · riesgos

`alliedHashOfUser` arma su propia consulta: `user_requests` JOIN `allieds`, `orderByDesc('user_requests.id')`, sin otros filtros. El PR dice que es «la misma» solicitud de la que `PhoneRoutingService::resolveForUser` saca el país, pero el código no lo asegura: es una segunda consulta independiente. Si `resolveForUser` ordena por `created_at`, descarta solicitudes canceladas o borradas (soft delete) o filtra por estado, y el usuario tiene solicitudes en dos comercios, el país y la plantilla pueden salir de solicitudes distintas. Por ejemplo, país PE o DO con la plantilla `onvacation` de una línea colombiana, o al revés: un usuario de On Vacation con el sufijo del país. Una plantilla que no corresponde hace fallar el OTP de la firma o lo manda por la línea equivocada.

> Veredicto: Duplicado del 1.

## DESCARTADO · media — Depende de que la fila de la plantilla y la configuración del sufijo ya estén en producción

`Modules/Loans/App/Services/OtpService.php:92` · goldfish · riesgos

En cuanto se despliega, todo OTP de firma de un usuario de On Vacation pide `whatsapp_auth_otp_onvacation`. La descripción dice que esa fila «va en la carga de producción con las demás de On Vacation», o sea que en producción todavía puede no estar. Si el código sale antes que esa carga, o si `services.messaging_service.allied_template_suffixes` no tiene el hash de On Vacation en algún ambiente, el servicio de OTP no encuentra la plantilla. Hay fallback al sufijo del país solo cuando no se encuentra el comercio, no cuando falla la plantilla, así que esos usuarios no podrían firmar el pagaré. El PR no deja explícito el orden de despliegue.

> Veredicto: Duplicado del 2.

## DESCARTADO · baja — Se supone, sin decirlo, que el servicio de OTP resuelve el sufijo de comercio igual que en el OTP de ingreso

`Modules/Loans/App/Services/OtpService.php:94` · goldfish · propuesta vs cambio

El cambio sólo modifica el valor de `$template` que se pasa a `otpServiceRepository->generateOtp`. Para que el mensaje salga por la línea de Grupo Alianza, el servicio de OTP (y messaging-service detrás) tiene que convertir `onvacation` en `whatsapp_auth_otp_onvacation` y elegir la línea propia. La propuesta lo presenta como la tabla «onvacation → whatsapp_auth_otp_onvacation», pero nada de eso está en el diff. Tampoco se aclara si el OTP de ingreso usa este mismo endpoint `generateOtp` o otro camino, que es lo que haría válida la frase «como el OTP de ingreso».

> Veredicto: El OTP de ingreso usa el mismo endpoint con el mismo parámetro: `generateOtp($country, $identifier, $length, $template)` en Modules/Onboarding/App/Services/OtpService.php:427, con la plantilla que arma `AlliedTemplateSuffix::apply` en :1109. El comentario de :1106-1107 documenta que el otp-service arma `whatsapp_auth_otp_<sufijo>`. La firma ahora pasa el mismo valor por el mismo repositorio, así que la frase «como el OTP de ingreso» es cierta.

## DESCARTADO · baja — La prueba de «la ruta QA no cambia» depende de AlliedTemplateSuffix, que no está en el diff

`Modules/Loans/tests/Unit/PromissoryOtpOwnLineTest.php:162` · goldfish · propuesta vs cambio

El código no trata la ruta QA de forma especial: siempre llama a `AlliedTemplateSuffix::apply` y siempre consulta el comercio. Que QA quede igual depende de que `apply` no toque la plantilla `'QA'`, y eso pasa en una clase que no se muestra. La prueba usa `'QA'` en mayúsculas mientras las rutas de país usan `'co'` en minúsculas; no se sabe si `'QA'` es el valor real que devuelve el resolvedor en QA. Si fuera otro valor, la prueba no cubriría el caso real.

> Veredicto: El valor real de la ruta QA es 'QA': `QaMessageRoutingService::TEMPLATE_QA = 'QA'` (QaMessageRoutingService.php:31), que es lo que devuelve en :75 y lo que compara PhoneRoutingService.php:229. `AlliedTemplateSuffix::apply` compara con `strtoupper(trim(...))` (AlliedTemplateSuffix.php:31) y AlliedTemplateSuffixTest.php:68-69 ya cubre 'QA' y 'qa'. La prueba usa el valor real.

## DESCARTADO · baja — Dice «cuatro llamadores» pero nombra tres

goldfish · propuesta vs cambio

Dice «quedan cubiertos los cuatro llamadores (envío, reenvío, cambio de celular), también el reenvío que busca al usuario por su celular». No queda claro si el cuarto es ese último reenvío o hay otro sin nombrar. Además, el diff no toca ni muestra ningún llamador, así que quien revisa no puede comprobar qué está cubierto.

> Veredicto: Son cuatro llamadores y la frase los nombra a los cuatro: envío (ValidateOtpPromissoryNoteController.php:253), reenvío (:348), cambio de celular (:392) y el reenvío por celular, `resendOtpPromissoryNote` (OtpService.php:240, llamado desde el controlador en :399). Todos pasan por `sendOtpPromissoryNote`, que es la función que cambia.

## DESCARTADO · baja — La consulta real nunca se prueba

`Modules/Loans/tests/Unit/PromissoryOtpOwnLineTest.php:127` · goldfish · riesgos

Las cuatro pruebas nuevas mockean `alliedHashOfUser` con `shouldAllowMockingProtectedMethods`. Así quedan sin probar el join, el orden por la última solicitud, el caso de un hash vacío y el camino del `catch`, que es justo la lógica nueva y la que decide qué comercio se usa. Las pruebas pasarían aunque la consulta tuviera un nombre de columna mal escrito o tomara la primera solicitud en vez de la última; en ese caso el `catch` se tragaría el error y todo saldría con el sufijo del país sin que nadie lo note. Además, la prueba de la ruta QA da por hecho cómo se comporta `AlliedTemplateSuffix::apply` con 'QA', que no está en este diff.

> Veredicto: Duplicado del 6 (la parte de 'QA' ya está respondida en el 4).

---

## La descripción que se revisó

### feat(otp): el OTP de la firma también sale por la línea propia del comercio

## Qué cambia

Sigue a #2176 y #2180. Con esos dos, los WhatsApp de On Vacation salen por la línea de Grupo Alianza
(+57 312 777 2989), salvo uno: el código de la firma del pagaré (`sendOtpPromissoryNote`), que arma su ruta por otro
camino y sigue pidiendo la plantilla del país, o sea la línea principal de Creditop.

Con este cambio, ese código se pide con el sufijo del comercio, como el OTP de ingreso:

| | hoy | On Vacation, con el cambio |
|---|---|---|
| plantilla que se le pide al servicio de OTP | sufijo del país (`CO`) | `onvacation` → `whatsapp_auth_otp_onvacation` |

- El comercio es el de la **última solicitud del usuario**: la misma de la que ya sale el país de esta ruta
  (`PhoneRoutingService::resolveForUser`). Así quedan cubiertos los cuatro llamadores (envío, reenvío, cambio de
  celular), también el reenvío que busca al usuario por su celular.
- La ruta QA no cambia; el bypass de QA tampoco (no llama al servicio de OTP).
- Sin solicitudes, o si la consulta falla, sale con el sufijo del país, como hoy.
- Los demás comercios no cambian.

## Qué se tocó

- `Modules/Loans/App/Services/OtpService.php`: `sendOtpPromissoryNote` aplica `AlliedTemplateSuffix` con el hash del
  comercio de la última solicitud del usuario (`alliedHashOfUser`).
- `Modules/Loans/tests/Unit/PromissoryOtpOwnLineTest.php` (nuevo): On Vacation con su sufijo; otro comercio, un
  usuario sin solicitudes y la ruta QA, igual que antes.

## Cómo se comprobó

- Pruebas: la nueva (4) más las de mensajería y OTP (`AlliedTemplateSuffixTest`, `TwilioMessagingOwnLineTest`,
  `LoanMessagingRoutingTest`, `OtpServiceTest`, `OtpTemplateCountryTest`, `OtpServiceSendOtpCodeFreezeTest`,
  `CreditChangeControllerTest`, `VoucherResponseTypeGateTest`): 52 pasan.
- En local, con diez usuarios reales de comercios distintos (On Vacation, Amoblar, Amoblando Pullman, Finandina Pruebas,
  Dentix, Motai, Sonría y Creditop en Colombia; CeluRD en República Dominicana; el comercio de pruebas de Perú), se
  llamó `sendOtpPromissoryNote` con y sin el cambio, registrando lo que se le pide al servicio de OTP: los nueve que no
  son On Vacation piden exactamente lo mismo (`CO`, `DO`, `PE`, 6 dígitos); On Vacation pasa de `CO` a `onvacation`.

## Cambios en datos

Ninguno nuevo: la fila `whatsapp_auth_otp_onvacation` (la del OTP de ingreso de On Vacation) ya está en la tabla de
configuración de WhatsApp de dev/qa/staging y va en la carga de producción con las demás de On Vacation.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
