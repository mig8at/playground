package main

// LAS FUENTES DEL GRUPO 2 DE PANELES (2026-11-27): lo que la memoria de 8 días no alcanza a contestar.
//
//   - «Atención» (cada 10 min): comercios y entidades sin uso, solicitudes sin venta, aprobadas sin desembolsar,
//     comercios que frenan, los que suben y bajan en el trimestre y la primera venta de cada plataforma de e-commerce.
//   - «Comercios y entidades en el tiempo» (cada 6 h): la carrera del año (ventas acumuladas por semana) y la vida mes a
//     mes de un comercio o una entidad.
//
// Todas son ventanas que se corren con el reloj («los últimos 30 días»), medidas al momento de leerlas: no viajan en la
// línea de tiempo. Los comercios de prueba (nombre con «prueba» o «test») no cuentan.

import (
	"fmt"
	"sort"
	"time"
)

const notTestMerchant = "NOT (a.name REGEXP 'prueba|test')"

// Attention: lo que pide mirar, con sus filas ya elegidas.
type Attention struct {
	IdleMerchants IdleMerchants `json:"idleMerchants"`
	IdleLenders   IdleLenders   `json:"idleLenders"`
	LowConversion []Conversion  `json:"lowConversion"`
	Approved      Approved      `json:"approved"`
	Slowing       []Slowing     `json:"slowing"`
	Quarter       Quarter       `json:"quarter"`
	Ecommerce     *EcomFirst    `json:"ecommerce,omitempty"`
	At            time.Time     `json:"at"`
}

// IdleMerchants: de los comercios activos que alguna vez usaron CreditOp, cuántos no tienen solicitudes en 30 días y
// cuántos de esos sí tenían en los 30 anteriores (los que dejaron de usar).
type IdleMerchants struct {
	Idle  int `json:"idle"`
	Total int `json:"total"`
	Lost  int `json:"lost"`
}

// IdleLenders: de las entidades activas asignadas a comercios activos, cuántas no tuvieron solicitudes en 30 días, y
// las que están en más comercios con casi nada de uso.
type IdleLenders struct {
	Idle  int         `json:"idle"`
	Total int         `json:"total"`
	Rows  []LenderUse `json:"rows"`
}

type LenderUse struct {
	Name      string `json:"name"`
	Merchants int    `json:"merchants"`
	Requests  int    `json:"requests"`
}

// Conversion: una entidad con muchas solicitudes y pocas ventas en 30 días, y lo mismo en los 30 anteriores.
type Conversion struct {
	Name         string `json:"name"`
	Requests     int    `json:"requests"`
	Sales        int    `json:"sales"`
	PrevRequests int    `json:"prevRequests"`
	PrevSales    int    `json:"prevSales"`
}

// Approved: créditos aprobados que no se desembolsaron (estado 20), de solicitudes de los últimos 30 días.
type Approved struct {
	Count  int     `json:"count"`
	Amount float64 `json:"amount"`
	Rows   []Count `json:"rows"`
}

// Slowing: un comercio que esta semana vende menos que su promedio semanal de las 4 anteriores.
type Slowing struct {
	Name string  `json:"name"`
	Week int     `json:"week"`
	Avg  float64 `json:"avg"`
}

// Quarter: los comercios que más suben y bajan en el trimestre, contra el mismo tramo del trimestre anterior.
type Quarter struct {
	Label string  `json:"label"`
	Up    []QMove `json:"up"`
	Down  []QMove `json:"down"`
}

type QMove struct {
	Name string `json:"name"`
	Cur  int    `json:"cur"`
	Prev int    `json:"prev"`
}

// EcomFirst: el comercio que vendió por primera vez por una plataforma de e-commerce (VTEX, WooCommerce…), el más reciente.
type EcomFirst struct {
	Platform string    `json:"platform"`
	Merchant string    `json:"merchant"`
	At       time.Time `json:"at"`
}

// Race: las ventas acumuladas de cada semana del año de los comercios que más venden.
type Race struct {
	Year  int       `json:"year"`
	Weeks int       `json:"weeks"`
	Rows  []RaceRow `json:"rows"`
}

