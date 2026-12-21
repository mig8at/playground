package run

import "time"

// Rule es una prueba del catálogo vista como la regla que pone a prueba: lo que dice el YAML y cómo le fue la última
// vez que corrió. Es lo que lista la columna de la izquierda de la pantalla.
type Rule struct {
	Probe
	Last *Run `json:"last,omitempty"` // nil: nunca corrió
	Runs int  `json:"runs"`           // cuántas campañas la corrieron hasta decidir algo
	// Unclear es la pregunta abierta de la que depende la regla: mientras no se conteste, el veredicto es un aviso
	// (la pantalla lo pinta en amarillo) y no un hallazgo.
	Unclear *Question `json:"unclear,omitempty"`
}

// Run es una corrida de UNA regla dentro de una campaña, con lo que cambió respecto de la corrida anterior.
type Run struct {
	Campaign  string       `json:"campaign"`
	Selection string       `json:"selection"`
	At        time.Time    `json:"at"`
	Verdict   string       `json:"verdict"`
	Why       string       `json:"why,omitempty"`
	Ref       string       `json:"ref,omitempty"`
	MS        int64        `json:"ms,omitempty"`
	Cleanup   string       `json:"cleanup,omitempty"`
	Attempts  []HTTPResult `json:"attempts,omitempty"`
	// Change dice qué pasó contra la corrida anterior de la misma regla: first · same · fixed (de rota a aguanta) ·
	// broke (a rota) · changed (cualquier otro cambio, como de aguanta a sin decidir).
	Change string `json:"change"`
}

// RuleHistory devuelve las corridas de una regla, la más nueva primero. Sólo cuenta las que terminaron (una en fila
// o corriendo todavía no dice nada).
func RuleHistory(root, id string) []Run {
	camps := ListCampaigns(root) // la más nueva primero
	var runs []Run
	for _, c := range camps {
		for _, p := range c.Probes {
			if p.ID != id || (p.Verdict != Holds && p.Verdict != Broken && p.Verdict != Inconclusive) {
				continue
			}
			at := c.Started
			if p.Started != nil {
				at = *p.Started
			}
			runs = append(runs, Run{Campaign: c.ID, Selection: c.Selection, At: at, Verdict: p.Verdict, Why: p.Why,
				Ref: p.Ref, MS: p.MS, Cleanup: p.Cleanup, Attempts: p.Attempts})
		}
	}
	// El cambio se calcula contra la corrida de ANTES, que en la lista es la siguiente.
	for i := range runs {
		if i == len(runs)-1 {
			runs[i].Change = "first"
			continue
		}
		runs[i].Change = changeOf(runs[i+1].Verdict, runs[i].Verdict)
	}
	return runs
}

func changeOf(before, after string) string {
	switch {
	case before == after:
		return "same"
	case before == Broken && after == Holds:
		return "fixed"
	case after == Broken:
		return "broke"
	}
	return "changed"
}

// Rules es el catálogo entero con el último veredicto de cada regla.
func Rules(root string, cat Catalog) []Rule {
	camps := ListCampaigns(root)
	out := make([]Rule, 0, len(cat.Probes))
	for _, p := range cat.Probes {
		r := Rule{Probe: p, Unclear: cat.OpenQuestion(p.ID)}
		for _, c := range camps {
			for _, cp := range c.Probes {
				if cp.ID != p.ID || (cp.Verdict != Holds && cp.Verdict != Broken && cp.Verdict != Inconclusive) {
					continue
				}
				r.Runs++
				if r.Runs == 2 {
					// la anterior a la última: dice si la última arregló o rompió algo
					r.Last.Change = changeOf(cp.Verdict, r.Last.Verdict)
				}
				if r.Last == nil {
					at := c.Started
					if cp.Started != nil {
						at = *cp.Started
					}
					r.Last = &Run{Campaign: c.ID, Selection: c.Selection, At: at, Verdict: cp.Verdict, Why: cp.Why, Change: "first"}
				}
			}
		}
		out = append(out, r)
	}
	return out
}
