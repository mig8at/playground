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
	// EL ÁRBOL (Miguel, 2026-12-21: «una agrupación más limpia, alineada al negocio»). `Parent` es el id de la carpeta
	// madre: sin él, la tarjeta va en el escritorio; con él, adentro de su madre (Entidades › Finandina). Una tarea en
	// dos carpetas es un TAG, no una copia: la carpeta sólo la nombra.
	Parent string `json:"parent,omitempty"`
	// Knowledge son temas de `knowledge/` que la carpeta muestra como documentos (su `rules.md`), sin copiarlos.
	Knowledge []string `json:"knowledge,omitempty"`
	// Repo llena la carpeta sola: suma las tareas que tienen ramas en ese repo según la última medición
	// (`make task-branches`, `data/cache/ramas.json`). Es lo que usan los monolitos: sale del código, no de una etiqueta
	// que envejece.
	Repo string `json:"repo,omitempty"`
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
	// Title y Summary dicen de qué trata un documento sin abrirlo (Miguel, 2026-12-21): salen de su encabezado
	// (ver Describe). Vacíos en lo que no es Markdown ni HTML.
	Title   string `json:"title,omitempty"`
	Summary string `json:"summary,omitempty"`
	// Kind clasifica el documento (ver Kinds); sale de su encabezado.
	Kind string `json:"kind,omitempty"`
}

// Kinds son las clases de documento que acepta el encabezado; otra se ignora (no se inventa una por tipeo). Las
// cinco primeras son para MIRAR o mostrar y salen en el escritorio; `tool` (una herramienta de trabajo: arma una URL,
// le dicta a un mock, lista códigos de prueba) y `record` (lo que dio una corrida, o la copia de otra versión) se
// quedan en la tarea (Miguel, 2026-12-21).
var Kinds = []string{"prototype", "presentation", "guide", "report", "map", "tool", "record"}

func validKind(kind string) string {
	for _, k := range Kinds {
		if k == kind {
			return kind
		}
	}
	return ""
}

// describeLimit es cuánto se lee del principio de un documento para describirlo: el encabezado va arriba.
const describeLimit = 16 << 10

// summaryMax es el largo máximo de un resumen que se deduce del primer párrafo; el del encabezado se respeta entero.
const summaryMax = 240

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
		file := File{Name: e.Name(), Size: info.Size(), Modified: info.ModTime().Format(time.RFC3339)}
		if isDocument(file.Name) {
			if head, err := readHead(filepath.Join(dir, file.Name)); err == nil {
				file.Title, file.Summary, file.Kind = Describe(file.Name, head)
			}
		}
		files = append(files, file)
	}
	return files, nil
}

var (
	markdownName  = regexp.MustCompile(`(?i)\.(md|markdown)$`)
	htmlName      = regexp.MustCompile(`(?i)\.html?$`)
	htmlTitle     = regexp.MustCompile(`(?is)<title[^>]*>(.*?)</title>`)
	htmlComment   = regexp.MustCompile(`(?s)<!--(.*?)-->`)
	htmlMeta      = regexp.MustCompile(`(?is)<meta\s[^>]*name=["']description["'][^>]*>`)
	htmlContent   = regexp.MustCompile(`(?is)content=["']([^"']*)["']`)
	htmlTag       = regexp.MustCompile(`<[^>]+>`)
	inlineMarks   = regexp.MustCompile("`|\\*\\*|__")
	htmlParagraph = regexp.MustCompile(`(?is)<p[\s>].*?</p>`)
	spacePunct    = regexp.MustCompile(`\s+([.,;:!?)])`)
	mdLink        = regexp.MustCompile(`\[([^\]]*)\]\([^)]*\)`)
	listItem      = regexp.MustCompile(`^\s*([-*+]|\d+[.)])\s`)
)

func isDocument(name string) bool {
	return markdownName.MatchString(name) || htmlName.MatchString(name)
}

func readHead(path string) (string, error) {
	f, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer f.Close()
	buf := make([]byte, describeLimit)
	n, err := f.Read(buf)
	if err != nil && n == 0 {
		return "", err
	}
	return string(buf[:n]), nil
}

