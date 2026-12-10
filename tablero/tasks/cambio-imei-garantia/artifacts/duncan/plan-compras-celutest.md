# Cuatro compras con IMEI en CeluTest (qa)

Duncan, este es el plan para la primera parte de las pruebas del cambio de equipo: **cuatro compras de un celular a
crédito en CeluTest, cada una hasta Autorizada (11)**. Cuando tengas las cuatro, nos avisas en el grupo y seguimos con
el cambio de equipo en el backoffice, sobre esos créditos.

Esta guía reemplaza la de ayer (`guia-celutest-qa.md`): trae los correos, el monto correcto y cómo destrabarte solo.

## El comercio

| | |
|---|---|
| Front | https://originaciones-qa.dev.creditop.com, canal **asesor** |
| Comercio | **CeluTest** (id 372), Colombia, celulares |
| Asesor | `c5c9fb3dc-fake@creditop.com`, sucursal `5c9fb3dc`, con la clave compartida de los asesores de prueba (la que ya tienes) |
| Entidad | **CREDIMOVIL**, la única. Es la que registra el equipo en la plataforma de bloqueo (Trustonic) |
| Monto | **$1.500.000**, el máximo de CREDIMOVIL. Si pones más, el crédito queda en $1.500.000 igual |
| Plazo | **12 o 16** cuotas |

Revisado hoy con los comandos del backoffice: CREDIMOVIL está prendida en la sucursal, el bloqueo de equipos está
prendido con su cuenta, y «Pedir fecha de expedición» y «Pedir información laboral» están prendidos.

## Las cuatro compras

Una fila por compra. Usa los datos **tal cual**: el nombre y la cédula se comparan con lo que contestan las centrales.

| # | Cédula | Nombre completo | Correo | Celular | IMEI |
|---|---|---|---|---|---|
| 1 | 1065534191 | DUNCAN PRUEBA UNO | duncan.estrada+compra1@creditop.com | 3001110001 | 359257861495870 |
| 2 | 1010978484 | DUNCAN PRUEBA DOS | duncan.estrada+compra2@creditop.com | 3001110002 | 350009776205855 |
| 3 | 1045933182 | DUNCAN PRUEBA TRES | duncan.estrada+compra3@creditop.com | 3001110003 | 350032467075304 |
| 4 | 1022198953 | DUNCAN PRUEBA CUATRO | duncan.estrada+compra4@creditop.com | 3001110004 | 352007322649442 |
| reserva | 1061719231 | DUNCAN PRUEBA CINCO | duncan.estrada+compra5@creditop.com | 3001110005 | 359257869695315 |

- Ninguna cédula ni correo existe en qa, y ningún crédito tiene esos IMEI.
- Los correos con `+` llegan a tu bandeja. Igual, en qa los correos de la solicitud no salen (el servicio de correo
  no tiene verificadas esas direcciones): no esperes nada por correo.
- Los códigos (OTP) que se le mandan al cliente salen en Slack **#qa-messages**.
- **Cada IMEI sirve una sola vez.** No te inventes uno: la plataforma de bloqueo de qa es la real de pruebas y rechaza
  un IMEI que no conoce. Si uno falla, usa el de la reserva y avísanos.

## Antes de cada compra: cargar la persona en las centrales

En qa, Ágil Data, Mareigua y Experian las contesta un **mock** (una lambda). Si no se le carga nada, contesta siempre
la misma persona (JUAN CARLOS PEREZ GOMEZ), y la identidad falla porque el nombre no coincide con el que escribes.

**Puedes cargarla tú**, con el archivo adjunto `cargar-centrales.mjs` (no tiene dependencias, pide Node 18 o más):

```bash
node cargar-centrales.mjs 1065534191 --name "DUNCAN PRUEBA UNO"
```

Tarda unos 5 segundos y debe terminar así:

```
  Ágil Data ✓ DUNCAN PRUEBA UNO · Empleado · 2500000 · 13 meses · 10/10 lecturas
  Mareigua ✓ 2500000 · 13 meses · 10/10 lecturas
  Experian ✓ score 700 · 1 consulta(s) · 1 tarjeta(s) · mora 0 · negativos 0 · 4/4 lecturas
  ✓ listo: arranca la compra ya
```

Carga lo que CREDIMOVIL aprueba: empleado, ingreso $2.500.000, score 700, sin reportes negativos.

