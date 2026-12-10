package main

import (
	"context"
	"testing"
)

// TestBranches arma un origin con main, qa (main + 2) y lab (main + 1, distinto) y ramas sacadas de cada una, y mira
// que bajo qa cuelguen sólo las de qa, cada una por la regla que corresponde.
func TestBranches(t *testing.T) {
	l := newLab(t)
	l.git(l.other, "switch", "-q", "-c", "qa")
	l.commit(l.other, "q.txt", "q1\n")
	l.commit(l.other, "q.txt", "q1\nq2\n")
	l.git(l.other, "push", "-q", "-u", "origin", "qa")
	l.git(l.other, "switch", "-q", "-c", "lab", "main")
	l.commit(l.other, "l.txt", "l1\n")
	l.git(l.other, "push", "-q", "-u", "origin", "lab")
	l.git(l.mine, "fetch", "-q")

	l.git(l.mine, "switch", "-q", "-c", "fix/history", "--no-track", "origin/qa") // sin upstream ni sufijo
	l.commit(l.mine, "h.txt", "h\n")
	l.git(l.mine, "switch", "-q", "-c", "fix/tracks", "--track", "origin/qa")       // sigue a origin/qa
	l.git(l.mine, "switch", "-q", "-c", "fix/named-lab", "--no-track", "origin/qa") // el nombre dice lab
	l.git(l.mine, "switch", "-q", "-c", "fix/from-lab", "--no-track", "origin/lab")
	l.commit(l.mine, "f.txt", "f\n")
	l.git(l.mine, "switch", "-q", "-c", "qa", "--track", "origin/qa")

	read := func() Repo {
		r := Repo{Name: "mine", Path: l.mine}
		status(context.Background(), &r)
		branches(context.Background(), &r)
		return r
	}
	r := read()
	got := map[string]string{}
	for _, b := range r.Branches {
		got[b.Name] = b.How
	}
	if r.Trunk != "qa" || len(got) != 1 || got["fix/history"] != "history" || len(r.Done) != 1 || r.Done[0].Name != "fix/tracks" {
		t.Fatalf("trunk %q, ramas %v", r.Trunk, r.Branches)
	}
	for _, b := range r.Branches {
		if b.Name == "fix/history" && (b.Ahead != 1 || b.Behind != 0) {
			t.Fatalf("fix/history: ↑%d ↓%d, se esperaba ↑1 ↓0", b.Ahead, b.Behind)
		}
	}

	// parado en una rama de trabajo: la base es la de esa rama, y la rama sale marcada
	l.git(l.mine, "switch", "-q", "fix/from-lab")
	r = read()
	if r.Trunk != "lab" || len(r.Branches) != 2 {
		t.Fatalf("trunk %q, ramas %v", r.Trunk, r.Branches)
	}
	for _, b := range r.Branches {
		if b.Current != (b.Name == "fix/from-lab") {
			t.Fatalf("current mal puesto: %+v", r.Branches)
		}
	}

	// su commit entra a qa con otro hash (un squash de un commit, o cherry-pick): queda terminada aunque tenga ↑1
	l.git(l.other, "switch", "-q", "qa")
	l.commit(l.other, "h.txt", "h\n")
	l.git(l.other, "push", "-q")
	l.git(l.mine, "fetch", "-q")
	l.git(l.mine, "switch", "-q", "qa")
	r = read()
	for _, b := range r.Branches {
		if b.Name == "fix/history" {
			t.Fatalf("fix/history ya entró a qa y sigue listada: %+v", b)
		}
	}
}
