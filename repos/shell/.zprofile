# La terminal de Code (repos/server/term.go) hace que zsh lea sus archivos de esta carpeta (ZDOTDIR) para sumar el
# anotador de comandos (.zshrc). Cada uno carga primero el tuyo de siempre, con ZDOTDIR como lo tenías.
_mt_zdot=$ZDOTDIR
ZDOTDIR=$MY_TOOLS_USER_ZDOTDIR
[[ -f $ZDOTDIR/.zprofile ]] && source $ZDOTDIR/.zprofile
ZDOTDIR=$_mt_zdot
