// sentinel es la API del vigía de producción. Guarda la historia de producción en bloques de 5 minutos (sentinel/.data,
// fuera de git: la carga inicial de 4 semanas se pide una vez), cada pocos minutos pide sólo lo que falta, y dice por
// entidad, comercio, servicio y cola si la última hora se salió de lo normal de los días comparables (stats.go).
//
//	go run ./sentinel/server -serve 127.0.0.1:5211     la API (`make sentinel` la levanta con la interfaz)
//	go run ./sentinel/server -once                    carga lo que falte, una pasada, y el resumen
//	go run ./sentinel/server -chronos 7               el pronóstico (Timestral-209M) en modo sombra contra las reglas, 7 días
//	go run ./sentinel/server -backtest 7              cuántas veces habrían sonado las reglas en los últimos 7 días
//	make sentinel-install                             la deja corriendo de fondo (LaunchAgent): mide aunque nada esté abierto
//
// Sólo escucha en 127.0.0.1 y sólo LEE producción: cada consulta pasa por la guarda de sólo lectura del conector.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// ── lo que contesta la API ─────────────────────────────────────────────────────────────────────────────────────

type Window struct {
	Total    int `json:"total"`
	Approved int `json:"approved"`
	Denied   int `json:"denied"`
}

type Sample struct {
	Date string `json:"date"`
	N    int    `json:"n"`
}

// Subject es una señal con su última hora, lo normal, el veredicto y la curva del día.
type Subject struct {
	Signal Signal `json:"signal"`
	Kind   string `json:"kind"` // all · lender · merchant · service · queue
	ID     int    `json:"id"`
	Name   string `json:"name"`
	// WindowMinutes: cuánto mira hacia atrás `now` (y lo normal): una hora, o más para lo que se sigue y es chico.
	WindowMinutes int      `json:"windowMinutes"`
	Now           Window   `json:"now"`
	Median        float64  `json:"median"`
	Low           int      `json:"low"`  // percentil 10 de los días comparables
	High          int      `json:"high"` // percentil 90
	Spread        float64  `json:"spread"`
	Z             float64  `json:"z"`
	Samples       []Sample `json:"samples"`
	State         string   `json:"state"` // alert · warn · ok · quiet (sostenido)
	Raw           string   `json:"raw"`   // el nivel de ahora, sin sostener
	Why           string   `json:"why"`
	// Shift: si el nivel diario cambió y se quedó (×2 o la mitad, la última semana contra las anteriores).
	Shift *Shift `json:"shift,omitempty"`
	// Silence (sólo `logs:`): desde cuándo el servicio no escribe, si pasa del silencio más largo de la historia.
	Silence *Silence `json:"silence,omitempty"`
	// Step (sólo `step:`): la conversión y los fallos de la pantalla en la ventana.
	Step *StepEval `json:"step,omitempty"`
	// Out (sólo `out:`): las llamadas y las fallas de un proveedor externo en la ventana.
	Out *OutEval `json:"out,omitempty"`
	// Reject (sólo `reject:`): las ofertas y los rechazos de una entidad CreditopX en la ventana, y su tasa de siempre.
	Reject *RejectEval `json:"reject,omitempty"`
	// Funnel (sólo `funnel:`): una conversión del embudo del backend en la ventana, y la de siempre.
	Funnel *FunnelEval `json:"funnel,omitempty"`
	// Stake: lo que pesa en lo desembolsado de los últimos 28 días (stake.go). Ordena lo que pide atención.
	Stake *Stake `json:"stake,omitempty"`
	// Message (sólo `newmsg:`): el mensaje de error nuevo.
	Message *MsgView `json:"message,omitempty"`
	// Explain: el porqué que escribió el modelo al pasar a alerta (verdict.go), como hipótesis.
	Explain string `json:"explain,omitempty"`
	// Acked: el episodio está reconocido («ya lo sé»): la interfaz lo pasa a «Conocidos» hasta que se cierre o empeore.
	Acked bool `json:"acked,omitempty"`
	// La proporción de negadas sobre lo que terminó: se muestra, no alerta. Lo de hoy todavía no terminó de avanzar
	// (una solicitud se aprueba o se niega horas después), así que compararla con días ya asentados engaña.
	DeniedRate float64 `json:"deniedRate"`
	// Por hora del día (0–23): hoy hasta ahora, y la mediana y los percentiles 10 y 90 de los días comparables.
	Today  []int     `json:"today"`
	Normal []float64 `json:"normal"`
	NormLo []float64 `json:"normalLow"`
	NormHi []float64 `json:"normalHigh"`
}

type History struct {
	Days int    `json:"days"`
	From string `json:"from"`
}

type Overview struct {
	CheckedAt  string    `json:"checkedAt"`
	WindowFrom string    `json:"windowFrom"`
	WindowTo   string    `json:"windowTo"`
	Source     string    `json:"source"`
	All        Subject   `json:"all"`
	Lenders    []Subject `json:"lenders"`
	Merchants  []Subject `json:"merchants"`
	Services   []Subject `json:"services"` // los errores de Loki y la cola
	Liveness   []Subject `json:"liveness"` // todas las líneas de Loki por servicio: si deja de escribir, se cayó
	// LenderErrors: los errores en los logs que nombran a una entidad (preapprovals-service y legacy-backend).
	LenderErrors []Subject `json:"lenderErrors"`
	// Stages: los errores por etapa del recorrido (`stage:identity`), en el orden del recorrido (stages.go).
	Stages []Subject `json:"stages"`
	// StageList: las etapas con su descripción y sus proveedores, para la interfaz.
	StageList []Stage `json:"stageList"`
	// Steps: las pantallas del wizard (PostHog), en todo el wizard (`step:otp`) y por comercio (`step:otp@94`).
	Steps []Subject `json:"steps"`
	// Providers: los proveedores externos a los que llama legacy-backend (`out:experian`), por su tasa de falla.
	Providers []Subject `json:"providers"`
	// Rejections: el rechazo de las entidades CreditopX (`reject:6`, `reject:all`), por su tasa (reject.go).
	Rejections []Subject `json:"rejections"`
	// Funnel: el embudo del backend (`funnel:profiled`, `funnel:selected`): de las que entran, cuántas siguen (funnel.go).
	Funnel []Subject `json:"funnel"`
	// Verdict: el dictamen de la mañana más reciente (verdict.go), o nil.
	Verdict    *Verdict `json:"verdict,omitempty"`
	RejectNote string   `json:"rejectNote,omitempty"`
	// Policies: los cambios de política de las entidades (lender_rules_snapshots), del más nuevo al más viejo: se
	// marcan como los despliegues.
	Policies []PolicyChange `json:"policies"`
	// NewMessages: los mensajes de error que no estaban en los 7 días anteriores (messages.go). MessagesNote: si todavía
	// se están aprendiendo, o si Loki no contestó.
	NewMessages  []Subject `json:"newMessages"`
	MessagesNote string    `json:"messagesNote,omitempty"`
	StepsNote    string    `json:"stepsNote,omitempty"`
	Apps         []App     `json:"apps"` // los servicios en producción: su versión, sus errores y su señal de vida
	LogsNote     string    `json:"logsNote,omitempty"`
	Deploys      []Deploy  `json:"deploys"`
	// DeploysNote: la lista de despliegues o las versiones no se pudieron leer (gh, PostHog). Sin esto, una lectura
	// fallida se veía igual que «ninguno en los últimos días».
	DeploysNote string   `json:"deploysNote,omitempty"`
	History     History  `json:"history"`
	Rules       Rules    `json:"rules"`
	Seconds     float64  `json:"seconds"`
	Notices     []Notice `json:"notices"`          // los últimos avisos mandados
	Unsent      *Unsent  `json:"unsent,omitempty"` // los avisos que no salieron y esperan: la interfaz lo muestra arriba
	Gaps        []Gap    `json:"gaps,omitempty"`   // los tramos sin mirar de hoy y ayer: la curva los sombrea
}

