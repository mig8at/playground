package main

// LAS MARCAS DE LA LÍNEA DE TIEMPO (Miguel, 2026-11-27: «dejar en la línea de tiempo unas líneas o topes, por ejemplo
// cuando sucede la primera venta de un comercio o la primera venta desde la app»). Como los capítulos de un video: una
// rayita en cada hito, que al tocarla lleva la barra a ese momento. Todo sale de la base:
//
//   - la primera venta de cada comercio y de cada entidad (la lista de firsts.go);
//   - la primera compra desde la app en cada comercio (`creditop_x_requests_history.is_app`, la fila CREACIÓN);
//   - la primera venta por e-commerce de cada comercio en cada plataforma (sin «Desarrollo propio» ni la tienda de
//     pruebas de Creditop, como el panel);
//   - los récords: el día que se vendió más que cualquier día anterior (desde el segundo mes, para no marcar cada día
//     del arranque), de la actividad diaria.
//
// Las dos primeras consultas van en la fuente «markers», cada hora (~2 s).

import (
	"fmt"
	"sort"
	"time"
)

// Marker: un hito de la línea de tiempo.
type Marker struct {
	At    time.Time `json:"at"`
	Kind  string    `json:"kind"` // first_merchant · first_lender · first_app · first_ecommerce · record
	Label string    `json:"label"`
	// de una primera venta por e-commerce: el comercio y la plataforma (para el corte de la mezcla)
	Merchant string `json:"merchant,omitempty"`
	Platform string `json:"platform,omitempty"`
	// Event: el hito tal como lo dibuja su momento. Al pasar el mouse por la marca, la mezcla corta con él al instante, sin
	// esperar el estado de ese momento (que para un día viejo tarda ~6 s).
	Event *Event `json:"event,omitempty"`
}

func loadMarkers(a *app, now time.Time) (int, error) {
	var out []Marker
	str := func(v any) string { s, _ := v.(string); return s }
	read := func(kind, q string, label func(r map[string]any) string) error {
		rows, err := a.rows(q)
		if err != nil {
			return err
		}
		for _, r := range rows {
			if t, ok := parseTime(r["first"], a.zone); ok {
				out = append(out, Marker{At: t, Kind: kind, Label: label(r), Merchant: str(r["name"]), Platform: str(r["platform"])})
			}
		}
		return nil
	}
	if err := read("first_app", fmt.Sprintf(`SELECT a.name, MIN(h.created_at) AS first FROM creditop_x_requests_history h %s
		JOIN allieds a ON a.id = ur.allied_id WHERE h.is_app = 1 AND h.movement_type = 'CREACIÓN' GROUP BY a.id`, notTestRequest),
		func(r map[string]any) string { return "Primera compra en la app · " + str(r["name"]) }); err != nil {
		return 0, err
	}
	if err := read("first_ecommerce", fmt.Sprintf(`SELECT a.name, e.name AS platform, MIN(u.disbursed_at) AS first
		FROM ecommerce_requests r JOIN user_requests u ON u.id = r.user_request_id JOIN allieds a ON a.id = r.allied_id
		JOIN ecommerces e ON e.id = r.ecommerce_id WHERE u.disbursed_at IS NOT NULL AND e.name <> 'Desarrollo propio' AND a.name <> 'Creditop' AND %s
		GROUP BY r.allied_id, r.ecommerce_id`, notTestMerchant),
		func(r map[string]any) string {
			return "Primera venta por " + str(r["platform"]) + " · " + str(r["name"])
		}); err != nil {
		return 0, err
	}
	a.mem.setBoard(func(b *Board) { b.Markers = out })
	return len(out), nil
}

