"""Las tenants que el gateway de Candado acepta (lo llama gateway.sh).

Imprime por stdout el secreto que el gateway lee de Secrets Manager: un JSON {tenant: llave}. Siempre van las dos de
prueba; además, cada comercio de la base LOCAL con `allieds.trustonic_tenant_key` entra dos veces, con la misma llave:
con su tenant real (la que manda legacy-backend local en `X-Lb-Tenant-Id`) y con un alias `local-<id>` (el que ve
Candado). La llave es «candado-key:<alias>», así que el LB One simulado sólo conoce el alias y la tenant real no sale
de la Mac ni aparece en la interfaz. Los alias se escriben en candado/.data/tenants.json para que el servidor los
liste.

Sólo lee la base local (por `bin/pg`). Si no la alcanza, sigue con las de prueba y lo dice por stderr.
"""
import json
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'candado', '.data')
BASE = ['candado-tenant-a', 'candado-tenant-b']

secret = {t: f'candado-key:{t}' for t in BASE}
aliases = []
try:
    out = subprocess.run(
        [os.path.join(ROOT, 'bin', 'pg'), 'sql', '--target', 'local', '--json', '--query',
         "SELECT id, trustonic_tenant_key AS k FROM allieds WHERE trustonic_tenant_key IS NOT NULL AND trustonic_tenant_key <> '' ORDER BY id"],
        capture_output=True, text=True, timeout=60, check=True).stdout
    doc = json.loads(out)
    rows = doc.get('rows', doc) if isinstance(doc, dict) else doc
    for r in rows:
        alias = f"local-{r['id']}"
        secret[str(r['k'])] = f'candado-key:{alias}'
        secret[alias] = f'candado-key:{alias}'
        aliases.append(alias)
    print(f"candado: {len(aliases)} comercio(s) de la base local con tenant de Trustonic: {', '.join(aliases) or 'ninguno'}", file=sys.stderr)
except Exception as e:  # sin base local, el laboratorio sigue con las de prueba
    print(f'candado: no pude leer las tenants de la base local ({type(e).__name__}); sólo las de prueba', file=sys.stderr)

os.makedirs(DATA, exist_ok=True)
with open(os.path.join(DATA, 'tenants.json'), 'w') as f:
    json.dump(aliases, f)
print(json.dumps(secret))
