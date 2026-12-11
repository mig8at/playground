package main

import (
	"context"
	"strings"
	"testing"
)

// TestApplyPRs: el estado de cada repo y el orden. Arriba los que tienen algo tuyo y abajo los demás; en cada grupo, por
// cuántos PRs abriste. my-tools (de la cuenta personal) no toma los PRs de Creditop-SAS/playground aunque se llame igual.
func TestApplyPRs(t *testing.T) {
	snap := prSnapshot{
		Open:  map[string][]PR{"legacy-backend": {{Number: 1, Head: "fix/a", Base: "qa"}}, "playground": {{Number: 2, Head: "x"}}, "shopify": {{Number: 3, Head: "fix/s"}}},
		Count: map[string]int{"legacy-backend": 148, "frontend-monorepo": 101, "vtex": 8, "playground": 376, "shopify": 10, "infrastructure": 5},
	}
	repos := []Repo{
		{Name: "vtex", Remote: "git@github.com:Creditop-SAS/vtex.git"},
		{Name: "frontend-monorepo", Remote: "https://github.com/Creditop-SAS/frontend-monorepo.git", Branches: []Branch{{Name: "fix/b"}}},
		{Name: "my-tools", Remote: "git@github.com:mig8at/playground.git", Branches: []Branch{{Name: "exp"}}},
		{Name: "legacy-backend", Remote: "git@github.com-mig:Creditop-SAS/legacy-backend.git", Branches: []Branch{{Name: "fix/a"}}},
		{Name: "shopify", Remote: "git@github.com:Creditop-SAS/shopify.git", Branches: []Branch{{Name: "fix/s", Unpushed: 2}}},
		{Name: "infrastructure", Remote: "git@github.com:Creditop-SAS/infrastructure.git", Changed: 1},
		{Name: "authz", Remote: "git@github.com:Creditop-SAS/authz.git"},
	}
	applyPRs(repos, snap)
	var got []string
	for _, r := range repos {
		got = append(got, r.Name+":"+r.Work)
	}
	// shopify tiene PR pero 2 commits sin subir; infrastructure, un archivo sin commitear: los dos van en naranja.
	want := "legacy-backend:pr,frontend-monorepo:local,shopify:local,infrastructure:local,my-tools:local,vtex:,authz:"
	if strings.Join(got, ",") != want {
		t.Fatalf("orden %v, se esperaba %s", got, want)
	}
	if repos[0].Branches[0].PR == nil || repos[0].Branches[0].PR.Number != 1 {
		t.Fatalf("la rama fix/a no tomó su PR: %+v", repos[0].Branches[0])
	}
	if repos[4].PRCount != 0 || len(repos[4].PRs) != 0 {
		t.Fatalf("my-tools tomó PRs de otro repo: %+v", repos[4])
	}
}

// TestClosePR: el círculo tachado cierra sólo el PR de esa rama, en Creditop-SAS, y no toca nada más.
func TestClosePR(t *testing.T) {
	prs := []PR{{Number: 3, Head: "feat/a"}, {Number: 4, Head: "feat/b"}}
	if _, ok := openPRFor(prs, "feat/c"); ok {
		t.Fatal("feat/c no tiene PR")
	}
	pr, _ := openPRFor(prs, "feat/b")
	var calls []string
	orig := ghRun
	ghRun = func(_ context.Context, args ...string) error {
		calls = append(calls, strings.Join(args, " "))
		return nil
	}
	defer func() { ghRun = orig }()
	if err := closePR(context.Background(), "git@github.com:Creditop-SAS/demo.git", pr); err != nil || len(calls) != 1 || calls[0] != "pr close 4 -R creditop-sas/demo" {
		t.Fatalf("cerrar: %v %v", err, calls)
	}
	if err := closePR(context.Background(), "git@github.com:mig8at/playground.git", pr); err == nil || len(calls) != 1 {
		t.Fatal("fuera de Creditop-SAS no se cierra")
	}
}
