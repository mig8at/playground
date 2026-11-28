package main

// QUÉ ES UN HITO (Miguel, 2026-11-28: «que lo que se muestre sea realmente algo que celebrar, como pasar de vender
// aprox 100 al día a 500 al día; valida y quita los que realmente no sean hitos»). Medido en prod ese día: la línea de
// tiempo marcaba ~18 cosas por semana y la mayoría era el día a día (la primera venta de cada comercio, cada alianza
// nueva, los topes de cada mes que vuelven todos los meses, un comercio que pasa las 100 ventas). Queda sólo lo que no se
// repite y vale una celebración:
//   - lo que sólo pasa una vez en la historia: los topes del total de ventas, los récords (día, mes de solicitudes, mes
//     de ventas), los topes de compras desde la app y el NIVEL NUEVO DE VENTAS DIARIAS (abajo);
//   - lo grande de un comercio o una entidad: llegar a 1.000 ventas o más, y el mes récord de un comercio que ya vendía
//     300 o más al mes.
// Lo demás (primeras ventas de comercio, entidad, ciudad, app y e-commerce; alianzas; topes de cada mes de solicitudes,
// ventas, monto, pagados y recaudo) se sigue leyendo, pero no marca la línea de tiempo ni corta las mezclas.
//
// EL NIVEL NUEVO DE VENTAS DIARIAS: el promedio de los últimos 7 días pasa por primera vez 10, 25, 50, 100, 150, 200,
// 300, 400, 500, 750, 1.000… ventas al día. El momento es la venta que lo hizo pasar (la que completó 7 × nivel en la
// ventana). Medido el 2026-11-28: 9 desde el origen; 100 el 28-nov-2024, 200 el 27-sep-2025 y 300, 400 y 500 en tres
// días seguidos (29 a 31-oct-2025). Hoy el promedio va en ~213.

import (
	"fmt"
	"sync"
	"time"
)

var dailyLevelSteps = []int{10, 25, 50, 100, 150, 200, 300, 400, 500, 750, 1000, 1500, 2000, 3000}

// LOS RÉCORDS VAN POR ESCALONES (Miguel, 2026-11-28: «felicitar cuando algo realmente superó un tope, escalonados, no por
// cada nuevo crédito»). Un récord que supera al anterior por una venta («635 ventas en octubre, su récord era 634») no es
// algo que celebrar. Ahora un récord (el día, el mes en ventas, en solicitudes y en plata, el mes de un comercio) cuenta
// sólo cuando llega por PRIMERA VEZ a un escalón de esta escalera que el mejor de antes no había alcanzado, y el momento
// es la venta (o la solicitud) que llegó al escalón: «primer día con 500 ventas», «primer mes con 30.000 solicitudes».
var recordLadder = []int{10, 25, 50, 100, 150, 200, 250, 300, 400, 500, 750, 1000, 1500, 2000, 2500, 3000, 4000, 5000,
	7500, 10000, 15000, 20000, 25000, 30000, 40000, 50000, 75000, 100000, 150000, 200000, 250000}

// ladderStep: el escalón más alto que alcanza n (0 si no llega al primero).
func ladderStep(n int) int {
	s := 0
	for _, x := range recordLadder {
		if n >= x {
			s = x
		}
	}
	return s
}

// ladderSQL: los escalones desde `min`, como filas de una tabla `s` (para una consulta).
func ladderSQL(min int) string {
	out := ""
	for _, x := range recordLadder {
		if x >= min {
			if out != "" {
				out += " UNION ALL "
			}
			out += fmt.Sprintf("SELECT %d AS s", x)
		}
	}
	return out
}

// el piso de lo grande de un comercio o una entidad
const (
	milestoneMinSales     = 1000 // topes de un comercio o una entidad
	milestoneMinMonthPrev = 300  // mes récord de un comercio: lo que ya vendía en su mejor mes
)

