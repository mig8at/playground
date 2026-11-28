package main

// LAS PRIMERAS VENTAS PARA CUALQUIER FECHA (Miguel, 2026-11-27: «que las primeras ventas también funcionen en días
// viejos»). La primera venta de cada entidad y de cada comercio es un dato fijo (su MIN(disbursed_at)), así que se trae
// una vez por hora para todos (~2 s, unas 120 entidades y 200 comercios). Para un momento cualquiera, el estado suma las
// más recientes hasta ese momento a las que vio la memoria: «Primera venta (entidad)» y «(comercio)» muestran la última
// aunque haya sido hace meses, y en la línea de tiempo, la última hasta ese día.

import (
	"sort"
	"time"
)

// FirstSale: la primera venta de una entidad o un comercio.
type FirstSale struct {
	Type string // first_sale.lender · first_sale.merchant
	Name string
	At   time.Time
	ID   int64 // el id de la entidad o el comercio (para saber quién ya vendía antes de un día viejo, day_memory.go)
}

func loadFirsts(a *app, now time.Time) (int, error) {
	read := func(typ, col, join string) ([]FirstSale, error) {
		rows, err := a.rows("SELECT x.name, u." + col + " AS id, MIN(u.disbursed_at) AS first FROM user_requests u " + join +
			" WHERE u.disbursed_at IS NOT NULL GROUP BY u." + col)
		if err != nil {
			return nil, err
		}
		out := make([]FirstSale, 0, len(rows))
		for _, r := range rows {
			name, _ := r["name"].(string)
			if t, ok := parseTime(r["first"], a.zone); ok && name != "" {
				out = append(out, FirstSale{Type: typ, Name: name, At: t, ID: toInt(r["id"])})
			}
		}
		return out, nil
	}
	ls, err := read("first_sale.lender", "lender_id", "JOIN lenders x ON x.id = u.lender_id")
	if err != nil {
		return 0, err
	}
	ms, err := read("first_sale.merchant", "allied_id", "JOIN allieds x ON x.id = u.allied_id")
	if err != nil {
		return 0, err
	}
	all := append(ls, ms...)
	sort.Slice(all, func(i, j int) bool { return all[i].At.After(all[j].At) })
	a.mem.setBoard(func(b *Board) { b.FirstSales = all })
	return len(all), nil
}

// firstsAt: las primeras ventas hasta `at`: las que vio la memoria y, de la lista de todas, las 3 más recientes de cada
// clase. Sin repetir (la misma entidad puede estar en las dos).
func firstsAt(memFirsts []Event, all []FirstSale, at time.Time) []Event {
	out := append([]Event(nil), memFirsts...)
	seen := map[string]bool{}
	for _, e := range out { // el nombre que cuenta es el de su clase (el evento trae los dos)
		name := e.Merchant
		if e.Type == "first_sale.lender" {
			name = e.Lender
		}
		seen[e.Type+"|"+name] = true
	}
	count := map[string]int{}
	for _, f := range all { // ya vienen de la más reciente a la más vieja
		if f.At.After(at) || count[f.Type] >= 3 || seen[f.Type+"|"+f.Name] {
			continue
		}
		count[f.Type]++
		e := Event{Type: f.Type, At: f.At, Replay: true}
		if f.Type == "first_sale.lender" {
			e.Lender, e.Text = f.Name, "Primera venta de la entidad "+f.Name
		} else {
			e.Merchant, e.Text = f.Name, "Primera venta del comercio "+f.Name
		}
		out = append(out, e)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].At.After(out[j].At) })
	return out
}
