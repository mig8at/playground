package main

// LA META DEL MES: la carga Miguel a mano (en la interfaz o con `bin/tempo goal`), porque hoy no vive en ningún lado
// que Tempo pueda leer. Una por mes: ventas (créditos) y monto (pesos). Se guarda en tempo/.data/goals.json.

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sync"
	"time"
)

// Goal: la meta de un mes.
type Goal struct {
	Month   string    `json:"month"`  // «2026-11»
	Sales   int       `json:"sales"`  // créditos desembolsados
	Amount  float64   `json:"amount"` // pesos desembolsados
	Updated time.Time `json:"updated"`
}

type goals struct {
	mu   sync.Mutex
	path string
	byM  map[string]Goal
}

var monthRe = regexp.MustCompile(`^\d{4}-(0[1-9]|1[0-2])$`)

func openGoals(dir string) (*goals, error) {
	g := &goals{path: filepath.Join(dir, "goals.json"), byM: map[string]Goal{}}
	b, err := os.ReadFile(g.path)
	if err == nil {
		if err := json.Unmarshal(b, &g.byM); err != nil {
			return nil, fmt.Errorf("tempo/.data/goals.json no se puede leer: %w", err)
		}
	} else if !os.IsNotExist(err) {
		return nil, err
	}
	return g, nil
}

func (g *goals) get(month string) (Goal, bool) {
	g.mu.Lock()
	defer g.mu.Unlock()
	v, ok := g.byM[month]
	return v, ok
}

// set guarda la meta de un mes; un valor en 0 deja el que había.
func (g *goals) set(in Goal, now time.Time) (Goal, error) {
	if in.Month == "" {
		in.Month = now.Format("2006-01")
	}
	if !monthRe.MatchString(in.Month) {
		return Goal{}, fmt.Errorf("el mes va como 2026-11 (llegó %q)", in.Month)
	}
	if in.Sales < 0 || in.Amount < 0 {
		return Goal{}, fmt.Errorf("la meta no puede ser negativa")
	}
	g.mu.Lock()
	defer g.mu.Unlock()
	old := g.byM[in.Month]
	if in.Sales == 0 {
		in.Sales = old.Sales
	}
	if in.Amount == 0 {
		in.Amount = old.Amount
	}
	in.Updated = now
	g.byM[in.Month] = in
	b, _ := json.MarshalIndent(g.byM, "", "  ")
	tmp := g.path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return Goal{}, err
	}
	return in, os.Rename(tmp, g.path)
}
