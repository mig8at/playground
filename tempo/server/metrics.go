package main

// LAS MÉTRICAS: los cálculos que se muestran, hechos SÓLO con la memoria (nunca con la base). Lo que la ventana no
// alcanza (el mes) lo trae su fuente, y acá sólo se lee.

import (
	"sort"
	"time"
)

// Metrics: los números con su nombre (lo que una regla de umbral puede mirar) y los tops del día.
type Metrics struct {
	At           time.Time          `json:"at"`
	Values       map[string]float64 `json:"values"`
	TopLenders   []Count            `json:"topLenders"`
	TopMerchants []Count            `json:"topMerchants"`
	Tickers      []Ticker           `json:"tickers"`
	// Movers: los que más suben y más bajan (por diferencia de ventas, no por porcentaje: con números chicos «de 1 a 2»
	// es +100 % y no dice nada), de TODAS las entidades y comercios, no sólo de las que más venden.
	Movers map[string]Movers `json:"movers"` // lender · merchant
	// Intraday: las ventas ACUMULADAS del día en tramos de 15 minutos (96 por día). Hoy llega hasta el tramo en curso;
	// ayer, el día entero (para dibujar detrás la curva completa, como la de una acción el día anterior).
	Intraday Intraday `json:"intraday"`
	// Index: 100 = lo que solían llevar a esta hora los mismos días de la semana de las últimas 4 semanas.
	Index *DayIndex `json:"index,omitempty"`
	// MonthPartial: el momento elegido en la línea de tiempo es de otro mes, y lo del mes no se pudo llevar a ese momento.
	MonthPartial bool `json:"monthPartial,omitempty"`
	// Extra: lo de los paneles de la tanda del 2026-11-27 (extra.go)
	Extra *DayExtra `json:"extra,omitempty"`
}

// Intraday: la curva del día, hoy y ayer.
type Intraday struct {
	Step      int   `json:"step"` // minutos por tramo
	Today     []int `json:"today"`
	Yesterday []int `json:"yesterday"`
}

// DayIndex: el índice del día y su curva (un valor por tramo de 15 minutos hasta ahora; -1 donde la base era menor a 3).
type DayIndex struct {
	Value  float64   `json:"value"`
	Today  int       `json:"today"` // lo que va hoy
	Base   float64   `json:"base"`  // lo que solían llevar a esta hora
	Days   []string  `json:"days"`  // los días con que se compara
	Series []float64 `json:"series"`
	// LastWeek: lo que llevaba a esta misma hora el mismo día de la semana pasada (El marcador, Miguel, 2026-11-28:
	// «en vez de compararnos con ayer, con el mismo día de la semana pasada a la misma hora»); -1 si no hay datos.
	LastWeek    float64 `json:"lastWeek"`
	LastWeekDay string  `json:"lastWeekDay,omitempty"`
	// Curve: «lo normal» acumulado del día entero, de 15 en 15 minutos (96): la línea punteada de La curva del día
	Curve []float64 `json:"curve"`
}

// dayIndex: compara lo acumulado hoy contra el promedio acumulado de los mismos días de la semana (hasta 4). Si no hay
// ninguno con datos, usa todos los días que haya.
func dayIndex(pace map[string][]int, todayCum []int, now time.Time) *DayIndex {
	if len(pace) == 0 || len(todayCum) == 0 {
		return nil
	}
	var days []string
	for k := 1; k <= 4; k++ {
		d := now.AddDate(0, 0, -7*k).Format("2006-01-02")
		if pace[d] != nil {
			days = append(days, d)
		}
	}
	if len(days) == 0 {
		for d := range pace {
			days = append(days, d)
		}
		sort.Strings(days)
	}
	base := make([]float64, 96)
	for _, d := range days {
		acc := 0
		for s := 0; s < 96; s++ {
			acc += pace[d][s]
			base[s] += float64(acc) / float64(len(days))
		}
	}
	series := make([]float64, len(todayCum))
	for i, v := range todayCum {
		series[i] = -1
		// la curva arranca cuando «lo normal» ya pasa de 3 ventas: antes, una sola venta lo mueve 50 puntos y es ruido
		if base[i] >= 3 {
			series[i] = 100 * float64(v) / base[i]
		}
	}
	last := len(todayCum) - 1
	// a esta hora EXACTA: lo de los tramos anteriores más la parte del tramo en curso que ya pasó (sin esto, a las 9:01
	// «lo normal» contaba hasta las 9:15)
	frac := float64(now.Hour()*60+now.Minute()-last*15) / 15
	if frac < 0 || frac > 1 {
		frac = 1
	}
	upTo := func(cum []float64) float64 {
		if last == 0 {
			return cum[0] * frac
		}
		return cum[last-1] + (cum[last]-cum[last-1])*frac
	}
	baseNow := upTo(base)
	value := -1.0 // sin base todavía (de madrugada, «lo normal» es 0)
	if baseNow > 0 {
		value = 100 * float64(todayCum[last]) / baseNow
	}
	out := &DayIndex{Value: value, Today: todayCum[last], Base: baseNow, Days: days, Series: series, LastWeek: -1, Curve: base}
	lw := now.AddDate(0, 0, -7).Format("2006-01-02")
	if pace[lw] != nil {
		cum, acc := make([]float64, 96), 0
		for s := 0; s < 96; s++ {
			acc += pace[lw][s]
			cum[s] = float64(acc)
		}
		out.LastWeek, out.LastWeekDay = upTo(cum), lw
	}
	return out
}

