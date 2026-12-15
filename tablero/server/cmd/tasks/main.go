// Command tareas es el CLI del tablero: su propio dominio, sin levantar el server ni abrir la UI.
//
// POR QUÉ EXISTE. El store ya había resuelto la mitad —pasó de SQLite a archivos justamente porque
// «el tablero era el único rincón de my-tools que un modelo no puede leer sin levantar un
// server»— así que LEER una tarea ya funciona: es un `.md`. Lo que seguía atrás de la UI era todo lo
// demás: preguntar EN QUÉ SE ESTÁ TRABAJANDO obligaba a parsear 38 frontmatters a mano cada vez, y
// el GUARD —la regla de qué puede salir a Jira— sólo corría al publicar, cuando ya es tarde para
// decidir cómo escribir.
//
//	go run ./cmd/tasks                      las abiertas, con estado, Jira y nodos
//	go run ./cmd/tasks -all               incluidas las archivadas
//	go run ./cmd/tasks -stage work          filtradas por etapa
//	go run ./cmd/tasks -n <slug|id>         una tarea: qué es PÚBLICO y qué es PRIVADO
//	go run ./cmd/tasks -guard <archivo>     ¿este texto puede salir a Jira? (sale 1 si no)
//	go run ./cmd/tasks -json                la lista resumida, para encadenar
//	go run ./cmd/tasks -n <slug> -json      una tarea en el contrato tipado tablero.task.v2
//
// El `-guard` reusa `connectors/guard`, que es la fuente única: la UI compila esos mismos patrones y
// `issue-create` los aplica antes de publicar. Reimplementarlos acá habría sido la cuarta copia, y
// el propio paquete advierte que dos ya habrían derivado.
package main

import (
	"creditop/my-tools/lib/cliflags"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"

	"creditop/my-tools/connectors/guard"
	"creditop/my-tools/knowledge"
	"creditop/my-tools/tablero/server/internal/env"
	"creditop/my-tools/tablero/server/internal/journeys"
	"creditop/my-tools/tablero/server/internal/layout"
	"creditop/my-tools/tablero/server/internal/store"
	"creditop/my-tools/tablero/server/internal/taskcontext"
)

// Task es lo que se puede saber de un `.md` SIN abrirlo entero: su frontmatter.
type Task struct {
	Slug      string   `json:"slug"`
	ID        int      `json:"id"`
	Title     string   `json:"title"`
	Stage     string   `json:"stage"`
	Class     string   `json:"class,omitempty"` // tarea (default) | proyecto — ver store.Effort.Clase
	Level     string   `json:"level"`           // miguel | playground | creditop (default) — ver levelOf
	Archived  bool     `json:"archived"`
	Jira      []string `json:"jira,omitempty"`
	Knowledge []string `json:"knowledge,omitempty"`
	// Journey es el `recorrido:` del frontmatter: en qué camino de la plataforma cae la tarea, con los ids del
	// catálogo del harness (`harness/journeys.json`). Lo valida `internal/journeys`.
	Journey []string `json:"journey,omitempty"`
	// Canon es un `canon:` que quedó en el frontmatter. Canon no es de my-tools desde el 2026-11-18: se lee sólo
	// para que el lint diga que va a `knowledge:`.
	Canon []string `json:"-"`
	// OldNodes es el `context_nodes:` de antes del 2026-09-21. No se usa para nada salvo para
	// poder FALLAR nombrándolo: un campo que se ignora en silencio se lee como un campo vacío.
	OldNodes []string `json:"-"`
	File     string   `json:"file"`
}

// DocumentJSON es la proyección tipada de una tarea: el documento y su pila. El Markdown y el JSONL
// siguen siendo las fuentes; esta forma se deriva al pedirla, así que un script recibe
// estructura sin crear un sidecar que pueda quedar viejo.
//
// ⚠ v3 desde el 2026-09-23: se fueron `state` (la retoma y el próximo paso) y las anotaciones, que ese
// día pasaron del documento a la pila, y entró `stack`, la pila entera, del bloque más nuevo al más viejo.
type DocumentJSON struct {
	SchemaVersion string              `json:"schemaVersion"`
	Task          Task                `json:"task"`
	Work          WorkJSON            `json:"work"`
	Stack         []taskcontext.Event `json:"stack"`
	Sections      []string            `json:"sections"`
	Publication   PublicationJSON     `json:"publication"`
}

type CountsJSON struct {
	OpenPending   int `json:"openPending"`
	ClosedPending int `json:"closedPending"`
	Blocks        int `json:"blocks"`
}

type WorkJSON struct {
	Counts  CountsJSON          `json:"counts"`
	Pending []store.PendingItem `json:"pending"`
}

type PublicationJSON struct {
	Available    bool                `json:"available"`
	ReadyForJira bool                `json:"readyForJira"`
	HasQA        bool                `json:"hasQA"`
	Bytes        int                 `json:"bytes"`
	Violations   []map[string]string `json:"violations"`
	Draft        string              `json:"draft,omitempty"`
}

