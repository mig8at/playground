package main

// Qué repos hay en la Mac y en qué estado está cada uno, leído con git y sin red.
//
//   - Se listan los REPOS: los clones de verdad (una carpeta con `.git` adentro) de ~/Desktop/CREDITOP/github, más
//     my-tools. Una carpeta de github/ que es un worktree (`.git` es un archivo) no se lista: las copias no se muestran
//     (Miguel, 2026-12-10).
//   - NO se listan los clones de knowledge (~/Desktop/CREDITOP/main-clones): están para que knowledge/ lea main y los
//     pone al día `make knowledge-check FETCH=1`, no esta herramienta.
//
// ⚠ Todas las lecturas van con GIT_OPTIONAL_LOCKS=0: `git status` refresca el índice y toma su candado si puede, y
// varias sesiones de Claude trabajan en estos mismos repos. Sin eso, mirar el estado le podía hacer fallar un commit a
// otra sesión («index.lock exists»).

import (
	"bufio"
	"bytes"
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Repo es un clone con su estado.
type Repo struct {
	Name string `json:"name"`
	Path string `json:"path"`

	Branch   string `json:"branch"`   // vacío si está en un commit suelto (detached)
	Head     string `json:"head"`     // el commit, corto
	Upstream string `json:"upstream"` // origin/… que sigue la rama, si sigue alguna
	Ahead    int    `json:"ahead"`    // commits locales que el upstream no tiene
	Behind   int    `json:"behind"`   // commits del upstream que faltan acá (atrasada)
	// Base es la rama de integración contra la que se mide (origin/qa si existe; si no develop, main, master) y
	// BaseBehind cuántos commits de ella le faltan a HEAD.
	Base       string `json:"base,omitempty"`
	BaseBehind int    `json:"base_behind"`
	BaseAhead  int    `json:"base_ahead"`

	Changed   int `json:"changed"`   // archivos modificados o en el índice
	Untracked int `json:"untracked"` // archivos nuevos sin seguir
	Conflicts int `json:"conflicts"`

	// Sync dice si se puede poner al día y, si no, por qué (lo que decide el ícono de la fila y la guía del editor):
	//   current   al día con su upstream (puede tener cambios sin commitear)
	//   behind    sólo le faltan commits y nada de lo suyo choca: se puede poner al día
	//   ahead     tiene commits sin subir y no le falta nada
	//   diverged  tiene commits propios Y le faltan: hay que rebasar o mezclar
	//   blocked   sólo le faltan, pero archivos que cambiaste sin commitear también cambian en lo que llega
	//   conflict  hay archivos en conflicto o una mezcla, rebase o cherry-pick a medio camino (Op)
	//   detached  está en un commit suelto, sin rama
	//   unpublished la rama nunca se subió (no sigue ninguna remota)
	//   gone      la rama de GitHub que seguía ya no existe (se mergeó y se borró, casi siempre)
	//   error     no se pudo leer
	Sync string `json:"sync"`
	Op   string `json:"op,omitempty"` // merge · rebase · cherry-pick · revert, si hay una a medio camino
	// Dirty son los archivos cambiados o nuevos; Overlap los de Dirty que también cambian en lo que falta traer;
	// ConflictFiles los que están en conflicto. Sólo para la guía: la fila usa los conteos.
	Dirty         []string `json:"dirty,omitempty"`
	Overlap       []string `json:"overlap,omitempty"`
	ConflictFiles []string `json:"conflict_files,omitempty"`

	// Trunk es la base en la que está parado el repo (qa, lab, develop, main…) y Branches las ramas locales que salieron
	// de ella, la más reciente primero (branches.go).
	Trunk string `json:"trunk,omitempty"`
	// Bases: de qué ramas se puede arrancar en este repo (repos/bases.json, sólo las que existen en origin), en el orden
	// del selector de la fila.
	Bases    []string `json:"bases,omitempty"`
	Branches []Branch `json:"branches,omitempty"`
	Done     []Done   `json:"done,omitempty"` // las de esa base que ya entraron: sólo se cuentan
	// PRs: tus PRs abiertos en este repo (prs.go); PRCount, cuántos abriste en 6 meses (ordena la lista); Work: "local"
	// (algo tuyo sin subir o sin PR) · "pr" (PRs abiertos con todo subido) · "" (nada tuyo): el color del punto.
	PRs     []PR   `json:"prs,omitempty"`
	PRCount int    `json:"pr_count"`
	Work    string `json:"work"`

	Remote string `json:"remote,omitempty"` // la URL de origin, para el enlace a GitHub
	// Fetched es cuándo se trajo origin por última vez (la fecha de FETCH_HEAD): «atrasada» sólo vale contra eso.
	Fetched string `json:"fetched,omitempty"`
	Error   string `json:"error,omitempty"`

	remotes map[string]string // las ramas de origin del clon (nombre → commit), leídas una vez por escaneo: `originRefs`
}

// originRefs: las ramas de origin que tiene el clon (nombre → commit), en UNA llamada y una vez por escaneo. Antes se
// preguntaba por cada base candidata con un `rev-parse --verify` (en el estado y en las ramas): 330 de los 506 `git` de
// un escaneo de los 35 repos, que Muelle repite cada 30 s. Con esto, 210 y la mitad del tiempo (medido el 2026-12-17).
func (r *Repo) originRefs(ctx context.Context) map[string]string {
	if r.remotes != nil {
		return r.remotes
	}
	r.remotes = map[string]string{}
	out, err := gitOut(ctx, r.Path, "for-each-ref", "--format=%(objectname) %(refname)", "refs/remotes/origin")
	if err != nil {
		return r.remotes
	}
	for _, line := range strings.Split(strings.TrimSpace(out), "\n") {
		sha, ref, ok := strings.Cut(line, " ")
		if name, isOrigin := strings.CutPrefix(ref, "refs/remotes/origin/"); ok && isOrigin {
			r.remotes[name] = sha
		}
	}
	return r.remotes
}

// Scan es lo que devuelve /api/repos.
type Scan struct {
	Root      string `json:"root"`
	Ignored   string `json:"ignored"`
	IgnoredN  int    `json:"ignored_count"`
	Repos     []Repo `json:"repos"`
	ScannedAt string `json:"scanned_at"`
	PRsAt     string `json:"prs_at,omitempty"`    // cuándo se trajeron tus PRs abiertos de GitHub
	PRsError  string `json:"prs_error,omitempty"` // si la última vez GitHub no contestó
	TookMS    int64  `json:"took_ms"`
}

type scanner struct {
	root    string   // ~/Desktop/CREDITOP/github
	extra   []string // clones que no viven en root (my-tools)
	ignored string   // ~/Desktop/CREDITOP/main-clones
	bases   string   // repos/bases.json: de qué ramas se arranca en cada repo
	prs     *prStore // tus PRs en GitHub (en caché; nil en las pruebas)
	tickets *tickets // la tarea de cada rama: Jira y el tablero (nil en las pruebas)
}

func gitCmd(ctx context.Context, dir string, args ...string) *exec.Cmd {
	cmd := exec.CommandContext(ctx, "git", append([]string{"-C", dir}, args...)...)
	cmd.Env = append(os.Environ(), "GIT_OPTIONAL_LOCKS=0", "GIT_TERMINAL_PROMPT=0", "LC_ALL=C")
	return cmd
}

func gitOut(ctx context.Context, dir string, args ...string) (string, error) {
	out, err := gitCmd(ctx, dir, args...).Output()
	return strings.TrimSpace(string(out)), err
}

func under(path, dir string) bool {
	if dir == "" {
		return false
	}
	rel, err := filepath.Rel(dir, path)
	return err == nil && rel != ".." && !strings.HasPrefix(rel, "../")
}

// clones: las carpetas de root con un `.git` que es carpeta, más las extra.
func (s *scanner) clones() []string {
	var clones []string
	entries, _ := os.ReadDir(s.root)
	for _, e := range entries {
		if !e.IsDir() || strings.HasPrefix(e.Name(), ".") {
			continue
		}
		p := filepath.Join(s.root, e.Name())
		if fi, err := os.Stat(filepath.Join(p, ".git")); err == nil && fi.IsDir() && !under(p, s.ignored) {
			clones = append(clones, p)
		}
	}
	for _, p := range s.extra {
		if fi, err := os.Stat(filepath.Join(p, ".git")); err == nil && fi.IsDir() {
			clones = append(clones, p)
		}
	}
	return clones
}

// status llena el estado de un repo con `git status --porcelain=v2 --branch` (rama, upstream y adelante/atrás en una
// sola llamada) y la distancia a la rama de integración.
func status(ctx context.Context, r *Repo) {
	out, err := gitOut(ctx, r.Path, "status", "--porcelain=v2", "--branch", "--untracked-files=normal")
	if err != nil {
		r.Error = "git status falló: " + firstLine(err)
		r.Sync = "error"
		return
	}
	sawAB := false
	sc := bufio.NewScanner(strings.NewReader(out))
	sc.Buffer(make([]byte, 1<<20), 1<<20)
	for sc.Scan() {
		line := sc.Text()
		switch {
		case strings.HasPrefix(line, "# branch.oid "):
			oid := strings.TrimPrefix(line, "# branch.oid ")
			if len(oid) > 9 {
				oid = oid[:9]
			}
			r.Head = oid
		case strings.HasPrefix(line, "# branch.head "):
			if b := strings.TrimPrefix(line, "# branch.head "); b != "(detached)" {
				r.Branch = b
			}
		case strings.HasPrefix(line, "# branch.upstream "):
			r.Upstream = strings.TrimPrefix(line, "# branch.upstream ")
		case strings.HasPrefix(line, "# branch.ab "):
			f := strings.Fields(strings.TrimPrefix(line, "# branch.ab "))
			if len(f) == 2 {
				sawAB = true
				r.Ahead, _ = strconv.Atoi(strings.TrimPrefix(f[0], "+"))
				r.Behind, _ = strconv.Atoi(strings.TrimPrefix(f[1], "-"))
			}
		case strings.HasPrefix(line, "? "):
			r.Untracked++
			r.Dirty = append(r.Dirty, strings.TrimPrefix(line, "? "))
		case strings.HasPrefix(line, "u "):
			r.Conflicts++
			if f := strings.SplitN(line, " ", 11); len(f) == 11 {
				r.ConflictFiles = append(r.ConflictFiles, f[10])
			}
		case strings.HasPrefix(line, "1 "):
			r.Changed++
			if f := strings.SplitN(line, " ", 9); len(f) == 9 {
				r.Dirty = append(r.Dirty, f[8])
			}
		case strings.HasPrefix(line, "2 "):
			r.Changed++
			if f := strings.SplitN(line, " ", 10); len(f) == 10 {
				r.Dirty = append(r.Dirty, strings.SplitN(f[9], "\t", 2)[0])
			}
		}
	}
	r.Op = operation(r.Path)
	// Upstream sin «branch.ab»: la rama remota que seguía ya no existe.
	gone := r.Upstream != "" && !sawAB
	if r.Behind > 0 && r.Ahead == 0 && len(r.Dirty) > 0 {
		if names, err := gitOut(ctx, r.Path, "diff", "--name-only", "HEAD", "@{u}"); err == nil {
			incoming := map[string]bool{}
			for _, n := range strings.Split(names, "\n") {
				incoming[n] = true
			}
			for _, d := range r.Dirty {
				if incoming[d] {
					r.Overlap = append(r.Overlap, d)
				}
			}
		}
	}
	switch {
	case r.Conflicts > 0 || r.Op != "":
		r.Sync = "conflict"
	case r.Branch == "":
		r.Sync = "detached"
	case gone:
		r.Sync = "gone"
	case r.Upstream == "":
		r.Sync = "unpublished"
	case r.Ahead > 0 && r.Behind > 0:
		r.Sync = "diverged"
	case r.Behind > 0 && len(r.Overlap) > 0:
		r.Sync = "blocked"
	case r.Behind > 0:
		r.Sync = "behind"
	case r.Ahead > 0:
		r.Sync = "ahead"
	default:
		r.Sync = "current"
	}
	for _, b := range []string{"qa", "develop", "main", "master"} {
		ref := "refs/remotes/origin/" + b
		if _, ok := r.originRefs(ctx)[b]; !ok {
			continue
		}
		r.Base = "origin/" + b
		if lr, err := gitOut(ctx, r.Path, "rev-list", "--left-right", "--count", ref+"...HEAD"); err == nil {
			if f := strings.Fields(lr); len(f) == 2 {
				r.BaseBehind, _ = strconv.Atoi(f[0])
				r.BaseAhead, _ = strconv.Atoi(f[1])
			}
		}
		break
	}
}

// operation: si hay una mezcla, un rebase, un cherry-pick o un revert a medio camino (git deja sus marcas en .git).
func operation(repo string) string {
	gitDir := filepath.Join(repo, ".git")
	for _, c := range []struct{ file, op string }{
		{"rebase-merge", "rebase"}, {"rebase-apply", "rebase"}, {"MERGE_HEAD", "merge"},
		{"CHERRY_PICK_HEAD", "cherry-pick"}, {"REVERT_HEAD", "revert"},
	} {
		if _, err := os.Stat(filepath.Join(gitDir, c.file)); err == nil {
			return c.op
		}
	}
	return ""
}

func firstLine(err error) string {
	if ee, ok := err.(*exec.ExitError); ok && len(ee.Stderr) > 0 {
		return string(bytes.SplitN(bytes.TrimSpace(ee.Stderr), []byte("\n"), 2)[0])
	}
	return err.Error()
}

// meta: origin y la última vez que se trajo.
func meta(ctx context.Context, clone string) (remote, fetched string) {
	remote, _ = gitOut(ctx, clone, "config", "--get", "remote.origin.url")
	if fi, err := os.Stat(filepath.Join(clone, ".git", "FETCH_HEAD")); err == nil {
		fetched = fi.ModTime().Format(time.RFC3339)
	}
	return
}

func (s *scanner) scan(ctx context.Context) Scan { return s.scanPaths(ctx, s.clones()) }

// scanPaths es scan sobre esos clones nada más: la consola pide UNO (show, changes, update…) y escanear los 35 para
// encontrarlo tardaba ~1,6 s.
func (s *scanner) scanPaths(ctx context.Context, clones []string) Scan {
	start := time.Now()
	var repos []Repo
	cfg := loadBases(s.bases)
	for _, c := range clones {
		rm, f := meta(ctx, c)
		repos = append(repos, Repo{Name: filepath.Base(c), Path: c, Remote: rm, Fetched: f, Bases: cfg.forRepo(filepath.Base(c))})
	}
	// Los PRs abiertos, antes del escaneo: la base de una rama con PR es la de su PR (branches).
	snap := prSnapshot{}
	if s.prs != nil {
		snap = s.prs.get()
	}
	// El estado de cada uno, en paralelo (`git status` de un monolito tarda unos cientos de ms).
	sem := make(chan struct{}, 8)
	var wg sync.WaitGroup
	for i := range repos {
		wg.Add(1)
		go func(r *Repo) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			c, cancel := context.WithTimeout(ctx, 20*time.Second)
			defer cancel()
			status(c, r)
			prBase := map[string]string{}
			for _, pr := range snap.Open[prKey(r.Remote)] {
				prBase[pr.Head] = pr.Base
			}
			branches(c, r, cfg.Me, prBase)
		}(&repos[i])
	}
	wg.Wait()
	sort.Slice(repos, func(i, j int) bool { return strings.ToLower(repos[i].Name) < strings.ToLower(repos[j].Name) })
	// Sin caché de PRs (las pruebas) igual se calcula el estado de cada repo: lo local no depende de GitHub.
	applyPRs(repos, snap)
	s.tickets.apply(repos)
	prsAt, prsErr := snap.OpenAt, snap.Error

	ignoredN := 0
	if entries, err := os.ReadDir(s.ignored); err == nil {
		for _, e := range entries {
			if e.IsDir() {
				ignoredN++
			}
		}
	}
	return Scan{Root: s.root, Ignored: s.ignored, IgnoredN: ignoredN, Repos: repos, PRsAt: prsAt, PRsError: prsErr,
		ScannedAt: time.Now().Format(time.RFC3339), TookMS: time.Since(start).Milliseconds()}
}

