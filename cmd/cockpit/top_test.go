package main

import (
	"testing"
	"time"
)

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

func TestIdleToNotify(t *testing.T) {
	now := time.Now()
	day := int64(24 * time.Hour / time.Millisecond)
	list := []topIdle{
		{Name: "vite", Kind: "process", Group: "legacy-application", ForMs: 10 * day},
		{Name: "redis", Kind: "container", Group: "Docker", ForMs: 1 * day}, // todavía no
		{Name: "mock", Kind: "process", Group: "harness", ForMs: 4 * day},
	}
	out, sent := idleToNotify(list, map[string]int64{}, now)
	if len(out) != 2 || out[0].Name != "vite" || len(sent) != 2 {
		t.Fatalf("primera vez: %v %v", out, sent)
	}
	// La hora siguiente: ya avisado, no se repite.
	if out2, _ := idleToNotify(list, sent, now.Add(time.Hour)); len(out2) != 0 {
		t.Fatalf("se repitió: %v", out2)
	}
	// A la semana, si sigue: otra vez. Y lo que se apagó se olvida.
	out3, sent3 := idleToNotify(list[:1], sent, now.Add(8*24*time.Hour))
	if len(out3) != 1 || len(sent3) != 1 {
		t.Fatalf("a la semana: %v %v", out3, sent3)
	}
	if title, _ := idleNoticeText(out); title != "2 cosas llevan días sin uso" {
		t.Fatalf("título: %q", title)
	}
}
