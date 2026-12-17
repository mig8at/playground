package main

// LAS FUENTES: qué se le pregunta a la base, cada cuánto, y cómo entra a la memoria. Todo por Redash (prod, SÓLO
// LECTURA: cada consulta pasa por `ValidateReadOnly`), con el mismo conector de `bin/pg sql`.
//
// ⚠ La base guarda la hora en Bogotá aunque MySQL corre en UTC (F-183): `NOW()` pelado corre la ventana 5 horas. Por
// eso las horas van como texto armado acá, en Bogotá, y no con `NOW()`.

import (
	"encoding/json"
	"fmt"
	"net/http"
	"sort"
	"sync"
	"time"

	connsql "creditop/my-tools/connectors/sql"
)

// Source es una consulta que se repite.
type Source struct {
	ID    string        `json:"id"`
	Title string        `json:"title"`
	Every time.Duration `json:"-"`
	run   func(a *app, now time.Time) (int, error)

	mu      sync.Mutex
	LastRun time.Time `json:"lastRun"`
	TookMs  int64     `json:"tookMs"`
	Rows    int       `json:"rows"`
	Err     string    `json:"error,omitempty"`
	Next    time.Time `json:"next"`
	fails   int       // errores seguidos: alargan la espera del reintento (`retryWait`)
}

// SourceView es lo que se muestra de una fuente (sin el candado).
type SourceView struct {
	ID      string    `json:"id"`
	Title   string    `json:"title"`
	Every   string    `json:"every"`
	LastRun time.Time `json:"lastRun"`
	TookMs  int64     `json:"tookMs"`
	Rows    int       `json:"rows"`
	Err     string    `json:"error,omitempty"`
	Next    time.Time `json:"next"`
}

func (s *Source) view() SourceView {
	s.mu.Lock()
	defer s.mu.Unlock()
	return SourceView{ID: s.ID, Title: s.Title, Every: human(s.Every), LastRun: s.LastRun, TookMs: s.TookMs, Rows: s.Rows, Err: s.Err, Next: s.Next}
}

// El orden importa al arrancar: primero los nombres y quién ya vendió, para que la primera carga de solicitudes no
// anuncie como «primera venta» la de una entidad que vende hace años.
func sources() []*Source {
	return []*Source{
		{ID: "names", Title: "Nombres de entidades y comercios", Every: time.Hour, run: loadNames},
		{ID: "baseline", Title: "Quién ya había vendido", Every: 6 * time.Hour, run: loadBaseline},
		{ID: "month", Title: "Lo del mes", Every: 10 * time.Minute, run: loadMonth},
		{ID: "requests", Title: "Solicitudes y ventas", Every: time.Minute, run: loadRequests},
		{ID: "tops", Title: "Tops del año", Every: 10 * time.Minute, run: loadTops},
		{ID: "history", Title: "La historia, mes a mes", Every: 6 * time.Hour, run: loadHistory},
		{ID: "pace", Title: "El ritmo de los últimos 95 días", Every: time.Hour, run: loadPace},
		{ID: "record-curve", Title: "El récord a cada minuto del día, de toda la historia", Every: 6 * time.Hour, run: loadRecordCurve},
		{ID: "attention", Title: "Lo que pide mirar (sin uso, sin venta, que frenan, el trimestre)", Every: 10 * time.Minute, run: loadAttention},
		{ID: "portfolio", Title: "La cartera CreditopX (mora, recaudo, la noche, vouchers)", Every: 10 * time.Minute, run: loadPortfolio},
		{ID: "firsts", Title: "La primera venta de cada entidad y comercio", Every: time.Hour, run: loadFirsts},
		{ID: "markers", Title: "Los hitos de la línea de tiempo (primeras compras en la app y por e-commerce)", Every: time.Hour, run: loadMarkers},
		{ID: "milestones", Title: "Los topes: del total de ventas, de cada comercio, de la app y de créditos pagados", Every: 10 * time.Minute, run: loadMilestones},
		{ID: "reach", Title: "Los hitos del crecimiento: clientes, plata colocada, comercios, ciudades, mes récord en plata", Every: 30 * time.Minute, run: loadReachSource},
		{ID: "activity-history", Title: "Las montañitas de la barra: solicitudes y ventas de cada hora desde el origen (en disco)", Every: time.Hour, run: loadActivityHistory},
		{ID: "centrals", Title: "Las consultas a las centrales de riesgo, hoy y en el mes", Every: 5 * time.Minute, run: loadCentrals},
		{ID: "preapproved", Title: "Los preaprobados de CreditopX de hoy (personas evaluadas, con perfil y que compraron)", Every: 5 * time.Minute, run: loadPreapproved},
		{ID: "preapproved-times", Title: "La hora de cada preaprobación de CreditopX de hoy (para El estanque)", Every: time.Minute, run: loadPreapprovedTimes},
		{ID: "app-sales", Title: "Las compras desde la app", Every: 10 * time.Minute, run: loadAppSales},
		{ID: "lives", Title: "Comercios y entidades en el tiempo (la carrera, mes a mes)", Every: 6 * time.Hour, run: loadLives},
	}
}

