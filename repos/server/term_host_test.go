package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
)

// Una consola sobrevive al reinicio del servidor: se abre por un servidor, se escribe, ese servidor se apaga, otro nuevo
// se engancha a la misma shell, ve lo que ya había escrito y la shell sigue contestando.
func TestConsoleSurvivesServerRestart(t *testing.T) {
	t.Setenv("SHELL", "/bin/sh")
	dir, err := os.MkdirTemp("/tmp", "rt") // el socket de unix no admite rutas largas (104 bytes en macOS)
	if err != nil {
		t.Fatal(err)
	}
	defer os.RemoveAll(dir)
	sock := filepath.Join(dir, "t.sock")
	ln, err := listenTermSock(sock)
	if err != nil {
		t.Fatal(err)
	}
	if fi, _ := os.Stat(sock); fi.Mode().Perm() != 0o600 {
		t.Errorf("el socket tiene permisos %v, quería 0600", fi.Mode().Perm())
	}
	h := newTermHost("")
	go h.serve(ln)
	defer h.stop()
	if _, err := listenTermSock(sock); err == nil {
		t.Error("un segundo anfitrión en el mismo socket no debería arrancar")
	}

	newServer := func() *httptest.Server {
		return httptest.NewServer((&server{home: dir, consoles: newTermClient(sock, "", dir)}).routes())
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	api := newServer()
	req, _ := http.NewRequest(http.MethodPost, api.URL+"/api/terms", strings.NewReader(`{"cwd":"`+dir+`"}`))
	req.Header.Set("X-Repos", "1")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	var made struct{ ID string }
	_ = json.NewDecoder(resp.Body).Decode(&made)
	resp.Body.Close()
	if made.ID == "" {
		t.Fatalf("no creó la consola: %s", resp.Status)
	}

	// readUntil: lo que llega por el websocket hasta ver want.
	readUntil := func(c *websocket.Conn, want string) string {
		var got strings.Builder
		for !strings.Contains(got.String(), want) {
			_, data, err := c.Read(ctx)
			if err != nil {
				t.Fatalf("esperaba %q y se cortó: %v (llegó %q)", want, err, got.String())
			}
			got.Write(data)
		}
		return got.String()
	}
	wsURL := func(s *httptest.Server) string {
		return "ws" + strings.TrimPrefix(s.URL, "http") + "/api/terms/" + made.ID + "/ws"
	}

	c1, _, err := websocket.Dial(ctx, wsURL(api), nil)
	if err != nil {
		t.Fatal(err)
	}
	_ = c1.Write(ctx, websocket.MessageBinary, []byte("echo antes-$((20+1))\n"))
	readUntil(c1, "antes-21")

	// El servidor se reinicia: se corta su websocket, la shell sigue en el anfitrión.
	api.CloseClientConnections()
	api.Close()
	api = newServer()
	defer api.Close()

	c2, _, err := websocket.Dial(ctx, wsURL(api), nil)
	if err != nil {
		t.Fatalf("no se reenganchó: %v", err)
	}
	c2.SetReadLimit(1 << 20)
	readUntil(c2, "antes-21") // lo que ya había escrito, de vuelta
	_ = c2.Write(ctx, websocket.MessageBinary, []byte("echo despues-$((40+2))\n"))
	readUntil(c2, "despues-42")

	// Una consola que no existe: 404 sin abrir el websocket (la interfaz cierra la pestaña).
	if _, resp, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(api.URL, "http")+"/api/terms/t999/ws", nil); err == nil || resp == nil || resp.StatusCode != http.StatusNotFound {
		t.Errorf("una consola que no existe debería dar 404, dio %v", err)
	}

	// Otra ventana la toma: la primera ve 1008, como antes del anfitrión.
	c3, _, err := websocket.Dial(ctx, wsURL(api), nil)
	if err != nil {
		t.Fatal(err)
	}
	defer c3.CloseNow()
	for {
		if _, _, err := c2.Read(ctx); err != nil {
			if websocket.CloseStatus(err) != websocket.StatusPolicyViolation {
				t.Errorf("la ventana desplazada debería ver 1008, vio %v", err)
			}
			break
		}
	}

	// Cerrarla la saca del anfitrión.
	req, _ = http.NewRequest(http.MethodDelete, api.URL+"/api/terms/"+made.ID, nil)
	req.Header.Set("X-Repos", "1")
	if resp, err := http.DefaultClient.Do(req); err != nil || resp.StatusCode != http.StatusNoContent {
		t.Fatalf("no la cerró: %v %v", err, resp)
	}
	if list, _ := newTermClient(sock, "", "").list(ctx); len(list) != 0 {
		t.Errorf("después de cerrarla quedan %d", len(list))
	}
}

// Sin anfitrión, listar no lo levanta: «no hay consolas».
func TestConsoleListWithoutHost(t *testing.T) {
	c := newTermClient(filepath.Join(t.TempDir(), "nada.sock"), "", "")
	list, err := c.list(context.Background())
	if err != nil || len(list) != 0 || c.up() {
		t.Errorf("sin anfitrión: %v %v %v", list, err, c.up())
	}
}
