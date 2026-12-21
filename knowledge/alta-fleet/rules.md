# Alta Fleet: firma, aprobación manual y calendario

Alta Fleet (slug `alta-fleet`) es la entidad de renting de motos de Alta Financiera: alquiler con opción de compra,
pago semanal, aprobación manual de cada solicitud y pagaré en Deceval. Este tema explica cómo está configurada su
firma en `legacy-backend`, cómo la toca la aprobación manual de `legacy-application` y qué calendario de pagos le
aplica, y lo contrasta con lo que pide el PRD de Confluence. Lo que siembran las migraciones es el punto de partida:
qué filas siguen activas en un ambiente es dato de la base. La calculadora y los planes de renting/RTO están en
[renting-plans](knowledge:renting-plans); cómo se elige el builder y el motor de cada documento, en
[los documentos de firma](knowledge:signing-document-generation#los-datos-un-payload-builder-por-entidad-igual-para-los-dos-motores);
el renting de Motai, del que Alta heredó filas al clonarse, en [motai-renting](knowledge:motai-renting).

**Lo documental.** El PRD vigente es «Correcciones y Actualizaciones en el PRD de Alta Fleet - Versión 2.0»
(Confluence, id 652902401, v1 del 2026-08-20), que reemplaza al «ALTA FLEET» original (id 576389130, v7 del
2026-07-11). Lo que sólo dicen esas páginas se marca como tal; los números `RF-xx` son los de la v2.

## La entidad: un slug para todos los ambientes

La entidad se llamaba `altax` en dev y qa y `alta-fleet` en producción. La migración
`2026_10_26_120000_normalize_alta_fleet_lender_slug` renombra la de dev/qa a `alta-fleet` y se detiene si encuentra
más de una entidad con esos dos slugs (renombrar a ciegas mandaría otra entidad al catálogo de Alta). No resuelve por
nombre porque `lenders.name` también difiere entre ambientes. Su cabecera explica la consecuencia: las dos migraciones
anteriores que buscaban `altax` (el pagaré por Deceval y la primera siembra de Netco) no hicieron nada en producción,
donde el catálogo se cargó a mano; por eso la configuración de firma la vuelve a sembrar la migración siguiente,
ya por `alta-fleet`.

El payload de sus documentos tampoco depende del slug: `CatalogDocumentPayloadResolver::BUILDERS_BY_TEMPLATE_PREFIX`
manda toda plantilla `creditopxpdf.lenders.alta.` a `AltaPayloadBuilder`. El docblock de `AltaPayloadBuilder` dice que
sus plantillas son del pdf-mapper y no Blade, pero la migración de firma siembra las nueve filas con
`generator = 'blade'` y las plantillas existen en `resources/views/creditopxpdf/lenders/alta/`: el motor lo decide la
fila, no el comentario.

Medido en producción el 2026-12-21 (`bin/pg sql`, sólo lectura): `product = rto`, `cutoff_type_id = 4`,
`promissory_type_id = 2`, `lender_requirements.manual_approval = 1`, `netco_lender_settings.enabled = 0` y diez filas
activas en `lender_signing_documents`. Es evidencia de ese día y de ese ambiente, no regla.

## La firma: nueve documentos y el pagaré por Deceval

`2026_10_26_120100_align_alta_fleet_signing_configuration` deja el catálogo de firma de Alta
(`lender_signing_documents`) desde una sola lista (`documents()`), en este orden: solicitud de persona natural,
autorización de tratamiento de datos, contrato de usufructo, `anexo-1-mantenimientos` (mantenimientos preventivos del
vehículo, que la migración agrega donde falte), declaración de uso productivo, fianza Novafianza, anexo 02 del FNG,
seguro de vida Colsanitas y `plan-de-pagos`. Las nueve filas van con plantilla `creditopxpdf.lenders.alta.*`,
`generator = 'blade'`, `signature_type = 'netco'`, `requires_cosigner = false`, `is_required` y `status` en 1, y `sort`
de 1 a 9 sin empates (antes el anexo y el contrato compartían `sort = 11` y el orden dependía de MySQL). El
`plan-de-pagos` pasó de `otp` a `netco` por decisión de producto del 2026-10-26.

El pagaré es una décima fila, `promissory_note`, **sin plantilla ni motor** y con `signature_type = 'deceval'`: así el
catálogo usa el servicio de pagaré de siempre y el pagaré se desmaterializa en Deceval porque la entidad tiene
`lenders.promissory_type_id = 2` (`promissory_types`: 1 `ownership`, 2 `deceval`). Ese valor lo puso la migración
`2026_10_01_120000_add_deceval_promissory_note_to_altax_signing_documents`, que buscaba `altax`; la de octubre no lo
escribe, lo da por hecho. Cómo se manda un pagaré a Deceval: [el pagaré](knowledge:deceval-promissory-note).

**No hay rama de codeudor.** La migración borra las filas de Alta con `requires_cosigner = true` (su única categoría de
usuario no pide codeudor, y SigningV1 no tiene variante con codeudor) y las sueltas que quedaron del clon del Rent to
Own (`payment_schedule`, `lease_agreement`). Si una solicitud de Alta exigiera codeudor, no tendría catálogo para esa
rama.

El plan de pagos lo arma `AltaPayloadBuilder` con la misma corrida de la calculadora que los `calc_*` del contrato:
`weeks` cuotas iguales de `payment`, la primera en `selected_payment_date` y cada siguiente con
`CutoffCalendar::nextPaymentDate` según el corte de la entidad (el 4 si la entidad no trae corte). Sin fecha elegida
—una previsualización antes de ese paso— el plan sale sin filas. No es el plan genérico de Creditop, que amortiza con
tasa.

## Netco queda configurado pero apagado

La misma migración siembra el juego de Netco desde la misma lista, para que no se desalinee con el catálogo
(`CheckNetcoLenderConfigService` exige que coincidan plantilla, título, tipo de firma y orden):

- `netco_lender_documents`: los nueve documentos Blade. El pagaré no va: el enum de esa tabla sólo admite `netco` y
  `otp`, y el chequeo excluye `deceval` de la comparación.
- `netco_lender_settings`: la crea **siempre con `enabled = 0`**, y sólo si no existe. Deja en `NULL` la dirección,
  el departamento y la ciudad del certificado porque faltan de parte de Alta; con esos campos vacíos
  `NetcoLenderSetupLoader::load()` se niega a firmar.
- No carga `netco_lender_credentials` (llevan secretos): van por `signing:netco-set-credentials`.

`NetcoLenderConfigRepository::isEnabledForLender` sólo da verdadero con la fila de settings en `enabled = 1` **y** una
fila de credenciales. Mientras no se cumplan las dos, la firma configurable no aplica y Alta firma por su catálogo, con
OTP (el orden en que se elige el juego de documentos está en
[la firma en casa](knowledge:origination-paths#la-firma-en-casa-que-documentos-se-muestran-y-se-firman)). El
`signature_type = 'netco'` del catálogo no enruta nada por sí solo: la migración lo dice y por eso no cambia el
comportamiento. Prender Netco es un `UPDATE` de `enabled` más las credenciales y los datos del certificado, no un
despliegue. Su `down()` sólo borra el juego de Netco si sigue apagado y nunca revierte el catálogo.

## La aprobación manual: el link de 3 horas y la edad de 30 días

Alta exige aprobación manual (`lender_requirements.manual_approval`). El mecanismo es el de cualquier entidad que la
pide: [quién decide y dónde](knowledge:client-profiling#la-aprobacion-manual) y
[el link que vence](knowledge:user-request-lifecycle#links-que-vencen-continuacion-y-aprobacion-manual). Lo que importa
para contrastar con el PRD, en `ManualApprovalService` (`legacy-application`):

- `DEFAULT_LINK_TTL_MINUTES = 180` y `DEFAULT_LINK_MAX_REQUEST_AGE_DAYS = 30`, que se pueden pisar con
  `manual_approval_ttl_minutes` y `manual_approval_max_request_age_days` en el setting `link_expiration_config`.
- Los 30 días **no vencen la solicitud**. `isTooOldForLink` mide desde `user_requests.created_at` y sólo decide si se
  manda el WhatsApp: al aprobar una solicitud más vieja, la decisión se guarda igual («Pendiente de formalización») y
  `approve` devuelve `LINK_SKIPPED_TOO_OLD` sin enviar nada; el reenvío desde el admin aplica la misma edad.
- La decisión sólo puede ser aprobar o rechazar (`StoreRequest`: `decision` en aprobar/rechazar y `comment` opcional,
  hasta 1000 caracteres). Rechazar pasa a Negada y avisa por WhatsApp.

En ninguno de los dos monolitos encontré un comando que venza o depure solicitudes por antigüedad (busqué los
comandos de consola que calculan fechas hacia atrás y tocan el estado: sólo están los recordatorios de cobro). Una
solicitud de Alta puede quedar en «Pendiente aprobación manual» indefinidamente.

## El calendario: martes con corte el lunes

Los dos `CutoffCalendar` (`legacy-backend` `Modules/Loans/App/Support` y `legacy-application` `app/Helpers`) conocen
sólo dos cortes semanales: el 3 (pago viernes, corte miércoles) y el 4 (`WEEKLY_TUESDAY`: pago martes, corte el lunes
anterior). No hay un corte que pague los lunes. La primera fecha la da `CutoffCalendar::firstWeeklyPaymentDate`, con
el corte a por lo menos `WEEKLY_MIN_DAYS_TO_FIRST_CUTOFF = 1` día: con el 4, originando un domingo se paga el martes
siguiente (2 días) y originando un lunes, el martes de la otra semana (8 días). Al cliente se le ofrece esa única
fecha (`CreditopXRequestHistoryService::getNextWeeklyPaymentDates`). El detalle de los dos cortes está en
[corte semanal](knowledge:weekly-collection-reminders#los-dos-cortes-semanales); con el corte 4, el comando semanal de
recordatorios no toma a la entidad ([quién envía cada recordatorio](knowledge:weekly-collection-reminders#quien-envia-cada-recordatorio)).

Qué corte tiene Alta es configuración de la entidad (`lenders.cutoff_type_id`), no lo siembra ninguna migración. El
builder del plan de pagos supone el 4 si viene vacío.

## El PRD frente a main

Lo que el PRD v2 pide y lo que `main` hace, punto por punto (lo del PRD es documental):

- **Firma (RF-35, RF-36).** Pagaré por Deceval y el resto por Netco: la configuración lo refleja, pero Netco nace
  apagado (sección anterior), así que hasta prenderlo el resto se firma con el OTP del catálogo. No verifiqué el OTP
  de 6 dígitos de RF-37.
- **Sin codeudor (§3.2).** Coincide: no hay rama de codeudor en el catálogo.
- **La solicitud no expira (RF-24).** Coincide con el estado: nada la vence. Pero el PRD no prevé que una aprobada
  después de 30 días de creada se quede sin link de WhatsApp (RF-30): el código la aprueba y no le escribe.
- **Link de 3 horas (RF-31).** Coincide con el valor por defecto.
- **Aprobar, rechazar con justificación obligatoria o cancelar (RF-28).** El admin sólo aprueba o rechaza, y el
  comentario es opcional.
- **Pagos todos los lunes con 5 días de mínimo (RF-43).** No existe en el código: el semanal paga viernes o martes, y
  el mínimo es de un día hasta el corte (de 2 a 8 días hasta el primer pago con el corte 4).
- **Tecfinanzas y Mango (RF-48 a RF-52).** Crear el cliente en el CRM de Alta, el contrato en su core, el informe de
  colocación de respaldo y la conciliación no aparecen en ningún repo de `main`: buscar `tecfinanzas` o `mango` como
  palabra en los clones sólo-main no devuelve nada.

La v1 («ALTA FLEET», reemplazada) describía además un plan con doble vista (cuotas semanales de 225.000 pesos para el
cliente y dos créditos mensuales en el core); la v2 lo corrige a semanal en las dos vistas y aclara que esa cifra era
un ejemplo.
