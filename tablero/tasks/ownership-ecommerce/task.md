---
id: 158
title: "Ownership de la vertical E-commerce: sus áreas de responsabilidad"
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
      Termina cuando Daniel (o alguien que lo oyó) la confirma y dice con qué forma la quiere (canvas, lista o Sheet).
      Depende de: Daniel — la palabra y el formato.
- [ ] Repartir con Joel el monitoreo: su bullet «Monitoreo de la plataforma» (Soporte) y el de «Calidad y monitoreo»
      de e-commerce se cruzan. Termina con cada uno sabiendo quién mira los pedidos de e-commerce y quién avisa.
      Depende de: Joel — el reparto.
- [ ] Llevarle a Daniel la idea de Joel de una tienda completa para comercios pequeños (catálogo, logística,
      inventario, filtros por gustos) como apuesta a decidir, no como responsabilidad ya asumida. Termina con un sí o
      un no, y si es sí, con su propio bullet.
      Depende de: Daniel — la decisión.
- [ ] Confirmar con negocio qué ingreso deja e-commerce: la tasa de cada pareja comercio–entidad del canal y si el plan
      premium se cobra acá. Termina con el bloque «Fuentes de ingreso» del canvas sin «por confirmar».
      Depende de: Daniel o negocio — las tasas.
- [ ] Acordar la meta del canal para 2027 (pedidos, conversión o monto desembolsado). Termina con una cifra por área
      que tenga meta.
- [ ] Aclarar con Kevin la frontera con la vertical App, que también lista «E-commerce» en su tarjeta del árbol.
      Termina con cada lado sabiendo de quién son las compras online que salen de la app (#131).
- [ ] Cuando lo anterior esté, cargar las áreas en la tarjeta «E-commerce» del árbol de proyectos del equipo (hoy sólo
      tiene el responsable). No se toca antes: el árbol lo comparte toda la compañía.

## Objetivo

En la reunión del árbol de proyectos (diciembre de 2026), Daniel le dio a cada persona el ownership de una vertical.
Cada dueño presenta su vertical como un negocio propio: qué áreas ataca dentro de ella, igual que Fercho partió Data en
backups, gobernanza, calidad, etc. A Miguel le tocó **E-commerce**. Esta tarea junta esa presentación: las áreas de
responsabilidad, las fronteras con las otras verticales y el canvas del modelo de negocio. Termina cuando Daniel la vio
y las áreas quedan cargadas en el árbol.

## Los bullets (por ahora)

Se arman como los arma Joel: cada bullet sale de **algo que hoy le duele a Creditop**, no del proceso en sí. Cruzan la
primera propuesta (cinco áreas) con lo que Joel imagina para e-commerce, y cada uno agrupa tareas que ya existen:

| Bullet | El dolor de hoy | Qué incluye | Tareas que lo tocan |
|---|---|---|---|
| **Integración y playbook** | No hay playbook de integración: cada tienda se conecta a mano | La API directa (enlace de pago, estado, cancelación, aviso a la tienda), los conectores de VTEX, Shopify y WooCommerce, el alta de comercios y un playbook (con IA, idea de Joel) para que una tienda se conecte sola | #6 · #106 · #112 · #102 VTEX · #103 Shopify · #108 sucursal de prueba y token |
| **E-commerce como flujo de originación** | De cada 100 pedidos, 96 abren solicitud y 3 terminan en desembolso; el comprador se devuelve o recarga la pantalla y el flujo se rompe | Que se sienta seguro y rápido, simplificar el flujo, arreglar cada caso donde se rompe y volver a la tienda cuando no hay opción | #99 auto ecommerce · #104 volver a la tienda · #131 compras desde la app |
| **Ingresos y costos** | No está claro cuánto deja el canal ni cuánto cuesta cada venta | Comisión por transacción, costos de plataforma y consultas a centrales, y la idea de Joel de que el comercio pague por facturación | — |
| **Calidad y monitoreo** | Las fallas se conocen por el comercio, no antes | Pruebas de punta a punta y seguimiento de cada pedido: colgados, cancelados y el aviso a la tienda. Se cruza con el monitoreo de Soporte | #95 pruebas en conjunto |

**Ideas de Joel que quedan como apuesta a decidir, no como bullet:** una tienda completa para comercios pequeños
(catálogo, logística, inventario, filtros por gustos del cliente). Hoy eso es de la tienda del comercio, y la
recomendación por gustos se parece más al Marketplace de la vertical App.

## Cómo lo atacan otras empresas

Lo que hacen otras empresas de crédito en el checkout, por bullet. Casi todo sale del marketing de cada empresa, no de
estudios independientes: sirve como idea, no como cifra.

| Táctica | Quién | Para qué bullet |
|---|---|---|
| **Una app o plugin por plataforma**, instalada desde el admin de la tienda, más una API para tiendas propias | Affirm (VTEX, WooCommerce, Adobe, BigCommerce…) y Addi en Colombia (VTEX, Shopify, WooCommerce, Magento, Tienda Nube…) | Integración y playbook |
| **Entrar por la plataforma o la pasarela**, no comercio por comercio: Shop Pay Installments es Affirm dentro de Shopify Payments; Affirm también entra por Adyen y Stripe | Affirm con Shopify | Integración y playbook |
| **Cascada de entidades** (*waterfall*): una sola solicitud pasa por entidades prime, luego near-prime y luego subprime, para que un rechazo no termine la compra. Dicen llegar hasta 85 % de aprobación | ChargeAfter, el más parecido a Creditop | E-commerce como flujo de originación |
| **Precalificación antes del checkout**: el cliente ve en la página del producto cuánto le aprueban, y la compra llega con la decisión tomada | Affirm, Zip, Shop Pay Installments | E-commerce como flujo de originación |
| **No apilar botones**: dos opciones de financiación en el checkout como máximo; más confunden | recomendación del sector | E-commerce como flujo de originación |
| **El comercio paga por venta (MDR)**, sin cuota mensual: entre 2 % y 15 % según plazo y tasa 0, con tendencia a bajar por competencia | Affirm, Klarna, Addi (sin mensualidad) | Ingresos y costos |

Dos datos del sector que explican el dolor del segundo bullet: un rechazo en el checkout suele terminar en compra
abandonada, no en pago con tarjeta, y repetir datos o esperar la aprobación son las causas más citadas de abandono. Lo
que se puede llevar a Creditop: la cascada ya existe (el listado de varias entidades); faltan la precalificación antes
del checkout y medir en qué pantalla se cae el comprador.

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

- El canvas de la vertical (Business Model Canvas, con cifras de producción de 90 días):
  https://claude.ai/artifact/8yvhP73YV72q41KxSAaAtf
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
  (https://research.contrary.com/report/the-state-of-bnpl).
- El modelo de ingresos de Creditop: `knowledge/business-context.md` §«Cómo gana Creditop» y
  `knowledge/meetings/weekly-ct.md` (lo dicho en la Weekly sobre VTEX, Shopify y el modelo product-led).
