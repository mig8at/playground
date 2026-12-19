---
id: 159
title: "Ecommerce"
nivel: creditop
clase: proyecto
stage: evaluation
created: "2026-12-19T16:38:42-05:00"
knowledge: [ecommerce-context, ecommerce-store-api, ecommerce-platform-connectors]
jira: []
jira_title: ""
---

## Pendientes

**Frente: la seguridad del canal.** Va como prioridades para la presentación del ownership (el lunes 22 o el viernes 26
de diciembre), no como alerta: el negocio ya conoce estos huecos, que salieron de priorizar la experiencia de compra
(decisión de Miguel, 2026-12-19, ver la pila). En la presentación se habla de los sistemas de seguridad que se van a
poner, no de los huecos uno por uno.

- [x] Comprobar si el comprador puede cambiar el monto de un pedido que entra por la URL: sí (local, ver la pila).
- [x] Comprobar si en la puerta de Corbeta se puede desviar el aviso: sí, también con un token inventado (local, ver la
      pila).
- [ ] Presentar las prioridades de abajo en la reunión del ownership. Termina con el orden acordado y un responsable
      por prioridad.
- [ ] **Prioridad 1 · Credenciales y llaves.** Cambiar la credencial del aviso a Corbeta, sacarla del código a un
      gestor de secretos y que la puerta de Corbeta valide el token de la tienda. Termina con la credencial vieja de
      baja y un pedido con token inventado rechazado (`artifacts/probe-corbeta-notice.sh`).
      Depende de: el equipo y Corbeta — quién emite la credencial.
- [ ] **Prioridad 2 · Pedidos que no se pueden alterar.** Que una clave de pedido no cambie de monto, y que las tiendas
      que entran por la URL pasen al enlace de pago o firmen el pedido. Antes, llevar en local un pedido cambiado hasta
      la aprobación y guardar el aviso que sale. Termina con la prueba del monto fallando
      (`../ownership-ecommerce/artifacts/probe-order-total-tamper.ts`).
- [ ] **Prioridad 3 · Avisos verificables.** Firmar el aviso a las tiendas, que su dirección sea un dato de la sucursal
      y no de la URL, y que cada tienda compare el monto antes de despachar (preguntar a Refurbi, Pullman y Salitre si
      ya lo hacen). Termina con avisos firmados y la respuesta de cada comercio.
- [ ] **Prioridad 4 · Identidad y señales de fraude.** Preguntar a ADO qué detecta de inyección de video, evaluar un
      segundo factor que no sea SMS para montos altos y proponer reglas de riesgo del pedido. Termina con lo que cubre
      ADO y una propuesta de reglas.
- [ ] **Prioridad 5 · Medir el fraude.** Que alguien marque los créditos con fraude y que el pedido guarde su historia
      (cada cambio de total). Termina con un número de fraude del canal y una alerta cuando un pedido cambia.
- [ ] Revisar qué estado le avisa `notifyStoreForUserRequest` a la tienda cuando la solicitud está en un estado sin
      equivalencia: en la prueba, una solicitud recién creada salió como `COMPLETED` (el valor por defecto). Termina
      con dónde se llama y si en producción puede pasar.

## Objetivo

Lo que se trabaja de la vertical E-commerce, frente por frente, mientras cada uno no crece a su propia tarea. Los
frentes y su porqué están en la tarea #158 (ownership de la vertical); acá va el trabajo. El primer frente es de
seguridad: el monto de un pedido que llega por la URL se puede cambiar desde el navegador del comprador. Ese frente
termina cuando un pedido cambiado ya no se puede aprobar por un monto distinto al de la tienda, o cuando cada tienda
que entra por la URL compara el monto antes de despachar.

## El hallazgo

Hay dos formas de que un pedido llegue de la tienda:

- **El enlace de pago**: la tienda crea el pedido desde su servidor y el comprador sólo lleva una referencia. No se
  puede tocar.
- **La URL**: el pedido viaja dentro de la URL, en base64, junto al token de la tienda. El comprador lo tiene en su
  navegador.