// ── la carga: inicial (los días que falten) y en cada pasada (las últimas horas) ───────────────────────────────

type sentinel struct {
	root, rulesPath string
	store           *store
	mu              sync.Mutex
	verdicts        verdictState
	last            *Overview
	err             string
	running         bool
	loading         string
	fromDisk        bool       // la vista de arranque salió de last.json
	notifier        *notifier  // sólo en la API que escucha: la pasada por consola no avisa
	msgs            *msgStore  // los mensajes de error nuevos (messages.go); nil fuera de la API
	dayMu           sync.Mutex // el resumen de hoy para la línea del día (GET /api/day), con 10 minutos de caché
	dayAt           time.Time
	dayCache        *DayReport
	follow          *following
	releases        map[string]Release // el último despliegue a producción por repo (services.go)
	releasesAt      time.Time
	daysAt          time.Time // el último resumen del día escrito
	lenderNames     map[int]string
	lenderSlugs     map[string]int // el slug de cada entidad → su id (los errores de preapprovals la nombran así)
	merchantNames   map[int]string
	namesAt         time.Time
	deployList      []Deploy
	deploysAt       time.Time
	logsNote        string
	stepsNote       string
	deploysNote     string // la lista de despliegues no se pudo leer (o le falta el front)
	rejectNote      string // el rechazo de CreditopX no se pudo leer (reject.go)
	policyList      []PolicyChange
	stakeList       Stakes
	stakesAt        time.Time
	policiesAt      time.Time
	releasesNote    string // las versiones de los servicios no se pudieron leer (services.go)
	// progressAt: la última vez que la pasada en curso dio señales de vida (al empezar y en cada paso de la carga). El
	// perro guardián (watch) avisa si pasa demasiado sin moverse. Con mu tomado.
	progressAt time.Time
}

var (
	requestKinds = []string{"all", "lender", "merchant", "queue"}
	logKinds     = logKindsSince(0)
)

// fetchRange pide [from, to) a las tres fuentes y lo guarda, día por día.
//
// Las tres se LEEN a la vez, cada una a su propio `Fresh` (nada compartido mientras corren), y se GUARDAN una detrás de
// otra: `store.put` escribe un temporal por día y dos a la vez sobre el mismo día se pisarían. Loki y PostHog son una
// señal más: si una no contesta, la pasada sigue sin ella y lo dice en su nota, y ya no impide leer la otra (antes, con
// Loki caído, PostHog ni se pedía y su nota quedaba vieja).
//
// Redash es distinto, a propósito: si falla, la pasada FALLA y no se guarda nada de las otras dos. Evaluar sin las
// solicitudes de la última hora se leería como una caída a cero (alertas falsas), y guardar sólo los logs correría
// `reach`, con lo que el hueco de solicitudes no se volvería a pedir. La pasada siguiente pide todo desde `reach`.
func (s *sentinel) fetchRange(r reader, from, to time.Time) error {
	fresh, logs, ph, rej := Fresh{}, Fresh{}, Fresh{}, Fresh{}
	var reqErr, logsErr, phErr, rejErr error
	var wg sync.WaitGroup
	wg.Add(3)
	go func() {
		defer wg.Done()
		if reqErr = r.requests(from, to, fresh); reqErr == nil {
			reqErr = r.failedJobs(from, to, fresh)
		}
		// El rechazo de CreditopX es una señal más: si falla, la pasada sigue sin él y lo dice (rejectNote).
		if reqErr == nil {
			rejErr = r.profilingReads(from, to, rej)
		}
	}()
	go func() {
		defer wg.Done()
		cl, err := lokiClient()
		if err == nil {
			err = logErrors(cl, from, to, logs, 0, s.lenderSlugs)
		}
		logsErr = err
	}()
	go func() {
		defer wg.Done()
		phErr = readSteps(from, to, ph)
	}()
	wg.Wait()
	if reqErr != nil {
		return reqErr
	}
	if err := s.putRange(from, to, fresh, requestKinds); err != nil {
		return err
	}
	if rejErr != nil {
		s.rejectNote = "sin el rechazo de CreditopX: " + rejErr.Error()
	} else {
		s.rejectNote = ""
		if err := s.putRange(from, to, rej, rejectKinds); err != nil {
			return err
		}
	}
	if logsErr != nil {
		s.logsNote = "sin los errores de Loki: " + logsErr.Error()
	} else {
		s.logsNote = ""
		if err := s.putRange(from, to, logs, logKinds); err != nil {
			return err
		}
	}
	return s.putSteps(from, to, ph, phErr)
}

// readSteps: las pantallas del wizard y los errores del front de [from, to) (PostHog), sin guardar nada.
func readSteps(from, to time.Time, ph Fresh) error {
	cl, err := phClient()
	if err == nil {
		err = wizardEvents(cl, from, to, ph)
	}
	if err == nil {
		err = frontErrors(cl, from, to, ph)
	}
	return err
}

// putSteps guarda lo de PostHog, o deja dicho que no llegó. Como Loki, es una señal más: sin ella, la pasada sigue.
func (s *sentinel) putSteps(from, to time.Time, ph Fresh, err error) error {
	if err != nil {
		s.stepsNote = "sin las pantallas del wizard (PostHog): " + err.Error()
		return nil
	}
	s.stepsNote = ""
	return s.putRange(from, to, ph, stepKinds)
}

// fetchSteps: sólo PostHog, para [from, to) (los días de la historia que no lo tienen).
func (s *sentinel) fetchSteps(from, to time.Time) error {
	ph := Fresh{}
	return s.putSteps(from, to, ph, readSteps(from, to, ph))
}

// refetchLogs: vuelve a pedir SÓLO lo de Loki que la versión `since` no tenía, para [from, to), y marca esos días con
// la versión de lectura de hoy.
func (s *sentinel) refetchLogs(from, to time.Time, since int) error {
	cl, err := lokiClient()
	if err != nil {
		return err
	}
	logs := Fresh{}
	if err := logErrors(cl, from, to, logs, since, s.lenderSlugs); err != nil {
		return err
	}
	if err := s.putRange(from, to, logs, logKindsSince(since)); err != nil {
		return err
	}
	for day := time.Date(from.Year(), from.Month(), from.Day(), 0, 0, 0, 0, bogota); day.Before(to); day = day.AddDate(0, 0, 1) {
		s.store.markLogs(day.Format("2006-01-02"), logsVersion)
	}
	return nil
}

