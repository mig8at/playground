package main

// bin/jarvis flows: los flujos guardados por su identidad (<app>/<id>), para verlos, borrarlos, renombrarlos y moverlos
// de proyecto. Una grabación igual ya no crea otro: actualiza éste.

import (
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"
)

type flowSummary struct {
	App, ID, Name string
	Steps, Params int
	Production    bool
}

type flowFull struct {
	Name    string    `json:"name"`
	Goal    string    `json:"meta"`
	Start   string    `json:"start"`
	Created time.Time `json:"created"`
	Updated time.Time `json:"updated"`
	// Production: cambia algo de verdad en producción (se marca a mano en su JSON).
	Production bool   `json:"production"`
	Run        string `json:"run"`
	LastRun    string `json:"lastRun"`
	Steps      []struct {
		Action, Target, Value, Instruction, Param string
		Secret                                    bool
	} `json:"steps"`
}

func flowsCmd(args []string) error {
	if len(args) == 0 || !strings.Contains(args[0], "/") && args[0] != "show" && args[0] != "rm" && args[0] != "rename" && args[0] != "move" {
		app := ""
		if len(args) > 0 {
			app = args[0]
		}
		return flowsList(app)
	}
	sub, rest := args[0], args[1:]
	if strings.Contains(sub, "/") { // flows <app>/<id> = show
		sub, rest = "show", args
	}
	if len(rest) == 0 || !strings.Contains(rest[0], "/") {
		return fmt.Errorf("flows %s <app>/<id> (bin/jarvis flows los lista)", sub)
	}
	app, id, _ := strings.Cut(rest[0], "/")
	p := "/api/flows/" + url.PathEscape(app) + "/" + url.PathEscape(id)
	switch sub {
	case "show":
		return flowShow(app, id, p)
	case "rm":
		if err := call(http.MethodDelete, p, nil, nil); err != nil {
			return err
		}
		fmt.Printf("borré el flujo %s/%s (jarvis/flows/%s/%s.json; sigue en git si estaba commiteado)\n", app, id, app, id)
	case "rename":
		if len(rest) < 2 || strings.TrimSpace(strings.Join(rest[1:], " ")) == "" {
			return fmt.Errorf("flows rename <app>/<id> 'nombre nuevo'")
		}
		name := strings.TrimSpace(strings.Join(rest[1:], " "))
		if err := call(http.MethodPut, p, map[string]any{"name": name}, nil); err != nil {
			return err
		}
		fmt.Printf("%s/%s se llama «%s» (el id no cambia: los lotes y las recetas lo siguen nombrando igual)\n", app, id, name)
	case "move":
		if len(rest) < 2 {
			return fmt.Errorf("flows move <app>/<id> <proyecto> (bin/jarvis project list los lista)")
		}
		var out struct{ App, ID string }
		if err := call(http.MethodPost, p+"/move", map[string]string{"project": rest[1]}, &out); err != nil {
			return err
		}
		fmt.Printf("%s/%s pasó al proyecto %s: ahora es %s/%s\n", app, id, rest[1], out.App, out.ID)
	default:
		return fmt.Errorf("flows: list · show · rm · rename · move")
	}
	return nil
}

func flowsList(app string) error {
	var list []flowSummary
	if err := call(http.MethodGet, "/api/flows", nil, &list); err != nil {
		return err
	}
	n := 0
	for _, f := range list {
		if app != "" && f.App != app {
			continue
		}
		prod := ""
		if f.Production {
			prod = " · ⚠ PRODUCCIÓN"
		}
		fmt.Printf("  %-48s %s · %d pasos · %d datos%s\n", f.App+"/"+f.ID, f.Name, f.Steps, f.Params, prod)
		n++
	}
	if n == 0 {
		fmt.Println("no hay flujos" + map[bool]string{true: " en " + app, false: ""}[app != ""])
		return nil
	}
	fmt.Println("\n  ver uno: bin/jarvis flows show <app>/<id> · borrar: flows rm <app>/<id> · renombrar: flows rename <app>/<id> 'nombre'")
	return nil
}

func flowShow(app, id, p string) error {
	var out struct{ Flow flowFull }
	if err := call(http.MethodGet, p, nil, &out); err != nil {
		return err
	}
	f := out.Flow
	fmt.Printf("%s/%s · %s\n", app, id, f.Name)
	if f.Production {
		fmt.Println("  ⚠ PRODUCCIÓN: cambia algo de verdad; lo irreversible se le pregunta a Miguel antes")
	}
	fmt.Printf("  entra por %s · creado %s", f.Start, f.Created.Format("2006-01-02 15:04"))
	if !f.Updated.IsZero() {
		fmt.Printf(" · actualizado %s", f.Updated.Format("2006-01-02 15:04"))
	}
	fmt.Printf("\n  grabado en la corrida %s", f.Run)
	if f.LastRun != "" {
		fmt.Printf(" · última repetición %s", f.LastRun)
	}
	fmt.Println()
	for i, s := range f.Steps {
		extra := ""
		if s.Param != "" {
			extra = fmt.Sprintf("  [dato «%s»: %q]", s.Param, s.Value)
		}
		fmt.Printf("  %2d. %s%s\n", i+1, s.Instruction, extra)
	}
	return nil
}