// Por SSH esta Mac puede entrar con la llave de la cuenta personal, que no ve los repos de la org («Repository not
// found», medido el 2026-12-10 con 9 de 35). El reintento va por HTTPS con la sesión de `gh`, sólo para ese comando y sin
// tocar el .gitconfig ni los remotos.
//
// ⚠ No sirve reescribir la URL con `-c url.https://….insteadOf=git@…`: el ~/.gitconfig de Miguel tiene la regla
// inversa (`https://github.com/Creditop-SAS/` → SSH) y el fetch terminaba otra vez en SSH (medido con GIT_TRACE: el
// rodeo anterior nunca salió por HTTPS). Por eso se le pasa la URL HTTPS directa con el dueño en minúsculas: GitHub no
// distingue mayúsculas, la regla sí, y no la reescribe. El refspec deja las ramas en origin/* como un fetch normal.
var ghCredential = []string{"-c", "credential.https://github.com.helper=", "-c", "credential.https://github.com.helper=!gh auth git-credential"}

var reGitHubRemote = regexp.MustCompile(`^(?:git@github\.com[^:]*:|ssh://git@github\.com[^/]*/|https://github\.com/)([^/]+)/(.+?)(?:\.git)?/?$`)

// httpsURL: la URL HTTPS de un remoto de GitHub, o "" si no es de GitHub.
func httpsURL(remote string) string {
	m := reGitHubRemote.FindStringSubmatch(strings.TrimSpace(remote))
	if m == nil {
		return ""
	}
	return "https://github.com/" + strings.ToLower(m[1]) + "/" + m[2] + ".git"
}

