---
id: 156
title: "Meddipay y Prami: reusar la orden viva en vez de crear otra"
stage: evaluation
created: "2026-12-17T10:00:00-05:00"
knowledge: [lender-integrations, user-request-lifecycle]
jira: []
jira_title: "Preaprobados: reusar la orden viva de la misma solicitud en vez de crear otra"
chat: ['#meddipay', joel]
ramas: feat/preapproval-reuse-live-order
---

## Pendientes

- [ ] Avisarle a Joel el cambio de plan: la tabla de órdenes sale y el arreglo es reusar la orden en
  pre-approvals-service (decisión de Miguel, 2026-12-19). La tabla se había acordado con él el 2026-12-17. Depende de:
  Miguel — avisarle.
- [ ] Decidir si pasar los avisos de Meddipay y Prami a legacy-backend (`Modules/LenderWebhooksV1`, como Brilla) sigue
  en esta tarea o va aparte. No depende del reuso. Depende de: Miguel.
- [ ] Preguntarle a Oscar qué quería decir el `TODO` de la caché vieja sobre Meddipay («needs a new order id on every
  request») antes de publicar el reuso. Termina con su respuesta y, si hace falta, el plazo de Meddipay en `0`.
  Depende de: Miguel — preguntarle.
- [ ] Preguntarle a Meddipay y a Prami cuánto vive una orden, para calibrar su plazo (por defecto 30 minutos). Termina
  con sus respuestas y el plazo de cada una puesto. Depende de: Joel o Miguel — mandar la pregunta.
- [ ] Abrir la tarea de Welli (F-257) con producto: qué se hace con los créditos que nacen en el listado y nadie eligió.

## Objetivo

Que ningún aviso de Meddipay o de Prami se pierda porque Creditop reemplazó la orden. El arreglo rápido del caso 356
(el aviso busca la orden pisada en el historial) ya está en `develop` y en camino a producción: es un frente de #149
«Tareas cortas». Esta tarea es el arreglo de fondo: no crear la orden de más. Se acordó con Joel en el grupo #meddipay
del chat el 2026-12-17 como una tabla de órdenes y Miguel lo cambió el 2026-12-19 por el reuso (ver «Cómo se ataca»).

## Dónde se toca

- **pre-approvals-service**: `CheckPreApprovalUseCase.Execute`
  (`internal/core/usecases/preapproval/check_preapproval.go`), que ya lee la última consulta de la misma combinación
  (cliente, comercio, producto, sucursal) y hoy la usa sólo para heredar datos; y la configuración de cada entidad
  (`lending_products.<entidad>` en `config/config.example.yaml`), donde va el plazo.
