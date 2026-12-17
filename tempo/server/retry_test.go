package main

import (
	"testing"
	"time"
)

// La espera del reintento crece con los errores seguidos, con techo de 30 min y nunca más que el ritmo de la fuente.
func TestRetryWait(t *testing.T) {
	cases := []struct {
		every time.Duration
		fails int
		want  time.Duration
	}{
		{6 * time.Hour, 1, time.Minute},
		{6 * time.Hour, 2, 2 * time.Minute},
		{6 * time.Hour, 5, 16 * time.Minute},
		{6 * time.Hour, 6, 30 * time.Minute},
		{6 * time.Hour, 40, 30 * time.Minute},
		{10 * time.Minute, 5, 10 * time.Minute},
		{time.Minute, 9, time.Minute},
	}
	for _, c := range cases {
		if got := retryWait(c.every, c.fails); got != c.want {
			t.Errorf("retryWait(%s, %d) = %s; quería %s", c.every, c.fails, got, c.want)
		}
	}
}
