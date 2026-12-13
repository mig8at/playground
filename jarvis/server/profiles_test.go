package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
)

func TestProfileKey(t *testing.T) {
	for _, c := range []struct{ email, id, want string }{
		{"Miguel@Local-Mart.com", "profile-1", "miguel@local-mart.com"}, // la cuenta manda, en minúsculas
		{"", "profile-1", "profile-1"},                                  // sin cuenta de Google: el id de la instalación
		{"", "", ""},                                                    // una extensión vieja
	} {
		if got := profileKey(c.email, c.id); got != c.want {
			t.Errorf("profileKey(%q, %q) = %q, quería %q", c.email, c.id, got, c.want)
		}
	}
}

// El perfil por defecto es el de la ventana con el foco; si Chrome no lo tiene, el que lo tuvo último; si nadie avisó,
// el que se conectó primero.
func TestPickActive(t *testing.T) {
	now := time.Now()
	work, home := newChromeBridge("trabajo"), newChromeBridge("casa")
	work.connectedAt, home.connectedAt = now, now.Add(time.Second)
	if got := pickActive([]*ChromeBridge{home, work}); got != work {
		t.Errorf("sin foco de nadie, el que se conectó primero: quería trabajo, salió %s", got.profile.Key)
	}
	// Un perfil cargado sin ventanas (lo abrió Jarvis) no gana aunque se haya conectado primero: el otro tiene una.
	noWindow := newChromeBridge("sin-ventana")
	noWindow.connectedAt = now.Add(-time.Second)
	work.setView([]byte(`{"tabId":9,"windowId":2,"focused":false}`))
	if got := pickActive([]*ChromeBridge{noWindow, work}); got != work {
		t.Errorf("uno sin ventana y otro con: quería trabajo, salió %s", got.profile.Key)
	}
	home.setView([]byte(`{"tabId":3,"windowId":1,"focused":true}`))
	if got := pickActive([]*ChromeBridge{work, home}); got != home {
		t.Errorf("con el foco en casa, quería casa, salió %s", got.profile.Key)
	}
	// La persona pasa a la ventana del trabajo: ese perfil avisa foco y el otro lo pierde.
	work.setView([]byte(`{"tabId":9,"windowId":2,"focused":true}`))
	home.setView([]byte(`{"tabId":3,"windowId":1,"focused":false}`))
	if got := pickActive([]*ChromeBridge{work, home}); got != work {
		t.Errorf("con el foco en trabajo, quería trabajo, salió %s", got.profile.Key)
	}
	// Se va a otra app: nadie tiene el foco y gana el que lo tuvo último.
	work.setView([]byte(`{"tabId":9,"windowId":2,"focused":false}`))
	if got := pickActive([]*ChromeBridge{home, work}); got != work {
		t.Errorf("Chrome sin foco: quería el último con foco (trabajo), salió %s", got.profile.Key)
	}
	// Dos avisos de foco cruzados (un evento atrasado): gana el más reciente.
	home.setView([]byte(`{"tabId":3,"windowId":1,"focused":true}`))
	time.Sleep(time.Millisecond)
	work.setView([]byte(`{"tabId":9,"windowId":2,"focused":true}`))
	if got := pickActive([]*ChromeBridge{home, work}); got != work {
		t.Errorf("dos con foco: quería el más reciente (trabajo), salió %s", got.profile.Key)
	}
}

