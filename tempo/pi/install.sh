#!/usr/bin/env bash
# EL KIT DE LA PI: deja `wall-pi` corriendo solo al prender, y reiniciándose si se cae. Se corre EN LA PI, como root,
# desde esta carpeta:
#
#     sudo ./install.sh --from https://tempo.playground.creditop.com:8443/wall/frames --token-file token-servicio --cert-dir certs   # desde la oficina
#     sudo ./install.sh --from https://tempo.playground.creditop.com/frames --token-file token-servicio   # el playground, por la VPN
#     sudo ./install.sh --from 192.168.1.50:5258 --token-file wall-token                                  # una máquina de la red
#     sudo ./install.sh --from 192.168.1.50:5258 --token-file wall-token --no-panels   # sin paneles: el PC hace de panel
#
# Qué hace, en orden (se puede volver a correr: no pisa la configuración que ya está):
#   1. instala lo que hace falta para compilar (build-essential, git, zlib);
#   2. compila wall-pi con la librería de los paneles (el Makefile la baja en su commit fijo) y lo deja en /usr/local/bin;
#   3. escribe /etc/tempo-wall.conf (la dirección del servidor, la clave y las opciones de los paneles), sólo para root;
#   4. apaga el audio de la placa, que choca con la librería (hace falta reiniciar una vez);
#   5. instala el servicio tempo-wall y, si ya sabe adónde conectarse, lo arranca.
set -euo pipefail
cd "$(dirname "$0")"

FROM="" TOKEN_FILE="" CERT_DIR="" NO_BUILD=0 NO_PANELS=0
while [ $# -gt 0 ]; do
  case "$1" in
    --from) FROM="$2"; shift 2 ;;
    --token-file) TOKEN_FILE="$2"; shift 2 ;;
    --cert-dir) CERT_DIR="$2"; shift 2 ;; # pared.crt y pared.key: el certificado de cliente del 8443
    --no-build) NO_BUILD=1; shift ;; # ya está compilado (build/wall-pi)
    --no-panels) NO_PANELS=1; shift ;; # sin paneles: sólo el espejo, el PC hace de panel
    -h|--help) sed -n '2,15p' "$0"; exit 0 ;;
    *) echo "install.sh: no conozco $1 (mirá --help)" >&2; exit 2 ;;
  esac
done
[ "$(id -u)" -eq 0 ] || { echo "install.sh: va con sudo (la librería de los paneles corre como root)" >&2; exit 1; }
say() { printf '\n== %s\n' "$*"; }

say "1. lo que hace falta para compilar"
if [ "$NO_BUILD" -eq 0 ]; then
  apt-get update -qq
  apt-get install -y -qq build-essential git zlib1g-dev libcurl4-openssl-dev ca-certificates >/dev/null
fi

say "2. wall-pi"
[ "$NO_BUILD" -eq 1 ] || make
install -m 755 build/wall-pi /usr/local/bin/wall-pi
echo "instalado en /usr/local/bin/wall-pi"

say "3. /etc/tempo-wall.conf"
CONF=/etc/tempo-wall.conf
if [ ! -f "$CONF" ]; then
  install -m 600 tempo-wall.conf "$CONF"
  echo "creado (sólo lo lee root)"
else
  echo "ya estaba: no se pisa"
fi
set_conf() { # clave valor: reemplaza la línea de esa clave
  local k="$1" v="$2" tmp
  tmp="$(mktemp)"
  awk -v k="$k" -v v="$v" 'BEGIN{done=0} $0 ~ "^"k"=" {print k"="v; done=1; next} {print} END{if(!done) print k"="v}' "$CONF" >"$tmp"
  install -m 600 "$tmp" "$CONF"; rm -f "$tmp"
}
[ -z "$FROM" ] || { set_conf FROM "$FROM"; echo "FROM=$FROM"; }
if [ -n "$TOKEN_FILE" ]; then
  set_conf TEMPO_WALL_TOKEN "$(tr -d ' \t\r\n' <"$TOKEN_FILE")"
  echo "la clave quedó en la configuración (no se muestra)"
fi
if [ -n "$CERT_DIR" ]; then
  # el certificado de cliente: sólo root lo lee, como la configuración
  install -d -m 700 /etc/tempo-wall
  install -m 644 "$CERT_DIR/pared.crt" /etc/tempo-wall/pared.crt
  install -m 600 "$CERT_DIR/pared.key" /etc/tempo-wall/pared.key
  set_conf TLS_FLAGS '--cert /etc/tempo-wall/pared.crt --key /etc/tempo-wall/pared.key'
  echo "el certificado de la pared quedó en /etc/tempo-wall (la llave, sólo para root)"
fi
if [ "$NO_PANELS" -eq 1 ]; then set_conf EXTRA_FLAGS '--out none --mirror 8080'; echo 'sin paneles: sólo el espejo en el puerto 8080'; fi

say "4. el audio de la placa"
BOOT=/boot/firmware/config.txt
[ -f "$BOOT" ] || BOOT=/boot/config.txt
if [ -f "$BOOT" ]; then
  if grep -q '^dtparam=audio=off' "$BOOT"; then echo "ya estaba apagado"
  else
    sed -i 's/^dtparam=audio=on/dtparam=audio=off/' "$BOOT"
    grep -q '^dtparam=audio=off' "$BOOT" || echo 'dtparam=audio=off' >>"$BOOT"
    echo "apagado en $BOOT: ⚠ hay que reiniciar la Pi una vez"
  fi
else
  echo "⚠ no encontré config.txt (¿no es una Pi?): sin tocar"
fi
mkdir -p /etc/modprobe.d && echo 'blacklist snd_bcm2835' >/etc/modprobe.d/tempo-wall-no-audio.conf

say "5. el servicio tempo-wall"
install -m 644 tempo-wall.service /etc/systemd/system/tempo-wall.service
if [ -d /run/systemd/system ]; then
  systemctl daemon-reload
  systemctl enable tempo-wall >/dev/null
  if grep -q '^FROM=..*' "$CONF"; then
    systemctl restart tempo-wall
    echo "arrancado; se mira con: journalctl -u tempo-wall -f"
    echo "y en un navegador de la red: http://$(hostname).local:8080/?key=<la clave>"
  else
    echo "⚠ falta FROM en $CONF (la dirección de la pared servida); después: sudo systemctl restart tempo-wall"
  fi
else
  echo "⚠ sin systemd corriendo (¿un contenedor?): el servicio quedó instalado sin arrancar"
fi
