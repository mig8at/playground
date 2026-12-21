# Canal de soporte por WhatsApp: las rutas de SupportBot

El módulo `Modules/SupportBot` de legacy-backend es la API que llama el bot de soporte por WhatsApp (la conversación
la arma un orquestador aparte, n8n). Tiene dos recorridos: la **autogestión**, donde el cliente escribe desde su propio
celular y cambia la fecha de pago o el plazo de su crédito, y el del **asesor**, que pide un cambio para que el cliente
lo autorice. La regla que sostiene todo el módulo: el bot pide y el backend decide. La conversación (qué menú se
mostró, qué eligió la persona) es del orquestador; quién es la persona, si probó su identidad y cuántos intentos le
quedan, del backend. legacy-application no tiene este canal.

## Dónde vive y quién la expone

Las rutas están en `Modules/SupportBot/routes/supportbot.php` y `RouteServiceProvider::mapApiRoutes` las monta bajo
`api/support`, con los middleware `otel` y `api`. Todas van dentro del grupo `supportbot.token`, el alias que
`SupportBotServiceProvider` registra para `VerifySupportBotToken`.

| recorrido | método y ruta (bajo `/api/support`) | controller |
|---|---|---|
| autogestión | `GET self/by-phone` · `POST self/otp` · `POST self/otp/verify` | `SelfServiceController`, `SelfOtpController` |
| crédito | `GET credits/{user_request_id}/can-change` · `GET …/payment-date-options` · `GET …/fee-number-options` · `POST …/change-payment-date` · `POST …/change-fee-number` | `CreditController` |
| asesor | `POST advisor/otp` · `POST advisor/otp/verify` · `GET clients` | `AdvisorOtpController`, `AdvisorClientsController` |
| solicitud de cambio | `POST change-requests` · `PATCH change-requests/{id}/authorize` · `POST …/{id}/confirm` · `PATCH …/{id}/reject` | `ChangeRequestController` |

`user_request_id` e `id` sólo aceptan números (`whereNumber`). Las cinco capacidades del crédito existen también en
las rutas de la app (`api/loans/consumer/credits/*`, que identifican al usuario por la cabecera `x-user-id` sin
verificar token); el canal no las llama: reusa la misma lógica (`CreditChangeValidationService`,
`CreditChangeService`) detrás de su propia autenticación.

Desde internet, en el repo `infrastructure` sólo el gateway de `environments/development/api-gateway` publica estas
rutas: una por una como `/legacy-api/support/…`, sin authorizer (la autenticación es el token del backend), reescritas
a `/api/support/…` y con el host interno `leg-qa.develop.internal.creditop.com`. Los gateways de prod no las publican,
así que en prod no se alcanzan desde afuera ([`api-exposure`](../api-exposure/rules.md)). Ese gateway todavía publica
`POST /legacy-api/support/change-requests/{id}/otp`, una ruta que el backend ya no tiene.

## El token compartido y la forma de las respuestas

El bot es una máquina y no entra por Cognito: `VerifySupportBotToken` compara la cabecera `Authorization: Bearer …`
con `config('services.support_bot.token')` (la variable `SUPPORT_BOT_TOKEN`) usando `hash_equals`. **Falla cerrado**:
sin token configurado, todas las rutas responden 503 `CHANNEL_NOT_CONFIGURED`; con un token ausente o distinto, 401
`UNAUTHORIZED`. El token identifica al LLAMADOR, no a la persona: la identidad la prueba cada flujo con cédula y
código. El propio middleware lo declara temporal, hasta que se defina un mecanismo de máquina a máquina.

Las respuestas salen de `ApiResponse`: `{ "success": true, "message": …, "data": {…} }` o
`{ "success": false, "message": …, "errors": { "error_code": …, … } }`. El texto de `message` cambia; el bot ramifica
por `errors.error_code`. Los requests del canal heredan de `SupportBotRequest`, que convierte un error de validación en
un 422 JSON con `error_code: VALIDATION_FAILED` más el detalle por campo, mande o no `Accept: application/json` (sin
eso, un `FormRequest` normal redirige al home). Los demás errores, que no pasan por esa clase, siguen dependiendo de
`Accept` para salir como JSON.

## La sesión: el número, los estados y los 15 minutos

Cada conversación es una fila de `support_bot_sessions` (`SupportBotSession`), y todas las rutas reciben el número
de WhatsApp en `wa`: como query en los `GET` (con el `+` codificado, `%2B`) y en el cuerpo en los `POST`.

