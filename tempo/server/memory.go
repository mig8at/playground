package main

// LA MEMORIA: lo que Tempo trae de la base cada cierto tiempo y guarda acá, en el proceso. Todo lo demás (las métricas,
// las reglas, la interfaz) lee SÓLO de esta memoria: nadie más le pregunta a la base.
//
// Cada fila nueva que entra a la memoria se vuelve un EVENTO interno con su hora real (la de la base, no la de la
// consulta): una solicitud creada, una venta, la primera venta de una entidad o de un comercio. Las reglas escuchan
// esos eventos.

import (
	"encoding/json"
	"fmt"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Request es una solicitud (`user_requests`) con lo mínimo para contar y nombrar: nada de la persona.
type Request struct {
	ID          int64      `json:"id"`
	CreatedAt   time.Time  `json:"createdAt"`
	DisbursedAt *time.Time `json:"disbursedAt,omitempty"`
	Status      int        `json:"status"`
	LenderID    int64      `json:"lenderId"`
	AlliedID    int64      `json:"alliedId"`
	BranchID    int64      `json:"branchId,omitempty"` // la sucursal (para la ciudad)
	Amount      float64    `json:"amount,omitempty"`   // el monto del crédito (final, si no el pedido, si no el de la compra)
}

// Event es algo que pasó, con la hora en que pasó en la base.
type Event struct {
	Seq       int64     `json:"seq"`
	Type      string    `json:"type"` // request.created · sale · first_sale.lender · first_sale.merchant · rule.fired
	At        time.Time `json:"at"`
	RequestID int64     `json:"requestId,omitempty"`
	Lender    string    `json:"lender,omitempty"`
	Merchant  string    `json:"merchant,omitempty"`
	Rule      string    `json:"rule,omitempty"`
	Count     int       `json:"count,omitempty"` // de un tope: a cuántas ventas se llegó
	Text      string    `json:"text"`
	// Replay: salió al cargar lo que ya había cuando arrancó Tempo. Se lista, pero no avisa.
	Replay bool `json:"replay,omitempty"`
}

const maxEvents = 100000

// WindowDays: cuántos días guarda la memoria. Se puede volver atrás un mes, 31 días (la línea de tiempo; Miguel,
// 2026-11-27: «que vaya más atrás, un mes»); el día 32 es el «ayer» del primero, para que sus comparaciones «contra
// ayer a esta hora» sigan teniendo con qué. Son ~40.000 solicitudes.
const WindowDays = 32

// Memory es la memoria de Tempo. Un solo candado: escribe sólo el motor, cada minuto; leen todos.
type Memory struct {
	mu          sync.RWMutex
	zone        *time.Location
	windowStart time.Time // desde dónde se guardan solicitudes (00:00 de ayer, en Bogotá)
	watermark   time.Time // la hora más nueva vista en la base
	loaded      bool      // ya entró la primera carga (lo de antes es «replay»)

	requests    map[int64]*Request
	lenders     map[int64]string
	allieds     map[int64]string
	cities      map[int64]string // sucursal → ciudad
	lenderKinds map[int64]string // entidad → CreditopX · Entidades · Delegada (por `lenders.response_type`; industries.go)
	industries  map[int64]string // comercio → industria (`allieds.allied_industry_id`), para Las industrias (industries.go)
	soldLenders map[int64]bool   // ya tenían una venta antes de la ventana, o se vio una
	soldAllieds map[int64]bool
	month       MonthCount
	board       Board

	events []Event
	seq    int64
}

// MonthCount: lo del mes, que no cabe en la ventana; lo recalcula su fuente cada 10 minutos.
type MonthCount struct {
	Requests int       `json:"requests"`
	Sales    int       `json:"sales"`
	Amount   float64   `json:"amount"`
	At       time.Time `json:"at"`
}

func newMemory(zone *time.Location, now time.Time) *Memory {
	m := &Memory{zone: zone, requests: map[int64]*Request{}, lenders: map[int64]string{}, allieds: map[int64]string{},
		soldLenders: map[int64]bool{}, soldAllieds: map[int64]bool{}}
	m.windowStart = startOfDay(now.In(zone)).AddDate(0, 0, -WindowDays)
	return m
}

func startOfDay(t time.Time) time.Time {
	y, mo, d := t.Date()
	return time.Date(y, mo, d, 0, 0, 0, 0, t.Location())
}

func (m *Memory) lenderName(id int64) string {
	if n := m.lenders[id]; n != "" {
		return n
	}
	if id == 0 {
		return ""
	}
	return fmt.Sprintf("entidad %d", id)
}

func (m *Memory) alliedName(id int64) string {
	if n := m.allieds[id]; n != "" {
		return n
	}
	if id == 0 {
		return ""
	}
	return fmt.Sprintf("comercio %d", id)
}

// setNames reemplaza los nombres de entidades y comercios.
func (m *Memory) setNames(lenders, allieds map[int64]string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if len(lenders) > 0 {
		m.lenders = lenders
	}
	if len(allieds) > 0 {
		m.allieds = allieds
	}
}

// markSold suma a los que ya vendieron antes de la ventana (nunca saca: una venta no se des-hace para esto).
func (m *Memory) markSold(lenders, allieds []int64) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, id := range lenders {
		m.soldLenders[id] = true
	}
	for _, id := range allieds {
		m.soldAllieds[id] = true
	}
}

