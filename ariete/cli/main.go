// La consola de Ariete (`bin/ariete`): lo que usa Claude. Corre todo directo, sin pasar por el servidor: lo que hace lo
// deja en ariete/.runs (la campaña y la actividad) y la pantalla lo muestra en vivo si está abierta.
package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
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
  bin/ariete run --probe <id> | --family <f> | --all [--json] [--block <tarea>]
                                      corre una campaña. Sale 0 si todo aguantó, 1 si algo se rompió, 3 si hubo
                                      pruebas sin decidir o rotas con la regla sin confirmar (y ninguna rota con
                                      la regla confirmada). --block (o BLOCK=) apila el resultado
                                      en la pila de esa tarea, con el comando
  bin/ariete diff [<antes> <después>] [--json]
                                      qué cambió entre dos campañas, prueba por prueba (sin ids, las dos últimas):
                                      ✗→✓ arreglada, ✓→✗ se rompió. Sale 1 si algo se rompió
  bin/ariete show [<campaña>] [--json] [--block <tarea>]
                                      el reporte de una campaña (sin id, la última); --block la apila en la tarea
  bin/ariete history [--probe <id>] [--json]
                                      las campañas anteriores; con --probe, la historia de esa regla: cada
                                      corrida con su veredicto y lo que cambió
  bin/ariete questions [--open] [--json]
                                      las preguntas de negocio (ariete/probes/questions.yaml): las contestadas con
                                      su respuesta y las abiertas con las pruebas cuya regla queda sin confirmar
  bin/ariete gateway routes [--gateway customers|backoffice] [--json]
                                      lo que los API Gateway de prod publican hacia el backend (del repo
                                      infrastructure, origin/main): cada ruta con su authorizer y adónde va
  bin/ariete gateway check <MÉTODO> <ruta> [--json]
                                      si una ruta (la pública /legacy-api/… o la del backend /api/…) está
                                      publicada, por cuál y con qué authorizer. Sale 1 si no lo está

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
	case "diff":
		os.Exit(diff(args[1:]))
	case "gateway":
		os.Exit(gatewayCmd(args[1:]))
	case "questions":
		os.Exit(questions(args[1:]))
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

// catalog lee ariete/probes; ARIETE_PROBES apunta a otro (para probar una prueba nueva sin sumarla al catálogo).
func catalog() (run.Catalog, error) {
	dir := os.Getenv("ARIETE_PROBES")
	if dir == "" {
		dir = rootDir() + "/ariete/probes"
	}
	return run.LoadCatalog(dir)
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
		if q := cat.OpenQuestion(p.ID); q != nil {
			fmt.Printf("  %-38s ? regla sin confirmar: %s\n", "", q.ID)
		}
		for _, s := range p.Source {
			fmt.Printf("  %-38s · %s\n", "", s)
		}
		fmt.Println()
	}
	return 0
}

func runCmd(args []string) int {
	var id, family string
	block := os.Getenv("BLOCK")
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
		case args[i] == "--block" && i+1 < len(args):
			block = args[i+1]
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
	if block != "" {
		if err := stackBlock(root, block, c); err != nil {
			fmt.Fprintln(os.Stderr, "ariete: no apilé el bloque:", err)
		} else if !asJSON {
			fmt.Printf("  apilado en la tarea %s\n", block)
		}
	}
	if asJSON {
		raw, _ := json.Marshal(c)
		fmt.Println(string(raw))
	} else {
		fmt.Printf("\n  %d rota(s) · %d aguanta(n) · %d sin decidir   (bin/ariete show %s)\n", c.Summary.Broken, c.Summary.Holds, c.Summary.Inconclusive, c.ID)
	}
	unclear := unclearOf(cat, c)
	if !asJSON && len(unclear) > 0 {
		fmt.Printf("  ? %d con la regla sin confirmar (un aviso, no un hallazgo): %s\n", len(unclear), strings.Join(unclear, ", "))
	}
	// Una rota cuya regla espera una pregunta de negocio no cuenta como hallazgo: sale como «sin decidir».
	brokenClear := c.Summary.Broken
	for _, p := range c.Probes {
		if p.Verdict == run.Broken && cat.OpenQuestion(p.ID) != nil {
			brokenClear--
		}
	}
	switch {
	case brokenClear > 0:
		return 1
	case c.Summary.Inconclusive > 0 || len(unclear) > 0:
		return 3
	}
	return 0
}

