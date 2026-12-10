package review

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Una rama validada en el commit A que después recibe B: la segunda vuelta mira sólo A..B y trae lo que quedó abierto.
func TestSecondRound(t *testing.T) {
	ctx := context.Background()
	mt, dir := t.TempDir(), t.TempDir()
	run(t, dir, "init", "-q", "-b", "main")
	f := filepath.Join(dir, "a.txt")
	_ = os.WriteFile(f, []byte("uno\n"), 0o644)
	run(t, dir, "add", ".")
	run(t, dir, "commit", "-q", "-m", "base")
	run(t, dir, "checkout", "-q", "-b", "feat")
	_ = os.WriteFile(f, []byte("uno\ndos\n"), 0o644)
	run(t, dir, "commit", "-q", "-am", "A")
	a := run(t, dir, "rev-parse", "HEAD")

	prev := &Run{ID: "20261210-100000-x", Repo: filepath.Base(dir), Branch: "feat", Status: "done", Head: a,
		Started: "2026-12-10T10:00:00-05:00", Local: true, Findings: []Finding{
			{N: 1, From: "risk", Title: "sigue abierto", Verdict: "confirmed", Reason: "r", Check: &EvidenceCheck{Status: "anchored"}},
			{N: 2, From: "intent", Title: "para mirar", Verdict: "plausible"},
			{N: 3, From: "intent", Title: "descartado", Verdict: "dismissed"},
			{N: 4, From: "context", Title: "ajeno", Verdict: "out-of-scope"},
		}}
	if err := Save(mt, prev); err != nil {
		t.Fatal(err)
	}
	r := &Run{ID: "20261210-110000-x", Repo: filepath.Base(dir), Branch: "feat", Local: true, HeadRef: "refs/heads/feat",
		Started: "2026-12-10T11:00:00-05:00", Status: "running"}

	// el mismo commit: no hay nada que revisar
	if !strings.Contains(UsePrevious(mt, r), prev.ID) {
		t.Fatalf("no encontró la validación anterior")
	}
	if _, _, err := sinceRange(ctx, dir, r, a); err == nil {
		t.Fatal("con el mismo commit debería decir que no hay nada nuevo")
	}

	// un commit nuevo: sólo A..B, y vuelven los dos que quedaron abiertos, sin veredicto
	_ = os.WriteFile(f, []byte("uno\ndos\ntres\n"), 0o644)
	run(t, dir, "commit", "-q", "-am", "B")
	b := run(t, dir, "rev-parse", "HEAD")
	rng, note, err := sinceRange(ctx, dir, r, b)
	if err != nil || rng != a+".."+b || r.Since.Commits != 1 {
		t.Fatalf("rango %q (%s), commits %d, err %v", rng, note, r.Since.Commits, err)
	}
	carried := carryOver(mt, r)
	if len(carried) != 2 || r.Since.Carried != 2 {
		t.Fatalf("pasaron %d hallazgos, quería 2", len(carried))
	}
	if c := carried[0]; c.From != "previous" || c.PrevVerdict != "confirmed" || c.Verdict != "" || c.Reason != "" || c.Check != nil {
		t.Errorf("el arrastrado quedó mal: %+v", c)
	}
	if !strings.Contains(recheckLine(r, dir), prev.ID) {
		t.Error("el prompt del elephant no dice sobre qué vuelta es")
	}

	// la historia reescrita: vuelta completa, y se dice
	run(t, dir, "reset", "-q", "--hard", "main")
	_ = os.WriteFile(f, []byte("otro\n"), 0o644)
	run(t, dir, "commit", "-q", "-am", "C")
	c := run(t, dir, "rev-parse", "HEAD")
	r.Since = &Since{RunID: prev.ID, Head: a}
	rng, note, err = sinceRange(ctx, dir, r, c)
	if err != nil || rng != "" || r.Since != nil || !strings.Contains(note, "vuelta completa") {
		t.Fatalf("tras un rebase: rango %q, nota %q, since %v, err %v", rng, note, r.Since, err)
	}
}
