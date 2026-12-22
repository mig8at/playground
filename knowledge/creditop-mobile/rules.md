# Creditop Mobile: la app del cliente final

Creditop Mobile es la app Flutter (iOS, Android y web) para el **consumidor final**, no para el
comercio ni el asesor. Le muestra al cliente dónde tiene cupo, le da un código para comprar en un
comercio aliado, le deja ver y pagar sus créditos, y vende «Salud Financiera», un diagnóstico de su
buró con versión gratuita y premium. La rama de producción del repo es `main-pro` (su `main` está
parado); `main-dev` integra. Este tema describe la app en `main-pro` y lo que valida el backend de
cada llamada; no cubre el diseño interno de la app.

## Con qué servicios habla

La app no tiene backend propio: llama por el API Gateway (`v2.api.creditop.com` en producción,
`api.dev.creditop.com` en dev) a legacy-backend (`/legacy-api/…`), y bajo `/customers/…` a
merchant-api, pre-approvals-service, self-manager-api, financial-health-service y
entitlement-service. identity-service no va bajo `/customers`: se llama en la raíz del gateway
(`/api/v1/identity/…`, `dependency_injection.dart`), igual que las rutas push. Pagar es nativo: la app pide a legacy-backend, bajo
`/legacy-api/loans/customer`, la información de pago y la intención de cada crédito de consumo o cupo
(`…/consumer|revolving/credits/{id}/payment-info` y `payment-intent`), abre el checkout de Wompi en el
navegador del teléfono y, a la vuelta (`/payments/return/{reference}`), consulta el estado y el
comprobante por la referencia (`…/payments/{reference}` y `…/receipt`). Ya no hay portal web de pagos;
`aliados.creditop.com` sólo queda como dominio al que la tienda virtual le deja pedir la cámara.

La app además sincroniza el token de notificaciones del dispositivo con `/v1/devices/push-tokens`
(`POST` para registrar, `PATCH /{device_id}` cuando FCM rota el token, `DELETE /{device_id}` para la
baja): registra al iniciar sesión, al arrancar, al conceder el permiso y al volver a primer plano, da
de baja al salir, y antes de eliminar la cuenta revoca el registro y borra el token FCM local (sin que
un fallo de esa revocación impida borrar la cuenta). La sesión de un usuario temporal no registra
push hasta completar el registro.

El API Gateway (dev y producción) ya enruta esas tres rutas a messaging-service con el `x-user-id` del
autorizador de clientes, y el `main` de messaging-service las implementa como alias de
`/api/v1/push/devices` (`internal/infra/handlers/push/module.go`), además del envío de mensajes y
correos y el de notificaciones push desde el admin (`/v1/backoffice/push/…`). El registro de
dispositivos responde error sólo si la base de push no está disponible; la app lo tolera (el
lifecycle no lanza, mide el resultado y reconcilia en el próximo disparador).

## Entrada: OTP por celular y registro (legacy o MobileOnboardingV1)

El cliente entra con su celular. La app intenta primero el inicio de sesión de Cognito (Custom Auth):
si el usuario existe, Cognito manda el OTP. Si no existe, decide el flag `ff_auth_cognito_signup` (de
sesión, apagado por defecto; el flavor mock no lo lee y siempre sigue el camino nuevo):

- **apagado**: delega en legacy-backend, `/legacy-api/onboarding/mobile/send-otp-code` y
  `validate-otp-code`. Recuerda qué proveedor mandó cada OTP para validarlo contra el mismo;
- **prendido**: lo crea en Cognito con `signUp` (el PreSignUp del pool lo autoconfirma) y entra con el
  OTP de Cognito; nunca deriva a legacy. La confirmación dispara el trigger PostConfirmation, que llama
  a `POST /api/v1/mobile-onboarding/users/confirm-sign-up` de `MobileOnboardingV1` (no la llama la
  app): enlaza el `sub` al usuario de ese país y número o crea uno temporal.

En legacy-backend, `send-otp-code` y `validate-otp-code` llevan el middleware `otp.number.limit`
(`LimitOtpByPhoneNumber`, con los modos `send` y `verify`), que limita los intentos por número de celular.

