// news/cli: News por consola, para Miguel y para un agente («¿qué salió esta semana en Hugging Face?»). Lee las
// semanas guardadas en news/.data/weeks directo del disco: no necesita el servidor arriba ni gasta el modelo de fondo
// (traer o reescribir una semana sigue siendo `make news ONCE=1 [WEEK=…]`). Lo corre bin/news.
package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"sort"
	"strings"
)

const help = `news — lo nuevo de Hugging Face cada semana, leído de lo guardado (news/.data/weeks); no levanta nada.

  bin/news weeks [--json]              las semanas guardadas: cuándo se trajeron, quién escribió y si falló algo
  bin/news week [AAAA-Www] [--json]    una semana (por defecto la última): lo más innovador y por qué, los modelos
                                       nuevos con lo que hacen, y los papers más votados en español
  bin/news week [AAAA-Www] --full      la semana entera como está guardada (~80 KB, con los 100 en tendencia)

Traer la de hoy o rellenar una vieja: make news ONCE=1 [WEEK=2026-W49] (usa el modelo de fondo).
`

// week: lo que se lee de una semana guardada (el formato es el de news/server, type Week).
type week struct {
	Key           string   `json:"key"`
	From          string   `json:"from"`
	To            string   `json:"to"`
	Fetched       string   `json:"fetched"`
	Models        []model  `json:"models"`
	Papers        []paper  `json:"papers"`
	PapersTotal   int      `json:"papersTotal"`
	Lead          string   `json:"lead,omitempty"`
	Why           string   `json:"why,omitempty"`
	WrittenBy     string   `json:"writtenBy,omitempty"`
	WriteError    string   `json:"writeError,omitempty"`
	FetchWarnings []string `json:"fetchWarnings,omitempty"`
	Late          bool     `json:"late,omitempty"`
}

type model struct {
	ID        string   `json:"id"`
	Task      string   `json:"task"`
	Created   string   `json:"created"`
	Likes     int      `json:"likes"`
	Rank      int      `json:"rank"`
	New       bool     `json:"new"`
	License   string   `json:"license,omitempty"`
	Params    int64    `json:"params,omitempty"`
	Languages []string `json:"languages,omitempty"`
	What      string   `json:"what,omitempty"`
	Novelty   string   `json:"novelty,omitempty"`
}

type paper struct {
	ID             string `json:"id"`
	Title          string `json:"title"`
	Upvotes        int    `json:"upvotes"`
	Day            string `json:"day"`
	GitHub         string `json:"github,omitempty"`
	Summary        string `json:"summary,omitempty"`
	SummarySpanish string `json:"summarySpanish,omitempty"`
}

// weekBrief: `week --json`, lo que un agente necesita: sin los modelos en tendencia que no son de la semana ni el
// resumen en inglés de un paper que ya está en español.
type weekBrief struct {
	Key           string   `json:"key"`
	From          string   `json:"from"`
	To            string   `json:"to"`
	Fetched       string   `json:"fetched"`
	Late          bool     `json:"late,omitempty"`
	WrittenBy     string   `json:"writtenBy,omitempty"`
	WriteError    string   `json:"writeError,omitempty"`
	FetchWarnings []string `json:"fetchWarnings,omitempty"`
	Lead          string   `json:"lead,omitempty"`
	Why           string   `json:"why,omitempty"`
	NewModels     []model  `json:"newModels"`
	Papers        []paper  `json:"papers"`
	PapersTotal   int      `json:"papersTotal"`
}

func main() { os.Exit(run(os.Args[1:])) }

func run(args []string) int {
	asJSON, full := slices.Contains(args, "--json"), slices.Contains(args, "--full")
	var pos []string
	for _, a := range args {
		if !strings.HasPrefix(a, "--") {
			pos = append(pos, a)
		} else if a != "--json" && a != "--full" && a != "--help" {
			fmt.Fprintf(os.Stderr, "news: no conozco %s\n\n%s", a, help)
			return 2
		}
	}
	if len(pos) == 0 || pos[0] == "help" || slices.Contains(args, "--help") {
		fmt.Print(help)
		return 0
	}
	dir := filepath.Join(root(), "news", ".data", "weeks")
	switch pos[0] {
	case "weeks":
		ws, err := loadAll(dir)
		if err != nil {
			return fail(err)
		}
		if asJSON {
			out := make([]weekBrief, 0, len(ws))
			for _, w := range ws {
				b := brief(w)
				b.NewModels, b.Papers, b.Lead, b.Why = nil, nil, "", ""
				out = append(out, b)
			}
			return printJSON(out)
		}
		for _, w := range ws {
			fmt.Println(weekLine(w))
		}
		return 0
	case "week":
		key := ""
		if len(pos) > 1 {
			key = pos[1]
		}
		w, raw, err := loadOne(dir, key)
		if err != nil {
			return fail(err)
		}
		if full {
			os.Stdout.Write(raw)
			fmt.Println()
			return 0
		}
		if asJSON {
			return printJSON(brief(w))
		}
		printWeek(w)
		return 0
	}
	fmt.Fprintf(os.Stderr, "news: no conozco «%s»\n\n%s", pos[0], help)
	return 2
}

func root() string {
	if r := os.Getenv("MY_TOOLS_ROOT"); r != "" {
		return r
	}
	wd, _ := os.Getwd()
	return wd
}

func fail(err error) int {
	fmt.Fprintln(os.Stderr, "news:", err)
	return 1
}

