// Ariete: el banco de pruebas de seguridad de Creditop, sólo contra el laboratorio local sellado (Miguel, 2026-12-20:
// «simular ataques para encontrar esas fallas que ahorita hacemos creando scripts», con lo que se ve en vivo y sin
// botones). El plan: tablero/tasks/ariete/task.md.
//
// El servidor mira el candado (`ariete/lock`) y la arena (`ariete/arena`) cada pocos segundos, lo que el sumidero vio
// salir y lo que la consola va dejando en ariete/.runs (la campaña en curso y su actividad), y lo transmite por SSE. La
// interfaz (:5284) sólo lo muestra; lo maneja Claude por `bin/ariete`.
//
//	GET /api/status     el candado (?fresh=1 lo mide en el momento)
//	GET /api/arena      la arena: legacy-application de main en la red sin salida
//	GET /api/egress     lo que el sumidero anotó en la última hora
//	GET /api/campaign   la última campaña (?id= otra)
//	GET /api/campaigns  las campañas guardadas, con su resumen
//	GET /api/probes     las reglas del catálogo (ariete/probes), cada una con su último veredicto
//	GET /api/probes/{id} una regla con su historia: cada corrida, la más nueva primero, con lo que cambió
//	GET /api/activity   lo que pasó desde que arrancó: cambios del candado, de la arena, del sumidero y de las pruebas
//	GET /api/events     SSE: `lock`, `arena`, `replica`, `egress`, `campaign` (la foto entera, en cada cambio), `rules`
//	                    (con las preguntas de negocio) y `note`
package main

import (
	"bytes"
	"creditop/my-tools/replica"

	"context"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"creditop/my-tools/ariete/arena"
	"creditop/my-tools/ariete/lock"
	"creditop/my-tools/ariete/run"
	"creditop/my-tools/lib/launchagent"
)

// Note es un renglón de la actividad: lo que cambió y cuándo.
type Note struct {
	At    string `json:"at"`
	Level string `json:"level"` // info · ok · warn · error
	Text  string `json:"text"`
}

// Destination es un destino de afuera que anotó el sumidero (harness.egress/v1).
type Destination struct {
	Host    string `json:"host"`
	Count   int    `json:"count"`
	Verdict string `json:"verdict"` // known · new · blocked · lookup
	Why     string `json:"why,omitempty"`
	Trapped int    `json:"trapped"`
}

type egressReport struct {
	Since        string        `json:"since"`
	Destinations []Destination `json:"destinations"`
	Error        string        `json:"error,omitempty"`
	At           string        `json:"at"`
}

type event struct {
	kind string
	data []byte
}

type server struct {
	root string
	env  lock.Env

	mu       sync.Mutex
	state    *lock.State
	arena    *arena.State
	campaign *run.Campaign
	rules    *rulesReport
	egress   egressReport
	replica  *replica.Report
	logStamp time.Time // la última modificación de egress.jsonl que se leyó
	notes    []Note
	subs     map[chan event]bool
}

const (
	lockEvery   = 3 * time.Second
	egressEvery = 60 * time.Second // aunque el registro no cambie, la ventana de una hora se corre
	maxNotes    = 200
	arenaEvery  = 5 * time.Second
)

func main() {
	serve := flag.String("serve", "127.0.0.1:5285", "host:puerto de la API")
	flag.Parse()
	root := os.Getenv("MY_TOOLS_ROOT")
	if root == "" {
		root, _ = os.Getwd()
	}
	s := &server{root: root, env: lock.DefaultEnv(root), subs: map[chan event]bool{}}
	ln, err := launchagent.Listen("ariete", *serve)
	if err != nil {
		log.Fatal(err)
	}
	s.note("info", "Ariete arrancó: mira el candado cada 3 s")
	go s.watchLock()
	go s.watchEgress()
	go s.watchArena()
	go s.watchCampaigns()
	go s.watchActivity()
	go s.watchRules()
	go s.watchReplica()
	log.Printf("ariete: API en http://%s", *serve)
	log.Fatal(http.Serve(ln, s.routes()))
}

// watchLock mide el candado y lo transmite. Avisa en la actividad sólo lo que cambió.
func (s *server) watchLock() {
	for {
		st := lock.Evaluate(context.Background(), s.env)
		s.mu.Lock()
		prev := s.state
		s.state = &st
		s.mu.Unlock()
		s.publish("lock", st)
		for _, n := range lockChanges(prev, st) {
			s.note(n.Level, n.Text)
		}
		time.Sleep(lockEvery)
	}
}

