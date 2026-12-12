package main

import (
	"context"
	"errors"
	"path/filepath"
	"strings"
	"testing"
)

// TestPrune arma ramas que entraron a main de distintas formas y otras que no, y mira qué se borraría y qué no:
//   - feat/squashed: entró a main por squash (otro hash, mismo contenido) → local, GitHub y su PR;
//   - feat/merged: es ancestro de main → por hash;
//   - feat/from-qa: salió de qa, su cambio entró a main, y qa tiene cosas que main no → igual se borra (cuenta lo suyo);
//   - feat/pending: tiene algo que main no → nada;
//   - feat/local-ahead: GitHub la tiene en main, pero la local tiene un commit más → nada, ni su PR;
//   - feat/theirs: entró a main pero es de otro → nada;
//   - feat/current: está en main pero el repo está parado en ella → se lista sin tocar.
func TestPrune(t *testing.T) {
	ctx := context.Background()
	l := newLab(t)
	me := identity{Names: []string{"t"}}
	// qa: main + algo que main no tiene
	l.git(l.other, "switch", "-q", "-c", "qa")
	l.commit(l.other, "q.txt", "solo qa\n")
	l.git(l.other, "push", "-q", "-u", "origin", "qa")
	l.git(l.other, "switch", "-q", "main")
	l.git(l.mine, "fetch", "-q")

	branch := func(name, from, file, body string) {
		l.git(l.mine, "switch", "-q", "-c", name, from)
		l.commit(l.mine, file, body)
		l.git(l.mine, "push", "-q", "-u", "origin", name)
	}
	branch("feat/squashed", "origin/main", "s.txt", "s\n")
	branch("feat/merged", "origin/main", "m.txt", "m\n")
	branch("feat/from-qa", "origin/qa", "f.txt", "f\n")
	branch("feat/pending", "origin/main", "p.txt", "p\n")
	branch("feat/local-ahead", "origin/main", "a.txt", "uno\nA\n")
	branch("feat/current", "origin/main", "c.txt", "c\n")
	l.git(l.mine, "switch", "-q", "-c", "feat/theirs", "origin/main")
	l.write(l.mine, "o.txt", "o\n")
	l.git(l.mine, "add", "o.txt")
	l.git(l.mine, "commit", "-q", "-m", "de otro", "--author", "Otro <otro@x>")
	l.git(l.mine, "push", "-q", "-u", "origin", "feat/theirs")

	// main recibe: el squash de s y de f y de a y de c y de o (mismo contenido, otro commit), y m por merge
	l.git(l.other, "fetch", "-q")
	l.git(l.other, "merge", "-q", "--no-ff", "-m", "merge m", "origin/feat/merged")
	for _, f := range [][2]string{{"s.txt", "s\n"}, {"f.txt", "f\n"}, {"a.txt", "uno\nA\n"}, {"c.txt", "c\n"}, {"o.txt", "o\n"}} {
		l.commit(l.other, f[0], f[1])
	}
	l.git(l.other, "push", "-q")
	// la local de feat/local-ahead tiene un commit más que GitHub
	l.git(l.mine, "switch", "-q", "feat/local-ahead")
	l.commit(l.mine, "a2.txt", "más\n")
	l.git(l.mine, "switch", "-q", "feat/current")
	l.git(l.mine, "fetch", "-q")
	l.git(l.mine, "remote", "set-url", "origin", "git@github.com:Creditop-SAS/demo.git") // para que borre en «GitHub»

	r := Repo{Name: "mine", Path: l.mine, Remote: "git@github.com:Creditop-SAS/demo.git"}
	prs := []PR{{Number: 7, Head: "feat/squashed"}, {Number: 8, Head: "feat/local-ahead"}, {Number: 9, Head: "feat/pending"}}
	items := pruneRepo(ctx, r, me, prs)
	got := map[string]PruneItem{}
	for _, it := range items {
		got[it.Branch] = it
	}
	sq := got["feat/squashed"]
	if !sq.Local || !sq.Remote || sq.PR == nil || sq.PR.Number != 7 || sq.How != "content" {
		t.Fatalf("feat/squashed: %+v", sq)
	}
	if m := got["feat/merged"]; !m.Local || !m.Remote || m.How != "ancestor" {
		t.Fatalf("feat/merged: %+v", m)
	}
	if f := got["feat/from-qa"]; !f.Local || f.Base != "qa" {
		t.Fatalf("feat/from-qa: %+v", f)
	}
	for _, n := range []string{"feat/pending", "feat/local-ahead", "feat/theirs"} {
		if _, ok := got[n]; ok {
			t.Fatalf("%s no se toca: %+v", n, got[n])
		}
	}
	if c := got["feat/current"]; c.Skip == "" {
		t.Fatalf("feat/current se lista sin tocar: %+v", c)
	}

	// aplicar: PR, rama de GitHub (gh, de mentira) y la local
	var calls []string
	orig := ghRun
	ghRun = func(_ context.Context, args ...string) error {
		calls = append(calls, strings.Join(args, " "))
		return nil
	}
	defer func() { ghRun = orig }()
	done := applyPrune(ctx, items, filepath.Join(t.TempDir(), "backup.json"))
	joined := strings.Join(calls, "\n")
	if !strings.Contains(joined, "pr close 7 -R creditop-sas/demo") || !strings.Contains(joined, "git/refs/heads/feat/squashed") || strings.Contains(joined, "feat/current") {
		t.Fatalf("llamadas a gh: %s", joined)
	}
	if out := l.git(l.mine, "branch", "--list", "feat/squashed", "feat/merged", "feat/from-qa"); out != "" {
		t.Fatalf("quedaron ramas locales: %q", out)
	}
	if out := l.git(l.mine, "branch", "--list", "feat/pending", "feat/local-ahead", "feat/theirs", "feat/current"); strings.Count(out, "feat/") != 4 {
		t.Fatalf("se borró algo que no: %q", out)
	}
	if l.git(l.mine, "rev-parse", "refs/prune-backup/feat/squashed") != got["feat/squashed"].LocalSHA {
		t.Fatal("no quedó la ref de respaldo de feat/squashed")
	}
	for _, it := range done {
		if strings.Contains(it.Done, "FAILED") {
			t.Fatalf("falló: %+v", it)
		}
	}
}

