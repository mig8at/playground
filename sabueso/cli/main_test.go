package main

import (
	"os"
	"path/filepath"
	"testing"
)

// `list` sin la API lee el archivo del servidor (las claves en minúscula, como las guarda) y ordena por nombre.
func TestReadCompaniesFromDisk(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "state.json")
	body := `{"companies":[{"id":"b","kind":"merchant","name":"Zeta Motos","points":7,"fit":70,
		"research":{"contacts":[{"channel":"email","value":"ventas@zeta.co","fit":"commercial"}]}},
		{"id":"a","kind":"merchant","name":"Alfa Dental","points":2}],"noChannel":[]}`
	if err := os.WriteFile(path, []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
	cs, err := readCompanies(path)
	if err != nil {
		t.Fatal(err)
	}
	if len(cs) != 2 || cs[0].Name != "Alfa Dental" || cs[1].Fit != 70 || cs[1].Research == nil || cs[1].Research.Contacts[0].Value != "ventas@zeta.co" {
		t.Fatalf("lo leído: %+v", cs)
	}
	if cs, err := readCompanies(filepath.Join(dir, "no-existe.json")); err != nil || len(cs) != 0 {
		t.Fatalf("sin archivo, vacío: %v %v", cs, err)
	}
}
