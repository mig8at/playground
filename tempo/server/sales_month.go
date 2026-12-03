package main

// LAS VENTAS DEL MES COMO MOMENTOS (Miguel, 2026-11-27: «sigue mirando cuáles más encajan como momentos»):
//   - Los TOPES DE VENTAS DEL MES: 500 y después cada 1.000 ventas en el mes, en el momento de la venta número N.
//     ~4 s, todos los meses.
//   - Los TOPES DE MONTO VENDIDO DEL MES: cada $5.000 M vendidos en el mes (el monto es el de siempre,
//     COALESCE(final_amount, amount, purchase_amount)), en el momento de la venta que lo pasó.
//
// Medido el 2026-11-27: noviembre llegó a 4.000 ventas el 23 a las 19:22; se venden ~$13.000 M por mes (octubre de 2026,
// $15.581 M). El récord de solicitudes en un día NO se sumó: son las 3.597 del 10-abr-2026, un pico raro de tres días, así
// que casi nunca saltaría.

import (
	"fmt"
	"time"

	connsql "creditop/my-tools/connectors/sql"
)

func loadSalesMonthMilestones(a *app) ([]PaidMilestone, error) {
	rows, err := a.rows(`SELECT y.rn, y.disbursed_at FROM (SELECT disbursed_at, ROW_NUMBER() OVER (PARTITION BY DATE_FORMAT(disbursed_at, '%Y-%m') ORDER BY disbursed_at, id) AS rn
		FROM user_requests WHERE disbursed_at IS NOT NULL) y WHERE y.rn % 1000 = 0 OR y.rn = 500 ORDER BY y.disbursed_at`)
	if err != nil {
		return nil, err
	}
	return monthSteps(a, rows, "rn", "disbursed_at"), nil
}

// amountStep: de cuánto en cuánto son los topes de monto vendido del mes.
const amountStep = 5000e6

func loadAmountMonthMilestones(a *app) ([]PaidMilestone, error) {
	rows, err := a.rows(fmt.Sprintf(`SELECT x.at, FLOOR(x.cum / %[1]d) * %[2]d AS millions FROM (SELECT disbursed_at AS at, COALESCE(final_amount, amount, purchase_amount) AS v,
		SUM(COALESCE(final_amount, amount, purchase_amount)) OVER (PARTITION BY DATE_FORMAT(disbursed_at, '%%Y-%%m') ORDER BY disbursed_at, id) AS cum
		FROM user_requests WHERE disbursed_at IS NOT NULL) x WHERE FLOOR(x.cum / %[1]d) > FLOOR((x.cum - x.v) / %[1]d) ORDER BY x.at`, int64(amountStep), int64(amountStep/1e6)))
	if err != nil {
		return nil, err
	}
	return monthSteps(a, rows, "millions", "at"), nil
}

// monthSteps: filas (cifra, hora) → topes de un mes.
func monthSteps(a *app, rows []connsql.Row, nCol, atCol string) []PaidMilestone {
	out := []PaidMilestone{}
	for _, r := range rows {
		if t, ok := parseTime(r[atCol], a.zone); ok {
			out = append(out, PaidMilestone{N: int(toFloat(r[nCol])), At: t, Month: time.Date(t.Year(), t.Month(), 1, 0, 0, 0, 0, a.zone)})
		}
	}
	return out
}
