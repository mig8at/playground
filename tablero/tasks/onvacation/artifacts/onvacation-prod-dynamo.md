# On Vacation · filas de WhatsApp para DynamoDB de producción

Tabla: `messaging_service_twilio_whatsapp_configs-prod` (us-east-2). Archivo: `onvacation-prod.json`. Son las mismas
filas que ya están en dev (`…-dev`) desde el 2026-12-02, donde On Vacation llegó a «Autorizada» por la interfaz con sus
mensajes saliendo por la línea de Grupo Alianza (+57 312 777 2989).

Antes de cargar: reemplazar `<AUTH_TOKEN_GRUPO_ALIANZA>` (aparece 7 veces) por el auth token de la subcuenta de
Twilio de Grupo Alianza. El token no va en el archivo a propósito.

⚠ **El SID de la cuenta tampoco** (2026-12-09: GitHub frena el push de un `AC…` real): en `onvacation-prod.json`,
`onvacation-prod-pendientes.json` y `onvacation-prod-faltan.json` dice `ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx`. Antes de cargar se
reemplaza por `TWILIO_ALIANZA_SID`, que está en `connectors/.env` de my-tools.

## Lo que carga

| fila (lo que pide el backend) | template en Twilio | categoría | |
|---|---|---|---|
| `whatsapp_auth_otp_onvacation` | `onvacation_otp` (HXf81fe7ff…) | AUTHENTICATION | nueva |
| `continue_on_mobile_onvacation` | `onvacation_continue_on_mobile_v3` (HXd72267a5…) | MARKETING | nueva |
| `disbursement_voucher_onvacation` | `onvacation_disbursement_voucher` (HX79c750a6…) | UTILITY | nueva |
| `payment_voucher_onvacation` | `onvacation_payment_voucher` (HXb3faec34…) | UTILITY | nueva |
| `payment_date_confirmation_onvacation` | `onvacation_payment_date_change` (HX449743fe…) | UTILITY | nueva |
| `lenders_message_self_management_onvacation` | `onvacation_self_management` (HXbc383ad2…) | UTILITY (pedida; Meta la revisa desde el 2026-12-02) | nueva |
| `elite_vacations_otp_complement` | `onvacation_otp_complement` (HX82587a61…) | UTILITY | **reemplaza la existente** |

Todas: país `CO`, cuenta de Grupo Alianza, número `whatsapp:+573127772989`, Messaging Service
`MG5816492f4715e5a673a2da25e6079315` (obligatorio: sin él Twilio rechaza el envío) y `enabled = true`.

- Las cinco primeras nuevas las pide el backend cuando esté desplegado su cambio (PR #2176, que va primero a qa); el aviso
  de entidad elegida (`lenders_message_self_management_onvacation`), cuando esté el segundo cambio, que lo pasa por la
  línea del comercio.
- El complemento del OTP ya lo pide hoy el backend sólo para On Vacation: desde que se carga, sale por Grupo Alianza.
  Hasta el despliegue, el OTP sigue saliendo por la línea principal, así que en ese intervalo el cliente recibe el
  código de un número y el complemento de otro.

## Cargar

`batch-write-item` reemplaza una fila entera si ya existe con la misma llave: la del complemento existe (con el token
de la línea principal), así que primero se guarda:

    aws dynamodb get-item --region us-east-2 --table-name messaging_service_twilio_whatsapp_configs-prod \
      --key '{"template_name":{"S":"elite_vacations_otp_complement"},"country_iso2":{"S":"CO"}}' > complemento-antes.json

    aws dynamodb batch-write-item --region us-east-2 --request-items file://onvacation-prod.json

Para volver atrás con el complemento: `aws dynamodb put-item --region us-east-2 --table-name messaging_service_twilio_whatsapp_configs-prod --item "$(jq .Item complemento-antes.json)"`.
Las nuevas se borran con `delete-item` por su nombre y `CO`.

## Comprobar (sin mostrar tokens)

    aws dynamodb scan --region us-east-2 --table-name messaging_service_twilio_whatsapp_configs-prod \
      --filter-expression "contains(template_name, :p) OR template_name = :c" \
      --expression-attribute-values '{":p":{"S":"onvacation"},":c":{"S":"elite_vacations_otp_complement"}}' \
      --projection-expression "template_name, country_iso2, template_sid, category, whatsapp_number, messaging_service_sid, enabled"

Validado el 2026-12-02 contra una tabla local con este mismo nombre: el archivo carga sin errores y quedaban las seis
filas como en dev (la séptima se sumó después, igual a la de dev).

## Lo que falta en producción (medido el 2026-12-02)

Ya están cargadas, con la cuenta, el número y el token de Grupo Alianza: `whatsapp_auth_otp_onvacation`,
`continue_on_mobile_onvacation`, `disbursement_voucher_onvacation` y `payment_date_confirmation_onvacation`. Faltan tres,
en `onvacation-prod-pendientes.json` (el mismo formato, con `<AUTH_TOKEN_GRUPO_ALIANZA>` en las tres):

- `payment_voucher_onvacation` (no está);
- `lenders_message_self_management_onvacation` (no está);
- `elite_vacations_otp_complement` (está, pero sigue en la línea principal: esta la repunta a Grupo Alianza).

⚠ **El complemento va junto con el despliegue del cambio a producción, no antes.** El backend lo pide siempre con ese
nombre, sin sufijo: si se repunta antes, mientras tanto el OTP sale de la línea principal y su complemento de la de
Grupo Alianza. Las otras dos se pueden cargar ya (nadie las pide hasta el despliegue). Si se cargan por separado, se
edita el JSON; si todo va el mismo día del despliegue, de una vez.

Antes, el respaldo del complemento (el `get-item` de «Cargar») y después:

    aws dynamodb batch-write-item --region us-east-2 --request-items file://onvacation-prod-pendientes.json

Y se comprueba con el `scan` de «Comprobar»: tienen que salir siete filas con `whatsapp:+573127772989`.
