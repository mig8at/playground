# gobuild.sh — compila un comando Go de my-tools a ~/.cache/my-tools sólo cuando cambió su código. Lo SOURCEAN los
# envoltorios de bin/ (cockpit, pg, chat, repos, models, point, minutes, correo, sentinel, tempo, sabueso, jarvis,
# knowledge); no se corre solo.
#
#   root=…                                   # la raíz de my-tools, la pone el envoltorio
#   . "$root/bin/lib/gobuild.sh"
#   gobuild cockpit "$cache/cockpit" ./cmd/cockpit [cmd/cockpit] || exit 1
#
# Argumentos: el nombre para los mensajes, el binario, el paquete y, opcional, cómo nombrarlo en el error («no compila
# <eso>»; por defecto el paquete sin «./»). Sale 1 si no compila, con el error de go en stderr.
#
# «Cambió su código» son los paquetes del repo de los que depende (`go list -deps`), sus archivos embebidos, go.mod y
# go.sum: no una lista de carpetas a mano. Hasta el 2026-12-12 cada envoltorio tenía la suya y se quedaba corta
# (bin/cockpit no miraba keyring/check, del que salen las sondas de doctor; bin/chat ni go.mod). Es lo mismo que hace
# .claude/hooks/run desde f69539cb2. `go list` tarda ~0,2 s, así que corre sólo al compilar y deja la lista al lado del
# binario (<binario>.deps las carpetas, <binario>.embed los embebidos); cada llamada mira esas carpetas con find: un .go
# más nuevo, o la carpeta de un paquete más nueva (se agregó, borró o renombró un archivo), es recompilar.
# Compila a un temporal y lo renombra: dos llamadas a la vez no pisan un binario a medias.

# _gobuild_changed <binario>: lo primero que encuentra más nuevo que el binario (vacío si nada). En una función con su
# propio `set --`, para no pisar los argumentos del envoltorio.
_gobuild_changed() {
  _gb_b=$1
  [ -x "$_gb_b" ] && [ -s "$_gb_b.deps" ] || { echo "sin compilar"; return; }
  for _gb_m in "$root/go.mod" "$root/go.sum"; do
    [ "$_gb_m" -nt "$_gb_b" ] && { echo "$_gb_m"; return; }
  done
  (
    set -f
    IFS='
'
    # shellcheck disable=SC2046
    set -- $(cat "$_gb_b.deps")
    # la carpeta misma (no sus subcarpetas: una herramienta que escribe sus datos en <paquete>/.data recompilaría cada
    # vez) y sus .go
    find "$@" -maxdepth 0 -newer "$_gb_b" 2>/dev/null | head -n 1
    find "$@" -maxdepth 1 -name '*.go' -newer "$_gb_b" 2>/dev/null | head -n 1
    if [ -s "$_gb_b.embed" ]; then
      # shellcheck disable=SC2046
      set -- $(cat "$_gb_b.embed")
      find "$@" -newer "$_gb_b" 2>/dev/null | head -n 1
    fi
  ) | head -n 1
}

gobuild() {
  _gb_name=$1 _gb_bin=$2 _gb_pkg=$3 _gb_what=${4:-${3#./}}
  [ -z "$(_gobuild_changed "$_gb_bin")" ] && return 0
  mkdir -p "$(dirname "$_gb_bin")" || return 1
  _gb_tmp="$_gb_bin.$$"
  if ! (cd "$root" && go build -o "$_gb_tmp" "$_gb_pkg") >&2; then
    rm -f "$_gb_tmp"
    echo "$_gb_name: no compila $_gb_what" >&2
    return 1
  fi
  # Sólo lo del repo: la biblioteca estándar y los módulos de afuera no cambian sin tocar go.mod o go.sum.
  if (cd "$root" && go list -deps -f '{{if not .Standard}}{{.Dir}}{{end}}' "$_gb_pkg") 2>/dev/null |
    grep "^$root/" >"$_gb_bin.deps.$$"; then
    mv -f "$_gb_bin.deps.$$" "$_gb_bin.deps"
  else
    rm -f "$_gb_bin.deps.$$" "$_gb_bin.deps" # sin la lista, la próxima vuelve a compilar: nunca queda uno viejo
  fi
  (cd "$root" && go list -deps -f '{{if not .Standard}}{{range .EmbedFiles}}{{$.Dir}}/{{.}}
{{end}}{{end}}' "$_gb_pkg") 2>/dev/null | grep "^$root/" >"$_gb_bin.embed.$$"
  mv -f "$_gb_bin.embed.$$" "$_gb_bin.embed"
  mv -f "$_gb_tmp" "$_gb_bin"
}
