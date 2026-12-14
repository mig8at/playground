package main

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestNotesLifecycle(t *testing.T) {
	n := &notes{dir: filepath.Join(t.TempDir(), "notes")}
	if l, err := n.list(); err != nil || len(l) != 0 {
		t.Fatalf("sin carpeta: %v %v", l, err)
	}
	nt, err := n.create("ideas", "uno")
	if err != nil || nt.Name != "ideas.md" {
		t.Fatalf("create: %+v %v", nt, err)
	}
	if _, err := n.create("ideas.md", ""); !errors.Is(err, errNoteExists) {
		t.Fatalf("crear dos veces: %v", err)
	}
	got, err := n.read("ideas")
	if err != nil || got.Content != "uno" || got.Version != nt.Version {
		t.Fatalf("read: %+v %v", got, err)
	}
	// Guardar con la versión leída anda; con una vieja, después de que otro escribió, se niega y no pisa.
	time.Sleep(5 * time.Millisecond)
	saved, err := n.write("ideas.md", "dos", got.Version)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := n.write("ideas.md", "tres", got.Version); !errors.Is(err, errNoteConflict) {
		t.Fatalf("versión vieja: %v", err)
	}
	if again, _ := n.read("ideas.md"); again.Content != "dos" || again.Version != saved.Version {
		t.Fatalf("se pisó: %+v", again)
	}
	if _, err := n.rename("ideas.md", "plan.txt"); err != nil {
		t.Fatal(err)
	}
	if err := n.remove("plan.txt"); err != nil {
		t.Fatal(err)
	}
	if l, _ := n.list(); len(l) != 0 {
		t.Fatalf("la papelera no se lista: %+v", l)
	}
	if trash, _ := os.ReadDir(filepath.Join(n.dir, ".trash")); len(trash) != 1 {
		t.Fatalf("la papelera: %v", trash)
	}
}

func TestNoteNames(t *testing.T) {
	for _, bad := range []string{"", "../x", "a/b", ".oculto", "a\\b", strings.Repeat("x", 200)} {
		if _, err := noteName(bad); err == nil {
			t.Errorf("%q debería ser inválido", bad)
		}
	}
	for in, want := range map[string]string{"comandos": "comandos.md", "deploy.sh": "deploy.sh", "Notas de qa (2)": "Notas de qa (2).md", "año": "año.md"} {
		if got, err := noteName(in); err != nil || got != want {
			t.Errorf("%q → %q %v, quería %q", in, got, err, want)
		}
	}
}

// La API: escribir pide X-Repos (también PUT) y un PUT con versión vieja da 409 con la de ahora.
func TestNotesAPI(t *testing.T) {
	s := &server{notes: &notes{dir: t.TempDir()}, terms: newTerms()}
	h := s.routes()
	do := func(method, path, body string, header bool) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, "http://localhost"+path, strings.NewReader(body))
		if header {
			req.Header.Set("X-Repos", "1")
		}
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec
	}
	if rec := do("POST", "/api/notes", `{"name":"a"}`, false); rec.Code != http.StatusForbidden {
		t.Fatalf("sin X-Repos: %d", rec.Code)
	}
	if rec := do("POST", "/api/notes", `{"name":"a","content":"hola"}`, true); rec.Code != 200 {
		t.Fatalf("crear: %d %s", rec.Code, rec.Body)
	}
	if rec := do("PUT", "/api/notes/a.md", `{"content":"x"}`, false); rec.Code != http.StatusForbidden {
		t.Fatalf("PUT sin X-Repos: %d", rec.Code)
	}
	if rec := do("PUT", "/api/notes/a.md", `{"content":"x","version":"1"}`, true); rec.Code != http.StatusConflict || !strings.Contains(rec.Body.String(), `"conflict":true`) {
		t.Fatalf("versión vieja: %d %s", rec.Code, rec.Body)
	}
	if rec := do("GET", "/api/notes/a.md", "", false); rec.Code != 200 || !strings.Contains(rec.Body.String(), `"content":"hola"`) {
		t.Fatalf("leer: %d %s", rec.Code, rec.Body)
	}
	if rec := do("GET", "/api/notes/nada.md", "", false); rec.Code != 404 {
		t.Fatalf("no existe: %d", rec.Code)
	}
	if rec := do("DELETE", "/api/notes/a.md", "", true); rec.Code != http.StatusNoContent {
		t.Fatalf("borrar: %d", rec.Code)
	}
}

func TestNotesCLI(t *testing.T) {
	t.Setenv("REPOS_NOTES_DIR", t.TempDir())
	f := filepath.Join(t.TempDir(), "in.txt")
	os.WriteFile(f, []byte("git status\n"), 0o644)
	if _, err := runCLI("notes", []string{"write", "cmds", "--file", f}, false); err != nil {
		t.Fatal(err)
	}
	out, err := runCLI("notes", []string{"show", "cmds"}, false)
	if err != nil || out.text != "git status\n" {
		t.Fatalf("show: %q %v", out.text, err)
	}
	if _, err := runCLI("notes", []string{"show", "nada"}, false); err == nil || err.(*cliError).code != 3 {
		t.Fatalf("no existe: %v", err)
	}
	out, _ = runCLI("notes", nil, false)
	if !strings.Contains(out.text, "cmds.md") {
		t.Fatalf("list: %q", out.text)
	}
}