// Board: lo que piden los paneles y no sale de la ventana de dos días: los tops del año y la historia por mes. Lo
// traen sus fuentes a su ritmo; los paneles sólo lo leen.
type Board struct {
	Year         int        `json:"year"`
	TopLenders   []Count    `json:"topLenders"`   // ventas del año por entidad, las 5 primeras
	TopMerchants []Count    `json:"topMerchants"` // ventas del año por comercio, los 5 primeros
	Months       []MonthRow `json:"months"`       // toda la historia, mes a mes
	Weather      *Weather   `json:"weather,omitempty"`
	// Pace: las ventas de cada uno de los últimos 95 días (paceDays), de 15 en 15 minutos (fecha «2026-11-26» → 96 tramos). Es la
	// base del índice del día; no se manda a la interfaz (`json:"-"`): pesa y la interfaz recibe el índice ya hecho.
	Pace map[string][]int `json:"-"`
	// PaceDetail: el resto del ritmo (solicitudes, ventas por entidad y comercio): de ahí sale «lo normal» (normal.go)
	PaceDetail *PaceDetail `json:"-"`
	// RecordCurve: el récord a cada minuto del día, de toda la historia (normal.go)
	RecordCurve *RecordCurve `json:"-"`
	// FirstSales: la primera venta de cada entidad y comercio, de la más reciente a la más vieja (firsts.go)
	FirstSales []FirstSale `json:"-"`
	// Markers: las primeras compras desde la app y por e-commerce, para las marcas de la línea de tiempo (markers.go)
	Markers []Marker `json:"-"`
	// Milestones: los topes del total histórico de ventas y cuándo se alcanzó cada uno (milestones.go)
	Milestones []Milestone `json:"-"`
	TotalSales int         `json:"totalSales,omitempty"`
	// LenderMilestones, MerchantMonthRecords y Alliances: los topes de cada entidad, los meses récord de cada comercio y
	// las primeras ventas de una entidad en un comercio (alliances.go)
	LenderMilestones     []LenderMilestone     `json:"-"`
	MerchantMonthRecords []MerchantMonthRecord `json:"-"`
	Alliances            []Alliance            `json:"-"`
	// MerchantMilestones: los topes de cada comercio (milestones.go)
	MerchantMilestones []MerchantMilestone `json:"-"`
	// AppMilestones: los topes de las compras desde la app, y cuántas van (milestones.go)
	AppMilestones []Milestone `json:"-"`
	// PaidMilestones: los topes de créditos pagados de cada mes (paidoff.go)
	PaidMilestones []PaidMilestone `json:"-"`
	// RequestMilestones y MonthRecords: los topes de solicitudes de cada mes y los récords de solicitudes en un mes
	// (reqmilestones.go)
	RequestMilestones []PaidMilestone `json:"-"`
	MonthRecords      []DayRecord     `json:"-"`
	MonthSalesRecords []DayRecord     `json:"-"` // los récords de ventas en un mes (reqmilestones.go)
	// CityFirsts y CollectMilestones: la primera venta en cada ciudad y los topes de recaudo del mes (citycollect.go)
	CityFirsts        []CityFirst     `json:"-"`
	CollectMilestones []PaidMilestone `json:"-"`
	// SalesMonthMilestones y AmountMonthMilestones: los topes de ventas y de monto vendido de cada mes (salesmonth.go)
	SalesMonthMilestones  []PaidMilestone `json:"-"`
	AmountMonthMilestones []PaidMilestone `json:"-"`
	TotalApp              int             `json:"totalApp,omitempty"`
	// Centrals: las consultas de cada central de riesgo, hoy y en el mes (centrals.go)
	Centrals *Centrals `json:"centrals,omitempty"`
	// Preapproved: las personas que CreditopX evaluó hoy y lo de cada entidad (creditopx_preapproved.go)
	Preapproved *Preapproved `json:"preapproved,omitempty"`
	// PreapprovedTimes: la hora de cada preaprobación de hoy, para el estanque (creditopx_preapproved.go)
	PreapprovedTimes *PreapprovedTimes `json:"preapprovedTimes,omitempty"`
	// Records: los récords de ventas en un día, con el momento en que se rompió cada uno (records.go)
	Records []DayRecord `json:"-"`
	// RecordDays: todos los días que fueron récord (el récord de El marcador), con At al final de ese día (records.go)
	RecordDays []DayRecord `json:"-"`
	// DailyLevels: cada vez que el promedio de 7 días pasó un nivel nuevo de ventas al día (levels.go)
	DailyLevels []DailyLevel `json:"-"`
	// Reaches: los hitos de alcance (clientes, plata colocada, mes récord en plata, comercios, ciudades…; reach.go)
	Reaches []Reach `json:"-"`
	// Lo del grupo 2 de paneles (attention.go): lo que pide mirar, la carrera del año y la vida de un comercio o entidad.
	Attention *Attention `json:"attention,omitempty"`
	Race      *Race      `json:"race,omitempty"`
	Lives     []Life     `json:"lives,omitempty"`
	Portfolio *Portfolio `json:"portfolio,omitempty"` // la cartera CreditopX (portfolio.go)
	AppSales  *AppSales  `json:"appSales,omitempty"`  // las compras desde la app (group4.go)
	At        time.Time  `json:"at"`
}