// fetch trae origin de un clone (sin tocar el working tree: sólo las ramas remotas). Con tope: una conexión muerta
// (la Mac durmió) dejó colgado un fetch 3,5 h el 2026-11-25; git corta si baja de 1 KB/s durante 60 s.
func fetch(ctx context.Context, clone string) error {
	run := func(pre []string, from ...string) error {
		c, cancel := context.WithTimeout(ctx, 3*time.Minute)
		defer cancel()
		args := append([]string{"-c", "http.lowSpeedLimit=1000", "-c", "http.lowSpeedTime=60"}, pre...)
		args = append(args, "-C", clone, "fetch", "--prune", "--quiet")
		cmd := exec.CommandContext(c, "git", append(args, from...)...)
		cmd.Env = append(os.Environ(), "GIT_TERMINAL_PROMPT=0", "LC_ALL=C")
		cmd.WaitDelay = 5 * time.Second
		var stderr bytes.Buffer
		cmd.Stderr = &stderr
		if err := cmd.Run(); err != nil {
			if msg := strings.TrimSpace(stderr.String()); msg != "" {
				return &fetchError{msg}
			}
			return err
		}
		return nil
	}
	err := run(nil, "origin")
	if err == nil {
		return nil
	}
	remote, _ := gitOut(ctx, clone, "remote", "get-url", "origin")
	u := httpsURL(remote)
	if u == "" {
		return err
	}
	return run(ghCredential, u, "+refs/heads/*:refs/remotes/origin/*")
}

