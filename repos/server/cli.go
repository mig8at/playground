package main

/* La consola de Code: `bin/repos`. Miguel (2026-12-10): «como el resto de herramientas, no la uso yo: un CLI por
 * detrás es el que trabaja con ella». Lo mismo que se ve en la app, para un agente: los repos y su estado, tus ramas y
 * PRs, lo que cambió una rama y su diff, la guía para destrabar un repo, traer, poner al día y cambiar de base.
 *
 * No pasa por la API: lee los repos directo (el mismo escaneo, sin red ni candados) y escribe con las mismas funciones
 * que la app (fetch, update, switchBase), así que anda con Code cerrado. Los PRs salen de la caché que comparte con
 * el servidor (~/.cache/my-tools/repos-prs.json); si los abiertos tienen más de 5 min, los trae (~1 s).
 *
 * Lo que imprime va en inglés (regla de my-tools); los datos, como están. `--json` en todos (también el error:
 * {"error","fix"}). Sale 0 bien · 1 falló o no se movió · 2 uso · 3 no existe. */

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"text/tabwriter"
	"time"
)

const cliHelp = `repos — Code by console: your repos, your branches and PRs, what a branch changed, and keeping repos up to date.

Read (no network except refreshing open PRs older than 5 min):
  repos list [--mine]                   every repo: work state, branch, base, ahead/behind, uncommitted
  repos show <repo>                     one repo: its state, your unmerged branches (PR, unpushed) and open PRs
  repos changes <repo> [--branch b]     files a branch changed since it left its base (like a PR); default: the
                                        repo's current branch (on its base: what is uncommitted)
  repos diff <repo> <file> [--branch b] the diff of one of those files (or the whole file if it did not change)
  repos guide <repo>                    why it cannot be brought up to date, and the steps with their commands
  repos prs [--refresh]                 your open PRs in Creditop-SAS, by repo

Write:
  repos fetch [<repo>…]                 git fetch (all repos when none given); never moves a branch
  repos update <repo> [--force]         fetch and fast-forward the branch if it is only behind (never merges or
                                        rewrites); skips a repo with uncommitted files (another session may be working
                                        there). --force moves it anyway, unless git refuses because they collide
  repos update --all                    the reload button: fetch every repo and fast-forward the clean ones, 4 at a
                                        time; one line per repo. Exit 1 only if one failed (skipped is not a failure)
  repos base <repo> <base>              switch the repo to that base (qa, lab, develop, main…) and fast-forward it;
                                        refuses, touching nothing, if anything would be lost
  repos prune [<repo>…] [--apply]       your branches whose content is already in main: lists the local branch, the
                                        GitHub branch and the open PR it would delete; --apply deletes them (backup
                                        first). Run "repos fetch" before, so main is current
  repos close <repo> <branch> [--apply]  close your open PR of that branch; the branch stays. Shows it; --apply closes
  repos delete <repo> <branch> [--apply] one branch of yours, in main or not: its local branch, its GitHub branch and
                                        its open PR (closed). Shows what it would delete; --apply deletes (backup first)

Notes (the editor tabs; files in repos/.data/notes, outside git):
  repos notes [list]                    the notes, newest first
  repos notes show <name>               print one
  repos notes write <name> [--file f]   create or overwrite it with --file or stdin (a name without extension gets .md)
  repos notes mv <name> <new name>      rename it
  repos notes rm <name>                 move it to repos/.data/notes/.trash

Consoles (they live in their own process, the console host, so restarting Code does not close them):
  repos terms                           the console host (pid, since when) and its shells
  repos terms stop [--apply]            stop it and close EVERY console in Code (so it picks up a change in
                                        term.go or term_host.go); without --apply it only says what it would close

<repo> is the folder name (legacy-backend) or its path. --json on every command.
Work state: local = something not on GitHub yet (uncommitted, unpushed, a branch without PR) · pr = open PRs with
everything pushed · - = nothing of yours. Only branches off the repo's current base count: a PR to another base does
not color WORK (show lists it apart).
Exit: 0 ok · 1 failed or not moved · 2 usage · 3 not found.`

type cliError struct {
	code int
	msg  string
	fix  string
}

func (e *cliError) Error() string { return e.msg }

