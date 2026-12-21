// knowledge: catálogo, búsqueda, lectura y comprobación local. No necesita un servidor.
package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"creditop/my-tools/connectors/atlassian"
	"creditop/my-tools/connectors/repos"
	"creditop/my-tools/knowledge"
)

func main() { os.Exit(run(os.Args[1:])) }

// usage: la ayuda (stdout y 0 con `help`, `-h`, `--help` o sin argumentos; tools/CLAUDE.md §«La ayuda de un CLI no
// arranca nada»). Se llega también por `bin/knowledge <modo>` y por los `make knowledge-*`.
const usage = `knowledge — la biblioteca local (knowledge/): catálogo, búsqueda, lectura y comprobación contra main. Sin servidor.

  knowledge map                         los temas, con su resumen
  knowledge search <consulta>           las secciones que la contestan, por significado y por palabras (las 10 primeras)
        [--limit N] (0: todas) [--words | --meaning] [-v: cómo buscó]
  knowledge read <tema[#ancla]>         un tema o una sección
  knowledge check [-v]                  las fuentes contra origin/main de los clones sólo-main, sin fetch: lo que cambió
                                        y un resumen (-v: también las que no cambiaron). Sale 1 si alguna cambió.
                                        Después, las páginas de Confluence que cambiaron desde el último barrido (red,
                                        no cambia la salida; --offline lo salta). --json trae sólo las fuentes git
  knowledge confluence [--since AAAA-MM-DD] [--space K] [--all]   las páginas de Confluence modificadas contra el
                                        registro (confluence-reviewed.json): cambiadas de texto, con las secciones que
                                        respaldan, nuevas, retocadas e iguales (red). Sale 1 si no pudo mirar
  knowledge touch repo:ruta… | repo:a..b   las secciones que respaldan esos archivos (o lo que cambió entre dos refs)
  knowledge affects --files f.json --sections s.json   qué secciones toca de verdad un cambio (lo usa drift.py)
  knowledge clones                      el estado de cada clon de main, sin red
  knowledge fetch                       trae main a los clones sólo-main (red)

  cualquiera con --json: la salida en JSON (check y search, enteras) · --root <my-tools> (por defecto .)
  Las opciones van antes o después de la consulta.
`

// modes: los modos que existen, para decir «no conozco X» antes de abrir la biblioteca.
var modes = map[string]bool{"map": true, "search": true, "read": true, "check": true, "touch": true, "affects": true, "fetch": true, "clones": true, "confluence": true}

/* parseInterspersed: el flag de Go se detiene en el primer argumento suelto, así que `search 'x' --words` buscaba
 * «x --words» (2026-12-12). Se parsea de a tramos: las opciones valen antes y después de la consulta. */
func parseInterspersed(fs *flag.FlagSet, args []string) ([]string, error) {
	var rest []string
	for {
		if err := fs.Parse(args); err != nil {
			return nil, err
		}
		args = fs.Args()
		if len(args) == 0 {
			return rest, nil
		}
		if args[0] == "--" {
			return append(rest, args[1:]...), nil
		}
		rest = append(rest, args[0])
		args = args[1:]
	}
}