type fetchError struct{ msg string }

func (e *fetchError) Error() string { return strings.SplitN(e.msg, "\n", 2)[0] }

// Update es lo que pasó al poner al día un repo.
type Update struct {
	// Result: updated (avanzó) · current (ya estaba al día) · skipped (no se puede sin decidir algo) · error.
	Result string `json:"result"`
	Detail string `json:"detail,omitempty"`
	From   string `json:"from,omitempty"`
	To     string `json:"to,omitempty"`
	Count  int    `json:"count,omitempty"` // commits que entraron
}

// update pone al día un repo: trae origin y, si la rama sigue a una remota y sólo le faltan commits, avanza
// (`merge --ff-only`: lo mismo que un `git pull` que no puede mezclar ni reescribir nada). No avanza si la rama tiene
// commits propios que la remota no tiene (habría que mezclar o rebasar: eso se decide a mano) ni si está en un commit
// suelto. Con cambios sin commitear avanza igual: git se niega solo si el avance pisaría uno de esos archivos, y
// entonces se informa.
func update(ctx context.Context, repo string) Update {
	if err := fetch(ctx, repo); err != nil {
		return Update{Result: "error", Detail: "no se pudo traer de GitHub: " + err.Error()}
	}
	return advance(ctx, repo)
}

// updateClean es update para el botón de recargar, que pone al día TODOS los repos de una: trae siempre, pero no
// mueve un repo con archivos sin commitear, porque puede ser el de otra sesión trabajando (Miguel, 2026-12-11).
func updateClean(ctx context.Context, repo string) Update {
	if err := fetch(ctx, repo); err != nil {
		return Update{Result: "error", Detail: "no se pudo traer de GitHub: " + err.Error()}
	}
	out, err := gitOut(ctx, repo, "status", "--porcelain")
	if err != nil {
		// Sin leer el estado no se sabe si hay trabajo de otra sesión: se salta (antes, un error dejaba pasar).
		return Update{Result: "skipped", Detail: "no se pudo leer si tiene cambios sin commitear (git status: " + firstLine(err) + "): se trajo de GitHub y no se movió"}
	}
	if out != "" {
		return Update{Result: "skipped", Detail: "tiene cambios sin commitear: se trajo de GitHub y no se movió"}
	}
	if what, ago, ok := recentWork(ctx, repo, time.Now()); ok {
		return Update{Result: "skipped", Detail: fmt.Sprintf("alguien trabajó en el repo hace %s (%s): puede ser otra sesión; se trajo de GitHub y no se movió", ago.Round(time.Second), what)}
	}
	return advance(ctx, repo)
}

