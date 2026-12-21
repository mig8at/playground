package lock

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Las constantes que se repiten del harness tienen que ser las suyas: si egress.ts cambia el nombre del sumidero o su
// IP, el candado miraría otra cosa y diría «cerrado» sobre un sumidero que no existe.
func TestConstantsMatchTheHarness(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join("..", "..", "harness", "pkg", "egress.ts"))
	if err != nil {
		t.Fatal(err)
	}
	src := string(raw)
	for _, want := range []string{
		"export const SINK = '" + Sink + "'",
		"export const NET = '" + Network + "'",
		"export const SINK_IP = '" + SinkIP + "'",
		"const MARK = '" + Mark + "'",
	} {
		if !strings.Contains(src, want) {
			t.Errorf("harness/pkg/egress.ts ya no dice %q", want)
		}
	}
	cfgRaw, err := os.ReadFile(filepath.Join("..", "..", "harness", "egress", "config.json"))
	if err != nil {
		t.Fatal(err)
	}
	var cfg struct {
		Containers []string `json:"containers"`
	}
	if err := json.Unmarshal(cfgRaw, &cfg); err != nil {
		t.Fatal(err)
	}
	found := false
	for _, c := range cfg.Containers {
		found = found || c == Container
	}
	if !found {
		t.Errorf("harness/egress/config.json no vigila %s", Container)
	}
}

func TestResolvSealed(t *testing.T) {
	cases := []struct {
		name string
		rc   string
		ok   bool
	}{
		{"sólo el sumidero", Mark + "\nnameserver " + SinkIP + "\noptions ndots:0 timeout:1 attempts:2\n", true},
		{"con el respaldo del modo vigía", Mark + "\nnameserver " + SinkIP + "\nnameserver 127.0.0.11\n", false},
		{"el de Docker", "nameserver 127.0.0.11\noptions ndots:0\n", false},
		{"marcado sin nameserver", Mark + "\noptions ndots:0\n", false},
	}
	for _, c := range cases {
		if ok, why := ResolvSealed(c.rc); ok != c.ok {
			t.Errorf("%s: dio %v (%s), se esperaba %v", c.name, ok, why, c.ok)
		}
	}
}

// fake arma un ambiente donde todo está bien; cada caso le rompe una cosa.
type fake struct {
	target   string
	egress   string
	resolv   string
	health   int
	files    map[string]string
	ctrEnv   string
	egressOK bool
}

func healthy() *fake {
	return &fake{
		egress:   `{"sink":true,"mode":"seal","containers":[{"name":"` + Container + `","running":true,"watched":true}]}`,
		resolv:   Mark + "\nnameserver " + SinkIP + "\noptions ndots:0\n",
		health:   200,
		egressOK: true,
		files: map[string]string{
			"/r/harness/egress/config.json":       `{"containers":["` + Container + `"],"seal_allow":[]}`,
			"/r/harness/.runs/egress/config.json": `{"seal_allow":[]}`,
			"/r/harness/.mimic.json":              `{"use":"local"}`,
			"/b/.env":                             "DB_CONNECTION=mysql\nDB_HOST=mysql\nDB_DATABASE=creditop\nAGIL_URL=http://host.docker.internal:8131/local/agil\n",
		},
	}
}

func (f *fake) env() Env {
	return Env{
		Root: "/r", BackendDir: "/b",
		Getenv: func(k string) string {
			if k == "E2E_TARGET" {
				return f.target
			}
			return ""
		},
		ReadFile: func(p string) ([]byte, error) {
			if s, ok := f.files[p]; ok {
				return []byte(s), nil
			}
			return nil, os.ErrNotExist
		},
		Run: func(_ context.Context, name string, args ...string) (string, error) {
			if strings.HasSuffix(name, "egress") {
				if !f.egressOK {
					return "", errors.New("node no está")
				}
				return f.egress, nil
			}
			if name == "docker" && len(args) > 2 && args[2] == "cat" {
				return f.resolv, nil
			}
			if name == "docker" {
				return f.ctrEnv, nil
			}
			return "", errors.New("comando inesperado: " + name)
		},
		Status: func(context.Context, string) (int, error) { return f.health, nil },
	}
}

func checkOf(s State, id string) Check {
	for _, c := range s.Checks {
		if c.ID == id {
			return c
		}
	}
	return Check{}
}

func TestHealthyLabIsSealed(t *testing.T) {
	s := Evaluate(context.Background(), healthy().env())
	if !s.Sealed {
		for _, c := range s.Checks {
			t.Logf("%s ok=%v %s", c.ID, c.OK, c.Detail)
		}
		t.Fatal("con todo en orden el candado tendría que estar cerrado")
	}
	if len(s.Checks) != 5 {
		t.Fatalf("son cinco condiciones, salieron %d", len(s.Checks))
	}
}

