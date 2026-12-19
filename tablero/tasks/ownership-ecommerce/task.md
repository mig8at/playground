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

- [ ] Averiguar la palabra exacta que usó Daniel para los «puntos» o «bolitas» que cada dueño presenta de su vertical.
      Candidatas: *focus areas*, *buckets*, *bets*, *pillars*, *KRAs*, o los bloques (*building blocks*) del
      *Business Model Canvas*, que sí era lo que pedía. Termina cuando se sabe la palabra y con qué forma la quiere
      (canvas, lista de áreas o Sheet), y las áreas de abajo quedan renombradas con ella.
      Depende de: Daniel — la palabra y el formato.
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

## Las áreas de responsabilidad (por ahora)

Se llaman «áreas» hasta saber la palabra de Daniel. Cada una agrupa tareas que ya existen en el tablero:

| Área | Qué cubre | Tareas que la tocan |
|---|---|---|
| **Integración directa** | La API para tiendas con desarrollo propio: enlace de pago, estado y cancelación del pedido, y el aviso a la tienda cuando termina | #6 checkout stateless · #106 una solicitud por pedido · #112 cancelación estándar |
| **Integración con plataformas** | Los conectores para que una tienda en VTEX, Shopify o WooCommerce ofrezca Creditop sin desarrollar nada | #102 VTEX · #103 Shopify |
| **Conversión del comprador** | Que quien llega desde la tienda termine la compra | #99 auto ecommerce · #104 volver a la tienda sin opciones · #131 compras desde la app |
| **Alta de comercios** | Conectar una tienda nueva en el menor tiempo: sucursal, credencial, token, afiliación y tienda de pruebas | #108 sucursal de prueba y token |
| **Calidad y monitoreo** | Pruebas de punta a punta y seguimiento de cada pedido: los que se quedan colgados, los cancelados y el aviso a la tienda | #95 pruebas en conjunto |

Si Daniel pide menos, se agrupan en tres: **Integrar** (las dos primeras), **Convertir** y **Operar** (las dos últimas).

## Por qué es una vertical separable

E-commerce tiene su propio cliente (la tienda online y el comprador que llega desde ella), su propia puerta de entrada
(el contrato por URL y la API de tienda) y un contrato con el que cualquier plataforma se integra sin conocer el resto.
Se conecta con Originaciones en la solicitud y con Cartera en el pago, pero puede avanzar sin depender de ellas.

## Fronteras con otras verticales

- **Originaciones** (Abel): lo que pasa dentro de la solicitud y la oferta. Su tarjeta nombra e-commerce como canal.
- **Cartera** (Hans): el cobro y las pasarelas (Wompi), incluida la cuota inicial.
- **App** (Kevin): las compras online que salen desde la app. Frontera sin acordar.

## Lo que NO entra

- Las entidades y sus reglas de aprobación: son de Lenders y Originaciones.
- La herramienta personal `ecommerce` de my-tools (#119): es una herramienta de Miguel, no la vertical.

## Referencias

- El canvas de la vertical (Business Model Canvas, con cifras de producción de 90 días):
  https://claude.ai/artifact/8yvhP73YV72q41KxSAaAtf
- El árbol de proyectos del equipo, con la tarjeta «E-commerce · Migue»:
  https://claude.ai/artifact/2TyUNS4Rd3LjdAQh133NGm
- El modelo de ingresos de Creditop: `knowledge/business-context.md` §«Cómo gana Creditop» y
  `knowledge/meetings/weekly-ct.md` (lo dicho en la Weekly sobre VTEX, Shopify y el modelo product-led).