// cliMain atiende `repos <comando>` y sale; sin comando, o con un flag (-serve), vuelve y arranca el servidor.
func cliMain() {
	if len(os.Args) < 2 || strings.HasPrefix(os.Args[1], "-") {
		return
	}
	args := os.Args[2:]
	asJSON := false
	var rest []string
	for _, a := range args {
		if a == "--json" {
			asJSON = true
		} else {
			rest = append(rest, a)
		}
	}
	out, err := runCLI(os.Args[1], rest, asJSON)
	if err != nil {
		var ce *cliError
		if !errors.As(err, &ce) {
			ce = &cliError{code: 1, msg: err.Error()}
		}
		if asJSON {
			_ = json.NewEncoder(os.Stdout).Encode(map[string]string{"error": ce.msg, "fix": ce.fix})
		} else {
			fmt.Fprintln(os.Stderr, "repos: "+ce.msg)
			if ce.fix != "" {
				fmt.Fprintln(os.Stderr, "  "+ce.fix)
			}
		}
		os.Exit(ce.code)
	}
	if asJSON {
		enc := json.NewEncoder(os.Stdout)
		enc.SetIndent("", "  ")
		_ = enc.Encode(out.data)
	} else {
		fmt.Print(out.text)
	}
	os.Exit(out.code) // la consola termina acá: no sigue al servidor
}

type cliOut struct {
	data any
	text string
	code int
}

func usage(msg string) error { return &cliError{code: 2, msg: msg, fix: "repos help"} }

// cliScanner: el mismo escaneo que la app. La raíz de my-tools sale de MY_TOOLS_ROOT (bin/repos); la de los repos,
// de REPOS_ROOT (las pruebas) o ~/Desktop/CREDITOP/github.
func cliScanner() *scanner {
	home, _ := os.UserHomeDir()
	creditop := filepath.Join(home, "Desktop", "CREDITOP")
	mytools := os.Getenv("MY_TOOLS_ROOT")
	if mytools == "" {
		mytools, _ = os.Getwd()
	}
	root := os.Getenv("REPOS_ROOT")
	extra := []string{mytools}
	if root == "" {
		root = filepath.Join(creditop, "github")
	} else {
		extra = nil
	}
	return &scanner{root: root, extra: extra, ignored: filepath.Join(creditop, "main-clones"),
		bases: filepath.Join(mytools, "repos", "bases.json"), prs: cliPRStore(), tickets: cliTickets(mytools)}
}

// cliTickets: la tarea de cada rama, sin esperar a Jira (la clave y el enlace sí; el título, si ya estaba en caché).
func cliTickets(mytools string) *tickets {
	if os.Getenv("REPOS_ROOT") != "" {
		return nil
	}
	return &tickets{tasksDir: filepath.Join(mytools, "tablero", "tasks")}
}

func cliPRStore() *prStore {
	if os.Getenv("REPOS_ROOT") != "" {
		return nil // en las pruebas, sin GitHub
	}
	home, _ := os.UserHomeDir()
	p := newPRStore(filepath.Join(home, ".cache", "my-tools", "repos-prs.json"))
	// Los abiertos, al día (~1 s); la cuenta de 6 meses (~18 s) sólo si nunca se trajo: la mantiene el servidor.
	if stale(p.snap.OpenAt, openEvery) || p.snap.CountAt == "" {
		p.refresh(false)
	}
	p.busy = true // que el escaneo no lance otra en segundo plano: este proceso termina enseguida
	return p
}

