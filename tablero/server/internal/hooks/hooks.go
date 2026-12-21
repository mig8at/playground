// Package hooks son los hooks de Claude Code de my-tools (`.claude/settings.json`): reglas que
// estaban escritas como «acordate de correr X» y pasaron a ser automáticas, porque una regla que
// depende de que alguien se acuerde se olvida, sobre todo cuando olvidarla NO ROMPE NADA.
//
//	session-start      SessionStart · el catálogo de `make`, para que un modelo no decida que no puede
//	generated          PreToolUse (Write|Edit) · frena editar a mano un archivo GENERADO
//	destructive-tests  PreToolUse (Bash) · frena lo que puede recrear una base desde legacy-backend
//	index-guard        PreToolUse (Bash) · frena el `git add -A` y el commit sin rutas: el índice es de todas las sesiones
//	worktree-guard     PreToolUse (Bash) · en los repos de Creditop, ni copias (worktrees) ni cambiar de rama sobre trabajo abierto
//	vault-guard        PreToolUse (Bash|Read|Grep) · que una sesión no vea los valores del llavero personal
//	brand-name         PreToolUse (Write|Edit|Bash) · la compañía se escribe «Creditop», nunca con la «O» mayúscula
//	doc-header         PreToolUse (Write|Bash) · un .md nuevo de los artifacts de una tarea empieza con su encabezado
//	task-lint          PostToolUse (Write|Edit) · valida una tarea del tablero apenas se escribe
//	closeout           Stop · el cierre de sesión del tablero, sobre las tareas que ESTA sesión tocó
//	verify             Stop · los chequeos del código que ESTA sesión escribió (typecheck, go test, estilos)
//	chat-watch         Stop · si ESTA sesión sigue una conversación del chat y nadie espera su próximo mensaje, que lo rearme
//
// Nacieron como cinco scripts de Python en `.claude/hooks/` y pasaron a Go el 2026-09-23, comparados
// entrada por entrada contra esa versión. Los corre `.claude/hooks/run`, que compila el binario cuando
// cambia su código.
//
// ⚠ UN HOOK ROTO NO PUEDE IMPEDIR TRABAJAR: todo error interno sale 0 (o 1, que Claude Code muestra y no
// bloquea). Sólo un motivo de verdad sale 2.
package hooks

import (
	"creditop/my-tools/tablero/server/internal/ansi"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"creditop/my-tools/keyring/check"
	"creditop/my-tools/knowledge"
	"creditop/my-tools/lib/text"
)

// Env es lo que un hook necesita saber de afuera.
type Env struct {
	Root   string // la raíz de my-tools
	Home   string
	Stdin  io.Reader
	Stdout io.Writer
	Stderr io.Writer
	Today  func() string // la fecha local, YYYY-MM-DD
}

// Run corre el hook `name` y devuelve el código de salida.
func Run(name string, env Env) int {
	switch name {
	case "session-start":
		return SessionStart(env)
	case "generated":
		return Generated(env)
	case "destructive-tests":
		return DestructiveTests(env)
	case "index-guard":
		return IndexGuardHook(env)
	case "worktree-guard":
		return WorktreeGuard(env)
	case "vault-guard":
		return VaultGuard(env)
	case "brand-name":
		return BrandName(env)
	case "doc-header":
		return DocHeader(env)
	case "task-lint":
		return TaskLint(env)
	case "closeout":
		return Closeout(env)
	case "verify":
		return Verify(env)
	case "chat-watch":
		return ChatWatch(env)
	case "cockpit":
		return Cockpit(env)
	}
	fmt.Fprintf(env.Stderr, "(hook desconocido: %q; no se bloquea)\n", name)
	return 0
}

func readPayload(r io.Reader) (map[string]any, bool) {
	var payload map[string]any
	if err := json.NewDecoder(r).Decode(&payload); err != nil || payload == nil {
		return nil, false
	}
	return payload, true
}

