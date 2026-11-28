package main

// LO NORMAL, POR DEFECTO (Miguel, 2026-11-28: «que por defecto las mediciones comparen el día contra el promedio de los
// días del mes actual y el anterior, y se deje así para no especificarlo todo el tiempo; que sí se muestre lo que es una
// medición diferente»). Toda comparación de los paneles es contra LO NORMAL: el promedio del MISMO DÍA DE LA SEMANA en
// el mes en curso y el anterior (antes de hoy), hasta esta misma hora. Medido ese día en prod (150 días desde julio):
// un día normal se aleja ±14 % de esa base; con todos los días mezclados, ±24 %, y todos los domingos salían −57 %
// (el domingo vende un tercio). Por eso va el mismo día de la semana: el 28-nov-2026 (sábado) son los 8 sábados de
// octubre y noviembre.
//
// Sale del RITMO (sources.go, cada hora): las ventas y las solicitudes de cada día de 15 en 15 minutos, también por
// entidad y por comercio, de los últimos `paceDays` días. Así no depende de la memoria (que guarda 32 días) y también
// existe para un día viejo de la línea de tiempo (day_memory.go trae el suyo).

import (
	"fmt"
	"time"
)

// PaceDetail: lo del ritmo además de las ventas totales (Board.Pace): las solicitudes y las ventas por entidad y comercio.
type PaceDetail struct {
	From           time.Time                  // el primer día que cubre
	Days           int                        // cuántos días cubre (hasta el día antes de `From + Days`)
	Requests       map[string][]int           // día → solicitudes que entraron, por tramo
	RequestsLender map[string][]int           // día → de ésas, las que eligieron entidad (el dato de hoy, no el de entonces)
	Lenders        map[string]map[int64][]int // día → entidad → ventas por tramo
	Merchants      map[string]map[int64][]int // día → comercio → ventas por tramo
}

func computePaceDetail(a *app, today time.Time, days int) (*PaceDetail, error) {
	from := today.AddDate(0, 0, -days)
	pd := &PaceDetail{From: from, Days: days, Requests: map[string][]int{}, RequestsLender: map[string][]int{},
		Lenders: map[string]map[int64][]int{}, Merchants: map[string]map[int64][]int{}}
	slotsOf := func(m map[string][]int, d string) []int {
		if m[d] == nil {
			m[d] = make([]int, 96)
		}
		return m[d]
	}
	rows, err := a.rows(fmt.Sprintf(`SELECT DATE(created_at) AS d, FLOOR((HOUR(created_at) * 60 + MINUTE(created_at)) / 15) AS s, COUNT(*) AS n,
		SUM(lender_id IS NOT NULL AND lender_id <> 0) AS nl FROM user_requests WHERE created_at >= '%s' AND created_at < '%s' GROUP BY d, s`, sqlTime(from), sqlTime(today)))
	if err != nil {
		return nil, err
	}
	for _, r := range rows {
		d, _ := r["d"].(string)
		if s := int(toInt(r["s"])); len(d) >= 10 && s >= 0 && s < 96 {
			slotsOf(pd.Requests, d[:10])[s] += int(toInt(r["n"]))
			slotsOf(pd.RequestsLender, d[:10])[s] += int(toFloat(r["nl"]))
		}
	}
	rows, err = a.rows(fmt.Sprintf(`SELECT DATE(disbursed_at) AS d, FLOOR((HOUR(disbursed_at) * 60 + MINUTE(disbursed_at)) / 15) AS s, lender_id AS l, allied_id AS m, COUNT(*) AS n
		FROM user_requests WHERE disbursed_at >= '%s' AND disbursed_at < '%s' GROUP BY d, s, l, m`, sqlTime(from), sqlTime(today)))
	if err != nil {
		return nil, err
	}
	add := func(m map[string]map[int64][]int, d string, id int64, s, n int) {
		if id == 0 {
			return
		}
		if m[d] == nil {
			m[d] = map[int64][]int{}
		}
		if m[d][id] == nil {
			m[d][id] = make([]int, 96)
		}
		m[d][id][s] += n
	}
	for _, r := range rows {
		d, _ := r["d"].(string)
		if s := int(toInt(r["s"])); len(d) >= 10 && s >= 0 && s < 96 {
			n := int(toInt(r["n"]))
			add(pd.Lenders, d[:10], toInt(r["l"]), s, n)
			add(pd.Merchants, d[:10], toInt(r["m"]), s, n)
		}
	}
	return pd, nil
}

