# Respuesta a App Review para el reenvío (2026-12-11)

Lo pidió Danny el 2026-12-11 13:52: una respuesta breve a cada hallazgo, con qué cambió y qué dieron las pruebas nuevas, en
el hilo de App Review (no en su ticket). El correo de la pausa no admite respuesta, así que este texto va donde el
formulario de reenvío deje escribir una nota para los revisores; si no hay campo, al principio de «Instruction notes»
no cabe (quedan ~400 caracteres): se decide al reenviar.

Pruebas que lo sostienen, todas en producción con la v0.0.3 en `creditop-dev-store` (COP, modo de prueba):

| flujo | cuándo | sesión | resultado |
|---|---|---|---|
| Aprobar | 2026-12-11 ~10:10 | — | pedido #1045 «Pagado», 800.000 COP |
| Rechazar | 2026-12-11 ~14:27 | `rHLJYVr2CfkHkOZQL6Jzg88SQ` | vuelve al checkout con «Se produjo un error al procesar tu pago»; log `decision: 'decline', ok: true` |
| Cancelar | 2026-12-11 ~14:29 | `rTDjNAJxduhQx9mpCxhrWJXT7` | vuelve al checkout con «Se canceló tu pago»; log `decision: 'cancel', ok: true` |
| Reembolsar | 2026-12-11 ~14:44 | refund `zZ99sMDi1Xkg2YyWtu0lXwD0t` | #1045 «Reembolsado», pago neto 0; log `refund_session.received` 800000.00 COP → `test_resolved ok: true` |

Que una sesión llegue a la página de prueba (`creditop.payment_session.test_page`) ya prueba que vino en COP y con
`test: true`: la ruta rechaza antes cualquier otra moneda, y la página de prueba exige `session.test` en producción.

```text
Thank you for the review. Below is a short answer to each finding, what we changed, and the result of the new tests. All tests were run on December 11, 2026 against the production deployment being resubmitted, on our test store creditop-dev-store (Colombia, COP), with Creditop in test mode.

1) "There was an issue processing your payment" (USD store)
Cause: the review store charged in US dollars. Creditop only finances purchases in Colombian pesos (COP), so the app declined the payment session as unsupported currency.
Change: the testing instructions now ask, at the top, for a store with Colombia as its country and COP as its currency; the app's configuration page now warns when the store does not charge in COP.
Result: on a COP store the payment session reaches the Creditop test page and all four flows pass (see below).

2) "No se pudo comprobar el token con Creditop" (token could not be verified)
Cause: an error on our server between November 24 and December 4 made every token check fail. It is fixed.
Change: the app now trims spaces and invisible characters from the pasted token and logs why a check fails.
Result: the dedicated test branch code and token in the instructions were verified again on December 11; the app shows "Conectada a la sucursal …".

3) Webhooks (app/uninstalled and compliance) returned 500
Cause: when a store uninstalled the app after its access token had expired (tokens expire every hour), the token refresh failed before the webhook was handled.
Change: if the refresh fails, the app verifies the webhook HMAC signature itself and processes the webhook without a session.
Result: uninstalling more than one hour after the last token refresh now returns 200 in production; in our development environment, a webhook with a forged signature returns 401.

4) IP allowlist
Change: the app's IP allowlist is configured in the Dev Dashboard with our production egress IP. The test store shows no pending issues for the app, and reinstalling with the allowlist in place worked.

New test results (COP, test mode, production):
- Approve: thank-you page, order Paid (COP 800,000).
- Decline: back to checkout with a payment error; no order.
- Cancel: back to checkout with a cancelled message; no order.
- Refund: from the admin, the paid order went to Refunded (COP 800,000); the app resolved the refund session automatically.

The updated testing instructions and screencast are in the submission.
```

## Guion del screencast nuevo (en inglés, ~2–3 min)

Danny pide screencasts actualizados en inglés o con subtítulos. La app está en español: los textos en pantalla van en
inglés (o subtítulos) en cada paso. Se graba en `creditop-dev-store`, con la ventana del navegador sin datos personales
ni el token completo (taparlo o pegarlo fuera de cámara).

1. **Store settings** — Settings → Store details / Markets: *"The store charges in Colombian pesos (COP), country Colombia."*
2. **Configure** — Apps → Creditop: *"Enter the dedicated test branch code and token, then Connect branch."* Se ve
   «Conectada a la sucursal e1a675cc3».
3. **Activate** — Settings → Payments → Creditop activo con «Modo de prueba»: *"Creditop is active in test mode: no
   credit is requested and no money moves."*
4. **Approve** — producto → checkout → Creditop → Pay now → «Aprobar crédito». *"Expected: thank-you page, order Paid."*
   Mostrar el pedido «Pagado» en Orders.
5. **Decline** — otra compra → «Rechazar crédito». *"Expected: back to checkout with a payment error; no order."*
6. **Cancel** — otra compra → «Cancelar y volver a la tienda». *"Expected: back to checkout with a cancelled message;
   no order."*
7. **Refund** — Orders → el pedido aprobado → Refund → confirmar. *"Expected: refund goes from pending to Refunded to
   Creditop."*

Subido el 2026-12-11, oculto, al canal «Creditop Apps»: https://youtu.be/giqq_ADAAU4. Va en «Screencast URL»; Drive y Vimeo no los acepta el campo.
