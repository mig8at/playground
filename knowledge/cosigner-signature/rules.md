# Firma y cierre del codeudor

Describe backend modular y wizard de `main`, sin acreditar despliegue. El codeudor tiene recorrido propio, no depende de `data.signer_role` en el OTP del titular.

## Contexto del codeudor y token

`ResolveCosignerToken` prioriza `X-Cosigner-Token` sobre input `token`. Sin credencial pasa sin contexto; ignora token de otra solicitud en ruta/payload antes de validar estado/TTL. Para la propia deriva actor, solicitud y `cosigner_id`; distingue desconocido, terminal, vencido y estado ilegible. `RequireCosignerToken` exige contexto (401 sin actor); `/cosigner/signature` usa ese guard estricto sin id en ruta. El wizard toma query o sesión, filtrando esta última por solicitud sólo si recibe su id.

## Recorrido propio de firma

El wizard usa `/api/v1/user-request/cosigner/signature` para contexto, monto, documentos y OTP. La action `cosigner/signature/otp` exige token y dirige a `cosigner/signature/success` por `signed`: el caso de uso toma `result.success` y distingue código inválido, vencido y límite de intentos. La pantalla afirma formalización sin consultar autorización; renderizarla acredita esa bifurcación, no estado del crédito.

## Entrada del titular y política de codeudor

Ante `no_validation_required`, confirmación consulta `available-quota/extended`: ese tipo sólo descarta identidad pendiente. El resolver traduce `next_step:cosigner`, `first_payment_date`, `rejected` y `manual_approval` a sus pantallas. Si falla, confirmación conserva el destino histórico de fecha de pago; ese fallback no acredita política aprobada.

En backend, sin política type 2 el cupo extendido devuelve aprobado, categoría nula y `type_policy_configured:false`. `withNextStep` toma el requisito sólo de esa categoría: nula conduce a `first_payment_date`. `CosignerRequirementService` vuelve a type 1 si falta type 2 y reevalúa al titular con id de solicitud. Al autorizar exige codeudor validado si la categoría lo pide, pero sólo cuando la entidad tiene catálogo para esa rama de política; si falta, lanza una excepción con código 409 que `disburse` captura como genérica y responde 500. Las decisiones pueden discrepar. Los estados validados incluyen `approved`, ambas esperas de firma y `formalized`; una invitación activa no basta. Describe la discrepancia de `main`, sin dar por integrada una corrección local.

## Firma del titular y espera

El titular sigue `verify-otp` y luego `authorize`, salvo IMEI. El controller de OTP devuelve `otp_id`, solicitud, estado y `next_step`, sin `signer_role`; el resolver de rol conserva fallback `applicant` para analítica. La redirección lee `authorizeResult.data.user_request.deferred_for_cosigner === true` para esperar al codeudor o ir a aprobado. Backend responde success al diferir porque registró la firma del titular, aunque no cierre autorización. Leer sólo success o buscar el booleano en otro nivel pierde esa diferencia.

## Firma registrada y autorización de la solicitud

La verificación propia exige usuario vinculado y `waiting_cosigner_signature`. Valida OTP con AuthV1, registra evidencia y cambia el codeudor a `formalized`: su token queda terminal. Después intenta `CosignerSignatureCloser`, que requiere catálogo del rol, re-renderiza documentos con plantilla y reanuda autorización diferida. Sin catálogo devuelve `closed:false` y el servicio considera el estado posterior configurado. Un error capturado al reanudar devuelve autorización nula.

URV27000 incluye `userRequestAuthorized` según esa autorización. El schema del wizard sólo declara estado del codeudor y contador de documentos firmados; el caso de uso dirige a éxito por `result.success` sin exigir aquel booleano. Firma, render y autorización requieren comprobaciones separadas: éxito visual no certifica 11. Estos archivos no garantizan recuperación automática ni operación de catálogo, correo o proveedor.

## Catálogo y evidencia de documentos

Antes de diferir, `authorize` corre sus compuertas en este orden: el OTP validado (`resolveValidatedOtp`, 422 si falta), `OfferStillStandsGuard::assertOfferStillStands` (409 `OfferChangedException` si el cliente ya llegó al tope `max_credits_per_client_month` de la entidad, o si sin cuota inicial elegida el resolver pide ahora más cuota inicial que en la foto de la oferta), `assertApplicantMaySign` (sólo si la rama tiene catálogo) y, en rotativo, `enforceRevolvingPaymentDate` y `enforceRevolvingTerm` (422 si el plazo acorta el de las utilizaciones anteriores). Pasadas esas, con un codeudor activo sin formalizar `authorize` difiere: `CosignerSignatureGateService` lo pasa de `approved` o `waiting_applicant_signature` a `waiting_cosigner_signature` y la respuesta lleva `deferred_for_cosigner:true`. Lo demás depende de `hasCatalogForPolicy`: filas con `status = 1` en `lender_signing_documents` para la rama `requires_cosigner` que da la categoría del titular. Con catálogo numera, pasa la solicitud a «Pendiente firma codeudor» y genera los documentos del titular en una transacción. Sin catálogo (la categoría exige codeudor y no hay filas activas con `requires_cosigner = 1`, o la lectura falla) no numera ni genera: devuelve `status_id:null` y `documents:[]`, `disburse` responde HTTP 200 con success y la solicitud sigue en el estado que dejó `verify-otp` («Autorizado pendiente desembolso», resuelto por nombre). En ese caso tampoco corre `assertApplicantMaySign`: sin codeudor activo se autoriza a 11 aunque la categoría lo exija. Si el codeudor firma y la rama sigue sin filas suyas, el cierre devuelve `closed:false`, `userRequestAuthorized` sale falso y la solicitud sólo se mueve si `COSIGNER_SIGNATURE_CLOSE_USER_REQUEST_STATUS_ID` está configurado.

