package main

import (
	"context"
	"strings"
	"testing"
)

// TestChanges: una rama de trabajo que salió de main y main siguió avanzando. Lo que cambió es lo de la rama (como un
// PR, desde donde salió), no lo que main agregó después; si es la rama del repo, también lo sin commitear y lo nuevo
// sin seguir; y parado en la base, sólo lo sin commitear.
func TestChanges(t *testing.T) {
	ctx := context.Background()
	l := newLab(t)
	l.commit(l.other, "b.txt", "b1\nb2\n")
	l.git(l.other, "push", "-q")
	l.git(l.mine, "fetch", "-q")
	l.git(l.mine, "merge", "-q", "--ff-only", "origin/main")

	l.git(l.mine, "switch", "-q", "-c", "feat/x")
	l.commit(l.mine, "a.txt", "uno\ndos\n")
	l.commit(l.mine, "new.txt", "n\n")
	l.git(l.mine, "rm", "-q", "b.txt")
	l.git(l.mine, "commit", "-q", "-m", "borra b")
	// main avanza después: no es de la rama
	l.commit(l.other, "c.txt", "c\n")
	l.git(l.other, "push", "-q")
	l.git(l.mine, "fetch", "-q")

	summary := func(c Changes) string {
		var s []string
		for _, f := range c.Files {
			s = append(s, f.Path+":"+f.Status)
		}
		return strings.Join(s, ",")
	}
	l.git(l.mine, "switch", "-q", "main")
	changesCache.Range(func(k, _ any) bool { changesCache.Delete(k); return true })
	c, err := changesFor(ctx, l.mine, "feat/x", "main")
	if err != nil {
		t.Fatal(err)
	}
	if got := summary(c); got != "a.txt:modified,b.txt:deleted,new.txt:added" || c.Current || c.Add != 2 || c.Del != 2 {
		t.Fatalf("rama sin elegir: %s current=%v +%d -%d", got, c.Current, c.Add, c.Del)
	}
	if strings.Contains(strings.Join(c.Tree, ","), "c.txt") || !strings.Contains(strings.Join(c.Tree, ","), "b.txt") {
		t.Fatalf("el árbol debe ser el de la rama, con el borrado: %v", c.Tree)
	}
	v, err := fileView(ctx, l.mine, "feat/x", "main", "a.txt")
	if err != nil || !strings.Contains(v.Diff, "+dos") {
		t.Fatalf("diff de a.txt: %v %q", err, v.Diff)
	}
	// el antes y el después enteros, para que el diff se vea y se edite en el mismo editor
	if v.Original == nil || strings.Contains(*v.Original, "dos") || !strings.Contains(v.Content, "dos") {
		t.Fatalf("a.txt: antes %v, después %q", v.Original, v.Content)
	}
	if v, _ := fileView(ctx, l.mine, "feat/x", "main", "b.txt"); v.Original == nil || *v.Original == "" || v.Content != "" {
		t.Fatalf("un borrado: antes entero, después vacío: %+v", v)
	}
	if _, err := fileView(ctx, l.mine, "feat/x", "main", "../../etc/passwd"); err == nil {
		t.Fatal("un archivo fuera de la rama no se sirve")
	}
	if _, err := changesFor(ctx, l.mine, "--output=/tmp/x", "main"); err == nil {
		t.Fatal("una rama que no existe se rechaza")
	}

	// la rama del repo: suma lo sin commitear y lo nuevo sin seguir
	l.git(l.mine, "switch", "-q", "feat/x")
	l.write(l.mine, "new.txt", "n\nm\n")
	l.write(l.mine, "loose.txt", "x\ny\n")
	changesCache.Range(func(k, _ any) bool { changesCache.Delete(k); return true })
	c, _ = changesFor(ctx, l.mine, "feat/x", "main")
	if got := summary(c); got != "a.txt:modified,b.txt:deleted,new.txt:added,loose.txt:added" || !c.Worktree {
		t.Fatalf("rama del repo: %s worktree=%v", got, c.Worktree)
	}
	v, _ = fileView(ctx, l.mine, "feat/x", "main", "loose.txt")
	if !strings.Contains(v.Diff, "+y") {
		t.Fatalf("diff del archivo sin seguir: %q", v.Diff)
	}
	if v.Original == nil || *v.Original != "" || v.Content != "x\ny\n" {
		t.Fatalf("el sin seguir: antes vacío y después del working tree: %+v", v)
	}

	// parado en la base: sólo lo sin commitear
	l.git(l.mine, "stash", "-q", "-u")
	l.git(l.mine, "switch", "-q", "main")
	l.write(l.mine, "a.txt", "uno\ntres\n")
	changesCache.Range(func(k, _ any) bool { changesCache.Delete(k); return true })
	c, _ = changesFor(ctx, l.mine, "main", "main")
	if got := summary(c); got != "a.txt:modified" {
		t.Fatalf("en la base: %s", got)
	}
	v, _ = fileView(ctx, l.mine, "main", "main", "b.txt")
	if v.Change != nil || v.Content != "b1\nb2\n" {
		t.Fatalf("un archivo sin cambios se ve entero: %+v", v)
	}
}
