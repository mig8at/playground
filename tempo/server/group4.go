package main

// EL GRUPO 4 DE PANELES (2026-11-27): lo que no sale de la base de originación. De los nueve, uno tiene fuente:
//
//   - La «Alerta de Sentinel» leía `bin/sentinel now --json`, pero acoplaba Tempo a otra herramienta: quedó pendiente
//     (decisión de Miguel, 2026-11-27) y su fuente se sacó.
//   - «Primera compra en la app»: los créditos CreditopX que nacieron de canjear el código de la app
//     (`creditop_x_requests_history.is_app = 1` en la fila CREACIÓN; knowledge: creditopx-portfolio-servicing).
//
// Los otros ocho no tienen de dónde salir (ver `need` en `src/led/panels.js`).

import (
	"fmt"
	"time"
)

// AppSales: las compras hechas desde la app.
type AppSales struct {
	First    time.Time `json:"first"` // la primera de todas
	Total    int       `json:"total"`
	Month    int       `json:"month"`
	Merchant string    `json:"merchant"` // el comercio que vendió por la app por primera vez más recientemente
	At       time.Time `json:"at"`       // y cuándo
}

func loadAppSales(a *app, now time.Time) (int, error) {
	now = now.In(a.zone)
	first := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, a.zone)
	var out AppSales
	rows, err := a.rows(fmt.Sprintf(`SELECT MIN(h.created_at) AS first, COUNT(DISTINCT h.user_request_id) AS n,
		COUNT(DISTINCT CASE WHEN h.created_at >= '%s' THEN h.user_request_id END) AS this_month
		FROM creditop_x_requests_history h %s WHERE h.is_app = 1 AND h.movement_type = 'CREACIÓN'`, sqlTime(first), notTestRequest))
	if err != nil {
		return 0, err
	}
	for _, r := range rows {
		out.First, _ = parseTime(r["first"], a.zone)
		out.Total, out.Month = int(toFloat(r["n"])), int(toFloat(r["this_month"]))
	}
	rows2, err := a.rows(fmt.Sprintf(`SELECT a.name, MIN(h.created_at) AS first FROM creditop_x_requests_history h %s
		JOIN allieds a ON a.id = ur.allied_id WHERE h.is_app = 1 AND h.movement_type = 'CREACIÓN' GROUP BY a.id ORDER BY first DESC LIMIT 1`, notTestRequest))
	if err != nil {
		return 0, err
	}
	for _, r := range rows2 {
		out.Merchant, _ = r["name"].(string)
		out.At, _ = parseTime(r["first"], a.zone)
	}
	a.mem.setBoard(func(b *Board) { b.AppSales = &out })
	return len(rows) + len(rows2), nil
}
