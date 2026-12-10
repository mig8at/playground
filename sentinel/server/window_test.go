package main

import (
	"math/rand"
	"testing"
	"time"
)

// windowByStep: la cuenta como se hacía antes, un paso de 5 minutos por vez y la fecha formateada en cada uno. Es la
// vara de `window`: lenta, pero dice lo mismo sin atajos.
func windowByStep(m map[string]*[bucketsPerDay]int, to time.Time, minutes int) int {
	n := 0
	for t := to.Add(-time.Duration(minutes) * time.Minute); t.Before(to); t = t.Add(5 * time.Minute) {
		if arr := m[t.Format("2006-01-02")]; arr != nil {
			n += arr[bucketOf(t)]
		}
	}
	return n
}

// windowFixture: diez días seguidos con datos y un hueco (un día sin guardar), para que la ventana cruce medianoches
// con y sin datos del otro lado.
func windowFixture(r *rand.Rand) (map[string]*[bucketsPerDay]int, time.Time) {
	first := time.Date(2026, 11, 28, 0, 0, 0, 0, bogota)
	m := map[string]*[bucketsPerDay]int{}
	for d := 0; d < 10; d++ {
		if d == 4 {
			continue
		}
		arr := &[bucketsPerDay]int{}
		for b := range arr {
			arr[b] = r.Intn(50)
		}
		m[first.AddDate(0, 0, d).Format("2006-01-02")] = arr
	}
	return m, first
}

func TestWindowMatchesStepByStep(t *testing.T) {
	r := rand.New(rand.NewSource(1))
	m, first := windowFixture(r)
	// Los bordes que importan: nada, menos de un paso, una hora, justo un día, más de un día y lo que no es múltiplo de 5.
	sizes := []int{-5, 0, 1, 4, 5, 7, 60, 180, 1439, 1440, 1445, 3000}
	for i := 0; i < 20000; i++ {
		// Cualquier minuto y segundo: la ventana no siempre termina en un tramo redondo.
		to := first.Add(time.Duration(r.Intn(11*24*3600)) * time.Second)
		minutes := sizes[r.Intn(len(sizes))]
		if got, want := window(m, to, minutes), windowByStep(m, to, minutes); got != want {
			t.Fatalf("window(%s, %d) = %d; paso a paso da %d", to.Format("2006-01-02 15:04:05"), minutes, got, want)
		}
	}
}

func BenchmarkWindow(b *testing.B) {
	m, first := windowFixture(rand.New(rand.NewSource(1)))
	to := first.AddDate(0, 0, 3).Add(30 * time.Minute) // cruza la medianoche
	b.Run("now", func(b *testing.B) {
		for i := 0; i < b.N; i++ {
			window(m, to, 60)
		}
	})
	b.Run("stepByStep", func(b *testing.B) {
		for i := 0; i < b.N; i++ {
			windowByStep(m, to, 60)
		}
	})
}
