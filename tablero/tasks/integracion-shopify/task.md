---
id: 103
title: "Integración Shopify: generar la URL de checkout y saber de qué sucursal viene el pedido"
stage: evaluation
created: "2026-10-19T12:00:00-05:00"
knowledge: [ecommerce-context]
jira: [CORE-801, CORE-689, CORE-932, CORE-934]
jira_title: "Integración Shopify: app de pagos con enlace de pago y pedidos atribuidos a la sucursal"
chat: ['#shopify', duncan]
ramas: shopify:core-801, core-689-shopify-platform
correo: [shopify]
jarvis: [shopify, 2026-12-11_14-44-52_s1]
---

## Pendientes

- [x] ~~Probar «Cancelar» de punta a punta en producción~~ — 2026-11-23, sesión `r3v5JMCj2umApZCNrY1NMKJ3Q`: vuelve al checkout con «Se canceló tu pago».
      Probar «Cancelar» de punta a punta en producción (modo de prueba, `creditop-dev-store`): la página de prueba
      rechaza la sesión con `CANCELLED_PAYMENT`; termina con el comprador de vuelta en el checkout y el log
      `creditop.test_page.decided { decision: 'cancel', ok: true }`. Lo pidió Danny el 2026-11-23.
- [x] ~~Probar un reembolso de prueba iniciado desde el admin~~ — 2026-11-23, pedido #1041: «Se reembolsó 800.000,00 $ COP a Creditop», pago neto $ 0.
      Probar un reembolso de prueba iniciado desde el admin de Shopify sobre un pedido pagado con Creditop: en modo de
      prueba `payments.refund` lo resuelve solo (`resolveRefundSession`); termina con el reembolso «completado» en el
      pedido y el log `creditop.refund_session.test_resolved { ok: true }`. Lo pidió Danny el 2026-11-23.