func runCLI(cmd string, args []string, asJSON bool) (cliOut, error) {
	// prune borra de a una rama por GitHub (~1 s cada una): la primera vez fueron ~550 y a los 10 min el tope cortó 104
	// (2026-12-10). Le damos una hora.
	limit := 10 * time.Minute
	if cmd == "prune" {
		limit = time.Hour
	}
	ctx, cancel := context.WithTimeout(context.Background(), limit)
	defer cancel()
	flags, pos := splitFlags(args)
	switch cmd {
	case "help", "-h", "--help":
		return cliOut{text: cliHelp + "\n", data: map[string]string{"help": cliHelp}}, nil
	case "list", "status":
		return cliList(ctx, flags["mine"] != "")
	case "show":
		if len(pos) != 1 {
			return cliOut{}, usage("show takes one repo")
		}
		return cliShow(ctx, pos[0])
	case "changes":
		if len(pos) != 1 {
			return cliOut{}, usage("changes takes one repo")
		}
		return cliChanges(ctx, pos[0], flags["branch"])
	case "diff":
		if len(pos) != 2 {
			return cliOut{}, usage("diff takes a repo and a file")
		}
		return cliDiff(ctx, pos[0], pos[1], flags["branch"])
	case "guide":
		if len(pos) != 1 {
			return cliOut{}, usage("guide takes one repo")
		}
		return cliGuide(ctx, pos[0])
	case "prs":
		return cliPRs(flags["refresh"] != "")
	case "fetch":
		return cliFetch(ctx, pos)
	case "update":
		if flags["all"] != "" {
			if len(pos) != 0 || flags["force"] != "" {
				return cliOut{}, usage("update --all takes no repo and no --force")
			}
			return cliUpdateAll(ctx)
		}
		if len(pos) != 1 {
			return cliOut{}, usage("update takes one repo (or --all)")
		}
		return cliUpdate(ctx, pos[0], flags["force"] != "")
	case "prune":
		return cliPrune(ctx, pos, flags["apply"] != "")
	case "close":
		if len(pos) != 2 {
			return cliOut{}, usage("close takes a repo and a branch")
		}
		return cliClose(ctx, pos[0], pos[1], flags["apply"] != "")
	case "delete":
		if len(pos) != 2 {
			return cliOut{}, usage("delete takes a repo and a branch")
		}
		return cliDelete(ctx, pos[0], pos[1], flags["apply"] != "")
	case "base":
		if len(pos) != 2 {
			return cliOut{}, usage("base takes a repo and a base")
		}
		return cliBase(ctx, pos[0], pos[1])
	case "notes", "note":
		return cliNotes(pos, flags)
	case "terms", "term":
		return cliTerms(ctx, pos, flags)
	}
	return cliOut{}, usage("unknown command: " + cmd)
}

// splitFlags: --x valor · --x=valor · --x (sin valor, para los que no llevan: mine, refresh).
func splitFlags(args []string) (map[string]string, []string) {
	noValue := map[string]bool{"mine": true, "refresh": true, "apply": true, "all": true, "force": true}
	flags := map[string]string{}
	var pos []string
	for i := 0; i < len(args); i++ {
		a := args[i]
		if !strings.HasPrefix(a, "--") {
			pos = append(pos, a)
			continue
		}
		k, v, has := strings.Cut(strings.TrimPrefix(a, "--"), "=")
		if !has && !noValue[k] && i+1 < len(args) {
			v = args[i+1]
			i++
		}
		if v == "" {
			v = "1"
		}
		flags[k] = v
	}
	return flags, pos
}

func scanAll(ctx context.Context) Scan { return cliScanner().scan(ctx) }

// findClones: las rutas de los repos pedidos, por nombre de carpeta (sin importar mayúsculas) o por ruta, sin escanear
// nada (sólo lista las carpetas). Uno que no es de la lista sale con 3 y los nombres que hay.
func findClones(s *scanner, names []string) ([]string, error) {
	clones := s.clones()
	var out []string
	seen := map[string]bool{}
	for _, name := range names {
		abs, _ := filepath.Abs(name)
		found := ""
		for _, c := range clones {
			if strings.EqualFold(filepath.Base(c), name) || c == name || c == abs {
				found = c
				break
			}
		}
		if found == "" {
			var all []string
			for _, c := range clones {
				all = append(all, filepath.Base(c))
			}
			sort.Strings(all)
			return nil, &cliError{code: 3, msg: "no repo named " + name, fix: "repos: " + strings.Join(all, ", ")}
		}
		if !seen[found] {
			seen[found] = true
			out = append(out, found)
		}
	}
	return out, nil
}

// findRepos: los repos pedidos, con su estado, escaneando SÓLO esos (todos son 35 repos, ~1,6 s para encontrar uno).
func findRepos(ctx context.Context, s *scanner, names []string) ([]Repo, error) {
	paths, err := findClones(s, names)
	if err != nil {
		return nil, err
	}
	return s.scanPaths(ctx, paths).Repos, nil
}

// findRepo: uno, con su estado.
func findRepo(ctx context.Context, s *scanner, name string) (Repo, error) {
	repos, err := findRepos(ctx, s, []string{name})
	if err != nil {
		return Repo{}, err
	}
	return repos[0], nil
}

func workWord(w string) string {
	if w == "" {
		return "-"
	}
	return w
}