// putRange guarda lo que llegó, día por día, reemplazando los bloques de [from, to) de esas clases.
func (s *sentinel) putRange(from, to time.Time, fresh Fresh, kinds []string) error {
	for day := time.Date(from.Year(), from.Month(), from.Day(), 0, 0, 0, 0, bogota); day.Before(to); day = day.AddDate(0, 0, 1) {
		date := day.Format("2006-01-02")
		next := day.AddDate(0, 0, 1)
		lo, hi := 0, bucketsPerDay
		if from.After(day) {
			lo = bucketOf(from)
		}
		if to.Before(next) {
			hi = bucketOf(to)
			if to.Minute()%5 != 0 || to.Second() != 0 {
				hi++ // el bloque en curso también se reemplaza
			}
		}
		through := minTime(to, next)
		if err := s.store.put(date, lo, hi, fresh[date], through, kinds); err != nil {
			return err
		}
	}
	return nil
}

// backfill pide entero cada día de la historia que no esté completo (la primera vez, las 4 semanas: un par de minutos).
func (s *sentinel) backfill(r reader, rules Rules, now time.Time) error {
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, bogota)
	var missing []time.Time
	for d := rules.HistoryDays; d >= 1; d-- {
		day := today.AddDate(0, 0, -d)
		if !s.store.complete(day.Format("2006-01-02")) {
			missing = append(missing, day)
		}
	}
	for i, day := range missing {
		s.setLoading(fmt.Sprintf("cargando la historia: %d de %d días (%s)", i+1, len(missing), day.Format("2006-01-02")))
		if err := s.fetchRange(r, day, day.AddDate(0, 0, 1)); err != nil {
			s.setLoading("")
			return fmt.Errorf("la carga de %s: %w", day.Format("2006-01-02"), err)
		}
		if s.logsNote == "" {
			s.store.markLogs(day.Format("2006-01-02"), logsVersion)
		}
		if s.stepsNote == "" {
			s.store.markPh(day.Format("2006-01-02"), phVersion)
		}
		if s.rejectNote == "" {
			s.store.markRej(day.Format("2006-01-02"), rejectVersion)
		}
	}
	if s.store.day(today.Format("2006-01-02")) == nil {
		s.setLoading("cargando hoy")
		if err := s.fetchRange(r, today, now); err != nil {
			s.setLoading("")
			return err
		}
	}
	// Los días guardados con una lectura de Loki anterior (logsVersion): se vuelve a pedir sólo Loki. Si Loki no
	// contesta, queda para la próxima pasada.
	var stale []time.Time
	since := map[time.Time]int{}
	for d := rules.HistoryDays; d >= 0; d-- {
		day := today.AddDate(0, 0, -d)
		if x := s.store.day(day.Format("2006-01-02")); x != nil && x.Logs < logsVersion {
			stale = append(stale, day)
			since[day] = x.Logs
		}
	}
	for i, day := range stale {
		s.setLoading(fmt.Sprintf("leyendo los logs de todos los servicios: %d de %d días (%s)", i+1, len(stale), day.Format("2006-01-02")))
		to := day.AddDate(0, 0, 1)
		if to.After(now) {
			to = now
		}
		if err := s.refetchLogs(day, to, since[day]); err != nil {
			s.logsNote = "sin la historia nueva de Loki: " + err.Error()
			break
		}
	}
	// Lo mismo con PostHog: los días sin las pantallas del wizard se piden (sólo PostHog).
	var noSteps []time.Time
	for d := rules.HistoryDays; d >= 0; d-- {
		day := today.AddDate(0, 0, -d)
		if x := s.store.day(day.Format("2006-01-02")); x != nil && x.Ph < phVersion {
			noSteps = append(noSteps, day)
		}
	}
	for i, day := range noSteps {
		s.setLoading(fmt.Sprintf("leyendo las pantallas del wizard (PostHog): %d de %d días (%s)", i+1, len(noSteps), day.Format("2006-01-02")))
		to := day.AddDate(0, 0, 1)
		if to.After(now) {
			to = now
		}
		if err := s.fetchSteps(day, to); err != nil || s.stepsNote != "" {
			break
		}
		s.store.markPh(day.Format("2006-01-02"), phVersion)
	}
	// Y el rechazo de CreditopX: los días guardados antes de que existiera (o con una lectura vieja) se piden, sólo él.
	var noReject []time.Time
	for d := rules.HistoryDays; d >= 0; d-- {
		day := today.AddDate(0, 0, -d)
		if x := s.store.day(day.Format("2006-01-02")); x != nil && x.Rej < rejectVersion {
			noReject = append(noReject, day)
		}
	}
	for i, day := range noReject {
		s.setLoading(fmt.Sprintf("leyendo el rechazo de CreditopX: %d de %d días (%s)", i+1, len(noReject), day.Format("2006-01-02")))
		to := day.AddDate(0, 0, 1)
		if to.After(now) {
			to = now
		}
		f := Fresh{}
		if err := r.profilingReads(day, to, f); err != nil {
			s.rejectNote = "sin la historia del rechazo de CreditopX: " + err.Error()
			break
		}
		if err := s.putRange(day, to, f, rejectKinds); err != nil {
			return err
		}
		s.store.markRej(day.Format("2006-01-02"), rejectVersion)
	}
	s.setLoading("")
	return nil
}

func (s *sentinel) setLoading(text string) {
	s.mu.Lock()
	s.loading = text
	s.progressAt = time.Now() // cada paso de la carga es una señal de vida para el perro guardián
	s.mu.Unlock()
	if text != "" {
		log.Printf("sentinel: %s", text)
	}
}

// pass: lo que falte de la historia, las últimas 3 horas de nuevo (o desde `reach`, si hay un hueco), y el veredicto.
func (s *sentinel) pass() (*Overview, error) {
	started := time.Now()
	rules, err := loadRules(s.rulesPath)
	if err != nil {
		return nil, err
	}
	now := time.Now().In(bogota).Truncate(time.Minute)
	r, err := openReader()
	if err != nil {
		return nil, err
	}
	defer r.src.Close()
	// Los nombres van antes que la carga: los errores por entidad de preapprovals se atribuyen por el slug.
	if time.Since(s.namesAt) > time.Hour || s.lenderNames == nil {
		if s.lenderNames, err = r.names("lenders"); err != nil {
			return nil, err
		}
		if s.merchantNames, err = r.names("allieds"); err != nil {
			return nil, err
		}
		if s.lenderSlugs, err = r.slugs(); err != nil {
			return nil, err
		}
		s.namesAt = time.Now()
		s.saveNames()
	}
	if err := s.backfill(r, rules, now); err != nil {
		return nil, err
	}
	from := now.Add(-3 * time.Hour)
	if reach := s.store.reach(); !reach.IsZero() && reach.Before(from) {
		from = reach // un hueco (el Mac dormido, la VPN caída): se pide entero
	}
	if err := s.fetchRange(r, from.Truncate(5*time.Minute), now); err != nil {
		return nil, err
	}
	if time.Since(s.policiesAt) > 30*time.Minute {
		// Los cambios de política: como los despliegues, una lectura fallida deja la lista anterior y se dice.
		if list, err := r.policyChanges(rules.HistoryDays); err != nil {
			s.rejectNote = "sin los cambios de política: " + err.Error()
		} else {
			s.policyList, s.policiesAt = list, time.Now()
		}
	}
	if time.Since(s.stakesAt) > 30*time.Minute {
		// Lo que pesa cada entidad y comercio en lo desembolsado: sólo ordena, así que si falla queda lo anterior.
		if st, err := r.stakes(); err == nil {
			s.stakeList, s.stakesAt = st, time.Now()
			s.saveStakes()
		}
	}
	if time.Since(s.deploysAt) > 30*time.Minute {
		// Si no se pudo leer, se DICE (deploysNote): una lectura fallida no es «ninguno en los últimos días». La lista
		// anterior se queda, y se vuelve a intentar en la pasada siguiente (deploysAt no avanza).
		list, err := deploys(s.root, 8)
		if err != nil {
			s.deploysNote = "no se pudieron leer los despliegues: " + err.Error()
			if len(s.deployList) > 0 {
				s.deploysNote += " · la lista es la de la última lectura"
			}
		} else {
			s.deploysNote = ""
			// El front no se ve en los workflows de GitHub: sus versiones salen de PostHog (steps.go).
			cl, err := phClient()
			var front []Deploy
			if err == nil {
				front, err = frontReleases(cl, 8)
			}
			if err != nil {
				s.deploysNote = "sin los despliegues del front (PostHog): " + err.Error()
			} else {
				list = append(list, front...)
				sort.Slice(list, func(i, j int) bool { return list[i].At > list[j].At })
			}
			s.deployList, s.deploysAt = list, time.Now()
		}
	}
	// Las versiones de los servicios (GitHub, un repo por servicio, en paralelo: unos segundos), cada 30 minutos.
	if time.Since(s.releasesAt) > 30*time.Minute {
		s.releasesNote = s.loadReleases()
		s.releasesAt = time.Now()
	}
	o := s.overview(rules, now)
	o.Source = "prod · " + r.src.Name()
	o.Seconds = time.Since(started).Seconds()
	return o, nil
}

