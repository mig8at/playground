package main

// LOS TOPES (Miguel, 2026-11-27: «felicitar en topes como 100, 1.000, 10.000, 50.000…»). Cuando el total histórico de
// ventas de Creditop llega a una cifra redonda, la pantalla felicita. El momento exacto es el de la venta que la alcanzó:
// la N-ésima por `disbursed_at` (~1,4 s por tope). Los ya encontrados no se vuelven a buscar; la fuente corre cada
// 10 minutos, así que un tope nuevo se ve a lo sumo 10 minutos después (y la mezcla «Todo» corta cuando llega).
//
// Medido el 2026-11-27: 127.051 ventas en total; la 100.000 fue el 13-jun-2026 a las 16:11.

import (
	"fmt"
	"sort"
	"sync"
	"time"
)

// Milestone: un tope y el momento de la venta que lo alcanzó.
type Milestone struct {
	N  int       `json:"n"`
	At time.Time `json:"at"`
}

// thresholds: los topes hasta `total`: 100, 500, 1.000, 5.000, 10.000, 25.000, 50.000, 75.000, 100.000 y después cada
// 25.000.
func thresholds(total int) []int {
	out := []int{}
	for _, n := range []int{100, 500, 1000, 5000, 10000, 25000, 50000, 75000, 100000} {
		if n <= total {
			out = append(out, n)
		}
	}
	for n := 125000; n <= total; n += 25000 {
		out = append(out, n)
	}
	return out
}

var milestoneCache = struct {
	sync.Mutex
	found map[int]time.Time
}{found: map[int]time.Time{}}

func loadMilestones(a *app, now time.Time) (int, error) {
	rows, err := a.rows("SELECT COUNT(*) AS n FROM user_requests WHERE disbursed_at IS NOT NULL")
	if err != nil || len(rows) == 0 {
		return 0, err
	}
	total := int(toFloat(rows[0]["n"]))
	for _, n := range thresholds(total) {
		milestoneCache.Lock()
		_, ok := milestoneCache.found[n]
		milestoneCache.Unlock()
		if ok {
			continue
		}
		rs, err := a.rows(fmt.Sprintf("SELECT disbursed_at FROM user_requests WHERE disbursed_at IS NOT NULL ORDER BY disbursed_at LIMIT 1 OFFSET %d", n-1))
		if err != nil {
			return 0, err
		}
		if len(rs) > 0 {
			if t, ok := parseTime(rs[0]["disbursed_at"], a.zone); ok {
				milestoneCache.Lock()
				milestoneCache.found[n] = t
				milestoneCache.Unlock()
			}
		}
	}
	milestoneCache.Lock()
	ms := make([]Milestone, 0, len(milestoneCache.found))
	for n, t := range milestoneCache.found {
		ms = append(ms, Milestone{N: n, At: t})
	}
	milestoneCache.Unlock()
	sort.Slice(ms, func(i, j int) bool { return ms[i].N < ms[j].N })
	mms, err := loadMerchantMilestones(a)
	if err != nil {
		return len(ms), err
	}
	ams, appTotal, err := loadAppMilestones(a)
	if err != nil {
		return len(ms) + len(mms), err
	}
	recs, recordDays, err := loadRecords(a)
	if err != nil {
		return len(ms) + len(mms) + len(ams), err
	}
	paid, err := unlessRetired("paid_milestone", a, loadPaidMilestones)
	if err != nil {
		return len(ms) + len(mms) + len(ams) + len(recs), err
	}
	reqs, err := unlessRetired("request_milestone", a, loadRequestMilestones)
	if err != nil {
		return len(ms) + len(mms) + len(ams) + len(recs) + len(paid), err
	}
	requestRecords, err := loadMonthRecords(a, "created_at")
	if err != nil {
		return len(ms) + len(mms) + len(ams) + len(recs) + len(paid) + len(reqs), err
	}
	salesRecords, err := loadMonthRecords(a, "disbursed_at")
	if err != nil {
		return len(ms) + len(mms) + len(ams) + len(recs) + len(paid) + len(reqs) + len(requestRecords), err
	}
	cities, err := unlessRetired("first_city", a, loadCityFirsts)
	if err != nil {
		return len(ms) + len(mms) + len(ams) + len(recs) + len(paid) + len(reqs) + len(requestRecords) + len(salesRecords), err
	}
	collects, err := unlessRetired("collect_milestone", a, loadCollectMilestones)
	if err != nil {
		return len(ms) + len(mms) + len(ams) + len(recs) + len(paid) + len(reqs) + len(requestRecords) + len(salesRecords) + len(cities), err
	}
	n := len(ms) + len(mms) + len(ams) + len(recs) + len(paid) + len(reqs) + len(requestRecords) + len(salesRecords) + len(cities) + len(collects)
	salesM, err := unlessRetired("sales_month_milestone", a, loadSalesMonthMilestones)
	if err != nil {
		return n, err
	}
	amountM, err := unlessRetired("amount_month_milestone", a, loadAmountMonthMilestones)
	if err != nil {
		return n + len(salesM), err
	}
	lms, err := loadLenderMilestones(a)
	if err != nil {
		return n + len(salesM) + len(amountM), err
	}
	merchantRecords, err := loadMerchantMonthRecords(a)
	if err != nil {
		return n + len(salesM) + len(amountM) + len(lms), err
	}
	alls, err := unlessRetired("alliance", a, loadAlliances)
	if err != nil {
		return n + len(salesM) + len(amountM) + len(lms) + len(merchantRecords), err
	}
	levels, err := loadDailyLevels(a)
	if err != nil {
		return n + len(salesM) + len(amountM) + len(lms) + len(merchantRecords) + len(alls), err
	}
	saveMoments()
	a.mem.setBoard(func(b *Board) {
		b.DailyLevels, b.RecordDays = levels, recordDays
		b.LenderMilestones, b.MerchantMonthRecords, b.Alliances = lms, merchantRecords, alls
		b.CityFirsts, b.CollectMilestones, b.SalesMonthMilestones, b.AmountMonthMilestones = cities, collects, salesM, amountM
		b.Milestones, b.TotalSales, b.MerchantMilestones, b.AppMilestones, b.TotalApp = ms, total, mms, ams, appTotal
		b.Records, b.PaidMilestones, b.RequestMilestones, b.MonthRecords, b.MonthSalesRecords = recs, paid, reqs, requestRecords, salesRecords
	})
	return n + len(salesM) + len(amountM) + len(lms) + len(merchantRecords) + len(alls) + len(levels), nil
}

