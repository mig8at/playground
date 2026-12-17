# La terminal de Code (repos/server/term.go) hace que zsh lea sus archivos de esta carpeta (ZDOTDIR) para sumar el
# anotador de comandos (.zshrc). Cada uno carga primero el tuyo de siempre, con ZDOTDIR como lo tenías.
_mt_zdot=$ZDOTDIR
ZDOTDIR=$MY_TOOLS_USER_ZDOTDIR
[[ -f $ZDOTDIR/.zlogin ]] && source $ZDOTDIR/.zlogin
ZDOTDIR=$_mt_zdot
# .zlogin es el último que lee una shell de login: de acá en adelante (otra zsh adentro, un script) ZDOTDIR es el tuyo.
ZDOTDIR=$MY_TOOLS_USER_ZDOTDIR
unset _mt_zdot MY_TOOLS_USER_ZDOTDIR
