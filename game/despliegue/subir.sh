#!/usr/bin/env bash
# SUBIR EL JUEGO A UN SERVIDOR (2026-12-12, la prueba de concepto en Vultr Miami —game/DESPLIEGUE.md—).
# Con la IP de un servidor Ubuntu recién creado (con tu llave SSH), desde este computador:
#  1) prepara el servidor la primera vez: Docker, rsync y el cortafuegos con sólo SSH abierto (el juego sale por el túnel, no por un puerto);
#  2) sube game/ sin lo de trabajo (harness, blender, fuentes…) ni lo guardado (datos/, salvo la ciudad publicada) ni el .env de allá;
#  3) compila y levanta el juego con docker compose —con el túnel rápido (perfil «rapido») si no hay TUNNEL_TOKEN en el .env de allá; con el
#     túnel del dominio (perfil «tunel») si lo hay— y espera a que conteste;
#  4) dice la dirección: la del túnel rápido (https://….trycloudflare.com, cambia cada vez que el túnel arranca) o la del dominio.
# Volver a correrlo sube lo nuevo y reinicia sólo lo que cambió; lo guardado (el volumen «datos») no se toca.
# Uso: game/despliegue/subir.sh <ip> [usuario=root]
set -euo pipefail
[ $# -ge 1 ] || { echo "uso: $0 <ip> [usuario=root]" >&2; exit 2; }
H=$1; U=${2:-root}; S="$U@$H"; GAME=$(cd "$(dirname "$0")/.." && pwd)
SSH=(ssh -o StrictHostKeyChecking=accept-new -o ConnectTimeout=15 "$S")

echo "· preparando $S"
"${SSH[@]}" 'set -e
 command -v docker >/dev/null || { curl -fsSL https://get.docker.com | sh >/dev/null; }
 command -v rsync >/dev/null || { apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq rsync >/dev/null; }
 if command -v ufw >/dev/null; then ufw allow OpenSSH >/dev/null; ufw --force enable >/dev/null; fi
 mkdir -p ~/mycity'

echo "· subiendo game/"
rsync -az --delete -e "ssh -o StrictHostKeyChecking=accept-new" \
 --exclude node_modules --exclude dist --exclude harness --exclude assets-fuente --exclude blender --exclude fuentes --exclude mejoras-3d \
 --exclude 'public/models/pelos-ia' --exclude '.env' --exclude '.git' \
 --include 'datos/' --include 'datos/ciudades/***' --exclude 'datos/*' \
 "$GAME/" "$S:mycity/"

echo "· compilando y levantando (la primera vez tarda unos minutos)"
"${SSH[@]}" 'set -e; cd ~/mycity
 if [ -f .env ] && grep -q "^TUNNEL_TOKEN=." .env; then P=tunel; else P=rapido; fi
 docker compose --profile "$P" up -d --build --remove-orphans >/dev/null
 for i in $(seq 1 90); do curl -sf http://127.0.0.1:8080/api/salud >/dev/null && break; sleep 2; done
 curl -sf http://127.0.0.1:8080/api/salud >/dev/null || { echo "el juego no contesta: docker compose logs mycity" >&2; exit 1; }
 echo "· el juego contesta: $(curl -s http://127.0.0.1:8080/api/salud)"
 if [ "$P" = rapido ]; then
  for i in $(seq 1 60); do U=$(docker compose logs tunel-rapido 2>/dev/null | grep -o "https://[a-z0-9-]*\.trycloudflare\.com" | tail -1); [ -n "$U" ] && break; sleep 2; done
  [ -n "${U:-}" ] && echo "· listo: $U" || echo "· el túnel no dio su dirección todavía: docker compose logs tunel-rapido" >&2
 else echo "· listo: por el dominio del túnel"; fi'
