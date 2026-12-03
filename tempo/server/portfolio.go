package main

// LA CARTERA CREDITOPX (grupo 3 de paneles, 2026-11-27). Una fuente cada 10 minutos, sólo lectura, sin solicitudes de
// prueba (`user_requests.is_test`).
//
// De dónde sale cada cosa (knowledge: creditopx-portfolio-servicing, creditopx-payment-application, vouchers):
//   - La FOTO DE HOY es la fila vigente de cada crédito (`creditop_x_requests_history.status = 1`): estado (1 al día,
//     2 en mora), días de mora y saldo total.
//   - La FOTO DE UN DÍA PASADO es la CAUSACIÓN de esa noche: la causación (00:30) escribe una fila por crédito vigente,
//     con `movement_type` NULL. Medido el 2026-11-26: 9.751 filas entre 00:30 y 00:37. Así se lee la mora de cualquier
//     día sin la vista `VW_CtopX_Credits_Summary`, que en Redash tarda más de 60 s.
//   - La noche de cartera: si hoy hubo causación y a qué hora; sin filas pasadas las 01:30, falló o no corrió.
//   - El recaudo es el dinero recibido (`creditop_x_payment_register`, estado Recibido) sin la cuota inicial (tipo 7);
//     «recuperado de mora» es lo que pagó interés de mora en alguna de sus imputaciones.
//   - Pagos sin aplicar: transacciones de la pasarela APROBADAS (`payment_gateway_transactions.status_id = 22`) sin
//     registro de pago, de más de 15 minutos.
//   - Vouchers: de compra, los generados y no avisados (`request_vouchers.notified_at` NULL; lo que genera
//     legacy-application no escribe la tabla, así que «sin fila» no es «no llegó»); de pago, los pagos de cartera sin
//     fila en `payment_vouchers`.

import (
	"fmt"
	"sort"
	"time"
)

// Portfolio: lo que muestran los paneles de cartera.
type Portfolio struct {
	Today     PortfolioDay   `json:"today"`    // la foto de ahora (filas vigentes)
	Bands     []Band         `json:"bands"`    // la mora de hoy por franjas de días
	Nights    []Night        `json:"nights"`   // la causación de hoy y de ayer
	Months    []PortfolioDay `json:"months"`   // la causación del día 1 de cada mes (el cierre del anterior), de vieja a nueva
	MonthAgo  *PortfolioDay  `json:"monthAgo"` // la causación del mismo día del mes pasado
	Due       Due            `json:"due"`
	PaidOff   PaidOff        `json:"paidOff"`
	Collect   Collections    `json:"collections"`
	Unapplied Unapplied      `json:"unapplied"`
	Vouchers  Vouchers       `json:"vouchers"`
	Subsidy   Subsidy        `json:"subsidy"`
	At        time.Time      `json:"at"`
}

type PortfolioDay struct {
	Day        string  `json:"day"` // 2026-11-27
	Credits    int     `json:"credits"`
	Arrears    int     `json:"arrears"`
	Balance    float64 `json:"balance"`
	ArrearsBal float64 `json:"arrearsBalance"`
	Over30     int     `json:"over30"` // en mora con más de 30 días
	Over30Bal  float64 `json:"over30Balance"`
}

type Band struct {
	Label   string  `json:"label"`
	Credits int     `json:"credits"`
	Balance float64 `json:"balance"`
}

type Night struct {
	Day   string    `json:"day"`
	Rows  int       `json:"rows"`
	First time.Time `json:"first"`
	Last  time.Time `json:"last"`
}

type Due struct {
	Next []DueDay `json:"next"` // los dos próximos días con cuotas (hoy, si hoy vence algo)
	Last *DueDay  `json:"last"` // el último día que venció, con cuántos pagaron a tiempo
}

// DueDay: un día de pago: cuántos créditos tenían cuota, por cuánto y (el que ya pasó) cuántos pagaron a tiempo.
type DueDay struct {
	Day     string  `json:"day"`
	Credits int     `json:"credits"`
	Amount  float64 `json:"amount"`
	Paid    int     `json:"paid,omitempty"`
}