func run(args []string) int {
	if len(args) == 0 || args[0] == "help" || args[0] == "-h" || args[0] == "--help" {
		fmt.Print(usage)
		return 0
	}
	if !modes[args[0]] {
		fmt.Fprintf(os.Stderr, "no conozco «%s» · knowledge help\n", args[0])
		return 2
	}
	fs := flag.NewFlagSet("knowledge", flag.ContinueOnError)
	fs.SetOutput(os.Stderr)
	fs.Usage = func() {} // el error ya lo dice flag; la ayuda entera sale sólo si se pide (-h)
	asJSON := fs.Bool("json", false, "salida JSON")
	wordsOnly := fs.Bool("words", false, "search: sólo por palabras, sin el modelo de significado")
	meaningOnly := fs.Bool("meaning", false, "search: sólo por significado (para comparar)")
	verbose := fs.Bool("v", false, "search: decir cómo buscó y cuánto tardó · check: también las fuentes sin cambios")
	limit := fs.Int("limit", 10, "search: cuántas secciones mostrar (0: todas)")
	root := fs.String("root", ".", "raíz de my-tools")
	filesPath := fs.String("files", "", "affects: las fuentes cambiadas de una corrida (el files.json que arma drift.py)")
	sectionsPath := fs.String("sections", "", "affects: sus secciones con la prosa y sus fuentes (lo arma drift.py)")
	offline := fs.Bool("offline", false, "check: sin mirar Confluence (no sale a la red)")
	since := fs.String("since", "", "confluence: desde esta fecha, AAAA-MM-DD (por defecto, el último barrido del registro)")
	space := fs.String("space", "", "confluence: sólo este espacio, por su clave")
	all := fs.Bool("all", false, "confluence: también las páginas iguales a lo leído")
	positional, err := parseInterspersed(fs, args[1:])
	if err != nil {
		if err == flag.ErrHelp {
			fmt.Print(usage)
			return 0
		}
		fmt.Fprintln(os.Stderr, "knowledge help: la ayuda")
		return 2
	}
	limitSet := false
	fs.Visit(func(f *flag.Flag) { limitSet = limitSet || f.Name == "limit" })
	l, err := knowledge.Open(filepath.Join(*root, "knowledge"))
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		return 1
	}
	printJSON := func(v any) { json.NewEncoder(os.Stdout).Encode(v) }
	switch args[0] {
	case "map":
		if *asJSON {
			printJSON(l.Topics)
			return 0
		}
		fmt.Printf("Conocimiento local · %d tema(s) · sin consultas a Canon\n", len(l.Topics))
		for _, t := range l.Topics {
			fmt.Printf("  %s · %s\n    %s\n", t.ID, t.Title, t.Summary)
		}
	case "search":
		q := strings.Join(positional, " ")
		if strings.TrimSpace(q) == "" {
			fmt.Fprintln(os.Stderr, "falta la consulta")
			return 2
		}
		hits, how := search(l, *root, q, *wordsOnly, *meaningOnly)
		if *verbose {
			fmt.Fprintln(os.Stderr, how)
		}
		/* Con tope (2026-12-12: «monto listado» devolvía 141 secciones). Las primeras son las que mejor contestan. El
		 * JSON va entero salvo que se pida --limit: quien lo lee por programa no ve un «… N más». */
		shown := hits
		if *limit > 0 && len(hits) > *limit && (!*asJSON || limitSet) {
			shown = hits[:*limit]
		}
		if *asJSON {
			printJSON(shown)
			return 0
		}
		for _, h := range shown {
			fmt.Printf("  %s · %s\n", h.ID, h.Title)
		}
		if more := len(hits) - len(shown); more > 0 {
			fmt.Printf("  … %d más (--limit 0 para verlas todas, o una consulta más precisa)\n", more)
		}
		if len(hits) == 0 {
			fmt.Println("Sin coincidencias locales. Comprobá el código y las fuentes; la ausencia de contexto no prueba ausencia de comportamiento.")
		}
	case "read":
		if len(positional) != 1 {
			fmt.Fprintln(os.Stderr, "falta una referencia <tema[#sección]>")
			return 2
		}
		t, err := l.Read(positional[0])
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			return 1
		}
		if *asJSON {
			printJSON(t)
			return 0
		}
		fmt.Printf("# %s\n\n%s\n", t.Title, t.Intro)
		for _, s := range t.Sections {
			fmt.Printf("\n## %s\n\n%s\n", s.Title, s.Text)
		}
		fmt.Printf("\nFuentes: knowledge/%s/sources.json · revisión registrada: %s\n", t.ID, t.ReviewedAt)
	case "clones":
		/* El estado de cada clon de main, sin red: si sigue main, de cuándo es su último commit y cuándo se trajo. Lo
		 * muestra la app Knowledge a la derecha (Miguel, 2026-12-10: Code no los lista, son de Knowledge). */
		cs := mainClones(repos.New(filepath.Join(*root, "tools")), l)
		if *asJSON {
			printJSON(cs)
			return 0
		}
		for _, c := range cs {
			switch {
			case c.Dir == "":
				fmt.Printf("  · %s: sin clon de main (se lee del clon de trabajo)\n", c.Alias)
			case !c.HasMain:
				fmt.Printf("  ✗ %s: no tiene origin/main\n", c.Alias)
			default:
				fmt.Printf("  %s %s · %s · rama %s · %d fuentes · traído %s\n", map[bool]string{true: "✓", false: "·"}[c.Sources > 0], c.Alias, c.Head, c.Branch, c.Sources, c.Fetched)
			}
		}
	case "fetch":
		/* Trae main a los clones de `main_clones`  de los repos que cita la biblioteca. Un repo sin
		 * clon ahí no se toca: su clon de trabajo tiene ramas y stashes de otras sesiones. */
		client := repos.New(filepath.Join(*root, "tools"))
		seen := map[string]bool{}
		for _, t := range l.Topics {
			for _, s := range t.Sources {
				seen[s.Repo] = true
			}
		}
		aliases := make([]string, 0, len(seen))
		for a := range seen {
			aliases = append(aliases, a)
		}
		sort.Strings(aliases)
		bad := 0
		for _, alias := range aliases {
			dir := client.MainRoot(alias)
			if !isMainClone(client, alias, dir) {
				fmt.Printf("  · %s: sin clon en main_clones, no se toca (%s)\n", alias, dir)
				continue
			}
			/* Con tope: el 2026-11-25 un fetch de form-service quedó 3,5 h colgado en una conexión HTTPS muerta (la Mac
			 * durmió) y el vigía de Knowledge no volvió a mirar main en toda la noche. 3 minutos por repo como máximo, y
			 * git corta si la conexión baja de 1 KB/s durante 60 s. */
			git := func(args ...string) *exec.Cmd {
				ctx, cancel := context.WithTimeout(context.Background(), 3*time.Minute)
				_ = cancel // se libera al terminar el proceso; el tope es lo que importa
				full := append([]string{"-c", "http.lowSpeedLimit=1000", "-c", "http.lowSpeedTime=60"}, args...)
				cmd := exec.CommandContext(ctx, "git", full...)
				cmd.WaitDelay = 5 * time.Second
				return cmd
			}
			out, err := git("-C", dir, "fetch", "-q", "origin").CombinedOutput()
			if err != nil && httpsViaGH(dir) {
				/* Por SSH puede entrar una llave de otra cuenta de GitHub sin acceso a la org (2026-11-24: la personal,
				 * con «Repository not found»). httpsViaGH le deja al clon la regla para ir por HTTPS con la sesión de `gh`
				 * y se reintenta igual. */
				out, err = git("-C", dir, "fetch", "-q", "origin").CombinedOutput()
			}
			if err != nil {
				bad++
				fmt.Printf("  ✗ %s: %s\n", alias, strings.TrimSpace(string(out)))
				continue
			}
			/* Los clones sólo-main son parciales (`blob:none`): el primer `git grep` sobre main baja el contenido de los
			 * archivos de a uno y tardaba ~24 s por búsqueda en Wally. Se baja acá, una vez, con una búsqueda que no
			 * encuentra nada; después cada búsqueda tarda centésimas. Va por el mismo camino que el fetch (origin, con la
			 * regla del clon): si el contenido no baja, `check` da por perdidas fuentes que siguen en main (343 el
			 * 2026-11-24). */
			_ = git("-C", dir, "grep", "-q", "-F", "-e", "knowledge fetch: texto que no existe en ningún repo", "FETCH_HEAD").Run()
			head, _ := exec.Command("git", "-C", dir, "log", "-1", "--format=%h · %cr", "FETCH_HEAD").Output()
			fmt.Printf("  ✓ %s · %s\n", alias, strings.TrimSpace(string(head)))
		}
		if bad > 0 {
			return 1
		}
	case "check":
		states, err := l.Check(repos.New(filepath.Join(*root, "tools")))
		if *asJSON {
			printJSON(states)
		} else {
			printCheck(states, repos.New(filepath.Join(*root, "tools")), *verbose)
			printConfluence(l, filepath.Join(*root, "knowledge"), *offline)
		}
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			return 1
		}
	case "confluence":
		r, err := confluenceReport(l, filepath.Join(*root, "knowledge"), *since, *space, 2*time.Minute)
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			return 2
		}
		if *asJSON {
			printJSON(r)
		} else {
			fmt.Print(r.Text(*all))
			fmt.Println(r.Summary())
		}
		if r.Error != "" && len(r.Pages) == 0 {
			return 1
		}
	case "affects":
		/* Qué secciones de una corrida toca de verdad el cambio de sus fuentes (la deriva por símbolo y por nombres,
		 * knowledge/symbols.go). Lo usa el paquete del triaje: lo que no toca se salta el triaje y va directo a la
		 * segunda mirada. Sin red: lee los objetos de los clones de main. */
		if *filesPath == "" || *sectionsPath == "" {
			fmt.Fprintln(os.Stderr, "faltan --files y --sections (los arma drift.py paquete)")
			return 2
		}
		var files []knowledge.DriftSource
		var sections map[string]knowledge.DriftSection
		for path, v := range map[string]any{*filesPath: &files, *sectionsPath: &sections} {
			raw, err := os.ReadFile(path)
			if err == nil {
				err = json.Unmarshal(raw, v)
			}
			if err != nil {
				fmt.Fprintln(os.Stderr, path+":", err)
				return 1
			}
		}
		sources := map[string]knowledge.DriftSource{}
		for _, f := range files {
			sources[f.Repo+":"+f.Path] = f
		}
		read := func(dir, obj string) (string, bool) {
			out, err := exec.Command("git", "-C", dir, "cat-file", "-p", obj).Output()
			return string(out), err == nil
		}
		res := knowledge.SectionsDrift(l, sources, sections, read)
		if *asJSON {
			printJSON(res)
			return 0
		}
		ids := make([]string, 0, len(res))
		for id := range res {
			ids = append(ids, id)
		}
		sort.Strings(ids)
		skip := 0
		for _, id := range ids {
			if !res[id].Affected {
				skip++
				fmt.Printf("  no toca · %s\n      %s\n", id, res[id].Why)
			}
		}
		fmt.Printf("%d sección(es) · %d no las toca el cambio de sus fuentes\n", len(res), skip)
	case "touch":
		/* Las secciones que respaldan estos archivos. Cada argumento es `repo:ruta` (un archivo) o
		 * `repo:a..b` (lo que cambió entre dos refs del clon: «¿qué releo después de este merge?»). */
		client := repos.New(filepath.Join(*root, "tools"))
		var files []knowledge.RepoFile
		for _, arg := range positional {
			repo, rest, ok := strings.Cut(arg, ":")
			alias := knowledge.AliasOf(client, repo)
			if !ok || alias == "" {
				fmt.Fprintf(os.Stderr, "«%s» no es repo:ruta ni repo:a..b con un repo de tools/repos.json\n", arg)
				return 2
			}
			if a, b, isRange := strings.Cut(rest, ".."); isRange {
				for _, path := range knowledge.ChangedBetween(client.MainRoot(alias), a, b) {
					files = append(files, knowledge.RepoFile{Repo: alias, Path: path})
				}
				continue
			}
			files = append(files, knowledge.RepoFile{Repo: alias, Path: rest})
		}
		if len(files) == 0 {
			fmt.Fprintln(os.Stderr, "faltan archivos: repo:ruta… o repo:a..b")
			return 2
		}
		touched := l.Touched(files)
		if *asJSON {
			printJSON(touched)
			return 0
		}
		fmt.Printf("%d archivo(s) · %d sección(es) los citan como fuente\n", len(files), len(touched))
		for _, t := range touched {
			fmt.Printf("  %s · %s\n      por: %s\n", t.ID, t.Title, strings.Join(t.Files, ", "))
		}
		if len(touched) == 0 {
			fmt.Println("Ninguna sección cita esos archivos. No prueba que no haya contexto: probá make knowledge-search.")
		}
	}
	return 0
}