// connectExt conecta una extensión «de mentira» al hub, como lo hace background.js, y espera a que quede registrada.
func connectExt(t *testing.T, h *ChromeHub, srv *httptest.Server, email, id string) *websocket.Conn {
	t.Helper()
	u := "ws" + strings.TrimPrefix(srv.URL, "http") + "/api/chrome/bridge?" + url.Values{"email": {email}, "profile": {id}}.Encode()
	c, _, err := websocket.Dial(context.Background(), u, &websocket.DialOptions{HTTPHeader: http.Header{"Origin": {"chrome-extension://jarvis"}}})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = c.Close(websocket.StatusNormalClosure, "") })
	key := profileKey(email, id)
	for i := 0; i < 200; i++ {
		if b := h.byKey(key); b != nil && b.connected() {
			return c
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatalf("la extensión del perfil %s no quedó conectada", key)
	return nil
}

func extSend(t *testing.T, c *websocket.Conn, method string, params ...any) {
	t.Helper()
	raw, _ := json.Marshal(params)
	data, _ := json.Marshal(extMessage{Method: method, Params: raw})
	if err := c.Write(context.Background(), websocket.MessageText, data); err != nil {
		t.Fatal(err)
	}
}

func waitFor(t *testing.T, what string, ok func() bool) {
	t.Helper()
	for i := 0; i < 200; i++ {
		if ok() {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatalf("no pasó: %s", what)
}

func testHub(t *testing.T) (*ChromeHub, *httptest.Server) {
	t.Setenv("JARVIS_CHROME_EXT", "")
	// Los archivos de Chrome de la Mac no entran en las pruebas: una carpeta vacía (installed.go).
	t.Setenv("JARVIS_CHROME_DIR", t.TempDir())
	forgetInstalled()
	t.Cleanup(forgetInstalled)
	h := newChromeHub()
	h.loadNames(filepath.Join(t.TempDir(), "chrome-profiles.json"))
	mux := http.NewServeMux()
	mux.HandleFunc("/api/chrome/bridge", h.serveExtension)
	mux.HandleFunc("/api/chrome/cdp", h.servePlaywright)
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	return h, srv
}

// Lo que pedía Miguel: dos perfiles con la extensión a la vez quedan conectados los dos (antes el segundo se cerraba
// con «ya hay una extensión conectada»), cada uno con su puente; el activo sigue a la ventana con el foco; y la misma
// extensión dos veces en el MISMO perfil sí se rechaza.
func TestTwoProfilesConnectAtOnce(t *testing.T) {
	h, srv := testHub(t)
	work := connectExt(t, h, srv, "miguel@local-mart.com", "profile-aaaa")
	home := connectExt(t, h, srv, "miguel.personal@gmail.com", "profile-bbbb")
	st := h.Status()
	if !st.Connected || len(st.Profiles) != 2 {
		t.Fatalf("quería 2 perfiles conectados, hay %+v", st.Profiles)
	}
	bw, bh := h.byKey("miguel@local-mart.com"), h.byKey("miguel.personal@gmail.com")
	if bw == bh || bw == nil || bh == nil {
		t.Fatal("cada perfil tiene que tener su propio puente")
	}

	// El foco en la ventana del Gmail: ése es el activo.
	extSend(t, home, "user.view", map[string]any{"tabId": 5, "windowId": 1, "focused": true, "title": "Gmail"})
	waitFor(t, "el activo pasa a ser el del Gmail", func() bool { return h.active() == bh })
	// La persona pasa a la del trabajo.
	extSend(t, work, "user.view", map[string]any{"tabId": 5, "windowId": 7, "focused": true, "title": "Admin"})
	extSend(t, home, "user.view", map[string]any{"tabId": 5, "windowId": 1, "focused": false})
	// Los dos avisos llegan por conexiones distintas: se espera a que el puente procese los dos (el del Gmail
	// «sin foco» puede llegar después del foco del trabajo), no noWindow a que cambie el activo.
	waitFor(t, "el activo pasa a ser el del trabajo", func() bool { return h.active() == bw && bw.looking(5) && !bh.looking(5) })
	if st := h.Status(); st.Profile.Key != "miguel@local-mart.com" || st.View.Title != "Admin" {
		t.Errorf("el estado de arriba es el del perfil activo: %+v", st.Profile)
	}
	// Las dos pestañas se llaman 5 (cada perfil la suya): no se mezclan.
	if !bw.looking(5) || bh.looking(5) {
		t.Error("la pestaña 5 del trabajo es la que se mira, no la 5 del Gmail")
	}
	bw.tabInUse(5, true)
	if bh.isInUse(5) {
		t.Error("tomar la pestaña 5 de un perfil no puede tomar la 5 del otro")
	}

	// La misma extensión otra vez en el perfil del trabajo: se rechaza (una por perfil).
	u := "ws" + strings.TrimPrefix(srv.URL, "http") + "/api/chrome/bridge?" + url.Values{"email": {"miguel@local-mart.com"}, "profile": {"profile-aaaa"}}.Encode()
	dup, _, err := websocket.Dial(context.Background(), u, &websocket.DialOptions{HTTPHeader: http.Header{"Origin": {"chrome-extension://jarvis"}}})
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	if _, _, err := dup.Read(ctx); websocket.CloseStatus(err) != websocket.StatusPolicyViolation {
		t.Errorf("una segunda extensión en el mismo perfil tiene que cerrarse por política, dio %v", err)
	}

	// Se cierra el Chrome del Gmail: queda uno y es el activo.
	_ = home.Close(websocket.StatusNormalClosure, "")
	waitFor(t, "el perfil del Gmail se desconecta", func() bool { return !bh.connected() })
	if st := h.Status(); len(st.Profiles) != 1 || h.active() != bw {
		t.Errorf("quería sólo el del trabajo, hay %+v", st.Profiles)
	}
	_ = work
}

// `--profile` elige por la cuenta, una parte de ella o el nombre que le puso la persona; vacío, el activo.
func TestFindProfile(t *testing.T) {
	h, srv := testHub(t)
	connectExt(t, h, srv, "miguel@local-mart.com", "profile-aaaa")
	connectExt(t, h, srv, "miguel.personal@gmail.com", "profile-bbbb")
	connectExt(t, h, srv, "", "profile-cccc") // un perfil sin cuenta de Google
	if err := h.setName(h.byKey("miguel@local-mart.com"), "Trabajo"); err != nil {
		t.Fatal(err)
	}
	for sel, want := range map[string]string{
		"miguel@local-mart.com": "miguel@local-mart.com",
		"MIGUEL@LOCAL-MART.COM": "miguel@local-mart.com",
		"local-mart":            "miguel@local-mart.com",
		"trabajo":               "miguel@local-mart.com", // el nombre, sin importar mayúsculas
		"gmail":                 "miguel.personal@gmail.com",
		"profile-cccc":          "profile-cccc",
	} {
		b, err := h.find(sel)
		if err != nil {
			t.Errorf("find(%q): %v", sel, err)
			continue
		}
		if b.Profile().Key != want {
			t.Errorf("find(%q) = %s, quería %s", sel, b.Profile().Key, want)
		}
	}
	if _, err := h.find("miguel"); err == nil || !strings.Contains(err.Error(), "más de un perfil") {
		t.Errorf("«miguel» es de dos cuentas: tiene que pedir la entera, dio %v", err)
	}
	if _, err := h.find("hotmail"); err == nil || !strings.Contains(err.Error(), "están:") {
		t.Errorf("un perfil que no está dice cuáles hay, dio %v", err)
	}
	if b, err := h.find(""); err != nil || b != h.active() {
		t.Errorf("vacío es el activo: %v", err)
	}
}

// El nombre queda guardado: al reiniciar el servidor (otro hub que lee el mismo archivo) el perfil se sigue llamando así.
func TestProfileNamesPersist(t *testing.T) {
	path := filepath.Join(t.TempDir(), "chrome-profiles.json")
	h := newChromeHub()
	h.loadNames(path)
	if err := h.setName(h.bridge("miguel@local-mart.com"), "Trabajo"); err != nil {
		t.Fatal(err)
	}
	again := newChromeHub()
	again.loadNames(path)
	if p := again.bridge("miguel@local-mart.com").Profile(); p.Name != "Trabajo" || p.Label() != "«Trabajo» (miguel@local-mart.com)" {
		t.Errorf("después de reiniciar: %+v (%s)", p, p.Label())
	}
	if err := again.setName(again.bridge("miguel@local-mart.com"), ""); err != nil {
		t.Fatal(err)
	}
	if p := again.bridge("miguel@local-mart.com").Profile(); p.Name != "" || p.Label() != "miguel@local-mart.com" {
		t.Errorf("sin nombre: %+v", p)
	}
}

// Playwright pide un perfil por su clave; una que no existe no cae en otro perfil en silencio.
func TestPlaywrightGoesToItsProfile(t *testing.T) {
	h, srv := testHub(t)
	connectExt(t, h, srv, "miguel@local-mart.com", "profile-aaaa")
	u := "ws" + strings.TrimPrefix(srv.URL, "http") + "/api/chrome/cdp?profile=nadie@ejemplo.com"
	if _, resp, err := websocket.Dial(context.Background(), u, nil); err == nil || resp == nil || resp.StatusCode != http.StatusNotFound {
		t.Errorf("un perfil que no existe tiene que dar 404, dio %v", err)
	}
	u = "ws" + strings.TrimPrefix(srv.URL, "http") + "/api/chrome/cdp?client=jarvis&profile=" + url.QueryEscape("miguel@local-mart.com")
	c, _, err := websocket.Dial(context.Background(), u, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer c.Close(websocket.StatusNormalClosure, "")
	b := h.byKey("miguel@local-mart.com")
	waitFor(t, "el cliente de Playwright queda en el puente del perfil", func() bool { return b.selfClient() != nil })
}
