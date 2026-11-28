package main

// EL RITMO POR FECHA, GUARDADO (2026-11-28, Miguel: «al hacer scroll con el mouse encima no veo el panel en ese momento»).
// Un día viejo de la línea de tiempo necesita «lo normal» (normal.go), que sale del ritmo de los 62 días anteriores: las
// ventas y solicitudes de cada día de 15 en 15 minutos, también por entidad y comercio. Antes cada día viejo volvía a
// pedir esos 62 días enteros (tres consultas, ~3,5 s), aunque el día de al lado comparte 61. Ahora el ritmo se guarda
// POR FECHA, en memoria y en `tempo/.data/pace-days/<fecha>.json` (una fecha cerrada no cambia), y sólo se piden las
// fechas que faltan: al correrse un día, una.
//
// Lo que no se guarda: las fechas de los dos últimos días (una venta de ayer todavía puede aparecer, y «con entidad» se
// mueve), que se piden cada vez.

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"time"
)

// paceDay: el ritmo de una fecha, de 15 en 15 minutos (96 tramos).
type paceDay struct {
	Sales          []int           `json:"sales"`
	Requests       []int           `json:"requests"`
	RequestsLender []int           `json:"requestsLender"`
	Lenders        map[int64][]int `json:"lenders,omitempty"`
	Merchants      map[int64][]int `json:"merchants,omitempty"`
	Empty          bool            `json:"empty,omitempty"` // un día sin nada (antes del origen, o sin ventas ni solicitudes)
}

var paceStore = struct {
	sync.Mutex
	byDate map[string]*paceDay
	dir    string
}{byDate: map[string]*paceDay{}}

func openPaceDays(dir string) {
	paceStore.Lock()
	paceStore.dir = filepath.Join(dir, "pace-days")
	paceStore.Unlock()
	_ = os.MkdirAll(filepath.Join(dir, "pace-days"), 0o755)
}

// cachedPaceDay: la fecha de la memoria o del disco (nil si no está).
func cachedPaceDay(date string) *paceDay {
	paceStore.Lock()
	defer paceStore.Unlock()
	if p := paceStore.byDate[date]; p != nil {
		return p
	}
	if paceStore.dir == "" {
		return nil
	}
	b, err := os.ReadFile(filepath.Join(paceStore.dir, date+".json"))
	if err != nil {
		return nil
	}
	var p paceDay
	if json.Unmarshal(b, &p) != nil || len(p.Sales) != 96 {
		return nil
	}
	rememberPaceDay(date, &p)
	return &p
}

// rememberPaceDay: a la memoria, con tope (con cada entidad y comercio, la historia entera pasaría de 100 MB): pasado el
// tope se vacía y lo que haga falta se vuelve a leer del disco. Con el candado tomado.
func rememberPaceDay(date string, p *paceDay) {
	if len(paceStore.byDate) >= 400 {
		paceStore.byDate = map[string]*paceDay{}
	}
	paceStore.byDate[date] = p
}

// keepPaceDay: guarda el ritmo de una fecha; `memory` también lo deja en memoria (el trabajo de fondo sólo escribe).
func keepPaceDay(date string, p *paceDay, toDisk bool, memory ...bool) {
	paceStore.Lock()
	if len(memory) == 0 || memory[0] {
		rememberPaceDay(date, p)
	}
	dir := paceStore.dir
	paceStore.Unlock()
	if !toDisk || dir == "" {
		return
	}
	if b, err := json.Marshal(p); err == nil {
		path := filepath.Join(dir, date+".json")
		if os.WriteFile(path+".tmp", b, 0o644) == nil {
			_ = os.Rename(path+".tmp", path)
		}
	}
}