// TestDeleteBranch: la caneca. Una rama tuya con algo que main no tiene se puede borrar (avisa que no está en main);
// una base, una en la que está el repo y una de otro, no.
func TestDeleteBranch(t *testing.T) {
	ctx := context.Background()
	l := newLab(t)
	me := identity{Names: []string{"t"}}
	l.git(l.mine, "switch", "-q", "-c", "feat/wip", "origin/main")
	l.commit(l.mine, "w.txt", "w\n")
	l.git(l.mine, "push", "-q", "-u", "origin", "feat/wip")
	l.git(l.mine, "switch", "-q", "-c", "feat/theirs", "origin/main")
	l.write(l.mine, "o.txt", "o\n")
	l.git(l.mine, "add", "o.txt")
	l.git(l.mine, "commit", "-q", "-m", "de otro", "--author", "Otro <otro@x>")
	l.git(l.mine, "switch", "-q", "-c", "feat/here", "origin/main")
	r := Repo{Name: "mine", Path: l.mine, Remote: "git@github.com:Creditop-SAS/demo.git"}
	prs := []PR{{Number: 5, Head: "feat/wip"}}

	p, err := planDelete(ctx, r, "feat/wip", me, prs)
	if err != nil || !p.Local || !p.Remote || p.PR == nil || p.InMain || p.Own != 1 {
		t.Fatalf("feat/wip: %+v %v", p, err)
	}
	for b, reason := range map[string]string{"main": "base", "feat/here": "busy", "feat/theirs": "theirs", "feat/nope": "nothing"} {
		_, err := planDelete(ctx, r, b, me, prs)
		var rf *deleteRefusal
		if !errors.Is(err, errNotDeletable) || !errors.As(err, &rf) || rf.Reason != reason {
			t.Fatalf("%s no se borra (%s): %v", b, reason, err)
		}
		if reason == "busy" && (!rf.Here || rf.Worktree == "") {
			t.Fatalf("feat/here: el repo está en ella: %+v", rf)
		}
	}
	// una copia (worktree) parada en la rama: dice cuál
	wt := filepath.Join(t.TempDir(), "copia")
	l.git(l.mine, "worktree", "add", "-q", wt, "feat/theirs")
	_, err = planDelete(ctx, r, "feat/theirs", me, prs)
	var rf *deleteRefusal
	if !errors.As(err, &rf) || rf.Reason != "busy" || rf.Here || filepath.Base(rf.Worktree) != "copia" {
		t.Fatalf("la copia: %+v %v", rf, err)
	}
	l.git(l.mine, "worktree", "remove", wt)
	var calls []string
	orig := ghRun
	ghRun = func(_ context.Context, args ...string) error {
		calls = append(calls, strings.Join(args, " "))
		return nil
	}
	defer func() { ghRun = orig }()
	dir := t.TempDir()
	origDir := pruneBackupDir
	pruneBackupDir = func() string { return dir }
	defer func() { pruneBackupDir = origDir }()
	it := deleteBranch(ctx, p)
	if strings.Contains(it.Done, "FAILED") || len(calls) != 2 || l.git(l.mine, "branch", "--list", "feat/wip") != "" {
		t.Fatalf("borrar: %+v %v", it, calls)
	}
	if l.git(l.mine, "rev-parse", "refs/prune-backup/feat/wip") != p.LocalSHA {
		t.Fatal("no quedó el respaldo")
	}
}
