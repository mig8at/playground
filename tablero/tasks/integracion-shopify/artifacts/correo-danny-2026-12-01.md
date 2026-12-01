# Correo a Danny (Shopify Support, ticket 72090155): app enviada a revisión — borrador del 2026-12-01

Lo envía Miguel en el hilo del ticket, **después** de darle a «Enviar a revisión». Reemplaza al borrador del 2026-11-30
(ya no hace falta preguntar por el precio: Oscar confirmó el 2026-12-01 que no se cobra).

## En inglés (para enviar)

Hi Danny,

Thank you for your help throughout this process. We have submitted the Creditop app (447249776641) for review. Here is a summary:

- **Version:** creditop-5 is active. It moves the app to a domain without "shopify" in it (ecommerce-app.creditop.com) and keeps the creditop-3 payments extension UID, as you asked.
- **Tests in production (test mode):** we repeated approve, decline, cancel, and a refund from the Shopify admin on the new domain. All four worked.
- **Listing:** completed in English, with screenshots, testing instructions, a dedicated test branch for the reviewers, and an unlisted screencast on YouTube: https://youtu.be/fxemwD2ZvIw
- **Pricing:** the app is free, with no subscription or monthly fee.
- **Customer data:** we marked that the app does not need protected customer data. It only has the payments scopes (write_payment_gateways, write_payment_sessions). The only buyer details it uses are the ones Shopify includes in the payment session at checkout, to start the credit application with Creditop. It does not read customers or orders through the Admin API.

Please let us know if the review team needs anything else.

Thanks,
Miguel

## En español (para revisarlo)

Le contamos a Danny que ya enviamos la app a revisión, con creditop-5 activa (dominio nuevo y el mismo UID que pidió). Le decimos que repetimos las cuatro pruebas en el dominio nuevo, que la publicación quedó completa con el video en YouTube y que la app es gratis. También le explicamos que marcamos que no necesita datos protegidos de clientes: solo tiene permisos de pagos y usa los datos del comprador que trae la sesión de pago, sin leer clientes ni pedidos de Shopify. Al final le pedimos que nos avise si falta algo.
