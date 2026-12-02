# Probar en qa: On Vacation por la línea de WhatsApp de Grupo Alianza

Desde el 2026-12-02 (PR legacy-backend #2176, ya desplegado en qa), los WhatsApp de On Vacation salen por su línea
propia, la de Grupo Alianza: **+57 312 777 2989, «Elite Vacances»**, y no por la línea principal de Creditop.

## Qué tiene que pasar

| mensaje | cuándo | sale de |
|---|---|---|
| código de verificación (OTP) | al registrar el celular | +57 312 777 2989 |
| complemento del OTP («Ingresa el código que recibiste…») | un segundo después | +57 312 777 2989 |
| seguir en el celular (botón «Continuar en mi celular») | si el cliente abre el enlace en un computador | +57 312 777 2989 |
| comprobante de desembolso (PDF) | al autorizar | +57 312 777 2989 |

Antes, todo esto salía de la línea principal (+57 316 936 5182). Los demás comercios siguen saliendo por la principal.

## Cómo probarlo

- Comercio **On Vacation** (335), sucursal del asesor de prueba **56fd30ab** (`b56fd30ab-fake`), asesor
  `c56fd30ab-fake@creditop.com`.
- Usá **tu celular real**, que NO esté en la lista de bypass de OTP de qa: con un número de bypass el backend no manda
  el código.
- Por el canal del asesor: monto, celular, OTP, datos personales y listado. Elegí la entidad **«On Vacation»**
  (CreditopX).
- Ojo con lo que se ve después de elegirla: el asesor cae en **«Gestión de solicitud»** (Aprobada / Negada…). No hay
  que marcar nada ahí: para esta entidad el backend no deja gestionarla a mano. **El cliente sigue en su celular** con
  el enlace que le llega por WhatsApp: confirmación, fecha del primer pago, plan, firma con OTP y «Autorizada».

## Ya corrido

Con el navegador del harness, por asesor, en qa: las solicitudes **505511** y **505512** llegaron a 11 en 12 pantallas.
Esas usaron el número de bypass, así que no mandaron los WhatsApp: los mensajes por la línea de Grupo Alianza se
probaron aparte, a un celular real (OTP, complemento, seguir en el celular y cambio de fecha), y llegaron.

## Lo que no es error

- En qa, Loki puede mostrar «Notification failed» / «Voucher generation failed» con «Email address is not verified»:
  es el SES de qa rechazando el correo de prueba. No afecta el estado 11.