En la URL, la única credencial es ese token, que viaja a la vista
([knowledge](knowledge:ecommerce-context#el-contrato-se-deserializa-despues-de-validar-la-credencial)). Si el comprador
decodifica el pedido, le cambia el total y lo vuelve a mandar con el mismo token y la misma clave de pedido, el backend
lo acepta y pisa el total en la misma fila. La firma del comercio no lo impide: sólo habilita entrar sin OTP, y una
versión sin firma la borra y el flujo sigue por OTP.

Al terminar, el aviso a la tienda lleva la clave de su pedido y el monto del crédito más la cuota inicial, que es el
monto cambiado. A las tiendas de desarrollo propio les llega como `approvedAmount`: sólo si su código lo compara contra
su pedido se dan cuenta. A WooCommerce sólo le llega el estado, así que no tiene con qué comparar.

Quién entra por la URL (producción, 90 días al 2026-12-19): Refurbi (unos 7.900 pedidos), Pullman (unos 1.600),
Salitre (unos 280), los de Corbeta por su propia puerta (sin probar) y, con WooCommerce, Amoblar y Colchones Ensueño.
La mitad de Refurbi ya entra por el enlace de pago.

## Cómo se ataca

Tres caminos, no excluyentes. Ninguno está elegido:

1. **Que el backend no acepte otro total para una clave de pedido que ya existe.** Es el arreglo más chico y cierra
   el caso medido, pero un pedido nuevo con una clave inventada no lo frena.
2. **Exigir la firma del comercio en la URL**, sobre el pedido entero, y rechazar sin firma. Necesita que cada tienda
   firme: ya existe el mecanismo (el secreto por sucursal), hoy se usa sólo para saltarse el OTP.
3. **Pasar las tiendas al enlace de pago**, donde el pedido nace en el servidor de la tienda. Refurbi ya lo usa para la
   mitad de sus pedidos.

Y, mientras tanto, que cada tienda compare el monto aprobado con su pedido antes de despachar.

## Ideas para mejorar la seguridad (para luego)

Investigadas el 2026-12-19: lo que hacen otras empresas de pagos y de crédito en el checkout, aterrizado a lo que hay
hoy en Creditop. Las fuentes están en Referencias. Casi todas son documentación de las empresas o de proveedores de
antifraude: sirven como guía, no como cifra.

**1. Que el pedido no se pueda cambiar en el navegador**

La regla de fondo, en OWASP: el monto nunca se le cree al cliente; se calcula o se confirma en el servidor, y si tiene
que viajar por el navegador va firmado con un hash o un HMAC.

- **El pedido nace en el servidor de la tienda.** Klarna crea la sesión desde el servidor de la tienda, y Affirm
  autoriza con la llave privada de la tienda. En Creditop ya existe: el enlace de pago. La mitad de Refurbi lo usa.
  Llevar a todas las tiendas ahí cierra el hueco de raíz.
- **Firma obligatoria sobre todo el pedido.** Wompi exige una «firma de integridad»: un SHA256 de la referencia, el
  monto, la moneda y un secreto que sólo conoce la tienda. Sin firma válida no hay pago. En Creditop la firma existe
  (el secreto por sucursal), pero es opcional y sólo sirve para saltarse el OTP. Hacerla obligatoria en la URL, con
  fecha para que no se pueda reusar, es el mismo arreglo que Wompi.
- **Un pedido no cambia de monto.** Si llega otra versión de una clave de pedido que ya existe con otro total, se
  rechaza en vez de pisarla. Es lo más chico, pero no frena un pedido nuevo con una clave inventada.
- **El token de la URL no es un secreto.** Viaja a la vista, y en las sucursales creadas por las vías viejas se arma
  con el id del comercio, el hash y la fecha
  ([knowledge](knowledge:lender-credential-sources#el-token-de-una-tienda-ecommerce)). Si se mantiene la URL, rotarlo
  por uno aleatorio, que es lo que ya hace el backoffice nuevo.

**2. Que la tienda sepa que el aviso es nuestro y que el monto es el suyo**

- **Firmar el aviso.** Stripe y Shopify firman cada aviso con un HMAC del cuerpo, y Stripe le agrega la hora para que
  no se pueda repetir (la guía de OWASP para webhooks dice lo mismo). En Creditop el aviso a Shopify ya va firmado, pero
  a Refurbi, Pullman y Salitre va sin autenticación: cualquiera que sepa la dirección y una clave de pedido podría
  mandarle «aprobado» a la tienda.
- **Que la tienda compare el monto antes de despachar.** Affirm le pide a la tienda comparar el monto autorizado con
  el total de su pedido como paso obligatorio. VTEX, en Creditop, ya toma el desenlace consultando el estado y no del
  cuerpo del aviso. Las tiendas de desarrollo propio pueden hacer lo mismo con la consulta de estado que ya existe en la
  API de tienda. Va en la guía de integración (frente 3 de #158).
- **La dirección del aviso no la decide el comprador.** Hoy viaja en la URL y el backend la guarda tal cual; se
  registra si apunta adentro de la red, pero no se bloquea (CORE-1089). Debería ser un dato de la sucursal, configurado
  al darla de alta. En Corbeta ya está comprobado que pesa: la puerta no mira el token, y el aviso, con la credencial
  fija escrita en el código, le llega a la dirección que traiga la URL.

**3. Que quien compra sea quien dice ser**

- **La selfie ya no basta sola.** Los ataques que meten un video falso en la cámara (inyección, deepfakes) crecen: el
  WEF lo marca en su informe de 2026 y la norma de detección de vida (ISO/IEC 30107-3) no fue pensada para ellos. Lo
  recomendado es sumar a la selfie señales del dispositivo y de la integridad de la cámara. Pregunta para ADO: qué
  detecta de inyección.
- **El OTP por SMS es débil frente al cambio de SIM.** En Colombia el SIM swap se usa para pedir créditos a nombre de
  otro (Asobancaria). Para montos altos, un segundo factor que no sea SMS o una validación extra.
- **Señales del pedido.** Las que más se repiten: primera compra de alto valor en electrónica, dirección de envío
  distinta a la del titular (más si es un reenvío o una bodega), envío urgente, varias cédulas desde el mismo
  dispositivo o hacia la misma dirección, y cambios de dirección después de aprobar. Con eso se arman reglas y una
  revisión manual sobre un umbral; la tienda retiene el despacho un rato si se prende más de una.
- **La huella del dispositivo.** Ver si el mismo teléfono o computador aparece detrás de varias identidades es lo que
  delata al que vuelve con otra cédula.

**4. Saber cuánto fraude hay**

- **Que alguien marque el fraude.** El estado «Fraude» de CreditopX nunca se ha usado (#158). Sin eso no hay número
  para el frente 6.
- **Guardar la historia del pedido.** Hoy un cambio de total pisa la fila y no queda rastro: no se puede saber si ya
  pasó en producción. Guardar cada versión, o al menos la primera, y avisar cuando cambia (una señal de Sentinel).
- **Ensayarlo con Mimic.** Una identidad que no coincide, una selfie rechazada o un pedido cambiado, en qa y sin
  personas reales.

**Por dónde empezaría:** primero lo de Corbeta (comprobado: cambiar la credencial, sacarla del código y validar el token), luego
que un pedido no cambie de monto y que el aviso vaya firmado, y en paralelo llevar a las tiendas al enlace de pago.

## Lo que NO entra

- Los frentes y su porqué: viven en #158.
- La herramienta personal `ecommerce` de my-tools (#119).

## Cómo se comprueba

Desde `harness/`, contra local: manda un pedido de 2.000.000 y el mismo con el total en 200.000, y muestra lo que quedó
en la fila. Con el hueco abierto, las dos llamadas devuelven 200 con el mismo id y la fila queda en 200.000; arreglado,
la segunda tiene que fallar o dejar el total en 2.000.000.

    cd harness && E2E_TARGET=local node ../tablero/tasks/ownership-ecommerce/artifacts/probe-order-total-tamper.ts Refurbi

## Referencias

- #158: el ownership de la vertical y sus frentes (el sexto, seguridad).
- #99 auto ecommerce: la firma del comercio y el auto-onboarding sin OTP.
- [ecommerce-context](knowledge:ecommerce-context) y [ecommerce-store-api](knowledge:ecommerce-store-api).
- Cómo lo hacen otros: [Wompi, firma de integridad](https://docs.wompi.co/en/docs/panama/widget-checkout-web/) ·
  [Affirm, autorizar y comparar el monto](https://docs.affirm.com/developers/v1.0-Global-Integration/docs/authorize-and-capture-transactions) ·
  [Klarna, sesión desde el servidor](https://docs.klarna.com/klarna-payments/integrate-with-klarna-payments/step-1-initiate-a-payment/) ·
  [OWASP, manipulación de parámetros](https://owasp.org/www-community/attacks/Web_Parameter_Tampering) ·
  [OWASP, pruebas de pagos](https://owasp.org/www-project-web-security-testing-guide/latest/4-Web_Application_Security_Testing/10-Business_Logic_Testing/10-Test-Payment-Functionality) ·
  [OWASP, seguridad de webhooks](https://cheatsheetseries.owasp.org/cheatsheets/Webhook_Security_Cheat_Sheet.html).
- Fraude de la persona: [WEF 2026, deepfakes y verificación de identidad](https://reports.weforum.org/docs/WEF_Unmasking_Cybercrime_Strengthening_Digital_Identity_Verification_against_Deepfakes_2026.pdf) ·
  [Asobancaria, SIM swap](https://www.asobancaria.com/wp-content/uploads/2023/02/Documento_SimCard_V21022023.pdf) ·
  [Checkout.com, fraude en BNPL](https://www.checkout.com/blog/how-to-prevent-buy-now-pay-later-bnpl-fraud) ·
  [SEON, fraude en BNPL](https://seon.io/resources/buy-now-pay-later-fraud-risks-and-prevention/) ·
  [Stripe, señales de pedidos fraudulentos](https://stripe.com/resources/more/ecommerce-fraud-prevention).