// ── la vista general ───────────────────────────────────────────────────────────────────────────────────────────

func (s *sentinel) evaluator(rules Rules) evaluator {
	have := map[string]bool{}
	for _, d := range s.store.dates() {
		have[d] = true
	}
	var deployTimes []time.Time
	var deployNames []string
	for _, d := range s.deployList {
		if t, err := time.Parse(time.RFC3339, d.At); err == nil {
			deployTimes = append(deployTimes, t)
			deployNames = append(deployNames, strings.TrimSpace(path.Base(d.Repo)+" "+d.Version))
		}
	}
	return evaluator{rules: rules, data: s.store.dense(), have: have, deploys: deployTimes, deployNames: deployNames,
		policies: s.policyList, ceils: map[string]float64{}, follows: s.follow.has}
}

func (s *sentinel) overview(rules Rules, now time.Time) *Overview {
	e := s.evaluator(rules)
	dates := s.store.dates()
	o := &Overview{
		CheckedAt: now.Format(time.RFC3339), WindowFrom: now.Add(-time.Duration(rules.WindowMinutes) * time.Minute).Format(time.RFC3339),
		WindowTo: now.Format(time.RFC3339), Deploys: s.deployList, Rules: rules, LogsNote: s.logsNote, StepsNote: s.stepsNote,
		RejectNote: s.rejectNote, Policies: s.policyList,
	}
	for _, note := range []string{s.deploysNote, s.releasesNote} {
		if note == "" {
			continue
		}
		if o.DeploysNote != "" {
			o.DeploysNote += " · "
		}
		o.DeploysNote += note
	}
	if len(dates) > 0 {
		o.History = History{Days: len(dates), From: dates[0]}
	}
	for sig := range e.data {
		subj := s.subject(e, sig, now)
		switch subj.Kind {
		case "all":
			o.All = subj
		case "lender":
			if subj.ID != 0 {
				o.Lenders = append(o.Lenders, subj)
			}
		case "merchant":
			if subj.ID != 0 {
				o.Merchants = append(o.Merchants, subj)
			}
		case "service", "queue", "jserr":
			o.Services = append(o.Services, subj)
		case "logs":
			o.Liveness = append(o.Liveness, subj)
		case "lerr":
			o.LenderErrors = append(o.LenderErrors, subj)
		case "stage":
			o.Stages = append(o.Stages, subj)
		case "step":
			o.Steps = append(o.Steps, subj)
		case "out":
			o.Providers = append(o.Providers, subj)
		case "reject":
			o.Rejections = append(o.Rejections, subj)
		case "funnel":
			o.Funnel = append(o.Funnel, subj)
		}
	}
	o.Apps = s.apps(o)
	o.StageList = stages
	// Las etapas van en el orden del recorrido, no por estado: se leen como un camino.
	sort.SliceStable(o.Stages, func(i, j int) bool { return stageOrder(o.Stages[i].Signal) < stageOrder(o.Stages[j].Signal) })
	for _, list := range []*[]Subject{&o.Lenders, &o.Merchants, &o.Services, &o.Liveness, &o.LenderErrors, &o.Steps, &o.Providers, &o.Rejections, &o.Funnel, &o.NewMessages} {
		sortSubjects(*list)
	}
	return o
}

func sortSubjects(list []Subject) {
	rank := map[string]int{"alert": 0, "warn": 1, "ok": 2, "quiet": 3}
	sort.Slice(list, func(i, j int) bool {
		if rank[list[i].State] != rank[list[j].State] {
			return rank[list[i].State] < rank[list[j].State]
		}
		// A igual estado, primero lo que más plata mueve (stake.go); después, lo de más volumen.
		if a, b := stakeShare(list[i].Stake), stakeShare(list[j].Stake); a != b {
			return a > b
		}
		if list[i].Median != list[j].Median {
			return list[i].Median > list[j].Median
		}
		return list[i].Name < list[j].Name
	})
}

func (s *sentinel) subject(e evaluator, sig Signal, now time.Time) Subject {
	kind := kindOf(sig)
	key := sig[len(kind)+1:]
	id, _ := strconv.Atoi(key)
	subj := Subject{Signal: sig, Kind: kind, ID: id, Name: key}
	switch kind {
	case "all":
		subj.Name = "Toda la originación"
	case "lender":
		subj.Name = nameOr(s.lenderNames, id)
	case "lerr":
		subj.Name = nameOr(s.lenderNames, id) + " · errores"
	case "stage":
		subj.Name = "Etapa · " + stageName(key)
	case "merchant":
		subj.Name = nameOr(s.merchantNames, id)
	case "queue":
		subj.Name = "Trabajos fallidos de la cola"
	case "logs":
		subj.Name = key + " · líneas"
	case "out":
		subj.Name = providerName(key) + " · llamadas"
	case "reject":
		subj.Name = rejectName(s.lenderNames, key)
	case "funnel":
		subj.Name = funnelName(key)
	case "jserr":
		subj.Name = s.subjectName(sig)
	case "step":
		subj.Name = s.subjectName(sig)
		if _, m := stepParts(sig); m != "" {
			subj.ID, _ = strconv.Atoi(m)
		}
	}
	ev, level := e.sustained(sig, now)
	se := e.data[sig]
	subj.WindowMinutes = ev.Minutes
	subj.Now = Window{Total: ev.Now, Approved: window(se.approved, now, ev.Minutes), Denied: window(se.denied, now, ev.Minutes)}
	if done := subj.Now.Approved + subj.Now.Denied; done > 0 {
		subj.DeniedRate = float64(subj.Now.Denied) / float64(done)
	}
	subj.Median, subj.Spread, subj.Z = ev.Median, ev.Spread, ev.Z
	subj.Low, subj.High = int(quantile(ev.Samples, 0.1)), int(quantile(ev.Samples, 0.9)+0.5)
	for i, n := range ev.Samples {
		subj.Samples = append(subj.Samples, Sample{Date: ev.Dates[i], N: int(n)})
	}
	subj.State, subj.Raw, subj.Why = levelName(level), levelName(ev.Level), ev.Why
	if ev.Level > level && level >= levelOK {
		subj.Why += fmt.Sprintf(" · empezó hace menos de %d min: se confirma si sigue", (e.rules.Sustain-1)*e.rules.StepMinutes)
	}
	subj.Shift = e.shift(sig, now)
	subj.Silence = ev.Silence
	subj.Step = ev.Step
	subj.Out = ev.Out
	subj.Reject = ev.Reject
	subj.Funnel = ev.Funnel
	subj.Stake = s.stakeList.stakeOf(kind, subj.ID, sig)
	if t := stakeText(subj.Stake); t != "" && (level >= levelWarn || ev.Level >= levelWarn) {
		subj.Why += " · " + t
	}
	// La curva del día y lo normal por hora, de los días comparables.
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, bogota)
	comp := comparable(now, e.rules.BaselineDays, e.have)
	for h := 0; h < 24; h++ {
		if h <= now.Hour() {
			subj.Today = append(subj.Today, window(se.total, minTime(today.Add(time.Duration(h+1)*time.Hour), now), 60))
		}
		var xs []float64
		for _, past := range comp {
			start := time.Date(past.Year(), past.Month(), past.Day(), 0, 0, 0, 0, bogota)
			xs = append(xs, float64(window(se.total, start.Add(time.Duration(h+1)*time.Hour), 60)))
		}
		subj.Normal = append(subj.Normal, median(xs))
		subj.NormLo = append(subj.NormLo, quantile(xs, 0.1))
		subj.NormHi = append(subj.NormHi, quantile(xs, 0.9))
	}
	return subj
}

