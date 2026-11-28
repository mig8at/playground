package main

// LA LÍNEA DE TIEMPO MÁS ALLÁ DEL MES (Miguel, 2026-11-27: «que vaya un año atrás o desde el origen de CreditOp»).
//
// La memoria guarda 32 días (~40.000 solicitudes). Un año serían ~450.000 y desde el origen más de un millón: no vale la
// pena tenerlos siempre. Para un momento más viejo, los paneles que salen de la memoria (ventas de hoy, intradía,
// ticker, movers, índice, los sapitos) usan una MEMORIA DE UN DÍA, traída a pedido: el día de ese momento y el anterior
// (para «ayer a esta hora»), ~2.500 solicitudes en ~1 s, más el ritmo de sus 4 semanas anteriores (el índice) y quién
// ya vendía antes (para que una venta no parezca «primera»). Se guardan las últimas 40 en memoria.
//
// Lo demás (atención, cartera, el mes, el año) ya sale de la foto por hora (timeline.go), que sirve para cualquier fecha.

import (
	"fmt"
	"sort"
	"sync"
	"time"
)

type dayMems struct {
	mu    sync.Mutex
	byDay map[string]*dayMemEntry
	order []string
}

type dayMemEntry struct {
	once sync.Once
	mem  *Memory
	err  error
}

const maxDayMems = 40

// dayMemory devuelve la memoria del día de `at` (y su día anterior), armándola la primera vez.
func (a *app) dayMemory(at time.Time) (*Memory, error) {
	a.dayOnce.Do(func() { a.days = &dayMems{byDay: map[string]*dayMemEntry{}} })
	day := startOfDay(at.In(a.zone))
	key := day.Format("2006-01-02")
	a.days.mu.Lock()
	e := a.days.byDay[key]
	if e == nil {
		e = &dayMemEntry{}
		a.days.byDay[key] = e
		a.days.order = append(a.days.order, key)
		for len(a.days.order) > maxDayMems {
			delete(a.days.byDay, a.days.order[0])
			a.days.order = a.days.order[1:]
		}
	}
	a.days.mu.Unlock()
	e.once.Do(func() { e.mem, e.err = a.buildDayMemory(day) })
	if e.err != nil { // una que falló se vuelve a intentar la próxima vez
		a.days.mu.Lock()
		delete(a.days.byDay, key)
		a.days.mu.Unlock()
	}
	return e.mem, e.err
}

func (a *app) buildDayMemory(day time.Time) (*Memory, error) {
	end, from := day.AddDate(0, 0, 1), day.AddDate(0, 0, -1)
	m := newMemory(a.zone, end)
	m.windowStart = from
	// los nombres, de la memoria grande. Si todavía no cargaron (recién arrancó el servidor), se traen ya: si no, el día
	// quedaría guardado con «entidad 123» y «comercio 45» en el ticker y los sapitos.
	a.mem.mu.RLock()
	noNames := len(a.mem.lenders) == 0 || len(a.mem.allieds) == 0
	a.mem.mu.RUnlock()
	if noNames {
		if _, err := loadNames(a, time.Now()); err != nil {
			return nil, err
		}
	}
	a.mem.mu.RLock()
	lenders, allieds := make(map[int64]string, len(a.mem.lenders)), make(map[int64]string, len(a.mem.allieds))
	for k, v := range a.mem.lenders {
		lenders[k] = v
	}
	for k, v := range a.mem.allieds {
		allieds[k] = v
	}
	a.mem.mu.RUnlock()
	m.setNames(lenders, allieds)
	a.mem.mu.RLock()
	cities := a.mem.cities
	a.mem.mu.RUnlock()
	m.setCities(cities) // el mapa no se modifica: se reemplaza entero al recargar

	// quién ya vendía antes de esos dos días
	ids := func(col string) ([]int64, error) {
		rows, err := a.rows(fmt.Sprintf("SELECT DISTINCT %[1]s AS id FROM user_requests WHERE disbursed_at IS NOT NULL AND disbursed_at < '%[2]s' AND %[1]s IS NOT NULL", col, sqlTime(from)))
		if err != nil {
			return nil, err
		}
		out := make([]int64, 0, len(rows))
		for _, r := range rows {
			out = append(out, toInt(r["id"]))
		}
		return out, nil
	}
	sl, err := ids("lender_id")
	if err != nil {
		return nil, err
	}
	sa, err := ids("allied_id")
	if err != nil {
		return nil, err
	}
	m.markSold(sl, sa)

	// las solicitudes de esos dos días (y las ventas de esos días de solicitudes anteriores)
	rows, err := a.rows(fmt.Sprintf(`SELECT id, created_at, disbursed_at, user_request_status_id AS status, lender_id, allied_id, allied_branch_id,
		COALESCE(final_amount, amount, purchase_amount) AS amount FROM user_requests
		WHERE (created_at >= '%[1]s' AND created_at < '%[2]s') OR (disbursed_at >= '%[1]s' AND disbursed_at < '%[2]s')`, sqlTime(from), sqlTime(end)))
	if err != nil {
		return nil, err
	}
	batch := make([]Request, 0, len(rows))
	for _, r := range rows {
		created, ok := parseTime(r["created_at"], a.zone)
		if !ok {
			continue
		}
		req := Request{ID: toInt(r["id"]), CreatedAt: created, Status: int(toInt(r["status"])), LenderID: toInt(r["lender_id"]), AlliedID: toInt(r["allied_id"]), BranchID: toInt(r["allied_branch_id"]), Amount: toFloat(r["amount"])}
		if d, ok := parseTime(r["disbursed_at"], a.zone); ok && d.Before(end) { // una venta posterior a esos días no cuenta
			req.DisbursedAt = &d
		}
		batch = append(batch, req)
	}
	sort.Slice(batch, func(i, j int) bool { return batch[i].CreatedAt.Before(batch[j].CreatedAt) })
	m.ingest(batch, end)

	// el ritmo del mes de ese día y el anterior, para «lo normal» (normal.go)
	pace, err := computePace(a, day, 62)
	if err != nil {
		return nil, err
	}
	pd, err := computePaceDetail(a, day, 62)
	if err != nil {
		return nil, err
	}
	m.setBoard(func(b *Board) { b.Pace, b.PaceDetail = pace, pd })
	return m, nil
}