// notMilestoneKinds: las clases que no marcan la línea de tiempo (marcas) ni se mandan como hitos (eventos).
var notMilestoneKinds = map[string]bool{
	"first_merchant": true, "first_lender": true, "first_sale.merchant": true, "first_sale.lender": true,
	"alliance": true, "first_city": true, "first_app": true, "first_ecommerce": true,
	"request_milestone": true, "sales_month_milestone": true, "amount_month_milestone": true,
	"paid_milestone": true, "collect_milestone": true,
}

// isMilestone: si un hito (por su clase y su número) vale una celebración.
func isMilestone(kind string, count int) bool {
	if notMilestoneKinds[kind] {
		return false
	}
	if (kind == "merchant_milestone" || kind == "lender_milestone") && count < milestoneMinSales {
		return false
	}
	return true
}

// DailyLevel: el promedio de 7 días pasó un nivel por primera vez.
type DailyLevel struct {
	At        time.Time `json:"at"`
	Level     int       `json:"level"`
	PrevLevel int       `json:"prevLevel"` // el nivel anterior (0 si es el primero)
	PrevAt    time.Time `json:"prevAt"`    // cuándo se pasó ese
}

var levelMoments = struct {
	sync.Mutex
	at map[string]time.Time // día|nivel → la venta que lo hizo pasar
}{at: map[string]time.Time{}}

func loadDailyLevels(a *app) ([]DailyLevel, error) {
	origin := a.origin()
	if origin.IsZero() {
		return nil, nil
	}
	act, err := a.activityDaily(origin)
	if err != nil {
		return nil, err
	}
	today := startOfDay(time.Now().In(a.zone))
	sales := append([]int(nil), act.Sales...)
	// hoy, de la memoria (la actividad diaria se guarda una hora)
	var todayTimes []time.Time
	ti := int(today.Sub(act.From).Hours()/24 + 0.5)
	if ti >= 0 && ti < len(sales) {
		todayTimes = a.mem.salesBetween(today, time.Now())
		sales[ti] = len(todayTimes)
	}
	out := []DailyLevel{}
	next := 0
	for i := 6; i < len(sales) && next < len(dailyLevelSteps); i++ {
		prev6 := 0
		for j := i - 6; j < i; j++ {
			prev6 += sales[j]
		}
		for next < len(dailyLevelSteps) && prev6+sales[i] >= 7*dailyLevelSteps[next] {
			level := dailyLevelSteps[next]
			need := 7*level - prev6 // la venta número `need` de ese día lo hizo pasar
			if need < 1 {
				need = 1
			}
			day := act.From.AddDate(0, 0, i)
			var at time.Time
			if i == ti && len(todayTimes) >= need {
				at = todayTimes[need-1]
			} else {
				key := fmt.Sprintf("%s|%d", day.Format("2006-01-02"), level)
				levelMoments.Lock()
				t, ok := levelMoments.at[key]
				levelMoments.Unlock()
				if !ok {
					rows, err := a.rows(fmt.Sprintf("SELECT disbursed_at FROM user_requests WHERE disbursed_at >= '%s' AND disbursed_at < '%s' ORDER BY disbursed_at LIMIT 1 OFFSET %d",
						sqlTime(day), sqlTime(day.AddDate(0, 0, 1)), need-1))
					if err != nil {
						return out, err
					}
					if len(rows) > 0 {
						t, ok = parseTime(rows[0]["disbursed_at"], a.zone)
					}
					if ok {
						levelMoments.Lock()
						levelMoments.at[key] = t
						levelMoments.Unlock()
					}
				}
				at = t
			}
			if !at.IsZero() {
				l := DailyLevel{At: at, Level: level}
				if len(out) > 0 {
					l.PrevLevel, l.PrevAt = out[len(out)-1].Level, out[len(out)-1].At
				}
				out = append(out, l)
			}
			next++
		}
	}
	return out, nil
}

// dailyLevelText: «antes 100 al día · nov 2024».
func dailyLevelText(l DailyLevel) string {
	if l.PrevLevel == 0 {
		return "el primer nivel"
	}
	months := []string{"ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"}
	return fmt.Sprintf("antes %s al día · %s %d", thousands(l.PrevLevel), months[l.PrevAt.Month()-1], l.PrevAt.Year())
}
