package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// La semana breve deja sólo los modelos nuevos y no repite en inglés el resumen que ya está en español.
func TestBriefKeepsOnlyNewModels(t *testing.T) {
	w := week{Key: "2026-W50", Models: []model{{ID: "a/viejo"}, {ID: "b/nuevo", New: true}},
		Papers: []paper{{ID: "1", Summary: "en inglés", SummarySpanish: "en español"}, {ID: "2", Summary: "sólo inglés"}}}
	b := brief(w)
	if len(b.NewModels) != 1 || b.NewModels[0].ID != "b/nuevo" {
		t.Fatalf("modelos: %+v", b.NewModels)
	}
	if b.Papers[0].Summary != "" || b.Papers[1].Summary != "sólo inglés" {
		t.Fatalf("papers: %+v", b.Papers)
	}
}

// Sin semana pedida lee la última guardada; una que no está lo dice con cómo rellenarla.
func TestLoadOnePicksTheLatest(t *testing.T) {
	dir := t.TempDir()
	for _, k := range []string{"2026-W48", "2026-W50", "2026-W49"} {
		if err := os.WriteFile(filepath.Join(dir, k+".json"), []byte(`{"key":"`+k+`"}`), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	w, _, err := loadOne(dir, "")
	if err != nil || w.Key != "2026-W50" {
		t.Fatalf("la última: %+v %v", w, err)
	}
	if _, _, err := loadOne(dir, "2026-W01"); err == nil || !strings.Contains(err.Error(), "WEEK=2026-W01") {
		t.Fatalf("una que falta: %v", err)
	}
	ws, err := loadAll(dir)
	if err != nil || len(ws) != 3 || ws[0].Key != "2026-W50" {
		t.Fatalf("todas, de la más nueva: %+v %v", ws, err)
	}
}