// Las tareas LOCALES son contenedores permanentes, no un backlog paralelo a Jira. Una mejora de una
// herramienta vuelve a su único archivo; lo transversal o todavía sin destino vive en `miguel`.
// `incidencias` junta los defectos de los sistemas de Creditop hallados al verificar `main`, hasta que
// cada uno tenga su tarea con Jira.
// La lista se valida en el CLI y en el lint por archivo para que la limpieza no dependa de memoria.
// LOS TRES NIVELES (decisión de Miguel, 2026-11-13). Una tarea es de uno de tres mundos, y eso decide si va a Jira:
//
//	miguel      my-tools, su repo personal (mig8at/playground en GitHub): herramientas suyas para trabajar mejor en Creditop, pero
//	            no de la compañía. NUNCA va a Jira. Un contenedor general (`miguel`) y una tarea por herramienta.
//	playground  el playground compartido (Creditop-SAS/playground): es de la compañía, pero por ahora sin Jira. Un
//	            contenedor general (`playground`) y una tarea por herramienta de ese repo. Las que ya tenían Jira
//	            (CORE-421, CORE-530) lo conservan.
//	creditop    el trabajo de Creditop: las tareas de Jira, las globales por repo (`legacy-backend`…) e
//	            `incidencias`. Lo que todavía no tiene Jira (una idea en evaluación) puede vivir sin él.
//
// Se declara con `nivel:`; si falta, es `creditop`. Antes había una lista fija de nueve contenedores y toda tarea sin
// Jira fuera de ella era un error: las herramientas nuevas (chat, cockpit, goldfish…) no tenían dónde ir.
var levels = map[string]bool{"miguel": true, "playground": true, "creditop": true}

func levelOf(t Task) string {
	if t.Level == "" {
		return "creditop"
	}
	return t.Level
}

func localProblem(t Task) string {
	if !levels[levelOf(t)] {
		return fmt.Sprintf("nivel «%s» no existe: `miguel` (my-tools, lo tuyo), `playground` (el compartido) o `creditop`", t.Level)
	}
	if levelOf(t) == "miguel" && len(t.Jira) > 0 {
		return "una tarea de `nivel: miguel` es de my-tools, lo tuyo, y no va a Jira: el trabajo publicado necesita su tarea de `creditop`"
	}
	if t.Class == "proyecto" && len(t.Jira) > 0 {
		return "un contenedor (`clase: proyecto`) no se vincula a Jira; el trabajo publicado necesita su propia tarea"
	}
	return ""
}

var (
	reList     = regexp.MustCompile(`\[(.*?)\]`)
	reCitation = regexp.MustCompile(`^["']|["']$`)
	rePublic   = regexp.MustCompile(`(?m)^##\s+Tarea \(publicable\)\s*$`)
	reH2       = regexp.MustCompile(`(?m)^##\s+(.+?)\s*$`)
	// La mitad de QA de lo publicable. Los nombres NO son inventados: son los que ya usan las tareas
	// que la tienen bien (Ábaco, card de renting, codeudor, KYC del segundo apellido). Se buscan los
	// tres, y basta uno — imponer la plantilla completa haría fallar a una tarea chica que con «Cómo
	// validar» ya deja a QA sin preguntas.
	reQA = regexp.MustCompile(`(?im)^#{2,4}\s*(C[óo]mo validar|D[óo]nde probar|Criterios de aceptaci[óo]n|C[óo]mo se prueba)`)
)

func separateBody(body string) (private, publishable string) {
	if loc := rePublic.FindStringIndex(body); loc != nil {
		return strings.TrimSpace(body[:loc[0]]), strings.TrimSpace(body[loc[1]:])
	}
	return strings.TrimSpace(body), ""
}

func sectionTitles(body string) []string {
	out := []string{}
	for _, m := range reH2.FindAllStringSubmatch(body, -1) {
		out = append(out, strings.TrimSpace(m[1]))
	}
	return out
}

func documentJSON(t Task, body string, stack []taskcontext.Event, includeDraft bool) DocumentJSON {
	private, publishable := separateBody(body)
	pending := store.Pending(private)
	counts := CountsJSON{Blocks: len(stack)}
	for _, p := range pending {
		if p.Done {
			counts.ClosedPending++
		} else {
			counts.OpenPending++
		}
	}
	if stack == nil {
		stack = []taskcontext.Event{}
	}
	violations := []map[string]string{}
	if publishable != "" {
		if found := guard.Violations(publishable); found != nil {
			violations = found
		}
	}
	hasQA := publishable != "" && reQA.MatchString(publishable)
	doc := DocumentJSON{
		SchemaVersion: "tablero.task.v3",
		Task:          t,
		Work: WorkJSON{
			Counts:  counts,
			Pending: pending,
		},
		Stack:    stack,
		Sections: sectionTitles(private),
		Publication: PublicationJSON{
			Available:    publishable != "",
			ReadyForJira: publishable != "" && len(violations) == 0 && hasQA,
			HasQA:        hasQA,
			Bytes:        len(publishable),
			Violations:   violations,
		},
	}
	if includeDraft {
		doc.Publication.Draft = publishable
	}
	return doc
}