// MonthRow: un mes de la historia: «2026-10», las solicitudes que entraron y las ventas.
type MonthRow struct {
	Month    string `json:"month"`
	Requests int    `json:"requests"`
	Sales    int    `json:"sales"`
}

func (m *Memory) setBoard(f func(b *Board)) {
	m.mu.Lock()
	defer m.mu.Unlock()
	f(&m.board)
}

func (m *Memory) boardView() Board {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.board
}

func (m *Memory) setMonth(c MonthCount) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.month = c
}

// ingest mete en la memoria las filas de la consulta de solicitudes y devuelve los eventos nuevos, en orden de hora.
// Las filas repetidas (la consulta se solapa con la anterior) no generan nada.
func (m *Memory) ingest(rows []Request, now time.Time) []Event {
	m.mu.Lock()
	defer m.mu.Unlock()
	replay := !m.loaded
	var out []Event
	for _, r := range rows {
		r := r
		old, seen := m.requests[r.ID]
		if !seen {
			m.requests[r.ID] = &r
			if !r.CreatedAt.Before(m.windowStart) {
				out = append(out, Event{Type: "request.created", At: r.CreatedAt, RequestID: r.ID,
					Lender: m.lenderName(r.LenderID), Merchant: m.alliedName(r.AlliedID), Replay: replay,
					Text: joinNonEmpty(" · ", "Entró una solicitud", m.alliedName(r.AlliedID))})
			}
		} else {
			// Lo que cambia de una solicitud: su estado, su entidad elegida y, una sola vez, su venta.
			old.Status, old.LenderID, old.AlliedID, old.Amount, old.BranchID = r.Status, r.LenderID, r.AlliedID, r.Amount, r.BranchID
		}
		target := m.requests[r.ID]
		if r.DisbursedAt != nil && (!seen || old.DisbursedAt == nil) {
			at := *r.DisbursedAt
			target.DisbursedAt = &at
			out = append(out, m.saleEvents(target, replay)...)
		}
		for _, t := range []time.Time{r.CreatedAt, deref(r.DisbursedAt)} {
			if t.After(m.watermark) && !t.After(now.In(m.zone).Add(time.Minute)) {
				m.watermark = t
			}
		}
	}
	m.loaded = true
	sort.SliceStable(out, func(i, j int) bool { return out[i].At.Before(out[j].At) })
	for i := range out {
		m.seq++
		out[i].Seq = m.seq
	}
	m.events = append(m.events, out...)
	if len(m.events) > maxEvents {
		m.events = append([]Event(nil), m.events[len(m.events)-maxEvents:]...)
	}
	m.prune(now)
	return out
}

