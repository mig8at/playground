# Los templates del flujo de crédito, por mensaje

El catálogo de Eco de los mensajes de WhatsApp que recibe un cliente en el flujo de crédito, con un **nombre genérico**
para cada uno: el template de un comercio es `{grupo}_{mensaje}` (`onvacation_otp`, mañana `otrocomercio_otp`). Sale de
leer el código de `main` el 2026-12-01 (legacy-backend `276e343ae`, legacy-application `cb3e2f541`, otp-service `9f343a2`,
messaging-service `4590ac4`) y de la guía de categorías de Meta. Las reglas para escribirlos: [`TEMPLATE_GUIDE.md`](TEMPLATE_GUIDE.md).

## Cómo sale hoy un WhatsApp

```
legacy-backend ──nombre + país──▶ messaging-service ──▶ Twilio ──▶ WhatsApp
 "continue_on_mobile_co"           busca la fila (nombre, país) en DynamoDB y manda
 + variables {1: nombre, 2: url}   con la cuenta, el número y el HX de ESA fila
```

- El backend **no elige el template ni el número**: pide un nombre (`<base>_<sufijo>`, el sufijo es el país del comercio,
  `co`) a `MessagingServiceRepository::sendMessage`. El messaging-service resuelve la fila (`send_message.go:245`) y manda con
  la cuenta de Twilio de esa fila (`twilio_client.go:58-60`). **Por eso cada template puede salir de otra cuenta**: los de
  un grupo salen por su número si sus filas apuntan a su cuenta.
- El **OTP** va por el `otp-service`, que arma `whatsapp_auth_otp_<sufijo>` con el sufijo que le manda el backend
  (`generate_otp.go:107-108`) y lo pasa al messaging-service; siempre sms + whatsapp.
- **Restos del camino viejo**: algunos de cartera salen con un HX quemado y la cuenta principal (`CreditopXPaymentService.php`,
  porque sus filas no están en DynamoDB: comentario en `:1498-1505`), y legacy-application tiene más en `TwilioController.php`.
- **Hacerlos por comercio** pide dos cosas fuera de Twilio: las filas (nombre, país) en la tabla del messaging-service
  apuntando a la cuenta del grupo, y que el backend pida el nombre del comercio para ese allied (hoy sólo lo hace el
  complemento del OTP, para el 313). Crear el template en Twilio no lo conecta solo.
- **Sonría y Pullman** no tienen templates propios del flujo: usan los generales, con el comercio como variable. Lo suyo
  son **campañas** MARKETING (`pullman_black_days_*`, `pullman_activation_v1`, `sonria_marketing_message`, y
  `pullman_cupo_preaprobado` en `CampaignV1`).

## Probarlo en local (medido el 2026-12-02)

messaging-service corre en local con su DynamoDB, sin mandar nada si la fila lleva un token falso:

```sh
cd ~/Desktop/CREDITOP/github/messaging-service
cp config/config.example.yaml config/config.yaml   # access keys "local", ses.enabled false
docker compose up -d && task dynamodb:create-table # DynamoDB en :8000, su visor en :8010
# ⚠ el :8000 es también el del admin local (legacy-application, admin.localhost:8000): si lo vas a usar,
#   corré DynamoDB en otro puerto (en esta Mac, :8011) y apuntá ahí messaging-service y otp-service
go run ./cmd/http-server                           # :8082
```

Con las filas de OnVacation sembradas (cuenta, número y HX de Grupo Alianza, token de 32 ceros), un envío de
`onvacation_payment_voucher` llega a Twilio **como Grupo Alianza** y vuelve 401 / 20003: el ruteo anda, falta el token.
Lo que salió de correrlo:

- **El cliente de Twilio usa `account_sid` + `auth_token`** (`twilio_client.go:33`): la API key de Grupo Alianza no sirve
  tal como está escrito. Conectar OnVacation pide su **auth token** en cada fila.
