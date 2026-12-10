package main

import (
	"os"
	"os/exec"
	"strings"
	"testing"
)

// httpsViaGH escribe la regla una sola vez, en el clon, y la segunda llamada no cambia nada. Con HTTPSVIAGH_DIR se
// aplica además a un clon de verdad (para la prueba con red, a mano).
func TestHTTPSViaGH(t *testing.T) {
	dir := t.TempDir()
	run := func(args ...string) string {
		out, err := exec.Command("git", append([]string{"-C", dir}, args...)...).CombinedOutput()
		if err != nil {
			t.Fatalf("git %v: %v %s", args, err, out)
		}
		return strings.TrimSpace(string(out))
	}
	run("init", "-q")
	run("remote", "add", "origin", "git@github.com:Creditop-SAS/otp-service.git")
	if !httpsViaGH(dir) {
		t.Fatal("la primera vez tenía que escribir la regla")
	}
	if httpsViaGH(dir) {
		t.Fatal("la segunda vez no tenía que cambiar nada")
	}
	if got := run("config", "--local", "--get-all", "url.https://github.com/Creditop-SAS/.insteadOf"); got != "git@github.com:Creditop-SAS/\ngit@github.com-mig:Creditop-SAS/" {
		t.Fatalf("regla = %q", got)
	}
	if got := run("remote", "get-url", "origin"); got != "https://github.com/Creditop-SAS/otp-service.git" {
		t.Fatalf("url = %q (la regla en el clon tiene que reescribirla)", got)
	}
	if d := os.Getenv("HTTPSVIAGH_DIR"); d != "" {
		t.Logf("aplicada a %s: cambió=%v", d, httpsViaGH(d))
	}
}
