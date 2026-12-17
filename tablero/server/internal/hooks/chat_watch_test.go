package hooks

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// Frena sólo si la sesión sigue algo y nadie espera; sin suscripción, con alguien esperando, sin el chat o ya frenada
// una vez en este turno, deja terminar.
func TestChatWatchRemindsOnlyWhenNobodyWaits(t *testing.T) {
	answers := map[string]string{
		"/api/watches/sola":      `{"convs":["#finandina"],"waiting":false}`,
		"/api/watches/esperando": `{"convs":["#finandina"],"waiting":true}`,
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, ok := answers[r.URL.Path]
		if !ok {
			http.NotFound(w, r)
			return
		}
		w.Write([]byte(body))
	}))
	defer srv.Close()
	t.Setenv("CHAT_API", srv.URL)
	cases := []struct {
		name, input string
		want        int
	}{
		{"sigue y nadie espera", `{"session_id":"sola"}`, 2},
		{"alguien espera", `{"session_id":"esperando"}`, 0},
		{"no sigue nada", `{"session_id":"otra"}`, 0},
		{"ya frenó este turno", `{"session_id":"sola","stop_hook_active":true}`, 0},
	}
	for _, c := range cases {
		var stderr bytes.Buffer
		code := ChatWatch(Env{Stdin: strings.NewReader(c.input), Stdout: &bytes.Buffer{}, Stderr: &stderr})
		if code != c.want {
			t.Errorf("%s: salió %d, quería %d", c.name, code, c.want)
		}
		if c.want == 2 && !strings.Contains(stderr.String(), "#finandina") {
			t.Errorf("%s: el aviso no dice qué sigue: %q", c.name, stderr.String())
		}
	}
	t.Setenv("CHAT_API", "http://127.0.0.1:1")
	if code := ChatWatch(Env{Stdin: strings.NewReader(`{"session_id":"sola"}`), Stdout: &bytes.Buffer{}, Stderr: &bytes.Buffer{}}); code != 0 {
		t.Errorf("sin el chat tiene que dejar pasar, salió %d", code)
	}
}
