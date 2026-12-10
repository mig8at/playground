package main

// Qué repos hay en la Mac y en qué estado está cada uno, leído con git y sin red.
//
// Tres clases, que son las tres secciones de la barra:
//
//   - los REPOS: los clones de verdad (una carpeta con `.git` adentro) de ~/Desktop/CREDITOP/github, más my-tools;
//   - las COPIAS: los worktrees de esos clones, estén donde estén (en github/ con un sufijo, o los que abre una sesión
//     de Claude en /private/tmp o en .claude/worktrees), con la carpeta del clone del que salen;
//   - lo que NO se lista: ~/Desktop/CREDITOP/main-clones, los clones sólo-main que contextualizan a knowledge/. Esos no
//     se tocan desde acá (los pone al día `make knowledge-check FETCH=1`), y un worktree que salga de ellos tampoco se ve.
//
// ⚠ Todas las lecturas van con GIT_OPTIONAL_LOCKS=0: `git status` refresca el índice y toma su candado si puede, y
// varias sesiones de Claude trabajan en estos mismos repos. Sin eso, mirar el estado le podía hacer fallar un commit a
// otra sesión («index.lock exists»).

import (
	"bufio"
	"bytes"
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Repo es un clone o un worktree con su estado.
type Repo struct {
	Name string `json:"name"`
	Path string `json:"path"`
	// Kind: clone · worktree.
	Kind string `json:"kind"`
	// Origin es, para un worktree, la carpeta del clone del que sale; Owner, quién lo abrió: claude (una sesión, en
	// /private/tmp o .claude/worktrees) o manual.
	Origin string `json:"origin,omitempty"`
	Owner  string `json:"owner,omitempty"`
	// Missing: el worktree está registrado pero su carpeta ya no existe (`git worktree prune` lo saca).
	Missing bool `json:"missing,omitempty"`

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

	Remote string `json:"remote,omitempty"` // la URL de origin, para el enlace a GitHub
	// Fetched es cuándo se trajo origin por última vez (la fecha de FETCH_HEAD): «atrasada» sólo vale contra eso.
	Fetched string `json:"fetched,omitempty"`
	Error   string `json:"error,omitempty"`
}

// Scan es lo que devuelve /api/repos.
type Scan struct {
	Root      string `json:"root"`
	Ignored   string `json:"ignored"`
	IgnoredN  int    `json:"ignored_count"`
	Repos     []Repo `json:"repos"`
	Worktrees []Repo `json:"worktrees"`
	ScannedAt string `json:"scanned_at"`
	TookMS    int64  `json:"took_ms"`
}

type scanner struct {
	root    string   // ~/Desktop/CREDITOP/github
	extra   []string // clones que no viven en root (my-tools)
	ignored string   // ~/Desktop/CREDITOP/main-clones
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

// clones: las carpetas de root con un `.git` que es carpeta, más las extra. Devuelve también los worktrees sueltos
// (un `.git` que es archivo) por si su clone no está en la lista.
func (s *scanner) clones() (clones, loose []string) {
	entries, _ := os.ReadDir(s.root)
	for _, e := range entries {
		if !e.IsDir() || strings.HasPrefix(e.Name(), ".") {
			continue
		}
		p := filepath.Join(s.root, e.Name())
		fi, err := os.Stat(filepath.Join(p, ".git"))
		switch {
		case err != nil:
			continue
		case fi.IsDir():
			clones = append(clones, p)
		default:
			loose = append(loose, p)
		}
	}
	for _, p := range s.extra {
		if fi, err := os.Stat(filepath.Join(p, ".git")); err == nil && fi.IsDir() {
			clones = append(clones, p)
		}
	}
	return clones, loose
}

type wtEntry struct {
	path, origin string
	prunable     bool
}

// worktrees de un clone, sin el principal.
func worktreesOf(ctx context.Context, clone string) []wtEntry {
	out, err := gitOut(ctx, clone, "worktree", "list", "--porcelain")
	if err != nil {
		return nil
	}
	var list []wtEntry
	var cur *wtEntry
	first := true
	for _, line := range strings.Split(out+"\n", "\n") {
		switch {
		case strings.HasPrefix(line, "worktree "):
			if first {
				first = false
				cur = nil // el primero es el clone mismo
				continue
			}
			list = append(list, wtEntry{path: strings.TrimPrefix(line, "worktree "), origin: clone})
			cur = &list[len(list)-1]
		case strings.HasPrefix(line, "prunable") && cur != nil:
			cur.prunable = true
		}
	}
	return list
}

func ownerOf(path string) string {
	if strings.Contains(path, "/.claude/worktrees/") || strings.HasPrefix(path, "/private/tmp/") || strings.HasPrefix(path, "/tmp/") || strings.HasPrefix(path, "/private/var/folders/") {
		return "claude"
	}
	return "manual"
}

// status llena el estado de un repo con `git status --porcelain=v2 --branch` (rama, upstream y adelante/atrás en una
// sola llamada) y la distancia a la rama de integración.
func status(ctx context.Context, r *Repo) {
	out, err := gitOut(ctx, r.Path, "status", "--porcelain=v2", "--branch", "--untracked-files=normal")
	if err != nil {
		r.Error = "git status falló: " + firstLine(err)
		return
	}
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
				r.Ahead, _ = strconv.Atoi(strings.TrimPrefix(f[0], "+"))
				r.Behind, _ = strconv.Atoi(strings.TrimPrefix(f[1], "-"))
			}
		case strings.HasPrefix(line, "? "):
			r.Untracked++
		case strings.HasPrefix(line, "u "):
			r.Conflicts++
		case strings.HasPrefix(line, "1 "), strings.HasPrefix(line, "2 "):
			r.Changed++
		}
	}
	for _, b := range []string{"qa", "develop", "main", "master"} {
		ref := "refs/remotes/origin/" + b
		if _, err := gitOut(ctx, r.Path, "rev-parse", "--verify", "-q", ref); err != nil {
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

func firstLine(err error) string {
	if ee, ok := err.(*exec.ExitError); ok && len(ee.Stderr) > 0 {
		return string(bytes.SplitN(bytes.TrimSpace(ee.Stderr), []byte("\n"), 2)[0])
	}
	return err.Error()
}

// meta: origin y la última vez que se trajo, que son del clone (los worktrees comparten su .git).
func meta(ctx context.Context, clone string) (remote, fetched string) {
	remote, _ = gitOut(ctx, clone, "config", "--get", "remote.origin.url")
	if fi, err := os.Stat(filepath.Join(clone, ".git", "FETCH_HEAD")); err == nil {
		fetched = fi.ModTime().Format(time.RFC3339)
	}
	return
}

func (s *scanner) scan(ctx context.Context) Scan {
	start := time.Now()
	clones, loose := s.clones()

	var repos, wts []Repo
	seenWT := map[string]bool{}
	type cmeta struct{ remote, fetched string }
	metas := map[string]cmeta{}
	for _, c := range clones {
		rm, f := meta(ctx, c)
		metas[c] = cmeta{rm, f}
		repos = append(repos, Repo{Name: filepath.Base(c), Path: c, Kind: "clone", Remote: rm, Fetched: f})
		for _, w := range worktreesOf(ctx, c) {
			if under(w.path, s.ignored) {
				continue
			}
			seenWT[w.path] = true
			wts = append(wts, Repo{Name: filepath.Base(w.path), Path: w.path, Kind: "worktree", Origin: c,
				Owner: ownerOf(w.path), Missing: w.prunable, Remote: rm, Fetched: f})
		}
	}
	// Un worktree en github/ cuyo clone no está en la lista (vive en otro lado): se muestra igual, salvo que salga de
	// los clones de knowledge.
	for _, p := range loose {
		if seenWT[p] {
			continue
		}
		common, err := gitOut(ctx, p, "rev-parse", "--path-format=absolute", "--git-common-dir")
		if err != nil {
			continue
		}
		origin := filepath.Dir(common)
		if under(origin, s.ignored) {
			continue
		}
		m, ok := metas[origin]
		if !ok {
			m.remote, m.fetched = meta(ctx, origin)
		}
		wts = append(wts, Repo{Name: filepath.Base(p), Path: p, Kind: "worktree", Origin: origin, Owner: ownerOf(p),
			Remote: m.remote, Fetched: m.fetched})
	}

	// El estado de cada uno, en paralelo (son ~80 y `git status` de un monolito tarda unos cientos de ms).
	all := make([]*Repo, 0, len(repos)+len(wts))
	for i := range repos {
		all = append(all, &repos[i])
	}
	for i := range wts {
		all = append(all, &wts[i])
	}
	sem := make(chan struct{}, 8)
	var wg sync.WaitGroup
	for _, r := range all {
		if r.Missing {
			continue
		}
		wg.Add(1)
		go func(r *Repo) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			c, cancel := context.WithTimeout(ctx, 20*time.Second)
			defer cancel()
			status(c, r)
		}(r)
	}
	wg.Wait()

	sort.Slice(repos, func(i, j int) bool { return strings.ToLower(repos[i].Name) < strings.ToLower(repos[j].Name) })
	sort.Slice(wts, func(i, j int) bool {
		if wts[i].Origin != wts[j].Origin {
			return filepath.Base(wts[i].Origin) < filepath.Base(wts[j].Origin)
		}
		return wts[i].Name < wts[j].Name
	})

	ignoredN := 0
	if entries, err := os.ReadDir(s.ignored); err == nil {
		for _, e := range entries {
			if e.IsDir() {
				ignoredN++
			}
		}
	}
	return Scan{Root: s.root, Ignored: s.ignored, IgnoredN: ignoredN, Repos: repos, Worktrees: wts,
		ScannedAt: time.Now().Format(time.RFC3339), TookMS: time.Since(start).Milliseconds()}
}

// viaGH: por SSH esta Mac puede entrar con la llave de la cuenta personal, que no ve los repos de la org («Repository
// not found», medido el 2026-12-10 con vtex). El reintento va por HTTPS con la sesión de `gh`, sólo para ese comando y
// sin tocar el .gitconfig ni los remotos: lo mismo que hace `make knowledge-check FETCH=1` (cmd/knowledge), más el
// alias de host `github.com-mig` que usan legacy-backend y frontend-monorepo.
var viaGH = []string{
	"-c", "url.https://github.com/Creditop-SAS/.insteadOf=git@github.com:Creditop-SAS/",
	"-c", "url.https://github.com/Creditop-SAS/.insteadOf=git@github.com-mig:Creditop-SAS/",
	"-c", "credential.https://github.com.helper=",
	"-c", "credential.https://github.com.helper=!gh auth git-credential",
}

// fetch trae origin de un clone (sin tocar el working tree: sólo las ramas remotas). Con tope: una conexión muerta
// (la Mac durmió) dejó colgado un fetch 3,5 h el 2026-11-25; git corta si baja de 1 KB/s durante 60 s.
func fetch(ctx context.Context, clone string) error {
	run := func(extra []string) error {
		c, cancel := context.WithTimeout(ctx, 3*time.Minute)
		defer cancel()
		args := append([]string{"-c", "http.lowSpeedLimit=1000", "-c", "http.lowSpeedTime=60"}, extra...)
		cmd := exec.CommandContext(c, "git", append(args, "-C", clone, "fetch", "--prune", "--quiet", "origin")...)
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
	if err := run(nil); err != nil {
		return run(viaGH)
	}
	return nil
}

type fetchError struct{ msg string }

func (e *fetchError) Error() string { return strings.SplitN(e.msg, "\n", 2)[0] }
