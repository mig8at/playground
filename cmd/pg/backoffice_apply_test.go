package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func specFile(t *testing.T, body string) string {
	t.Helper()
	p := filepath.Join(t.TempDir(), "merchant.json")
	if err := os.WriteFile(p, []byte(body), 0o600); err != nil {
		t.Fatal(err)
	}
	return p
}

// Una clave mal escrita no puede pasar por «no hacía falta»: el archivo se rechaza antes de tocar nada.
func TestSpecRejectsUnknownKeys(t *testing.T) {
	for _, body := range []string{
		`{"merchant": {"name": "X"}, "lender": [129]}`,
		`{"merchant": {"name": "X", "tipo": "Pequeño"}}`,
		`{"merchant": {"name": "X"}, "test_advisor": {"adress": "Cra 7"}}`,
	} {
		if _, _, err := boLoadSpec(specFile(t, body)); err == nil {
			t.Errorf("debería rechazar %s", body)
		}
	}
}

// El asesor de prueba se escribe true, false o como objeto; si falta, se crea.
func TestSpecAdvisorForms(t *testing.T) {
	cases := map[string]struct {
		present, create bool
		address         string
	}{
		`{"merchant": {"name": "X"}}`:                                       {false, false, ""},
		`{"merchant": {"name": "X"}, "test_advisor": true}`:                 {true, true, ""},
		`{"merchant": {"name": "X"}, "test_advisor": false}`:                {true, false, ""},
		`{"merchant": {"name": "X"}, "test_advisor": {"address": "Cra 7"}}`: {true, true, "Cra 7"},
		`{"merchant": {"name": "X"}, "test_advisor": {"create": false}}`:    {true, false, ""},
		`{"merchant": {"name": "X"}, "test_advisor": {"lenders": "none"}}`:  {true, true, ""},
	}
	for body, want := range cases {
		s, _, err := boLoadSpec(specFile(t, body))
		if err != nil {
			t.Errorf("%s: %v", body, err)
			continue
		}
		if (s.TestAdvisor != nil) != want.present {
			t.Errorf("%s: presente=%v", body, s.TestAdvisor != nil)
			continue
		}
		if s.TestAdvisor != nil && (s.TestAdvisor.Create != want.create || s.TestAdvisor.Address != want.address) {
			t.Errorf("%s: %+v", body, *s.TestAdvisor)
		}
	}
	// y lo que escribe export se vuelve a leer igual
	for _, a := range []boSpecAdvisor{{Create: false}, {Create: true}, {Create: true, Address: "Cra 7", Lenders: "none"}} {
		raw, _ := json.Marshal(boSpec{Merchant: boSpecMerchant{Name: "X"}, TestAdvisor: &a})
		s, _, err := boLoadSpec(specFile(t, string(raw)))
		if err != nil || s.TestAdvisor == nil || s.TestAdvisor.Create != a.Create || s.TestAdvisor.Address != a.Address {
			t.Errorf("ida y vuelta de %+v: %s → %+v (%v)", a, raw, s.TestAdvisor, err)
		}
	}
}

// Lo que se revisa sin red: secretos por variable de entorno, costos conocidos, nombres repetidos.
func TestCheckSpec(t *testing.T) {
	check := func(body string, skip bool) error {
		s, dir, err := boLoadSpec(specFile(t, body))
		if err != nil {
			t.Fatalf("%s: %v", body, err)
		}
		return boCheckSpec(&s, dir, skip)
	}
	t.Setenv("BO_TEST_SECRET", "")
	withSecret := `{"merchant": {"name": "X"}, "lenders": [{"lender": 129, "credential": {"key": "@env:BO_TEST_SECRET"}}]}`
	if err := check(withSecret, false); err == nil || !strings.Contains(err.Error(), "BO_TEST_SECRET") {
		t.Errorf("una variable vacía debería frenar y nombrarse: %v", err)
	}
	if err := check(withSecret, true); err != nil {
		t.Errorf("con --skip-secrets pasa: %v", err)
	}
	t.Setenv("BO_TEST_SECRET", "valor")
	if err := check(withSecret, false); err != nil {
		t.Errorf("con la variable puesta pasa: %v", err)
	}
	bad := map[string]string{
		`{"merchant": {}}`: "merchant",
		`{"merchant": {"name": "X"}, "extras": {"tenant": "escrita"}}`:                              "extras.tenant",
		`{"merchant": {"name": "X"}, "lenders": [{"lender": 129, "costs": {"administrativo": 2}}]}`: "costs",
		`{"merchant": {"name": "X"}, "branches": [{"name": "Sede"}, {"name": "sede"}]}`:             "dos veces",
		`{"merchant": {"name": "X"}, "branches": [{"name": "Sede", "lenders": "todas"}]}`:           "lenders",
		`{"merchant": {"name": "X"}, "datacredito": {"frequency": "a veces"}}`:                      "frequency",
		`{"merchant": {"name": "X", "logo": "no-existe.png"}}`:                                      "logo",
		`{"merchant": {"name": "X"}, "extras": {"days_past_due": 5}}`:                               "days_past_due",
	}
	for body, word := range bad {
		if err := check(body, false); err == nil || !strings.Contains(err.Error(), word) {
			t.Errorf("%s debería fallar nombrando «%s»: %v", body, word, err)
		}
	}
	if err := check(`{"merchant": {"id": 551}, "lenders": [{"lender": "Creditop X", "costs": {"admin_pct": 2}}], "datacredito": {"frequency": 3, "trigger": "derived"}, "branches": [{"name": "Sede", "lenders": [129]}]}`, false); err != nil {
		t.Errorf("un archivo bueno pasa: %v", err)
	}
}
