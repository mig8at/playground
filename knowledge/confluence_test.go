package knowledge

import (
	"bytes"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"creditop/my-tools/connectors/atlassian"
)

// Con la misma versión no se lee la página (el texto no pudo cambiar); con otra, la huella decide entre «cambiada» y
// «retocada»; lo que no está en el registro es nuevo.
func TestClassifyPageReadsOnlyWhenTheVersionMoved(t *testing.T) {
	prev := &ReviewedPage{ID: "1", Version: 3, TextSha256: "h1", Decision: "agregado"}
	reads := 0
	hash := func(h string) func(string) (string, error) {
		return func(string) (string, error) { reads++; return h, nil }
	}
	for _, tc := range []struct {
		page  atlassian.ModifiedPage
		prev  *ReviewedPage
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
		c, err := ClassifyPage(tc.page, tc.prev, hash(tc.hash))
		if err != nil || c.State != tc.state || reads != tc.reads {
			t.Errorf("v%d: %q con %d lecturas (%v); quería %q con %d", tc.page.Version, c.State, reads, err, tc.state, tc.reads)
		}
	}
	if _, err := ClassifyPage(atlassian.ModifiedPage{ID: "1", Version: 9}, prev, func(string) (string, error) { return "", errors.New("red") }); err == nil {
		t.Error("un error al leer la página tiene que subir, no clasificarla")
	}
}

// Leer y volver a guardar el registro real no cambia un byte: el diff de un `record` muestra sólo lo anotado.
func TestSavingTheLedgerKeepsItsFormat(t *testing.T) {
	src := LedgerFile
	orig, err := os.ReadFile(src)
	if err != nil {
		t.Skip("sin el registro en este checkout")
	}
	l, err := LoadLedger(src)
	if err != nil {
		t.Fatal(err)
	}
	out := filepath.Join(t.TempDir(), "r.json")
	if err := l.Save(out); err != nil {
		t.Fatal(err)
	}
	if got, _ := os.ReadFile(out); !bytes.Equal(got, orig) {
		t.Errorf("guardar el registro cambió su formato (%d bytes contra %d)", len(got), len(orig))
	}
}

// Las secciones del registro real que anota resuelven todas en la biblioteca: un ancla renombrada sale acá.
func TestTheLedgerTargetsExist(t *testing.T) {
	l, err := LoadLedger(LedgerFile)
	if err != nil {
		t.Skip("sin el registro en este checkout")
	}
	lib, err := Open(".")
	if err != nil {
		t.Fatal(err)
	}
	if bad := lib.BrokenTargets(l); len(bad) > 0 {
		t.Errorf("el registro anota secciones que no existen: %v", bad)
	}
}

func TestUpsertKeepsWhatWasNotPassed(t *testing.T) {
	l := &ReviewLedger{Pages: []ReviewedPage{{ID: "1", Version: 1, Decision: "pendiente", Targets: []string{"a#b"}, Note: "n"}}}
	if l.Upsert(ReviewedPage{ID: "1", Version: 2, Decision: "agregado"}) {
		t.Error("la página ya estaba: no es nueva")
	}
	if p := l.Pages[0]; len(l.Pages) != 1 || p.Version != 2 || p.Decision != "agregado" || !slices.Equal(p.Targets, []string{"a#b"}) || p.Note != "n" {
		t.Errorf("Upsert = %+v", l.Pages)
	}
	if !l.Upsert(ReviewedPage{ID: "2", Decision: "descartado"}) || len(l.Pages) != 2 || l.Pages[1].Targets == nil {
		t.Error("una página nueva se agrega, con targets vacío (no null)")
	}
}

// Una sección respalda una página si la cita por su id (también en una lista, «630128641, 638287881») o si el
// registro la anota. Un número de 9 cifras que no es una página del registro (un NIT) no cuenta, ni uno pegado a una
// palabra o a un punto (un monto, un hash).
func TestBackingJoinsCitationsAndTargets(t *testing.T) {
	lib := Library{Topics: []Topic{{
		ID: "t", Intro: "PRD de Confluence (id 111111111).",
		Sections: []Section{
			{ID: "t#a", Text: "Confluence 222222222 v3 y las páginas 333333333, 222222222."},
			{ID: "t#b", Text: "NIT 890900943; monto 444.444444444; abc444444444; id 444444444x"},
		},
	}}}
	l := &ReviewLedger{Pages: []ReviewedPage{
		{ID: "111111111"}, {ID: "222222222", Targets: []string{"t#b", "t#a"}}, {ID: "333333333"}, {ID: "444444444"},
	}}
	back := lib.Backing(l)
	want := map[string][]string{"111111111": {"t"}, "222222222": {"t#a", "t#b"}, "333333333": {"t#a"}}
	for id, w := range want {
		if !slices.Equal(back[id], w) {
			t.Errorf("%s respalda %v; quería %v", id, back[id], w)
		}
	}
	if len(back["444444444"]) != 0 {
		t.Errorf("444444444 sólo aparece pegado a otra cosa: %v", back["444444444"])
	}
	if _, ok := back["890900943"]; ok {
		t.Error("un número que no está en el registro no es una página")
	}
}
