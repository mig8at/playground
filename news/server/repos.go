package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

// Los repos (Miguel, 2026-12-10: «repos interesantes de trabajo con IA: validación de PRs, de producto, QA, el modus
// operandi de los repos nuevos con buenas prácticas; skills; un CLI para usar el motor de Blender… validalo y
// documentalo, aparte, para tenerlos a la vista y de pronto implementarlos en herramientas que ya tenemos o nuevas»).
// Lo escribe Claude, a mano, en news/repos.json (en git): cada repo validado contra la API de GitHub y su README, con la
// práctica que trae y dónde encajaría en my-tools.

type RepoCategory struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Icon    string `json:"icon"`
	Summary string `json:"summary"`
	Updated string `json:"updated"`
}

type RepoFit struct {
	Tool string `json:"tool"` // una herramienta de my-tools (repoTools) o `new`
	How  string `json:"how"`
}

type Repo struct {
	ID       string    `json:"id"` // dueño/repo en GitHub
	Category string    `json:"category"`
	What     string    `json:"what"`
	Practice string    `json:"practice"` // la idea que vale copiar aunque no se use el repo
	Why      string    `json:"why"`
	Fit      []RepoFit `json:"fit"`
	// lo medido en la API de GitHub el día que se validó (`checked`): no se renueva solo
	Stars    int    `json:"stars"`
	License  string `json:"license"`
	Pushed   string `json:"pushed"`
	Language string `json:"language"`
	Checked  string `json:"checked"`
	Try      string `json:"try"` // try · look · skip
	TryWhy   string `json:"tryWhy"`
}

type Repos struct {
	Categories []RepoCategory `json:"categories"`
	Repos      []Repo         `json:"repos"`
}

// Las herramientas de my-tools a las que se puede apuntar un repo; `new` es una herramienta que no existe todavía.
var repoTools = map[string]bool{"goldfish": true, "harness": true, "jarvis": true, "tablero": true, "knowledge": true,
	"sentinel": true, "cockpit": true, "skills": true, "news": true, "minutes": true, "pdf-studio": true, "point": true,
	"wally": true, "chat": true, "visor": true, "tempo": true, "new": true}

func (s *server) reposPath() string { return filepath.Join(s.root, "news", "repos.json") }

// loadRepos lee el archivo y rechaza uno a medio escribir: una categoría sin nombre o resumen, un repo sin «dueño/repo»,
// repetido, de una categoría que no existe, sin qué es, la práctica, por qué o qué se validó, con una fecha mal escrita,
// un `try` desconocido o un encaje con una herramienta que no existe.
func loadRepos(path string) (Repos, error) {
	var r Repos
	raw, err := os.ReadFile(path)
	if os.IsNotExist(err) {
		return Repos{Categories: []RepoCategory{}, Repos: []Repo{}}, nil
	}
	if err != nil {
		return r, err
	}
	if err := json.Unmarshal(raw, &r); err != nil {
		return r, fmt.Errorf("repos.json: %w", err)
	}
	cats := map[string]bool{}
	for i, c := range r.Categories {
		switch {
		case c.ID == "" || cats[c.ID]:
			return r, fmt.Errorf("repos.json: la categoría %d.ª necesita un id único", i+1)
		case c.Name == "" || c.Icon == "" || c.Summary == "":
			return r, fmt.Errorf("repos.json: a la categoría %s le falta el nombre, el ícono o el resumen", c.ID)
		case !isoDateRe.MatchString(c.Updated):
			return r, fmt.Errorf("repos.json: la categoría %s necesita `updated` (AAAA-MM-DD)", c.ID)
		}
		cats[c.ID] = true
	}
	seen := map[string]bool{}
	for i, x := range r.Repos {
		parts := strings.Split(x.ID, "/")
		switch {
		case len(parts) != 2 || parts[0] == "" || parts[1] == "":
			return r, fmt.Errorf("repos.json: el repo %d.º no tiene un id «dueño/repo» (%q)", i+1, x.ID)
		case seen[strings.ToLower(x.ID)]:
			return r, fmt.Errorf("repos.json: %s está dos veces", x.ID)
		case !cats[x.Category]:
			return r, fmt.Errorf("repos.json: %s es de la categoría %q, que no existe", x.ID, x.Category)
		case x.What == "" || x.Practice == "" || x.Why == "" || x.Checked == "":
			return r, fmt.Errorf("repos.json: a %s le falta qué es, la práctica, por qué o qué se validó", x.ID)
		case !isoDateRe.MatchString(x.Pushed):
			return r, fmt.Errorf("repos.json: %s necesita `pushed` (AAAA-MM-DD)", x.ID)
		case x.Try != "try" && x.Try != "look" && x.Try != "skip":
			return r, fmt.Errorf("repos.json: %s: try debe ser try, look o skip", x.ID)
		case x.TryWhy == "":
			return r, fmt.Errorf("repos.json: %s dice si probarlo pero no por qué (tryWhy)", x.ID)
		}
		for _, f := range x.Fit {
			if !repoTools[f.Tool] || f.How == "" {
				return r, fmt.Errorf("repos.json: %s encaja con %q, que no es una herramienta conocida, o no dice cómo", x.ID, f.Tool)
			}
		}
		seen[strings.ToLower(x.ID)] = true
	}
	return r, nil
}

func (s *server) reposRoute(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/repos", func(w http.ResponseWriter, _ *http.Request) {
		r, err := loadRepos(s.reposPath())
		if err != nil {
			writeJSON(w, 500, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, r)
	})
}
