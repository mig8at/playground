fix(partner): explicar por qué un asesor no puede gestionar una solicitud

## Qué cambia y por qué

Cuando un asesor elige una entidad de gestión manual (por ejemplo, Efectivo o Tarjeta), el wizard lo lleva a la pantalla para gestionar la solicitud. Esa pantalla rechaza al asesor si su usuario es de otro comercio que el de la solicitud, o si la solicitud la creó otro asesor y él no puede ver todas las del comercio. Hasta ahora el rechazo decía sólo «No tienes acceso a esta solicitud», sin el motivo ni qué hacer.

Pasó en producción el 15 de diciembre en Elite Vacances: la solicitud se hizo en una sucursal de ese comercio con un usuario de asesor de otro comercio. El wizard lo dejó llegar hasta elegir Tarjeta, y la pantalla de gestión lo frenó con ese mensaje genérico.

Ahora el mensaje dice el motivo, y el código sigue siendo 403:

- **Otro comercio, y la solicitud la creó ese mismo asesor** (el caso de Elite Vacances): «Esta solicitud es del comercio X y tu usuario es de Y. Ingresa con un usuario de X para gestionarla.»
- **Otro comercio, y la solicitud no la creó ese asesor:** «Esta solicitud es de otro comercio. Ingresa con un usuario del comercio de la solicitud para gestionarla.» No se nombra el comercio, para no decirle a un usuario de otro comercio de quién es una solicitud ajena. Lo mismo si falta el nombre de alguno de los dos comercios.
- **Mismo comercio, pero la creó otro asesor:** «Esta solicitud la creó otro asesor y tu usuario solo puede gestionar las suyas.» Los usuarios de las sucursales que pueden ver todas las solicitudes del comercio siguen entrando como antes.

El mismo rechazo por otro comercio se usa al ver, al actualizar y al retomar una solicitud (`show`, `update` y `resolveNextStep`). El front no cambia: ya muestra el mensaje que manda el backend.

## Qué se tocó

- `Modules/Partner/App/Services/UserRequestManagementService.php`: dos métodos privados arman los dos rechazos y reemplazan los cuatro mensajes genéricos.
- `Modules/Partner/tests/Unit/RequestAccessDenialTest.php` (nuevo): 5 pruebas sin base de datos.

## Cómo se comprobó

- Las pruebas nuevas y las que ya tenía el servicio: 10 de 10. Sin el cambio, las nuevas fallan.
- En local, con un comercio armado como el de producción (Efectivo y Tarjeta asignados a la sucursal), el asesor de prueba del comercio eligió Efectivo:
  - con su usuario en el comercio, la pantalla de gestión carga la solicitud, igual que antes;
  - con su usuario pasado a otro comercio, antes la pantalla decía «No tienes acceso a esta solicitud»; ahora dice «Esta solicitud es del comercio On Vacation y tu usuario es de Amoblando Pullman. Ingresa con un usuario de On Vacation para gestionarla.»

## Fuera de alcance

Que un asesor pueda crear una solicitud en una sucursal de otro comercio sigue igual; este cambio sólo aclara el rechazo.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