// Movers: los cinco que más suben y los cinco que más bajan.
type Movers struct {
	Up   []Ticker `json:"up"`
	Down []Ticker `json:"down"`
}

// Ticker: las ventas de hoy de una entidad o un comercio y las que llevaba ayer a esta misma hora.
type Ticker struct {
	Kind      string `json:"kind"` // lender · merchant
	Name      string `json:"name"`
	Today     int    `json:"today"`
	Yesterday int    `json:"yesterday"`
	// Normal: lo que solía llevar a esta hora los mismos días de la semana de las 4 semanas anteriores (con `normal_weeks`)
	Normal float64 `json:"normal"`
	// Base: contra qué se comparó en Suben y bajan (lo normal o ayer)
	Base  float64 `json:"base,omitempty"`
	Hours []int   `json:"hours"` // las ventas de hoy, hora por hora (0 a 23): la mini curva de la tabla de mercado
}

// Count: un nombre y cuántas.
type Count struct {
	Name string `json:"name"`
	N    int    `json:"n"`
}

// metricNames: las que se pueden usar en una regla de umbral, con lo que dicen.
var metricNames = map[string]string{
	"requests_today":            "solicitudes de hoy",
	"sales_today":               "ventas de hoy",
	"requests_last_hour":        "solicitudes de la última hora",
	"sales_last_hour":           "ventas de la última hora",
	"requests_yesterday":        "solicitudes de ayer a esta hora",
	"sales_yesterday":           "ventas de ayer a esta hora",
	"requests_month":            "solicitudes del mes",
	"sales_month":               "ventas del mes",
	"requests_lender_today":     "solicitudes de hoy que eligieron entidad",
	"sales_amount_today":        "pesos vendidos hoy",
	"sales_amount_month":        "pesos vendidos en el mes",
	"requests_lender_yesterday": "solicitudes de ayer a esta hora que eligieron entidad",
	"sales_amount_yesterday":    "pesos vendidos ayer a esta hora",
	"sales_record_day":          "el récord de ventas en un día",
	"normal_weeks":              "cuántas semanas tiene «lo normal» (0: la memoria no las cubre)",
	"requests_normal":           "solicitudes que solían entrar a esta hora ese día de la semana",
	"requests_lender_normal":    "solicitudes con entidad que solían llevar a esta hora ese día de la semana",
	"sales_normal":              "ventas que solían llevar a esta hora ese día de la semana",
	"requests_last_week":        "solicitudes del mismo día de la semana pasada a esta hora",
	"requests_lender_last_week": "solicitudes con entidad del mismo día de la semana pasada a esta hora",
	"sales_last_week":           "ventas del mismo día de la semana pasada a esta hora",
}

func (m *Memory) metrics(now time.Time) Metrics {
	m.mu.RLock()
	pace := m.board.Pace
	m.mu.RUnlock()
	out := m.metricsOf(now)
	out.Index = dayIndex(pace, out.Intraday.Today, now.In(m.zone))
	// el récord de ventas en un día hasta ese momento (records.go), para El marcador
	m.mu.RLock()
	best := 0
	for _, r := range m.board.Records {
		if !r.At.After(now) && r.Total > best {
			best = r.Total
		}
	}
	m.mu.RUnlock()
	// sin los récords cargados todavía (recién arrancado), no hay récord que mostrar: hoy no es «el récord»
	if today := int(out.Values["sales_today"]); best > 0 && today > best {
		best = today
	}
	out.Values["sales_record_day"] = float64(best)
	out.Extra = m.extraOf(now)
	m.monthAsOf(&out, now)
	return out
}

