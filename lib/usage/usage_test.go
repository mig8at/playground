package usage

import "testing"

// CommandKey agrupa por lo que importa (el target de make, el CLI de bin/ y su subcomando, el programa y su
// subcomando) y nunca devuelve los argumentos: pueden traer una clave.
func TestCommandKey(t *testing.T) {
	cases := map[string]string{
		"make tablero-naming": "make tablero-naming",
		"cd /x && make --no-print-directory harness-case TARGET=local": "make harness-case",
		"TARGET=qa bin/pg sql --target qa --query 'x'":                 "bin/pg sql",
		"/Users/m/my-tools/bin/cockpit status --json":                  "bin/cockpit status",
		"../bin/cockpit apps >/dev/null":                               "bin/cockpit apps",
		"bin/pg vault run --ring r -- curl -H 'Authorization: x'":      "bin/pg vault",
		"time go test ./chat/server":                                   "go test",
		"export TOKEN=abc123 && git push":                              "git push",
		"grep -n foo bar | head -3":                                    "grep",
		"$R prueba /bin/sleep 30":                                      "",
		"cd /x":                                                        "",
		"/usr/bin/make -C x build":                                     "make build",
	}
	for in, want := range cases {
		if got := CommandKey(in); got != want {
			t.Errorf("CommandKey(%q) = %q, quiero %q", in, got, want)
		}
	}
}