/* printCheck: por defecto sólo lo que NO está sin cambios, y un resumen (2026-12-12: eran 1.751 líneas y las 13
 * cambiadas quedaban entre 1.737 «unchanged»; un agente veía un muro o cortaba la salida y las perdía). Con -v, todas.
 * Cierra con el commit y la fecha del main contra el que se comparó cada repo: un clon sin fetch da MENOS cambios sin
 * avisar, y la fecha es lo que lo delata. */
func printCheck(states []knowledge.SourceState, client *repos.Client, verbose bool) {
	fmt.Println("Comprobación contra el main de origin de los clones sólo-main en disco; no hace fetch ni certifica despliegues.")
	count := map[string]int{}
	type repoRef struct{ repo, ref string }
	perRepo := map[repoRef]int{}
	for _, s := range states {
		count[s.State]++
		if s.Ref != "" {
			perRepo[repoRef{s.Repo, s.Ref}]++
		}
		if verbose || s.State != "unchanged" {
			fmt.Printf("  %s · %s · %s/%s · %s\n", s.State, s.Topic, s.Repo, s.Path, s.Detail)
		}
	}
	parts := []string{fmt.Sprintf("%d sin cambios", count["unchanged"]), fmt.Sprintf("%d cambiadas", count["changed"])}
	for _, st := range []string{"missing", "invalid", "unavailable"} {
		if count[st] > 0 {
			parts = append(parts, fmt.Sprintf("%d %s", count[st], st))
		}
	}
	fmt.Printf("%d fuentes · %s\n", len(states), strings.Join(parts, " · "))
	keys := make([]repoRef, 0, len(perRepo))
	for k := range perRepo {
		keys = append(keys, k)
	}
	sort.Slice(keys, func(i, j int) bool { return keys[i].repo < keys[j].repo })
	if len(keys) > 0 {
		fmt.Println("main contra el que se comparó (si es viejo: make knowledge-check FETCH=1):")
	}
	for _, k := range keys {
		when := ""
		if out, err := exec.Command("git", "-C", client.MainRoot(k.repo), "log", "-1", "--format=%h · %cs", k.ref).Output(); err == nil {
			when = strings.TrimSpace(string(out))
		}
		fmt.Printf("  %s · %s %s · %d fuente(s)\n", k.repo, k.ref, when, perRepo[k])
	}
	if !verbose && count["unchanged"] > 0 {
		fmt.Println("Todas las fuentes, una por línea: -v (make knowledge-check V=1) o --json.")
	}
}

