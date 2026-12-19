---
id: 159
title: "Ecommerce"
nivel: creditop
clase: proyecto
stage: evaluation
created: "2026-12-19T16:38:42-05:00"
knowledge: [ecommerce-context, ecommerce-store-api, ecommerce-platform-connectors]
jira: []
jira_title: ""
---

## Pendientes

**Frente: el monto de un pedido que entra por la URL se puede cambiar.**

- [x] Comprobar si el comprador puede cambiar el monto de un pedido que entra por la URL: sí, el backend acepta el
      cambio y pisa el total (corrido en local el 2026-12-19, ver la pila).
- [ ] Avisarle al equipo del hueco antes de tocar nada más. Termina con el aviso mandado y quién lo toma.
      Depende de: Miguel — revisar el texto del aviso.
- [ ] Preguntar a Refurbi, Pullman y Salitre si comparan el monto aprobado (`approvedAmount`) contra su pedido antes de
      despachar. Termina con sí o no por comercio.
- [ ] Probar la puerta de Corbeta (Alkosto, Alkomprar, K-TRONIX, Kalley), que tiene su propio controlador y no se
      probó. Termina con sí o no, corrido en local.
- [ ] Llevar un pedido cambiado hasta la aprobación en local y ver el aviso que sale a la tienda, con su monto.
      Termina con el cuerpo del aviso guardado en la pila.
- [ ] Proponer el arreglo y acordarlo con el equipo (ver «Cómo se ataca»). Termina con la propuesta elegida y su
      tarea con Jira.

## Objetivo

Lo que se trabaja de la vertical E-commerce, frente por frente, mientras cada uno no crece a su propia tarea. Los
frentes y su porqué están en la tarea #158 (ownership de la vertical); acá va el trabajo. El primer frente es de
seguridad: el monto de un pedido que llega por la URL se puede cambiar desde el navegador del comprador. Ese frente
termina cuando un pedido cambiado ya no se puede aprobar por un monto distinto al de la tienda, o cuando cada tienda
que entra por la URL compara el monto antes de despachar.

## El hallazgo

Hay dos formas de que un pedido llegue de la tienda:

- **El enlace de pago**: la tienda crea el pedido desde su servidor y el comprador sólo lleva una referencia. No se
  puede tocar.
- **La URL**: el pedido viaja dentro de la URL, en base64, junto al token de la tienda. El comprador lo tiene en su
  navegador.

En la URL, la única credencial es ese token, que viaja a la vista
([knowledge](knowledge:ecommerce-context#el-contrato-se-deserializa-despues-de-validar-la-credencial)). Si el comprador
decodifica el pedido, le cambia el total y lo vuelve a mandar con el mismo token y la misma clave de pedido, el backend
lo acepta y pisa el total en la misma fila. La firma del comercio no lo impide: sólo habilita entrar sin OTP, y una
versión sin firma la borra y el flujo sigue por OTP.

Al terminar, el aviso a la tienda lleva la clave de su pedido y el monto del crédito más la cuota inicial, que es el
monto cambiado. A las tiendas de desarrollo propio les llega como `approvedAmount`: sólo si su código lo compara contra
su pedido se dan cuenta. A WooCommerce sólo le llega el estado, así que no tiene con qué comparar.

Quién entra por la URL (producción, 90 días al 2026-12-19): Refurbi (unos 7.900 pedidos), Pullman (unos 1.600),
Salitre (unos 280), los de Corbeta por su propia puerta (sin probar) y, con WooCommerce, Amoblar y Colchones Ensueño.
La mitad de Refurbi ya entra por el enlace de pago.

## Cómo se ataca

Tres caminos, no excluyentes. Ninguno está elegido:

1. **Que el backend no acepte otro total para una clave de pedido que ya existe.** Es el arreglo más chico y cierra
   el caso medido, pero un pedido nuevo con una clave inventada no lo frena.
2. **Exigir la firma del comercio en la URL**, sobre el pedido entero, y rechazar sin firma. Necesita que cada tienda
   firme: ya existe el mecanismo (el secreto por sucursal), hoy se usa sólo para saltarse el OTP.
3. **Pasar las tiendas al enlace de pago**, donde el pedido nace en el servidor de la tienda. Refurbi ya lo usa para la
   mitad de sus pedidos.

Y, mientras tanto, que cada tienda compare el monto aprobado con su pedido antes de despachar.

## Lo que NO entra

- Los frentes y su porqué: viven en #158.
- La herramienta personal `ecommerce` de my-tools (#119).

## Cómo se comprueba

Desde `harness/`, contra local: manda un pedido de 2.000.000 y el mismo con el total en 200.000, y muestra lo que quedó
en la fila. Con el hueco abierto, las dos llamadas devuelven 200 con el mismo id y la fila queda en 200.000; arreglado,
la segunda tiene que fallar o dejar el total en 2.000.000.

    cd harness && E2E_TARGET=local node ../tablero/tasks/ownership-ecommerce/artifacts/probe-order-total-tamper.ts Refurbi

## Referencias

- #158: el ownership de la vertical y sus frentes (el sexto, seguridad).
- #99 auto ecommerce: la firma del comercio y el auto-onboarding sin OTP.
- [ecommerce-context](knowledge:ecommerce-context) y [ecommerce-store-api](knowledge:ecommerce-store-api).
