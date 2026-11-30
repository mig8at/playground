# Contenido de la publicación (inglés) — borrador del 2026-11-30

Para el formulario «App Listing Submission» de la app pública Creditop (447249776641), idioma principal inglés:
`https://apps.shopify.com/services/partner-app-submissions/1b511175874f3a18148d2f4a63afaf63/en`. Leído con Jarvis el
2026-11-30: tenía **19 problemas** (los campos obligatorios vacíos). Cada campo va con su límite; los textos ya lo cumplen.
Lo que va entre corchetes lo decide o lo pega Miguel.

Los textos van sin «pay», «paid» ni «offer»: Shopify los marca con «Review tip» (sólo pueden hablar de precio en la sección de precios). Aplicado el 2026-11-30.

## Basic app information

| campo | valor |
|---|---|
| App name (30) | `Creditop` |
| App icon | ya cargado en el Dev Dashboard (se sincroniza solo) |
| Primary category | la de financiamiento o pagos que ofrezca la lista (elegir en el desplegable; revisar las guías de categoría) |
| Languages | English, Spanish (la interfaz de la app está en español; Shopify pide los idiomas en que la app está **completa**: si sólo cuenta la interfaz, marcar Spanish) |

## App store listing content

**App introduction** (≤ 100) — 99 caracteres:

> Let customers in Colombia buy on credit at checkout. They apply online and get the order confirmed.

**App details** (≤ 500, sin enlaces ni formato) — 462 caracteres:

> Creditop adds a credit option to your checkout for stores in Colombia. When a customer chooses Creditop, they complete a short online credit application with Creditop and, once approved, return to your store with the order confirmed. If the credit is declined or the customer cancels, they go back to checkout to choose another method. Refunds are started from the Shopify admin as usual. You connect your store with the branch code and token Creditop gives you.

**Features** (3 a 5, ≤ 80 cada una):

1. `Credit payment option at checkout for customers in Colombia (COP)` (65)
2. `Online credit application; approved orders return to your store confirmed` (73)
3. `Declined or cancelled payments return the customer to checkout` (62)
4. `Refunds started from the Shopify admin, like any other payment` (62)
5. `Test mode to try approve, decline, cancel and refund without real credit` (72)

**Demo store URL** (opcional): vacío (pide una tienda propia y pública; `creditop-dev-store` tiene contraseña).

**Feature media** (obligatorio): elegir «Image» y subir `listing-media/feature-image.png` (1600 × 900).

**Desktop screenshots** (al menos 3; 1600 × 900, sin barra del navegador ni datos de personas reales; alt ≤ 64), en
`listing-media/`:

1. `screenshot-1-connect-branch.png` — alt: `Connect your Creditop branch with its code and token` (52)
2. `screenshot-2-payment-settings-test-mode.png` — alt: `Creditop payment settings with test mode on` (43)
3. `screenshot-3-checkout-creditop.png` — alt: `Customers choose Creditop at checkout` (37)
4. `screenshot-4-test-mode-page.png` — alt: `Test mode page to simulate the credit outcome` (45)
5. `screenshot-5-order-confirmed.png` — alt: `Order confirmed after the credit is approved` (44)

**Support**: preferred channel `Support email address` → `[correo de soporte]` (no está publicado en creditop.com).

**Resources**: Privacy policy URL `https://creditop.com/aviso-de-privacidad` (responde 200); Developer website
`https://creditop.com`.

## Pricing details

Al menos un plan público. **Pendiente de decidir** (negocio y Shopify): instalar la app no se cobra; lo que cobra Creditop
al comercio va por fuera de la facturación de Shopify, y el formulario tiene «I have approval to charge merchants outside
of the Shopify Billing API». Propuesta: un plan `Free to install` con la nota de que las comisiones las acuerda Creditop
con cada comercio. Preguntárselo a Danny en el mismo correo.

## App discovery content

**App card subtitle** (≤ 62) — 44 caracteres: `Credit at checkout for customers in Colombia`

