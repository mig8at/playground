package main

/* Limpiar lo que ya está en main (Miguel, 2026-12-10): «todas las ramas mías que ya estén en main, que no hagan falta
 * ni en PRs ni en local». qa, lab y develop son ambientes en paralelo; lo que cuenta es main.
 *
 * «Ya está en main» se mide por CONTENIDO, no por hash: lo que la rama cambió desde que salió de su base (la base contra
 * la que tiene menos commits propios, como en el árbol) se aplica sobre origin/main con `git merge-tree`, y si main
 * queda igual, ya lo tiene (entró por squash, rebase, cherry-pick o reescrito igual). Sin conflicto y con el mismo árbol:
 * nada de la rama falta en main. Un conflicto, o un árbol distinto, la deja. Si además la rama es ancestro de main, está
 * por hash. ~20 ms por rama.
 *
 * Qué se borra, y sólo si es tuyo:
 *   - la rama local, si está en main y todos sus commits propios son tuyos (o su último, si no tiene propios);
 *   - la rama en GitHub y su PR abierto, si está en main y es tuya (el PR es tuyo, o todos sus commits propios);
 *   - nada de una rama cuya copia local tiene algo que main no tiene (trabajo pendiente), ni de una en la que está
 *     parado el repo o una copia (worktree), ni las bases (main, qa, lab, develop…), ni en GitHub fuera de Creditop-SAS.
 * Antes de borrar, guarda cada rama con su commit en ~/.cache/my-tools/repos-prune/<fecha>.json y deja una ref en el
 * repo (refs/prune-backup/<rama> y refs/prune-backup/origin/<rama>) para que git no tire esos commits: se recupera con
 * `git branch <rama> refs/prune-backup/<rama>` (y `git push origin refs/prune-backup/origin/<rama>:refs/heads/<rama>`
 * la de GitHub). */

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// PruneItem es una rama tuya que ya está en main, con lo que se borraría de ella.
type PruneItem struct {
	Repo      string `json:"repo"`
	Path      string `json:"path"`
	Branch    string `json:"branch"`
	Base      string `json:"base"`                 // de dónde salió
	How       string `json:"how"`                  // ancestor (por hash) · content (por contenido)
	Local     bool   `json:"local"`                // se borra la rama local
	LocalSHA  string `json:"local_sha,omitempty"`  //
	Remote    bool   `json:"remote"`               // se borra la rama en GitHub
	RemoteSHA string `json:"remote_sha,omitempty"` //
	PR        *PR    `json:"pr,omitempty"`         // se cierra este PR
	Skip      string `json:"skip,omitempty"`       // está en main pero no se toca, y por qué
	Done      string `json:"done,omitempty"`       // al aplicar: lo que pasó
}

// Las ramas que nunca se borran, aunque estén en main.
var keepBranches = map[string]bool{"main": true, "master": true, "qa": true, "lab": true, "develop": true, "staging": true,
	"main-pro": true, "production": true, "prod": true, "HEAD": true}

type refInfo struct{ sha, name, email string }

func listRefs(ctx context.Context, dir, prefix string) map[string]refInfo {
	out, _ := gitOut(ctx, dir, "for-each-ref", "--format=%(refname)%00%(objectname)%00%(authorname)%00%(authoremail:trim)", prefix)
	refs := map[string]refInfo{}
	for _, line := range strings.Split(out, "\n") {
		f := strings.Split(line, "\x00")
		if len(f) != 4 {
			continue
		}
		name := strings.TrimPrefix(f[0], prefix)
		refs[name] = refInfo{sha: f[1], name: f[2], email: f[3]}
	}
	return refs
}

type mainChecker struct {
	ctx      context.Context
	dir      string
	bases    []string // las que existen en origin, en orden de preferencia
	main     string   // refs/remotes/origin/main (o master)
	mainTree string
	me       identity
}

// baseOf: la base de la que salió (la de menos commits propios) y cuántos tiene contra ella.
func (m mainChecker) baseOf(sha string) (string, int) {
	best, bestN := "", -1
	for _, b := range m.bases {
		n, err := gitOut(m.ctx, m.dir, "rev-list", "--count", "refs/remotes/origin/"+b+".."+sha)
		if err != nil {
			continue
		}
		c, _ := strconv.Atoi(n)
		if bestN < 0 || c < bestN {
			best, bestN = b, c
		}
	}
	return best, bestN
}

