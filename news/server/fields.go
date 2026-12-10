package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
)

// Las áreas (Miguel, 2026-12-10: «modelos fuera de nuestro rubro, como genética o robótica, bien ordenaditos y
// clasificados, con sus papers, para saber rápido las opciones si un día queremos hacer algo»). Cada área dice dónde
// está hoy, qué se podría hacer y con qué (`options`), y sus papers; los modelos son favoritos con `field`. Lo escribe
// Claude, a mano, en news/fields.json (en git), desde la ficha de cada modelo y el resumen de cada paper.

type FieldOption struct {
	Goal   string   `json:"goal"` // «Si quisiéramos …»
	How    string   `json:"how"`
	Models []string `json:"models"`
}

type FieldPaper struct {
	ID         string   `json:"id"` // el de arXiv, el que usa Hugging Face en /papers/<id>
	Title      string   `json:"title"`
	Translated string   `json:"translated"` // el título en español
	Date       string   `json:"date"`
	What       string   `json:"what"`
	Why        string   `json:"why"`
	Models     []string `json:"models,omitempty"`
}

type Field struct {
	ID      string        `json:"id"`
	Name    string        `json:"name"`
	Icon    string        `json:"icon"`
	Summary string        `json:"summary"`
	Updated string        `json:"updated"`
	Options []FieldOption `json:"options"`
	Papers  []FieldPaper  `json:"papers"`
}

type Fields struct {
	Fields []Field `json:"fields"`
}

var (
	paperIDRe = regexp.MustCompile(`^\d{4}\.\d{4,5}$`)
	isoDateRe = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)
)

func (s *server) fieldsPath() string { return filepath.Join(s.root, "news", "fields.json") }

// loadFields lee el archivo y rechaza uno a medio escribir: un área sin nombre o sin resumen, una opción sin meta o sin
// cómo, un paper sin su id de arXiv, título, fecha o por qué, un modelo citado que no está en favorites.json, o un
// favorito con un `field` que no es ninguna área.
func loadFields(path string, favs []Favorite) (Fields, error) {
	var f Fields
	raw, err := os.ReadFile(path)
	if os.IsNotExist(err) {
		return Fields{Fields: []Field{}}, nil
	}
	if err != nil {
		return f, err
	}
	if err := json.Unmarshal(raw, &f); err != nil {
		return f, fmt.Errorf("fields.json: %w", err)
	}
	fav := map[string]bool{}
	for _, x := range favs {
		fav[x.ID] = true
	}
	ids := map[string]bool{}
	for i, a := range f.Fields {
		switch {
		case a.ID == "" || ids[a.ID]:
			return f, fmt.Errorf("fields.json: el área %d.ª necesita un id único", i+1)
		case a.Name == "" || a.Summary == "" || a.Icon == "":
			return f, fmt.Errorf("fields.json: a %s le falta el nombre, el ícono o dónde está hoy", a.ID)
		case !isoDateRe.MatchString(a.Updated):
			return f, fmt.Errorf("fields.json: %s necesita `updated` (AAAA-MM-DD)", a.ID)
		}
		ids[a.ID] = true
		for _, o := range a.Options {
			if o.Goal == "" || o.How == "" {
				return f, fmt.Errorf("fields.json: una opción de %s no dice la meta o cómo", a.ID)
			}
			for _, m := range o.Models {
				if !fav[m] {
					return f, fmt.Errorf("fields.json: %s cita %s, que no está en favorites.json", a.ID, m)
				}
			}
		}
		seen := map[string]bool{}
		for _, p := range a.Papers {
			switch {
			case !paperIDRe.MatchString(p.ID) || seen[p.ID]:
				return f, fmt.Errorf("fields.json: %s tiene un paper sin id de arXiv o repetido (%q)", a.ID, p.ID)
			case p.Title == "" || p.Translated == "" || p.What == "" || p.Why == "":
				return f, fmt.Errorf("fields.json: al paper %s de %s le falta el título, qué propone o por qué importa", p.ID, a.ID)
			case !isoDateRe.MatchString(p.Date):
				return f, fmt.Errorf("fields.json: el paper %s de %s necesita la fecha (AAAA-MM-DD)", p.ID, a.ID)
			}
			seen[p.ID] = true
			for _, m := range p.Models {
				if !fav[m] {
					return f, fmt.Errorf("fields.json: el paper %s cita %s, que no está en favorites.json", p.ID, m)
				}
			}
		}
	}
	for _, x := range favs {
		if x.Field != "" && !ids[x.Field] {
			return f, fmt.Errorf("favorites.json: %s es del área %q, que no está en fields.json", x.ID, x.Field)
		}
	}
	return f, nil
}

func (s *server) fieldsRoute(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/fields", func(w http.ResponseWriter, _ *http.Request) {
		favs, err := loadFavorites(s.favoritesPath())
		if err == nil {
			var f Fields
			if f, err = loadFields(s.fieldsPath(), favs); err == nil {
				writeJSON(w, 200, f)
				return
			}
		}
		writeJSON(w, 500, map[string]string{"error": err.Error()})
	})
}
