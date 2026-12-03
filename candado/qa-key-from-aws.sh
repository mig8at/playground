#!/bin/sh
# candado/qa-key-from-aws.sh — guarda en el Llavero (anillo trustonic-qa) la llave de API de la tenant de CREDIMOVIL
# (comercio 279 de qa) y muestra el URL de la plataforma que usa el merchant-gateways de la cuenta de desarrollo (dev, qa y lab).
#
# No imprime ni la tenant ni la llave: la tenant sale de la base de qa, la llave del secreto dev/lbonetest/secrets,
# y la llave va directo al Llavero por stdin (no por el portapapeles: seleccionar texto en la terminal lo pisa).
# Pide la sesión de AWS de la cuenta de desarrollo:
#
#   aws sso login --profile dev
#   ./candado/qa-key-from-aws.sh
set -eu
cd "$(dirname "$0")/.."
allied=${CANDADO_QA_ALLIED:-279}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
chmod 700 "$tmp"

bin/pg sql --target qa --json --query "SELECT trustonic_tenant_key AS t FROM allieds WHERE id=$allied" > "$tmp/tenant.json"
aws --profile dev secretsmanager get-secret-value --secret-id dev/lbonetest/secrets --query SecretString --output text > "$tmp/keys.json"
aws --profile dev secretsmanager get-secret-value --secret-id dev/merchant-gateways-service --query SecretString --output text > "$tmp/svc.json" 2>/dev/null || echo '{}' > "$tmp/svc.json"

python3 -I - "$tmp" <<'EOF'
import json, sys, subprocess
d = sys.argv[1]
rows = json.load(open(d + "/tenant.json")).get("rows", [])
tenant = (rows[0].get("t") if rows else None) or ""
keys = json.load(open(d + "/keys.json"))
print("entradas en dev/lbonetest/secrets:", len(keys))
if not tenant:
    sys.exit("el comercio no tiene tenant en qa")
if tenant not in keys:
    sys.exit("la tenant del comercio NO está en dev/lbonetest/secrets")
v = str(keys[tenant]).strip()
subprocess.run(["bin/pg", "vault", "set", "--ring", "trustonic-qa", "--key", "LBONE_QA_API_KEY"], input=v.encode(), check=True)
print("llave de la tenant del comercio en el Llavero (largo %d)" % len(v))
try:
    svc = json.load(open(d + "/svc.json"))
except Exception:
    svc = {}
urls = {k: v for k, v in svc.items() if "url" in k.lower() and ("lbone" in k.lower() or "base" in k.lower())}
print("URL de la plataforma en dev/merchant-gateways-service:", urls or "(no se pudo leer o no está ahí)")
EOF
