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
		// 2026-12-18: lo que pesa en todo el comando, no la primera palabra
		"for c in a b; do docker stop $c; done":                                                        "docker stop",
		"t() { python3 -c 'import time;print(time.time())'; }; a=$(t); make harness-case TARGET=local": "make harness-case",
		"wc -l f; cargo build 2>&1 | tail -3":                                                          "cargo build",
		"python3 - <<'EOF'\nimport json\nfor x in y: print(x)\nEOF\nmake harness-check":                "make harness-check",
		"python3 - <<'EOF'\nimport json, os\nopen('x').read()":                                         "python3",
		"a=$(date +%s); sleep 3":                                                                       "date",
		"cat \"$HOME/Library/x/settings-store.json\" | python3 -m json.tool":                           "python3",
		"if docker ps >/dev/null; then echo ok; fi":                                                    "docker ps",
		"git status --short && git commit -q -m 'x' -- a":                                              "git status",
		"curl -s localhost:5290/api/guard | head -c 200":                                               "curl",
	}
	for in, want := range cases {
		if got := CommandKey(in); got != want {
			t.Errorf("CommandKey(%q) = %q, quiero %q", in, got, want)
		}
	}
}