type RaceRow struct {
	Name string `json:"name"`
	Cum  []int  `json:"cum"`
}

// Life: las ventas de un comercio o una entidad mes a mes, desde su primer mes con ventas hasta el de ahora.
type Life struct {
	Name   string   `json:"name"`
	Kind   string   `json:"kind"` // merchant · lender
	Why    string   `json:"why"`  // por qué se eligió: top · drop
	Months []string `json:"months"`
	Sales  []int    `json:"sales"`
}

func loadAttention(a *app, now time.Time) (int, error) {
	out, n, err := computeAttention(a, now)
	if err != nil {
		return n, err
	}
	a.mem.setBoard(func(b *Board) { b.Attention = &out })
	return n, nil
}

// computeAttention arma lo que pide mirar tal como estaba en `now` (también un momento del pasado, para la línea de
// tiempo): cada ventana se corta en ese momento. Lo que la base sólo guarda como está hoy queda como está hoy: qué
// comercios y entidades están activos y asignados, y el estado de una solicitud (las aprobadas sin desembolsar).
func computeAttention(a *app, now time.Time) (Attention, int, error) {
	now = now.In(a.zone)
	d30, d60, at := sqlTime(now.AddDate(0, 0, -30)), sqlTime(now.AddDate(0, 0, -60)), sqlTime(now)
	out := Attention{At: now}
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
	str := func(v any) string { s, _ := v.(string); return s }
	num := func(v any) int { return int(toFloat(v)) }

	// comercios sin uso
	if err := read(fmt.Sprintf(`SELECT COUNT(*) AS total, SUM(c30 = 0) AS idle, SUM(c30 = 0 AND c60 > 0) AS lost FROM (
		SELECT a.id, SUM(u.created_at >= '%[1]s') AS c30, SUM(u.created_at >= '%[2]s' AND u.created_at < '%[1]s') AS c60
		FROM allieds a JOIN user_requests u ON u.allied_id = a.id AND u.created_at <= '%[4]s' WHERE a.status = 1 AND %[3]s GROUP BY a.id) x`, d30, d60, notTestMerchant, at),
		func(r map[string]any) {
			out.IdleMerchants = IdleMerchants{Idle: num(r["idle"]), Total: num(r["total"]), Lost: num(r["lost"])}
		}); err != nil {
		return out, n, err
	}
	// entidades sin uso
	if err := read(fmt.Sprintf(`SELECT l.name, COUNT(DISTINCT lba.allied_id) AS merchants,
		(SELECT COUNT(*) FROM user_requests u WHERE u.lender_id = l.id AND u.created_at >= '%[1]s' AND u.created_at <= '%[3]s') AS reqs
		FROM lenders l JOIN lenders_by_allieds lba ON lba.lender_id = l.id AND lba.status = 1
		JOIN allieds a ON a.id = lba.allied_id AND a.status = 1 AND %[2]s WHERE l.status = 1 GROUP BY l.id`, d30, notTestMerchant, at),
		func(r map[string]any) {
			u := LenderUse{Name: str(r["name"]), Merchants: num(r["merchants"]), Requests: num(r["reqs"])}
			out.IdleLenders.Total++
			if u.Requests == 0 {
				out.IdleLenders.Idle++
			}
			if u.Requests <= 2 {
				out.IdleLenders.Rows = append(out.IdleLenders.Rows, u)
			}
		}); err != nil {
		return out, n, err
	}
	sort.Slice(out.IdleLenders.Rows, func(i, j int) bool {
		x, y := out.IdleLenders.Rows[i], out.IdleLenders.Rows[j]
		if x.Merchants != y.Merchants {
			return x.Merchants > y.Merchants
		}
		return x.Name < y.Name
	})
	out.IdleLenders.Rows = head(out.IdleLenders.Rows, 3)
	// solicitudes sin venta: entidades con 100 o más solicitudes en 30 días, de la peor conversión a la mejor
	if err := read(fmt.Sprintf(`SELECT l.name, SUM(u.created_at >= '%[1]s') AS r, SUM(u.created_at >= '%[1]s' AND u.disbursed_at <= '%[3]s') AS s,
		SUM(u.created_at < '%[1]s') AS rp, SUM(u.created_at < '%[1]s' AND u.disbursed_at <= '%[3]s') AS sp
		FROM user_requests u JOIN lenders l ON l.id = u.lender_id WHERE u.created_at >= '%[2]s' AND u.created_at <= '%[3]s'
		GROUP BY u.lender_id HAVING r >= 100 ORDER BY s / r ASC LIMIT 3`, d30, d60, at),
		func(r map[string]any) {
			out.LowConversion = append(out.LowConversion, Conversion{Name: str(r["name"]), Requests: num(r["r"]), Sales: num(r["s"]), PrevRequests: num(r["rp"]), PrevSales: num(r["sp"])})
		}); err != nil {
		return out, n, err
	}
	// aprobadas sin desembolsar
	if err := read(fmt.Sprintf(`SELECT COALESCE(l.name, 'sin entidad') AS name, COUNT(*) AS n, SUM(COALESCE(u.amount, u.purchase_amount)) AS m
		FROM user_requests u LEFT JOIN lenders l ON l.id = u.lender_id WHERE u.user_request_status_id = 20 AND u.created_at >= '%s' AND u.created_at <= '%s'
		GROUP BY u.lender_id ORDER BY n DESC`, d30, at),
		func(r map[string]any) {
			out.Approved.Count += num(r["n"])
			out.Approved.Amount += toFloat(r["m"])
			out.Approved.Rows = append(out.Approved.Rows, Count{Name: str(r["name"]), N: num(r["n"])})
		}); err != nil {
		return out, n, err
	}
	out.Approved.Rows = head(out.Approved.Rows, 3)
	// comercios que frenan: la última semana contra el promedio de las 4 anteriores, con 8 o más ventas por semana
	if err := read(fmt.Sprintf(`SELECT a.name, SUM(u.disbursed_at >= '%[1]s') AS w, SUM(u.disbursed_at < '%[1]s') / 4 AS avg
		FROM user_requests u JOIN allieds a ON a.id = u.allied_id WHERE u.disbursed_at >= '%[2]s' AND u.disbursed_at <= '%[3]s' AND %[4]s
		GROUP BY u.allied_id HAVING avg >= 8 AND w < avg ORDER BY w / avg ASC LIMIT 3`, sqlTime(now.AddDate(0, 0, -7)), sqlTime(now.AddDate(0, 0, -35)), sqlTime(now), notTestMerchant),
		func(r map[string]any) {
			out.Slowing = append(out.Slowing, Slowing{Name: str(r["name"]), Week: num(r["w"]), Avg: toFloat(r["avg"])})
		}); err != nil {
		return out, n, err
	}
	// el trimestre contra el mismo tramo del anterior
	qStart := time.Date(now.Year(), time.Month((int(now.Month())-1)/3*3+1), 1, 0, 0, 0, 0, a.zone)
	pStart := qStart.AddDate(0, -3, 0)
	pEnd := pStart.Add(now.Sub(qStart))
	out.Quarter.Label = fmt.Sprintf("Q%d", (int(now.Month())-1)/3+1)
	var moves []QMove
	if err := read(fmt.Sprintf(`SELECT a.name, SUM(u.disbursed_at >= '%[1]s') AS cur, SUM(u.disbursed_at < '%[2]s') AS prev
		FROM user_requests u JOIN allieds a ON a.id = u.allied_id WHERE u.disbursed_at >= '%[3]s' AND (u.disbursed_at < '%[2]s' OR u.disbursed_at >= '%[1]s') AND u.disbursed_at <= '%[5]s' AND %[4]s
		GROUP BY u.allied_id HAVING prev >= 10 AND cur + prev >= 30`, sqlTime(qStart), sqlTime(pEnd), sqlTime(pStart), notTestMerchant, at),
		func(r map[string]any) {
			moves = append(moves, QMove{Name: str(r["name"]), Cur: num(r["cur"]), Prev: num(r["prev"])})
		}); err != nil {
		return out, n, err
	}
	pct := func(m QMove) float64 { return float64(m.Cur-m.Prev) / float64(m.Prev) }
	sort.Slice(moves, func(i, j int) bool { return pct(moves[i]) > pct(moves[j]) })
	for _, m := range moves {
		if m.Cur > m.Prev && len(out.Quarter.Up) < 3 {
			out.Quarter.Up = append(out.Quarter.Up, m)
		}
	}
	for i := len(moves) - 1; i >= 0; i-- {
		if m := moves[i]; m.Cur < m.Prev && len(out.Quarter.Down) < 3 {
			out.Quarter.Down = append(out.Quarter.Down, m)
		}
	}
	// la primera venta por e-commerce: de cada comercio en cada plataforma (WooCommerce, VTEX, Shopify…), la más reciente.
	// Sin «Desarrollo propio» (integraciones a la medida, como el QR de Corbeta) ni la tienda VTEX de pruebas de Creditop.
	if err := read(fmt.Sprintf(`SELECT e.name AS platform, a.name AS merchant, MIN(u.disbursed_at) AS first
		FROM ecommerce_requests r JOIN user_requests u ON u.id = r.user_request_id JOIN allieds a ON a.id = r.allied_id
		JOIN ecommerces e ON e.id = r.ecommerce_id WHERE u.disbursed_at <= '%s' AND e.name <> 'Desarrollo propio' AND a.name <> 'Creditop' AND %s
		GROUP BY r.allied_id, r.ecommerce_id ORDER BY first DESC LIMIT 1`, at, notTestMerchant),
		func(r map[string]any) {
			if t, ok := parseTime(r["first"], a.zone); ok {
				out.Ecommerce = &EcomFirst{Platform: str(r["platform"]), Merchant: str(r["merchant"]), At: t}
			}
		}); err != nil {
		return out, n, err
	}
	return out, n, nil
}

