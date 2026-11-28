package main

// MÁS HITOS QUE VALE LA PENA CELEBRAR (Miguel, 2026-11-28: «sigue buscando más hitos que valga la pena celebrar»). Con el
// mismo criterio de levels.go —pasa una vez en la historia y dice que CreditOp creció—, medidos en prod ese día:
//   - CLIENTES: la persona número N que recibe su primer crédito (1.000, 5.000, 10.000, 25.000 y de 25.000 en 25.000).
//     Llegamos a 100.000 en agosto de 2026; noviembre va en ~116.000.
//   - PLATA COLOCADA: el total desembolsado pasa $1.000 M, $5.000 M, $10.000 M, $25.000 M y de $50.000 M en $50.000 M.
//     $300.000 M el 19-sep-2026; hoy ~$337.700 M.
//   - MES RÉCORD EN PLATA: el mes con más plata vendida (desde que el mejor mes pasó $1.000 M). 16 desde 2024; el último,
//     octubre de 2026 con $16.641 M.
//   - COMERCIOS QUE YA VENDIERON: el comercio número 10, 25, 50, 100, 150, 200… en hacer su primera venta. Van 194.
//   - CIUDADES: la ciudad número 10, 25, 50, 75, 100, 150… con una venta. 100 en octubre de 2026.
//   - COMERCIOS VENDIENDO EN UN MES y ENTIDADES CON VENTAS EN UN MES: la primera vez que un mes llega a 10, 25, 50, 75,
//     100… (noviembre de 2026: 66 comercios; octubre: 60 entidades).
// Cada uno es una consulta (~3 s) en cada pasada de los hitos; el momento es la venta exacta que lo hizo pasar. Se excluyen
// los comercios de prueba y las ventas marcadas `is_test`.

import (
	"fmt"
	"sort"
	"strings"
	"sync"
	"time"

	connsql "creditop/my-tools/connectors/sql"
)

// Reach: un hito de alcance. Type es el tipo del evento (y la clase de la marca).
type Reach struct {
	Type  string    `json:"type"`
	N     int       `json:"n"`     // el número que se pasó (clientes, millones, comercios…)
	At    time.Time `json:"at"`    // la venta que lo hizo pasar
	Name  string    `json:"name"`  // el comercio, la ciudad o la entidad número N (si aplica)
	Month time.Time `json:"month"` // el mes, en los de un mes
	Prev  int       `json:"prev"`  // en el mes récord en plata: el récord anterior (millones)
	PrevM time.Time `json:"prevM"` // y su mes
	Total int       `json:"total"` // en el mes récord en plata: lo que vendió ese mes (millones)
}

func stepsOf(first []int, every, upTo int) []int {
	out := append([]int(nil), first...)
	for n := first[len(first)-1] + every; n <= upTo; n += every {
		out = append(out, n)
	}
	return out
}

var (
	clientSteps = stepsOf([]int{1000, 5000, 10000, 25000}, 25000, 2000000)
	amountSteps = stepsOf([]int{1000, 5000, 10000, 25000, 50000}, 50000, 5000000) // millones
	countSteps  = []int{10, 25, 50, 100, 150, 200, 250, 300, 400, 500, 750, 1000, 1500, 2000}
	citySteps   = []int{10, 25, 50, 75, 100, 150, 200, 300, 500, 750, 1000}
	activeSteps = []int{10, 25, 50, 75, 100, 150, 200, 300, 500}
)

func inList(ns []int) string {
	s := make([]string, len(ns))
	for i, n := range ns {
		s[i] = fmt.Sprint(n)
	}
	return strings.Join(s, ",")
}

