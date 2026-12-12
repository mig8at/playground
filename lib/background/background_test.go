package background

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// AI Studio está listo sólo si la extensión Jarvis está conectada: antes bastaba con que existiera bin/aistudio.
func TestJarvisChrome(t *testing.T) {
	old := jarvisChromeURL
	t.Cleanup(func() { jarvisChromeURL = old })
	serve := func(body string) {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { _, _ = w.Write([]byte(body)) }))
		t.Cleanup(srv.Close)
		jarvisChromeURL = srv.URL
	}

	serve(`{"connected":true}`)
	if why, _ := jarvisChrome(context.Background()); why != "" {
		t.Fatalf("conectada: quería listo, dio %q", why)
	}
	serve(`{"connected":false}`)
	if why, fix := jarvisChrome(context.Background()); !strings.Contains(why, "extensión") || fix == "" {
		t.Fatalf("sin extensión: why=%q fix=%q", why, fix)
	}
	jarvisChromeURL = "http://127.0.0.1:1/api/chrome" // nadie escucha
	if why, fix := jarvisChrome(context.Background()); !strings.Contains(why, "no contesta") || !strings.Contains(fix, "jarvis-install") {
		t.Fatalf("sin API: why=%q fix=%q", why, fix)
	}
}

// Un modelo que no existe es un error, no una respuesta vacía.
func TestAskUnknownModel(t *testing.T) {
	if _, err := Ask(context.Background(), t.TempDir(), Request{Model: "gpt", Prompt: "hola"}); err == nil || !strings.Contains(err.Error(), "gpt") {
		t.Fatalf("quería un error que nombre el modelo, dio %v", err)
	}
	if st := InfoFor(context.Background(), t.TempDir(), "gpt"); st.Ready || !strings.Contains(st.Detail, "gpt") {
		t.Fatalf("InfoFor de uno que no existe: %+v", st)
	}
}