func show(args []string) int {
	id, block, asJSON := "", "", false
	for i := 0; i < len(args); i++ {
		switch {
		case args[i] == "--json":
			asJSON = true
		case args[i] == "--block" && i+1 < len(args):
			block = args[i+1]
			i++
		default:
			id = args[i]
		}
	}
	c, err := run.LoadCampaign(rootDir(), id)
	if err != nil {
		fmt.Fprintln(os.Stderr, "ariete:", err)
		return 1
	}
	if block != "" {
		if err := stackBlock(rootDir(), block, c); err != nil {
			fmt.Fprintln(os.Stderr, "ariete: no apilé el bloque:", err)
			return 1
		}
		fmt.Printf("  la campaña %s quedó apilada en la tarea %s\n", c.ID, block)
		return 0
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
		if cat, err := catalog(); err == nil {
			if q := cat.OpenQuestion(p.ID); q != nil {
				fmt.Printf("  %-14s ? regla sin confirmar (%s): %s\n", "", q.ID, strings.Join(strings.Fields(q.Question), " "))
			}
		}
		for _, s := range p.Source {
			fmt.Printf("  %-14s · %s\n", "", s)
		}
		fmt.Printf("  %-14s repetirla: %s\n\n", "", p.Repeat)
	}
	fmt.Printf("  %d rota(s) · %d aguanta(n) · %d sin decidir\n", c.Summary.Broken, c.Summary.Holds, c.Summary.Inconclusive)
	return 0
}

