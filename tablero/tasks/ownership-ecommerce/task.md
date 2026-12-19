---
id: 158
title: "Ownership de la vertical E-commerce: encontrar sus bullets"
nivel: creditop
clase: tarea
stage: evaluation
created: "2026-12-18T20:20:10-05:00"
knowledge: [ecommerce-context, ecommerce-store-api, ecommerce-platform-connectors, business-overview]
jira: []
jira_title: ""
---

## Pendientes

- [ ] Confirmar la palabra exacta que usó Daniel para los «puntos» o «bolitas» que cada dueño presenta de su vertical.
      La más probable es **bullets** (*bullet points*): Joel la usa para los suyos («un primer bullet es Canales de
      Soporte») y suena a «bolitas». Otras candidatas: *pain points*, *focus areas*, *buckets*, *bets*, *pillars*.
      Termina cuando Daniel (o alguien que lo oyó) la confirma y dice con qué forma la quiere presentar.
      Depende de: Daniel — la palabra y el formato.
- [x] ~~Medir en qué pantalla se cae el comprador de e-commerce~~ — 2026-12-18, por el estado en que quedó cada
      solicitud de los últimos 90 días (pila): dos pozos distintos, el formulario de perfil en Refurbi y Pullman y la
      cancelación inmediata en las tiendas de Corbeta.
- [x] ~~Confirmar por qué se cancelan las solicitudes de Corbeta~~ — 2026-12-18 (pila): 4.317 sin preaprobado de
      Bancolombia; 3.829 con sólo consumo, que se cancelan por compra de menos de 1 millón, fuera de horario o porque
      el comprador no vuelve del consumo de Bancolombia.
- [ ] Explicar las 1.607 solicitudes de Corbeta canceladas sin respuesta de preaprobado registrada. Termina con una de
      muestra mirada en prod (dictamen y logs) y su causa anotada en la pila.
- [x] ~~Ver en PostHog dónde abandonan los de Refurbi y Pullman~~ — 2026-12-18 (pila): no es el formulario. En
      Refurbi se pierde el 71 % en el listado, el 54 % en la validación de identidad y el 77 % en la cuota inicial.
- [x] ~~Entender por qué se van del listado de Refurbi~~ — 2026-12-18 (pila): 3 de cada 10 no tienen cupo y no hay
      otra entidad; 4 de cada 10 ven la oferta y no la toman.
- [ ] Medir si los que ven la oferta y no la toman son los que tienen un cupo menor que el precio (y deben pagar la
      diferencia de cuota inicial). Termina con la proporción de elección con cupo suficiente frente a insuficiente,
      medida en prod. Para eso hace falta dónde queda el cupo de Refurbicredit de cada solicitud. Apoyo ya medido
      (2026-12-19, pila): Refurbicredit tiene 0 % de cuota inicial y las que la pagan dan en promedio el 45 % del monto.
- [ ] Medir cuántos pedidos de e-commerce quedan sin desenlace en la tienda, por entidad (sobre todo Addi y
      Sistecrédito). Termina con la cifra de 90 días en prod, anotada en la pila; es el número del
      bullet 4 («Que la tienda sepa qué pasó»).
- [ ] Ver 5 replays de compradores de Refurbi que ven la oferta y no eligen, con la sesión de PostHog de Miguel.
      Termina con lo que hacen antes de irse, anotado en la pila.
      Depende de: Miguel — iniciar sesión en PostHog en el navegador.
- [ ] Revisar con Hans (Cartera) por qué 3 de cada 4 que llegan a la cuota inicial no la pagan. Termina con la causa
      principal (medio de pago, monto o pantalla) y de quién es el arreglo.
      Depende de: Hans — la cuota inicial es de Cartera.
- [ ] Ver por qué la mitad no termina la validación de identidad. Termina con la causa más común (rechazo,
      abandono o error) medida en prod.
- [ ] Pedirle a Joel los tickets de soporte que llegan de e-commerce (de compradores y de comercios). Termina con los
      problemas más repetidos anotados en la pila, cada uno asignado a un bullet o marcado como bullet nuevo.
      Depende de: Joel — los tickets.