// saleEvents: la venta y, si es la primera de esa entidad o de ese comercio, también eso.
func (m *Memory) saleEvents(r *Request, replay bool) []Event {
	lender, merchant := m.lenderName(r.LenderID), m.alliedName(r.AlliedID)
	at := *r.DisbursedAt
	out := []Event{{Type: "sale", At: at, RequestID: r.ID, Lender: lender, Merchant: merchant, Replay: replay,
		Text: joinNonEmpty(" · ", "Venta", merchant, lender)}}
	if r.LenderID != 0 && !m.soldLenders[r.LenderID] {
		m.soldLenders[r.LenderID] = true
		out = append(out, Event{Type: "first_sale.lender", At: at, RequestID: r.ID, Lender: lender, Merchant: merchant,
			Replay: replay, Text: "Primera venta de " + lender})
	}
	if r.AlliedID != 0 && !m.soldAllieds[r.AlliedID] {
		m.soldAllieds[r.AlliedID] = true
		out = append(out, Event{Type: "first_sale.merchant", At: at, RequestID: r.ID, Lender: lender, Merchant: merchant,
			Replay: replay, Text: "Primera venta de " + merchant})
	}
	return out
}

// prune corre la ventana al cambiar el día y suelta lo que quedó afuera.
func (m *Memory) prune(now time.Time) {
	ws := startOfDay(now.In(m.zone)).AddDate(0, 0, -WindowDays)
	if !ws.After(m.windowStart) {
		return
	}
	m.windowStart = ws
	for id, r := range m.requests {
		if r.CreatedAt.Before(ws) && (r.DisbursedAt == nil || r.DisbursedAt.Before(ws)) {
			delete(m.requests, id)
		}
	}
}

// addEvent: un evento que no sale de la base (una regla que se cumplió).
func (m *Memory) addEvent(e Event) Event {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.seq++
	e.Seq = m.seq
	m.events = append(m.events, e)
	return e
}

// recentEvents: los últimos n (los más nuevos primero), opcionalmente de un tipo (prefijo: «first_sale» los dos).
func (m *Memory) recentEvents(n int, kind string) []Event { return m.eventsUpTo(n, kind, time.Time{}) }

// eventsUpTo: lo mismo, pero sólo lo que pasó hasta `upTo` (la línea de tiempo); el cero es «hasta ahora».
func (m *Memory) eventsUpTo(n int, kind string, upTo time.Time) []Event {
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := []Event{}
	for i := len(m.events) - 1; i >= 0 && len(out) < n; i-- {
		if !upTo.IsZero() && m.events[i].At.After(upTo) {
			continue
		}
		if kind == "" || strings.HasPrefix(m.events[i].Type, kind) {
			out = append(out, m.events[i])
		}
	}
	return out
}

// MemoryInfo: cuánto hay en la memoria.
type MemoryInfo struct {
	Requests    int       `json:"requests"`
	Lenders     int       `json:"lenders"`
	Allieds     int       `json:"allieds"`
	SoldLenders int       `json:"soldLenders"`
	SoldAllieds int       `json:"soldAllieds"`
	Events      int       `json:"events"`
	WindowStart time.Time `json:"windowStart"`
	Watermark   time.Time `json:"watermark"`
}

func (m *Memory) info() MemoryInfo {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return MemoryInfo{Requests: len(m.requests), Lenders: len(m.lenders), Allieds: len(m.allieds),
		SoldLenders: len(m.soldLenders), SoldAllieds: len(m.soldAllieds), Events: len(m.events),
		WindowStart: m.windowStart, Watermark: m.watermark}
}

// ── leer las filas de Redash ──────────────────────────────────────────────────────────────────────────────────────

// parseTime lee un datetime de Redash, que viene como texto en hora de Bogotá («2026-11-26T18:00:46»).
func parseTime(v any, zone *time.Location) (time.Time, bool) {
	switch x := v.(type) {
	case time.Time:
		return x.In(zone), true
	case string:
		s := strings.TrimSuffix(strings.TrimSpace(x), "Z")
		for _, layout := range []string{"2006-01-02T15:04:05.999999", "2006-01-02 15:04:05.999999", "2006-01-02T15:04:05", "2006-01-02 15:04:05"} {
			if t, err := time.ParseInLocation(layout, s, zone); err == nil {
				return t, true
			}
		}
	}
	return time.Time{}, false
}