func value(line string) string {
	_, v, _ := strings.Cut(line, ":")
	v = strings.TrimSpace(v)
	// Entre comillas dobles es la forma que escribe el tablero (store.escapeYAML, JSON): se desescapa igual que
	// store.readMD. Antes sólo se recortaban las comillas y `make tasks` mostraba `(pantalla \"Firma…\")`.
	var s string
	if strings.HasPrefix(v, `"`) && json.Unmarshal([]byte(v), &s) == nil {
		return s
	}
	return reCitation.ReplaceAllString(v, "")
}

func list(line string) []string {
	m := reList.FindStringSubmatch(line)
	if m == nil || strings.TrimSpace(m[1]) == "" {
		return nil
	}
	var out []string
	for _, x := range strings.Split(m[1], ",") {
		if x = reCitation.ReplaceAllString(strings.TrimSpace(x), ""); x != "" {
			out = append(out, x)
		}
	}
	return out
}

// taskSlug: el slug de una tarea es su carpeta (`tasks/<slug>/task.md`). Un `.md` suelto que se pase
// a `-lint` o `-guard` —un borrador, por ejemplo— se nombra por su archivo.
func taskSlug(path string) string {
	if filepath.Base(path) == layout.TaskFile {
		return layout.SlugOf(path)
	}
	return strings.TrimSuffix(filepath.Base(path), ".md")
}

// readTaskFile saca el frontmatter. No parsea YAML de verdad a propósito: el frontmatter de una tarea es
// plano y conocido, y meter una dependencia para cinco claves sería pagar de más.
func readTaskFile(path string) (Task, string, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return Task{}, "", err
	}
	body := string(b)
	t := Task{Slug: taskSlug(path), File: path}
	parts := strings.SplitN(body, "---", 3)
	if len(parts) < 3 {
		return t, body, nil // sin frontmatter: se devuelve igual, con lo que se sepa
	}
	for _, l := range strings.Split(parts[1], "\n") {
		switch {
		case strings.HasPrefix(l, "id:"):
			t.ID, _ = strconv.Atoi(value(l))
		case strings.HasPrefix(l, "title:"):
			t.Title = value(l)
		case strings.HasPrefix(l, "stage:"):
			t.Stage = value(l)
		case strings.HasPrefix(l, "clase:"):
			t.Class = value(l)
		case strings.HasPrefix(l, "nivel:"):
			t.Level = value(l)
		case strings.HasPrefix(l, "archived:"):
			// El valor es la FECHA de archivado (así lo escribe el tablero y así lo lee el store:
			// "" = viva). Acá decía `== "true"`, y como ningún archivo dice `true`, las 24 archivadas
			// contaban como abiertas: `make tasks` anunciaba 63 cuando eran 39 (2026-09-14).
			v := value(l)
			t.Archived = v != "" && v != "false" && v != "null"
		case strings.HasPrefix(l, "jira:"):
			t.Jira = list(l)
		case strings.HasPrefix(l, "canon:"):
			t.Canon = list(l)
		case strings.HasPrefix(l, "knowledge:"):
			t.Knowledge = list(l)
		case strings.HasPrefix(l, "recorrido:"):
			t.Journey = list(l)
		case strings.HasPrefix(l, "context_nodes:"):
			// El campo se renombró el 2026-09-21, cuando el árbol de `context/` empezó a apagarse y su
			// contenido pasó a canon. Se sigue LEYENDO para poder decirlo: si se ignorara, una tarea
			// vieja perdería sus temas en silencio y el tablero mostraría «no declara ninguno», que es
			// indistinguible de una tarea que de verdad no declara nada.
			t.OldNodes = list(l)
		}
	}
	if t.Level == "" {
		t.Level = "creditop"
	}
	return t, parts[2], nil
}

