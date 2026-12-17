# Goldfish · legacy-application · fix/meddipay-webhook-replaced-order (antes del PR)

- Commit validado: `9eaf209062` contra origin/develop @ 1cb214b73, commit del 2026-12-16
- Corrida: 2026-12-17T09:26:41-05:00 → 2026-12-17T09:29:14-05:00 · costo equivalente: US$2.59

**7 hallazgos**: 2 confirmados · 2 plausibles · 1 descartados · 0 sin veredicto

Citas comprobadas sin modelo: 7 hallazgos con la cita en su lugar · 0 con una cita que no está · 0 sin cita

## Impacto: MEDIO

Sin modelo: sale del diff, de la historia de la base y de lo que my-tools ya sabe. 2 archivos, +352 −2.

- toca archivos de 1 trampa(s) ya vividas: mirá si este cambio las arregla o las vuelve a pisar

**Trampas ya vividas en estos archivos** (`knowledge/traps/traps.md`):

- F-256 · Meddipay aprobó y Creditop sigue en «Seleccionó entidad»: el aviso trae una orden que el registro ya pisó — app/Http/Controllers/Api/MeddipayController.php

**Los archivos que más pesan** (dependen de ellos · commits y arreglos en 90 días):

- `app/Http/Controllers/Api/MeddipayController.php` · lo nombran 2
- `tests/Feature/MeddipayWebhookTest.php` · prueba

«Lo nombran» cuenta archivos de la base, sin pruebas ni migraciones, que mencionan el nombre de la clase o lo importan: una aproximación.

**Después de mergear**:

- después del despliegue, `bin/sentinel deploy legacy-application`: las señales antes y después contra lo normal de esa franja

---

## CONFIRMADO · media — «Ya cerrada» se reduce a estado 11: los demás estados finales se sobrescriben

`app/Http/Controllers/Api/MeddipayController.php:297` · goldfish · propuesta vs cambio

intent.md pide que una solicitud «ya cerrada» no se toque y quede registrada como posible crédito doble. El cambio solo lo cumple si `user_request_status_id === 11`. Si la solicitud ya pasó a otro estado final después de autorizarse (desembolsada, anulada, legalizada o el que use el sistema), una aprobación con una orden reemplazada entra igual: cambia el `order_id` de la transacción, vuelve a ponerla en «Autorizada», pisa `request_number` y `final_amount`, genera otro voucher y avisa de nuevo al comercio. La propuesta tampoco dice qué estados posteriores al 11 existen ni por qué alcanza con mirar el 11. Así no se puede saber si el criterio de aceptación queda cumplido o solo a medias.

- `app/Http/Controllers/Api/MeddipayController.php:139`: `if ((int) $transaction->userRequest->user_request_status_id === 11) {`
- `intent.md:29`: `- Si la solicitud ya estaba cerrada, no se cambia y queda registrado como posible crédito doble.`

Citas: la cita de app/Http/Controllers/Api/MeddipayController.php:139 está en la línea 297

> Veredicto: La guarda de la rama sólo mira el 11 (app/Http/Controllers/Api/MeddipayController.php:297). El criterio de aceptación de la tarea habla de una solicitud «ya cerrada» (tablero/tasks/meddipay-aviso-orden-reemplazada/task.md:130), y en el propio sistema «ya con crédito» es más que el 11: 5 Desembolsada, 11, 26 Facturado, 27 Paz y salvo y 28/30 (knowledge/user-request-lifecycle/rules.md:61). Si la solicitud está en 5, 26 o 27, una aprobación de una orden reemplazada la devuelve a 11 y pisa request_number, final_amount y fee_number. También rehace el voucher y vuelve a avisar al comercio (app/Http/Controllers/Api/MeddipayController.php:89-110). Hay dos arreglos baratos: ampliar la guarda a esa lista, resuelta por nombre, o escribir en la descripción por qué con el 11 alcanza para Meddipay.

## CONFIRMADO · baja — La propuesta dice «Solo el controlador» pero el PR también agrega un archivo de tests

`proposal.md:13` · goldfish · propuesta vs cambio

