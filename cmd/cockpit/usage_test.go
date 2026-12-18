package main

import (
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"
)

// commandKey agrupa lo que corre Claude por lo que importa: el target de make, el CLI de bin/ y su subcomando, el
// programa y su subcomando; lo de antes (cd, variables) no cuenta.
func TestCommandKey(t *testing.T) {
	cases := map[string]string{
		"make tablero-naming  — chequear nombres":                      "make tablero-naming",
		"cd /x && make --no-print-directory harness-case TARGET=local": "make harness-case",
		"TARGET=qa bin/pg sql --target qa --query 'x'":                 "bin/pg sql",
		"/Users/m/my-tools/bin/cockpit status --json":                  "bin/cockpit status",
		"bin/chat send '#oficina' hola":                                "bin/chat send",
		"git commit -q -m 'x' -- a b":                                  "git commit",
		"go test ./chat/server":                                        "go test",
		"grep -n foo bar | head -3":                                    "grep",
		"cd /x":                                                        "Bash",
		"grep -n x f; pytho…":                                          "grep …",
		"he…":                                                          "Bash …",
	}
	for in, want := range cases {
		if got := commandKey("Bash", in); got != want {
			t.Errorf("commandKey(%q) = %q, quiero %q", in, got, want)
		}
	}
	if got := commandKey("Read", "chat/CLAUDE.md"); got != "Read" {
		t.Errorf("Read: %q", got)
	}
}

// readUsage lee sólo el período pedido, de los archivos por día, y en orden.
func TestReadUsage(t *testing.T) {
	dir := t.TempDir()
	now := time.Now()
	old := now.AddDate(0, 0, -40)
	write := func(at time.Time, lines ...string) {
		name := filepath.Join(dir, at.UTC().Format("2006-01-02")+".jsonl")
		f, err := os.OpenFile(name, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644)
		if err != nil {
			t.Fatal(err)
		}
		f.WriteString(strings.Join(lines, "\n") + "\n")
		f.Close()
	}
	ms := func(t time.Time) string { return strconv.FormatInt(t.UnixMilli(), 10) }
	write(old, `{"t":"view","app":"tempo","at":`+ms(old)+`,"sec":60}`)
	write(now, `{"t":"view","app":"chat","at":`+ms(now.Add(-time.Minute))+`,"sec":30}`,
		`roto`,
		`{"t":"tool","app":"tablero","tool":"Bash","text":"make tasks","at":`+ms(now.Add(-2*time.Minute))+`,"ms":1500,"ok":false}`)
	got := readUsage(dir, now.AddDate(0, 0, -30))
	if len(got) != 2 {
		t.Fatalf("quiero 2 sucesos del período (el de hace 40 días y la línea rota afuera), hubo %d: %+v", len(got), got)
	}
	if got[0].T != "tool" || got[1].App != "chat" {
		t.Errorf("no vienen en orden: %+v", got)
	}
	if got[0].OK == nil || *got[0].OK {
		t.Errorf("el ok=false se perdió")
	}
}
