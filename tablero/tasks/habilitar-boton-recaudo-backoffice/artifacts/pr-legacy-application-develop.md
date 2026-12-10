feat(creditopx): «Registrar pago» respeta el interruptor de pagos en caja del punto de venta

## Qué y por qué

Operaciones va a poder apagar, por punto de venta y desde el backoffice, que el comercio registre en caja los pagos de cuotas de Creditop X (lo pide cada comercio y lo cambia el KAM). El dato es `allied_branches.enable_payment_registration`, que crea y escribe legacy-backend. Este PR hace que el portal del comercio lo respete.

## Qué cambia

- `app/Support/AlliedBranches/BranchPaymentRegistration.php`: dice si la sucursal de un crédito recibe pagos en caja. Lee la fila entera: sin la columna (la migración vive en legacy-backend) o sin sucursal, la respuesta es «sí», que es como nacen todas.
- `app/Http/Controllers/Customer/CreditopXRequestHistoryController.php`:
  - `show`: lo suma a `enableCollection`, el mismo dato que ya esconde «Registrar pago»;
  - `registerPayment` y `storePending`: con la sucursal apagada, devuelven el error «Este punto de venta no recibe pagos en caja. Si debería recibirlos, pídele a tu KAM que lo habilite.» sin registrar nada.
- La vista del admin de Creditop no cambia.
- El pago a un cupo rotativo (sin una utilización puntual) no tiene un punto de venta del que leer el interruptor y sigue como hoy.
- La columna (booleana, 1 por defecto) la crea la migración del PR de legacy-backend; acá sólo se lee.
- **Cómo se combina:** «Registrar pago» se muestra sólo si están prendidos los dos, «Habilitar recaudo» de la entidad en el comercio (como hoy) y el del punto de venta del crédito.

Puede desplegarse en cualquier orden respecto del PR de legacy-backend: sin la columna, todas las sucursales se leen como que reciben pagos.

## Cómo se comprobó

- `tests/Unit/Support/BranchPaymentRegistrationTest.php` (4 pruebas): sucursal prendida, apagada, sin sucursal o inexistente, y base sin la columna. Arma sus dos tablas en una sqlite en memoria propia, sin tocar la base de pruebas. Pasan.
- En local contra la base local, con el controlador real (crédito 468545, sucursal 2319): prendida, `enableCollection = true`; apagada, `enableCollection = false`; `registerPayment` con la sucursal apagada devolvió el error y los pagos registrados del crédito siguieron en 0. Falta verlo en pantalla con un usuario de comercio que tenga el permiso de registrar pagos.