En «Qué cambia» se dice que solo se toca `MeddipayController.php`, pero el diff también crea `tests/Feature/MeddipayWebhookTest.php`. Más abajo, en «Cómo se comprobó», sí aparece. Es una contradicción de forma, sin efecto en el comportamiento.

- `proposal.md:13`: `Solo `app/Http/Controllers/Api/MeddipayController.php`. Si el aviso trae una orden que no está en `lender_transactions`:`

> Veredicto: Es de forma y no frena nada, pero la propuesta lo dice tal cual: «Solo `app/Http/Controllers/Api/MeddipayController.php`» (proposal.md:13), y el diff también agrega tests/Feature/MeddipayWebhookTest.php. Basta con poner «en el código, sólo el controlador; más una prueba nueva».

## PLAUSIBLE · media — Supuesto no escrito: la cédula del aviso coincide tal cual con users.document_number

`app/Http/Controllers/Api/MeddipayController.php:234` · goldfish · propuesta vs cambio

Para atar una orden reemplazada, todo depende de que `customer.identification.number`, que llega en el aviso y no pasa por la validación (`input`, no `validated`), sea idéntico a `users.document_number`. Solo se le aplica un `trim`. La propuesta no dice que se hayan revisado los avisos reales de las 17 aprobaciones perdidas para confirmar que Meddipay manda ese campo y con el mismo formato (sin puntos, sin ceros a la izquierda, sin tipo de documento). Si el formato no coincide, el arreglo contesta 404 como hoy y la aprobación se sigue perdiendo, sin ningún aviso distinto. Los tests usan una cédula fabricada que coincide por construcción.

- `proposal.md:15`: `1. La busca en el historial que ya deja el registro: `user_request_additional_information` con `type_data` `MEDDIPAY_<condición>` y el `order_id` en `data_json`, que guarda también las órdenes reemplazadas. Solo mira las solicitudes con transacción de Meddipay **del cliente cuya cédula viene en el aviso** (`customer.identification.number`). Sin cédula, o con la de otro cliente, no ata nada.`

> Veredicto: La cédula se lee sin validar, con data_get sobre input('customer') (app/Http/Controllers/Api/MeddipayController.php:233), y WebhookRequest sólo valida order_id y status (app/Http/Requests/Api/Meddipay/WebhookRequest.php:24-34). Se compara igual a users.document_number (app/Http/Controllers/Api/MeddipayController.php:241). F-256 dice que los logs de error traen la cédula, pero ni la pila de la tarea ni la propuesta muestran que se haya comparado ese campo con document_number en las 17 aprobaciones perdidas. Para comprobarlo, en prod y sólo lectura: tomar los `Error Webhook Meddipay` del 6 de octubre en adelante y ver que request.customer.identification.number sea igual al document_number del dueño de la solicitud en los 17 casos. Si coincide, conviene decirlo en «Cómo se comprobó».

## PLAUSIBLE · baja — El log «posible crédito doble» va a saltar también cuando es el mismo crédito, autorizado a mano

`app/Http/Controllers/Api/MeddipayController.php:298` · elephant · contexto

F-256 midió que 13 de las 17 aprobaciones perdidas ya estaban en 11 por otro camino, todas de punto de venta, y no se miró quién las pasó. Lo más probable es que alguien las haya autorizado a mano con el mismo crédito de Meddipay. Con este cambio, cuando el aviso de la orden reemplazada llegue después de una autorización manual, el log va a decir «posible crédito doble» aunque no lo sea, y la solicitud se queda con el monto y el número que puso el operador, no con los de Meddipay. No rompe nada: es un rótulo que asusta, y en el histórico sería el caso más común. Habría que medir quién pasó esas 13 a 11 y, si fue a mano, aclararlo en la descripción o en el texto del log («ya autorizada con otra orden: revisar si es el mismo crédito»).

- `knowledge/traps/traps.md:6687`: `- **Lo que quedó medido el 2026-12-17 (prod, sólo lectura):** de las 17, 13 ya estaban en 11 «Autorizada» por otro`
- `app/Http/Controllers/Api/MeddipayController.php:298`: `return 'Aviso ignorado: posible crédito doble, la solicitud ya estaba autorizada con otra orden';`
- `proposal.md:18`: `4. Si la solicitud ya está autorizada (11), no la toca: la aprobación de otra orden es un posible crédito doble que hay que revisar con Meddipay. Contesta 200 y deja el log «posible crédito doble» con las dos órdenes.`