/* httpsViaGH deja en el `.git/config` de un clon de main la regla para que GitHub se lea por HTTPS con la sesión de `gh`
 * (la misma que ya tenían 36 de los 38 clones el 2026-12-10) y dice si cambió algo, o sea si vale la pena reintentar.
 *
 * ⚠ Tiene que quedar escrita en el clon: pasada con `-c` (o por GIT_CONFIG_COUNT) git la lista pero no reescribe la URL
 * (medido el 2026-12-10 con `remote get-url` y GIT_TRACE en git 2.50: seguía yendo por SSH). El rodeo anterior la pasaba
 * con `-c` y nunca salió por HTTPS; no se notaba porque los clones ya traían la regla. Escrita en el clon también la
 * usa la bajada del contenido de los archivos (el clon es parcial y la pide a origin), que una URL suelta no cubre. */
func httpsViaGH(dir string) bool {
	const rule = "url.https://github.com/Creditop-SAS/.insteadOf"
	const helper = "credential.https://github.com.helper"
	raw, _ := exec.Command("git", "-C", dir, "config", "--local", "--get", "remote.origin.url").Output()
	if !strings.Contains(strings.ToLower(string(raw)), "github.com") {
		return false
	}
	changed := false
	if exec.Command("git", "-C", dir, "config", "--local", "--get", rule).Run() != nil {
		for _, prefix := range []string{"git@github.com:Creditop-SAS/", "git@github.com-mig:Creditop-SAS/"} {
			_ = exec.Command("git", "-C", dir, "config", "--local", "--add", rule, prefix).Run()
		}
		changed = true
	}
	if out, _ := exec.Command("git", "-C", dir, "config", "--local", "--get-all", helper).Output(); !strings.Contains(string(out), "gh auth git-credential") {
		// un helper vacío primero borra los que vienen de afuera (el llavero de macOS); después, el de gh
		_ = exec.Command("git", "-C", dir, "config", "--local", "--add", helper, "").Run()
		_ = exec.Command("git", "-C", dir, "config", "--local", "--add", helper, "!gh auth git-credential").Run()
		changed = true
	}
	return changed
}