// showLint es la validación de UN archivo de tarea al escribirlo (la corre el hook de PostToolUse).
// Existe porque nada de esto fallaba en ningún lado: una etapa inventada no cae en ninguna columna,
// un id repetido hace que una tarea pise a la otra en el store, y un nodo de context mal escrito manda
// a leer una carpeta que no existe. Las tres pasaron (27/8 y 14/9). Sale 1 con la lista; 0 en silencio.
func showLint(path string) int {
	t, body, err := readTaskFile(path)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		return 2
	}
	var failures, warnings []string
	failure := func(f string, a ...any) { failures = append(failures, fmt.Sprintf(f, a...)) }
	// Un AVISO se imprime pero no hace fallar: es algo que hay que mirar, no algo que esté roto. Existe
	// por el caso de marcar una tarea como proyecto — su publicable queda ahí hasta que alguien la lea,
	// y forzar el borrado en ese instante haría perder texto que quizá sirva para otra cosa.
	warns := func(f string, a ...any) { warnings = append(warnings, fmt.Sprintf(f, a...)) }

	b, _ := os.ReadFile(path)
	if !strings.HasPrefix(string(b), "---\n") {
		failure("no tiene frontmatter: el archivo tiene que empezar con `---`")
	}
	if t.Title == "" {
		failure("`title` vacío: es el nombre compartido con Jira")
	}
	if t.Class != "" && t.Class != "tarea" && t.Class != "proyecto" {
		failure("clase «%s» no existe: `tarea` (ligada a Jira) o `proyecto` (contenedor local canónico)", t.Class)
	}
	if problem := localProblem(t); problem != "" {
		failure("organización local: %s", problem)
	}
	// Un PROYECTO no se comparte: si trae sección publicable, alguien la va a leer como si fuera para el
	// equipo. Es aviso y no error del guard, porque el texto en sí puede estar perfecto — lo que está
	// mal es que exista.
	if t.Class == "proyecto" && rePublic.MatchString(body) {
		warns("es `clase: proyecto` y conserva `## Tarea (publicable)`: un contenedor local no sale a Jira. Revisala o borrala")
	}
	if !validStage(t.Stage) {
		failure("etapa «%s» no existe (evaluation · work · tasks). Si la tarea terminó, va `archived: \"<fecha ISO>\"`, no otra etapa", t.Stage)
	}
	fm := frontmatter(string(b))
	if v, ok := fm["archived"]; ok && (v == "true" || v == "false" || v == "null" || v == "") {
		failure("`archived: %s` no vale: el valor es la FECHA de archivado (ISO-8601), o la línea no va", v)
	}
	if v, ok := fm["archived"]; ok && v != "" && !reDate.MatchString(v) {
		failure("`archived: %s` no parece una fecha ISO-8601 (ej. 2026-09-14T18:00:00-05:00)", v)
	}
	if v, ok := fm["created"]; !ok || v == "" {
		failure("falta `created` (ISO-8601 con offset)")
	} else if !reDate.MatchString(v) {
		failure("`created: %s` no parece una fecha ISO-8601", v)
	}
	for _, l := range strings.Split(strings.SplitN(string(b), "---", 3)[1], "\n") {
		if i := strings.Index(l, " #"); i > 0 {
			failure("el frontmatter no admite comentarios en la línea (%q): el parser los deja DENTRO del valor", strings.TrimSpace(l))
		}
	}
	// id único: el store indexa por id y dos archivos con el mismo número se pisan
	ts, _ := all()
	for _, o := range ts {
		if o.ID == t.ID && o.Slug != t.Slug && t.ID != 0 {
			failure("id %d repetido con %s — en el tablero sobrevive uno solo. El siguiente libre es %d", t.ID, o.Slug, maxID(ts)+1)
		}
	}
	// Canon no es de my-tools: una tarea cita los temas de knowledge/.
	if len(t.Canon) > 0 {
		failure("`canon:` ya no va en una tarea — canon no es de my-tools; citá los temas locales en `knowledge:` (esta tarea todavía dice: %s)", strings.Join(t.Canon, ", "))
	}
	if len(t.OldNodes) > 0 {
		failure("`context_nodes:` es histórico — elegí referencias locales `knowledge:` (esta tarea todavía dice: %s)", strings.Join(t.OldNodes, ", "))
	}
	if len(t.Knowledge) > 0 {
		library, err := knowledge.Open(layout.Find().Knowledge())
		if err != nil {
			failure("knowledge: %v", err)
		} else {
			for _, reference := range t.Knowledge {
				if _, err := library.Read(reference); err != nil {
					failure("knowledge: %v", err)
				}
			}
		}
	}
	// El recorrido se valida contra el catálogo del harness: un id mal escrito sería un recorrido que no existe y
	// que nadie nota. Lo que el catálogo no tiene se declara con `nuevo-`/`nueva-`.
	if len(t.Journey) > 0 {
		catalog, err := journeys.Load(filepath.Dir(layout.Find().Tools()))
		if err != nil {
			failure("recorrido: no pude leer el catálogo: %v", err)
		} else if _, errs := journeys.Parse(catalog, t.Journey); len(errs) > 0 {
			for _, e := range errs {
				failure("recorrido: %s", e)
			}
		}
	}
	// la publicable pasa el guard: es lo único que sale a Jira
	if loc := rePublic.FindStringIndex(body); loc != nil {
		for _, v := range guard.Violations(body[loc[1]:]) {
			failure("la publicable no pasa el guard (%s): %q", v["what"], v["found"])
		}
	}
	// La historia va a la PILA, no al documento (2026-09-23): una anotación, un `## Registro`, una
	// sección de retoma o un marcador de canon NUEVOS fallan y dicen adónde van. Los que ya estaban en el
	// último commit son de una tarea que todavía no se migró: avisan, para no frenar a quien la edita por
	// otra cosa. Se cuenta por qué es y de qué fecha, no por línea, porque las líneas se corren.
	private := body
	if loc := rePublic.FindStringIndex(body); loc != nil {
		private = body[:loc[0]]
	}
	offset := strings.Count(string(b)[:len(b)-len(body)], "\n")
	before := datedRecordsAtHead(path)
	for _, r := range store.DatedRecords(private) {
		where := fmt.Sprintf("línea %d: %s", offset+r.Line, r.What)
		if before[r.What] > 0 {
			before[r.What]--
			warns("%s — ya estaba antes de la pila de bloques; cuando se toque, va a la pila", where)
			continue
		}
		failure("%s — la historia va a la pila como bloque, no al documento: `make task-block N=%d FILE=<bloque.md>`", where, t.ID)
	}
	for _, a := range warnings {
		fmt.Fprintf(os.Stderr, "tarea %s ⚠ %s\n", filepath.Base(path), a)
	}
	if len(failures) == 0 {
		return 0
	}
	fmt.Fprintf(os.Stderr, "tarea %s: %d problema(s)\n", taskSlug(path), len(failures))
	for _, f := range failures {
		fmt.Fprintf(os.Stderr, "  ✗ %s\n", f)
	}
	return 1
}

