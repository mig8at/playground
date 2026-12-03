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
	"strings"
	"time"
)

// Promo: un suceso del día y la propaganda que lo cuenta.
type Promo struct {
	Panel string    `json:"panel"` // el id del panel que se muestra
	At    time.Time `json:"at"`
	Text  string    `json:"text"`
	Name  string    `json:"name,omitempty"`  // de quién habla (Volvió)
	Count int       `json:"count,omitempty"` // su cifra (los días que llevaba sin vender)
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
	// TERCERA TANDA (2026-11-28), simulada antes con los 28 días guardados (mediana por día):
	//   - `heartbeat`: una ráfaga, 8 ventas en 10 minutos, con 30 min de descanso (3 al día; 5 en 5 min daba 5,5);
	//   - `day-forecast`: hoy ya vendió lo de un día normal entero (0 a 1);
	//   - `comeback`: vende alguien que no vendía hace 7 días o más y sí antes, dentro de lo que cubre el ritmo (1 entidad
	//     y 1 comercio al día).
	// Descartados: «pasa su día normal entero» por entidad o comercio (3 + 3 al día, pero repite a «dobla su normal») y
	// las centenas del día (lo dice El marcador).
	normDay := 0.0
	for _, d := range ndays {
		for _, x := range pace[d] {
			normDay += float64(x) / float64(len(ndays))
		}
	}
	normDayDone, lastBurst := false, time.Time{}
	daysSince := func(by map[string]map[int64][]int, id int64) int { // hace cuántos días vendió por última vez (0: no se sabe)
		if pd == nil {
			return 0
		}
		for k := 1; k <= pd.Days; k++ {
			if _, ok := by[today.AddDate(0, 0, -k).Format("2006-01-02")][id]; ok {
				return k
			}
		}
		return 0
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
			if i >= 20 { // desde la venta 21: antes, cualquier venta era «la más grande» (4,5 al día; así, 2,5)
				out = append(out, Promo{Panel: "biggest-sale", At: s.at, Text: fmt.Sprintf("La venta más grande del día: $%s M en %s", thousands(int(s.amount/1e6)), short(m.alliedName(s.merchant)))})
			}
		}
		// la ciudad que va primera (la de la sucursal), desde la décima venta
		if city := m.cities[s.branch]; city != "" {
			byCity[city]++
			if cityLeader == "" || byCity[city] > byCity[cityLeader] {
				if cityLeader != "" && city != cityLeader && i >= 9 {
					out = append(out, Promo{Panel: "top-cities", At: s.at, Text: fmt.Sprintf("%s pasa a ser la ciudad que más vende hoy, con %d", city, byCity[city])})
				}
				cityLeader = city
			}
		}
		if i >= 7 && s.at.Sub(sales[i-7].at) <= 10*time.Minute && s.at.Sub(lastBurst) > 30*time.Minute {
			lastBurst = s.at
			out = append(out, Promo{Panel: "heartbeat", At: s.at, Text: "Una ráfaga: 8 ventas en 10 minutos"})
		}
		if !normDayDone && normDay >= 10 && float64(i+1) > normDay {
			normDayDone = true
			out = append(out, Promo{Panel: "day-forecast", At: s.at, Text: fmt.Sprintf("Hoy ya vendió lo de un día normal: %d ventas", i+1)})
		}
		if byLender[s.lender] == 0 {
			if n := daysSince(pd.lendersOrNil(), s.lender); n >= 8 {
				out = append(out, Promo{Panel: "comeback", At: s.at, Name: short(m.lenderName(s.lender)), Count: n, Text: fmt.Sprintf("%s volvió a vender: no vendía hace %d días", short(m.lenderName(s.lender)), n)})
			}
		}
		if byMerchant[s.merchant] == 0 {
			if n := daysSince(pd.merchantsOrNil(), s.merchant); n >= 8 {
				out = append(out, Promo{Panel: "comeback", At: s.at, Name: short(m.alliedName(s.merchant)), Count: n, Text: fmt.Sprintf("%s volvió a vender: no vendía hace %d días", short(m.alliedName(s.merchant)), n)})
			}
		}
		byLender[s.lender]++
		byMerchant[s.merchant]++
		if leader == 0 || byLender[s.lender] > byLender[leader] {
			if leader != 0 && s.lender != leader && i >= 9 {
				out = append(out, Promo{Panel: "race-today", At: s.at, Text: fmt.Sprintf("%s pasa a ir primera, con %d ventas", short(m.lenderName(s.lender)), byLender[s.lender])})
			}
			leader = s.lender
		}
		// con 10 ventas o más: con 5, «dobla su normal» saltaba 8 veces al día sólo por azar (así, 3)
		if n := byLender[s.lender]; n >= 10 && !movedL[s.lender] {
			if norm := normalAt(pd.lendersOrNil(), s.lender, s.at); norm >= 0 && float64(n) >= 2*norm {
				movedL[s.lender] = true
				out = append(out, Promo{Panel: "movers", At: s.at, Text: fmt.Sprintf("%s lleva %d ventas: el doble de lo normal", short(m.lenderName(s.lender)), n)})
			}
		}
		if n := byMerchant[s.merchant]; n >= 10 && !movedM[s.merchant] {
			if norm := normalAt(pd.merchantsOrNil(), s.merchant, s.at); norm >= 0 && float64(n) >= 2*norm {
				movedM[s.merchant] = true
				out = append(out, Promo{Panel: "movers", At: s.at, Text: fmt.Sprintf("%s lleva %d ventas: el doble de lo normal", short(m.alliedName(s.merchant)), n)})
			}
		}
		if !bestDayDone && monthDays >= 3 && i+1 > bestDay {
			bestDayDone = true
			out = append(out, Promo{Panel: "month-days", At: s.at, Text: fmt.Sprintf("Hoy ya es el mejor día del mes: %d ventas", i+1)})
		}
	}
	// las horas que ya cerraron
	for h := 0; h < now.Hour(); h++ {
		if bestHour > 0 && perHour[h] > bestHour {
			out = append(out, Promo{Panel: "week-heat", At: today.Add(time.Duration(h+1) * time.Hour), Text: fmt.Sprintf("De %d a %d fue la mejor hora de la semana: %d ventas", h, h+1, perHour[h])})
		}
	}
	// SEGUNDA TANDA (2026-11-28), con lo que traen otras fuentes y sólo para el día de hoy:
	// cada 100 personas preaprobadas por CreditopX (creditopx_preapproved.go, cada minuto)
	if pt := m.board.PreapprovedTimes; pt != nil && pt.Day == today.Format("2006-01-02") {
		for k := 100; k <= len(pt.Times); k += 100 {
			if at := time.UnixMilli(pt.Times[k-1]).In(m.zone); !at.After(now) {
				out = append(out, Promo{Panel: "preapproved", At: at, Text: fmt.Sprintf("CreditopX ya preaprobó a %d personas hoy", k)})
			}
		}
	}
	// un crédito CreditopX llegó a paz y salvo: el último que vio la fuente de cartera (cada 10 min)
	if pf := m.board.Portfolio; pf != nil && !pf.PaidOff.Last.IsZero() && !pf.PaidOff.Last.Before(today) && !pf.PaidOff.Last.After(now) {
		out = append(out, Promo{Panel: "paid-off", At: pf.PaidOff.Last, Text: fmt.Sprintf("Un crédito llegó a paz y salvo: van %d en el mes", pf.PaidOff.Month)})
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

// short: el nombre sin lo que va después de « - » («Bancolombia - Compra y paga después» → «Bancolombia»): el texto del
// suceso sale en grande en la pantalla.
func short(name string) string {
	if i := strings.Index(name, " - "); i > 0 {
		return name[:i]
	}
	return name
}

// streakDays: la RACHA (idea tomada de las guías de tableros de ventas: mostrar constancia, no sólo quién va primero):
// cuántos días seguidos, terminando ayer, cerraron por encima de lo normal de su día de la semana (el promedio de ese
// mismo día en las 4 semanas anteriores, del ritmo).
func streakDays(pace map[string][]int, today time.Time) int {
	total := func(d time.Time) (int, bool) {
		sl, ok := pace[d.Format("2006-01-02")]
		n := 0
		for _, x := range sl {
			n += x
		}
		return n, ok
	}
	streak := 0
	for d := today.AddDate(0, 0, -1); streak < 60; d = d.AddDate(0, 0, -1) {
		n, _ := total(d)
		sum, weeks := 0, 0
		for k := 1; k <= 4; k++ {
			if x, ok := total(d.AddDate(0, 0, -7*k)); ok {
				sum += x
				weeks++
			}
		}
		if weeks < 3 || float64(n) <= float64(sum)/float64(weeks) {
			break
		}
		streak++
	}
	return streak
}
