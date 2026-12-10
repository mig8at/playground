# repos — Muelle: los repos de la Mac sin la mezcla del editor

Nació el 2026-12-10 de un pedido de Miguel: abría VS Code o Antigravity sólo para correr comandos y mirar en qué rama
estaba cada repo, y los dos le mezclaban todo —los repos de trabajo, sus copias y los clones que sólo están para que
knowledge/ lea main—. Le gusta trabajar en los repos reales, en una rama que sale de qa, y tener todo limpio.

`make repos` (:5280 la interfaz · :5281 la API en Go). En Cockpit es la app **Muelle** (el nombre, del 2026-12-10: los repos
son los barcos atracados, cada uno con su estado, y de ahí se zarpa con la consola). Por dentro la carpeta, el id de
Cockpit y el `make` siguen siendo `repos`, como Vitrina es `marketplace` y Eco `wa-templates`.

## Qué muestra

- **Repositorios** (la barra): los clones de `~/Desktop/CREDITOP/github` (una carpeta con `.git` que es carpeta) más
  my-tools. Cada uno con su rama (o el commit, si está suelto), `↓N` si su upstream tiene commits que faltan acá
  (ámbar), `↑N` si hay commits sin subir y `●N` si tiene archivos cambiados. El title de la fila dice el resto: contra
  qué rama de integración se mide (origin/qa si existe; si no develop, main, master), cuánto le falta de ella y cuándo
  se trajo de GitHub por última vez.
- **A la derecha de cada repo, siempre a la vista**: **poner al día** (en ámbar si está atrasado) y **abrir una consola
  ahí** (también con doble clic). En la banda, «Traer de GitHub» trae todos sin mover ninguna rama, para ver cuáles
  están atrasados.
- **NO se muestran las copias** (los worktrees: una carpeta de github/ cuyo `.git` es un archivo, o los que abre una
  sesión de Claude). Decisión de Miguel (2026-12-10): ensucian la lista y no se trabajan desde acá.
- **NI los clones de knowledge** (`~/Desktop/CREDITOP/main-clones`): no se trabajan, sólo contextualizan a knowledge/.
  Los pone al día `make knowledge-check FETCH=1` (o el vigía de Knowledge), no esta herramienta. `playground` no es uno
  de ellos: es el repo compartido del equipo y se lista acá como cualquier repo de trabajo.
- **La consola** (abajo): una shell de verdad por pestaña (tu `$SHELL -l` en una PTY, xterm.js en la interfaz), que
  arranca en my-tools. El editor y el sidebar derecho quedan vacíos a propósito por ahora.

## Poner al día (POST /api/update)

Trae origin y, si la rama sigue a una remota y **sólo** le faltan commits, la avanza con `git merge --ff-only @{u}`: lo
mismo que un `git pull` que no puede mezclar ni reescribir nada. Si no, no la mueve y dice por qué, en la fila:

| caso | qué hace |
|---|---|
| sólo le faltan commits | avanza («Avanzó N commits») |
| la rama tiene commits propios y además le faltan | no se mueve: hay que mezclar o rebasar a mano (medido con frontend-monorepo: 1 propio, 356 atrás) |
| cambios sin commitear que chocan con lo que llega | git se niega y no se mueve; si no chocan, avanza y los conserva |
| commit suelto o rama que nunca se subió | sólo trae |

⚠ Avanzar la rama mueve los archivos del working tree: si otra sesión de Claude está trabajando en ese repo, lo ve
cambiar. Por eso es un botón por repo y no hay «poner todos al día».

## Lo que hay que saber antes de tocarla

- **Leer el estado no sale a la red ni toma candados**: `git status --porcelain=v2 --branch` con
  `GIT_OPTIONAL_LOCKS=0` (varias sesiones de Claude trabajan en estos repos y un `index.lock` ajeno les rompe un
  commit). Por eso «atrasada» es contra lo último que se trajo: el title dice cuándo fue.
- **Traer es `git fetch --prune origin`** (el de la banda, y el primer paso de poner al día): no toca el working tree. ⚠ Por SSH esta Mac entra con la llave de la
  cuenta personal, que no ve los repos de la org («Repository not found», medido con vtex): si falla, reintenta por
  HTTPS con la sesión de `gh`, sólo para ese comando (lo mismo que `cmd/knowledge`, más el alias `github.com-mig` de
  legacy-backend y frontend-monorepo). Con tope de 3 min y corte si baja de 1 KB/s.
- **La shell vive en el servidor, no en la pestaña**: recargar la interfaz (o que Cockpit recargue la app) reengancha
  la misma shell con lo último que escribió (512 KB). Cerrar la pestaña le manda SIGHUP a su grupo; apagar el
  servidor cierra la PTY y el kernel hace lo mismo (medido: no quedan shells colgadas al reiniciar). Una shell se mira
  desde una ventana a la vez: la segunda desplaza a la primera, que la recupera con un clic en la consola (no sola: dos
  ventanas reconectando solas se la pelearían). Pasó al abrir Muelle en Cockpit con la pestaña del navegador de una
  sesión todavía abierta.
- **Es una shell con tus permisos servida por HTTP**, así que la API exige Host localhost (DNS rebinding), el websocket
  rechaza otro Origin y lo que crea o cierra una shell pide la cabecera `X-Repos: 1`, que una página ajena no puede
  mandar sin preflight. Medido: sin la cabecera 403, con otro Host 403, websocket desde otro origen 403.
- Un escaneo son ~35 repos; la interfaz relee cada 30 s mientras está a la vista.
- ⚠ **`.row-actions` de la base NO sirve acá**: se esconde hasta pasar el mouse y va en capa (`position: absolute`)
  sobre una `.row`; en estas filas apilaba los íconos de todas en el mismo lugar. Las acciones son `.repo-actions`.

## Las piezas

| pieza | dónde |
|---|---|
| qué se lista; el estado, traer y poner al día | `server/git.go` |
| las shells (PTY, buffer, reenganche) | `server/term.go` |
| la API y sus guardas | `server/main.go` |
| la barra y la consola | `src/App.vue` · `src/RepoRow.vue` · `src/Terminal.vue` |

Siguiente, cuando Miguel lo pida: el editor (los cambios de un repo, su diff), elegir qué repos seguir u ocultar, y los
repos de GitHub que no están clonados.
