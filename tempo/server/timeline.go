package main

// LA LÍNEA DE TIEMPO PARA LOS PANELES QUE NO SALEN DE LA MEMORIA (Miguel, 2026-11-27: «que la línea de tiempo también
// funcione en los de mes», y después «del año», «un mes atrás», «desde el origen»). Lo de atención (attention.go), la
// cartera (portfolio.go), el mes y el año son consultas a la base: no se sacan de la memoria. Para un momento del
// pasado se repiten esas consultas cortadas en ese momento (~10 s) y se guarda el resultado: una FOTO.
//
// Cuántas fotos: una por HORA en los últimos 7 días y una por DÍA más atrás (lo del mes, la cartera y el año casi no
// cambian en unas horas; la foto de un día muestra cómo estaba al cerrarlo).
//
// PRECARGADAS (Miguel, ese día: «veo mucho "trayendo esa hora"; deberíamos tenerlo precargado»): un trabajo de fondo
// las arma solo, de la más nueva a la más vieja (las horas de la semana, después los días hasta el origen), de a una y
// con una pausa entre una y otra para no cargar Redash. Lo que pide alguien en la interfaz pasa primero. Cada foto de
// una hora o un día que ya terminó se GUARDA EN DISCO (`tempo/.data/snapshots/`): no se vuelve a armar, ni al
// reiniciar. La de la hora o el día en curso no se guarda (todavía cambia).