func sqlTime(t time.Time) string { return t.Format("2006-01-02 15:04:05") }

func (a *app) rows(q string) ([]connsql.Row, error) {
	if err := connsql.ValidateReadOnly(q); err != nil {
		return nil, err
	}
	src, err := a.source()
	if err != nil {
		return nil, err
	}
	return src.Rows(q)
}

func loadNames(a *app, _ time.Time) (int, error) {
	read := func(q string) (map[int64]string, error) {
		rows, err := a.rows(q)
		if err != nil {
			return nil, err
		}
		out := map[int64]string{}
		for _, r := range rows {
			if name, _ := r["name"].(string); name != "" {
				out[toInt(r["id"])] = name
			}
		}
		return out, nil
	}
	lenders, err := read("SELECT id, name FROM lenders")
	if err != nil {
		return 0, err
	}
	allieds, err := read("SELECT id, name FROM allieds")
	if err != nil {
		return 0, err
	}
	cities, err := read("SELECT b.id, c.name FROM allied_branches b JOIN country_cities c ON c.id = b.country_city_id")
	if err != nil {
		return 0, err
	}
	industries, err := read("SELECT a.id, i.name FROM allieds a JOIN allied_industries i ON i.id = a.allied_industry_id WHERE a.name NOT LIKE '%prueba%' AND a.name NOT LIKE '%test%'")
	if err != nil {
		return 0, err
	}
	a.mem.setNames(lenders, allieds)
	a.mem.setCities(cities)
	a.mem.setIndustries(industries)
	// el riel de cada entidad (knowledge: lender-response-types): 2 y 3 son CreditopX, 4 originación delegada, el resto terceros
	kinds, err := read("SELECT id, CASE WHEN response_type IN (2, 3) THEN 'CreditopX' WHEN response_type = 4 THEN 'Delegada' ELSE 'Entidades' END AS name FROM lenders")
	if err != nil {
		return 0, err
	}
	a.mem.setLenderKinds(kinds)
	return len(lenders) + len(allieds) + len(cities), nil
}

// loadBaseline: las entidades y comercios con alguna venta ANTES de la ventana. Lo que vende por primera vez dentro de
// la ventana lo descubre la memoria al verlo.
func loadBaseline(a *app, _ time.Time) (int, error) {
	ws := sqlTime(a.mem.info().WindowStart)
	ids := func(col string) ([]int64, error) {
		rows, err := a.rows(fmt.Sprintf("SELECT DISTINCT %s AS id FROM user_requests WHERE disbursed_at IS NOT NULL AND disbursed_at < '%s' AND %s IS NOT NULL", col, ws, col))
		if err != nil {
			return nil, err
		}
		out := make([]int64, 0, len(rows))
		for _, r := range rows {
			out = append(out, toInt(r["id"]))
		}
		return out, nil
	}
	lenders, err := ids("lender_id")
	if err != nil {
		return 0, err
	}
	allieds, err := ids("allied_id")
	if err != nil {
		return 0, err
	}
	a.mem.markSold(lenders, allieds)
	return len(lenders) + len(allieds), nil
}

func loadMonth(a *app, now time.Time) (int, error) {
	m, err := computeMonth(a, now)
	if err != nil || m == nil {
		return 0, err
	}
	a.mem.setMonth(*m)
	return 1, nil
}

