package main

// `bin/jarvis project`: los proyectos (el trabajo con una herramienta) y sus sitios.

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"strings"
)

type projectInfo struct {
	ID    string   `json:"id"`
	Name  string   `json:"name"`
	URL   string   `json:"url"`
	Real  bool     `json:"real"`
	Hosts []string `json:"hosts"`
}

func projectCmd(args []string) error {
	if len(args) == 0 || args[0] == "list" {
		var list []projectInfo
		if err := call(http.MethodGet, "/api/projects", nil, &list); err != nil {
			return err
		}
		if len(args) > 1 && args[1] == "--json" {
			return json.NewEncoder(os.Stdout).Encode(list)
		}
		var flows []struct{ App string }
		_ = call(http.MethodGet, "/api/flows", nil, &flows)
		count := map[string]int{}
		for _, f := range flows {
			count[f.App]++
		}
		for _, p := range list {
			where := strings.Join(p.Hosts, ", ")
			if !p.Real {
				where = "práctica · " + p.URL
			}
			fmt.Printf("  %-14s %-24s %3d flujo(s)  %s\n", p.ID, p.Name, count[p.ID], where)
		}
		// Los sitios que todavía no son de ningún proyecto: sus flujos quedan en una carpeta con el nombre del host.
		known := map[string]bool{}
		for _, p := range list {
			known[p.ID] = true
		}
		var loose []string
		for app, n := range count {
			if !known[app] {
				loose = append(loose, fmt.Sprintf("%s (%d)", app, n))
			}
		}
		if len(loose) > 0 {
			fmt.Printf("  sin proyecto: %s · flows move <app>/<id> <proyecto> los pasa a uno\n", strings.Join(loose, ", "))
		}
		return nil
	}
	if args[0] == "site" {
		if len(args) < 3 {
			return fmt.Errorf("project site <id> <host|*.dominio>")
		}
		if err := call(http.MethodPost, "/api/projects/"+args[1]+"/sites", map[string]string{"host": args[2]}, nil); err != nil {
			return err
		}
		fmt.Printf("%s suma el sitio %s: lo que arranque ahí se guarda en el proyecto\n", args[1], args[2])
		return nil
	}
	if len(args) < 3 {
		return fmt.Errorf("project <id> '<nombre>' <url> · project list · project site <id> <host>")
	}
	if err := call(http.MethodPost, "/api/projects", map[string]string{"id": args[0], "name": args[1], "url": args[2]}, nil); err != nil {
		return err
	}
	fmt.Printf("proyecto «%s» (jarvis/flows/%s/): los flujos de %s quedan ahí; más sitios con project site %s <host>\n", args[1], args[0], args[2], args[0])
	return nil
}
