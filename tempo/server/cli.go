package main

// LA CONSOLA: `bin/tempo …`, para Miguel y para un agente. Habla con la API (la memoria vive en el servidor: sin él no
// hay nada que leer). Todo acepta --json.

import (
	"bufio"
	"bytes"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"net/http"
	"os"
	"sort"
	"strings"
	"time"
)

const cliHelp = `tempo — el motor de tiempo de la pantalla de notificaciones. Trae de producción (Redash, sólo lectura) lo que
pasa cada minuto, lo guarda en memoria y avisa por Cockpit cuando se cumple una regla.

  bin/tempo status                     qué hay en la memoria y cómo le fue a cada fuente (cuándo leyó, cuántas filas)
  bin/tempo metrics                    los números de hoy, de la última hora y del mes, y los tops del día
  bin/tempo events [--n 20] [--type sale|request|first_sale|rule]
                                       lo último que pasó, con su hora real en la base (con la fecha si
                                       no es de hoy)
  bin/tempo rules                      las reglas, prendidas o no, y cuándo se cumplieron
  bin/tempo rule add --when first-sale --lender Finandina [--once]
  bin/tempo rule add --when sale --merchant Pullman
  bin/tempo rule add --when request --merchant Alkosto
  bin/tempo rule add --when threshold --metric sales_today --value 200
                                       una regla nueva (--name para ponerle otro nombre); avisa por Cockpit
  bin/tempo rule off|on|rm <id>        apagarla, prenderla o borrarla
  bin/tempo goal [--sales 5000] [--amount 30000] [--month 2026-11]
                                       la meta del mes: ventas (créditos) y monto en MILLONES de pesos; sin
                                       opciones, la muestra. La usan los paneles de meta y de proyección
  bin/tempo refresh                    que lea ya, sin esperar su turno
  bin/tempo watch                      los eventos en vivo, a medida que entran (Ctrl-C para salir)

  Métricas para threshold: requests_today · sales_today · requests_last_hour · sales_last_hour ·
  requests_yesterday · sales_yesterday · requests_month · sales_month

La API la levanta make tempo (o make tempo-install, de fondo). Sólo lee la base.
`

var cliCommands = map[string]bool{"status": true, "metrics": true, "events": true, "rules": true, "rule": true,
	"refresh": true, "watch": true, "help": true, "goal": true}

func apiBase() string {
	if v := os.Getenv("TEMPO_API"); v != "" {
		return strings.TrimRight(v, "/")
	}
	return "http://" + defaultAddr
}

func call(method, path string, body any, out any) error {
	var rd io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rd = bytes.NewReader(b)
	}
	req, _ := http.NewRequest(method, apiBase()+path, rd)
	req.Header.Set("Content-Type", "application/json")
	res, err := (&http.Client{Timeout: 30 * time.Second}).Do(req)
	if err != nil {
		return fmt.Errorf("la API de Tempo no contesta en %s: levantala con make tempo (o make tempo-install, de fondo)", apiBase())
	}
	defer res.Body.Close()
	b, _ := io.ReadAll(res.Body)
	if res.StatusCode >= 300 {
		var e struct{ Error string }
		_ = json.Unmarshal(b, &e)
		if e.Error == "" {
			e.Error = res.Status
		}
		return fmt.Errorf("%s", e.Error)
	}
	if out != nil {
		return json.Unmarshal(b, out)
	}
	return nil
}

