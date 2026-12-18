package main

/* `bin/cockpit usage`: el resumen del historial de uso que anota Cockpit (cockpit/src-tauri/src/usage.rs; Miguel,
 * 2026-12-17: «saber qué se usa y qué no, para ir mejorando ciertas herramientas y borrando otras, y el tiempo que
 * tardan ciertas cosas»). Lee los archivos por día de `~/Library/Application Support/creditop-my-tools/usage/` y no
 * pasa por Cockpit: sirve con Cockpit cerrado.
 *
 * Cuatro partes: lo que Miguel mira (y lo que no abrió en el período), lo que usa Claude por app, lo que más tarda
 * (los comandos de Claude por tiempo total) y las apps por dentro (cuánto tardan en arrancar, caídas, reinicios).
 * Complementa a radar, que cuenta lo que Claude llama desde las transcripciones pero no ve lo que abre Miguel ni cuánto
 * tarda cada cosa. */

import (
	"bufio"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"

	"creditop/my-tools/lib/usage"
)

type usageEvent struct {
	T       string `json:"t"`
	At      int64  `json:"at"` // ms
	App     string `json:"app"`
	Sec     int64  `json:"sec"`
	Ms      int64  `json:"ms"`
	Tool    string `json:"tool"`
	Text    string `json:"text"`
	Session string `json:"session"`
	OK      *bool  `json:"ok"`
	On      *bool  `json:"on"`
	// los de los CLI de bin/ y la terminal de Code (cmd/usage-run)
	Key  string `json:"key"`
	Who  string `json:"who"`
	Exit int    `json:"exit"`
	Dir  string `json:"dir"`
}

func usageDir() string { return usage.Dir() }

// readUsage: los sucesos desde `since`, de los archivos por día (UTC) que pueden tenerlos.
func readUsage(dir string, since time.Time) []usageEvent {
	entries, _ := os.ReadDir(dir)
	first := since.UTC().AddDate(0, 0, -1).Format("2006-01-02")
	var out []usageEvent
	for _, e := range entries {
		name := e.Name()
		if !strings.HasSuffix(name, ".jsonl") || strings.TrimSuffix(name, ".jsonl") < first {
			continue
		}
		f, err := os.Open(filepath.Join(dir, name))
		if err != nil {
			continue
		}
		sc := bufio.NewScanner(f)
		sc.Buffer(make([]byte, 64<<10), 1<<20)
		for sc.Scan() {
			var ev usageEvent
			if json.Unmarshal(sc.Bytes(), &ev) == nil && ev.At >= since.UnixMilli() {
				out = append(out, ev)
			}
		}
		f.Close()
	}
	sort.Slice(out, func(i, j int) bool { return out[i].At < out[j].At })
	return out
}

// readRaw: las líneas crudas desde `since` (para los sucesos con su propia forma, como `res` del monitor).
func readRaw(since time.Time) []json.RawMessage {
	dir := usageDir()
	entries, _ := os.ReadDir(dir)
	first := since.UTC().AddDate(0, 0, -1).Format("2006-01-02")
	var out []json.RawMessage
	for _, e := range entries {
		name := e.Name()
		if !strings.HasSuffix(name, ".jsonl") || strings.TrimSuffix(name, ".jsonl") < first {
			continue
		}
		data, err := os.ReadFile(filepath.Join(dir, name))
		if err != nil {
			continue
		}
		for _, line := range strings.Split(string(data), "\n") {
			var at struct {
				At int64 `json:"at"`
			}
			if json.Unmarshal([]byte(line), &at) == nil && at.At >= since.UnixMilli() {
				out = append(out, json.RawMessage(line))
			}
		}
	}
	return out
}