// unlessRetired: lo que consulta un hito retirado (`notMilestoneKinds`, en levels.go) no se pide (2026-11-28, optimización):
// las marcas y los eventos de esas clases se descartan igual, y eran ~7 s de Redash en cada pasada de 10 minutos. El
// cargador queda en el código: para volver a una clase, se la saca de `notMilestoneKinds`.
func unlessRetired[T any](kind string, a *app, load func(*app) (T, error)) (T, error) {
	if notMilestoneKinds[kind] {
		var none T
		return none, nil
	}
	return load(a)
}

// loadReachSource: los hitos del crecimiento (reach.go), en su propia fuente cada 30 min (2026-11-28, optimización). Son
// siete consultas sobre toda la historia (~15 s) y pasan pocas veces al año: dentro de la fuente de los topes, cada 10 min,
// eran la mitad de su tiempo. Un hito que aparece hasta 30 min tarde igual corta la pantalla: el canal toma como nuevo
// cualquier hito de las últimas 2 h que no había visto.
func loadReachSource(a *app, _ time.Time) (int, error) {
	reaches, err := loadReaches(a)
	if err != nil {
		return 0, err
	}
	saveMoments()
	a.mem.setBoard(func(b *Board) { b.Reaches = reaches })
	return len(reaches), nil
}

// milestonesAt: los hitos que cortan la pantalla, hasta `at`: las primeras ventas por e-commerce de cada comercio y los
// topes. Como eventos, para que la mezcla los trate igual que a las primeras ventas.
func milestonesAt(b Board, at time.Time) []Event {
	out := allMilestones(b, at)
	// los 12 más recientes de cada clase (con un tope para todos, una clase con muchos hitos nuevos tapaba a las otras:
	// el último récord, de 2025, quedaba afuera)
	sort.Slice(out, func(i, j int) bool { return out[i].At.After(out[j].At) })
	per, kept := map[string]int{}, out[:0]
	for _, e := range out {
		if per[e.Type] < 12 {
			per[e.Type]++
			kept = append(kept, e)
		}
	}
	return kept
}