// computeMonth: las solicitudes, las ventas y el monto del mes de `at`, hasta `at` (también un momento del pasado).
func computeMonth(a *app, at time.Time) (*MonthCount, error) {
	at = at.In(a.zone)
	first := time.Date(at.Year(), at.Month(), 1, 0, 0, 0, 0, a.zone)
	rows, err := a.rows(fmt.Sprintf("SELECT SUM(created_at >= '%[1]s' AND created_at <= '%[2]s') AS requests, SUM(disbursed_at >= '%[1]s' AND disbursed_at <= '%[2]s') AS sales, SUM(CASE WHEN disbursed_at >= '%[1]s' AND disbursed_at <= '%[2]s' THEN COALESCE(final_amount, amount, purchase_amount) ELSE 0 END) AS amount FROM user_requests WHERE created_at >= '%[1]s' OR disbursed_at >= '%[1]s'", sqlTime(first), sqlTime(at)))
	if err != nil || len(rows) == 0 {
		return nil, err
	}
	return &MonthCount{Requests: int(toFloat(rows[0]["requests"])), Sales: int(toFloat(rows[0]["sales"])), Amount: toFloat(rows[0]["amount"]), At: at}, nil
}

// loadRequests: lo nuevo desde la última hora vista, con 3 minutos de solape (una transacción que confirmó tarde
// trae una hora anterior a la última que vimos). La primera vez, toda la ventana.
func loadRequests(a *app, now time.Time) (int, error) {
	info := a.mem.info()
	from := info.WindowStart
	if !info.Watermark.IsZero() {
		from = info.Watermark.Add(-3 * time.Minute)
	}
	q := fmt.Sprintf("SELECT id, created_at, disbursed_at, user_request_status_id AS status, lender_id, allied_id, allied_branch_id, COALESCE(final_amount, amount, purchase_amount) AS amount FROM user_requests WHERE created_at >= '%[1]s' OR disbursed_at >= '%[1]s'", sqlTime(from))
	rows, err := a.rows(q)
	if err != nil {
		return 0, err
	}
	batch := make([]Request, 0, len(rows))
	for _, r := range rows {
		created, ok := parseTime(r["created_at"], a.zone)
		if !ok {
			continue
		}
		req := Request{ID: toInt(r["id"]), CreatedAt: created, Status: int(toInt(r["status"])), LenderID: toInt(r["lender_id"]), AlliedID: toInt(r["allied_id"]), BranchID: toInt(r["allied_branch_id"]), Amount: toFloat(r["amount"])}
		if d, ok := parseTime(r["disbursed_at"], a.zone); ok {
			req.DisbursedAt = &d
		}
		batch = append(batch, req)
	}
	sort.Slice(batch, func(i, j int) bool { return batch[i].CreatedAt.Before(batch[j].CreatedAt) })
	events := a.mem.ingest(batch, now)
	a.publish(events)
	return len(rows), nil
}

// human: «1 min», «10 min», «1 h».
func human(d time.Duration) string {
	switch {
	case d >= time.Hour && d%time.Hour == 0:
		return fmt.Sprintf("%d h", d/time.Hour)
	case d >= time.Minute:
		return fmt.Sprintf("%d min", d/time.Minute)
	}
	return d.String()
}

// loadTops: las ventas del año por entidad y por comercio (las 5 primeras de cada una).
func loadTops(a *app, now time.Time) (int, error) {
	lenders, merchants, err := computeTops(a, now)
	if err != nil {
		return 0, err
	}
	a.mem.setBoard(func(b *Board) { b.Year, b.TopLenders, b.TopMerchants, b.At = now.Year(), lenders, merchants, now })
	return len(lenders) + len(merchants), nil
}

