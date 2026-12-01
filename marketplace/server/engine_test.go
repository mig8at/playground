package main

import "testing"

func validClient() client {
	return client{FirstName: "Ana", LastName: "Pérez Gómez", Document: "1031999123", IssueDate: "2010-05-04",
		Email: "ana@example.com", Phone: "3001234567", Authorized: true}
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

func TestSameDocumentSameProfile(t *testing.T) {
	a, b := profileFor("1031999123", "auto"), profileFor("1031999123", "auto")
	if a != b {
		t.Fatalf("el mismo documento dio dos perfiles: %v %v", a, b)
	}
}

func TestRejectedProfileHasNoQuota(t *testing.T) {
	cat := catalog{Merchants: []merchant{{ID: "m", Lenders: []lender{
		{ID: "cx", Rail: 2, MinScore: 550, IncomeMultiple: 3, MaxAmount: 10000000},
		{ID: "ext", Rail: 1},
	}}}}
	ev := simulate(validClient(), "rejected", cat)
	if ev.Approved != 0 || ev.Offers[0].Decision != "rejected" || ev.Offers[1].Decision != "own_flow" {
		t.Fatalf("decisiones inesperadas: %+v", ev.Offers)
	}
	ev = simulate(validClient(), "good", cat)
	if ev.Offers[0].Decision != "approved" || ev.Offers[0].MaxAmount <= 0 || ev.Offers[0].MaxAmount > 10000000 {
		t.Fatalf("cupo inesperado: %+v", ev.Offers[0])
	}
}

func TestMoney(t *testing.T) {
	if got := money(5490000); got != "$5.490.000" {
		t.Fatalf("money = %s", got)
	}
}
