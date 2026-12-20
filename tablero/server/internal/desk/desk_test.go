package desk

import (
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
