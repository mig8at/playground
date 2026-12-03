package main

// LAS SOLICITUDES DE CADA FECHA, EN DISCO (2026-11-28, Miguel: «al hacer scroll con el mouse encima no veo el panel en
// ese momento»). Un día viejo de la línea de tiempo se armaba consultando la base (~6–10 s): Redash tarda ~2,4 s por
// consulta aunque sea `SELECT 1` y no corre muchas a la vez, así que ni en paralelo ni guardando «lo normal» bajaba de
// ~6 s, y mientras tanto el tablero se quedaba con el estado de antes. Ahora el pasado vive en disco, como las montañitas:
//   - por fecha, las solicitudes que entraron o se vendieron ese día (`tempo/.data/request-days/<fecha>.json.gz`, con lo
//     que el día viejo usa: id, horas, estado, entidad, comercio, sucursal y monto) y el ritmo de esa fecha
//     (`pace-days/`, pace_days.go);
//   - un trabajo de fondo los llena UNA vez, del más nuevo al más viejo, de a 7 días por consulta (~20 min la primera
//     vez), y después suma cada fecha que se cierra;
//   - un día viejo que ya está en disco se arma sin consultar nada.
// Sólo se guardan fechas cerradas hace 2 días o más: lo de ayer todavía cambia.

import (
	"compress/gzip"
	"encoding/json"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"sync"
	"time"
)

// requestRow: una solicitud, compacta (las horas en segundos Unix; 0 = sin venta).
type requestRow [8]float64 // id, creada, vendida, estado, entidad, comercio, sucursal, monto

var requestDays = struct {
	sync.Mutex
	dir string
}{}

func openRequestDays(dir string) {
	requestDays.Lock()
	requestDays.dir = filepath.Join(dir, "request-days")
	requestDays.Unlock()
	_ = os.MkdirAll(filepath.Join(dir, "request-days"), 0o755)
}

func requestDayPath(date string) string {
	requestDays.Lock()
	defer requestDays.Unlock()
	if requestDays.dir == "" {
		return ""
	}
	return filepath.Join(requestDays.dir, date+".json.gz")
}

// readRequestDay: las solicitudes guardadas de una fecha (ok=false si no está en disco).
func readRequestDay(date string) ([]requestRow, bool) {
	path := requestDayPath(date)
	if path == "" {
		return nil, false
	}
	f, err := os.Open(path)
	if err != nil {
		return nil, false
	}
	defer f.Close()
	z, err := gzip.NewReader(f)
	if err != nil {
		return nil, false
	}
	var rows []requestRow
	if json.NewDecoder(z).Decode(&rows) != nil {
		return nil, false
	}
	return rows, true
}

func writeRequestDay(date string, rows []requestRow) {
	path := requestDayPath(date)
	if path == "" {
		return
	}
	f, err := os.Create(path + ".tmp")
	if err != nil {
		return
	}
	z := gzip.NewWriter(f)
	err = json.NewEncoder(z).Encode(rows)
	if cerr := z.Close(); err == nil {
		err = cerr
	}
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err == nil {
		_ = os.Rename(path+".tmp", path)
	}
}

// fetchRequestDays: las solicitudes que entraron o se vendieron en [from, to), repartidas por fecha.
func fetchRequestDays(a *app, from, to time.Time) (map[string][]requestRow, error) {
	out := map[string][]requestRow{}
	seen := map[string]map[int64]bool{}
	put := func(date string, row requestRow) {
		if seen[date] == nil {
			seen[date] = map[int64]bool{}
		}
		if id := int64(row[0]); !seen[date][id] {
			seen[date][id] = true
			out[date] = append(out[date], row)
		}
	}
	for _, col := range []string{"created_at", "disbursed_at"} {
		rows, err := a.rows(fmt.Sprintf(`SELECT id, created_at, disbursed_at, user_request_status_id AS status, lender_id, allied_id, allied_branch_id,
			COALESCE(final_amount, amount, purchase_amount) AS amount FROM user_requests WHERE %[1]s >= '%[2]s' AND %[1]s < '%[3]s'`, col, sqlTime(from), sqlTime(to)))
		if err != nil {
			return nil, err
		}
		for _, r := range rows {
			created, ok := parseTime(r["created_at"], a.zone)
			if !ok {
				continue
			}
			row := requestRow{float64(toInt(r["id"])), float64(created.Unix()), 0, float64(toInt(r["status"])), float64(toInt(r["lender_id"])),
				float64(toInt(r["allied_id"])), float64(toInt(r["allied_branch_id"])), toFloat(r["amount"])}
			sold, hasSale := parseTime(r["disbursed_at"], a.zone)
			if hasSale {
				row[2] = float64(sold.Unix())
			}
			if col == "created_at" {
				put(created.Format("2006-01-02"), row)
			} else if hasSale {
				put(sold.In(a.zone).Format("2006-01-02"), row)
			}
		}
	}
	return out, nil
}

