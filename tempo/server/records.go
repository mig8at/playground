package main

// EL RÉCORD DE VENTAS EN UN DÍA (Miguel, 2026-11-27: «el récord desde el origen: cuando un día tenga el día con más
// ventas»). Un día es récord cuando vende más que cualquier día anterior desde el origen (desde el segundo mes, para no
// marcar cada día del arranque). El momento es el EXACTO en que se rompió: la venta número «récord anterior + 1» de ese
// día (~1,4 s por récord, una vez: se guardan). Hoy se mira en la memoria, así que un récord de hoy se ve en cuanto pasa.
//
// Medido el 2026-11-27: 29 récords desde el origen; el último, 913 ventas el 31-oct-2025, que superó las 891 del día
// anterior a las 20:57.

import (
	"fmt"
	"sort"
	"sync"
	"time"
)

// DayRecord: un récord de ventas en un día y el momento en que se rompió.
type DayRecord struct {
	At      time.Time `json:"at"`      // la venta que lo rompió
	Count   int       `json:"count"`   // las ventas del día en ese momento (el récord anterior + 1)
	Total   int       `json:"total"`   // las ventas de ese día entero (o hasta ahora, si es hoy)
	Prev    int       `json:"prev"`    // el récord que superó
	PrevDay time.Time `json:"prevDay"` // el día de ese récord
}

var recordMoments = struct {
	sync.Mutex
	at map[string]time.Time // día → la venta que rompió el récord
}{at: map[string]time.Time{}}

func loadRecords(a *app) ([]DayRecord, error) {
	origin := a.origin()
	if origin.IsZero() {
		return nil, nil
	}
	act, err := a.activityDaily(origin)
	if err != nil {
		return nil, err
	}
	today := startOfDay(time.Now().In(a.zone))
	out := []DayRecord{}
	best, bestDay := 0, time.Time{}
	for i, n := range act.Sales {
		day := act.From.AddDate(0, 0, i)
		if !day.Before(today) {
			break // hoy se mira en la memoria (la actividad diaria se guarda una hora)
		}
		if n <= best {
			continue
		}
		if day.After(origin.AddDate(0, 1, 0)) {
			key := day.Format("2006-01-02")
			recordMoments.Lock()
			t, ok := recordMoments.at[key]
			recordMoments.Unlock()
			if !ok {
				rows, err := a.rows(fmt.Sprintf("SELECT disbursed_at FROM user_requests WHERE disbursed_at >= '%s' AND disbursed_at < '%s' ORDER BY disbursed_at LIMIT 1 OFFSET %d",
					sqlTime(day), sqlTime(day.AddDate(0, 0, 1)), best))
				if err != nil {
					return out, err
				}
				if len(rows) > 0 {
					t, ok = parseTime(rows[0]["disbursed_at"], a.zone)
				}
				if ok {
					recordMoments.Lock()
					recordMoments.at[key] = t
					recordMoments.Unlock()
				}
			}
			if ok {
				out = append(out, DayRecord{At: t, Count: best + 1, Total: n, Prev: best, PrevDay: bestDay})
			}
		}
		best, bestDay = n, day
	}
	// hoy, de la memoria: si ya superó el récord, en qué venta
	if times := a.mem.salesBetween(today, time.Now()); len(times) > best && best > 0 {
		out = append(out, DayRecord{At: times[best], Count: best + 1, Total: len(times), Prev: best, PrevDay: bestDay})
	}
	return out, nil
}

// salesBetween: las horas de las ventas entre `from` y `to`, de la más vieja a la más nueva.
func (m *Memory) salesBetween(from, to time.Time) []time.Time {
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := []time.Time{}
	for _, r := range m.requests {
		if r.DisbursedAt != nil && !r.DisbursedAt.Before(from) && !r.DisbursedAt.After(to) {
			out = append(out, *r.DisbursedAt)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Before(out[j]) })
	return out
}

// recordText: «supera las 891 del 30 oct 2025».
func recordText(r DayRecord) string {
	months := []string{"ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"}
	return fmt.Sprintf("supera las %s del %d %s %d", thousands(r.Prev), r.PrevDay.Day(), months[r.PrevDay.Month()-1], r.PrevDay.Year())
}