func minTime(a, b time.Time) time.Time {
	if a.Before(b) {
		return a
	}
	return b
}

func nameOr(names map[int]string, id int) string {
	if n := names[id]; n != "" {
		return n
	}
	return fmt.Sprintf("#%d", id)
}

// ── el servidor ────────────────────────────────────────────────────────────────────────────────────────────────

func (s *sentinel) run() {
	s.mu.Lock()
	if s.running {
		s.mu.Unlock()
		return
	}
	s.running = true
	s.progressAt = time.Now()
	s.mu.Unlock()
	before := s.store.reach()
	o, err := s.pass()
	var gap *gapReport
	if err == nil && s.notifier != nil {
		gap = s.gapSince(before, time.Now(), o)
	}
	if err == nil && s.msgs != nil {
		if merr := s.msgs.track(time.Now()); merr != nil {
			o.MessagesNote = "sin los mensajes de error de Loki: " + merr.Error()
		} else {
			o.MessagesNote = s.msgs.status()
		}
		o.NewMessages = s.msgs.subjects(time.Now())
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.running = false
	if err != nil {
		s.err = err.Error()
		log.Printf("sentinel: %v", err)
		if s.notifier != nil {
			s.notifier.failed(err, time.Now())
		}
		return
	}
	if s.notifier != nil {
		if gap != nil {
			s.notifier.gap(gap.Gap, gap.Alerts, o.Rules.Notify, gap.Capped, time.Now())
		}
		s.notifier.observe(o, time.Now())
		for _, subj := range s.notifier.takeAlerted() {
			go s.explainAlert(subj, o.Rules)
		}
		s.decorate(o)
	}
	s.maybeVerdict(o.Rules)
	s.maybeMemory(o.Rules)
	s.last, s.err = o, ""
	s.saveLast(o)
	if time.Since(s.daysAt) > 30*time.Minute {
		s.daysAt = time.Now()
		go s.writeDays(o.Rules)
	}
}

// decorate: lo del avisador que va en la vista (avisos, pendientes, tramos sin mirar y lo reconocido). Con s.mu tomado
// o sobre una vista que todavía no se publicó.
func (s *sentinel) decorate(o *Overview) {
	o.Notices = s.notifier.recent(20)
	o.Unsent = s.notifier.unsent()
	now := time.Now().In(bogota)
	o.Gaps = s.notifier.gaps(time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, bogota).AddDate(0, 0, -1))
	acked := s.notifier.acked()
	why := s.notifier.explanations()
	o.Verdict = s.latestVerdict()
	for _, list := range []*[]Subject{&o.Lenders, &o.Merchants, &o.Services, &o.Liveness, &o.LenderErrors, &o.Stages, &o.Steps, &o.Providers, &o.Rejections, &o.Funnel, &o.NewMessages} {
		for i := range *list {
			(*list)[i].Explain = why[(*list)[i].Signal]
			(*list)[i].Acked = acked[(*list)[i].Signal]
		}
	}
}

// today: el resumen de hoy, recalculado si tiene más de 10 minutos (cuesta ~3 s: repasa todas las señales del día).
func (s *sentinel) today() (*DayReport, error) {
	s.dayMu.Lock()
	defer s.dayMu.Unlock()
	if s.dayCache != nil && time.Since(s.dayAt) < 10*time.Minute {
		return s.dayCache, nil
	}
	rules, err := loadRules(s.rulesPath)
	if err != nil {
		return nil, err
	}
	reach := s.store.reach()
	if reach.IsZero() {
		return nil, fmt.Errorf("todavía no hay nada guardado")
	}
	c := &cli{s: s, e: s.evaluator(rules), rules: rules, reach: reach.In(bogota)}
	d, err := c.day(c.reach.Format("2006-01-02"))
	if err != nil {
		return nil, err
	}
	s.dayCache, s.dayAt = d, time.Now()
	return d, nil
}

// decorateLast: vuelve a poner lo del avisador sobre la última vista (después de reconocer, sin esperar la pasada).
func (s *sentinel) decorateLast() {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.last != nil && s.notifier != nil {
		s.decorate(s.last)
	}
}

// gapReport: un tramo sin mirar y lo que pasó a alerta en él.
type gapReport struct {
	Gap
	Alerts []GapAlert
	Capped bool // el tramo era más largo que gapReplayMax y se repasó sólo el final
}

// gapReplayMax: hasta cuánto hacia atrás se repasa un tramo sin mirar (repasar es evaluar cada señal cada 10 min).
const gapReplayMax = 72 * time.Hour

// gapSince: si lo guardado llegaba hasta `before` y ahora es `now`, ¿Sentinel dejó de mirar más de `staleMinutes`? Se
// mide por RELOJ: con el Mac dormido no hay pasadas que fallen, y el aviso de «no puede leer» no salía nunca. Si hubo
// hueco, repasa el tramo (ya relleno por esta pasada) y dice qué pasó a alerta. Sin historia (la primera carga), nada.
func (s *sentinel) gapSince(before, now time.Time, o *Overview) *gapReport {
	stale := time.Duration(max(o.Rules.Notify.StaleMinutes, 1)) * time.Minute
	if before.IsZero() || now.Sub(before) < stale {
		return nil
	}
	r := &gapReport{Gap: Gap{From: before.In(bogota).Format(time.RFC3339), To: now.In(bogota).Format(time.RFC3339)}}
	from := before
	if now.Sub(from) > gapReplayMax {
		from, r.Capped = now.Add(-gapReplayMax), true
	}
	names := map[Signal]string{}
	for _, list := range [][]Subject{{o.All}, o.Lenders, o.Merchants, o.Services, o.Liveness, o.LenderErrors, o.Stages, o.Steps, o.Providers, o.NewMessages} {
		for _, x := range list {
			names[x.Signal] = x.Name
		}
	}
	for sig, steps := range s.evaluator(o.Rules).replayRange(from, now) {
		prev := levelOK
		for _, st := range steps {
			if st.Level == levelAlert && prev < levelAlert {
				name := names[sig]
				if name == "" {
					name = sig
				}
				r.Alerts = append(r.Alerts, GapAlert{Signal: sig, Name: name, At: st.At})
			}
			prev = st.Level
		}
	}
	sort.Slice(r.Alerts, func(i, j int) bool { return r.Alerts[i].At.Before(r.Alerts[j].At) })
	return r
}