- **La fila necesita un Messaging Service (`MG…`)**: el cliente lo manda siempre (`twilio_client.go:60`) y vacío da 400 /
  21705. Grupo Alianza no tenía ninguno: el 2026-12-02 se creó «OnVacation WhatsApp» (`MG5816492f…`) con el número como
  remitente, y con él salió el primer mensaje real (llegó y se leyó).
- **El modo QA no frena WhatsApp**: sólo desvía al aviso de Slack los templates terminados en `_qa`
  (`qa_delivery.go:64`). Con un token real, todo lo demás se entrega y se cobra.
- **Un token falso con guiones** hace que Twilio conteste 400 / 21224 («Invalid Password») antes de autenticar: para la
  prueba, 32 caracteres hexadecimales.
- **legacy-backend local no lo alcanza**: no define `MESSAGING_SERVICE_HOST` y usa `http://localhost:8082`, que dentro de
  su contenedor no es la Mac (haría falta `http://host.docker.internal:8082`).

## Lo que dice la tabla real (prod, leída el 2026-12-01)

La tabla `messaging_service_twilio_whatsapp_configs-prod` (64 filas; sin tokens en `wa-templates/.data/backend-map.json`; Eco
marca «en uso» cada template al que apunta una fila). Lo que cambia respecto de leer sólo el código:

- ⛔ **`continue_on_mobile_co` está DESHABILITADA** (y `_do` también): en Colombia el «sigue en tu celular» **no sale hoy
  por WhatsApp**, a nadie. Apunta a `continue_user_flow_for_mobile` (MARKETING, principal).
- ⛔ **`payment_date_confirmation_co` no existe**: el backend la pide al cambiar la fecha de pago y no hay fila. Tampoco
  `fee_change_confirmation_co`, `fee_number_change_confirmation_co` ni `retained_payment_confirmation_co` (por eso salen
  con HX quemados).
- Las que sí están, para CO, en la cuenta principal (+57 316 936 5182): `whatsapp_auth_otp_co` → `otp_message` (`HXbe5ecfa…`),
  `elite_vacations_otp_complement`, `send_terms_and_conditions_copy_co`, `continue_manual_validation_co`,
  `disbursement_voucher_co`, `payment_voucher_co`, `lenders_message_self_management_co` y los `weekly_*_co` de cobranza.
- **Tres cuentas de Twilio en uso**: la principal (37 filas, CO), **Support** (8, **Perú** y `whatsapp_auth_otp_global`, número
  +57 313 859 1194) y una cuarta, `AC27e5f5f1…` con el número **+1 774 468 7110** (19, **República Dominicana**; el nombre de
  la cuenta no está confirmado). **Ninguna fila apunta a Grupo Alianza todavía.**

## El catálogo

Etapa · `mensaje` (el nombre genérico) · cuándo sale · lo que pide hoy el backend · tipo y categoría propuestos · onvacation.

### En la solicitud

| `mensaje` | cuándo sale | hoy pide | tipo · categoría | onvacation |
|---|---|---|---|---|
| **`otp`** | el código del registro **y** el de la firma del pagaré (es el mismo envío: `Onboarding/OtpService.php:426`, `Loans/OtpService.php:69-89`) | `whatsapp_auth_otp_<sufijo>` (otp-service); 1 = código | autenticación · AUTHENTICATION (sólo un template de autenticación puede mandar un código) | ✅ `onvacation_otp`, aprobado |
| **`otp_complement`** *(opcional por comercio)* | justo después del OTP, sólo al comercio 313 (prod) / 335: explica qué hacer con el código, que el template de autenticación no deja escribir (commit `0216a11ab`, 2026-08-24) | `elite_vacations_otp_complement`, sin variables (`OtpComplementService.php`) | texto · UTILITY | ✅ `onvacation_otp_complement`, aprobado |
| **`continue_on_mobile`** | el cliente abrió el enlace en un computador; una vez por día (`RedirectIdValidationIfDesktop.php:56-60`) | `continue_on_mobile_<sufijo>`; 1 = nombre, 2 = URL | **botón** · UTILITY si es un paso pendiente y concreto («para terminar tu solicitud necesitas…») | ⏳ `onvacation_continue_on_mobile_v3` en revisión; la fila `_co` general está **deshabilitada** |
| **`terms_copy`** | después del OTP, la copia de los T&C sin firmar | `send_terms_and_conditions_copy_<sufijo>`; 1 = nombre del PDF | media (PDF) · UTILITY (aviso legal de su trámite) | ⏸ **hoy no sale**: la entidad 179 no está en `ENABLED_LENDERS_FOR_LEGAL` (`LegalService.php:40`) y su documento está comentado (`:198`) |
| **`manual_validation_result`** | un admin resolvió la validación manual (ocasional) | `continue_manual_validation_<sufijo>`; 1 = URL | texto o botón · UTILITY si es un hecho de su trámite, sin invitación | posible |

