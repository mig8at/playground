package main

// DOS MOMENTOS MÁS SACADOS DE LA BASE (Miguel, 2026-11-27: «sigue mirando cuáles más encajan como momentos»):
//   - La PRIMERA VENTA EN UNA CIUDAD: la primera venta hecha en una sucursal de esa ciudad (la ciudad de la sucursal,
//     `allied_branches.country_city_id`), con el comercio que la hizo. ~2 s, todas las ciudades.
//   - Los TOPES DE RECAUDO DEL MES: el dinero recibido en cuotas CreditopX en el mes (registros Recibido, sin la cuota
//     inicial; lo mismo que el panel «Recaudo del mes») llega a $500 M, $1.000 M, $1.500 M…, en el momento del pago que
//     lo pasó. ~1,4 s, todos los meses.
//
// Medido el 2026-11-27: 104 ciudades con ventas; la última nueva, Chiriguaná (Sercell Chiriguana) el 23-nov a las 19:00.
// El recaudo pasó los $1.000 M por primera vez en julio de 2026; octubre llegó a $1.500 M el 29 a las 18:48; noviembre
// pasó los $1.000 M el 18 a las 10:00.

import (
	"fmt"
	"time"
)

// CityFirst: la primera venta en una ciudad.
type CityFirst struct {
	City     string    `json:"city"`
	Merchant string    `json:"merchant"`
	At       time.Time `json:"at"`
}

func loadCityFirsts(a *app) ([]CityFirst, error) {
	rows, err := a.rows(`SELECT c.name AS city, x.first, (SELECT al.name FROM user_requests u JOIN allied_branches b2 ON b2.id = u.allied_branch_id
		JOIN allieds al ON al.id = b2.allied_id WHERE b2.country_city_id = x.cid AND u.disbursed_at = x.first LIMIT 1) AS merchant
		FROM (SELECT ab.country_city_id AS cid, MIN(ur.disbursed_at) AS first FROM user_requests ur JOIN allied_branches ab ON ab.id = ur.allied_branch_id
		WHERE ur.disbursed_at IS NOT NULL GROUP BY ab.country_city_id) x JOIN country_cities c ON c.id = x.cid ORDER BY x.first`)
	if err != nil {
		return nil, err
	}
	out := []CityFirst{}
	for _, r := range rows {
		if t, ok := parseTime(r["first"], a.zone); ok {
			out = append(out, CityFirst{City: fmt.Sprint(r["city"]), Merchant: fmt.Sprint(r["merchant"]), At: t})
		}
	}
	return out, nil
}

// collectStep: de cuánto en cuánto son los topes de recaudo del mes.
const collectStep = 500e6

func loadCollectMilestones(a *app) ([]PaidMilestone, error) {
	rows, err := a.rows(fmt.Sprintf(`SELECT x.at, FLOOR(x.cum / %[1]d) * %[2]d AS millions FROM (SELECT created_at AS at, paid_amount,
		SUM(paid_amount) OVER (PARTITION BY DATE_FORMAT(created_at, '%%Y-%%m') ORDER BY created_at, id) AS cum
		FROM creditop_x_payment_register WHERE status_id = 1 AND payment_type_id IN (1, 2, 3, 4, 9)) x
		WHERE FLOOR(x.cum / %[1]d) > FLOOR((x.cum - x.paid_amount) / %[1]d) ORDER BY x.at`, int64(collectStep), int64(collectStep/1e6)))
	if err != nil {
		return nil, err
	}
	out := []PaidMilestone{}
	for _, r := range rows {
		if t, ok := parseTime(r["at"], a.zone); ok {
			out = append(out, PaidMilestone{N: int(toFloat(r["millions"])), At: t, Month: time.Date(t.Year(), t.Month(), 1, 0, 0, 0, 0, a.zone)})
		}
	}
	return out, nil
}

// collectText: «$1.000 M recaudados en noviembre».
func collectText(m PaidMilestone) string {
	return fmt.Sprintf("$%s M recaudados en %s", thousands(m.N), spanishMonths[m.Month.Month()-1])
}
