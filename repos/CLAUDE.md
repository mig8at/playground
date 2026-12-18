# repos — Code: los repos de la Mac sin la mezcla del editor

Nació el 2026-12-10 de un pedido de Miguel: abría VS Code o Antigravity sólo para correr comandos y mirar en qué rama
estaba cada repo, y los dos le mezclaban todo —los repos de trabajo, sus copias y los clones que sólo están para que
knowledge/ lea main—. Le gusta trabajar en los repos reales, en una rama que sale de qa, y tener todo limpio.

`make repos` (:5280 la interfaz · :5281 la API en Go). En Cockpit es la app **Code**, con el ícono `</>` (Miguel,
2026-12-17: «el muelle es el reemplazo de VS Code: ya no valido el código, pero necesito la terminal y ver los cambios»;
del 2026-12-10 a ese día se llamó Code). Por dentro la carpeta, el id de Cockpit y el `make` siguen siendo `repos`,
como Vitrina es `marketplace` y Eco `wa-templates`. Lo que es: la terminal, lo que cambió cada rama y su diff, y las
notas; las mejoras van orientadas a eso.

## ⚠ La regla de Miguel: primero la base al día (2026-12-10)

Las ramas de trabajo salen de una rama base —`qa`, `lab`, `develop` o `main`, según el repo— y **la base se pone al día
ANTES de sacar la rama**: `git switch qa && git merge --ff-only origin/qa && git switch -c <rama>`. Una rama sacada de
una base vieja nace atrasada y después hay que rebasarla (frontend-monorepo tenía una rama 356 commits atrás de qa).

Y cuando un repo quedó parado en una rama con la que no se va a seguir ahora, **no se la pierde, se la deja aparte**: lo
sin commitear va a un stash con nombre, los commits se quedan en su rama, y el repo vuelve a su base al día. Así se
dejaron los 7 repos que estaban en ramas viejas el 2026-12-10 (el stash de shopify dice de qué rama era). La guía del
editor lo propone como salida en las ramas propias, y en la base recuerda ponerla al día antes de sacar una rama.

⚠ Esto vale para un repo que nadie está usando. Si otra sesión de Claude trabaja en esa rama, cambiarle la rama le
cambia los archivos debajo: antes de mover uno, mirá cuándo se tocó (`git reflog -1 --date=iso`).

## Qué muestra

- **Repositorios** (la barra): los clones de `~/Desktop/CREDITOP/github` (una carpeta con `.git` que es carpeta) más
  my-tools. Cada uno con su base (o el commit, si está suelto), `↑N` en verde si hay commits sin subir y `↓N` tenue
  si a su upstream le faltan commits acá. **Sin botones ni marca de «sin commitear»** (Miguel, 2026-12-10: «la
  herramienta la maneja un CLI por detrás; eso sólo genera ruido»; lo sin commitear ya lo dice el punto hueco).
  El title de la fila dice el resto, también cuántos archivos hay sin commitear: contra
  qué rama de integración se mide (origin/qa si existe; si no develop, main, master), cuánto le falta de ella y cuándo
  se trajo de GitHub por última vez.
- **El orden: arriba los repos donde más trabajás** (Miguel, 2026-12-10): primero los que tienen algo tuyo en curso y
  después los demás, sin separador; en cada grupo, por cuántos PRs abriste en los últimos 6 meses.
  Medido ese día: playground 376, legacy-backend 148, frontend-monorepo 101, legacy-application 30, infrastructure 16.
- **El punto dice cómo va tu trabajo en el repo, con un solo color** (Miguel, 2026-12-10): **verde hueco** (sólo el
  anillo), hay algo tuyo que todavía no está en un PR al día —archivos sin commitear, commits sin subir, una rama sin
  PR o con commits que su PR no tiene—; **verde lleno**, todo está en tus PRs y sólo espera que los mergeen; **gris**,
  nada tuyo (van al final). Sólo un conflicto o un error lo ponen rojo. El mismo criterio pinta el punto de cada rama.
  *(Ese mismo día el punto fue antes el color de la base —qa naranja, develop azul—, después «verde con PR, naranja sin
  PR» y después «naranja si hay algo local»; quedó esto.)*
- **El anillo dice cómo está el PR en GitHub** (Miguel, 2026-12-10: «un rojito cuando no pasó Sonar o CodeRabbit, para
  ir a ver qué pasa; naranjita si tengo comentarios»), aparte del relleno: **rojo**, un check del último commit falló
  (también cancelado o con error) o el PR choca con su base; **naranja**, un revisor pidió cambios, hay hilos de
  revisión sin resolver (también los de CodeRabbit) o una persona comentó o revisó después de tu último commit; verde,
  nada de eso. Los comentarios de bots no cuentan: Sonar comenta en todos. El de la fila toma el peor de los PRs
  de sus ramas visibles: un PR a otra base no lo pinta. El porqué
  va en el title. Sale de la misma consulta de los PRs abiertos (`PR.health` en `server/prs.go`; en la interfaz,
  `prTone`/`prWhy`/`repoHealth` de `src/work.js`). ⚠ `mergeable` sale UNKNOWN hasta que GitHub lo calcula, que lo
  calcula al preguntarle: el conflicto aparece a la vuelta siguiente (5 min). Medido ese día: de 22 PRs abiertos, 15
  en rojo (12 por conflicto, 3 por SonarCloud cancelado), casi todos de hace más de 2 meses, y ninguno con comentarios.
- **Tus PRs salen de GitHub** (`server/prs.go`), aparte del escaneo y en caché, también en disco
  (`~/.cache/my-tools/repos-prs.json`): los abiertos con su rama, una consulta GraphQL (~1 s) cada 5 min y al tocar
  el botón de recargar; la cuenta por repo, `gh search prs` (~18 s, pagina) cada 12 h. Si GitHub no contesta, queda lo
  último. Sólo repos de Creditop-SAS: my-tools (cuenta personal) no toma los de `Creditop-SAS/playground`.
