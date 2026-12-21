package main

// LA CONSOLA DE SENTINEL (`bin/sentinel <comando>`): lo guardado contado en prosa, para el día a día y para un agente.
// Lee `sentinel/.data` directamente —los conteos de 5 minutos SON la trazabilidad— y vuelve a evaluar con las reglas de
// hoy: no depende de que la API esté arriba. Lo único que pide afuera es GitHub (`gh`), para ubicar un despliegue.
//
//	bin/sentinel now                         cómo está producción ahora: lo que pide atención, lo que se sigue, los servicios
//	bin/sentinel day [AAAA-MM-DD]            el día: cuánto entró contra lo normal, qué se salió y cuándo, despliegues y avisos
//	bin/sentinel signal <señal|nombre>       una señal hora por hora, hoy contra lo normal («credifamilia», «merchant:94»)
//	bin/sentinel deploy <repo> [versión]     ¿se dañó algo después de ese despliegue? antes, después y lo normal de esa franja
//
// Todos aceptan --json. Un despliegue sin versión es el último a producción de ese repo.

import (
	"bytes"
	"encoding/json"
	"flag"
	"fmt"
	"math"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"
)

var cliCommands = map[string]bool{"now": true, "day": true, "signal": true, "deploy": true, "ack": true, "schema": true, "cases": true, "rules": true, "verdict": true, "why": true, "month": true, "stages": true, "digest": true, "pack": true, "report": true}

// cliHelp es lo que dicen `bin/sentinel`, `help`, `-h` y `--help`. No arranca nada ni lee nada.
const cliHelp = `sentinel — el vigía de producción, por consola. Sólo lee (ack es lo único que escribe, y va por la API).

  bin/sentinel now [--brief]                cómo está producción ahora: lo que pide atención, lo que se sigue, los servicios;
                                            --brief, el JSON sin las curvas (~14 KB contra ~160 KB de --json): para un agente
  bin/sentinel day [AAAA-MM-DD]             el día: cuánto entró contra lo normal, qué se salió y cuándo, despliegues y avisos
  bin/sentinel signal <señal|nombre>        una señal hora por hora, hoy contra lo normal («credifamilia», «merchant:94»)
  bin/sentinel deploy <repo> [versión] [--hours 2]
                                            ¿se dañó algo después de ese despliegue? Sin versión, el último a producción
  bin/sentinel why <señal> [--prompt]       el porqué de una señal ahora, como hipótesis (le pregunta al modelo de fondo);
                                            con --prompt, lo que recibiría el modelo, sin preguntarle
  bin/sentinel verdict [--make]             el dictamen de la mañana (el último guardado; --make arma el de hoy, ~30 s)
  bin/sentinel cases <señal> [--hours N]    solicitudes de ejemplo de la señal (lee producción)
  bin/sentinel rules <entidad> [--hours N]  qué regla dura rechaza a la entidad, ahora contra antes (lee producción)
  bin/sentinel stages [etapa] [--hours N]   los errores por etapa del recorrido contra lo normal; con una etapa, sus mensajes,
                                            las solicitudes que toca y en qué estado quedaron (lee Loki y producción)
  bin/sentinel digest [AAAA-MM-DD|--all]    el resumen de un día para la memoria (por defecto ayer; --all, los que faltan)
  bin/sentinel pack [--since día] [--out f]         arma el paquete para Gemini (la memoria, el contexto y el código desplegado) y dice cuánto pesa
  bin/sentinel report [--since AAAA-MM-DD]  el informe desde donde quedó el anterior (o desde el día dado): el paquete a Gemini por AI Studio (Chrome con Jarvis); solo, a las 8:30
  bin/sentinel month                        el mes a la fecha contra el mismo tramo del mes anterior, por entidad y comercio (lee producción)
  bin/sentinel schema                       lo que producción tiene y dev ya no: columnas renombradas o borradas
  bin/sentinel ack <señal> [--undo]         reconocer un episodio («ya lo sé»); pide la API arriba

  --json en cualquiera, para un agente (de now, mejor --brief). now, day, signal y deploy leen lo guardado en sentinel/.data: no piden la API.
  El servidor es otra cosa (make sentinel, o el de fondo): sus flags, con bin/sentinel --flags.`

// unknownCommand: qué se escribió y, si se parece a uno, cuál. Una línea: la ayuda entera tapaba el error.
func unknownCommand(cmd string) string {
	msg := fmt.Sprintf("sentinel: no conozco «%s»", cmd)
	for known := range cliCommands {
		if strings.HasPrefix(known, cmd) || strings.HasPrefix(cmd, known) {
			msg += fmt.Sprintf(" (¿%s?)", known)
			break
		}
	}
	return msg + " · bin/sentinel help lista los comandos"
}