// allMilestones: todos los hitos hasta `at`, sin tope (las marcas de la línea de tiempo llevan el suyo, para cortar al pasar el
// mouse sin esperar el estado de ese momento).
func allMilestones(b Board, at time.Time) []Event {
	out := []Event{}
	for _, m := range b.Markers {
		if m.Kind == "first_ecommerce" && !m.At.After(at) {
			out = append(out, Event{Type: "first_ecommerce", At: m.At, Merchant: m.Merchant, Lender: m.Platform, Text: m.Label, Replay: true})
		}
	}
	for _, m := range b.Markers { // la primera compra desde la app de cada comercio
		if m.Kind == "first_app" && !m.At.After(at) {
			out = append(out, Event{Type: "first_app", At: m.At, Merchant: m.Merchant, Text: m.Label, Replay: true})
		}
	}
	for _, m := range b.Milestones {
		if !m.At.After(at) {
			out = append(out, Event{Type: "milestone", At: m.At, Count: m.N, Text: "Llegamos a " + thousands(m.N) + " ventas", Replay: true})
		}
	}
	for _, r := range b.Reaches {
		if !r.At.After(at) {
			out = append(out, reachEvent(r))
		}
	}
	for _, l := range b.DailyLevels {
		if !l.At.After(at) {
			out = append(out, Event{Type: "daily_level", At: l.At, Count: l.Level, Text: dailyLevelText(l), Replay: true})
		}
	}
	for _, r := range b.Records {
		if !r.At.After(at) {
			out = append(out, Event{Type: "record", At: r.At, Count: r.Count, Text: recordText(r), Replay: true})
		}
	}
	for _, m := range b.RequestMilestones {
		if !m.At.After(at) {
			out = append(out, Event{Type: "request_milestone", At: m.At, Count: m.N, Text: spanishMonths[m.Month.Month()-1], Replay: true})
		}
	}
	for _, r := range b.MonthRecords {
		if !r.At.After(at) {
			out = append(out, Event{Type: "month_record", At: r.At, Count: r.Count, Text: monthRecordText(r), Replay: true})
		}
	}
	for _, c := range b.CityFirsts {
		if !c.At.After(at) {
			out = append(out, Event{Type: "first_city", At: c.At, Merchant: c.City, Lender: c.Merchant, Text: "Primera venta en " + c.City, Replay: true})
		}
	}
	for _, m := range b.SalesMonthMilestones {
		if !m.At.After(at) {
			out = append(out, Event{Type: "sales_month_milestone", At: m.At, Count: m.N, Text: spanishMonths[m.Month.Month()-1], Replay: true})
		}
	}
	for _, m := range b.AmountMonthMilestones {
		if !m.At.After(at) {
			out = append(out, Event{Type: "amount_month_milestone", At: m.At, Count: m.N, Text: spanishMonths[m.Month.Month()-1], Replay: true})
		}
	}
	for _, m := range b.CollectMilestones {
		if !m.At.After(at) {
			out = append(out, Event{Type: "collect_milestone", At: m.At, Count: m.N, Text: spanishMonths[m.Month.Month()-1], Replay: true})
		}
	}
	for _, r := range b.MonthSalesRecords {
		if !r.At.After(at) {
			out = append(out, Event{Type: "month_sales_record", At: r.At, Count: r.Count, Text: monthRecordText(r), Replay: true})
		}
	}
	for _, m := range b.PaidMilestones {
		if !m.At.After(at) {
			out = append(out, Event{Type: "paid_milestone", At: m.At, Count: m.N, Text: spanishMonths[m.Month.Month()-1], Replay: true})
		}
	}
	for _, m := range b.AppMilestones {
		if !m.At.After(at) {
			out = append(out, Event{Type: "app_milestone", At: m.At, Count: m.N, Text: thousands(m.N) + " compras desde la app", Replay: true})
		}
	}
	for _, m := range b.MerchantMilestones {
		if !m.At.After(at) {
			out = append(out, Event{Type: "merchant_milestone", At: m.At, Merchant: m.Name, Count: m.N,
				Text: m.Name + " llegó a " + thousands(m.N) + " ventas", Replay: true})
		}
	}
	for _, m := range b.LenderMilestones {
		if !m.At.After(at) {
			out = append(out, Event{Type: "lender_milestone", At: m.At, Lender: m.Name, Count: m.N,
				Text: m.Name + " llegó a " + thousands(m.N) + " ventas", Replay: true})
		}
	}
	for _, r := range b.MerchantMonthRecords {
		if !r.At.After(at) && r.Prev >= milestoneMinMonthPrev {
			out = append(out, Event{Type: "merchant_month_record", At: r.At, Merchant: r.Name, Count: r.N,
				Text: spanishMonths[r.Month.Month()-1] + " · " + merchantRecordText(r), Replay: true})
		}
	}
	for _, x := range b.Alliances {
		if !x.At.After(at) {
			out = append(out, Event{Type: "alliance", At: x.At, Merchant: x.Merchant, Lender: x.Lender,
				Text: "primera venta de " + x.Lender + " en " + x.Merchant, Replay: true})
		}
	}
	// sólo lo que es un hito (levels.go)
	kept := out[:0]
	for _, e := range out {
		if isMilestone(e.Type, e.Count) {
			kept = append(kept, e)
		}
	}
	return kept
}