// monthAsOf: lo del mes lo trae su fuente tal como está AHORA. Para un momento del pasado (la línea de tiempo) se le
// resta lo que entró y se vendió después de ese momento, que está en la memoria. Si el momento es de otro mes, no se
// puede: queda marcado.
func (m *Memory) monthAsOf(out *Metrics, at time.Time) {
	real := time.Now().In(m.zone)
	at = at.In(m.zone)
	if !at.Before(real.Add(-time.Minute)) {
		return
	}
	if at.Year() != real.Year() || at.Month() != real.Month() {
		out.MonthPartial = true
		return
	}
	m.mu.RLock()
	defer m.mu.RUnlock()
	for _, r := range m.requests {
		if r.CreatedAt.After(at) && !r.CreatedAt.After(real) {
			out.Values["requests_month"]--
		}
		if r.DisbursedAt != nil && r.DisbursedAt.After(at) && !r.DisbursedAt.After(real) {
			out.Values["sales_month"]--
			out.Values["sales_amount_month"] -= r.Amount
		}
	}
}

func (m *Memory) metricsOf(now time.Time) Metrics {
	m.mu.RLock()
	defer m.mu.RUnlock()
	now = now.In(m.zone)
	today := startOfDay(now)
	yesterday, sameTimeYesterday := today.AddDate(0, 0, -1), now.AddDate(0, 0, -1)
	hourAgo := now.Add(-time.Hour)
	v := map[string]float64{}
	lenders, merchants := map[string]int{}, map[string]int{}
	const step = 15
	slots := 24 * 60 / step
	perToday, perYesterday := make([]int, slots), make([]int, slots)
	slot := func(t time.Time) int { return (t.Hour()*60 + t.Minute()) / step }
	lendersY, merchantsY := map[string]int{}, map[string]int{}
	lendersH, merchantsH := map[string][]int{}, map[string][]int{}
	// LO NORMAL A ESTA HORA (Miguel, 2026-11-28: «haz lo mismo que en El marcador con El estanque y La cinta»): el promedio
	// de los mismos días de la semana de las 4 semanas anteriores, hasta esta misma hora, de lo que la memoria alcanza a
	// cubrir (guarda 32 días: las 4 semanas). Con la memoria de un día viejo (sólo ese día y el anterior) no hay semanas, y
	// los paneles vuelven a comparar contra ayer (`normal_weeks` = 0). La semana pasada es la primera.
	type weekCut struct{ start, cut time.Time }
	var weeks []weekCut
	for k := 1; k <= 4; k++ {
		if st := today.AddDate(0, 0, -7*k); !st.Before(m.windowStart) {
			weeks = append(weeks, weekCut{st, now.AddDate(0, 0, -7*k)})
		}
	}
	nw := float64(len(weeks))
	lendersN, merchantsN := map[string]float64{}, map[string]float64{}
	hour := func(mm map[string][]int, name string, h int) {
		if mm[name] == nil {
			mm[name] = make([]int, 24)
		}
		mm[name][h]++
	}
	for _, r := range m.requests {
		c := r.CreatedAt
		if !c.Before(today) && !c.After(now) {
			v["requests_today"]++
			if r.LenderID != 0 {
				v["requests_lender_today"]++
			}
		}
		if !c.Before(hourAgo) && !c.After(now) {
			v["requests_last_hour"]++
		}
		if !c.Before(yesterday) && !c.After(sameTimeYesterday) {
			v["requests_yesterday"]++
			if r.LenderID != 0 {
				v["requests_lender_yesterday"]++
			}
		}
		for i, w := range weeks {
			if !c.Before(w.start) && !c.After(w.cut) {
				v["requests_normal"] += 1 / nw
				if r.LenderID != 0 {
					v["requests_lender_normal"] += 1 / nw
				}
				if i == 0 {
					v["requests_last_week"]++
					if r.LenderID != 0 {
						v["requests_lender_last_week"]++
					}
				}
			}
			if r.DisbursedAt != nil && !r.DisbursedAt.Before(w.start) && !r.DisbursedAt.After(w.cut) {
				v["sales_normal"] += 1 / nw
				lendersN[m.lenderName(r.LenderID)] += 1 / nw
				merchantsN[m.alliedName(r.AlliedID)] += 1 / nw
				if i == 0 {
					v["sales_last_week"]++
				}
			}
		}
		if r.DisbursedAt == nil {
			continue
		}
		d := *r.DisbursedAt
		if !d.Before(today) && !d.After(now) {
			perToday[slot(d)]++
		} else if !d.Before(yesterday) && d.Before(today) {
			perYesterday[slot(d)]++
		}
		if !d.Before(today) && !d.After(now) {
			v["sales_today"]++
			v["sales_amount_today"] += r.Amount
			lenders[m.lenderName(r.LenderID)]++
			merchants[m.alliedName(r.AlliedID)]++
			hour(lendersH, m.lenderName(r.LenderID), d.Hour())
			hour(merchantsH, m.alliedName(r.AlliedID), d.Hour())
		}
		if !d.Before(hourAgo) && !d.After(now) {
			v["sales_last_hour"]++
		}
		if !d.Before(yesterday) && !d.After(sameTimeYesterday) {
			v["sales_yesterday"]++
			v["sales_amount_yesterday"] += r.Amount
			lendersY[m.lenderName(r.LenderID)]++
			merchantsY[m.alliedName(r.AlliedID)]++
		}
	}
	v["requests_month"] = float64(m.month.Requests)
	v["sales_month"] = float64(m.month.Sales)
	v["sales_amount_month"] = m.month.Amount
	for k := range metricNames {
		if _, ok := v[k]; !ok {
			v[k] = 0
		}
	}
	v["normal_weeks"] = nw
	tickers := append(tickerRows("lender", lenders, lendersY, lendersN, lendersH, 15), tickerRows("merchant", merchants, merchantsY, merchantsN, merchantsH, 15)...)
	cum := func(per []int, upTo int) []int {
		out, acc := make([]int, 0, upTo+1), 0
		for i := 0; i <= upTo && i < len(per); i++ {
			acc += per[i]
			out = append(out, acc)
		}
		return out
	}
	intraday := Intraday{Step: step, Today: cum(perToday, slot(now)), Yesterday: cum(perYesterday, slots-1)}
	movers := map[string]Movers{"lender": moversOf(lenders, lendersY, lendersN, nw > 0), "merchant": moversOf(merchants, merchantsY, merchantsN, nw > 0)}
	return Metrics{At: now, Values: v, TopLenders: top(lenders, 5), TopMerchants: top(merchants, 5), Tickers: tickers, Movers: movers, Intraday: intraday}
}

