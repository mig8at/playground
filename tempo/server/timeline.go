package main

// LA LÍNEA DE TIEMPO PARA LOS PANELES QUE NO SALEN DE LA MEMORIA (Miguel, 2026-11-27: «que la línea de tiempo también
// funcione en los de mes»). Lo de atención (attention.go) y la cartera (portfolio.go) son consultas a la base con
// ventanas de 30 días, del mes o de la causación de una noche: no se pueden sacar de la memoria. Para un momento del
// pasado se repiten esas consultas «a esa hora» (cada una sabe cortar su ventana en un momento) y se guarda el resultado:
// una FOTO POR HORA, que se arma la primera vez que alguien la pide (~15 s) y queda en memoria mientras el servidor
// viva. Se arma de a una, la última pedida primero (al arrastrar la barra, manda dónde quedó), y de paso se adelantan
// las dos horas siguientes (al darle play, ya están cuando llegan).

import (
	"log"
	"sync"
	"time"
)

// Snapshot: lo de atención y la cartera tal como estaban a una hora.
type Snapshot struct {
	Hour      time.Time   `json:"hour"`
	Attention *Attention  `json:"-"`
	Portfolio *Portfolio  `json:"-"`
	Year      *YearAt     `json:"-"`
	Month     *MonthCount `json:"-"` // lo del mes de esa hora, hasta esa hora (para un momento de otro mes)
	Err       string      `json:"error,omitempty"`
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

type snapshots struct {
	mu      sync.Mutex
	done    map[int64]*Snapshot
	queued  map[int64]bool
	stack   []int64 // lo que falta armar; se arma desde el final (lo último pedido primero)
	wake    chan struct{}
	started bool
	lastErr string // por qué falló la última foto (no se guarda la foto)
}

const maxSnapshots = 800 // 32 días × 24 h, con aire

func (a *app) snaps() *snapshots {
	a.snapOnce.Do(func() {
		a.snapshots = &snapshots{done: map[int64]*Snapshot{}, queued: map[int64]bool{}, wake: make(chan struct{}, 1)}
	})
	return a.snapshots
}

// snapshotFor devuelve la foto de la hora de `at` si ya está (o la más cercana anterior, de hasta 3 horas antes, para
// que el tablero no quede vacío mientras se arma) y pide que se arme la que falte.
func (a *app) snapshotFor(at time.Time) (*Snapshot, SnapshotView) {
	s := a.snaps()
	hour := at.In(a.zone).Truncate(time.Hour)
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.started {
		s.started = true
		go a.snapshotWorker()
	}
	// primero las dos siguientes y al final la pedida: la pedida queda arriba de la pila
	for k := 2; k >= 0; k-- {
		h := hour.Add(time.Duration(k) * time.Hour)
		if h.After(time.Now()) {
			continue
		}
		key := h.Unix()
		if s.done[key] == nil && !s.queued[key] {
			s.queued[key] = true
			s.stack = append(s.stack, key)
		} else if s.queued[key] && k == 0 { // ya estaba en la fila: pasa arriba
			for i, x := range s.stack {
				if x == key {
					s.stack = append(append(s.stack[:i:i], s.stack[i+1:]...), key)
					break
				}
			}
		}
	}
	// al arrastrar la barra se piden muchas horas de paso: sólo quedan las últimas 9 pedidas
	for len(s.stack) > 9 {
		delete(s.queued, s.stack[0])
		s.stack = s.stack[1:]
	}
	select {
	case s.wake <- struct{}{}:
	default:
	}
	if snap := s.done[hour.Unix()]; snap != nil {
		return snap, SnapshotView{Ready: true, Hour: hour, Err: snap.Err}
	}
	for k := 1; k <= 3; k++ {
		if snap := s.done[hour.Add(-time.Duration(k)*time.Hour).Unix()]; snap != nil {
			return snap, SnapshotView{Ready: false, Hour: snap.Hour}
		}
	}
	return nil, SnapshotView{Ready: false, Hour: hour, Err: s.lastErr}
}

func (a *app) snapshotWorker() {
	s := a.snaps()
	for range s.wake {
		for {
			s.mu.Lock()
			if len(s.stack) == 0 {
				s.mu.Unlock()
				break
			}
			key := s.stack[len(s.stack)-1]
			s.stack = s.stack[:len(s.stack)-1]
			s.mu.Unlock()

			hour := time.Unix(key, 0).In(a.zone)
			snap := &Snapshot{Hour: hour}
			// la foto de las HH:00 muestra lo que había al cerrar esa hora (HH:59:59), o ahora si la hora no terminó
			at := hour.Add(time.Hour - time.Second)
			if at.After(time.Now()) {
				at = time.Now()
			}
			t0 := time.Now()
			var wg sync.WaitGroup
			var errA, errP, errY error
			wg.Add(3)
			go func() { // las dos van en paralelo: ~9 s en vez de ~15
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
			go func() { // lo del año: los tops, la historia (sólo se recuenta el mes de esa hora) y la carrera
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
			if errA != nil {
				snap.Err = errA.Error()
			} else if errP != nil {
				snap.Err = errP.Error()
			} else if errY != nil {
				snap.Err = errY.Error()
			}
			log.Printf("tempo: foto de las %s en %s", hour.Format("02/01 15:04"), time.Since(t0).Round(time.Millisecond))

			s.mu.Lock()
			delete(s.queued, key)
			if snap.Err == "" {
				s.done[key] = snap
				s.lastErr = ""
			} else { // una que falló no se guarda: se vuelve a intentar la próxima vez que se pida
				s.lastErr = snap.Err
			}
			if len(s.done) > maxSnapshots { // se va la más vieja
				var oldest int64
				for k := range s.done {
					if oldest == 0 || k < oldest {
						oldest = k
					}
				}
				delete(s.done, oldest)
			}
			s.mu.Unlock()
		}
	}
}
