package main

import (
	"testing"
	"time"
)

// `bin/tempo events` pone la fecha delante de un evento que no es de hoy: sólo con la hora no se sabía cuándo fue.
func TestEventClockShowsTheDateWhenNotToday(t *testing.T) {
	z, err := time.LoadLocation("America/Bogota")
	if err != nil {
		t.Skip("sin la zona de Bogotá")
	}
	now := time.Date(2026, 12, 12, 17, 0, 0, 0, z)
	if got := eventClock(time.Date(2026, 12, 12, 14, 25, 3, 0, z), now); got != "14:25:03" {
		t.Fatalf("hoy: %q", got)
	}
	if got := eventClock(time.Date(2026, 12, 11, 13, 53, 0, 0, z), now); got != "11/12 13:53:00" {
		t.Fatalf("ayer: %q", got)
	}
}
