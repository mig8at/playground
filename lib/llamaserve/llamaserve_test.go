package llamaserve

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

// Healthy sólo acepta la respuesta de llama-server o de un servidor propio, no cualquier 200 (el :5252 de Flow,
// un Vite, contestaba 200 con su index.html y Minutes le mandaba los pedidos).
func TestHealthyAt(t *testing.T) {
	cases := []struct {
		name   string
		status int
		ctype  string
		body   string
		want   bool
	}{
		{"llama-server listo", 200, "application/json", `{"status":"ok"}`, true},
		{"llama-server cargando", 503, "application/json", `{"error":{"code":503,"message":"Loading model"}}`, false},
		{"speech listo", 200, "application/json", `{"ok": true, "device": "mps"}`, true},
		{"speech no listo", 200, "application/json", `{"ok": false}`, false},
		{"vite (index.html)", 200, "text/html", `<!doctype html><html><head></head><body></body></html>`, false},
		{"json ajeno", 200, "application/json", `{"healthy":true}`, false},
		{"vacío", 200, "text/plain", ``, false},
	}
	for _, c := range cases {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", c.ctype)
			w.WriteHeader(c.status)
			w.Write([]byte(c.body))
		}))
		if got := healthyAt(srv.URL + "/health"); got != c.want {
			t.Errorf("%s: healthyAt = %v, quería %v", c.name, got, c.want)
		}
		srv.Close()
	}
}
