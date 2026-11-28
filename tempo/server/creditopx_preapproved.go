package main

// LOS PREAPROBADOS DE CREDITOPX (Miguel, 2026-11-28: «canales sobre CreditopX: cuántos preaprobados se generaron, aunque
// nunca lleguen a un cierre»). El motor de cupo deja una fila en `users_category_log` cada vez que evalúa a una persona
// para una entidad de cupo propio (CreditopX consumo y rotativo, `response_type` 2 y 3): si un perfil coincide, la fila
// lleva su `lender_users_category_id`; si ninguno, 0 (knowledge: creditopx-quota). «Preaprobada» es una persona con al
// menos una fila con perfil hoy; «compró», una con una venta de una entidad CreditopX hoy. El monto de la fila
// (`current_available_amount`) es lo que le queda a la bolsa del perfil, no el cupo de la persona: no se usa.
//
// Medido el 2026-11-28 a las 14:00: 455 personas evaluadas, 414 preaprobadas (91 %) y 34 compraron, de 39 entidades. A
// las 14:20, el embudo: entran 658, evaluadas 461, preaprobadas 419, eligieron CreditopX 56, compraron 39.

import (
	"fmt"
	"sort"
	"time"
)

// PreapprovedLender: lo de hoy de una entidad CreditopX.
type PreapprovedLender struct {
	Name      string `json:"name"`
	Evaluated int    `json:"evaluated"`
	Approved  int    `json:"approved"`
	Sold      int    `json:"sold"`
}

// Preapproved: las personas que CreditopX evaluó hoy, en el orden en que llegaron: `People` lleva una letra por persona
// (`a` preaprobada, `r` sin perfil, `s` preaprobada que compró), y lo de cada entidad.
type Preapproved struct {
	At time.Time `json:"at"`
	// Entered y Chose, para El embudo: las personas con una solicitud hoy y las que eligieron una entidad CreditopX en una
	// solicitud de hoy (Miguel, 2026-11-28: «haz el embudo de CreditopX»).
	// Normal: lo mismo, en promedio, los mismos días de la semana del mes en curso y el anterior hasta esta hora
	// (normal.go). Nil si el ritmo todavía no cargó.
	Normal  *PreapprovedNormal  `json:"normal,omitempty"`
	Entered int                 `json:"entered"`
	Chose   int                 `json:"chose"`
	People  string              `json:"people"`
	Lenders []PreapprovedLender `json:"lenders"`
}