// inMain: si todo lo de la rama ya está en main, y cómo se supo.
func (m mainChecker) inMain(sha, base string) (bool, string) {
	if _, err := gitOut(m.ctx, m.dir, "merge-base", "--is-ancestor", sha, m.main); err == nil {
		return true, "ancestor"
	}
	mb, err := gitOut(m.ctx, m.dir, "merge-base", "refs/remotes/origin/"+base, sha)
	if err != nil || mb == "" {
		return false, ""
	}
	out, err := gitOut(m.ctx, m.dir, "merge-tree", "--write-tree", "--merge-base="+mb, m.main, sha)
	if err != nil { // sale con 1 si hay conflictos: algo de la rama choca con main
		return false, ""
	}
	if strings.SplitN(out, "\n", 2)[0] == m.mainTree {
		return true, "content"
	}
	return false, ""
}

// mine: todos sus commits propios (contra su base) son tuyos; sin propios, su último commit.
func (m mainChecker) mine(sha, base string, tip refInfo) bool {
	out, _ := gitOut(m.ctx, m.dir, "log", "--format=%an%x00%ae", "refs/remotes/origin/"+base+".."+sha)
	if strings.TrimSpace(out) == "" {
		return m.me.owns(tip.name, tip.email)
	}
	for _, line := range strings.Split(out, "\n") {
		f := strings.SplitN(line, "\x00", 2)
		if len(f) != 2 || !m.me.owns(f[0], f[1]) {
			return false
		}
	}
	return true
}

// repoRefs: lo que hace falta saber de un repo para decidir qué borrar de él.
type repoRefs struct {
	m             mainChecker
	local, remote map[string]refInfo
	busy          map[string]string // las ramas en las que está parado el repo o una de sus copias → la carpeta
	owner         bool              // la rama de GitHub se borra sólo en Creditop-SAS
	hasMain       bool
}

func readRefs(ctx context.Context, r Repo, me identity) repoRefs {
	x := repoRefs{m: mainChecker{ctx: ctx, dir: r.Path, me: me}, busy: map[string]string{}, owner: prKey(r.Remote) != ""}
	x.remote = listRefs(ctx, r.Path, "refs/remotes/origin/")
	x.local = listRefs(ctx, r.Path, "refs/heads/")
	for _, b := range baseOrder {
		if _, ok := x.remote[b]; ok {
			x.m.bases = append(x.m.bases, b)
		}
	}
	switch {
	case x.remote["main"].sha != "":
		x.m.main = "refs/remotes/origin/main"
	case x.remote["master"].sha != "":
		x.m.main = "refs/remotes/origin/master"
	}
	if x.m.main != "" {
		x.hasMain = true
		x.m.mainTree, _ = gitOut(ctx, r.Path, "rev-parse", x.m.main+"^{tree}")
	}
	if out, err := gitOut(ctx, r.Path, "worktree", "list", "--porcelain"); err == nil {
		dir := ""
		for _, line := range strings.Split(out, "\n") {
			if d, ok := strings.CutPrefix(line, "worktree "); ok {
				dir = d
			}
			if b, ok := strings.CutPrefix(line, "branch refs/heads/"); ok {
				x.busy[b] = dir
			}
		}
	}
	return x
}

// pruneRepo: las ramas tuyas de un repo que ya están en main.
func pruneRepo(ctx context.Context, r Repo, me identity, prs []PR) []PruneItem {
	x := readRefs(ctx, r, me)
	if !x.hasMain {
		return nil
	}
	m, local, remote, busy, owner := x.m, x.local, x.remote, x.busy, x.owner
	prByHead := map[string]PR{}
	for _, pr := range prs {
		prByHead[pr.Head] = pr
	}

	names := map[string]bool{}
	for n := range local {
		names[n] = true
	}
	for n, ref := range remote {
		_, hasPR := prByHead[n]
		if hasPR || me.owns(ref.name, ref.email) { // filtro barato: de las ~1300 de GitHub, sólo las tuyas
			names[n] = true
		}
	}
	var items []PruneItem
	for n := range names {
		if keepBranches[n] {
			continue
		}
		lref, hasLocal := local[n]
		rref, hasRemote := remote[n]
		it := PruneItem{Repo: r.Name, Path: r.Path, Branch: n}
		if pr, ok := prByHead[n]; ok {
			it.PR = &pr
		}
		// la local manda: si tiene algo que main no tiene, la rama sigue viva y no se toca nada de ella
		if hasLocal {
			base, _ := m.baseOf(lref.sha)
			in, how := m.inMain(lref.sha, base)
			if !in || !m.mine(lref.sha, base, lref) {
				continue
			}
			it.Local, it.LocalSHA, it.Base, it.How = true, lref.sha, base, how
		}
		if hasRemote && owner {
			base, _ := m.baseOf(rref.sha)
			in, how := m.inMain(rref.sha, base)
			if in && (it.PR != nil || m.mine(rref.sha, base, rref)) {
				it.Remote, it.RemoteSHA = true, rref.sha
				if it.Base == "" {
					it.Base, it.How = base, how
				}
			} else {
				it.PR = nil // la de GitHub tiene algo que main no: su PR sigue
			}
		} else {
			it.PR = nil
		}
		if !it.Local && !it.Remote {
			continue
		}
		if busy[n] != "" {
			it.Skip = "the repo (or a worktree of it) is on this branch: switch it to its base first"
		}
		items = append(items, it)
	}
	sort.Slice(items, func(i, j int) bool { return items[i].Branch < items[j].Branch })
	return items
}

