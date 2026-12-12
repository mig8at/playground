package main

import (
	"context"
	"strings"
	"testing"
)

// TestSwitchBase: cambiar de base no pierde nada. Se niega con cambios sin commitear o con commits en la base local que
// GitHub no tiene; si no, pasa a la base (creándola desde origin si no existe) y la deja al día.
func TestSwitchBase(t *testing.T) {
	ctx := context.Background()
	l := newLab(t)
	l.git(l.other, "switch", "-q", "-c", "qa")
	l.commit(l.other, "q.txt", "q1\n")
	l.git(l.other, "push", "-q", "-u", "origin", "qa")
	l.git(l.mine, "fetch", "-q")
	branch := func() string { return l.git(l.mine, "branch", "--show-current") }

	// en una rama de trabajo con un archivo cambiado: no se mueve
	l.git(l.mine, "switch", "-q", "-c", "fix/x")
	l.commit(l.mine, "x.txt", "x\n")
	l.write(l.mine, "x.txt", "x cambiado\n")
	if u := switchBase(ctx, l.mine, "qa"); u.Result != "skipped" || branch() != "fix/x" {
		t.Fatalf("con cambios: %+v, quedó en %s", u, branch())
	}
	l.git(l.mine, "checkout", "--", "x.txt")

	// limpio: crea qa desde origin/qa; el commit de fix/x se queda en fix/x
	if u := switchBase(ctx, l.mine, "qa"); u.Result != "switched" || branch() != "qa" {
		t.Fatalf("a qa: %+v, quedó en %s", u, branch())
	}
	if l.git(l.mine, "rev-list", "--count", "qa..fix/x") != "1" {
		t.Fatal("fix/x perdió su commit")
	}
	if up := l.git(l.mine, "rev-parse", "--abbrev-ref", "qa@{u}"); up != "origin/qa" {
		t.Fatalf("qa sigue a %q", up)
	}

	// de vuelta a main, que quedó atrás: pasa y avanza
	l.git(l.other, "switch", "-q", "main")
	l.commit(l.other, "a.txt", "uno\ndos\n")
	l.git(l.other, "push", "-q")
	if u := switchBase(ctx, l.mine, "main"); u.Result != "switched" || u.Count != 1 || branch() != "main" {
		t.Fatalf("a main: %+v, quedó en %s", u, branch())
	}

	// qa local con un commit que GitHub no tiene: no se pasa a qa
	l.git(l.mine, "switch", "-q", "qa")
	l.commit(l.mine, "q.txt", "local\n")
	l.git(l.mine, "switch", "-q", "main")
	if u := switchBase(ctx, l.mine, "qa"); u.Result != "skipped" || !strings.Contains(u.Detail, "GitHub no tiene") || branch() != "main" {
		t.Fatalf("qa con commit local: %+v, quedó en %s", u, branch())
	}

	// la base en la que ya está: sólo la pone al día
	if u := switchBase(ctx, l.mine, "main"); u.Result != "current" {
		t.Fatalf("misma base: %+v", u)
	}
}

func TestBasesConfig(t *testing.T) {
	c := loadBases("/no/existe.json")
	if got := strings.Join(c.forRepo("x"), ","); got != "develop,main" {
		t.Fatalf("sin archivo: %s", got)
	}
	c = loadBases("../bases.json")
	if got := strings.Join(c.forRepo("legacy-backend"), ","); got != "qa,lab,develop,main" {
		t.Fatalf("legacy-backend: %s", got)
	}
}