Al validar el OTP en el camino legacy (`validateOtpCodeOrchestor`, también con el usuario de prueba), si ya existe un
`users` con ese celular, legacy refresca sus centrales de identidad (Ágil Data, Mareigua y TusDatos) con
`RefreshIdentityBurosService`, de forma síncrona y sin cambiar lo que responde el login: sólo compra de nuevo si ninguna
tiene una fila vigente (30 días), exige documento real (un temporal sale con `RKV212007`) y nunca consulta Experian. Los
códigos `RKV212000`, `RKV212005`, `RKV212006` y `RKV212007` sólo se registran; cualquier otro se registra como advertencia y
el login sigue.

La sesión del login legacy la entrega identity-service (`createAndAutenticateUser`): si la cuenta tiene contraseña o un
bloqueo vigente, `validate-otp-code` responde `MOBA2010` (401) en vez de la sesión.

En el camino legacy, al validar, `MOBA2009` (409) no es un error: significa que el usuario tiene que
registrarse. Si en ese caso existe una fila de `users` con ese celular, `validate-otp-code` deja un «register grant»
(`grantRegister`): una clave en caché `CTOP_LO_MOBA3_REGISTER_GRANT::{users.id}::{cell_phone}` que
vale 15 minutos (`REGISTER_SESSION_CODE_WINDOW_MINUTES`). Su valor es `{expires_at, corrections_left}`, con
`corrections_left` inicial en `REGISTER_GRANT_CORRECTIONS` (3); un grant guardado como `true` por una versión anterior
cuenta como uno nuevo. Un OTP validado por otro flujo no la reemplaza.
El registro (`register-user`) pide documento (cédula o cédula de extranjería), nombres,
apellidos, correo, fecha de expedición, ingreso, situación laboral y estrato, y legacy:

- busca la fila de `users` por el celular (sin fila, `MOBA3002`). Considera que el celular ya existe en Cognito si esa
  fila tiene `cognito_id` (no consulta el pool). Salvo para el usuario de prueba (`mock_rules`), antes de cualquier otra
  consulta exige el grant: sin él responde siempre `MOBA3014` (409), sin etapa ni modo `shadow`. Si el celular ya existía,
  pasa por `attemptWithRegisterGrant` (abajo) sin trabajo propio, o sea que consume el grant, y sólo autentica y devuelve
  `MOBA3001`, sin los controles de documento, correo ni identidad; si identity-service rechaza la cuenta (contraseña o
  bloqueo vigente) responde `MOBA3011` (401) sin sesión. Al enlazar el `cognito_id` publica el evento «cognito linked»
  (best effort);
- si no, rechaza documento o correo ya asociados a otro usuario (`MOBA3004`, `MOBA3005`), salvo que los tenga la misma
  fila temporal que se está registrando;
- hace el alta con `attemptWithRegisterGrant` (el usuario de prueba la salta: sin lock ni grant), bajo un lock por usuario
  (`CTOP_LO_MOBA3_REGISTER_LOCK::{users.id}`, vence a los 300 s; la llamada espera hasta 12 s y, si no lo obtiene,
  responde `MOBA3014`). Con el lock toma un intento del grant (`chargeRegisterGrant`): relee la fila y, si cambió desde
  que la leyó (celular, `cognito_id`, nombres, correo, documento o la decisión de temporal), o si no hay grant o venció,
  responde `MOBA3014`; si no, resta una corrección y, en el último intento, borra el grant. Dentro del intento corren la
  creación de la solicitud y el guardado de datos del temporal, así que de dos llamadas con el mismo grant sólo una
  registra: la segunda espera el lock y ya no encuentra el grant. Al terminar: si registró, borra el grant; si el rechazo
  es de identidad (`MOBA3006`–`MOBA3010`) y el grant no venció, lo deja con las correcciones que le queden (hasta 3
  reintentos con el mismo código); con cualquier otro rechazo o excepción lo borra y hace falta un código nuevo. Salvo al
  registrar, sólo borra si el grant sigue siendo el que esta llamada cobró, de modo que uno más nuevo de
  `validate-otp-code` sobrevive. Los rechazos de validación anteriores al lock (`MOBA3004`, `MOBA3005`, el comercio por
  defecto) no tocan el grant;
