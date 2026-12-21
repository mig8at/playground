# knowledge-flow — Knowledge, el vigía de la biblioteca

**Para qué existe:** que `knowledge/` no quede vieja sin que nadie se entere (Miguel, 2026-11-18: «que esté al pendiente
de cuando queda vieja el contexto y arranque la recontextualización como un flujo, paso a paso, como los workflows de
GitHub»). No muestra el contenido de knowledge: dice si está al día con `main` y, cuando no, la pone al día SOLA.
Vivía a mano en Wally (Porygon) y en `make knowledge-drift`; se sacó de Wally porque un flujo con pasos no es un chat.

`make knowledge-flow` (UI :5232 · API :5233) o la app **Knowledge** de Cockpit. A la izquierda las **corridas** (en
curso, en cola, las anteriores por día, cada una con su resultado); al centro la elegida, **paso a paso**, con su
estado, quién lo hace (comando o modelo), cuánto tardó y una línea de qué salió; a la derecha **la biblioteca** (cuántos
temas y fuentes están al día), **el vigía** (cada cuánto mira, la última y la próxima mirada, el modelo), **los clones de
main que no están al día** y qué está viejo o en cola. La ruta es `#/run/<n>`.

**Los clones de main sin traer** (Miguel, 2026-12-10: «que solo estemos pendientes cuando algo no esté al día»): el
grupo aparece sólo si alguno de los clones que la biblioteca cita no está al día —su último fetch falló, no tiene
`origin/main`, nunca se trajo o no se trae hace más de tres miradas— y desaparece solo cuando se trae (medido: 35 s
después de la mirada). Los que la biblioteca no cita no cuentan. Sale de `GET /api/clones` (`knowledge clones --json`,
sin red, con caché de un minuto, más los `✗` del último fetch). Es el lugar de esos clones: Muelle no los lista.

## Cómo decide

- **Mira `main` cada 30 minutos** (`lookEvery`), y al tocar «Mirar ahora»: trae los clones sólo-main (`cmd/knowledge
  fetch`) y corre `knowledge check`. Mirar no gasta modelo.
- **También mira Confluence** (2026-12-21) en cada mirada (`lookAtConfluence`, `knowledge confluence --json`): las páginas
  ya leídas (`knowledge/confluence-reviewed.json`) que cambiaron de texto y respaldan secciones. **No arranca corrida**
  (lo de Confluence es documental y las corridas leen diffs de git): **avisa una vez** por cada conjunto nuevo, guarda
  la mirada en `look.confluence` y `bin/knowledge status` la muestra («CONFLUENCE STALE»). Un corte de red no repite el
  aviso. Se cierra releyendo y anotando con `bin/pg confluence record` ([`knowledge/CLAUDE.md`](../knowledge/CLAUDE.md)
  §«Lo leído de Confluence»).
- **Si una fuente cambió, arranca una corrida** con los diez pasos (abajo). Una a la vez: lo que entra mientras corre
  **no se mezcla**; queda en cola (se ve a la izquierda y como aviso arriba de la corrida) y, al terminar bien, mira
  otra vez y arranca otra, hasta que no quede nada. Después espera.
- **Una corrida no se repite sobre los mismos cambios** (la huella de las fuentes viejas, `fingerprint`): si frenó,
  espera a que la mires o a que entre un cambio nuevo; si terminó y esas fuentes siguen viejas, también espera, porque
  repetirla sería un bucle que gasta modelo sin arreglar nada. **Una que FALLÓ sí se reintenta** (no hubo veredicto):
  sin límite si fue porque el modelo no contestaba (`modelDown`), y hasta 3 veces seguidas si fue otra cosa.
