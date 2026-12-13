package main

// `bin/jarvis levels`: la escalera de cada proyecto (server/levels.go), por consola.

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"strings"
)

type levelRung struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	State string `json:"state"`
	Says  string `json:"says"`
	Cmd   string `json:"cmd"`
	At    string `json:"at"`
}

type levelTask struct {
	ID      string      `json:"id"`
	Name    string      `json:"name"`
	Level   string      `json:"level"`
	Broken  int         `json:"broken"`
	Rungs   []levelRung `json:"rungs"`
	Ceiling *struct {
		Level string `json:"level"`
		Why   string `json:"why"`
	} `json:"ceiling"`
}

type levelProject struct {
	App     string `json:"app"`
	Catalog bool   `json:"catalog"`
	Best    string `json:"best"`
	Ceiling *struct {
		Level string `json:"level"`
		Why   string `json:"why"`
	} `json:"ceiling"`
	Histogram map[string]int `json:"histogram"`
	Tasks     []levelTask    `json:"tasks"`
}

var rungNames = map[string]string{"0": "entendida", "1": "a mano con Claude", "2": "interfaz automatizada",
	"3a": "API con tu sesión", "3b": "API propia", "4": "CLI"}

// rungMark: ✓ logrado · ✗ falló la última vez · ○ falta que corra · · todavía no · — no se puede (el techo).
var rungMark = map[string]string{"ok": "✓", "failed": "✗", "pending": "○", "missing": "·", "blocked": "—"}

func levelsCmd(args []string) error {
	if len(args) > 0 && args[0] == "check" {
		if len(args) < 2 {
			return fmt.Errorf("uso: bin/jarvis levels check <proyecto>")
		}
		var out []struct {
			Task string `json:"task"`
			OK   bool   `json:"ok"`
			Says string `json:"says"`
		}
		if err := call(http.MethodPost, "/api/levels/"+args[1]+"/check", nil, &out); err != nil {
			return err
		}
		if len(out) == 0 {
			fmt.Printf("%s no tiene tareas con CLI en jarvis/levels/%s.json\n", args[1], args[1])
		}
		for _, c := range out {
			mark := "✓"
			if !c.OK {
				mark = "✗ " + firstLineOf(c.Says)
			}
			fmt.Printf("  %s  %s\n", c.Task, mark)
		}
		return nil
	}
	asJSON := false
	app := ""
	for _, a := range args {
		if a == "--json" {
			asJSON = true
		} else {
			app = a
		}
	}
	var list []levelProject
	if app != "" {
		var p levelProject
		if err := call(http.MethodGet, "/api/levels/"+app, nil, &p); err != nil {
			return err
		}
		list = []levelProject{p}
	} else if err := call(http.MethodGet, "/api/levels", nil, &list); err != nil {
		return err
	}
	if asJSON {
		return json.NewEncoder(os.Stdout).Encode(list)
	}
	for _, p := range list {
		if app == "" {
			best := "sin empezar"
			if p.Best != "" {
				best = p.Best + " · " + rungNames[p.Best]
			}
			extra := ""
			if !p.Catalog {
				extra = " (sin catálogo: cada flujo es una tarea)"
			}
			fmt.Printf("%-34s lo más alto: %-26s %d tarea(s)%s\n", p.App, best, len(p.Tasks), extra)
			continue
		}
		fmt.Printf("%s · lo más alto: %s · %d tarea(s)\n", p.App, orNone(p.Best), len(p.Tasks))
		if p.Ceiling != nil {
			fmt.Printf("  techo: %s · %s. %s\n", p.Ceiling.Level, rungNames[p.Ceiling.Level], p.Ceiling.Why)
		}
		fmt.Println("                                         0  1  2  3a 3b 4")
		for _, t := range p.Tasks {
			marks := make([]string, 0, len(t.Rungs))
			for _, r := range t.Rungs {
				marks = append(marks, fmt.Sprintf("%-2s", rungMark[r.State]))
			}
			lvl := "sin empezar"
			if t.Level != "" {
				lvl = t.Level + " · " + rungNames[t.Level]
			}
			if t.Broken > 0 {
				lvl += fmt.Sprintf(" (⚠ %d escalón(es) fallaron)", t.Broken)
			}
			name := t.Name
			if len([]rune(name)) > 38 {
				name = string([]rune(name)[:37]) + "…"
			}
			fmt.Printf("  %-38s %s  %s\n", name, strings.Join(marks, " "), lvl)
			// El próximo escalón: qué falta y con qué se prueba.
			for _, r := range t.Rungs {
				if r.State == "ok" || r.State == "blocked" {
					continue
				}
				fmt.Printf("      siguiente: %s · %s — %s", r.ID, rungNames[r.ID], r.Says)
				if r.Cmd != "" {
					fmt.Printf("\n                 %s", r.Cmd)
				}
				fmt.Println()
				break
			}
		}
		fmt.Println("  ✓ logrado · ✗ falló la última vez · ○ falta que corra · · todavía no · — no se puede (el techo)")
	}
	return nil
}

func orNone(s string) string {
	if s == "" {
		return "sin empezar"
	}
	return s + " · " + rungNames[s]
}

func firstLineOf(s string) string {
	line, _, _ := strings.Cut(s, "\n")
	return line
}
