package main

import (
	"context"
	"encoding/json"
	"testing"

	"creditop/my-tools/connectors/atlassian"
	"creditop/my-tools/knowledge"
	"creditop/my-tools/lib/notice"
)

// El vigía avisa UNA vez por cada conjunto de páginas que cambiaron de texto y respaldan secciones: mirar cada 30
// minutos la misma página cambiada no repite el aviso; una página más, sí. Las cambiadas sin sección y las nuevas sólo
// se cuentan. Si Confluence no contesta, lo dice en vez de quedar «al día».
func TestConfluenceNoticesOncePerSetOfStalePages(t *testing.T) {
	t.Setenv("MY_TOOLS_NOTICES_DIR", t.TempDir())
	t.Setenv("HOME", t.TempDir())
	// «ninguno»: el aviso no sale a macOS, pero queda en la bandeja, que es lo que se cuenta.
	if err := notice.WriteSettings(notice.Settings{Apps: map[string]string{"knowledge": notice.LevelNone}}); err != nil {
		t.Fatal(err)
	}
	page := func(id string, v int, state string, sections ...string) knowledge.PageChange {
		return knowledge.PageChange{State: state, ModifiedPage: atlassian.ModifiedPage{ID: id, Title: "p" + id, Version: v},
			PreviousVersion: v - 1, Sections: sections}
	}
	report := knowledge.ConfluenceReport{Since: "2026-12-21", Pages: []knowledge.PageChange{
		page("1", 2, "changed", "t#a"), page("2", 5, "changed"), page("3", 1, "new"), page("4", 3, "same", "t#b"),
	}}
	f := &flow{}
	var answer string
	f.confluenceCheck = func(context.Context) (string, error) { return answer, nil }
	look := func(r knowledge.ConfluenceReport) {
		raw, _ := json.Marshal(r)
		answer = string(raw)
		f.lookAtConfluence()
	}
	notices := func() int {
		list, _ := notice.List("knowledge", 0)
		return len(list)
	}

	look(report)
	cf := f.look.Confluence
	if len(cf.Stale) != 1 || cf.Stale[0].ID != "1" || cf.Changed != 1 || cf.New != 1 {
		t.Fatalf("mirada = %+v; quería la 1 por releer, una cambiada sin sección y una nueva", cf)
	}
	if notices() != 1 {
		t.Fatalf("%d avisos; quería 1", notices())
	}
	look(report)
	if notices() != 1 {
		t.Errorf("la misma página cambiada avisó otra vez (%d avisos)", notices())
	}
	report.Pages = append(report.Pages, page("5", 9, "changed", "t#c"))
	look(report)
	if notices() != 2 {
		t.Errorf("una página más por releer tiene que avisar (%d avisos)", notices())
	}

	answer = "no es json"
	f.lookAtConfluence()
	if f.look.Confluence.Error == "" || len(f.look.Confluence.Stale) != 0 {
		t.Errorf("sin respuesta de Confluence tiene que decir el error: %+v", f.look.Confluence)
	}
	look(report) // vuelve la red con lo mismo: no se repite el aviso
	if notices() != 2 {
		t.Errorf("después de un corte, lo mismo avisó otra vez (%d avisos)", notices())
	}
}