type PaidOff struct {
	Month     int       `json:"month"`
	PrevMonth int       `json:"prevMonth"` // el mes pasado, al mismo día
	Today     int       `json:"today"`
	Last      time.Time `json:"last"`
}

type Collections struct {
	Month     float64 `json:"month"`
	Arrears   float64 `json:"arrears"`
	Count     int     `json:"count"`
	PrevMonth float64 `json:"prevMonth"` // el mes pasado, al mismo día y hora
}

type Unapplied struct {
	Count  int       `json:"count"`
	Oldest time.Time `json:"oldest"`
}

type Vouchers struct {
	Purchases       int `json:"purchases"`
	PurchasesMissed int `json:"purchasesMissed"`
	Payments        int `json:"payments"`
	PaymentsMissed  int `json:"paymentsMissed"`
}

type Subsidy struct {
	Amount   float64 `json:"amount"`
	Count    int     `json:"count"`
	Programs int     `json:"programs"`
}

const notTestRequest = "JOIN user_requests ur ON ur.id = h.user_request_id AND COALESCE(ur.is_test, 0) = 0"

func loadPortfolio(a *app, now time.Time) (int, error) {
	out, n, err := computePortfolio(a, now, true)
	if err != nil {
		return n, err
	}
	a.mem.setBoard(func(b *Board) { b.Portfolio = &out })
	return n, nil
}