// recentWindow: cuánto tiempo después de un commit, un cambio de rama o un rebase el repo se da por «en uso» por otra
// sesión. Lo pidió la revisión del 2026-12-12: limpio no quiere decir libre, y el CLAUDE.md ya pedía mirar el reflog
// antes de mover uno.
var recentWindow = 10 * time.Minute

// workVerbs: las entradas del reflog de HEAD que son trabajo de alguien. No cuentan merge ni pull: así avanza este
// mismo botón (`merge --ff-only`), y apretarlo dos veces no puede frenar la segunda.
var workVerbs = []string{"commit", "checkout", "rebase", "reset", "cherry-pick", "revert", "am"}

// recentWork busca en el reflog de HEAD lo último que alguien hizo en el repo dentro de recentWindow. Devuelve qué fue
// (la entrada, en una línea) y hace cuánto. Sin reflog (un clon recién hecho, o si git falla) no hay nada reciente.
func recentWork(ctx context.Context, repo string, now time.Time) (what string, ago time.Duration, ok bool) {
	out, err := gitOut(ctx, repo, "reflog", "-n", "20", "--date=unix", "--format=%gd%x09%gs", "HEAD")
	if err != nil {
		return "", 0, false
	}
	for _, line := range strings.Split(out, "\n") {
		sel, subject, found := strings.Cut(line, "\t")
		if !found {
			continue
		}
		i, j := strings.Index(sel, "@{"), strings.LastIndex(sel, "}")
		if i < 0 || j <= i+2 {
			continue
		}
		ts, err := strconv.ParseInt(sel[i+2:j], 10, 64)
		if err != nil {
			continue
		}
		ago := now.Sub(time.Unix(ts, 0))
		if ago > recentWindow {
			return "", 0, false // el reflog va del más nuevo al más viejo: lo que sigue es más viejo todavía
		}
		// «commit (amend): …», «checkout: moving from qa to x», «rebase (finish): …»: el verbo es la primera palabra
		verb := strings.Fields(strings.SplitN(subject, ":", 2)[0])
		if len(verb) > 0 && contains(workVerbs, verb[0]) {
			if r := []rune(subject); len(r) > 80 {
				subject = string(r[:80]) + "…"
			}
			return subject, max(ago, 0), true
		}
	}
	return "", 0, false
}