func loadPreapproved(a *app, now time.Time) (int, error) {
	now = now.In(a.zone)
	from, to := sqlTime(startOfDay(now)), sqlTime(now)
	people, err := a.rows(fmt.Sprintf(`SELECT g.user_id AS u, MIN(g.created_at) AS first, MAX(g.lender_users_category_id > 0) AS ok
		FROM users_category_log g JOIN lenders l ON l.id = g.lender_id AND l.response_type IN (2, 3)
		WHERE g.created_at >= '%s' AND g.created_at < '%s' GROUP BY g.user_id ORDER BY first`, from, to))
	if err != nil {
		return 0, err
	}
	sales, err := a.rows(fmt.Sprintf(`SELECT u.user_id AS u, l.name AS lender FROM user_requests u JOIN lenders l ON l.id = u.lender_id AND l.response_type IN (2, 3)
		WHERE u.disbursed_at >= '%s' AND u.disbursed_at < '%s'`, from, to))
	if err != nil {
		return 0, err
	}
	byLender, err := a.rows(fmt.Sprintf(`SELECT l.name AS lender, COUNT(DISTINCT g.user_id) AS evaluated, COUNT(DISTINCT CASE WHEN g.lender_users_category_id > 0 THEN g.user_id END) AS approved
		FROM users_category_log g JOIN lenders l ON l.id = g.lender_id AND l.response_type IN (2, 3)
		WHERE g.created_at >= '%s' AND g.created_at < '%s' GROUP BY l.name`, from, to))
	if err != nil {
		return 0, err
	}
	funnel, err := a.rows(fmt.Sprintf(`SELECT COUNT(DISTINCT u.user_id) AS entered, COUNT(DISTINCT CASE WHEN l.response_type IN (2, 3) THEN u.user_id END) AS chose
		FROM user_requests u LEFT JOIN lenders l ON l.id = u.lender_id WHERE u.created_at >= '%s' AND u.created_at < '%s'`, from, to))
	if err != nil {
		return 0, err
	}
	bought, soldBy := map[int64]bool{}, map[string]int{}
	for _, r := range sales {
		bought[toInt(r["u"])] = true
		name, _ := r["lender"].(string)
		soldBy[name]++
	}
	codes := make([]byte, 0, len(people))
	for _, r := range people {
		switch {
		case bought[toInt(r["u"])]:
			codes = append(codes, 's')
		case toFloat(r["ok"]) > 0:
			codes = append(codes, 'a')
		default:
			codes = append(codes, 'r')
		}
	}
	out := &Preapproved{At: now, People: string(codes)}
	if len(funnel) > 0 {
		out.Entered, out.Chose = int(toFloat(funnel[0]["entered"])), int(toFloat(funnel[0]["chose"]))
	}
	for _, r := range byLender {
		name, _ := r["lender"].(string)
		out.Lenders = append(out.Lenders, PreapprovedLender{Name: name, Evaluated: int(toFloat(r["evaluated"])), Approved: int(toFloat(r["approved"])), Sold: soldBy[name]})
	}
	sort.Slice(out.Lenders, func(i, j int) bool { return out.Lenders[i].Approved > out.Lenders[j].Approved })
	if days, where := a.normalRanges("g.created_at", now); len(days) > 0 {
		n := float64(len(days))
		norm := &PreapprovedNormal{Days: len(days)}
		rows, err := a.rows(`SELECT COUNT(DISTINCT DATE(g.created_at), g.user_id) AS evaluated, COUNT(DISTINCT CASE WHEN g.lender_users_category_id > 0 THEN CONCAT(DATE(g.created_at), '|', g.user_id) END) AS approved
			FROM users_category_log g JOIN lenders l ON l.id = g.lender_id AND l.response_type IN (2, 3) WHERE ` + where)
		if err != nil {
			return 0, err
		}
		if len(rows) > 0 {
			norm.Evaluated, norm.Approved = toFloat(rows[0]["evaluated"])/n, toFloat(rows[0]["approved"])/n
		}
		_, whereSale := a.normalRanges("u.disbursed_at", now)
		rows, err = a.rows(`SELECT COUNT(DISTINCT DATE(u.disbursed_at), u.user_id) AS sold FROM user_requests u JOIN lenders l ON l.id = u.lender_id AND l.response_type IN (2, 3) WHERE ` + whereSale)
		if err != nil {
			return 0, err
		}
		if len(rows) > 0 {
			norm.Sold = toFloat(rows[0]["sold"]) / n
		}
		out.Normal = norm
	}
	a.mem.setBoard(func(b *Board) { b.Preapproved = out })
	return len(codes), nil
}

// LA HORA DE CADA PREAPROBACIÓN, PARA EL ESTANQUE (Miguel, 2026-11-28: «el embudo puede encajar con el de los sapitos:
// se le agregan más hojitas»). Para que un sapito salte a «Preaprobada» en el momento en que pasó, hace falta la hora:
// la primera fila con perfil de cada persona hoy (CreditopX consumo y rotativo). Una consulta liviana cada minuto
// (~1,1 s, ~420 filas a las 14:00), aparte de la de cinco minutos.
func loadPreapprovedTimes(a *app, now time.Time) (int, error) {
	now = now.In(a.zone)
	rows, err := a.rows(fmt.Sprintf(`SELECT MIN(g.created_at) AS t FROM users_category_log g JOIN lenders l ON l.id = g.lender_id AND l.response_type IN (2, 3)
		WHERE g.created_at >= '%s' AND g.created_at < '%s' AND g.lender_users_category_id > 0 GROUP BY g.user_id`, sqlTime(startOfDay(now)), sqlTime(now.Add(time.Minute))))
	if err != nil {
		return 0, err
	}
	times := make([]int64, 0, len(rows))
	for _, r := range rows {
		if t, ok := parseTime(r["t"], a.zone); ok {
			times = append(times, t.UnixMilli())
		}
	}
	sort.Slice(times, func(i, j int) bool { return times[i] < times[j] })
	day := startOfDay(now).Format("2006-01-02")
	a.mem.setBoard(func(b *Board) { b.PreapprovedTimes = &PreapprovedTimes{Day: day, Times: times} })
	return len(times), nil
}

// PreapprovedTimes: la hora (ms) de la primera preaprobación de cada persona en el día `Day`.
type PreapprovedTimes struct {
	Day   string  `json:"day"`
	Times []int64 `json:"times"`
}

// PreapprovedNormal: lo normal a esta hora (personas por día, en promedio de `Days` días).
type PreapprovedNormal struct {
	Days      int     `json:"days"`
	Evaluated float64 `json:"evaluated"`
	Approved  float64 `json:"approved"`
	Sold      float64 `json:"sold"`
}