func cliList(ctx context.Context, mine bool) (cliOut, error) {
	sc := scanAll(ctx)
	var repos []Repo
	for _, r := range sc.Repos {
		if !mine || r.Work != "" {
			repos = append(repos, r)
		}
	}
	var b strings.Builder
	tw := tabwriter.NewWriter(&b, 0, 0, 2, ' ', 0)
	fmt.Fprintln(tw, "WORK\tREPO\tBRANCH\tBASE\tSYNC\tUNPUSHED\tBEHIND\tUNCOMMITTED\tBRANCHES\tPRS")
	for _, r := range repos {
		branch := r.Branch
		if branch == "" {
			branch = "(detached " + r.Head + ")"
		}
		fmt.Fprintf(tw, "%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n", workWord(r.Work), r.Name, branch, dash(r.Trunk), r.Sync,
			num(r.Ahead), num(r.Behind), num(r.Changed+r.Untracked+r.Conflicts), num(len(r.Branches)), num(len(r.PRs)))
	}
	tw.Flush()
	if sc.PRsError != "" {
		fmt.Fprintf(&b, "\nGitHub PRs: %s (showing the last ones fetched, %s)\n", sc.PRsError, sc.PRsAt)
	}
	return cliOut{data: map[string]any{"repos": repos, "prs_at": sc.PRsAt, "prs_error": sc.PRsError}, text: b.String()}, nil
}

func num(n int) string {
	if n == 0 {
		return "-"
	}
	return fmt.Sprint(n)
}

func dash(s string) string {
	if s == "" {
		return "-"
	}
	return s
}

func ago(iso string) string {
	t, err := time.Parse(time.RFC3339, iso)
	if err != nil {
		return ""
	}
	d := time.Since(t)
	switch {
	case d < time.Hour:
		return fmt.Sprintf("%d min ago", int(d.Minutes()))
	case d < 48*time.Hour:
		return fmt.Sprintf("%d h ago", int(d.Hours()))
	default:
		return fmt.Sprintf("%d d ago", int(d.Hours()/24))
	}
}

func cliShow(ctx context.Context, name string) (cliOut, error) {
	r, err := findRepo(ctx, cliScanner(), name)
	if err != nil {
		return cliOut{}, err
	}
	var b strings.Builder
	fmt.Fprintf(&b, "%s  %s\n", r.Name, r.Path)
	branch := r.Branch
	if branch == "" {
		branch = "(detached " + r.Head + ")"
	}
	fmt.Fprintf(&b, "  on %s · base %s (choices: %s) · sync %s\n", branch, dash(r.Trunk), strings.Join(r.Bases, ", "), r.Sync)
	if r.Upstream != "" {
		fmt.Fprintf(&b, "  tracks %s: %d unpushed, %d behind\n", r.Upstream, r.Ahead, r.Behind)
	}
	if n := r.Changed + r.Untracked + r.Conflicts; n > 0 {
		fmt.Fprintf(&b, "  uncommitted: %d changed, %d untracked, %d in conflict\n", r.Changed, r.Untracked, r.Conflicts)
	}
	fmt.Fprintf(&b, "  work: %s · %d PRs opened in the last 6 months\n", map[string]string{"local": "local (something not on GitHub yet)", "pr": "pr (open PRs, everything pushed)", "": "nothing of yours"}[r.Work], r.PRCount)
	if len(r.Branches) > 0 {
		fmt.Fprintf(&b, "\nYour branches not merged into %s:\n", r.Trunk)
		tw := tabwriter.NewWriter(&b, 0, 0, 2, ' ', 0)
		for _, br := range r.Branches {
			pr := "no PR"
			if br.PR != nil {
				pr = fmt.Sprintf("PR #%d → %s", br.PR.Number, br.PR.Base)
			}
			push := "pushed"
			switch {
			case br.Unpublished:
				push = "never pushed"
			case br.Unpushed > 0:
				push = fmt.Sprintf("%d unpushed", br.Unpushed)
			}
			cur := " "
			if br.Current {
				cur = "*"
			}
			ticket := "-"
			switch {
			case br.Jira != nil:
				ticket = br.Jira.Key
			case br.Task != nil:
				ticket = "task " + br.Task.Slug
			}
			fmt.Fprintf(tw, "  %s %s\t%s\t%s\t%s\t%d not in %s\t%s\n", cur, br.Name, pr, ticket, push, br.Pending, r.Trunk, ago(br.Date))
		}
		tw.Flush()
	}
	shown := map[string]bool{}
	for _, br := range r.Branches {
		shown[br.Name] = true
	}
	var loose []PR
	for _, pr := range r.PRs {
		if !shown[pr.Head] {
			loose = append(loose, pr)
		}
	}
	if len(loose) > 0 {
		fmt.Fprintln(&b, "\nOpen PRs without a branch of yours here (another base, or not in this Mac):")
		tw := tabwriter.NewWriter(&b, 0, 0, 2, ' ', 0)
		for _, pr := range loose {
			fmt.Fprintf(tw, "  #%d\t%s → %s\t%s\t%s\n", pr.Number, pr.Head, pr.Base, ago(pr.Updated), pr.URL)
		}
		tw.Flush()
	}
	return cliOut{data: r, text: b.String()}, nil
}

