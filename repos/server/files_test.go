package main

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
)

// Los archivos que abre Code: leer, guardar con permisos, el choque de versiones y lo que no se abre.
func TestOpenFile(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	p := filepath.Join(home, "x", "main.go")
	os.MkdirAll(filepath.Dir(p), 0o755)
	os.WriteFile(p, []byte("package main\n"), 0o750)

	f, err := readOpenFile(p)
	if err != nil || f.Content != "package main\n" || f.Name != "main.go" {
		t.Fatalf("leer: %+v %v", f, err)
	}
	g, err := writeOpenFile(p, "package main // ok\n", f.Version)
	if err != nil {
		t.Fatalf("guardar: %v", err)
	}
	if b, _ := os.ReadFile(p); string(b) != "package main // ok\n" {
		t.Fatalf("quedó %q", b)
	}
	if fi, _ := os.Stat(p); fi.Mode().Perm() != 0o750 {
		t.Fatalf("permisos %v", fi.Mode().Perm())
	}
	// guardar con la versión vieja: choca y no pisa
	if _, err := writeOpenFile(p, "pisado", f.Version); !errors.Is(err, errFileConflict) {
		t.Fatalf("esperaba choque, %v", err)
	}
	if b, _ := os.ReadFile(p); string(b) != "package main // ok\n" {
		t.Fatalf("pisó: %q", b)
	}
	// un enlace se guarda en el archivo al que apunta
	link := filepath.Join(home, "link.go")
	os.Symlink(p, link)
	if _, err := writeOpenFile(link, "por el enlace\n", g.Version); err != nil {
		t.Fatalf("enlace: %v", err)
	}
	if fi, _ := os.Lstat(link); fi.Mode()&os.ModeSymlink == 0 {
		t.Fatal("el enlace dejó de ser enlace")
	}
	if b, _ := os.ReadFile(p); string(b) != "por el enlace\n" {
		t.Fatalf("por el enlace quedó %q", b)
	}

	bin := filepath.Join(home, "a.bin")
	os.WriteFile(bin, []byte{1, 0, 2}, 0o644)
	if _, err := readOpenFile(bin); !errors.Is(err, errNotText) {
		t.Fatalf("binario: %v", err)
	}
	outside := filepath.Join(t.TempDir(), "afuera.txt")
	os.WriteFile(outside, []byte("x"), 0o644)
	if _, err := readOpenFile(outside); err == nil {
		t.Fatal("abrió un archivo fuera de la carpeta de usuario")
	}
	if _, err := readOpenFile("relativo.txt"); err == nil {
		t.Fatal("aceptó una ruta relativa")
	}
	if _, err := readOpenFile(filepath.Join(home, "x")); err == nil {
		t.Fatal("abrió una carpeta")
	}
}