> Veredicto: Depende de quién pasó a 11 las 13 solicitudes, y eso F-256 no lo midió (knowledge/traps/traps.md:6688).

## FUERA DE ALCANCE · baja — Dos aprobaciones simultáneas saltan la detección de crédito doble

`app/Http/Controllers/Api/MeddipayController.php:63` · goldfish · riesgos

El estado de la solicitud se lee sin bloqueo (no hay `lockForUpdate`) antes de decidir si se aplica el aviso. Puede pasar que lleguen casi juntas la aprobación de la orden reemplazada y la de la vigente, o que coincidan los reintentos de Meddipay. Entonces las dos ven la solicitud sin autorizar y las dos se aplican. La última que escribe se queda con el `order_id` y el `request_number`, se generan dos vouchers y dos avisos al comercio, y no queda el log de «posible crédito doble», que es justo el que tendría que levantar la alerta.

- `app/Http/Controllers/Api/MeddipayController.php:63`: `$skipReason = $this->replacedOrderSkipReason($transaction, $request->validated('status'));`
- `app/Http/Controllers/Api/MeddipayController.php:78`: `$transaction->update(['order_id' => $orderId]);`

> Veredicto: El camino de la orden vigente tampoco bloquea la fila en origin/develop: ese update sin lockForUpdate ya existe y la rama no lo toca (app/Http/Controllers/Api/MeddipayController.php:83). Hacen falta dos aprobaciones de órdenes distintas en el mismo instante, y los reintentos de Meddipay llegan con unos 20 minutos de distancia (knowledge/traps/traps.md:6681). Si se quiere blindar, es una mejora aparte.

## FUERA DE ALCANCE · baja — Dos PRs abiertos de Joel tocan el mismo controlador

`tablero/tasks/meddipay-aviso-orden-reemplazada/task.md:21` · elephant · contexto

La tarea tiene pendiente hablar con Joel porque sus PRs #123 y #40 de legacy-application cambian MeddipayController. El que se mergee segundo va a tener conflicto. No cambia lo que hace este PR, pero conviene coordinar antes de publicarlo.

- `tablero/tasks/meddipay-aviso-orden-reemplazada/task.md:21`: `- [ ] Hablar con Joel: sus PRs #123 y #40 de legacy-application tocan este mismo controlador.`

> Veredicto: Es coordinación del equipo, no un defecto del cambio.

## DESCARTADO · media — Sólo el estado 11 protege la solicitud ante una orden reemplazada

`app/Http/Controllers/Api/MeddipayController.php:297` · goldfish · riesgos

La guarda contra el crédito doble compara sólo `user_request_status_id === 11`. Si la solicitud ya pasó a otro estado final o posterior (anulada, cancelada, desistida, desembolsada o cualquier estado al que se llegue después de «Autorizada»), una aprobación tardía de una orden vieja la vuelve a dejar en «Autorizada». Además le pisa `request_number`, `final_amount` y `fee_number`, genera otro voucher y avisa de nuevo al comercio por WooCommerce. El caso que justifica el cambio («el cliente volvió al listado») es justo el que hace más probable que la solicitud haya seguido otro camino. Las pruebas sólo cubren «Seleccionó entidad» y 11.

- `app/Http/Controllers/Api/MeddipayController.php:297`: `if ((int) $transaction->userRequest->user_request_status_id === 11) {`
- `proposal.md:18`: `4. Si la solicitud ya está autorizada (11), no la toca: la aprobación de otra orden es un posible crédito doble que hay que revisar con Meddipay. Contesta 200 y deja el log «posible crédito doble» con las dos órdenes.`

> Veredicto: Duplicado del 1: la misma guarda que sólo mira el 11 (app/Http/Controllers/Api/MeddipayController.php:297).

---

## La descripción que se revisó

### Meddipay: aplicar la aprobación aunque el cliente haya vuelto a elegir la entidad

## Qué pasaba

