package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

/* Tus PRs en GitHub: los abiertos (con su rama) y cuántos abriste en cada repo en los últimos 6 meses. Con eso Muelle
 * ordena los repos (arriba los que más trabajás) y los colorea: verde con un PR abierto, naranja con ramas tuyas sin
 * PR, gris sin nada (Miguel, 2026-12-10).
 *
 * Sale a la red, así que va aparte del escaneo y en caché (también en disco, para que un reinicio no la pierda):
 *   - los abiertos: una consulta GraphQL (~1 s), cada 5 min y al tocar «Traer de GitHub»;
 *   - la cuenta: `gh search prs` (~18 s: pagina), cada 12 h.
 * Si GitHub no contesta, queda lo último que se trajo y el error. Sólo los repos de Creditop-SAS. */

// PR es un PR tuyo abierto.
type PR struct {
	Number  int    `json:"number"`
	Title   string `json:"title"`
	URL     string `json:"url"`
	Head    string `json:"head"` // su rama
	Base    string `json:"base"` // a dónde va
	Draft   bool   `json:"draft,omitempty"`
	Updated string `json:"updated"`

	// Cómo está el PR en GitHub (Miguel, 2026-12-10: «un rojito cuando no pasó Sonar o CodeRabbit, para ir a ver
	// qué pasa; naranjita si tengo comentarios»). Health lo resume: bad · attention · ok.
	Health   string   `json:"health,omitempty"`
	Checks   string   `json:"checks,omitempty"`   // ok · fail · pending · "" (sin checks)
	Failed   []string `json:"failed,omitempty"`   // los checks que fallaron (también cancelados o con error)
	Conflict bool     `json:"conflict,omitempty"` // choca con su base
	Changes  bool     `json:"changes,omitempty"`  // un revisor pidió cambios
	Threads  int      `json:"threads,omitempty"`  // hilos de revisión sin resolver (también de CodeRabbit)
	Comments int      `json:"comments,omitempty"` // comentarios o revisiones de una persona después de tu último commit
}

// health: rojo si un check falló o choca con su base (hay que ir a ver); naranja si alguien te dejó algo por
// contestar; verde si no. Los comentarios de bots (Sonar comenta en todos) no cuentan; sus hilos de revisión, sí.
func (p PR) health() string {
	switch {
	case p.Checks == "fail" || p.Conflict:
		return "bad"
	case p.Changes || p.Threads > 0 || p.Comments > 0:
		return "attention"
	}
	return "ok"
}

type prSnapshot struct {
	OpenAt  string          `json:"open_at,omitempty"`
	Open    map[string][]PR `json:"open"` // repo (en minúsculas) → sus PRs abiertos
	CountAt string          `json:"count_at,omitempty"`
	Count   map[string]int  `json:"count"` // repo → PRs que abriste en countWindow
	Error   string          `json:"error,omitempty"`
}

const (
	openEvery   = 5 * time.Minute
	countEvery  = 12 * time.Hour
	countWindow = 180 * 24 * time.Hour
	prOwner     = "creditop-sas"
)

// ghOutput corre gh; se reemplaza en las pruebas.
var ghOutput = func(ctx context.Context, args ...string) ([]byte, error) {
	cmd := exec.CommandContext(ctx, "gh", args...)
	cmd.Env = append(os.Environ(), "GH_PROMPT_DISABLED=1")
	return cmd.Output()
}

type prStore struct {
	file string
	mu   sync.Mutex
	snap prSnapshot
	busy bool
}

func newPRStore(file string) *prStore {
	p := &prStore{file: file, snap: prSnapshot{Open: map[string][]PR{}, Count: map[string]int{}}}
	if b, err := os.ReadFile(file); err == nil {
		var s prSnapshot
		if json.Unmarshal(b, &s) == nil && s.Open != nil && s.Count != nil {
			p.snap = s
		}
	}
	return p
}