func str(m map[string]any, key string) string {
	s, _ := m[key].(string)
	return s
}

func toolInput(payload map[string]any) map[string]any {
	in, _ := payload["tool_input"].(map[string]any)
	return in
}

// ── SessionStart ────────────────────────────────────────────────────────────────────────────────

const header = `# Herramientas de este repo (my-tools)

` + "`make <comando>`" + ` desde %s es la puerta única. Antes de decir que NO podés
acceder a algo, buscalo acá: casi todo ya está cableado.
Acá van SÓLO LOS NOMBRES (⚠ = escribe):
` + "`make`" + ` sin argumentos dice qué hace cada uno; ` + "`make | grep <x>`" + ` lo busca.
Una familia va junta: ` + "`tempo-{wall,pi}`" + ` es tempo-wall y tempo-pi.

La base, Loki, PostHog, Confluence, Jira y Slack se consultan por ` + "`bin/pg`" + ` (al final): leer es libre
y lo que escribe sin ` + "`--apply`" + ` sólo muestra. Canales e hilos de Slack: su MCP.

`

// contextBudget es lo que el hook puede imprimir sin que Claude Code lo corte. Por encima, el harness
// guarda la salida en un archivo y al contexto entra un PREVIEW de ~2 KB: medido el 2026-09-27, el
// catálogo con descripciones pesaba 28 KB y el modelo veía sólo el principio de «LO QUE SE USA TODOS
// LOS DÍAS» — ni canon, ni el harness, ni los conectores. El umbral exacto no está documentado: la salida
// más chica que se cortó pesaba 10.651 B (2026-12-21); 9 KB deja margen. La prueba mide lo fijo contra el
// Makefile real y `fitted` lo asegura al arrancar, con los avisos de ese momento.
const contextBudget = 9000

// catalogWidth es el ancho al que se envuelven los nombres de un grupo.
const catalogWidth = 100

// reTarget es un target documentado del Makefile: la misma forma que lee `listar` para imprimir la ayuda.
var reTarget = regexp.MustCompile(`(?m)^([a-z][a-zA-Z0-9_-]*):.*## @[a-z]+ (.*)$`)

// makeTargets: los targets que la ayuda lista, y si escriben (su descripción arranca con «⚠ ESCRIBE»).
func makeTargets(makefile string) map[string]bool {
	targets := map[string]bool{}
	for _, m := range reTarget.FindAllStringSubmatch(makefile, -1) {
		targets[m[1]] = strings.HasPrefix(m[2], "⚠ ESCRIBE")
	}
	return targets
}

/* compactCatalog deja del catálogo de `make` los grupos y los NOMBRES, en el orden en que la ayuda los
 * imprime, envueltos a lo ancho. Una línea de un grupo que no es un target —los `go run` de canon— queda
 * como está: son pocas y no hay otro lugar donde se lean.
 *
 * Por qué sólo nombres: las descripciones son el 90 % del peso (medido: 2,3 KB sin ellas, 8 KB cortadas a
 * 40 caracteres, y eso sin los conectores). Un nombre alcanza para saber que la herramienta EXISTE —que
 * es el error que este hook evita—; qué hace y con qué parámetros lo contesta `make` en una llamada. */
func compactCatalog(catalog string, targets map[string]bool) string {
	var out strings.Builder
	var group []string
	flush := func() {
		out.WriteString(wrapNames(foldFamilies(group, "-")))
		group = nil
	}
	for _, line := range strings.Split(catalog, "\n") {
		if fields := strings.Fields(line); strings.HasPrefix(line, "    ") && len(fields) > 0 {
			if writes, ok := targets[fields[0]]; ok {
				group = append(group, marked(fields[0], writes))
				continue
			}
		}
		flush()
		out.WriteString(line + "\n")
	}
	flush()
	return strings.TrimRightFunc(out.String(), text.IsSpace)
}

// familyMin: con menos nombres, juntarlos no ahorra y se lee peor.
const familyMin = 3

