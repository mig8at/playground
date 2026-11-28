package main

// LAS PROPAGANDAS POR SUCESO (Miguel, 2026-11-28: «hay propagandas que podrían activarse bajo un suceso específico: un
// acumulado y de repente, ¡pum!, encaja mostrarla»). Una propaganda dice una cosa del día; sale mejor justo cuando pasa
// lo que cuenta. Acá se detectan los sucesos del día, recorriendo las ventas de hoy de la memoria en orden (así existen
// también para un día viejo de la línea de tiempo y no hay que recordar nada entre lecturas). La TV los muestra en el
// siguiente cambio de canal (`buildChannel`, src/led/panels.js).
//
// Cuáles, y cuántas veces saltan (simulado con los 28 días guardados en disco, mediana por día):
//   - `biggest-sale`: entra una venta más grande que todas las de hoy, desde la sexta (4 al día);
//   - `race-today`: cambia la entidad que va primera, desde la décima venta (2 al día). El líder de comercios casi no
//     cambia (0) y el orden de los cinco primeros cambia demasiado (22): no disparan;
//   - `movers`: una entidad o un comercio dobla su normal a esa hora con 5 ventas o más (4 + 4 al día);
//   - `week-heat`: cierra una hora con más ventas que cualquier hora de los 6 días anteriores (0 a 1);
//   - `month-days`: hoy pasa al mejor día del mes (0 a 1).
// «La primera venta del día de una entidad o comercio» salta 48 veces al día: no es un suceso.
// Segunda tanda: `top-cities` (cambia la ciudad que va primera), `preapproved` (cada 100 preaprobadas de CreditopX) y
// `paid-off` (un crédito llegó a paz y salvo). El recaudo quedó afuera: «pasa al mes pasado a la misma fecha» compara
// contra una base que se mueve todo el día, así que no hay un instante limpio.

import (
	"fmt"
	"sort"
	"time"
)

// Promo: un suceso del día y la propaganda que lo cuenta.
type Promo struct {
	Panel string    `json:"panel"` // el id del panel que se muestra
	At    time.Time `json:"at"`
	Text  string    `json:"text"`
}

