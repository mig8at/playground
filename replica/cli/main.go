// La consola de la réplica (`bin/replica`): la usa Claude. Arma en el MySQL local la configuración de prod o de la
// compartida y cambia de base a todo lo que en la Mac la nombra; la pantalla de Ariete lo muestra en vivo.
package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/signal"
	"sort"
	"strings"
	"time"

	"creditop/my-tools/replica"
)

const usage = `replica — la configuración de prod o de la compartida, en una base local aparte.

  bin/replica status [--json]       cuál está activa, qué hay construido y qué base nombra cada lugar (el backend,
                                    el conector local, el harness, ecommerce). Sale 1 si no coinciden
  bin/replica build shared|prod     arma la réplica desde cero: todas las tablas con la estructura de la base
                                    local, vacías salvo las de replica/tables.json (enteras, filtradas, settings
                                    sin secretos). Lee el origen sólo por el conector (prod por Redash). Minutos
  bin/replica use local|shared|prod deja activa esa base en todos los lugares (con copia de cada archivo en
                                    replica/.backups) y limpia la configuración y la caché del backend
  bin/replica drop shared|prod      borra la base de una réplica (no la activa)
  bin/replica tables [--json]       el manifiesto: qué va lleno, filtrado o enmascarado`

func main() {
	if len(os.Args) < 2 || os.Args[1] == "help" || os.Args[1] == "--help" || os.Args[1] == "-h" {
		fmt.Println(usage)
		return
	}
	p, err := replica.Root()
	if err != nil {
		fail(err)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	say := func(s string) { fmt.Fprintln(os.Stderr, "  "+s) }
	args, asJSON := flags(os.Args[2:])
	switch os.Args[1] {
	case "status":
		r := p.Status()
		if asJSON {
			out(r)
		} else {
			printStatus(r)
		}
		if !r.Coherent {
			os.Exit(1)
		}
	case "build":
		name := arg(args)
		b, err := p.Build(ctx, name, say)
		if err != nil {
			fail(err)
		}
		fmt.Printf("  ✓ %s lista en %s: %d tablas, %d llenas, %d filas; settings: %d valores no salieron del origen (%d con el valor local)\n",
			replica.Labels[name], time.Duration(b.Seconds*float64(time.Second)).Round(time.Second), b.Tables, b.Full, b.Rows, b.Hidden, b.FromLocal)
		for _, t := range sortedDrift(b.Drift) {
			fmt.Printf("    · %s: el origen tiene %s y la base local no\n", t, strings.Join(b.Drift[t], ", "))
		}
	case "use":
		name := arg(args)
		if err := p.Use(ctx, name, say); err != nil {
			fail(err)
		}
		r := p.Status()
		fmt.Printf("  ✓ activa: %s (%s)\n", replica.Labels[name], replica.Schemas[name])
		if !r.Coherent {
			printStatus(r)
			os.Exit(1)
		}
		fmt.Println("  ecommerce toma el cambio al reiniciarse: bin/cockpit restart ecommerce --wait (si está arriba)")
	case "drop":
		if err := p.Drop(ctx, arg(args)); err != nil {
			fail(err)
		}
		fmt.Println("  ✓ borrada")
	case "tables":
		m, err := p.LoadManifest()
		if err != nil {
			fail(err)
		}
		if asJSON {
			out(m)
			return
		}
		fmt.Printf("  enteras (%d): %s\n", len(m.Full), strings.Join(m.Full, " "))
		for t, w := range m.Filtered {
			fmt.Printf("  filtrada: %s WHERE %s\n", t, w)
		}
		fmt.Printf("  settings: sólo los valores que calzan con %s\n", m.Settings.SafeValue)
		for t, cs := range m.Mask {
			fmt.Printf("  en NULL: %s.%s\n", t, strings.Join(cs, ", "))
		}
	default:
		fmt.Fprintln(os.Stderr, usage)
		os.Exit(2)
	}
}

func printStatus(r replica.Report) {
	mark := "✓"
	if !r.Coherent {
		mark = "✗"
	}
	fmt.Printf("  %s activa: %s (%s)\n", mark, r.Label, replica.Schemas[r.Active])
	for _, s := range r.Seen {
		v := s.Schema
		if s.Error != "" {
			v = "· " + s.Error
		} else if s.Schema != replica.Schemas[r.Active] {
			v += "  ← no coincide"
		}
		fmt.Printf("    %-28s %s\n", s.Name, v)
	}
	for _, n := range []string{"shared", "prod"} {
		if b := r.Built[n]; b != nil {
			fmt.Printf("  %s: de %s, %d llenas de %d tablas, %d filas\n", replica.Labels[n], b.At.Format("2006-01-02 15:04"), b.Full, b.Tables, b.Rows)
		} else {
			fmt.Printf("  %s: sin construir (bin/replica build %s)\n", replica.Labels[n], n)
		}
	}
}

func flags(in []string) ([]string, bool) {
	var rest []string
	j := false
	for _, a := range in {
		if a == "--json" {
			j = true
		} else {
			rest = append(rest, a)
		}
	}
	return rest, j
}

func arg(a []string) string {
	if len(a) == 0 {
		fmt.Fprintln(os.Stderr, usage)
		os.Exit(2)
	}
	return a[0]
}

func sortedDrift(m map[string][]string) []string {
	var out []string
	for k := range m {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}

func out(v any) {
	enc := json.NewEncoder(os.Stdout)
	enc.SetIndent("", "  ")
	_ = enc.Encode(v)
}

func fail(err error) {
	fmt.Fprintln(os.Stderr, "  ✗ "+err.Error())
	os.Exit(1)
}