// La rama y la base de changes/diff: por defecto la del repo; la base es la del repo (su trunk).
func changesTarget(ctx context.Context, name, branch string) (Repo, string, error) {
	r, err := findRepo(ctx, cliScanner(), name)
	if err != nil {
		return r, "", err
	}
	if branch == "" {
		branch = r.Branch
	}
	if branch == "" {
		return r, "", &cliError{code: 1, msg: r.Name + " is on a detached commit", fix: "pass --branch <branch>"}
	}
	if r.Trunk == "" {
		return r, "", &cliError{code: 1, msg: r.Name + " has no base on origin to compare against"}
	}
	return r, branch, nil
}

var changeLetter = map[string]string{"added": "A", "modified": "M", "deleted": "D", "renamed": "R"}

func cliChanges(ctx context.Context, name, branch string) (cliOut, error) {
	r, branch, err := changesTarget(ctx, name, branch)
	if err != nil {
		return cliOut{}, err
	}
	c, err := computeChanges(ctx, r.Path, branch, r.Trunk)
	if err != nil {
		if errors.Is(err, errBadRef) {
			return cliOut{}, &cliError{code: 3, msg: branch + " is not a local branch of " + r.Name}
		}
		return cliOut{}, err
	}
	var b strings.Builder
	if c.Branch == c.Base {
		fmt.Fprintf(&b, "%s on %s: uncommitted changes, %d files, +%d -%d\n", r.Name, c.Branch, len(c.Files), c.Add, c.Del)
	} else {
		extra := ""
		if c.Worktree {
			extra = ", plus what is uncommitted"
		}
		fmt.Fprintf(&b, "%s: %s since it left %s (%s)%s — %d files, +%d -%d\n", r.Name, c.Branch, c.Base, c.From, extra, len(c.Files), c.Add, c.Del)
	}
	tw := tabwriter.NewWriter(&b, 0, 0, 2, ' ', 0)
	for _, f := range c.Files {
		stat := fmt.Sprintf("+%d -%d", f.Add, f.Del)
		if f.Binary {
			stat = "binary"
		}
		path := f.Path
		if f.Old != "" {
			path = f.Old + " → " + f.Path
		}
		if f.Untracked {
			stat += " (untracked)"
		}
		fmt.Fprintf(tw, "  %s\t%s\t%s\n", changeLetter[f.Status], path, stat)
	}
	tw.Flush()
	c.Tree = nil // el árbol entero (miles de rutas) no le sirve a la consola
	return cliOut{data: c, text: b.String()}, nil
}

func cliDiff(ctx context.Context, name, file, branch string) (cliOut, error) {
	r, branch, err := changesTarget(ctx, name, branch)
	if err != nil {
		return cliOut{}, err
	}
	v, err := fileView(ctx, r.Path, branch, r.Trunk, file)
	if err != nil {
		if errors.Is(err, errBadRef) {
			return cliOut{}, &cliError{code: 3, msg: branch + " is not a local branch of " + r.Name}
		}
		return cliOut{}, &cliError{code: 3, msg: err.Error(), fix: "repos changes " + r.Name + " --branch " + branch}
	}
	text := v.Diff
	switch {
	case v.Binary:
		text = file + ": binary file\n"
	case v.Change == nil:
		text = v.Content
	}
	if v.Truncated {
		text += "\n[truncated at 2 MB]\n"
	}
	return cliOut{data: v, text: text}, nil
}

