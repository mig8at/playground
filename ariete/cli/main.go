// La consola de Ariete (`bin/ariete`): lo que usa Claude. Corre todo directo, sin pasar por el servidor: lo que hace lo
// deja en ariete/.runs (la campaña y la actividad) y la pantalla lo muestra en vivo si está abierta.
package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/signal"
	"strings"

	"creditop/my-tools/ariete/arena"
	"creditop/my-tools/ariete/lock"
	"creditop/my-tools/ariete/run"
)

const usage = `ariete — el banco de pruebas de seguridad de Creditop, sólo contra el laboratorio local sellado.

  bin/ariete status [--json]          el candado (las cinco condiciones) y la arena. Sale 0 si el candado está
                                      cerrado y 1 si no
  bin/ariete arena up [--production] [--set K=V …] [--fresh-db]
                                      levanta la ARENA: legacy-application de main en la red sin salida del
                                      sumidero, contra una copia de la base (creditop_ariete; la primera vez la
                                      copia, unos minutos). --set pisa una variable (deshacer una causa a mano)
  bin/ariete arena down [--drop]      la baja (--drop borra también la copia de la base)
  bin/ariete arena status [--json]    si la arena está arriba y sellada
  bin/ariete list [--family f] [--json]
                                      el catálogo: cada prueba con su regla y su fuente
  bin/ariete run --probe <id> | --family <f> | --all [--json]
                                      corre una campaña. Sale 0 si todo aguantó, 1 si algo se rompió, 3 si hubo
                                      pruebas sin decidir (y ninguna rota)
  bin/ariete show [<campaña>] [--json]   el reporte de una campaña (sin id, la última)
  bin/ariete history [--json]         las campañas anteriores

Las pruebas viven en ariete/probes/<familia>/<id>.yaml. La pantalla: la app Ariete de Cockpit (make ariete).
`

func main() {
	args := os.Args[1:]
	if len(args) == 0 {
		fmt.Print(usage)
		return
	}
	switch args[0] {
	case "help", "-h", "--help":
		fmt.Print(usage)
	case "status":
		os.Exit(status(args[1:]))
	case "arena":
		os.Exit(arenaCmd(args[1:]))
	case "list":
		os.Exit(list(args[1:]))
	case "run":
		os.Exit(runCmd(args[1:]))
	case "show":
		os.Exit(show(args[1:]))
	case "history":
		os.Exit(history(args[1:]))
	default:
		fmt.Fprintf(os.Stderr, "ariete: no conozco «%s» (bin/ariete help)\n", args[0])
		os.Exit(2)
	}
}

func status(args []string) int {
	asJSON := false
	for _, a := range args {
		switch a {
		case "--json":
			asJSON = true
		default:
			fmt.Fprintf(os.Stderr, "ariete status: no conozco «%s» (bin/ariete status [--json])\n", a)
			return 2
		}
	}
	root := rootDir()
	env := lock.DefaultEnv(root)
	s := lock.Evaluate(context.Background(), env)
	if asJSON {
		raw, _ := json.Marshal(s)
		fmt.Println(string(raw))
	} else {
		print(s)
		fmt.Println()
		printArena(arena.Evaluate(context.Background(), env, arena.DefaultPaths(root)))
	}
	if !s.Sealed {
		return 1
	}
	return 0
}

func print(s lock.State) {
	if s.Sealed {
		fmt.Println("  candado CERRADO: el laboratorio está sellado y se puede probar")
	} else {
		fmt.Println("  candado ABIERTO: Ariete no corre nada hasta que esto se arregle")
	}
	printChecks(s.Checks)
}

func printChecks(cs []lock.Check) {
	for _, c := range cs {
		mark := "✓"
		if !c.OK {
			mark = "✗"
		}
		fmt.Printf("    %s %-30s %s\n", mark, c.Name, c.Detail)
		if !c.OK && c.Fix != "" {
			fmt.Printf("      → %s\n", c.Fix)
		}
	}
}

func catalog() (run.Catalog, error) {
	return run.LoadCatalog(rootDir() + "/ariete/probes")
}

func list(args []string) int {
	family, asJSON := "", false
	for i := 0; i < len(args); i++ {
		switch {
		case args[i] == "--json":
			asJSON = true
		case args[i] == "--family" && i+1 < len(args):
			family = args[i+1]
			i++
		default:
			fmt.Fprintf(os.Stderr, "ariete list: no conozco «%s»\n", args[i])
			return 2
		}
	}
	cat, err := catalog()
	if err != nil {
		fmt.Fprintln(os.Stderr, "ariete:", err)
		return 1
	}
	var ps []run.Probe
	for _, p := range cat.Probes {
		if family == "" || p.Family == family {
			ps = append(ps, p)
		}
	}
	if asJSON {
		raw, _ := json.Marshal(map[string]any{"format": "ariete.catalog/v1", "probes": ps})
		fmt.Println(string(raw))
		return 0
	}
	fmt.Printf("\n  %d prueba(s) en ariete/probes:\n\n", len(ps))
	for _, p := range ps {
		fmt.Printf("  %-38s %s · %s · contra %s\n", p.ID, p.Family, p.Severity, map[string]string{"app": "la arena", "backend": "el backend local"}[p.Target])
		fmt.Printf("  %-38s %s\n", "", p.Rule)
		for _, s := range p.Source {
			fmt.Printf("  %-38s · %s\n", "", s)
		}
		fmt.Println()
	}
	return 0
}

