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
		branches(context.Background(), &r, identity{Names: []string{"t"}}, nil)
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

// TestBranchesMineAndMerged: sólo las ramas con commits tuyos sin mergear. Una de otro no sale; una que entró a la base
// por un squash con su título más « (#N)» cuenta como terminada.
func TestBranchesMineAndMerged(t *testing.T) {
	l := newLab(t)
	l.git(l.mine, "switch", "-q", "-c", "fix/mine", "--no-track", "origin/main")
	l.commit(l.mine, "m.txt", "m\n")
	l.git(l.mine, "switch", "-q", "-c", "fix/other", "--no-track", "origin/main")
	l.write(l.mine, "o.txt", "o\n")
	l.git(l.mine, "add", "o.txt")
	l.git(l.mine, "-c", "user.name=Otra", "-c", "user.email=otra@x", "commit", "-q", "--author", "Otra <otra@x>", "-m", "de otra")
	l.git(l.mine, "switch", "-q", "-c", "fix/squashed", "--no-track", "origin/main")
	for i, body := range []string{"s\n", "s\ns2\n"} {
		l.write(l.mine, "s.txt", body)
		l.git(l.mine, "add", "s.txt")
		l.git(l.mine, "commit", "-q", "-m", []string{"primero", "segundo"}[i])
	}
	l.git(l.mine, "switch", "-q", "main")
	// el squash en GitHub: un commit con otro contenido y el título del PR, que lista los de la rama en el cuerpo
	l.write(l.other, "s.txt", "s\ns2\nrevisado\n")
	l.git(l.other, "add", "s.txt")
	l.git(l.other, "commit", "-q", "-m", "fix: varias cosas (#12)\n\n* primero\n\n* segundo\n")
	l.git(l.other, "push", "-q")
	l.git(l.mine, "fetch", "-q")
	l.git(l.mine, "merge", "-q", "--ff-only", "origin/main")

	r := Repo{Name: "mine", Path: l.mine}
	status(context.Background(), &r)
	branches(context.Background(), &r, identity{Names: []string{"t"}}, nil)
	if len(r.Branches) != 1 || r.Branches[0].Name != "fix/mine" {
		t.Fatalf("ramas %+v", r.Branches)
	}
	if len(r.Done) != 1 || r.Done[0].Name != "fix/squashed" {
		t.Fatalf("terminadas %+v", r.Done)
	}
}

// TestBranchesUnpushed: lo que GitHub todavía no tiene de cada rama. Una subida con -u y un commit más (1 sin subir),
// una subida sin -u y otro commit (se mide contra origin/<rama>), y una que nunca se subió.
func TestBranchesUnpushed(t *testing.T) {
	l := newLab(t)
	l.git(l.mine, "switch", "-q", "-c", "fix/tracked")
	l.commit(l.mine, "t.txt", "t1\n")
	l.git(l.mine, "push", "-q", "-u", "origin", "fix/tracked")
	l.commit(l.mine, "t.txt", "t1\nt2\n")
	l.git(l.mine, "switch", "-q", "-c", "fix/no-u", "main")
	l.commit(l.mine, "u.txt", "u1\n")
	l.git(l.mine, "push", "-q", "origin", "fix/no-u")
	l.commit(l.mine, "u.txt", "u1\nu2\n")
	l.commit(l.mine, "u.txt", "u1\nu2\nu3\n")
	// sigue a origin/main (como las que se sacan con --track) y está subida entera: nada sin subir
	l.git(l.mine, "switch", "-q", "-c", "fix/tracks-main", "--track", "origin/main")
	l.commit(l.mine, "m.txt", "m\n")
	l.git(l.mine, "push", "-q", "origin", "fix/tracks-main")
	l.git(l.mine, "switch", "-q", "-c", "fix/never", "main")
	l.commit(l.mine, "n.txt", "n\n")
	l.git(l.mine, "switch", "-q", "main")

	r := Repo{Name: "mine", Path: l.mine}
	status(context.Background(), &r)
	branches(context.Background(), &r, identity{Names: []string{"t"}}, nil)
	got := map[string]Branch{}
	for _, b := range r.Branches {
		got[b.Name] = b
	}
	if got["fix/tracks-main"].Unpushed != 0 || got["fix/tracks-main"].Unpublished || got["fix/tracked"].Unpushed != 1 || got["fix/no-u"].Unpushed != 2 || !got["fix/never"].Unpublished || got["fix/tracked"].Unpublished {
		t.Fatalf("sin subir: %+v", got)
	}
}

// TestBranchesPRBase: la base de una rama con PR es la de su PR, aunque siga a otra (Miguel, 2026-12-10: una rama
// sacada de main con su PR a develop es de develop: en main no se ve).
func TestBranchesPRBase(t *testing.T) {
	l := newLab(t)
	l.git(l.other, "switch", "-q", "-c", "develop")
	l.git(l.other, "push", "-q", "-u", "origin", "develop")
	l.git(l.other, "switch", "-q", "main")
	l.git(l.mine, "fetch", "-q")
	l.git(l.mine, "switch", "-q", "-c", "feat/to-develop", "--track", "origin/main")
	l.commit(l.mine, "d.txt", "d\n")
	l.git(l.mine, "switch", "-q", "main")
	me := identity{Names: []string{"t"}}

	r := Repo{Name: "mine", Path: l.mine, Bases: []string{"develop", "main"}}
	status(context.Background(), &r)
	branches(context.Background(), &r, me, nil)
	if len(r.Branches) != 1 || r.Branches[0].How != "upstream" {
		t.Fatalf("sin PR, sigue a main: %+v", r.Branches)
	}
	r = Repo{Name: "mine", Path: l.mine, Bases: []string{"develop", "main"}}
	status(context.Background(), &r)
	branches(context.Background(), &r, me, map[string]string{"feat/to-develop": "develop"})
	if len(r.Branches) != 0 {
		t.Fatalf("con su PR a develop no es de main: %+v", r.Branches)
	}
}
