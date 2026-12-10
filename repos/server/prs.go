package main

import (
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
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

const openQuery = `query{ s: search(query:"is:pr author:@me is:open org:Creditop-SAS", type:ISSUE, first:100){ nodes{ ... on PullRequest{ number title url headRefName baseRefName isDraft updatedAt repository{ name } } } } }`

func fetchOpenPRs(ctx context.Context) (map[string][]PR, error) {
	out, err := ghOutput(ctx, "api", "graphql", "-f", "query="+openQuery)
	if err != nil {
		return nil, ghError(err)
	}
	var res struct {
		Data struct {
			S struct {
				Nodes []struct {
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
				} `json:"nodes"`
			} `json:"s"`
		} `json:"data"`
	}
	if err := json.Unmarshal(out, &res); err != nil {
		return nil, err
	}
	open := map[string][]PR{}
	for _, n := range res.Data.S.Nodes {
		k := strings.ToLower(n.Repository.Name)
		open[k] = append(open[k], PR{Number: n.Number, Title: n.Title, URL: n.URL, Head: n.HeadRefName, Base: n.BaseRefName, Draft: n.IsDraft, Updated: n.UpdatedAt})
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
		/* El color (Miguel, 2026-12-10, «que los colores indiquen algo más simple»): naranja si hay algo tuyo que no
		 * está en un PR al día —archivos sin commitear, commits sin subir, una rama sin PR o con commits que su PR no
		 * tiene—; verde si tenés PRs abiertos y todo está subido; gris si no hay nada tuyo. */
		local := r.Changed+r.Untracked > 0 || r.Ahead > 0
		for _, b := range r.Branches {
			local = local || b.local()
		}
		switch {
		case local:
			r.Work = "local"
		case len(r.PRs) > 0:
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
