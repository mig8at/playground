# Instrucciones para la revisión de pagos de Shopify — segundo envío (listo el 2026-12-11)

Reemplaza a `review-instructions-2026-11-23.md` para volver a enviar la app después de la pausa (desde el 2026-12-12).
Cambia sólo lo que la revisión del 2026-12-10 encontró: la tienda del revisor cobraba en USD (la app sólo financia en COP)
y, en la primera revisión (2026-12-01), el token no se pudo comprobar porque el backend de producción respondía 500 a
toda llamada con token de sucursal (arreglado y desplegado el 2026-12-04). Quedan entre corchetes sólo los dos secretos
(el token y la contraseña de la tienda), que se pegan directo en el formulario de Shopify.

Antes de enviar, confirmar con una captura:
- ✔ el interruptor se llama «Modo de prueba» en la configuración de pagos de Creditop (captura de Miguel del 2026-11-23);
- ✔ la sucursal dedicada `e1a675cc3` (producción, sucursal 2623) pasó «Guardar cambios» y las cuatro pruebas el 2026-11-23;
- ✔ la sucursal quedó sin entidades (Oscar, 2026-11-23) y el modo de prueba sigue funcionando.
- ✔ 2026-12-11, en producción con la v0.0.3: `creditop-dev-store` cobra en COP (el checkout muestra «COP $ 800.000,00»),
  la app abre «Conectada a la sucursal e1a675cc3» y «Guardar cambios» comprueba el token sin errores; el pago de prueba
  aprobado dejó el pedido #1045 «Pagado»; la desinstalación pasada la hora respondió 200 y la reinstalación entró con la
  lista de IPs aplicada (Dev Dashboard: «Se bloquearían 0 solicitudes»).

El token NO se escribe en este archivo: se pega directo en el formulario de Shopify.

---

## Para pegar en «Instruction notes» (versión corta, ≤ 2800 caracteres)

El campo «Instruction notes» del formulario (Partner Dashboard → Distribución → Creditop → publicación en inglés → App testing
information) admite 2800 caracteres; la versión larga de abajo tiene ~5000 y no cabe. Ésta tiene 2391 con los dos
espacios. Visto con Jarvis el 2026-12-11: el campo y el «Screencast URL» se ven editables con la revisión en pausa.

```text
Creditop is a buy-now-pay-later payments app for Colombia. In TEST MODE no credit is requested and no money moves: the buyer sees a Creditop test page where you choose the outcome. The app screens are in Spanish; labels are quoted below.

IMPORTANT – the store must charge in Colombian pesos (COP) with Colombia as its country. Creditop only finances in COP: on a USD store every payment is declined and checkout shows "There was an issue processing your payment" (what happened in the previous review). The app's configuration page now warns when the store does not charge in COP.

Test store (already in COP, with Creditop installed, connected and in test mode): https://creditop-dev-store.myshopify.com – storefront password: [STORE PASSWORD]

Test credentials (dedicated test branch, no real credit, do not expire):
- Branch code: e1a675cc3
- Branch token: [TOKEN]
The previous "No se pudo comprobar el token con Creditop" was an error on our server (Nov 24 – Dec 4), now fixed; these credentials were verified again on Dec 11, 2026.

1. INSTALL AND CONFIGURE
On a development store that charges in COP, install with https://admin.shopify.com/oauth/install?client_id=1b511175874f3a18148d2f4a63afaf63 and approve the permissions. In Apps → Creditop («Vende a crédito en tu tienda»), enter the branch code and token and click «Conectar sucursal»; it shows «Conectada a la sucursal …». Then in Settings → Payments activate Creditop and turn on Test mode («Modo de prueba»).

2. APPROVE
Add a product to the cart, check out, choose Creditop and click Pay now. On the test page («Modo de prueba · Simula el resultado del crédito») click «Aprobar crédito». Expected: thank-you page; the order is Paid.

3. DECLINE
Same steps, click «Rechazar crédito». Expected: back to checkout with a payment error; no order.

4. CANCEL
Same steps, click «Cancelar y volver a la tienda». Expected: back to checkout with a cancelled message; no order.

5. REFUND
In Orders, open a paid test order, click Refund and confirm. Expected: the refund goes from pending to "Refunded … to Creditop"; in test mode the app approves it automatically.

How it works: offsite payments extension; sessions reach us over mTLS and are resolved through the Payments Apps API (paymentSessionResolve, paymentSessionReject, refundSessionResolve).

Contact: Miguel Ochoa – miguel@creditop.com
```

## Testing instructions (versión larga, de referencia)

**About Creditop**

Creditop is a buy-now-pay-later (BNPL) payments app for Colombia (COP). At checkout the buyer chooses Creditop, applies for
credit online with Creditop, and returns to the store with the order paid if the credit is approved.

In **test mode** no credit application is made and no money moves. Instead of our credit application, the buyer sees a
Creditop test page where the reviewer chooses the outcome. Everything below can be tested without applying for real credit.

Note: the app's screens are in Spanish (our merchants are in Colombia). The labels you will see are quoted below.

**Before you start: the store must charge in Colombian pesos (COP)**

Creditop only finances purchases in Colombian pesos. On a store whose currency is not COP (for example USD), every
Creditop payment is declined and checkout shows "There was an issue processing your payment" — this is what happened in
the previous review. Please use a development store with:

