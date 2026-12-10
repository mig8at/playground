#!/bin/sh
# candado/gateway.sh — arranca el merchant-gateways REAL en local, apuntado al LB One simulado de Candado.
#
# El gateway lee las llaves de cada tenant de Secrets Manager; con APP_ENV=local las busca en localhost:4566, que es
# ministack (el contenedor que ya usa legacy-backend). Este script deja ahí el secreto con las tenants de prueba de
# Candado y corre el gateway del clon con la config por variables de entorno (sin tocar ningún archivo del repo).
#
#   CANDADO_GATEWAY_REPO  el clon del gateway (default ~/Desktop/CREDITOP/github/merchant-gateways)
#   CANDADO_GATEWAY_PORT  dónde escucha el gateway (default 5274)
#   CANDADO_LBONE_URL     el LB One simulado (default http://127.0.0.1:5273)
set -eu

repo=${CANDADO_GATEWAY_REPO:-$HOME/Desktop/CREDITOP/github/merchant-gateways}
port=${CANDADO_GATEWAY_PORT:-5274}
lbone=${CANDADO_LBONE_URL:-http://127.0.0.1:5273}
secret=local/candado/lbonetest

if [ ! -d "$repo" ]; then
  echo "candado: no está el clon del gateway en $repo" >&2
  echo "  git clone https://github.com/Creditop-SAS/merchant-gateways.git \"$repo\"" >&2
  exit 1
fi

# Credenciales falsas: ministack no las valida, pero el SDK de AWS se niega a firmar sin ellas. Se fijan acá para que
# un perfil real de la shell (prod, internal) nunca llegue al gateway local.
export AWS_ACCESS_KEY_ID=candado AWS_SECRET_ACCESS_KEY=candado AWS_REGION=us-east-2 AWS_DEFAULT_REGION=us-east-2
unset AWS_PROFILE AWS_SESSION_TOKEN 2>/dev/null || true

if ! curl -s -o /dev/null --max-time 3 http://localhost:4566/; then
  echo "candado: ministack no contesta en :4566 (lo levanta el docker de legacy-backend)" >&2
  exit 1
fi
# Las tenants: las de prueba y las de los comercios de la base local, con alias (candado/tenants.py). El valor no se
# imprime: va directo al secreto.
tenants=$(python3 -I "$(dirname "$0")/tenants.py")
if aws --endpoint-url http://localhost:4566 secretsmanager describe-secret --secret-id "$secret" >/dev/null 2>&1; then
  aws --endpoint-url http://localhost:4566 secretsmanager put-secret-value --secret-id "$secret" --secret-string "$tenants" >/dev/null
else
  aws --endpoint-url http://localhost:4566 secretsmanager create-secret --name "$secret" --secret-string "$tenants" >/dev/null
fi
echo "candado: secreto $secret en ministack"

# La config del gateway, por variables (viper con AutomaticEnv: lbonetest.api.base_url → LBONETEST_API_BASE_URL).
export APP_ENV=local APP_NAME=merchant-gateways APP_DESCRIPTION="merchant-gateways contra Candado" APP_VERSION=local APP_DEBUG=true \
  HTTP_SERVER_HOST=127.0.0.1 HTTP_SERVER_PORT="$port" \
  LBONETEST_SECRET_ID="$secret" LBONETEST_API_BASE_URL="$lbone" LBONETEST_API_TIMEOUT=10s \
  LBONETEST_FEATURES_LOG_REQUEST_BODY=true \
  OBSERVABILITY_TRACER_ENDPOINT= OBSERVABILITY_LOG_LEVEL=info OBSERVABILITY_LOG_FORMAT=console

cd "$repo"
echo "candado: merchant-gateways $(git log -1 --format='%h %cs' 2>/dev/null) en http://127.0.0.1:$port → $lbone"
GOPRIVATE='github.com/Creditop-SAS/*' exec go run ./cmd/http-server
