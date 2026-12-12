package main

import (
	"os"
	"path/filepath"
	"testing"
)

// Con el mp4 bien armado se borran los cuadros de esa grabación; con el mp4 vacío o sin mp4, quedan.
func TestDropFrames(t *testing.T) {
	setup := func(video []byte) (*recording, string) {
		dir := t.TempDir()
		if err := os.MkdirAll(filepath.Join(dir, "frames"), 0o755); err != nil {
			t.Fatal(err)
		}
		_ = os.WriteFile(filepath.Join(dir, "frames", "000000.jpg"), []byte("jpg"), 0o644)
		_ = os.WriteFile(filepath.Join(dir, "frames.txt"), []byte("file x"), 0o644)
		out := filepath.Join(dir, "recording.mp4")
		if video != nil {
			_ = os.WriteFile(out, video, 0o644)
		}
		return &recording{dir: dir}, out
	}
	rec, out := setup([]byte("mp4"))
	if err := rec.dropFrames(out); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(rec.dir, "frames")); !os.IsNotExist(err) {
		t.Error("los cuadros siguen ahí con el mp4 bien armado")
	}
	if _, err := os.Stat(filepath.Join(rec.dir, "frames.txt")); !os.IsNotExist(err) {
		t.Error("la lista de ffmpeg sigue ahí")
	}
	for name, video := range map[string][]byte{"mp4 vacío": {}, "sin mp4": nil} {
		rec, out := setup(video)
		if err := rec.dropFrames(out); err == nil {
			t.Errorf("%s: tenía que negarse", name)
		}
		if _, err := os.Stat(filepath.Join(rec.dir, "frames", "000000.jpg")); err != nil {
			t.Errorf("%s: borró los cuadros: %v", name, err)
		}
	}
}