// lockChanges dice qué cambió entre dos mediciones, condición por condición.
func lockChanges(prev *lock.State, cur lock.State) []Note {
	var out []Note
	if prev == nil {
		if cur.Sealed {
			return []Note{{Level: "ok", Text: "candado cerrado: el laboratorio está sellado"}}
		}
		for _, c := range cur.Checks {
			if !c.OK {
				out = append(out, Note{Level: "warn", Text: c.Name + ": " + c.Detail})
			}
		}
		return append(out, Note{Level: "error", Text: "candado abierto: no se puede probar"})
	}
	if lock.Same(*prev, cur) {
		return nil
	}
	before := map[string]lock.Check{}
	for _, c := range prev.Checks {
		before[c.ID] = c
	}
	for _, c := range cur.Checks {
		b := before[c.ID]
		switch {
		case b.OK && !c.OK:
			out = append(out, Note{Level: "warn", Text: c.Name + " se cayó: " + c.Detail})
		case !b.OK && c.OK:
			out = append(out, Note{Level: "ok", Text: c.Name + " volvió: " + c.Detail})
		case b.Detail != c.Detail:
			out = append(out, Note{Level: "info", Text: c.Name + ": " + c.Detail})
		}
	}
	if prev.Sealed && !cur.Sealed {
		out = append(out, Note{Level: "error", Text: "candado abierto: una prueba en curso se detendría acá"})
	}
	if !prev.Sealed && cur.Sealed {
		out = append(out, Note{Level: "ok", Text: "candado cerrado: el laboratorio está sellado"})
	}
	return out
}

// watchArena mide la arena y la transmite; avisa cuando se levanta, se cae o se abre.
func (s *server) watchArena() {
	paths := arena.DefaultPaths(s.root)
	for {
		st := arena.Evaluate(context.Background(), s.env, paths)
		s.mu.Lock()
		prev := s.arena
		s.arena = &st
		s.mu.Unlock()
		s.publish("arena", st)
		for _, n := range arenaChanges(prev, st) {
			s.note(n.Level, n.Text)
		}
		time.Sleep(arenaEvery)
	}
}

func arenaChanges(prev *arena.State, cur arena.State) []Note {
	switch {
	case prev == nil && cur.Up && cur.Sealed:
		return []Note{{Level: "ok", Text: "la arena está arriba y sellada: legacy-application de main " + cur.Ref}}
	case prev == nil:
		return nil
	case prev.Sealed && !cur.Sealed && cur.Up:
		return []Note{{Level: "error", Text: "la arena se abrió: " + firstFailing(cur.Checks)}}
	case prev.Up && !cur.Up:
		return []Note{{Level: "info", Text: "la arena se bajó"}}
	case !prev.Sealed && cur.Sealed:
		return []Note{{Level: "ok", Text: "la arena está arriba y sellada: legacy-application de main " + cur.Ref + " en modo " + cur.Env}}
	case prev.Sealed && cur.Sealed && prev.Env != cur.Env:
		return []Note{{Level: "info", Text: "la arena corre ahora en modo " + cur.Env}}
	}
	return nil
}

func firstFailing(cs []lock.Check) string {
	for _, c := range cs {
		if !c.OK {
			return c.Name + ": " + c.Detail
		}
	}
	return ""
}

// watchReplica mira qué base usa el backend local (bin/replica: la de siempre o la réplica de prod o de la
// compartida) y la transmite cuando cambia. Lee archivos chicos: cada 3 s no cuesta nada.
func (s *server) watchReplica() {
	rp := replica.Paths{Root: s.root, BackendDir: s.env.BackendDir}
	var last []byte
	for {
		r := rp.Status()
		key := r
		key.At = time.Time{}
		raw, _ := json.Marshal(key)
		if !bytes.Equal(raw, last) {
			s.mu.Lock()
			prev := s.replica
			s.replica = &r
			s.mu.Unlock()
			s.publish("replica", r)
			for _, n := range replicaChanges(prev, r) {
				s.note(n.Level, n.Text)
			}
			last = raw
		}
		time.Sleep(lockEvery)
	}
}

func replicaChanges(prev *replica.Report, cur replica.Report) []Note {
	switch {
	case prev == nil:
		return nil
	case !cur.Coherent && prev.Coherent:
		return []Note{{Level: "error", Text: "la base no coincide entre el backend, el harness y el conector: bin/replica status"}}
	case prev.Active != cur.Active:
		return []Note{{Level: "info", Text: "la base ahora es " + cur.Label}}
	case cur.Coherent && !prev.Coherent:
		return []Note{{Level: "ok", Text: "la base vuelve a coincidir: " + cur.Label}}
	}
	return nil
}

