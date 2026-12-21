// La consola de Ariete (`bin/ariete`): lo que usa Claude. Lee el candado directo, sin pasar por el servidor, así que
// contesta aunque la app esté cerrada. Las pruebas llegan en la fase 1 (tablero/tasks/ariete/task.md).
package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os"

	"creditop/my-tools/ariete/lock"
)

const usage = `ariete — el banco de pruebas de seguridad de Creditop, sólo contra el laboratorio local sellado.

  bin/ariete status [--json]   el candado: las cinco condiciones, qué falta y con qué se arregla.
                               Sale 0 si está cerrado (se puede probar) y 1 si no.

El catálogo de pruebas y las campañas llegan en la fase 1. La pantalla: la app Ariete de Cockpit (make ariete).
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
	root := os.Getenv("MY_TOOLS_ROOT")
	if root == "" {
		root, _ = os.Getwd()
	}
	s := lock.Evaluate(context.Background(), lock.DefaultEnv(root))
	if asJSON {
		raw, _ := json.Marshal(s)
		fmt.Println(string(raw))
	} else {
		print(s)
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
	for _, c := range s.Checks {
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
