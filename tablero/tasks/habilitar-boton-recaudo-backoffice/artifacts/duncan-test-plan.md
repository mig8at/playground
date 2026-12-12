# Plan de prueba con Duncan · «Pagos en caja» por punto de venta

Armado el 2026-12-11. Ambiente: **dev** (el portal del comercio corre `develop`; legacy-application no tiene qa). El
backoffice de dev ya trae el interruptor y su texto nuevo.

## Qué se prueba

Cada punto de venta tiene en el backoffice el interruptor **«Pagos en caja»** («Recibe pagos» / «No recibe pagos»).
Apagado, quien cobra en ese punto de venta no ve **«Registrar Pago»** en el detalle de un crédito Creditop X del portal
del comercio, y si lo envía igual, se rechaza. **Manda el punto de venta de quien cobra, no el de la venta.** Si quien
cobra no tiene un punto de venta propio (un administrador del comercio), manda el del crédito. El botón también sigue
pidiendo «Habilitar recaudo» de la entidad en el comercio, como antes.

## Dónde y con qué

| qué | dónde |
|---|---|
| backoffice (prender y apagar) | https://backoffice.dev.creditop.com → Comercios → **AP Pruebas** (94) → Puntos de venta |
| portal del comercio (ver el botón) | https://aliados.dev.creditop.com/login-comercial |
| crédito de prueba | **505634** (CrediPullman, al día), vendido en el punto de venta **2192** (`b036610aa-fake`) → https://aliados.dev.creditop.com/solicitudes-originadas/505634 |
| quien cobra CON punto de venta propio | `miguel8a@creditop.com` (sede **390** «Amoblando principal»). La maneja Miguel: la contraseña no se comparte |
| quien cobra SIN punto de venta propio | `duncan.estrada+usuarioAdminpullman@creditop.com` (administrador de AP Pruebas, sin sede asignada, con permiso de registrar pagos) |

Sin comprobar todavía: que la cuenta de administrador de Duncan abra ese crédito en el portal (es de otro perfil que la de Miguel). Si no lo ve, los casos 4 y 5 se hacen con un crédito que sí vea.

Antes de empezar: las sedes **390** y **2192** en «Recibe pagos». Dos ventanas, una con el backoffice y otra con el
portal; después de cada cambio en el backoffice, **recargar** el detalle del crédito en el portal.

## Casos

| # | quién mira el portal | 390 (donde cobra Miguel) | 2192 (donde se vendió) | se espera |
|---|---|---|---|---|
| 1 | Miguel | prendida | prendida | se ven «Enviar Link De Pago» y **«Registrar Pago»** |
| 2 | Miguel | **apagada** | prendida | **no** se ve «Registrar Pago» (sólo «Enviar Link De Pago») |
| 3 | Miguel | prendida | **apagada** | **sí** se ve «Registrar Pago»: la venta no manda |
| 4 | Duncan (sin sede) | cualquiera | prendida | se ve «Registrar Pago» |
| 5 | Duncan (sin sede) | cualquiera | **apagada** | **no** se ve: sin sede propia manda la del crédito |
| 6 | Miguel o Duncan | — | — | con el botón a la vista, abrir el diálogo de pago, **apagar** la sede que manda en el backoffice y enviar el pago: sale «Este punto de venta no recibe pagos en caja. Si debería recibirlos, pídele a tu KAM que lo habilite.» y **no** aparece un pago nuevo en la tabla |
| 7 | Miguel o Duncan | prendida | prendida | registrar un pago chico (por ejemplo $10.000): se registra como siempre (que nada se rompió) |

En el backoffice, de cada cambio:
- la confirmación dice «Pagos en caja · Se apaga» o «Se prende», con el punto de venta correcto;
- al recargar la ficha, el interruptor sigue como quedó;
- apagar un punto de venta no cambia los otros;
- el texto de ayuda habla de «quien cobra en este punto de venta».

Para mirar y anotar, sin que bloquee: si el historial del comercio muestra quién cambió el interruptor («Queda registrado
a tu nombre en el historial»).

## Al terminar

Dejar 390 y 2192 en «Recibe pagos». Se comprueba con que ninguna sede quede apagada:

```sql dev
SELECT id, name FROM allied_branches WHERE enable_payment_registration = 0
```
Resultado esperado: ninguna fila.

Los casos 6 y 7 escriben en la base compartida de dev (el 7 deja un pago registrado en el crédito de prueba, como
cualquier prueba de pagos); el resto sólo cambia el interruptor y se deshace al prenderlo.

## Lo que no entra

- La vista del admin de Creditop: no respeta el interruptor (decisión pendiente con Oscar).
- Producción: falta correr la migración cuando lab pase a main (a mano, Oscar o Laura).
- Apagar por canal (todas las tiendas en línea de una vez): pregunta abierta con Viviana.