// get devuelve lo que hay y, si está viejo, lo trae de nuevo en segundo plano (no espera a GitHub).
func (p *prStore) get() prSnapshot {
	p.mu.Lock()
	defer p.mu.Unlock()
	if !p.busy && (stale(p.snap.OpenAt, openEvery) || stale(p.snap.CountAt, countEvery)) {
		p.busy = true
		go p.refresh(false)
	}
	return p.snap
}

// refreshOpen: trae ya los abiertos (lo pide «Traer de GitHub»), sin esperar.
func (p *prStore) refreshOpen() {
	p.mu.Lock()
	defer p.mu.Unlock()
	if !p.busy {
		p.busy = true
		go p.refresh(true)
	}
}

func stale(at string, every time.Duration) bool {
	t, err := time.Parse(time.RFC3339, at)
	return err != nil || time.Since(t) > every
}

func (p *prStore) refresh(force bool) {
	defer func() { p.mu.Lock(); p.busy = false; p.mu.Unlock() }()
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	p.mu.Lock()
	snap := p.snap
	p.mu.Unlock()
	snap.Error = ""
	if force || stale(snap.OpenAt, openEvery) {
		if open, err := fetchOpenPRs(ctx); err != nil {
			snap.Error = "los PRs abiertos: " + err.Error()
		} else {
			snap.Open, snap.OpenAt = open, time.Now().Format(time.RFC3339)
		}
	}
	if stale(snap.CountAt, countEvery) {
		if count, err := countPRs(ctx); err != nil {
			snap.Error = strings.TrimPrefix(snap.Error+" · ", " · ") + "la cuenta de PRs: " + err.Error()
		} else {
			snap.Count, snap.CountAt = count, time.Now().Format(time.RFC3339)
		}
	}
	p.mu.Lock()
	p.snap = snap
	p.mu.Unlock()
	if b, err := json.MarshalIndent(snap, "", "  "); err == nil {
		_ = os.MkdirAll(filepath.Dir(p.file), 0o755)
		_ = os.WriteFile(p.file, b, 0o644)
	}
}

// Con el estado de cada PR en la misma consulta (~2 s): sus checks del último commit, si choca, la decisión de la
// revisión, los hilos sin resolver y quién comentó o revisó. mergeable sale UNKNOWN hasta que GitHub lo calcula (lo
// calcula al preguntarle): a la vuelta siguiente ya está.
const openQuery = `query{ viewer{ login } s: search(query:"is:pr author:@me is:open org:Creditop-SAS", type:ISSUE, first:100){ nodes{ ... on PullRequest{
  number title url headRefName baseRefName isDraft updatedAt repository{ name } mergeable reviewDecision
  commits(last:1){ nodes{ commit{ committedDate statusCheckRollup{ state contexts(first:60){ nodes{ __typename
    ... on CheckRun{ name conclusion status } ... on StatusContext{ context state } } } } } } }
  reviewThreads(first:100){ nodes{ isResolved isOutdated } }
  comments(last:30){ nodes{ createdAt author{ login __typename } } }
  reviews(last:30){ nodes{ submittedAt state author{ login __typename } } } } } } }`

type prNode struct {
	Number      int    `json:"number"`
	Title       string `json:"title"`
	URL         string `json:"url"`
	HeadRefName string `json:"headRefName"`
	BaseRefName string `json:"baseRefName"`
	IsDraft     bool   `json:"isDraft"`
	UpdatedAt   string `json:"updatedAt"`
	Repository  struct {
		Name string `json:"name"`
	} `json:"repository"`
	Mergeable      string `json:"mergeable"`
	ReviewDecision string `json:"reviewDecision"`
	Commits        struct {
		Nodes []struct {
			Commit struct {
				CommittedDate string `json:"committedDate"`
				Rollup        *struct {
					State    string `json:"state"`
					Contexts struct {
						Nodes []struct {
							Name       string `json:"name"`
							Conclusion string `json:"conclusion"`
							Context    string `json:"context"`
							State      string `json:"state"`
						} `json:"nodes"`
					} `json:"contexts"`
				} `json:"statusCheckRollup"`
			} `json:"commit"`
		} `json:"nodes"`
	} `json:"commits"`
	ReviewThreads struct {
		Nodes []struct {
			IsResolved bool `json:"isResolved"`
			IsOutdated bool `json:"isOutdated"`
		} `json:"nodes"`
	} `json:"reviewThreads"`
	Comments struct {
		Nodes []prActivity `json:"nodes"`
	} `json:"comments"`
	Reviews struct {
		Nodes []prActivity `json:"nodes"`
	} `json:"reviews"`
}

