package main

import (
	"encoding/json"
	"testing"
	"time"
)

func bogota(t *testing.T) *time.Location {
	z, err := time.LoadLocation("America/Bogota")
	if err != nil {
		t.Fatal(err)
	}
	return z
}

func at(z *time.Location, hhmm string) time.Time {
	t, _ := time.ParseInLocation("2006-01-02 15:04", "2026-11-26 "+hhmm, z)
	return t
}

func ptr(t time.Time) *time.Time { return &t }

func types(ev []Event) []string {
	out := []string{}
	for _, e := range ev {
		out = append(out, e.Type)
	}
	return out
}

// La consulta se solapa con la anterior: la misma fila dos veces no da dos eventos, y la venta de una solicitud ya
// vista sale una sola vez, cuando aparece su disbursed_at.
func TestIngestDedupesAndEmitsSaleOnce(t *testing.T) {
	z := bogota(t)
	now := at(z, "18:00")
	m := newMemory(z, now)
	m.markSold([]int64{7}, []int64{9})
	first := m.ingest([]Request{{ID: 1, CreatedAt: at(z, "17:50"), LenderID: 7, AlliedID: 9}}, now)
	if got := types(first); len(got) != 1 || got[0] != "request.created" || !first[0].Replay {
		t.Fatalf("primera carga: %v (replay=%v)", got, first[0].Replay)
	}
	again := m.ingest([]Request{{ID: 1, CreatedAt: at(z, "17:50"), LenderID: 7, AlliedID: 9}}, now)
	if len(again) != 0 {
		t.Fatalf("la fila repetida generó %v", types(again))
	}
	sold := m.ingest([]Request{{ID: 1, CreatedAt: at(z, "17:50"), DisbursedAt: ptr(at(z, "17:58")), LenderID: 7, AlliedID: 9}}, now)
	if got := types(sold); len(got) != 1 || got[0] != "sale" || sold[0].Replay {
		t.Fatalf("la venta: %v", got)
	}
	if again := m.ingest([]Request{{ID: 1, CreatedAt: at(z, "17:50"), DisbursedAt: ptr(at(z, "17:58")), LenderID: 7, AlliedID: 9}}, now); len(again) != 0 {
		t.Fatalf("la venta repetida generó %v", types(again))
	}
}

// Una entidad que ya había vendido antes de la ventana no tiene «primera venta»; una que nunca vendió, sí, y una sola vez.
func TestFirstSaleOnlyForNewSellers(t *testing.T) {
	z := bogota(t)
	now := at(z, "18:00")
	m := newMemory(z, now)
	m.setNames(map[int64]string{7: "Addi", 8: "Finandina"}, map[int64]string{9: "Sonría"})
	m.markSold([]int64{7}, []int64{9})
	m.ingest(nil, now) // la primera carga (vacía) ya pasó: lo que sigue es en vivo
	ev := m.ingest([]Request{
		{ID: 1, CreatedAt: at(z, "17:00"), DisbursedAt: ptr(at(z, "17:30")), LenderID: 7, AlliedID: 9},
		{ID: 2, CreatedAt: at(z, "17:10"), DisbursedAt: ptr(at(z, "17:40")), LenderID: 8, AlliedID: 9},
		{ID: 3, CreatedAt: at(z, "17:20"), DisbursedAt: ptr(at(z, "17:50")), LenderID: 8, AlliedID: 9},
	}, now)
	firsts := 0
	for _, e := range ev {
		if e.Type == "first_sale.lender" {
			firsts++
			if e.Lender != "Finandina" || e.RequestID != 2 {
				t.Fatalf("primera venta equivocada: %+v", e)
			}
		}
		if e.Type == "first_sale.merchant" {
			t.Fatalf("Sonría ya vendía: %+v", e)
		}
	}
	if firsts != 1 {
		t.Fatalf("primeras ventas de entidad: %d, quería 1 (%v)", firsts, types(ev))
	}
	// en orden de hora real
	for i := 1; i < len(ev); i++ {
		if ev[i].At.Before(ev[i-1].At) {
			t.Fatalf("eventos fuera de orden: %v", ev)
		}
	}
}

func TestMetricsReadOnlyMemory(t *testing.T) {
	z := bogota(t)
	now := at(z, "18:00")
	m := newMemory(z, now)
	m.markSold([]int64{7}, nil)
	m.ingest([]Request{
		{ID: 1, CreatedAt: at(z, "17:30"), DisbursedAt: ptr(at(z, "17:45")), LenderID: 7},
		{ID: 2, CreatedAt: at(z, "09:00")},
		{ID: 3, CreatedAt: at(z, "09:00").AddDate(0, 0, -1), DisbursedAt: ptr(at(z, "10:00").AddDate(0, 0, -1)), LenderID: 7},
	}, now)
	v := m.metrics(now).Values
	if v["requests_today"] != 2 || v["sales_today"] != 1 || v["requests_last_hour"] != 1 || v["sales_yesterday"] != 1 {
		t.Fatalf("métricas: %v", v)
	}
}

