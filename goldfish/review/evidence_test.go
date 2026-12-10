package review

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Un repo con una base y un PR que cambia una línea y borra otra, y la carpeta de la propuesta.
func citeFixture(t *testing.T) *citer {
	t.Helper()
	dir := t.TempDir()
	run(t, dir, "init", "-q", "-b", "main")
	src := filepath.Join(dir, "app", "Services", "Pay.php")
	_ = os.MkdirAll(filepath.Dir(src), 0o755)
	base := "<?php\nclass Pay {\n  function go($x) {\n    if ($x > 0) {\n      return charge($x);\n    }\n    log('viejo');\n    return null;\n  }\n}\n"
	_ = os.WriteFile(src, []byte(base), 0o644)
	run(t, dir, "add", ".")
	run(t, dir, "commit", "-q", "-m", "base")
	run(t, dir, "checkout", "-q", "-b", "pr")
	head := strings.Replace(strings.Replace(base, "$x > 0", "$x >= 0", 1), "    log('viejo');\n", "", 1)
	_ = os.WriteFile(src, []byte(head), 0o644)
	run(t, dir, "commit", "-q", "-am", "pr")
	pkg := t.TempDir()
	_ = os.WriteFile(filepath.Join(pkg, "proposal.md"), []byte("# Cobro\n\nAhora cobra también el cero.\n"), 0o644)
	mt := t.TempDir()
	task := filepath.Join(mt, "tablero", "tasks", "cobro", "task.md")
	_ = os.MkdirAll(filepath.Dir(task), 0o755)
	_ = os.WriteFile(task, []byte("# Cobro\n\nObjetivo: cobrar el cero.\n"), 0o644)
	c := newCiter(context.Background(), mt, dir, "pr", "main", pkg)
	c.extra = []string{"tablero/tasks/cobro/task.md"}
	return c
}

func TestCheckEvidence(t *testing.T) {
	c := citeFixture(t)
	fs := []Finding{
		// 1 · la cita está, con otra sangría y el «+» del diff
		{File: "app/Services/Pay.php", Line: 4, Evidence: []Citation{{File: "files/app/Services/Pay.php", Line: 4, Quote: "+    if ($x >= 0) {"}}},
		// 2 · la cita está, pero lejos: vale y la línea del hallazgo se corrige
		{File: "app/Services/Pay.php", Line: 1, Evidence: []Citation{{File: "app/Services/Pay.php", Line: 1, Quote: "return null;"}}},
		// 3 · inventada
		{File: "app/Services/Pay.php", Line: 5, Evidence: []Citation{{File: "app/Services/Pay.php", Line: 5, Quote: "return refund($x);"}}},
		// 4 · una línea que el cambio borra, citada por su número en la base
		{Evidence: []Citation{{File: "app/Services/Pay.php", Line: 7, Quote: "log('viejo');", Removed: true}}},
		// 5 · la descripción, y una ruta sin carpeta con «…»
		{Evidence: []Citation{{File: "proposal.md", Line: 3, Quote: "cobra también el cero"}, {File: "Pay.php", Line: 3, Quote: "function go(…) {"}}},
		// 6 · sin cita
		{Title: "falta decir algo"},
		// 7 · un archivo que no existe
		{Evidence: []Citation{{File: "app/Nope.php", Line: 1, Quote: "x"}}},
		// 8 · la tarea de my-tools, por su ruta absoluta (así la cita el elephant)
		{Evidence: []Citation{{File: filepath.Join(c.myTools, "tablero/tasks/cobro/task.md"), Line: 3, Quote: "cobrar el cero"}}},
	}
	if bad := c.CheckEvidence(fs); bad != 2 {
		t.Errorf("sin anclar = %d, quería 2", bad)
	}
	want := []string{"anchored", "anchored", "unanchored", "anchored", "anchored", "none", "unanchored", "anchored"}
	for i, w := range want {
		if got := fs[i].Check.Status; got != w {
			t.Errorf("hallazgo %d: %s, quería %s (%v)", i+1, got, w, fs[i].Check.Notes)
		}
	}
	if fs[1].Line != 7 {
		t.Errorf("la línea del hallazgo 2 no siguió a su cita: %d", fs[1].Line)
	}
	if !strings.Contains(strings.Join(fs[2].Check.Notes, " "), "no está en el archivo") {
		t.Errorf("la nota del 3 no dice qué pasó: %v", fs[2].Check.Notes)
	}
}

func TestCheckReasons(t *testing.T) {
	c := citeFixture(t)
	fs := []Finding{
		{Reason: "Se ve en app/Services/Pay.php:4 y en `pr:app/Services/Pay.php:9`."},
		{Reason: "Ver Pay.php:400 y app/Otro.php:2."},
		// la tarea por su nombre o por su ruta absoluta, y un nombre suelto que no se sabe de dónde es: no se marcan
		{Reason: "Lo pide task.md:3 y " + filepath.Join(c.myTools, "tablero/tasks/cobro/task.md") + ":2 (my-tools/tablero/tasks/cobro/task.md:3); ver también README.md:5."},
	}
	if bad := c.CheckReasons(fs); bad != 1 {
		t.Fatalf("veredictos con citas que no existen = %d, quería 1", bad)
	}
	if fs[0].Check != nil || fs[2].Check != nil {
		t.Errorf("el primero y el tercero citan bien: %v %v", fs[0].Check, fs[2].Check)
	}
	if got := fs[1].Check.ReasonMisses; len(got) != 2 {
		t.Errorf("quería dos faltas, dio %v", got)
	}
}