func history(args []string) int {
	asJSON, probe := false, ""
	for i := 0; i < len(args); i++ {
		switch {
		case args[i] == "--json":
			asJSON = true
		case args[i] == "--probe" && i+1 < len(args):
			probe = args[i+1]
			i++
		default:
			fmt.Fprintf(os.Stderr, "ariete history: no conozco «%s» ([--probe <id>] [--json])\n", args[i])
			return 2
		}
	}
	if probe != "" {
		return ruleHistory(probe, asJSON)
	}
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

var verdictWord = map[string]string{run.Holds: "aguanta", run.Broken: "ROTA", run.Inconclusive: "sin decidir"}

// stackBlock apila la campaña en la pila de una tarea con `bin/pg task block`: el título es la conclusión y el cuerpo,
// el comando con lo que dio cada prueba (el validador de la pila exige el comando y su resultado).
func stackBlock(root, task string, c *run.Campaign) error {
	s := c.Summary
	title := fmt.Sprintf("Ariete: %d rota(s), %d aguanta(n) y %d sin decidir (%s)", s.Broken, s.Holds, s.Inconclusive, c.Selection)
	if s.Broken == 0 && s.Inconclusive == 0 {
		title = fmt.Sprintf("Ariete: las %d prueba(s) aguantan (%s)", s.Holds, c.Selection)
	}
	var b strings.Builder
	b.WriteString("Corrida contra el laboratorio local sellado")
	if c.ArenaRef != "" {
		fmt.Fprintf(&b, "; la arena: legacy-application de main %s en modo %s", c.ArenaRef, c.ArenaEnv)
	}
	if c.Backend != "" {
		fmt.Fprintf(&b, "; el backend local: %s", c.Backend)
	}
	b.WriteString(".\n\n```sh\nbin/ariete run " + c.Selection + "\n```\n")
	fmt.Fprintf(&b, "Resultado: %d rota(s), %d aguanta(n), %d sin decidir.\n\n", s.Broken, s.Holds, s.Inconclusive)
	for _, p := range c.Probes {
		fmt.Fprintf(&b, "- %s · %s: %s\n", verdictWord[p.Verdict], p.ID, p.Why)
	}
	if c.Stopped != "" {
		fmt.Fprintf(&b, "\nLa campaña se frenó: %s\n", c.Stopped)
	}
	cmd := exec.Command(root+"/bin/pg", "task", "block", "--task", task, "--title", title, "--body", b.String())
	cmd.Dir = root
	if out, err := cmd.CombinedOutput(); err != nil {
		return fmt.Errorf("%v: %s", err, strings.TrimSpace(string(out)))
	}
	return nil
}

// change es lo que pasó con una prueba entre dos campañas.
type change struct {
	ID     string `json:"id"`
	Before string `json:"before"` // el veredicto, o "" si no corrió
	After  string `json:"after"`
	What   string `json:"what"` // fixed · broke · same · new · gone · changed
	Why    string `json:"why,omitempty"`
}

func diff(args []string) int {
	asJSON := false
	var ids []string
	for _, a := range args {
		if a == "--json" {
			asJSON = true
		} else {
			ids = append(ids, a)
		}
	}
	root := rootDir()
	var a, b *run.Campaign
	switch len(ids) {
	case 0:
		cs := run.ListCampaigns(root)
		if len(cs) < 2 {
			fmt.Fprintln(os.Stderr, "ariete diff: hacen falta dos campañas")
			return 2
		}
		a, b = &cs[1], &cs[0]
	case 2:
		var err error
		if a, err = run.LoadCampaign(root, ids[0]); err != nil {
			fmt.Fprintln(os.Stderr, "ariete:", err)
			return 2
		}
		if b, err = run.LoadCampaign(root, ids[1]); err != nil {
			fmt.Fprintln(os.Stderr, "ariete:", err)
			return 2
		}
	default:
		fmt.Fprintln(os.Stderr, "ariete diff: sin ids (las dos últimas) o <antes> <después>")
		return 2
	}
	changes := compareCampaigns(a, b)
	broke := false
	for _, ch := range changes {
		broke = broke || ch.What == "broke"
	}
	if asJSON {
		raw, _ := json.Marshal(map[string]any{"format": "ariete.diff/v1", "before": a.ID, "after": b.ID, "changes": changes})
		fmt.Println(string(raw))
	} else {
		fmt.Printf("\n  de %s (%s) a %s (%s):\n\n", a.ID, a.Selection, b.ID, b.Selection)
		label := map[string]string{"fixed": "✓ arreglada", "broke": "✗ SE ROMPIÓ", "same": "= igual", "new": "+ nueva", "gone": "- no corrió", "changed": "~ cambió"}
		for _, ch := range changes {
			fmt.Printf("  %-13s %-40s %s → %s\n", label[ch.What], ch.ID, orDash(verdictWord[ch.Before]), orDash(verdictWord[ch.After]))
			if ch.What != "same" && ch.Why != "" {
				fmt.Printf("  %-13s %-40s %s\n", "", "", ch.Why)
			}
		}
		fmt.Println()
	}
	if broke {
		return 1
	}
	return 0
}

func compareCampaigns(a, b *run.Campaign) []change {
	before := map[string]run.Result{}
	for _, p := range a.Probes {
		before[p.ID] = p
	}
	var out []change
	seen := map[string]bool{}
	for _, p := range b.Probes {
		seen[p.ID] = true
		ch := change{ID: p.ID, After: p.Verdict, Why: p.Why}
		old, ok := before[p.ID]
		switch {
		case !ok:
			ch.What = "new"
		case old.Verdict == p.Verdict:
			ch.What, ch.Before = "same", old.Verdict
		case old.Verdict == run.Broken && p.Verdict == run.Holds:
			ch.What, ch.Before = "fixed", old.Verdict
		case p.Verdict == run.Broken:
			ch.What, ch.Before = "broke", old.Verdict
		default:
			ch.What, ch.Before = "changed", old.Verdict
		}
		out = append(out, ch)
	}
	for _, p := range a.Probes {
		if !seen[p.ID] {
			out = append(out, change{ID: p.ID, Before: p.Verdict, What: "gone"})
		}
	}
	return out
}

func orDash(s string) string {
	if s == "" {
		return "—"
	}
	return s
}

func ruleHistory(id string, asJSON bool) int {
	runs := run.RuleHistory(rootDir(), id)
	if asJSON {
		raw, _ := json.Marshal(map[string]any{"format": "ariete.rule-history/v1", "id": id, "runs": runs})
		fmt.Println(string(raw))
		return 0
	}
	if len(runs) == 0 {
		fmt.Printf("  %s todavía no corrió\n", id)
		return 0
	}
	label := map[string]string{"first": "", "same": "", "fixed": "arreglada", "broke": "SE ROMPIÓ", "changed": "cambió"}
	fmt.Printf("\n  %s: %d corrida(s), la más nueva primero\n\n", id, len(runs))
	for _, r := range runs {
		fmt.Printf("  %s  %-12s %-10s %s\n", r.At.Local().Format("2006-01-02 15:04"), verdictWord[r.Verdict], label[r.Change], r.Why)
	}
	fmt.Println()
	return 0
}

// unclearOf son las pruebas de la campaña que corrieron con la regla sin confirmar (una pregunta abierta).
func unclearOf(cat run.Catalog, c *run.Campaign) []string {
	var ids []string
	for _, p := range c.Probes {
		if cat.OpenQuestion(p.ID) != nil {
			ids = append(ids, p.ID)
		}
	}
	return ids
}

func questions(args []string) int {
	openOnly, asJSON := false, false
	for _, a := range args {
		switch a {
		case "--open":
			openOnly = true
		case "--json":
			asJSON = true
		default:
			fmt.Fprintf(os.Stderr, "ariete questions: no conozco «%s» (bin/ariete questions [--open] [--json])\n", a)
			return 2
		}
	}
	cat, err := catalog()
	if err != nil {
		fmt.Fprintln(os.Stderr, "ariete:", err)
		return 1
	}
	qs := []run.Question{}
	for _, q := range cat.Questions {
		if !openOnly || q.Status == "open" {
			qs = append(qs, q)
		}
	}
	if asJSON {
		raw, _ := json.Marshal(map[string]any{"format": "ariete.questions/v1", "questions": qs})
		fmt.Println(string(raw))
		return 0
	}
	open := 0
	for _, q := range cat.Questions {
		if q.Status == "open" {
			open++
		}
	}
	fmt.Printf("\n  %d pregunta(s) de negocio · %d abierta(s) · %d contestada(s)\n\n", len(cat.Questions), open, len(cat.Questions)-open)
	flat := func(s string) string { return strings.Join(strings.Fields(s), " ") }
	for _, q := range qs {
		mark := "✓ contestada"
		if q.Status == "open" {
			mark = "? abierta"
			if q.Ask != "" {
				mark += " (preguntarle a " + q.Ask + ")"
			}
		}
		fmt.Printf("  %s  %s\n", q.ID, mark)
		fmt.Printf("    %s\n", flat(q.Question))
		if q.Status == "answered" {
			fmt.Printf("    → %s (%s, %s)\n", flat(q.Answer), q.By, q.Answered)
		}
		if len(q.Probes) > 0 {
			fmt.Printf("    pruebas: %s\n", strings.Join(q.Probes, ", "))
		}
		fmt.Println()
	}
	return 0
}
