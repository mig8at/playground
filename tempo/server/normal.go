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
// historia»). Lo máximo que llevó cualquier día de toda la historia, antes de hoy, a esta misma hora del día.
//
// Va MINUTO A MINUTO, de la base: hay tandas de desembolsos (el 9-feb-2026, ~30 ventas a las 9:46 y 33 a las 9:59), y
// repartir un tramo de 15 minutos parejo daba 83,5 donde eran 89. Una consulta (~1,8 s, ~1.200 filas) trae, para cada
// minuto del día que tuvo ventas, el día que más llevaba acumulado hasta ahí; el máximo corrido da la curva entera (lo
// acumulado de un día no baja, así que el récord a las 9:48 es el mayor de todos los minutos hasta las 9:48). Se trae
// cada 6 horas; vale para el día de hoy (en un momento del pasado de la línea de tiempo no se muestra).

// RecordAtHour: el récord a esta hora y de qué día es.
type RecordAtHour struct {
	N   float64 `json:"n"`
	Day string  `json:"day"`
}

// RecordCurve: el récord a cada minuto del día (1.440), calculado el día `Of` (con los días antes de ése).
type RecordCurve struct {
	Of     string
	Minute [1440]RecordAtHour
}

func loadRecordCurve(a *app, now time.Time) (int, error) {
	today := startOfDay(now.In(a.zone))
	rows, err := a.rows(fmt.Sprintf(`SELECT y.m, y.c, y.d FROM (SELECT t.m, t.d, t.c, ROW_NUMBER() OVER (PARTITION BY t.m ORDER BY t.c DESC, t.d) rn FROM
		(SELECT a.d, a.m, SUM(a.n) OVER (PARTITION BY a.d ORDER BY a.m) c FROM (SELECT DATE(disbursed_at) d, HOUR(disbursed_at) * 60 + MINUTE(disbursed_at) m, COUNT(*) n
		 FROM user_requests WHERE disbursed_at IS NOT NULL AND disbursed_at < '%s' GROUP BY d, m) a) t) y WHERE y.rn = 1 ORDER BY y.m`, sqlTime(today)))
	if err != nil {
		return 0, err
	}
	rc := &RecordCurve{Of: today.Format("2006-01-02")}
	for _, r := range rows {
		if m := int(toInt(r["m"])); m >= 0 && m < 1440 {
			d, _ := r["d"].(string)
			if len(d) >= 10 {
				d = d[:10]
			}
			rc.Minute[m] = RecordAtHour{N: toFloat(r["c"]), Day: d}
		}
	}
	for m := 1; m < 1440; m++ { // el máximo corrido
		if rc.Minute[m-1].N > rc.Minute[m].N {
			rc.Minute[m] = rc.Minute[m-1]
		}
	}
	a.mem.setBoard(func(b *Board) { b.RecordCurve = rc })
	return len(rows), nil
}

// recordAtHour: el récord hasta el minuto anterior al de `now` (lo de este minuto todavía corre), sólo para hoy.
func recordAtHour(rc *RecordCurve, now time.Time) *RecordAtHour {
	if rc == nil || now.Format("2006-01-02") != rc.Of {
		return nil
	}
	m := now.Hour()*60 + now.Minute() - 1
	if m < 0 || rc.Minute[m].N == 0 {
		return nil
	}
	r := rc.Minute[m]
	return &r
}

// normalRanges: lo normal para una consulta propia (la cascada, los preaprobados): los días de `normalDays` y un filtro
// SQL que toma, de cada uno, desde las 00:00 hasta esta misma hora. Sin el ritmo cargado, sin días.
func (a *app) normalRanges(col string, now time.Time) ([]string, string) {
	days := normalDays(a.mem.boardView().PaceDetail, now)
	if len(days) == 0 {
		return nil, ""
	}
	clock := now.Format("15:04:05")
	out := ""
	for i, d := range days {
		if i > 0 {
			out += " OR "
		}
		out += fmt.Sprintf("(%[1]s >= '%[2]s 00:00:00' AND %[1]s < '%[2]s %[3]s')", col, d, clock)
	}
	return days, "(" + out + ")"
}
