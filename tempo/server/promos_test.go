package main

import (
	"testing"
	"time"
)

// Los sucesos del día salen de recorrer las ventas en orden: la venta más grande (desde la sexta), el cambio de líder
// (desde la décima) y la ráfaga (8 ventas en 10 minutos).
func TestPromosAt(t *testing.T) {
	zone, _ := time.LoadLocation("America/Bogota")
	day := time.Date(2026, 11, 28, 0, 0, 0, 0, zone)
	now := day.Add(15 * time.Hour)
	m := newMemory(zone, now)
	var batch []Request
	sale := func(id int64, at time.Time, lender int64, amount float64) {
		d := at
		batch = append(batch, Request{ID: id, CreatedAt: at.Add(-time.Minute), DisbursedAt: &d, LenderID: lender, AlliedID: 1, Amount: amount})
	}
	// nueve ventas espaciadas de la entidad 1 (la quinta es la más grande hasta ahí), y después una ráfaga de la 2
	for i := int64(0); i < 9; i++ {
		amount := 1e6
		if i == 4 {
			amount = 5e6
		}
		sale(i+1, day.Add(8*time.Hour+time.Duration(i)*20*time.Minute), 1, amount)
	}
	sale(10, day.Add(12*time.Hour), 2, 9e6) // la décima: la más grande del día
	for i := int64(0); i < 9; i++ {
		sale(11+i, day.Add(12*time.Hour+time.Duration(i+1)*time.Minute), 2, 1e6)
	}
	m.ingest(batch, now)
	count := map[string]int{}
	for _, p := range m.promosAt(now) {
		count[p.Panel]++
	}
	if count["biggest-sale"] != 1 {
		t.Errorf("venta más grande: %d, se esperaba 1 (la de $9 M; la de $5 M fue antes de la sexta)", count["biggest-sale"])
	}
	if count["race-today"] != 1 {
		t.Errorf("cambio de líder: %d, se esperaba 1 (la entidad 2 pasa a la 1 con su décima venta)", count["race-today"])
	}
	if count["heartbeat"] != 1 {
		t.Errorf("ráfaga: %d, se esperaba 1", count["heartbeat"])
	}
	// a las 11, antes de la ráfaga, no hay ninguno
	if early := m.promosAt(day.Add(11 * time.Hour)); len(early) != 0 {
		t.Errorf("a las 11 no debería haber sucesos, hay %d", len(early))
	}
}

func TestShort(t *testing.T) {
	if got := short("Bancolombia - Compra y paga después"); got != "Bancolombia" {
		t.Errorf("short = %q", got)
	}
}
