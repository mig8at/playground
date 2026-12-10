---
id: 145
title: "OnVacation"
stage: work
created: "2026-12-01T15:30:00-05:00"
knowledge: []
ramas: [legacy-backend:onvacation-own-line, legacy-backend:onvacation-signing-otp-qa, legacy-backend:onvacation-whatsapp-line, legacy-backend:onvacation-self-management, legacy-backend:onvacation-signing-otp]
chat: [duncan]
jira: []
jira_title: ""
---

# OnVacation

Los mensajes de WhatsApp de OnVacation (comercio Elite Vacances) en su propio número de Twilio: la cuenta **Grupo
Alianza** (+57 312 777 2989), con OnVacation como su grupo interno. Se modelaron sobre los de Sonría y Pullman, como lo
pidieron Oscar y Santi, con nombres genéricos (`{grupo}_{mensaje}`) para reusarlos en otros comercios. Sin Jira por ahora
(decisión de Miguel, 2026-12-01: en Jira están moviendo los estados de las tareas y no los controlamos).

## Pendientes

- [x] Crear en Grupo Alianza el OTP y su complemento; termina cuando Meta los apruebe — `onvacation_otp` (AUTHENTICATION) y `onvacation_otp_complement` (UTILITY), aprobados.
- [x] Crear el «sigue en tu celular» con botón; termina cuando haya una versión aprobada — `onvacation_continue_on_mobile_v3`, aprobado como MARKETING (los dos anteriores, rechazados).
- [x] Esperar la respuesta de Meta a los tres de cartera; termina cuando Eco los muestre aprobados — `onvacation_disbursement_voucher`, `onvacation_payment_voucher` y `onvacation_payment_date_change`, aprobados como UTILITY el mismo 2026-12-01.
- [ ] Conectar los mensajes de OnVacation a su número; termina cuando un envío del flujo de OnVacation salga por Grupo Alianza en qa y en producción. Ya está: lo de Twilio (token en el Llavero, Messaging Service `MG5816492f…`) y el cambio de código en legacy-backend, en el PR [#2176](https://github.com/Creditop-SAS/legacy-backend/pull/2176) contra qa (rama `feature/onvacation-whatsapp-line-qa`; el de main, #2175, se cerró), que pide `<base>_onvacation`; en local ya salió un cambio de fecha real por la línea. En la tabla de dev ya están las filas `<base>_onvacation` y el complemento en Grupo Alianza (2026-12-02). Falta: la revisión y el merge del PR, cargar las filas `<base>_onvacation` en producción (con `artifacts/load-onvacation-whatsapp-rows.sh`, que corre Oscar porque Miguel sólo tiene `ReadOnlyAccess`) y pasar `elite_vacations_otp_complement` a Grupo Alianza en producción el día que se active.
  Depende de: Oscar y Santi — si se conecta y quién da de alta las filas en producción.
- [ ] Pasar a Grupo Alianza el aviso de entidad elegida (`lenders_message_self_management`); termina cuando, en qa, al elegir On Vacation el cliente reciba ese aviso desde +57 312 777 2989. Pide: una plantilla nueva en Grupo Alianza con el enlace en un botón (borrador en Eco, revisado por Miguel, después a Meta), el cambio en `sendSelfManagement` (otro PR a qa) y la fila `lenders_message_self_management_onvacation` en dev y en el JSON de producción.
- [ ] Campañas de OnVacation (MARKETING, como las de Pullman); termina cuando haya imagen y oferta para armarlas.
  Depende de: Elite Vacances — la imagen y la oferta.

## Objetivo

Que OnVacation tenga en su número los templates que usaría en el flujo de crédito y en cartera, aprobados por Meta, y que
se vea claro qué falta para que el backend los mande por ahí.

## Dónde se toca

- **Twilio**, cuenta Grupo Alianza: los templates. Se crean y se mandan a Meta con `bin/pg twilio create|submit --account alianza`.
- **Eco** (`wa-templates/`): las specs en `wa-templates/specs/alianza/`, los grupos en `wa-templates/groups.json`, el
  catálogo de mensajes del flujo en `wa-templates/FLOW_TEMPLATES.md` y cómo escribirlos para que Meta los apruebe en
  `wa-templates/TEMPLATE_GUIDE.md`.
- **Cómo sale un WhatsApp**: legacy-backend pide un nombre (`<base>_<sufijo>`) al messaging-service, que busca la fila
  (nombre, país) en DynamoDB y manda con la cuenta y el número de esa fila. El OTP lo arma el otp-service
  (`whatsapp_auth_otp_<sufijo>`). El detalle con archivos y líneas: `wa-templates/FLOW_TEMPLATES.md`.

## Cómo se ataca

1. Un template por mensaje del flujo, con el nombre genérico y el prefijo del grupo.
2. Primero como borrador local en Eco (la spec con su vista previa), se revisa con Miguel, y recién ahí se crea en Twilio
   y se manda a Meta: un template mandado no se puede volver a mandar, y su nombre no se reusa por 30 días si se borra.
3. Conectarlos al backend es otro paso, fuera de Twilio (las filas del messaging-service).

## Lo que se evaluó y NO se eligió

- **Separar el nombre con guiones** (`onvacation_continue-on-mobile`) para agrupar mejor: Meta sólo acepta `[a-z0-9_]`.
- **Un hash por template** como nombre, con un mapa aparte: se descartó por legibilidad; quedó un grupo por entidad y la
  versión `_v2`, `_v3` cuando hay que rehacer uno.
- **El «sigue en tu celular» como texto con el enlace en el cuerpo**: lo rechazaron dos veces; quedó con el enlace en un
  botón, y aun así Meta lo aprobó como MARKETING (para Meta, «continuá tu solicitud» es retargeting).
- **`terms_copy` para OnVacation**: hoy no sale, porque la entidad 179 no está en la lista de entidades con documentos legales.

## Lo que NO entra

- Cambiar el backend o la tabla del messaging-service (eso es el pendiente de conectarlos, con su propio dueño).
- Los recordatorios de cobro: no se agendan solos para OnVacation.

## Cómo se comprueba — y el MATERIAL para volver a hacerlo

- Estado de cada template: Eco (`make wa-templates`), grupo Grupo Alianza → onvacation; o `bin/pg twilio templates --account alianza`.
- Crear y mandar: `bin/pg twilio create --account alianza --file wa-templates/specs/alianza/<nombre>.json --apply`, y
  `bin/pg twilio submit --account alianza --sid HX… --category UTILITY --apply`. Sin `--apply` sólo muestra.

- messaging-service en local, con las filas de OnVacation: la receta en `wa-templates/FLOW_TEMPLATES.md` §«Probarlo en local».

## Referencias

- `wa-templates/CLAUDE.md` (la tabla de los templates de OnVacation, con sus SID y estados)
- `wa-templates/FLOW_TEMPLATES.md` · `wa-templates/TEMPLATE_GUIDE.md`
- Tarea anterior del comercio: `onvacation-campo-acepta-politica-de` (CORE-309, archivada)