// computePortfolio arma la cartera tal como estaba en `now`. Con `live`, la foto es la de las filas vigentes; para un
// momento del pasado (la línea de tiempo) no se puede, porque la fila vigente es la de ahora: la foto es la causación de
// ese día (la de la noche anterior si el momento es antes de las 00:40), y todo lo demás se corta en ese momento.
func computePortfolio(a *app, now time.Time, live bool) (Portfolio, int, error) {
	now = now.In(a.zone)
	today := startOfDay(now)
	out := Portfolio{At: now}
	snap := "h.status = 1" // de qué filas sale la foto: las vigentes o, en el pasado, la causación de ese día
	if !live {
		d := today
		if now.Before(today.Add(40 * time.Minute)) {
			d = today.AddDate(0, 0, -1)
		}
		snap = fmt.Sprintf("h.movement_type IS NULL AND h.created_at >= '%s' AND h.created_at < '%s'", sqlTime(d.Add(20*time.Minute)), sqlTime(d.Add(6*time.Hour)))
	}
	n := 0
	read := func(q string, each func(r map[string]any)) error {
		rows, err := a.rows(q)
		if err != nil {
			return err
		}
		n += len(rows)
		for _, r := range rows {
			each(r)
		}
		return nil
	}
	num := func(v any) int { return int(toFloat(v)) }
	day := func(t time.Time) string { return t.Format("2006-01-02") }

	// 1. la foto de hoy, con las franjas de mora del reporte de riesgo
	bands := map[string]*Band{}
	order := []string{"1-30", "31-60", "61-90", "91-180", "+180"}
	for _, l := range order {
		bands[l] = &Band{Label: l}
	}
	if err := read(fmt.Sprintf(`SELECT h.creditop_x_requests_status_id AS st,
		CASE WHEN h.days_past_due <= 30 THEN '1-30' WHEN h.days_past_due <= 60 THEN '31-60' WHEN h.days_past_due <= 90 THEN '61-90'
		WHEN h.days_past_due <= 180 THEN '91-180' ELSE '+180' END AS band, COUNT(*) AS n, SUM(h.total_payment_amount) AS bal
		FROM creditop_x_requests_history h %s WHERE %s GROUP BY st, band`, notTestRequest, snap),
		func(r map[string]any) {
			c, bal := num(r["n"]), toFloat(r["bal"])
			out.Today.Credits += c
			out.Today.Balance += bal
			if num(r["st"]) == 2 {
				out.Today.Arrears += c
				out.Today.ArrearsBal += bal
				if r["band"] != "1-30" {
					out.Today.Over30 += c
					out.Today.Over30Bal += bal
				}
				if b := bands[r["band"].(string)]; b != nil {
					b.Credits += c
					b.Balance += bal
				}
			}
		}); err != nil {
		return out, n, err
	}
	out.Today.Day = day(today)
	for _, l := range order {
		out.Bands = append(out.Bands, *bands[l])
	}

	// 2. la causación de varios días: hoy, ayer, el mismo día del mes pasado y el día 1 de los últimos 7 meses
	days := []time.Time{today, today.AddDate(0, 0, -1), today.AddDate(0, -1, 0)}
	first := time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, a.zone)
	for k := 0; k < 7; k++ {
		days = append(days, first.AddDate(0, -k, 0))
	}
	where := ""
	seen := map[string]bool{}
	for _, d := range days {
		if seen[day(d)] {
			continue
		}
		seen[day(d)] = true
		if where != "" {
			where += " OR "
		}
		where += fmt.Sprintf("(h.created_at >= '%s' AND h.created_at < '%s')", sqlTime(d.Add(20*time.Minute)), sqlTime(d.Add(6*time.Hour)))
	}
	byDay := map[string]PortfolioDay{}
	nights := map[string]Night{}
	if err := read(fmt.Sprintf(`SELECT DATE_FORMAT(h.created_at, '%%Y-%%m-%%d') AS d, COUNT(*) AS n, SUM(h.creditop_x_requests_status_id = 2) AS arrears,
		SUM(h.total_payment_amount) AS bal, SUM(CASE WHEN h.creditop_x_requests_status_id = 2 THEN h.total_payment_amount ELSE 0 END) AS arrears_balance,
		SUM(h.creditop_x_requests_status_id = 2 AND h.days_past_due > 30) AS m30,
		SUM(CASE WHEN h.creditop_x_requests_status_id = 2 AND h.days_past_due > 30 THEN h.total_payment_amount ELSE 0 END) AS m30bal,
		MIN(h.created_at) AS first, MAX(h.created_at) AS last
		FROM creditop_x_requests_history h %s WHERE h.movement_type IS NULL AND (%s) GROUP BY d`, notTestRequest, where),
		func(r map[string]any) {
			d, _ := r["d"].(string)
			byDay[d] = PortfolioDay{Day: d, Credits: num(r["n"]), Arrears: num(r["arrears"]), Balance: toFloat(r["bal"]), ArrearsBal: toFloat(r["arrears_balance"]),
				Over30: num(r["m30"]), Over30Bal: toFloat(r["m30bal"])}
			f, _ := parseTime(r["first"], a.zone)
			l, _ := parseTime(r["last"], a.zone)
			nights[d] = Night{Day: d, Rows: num(r["n"]), First: f, Last: l}
		}); err != nil {
		return out, n, err
	}
	for _, d := range []time.Time{today, today.AddDate(0, 0, -1)} {
		nt, ok := nights[day(d)]
		if ok && nt.First.After(now) { // en la línea de tiempo, antes de que esa noche corriera
			ok = false
		}
		if !ok {
			nt = Night{Day: day(d)}
		}
		out.Nights = append(out.Nights, nt)
	}
	if p, ok := byDay[day(today.AddDate(0, -1, 0))]; ok {
		out.MonthAgo = &p
	}
	for k := 6; k >= 0; k-- {
		if p, ok := byDay[day(first.AddDate(0, -k, 0))]; ok {
			out.Months = append(out.Months, p)
		}
	}

	// 3. lo que vence: los dos próximos días con cuotas (los pagos caen en días fijos: 5, 16 y 28 en mensual; 11 y fin
	//    de mes en quincenal), y del último día que venció, cuántos amanecieron al día siguiente sin mora (pagaron a tiempo)
	if err := read(fmt.Sprintf(`SELECT DATE_FORMAT(h.next_payment_date, '%%Y-%%m-%%d') AS d, COUNT(*) AS n, SUM(h.next_payment_amount) AS amt
		FROM creditop_x_requests_history h %s WHERE %s AND h.next_payment_amount > 0
		AND h.next_payment_date >= '%s' AND h.next_payment_date < '%s' GROUP BY d ORDER BY d LIMIT 2`, notTestRequest, snap, sqlTime(today), sqlTime(today.AddDate(0, 0, 12))),
		func(r map[string]any) {
			d, _ := r["d"].(string)
			out.Due.Next = append(out.Due.Next, DueDay{Day: d, Credits: num(r["n"]), Amount: toFloat(r["amt"])})
		}); err != nil {
		return out, n, err
	}
	var last *DueDay
	if err := read(fmt.Sprintf(`SELECT DATE_FORMAT(h.created_at, '%%Y-%%m-%%d') AS d, COUNT(*) AS n, SUM(h.next_payment_amount) AS amt
		FROM creditop_x_requests_history h %s WHERE h.movement_type IS NULL AND h.created_at >= '%s' AND h.created_at < '%s'
		AND h.next_payment_amount > 0 AND DATE(h.next_payment_date) = DATE(h.created_at) GROUP BY d HAVING n >= 20 ORDER BY d DESC LIMIT 1`,
		notTestRequest, sqlTime(today.AddDate(0, 0, -14)), sqlTime(today)),
		func(r map[string]any) {
			d, _ := r["d"].(string)
			last = &DueDay{Day: d, Credits: num(r["n"]), Amount: toFloat(r["amt"])}
		}); err != nil {
		return out, n, err
	}
	if last != nil {
		d, _ := time.ParseInLocation("2006-01-02", last.Day, a.zone)
		nx := d.AddDate(0, 0, 1)
		if err := read(fmt.Sprintf(`SELECT SUM(t.creditop_x_requests_status_id <> 2) AS paid FROM creditop_x_requests_history h %s
			JOIN creditop_x_requests_history t ON t.user_request_id = h.user_request_id AND t.movement_type IS NULL AND t.created_at >= '%s' AND t.created_at < '%s'
			WHERE h.movement_type IS NULL AND h.created_at >= '%s' AND h.created_at < '%s' AND h.next_payment_amount > 0 AND DATE(h.next_payment_date) = DATE(h.created_at)`,
			notTestRequest, sqlTime(nx.Add(20*time.Minute)), sqlTime(nx.Add(6*time.Hour)), sqlTime(d.Add(20*time.Minute)), sqlTime(d.Add(6*time.Hour))),
			func(r map[string]any) { last.Paid = num(r["paid"]) }); err != nil {
			return out, n, err
		}
		out.Due.Last = last
	}

	// 4. paz y salvo: créditos que pasaron al estado 3 este mes y el pasado al mismo día
	prevFirst, prevCut := first.AddDate(0, -1, 0), now.AddDate(0, -1, 0)
	if err := read(fmt.Sprintf(`SELECT COUNT(DISTINCT CASE WHEN h.created_at >= '%[1]s' THEN h.user_request_id END) AS cur,
		COUNT(DISTINCT CASE WHEN h.created_at < '%[2]s' THEN h.user_request_id END) AS prev,
		COUNT(DISTINCT CASE WHEN h.created_at >= '%[3]s' THEN h.user_request_id END) AS today, MAX(h.created_at) AS last
		FROM creditop_x_requests_history h %[4]s WHERE h.creditop_x_requests_status_id = 3 AND h.created_at >= '%[5]s'
		AND (h.created_at >= '%[1]s' OR h.created_at < '%[2]s') AND h.created_at <= '%[6]s'`, sqlTime(first), sqlTime(prevCut), sqlTime(today), notTestRequest, sqlTime(prevFirst), sqlTime(now)),
		func(r map[string]any) {
			out.PaidOff = PaidOff{Month: num(r["cur"]), PrevMonth: num(r["prev"]), Today: num(r["today"])}
			out.PaidOff.Last, _ = parseTime(r["last"], a.zone)
		}); err != nil {
		return out, n, err
	}

	// 5. el recaudo del mes contra el pasado al mismo momento
	if err := read(fmt.Sprintf(`SELECT (r.created_at >= '%[1]s') AS cur, COUNT(*) AS n, SUM(r.paid_amount) AS m,
		SUM(CASE WHEN EXISTS (SELECT 1 FROM creditop_x_payments p WHERE p.payment_register_id = r.id AND p.paid_late_payment_interest > 0) THEN r.paid_amount ELSE 0 END) AS arrears
		FROM creditop_x_payment_register r WHERE r.status_id = 1 AND r.payment_type_id IN (1, 2, 3, 4, 9)
		AND ((r.created_at >= '%[1]s' AND r.created_at <= '%[2]s') OR (r.created_at >= '%[3]s' AND r.created_at <= '%[4]s')) GROUP BY cur`,
		sqlTime(first), sqlTime(now), sqlTime(prevFirst), sqlTime(prevCut)),
		func(r map[string]any) {
			if num(r["cur"]) == 1 {
				out.Collect.Month, out.Collect.Arrears, out.Collect.Count = toFloat(r["m"]), toFloat(r["arrears"]), num(r["n"])
			} else {
				out.Collect.PrevMonth = toFloat(r["m"])
			}
		}); err != nil {
		return out, n, err
	}

	// 6. pagos cobrados por la pasarela que no se aplicaron (30 días)
	if err := read(fmt.Sprintf(`SELECT COUNT(*) AS n, MIN(t.created_at) AS oldest FROM payment_gateway_transactions t
		LEFT JOIN creditop_x_payment_register r ON r.payment_gateway_transaction_id = t.id AND r.created_at <= '%s'
		WHERE t.status_id = 22 AND r.id IS NULL AND t.created_at >= '%s' AND t.created_at < '%s'`, sqlTime(now), sqlTime(now.AddDate(0, 0, -30)), sqlTime(now.Add(-15*time.Minute))),
		func(r map[string]any) {
			out.Unapplied.Count = num(r["n"])
			out.Unapplied.Oldest, _ = parseTime(r["oldest"], a.zone)
		}); err != nil {
		return out, n, err
	}

	// 7. vouchers de la última semana
	w := sqlTime(now.AddDate(0, 0, -7))
	if err := read(fmt.Sprintf(`SELECT COUNT(*) AS n, SUM(notified_at IS NULL OR notified_at > '%s') AS missed FROM request_vouchers WHERE created_at >= '%s' AND created_at < '%s'`, sqlTime(now), w, sqlTime(now.Add(-30*time.Minute))),
		func(r map[string]any) {
			out.Vouchers.Purchases, out.Vouchers.PurchasesMissed = num(r["n"]), num(r["missed"])
		}); err != nil {
		return out, n, err
	}
	if err := read(fmt.Sprintf(`SELECT COUNT(*) AS n, SUM(v.id IS NULL) AS missed FROM creditop_x_payment_register r
		LEFT JOIN payment_vouchers v ON v.creditop_x_payment_register_id = r.id AND v.created_at <= '%s'
		WHERE r.status_id = 1 AND r.payment_type_id IN (2, 3, 4, 9) AND r.created_at >= '%s' AND r.created_at < '%s'`, sqlTime(now), w, sqlTime(now.Add(-30*time.Minute))),
		func(r map[string]any) {
			out.Vouchers.Payments, out.Vouchers.PaymentsMissed = num(r["n"]), num(r["missed"])
		}); err != nil {
		return out, n, err
	}

	// 8. el subsidio de intereses del mes (pagos tipo 11) y cuántos programas hay
	if err := read(fmt.Sprintf(`SELECT COUNT(*) AS n, COALESCE(SUM(paid_amount), 0) AS m, (SELECT COUNT(*) FROM creditop_x_credit_benefit_programs) AS programs
		FROM creditop_x_payments WHERE payment_type_id = 11 AND created_at >= '%s' AND created_at <= '%s'`, sqlTime(first), sqlTime(now)),
		func(r map[string]any) {
			out.Subsidy = Subsidy{Amount: toFloat(r["m"]), Count: num(r["n"]), Programs: num(r["programs"])}
		}); err != nil {
		return out, n, err
	}
	sort.Slice(out.Months, func(i, j int) bool { return out.Months[i].Day < out.Months[j].Day })
	return out, n, nil
}
