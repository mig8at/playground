package llamaserve

import (
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"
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

// Con el puerto tomado por algo que no contesta como nuestro, Ensure no lanza otro servidor: no trunca el log, no
// escribe un pid y devuelve un error que nombra el puerto. Antes lanzaba uno que chocaba y pisaba el pid del vivo.
func TestEnsureDoesNotLaunchOnBusyPort(t *testing.T) {
	t.Setenv("XDG_CACHE_HOME", t.TempDir())
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html")
		w.Write([]byte("<!doctype html>"))
	}))
	defer srv.Close()
	port := srv.Listener.Addr().(*net.TCPAddr).Port
	portStr := strconv.Itoa(port)
	// Command que fallaría si se lanzara: si Ensure lo corre, queda un pid escrito.
	s := Spec{Name: "test-busy", Port: port, Idle: time.Minute, Command: []string{"/usr/bin/false"}}
	logPath := filepath.Join(s.dir(), "server.log")
	os.MkdirAll(s.dir(), 0o755)
	os.WriteFile(logPath, []byte("log del vivo"), 0o644)

	err := s.Ensure(700 * time.Millisecond)
	if err == nil || !strings.Contains(err.Error(), portStr) {
		t.Fatalf("Ensure = %v, quería un error que nombre el puerto %s", err, portStr)
	}
	if _, err := os.Stat(filepath.Join(s.dir(), "pid")); err == nil {
		t.Error("Ensure escribió un pid: lanzó un servidor sobre un puerto tomado")
	}
	if raw, _ := os.ReadFile(logPath); string(raw) != "log del vivo" {
		t.Errorf("Ensure truncó el server.log del vivo: %q", raw)
	}
}

func TestPortBusy(t *testing.T) {
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	port := l.Addr().(*net.TCPAddr).Port
	if !portBusy(port) {
		t.Error("portBusy = false con un listener abierto")
	}
	l.Close()
	if portBusy(port) {
		t.Error("portBusy = true con el puerto libre")
	}
}
