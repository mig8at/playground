# On Vacation · filas de WhatsApp para DynamoDB de producción

Tabla: `messaging_service_twilio_whatsapp_configs-prod` (us-east-2). Son las mismas filas que ya están en dev
(`…-dev`) desde el 2026-12-02, donde On Vacation llegó a «Autorizada» por la interfaz con estos mensajes saliendo por
la línea de Grupo Alianza (+57 312 777 2989).

Antes de cargar: en los dos archivos, reemplazar `<AUTH_TOKEN_GRUPO_ALIANZA>` por el auth token de la subcuenta de
Twilio de Grupo Alianza (`ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx`). El token no va en los archivos a propósito.

## 1 · `onvacation-prod-rows.json` — se puede cargar ya

Cinco filas NUEVAS. Nadie las pide hasta que esté desplegado el cambio del backend (PR #2176, que va primero a qa),
así que cargarlas antes no cambia ningún envío.

| fila (lo que pide el backend) | template en Twilio | categoría |
|---|---|---|
| `whatsapp_auth_otp_onvacation` | `onvacation_otp` (HXf81fe7ff…) | AUTHENTICATION |
| `continue_on_mobile_onvacation` | `onvacation_continue_on_mobile_v3` (HXd72267a5…) | MARKETING |
| `disbursement_voucher_onvacation` | `onvacation_disbursement_voucher` (HX79c750a6…) | UTILITY |
| `payment_voucher_onvacation` | `onvacation_payment_voucher` (HXb3faec34…) | UTILITY |
| `payment_date_confirmation_onvacation` | `onvacation_payment_date_change` (HX449743fe…) | UTILITY |

Todas: país `CO`, cuenta de Grupo Alianza, número `whatsapp:+573127772989`, Messaging Service
`MG5816492f4715e5a673a2da25e6079315` (obligatorio: sin él Twilio rechaza el envío) y `enabled = true`.

    aws dynamodb batch-write-item --region us-east-2 --request-items file://onvacation-prod-rows.json

⚠ `batch-write-item` reemplaza una fila si ya existe con la misma llave. Hoy ninguna de estas cinco existe en prod.

## 2 · `onvacation-prod-otp-complement.json` — el día que se despliegue el cambio del backend

Cambia una fila que YA EXISTE y que prod ya usa: `elite_vacations_otp_complement` (el complemento del OTP, que el
backend pide sólo para On Vacation). Pasa de la línea principal a la de Grupo Alianza, para que el OTP y su
complemento lleguen del mismo número. Si se carga antes del despliegue, el OTP sale por la línea principal y el
complemento por Grupo Alianza.

Como reemplaza la fila entera (incluido el token de la línea principal), guardar la actual antes:

    aws dynamodb get-item --region us-east-2 --table-name messaging_service_twilio_whatsapp_configs-prod \
      --key '{"template_name":{"S":"elite_vacations_otp_complement"},"country_iso2":{"S":"CO"}}' > complemento-antes.json

    aws dynamodb batch-write-item --region us-east-2 --request-items file://onvacation-prod-otp-complement.json

Para volver atrás: `aws dynamodb put-item --region us-east-2 --table-name messaging_service_twilio_whatsapp_configs-prod --item "$(jq .Item complemento-antes.json)"`.

## Comprobar (sin mostrar tokens)

    aws dynamodb scan --region us-east-2 --table-name messaging_service_twilio_whatsapp_configs-prod \
      --filter-expression "contains(template_name, :p) OR template_name = :c" \
      --expression-attribute-values '{":p":{"S":"onvacation"},":c":{"S":"elite_vacations_otp_complement"}}' \
      --projection-expression "template_name, country_iso2, template_sid, category, whatsapp_number, messaging_service_sid, enabled"

Validado el 2026-12-02 contra una tabla local con este mismo nombre: los dos archivos cargan sin errores y quedan las
seis filas como en dev.
