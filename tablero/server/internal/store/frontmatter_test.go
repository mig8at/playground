package store

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"creditop/my-tools/tablero/server/internal/layout"
)

// writeEffort reescribe el frontmatter cuando renumera un id repetido o cuando se vincula un issue de Jira. Hasta el
// 2026-12-14 rearmaba sólo sus claves y borraba las demás: el 2026-11-22 «Game» perdió `clase:` y `nivel:` al
// renumerarse. Las claves que no maneja tienen que quedar como estaban, en su lugar.
func TestWriteEffortKeepsUnknownKeys(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "data")
	lay := layout.At(dir)
	write := func(slug, fm string) {
		if err := os.MkdirAll(lay.Dir(slug), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(lay.TaskPath(slug), []byte(fm), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	write("vieja", "---\nid: 79\ntitle: \"vieja\"\nstage: work\ncreated: \"2026-09-11T08:00:00-05:00\"\n---\n\ncuerpo\n")
	write("nueva", `---
id: 79
title: "nueva"
clase: proyecto
nivel: miguel
stage: work
created: "2026-09-14T18:00:00-05:00"
knowledge: [lender-listing]
recorrido: [advisor, riel-4]
jira: []
jira_title: ""
correo: [vtex]
---

cuerpo de la nueva
`)

	s, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	got, _ := os.ReadFile(lay.TaskPath("nueva"))
	want := `---
id: 80
title: "nueva"
clase: proyecto
nivel: miguel
stage: work
created: "2026-09-14T18:00:00-05:00"
knowledge: [lender-listing]
recorrido: [advisor, riel-4]
jira: []
jira_title: ""
correo: [vtex]
---

cuerpo de la nueva
`
	if string(got) != want {
		t.Errorf("al renumerar cambió algo más que el id:\n%s\nesperado:\n%s", got, want)
	}

	// Vincular un issue también pasa por writeEffort: cambia `jira:` y nada más.
	if _, err := s.LinkTask("CORE-1", 80); err != nil {
		t.Fatal(err)
	}
	got, _ = os.ReadFile(lay.TaskPath("nueva"))
	if want2 := strings.Replace(want, "jira: []", "jira: [CORE-1]", 1); string(got) != want2 {
		t.Errorf("al vincular cambió algo más que `jira:`:\n%s", got)
	}
}

func TestMergeFrontmatter(t *testing.T) {
	managed := []frontmatterLine{{"id", "id: 2"}, {"title", `title: "t"`}, {"jarvis", "jarvis: [shopify]"}}
	cases := []struct{ name, previous, want string }{
		{"sin archivo: las manejadas en su orden", "", "id: 2\ntitle: \"t\"\njarvis: [shopify]"},
		{"reemplaza en su lugar, conserva lo ajeno y agrega lo que falta al final",
			"---\nid: 1\nnivel: miguel\ntitle: \"viejo\"\n---\ncuerpo",
			"id: 2\nnivel: miguel\ntitle: \"t\"\njarvis: [shopify]"},
		{"saca una manejada que ya no tiene valor",
			"---\nid: 1\ntitle: \"viejo\"\nchat: [duncan]\njarvis: [x]\n---\n",
			"id: 2\ntitle: \"t\"\njarvis: [shopify]"},
	}
	for _, c := range cases {
		if got := strings.Join(mergeFrontmatter(c.previous, managed), "\n"); got != c.want {
			t.Errorf("%s:\n%s\nesperado:\n%s", c.name, got, c.want)
		}
	}
}
