package main

// TRES MOMENTOS MÁS SACADOS DE LA BASE (Miguel, 2026-11-27: «sigue mirando cuáles más encajan como momentos»):
//   - Los TOPES DE CADA ENTIDAD: cuando una entidad llega a 100, 500, 1.000, 2.500, 5.000, 10.000 ventas en su historia,
//     y después cada 5.000 (los mismos de los comercios). ~1,5 s.
//   - El MES RÉCORD DE UN COMERCIO: el mes en que un comercio vende más que en cualquier mes anterior suyo (si su mejor mes
//     ya pasaba las 50 ventas, para que no salte cada comercio chico). El momento es la venta que lo rompió: la número
//     «récord anterior + 1» de ese mes. ~1,5 s.
//   - Una NUEVA ALIANZA: la primera venta de una entidad en un comercio, cuando ni el comercio ni la entidad son nuevos
//     (esas ya son «primera venta de un comercio» y «de una entidad»). ~1,5 s.
//
// Medido el 2026-11-27 en prod: 90 topes de entidad (Credi Free llegó a 500 el 24-nov); entre 2 y 5 meses récord de
// comercio por mes (Motai pasó sus 88 de enero hoy a las 17:28); 249 alianzas nuevas, 7 en noviembre (BodyBrite con
// Welli el 25-nov).

import (
	"fmt"
	"sort"
	"strings"
	"time"
)

// LenderMilestone: una entidad, el tope y el momento de la venta que lo alcanzó.
type LenderMilestone struct {
	Name string    `json:"name"`
	N    int       `json:"n"`
	At   time.Time `json:"at"`
}

func loadLenderMilestones(a *app) ([]LenderMilestone, error) {
	in := make([]string, len(merchantSteps))
	for i, n := range merchantSteps {
		in[i] = fmt.Sprint(n)
	}
	rows, err := a.rows(fmt.Sprintf(`SELECT l.name, x.rn, x.disbursed_at FROM (SELECT lender_id, disbursed_at,
		ROW_NUMBER() OVER (PARTITION BY lender_id ORDER BY disbursed_at, id) AS rn FROM user_requests WHERE disbursed_at IS NOT NULL) x
		JOIN lenders l ON l.id = x.lender_id WHERE x.rn IN (%s)`, strings.Join(in, ",")))
	if err != nil {
		return nil, err
	}
	out := make([]LenderMilestone, 0, len(rows))
	for _, r := range rows {
		name, _ := r["name"].(string)
		if t, ok := parseTime(r["disbursed_at"], a.zone); ok && name != "" {
			out = append(out, LenderMilestone{Name: name, N: int(toFloat(r["rn"])), At: t})
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].At.Before(out[j].At) })
	return out, nil
}

// MerchantMonthRecord: un comercio rompió su mejor mes. N es la venta que lo rompió (récord anterior + 1), Prev el récord
// que superó y PrevMonth de qué mes era.
type MerchantMonthRecord struct {
	Name      string    `json:"name"`
	Month     time.Time `json:"month"`
	N         int       `json:"n"`
	Prev      int       `json:"prev"`
	PrevMonth time.Time `json:"prevMonth"`
	At        time.Time `json:"at"`
}