// pruneAll: lo de todos los repos (o los elegidos), de a 6.
func pruneAll(ctx context.Context, repos []Repo, me identity, open map[string][]PR) []PruneItem {
	var mu sync.Mutex
	var wg sync.WaitGroup
	sem := make(chan struct{}, 6)
	var all []PruneItem
	for _, r := range repos {
		wg.Add(1)
		go func(r Repo) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			items := pruneRepo(ctx, r, me, open[prKey(r.Remote)])
			mu.Lock()
			all = append(all, items...)
			mu.Unlock()
		}(r)
	}
	wg.Wait()
	sort.SliceStable(all, func(i, j int) bool {
		if all[i].Repo != all[j].Repo {
			return all[i].Repo < all[j].Repo
		}
		return all[i].Branch < all[j].Branch
	})
	return all
}

// ghRun: gh con la sesión de Miguel; se reemplaza en las pruebas.
var ghRun = func(ctx context.Context, args ...string) error {
	cmd := exec.CommandContext(ctx, "gh", args...)
	cmd.Env = append(os.Environ(), "GH_PROMPT_DISABLED=1")
	out, err := cmd.CombinedOutput()
	if err != nil {
		return fmt.Errorf("%s", strings.TrimSpace(string(out)))
	}
	return nil
}

// applyPrune borra lo de cada item (el PR, la rama de GitHub, la local), después de guardarlo en backup.
func applyPrune(ctx context.Context, items []PruneItem, backup string) []PruneItem {
	if b, err := json.MarshalIndent(items, "", "  "); err == nil {
		_ = os.MkdirAll(filepath.Dir(backup), 0o755)
		_ = os.WriteFile(backup, b, 0o644)
	}
	for i := range items {
		it := &items[i]
		if it.Skip != "" {
			it.Done = "skipped: " + it.Skip
			continue
		}
		var done, failed []string
		repo := prKey(remoteURL(ctx, it.Path))
		if it.Local {
			_, _ = gitOut(ctx, it.Path, "update-ref", "refs/prune-backup/"+it.Branch, it.LocalSHA)
		}
		if it.Remote {
			_, _ = gitOut(ctx, it.Path, "update-ref", "refs/prune-backup/origin/"+it.Branch, it.RemoteSHA)
		}
		if it.PR != nil {
			if err := ghRun(ctx, "pr", "close", strconv.Itoa(it.PR.Number), "-R", prOwner+"/"+repo); err != nil {
				failed = append(failed, fmt.Sprintf("PR #%d: %v", it.PR.Number, err))
			} else {
				done = append(done, fmt.Sprintf("PR #%d closed", it.PR.Number))
			}
		}
		if it.Remote {
			ref := "repos/" + prOwner + "/" + repo + "/git/refs/heads/" + escapeRef(it.Branch)
			// «Reference does not exist»: ya no está en GitHub (la borró otro, o una vuelta anterior cortada): cuenta
			// como borrada y se limpia su copia local de origin.
			if err := ghRun(ctx, "api", "-X", "DELETE", ref, "--silent"); err != nil && !strings.Contains(err.Error(), "Reference does not exist") {
				failed = append(failed, "GitHub branch: "+err.Error())
			} else {
				done = append(done, "GitHub branch deleted")
				_, _ = gitOut(ctx, it.Path, "update-ref", "-d", "refs/remotes/origin/"+it.Branch)
			}
		}
		if it.Local {
			if _, err := gitOut(ctx, it.Path, "branch", "-D", it.Branch); err != nil {
				failed = append(failed, "local branch: "+firstLine(err))
			} else {
				done = append(done, "local branch deleted")
			}
		}
		it.Done = strings.Join(done, " · ")
		if len(failed) > 0 {
			it.Done = strings.TrimPrefix(it.Done+" · FAILED: "+strings.Join(failed, " · "), " · ")
		}
	}
	return items
}

func remoteURL(ctx context.Context, dir string) string {
	u, _ := gitOut(ctx, dir, "remote", "get-url", "origin")
	return u
}

// escapeRef: cada tramo de la rama, escapado para la URL de la API (feat/x → feat/x, con # o espacios escapados).
func escapeRef(branch string) string {
	parts := strings.Split(branch, "/")
	for i, p := range parts {
		parts[i] = url.PathEscape(p)
	}
	return strings.Join(parts, "/")
}

