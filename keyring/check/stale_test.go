package check

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// Un módulo de juguete con un binario compilado de verdad: cmd/app importa lib/. El binario está viejo cuando un .go
// de su paquete o de lo que importa del repo es más nuevo que él; un _test.go o un paquete que no importa no cuentan.
func TestStaleBinaryFollowsTheRepoImports(t *testing.T) {
	if _, err := exec.LookPath("go"); err != nil {
		t.Skip("sin go")
	}
	root := t.TempDir()
	files := map[string]string{
		"go.mod":          "module example.com/toy\n\ngo 1.21\n",
		"cmd/app/main.go": "package main\n\nimport \"example.com/toy/lib\"\n\nfunc main() { lib.Hi() }\n",
		"lib/lib.go":      "package lib\n\nfunc Hi() {}\n",
		"lib/lib_test.go": "package lib\n",
		"other/other.go":  "package other\n",
	}
	for p, body := range files {
		os.MkdirAll(filepath.Join(root, filepath.Dir(p)), 0o755)
		os.WriteFile(filepath.Join(root, p), []byte(body), 0o644)
	}
	past := time.Now().Add(-time.Hour)
	for p := range files {
		os.Chtimes(filepath.Join(root, p), past, past)
	}
	bin := filepath.Join(root, "bin", "app")
	build := exec.Command("go", "build", "-o", bin, "./cmd/app")
	build.Dir = root
	build.Env = append(os.Environ(), "GOFLAGS=-buildvcs=false", "GOWORK=off")
	if out, err := build.CombinedOutput(); err != nil {
		t.Fatalf("go build: %v\n%s", err, out)
	}

	if got := newDepScanner().staleBinary(bin); got != "" {
		t.Fatalf("recién compilado no está viejo; dio %q", got)
	}
	future := time.Now().Add(time.Hour)
	for _, p := range []string{"lib/lib_test.go", "other/other.go"} {
		os.Chtimes(filepath.Join(root, p), future, future)
	}
	if got := newDepScanner().staleBinary(bin); got != "" {
		t.Fatalf("un _test.go o un paquete que no importa no lo dejan viejo; dio %q", got)
	}
	os.Chtimes(filepath.Join(root, "lib", "lib.go"), future, future)
	if got := newDepScanner().staleBinary(bin); !strings.Contains(got, "binario viejo") || !strings.Contains(got, "lib/lib.go") ||
		!strings.Contains(got, "1 archivo de su código es más nuevo") {
		t.Fatalf("lib/lib.go es más nuevo: quería el aviso con el archivo; dio %q", got)
	}
	if got := newDepScanner().staleBinary("/bin/sh"); got != "" {
		t.Fatalf("un binario que no es de Go no se juzga; dio %q", got)
	}
}