// commandKey: de qué se trató una llamada de Claude, para agruparla: lo que corrió por Bash con la misma regla que los
// CLI y la terminal (`make <target>`, `bin/<cli> <sub>`, `git <sub>`…; lib/usage), o el nombre de la herramienta (Read,
// Edit, Grep…).
func commandKey(tool, text string) string {
	if tool != "Bash" {
		return tool
	}
	cmd, _, _ := strings.Cut(text, "  — ")
	// cortado (lo de antes del 2026-12-18: sólo la primera línea, y a 160 caracteres): la última palabra quedó a medias
	// («pytho…») y no cuenta, y lo que pesaba pudo quedar afuera; la clave lo dice con « …»
	cut := strings.HasSuffix(cmd, "…")
	if cut {
		cmd = strings.TrimSuffix(cmd, "…")
		if i := strings.LastIndexAny(cmd, " \t;|&"); i >= 0 {
			cmd = cmd[:i]
		} else {
			cmd = ""
		}
	}
	k := usage.CommandKey(cmd)
	if k == "" {
		k = "Bash"
	}
	if cut {
		k += " …"
	}
	return k
}

type stat struct {
	n, fails int
	total    int64 // ms o s, según qué se mida
	values   []int64
	last     int64
	days     map[string]bool
}

func (s *stat) add(v, at int64, failed bool) {
	s.n++
	s.total += v
	s.values = append(s.values, v)
	if at > s.last {
		s.last = at
	}
	if failed {
		s.fails++
	}
	if s.days == nil {
		s.days = map[string]bool{}
	}
	s.days[time.UnixMilli(at).Format("2006-01-02")] = true
}

func (s *stat) pct(p float64) int64 {
	if len(s.values) == 0 {
		return 0
	}
	v := append([]int64{}, s.values...)
	sort.Slice(v, func(i, j int) bool { return v[i] < v[j] })
	return v[min(len(v)-1, int(float64(len(v)-1)*p+0.5))]
}

func human(ms int64) string {
	switch d := time.Duration(ms) * time.Millisecond; {
	case d < time.Second:
		return fmt.Sprintf("%d ms", ms)
	case d < time.Minute:
		return strconv.FormatFloat(d.Seconds(), 'f', 1, 64) + " s"
	case d < time.Hour:
		return fmt.Sprintf("%d min %02d s", int(d.Minutes()), int(d.Seconds())%60)
	default:
		return fmt.Sprintf("%d h %02d min", int(d.Hours()), int(d.Minutes())%60)
	}
}

func when(ms int64) string {
	t := time.UnixMilli(ms)
	if y, m, d := time.Now().Date(); t.Year() == y && t.Month() == m && t.Day() == d {
		return "hoy " + t.Format("15:04")
	}
	return t.Format("02/01 15:04")
}

// barApps: los ids y nombres de las apps de la barra, del registro (cockpit/apps.json).
func barApps() ([]string, map[string]string) {
	root := os.Getenv("MY_TOOLS_ROOT")
	b, err := os.ReadFile(filepath.Join(root, "cockpit", "apps.json"))
	if err != nil {
		return nil, map[string]string{}
	}
	var reg struct {
		Apps []struct {
			ID      string          `json:"id"`
			Name    string          `json:"name"`
			Cockpit json.RawMessage `json:"cockpit"`
		} `json:"apps"`
	}
	_ = json.Unmarshal(b, &reg)
	var ids []string
	names := map[string]string{}
	for _, a := range reg.Apps {
		if len(a.Cockpit) > 0 {
			ids = append(ids, a.ID)
			names[a.ID] = a.Name
		}
	}
	return ids, names
}

type usageRow struct {
	Key     string `json:"key"`
	Count   int    `json:"count"`
	Fails   int    `json:"fails,omitempty"`
	TotalMs int64  `json:"total_ms"`
	P50Ms   int64  `json:"p50_ms"`
	P90Ms   int64  `json:"p90_ms"`
	MaxMs   int64  `json:"max_ms"`
	Days    int    `json:"days"`
	Last    string `json:"last,omitempty"`
}

