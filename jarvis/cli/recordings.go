package main

// bin/jarvis recordings: las grabaciones de video que quedaron en .data/recordings (record.go del servidor), con lo
// que pesa cada una. `prune-frames` dice cuánto se libera borrando los cuadros JPEG de las que ya tienen su mp4 armado
// y, sólo con --apply, los borra. Lee el disco directo: no necesita la API ni la levanta.
//
// Desde el 2026-12-12 el servidor borra los cuadros solo al armar bien el mp4; esto es para las de antes (4,9 GB de
// cuadros contra 17 MB de videos, medido ese día) y para las que se grabaron con --keep-frames.

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
)

type recordingDisk struct {
	ID         string
	Dir        string
	VideoBytes int64 // 0: sin mp4 (en curso, o ffmpeg falló)
	FrameBytes int64
	Frames     int
}

// recordingsDir: .data/recordings, el mismo lugar que usa el servidor (JARVIS_DATA lo cambia en los dos).
func recordingsDir() (string, error) {
	if d := os.Getenv("JARVIS_DATA"); d != "" {
		return filepath.Join(d, "recordings"), nil
	}
	root, err := repoRoot()
	if err != nil {
		return "", err
	}
	return filepath.Join(root, "jarvis", ".data", "recordings"), nil
}

func scanRecordings(dir string) ([]recordingDisk, error) {
	entries, err := os.ReadDir(dir)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var out []recordingDisk
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		r := recordingDisk{ID: e.Name(), Dir: filepath.Join(dir, e.Name())}
		if fi, err := os.Stat(filepath.Join(r.Dir, "recording.mp4")); err == nil {
			r.VideoBytes = fi.Size()
		}
		_ = filepath.WalkDir(filepath.Join(r.Dir, "frames"), func(_ string, d fs.DirEntry, err error) error {
			if err != nil || d.IsDir() {
				return nil
			}
			if fi, err := d.Info(); err == nil {
				r.FrameBytes += fi.Size()
				r.Frames++
			}
			return nil
		})
		if fi, err := os.Stat(filepath.Join(r.Dir, "frames.txt")); err == nil {
			r.FrameBytes += fi.Size()
		}
		out = append(out, r)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out, nil
}

// prunable: los cuadros se pueden borrar sólo si el mp4 existe y no está vacío (sin él, son lo único que queda; y una
// grabación en curso todavía no tiene mp4).
func (r recordingDisk) prunable() bool { return r.VideoBytes > 0 && r.FrameBytes > 0 }

func humanBytes(n int64) string {
	const k = 1024
	switch {
	case n >= k*k*k:
		return fmt.Sprintf("%.1f GB", float64(n)/(k*k*k))
	case n >= k*k:
		return fmt.Sprintf("%.1f MB", float64(n)/(k*k))
	case n >= k:
		return fmt.Sprintf("%.0f KB", float64(n)/k)
	}
	return fmt.Sprintf("%d B", n)
}

func recordingsCmd(args []string) error {
	dir, err := recordingsDir()
	if err != nil {
		return err
	}
	sub, apply := "list", false
	for _, a := range args {
		switch a {
		case "list", "prune-frames":
			sub = a
		case "--apply":
			apply = true
		case "--dry", "--dry-run":
			apply = false
		default:
			return fmt.Errorf("recordings [list | prune-frames [--apply]]: no conozco «%s»", a)
		}
	}
	if apply && sub != "prune-frames" {
		return errors.New("--apply va con prune-frames")
	}
	recs, err := scanRecordings(dir)
	if err != nil {
		return err
	}
	if len(recs) == 0 {
		fmt.Printf("no hay grabaciones en %s\n", dir)
		return nil
	}
	if sub == "list" {
		var video, frames int64
		for _, r := range recs {
			v := "sin mp4"
			if r.VideoBytes > 0 {
				v = "mp4 " + humanBytes(r.VideoBytes)
			}
			f := "sin cuadros"
			if r.Frames > 0 || r.FrameBytes > 0 {
				f = fmt.Sprintf("%d cuadros, %s", r.Frames, humanBytes(r.FrameBytes))
			}
			fmt.Printf("  %s · %s · %s\n", r.ID, v, f)
			video, frames = video+r.VideoBytes, frames+r.FrameBytes
		}
		fmt.Printf("\n%d grabación(es) en %s: videos %s, cuadros %s. Liberar los cuadros: bin/jarvis recordings prune-frames\n", len(recs), dir, humanBytes(video), humanBytes(frames))
		return nil
	}

	var total int64
	n := 0
	for _, r := range recs {
		if !r.prunable() {
			if r.FrameBytes > 0 {
				fmt.Printf("  %s · quedan sus cuadros (%s): no tiene mp4 (en curso, o ffmpeg falló)\n", r.ID, humanBytes(r.FrameBytes))
			}
			continue
		}
		verb := "se borrarían"
		if apply {
			if err := os.RemoveAll(filepath.Join(r.Dir, "frames")); err != nil {
				return fmt.Errorf("%s: %w", r.ID, err)
			}
			_ = os.Remove(filepath.Join(r.Dir, "frames.txt"))
			verb = "borré"
		}
		fmt.Printf("  %s · %s %d cuadros (%s) · el mp4 queda (%s)\n", r.ID, verb, r.Frames, humanBytes(r.FrameBytes), humanBytes(r.VideoBytes))
		total += r.FrameBytes
		n++
	}
	switch {
	case n == 0:
		fmt.Println("no hay cuadros para liberar: cada grabación con mp4 ya está limpia")
	case apply:
		fmt.Printf("\nliberé %s en %d grabación(es); los mp4 quedan\n", humanBytes(total), n)
	default:
		fmt.Printf("\nse liberarían %s en %d grabación(es) (los mp4 quedan). Para borrarlos: bin/jarvis recordings prune-frames --apply\n", humanBytes(total), n)
	}
	return nil
}