- **La llave es el número en E.164.** `SessionService::canonicalWaId` quita el prefijo `whatsapp:` y pasa el resto por
  `PhoneService::toE164`, así que `whatsapp:+573001234567`, `+573001234567` y `3001234567` caen en la misma sesión.
  Sin `+` se asume el indicativo `+57`: un `573001234567` sin `+` se lee como `+57 573001234567` y no encuentra a
  nadie. A la persona se la busca aparte (`ClientLookupService::findByWhatsApp`): el número pasado a nacional
  (`toNational`) contra `users.cell_phone`, sólo perfil de cliente (`user_profile_id = 1`) y descartando los
  registros a medio hacer (`first_name = 'TEMPORAL USER'`).
- **Cinco estados, en un enum de PHP** (`AuthorizationState`): `anonymous → identified → otp_sent → otp_verified`, y
  `expired`. De `otp_sent` se vuelve a `identified` al agotar los intentos; de `identified` se puede volver a
  `otp_sent` (reenviar el código). De `otp_verified` sólo se sale a `expired`: una sesión que ya probó identidad no
  baja de privilegio. Sólo `otp_verified` permite escribir. Cada transición se valida con la fila bloqueada
  (`lockForUpdate`); una que el grafo no permite sale como 409 `INVALID_STATE` con el `state` de origen.
- **Tres intentos de código** (`MAX_OTP_ATTEMPTS`), contados en la columna `otp_attempts` y no en memoria del bot. Al
  tercer error la sesión vuelve a `identified` y hay que pedir un código nuevo.
- **Quince minutos** (`TTL_MINUTES`): `expires_at` se fija al abrir la sesión y se renueva al verificar el código. Las
  consultas y los cambios no la renuevan: corre desde la verificación, no desde la última llamada. Una sesión vencida no
  se reabre; `openOrResume` cierra las viejas del número y abre otra en `anonymous`.
- **Una sesión es de un actor** (`actor_type`: `client` o `advisor`). `ChannelController::sesionVerificada`, la
  guarda de todas las rutas que exigen identidad, responde 409 `SESSION_NOT_FOUND` (no hay sesión viva),
  `NOT_VERIFIED` (con su `state`) o `WRONG_ACTOR` (la sesión es del otro recorrido).

## Autogestión: identificarse

El número desde el que escribe es el primer factor, la cédula el segundo y el código por SMS el tercero.

- **`GET self/by-phone?wa=`** no abre sesión: devuelve `user_id`, `document_number` enmascarado y `first_name`. Si el
  número no es de un cliente, 404 `CLIENT_NOT_FOUND`, con el mismo cuerpo exista o no el número.
- **`POST self/otp`** pide `wa` y `document` (texto, hasta 32). La cédula tiene que coincidir con la del cliente de ese
  número; si no, el mismo 404 `CLIENT_NOT_FOUND` que si el número no existiera, para que no sirva de oráculo. Si la
  sesión de ese número ya está en `otp_verified`, contesta 200 con `already_verified: true` y los créditos operables, sin
  mandar otro código. Si no, emite un código de 6 dígitos por SMS al `cell_phone` del cliente (`ChannelOtpService::emit`,
  sobre el `OtpService` del onboarding) y responde `state`, `sent_to` enmascarado, `expires_in_minutes` y
  `attempts_allowed`. Si el proveedor falla, 502 `OTP_SEND_FAILED` y la sesión queda lista para reintentar.
- **`POST self/otp/verify`** pide `wa` y `code`, que se valida como 4 a 8 dígitos antes de tocar el OTP (un formato malo
  no gasta un intento). Responde 409 `SESSION_NOT_FOUND` o `NO_OTP_PENDING` (la sesión no está en `otp_sent`); un
  código errado da 422 `OTP_INVALID` con `attempts_left`, y el último, 422 `OTP_ATTEMPTS_EXCEEDED`. Si acierta, la
  sesión pasa a `otp_verified` y devuelve `user_id`, `expires_in_minutes` y los créditos operables.

El `otp_id` de la validación se guarda en `context` de la sesión y **nunca sale en una respuesta**: es la prueba de que
el dueño autorizó, y la leen sólo los endpoints que escriben. Los números de la lista de bypass de QA validan sin
proveedor ([`otp-source-and-bypass`](../otp-source-and-bypass/rules.md)); según `ChannelOtpService::verify`, ese camino
puede dejar el `otp_id` en null.