// runCLI: un comando de la consola. Devuelve el código de salida.
func runCLI(root string, args []string) int {
	cmd := args[0]
	fs := flag.NewFlagSet(cmd, flag.ContinueOnError)
	asJSON := fs.Bool("json", false, "la salida en JSON (para un agente)")
	brief := fs.Bool("brief", false, "now: el JSON sin las curvas (~10 KB contra ~160 KB), lo que un agente necesita para resumir; implica --json")
	hours := fs.Float64("hours", 2, "deploy: cuántas horas mirar antes y después")
	undo := fs.Bool("undo", false, "ack: deshace el reconocimiento (vuelve a «Pide atención»)")
	makeIt := fs.Bool("make", false, "verdict: armar el de hoy ahora (si no, muestra el último guardado)")
	onlyPrompt := fs.Bool("prompt", false, "why: mostrar lo que recibiría el modelo, sin preguntarle")
	allDays := fs.Bool("all", false, "digest: todos los días que no tienen resumen")
	outPath := fs.String("out", "", "pack: dónde escribir el paquete")
	sinceDay := fs.String("since", "", "pack, report: desde qué día cubrir (AAAA-MM-DD); por defecto, desde donde quedó el último informe")
	var positional []string
	// Los flags pueden ir antes o después de los argumentos.
	rest := args[1:]
	for len(rest) > 0 {
		if err := fs.Parse(rest); err != nil {
			return 2
		}
		rest = fs.Args()
		if len(rest) > 0 {
			positional = append(positional, rest[0])
			rest = rest[1:]
		}
	}
	// ack escribe en el avisador, que vive en la API: va por ella (si no, dos procesos pisarían alerts.json).
	if cmd == "ack" {
		return ackCLI(*undo, positional)
	}
	// cases y rules leen producción en el momento (examples.go): no necesitan lo guardado.
	if cmd == "cases" || cmd == "rules" {
		out, err := casesOrRules(cmd, positional, *hours)
		return printOut(out, err, *asJSON)
	}
	// month lee producción en el momento (month.go); de lo guardado sólo usa lo que se sigue.
	if cmd == "month" {
		out, err := month(openFollowing(filepath.Join(root, "sentinel", ".data")).all())
		return printOut(out, err, *asJSON)
	}
	c, err := openCLI(root)
	if err != nil {
		fmt.Fprintln(os.Stderr, "sentinel:", err)
		return 1
	}
	// stages: sin etapa, las de lo guardado contra lo normal; con una, su detalle leído en el momento (stages.go).
	if cmd == "stages" {
		if len(positional) > 0 {
			h := *hours
			if h == 2 { // lo de partida de --hours es para deploy; para una etapa, 6 horas
				h = 6
			}
			now := time.Now().In(bogota)
			d, err := stageDetail(positional[0], now.Add(-time.Duration(h*float64(time.Hour))), now)
			return printOut(d, err, *asJSON)
		}
		o := c.s.overview(c.rules, c.reach.Truncate(time.Minute))
		return printOut(&StagesReport{At: c.reach.Format(time.RFC3339), Freshness: c.freshness(), List: o.Stages, Stages: stages}, nil, *asJSON)
	}
	// La memoria para Gemini (digest.go).
	switch cmd {
	case "digest":
		deps, err := allDeploys(c.s.root, 40)
		if err != nil {
			fmt.Fprintln(os.Stderr, "sentinel: sin los despliegues:", err)
		}
		dates := positional
		if *allDays {
			dates = c.s.missingDigests(time.Now())
		} else if len(dates) == 0 {
			dates = []string{time.Now().In(bogota).AddDate(0, 0, -1).Format("2006-01-02")}
		}
		for _, d := range dates {
			start := time.Now()
			if err := c.s.saveDigest(c.rules, d, deps); err != nil {
				fmt.Fprintf(os.Stderr, "sentinel: %s: %v\n", d, err)
				continue
			}
			st, _ := os.Stat(filepath.Join(c.s.digestDir(), d+".md"))
			fmt.Printf("%s · %d KB · %.0f s\n", d, st.Size()>>10, time.Since(start).Seconds())
		}
		return 0
	case "pack", "report":
		since := c.s.reportSince(time.Now())
		if *sinceDay != "" {
			d, err := time.ParseInLocation("2006-01-02", *sinceDay, bogota)
			if err != nil {
				fmt.Fprintln(os.Stderr, "sentinel: --since va como AAAA-MM-DD")
				return 2
			}
			since = d
		}
		if cmd == "report" {
			out, info, err := c.s.runReport(c.rules, time.Now(), since)
			if err != nil {
				fmt.Fprintln(os.Stderr, "sentinel:", err)
				return 1
			}
			fmt.Print(info.Text())
			fmt.Println("\nInforme:", out)
			return 0
		}
		path := *outPath
		if path == "" {
			path = filepath.Join(c.s.reportDir(), "packs", time.Now().In(bogota).Format("2006-01-02")+".md")
		}
		info, err := c.s.buildPack(c.rules, path, time.Now(), since)
		return printOut(info, err, *asJSON)
	}
	// verdict y why le preguntan al modelo de segundo plano (verdict.go).
	if cmd == "verdict" || cmd == "why" {
		return verdictCLI(c, cmd, positional, *makeIt, *asJSON, *onlyPrompt)
	}
	var out any
	switch cmd {
	case "now":
		var r *NowReport
		if r, err = c.now(); err == nil {
			out = r
			if *brief {
				out, *asJSON = r.Brief(), true
			}
		}
	case "day":
		date := time.Now().In(bogota).Format("2006-01-02")
		if len(positional) > 0 {
			date = positional[0]
		}
		var d *DayReport
		if d, err = c.day(date); err == nil {
			out = d
			_ = c.saveDay(d)
		}
	case "signal":
		if len(positional) == 0 {
			err = fmt.Errorf("falta la señal: «credifamilia», «lender:24», «merchant:94», «service:legacy-backend»")
			break
		}
		out, err = c.signal(strings.Join(positional, " "))
	case "schema":
		out, err = c.schema()
	case "deploy":
		if len(positional) == 0 {
			err = fmt.Errorf("falta el repo: «legacy-backend», «legacy-application», «pre-approvals-service»…")
			break
		}
		version := ""
		if len(positional) > 1 {
			version = positional[1]
		}
		out, err = c.deploy(positional[0], version, *hours)
	}
	return printOut(out, err, *asJSON)
}

// printOut: la salida de un comando, en texto o en JSON.
func printOut(out any, err error, asJSON bool) int {
	if err != nil {
		fmt.Fprintln(os.Stderr, "sentinel:", err)
		return 1
	}
	if asJSON {
		enc := json.NewEncoder(os.Stdout)
		enc.SetIndent("", "  ")
		_ = enc.Encode(out)
		return 0
	}
	fmt.Print(out.(interface{ Text() string }).Text())
	return 0
}

type cli struct {
	s     *sentinel
	e     evaluator
	rules Rules
	reach time.Time // hasta dónde llega lo guardado
}

func openCLI(root string) (*cli, error) {
	st, err := openStore(filepath.Join(root, "sentinel", ".data"))
	if err != nil {
		return nil, err
	}
	s := &sentinel{root: root, rulesPath: filepath.Join(root, "sentinel", "rules.json"), store: st, follow: openFollowing(st.dir)}
	rules, err := loadRules(s.rulesPath)
	if err != nil {
		return nil, err
	}
	s.loadLast() // los despliegues de la última pasada (para la sensibilidad de después de un despliegue)
	s.loadNames()
	s.loadSavedReleases()
	if s.releases == nil { // nunca se guardaron: se piden ahora (unos segundos)
		s.loadReleases()
	}
	reach := st.reach()
	if reach.IsZero() {
		return nil, fmt.Errorf("no hay nada guardado todavía: `make sentinel` (o `make sentinel ONCE=1`) carga la historia")
	}
	return &cli{s: s, e: s.evaluator(rules), rules: rules, reach: reach.In(bogota)}, nil
}

// La edad de lo guardado, para que nadie lea lo de hace dos horas como lo de ahora.
func (c *cli) freshness() string {
	age := time.Since(c.reach)
	if age < 15*time.Minute {
		return fmt.Sprintf("guardado hasta las %s", c.reach.Format("15:04"))
	}
	return fmt.Sprintf("⚠ lo guardado llega hasta el %s (hace %s): la API no está leyendo producción (`make sentinel-status`)",
		c.reach.Format("02/01 15:04"), fmtDuration(int(age.Minutes())))
}