func loadReaches(a *app) ([]Reach, error) {
	out := []Reach{}
	add := func(typ string, rows []connsql.Row, nCol, atCol, nameCol string) {
		for _, r := range rows {
			if t, ok := parseTime(r[atCol], a.zone); ok {
				x := Reach{Type: typ, N: int(toFloat(r[nCol])), At: t}
				if nameCol != "" {
					x.Name = fmt.Sprint(r[nameCol])
				}
				out = append(out, x)
			}
		}
	}
	// clientes: la primera venta de cada persona, en orden
	rows, err := a.rows(fmt.Sprintf(`SELECT y.rn, y.f FROM (SELECT z.f, ROW_NUMBER() OVER (ORDER BY z.f) rn FROM
		(SELECT MIN(disbursed_at) f FROM user_requests WHERE disbursed_at IS NOT NULL AND is_test = 0 GROUP BY user_id) z) y WHERE y.rn IN (%s)`, inList(clientSteps)))
	if err != nil {
		return out, err
	}
	add("client_milestone", rows, "rn", "f", "")
	// comercios que ya vendieron: la primera venta de cada comercio, en orden
	rows, err = a.rows(fmt.Sprintf(`SELECT y.rn, y.f, y.name FROM (SELECT z.f, z.name, ROW_NUMBER() OVER (ORDER BY z.f) rn FROM
		(SELECT MIN(ur.disbursed_at) f, a.name FROM user_requests ur JOIN allieds a ON a.id = ur.allied_id
		 WHERE ur.disbursed_at IS NOT NULL AND ur.is_test = 0 AND %s GROUP BY ur.allied_id, a.name) z) y WHERE y.rn IN (%s)`, notTestMerchant, inList(countSteps)))
	if err != nil {
		return out, err
	}
	add("merchant_count", rows, "rn", "f", "name")
	// ciudades: la primera venta en cada ciudad, en orden
	rows, err = a.rows(fmt.Sprintf(`SELECT y.rn, y.f, y.name FROM (SELECT z.f, z.name, ROW_NUMBER() OVER (ORDER BY z.f) rn FROM
		(SELECT MIN(ur.disbursed_at) f, c.name FROM user_requests ur JOIN allied_branches ab ON ab.id = ur.allied_branch_id
		 JOIN country_cities c ON c.id = ab.country_city_id WHERE ur.disbursed_at IS NOT NULL AND ur.is_test = 0 GROUP BY ab.country_city_id, c.name) z) y WHERE y.rn IN (%s)`, inList(citySteps)))
	if err != nil {
		return out, err
	}
	add("city_count", rows, "rn", "f", "name")
	// comercios y entidades con ventas en un mismo mes: la primera vez que un mes llegó a cada nivel
	for _, q := range []struct{ typ, join, key, cond string }{
		{"active_merchants", "JOIN allieds a ON a.id = ur.allied_id", "ur.allied_id, a.name", notTestMerchant},
		{"active_lenders", "JOIN lenders a ON a.id = ur.lender_id", "ur.lender_id, a.name", "1 = 1"},
	} {
		rows, err = a.rows(fmt.Sprintf(`SELECT y.rn, y.f, y.name FROM (SELECT z.f, z.name, ROW_NUMBER() OVER (PARTITION BY z.m ORDER BY z.f) rn FROM
			(SELECT DATE_FORMAT(ur.disbursed_at, '%%Y-%%m') m, MIN(ur.disbursed_at) f, a.name FROM user_requests ur %s
			 WHERE ur.disbursed_at IS NOT NULL AND ur.is_test = 0 AND %s GROUP BY m, %s) z) y WHERE y.rn IN (%s) ORDER BY y.f`, q.join, q.cond, q.key, inList(activeSteps)))
		if err != nil {
			return out, err
		}
		seen := map[int]bool{}
		for _, r := range rows {
			n := int(toFloat(r["rn"]))
			t, ok := parseTime(r["f"], a.zone)
			if seen[n] || !ok {
				continue
			}
			seen[n] = true
			out = append(out, Reach{Type: q.typ, N: n, At: t, Name: fmt.Sprint(r["name"]), Month: time.Date(t.Year(), t.Month(), 1, 0, 0, 0, 0, a.zone)})
		}
	}
	// plata colocada: el total acumulado, cada vez que pasa otros $1.000 M; quedan los escalones de amountSteps
	rows, err = a.rows(`SELECT x.disbursed_at, x.c FROM (SELECT disbursed_at, c, LAG(c) OVER (ORDER BY disbursed_at, id) p FROM
		(SELECT id, disbursed_at, SUM(amount) OVER (ORDER BY disbursed_at, id) c FROM user_requests WHERE disbursed_at IS NOT NULL AND is_test = 0) s) x
		WHERE FLOOR(x.c / 1e9) > FLOOR(COALESCE(x.p, 0) / 1e9)`)
	if err != nil {
		return out, err
	}
	want := map[int]bool{}
	for _, n := range amountSteps {
		want[n] = true
	}
	for _, r := range rows {
		m := int(toFloat(r["c"])/1e9) * 1000 // el escalón de $1.000 M que pasó
		if t, ok := parseTime(r["disbursed_at"], a.zone); ok && want[m] {
			out = append(out, Reach{Type: "amount_milestone", N: m, At: t})
		}
	}
	recs, err := loadAmountMonthRecords(a)
	if err != nil {
		return out, err
	}
	out = append(out, recs...)
	sort.Slice(out, func(i, j int) bool { return out[i].At.Before(out[j].At) })
	return out, nil
}