import (
	"encoding/json"
	"log"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Snapshot: lo de atención, la cartera, el mes y el año tal como estaban al cerrar una hora o un día.
type Snapshot struct {
	Hour      time.Time   `json:"hour"` // dónde empieza su tramo
	Day       bool        `json:"day"`  // el tramo es un día entero (más atrás de 7 días), no una hora
	Attention *Attention  `json:"attention,omitempty"`
	Portfolio *Portfolio  `json:"portfolio,omitempty"`
	Year      *YearAt     `json:"year,omitempty"`
	Month     *MonthCount `json:"month,omitempty"` // lo del mes de ese momento, hasta ese momento (para otro mes)
	Err       string      `json:"-"`
	partial   bool        // de la hora o el día en curso: no se guarda en disco
}

// YearAt: lo del año tal como estaba a esa hora: los tops, la historia mes a mes, la carrera y las vidas.
type YearAt struct {
	TopLenders, TopMerchants []Count
	Months                   []MonthRow
	Race                     *Race
	Lives                    []Life
}

// SnapshotView: qué foto se usó para el momento pedido (va en el estado, para que la interfaz sepa si esperar).
type SnapshotView struct {
	Ready bool      `json:"ready"`
	Hour  time.Time `json:"hour"`
	Err   string    `json:"error,omitempty"`
}

// slotKey: un tramo, por dónde empieza y si es un día. La llave de un día es la de su 00:00 más 1, para no chocar con la
// foto de la hora 00:00 de ese día (que pudo quedar guardada de cuando el día estaba en la semana).
type slotKey struct {
	start time.Time
	day   bool
}

func (k slotKey) id() int64 {
	if k.day {
		return k.start.Unix() + 1
	}
	return k.start.Unix()
}

type snapshots struct {
	mu      sync.Mutex
	dir     string
	done    map[int64]*Snapshot
	queued  map[int64]bool
	stack   []slotKey // lo que pidió alguien; se arma desde el final (lo último pedido primero)
	wake    chan struct{}
	started bool
	lastErr string // por qué falló la última foto (no se guarda la foto)
}

const (
	hourlyDays    = 7                // los últimos 7 días, una foto por hora; más atrás, una por día
	backgroundGap = 5 * time.Second  // la pausa del fondo entre una foto y la siguiente
	idleRetry     = 10 * time.Minute // sin nada que precargar, cada cuánto vuelve a mirar
)

func (a *app) snaps() *snapshots {
	a.snapOnce.Do(func() {
		s := &snapshots{dir: filepath.Join(a.root, "tempo", ".data", "snapshots"), done: map[int64]*Snapshot{}, queued: map[int64]bool{}, wake: make(chan struct{}, 1)}
		s.load()
		a.snapshots = s
	})
	return a.snapshots
}

// load lee las fotos guardadas en disco.
func (s *snapshots) load() {
	entries, err := os.ReadDir(s.dir)
	if err != nil {
		return
	}
	for _, e := range entries {
		key, err := strconv.ParseInt(strings.TrimSuffix(e.Name(), ".json"), 10, 64)
		if err != nil || !strings.HasSuffix(e.Name(), ".json") {
			continue
		}
		b, err := os.ReadFile(filepath.Join(s.dir, e.Name()))
		if err != nil {
			continue
		}
		var snap Snapshot
		if json.Unmarshal(b, &snap) == nil {
			s.done[key] = &snap
		}
	}
	log.Printf("tempo: %d fotos del pasado leídas del disco", len(s.done))
}

func (s *snapshots) save(key int64, snap *Snapshot) {
	if err := os.MkdirAll(s.dir, 0o755); err != nil {
		return
	}
	b, err := json.Marshal(snap)
	if err != nil {
		return
	}
	name := strconv.FormatInt(key, 10)
	tmp := filepath.Join(s.dir, name+".tmp")
	if os.WriteFile(tmp, b, 0o644) == nil {
		_ = os.Rename(tmp, filepath.Join(s.dir, name+".json"))
	}
}

// hourlyFrom: desde dónde las fotos son por hora (00:00 de hace 7 días).
func (a *app) hourlyFrom() time.Time {
	return startOfDay(time.Now().In(a.zone)).AddDate(0, 0, -hourlyDays)
}

// slot: el tramo de la foto de `at`: su hora en los últimos 7 días, su día más atrás.
func (a *app) slot(at time.Time) slotKey {
	at = at.In(a.zone)
	if !at.Before(a.hourlyFrom()) {
		return slotKey{start: at.Truncate(time.Hour)}
	}
	return slotKey{start: startOfDay(at), day: true}
}

func (k slotKey) next() slotKey {
	if k.day {
		return slotKey{start: k.start.AddDate(0, 0, 1), day: true}
	}
	return slotKey{start: k.start.Add(time.Hour)}
}

// end: hasta cuándo mide la foto del tramo: su último segundo, o ahora si todavía no terminó.
func (k slotKey) end() (time.Time, bool) {
	e := k.start.Add(time.Hour)
	if k.day {
		e = k.start.AddDate(0, 0, 1)
	}
	e = e.Add(-time.Second)
	if e.After(time.Now()) {
		return time.Now(), true
	}
	return e, false
}

// snapshotFor devuelve la foto del tramo de `at` si ya está (o la más cercana anterior, para que el tablero no quede
// vacío mientras se arma) y pide que se arme la que falte, más las dos siguientes (para el play).
func (a *app) snapshotFor(at time.Time) (*Snapshot, SnapshotView) {
	s := a.snaps()
	k := a.slot(at)
	s.mu.Lock()
	defer s.mu.Unlock()
	a.startSnapshotWorker(s)
	keys := []slotKey{k, k.next(), k.next().next()}
	for i := 2; i >= 0; i-- { // la pedida, al final: queda arriba de la pila
		kk := keys[i]
		if kk.start.After(time.Now()) {
			continue
		}
		if snap := s.done[kk.id()]; snap != nil && !snap.partial {
			continue
		}
		if s.queued[kk.id()] {
			for j, x := range s.stack {
				if x.id() == kk.id() {
					s.stack = append(s.stack[:j:j], s.stack[j+1:]...)
					break
				}
			}
		}
		s.queued[kk.id()] = true
		s.stack = append(s.stack, kk)
	}
	for len(s.stack) > 9 { // al arrastrar la barra se piden muchas de paso: sólo quedan las últimas 9
		delete(s.queued, s.stack[0].id())
		s.stack = s.stack[1:]
	}
	select {
	case s.wake <- struct{}{}:
	default:
	}
	if snap := s.done[k.id()]; snap != nil {
		return snap, SnapshotView{Ready: true, Hour: k.start}
	}
	// mientras tanto, la anterior más cercana: unas horas antes, o el día anterior
	for i := 1; i <= 3 && !k.day; i++ {
		if snap := s.done[k.start.Add(-time.Duration(i)*time.Hour).Unix()]; snap != nil {
			return snap, SnapshotView{Ready: false, Hour: snap.Hour}
		}
	}
	if snap := s.done[slotKey{start: startOfDay(k.start).AddDate(0, 0, -1), day: true}.id()]; snap != nil {
		return snap, SnapshotView{Ready: false, Hour: snap.Hour}
	}
	return nil, SnapshotView{Ready: false, Hour: k.start, Err: s.lastErr}
}

func (a *app) startSnapshotWorker(s *snapshots) {
	if !s.started {
		s.started = true
		go a.snapshotWorker()
	}
}

// origin: el primer mes con solicitudes (hasta dónde se precarga).
func (a *app) origin() time.Time {
	if ms := a.mem.boardView().Months; len(ms) > 0 {
		if t, err := time.ParseInLocation("2006-01", ms[0].Month, a.zone); err == nil {
			return t
		}
	}
	return time.Time{}
}

// missing: las fotos que faltan, de la más nueva a la más vieja: las horas de los últimos 7 días (sin la en curso),
// después los días hasta el origen. Con `first`, sólo la primera.
func (a *app) missing(s *snapshots, first bool) []slotKey {
	now := time.Now().In(a.zone)
	var out []slotKey
	add := func(k slotKey) bool {
		if s.done[k.id()] == nil && !s.queued[k.id()] {
			out = append(out, k)
			return first
		}
		return false
	}
	for t := now.Truncate(time.Hour).Add(-time.Hour); !t.Before(a.hourlyFrom()); t = t.Add(-time.Hour) {
		if add(slotKey{start: t}) {
			return out
		}
	}
	origin := a.origin()
	if origin.IsZero() { // la historia todavía no cargó: no se sabe hasta dónde
		return out
	}
	for t := a.hourlyFrom().AddDate(0, 0, -1); !t.Before(origin); t = t.AddDate(0, 0, -1) {
		if add(slotKey{start: t, day: true}) {
			return out
		}
	}
	return out
}

func (a *app) snapshotWorker() {
	s := a.snaps()
	fails := 0
	for {
		s.mu.Lock()
		var k slotKey
		ok, background := false, false
		loaded := a.mem.info().Requests > 0 && !a.origin().IsZero()
		if len(s.stack) > 0 {
			k, ok = s.stack[len(s.stack)-1], true
			s.stack = s.stack[:len(s.stack)-1]
		} else if loaded { // el fondo, cuando la memoria y la historia ya cargaron
			if m := a.missing(s, true); len(m) > 0 {
				k, ok, background = m[0], true, true
				s.queued[k.id()] = true
			}
		}
		s.mu.Unlock()
		if !ok {
			wait := idleRetry // sin nada que precargar, vuelve a mirar en un rato
			if !loaded {      // recién arrancó: la memoria o la historia todavía cargan
				wait = 5 * time.Second
			}
			select {
			case <-s.wake:
			case <-time.After(wait):
			}
			continue
		}
		snap := a.buildSnapshot(k)
		s.mu.Lock()
		delete(s.queued, k.id())
		if snap.Err == "" {
			s.done[k.id()] = snap
			s.lastErr = ""
			if !snap.partial {
				s.save(k.id(), snap)
			}
			fails = 0
		} else { // una que falló no se guarda: se vuelve a intentar después
			s.lastErr = snap.Err
			fails++
		}
		s.mu.Unlock()
		if background { // el fondo no apura: una pausa entre foto y foto, más larga si viene fallando (la VPN, Redash)
			wait := backgroundGap
			if fails > 0 {
				wait = time.Duration(min(fails, 6)) * time.Minute
			}
			select {
			case <-s.wake: // si alguien pide algo, se atiende ya
			case <-time.After(wait):
			}
		}
	}
}

// buildSnapshot arma la foto de un tramo: atención, cartera y lo del año, en paralelo (~10 s).
func (a *app) buildSnapshot(k slotKey) *Snapshot {
	snap := &Snapshot{Hour: k.start, Day: k.day}
	at, partial := k.end()
	snap.partial = partial
	t0 := time.Now()
	var wg sync.WaitGroup
	var errA, errP, errY error
	wg.Add(3)
	go func() {
		defer wg.Done()
		att, _, err := computeAttention(a, at)
		if errA = err; err == nil {
			snap.Attention = &att
		}
	}()
	go func() {
		defer wg.Done()
		pf, _, err := computePortfolio(a, at, false)
		if errP = err; err == nil {
			snap.Portfolio = &pf
		}
	}()
	go func() { // lo del año: los tops, la historia (sólo se recuenta el mes de ese momento) y la carrera
		defer wg.Done()
		y := &YearAt{}
		var err error
		if y.TopLenders, y.TopMerchants, err = computeTops(a, at); err != nil {
			errY = err
			return
		}
		if y.Months, err = historyAt(a, a.mem.boardView().Months, at); err != nil {
			errY = err
			return
		}
		race, lives, _, err := computeLives(a, at)
		if err != nil {
			errY = err
			return
		}
		y.Race, y.Lives = &race, lives
		snap.Year = y
		if m, err := computeMonth(a, at); err == nil {
			snap.Month = m
		}
	}()
	wg.Wait()
	for _, err := range []error{errA, errP, errY} {
		if err != nil {
			snap.Err = err.Error()
			break
		}
	}
	what := k.start.Format("02/01/2006 15:04")
	if k.day {
		what = "el día " + k.start.Format("02/01/2006")
	}
	log.Printf("tempo: foto de %s en %s", what, time.Since(t0).Round(time.Millisecond))
	return snap
}

// SnapshotsInfo: cuántas fotos del pasado hay listas y cuántas faltan (para la interfaz y `bin/tempo status`).
type SnapshotsInfo struct {
	Ready   int `json:"ready"`
	Missing int `json:"missing"`
}

func (a *app) snapshotsInfo() SnapshotsInfo {
	s := a.snaps()
	s.mu.Lock()
	defer s.mu.Unlock()
	a.startSnapshotWorker(s)
	ready := 0
	for _, v := range s.done {
		if !v.partial {
			ready++
		}
	}
	return SnapshotsInfo{Ready: ready, Missing: len(a.missing(s, false))}
}