// EL PERRO GUARDIÁN. El lazo llama a `run` de corrido: si una pasada se cuelga (una consulta que no vuelve, un proceso
// que no termina), no hay pasada siguiente y `notifier.failed` nunca corre, porque sólo se llama cuando la pasada
// DEVUELVE un error. Sentinel quedaba mudo sin decirlo. `watch` mira desde afuera, una vez por minuto: si la pasada en
// curso lleva más de `limit` (2× el intervalo) sin dar señales de vida, avisa por el mismo camino que la VPN caída.
// No la mata —no hay forma segura de cortar una pasada a medias—: avisa, y lo dice en la interfaz.

// stuckFor: cuánto lleva la pasada en curso sin avanzar (0 si no hay ninguna corriendo).
func (s *sentinel) stuckFor(now time.Time) time.Duration {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.running || s.progressAt.IsZero() {
		return 0
	}
	return now.Sub(s.progressAt)
}

// checkStuck: una mirada del perro guardián. Dice si encontró la pasada colgada.
func (s *sentinel) checkStuck(now time.Time, limit time.Duration) bool {
	d := s.stuckFor(now)
	if d <= limit {
		return false
	}
	s.mu.Lock()
	s.err = fmt.Sprintf("La pasada lleva %d min sin avanzar: Sentinel no está leyendo producción. Si no vuelve sola, reiniciá la API.", int(d.Minutes()))
	s.mu.Unlock()
	if s.notifier != nil {
		s.notifier.stuck(now.Add(-d), now)
	}
	return true
}

func (s *sentinel) watch(every time.Duration) {
	// El piso de 2 min: con un `-every` muy corto, una pasada normal (Loki tiene 90 s para contestar) no es un cuelgue.
	limit := max(2*every, 2*time.Minute)
	for now := range time.Tick(time.Minute) {
		if s.checkStuck(now, limit) {
			log.Printf("sentinel: la pasada lleva más de %s sin avanzar", limit)
		}
	}
}

// writeDays: el resumen legible de hoy, y el de ayer cerrado, en `.data/days/<día>.md` (lo mismo que `bin/sentinel
// day`). Es la trazabilidad para leer sin consola: queda un archivo por día aunque nadie lo pida.
func (s *sentinel) writeDays(rules Rules) {
	reach := s.store.reach()
	if reach.IsZero() {
		return
	}
	c := &cli{s: s, e: s.evaluator(rules), rules: rules, reach: reach.In(bogota)}
	today := c.reach.Format("2006-01-02")
	for _, date := range []string{c.reach.AddDate(0, 0, -1).Format("2006-01-02"), today} {
		path := filepath.Join(s.store.dir, "days", date+".md")
		if raw, err := os.ReadFile(path); err == nil && date != today && strings.Contains(string(raw), "(el día entero)") {
			continue // ayer ya quedó escrito entero
		}
		if d, err := c.day(date); err == nil {
			_ = c.saveDay(d)
		}
	}
}

// sentinelAt: ¿en esa dirección contesta una API de Sentinel?
func sentinelAt(addr string) bool {
	res, err := (&http.Client{Timeout: 3 * time.Second}).Get("http://" + addr + "/api/overview")
	if err != nil {
		return false
	}
	res.Body.Close()
	return res.StatusCode == http.StatusOK
}

// La última vista se guarda en disco: al abrir, la interfaz muestra eso mismo de entrada y no espera la primera pasada.
func (s *sentinel) lastPath() string { return filepath.Join(s.store.dir, "last.json") }

func (s *sentinel) saveLast(o *Overview) {
	raw, err := json.Marshal(o)
	if err != nil {
		return
	}
	tmp := s.lastPath() + ".tmp"
	if os.WriteFile(tmp, raw, 0o644) == nil {
		_ = os.Rename(tmp, s.lastPath())
	}
}

func (s *sentinel) loadLast() {
	s.loadStakes()
	raw, err := os.ReadFile(s.lastPath())
	if err != nil {
		return
	}
	var o Overview
	if json.Unmarshal(raw, &o) == nil && o.CheckedAt != "" {
		s.mu.Lock()
		s.last, s.fromDisk = &o, true
		s.deployList, s.policyList = o.Deploys, o.Policies
		s.mu.Unlock()
	}
}

