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
	a.mem.setBoard(func(b *Board) { b.Preapproved = out })
	return len(codes), nil
}
