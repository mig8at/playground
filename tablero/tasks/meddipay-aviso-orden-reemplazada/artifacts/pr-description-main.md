hotfix(meddipay): aplicar la aprobación aunque el cliente haya vuelto a elegir la entidad

Hotfix a `main` del arreglo que ya está en `develop` por #450 (aprobado por Joel y mergeado el 2026-12-17). Son los mismos dos commits, aplicados sobre `main`: el controlador y sus pruebas quedan idénticos a los de `develop`.

Va directo a producción porque hay clientes con el crédito aprobado y desembolsado en Meddipay cuya solicitud sigue en «Seleccionó entidad» en Creditop, y cada aprobación nueva que caiga en este caso se pierde igual.

## Qué pasaba

Cada vez que el cliente elige Meddipay, Meddipay entrega una orden nueva y la solicitud guarda sólo la última: el registro reemplaza el `order_id` de su fila en `lender_transactions`. Si el cliente vuelve al listado, elige Meddipay otra vez y termina en Meddipay la orden **anterior**, el aviso de Meddipay llega con una orden que la solicitud ya no tiene. `MeddipayController::webhook` no la encuentra (`firstOrFail`), contesta error y Meddipay reintenta hasta rendirse.

El resultado: Meddipay aprueba y desembolsa, y en Creditop la solicitud queda en «Seleccionó entidad», sin voucher y sin aviso al comercio.

Medido en producción: entre el 6 de octubre y el 15 de diciembre se perdieron así **17 aprobaciones** de Meddipay. Antes del 6 de octubre no hay ningún «Error Webhook Meddipay»: el reemplazo de la orden llegó ese día. De las 17, 13 terminaron autorizadas por otro camino y 3 siguen en «Seleccionó entidad». Una de ellas es una compra de 1.529.000 pesos en la tienda en línea de Pullman, en 12 cuotas: su aviso de «Aprobado» falló seis veces el 16 de diciembre.

## Qué cambia

`app/Http/Controllers/Api/MeddipayController.php`, más sus pruebas en `tests/Feature/MeddipayWebhookTest.php`. Si el aviso trae una orden que no está en `lender_transactions`:

1. La busca en el historial que ya deja el registro: `user_request_additional_information` con `type_data` `MEDDIPAY_<condición>` y el `order_id` en `data_json`, que guarda también las órdenes reemplazadas. Solo mira las solicitudes con transacción de Meddipay **del cliente cuya cédula viene en el aviso** (`customer.identification.number`). Sin cédula, o con la de otro cliente, no ata nada. En producción, los 102 avisos fallidos desde octubre traen 17 cédulas distintas, y todas coinciden tal cual con `users.document_number`.
2. Si la encuentra, el aviso es **«Aprobado»** y la solicitud sigue en «Seleccionó entidad», «Negada» o «No terminó proceso», lo aplica sobre esa transacción como cualquier aviso: estado, monto, cuotas, voucher y aviso al comercio. La transacción queda con la orden del aviso, que es la que de verdad se completó en Meddipay. Queda un log «Aviso aplicado con una orden reemplazada de la solicitud».
3. Si el aviso es «Rechazado» o «No_Completado», no cambia la solicitud: el cliente puede seguir con la orden vigente. Contesta 200 y deja un log.
4. Si la solicitud ya avanzó, no la toca. Contesta 200 y deja un log con las dos órdenes para revisarlo con Meddipay:
   - si ya está autorizada (11), el log dice «posible crédito doble»;
   - si está en otro estado (cancelada, aprobada no desembolsada, en autorización…), el log nombra ese estado.

   Ojo: el log de crédito doble también sale si alguien ya autorizó a mano el mismo crédito.
5. Si no la encuentra, falla igual que hoy (404).

En producción todas las filas `MEDDIPAY_` (3.069 medidas) tienen `data_json` guardado como texto JSON dentro de JSON. Por eso la orden se lee de la columna cruda y se abre las veces que haga falta, sin pasar por el cast del modelo.

Además, la fila de la transacción se bloquea (`lockForUpdate`) y la solicitud se vuelve a leer antes de decidir. Si las aprobaciones de la orden vigente y de una reemplazada llegan a la vez y la vigente entra primero, la reemplazada espera, ve la solicitud ya autorizada y no la toca. El orden contrario no queda cubierto, igual que antes de este cambio: la orden vigente nunca revisó el estado. Eso, Prami y el resto se resuelven con una tabla de órdenes, en un PR aparte.

El aviso con la orden vigente no cambia.

## Cómo se comprobó

- `tests/Feature/MeddipayWebhookTest.php` sobre esta rama (base `main`), 10 de 10:
  - orden vigente;
  - orden reemplazada que autoriza;
  - orden desconocida;
  - cédula de otro cliente;
  - aviso sin cédula;
  - orden de otra solicitud del mismo cliente;
  - rechazo de una orden reemplazada;
  - aprobación con la solicitud ya autorizada;
  - aprobación con la solicitud negada (se aplica);
  - aprobación con la solicitud cancelada (no se toca).

  Con el controlador de `develop` fallan justo las de órdenes reemplazadas.
- En local, contra el servidor real, con una solicitud con dos órdenes de Meddipay y la transacción con la segunda, como el caso de Pullman:
  - orden desconocida: 404, la solicitud sin cambios;
  - primera orden con la cédula de otro cliente: 404, sin cambios;
  - primera orden «Rechazado»: 200, sigue en «Seleccionó entidad» con la segunda orden;
  - primera orden «Aprobado»: 200, pasa a «Autorizada» con número de solicitud de Meddipay, 1.529.000 pesos y la primera orden en la transacción;
  - segunda orden «Aprobado» con la solicitud ya autorizada: 200, sin cambios y con el log de posible crédito doble.

## Qué no entra

- Las solicitudes que ya quedaron mal se arreglan aparte, con Meddipay y operaciones.
- Prami usa el mismo reemplazo de orden. Desde octubre solo perdió rechazos y procesos sin terminar, así que queda fuera.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