// rulesReport es el catálogo como lo ve la pantalla: las reglas con su último veredicto. Si un YAML está mal escrito,
// el catálogo no carga y lo dice (la consola tampoco correría nada).
type rulesReport struct {
	Format string     `json:"format"` // ariete.rules/v1
	Rules  []run.Rule `json:"rules"`
	// Questions son las preguntas de negocio (probes/questions.yaml), contestadas y abiertas: la vista «Preguntas».
	Questions []run.Question `json:"questions"`
	Error     string         `json:"error,omitempty"`
}

func (s *server) readRules() rulesReport {
	out := rulesReport{Format: "ariete.rules/v1", Rules: []run.Rule{}, Questions: []run.Question{}}
	cat, err := run.LoadCatalog(filepath.Join(s.root, "ariete", "probes"))
	if err != nil {
		out.Error = err.Error()
		return out
	}
	out.Rules = run.Rules(s.root, cat)
	if cat.Questions != nil {
		out.Questions = cat.Questions
	}
	return out
}

// watchRules manda el catálogo cuando cambia un YAML de ariete/probes o una campaña (un veredicto nuevo).
func (s *server) watchRules() {
	var last string
	for {
		stamp := rulesStamp(filepath.Join(s.root, "ariete", "probes"), run.CampaignsDir(s.root))
		if stamp != last {
			last = stamp
			r := s.readRules()
			s.mu.Lock()
			s.rules = &r
			s.mu.Unlock()
			s.publish("rules", r)
		}
		time.Sleep(time.Second)
	}
}

// rulesStamp resume lo que cambia el catálogo: cada YAML con su fecha y la última campaña con la suya.
func rulesStamp(probes, campaigns string) string {
	var b strings.Builder
	files, _ := filepath.Glob(filepath.Join(probes, "*", "*.yaml"))
	files = append(files, filepath.Join(probes, "fixtures.yaml"), filepath.Join(probes, run.QuestionsFile))
	for _, f := range files {
		if info, err := os.Stat(f); err == nil {
			fmt.Fprintf(&b, "%s %d|", f, info.ModTime().UnixNano())
		}
	}
	if id, err := os.ReadFile(filepath.Join(campaigns, "latest")); err == nil {
		if info, err := os.Stat(filepath.Join(campaigns, strings.TrimSpace(string(id)), "report.json")); err == nil {
			fmt.Fprintf(&b, "%s %d", strings.TrimSpace(string(id)), info.ModTime().UnixNano())
		}
	}
	return b.String()
}

// watchCampaigns manda la foto de la última campaña cada vez que la consola la reescribe (cambia una fase o un
// veredicto).
func (s *server) watchCampaigns() {
	dir := run.CampaignsDir(s.root)
	var lastID string
	var lastStamp time.Time
	for {
		id := ""
		if b, err := os.ReadFile(filepath.Join(dir, "latest")); err == nil {
			id = strings.TrimSpace(string(b))
		}
		if id != "" {
			if info, err := os.Stat(filepath.Join(dir, id, "report.json")); err == nil && (id != lastID || !info.ModTime().Equal(lastStamp)) {
				if c, err := run.LoadCampaign(s.root, id); err == nil {
					lastID, lastStamp = id, info.ModTime()
					s.mu.Lock()
					s.campaign = c
					s.mu.Unlock()
					s.publish("campaign", c)
				}
			}
		}
		time.Sleep(500 * time.Millisecond)
	}
}

// watchActivity sigue ariete/.runs/activity.jsonl, donde escribe la consola, y pasa cada renglón nuevo a la actividad.
// Al arrancar empieza por el final: lo de antes ya está en las campañas.
func (s *server) watchActivity() {
	path := run.ActivityPath(s.root)
	var offset int64 = -1
	for {
		info, err := os.Stat(path)
		switch {
		case err != nil:
			offset = 0
		case offset < 0 || info.Size() < offset: // al arrancar, o si la consola lo rotó
			if offset < 0 {
				offset = info.Size()
			} else {
				offset = 0
			}
		case info.Size() > offset:
			if f, err := os.Open(path); err == nil {
				buf := make([]byte, info.Size()-offset)
				n, _ := f.ReadAt(buf, offset)
				f.Close()
				chunk := buf[:n]
				if i := strings.LastIndexByte(string(chunk), '\n'); i >= 0 {
					offset += int64(i + 1)
					for _, line := range strings.Split(string(chunk[:i]), "\n") {
						var n run.Note
						if json.Unmarshal([]byte(line), &n) == nil && n.Text != "" {
							s.note(levelOf(n.Tone), n.Text)
						}
					}
				}
			}
		}
		time.Sleep(500 * time.Millisecond)
	}
}

