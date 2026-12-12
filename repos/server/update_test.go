package main

// El botón de recargar pone al día todos los repos con updateClean: el que sólo está atrasado avanza; el que tiene
// cambios sin commitear (puede ser el de otra sesión) se trae y no se mueve.

import (
	"context"
	"testing"
)

func TestUpdateClean(t *testing.T) {
	t.Run("atrasado y limpio: avanza", func(t *testing.T) {
		l := newLab(t)
		l.upstreamMoves()
		u := updateClean(context.Background(), l.mine)
		if u.Result != "updated" || u.Count != 1 {
			t.Fatalf("quería updated con 1 commit, salió %+v", u)
		}
	})
	t.Run("atrasado con cambios sin commitear: no se mueve", func(t *testing.T) {
		l := newLab(t)
		l.upstreamMoves()
		l.write(l.mine, "b.txt", "a medias\n")
		before := l.git(l.mine, "rev-parse", "HEAD")
		u := updateClean(context.Background(), l.mine)
		if u.Result != "skipped" {
			t.Fatalf("quería skipped, salió %+v", u)
		}
		if after := l.git(l.mine, "rev-parse", "HEAD"); after != before {
			t.Fatalf("la rama se movió de %s a %s", before, after)
		}
	})
	t.Run("al día: no hace nada", func(t *testing.T) {
		l := newLab(t)
		if u := updateClean(context.Background(), l.mine); u.Result != "current" {
			t.Fatalf("quería current, salió %+v", u)
		}
	})
}
