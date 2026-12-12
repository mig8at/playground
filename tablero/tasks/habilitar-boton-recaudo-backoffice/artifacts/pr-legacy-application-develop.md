feat(creditopx): «Registrar pago» respeta el interruptor de pagos en caja del punto de venta

## Qué y por qué

Operaciones va a poder apagar, por punto de venta y desde el backoffice, que el comercio registre en caja los pagos de cuotas de Creditop X (lo pide cada comercio y lo cambia el KAM). El dato es `allied_branches.enable_payment_registration`, que crea y escribe legacy-backend. Este PR hace que el portal del comercio lo respete.

## Qué cambia

- `app/Support/AlliedBranches/BranchPaymentRegistration.php`: dice si el punto de venta donde se cobra recibe pagos en caja. **Manda el punto de venta de quien registra el pago** (`User::ownAlliedBranchId()`, el mismo que ya queda en `creditop_x_payment_register.received_allied_branch_id`), no el de la venta: un crédito vendido en una sede se puede pagar en otra. Si quien registra no tiene un punto de venta propio, se usa el del crédito. Lee la fila entera: sin la columna (la migración vive en legacy-backend) o sin punto de venta, la respuesta es «sí», que es como nacen todos.
- `app/Http/Controllers/Customer/CreditopXRequestHistoryController.php`:
  - `show`: lo suma a `enableCollection`, el mismo dato que ya esconde «Registrar pago»;
  - `registerPayment` (también el pago a un cupo rotativo) y `storePending`: con el punto de venta apagado, devuelven el error «Este punto de venta no recibe pagos en caja. Si debería recibirlos, pídele a tu KAM que lo habilite.» sin registrar nada.
- La vista del admin de Creditop no cambia.
- La columna (booleana, 1 por defecto) la crea la migración del PR de legacy-backend; acá sólo se lee.
- **Cómo se combina:** «Registrar pago» se muestra sólo si están prendidos los dos, «Habilitar recaudo» de la entidad en el comercio (como hoy) y el del punto de venta donde se cobra.

Puede desplegarse en cualquier orden respecto del PR de legacy-backend: sin la columna, todas las sucursales se leen como que reciben pagos.

## Cómo se comprobó

- `tests/Unit/Support/BranchPaymentRegistrationTest.php` (6 pruebas): punto de venta prendido y apagado; vendido en uno y cobrado en otro, en los dos sentidos, y un cupo rotativo; quien cobra sin punto de venta propio (manda el del crédito); sin punto de venta o inexistente; y base sin la columna. Arma sus dos tablas en una sqlite en memoria propia, sin tocar la base de pruebas. Pasan.
- En local contra la base local, con el controlador real (crédito 468545 vendido en la sede 2319, quien cobra en la 2320): venta apagada y cobro prendido, `enableCollection = true`; venta prendida y cobro apagado, `enableCollection = false` y `registerPayment` devolvió el error sin registrar pagos (0 nuevos); quien cobra en la misma sede de la venta, prendida, `enableCollection = true`. Todo quedó como estaba.
- En pantalla, en local: con el punto de venta apagado desde el backoffice, el detalle del crédito ya no muestra «Registrar Pago» y el registro enviado igual se rechaza sin guardar nada; al prenderlo vuelve a aparecer.
