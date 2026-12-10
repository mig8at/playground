# Un comercio de prueba en QA, con su entidad CreditopX

Dos archivos y cuatro comandos. Arman:

- la entidad **«Prueba Miguel X»** (riel 2, Colombia, $300.000 a $5.000.000 en 3, 6, 9 o 12 cuotas, tasa 1,9 % N.M.,
  corte quincenal, validación AWS, cobro por Creditop), con la política dura y los perfiles copiados de «Rogans X 0%
  Interés» (148 en dev: la que tiene perfil Premium Plus, sin el que no se guardan reglas);
- el comercio **«Tienda Prueba Miguel»** con la sede física «Sede Centro» (Bogotá), la tienda VTEX «Tienda Online»,
  la entidad prendida en las dos, el asesor de prueba, los dos flags de F-252 y DataCrédito siempre.

Ensayado en local el 2026-12-10: la entidad quedó en 221 y el comercio en 555 (y 556), los dos en 26/26 con un solo
`apply`, y el caso del asesor cerró en 11 con la entidad nueva (solicitud 468547).

## En QA

Escribe en la base compartida de dev, qa y staging: la variable se exporta a mano.

```bash
export I_KNOW_THIS_TOUCHES_SHARED_DEV=1
```

```bash
bin/bo lender create bo/examples/qa-prueba/lender.json --env dev
```

```bash
bin/bo apply bo/examples/qa-prueba/merchant.json --env dev
```

El token de la tienda VTEX queda en el portapapeles de la Mac que lo corre: se ve una sola vez.

```bash
bin/bo test-advisor password 'Tienda Prueba Miguel' --env dev
```

En dev el asesor de prueba queda con la clave compartida del ambiente (no se muestra); en un ambiente sin clave
compartida, la nueva queda en el portapapeles. El correo lo dice `bin/bo test-advisor show 'Tienda Prueba
Miguel' --env dev`. Los dos comandos de arriba se pueden correr otra vez: sólo hacen lo que falta.

Antes, `--dry` en cualquiera de los dos dice qué haría sin escribir (probado contra dev: 7 cambios la entidad, 12 el
comercio).

## Lo que dio en QA (2026-12-10)

Los corrió Miguel: entidad **222**, comercio **373** con la sede 2270, la tienda 2271 (VTEX), y el asesor de prueba
`c1d1c9d29-fake@creditop.com` (con acceso en Cognito, clave compartida del ambiente) con sus dos pdv: el físico 2272 y,
en dev además, el ecommerce de prueba 2273. La salud dio 25/26: ese 2273 nació sin dirección. `apply` ahora se la pone
(la URL de la primera tienda del archivo): volver a correr el `apply` de arriba lo dejó en 26/26 (un solo cambio).

## El caso en QA (2026-12-10)

`make harness-case CASES='Tienda Prueba Miguel' TARGET=qa CLOSE=1 LAMBDA=1`: canal asesor, el listado trajo sólo la 222
y cerró en 11 (solicitud 505620, 53 s), con pagaré y plan de pagos en S3. La entidad firma por las plantillas: no le
hizo falta proyecto del pdf-mapper.

Dos avisos que no son de esta entidad:

- «Credencial de lender ausente» en la tabla `logs`: es sólo un rastro (el flujo sigue igual) y sale en casi toda
  CreditopX (199 solicitudes de riel 2 en QA en 30 días, y también en el caso local).
- Loki: el correo de la notificación y del comprobante no salió porque SES no tiene verificado el correo de prueba.

## Lo que no se probó en QA

- **La tienda.** Existe con su token y la entidad prendida, pero no se corrió un pedido por ella.