// levelOf pasa el tono de la consola (ok · warn · bad · info) al nivel de la actividad (ok · warn · error · info).
func levelOf(tone string) string {
	if tone == "bad" {
		return "error"
	}
	return tone
}

// watchEgress lee el reporte del sumidero cuando su registro cambia, y cada minuto por la ventana.
func (s *server) watchEgress() {
	logPath := filepath.Join(s.root, "harness", ".runs", "egress", "egress.jsonl")
	var last time.Time
	for {
		info, err := os.Stat(logPath)
		stamp := time.Time{}
		if err == nil {
			stamp = info.ModTime()
		}
		s.mu.Lock()
		changed := !stamp.Equal(s.logStamp)
		s.mu.Unlock()
		if changed || time.Since(last) >= egressEvery {
			last = time.Now()
			r := s.readEgress()
			s.mu.Lock()
			old := s.egress
			s.egress, s.logStamp = r, stamp
			s.mu.Unlock()
			s.publish("egress", r)
			for _, n := range egressChanges(old, r) {
				s.note(n.Level, n.Text)
			}
		}
		time.Sleep(2 * time.Second)
	}
}

func (s *server) readEgress() egressReport {
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	r := egressReport{Since: "1h", At: time.Now().Format(time.RFC3339), Destinations: []Destination{}}
	// El reporte sale 1 si hay destinos nuevos o atajados: eso no es un error, el JSON viene igual.
	out, err := s.env.Run(ctx, filepath.Join(s.root, "harness", "bin", "egress"), "report", "--since", "1h", "--json")
	// harness.egress/v1: sus claves siguen en español (la excepción de los contratos del harness, tools/CLAUDE.md).
	var body struct {
		Destinations []Destination `json:"destinos"`
	}
	if jerr := json.Unmarshal([]byte(out), &body); jerr != nil {
		if err == nil {
			err = jerr
		}
		r.Error = "no pude leer el reporte del sumidero: " + firstLine(err.Error())
		return r
	}
	if body.Destinations != nil {
		r.Destinations = body.Destinations
	}
	return r
}

// egressChanges avisa los destinos que aparecieron o que se atajaron de nuevo.
func egressChanges(old, cur egressReport) []Note {
	if cur.Error != "" && old.Error != cur.Error {
		return []Note{{Level: "warn", Text: cur.Error}}
	}
	seen := map[string]Destination{}
	for _, d := range old.Destinations {
		seen[d.Host] = d
	}
	var out []Note
	for _, d := range cur.Destinations {
		b, was := seen[d.Host]
		switch {
		case d.Verdict == "lookup":
		case !was && d.Verdict == "blocked":
			out = append(out, Note{Level: "warn", Text: fmt.Sprintf("el sumidero atajó a %s (×%d)", d.Host, d.Count)})
		case !was && d.Verdict == "new":
			out = append(out, Note{Level: "warn", Text: fmt.Sprintf("algo salió hacia %s, que no está registrado (×%d)", d.Host, d.Count)})
		case !was:
			out = append(out, Note{Level: "info", Text: fmt.Sprintf("salida conocida hacia %s (×%d)", d.Host, d.Count)})
		case d.Count > b.Count && d.Verdict == "blocked":
			out = append(out, Note{Level: "warn", Text: fmt.Sprintf("el sumidero volvió a atajar a %s (×%d en la hora)", d.Host, d.Count)})
		}
	}
	return out
}

func (s *server) note(level, text string) {
	n := Note{At: time.Now().Format(time.RFC3339), Level: level, Text: text}
	s.mu.Lock()
	s.notes = append(s.notes, n)
	if len(s.notes) > maxNotes {
		s.notes = s.notes[len(s.notes)-maxNotes:]
	}
	s.mu.Unlock()
	log.Printf("ariete: [%s] %s", level, text)
	s.publish("note", n)
}