- [ ] Repartir con Joel el monitoreo: su bullet «Monitoreo de la plataforma» (Soporte) y el 4 de e-commerce
      («Que la tienda sepa qué pasó, y nosotros antes que ella») se cruzan. Termina con cada uno sabiendo quién mira los pedidos de e-commerce y quién avisa.
      Depende de: Joel — el reparto.
- [ ] Llevarle a Daniel la idea de Joel de una tienda completa para comercios pequeños (catálogo, logística,
      inventario, filtros por gustos) como apuesta a decidir, no como responsabilidad ya asumida. Termina con un sí o
      un no, y si es sí, con su propio bullet.
      Depende de: Daniel — la decisión.
- [ ] Confirmar con negocio qué ingreso deja e-commerce: la tasa de cada pareja comercio–entidad del canal y si el plan
      premium se cobra acá. Termina con el bullet 5 («Que el canal sea rentable») con su dolor medido, no supuesto.
      Depende de: Daniel o negocio — las tasas.
- [x] Decidir si la seguridad entra como sexto frente: sí (Miguel, 2026-12-19). Se presenta por los sistemas de
      seguridad que se van a poner, no por los huecos; sus prioridades están en #159.
- [x] Comprobar si un pedido que entra por la URL se puede cambiar: sí, el monto se cambia y el backend lo acepta
      (corrido en local).
- [x] Pasar el trabajo del hueco del monto a su propio lugar: el proyecto #159 «Ecommerce» (sus pendientes: avisar al
      equipo, preguntar a los comercios, probar Corbeta y acordar el arreglo).
- [ ] Preguntar a Riesgo o a Cartera quién marca un crédito como fraude y por qué el estado nunca se ha usado. Termina
      con de dónde se puede contar el fraude de verdad.
- [ ] Acordar la meta del canal para 2027 (pedidos, conversión o monto desembolsado). Termina con una cifra por bullet
      que tenga meta.
