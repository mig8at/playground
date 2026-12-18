# La terminal de Code (repos/server/term.go): tu .zshrc de siempre y, después, el anotador de comandos.
_mt_zdot=$ZDOTDIR
ZDOTDIR=$MY_TOOLS_USER_ZDOTDIR
# /etc/zshrc de macOS fija el historial en ${ZDOTDIR:-$HOME}/.zsh_history ANTES de llegar acá, con ZDOTDIR apuntando a
# esta carpeta: se devuelve al tuyo, o tu historial quedaría partido en dos.
[[ $HISTFILE == $_mt_zdot/* ]] && HISTFILE=$ZDOTDIR/.zsh_history
[[ -f $ZDOTDIR/.zshrc ]] && source $ZDOTDIR/.zshrc
ZDOTDIR=$_mt_zdot

# EL ANOTADOR: después de cada comando, qué programa fue (no la línea entera: puede traer una clave), cuánto tardó, cómo
# terminó y en qué carpeta, al historial de uso (`bin/cockpit usage`). Lo escribe usage-run (cmd/usage-run), de fondo:
# no demora el prompt. Sin usage-run compilado (lo compila cualquier CLI de bin/ la primera vez), no anota nada.
zmodload zsh/datetime 2>/dev/null
_mt_usage_preexec() { _mt_cmd=$1; _mt_t0=$EPOCHREALTIME }
_mt_usage_precmd() {
  local code=$?
  if [[ -n $_mt_cmd && -n $_mt_t0 && -x $MY_TOOLS_USAGE_RUN ]]; then
    local ms=$(( (EPOCHREALTIME - _mt_t0) * 1000 ))
    "$MY_TOOLS_USAGE_RUN" --term "${ms%.*}" "$code" "$PWD" "$_mt_cmd" &!
  fi
  _mt_cmd= _mt_t0=
}
autoload -Uz add-zsh-hook
add-zsh-hook preexec _mt_usage_preexec
# primero de todos: el código de salida ($?) que ve es el del comando, no el de otro precmd
precmd_functions=(_mt_usage_precmd ${precmd_functions:#_mt_usage_precmd})

# EL HISTORIAL POR REPO (Miguel, 2026-12-18: «que el historial no sea global, sino de lo que se corrió en esa ruta»):
# adentro de un repo (la carpeta con .git más cercana hacia arriba), la flecha arriba y ⌃R muestran sólo lo que se corrió
# en ese repo, en cualquiera de sus subcarpetas. Cada uno tiene su archivo en ~/.cache/my-tools/repos-history (fuera de
# git: una línea puede traer una clave) y se cambia al hacer cd a otro (`fc -p` carga el del repo nuevo, `fc -P` vuelve
# al anterior). Fuera de un repo es el tuyo de siempre. Cada línea se anota además en el global, para que tu Terminal
# de siempre la siga viendo.
setopt INC_APPEND_HISTORY   # cada línea se escribe al darle Enter: una consola cerrada de golpe no pierde nada
_mt_hist_dir=${XDG_CACHE_HOME:-$HOME/.cache}/my-tools/repos-history
_mt_hist_global=$HISTFILE
_mt_hist_repo=              # la raíz del repo cuyo historial está cargado; vacía con el global
_mt_repo_root() {
  local d=$PWD
  while [[ $d != / && -n $d ]]; do
    [[ -e $d/.git ]] && { REPLY=$d; return 0 }
    d=${d:h}
  done
  REPLY=
  return 1
}
_mt_hist_switch() {
  _mt_repo_root
  [[ $REPLY == $_mt_hist_repo ]] && return 0
  [[ -n $_mt_hist_repo ]] && fc -P
  _mt_hist_repo=$REPLY
  [[ -z $REPLY ]] && return 0
  [[ -d $_mt_hist_dir ]] || mkdir -p -m 700 $_mt_hist_dir
  # el nombre del archivo es la ruta del repo desde tu carpeta, con % en vez de /
  fc -p "$_mt_hist_dir/${${REPLY#$HOME/}//\//%}" 10000 10000
}
_mt_hist_global_add() {
  [[ -n $_mt_hist_repo && -n $_mt_hist_global ]] || return 0
  local line=${1%$'\n'}
  [[ -n ${line//[[:space:]]/} ]] || return 0
  # como lo escribe zsh: una línea que sigue en la siguiente termina en «\»
  print -r -- "${line//$'\n'/\\$'\n'}" >>| $_mt_hist_global
  return 0
}
# el primero, antes del primer prompt y no acá: zsh lee el historial DESPUÉS de los archivos de inicio, y si el del repo
# ya estuviera cargado lo leería de nuevo (cada línea dos veces) y el global quedaría sin leer
_mt_hist_start() { add-zsh-hook -d precmd _mt_hist_start; _mt_hist_switch }
add-zsh-hook precmd _mt_hist_start
add-zsh-hook chpwd _mt_hist_switch
add-zsh-hook zshaddhistory _mt_hist_global_add
