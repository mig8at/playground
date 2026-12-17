package main

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

// De cada archivo quedan las versiones más recientes; lo que no es una versión (fills, sin-version) queda siempre.
func TestPruneVersions(t *testing.T) {
	cache := t.TempDir()
	mk := func(rel string, age time.Duration) {
		dir := filepath.Join(cache, rel)
		if err := os.MkdirAll(dir, 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dir, "a.json"), []byte("1234"), 0o644); err != nil {
			t.Fatal(err)
		}
		when := time.Now().Add(-age)
		if err := os.Chtimes(dir, when, when); err != nil {
			t.Fatal(err)
		}
	}
	mk("A/100", 3*time.Hour)
	mk("A/200", 2*time.Hour)
	mk("A/300", time.Hour)
	mk("A/fills", 9*time.Hour)
	mk("A/sin-version", 9*time.Hour)
	mk("B/100", time.Hour)
	dirs, bytes := pruneVersions(cache, 2)
	if dirs != 1 || bytes != 4 {
		t.Fatalf("borró %d carpetas y %d bytes; quería 1 y 4", dirs, bytes)
	}
	for rel, want := range map[string]bool{"A/100": false, "A/200": true, "A/300": true, "A/fills": true, "A/sin-version": true, "B/100": true} {
		_, err := os.Stat(filepath.Join(cache, rel))
		if got := err == nil; got != want {
			t.Errorf("%s: existe=%v, quería %v", rel, got, want)
		}
	}
}