- **La base de cada repo, con su selector** (`server/base.go`, en la fila): la segunda línea de la fila es la base —la
  rama de la que se sacan las de trabajo— en su color, sin otro punto, y `› <rama>` si el repo está en una rama de trabajo. Un
  clic abre las bases de ESE repo (el círculo lleno es la elegida) y **elegir otra cambia el repo**: `git switch` a esa
  base (la crea desde `origin/<base>` si no existe) y la avanza hasta origin, sólo hacia adelante (Miguel, 2026-12-10:
  «que pueda switchar cuál va a ser la rama base con la que voy a trabajar en ese repo»; eligió que cambie el repo, no
  que pegue los comandos). **Se niega sin tocar nada** si hay archivos cambiados sin commitear, una mezcla o rebase a
  medias, un commit suelto que ninguna rama tiene, o si la base local tiene commits que GitHub no tiene; la fila dice
  por qué. Los commits de la rama de la que sale se quedan en ella. `POST /api/base`.
  - **Qué bases tiene cada repo: [`bases.json`](bases.json)**, en el orden del selector; uno que no está ahí usa
    `default` (develop, main). De cada lista se ofrecen sólo las que existen en origin. main va al final («fix
    directo»): se arranca de ahí sólo para un fix directo. Se lee en cada escaneo, sin reiniciar. Medido el 2026-12-10:
    qa y lab existen sólo en legacy-backend y frontend-monorepo; legacy-application tiene develop, staging y main;
    creditop_mobile, main-pro.
