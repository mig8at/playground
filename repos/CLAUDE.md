# repos — Repos: los repos de la Mac sin la mezcla del editor

Nació el 2026-12-10 de un pedido de Miguel: abría VS Code o Antigravity sólo para correr comandos y mirar en qué rama
estaba cada repo, y los dos le mezclaban todo —los repos de trabajo, sus copias y los clones que sólo están para que
knowledge/ lea main—. Le gusta trabajar en los repos reales, en una rama que sale de qa, y tener todo limpio.

`make repos` (:5280 la interfaz · :5281 la API en Go). En Cockpit es la app **Repos**.

## Qué muestra

- **Repositorios** (la vista de arriba de la barra): los clones de `~/Desktop/CREDITOP/github` (una carpeta con `.git`
  que es carpeta) más my-tools. Cada uno con su rama (o el commit, si está suelto), `↓N` si su upstream tiene commits
  que faltan acá (ámbar), `↑N` si hay commits sin subir y `●N` si tiene archivos cambiados. El title de la fila dice
  el resto: contra qué rama de integración se mide (origin/qa si existe; si no develop, main, master), cuánto le falta
  de ella y cuándo se trajo de GitHub por última vez.
- **Copias** (abajo): los worktrees de esos clones, donde estén, agrupados por el repo del que salen. Los que abrió una
  sesión de Claude (en `/private/tmp`, `/private/var/folders` o `.claude/worktrees`) llevan la marca «Claude»; los que
  git sigue registrando pero cuya carpeta ya no existe salen tachados como «huérfanas» (`git worktree prune` los saca).
- **NO se listan los clones de knowledge** (`~/Desktop/CREDITOP/main-clones`), ni un worktree que salga de ellos: no se
  trabajan, sólo contextualizan a knowledge/. Los pone al día `make knowledge-check FETCH=1`, no esta herramienta.
- **La consola** (abajo): una shell de verdad por pestaña (tu `$SHELL -l` en una PTY, xterm.js en la interfaz), que
  arranca en my-tools. La terminal de cada fila (o doble clic) abre una en esa carpeta. El editor y el sidebar derecho
  quedan vacíos a propósito por ahora.

## Lo que hay que saber antes de tocarla

- **Leer el estado no sale a la red ni toma candados**: `git status --porcelain=v2 --branch` con
  `GIT_OPTIONAL_LOCKS=0` (varias sesiones de Claude trabajan en estos repos y un `index.lock` ajeno les rompe un
  commit). Por eso «atrasada» es contra lo último que se trajo: el title dice cuándo fue.
- **«Traer» es `git fetch --prune origin`**: no toca el working tree. ⚠ Por SSH esta Mac entra con la llave de la
  cuenta personal, que no ve los repos de la org («Repository not found», medido con vtex): si falla, reintenta por
  HTTPS con la sesión de `gh`, sólo para ese comando (lo mismo que `cmd/knowledge`, más el alias `github.com-mig` de
  legacy-backend y frontend-monorepo). Con tope de 3 min y corte si baja de 1 KB/s.
- **La shell vive en el servidor, no en la pestaña**: recargar la interfaz (o que Cockpit recargue la app) reengancha
  la misma shell con lo último que escribió (512 KB). Cerrar la pestaña le manda SIGHUP a su grupo; apagar el
  servidor cierra la PTY y el kernel hace lo mismo (medido: no quedan shells colgadas al reiniciar). Una shell se mira
  desde una ventana a la vez: la segunda desplaza a la primera.
- **Es una shell con tus permisos servida por HTTP**, así que la API exige Host localhost (DNS rebinding), el websocket
  rechaza otro Origin y lo que crea o cierra una shell pide la cabecera `X-Repos: 1`, que una página ajena no puede
  mandar sin preflight. Medido: sin la cabecera 403, con otro Host 403, websocket desde otro origen 403.
- Un escaneo son ~80 repos y tarda ~2,5 s; la interfaz relee cada 30 s mientras está a la vista.

## Las piezas

| pieza | dónde |
|---|---|
| qué es repo, copia o se ignora; el estado y el fetch | `server/git.go` |
| las shells (PTY, buffer, reenganche) | `server/term.go` |
| la API y sus guardas | `server/main.go` |
| la barra y la consola | `src/App.vue` · `src/RepoRow.vue` · `src/Terminal.vue` |

Siguiente, cuando Miguel lo pida: el editor (los cambios de un repo, su diff), elegir qué repos seguir u ocultar, y los
repos de GitHub que no están clonados.