func rowsOf(m map[string]*stat, scale int64) []usageRow {
	var out []usageRow
	for k, s := range m {
		out = append(out, usageRow{Key: k, Count: s.n, Fails: s.fails, TotalMs: s.total * scale, P50Ms: s.pct(0.5) * scale,
			P90Ms: s.pct(0.9) * scale, MaxMs: s.pct(1) * scale, Days: len(s.days), Last: time.UnixMilli(s.last).Format(time.RFC3339)})
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].TotalMs != out[j].TotalMs {
			return out[i].TotalMs > out[j].TotalMs
		}
		return out[i].Key < out[j].Key
	})
	return out
}

// byCount: las filas por cuántas veces (los CLI y la terminal: importa qué se usa, no cuánto tarda).
func byCount(rows []usageRow) []usageRow {
	sort.SliceStable(rows, func(i, j int) bool { return rows[i].Count > rows[j].Count })
	return rows
}

// wrappedCLIs: los CLI de bin/ que anotan su uso (los que cargan bin/lib/usage.sh): contra ésos se dice cuál no se usó.
func wrappedCLIs() []string {
	dir := filepath.Join(os.Getenv("MY_TOOLS_ROOT"), "bin")
	entries, _ := os.ReadDir(dir)
	var out []string
	for _, e := range entries {
		if e.IsDir() {
			continue
		}
		if b, err := os.ReadFile(filepath.Join(dir, e.Name())); err == nil && strings.Contains(string(b), "bin/lib/usage.sh") {
			out = append(out, "bin/"+e.Name())
		}
	}
	return out
}

