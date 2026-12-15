package main

import (
	"os"
	"path/filepath"
	"testing"
)

// prune-frames sólo toca los cuadros de una grabación con su mp4 armado; sin --apply no borra nada.
func TestRecordingsPruneFrames(t *testing.T) {
	data := t.TempDir()
	t.Setenv("JARVIS_DATA", data)
	mk := func(id string, video []byte) string {
		dir := filepath.Join(data, "recordings", id)
		_ = os.MkdirAll(filepath.Join(dir, "frames"), 0o755)
		_ = os.WriteFile(filepath.Join(dir, "frames", "000000.jpg"), make([]byte, 2048), 0o644)
		_ = os.WriteFile(filepath.Join(dir, "frames.txt"), []byte("file x"), 0o644)
		if video != nil {
			_ = os.WriteFile(filepath.Join(dir, "recording.mp4"), video, 0o644)
		}
		return dir
	}
	done := mk("2026-11-23_17-21-02", []byte("mp4"))
	running := mk("2026-12-12_10-00-00", nil)

	recs, err := scanRecordings(filepath.Join(data, "recordings"))
	if err != nil || len(recs) != 2 {
		t.Fatalf("scanRecordings: %v %+v", err, recs)
	}
	if !recs[0].prunable() || recs[1].prunable() {
		t.Fatalf("prunable: %+v", recs)
	}
	if recs[0].Frames != 1 || recs[0].FrameBytes != 2048+6 {
		t.Errorf("tamaño de los cuadros: %+v", recs[0])
	}
	if err := recordingsCmd([]string{"prune-frames"}); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(done, "frames")); err != nil {
		t.Fatal("sin --apply borró los cuadros")
	}
	if err := recordingsCmd([]string{"prune-frames", "--apply"}); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(done, "frames")); !os.IsNotExist(err) {
		t.Error("con --apply los cuadros siguen")
	}
	if _, err := os.Stat(filepath.Join(done, "recording.mp4")); err != nil {
		t.Error("borró el mp4")
	}
	if _, err := os.Stat(filepath.Join(running, "frames", "000000.jpg")); err != nil {
		t.Error("borró los cuadros de una grabación sin mp4")
	}
}
