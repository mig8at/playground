package main

import (
	"context"
	"sort"
	"strconv"
	"strings"
	"sync"
)

// Branch es una rama local de trabajo que salió de la base en la que está el repo (Trunk). Pedido de Miguel
// (2026-12-10): verlas colgadas del repo como subcarpetas, «si el repo está en qa, que salgan las ramas en las que
// estoy trabajando a partir de qa».
type Branch struct {
	Name     string `json:"name"`
	Current  bool   `json:"current,omitempty"`  // es la rama en la que está el repo
	Ahead    int    `json:"ahead"`              // sus commits que la base no tiene
	Pending  int    `json:"pending"`            // de ésos, los que no entraron a la base de otra forma (squash, cherry-pick)
	Behind   int    `json:"behind"`             // commits de la base que le faltan (nació o quedó atrás)
	Upstream string `json:"upstream,omitempty"` // la remota que sigue
	Gone     bool   `json:"gone,omitempty"`     // la seguía y en GitHub ya no está (casi siempre: se mergeó y se borró)
	Date     string `json:"date"`               // su último commit
	How      string `json:"how"`                // cómo se supo su base: upstream · name · history
}

// Done son las ramas de la base cuyo trabajo ya entró a ella (no se listan: Miguel, «que no genere ruido»).
type Done struct {
	Name string `json:"name"`
	Date string `json:"date"`
}

// baseOrder: las bases posibles y, en empate, cuál gana (qa primero: de ahí salen casi todas las ramas).
var baseOrder = []string{"qa", "lab", "develop", "main", "staging", "master"}

/* branches llena r.Trunk (la base: la rama en la que está el repo si es de integración, o de la que salió la actual) y
 * r.Branches (las ramas locales que salieron de esa base). Sin red y sin candados: un `for-each-ref` que mide cada rama
 * contra todas las bases a la vez (~70 ms en legacy-backend con 45 ramas).
 *
 * De qué base salió una rama se decide así, en orden:
 *   1. upstream: sigue a origin/<base> (la sacaste con `git switch -c x origin/qa`, o `--track`);
 *   2. name: el nombre termina en -<base> (fix/CORE-654-otp-error-lab);
 *   3. history: la base contra la que tiene MENOS commits propios. Una rama sacada de qa tiene contra main sus commits
 *      más los de qa que main todavía no tiene; en empate (la base estaba igual en las dos), la del repo y después
 *      baseOrder. */