// ── now ──────────────────────────────────────────────────────────────────────────────────────────────────────────

type NowReport struct {
	At        string    `json:"at"`
	Freshness string    `json:"freshness"`
	All       Subject   `json:"all"`
	Attention []Subject `json:"attention"` // en alerta o para mirar, lo peor primero
	Known     []Subject `json:"known"`     // en alerta o para mirar, pero reconocidos (`bin/sentinel ack`)
	Following []Subject `json:"following"`
	Apps      []App     `json:"apps"`
	Unsent    *Unsent   `json:"unsent,omitempty"` // avisos que no salieron: lo primero que se dice
}

func (c *cli) now() (*NowReport, error) {
	o := c.s.overview(c.rules, c.reach.Truncate(time.Minute))
	o.NewMessages = openMessages(c.s.store.dir).subjects(time.Now()) // lo lleva la API; acá se lee lo que dejó
	r := &NowReport{At: c.reach.Format(time.RFC3339), Freshness: c.freshness(), All: o.All, Apps: o.Apps,
		Unsent: openNotifier(c.s.store.dir).unsent()}
	acked := openNotifier(c.s.store.dir).acked()
	for _, list := range [][]Subject{o.Services, o.Liveness, o.LenderErrors, o.Stages, o.Providers, o.Rejections, o.Funnel, o.NewMessages, o.Lenders, o.Merchants} {
		for _, x := range list {
			if x.State == "alert" || x.State == "warn" {
				if acked[x.Signal] {
					r.Known = append(r.Known, x)
				} else {
					r.Attention = append(r.Attention, x)
				}
			}
			if c.s.follow.has(x.Signal) {
				r.Following = append(r.Following, x)
			}
		}
	}
	sortSubjects(r.Attention)
	return r, nil
}

func (r *NowReport) Text() string {
	var b strings.Builder
	fmt.Fprintf(&b, "Producción · %s\n\n", r.Freshness)
	if u := r.Unsent; u != nil {
		b.WriteString(unsentLine(u) + "\n\n")
	}
	fmt.Fprintf(&b, "Toda la originación: %s · %s\n\n", stateWord(r.All.State), r.All.Why)
	if len(r.Attention) == 0 {
		b.WriteString("Nada fuera de lo normal.\n\n")
	} else {
		fmt.Fprintf(&b, "Pide atención (%d):\n", len(r.Attention))
		for _, x := range r.Attention {
			fmt.Fprintf(&b, "  %s %s — %s\n", mark(x.State), x.Name, x.Why)
		}
		b.WriteString("\n")
	}
	if len(r.Known) > 0 {
		fmt.Fprintf(&b, "Conocidos (reconocidos; vuelven si empeoran) (%d):\n", len(r.Known))
		for _, x := range r.Known {
			fmt.Fprintf(&b, "  %s %s — %s\n", mark(x.State), x.Name, x.Why)
		}
		b.WriteString("\n")
	}
	if len(r.Following) > 0 {
		b.WriteString("Lo que seguís:\n")
		for _, x := range r.Following {
			fmt.Fprintf(&b, "  %s %s%s — %s\n", mark(x.State), x.Name, followedKind(x.Kind), x.Why)
		}
		b.WriteString("\n")
	}
	b.WriteString("Servicios en producción:\n")
	for _, a := range r.Apps {
		version := "sin versión en GitHub"
		if a.Release != nil {
			version = a.Release.Version + " (" + shortAgo(a.Release.At) + ")"
			if !a.Release.OK {
				version += ", ese despliegue FALLÓ"
			}
		}
		errs, lines := "—", "—"
		if a.Errors != nil {
			errs = fmt.Sprintf("%d errores · normal %s", a.Errors.Now.Total, fmtNum(a.Errors.Median))
		}
		if a.Lines != nil {
			lines = fmt.Sprintf("%d líneas · normal %s", a.Lines.Now.Total, fmtNum(a.Lines.Median))
			if a.Lines.Silence != nil {
				lines = "CALLADO: " + a.Lines.Silence.Why
			}
		}
		fmt.Fprintf(&b, "  %s %-30s %-28s %s · %s\n", mark(a.State), a.Service, version, errs, lines)
	}
	return b.String()
}

// followedKind: el rótulo de lo que se sigue en el texto de `now`, porque una entidad y un comercio pueden llamarse
// igual (CREDIMOVIL es las dos cosas, 2026-12-12) y sin rótulo no se sabe cuál es cuál.
func followedKind(kind string) string {
	switch kind {
	case "lender":
		return " (entidad)"
	case "merchant":
		return " (comercio)"
	}
	return ""
}

// ── now --brief ─────────────────────────────────────────────────────────────────────────────────────────────────

// NowBrief: `now --json --brief`, lo que un agente necesita para resumir producción, sin las curvas. El `--json`
// entero pesaba ~163 KB (~40 mil tokens, 2026-12-12) porque cada señal trae sus series del día (`today`, `normal`,
// `samples`…) y cada servicio dos señales enteras; el breve es lo mismo que dice el texto, con las cifras y la clave de
// cada señal para seguir con `signal`, `cases` o `why`. Las curvas, con `signal <señal> --json`.
type NowBrief struct {
	At        string         `json:"at"`
	Freshness string         `json:"freshness"`
	Unsent    *Unsent        `json:"unsent,omitempty"`
	All       BriefSubject   `json:"all"`
	Attention []BriefSubject `json:"attention"` // en alerta o para mirar, lo peor primero
	Known     []BriefSubject `json:"known,omitempty"`
	Following []BriefSubject `json:"following"` // `kind` dice si es entidad (lender) o comercio (merchant)
	Apps      []BriefApp     `json:"apps"`
}

// BriefSubject: una señal sin sus series: el estado, el porqué y lo de ahora contra lo normal.
type BriefSubject struct {
	Signal        Signal `json:"signal"`
	Kind          string `json:"kind"`
	Name          string `json:"name"`
	State         string `json:"state"`
	Why           string `json:"why"`
	WindowMinutes int    `json:"windowMinutes"`
	// Now y Median: lo de la ventana (solicitudes, errores, líneas) y lo normal, sólo en las señales de CONTEO. Las de
	// tasa (pantallas, proveedores, rechazo, embudo) se leen por su porcentaje, que va en «why».
	Now     *int     `json:"now,omitempty"`
	Median  *float64 `json:"median,omitempty"`
	Stake   float64  `json:"stake,omitempty"` // la parte de lo desembolsado en 28 días que mueve
	Shift   *Shift   `json:"shift,omitempty"`
	Silence string   `json:"silence,omitempty"` // el porqué del silencio, si el servicio se calló
	Message string   `json:"message,omitempty"` // el mensaje de error nuevo (`newmsg:`)
	Explain string   `json:"explain,omitempty"` // el porqué del modelo, como hipótesis
}

