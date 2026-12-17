---
id: 156
title: "Meddipay: el aviso de aprobación se pierde cuando el cliente volvió a elegir"
stage: work
created: "2026-12-17T10:00:00-05:00"
knowledge: [lender-integrations, user-request-lifecycle]
jira: []
jira_title: "Meddipay: registrar la aprobación aunque el cliente haya vuelto a elegir la entidad"
ramas: legacy-application:meddipay-webhook-replaced-order
---

## Pendientes

- [x] Cambiar el aviso de Meddipay en legacy-application para que, si no encuentra la orden, la busque en el historial
  de órdenes de las solicitudes del cliente del aviso (commit 9eaf20906 en la rama).
- [x] Pruebas automáticas del controlador: `tests/Feature/MeddipayWebhookTest.php`, 8 de 8 (4 fallan sin el arreglo).
- [x] Prueba en local contra el servidor real: los cinco avisos dan lo esperado (ver «Cómo se comprueba»).
- [x] Goldfish y PR a `develop` (legacy-application no tiene rama `qa`): [#450](pr:legacy-application#450).
- [x] Revisión y merge de [#450](pr:legacy-application#450) a `develop` (aprobado por Joel, mergeado por Miguel el 2026-12-17).
- [ ] Hotfix a producción: [#451](pr:legacy-application#451), los mismos dos commits sobre `main`. Depende de: Vivi — confirmar que es urgente; si lo es, se aprueba y se mergea a `main`.
- [ ] Probar en dev con el PR mergeado a `develop`: un aviso con una orden reemplazada. Depende de: Miguel — el OK para
  escribir en la base compartida.
- [x] Hablar con Joel (grupo #meddipay del chat): revisó el #450 y lo aprobó.
- [ ] Arreglo de fondo para Meddipay y Prami, con Joel (plan en «El arreglo de fondo»). Se sabe que terminó cuando los
  dos webhooks viven en legacy-backend y leen de la tabla de órdenes. Depende de: Joel — si el gateway puede mandar la
  misma ruta a legacy-backend o cada entidad tiene que cambiar su URL.
- [ ] Welli (F-257) en una tarea aparte, con producto: qué hacer con los créditos que nacen en el listado y nadie eligió.
- [ ] Preguntarle a Meddipay: cuántas veces reintenta el aviso, si una orden vieja sigue viva cuando el cliente pide otra y si hay API para consultar una orden. Depende de: Joel o Miguel — mandar la pregunta.
- [ ] Fase 2, aparte: Welli (F-257), cuando producto diga si Creditop debe registrar esos créditos.

## Objetivo

Que una aprobación de Meddipay llegue a la solicitud de Creditop aunque el cliente haya vuelto al listado y la
solicitud ya tenga guardada otra orden de Meddipay. Hoy esa aprobación se pierde: la solicitud queda en 3
«Seleccionó entidad», el comercio no recibe aviso y Meddipay ya desembolsó (F-256, caso 356 de #tech-ops).

## Dónde se toca

- `app/Http/Controllers/Api/MeddipayController.php` de legacy-application: es el único receptor del aviso de Meddipay
  (`routes/api.php`, `meddipay/webhook`); legacy-backend no tiene la ruta.
- El historial ya existe: cada registro (`app/Actions/Lenders/Meddipay.php`, en los dos monolitos) crea una fila en
  `user_request_additional_information` con `type_data` `MEDDIPAY_<condición>` y el `order_id` en `data_json`, también
  la de la orden que después se reemplaza. Medido en prod el 2026-12-17: 662918, 631017 y 601698 tienen las dos órdenes.

## Cómo se ataca

Si el aviso no encuentra la orden en `lender_transactions`:

1. Busca la orden en `user_request_additional_information` (`MEDDIPAY_%`) de solicitudes cuyo cliente tenga la cédula
   del aviso (`customer.identification.number`) y que tengan transacción de Meddipay. Si el aviso no trae cédula, o no
   coincide, no ata nada.
2. Si la encuentra y el aviso es `Aprobado`, lo aplica sobre esa transacción como hoy y le deja guardada la orden del
   aviso (la que de verdad se completó en Meddipay).
3. Si el aviso es `Rechazado` o `No_Completado`, no toca la solicitud: el cliente puede seguir con la orden vigente.
   Contesta 200 y deja un log.
4. Si la solicitud ya está autorizada (11), no la toca: contesta 200 para que Meddipay no reintente y deja un log
   «posible crédito doble» con las dos órdenes.
5. Si no la encuentra, falla igual que hoy (404).

⚠ En prod las 3.069 filas `MEDDIPAY_` guardan `data_json` como texto JSON dentro de JSON (el registro le pasa un
texto ya codificado al cast `collection`). La orden se lee de la columna cruda y se abre dos veces.

## Lo que se evaluó y NO se eligió

- **Buscar la orden con `JSON_EXTRACT` en SQL**: no sirve con el JSON doble, y el filtro por cédula ya deja pocas filas.
- **Dejar de reemplazar la orden en el registro** (una fila por orden, como Welli): cambia el registro en los dos
  monolitos y lo que lee `order_id` en otros lados; el arreglo en el aviso alcanza y es más chico.
- **Aplicar también rechazos de órdenes viejas**: pisaría una orden vigente que el cliente puede estar terminando.

## Specs

- S1 · aviso `Aprobado` con la orden vigente: igual que hoy, la solicitud pasa a 11.
- S2 · aviso `Aprobado` con una orden anterior de la misma solicitud (caso 356): 200, la solicitud pasa a 11 y la
  transacción queda con la orden del aviso.
- S3 · aviso con una orden que no está en ningún lado: error como hoy, la solicitud sin cambios.
- S4 · aviso con una orden anterior pero la cédula de otro cliente: error, la solicitud sin cambios.
- S5 · aviso `Aprobado` con una orden anterior y la solicitud ya en 11: 200, la solicitud sin cambios y un log de
  posible crédito doble.
- S6 · aviso `Rechazado` con una orden anterior: 200, la solicitud y su orden vigente sin cambios.
- S7 · aviso con una orden anterior y sin cédula: error, la solicitud sin cambios.

## El arreglo de fondo (acordado con Joel el 2026-12-17)

La raíz es la misma en las tres entidades que avisan por webhook: la orden nace en pre-approvals-service cuando arma el
listado (Prami: un `identifier` nuevo en cada `evaluate`; Meddipay: el `order_id` de su respuesta; Welli: `run_risk`),
y Creditop sólo la guarda si el cliente elige la entidad, en una fila por solicitud. En Prami casi todo lo perdido son
órdenes del listado que nadie eligió: de 309 clientes con avisos perdidos, sólo 11 tuvieron alguna vez una
transacción de Prami, y ninguna quedó en 3.

1. **Tabla de órdenes en legacy-backend**: `lender_id`, `order_id` único, `user_request_id`, si el cliente la eligió y
   el último estado. Sin cédula: sale de la solicitud. La llena backend donde ya tiene la orden en la mano:
   `PreApprovedLenderService` en el listado y `UserRequestService` al elegir. No sirve el MS como registro: sus
   `lender-attempts` sólo guardan aprobaciones de CreditopX, sin `order_id`, y Dynamo tiene filas desde el 2026-11-24.
2. **Los webhooks de Meddipay y Prami en `Modules/LenderWebhooksV1`** de legacy-backend (el de Brilla, que nació del de
   Meddipay sin sus defectos), leyendo de la tabla. Las reglas:
   - con la solicitud abierta, aplica;
   - con la solicitud cerrada, deja log;
   - un rechazo o un no completado de una orden no elegida sólo se guarda;
   - una aprobación de una orden no elegida alerta;
   - la cédula del aviso se compara con la de la solicitud.

   El contrato de error del #123 de Joel (CORE-525, en conflicto desde el 2026-09-05) se lleva ahí, en vez de rebasarlo.
3. **Pasar el tráfico** a backend y retirar los controladores de legacy-application, que se va a depreciar.
4. **Llenar la tabla con las órdenes viejas** (el historial `MEDDIPAY_%`) y conciliar con operaciones los casos abiertos.

## Lo que NO entra

- Prami: usa el mismo reemplazo de orden, pero desde octubre sólo perdió rechazos y procesos sin terminar (F-256).
- Welli: otra causa y otra decisión (F-257). Joel lo sacó también del arreglo de fondo: va aparte, con producto.
- Arreglar a mano las solicitudes abiertas: es con Meddipay y operaciones.

## Cómo se comprueba

- Pruebas: `php artisan test tests/Feature/MeddipayWebhookTest.php` en legacy-application (usa `RefreshDatabase`
  contra el schema `testing` local; la guarda de `tests/CreatesApplication.php` frena otro host).
- En local, con legacy-application en `api.localhost:8000` y el token de Meddipay del harness (`harness/.meddipay-token`,
  `harness/pkg/entity-webhook.ts`): una solicitud con dos filas `MEDDIPAY_%` y la transacción con la segunda orden, y
  los avisos por `curl`. El armado y los cinco avisos quedaron en la pila (bloque del 2026-12-17).

## Referencias

- F-256 y F-257 en `knowledge/traps/traps.md`.
- Hilo del caso 356 en #tech-ops (2026-12-16).
- Resumen para producto: https://claude.ai/artifact/DXhw9QPHPkeg1hGynfNf2e

## Tarea (publicable)

## En una línea

Registrar en Creditop la aprobación de Meddipay aunque el cliente haya vuelto a elegir la entidad antes de terminar.

## Por qué

Si el cliente vuelve al listado y elige Meddipay otra vez, Creditop guarda la orden nueva, pero el cliente puede
terminar en Meddipay la anterior. Meddipay aprueba y desembolsa, y en Creditop la solicitud queda en «Seleccionó
entidad» sin aviso al comercio. Pasó 17 veces entre el 6 de octubre y el 15 de diciembre.

## Qué cambia

Cuando Meddipay avisa con una orden que la solicitud ya no tiene, Creditop la busca entre las órdenes anteriores del
mismo cliente y aplica el resultado a esa solicitud.

## Alcance

Sólo el aviso de Meddipay. No cambia cómo se elige la entidad ni el aviso de otras entidades.

## Dónde probar

dev (la rama `develop` de la aplicación vieja), que comparte la base con qa.

## Cómo validar

1. Una solicitud que eligió Meddipay dos veces: tiene dos órdenes y la solicitud guarda la segunda.
2. Mandar el aviso de Meddipay «Aprobado» con la primera orden y la cédula del cliente: la solicitud pasa a autorizada.
3. Mandar un aviso con una orden que no existe, o con la cédula de otra persona: ninguna solicitud cambia.

## Criterios de aceptación

- Una aprobación con una orden anterior de la solicitud deja la solicitud autorizada y avisa al comercio.
- Una orden que no es de ese cliente no cambia ninguna solicitud.
- Si la solicitud ya estaba cerrada, no se cambia y queda registrado como posible crédito doble.
