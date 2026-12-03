package main

// LA ACTIVIDAD POR HORA DE TODA LA HISTORIA, PRECARGADA (Miguel, 2026-11-28: «las montañitas del fondo, cuando uso el
// scroll, se demoran en cargar: dejémoslas en local, precargadas, para que sea fluido»). Antes, cada semana vieja que
// entraba en la barra se pedía a Redash (dos consultas, ~1,3 s medido) y se guardaba sólo en memoria: mientras llegaba,
// la barra dibujaba la de días, y al reiniciar se perdía todo. Ahora:
//   - una fuente («activity-history», cada hora) trae una vez todas las horas desde el origen, en tramos de 90 días, y
//     después sólo los días que terminaron;
//   - se guarda en `tempo/.data/activity-hourly.json` (los días cerrados no cambian) y se lee al arrancar;
//   - la interfaz la pide UNA vez (`GET /api/activity/history`) y la barra arma cualquier semana sin preguntar nada.
// Lo de hoy y el último mes siguen saliendo de la memoria, que está al minuto.

import (
	"encoding/json"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"sync"
	"time"
)

var activityHistory = struct {
	sync.Mutex
	act  *Activity // de `From` (00:00) hasta el último día cerrado, hora por hora
	path string
}{}

// historyOrigin: desde cuándo hay solicitudes (agosto de 2023), aunque la historia mes a mes todavía no haya cargado.
func (a *app) historyOrigin() time.Time {
	if o := a.origin(); !o.IsZero() {
		return o
	}
	return time.Date(2023, 8, 1, 0, 0, 0, 0, a.zone)
}

func openActivityHistory(dir string) {
	activityHistory.Lock()
	defer activityHistory.Unlock()
	activityHistory.path = filepath.Join(dir, "activity-hourly.json")
	b, err := os.ReadFile(activityHistory.path)
	if err != nil {
		return
	}
	var act Activity
	if err := json.Unmarshal(b, &act); err != nil || len(act.Requests) != len(act.Sales) {
		log.Printf("tempo: %s no se puede leer: se rearma", activityHistory.path)
		return
	}
	activityHistory.act = &act
	log.Printf("tempo: actividad por hora leída de disco: %d días", len(act.Requests)/24)
}

// historyActivity: lo precargado (nil si todavía no cargó).
func historyActivity() *Activity {
	activityHistory.Lock()
	defer activityHistory.Unlock()
	return activityHistory.act
}

// loadActivityHistory: completa la historia hasta ayer a las 24:00 y la guarda si sumó algo.
func loadActivityHistory(a *app, now time.Time) (int, error) {
	today := startOfDay(now.In(a.zone))
	activityHistory.Lock()
	var act Activity
	if activityHistory.act != nil {
		act = *activityHistory.act
		act.Requests = append([]int(nil), act.Requests...)
		act.Sales = append([]int(nil), act.Sales...)
	} else {
		act = Activity{From: startOfDay(a.historyOrigin()), Step: 60}
	}
	activityHistory.Unlock()
	start := act.From.Add(time.Duration(len(act.Requests)) * time.Hour)
	if !start.Before(today) {
		return len(act.Requests), nil
	}
	for from := start; from.Before(today); {
		to := from.AddDate(0, 0, 90)
		if to.After(today) {
			to = today
		}
		n := int(to.Sub(from).Hours())
		req, sal := make([]int, n), make([]int, n)
		for _, part := range []struct {
			col  string
			into []int
		}{{"created_at", req}, {"disbursed_at", sal}} {
			rows, err := a.rows(fmt.Sprintf("SELECT DATE_FORMAT(%[1]s, '%%Y-%%m-%%d %%H') AS h, COUNT(*) AS n FROM user_requests WHERE %[1]s >= '%[2]s' AND %[1]s < '%[3]s' GROUP BY h",
				part.col, sqlTime(from), sqlTime(to)))
			if err != nil {
				return len(act.Requests), err // lo que ya sumó queda para la próxima: no se guarda a medias
			}
			for _, r := range rows {
				hs, _ := r["h"].(string)
				t, err := time.ParseInLocation("2006-01-02 15", hs, a.zone)
				if err != nil {
					continue
				}
				if i := int(t.Sub(from).Hours()); i >= 0 && i < n {
					part.into[i] += int(toFloat(r["n"]))
				}
			}
		}
		act.Requests, act.Sales = append(act.Requests, req...), append(act.Sales, sal...)
		from = to
	}
	b, err := json.Marshal(act)
	if err != nil {
		return len(act.Requests), err
	}
	activityHistory.Lock()
	activityHistory.act = &act
	path := activityHistory.path
	activityHistory.Unlock()
	if path != "" {
		if err := os.WriteFile(path+".tmp", b, 0o644); err == nil {
			_ = os.Rename(path+".tmp", path)
		}
	}
	return len(act.Requests), nil
}