// BriefApp: un servicio en producción, en una línea: su versión, sus errores y su señal de vida.
type BriefApp struct {
	Service      string  `json:"service"`
	State        string  `json:"state"`
	Version      string  `json:"version,omitempty"`
	DeployedAt   string  `json:"deployedAt,omitempty"`
	DeployFailed bool    `json:"deployFailed,omitempty"`
	Errors       int     `json:"errors"`
	ErrorsMedian float64 `json:"errorsMedian"`
	Lines        int     `json:"lines"`
	LinesMedian  float64 `json:"linesMedian"`
	Silence      string  `json:"silence,omitempty"`
}

func briefSubject(x Subject) BriefSubject {
	b := BriefSubject{Signal: x.Signal, Kind: x.Kind, Name: x.Name, State: x.State, Why: x.Why,
		WindowMinutes: x.WindowMinutes, Shift: x.Shift, Explain: x.Explain}
	if x.Step == nil && x.Out == nil && x.Reject == nil && x.Funnel == nil {
		now, median := x.Now.Total, x.Median
		b.Now, b.Median = &now, &median
	}
	if x.Stake != nil {
		b.Stake = x.Stake.Share
	}
	if x.Silence != nil {
		b.Silence = x.Silence.Why
	}
	if x.Message != nil {
		b.Message = x.Message.Text
	}
	return b
}

func briefSubjects(list []Subject) []BriefSubject {
	out := make([]BriefSubject, 0, len(list))
	for _, x := range list {
		out = append(out, briefSubject(x))
	}
	return out
}

// Brief: el reporte sin series (`now --json --brief`).
func (r *NowReport) Brief() *NowBrief {
	b := &NowBrief{At: r.At, Freshness: r.Freshness, Unsent: r.Unsent, All: briefSubject(r.All),
		Attention: briefSubjects(r.Attention), Known: briefSubjects(r.Known), Following: briefSubjects(r.Following)}
	for _, a := range r.Apps {
		x := BriefApp{Service: a.Service, State: a.State}
		if a.Release != nil {
			x.Version, x.DeployedAt, x.DeployFailed = a.Release.Version, a.Release.At, !a.Release.OK
		}
		if a.Errors != nil {
			x.Errors, x.ErrorsMedian = a.Errors.Now.Total, a.Errors.Median
		}
		if a.Lines != nil {
			x.Lines, x.LinesMedian = a.Lines.Now.Total, a.Lines.Median
			if a.Lines.Silence != nil {
				x.Silence = a.Lines.Silence.Why
			}
		}
		b.Apps = append(b.Apps, x)
	}
	return b
}

// ── day ──────────────────────────────────────────────────────────────────────────────────────────────────────────

// Spell: un tramo en que una señal estuvo fuera de lo normal (sostenido), con su peor momento.
type Spell struct {
	Signal Signal `json:"signal"`
	Name   string `json:"name"`
	From   string `json:"from"`
	To     string `json:"to,omitempty"` // vacío: sigue
	Level  string `json:"level"`        // el peor: alert o warn
	Why    string `json:"why"`          // el porqué del peor momento
}

type DayReport struct {
	Date       string         `json:"date"`
	Freshness  string         `json:"freshness"`
	Through    string         `json:"through"` // hasta qué hora mira (hoy, la hora de lo guardado)
	Requests   DayTotals      `json:"requests"`
	Spells     []Spell        `json:"spells"`
	Deploys    []Deploy       `json:"deploys"`
	Policies   []PolicyChange `json:"policies"` // los cambios de política de las entidades ese día (reject.go)
	Notices    []Notice       `json:"notices"`
	Comparable int            `json:"comparable"` // cuántos días comparables hay para lo normal
}

// DayTotals: lo que entró en el día (hasta `Through`) y lo normal hasta esa misma hora.
type DayTotals struct {
	Total, Approved, Denied int
	Normal                  float64
	Low, High               int
}

func (c *cli) day(date string) (*DayReport, error) {
	start, err := time.ParseInLocation("2006-01-02", date, bogota)
	if err != nil {
		return nil, fmt.Errorf("la fecha va como AAAA-MM-DD: %v", err)
	}
	end := start.AddDate(0, 0, 1)
	if end.After(c.reach) {
		end = c.reach
	}
	if !end.After(start) {
		return nil, fmt.Errorf("no hay nada guardado del %s", date)
	}
	r := &DayReport{Date: date, Freshness: c.freshness(), Through: end.Format(time.RFC3339)}
	minutes := int(end.Sub(start).Minutes())
	if se := c.e.data["all:production"]; se != nil {
		r.Requests = DayTotals{Total: window(se.total, end, minutes), Approved: window(se.approved, end, minutes), Denied: window(se.denied, end, minutes)}
		var xs []float64
		// Los días del mismo tipo que EL DÍA que se resume (start), no que `end`: con el día entero, `end` es la
		// medianoche del siguiente, y el lunes festivo 16/11/2026 se comparaba con días hábiles por ser martes el 17.
		for _, past := range comparable(start, c.rules.BaselineDays, c.e.have) {
			xs = append(xs, float64(window(se.total, past.Add(end.Sub(start)), minutes)))
		}
		r.Comparable = len(xs)
		r.Requests.Normal, r.Requests.Low, r.Requests.High = median(xs), int(quantile(xs, 0.1)), int(quantile(xs, 0.9)+0.5)
	}
	r.Spells = c.spells(start, end)
	for _, d := range c.s.deployList {
		if strings.HasPrefix(d.At, date) {
			r.Deploys = append(r.Deploys, d)
		}
	}
	for _, p := range c.s.policyList {
		if strings.HasPrefix(p.At, date) {
			r.Policies = append(r.Policies, p)
		}
	}
	for _, x := range openNotifier(c.s.store.dir).recent(1000) {
		if t, err := time.Parse(time.RFC3339, x.At); err == nil && t.In(bogota).Format("2006-01-02") == date {
			r.Notices = append(r.Notices, x)
		}
	}
	return r, nil
}