**Search terms** (1 a 5, ≤ 20 cada uno, sin «Shopify»): `buy now pay later` · `credit` · `financing` ·
`installments` · `Colombia`

## Install requirements

- Sales channel: `Shopify Online Store` (el pago ocurre en el checkout de la tienda en línea).
- Geographic: business address in **Colombia** y currency **COP** (la extensión declara `supported_countries = ["CO"]`).

## Contact information

- Merchant review email: `[correo]`
- App submission email: `[correo]` (agregar `noreply@shopify.com` a la lista permitida)

## App testing information

- **Test account**: marcar «My app doesn't require an account to use it». La app no tiene usuario y contraseña: se
  configura con un código de sucursal y un token, que van en las instrucciones. El formulario prohíbe dar credenciales
  de tiendas de prueba de Shopify.
- **Testing instructions** (≤ 2.800): el texto de abajo (2.292 caracteres). El token se pega a mano.
- **Screencast URL**: ⚠ **no acepta Google Drive ni Vimeo**: YouTube (oculto) o un enlace a un archivo de video que abra
  sin iniciar sesión. Pide «aim for 3 to 8 minutes» y mostrar el flujo del comercio y el del cliente: el nuestro dura
  54 s (Danny pidió uno corto); si lo rechazan por corto, la versión larga de 3:10 está en git (el commit anterior de
  `screencast-revision-shopify-2026-11-23.mp4`).

### Testing instructions (para pegar)

```text
Creditop is a Buy Now, Pay Later payments app for stores in Colombia (COP). In test mode no credit is requested and no money moves: instead of the credit application, the buyer sees a Creditop test page where you choose the outcome. The app screens are in Spanish (our merchants are in Colombia); the labels you will see are quoted below.

TEST CREDENTIALS (Creditop branch dedicated to this review)
- Branch code (Código de la sucursal): e1a675cc3
- Branch token (Token de la sucursal): [TOKEN]

1. INSTALL AND CONFIGURE
1. Install the app on a development store and approve the permissions.
2. The Creditop page opens ("Vende a crédito en tu tienda"). Under "Tu sucursal de Creditop", enter the branch code and the token and click "Conectar sucursal". It shows "Conectada a la sucursal e1a675cc3" when the token is accepted.
3. Go to Settings > Payments and activate Creditop.
4. In Creditop's payment settings, turn on Test mode.

2. APPROVE
1. Add any product to the cart and go to checkout.
2. Fill in the contact and shipping details, choose Creditop and click Pay now.
3. The Creditop test page opens ("Simula el resultado del crédito") with the store, amount and a reference.
4. Click "Aprobar crédito". You return to the thank-you page and the order is Paid in the admin.

3. DECLINE
Repeat steps 1-3 of Approve and click "Rechazar crédito". You return to checkout with a payment error and can pay another way. No order is created.

4. CANCEL
Repeat steps 1-3 of Approve and click "Cancelar y volver a la tienda". You return to checkout with a message that the payment was cancelled. No order is created.

5. REFUND
Open an order paid with Creditop in test mode, click Refund and confirm the refund to Creditop. The timeline shows the refund as pending and then "Refunded ... to Creditop"; the order is Refunded. In test mode the app approves refunds automatically.

HOW IT WORKS
Creditop is an offsite payments extension. Payment and refund sessions reach our server over mTLS, and each result is reported to Shopify through the Payments Apps API (paymentSessionResolve, paymentSessionReject, refundSessionResolve). Outside test mode, the buyer goes to Creditop's credit application instead of the test page, and the session is resolved or rejected when the credit decision is made.
```

## Lo que falta decidir o conseguir

1. `[correo de soporte]` y los dos correos de contacto (pueden ser el mismo).
2. El plan de precios (¿«Free to install»?) y si hace falta la aprobación para cobrar fuera de Shopify Billing: al
   correo de Danny, junto con «datos de clientes protegidos».
3. La categoría, en el desplegable.
4. Subir el screencast a YouTube (oculto).
5. Las imágenes: 3 o 4 capturas de escritorio y la imagen de 1600 × 900.