/* foldFamilies junta los nombres que empiezan igual: `tempo-wall`, `tempo-pi` y `tempo-test` son
 * `tempo-{wall,pi,test}`, en el lugar del primero. El prefijo y el separador de cada nombre eran un tercio del
 * catálogo. El ⚠ de uno que escribe queda adentro, pegado al suyo. */
func foldFamilies(names []string, sep string) []string {
	split := func(name string) (family, member string) {
		bare := strings.TrimPrefix(name, "⚠")
		family, member, ok := strings.Cut(bare, sep)
		if !ok {
			return "", ""
		}
		return family, marked(member, bare != name)
	}
	members := map[string][]string{}
	for _, name := range names {
		if family, member := split(name); family != "" {
			members[family] = append(members[family], member)
		}
	}
	var out []string
	for _, name := range names {
		family, _ := split(name)
		switch all := members[family]; {
		case family == "" || (len(all) > 0 && len(all) < familyMin):
			out = append(out, name)
		case len(all) >= familyMin:
			out = append(out, family+sep+"{"+strings.Join(all, ",")+"}")
			members[family] = nil // ya salió entera
		}
	}
	return out
}

func marked(name string, writes bool) string {
	if writes {
		return "⚠" + name
	}
	return name
}

// wrapNames pone los nombres en renglones de hasta catalogWidth, separados por « · ». Un nombre no se
// parte nunca, aunque tenga espacios («jira create»).
func wrapNames(names []string) string {
	var out, row strings.Builder
	for _, name := range names {
		if row.Len() > 0 && utf8.RuneCountInString(row.String())+3+utf8.RuneCountInString(name) > catalogWidth {
			out.WriteString(row.String() + "\n")
			row.Reset()
		}
		if row.Len() == 0 {
			row.WriteString("    " + name)
		} else {
			row.WriteString(" · " + name)
		}
	}
	if row.Len() > 0 {
		out.WriteString(row.String() + "\n")
	}
	return out.String()
}

// withoutColors saca las secuencias ANSI del help de `make`: en la terminal son color, en contexto ruido.
func withoutColors(s string) string { return ansi.Strip(s) }

/* SessionStart le dice al modelo qué herramientas tiene, sin que nadie se acuerde de correr `make`.
 *
 * EL PROBLEMA QUE RESUELVE: my-tools ya tiene acceso a Loki, a Redash, a las cuatro bases de datos
 * y a Confluence — pero un modelo que no corre `make` no se entera, **decide que no puede** y contesta
 * suponiendo. Falla en silencio y hacia el lado peor: inventar en vez de mirar.
 *
 * POR QUÉ UN HOOK Y NO UNA LÍNEA EN CLAUDE.md: este catálogo se genera del propio Makefile. Escrito a
 * mano, se desincroniza el día que agregás un target y nadie lo nota. Sin matcher en settings.json,
 * así que también entra al reanudar y DESPUÉS DE COMPACTAR — que es cuando más se olvida. Para
 * SessionStart el stdout entra como texto plano al contexto. */
func SessionStart(env Env) int {
	// Los accesos corren mientras se arma el catálogo: el aviso no suma tiempo al arranque.
	access := make(chan string, 1)
	go func() { access <- accessSection() }()
	_, out, _, err := run(env.Root, 20*time.Second, "make")
	if err != nil {
		fmt.Fprintf(env.Stderr, "(no se pudo listar las herramientas: %s)\n", err)
		return 0
	}
	catalog := strings.TrimRightFunc(withoutColors(out), text.IsSpace)
	if catalog == "" {
		return 0
	}
	// Sin el Makefile legible no se sabe qué línea es un target: sale el catálogo entero, que es peor
	// (lo corta el harness) pero no miente.
	if makefile, err := os.ReadFile(filepath.Join(env.Root, "Makefile")); err == nil {
		catalog = compactCatalog(catalog, makeTargets(string(makefile)))
	}
	fmt.Fprint(env.Stdout, fitted([]section{
		{text: strings.TrimRight(fmt.Sprintf(header, env.Root), "\n") + "\n\n" + strings.TrimLeft(catalog, "\n")},
		{text: connectorCatalog(env.Root), short: "  CONECTORES — `bin/pg help` los lista"},
		{text: knowledgeSection(env.Root), short: "  CONOCIMIENTO LOCAL — `make knowledge-map` lista los temas de knowledge/ · `make knowledge-search Q='…'`"},
		{text: <-access, short: "  KEYRING — hay muchos avisos de acceso para el arranque: corré `make keyring`"},
		{text: cockpitSection(env.Home)},
		{text: staleSection(env.Root), short: "  SIN COMMITEAR — hay cambios viejos de otras sesiones (`git status`): no los toques sin preguntarle a Miguel"},
	}, contextBudget))
	return 0
}

