package main

import (
	"context"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
)

// Branch es una rama local de trabajo que salió de la base en la que está el repo (Trunk). Pedido de Miguel
// (2026-12-10): verlas colgadas del repo como subcarpetas, «si el repo está en qa, que salgan las ramas en las que
// estoy trabajando a partir de qa».
type Branch struct {
	Name     string   `json:"name"`
	Current  bool     `json:"current,omitempty"`  // es la rama en la que está el repo
	Ahead    int      `json:"ahead"`              // sus commits que la base no tiene
	Pending  int      `json:"pending"`            // de ésos, los que no entraron a la base de otra forma (squash, cherry-pick)
	Behind   int      `json:"behind"`             // commits de la base que le faltan (nació o quedó atrás)
	Upstream string   `json:"upstream,omitempty"` // la remota que sigue
	Gone     bool     `json:"gone,omitempty"`     // la seguía y en GitHub ya no está (casi siempre: se mergeó y se borró)
	Date     string   `json:"date"`               // su último commit
	How      string   `json:"how"`                // cómo se supo su base: pr · upstream · name · history
	PR       *PR      `json:"pr,omitempty"`       // su PR abierto, si tiene
	Jira     *JiraRef `json:"jira,omitempty"`     // su issue de Jira: de su nombre, del título del PR o de su tarea (tickets.go)
	Task     *TaskRef `json:"task,omitempty"`     // la tarea del tablero que la declara en `ramas:`
	// Unpushed: sus commits que GitHub no tiene, contra origin/<rama> (no contra su upstream: una rama sacada con
	// --track origin/main sigue a main, y su «ahead» son sus commits, estén subidos o no; medido el 2026-12-10 con
	// feature/branch-payment-registration de legacy-application: ahead 11 de main, 0 sin subir). Unpublished: la rama
	// no está en GitHub. Con cualquiera de los dos, o sin PR, la rama va en naranja.
	Unpushed    int  `json:"unpushed,omitempty"`
	Unpublished bool `json:"unpublished,omitempty"`
}