func TestRulesMatchAndOnce(t *testing.T) {
	rs, err := openRules(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	r, err := rs.add(Rule{When: "first-sale", Lender: "finandina", Once: true}, now)
	if err != nil {
		t.Fatal(err)
	}
	if r.Name != "Primera venta de finandina" {
		t.Fatalf("nombre: %q", r.Name)
	}
	ev := []Event{
		{Type: "first_sale.lender", Lender: "Addi", Replay: false},
		{Type: "first_sale.lender", Lender: "Finandina", Replay: true}, // de la carga inicial: no avisa
		{Type: "first_sale.lender", Lender: "Banco Finandina"},
		{Type: "first_sale.lender", Lender: "Finandina"}, // ya se apagó (once)
	}
	got := rs.onEvents(ev)
	if len(got) != 1 || got[0].Rule.Lender != "finandina" {
		t.Fatalf("se cumplió %d veces, quería 1", len(got))
	}
	if rs.all()[0].Enabled {
		t.Fatal("una regla de una vez sigue prendida")
	}
	// sobrevive a reabrir
	again, _ := openRules(rs.path[:len(rs.path)-len("/rules.json")])
	if n := len(again.all()); n != 1 || len(again.all()[0].Fired) != 1 {
		t.Fatalf("no se guardó: %d reglas", n)
	}
}

func TestThresholdOncePerDay(t *testing.T) {
	rs, _ := openRules(t.TempDir())
	if _, err := rs.add(Rule{When: "threshold", Metric: "sales_today", Value: 200}, time.Now()); err != nil {
		t.Fatal(err)
	}
	day := time.Date(2026, 11, 26, 18, 0, 0, 0, time.UTC)
	if got := rs.onMetrics(Metrics{At: day, Values: map[string]float64{"sales_today": 150}}); len(got) != 0 {
		t.Fatal("avisó antes de llegar")
	}
	if got := rs.onMetrics(Metrics{At: day, Values: map[string]float64{"sales_today": 201}}); len(got) != 1 {
		t.Fatal("no avisó al llegar")
	}
	if got := rs.onMetrics(Metrics{At: day.Add(time.Hour), Values: map[string]float64{"sales_today": 230}}); len(got) != 0 {
		t.Fatal("avisó dos veces el mismo día")
	}
	if got := rs.onMetrics(Metrics{At: day.AddDate(0, 0, 1), Values: map[string]float64{"sales_today": 205}}); len(got) != 1 {
		t.Fatal("al otro día no volvió a avisar")
	}
	if _, err := rs.add(Rule{When: "threshold", Metric: "nada", Value: 1}, time.Now()); err == nil {
		t.Fatal("aceptó una métrica que no existe")
	}
}

func TestParseRedashValues(t *testing.T) {
	z := bogota(t)
	tm, ok := parseTime("2026-11-26T18:00:46", z)
	if !ok || tm.Hour() != 18 || tm.Location() != z {
		t.Fatalf("hora: %v %v", tm, ok)
	}
	if _, ok := parseTime(nil, z); ok {
		t.Fatal("nil no es una hora")
	}
	if toInt(json.Number("174")) != 174 || toInt(float64(3)) != 3 || toInt("12.0") != 12 {
		t.Fatal("números de Redash")
	}
}

// El día trae lo que entró ese día y lo que se vendió ese día (aunque haya entrado antes), sin lo de otro día.
func TestDayRows(t *testing.T) {
	z := bogota(t)
	now := at(z, "18:00")
	m := newMemory(z, now)
	m.markSold([]int64{7}, nil)
	m.ingest([]Request{
		{ID: 1, CreatedAt: at(z, "09:00"), LenderID: 7},
		{ID: 2, CreatedAt: at(z, "20:00").AddDate(0, 0, -1), DisbursedAt: ptr(at(z, "10:00")), LenderID: 7},
		{ID: 3, CreatedAt: at(z, "08:00").AddDate(0, 0, -1)},
	}, now)
	today := m.day("today", now)
	if len(today.Requests) != 2 || today.Requests[0].ID != 2 || today.Requests[1].Disbursed != 0 || !today.Requests[1].Lender {
		t.Fatalf("hoy: %+v", today.Requests)
	}
	yesterday := m.day("yesterday", now)
	if len(yesterday.Requests) != 2 || yesterday.Requests[1].Disbursed != 0 {
		t.Fatalf("ayer: %+v", yesterday.Requests)
	}
}

// El ticker: por entidad, las ventas de hoy y las de ayer a esta misma hora (no las de ayer después de esta hora).
func TestTickers(t *testing.T) {
	z := bogota(t)
	now := at(z, "18:00")
	m := newMemory(z, now)
	m.setNames(map[int64]string{7: "Addi"}, map[int64]string{9: "Sonría"})
	m.markSold([]int64{7}, []int64{9})
	m.ingest([]Request{
		{ID: 1, CreatedAt: at(z, "09:00"), DisbursedAt: ptr(at(z, "10:00")), LenderID: 7, AlliedID: 9},
		{ID: 2, CreatedAt: at(z, "09:00").AddDate(0, 0, -1), DisbursedAt: ptr(at(z, "11:00").AddDate(0, 0, -1)), LenderID: 7, AlliedID: 9},
		{ID: 3, CreatedAt: at(z, "09:00").AddDate(0, 0, -1), DisbursedAt: ptr(at(z, "20:00").AddDate(0, 0, -1)), LenderID: 7, AlliedID: 9},
	}, now)
	var addi *Ticker
	for i, tk := range m.metrics(now).Tickers {
		if tk.Kind == "lender" && tk.Name == "Addi" {
			addi = &m.metrics(now).Tickers[i]
		}
	}
	if addi == nil || addi.Today != 1 || addi.Yesterday != 1 || len(addi.Hours) != 24 || addi.Hours[10] != 1 {
		t.Fatalf("Addi: %+v", addi)
	}
}

// Los movers salen de todas, ordenados por diferencia: el que bajó de 5 a 0 va primero entre los que bajan.
func TestMovers(t *testing.T) {
	mv := moversOf(map[string]int{"A": 3, "B": 1, "C": 0}, map[string]int{"A": 1, "B": 2, "C": 5}, nil, false)
	if len(mv.Up) != 1 || mv.Up[0].Name != "A" || len(mv.Down) != 2 || mv.Down[0].Name != "C" {
		t.Fatalf("movers: %+v", mv)
	}
}

// Contra lo normal: el que suele vender a esta hora y hoy no lleva nada entra entre los que bajan, aunque no esté en
// los de hoy ni en los de ayer; una diferencia de menos de media venta no cuenta.
func TestMoversAgainstNormal(t *testing.T) {
	today := map[string]int{"A": 4, "B": 2}
	normal := map[string]float64{"A": 1.5, "B": 1.75, "D": 6}
	mv := moversOf(today, map[string]int{"A": 9}, normal, true)
	if len(mv.Up) != 1 || mv.Up[0].Name != "A" || mv.Up[0].Base != 1.5 {
		t.Fatalf("suben: %+v", mv.Up)
	}
	if len(mv.Down) != 1 || mv.Down[0].Name != "D" || mv.Down[0].Base != 6 {
		t.Fatalf("bajan: %+v", mv.Down)
	}
}

// La curva del día: acumulada, hoy hasta el tramo en curso y ayer entero.
func TestIntraday(t *testing.T) {
	z := bogota(t)
	now := at(z, "10:07")
	m := newMemory(z, now)
	m.markSold([]int64{7}, nil)
	m.ingest([]Request{
		{ID: 1, CreatedAt: at(z, "08:00"), DisbursedAt: ptr(at(z, "08:20")), LenderID: 7},
		{ID: 2, CreatedAt: at(z, "09:00"), DisbursedAt: ptr(at(z, "09:50")), LenderID: 7},
		{ID: 3, CreatedAt: at(z, "09:00").AddDate(0, 0, -1), DisbursedAt: ptr(at(z, "20:00").AddDate(0, 0, -1)), LenderID: 7},
	}, now)
	in := m.metrics(now).Intraday
	if len(in.Today) != 41 || in.Today[33] != 1 || in.Today[39] != 2 || in.Today[40] != 2 {
		t.Fatalf("hoy: %d tramos, %v", len(in.Today), in.Today[30:])
	}
	if len(in.Yesterday) != 96 || in.Yesterday[79] != 0 || in.Yesterday[80] != 1 || in.Yesterday[95] != 1 {
		t.Fatalf("ayer: %v", in.Yesterday[78:82])
	}
}

// El índice: hoy contra lo normal (el mismo día de la semana, normal.go), a la misma hora.
func TestDayIndex(t *testing.T) {
	z := bogota(t)
	now := at(z, "10:07") // tramo 40
	pace := map[string][]int{}
	for k, n := range []int{8, 12} { // hace 1 y 2 semanas: 8 y 12 ventas antes de las 10, en el tramo 32
		d := now.AddDate(0, 0, -7*(k+1)).Format("2006-01-02")
		pace[d] = make([]int, 96)
		pace[d][32] = n
	}
	pace[now.AddDate(0, 0, -1).Format("2006-01-02")] = make([]int, 96) // otro día de la semana: no cuenta
	todayCum := make([]int, 41)
	for i := 33; i < 41; i++ {
		todayCum[i] = 15
	}
	pd := &PaceDetail{From: startOfDay(now).AddDate(0, 0, -14), Days: 14} // el ritmo cubre esas dos semanas
	ix := dayIndex(pace, pd, todayCum, now)
	if ix == nil || len(ix.Days) != 2 || ix.Base != 10 || ix.Value != 150 || ix.Series[0] != -1 || ix.Series[31] != -1 {
		t.Fatalf("índice: %+v", ix)
	}
}

// Las primeras ventas para cualquier fecha: las de la lista se suman hasta ese momento, sin repetir las que vio la memoria.
func TestFirstsAt(t *testing.T) {
	z, _ := time.LoadLocation("America/Bogota")
	d := func(s string) time.Time { x, _ := time.ParseInLocation("2006-01-02", s, z); return x }
	all := []FirstSale{
		{Type: "first_sale.merchant", Name: "Wifiredes", At: d("2026-11-26")},
		{Type: "first_sale.lender", Name: "Crediteame", At: d("2026-11-20")},
		{Type: "first_sale.merchant", Name: "Corona", At: d("2024-12-09")},
	}
	mem := []Event{{Type: "first_sale.merchant", Lender: "Bancolombia", Merchant: "Wifiredes", At: d("2026-11-26")}}
	got := firstsAt(mem, all, d("2026-11-27"))
	if len(got) != 3 || got[0].Merchant != "Wifiredes" {
		t.Fatalf("hoy: %+v", got)
	}
	old := firstsAt(nil, all, d("2024-12-13"))
	if len(old) != 1 || old[0].Merchant != "Corona" {
		t.Fatalf("en 2024: %+v", old)
	}
}

// Lo normal: el mismo día de la semana en el mes en curso y el anterior, dentro de lo que cubre el ritmo. El sábado
// 28-nov-2026 son los 8 sábados de octubre y noviembre; un sábado que el ritmo no cubre no cuenta.
func TestNormalDays(t *testing.T) {
	z := bogota(t)
	now := time.Date(2026, 11, 28, 9, 2, 0, 0, z)
	pd := &PaceDetail{From: startOfDay(now).AddDate(0, 0, -95), Days: 95}
	got := normalDays(pd, now)
	if len(got) != 8 || got[0] != "2026-11-21" || got[7] != "2026-10-03" {
		t.Fatalf("días: %v", got)
	}
	short := &PaceDetail{From: startOfDay(now).AddDate(0, 0, -20), Days: 20}
	if got := normalDays(short, now); len(got) != 2 {
		t.Fatalf("con 20 días de ritmo: %v", got)
	}
	// hasta esta hora: los tramos enteros y la parte del que corre (9:02 = 2 de los 15 minutos del tramo 36)
	sl := make([]int, 96)
	sl[30], sl[36] = 4, 15
	if v := upToNow(sl, now); v != 6 {
		t.Fatalf("hasta las 9:02: %v", v)
	}
}

// El récord a esta hora: hasta el minuto anterior, el mayor de todos los minutos hasta ahí; sólo para el día de hoy.
func TestRecordAtHour(t *testing.T) {
	z := bogota(t)
	rc := &RecordCurve{Of: "2026-11-28"}
	rc.Minute[585] = RecordAtHour{N: 63, Day: "2026-02-26"} // 9:45
	rc.Minute[588] = RecordAtHour{N: 89, Day: "2026-02-09"} // 9:48
	for m := 1; m < 1440; m++ {
		if rc.Minute[m-1].N > rc.Minute[m].N {
			rc.Minute[m] = rc.Minute[m-1]
		}
	}
	if r := recordAtHour(rc, time.Date(2026, 11, 28, 9, 48, 30, 0, z)); r == nil || r.N != 63 {
		t.Fatalf("a las 9:48 (hasta las 9:47): %+v", r)
	}
	if r := recordAtHour(rc, time.Date(2026, 11, 28, 9, 49, 0, 0, z)); r == nil || r.N != 89 || r.Day != "2026-02-09" {
		t.Fatalf("a las 9:49: %+v", r)
	}
	if r := recordAtHour(rc, time.Date(2026, 11, 27, 9, 49, 0, 0, z)); r != nil {
		t.Fatalf("otro día no tiene récord: %+v", r)
	}
}