// section es un bloque del arranque; short, lo que queda de él si no entra todo.
type section struct{ text, short string }

/* fitted junta las secciones y, si pasan del tope, cambia por su versión corta las que haga falta, empezando por la
 * más pesada. Pasarse no recorta el final: Claude Code guarda todo en un archivo y deja 2 KB, así que un aviso de más
 * se llevaba el catálogo entero. */
func fitted(sections []section, budget int) string {
	for {
		var b strings.Builder
		largest := -1
		for i, s := range sections {
			if s.text == "" {
				continue
			}
			if b.Len() > 0 {
				b.WriteString("\n")
			}
			b.WriteString(s.text + "\n")
			if s.short != "" && len(s.text) > len(s.short) && (largest < 0 || len(s.text) > len(sections[largest].text)) {
				largest = i
			}
		}
		if b.Len() <= budget || largest < 0 {
			return b.String()
		}
		sections[largest].text = sections[largest].short
	}
}

// accessWait es el tope de cada sonda de accesos al arrancar: sin VPN, un DNS o un `aws sts` no pueden
// dejar la sesión esperando.
const accessWait = 4 * time.Second

/* accessSection: a qué hay acceso ahora (VPN, AWS, sesiones de asesor) y qué vence pronto, desde
 * `keyring/check`. Existe porque sin VPN «no tengo acceso» y «no estoy conectado» se leen igual: el
 * 2026-09-28 un curl a dev murió por DNS y se supo recién al ver el error. Sólo los grupos rápidos; las
 * bases, los logs y los servicios los contesta `make keyring`. */
func accessSection() string {
	probes, _ := check.Select(check.Quick) // los grupos rápidos existen siempre
	return check.Brief(check.Run(probes, accessWait))
}

// knowledgeSection sólo lee archivos del taller. El arranque nunca sincroniza Canon.
func knowledgeSection(root string) string {
	library, err := knowledge.Open(filepath.Join(root, "knowledge"))
	if err != nil {
		return "  CONOCIMIENTO LOCAL — " + err.Error() + "\n    El código y las fuentes disponibles permiten continuar."
	}
	return formatKnowledge(library)
}

func formatKnowledge(library knowledge.Library) string {
	var out strings.Builder
	fmt.Fprintf(&out, "  CONOCIMIENTO LOCAL — %d tema(s), en knowledge/ (editable, versionado y sin red)\n", len(library.Topics))
	out.WriteString("    buscá: `make knowledge-search Q='…'` · leé: `make knowledge-read ID=tema` · títulos: `make knowledge-map` · por pregunta: CREDITOP.md\n")
	// Sólo los ids, pero todos: con el título entraban 30 de 66, en orden alfabético, y de la D en adelante no se veía ninguno.
	ids := make([]string, 0, len(library.Topics))
	for _, topic := range library.Topics {
		ids = append(ids, topic.ID)
	}
	out.WriteString(wrapNames(foldFamilies(ids, "-")))
	out.WriteString("    Canon no es de my-tools, es del equipo: `playground canon search|read`. No hace falta para trabajar acá.")
	return out.String()
}