// LA ACTIVIDAD DE FONDO PARA UN AÑO O DESDE EL ORIGEN: por día, de la base (la memoria sólo tiene un mes). Se guarda una
// hora por alcance.
type activityCache struct {
	mu    sync.Mutex
	byKey map[string]Activity
	at    map[string]time.Time
}

var dailyActivity = &activityCache{byKey: map[string]Activity{}, at: map[string]time.Time{}}

func (a *app) activityDaily(from time.Time) (Activity, error) {
	from = startOfDay(from.In(a.zone))
	key := from.Format("2006-01-02")
	dailyActivity.mu.Lock()
	if act, ok := dailyActivity.byKey[key]; ok && time.Since(dailyActivity.at[key]) < time.Hour {
		dailyActivity.mu.Unlock()
		return act, nil
	}
	dailyActivity.mu.Unlock()
	now := time.Now().In(a.zone)
	n := int(now.Sub(from).Hours()/24) + 1
	act := Activity{From: from, Step: 1440, Requests: make([]int, n), Sales: make([]int, n)}
	fill := func(col string, into []int) error {
		rows, err := a.rows(fmt.Sprintf("SELECT DATE_FORMAT(%[1]s, '%%Y-%%m-%%d') AS d, COUNT(*) AS n FROM user_requests WHERE %[1]s >= '%[2]s' GROUP BY d", col, sqlTime(from)))
		if err != nil {
			return err
		}
		for _, r := range rows {
			ds, _ := r["d"].(string)
			t, err := time.ParseInLocation("2006-01-02", ds, a.zone)
			if err != nil {
				continue
			}
			if i := int(t.Sub(from).Hours() / 24); i >= 0 && i < n {
				into[i] += int(toFloat(r["n"]))
			}
		}
		return nil
	}
	if err := fill("created_at", act.Requests); err != nil {
		return act, err
	}
	if err := fill("disbursed_at", act.Sales); err != nil {
		return act, err
	}
	dailyActivity.mu.Lock()
	dailyActivity.byKey[key], dailyActivity.at[key] = act, time.Now()
	dailyActivity.mu.Unlock()
	return act, nil
}

// LA ACTIVIDAD POR HORA DE UNA SEMANA VIEJA (Miguel, 2026-11-28: la barra es una semana fija que se corre hacia el
// pasado). La memoria tiene las horas del último mes; para lo anterior, la barra pide de a tramos de 7 días y esto los
// trae de la base. Un tramo que ya terminó no cambia: se guarda para siempre; uno que llega a hoy, una hora.
var hourlyActivity = &activityCache{byKey: map[string]Activity{}, at: map[string]time.Time{}}

func (a *app) activityHourly(from, to time.Time) (Activity, error) {
	from, to = from.In(a.zone).Truncate(time.Hour), to.In(a.zone)
	if to.Sub(from) > 8*24*time.Hour { // un tramo es una semana; más, no se pide por hora
		to = from.Add(8 * 24 * time.Hour)
	}
	key := from.Format(time.RFC3339) + "|" + to.Format(time.RFC3339)
	done := to.Before(time.Now().Add(-time.Hour))
	hourlyActivity.mu.Lock()
	if act, ok := hourlyActivity.byKey[key]; ok && (done || time.Since(hourlyActivity.at[key]) < time.Hour) {
		hourlyActivity.mu.Unlock()
		return act, nil
	}
	hourlyActivity.mu.Unlock()
	n := int(to.Sub(from).Hours()) + 1
	act := Activity{From: from, Step: 60, Requests: make([]int, n), Sales: make([]int, n)}
	fill := func(col string, into []int) error {
		rows, err := a.rows(fmt.Sprintf("SELECT DATE_FORMAT(%[1]s, '%%Y-%%m-%%d %%H') AS h, COUNT(*) AS n FROM user_requests WHERE %[1]s >= '%[2]s' AND %[1]s < '%[3]s' GROUP BY h", col, sqlTime(from), sqlTime(to)))
		if err != nil {
			return err
		}
		for _, r := range rows {
			hs, _ := r["h"].(string)
			t, err := time.ParseInLocation("2006-01-02 15", hs, a.zone)
			if err != nil {
				continue
			}
			if i := int(t.Sub(from).Hours()); i >= 0 && i < n {
				into[i] += int(toFloat(r["n"]))
			}
		}
		return nil
	}
	if err := fill("created_at", act.Requests); err != nil {
		return act, err
	}
	if err := fill("disbursed_at", act.Sales); err != nil {
		return act, err
	}
	hourlyActivity.mu.Lock()
	hourlyActivity.byKey[key], hourlyActivity.at[key] = act, time.Now()
	hourlyActivity.mu.Unlock()
	return act, nil
}
