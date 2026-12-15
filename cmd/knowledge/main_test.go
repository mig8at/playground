package main

import (
	"flag"
	"reflect"
	"testing"
)

// La ayuda sale con 0 (sin argumentos, help, -h, --help) y un modo que no existe, con 2, sin abrir la biblioteca.
func TestHelpAndUnknownMode(t *testing.T) {
	for _, args := range [][]string{nil, {"help"}, {"-h"}, {"--help"}} {
		if got := run(args); got != 0 {
			t.Errorf("%q: sale %d, se esperaba 0", args, got)
		}
	}
	if got := run([]string{"nope"}); got != 2 {
		t.Errorf("modo desconocido: sale %d, se esperaba 2", got)
	}
}

// Las opciones valen antes y después de la consulta (`search 'x' --words` buscaba «x --words»).
func TestParseInterspersed(t *testing.T) {
	fs := flag.NewFlagSet("t", flag.ContinueOnError)
	words := fs.Bool("words", false, "")
	limit := fs.Int("limit", 10, "")
	rest, err := parseInterspersed(fs, []string{"monto", "--words", "listado", "--limit", "3", "--", "-x"})
	if err != nil {
		t.Fatal(err)
	}
	if !*words || *limit != 3 || !reflect.DeepEqual(rest, []string{"monto", "listado", "-x"}) {
		t.Errorf("words=%v limit=%d rest=%q", *words, *limit, rest)
	}
}
