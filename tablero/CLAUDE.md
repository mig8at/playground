# tablero — protocolo (las TAREAS a realizar)

Qué es y cómo se corre: `README.md`. Acá sólo las reglas al trabajar con las tareas. Lo demás vive en
skills que se cargan cuando hacen falta:

| al tocar… | skill |
|---|---|
| la interfaz del tablero (Vue, regiones, rutas, preferencias) o su código (nombres en inglés) | **`tablero-ui`** |
| ramas y ambientes de una tarea, despliegues, Sonar, crear o mover un issue de Jira | **`tablero-delivery`** |

## Una tarea es una carpeta

`tasks/<slug>/` con su documento `task.md`, su pila `context.jsonl` y sus `artifacts/`. `data/` es lo
operativo: bitácora, pulso, cachés y las trampas del sistema. **Dónde vive cada cosa lo sabe un solo
lugar: el paquete `server/internal/layout`**; no armes `../data/<algo>` a mano en un comando.

- ⚠ **Antes de crear cualquier archivo, corré `make tasks ALL=1`.** Cada tarea es de uno de **tres niveles**
  (`nivel:` en el frontmatter; decisión de Miguel, 2026-11-13), y el nivel decide si va a Jira:

  | nivel | qué es | Jira | contenedor general · por herramienta o repo |
  |---|---|---|---|
  | `miguel` | my-tools, las herramientas PERSONALES de Miguel (`mig8at/playground` en GitHub), no de la compañía | nunca | `miguel` (#90) · `chat`, `cockpit`, `goldfish`, `harness`, `tablero`, `office`, `jarvis`, `sentinel`, `herramienta-ecommerce`, `designer`, `radar`, `keyring`, `captura` |
  | `playground` | el playground COMPARTIDO (`Creditop-SAS/playground`): de la compañía, se trabaja en local | por ahora no (las viejas con Jira lo conservan) | `playground` (#124) · `canon`, `cuadrilla`, `tracer`, `forecast` |
  | `creditop` (default) | el trabajo de Creditop | sí (lo que se evalúa puede vivir sin Jira todavía) | `incidencias` · globales por repo: `legacy-backend`, `frontend-monorepo`, `legacy-application`, y una tarea por trabajo con su Jira |

  **Una herramienta nueva trae su tarea nueva** (`clase: proyecto`, `nivel: miguel` o `playground`); el trabajo
  sobre una herramienta va en la suya, y lo que cruza varias, en el contenedor general de su nivel. Una tarea global
  de un repo lleva la historia y el desglose; lo técnico verificado sigue en `knowledge/` y se enlaza. El lint y
  `make tasks` validan el nivel: una de `miguel` con Jira es un error. En el tablero, las de `miguel` y
  `playground` van en su propia vista al final («Mis herramientas» y «Playground»); «Creditop sin Jira» (el menú ⋯) prende las demás sin Jira.
  `context`, `trazador`, `workers` y `my-tools` (antes `playground-local`) están archivadas (lo de esta última, dentro de `miguel`).
- **Dónde va una tarea** (decisión de Miguel, 2026-12-21). El orden es el árbol de carpetas del escritorio
  (`data/desk.json`), no un campo en el frontmatter. Al crear una tarea, sumá su slug a `tasks` de su carpeta:

  | lo que llega | dónde va |
  |---|---|
  | algo de una entidad | su carpeta en **Entidades** (si no existe, se crea con `parent: entidades`) |
  | cargar o activar un comercio | un frente de #153 «Carga de comercios», sin tarea nueva |
  | un comercio con trabajo que sigue llegando | su propia tarea `clase: proyecto`, en **Comercios** (la primera: #164 «Cencosud»); en la #153 queda una línea que apunta a ella. No una por comercio: sólo cuando el trabajo se repite |
  | ecommerce, o una regla de crédito que cruza entidades | **E-commerce** · **Crédito** |
  | una pieza de software · una herramienta | **Software** · **Mis herramientas** o **Playground** |
  | algo que se resuelve en horas · no se sabe todavía | #149 «Tareas cortas» · #157 «Sin definir», y se mueve cuando se aclara |

  Cada tarea tiene UNA casa; una segunda carpeta es una etiqueta y va sólo si el trabajo es también de ahí. Los tres
  cajones (`incidencias`, `hotfixes`, `sin-definir`) van sueltos. `make closeout` y el hook de `Stop` avisan (`▲`, sin
  frenar el cierre) de una tarea abierta que no está en ninguna.
- **Los contenedores son `clase: proyecto`**: sin Jira ni sección publicable. Dentro, cada frente conserva
  objetivo y condición de cierre; al terminar, lo que pasó queda en un bloque y el frente sale de los
  pendientes. No apiles una tarea nueva por cada mejora de la misma herramienta.
- **Frontmatter**: `id` · `title` · `clase?` (`tarea`|`proyecto`) · `nivel?` (`miguel`|`playground`|`creditop`) · `stage` (`evaluation`|`work`|`tasks`) ·
  `created` · `archived?` · `knowledge[]?` · `recorrido[]?` · `jira[]` · `jira_title` · `ramas?` · `chat[]?` · `correo[]?` · `jarvis[]?`. Archivar es poner `archived`,
  no mover el archivo. **`id: 0` no aparece en el tablero.**
- **`recorrido:`** dice en qué camino de la plataforma cae la tarea, con los ids del catálogo del harness
  (`harness/journeys.json`, explicado en `knowledge/origination-paths`):
  `recorrido: [advisor|self-service, riel-4, credit, +dynamic-form, formalizacion:radicacion]`. Lo que el catálogo
  no tiene se escribe con `nuevo-`/`nueva-` (`formalizacion:nueva-entrega-finandina`); sin ese prefijo, el lint lo
  toma como tipeo. `make agent` dice si la tarea **encaja**, **encaja con variación** o pide un **recorrido nuevo**,
  y qué suites lo cubren (las que declaran su `recorrido` en el JSON).
- **Renombrar o mover una tarea NO es tocarla**: «días sin tocar» y el cierre siguen las mudanzas de git.
- **JSON es una proyección, no otro archivo**: `make task-json N=<slug|id>` deriva `tablero.task.v3` del
  Markdown y la pila. No crees sidecars manuales.
- **La daily** (`internal/daily`, `cmd/daily`, 2026-11-18): lo que Miguel dice en la daily, escrito por el modelo de
  segundo plano (`lib/background`: el elegido en Cockpit; Gemini por la web de AI Studio por defecto desde el
  2026-11-24) a partir de las entradas de la bitácora de UN día, por tarea, **sin las de nivel `miguel`** ni las que
  no tienen tarea. Sólo lo registrado: lo que no se anotó no aparece. Queda en `data/daily/<día>.md` (`layout.DailyDir`, fuera de git) y se lee con `make daily` o `/api/daily`
  (hasta el 2026-12-20 salía arriba de todo en el home del tablero, que ahora es el escritorio). Agendada (`make daily-install`, LaunchAgent
  `com.creditop.my-tools.daily`, con horario de calendario) corre con `-auto` de lunes a viernes a las 7:30: toma el
  último día con registro de Creditop (el lunes, el viernes; un festivo no la deja vacía), no repite una armada DESPUÉS
  de ese día y avisa por macOS al terminar o al fallar. El día se nombra como se dice («Ayer», o «El viernes» dicha el
  lunes). Medido el 2026-11-18: la del 17 juntó 328 min de 4 tareas (sin 260 de my-tools) en ~10 s.
- `data/entries/` (bitácora), `data/pulse/` (el pulso), `data/cache/` y `data/daily/` están **fuera de git** a propósito;
  `tasks/` **sí** se versiona.

## CINCO piezas, cinco preguntas distintas

El título es lo único compartido; el resto no se repite entre piezas. Dónde va algo lo decide **quién lo
lee y qué necesita**:

| pieza | contesta | la lee |
|---|---|---|
| `title` / `jira_title` | ¿cómo se llama esto? | todos |
| **el documento** (privado) | ¿cómo se está atacando? los caminos evaluados, los descartados y por qué | vos, y un modelo que retoma |
| **la pila** (`context.jsonl`) | los HECHOS con fecha: qué pasó, qué se midió, qué se decidió | quien vuelve semanas después |
| **avances** (`data/entries/`) | ¿en qué se fue el tiempo? | vos, y el worklog de Jira |
| **`## Tarea (publicable)`** | qué problema resuelve (producto) y cómo se prueba (QA) | el equipo, vía Jira |

**El conocimiento técnico reutilizable** va a `knowledge/` con fuentes revisadas; las decisiones y
mediciones de esta tarea van a su pila. Una trampa reproducible del sistema va a `../knowledge/traps/traps.md`.
El conocimiento de negocio/producto sin comprobación local sale de Confluence o la documentación del equipo,
citando la fuente y el límite. **Una tarea no cita canon** (decisión de Miguel, 2026-11-18): canon no es de
my-tools; lo que una tarea necesita saber se cita de `knowledge/` o del código. El lint rechaza un `canon:` en
el frontmatter y la pila un enlace `canon:`, y los dos dicen qué poner.

### El documento

La forma está en `TASK-TEMPLATE.md` (en la raíz de `tablero/`, NO en `data/`: ahí todo `.md` se lee como
tarea). Copiala para una tarea nueva. El orden es el que necesita quien llega sin contexto:

    Pendientes                                 ← casillas concretas, lo abierto y lo cerrado
    Objetivo · Dónde se toca · Cómo se ataca
    Lo que se evaluó y NO se eligió            ← evita re-proponer lo que ya falló
    Lo que NO entra · Cómo se comprueba        ← la RECETA, que se mantiene
    Referencias
    ## Tarea (publicable)                      ← de acá abajo, lo único que sale a Jira

- **El documento no lleva historia**: ni `## Registro`, ni `## Bitácora`, ni anotaciones fechadas
  (`> **MEDICIÓN · fecha** — …`), ni «próximo paso». Lo que pasó va a la pila; el lint frena lo nuevo y
  dice adónde va. El documento se **reescribe** cuando cambia lo vigente: objetivo, plan, pendientes.
- **Lo que se evaluó y se descartó va aunque no se haya elegido**: es lo que evita re-discutirlo.
- **Pendientes**: una lista canónica bajo `## Pendientes`. Cada casilla empieza con una acción y dice cómo
  se sabe que terminó; una dependencia agrega `Depende de: <quién> — <qué>`. Marcá sólo lo verificado.
- **Tener fecha no condena a una sección**: «Cómo se prueba (verificado el …)» es material vigente. El
  test es el de arriba. `make anatomy` mide el peso de cada documento y señala secciones con fecha que
  parecen historia; no mueve nada. El lint, a propósito, no avisa por tamaño.
- **Las tareas ya publicadas NO se migran** (decisión de Miguel, 2026-08-20).

### La publicable: dos mitades, y la plantilla ya existe

    ## En una línea · ## Por qué · ## Qué cambia · ## Alcance          ── producto
    ## Dónde probar · ## Cómo validar · ## Cambios en datos
    ## Criterios de aceptación · ## Dependencias / contraparte        ── QA

**No es un resumen del documento**: es otro público. El documento dice cómo se resuelve; la publicable,
qué se logra y cómo se verifica. «Dónde probar» nombra **el ambiente concreto** (dev, qa y staging se ven
iguales porque comparten la base). Basta la mitad de QA para una tarea chica. Los proyectos no llevan
publicable. ⚠ Al medirla, **va del marcador hasta el FINAL del archivo**: sus subtítulos son `##`, del
mismo nivel que el marcador.

**La frontera del guard está DENTRO del archivo.** Sólo salen a Jira `jira_title` y la publicable, y pasan
el guard (`connectors/guard`), que rechaza F-xx, repos, rutas con extensión, `playground` y el
vocabulario de las herramientas (`make <target>`, `E2E_TARGET`, `trazador`, `localhost`…). **Se comparte
QUÉ se hizo, no CON QUÉ**: *«se recorrió el flujo de punta a punta con un cliente de prueba»*, nunca el
comando. `make task-guard F=<archivo>` lo prueba antes de escribir (sale 1 si no pasa). El guard no es
la regla de qué escribir, sólo de qué no filtrar: un texto lleno de SQL y clases de Laravel lo pasa.

**Editar el archivo no publica nada**, y **nada se publica sin que Miguel lo vea antes**. La pestaña Jira
muestra lo recibido de Jira, no el borrador.

### La pila de bloques

Cada bloque es un hecho con fecha: un **título** de una línea —la conclusión, no la actividad: «la regla sí
excluye», no «revisé la regla»— y una **descripción** en prosa que nombra lo que la sostiene. Una
decisión o un riesgo arrancan diciendo qué son («**Decisión.** …»). **No hay «siguiente paso»**: si se
decide uno, entra como bloque o como pendiente. Una pregunta a alguien es además un pendiente con
`Depende de:`.

| Qué se nombra | Cómo se escribe | Qué comprueba el validador |
|---|---|---|
| un tema del conocimiento local | `[texto](knowledge:tema#ancla)`; sin `#ancla`, el tema entero | que exista en `knowledge/` el tema, y la sección si trae ancla |
| un archivo | `[texto](repo:<repo>/<ruta>#L12)`, nunca una ruta local | que el repo se pueda citar y la ruta exista; **lo fija al commit** |
| un PR · un issue | `[#1140](pr:legacy-backend#1140)` · `[CORE-431](jira:CORE-431)` | que el repo se pueda citar |
| otro bloque | `[el de ayer](bloque:<id>)`: así se corrige uno sin editarlo | que esté en la pila |
| una pantalla del diseño | `[Completa tu solicitud](visor:<clave>/<nodo>@<huella>)`, como lo da el visor | la forma (`make visor-links` dice si cambió) |
| una corrida de Jarvis | `[Ver el Dev Dashboard](jarvis:2026-11-13_12-40-53)`: el id de la corrida (las nuevas terminan en la sesión, `_s1`); se abre como video en su interfaz | la forma (las corridas viven fuera de git: no se comprueba que existan) |
| una página | `[texto](https://…)` | nada |
| una prueba | ` ```harness ` con el comando (los bloques viejos traen ` ```trazador `), y debajo `Resultado: …` | que el comando diga su `TARGET=` |
| una consulta | ` ```sql prod ` con el `SELECT`, y debajo `Resultado: …` | ambiente presente y sólo lectura |
| otro comando | ` ```sh `, y debajo `Resultado: …` | que lleve su resultado |

⚠ **Va el COMANDO, no la conclusión**, y el validador lo exige: sin comando y resultado, un número no se
puede volver a tomar ni desmentir. Rechaza además rutas locales, archivos sin repo, SQL que escribe, HTML
y títulos de más de una línea. **Un archivo suelto que está en `main` de UN solo repo citable se enlaza
solo** (con aviso); si está en varios o en ninguno, el error dice dónde está. Dentro de un comando
(`` `cat x.php` ``) no se toca. Los repos citables salen de `tools/repos.json`, más `my-tools` y
`playground-equipo`. El material que no es un comando va en ` ```json ` o ` ```text `.

Se escribe en un Markdown (`# título` y la descripción) y se agrega con `make task-block N=<id|slug>
FILE=<bloque.md>` (`DRY=1` previsualiza; `FILE=-` lee stdin). **Las herramientas lo hacen solas
con `BLOCK=<id|slug>`**: `harness-case` · `-listing` · `-walk-wizard` · `-suite`, `tablero-db` y
`bin/pg sql --block`. `MD=1` da la anotación para un documento que no es una tarea. Se lee
con `make task-context N=…` o `make resume`. El contrato de la línea: `docs/task-context.schema.json`.

**Un agente escribe y lee sin archivos ni make** con `bin/pg`: `bin/pg task block --task … --title … --body …`
(`--dry` valida sin escribir), `bin/pg worklog add` (con `--span`, `--pulse` o `--min` y `--source`),
`bin/pg task stack` y `bin/pg tasks`. Corren el mismo código del tablero: misma validación y mismas guardas.

⚠ **El server valida la pila también al LEERLA, con su propio código**: después de agregar un tipo de
enlace, reiniciá el tablero, o la pila entera de esa tarea se ve vacía.

**Un hallazgo** (lo que le pasó a ESTA tarea) es un bloque y muere con ella; **una trampa** (`F-xx`, lo que
le pasa al sistema) vive en `knowledge/traps/traps.md` y se entra por su síntoma. `make traps` las valida.

### Avances y artifacts

- **Avances** (`data/entries/`): una entrada por tramo de trabajo, append-only, en la forma **acción
  realizada → resultado → validación**. Se escriben con `make worklog-add TASK=<id>` y una fuente de
  tiempo. La pila cuenta qué pasó; los avances, cuánto llevó.
- **Artifacts** (`tasks/<slug>/artifacts/`): prototipos, consultas, notas. Se abren en la pestaña Artifacts del
  tablero, al lado de la tarea (`bin/cockpit open tablero '#/tareas/<slug>?vista=artifacts'` se la muestra a Miguel). Un prototipo es **un HTML
  sin build**, **con la fecha visible adentro**, y **no gradúa a knowledge**: describe lo
  propuesto y muere con la tarea.
- **Todo `.md` que se crea en `artifacts/` empieza con su ENCABEZADO** (decisión de Miguel, 2026-12-21), para que la
  tarjeta del escritorio diga de qué trata sin abrirlo:

      ---
      title: Cómo se prueba la cascada de centrales con Mimic
      summary: Guía para QA: qué contesta Mimic en local y qa, y cómo dictarle una persona por cédula.
      date: 2026-12-18
      kind: guide
      ---

      # Cómo se prueba la cascada de centrales con Mimic
      …

  `title` es el nombre en palabras (no el del archivo); `summary`, **una o dos frases** que digan de qué trata y para
  qué sirve, escritas para quien no lo abrió; `date`, el día en que se escribió; `kind`, qué clase de documento es:
  `prototype` (cómo se vería algo que no existe), `presentation` (para mostrarle a otros), `guide` (paso a paso),
  `report` (lo medido, con su fuente), `map` (cómo se conectan las piezas), `tool` (una herramienta de trabajo: arma
  una URL, le dicta a un mock, lista códigos de prueba) o `record` (lo que dio una corrida, o la copia de otra
  versión). La clase sale en la etiqueta de la tarjeta; otra palabra se ignora. El encabezado no se pinta al leer el documento. **La excepción** es
  un `.md` que se pega tal cual en otro lado (la descripción de un PR, un ticket, un mensaje): ahí el encabezado se
  filtraría, así que no lo lleva. Sin encabezado, el tablero usa el primer `# ` (o la primera línea, que en un PR es su
  título) y el primer párrafo, recortado (`server/internal/desk`, `Describe`). **El hook `doc-header` lo frena**: un `.md`
  nuevo en `artifacts/` sin el encabezado completo (las cuatro claves, la fecha como AAAA-MM-DD y una de las cinco
  clases) no se escribe, ni por Write ni por un heredoc. No toca los viejos sin encabezado; un `.md` que se pega en
  otro lado lo dice en su NOMBRE (`pr-…`, `ticket-…`, `mensaje-…`, `correo-…`, `reply-…`) y queda afuera.
- **El escritorio muestra sólo los HTML de los artifacts** (decisión de Miguel, 2026-12-21): son lo que se arma para
  MIRAR o mostrar —presentaciones, prototipos, mapas, reportes visuales—, y sin las clases `tool` ni `record`. Los `.md`
  son la libreta de la tarea y se ven en su pestaña Artifacts. Lo que de un `.md` vale la pena mostrar se pasa a una
  presentación HTML (el `.md` queda como fuente); lo que es conocimiento técnico del sistema va a `knowledge/`, con su
  método.
- **Un HTML nuevo arranca de la plantilla `tools/ui/document-template.html`** (decisión de Miguel, 2026-12-21): el
  MISMO encabezado, en un comentario justo después de `<!DOCTYPE html>`, y la estructura estándar —la cabecera con
  clase, título, resumen y fecha (`header.doc-head`), secciones, cifras, barras, tarjetas, tabla, apartes, pasos— con
  el tema de Cockpit. No trae estilos propios para eso: enlaza `theme.css`, `document.css` y `document.js`, que sirve
  el tablero en `http://localhost:8787/ui/` desde `tools/ui`, y el tablero le pasa el tema claro u oscuro y la paleta
  que esté usando. Lo que el documento necesita y la plantilla no tiene va en un `<style>` suyo, con los tokens del
  tema (`var(--primary)`, `var(--border)`…), nunca con colores sueltos. Abierto sin el tablero corriendo se ve sin
  estilos. Los HTML viejos se pasaron el 2026-12-21: todos con encabezado, y los documentos para leer al tema; los
  prototipos y lo que se manda afuera (una guía para una tienda) conservan su estilo.
- **Su FORMA la elige el archivo** (decisión de Miguel, 2026-12-21) con `<html data-format="…">` y `formats.css`:
  documento (sin el atributo, se lee bajando), presentación (`deck`, una lámina por pantalla que llena el editor),
  tablero de cifras (`dashboard`) o banco de pruebas (`playground`, lo interactivo). Las piezas y las clases:
  `tools/ui/CLAUDE.md` §«Los documentos HTML también van con el tema»; una muestra de cada uno en
  `tasks/tablero/artifacts/formato-*.html`. Para gráficas, diagramas y mapas hay cuatro librerías en el repo (ECharts,
  Mermaid, D3 y Leaflet) que se pintan con el tema: `tools/ui/CLAUDE.md` §«Las librerías». Y sus cifras pueden ser
  **datos vivos**: consultas de sólo lectura en un `<nombre>.data.json` al lado, que el tablero vuelve a correr cuando
  vencen y muestra con la fecha de la medición (`bin/pg live-data`; `tools/ui/CLAUDE.md` §«Los datos vivos»).
- **`ramas:`** en el frontmatter declara sólo los PATRONES; dónde vive cada rama lo mide `make
  task-branches N=<id|slug>` (segundos; sin `N`, todas) o `bin/pg task branches` (skill `tablero-delivery`). Si el trabajo no tiene rama propia, no inventes un patrón.
  Un patrón es una subcadena del nombre de la rama en TODOS los repos; con `repo:subcadena`
  (`vtex:payment-link`) busca sólo en ese repo, y un worktree cuenta como su repo original.

## AL CERRAR UNA SESIÓN: tres cosas

1. **Un bloque del día** con `make task-block`, en la tarea con `id`: el título con la conclusión y la
   descripción con lo que la sostiene. Lo descartado entra como bloque con su motivo.
2. **`ramas:`** apenas exista la primera rama, y volvé a medir con `make task-branches`.
3. **La bitácora con `make worklog-add`**, con los minutos de UNA fuente que queda escrita en la nota
   (un lapso que se pisa con otra entrada del mismo día, de cualquier tarea o sesión, se rechaza: es tiempo contado dos veces):
   `SPAN=HH:MM-HH:MM`, `PULSE=HH:MM` o `MIN=N SOURCE='…'`. ⚠ **Los minutos se MIDEN, no se estiman**:
   suben a Jira. Si el pulso no tiene datos, decí de dónde salió el número.

**`make closeout TASK=N` lo propone** (o `bin/pg closeout --task N`): el lapso
desde donde terminó la última bitácora del día, los commits de la tarea en ese lapso (en my-tools,
los que empiezan con su slug o nombran `tarea N`; en los repos, los de sus `ramas:` sin lo que ya está en
la base) y los dos comandos listos. También las **corridas de Jarvis** que empezaron en el lapso (meta, resultado, si quedó
flujo), ya escritas en el cuerpo del bloque como `jarvis:<id>`, y **el correo de la tarea** (`correo:`): lo que llegó de
esos remitentes y lo que respondiste en el lapso, con el enlace a Gmail. Jarvis no sabe de tareas ni escribe en el tablero
(decisión de Miguel, 2026-11-13): el cierre las lee. Si la tarea tiene `jarvis:`, quedan sólo las de sus proyectos y
las vinculadas (Jarvis dice de qué proyecto es cada corrida); sin eso, o con Jarvis apagado, son todas las del lapso y
quien escribe el bloque saca las ajenas. No escribe nada: el título del bloque es la conclusión y la pone quien
trabajó.

**`make closeout` lo chequea** (sale 1 si a una tarea tocada le falta una pieza) y el hook de `Stop`
(`closeout`) lo corre solo, una vez por sesión, sobre las tareas que ESA sesión escribió. Si te frena en el
medio del trabajo, decilo en una línea y seguí.

- **Pendientes que quedaron atrás de un merge**: `make closeout` cruza los pendientes abiertos de todas las
  tareas con el estado de los PRs que citan con su repo (`pr:alias#N`, `repo#N` o la URL) y avisa con `▲` los
  que ya están mergeados o cerrados. No frena: un pendiente puede nombrar un PR como contexto. Si el pendiente
  ya lo reconoce («(mergeado)», «ya está en `main`») no avisa. El hook de `Stop` no lo corre (`-no-prs`: no va
  a la red). Al ver uno, reescribí el pendiente con lo que de verdad falta.
- **Cambiar sólo el frontmatter no es trabajar en la tarea**: el cierre no reclama nada.
- **Un barrido tampoco**: el commit lo declara con un trailer, y el cierre no le pide bloque ni bitácora
  (se declara, no se deduce):

      git commit -m "tablero: la ruta a las trampas cambia de carpeta" \
                 -m "Sin-avance: sólo se reapuntó la ruta a las trampas del sistema"

- Si la tarea declara `ramas:` y no hay un solo comando reconocible en ella, el cierre avisa `▲ tocó
  código y no dice con QUÉ se comprobó`. Avisa, no frena.
- **El tablero pinta el documento de un issue sólo si una tarea lo nombra en `jira:`.** `make closeout`
  cruza mis issues de los últimos 30 días (asignados a mí y actualizados; `JIRA_CLOSEOUT_JQL` cambia la consulta) con esos `jira:`, porque el board no tiene sprints desde el 2026-10-23: un issue que una tarea nombra (documento o
  pila) sin tenerlo en `jira:` es `✗` y sale 1; uno que ninguna nombra es `▲`. Cuando se crea el issue
  después que la tarea, sumá la clave a su `jira:` (una tarea puede tener varias). El hook de `Stop` no
  consulta Jira (`-no-jira`).

**El pulso** (`server/cmd/pulse`, un LaunchAgent cada 5 min) anota solo cuándo se tocó código leyendo git;
no se escribe a mano. Se lee con `make pulse`. El pulso dice **cuándo**; la bitácora, **en qué**.

## Retomar una tarea

`make tasks ALL=1` → `make resume N=<id>`: pila, documento y los temas locales declarados en
`knowledge:`. Acepta `lender-listing` o `lender-listing#ancla`. Lee `knowledge/<topic>/rules.md` y sus
fuentes sin red; avisa si falta una referencia o queda fuera del presupuesto, sin cortar una regla.

`correo:` dice qué seguimientos de la herramienta Correo (`correo/`) son de la tarea (`correo: [vtex]`): `make resume` y
`make agent` lo muestran con `bin/correo latest <seguimiento>` (quién escribió último y si te toca), y `make closeout` pone
en el bloque del día los correos de esos seguimientos que llegaron o que respondiste en el lapso, con el enlace a cada
conversación en Gmail. Correo no escribe en el tablero: el cierre lee lo que guarda (`correo/.data/state.json`).

`jarvis:` dice qué de Jarvis es de la tarea (2026-12-13): un proyecto (`jarvis: [shopify]`) o una corrida vinculada (su
id). La elige la tarea, no Jarvis. Con eso la tarea tiene la pestaña **Jarvis** en el tablero: cada proyecto con su
escalera y sus corridas recientes (con su flujo), y las vinculadas arriba; «Vincular» y «Desvincular» escriben sólo esa
línea del frontmatter (`/api/jarvis`, `server/cmd/web/jarvis.go`). `make resume` la muestra y `make closeout` la usa
para quedarse con las corridas de la tarea. Una tarea sin `jarvis:` no muestra la pestaña.

`chat:` dice dónde se habla de la tarea en el chat del equipo: un grupo o personas (`chat: ['#ecommerce', duncan]`;
el `#` va entre comillas). `make resume` y `make agent` lo muestran con `bin/chat history` para el contexto; seguirlo
en vivo (`bin/chat follow … --theirs`) es sólo si Miguel lo pide.

Las citas a canon que tenían las tareas pasaron el 2026-11-18 a temas de knowledge (`knowledge:` y
`[texto](knowledge:tema)`); las que no tenían equivalente quedaron como texto.
Una pregunta sobre un caso o sobre el estado de un ambiente va al harness, a los conectores (`bin/pg`) o al tracer del equipo si es de prod.

## Cuando aparece conocimiento reutilizable

1. Verificá las afirmaciones técnicas contra el `main` local de los repos pertinentes. Para reglas que
   cruzan los monolitos, revisá ambos. Conservá el commit y los archivos que las respaldan.
2. Guardá la explicación estable en `knowledge/<topic>/rules.md` con su `sources.json`, siguiendo
   `knowledge/CLAUDE.md`. Las hipótesis y cambios sin mergear siguen en la tarea.
3. Citá en el bloque la evidencia usada y sumá a `knowledge:` los temas que sirven para retomar.
4. Compartirlo con el equipo (en canon) se hace desde el repo compartido, no desde acá: no es parte de la tarea.

## De dónde sale lo que se escribe acá

| herramienta | contesta | deja en la tarea |
|---|---|---|
| **knowledge/** | conocimiento técnico local con fuentes | `knowledge:` para retomar · evidencia en el bloque |
| el código de `main` | lo que nadie escribió | **«Dónde se toca»**: archivos con el porqué |
| [`harness/`](../harness/CLAUDE.md) | ¿funciona, corriéndolo? | **«Cómo se comprueba»**: el comando, no la conclusión |
| `tablero-db` | ¿qué dicen los datos en un ambiente? | la consulta SQL de sólo lectura, con su ambiente |
| `bin/pg` (logs · events) | ¿cómo se comportó una solicitud concreta? | la consulta y lo que dio, con su ambiente |

## El tablero por consola, sin levantar nada

    make tasks                       las abiertas, con etapa, Jira y nodos
    make tasks N=kyc-segundo         una: separa lo PÚBLICO de lo PRIVADO y chequea el guard
    make tasks STAGE=work ALL=1 JSON=1
    make task-json N=tablero         una tarea —documento y pila— en el contrato `tablero.task.v3`
    make task-guard F=<archivo>     ¿este texto puede salir a Jira? SALE 1 si no
    make sprint                       el sprint activo con puntos, del SNAPSHOT
    make worklog DAYS=7              el tiempo registrado, por día
    make task-branches                 en qué ramas vive cada tarea y hasta dónde llegó (mide git)
    make today                          la agenda: último bloque, preguntas vencidas, entrega, dormidas
    make daily [DAY=…]                  lo que decís en la daily, escrito por el modelo de segundo plano desde la bitácora,
                                        sin lo de nivel `miguel`; agendada de lunes a viernes a las 7:30 (`make daily-install`)
    make resume N=84                 retomar UNA en frío, con los temas de knowledge: (sin red)
    make closeout                       el cierre del día: a qué tarea tocada le falta qué
    make worklog-add TASK=84 …      la bitácora con minutos medidos por el comando
    make task-block N=84 FILE=…  apilar un bloque validado
    make task-context N=84           leer la pila de una tarea
    make deploys FAILURES=1             sólo lo que falló en los despliegues, con el error del log
    make jira-create JSON=t.json      crear en Jira y meter al sprint activo (skill `tablero-delivery`)
