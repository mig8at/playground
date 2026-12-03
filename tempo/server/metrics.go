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
	// MoversWeek: lo mismo con LOS ÚLTIMOS 7 DÍAS cerrados contra el promedio de las 4 semanas anteriores (el día solo es
	// ruido: ±46–50 % por azar). En cada fila, `today` son las ventas de la semana y `base` su promedio.
	MoversWeek map[string]Movers `json:"moversWeek,omitempty"`
	// Intraday: las ventas ACUMULADAS del día en tramos de 15 minutos (96 por día). Hoy llega hasta el tramo en curso;
	// ayer, el día entero (para dibujar detrás la curva completa, como la de una acción el día anterior).
	Intraday Intraday `json:"intraday"`
	// Index: 100 = lo normal a esta hora: el mismo día de la semana en el mes en curso y el anterior (normal.go).
	Index *DayIndex `json:"index,omitempty"`
	// RecordAtHour: lo máximo que llevó cualquier día antes de hoy a esta misma hora (normal.go)
	RecordAtHour *RecordAtHour `json:"recordAtHour,omitempty"`
	// MonthPartial: el momento elegido en la línea de tiempo es de otro mes, y lo del mes no se pudo llevar a ese momento.
	MonthPartial bool `json:"monthPartial,omitempty"`
	// Extra: lo de los paneles de la tanda del 2026-11-27 (extra.go)
	Extra *DayExtra `json:"extra,omitempty"`
	// Week: las ventas de cada hora de los últimos 7 días, el más viejo primero y hoy al final (hasta esta hora), para el
	// canal La semana. Los días pasados salen del ritmo (normal.go) y hoy de la memoria, así que también existe en un
	// momento viejo de la línea de tiempo.
	Week [][]int `json:"week"`
	// Mosaic: una letra por cada solicitud que entró hoy, en el orden en que entraron (para el canal El mosaico): `r`
	// entró, `l` eligió entidad, `s` se vendió (hasta ese momento). De la memoria, así que viaja con la línea de tiempo.
	Mosaic string `json:"mosaic"`
	// Amounts y Speed: las solicitudes de hoy por rango de monto y las ventas por cuánto tardaron (spread.go)
	Amounts *Spread `json:"amounts,omitempty"`
	Speed   *Spread `json:"speed,omitempty"`
	// Industries: cada industria en los últimos 7 días cerrados (industries.go)
	Industries []IndustryRow `json:"industries,omitempty"`
	// LenderMix y Concentration: quién presta y cuánto pesan los comercios más grandes, en 7 días (industries.go)
	LenderMix     []ShareRow     `json:"lenderMix,omitempty"`
	Concentration *Concentration `json:"concentration,omitempty"`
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