- a un usuario temporal le guarda los datos personales (y lo marca `users.mobile_created` en cuanto quedan escritos), y
  el rechazo de esa validación de nombres, apellidos, documento o fecha de expedición vuelve como `MOBA3006`–`MOBA3010`;
- crea una solicitud contra el comercio por defecto de la app, que sale del setting
  `mobile_onboarding_settings.default_credit_rules.commerce_id`;
- consulta Experian si `experian_rules.get_data` está prendido en ese mismo setting;
- entrega la sesión por identity-service; si no sale con 200 devuelve esa respuesta, y si sale marca
  `users.mobile_created`.

El mismo setting trae un usuario de prueba (`mock_rules`, si `enable` está en `true`) con teléfono y
OTP fijos. Borrar la cuenta (`delete-user`, `deleteUserOrchestrator`) exige que `active_credit_status_ids`
sea una lista no vacía de enteros positivos (`MOBA4004` si no), que `x-user-id` sea único, numérico y
coincida con el usuario resuelto y que `x-cognito-identity-id`, si llega, coincida con su `cognito_id`
(`MOBA4005` o `MOBA4002`). Se niega con `MOBA4003` si el usuario tiene una solicitud en los estados de
`active_credit_status_ids`, ya no está activo, no tiene perfil cliente (`CUSTOMER_PROFILE_ID`), no tiene
`cognito_id` o comparte ese `cognito_id` con otra fila activa; el rechazo (`refuseDelete`) lleva `data.reason` con el
motivo (`DeleteUserRefusalReason`: crédito activo, usuario inactivo, no cliente, sin enlace al pool o enlace compartido), y
el crédito activo se evalúa antes que el usuario inactivo. Luego borra el usuario de Cognito (si ya
no existe por `UserNotFoundException`, continúa para completar reintentos), vuelve a verificar créditos
activos (`MOBA4004`, con `data.reason` de crédito activo, si apareció uno) y delega la baja lógica de la fila en
`UsersV1\DisableUserService` (exige `USV21000`, si no `MOBA4004`).

Con el flag, tras el OTP de Cognito la app acepta los términos
(`/legacy-api/v1/mobile-onboarding/terms-and-conditions/accept`, sin esperar la respuesta) y consulta
`users/is-temporal`: un temporal va al registro, que manda los mismos datos (`clientData`) a
`users/update-info` (códigos `MOV16xxx`); si la consulta falla, la app descarta la sesión recién
creada. `update-info` sólo escribe sobre un usuario creado por el canal móvil
(`users.mobile_created`, `MOV16007` si no) cuyo onboarding no esté completo (`users.onboarding_completed`,
`MOV16014` si ya lo está) y cuyo celular coincide con el del `x-user-id` (`MOV16005`); no exige que sea
temporal. Rechaza documento o correo de otro usuario (`MOV16006`, `MOV16003`), abre una solicitud contra el
comercio por defecto del mismo setting, guarda los datos antes de consultar las centrales (un rechazo de
identidad, `MOV16008`–`MOV16013`, deja lo escrito) y, si una central valida la identidad, marca
`users.onboarding_completed`; cada llamada cuenta contra un tope de intentos por hora
(`mobile_onboarding_update_info_max_attempts_per_hour`, `MOV16015`). Borrar la cuenta va por
`DELETE users` (`MOV14xxx`): se niega si el usuario está inactivo (`MOV14004`) o tiene una solicitud en los
estados configurados (`MOV14006`); si no, borra la cuenta del pool y da de baja lógica la fila de `users`.

Sin el flag, el OTP de Cognito también pregunta `is-temporal` (con tope de tiempo y fallando abierto),
para mandar al registro a quien quedó temporal con el flag prendido.

## Home: comercios, preaprobación y sin cupo

