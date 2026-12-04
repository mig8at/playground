package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Generar sobre una copia de la lista: agrega los IMEI válidos y no toca lo demás (ni los campos ni el orden).
func TestQAGenerateKeepsTheRest(t *testing.T) {
	src, err := os.ReadFile("../qa-phones.json")
	if err != nil {
		t.Skip("sin candado/qa-phones.json")
	}
	tmp := filepath.Join(t.TempDir(), "qa-phones.json")
	if err := os.WriteFile(tmp, src, 0o644); err != nil {
		t.Fatal(err)
	}
	old := qaPhonesFile
	qaPhonesFile = tmp
	defer func() { qaPhonesFile = old }()

	before, _ := readQADoc()
	out, err := qaGenerate(3)
	if err != nil || len(out) != 3 {
		t.Fatalf("generar: %v %v", out, err)
	}
	after, err := readQADoc()
	if err != nil {
		t.Fatal(err)
	}
	if len(after.phones) != len(before.phones)+3 || len(after.retired) != len(before.retired) {
		t.Fatalf("teléfonos %d→%d, retirados %d→%d", len(before.phones), len(after.phones), len(before.retired), len(after.retired))
	}
	for i := range before.phones {
		var a, b any
		_ = json.Unmarshal(before.phones[i], &a)
		_ = json.Unmarshal(after.phones[i], &b)
		ja, _ := json.Marshal(a)
		jb, _ := json.Marshal(b)
		if string(ja) != string(jb) {
			t.Fatalf("cambió el teléfono %d", i)
		}
	}
	for _, g := range out {
		if len(g.IMEI) != 15 || !strings.HasPrefix(g.IMEI, g.TAC) || luhnDigit(g.IMEI[:14]) != g.IMEI[14:] {
			t.Fatalf("IMEI inválido: %+v", g)
		}
	}
	// La primera línea de un teléfono conserva el orden de sus claves (imei primero).
	b, _ := os.ReadFile(tmp)
	if !strings.Contains(string(b), "\"phones\": [\n    {\n      \"imei\":") {
		t.Fatalf("se perdió el formato:\n%s", string(b)[:300])
	}
	if luhnDigit("35925786042853") != "4" {
		t.Fatal("Luhn mal contra un IMEI conocido")
	}
}