func printJSON(v any) int {
	enc := json.NewEncoder(os.Stdout)
	enc.SetIndent("", "  ")
	enc.SetEscapeHTML(false)
	if err := enc.Encode(v); err != nil {
		return fail(err)
	}
	return 0
}

// loadAll: las semanas guardadas, de la más nueva a la más vieja.
func loadAll(dir string) ([]week, error) {
	files, err := filepath.Glob(filepath.Join(dir, "*.json"))
	if err != nil {
		return nil, err
	}
	if len(files) == 0 {
		return nil, fmt.Errorf("no hay semanas guardadas en %s (make news ONCE=1 trae la de hoy)", dir)
	}
	sort.Sort(sort.Reverse(sort.StringSlice(files)))
	var ws []week
	for _, f := range files {
		w, _, err := readWeek(f)
		if err != nil {
			return nil, err
		}
		ws = append(ws, w)
	}
	return ws, nil
}

// loadOne: la semana pedida, o la última guardada si no se pide ninguna.
func loadOne(dir, key string) (week, []byte, error) {
	if key == "" {
		files, _ := filepath.Glob(filepath.Join(dir, "*.json"))
		if len(files) == 0 {
			return week{}, nil, fmt.Errorf("no hay semanas guardadas en %s (make news ONCE=1 trae la de hoy)", dir)
		}
		sort.Strings(files)
		return readWeek(files[len(files)-1])
	}
	f := filepath.Join(dir, key+".json")
	if _, err := os.Stat(f); err != nil {
		return week{}, nil, fmt.Errorf("no está guardada la semana %s (bin/news weeks lista las que hay; make news ONCE=1 WEEK=%s la rellena)", key, key)
	}
	return readWeek(f)
}

func readWeek(f string) (week, []byte, error) {
	raw, err := os.ReadFile(f)
	if err != nil {
		return week{}, nil, err
	}
	var w week
	if err := json.Unmarshal(raw, &w); err != nil {
		return week{}, nil, fmt.Errorf("%s: %w", filepath.Base(f), err)
	}
	return w, raw, nil
}

func brief(w week) weekBrief {
	b := weekBrief{Key: w.Key, From: w.From, To: w.To, Fetched: w.Fetched, Late: w.Late, WrittenBy: w.WrittenBy,
		WriteError: w.WriteError, FetchWarnings: w.FetchWarnings, Lead: w.Lead, Why: w.Why, PapersTotal: w.PapersTotal,
		NewModels: []model{}, Papers: []paper{}}
	for _, m := range w.Models {
		if m.New {
			b.NewModels = append(b.NewModels, m)
		}
	}
	for _, p := range w.Papers {
		if p.SummarySpanish != "" {
			p.Summary = ""
		}
		b.Papers = append(b.Papers, p)
	}
	return b
}

func weekLine(w week) string {
	news := 0
	for _, m := range w.Models {
		if m.New {
			news++
		}
	}
	line := fmt.Sprintf("%s  %s → %s  traída %s  %d nuevos · %d papers", w.Key, w.From, w.To, short(w.Fetched), news, len(w.Papers))
	if w.WrittenBy != "" {
		line += "  · escribió " + w.WrittenBy
	}
	if w.Late {
		line += "  · rellenada después"
	}
	if w.WriteError != "" {
		line += "  · ⚠ el modelo falló"
	}
	if len(w.FetchWarnings) > 0 {
		line += fmt.Sprintf("  · ⚠ %d lecturas fallaron", len(w.FetchWarnings))
	}
	return line
}

func printWeek(w week) {
	fmt.Println(weekLine(w))
	if w.WriteError != "" {
		fmt.Println("⚠ " + w.WriteError)
	}
	for _, x := range w.FetchWarnings {
		fmt.Println("⚠ " + x)
	}
	if w.Lead != "" {
		fmt.Printf("\nLo más innovador: %s\n  %s\n", w.Lead, w.Why)
	}
	b := brief(w)
	fmt.Printf("\nModelos nuevos en tendencia (%d):\n", len(b.NewModels))
	for _, m := range b.NewModels {
		facts := []string{m.Task}
		if m.Params > 0 {
			facts = append(facts, params(m.Params))
		}
		if m.License != "" {
			facts = append(facts, m.License)
		}
		fmt.Printf("  #%d %s (%s)\n", m.Rank, m.ID, strings.Join(facts, " · "))
		if m.What != "" {
			fmt.Printf("     %s\n", m.What)
		}
	}
	fmt.Printf("\nPapers más votados (%d de %d):\n", len(b.Papers), w.PapersTotal)
	for _, p := range b.Papers {
		fmt.Printf("  %3d ▲ %s (%s)\n", p.Upvotes, p.Title, p.ID)
		if p.SummarySpanish != "" {
			fmt.Printf("        %s\n", p.SummarySpanish)
		}
	}
}

func params(n int64) string {
	switch {
	case n >= 1e9:
		return fmt.Sprintf("%.1f B", float64(n)/1e9)
	case n >= 1e6:
		return fmt.Sprintf("%.0f M", float64(n)/1e6)
	}
	return fmt.Sprintf("%d", n)
}

// short: «2026-12-12T16:24:03-05:00» → «2026-12-12 16:24».
func short(t string) string {
	if len(t) >= 16 {
		return strings.Replace(t[:16], "T", " ", 1)
	}
	return t
}