El home lista los comercios CreditopX de merchant-api con sus industrias como filtro. Cada comercio
trae sus opciones de financiación: `creditop_x` o un agregador (por ejemplo, el BNPL de Bancolombia).

El catálogo se pide con la ubicación aproximada de la persona (`lat` y `lng` redondeados a 2 decimales, siempre
juntos) sólo si el permiso del sistema ya está concedido: `MerchantsOverviewNotifier` lo lee sin pedirlo y usa la
última posición conocida reciente o una nueva con un límite duro de 5 segundos. Con coordenadas el backend puede
devolver menos comercios. Sin permiso, sin posición a tiempo o ante cualquier falla, sale sin coordenadas y esa
lista no se reemplaza después. Si merchant-api responde 400 `MER1004` (coordenadas inválidas o incompletas),
`HomeGatewayImpl` repite la llamada una vez sin ellas. Si la persona concede el permiso desde el pre-permiso del
home, `endLocationAsk` recarga el catálogo con las coordenadas detrás del esqueleto de carga.

La preaprobación se pregunta a pre-approvals-service (`POST /preapprovals/me/check`, con la clave del
producto, la entidad, el comercio y el monto opcional) y contesta `approved` (con o sin monto) o
`rejected`. CreditopX se consulta desde el home, por lotes de cuatro comercios a medida que se
desplaza la lista y de a un lote por vez; los agregadores, en el detalle del comercio, cuando el
cliente toca su tarjeta, con un monto fijo. Si un comercio no tiene CreditopX aprobado ni
agregadores, su detalle lleva a la pantalla de «sin cupo».

## Comprar en un comercio: canal y código

Los canales de compra **salen de las sedes** del comercio (`merchants/storefronts` de merchant-api),
según su `point_of_sale_type`, más la tienda online:

- **Tienda online**: sólo con `ff_online_store` prendido y una `merchant_url` del comercio que sea una
  URL web válida (se normaliza a `https`; `OnlineStore.offered`). Va primera y nunca es el único canal:
  con ella siempre hay que elegir. **No genera código**: la app pide un enlace tokenizado a legacy
  (`POST /legacy-api/v1/mobile/ecommerce/store-link` con `merchantId`, a lo sumo 5 s) y lo abre en el
  navegador externo; si el enlace falla o no abre, abre la `merchant_url`.
- **Venta asistida**: sedes `assisted_sale` o `both` con teléfono o WhatsApp válido. El cliente
  contacta a un vendedor.
- **Tienda física**: sedes `physical` o `both`, con mapa y orden por cercanía. También es el canal
  por defecto si no hay contactos, o si las sedes no cargaron (sólo código, más la tienda online si
  se ofrece).
- Si ninguna sede declara tipo, sus sedes con dirección o ubicación cuentan como tiendas. Si alguna
  declara tipo, las que no lo declaran se ignoran.

Con más de un canal, el cliente elige. En asistida o física la app pide el código a self-manager-api
(`POST /generate/code` con comercio, entidad y canal `assisted` o `physical`). self-manager-api
**no lee el canal**: su pedido sólo toma comercio y entidad, y el usuario sale del encabezado. El
código nuevo es de dos letras y cuatro dígitos; el servicio sigue aceptando los viejos de cuatro
dígitos, y la app muestra ambos. self-manager-api fija el vencimiento en el **último día del mes**
en que se generó, con fecha y comparación en UTC: lo da por vencido desde las 00:00 UTC del día
siguiente (19:00 en Colombia). La app, en cambio, lo muestra válido hasta el final de ese día en hora
de Colombia, cinco horas más. El cliente se lo da al comercio y
ahí se canjea (ver `client-code-redemption`). `store_type` del comercio ya no decide el
flujo, y la ruta de la tienda virtual en WebView (`virtualStore`) sigue registrada pero nada navega a
ella: la tienda online se abre fuera de la app.

## Mis créditos

