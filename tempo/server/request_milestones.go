package main

// LAS SOLICITUDES DEL MES COMO MOMENTOS (Miguel, 2026-11-27: «ve mirando qué encaja mejor como momentos para sacarlos de
// fondos»). Dos paneles que eran fondos hablaban de un instante:
//   - «Buen trabajo»: las solicitudes del mes pasan una cifra redonda (de 1.000 en 1.000 hasta 10.000, después de 5.000
//     en 5.000). El momento es el de la solicitud número N del mes. Una consulta los trae todos (~4 s).
//   - «Récord»: el mes con más solicitudes de la historia. El momento es el de la solicitud que pasó al mejor mes anterior
//     (la número «récord anterior + 1» de ese mes); se busca una vez por récord y se guarda.
//
// Medido el 2026-11-27: noviembre llegó a 30.000 el 25 a las 12:12; el último récord es octubre de 2026 (35.140, sobre
// las 32.405 de abril); noviembre va en 33.186.

import (
	"fmt"
	"sync"
	"time"
)

func loadRequestMilestones(a *app) ([]PaidMilestone, error) {
	rows, err := a.rows(`SELECT y.rn, y.created_at FROM (SELECT created_at, ROW_NUMBER() OVER (PARTITION BY DATE_FORMAT(created_at, '%Y-%m') ORDER BY created_at, id) AS rn FROM user_requests) y
		WHERE y.rn % 5000 = 0 OR (y.rn < 10000 AND y.rn % 1000 = 0) ORDER BY y.created_at`)
	if err != nil {
		return nil, err
	}
	out := []PaidMilestone{}
	for _, r := range rows {
		if t, ok := parseTime(r["created_at"], a.zone); ok {
			out = append(out, PaidMilestone{N: int(toFloat(r["rn"])), At: t, Month: time.Date(t.Year(), t.Month(), 1, 0, 0, 0, 0, a.zone)})
		}
	}
	return out, nil
}

var monthRecordMoments = struct {
	sync.Mutex
	at map[string]time.Time // columna|mes → la fila que rompió el récord
}{at: map[string]time.Time{}}

// loadMonthRecords: los récords de un mes, desde el segundo mes, con el momento en que se rompió cada uno. `col` es la
// hora que cuenta: `created_at` para las solicitudes, `disbursed_at` para las ventas (el récord de ventas en un mes,
// Miguel, 2026-11-27: «sigue mirando cuáles más encajan como momentos»; el último fue noviembre de 2025, 11.377).
func loadMonthRecords(a *app, col string) ([]DayRecord, error) {
	rows, err := a.rows(fmt.Sprintf("SELECT DATE_FORMAT(%[1]s, '%%Y-%%m') AS m, COUNT(*) AS n FROM user_requests WHERE %[1]s IS NOT NULL GROUP BY m ORDER BY m", col))
	if err != nil {
		return nil, err
	}
	out := []DayRecord{}
	best, bestMonth := 0, time.Time{}
	for i, r := range rows {
		month, err := time.ParseInLocation("2006-01", fmt.Sprint(r["m"]), a.zone)
		if err != nil {
			continue
		}
		n := int(toFloat(r["n"]))
		if n <= best {
			continue
		}
		if st := ladderStep(n); i > 0 && st > ladderStep(best) {
			key := col + "|" + month.Format("2006-01") + "|" + fmt.Sprint(st)
			monthRecordMoments.Lock()
			t, ok := monthRecordMoments.at[key]
			monthRecordMoments.Unlock()
			if !ok {
				rs, err := a.rows(fmt.Sprintf("SELECT %[1]s AS at FROM user_requests WHERE %[1]s >= '%[2]s' AND %[1]s < '%[3]s' ORDER BY %[1]s, id LIMIT 1 OFFSET %[4]d",
					col, sqlTime(month), sqlTime(month.AddDate(0, 1, 0)), st-1))
				if err != nil {
					return out, err
				}
				if len(rs) > 0 {
					t, ok = parseTime(rs[0]["at"], a.zone)
				}
				if ok {
					monthRecordMoments.Lock()
					monthRecordMoments.at[key] = t
					monthRecordMoments.Unlock()
				}
			}
			if ok {
				out = append(out, DayRecord{At: t, Count: st, Total: n, Prev: best, PrevDay: bestMonth})
			}
		}
		best, bestMonth = n, month
	}
	return out, nil
}

// monthRecordText: «el mejor era 32.405, de abr 2026».
func monthRecordText(r DayRecord) string {
	months := []string{"ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"}
	return fmt.Sprintf("el mejor era %s, de %s %d", thousands(r.Prev), months[r.PrevDay.Month()-1], r.PrevDay.Year())
}

// requestText: «30.000 solicitudes en noviembre».
func requestText(m PaidMilestone) string {
	return fmt.Sprintf("%s solicitudes en %s", thousands(m.N), spanishMonths[m.Month.Month()-1])
}