func cliGuide(ctx context.Context, name string) (cliOut, error) {
	r, err := findRepo(ctx, cliScanner(), name)
	if err != nil {
		return cliOut{}, err
	}
	g := guide(ctx, r)
	var b strings.Builder
	fmt.Fprintf(&b, "%s · %s\n%s\n%s\n", r.Name, g.Sync, g.Title, g.Summary)
	for _, f := range g.Files {
		fmt.Fprintf(&b, "  · %s\n", f)
	}
	for i, s := range g.Steps {
		fmt.Fprintf(&b, "\n%d. %s\n   %s\n", i+1, s.Title, s.Why)
		if s.Cmd != "" {
			fmt.Fprintf(&b, "   $ %s\n", strings.ReplaceAll(s.Cmd, "\n", "\n   $ "))
		}
	}
	for _, n := range g.Notes {
		fmt.Fprintf(&b, "\n· %s\n", n)
	}
	return cliOut{data: map[string]any{"repo": r, "guide": g}, text: b.String()}, nil
}

func cliPRs(refresh bool) (cliOut, error) {
	p := cliPRStore()
	if p == nil {
		return cliOut{data: map[string]any{"open": map[string][]PR{}}, text: "no GitHub in tests\n"}, nil
	}
	if refresh {
		p.refresh(true)
	}
	snap := p.snap
	var keys []string
	total := 0
	for k, prs := range snap.Open {
		keys = append(keys, k)
		total += len(prs)
	}
	sort.Slice(keys, func(i, j int) bool { return snap.Count[keys[i]] > snap.Count[keys[j]] })
	var b strings.Builder
	fmt.Fprintf(&b, "%d open PRs (fetched %s)\n", total, ago(snap.OpenAt))
	tw := tabwriter.NewWriter(&b, 0, 0, 2, ' ', 0)
	for _, k := range keys {
		for _, pr := range snap.Open[k] {
			draft := ""
			if pr.Draft {
				draft = " (draft)"
			}
			fmt.Fprintf(tw, "  %s\t#%d\t%s\t%s → %s\t%s\t%s%s\n", k, pr.Number, prState(pr), pr.Head, pr.Base, ago(pr.Updated), pr.Title, draft)
		}
	}
	tw.Flush()
	code := 0
	if snap.Error != "" {
		fmt.Fprintf(&b, "\nGitHub: %s\n", snap.Error)
		code = 1
	}
	return cliOut{data: snap, text: b.String(), code: code}, nil
}

func cliFetch(ctx context.Context, names []string) (cliOut, error) {
	s := cliScanner()
	targets := s.clones()
	if len(names) > 0 {
		var err error
		if targets, err = findClones(s, names); err != nil {
			return cliOut{}, err
		}
	}
	errs := map[string]string{}
	var mu sync.Mutex
	var wg sync.WaitGroup
	sem := make(chan struct{}, 4)
	for _, t := range targets {
		wg.Add(1)
		go func(t string) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			if err := fetch(ctx, t); err != nil {
				mu.Lock()
				errs[filepath.Base(t)] = err.Error()
				mu.Unlock()
			}
		}(t)
	}
	wg.Wait()
	var b strings.Builder
	fmt.Fprintf(&b, "fetched %d of %d\n", len(targets)-len(errs), len(targets))
	for k, v := range errs {
		fmt.Fprintf(&b, "  ✗ %s: %s\n", k, v)
	}
	code := 0
	if len(errs) > 0 {
		code = 1
	}
	return cliOut{data: map[string]any{"fetched": len(targets) - len(errs), "errors": errs}, text: b.String(), code: code}, nil
}

func updateOut(name string, u Update) cliOut {
	code := 0
	if u.Result == "error" || u.Result == "skipped" {
		code = 1
	}
	detail := u.Detail
	if detail == "" {
		detail = map[string]string{"updated": fmt.Sprintf("advanced %d commits", u.Count), "current": "already up to date"}[u.Result]
	}
	return cliOut{data: map[string]any{"repo": name, "result": u}, text: fmt.Sprintf("%s: %s — %s\n", name, u.Result, detail), code: code}
}

// cliUpdate: como el botón, no mueve un repo con archivos sin commitear (updateClean); --force, como antes (update:
// avanza igual y git se niega sólo si lo que llega pisa uno de esos archivos).
func cliUpdate(ctx context.Context, name string, force bool) (cliOut, error) {
	paths, err := findClones(cliScanner(), []string{name})
	if err != nil {
		return cliOut{}, err
	}
	fn := updateClean
	if force {
		fn = update
	}
	repo := filepath.Base(paths[0])
	u := fn(ctx, paths[0])
	out := updateOut(repo, u)
	if out.code != 0 {
		if !force && (strings.Contains(u.Detail, "sin commitear: se trajo") || strings.Contains(u.Detail, "otra sesión")) {
			out.text += "  to move it anyway (git still refuses if your files collide): repos update " + repo + " --force\n"
		}
		out.text += "  why and what to do: repos guide " + repo + "\n"
	}
	return out, nil
}