El listado sale de legacy (`/legacy-api/loans/debt-summary?include=revolving`): deuda total,
créditos y capacidad de endeudamiento. El estado de cada crédito es «Al día», «Pagar» o «En mora»
(uno desconocido se muestra como «Pagar»), y el tipo es `consumer` o `revolving`. La capacidad se pinta
por porcentaje: más de 70 saludable, de 30 a 70 moderado, menos de 30 en riesgo.

Legacy (`DebtSummaryService`) lista los créditos de consumo CreditopX vivos
(`CreditopXUserRequestStatus::LIVE`: al día, en mora e Insolvencia) y, además, los suspendidos que el
cliente sí ve (`CLIENT_VISIBLE_SUSPENDED`: Fraude e Incapacidad; Fallecido no sale). Un suspendido va
con la etiqueta neutra (`clientLabel`, «En revisión» por defecto, configurable en
`creditop_x_states.client_label`), con `status.id` en `null` y con `payment_allowed` en `false`, y no
suma a la deuda total. Cada ítem trae `payment_allowed` (en el cupo, si tiene una utilización viva).
La app no lee ese campo del listado: Insolvencia y la etiqueta neutra caen en «Pagar» como cualquier
estado desconocido, y lo que frena el pago es el `payment_allowed` de la información de pago.

Ese porcentaje es la capacidad **disponible**: legacy calcula ingreso menos cuotas mensuales de
Datacrédito (con el ajuste CreditopX y sin la deuda de tarjetas que ignora) sobre el ingreso, entre 0 y 100. El comentario del DTO de la app que lo
llama «capacidad utilizada» (`DebtCapacityDto.percentage`) está mal; el color sí lo lee bien. Sin reporte de Datacrédito o sin salario,
legacy devuelve 0, y la app lo pinta en riesgo aunque no sea una deuda alta sino falta de datos.

De un crédito de consumo se puede consultar el resumen (se pide por `user_request_id`; `lender_id` sigue
yendo para que un backend viejo conteste) y los documentos, y pedir cambio de fecha de
pago o de número de cuotas (legacy dice primero si se puede). Del cupo rotativo se ven sus compras,
movimientos y documentos. El estado del **cupo** (`active`, `blocked`, `annulled`, `inactive`,
`data_inconsistent`; uno desconocido queda como tal) es
distinto del estado de la **deuda**: el cupo puede seguir bloqueado con la deuda al día, mientras
espera la reactivación diaria. Pagar abre la pantalla nativa «Realizar pago» (`/credits/:creditId/pay`
o `/credits/revolving/:revolvingCreditId/pay`), que arma la intención con legacy y sigue al checkout de
Wompi.

## Salud Financiera: gratuita y premium

financial-health-service arma el diagnóstico a partir del buró que trae legacy, y decide entre dos
documentos por el beneficio `financial_health.full` de entitlement-service:

- **con el beneficio**: el reporte completo (score, deuda, experiencia, hábitos, productos), del
  reporte B2C de Experian;
- **sin el beneficio**: el reducido (nombre y score), del Acierta clásico que legacy ya tiene.

Antes de leer, pide a legacy un refresco del buró, que legacy sólo hace para quien tiene el beneficio.
El documento se guarda en caché por cliente y la caché se lee antes que el beneficio: un cambio de
plan tarda hasta su vencimiento, salvo que se avise el cambio de suscripción.

Los consejos con IA se piden a financial-health-service, que proyecta los **dos últimos reportes de
Experian exitosos** del cliente y los manda por POST a un workflow de n8n
(`/webhook/financial-analysis`; la URL de ejemplo es `n8n.creditop.com`), que el propio código describe
como fuera de la infraestructura de la compañía. Es el único flujo del servicio que saca datos. La
versión gratuita tiene **una consulta entregada por mes calendario de Colombia** (configurable,
contada en `financial_tips_queries`); con cualquier plan activo en entitlement-service, regalo
incluido, no hay tope. Si la última consulta de Experian del cliente no fue exitosa, no arma consejos.

Premium se obtiene de dos maneras (`EntitlementSource`): la suscripción `creditop_premium` de
RevenueCat (mensual o anual), o como regalo por un crédito CreditopX originado con el código de la
app. La compra en la tienda no desbloquea nada por sí sola: lo confirma entitlement-service.