// Clone es un clon de main_clones (o un repo citado que no tiene uno) y su estado, leído sin red.
type Clone struct {
	Alias     string `json:"alias"`
	Dir       string `json:"dir,omitempty"`       // vacío: la biblioteca lo cita pero no tiene clon de main
	Sources   int    `json:"sources"`             // cuántas fuentes de la biblioteca son de este repo (0: no se trae)
	Branch    string `json:"branch,omitempty"`    // la rama local (main, salvo que alguien la cambió)
	HasMain   bool   `json:"has_main"`            // si tiene origin/main, lo único que lee knowledge
	Head      string `json:"head,omitempty"`      // origin/main, corto
	Committed string `json:"committed,omitempty"` // la fecha de ese commit
	Fetched   string `json:"fetched,omitempty"`   // la última vez que se trajo (la fecha de FETCH_HEAD)
}

func mainClones(client *repos.Client, l knowledge.Library) []Clone {
	sources := map[string]int{}
	for _, t := range l.Topics {
		for _, s := range t.Sources {
			sources[s.Repo]++
		}
	}
	byDir := map[string]*Clone{}
	var out []Clone
	for alias, n := range sources {
		dir := client.MainRoot(alias)
		if !isMainClone(client, alias, dir) {
			out = append(out, Clone{Alias: alias, Sources: n})
			continue
		}
		if c, ok := byDir[dir]; ok {
			c.Sources += n
			continue
		}
		byDir[dir] = &Clone{Alias: alias, Dir: dir, Sources: n}
	}
	// los clones que la biblioteca no cita: están, pero `fetch` no los trae
	if root := client.MainClonesDir(); root != "" {
		entries, _ := os.ReadDir(root)
		for _, e := range entries {
			dir := filepath.Join(root, e.Name())
			if _, err := os.Stat(filepath.Join(dir, ".git")); err != nil || byDir[dir] != nil {
				continue
			}
			byDir[dir] = &Clone{Alias: e.Name(), Dir: dir}
		}
	}
	for _, c := range byDir {
		if b, err := exec.Command("git", "-C", c.Dir, "symbolic-ref", "--quiet", "--short", "HEAD").Output(); err == nil {
			c.Branch = strings.TrimSpace(string(b))
		}
		if b, err := exec.Command("git", "-C", c.Dir, "log", "-1", "--format=%h %cI", "refs/remotes/origin/main").Output(); err == nil {
			if f := strings.Fields(string(b)); len(f) == 2 {
				c.HasMain, c.Head, c.Committed = true, f[0], f[1]
			}
		}
		if st, err := os.Stat(filepath.Join(c.Dir, ".git", "FETCH_HEAD")); err == nil {
			c.Fetched = st.ModTime().Format(time.RFC3339)
		}
		out = append(out, *c)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Alias < out[j].Alias })
	return out
}