// pruneBackupDir: dónde quedan las listas de lo borrado (las pruebas lo cambian por una carpeta temporal).
var pruneBackupDir = func() string {
	home, _ := os.UserHomeDir()
	return filepath.Join(home, ".cache", "my-tools", "repos-prune")
}

func pruneBackupPath() string {
	return filepath.Join(pruneBackupDir(), time.Now().Format("2006-01-02T15-04-05")+".json")
}

// DeletePlan: lo que borraría la caneca de una rama (Miguel, 2026-12-10: «en vez del ícono de ramas, la canequita para
// borrar esa rama directamente desde ahí»). A diferencia de prune, la rama puede tener algo que main no: lo dice InMain,
// y la interfaz lo advierte antes del segundo toque.
type DeletePlan struct {
	PruneItem
	InMain bool `json:"in_main"` // todo lo de la rama ya está en main: no se pierde nada
	Own    int  `json:"own"`     // sus commits propios contra su base
}

var errNotDeletable = errors.New("not deletable")

// deleteRefusal: por qué la caneca no puede borrar una rama, con el dato para que la interfaz lo explique en español.
// Reason: base · busy (Worktree es la carpeta parada en ella; si es la del repo, Here) · theirs · nothing.
type deleteRefusal struct {
	Reason   string `json:"reason"`
	Worktree string `json:"worktree,omitempty"`
	Here     bool   `json:"here,omitempty"`
	msg      string
}

func (e *deleteRefusal) Error() string { return "not deletable: " + e.msg }
func (e *deleteRefusal) Unwrap() error { return errNotDeletable }

// planDelete: qué se borra de una rama elegida a mano. Se niega con una base, con una rama en la que está el repo o una
// copia, con una local que tiene commits de otros, y si no hay nada tuyo que borrar.
func planDelete(ctx context.Context, r Repo, branch string, me identity, prs []PR) (DeletePlan, error) {
	if keepBranches[branch] {
		return DeletePlan{}, &deleteRefusal{Reason: "base", msg: branch + " is a base branch"}
	}
	x := readRefs(ctx, r, me)
	if dir := x.busy[branch]; dir != "" {
		here := samePath(dir, r.Path)
		where := "the repo"
		if !here {
			where = "the worktree " + dir
		}
		return DeletePlan{}, &deleteRefusal{Reason: "busy", Worktree: dir, Here: here, msg: where + " is on " + branch + ": switch it to its base (or remove the worktree) first"}
	}
	p := DeletePlan{PruneItem: PruneItem{Repo: r.Name, Path: r.Path, Branch: branch}}
	for _, pr := range prs {
		if pr.Head == branch {
			pr := pr
			p.PR = &pr
		}
	}
	lref, hasLocal := x.local[branch]
	rref, hasRemote := x.remote[branch]
	tip := lref
	if hasLocal {
		base, own := x.m.baseOf(lref.sha)
		if !x.m.mine(lref.sha, base, lref) {
			return DeletePlan{}, &deleteRefusal{Reason: "theirs", msg: branch + " has commits by someone else"}
		}
		p.Local, p.LocalSHA, p.Base, p.Own = true, lref.sha, base, own
	}
	if hasRemote && x.owner {
		base, own := x.m.baseOf(rref.sha)
		if p.PR != nil || x.m.mine(rref.sha, base, rref) {
			p.Remote, p.RemoteSHA = true, rref.sha
			if !hasLocal {
				p.Base, p.Own, tip = base, own, rref
			}
		}
	}
	if !p.Remote {
		p.PR = nil // sin su rama de GitHub no se cierra el PR: lo cerraría alguien que no es el dueño de la rama
	}
	if !p.Local && !p.Remote {
		return DeletePlan{}, &deleteRefusal{Reason: "nothing", msg: "nothing of yours to delete in " + branch}
	}
	if x.hasMain {
		p.InMain, p.How = x.m.inMain(tip.sha, p.Base)
	}
	return p, nil
}

// deleteBranch: borra lo del plan (su PR, la rama de GitHub y la local), con respaldo como prune.
func deleteBranch(ctx context.Context, p DeletePlan) PruneItem {
	return applyPrune(ctx, []PruneItem{p.PruneItem}, pruneBackupPath())[0]
}

// samePath: la misma carpeta, aunque una venga por un enlace (en la Mac, /var es /private/var).
func samePath(a, b string) bool {
	ra, err1 := filepath.EvalSymlinks(a)
	rb, err2 := filepath.EvalSymlinks(b)
	if err1 != nil || err2 != nil {
		return filepath.Clean(a) == filepath.Clean(b)
	}
	return ra == rb
}
