# Segunda parte: el cambio de equipo en el backoffice (CeluTest, QA)

Fecha: 2026-12-10.

Duncan, gracias por las cuatro compras. Las cuatro quedaron en Autorizada (11), pero sus IMEI no se pudieron activar en
Trustonic: quedaron registrados «sin activar» porque ningún teléfono real se conecta con ellos. Con un equipo así la
plataforma no deja hacer el cambio. Por eso Miguel le puso a cada crédito un IMEI que ya está **activo (listo)** en
Trustonic. Ese es el «equipo actual» que vas a ver ahora en cada crédito.

## Los créditos y los IMEI

| compra | solicitud | cliente | celular | IMEI actual (listo en Trustonic) | IMEI nuevo (el que escribes) |
|---|---|---|---|---|---|
| 1 | 505621 | DUNCAN PRUEBA UNO | 3001110001 | 359257860401622 | 359257863727320 |
| 2 | 505622 | DUNCAN PRUEBA DOS | 3001110002 | 350009770247507 | 350009778294733 |
| 3 | 505623 | DUNCAN PRUEBA TRES | 3001110003 | 350032462504043 | 350032466701611 |
| 4 | 505624 | DUNCAN PRUEBA CUATRO | 3001110004 | 352007320905309 | 352007328351696 |

De reserva, por si uno falla o quieres repetir una prueba: 359257865999497 y 350009775047654. Los IMEI nuevos los
revisamos hoy: ninguno es el equipo de otro crédito ni está registrado en la plataforma.

## Paso a paso

1. Entra al backoffice de desarrollo: **https://backoffice.dev.creditop.com**, con tu usuario de siempre.
2. Menú **Comercios** → busca **CeluTest** (comercio 372) y ábrelo.
3. En la ficha del comercio, en el grupo **Operación**, entra a la pestaña **«Cambio de equipo»**.
4. En el buscador escribe el **celular del cliente** (también sirve el IMEI actual o el número de la solicitud) y elige
   el crédito.
5. Revisa lo que muestra antes de cambiar nada: el cliente, el IMEI actual y el **estado del equipo en la plataforma**.
   Debe salir activo y listo.
6. En **IMEI nuevo** escribe el de la tabla. La pantalla lo revisa mientras escribes: anota lo que diga.
7. Toca **«Cambiar equipo»**. Se le manda un **código** al cliente por WhatsApp y SMS. Como los celulares son de prueba,
   el código sale en Slack **#qa-messages**. Si no aparece en un par de minutos, avísanos en el grupo y te lo pasamos.
8. Escribe el código en **«Código»** y toca **«Confirmar el cambio»**.
9. Mira el **flujo de pasos** mientras corre. Debe terminar en **«Cambiado»**, con el IMEI nuevo en el crédito.

## Qué probar, además del camino feliz

Hazlo en este orden y anota lo que ves en cada uno (captura y hora):

- **Compra 1:** el camino feliz, de punta a punta.
- **Compra 2:** primero un **código equivocado** (por ejemplo 111111): debe decir que el código no coincide. Después el
  correcto.
- **Compra 3:** escribe como IMEI nuevo **uno que ya es de otro crédito** (por ejemplo el actual de la compra 4,
  352007320905309): la pantalla debe frenarlo antes de mandar el código. Después haz el cambio con el de la tabla.
- **Compra 4:** el camino feliz, y al final revisa el **historial** («Cambios de equipo de este crédito»).

## Qué nos cuentas

Por cada compra: la solicitud, la hora, el estado final que mostró la pantalla y una captura. Cualquier mensaje raro,
botón que no responde o paso que quede en rojo, mándalo en el grupo **#cambio-de-equipo** apenas pase, con la captura:
lo revisamos en el momento.

⚠ Cada cambio libera de verdad el equipo anterior en la plataforma de pruebas y no se puede deshacer. Por eso cada
crédito tiene su IMEI listo: no hagas dos cambios seguidos sobre el mismo crédito sin avisarnos, porque el segundo ya no
tendría un equipo listo.