// toInt lee un número de Redash (json.Number, float o texto).
func toInt(v any) int64 {
	switch x := v.(type) {
	case json.Number:
		if n, err := x.Int64(); err == nil {
			return n
		}
		f, _ := x.Float64()
		return int64(f)
	case float64:
		return int64(x)
	case int64:
		return x
	case int:
		return int64(x)
	case string:
		n, _ := strconv.ParseFloat(x, 64)
		return int64(n)
	}
	return 0
}

// toFloat lee un monto de Redash.
func toFloat(v any) float64 {
	switch x := v.(type) {
	case json.Number:
		f, _ := x.Float64()
		return f
	case float64:
		return x
	case int64:
		return float64(x)
	case string:
		f, _ := strconv.ParseFloat(x, 64)
		return f
	}
	return 0
}

func deref(t *time.Time) time.Time {
	if t == nil {
		return time.Time{}
	}
	return *t
}

func joinNonEmpty(sep string, parts ...string) string {
	var out []string
	for _, p := range parts {
		if strings.TrimSpace(p) != "" {
			out = append(out, p)
		}
	}
	return strings.Join(out, sep)
}

// DayRow: una solicitud del día, lo mínimo para reproducirlo (el estanque de la interfaz). Horas en milisegundos.
type DayRow struct {
	ID        int64 `json:"id"`
	Created   int64 `json:"c"`
	Disbursed int64 `json:"d,omitempty"`
	Lender    bool  `json:"l,omitempty"` // eligió entidad
}

// Day: las solicitudes que entraron o se vendieron ese día (today o yesterday), de la memoria.
type Day struct {
	Start    time.Time `json:"start"`
	End      time.Time `json:"end"` // ahora, si es hoy
	Requests []DayRow  `json:"requests"`
}

func (m *Memory) day(which string, now time.Time) Day {
	m.mu.RLock()
	defer m.mu.RUnlock()
	now = now.In(m.zone)
	start := startOfDay(now)
	end := now
	if which == "yesterday" {
		end, start = start, start.AddDate(0, 0, -1)
	}
	in := func(t time.Time) bool { return !t.Before(start) && t.Before(end) }
	out := Day{Start: start, End: end, Requests: []DayRow{}}
	for _, r := range m.requests {
		sold := r.DisbursedAt != nil && in(*r.DisbursedAt)
		if !in(r.CreatedAt) && !sold {
			continue
		}
		row := DayRow{ID: r.ID, Created: r.CreatedAt.UnixMilli(), Lender: r.LenderID != 0}
		if sold {
			row.Disbursed = r.DisbursedAt.UnixMilli()
		}
		out.Requests = append(out.Requests, row)
	}
	sort.Slice(out.Requests, func(i, j int) bool { return out.Requests[i].Created < out.Requests[j].Created })
	return out
}

// Activity: cuánto pasó en cada tramo de la ventana (solicitudes que entraron y ventas), para la gráfica de fondo de la
// línea de tiempo: como la de «lo más visto» de YouTube, se ve de un vistazo dónde hubo movimiento.
type Activity struct {
	From     time.Time `json:"from"`
	Step     int       `json:"stepMinutes"`
	Requests []int     `json:"requests"`
	Sales    []int     `json:"sales"`
}

func (m *Memory) activity(from, to time.Time, step time.Duration) Activity {
	if step < time.Minute {
		step = 30 * time.Minute
	}
	n := int(to.Sub(from)/step) + 1
	if n < 1 {
		n = 1
	}
	out := Activity{From: from.In(m.zone), Step: int(step / time.Minute), Requests: make([]int, n), Sales: make([]int, n)}
	idx := func(t time.Time) int {
		if t.Before(from) || t.After(to) {
			return -1
		}
		return int(t.Sub(from) / step)
	}
	m.mu.RLock()
	defer m.mu.RUnlock()
	for _, r := range m.requests {
		if i := idx(r.CreatedAt); i >= 0 && i < n {
			out.Requests[i]++
		}
		if r.DisbursedAt != nil {
			if i := idx(*r.DisbursedAt); i >= 0 && i < n {
				out.Sales[i]++
			}
		}
	}
	return out
}