func loadLives(a *app, now time.Time) (int, error) {
	race, lives, n, err := computeLives(a, now)
	if err != nil {
		return n, err
	}
	a.mem.setBoard(func(b *Board) { b.Race, b.Lives = &race, lives })
	return n, nil
}

// computeLives arma la carrera y las vidas mes a mes hasta `now` (también un momento del pasado: cada consulta se corta ahí).
func computeLives(a *app, now time.Time) (Race, []Life, int, error) {
	now = now.In(a.zone)
	year := now.Year()
	n := 0
	// la carrera: ventas por comercio y semana del año
	rows, err := a.rows(fmt.Sprintf(`SELECT a.name, FLOOR(DATEDIFF(u.disbursed_at, '%d-01-01') / 7) AS wk, COUNT(*) AS n
		FROM user_requests u JOIN allieds a ON a.id = u.allied_id WHERE u.disbursed_at >= '%d-01-01' AND u.disbursed_at <= '%s' AND %s
		GROUP BY u.allied_id, wk`, year, year, sqlTime(now), notTestMerchant))
	if err != nil {
		return Race{}, nil, 0, err
	}
	n += len(rows)
	weeks := int(now.Sub(time.Date(year, 1, 1, 0, 0, 0, 0, a.zone)).Hours()/24)/7 + 1
	perWeek := map[string][]int{}
	for _, r := range rows {
		name, _ := r["name"].(string)
		wk := int(toFloat(r["wk"]))
		if wk < 0 || wk >= weeks {
			continue
		}
		if perWeek[name] == nil {
			perWeek[name] = make([]int, weeks)
		}
		perWeek[name][wk] += int(toFloat(r["n"]))
	}
	race := Race{Year: year, Weeks: weeks}
	for name, w := range perWeek {
		cum := make([]int, weeks)
		acc := 0
		for i, v := range w {
			acc += v
			cum[i] = acc
		}
		race.Rows = append(race.Rows, RaceRow{Name: name, Cum: cum})
	}
	sort.Slice(race.Rows, func(i, j int) bool { return race.Rows[i].Cum[weeks-1] > race.Rows[j].Cum[weeks-1] })
	race.Rows = head(race.Rows, 7)

	// la vida mes a mes: de comercios y de entidades
	monthly := func(col, join string) (map[string]map[string]int, error) {
		rows, err := a.rows(fmt.Sprintf(`SELECT x.name, DATE_FORMAT(u.disbursed_at, '%%Y-%%m') AS m, COUNT(*) AS n FROM user_requests u %s
			WHERE u.disbursed_at IS NOT NULL AND u.disbursed_at <= '%s' GROUP BY u.%s, m`, join, sqlTime(now), col))
		if err != nil {
			return nil, err
		}
		n += len(rows)
		out := map[string]map[string]int{}
		for _, r := range rows {
			name, _ := r["name"].(string)
			m, _ := r["m"].(string)
			if out[name] == nil {
				out[name] = map[string]int{}
			}
			out[name][m] = int(toFloat(r["n"]))
		}
		return out, nil
	}
	merchants, err := monthly("allied_id", "JOIN allieds x ON x.id = u.allied_id AND NOT (x.name REGEXP 'prueba|test')")
	if err != nil {
		return Race{}, nil, n, err
	}
	lenders, err := monthly("lender_id", "JOIN lenders x ON x.id = u.lender_id")
	if err != nil {
		return Race{}, nil, n, err
	}
	cur := now.Format("2006-01")
	lives := []Life{}
	if l := pickLife(merchants, cur, now, "merchant", false); l != nil {
		lives = append(lives, *l)
	}
	if l := pickLife(merchants, cur, now, "merchant", true); l != nil {
		lives = append(lives, *l)
	}
	if l := pickLife(lenders, cur, now, "lender", false); l != nil {
		lives = append(lives, *l)
	}
	return race, lives, n, nil
}

