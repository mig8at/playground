fix(backoffice): con un código equivocado, el error sale en el acto y el flujo no se pinta en curso (CORE-654)

## Qué cambia y por qué

En la pestaña «Cambio de equipo» de la ficha del comercio, al confirmar con un código equivocado la pantalla se quedaba
varios segundos en «Cambiando…» y pintaba el paso «Revalidar el crédito» en curso antes de mostrar «El código no
coincide.». Parecía que el cambio había arrancado, y no: el backend compara el código antes de tocar el crédito o la
plataforma de bloqueo y contesta 422 al instante.

La espera era del front. Ante cualquier error del confirmar, la pantalla hacía la recuperación pensada para una respuesta
cortada (volver a leer el cambio y refrescar el detalle del equipo, que consulta la plataforma de bloqueo) antes de soltar
el botón, y el flujo pintaba el primer paso en curso sólo porque la pantalla esperaba.

- El error del proveedor del cambio de equipo guarda el código HTTP (`statusCode`, el campo del HttpError de Refine).
- Con un 4xx (el backend rechazó ese pedido antes de correr nada y dijo por qué: código equivocado, vencido, el cambio ya
  no espera el código) el botón se suelta en el acto y sólo se relee el cambio, para que se vean los intentos. Con un 409
  puede estar corriendo otra confirmación del mismo crédito: la relectura y el sondeo lo muestran. La relectura no pisa
  el estado si mientras tanto se descartó el cambio o se pidió otro. Sin código HTTP (un timeout, la red) o con
  un 5xx sigue la recuperación de antes, porque el cambio pudo haber corrido.
- `flowOf` pinta un paso en curso sólo cuando el cambio ya está en `processing` o `releasing`.

## Archivos

- `apps/backoffice/app/providers/merchants/device-swap.ts`
- `modules/backoffice/merchants/src/components/DeviceSwapSection.tsx`
- `modules/backoffice/merchants/src/lib/domain/device-swap.ts` y su prueba

## Cómo se comprobó

- En qa, el 2026-12-10, sobre el crédito 505622 de CeluTest: con el código 111111 la pantalla mostró «Cambiando…» y
  «Revalidar el crédito» en curso unos segundos antes del error; el cambio siguió esperando el código (un intento fallido
  en `device_swaps`) y con el código correcto se completó. Leer el detalle del equipo tardó entre 1,6 y 2,8 s y leer el
  cambio 1,2 s, que es lo que sumaba la espera.
- Pruebas de `device-swap.test.ts` (29, todas pasan): con el cambio en `pending_otp` y la pantalla esperando no se pinta
  nada en curso; en `processing` el primer paso sí; un 422 y un 409 son rechazos, un 502 o un error sin código no.
- `pnpm turbo run build --filter=backoffice` pasa.
- No se probó en el navegador con este cambio: falta ver en qa que el error salga en el acto.
