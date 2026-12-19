#!/bin/sh
# Arma el .zip de Probeta que se descarga desde Mimic (mimic-service, ui/downloads/probeta.zip).
# Probeta se mantiene acá; Mimic sólo sirve la copia. Uso: extensions/probeta/package.sh [destino.zip]
set -eu
here=$(cd "$(dirname "$0")" && pwd)
out=${1:-$HOME/Desktop/CREDITOP/github/mimic-service/ui/downloads/probeta.zip}
mkdir -p "$(dirname "$out")"
rm -f "$out"
# Lo que carga Chrome: todo menos este script, el README (habla de las herramientas de acá) y los archivos ocultos.
(cd "$here/.." && zip -qr -X "$out" "$(basename "$here")" -x '*/package.sh' '*/README.md' '*/.*')
echo "probeta $(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$here/manifest.json") → $out ($(du -h "$out" | cut -f1))"
