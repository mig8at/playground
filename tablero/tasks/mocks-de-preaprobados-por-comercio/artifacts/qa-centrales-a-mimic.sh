#!/usr/bin/env bash
# Apunta la cascada de centrales del backend de qa a mimic (o la devuelve al lambda con "rollback").
# Toca SÓLO 9 claves de host del secreto dev/legacy-backend-qa; el resto queda igual. Después redespliega
# legacy-backend-qa para que las tareas nuevas lean el secreto. Uso: qa-centrales-a-mimic.sh apply|rollback
set -euo pipefail
export AWS_PROFILE=dev
SECRET=dev/legacy-backend-qa
DIR=$(cd "$(dirname "$0")" && pwd)
BACKUP="$DIR/qa-centrales-backup.json"   # los valores de antes (el lambda), para «rollback»
MODE=${1:?apply o rollback}

cur=$(aws secretsmanager get-secret-value --secret-id "$SECRET" --query SecretString --output text)
new=$(MODE="$MODE" BACKUP="$BACKUP" python3 -c '
import json, os, sys
d = json.loads(sys.stdin.read())
M = "https://mimic.creditop.com/qa"
target = {
  "AGILDATA_HOST": M + "/agildata", "AGILDATA_MOCK_HOST": M,
  "MAREIGUA_HOST": M + "/mareigua", "MAREIGUA_MOCK_HOST": M,
  "TUSDATOS_MOCK_HOST": M, "TUSDATOS_HOST": M + "/tusdatos",
  "EXPERIAN_HOST": M + "/experian", "EXPERIAN_MOCK_HOST": M,
  "EXPERIAN_OPEN_CUSTOMER_INFO_HOST": M + "/experian/credithapigee-ws",
}
if os.environ["MODE"] == "apply":
    # El respaldo guarda el valor de ANTES de cada clave: una clave nueva entra con el valor de hoy, y las que ya
    # estaban no se pisan (hoy ya apuntan a mimic).
    old = json.load(open(os.environ["BACKUP"])) if os.path.exists(os.environ["BACKUP"]) else {}
    for k in target:
        if k not in old: old[k] = d.get(k)
    json.dump(old, open(os.environ["BACKUP"], "w"), indent=1)
    d.update(target)
else:
    old = json.load(open(os.environ["BACKUP"]))
    d.update({k: v for k, v in old.items() if v is not None})
for k in target: print(k, "=", d[k], file=sys.stderr)
print(json.dumps(d))
' <<<"$cur")
aws secretsmanager put-secret-value --secret-id "$SECRET" --secret-string "$new" --query VersionId --output text
aws ecs update-service --cluster inertia-develop --service legacy-backend-qa --force-new-deployment \
  --query 'service.deployments[0].{id:id,status:rolloutState}' --output table