// datedRecordsAtHead cuenta los registros con fecha que el documento tenía en el último commit, por qué
// son (`store.DatedRecord.What`). Un archivo nuevo, o fuera de git, no tenía ninguno.
func datedRecordsAtHead(path string) map[string]int {
	out := map[string]int{}
	old, err := exec.Command("git", "-C", filepath.Dir(path), "show", "HEAD:./"+filepath.Base(path)).Output()
	if err != nil {
		return out
	}
	body := string(old)
	if parts := strings.SplitN(body, "---", 3); len(parts) == 3 {
		body = parts[2]
	}
	if loc := rePublic.FindStringIndex(body); loc != nil {
		body = body[:loc[0]]
	}
	for _, r := range store.DatedRecords(body) {
		out[r.What]++
	}
	return out
}

var reDate = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?([+-]\d{2}:\d{2}|Z)?)?$`)

func frontmatter(text string) map[string]string {
	out := map[string]string{}
	parts := strings.SplitN(text, "---", 3)
	if len(parts) < 3 {
		return out
	}
	for _, l := range strings.Split(parts[1], "\n") {
		if k, _, ok := strings.Cut(l, ":"); ok && strings.TrimSpace(k) != "" && !strings.HasPrefix(l, " ") {
			out[strings.TrimSpace(k)] = value(l)
		}
	}
	return out
}

func maxID(ts []Task) int {
	m := 0
	for _, t := range ts {
		if t.ID > m {
			m = t.ID
		}
	}
	return m
}

// warnings son las inconsistencias del frontmatter que el tablero NO corrige solo y que, sin decirse,
// mienten: un id repetido hace que una tarea pise a la otra en el store, y una etapa fuera del
// vocabulario no cae en ninguna columna. Se imprimen arriba de la lista, no como error: la lista
// sigue sirviendo, pero hay que arreglar el archivo.
func warnings(ts []Task) []string {
	var out []string
	byID := map[int][]string{}
	for _, t := range ts {
		byID[t.ID] = append(byID[t.ID], t.Slug)
		if problem := localProblem(t); problem != "" {
			out = append(out, fmt.Sprintf("#%d %s: %s", t.ID, t.Slug, problem))
		}
		if !t.Archived && !validStage(t.Stage) {
			out = append(out, fmt.Sprintf("#%d %s: etapa «%s» no existe (evaluation · work · tasks). "+
				"Si está terminada, va `archived:` con fecha", t.ID, t.Slug, t.Stage))
		}
	}
	ids := make([]int, 0, len(byID))
	for id := range byID {
		ids = append(ids, id)
	}
	sort.Ints(ids)
	for _, id := range ids {
		if len(byID[id]) > 1 {
			out = append(out, fmt.Sprintf("id %d repetido: %s — en el tablero sobrevive uno solo",
				id, strings.Join(byID[id], ", ")))
		}
	}
	return out
}

func validStage(s string) bool {
	return s == "evaluation" || s == "work" || s == "tasks" || s == ""
}

// dataDir: la carpeta `data/` (lo operativo). Ver el paquete layout, que sabe desde dónde se corre.
func dataDir() string { return layout.Find().Data }

func all() ([]Task, error) {
	paths, err := layout.Find().TaskPaths()
	if err != nil {
		return nil, err
	}
	var out []Task
	for _, r := range paths {
		t, _, err := readTaskFile(r)
		if err == nil {
			out = append(out, t)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID > out[j].ID })
	return out, nil
}

// showGuard es el único modo que puede salir con código 1: se usa para DECIDIR antes de publicar, así
// que tiene que poder frenar un pipeline, no sólo informar.
func showGuard(path string, asJSON bool) int {
	b, err := os.ReadFile(path)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		return 2
	}
	// Se mide LO QUE SALE, no el archivo entero. Si el archivo tiene su sección publicable, el guard va
	// sobre ESA: lo de arriba es privado y puede —debe— nombrar repos, rutas y F-xx.
	//
	// Medirlo todo daba falsos positivos con razón de sobra para ignorarlos: el 2026-08-20 marcó un
	// comentario HTML del Registro, que es privado y está bien que exista. Un guard que se equivoca en lo
	// legítimo entrena a saltear el que acierta.
	text := string(b)
	scope := "el archivo entero (no tiene sección publicable)"
	if loc := rePublic.FindStringIndex(text); loc != nil {
		text = strings.TrimSpace(text[loc[1]:])
		scope = "la sección `## Tarea (publicable)`"
	}

	v := guard.Violations(text)
	if asJSON {
		_ = json.NewEncoder(os.Stdout).Encode(map[string]any{
			"file": path, "scope": scope, "violations": v})
	} else if len(v) == 0 {
		fmt.Printf("  ✓ %s puede salir a Jira: %s no matchea ningún patrón prohibido\n", path, scope)
	} else {
		fmt.Printf("  (medido sobre %s)\n", scope)
		fmt.Printf("  ✗ %s NO puede salir — %d violación(es):\n", path, len(v))
		for _, x := range v {
			fmt.Printf("      %-46s encontró: %s\n", x["what"], x["found"])
		}
		fmt.Println("\n  (recordá: a Jira sólo salen `jira_title` y la sección `## Tarea (publicable)`)")
	}
	if len(v) > 0 {
		return 1
	}
	return 0
}

