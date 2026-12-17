package main

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

/*
Un `playground` falso para probar sin tocar el home del equipo: este mismo binario de test, enlazado como

	`playground` en un PATH propio. Con CHAT_FAKE_PLAYGROUND (la ruta de un archivo con UN grupo) contesta `token` y los
	`curl` de listar y de salir, como el home: sale uno por llamada y el grupo se borra cuando queda vacío.
*/
func TestMain(m *testing.M) {
	if state := os.Getenv("CHAT_FAKE_PLAYGROUND"); state != "" {
		os.Exit(fakePlayground(state, os.Args[1:]))
	}
	os.Exit(m.Run())
}

type fakeGroup struct {
	ID      string   `json:"id"`
	Owner   string   `json:"owner"`
	Members []string `json:"members"`
}

const fakeMe = "miguel@creditop.com"

func fakePlayground(state string, args []string) int {
	var g *fakeGroup
	if b, err := os.ReadFile(state); err == nil {
		_ = json.Unmarshal(b, &g)
	}
	out := func(v any) int { _ = json.NewEncoder(os.Stdout).Encode(v); return 0 }
	switch {
	case len(args) > 0 && args[0] == "token":
		payload := base64.RawURLEncoding.EncodeToString([]byte(`{"email":"` + fakeMe + `","exp":9999999999}`))
		os.Stdout.WriteString("x." + payload + ".y\n")
		return 0
	case len(args) > 1 && args[0] == "curl" && strings.HasSuffix(args[1], "/leave"):
		var in struct {
			Agent string `json:"agent"`
		}
		b, _ := io.ReadAll(os.Stdin)
		_ = json.Unmarshal(b, &in)
		who := fakeMe
		if in.Agent != "" {
			who += "/" + in.Agent
		}
		if g == nil || !contains(g.Members, who) {
			out(map[string]string{"error": "no estás en #" + filepath.Base(filepath.Dir(args[1]))})
			return 1
		}
		var rest []string
		for _, m := range g.Members {
			if m != who {
				rest = append(rest, m)
			}
		}
		if len(rest) == 0 {
			_ = os.WriteFile(state, []byte("null"), 0o600)
			return out(map[string]any{"left": who, "group": nil})
		}
		g.Members = rest
		b, _ = json.Marshal(g)
		_ = os.WriteFile(state, b, 0o600)
		return out(map[string]any{"left": who, "group": g})
	case len(args) > 1 && args[0] == "curl" && strings.HasSuffix(args[1], "/api/chat/groups"):
		groups := []fakeGroup{}
		if g != nil {
			mine := false
			for _, m := range g.Members {
				mine = mine || strings.Split(m, "/")[0] == fakeMe
			}
			if mine {
				groups = append(groups, *g)
			}
		}
		return out(map[string]any{"groups": groups})
	}
	os.Stderr.WriteString("playground falso: no sé hacer " + strings.Join(args, " ") + "\n")
	return 2
}

func contains(list []string, s string) bool {
	for _, x := range list {
		if x == s {
			return true
		}
	}
	return false
}

func TestLeaveWithAgents(t *testing.T) {
	self, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	bin := t.TempDir()
	if err := os.Symlink(self, filepath.Join(bin, "playground")); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", bin+string(os.PathListSeparator)+os.Getenv("PATH"))

	cases := []struct {
		name    string
		members []string
		want    leftGroup
		status  int
	}{
		// Lo de #matematicas: vos no, tu agente sí. Antes no salía nadie y el grupo volvía a aparecer.
		{"sólo tu agente adentro", []string{"duncan.estrada@creditop.com", "joel@creditop.com", fakeMe + "/luigi"},
			leftGroup{Left: []string{fakeMe + "/luigi"}, Others: 2}, 0},
		// Lo de #oficina: sólo agentes tuyos. Antes no se podía sacar nunca.
		{"sólo tus agentes", []string{fakeMe + "/luigi", fakeMe + "/wario"},
			leftGroup{Left: []string{fakeMe + "/luigi", fakeMe + "/wario"}, Deleted: true}, 0},
		{"vos, tu agente y otro", []string{fakeMe, "joel@creditop.com", fakeMe + "/luigi"},
			leftGroup{Left: []string{fakeMe, fakeMe + "/luigi"}, Others: 1}, 0},
		{"ni vos ni tus agentes", []string{"joel@creditop.com"}, leftGroup{}, http.StatusNotFound},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			state := filepath.Join(t.TempDir(), "group.json")
			b, _ := json.Marshal(fakeGroup{ID: "demo", Owner: "duncan.estrada@creditop.com", Members: c.members})
			if err := os.WriteFile(state, b, 0o600); err != nil {
				t.Fatal(err)
			}
			t.Setenv("CHAT_FAKE_PLAYGROUND", state)
			got, status, err := leaveWithAgents(context.Background(), "#demo")
			if c.status != 0 {
				if err == nil || status != c.status {
					t.Fatalf("quería el error %d, salió %d (%v)", c.status, status, err)
				}
				return
			}
			if err != nil {
				t.Fatalf("error: %v", err)
			}
			if !reflect.DeepEqual(got, c.want) {
				t.Fatalf("salió %+v, quería %+v", got, c.want)
			}
		})
	}
}