func runCLI(args []string) int {
	cmd := args[0]
	if cmd == "help" || cmd == "-h" || cmd == "--help" {
		fmt.Print(cliHelp)
		return 0
	}
	if !cliCommands[cmd] {
		fmt.Fprintf(os.Stderr, "tempo: no conozco «%s» (bin/tempo help)\n", cmd)
		return 2
	}
	fs := flag.NewFlagSet(cmd, flag.ContinueOnError)
	fs.SetOutput(io.Discard)
	asJSON := fs.Bool("json", false, "")
	n := fs.Int("n", 20, "")
	kind := fs.String("type", "", "")
	when := fs.String("when", "", "")
	lender := fs.String("lender", "", "")
	merchant := fs.String("merchant", "", "")
	metric := fs.String("metric", "", "")
	value := fs.Float64("value", 0, "")
	name := fs.String("name", "", "")
	onceFlag := fs.Bool("once", false, "")
	sales := fs.Int("sales", 0, "")
	amount := fs.Float64("amount", 0, "")
	month := fs.String("month", "", "")
	rest := args[1:]
	var positional []string
	for len(rest) > 0 {
		if err := fs.Parse(rest); err != nil {
			fmt.Fprintf(os.Stderr, "tempo %s: %v\n", cmd, err)
			return 2
		}
		rest = fs.Args()
		if len(rest) > 0 {
			positional = append(positional, rest[0])
			rest = rest[1:]
		}
	}
	emit := func(v any, human func()) int {
		if *asJSON {
			b, _ := json.MarshalIndent(v, "", "  ")
			fmt.Println(string(b))
		} else {
			human()
		}
		return 0
	}
	die := func(err error) int { fmt.Fprintln(os.Stderr, "tempo:", err); return 1 }

	switch cmd {
	case "status":
		var s State
		if err := call("GET", "/api/state?n=10", nil, &s); err != nil {
			return die(err)
		}
		return emit(s, func() { printState(s) })
	case "metrics":
		var m Metrics
		if err := call("GET", "/api/metrics", nil, &m); err != nil {
			return die(err)
		}
		return emit(m, func() { printMetrics(m) })
	case "events":
		t := map[string]string{"request": "request.created", "rule": "rule.fired"}[*kind]
		if t == "" {
			t = *kind
		}
		var ev []Event
		if err := call("GET", fmt.Sprintf("/api/events?n=%d&type=%s", *n, t), nil, &ev); err != nil {
			return die(err)
		}
		return emit(ev, func() { printEvents(ev) })
	case "rules":
		var rs []Rule
		if err := call("GET", "/api/rules", nil, &rs); err != nil {
			return die(err)
		}
		return emit(rs, func() { printRules(rs) })
	case "rule":
		if len(positional) == 0 {
			fmt.Fprintln(os.Stderr, "uso: bin/tempo rule add --when … | rule off|on|rm <id>")
			return 2
		}
		switch positional[0] {
		case "add":
			var r Rule
			err := call("POST", "/api/rules", Rule{When: *when, Lender: *lender, Merchant: *merchant, Metric: *metric, Value: *value, Name: *name, Once: *onceFlag}, &r)
			if err != nil {
				return die(err)
			}
			return emit(r, func() { fmt.Printf("✓ regla %s: %s\n", r.ID, r.Name) })
		case "off", "on":
			if len(positional) < 2 {
				fmt.Fprintln(os.Stderr, "uso: bin/tempo rule "+positional[0]+" <id>")
				return 2
			}
			var r Rule
			if err := call("POST", "/api/rules/"+positional[1]+"/enabled", map[string]bool{"enabled": positional[0] == "on"}, &r); err != nil {
				return die(err)
			}
			return emit(r, func() {
				fmt.Printf("✓ %s: %s\n", r.Name, map[bool]string{true: "prendida", false: "apagada"}[r.Enabled])
			})
		case "rm":
			if len(positional) < 2 {
				fmt.Fprintln(os.Stderr, "uso: bin/tempo rule rm <id>")
				return 2
			}
			if err := call("DELETE", "/api/rules/"+positional[1], nil, nil); err != nil {
				return die(err)
			}
			fmt.Println("✓ borrada")
			return 0
		}
		fmt.Fprintf(os.Stderr, "tempo rule: no conozco «%s» (add · on · off · rm)\n", positional[0])
		return 2
	case "goal":
		var g Goal
		if *sales > 0 || *amount > 0 {
			if err := call("POST", "/api/goal", Goal{Month: *month, Sales: *sales, Amount: *amount * 1e6}, &g); err != nil {
				return die(err)
			}
		} else if err := call("GET", "/api/goal?month="+*month, nil, &g); err != nil {
			return die(err)
		}
		return emit(g, func() {
			if g.Sales == 0 && g.Amount == 0 {
				fmt.Printf("Sin meta para %s: bin/tempo goal --sales 5000 --amount 30000 (monto en millones)\n", g.Month)
				return
			}
			fmt.Printf("Meta de %s: %d ventas · $%.0f M\n", g.Month, g.Sales, g.Amount/1e6)
		})
	case "refresh":
		if err := call("POST", "/api/refresh", nil, nil); err != nil {
			return die(err)
		}
		fmt.Println("✓ leyendo ya (bin/tempo status en unos segundos)")
		return 0
	case "watch":
		res, err := http.Get(apiBase() + "/api/stream")
		if err != nil {
			return die(fmt.Errorf("la API de Tempo no contesta en %s", apiBase()))
		}
		defer res.Body.Close()
		fmt.Fprintln(os.Stderr, "escuchando los eventos en vivo (Ctrl-C para salir)…")
		sc := bufio.NewScanner(res.Body)
		for sc.Scan() {
			line := sc.Text()
			if !strings.HasPrefix(line, "data: ") {
				continue
			}
			if *asJSON {
				fmt.Println(strings.TrimPrefix(line, "data: "))
				continue
			}
			var e Event
			if json.Unmarshal([]byte(strings.TrimPrefix(line, "data: ")), &e) == nil {
				printEvents([]Event{e})
			}
		}
		return 0
	}
	return 2
}