var amountRecordMoments = struct {
	sync.Mutex
	at map[string]time.Time // mes → la venta que pasó al mejor mes anterior
}{at: map[string]time.Time{}}

// loadAmountMonthRecords: el mes con más plata vendida, desde que el mejor mes pasó $1.000 M.
func loadAmountMonthRecords(a *app) ([]Reach, error) {
	rows, err := a.rows(`SELECT DATE_FORMAT(disbursed_at, '%Y-%m') AS m, SUM(amount) AS s FROM user_requests
		WHERE disbursed_at IS NOT NULL AND is_test = 0 GROUP BY m ORDER BY m`)
	if err != nil {
		return nil, err
	}
	out := []Reach{}
	best, bestMonth := 0.0, time.Time{}
	for _, r := range rows {
		month, err := time.ParseInLocation("2006-01", fmt.Sprint(r["m"]), a.zone)
		if err != nil {
			continue
		}
		s := toFloat(r["s"])
		if s <= best {
			continue
		}
		if best >= 1e9 {
			key := month.Format("2006-01")
			amountRecordMoments.Lock()
			t, ok := amountRecordMoments.at[key]
			amountRecordMoments.Unlock()
			if !ok {
				rs, err := a.rows(fmt.Sprintf(`SELECT x.disbursed_at FROM (SELECT disbursed_at, SUM(amount) OVER (ORDER BY disbursed_at, id) c FROM user_requests
					WHERE disbursed_at >= '%s' AND disbursed_at < '%s' AND is_test = 0) x WHERE x.c > %.0f ORDER BY x.disbursed_at LIMIT 1`,
					sqlTime(month), sqlTime(month.AddDate(0, 1, 0)), best))
				if err != nil {
					return out, err
				}
				if len(rs) > 0 {
					t, ok = parseTime(rs[0]["disbursed_at"], a.zone)
				}
				if ok {
					amountRecordMoments.Lock()
					amountRecordMoments.at[key] = t
					amountRecordMoments.Unlock()
				}
			}
			if ok {
				out = append(out, Reach{Type: "amount_month_record", N: int(s / 1e6), Total: int(s / 1e6), At: t, Month: month, Prev: int(best / 1e6), PrevM: bestMonth})
			}
		}
		best, bestMonth = s, month
	}
	return out, nil
}

// reachLabel: el rótulo de la marca en la línea de tiempo.
func reachLabel(r Reach) string {
	mon := func(t time.Time) string { return fmt.Sprintf("%s %d", spanishMonths[t.Month()-1], t.Year()) }
	switch r.Type {
	case "client_milestone":
		return fmt.Sprintf("Llegamos a %s clientes", thousands(r.N))
	case "amount_milestone":
		return fmt.Sprintf("Llegamos a $%s M colocados", thousands(r.N))
	case "amount_month_record":
		return fmt.Sprintf("Récord: el mes con más plata vendida (%s, supera los $%s M de %s)", mon(r.Month), thousands(r.Prev), mon(r.PrevM))
	case "merchant_count":
		return fmt.Sprintf("%s comercios ya vendieron con CreditOp (el número %s: %s)", thousands(r.N), thousands(r.N), r.Name)
	case "city_count":
		return fmt.Sprintf("Ya vendemos en %s ciudades (la número %s: %s)", thousands(r.N), thousands(r.N), r.Name)
	case "active_merchants":
		return fmt.Sprintf("Primer mes con %s comercios vendiendo (%s)", thousands(r.N), mon(r.Month))
	case "active_lenders":
		return fmt.Sprintf("Primer mes con %s entidades con ventas (%s)", thousands(r.N), mon(r.Month))
	}
	return r.Type
}

// reachEvent: el hito como evento para las mezclas. Text es el pie de la tarjeta.
func reachEvent(r Reach) Event {
	e := Event{Type: r.Type, At: r.At, Count: r.N, Replay: true}
	mon := fmt.Sprintf("%s %d", spanishMonths[r.Month.Month()-1], r.Month.Year())
	switch r.Type {
	case "amount_month_record":
		// lo que vendió ese mes (o lo que lleva, si es el de hoy), con el récord que superó
		short := []string{"ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"}
		e.Count = r.Total
		e.Text = fmt.Sprintf("%s · supera $%s M de %s %d", mon, thousands(r.Prev), short[r.PrevM.Month()-1], r.PrevM.Year())
	case "merchant_count":
		e.Merchant, e.Text = r.Name, "el número "+thousands(r.N)+": "+r.Name
	case "city_count":
		e.Merchant, e.Text = r.Name, "la número "+thousands(r.N)+": "+r.Name
	case "active_merchants", "active_lenders":
		e.Text = mon
	}
	return e
}
