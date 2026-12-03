package main

import (
	"testing"
	"time"
)

// Los récords por escalones: un récord que supera al anterior por poco no cruza escalón; uno que llega a una cifra
// redonda nueva, sí (los casos son los de la base, 2026-11-28).
func TestLadderStep(t *testing.T) {
	cases := []struct {
		prev, now int
		want      bool
	}{
		{634, 635, false}, // CREDIMOVIL, octubre de 2026: su récord era 634
		{511, 512, false}, // CREDIMOVIL, agosto de 2026: julio ya había pasado los 500
		{488, 512, true},  // llegar a 500 por primera vez
		{410, 697, true},  // 29-oct-2025: primer día con 500 ventas
		{891, 913, false}, // 31-oct-2025: récord del día, pero sin escalón nuevo (750 ya estaba)
		{27389, 32405, true},
	}
	for _, c := range cases {
		if got := ladderStep(c.now) > ladderStep(c.prev); got != c.want {
			t.Errorf("de %d a %d: escalón nuevo = %v, se esperaba %v", c.prev, c.now, got, c.want)
		}
	}
	if s := ladderStep(697); s != 500 {
		t.Errorf("ladderStep(697) = %d, se esperaba 500", s)
	}
	if s := ladderStep(9); s != 0 {
		t.Errorf("ladderStep(9) = %d, se esperaba 0", s)
	}
}

// Los momentos de los hitos sobreviven a un reinicio: se guardan, se vacían los cachés y se vuelven a leer.
func TestMomentsRoundTrip(t *testing.T) {
	dir := t.TempDir()
	openMoments(dir) // sin archivo: no pasa nada
	at := time.Date(2025, 10, 29, 18, 29, 0, 0, time.UTC)
	milestoneCache.Lock()
	milestoneCache.found[125000] = at
	milestoneCache.Unlock()
	recordMoments.Lock()
	recordMoments.at["2025-10-29|500"] = at
	recordMoments.Unlock()
	saveMoments()
	milestoneCache.Lock()
	delete(milestoneCache.found, 125000)
	milestoneCache.Unlock()
	recordMoments.Lock()
	delete(recordMoments.at, "2025-10-29|500")
	recordMoments.Unlock()
	openMoments(dir)
	if got := milestoneCache.found[125000]; !got.Equal(at) {
		t.Errorf("el tope 125.000 volvió como %v, se esperaba %v", got, at)
	}
	if got := recordMoments.at["2025-10-29|500"]; !got.Equal(at) {
		t.Errorf("el escalón del 29-oct volvió como %v, se esperaba %v", got, at)
	}
}