En entitlement-service, la suscripción es el plan `premium_subscription` (da `premium.access` y
`financial_health.full`) y el regalo es el plan `creditop_x` (sólo `financial_health.full`). El regalo
lo deciden **reglas versionadas** (`creditop_x_rule_versions`) que se publican desde el backoffice: la
regla original da 3 meses por la primera compra desde el lanzamiento, y las campañas pueden pedir
cantidad o monto de compras en una ventana. Para calificar, la compra debe estar Autorizada en legacy,
no anulada, con entidad (y del tipo de respuesta de entidad que la regla pida, si pide alguno) y con
un código de la app válido para esa compra; cada persona recibe el regalo
**una vez por regla**, y el periodo arranca en la fecha de autorización aunque el sondeo llegue tarde.
La migración siembra la regla original **apagada**: qué versión está prendida es dato del servicio, no
código. Un barrido propio revisa los regalos activos y revoca el de una compra que legacy muestra
anulada.

## Identidad con ADO: Salud financiera y originación

La verificación de identidad (selfie y documento por ambas caras, contra `identity-service`) tiene dos
orígenes en la app (`IdentityVerificationOrigin`): en Salud financiera (`financialHealth`) se exige
**sólo a premium** antes del diagnóstico completo y la versión gratuita entra sin verificarse; también
se usa como paso de la originación embebida (`originationRequest`, `/requests/:requestId/identity`,
detrás de `ff_embedded_origination`).

identity-service decide con una sola regla (`Policy.Eligibility`) tanto el estado de la cuenta como si deja
empezar un intento:

- un intento **aprobado con prueba de vida para el documento actual** (`VerifiedFor`) verifica a la persona sin
  ventana de tiempo; un cambio de documento es una persona nueva para el proveedor. Con
  `Policy.RevalidationEnabled` encendido, quien ya está verificado y lo pide puede abrir un intento nuevo para
  renovar la aprobación, sólo si ésta es manual o sin fecha, o tiene al menos `RevalidationMinAge` (si no, el
  inicio no abre intento y devuelve `revalidation_not_due`); apagado, a un verificado nunca se le vuelve a pedir;
- a una persona cuyo documento el servicio no sabe verificar (tipo no soportado o sin número) no se
  le pide verificación;
- tras un **rechazo terminal** (no reintentable) del mismo documento en el último intento, la cuenta queda
  «requiere verificación» con motivo `identity_rejected` y no se puede empezar otro intento (`refuses`). Se
  reabren siempre los rechazos `document_mismatch` y `previously_registered` (`Policy.reopens`), salvo que el
  intento haya quedado marcado para atención (`NeedsAttention`);
- staff puede registrar una aprobación de soporte (proveedor `manual`), que pasa por la misma regla.

En `ado.Decide`, los estados 1 y 7 de ADO son revisión manual (`provider_review`) y el 17 (la persona canceló en
el SDK) es un rechazo reintentable (`capture_rejected`). Un estado 2 del mismo documento pero sin prueba de vida
(`liveness_not_verified`) también es un rechazo reintentable: otra selfie lo arregla.

ADO responde «registrada previamente» (estado 14: documento y rostro ya enrolados) y identity-service lo cierra
como rechazo terminal no reintentable (`previously_registered`), pero ese rechazo no bloquea: la cuenta sigue en
«requiere verificación» sin motivo `identity_rejected` y el siguiente inicio busca a la persona en vez de repetir el
plan de captura (`registeredBefore`: el último intento del documento actual terminó en esa razón, sin
`NeedsAttention` y no era de sólo selfie). Si ese intento quedó marcado para atención, sí se refusa y sólo lo
destraba una aprobación de soporte.

