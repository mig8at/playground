package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
)

// dialExt conecta una extensión de mentira desde otra goroutine (como Chrome al abrir un perfil): no puede usar
// t.Fatal, así que un error se anota con t.Error y la prueba lo ve al vencer ensure.
func dialExt(t *testing.T, srv *httptest.Server, email, id string) {
	u := "ws" + strings.TrimPrefix(srv.URL, "http") + "/api/chrome/bridge?" + url.Values{"email": {email}, "profile": {id}}.Encode()
	c, _, err := websocket.Dial(context.Background(), u, &websocket.DialOptions{HTTPHeader: http.Header{"Origin": {"chrome-extension://jarvis"}}})
	if err != nil {
		t.Error(err)
		return
	}
	t.Cleanup(func() { _ = c.Close(websocket.StatusNormalClosure, "") })
}

// fakeChrome arma una carpeta de Chrome de mentira: Local State con los perfiles y, por perfil, la carpeta de la
// extensión que tiene cargada ("" = ninguna) y sus motivos de desactivación.
func fakeChrome(t *testing.T, profiles map[string][3]string, disabledDir string) string {
	t.Helper()
	dir := t.TempDir()
	cache := map[string]any{}
	for d, p := range profiles {
		cache[d] = map[string]any{"name": p[0], "user_name": p[1]}
		exts := map[string]any{"otra": map[string]any{"path": "/Users/x/otra-extension"}}
		if p[2] != "" {
			e := map[string]any{"path": p[2]}
			if d == disabledDir {
				e["disable_reasons"] = []any{1}
			}
			exts["jarvisid"] = e
		}
		raw, _ := json.Marshal(map[string]any{"extensions": map[string]any{"settings": exts}})
		if err := os.MkdirAll(filepath.Join(dir, d), 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dir, d, "Secure Preferences"), raw, 0o600); err != nil {
			t.Fatal(err)
		}
	}
	raw, _ := json.Marshal(map[string]any{"profile": map[string]any{"info_cache": cache}})
	if err := os.WriteFile(filepath.Join(dir, "Local State"), raw, 0o600); err != nil {
		t.Fatal(err)
	}
	return dir
}

const extPath = "/Users/miguel/Desktop/CREDITOP/my-tools/jarvis/extension"

func TestReadInstalledProfiles(t *testing.T) {
	dir := fakeChrome(t, map[string][3]string{
		"Profile 6": {"miguel", "miguel.personal@gmail.com", extPath},
		"Default":   {"Trabajo", "miguel@local-mart.com", extPath},
		"Profile 7": {"Pruebas", "", ""},
		"Profile 8": {"Apagada", "apagada@x.com", extPath},
	}, "Profile 8")
	got, err := readInstalledProfiles(dir)
	if err != nil {
		t.Fatal(err)
	}
	var line []string
	for _, p := range got {
		line = append(line, p.Dir+"="+map[bool]string{true: "jarvis", false: "-"}[p.Jarvis])
	}
	if want := "Default=jarvis Profile 6=jarvis Profile 7=- Profile 8=-"; strings.Join(line, " ") != want {
		t.Fatalf("perfiles: %s, se esperaba %s", strings.Join(line, " "), want)
	}
	if got[0].Name != "Trabajo" || got[0].Email != "miguel@local-mart.com" {
		t.Fatalf("Default: %+v", got[0])
	}
	if _, err := readInstalledProfiles(t.TempDir()); err == nil {
		t.Fatal("sin Local State tenía que dar error")
	}
}

