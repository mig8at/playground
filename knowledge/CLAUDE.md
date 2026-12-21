# Contrato del conocimiento local

Guardá sólo explicaciones reutilizables que ahorren investigar y tengan un alcance claro. Cada tema
usa un nombre en inglés con minúsculas y guiones, `rules.md` y `sources.json`. Prosa en español.
No reconstruyas el antiguo servicio context/ ni importes el corpus productivo completo.

## El índice: `CREDITOP.md`

[`../CREDITOP.md`](../CREDITOP.md) ordena los temas por paso del recorrido de una solicitud y por entidad, con el
`tema#ancla` que contesta cada pregunta. Un tema nuevo, renombrado o con una sección nueva que alguien vaya a buscar
se suma ahí en el mismo commit. `make knowledge-index` comprueba que cada enlace exista y lista los temas que no nombra.

## Revisar y escribir

1. Leé el código real contra `main` en los **clones sólo-main** (`main_clones` en `tools/repos.json`,
   `~/Desktop/CREDITOP/main-clones/<repo>`): sólo siguen main, así que se les hace fetch (`make knowledge-check FETCH=1`)
   sin tocar las ramas ni los stashes de los clones de trabajo de `github/`, que usan otras sesiones. Desde el
   2026-11-17 `knowledge-check`, `knowledge-touch`, `knowledge-drift` y los comandos de código de Wally leen de ahí
   (`MainRoot`, `connectors/repos`); un repo sin clon ahí cae a su clon de trabajo. Si una regla cruza ambos
   monolitos, revisá ambos y distinguí sus entradas.
2. Escribí el mecanismo, las condiciones y sus límites. Cada `##` genera un ancla; no repitas títulos.
   El `#` inicial debe coincidir con `title` de los metadatos.
3. Registrá `version: 1`, `title`, `summary`, `reviewedAt` en RFC3339, y `sources`: cada fuente lleva
   `repo` (alias de tools/repos.json), `path` relativa al repo, `commit` y `blob` completos, y `sections`
   (anclas de los encabezados que respalda). Toda sección necesita fuentes. Obtener un hash no sustituye
   haber leído el archivo y comprobado la afirmación.
4. Corré `make knowledge-check`. Si cambia una fuente, releé el diff y la sección antes de actualizar
   el commit y el blob. No selles automáticamente una explicación porque el archivo siga existiendo.
   Desde el 2026-12-12 muestra sólo lo que NO está sin cambios (`changed`, `missing`, `invalid`, `unavailable`), un
   resumen («N fuentes · M sin cambios · K cambiadas») y el commit y la fecha del `origin/main` contra el que comparó
   cada repo. `V=1` (`-v`) trae también las sin cambios; `JSON=1` (`--json`) trae todas, y es lo que leen Knowledge,
   `make agent` y `drift.py`.

Las refs locales pueden estar atrasadas: se compara contra `origin/main` del clon, tal como quedó en el último fetch
(la rama `main` local del clon no se usa). Usá la fecha de main por repo del resumen como límite; si la tarea exige
verificar el remoto, `make knowledge-check FETCH=1` y repetí el chequeo.

## Por consola

`make knowledge-*` o `bin/knowledge <modo>` (desde el 2026-12-12 `bin/knowledge`, la consola del vigía, pasa a la
biblioteca `map`, `search`, `read`, `check`, `touch`, `affects` y `clones`; `fetch` sólo por make o la mirada).
`go run ./cmd/knowledge help` (o sin argumentos) da la ayuda; las opciones van antes o después de la consulta.

## Quién la mantiene al día

