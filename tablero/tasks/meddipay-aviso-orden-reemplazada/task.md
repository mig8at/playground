---
id: 156
title: "Meddipay y Prami: registro de órdenes y webhooks en backend"
stage: evaluation
created: "2026-12-17T10:00:00-05:00"
knowledge: [lender-integrations, user-request-lifecycle]
jira: []
jira_title: "Meddipay y Prami: registrar cada orden y recibir sus avisos en el backend nuevo"
chat: ['#meddipay', joel]
---

## Pendientes

- [ ] Pedirles a Meddipay y a Prami que cambien la URL del webhook a la del API Gateway, como Brilla
  (`/legacy-api/v1/lender-webhooks/…`), cuando los webhooks estén en legacy-backend. La ruta vieja de legacy-application
  sigue viva hasta que confirmen. Termina cuando los avisos de las dos llegan por el gateway. Depende de: Joel o
  Miguel — pedirles el cambio.
- [ ] Diseñar con Joel la tabla de órdenes: columnas, índices y en qué punto exacto de `PreApprovedLenderService` y de
  `UserRequestService` se escribe. Termina con el diseño escrito en «Cómo se ataca» y Joel de acuerdo.
- [ ] Preguntarle a Meddipay cuántas veces reintenta el aviso, si una orden vieja sigue viva cuando el cliente pide
  otra y si tiene una API para consultar una orden. Termina con sus respuestas. Depende de: Joel o Miguel — mandar la
  pregunta.
- [ ] Mirar en Dynamo (`preapprovals-prod`) si guarda el `transaction_data` de Prami y Meddipay, para el backfill.
  Termina con un ejemplo de cada una o con la confirmación de que no está.
- [ ] Abrir la tarea de Welli (F-257) con producto: qué se hace con los créditos que nacen en el listado y nadie eligió.

## Objetivo

Que ningún aviso de Meddipay o de Prami se pierda porque Creditop no guardó la orden, y que el webhook decida igual
para las dos. El arreglo rápido del caso 356 (el aviso busca la orden pisada en el historial) ya está en `develop` y en
camino a producción: es un frente de #149 «Tareas cortas». Esta tarea es el arreglo de fondo, acordado con Joel en el
grupo #meddipay del chat el 2026-12-17.

## Dónde se toca

- **legacy-backend**: la migración de la tabla; quién la llena (`Modules/Onboarding/App/Services/lenders/PreApprovedLenderService.php`
  en el listado, `Modules/Onboarding/App/Services/UserRequestService.php` al elegir); los webhooks en
  `Modules/LenderWebhooksV1`, el módulo del webhook de Brilla, que nació del de Meddipay sin sus defectos.
- **legacy-application**: retirar `MeddipayController` y `PramiController` cuando el tráfico pase a backend. Esta
  aplicación se va a depreciar.
- El register de cada entidad (`app/Actions/Lenders/Meddipay.php` y `Prami.php`, en los dos monolitos) y el trait
  `SyncsLenderOrderId` (CORE-553), que pisa la orden.

## Cómo se ataca

La raíz es la misma en las tres entidades que avisan por webhook: la orden nace en pre-approvals-service cuando arma el
listado (Prami: un `identifier` nuevo en cada `evaluate`; Meddipay: el `order_id` de su respuesta; Welli: `run_risk`),
y Creditop sólo la guarda si el cliente elige la entidad, en una fila por solicitud. En Prami, casi todo lo perdido son
órdenes del listado que nadie eligió: de 309 clientes con avisos perdidos, sólo 11 tuvieron alguna vez una
transacción de Prami, y ninguna quedó en 3.

1. **Tabla de órdenes en legacy-backend**: `lender_id`, `order_id` único, `user_request_id`, si el cliente la eligió y
   el último estado. Sin cédula: sale de la solicitud. La llena backend donde ya tiene la orden en la mano: en el
   listado y al elegir.
2. **Los webhooks de Meddipay y Prami en `Modules/LenderWebhooksV1`**, leyendo de la tabla. Las reglas:
   - con la solicitud abierta, aplica;
   - con la solicitud cerrada, deja log;
   - un rechazo o un «no completado» de una orden no elegida sólo se guarda;
   - una aprobación de una orden no elegida alerta;
   - la cédula del aviso se compara con la de la solicitud.

   El contrato de error del #123 de Joel (CORE-525, en conflicto desde el 2026-09-05) se lleva ahí, en vez de rebasarlo.
3. **Pasar el tráfico** a legacy-backend y retirar los controladores de legacy-application. Hoy Meddipay y Prami llaman
   directo a `api.creditop.com` (legacy-application), sin pasar por el gateway. Brilla entra por el API Gateway sin
   autorizador y se autentica en la aplicación con un token Sanctum. Los tokens de Meddipay y Prami viven en la misma
   base (`personal_access_tokens`, de `App\Models\User`), así que legacy-backend los valida igual. Cada entidad cambia
   su URL a la del gateway, y la vieja sigue viva hasta que confirme (acordado con Joel el 2026-12-17).
