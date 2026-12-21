// Package desk guarda el ESCRITORIO del tablero: las tarjetas que se ven en el home cuando no hay ninguna tarea
// abierta, como las carpetas de un escritorio. Cada tarjeta es un proyecto o un frente; por ahora sólo tiene título
// y una nota corta, y la idea (Miguel, 2026-12-20) es que las arme y las mantenga Claude más que la mano.
//
// Viven en `data/desk.json` (layout.DeskPath), versionado: es un archivo que se puede leer y editar a mano o desde
// un agente sin pasar por el servidor.
package desk

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

// Card es una tarjeta del escritorio. Desde el 2026-12-21 una tarjeta es un GRUPO de tareas (Miguel: «más que tareas,
// agrupaciones»): `Tasks` son los slugs de las tareas del tablero que van juntas —las de e-commerce, por ejemplo—, y
// la tarjeta muestra sus artifacts como subcarpetas, sin moverlos de `tasks/<slug>/artifacts/`. Una tarea puede estar
// en varios grupos y el grupo no toca su frontmatter. `Task` es la forma vieja, de una sola tarea: cuenta como la
// primera del grupo.
type Card struct {
	ID    string   `json:"id"`
	Title string   `json:"title"`
	Note  string   `json:"note,omitempty"`
	Task  string   `json:"task,omitempty"`
	Tasks []string `json:"tasks,omitempty"`
	// Open es el archivo que se abre al entrar a la tarjeta (`frentes.json`); sin él, se ve la lista de archivos.
	Open    string `json:"open,omitempty"`
	Created string `json:"created"`
}

// File es un archivo de adentro de una tarjeta: viven en su carpeta (layout.DeskCardDir) y se listan al leer, no se
// anotan en el JSON, así que un archivo que Claude deja en la carpeta aparece solo.
type File struct {
	Name     string `json:"name"`
	Size     int64  `json:"size"`
	Modified string `json:"modified"`
}

// Files lista los archivos de una carpeta de tarjeta, por nombre. Sin carpeta, la tarjeta está vacía.
func Files(dir string) ([]File, error) {
	entries, err := os.ReadDir(dir)
	if errors.Is(err, os.ErrNotExist) {
		return []File{}, nil
	}
	if err != nil {
		return nil, err
	}
	files := []File{}
	for _, e := range entries {
		if e.IsDir() || strings.HasPrefix(e.Name(), ".") {
			continue
		}
		info, err := e.Info()
		if err != nil {
			continue
		}
		files = append(files, File{Name: e.Name(), Size: info.Size(), Modified: info.ModTime().Format(time.RFC3339)})
	}
	return files, nil
}

// TaskSlugs son las tareas del grupo, en el orden de la tarjeta y sin repetir: la de `Task` primero, si la hay.
func (c Card) TaskSlugs() []string {
	seen := map[string]bool{}
	out := []string{}
	for _, slug := range append([]string{c.Task}, c.Tasks...) {
		if slug = strings.TrimSpace(slug); slug != "" && !seen[slug] {
			seen[slug] = true
			out = append(out, slug)
		}
	}
	return out
}

// TaskInfo es lo que el grupo necesita saber de una tarea; lo pone quien llama, que es quien lee el tablero.
type TaskInfo struct {
	ID       int64  `json:"id"`
	Title    string `json:"title"`
	Stage    string `json:"stage,omitempty"`
	Kind     string `json:"kind,omitempty"` // tarea | proyecto
	Archived string `json:"archived,omitempty"`
}

// GroupTask es una tarea del grupo con sus artifacts, listados de su carpeta en este momento. `Missing` marca un slug
// de la tarjeta que ya no es una tarea (se renombró o se borró): se muestra igual, para que no desaparezca en silencio.
type GroupTask struct {
	Slug string `json:"slug"`
	TaskInfo
	Missing bool   `json:"missing,omitempty"`
	Files   []File `json:"files"`
}

// Group arma las tareas de una tarjeta: `lookup` dice qué es cada slug y `artifactsDir` dónde están sus artifacts.
func Group(c Card, lookup func(slug string) (TaskInfo, bool), artifactsDir func(slug string) string) []GroupTask {
	out := []GroupTask{}
	for _, slug := range c.TaskSlugs() {
		info, ok := lookup(slug)
		task := GroupTask{Slug: slug, TaskInfo: info, Missing: !ok, Files: []File{}}
		if ok {
			if files, err := Files(artifactsDir(slug)); err == nil {
				task.Files = files
			}
		}
		out = append(out, task)
	}
	return out
}

type file struct {
	Cards []Card `json:"cards"`
}

// Load lee las tarjetas. Un archivo que no existe es un escritorio vacío, no un error.
func Load(path string) ([]Card, error) {
	raw, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return []Card{}, nil
	}
	if err != nil {
		return nil, err
	}
	var f file
	if err := json.Unmarshal(raw, &f); err != nil {
		return nil, fmt.Errorf("%s no es un escritorio válido: %w", filepath.Base(path), err)
	}
	if f.Cards == nil {
		f.Cards = []Card{}
	}
	return f.Cards, nil
}

// Add suma una tarjeta al final y la devuelve con su id y su fecha.
func Add(path, title, note string, now time.Time) (Card, error) {
	title = strings.TrimSpace(title)
	if title == "" {
		return Card{}, errors.New("la tarjeta necesita un título")
	}
	cards, err := Load(path)
	if err != nil {
		return Card{}, err
	}
	card := Card{ID: uniqueID(cards, title), Title: title, Note: strings.TrimSpace(note), Created: now.Format("2006-01-02")}
	cards = append(cards, card)
	return card, save(path, cards)
}

// Remove saca una tarjeta por su id. Sale con error si no existe, para que un id mal escrito no pase en silencio.
func Remove(path, id string) error {
	cards, err := Load(path)
	if err != nil {
		return err
	}
	kept := cards[:0]
	for _, c := range cards {
		if c.ID != id {
			kept = append(kept, c)
		}
	}
	if len(kept) == len(cards) {
		return fmt.Errorf("no hay una tarjeta %q", id)
	}
	return save(path, kept)
}

// save escribe por un temporal y lo renombra: un corte a mitad no deja el archivo a medias.
func save(path string, cards []Card) error {
	raw, err := json.MarshalIndent(file{Cards: cards}, "", "  ")
	if err != nil {
		return err
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, append(raw, '\n'), 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

var notSlug = regexp.MustCompile(`[^a-z0-9]+`)

// uniqueID arma el id con el título (sin tildes ni espacios) y le suma un número si ya hay uno igual.
func uniqueID(cards []Card, title string) string {
	base := strings.ToLower(title)
	base = strings.NewReplacer("á", "a", "é", "e", "í", "i", "ó", "o", "ú", "u", "ü", "u", "ñ", "n").Replace(base)
	base = strings.Trim(notSlug.ReplaceAllString(base, "-"), "-")
	if base == "" {
		base = "card"
	}
	taken := map[string]bool{}
	for _, c := range cards {
		taken[c.ID] = true
	}
	id := base
	for n := 2; taken[id]; n++ {
		id = fmt.Sprintf("%s-%d", base, n)
	}
	return id
}