// spells: los tramos fuera de lo normal de [start, end), con una lectura cada `stepMinutes`, como el backtest.
func (c *cli) spells(start, end time.Time) []Spell {
	step := time.Duration(c.rules.StepMinutes) * time.Minute
	var out []Spell
	// En paralelo por señal (replayRange): antes, una por una, el día tardaba 14 s.
	for sig, steps := range c.e.replayRange(start.Add(step), end.Add(time.Nanosecond)) {
		if c.rules.Signals[sig].Ignore {
			continue
		}
		var cur *Spell
		worst := levelOK
		for _, st := range steps {
			switch {
			case st.Level >= levelWarn && cur == nil:
				cur = &Spell{Signal: sig, Name: c.s.subjectName(sig), From: st.At.Format(time.RFC3339), Level: levelName(st.Level), Why: st.Why}
				worst = st.Level
			case st.Level >= levelWarn:
				if st.Level > worst {
					worst, cur.Level, cur.Why = st.Level, levelName(st.Level), st.Why
				}
			case st.Level < levelWarn && cur != nil:
				cur.To = st.At.Format(time.RFC3339)
				out = append(out, *cur)
				cur = nil
			}
		}
		if cur != nil {
			out = append(out, *cur)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].From < out[j].From })
	return out
}

func (r *DayReport) Text() string {
	var b strings.Builder
	day, _ := time.ParseInLocation("2006-01-02", r.Date, bogota)
	through, _ := time.Parse(time.RFC3339, r.Through)
	until := "el día entero"
	if t := through.In(bogota); t.Hour() != 0 || t.Minute() != 0 {
		until = "hasta las " + t.Format("15:04")
	}
	fmt.Fprintf(&b, "Producción · %s (%s) · %s\n\n", spanishDate(day), until, r.Freshness)
	q := r.Requests
	normalWhen := "hasta esta hora"
	if until == "el día entero" {
		normalWhen = "en un día así"
	}
	fmt.Fprintf(&b, "Solicitudes: %d (aprobadas %d · negadas %d). Lo normal %s: %s, casi siempre entre %d y %d (%d días comparables).\n\n",
		q.Total, q.Approved, q.Denied, normalWhen, fmtNum(q.Normal), q.Low, q.High, r.Comparable)
	if len(r.Spells) == 0 {
		b.WriteString("Nada se salió de lo normal.\n\n")
	} else {
		fmt.Fprintf(&b, "Lo que se salió de lo normal (%d):\n", len(r.Spells))
		for _, x := range r.Spells {
			from, _ := time.Parse(time.RFC3339, x.From)
			span := from.In(bogota).Format("15:04") + "–"
			if x.To != "" {
				to, _ := time.Parse(time.RFC3339, x.To)
				span += to.In(bogota).Format("15:04")
			} else {
				span += "sigue"
			}
			fmt.Fprintf(&b, "  %s %-12s %s — %s\n", mark(x.Level), span, x.Name, x.Why)
		}
		b.WriteString("\n")
	}
	if len(r.Deploys) > 0 {
		b.WriteString("Despliegues a producción:\n")
		for _, d := range r.Deploys {
			t, _ := time.Parse(time.RFC3339, d.At)
			ok := ""
			if !d.OK {
				ok = " · FALLÓ"
			}
			fmt.Fprintf(&b, "  %s %s %s%s — %s\n", t.In(bogota).Format("15:04"), d.Repo, d.Version, ok, d.Title)
		}
		b.WriteString("  (¿se dañó algo? bin/sentinel deploy <repo> <versión>)\n\n")
	}
	if len(r.Policies) > 0 {
		b.WriteString("Cambios de política de las entidades:\n")
		for _, p := range r.Policies {
			t, _ := time.Parse(time.RFC3339, p.At)
			fmt.Fprintf(&b, "  %s %s · versión %d\n", t.In(bogota).Format("15:04"), p.Lender, p.Version)
		}
		b.WriteString("  (su rechazo: bin/sentinel signal reject:<id de la entidad>)\n\n")
	}
	if len(r.Notices) > 0 {
		b.WriteString("Avisos (los «sin aviso» quedaron en Sentinel, no llegaron a Cockpit):\n")
		for _, x := range r.Notices {
			t, _ := time.Parse(time.RFC3339, x.At)
			quiet := ""
			if x.Quiet != "" {
				quiet = " (sin aviso: " + x.Quiet + ")"
			}
			fmt.Fprintf(&b, "  %s %s%s · %s\n", t.In(bogota).Format("15:04"), x.Name, quiet, x.Text)
		}
		b.WriteString("\n")
	}
	return b.String()
}

// saveDay: el resumen del día queda escrito en `sentinel/.data/days/<día>.md`, para leerlo sin la consola.
func (c *cli) saveDay(d *DayReport) error {
	dir := filepath.Join(c.s.store.dir, "days")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(dir, d.Date+".md"), []byte("# "+d.Text()), 0o644)
}

// ── signal ───────────────────────────────────────────────────────────────────────────────────────────────────────

type SignalReport struct {
	Freshness string   `json:"freshness"`
	Subject   Subject  `json:"subject"`
	Errors    *Subject `json:"errors,omitempty"` // de una entidad: sus errores en los logs
}

func (c *cli) signal(ref string) (*SignalReport, error) {
	sig, err := c.resolve(ref)
	if err != nil {
		return nil, err
	}
	now := c.reach.Truncate(time.Minute)
	r := &SignalReport{Freshness: c.freshness(), Subject: c.s.subject(c.e, sig, now)}
	if kindOf(sig) == "lender" {
		if errSig := Signal("lerr:" + sig[len("lender:"):]); c.e.data[errSig] != nil {
			x := c.s.subject(c.e, errSig, now)
			r.Errors = &x
		}
	}
	return r, nil
}

// resolve: «lender:24», «merchant:94», «service:x», «logs:x», o un pedazo del nombre (entidades, comercios, servicios).
func (c *cli) resolve(ref string) (Signal, error) {
	if strings.Contains(ref, ":") {
		if c.e.data[ref] == nil {
			return "", fmt.Errorf("no hay nada guardado de %q", ref)
		}
		return ref, nil
	}
	q := foldText(ref)
	var hits []Signal
	for sig := range c.e.data {
		if k := kindOf(sig); k == "lerr" || k == "logs" {
			continue // se llega por la entidad o el servicio
		}
		name := foldText(c.s.subjectName(sig))
		if name == q {
			return sig, nil
		}
		if strings.Contains(name, q) {
			hits = append(hits, sig)
		}
	}
	sort.Slice(hits, func(i, j int) bool { return len(c.s.subjectName(hits[i])) < len(c.s.subjectName(hits[j])) })
	switch len(hits) {
	case 0:
		return "", fmt.Errorf("nada se llama como %q", ref)
	case 1:
		return hits[0], nil
	}
	var names []string
	for _, h := range hits[:min(len(hits), 8)] {
		names = append(names, fmt.Sprintf("%s (%s)", c.s.subjectName(h), h))
	}
	return hits[0], fmt.Errorf("%q es ambiguo: %s", ref, strings.Join(names, ", "))
}