- Store currency: **Colombian peso (COP)** — Settings → General → Store defaults → Currency (it can only be changed before
  the store's first sale).
- Store address / country: **Colombia**, so the payment method is offered at checkout.

The test store below is already set up this way. When the app opens on a store that does not charge in COP, its
configuration page now shows a warning explaining this.

**Test store**

- Test store: `https://creditop-dev-store.myshopify.com` (storefront password: `[STORE PASSWORD]`), in COP, with Creditop
  installed, connected to the test branch and in test mode. Reviewers can also install the app on their own development store with
  the steps below.

**Test credentials**

- Branch code (Código de la sucursal): `e1a675cc3`
- Branch token (Token de la sucursal): `[TOKEN]`

These belong to a test branch dedicated to this review. They do not create real credits, and they do not expire.

In the previous review the app showed «No se pudo comprobar el token con Creditop» with these credentials. That was an
error on our server (it answered every branch-token request with an internal error between November 24 and December 4),
not a problem with the credentials. It has been fixed in production, and we verified the same credentials again on
December 11, 2026.

**1. Install and configure Creditop**

1. Install the app on a development store **that charges in COP** (see above) using the installation link:
   `https://admin.shopify.com/oauth/install?client_id=1b511175874f3a18148d2f4a63afaf63`.
   Approve the requested permissions.
2. The app opens in the Shopify admin (Apps → Creditop) on the page «Vende a crédito en tu tienda».
3. Under «Tu sucursal de Creditop», enter the branch code in «Código de la sucursal» and the token in «Token de la sucursal»,
   then click «Conectar sucursal». The page shows «Conectada a la sucursal …» when the token is accepted.
4. Go to **Settings → Payments** and activate **Creditop**.
5. In Creditop's payment settings, turn on **Test mode** (in a Spanish admin: «Modo de prueba»). Test orders show the banner "Test order".

**2. Approve (order paid)**

1. In the online store, add any product to the cart and go to checkout.
2. Fill in contact and shipping details, choose **Creditop** as the payment method and click **Pay now**.
3. You are redirected to the Creditop test page («Modo de prueba · Simula el resultado del crédito»), which shows the store,
   amount and a reference.
4. Click **«Aprobar crédito»** (Approve credit).
5. Expected result: you return to Shopify's thank-you page ("Your order is confirmed"). In the admin, the order is **Paid**.

**3. Decline**

1. Repeat steps 1–3 of Approve.
2. Click **«Rechazar crédito»** (Decline credit).
3. Expected result: you return to checkout with a payment error message, and you can choose another payment method or try
   again. No order is created.

**4. Cancel**

1. Repeat steps 1–3 of Approve.
2. Click **«Cancelar y volver a la tienda»** (Cancel and return to the store).
3. Expected result: you return to checkout with the message that the payment was cancelled, and you can choose another
   payment method or try again. No order is created.

**5. Refund**

1. Open an order paid with Creditop in test mode (from step 2) in **Orders**.
2. Click **Refund**, select the items or amount, and confirm the refund to Creditop.
3. Expected result: the timeline shows the refund as pending and then "Refunded … to Creditop". The order is **Refunded**.
   In test mode refunds are approved automatically by the app.

**How it works (for reference)**

- Creditop is an offsite payments extension. Payment and refund sessions reach our server over mTLS.
- The result of each payment (approve, decline, cancel) and each refund is reported to Shopify through the Payments Apps
  API (`paymentSessionResolve`, `paymentSessionReject`, `refundSessionResolve`).
- Outside test mode, the buyer goes to Creditop's credit application instead of the test page, and the session is resolved
  or rejected when the credit decision is made.

**Contact**

Miguel Ochoa — miguel@creditop.com

---

## En español (para revisarlo)

0. **Antes:** la tienda tiene que cobrar en pesos (COP) y estar en Colombia. En una tienda en otra moneda cada pago se
   rechaza («There was an issue processing your payment»), que fue lo que vio la revisión anterior. La tienda de pruebas ya
   está así, y la app ahora lo avisa en su página de configuración. Se aclara que el error del token de la primera
   revisión fue del servidor de Creditop (24-nov a 4-dic), ya arreglado.

1. **Instalar y configurar:** instalar con el enlace, abrir la app en el admin, cargar el código y el token de la sucursal
   de prueba («Conectar sucursal»), activar Creditop en Configuración → Pagos y prender el modo de prueba.
2. **Aprobar:** comprar con Creditop → página de prueba → «Aprobar crédito» → página de gracias; el pedido queda Pagado.
3. **Rechazar:** «Rechazar crédito» → vuelve al checkout con un error de pago; puede pagar de otra forma.
4. **Cancelar:** «Cancelar y volver a la tienda» → vuelve al checkout con el aviso de pago cancelado.
5. **Reembolso:** desde el pedido pagado, «Reembolsar» → la cronología pasa de pendiente a «reembolsado a Creditop»; el
   pedido queda Reembolsado. En modo de prueba la app aprueba el reembolso sola.

Se aclara que las pantallas de la app están en español y que en modo de prueba no se pide crédito ni se mueve dinero.

## Lo que falta llenar

Al pegar en el formulario de Shopify (no acá):

- `[TOKEN]`: el token de la sucursal `e1a675cc3`.
- `[STORE PASSWORD]`: la contraseña de la tienda de pruebas.

Opcional: los enlaces del screencast, si Shopify los vuelve a pedir (el video subido a Drive o a YouTube oculto).

Completado el 2026-12-11 con lo medido ese día: la fecha de la verificación, el enlace de instalación (el general de la
app pública; con la sesión de la tienda abierta lleva a la instalación o, si ya está instalada, a la app) y el contacto.
