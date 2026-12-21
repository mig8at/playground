package main

import (
	"testing"

	"creditop/my-tools/connectors/slack"
)

func TestSlackText(t *testing.T) {
	names := func(id string) string {
		if id == "U1" {
			return "Ana"
		}
		return ""
	}
	cases := map[string]string{
		"hola <@U1>, mirá esto":                     "hola @Ana, mirá esto",
		"<@U9> sin nombre":                          "@U9 sin nombre",
		"en <#C1|general> y <!here>":                "en #general y @here",
		"<https://x.co/a|el PR> y <https://x.co/b>": "[el PR](https://x.co/a) y https://x.co/b",
		"a &lt; b &amp;&amp; c &gt; d":              "a < b && c > d",
		"<!subteam^S1|@backend> ojo":                "@backend ojo",
		"<mailto:a@b.co|a@b.co>":                    "a@b.co",
	}
	for in, want := range cases {
		if got := slackText(in, names); got != want {
			t.Errorf("slackText(%q) = %q, quería %q", in, got, want)
		}
	}
}

func TestSlackReadNeverGoesBack(t *testing.T) {
	s := &slackStore{people: map[string]*slack.Profile{}}
	s.data.Mentions = []slackMention{{ID: "C/1.0", TS: "1.000100"}, {ID: "C/2.0", TS: "2.000100"}}
	s.markRead("2.000100")
	s.markRead("1.000100")
	if s.data.ReadTS != "2.000100" {
		t.Fatalf("la marca volvió atrás: %s", s.data.ReadTS)
	}
	if v := s.view(); v.Unread != 0 {
		t.Fatalf("sin leer = %d, quería 0", v.Unread)
	}
	s.data.ReadTS = "1.000100"
	if v := s.view(); v.Unread != 1 {
		t.Fatalf("sin leer = %d, quería 1", v.Unread)
	}
}