type prActivity struct {
	CreatedAt   string `json:"createdAt"`
	SubmittedAt string `json:"submittedAt"`
	State       string `json:"state"`
	Author      *struct {
		Login    string `json:"login"`
		Typename string `json:"__typename"`
	} `json:"author"`
}

// toPR: el nodo de GitHub como PR, con su estado. me es tu login (lo tuyo no cuenta como comentario).
func (n prNode) toPR(me string) PR {
	pr := PR{Number: n.Number, Title: n.Title, URL: n.URL, Head: n.HeadRefName, Base: n.BaseRefName, Draft: n.IsDraft, Updated: n.UpdatedAt}
	pr.Conflict = n.Mergeable == "CONFLICTING"
	pr.Changes = n.ReviewDecision == "CHANGES_REQUESTED"
	last := ""
	if len(n.Commits.Nodes) > 0 {
		c := n.Commits.Nodes[0].Commit
		last = c.CommittedDate
		if r := c.Rollup; r != nil {
			switch r.State {
			case "SUCCESS":
				pr.Checks = "ok"
			case "FAILURE", "ERROR":
				pr.Checks = "fail"
			case "PENDING", "EXPECTED":
				pr.Checks = "pending"
			}
			for _, x := range r.Contexts.Nodes {
				bad := map[string]bool{"FAILURE": true, "ERROR": true, "CANCELLED": true, "TIMED_OUT": true, "ACTION_REQUIRED": true, "STARTUP_FAILURE": true}
				if bad[x.Conclusion] || bad[x.State] {
					pr.Failed = append(pr.Failed, x.Name+x.Context)
				}
			}
		}
	}
	for _, t := range n.ReviewThreads.Nodes {
		if !t.IsResolved && !t.IsOutdated {
			pr.Threads++
		}
	}
	person := func(a prActivity) bool {
		return a.Author != nil && a.Author.Typename == "User" && !strings.EqualFold(a.Author.Login, me)
	}
	for _, c := range n.Comments.Nodes {
		if person(c) && c.CreatedAt > last {
			pr.Comments++
		}
	}
	for _, r := range n.Reviews.Nodes {
		if person(r) && r.SubmittedAt > last && r.State != "APPROVED" && r.State != "DISMISSED" {
			pr.Comments++
		}
	}
	pr.Health = pr.health()
	return pr
}

func fetchOpenPRs(ctx context.Context) (map[string][]PR, error) {
	out, err := ghOutput(ctx, "api", "graphql", "-f", "query="+openQuery)
	if err != nil {
		return nil, ghError(err)
	}
	var res struct {
		Data struct {
			Viewer struct {
				Login string `json:"login"`
			} `json:"viewer"`
			S struct {
				Nodes []prNode `json:"nodes"`
			} `json:"s"`
		} `json:"data"`
	}
	if err := json.Unmarshal(out, &res); err != nil {
		return nil, err
	}
	open := map[string][]PR{}
	for _, n := range res.Data.S.Nodes {
		k := strings.ToLower(n.Repository.Name)
		open[k] = append(open[k], n.toPR(res.Data.Viewer.Login))
	}
	for k := range open {
		sort.SliceStable(open[k], func(i, j int) bool { return open[k][i].Updated > open[k][j].Updated })
	}
	return open, nil
}

