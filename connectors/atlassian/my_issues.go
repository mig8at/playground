package atlassian

import (
	"context"
	"net/http"
	"os"
	"strings"
)

// MyRecentJQL: mis issues tocados en los últimos 30 días. Es el criterio de «lo mío» desde el 2026-12-12, cuando el
// board dejó de abrir sprints (el último, CORE Sprint 21, cerró el 2026-10-23) y todo lo que se listaba por sprint
// volvía vacío sin fallar. Lo usan el cierre (`make closeout`) y la vista del tablero.
const MyRecentJQL = "assignee = currentUser() AND updated >= -30d ORDER BY updated DESC"

// MyRecentMax: el tope de una página de /search/jql. Quien lo llena lo tiene que decir: lo que no se leyó no se
// cruza, y un listado incompleto no puede pasar por completo.
const MyRecentMax = 100

// MyRecentQuery es MyRecentJQL, o JIRA_CLOSEOUT_JQL si está puesta (para probar otra ventana).
func MyRecentQuery() string {
	if v := strings.TrimSpace(os.Getenv("JIRA_CLOSEOUT_JQL")); v != "" {
		return v
	}
	return MyRecentJQL
}

// MyIssuesByJQL corre una JQL y devuelve los issues con los mismos campos que el listado de un sprint
// (MySprintIssues): descripción, puntos, estado y tiempo. Solo lectura. truncated: se llenó la página.
// (POST /rest/api/3/search/jql)
func (c *Client) MyIssuesByJQL(ctx context.Context, jql string) (issues []SprintIssue, truncated bool, err error) {
	body := map[string]any{
		"jql":        jql,
		"maxResults": MyRecentMax,
		"fields": []string{"summary", "description", "created", "status", "timetracking",
			"customfield_10036", "customfield_10020"},
		"expand": "renderedFields",
	}
	var raw sprintIssuesResp
	if err := c.do(ctx, http.MethodPost, "/rest/api/3/search/jql", body, &raw); err != nil {
		return nil, false, err
	}
	return raw.sprintIssues(), len(raw.Issues) >= MyRecentMax, nil
}
