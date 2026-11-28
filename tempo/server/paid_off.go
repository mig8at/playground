package main

// LOS TOPES DE CRÉDITOS PAGADOS DEL MES (Miguel, 2026-11-27: «los créditos pagados deberían ser momentos y verse como
// hitos: 100 créditos pagados este mes, o algo así»). Un crédito CreditopX que pasa a paz y salvo (estado 3) cuenta en
// el mes en que pasó, igual que el panel «Crédito pagado». El tope es el momento del crédito que lo alcanzó: 50, 100,
// 200, 300 y después cada 100, mes por mes desde el primero. Una sola consulta los trae todos (~1,5 s).
//
// Medido el 2026-11-27: el primer mes con 100 fue diciembre de 2025 (107); octubre de 2026 llegó a 341 y noviembre va
// en 317.

import (
	"fmt"
	"time"
)

// PaidMilestone: un tope de créditos pagados en un mes.
type PaidMilestone struct {
	N     int       `json:"n"`
	At    time.Time `json:"at"`
	Month time.Time `json:"month"` // el día 1 de ese mes
}

func loadPaidMilestones(a *app) ([]PaidMilestone, error) {
	rows, err := a.rows(fmt.Sprintf(`SELECT y.m, y.rn, y.at FROM (
		SELECT x.m, x.at, ROW_NUMBER() OVER (PARTITION BY x.m ORDER BY x.at) AS rn FROM (
			SELECT h.user_request_id, DATE_FORMAT(h.created_at, '%%Y-%%m') AS m, MIN(h.created_at) AS at
			FROM creditop_x_requests_history h %s WHERE h.creditop_x_requests_status_id = 3
			GROUP BY h.user_request_id, m) x) y
		WHERE y.rn = 50 OR y.rn %% 100 = 0 ORDER BY y.at`, notTestRequest))
	if err != nil {
		return nil, err
	}
	out := []PaidMilestone{}
	for _, r := range rows {
		t, ok := parseTime(r["at"], a.zone)
		if !ok {
			continue
		}
		out = append(out, PaidMilestone{N: int(toFloat(r["rn"])), At: t, Month: time.Date(t.Year(), t.Month(), 1, 0, 0, 0, 0, a.zone)})
	}
	return out, nil
}

var spanishMonths = []string{"enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"}

// paidText: «100 créditos pagados en noviembre».
func paidText(m PaidMilestone) string {
	return fmt.Sprintf("%s créditos pagados en %s", thousands(m.N), spanishMonths[m.Month.Month()-1])
}