### Después del desembolso (cartera CreditopX)

| `mensaje` | cuándo sale | hoy pide | tipo · categoría | onvacation |
|---|---|---|---|---|
| **`disbursement_voucher`** | al autorizar: comprobante y plan de pagos (`VoucherService.php:107`) | `disbursement_voucher_<sufijo>`; 1 = ruta del PDF | media · UTILITY (*order management*) | sí |
| **`payment_voucher`** | al registrar el pago de una cuota (`VoucherService.php:201`) | `payment_voucher_<sufijo>`; 1 = nombre, 2 = ruta del PDF | media · UTILITY | sí |
| **`payment_date_change`** | el cliente o un admin cambió la fecha de pago (`CreditChangeController.php:212`) | `payment_date_confirmation_<sufijo>`; 1 = nombre, 2 = fecha — **sin fila en prod: hoy falla** | texto · UTILITY (*account update*) | sí |
| `fee_number_change` · `retained_payment` · `fee_change` | abono a capital, pago retenido, nueva cuota con plan | **HX quemados de la cuenta principal** (`CreditopXPaymentService.php:388-416,1457-1466`) | texto/botón · UTILITY | sale por la principal hasta que se den de alta sus filas |
| `payment_reminder` | recordatorio de cobro | `creditop_x_reminder_messages.template_name` | texto · UTILITY si es «tu cuota de {{x}} vence el {{fecha}}», sin promo | **no se agenda solo para onvacation** (los comandos filtran SmartPay o corte 3) |

Fuera del catálogo: «tu pagaré está disponible» sale **sólo por SMS** (`generic_notification_<sufijo>`); la bienvenida de
CreditopX está comentada en legacy-application; la autogestión de entidades probablemente no aplica a CreditopX.

## Los textos propuestos (cumplen TEMPLATE_GUIDE: texto antes y después de cada variable, sin emojis, hechos del trámite)

- **`terms_copy`** (media, `{{1}}` = nombre del PDF al final de la URL fija): «Hola, te enviamos una copia de los términos y
  condiciones de tu solicitud de crédito. Consérvala para tus registros.»
- **`manual_validation_result`** (botón con la URL): «Hola, terminamos la validación de identidad de tu solicitud de crédito.
  Ya puedes seguir con el proceso desde el botón de abajo.»
- **`disbursement_voucher`** (media): «Tu crédito fue desembolsado. Te enviamos el comprobante y tu plan de pagos para que los
  tengas a la mano.»
- **`payment_voucher`** (media): «Hola {{1}}, recibimos el pago de tu cuota. Te enviamos el comprobante para tus registros.»
- **`payment_date_change`**: «Hola {{1}}, la fecha de pago de tu crédito quedó para el {{2}}, como lo solicitaste. Gracias por
  avisarnos.»
- **`continue_on_mobile`**: como MARKETING, el texto ya probado («Hola {{1}}, para continuar tu solicitud de crédito ingresa
  desde tu celular a este enlace: {{2}} Por tu seguridad, no compartas este enlace con nadie.»); o, para intentar UTILITY,
  como seguimiento de la interacción en la tienda y con el enlace en un botón.