// pickLife elige qué contar: el que más vendió en el año o, con `drop`, el que más cayó contra los mismos meses del año
// pasado entre los diez que más venden (los meses cerrados, para no comparar un mes a medias).
func pickLife(byName map[string]map[string]int, cur string, now time.Time, kind string, drop bool) *Life {
	year := now.Format("2006")
	ytd := func(ms map[string]int, y string) int {
		t := 0
		for m, v := range ms {
			if m[:4] == y && m[5:] < cur[5:] {
				t += v
			}
		}
		return t
	}
	type cand struct {
		name     string
		ytd, ago int
	}
	var cs []cand
	last := fmt.Sprint(now.Year() - 1)
	for name, ms := range byName {
		cs = append(cs, cand{name, ytd(ms, year) + ms[cur], ytd(ms, last)})
	}
	sort.Slice(cs, func(i, j int) bool { return cs[i].ytd > cs[j].ytd })
	if len(cs) == 0 {
		return nil
	}
	pick, why := cs[0], "top"
	if drop {
		found := false
		worst := 0.0
		for _, c := range head(cs, 10) {
			this := ytd(byName[c.name], year)
			if c.ago < 100 {
				continue
			}
			if p := float64(this-c.ago) / float64(c.ago); p < worst {
				worst, pick, found = p, c, true
			}
		}
		if !found {
			return nil
		}
		why = "drop"
	}
	ms := byName[pick.name]
	first := cur
	for m, v := range ms {
		if v > 0 && m < first {
			first = m
		}
	}
	// a lo sumo tres años, para que las barras se lean
	if lim := fmt.Sprintf("%d-01", now.Year()-2); first < lim {
		first = lim
	}
	l := &Life{Name: pick.name, Kind: kind, Why: why}
	for t, _ := time.Parse("2006-01", first); t.Format("2006-01") <= cur; t = t.AddDate(0, 1, 0) {
		m := t.Format("2006-01")
		l.Months = append(l.Months, m)
		l.Sales = append(l.Sales, ms[m])
	}
	return l
}

func head[T any](xs []T, n int) []T {
	if len(xs) > n {
		return xs[:n]
	}
	return xs
}