// fetchPaceDays: las fechas de [from, to) de la base, en dos consultas (las mismas de computePace y computePaceDetail).
func fetchPaceDays(a *app, from, to time.Time) (map[string]*paceDay, error) {
	out := map[string]*paceDay{}
	get := func(d string) *paceDay {
		if out[d] == nil {
			out[d] = &paceDay{Sales: make([]int, 96), Requests: make([]int, 96), RequestsLender: make([]int, 96), Lenders: map[int64][]int{}, Merchants: map[int64][]int{}}
		}
		return out[d]
	}
	rows, err := a.rows(fmt.Sprintf(`SELECT DATE(created_at) AS d, FLOOR((HOUR(created_at) * 60 + MINUTE(created_at)) / 15) AS s, COUNT(*) AS n,
		SUM(lender_id IS NOT NULL AND lender_id <> 0) AS nl FROM user_requests WHERE created_at >= '%s' AND created_at < '%s' GROUP BY d, s`, sqlTime(from), sqlTime(to)))
	if err != nil {
		return nil, err
	}
	for _, r := range rows {
		d, _ := r["d"].(string)
		if s := int(toInt(r["s"])); len(d) >= 10 && s >= 0 && s < 96 {
			p := get(d[:10])
			p.Requests[s] += int(toInt(r["n"]))
			p.RequestsLender[s] += int(toFloat(r["nl"]))
		}
	}
	rows, err = a.rows(fmt.Sprintf(`SELECT DATE(disbursed_at) AS d, FLOOR((HOUR(disbursed_at) * 60 + MINUTE(disbursed_at)) / 15) AS s, lender_id AS l, allied_id AS m, COUNT(*) AS n
		FROM user_requests WHERE disbursed_at >= '%s' AND disbursed_at < '%s' GROUP BY d, s, l, m`, sqlTime(from), sqlTime(to)))
	if err != nil {
		return nil, err
	}
	add := func(m map[int64][]int, id int64, s, n int) {
		if id == 0 {
			return
		}
		if m[id] == nil {
			m[id] = make([]int, 96)
		}
		m[id][s] += n
	}
	for _, r := range rows {
		d, _ := r["d"].(string)
		if s := int(toInt(r["s"])); len(d) >= 10 && s >= 0 && s < 96 {
			p, n := get(d[:10]), int(toInt(r["n"]))
			p.Sales[s] += n
			add(p.Lenders, toInt(r["l"]), s, n)
			add(p.Merchants, toInt(r["m"]), s, n)
		}
	}
	return out, nil
}

// paceAround: el ritmo de los `days` días antes de `today` (sin ese día), como lo devolverían computePace y
// computePaceDetail, pidiendo a la base sólo las fechas que no están guardadas.
func paceAround(a *app, today time.Time, days int) (map[string][]int, *PaceDetail, error) {
	from := today.AddDate(0, 0, -days)
	settled := startOfDay(time.Now().In(a.zone)).AddDate(0, 0, -2) // de acá para atrás, una fecha ya no cambia
	have := map[string]*paceDay{}
	var missing []time.Time
	for d := from; d.Before(today); d = d.AddDate(0, 0, 1) {
		key := d.Format("2006-01-02")
		if p := cachedPaceDay(key); p != nil && d.Before(settled) {
			have[key] = p
		} else {
			missing = append(missing, d)
		}
	}
	// las que faltan, de a tramos seguidos (al correrse un día, es una sola)
	for i := 0; i < len(missing); {
		j := i
		for j+1 < len(missing) && missing[j+1].Equal(missing[j].AddDate(0, 0, 1)) {
			j++
		}
		lo, hi := missing[i], missing[j].AddDate(0, 0, 1)
		got, err := fetchPaceDays(a, lo, hi)
		if err != nil {
			return nil, nil, err
		}
		for d := lo; d.Before(hi); d = d.AddDate(0, 0, 1) {
			key := d.Format("2006-01-02")
			p := got[key]
			if p == nil {
				p = &paceDay{Sales: make([]int, 96), Requests: make([]int, 96), RequestsLender: make([]int, 96), Empty: true}
			}
			keepPaceDay(key, p, d.Before(settled))
			have[key] = p
		}
		i = j + 1
	}
	pace := map[string][]int{}
	pd := &PaceDetail{From: from, Days: days, Requests: map[string][]int{}, RequestsLender: map[string][]int{},
		Lenders: map[string]map[int64][]int{}, Merchants: map[string]map[int64][]int{}}
	for key, p := range have {
		if p.Empty {
			continue // como en las consultas: un día sin filas no aparece (cuenta como cero)
		}
		pace[key], pd.Requests[key], pd.RequestsLender[key] = p.Sales, p.Requests, p.RequestsLender
		if len(p.Lenders) > 0 {
			pd.Lenders[key] = p.Lenders
		}
		if len(p.Merchants) > 0 {
			pd.Merchants[key] = p.Merchants
		}
	}
	return pace, pd, nil
}

// paceDayOnDisk: si la fecha ya está guardada (sin leerla).
func paceDayOnDisk(date string) bool {
	paceStore.Lock()
	dir := paceStore.dir
	paceStore.Unlock()
	return dir != "" && fileExists(filepath.Join(dir, date+".json"))
}