func showOne(ref string, asJSON, includeContent bool) int {
	ts, _ := all()
	var chosen *Task
	for i, t := range ts {
		if t.Slug == ref || strconv.Itoa(t.ID) == ref || strings.Contains(strings.ToLower(t.Slug), strings.ToLower(ref)) {
			chosen = &ts[i]
			break
		}
	}
	if chosen == nil {
		fmt.Fprintf(os.Stderr, "no encontré una tarea que matchee %q. Corré sin -n para ver la lista.\n", ref)
		return 2
	}
	_, body, _ := readTaskFile(chosen.File)
	// La frontera del repo hecha visible: lo de arriba de `## Tarea (publicable)` es PRIVADO y puede
	// nombrar repos, rutas y F-xx; lo de abajo es lo único que sale. Mostrarlas mezcladas es cómo se
	// publica sin querer algo que no debía salir.
	public := ""
	if loc := rePublic.FindStringIndex(body); loc != nil {
		public = strings.TrimSpace(body[loc[1]:])
	}
	if asJSON {
		enc := json.NewEncoder(os.Stdout)
		enc.SetIndent("", "  ")
		stack, err := taskcontext.Read(dataDir(), chosen.Slug)
		if err != nil {
			fmt.Fprintf(os.Stderr, "la pila de %s no se pudo leer: %v\n", chosen.Slug, err)
			return 2
		}
		_ = enc.Encode(documentJSON(*chosen, body, stack, includeContent))
		return 0
	}
	fmt.Printf("\n  #%d  %s\n  %s · %s%s\n", chosen.ID, chosen.Title, chosen.Slug, chosen.Stage,
		map[bool]string{true: " · ARCHIVADA"}[chosen.Archived])
	if len(chosen.Jira) > 0 {
		fmt.Printf("  jira: %s\n", strings.Join(chosen.Jira, ", "))
	}
	if len(chosen.Knowledge) > 0 {
		fmt.Printf("  knowledge: %s\n", strings.Join(chosen.Knowledge, ", "))
	}
	fmt.Printf("\n  archivo: %s\n", chosen.File)
	if public == "" {
		fmt.Println("\n  ⚠ no tiene sección `## Tarea (publicable)`: no hay nada que se pueda mandar a Jira.")
	} else {
		fmt.Printf("\n  ── PUBLICABLE (%d chars, lo único que sale a Jira) ──\n", len(public))
		v := guard.Violations(public)
		if len(v) == 0 {
			fmt.Println("  ✓ pasa el guard")
		} else {
			fmt.Printf("  ✗ NO pasa el guard: %d violación(es) — corré -guard para el detalle\n", len(v))
		}
		// La OTRA mitad de lo publicable, que el guard no puede ver: la receta de prueba. El guard
		// contesta "¿esto puede salir?"; esto contesta "¿alcanza para que QA lo pruebe sin preguntar?".
		// Medido el 2026-08-19 sobre las 16 tareas de los últimos 4 sprints: ninguna publicable la tenía,
		// y los archivos que sí explican cómo probar lo hacen en el cuerpo PRIVADO, donde QA no entra.
		if !reQA.MatchString(public) {
			fmt.Println("  ⚠ le falta la mitad de QA (`## Cómo validar` / `## Dónde probar` /")
			fmt.Println("    `## Criterios de aceptación`): así QA tiene que preguntar cómo verificarlo")
		}
	}
	fmt.Println("\n  (el cuerpo entero es PRIVADO: leelo del archivo, puede nombrar repos, rutas y F-xx)")
	return 0
}