- **Sin modelo no arranca** (2026-11-19: las corridas #4, #5 y #6 fallaron en el triaje con la sesión de `playground
  login` vencida y, por la huella, esos temas quedaban viejos aunque la sesión volviera). Antes de cada corrida pregunta
  si el modelo contesta (`background.Info`, con el modelo fijado en `knowledgeModel`); si no, no gasta una corrida: espera
  («esperando al modelo» arriba de la corrida), **avisa una vez** por macOS con lo que lo arregla, y mientras haya
  fuentes viejas vuelve a mirar **cada 2 minutos** en vez de 30. Apenas el modelo vuelve (AI Studio sale de la pausa
  del cupo, o vuelven el Chrome y Jarvis), arranca sola y avisa. Lo de `playground login` era del puente de Claude, el
  modelo hasta el 2026-11-24: el cupo y la sesión de Google en el Chrome no los puede renovar Knowledge.
- **Si el modelo se cae A MITAD de una corrida, esa misma se retoma** desde el paso donde cayó apenas vuelve (`resume`,
  marcada «retomada»): no nace otra que repita los pasos 1 a 3.
- **Una sección sin decidir ya no frena la corrida entera** (2026-12-12: 14 de 20 frenos eran por una o dos secciones;
  la #75 esperaba desde el 11/12 con 22 resueltas por UNA, `admin-panel#escrituras-que-no-piden-permiso`). En «Juntar»
  (`stepFinal`), lo que quedó `sin_decidir` (o un `cambia` sin texto) se aparta y **se aplica, se verifica, se sella y
  se commitea lo decidido**; la corrida termina **`partial`** («a medias»), con `pending` en su `run.json`: las secciones
  sin decidir y las **fuentes que las alimentan, que quedan sin sellar** (viejas para `knowledge check`). La regla que
  no se rompe: una fuente que alimenta una sección que nadie decidió no se sella, aunque alimente también otras ya
  decididas. La fuente es la entrada de `sources.json` de UN tema: el mismo `routes/admin.php` citado por otro tema cuyas
  secciones se decidieron todas sí se sella. Una sección decidida que cambia se reescribe aunque sus fuentes queden sin
  sellar. Sólo frena, como antes, si no queda nada decidido que aplicar sin lo indeciso.
  - **Mientras espera, no nace otra corrida** sobre lo mismo: la huella de lo pendiente (`pending.fingerprint`) tapa
    una nueva mientras lo viejo en main sea sólo eso. Si entra un cambio en otra fuente, la corrida nueva toma también
    lo pendiente (lo vuelve a preguntar al modelo) y la a medias queda atrás (sólo se retoma la última).
  - **Cerrarla**: `bin/knowledge decide` sobre las pendientes (las ya aplicadas se rechazan) y `resume`. La pasada
    siguiente (`scope` en `run.json`) corre desde «Juntar» y sólo sobre lo pendiente: verifica, aplica y sella eso, y
    commitea aparte (`commits`, uno por pasada). Si alguna sigue sin decidir, vuelve a quedar a medias con menos.
  - **Se sella el main que se juzgó, no el de ahora**: «Armar paquetes» fija el commit de main de cada repo (`refs`) y
    aplicar sella contra ése (`drift/apply/files.json`). Una corrida retomada días después ya no sella cambios que
    nadie leyó; si main se movió entre tanto, la fuente queda vieja y la toma otra corrida. Las armadas antes (la #75)
    fijan el de cuando se retoman.
- **Una frenada se retoma a mano** (2026-11-23, la #15: `infrastructure` borró `pr-checks.yml` y `deploy-infra.yml`
  por workflows por ambiente, el paquete no traía los archivos nuevos y el modelo dejó 2 secciones «sin decidir»). Por
  consola, con `bin/knowledge` (abajo): `run <n>` dice qué la frenó y los comandos que siguen; `decide` escribe la
  decisión de una sección en `.data/runs/<n>/drift/overrides.json` y `replace` el archivo que reemplazó a uno borrado
  en `reemplazos.json`, los dos validados; `resume <n> --wait` la retoma. En la app, el botón **Retomar** del aviso
  (`POST /api/runs/{id}/resume`, con `X-Knowledge: 1`). Corre otra vez desde el paso que frenó (desde «Juntar» si frenó en la verificación, y
  si quedó a medias). Sólo la última corrida, frenada o a medias, y sin otra en curso; la atiende el loop, así que si está mirando main arranca al terminar la mirada.
- **La lista esconde lo superado** (Miguel, 2026-11-19: «que no quede ese ruido»): una corrida frenada, fallada o a medias queda
  «superada» cuando después pasó otra y ninguno de sus temas sigue viejo; «Ver todas» la muestra. No se borra del disco:
  es la pista si algo vuelve a fallar. Lo que sí pide algo (frenada o fallada con temas todavía viejos) sigue a la vista.
  La última mirada se guarda (`.data/look.json`): después de un reinicio, las superadas se esconden sin esperar a mirar.
- **Se pueden borrar** las frenadas y las falladas (Miguel, 2026-11-19: «para mantenerlo limpio»): la papelera de la
  cabecera de la corrida (el primer toque pregunta en la línea, el segundo borra) y «Borrar las superadas (N)» abajo de
  la lista (`DELETE /api/runs/{id}` · `POST /api/runs/clean`, con el encabezado `X-Knowledge: 1`). **Las que pasaron, las
  a medias y cualquiera que haya commiteado no se borran**: cada una está atada a un commit de `knowledge/`. Un número borrado no se reusa (`.data/last-run`).
- **La mirada a main se ve**: mientras trae los clones y comprueba (~5 min, sobre todo el `check` de ~1.300 fuentes),
  el sidebar y la biblioteca dicen «Mirando main» con su animación y cuánto lleva (`lookingSince`).
- **Aplica solo** (decisión de Miguel, 2026-11-18) si la verificación sale limpia, y **commitea** lo aplicado por ruta
  (`knowledge/<tema>/rules.md` y `sources.json`) con el número de corrida en el mensaje: cada cambio se puede rastrear
  o deshacer con git. Avisa por macOS al terminar (con sonido si frenó, falló o quedó a medias); tocarlo abre la corrida.
- **Sólo corre el proceso que escucha el puerto**: el de fondo y el de Cockpit no se pisan. El segundo espera callado
  con `launchagent.Listen` y toma el relevo a los 3 s de soltarse (2026-12-12; antes reintentaba cada 30 s y lo
  anotaba: 18.248 líneas de «address already in use» en `~/Library/Logs/cockpit-knowledge.log`).

## Los diez pasos (los de `tools/knowledge-drift`)

⚠ **Local primero** (Miguel, 2026-11-24): main se trae UNA vez y lo demás sale del git local; a la red sólo va lo que
git no tiene, en lote y con caché. Una mirada no puede tardar 10 minutos consultando cosa por cosa. La regla, con lo que
tardaba cada paso antes y después: [`tools/knowledge-drift/CLAUDE.md`](../tools/knowledge-drift/CLAUDE.md) §«Local
primero».

**El modelo: Claude por el puente de Bedrock** (`knowledgeModel = "claude"` en `server/model.go`), elija lo que elija
Cockpit para lo demás. Así desde el 2026-12-15 (Miguel: AI Studio agotó su cupo diario a mitad de la corrida #85 y la
dejaba esperando hasta la madrugada). Del 2026-11-24 a esa fecha fue **Gemini `gemini-4-hydrogen` por la web de AI
Studio** en el Chrome de Miguel con Jarvis: sin costo, ~1,5 min por pregunta, de a una, pero con cupo diario; volver a
él es cambiar esa constante y `make knowledge-flow-install`. **Lo que queda sin decidir lo decide Claude en una sesión**
(`bin/knowledge decide`). Si el modelo no contesta (el puente caído; con AI Studio, también su cupo o un corte de Google), la corrida queda «esperando al modelo» y el
vigía la retoma sola desde el paso donde cayó apenas vuelve, aunque haya cambiado el conjunto de fuentes viejas. Los paquetes se arman según su tamaño y el modelo: con Claude, el
triaje hasta 80 mil caracteres y 60 ítems y el código hasta 15 mil de prosa y 360 mil expandido; **con AI Studio van
grandes** para aprovechar su ventana de ~1 millón de tokens (el triaje de 53 temas en 3 preguntas de ~190 mil tokens,
el código hasta 60 mil de prosa y 1,6 millones expandido): menos preguntas son también menos cortes de Google, que
limita por cantidad. Knowledge le pasa `--big` a `drift.py`; cada pregunta reintenta hasta 5 veces una falla pasajera, y tras un corte de
Google espera su pausa. Cada veredicto de la verificación queda guardado: retomar no repite lo verificado.

| # | paso | quién | qué |
|---|---|---|---|
| 1 | Traer main | comando | `cmd/knowledge fetch` (lo hace la mirada que dispara la corrida) |
| 2 | Detectar | comando | `knowledge check`: qué fuentes cambiaron o se perdieron (2 s: un `ls-tree` por repo y commit) |
| 3 | Armar paquetes | comando | `drift.py paquete --no-fetch`: el diff neto de cada archivo (del commit revisado a main), la línea de tiempo de los PRs que entraron (de git, con su descripción en caché) y las secciones. ~16 s |
| 4 | Triaje | modelo | `prompts/triage.md`, la prosa contra el diff neto (los PRs, como contexto): `no_toca` · `contradice` · `no_se_sabe`. Lo que la deriva por símbolo ya descartó en el paso 3 no se pregunta (~23 %; sigue a la segunda mirada): [`tools/knowledge-drift/CLAUDE.md`](../tools/knowledge-drift/CLAUDE.md) §«La deriva por símbolo» |
| 5 | Leer código | modelo | `drift.py codigo` arma los paquetes; `prompts/code.md` decide `sigue` · `cambia` (con el texto nuevo) |
| 6 | Segunda mirada | modelo | `prompts/second-look.md` sobre lo que el triaje descartó, a ciegas |
| 7 | Juntar | comando | `drift.py final` (con `overrides.json`). Lo `sin_decidir` (o un `cambia` sin texto) se aparta con sus fuentes y la corrida sigue con lo decidido (termina `partial`); **frena** sólo si no queda nada decidido que aplicar |
| 8 | Verificar | modelo | una pregunta aparte por sección reescrita que aplica esta pasada: el texto de antes, el nuevo, el diff y el archivo en main. **Frena** si encuentra algo |
| 9 | Aplicar | comando | `drift.py aplicar` sobre `drift/apply/`: lo decidido y las fuentes que se sellan, contra el main juzgado. **Frena** si esos temas tienen cambios sin commitear (otra sesión) |
| 10 | Comprobar y commitear | comando | que las fuentes que selló queden al día (las pendientes quedan viejas a propósito), `make knowledge-test`, y el commit |

- **El modelo es Claude por el puente de Bedrock**, no el de segundo plano que se elige en Cockpit (`knowledgeModel =
  "claude"`, `server/model.go`; va por `lib/background` con el modelo fijado). No corre nada:
  los prompts de drift se escribieron para agentes que corren `git`, así que cada paquete le llega con el diff de cada
  archivo y el archivo como está en `main` ya adentro (`expand`, recortados a 40 y 30 mil caracteres). Una pregunta
  por paquete.
- **Por qué lo indeciso no se aplica entero**: `drift.py aplicar` sella TODAS las fuentes que recibe (commit y blob al
  día); con una sección sin decidir, marcaría al día algo que nadie verificó. Por eso Knowledge le pasa sólo lo que se
  puede sellar (`writeApplyDir`, en `server/steps.go`); un tema con una reescritura y todas sus fuentes pendientes entra
  con una fuente vacía, que no coincide con ninguna, para que drift.py lo recorra sin sellar nada.
- **Si frena o falla después de aplicar**, la corrida deshace lo aplicado (`git checkout` de esos temas: aplicar sólo
  arranca con ellos limpios). Una corrida cortada por un reinicio queda «falló» y no se retoma a mitad.

## Por consola: `bin/knowledge` (para un agente)

| comando | qué |
|---|---|
| `status` | ¿al día con main? lo viejo, lo que corre, lo que espera, y si una corrida frenada o a medias te pide algo (con el comando y, a medias, las secciones sin decidir) |
| `runs [--all]` · `run [<n>]` | las corridas; una paso a paso, con el detalle del freno, lo pendiente (secciones y fuentes sin sellar) y los comandos que siguen |
| `sections <n>` | las secciones de una corrida con su veredicto (del modelo o a mano) y su porqué: de acá salen los ids. A medias, marca `PENDING` las que se pueden decidir y `(applied)` las demás |
| `decide <n> '<tema>#<ancla>' --verdict keep\|change --why '…' [--text-file f.md] [--title '…'] [--evidence repo:ruta]` | decide una sección a mano. Rechaza una sección que no existe, una ya aplicada por una pasada a medias, un `change` sin texto o con su `## ` adentro, y una evidencia de un repo que la corrida no lee (el verificador no la recibiría) |
| `replace <n> <ruta-borrada> <ruta-nueva>` | main borró una fuente y otro archivo tomó su lugar: la nueva tiene que existir en main |
| `resume <n> [--wait]` · `look [--wait]` | retomar una frenada o una a medias (aplica y sella sólo lo pendiente) · mirar main ya. Van por la API |
| `map` · `search <consulta> [--limit 10]` · `read <tema[#ancla]>` · `check [-v]` · `touch` · `affects` · `clones` | **la biblioteca**, no el vigía: pasan a `cmd/knowledge` (2026-12-12; antes `bin/knowledge search` salía 2), compilado a `~/.cache/my-tools/knowledge-library`. Lo mismo que `make knowledge-*`, en español. `fetch` no pasa: lo hace la mirada (o `make knowledge-check FETCH=1`) |

`bin/knowledge help` muestra las dos. Las lecturas leen `.data` sin la API. `--json` en todos; con `--json` también el error sale en JSON (`{"error","fix"}`).
Sale 0 bien · 1 falló, frenó o quedó a medias · 2 uso · 3 no existe. Lo que imprime va en inglés (regla de my-tools); los datos de la
corrida, como están. Está en `server/cli.go`, en el mismo binario que el servidor (`bin/knowledge` lo compila a
`~/.cache/my-tools/knowledge`).

## Dónde queda

`knowledge-flow/.data/runs/<n>/run.json` (la corrida: pasos, estados, resumen; y `refs`, `pending`, `scope` y `commits`,
arriba) y `.../drift/` (los archivos de drift.py: paquetes, resultados del modelo, `final.json`; y `apply/`, lo que
recibió el último «Aplicar»), fuera de git. Los estados de una corrida: `running` · `passed` · `partial` · `stopped` ·
`failed`. Por consola: `make knowledge-flow ONCE=1` hace
una mirada y, si hace falta, una corrida.

## De fondo

`make knowledge-flow-install` deja la API como **LaunchAgent** (`com.creditop.my-tools.knowledge`, binario
`knowledge-flow/bin/knowledge-flow`, fuera de git): mira `main` aunque Cockpit esté cerrado. Después de cambiar el
servidor, `make knowledge-flow-install` de nuevo. `make knowledge-flow-status` · `make knowledge-flow-uninstall`. Su
salida: `~/Library/Logs/my-tools-knowledge.log`. Necesita el puente de Claude en Bedrock (el modelo; si no
contesta, espera), `gh` con sesión (los PRs del paso 3) y la VPN de dev no hace falta.

## Cómo está construido

| pieza | dónde |
|---|---|
| el vigía, la cola, la API y el LaunchAgent | `server/main.go` |
| una corrida y sus pasos, guardados; lo pendiente (`Pending`, `blocks`) | `server/run.go` |
| los pasos de comando (drift.py, aplicar, comprobar, commitear) | `server/steps.go` |
| los pasos con modelo y la verificación | `server/model.go` |
| la consola (`bin/knowledge`) | `server/cli.go` |
| las pruebas; la corrida de juguete (drift.py de verdad en una carpeta temporal, el modelo y el check de mentira) | `server/*_test.go`; `server/partial_test.go` |
| la interfaz | `src/App.vue`, con la base de `tools/ui` (`make style-sync`) |
| el estado de cada clon de main, sin red | `cmd/knowledge` (`clones`), servido por `GET /api/clones` |
