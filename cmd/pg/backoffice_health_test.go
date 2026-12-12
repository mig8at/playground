package main

import (
	"reflect"
	"testing"
)

// La salud sugiere un comando por pdv cuando el comando toma uno solo, los junta cuando toma varios, y dice lo que
// quedó afuera del tope.
func TestBoHealthLines(t *testing.T) {
	lines, more := boHealthLines("bo branch update 372 <pdv> --address '…'", []string{"2268", "2267"}, nil)
	want := []string{"bo branch update 372 2268 --address '…'", "bo branch update 372 2267 --address '…'"}
	if !reflect.DeepEqual(lines, want) || more != "" {
		t.Fatalf("uno por pdv: %q %q", lines, more)
	}
	lines, more = boHealthLines("bo branch seed 372 <pdv…>", []string{"1", "2", "3", "4", "5", "6", "7", "8"}, nil)
	if !reflect.DeepEqual(lines, []string{"bo branch seed 372 1 2 3 4 5 6"}) || more != "y 2 pdv más" {
		t.Fatalf("juntos: %q %q", lines, more)
	}
	lines, more = boHealthLines("bo lender add 372 <entidad>", nil, []string{"10", "11"})
	if len(lines) != 2 || lines[1] != "bo lender add 372 11" || more != "" {
		t.Fatalf("una por entidad: %q %q", lines, more)
	}
	lines, more = boHealthLines("bo branch update 372 <pdv> --address '…'", []string{"1", "2", "3", "4", "5", "6", "7"}, nil)
	if len(lines) != 6 || more != "y 1 pdv más" {
		t.Fatalf("tope: %d %q", len(lines), more)
	}
	if lines, more = boHealthLines("bo branch update 372 <pdv>", nil, nil); lines[0] != "bo branch update 372 <pdv>" || more != "" {
		t.Fatalf("sin nada que nombrar queda el marcador: %q %q", lines, more)
	}
}

// Los posicionales que pide cada uso: lo que no está entre [] ni es el valor de una bandera.
func TestBoRequired(t *testing.T) {
	want := map[string]int{
		"lender list": 1, "merchant list": 0, "branch update": 2, "activation set": 4, "credential set": 3,
		"rules check": 1, "merchant create": 0, "merchant setup": 0, "branch create": 1, "device swaps": 1,
		"call": 2, "client find": 1, "request status": 1, "risk-centrals": 0,
	}
	for key, n := range want {
		c, ok := boCommands[key]
		if !ok {
			t.Fatalf("no hay «%s»", key)
		}
		if got := boRequired(key, c.usage); got != n {
			t.Errorf("%s (%s): quería %d, salió %d", key, c.usage, n, got)
		}
	}
	if code := runBackoffice([]string{"lender", "list"}); code != 2 {
		t.Fatalf("lender list sin comercio sale con 2, salió %d", code)
	}
}