// showSprint lee el SNAPSHOT de Jira que alimenta la UI (`data/cache/jira.json`).
//
// ⚠ Es una foto, no el estado vivo: cada fila trae su `seen_at` y acá se imprime, porque un tablero
// de sprint presentado como actual siendo de hace días es peor que no tenerlo — se decide sobre él.
// Para el dato fresco hay que pasar por Jira (el server al refrescar, o los `jira-*` del Makefile).
func showSprint(asJSON bool) int {
	b, err := os.ReadFile(filepath.Join(dataDir(), "cache", "jira.json"))
	if err != nil {
		fmt.Fprintln(os.Stderr, "no hay snapshot de Jira todavía:", err)
		return 2
	}
	var d struct {
		Sprints []struct {
			ID     int    `json:"id"`
			Name   string `json:"name"`
			State  string `json:"state"`
			SeenAt string `json:"seen_at"`
		} `json:"sprints"`
		Tasks []struct {
			Key      string   `json:"key"`
			Summary  string   `json:"summary"`
			Status   string   `json:"status"`
			Category string   `json:"category"`
			Points   *float64 `json:"points"`
			SprintID int      `json:"sprint_id"`
			SeenAt   string   `json:"seen_at"`
		} `json:"tasks"`
	}
	if err := json.Unmarshal(b, &d); err != nil {
		fmt.Fprintln(os.Stderr, err)
		return 2
	}
	active, name, seen := 0, "", ""
	for _, s := range d.Sprints {
		if s.State == "active" {
			active, name, seen = s.ID, s.Name, s.SeenAt
		}
	}
	var inSprint []int
	for i, t := range d.Tasks {
		if t.SprintID == active {
			inSprint = append(inSprint, i)
		}
	}
	if asJSON {
		_ = json.NewEncoder(os.Stdout).Encode(map[string]any{"sprint": name, "sprint_id": active,
			"seen_at": seen, "tasks": d.Tasks})
		return 0
	}
	if active == 0 {
		// Igual se dice de cuándo es la foto (el comentario del Makefile lo promete): «no hay sprint activo» en un
		// snapshot de hace un mes no dice nada del board de hoy.
		last := ""
		for _, s := range d.Sprints {
			last = max(last, s.SeenAt)
		}
		fmt.Println("\n  no hay sprint activo en el snapshot")
		if last != "" {
			fmt.Printf("  ⚠ SNAPSHOT tomado %s. El board no abre sprints desde el 2026-10-23: mis issues recientes\n"+
				"    los lista el tablero («Últimos 30 días») y los cruza `make closeout`\n", last)
		}
		return 0
	}
	fmt.Printf("\n  %s  (#%d)\n  ⚠ SNAPSHOT tomado %s — no es el estado vivo de Jira\n\n", name, active, seen)
	points := 0.0
	for _, i := range inSprint {
		t := d.Tasks[i]
		p := ""
		if t.Points != nil {
			p = fmt.Sprintf("%.0f pt", *t.Points)
			points += *t.Points
		}
		fmt.Printf("  %-10s %-6s %-22s %s\n", t.Key, p, t.Status, t.Summary)
	}
	fmt.Printf("\n  %d tarea(s) · %.0f puntos\n", len(inSprint), points)
	return 0
}