- **Debajo de cada repo, sus ramas de trabajo** (`server/branches.go`, `src/BranchTree.vue`), colgadas con las líneas
  de un árbol, como subcarpetas (Miguel, 2026-12-10: «si el repo está en qa, que me salgan las ramas en las que estoy
  trabajando a partir de qa»). La base es la rama en la que está el repo si es de integración (qa, lab, develop, main,
  staging, master) o, si está en una rama de trabajo, la base de ésa (que sale marcada con ●). **Sólo se ven las ramas
  de esa base** (Miguel, 2026-12-10: «si seleccioné qa, que cargue las ramas que se crearon en base a qa, no otras»). De
  qué base salió cada rama se decide, en orden: **su PR abierto va a** esa base (manda sobre todo: a main no se le hacen
  PRs directos, así que una rama sacada de main con su PR a develop es de develop); **sigue a** `origin/<base>`; **su nombre termina** en `-<base>`; si no, **por su historia**:
  la base contra la que tiene menos commits propios (una rama de qa tiene contra main sus commits y los de qa que main
  no tiene). El title de la rama dice cuál regla fue.
  - **Dibujadas como un grafo de git** (Miguel, 2026-12-10, con una imagen de referencia): de la bolita del repo baja
    una línea y cada rama sale de ella con una curva hasta su bolita; las bolitas llevan relleno suave y un anillo del
    color de su estado. Todo en `src/style.css` (`--dot-x` es dónde cae el centro de la bolita del repo: si cambia el
    relleno de la fila o la flecha, las líneas se corren). Medido: la línea, la bolita del repo y la vertical del árbol
    caen en el mismo píxel.
  - **Plegadas por defecto, como los archivos de una carpeta** (Miguel, 2026-12-10: «que se colapse para que quede
    más limpio y que por defecto esté todo colapsado»): la flecha a la izquierda del punto las abre; sólo la llevan los
    repos con ramas tuyas o PRs abiertos. Sin cuenta al lado del nombre: la flecha ya dice que hay algo adentro. Lo
    abierto queda abierto entre visitas (`repos.expanded` en el localStorage) y mientras filtrás se abren todas.
  - **Sólo se listan las TUYAS y SIN MERGEAR** (Miguel, 2026-12-10: «sólo ramas de mi persona… que no se hayan
    mergeado a la rama padre»). Tuya: al menos uno de sus commits sin mergear lleva una de tus firmas (`me` en
    `bases.json`: «Miguel Ochoa» y «mig-creditop», con miguel@, miguel.ochoa@ y el noreply de GitHub). Las de otros no
    se muestran ni se cuentan; la rama en la que está el repo igual se ve en la fila («› rama»).
  - **Mergeada** es que cada commit suyo ya está en la base: con el mismo hash; con otro (rebase, cherry-pick, squash de
    uno: `git cherry`); o **con su mismo título** —el squash de GitHub le agrega « (#N)», o lista los commits en el
    cuerpo («* título»)—. Medido el 2026-12-10: `fix/CORE-845-delegated-origination-no-fga-on-card` entró por el PR
    #1562 con cambios y `git cherry` la daba por pendiente. Las mergeadas no se muestran ni se cuentan (hubo una
    línea «32 ya están en qa»; Miguel la sacó el mismo día por ruido). En caché por commit: ~0,3 s por rama la primera vez, los títulos de la base ~70 ms. No se
    reconoce un squash cuyo título no coincida con ninguno de la rama. Con eso, en legacy-backend (qa) queda 1 rama de
    33, y en frontend-monorepo (qa) 2 de 14.
  - Cada rama lleva su punto: verde lleno con PR abierto y todo subido (con su número, que abre el PR), verde hueco sin
    PR o con algo sin subir. `↑N` en verde es lo que falta subir: sus commits que `origin/<rama>` no tiene, o todos los suyos
    si la rama nunca se subió; con PR, ese número también abre el PR (Miguel, 2026-12-10). ⚠ Se mide contra `origin/<rama>` y no contra su upstream: una rama sacada con `--track
    origin/main` sigue a main y su «ahead» son sus commits, subidos o no (medido el 2026-12-10 en legacy-application:
    ahead 11, 0 sin subir). A la derecha, la edad de su último commit.
  - **El issue de Jira de cada rama** (`server/tickets.go`, con su prueba): la clave sale, en orden, del nombre de la
    rama (`feat/CORE-654-…`, `core-801`), del título de su PR, o del `jira:` de la tarea del tablero que la declara en
    `ramas:` (la misma regla que el tablero: subcadena, y `repo:patrón` sólo en ese repo; con varias, el patrón más
    largo). Sólo los proyectos CORE, CRED y QC (`jiraProjects`), para no tomar «utf-8» por una clave. El título y el
    estado vienen de Jira de fondo, en una consulta por todas las claves, con 10 min de caché: el escaneo no espera a
    Jira. **En la lista de ramas no se muestra** (Miguel, 2026-12-11): hubo una etiqueta al lado del PR (el 2026-12-10,
    «la tarea asociada en Jira»), y una «tarea N» para las ramas sin issue; salieron las dos. Se ve en la pestaña de
    la barra derecha (abajo) y en la columna de `bin/repos show` (sin consultar Jira). Medido el 2026-12-10: de 11
    ramas, 2 con clave en el nombre (CORE-654, CORE-801).
  - **La pestaña del issue de Jira, en la barra derecha** (Miguel, 2026-12-11: «al hacer clic en la rama, una pestaña
    con la tarea de Jira y que cargue la descripción»; `src/TicketView.vue`). Si la rama que se mira tiene issue de
    Jira, la banda de la barra derecha pasa a ser dos pestañas: «Cambios» (lo de siempre, con sus acciones) y la del
    issue (`CORE-654`), con título, estado, tipo, sprint, quién lo creó y la descripción como texto (el servidor aplana
    el formato de Jira: las listas pierden la viñeta). **Sólo Jira**: una rama sin issue no tiene pestaña, aunque tenga
    tarea del tablero (Miguel, el mismo día: «sólo la descripción de Jira, no la del tablero»). La pestaña elegida queda
    entre ramas y entre visitas (`repos.aux-tab`). `GET /api/jira?key=` (al abrirla, con 10 min de caché).
  - **Ni PRs sueltos ni la línea de los viejos** (Miguel, 2026-12-10: «solo genera ruido»): hubo, debajo de las ramas,
    los PRs abiertos que no colgaban de ninguna (otra base, o sin rama acá) y una línea plegada «9 PRs abiertos sin
    movimiento hace más de 2 meses». Salieron. El punto del repo cuenta sólo los PRs de las ramas que se ven: lleno
    sin ramas debajo no decía nada. Esos PRs siguen en `bin/repos prs`.
  - **Un clic en una rama** muestra sus cambios a la derecha, sin cambiar de rama; queda resaltada.
  - **La caneca de la barra derecha la borra** (Miguel, 2026-12-10: «en vez del ícono de ramitas, la canequita para
    borrar esa rama directamente desde ahí»; ese ícono dejaba `git switch` en la consola y salió). Sale en una rama de
    trabajo que no es la del repo. El primer toque pregunta en una línea debajo de la cabecera qué borra —la rama
    local, la de GitHub y su PR abierto, que se cierra— y avisa en rojo si tiene cambios que no están en main; borra
    con «Borrar» o con un segundo toque. Mismas reglas y mismo respaldo que `prune` (`planDelete` en
    `server/prune.go`), pero la rama no tiene que estar en main: se niega con una base, una rama en la que está el repo o
    una copia, una local con commits de otros, y si no hay nada tuyo. El servidor vuelve a decidir al borrar.
    `GET /api/branch` (qué borraría) · `DELETE /api/branch` (con `X-Repos: 1`) · por consola `bin/repos delete`.
  - **El círculo tachado, antes de la caneca, cierra el PR y deja la rama** (Miguel, 2026-12-10: «si está como PR
    abierto, el circulito tachado para cancelar el PR antes de borrar la rama»). Sale sólo si la rama tiene un PR tuyo
    abierto; pregunta en la misma línea y cierra con «Cerrar PR» o un segundo toque (`gh pr close`). La rama, local y
    en GitHub, queda. `POST /api/pr/close` · por consola `bin/repos close`. El ícono («ban» de Lucide) no está en la
    base: va en `src/style.css`.
- **Un clic en un repo** lo elige: a la derecha, los cambios de la rama en la que está, y abajo su consola (la que ya
  estaba abierta ahí, o una nueva). Sin ícono de consola aparte (Miguel, 2026-12-10: lo usa él solo).
- **A la derecha, el árbol del repo con lo que cambió** (`server/changes.go`, `src/ChangesTree.vue`; Miguel,
  2026-12-10: «el árbol de carpetas de ese repo, con verdecito los archivos que cambiaron»). En una rama de trabajo, lo
  que cambió desde que salió de su base, como un PR (`git diff <merge-base> <rama>`: lo que la base agregó después no
  cuenta), más lo sin commitear si es la rama del repo; con el repo parado en su base, sólo lo sin commitear. Verde lo
  nuevo o cambiado (con `+N −N`), rojo tachado lo borrado; las carpetas con cambios se abren solas y dicen cuántos
  tienen. «Sólo lo que cambió» (el ícono de plegar) deja el árbol sin el resto. `GET /api/changes`: ~0,2 s la rama de
  Shopify de legacy-backend (9 archivos, árbol de 4179), ~0,7 s lo sin commitear.
