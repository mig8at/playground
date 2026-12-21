package desk

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestAnEmptyDeskAddsAndRemovesCards(t *testing.T) {
	path := filepath.Join(t.TempDir(), "desk.json")
	cards, err := Load(path)
	if err != nil || len(cards) != 0 {
		t.Fatalf("sin archivo se esperaba un escritorio vacío: %v %v", cards, err)
	}
	now := time.Date(2026, 12, 20, 10, 0, 0, 0, time.UTC)
	first, err := Add(path, "  Integración VTEX ", "el conector", now)
	if err != nil {
		t.Fatal(err)
	}
	if first.ID != "integracion-vtex" || first.Title != "Integración VTEX" || first.Created != "2026-12-20" {
		t.Fatalf("tarjeta inesperada: %+v", first)
	}
	second, _ := Add(path, "Integración VTEX", "", now)
	if second.ID != "integracion-vtex-2" {
		t.Fatalf("un título repetido necesita otro id: %q", second.ID)
	}
	if _, err := Add(path, "   ", "", now); err == nil {
		t.Fatal("una tarjeta sin título debería rechazarse")
	}
	if err := Remove(path, first.ID); err != nil {
		t.Fatal(err)
	}
	if err := Remove(path, "no-existe"); err == nil {
		t.Fatal("sacar una tarjeta que no existe debería fallar")
	}
	cards, _ = Load(path)
	if len(cards) != 1 || cards[0].ID != second.ID {
		t.Fatalf("quedó otra cosa: %+v", cards)
	}
}

func TestTheFilesOfACardAreReadFromItsFolder(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "ecommerce")
	files, err := Files(dir)
	if err != nil || len(files) != 0 {
		t.Fatalf("sin carpeta se esperaba una tarjeta vacía: %v %v", files, err)
	}
	if err := os.MkdirAll(filepath.Join(dir, "sub"), 0o755); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"frentes.html", ".DS_Store", "apuestas.md"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("x"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	files, _ = Files(dir)
	if len(files) != 2 || files[0].Name != "apuestas.md" || files[1].Name != "frentes.html" {
		t.Fatalf("se esperaban los dos archivos visibles, por nombre: %+v", files)
	}
}

// Un grupo junta la tarea vieja (`task`) y la lista (`tasks`) sin repetir, lista los artifacts de cada una y no pierde
// en silencio un slug que ya no es una tarea.
func TestAGroupListsItsTasksWithTheirArtifacts(t *testing.T) {
	root := t.TempDir()
	dir := func(slug string) string { return filepath.Join(root, slug, "artifacts") }
	if err := os.MkdirAll(dir("ownership"), 0o755); err != nil {
		t.Fatal(err)
	}
	os.WriteFile(filepath.Join(dir("ownership"), "frentes.html"), []byte("<p>"), 0o644)
	os.WriteFile(filepath.Join(dir("ownership"), ".oculto"), []byte(""), 0o644)
	known := map[string]TaskInfo{"ownership": {ID: 158, Title: "Ownership"}, "stateless": {ID: 12, Title: "Stateless"}}
	lookup := func(slug string) (TaskInfo, bool) { info, ok := known[slug]; return info, ok }

	card := Card{ID: "ecommerce", Task: "ownership", Tasks: []string{"stateless", "ownership", " ", "borrada"}}
	got := Group(card, lookup, dir)
	if len(got) != 3 {
		t.Fatalf("se esperaban 3 tareas (sin repetir ni vacías): %+v", got)
	}
	if got[0].Slug != "ownership" || got[0].ID != 158 || len(got[0].Files) != 1 || got[0].Files[0].Name != "frentes.html" {
		t.Fatalf("la primera es la de `task`, con su artifact y sin los ocultos: %+v", got[0])
	}
	if got[1].Slug != "stateless" || got[1].Missing || len(got[1].Files) != 0 {
		t.Fatalf("una tarea sin carpeta de artifacts va vacía, no con error: %+v", got[1])
	}
	if !got[2].Missing || got[2].Slug != "borrada" {
		t.Fatalf("un slug que no es tarea tiene que verse como faltante: %+v", got[2])
	}
}