## Los créditos operables

`operable_credits` (en `self/otp` ya verificado y en `self/otp/verify`) sale de
`ClientLookupService::operableRequestsForClient`: las solicitudes de la persona que tienen una fila viva en
`creditop_x_requests_history` (`status` 1 u 8, el mismo criterio de `getActiveByUserRequest`) y cuya entidad es
CreditopX (`lenders.response_type = 2`, `RT_CREDITOP_X`): sólo en esas Creditop lleva el crédito. Van de la más nueva
a la más vieja y como máximo 4 (`MAX_OPERABLES`, marcado como provisional en el código); `operable_truncated: true`
avisa que había más, para que el bot no esconda uno.

Cada fila trae datos, no texto armado (`describir`): `user_request_id`, `merchant` (el nombre del comercio de la
solicitud, `null` si no tiene), `lender`, y de la fila viva más nueva `next_payment_date`, `installment_value` e
`installment_number`; `fee_number` sale de la solicitud. No hay una ruta que liste comercios: el comercio es un campo
del crédito. El `user_request_id` que usan las rutas de crédito sale de esta lista.

## Consultar y cambiar un crédito

Las cinco rutas `credits/{user_request_id}/*` pasan por `CreditController::creditoDeLaSesion`: sesión de cliente
verificada; la solicitud tiene que ser de esa persona (si no, 404 `CREDIT_NOT_FOUND`, no 403, porque los ids son
consecutivos) y su entidad tiene que ser CreditopX (si no, 422 `CREDIT_NOT_SERVICED_BY_US`). Que un id no esté en
`operable_credits` no basta para frenarlo: se vuelve a comprobar en cada llamada.

- **`GET can-change`** contesta siempre 200: `can_change` (la regla general de `validateCanChange`),
  `can_change_payment_date` y `can_change_fee_number` (las reglas de cada cambio, las mismas que usan las opciones y la
  escritura), `reason` (el código) y `message`. Un crédito puede tener `can_change: true` y no admitir uno de los dos.
- **`GET payment-date-options`** responde 422 con el código de `canChangePaymentDate` si no se puede; si se puede,
  `current_payment_date` y `options`: las dos próximas fechas de `getNextPaymentCycles`, entre los días 5, 16 y 28
  (`CutoffCalendar::allowedPaymentDays`, mensual), contadas desde la fecha del crédito o desde hoy en Bogotá, la más
  tarde. Cada opción es `{ value: AAAA-MM-DD, label: «28 de enero de 2026», is_current: false }`.
- **`GET fee-number-options`** responde 422 con el código de `canChangeFeeNumber`, o `options` y `has_options`. Las
  opciones son las de `simulatePossibleFees`: los plazos de la línea de crédito de la entidad mayores que la cuota en
  curso y, si la categoría del cliente tiene `max_fee_number`, hasta ese tope; cada una con `fee_number`, `fee_value`,
  `total_amount`, `is_available` e `is_current`. El plazo actual viene en la lista con `is_current: true`. La lista
  puede venir vacía con el crédito habilitado (la categoría descarta todos los plazos): la fecha se puede cambiar igual.
- **`POST change-payment-date`** pide `wa` y `selected_payment_date` (`Y-m-d`, de hoy en adelante), que tiene que ser
  una de las fechas ofrecidas hoy (`isOfferedPaymentDate`; si no, 422 `PAYMENT_DATE_NOT_OFFERED`). Devuelve `old_date`,
  `new_date`, `history_id` y `user_id`.
- **`POST change-fee-number`** pide `wa` y `selected_fee.fee_number`. El `fee_value` que venga se ignora: el controller
  busca la opción en las que él mismo calcula y, si no está o no está disponible, responde 422 `FEE_NOT_AVAILABLE`.
  Elegir el plazo actual da 422 `SAME_FEE_NUMBER`. Devuelve `old_fee_number`, `new_fee_number`, `new_fee_value` y
  `history_id`.