func top(counts map[string]int, n int) []Count {
	out := make([]Count, 0, len(counts))
	for name, c := range counts {
		if name != "" {
			out = append(out, Count{name, c})
		}
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].N != out[j].N {
			return out[i].N > out[j].N
		}
		return out[i].Name < out[j].Name
	})
	if len(out) > n {
		out = out[:n]
	}
	return out
}

// tickerRows: los que vendieron hoy o ayer a esta hora, ordenados por las de hoy (los n primeros).
func tickerRows(kind string, today, yesterday map[string]int, normal map[string]float64, hours map[string][]int, n int) []Ticker {
	names := map[string]bool{}
	for k := range today {
		names[k] = true
	}
	for k := range yesterday {
		names[k] = true
	}
	out := make([]Ticker, 0, len(names))
	for name := range names {
		if name != "" {
			h := hours[name]
			if h == nil {
				h = make([]int, 24)
			}
			out = append(out, Ticker{Kind: kind, Name: name, Today: today[name], Yesterday: yesterday[name], Normal: normal[name], Hours: h})
		}
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Today != out[j].Today {
			return out[i].Today > out[j].Today
		}
		return out[i].Name < out[j].Name
	})
	if len(out) > n {
		out = out[:n]
	}
	return out
}

func moversOf(today, yesterday map[string]int, normal map[string]float64, useNormal bool) Movers {
	// contra lo normal de ese día de la semana a esta hora (Miguel, 2026-11-28: «pasa también Suben y bajan»); sin
	// semanas en la memoria, contra ayer. Entran también los que suelen vender a esta hora y hoy no llevan nada: ésos son
	// los que más bajan.
	all := tickerRows("", today, yesterday, normal, map[string][]int{}, 1<<30)
	if useNormal {
		have := map[string]bool{}
		for _, t := range all {
			have[t.Name] = true
		}
		for name, n := range normal {
			if name != "" && !have[name] && n > 0 {
				all = append(all, Ticker{Name: name, Normal: n, Yesterday: yesterday[name]})
			}
		}
	}
	var up, down []Ticker
	for _, t := range all {
		t.Hours = nil
		t.Base = float64(t.Yesterday)
		if useNormal {
			t.Base = t.Normal
		}
		switch d := float64(t.Today) - t.Base; {
		case d >= 0.5:
			up = append(up, t)
		case d <= -0.5:
			down = append(down, t)
		}
	}
	diff := func(t Ticker) float64 { return float64(t.Today) - t.Base }
	sort.SliceStable(up, func(i, j int) bool { return diff(up[i]) > diff(up[j]) })
	sort.SliceStable(down, func(i, j int) bool { return diff(down[i]) < diff(down[j]) })
	if len(up) > 5 {
		up = up[:5]
	}
	if len(down) > 5 {
		down = down[:5]
	}
	return Movers{Up: up, Down: down}
}
