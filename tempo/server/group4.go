package main

// EL GRUPO 4 DE PANELES (2026-11-27): lo que no sale de la base de originación. De los nueve, dos tienen fuente:
//
//   - «Alerta»: lo que Sentinel marca como «Pide atención» ahora (`bin/sentinel now --json`, ~0,6 s, lee lo que
//     Sentinel guardó; no le pregunta nada a producción). Sentinel vigila la originación (entidades, comercios,
//     servicios, el embudo), no el uptime de la API.
//   - «Primera compra en la app»: los créditos CreditopX que nacieron de canjear el código de la app
//     (`creditop_x_requests_history.is_app = 1` en la fila CREACIÓN; knowledge: creditopx-portfolio-servicing).
//
// Los otros siete no tienen de dónde salir (ver `need` en `src/led/panels.js`).

import (
	"context"
	"encoding/json"
	"fmt"
	"os/exec"
	"path/filepath"
	"time"
)

// Watch: lo que Sentinel dice ahora.
type Watch struct {
	Attention []WatchSignal `json:"attention"`
	Known     []WatchSignal `json:"known"`
	Following int           `json:"following"`
	Freshness string        `json:"freshness"`
	At        time.Time     `json:"at"`
}

type WatchSignal struct {
	Name  string `json:"name"`
	Kind  string `json:"kind"`
	State string `json:"state"`
	Why   string `json:"why"`
	Since string `json:"since"`
}

func loadSentinel(a *app, now time.Time) (int, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, filepath.Join(a.root, "bin", "sentinel"), "now", "--json").Output()
	if err != nil {
		return 0, fmt.Errorf("bin/sentinel now: %w", err)
	}
	var raw struct {
		Freshness string            `json:"freshness"`
		Attention []json.RawMessage `json:"attention"`
		Known     []json.RawMessage `json:"known"`
		Following []json.RawMessage `json:"following"`
	}
	if err := json.Unmarshal(out, &raw); err != nil {
		return 0, err
	}
	parse := func(xs []json.RawMessage) []WatchSignal {
		res := []WatchSignal{}
		for _, x := range xs {
			var s struct {
				Name, Kind, State, Why string
				Since                  *string
			}
			if json.Unmarshal(x, &s) == nil {
				w := WatchSignal{Name: s.Name, Kind: s.Kind, State: s.State, Why: s.Why}
				if s.Since != nil {
					w.Since = *s.Since
				}
				res = append(res, w)
			}
		}
		return res
	}
	w := Watch{Attention: parse(raw.Attention), Known: parse(raw.Known), Following: len(raw.Following), Freshness: raw.Freshness, At: now}
	a.mem.setBoard(func(b *Board) { b.Watch = &w })
	return len(w.Attention) + len(w.Known), nil
}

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
		COUNT(DISTINCT CASE WHEN h.created_at >= '%s' THEN h.user_request_id END) AS mes
		FROM creditop_x_requests_history h %s WHERE h.is_app = 1 AND h.movement_type = 'CREACIÓN'`, sqlTime(first), notTestRequest))
	if err != nil {
		return 0, err
	}
	for _, r := range rows {
		out.First, _ = parseTime(r["first"], a.zone)
		out.Total, out.Month = int(toFloat(r["n"])), int(toFloat(r["mes"]))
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
