#!/usr/bin/env bash
# EL CERTIFICADO DE LA PARED: con qué se presenta la Raspberry en el puerto 8443 del balanceador de internal-tools
# (mTLS en `verify`): sin un certificado firmado por esta autoridad, el balanceador corta en el saludo TLS, antes de
# llegar a tempo. Tempo además pide el token de servicio: dos cerraduras.
#
#     tempo/pi/cert.sh [--dir tempo/.data/wall-certs] [--name pared-oficina]
#
# Deja en el directorio (gitignoreado, sólo para vos):
#   ca.pem       la autoridad, PÚBLICA: va al PR de infra (environments/internal/internal-tools/tempo-wall-ca.pem)
#   ca.key       su llave: firma certificados nuevos. NO sale de esta máquina (guardala en el llavero: bin/pg vault)
#   pared.crt    el certificado de la Raspberry (2 años), y
#   pared.key    su llave: van a la Pi con `install.sh --cert-dir`
#
# Se puede volver a correr: no pisa la autoridad que ya está (cambiarla obliga a otro PR de infra) y sólo vuelve a
# emitir el de la Raspberry si falta. Para reemplazarlo (se perdió la Pi, venció): borrá pared.* y corré otra vez.
set -euo pipefail

DIR=tempo/.data/wall-certs NAME=pared-oficina
while [ $# -gt 0 ]; do
  case "$1" in
    --dir) DIR="$2"; shift 2 ;;
    --name) NAME="$2"; shift 2 ;;
    *) echo "opción desconocida: $1" >&2; exit 2 ;;
  esac
done
umask 077
mkdir -p "$DIR"
cd "$DIR"

# ECDSA P-256: la acepta el trust store del balanceador y es liviana para la Zero.
if [ ! -s ca.key ]; then
  openssl ecparam -name prime256v1 -genkey -noout -out ca.key
  openssl req -x509 -new -key ca.key -sha256 -days 3650 -out ca.pem \
    -subj "/O=Creditop/CN=Creditop - pared de tempo (CA)" \
    -addext "basicConstraints=critical,CA:TRUE,pathlen:0" \
    -addext "keyUsage=critical,keyCertSign,cRLSign"
  chmod 644 ca.pem
  echo "autoridad nueva: $DIR/ca.pem (pública) y ca.key (sólo para vos)"
else
  echo "la autoridad ya estaba: $DIR/ca.pem"
fi

if [ ! -s pared.key ] || [ ! -s pared.crt ]; then
  openssl ecparam -name prime256v1 -genkey -noout -out pared.key
  openssl req -new -key pared.key -subj "/O=Creditop/CN=$NAME" -out pared.csr
  printf 'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=clientAuth\n' > pared.ext
  openssl x509 -req -in pared.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 730 -sha256 -extfile pared.ext -out pared.crt
  rm -f pared.csr pared.ext
  chmod 644 pared.crt
  echo "certificado de la Raspberry: $DIR/pared.crt y pared.key ($NAME, 2 años)"
else
  echo "el certificado de la Raspberry ya estaba: $DIR/pared.crt"
fi

openssl verify -CAfile ca.pem pared.crt
echo "vence: $(openssl x509 -in pared.crt -noout -enddate | cut -d= -f2)"
echo "a la Pi:  scp $DIR/pared.crt $DIR/pared.key <usuario>@<la pi>:certs/   y allá  sudo ./install.sh … --cert-dir certs"