4. **Llenar la tabla con las órdenes viejas** (el historial `MEDDIPAY_%`) y conciliar con operaciones los casos abiertos.

Es una tarea con un PR por repo: legacy-backend (los pasos 1, 2 y 4) y legacy-application (el paso 3).

## Opción por evaluar: reusar la orden de la misma solicitud (Miguel, 2026-12-19)

En vez de (o además de) guardar todas las órdenes, no crear otra si la misma solicitud ya tiene una viva con esa
entidad: el cliente que vuelve atrás, recarga el listado o elige de nuevo sigue con la orden de antes. Ataca el
duplicado en el origen.
- **Medido en local el 2026-12-19**: la solicitud 469087 creó dos órdenes en Meddipay (`CreateOrder` a las 12:55:35 al
  listar y a las 12:56:24 al recargar la pantalla de entidades).
- **Dónde caería**: en pre-approvals-service. `CheckPreApprovalUseCase.Execute`
  (`internal/core/usecases/preapproval/check_preapproval.go`) ya lee la última fila de la combinación y trae su
  `TransactionID` y su `UserRequestID`, pero a propósito no corta la llamada («No lender is cached: every request
  re-consults the lender»). Reusar sería devolver esa fila sin llamar cuando sea de la misma solicitud, del mismo monto
  y reciente.
- **Depende de** la pregunta abierta a Meddipay: si una orden vieja sigue viva y por cuánto. Si el monto cambió, va
  orden nueva.
- Ojo: la fila vive en Dynamo, así que si Dynamo falla se vuelve a llamar, como hoy. En local Dynamo da timeout y no
  guarda.

## Lo que se evaluó y NO se eligió

- **Que el MS sea el registro de órdenes**: sus `lender-attempts` sólo guardan aprobaciones de CreditopX, sin
  `order_id`, y Dynamo tiene filas desde el 2026-11-24.
- **Que el webhook le pregunte al MS cuando no encuentra la orden**: depende de que el MS conteste en ese momento y de
  Dynamo.
- **Una fila de `lender_transactions` por orden**: el register y lo que lee transacciones buscan una sola fila por
  solicitud y entidad (`where user_request_id … first()`). Por eso CORE-553 pisó la orden en vez de crear otra.
- **Seguir construyendo sobre legacy-application**: se va a depreciar, y los webhooks sólo viven ahí.
- **Buscar la orden en el JSON del historial como arreglo definitivo** (el del #450): sirve para tapar, pero el JSON
  está codificado dos veces y, si el sync se salta, la orden nueva no queda en ningún lado.

## Lo que NO entra

- Bancolombia: su webhook también llega a legacy-application (231 llamadas en 30 días), aunque legacy-backend ya
  tiene su controlador. Entra en la lista de lo que hay que mover antes de apagar legacy-application, no en esta tarea.
- Welli (F-257): otra causa y otra decisión. Joel lo sacó del arreglo de fondo; va aparte, con producto.
- Las solicitudes que ya quedaron mal: son del frente de Meddipay en #149.

## Cómo se comprueba

Por definir con el diseño. Como mínimo, contra legacy-backend local:
- un aviso de una orden elegida con la solicitud abierta, que debe aplicarse;
- el mismo con la solicitud cerrada, que debe dejar log;
- uno de una orden que nadie eligió, que debe responder 200 y no cambiar ninguna solicitud;
- una aprobación de una orden no elegida, que debe alertar.

## Referencias

- F-256 y F-257 en `knowledge/traps/traps.md`.
- El arreglo rápido: [#450](pr:legacy-application#450) a `develop` y [#451](pr:legacy-application#451) a `main`; su
  historia está en la pila de esta tarea y su estado, en el frente de #149.
- El OpenAPI de Meddipay en Confluence (espacio Meddipay, página 241893379).
- Resumen para producto: https://claude.ai/artifact/DXhw9QPHPkeg1hGynfNf2e

## Tarea (publicable)

## En una línea

Guardar cada orden que Meddipay y Prami crean para un cliente y recibir sus avisos en el backend nuevo, para que
ninguna aprobación se pierda.

## Por qué

Meddipay y Prami crean una orden cada vez que Creditop les pregunta por un cliente, pero Creditop guarda sólo una por
solicitud, y sólo si el cliente elige esa entidad. Cuando el aviso llega con otra orden, no se encuentra. Así se
perdieron aprobaciones de Meddipay ya desembolsadas, y llegan cientos de avisos de Prami que nadie puede atender.

## Qué cambia

Creditop guarda todas las órdenes de esas dos entidades y sus avisos pasan al backend nuevo, que decide siempre igual:
aplica si la solicitud sigue abierta, deja registro si ya cerró y alerta si llega una aprobación de una orden que el
cliente no eligió.

## Alcance

Meddipay y Prami. Welli va aparte.

## Criterios de aceptación

- Una aprobación de una orden anterior de la misma solicitud la deja autorizada y avisa al comercio.
- Un aviso de una orden que el cliente no eligió no cambia ninguna solicitud; si es una aprobación, alerta.
- Un aviso repetido no se aplica dos veces.
