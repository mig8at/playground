package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// TestCLI: la consola contra repos de mentira (REPOS_ROOT), sin GitHub. Lo que escribe —poner al día y cambiar de
// base— con las mismas funciones que la app, y las salidas para un agente: lo que no existe sale con 3, el mal uso
// con 2, lo que no se movió con 1.
func TestCLI(t *testing.T) {
	l := newLab(t)
	t.Setenv("REPOS_ROOT", filepath.Dir(l.mine))
	mt := t.TempDir() // bases.json sin «repos»: develop y main; «me» es quien firma en el lab
	if err := os.MkdirAll(filepath.Join(mt, "repos"), 0o755); err != nil {
		t.Fatal(err)
	}
	l.write(filepath.Join(mt, "repos"), "bases.json", `{"me": {"names": ["t"]}}`)
	t.Setenv("MY_TOOLS_ROOT", mt)
	l.git(l.other, "switch", "-q", "-c", "develop")
	l.commit(l.other, "d.txt", "d\n")
	l.git(l.other, "push", "-q", "-u", "origin", "develop")
	l.git(l.other, "switch", "-q", "main")
	l.commit(l.other, "a.txt", "uno\ndos\n")
	l.git(l.other, "push", "-q")

	run := func(cmd string, args ...string) (cliOut, int) {
		t.Helper()
		out, err := runCLI(cmd, args, false)
		if err != nil {
			return out, err.(*cliError).code
		}
		return out, out.code
	}

	out, code := run("update", "mine")
	if code != 0 || !strings.Contains(out.text, "updated") {
		t.Fatalf("update: %d %q", code, out.text)
	}
	if _, code = run("show", "nope"); code != 3 {
		t.Fatalf("un repo que no existe sale con 3, salió %d", code)
	}
	if _, code = run("base", "mine", "qa"); code != 2 {
		t.Fatalf("una base que el repo no tiene sale con 2, salió %d", code)
	}
	out, code = run("base", "mine", "develop")
	if code != 0 || l.git(l.mine, "branch", "--show-current") != "develop" {
		t.Fatalf("base: %d %q", code, out.text)
	}

	// una rama de trabajo desde develop: show la lista, changes y diff la leen
	l.git(l.mine, "switch", "-q", "-c", "feat/x")
	l.commit(l.mine, "x.txt", "x\n")
	l.git(l.mine, "switch", "-q", "develop")
	out, _ = run("show", "mine")
	if !strings.Contains(out.text, "feat/x") || !strings.Contains(out.text, "never pushed") {
		t.Fatalf("show: %q", out.text)
	}
	out, code = run("changes", "mine", "--branch", "feat/x")
	if code != 0 || !strings.Contains(out.text, "A  x.txt") {
		t.Fatalf("changes: %d %q", code, out.text)
	}
	out, _ = run("diff", "mine", "x.txt", "--branch=feat/x")
	if !strings.Contains(out.text, "+x") {
		t.Fatalf("diff: %q", out.text)
	}

	// cambios sin commitear que chocan con lo que llega: base se niega sin tocar nada, con 1
	l.write(l.mine, "d.txt", "mío\n")
	if out, code = run("base", "mine", "main"); code != 1 || l.git(l.mine, "branch", "--show-current") != "develop" {
		t.Fatalf("base con cambios: %d %q", code, out.text)
	}
	if _, code = run("frobnicate"); code != 2 {
		t.Fatalf("un comando que no existe sale con 2, salió %d", code)
	}
}