- [x] **El plan hasta enviar la revisión, en orden** — cumplido el 2026-12-01 (acordado con Miguel el 2026-11-30: seguimos solos y mandamos UN solo
      correo a Danny al final, con los resultados y la pregunta de datos de clientes):
  1. [x] ~~Que `ecommerce-app.creditop.com` quede «DNS only»~~ — 2026-11-30, medido igual que el viejo (también el 8443).
         Que `ecommerce-app.creditop.com` quede «DNS only» en Cloudflare (hoy con proxy: el 8443 da 520). Termina con el
         dominio resolviendo a las IPs del ALB y el 8443 cortando sin certificado de cliente, como `shopify-app.creditop.com`.
         Depende de: Dani (Infra).
  2. [x] ~~Cambiar `SHOPIFY_APP_URL`~~ — 2026-11-30, Dani (secreto 11:22, servicio 11:29).
         Cambiar `SHOPIFY_APP_URL` a `https://ecommerce-app.creditop.com` en `prod/shopify-app` y reiniciar el servicio;
         termina con `GET https://ecommerce-app.creditop.com/` en 200 después del reinicio. Depende de: Dani (Infra).
  3. [x] ~~Desplegar la versión nueva~~ — **creditop-5**, 2026-11-30; sólo cambió el dominio.
         Desplegar la versión nueva: en el repo `shopify`, rama local `feat/core-801-app-publica-produccion` (con el
         revert del uid `f0708ea` y el README `af04cf3`), `SHOPIFY_APP_URL=https://ecommerce-app.creditop.com
         SHOPIFY_PAYMENTS_URL=https://ecommerce-app.creditop.com:8443 npm run deploy:production`. La extensión conserva el uid
         `badac230…`. Termina con la versión activa nueva y el checkout pagando contra el dominio nuevo.
  4. [x] ~~Repetir las cuatro pruebas~~ — 2026-11-30, las cuatro con `ok: true` (pedido #1044).
         Repetir las cuatro pruebas (aprobar, rechazar, cancelar, reembolsar) contra el dominio nuevo, con logs.
  5. [x] ~~Elegir inglés y confirmar la configuración en verde~~ — 2026-11-30. Apareció un paso nuevo: completar el
         contenido de la publicación en inglés (botón «Completar»).
         En la página de revisión: elegir **inglés** como idioma principal (decisión 2026-11-30) y confirmar que «URLs
         sin Shopify» quedó en verde.
  6. [x] ~~Completar los pasos previos y enviar a revisión~~ — 2026-12-01: sin datos de clientes, capacidad «Pagos»,
         comprobación automática superada, token pegado por Miguel y **enviada** («Enviado · Estamos asignando a alguien
         para revisar tu envío»). Plan Free (Oscar confirmó que no se cobra). Video: `https://youtu.be/fxemwD2ZvIw`.
  7. [x] ~~Un solo correo a Danny~~ — Miguel lo respondió en el ticket 72090155 el 2026-12-01 10:31, con
         `artifacts/correo-danny-2026-12-01.md` (enviada, gratis, sin datos de clientes, video).
- [ ] Comprobar que llegan los correos de la revisión: Shopify escribe a **soporte@creditop.com** (el correo de envío
      de la publicación). El 2026-12-01 Viviana configuró el reenvío de soporte@ a Miguel (lo hizo ella, no Santi; no se
      sabe cómo ni si Miguel puede responder desde su cuenta). Falta agregar `noreply@shopify.com` a la lista permitida de
      soporte@. Termina con el primer correo de Shopify a soporte@ visto en la bandeja de Miguel y en el seguimiento
      `shopify` de Correo (`bin/correo list shopify`). Depende de: Shopify — que escriba.
- [ ] Atender la revisión de Shopify hasta la aprobación: contestar rápido lo que pidan los revisores (por soporte@)
      y, si piden cambios, hacerlos en la app o la publicación. Termina con la app aprobada (la página de revisión deja
      de decir «Enviado»). Depende de: Shopify (revisores).
- [x] Repetir en producción, con la v0.0.3, rechazar, cancelar y reembolsar en `creditop-dev-store`, en COP y modo de
      prueba (2026-12-11, con Jarvis): las tres pasaron y quedaron en los logs.
- [x] Poner en «Screencast URL» el video nuevo `https://youtu.be/giqq_ADAAU4` (2026-12-11 ~16:08, con Jarvis; sigue ahí
      después de recargar).
- [x] Escribir la respuesta corta a cada hallazgo para el hilo de App Review: `artifacts/app-review-reply-2026-12-11.md`
      (en inglés, con los cuatro flujos probados). Se pega al reenviar, donde el formulario deje una nota.
- [x] Volver a enviar la app a revisión (2026-12-12 ~09:35): el botón «Enviar a revisión» ya estaba; lo tocó Miguel y la
      página quedó en «Enviado · Estamos asignando a alguien para revisar tu envío» (comprobado con Jarvis al recargar).
      La página no tenía campo de notas: la respuesta para los revisores no se pegó al enviar.
- [ ] Mandar la respuesta de `artifacts/app-review-reply-2026-12-11.md` en el hilo de App Review apenas escriba el
      revisor (por correo a soporte@): es lo que pidió Danny, y al enviar no hubo dónde ponerla. La manda Miguel. Termina
      con la respuesta enviada en ese hilo. Depende de: Shopify — el primer correo del revisor.
- [ ] Vigilar el 2026-12-13 que la configuración de `creditop-dev-store` siga conectada a `e1a675cc3`: la desinstalación del
      2026-12-11 puede disparar `shop/redact` a las 48 h aunque la app se reinstaló. Termina con la app abriendo «Conectada a
      la sucursal e1a675cc3» después del 13 (si se borró, volver a conectarla antes de que el revisor la use).
- [x] ~~Preparar la sucursal de prueba dedicada~~ — `e1a675cc3` (prod, 2623, sin entidades; 2026-11-23).
- [x] ~~Grabar el screencast~~ — `artifacts/screencast-revision-shopify-2026-11-23.mp4` (54 s, con texto por paso).
- [x] ~~Pagar el registro de la App Store (19 USD)~~ — Oscar, 2026-11-27; la presentación quedó en Borrador.
- [x] ~~Ícono de la app~~ — 2026-11-30, en Dev Dashboard → Configuración (no en «Corregir configuración», que crea una
      versión); reemplazarlo ahí cuando llegue el definitivo del diseñador.
- [x] ~~Dominio sin «shopify»~~ — `ecommerce-app.creditop.com`, [#392](https://github.com/Creditop-SAS/infrastructure/pull/392)
      aplicado el 2026-11-30 (el viejo sigue en el ALB hasta que la versión nueva esté publicada; después, quitarlo).
- [x] ~~Revertir el mapa de uid de `scripts/app-url.mjs` (fc5c234)~~ — `f0708ea`, 2026-11-30 (local, sin push).
- [ ] Después de aprobada y publicada: la app NO sale en la App Store (las apps de pago no se listan); se comparte el
      enlace de instalación con los comercios. Salir en la lista de proveedores de pago de Shopify es otra solicitud,
      más adelante.
- [ ] Dejar la app anterior (custom, 317076176897) DESINSTALADA de `creditop-dev-store` y no borrar ninguna de las dos
      apps mientras Shopify revisa (lo pidió Danny el 2026-11-16 y el 2026-11-19); creditop-4 queda sin publicar.
      Reinstalarla después es con el enlace de su distribución personalizada en Partners y volver a cargarle sucursal y
      token. Termina cuando Shopify cierre la revisión. Depende de: Danny (Shopify Support).
- [ ] Poner en `shopify` el `docker/README.md` al día: qué rutas tiene que reenviar el ALB del 443 (`/`, `/app*`,
      `/assets/*`, `/auth/*`, `/webhooks/*`, `/payments/go/*`, `/payments/return/*`, `/payments/test/*`) y que al
      cambiar las llaves de producción una tienda ya instalada necesita abrir la app en el admin (OAuth) antes de
      resolver pagos. Termina con el README en un PR del repo `shopify`.
- [ ] Decidir si development también necesita `/payments/test/*` en su ALB (en prod se agregó con infrastructure#299; el
      repo pide un PR por ambiente y se hizo sólo prod). Termina con la decisión escrita acá o el PR de development.
- [ ] Que el log diga la causa cuando falta la sesión offline de la tienda: hoy `paymentsAppsGraphql` registra
      `creditop.payments_apps.unreachable { error: undefined }` porque lo que lanza `unauthenticated.admin` no trae
      `message`. Termina con un log que nombra la causa, en un PR del repo `shopify`.
- [ ] Probar un crédito REAL (sin modo de prueba) con la app pública en producción; termina con un pedido pagado por
      una solicitud autorizada. Depende de: Oscar — el visto bueno para probar en prod (pidió parar el 2026-11-12).
- [x] ~~Lograr que la app pública «Creditop» (447249776641) cobre con SU extensión de pago~~ — 2026-11-19: la causa era
      la vista previa de `shopify app dev`; con `app dev clean` el checkout dice «Creditop» y el pago llega a la URL de
      creditop-3. Prueba de punta a punta en producción el 2026-11-20 (aprobado → pedido X3RMQ3R82; rechazado → vuelve
      al checkout).
- [x] ~~Cargar las llaves de la app pública en `prod/shopify-app`~~ — 2026-11-19, Dani (Infra), con reinicio del servicio.
- [x] ~~Desplegar la app de pagos en producción~~ — servicio, ECR, secreto, Postgres, ALB y mTLS de Dani (CORE-932);
      `v0.0.2` (modo de prueba en producción) desplegada el 2026-11-19 con el tag; la ruta `/payments/test/*` en el ALB
      con infrastructure#299 (mergeado y aplicado el 2026-11-20).
- [x] ~~Deshacer la prueba local de la pública~~ — 2026-11-19: `docker/llaves-app.sh --volver` y `app dev clean`.
- [x] ~~Fijar en `shopify` el uid publicado de la extensión de pago (`badac230…`)~~ — 2026-11-09:
      [shopify#27](https://github.com/Creditop-SAS/shopify/pull/27) mergeado a `develop` (056dc8a). Con otro uid,
      Shopify niega el deploy («Unpublishing payments app extensions … is not permitted»).
- [ ] Decidir si la configuración publicable de `develop` queda con las URLs de dev o con las de relleno que el script
      de deploy reemplaza (hoy las de dev están sólo en la copia local). Termina con la decisión escrita acá.
- [x] ~~Recibir de Duncan las tres pruebas de `#shopify` (aprobada, negada y «Volver a la tienda»)~~ — 2026-11-10 en
      qa, revisadas en el admin: #1034 Pagado (504844), la negada sin pedido (504845) y #1035 Pendiente (504847). Duncan
      tiene acceso al admin de `creditop-dev-store` con el rol «Atención al cliente». La prueba en prod espera la infra de
      Dani y el visto bueno de Oscar, que pidió parar las pruebas en prod el 2026-11-12.
- [ ] Dar al comprador cómo cancelar y volver al checkout (requisito 5.2.6 de la App Store): la app manda `back_url`
      a payment-link y rechaza la sesión al volver. Es la pieza A del estándar de la tarea #112
      (`ecommerce-cancelacion-de-pedidos`); el link en todas las pantallas del wizard es su pieza B. Termina con una
      compra en `creditop-dev-store` cancelada desde el wizard que vuelve al checkout.
- [ ] En `creditop-dev-store`, sin código: teléfono de la dirección de envío en «Obligatorio» y la pantalla de pago con
      el logo y los colores de Creditop; termina con una compra de qa que llega con `billing.phone`.
- [ ] Armar la tienda simple de Shopify: un tema Liquid mínimo (portada con las bicicletas, producto, carrito)
      versionado en my-tools junto a `tienda-simple` y subido sin publicar con `shopify theme push`; termina
      publicado en `creditop-dev-store` en lugar de `test-data`. El checkout no es parte del tema (ver bloque del
      2026-11-06).
- [ ] Decidir y armar el auto-onboarding de Shopify como una página propia de la app (nacimiento, expedición y
      aceptación antes de pedir el payment-link); termina con una compra en `creditop-dev-store` que entra por
      «validando» sin SMS.
      Depende de: Miguel / Producto — si se hace, y con qué textos de aceptación.

- [x] ~~La app atiende la sesión de pago y pide la URL a `payment-link`~~ — repo `shopify` (23a7845), entró a
      `develop` con [shopify#22](https://github.com/Creditop-SAS/shopify/pull/22) y ya está en `main`: `/payments/session`, la configuración
      por tienda (hash + token cifrado, `paymentsAppConfigure`), la vuelta y el webhook. Probado con la app real en
      local contra el mock; la idempotencia está atada a la tienda.
- [x] ~~Probar la app en la tienda de desarrollo con el checkout real~~ — `creditop-dev-store.myshopify.com`, con
      `shopify app dev`: la compra llega a `payment-link` y el comprador cae en el wizard (pedido 7407).
- [x] ~~Resolver la sesión de pago en Shopify cuando llega el webhook de Creditop~~ — resolve, reject y pending por
      la Payments Apps API, con el webhook firmado por sesión (HMAC). Aprobada → pedido #1009 «Pagado»; negada →
      vuelve al checkout. Probado con el checkout real y el simulador de resultado del backend local.
- [x] ~~Probar el cierre con una solicitud real, sin atarla a mano~~ — en qa, con el `payment-link` de dev: la solicitud
      503726 se ató sola al pedido 7943 y, autorizada con el simulador de qa, la sesión de Shopify quedó resuelta.
- [ ] Pedirle a Oscar que revoque el token de ecommerce de `c390eed9` que se pegó en el chat y emita otro; termina
      cuando el viejo responde 401.
      Depende de: Oscar.
- [ ] Antes de publicar la app: sacar de `shopify.app.creditop-ecommerce-payments.toml` los permisos de prueba
      (`write_products`, `write_publications`, `write_locations`, `write_inventory`, `write_markets`, `write_themes`,
      `write_shipping`; hoy sólo en la copia local) y declarar `supported_payment_methods` acordes a un BNPL.
      Hecho en la rama: la config publicable pide sólo pagos (la de prueba es `…-local.toml`) y la extensión declara
      `generalfinancing` con «Financia tu compra con Creditop», sólo Colombia.
- [ ] Pedir el ícono propio de Creditop en la lista de medios de pago de Shopify (repo público
      `activemerchant/payment_icons`); termina cuando la extensión puede declarar `creditop` en vez de
      `generalfinancing`.
- [ ] Que el webhook de Creditop a las tiendas traiga autenticación propia (hoy, para «Desarrollo propio», va sin
      nada y la app se protege con la firma en la URL); termina con una decisión escrita acá.
      Depende de: Oscar — el contrato del webhook de la doc v1.0.2.
- [x] ~~Sacar de la tienda de desarrollo el método manual «creditop» y pasar la moneda base a COP~~ — hecho el
      2026-10-19: la tienda quedó sólo con Colombia, en COP, y con «Creditop» como único medio de pago.
- [ ] Revocar el Bearer de Sanctum que estuvo escrito en el repo `shopify`; termina cuando ya no autentica. En la
      rama `payment-link` salió del árbol junto con la PII y los artefactos (`dist/`, logs, `dev.sqlite`,
      `shopify-app-info.json`), pero sigue en 2 commits de la historia.
      Depende de: Infra — dónde se emitió el token y quién lo revoca.
- [x] ~~Desplegar la app PÚBLICA de producción «Creditop»~~ (app 447249776641, `client_id` 1b511175…) — hecho:
      creditop-3 y después **creditop-5** (2026-11-30, con `ecommerce-app.creditop.com`), instalada en
      `creditop-dev-store` y con las cuatro pruebas (aprobar, rechazar, cancelar, reembolsar) en `ok: true`.
- [ ] Decidir, cuando Shopify apruebe la app, qué pasa con la rama local `feat/core-801-app-publica-produccion` del
      repo `shopify` (7 commits sobre main, sin push): subirla con un PR a `develop` o borrarla. Termina con la rama en
      un PR o borrada (`bin/repos delete shopify feat/core-801-app-publica-produccion --apply`, que deja respaldo).
      **Por qué queda local mientras dura la revisión** (decisión de Miguel, 2026-12-12): no hace falta para aprobar
      —lo que Shopify revisa ya está publicado— y no toca el servidor; sólo trae lo que DESPLIEGA la app pública:
      `shopify.app.production.toml` (nombre, `embedded = false`, permisos de pagos, webhooks de cumplimiento),
      `npm run deploy:qa` / `deploy:production`, el uid de la extensión `badac230…` y `docker/llaves-app.sh`. main sólo
      conoce la app de qa (`shopify.app.creditop-ecommerce-payments.toml`, `client_id` 9bad40b9…). Es la única copia
      de esa configuración: si la revisión pide un cambio de la APP (permisos, nombre, extensión), la versión nueva se
      despliega desde esta rama; un cambio del servidor va por develop → main con tag, como siempre, y no la necesita.
      **Por qué no se publicó antes:** nació el 2026-11-13 como herramienta de despliegue, cuando el deploy todavía se
      rechazaba por los permisos de pagos, y sirvió para desplegar creditop-3 y creditop-5 sin pasar por un PR; la pila
      no registra otra razón. Si se pierde, la configuración se vuelve a bajar de Shopify con su CLI.
      Depende de: Shopify — la aprobación de la revisión (reenviada el 2026-12-12).
- [ ] Recibir de Shopify, en el ticket **72090155** de Shopify Support (support@shopify.com, Miguel en copia: se
      comenta respondiendo el correo), la confirmación de que el acuerdo de reparto de ingresos figura firmado para el
      Partner ID 4296643. Termina con la respuesta escrita acá. Sin el acuerdo firmado, Shopify rechaza la revisión.
      Depende de: Shopify — Payments Partnerships, a quien Patrick escaló el caso el 2026-11-13.
- [ ] Pedir la revisión de la app pública desde su página en el Partner Dashboard, con la versión apuntando a
      producción (no a `shopify-app.dev.creditop.com`). Termina con la app en revisión.
      Depende de: la copia pública y la confirmación del acuerdo.
- [ ] Decidir qué se hace con la app custom actual cuando la pública funcione (borrarla o dejarla para pruebas).
      Shopify no lo contestó en el chat. Termina con la decisión escrita acá.
- [ ] Confirmar con Shopify que la app offsite sirve para tiendas en Colombia con COP y cómo aplican la liquidación a
      5 días y los reembolsos a un BNPL. Ya no por paymentspartners@shopify.com, que dejó de ser la vía de soporte: por
      el caso de Shopify Support. Termina con la respuesta escrita acá.
      Depende de: Shopify — el caso de Shopify Support del 2026-11-13.
- [x] ~~Desplegar la app (`shopify app deploy`) contra un host fijo de pruebas~~ — activa `creditop-12` (2026-11-11),
      desde `develop`: la app en `shopify-app.dev.creditop.com` y la sesión de pago y el reembolso en `:8443` con mTLS
      (modo verify, sólo la CA de Shopify). Los cuatro desenlaces y el reembolso rechazado pasan por ahí.
- [x] ~~Probar contra el `payment-link` de verdad~~ — #1682 mergeado a `qa` el 2026-10-19; todo el recorrido en qa
      (aprobado, pendiente, negado, reembolso rechazado y la plataforma 4) corrió contra él.
- [x] ~~Agregar Shopify al catálogo `ecommerces` (id 4) y poder marcar una credencial con `ecommerce_type_id=4`~~ —
      entró a `qa` con [#1689](pr:legacy-backend#1689) y ya está en `main`: siembra, `ShopifyNotifier` y
      `ecommerce_type` en el alta de la Partner API. Credencial de
      prueba local: sucursal `f1681537`, tipo 4.
- [x] ~~Marcar la plataforma de una sucursal sin el admin de legacy-application~~ — `php artisan ecommerce:platform <hash>
      [shopify]` en el mismo PR (c5250f71), probado en local. legacy-application va a desaparecer: su admin no se toca.
- [x] ~~Publicar `POST /legacy-api/ecommerce/payment-link` (y `/status`) en el gateway de producción~~ — medido el
      2026-10-21 (tarea #102): las dos rutas responden 401 sin token en `v2.api.creditop.com/legacy-api`.
- [ ] Que la app tome el celular y el nombre de las direcciones cuando la sesión no los trae en `customer`: en qa
      los cuatro pedidos de Shopify (7943, 7947, 7963, 7965) llegaron sin celular. Shopify manda
      `customer.phone_number` sólo si el comprador eligió contacto por celular; las direcciones (`billing_address`,
      `shipping_address`) traen su propio `phone_number`, opcional. Termina con `paymentLinkBody` cayendo a esos
      campos y un pedido de qa con `billing.phone`. El código está (hoy en el commit único del PR #22, 2b14e52, con
      tests); falta el pedido de qa: pide la app corriendo con `npm run dev` y una compra en `creditop-dev-store` con
      contacto por correo y celular en la dirección.
- [x] ~~Revisar y mergear `Creditop-SAS/shopify#22`~~ — mergeado a `develop` el 2026-11-04; detrás, #23, #24, #26 y
      #27 (también a `develop`, 2026-11-09). El repo `shopify` no tiene rama `qa`: `main` sigue en el commit inicial
      hasta el despliegue de producción (pendiente de infra). La plataforma 4 de legacy-backend ya no espera a
      `Creditop-SAS/legacy-backend#1693`: entró a `main` por 51181aaf3 y está en prod desde v0.6.29 (`ecommerces` id 4 =
      Shopify). El #1693 quedó en conflicto con esa misma migración y sólo agregaría el `unguarded` de la siembra, que
      en prod no hizo falta porque el autoincremental ya daba 4.
- [x] ~~Que los pedidos de la tienda de prueba salgan atribuidos a Shopify en qa~~ — con un comercio propio (362,
      sucursal ecommerce `8ffe96e2`, credencial tipo 4) en vez de pasar `c390eed9`, que usa también VTEX. Pedido 7963
      con `ecommerce_id=4` → #1012 `PAID`.

- [ ] Definir con Producto el reembolso manual. Shopify sólo deja aprobar o rechazar un reembolso: no tiene el «hacelo
      a mano» de VTEX (`refund-manually`), y rechazarlos todos (lo de hoy) choca con su requisito de que el comercio
      pueda reembolsar. La propuesta: la app aprueba la sesión (`refundSessionResolve`) y avisa a Creditop con el pedido
      y el monto, y operaciones cancela o ajusta el crédito aparte. Producto decide si la tienda puede mostrar
      «reembolsado» antes de que se cancele el crédito y quién devuelve la plata (¿el comercio a la entidad?).
      Depende de: Producto. Termina con la regla escrita acá y la app aprobando y avisando.
- [ ] Renovar las CRL de Shopify en el trust store del ALB (las de la intermedia y la raíz, en PEM, cada semana) y
      avisar si falla. Termina con la revocación cargada en dev y en prod y el job corriendo.
      Depende de: Dani — un módulo de infra que las renueve.
- [ ] Cerrar `/payments/session` y `/payments/refund` en el 443 con una regla explícita de respuesta fija (hoy se
      cierran porque ninguna regla las manda a la app). Termina con la regla en dev y en prod.
      Depende de: Dani — infra.
- [ ] Que el backend de qa llegue a `playground.creditop.com`, para que el aviso de fin de solicitud le llegue solo al host
      que se sirve por el playground (`/s/shopify.app.miguel.com`). Hoy el balanceador `alb-internal-tools` (cuenta de
      producción, grupo `sg-000e5f43000d3c97d`) sólo deja entrar 3 IPs en el 443 —las de la VPN— y qa sale por otra: el
      aviso de la solicitud 504501 dio `cURL error 28` a los 10 s y no se reintenta. Mientras tanto, la Store demo de
      ecommerce lo manda con «Avisar como Creditop». Termina con un aviso de qa que llega al host (pedido en `paid`
      sin el botón). Depende de: Infra — sumar la IP de salida de qa/dev a ese grupo, o decidir otra forma.

- [ ] Versión posterior · un aviso «Paga con Creditop» en la página del producto, antes del checkout, como el de Addi
      (texto con cuotas y un modal que explica cómo comprar). En Shopify sería un bloque de tema de la app (theme app
      extension). Termina con el aviso instalado en una tienda. Depende de: Producto — qué cuotas o monto mostrar.
- [ ] Versión posterior · un formulario para pedir los datos que la tienda no trae (tipo y número de documento, fecha
      de expedición), como el del pago con tarjeta, para que el wizard no los vuelva a pedir. Ojo: una extensión de
      pago offsite no dibuja campos en el checkout (los campos de tarjeta son de otro tipo de extensión); habría que
      ver si alcanza con una extensión de UI del checkout y en qué planes de Shopify existe. Termina con la forma
      decidida. Depende de: Producto — qué datos se piden y si el wizard confía en ellos.

## Objetivo

Que una compra en una tienda Shopify llegue a Creditop por la misma puerta que VTEX y quede atribuida a su sucursal:

1. **URL**: Shopify llama a la app (sesión de pago offsite); la app le pide la URL a `POST /api/ecommerce/payment-link`
   (CORE-746) servidor a servidor y responde un `redirect_url` que sólo lleva `?ref=`. Ni el token de la sucursal ni
   los datos del comprador pasan por el navegador.
2. **Origen**: una tienda Shopify = una sucursal. La app guarda, por tienda, el `hash` de la sucursal y su token; el
   pedido queda con `allied_branch_id` (sucursal) y `origin=payment_link`. La plataforma (`ecommerce_id=4`) pide
   sumar Shopify al catálogo: hoy queda con el tipo de la credencial.

## Dónde se toca

**shopify** (app React Router; `develop` → `main`, y producción se despliega desde los tags `v0.0.x` de `main`)
- `app/creditop.server`: el mapeo de la sesión de pago a `payment-link` (`id → order_key`, `group → id`,
  `amount → total`, `customer → billing`; Shopify no trae documento), el host por ambiente (`CREDITOP_API_URL` lo
  pisa en local) y el cifrado del token (AES-GCM con `CREDITOP_TOKEN_KEY` o el secreto de la app).
- `app/routes/payments.session`: el `payment_session_url`. Deduplica por id de sesión y tienda (otra tienda con el
  mismo id recibe 409), 422 si la tienda no está configurada. La autenticación de Shopify (mTLS) se termina en infra.
- `app/routes/app._index`: la configuración de la tienda (código de la sucursal, token, ambiente) y
  `paymentsAppConfigure`. Reemplaza la pantalla que tenía el Bearer y la PII escritos.
- `app/payments-apps.server`: el cliente de la Payments Apps API (`paymentsAppConfigure`, `paymentSessionResolve`,
  `Reject`, `Pending`), con la sesión offline de la tienda.
- `app/routes/webhooks.creditop`: valida la firma de la URL (`?s=&sig=`), traduce el `status` de Creditop
  (`completed` / `failed` / `cancelled` / `pending payment`) y resuelve, rechaza o deja pendiente la sesión.
- `app/routes/payments.return.$sessionId`: devuelve al comprador a donde dijo Shopify; si el resultado todavía no
  llegó, deja la sesión pendiente. `app/routes/payments.go.$sessionId`: el salto HTTPS al wizard.
- `app/routes/local.shop-config`: sólo con `CREDITOP_LOCAL=1`, carga una tienda sin el admin de Shopify.
- `prisma/schema.prisma` + migración: `CreditopShop` y `CreditopPaymentSession`.
- `extensions/creditop-offsite/shopify.extension.toml`: `payment_session_url` apunta a la app (`/payments/session`).

**legacy-backend**
- `POST /api/ecommerce/payment-link` es de Oscar (legacy-backend#1682, borrador). Para la plataforma: sembrar Shopify
  (4) en `ecommerces` y su notificador en `config/ecommerce.php`, como el de VTEX.

**frontend-monorepo**
- Sin cambios: el wizard abre `?ref=` en `qa` (`apps/loan-request-wizard/app/routes/ecommerce/checkout.tsx`).

## Cómo se ataca

1. Limpieza del repo y la app pidiendo la URL a `payment-link` (hecho en la rama `payment-link`, probado en local
   contra el mock).
2. Cuando #1682 esté sobre `qa`, repetir la tienda demo contra la API de verdad.
3. Con cuenta Partner: `shopify app dev` sobre una tienda de desarrollo.
4. La resolución hacia Shopify (`paymentSessionResolve` / `Reject`), refund, GDPR y el catálogo id 4, en otra tarea.

## Lo que se evaluó y NO se eligió

- **Que la app arme la URL base64 del contrato unificado**: pone la credencial del comercio en el navegador y
  duplica en TypeScript la serialización PHP.
- **Un adaptador `/shopify/init` en legacy-backend**: descartado por decisión de Miguel (2026-10-19): la app llama
  directo a `payment-link`, la misma API que usan todas las tiendas.
- **Todo en legacy-backend (sin app)**: habría que replicar en PHP el OAuth de Shopify, el guardado de tokens por
  tienda y la autenticación de cada request de Shopify. El análisis de CORE-689 recomienda la app.
- **Un checkout UI extension (`purchase.checkout.block.render`) con un botón «Pagar con Creditop»**: depende del plan
  de la tienda y no es el flujo de Payments Apps; Shopify no lo reconoce como medio de pago.
- **Mandar la sucursal en cada sesión**: una tienda = una sucursal (decisión de Miguel, 2026-10-19).

## Lo que NO entra

- Resolver la sesión hacia Shopify (aprobado/negado), capture, void, refund y webhooks GDPR.
- Homologación como Payments Partner y publicación de la app.
- Despliegue de la app (hosting, base de datos que no sea SQLite, un `client_id` por ambiente).

## Cómo se comprueba — y el MATERIAL para volver a hacerlo

**La tienda demo (verificado el 2026-10-19).** Mientras `payment-link` no esté en el backend local, un mock de su
contrato (el de legacy-backend#1682) más el plugin de Shopify simulado, con el wizard en :5174 y legacy-backend local:

```sh
make harness-store            # http://localhost:8113/ · elegir «Shopify» y la sucursal c390eed9, «Pagar con Creditop»
```

La página muestra los cuatro saltos (plataforma → plugin → `payment-link` → plugin → comprador) y «Ir a Creditop»
abre el wizard con `?ref=`. El webhook del backend llega a `/webhook/shopify` y se ve en la misma página.
Con la app REAL (repo `shopify`, rama `payment-link`): `npm ci && npx prisma generate && npx prisma migrate deploy`
y `npm run local` la levanta en :8115 sin Shopify; la tienda carga la sucursal por `POST /local/shop-config` (sólo
con `CREDITOP_LOCAL=1`) y le manda la sesión a `/payments/session` (la barra dice «plugin: real»).

**Con el checkout real de Shopify (verificado el 2026-10-19).** En el repo `shopify`, rama `payment-link`:
`CREDITOP_API_URL=http://localhost:8113 CREDITOP_LOCAL=1 npx shopify app dev --config
shopify.app.creditop-ecommerce-payments.toml --store creditop-dev-store.myshopify.com`. Con el túnel que imprime, poner
`payment_session_url` y `refund_session_url` de `extensions/creditop-offsite/shopify.extension.toml` en
`<túnel>/payments/session` y `<túnel>/payments/refund` (no se commitea; `shopify app dev` lo toma solo), cargar la sucursal con
`POST <túnel>/local/shop-config`, tocar «Guardar» en la app del admin, activar «Creditop - Pago Seguro» en modo de
prueba (Configuración → Pagos) y comprar en el mercado Colombia eligiendo esa opción (no el método manual «creditop»).

**Contra qa, con la tienda de desarrollo (verificado el 2026-10-22: el pedido llega a qa con los datos del contacto).**
Pide la VPN de dev para el simulador y la base de qa.

| para qué | dirección |
|---|---|
| la tienda donde se compra | https://creditop-dev-store.myshopify.com |
| el admin de la tienda (la app, pagos, pedidos, pantalla de pago) | https://admin.shopify.com/store/creditop-dev-store |
| la app en tu máquina (cambia en cada arranque) | `https://<túnel>.trycloudflare.com`, el que imprime `shopify app dev` |
| el wizard al que llega el comprador | `https://originaciones-qa.dev.creditop.com/ecommerce/e4a51ff3f/checkout?ref=<ref>` |
| payment-link de qa (lo llama la app) | https://api.dev.creditop.com/legacy-api/ecommerce/payment-link |
| aprobar la solicitud (simulador; sólo por la dirección interna) | `POST http://legacy-backend-qa.inertia-develop/simulator/aggregator-result` |
| qué recibe el wizard para prellenar | `GET http://legacy-backend-qa.inertia-develop/api/onboarding/ecommerce-request/by-user-request/<solicitud>` |

La sucursal de prueba es `e4a51ff3f` (`e4a51ff3f-fake`, id 2227, del comercio 362 «PRUEBA AUTO Shopify», propio de
estas pruebas), con la credencial tipo 4 (Shopify) y el token 28 en `personal_access_tokens`. La anterior, `8ffe96e2`
(id 2219), está deshabilitada y sin token: el `ECOMMERCE_TOKEN_8ffe96e2` de `harness/.env.qa` (id 17) ya no existe en
qa y no sirve. Un token se ve una sola vez al emitirlo: la base guarda sólo su sha256 y no se recupera.

El token 28 no está en ningún `.env`: vive cifrado en la base local de la app (`creditop-shopify-pg`, tabla
`CreditopShop`, tienda `creditop-dev-store.myshopify.com`), con la llave que la app deriva de `SHOPIFY_API_SECRET`.
Ese secreto no está en `.env`: lo pasa `shopify app dev` y se lee con
`cd ~/Desktop/CREDITOP/github/shopify && npx shopify app env show --config shopify.app.creditop-ecommerce-payments.toml`.
Para llevarlo a otra base (el `docker/` del repo shopify, por ejemplo) se descifra con esa llave y se vuelve a cifrar con la
del destino, sin imprimirlo.

**Con la app desplegada en dev (desde el 2026-11-09, lo de siempre):** no se levanta nada. La versión publicada de la app
apunta a `https://shopify-app.dev.creditop.com`, que despliega sola la CI al mergear a `develop`, y `creditop-dev-store`
ya tiene la sucursal `e4a51ff3f` y Creditop activo en Pagos. Se compra en la tienda (paso 4) o con:

```sh
make jarvis-recipe APP=shopify RECIPE=credit-outcome
```
Resultado: pedido #1032 PAID y solicitud 504801 en 11 (2026-11-09). Si la tienda manda a un `trycloudflare.com`, quedó
una vista previa de `shopify app dev`: se quita con `npx -y @shopify/cli@latest app dev clean --config
shopify.app.creditop-ecommerce-payments.toml --store creditop-dev-store.myshopify.com`.

**Con la app local y el túnel** (sólo para probar código sin desplegar; le gana a dev en la tienda mientras corre):

1. **Levantar la app** (la rama de #22), en una terminal propia porque es interactiva:
   ```sh
   cd ~/Desktop/CREDITOP/github/shopify && CREDITOP_ENVIRONMENT=develop npx shopify app dev --config shopify.app.creditop-ecommerce-payments.toml --store creditop-dev-store.myshopify.com
   ```
   Imprime `Using URL: https://<túnel>.trycloudflare.com`. Si el pago falla con «There was an issue processing your
   payment», casi siempre es esto: la app no corre o la extensión apunta a un túnel viejo.
2. **Apuntar la extensión al túnel:** `payment_session_url` y `refund_session_url` de
   `extensions/creditop-offsite/shopify.extension.toml` → `<túnel>/payments/session` y `<túnel>/payments/refund`. No se
   commitea; `shopify app dev` lo toma solo (`creditop-offsite │ Configuration accepted`).
3. **Revisar la sucursal en la app** (admin → Apps → CREDITOP-ECOMMERCE-PAYMENTS, o la tecla `p` en la terminal): ya
   está cargada con `e4a51ff3f` y el token 28, guardados en su Postgres local (`creditop-shopify-pg`, tabla
   `CreditopShop`). La pantalla muestra el final del token; si dice que no se puede leer (cambió la llave) o el pago
   responde 401, hay que emitir un token nuevo para `e4a51ff3f` en qa (`ecommerce:issue-token`), pegarlo y «Guardar».
4. **Comprar** en la tienda, mercado Colombia, eligiendo «Creditop» (no el método manual «creditop»). El contacto es
   «correo o celular»: llega a Creditop sólo el que se dé. Para que llegue el celular con contacto por correo, la tienda
   tiene que pedir el teléfono en la dirección (Configuración → Pantalla de pago).
5. **Revisar qué llegó** (sucursal, plataforma Shopify = 4 y datos del comprador):
   ```sql qa
   SELECT er.id, er.ecommerce_id, er.allied_branch_id, er.origin, er.data FROM ecommerce_requests er JOIN user_requests_by_ecommerce_request l ON l.ecommerce_request_id=er.id WHERE l.user_request_id=<solicitud>
   ```
6. **Aprobar** con el simulador, como en VTEX:
   `curl -X POST http://legacy-backend-qa.inertia-develop/simulator/aggregator-result -H 'Content-Type: application/json' -d '{"user_request_id":<solicitud>,"status":11}'`.
   qa avisa a la app por el webhook firmado y la sesión de Shopify queda resuelta (pagada).

Con la API de verdad: `make harness-store A=restart PAYMENT_LINK_URL=http://localhost/api/ecommerce/payment-link
PAYMENT_LINK_TOKEN=<token de ecommerce:issue-token>`.


## Referencias

- Estado para el equipo: `artifacts/creditop-para-shopify.html` (publicado como «Creditop para Shopify»,
  https://claude.ai/artifact/EEAZoVAyBTTmxogHyesqbK, privado hasta compartirlo).

- CORE-689: «Análisis técnico de las integraciones VTEX y Shopify para producción» (Confluence, página 698580994),
  secciones 8 a 11 y 15.3 (brechas SHP-xx).
- Tarea #102 (`integracion-vtex`): la misma puerta para VTEX.
- Tarea #99 (`auto-ecommerce`): la apertura por referencia.

## Tarea (publicable)

## En una línea
Una tienda Shopify puede ofrecer Creditop como medio de pago y cada solicitud queda atribuida a la sucursal de esa
tienda.

## Por qué
Hoy no existe una integración de Shopify que funcione: la app es un prototipo sin el servicio que atiende el pago, y
contiene credenciales y datos personales que no deberían estar ahí.

## Qué cambia
- Al elegir Creditop en el checkout de Shopify, el comprador llega a Creditop con un enlace que sólo lleva una
  referencia; los datos del pedido los guarda Creditop.
- El comercio configura en la app la sucursal a la que pertenece su tienda, y cada pedido queda registrado con esa
  sucursal y con Shopify como plataforma.
- Cuando la solicitud termina, el pago se cierra solo en Shopify: aprobada queda pagada, negada o cancelada vuelve
  el comprador al checkout, y si el comprador vuelve antes, el pedido queda pendiente hasta el resultado.

## Alcance
- Una tienda Shopify corresponde a una sola sucursal del comercio.
- No incluye reembolsos (hoy se rechazan con un mensaje para el comercio), el alojamiento con URL fija ni la
  publicación de la app.

## Dónde probar
QA, con una tienda de desarrollo de Shopify y una sucursal ecommerce configurada como Shopify.

## Cómo validar
- Pagar con Creditop en la tienda de desarrollo: el comprador llega a Creditop con el monto precargado.
- El enlace no trae datos del pedido ni la credencial del comercio.
- Dos tiendas configuradas con sucursales distintas generan pedidos en sus sucursales.
- Aprobar la solicitud: el pedido en Shopify queda pagado. Negarla: el pago queda fallido.

## Cambios en datos
- Shopify como plataforma en el catálogo de ecommerce.
- Alta de la sucursal ecommerce de la tienda con su credencial marcada como Shopify.

## Criterios de aceptación
- Todo pedido que entra por Shopify tiene sucursal y plataforma Shopify registradas.
- Ninguna credencial ni dato personal queda escrito en el código de la integración.

## Dependencias / contraparte
- Shopify: que admita la app de pagos para Colombia y la aprobación de Creditop como socio de pagos.
- Infra: revocar el token expuesto.
