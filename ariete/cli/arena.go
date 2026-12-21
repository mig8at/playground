package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"time"

	"creditop/my-tools/ariete/arena"
	"creditop/my-tools/ariete/lock"
	"creditop/my-tools/ariete/run"
)

// arenaCmd: bin/ariete arena up|down|status. `up` deja una línea por paso en la actividad de la pantalla.
func arenaCmd(args []string) int {
	if len(args) == 0 {
		fmt.Fprintln(os.Stderr, "ariete arena: up [--production] [--set K=V …] [--fresh-db] · down [--drop] · status [--json]")
		return 2
	}
	root := rootDir()
	env := lock.DefaultEnv(root)
	paths := arena.DefaultPaths(root)
	ctx := context.Background()
	switch args[0] {
	case "status":
		asJSON := len(args) > 1 && args[1] == "--json"
		st := arena.Evaluate(ctx, env, paths)
		if asJSON {
			raw, _ := json.Marshal(st)
			fmt.Println(string(raw))
		} else {
			printArena(st)
		}
		if !st.Sealed {
			return 1
		}
		return 0
	case "up":
		o := arena.Options{Set: map[string]string{}}
		for i := 1; i < len(args); i++ {
			switch a := args[i]; {
			case a == "--production":
				o.AppEnv = "production"
			case a == "--fresh-db":
				o.FreshDB = true
			case a == "--set" && i+1 < len(args):
				k, v, ok := strings.Cut(args[i+1], "=")
				if !ok || k == "" {
					fmt.Fprintf(os.Stderr, "ariete arena up: --set pide K=V, no «%s»\n", args[i+1])
					return 2
				}
				o.Set[k] = v
				i++
			default:
				fmt.Fprintf(os.Stderr, "ariete arena up: no conozco «%s»\n", a)
				return 2
			}
		}
		if st := lock.Evaluate(ctx, env); !st.Sealed {
			print(st)
			fmt.Fprintln(os.Stderr, "ariete: con el candado abierto no levanto la arena")
			return 1
		}
		feed := run.NewActivity(root)
		o.Say = func(s string) {
			fmt.Println("  ·", s)
			feed.Note("info", "arena: "+s)
		}
		if len(o.Set) > 0 {
			keys := make([]string, 0, len(o.Set))
			for k := range o.Set {
				keys = append(keys, k)
			}
			o.Say("con variables puestas a mano: " + strings.Join(keys, ", "))
		}
		start := time.Now()
		if err := arena.Up(ctx, env, paths, o); err != nil {
			fmt.Fprintln(os.Stderr, "ariete arena up:", err)
			feed.Note("bad", "arena: no levantó: "+err.Error())
			return 1
		}
		st := arena.Evaluate(ctx, env, paths)
		printArena(st)
		fmt.Printf("  (%s)\n", time.Since(start).Round(time.Second))
		if !st.Sealed {
			return 1
		}
		return 0
	case "down":
		drop := len(args) > 1 && args[1] == "--drop"
		for _, s := range arena.Down(ctx, env, drop) {
			fmt.Println("  ·", s)
		}
		run.NewActivity(root).Note("info", "arena: abajo")
		return 0
	}
	fmt.Fprintf(os.Stderr, "ariete arena: no conozco «%s»\n", args[0])
	return 2
}

func printArena(st arena.State) {
	switch {
	case !st.Up:
		fmt.Println("  arena ABAJO: las pruebas de legacy-application no corren (bin/ariete arena up)")
	case st.Sealed:
		fmt.Printf("  arena SELLADA: legacy-application de main %s en modo %s\n", st.Ref, st.Env)
	default:
		fmt.Println("  arena ABIERTA: no corre nada contra ella")
	}
	printChecks(st.Checks)
}

func rootDir() string {
	root := os.Getenv("MY_TOOLS_ROOT")
	if root == "" {
		root, _ = os.Getwd()
	}
	return root
}
