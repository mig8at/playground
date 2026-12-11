package main

import (
	"os"
	"path/filepath"
	"testing"

	"creditop/my-tools/connectors/atlassian"
)

func TestJiraKeyIn(t *testing.T) {
	for in, want := range map[string]string{
		"feat/CORE-654-device-swap-routes-prod": "CORE-654",
		"feat/core-801-app-publica-produccion":  "CORE-801",
		"fix(ecommerce): la siembra (CORE-689)": "CORE-689",
		"fix/branch-payment-registration-lab":   "",
		"feat/utf-8-encoding":                   "",
		"feat/score-12":                         "", // «score» no es el proyecto CORE
		"QC-12 algo":                            "QC-12",
	} {
		if got := jiraKeyIn(in); got != want {
			t.Errorf("jiraKeyIn(%q) = %q, se esperaba %q", in, got, want)
		}
	}
}

func TestApplyTickets(t *testing.T) {
	dir := t.TempDir()
	write := func(slug, front string) {
		os.MkdirAll(filepath.Join(dir, slug), 0o755)
		os.WriteFile(filepath.Join(dir, slug, "task.md"), []byte("---\n"+front+"---\n\n## Pendientes\n"), 0o644)
	}
	write("recaudo", "id: 151\ntitle: \"Habilitar el botón de recaudo\"\njira: []\nramas: legacy-backend:branch-payment-registration, frontend-monorepo:branch-payment\n")
	write("con-jira", "id: 7\ntitle: Cambio de equipo\njira: [CORE-654]\nramas: \"device-swap, imei\"\n")
	write("vieja", "id: 3\ntitle: Vieja\narchived: \"2026-11-01\"\nramas: payment\n")
	write("sin-ramas", "id: 4\ntitle: Sin ramas\njira: [CORE-1]\n")
	tasks := loadTasks(dir)
	if len(tasks) != 2 {
		t.Fatalf("se esperaban 2 tareas con ramas y sin archivar, hay %d", len(tasks))
	}

	repos := []Repo{
		{Name: "legacy-backend", Branches: []Branch{
			{Name: "feature/branch-payment-registration"},          // sólo tarea
			{Name: "feat/CORE-900-otra"},                           // clave en el nombre
			{Name: "fix/swap", PR: &PR{Title: "fix: x (CORE-77)"}}, // clave en el PR
			{Name: "feat/imei-check"},                              // tarea con jira
			{Name: "feat/nada"},
		}},
		{Name: "frontend-monorepo", Branches: []Branch{{Name: "feature/branch-payment-registration-lab"}}},
		{Name: "legacy-application", Branches: []Branch{{Name: "feature/branch-payment-registration"}}}, // otro repo: no
	}
	issues := map[string]atlassian.Issue{"CORE-654": {Key: "CORE-654", Summary: "Cambio de equipo", Status: "En curso"}}
	applyTickets(repos, tasks, "https://x.atlassian.net", func(k string) (atlassian.Issue, bool) { it, ok := issues[k]; return it, ok })

	b := repos[0].Branches
	if b[0].Jira != nil || b[0].Task == nil || b[0].Task.Slug != "recaudo" || b[0].Task.ID != 151 || b[0].Task.Title != "Habilitar el botón de recaudo" {
		t.Errorf("rama con sólo tarea: jira=%+v task=%+v", b[0].Jira, b[0].Task)
	}
	if b[1].Jira == nil || b[1].Jira.Key != "CORE-900" || b[1].Jira.From != "name" || b[1].Jira.URL != "https://x.atlassian.net/browse/CORE-900" {
		t.Errorf("clave en el nombre: %+v", b[1].Jira)
	}
	if b[2].Jira == nil || b[2].Jira.Key != "CORE-77" || b[2].Jira.From != "pr" {
		t.Errorf("clave en el PR: %+v", b[2].Jira)
	}
	if b[3].Jira == nil || b[3].Jira.Key != "CORE-654" || b[3].Jira.From != "task" || b[3].Jira.Status != "En curso" || b[3].Task == nil {
		t.Errorf("clave de la tarea: %+v %+v", b[3].Jira, b[3].Task)
	}
	if b[4].Jira != nil || b[4].Task != nil {
		t.Errorf("rama sin nada: %+v %+v", b[4].Jira, b[4].Task)
	}
	if repos[1].Branches[0].Task == nil || repos[1].Branches[0].Task.Slug != "recaudo" {
		t.Errorf("el patrón frontend-monorepo:branch-payment no la tomó: %+v", repos[1].Branches[0].Task)
	}
	if repos[2].Branches[0].Task != nil {
		t.Errorf("un patrón con repo no debe tomar otro repo: %+v", repos[2].Branches[0].Task)
	}
}

func TestTaskDoc(t *testing.T) {
	dir := t.TempDir()
	os.MkdirAll(filepath.Join(dir, "recaudo"), 0o755)
	os.WriteFile(filepath.Join(dir, "recaudo", "task.md"), []byte("---\nid: 151\ntitle: \"Recaudo\"\nramas: x-y-z\n---\n\n## Pendientes\n\n- [ ] algo\n"), 0o644)
	d, err := taskDoc(dir, "recaudo")
	if err != nil || d.ID != 151 || d.Title != "Recaudo" || d.Body != "## Pendientes\n\n- [ ] algo" {
		t.Fatalf("taskDoc = %+v, %v", d, err)
	}
	for _, bad := range []string{"../etc", "Recaudo", "", "a/b"} {
		if _, err := taskDoc(dir, bad); err == nil {
			t.Errorf("taskDoc(%q) debía negarse", bad)
		}
	}
}
