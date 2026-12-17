// tempo — el motor de tiempo de la pantalla de notificaciones (tarea #142, Paneles). Cada cierto tiempo trae de la base
// de producción, por Redash y SÓLO LECTURA, lo que pasó (solicitudes, ventas, lo del mes) y lo guarda EN MEMORIA. Las
// métricas y las reglas leen sólo esa memoria; cada fila nueva es un evento con su hora real, y las reglas («avisame
// cuando Finandina haga su primera venta») avisan por Cockpit.
//
//	go run ./tempo/server -serve 127.0.0.1:5257   la API (y el motor), lo que levanta `make tempo`
//	go run ./tempo/server -once                    una pasada por consola, sin avisar
//	tempo/bin/tempo -install | -uninstall          de fondo, como LaunchAgent (`make tempo-install`)
//	bin/tempo …                                    la consola (cli.go)
package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	connsql "creditop/my-tools/connectors/sql"
	"creditop/my-tools/lib/launchagent"
	"creditop/my-tools/lib/notice"
)

const defaultAddr = "127.0.0.1:5257"

type app struct {
	root     string // la raíz de my-tools (para `bin/sentinel`)
	zone     *time.Location
	mem      *Memory
	rules    *rules
	goals    *goals
	channels *channels // los canales: un programa, su parrilla, sus boletines y sus hitos (channels.go)
	sources  []*Source
	notify   bool // avisar por Cockpit (no con -once)

	srcMu sync.Mutex
	src   connsql.Source

	subMu sync.Mutex
	subs  map[chan Event]bool

	runMu sync.Mutex // una pasada a la vez por fuente (ver runSource)

	snapOnce  sync.Once // las fotos por hora del pasado (timeline.go)
	snapshots *snapshots
	dayOnce   sync.Once // las memorias de un día viejo, traídas a pedido (daymem.go)
	days      *dayMems
}

// source abre la conexión a Redash la primera vez que hace falta (y de nuevo si falló: la VPN puede llegar después).
func (a *app) source() (connsql.Source, error) {
	a.srcMu.Lock()
	defer a.srcMu.Unlock()
	if a.src != nil {
		return a.src, nil
	}
	cfg, _, err := connsql.LoadConfig("prod")
	if err != nil {
		return nil, err
	}
	src, err := connsql.Open(cfg)
	if err != nil {
		return nil, err
	}
	a.src = src
	return src, nil
}

/*
retryWait: cuánto espera una fuente que falló para volver a probar. Antes era un minuto fijo para todas, también las

	de 6 h: con la VPN caída, las ~20 fuentes le pegaban a Redash cada minuto (309 y 707 errores por hora, medido el
	2026-12-17) y competían con Sentinel en su cola. Ahora 1, 2, 4, 8, 16 min… hasta 30, nunca más que su ritmo normal.
*/
func retryWait(every time.Duration, fails int) time.Duration {
	wait := time.Minute << min(max(fails-1, 0), 5)
	return min(wait, 30*time.Minute, max(every, time.Minute))
}

// runSource corre una fuente y anota cómo le fue.
func (a *app) runSource(s *Source, now time.Time) {
	a.runMu.Lock()
	defer a.runMu.Unlock()
	start := time.Now()
	n, err := s.run(a, now)
	s.mu.Lock()
	s.LastRun, s.TookMs, s.Rows, s.Next = now, time.Since(start).Milliseconds(), n, now.Add(s.Every)
	s.Err = ""
	fails := s.fails
	s.fails = 0
	if err != nil {
		s.Err = err.Error()
		s.fails = fails + 1
		s.Next = now.Add(retryWait(s.Every, s.fails))
	}
	s.mu.Unlock()
	if err != nil {
		log.Printf("tempo: %s: %v", s.ID, err)
	}
}

// loop: cada 5 s mira qué fuente toca. Al arrancar corren todas, en orden.
func (a *app) loop(ctx context.Context) {
	for _, s := range a.sources {
		a.runSource(s, time.Now().In(a.zone))
	}
	a.checkMetrics()
	t := time.NewTicker(5 * time.Second)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			ran := false
			for _, s := range a.sources {
				s.mu.Lock()
				due := !time.Now().Before(s.Next)
				s.mu.Unlock()
				if due {
					a.runSource(s, time.Now().In(a.zone))
					ran = true
				}
			}
			if ran {
				a.checkMetrics()
			}
		}
	}
}

// refreshAll corre todas ya (el botón «Leer ahora» y `bin/tempo refresh`).
func (a *app) refreshAll() {
	for _, s := range a.sources {
		a.runSource(s, time.Now().In(a.zone))
	}
	a.checkMetrics()
}

