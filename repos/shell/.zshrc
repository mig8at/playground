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