- **El editor: el diff del archivo que toques** (`src/DiffView.vue`, `GET /api/file`): lo que sale en rojo y lo que
  entra en verde, con los números de antes y de ahora; un archivo sin cambios se ve entero. Sólo se sirven archivos de
  la rama (la ruta se valida contra su árbol), hasta 2 MB. **Con los colores del lenguaje**, los mismos del editor de
  archivos (Miguel, 2026-12-18: «si abro del árbol no se muestra colorido»): `src/syntax.js` dice el lenguaje por la
  extensión y pinta con el analizador de CodeMirror, sin editor; el lado nuevo (lo que queda y lo que entra) y el viejo
  (lo que sale) se pintan cada uno como un texto seguido. Un trozo de diff puede empezar dentro de un comentario o un
  string y esa parte sale mal pintada: el archivo entero no se pide. Más de 400 KB se ve sin colores.
  **El diff es también el editor** (Miguel, 2026-12-18: «que cambiar un archivo sea la misma visual, sólo que
  editable, y que si edita sea sólo un indicador en la pestaña, como en VS Code»; hubo antes un lápiz que lo abría en
  otra pestaña, y salió el mismo día). Es el editor de los archivos de la Mac (`src/FileEditor.vue`) con la vista
  unificada de `@codemirror/merge`: lo que sale en rojo, lo que entra en verde y lo que no cambió plegado («N líneas sin
  cambios», un clic lo abre), con la cabecera de siempre (`src/DiffHead.vue`). Para eso `/api/file` manda también el
  archivo entero antes (`original`, desde donde la rama se separó de la base) y después (`content`). En la rama en la
  que está el repo se escribe: lo sin guardar es un punto en la pestaña, y se guarda con ⌘S o solo al cambiar de
  archivo o de pestaña; mientras tanto el diff se recalcula con lo que escribís, y guardar relee los +N −N del árbol.
  En otra rama sólo se lee: lo que se escribe es el archivo de la carpeta, y el de otra rama no está ahí. El diff de
  texto fijo (`src/DiffView.vue`) queda para lo que el editor no muestra: un binario, uno de más de 2 MB o un
  renombrado sin cambios. A diferencia del de texto fijo, hay una sola columna de números (los de ahora): las líneas
  que salen no llevan número.
- **Un solo botón, el de recargar, pone al día TODOS los repos** (Miguel, 2026-12-11: había dos, «Traer de GitHub»
  —que traía sin mover ninguna rama— y «Volver a leer», y ninguno ponía al día los repos; quedó sólo el de recargar).
  Trae los 35 de GitHub, avanza los que sólo están atrasados (`merge --ff-only`) y trae tus PRs abiertos; **no mueve un
  repo con archivos sin commitear** (puede ser el de otra sesión trabajando: `updateClean` en `server/git.go`), ni uno
  en el que alguien commiteó o cambió de rama hace menos de 10 min (el reflog), ni uno con commits propios. El pie dice
  cuántos avanzaron y cuántos quedaron sin mover, y su title, por qué cada uno. `POST /api/update` sin `path`. Por
  consola, lo mismo: `bin/repos update --all`; uno solo, `bin/repos update <repo>` (con la misma guarda; `--force` lo
  avanza aunque tenga cambios).
- **NO se muestran las copias** (los worktrees: una carpeta de github/ cuyo `.git` es un archivo, o los que abre una
  sesión de Claude). Decisión de Miguel (2026-12-10): ensucian la lista y no se trabajan desde acá. **Y ya no se
  crean**: ese mismo día Miguel decidió trabajar sólo en el repo real, una rama a la vez, porque una copia que nadie
  ve deja trabajo en otro lado (una rama no se podía borrar desde Code porque una copia estaba parada en ella). Se
  quitaron 38 de 14 repos (más 8 que ya no tenían carpeta), y una la volvió a crear otro chat al rato; lo sin
  commitear de 4 quedó en un stash con nombre («copia <carpeta> (<rama>)») y la lista,
  en `~/.cache/my-tools/repos-prune/worktrees-<fecha>.tsv`. Quedan las 3 de `bin/bo-local`. El hook `worktree-guard`
  frena crear una y cambiar de rama sobre trabajo abierto (regla en el `CLAUDE.md` raíz, §Git).
- **NI los clones de knowledge** (`~/Desktop/CREDITOP/main-clones`): no se trabajan, sólo contextualizan a knowledge/.
  Los pone al día `make knowledge-check FETCH=1` (o el vigía de Knowledge), no esta herramienta; los que no están al
  día se ven a la derecha de la app Knowledge. `playground` no es uno
  de ellos: es el repo compartido del equipo y se lista acá como cualquier repo de trabajo.
- **Las notas** (Miguel, 2026-12-14: «pestañas para crear archivos, en una carpeta en Code»; por ahora notas, más
  adelante quizá scripts para correr en la consola): abajo de la barra, la sección plegable «Notas» con su «+»; un clic
  abre la nota en una **pestaña del editor** (la primera pestaña es el diff de siempre, y sin notas abiertas no hay
  banda de pestañas). Texto plano que se guarda solo al dejar de escribir (⌘S guarda ya; Tab mete un tab). Viven en
  **`repos/.data/notes/`, fuera de git** a propósito: son borradores y es fácil que alguno lleve un token o un dato de
  un cliente. Un nombre sin extensión se guarda como `.md`; sin carpetas. La caneca de la nota la manda a
  `.data/notes/.trash/` con la hora (no hay otra copia), y se renombra con doble clic en el nombre. **No se pisa lo de
  otro**: cada lectura trae la versión (la hora de modificación) y guardar con una vieja da 409; la pestaña, si no
  tenés cambios, toma lo de afuera sola (al volver a ella, a la ventana, cada 10 s), y si tenés, pregunta cuál queda.
  `server/notes.go` (`GET|POST /api/notes`, `GET|PUT|DELETE /api/notes/{name}`, `POST /api/notes/{name}/rename`; PUT
  también pide `X-Repos`), `src/NoteEditor.vue`. Lo que falta, cuando Miguel lo pida: mandar la selección a la consola.
