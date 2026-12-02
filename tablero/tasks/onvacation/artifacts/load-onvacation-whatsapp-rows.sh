#!/usr/bin/env bash
# Carga en DynamoDB las 6 filas de WhatsApp de OnVacation (línea de Grupo Alianza) para messaging-service.
#
# Qué hace: agrega 6 filas NUEVAS a la tabla de configuración de WhatsApp. Son nombres que hoy no pide nadie
# (`onvacation_*`), así que no cambian ningún envío actual. No pisa nada: si una fila ya existe, la salta.
# Las mismas 6 filas están cargadas en dev (messaging_service_twilio_whatsapp_configs-dev) desde el 2026-12-02,
# y desde dev ya se mandó un mensaje real por esta línea (entregado).
#
# Uso:
#   AWS_PROFILE=<perfil con escritura en prod> ./load-onvacation-whatsapp-rows.sh            # vista previa, no escribe
#   AWS_PROFILE=<perfil con escritura en prod> ./load-onvacation-whatsapp-rows.sh --apply    # escribe
#
# El auth token de Grupo Alianza NO va en este archivo: lo pide al correr (no se ve al escribirlo) o se toma de
# la variable TWILIO_AUTH_TOKEN. Antes de escribir, comprueba contra Twilio que el token es de esta cuenta.
#
# Para deshacerlo, al final imprime los 6 `delete-item` de estas filas.

set -euo pipefail

TABLE="${TABLE:-messaging_service_twilio_whatsapp_configs-prod}"
REGION="${REGION:-us-east-2}"
COUNTRY="CO"

# La línea de Grupo Alianza (subcuenta de Twilio): cuenta, número de WhatsApp y su Messaging Service.
ACCOUNT_SID="ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
WHATSAPP_NUMBER="whatsapp:+573127772989"
MESSAGING_SERVICE_SID="MG5816492f4715e5a673a2da25e6079315"

# nombre (lo que pedirá el backend) | Content SID en Twilio (aprobado por Meta) | categoría
ROWS=(
  "onvacation_otp|HXf81fe7ff1ccc020a1951d5301f76c33e|AUTHENTICATION"
  "onvacation_otp_complement|HX82587a61df4a16a27ef6046da687be63|UTILITY"
  "onvacation_continue_on_mobile_v3|HXd72267a5d672d5da97415749088df622|MARKETING"
  "onvacation_disbursement_voucher|HX79c750a666da627c0fb8125ee049bab8|UTILITY"
  "onvacation_payment_voucher|HXb3faec3462eacbfe6f2f2cc21d073879|UTILITY"
  "onvacation_payment_date_change|HX449743fefb7914a10756b4cd8dc8e31c|UTILITY"
)

APPLY=0
[[ "${1:-}" == "--apply" ]] && APPLY=1

command -v aws >/dev/null || { echo "Falta el AWS CLI (aws)." >&2; exit 2; }
command -v curl >/dev/null || { echo "Falta curl." >&2; exit 2; }

echo "Tabla:   $TABLE ($REGION)"
echo "Cuenta:  $(aws sts get-caller-identity --query Arn --output text 2>/dev/null || echo '(no se pudo leer)')"
echo "Línea:   $WHATSAPP_NUMBER · $ACCOUNT_SID · $MESSAGING_SERVICE_SID"
echo

# El token: de la variable o pedido sin mostrarlo.
TOKEN="${TWILIO_AUTH_TOKEN:-}"
if [[ -z "$TOKEN" ]]; then
  read -r -s -p "Auth token de Grupo Alianza (no se ve al escribirlo): " TOKEN
  echo
fi
TOKEN="$(printf '%s' "$TOKEN" | tr -d '[:space:]')"
if [[ ! "$TOKEN" =~ ^[0-9a-f]{32}$ ]]; then
  echo "El token no tiene la forma de un auth token de Twilio (32 caracteres hexadecimales)." >&2
  exit 2
fi

# Que el token sea de ESTA cuenta, antes de guardarlo.
code="$(curl -s -o /dev/null -w '%{http_code}' -u "$ACCOUNT_SID:$TOKEN" \
  "https://api.twilio.com/2010-04-01/Accounts/$ACCOUNT_SID.json")"
if [[ "$code" != "200" ]]; then
  echo "Twilio no aceptó el token para la cuenta $ACCOUNT_SID (HTTP $code). No se carga nada." >&2
  exit 1
fi
echo "Token comprobado contra Twilio (HTTP 200)."
echo

now="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
loaded=0
skipped=0

for row in "${ROWS[@]}"; do
  IFS='|' read -r name sid category <<<"$row"
  if [[ $APPLY -eq 0 ]]; then
    echo "  cargaría  $name · $COUNTRY · $sid · $category"
    continue
  fi
  item=$(cat <<JSON
{
  "template_name": {"S": "$name"},
  "country_iso2": {"S": "$COUNTRY"},
  "template_sid": {"S": "$sid"},
  "category": {"S": "$category"},
  "account_sid": {"S": "$ACCOUNT_SID"},
  "auth_token": {"S": "$TOKEN"},
  "whatsapp_number": {"S": "$WHATSAPP_NUMBER"},
  "messaging_service_sid": {"S": "$MESSAGING_SERVICE_SID"},
  "enabled": {"BOOL": true},
  "created_at": {"S": "$now"},
  "updated_at": {"S": "$now"}
}
JSON
)
  if out=$(aws dynamodb put-item --region "$REGION" --table-name "$TABLE" --item "$item" \
        --condition-expression "attribute_not_exists(template_name)" 2>&1); then
    echo "  cargada   $name"
    loaded=$((loaded + 1))
  elif grep -q ConditionalCheckFailed <<<"$out"; then
    echo "  ya estaba $name (no se tocó)"
    skipped=$((skipped + 1))
  else
    echo "  ERROR     $name: $out" >&2
    exit 1
  fi
done

if [[ $APPLY -eq 0 ]]; then
  echo
  echo "Vista previa: no se escribió nada. Para cargar: $0 --apply"
  exit 0
fi

echo
echo "Cargadas: $loaded · ya estaban: $skipped"
echo
echo "Cómo quedaron (sin el token):"
aws dynamodb scan --region "$REGION" --table-name "$TABLE" \
  --filter-expression "begins_with(template_name, :p)" \
  --expression-attribute-values '{":p":{"S":"onvacation_"}}' \
  --projection-expression "template_name, country_iso2, template_sid, category, whatsapp_number, messaging_service_sid, enabled" \
  --output table

echo
echo "Para deshacerlo:"
for row in "${ROWS[@]}"; do
  IFS='|' read -r name _ _ <<<"$row"
  echo "  aws dynamodb delete-item --region $REGION --table-name $TABLE --key '{\"template_name\":{\"S\":\"$name\"},\"country_iso2\":{\"S\":\"$COUNTRY\"}}'"
done
