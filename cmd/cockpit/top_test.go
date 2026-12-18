package main

import "testing"

func TestAgo(t *testing.T) {
	cases := map[int64]string{
		40 * 60_000:       "40 min",
		3 * 3_600_000:     "3 h",
		47 * 3_600_000:    "47 h",
		10 * 86_400_000:   "10 d",
		17*86_400_000 + 1: "17 d",
	}
	for ms, want := range cases {
		if got := ago(ms); got != want {
			t.Errorf("ago(%d) = %q, quería %q", ms, got, want)
		}
	}
}
