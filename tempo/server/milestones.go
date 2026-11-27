package main

// LOS TOPES (Miguel, 2026-11-27: «felicitar en topes como 100, 1.000, 10.000, 50.000…»). Cuando el total histórico de
// ventas de CreditOp llega a una cifra redonda, la pantalla felicita. El momento exacto es el de la venta que la alcanzó:
// la N-ésima por `disbursed_at` (~1,4 s por tope). Los ya encontrados no se vuelven a buscar; la fuente corre cada
// 10 minutos, así que un tope nuevo se ve a lo sumo 10 minutos después (y la mezcla «Todo» corta cuando llega).
//
// Medido el 2026-11-27: 127.051 ventas en total; la 100.000 fue el 13-jun-2026 a las 16:11.

import (
	"fmt"
	"sort"
	"sync"
	"time"
)

// Milestone: un tope y el momento de la venta que lo alcanzó.
type Milestone struct {
	N  int       `json:"n"`
	At time.Time `json:"at"`
}

// thresholds: los topes hasta `total`: 100, 500, 1.000, 5.000, 10.000, 25.000, 50.000, 75.000, 100.000 y después cada
// 25.000.
func thresholds(total int) []int {
	out := []int{}
	for _, n := range []int{100, 500, 1000, 5000, 10000, 25000, 50000, 75000, 100000} {
		if n <= total {
			out = append(out, n)
		}
	}
	for n := 125000; n <= total; n += 25000 {
		out = append(out, n)
	}
	return out
}

var milestoneCache = struct {
	sync.Mutex
	found map[int]time.Time
}{found: map[int]time.Time{}}

func loadMilestones(a *app, now time.Time) (int, error) {
	rows, err := a.rows("SELECT COUNT(*) AS n FROM user_requests WHERE disbursed_at IS NOT NULL")
	if err != nil || len(rows) == 0 {
		return 0, err
	}
	total := int(toFloat(rows[0]["n"]))
	for _, n := range thresholds(total) {
		milestoneCache.Lock()
		_, ok := milestoneCache.found[n]
		milestoneCache.Unlock()
		if ok {
			continue
		}
		rs, err := a.rows(fmt.Sprintf("SELECT disbursed_at FROM user_requests WHERE disbursed_at IS NOT NULL ORDER BY disbursed_at LIMIT 1 OFFSET %d", n-1))
		if err != nil {
			return 0, err
		}
		if len(rs) > 0 {
			if t, ok := parseTime(rs[0]["disbursed_at"], a.zone); ok {
				milestoneCache.Lock()
				milestoneCache.found[n] = t
				milestoneCache.Unlock()
			}
		}
	}
	milestoneCache.Lock()
	ms := make([]Milestone, 0, len(milestoneCache.found))
	for n, t := range milestoneCache.found {
		ms = append(ms, Milestone{N: n, At: t})
	}
	milestoneCache.Unlock()
	sort.Slice(ms, func(i, j int) bool { return ms[i].N < ms[j].N })
	a.mem.setBoard(func(b *Board) { b.Milestones, b.TotalSales = ms, total })
	return len(ms), nil
}

// hitosAt: los hitos que cortan la pantalla, hasta `at`: las primeras ventas por e-commerce de cada comercio y los
// topes. Como eventos, para que la mezcla los trate igual que a las primeras ventas.
func hitosAt(b Board, at time.Time) []Event {
	out := []Event{}
	for _, m := range b.Markers {
		if m.Kind == "first_ecommerce" && !m.At.After(at) {
			out = append(out, Event{Type: "first_ecommerce", At: m.At, Merchant: m.Merchant, Lender: m.Platform, Text: m.Label, Replay: true})
		}
	}
	for _, m := range b.Milestones {
		if !m.At.After(at) {
			out = append(out, Event{Type: "milestone", At: m.At, Count: m.N, Text: "Llegamos a " + thousands(m.N) + " ventas", Replay: true})
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].At.After(out[j].At) })
	if len(out) > 30 {
		out = out[:30]
	}
	return out
}