// cliUpdateAll: el botón de recargar por consola. Los mismos repos (clones), la misma función (updateClean) y el mismo
// lazo de a 4 (updateMany) que postUpdate; una línea por repo. Sale 1 sólo si alguno dio error: saltar uno con cambios
// es lo esperado.
func cliUpdateAll(ctx context.Context) (cliOut, error) {
	s := cliScanner()
	results := updateMany(ctx, s.clones(), updateClean)
	if s.prs != nil {
		s.prs.refresh(true) // como el botón, también tus PRs abiertos (~1 s; acá se espera: el proceso termina enseguida)
	}
	names := make([]string, 0, len(results))
	for n := range results {
		names = append(names, n)
	}
	sort.Strings(names)
	count := map[string]int{}
	var b strings.Builder
	tw := tabwriter.NewWriter(&b, 0, 0, 2, ' ', 0)
	for _, n := range names {
		u := results[n]
		count[u.Result]++
		fmt.Fprintf(tw, "%s\t%s\t%s\n", n, u.Result, dash(u.Detail))
	}
	tw.Flush()
	fmt.Fprintf(&b, "\n%d repos: %d updated, %d current, %d skipped, %d error\n", len(names), count["updated"], count["current"], count["skipped"], count["error"])
	code := 0
	if count["error"] > 0 {
		code = 1
	}
	return cliOut{data: map[string]any{"results": results}, text: b.String(), code: code}, nil
}

func cliBase(ctx context.Context, name, base string) (cliOut, error) {
	r, err := findRepo(ctx, cliScanner(), name)
	if err != nil {
		return cliOut{}, err
	}
	if !contains(r.Bases, base) {
		return cliOut{}, &cliError{code: 2, msg: base + " is not a base of " + r.Name, fix: "bases: " + strings.Join(r.Bases, ", ") + " (repos/bases.json)"}
	}
	return updateOut(r.Name, switchBase(ctx, r.Path, base)), nil
}

func cliPrune(ctx context.Context, names []string, apply bool) (cliOut, error) {
	s := cliScanner()
	var repos []Repo
	if len(names) > 0 {
		var err error
		if repos, err = findRepos(ctx, s, names); err != nil {
			return cliOut{}, err
		}
	} else {
		repos = s.scan(ctx).Repos
	}
	open := map[string][]PR{}
	if s.prs != nil {
		open = s.prs.snap.Open
	}
	items := pruneAll(ctx, repos, loadBases(s.bases).Me, open)
	var b strings.Builder
	backup := ""
	if apply && len(items) > 0 {
		backup = pruneBackupPath()
		items = applyPrune(ctx, items, backup)
	}
	tw := tabwriter.NewWriter(&b, 0, 0, 2, ' ', 0)
	fmt.Fprintln(tw, "REPO\tBRANCH\tFROM\tIN MAIN BY\tDELETES\tRESULT")
	nLocal, nRemote, nPR, failed, kept := 0, 0, 0, 0, 0
	for _, it := range items {
		if it.Skip != "" {
			kept++
		}
		var what []string
		counts := it.Skip == "" // las que están en uso se listan pero no se tocan
		if it.Local {
			what = append(what, "local")
			if counts {
				nLocal++
			}
		}
		if it.Remote {
			what = append(what, "GitHub")
			if counts {
				nRemote++
			}
		}
		if it.PR != nil {
			what = append(what, fmt.Sprintf("PR #%d", it.PR.Number))
			if counts {
				nPR++
			}
		}
		result := it.Done
		if !apply {
			result = "-"
			if it.Skip != "" {
				result = "kept: " + it.Skip
			}
		}
		if strings.Contains(it.Done, "FAILED") {
			failed++
		}
		fmt.Fprintf(tw, "%s\t%s\t%s\t%s\t%s\t%s\n", it.Repo, it.Branch, it.Base, it.How, strings.Join(what, " + "), result)
	}
	tw.Flush()
	verb := "would delete"
	if apply {
		verb = "deleted"
	}
	fmt.Fprintf(&b, "\n%d branches already in main: %s %d local, %d on GitHub, closing %d PRs", len(items), verb, nLocal, nRemote, nPR)
	if kept > 0 {
		fmt.Fprintf(&b, "; %d kept because a checkout is on them", kept)
	}
	fmt.Fprintln(&b)
	if apply {
		fmt.Fprintf(&b, "backup: %s (git branch <name> <sha> brings one back)\n", backup)
	} else if len(items) > 0 {
		fmt.Fprintln(&b, "nothing deleted: repos prune --apply")
	}
	code := 0
	if failed > 0 {
		code = 1
	}
	return cliOut{data: map[string]any{"items": items, "applied": apply, "backup": backup}, text: b.String(), code: code}, nil
}