// pgCommand es lo que el catálogo usa de `pg help --json`.
type pgCommand struct {
	Name    string `json:"name"`
	Summary string `json:"summary"`
	Write   bool   `json:"write"`
	NoTool  bool   `json:"no_tool"`
}

// connectorCatalog es la lista de `bin/pg`, sacada del propio binario: la misma que su ayuda. Si pg no compila, no hay lista —y el catálogo de `make` sale igual—.
func connectorCatalog(root string) string {
	_, out, _, err := run(root, 60*time.Second, filepath.Join(root, "bin", "pg"), "help", "--json")
	if err != nil {
		return ""
	}
	var cmds []pgCommand
	if json.Unmarshal([]byte(out), &cmds) != nil || len(cmds) == 0 {
		return ""
	}
	// Como los targets: sólo nombres, porque `bin/pg help` los describe.
	names := make([]string, 0, len(cmds))
	for _, c := range cmds {
		names = append(names, marked(c.Name, c.Write))
	}
	return "  CONECTORES   (bin/pg help · ⚠ = escribe: sin --apply sólo muestra)\n" +
		strings.TrimRight(wrapNames(foldFamilies(names, " ")), "\n")
}

// ── PreToolUse: generados ───────────────────────────────────────────────────────────────────────

// generatedFiles: archivo generado → con qué se regenera. Un archivo generado suele decir «no lo edites
// a mano», y eso es una regla escrita: se puede violar sin que nada falle, y la próxima regeneración
// borra el cambio en silencio. Un PreToolUse con exit 2 IMPIDE la escritura y devuelve el motivo.
//
// Hoy no hay ninguno: el único era el índice de logs del trazador, que se retiró el 2026-10-13. El hook queda
// para el próximo archivo generado que se versione.
var generatedFiles = []struct{ path, command string }{}

// asPosix es `pathlib.Path(p).as_posix()`: sin barras repetidas, sin `.` sueltos y sin barra final.
func asPosix(p string) string {
	ps := parts(p)
	if len(ps) == 0 {
		return "."
	}
	return joinParts(ps)
}

// Generated frena editar a mano un archivo que se regenera.
func Generated(env Env) int {
	payload, ok := readPayload(env.Stdin)
	if !ok {
		return 0
	}
	target := str(toolInput(payload), "file_path")
	if target == "" {
		return 0
	}
	posix := asPosix(target)
	for _, g := range generatedFiles {
		if strings.HasSuffix(posix, g.path) {
			fmt.Fprintf(env.Stderr, "✋ `%s` es un archivo GENERADO: editarlo a mano se pierde en la próxima "+
				"regeneración, sin aviso.\n   Para cambiar su contenido, cambiá la FUENTE y regeneralo:\n     %s\n", g.path, g.command)
			return 2
		}
	}
	return 0
}

// ── PreToolUse: tests destructivos ──────────────────────────────────────────────────────────────

// DestructiveTests: ver `destructive.go`.
func DestructiveTests(env Env) int {
	payload, ok := readPayload(env.Stdin)
	if !ok {
		return 0
	}
	if tool, present := payload["tool_name"]; present && tool != nil && tool != "Bash" {
		return 0
	}
	cmd := str(toolInput(payload), "command")
	reasons := Guard(cmd, str(payload, "cwd"), env.Home)
	if len(reasons) == 0 {
		return 0
	}
	fmt.Fprint(env.Stderr, "⛔ Bloqueado por el hook destructive-tests (tablero/server/internal/hooks/destructive.go · CLAUDE.md §«La suite de PHPUnit de "+
		"legacy-backend NO se corre entera»):\n")
	for _, r := range reasons {
		fmt.Fprintf(env.Stderr, "  ✗ %s\n", r)
	}
	return 2
}

// ── PostToolUse: lint de la tarea ───────────────────────────────────────────────────────────────

