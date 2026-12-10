package review

// LA SEGUNDA VUELTA (de rev-engine, 2026-12-10): cuando una rama ya se validó y después recibió commits, no se
// revisa todo de nuevo. Los goldfish ven SÓLO lo que cambió desde el commit de la validación anterior, y lo que en
// ésa quedó para atender o para mirar pasa a esta, para que el elephant diga si los commits nuevos lo resolvieron.
// Si la historia se reescribió (rebase, force-push) el commit de antes ya no es ancestro: se hace la vuelta completa
// y se dice.

import (
	"context"
	"fmt"
	"strings"
)

// Since: de qué validación sale una segunda vuelta.
type Since struct {
	RunID   string `json:"runId"`
	Head    string `json:"head"`    // el commit que se validó aquella vez
	Commits int    `json:"commits"` // cuántos commits nuevos trae esta vuelta
	Carried int    `json:"carried"` // cuántos hallazgos de aquella pasaron a ésta
}

// Previous: la última validación terminada de la misma rama (o del mismo PR), o nil.
func Previous(myTools string, r *Run) *Run {
	for _, p := range List(myTools) {
		if p.ID == r.ID || p.Status != "done" || p.Head == "" || p.Repo != r.Repo || p.Branch != r.Branch {
			continue
		}
		if r.PR != nil && !r.Local && (p.PR == nil || p.PR.Key() != r.PR.Key()) {
			continue
		}
		return p
	}
	return nil
}

// UsePrevious prepara la segunda vuelta sobre la validación anterior. Devuelve qué hizo, para la consola.
func UsePrevious(myTools string, r *Run) string {
	p := Previous(myTools, r)
	if p == nil {
		return "no hay una validación anterior de esta rama: vuelta completa"
	}
	r.Since = &Since{RunID: p.ID, Head: p.Head}
	return fmt.Sprintf("segunda vuelta sobre %s (commit %s)", p.ID, short(p.Head))
}

// sinceRange decide, con el commit nuevo en la mano, si la segunda vuelta va: devuelve el rango de los commits nuevos
// o «» (vuelta completa, con la razón en la nota). Un error si no hay nada nuevo que revisar.
func sinceRange(ctx context.Context, repoDir string, r *Run, head string) (string, string, error) {
	if r.Since == nil {
		return "", "", nil
	}
	if r.Since.Head == head {
		return "", "", fmt.Errorf("nada nuevo desde %s: es el mismo commit (%s)", r.Since.RunID, short(head))
	}
	if _, err := git(ctx, repoDir, "merge-base", "--is-ancestor", r.Since.Head, head); err != nil {
		id := r.Since.RunID
		r.Since = nil
		return "", fmt.Sprintf("la historia cambió desde %s (rebase o force-push): vuelta completa", id), nil
	}
	rng := r.Since.Head + ".." + head
	n, _ := git(ctx, repoDir, "rev-list", "--count", rng)
	fmt.Sscan(strings.TrimSpace(n), &r.Since.Commits)
	return rng, fmt.Sprintf("segunda vuelta: %d commits nuevos desde %s", r.Since.Commits, r.Since.RunID), nil
}

// carryOver: lo que la validación anterior dejó para atender o para mirar, sin veredicto, para que el elephant lo
// juzgue otra vez contra el commit nuevo.
func carryOver(myTools string, r *Run) []Finding {
	if r.Since == nil {
		return nil
	}
	p, err := Load(myTools, r.Since.RunID)
	if err != nil {
		return nil
	}
	var out []Finding
	for _, f := range p.Findings {
		if f.Verdict != "confirmed" && f.Verdict != "plausible" {
			continue
		}
		f.PrevVerdict, f.Verdict, f.Reason = f.Verdict, "", ""
		f.From, f.Proof, f.Check = "previous", nil, nil
		out = append(out, f)
	}
	r.Since.Carried = len(out)
	return out
}

// recheckLine: lo que el elephant tiene que saber de una segunda vuelta («» si no lo es).
func recheckLine(r *Run, repoDir string) string {
	if r.Since == nil {
		return ""
	}
	return fmt.Sprintf("**Es una SEGUNDA VUELTA** sobre la validación `%s` (commit `%s`): los goldfish vieron SÓLO los %d "+
		"commits nuevos (`git -C %s diff %s..%s`). Los hallazgos con `from: \"previous\"` son los que aquella vuelta dejó "+
		"para atender o mirar (su veredicto de entonces, en `prevVerdict`): juzgalos contra el commit nuevo. Si los "+
		"commits nuevos lo resolvieron, «dismissed» y la razón empieza con «atendido:» (y el commit); si sigue, su "+
		"veredicto de nuevo. Sus citas se comprobaron contra el commit nuevo: una que ya no está suele querer decir que "+
		"ese código cambió.", r.Since.RunID, short(r.Since.Head), r.Since.Commits, repoDir, short(r.Since.Head), r.HeadRef)
}

// resolvedEarlier: los hallazgos de la vuelta anterior que los commits nuevos resolvieron.
func resolvedEarlier(r *Run) []Finding {
	var out []Finding
	for _, f := range r.Findings {
		if f.From == "previous" && f.Verdict == "dismissed" {
			out = append(out, f)
		}
	}
	return out
}