**Knowledge** (`knowledge-flow/`, la app de Cockpit) mira main cada 30 minutos y, cuando una fuente cambia, corre solo
el método de `tools/knowledge-drift` (triaje, código, segunda mirada, verificación), aplica y commitea. Un commit
«knowledge: puesto al día contra main (corrida #N de Knowledge)» es suyo. Si frena, espera a que se mire su corrida.

## Las trampas del sistema (`traps/`)

`traps/traps.md` es el registro vivo de las trampas (`F-xx`): un síntoma que ya costó tiempo, con su causa raíz
verificada, su evidencia y su arreglo. `traps/closed.md` guarda las crónicas de las cerradas. Vivían en el tablero
(`tablero/data/traps/`) hasta el 2026-11-18. **No es un tema**: no lleva `rules.md` ni `sources.json`, y la
biblioteca la salta. Se entra por el índice de síntomas, nunca leyendo el archivo entero.

- Una trampa nueva va al final, con su `### F-xx · título`, y su síntoma entra al índice. `make traps` falla si una
  queda fuera del índice o si una cita `archivo:línea` se corrió en `main` (`INDEX=1`, sólo el índice).
- Un tema y una trampa no se repiten: el tema explica el mecanismo vigente; la trampa, el síntoma que confunde y
  cómo se llegó a la causa. Si una trampa describe una regla que sigue en `main`, el tema la explica y la trampa
  lo enlaza.
- Las tareas citan una trampa por su número (`F-53`); `make agent` muestra las que pueden tocar la tarea.

## Separar el mecanismo de la evidencia de un caso

Las hipótesis, los PR sin mergear y las decisiones de una tarea viven en su documento o pila, con ese
estado explícito. Datos personales, secretos y volcados de producción no entran a esta biblioteca.
Los resultados del harness y las mediciones de los conectores siguen siendo evidencia del ambiente medido.

Para políticas o conocimiento de negocio/producto sin comprobación local, Confluence o documentos del equipo
son fuentes opcionales: citá cuál usaste y qué no verificaste. No conviertas una explicación documental
en hecho técnico sin contrastarla. Si hace falta guardar ese contexto, distinguí su fuente documental
del mecanismo respaldado por código; el lector actual exige fuentes Git para los temas técnicos.

## Lo leído de Confluence: `confluence-reviewed.json` (2026-12-21)

Confluence se sigue como main: lo que una sección dice por una página de Confluence se vuelve a mirar cuando la página
cambia. Cada página que un barrido miró queda en [`confluence-reviewed.json`](confluence-reviewed.json): `id`, URL,
espacio, autor, `version` y `modifiedAt` de Confluence, `textSha256` (sha256 del cuerpo como lo devuelve
`bin/pg confluence read <id>`, sin la primera línea de id ni los espacios al final de cada línea; es el `blob` de la
página), `readAt` y lo que se hizo con ella: `decision` (`agregado`, `ya-cubierto`, `contradice`, `descartado`,
`descartado-por-titulo` cuando sólo se juzgó por el título, `pendiente` cuando vale la pena y no se escribió),
`targets` (las secciones donde entró, `tema#ancla`) y `note`. Es un archivo suelto en la raíz: la biblioteca no lo toma
por un tema. La lógica vive en `knowledge/confluence.go`.

**Qué sección respalda una página** (el `sections` de una fuente git): la que la anota en `targets` y, sin anotarla, la
que la **cita por su id** en la prosa («id 454721537, versión 13…»; un número de 9 cifras que es una página del
registro). Citar la página por su id, que ya pide la regla de lo documental, alcanza para que la sección quede atada.

**Cómo se mira:**

- **`make knowledge-check`** termina con un bloque de Confluence: las páginas que cambiaron de texto desde el último
  barrido y **respaldan secciones** (con cuáles), y un resumen con las demás. Sale a la red (30 s como mucho) y no cambia
  la salida del check, que sigue siendo la de git; `--offline` lo salta. `--json` trae sólo las fuentes git.
- **`make knowledge-confluence`** (`knowledge confluence [--since AAAA-MM-DD] [--space K] [--all] [--json]`, o
  `bin/pg confluence changes`): todas, clasificadas. `changed` (otra huella: releer la página y las secciones que
  respalda), `new` (nadie la leyó), `touched` (otra versión con el mismo texto: un retoque) y `same`. Sólo abre las
  páginas que cambiaron de versión. Sin red dice «no pude mirar», nunca «nada cambió».
- **Knowledge, el vigía**, la mira en cada mirada a main y **avisa una vez** por cada conjunto nuevo de páginas
  cambiadas que respaldan secciones. No arranca una corrida: lo de Confluence es documental y el método de las
  corridas lee diffs de git. `bin/knowledge status` lo muestra.

**Después de releer**, se anota con **`bin/pg confluence record --id <id> --decision <…> [--target tema#ancla,…] --note '…'`**:
guarda la versión y la huella actuales y deja de salir como cambiada (volver a anotarla la pisa sin perder lo que no se
pasó; un ancla que no existe se rechaza). Al terminar un barrido, `--sweep '<alcance>'` mueve la fecha desde la que se
mira. Lo que una página dice sigue siendo documental: entra a un tema citada por título, id, versión y fecha, y
contrastada con `main`. La huella de Go (`atlassian.PageTextHash`) se comparó el 2026-12-21 con la de las 206 páginas
del primer barrido: coinciden todas.

## La búsqueda: por significado y por palabras (`make knowledge-search Q='…'`)

Desde el 2026-11-19 `knowledge search` busca por **significado**: cada sección se convierte en un vector con
EmbeddingGemma 2 (desde el 2026-12-10; antes Qwen3-Embedding-0.6B) (en la Mac, en un llama-server propio en :5250 que se levanta con la primera búsqueda y se apaga
solo a los 15 minutos sin uso, `lib/llamaserve`) y la pregunta se compara contra todas. El índice vive en
`~/.cache/my-tools/knowledge-embed/index.json` y sólo recalcula las secciones que cambiaron. El modelo sale del registro
(`models/registry.json`, el uso de «knowledge»).

- **Una pregunta en lenguaje natural manda el significado; una que trae algo que parece código** (un nombre con guion
  bajo o camelCase, una ruta, `F-53`, algo entre comillas invertidas) **mezcla palabras y significado a la par**
  (`looksLikeCode`, `cmd/knowledge/semantic.go`). Medido el 2026-11-19 (los aciertos son el tema esperado entre los 3
  primeros): en 37 títulos de tareas que declaran `knowledge:`, por palabras 16, por significado 24 y así 23; en 20
  preguntas escritas a mano, 4, 19 y 19; en 30 identificadores exactos, 30, 12 y 30. Mezclar a la par siempre empeoraba
  las preguntas: las palabras comunes («cliente», «ecommerce») suben temas genéricos.
- **EmbeddingGemma 2 contra Qwen3-Embedding-0.6B** (2026-12-10, 433 secciones, el tema esperado primero · entre los 3
  primeros): con los títulos de las 49 tareas que declaran `knowledge:`, empate (19 · 34 contra 20 · 31); con 24 preguntas
  escritas a mano sin las palabras de los títulos, 14 · 20 contra 10 · 19. Pesa la mitad (310 MB) y arma el índice en
  la mitad de tiempo. Pide su formato: «task: search result | query: …» en la pregunta (`QueryInstruction`) y
  «title: … | text: …» en la sección (`sectionText`), con pooling `mean`. ⚠ Lee «celular» como el número de teléfono:
  «¿qué pasa si el cliente deja de pagar el celular?» no trae el bloqueo de equipos; «¿qué pasa si al cliente le bloquean el equipo por no pagar?», sí. Las preguntas las
  escribió la misma sesión que midió; la prueba está en `news/.data/trials/point-embed/`.
- **Cuánto tarda:** ~0,3 s por búsqueda con el servidor arriba; la primera de todas, ~20 s (levanta el servidor y arma
  el índice de ~430 secciones). Si el modelo no está o no contesta, busca sólo por palabras y lo dice en stderr.
- `--words` busca sólo por palabras; `--meaning`, sólo por significado; `-v` dice cómo buscó y cuánto tardó.
- **Muestra las 10 mejores** y «… N más» (2026-12-12: «monto listado» por palabras devolvía 141). `--limit N`
  (`LIMIT=` en make; 0, todas). Con `--json` van todas, salvo que se pida `--limit`.
- El silencio sigue sin probar nada: el significado acerca el tema, no verifica el mecanismo.

## Qué secciones toca un cambio: `knowledge affects` (2026-12-10)

`knowledge check` dice qué FUENTE cambió; no qué sección. `go run ./cmd/knowledge affects --files … --sections …` (los arma `drift.py paquete`) lo dice
por sección: cruza lo que cambió en cada archivo con lo que la sección nombra (`symbols.go`). Lo usa Knowledge para no
preguntarle al modelo por lo que el cambio no toca. Cómo decide y lo medido:
[`tools/knowledge-drift/CLAUDE.md`](../tools/knowledge-drift/CLAUDE.md) §«La deriva por símbolo». Consecuencia para
quien escribe: **una sección que nombra las clases, métodos, rutas y claves que explica** (entre comillas invertidas) se
vigila con precisión; una que no nombra nada del archivo se manda entera al triaje cada vez que el archivo cambia.

## Uso y cierre

`make resume` y `make agent` sugieren solos las secciones que respaldan los archivos de las ramas de
la tarea y que su `knowledge:` no declara (el índice al revés de las fuentes, `touch.go`: sin red ni
modelo, primero las más específicas). `make knowledge-touch F='repo:a..b'` contesta lo mismo para un
rango de main: qué secciones releer después de un merge. La sugerencia es una pista: una sección entra
a `knowledge:` cuando se leyó y sirve.

Agregá `knowledge: [topic]` o `knowledge: [topic#ancla]` a las tareas que lo necesiten. Citá el archivo
en los bloques con `[texto](repo:my-tools/knowledge/topic/rules.md#L1)` para fijarlo a su commit.
Un tema ausente o que excede el presupuesto se avisa; no se reemplaza por una búsqueda parecida.
Los contratos de una herramienta se mantienen junto a ella, en su CLAUDE.md.

Canon es el conocimiento compartido del EQUIPO y no es de my-tools: se consulta y se mantiene en el repo
compartido (`playground canon search|read`; su puesta al día, en `tools/canon/recontext` de ese repo). No
se sincroniza hacia knowledge/ ni al revés: son dos bibliotecas separadas, cada una con su método. Esta biblioteca depende de archivos locales y fuentes comprobables.

## Adaptar lo que aparece en el tablero

Trabajá por pregunta y mecanismo reutilizable, no por cantidad de tareas o tamaño del corpus.
Leé el documento y la pila para encontrar la evidencia; después contrastá la explicación con el
código de la ref local de `main`. Un título de tarea, una casilla cerrada o una publicación en
Canon no sustituyen esa comprobación. Conservá la diferencia entre código disponible, despliegue
y comportamiento medido. Si el documento viejo contradice el código, aclaralo sin reescribir
los bloques históricos.

Reutilizá el tema existente y enlazá sólo el alcance que ayuda a retomar. No conviertas casos
individuales, porcentajes medidos en producción o secretos de ambiente en reglas generales.
Los pendientes de producto y los cambios que todavía no están en `main` permanecen en la tarea.
Actualizar una tarea publicada no implica reescribir su sección pública durante este barrido.