func (r *SignalReport) Text() string {
	var b strings.Builder
	s := r.Subject
	fmt.Fprintf(&b, "%s · %s\n\n%s %s — %s\n", s.Name, r.Freshness, mark(s.State), stateWord(s.State), s.Why)
	if s.Silence != nil {
		fmt.Fprintf(&b, "  callado: %s\n", s.Silence.Why)
	}
	if s.Shift != nil {
		fmt.Fprintf(&b, "  cambio de nivel: ×%s por día (de %s a %s), la última semana contra las anteriores\n", fmtNum(math.Round(s.Shift.Ratio*10)/10), fmtNum(s.Shift.Before), fmtNum(s.Shift.After))
	}
	if s.Kind == "lender" || s.Kind == "merchant" || s.Kind == "all" {
		fmt.Fprintf(&b, "  aprobadas %d · negadas %d en la ventana\n", s.Now.Approved, s.Now.Denied)
	}
	b.WriteString("\n  hora   hoy   lo normal (casi siempre)\n")
	writeHours(&b, s)
	if r.Errors != nil {
		e := r.Errors
		fmt.Fprintf(&b, "\nErrores en los logs que la nombran: %s %s — %s\n\n  hora   hoy   lo normal (casi siempre)\n", mark(e.State), stateWord(e.State), e.Why)
		writeHours(&b, *e)
	}
	return b.String()
}

func writeHours(b *strings.Builder, s Subject) {
	for h := range s.Normal {
		today := "     "
		if h < len(s.Today) {
			today = fmt.Sprintf("%5d", s.Today[h])
		}
		flag := ""
		if h < len(s.Today) && h < len(s.Today)-1 { // la hora en curso todavía se llena
			if v := float64(s.Today[h]); errorKind(s.Signal) && v > s.NormHi[h]*1.5 && v >= 5 {
				flag = "  ↑"
			} else if !errorKind(s.Signal) && v < s.NormLo[h]*0.6 && s.Normal[h] >= 3 {
				flag = "  ↓"
			}
		}
		fmt.Fprintf(b, "  %02dh %s   %6s (%s–%s)%s\n", h, today, fmtNum(s.Normal[h]), fmtNum(math.Round(s.NormLo[h])), fmtNum(math.Round(s.NormHi[h])), flag)
	}
}

// ── deploy ───────────────────────────────────────────────────────────────────────────────────────────────────────

// Change: una señal en la franja de después de un despliegue, contra la de antes y contra lo normal de esa franja.
type Change struct {
	Signal Signal  `json:"signal"`
	Name   string  `json:"name"`
	After  int     `json:"after"`
	Before int     `json:"before"`
	Normal float64 `json:"normal"` // la mediana de la misma franja en los días comparables
	Why    string  `json:"why"`
	score  float64
}

type DeployReport struct {
	Freshness string   `json:"freshness"`
	Repo      string   `json:"repo"`
	Release   Release  `json:"release"`
	From      string   `json:"from"`
	To        string   `json:"to"`
	Complete  bool     `json:"complete"` // ya pasaron las horas pedidas
	Hours     float64  `json:"hours"`
	Worse     []Change `json:"worse"`
	Checked   int      `json:"checked"` // cuántas señales se compararon
	// NewErrors: los mensajes de error del front que aparecen después y no en los 7 días de antes.
	NewErrors     []NewError `json:"newErrors,omitempty"`
	NewErrorsNote string     `json:"newErrorsNote,omitempty"`
	Comparable    int        `json:"comparable"`
}

func (c *cli) deploy(repo, version string, hours float64) (*DeployReport, error) {
	rel, err := findRelease(repo, version)
	if err != nil {
		return nil, err
	}
	at, _ := time.Parse(time.RFC3339, rel.At)
	at = at.In(bogota)
	span := time.Duration(hours * float64(time.Hour))
	to := at.Add(span)
	r := &DeployReport{Freshness: c.freshness(), Repo: repo, Release: *rel, From: at.Format(time.RFC3339), Hours: hours, Complete: !to.After(c.reach)}
	if to.After(c.reach) {
		to = c.reach
	}
	r.To = to.Format(time.RFC3339)
	minutes := int(to.Sub(at).Minutes()) / 5 * 5
	if minutes < 15 {
		return r, fmt.Errorf("el despliegue fue hace %d minutos: todavía no hay con qué comparar", minutes)
	}
	comp := comparable(to, c.rules.BaselineDays, c.e.have)
	r.Comparable = len(comp)
	for sig, se := range c.e.data {
		if c.rules.Signals[sig].Ignore {
			continue
		}
		r.Checked++
		ch := Change{Signal: sig, Name: c.s.subjectName(sig), After: window(se.total, to, minutes), Before: window(se.total, at, minutes)}
		var xs []float64
		for _, past := range comp {
			xs = append(xs, float64(window(se.total, past, minutes)))
		}
		ch.Normal = median(xs)
		ref := math.Max(ch.Normal, float64(ch.Before))
		label := fmt.Sprintf("%s en las %s después; antes %d, lo normal en esa franja %s", "%d", fmtDuration(minutes), ch.Before, fmtNum(ch.Normal))
		switch k := kindOf(sig); {
		case k == "step": // una pantalla del wizard: que caiga la conversión, o que suban los fallos
			rate := func(to time.Time) (float64, int, float64) {
				v, d, f := window(se.approved, to, minutes), window(se.total, to, minutes), window(se.denied, to, minutes)
				r, fr := -1.0, 0.0
				if v > 0 {
					r = math.Min(1, float64(d)/float64(v))
				}
				if d > 0 {
					fr = float64(f) / float64(d)
				}
				return r, v, fr
			}
			ra, va, fa := rate(to)
			rb, _, fb := rate(at)
			var rn, fn []float64
			for _, past := range comp {
				if r, v, f := rate(past); v >= 10 {
					rn = append(rn, r)
					fn = append(fn, f)
				}
			}
			normRate, normFail := median(rn), median(fn)
			fails := window(se.denied, to, minutes)
			switch {
			case va >= stepMinViews && normRate > 0 && ra >= 0 && ra <= 0.6*normRate && (rb < 0 || ra <= 0.75*rb):
				ch.score = normRate / math.Max(ra, 0.01)
				ch.Why = fmt.Sprintf("la enviaron %s de los que la vieron (%d) en las %s después; antes %s, lo normal %s",
					pctText(ra), va, fmtDuration(minutes), pctText(rb), pctText(normRate))
			case fails >= stepMinFails && fa >= 2*math.Max(normFail, 0.01) && fa >= 1.5*math.Max(fb, 0.01):
				ch.score = fa / math.Max(normFail, 0.01)
				ch.Why = fmt.Sprintf("fallaron %s (%d) en las %s después; antes %s, lo normal %s", pctText(fa), fails, fmtDuration(minutes), pctText(fb), pctText(normFail))
			}
		case errorKind(sig): // errores: que suban, con piso
			if ch.After >= max(c.rules.Errors.MinNow, 10)*int(math.Max(1, float64(minutes)/60)) && float64(ch.After) >= 1.5*math.Max(ref, 1) {
				ch.score = float64(ch.After) / math.Max(ref, 1)
				ch.Why = "errores: " + fmt.Sprintf(label, ch.After)
			}
		case k == "logs": // la señal de vida: que casi deje de escribir
			if ch.Normal >= 20 && float64(ch.After) <= 0.1*ch.Normal {
				ch.score = 10
				ch.Why = "casi dejó de escribir: " + fmt.Sprintf(label, ch.After) + " líneas"
			}
		default: // volumen: que caiga contra lo normal Y contra lo de antes
			// Con poco volumen, de 4 a 1 es azar: hace falta que lo normal de la franja sea 10, o que no entre nada donde
			// entraban al menos 5.
			drop := ch.Normal >= 10 && float64(ch.After) <= 0.6*ch.Normal && float64(ch.After) <= 0.6*math.Max(float64(ch.Before), 1)
			if drop || (ch.After == 0 && ch.Normal >= 5 && ch.Before >= 3) {
				ch.score = ch.Normal / math.Max(float64(ch.After), 0.5)
				ch.Why = "entraron " + fmt.Sprintf(label, ch.After)
			}
		}
		if ch.Why != "" {
			r.Worse = append(r.Worse, ch)
		}
	}
	sort.Slice(r.Worse, func(i, j int) bool { return r.Worse[i].score > r.Worse[j].score })
	if cl, err := phClient(); err == nil {
		if r.NewErrors, err = newFrontErrors(cl, at, to, 7); err != nil {
			r.NewErrorsNote = "no se pudieron leer los errores del front: " + err.Error()
		}
	}
	return r, nil
}