// localRequests: las solicitudes de [from, end) desde el disco, como las devolvería la consulta del día viejo; ok=false
// si falta alguna fecha.
func (a *app) localRequests(from, end time.Time) ([]Request, bool) {
	byID := map[int64]Request{}
	for d := from; d.Before(end); d = d.AddDate(0, 0, 1) {
		rows, ok := readRequestDay(d.Format("2006-01-02"))
		if !ok {
			return nil, false
		}
		for _, r := range rows {
			req := Request{ID: int64(r[0]), CreatedAt: time.Unix(int64(r[1]), 0).In(a.zone), Status: int(r[3]), LenderID: int64(r[4]), AlliedID: int64(r[5]), BranchID: int64(r[6]), Amount: r[7]}
			if r[2] != 0 {
				if s := time.Unix(int64(r[2]), 0).In(a.zone); s.Before(end) { // una venta posterior a esos días no cuenta
					req.DisbursedAt = &s
				}
			}
			byID[req.ID] = req
		}
	}
	out := make([]Request, 0, len(byID))
	for _, r := range byID {
		out = append(out, r)
	}
	return out, true
}

// startPastWorker: llena de fondo, una vez, las solicitudes y el ritmo de cada fecha cerrada desde el origen, del más
// nuevo al más viejo; después, cada hora, suma las fechas que se cerraron.
func (a *app) startPastWorker() {
	go func() {
		time.Sleep(30 * time.Second) // que arranquen primero las fuentes del vivo
		for {
			n, err := a.fillPast()
			if err != nil {
				log.Printf("tempo: el pasado en disco quedó a medias (%v): se sigue en 5 min", err)
				time.Sleep(5 * time.Minute)
				continue
			}
			if n > 0 {
				log.Printf("tempo: el pasado en disco, %d fechas nuevas", n)
			}
			time.Sleep(time.Hour)
		}
	}()
}

func (a *app) fillPast() (int, error) {
	origin := startOfDay(a.historyOrigin())
	settled := startOfDay(time.Now().In(a.zone)).AddDate(0, 0, -2)
	added := 0
	// de a 7 días, del más nuevo al más viejo; un tramo se pide sólo si le falta alguna fecha
	for hi := settled; hi.After(origin); hi = hi.AddDate(0, 0, -7) {
		lo := hi.AddDate(0, 0, -7)
		if lo.Before(origin) {
			lo = origin
		}
		var need bool
		for d := lo; d.Before(hi); d = d.AddDate(0, 0, 1) {
			key := d.Format("2006-01-02")
			if !fileExists(requestDayPath(key)) || !paceDayOnDisk(key) {
				need = true
				break
			}
		}
		if !need {
			continue
		}
		reqs, err := fetchRequestDays(a, lo, hi)
		if err != nil {
			return added, err
		}
		pace, err := fetchPaceDays(a, lo, hi)
		if err != nil {
			return added, err
		}
		for d := lo; d.Before(hi); d = d.AddDate(0, 0, 1) {
			key := d.Format("2006-01-02")
			writeRequestDay(key, reqs[key]) // una fecha sin solicitudes se guarda vacía: ya se sabe que no hay nada
			p := pace[key]
			if p == nil {
				p = &paceDay{Sales: make([]int, 96), Requests: make([]int, 96), RequestsLender: make([]int, 96), Empty: true}
			}
			keepPaceDay(key, p, true, false)
			added++
		}
		time.Sleep(2 * time.Second) // de a poco: el vivo y lo que pide alguien pasan primero
	}
	return added, nil
}

func fileExists(path string) bool {
	if path == "" {
		return false
	}
	_, err := os.Stat(path)
	return err == nil
}