- **Los archivos de la Mac: Code es la app que abre el texto y el código** (Miguel, 2026-12-18: «que Code sea la
  predeterminada para abrir archivos de texto, código…», con resaltado). Un doble clic en el Finder llega a Cockpit
  (`RunEvent::Opened`), que trae Code a `#/open?path=<ruta>`; el archivo se abre en una pestaña del editor, después de
  las notas, y Code saca el hash (abrir el mismo otra vez vuelve a llegar). El editor es **CodeMirror 6**
  (`src/FileEditor.vue`, que se baja la primera vez que se abre un archivo: ~140 KB comprimido): colores por lenguaje
  según la extensión (JS/TS, Vue, Go, PHP, Python, Rust, SQL, JSON, YAML, Markdown, HTML, CSS, XML, shell, TOML,
  Dockerfile, `.env`; cada lenguaje se carga cuando hace falta), números de línea, buscar y reemplazar (⌘F), deshacer y
  plegado. **No es un IDE**: no autocompleta código ni salta a la definición. Los colores son tokens `--syn-*` de
  `src/style.css`, uno para claro y otro para oscuro, y qué lenguaje y qué color toca cada pieza lo dice
  `src/syntax.js`, el mismo del diff. **Se guarda con ⌘S y solo al cambiar de pestaña, al salir de la
  ventana o al cerrar la pestaña**; no al dejar de escribir, como las notas, porque guardar código a medio escribir
  dispara los recargadores. Mismo cuidado que las notas: la versión es la hora de modificación y guardar con una vieja
  da 409 y pregunta cuál queda. `server/files.go` (`GET /api/fs?path=`, `PUT /api/fs` con `X-Repos`): sólo archivos
  de tu carpeta de usuario (también después de seguir enlaces), de texto (sin bytes nulos, UTF-8) y hasta 5 MB; se
  escribe a un temporal y se renombra, con los permisos de antes, y un enlace se guarda en el archivo al que apunta.
  Su prueba: `server/files_test.go`. Qué tipos abre y cómo volver atrás: `bin/cockpit editor`
  ([`cockpit/CLAUDE.md`](../cockpit/CLAUDE.md)).
- **La consola** (abajo): una shell de verdad por pestaña (tu `$SHELL -l` en una PTY, xterm.js en la interfaz), que
  arranca en my-tools. **Anota lo que escribís** en el historial de uso (`bin/cockpit usage`, desde el 2026-12-17): con
  zsh, el servidor la arranca con `ZDOTDIR=repos/shell`, cuyos archivos cargan primero los tuyos (con tu ZDOTDIR, y el
  historial en tu `.zsh_history`: el `/etc/zshrc` de macOS lo fijaba en la carpeta de Code) y suman un precmd que, de
  fondo, le pasa a `usage-run --term` qué programa fue, cuánto tardó, cómo terminó y en qué carpeta. La línea entera no
  se guarda (puede traer una clave). Al terminar de arrancar ZDOTDIR vuelve a ser el tuyo: una zsh abierta adentro es
  la de siempre. Tampoco hereda nada de Claude Code (`CLAUDE_CODE_*`): si a Code lo levantó una sesión, lo que escribís
  no es de ella. Otra shell que no sea zsh arranca sin anotador. Código: `usageEnv` en `server/term.go`.
  - **El historial es del repo, no global** (Miguel, 2026-12-18: «algo que no podía en VS Code: que el historial no sea
    global, sino de lo que se corrió en esa ruta»; eligió por repo y no por carpeta exacta). Adentro de un repo (la
    carpeta con `.git` más cercana hacia arriba), la flecha arriba y ⌃R muestran sólo lo que se corrió en él, desde
    cualquiera de sus subcarpetas; un `cd` a otro repo cambia de historial y uno fuera de todo repo vuelve al tuyo de
    siempre. Cada repo tiene su archivo en `~/.cache/my-tools/repos-history/` (la ruta desde tu carpeta con `%` en vez
    de `/`; fuera de git, porque una línea puede traer una clave), de 10.000 líneas. Cada línea va también al
    `~/.zsh_history` global, así que tu Terminal de siempre la sigue viendo, y se escribe al darle Enter
    (`INC_APPEND_HISTORY`, sólo en estas consolas). Empezó vacío: el historial de antes no dice en qué carpeta se corrió
    cada línea. Está en `repos/shell/.zshrc` (`fc -p` y `fc -P` en el hook `chpwd`); el primer cambio espera al primer
    prompt porque zsh lee el historial después de sus archivos de inicio y, si no, cargaba el del repo dos veces. Lo
    toman las consolas nuevas, sin reiniciar nada.
- **La guía paso a paso, guardada para después** (Miguel, 2026-12-10: «sacala un momento, dejala como sugerencia para
  luego»): el editor mostraba el estado del repo y, si no se podía poner al día, el paso a paso para resolverlo, con el
  comando de cada paso para pegar en la consola sin Enter (Miguel sabe poco de git y quiere entender qué se hace). El
  servidor la sigue sirviendo (`server/guide.go`, `GET /api/guide`, con su prueba) y `src/GuideView.vue` sigue en el
  repo, pero la interfaz ya no la usa: el editor es del diff. Para volver a ponerla, un lugar natural es una pestaña
  del editor.

## Por consola: `bin/repos` (para un agente)