func (r *DeployReport) Text() string {
	var b strings.Builder
	from, _ := time.Parse(time.RFC3339, r.From)
	to, _ := time.Parse(time.RFC3339, r.To)
	ok := ""
	if !r.Release.OK {
		ok = " · ese despliegue FALLÓ"
	}
	fmt.Fprintf(&b, "%s %s · desplegado el %s a las %s%s\n%s\n\n", r.Repo, r.Release.Version, spanishDate(from.In(bogota)), from.In(bogota).Format("15:04"), ok, r.Release.URL)
	fmt.Fprintf(&b, "Miro %s–%s contra las mismas horas antes del despliegue y contra esa franja en %d días comparables (%s).\n",
		from.In(bogota).Format("15:04"), to.In(bogota).Format("15:04"), r.Comparable, r.Freshness)
	if !r.Complete {
		fmt.Fprintf(&b, "⚠ Todavía no pasaron las %s horas: es lo que va.\n", fmtNum(r.Hours))
	}
	b.WriteString("\n")
	newErrors := func() {
		if len(r.NewErrors) > 0 {
			fmt.Fprintf(&b, "\nErrores del front NUEVOS (no aparecieron en los 7 días de antes):\n")
			for _, x := range r.NewErrors {
				fmt.Fprintf(&b, "  ✗ %d × %s\n", x.After, x.Message)
			}
		}
		if r.NewErrorsNote != "" {
			fmt.Fprintf(&b, "\n⚠ %s\n", r.NewErrorsNote)
		}
	}
	if len(r.Worse) == 0 {
		fmt.Fprintf(&b, "No se ve nada peor: de %d señales (solicitudes, errores y vida de cada servicio, errores por entidad, pantallas del wizard), ninguna empeoró contra antes y contra lo normal.\n", r.Checked)
		newErrors()
		return b.String()
	}
	fmt.Fprintf(&b, "Empeoró (%d de %d señales):\n", len(r.Worse), r.Checked)
	for _, ch := range r.Worse {
		fmt.Fprintf(&b, "  ✗ %s — %s\n", ch.Name, ch.Why)
	}
	newErrors()
	b.WriteString("\nOjo: que algo empeore después no prueba que lo causó el despliegue. Mirá la señal (bin/sentinel signal …) y sus logs.\n")
	return b.String()
}

// findRelease: un despliegue a producción de un repo en GitHub: el de esa versión, o el último que salió bien.
func findRelease(repo, version string) (*Release, error) {
	// El front: lo que se vio en producción en PostHog (no hay un workflow de GitHub que lo despliegue a la vista).
	if repo == "frontend-monorepo" {
		cl, err := phClient()
		if err != nil {
			return nil, err
		}
		list, err := frontReleases(cl, 60)
		if err != nil {
			return nil, err
		}
		var seen []string
		for i := len(list) - 1; i >= 0; i-- {
			d := list[i]
			seen = append(seen, d.Version)
			if version == "" || d.Version == version || strings.Contains(d.Title, version) {
				return &Release{Version: d.Version, At: d.At, OK: true, URL: d.URL, Title: d.Title}, nil
			}
		}
		if len(seen) == 0 {
			return nil, fmt.Errorf("en PostHog no hay versiones del front vistas en producción (antes de la v1.11.7 los errores no la traían)")
		}
		return nil, fmt.Errorf("no vi %s en producción; las vistas: %s", version, strings.Join(seen, ", "))
	}
	out, err := exec.Command("gh", "run", "list", "--repo", "Creditop-SAS/"+repo, "--limit", "200",
		"--json", "workflowName,headBranch,conclusion,status,createdAt,url,displayTitle").Output()
	if err != nil {
		return nil, fmt.Errorf("GitHub no contestó por %s (¿gh autenticado? ¿así se llama el repo?): %v", repo, err)
	}
	var runs []struct {
		WorkflowName, HeadBranch, Conclusion, Status, CreatedAt, URL, DisplayTitle string
	}
	if err := json.Unmarshal(out, &runs); err != nil {
		return nil, err
	}
	var seen []string
	for _, r := range runs {
		if !prodWorkflow.MatchString(r.WorkflowName) || r.Status != "completed" {
			continue
		}
		seen = append(seen, r.HeadBranch)
		if (version == "" && r.Conclusion == "success") || r.HeadBranch == version {
			t, err := time.Parse(time.RFC3339, r.CreatedAt)
			if err != nil {
				continue
			}
			return &Release{Version: r.HeadBranch, At: t.In(bogota).Format(time.RFC3339), OK: r.Conclusion == "success", URL: r.URL, Title: r.DisplayTitle}, nil
		}
	}
	if len(seen) == 0 {
		return nil, fmt.Errorf("%s no tiene despliegues a producción en sus últimas 200 corridas de GitHub", repo)
	}
	return nil, fmt.Errorf("no encuentro %s %s; los últimos a producción: %s", repo, version, strings.Join(seen[:min(len(seen), 8)], ", "))
}