// LOS TOPES DE CADA COMERCIO (Miguel, 2026-11-27: «topes por comercios»): cuando un comercio llega a 100, 500, 1.000,
// 2.500, 5.000, 10.000 ventas en su historia, y después cada 5.000 hasta 50.000. Una sola consulta con ROW_NUMBER por
// comercio trae todos (~1,5 s); sin comercios de prueba. Medido el 2026-11-27: Motai llegó a 1.000 el 25-nov.

// MerchantMilestone: un comercio, el tope y el momento de la venta que lo alcanzó.
type MerchantMilestone struct {
	Name string    `json:"name"`
	N    int       `json:"n"`
	At   time.Time `json:"at"`
}

var merchantSteps = func() []int {
	out := []int{100, 500, 1000, 2500, 5000, 10000}
	for n := 15000; n <= 50000; n += 5000 {
		out = append(out, n)
	}
	return out
}()

func loadMerchantMilestones(a *app) ([]MerchantMilestone, error) {
	in := ""
	for i, n := range merchantSteps {
		if i > 0 {
			in += ","
		}
		in += fmt.Sprint(n)
	}
	rows, err := a.rows(fmt.Sprintf(`SELECT a.name, x.rn, x.disbursed_at FROM (SELECT allied_id, disbursed_at,
		ROW_NUMBER() OVER (PARTITION BY allied_id ORDER BY disbursed_at, id) AS rn FROM user_requests WHERE disbursed_at IS NOT NULL) x
		JOIN allieds a ON a.id = x.allied_id WHERE x.rn IN (%s) AND %s`, in, notTestMerchant))
	if err != nil {
		return nil, err
	}
	out := make([]MerchantMilestone, 0, len(rows))
	for _, r := range rows {
		name, _ := r["name"].(string)
		if t, ok := parseTime(r["disbursed_at"], a.zone); ok && name != "" {
			out = append(out, MerchantMilestone{Name: name, N: int(toFloat(r["rn"])), At: t})
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].At.Before(out[j].At) })
	return out, nil
}

// LOS TOPES DE LA APP (Miguel, 2026-11-27): cuando el total de compras hechas desde la app (los créditos CreditopX que
// nacieron de canjear el código de la app, `is_app`) llega a 100, 500, 1.000, 5.000, 10.000 y después cada 10.000. El
// momento es el de la compra que lo alcanzó. Medido ese día: 60 compras, así que el primero todavía no llega.
func appSteps(total int) []int {
	out := []int{}
	for _, n := range []int{100, 500, 1000, 5000, 10000} {
		if n <= total {
			out = append(out, n)
		}
	}
	for n := 20000; n <= total; n += 10000 {
		out = append(out, n)
	}
	return out
}

func loadAppMilestones(a *app) ([]Milestone, int, error) {
	rows, err := a.rows(fmt.Sprintf(`SELECT COUNT(DISTINCT h.user_request_id) AS n FROM creditop_x_requests_history h %s
		WHERE h.is_app = 1 AND h.movement_type = 'CREACIÓN'`, notTestRequest))
	if err != nil || len(rows) == 0 {
		return nil, 0, err
	}
	total := int(toFloat(rows[0]["n"]))
	out := []Milestone{}
	for _, n := range appSteps(total) {
		rs, err := a.rows(fmt.Sprintf(`SELECT MIN(h.created_at) AS first FROM creditop_x_requests_history h %s
			WHERE h.is_app = 1 AND h.movement_type = 'CREACIÓN' GROUP BY h.user_request_id ORDER BY first LIMIT 1 OFFSET %d`, notTestRequest, n-1))
		if err != nil {
			return nil, total, err
		}
		if len(rs) > 0 {
			if t, ok := parseTime(rs[0]["first"], a.zone); ok {
				out = append(out, Milestone{N: n, At: t})
			}
		}
	}
	return out, total, nil
}