func loadMerchantMonthRecords(a *app) ([]MerchantMonthRecord, error) {
	rows, err := a.rows(`WITH s AS (SELECT u.id, u.allied_id, u.disbursed_at, DATE_FORMAT(u.disbursed_at, '%Y-%m') AS m FROM user_requests u WHERE u.disbursed_at IS NOT NULL),
		mc AS (SELECT allied_id, m, COUNT(*) AS c FROM s GROUP BY allied_id, m),
		mr AS (SELECT allied_id, m, c, MAX(c) OVER (PARTITION BY allied_id ORDER BY m ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS prev FROM mc),
		st AS (` + ladderSQL(milestoneMinMonthPrev) + `),
		hit AS (SELECT mr.allied_id, mr.m, mr.prev, MAX(st.s) AS s FROM mr JOIN st ON st.s > mr.prev AND st.s <= mr.c WHERE mr.prev IS NOT NULL GROUP BY mr.allied_id, mr.m, mr.prev),
		pm AS (SELECT hit.allied_id, hit.m, (SELECT MAX(m2.m) FROM mc m2 WHERE m2.allied_id = hit.allied_id AND m2.m < hit.m AND m2.c = hit.prev) AS prev_m FROM hit),
		r AS (SELECT s.allied_id, s.m, s.disbursed_at, ROW_NUMBER() OVER (PARTITION BY s.allied_id, s.m ORDER BY s.disbursed_at, s.id) AS rn FROM s)
		SELECT a.name, hit.m, hit.prev, hit.s, pm.prev_m, r.disbursed_at FROM hit JOIN pm ON pm.allied_id = hit.allied_id AND pm.m = hit.m
		JOIN r ON r.allied_id = hit.allied_id AND r.m = hit.m AND r.rn = hit.s JOIN allieds a ON a.id = hit.allied_id
		WHERE ` + notTestMerchant)
	if err != nil {
		return nil, err
	}
	out := make([]MerchantMonthRecord, 0, len(rows))
	for _, r := range rows {
		name, _ := r["name"].(string)
		monthText, _ := r["m"].(string)
		prevMonth, _ := r["prev_m"].(string)
		m, err1 := time.ParseInLocation("2006-01", monthText, a.zone)
		pm, _ := time.ParseInLocation("2006-01", prevMonth, a.zone)
		if t, ok := parseTime(r["disbursed_at"], a.zone); ok && name != "" && err1 == nil {
			out = append(out, MerchantMonthRecord{Name: name, Month: m, N: int(toFloat(r["s"])), Prev: int(toFloat(r["prev"])), PrevMonth: pm, At: t})
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].At.Before(out[j].At) })
	return out, nil
}

// el texto de un mes récord de comercio: «su mejor mes era 488, de jul 2026»
func merchantRecordText(r MerchantMonthRecord) string {
	if r.PrevMonth.IsZero() {
		return fmt.Sprintf("su mejor mes era %s", thousands(r.Prev))
	}
	return fmt.Sprintf("su mejor mes era %s, de %s %d", thousands(r.Prev), spanishMonths[r.PrevMonth.Month()-1][:3], r.PrevMonth.Year())
}

// Alliance: la primera venta de una entidad en un comercio.
type Alliance struct {
	Merchant string    `json:"merchant"`
	Lender   string    `json:"lender"`
	At       time.Time `json:"at"`
}

func loadAlliances(a *app) ([]Alliance, error) {
	rows, err := a.rows(`WITH s AS (SELECT u.allied_id, u.lender_id, u.disbursed_at,
		ROW_NUMBER() OVER (PARTITION BY u.allied_id, u.lender_id ORDER BY u.disbursed_at, u.id) AS rp,
		ROW_NUMBER() OVER (PARTITION BY u.allied_id ORDER BY u.disbursed_at, u.id) AS ra,
		ROW_NUMBER() OVER (PARTITION BY u.lender_id ORDER BY u.disbursed_at, u.id) AS rl FROM user_requests u WHERE u.disbursed_at IS NOT NULL)
		SELECT a.name AS merchant, l.name AS lender, s.disbursed_at FROM s JOIN allieds a ON a.id = s.allied_id JOIN lenders l ON l.id = s.lender_id
		WHERE s.rp = 1 AND s.ra > 1 AND s.rl > 1 AND ` + notTestMerchant)
	if err != nil {
		return nil, err
	}
	out := make([]Alliance, 0, len(rows))
	for _, r := range rows {
		m, _ := r["merchant"].(string)
		l, _ := r["lender"].(string)
		if t, ok := parseTime(r["disbursed_at"], a.zone); ok && m != "" && l != "" {
			out = append(out, Alliance{Merchant: m, Lender: l, At: t})
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].At.Before(out[j].At) })
	return out, nil
}
