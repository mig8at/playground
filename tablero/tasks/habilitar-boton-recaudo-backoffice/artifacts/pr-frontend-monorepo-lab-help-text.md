fix(backoffice): «Pagos en caja» explica que manda el punto de venta donde se cobra

## Qué y por qué

El interruptor «Pagos en caja» de cada punto de venta (agregado en #1723) decía que, apagado, «Registrar pago» no aparece «para los créditos de este punto de venta». Con lo que confirmó Operaciones, el portal del comercio mira el punto de venta de **quien cobra**, no el de la venta: un crédito vendido en una sede se puede pagar en otra (Creditop-SAS/legacy-application#434). El texto de ayuda decía lo contrario.

## Qué cambia

- `modules/backoffice/merchants/src/components/PointOfSaleEditor.tsx`: el texto de ayuda del interruptor y el comentario que lo acompaña. Sólo texto; nada de la lógica ni del dato que se guarda.

Texto nuevo: «Si en este punto de venta el comercio recibe en efectivo y registra pagos de cuotas de Creditop X. Apagado, quien cobra en este punto de venta no ve «Registrar pago» en el portal del comercio, sin importar dónde se vendió el crédito.»

- «En efectivo»: así lo definió Operaciones; el pago en caja es la plata que el cliente lleva al punto de venta y el comercio registra en la plataforma.
- Quien registra pagos sin un punto de venta propio (un usuario que ve todo el comercio) sigue el interruptor del punto de venta del crédito; el texto habla del caso común, el de quien cobra en una sede.
- **Depende de legacy-application#434, todavía abierto:** hasta que se mergee, el portal no lee este interruptor y el texto describe lo que va a pasar, no lo que pasa hoy.

## Cómo se comprobó

- Lint del archivo, sin cambios. Ninguna prueba depende del texto.
- El comportamiento que describe se probó en local con el portal del comercio en la rama de legacy-application#434: con el punto de venta apagado desde el backoffice, el detalle del crédito no muestra «Registrar pago» y el registro enviado igual se rechaza sin guardar nada; al prenderlo vuelve a aparecer.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