// local: hay trabajo de esta rama que todavía no está en un PR al día (Miguel, 2026-12-10: el naranja es «se está
// trabajando todavía en local»; el verde, un PR abierto con todo subido).
func (b Branch) local() bool { return b.PR == nil || b.Unpushed > 0 || b.Unpublished }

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
// prBase: rama → la base a la que va su PR abierto. Manda sobre todo lo demás (Miguel, 2026-12-10: «en el repo en
// qa, sólo las ramas que se crearon a partir de qa»; una rama sacada de main con su PR a develop es de develop: a main
// no se le hacen PRs directos).
func branches(ctx context.Context, r *Repo, me identity, prBase map[string]string) {
	// Las bases candidatas: las de bases.json primero (su orden gana en un empate) y después las de integración. De las
	// de bases.json quedan en r.Bases sólo las que existen en origin.
	var bases []string
	configured := r.Bases
	r.Bases = nil
	for _, b := range append(append([]string{}, configured...), baseOrder...) {
		if contains(bases, b) {
			continue
		}
		if _, ok := r.originRefs(ctx)[b]; ok {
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
		if b, ok := prBase[rw.Name]; ok {
			if _, has := rw.ab[b]; has {
				return b, "pr"
			}
		}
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
		mine := false
		if rw.Ahead > 0 {
			rw.Branch.Pending, mine = pending(ctx, r.Path, rw.sha, "refs/remotes/origin/"+b, r.originRefs(ctx)[b], me)
		}
		/* Sólo las TUYAS y SIN MERGEAR (Miguel, 2026-12-10: «sólo ramas de mi persona… que no se hayan mergeado a la
		 * rama padre»). Terminada: todo lo suyo ya está en la base, se cuenta. De otro: no se muestra ni se cuenta. La
		 * rama en la que está el repo, si no cumple, igual se ve en la fila («› rama»). */
		if rw.Pending == 0 {
			r.Done = append(r.Done, Done{Name: rw.Name, Date: rw.Date})
			continue
		}
		if !mine {
			continue
		}
		if _, pushed := r.originRefs(ctx)[rw.Name]; !pushed {
			rw.Branch.Unpublished = true // nunca se subió: sin el `rev-list` que fallaba para decirlo
		} else if n, err := gitOut(ctx, r.Path, "rev-list", "--count", "refs/remotes/origin/"+rw.Name+".."+rw.sha); err == nil {
			rw.Branch.Unpushed, _ = strconv.Atoi(n)
		} else {
			rw.Branch.Unpublished = true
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

// identity: tus firmas en git (bases.json, `me`). Un commit es tuyo si su correo o su nombre de autor está acá.
type identity struct {
	Names  []string `json:"names"`
	Emails []string `json:"emails"`
}

func (id identity) owns(name, email string) bool {
	for _, n := range id.Names {
		if strings.EqualFold(n, name) {
			return true
		}
	}
	for _, e := range id.Emails {
		if strings.EqualFold(e, email) {
			return true
		}
	}
	return false
}

type work struct {
	pending int
	mine    bool
}

// pendingCache: lo que falta entrar de cada rama, por sus commits y los de la base (no cambia mientras no cambien). El
// escaneo corre cada 30 s; la primera vez, ~0,3 s por rama.
var pendingCache sync.Map

/* pending: cuántos commits de la rama NO entraron a la base, y si alguno de ésos es tuyo. Un commit «entró» si:
 *   - está en la base con otro hash (rebase, cherry-pick, squash de un solo commit): `git cherry` lo marca con «-»;
 *   - o la base tiene un commit con su mismo título: el squash de GitHub le agrega « (#N)», o lo lista en el cuerpo
 *     («* título») cuando junta varios. Medido el 2026-12-10: fix/CORE-845-delegated-origination-no-fga-on-card entró
 *     por el PR #1562 con cambios y `git cherry` lo daba por pendiente.
 * Un squash con un título distinto a todos los commits de la rama no se reconoce. */
// baseSHA: el commit de la base, si ya se conoce (`originRefs`); vacío, se pregunta.
func pending(ctx context.Context, dir, sha, base, baseSHA string, me identity) (int, bool) {
	if baseSHA == "" {
		out, err := gitOut(ctx, dir, "rev-parse", base)
		if err != nil {
			return 0, false
		}
		baseSHA = strings.TrimSpace(out)
	}
	key := dir + "\x00" + sha + "\x00" + baseSHA
	if w, ok := pendingCache.Load(key); ok {
		return w.(work).pending, w.(work).mine
	}
	out, err := gitOut(ctx, dir, "cherry", base, sha)
	if err != nil {
		return 0, false
	}
	var shas []string
	for _, line := range strings.Split(out, "\n") {
		if c, ok := strings.CutPrefix(line, "+ "); ok {
			shas = append(shas, strings.TrimSpace(c))
		}
	}
	w := work{}
	if len(shas) > 0 {
		subjects := baseSubjects(ctx, dir, baseSHA)
		log, _ := gitOut(ctx, dir, append([]string{"log", "--no-walk=unsorted", "--format=%s%x00%an%x00%ae"}, shas...)...)
		for _, line := range strings.Split(log, "\n") {
			f := strings.Split(line, "\x00")
			if len(f) != 3 || subjects[normSubject(f[0])] {
				continue
			}
			w.pending++
			if me.owns(f[1], f[2]) {
				w.mine = true
			}
		}
	}
	pendingCache.Store(key, w)
	return w.pending, w.mine
}

var subjectsCache sync.Map

var reTrailingPR = regexp.MustCompile(`\s*\(#\d+\)$`)

func normSubject(s string) string {
	return strings.ToLower(strings.TrimSpace(reTrailingPR.ReplaceAllString(strings.TrimSpace(s), "")))
}

// baseSubjects: los títulos de los últimos 6000 commits de la base, más las líneas «* …» de sus cuerpos (lo que lista un
// squash de GitHub). ~70 ms en legacy-backend; en caché por el commit de la base.
func baseSubjects(ctx context.Context, dir, baseSHA string) map[string]bool {
	key := dir + "\x00" + baseSHA
	if m, ok := subjectsCache.Load(key); ok {
		return m.(map[string]bool)
	}
	m := map[string]bool{}
	out, _ := gitOut(ctx, dir, "log", "--max-count=6000", "--format=%x01%s%n%b", baseSHA)
	for _, line := range strings.Split(out, "\n") {
		if s, ok := strings.CutPrefix(line, "\x01"); ok {
			m[normSubject(s)] = true
		} else if s, ok := strings.CutPrefix(strings.TrimSpace(line), "* "); ok {
			m[normSubject(s)] = true
		}
	}
	subjectsCache.Store(key, m)
	return m
}