func (s *sentinel) view() map[string]any {
	s.mu.Lock()
	defer s.mu.Unlock()
	// stale: lo que se ve es lo guardado de la última vez, y la pasada de ahora todavía no terminó.
	return map[string]any{"overview": s.last, "error": s.err, "running": s.running, "loading": s.loading,
		"stale": s.fromDisk && s.last != nil && s.running, "following": s.follow.all()}
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func main() {
	// La consola (cli.go): `sentinel now|day|signal|deploy …`. Va antes de los flags del servidor.
	// Lo que no es un comando NO arranca el servidor: antes `sentinel help` o un comando mal escrito levantaban la API
	// y se quedaban colgados (un agente que pide ayuda no espera un servicio). El servidor sólo sale con sus flags
	// (`-serve`, `-once`, `-install`…), que es como lo llaman make, Cockpit y el LaunchAgent.
	if len(os.Args) > 1 {
		switch a := os.Args[1]; {
		case a == "help" || a == "-h" || a == "--help" || a == "-help":
			fmt.Println(cliHelp)
			os.Exit(0)
		case cliCommands[a]:
			root, err := os.Getwd()
			if err == nil {
				if r := os.Getenv("MY_TOOLS_ROOT"); r != "" {
					root = r
				}
			}
			os.Exit(runCLI(root, os.Args[1:]))
		case !strings.HasPrefix(a, "-"):
			fmt.Fprintln(os.Stderr, unknownCommand(a))
			os.Exit(2)
		}
	}
	serve := flag.String("serve", "127.0.0.1:5211", "dónde escucha la API (sólo 127.0.0.1)")
	every := flag.Duration("every", 5*time.Minute, "cada cuánto pide lo que falta")
	once := flag.Bool("once", false, "carga lo que falte, hace una pasada y muestra el resumen")
	notifyTest := flag.Bool("notify-test", false, "manda un aviso de prueba de macOS y sale")
	install := flag.Bool("install", false, "la deja corriendo de fondo como LaunchAgent (desde el binario compilado)")
	uninstall := flag.Bool("uninstall", false, "saca el LaunchAgent (lo guardado se queda)")
	status := flag.Bool("status", false, "¿el LaunchAgent está cargado, y hasta dónde llegó lo guardado?")
	backtest := flag.Int("backtest", 0, "cuántas veces habrían sonado las reglas en los últimos N días, y sale (lee lo guardado)")
	fresh := flag.Bool("fresh", false, "con -backtest: antes, una pasada contra producción (lo de los últimos minutos; tarda y pide la VPN)")
	chronos := flag.Int("chronos", 0, "el pronóstico en modo sombra (el modelo de -forecaster; el nombre del flag es de cuando era Chronos-2): su rango hora por hora contra lo que marcó Sentinel en los últimos N días, y sale (lee lo guardado)")
	plain := flag.Bool("plain", false, "con -chronos: sin la covariable de fines de semana y festivos")
	which := flag.String("forecaster", "timestral-209m", "con -chronos: qué modelo pronostica (timestral-209m, por defecto desde el 2026-12-10 · chronos3 · timestral · chronos)")
	only := flag.String("signals", "", "con -backtest: sólo estas señales, separadas por coma; acepta * («service:*,logs:*,lender:24»)")
	serverFlags := flag.Bool("flags", false, "lista estos flags del servidor y sale")
	flag.Parse()
	if *serverFlags {
		flag.CommandLine.SetOutput(os.Stdout)
		flag.PrintDefaults()
		return
	}
	root, err := os.Getwd()
	if err != nil {
		log.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(root, "connectors", "sql")); err != nil {
		log.Fatalf("sentinel: corré desde la raíz de my-tools (no encuentro connectors/ en %s)", root)
	}
	st, err := openStore(filepath.Join(root, "sentinel", ".data"))
	if err != nil {
		log.Fatal(err)
	}
	s := &sentinel{root: root, rulesPath: filepath.Join(root, "sentinel", "rules.json"), store: st, follow: openFollowing(st.dir)}
	rulesPath = s.rulesPath
	switch {
	case *notifyTest:
		// Sale ≠0 si no llegó por ningún lado; si llegó por el respaldo, lo dice: el avisador de Cockpit es el que abre
		// Sentinel al tocarlo, y su permiso es lo que se pierde (sin él, Sentinel estuvo mudo del 14 al 18/11/2026).
		via, err := systemNotice("Sentinel · prueba", "Así llega un aviso de Sentinel. Tocalo y abre Sentinel.", "", false)
		exitOn(err)
		if strings.HasPrefix(via, "callado: ") {
			fmt.Println("sentinel: el aviso no sonó: Cockpit lo calló (" + strings.TrimPrefix(via, "callado: ") + "); quedó en su campana")
			return
		}
		fmt.Println("sentinel: el aviso salió por " + via)
		if strings.HasPrefix(via, "osascript (") {
			fmt.Println("⚠ el avisador de Cockpit no tiene permiso: bin/cockpit notify --test lo pide (o Ajustes del Sistema → Notificaciones → «Cockpit»)")
			os.Exit(2)
		}
		return
	case *install:
		exitOn(agent(root, *serve).Install())
		return
	case *uninstall:
		exitOn(agent(root, *serve).Uninstall())
		return
	case *status:
		agentStatus(agent(root, *serve), st)
		return
	}

	// El backtest lee lo guardado, como la consola: antes hacía una pasada entera contra producción (Redash, Loki,
	// PostHog y GitHub) y pasaba de 10 minutos. Con -fresh, la hace igual.
	if *chronos > 0 {
		s.loadLast()
		f, ok := forecasters[*which]
		if !ok {
			log.Fatalf("sentinel: -forecaster %q no existe (timestral-209m · chronos3 · timestral · chronos)", *which)
		}
		active = f
		printChronos(s, *chronos, splitPatterns(*only), *plain)
		return
	}
	if *backtest > 0 && !*fresh {
		s.loadLast() // los despliegues de la última pasada (la sensibilidad de después de un despliegue)
		printBacktest(s, *backtest, splitPatterns(*only))
		return
	}
	if *once || *backtest > 0 {
		o, err := s.pass()
		if err != nil {
			log.Fatal(err)
		}
		if *backtest > 0 {
			printBacktest(s, *backtest, splitPatterns(*only))
		} else {
			printSummary(o)
		}
		return
	}
	if !strings.HasPrefix(*serve, "127.0.0.1:") {
		log.Fatal("sentinel: la API escucha sólo en 127.0.0.1")
	}
	ln, err := net.Listen("tcp", *serve)
	if err != nil && sentinelAt(*serve) {
		// El puerto ya lo tiene otra API de Sentinel (la de fondo, o la que levantó Cockpit con `make sentinel`): se usa
		// ésa, y este proceso espera a que se suelte para tomar el relevo. Así ni `make sentinel` se cae por el puerto ni
		// la de fondo queda muda cuando se cierra la otra.
		log.Printf("sentinel: la API ya corre en %s; espero a que se suelte para tomar el relevo", *serve)
		for err != nil {
			time.Sleep(15 * time.Second)
			ln, err = net.Listen("tcp", *serve)
		}
	}
	if err != nil {
		log.Fatal(err)
	}
	s.loadLast()
	s.notifier = openNotifier(st.dir)
	s.msgs = openMessages(st.dir)
	s.notifier.follows = s.follow.has
	go func() {
		for {
			s.run()
			time.Sleep(*every)
		}
	}()
	go s.watch(*every)
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/overview", func(w http.ResponseWriter, r *http.Request) { writeJSON(w, http.StatusOK, s.view()) })
	// Lo que se sigue (following.go): POST {"signal":"merchant:12"} agrega, DELETE ?signal=merchant:12 saca. Los dos
	// contestan la vista entera, con la lista nueva.
	mux.HandleFunc("POST /api/following", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Signal Signal `json:"signal"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "falta {\"signal\": \"merchant:<id>\"}"})
			return
		}
		if err := s.follow.add(body.Signal); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, http.StatusOK, s.view())
	})
	mux.HandleFunc("DELETE /api/following", func(w http.ResponseWriter, r *http.Request) {
		if err := s.follow.remove(Signal(r.URL.Query().Get("signal"))); err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, http.StatusOK, s.view())
	})
	// Reconocer un episodio (alerts.go): POST {"signal":"logs:kyc-gateway-service"} lo pasa a «Conocidos»; DELETE
	// ?signal=… lo devuelve. Contestan la vista entera, ya con la marca.
	mux.HandleFunc("POST /api/ack", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Signal Signal `json:"signal"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body); err != nil || body.Signal == "" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "falta {\"signal\": \"<señal>\"}"})
			return
		}
		if err := s.notifier.ack(body.Signal, time.Now()); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}
		s.decorateLast()
		writeJSON(w, http.StatusOK, s.view())
	})
	mux.HandleFunc("DELETE /api/ack", func(w http.ResponseWriter, r *http.Request) {
		s.notifier.clearAck(Signal(r.URL.Query().Get("signal")))
		s.decorateLast()
		writeJSON(w, http.StatusOK, s.view())
	})
	// GET /api/day — el resumen de hoy (lo de `bin/sentinel day`): la línea del día de la interfaz.
	mux.HandleFunc("GET /api/day", func(w http.ResponseWriter, r *http.Request) {
		d, err := s.today()
		if err != nil {
			writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, http.StatusOK, d)
	})
	// GET /api/stage?key=identity&hours=6 — el detalle de una etapa: sus mensajes, las solicitudes que toca y en qué
	// estado quedaron (stages.go). Lee Loki y producción en el momento.
	mux.HandleFunc("GET /api/stage", func(w http.ResponseWriter, r *http.Request) {
		hours, _ := strconv.Atoi(r.URL.Query().Get("hours"))
		if hours <= 0 || hours > 72 {
			hours = 6
		}
		now := time.Now().In(bogota)
		d, err := stageDetail(r.URL.Query().Get("key"), now.Add(-time.Duration(hours)*time.Hour), now)
		if err != nil {
			writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, http.StatusOK, d)
	})
	// GET /api/report — el último informe del día y su vista para el tablero (digest.go, view.go).
	mux.HandleFunc("GET /api/report", func(w http.ResponseWriter, r *http.Request) {
		rep, err := s.latestReport()
		if err != nil {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "todavía no hay informe: bin/sentinel report lo arma"})
			return
		}
		writeJSON(w, http.StatusOK, rep)
	})
	// GET /api/month — el mes a la fecha contra el mismo tramo del mes anterior (month.go). Una vista: no avisa.
	mux.HandleFunc("GET /api/month", func(w http.ResponseWriter, r *http.Request) {
		m, err := month(s.follow.all())
		if err != nil {
			writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, http.StatusOK, m)
	})
	// GET /api/examples?signal=reject:167&minutes=180 — solicitudes de ejemplo de la ventana de una señal (examples.go).
	mux.HandleFunc("GET /api/examples", func(w http.ResponseWriter, r *http.Request) {
		sig := r.URL.Query().Get("signal")
		if !strings.Contains(sig, ":") {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "falta signal=<clase:clave>"})
			return
		}
		minutes, _ := strconv.Atoi(r.URL.Query().Get("minutes"))
		if minutes <= 0 || minutes > 24*60 {
			minutes = 60
		}
		now := time.Now().In(bogota)
		ex, err := s.examples(sig, now.Add(-time.Duration(minutes)*time.Minute), now)
		if err != nil {
			writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, http.StatusOK, ex)
	})
	// GET /api/rules?lender=167&hours=24 — las reglas duras que rechazan, ahora contra los 7 días anteriores.
	mux.HandleFunc("GET /api/rules", func(w http.ResponseWriter, r *http.Request) {
		lender, _ := strconv.Atoi(r.URL.Query().Get("lender"))
		hours, _ := strconv.Atoi(r.URL.Query().Get("hours"))
		if lender <= 0 {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "falta lender=<id>"})
			return
		}
		if hours <= 0 || hours > 24*7 {
			hours = 24
		}
		rf, err := blockingRules(lender, hours, time.Now().In(bogota))
		if err != nil {
			writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, http.StatusOK, rf)
	})
	mux.HandleFunc("POST /api/refresh", func(w http.ResponseWriter, r *http.Request) {
		go s.run()
		writeJSON(w, http.StatusOK, s.view())
	})
	// GET /api/backtest?days=7 — cuántas veces habrían sonado las reglas: para ajustarlas antes de prenderlas.
	mux.HandleFunc("GET /api/backtest", func(w http.ResponseWriter, r *http.Request) {
		days, _ := strconv.Atoi(r.URL.Query().Get("days"))
		if days <= 0 || days > 27 {
			days = 7
		}
		rules, err := loadRules(s.rulesPath)
		if err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"days": days, "episodes": s.evaluator(rules).backtest(days, time.Now().In(bogota))})
	})
	log.Printf("sentinel: API en http://%s · pide lo que falta cada %s · historia: %s", *serve, *every, st)
	log.Fatal((&http.Server{Handler: mux, ReadHeaderTimeout: 5 * time.Second}).Serve(ln))
}