Cada vez que el cliente elige Meddipay, Meddipay entrega una orden nueva y la solicitud guarda sólo la última: el registro reemplaza el `order_id` de su fila en `lender_transactions`. Si el cliente vuelve al listado, elige Meddipay otra vez y termina en Meddipay la orden **anterior**, el aviso de Meddipay llega con una orden que la solicitud ya no tiene. `MeddipayController::webhook` no la encuentra (`firstOrFail`), contesta error y Meddipay reintenta hasta rendirse.

El resultado: Meddipay aprueba y desembolsa, y en Creditop la solicitud queda en «Seleccionó entidad», sin voucher y sin aviso al comercio.

Medido en producción: entre el 6 de octubre y el 15 de diciembre se perdieron así **17 aprobaciones** de Meddipay. Antes del 6 de octubre no hay ningún «Error Webhook Meddipay»: el reemplazo de la orden llegó ese día. De las 17, 13 terminaron autorizadas por otro camino y 3 siguen en «Seleccionó entidad». Una de ellas es la solicitud 662918, una compra de 1.529.000 pesos en la tienda en línea de Pullman, en 12 cuotas. Su aviso de «Aprobado» falló seis veces el 16 de diciembre.

## Qué cambia

Solo `app/Http/Controllers/Api/MeddipayController.php`. Si el aviso trae una orden que no está en `lender_transactions`:

1. La busca en el historial que ya deja el registro: `user_request_additional_information` con `type_data` `MEDDIPAY_<condición>` y el `order_id` en `data_json`, que guarda también las órdenes reemplazadas. Solo mira las solicitudes con transacción de Meddipay **del cliente cuya cédula viene en el aviso** (`customer.identification.number`). Sin cédula, o con la de otro cliente, no ata nada.
2. Si la encuentra y el aviso es **«Aprobado»**, lo aplica sobre esa transacción como cualquier aviso: estado, monto, cuotas, voucher y aviso al comercio. La transacción queda con la orden del aviso, que es la que de verdad se completó en Meddipay. Queda un log «Aviso aplicado con una orden reemplazada de la solicitud».
3. Si el aviso es «Rechazado» o «No_Completado», no cambia la solicitud: el cliente puede seguir con la orden vigente. Contesta 200 y deja un log.
4. Si la solicitud ya está autorizada (11), no la toca: la aprobación de otra orden es un posible crédito doble que hay que revisar con Meddipay. Contesta 200 y deja el log «posible crédito doble» con las dos órdenes.
5. Si no la encuentra, falla igual que hoy (404).

En producción todas las filas `MEDDIPAY_` (3.069 medidas) tienen `data_json` guardado como texto JSON dentro de JSON. Por eso la orden se lee de la columna cruda y se abre las veces que haga falta, sin pasar por el cast del modelo.

El aviso con la orden vigente no cambia.

## Cómo se comprobó

- `tests/Feature/MeddipayWebhookTest.php`, 8 de 8: orden vigente; orden reemplazada que autoriza; orden desconocida; cédula de otro cliente; aviso sin cédula; orden de otra solicitud del mismo cliente; rechazo de una orden reemplazada; aprobación con la solicitud ya autorizada. Con el controlador de `develop`, 4 de las 8 fallan: justo las de órdenes reemplazadas.
- En local, contra el servidor real, con una solicitud con dos órdenes de Meddipay y la transacción con la segunda, como la 662918:
  - orden desconocida: 404, la solicitud sin cambios;
  - primera orden con la cédula de otro cliente: 404, sin cambios;
  - primera orden «Rechazado»: 200, sigue en «Seleccionó entidad» con la segunda orden;
  - primera orden «Aprobado»: 200, pasa a «Autorizada» con número de solicitud, 1.529.000 pesos y la primera orden en la transacción;
  - segunda orden «Aprobado» con la solicitud ya autorizada: 200, sin cambios y con el log de posible crédito doble.

## Qué no entra

- Las solicitudes que ya quedaron mal se arreglan aparte, con Meddipay y operaciones.
- Prami usa el mismo reemplazo de orden. Desde octubre solo perdió rechazos y procesos sin terminar, así que queda fuera.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