func usageCmd(args []string) int {
	days, asJSON, top := 30, false, 15
	for i := 0; i < len(args); i++ {
		switch args[i] {
		case "--json":
			asJSON = true
		case "--days", "--top":
			if i+1 >= len(args) {
				fmt.Fprintln(os.Stderr, "cockpit usage: "+args[i]+" pide un número")
				return 2
			}
			n, err := strconv.Atoi(args[i+1])
			if err != nil || n <= 0 {
				fmt.Fprintln(os.Stderr, "cockpit usage: "+args[i]+" pide un número")
				return 2
			}
			if args[i] == "--days" {
				days = n
			} else {
				top = n
			}
			i++
		default:
			fmt.Fprintln(os.Stderr, "cockpit usage [--days 30] [--top 15] [--json]")
			return 2
		}
	}
	since := time.Now().AddDate(0, 0, -days)
	events := readUsage(usageDir(), since)
	ids, names := barApps()

	views, claude, commands, boots := map[string]*stat{}, map[string]*stat{}, map[string]*stat{}, map[string]*stat{}
	type health struct {
		Down    int `json:"down"`
		Revive  int `json:"revive"`
		Restart int `json:"restart"`
		Link    int `json:"link"`
	}
	life := map[string]*health{}
	lifeOf := func(app string) *health {
		if life[app] == nil {
			life[app] = &health{}
		}
		return life[app]
	}
	recorded := map[string]bool{}
	get := func(m map[string]*stat, k string) *stat {
		if m[k] == nil {
			m[k] = &stat{}
		}
		return m[k]
	}
	clis, terminal, dirs := map[string]*stat{}, map[string]*stat{}, map[string]int{}
	whoCount := map[string]map[string]int{}
	for _, ev := range events {
		recorded[time.UnixMilli(ev.At).Format("2006-01-02")] = true
		failed := ev.OK != nil && !*ev.OK
		switch ev.T {
		case "view":
			get(views, ev.App).add(ev.Sec, ev.At, false)
		case "tool":
			key := ev.Key // calculada con el comando entero (desde el 2026-12-18); antes, sólo con lo guardado
			if key == "" {
				key = commandKey(ev.Tool, ev.Text)
			}
			get(commands, key).add(ev.Ms, ev.At, failed)
			if ev.App != "" {
				get(claude, ev.App).add(ev.Ms, ev.At, failed)
			}
		case "boot":
			get(boots, ev.App).add(ev.Ms, ev.At, false)
		case "cli":
			get(clis, ev.Key).add(ev.Ms, ev.At, ev.Exit != 0)
			if whoCount[ev.Key] == nil {
				whoCount[ev.Key] = map[string]int{}
			}
			whoCount[ev.Key][ev.Who]++
		case "term":
			get(terminal, ev.Key).add(ev.Ms, ev.At, ev.Exit != 0)
			dirs[ev.Dir]++
		case "down":
			lifeOf(ev.App).Down++
		case "revive":
			lifeOf(ev.App).Revive++
		case "restart":
			lifeOf(ev.App).Restart++
		case "link":
			lifeOf(ev.App).Link++
		}
	}
	var unused []string
	for _, id := range ids {
		if views[id] == nil && claude[id] == nil {
			unused = append(unused, id)
		}
	}
	viewRows, claudeRows, commandRows, bootRows := rowsOf(views, 1000), rowsOf(claude, 1), rowsOf(commands, 1), rowsOf(boots, 1)
	if len(commandRows) > top {
		commandRows = commandRows[:top]
	}
	cliRows, termRows := byCount(rowsOf(clis, 1)), byCount(rowsOf(terminal, 1))
	var cliUnused []string
	for _, c := range wrappedCLIs() {
		used := false
		for k := range clis {
			if k == c || strings.HasPrefix(k, c+" ") {
				used = true
				break
			}
		}
		if !used {
			cliUnused = append(cliUnused, c)
		}
	}
	if len(termRows) > top {
		termRows = termRows[:top]
	}

	if asJSON {
		_ = json.NewEncoder(os.Stdout).Encode(map[string]any{"days": days, "since": since.Format(time.RFC3339), "recorded_days": len(recorded),
			"viewed": viewRows, "claude_by_app": claudeRows, "slowest_commands": commandRows, "boots": bootRows,
			"app_health": life, "unused": unused, "cli": cliRows, "cli_by_who": whoCount, "cli_unused": cliUnused,
			"terminal": termRows, "terminal_dirs": dirs, "dir": usageDir()})
		return 0
	}
	if len(events) == 0 {
		fmt.Printf("Sin registro en los últimos %d días (%s). Cockpit lo anota desde el 2026-12-17: abrilo y usá las apps.\n", days, usageDir())
		return 0
	}
	name := func(id string) string {
		if n := names[id]; n != "" {
			return n
		}
		return id
	}
	fmt.Printf("Uso de Cockpit · últimos %d días · %d días con registro\n", days, len(recorded))
	fmt.Println("\nLO QUE MIRÁS (a la vista, con la ventana al frente y tocando la Mac)")
	for _, r := range viewRows {
		fmt.Printf("  %-14s %12s   %2d días   %3d veces   última %s\n", name(r.Key), human(r.TotalMs), r.Days, r.Count, when(mustUnix(r.Last)))
	}
	if len(unused) > 0 {
		var n []string
		for _, id := range unused {
			n = append(n, name(id))
		}
		fmt.Printf("  sin abrir ni usar: %s\n", strings.Join(n, ", "))
	}
	if len(claudeRows) > 0 {
		fmt.Println("\nLO QUE USA CLAUDE (herramientas que llevan a cada app)")
		for _, r := range claudeRows {
			fmt.Printf("  %-14s %4d usos   total %-12s mediana %-9s más lenta %s%s\n", name(r.Key), r.Count, human(r.TotalMs), human(r.P50Ms), human(r.MaxMs), fails(r.Fails))
		}
	}
	if len(commandRows) > 0 {
		fmt.Printf("\nLO QUE MÁS TARDA (lo que corre Claude, por tiempo total; los %d primeros)\n", len(commandRows))
		partial := false
		for _, r := range commandRows {
			fmt.Printf("  %-34s %4d veces   total %-12s mediana %-9s p90 %-9s%s\n", clipKey(r.Key, 34), r.Count, human(r.TotalMs), human(r.P50Ms), human(r.P90Ms), fails(r.Fails))
			partial = partial || strings.HasSuffix(r.Key, " …")
		}
		if partial {
			fmt.Println("  « …»: comandos de antes del 2026-12-18, de los que sólo quedó el comienzo; lo que más pesaba pudo quedar afuera")
		}
	}
	if len(cliRows) > 0 || len(cliUnused) > 0 {
		fmt.Println("\nLOS CLI DE bin/ (por veces; quién los llama: vos, Claude o solos)")
		shown := cliRows
		if len(shown) > top*2 {
			shown = shown[:top*2]
		}
		for _, r := range shown {
			w := whoCount[r.Key]
			var by []string
			for _, p := range []struct{ k, label string }{{"miguel", "vos"}, {"claude", "Claude"}, {"auto", "solos"}} {
				if w[p.k] > 0 {
					by = append(by, fmt.Sprintf("%s %d", p.label, w[p.k]))
				}
			}
			fmt.Printf("  %-30s %4d veces   %-26s mediana %-9s%s\n", clipKey(r.Key, 30), r.Count, strings.Join(by, " · "), human(r.P50Ms), fails(r.Fails))
		}
		if len(cliRows) > len(shown) {
			fmt.Printf("  … y %d más (--top, --json)\n", len(cliRows)-len(shown))
		}
		if len(cliUnused) > 0 {
			fmt.Printf("  sin usar: %s\n", strings.Join(cliUnused, ", "))
		}
	}
	if len(termRows) > 0 {
		fmt.Println("\nTU TERMINAL (la de Code: lo que escribís, por veces)")
		for _, r := range termRows {
			fmt.Printf("  %-30s %4d veces   total %-12s mediana %-9s%s\n", clipKey(r.Key, 30), r.Count, human(r.TotalMs), human(r.P50Ms), fails(r.Fails))
		}
		var where []string
		for d, n := range dirs {
			where = append(where, fmt.Sprintf("%s %d", d, n))
		}
		sort.Slice(where, func(i, j int) bool {
			ni, _ := strconv.Atoi(where[i][strings.LastIndex(where[i], " ")+1:])
			nj, _ := strconv.Atoi(where[j][strings.LastIndex(where[j], " ")+1:])
			return ni > nj
		})
		fmt.Printf("  dónde: %s\n", strings.Join(where, " · "))
	}
	if len(bootRows) > 0 || len(life) > 0 {
		fmt.Println("\nLAS APPS POR DENTRO (lo que levantó Cockpit)")
		keys := map[string]bool{}
		for _, r := range bootRows {
			keys[r.Key] = true
		}
		for k := range life {
			keys[k] = true
		}
		var list []string
		for k := range keys {
			list = append(list, k)
		}
		sort.Strings(list)
		for _, k := range list {
			line := fmt.Sprintf("  %-14s", name(k))
			if s := boots[k]; s != nil {
				line += fmt.Sprintf(" arrancó %d veces, tarda %s (mediana) · ", s.n, human(s.pct(0.5)))
			}
			if h := life[k]; h != nil {
				var parts []string
				for _, p := range []struct {
					n    int
					what string
				}{{h.Down, "se cayó"}, {h.Revive, "relanzada"}, {h.Restart, "reiniciada"}, {h.Link, "abierta por un aviso"}} {
					if p.n > 0 {
						parts = append(parts, fmt.Sprintf("%s %d", p.what, p.n))
					}
				}
				line += strings.Join(parts, " · ")
			}
			fmt.Println(strings.TrimRight(line, " ·"))
		}
	}
	return 0
}

func fails(n int) string {
	if n == 0 {
		return ""
	}
	return fmt.Sprintf("   ✗ %d", n)
}

func clipKey(s string, n int) string {
	if r := []rune(s); len(r) > n {
		return string(r[:n-1]) + "…"
	}
	return s
}

func mustUnix(rfc string) int64 {
	t, _ := time.Parse(time.RFC3339, rfc)
	return t.UnixMilli()
}