Miguel (2026-12-10): «como el resto de herramientas, no la uso yo: un CLI por detrás es el que trabaja con ella». Lo
mismo que la app, sin la API: lee los repos directo y escribe con las mismas funciones (`server/cli.go`, en el mismo
binario que el servidor; `bin/repos` lo compila a `~/.cache/my-tools/repos`). Anda con Code cerrado.

| comando | qué |
|---|---|
| `list [--mine]` | cada repo: el estado de tu trabajo (`local` · `pr` · `-`), rama, base, `sync`, sin subir, atrás, sin commitear, ramas y PRs. `--mine`, sólo los que tienen algo tuyo. ⚠ `WORK` (y `--mine`) sólo cuenta las ramas que salieron de la base en la que está parado el repo: un PR tuyo a OTRA base (uno a develop con el repo en qa) no lo pinta, y un repo con sólo eso sale `-`. La columna `PRS` sí lo cuenta, y `show` lo lista aparte |
| `show <repo>` | un repo: su estado, tus ramas sin mergear (con PR, lo sin subir y lo que no está en la base) y tus PRs abiertos sin rama acá |
| `changes <repo> [--branch b]` | lo que cambió la rama desde que salió de su base, como un PR (por defecto la del repo; parado en la base, lo sin commitear) |
| `diff <repo> <archivo> [--branch b]` | el diff de uno de esos archivos (o el archivo entero si no cambió) |
| `guide <repo>` | por qué no se puede poner al día y los pasos con sus comandos (la guía que salió del editor) |
| `prs [--refresh]` | tus PRs abiertos en Creditop-SAS, por repo, con su estado: `ok` · `attention: …` · `bad: …` y el porqué (qué check falló, con qué base choca, cuántos hilos o comentarios) |
| `fetch [<repo>…]` | `git fetch` (todos si no decís cuál); no mueve ninguna rama |
| `update <repo> [--force]` | trae y avanza la rama si sólo está atrás (nunca mezcla ni reescribe). **No mueve un repo con archivos sin commitear** (sale `skipped` y 1), ni uno con trabajo en el reflog de los últimos 10 min (un commit, un cambio de rama: otra sesión), ni uno cuyo `git status` falla: es la guarda del botón (`updateClean`). `--force` lo avanza igual (`update`: git se niega sólo si lo que llega pisa uno de esos archivos) |
| `update --all` | el botón de recargar por consola: trae los 35 y avanza los limpios, de a 4 (el mismo `updateMany` que `POST /api/update`), y trae tus PRs abiertos. Una línea por repo (`updated` · `current` · `skipped` · `error`, con el porqué) y el total. Sale 1 sólo si alguno dio `error`: saltar uno con cambios es lo esperado |
| `base <repo> <base>` | pasa el repo a esa base y la avanza; se niega sin tocar nada si algo se perdería |
| `close <repo> <rama> [--apply]` | cierra tu PR abierto de esa rama y deja la rama; sin `--apply` sólo dice cuál. Es el círculo tachado |
| `delete <repo> <rama> [--apply]` | una rama tuya, esté o no en main: dice qué borraría (la local, la de GitHub, su PR) y si tiene algo que main no; `--apply` la borra con respaldo. Es la caneca de la barra derecha |
| `notes [list]` · `notes show <nombre>` · `notes write <nombre> [--file f]` · `notes mv <nombre> <nuevo>` · `notes rm <nombre>` | las notas del editor (`repos/.data/notes`): `write` crea o pisa con `--file` o lo que llegue por stdin (sin versión: un agente que escribe pisa; la pestaña abierta lo toma si no tenías cambios, o pregunta); `rm` la manda a `.trash/` |
| `terms` · `terms stop [--apply]` | el anfitrión de las consolas: su pid, desde cuándo, y cada shell (dónde arrancó, si está viva y si una ventana la mira). `stop --apply` lo apaga y cierra TODAS las consolas de Code (para que tome un cambio de `term.go` o `term_host.go`); sin `--apply` dice cuántas cerraría. `REPOS_TERM_SOCK` apunta a otro socket |
| `prune [<repo>…] [--apply]` | tus ramas cuyo contenido ya está en main: la local, la de GitHub y su PR abierto. Sin `--apply` sólo lista; con `--apply` las borra (antes, `fetch`) |

`<repo>` es el nombre de la carpeta o su ruta. `--json` en todos (también el error: `{"error","fix"}`). Sale 0 bien ·
1 falló o no se movió (`update`, `base`: el porqué, en `repos guide <repo>`) · 2 uso · 3 no existe. Lo que imprime va
en inglés; los datos (el porqué de `update`), como están. Los PRs, de la misma caché que el servidor: si los abiertos
tienen más de 5 min los trae (~1 s). `list` (y `prune` sin repo) escanea los 35 repos: ~1,6 s. Los que piden uno
(`show`, `changes`, `diff`, `guide`, `update`, `base`, `close`, `delete`, `fetch <repo>`) resuelven la carpeta primero
y escanean sólo esa: `show legacy-backend` pasó de 1,57 s (8 s de CPU) a 0,6 s el 2026-12-12. Las pruebas:
`server/cli_test.go` y `server/update_test.go`, con repos de mentira (`REPOS_ROOT`) y sin GitHub.

### Limpiar lo que ya está en main: `prune` (`server/prune.go`)

Miguel (2026-12-10): «todas las ramas mías que ya estén en main, que no hagan falta ni en PRs ni en local». qa, lab y
develop son ambientes en paralelo: lo que cuenta es **main**.

- **Por contenido, no por hash**: lo que la rama cambió desde que salió de su base (la de menos commits propios) se
  aplica sobre `origin/main` con `git merge-tree`; si main queda igual, ya lo tiene (squash, rebase, cherry-pick). Lo
  que qa o lab tienen y main no, no cuenta. Si es ancestro de main, por hash. ~20 ms por rama; los 35 repos, ~35 s.