// Describe saca el título y el resumen de un documento, de lo primero que tiene.
//
// EL ENCABEZADO de un Markdown del tablero (el formato está en tablero/CLAUDE.md §«Avances y artifacts»):
//
//	---
//	title: Cómo se prueba la cascada de centrales con Mimic
//	summary: Guía para QA: qué contesta Mimic en local y qa, y cómo dictarle una persona.
//	date: 2026-12-18
//	---
//
// Sin encabezado (lo de antes, o lo que se pega en otro lado, como la descripción de un PR), el título es el primer
// `# ` y el resumen, el primer párrafo de prosa, recortado.
//
// Un HTML lleva el MISMO encabezado en un comentario, justo después de `<!DOCTYPE html>` (la plantilla es
// tools/ui/document-template.html); sin él, se describe con su <title>, su <meta name="description"> o su primer
// párrafo. `kind` (ver Kinds) lo clasifica, en los dos.
func Describe(name, head string) (title, summary, kind string) {
	head = strings.ReplaceAll(head, "\r\n", "\n")
	if htmlName.MatchString(name) {
		if m := htmlComment.FindStringSubmatch(head); m != nil {
			fields := headerFields(m[1])
			title, summary, kind = fields["title"], fields["summary"], validKind(fields["kind"])
		}
		if title != "" && summary != "" {
			return title, summary, kind
		}
		if m := htmlTitle.FindStringSubmatch(head); title == "" && m != nil {
			title = clean(htmlTag.ReplaceAllString(m[1], ""))
		}
		if meta := htmlMeta.FindString(head); summary == "" && meta != "" {
			if m := htmlContent.FindStringSubmatch(meta); m != nil {
				summary = clean(m[1])
			}
		}
		// Sin descripción, el primer párrafo de la página.
		if summary == "" {
			if p := htmlParagraph.FindString(head); p != "" {
				summary = shorten(spacePunct.ReplaceAllString(clean(htmlTag.ReplaceAllString(p, " ")), "$1"))
			}
		}
		return title, summary, kind
	}
	body := head
	if strings.HasPrefix(head, "---\n") {
		if end := strings.Index(head[4:], "\n---"); end >= 0 {
			fields := headerFields(head[4 : 4+end])
			title, summary, kind = fields["title"], fields["summary"], validKind(fields["kind"])
			body = head[4+end+4:]
		}
	}
	if title != "" && summary != "" {
		return title, summary, kind
	}
	fallbackTitle, fallbackSummary := firstHeadingAndParagraph(body)
	if title == "" {
		title = fallbackTitle
	}
	if summary == "" {
		summary = fallbackSummary
	}
	return title, summary, kind
}

// MarkdownHeader devuelve los campos del encabezado de un Markdown (el bloque `---` del principio) y si lo tiene.
// Lo usa el hook doc-header para frenar un .md nuevo de artifacts sin él.
func MarkdownHeader(text string) (map[string]string, bool) {
	text = strings.ReplaceAll(text, "\r\n", "\n")
	if !strings.HasPrefix(text, "---\n") {
		return nil, false
	}
	end := strings.Index(text[4:], "\n---")
	if end < 0 {
		return nil, false
	}
	return headerFields(text[4 : 4+end]), true
}

// ValidKind dice si `kind` es una de las clases que acepta el encabezado (Kinds).
func ValidKind(kind string) bool { return validKind(kind) != "" }

// headerFields lee las líneas `clave: valor` de un encabezado (sin comillas alrededor del valor).
func headerFields(text string) map[string]string {
	fields := map[string]string{}
	for _, line := range strings.Split(text, "\n") {
		key, value, ok := strings.Cut(line, ":")
		if !ok {
			continue
		}
		key = strings.TrimSpace(key)
		if _, seen := fields[key]; !seen {
			fields[key] = strings.Trim(strings.TrimSpace(value), `"'`)
		}
	}
	return fields
}

