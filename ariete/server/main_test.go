package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"creditop/my-tools/ariete/lock"
)

func state(sealed bool, checks ...lock.Check) lock.State {
	return lock.State{Sealed: sealed, Checks: checks}
}

// La actividad cuenta lo que CAMBIÓ: una medición igual a la anterior no deja renglón, y una condición que se cae dice
// cuál fue y que el candado se abrió.
func TestLockChanges(t *testing.T) {
	ok := lock.Check{ID: "sink", Name: "Sumidero en encierro", OK: true, Detail: "arriba"}
	broken := lock.Check{ID: "sink", Name: "Sumidero en encierro", OK: false, Detail: "modo vigía"}
	sealed, open := state(true, ok), state(false, broken)

	if n := lockChanges(&sealed, sealed); len(n) != 0 {
		t.Errorf("sin cambios no hay renglones, salieron %v", n)
	}
	n := lockChanges(&sealed, open)
	if len(n) != 2 || !strings.Contains(n[0].Text, "se cayó") || !strings.Contains(n[1].Text, "candado abierto") {
		t.Errorf("al caerse: %v", n)
	}
	n = lockChanges(&open, sealed)
	if len(n) != 2 || !strings.Contains(n[0].Text, "volvió") || !strings.Contains(n[1].Text, "candado cerrado") {
		t.Errorf("al volver: %v", n)
	}
	if n := lockChanges(nil, open); len(n) != 2 || n[1].Level != "error" {
		t.Errorf("al arrancar abierto dice qué falta y que está abierto: %v", n)
	}
}

func TestEgressChanges(t *testing.T) {
	old := egressReport{Destinations: []Destination{{Host: "api.twilio.com", Count: 1, Verdict: "blocked"}}}
	cur := egressReport{Destinations: []Destination{
		{Host: "api.twilio.com", Count: 3, Verdict: "blocked"},
		{Host: "example.com", Count: 1, Verdict: "new"},
		{Host: "gmail.com", Count: 4, Verdict: "lookup"},
	}}
	n := egressChanges(old, cur)
	if len(n) != 2 {
		t.Fatalf("dos renglones (otra vez Twilio, y example.com nuevo), salieron %v", n)
	}
	if !strings.Contains(n[0].Text, "volvió a atajar") || !strings.Contains(n[1].Text, "example.com") {
		t.Errorf("renglones: %v", n)
	}
	if n := egressChanges(cur, cur); len(n) != 0 {
		t.Errorf("el mismo reporte no deja renglones: %v", n)
	}
}

func TestOnlyLocal(t *testing.T) {
	h := onlyLocal(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(204) }))
	for host, want := range map[string]int{
		"localhost:5284": 204, "127.0.0.1:5285": 204, "evil.example:5285": 403, "localhost.evil.example": 403,
	} {
		req := httptest.NewRequest("GET", "/api/status", nil)
		req.Host = host
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != want {
			t.Errorf("Host %s: %d, se esperaba %d", host, rec.Code, want)
		}
	}
}