/* isMainClone: si `dir` es un clon de main_clones, al que se le puede hacer fetch sin tocar el trabajo de nadie. No
 * alcanza con que MainRoot devuelva algo distinto del clon de trabajo: creditop-db-toolkit SÓLO tiene clon en
 * main_clones, así que su clon «de trabajo» es esa misma carpeta, y `fetch` lo saltaba («sin clon, no se toca»). Se
 * clonó el 2026-11-25 y nunca se trajo: la biblioteca leía sus 6 fuentes contra un main de dos semanas (2026-12-10). */
func isMainClone(client *repos.Client, alias, dir string) bool {
	if dir == "" {
		return false
	}
	if dir != client.Citable()[alias] {
		return true
	}
	root := client.MainClonesDir()
	rel, err := filepath.Rel(root, dir)
	return root != "" && err == nil && rel != "." && !strings.HasPrefix(rel, "..")
}

// confluenceReport mira Confluence contra el registro de lo leído (knowledge/confluence.go).
func confluenceReport(l knowledge.Library, dir, since, space string, timeout time.Duration) (knowledge.ConfluenceReport, error) {
	ledger, err := knowledge.LoadLedger(filepath.Join(dir, knowledge.LedgerFile))
	if err != nil {
		return knowledge.ConfluenceReport{}, err
	}
	cfg, err := atlassian.LoadConfig()
	if err != nil {
		return knowledge.ConfluenceReport{Since: since, Pages: []knowledge.PageChange{}, Broken: l.BrokenTargets(ledger), Error: err.Error()}, nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	return l.ConfluenceCheck(ctx, atlassian.NewFromConfig(cfg), ledger, since, space), nil
}

/* printConfluence: el bloque de Confluence al final de `check`, como una fuente más. No cambia la salida del check:
 * el chequeo de git es sin red y su código lo leen el cierre y los hooks; una caída de Confluence no lo pone en rojo.
 * Las que importan son las que cambiaron de texto Y respaldan una sección: dejan esa sección vieja. */
func printConfluence(l knowledge.Library, dir string, offline bool) {
	if offline {
		if ledger, err := knowledge.LoadLedger(filepath.Join(dir, knowledge.LedgerFile)); err == nil {
			for _, bad := range l.BrokenTargets(ledger) {
				fmt.Println("  ⚠ el registro de Confluence anota una sección que no existe:", bad)
			}
		}
		return
	}
	r, err := confluenceReport(l, dir, "", "", 30*time.Second)
	if err != nil {
		fmt.Println("Confluence:", err)
		return
	}
	backed := knowledge.ConfluenceReport{Since: r.Since, Broken: r.Broken}
	for _, p := range r.Pages {
		if p.State == "changed" && len(p.Sections) > 0 {
			backed.Pages = append(backed.Pages, p)
		}
	}
	fmt.Print(backed.Text(false))
	fmt.Println(r.Summary())
	if r.Count("changed", false)+r.Count("new", false) > 0 {
		fmt.Println("Todas, con las nuevas: make knowledge-confluence (bin/pg confluence changes) · anotar una leída: bin/pg confluence record")
	}
}