func (s *server) publish(kind string, v any) {
	raw, err := json.Marshal(v)
	if err != nil {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	for ch := range s.subs {
		select {
		case ch <- event{kind, raw}:
		default: // un suscriptor lento pierde un evento; al reconectar pide el estado entero
		}
	}
}

func (s *server) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/status", func(w http.ResponseWriter, r *http.Request) {
		s.mu.Lock()
		st := s.state
		s.mu.Unlock()
		if st == nil || r.URL.Query().Get("fresh") == "1" {
			fresh := lock.Evaluate(r.Context(), s.env)
			st = &fresh
		}
		writeJSON(w, http.StatusOK, st)
	})
	mux.HandleFunc("GET /api/egress", func(w http.ResponseWriter, _ *http.Request) {
		s.mu.Lock()
		r := s.egress
		s.mu.Unlock()
		if r.At == "" {
			r = s.readEgress()
		}
		writeJSON(w, http.StatusOK, r)
	})
	mux.HandleFunc("GET /api/arena", func(w http.ResponseWriter, r *http.Request) {
		s.mu.Lock()
		a := s.arena
		s.mu.Unlock()
		if a == nil {
			fresh := arena.Evaluate(r.Context(), s.env, arena.DefaultPaths(s.root))
			a = &fresh
		}
		writeJSON(w, http.StatusOK, a)
	})
	mux.HandleFunc("GET /api/campaign", func(w http.ResponseWriter, r *http.Request) {
		c, err := run.LoadCampaign(s.root, r.URL.Query().Get("id"))
		if err != nil {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, http.StatusOK, c)
	})
	mux.HandleFunc("GET /api/campaigns", func(w http.ResponseWriter, _ *http.Request) {
		type row struct {
			ID        string      `json:"id"`
			Selection string      `json:"selection"`
			Done      bool        `json:"done"`
			Stopped   string      `json:"stopped,omitempty"`
			Summary   run.Summary `json:"summary"`
		}
		rows := []row{}
		for _, c := range run.ListCampaigns(s.root) {
			rows = append(rows, row{c.ID, c.Selection, c.Done, c.Stopped, c.Summary})
		}
		writeJSON(w, http.StatusOK, rows)
	})
	mux.HandleFunc("GET /api/probes", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, s.readRules())
	})
	mux.HandleFunc("GET /api/probes/{id}", func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		for _, rule := range s.readRules().Rules {
			if rule.ID == id {
				writeJSON(w, http.StatusOK, map[string]any{"format": "ariete.rule/v1", "rule": rule, "history": run.RuleHistory(s.root, id)})
				return
			}
		}
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "no hay una regla con ese id"})
	})
	mux.HandleFunc("GET /api/activity", func(w http.ResponseWriter, _ *http.Request) {
		s.mu.Lock()
		out := append([]Note{}, s.notes...)
		s.mu.Unlock()
		writeJSON(w, http.StatusOK, out)
	})
	mux.HandleFunc("GET /api/events", s.events)
	return onlyLocal(mux)
}

// events es el SSE. Al conectarse manda lo que hay (el candado y el sumidero) y después cada evento.
func (s *server) events(w http.ResponseWriter, r *http.Request) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "sin streaming", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	ch := make(chan event, 64)
	s.mu.Lock()
	s.subs[ch] = true
	var first []event
	if s.state != nil {
		raw, _ := json.Marshal(s.state)
		first = append(first, event{"lock", raw})
	}
	if s.egress.At != "" {
		raw, _ := json.Marshal(s.egress)
		first = append(first, event{"egress", raw})
	}
	if s.arena != nil {
		raw, _ := json.Marshal(s.arena)
		first = append(first, event{"arena", raw})
	}
	if s.campaign != nil {
		raw, _ := json.Marshal(s.campaign)
		first = append(first, event{"campaign", raw})
	}
	if s.rules != nil {
		raw, _ := json.Marshal(s.rules)
		first = append(first, event{"rules", raw})
	}
	if s.replica != nil {
		raw, _ := json.Marshal(s.replica)
		first = append(first, event{"replica", raw})
	}
	s.mu.Unlock()
	defer func() { s.mu.Lock(); delete(s.subs, ch); s.mu.Unlock() }()
	for _, e := range first {
		fmt.Fprintf(w, "event: %s\ndata: %s\n\n", e.kind, e.data)
	}
	flusher.Flush()
	ping := time.NewTicker(20 * time.Second)
	defer ping.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case e := <-ch:
			fmt.Fprintf(w, "event: %s\ndata: %s\n\n", e.kind, e.data)
			flusher.Flush()
		case <-ping.C:
			fmt.Fprint(w, ": ping\n\n")
			flusher.Flush()
		}
	}
}

// onlyLocal frena un pedido cuyo Host no es la Mac: una página de otro origen que resolviera su dominio a 127.0.0.1 no
// puede leer la API (DNS rebinding). Vite reenvía con Host localhost (changeOrigin false).
func onlyLocal(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		host, _, err := net.SplitHostPort(r.Host)
		if err != nil {
			host = r.Host
		}
		if host != "localhost" && host != "127.0.0.1" {
			http.Error(w, "sólo desde la Mac", http.StatusForbidden)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func firstLine(s string) string {
	line, _, _ := strings.Cut(strings.TrimSpace(s), "\n")
	return line
}