// showWorklog lee `data/entries/*.jsonl` — el tiempo registrado, que es dato PERSONAL y está fuera
// de git a propósito. Se agrupa por día porque la pregunta real es «¿en qué se fue el día?», no el
// listado de asientos.
func showWorklog(days int, asJSON bool) int {
	paths, _ := filepath.Glob(filepath.Join(dataDir(), "entries", "*.jsonl"))
	type entry struct {
		Day       string `json:"day"`
		TaskKey   string `json:"taskKey"`
		FreeTitle string `json:"freeTitle"`
		Minutes   int    `json:"minutes"`
		Note      string `json:"note"`
		Kind      string `json:"kind"`
	}
	var all []entry
	for _, r := range paths {
		b, err := os.ReadFile(r)
		if err != nil {
			continue
		}
		for _, l := range strings.Split(string(b), "\n") {
			if strings.TrimSpace(l) == "" {
				continue
			}
			var e entry
			if json.Unmarshal([]byte(l), &e) == nil {
				all = append(all, e)
			}
		}
	}
	sort.Slice(all, func(i, j int) bool { return all[i].Day > all[j].Day })
	byDay := map[string][]entry{}
	var order []string
	for _, e := range all {
		if _, ok := byDay[e.Day]; !ok {
			order = append(order, e.Day)
		}
		byDay[e.Day] = append(byDay[e.Day], e)
	}
	if days > 0 && len(order) > days {
		order = order[:days]
	}
	if asJSON {
		_ = json.NewEncoder(os.Stdout).Encode(all)
		return 0
	}
	fmt.Printf("\n  bitácora · %d asiento(s) en %d día(s)\n", len(all), len(byDay))
	for _, d := range order {
		tot := 0
		for _, e := range byDay[d] {
			tot += e.Minutes
		}
		fmt.Printf("\n  %s — %dh %02dm\n", d, tot/60, tot%60)
		for _, e := range byDay[d] {
			qué := e.TaskKey
			if qué == "" {
				qué = e.FreeTitle
			}
			// La nota se RECORTA acá y no en el dato: son párrafos enteros —el registro de esfuerzo
			// se escribe en prosa— y sin recortar la vista es ilegible. `-json` la devuelve completa,
			// que es la forma en que la quiere un modelo.
			// ⚠ Se corta por RUNAS, no por bytes. `n[:96]` parte un carácter multibyte por la mitad
			// y saca un `�` — y en español pasa casi siempre, porque las tildes y la ñ son de
			// dos bytes. Un recorte que rompe el texto que venía a hacer legible.
			r := []rune(strings.Join(strings.Fields(e.Note), " "))
			n := string(r)
			if len(r) > 96 {
				n = string(r[:96]) + "…"
			}
			fmt.Printf("      %3dm  %-34.34s  %s\n", e.Minutes, qué, n)
		}
	}
	return 0
}

func main() {
	var (
		single  = flag.String("n", "", "una tarea, por slug o por id (acepta subcadena del slug)")
		save    = flag.String("guard", "", "¿el texto de este archivo puede salir a Jira? sale 1 si no")
		lint    = flag.String("lint", "", "¿este archivo de tarea está bien formado? frontmatter, id único, etapa, nodos y guard de la publicable. Sale 1 si no")
		stage   = flag.String("stage", "", "filtrar por etapa (p. ej. work)")
		withAll = flag.Bool("all", false, "incluir las archivadas")
		sprint  = flag.Bool("sprint", false, "el sprint activo, del snapshot de Jira (dice cuándo se tomó)")
		worklog = flag.Int("worklog", 0, "el tiempo registrado, agrupado por día: cuántos días mirar")
		asJSON  = flag.Bool("json", false, "salida en JSON")
		content = flag.Bool("content", false, "con -n -json, incluir también el borrador publicable")
	)
	flag.CommandLine.Parse(cliflags.Translate(os.Args[1:], cliflags.Legacy)) // los nombres de antes (lib/cliflags)
	env.LoadDefaults()

	if *save != "" {
		os.Exit(showGuard(*save, *asJSON))
	}
	if *lint != "" {
		os.Exit(showLint(*lint))
	}
	if *sprint {
		os.Exit(showSprint(*asJSON))
	}
	if *worklog > 0 {
		os.Exit(showWorklog(*worklog, *asJSON))
	}
	if *single != "" {
		os.Exit(showOne(*single, *asJSON, *content))
	}

	ts, err := all()
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(2)
	}
	var vis []Task
	for _, t := range ts {
		if !*withAll && t.Archived {
			continue
		}
		if *stage != "" && t.Stage != *stage {
			continue
		}
		vis = append(vis, t)
	}
	if *asJSON {
		_ = json.NewEncoder(os.Stdout).Encode(vis)
		return
	}
	fmt.Printf("\n  %d tarea(s)%s · de %d en total\n\n", len(vis),
		map[bool]string{true: "", false: " abiertas"}[*withAll], len(ts))
	for _, notice := range warnings(ts) {
		fmt.Printf("  ⚠ %s\n", notice)
	}
	for _, t := range vis {
		j := ""
		if len(t.Jira) > 0 {
			j = "  " + strings.Join(t.Jira, ",")
		}
		class := ""
		if t.Class == "proyecto" {
			class = " ·proyecto"
		}
		if lv := levelOf(t); lv != "creditop" {
			class += " ·" + lv
		}
		fmt.Printf("  #%-3d %-10s%s %s%s\n", t.ID, t.Stage, class, t.Title, j)
		fmt.Printf("       %s\n", t.Slug)
	}
	fmt.Println("\n  -n <slug|id> para una · -guard <archivo> antes de publicar · -json para encadenar")
}
