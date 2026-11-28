package main

// LOS MONTOS Y LA VELOCIDAD (Miguel, 2026-11-28: «los rangos de montos que más pide la gente; buscá otras que puedan
// encajar»). Dos repartos de LOS ÚLTIMOS 7 DÍAS (con hoy), de la memoria (así viajan con la línea de tiempo), cada uno
// contra LO USUAL: el mismo reparto en los días anteriores que la memoria guarda (~25). Empezaron por día; pasaron a 7
// días porque el reparto de un día se mueve solo (medido: un rango de la velocidad se corre 5,5 puntos por día y 2,6 por
// semana; la mediana de solicitud a venta va de 21 a 42 minutos según el día).
//   - Amounts: las solicitudes de hoy por rango del monto pedido (`COALESCE(final_amount, amount, purchase_amount)`), y
//     cuántas de cada rango se vendieron;
//   - Speed: las ventas de hoy por cuánto pasó entre que entró la solicitud y se vendió, con la mediana.

import (
	"sort"
	"time"
)

// SpreadBucket: un rango del reparto.
type SpreadBucket struct {
	Label string  `json:"label"`
	Today int     `json:"today"`
	Sold  int     `json:"sold,omitempty"` // de ésas, las vendidas (sólo en los montos)
	Usual float64 `json:"usual"`          // la parte (0 a 1) que suele llevar ese rango
}

// Spread: un reparto del día.
type Spread struct {
	Total       int            `json:"total"`
	Buckets     []SpreadBucket `json:"buckets"`
	Median      float64        `json:"median,omitempty"`      // la mediana de hoy (minutos, en la velocidad)
	MedianUsual float64        `json:"medianUsual,omitempty"` // la usual
}

var amountEdges = []float64{500e3, 1e6, 2e6, 5e6, 10e6}
var amountLabels = []string{"-500K", "500K-1M", "1-2M", "2-5M", "5-10M", "+10M"}
var speedEdges = []float64{10, 30, 60, 180, 1440} // minutos
var speedLabels = []string{"-10 MIN", "10-30 MIN", "30-60 MIN", "1-3 H", "3-24 H", "+1 DIA"}

func bucketOf(edges []float64, v float64) int {
	for i, e := range edges {
		if v < e {
			return i
		}
	}
	return len(edges)
}

func median(xs []float64) float64 {
	if len(xs) == 0 {
		return 0
	}
	sort.Float64s(xs)
	return xs[len(xs)/2]
}

func (m *Memory) spreadsOf(now time.Time) (amounts, speed *Spread) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	now = now.In(m.zone)
	today := startOfDay(now).AddDate(0, 0, -6) // la ventana: los últimos 7 días, con hoy
	amounts = &Spread{Buckets: make([]SpreadBucket, len(amountLabels))}
	speed = &Spread{Buckets: make([]SpreadBucket, len(speedLabels))}
	for i, l := range amountLabels {
		amounts.Buckets[i].Label = l
	}
	for i, l := range speedLabels {
		speed.Buckets[i].Label = l
	}
	usualA, usualS := make([]int, len(amountLabels)), make([]int, len(speedLabels))
	nA, nS := 0, 0
	var minsToday, minsUsual []float64
	for _, r := range m.requests {
		if r.CreatedAt.After(now) {
			continue
		}
		if r.Amount > 0 {
			k := bucketOf(amountEdges, r.Amount)
			if !r.CreatedAt.Before(today) {
				amounts.Buckets[k].Today++
				amounts.Total++
				if r.DisbursedAt != nil && !r.DisbursedAt.After(now) {
					amounts.Buckets[k].Sold++
				}
			} else {
				usualA[k]++
				nA++
			}
		}
		if d := r.DisbursedAt; d != nil && !d.After(now) {
			mins := d.Sub(r.CreatedAt).Minutes()
			if mins < 0 {
				continue
			}
			k := bucketOf(speedEdges, mins)
			if !d.Before(today) {
				speed.Buckets[k].Today++
				speed.Total++
				minsToday = append(minsToday, mins)
			} else {
				usualS[k]++
				nS++
				minsUsual = append(minsUsual, mins)
			}
		}
	}
	for i := range amounts.Buckets {
		if nA > 0 {
			amounts.Buckets[i].Usual = float64(usualA[i]) / float64(nA)
		}
	}
	for i := range speed.Buckets {
		if nS > 0 {
			speed.Buckets[i].Usual = float64(usualS[i]) / float64(nS)
		}
	}
	speed.Median, speed.MedianUsual = median(minsToday), median(minsUsual)
	return amounts, speed
}