func branches(ctx context.Context, r *Repo) {
	// Las bases candidatas: las de bases.json primero (su orden gana en un empate) y después las de integración. De las
	// de bases.json quedan en r.Bases sólo las que existen en origin.
	var bases []string
	configured := r.Bases
	r.Bases = nil
	for _, b := range append(append([]string{}, configured...), baseOrder...) {
		if contains(bases, b) {
			continue
		}
		if _, err := gitOut(ctx, r.Path, "rev-parse", "-q", "--verify", "refs/remotes/origin/"+b); err == nil {
			bases = append(bases, b)
			if contains(configured, b) {
				r.Bases = append(r.Bases, b)
			}
		}
	}
	if len(bases) == 0 {
		return
	}
	format := "%(objectname)%00%(refname:short)%00%(upstream:short)%00%(upstream:track)%00%(committerdate:iso-strict)%00%(HEAD)"
	for _, b := range bases {
		format += "%00%(ahead-behind:refs/remotes/origin/" + b + ")"
	}
	out, err := gitOut(ctx, r.Path, "for-each-ref", "--format="+format, "refs/heads")
	if err != nil {
		return
	}
	type row struct {
		Branch
		ab  map[string][2]int
		sha string
	}
	var rows []row
	for _, line := range strings.Split(strings.TrimSpace(out), "\n") {
		f := strings.Split(line, "\x00")
		if len(f) != 6+len(bases) {
			continue
		}
		rw := row{Branch: Branch{Name: f[1], Upstream: f[2], Gone: f[3] == "[gone]", Date: f[4], Current: f[5] == "*"},
			ab: map[string][2]int{}, sha: f[0]}
		for i, b := range bases {
			if n := strings.Fields(f[6+i]); len(n) == 2 {
				a, _ := strconv.Atoi(n[0])
				bh, _ := strconv.Atoi(n[1])
				rw.ab[b] = [2]int{a, bh}
			}
		}
		rows = append(rows, rw)
	}

	baseOf := func(rw row, prefer string) (string, string) {
		if b, ok := strings.CutPrefix(rw.Upstream, "origin/"); ok {
			if _, has := rw.ab[b]; has {
				return b, "upstream"
			}
		}
		for _, b := range bases {
			if strings.HasSuffix(rw.Name, "-"+b) {
				return b, "name"
			}
		}
		best := ""
		for _, b := range append([]string{prefer}, bases...) {
			ab, ok := rw.ab[b]
			if !ok {
				continue
			}
			if best == "" || ab[0] < rw.ab[best][0] {
				best = b
			}
		}
		return best, "history"
	}

	// La base del repo: la rama en la que está, si es una base; si no, la base de la rama en la que está.
	switch {
	case r.Branch != "" && (sharedBranches[r.Branch] || contains(bases, r.Branch)):
		r.Trunk = r.Branch
	case r.Branch != "":
		for _, rw := range rows {
			if rw.Current {
				r.Trunk, _ = baseOf(rw, "")
			}
		}
	}
	if r.Trunk == "" {
		return
	}
	if !contains(bases, r.Trunk) {
		return // la base no está en origin: no hay contra qué medir
	}
	for _, rw := range rows {
		if sharedBranches[rw.Name] || contains(bases, rw.Name) {
			continue
		}
		b, how := baseOf(rw, r.Trunk)
		if b != r.Trunk {
			continue
		}
		rw.Branch.How = how
		rw.Branch.Ahead, rw.Branch.Behind = rw.ab[b][0], rw.ab[b][1]
		if rw.Ahead > 0 {
			rw.Branch.Pending = pending(ctx, r.Path, rw.sha, "refs/remotes/origin/"+b)
		}
		// terminada: todo lo suyo ya está en la base (mergeada, o entró por squash o cherry-pick). La actual se muestra
		// igual: es donde estás parado.
		if rw.Pending == 0 && !rw.Current {
			r.Done = append(r.Done, Done{Name: rw.Name, Date: rw.Date})
			continue
		}
		r.Branches = append(r.Branches, rw.Branch)
	}
	sort.SliceStable(r.Done, func(i, j int) bool { return r.Done[i].Date > r.Done[j].Date })
	// la más reciente arriba: es en la que estás trabajando
	sort.SliceStable(r.Branches, func(i, j int) bool { return r.Branches[i].Date > r.Branches[j].Date })
}

func contains(list []string, s string) bool {
	for _, x := range list {
		if x == s {
			return true
		}
	}
	return false
}

// pendingCache: `git cherry` por rama y base, guardado por sus commits (no cambia mientras no cambien). El escaneo corre
// cada 30 s y una rama con 400 commits de base nuevos tarda ~0,3 s.
var pendingCache sync.Map

/* pending: cuántos commits de la rama NO están en la base, contando como «están» los que entraron con otro hash
 * (rebase, cherry-pick, o un squash de un solo commit): `git cherry` los marca con «-». Un squash de varios commits no
 * se reconoce así; si su rama en GitHub ya se borró, la fila lo dice (Gone). */
func pending(ctx context.Context, dir, sha, base string) int {
	baseSHA, err := gitOut(ctx, dir, "rev-parse", base)
	if err != nil {
		return 0
	}
	key := dir + "\x00" + sha + "\x00" + strings.TrimSpace(baseSHA)
	if n, ok := pendingCache.Load(key); ok {
		return n.(int)
	}
	out, err := gitOut(ctx, dir, "cherry", base, sha)
	if err != nil {
		return 0
	}
	n := strings.Count("\n"+out, "\n+ ")
	pendingCache.Store(key, n)
	return n
}