// computeTops: los cinco que más venden en el año, hasta `now` (también un momento del pasado).
func computeTops(a *app, now time.Time) ([]Count, []Count, error) {
	now = now.In(a.zone)
	at := sqlTime(now)
	from := sqlTime(time.Date(now.Year(), 1, 1, 0, 0, 0, 0, a.zone))
	read := func(q string) ([]Count, error) {
		rows, err := a.rows(q)
		if err != nil {
			return nil, err
		}
		out := make([]Count, 0, len(rows))
		for _, r := range rows {
			name, _ := r["name"].(string)
			out = append(out, Count{Name: name, N: int(toInt(r["n"]))})
		}
		return out, nil
	}
	lenders, err := read(fmt.Sprintf("SELECT COALESCE(l.name, CONCAT('entidad ', ur.lender_id)) AS name, COUNT(*) AS n FROM user_requests ur LEFT JOIN lenders l ON l.id = ur.lender_id WHERE ur.disbursed_at >= '%s' AND ur.disbursed_at <= '%s' GROUP BY name ORDER BY n DESC LIMIT 5", from, at))
	if err != nil {
		return nil, nil, err
	}
	merchants, err := read(fmt.Sprintf("SELECT a.name AS name, COUNT(*) AS n FROM user_requests ur JOIN allieds a ON a.id = ur.allied_id WHERE ur.disbursed_at >= '%s' AND ur.disbursed_at <= '%s' GROUP BY a.name ORDER BY n DESC LIMIT 5", from, at))
	if err != nil {
		return nil, nil, err
	}
	return lenders, merchants, nil
}

// loadHistory: las solicitudes y las ventas de cada mes, desde el primero. Lee la tabla entera (~2 s): por eso va
// cada 6 horas.
func loadHistory(a *app, now time.Time) (int, error) {
	months, err := computeHistory(a, now)
	if err != nil {
		return 0, err
	}
	a.mem.setBoard(func(b *Board) { b.Months = months })
	return len(months), nil
}

// computeHistory: las solicitudes y ventas de cada mes, desde el primero hasta `at`.
func computeHistory(a *app, at time.Time) ([]MonthRow, error) {
	count := func(col string) (map[string]int, error) {
		rows, err := a.rows(fmt.Sprintf("SELECT DATE_FORMAT(%[1]s, '%%Y-%%m') AS month, COUNT(*) AS n FROM user_requests WHERE %[1]s IS NOT NULL AND %[1]s <= '%[2]s' GROUP BY month", col, sqlTime(at.In(a.zone))))
		if err != nil {
			return nil, err
		}
		out := map[string]int{}
		for _, r := range rows {
			if m, _ := r["month"].(string); m != "" {
				out[m] = int(toInt(r["n"]))
			}
		}
		return out, nil
	}
	reqs, err := count("created_at")
	if err != nil {
		return nil, err
	}
	sales, err := count("disbursed_at")
	if err != nil {
		return nil, err
	}
	keys := map[string]bool{}
	for k := range reqs {
		keys[k] = true
	}
	for k := range sales {
		keys[k] = true
	}
	months := make([]MonthRow, 0, len(keys))
	for k := range keys {
		months = append(months, MonthRow{Month: k, Requests: reqs[k], Sales: sales[k]})
	}
	sort.Slice(months, func(i, j int) bool { return months[i].Month < months[j].Month })
	return months, nil
}

// historyAt: la historia mes a mes tal como estaba en `at`. Los meses cerrados no cambian, así que no se relee la
// tabla entera (~2 s): se toman los de la memoria hasta el mes de `at` y sólo ese mes se cuenta de nuevo, hasta `at`.
func historyAt(a *app, months []MonthRow, at time.Time) ([]MonthRow, error) {
	if len(months) == 0 { // la historia todavía no cargó (recién arrancó el servidor): se cuenta entera
		return computeHistory(a, at)
	}
	at = at.In(a.zone)
	start := time.Date(at.Year(), at.Month(), 1, 0, 0, 0, 0, a.zone)
	rows, err := a.rows(fmt.Sprintf(`SELECT SUM(created_at >= '%[1]s' AND created_at <= '%[2]s') AS r, SUM(disbursed_at >= '%[1]s' AND disbursed_at <= '%[2]s') AS s
		FROM user_requests WHERE created_at >= '%[1]s' OR disbursed_at >= '%[1]s'`, sqlTime(start), sqlTime(at)))
	if err != nil {
		return nil, err
	}
	cur := MonthRow{Month: start.Format("2006-01")}
	for _, r := range rows {
		cur.Requests, cur.Sales = int(toFloat(r["r"])), int(toFloat(r["s"]))
	}
	out := []MonthRow{}
	for _, m := range months {
		if m.Month < cur.Month {
			out = append(out, m)
		}
	}
	return append(out, cur), nil
}