- **Sólo lo tuyo**: todos sus commits propios con tu firma (`me` en `bases.json`), o el PR es tuyo. En GitHub se
  miran sólo las ramas cuyo último commit es tuyo (de ~1300 en legacy-backend).
- **No toca**: una rama cuya local tiene algo que main no (tampoco su rama de GitHub ni su PR), una en la que está el
  repo o una copia (worktree: sale «kept»), las bases, ni ramas de GitHub fuera de Creditop-SAS.
- **Se recupera**: antes de borrar guarda la lista en `~/.cache/my-tools/repos-prune/<fecha>.json` y deja
  `refs/prune-backup/<rama>` (y `refs/prune-backup/origin/<rama>`) en el repo, para que git no tire esos commits:
  `git branch <rama> refs/prune-backup/<rama>`, o `git push origin refs/prune-backup/origin/<rama>:refs/heads/<rama>`.
- Borra en GitHub con `gh api -X DELETE …/git/refs/heads/<rama>` y cierra el PR con `gh pr close` (la llave SSH de
  esta Mac no ve los repos de la org).
- Medido el 2026-12-10, la primera vez: 519 ramas tuyas ya estaban en main (494 por hash, 25 por contenido), 37
  locales y 516 en GitHub, sobre todo en playground (273); ningún PR abierto entero en main; 31 quedaron por estar en
  uso. La prueba: `server/prune_test.go` (squash, merge, rama de qa, pendiente, local adelantada, de otro, en uso).

⚠ `update` y `base` mueven los archivos del working tree: si otra sesión de Claude trabaja en ese repo, lo ve cambiar.
La guarda de `update` (y del botón) mira lo sin commitear **y el reflog de HEAD** (2026-12-12): un commit, un cambio de
rama, un rebase o un reset de los últimos 10 min (`recentWindow` en `server/git.go`) lo da por en uso y no lo mueve
(sale `skipped`, «puede ser otra sesión»); el avance del propio botón (un merge) no cuenta, así que apretarlo dos veces
no frena la segunda. `base` no tiene esa guarda: antes de usarlo, `git -C <repo> reflog -1 --date=iso`.

## Poner al día (POST /api/update)

Trae origin y, si la rama sigue a una remota y **sólo** le faltan commits, la avanza con `git merge --ff-only @{u}`: lo
mismo que un `git pull` que no puede mezclar ni reescribir nada. Si no, no la mueve y dice por qué:

| caso | qué hace |
|---|---|
| sólo le faltan commits | avanza («Avanzó N commits») |
| la rama tiene commits propios y además le faltan | no se mueve: hay que mezclar o rebasar a mano (medido con frontend-monorepo: 1 propio, 356 atrás) |
| cambios sin commitear que chocan con lo que llega | git se niega y no se mueve; si no chocan, avanza y los conserva |
| commit suelto o rama que nunca se subió | sólo trae |

`blocked` se calcula sin intentar nada: los archivos cambiados (`git status`) contra los que cambian en lo que falta
traer (`git diff --name-only HEAD @{u}`). Si no se cruzan, es `behind` y el avance los conserva.

⚠ Avanzar la rama mueve los archivos del working tree: si otra sesión de Claude está trabajando en ese repo, lo ve
cambiar. Por eso el botón de recargar, que pone al día todos, no mueve un repo con archivos sin commitear: sólo lo trae.
Lo mismo `bin/repos update` desde el 2026-12-12 (`--all` y uno solo); la tabla de arriba es la de `--force` y la de
`POST /api/update` con `path` (la interfaz ya no lo pide: su único botón manda todos).

## Lo que hay que saber antes de tocarla

- **Leer el estado no sale a la red ni toma candados**: `git status --porcelain=v2 --branch` con
  `GIT_OPTIONAL_LOCKS=0` (varias sesiones de Claude trabajan en estos repos y un `index.lock` ajeno les rompe un
  commit). Por eso «atrasada» es contra lo último que se trajo: el title dice cuándo fue.
- **Traer es `git fetch --prune origin`** (el primer paso de poner al día; `bin/repos fetch` lo hace solo): no toca el working tree. ⚠ Por SSH esta Mac entra con la llave de la
  cuenta personal, que no ve los repos de la org («Repository not found», medido con vtex): si falla, reintenta por
  HTTPS con la sesión de `gh`, sólo para ese comando. ⚠ Va con la URL HTTPS directa y el dueño en minúsculas
  (`https://github.com/creditop-sas/<repo>.git`): el `~/.gitconfig` reescribe `https://github.com/Creditop-SAS/` a SSH, y
  el rodeo con `insteadOf` terminaba otra vez en SSH (medido con `GIT_TRACE`: 9 de 35 repos fallaban). Con tope de 3
  min y corte si baja de 1 KB/s.