// Cada condición que falla abre el candado, y lo dice en la suya. Es la propiedad que importa: un candado que dice
// «cerrado» cuando algo puede salir es peor que no tenerlo.
func TestEachBrokenConditionOpensTheLock(t *testing.T) {
	cases := []struct {
		name   string
		id     string
		break_ func(f *fake)
	}{
		{"E2E_TARGET de otro ambiente", "target", func(f *fake) { f.target = "dev" }},
		{"el sumidero apagado", "sink", func(f *fake) { f.egress = strings.Replace(f.egress, `"sink":true`, `"sink":false`, 1) }},
		{"el sumidero en vigía", "sink", func(f *fake) { f.egress = strings.Replace(f.egress, `"mode":"seal"`, `"mode":"watch"`, 1) }},
		{"una excepción en seal_allow", "sink", func(f *fake) {
			f.files["/r/harness/egress/config.json"] = `{"seal_allow":["api.twilio.com"]}`
		}},
		{"una excepción sólo en el config del sumidero", "sink", func(f *fake) {
			f.files["/r/harness/.runs/egress/config.json"] = `{"seal_allow":["api.twilio.com"]}`
		}},
		{"la consola del sumidero no contesta", "sink", func(f *fake) { f.egressOK = false }},
		{"el backend sin mirar", "backend", func(f *fake) {
			f.egress = strings.Replace(f.egress, `"watched":true`, `"watched":false`, 1)
		}},
		{"el backend apagado", "backend", func(f *fake) {
			f.egress = strings.Replace(f.egress, `"running":true`, `"running":false`, 1)
		}},
		{"el DNS de respaldo de Docker", "backend", func(f *fake) { f.resolv += "nameserver 127.0.0.11\n" }},
		{"el Mimic desplegado elegido", "mimic", func(f *fake) { f.files["/r/harness/.mimic.json"] = `{"use":"deployed"}` }},
		{"el Mimic de la Mac no contesta", "mimic", func(f *fake) { f.health = 0 }},
		{"una variable al Mimic desplegado", "mimic", func(f *fake) {
			f.files["/b/.env"] += "TUSDATOS_URL=https://mimic.creditop.com/qa/tusdatos\n"
		}},
		{"la base de otro lado", "database", func(f *fake) {
			f.files["/b/.env"] = strings.Replace(f.files["/b/.env"], "DB_HOST=mysql", "DB_HOST=inertia-development.cluster.rds.amazonaws.com", 1)
		}},
		{"DATABASE_URL en el .env", "database", func(f *fake) { f.files["/b/.env"] += "DATABASE_URL=mysql://x\n" }},
		{"DB_HOST del contenedor le gana al .env", "database", func(f *fake) { f.ctrEnv = "DB_HOST=10.0.0.5" }},
		{"DB_URL en el contenedor", "database", func(f *fake) { f.ctrEnv = "DB_URL=(set)" }},
		{"una base que no es del laboratorio", "database", func(f *fake) {
			f.files["/b/.env"] = strings.Replace(f.files["/b/.env"], "DB_DATABASE=creditop", "DB_DATABASE=inertia", 1)
		}},
		{"DB_DATABASE del contenedor le gana al .env", "database", func(f *fake) { f.ctrEnv = "DB_DATABASE=otra" }},
	}
	for _, c := range cases {
		f := healthy()
		c.break_(f)
		s := Evaluate(context.Background(), f.env())
		if s.Sealed {
			t.Errorf("%s: el candado quedó cerrado", c.name)
		}
		if got := checkOf(s, c.id); got.OK {
			t.Errorf("%s: la condición %s dio bien", c.name, c.id)
		} else if got.Detail == "" {
			t.Errorf("%s: la condición %s falló sin decir por qué", c.name, c.id)
		}
	}
}

func TestSameIgnoresTheTime(t *testing.T) {
	a := Evaluate(context.Background(), healthy().env())
	b := a
	b.At = "otra hora"
	if !Same(a, b) {
		t.Error("dos estados iguales con otra hora tendrían que ser el mismo")
	}
	f := healthy()
	f.target = "qa"
	if Same(a, Evaluate(context.Background(), f.env())) {
		t.Error("un estado con una condición rota no es el mismo")
	}
}

func TestReadEnvFile(t *testing.T) {
	env := Env{ReadFile: func(string) ([]byte, error) {
		return []byte("# comentario\nA=1\nexport B=\"dos\"\nC='tres'\n\nD=con=igual\n"), nil
	}}
	got, err := ReadEnvFile(env, "x")
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]string{"A": "1", "B": "dos", "C": "tres", "D": "con=igual"}
	for k, v := range want {
		if got[k] != v {
			t.Errorf("%s: %q, se esperaba %q", k, got[k], v)
		}
	}
}
