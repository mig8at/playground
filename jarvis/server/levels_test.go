package main

import (
	"strings"
	"testing"
	"time"
)

func rungStates(t TaskLevel) string {
	var out []string
	for _, r := range t.Rungs {
		out = append(out, r.ID+":"+r.State)
	}
	return strings.Join(out, " ")
}

// La escalera se calcula con la evidencia: cada escalón por separado, el techo tacha lo de arriba y lo que falló se
// avisa sin bajar el nivel que da otro escalón que anda.
func TestComputeTask(t *testing.T) {
	now := time.Now()
	flows := map[string]flowInfo{
		"verified": {ID: "verified", Name: "Crear", Created: now, Verified: now},
		"recorded": {ID: "recorded", Name: "Borrar", Created: now},
	}
	modes := map[string]string{"by-session": "session", "by-key": "api", "by-screen": "screen", "by-ui": "screen"}
	ev := map[string]evidenceLine{
		"recipe·app·by-session": {Kind: "recipe", App: "app", ID: "by-session", OK: true, At: now},
		"recipe·app·by-key":     {Kind: "recipe", App: "app", ID: "by-key", OK: false, At: now},
		"cli·app·full":          {Kind: "cli", App: "app", ID: "full", OK: true, At: now},
		"recipe·app·by-ui":      {Kind: "recipe", App: "app", ID: "by-ui", OK: true, At: now},
	}
	cases := []struct {
		task   CatalogTask
		ceil   *Ceiling
		level  string
		broken int
		states string
	}{
		{CatalogTask{ID: "full", Where: "Inicio", Flow: "verified", Recipes: []string{"by-session", "by-key", "by-screen"}, CLI: &TaskCLI{Command: "x", Check: "x"}}, nil,
			"4", 1, "0:ok 1:ok 2:ok 3a:ok 3b:failed 4:ok"},
		{CatalogTask{ID: "half", Where: "Inicio", Flow: "recorded"}, nil,
			"1", 0, "0:ok 1:ok 2:pending 3a:missing 3b:missing 4:missing"},
		{CatalogTask{ID: "new"}, nil,
			"", 0, "0:pending 1:missing 2:missing 3a:missing 3b:missing 4:missing"},
		{CatalogTask{ID: "capped", Where: "Inicio", Flow: "verified"}, &Ceiling{Level: "2", Why: "sin API"},
			"2", 0, "0:ok 1:ok 2:ok 3a:blocked 3b:blocked 4:blocked"},
		// Una receta por pantalla que corrió bien es la interfaz automatizada, aunque no haya flujo.
		{CatalogTask{ID: "screen-only", Where: "Inicio", Recipes: []string{"by-ui"}}, nil,
			"2", 0, "0:ok 1:ok 2:ok 3a:missing 3b:missing 4:missing"},
		// Una receta por pantalla que todavía no corrió deja el 2 pendiente.
		{CatalogTask{ID: "screen-untested", Where: "Inicio", Recipes: []string{"by-screen"}}, nil,
			"1", 0, "0:ok 1:ok 2:pending 3a:missing 3b:missing 4:missing"},
		// Con variantes, alcanza con que una se haya repetido sola.
		{CatalogTask{ID: "variants", Where: "Inicio", Flow: "recorded", Flows: []string{"verified"}}, nil,
			"2", 0, "0:ok 1:ok 2:ok 3a:missing 3b:missing 4:missing"},
		{CatalogTask{ID: "untested-cli", Where: "Inicio", CLI: &TaskCLI{Command: "x", Check: "x"}}, nil,
			"0", 0, "0:ok 1:missing 2:missing 3a:missing 3b:missing 4:pending"},
	}
	for _, c := range cases {
		got := computeTask("app", c.task, flows, ev, modes, c.ceil)
		if got.Level != c.level || got.Broken != c.broken || rungStates(got) != c.states {
			t.Errorf("%s: nivel %q roto %d «%s»; quería %q %d «%s»", c.task.ID, got.Level, got.Broken, rungStates(got), c.level, c.broken, c.states)
		}
	}
}

// Un techo de la tarea gana al de la herramienta.
func TestTaskCeilingWins(t *testing.T) {
	got := computeTask("app", CatalogTask{ID: "otp", Where: "Inicio", Ceiling: &Ceiling{Level: "1", Why: "lo escribe la persona"}},
		map[string]flowInfo{}, map[string]evidenceLine{}, map[string]string{}, &Ceiling{Level: "2", Why: "sin API"})
	if !strings.HasPrefix(rungStates(got), "0:ok 1:missing 2:blocked") || got.Ceiling.Level != "1" {
		t.Fatalf("el techo de la tarea: %s (%+v)", rungStates(got), got.Ceiling)
	}
}
