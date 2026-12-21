package main

import (
	"bytes"
	"errors"
	"os"
	"path/filepath"
	"testing"

	"creditop/my-tools/connectors/atlassian"
)

// Con la misma versión no se lee la página (el texto no pudo cambiar); con otra, la huella decide entre
// «cambiada» y «retocada»; lo que no está en el registro es nuevo.
func TestClassifyReadsThePageOnlyWhenTheVersionMoved(t *testing.T) {
	prev := &reviewedPage{ID: "1", Version: 3, TextSha256: "h1", Decision: "agregado"}
	reads := 0
	hash := func(h string) func(string) (string, error) {
		return func(string) (string, error) { reads++; return h, nil }
	}
	for _, tc := range []struct {
		page  atlassian.ModifiedPage
		prev  *reviewedPage
		hash  string
		state string
		reads int
	}{
		{atlassian.ModifiedPage{ID: "1", Version: 3}, prev, "x", "same", 0},
		{atlassian.ModifiedPage{ID: "1", Version: 4}, prev, "h1", "touched", 1},
		{atlassian.ModifiedPage{ID: "1", Version: 5}, prev, "h2", "changed", 1},
		{atlassian.ModifiedPage{ID: "9", Version: 1}, nil, "x", "new", 0},
	} {
		reads = 0
		c, err := classify(tc.page, tc.prev, hash(tc.hash))
		if err != nil || c.State != tc.state || reads != tc.reads {
			t.Errorf("v%d: estado %q con %d lecturas (%v); quería %q con %d", tc.page.Version, c.State, reads, err, tc.state, tc.reads)
		}
		if tc.prev != nil && c.PreviousDecision != "agregado" {
			t.Errorf("v%d: perdió la decisión anterior", tc.page.Version)
		}
	}
	if _, err := classify(atlassian.ModifiedPage{ID: "1", Version: 9}, prev, func(string) (string, error) { return "", errors.New("red") }); err == nil {
		t.Error("un error al leer la página tiene que subir, no clasificarla")
	}
}

// Leer y volver a guardar el registro real no cambia un byte: el diff de un `record` muestra sólo lo anotado.
func TestSavingTheLedgerKeepsItsFormat(t *testing.T) {
	src := filepath.Join("..", "..", "knowledge", "confluence-reviewed.json")
	orig, err := os.ReadFile(src)
	if err != nil {
		t.Skip("sin el registro en este checkout")
	}
	l, err := loadLedger(src)
	if err != nil {
		t.Fatal(err)
	}
	out := filepath.Join(t.TempDir(), "r.json")
	if err := l.save(out); err != nil {
		t.Fatal(err)
	}
	if got, _ := os.ReadFile(out); !bytes.Equal(got, orig) {
		t.Errorf("guardar el registro cambió su formato (%d bytes contra %d)", len(got), len(orig))
	}
}

// Volver a anotar una página la pisa sin perder lo que no se pasó, y la deja una sola vez.
func TestUpsertKeepsWhatWasNotPassed(t *testing.T) {
	target := "tema#ancla"
	l := &reviewLedger{Pages: []reviewedPage{{ID: "1", Version: 1, Decision: "pendiente", Target: &target, Note: "n"}}}
	if l.upsert(reviewedPage{ID: "1", Version: 2, Decision: "agregado"}) {
		t.Error("la página ya estaba: no es nueva")
	}
	if p := l.Pages[0]; len(l.Pages) != 1 || p.Version != 2 || p.Decision != "agregado" || p.Target == nil || *p.Target != target || p.Note != "n" {
		t.Errorf("upsert = %+v", l.Pages)
	}
	if !l.upsert(reviewedPage{ID: "2", Decision: "descartado"}) || len(l.Pages) != 2 {
		t.Error("una página nueva se agrega")
	}
}