// Weather: el tiempo en Bogotá, para el panel de la hora. Sale de Open-Meteo (gratis, sin llave): sólo se le manda la
// ubicación de Bogotá, nada de Creditop.
type Weather struct {
	Temp float64   `json:"temp"`
	Code int       `json:"code"`
	Text string    `json:"text"`
	At   time.Time `json:"at"`
}

const weatherURL = "https://api.open-meteo.com/v1/forecast?latitude=4.711&longitude=-74.0721&current=temperature_2m,weather_code&timezone=America%2FBogota"

// loadWeather ya no es una fuente (el clima viene de fuera de la base: «Hora y clima» quedó pendiente, 2026-11-27);
// se deja para cuando se retome.
func loadWeather(a *app, now time.Time) (int, error) {
	res, err := (&http.Client{Timeout: 10 * time.Second}).Get(weatherURL)
	if err != nil {
		return 0, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return 0, fmt.Errorf("Open-Meteo contestó %s", res.Status)
	}
	var body struct {
		Current struct {
			Temp float64 `json:"temperature_2m"`
			Code int     `json:"weather_code"`
		} `json:"current"`
	}
	if err := json.NewDecoder(res.Body).Decode(&body); err != nil {
		return 0, err
	}
	w := &Weather{Temp: body.Current.Temp, Code: body.Current.Code, Text: weatherText(body.Current.Code), At: now}
	a.mem.setBoard(func(b *Board) { b.Weather = w })
	return 1, nil
}

// weatherText: el código WMO en dos palabras, para el tablero.
func weatherText(code int) string {
	switch {
	case code == 0:
		return "DESPEJADO"
	case code <= 2:
		return "POCO NUBLADO"
	case code == 3:
		return "NUBLADO"
	case code == 45 || code == 48:
		return "NIEBLA"
	case code >= 51 && code <= 57:
		return "LLOVIZNA"
	case code >= 61 && code <= 67:
		return "LLUVIA"
	case code >= 80 && code <= 82:
		return "CHUBASCOS"
	case code >= 95:
		return "TORMENTA"
	}
	return "NUBLADO"
}

// loadPace: las ventas y las solicitudes de cada uno de los últimos `paceDays` días (sin hoy), de 15 en 15 minutos, también
// por entidad y comercio. Con eso se arma «lo normal» (normal.go): el mismo día de la semana en el mes en curso y el
// anterior. ~3 consultas, unos segundos.
// paceDays: el mes en curso y el anterior son hasta 62 días; la línea de tiempo vuelve un mes atrás (31) en la memoria.
const paceDays = 95

func loadPace(a *app, now time.Time) (int, error) {
	today := startOfDay(now.In(a.zone))
	pace, err := computePace(a, today, paceDays)
	if err != nil {
		return 0, err
	}
	pd, err := computePaceDetail(a, today, paceDays)
	if err != nil {
		return 0, err
	}
	a.mem.setBoard(func(b *Board) { b.Pace, b.PaceDetail = pace, pd })
	return len(pace), nil
}

// computePace: las ventas de cada uno de los `days` días antes de `today` (sin ese día), de 15 en 15 minutos.
func computePace(a *app, today time.Time, days int) (map[string][]int, error) {
	rows, err := a.rows(fmt.Sprintf("SELECT DATE(disbursed_at) AS d, FLOOR((HOUR(disbursed_at) * 60 + MINUTE(disbursed_at)) / 15) AS s, COUNT(*) AS n FROM user_requests WHERE disbursed_at >= '%s' AND disbursed_at < '%s' GROUP BY d, s", sqlTime(today.AddDate(0, 0, -days)), sqlTime(today)))
	if err != nil {
		return nil, err
	}
	pace := map[string][]int{}
	for _, r := range rows {
		d, _ := r["d"].(string)
		if len(d) < 10 {
			continue
		}
		d = d[:10]
		if pace[d] == nil {
			pace[d] = make([]int, 96)
		}
		if s := int(toInt(r["s"])); s >= 0 && s < 96 {
			pace[d][s] += int(toInt(r["n"]))
		}
	}
	return pace, nil
}