// ── piezas ───────────────────────────────────────────────────────────────────────────────────────────────────────

// subjectName: el nombre de una señal sin evaluarla (para listas largas).
func (s *sentinel) subjectName(sig Signal) string {
	kind := kindOf(sig)
	key := sig[len(kind)+1:]
	id, _ := strconv.Atoi(key)
	switch kind {
	case "all":
		return "Toda la originación"
	case "lender":
		return nameOr(s.lenderNames, id)
	case "lerr":
		return nameOr(s.lenderNames, id) + " · errores"
	case "stage":
		return "Etapa · " + stageName(key)
	case "merchant":
		return nameOr(s.merchantNames, id)
	case "queue":
		return "Trabajos fallidos de la cola"
	case "logs":
		return key + " · líneas"
	case "jserr":
		return "Errores del front (JavaScript)"
	case "reject":
		return rejectName(s.lenderNames, key)
	case "funnel":
		return funnelName(key)
	case "step":
		id, m := stepParts(sig)
		label := id
		if st := stepByID(id); st != nil {
			label = st.Label
		}
		if m == "" {
			return "Pantalla · " + label
		}
		mid, _ := strconv.Atoi(m)
		return nameOr(s.merchantNames, mid) + " · " + label
	}
	return key
}

// Los nombres de entidades y comercios quedan en `names.json` en cada pasada, para la consola sin la API.
type savedNames struct {
	Lenders   map[int]string `json:"lenders"`
	Merchants map[int]string `json:"merchants"`
}

func (s *sentinel) saveNames() {
	raw, err := json.Marshal(savedNames{s.lenderNames, s.merchantNames})
	if err != nil {
		return
	}
	path := filepath.Join(s.store.dir, "names.json")
	if os.WriteFile(path+".tmp", raw, 0o644) == nil {
		_ = os.Rename(path+".tmp", path)
	}
}

func (s *sentinel) loadNames() {
	raw, err := os.ReadFile(filepath.Join(s.store.dir, "names.json"))
	if err != nil {
		// Antes de la primera pasada que los guarda: los de la última vista (last.json).
		s.lenderNames, s.merchantNames = map[int]string{}, map[int]string{}
		if s.last != nil {
			for _, x := range s.last.Lenders {
				s.lenderNames[x.ID] = x.Name
			}
			for _, x := range s.last.Merchants {
				s.merchantNames[x.ID] = x.Name
			}
		}
		return
	}
	var n savedNames
	if json.Unmarshal(raw, &n) == nil {
		s.lenderNames, s.merchantNames = n.Lenders, n.Merchants
	}
}

var (
	spanishWeekdays = []string{"domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"}
	spanishMonths   = []string{"enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"}
)

func spanishDate(t time.Time) string {
	return fmt.Sprintf("%s %d de %s", spanishWeekdays[t.Weekday()], t.Day(), spanishMonths[t.Month()-1])
}

func foldText(s string) string {
	r := strings.NewReplacer("á", "a", "é", "e", "í", "i", "ó", "o", "ú", "u", "ñ", "n", "ü", "u")
	return r.Replace(strings.ToLower(strings.TrimSpace(s)))
}

func mark(state string) string {
	switch state {
	case "alert":
		return "✗"
	case "warn":
		return "!"
	case "ok":
		return "·"
	}
	return " "
}

func stateWord(state string) string {
	return map[string]string{"alert": "ALERTA", "warn": "para mirar", "ok": "normal", "quiet": "poco volumen"}[state]
}

func shortAgo(iso string) string {
	t, err := time.Parse(time.RFC3339, iso)
	if err != nil {
		return ""
	}
	h := time.Since(t).Hours()
	if h < 48 {
		return fmt.Sprintf("hace %d h", int(h))
	}
	return fmt.Sprintf("hace %d días", int(h/24))
}

// unsentLine: el aviso de que los avisos no están saliendo, para `now` y `make sentinel-status`.
func unsentLine(u *Unsent) string {
	since, _ := time.Parse(time.RFC3339, u.Since)
	line := fmt.Sprintf("⚠ %d avisos no salieron desde %s", u.Count, since.In(bogota).Format("02/01 15:04"))
	if u.Error != "" {
		line += ": " + u.Error
	}
	return line + "\n  (salen juntos en la próxima pasada que pueda avisar; probá con `go run ./sentinel/server -notify-test`)"
}

// ackCLI: `bin/sentinel ack <señal>` reconoce un episodio («ya lo sé»); con --undo lo devuelve. Por la API.
func ackCLI(undo bool, positional []string) int {
	if len(positional) == 0 {
		fmt.Fprintln(os.Stderr, "sentinel: falta la señal, como la da `bin/sentinel now --json` («logs:kyc-gateway-service», «lender:12»)")
		return 2
	}
	sig := positional[0]
	base := "http://127.0.0.1:5211/api/ack"
	var req *http.Request
	if !undo {
		body, _ := json.Marshal(map[string]string{"signal": sig})
		req, _ = http.NewRequest(http.MethodPost, base, bytes.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
	} else {
		req, _ = http.NewRequest(http.MethodDelete, base+"?signal="+url.QueryEscape(sig), nil)
	}
	res, err := (&http.Client{Timeout: 10 * time.Second}).Do(req)
	if err != nil {
		fmt.Fprintln(os.Stderr, "sentinel: la API no contesta en :5211 (`make sentinel-status`):", err)
		return 1
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		var e struct {
			Error string `json:"error"`
		}
		_ = json.NewDecoder(res.Body).Decode(&e)
		fmt.Fprintln(os.Stderr, "sentinel:", e.Error)
		return 1
	}
	if !undo {
		fmt.Printf("%s reconocido: sale de «Pide atención» hasta que se cierre o empeore\n", sig)
	} else {
		fmt.Printf("%s vuelve a «Pide atención»\n", sig)
	}
	return 0
}
