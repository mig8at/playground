package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

func validClient() client {
	return client{FirstName: "Ana", LastName: "Pérez Gómez", Document: "1031999123", IssueDate: "2010-05-04",
		Email: "ana@example.com", Phone: "3001234567", Authorized: true}
}

func realCatalog(t *testing.T) catalog {
	raw, err := os.ReadFile(filepath.Join("..", "catalog.json"))
	if err != nil {
		t.Fatal(err)
	}
	var c catalog
	if err := json.Unmarshal(raw, &c); err != nil {
		t.Fatal(err)
	}
	return c
}

func TestValidate(t *testing.T) {
	if p := validClient().validate(); len(p) != 0 {
		t.Fatalf("un cliente válido dio problemas: %v", p)
	}
	c := validClient()
	c.Phone, c.Document, c.Authorized = "2001234567", "12a", false
	p := c.validate()
	for _, k := range []string{"phone", "document", "authorized"} {
		if p[k] == "" {
			t.Errorf("esperaba un problema en %s", k)
		}
	}
}

func TestSameDocumentSameBureau(t *testing.T) {
	a, _, _ := simulateBureau(validClient(), "auto")
	b, _, _ := simulateBureau(validClient(), "auto")
	if a != b {
		t.Fatalf("la misma cédula dio dos respuestas: %+v %+v", a, b)
	}
}

func TestIncomeFallsBackToDeclared(t *testing.T) {
	b, _, _ := simulateBureau(validClient(), "independent")
	if b.IncomeSource != "declared" || b.Income != b.DeclaredIncome {
		t.Fatalf("sin aportes el ingreso es el declarado: %+v", b)
	}
}

func TestFirstMatchingProfileWins(t *testing.T) {
	l := lenderPolicy{ID: "x", Line: creditLine{Rate: 2, Terms: []int{12}, Min: 100000, Max: 50000000}, Profiles: []lenderProfile{
		{Name: "A", MinScore: 900, LifePct: 30, MaxAmount: 9000000},
		{Name: "B", MinScore: 500, LifePct: 30, Multiplier: 2, MaxAmount: 9000000},
	}}
	b, _, _ := simulateBureau(validClient(), "medium")
	r := evaluateLender(l, b)
	if r.Decision != "approved" || r.Profile != "B" {
		t.Fatalf("esperaba el perfil B: %+v", r)
	}
	want := int64((float64(b.Income)*0.7-float64(b.Experian.Installments))*2/10000) * 10000
	if r.MaxAmount != want {
		t.Fatalf("tope %d, esperaba %d", r.MaxAmount, want)
	}
}

func TestHardRuleRejectsBeforeProfiles(t *testing.T) {
	zero := 0
	l := lenderPolicy{ID: "x", Line: creditLine{Rate: 2, Terms: []int{12}, Max: 1e7}, Hard: hardRules{MaxNegatives12m: &zero},
		Profiles: []lenderProfile{{Name: "Todos", LifePct: 30}}}
	b, _, _ := simulateBureau(validClient(), "rejected")
	if r := evaluateLender(l, b); r.Decision != "rejected" || r.Profile != "" {
		t.Fatalf("la política dura debía rechazar antes de los perfiles: %+v", r)
	}
}

func TestEachLenderOnceAndOffersPerMerchant(t *testing.T) {
	c := realCatalog(t)
	ev := simulate(validClient(), "good", c)
	seen := map[string]bool{}
	for _, e := range ev.Entities {
		if seen[e.LenderID] {
			t.Fatalf("la entidad %s se evaluó dos veces", e.LenderID)
		}
		seen[e.LenderID] = true
	}
	n := 0
	for _, m := range c.Merchants {
		n += len(m.LenderIDs)
	}
	if len(ev.Offers) != n {
		t.Fatalf("ofertas %d, esperaba una por comercio y entidad (%d)", len(ev.Offers), n)
	}
	if ev.Approved == 0 {
		t.Fatal("el perfil bueno no consiguió cupo en ninguna entidad")
	}
}

func TestMoney(t *testing.T) {
	if got := money(5490000); got != "$5.490.000" {
		t.Fatalf("money = %s", got)
	}
}