// suffix es `pathlib.Path(p).suffix`: la extensión del nombre, sin contar el punto de un archivo oculto.
func suffix(p string) string {
	n := name(p)
	if i := strings.LastIndex(n, "."); i > 0 && i < len(n)-1 {
		return n[i:]
	}
	return ""
}

/* TaskLint valida un archivo de tarea del tablero apenas se escribe.
 *
 * EL PROBLEMA: el frontmatter de una tarea no falla en ningún lado. Una etapa inventada no cae en
 * ninguna columna; un id repetido hace que una tarea PISE a la otra; y un texto con rutas o repos
 * debajo de «## Tarea (publicable)» sale a Jira. Las cuatro pasaron (27/8 y 14/9) y nadie se enteró.
 *
 * Si lo escrito es `tablero/tasks/<slug>/task.md`, corre `tasks -lint`, la fuente única de esas
 * reglas. Si es un `.md` suelto en `tablero/data/` —donde vivían las tareas hasta el 2026-09-23—, lo
 * frena: una sesión con el mapa viejo recrearía ahí una tarea que ya nadie lee. Un PostToolUse no
 * puede bloquear, pero con exit 2 su stderr vuelve al modelo como error. */
func TaskLint(env Env) int {
	payload, ok := readPayload(env.Stdin)
	if !ok {
		return 0
	}
	target := str(toolInput(payload), "file_path")
	dir := parent(target)
	if suffix(target) == ".md" && name(dir) == "data" && name(parent(dir)) == "tablero" {
		fmt.Fprintf(env.Stderr, "✗ %s quedó suelto en tablero/data/, donde las tareas vivían hasta el "+
			"2026-09-23. Hoy una tarea es una carpeta: tablero/tasks/<slug>/task.md, con su "+
			"context.jsonl y su artifacts/ al lado (tablero/CLAUDE.md). Movelo ahí.\n", name(target))
		return 2
	}
	if name(target) != "task.md" || name(parent(dir)) != "tasks" || name(parent(parent(dir))) != "tablero" {
		return 0
	}
	server := filepath.Join(env.Root, "tablero", "server")
	// ⚠ Si esta carpeta no existe el hook sale 0 SIN AVISAR. Así estuvo apagado desde el 2026-09-23 (fase
	// 3 del código en inglés): la carpeta pasó de `cmd/tareas` a `cmd/tasks` y la ruta quedó vieja.
	if _, err := os.Stat(target); err != nil || !isDir(filepath.Join(server, "cmd", "tasks")) {
		return 0
	}
	code, _, stderr, err := run(server, 60*time.Second, "go", "run", "./cmd/tasks", "-lint", target)
	if err != nil {
		return 0
	}
	if code == 1 {
		fmt.Fprint(env.Stderr, strings.TrimRightFunc(stderr, text.IsSpace)+"\n"+
			"Arreglalo ahora: la regla de cada campo está en tablero/TASK-TEMPLATE.md.\n")
		return 2
	}
	return 0
}

// run corre un comando con tope de tiempo y devuelve su código, stdout y stderr. El error es sólo el de
// no haber podido correrlo (no existe, se pasó del tope).
func run(dir string, timeout time.Duration, name string, args ...string) (int, string, string, error) {
	cmd := exec.Command(name, args...)
	cmd.Dir = dir
	var stdout, stderr strings.Builder
	cmd.Stdout, cmd.Stderr = &stdout, &stderr
	if err := cmd.Start(); err != nil {
		return 0, "", "", err
	}
	done := make(chan error, 1)
	go func() { done <- cmd.Wait() }()
	select {
	case err := <-done:
		if err != nil {
			if exit, ok := err.(*exec.ExitError); ok {
				return exit.ExitCode(), stdout.String(), stderr.String(), nil
			}
			return 0, "", "", err
		}
		return 0, stdout.String(), stderr.String(), nil
	case <-time.After(timeout):
		_ = cmd.Process.Kill()
		<-done
		return 0, "", "", fmt.Errorf("se pasó de %s", timeout)
	}
}