- [ ] Aclarar con Kevin la frontera con la vertical App, que también lista «E-commerce» en su tarjeta del árbol.
      Termina con cada lado sabiendo de quién son las compras online que salen de la app (#131).
- [ ] Cuando lo anterior esté, cargar los bullets en la tarjeta «E-commerce» del árbol de proyectos del equipo (hoy sólo
      tiene el responsable). No se toca antes: el árbol lo comparte toda la compañía.

## Objetivo

En la reunión del árbol de proyectos (diciembre de 2026), Daniel le dio a cada persona el ownership de una vertical.
Cada dueño presenta los bullets de su vertical: lo que va a atacar dentro de ella, igual que Fercho partió Data en
backups, gobernanza, calidad, etc. A Miguel le tocó **E-commerce**. En esta tarea se van buscando y afinando esos
bullets, con las fronteras con las otras verticales. Termina cuando Daniel los vio y quedan cargados en el árbol.

## Cómo se encuentra un bullet

Un bullet entra a la lista cuando contesta cuatro cosas:

1. **Qué duele**: un problema de hoy, no un proceso («el comprador se cae», no «el flujo de e-commerce»).
2. **A quién le duele**: el comprador, el comercio, la entidad o Creditop.
3. **Con qué se sabe**: un dato medido, tickets de soporte, una queja de un comercio o un incidente. Sin evidencia es
   una sospecha y queda en «por confirmar».
4. **Cómo se sabría que mejoró**: la cifra que se movería.

Dónde buscar la evidencia: la base de producción (pedidos y en qué pantalla se cae el comprador), Soporte (Joel: qué
tickets llegan de e-commerce), QA (Duncan: qué se rompe al probar), los comercios grandes del canal (Refurbi, Pullman y
los de Corbeta) y lo que se dice en la Weekly.

## Los bullets (por ahora)

Seis, en una línea: **convertir más, que siempre haya una alternativa, conectar fácil, cerrar el ciclo con la tienda,
que sea rentable y que sea seguro**. Se arman como los arma Joel: cada bullet sale de **algo que hoy le duele a Creditop**, no del proceso
en sí, y agrupa tareas que ya existen.

| Bullet | El dolor de hoy | Qué se hace | El número que dice si mejoró | Tareas que lo tocan |
|---|---|---|---|---|
| **1. Que el comprador no se pierda en el camino** | De cada 100 pedidos, 96 abren solicitud y 3 terminan en desembolso. En Refurbi (30 días, PostHog) se pierde el 71 % en el listado (4 de cada 10 ven la oferta y no la toman), el 54 % en la validación de identidad y el 77 % en la cuota inicial; en Pullman, el corte grande también es el listado | Arreglar cada corte, empezando por el listado; que se sienta seguro y rápido | % de pedidos que termina en desembolso | #99 auto ecommerce · #104 volver a la tienda · #131 compras desde la app |
| **2. Que siempre haya una alternativa** | Corbeta sólo tiene a Bancolombia y Refurbi sólo a Refurbicredit. Bancolombia no preaprueba a 4.317 en 90 días y a otras 1.488 sólo les ofrece consumo, que no aplica a compras de menos de 1 millón; en Refurbi, 3 de cada 10 no tienen cupo, y cuando el cupo no alcanza la diferencia sale como cuota inicial (45 % del monto en promedio) | Una segunda entidad o una cascada (si una dice que no, se pregunta a la siguiente), y una salida para quien no le alcanza el cupo. Se decide con Lenders y los comercios | % de compradores que se queda sin ninguna oferta | — |
| **3. Que conectar un comercio sea fácil** | No hay playbook de integración: cada tienda se conecta a mano | La API directa (enlace de pago, estado, cancelación), las apps de VTEX, Shopify y WooCommerce, el alta de comercios, un playbook (con IA, idea de Joel) y la tienda de pruebas de Mimic para que el comercio pruebe solo | días de un comercio nuevo hasta su primera venta | #6 · #106 · #112 · #102 VTEX · #103 Shopify · #108 sucursal de prueba y token · #155 Mimic |
| **4. Que la tienda sepa qué pasó, y nosotros antes que ella** | Addi y Sistecrédito no le avisan a la tienda cómo terminó la compra y el pedido queda abierto hasta que el comercio lo marca a mano; las demás avisan cada una a su manera. Las fallas las cuenta el comercio. Sin medir cuántos pedidos quedan sin desenlace | Un solo canal de resultado para todas las entidades (idea de Miguel en #155) que llegue a la tienda por su plataforma; seguimiento de cada pedido (colgados, cancelados, sin aviso), repartido con el monitoreo de Soporte; Mimic para reproducir en qa lo que pasa en prod | pedidos sin desenlace en la tienda | #95 pruebas en conjunto · #155 Mimic |
| **5. Que el canal sea rentable** | No está claro cuánto deja ni cuánto cuesta cada venta. E-commerce es el 5,3 % de los desembolsos de Creditop, con un ticket promedio de 1 millón (3 millones en el total) | Medir ingresos y costos por venta (comisiones, centrales, plataforma) y evaluar que el comercio pague por venta (idea de Joel) | margen por venta | — |
| **6. Que comprar a crédito en línea sea seguro** | En la tienda no hay un asesor que vea a la persona; en CreditopX el comercio pone la plata y la única barrera es la validación de identidad. El fraude no se mide | Revisar la seguridad del canal y poner sistemas conocidos: llaves en un gestor de secretos, pedidos firmados, avisos verificables, identidad reforzada, reglas de riesgo y medición del fraude | créditos que terminan en fraude o en impago desde la primera cuota | #159 Ecommerce |

**Ideas de Joel que quedan como apuesta a decidir, no como bullet:** una tienda completa para comercios pequeños
(catálogo, logística, inventario, filtros por gustos del cliente). Hoy eso es de la tienda del comercio, y la
recomendación por gustos se parece más al Marketplace de la vertical App.

### El sexto frente: que comprar a crédito en línea sea seguro

**Cómo se presenta** (decisión de Miguel, 2026-12-19): sin nombrar los huecos, que el negocio ya conoce y salieron de
priorizar la experiencia de compra, sino como el trabajo de revisar la seguridad del canal y poner sistemas conocidos:
llaves en un gestor de secretos, pedidos firmados de punta a punta, avisos a la tienda verificables, identidad
reforzada (biometría con detección de vida y un segundo factor para montos altos), reglas de riesgo del pedido y
medición del fraude. El número: créditos de e-commerce que terminan en fraude o en impago desde la primera cuota. Las
prioridades y sus pruebas, en #159.

Lo que sigue es el detalle interno, no para la presentación.

Miguel lo propone: en la tienda no hay un asesor que vea a la persona, así que es donde más fácil se suplanta a
alguien (compra un televisor a nombre de otro, se aprueba solo y se lo entregan). Lo medido en producción (pila,
bloque de seguridad):

- **Quién se juega la plata**: en los créditos de las entidades externas (Bancolombia, Addi, Meddipay…) la entidad
  valida a la persona y asume el riesgo. En CreditopX (Refurbicredit, CrediPullman) el capital lo pone el comercio, y
  la única barrera es la validación de identidad con ADO (documento y selfie). Ahí es donde el fraude le pega a un
  comercio que confió en Creditop.
- **No se sabe cuánto fraude hay**: el estado «Fraude» de un crédito CreditopX existe, pero nunca se ha usado en
  producción. Lo más cercano es contar los que nunca pagaron nada y llevan 60 días o más en mora: 1,0 % en e-commerce
  (4 de 408) frente a 12,8 % en los otros canales. Es una señal de impago, no de fraude, y en e-commerce pesan la
  cuota inicial y el bloqueo de los teléfonos de Refurbi.
- **El monto del pedido se puede cambiar desde la URL** (comprobado corriendo en local, 2026-12-19): los 8.089
  pedidos que entran por el enlace de pago los crea la tienda desde su servidor y no se pueden tocar. Los otros
  20.977 (Refurbi por la URL, Pullman, Salitre y Corbeta, que tiene su propia puerta y no se probó) traen el pedido
  dentro de la URL, con el token de la tienda a la vista. Un pedido de 2.000.000 se volvió a mandar con el total en
  200.000, el mismo token y la misma clave de pedido: el backend lo aceptó y pisó el total en la misma fila. La firma
  del comercio no lo impide: sólo sirve para saltarse el OTP, y una versión sin firma la borra y sigue. Al terminar,
  a la tienda le llega su clave de pedido con el monto del crédito (200.000) en `approvedAmount`; si su código no lo
  compara contra su pedido, despacha el de 2.000.000. A WooCommerce (Amoblar, Colchones Ensueño) sólo le llega el
  estado, así que no tiene con qué comparar. No se probó qué hace el código de cada tienda.

Tensión que hay que cuidar: la identidad es también donde se pierde el 54 % de los compradores de Refurbi (frente 1).
Más barreras bajan el fraude y la conversión a la vez; el número de este frente tiene que mirarse junto al del 1.
Candidato a número: **créditos de e-commerce que terminan en fraude o en impago desde la primera cuota**.

### Mimic dentro del ownership

Mimic (#155) no es un frente: es la herramienta con la que se trabajan varios. Simula las entidades, las centrales y
la tienda, así que deja probar de punta a punta sin los servicios reales de cada entidad, que era lo que complicaba
las pruebas. Le sirve al 3 (la tienda de pruebas para que un comercio se conecte solo), al 4 (reproducir en qa lo que
le pasa a un pedido en producción y probar el canal único de resultado), al 1 (ensayar los cortes del embudo sin
gastar personas reales) y al 6 (ensayar casos de fraude, como una identidad que no coincide, sin tocar a nadie). Es
también lo que puede mostrar a un comercio nuevo cómo se ve comprar a crédito antes de integrarse.

## Cómo lo atacan otras empresas

Lo que hacen otras empresas de crédito en el checkout, por bullet. Casi todo sale del marketing de cada empresa, no de
estudios independientes: sirve como idea, no como cifra.

| Táctica | Quién | Para qué bullet |
|---|---|---|
| **Una app o plugin por plataforma**, instalada desde el admin de la tienda, más una API para tiendas propias | Affirm (VTEX, WooCommerce, Adobe, BigCommerce…) y Addi en Colombia (VTEX, Shopify, WooCommerce, Magento, Tienda Nube…) | 3. Conectar fácil |
| **Entrar por la plataforma o la pasarela**, no comercio por comercio: Shop Pay Installments es Affirm dentro de Shopify Payments; Affirm también entra por Adyen y Stripe | Affirm con Shopify | 3. Conectar fácil |
| **Cascada de entidades** (*waterfall*): una sola solicitud pasa por entidades prime, luego near-prime y luego subprime, para que un rechazo no termine la compra. Dicen llegar hasta 85 % de aprobación | ChargeAfter, el más parecido a Creditop | 2. Siempre una alternativa |
| **Precalificación antes del checkout**: el cliente ve en la página del producto cuánto le aprueban, y la compra llega con la decisión tomada | Affirm, Zip, Shop Pay Installments | 1. Que no se pierda |
| **No apilar botones**: dos opciones de financiación en el checkout como máximo; más confunden | recomendación del sector | 1. Que no se pierda |
| **El comercio paga por venta (MDR)**, sin cuota mensual: entre 2 % y 15 % según plazo y tasa 0, con tendencia a bajar por competencia | Affirm, Klarna, Addi (sin mensualidad) | 5. Rentable |
| **Medir la conversión de punta a punta** como el número que manda: de quien entra al checkout, cuántos terminan la compra. Affirm lo atribuye a decidir en tiempo real qué opciones mostrar (*Adaptive Checkout*: +26 % de conversión del carrito y +22 % de aprobación al lanzarlo) y a modelos que la suben ~10 % al año | Affirm | 1. Que no se pierda |
| **Pedir lo mínimo al comprador**: en Addi, cédula y WhatsApp; en Kueski Pay, elegir el número de quincenas, con aprobación al instante | Addi, Kueski Pay | 1. Que no se pierda |
| **Un solo lugar donde la tienda ve y mueve el pedido**: autorizar, capturar, extender o liberar, y un aviso cuando cambia el estado | Klarna (Order Management API) | 4. Que la tienda sepa |
| **Cobrar sólo por transacción, sin costos fijos**, y vender la conversión y el ticket (Kueski dice +30 % de ticket; Addi, +35 a 45 %, sin fuente independiente) | Kueski Pay, Addi | 5. Rentable |

Dos datos del sector que explican el dolor del segundo bullet: un rechazo en el checkout suele terminar en compra
abandonada, no en pago con tarjeta, y repetir datos o esperar la aprobación son las causas más citadas de abandono. Lo
que se puede llevar a Creditop: la cascada ya existe (el listado de varias entidades); faltan la precalificación antes
del checkout y medir en qué pantalla se cae el comprador.

## Cómo se llama esto a nivel de negocio

No hay un término único: cada empresa le pone su nombre. Lo que Daniel pidió calza con **pilares estratégicos**
(*strategic pillars*) o **áreas de foco** (*focus areas*): de 3 a 5 frentes que duran más que un trimestre, se ubican
entre la misión y los OKR, y cada uno tiene sus OKR y su número. Atlassian los define como las partes del negocio donde
se concentran las prioridades y la inversión. Amazon le da a cada frente un **dueño de un solo hilo** (*single-threaded
leader*), dedicado sólo a eso, con su equipo y sus principios propios (*tenets*). Lo que se aprende de las guías:

- **Pocos**: entre 3 y 5; más, y se pierde el foco.
- **Duran**: no cambian cada trimestre; lo que cambia son las metas y las iniciativas debajo de cada uno.
- **Cada uno con su número**: si no se puede medir, es una tarea, no un frente.
- **Las apuestas** (*bets*) son distintas: 2 o 3 cosas grandes que se prueban dentro de un frente. La tienda para
  comercios pequeños de Joel es una apuesta, no un frente.

Para la presentación: cinco frentes, cada uno con su dolor medido, lo que se hace y su número, y las apuestas aparte.

## Por qué es una vertical separable

E-commerce tiene su propio cliente (la tienda online y el comprador que llega desde ella), su propia puerta de entrada
(el contrato por URL y la API de tienda) y un contrato con el que cualquier plataforma se integra sin conocer el resto.
Se conecta con Originaciones en la solicitud y con Cartera en el pago, pero puede avanzar sin depender de ellas.

## Fronteras con otras verticales

- **Originaciones** (Abel): lo que pasa dentro de la solicitud y la oferta. Su tarjeta nombra e-commerce como canal.
- **Cartera** (Hans): el cobro y las pasarelas (Wompi), incluida la cuota inicial.
- **App** (Kevin): las compras online que salen desde la app. Frontera sin acordar.
- **Soporte** (Joel): el monitoreo de la plataforma y los canales de ayuda. Joel ofrece avisar de los fallos que ve
  en e-commerce; el reparto del monitoreo está en los pendientes.

## Lo que NO entra

- Las entidades y sus reglas de aprobación: son de Lenders y Originaciones.
- La herramienta personal `ecommerce` de my-tools (#119): es una herramienta de Miguel, no la vertical.

## Referencias

- El árbol de proyectos del equipo, con la tarjeta «E-commerce · Migue»:
  https://claude.ai/artifact/2TyUNS4Rd3LjdAQh133NGm
- Cómo lo hacen otras empresas: la integración de Affirm con VTEX (https://docs.affirm.com/platforms/docs/vtex) y sus
  plataformas (https://docs.affirm.com/developers/docs/platforms-we-support); Addi en VTEX
  (https://help.vtex.com/en/docs/tutorials/setting-up-payments-with-addi) y en Shopify
  (https://apps.shopify.com/addi-payment-app); la cascada de ChargeAfter
  (https://chargeafter.com/the-loyalty-building-power-of-waterfall-financing/); la precalificación de Affirm
  (https://docs.affirm.com/developers/docs/promotional-messaging-and-prequalification); el abandono tras un rechazo
  (https://shopappy.com/payments/bnpl/bnpl-conversion); las comisiones por venta
  (https://techcrunch.com/2021/02/26/as-bnpl-startups-raise-a-look-at-klarna-affirm-and-afterpay-earnings) y
  (https://research.contrary.com/report/the-state-of-bnpl). Lo agregado el 2026-12-19: la conversión de punta a punta
  y Adaptive Checkout de Affirm (https://www.sec.gov/Archives/edgar/data/1820953/000162828025050159/affirmfq126designedshare.htm,
  https://www.businesswire.com/news/home/20210922005303/en/Affirm-Launches-Adaptive-Checkout-Bringing-Greater-Choice-and-Flexibility-to-Merchants-and-Consumers);
  Addi en Colombia (https://andres-dev.com/addi-colombia-credito-digital-sin-tarjetas/,
  https://comunidad.addi.com/preguntas-frecuentes/11-que-plataformas-de-e-commerce-maneja-addi); Kueski Pay en México
  (https://marketing4ecommerce.mx/kueski-pay-ecommerce-mexico/); el manejo de órdenes de Klarna
  (https://docs.klarna.com/api/ordermanagement).
- Cómo se llama esto a nivel de negocio: pilares estratégicos (https://www.tability.io/odt/articles/strategic-pillars),
  áreas de foco de Atlassian (https://www.atlassian.com/team-playbook/plays/focus-areas), el dueño de un solo hilo de
  Amazon (https://pedrodelgallego.github.io/blog/amazon/single-threaded-model) y las apuestas
  (https://miro.com/blog/product-strategy-living-document/).
- El modelo de ingresos de Creditop: `knowledge/business-context.md` §«Cómo gana Creditop» y
  `knowledge/meetings/weekly-ct.md` (lo dicho en la Weekly sobre VTEX, Shopify y el modelo product-led).
