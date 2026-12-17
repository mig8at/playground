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
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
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
}

func usageDir() string {
	return filepath.Join(os.Getenv("HOME"), "Library", "Application Support", "creditop-my-tools", "usage")
}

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

var (
	reEnvAssign = regexp.MustCompile(`^[A-Z_][A-Z0-9_]*=`)
	reSubcmd    = regexp.MustCompile(`^[a-z][a-z0-9-]*$`)
)

// withSub: los programas cuyo segundo palabra dice qué se hizo (`git commit`, `go test`).
var withSub = map[string]bool{"git": true, "go": true, "npm": true, "npx": true, "pnpm": true, "gh": true, "docker": true,
	"playground": true, "cargo": true, "launchctl": true, "brew": true}

// skipProgs: lo que va antes del comando de verdad en una cadena (`cd x && make y`).
var skipProgs = map[string]bool{"cd": true, "export": true, "set": true, "source": true, ".": true, "sleep": true}

// commandKey: de qué se trató una llamada, para agruparla: `make <target>`, `bin/<cli> <sub>`, `git <sub>`… o el nombre
// de la herramienta (Read, Edit, Grep…) si no es Bash.
func commandKey(tool, text string) string {
	if tool != "Bash" {
		return tool
	}
	cmd, _, _ := strings.Cut(text, "  — ")
	for _, seg := range regexp.MustCompile(`&&|\|\||;|\|`).Split(cmd, -1) {
		words := strings.Fields(strings.TrimSpace(seg))
		for len(words) > 0 && reEnvAssign.MatchString(words[0]) {
			words = words[1:]
		}
		if len(words) == 0 || strings.HasPrefix(words[0], "(") {
			continue
		}
		prog := words[0]
		if skipProgs[prog] {
			continue
		}
		args := words[1:]
		if prog == "make" {
			for _, a := range args {
				if strings.HasPrefix(a, "-") || strings.Contains(a, "=") {
					continue
				}
				return "make " + a
			}
			return "make"
		}
		if i := strings.LastIndex(prog, "bin/"); i >= 0 && !strings.HasPrefix(prog, "/usr/") && !strings.HasPrefix(prog, "/bin/") {
			prog = prog[i:]
			if len(args) > 0 && reSubcmd.MatchString(args[0]) {
				return prog + " " + args[0]
			}
			return prog
		}
		prog = filepath.Base(prog)
		if withSub[prog] && len(args) > 0 && reSubcmd.MatchString(args[0]) {
			return prog + " " + args[0]
		}
		return prog
	}
	return "Bash"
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
	for _, ev := range events {
		recorded[time.UnixMilli(ev.At).Format("2006-01-02")] = true
		failed := ev.OK != nil && !*ev.OK
		switch ev.T {
		case "view":
			get(views, ev.App).add(ev.Sec, ev.At, false)
		case "tool":
			get(commands, commandKey(ev.Tool, ev.Text)).add(ev.Ms, ev.At, failed)
			if ev.App != "" {
				get(claude, ev.App).add(ev.Ms, ev.At, failed)
			}
		case "boot":
			get(boots, ev.App).add(ev.Ms, ev.At, false)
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

	if asJSON {
		_ = json.NewEncoder(os.Stdout).Encode(map[string]any{"days": days, "since": since.Format(time.RFC3339), "recorded_days": len(recorded),
			"viewed": viewRows, "claude_by_app": claudeRows, "slowest_commands": commandRows, "boots": bootRows,
			"app_health": life, "unused": unused, "dir": usageDir()})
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
		for _, r := range commandRows {
			fmt.Printf("  %-34s %4d veces   total %-12s mediana %-9s p90 %-9s%s\n", clipKey(r.Key, 34), r.Count, human(r.TotalMs), human(r.P50Ms), human(r.P90Ms), fails(r.Fails))
		}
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