// ── cómo se imprime ──

func ago(t time.Time) string {
	if t.IsZero() {
		return "todavía no"
	}
	d := time.Since(t)
	switch {
	case d < time.Minute:
		return fmt.Sprintf("hace %d s", int(d.Seconds()))
	case d < time.Hour:
		return fmt.Sprintf("hace %d min", int(d.Minutes()))
	}
	return t.Format("02/01 15:04")
}

func printState(s State) {
	m := s.Memory
	fmt.Printf("Memoria · %d solicitudes desde %s · %d entidades y %d comercios con nombre · %d eventos\n",
		m.Requests, m.WindowStart.Format("02/01 15:04"), m.Lenders, m.Allieds, m.Events)
	fmt.Printf("          ya habían vendido: %d entidades y %d comercios · lo más nuevo visto: %s\n\n",
		m.SoldLenders, m.SoldAllieds, m.Watermark.Format("02/01 15:04:05"))
	for _, src := range s.Sources {
		state := fmt.Sprintf("%d filas en %.1f s", src.Rows, float64(src.TookMs)/1000)
		if src.Err != "" {
			state = "✗ " + src.Err
		}
		fmt.Printf("  %-34s cada %-6s %-12s %s\n", src.Title, src.Every, ago(src.LastRun), state)
	}
	fmt.Println()
	printMetrics(s.Metrics)
	if len(s.Rules) > 0 {
		fmt.Println()
		printRules(s.Rules)
	}
}

func printMetrics(m Metrics) {
	v := m.Values
	fmt.Printf("Hoy        %4.0f solicitudes · %4.0f ventas   (ayer a esta hora: %.0f · %.0f)\n", v["requests_today"], v["sales_today"], v["requests_yesterday"], v["sales_yesterday"])
	fmt.Printf("Última hora %3.0f solicitudes · %4.0f ventas\n", v["requests_last_hour"], v["sales_last_hour"])
	fmt.Printf("Mes        %4.0f solicitudes · %4.0f ventas\n", v["requests_month"], v["sales_month"])
	list := func(title string, cs []Count) {
		if len(cs) == 0 {
			return
		}
		parts := make([]string, 0, len(cs))
		for _, c := range cs {
			parts = append(parts, fmt.Sprintf("%s %d", c.Name, c.N))
		}
		fmt.Printf("%s %s\n", title, strings.Join(parts, " · "))
	}
	list("Entidades hoy:", m.TopLenders)
	list("Comercios hoy:", m.TopMerchants)
}

var eventMark = map[string]string{"request.created": "·", "sale": "$", "first_sale.lender": "★", "first_sale.merchant": "★", "rule.fired": "!"}

func printEvents(ev []Event) {
	if len(ev) == 0 {
		fmt.Println("(sin eventos)")
		return
	}
	now := time.Now()
	for _, e := range ev {
		mark := eventMark[e.Type]
		if mark == "" {
			mark = "-"
		}
		fmt.Printf("%s %s  %s\n", eventClock(e.At, now), mark, e.Text)
	}
}

// eventClock: la hora del evento, con la fecha delante si no es de hoy. `--type first_sale` mezcla días (la primera
// venta de cada uno puede ser de cualquier día de la ventana) y sólo con la hora no se sabía cuándo fue (2026-12-12).
func eventClock(at, now time.Time) string {
	if y, m, d := at.Date(); now.In(at.Location()).Format("2006-01-02") != fmt.Sprintf("%04d-%02d-%02d", y, int(m), d) {
		return at.Format("02/01 15:04:05")
	}
	return at.Format("15:04:05")
}

func printRules(rs []Rule) {
	if len(rs) == 0 {
		fmt.Println("Sin reglas: bin/tempo rule add --when first-sale --lender Finandina")
		return
	}
	sort.SliceStable(rs, func(i, j int) bool { return rs[i].Enabled && !rs[j].Enabled })
	fmt.Println("Reglas")
	for _, r := range rs {
		state := "●"
		if !r.Enabled {
			state = "○"
		}
		last := "nunca se cumplió"
		if len(r.Fired) > 0 {
			f := r.Fired[len(r.Fired)-1]
			last = fmt.Sprintf("última vez %s (%d)", f.At.Format("02/01 15:04"), len(r.Fired))
		}
		fmt.Printf("  %s %s  %s · %s\n", state, r.ID, r.Name, last)
	}
}