- El arreglo rápido del caso 356 (`develop` de legacy-application, #450): sigue cubriendo el aviso tardío de una orden
  vieja.

## Cómo se ataca

Decisión de Miguel (2026-12-19): **no crear otra orden mientras la de la misma solicitud siga viva**, en vez de guardar
todas las órdenes. Ataca el duplicado en el origen y no le agrega pasos a la originación.

La orden nace en pre-approvals-service cuando arma el listado (Meddipay: el `order_id` de su respuesta; Prami: un
`identifier` nuevo en cada `evaluate`; Welli: `run_risk`). Cada vez que el listado se vuelve a evaluar —el cliente
vuelve atrás, recarga o entra de nuevo— el servicio vuelve a llamar y nace otra. **Medido en local el 2026-12-19**: la
solicitud 469087 creó dos órdenes en Meddipay (`CreateOrder` a las 12:55:35 al listar y a las 12:56:24 al recargar).

1. **Un plazo por entidad**, `order_reuse_window` en `lending_products.<entidad>`: 30 minutos por defecto para todas,
   cambiable por entidad (de minutos a días) y por variable de entorno; `0` es no reusar nunca.
2. **Reusar la consulta anterior sin llamar a la entidad** cuando se cumple todo:
   - es la misma solicitud (`user_request_id`) y el mismo monto;
   - la consulta anterior dejó una orden (`transaction_id`): las que no crean orden siguen consultando siempre, así un
     rechazo no se repite cuando cambian los datos;
   - la orden tiene menos que el plazo, **contado desde que nació**: reusarla no lo corre.
3. Lo demás queda como está: con otra solicitud, otro monto o la orden vencida, va consulta nueva.

Lo que cubre cada cosa:
- Dentro del plazo la orden es la misma, así que el register no la pisa (CORE-553) y el aviso la encuentra.
- Un aviso tardío de una orden que se reemplazó después del plazo lo cubre el arreglo rápido del caso 356 (busca la
  orden en el historial), ya en `develop` de legacy-application.
- Los avisos de órdenes del listado que nadie eligió se siguen perdiendo, y no le importan a nadie: de 309 clientes de
  Prami con avisos perdidos, sólo 11 tuvieron alguna vez una transacción de Prami. La excepción es una aprobación de
  una orden que nadie eligió (Welli, F-257), que va aparte con producto.

⚠ La consulta anterior vive en Dynamo: si Dynamo falla, se vuelve a llamar, como hoy. En local Dynamo da timeout y no
guarda, así que el reuso no se ve sin un Dynamo local.

Un PR, a `develop` de pre-approvals-service.

## Dónde va (2026-12-19)

- **Armado en local, sin publicar**: rama `feat/preapproval-reuse-live-order` de pre-approvals-service, desde `develop`
  (85f77e9, 2026-12-18), commits 6e62a68 y 87c280c. La regla vive en `PreApproval.ReusableFor`
  (`internal/core/domain/order_reuse.go`), la consulta en `CheckPreApprovalUseCase.Execute` y el plazo en
  `LendingProductFactory.OrderReuseWindow` (`order_reuse_window`: global, por entidad y por variable de entorno; acepta
  `5m`, `48h` o `2d`; un valor que no se entiende cae a los 30 minutos con un aviso en el log). `go test ./...` pasa
  entero, con las pruebas nuevas de la regla, del plazo y del caso de uso (dentro del plazo no se llama a la entidad;
  vencida o con `0`, sí).
- **Sólo reusa una aprobación**, no un rechazo, y exige el mismo canal de venta: la ruta `/me/check` no manda canal,
  así que ahí no se reusa nunca.
- ⚠ **El equipo ya tuvo una caché y Oscar la sacó** (`c340c04`, 2026-07-10, «drop all caching»). Era otra cosa: por
  cliente y comercio, no por solicitud, y con rechazos guardados horas. Pero el código viejo tenía, sobre Meddipay,
  `//TODO: This lender needs a new order id on every request`. **Hay que preguntarle a Oscar qué quería decir** antes
  de publicar: si Meddipay no acepta usar dos veces la misma orden, su plazo va en `0`.
- **Probado de punta a punta en local el 2026-12-19** (solicitud 469090, Pullman `e9409aff`, 2.000.000, autogestión),
  con el Dynamo local del repo (`docker start preapprovals-dynamodb`, puerto 9000; el «timeout» de antes era ese
  contenedor apagado) y Meddipay en Mimic local, contando los `CreateOrder` que recibió Mimic:
  - el primer listado creó una orden (14:48:16); dos recargas dentro del plazo, **ninguna**: el log dice
    «reusing the live lender order» con la edad de la orden;
  - con `LENDING_PRODUCTS_MEDDIPAY_ORDER_REUSE_WINDOW=0`, la recarga creó otra (14:50:32);
  - con `40s`: dos recargas a los 22 y 35 segundos reusaron la misma orden (la edad sigue subiendo, o sea que reusar no
    corre el plazo) y la de después de vencido creó otra (14:52:08).
- **La corrida encontró un defecto que las pruebas unitarias no veían**: la fila de Dynamo nunca guardaba
  `requested_amount`, así que al leerla el monto venía vacío y el reuso no se daba nunca (y el monto anterior que se le
  pasa a la entidad también venía vacío). Arreglado en 87c280c, con su prueba de ida y vuelta. Las filas viejas siguen
  sin monto y no se reusan.
- **30 minutos para todas, también CreditopX y Bancolombia** (decisión de Miguel, 2026-12-19, por uniformidad). En
  la corrida se reusaron las dos. La caché vieja excluía a CreditopX porque su cupo es en vivo, pero acá sólo se reusa
  dentro de la misma solicitud, por el mismo monto y media hora. Si una entidad pide otro plazo (1 hora, 2 horas), se
  cambia su `order_reuse_window` en la configuración, sin tocar código.

## Lo que se evaluó y NO se eligió

- **Una tabla de órdenes en legacy-backend, llenada en el listado y al elegir, con las órdenes viejas cargadas** (el
  plan acordado con Joel el 2026-12-17): Miguel la sacó el 2026-12-19. Casi todo lo que guardaba eran órdenes del
  listado que nadie eligió; le sumaba una escritura al listado y otra al elegir, para elegir entre órdenes, sin aportar
  a la compra. El reuso evita la orden de más en vez de registrarla.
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

- Pruebas del caso de uso en pre-approvals-service: con la misma solicitud, el mismo monto y la orden dentro del plazo,
  no se llama a la entidad y vuelve la misma orden; con otro monto, otra solicitud, la orden vencida, el plazo en `0`
  o sin orden anterior, se llama.
- En local con Dynamo y Mimic: listar Meddipay, recargar la pantalla de entidades y ver un solo `CreateOrder` en Mimic.

## Referencias

- F-256 y F-257 en `knowledge/traps/traps.md`.
- El arreglo rápido: [#450](pr:legacy-application#450) a `develop` y [#451](pr:legacy-application#451) a `main`; su
  historia está en la pila de esta tarea y su estado, en el frente de #149.
- El OpenAPI de Meddipay en Confluence (espacio Meddipay, página 241893379).
- Resumen para producto: https://claude.ai/artifact/DXhw9QPHPkeg1hGynfNf2e

## Tarea (publicable)

## En una línea

Mientras la orden de una entidad siga viva, volver a consultar la misma solicitud la reusa en vez de crear otra.

## Por qué

Meddipay, Prami y Welli crean una orden cada vez que Creditop les pregunta por un cliente, y Creditop les pregunta de
nuevo cada vez que el cliente vuelve al listado de entidades o lo recarga. Las órdenes de más confunden los avisos:
cuando llega el de una orden que ya se reemplazó, Creditop no la encuentra. Así se perdieron aprobaciones de Meddipay
ya desembolsadas.

## Qué cambia

Cada entidad tiene un plazo, por defecto 30 minutos y ajustable por entidad. Dentro de ese plazo, si la misma solicitud
vuelve a consultar por el mismo monto, se reusa la orden que ya existe en vez de pedir otra.

## Alcance

Las entidades que crean una orden al consultarlas (Meddipay, Prami, Welli). Las que no crean orden siguen consultando
siempre.

## Criterios de aceptación

- Recargar el listado dentro del plazo no crea otra orden: queda la misma.
- Con otro monto, otra solicitud o la orden vencida, se pide una orden nueva.
- El plazo de cada entidad se cambia sin tocar código, y en `0` no se reusa nunca.