func runCmd(args []string) int {
	var id, family string
	all, asJSON := false, false
	for i := 0; i < len(args); i++ {
		switch {
		case args[i] == "--all":
			all = true
		case args[i] == "--json":
			asJSON = true
		case args[i] == "--probe" && i+1 < len(args):
			id = args[i+1]
			i++
		case args[i] == "--family" && i+1 < len(args):
			family = args[i+1]
			i++
		default:
			fmt.Fprintf(os.Stderr, "ariete run: no conozco «%s» (--probe <id> | --family <f> | --all)\n", args[i])
			return 2
		}
	}
	if !all && id == "" && family == "" {
		fmt.Fprintln(os.Stderr, "ariete run: --probe <id>, --family <f> o --all")
		return 2
	}
	cat, err := catalog()
	if err != nil {
		fmt.Fprintln(os.Stderr, "ariete:", err)
		return 1
	}
	probes, err := cat.Select(id, family, all)
	if err != nil {
		fmt.Fprintln(os.Stderr, "ariete:", err)
		return 2
	}
	root := rootDir()
	env := lock.DefaultEnv(root)
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt)
	defer cancel()
	if st := lock.Evaluate(ctx, env); !st.Sealed {
		print(st)
		fmt.Fprintln(os.Stderr, "ariete: con el candado abierto no corro nada")
		return 1
	}
	selection := "--all"
	if id != "" {
		selection = "--probe " + id
	} else if family != "" {
		selection = "--family " + family
	}
	r := &run.Runner{Root: root, Env: env, Paths: arena.DefaultPaths(root), Catalog: cat}
	if !asJSON {
		r.Out = func(s string) { fmt.Println(s) }
	}
	c := r.Run(ctx, probes, selection)
	if asJSON {
		raw, _ := json.Marshal(c)
		fmt.Println(string(raw))
	} else {
		fmt.Printf("\n  %d rota(s) · %d aguanta(n) · %d sin decidir   (bin/ariete show %s)\n", c.Summary.Broken, c.Summary.Holds, c.Summary.Inconclusive, c.ID)
	}
	switch {
	case c.Summary.Broken > 0:
		return 1
	case c.Summary.Inconclusive > 0:
		return 3
	}
	return 0
}

func show(args []string) int {
	id, asJSON := "", false
	for _, a := range args {
		if a == "--json" {
			asJSON = true
		} else {
			id = a
		}
	}
	c, err := run.LoadCampaign(rootDir(), id)
	if err != nil {
		fmt.Fprintln(os.Stderr, "ariete:", err)
		return 1
	}
	if asJSON {
		raw, _ := json.Marshal(c)
		fmt.Println(string(raw))
		return 0
	}
	fmt.Printf("\n  campaña %s (%s)", c.ID, c.Selection)
	if c.ArenaRef != "" {
		fmt.Printf(" · arena: legacy-application de main %s en modo %s", c.ArenaRef, c.ArenaEnv)
	}
	if c.Backend != "" {
		fmt.Printf(" · %s", c.Backend)
	}
	fmt.Println()
	if c.Stopped != "" {
		fmt.Println("  ⚠ se frenó:", c.Stopped)
	}
	fmt.Println()
	for _, p := range c.Probes {
		icon := map[string]string{run.Holds: "✓ aguanta", run.Broken: "✗ ROTA", run.Inconclusive: "⚠ sin decidir"}[p.Verdict]
		if icon == "" {
			icon = "· " + p.Verdict
		}
		fmt.Printf("  %-14s %s  [%s · %s]\n", icon, p.Title, p.Family, p.Severity)
		fmt.Printf("  %-14s %s\n", "", p.Why)
		if p.Cleanup != "" && p.Cleanup != "ok" {
			fmt.Printf("  %-14s limpieza: %s\n", "", p.Cleanup)
		}
		fmt.Printf("  %-14s regla: %s\n", "", p.Rule)
		for _, s := range p.Source {
			fmt.Printf("  %-14s · %s\n", "", s)
		}
		fmt.Printf("  %-14s repetirla: %s\n\n", "", p.Repeat)
	}
	fmt.Printf("  %d rota(s) · %d aguanta(n) · %d sin decidir\n", c.Summary.Broken, c.Summary.Holds, c.Summary.Inconclusive)
	return 0
}

func history(args []string) int {
	asJSON := len(args) > 0 && args[0] == "--json"
	cs := run.ListCampaigns(rootDir())
	if asJSON {
		type row struct {
			ID        string      `json:"id"`
			Selection string      `json:"selection"`
			Done      bool        `json:"done"`
			Summary   run.Summary `json:"summary"`
		}
		var rows []row
		for _, c := range cs {
			rows = append(rows, row{c.ID, c.Selection, c.Done, c.Summary})
		}
		raw, _ := json.Marshal(rows)
		fmt.Println(string(raw))
		return 0
	}
	if len(cs) == 0 {
		fmt.Println("  todavía no corrió ninguna campaña")
		return 0
	}
	for _, c := range cs {
		state := ""
		if !c.Done {
			state = " (a medias)"
		}
		fmt.Printf("  %s  %-22s ✗ %d · ✓ %d · ⚠ %d%s\n", c.ID, strings.TrimSpace(c.Selection), c.Summary.Broken, c.Summary.Holds, c.Summary.Inconclusive, state)
	}
	return 0
}