// publish: los eventos nuevos van a las reglas y a quien escucha en vivo.
func (a *app) publish(events []Event) {
	if len(events) == 0 {
		return
	}
	for _, f := range a.rules.onEvents(events) {
		a.announce(f)
	}
	a.broadcast(events)
}

func (a *app) checkMetrics() {
	for _, f := range a.rules.onMetrics(a.mem.metrics(time.Now())) {
		a.announce(f)
	}
}

// announce: una regla se cumplió. Queda como evento y, si corresponde, avisa por Cockpit.
func (a *app) announce(f fired) {
	e := a.mem.addEvent(Event{Type: "rule.fired", At: f.At, Rule: f.Rule.ID, Text: f.Rule.Name + ": " + f.Text})
	a.broadcast([]Event{e})
	if !a.notify {
		return
	}
	if _, err := notice.Send(notice.Notice{App: "tempo", Title: "Tempo · " + f.Rule.Name, Body: f.Text,
		URL: "cockpit://tempo/#/live/rule.fired", Group: "tempo-" + f.Rule.ID, Important: true, Sound: true}); err != nil {
		log.Printf("tempo: el aviso de %s no salió: %v", f.Rule.ID, err)
	}
}

func (a *app) broadcast(events []Event) {
	a.subMu.Lock()
	defer a.subMu.Unlock()
	for ch := range a.subs {
		for _, e := range events {
			select {
			case ch <- e:
			default: // un cliente lento pierde eventos antes que frenar al motor
			}
		}
	}
}

// State: todo lo que la interfaz y la consola necesitan, en una sola respuesta.
type State struct {
	Now    time.Time `json:"now"`    // el momento que se muestra: ahora, o el elegido en la línea de tiempo
	Live   bool      `json:"live"`   // es ahora, no un momento del pasado
	From   time.Time `json:"from"`   // hasta dónde llega la memoria (un mes): más atrás, la memoria de ese día
	Origin time.Time `json:"origin"` // el primer mes con solicitudes: hasta dónde se puede volver atrás
	// Milestones: los hitos hasta ese momento, como eventos: lo que corta la pantalla (milestones.go, levels.go, reach.go)
	Milestones []Event `json:"milestones"`
	// Stories: lo que ya pasó, contado (stories.go): el año, hace un año y cómo empezó
	Stories Stories `json:"stories"`
	// Promos: los sucesos del día que disparan una propaganda en la TV (promos.go)
	Promos []Promo `json:"promos"`
	// Snapshots: cuántas fotos del pasado hay listas y cuántas faltan por precargar (timeline.go)
	Snapshots *SnapshotsInfo `json:"snapshots,omitempty"`
	// Snapshot: en un momento del pasado, si la foto de atención y cartera de esa hora ya está (timeline.go)
	Snapshot    *SnapshotView     `json:"snapshot,omitempty"`
	Memory      MemoryInfo        `json:"memory"`
	Sources     []SourceView      `json:"sources"`
	Metrics     Metrics           `json:"metrics"`
	Rules       []Rule            `json:"rules"`
	Events      []Event           `json:"events"`
	Board       Board             `json:"board"`
	Goal        *Goal             `json:"goal,omitempty"` // la meta de este mes, si se cargó
	Firsts      []Event           `json:"firsts"`         // las primeras ventas de la memoria (no se pierden entre los demás eventos)
	Kinds       map[string]string `json:"kinds"`
	MetricNames map[string]string `json:"metricNames"`
}

