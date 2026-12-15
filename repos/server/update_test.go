package main

// El botón de recargar (y `repos update`, y `repos update --all`) pone al día con updateClean: el que sólo está atrasado
// avanza; el que tiene cambios sin commitear o un commit reciente en el reflog (puede ser el de otra sesión) se trae y
// no se mueve; si no se puede leer su estado, tampoco.

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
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
	t.Run("git status falla: no se mueve", func(t *testing.T) {
		l := newLab(t)
		l.upstreamMoves()
		// un valor inválido rompe `git status` y deja andar fetch y merge: sin la guarda, avanzaría
		l.git(l.mine, "config", "status.showUntrackedFiles", "bogus")
		before := l.git(l.mine, "rev-parse", "HEAD")
		u := updateClean(context.Background(), l.mine)
		if u.Result != "skipped" || !strings.Contains(u.Detail, "git status") {
			t.Fatalf("quería skipped con el motivo, salió %+v", u)
		}
		if after := l.git(l.mine, "rev-parse", "HEAD"); after != before {
			t.Fatalf("la rama se movió de %s a %s", before, after)
		}
	})
	t.Run("limpio pero alguien commiteó hace un rato: no se mueve", func(t *testing.T) {
		l := newLab(t)
		// otra sesión commitea en mine y sube: queda limpio y sin commits propios, pero en uso
		l.commit(l.mine, "c.txt", "de otra sesión\n")
		l.git(l.mine, "push", "-q")
		l.commit(l.other, "d.txt", "llega\n")
		l.git(l.other, "pull", "-q", "--no-rebase")
		l.git(l.other, "push", "-q")
		before := l.git(l.mine, "rev-parse", "HEAD")
		u := updateClean(context.Background(), l.mine)
		if u.Result != "skipped" || !strings.Contains(u.Detail, "otra sesión") || !strings.Contains(u.Detail, "commit") {
			t.Fatalf("quería skipped por trabajo reciente, salió %+v", u)
		}
		if after := l.git(l.mine, "rev-parse", "HEAD"); after != before {
			t.Fatalf("la rama se movió de %s a %s", before, after)
		}
		// pasada la ventana, avanza; y el avance (un merge) no cuenta como trabajo: la segunda vuelta no se frena
		if _, _, ok := recentWork(context.Background(), l.mine, time.Now().Add(recentWindow+time.Minute)); ok {
			t.Fatal("pasada la ventana, el commit no debería contar")
		}
		old := recentWindow
		recentWindow = 0
		t.Cleanup(func() { recentWindow = old })
		if u := updateClean(context.Background(), l.mine); u.Result != "updated" {
			t.Fatalf("sin ventana quería updated, salió %+v", u)
		}
		recentWindow = old
		if what, _, ok := recentWork(context.Background(), l.mine, time.Now()); ok && !strings.HasPrefix(what, "commit") {
			t.Fatalf("el avance del propio update contó como trabajo: %q", what)
		}
	})
	t.Run("al día: no hace nada", func(t *testing.T) {
		l := newLab(t)
		if u := updateClean(context.Background(), l.mine); u.Result != "current" {
			t.Fatalf("quería current, salió %+v", u)
		}
	})
}

// TestCLIUpdate: `repos update <repo>` no mueve un repo con cambios sin commitear salvo con --force, y `--all` es el
// botón: una línea por repo y sale 1 sólo si alguno dio error.
func TestCLIUpdate(t *testing.T) {
	l := newLab(t)
	t.Setenv("REPOS_ROOT", filepath.Dir(l.mine))
	mt := t.TempDir()
	if err := os.MkdirAll(filepath.Join(mt, "repos"), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("MY_TOOLS_ROOT", mt)
	run := func(cmd string, args ...string) (cliOut, int) {
		t.Helper()
		out, err := runCLI(cmd, args, false)
		if err != nil {
			return out, err.(*cliError).code
		}
		return out, out.code
	}

	l.commit(l.other, "a.txt", "uno\ndos\n")
	l.git(l.other, "push", "-q")
	l.write(l.mine, "b.txt", "a medias\n") // no choca con lo que llega
	before := l.git(l.mine, "rev-parse", "HEAD")
	out, code := run("update", "mine")
	if code != 1 || !strings.Contains(out.text, "skipped") || !strings.Contains(out.text, "--force") {
		t.Fatalf("update con cambios: %d %q", code, out.text)
	}
	if l.git(l.mine, "rev-parse", "HEAD") != before {
		t.Fatal("update sin --force movió un repo con cambios sin commitear")
	}

	// --all: mine sigue con cambios y other acaba de commitear (otra sesión trabajando): los dos skipped, y saltar no es
	// fallar
	out, code = run("update", "--all")
	if code != 0 || !strings.Contains(out.text, "mine") || !strings.Contains(out.text, "otra sesión") ||
		!strings.Contains(out.text, "2 repos: 0 updated, 0 current, 2 skipped, 0 error") {
		t.Fatalf("update --all: %d %q", code, out.text)
	}
	if _, code = run("update", "--all", "mine"); code != 2 {
		t.Fatalf("--all con un repo es mal uso, salió %d", code)
	}

	out, code = run("update", "mine", "--force")
	if code != 0 || !strings.Contains(out.text, "updated") {
		t.Fatalf("update --force: %d %q", code, out.text)
	}
	if _, code = run("update", "nope"); code != 3 {
		t.Fatalf("un repo que no existe sale con 3, salió %d", code)
	}
	_, err := runCLI("show", []string{"nope"}, false)
	if ce, ok := err.(*cliError); !ok || ce.code != 3 || !strings.Contains(ce.fix, "mine") || !strings.Contains(ce.fix, "other") {
		t.Fatalf("show de uno que no existe: quería 3 con los nombres, salió %v", err)
	}
}
