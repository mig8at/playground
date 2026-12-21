// Command live-data: los DATOS VIVOS de los HTML de los artifacts, por consola (internal/livedata). Lo llama
// `bin/pg live-data`.
//
//	live-data                                   qué HTML tienen datos vivos y cómo está cada uno
//	live-data -task <slug> -file <x>.html       lo guardado de uno, sin correr nada
//	live-data -task <slug> -file <x>.html -refresh   corre todas sus consultas ahora y lo guarda
//
// Corre las consultas con el mismo conector que el tablero: sólo lectura, y prod por Redash.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"creditop/my-tools/tablero/server/internal/layout"
	"creditop/my-tools/tablero/server/internal/livedata"
)

func main() {
	task := flag.String("task", "", "slug de la tarea")
	file := flag.String("file", "", "el HTML de sus artifacts")
	refresh := flag.Bool("refresh", false, "correr todas las consultas ahora")
	stale := flag.Bool("stale", false, "correr sólo las vencidas")
	asJSON := flag.Bool("json", false, "en JSON")
	flag.Parse()
	store := livedata.New(layout.Find())

	if *task == "" && *file == "" {
		os.Exit(list(store, *asJSON))
	}
	if !livedata.ValidFile(*task, *file) {
		fmt.Fprintln(os.Stderr, "✘ --task y --file tienen que ser una tarea y un HTML de sus artifacts (x.html)")
		os.Exit(2)
	}
	var snap livedata.Snapshot
	var err error
	switch {
	case *refresh:
		snap, err = store.Refresh(*task, *file, false)
	case *stale:
		snap, err = store.Refresh(*task, *file, true)
	default:
		snap, err = store.Read(*task, *file)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "✘", err)
		os.Exit(1)
	}
	if *asJSON {
		enc := json.NewEncoder(os.Stdout)
		enc.SetIndent("", "  ")
		_ = enc.Encode(snap)
	} else {
		show(snap)
	}
	for _, r := range snap.Queries {
		if r.Error != "" {
			os.Exit(1)
		}
	}
}

func show(snap livedata.Snapshot) {
	fmt.Println(snap.File)
	names := make([]string, 0, len(snap.Queries))
	for n := range snap.Queries {
		names = append(names, n)
	}
	sort.Strings(names)
	for _, n := range names {
		r := snap.Queries[n]
		state := "sin medir"
		if r.MeasuredAt != "" {
			at, _ := time.Parse(time.RFC3339, r.MeasuredAt)
			state = fmt.Sprintf("%d fila(s), medido %s (%s)", len(r.Rows), at.Local().Format("2006-01-02 15:04"), since(at))
		}
		if r.Stale {
			state += " · vencido"
		}
		if r.Truncated {
			state += fmt.Sprintf(" · cortado en %d filas", livedata.MaxRows)
		}
		fmt.Printf("  %-28s %-7s %s\n", n, r.Target, state)
		if r.Error != "" {
			fmt.Printf("  %-28s         ⚠ %s\n", "", r.Error)
		}
	}
}

func since(at time.Time) string {
	d := time.Since(at)
	switch {
	case d < time.Minute:
		return "recién"
	case d < time.Hour:
		return fmt.Sprintf("hace %d min", int(d.Minutes()))
	case d < 48*time.Hour:
		return fmt.Sprintf("hace %d h", int(d.Hours()))
	}
	return fmt.Sprintf("hace %d días", int(d.Hours()/24))
}

// list recorre los artifacts de todas las tareas buscando `*.data.json` con su HTML al lado.
func list(store *livedata.Store, asJSON bool) int {
	paths, _ := filepath.Glob(filepath.Join(store.Layout.Tasks, "*", layout.ArtifactsDir, "*.data.json"))
	sort.Strings(paths)
	var all []livedata.Snapshot
	code := 0
	for _, p := range paths {
		slug := filepath.Base(filepath.Dir(filepath.Dir(p)))
		html := strings.TrimSuffix(filepath.Base(p), ".data.json") + ".html"
		snap, err := store.Read(slug, html)
		if err != nil {
			fmt.Fprintf(os.Stderr, "✘ %s/%s: %v\n", slug, html, err)
			code = 1
			continue
		}
		all = append(all, snap)
	}
	if asJSON {
		if all == nil {
			all = []livedata.Snapshot{}
		}
		_ = json.NewEncoder(os.Stdout).Encode(all)
		return code
	}
	if len(all) == 0 {
		fmt.Println("Ningún HTML tiene datos vivos todavía (un `<nombre>.data.json` al lado de su HTML).")
	}
	for _, snap := range all {
		show(snap)
	}
	return code
}