func (a *app) state(n int, at time.Time) State {
	views := make([]SourceView, 0, len(a.sources))
	for _, s := range a.sources {
		views = append(views, s.view())
	}
	real := time.Now().In(a.zone)
	live := at.IsZero() || !at.Before(real.Add(-30*time.Second))
	upTo := time.Time{}
	if live {
		at = real
	} else {
		upTo = at
	}
	var goal *Goal
	if g, ok := a.goals.get(at.In(a.zone).Format("2006-01")); ok {
		goal = &g
	}
	info := a.mem.info()
	board := a.mem.boardView()
	mem := a.mem
	// más atrás que la memoria (un mes): la memoria de ese día, traída a pedido (daymem.go)
	var dayErr error
	if !live && at.Before(info.WindowStart.AddDate(0, 0, 1)) {
		if dm, err := a.dayMemory(at); err == nil {
			mem = dm
			a.prefetchDays(at) // los días de al lado, de fondo (day_memory.go)
		} else {
			dayErr = err
		}
	}
	metrics := mem.metrics(at)
	// la memoria de un día viejo sólo tiene ese día y el anterior: los días anteriores del mes, de la actividad diaria
	if mem != a.mem && metrics.Extra != nil {
		if o := a.origin(); !o.IsZero() {
			if act, err := a.activityDaily(o); err == nil {
				first := time.Date(at.In(a.zone).Year(), at.In(a.zone).Month(), 1, 0, 0, 0, 0, a.zone)
				for i := range metrics.Extra.MonthDays[:max(0, len(metrics.Extra.MonthDays)-1)] {
					if k := int(first.AddDate(0, 0, i).Sub(act.From).Hours() / 24); k >= 0 && k < len(act.Sales) {
						metrics.Extra.MonthDays[i] = act.Sales[k]
					}
				}
			}
		}
	}
	origin := info.WindowStart
	if len(board.Months) > 0 {
		if t, err := time.ParseInLocation("2006-01", board.Months[0].Month, a.zone); err == nil {
			origin = t
		}
	}
	var sv *SnapshotView
	if !live {
		snap, view := a.snapshotFor(at)
		sv = &view
		board.Attention, board.Portfolio = nil, nil
		if snap != nil {
			board.Attention, board.Portfolio = snap.Attention, snap.Portfolio
			// lo del mes: la memoria lo lleva a ese momento sólo dentro del mes en curso; para otro mes, la foto lo trae
			if mc := snap.Month; mc != nil && metrics.MonthPartial {
				metrics.Values["requests_month"], metrics.Values["sales_month"], metrics.Values["sales_amount_month"] = float64(mc.Requests), float64(mc.Sales), mc.Amount
				metrics.MonthPartial = false
			}
			if y := snap.Year; y != nil {
				board.Year, board.TopLenders, board.TopMerchants = at.In(a.zone).Year(), y.TopLenders, y.TopMerchants
				board.Months, board.Race, board.Lives = y.Months, y.Race, y.Lives
			}
		} else { // sin foto todavía: lo del año no se muestra el de ahora como si fuera el de entonces
			board.TopLenders, board.TopMerchants, board.Months, board.Race, board.Lives = nil, nil, nil, nil, nil
		}
	}
	if dayErr != nil && sv != nil && sv.Err == "" {
		sv.Err = dayErr.Error()
	}
	si := a.snapshotsInfo()
	return State{Promos: mem.promosAt(at), Milestones: milestonesAt(a.mem.boardView(), at), Stories: a.storiesAt(at), Snapshot: sv, Snapshots: &si, Now: at.In(a.zone), Live: live, From: info.WindowStart.AddDate(0, 0, 1), Origin: origin, Goal: goal, Memory: info, Sources: views,
		Metrics: metrics, Rules: a.rules.all(), Events: mem.eventsUpTo(n, "", upTo), Board: board,
		Firsts: firstsAt(mem.eventsUpTo(20, "first_sale", upTo), board.FirstSales, at), Kinds: ruleKinds, MetricNames: metricNames}
}

// atParam: el momento pedido en la línea de tiempo (?at=<milisegundos>), o cero para «ahora».
func atParam(r *http.Request) time.Time { return atParamNamed(r, "at") }

