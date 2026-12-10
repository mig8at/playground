fix(payment-schedule): the terms screen opens on the term picked in the listing, in view

## Qué cambia y por qué

En originación delegada (riel 4, hoy Finandina y Credifamilia) la pantalla «Confirma tu plazo» ofrece todos los plazos de la entidad: con Finandina, de 6 a 36. Van en una fila que se desliza de lado, como está en el diseño. Pero la pantalla siempre arrancaba en el primer plazo (6), aunque el cliente hubiera elegido otro en el listado. En un celular, ese plazo, por ejemplo 36, quedaba fuera de la pantalla y la única pista de que había más era la barra de desplazamiento.

Ahora:
- la pantalla arranca en el plazo que el cliente eligió en el listado (`user_request.fee_number`), si está entre los que se ofrecen; si no, en el primero, como antes;
- la fila de plazos abre desplazada hasta ese plazo, para que se vea seleccionado sin buscarlo. Sólo se mueve la fila, no la página.

El diseño no cambia: misma fila con desplazamiento lateral y mismas tarjetas. Aplica a las dos versiones de la pantalla (la actual y la del rediseño).

## Qué se tocó

- `modules/loan-request-wizard/loan-origination/src/lib/domain/payment-schedule.entity.ts`: el esquema de la respuesta lee `userRequest.fee_number` (opcional; el backend ya lo manda).
- `modules/loan-request-wizard/loan-origination/src/components/PaymentSchedule.tsx`: la prop `selectedFeeNumber`, el plazo inicial y el desplazamiento al elegido (`initialTerm` y `scrollSelectedTermIntoView`).
- `modules/loan-request-wizard/loan-origination/src/components/PaymentScheduleScreen.tsx`: lo mismo en la pantalla del rediseño.
- `apps/loan-request-wizard/app/routes/payment-schedule.tsx`: pasa el plazo del listado a la pantalla.

## Cómo se comprobó

- En qa, el 2026-12-01, una solicitud de Finandina (505445) eligió 36 cuotas en el listado. La respuesta del plan de pagos trajo los 31 plazos y `userRequest.fee_number = 36`, pero la pantalla llegó con 6 seleccionado y el 36 fuera de la pantalla del celular (375 px).
- Con el cambio, en el componente renderizado a 375 px con esos 31 plazos y el 36 elegido: arranca en 36, la fila abre mostrándolo y el plan de pagos es el de 36 cuotas. Con dos plazos y sin plazo del listado se ve igual que antes, con el primero seleccionado.
- `pnpm turbo run build --filter=loan-request-wizard` pasa. Biome limpio en los cuatro archivos.