Esa verificación sin documento (`verifyDecision`) no tiene foto de documento que comparar, así que la única prueba
es el veredicto propio de ADO. Un estado 2 aprueba sólo con la comparación facial confirmada
(`ComparationFacesAproved`). Un estado 14 con la transacción exitosa (`IsTransactionSuccessful`) también aprueba
(`registeredDecision`) y no pide esa bandera, porque ADO la responde falsa para el rostro del propio enrolado.
Ambos caminos exigen documento presente e igual al guardado, un veredicto propio de la verificación (no un
enrolamiento, ni transacción fallida, ni la transacción previa `PriorReference`) y sin medios sospechosos; si no
se cumple, el intento queda incierto y con `NeedsAttention` para soporte, con motivos `verification_*`
(`verification_document_missing`, `verification_document_mismatch`, `verification_unconfirmed`,
`verification_face_unconfirmed`, `verification_media_flagged`). Los estados 4 y 10 dan `verification_face_rejected`
y los 6, 8, 9, 11, 16 y 18 `verification_provider_rejected`, también a soporte. Un estado 14 sin transacción
exitosa no aprueba: si ADO nombra otro documento (`otherDocument`) queda incierto con
`verification_document_mismatch` y `NeedsAttention`; si no, es un rechazo reintentable (`capture_rejected`), porque
otra selfie puede lograrlo dentro del cupo diario.

En la máquina de estados de la app (`VerificationStep.from`), un estado resuelto manda sobre `next_action`,
pero el origen cambia cómo se interpreta un rechazo con `next_action: retry`: en `financialHealth` termina
como veredicto de rechazo (`Finished`), mientras que en `originationRequest` (`reopensOnRetryableRejection`,
regla 0c) no es definitivo y abre otro intento encadenado (`StartingOver` con `afterRejection: true` para
explicar el reintento), por ejemplo ante `capture_rejected`, `document_mismatch` o un intento vencido. Sólo
quedan fuera `rate_limited` (429 `IDS2007` por cupo diario, detectado por `isRefusedByAttemptLimit`) y
`provider_configuration`, que siguen terminando como rechazo.

## Campaña de cero interés y flags remotos

El tag «3 meses / 0% intereses» y el banner «¡Estrena en 3 cuotas sin intereses!» los decide un solo
feature flag de la app, `ff_zero_interest_campaign` (Firebase Remote Config): encendido por defecto,
los muestra en todos los comercios sin mirar comercio, entidad ni cupo. Es un flag **de sesión**: con
caché previa en el dispositivo, un cambio en la consola rige desde la próxima vez que se abre la app.
No es una lectura del backend de crédito: lo que sostiene la promesa del lado del crédito es el
subsidio de intereses Creditop para créditos de la app (ver `creditopx-portfolio-servicing`).

Los flags se leen de Remote Config del proyecto de cada flavor (dev y producción; el flavor mock usa
sus valores por defecto) y fallan abierto: sin red o con un valor inválido rige el valor por defecto.
En `FirebaseFeatureFlagsClient`, si el arranque encuentra al menos un valor remoto en caché fija la
foto de sesión de todos los flags no `realtime`; sin caché previa (instalación nueva o reinstalación),
cada flag de sesión se fija en su primera lectura (`evaluate`), de modo que los aún no leídos antes
del primer `refresh` toman en esa misma sesión el valor descargado. Si un `refresh` falla y en la
sesión todavía no hubo ninguna descarga exitosa, reintenta en segundo plano tras esperas progresivas
(`retryDelays`: 5, 15, 30, 60 y 120 s); las descargas esperan además a que termine la configuración
del arranque antes de ejecutarse. Los fallos de red, el `internal` de los plugins nativos y los
errores del servidor de Remote Config (`remote-config-server-error`) quedan sólo en el log
(`_staysInLog`); otros códigos (`forbidden`, `unknown`) dejan un non-fatal por sesión. Además de
la campaña hay dos de versión:

- `ff_min_app_version` (en vivo, un valor por plataforma): con la versión instalada por debajo, toda
  ruta, deep links incluidos, va a la pantalla de actualización obligatoria;
- `ff_recommended_app_version` (de sesión): por debajo, un aviso descartable una vez por sesión.

Vacíos no bloquean ni avisan, y el control de versión no se aplica en builds de debug ni mock salvo
que el build lo fuerce.

