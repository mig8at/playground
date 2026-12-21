package desk

import (
	"os"
	"path/filepath"
	"strings"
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
	got := Group(card, nil, lookup, dir)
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

// Las tareas que llegan por las ramas del repo van después de las nombradas, marcadas, sin repetir y sin archivadas.
func TestAGroupAddsTheTasksOfItsRepoAfterTheNamedOnes(t *testing.T) {
	known := map[string]TaskInfo{"backend": {ID: 127}, "finandina": {ID: 107}, "vieja": {ID: 9, Archived: "2026-10-01"}}
	lookup := func(slug string) (TaskInfo, bool) { info, ok := known[slug]; return info, ok }
	none := func(string) string { return filepath.Join(t.TempDir(), "nada") }

	got := Group(Card{Tasks: []string{"backend"}}, []string{"finandina", "backend", "vieja", "borrada"}, lookup, none)
	if len(got) != 2 || got[0].Slug != "backend" || got[0].Via != "" || got[1].Slug != "finandina" || got[1].Via != "branches" {
		t.Fatalf("se esperaban la nombrada y una por las ramas, sin la repetida, la archivada ni la borrada: %+v", got)
	}
}

// Un tema de knowledge da el título de su rules.md; uno que no existe se ve como faltante.
func TestATopicReadsItsTitleAndMarksTheMissingOnes(t *testing.T) {
	root := t.TempDir()
	os.MkdirAll(filepath.Join(root, "lender-listing"), 0o755)
	os.WriteFile(filepath.Join(root, "lender-listing", TopicFile), []byte("---\nx: 1\n---\n\n# El listado de entidades\n\ntexto"), 0o644)

	got := Topics(Card{Knowledge: []string{"lender-listing", " ", "no-existe"}}, root)
	if len(got) != 2 || got[0].Title != "El listado de entidades" || got[0].Missing || !got[1].Missing {
		t.Fatalf("temas inesperados: %+v", got)
	}
}

func TestADocumentIsDescribedByItsHeader(t *testing.T) {
	cases := []struct {
		name, head, title, summary string
	}{
		{"guia.md", "---\ntitle: La guía\nsummary: \"Qué contesta Mimic.\"\ndate: 2026-12-18\n---\n\n# Otro título\n\nOtro párrafo.\n",
			"La guía", "Qué contesta Mimic."},
		{"vieja.md", "# Probar la cascada\n\nFuera de **producción**, las centrales\nlas contesta [Mimic](https://x).\n\n- una lista\n",
			"Probar la cascada", "Fuera de producción, las centrales las contesta Mimic."},
		{"pr.md", "fix(lenders): el título del PR\n\n## Qué cambia\n\nEl cuerpo con `is_operating`.\n", "fix(lenders): el título del PR", "El cuerpo con is_operating."},
		{"sin-resumen.md", "---\ntitle: Sólo título\n---\n# X\n\n```sh\nmake algo\n```\n\nEl primer párrafo.\n", "Sólo título", "El primer párrafo."},
		{"proto.html", "<html><head><title>Prototipo <b>v2</b></title><meta name=\"description\" content=\"Cómo se ve la tienda.\"></head>",
			"Prototipo v2", "Cómo se ve la tienda."},
		{"sin-meta.html", "<title>Demo</title><body><h1>Demo</h1><p class=\"lede\">La demo del <b>sprint</b>.</p>", "Demo", "La demo del sprint."},
	}
	for _, c := range cases {
		title, summary, _ := Describe(c.name, c.head)
		if title != c.title || summary != c.summary {
			t.Errorf("%s: dio (%q, %q), se esperaba (%q, %q)", c.name, title, summary, c.title, c.summary)
		}
	}
	long := "# T\n\n" + strings.Repeat("palabra ", 80)
	if _, summary, _ := Describe("largo.md", long); len([]rune(summary)) > summaryMax+1 || !strings.HasSuffix(summary, "…") {
		t.Errorf("un párrafo largo se recorta con «…»: dio %d runas", len([]rune(summary)))
	}
}

func TestAnHTMLIsClassifiedByItsHeaderComment(t *testing.T) {
	head := "<!DOCTYPE html>\n<!--\ntitle: Checkout firmado\nsummary: Cómo entra a Creditop un comprador de la tienda.\ndate: 2026-12-21\nkind: prototype\n-->\n<html><head><title>Otro</title>"
	title, summary, kind := Describe("checkout.html", head)
	if title != "Checkout firmado" || summary != "Cómo entra a Creditop un comprador de la tienda." || kind != "prototype" {
		t.Errorf("dio (%q, %q, %q)", title, summary, kind)
	}
	if _, _, kind := Describe("raro.md", "---\ntitle: T\nsummary: S\nkind: borrador\n---\n"); kind != "" {
		t.Errorf("una clase que no existe se ignora; dio %q", kind)
	}
	if _, _, kind := Describe("guia.md", "---\ntitle: T\nsummary: S\nkind: guide\n---\n"); kind != "guide" {
		t.Errorf("un .md también se clasifica; dio %q", kind)
	}
}
