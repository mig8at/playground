package main

// recent_view.go — qué muestra el tablero cuando el board de Jira no tiene un sprint en curso.
//
// El board no abre sprints desde el 2026-10-23 (CORE Sprint 21). La vista seguía abriendo en el último sprint
// cerrado y listaba mis issues de AHÍ: lo creado después no tenía sprint y no salía en ningún lado (el «menos se
// lee igual que no existe»). Sin sprint en curso, el «sprint» del tablero pasa a ser una ventana: mis issues
// tocados en los últimos 30 días, con atlassian.MyRecentQuery, la misma consulta que cruza `make closeout`.

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"creditop/my-tools/connectors/atlassian"
)

// recentViewName: lo que el encabezado y el selector muestran en lugar del nombre de un sprint.
const recentViewName = "Últimos 30 días"

// recentView es el «sprint» sintético de la ventana. ID 0: /api/sprint sin `id` (o con 0) la vuelve a pedir, y
// /api/entries con sprint=0 no filtra por sprint. Sin fechas: el tablero no le pinta banda ni días restantes.
// state «active» porque es la vista en curso: la carga de la vista ancha la toma de la respuesta principal y no la
// vuelve a pedir.
func recentView() atlassian.Sprint {
	return atlassian.Sprint{ID: 0, Name: recentViewName, State: "active"}
}

// isCurrent: el sprint está activo o su ventana contiene hoy (lo mismo que las reglas 1 y 2 de DefaultSprint). Si
// DefaultSprint cayó a «el último cerrado» o «lo que quede», no hay sprint en curso.
func isCurrent(sp atlassian.Sprint) bool {
	if sp.State == "active" {
		return true
	}
	today := time.Now().Format("2006-01-02")
	return len(sp.StartDate) >= 10 && len(sp.EndDate) >= 10 && sp.StartDate[:10] <= today && today <= sp.EndDate[:10]
}

func anyCurrent(sps []atlassian.Sprint) bool {
	for _, sp := range sps {
		if isCurrent(sp) {
			return true
		}
	}
	return false
}

// writeRecentView contesta /api/sprint con la ventana. No guarda el snapshot de sprint ni de tareas: el snapshot
// (`make sprint`) es por sprint de Jira, y una tarea guardada con sprint 0 pisaría el sprint real en el que estuvo.
func (a *app) writeRecentView(w http.ResponseWriter, r *http.Request, board int) {
	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	sp := recentView()
	iss, truncated, err := a.jira.MyIssuesByJQL(ctx, atlassian.MyRecentQuery())
	if err != nil {
		json.NewEncoder(w).Encode(map[string]any{"error": err.Error(), "sprint": sp})
		return
	}
	out := map[string]any{"sprint": sp, "issues": iss, "board": board, "site": strings.TrimRight(a.jiraSite, "/"),
		"jql": atlassian.MyRecentQuery()}
	if truncated { // un listado incompleto no puede pasar por completo
		out["warning"] = "Jira devolvió el tope de issues: puede faltar alguno"
	}
	json.NewEncoder(w).Encode(out)
}