Las dos escrituras toman el `otp_id` de la sesión (409 `OTP_NOT_VERIFIED` si la sesión no tiene uno) y lo pasan a
`CreditChangeService`, que vuelve a validar con las filas bloqueadas, clona la fila del historial con el cambio, apaga
la anterior y anota en `creditop_x_changes_log` el tipo de cambio con ese `otp_id` (la app móvil escribe 0). Un rechazo
del servicio (`CreditChangeNotAllowed`) sale como 422 con su código real. Como la ventana de 6 meses cuenta cualquier
fila de ese log, después de un cambio el crédito queda sin cambios de fecha NI de plazo: `RECENT_CHANGE_EXISTS`.

## Los motivos de rechazo

Son los `error_code` de `CreditChangeValidationService` y `CreditChangeService`; en `can-change` salen como `reason`
con 200, y en las opciones y las escrituras como 422.

| código | cuándo |
|---|---|
| `USER_REQUEST_NOT_FOUND` | no existe la solicitud |
| `EXTERNALLY_SERVICED` | la entidad lleva el crédito afuera (`externally_serviced`) |
| `NO_ACTIVE_CREDIT` | no hay fila activa en el historial |
| `HAS_PENDING_PAYMENT` | el pago mínimo pendiente es mayor que 0. Su mensaje habla de «plazo» también cuando se pide la fecha |
| `FROZEN_INSTALLMENTS` | el crédito todavía no empezó a amortizar (cuotas congeladas) |
| `RECENT_CHANGE_EXISTS` | hubo un cambio de fecha o de plazo en los últimos 6 meses, contados en hora de Bogotá |
| `BIWEEKLY_CHANGES_NOT_ALLOWED` | corte quincenal: ni fecha ni plazo |
| `WEEKLY_CUTOFF_FIXED_PAYMENT_DATE` | corte semanal: la fecha es fija (sólo bloquea la fecha) |
| `REVOLVING_NOT_SUPPORTED` | utilización de cupo rotativo |
| `PAYMENT_DATE_SELECTION_DISABLED` | la entidad tiene `allow_payment_date_selection` en 0 (sólo bloquea la fecha) |
| `PAYMENT_DATE_NOT_OFFERED` · `SAME_FEE_NUMBER` | al escribir: la fecha no es de las ofrecidas · el plazo es el actual |
| `INCONSISTENT_CREDIT_HISTORY` | al escribir: hay más de una fila activa, o la activa no es la más nueva |

Gestionar, en legacy-application, cambia la fecha con sus propias reglas, que difieren en el tope de plazo por
categoría y en `allow_payment_date_selection`:
[`creditopx-portfolio-servicing#cambio-de-fecha-de-pago`](../creditopx-portfolio-servicing/rules.md).

## El recorrido del asesor

Acá el número desde el que escribe no prueba nada, así que el código va al celular del perfil del asesor.

- **`POST advisor/otp`** pide `wa` y el `document` del asesor: un usuario que no es cliente y tiene al menos un comercio
  (`findAdvisorByDocument`; si no, 404 `ADVISOR_NOT_FOUND`). Sin celular en el perfil, 409 `ADVISOR_WITHOUT_PHONE`.
  `POST advisor/otp/verify` funciona como el del cliente, con sesión `advisor`.
- **`GET clients?wa=&document=`** encuentra al cliente sólo si tiene una solicitud en un comercio del asesor
  (`allied_id` más `multiple_allieds`; el vínculo está en `user_requests.allied_id`, no en el usuario), con sus datos
  enmascarados y los créditos operables de esos comercios. Un cliente de otro comercio responde igual que uno
  inexistente.
- **`POST change-requests`** lo llama el asesor: `document` del cliente, `field` (lista cerrada:
  `cell_phone`, `next_payment_date`, `fee_number`), `new_value` validado según el campo, y `user_request_id` cuando el
  campo es del crédito. No escribe nada del cliente: crea la solicitud en `pendiente_autorizacion`. Después el CLIENTE,
  con su propia sesión verificada, la autoriza (`PATCH {id}/authorize`), la confirma (`POST {id}/confirm`, donde se
  aplica: el contacto en `users`, las condiciones por `CreditChangeService`) o la rechaza (`PATCH {id}/reject`). Los
  estados son `pendiente_autorizacion`, `autorizada`, `aplicada`, `rechazada` y `bloqueada`; un salto que no se permite
  es 409 `INVALID_REQUEST_STATE`. La confirmación usa el `otp_id` de la sesión del cliente: no hay un segundo código
  (el `POST {id}/otp` se sacó porque una sesión `otp_verified` no puede volver a `otp_sent`).