// markersFrom: todas las marcas desde `from`, de la más vieja a la más nueva.
func (a *app) markersFrom(from time.Time) []Marker {
	b := a.mem.boardView()
	out := []Marker{}
	for _, f := range b.FirstSales {
		if f.At.Before(from) {
			continue
		}
		kind, what := "first_merchant", "Primera venta del comercio · "
		ev := &Event{Type: f.Type, At: f.At, Merchant: f.Name, Text: "Primera venta del comercio " + f.Name, Replay: true}
		if f.Type == "first_sale.lender" {
			kind, what = "first_lender", "Primera venta de la entidad · "
			ev = &Event{Type: f.Type, At: f.At, Lender: f.Name, Text: "Primera venta de la entidad " + f.Name, Replay: true}
		}
		out = append(out, Marker{At: f.At, Kind: kind, Label: what + f.Name, Event: ev})
	}
	for _, m := range b.Markers {
		if !m.At.Before(from) {
			out = append(out, m)
		}
	}
	// los topes del total histórico de ventas (milestones.go)
	for _, m := range b.Milestones {
		if !m.At.Before(from) {
			out = append(out, Marker{At: m.At, Kind: "milestone", Label: fmt.Sprintf("Llegamos a %s ventas", thousands(m.N))})
		}
	}
	// los topes de solicitudes de cada mes y los récords de solicitudes en un mes
	for _, m := range b.RequestMilestones {
		if !m.At.Before(from) {
			out = append(out, Marker{At: m.At, Kind: "request_milestone", Label: requestText(m)})
		}
	}
	for _, r := range b.MonthRecords {
		if !r.At.Before(from) {
			out = append(out, Marker{At: r.At, Kind: "month_record", Label: fmt.Sprintf("Primer mes con %s solicitudes (%s %d; %s)", thousands(r.Count), spanishMonths[r.At.Month()-1], r.At.Year(), monthRecordText(r))})
		}
	}
	for _, r := range b.MonthSalesRecords {
		if !r.At.Before(from) {
			out = append(out, Marker{At: r.At, Kind: "month_sales_record", Label: fmt.Sprintf("Primer mes con %s ventas (%s %d; %s)", thousands(r.Count), spanishMonths[r.At.Month()-1], r.At.Year(), monthRecordText(r))})
		}
	}
	for _, c := range b.CityFirsts {
		if !c.At.Before(from) {
			out = append(out, Marker{At: c.At, Kind: "first_city", Label: "Primera venta en " + c.City + " (" + c.Merchant + ")", Merchant: c.Merchant})
		}
	}
	for _, m := range b.SalesMonthMilestones {
		if !m.At.Before(from) {
			out = append(out, Marker{At: m.At, Kind: "sales_month_milestone", Label: fmt.Sprintf("%s ventas en %s", thousands(m.N), spanishMonths[m.Month.Month()-1])})
		}
	}
	for _, m := range b.AmountMonthMilestones {
		if !m.At.Before(from) {
			out = append(out, Marker{At: m.At, Kind: "amount_month_milestone", Label: fmt.Sprintf("$%s M vendidos en %s", thousands(m.N), spanishMonths[m.Month.Month()-1])})
		}
	}
	for _, m := range b.CollectMilestones {
		if !m.At.Before(from) {
			out = append(out, Marker{At: m.At, Kind: "collect_milestone", Label: collectText(m)})
		}
	}
	// los topes de créditos pagados de cada mes
	for _, m := range b.PaidMilestones {
		if !m.At.Before(from) {
			out = append(out, Marker{At: m.At, Kind: "paid_milestone", Label: paidText(m)})
		}
	}
	// los topes de las compras desde la app
	for _, m := range b.AppMilestones {
		if !m.At.Before(from) {
			out = append(out, Marker{At: m.At, Kind: "app_milestone", Label: thousands(m.N) + " compras desde la app"})
		}
	}
	// los topes de cada comercio
	for _, m := range b.MerchantMilestones {
		if !m.At.Before(from) {
			out = append(out, Marker{At: m.At, Kind: "merchant_milestone", Label: m.Name + " llegó a " + thousands(m.N) + " ventas"})
		}
	}
	// los topes de cada entidad, los meses récord de cada comercio y las alianzas nuevas (alliances.go)
	for _, m := range b.LenderMilestones {
		if !m.At.Before(from) {
			out = append(out, Marker{At: m.At, Kind: "lender_milestone", Label: m.Name + " llegó a " + thousands(m.N) + " ventas"})
		}
	}
	for _, r := range b.MerchantMonthRecords {
		if !r.At.Before(from) && r.Prev >= milestoneMinMonthPrev {
			out = append(out, Marker{At: r.At, Kind: "merchant_month_record", Label: fmt.Sprintf("%s: primer mes con %s ventas (%s; %s)", r.Name, thousands(r.N), spanishMonths[r.Month.Month()-1], merchantRecordText(r))})
		}
	}
	for _, x := range b.Alliances {
		if !x.At.Before(from) {
			out = append(out, Marker{At: x.At, Kind: "alliance", Label: "Primera venta de " + x.Lender + " en " + x.Merchant})
		}
	}
	// los hitos de alcance: clientes, plata colocada, mes récord en plata, comercios, ciudades… (reach.go)
	for _, r := range b.Reaches {
		if !r.At.Before(from) {
			out = append(out, Marker{At: r.At, Kind: r.Type, Label: reachLabel(r)})
		}
	}
	// los niveles nuevos de ventas al día (levels.go)
	for _, l := range b.DailyLevels {
		if !l.At.Before(from) {
			out = append(out, Marker{At: l.At, Kind: "daily_level", Label: fmt.Sprintf("Nuevo nivel: %s ventas al día en promedio · %s", thousands(l.Level), dailyLevelText(l))})
		}
	}
	// los récords de ventas en un día, en el momento en que se rompió cada uno (records.go)
	for _, r := range b.Records {
		if !r.At.Before(from) {
			out = append(out, Marker{At: r.At, Kind: "record", Label: fmt.Sprintf("Primer día con %s ventas (%s)", thousands(r.Count), recordText(r))})
		}
	}
	// cada marca lleva su hito (la clase de la marca es el tipo del hito, salvo las primeras ventas, que ya lo traen)
	byKey := map[string]Event{}
	for _, e := range allMilestones(b, time.Now().Add(time.Hour)) {
		byKey[e.Type+"|"+e.At.Format(time.RFC3339Nano)] = e
	}
	for i := range out {
		if out[i].Event == nil {
			if e, ok := byKey[out[i].Kind+"|"+out[i].At.Format(time.RFC3339Nano)]; ok {
				out[i].Event = &e
			}
		}
	}
	// sólo lo que es un hito (levels.go)
	kept := out[:0]
	for _, m := range out {
		n := 0
		if m.Event != nil {
			n = m.Event.Count
		}
		if isMilestone(m.Kind, n) {
			kept = append(kept, m)
		}
	}
	out = kept
	sort.Slice(out, func(i, j int) bool { return out[i].At.Before(out[j].At) })
	return out
}

// thousands: 127051 → «127.051».
func thousands(n int) string {
	s := fmt.Sprint(n)
	out := ""
	for i, c := range s {
		if i > 0 && (len(s)-i)%3 == 0 {
			out += "."
		}
		out += string(c)
	}
	return out
}