- ⚠ **Córrelo justo antes de cada compra**, no todas de una vez: la lambda guarda lo cargado en memoria y lo pierde al
  rato.
- Si algo sale con ✗, vuelve a correrlo. Si sigue, escríbenos «voy con la N» y la cargamos nosotros.
- Para probar otro perfil (por ejemplo, otro ingreso): `--income 1800000`, `--score 650`, `--occupation Independiente`.

## La compra, paso a paso

1. Carga la persona (la sección de arriba).
2. Entra como el asesor de CeluTest y empieza una solicitud.
3. **Celular del cliente**: el de la fila. Valida el código que sale en #qa-messages.
4. **Datos personales**: cédula, nombre y correo de la fila. La **fecha de expedición**: cualquiera coherente (por
   ejemplo, 18 años después del nacimiento).
5. **Datos laborales**: **Empleado**, ingreso **2.500.000**, «¿tiene reportes negativos?» **No**.
   - ⚠ CREDIMOVIL exige situación laboral, ingresos y reportes. Si faltan o no cumplen, no aparece en el listado y la
     solicitud se queda en «Formulario de perfil» (9).
6. **Entidades**: **CREDIMOVIL**, monto **1.500.000**, cuota inicial en 0.
7. Fecha de pago y plazo (12 o 16).
8. **Validación de identidad**, si te la pide: ver la sección siguiente.
9. **Firma**: el código sale en #qa-messages. La solicitud queda en «Autorizado pendiente desembolso» (28).
10. **Pantalla del equipo (IMEI)**: el IMEI de la fila en los dos campos y el **mismo celular del paso 3** (el que
    escribas ahí reemplaza el del cliente). Toca «Confirmar».
11. Debe decir **«IMEI confirmado»**, y la solicitud queda **Autorizada (11)**.

Al terminar cada una, pásanos en el grupo **el número de solicitud y el IMEI**.

## Si te frena la validación de identidad

Hay dos validaciones distintas, y se destraban distinto:

**1. «Los datos no coinciden» o algo parecido justo después de los datos personales.** Es la comparación con las
centrales: la lambda olvidó a la persona. Vuelve a correr `cargar-centrales.mjs` con esa cédula y reintenta.

**2. Te pide fotos del documento y una selfie (validación con AWS), y no pasa o se queda esperando revisión.** Con
datos de prueba, la foto no va a coincidir con la cédula. Se aprueba a mano, como lo haría un analista:

- **En el backoffice** (backoffice.dev.creditop.com): **Usuarios** → busca la cédula → pestaña **Validación** →
  **Aprobar**. Le llega al cliente el enlace para seguir (en qa, a #qa-messages), o recarga la pantalla en el front.
- **Con una query**, si tienes la base de qa (es la base compartida de dev, qa y staging: con el `WHERE`, siempre):

  ```sql
  UPDATE users SET manual_validation = 1, last_validation = NOW() WHERE document_number = '1065534191';
  ```

  Vale 24 horas y es por persona. Después recarga la pantalla de la validación en el front.
- O escríbenos «identidad de la N» con el número de solicitud y lo hacemos nosotros.

No sabemos todavía si el canal asesor de CeluTest te va a pedir las fotos: nuestra compra de prueba (505613) pasó por
otro camino. **Si te la pide, cuéntanos en qué pantalla**: eso también nos sirve.

## Si se traba en otra parte

| Lo que ves | Qué es | Qué hacer |
|---|---|---|
| El listado sale vacío o sin CREDIMOVIL | Faltó un dato laboral, o la persona no estaba cargada | Revisa el paso 5, recarga la persona y reintenta; si sigue, pásanos la solicitud |
| Error al confirmar el IMEI | IMEI ya usado o mal escrito | Usa el de la reserva y dinos cuál falló |
| Cualquier otra cosa | — | La solicitud, la pantalla donde quedó y una captura. Lo miramos en los logs |

## Qué esperar, y lo que sigue

Los IMEI son de prueba: ningún teléfono se conecta, así que en el backoffice (Comercios → CeluTest → Cambio de equipo)
vas a ver **«Enrolado → Sin activar»**. Es lo esperado.

Cuando tengas las cuatro compras en 11, escríbenos en el grupo con las cuatro solicitudes. Con eso arrancamos la
segunda parte: el cambio de equipo desde el backoffice sobre esos créditos.
