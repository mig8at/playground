feat(backoffice): «Pagos en caja» en la ficha del punto de venta

## Qué y por qué

El KAM prende o apaga, por punto de venta, la opción de que el comercio registre en caja los pagos de cuotas de Creditop X. Apagado, el portal del comercio no muestra «Registrar pago» para los créditos de ese punto de venta. Lo pide cada comercio; hoy sólo lo podía cambiar Tecnología.

**Va después del PR de legacy-backend** que agrega `enablePaymentRegistration` a la sección de puntos de venta. Sin él, el back descarta el campo al validar y el interruptor diría que guardó sin escribir nada; con él pero sin su migración, el back rechaza el guardado con un mensaje que lo dice. Que el portal del comercio lo respete va en el PR de legacy-application.

## Qué cambia

- `modules/backoffice/merchants/src/components/PointOfSaleEditor.tsx`: tarjeta «Pagos en caja» con el botón «Recibe pagos» / «No recibe pagos». Sale en la ficha del punto de venta y en la de la tienda en línea.
- `lib/domain/sections.schema.ts` y `ecommerce.schema.ts`: el campo, prendido por defecto si el back no lo manda.
- `lib/domain/branch-patch.ts`: se manda sólo si se tocó; un formulario que no lo trae nunca lo manda.
- `components/BranchDetailView.tsx` y `ConfigurarTienda.tsx`: lo cargan en el formulario.
- `lib/domain/section-diff.ts` (`branchFieldRow`): la fila de confirmación de un campo del punto de venta, que ahora usan la ficha del punto de venta y la de la tienda (`lib/use-merchant-ecommerce.ts`). «Pagos en caja» se confirma como «Se prende / Se apaga» en las dos.

## Cómo se comprobó

- `branch-patch.test.ts`: cuatro casos nuevos (apagar viaja como booleano, dejarlo igual no es cambio, un formulario sin el campo no lo manda, lo guardado sin el campo se lee prendido). Las pruebas del módulo pasan; los errores de tipos y los avisos de lint son los mismos que ya tiene la rama base.
- `section-diff.test.ts`: la fila de confirmación de «Pagos en caja» sale como interruptor que se apaga o se prende; los demás campos, como iban.
- En local contra el backend con este cambio (comercio 94, sede 563): la tarjeta aparece; apagar y guardar escribe 0 en esa sede y no toca otra; la ficha lo lee de vuelta («No recibe pagos»); prenderlo de nuevo muestra en la confirmación «Pagos en caja · Se prende» y deja 1.
