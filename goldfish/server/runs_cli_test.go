package main

import (
	"testing"

	"creditop/my-tools/goldfish/review"
)

// Las del primer día (sin Slug) no se listan; una local no lleva PR y su título cae a la rama.
func TestSummarize(t *testing.T) {
	if _, ok := summarize(&review.Run{ID: "viejo", Branch: "x"}); ok {
		t.Fatal("una validación sin Slug no debería listarse")
	}
	s, ok := summarize(&review.Run{ID: "a", Slug: "creditop-sas/legacy-backend", Repo: "legacy-backend", Branch: "fix/x",
		Base: "origin/qa", Local: true, Findings: []review.Finding{{Verdict: "confirmed"}, {Verdict: "confirmed"}, {Verdict: "dismissed"}}})
	if !ok || s.Base != "qa" || s.Title != "fix/x" || s.PR != nil || s.Verdicts["confirmed"] != 2 {
		t.Fatalf("resumen inesperado: %+v", s)
	}
	if got := verdictLine(s.Verdicts); got != " · 2 confirmed, 1 dismissed" {
		t.Fatalf("verdictLine = %q", got)
	}
}
