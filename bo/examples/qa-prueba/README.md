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

La clave del asesor de prueba queda en el portapapeles; el correo lo dice `bin/bo test-advisor show 'Tienda Prueba
Miguel' --env dev`. Los dos comandos de arriba se pueden correr otra vez: sólo hacen lo que falta.

Antes, `--dry` en cualquiera de los dos dice qué haría sin escribir (probado contra dev: 7 cambios la entidad, 12 el
comercio).

## Lo que no se probó en QA

- **La firma.** En local los documentos van por el mock del pdf-mapper y el harness le pone a la entidad su proyecto
  (`lenders.pdf_mapper_project_slug`). En dev, de 87 CreditopX activas sólo una tiene proyecto: las demás firman por
  las plantillas. El primer caso en QA dice si la entidad nueva firma.
- **La tienda.** Existe con su token y la entidad prendida, pero no se corrió un pedido por ella.
