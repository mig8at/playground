package main

// LOS TEMAS DE KNOWLEDGE para la interfaz: `GET /api/topics` (id, título y cuántas fuentes suyas cambiaron en main),
// que usa el formulario de un agente. Vivía en groups.go, que se sacó el 2026-11-17 con los grupos de agentes.

import (
	"context"
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

// pendingTopics: de los temas pedidos (ids), los que tienen fuentes que cambiaron en main desde su revisión (lo mismo
// que knowledge-check). Todas las fuentes contra main de una vez, con blobsAtMain: un `git cat-file` por repo, no un
// `git rev-parse` por fuente (2026-12-12: con 1.750 fuentes, uno por fuente tardaba 24-80 s; así, menos de 1 s).
// Una fuente cuyo repo no está en tools/repos.json no cuenta como cambiada, como antes.
func (a *app) pendingTopics(ctx context.Context, ids []string) map[string][]source {
	byTopic := map[string][]source{}
	var all []source
	for _, id := range ids {
		sources, err := a.topicSources(id)
		if err != nil {
			continue
		}
		byTopic[id] = sources
		all = append(all, sources...)
	}
	known := map[string]bool{}
	for _, s := range all {
		if _, seen := known[s.Repo]; !seen {
			_, _, err := a.repoDir(s.Repo)
			known[s.Repo] = err == nil
		}
	}
	blobs := a.blobsAtMain(ctx, all)
	out := map[string][]source{}
	for id, sources := range byTopic {
		for _, s := range sources {
			if known[s.Repo] && blobs[s.Repo+":"+s.Path] != s.Blob {
				out[id] = append(out[id], s)
			}
		}
	}
	return out
}

// listTopics: los temas de knowledge con su título, para elegir qué revisar al armar un grupo; y cuáles tienen fuentes
// cambiadas en main.
func (a *app) listTopics(w http.ResponseWriter, r *http.Request) {
	dirs, err := os.ReadDir(filepath.Join(a.root, "knowledge"))
	if err != nil {
		writeErr(w, 500, err)
		return
	}
	// ?q=palabra: sólo los temas cuyo id o título la contienen. Se filtra ANTES de mirar las fuentes contra main, así
	// que `bin/wally topics kyc` resuelve las fuentes de 2 temas y no las de todos.
	q := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("q")))
	type topic struct {
		ID      string `json:"id"`
		Title   string `json:"title"`
		Changed int    `json:"changed"`
	}
	var out []topic
	var ids []string
	for _, d := range dirs {
		if !d.IsDir() || !topicID.MatchString(d.Name()) {
			continue
		}
		raw, err := os.ReadFile(filepath.Join(a.root, "knowledge", d.Name(), "rules.md"))
		if err != nil {
			continue
		}
		title := d.Name()
		if line := strings.SplitN(string(raw), "\n", 2)[0]; strings.HasPrefix(line, "# ") {
			title = strings.TrimPrefix(line, "# ")
		}
		if q != "" && !strings.Contains(d.Name(), q) && !strings.Contains(strings.ToLower(title), q) {
			continue
		}
		out = append(out, topic{ID: d.Name(), Title: title})
		ids = append(ids, d.Name())
	}
	pending := a.pendingTopics(r.Context(), ids)
	for i := range out {
		out[i].Changed = len(pending[out[i].ID])
	}
	writeJSON(w, 200, map[string]any{"topics": out})
}