// updateMany pone al día varios repos con fn (update o updateClean), de a 4 para no abrir 35 conexiones a GitHub a la
// vez. La usan el botón de recargar (postUpdate) y `repos update --all`. Devuelve qué pasó con cada uno, por nombre.
func updateMany(ctx context.Context, repos []string, fn func(context.Context, string) Update) map[string]Update {
	results := map[string]Update{}
	var mu sync.Mutex
	var wg sync.WaitGroup
	sem := make(chan struct{}, 4)
	for _, c := range repos {
		wg.Add(1)
		go func(c string) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			u := fn(ctx, c)
			mu.Lock()
			results[filepath.Base(c)] = u
			mu.Unlock()
		}(c)
	}
	wg.Wait()
	return results
}

// advance avanza la rama hasta su upstream si sólo le faltan commits (lo que ya está traído; no sale a la red).
func advance(ctx context.Context, repo string) Update {
	branch, _ := gitOut(ctx, repo, "symbolic-ref", "--quiet", "--short", "HEAD")
	if branch == "" {
		return Update{Result: "skipped", Detail: "está en un commit suelto, sin rama: se trajo de GitHub y no se movió"}
	}
	upstream, err := gitOut(ctx, repo, "rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}")
	if err != nil || upstream == "" {
		return Update{Result: "skipped", Detail: "la rama " + branch + " no sigue ninguna remota (nunca se subió): se trajo de GitHub y no se movió"}
	}
	lr, err := gitOut(ctx, repo, "rev-list", "--left-right", "--count", "HEAD...@{u}")
	f := strings.Fields(lr)
	if err != nil || len(f) != 2 {
		return Update{Result: "error", Detail: "no se pudo comparar con " + upstream}
	}
	ahead, _ := strconv.Atoi(f[0])
	behind, _ := strconv.Atoi(f[1])
	if behind == 0 {
		return Update{Result: "current", Detail: branch + " ya tiene todo lo de " + upstream}
	}
	if ahead > 0 {
		return Update{Result: "skipped", Detail: fmt.Sprintf("%s tiene %d %s y le faltan %d de %s: hay que mezclar o rebasar a mano", branch, ahead, plural(ahead, "commit propio", "commits propios"), behind, upstream)}
	}
	from, _ := gitOut(ctx, repo, "rev-parse", "--short", "HEAD")
	c, cancel := context.WithTimeout(ctx, 2*time.Minute)
	defer cancel()
	cmd := exec.CommandContext(c, "git", "-C", repo, "merge", "--ff-only", "--quiet", "@{u}")
	cmd.Env = append(os.Environ(), "GIT_TERMINAL_PROMPT=0", "LC_ALL=C")
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		msg := strings.TrimSpace(stderr.String())
		if strings.Contains(msg, "would be overwritten") {
			return Update{Result: "skipped", Detail: "tus cambios sin commitear tocan archivos que llegan de " + upstream + ": guardalos o descartalos antes"}
		}
		if msg == "" {
			msg = err.Error()
		}
		return Update{Result: "error", Detail: strings.SplitN(msg, "\n", 2)[0]}
	}
	to, _ := gitOut(ctx, repo, "rev-parse", "--short", "HEAD")
	return Update{Result: "updated", From: from, To: to, Count: behind, Detail: fmt.Sprintf("%s avanzó %d %s hasta %s", branch, behind, plural(behind, "commit", "commits"), upstream)}
}

func plural(n int, one, many string) string {
	if n == 1 {
		return one
	}
	return many
}