// firstHeadingAndParagraph lee el primer `# ` y el primer párrafo de prosa: no un subtítulo, una lista, una tabla,
// un bloque de código ni un comentario. Sin `# `, un primer párrafo de UNA línea corta es el título (la descripción
// de un PR empieza con su título) y el resumen es el párrafo que le sigue.
func firstHeadingAndParagraph(body string) (title, summary string) {
	var paragraphs [][]string
	var current []string
	flush := func() {
		if len(current) > 0 {
			paragraphs = append(paragraphs, current)
			current = nil
		}
	}
	inCode := false
	for _, line := range strings.Split(body, "\n") {
		if len(paragraphs) == 2 {
			break
		}
		trimmed := strings.TrimSpace(line)
		switch {
		case strings.HasPrefix(trimmed, "```"):
			inCode = !inCode
			flush()
		case inCode:
		case trimmed == "":
			flush()
		case strings.HasPrefix(trimmed, "#"):
			flush()
			if title == "" && len(paragraphs) == 0 && strings.HasPrefix(trimmed, "# ") {
				title = clean(strings.TrimPrefix(trimmed, "# "))
			}
		case strings.HasPrefix(trimmed, "|") || strings.HasPrefix(trimmed, "<") || listItem.MatchString(line):
			flush()
		default:
			current = append(current, strings.TrimPrefix(strings.TrimPrefix(trimmed, ">"), " "))
		}
	}
	flush()
	if title == "" && len(paragraphs) > 0 && len(paragraphs[0]) == 1 && len([]rune(paragraphs[0][0])) <= 140 {
		title = clean(paragraphs[0][0])
		paragraphs = paragraphs[1:]
	}
	if len(paragraphs) > 0 {
		summary = shorten(clean(strings.Join(paragraphs[0], " ")))
	}
	return title, summary
}

// shorten recorta un resumen deducido a summaryMax, en un espacio y con «…».
func shorten(summary string) string {
	runes := []rune(summary)
	if len(runes) <= summaryMax {
		return summary
	}
	cut := string(runes[:summaryMax])
	if i := strings.LastIndex(cut, " "); i > summaryMax/2 {
		cut = cut[:i]
	}
	return strings.TrimRight(cut, " ,;:.") + "…"
}

// clean deja el texto plano: sin enlaces ni marcas de énfasis, y con los espacios juntos.
func clean(text string) string {
	text = mdLink.ReplaceAllString(text, "$1")
	text = inlineMarks.ReplaceAllString(text, "")
	return strings.Join(strings.Fields(text), " ")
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
	Missing bool `json:"missing,omitempty"`
	// Via dice por qué está una tarea que la tarjeta no nombra: "branches", porque tiene ramas en su `Repo`.
	Via   string `json:"via,omitempty"`
	Files []File `json:"files"`
}

// Group arma las tareas de una tarjeta: las que nombra y, después, las que llegan por las ramas de su repo (`derived`;
// sin repetir, y sin las archivadas, que por las ramas no se buscan). `lookup` dice qué es cada slug y `artifactsDir`
// dónde están sus artifacts.
func Group(c Card, derived []string, lookup func(slug string) (TaskInfo, bool), artifactsDir func(slug string) string) []GroupTask {
	out := []GroupTask{}
	seen := map[string]bool{}
	add := func(slug, via string) {
		info, ok := lookup(slug)
		if via != "" && (!ok || info.Archived != "") {
			return
		}
		seen[slug] = true
		task := GroupTask{Slug: slug, TaskInfo: info, Missing: !ok, Via: via, Files: []File{}}
		if ok {
			if files, err := Files(artifactsDir(slug)); err == nil {
				task.Files = files
			}
		}
		out = append(out, task)
	}
	for _, slug := range c.TaskSlugs() {
		add(slug, "")
	}
	for _, slug := range derived {
		if slug = strings.TrimSpace(slug); slug != "" && !seen[slug] {
			add(slug, "branches")
		}
	}
	return out
}

// Topic es un tema de knowledge/ dentro de una carpeta: su nombre y el título de su `rules.md` (la primera línea
// `# …`). `Missing` marca un tema que no existe, para que un nombre mal escrito se vea en vez de desaparecer.
type Topic struct {
	Topic   string `json:"topic"`
	Title   string `json:"title,omitempty"`
	Missing bool   `json:"missing,omitempty"`
}

// TopicFile es el único archivo de un tema que se muestra en el escritorio.
const TopicFile = "rules.md"

// Topics lee los temas de knowledge de una tarjeta desde la carpeta `knowledgeDir`.
func Topics(c Card, knowledgeDir string) []Topic {
	out := []Topic{}
	for _, name := range c.Knowledge {
		name = strings.TrimSpace(name)
		if name == "" {
			continue
		}
		raw, err := os.ReadFile(filepath.Join(knowledgeDir, name, TopicFile))
		if err != nil {
			out = append(out, Topic{Topic: name, Missing: true})
			continue
		}
		topic := Topic{Topic: name}
		for _, line := range strings.SplitN(string(raw), "\n", 20) {
			if title, ok := strings.CutPrefix(strings.TrimSpace(line), "# "); ok {
				topic.Title = strings.TrimSpace(title)
				break
			}
		}
		out = append(out, topic)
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
