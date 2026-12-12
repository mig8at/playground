package main

// Las validaciones ya hechas, por consola: «¿qué dijo Goldfish de esta rama?» sin levantar la app ni buscar entre las
// carpetas de goldfish/.runs. Lo mismo que GET /api/runs y /api/runs/{id}/report.

import (
	"encoding/json"
	"fmt"
	"os"
	"sort"
	"strings"

	"creditop/my-tools/goldfish/review"
)

// runSummary: una validación en una línea (la lista de la app y `-runs`).
type runSummary struct {
	ID       string         `json:"id"`
	Repo     string         `json:"repo"`
	Slug     string         `json:"slug"`
	Branch   string         `json:"branch"`
	Base     string         `json:"base"`
	Title    string         `json:"title"`
	Local    bool           `json:"local"`  // antes del PR
	PR       *review.PR     `json:"pr"`     // si fue un PR ya abierto
	Status   string         `json:"status"` // running · done · failed
	Started  string         `json:"started"`
	Verdicts map[string]int `json:"verdicts"`
	Proofs   map[string]int `json:"proofs"`
	CostUSD  float64        `json:"costUsd"`
	Task     *review.Task   `json:"task"`
}

// summarize: el resumen de una validación; las del primer día (rama local con el formato viejo, sin Slug) no se listan.
func summarize(x *review.Run) (runSummary, bool) {
	if x.Slug == "" {
		return runSummary{}, false
	}
	s := runSummary{ID: x.ID, Repo: x.Repo, Slug: x.Slug, Branch: x.Branch, Base: strings.TrimPrefix(x.Base, "origin/"),
		Title: x.Proposal.Title, Local: x.Local || x.PR == nil, Status: x.Status, Started: x.Started,
		Verdicts: map[string]int{}, Proofs: map[string]int{}, CostUSD: x.CostUSD, Task: x.Task}
	if !s.Local {
		s.PR = x.PR
		if s.Title == "" {
			s.Title = x.PR.Title
		}
	}
	if s.Title == "" {
		s.Title = x.Branch
	}
	for _, f := range x.Findings {
		s.Verdicts[f.Verdict]++
		if f.Proof != nil {
			s.Proofs[f.Proof.Status]++
		}
	}
	return s, true
}

// runsConsole: las validaciones, de la más nueva a la más vieja; -repo y -branch filtran (el repo por carpeta u
// owner/name, la rama exacta).
func runsConsole(root, repo, branch string, limit int, asJSON bool) int {
	out := []runSummary{}
	for _, x := range review.List(root) {
		s, ok := summarize(x)
		if !ok {
			continue
		}
		if repo != "" && s.Repo != repo && s.Slug != repo && !strings.HasSuffix(s.Slug, "/"+repo) {
			continue
		}
		if branch != "" && s.Branch != branch {
			continue
		}
		out = append(out, s)
		if limit > 0 && len(out) >= limit {
			break
		}
	}
	if asJSON {
		enc := json.NewEncoder(os.Stdout)
		enc.SetIndent("", "  ")
		_ = enc.Encode(out)
		return 0
	}
	if len(out) == 0 {
		fmt.Println("ninguna validación con ese filtro")
		return 0
	}
	for _, s := range out {
		where := "rama local"
		if s.PR != nil {
			where = fmt.Sprintf("PR #%d", s.PR.Number)
		}
		fmt.Printf("%s  %s · %s → %s · %s · %s%s\n    %s\n", s.ID, s.Repo, s.Branch, s.Base, where, s.Status, verdictLine(s.Verdicts), s.Title)
	}
	fmt.Println("\nel informe de una: go run ./goldfish/server -show <id>   (make goldfish-show ID=<id>)")
	return 0
}

// verdictLine: «· 2 confirmado, 1 descartado», ordenado para que dos corridas iguales se lean igual.
func verdictLine(v map[string]int) string {
	if len(v) == 0 {
		return ""
	}
	keys := make([]string, 0, len(v))
	for k := range v {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	parts := make([]string, 0, len(keys))
	for _, k := range keys {
		parts = append(parts, fmt.Sprintf("%d %s", v[k], k))
	}
	return " · " + strings.Join(parts, ", ")
}

// showConsole: el informe de una validación (el mismo Markdown que deja en report.md); con -json, la validación entera.
func showConsole(root, id string, asJSON bool) int {
	x, err := review.Load(root, id)
	if err != nil {
		fmt.Fprintf(os.Stderr, "goldfish: no existe la validación %q (las que hay: -runs)\n", id)
		return 1
	}
	if asJSON {
		enc := json.NewEncoder(os.Stdout)
		enc.SetIndent("", "  ")
		_ = enc.Encode(x)
		return 0
	}
	if x.Slug == "" {
		fmt.Fprintf(os.Stderr, "goldfish: %s es del formato viejo (del primer día): sólo con -json\n", id)
		return 1
	}
	fmt.Print(review.Report(x))
	return 0
}