// prState: el estado del PR en una palabra y por qué (ok · attention: … · bad: …).
func prState(pr PR) string {
	var why []string
	if pr.Checks == "fail" {
		why = append(why, "failed "+strings.Join(pr.Failed, ", "))
	}
	if pr.Conflict {
		why = append(why, "conflicts with "+pr.Base)
	}
	if pr.Changes {
		why = append(why, "changes requested")
	}
	if pr.Threads > 0 {
		why = append(why, fmt.Sprintf("%d unresolved threads", pr.Threads))
	}
	if pr.Comments > 0 {
		why = append(why, fmt.Sprintf("%d new comments", pr.Comments))
	}
	h := pr.Health
	if h == "" {
		h = "ok"
	}
	if pr.Checks == "pending" && h == "ok" {
		return "ok (checks running)"
	}
	if len(why) == 0 {
		return h
	}
	return h + ": " + strings.Join(why, "; ")
}

func cliDelete(ctx context.Context, name, branch string, apply bool) (cliOut, error) {
	s := cliScanner()
	r, err := findRepo(ctx, s, name)
	if err != nil {
		return cliOut{}, err
	}
	var prs []PR
	if s.prs != nil {
		prs = s.prs.snap.Open[prKey(r.Remote)]
	}
	p, err := planDelete(ctx, r, branch, loadBases(s.bases).Me, prs)
	if err != nil {
		return cliOut{data: map[string]string{"error": err.Error()}, text: err.Error() + "\n", code: 1}, nil
	}
	var what []string
	if p.Local {
		what = append(what, "local branch")
	}
	if p.Remote {
		what = append(what, "GitHub branch")
	}
	if p.PR != nil {
		what = append(what, fmt.Sprintf("PR #%d (closed)", p.PR.Number))
	}
	var b strings.Builder
	fmt.Fprintf(&b, "%s %s (from %s, %d own commits)\n", r.Name, branch, p.Base, p.Own)
	if p.InMain {
		fmt.Fprintf(&b, "everything in it is already in main (%s)\n", p.How)
	} else {
		fmt.Fprintln(&b, "WARNING: it has changes that are not in main")
	}
	if !apply {
		fmt.Fprintf(&b, "would delete: %s\nnothing deleted: repos delete %s %s --apply\n", strings.Join(what, ", "), r.Name, branch)
		return cliOut{data: p, text: b.String()}, nil
	}
	it := deleteBranch(ctx, p)
	fmt.Fprintf(&b, "%s\n", it.Done)
	code := 0
	if strings.Contains(it.Done, "FAILED") {
		code = 1
	}
	return cliOut{data: it, text: b.String(), code: code}, nil
}

func cliClose(ctx context.Context, name, branch string, apply bool) (cliOut, error) {
	s := cliScanner()
	r, err := findRepo(ctx, s, name)
	if err != nil {
		return cliOut{}, err
	}
	var prs []PR
	if s.prs != nil {
		prs = s.prs.snap.Open[prKey(r.Remote)]
	}
	pr, ok := openPRFor(prs, branch)
	if !ok {
		return cliOut{data: map[string]string{"error": "no open PR of yours"}, text: fmt.Sprintf("%s %s has no open PR of yours\n", r.Name, branch), code: 1}, nil
	}
	if !apply {
		return cliOut{data: pr, text: fmt.Sprintf("would close PR #%d → %s: %s\nthe branch stays\nnothing closed: repos close %s %s --apply\n", pr.Number, pr.Base, pr.Title, r.Name, branch)}, nil
	}
	if err := closePR(ctx, r.Remote, pr); err != nil {
		return cliOut{data: map[string]string{"error": err.Error()}, text: fmt.Sprintf("could not close PR #%d: %v\n", pr.Number, err), code: 1}, nil
	}
	return cliOut{data: pr, text: fmt.Sprintf("PR #%d closed; the branch stays\n", pr.Number)}, nil
}