// dayIndex: compara lo acumulado hoy contra lo normal (el promedio acumulado del mismo día de la semana en el mes en
// curso y el anterior, normal.go). Si el ritmo no cubre ninguno, usa todos los días que haya.
func dayIndex(pace map[string][]int, pd *PaceDetail, todayCum []int, now time.Time) *DayIndex {
	if len(pace) == 0 || len(todayCum) == 0 {
		return nil
	}
	// lo normal: el mismo día de la semana en el mes en curso y el anterior (normal.go); un día sin ventas cuenta con cero
	days := normalDays(pd, now)
	zero := make([]int, 96)
	for _, d := range days {
		if pace[d] == nil {
			pace = withDay(pace, d, zero)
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
	// Normal: lo normal a esta hora (normal.go; con `normal_days` > 0)
	Normal float64 `json:"normal"`
	// Base: contra qué se comparó en Suben y bajan (lo normal o ayer)
	Base  float64 `json:"base,omitempty"`
	Hours []int   `json:"hours"` // las ventas de hoy, hora por hora (0 a 23): la mini curva de la tabla de mercado
	// Week y WeekBase: LA TENDENCIA DE 7 DÍAS (Miguel, 2026-11-28: «buscá los rangos de tiempo para cada gráfica:
	// las medidas diarias no dan indicadores valiosos»). Las ventas de los últimos 7 días cerrados (hasta ayer) y el
	// promedio de las 4 semanas anteriores. Medido con los días guardados: las ventas de UN día de una entidad o un
	// comercio se alejan ±46–50 % de su normal sólo por azar; las de 7 días, ±21–23 %. Por eso la pastilla de Las vitrinas,
	// Las ventanillas y La cinta compara semanas y no el día.
	Week     int     `json:"week"`
	WeekBase float64 `json:"weekBase"`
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
	"normal_days":               "con cuántos días se arma «lo normal» (0: el ritmo no los cubre)",
	"requests_normal":           "solicitudes que suelen entrar a esta hora (lo normal: normal.go)",
	"requests_lender_normal":    "solicitudes con entidad que suelen llevar a esta hora",
	"sales_normal":              "ventas que suelen llevar a esta hora",
	"requests_last_week":        "solicitudes del mismo día de la semana pasada a esta hora",
	"requests_lender_last_week": "solicitudes con entidad del mismo día de la semana pasada a esta hora",
	"sales_last_week":           "ventas del mismo día de la semana pasada a esta hora",
}

func (m *Memory) metrics(now time.Time) Metrics {
	m.mu.RLock()
	pace, pd, rc := m.board.Pace, m.board.PaceDetail, m.board.RecordCurve
	m.mu.RUnlock()
	out := m.metricsOf(now)
	out.Index = dayIndex(pace, pd, out.Intraday.Today, now.In(m.zone))
	out.RecordAtHour = recordAtHour(rc, now.In(m.zone))
	// el récord de ventas en un día hasta ese momento (records.go), para El marcador
	m.mu.RLock()
	best := 0
	for _, r := range m.board.RecordDays {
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
	m.mu.RLock()
	out.Values["streak_days"] = float64(streakDays(m.board.Pace, startOfDay(now.In(m.zone)))) // la racha (promos.go)
	m.mu.RUnlock()
	out.Extra = m.extraOf(now)
	out.Amounts, out.Speed = m.spreadsOf(now)
	out.Industries = m.industriesOf(now)
	out.LenderMix, out.Concentration = m.sharesOf(now)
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
	// LO NORMAL A ESTA HORA (normal.go): el mismo día de la semana en el mes en curso y el anterior, del ritmo. También lo
	// de cada entidad y comercio (La cinta, Suben y bajan, La pizarra) y la semana pasada (El marcador).
	lendersN, merchantsN := map[string]float64{}, map[string]float64{}
	pd := m.board.PaceDetail
	ndays := normalDays(pd, now)
	if n := float64(len(ndays)); n > 0 {
		for _, d := range ndays {
			v["requests_normal"] += upToNow(pd.Requests[d], now) / n
			v["requests_lender_normal"] += upToNow(pd.RequestsLender[d], now) / n
			v["sales_normal"] += upToNow(m.board.Pace[d], now) / n
			for id, sl := range pd.Lenders[d] {
				lendersN[m.lenderName(id)] += upToNow(sl, now) / n
			}
			for id, sl := range pd.Merchants[d] {
				merchantsN[m.alliedName(id)] += upToNow(sl, now) / n
			}
		}
		if lw := today.AddDate(0, 0, -7).Format("2006-01-02"); lw == ndays[0] {
			v["requests_last_week"] = upToNow(pd.Requests[lw], now)
			v["requests_lender_last_week"] = upToNow(pd.RequestsLender[lw], now)
			v["sales_last_week"] = upToNow(m.board.Pace[lw], now)
		}
	}
	nw := float64(len(ndays))
	hour := func(mm map[string][]int, name string, h int) {
		if mm[name] == nil {
			mm[name] = make([]int, 24)
		}
		mm[name][h]++
	}
	type dot struct {
		at   time.Time
		id   int64
		code byte
	}
	var dots []dot
	for id, r := range m.requests {
		c := r.CreatedAt
		if !c.Before(today) && !c.After(now) {
			code := byte('r')
			if r.DisbursedAt != nil && !r.DisbursedAt.After(now) {
				code = 's'
			} else if r.LenderID != 0 {
				code = 'l'
			}
			dots = append(dots, dot{c, id, code})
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
	v["normal_days"] = nw
	tickers := append(tickerRows("lender", lenders, lendersY, lendersN, lendersH, 15), tickerRows("merchant", merchants, merchantsY, merchantsN, merchantsH, 15)...)
	var moversWeek map[string]Movers
	if pd != nil {
		week, base := map[string]map[string]float64{"lender": {}, "merchant": {}}, map[string]map[string]float64{"lender": {}, "merchant": {}}
		for k := 1; k <= 35; k++ {
			d := today.AddDate(0, 0, -k).Format("2006-01-02")
			into, w := base, 0.25
			if k <= 7 {
				into, w = week, 1
			}
			for id, sl := range pd.Lenders[d] {
				for _, x := range sl {
					into["lender"][m.lenderName(id)] += float64(x) * w
				}
			}
			for id, sl := range pd.Merchants[d] {
				for _, x := range sl {
					into["merchant"][m.alliedName(id)] += float64(x) * w
				}
			}
		}
		for i := range tickers {
			tickers[i].Week, tickers[i].WeekBase = int(week[tickers[i].Kind][tickers[i].Name]), base[tickers[i].Kind][tickers[i].Name]
		}
		moversWeek = map[string]Movers{}
		for _, kind := range []string{"lender", "merchant"} {
			w := map[string]int{}
			for name, n := range week[kind] {
				w[name] = int(n)
			}
			moversWeek[kind] = moversOf(w, map[string]int{}, base[kind], true)
		}
	}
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
	sort.Slice(dots, func(i, j int) bool {
		if !dots[i].at.Equal(dots[j].at) {
			return dots[i].at.Before(dots[j].at)
		}
		return dots[i].id < dots[j].id
	})
	mosaic := make([]byte, len(dots))
	for i, d := range dots {
		mosaic[i] = d.code
	}
	week := make([][]int, 7)
	for i := range week {
		week[i] = make([]int, 24)
		if i == 6 { // hoy, de los tramos de 15 minutos de la memoria
			for s, n := range perToday {
				week[i][s/4] += n
			}
			continue
		}
		if sl := m.board.Pace[today.AddDate(0, 0, i-6).Format("2006-01-02")]; sl != nil {
			for s, n := range sl {
				week[i][s/4] += n
			}
		}
	}
	return Metrics{At: now, Values: v, TopLenders: top(lenders, 5), TopMerchants: top(merchants, 5), Tickers: tickers, Movers: movers, Intraday: intraday, Week: week, Mosaic: string(mosaic), MoversWeek: moversWeek}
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

// withDay: una copia del ritmo con un día más (un día sin ventas, en cero), sin tocar el del tablero.
func withDay(pace map[string][]int, d string, slots []int) map[string][]int {
	out := make(map[string][]int, len(pace)+1)
	for k, v := range pace {
		out[k] = v
	}
	out[d] = slots
	return out
}
