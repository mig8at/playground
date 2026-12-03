CORE-654: pestaña «Cambio de equipo» en la ficha del comercio

## Qué cambia y por qué

Una pestaña nueva en la ficha del comercio, en Operación, para cambiar el equipo de un crédito por garantía. Usa las rutas nuevas del backend (PR de legacy-backend de CORE-654).

- **Buscar** el crédito por el celular del cliente, el IMEI o el número de solicitud.
- **Ver** el estado del equipo en la plataforma de bloqueo: bloqueado, desbloqueado o con una orden pendiente que el teléfono aplica al conectarse.
- **Los campos:** el IMEI actual (deshabilitado) y el nuevo, validado mientras se escribe (15 dígitos y dígito de control).
- **«Cambiar equipo»** manda el código al cliente. Con el código, «Confirmar el cambio» lo corre.
- **El flujo vertical** muestra los pasos en vivo: la pantalla lee el cambio cada medio segundo mientras corre.
  - Si algo falla, dice en qué paso se rompió, con el error de la plataforma.
  - Un paso que no corrió dice por qué: no hacía falta (sin mora) o el cambio se cortó antes.
  - Abajo, lo que se deshizo o falta deshacer.
- **Si quedó algo pendiente** (liberar el anterior o deshacer), lo dice. Hay un botón para reintentar ahora, y la pantalla relee el cambio cada 15 s para mostrar cuando el reintento automático del backend lo resuelve.
- **Al abrir el crédito se retoma su último cambio** si sigue abierto: esperando el código, corriendo en otra pestaña, pendiente o a medias.
- **Muestra el estado real del cambio.**
  - Confirmar contesta 2xx también cuando el cambio falló, con el cambio y sus pasos; así la pantalla muestra dónde se rompió.
  - Si la respuesta se corta (timeout), se vuelve a leer el cambio: pudo haber corrido igual.
  - Una lectura vieja del sondeo no pisa la que ya se mostró.

## Qué se tocó

- `modules/backoffice/merchants/src/components/DeviceSwapSection.tsx`: la pestaña.
- `modules/backoffice/merchants/src/lib/domain/device-swap.ts`: esquemas, validación del IMEI, el flujo y los desenlaces; con tests en `device-swap.test.ts`.
- `modules/backoffice/merchants/src/lib/navigation/merchant-tab.ts`, `MerchantDetailView.tsx`, `lib/index.ts`: la pestaña en la ficha.
- `apps/backoffice/app/providers/merchants/device-swap.ts` y `merchants-data-provider.ts`: las rutas, por el mismo proxy que el resto de la ficha.

## Cómo se comprobó

- **Tests, formato y build:** 14 tests de dominio (validación del IMEI, estados del flujo, deshacer pendiente, lecturas viejas del sondeo); biome sin errores; `pnpm turbo run build --filter=backoffice...` pasa.
- **En local**, contra el backend de la rama y un simulador de la plataforma de bloqueo:
  - un cambio completo;
  - una falla al registrar el nuevo;
  - la liberación pendiente en mora, que la pantalla mostró resuelta sola cuando el reintento del backend la completó;
  - un deshacer pendiente que se completó con «Reintentar deshacer ahora» y el reintento automático;
  - un cambio pedido desde otra sesión, que la pantalla retomó al abrir el crédito con la caja del código.

## Orden de despliegue y permisos

1. **Backend:** el PR de legacy-backend de CORE-654, con su migración.
2. **API gateway del backoffice:** las ocho rutas nuevas, detrás del autorizador.
3. **Permisos:** `merchant:view_devices` (ver) y `merchant:swap_device` (cambiar) en el catálogo y en los roles que decida producto.
4. **Front:** este PR.

⚠ **Este PR todavía no esconde la pestaña ni los botones por permiso.** Mientras las rutas no estén publicadas en el gateway, la pestaña no puede hacer nada fuera de local. Cuando se publiquen, si el permiso todavía no está en el front, cualquiera que vea la ficha del comercio vería la pestaña: el autorizador del gateway igual rechaza a quien no tenga el permiso.

Lo de esconderla se agrega en este mismo PR antes de mergear, o en uno inmediato, cuando el permiso exista en el catálogo. Si se cablea antes, la pestaña queda escondida para todos.

## Pendiente

- **Esconder la pestaña y los botones según permiso** y traducir los nombres de los dos permisos.
- **La forma de la pantalla**, a revisar con producto.
