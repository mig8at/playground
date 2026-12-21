package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"

	dbsql "creditop/my-tools/connectors/sql"
	"creditop/my-tools/tablero/server/internal/layout"
	"creditop/my-tools/tablero/server/internal/livedata"
)

// La ruta de los datos vivos devuelve cifras de producción: sólo le contesta a la interfaz del tablero y a sí misma.
func TestLiveDataAnswersOnlyTheTableroUI(t *testing.T) {
	root := t.TempDir()
	l := layout.Layout{Data: filepath.Join(root, "data"), Tasks: filepath.Join(root, "tasks")}
	if err := os.MkdirAll(l.ArtifactsPath("demo"), 0o755); err != nil {
		t.Fatal(err)
	}
	spec := `{"queries": {"total": {"target": "prod", "sql": "SELECT 1 AS n"}}}`
	if err := os.WriteFile(filepath.Join(l.ArtifactsPath("demo"), "board.data.json"), []byte(spec), 0o644); err != nil {
		t.Fatal(err)
	}
	runs := 0
	store := &livedata.Store{Layout: l, Now: time.Now, Run: func(string, string) ([]dbsql.Row, []string, string, error) {
		runs++
		return []dbsql.Row{{"n": 1}}, []string{"n"}, "fake", nil
	}}
	mux := http.NewServeMux()
	registerLiveData(mux, store)
	url := "/api/live-data?task=demo&file=board.html"

	for _, c := range []struct {
		name, origin, site string
		code               int
		cors               string
	}{
		{"la interfaz del tablero", "http://localhost:5191", "same-site", 200, "http://localhost:5191"},
		{"el mismo server", "", "", 200, ""},
		{"otra página", "https://example.com", "cross-site", 403, ""},
		{"un iframe aislado", "null", "cross-site", 403, ""},
		{"un <img> de otra página, sin Origin", "", "cross-site", 403, ""},
	} {
		req := httptest.NewRequest("GET", url, nil)
		req.Host = "localhost:8787"
		if c.origin != "" {
			req.Header.Set("Origin", c.origin)
		}
		if c.site != "" {
			req.Header.Set("Sec-Fetch-Site", c.site)
		}
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != c.code || rec.Header().Get("access-control-allow-origin") != c.cors {
			t.Errorf("%s: %d %q, quería %d %q", c.name, rec.Code, rec.Header().Get("access-control-allow-origin"), c.code, c.cors)
		}
	}
	if runs != 1 {
		t.Errorf("las consultas corrieron %d veces; la primera pide medir, las demás leen lo guardado o se rechazan", runs)
	}
}