func printSummary(o *Overview) {
	fmt.Printf("%s · %d días de historia desde %s · %.1f s\n", o.Source, o.History.Days, o.History.From, o.Seconds)
	show := func(title string, list []Subject) {
		fmt.Println(title)
		for _, s := range list {
			if s.State == "quiet" {
				continue
			}
			fmt.Printf("  %-5s %-34.34s ahora %4d · normal %6s · z %+5.1f · %s\n", s.State, s.Name, s.Now.Total, fmtNum(s.Median), s.Z, s.Why)
			if s.Shift != nil {
				fmt.Printf("        cambio de nivel: ×%.1f por día (de %s a %s)\n", s.Shift.Ratio, fmtNum(s.Shift.Before), fmtNum(s.Shift.After))
			}
		}
	}
	show("Toda la originación", []Subject{o.All})
	show("Errores", o.Services)
	show("Entidades", o.Lenders)
	show("Comercios", o.Merchants)
	if o.LogsNote != "" {
		fmt.Println(o.LogsNote)
	}
}

func splitPatterns(raw string) []string {
	var out []string
	for _, p := range strings.Split(raw, ",") {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	return out
}

func printBacktest(s *sentinel, days int, patterns []string) {
	rules, err := loadRules(s.rulesPath)
	if err != nil {
		log.Fatal(err)
	}
	began := time.Now()
	e := s.evaluator(rules).only(patterns)
	replayed := e.replay(days, time.Now().In(bogota))
	eps := episodesOf(replayed)
	alerts, warns := 0, 0
	bySignal := map[Signal][2]int{}
	for _, e := range eps {
		c := bySignal[e.Signal]
		if e.Level == "alert" {
			alerts++
			c[0]++
		} else {
			warns++
			c[1]++
		}
		bySignal[e.Signal] = c
	}
	fmt.Printf("las reglas contra los últimos %d días: %d alertas y %d «para mirar»\n", days, alerts, warns)
	sigs := make([]Signal, 0, len(bySignal))
	for sig := range bySignal {
		sigs = append(sigs, sig)
	}
	sort.Slice(sigs, func(i, j int) bool {
		return bySignal[sigs[i]][0]*100+bySignal[sigs[i]][1] > bySignal[sigs[j]][0]*100+bySignal[sigs[j]][1]
	})
	for _, sig := range sigs {
		fmt.Printf("  %-26s %3d alertas · %3d para mirar\n", sig, bySignal[sig][0], bySignal[sig][1])
	}
	notices := noticesOf(rules, replayed, s.follow.has, s.stakeList.forSignal)
	byLevel, quiet, sends := map[string]int{}, map[string]int{}, map[string]bool{}
	for _, x := range notices {
		if x.Quiet != "" {
			reason, _, _ := strings.Cut(x.Quiet, " (")
			switch {
			case strings.HasPrefix(reason, "ya avisó"):
				reason = "ya avisó en las últimas horas"
			case strings.HasPrefix(reason, "mueve"):
				reason = "mueve menos de " + pct(rules.Notify.MinStake) + " de lo desembolsado"
			}
			quiet[reason]++
			continue
		}
		byLevel[x.Level]++
		sends[x.At] = true // lo que confirma en la misma pasada sale en UN aviso
	}
	fmt.Printf("los avisos que habrían llegado a Cockpit (notify.level=%s, comercios=%s, %d seguidos): %d avisos con %d alertas y %d «para mirar»\n",
		rules.Notify.Level, rules.Notify.Merchants, len(s.follow.all()), len(sends), byLevel["alert"], byLevel["warn"])
	for reason, c := range quiet {
		fmt.Printf("  sólo en Sentinel: %3d  %s\n", c, reason)
	}
	for _, x := range notices {
		if x.Quiet == "" {
			fmt.Printf("  aviso %s  %-9s %-26s\n", x.At[:16], x.Level, x.Signal)
		}
	}
	fmt.Println("las alertas:")
	for _, e := range eps {
		if e.Level == "alert" {
			fmt.Printf("  %s  %-26s %s\n", e.Start[:16], e.Signal, e.Why)
		}
	}
	fmt.Printf("(%d señales en %s)\n", len(e.data), time.Since(began).Round(100*time.Millisecond))
}
