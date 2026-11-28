package main

// LA CASCADA DE LAS CENTRALES (Miguel, 2026-11-28: «algo como una cascada: cuántos pasaron por Agildata, cuántos por
// Mareigua, cuántos por Experian»). Cada consulta a una central queda como una fila en `risk_central_user_data` (con su
// central y su hora); la reusada no deja fila nueva, así que esto cuenta CONSULTAS HECHAS (lo que se paga), no
// solicitudes que usaron el dato. Una consulta cada 5 minutos (~4 s): hoy y el mes, por central.
//
// Medido el 2026-11-28 a las 13:40: Agildata 499 hoy (24.344 en noviembre), Mareigua 285, TusDatos identidad 260,
// Experian Acierta 276 y Acierta+Quanto 193, Ado 95, TusDatos AML 51.

import (
	"fmt"
	"time"
)

// CentralCount: las consultas de una central (`risk_centrals`), hoy y en el mes.
type CentralCount struct {
	ID    int64  `json:"id"`
	Name  string `json:"name"`
	Today int    `json:"today"`
	Month int    `json:"month"`
}

// Centrals: las consultas de cada central, a la hora en que se leyeron.
type Centrals struct {
	At   time.Time      `json:"at"`
	List []CentralCount `json:"list"`
}

func loadCentrals(a *app, now time.Time) (int, error) {
	now = now.In(a.zone)
	today := startOfDay(now)
	month := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, a.zone)
	rows, err := a.rows(fmt.Sprintf(`SELECT c.id, c.name, SUM(d.created_at >= '%s') AS today, COUNT(*) AS month
		FROM risk_central_user_data d JOIN risk_centrals c ON c.id = d.risk_central_id
		WHERE d.created_at >= '%s' AND d.created_at < '%s' GROUP BY c.id, c.name`, sqlTime(today), sqlTime(month), sqlTime(now)))
	if err != nil {
		return 0, err
	}
	out := &Centrals{At: now}
	for _, r := range rows {
		name, _ := r["name"].(string)
		out.List = append(out.List, CentralCount{ID: toInt(r["id"]), Name: name, Today: int(toFloat(r["today"])), Month: int(toFloat(r["month"]))})
	}
	a.mem.setBoard(func(b *Board) { b.Centrals = out })
	return len(out.List), nil
}
