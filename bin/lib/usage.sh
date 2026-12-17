# usage.sh — anota cada llamada a un CLI de bin/ en el historial de uso (lib/usage, `bin/cockpit usage`). Lo SOURCEAN
# los envoltorios de bin/ justo después de fijar `root`; no se corre solo.
#
# Cómo: la primera vez el envoltorio se vuelve a lanzar adentro de `usage-run` (cmd/usage-run), que lo corre de nuevo
# con MY_TOOLS_USAGE_INNER=1 (esta vez sigue de largo), le pasa las señales y anota cuánto tardó, cómo terminó y quién
# lo llamó. Así ningún envoltorio cambia su `exec` y lo que imprime el CLI no se toca.
#
# Nunca frena al CLI: sin Go, o si usage-run no compila, sigue sin anotar. MY_TOOLS_USAGE=off lo apaga (lo usa Cockpit
# para lo que pregunta solo cada minuto, que no es uso).

if [ -z "${MY_TOOLS_USAGE_INNER:-}" ] && [ "${MY_TOOLS_USAGE:-}" != off ]; then
  _usage_bin="${XDG_CACHE_HOME:-$HOME/.cache}/my-tools/usage-run"
  . "$root/bin/lib/gobuild.sh"
  if gobuild usage-run "$_usage_bin" ./cmd/usage-run 2>/dev/null; then
    exec "$_usage_bin" "$(basename "$0")" "$0" "$@"
  fi
fi
unset MY_TOOLS_USAGE_INNER