- **La shell no vive en la pestaña ni en el servidor: vive en el anfitrión de consolas** (`server/term_host.go`; Miguel,
  2026-12-18: cada reinicio de Code —reinstalar Cockpit, `bin/cockpit restart repos`, el guardián cuando falta
  memoria— le cerraba las consolas con lo que tuvieran corriendo). Es este mismo binario corriendo como
  `repos term-host`, en su propia sesión (no cae con el grupo de `make repos`), copiado a
  `~/.cache/my-tools/repos-term-host` y escuchando un socket de unix sólo para tu usuario
  (`~/.cache/my-tools/repos-term.sock`, 0600; su log, `repos-term.log`). El servidor es un intermediario: lista, crea y
  cierra por ese socket y pasa el websocket de cada pestaña tal cual, con su cierre (el 1008 de «la tomó otra ventana»
  llega igual). Lo levanta el servidor la primera vez que se abre una consola, no al listar; se apaga solo tras 30 min
  sin ninguna. Recargar la interfaz o reiniciar el servidor reengancha la misma shell con lo último que escribió
  (512 KB). Cerrar la pestaña le manda SIGHUP a su grupo, y apagar el anfitrión, a todas. Una shell se mira desde una
  ventana a la vez: la segunda desplaza a la primera, que la recupera con un clic en la consola (no sola: dos ventanas
  reconectando solas se la pelearían). Pasó al abrir Code en Cockpit con la pestaña del navegador de una sesión todavía
  abierta. El guardián de Cockpit no lo apaga: sólo toca servidores sueltos que escuchan un puerto TCP.
  - ⚠ **Un cambio en `term.go` o `term_host.go` no le llega al anfitrión que ya corre**: corre el binario de cuando
    arrancó. Lo toma al apagarlo con `bin/repos terms stop --apply`, que cierra TODAS las consolas de Code (sin
    `--apply` dice cuántas). Si se cambia lo que se hablan servidor y anfitrión, se sube `termProto` y el servidor
    avisa en su log que el anfitrión es de otra versión.
- **Es una shell con tus permisos servida por HTTP**, así que la API exige Host localhost (DNS rebinding), el websocket
  rechaza otro Origin y lo que crea o cierra una shell pide la cabecera `X-Repos: 1`, que una página ajena no puede
  mandar sin preflight. Medido: sin la cabecera 403, con otro Host 403, websocket desde otro origen 403.
- Un escaneo son ~35 repos; la interfaz relee cada 30 s mientras está a la vista.
- ⚠ **`.row-actions` de la base NO sirve acá**: se esconde hasta pasar el mouse y va en capa (`position: absolute`)
  sobre una `.row`; en estas filas apilaba los íconos de todas en el mismo lugar. Las acciones son `.repo-actions`.

## Las piezas

| pieza | dónde |
|---|---|
| qué se lista; el estado (`sync`), traer y poner al día | `server/git.go` · lo del botón de recargar: `server/update_test.go` |
| la guía de cada estado, con los comandos | `server/guide.go` · su prueba: `go test ./repos/server` (arma cada estado con git de verdad en una carpeta temporal) |
| las shells (PTY, buffer, reenganche) | `server/term.go` |
| el anfitrión de consolas (que sobrevivan al servidor) y `bin/repos terms` | `server/term_host.go` · `server/cli_terms.go` · su prueba: `server/term_host_test.go` (abre una consola, reinicia el servidor y se reengancha) |
| la API y sus guardas | `server/main.go` |
| la consola (`bin/repos`) | `server/cli.go` · su prueba: `server/cli_test.go` |
| limpiar lo que ya está en main (`bin/repos prune`) | `server/prune.go` · su prueba: `server/prune_test.go` |
| de qué base salió cada rama y cuáles siguen pendientes | `server/branches.go` · su prueba: `server/branches_test.go` |
| las bases de cada repo y el cambio de base | `bases.json` · `server/base.go` · su prueba: `server/base_test.go` |
| los archivos de la Mac en el editor (CodeMirror) | `server/files.go` · su prueba: `server/files_test.go` · `src/FileEditor.vue` |
| el diff que se edita (la cabecera, el antes y el después) | `src/DiffHead.vue` · `src/FileEditor.vue` (con `original` y `content`) · `sides` en `server/changes.go` |
| los colores del código (el editor y el diff) | `src/syntax.js` (el lenguaje de cada archivo y la clase de cada pieza) · `.syn-*` y los tokens `--syn-*` en `src/style.css` |
| las notas del editor (y por consola) | `server/notes.go` · `server/cli_notes.go` · su prueba: `server/notes_test.go` · `src/NoteEditor.vue` |
| tus PRs (abiertos y cuenta), el orden y el estado de cada repo | `server/prs.go` · su prueba: `server/prs_test.go` |
| los cambios de una rama y el diff de un archivo | `server/changes.go` · su prueba: `server/changes_test.go` |
| la barra, el árbol de cambios, el diff y la consola | `src/App.vue` · `src/RepoRow.vue` · `src/BranchTree.vue` · `src/ChangesTree.vue` · `src/DiffView.vue` · `src/Terminal.vue` (la guía guardada: `src/GuideView.vue`) |
| la tarea de cada rama: Jira y el tablero (la etiqueta) y la pestaña del issue | `server/tickets.go` · su prueba: `server/tickets_test.go` · `src/TicketView.vue` |

- Reiniciar el servidor (`bin/cockpit restart repos`) ya no cierra las consolas (viven en el anfitrión), pero corta la
  interfaz unos segundos. Para probar un cambio del servidor, una copia aparte: `go build -o <scratch>/repos-test
  ./server`, `-serve 127.0.0.1:5291 -term-sock <scratch>/t.sock` (⚠ sin `-term-sock` usa las consolas de Miguel) y vite con un config que apunte el proxy ahí (en :5290). Para lo que ESCRIBE en un repo
  (cambiar de base, poner al día), con `-root` apuntando a repos de mentira clonados de un origin local.
- ⚠ **No uses `fixed` (ni otro nombre de utilidad de Tailwind) como clase propia**: `.fixed` es `position: fixed` y
  sacaba el chip de la base de la fila (pasó el 2026-12-10).
- Lo que se pega en una consola recién creada espera a que la shell se quede quieta (350 ms sin salida, tope 4 s): con un
  tiempo fijo llegaba antes del prompt de zsh.

Siguiente, cuando Miguel lo pida: volver a poner la guía paso a paso, elegir qué repos seguir u ocultar, y los repos de
GitHub que no están clonados.