`lender_signing_documents` elige política por `requires_cosigner` y firmantes por `signed_by_applicant`/`signed_by_cosigner`; la columna histórica `signer_role` no decide ese filtro. Documentos prefiere catálogo y vuelve a configuración del módulo si no hay filas para el rol. Lee URLs de `user_request_signing_documents`, priorizando codeudor y última fila del rol; consulta Netco sólo si ese mapa está vacío. Puede omitir tipos sin PDF y devolver lista parcial: HTTP 200 no acredita el juego completo.

`signedDocuments` cuenta filas del codeudor en `cosigner_signed_documents` para tipos de `userrequestv1.cosigner.signature.documents`, sin exigir URL. No certifica cantidad de PDF del catálogo. El cierre escribe archivos finales en `user_request_signing_documents`, registra la llave OTP del codeudor y actualiza al titular a la misma URL sin cambiar su llave. Ambas firmas se comprueban cruzando filas con contenido descargado. Plan de pagos y documentos sólo del titular no requieren render de dos firmas.

## Respuesta del proveedor de OTP

AuthV1 decide por HTTP: 200 acepta sin exigir `payload.success:true`; 429 limita intentos; otro estado con `error:expired` indica vencimiento; el resto rechaza. UserRequestV1 traduce a URV27000, URV27008, URV27007 y URV27006. Un proveedor de prueba que siempre devuelve 200 no permite comprobar códigos incorrectos. Excepción: si la fila del OTP quedó con `qa_bypass` (el envío lo saltó el bypass de QA) y el ambiente no es producción, AuthV1 no llama al proveedor y compara el código ingresado contra el guardado cifrado en la fila; ahí un código incorrecto sí se rechaza.

## Estado del saga y sincronización de la espera

`merchant-api` separa API y worker: `cmd/http-server` conecta HTTP, MySQL, cliente Temporal y la base Postgres propia
del módulo `onboarding` (`onboarding_postgres.*`, con ping al arrancar: sin ella el API no levanta); `cmd/worker`
ejecuta workflows/actividades. El saga de crédito/codeudor (`credit.WorkerModule`) no usa MySQL, pero el worker ya no
es "sin MySQL" por construcción: también carga `merchant.WorkerModule`, cuyo refresco depende de `legacy_mysql`, `cache`
y `google_maps`; si esa config falta el worker arranca igual y no registra ese refresco. Necesitan servidor, namespace
y task queue coincidentes. Levantar sólo HTTP no ejecuta el saga. La Query exige `HOLDER` o `COSIGNER`, con esas
mayúsculas.

`RegisterCosignerService` crea la aplicación, persiste el marcador `merchant_api_workflow` en
`user_request_additional_information` tras HTTP 2xx y registra al codeudor. Sin 2xx no marca ni registra. El marcador
usa `corporate_user_id` obligatorio; fallar al guardarlo no deshace la creación. `hasStarted` comprueba su existencia,
no salud del saga: perderlo omite el reporte del titular. Resolver un token válido reporta inicio en cada consulta;
evaluar cupo reporta validación si hay `has_quota`. Transporte o HTTP no exitoso se registran sin invalidar el
resultado local. Un inicio repetido fuera de turno puede recibir 409; el comentario de idempotencia no acredita
aceptación en cualquier estado.

La espera usa el actor `HOLDER`: `COMPLETED` dirige a aprobado y `EXPIRED` a cancelado; sin `statusUrl` no hace polling
legado. El wizard proxya estado y autorización del canal por `MERCHANT_API_URL`, conservando snapshot/HTTP; PHP usa
`MERCHANT_API_HOST`. Deben apuntar al ambiente comprobado.

Escucha `state.changed` en `private-credit.{id}.{actor}`; Echo recibe nombre sin `private-` y evento con punto inicial.
Se suscribe antes de leer y acepta snapshots válidos con `seq` mayor al máximo compartido entre actores. Lee al montar,
confirmar suscripción, reconectar, recuperar red y volver a primer plano. Sin Echo quedan lectura inicial y
disparadores del navegador, sin timer para recuperar indefinidamente errores. HTTP y socket se comprueban por separado.