func countPRs(ctx context.Context) (map[string]int, error) {
	since := time.Now().Add(-countWindow).Format("2006-01-02")
	out, err := ghOutput(ctx, "search", "prs", "--author", "@me", "--owner", "Creditop-SAS", "--created", ">="+since, "--limit", "1000", "--json", "repository")
	if err != nil {
		return nil, ghError(err)
	}
	var res []struct {
		Repository struct {
			Name string `json:"name"`
		} `json:"repository"`
	}
	if err := json.Unmarshal(out, &res); err != nil {
		return nil, err
	}
	count := map[string]int{}
	for _, r := range res {
		count[strings.ToLower(r.Repository.Name)]++
	}
	return count, nil
}

func ghError(err error) error {
	if ee, ok := err.(*exec.ExitError); ok && len(ee.Stderr) > 0 {
		return &fetchError{msg: strings.TrimSpace(string(ee.Stderr))}
	}
	return err
}

// prKey: el nombre del repo en GitHub si es de Creditop-SAS ("" si no: my-tools es de la cuenta personal).
func prKey(remote string) string {
	m := reGitHubRemote.FindStringSubmatch(remote)
	if m == nil || strings.ToLower(m[1]) != prOwner {
		return ""
	}
	return strings.ToLower(m[2])
}

/* applyPRs le pone a cada repo sus PRs abiertos (a cada rama del árbol, el suyo), cuántos abriste, y su estado de
 * trabajo (Work): "local" si hay algo tuyo sin subir o sin PR, "pr" si tus PRs abiertos tienen todo, "" si nada. Y los ordena:
 * primero los que tienen algo tuyo, por cuántos PRs abriste; al final, los demás. */
func applyPRs(repos []Repo, snap prSnapshot) {
	for i := range repos {
		r := &repos[i]
		k := prKey(r.Remote)
		if k != "" {
			r.PRCount = snap.Count[k]
			r.PRs = append([]PR(nil), snap.Open[k]...)
		}
		for j := range r.Branches {
			for _, pr := range r.PRs {
				if pr.Head == r.Branches[j].Name {
					pr := pr
					r.Branches[j].PR = &pr
				}
			}
		}
		/* El punto (Miguel, 2026-12-10): hueco si hay algo tuyo que no está en un PR al día —archivos sin commitear,
		 * commits sin subir, una rama sin PR o con commits que su PR no tiene—; lleno si las ramas de la base tienen sus
		 * PRs con todo subido; gris si no hay nada tuyo. Sólo cuentan los PRs de las ramas que se ven: un PR a otra base
		 * no se muestra, y un repo lleno sin ramas debajo no dice nada («sólo las ramas que se crearon a partir de qa»). */
		local := r.Changed+r.Untracked > 0 || r.Ahead > 0
		withPR := false
		for _, b := range r.Branches {
			local = local || b.local()
			withPR = withPR || b.PR != nil
		}
		switch {
		case local:
			r.Work = "local"
		case withPR:
			r.Work = "pr"
		}
	}
	sort.SliceStable(repos, func(i, j int) bool {
		a, b := repos[i], repos[j]
		if (a.Work == "") != (b.Work == "") {
			return a.Work != ""
		}
		if a.PRCount != b.PRCount {
			return a.PRCount > b.PRCount
		}
		return strings.ToLower(a.Name) < strings.ToLower(b.Name)
	})
}

// openPRFor: tu PR abierto cuya rama es branch (los abiertos son sólo los tuyos: la consulta es author:@me).
func openPRFor(prs []PR, branch string) (PR, bool) {
	for _, pr := range prs {
		if pr.Head == branch {
			return pr, true
		}
	}
	return PR{}, false
}

// closePR: cierra un PR tuyo sin tocar su rama (Miguel, 2026-12-10: «el circulito tachado, para cancelar el PR antes
// de borrar la rama»). La rama, la local y la de GitHub, quedan: borrarla es la caneca.
func closePR(ctx context.Context, remote string, pr PR) error {
	repo := prKey(remote)
	if repo == "" {
		return fmt.Errorf("not a Creditop-SAS repo")
	}
	return ghRun(ctx, "pr", "close", strconv.Itoa(pr.Number), "-R", prOwner+"/"+repo)
}
