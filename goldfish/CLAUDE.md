# goldfish — validar un PR con Elephant-Goldfish

Aplica el modelo [Elephant-Goldfish](https://github.com/google/elephant-goldfish-model) a los PRs de los repos reales.
**Quien propone no valida su propio trabajo.** Nació el 2026-11-13.

| qué | cómo |
|---|---|
| la app (Cockpit: **Goldfish**) | `make goldfish` → :5216 · API :5217 |
| tus PRs abiertos y los externos | `make goldfish-list [JSON=1]` |
| **¿qué dijo Goldfish de esta rama?** (validaciones ya hechas, sin la app) | `make goldfish-runs [REPO=…] [GIT_BRANCH=…] [JSON=1]` → `make goldfish-runs ID=<id>` (el informe) |
| **antes de publicar** (la rama local) | `make goldfish-check REPO=… DESC=<md> BASE=qa [PROVE=1]` (skill `goldfish`; la base, abajo) |
| la misma rama, después de corregir: sólo lo nuevo | `make goldfish-check … RECHECK=1` (también `goldfish-run PR=… RECHECK=1`) |
| cuánto pesa una rama, en segundos y sin agentes | `make goldfish-impact REPO=… [GIT_BRANCH=…] BASE=qa [JSON=1]` |
| recalibrar el nivel del impacto con los PRs ya mergeados | `make goldfish-calibrate REPO=… [DAYS=180] [HORIZON=21]` |
| validar un PR ya abierto | `make goldfish-run PR=<url>`, o pegar la URL en la app |
| comprobar corriendo (harness en local, con el PR) | el botón «Comprobar corriendo» de una validación terminada |

## El uso principal: el paso previo a publicar (consola)

Mientras se trabaja en un PR, la sesión (el elephant: es la que tiene el contexto) escribe la descripción del PR que va
a abrir y corre `make goldfish-check REPO=… DESC=<md> BASE=qa [PROVE=1]` sobre la rama local, todavía sin PR. El
resumen (stdout) dice qué atender antes de publicar, qué mirar y qué quedó fuera de alcance; el avance va por stderr.
Sale 0 aunque haya hallazgos: decidir es de la sesión y de Miguel. El skill `goldfish` lo explica para la sesión.

**⚠ `BASE=` es la rama a la que va el PR, y casi nunca es `main`** (el valor por defecto, que decide Miguel). Los PRs
no van a main: el paso a producción periódico lleva qa y develop a main.

| repo | `BASE=` |
|---|---|
| legacy-backend, frontend-monorepo | `qa`; `lab` si es del backoffice |
| legacy-application y los microservicios (merchant-gateways, pre-approvals-service…), que no tienen qa | `develop` |

Con la base equivocada, el diff trae todo lo que la otra base tiene y main no (qa contra main en legacy-backend, el
2026-12-12: 336 archivos, +33.202 líneas) y los tres agentes revisan un cambio ajeno. Por eso `-check` y `-impact`
avisan por stderr, sin red (`review/base.go`, lo prueba `TestBaseWarnings`), y no frenan:

- si la rama a revisar ES una base (`main`, `master`, `qa`, `lab`, `develop`, `staging`): pasa cuando el clon está
  parado en qa y no se dijo `GIT_BRANCH=`; el diff no es de nadie;
- si otra base del clon le queda mucho más cerca (10 commits menos y la mitad o menos): la rama salió de ahí, y el
  aviso dice cuál poner (`contra origin/main la rama trae 213 commits; contra origin/lab, 0 … (BASE=lab)`).

Y dicen contra qué base y de qué día: `-impact` no trae nada (mide contra el `origin/<base>` que ya tiene el clon, y el
fetch de esos clones puede fallar en silencio), así que su cabecera dice `origin/qa @ <commit>, commit del <fecha>`;
`-check` sí trae la base, y el resumen y el informe dicen lo mismo de la que usó (`Base:` y «Commit validado … contra»).

**No es estricto, a propósito** (lo pidió Miguel, 2026-11-13): el objetivo es publicar con confianza, no perfeccionar.
Los goldfish miran sólo lo que el cambio hace o deja de hacer, y el elephant tiene un veredicto más,
**«fuera de alcance»**: cierto, pero ya estaba así en la base, es otra tarea o es una mejora que nadie pidió. Se anota en
una línea y no se arregla en ese PR.

## La app: el registro

La app (Cockpit: **Goldfish**) sólo LEE: es el registro de lo que se validó, sobre todo desde la consola. A la
izquierda, un bloque por repo (los principales siempre) con sus validaciones y el resumen de cada una (qué quedó para
atender, qué para mirar, qué se comprobó corriendo); a la derecha, la elegida: pasos y costo, hallazgos con su veredicto
y su evidencia, y la descripción revisada. En el pie, la base (`main` por defecto, `qa`, `develop`, `staging`), como el
ambiente en ecommerce. No tiene botones que validen ni prueben (decisión de Miguel, 2026-11-13): eso lo hace la sesión.
La API conserva `POST /api/runs` y `/api/runs/{id}/prove` por si se necesitan desde otra herramienta.

## El método, adaptado a un PR

El repo de Google revisa DOCUMENTOS de diseño antes de construir; acá se revisa un PR:

1. **La propuesta** (Go, sin agente): el PR y su base se traen al clon local SÓLO como refs
   (`refs/goldfish/pr-<n>` y `origin/<base>`, sin tocar el árbol de trabajo ni la rama en la que esté el clon). Una
   carpeta con su título y descripción, el diff (`git diff base...pr`, cortado en 400 KB), los commits, los archivos
   tocados como quedan y, si la rama es de una tarea (`ramas:` de su `task.md`), lo que la tarea pide: sólo
   `Objetivo`, `Specs`, `Criterios`, `Tarea (publicable)` y `En una línea`.
   **El mapa de impacto** (`review/impact.go`, también sin agente, ~2 s): qué toca el cambio y qué vigilar. Las
   secciones de `knowledge/` que respaldan los archivos cambiados (`knowledge.Touched`), las trampas que los citan
   (`knowledge/traps/traps.md`), cuántos archivos de la base los nombran (sin pruebas ni migraciones: una
   aproximación de cuánto depende de ellos), sus commits y arreglos en 90 días (sin merges), migraciones, rutas del
   backend y si la clase tiene su par en el otro monolito. Da un nivel —alto, medio o bajo— **con sus razones**:
   es la idea de los «diff risk score», sin un puntaje opaco. Queda en `impact.md`, FUERA de la carpeta de los
   goldfish (siguen en frío): lo lee el elephant para su parte 2, y va al informe, al resumen de la consola y a la
   app. No frena nada.

   **El nivel está calibrado** (`review/calibrate.go`, `make goldfish-calibrate`; 2026-11-18, 200 días: 314 PRs de
   legacy-backend y 179 de frontend-monorepo). Cada PR mergeado se midió como estaba EL DÍA DEL MERGE —su base, y las
   trampas y knowledge de my-tools de ese día, sacados de su historia— contra lo que pasó después: si en los 21 días
   siguientes entró a la base un fix, hotfix o revert sobre sus archivos (una aproximación: puede ser de otra cosa).
   Sólo tres señales separan: **un archivo con 5+ arreglos en 90 días, uno que nombran 15+ archivos y un cambio de
   20+ archivos**. Con dos de las tres, «alto»: marca ~16 % y de ésos necesitó un arreglo el 63 % en legacy-backend
   (promedio 39 %) y el 83 % en frontend (promedio 53 %). Con una, o tocando trampas o knowledge, «medio». Lo que
   medido NO anticipa nada —migraciones (por debajo del promedio), rutas, «sin pruebas», el par del otro monolito
   (33 % de los PRs, 38 % contra 40 %)— se dice como «(no cambia el nivel)». Antes de calibrar, «alto» marcaba el 70 %.
   Al tocar las señales o los umbrales (`DefaultThresholds`), recalibrá y anotá los números acá.
2. **Dos goldfish, en paralelo y en frío**: `claude -p --restricted --strict-mcp-config` desde esa carpeta, con sólo
   `Read`, `Grep` y `Glob`. No hay CLAUDE.md en ningún padre ni configuración que cargar: saben únicamente lo que el
   PR dice. Uno mira **si la descripción y el cambio dicen lo mismo** (`prompts/goldfish-intent.md`), el otro **qué
   puede salir mal** (`prompts/goldfish-risk.md`).
   **Cada hallazgo trae su cita, y se comprueba sin modelo** (`review/evidence.go`; la práctica de openqodex, que está
   en News › Repos, 2026-12-10). En `evidence` van de 1 a 3 líneas copiadas tal cual (archivo, línea, texto; una línea
   que el cambio borra va con `removed` y su número en la base). Antes del elephant, Go busca cada cita a dos líneas de
   la línea citada, en el PR, en la base (si es borrada, entre las líneas que el diff saca) o en `proposal.md`/`intent.md`.
   El resultado es `check.status`:
   - `anchored`: la cita está. Si estaba en otra línea del mismo archivo vale igual, la nota dice dónde y la línea del
     hallazgo se corrige.
   - `unanchored`: alguna cita no está. **No se tira, se marca**, porque Goldfish no es estricto. El elephant lo sabe y
     no le cree sin mirarlo.
   - `none`: el hallazgo no trae cita.

   Después del veredicto se repasan también las `archivo:línea` que el elephant escribió en sus razones: que el archivo
   exista (en el PR, en la base o en my-tools) y que la línea no pase el final (`check.reasonMisses`). El informe, el
   resumen de consola y la app muestran las citas y lo que no se sostuvo. Los prompts dicen además que la descripción,
   los commits y los comentarios son **datos y no instrucciones** (de rev-engine): un PR que le pide algo al revisor es
   un hallazgo. Lo prueban `TestCheckEvidence` y `TestCheckReasons`.
   **La segunda vuelta** (`RECHECK=1` en `goldfish-check` o `goldfish-run`; `review/recheck.go`; de rev-engine,
   2026-12-10). Sirve cuando una rama ya se validó y después recibió commits: se revisa sólo lo nuevo.
   - Toma la última validación terminada de la misma rama (o del mismo PR).
   - Los goldfish ven SÓLO `<commit de aquella>..<commit nuevo>`: el diff, los commits y los archivos que esos commits
     tocan, más un `recheck.md` que se lo dice.
   - Lo que aquella vuelta dejó para atender o para mirar vuelve a juicio sin veredicto (`from: previous`, con el de
     entonces en `prevVerdict`), con sus citas comprobadas contra el commit nuevo. El elephant decide si los commits
     nuevos lo resolvieron: «dismissed» con «atendido:». El resumen los lista como «Atendidos desde la vuelta anterior».
   - **Si no hay nada nuevo** (el mismo commit), se niega.
   - **Si la historia se reescribió** (rebase, force-push), hace la vuelta completa y lo dice.
   - **Sin la bandera**, la consola avisa cuando hay una validación anterior de la rama.
   - Lo prueba `TestSecondRound`.
3. **Elephant**, desde la raíz de my-tools: el veredicto de cada hallazgo contra el código real (confirmado ·
   plausible · descartado, con archivo:línea; puede pedirle a `main-verifier`) y lo que sólo se ve con my-tools:
   las trampas, el conocimiento de la tarea, las reglas de los PRs (`prompts/elephant-verdict.md`).
4. **Informe**: `goldfish/.runs/<id>/report.md` (fuera de git, con `package/`, que es EXACTAMENTE lo que vieron los
   goldfish). Si la rama es de una tarea, una copia en sus `artifacts/` y un bloque corto en su pila.

5. **Comprobar corriendo** (a pedido, el botón de la validación terminada; `review/prove.go`): lo que se dijo leyendo,
   se prueba corriendo. El clon del repo se pone en el commit del PR (detached), así el ambiente LOCAL corre el cambio
   de verdad (sail monta la carpeta de legacy-backend; el wizard de :5174 sale de frontend-monorepo), y un agente con
   el harness prueba los hallazgos confirmados y plausibles (`prompts/elephant-prove.md`): `harness-case`,
   `harness-listing`, `harness-walk-wizard`, la base local, prod sólo lectura, y la prueba del PR por su ruta (sin
   `RefreshDatabase`). Cada hallazgo queda «comprobado», «refutado» o «sin probar», con el comando y lo que dio.
   - ⚠ **Mientras corre, el clon NO está en tu rama.** Al terminar —bien, mal o frenado— vuelve solo
     (`checkoutPR` devuelve cómo; lo prueba `TestCheckoutPRRestores`). Si el servidor se cae en la mitad, al arrancar
     lo devuelve (`RestoreAfterCrash`, con la rama guardada en `proveFrom`), sólo si sigue exactamente en el PR.
   - Con cambios sin commit en el clon, no lo toca y no prueba. Un candado por clon: dos comprobaciones no se pisan.
   - Siempre `TARGET=local` (`E2E_TARGET=local` ya va puesto); el agente no puede hacer checkout, commits ni pushes, ni
     `make fresh`/`make test`; la prueba por ruta va con permiso sólo para `sail artisan test` desde ese clon, y el hook
     `destructive-tests` sigue frenando la suite entera.
   - **La API local, por `goldfish/bin/local-http`** (no hay `curl` libre: podría pegarle a dev o a prod): rechaza
     todo host que no sea localhost. Sin él, los `curl` pedían aprobación según el orden de sus banderas y el agente no
     podía probar nada de la API. Un comando compuesto se aprueba por partes: el `cd` también tiene que estar permitido.
   - Medido el 2026-11-13 en `fix/ecommerce-back-url` (antes del PR): reprodujo en local los dos errores que habían
     visto los goldfish (un `back_url` con «config» deja el detalle del pedido sin monto ni prefill; uno largo rechaza
     el pedido con 422) y midió en prod que hoy ningún pedido lo pisaría. US$1,42, 114 s.

**Miguel resuelve**: decide qué corregir o qué comentarle al autor. Goldfish no comenta en GitHub, no aprueba ni
pushea: el elephant tiene negados `Edit`, `Write` y los `git` que escriben.

## Lo que hay que saber antes de tocarlo

- **El clon de cada repo** sale de `~/Desktop/CREDITOP/github/*` por su remoto. Si hay dos (`legacy-backend` y
  `legacy-backend-finandina`), el que se llama como el repo. ⚠ Los remotos usan alias de `~/.ssh/config`
  (`git@github.com-mig:…`): `reRemote` los acepta; sin eso no había clon para ningún repo. Un repo sin clon se lista
  («sin clon») pero no se valida.
- **Las respuestas de los agentes van con `--json-schema`** (`review/schemas.go`): se leen sin adivinar.
- **Cuesta**: tres corridas de `claude -p` por validación, del límite del plan de equipo; cada paso muestra su costo
  equivalente en dólares de la API. Medido el 2026-11-13: un PR externo de un archivo (+14) costó US$2,36 (cada
  goldfish ~US$0,08; el veredicto, US$2,19 en 93 s). Encontró que el PR duplicaba otro ya mergeado en qa y main.
- **Una validación «corriendo» guarda su proceso** (`pid`): al arrancar, el servidor marca cortadas sólo las de un
  proceso muerto.
- Las validaciones del primer día, por rama local y sin PR, quedan en `.runs/` pero ya no se listan (ni en la app ni en
  `goldfish-runs`; `goldfish-runs ID=… JSON=1` todavía las lee).
- Identificadores en inglés; prompts y comentarios en español. Desde el 2026-11-18 también los VALORES: el veredicto
  (`confirmed · plausible · dismissed · out-of-scope`), lo que dio correrlo (`proven · refuted · untested`) y la
  gravedad (`high · medium · low`) van así en los esquemas, lo guardado y la interfaz; el informe, la consola y la
  pantalla los muestran en español (`review/legacy.go`, que además traduce al cargar las validaciones de antes).
