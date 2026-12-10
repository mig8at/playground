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

	"creditop/my-tools/connectors/repos"
	"creditop/my-tools/knowledge"
)

func main() { os.Exit(run(os.Args[1:])) }
func run(args []string) int {
	if len(args) == 0 {
		fmt.Fprintln(os.Stderr, "uso: knowledge map|search|read|check|touch|affects|fetch [--json] [--root <repo>] [--files f.json --sections s.json] <consulta|referencia|repo:ruta…|repo:a..b>")
		return 2
	}
	fs := flag.NewFlagSet("knowledge", flag.ContinueOnError)
	asJSON := fs.Bool("json", false, "salida JSON")
	wordsOnly := fs.Bool("words", false, "search: sólo por palabras, sin el modelo de significado")
	meaningOnly := fs.Bool("meaning", false, "search: sólo por significado (para comparar)")
	verbose := fs.Bool("v", false, "search: decir cómo buscó y cuánto tardó")
	root := fs.String("root", ".", "raíz de my-tools")
	filesPath := fs.String("files", "", "affects: las fuentes cambiadas de una corrida (el files.json que arma drift.py)")
	sectionsPath := fs.String("sections", "", "affects: sus secciones con la prosa y sus fuentes (lo arma drift.py)")
	if err := fs.Parse(args[1:]); err != nil {
		return 2
	}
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
		q := strings.Join(fs.Args(), " ")
		if strings.TrimSpace(q) == "" {
			fmt.Fprintln(os.Stderr, "falta la consulta")
			return 2
		}
		hits, how := search(l, *root, q, *wordsOnly, *meaningOnly)
		if *verbose {
			fmt.Fprintln(os.Stderr, how)
		}
		if *asJSON {
			printJSON(hits)
			return 0
		}
		for _, h := range hits {
			fmt.Printf("  %s · %s\n", h.ID, h.Title)
		}
		if len(hits) == 0 {
			fmt.Println("Sin coincidencias locales. Comprobá el código y las fuentes; la ausencia de contexto no prueba ausencia de comportamiento.")
		}
	case "read":
		if fs.NArg() != 1 {
			fmt.Fprintln(os.Stderr, "falta una referencia <tema[#sección]>")
			return 2
		}
		t, err := l.Read(fs.Arg(0))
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
			if dir == "" || dir == client.Citable()[alias] {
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
			fmt.Println("Comprobación contra las refs de main disponibles en disco; no consulta remotos ni certifica despliegues.")
			for _, s := range states {
				fmt.Printf("  %s · %s · %s/%s · %s\n", s.State, s.Topic, s.Repo, s.Path, s.Detail)
			}
		}
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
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
		for _, arg := range fs.Args() {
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
	default:
		fmt.Fprintf(os.Stderr, "modo desconocido: %s\n", args[0])
		return 2
	}
	return 0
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
