package main

import "testing"

// record no anota un ancla que la biblioteca no tiene: se rechaza antes de salir a la red.
func TestRecordRefusesATargetTheLibraryDoesNotHave(t *testing.T) {
	code := runConfluenceRecord([]string{"--id", "1", "--decision", "agregado", "--target", "tema-que-no-existe#nada",
		"--ledger", "../../knowledge/confluence-reviewed.json"})
	if code != 2 {
		t.Errorf("salió %d; quería 2 (el ancla no existe)", code)
	}
}

func TestRecordRefusesAnUnknownDecision(t *testing.T) {
	if code := runConfluenceRecord([]string{"--id", "1", "--decision", "leida"}); code != 2 {
		t.Errorf("salió %d; quería 2", code)
	}
}
