#!/bin/sh
# candado/gateway-qa.sh — el merchant-gateways REAL en local, contra la plataforma de bloqueo REAL (el modo QA).
#
# ⚠ Lo que pase por este gateway le llega a un teléfono físico. Candado le pasa consultar, bloquear, desbloquear y el
# cambio de IMEI (enrolar y liberar) sólo entre los teléfonos de candado/qa-phones.json y con su permiso
# (candado/server/qa.go); este script no lo restringe: no lo uses por fuera de Candado.
#
# La llave de API de la tenant de pruebas viene del Llavero, nunca de un archivo del repo:
#
#   bin/pg vault run --ring trustonic-qa -- ./candado/gateway-qa.sh      (o `make candado-qa`)
#
#   LBONE_QA_API_KEY      la llave de la tenant (obligatoria; en el anillo trustonic-qa)
#   LBONE_QA_BASE_URL     la plataforma (default: la del ejemplo de config del gateway)
#   CANDADO_GATEWAY_REPO  el clon del gateway (default ~/Desktop/CREDITOP/github/merchant-gateways)
#   CANDADO_QA_PORT       dónde escucha (default 5276)
#   CANDADO_QA_SECRET     el secreto de ministack (default local/candado/lbonetest-qa; otro para un ensayo, así no pisa
#                         la llave del gateway QA que esté corriendo)
#
# Como el de la simulación (gateway.sh), lee la llave de Secrets Manager en ministack (:4566), con credenciales AWS
# falsas para que un perfil real de la shell no llegue al gateway. La llave va al secreto con el alias `qa`: la
# plataforma reconoce la tenant por la llave, así que la tenant real no hace falta.
set -eu

repo=${CANDADO_GATEWAY_REPO:-$HOME/Desktop/CREDITOP/github/merchant-gateways}
port=${CANDADO_QA_PORT:-5276}
base=${LBONE_QA_BASE_URL:-https://api.lockingmanagmentplatform.com}
secret=${CANDADO_QA_SECRET:-local/candado/lbonetest-qa}

if [ -z "${LBONE_QA_API_KEY:-}" ]; then
  echo "candado-qa: falta LBONE_QA_API_KEY. Guardala en el Llavero y arrancá por él:" >&2
  echo "  pbpaste | bin/pg vault set --ring trustonic-qa --key LBONE_QA_API_KEY" >&2
  echo "  make candado-qa" >&2
  exit 1
fi
if [ ! -d "$repo" ]; then
  echo "candado-qa: no está el clon del gateway en $repo" >&2
  exit 1
fi

export AWS_ACCESS_KEY_ID=candado AWS_SECRET_ACCESS_KEY=candado AWS_REGION=us-east-2 AWS_DEFAULT_REGION=us-east-2
unset AWS_PROFILE AWS_SESSION_TOKEN 2>/dev/null || true

if ! curl -s -o /dev/null --max-time 3 http://localhost:4566/; then
  echo "candado-qa: ministack no contesta en :4566 (lo levanta el docker de legacy-backend)" >&2
  exit 1
fi

# El secreto {qa: llave}, por un archivo temporal privado: la llave no pasa por la línea de comandos ni se imprime.
umask 077
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
python3 -I -c 'import json, os; print(json.dumps({"qa": os.environ["LBONE_QA_API_KEY"]}))' > "$tmp"
if aws --endpoint-url http://localhost:4566 secretsmanager describe-secret --secret-id "$secret" >/dev/null 2>&1; then
  aws --endpoint-url http://localhost:4566 secretsmanager put-secret-value --secret-id "$secret" --secret-string "file://$tmp" >/dev/null
else
  aws --endpoint-url http://localhost:4566 secretsmanager create-secret --name "$secret" --secret-string "file://$tmp" >/dev/null
fi
rm -f "$tmp"
unset LBONE_QA_API_KEY
echo "candado-qa: secreto $secret en ministack (la llave no se imprime)"

export APP_ENV=local APP_NAME=merchant-gateways APP_DESCRIPTION="merchant-gateways de Candado contra la plataforma real" \
  APP_VERSION=local APP_DEBUG=false \
  HTTP_SERVER_HOST=127.0.0.1 HTTP_SERVER_PORT="$port" \
  LBONETEST_SECRET_ID="$secret" LBONETEST_API_BASE_URL="$base" LBONETEST_API_TIMEOUT=30s \
  LBONETEST_FEATURES_LOG_REQUEST_BODY=false \
  OBSERVABILITY_TRACER_ENDPOINT= OBSERVABILITY_LOG_LEVEL=info OBSERVABILITY_LOG_FORMAT=console

cd "$repo"
echo "candado-qa: merchant-gateways $(git log -1 --format='%h %cs' 2>/dev/null) en http://127.0.0.1:$port → $base (REAL)"
GOPRIVATE='github.com/Creditop-SAS/*' exec go run ./cmd/http-server