// atParamNamed: un momento en milisegundos en el parámetro `name`, o cero.
func atParamNamed(r *http.Request, name string) time.Time {
	ms, err := strconv.ParseInt(r.URL.Query().Get(name), 10, 64)
	if err != nil || ms <= 0 {
		return time.Time{}
	}
	return time.UnixMilli(ms)
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func fail(w http.ResponseWriter, code int, err error) {
	writeJSON(w, code, map[string]string{"error": err.Error()})
}

func (a *app) routes() *http.ServeMux {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/state", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, a.state(atoiOr(r.URL.Query().Get("n"), 80), atParam(r)))
	})
	mux.HandleFunc("GET /api/metrics", func(w http.ResponseWriter, r *http.Request) {
		at := atParam(r)
		if at.IsZero() {
			at = time.Now()
		}
		writeJSON(w, http.StatusOK, a.mem.metrics(at))
	})
	mux.HandleFunc("GET /api/markers", func(w http.ResponseWriter, r *http.Request) {
		from := atParamNamed(r, "from")
		if from.IsZero() {
			from = a.mem.info().WindowStart
		}
		writeJSON(w, http.StatusOK, a.markersFrom(from))
	})
	// GET /api/activity/history: toda la historia hora por hora (hasta ayer), para que la barra no pregunte al hacer scroll
	mux.HandleFunc("GET /api/activity/history", func(w http.ResponseWriter, r *http.Request) {
		act := historyActivity()
		if act == nil {
			writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "la actividad de la historia todavía está cargando"})
			return
		}
		writeJSON(w, http.StatusOK, act)
	})
	mux.HandleFunc("GET /api/activity", func(w http.ResponseWriter, r *http.Request) {
		info := a.mem.info()
		// ?from=<ms>&to=<ms>&step=60: las horas de un tramo (una semana vieja de la barra), de la base
		if from, to := atParamNamed(r, "from"), atParamNamed(r, "to"); !from.IsZero() && !to.IsZero() && r.URL.Query().Get("step") == "60" {
			act, err := a.activityHourly(from, to)
			if err != nil {
				writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
				return
			}
			writeJSON(w, http.StatusOK, act)
			return
		}
		// ?from=<ms>: más atrás que la memoria, por día desde la base (un año, o desde el origen)
		if from := atParamNamed(r, "from"); !from.IsZero() && from.Before(info.WindowStart.AddDate(0, 0, 1)) {
			act, err := a.activityDaily(from)
			if err != nil {
				writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
				return
			}
			writeJSON(w, http.StatusOK, act)
			return
		}
		writeJSON(w, http.StatusOK, a.mem.activity(info.WindowStart.AddDate(0, 0, 1), time.Now(), time.Duration(atoiOr(r.URL.Query().Get("step"), 30))*time.Minute))
	})
	mux.HandleFunc("GET /api/events", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, a.mem.recentEvents(atoiOr(r.URL.Query().Get("n"), 50), r.URL.Query().Get("type")))
	})
	// GET /api/day?d=today|yesterday — las solicitudes del día para reproducirlo (el estanque), de la memoria.
	mux.HandleFunc("GET /api/day", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, a.mem.day(r.URL.Query().Get("d"), time.Now()))
	})
	// GET /api/goal[?month=2026-11] · POST /api/goal {"month","sales","amount"}: la meta del mes, cargada a mano.
	mux.HandleFunc("GET /api/goal", func(w http.ResponseWriter, r *http.Request) {
		m := r.URL.Query().Get("month")
		if m == "" {
			m = time.Now().In(a.zone).Format("2006-01")
		}
		g, _ := a.goals.get(m)
		g.Month = m
		writeJSON(w, http.StatusOK, g)
	})
	mux.HandleFunc("GET /api/channels", func(w http.ResponseWriter, r *http.Request) { writeJSON(w, http.StatusOK, a.channels.all()) })
	mux.HandleFunc("PUT /api/channels", func(w http.ResponseWriter, r *http.Request) {
		var list []Channel
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(&list); err != nil {
			fail(w, http.StatusBadRequest, err)
			return
		}
		if err := a.channels.set(list); err != nil {
			fail(w, http.StatusBadRequest, err)
			return
		}
		writeJSON(w, http.StatusOK, a.channels.all())
	})
	mux.HandleFunc("POST /api/goal", func(w http.ResponseWriter, r *http.Request) {
		var body Goal
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2<<10)).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, err)
			return
		}
		g, err := a.goals.set(body, time.Now().In(a.zone))
		if err != nil {
			fail(w, http.StatusBadRequest, err)
			return
		}
		writeJSON(w, http.StatusOK, g)
	})
	mux.HandleFunc("GET /api/rules", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, a.rules.all())
	})
	mux.HandleFunc("POST /api/rules", func(w http.ResponseWriter, r *http.Request) {
		var body Rule
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8<<10)).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, err)
			return
		}
		rule, err := a.rules.add(body, time.Now().In(a.zone))
		if err != nil {
			fail(w, http.StatusBadRequest, err)
			return
		}
		a.checkMetrics()
		writeJSON(w, http.StatusOK, rule)
	})
	mux.HandleFunc("DELETE /api/rules/{id}", func(w http.ResponseWriter, r *http.Request) {
		if err := a.rules.remove(r.PathValue("id")); err != nil {
			fail(w, http.StatusNotFound, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
	})
	mux.HandleFunc("POST /api/rules/{id}/enabled", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Enabled bool `json:"enabled"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<10)).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, err)
			return
		}
		rule, err := a.rules.setEnabled(r.PathValue("id"), body.Enabled)
		if err != nil {
			fail(w, http.StatusNotFound, err)
			return
		}
		writeJSON(w, http.StatusOK, rule)
	})
	mux.HandleFunc("POST /api/refresh", func(w http.ResponseWriter, r *http.Request) {
		go a.refreshAll()
		writeJSON(w, http.StatusAccepted, map[string]bool{"ok": true})
	})
	// GET /api/stream — los eventos en vivo (SSE): cada uno apenas entra a la memoria.
	mux.HandleFunc("GET /api/stream", func(w http.ResponseWriter, r *http.Request) {
		flusher, ok := w.(http.Flusher)
		if !ok {
			fail(w, http.StatusInternalServerError, errors.New("sin streaming"))
			return
		}
		w.Header().Set("Content-Type", "text/event-stream")
		w.Header().Set("Cache-Control", "no-cache")
		ch := make(chan Event, 256)
		a.subMu.Lock()
		a.subs[ch] = true
		a.subMu.Unlock()
		defer func() { a.subMu.Lock(); delete(a.subs, ch); a.subMu.Unlock() }()
		fmt.Fprint(w, ": tempo\n\n")
		flusher.Flush()
		ping := time.NewTicker(25 * time.Second)
		defer ping.Stop()
		for {
			select {
			case <-r.Context().Done():
				return
			case e := <-ch:
				b, _ := json.Marshal(e)
				fmt.Fprintf(w, "event: tempo\ndata: %s\n\n", b)
				flusher.Flush()
			case <-ping.C:
				fmt.Fprint(w, ": ping\n\n")
				flusher.Flush()
			}
		}
	})
	return mux
}

func atoiOr(s string, def int) int {
	var n int
	if _, err := fmt.Sscanf(s, "%d", &n); err != nil || n <= 0 {
		return def
	}
	if n > maxEvents {
		n = maxEvents
	}
	return n
}

func agent(root, serve string) launchagent.Agent {
	return launchagent.Agent{Label: "com.creditop.tempo", Args: []string{"-serve", serve}, Root: root, Log: "tempo.log"}
}

func main() {
	if len(os.Args) > 1 && !strings.HasPrefix(os.Args[1], "-") {
		os.Exit(runCLI(os.Args[1:]))
	}
	serve := flag.String("serve", defaultAddr, "dónde escucha la API")
	once := flag.Bool("once", false, "una pasada por consola, sin avisar")
	install := flag.Bool("install", false, "dejarlo de fondo (LaunchAgent)")
	uninstall := flag.Bool("uninstall", false, "sacarlo de fondo")
	status := flag.Bool("status", false, "¿corre de fondo?")
	flag.Parse()

	root := os.Getenv("MY_TOOLS_ROOT")
	if root == "" {
		root, _ = os.Getwd()
	}
	exitOn := func(err error) {
		if err != nil {
			fmt.Fprintln(os.Stderr, "tempo:", err)
			os.Exit(1)
		}
	}
	switch {
	case *install:
		exitOn(agent(root, *serve).Install())
		return
	case *uninstall:
		exitOn(agent(root, *serve).Uninstall())
		return
	case *status:
		fmt.Println(agent(root, *serve).Status())
		return
	}

	zone, err := time.LoadLocation("America/Bogota")
	exitOn(err)
	rs, err := openRules(filepath.Join(root, "tempo", ".data"))
	exitOn(err)
	gs, err := openGoals(filepath.Join(root, "tempo", ".data"))
	exitOn(err)
	channelStore, err := openChannels(filepath.Join(root, "tempo", ".data"))
	exitOn(err)
	openMoments(filepath.Join(root, "tempo", ".data"))         // los momentos de los hitos que ya se buscaron (moments_store.go)
	openActivityHistory(filepath.Join(root, "tempo", ".data")) // las montañitas de la barra, hora por hora (activity_history.go)
	openPaceDays(filepath.Join(root, "tempo", ".data"))        // el ritmo de cada fecha, para lo normal de un día viejo (pace_days.go)
	openRequestDays(filepath.Join(root, "tempo", ".data"))     // las solicitudes de cada fecha, para armar un día viejo sin consultar (request_days.go)
	a := &app{channels: channelStore, root: root, zone: zone, mem: newMemory(zone, time.Now()), rules: rs, goals: gs, sources: sources(), notify: !*once, subs: map[chan Event]bool{}}

	if *once {
		a.refreshAll()
		printState(a.state(15, time.Time{}))
		return
	}
	ln, err := launchagent.Listen("tempo", *serve)
	exitOn(err)
	go a.loop(context.Background())
	a.startPastWorker() // el pasado en disco, de fondo (request_days.go)
	go func() {         // las fotos del pasado se precargan de fondo desde que arranca (timeline.go)
		s := a.snaps()
		s.mu.Lock()
		a.startSnapshotWorker(s)
		s.mu.Unlock()
	}()
	log.Printf("tempo: escuchando en %s", *serve)
	log.Fatal(http.Serve(ln, a.routes()))
}