// Lo que pidió Miguel (2026-12-13): un perfil con Jarvis CERRADO aparece en el estado y `--profile` lo abre (sin
// ventana) y espera a que su extensión se conecte; uno sin Jarvis lo dice; el nombre de Chrome sirve para elegirlo.
func TestEnsureOpensAClosedProfile(t *testing.T) {
	h, srv := testHub(t)
	t.Setenv("JARVIS_CHROME_DIR", fakeChrome(t, map[string][3]string{
		"Default":   {"Trabajo", "miguel@local-mart.com", extPath},
		"Profile 6": {"miguel", "miguel.personal@gmail.com", extPath},
		"Profile 7": {"Pruebas", "pruebas@x.com", ""},
	}, ""))
	forgetInstalled()
	connectExt(t, h, srv, "miguel@local-mart.com", "profile-aaaa")

	st := h.Status()
	var seen []string
	for _, p := range st.Profiles {
		seen = append(seen, p.Name+":"+map[bool]string{true: "conectado", false: "cerrado"}[p.Connected]+":"+map[bool]string{true: "jarvis", false: "-"}[p.Jarvis])
	}
	if want := "Trabajo:conectado:jarvis miguel:cerrado:jarvis Pruebas:cerrado:-"; strings.Join(seen, " ") != want {
		t.Fatalf("estado: %s, se esperaba %s", strings.Join(seen, " "), want)
	}

	// El conectado se elige por el nombre que tiene en Chrome, sin abrir nada.
	launched := []string{}
	launchChromeProfile = func(dir string) error {
		launched = append(launched, dir)
		go func() {
			time.Sleep(50 * time.Millisecond)
			dialExt(t, srv, "miguel.personal@gmail.com", "profile-bbbb")
		}()
		return nil
	}
	t.Cleanup(func() { launchChromeProfile = func(string) error { return nil } })
	if b, err := h.ensure("trabajo"); err != nil || b.Profile().Email != "miguel@local-mart.com" {
		t.Fatalf("ensure(trabajo): %v %v", b, err)
	}
	if len(launched) != 0 {
		t.Fatalf("abrió %v para un perfil ya conectado", launched)
	}

	// El cerrado se abre por su carpeta y se espera su conexión.
	b, err := h.ensure("miguel")
	if err != nil {
		t.Fatal(err)
	}
	if b.Profile().Email != "miguel.personal@gmail.com" || strings.Join(launched, ",") != "Profile 6" {
		t.Fatalf("ensure(miguel) dio %s y abrió %v", b.Profile().Email, launched)
	}

	// Uno sin Jarvis no se abre: se dice qué falta.
	if _, err := h.ensure("pruebas"); err == nil || !strings.Contains(err.Error(), "no tiene Jarvis") {
		t.Fatalf("ensure(pruebas): %v", err)
	}
	// Uno que no existe sigue con el error de find.
	if _, err := h.ensure("nadie"); err == nil || !strings.Contains(err.Error(), "no hay ningún perfil conectado") {
		t.Fatalf("ensure(nadie): %v", err)
	}
}

// Un perfil que se abre y cuya extensión no se conecta no deja la sesión colgada: vence con un error que dice qué mirar.
func TestEnsureTimesOut(t *testing.T) {
	h, _ := testHub(t)
	t.Setenv("JARVIS_CHROME_DIR", fakeChrome(t, map[string][3]string{"Profile 6": {"miguel", "miguel.personal@gmail.com", extPath}}, ""))
	forgetInstalled()
	launchChromeProfile = func(string) error { return nil }
	old := profileWait
	profileWait = 300 * time.Millisecond
	t.Cleanup(func() { profileWait = old })
	if _, err := h.ensure("miguel"); err == nil || !strings.Contains(err.Error(), "no se conectó") {
		t.Fatalf("ensure sin conexión: %v", err)
	}
}

// Los alias de Jarvis (`chrome name`) sirven con Chrome cerrado (pedido de Miguel, 2026-12-13: «personal» y
// «creditop»): se guardan por cuenta, salen en el estado y `--profile personal` abre ese perfil.
func TestAliasOpensAClosedProfile(t *testing.T) {
	h, srv := testHub(t)
	t.Setenv("JARVIS_CHROME_DIR", fakeChrome(t, map[string][3]string{
		"Default":   {"creditop.com", "miguel@creditop.com", extPath},
		"Profile 6": {"miguel", "mig8at@gmail.com", extPath},
	}, ""))
	forgetInstalled()
	if err := h.setNameKey(profileKey("mig8at@gmail.com", ""), "personal"); err != nil {
		t.Fatal(err)
	}
	if err := h.setNameKey(profileKey("miguel@creditop.com", ""), "creditop"); err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, p := range h.Status().Profiles {
		names = append(names, p.Name)
	}
	if strings.Join(names, ",") != "creditop,personal" {
		t.Fatalf("con Chrome cerrado, los nombres: %v", names)
	}
	var launched []string
	launchChromeProfile = func(dir string) error {
		launched = append(launched, dir)
		email := map[string]string{"Default": "miguel@creditop.com", "Profile 6": "mig8at@gmail.com"}[dir]
		go dialExt(t, srv, email, "id-"+dir)
		return nil
	}
	t.Cleanup(func() { launchChromeProfile = func(string) error { return nil } })
	for _, sel := range []string{"personal", "creditop"} {
		b, err := h.ensure(sel)
		if err != nil {
			t.Fatalf("ensure(%s): %v", sel, err)
		}
		if b.Profile().Name != sel {
			t.Fatalf("ensure(%s) dio %+v", sel, b.Profile())
		}
	}
	if strings.Join(launched, ",") != "Profile 6,Default" {
		t.Fatalf("abrió %v", launched)
	}
}