func (m *Memory) promosAt(now time.Time) []Promo {
	m.mu.RLock()
	defer m.mu.RUnlock()
	now = now.In(m.zone)
	today := startOfDay(now)
	type sale struct {
		at       time.Time
		lender   int64
		merchant int64
		branch   int64
		amount   float64
	}
	var sales []sale
	for _, r := range m.requests {
		if r.DisbursedAt != nil && !r.DisbursedAt.Before(today) && !r.DisbursedAt.After(now) {
			sales = append(sales, sale{*r.DisbursedAt, r.LenderID, r.AlliedID, r.BranchID, r.Amount})
		}
	}
	sort.Slice(sales, func(i, j int) bool { return sales[i].at.Before(sales[j].at) })
	out := []Promo{}
	pd, pace := m.board.PaceDetail, m.board.Pace
	ndays := normalDays(pd, now)
	normalAt := func(by map[string]map[int64][]int, id int64, at time.Time) float64 {
		if len(ndays) == 0 {
			return -1
		}
		sum := 0.0
		for _, d := range ndays {
			sum += upToNow(by[d][id], at)
		}
		return sum / float64(len(ndays))
	}
	// el mejor día del mes hasta ayer, y la mejor hora de los 6 días anteriores, del ritmo
	bestDay, monthDays, bestHour := 0, 0, 0
	for d := today.AddDate(0, 0, -1); d.Month() == today.Month() && pace != nil; d = d.AddDate(0, 0, -1) {
		n := 0
		for _, x := range pace[d.Format("2006-01-02")] {
			n += x
		}
		monthDays++
		if n > bestDay {
			bestDay = n
		}
	}
	for k := 1; k <= 6 && pace != nil; k++ {
		sl := pace[today.AddDate(0, 0, -k).Format("2006-01-02")]
		for h := 0; h+3 < len(sl); h += 4 {
			if n := sl[h] + sl[h+1] + sl[h+2] + sl[h+3]; n > bestHour {
				bestHour = n
			}
		}
	}
	maxAmount, leader, bestDayDone := 0.0, int64(0), false
	byLender, byMerchant := map[int64]int{}, map[int64]int{}
	movedL, movedM := map[int64]bool{}, map[int64]bool{}
	perHour := make([]int, 24)
	byCity, cityLeader := map[string]int{}, ""
	for i, s := range sales {
		perHour[s.at.Hour()]++
		if s.amount > maxAmount {
			maxAmount = s.amount
			if i >= 5 {
				out = append(out, Promo{"biggest-sale", s.at, fmt.Sprintf("La venta más grande del día: $%s M en %s", thousands(int(s.amount/1e6)), m.alliedName(s.merchant))})
			}
		}
		// la ciudad que va primera (la de la sucursal), desde la décima venta
		if city := m.cities[s.branch]; city != "" {
			byCity[city]++
			if cityLeader == "" || byCity[city] > byCity[cityLeader] {
				if cityLeader != "" && city != cityLeader && i >= 9 {
					out = append(out, Promo{"top-cities", s.at, fmt.Sprintf("%s pasa a ser la ciudad que más vende hoy, con %d", city, byCity[city])})
				}
				cityLeader = city
			}
		}
		byLender[s.lender]++
		byMerchant[s.merchant]++
		if leader == 0 || byLender[s.lender] > byLender[leader] {
			if leader != 0 && s.lender != leader && i >= 9 {
				out = append(out, Promo{"race-today", s.at, fmt.Sprintf("%s pasa a ir primera, con %d ventas", m.lenderName(s.lender), byLender[s.lender])})
			}
			leader = s.lender
		}
		if n := byLender[s.lender]; n >= 5 && !movedL[s.lender] {
			if norm := normalAt(pd.lendersOrNil(), s.lender, s.at); norm >= 0 && float64(n) >= 2*norm {
				movedL[s.lender] = true
				out = append(out, Promo{"movers", s.at, fmt.Sprintf("%s lleva %d ventas: el doble de lo normal", m.lenderName(s.lender), n)})
			}
		}
		if n := byMerchant[s.merchant]; n >= 5 && !movedM[s.merchant] {
			if norm := normalAt(pd.merchantsOrNil(), s.merchant, s.at); norm >= 0 && float64(n) >= 2*norm {
				movedM[s.merchant] = true
				out = append(out, Promo{"movers", s.at, fmt.Sprintf("%s lleva %d ventas: el doble de lo normal", m.alliedName(s.merchant), n)})
			}
		}
		if !bestDayDone && monthDays >= 3 && i+1 > bestDay {
			bestDayDone = true
			out = append(out, Promo{"month-days", s.at, fmt.Sprintf("Hoy ya es el mejor día del mes: %d ventas", i+1)})
		}
	}
	// las horas que ya cerraron
	for h := 0; h < now.Hour(); h++ {
		if bestHour > 0 && perHour[h] > bestHour {
			out = append(out, Promo{"week-heat", today.Add(time.Duration(h+1) * time.Hour), fmt.Sprintf("De %d a %d fue la mejor hora de la semana: %d ventas", h, h+1, perHour[h])})
		}
	}
	// SEGUNDA TANDA (2026-11-28), con lo que traen otras fuentes y sólo para el día de hoy:
	// cada 100 personas preaprobadas por CreditopX (creditopx_preapproved.go, cada minuto)
	if pt := m.board.PreapprovedTimes; pt != nil && pt.Day == today.Format("2006-01-02") {
		for k := 100; k <= len(pt.Times); k += 100 {
			if at := time.UnixMilli(pt.Times[k-1]).In(m.zone); !at.After(now) {
				out = append(out, Promo{"preapproved", at, fmt.Sprintf("CreditopX ya preaprobó a %d personas hoy", k)})
			}
		}
	}
	// un crédito CreditopX llegó a paz y salvo: el último que vio la fuente de cartera (cada 10 min)
	if pf := m.board.Portfolio; pf != nil && !pf.PaidOff.Last.IsZero() && !pf.PaidOff.Last.Before(today) && !pf.PaidOff.Last.After(now) {
		out = append(out, Promo{"paid-off", pf.PaidOff.Last, fmt.Sprintf("Un crédito llegó a paz y salvo: van %d en el mes", pf.PaidOff.Month)})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].At.Before(out[j].At) })
	return out
}

func (pd *PaceDetail) lendersOrNil() map[string]map[int64][]int {
	if pd == nil {
		return nil
	}
	return pd.Lenders
}

func (pd *PaceDetail) merchantsOrNil() map[string]map[int64][]int {
	if pd == nil {
		return nil
	}
	return pd.Merchants
}