Workflow v1 coordina validación, firma del titular y segunda firma mediante Updates con validador y Query. Soketi puede
fallar sin detenerlo. La Query no consulta autorización MySQL. El titular reporta sólo con marcador; el codeudor
después de intentar cerrar, aunque `userRequestAuthorized` sea falso. Los errores de reporte no alteran el éxito de
firma. `COMPLETED` acredita ambas firmas recibidas, sin certificar autorización, PDF ni desembolso. Las decisiones del
workflow no demuestran que los reportes llegaron al servidor.

## Confirmación del titular y estado persistido

El GET de validación devuelve `data.user_request.status_id` en `pending_validation` y `already_authorized`; éste exige exactamente el estado 11, así que «Autorizado pendiente desembolso» (IMEI y el intermedio de `verify-otp`) sale como `pending_validation`. Saga, success, número y token terminal no sustituyen estado.

En `main`, `PromissoryNoteValidationUserRequestSchema` descarta `status_id`. El loader de `loan-approved` confirma con cualquier respuesta exitosa: enlace directo o `COMPLETED` pueden mostrar desembolso pendiente. Ante error no retorna recuperación y el componente queda vacío. Corrección y mediciones de rama viven en la tarea.

Confirmar exige estado persistido. Volver a consultarlo es lectura, sin OTP ni cierre: mostrar espera evita una afirmación falsa, sin reparar autorización ni acreditar recuperación automática.

## Reanudar autorización y efectos posteriores

En `main`, `resumeDeferredAuthorization` reutiliza número y documentos del cierre. Exige solicitud (404) y número (409);
la carga antes de su transacción sin bloquear la fila ni comprobar estado pendiente/11, y no vuelve a correr las
compuertas de `authorize` (oferta, codeudor, fecha y plazo del rotativo). Recalcula montos, persiste estado, registra
transición, crea el primer histórico, registra la cuota inicial si se cobró en tienda y, con
`CANCEL_OTHER_LOANS_RESPONSE_TYPE`, cancela los otros créditos del cliente, todo en la misma transacción
(`LoanAuthorizationService.php:345-371`): si el histórico lanza, la reanudación hace rollback y relanza. Conservar
número no vuelve idempotente toda la operación.

El histórico sí tiene guarda, condicionada a cadena viva: `createFirstRegister` devuelve la creación existente sólo si
`liveCreationFor` ve cadena viva (`hasLiveChain`: filas con status 1 u 8) y `getInitialRegisterByUserRequest`
(`movement_type:CREACIÓN`, excluye status 5, ordena por id) halla la raíz (`CreditopXRequestHistoryService.php:376`).
Una creación vieja sin cadena viva (crédito anulado y reciclado) no corta: se crea otra. Esa primera guarda va sin
bloqueo. En un cupo rotativo (`response_type` 3), legacy-backend bloquea la cabecera (`getRevolvingCreditForUpdate`) y
después las utilizaciones activas por `user_request_id` (`lockRevolvingUtilizations`), repite la guarda con el cupo
bloqueado y, si la cabecera o las utilizaciones cambiaron desde la foto de lectura de la transacción, corta con 409 sin
escribir; si `approved_limit − used_limit` ya no cubre el `final_amount`, 422 (`assertRevolvingLimitCovers`)
(`CreditopXRequestHistoryService.php:398-413`). En `legacy-application` la guarda es más amplia y sin bloqueo:
`createFirstRegister` devuelve cualquier creación con status distinto de 5, sin mirar la cadena
(`Admin/CreditopXRequestHistoryController.php:1129`, `CreditopXRequestHistory::scopeLiveCreation`), así que el mismo
crédito reciclado reutiliza la creación vieja allá y no en legacy-backend; en rotativo bloquea cabecera y utilizaciones
pero no repite la guarda bajo el bloqueo. En legacy-backend, con `response_type` 2, sin categoría vigente del usuario
lanza 422 antes de crear; con ella, reserva el monto en el cupo mensual de la categoría
(`CreditopXRequestHistoryService`). Con `response_type` 4 (`DelegatedOriginationLenders::RESPONSE_TYPE`) y categorías
configuradas (`hasCategories`), también consulta la categoría vigente para reservar su cupo mensual, pero si no hay
categoría vigente no corta con 422 y sólo registra un `Log::warning` (la preaprobación ya decidió); las entidades del
riel sin categorías no pasan por esta reserva. En `legacy-application`, sin perfil sólo deja un `Log::warning` y no
reserva cupo; la reserva va después de crear y para cualquier entidad con categorías
(`Admin/CreditopXRequestHistoryController`). Fuera del rotativo esa guarda no evita repetir transición o efectos de
autorización ni serializa autorizaciones concurrentes; en el rotativo de legacy-backend serializa las escrituras sobre
el mismo cupo, pero tampoco cubre la transición ni los demás efectos.

Radicación, avisos, voucher y limpieza suceden tras commit, con errores propios: fallar no revierte autorización. Se
distingue pendiente con ambas firmas, autorizado y entrega fallida; repetir OTP o consultar saga no los repara. Sin
acreditar recuperación automática ni comando integrado: propuestas locales quedan en la tarea hasta `main`.
