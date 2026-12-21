---
id: 164
title: "Cencosud"
clase: proyecto
nivel: creditop
stage: work
created: "2026-12-21T14:30:00-05:00"
knowledge: [merchant-cashier-transactions, backoffice-merchants]
jira: []
jira_title: ""
---

## Pendientes

- [x] Que en qa, al elegir Rapicredit o Brilla, Cencosud emita su código de caja como ya lo hacían Credifamilia y
  Crédito 365 (pedido de Oscar) — por asesor (uReq 506450 Brilla, 506451 Rapicredit) y por autogestión (506456 a 506459,
  las cuatro entidades), en pantalla y en la base de qa; bloques del 2026-12-21.
- [ ] Correr en producción la migración que le crea a Rapicredit sus estados de transacción; termina cuando
  `lender_transaction_statuses` de la entidad 1 en prod tiene Pending, Approved, Rejected y Cancelled.
  Depende de: Oscar o Laura — correrla a mano cuando el cambio llegue a producción.
- [ ] Saber si el código de caja apenas se elige la entidad es sólo el preview de QA; termina con la respuesta de
  Oscar anotada como bloque. El contrato de Confluence lo pone después del proceso de la entidad.
  Depende de: Oscar — confirmar el comportamiento esperado en producción.
- [ ] Ajustar el texto de la pantalla del código en autogestión, que dice «Preséntalo al asesor» aunque el cliente no
  tiene asesor; termina cuando Oscar decide el texto y queda en el front.
  Depende de: Oscar — si se cambia y con qué texto.

## Objetivo

Todo lo de Cencosud como comercio en un solo lugar: su configuración en los ambientes, las entidades que le salen y el
código de caja, que es lo propio de su integración. Lo que llegue de Cencosud se anota acá como un frente nuevo; la
activación de una entidad sigue dejando su fila en la #153 «Carga de comercios», con un enlace a esta tarea.

## Cómo es Cencosud hoy

- **Comercio 364 en qa**, sucursal de autogestión `10c7f0ec`. Sus entidades en qa: Crédito 365, Rapicredit, Credifamilia
  y Brilla (Brilla contestada por Mimic en qa: la credencial del comercio apunta a `https://mimic.creditop.com/qa/brilla/api`).
- **Tiene la página de código de caja** (`allied_flags` con `cashier_code` en 1; en qa es el único comercio que la tiene,
  en prod ninguno). Al elegir una entidad, el cliente va a `codigo-caja` y recibe un código de barras (`barcode_type`
  `ean128`), sin pasar por el flujo de la entidad; la caja lo consulta, lo confirma o lo cancela por su API. El
  mecanismo: [knowledge:merchant-cashier-transactions](knowledge:merchant-cashier-transactions).
- **Una entidad emite el código sólo si tiene estados de transacción** cuyos nombres el código reconoce como pendiente,
  completada y fallida; si no, el pedido falla con `MTV16004`.
- **El contrato** es la página de Confluence «Cencosud – Creditop» (espacio Cencosud, id 232259596) y su OpenAPI v1.1.0
  (id 663781390). Deja abiertos el id de la cancelación de la entidad, los valores de los estados y el formato del código.

## Cómo se comprueba

- Por autogestión en qa: `https://originaciones-qa.dev.creditop.com/self-service/10c7f0ec/solicitar` (sin `/solicitar`
  da 404; la OTP sale en Slack `#qa-messages`). Tecnología, 1.000.000, «Activar mi crédito» en una entidad → la pantalla
  «Muestra este código de barra en caja».
- La transacción de cada solicitud, con su estado de la entidad:

      bin/pg sql --target qa --query "SELECT ur.id, l.name, s.name FROM lender_transactions lt JOIN lender_transaction_statuses s ON s.id=lt.status_id JOIN user_requests ur ON ur.id=lt.user_request_id JOIN lenders l ON l.id=s.lender_id WHERE ur.id IN (…)"

## Referencias

- Las capturas del 2026-12-21, en los artifacts (por asesor `qa-cencosud-*`, por autogestión `qa-autogestion-*`).
- [#2494](https://github.com/Creditop-SAS/legacy-backend/pull/2494): estados de Rapicredit y nombres de Brilla.
- El comportamiento de la página de caja lo hizo Oscar: frontend-monorepo #1749 y legacy-backend #2348, del 2026-12-14.