// normalDays: los días con que se compara `now`: el mismo día de la semana en el mes en curso y el anterior, antes de
// hoy, que el ritmo cubra. Un día sin ventas no tiene filas, pero cuenta (con cero): por eso se mira el rango, no las filas.
func normalDays(pd *PaceDetail, now time.Time) []string {
	if pd == nil {
		return nil
	}
	today := startOfDay(now)
	first := time.Date(now.Year(), now.Month()-1, 1, 0, 0, 0, 0, now.Location())
	var out []string
	for d := today.AddDate(0, 0, -7); !d.Before(first); d = d.AddDate(0, 0, -7) {
		if !d.Before(pd.From) && d.Before(pd.From.AddDate(0, 0, pd.Days)) {
			out = append(out, d.Format("2006-01-02"))
		}
	}
	return out
}

// upToNow: lo de un día hasta esta misma hora: los tramos anteriores enteros más la parte del tramo en curso que ya pasó.
func upToNow(slots []int, now time.Time) float64 {
	if slots == nil {
		return 0
	}
	mins := now.Hour()*60 + now.Minute()
	last := mins / 15
	if last > 95 {
		last = 95
	}
	acc := 0.0
	for s := 0; s < last; s++ {
		acc += float64(slots[s])
	}
	return acc + float64(slots[last])*float64(mins-last*15)/15
}

// EL RÉCORD A ESTA HORA (Miguel, 2026-11-28: «cuando dice récord 913, ¿es a esa hora?» — no: era el mejor día entero,
// y al lado de 20 ventas a las 9:42 no decía nada; «récord a esta hora tiene más sentido, lo otro es un hito o una
// historia»). Lo máximo que llevó cualquier día de la historia, antes de hoy, a esta misma hora del día. Sale del ritmo
// de toda la historia: el de los últimos `paceDays` días (Board.Pace, cada hora) más el de antes (Board.OldPace, una vez
// al día: ~35.000 filas de día y tramo, unos segundos).

// RecordAtHour: el récord a esta hora y de qué día es.
type RecordAtHour struct {
	N   float64 `json:"n"`
	Day string  `json:"day"`
}

func loadOldPace(a *app, now time.Time) (int, error) {
	origin := a.origin()
	if origin.IsZero() {
		return 0, fmt.Errorf("todavía no se sabe el origen")
	}
	upTo := startOfDay(now.In(a.zone)).AddDate(0, 0, -paceDays)
	days := int(upTo.Sub(startOfDay(origin)).Hours()/24) + 1
	pace, err := computePace(a, upTo, days)
	if err != nil {
		return 0, err
	}
	a.mem.setBoard(func(b *Board) { b.OldPace = pace })
	return len(pace), nil
}

// recordAtHour: el día con más ventas hasta esta hora, de los que cubren los dos ritmos, antes de hoy.
func recordAtHour(recent, old map[string][]int, now time.Time) *RecordAtHour {
	if len(old) == 0 { // sin la historia vieja, el «récord» de 95 días engañaría
		return nil
	}
	today := startOfDay(now).Format("2006-01-02")
	best := &RecordAtHour{}
	for _, pace := range []map[string][]int{old, recent} {
		for d, sl := range pace {
			if d < today {
				if v := upToNow(sl, now); v > best.N {
					best.N, best.Day = v, d
				}
			}
		}
	}
	return best
}