Y uno de autenticación, `ff_auth_cognito_signup` (de sesión, **apagado** por defecto): prendido, a quien
no existe en el User Pool la app lo crea en Cognito con `signUp` y usa las APIs de `MobileOnboardingV1`
(términos, `is-temporal`, `update-info`, `DELETE /users`); apagado, sigue el registro de siempre por
legacy (ver la entrada por OTP). Lo resuelve un solo provider (`authCognitoSignupEnabled`). El flavor
mock no lo lee: siempre corre el flujo nuevo.

Hay ocho más:

- `ff_ad_consent_prompt` (en vivo, **encendido** por defecto): el interruptor de la pantalla de
  consentimiento de medición publicitaria (Meta y Google), que sale en el registro y una vez a quien
  ya tenía cuenta, sólo si no hay una decisión guardada. Apagado no sale y, sin decisión, no se mandan
  señales de anuncios; el toggle de Perfil > Privacidad (`/profile/privacy`) no depende del flag;
- `ff_online_store` (de sesión, **apagado** por defecto): suma la tienda online a la selección de canal
  de compra (ver «Comprar en un comercio»); apagado, sólo venta asistida y tienda física;
- `ff_embedded_origination` (de sesión, **apagado** por defecto): habilita los pasos de una solicitud
  dentro de la app (`/requests/:requestId`). Apagado, sus rutas vuelven al inicio; fuera de mock usa
  el backend real. En producción lo decide el flag, sin seguro por entorno: se prende por persona con
  una condición sobre `user_id` en la consola, y un valor por defecto remoto encendido lo abre a todos
  (`embeddedOriginationEnabled`). Antes de prenderlo para alguien hay que confirmar que el backend de
  producción tenga las rutas de originación;
- `ff_flow_origination` (en vivo, **encendido** por defecto): kill switch de la originación embebida
  (`flowId: 'origination'`). Apagado, los pasos no se ofrecen en la app ni aparece la tarjeta del
  inicio, y la solicitud sigue en la web sin cambios en el backend;
- `ff_origination_exit_button` (de sesión, **apagado** por defecto): muestra la salida (`X`) en los
  pasos de la originación embebida (monto, fecha, plan, revisa y firma, formulario y error de carga)
  para ir al inicio y retomar desde la tarjeta; apagado, sin `X` y con el atrás de Android de siempre;
- `ff_origination_readjust` (de sesión, **apagado** por defecto): permite volver a ajustar el plazo
  desde la firma y la fecha de pago desde el plan o la firma donde la entidad deja elegirla; apagado,
  el flujo sólo avanza;
- `ff_posthog_enabled` (de sesión, **apagado** por defecto): kill switch de PostHog en producción
  (mismos eventos, pantallas e identidad que GA4 al proyecto Mobile App). Apagado (también sin red ni
  caché) no inicializa el SDK ni envía eventos; en dev envía siempre y en mock nunca. Lo resuelve
  `posthogEnabledProvider` una vez por arranque;
- `ff_subscription_promo_code` (de sesión, JSON `{}` por defecto): código de descuento de la
  suscripción para el paywall de Salud financiera. Vacío no aplica código; la tienda decide quién
  tiene derecho y `ends_at` corta el código en la app.

La app también trae el mecanismo para apagar un flujo entero (`ff_flow_<flujo>`, `realtime: true`,
`default: true`). Por defecto manda sus rutas a «no disponible» (`/flow-unavailable`), salvo que el
`FlowKillSwitch` declare `fallbackLocation` y `exceptPrefixes` para dejar abierta la pantalla de
destino. En `main-pro`, `appFlowKillSwitches` declara un flujo: `origination` (`ff_flow_origination`),
que cubre `/requests/:requestId` excepto `/requests/:requestId/outcome/:outcome`; cuando está
apagado, `originationWebFallbackLocation` redirige al desenlace `continue_on_web` («Continúa tu
solicitud en la web», sin llamar al backend y con «Volver al inicio»), y sólo cae a «no disponible»
si falta el id o el path tiene un escape inválido.
