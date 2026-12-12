package check

import (
	"strings"
	"testing"
)

// Un grupo que no existe no puede dar «todo bien» con 0 filas: Select falla y dice cuáles hay.
func TestSelectRejectsAnUnknownGroup(t *testing.T) {
	if _, err := Select([]string{"background", "canon"}); err == nil || !strings.Contains(err.Error(), "canon") ||
		!strings.Contains(err.Error(), "background") {
		t.Fatalf("quería un error que nombre «canon» y los grupos que hay; dio %v", err)
	}
	ps, err := Select([]string{" background ", ""})
	if err != nil || len(ps) == 0 {
		t.Fatalf("background existe: %v, %d sondas", err, len(ps))
	}
	for _, p := range ps {
		if p.Group != "background" {
			t.Errorf("se coló el grupo %s", p.Group)
		}
	}
	if all, err := Select(nil); err != nil || len(all) == 0 {
		t.Fatalf("sin grupos van las habituales: %v", err)
	}
}
