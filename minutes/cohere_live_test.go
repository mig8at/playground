package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"testing"
)

// Un tramo real por Cohere, de punta a punta. Sólo con SPEECH_LIVE=1 (levanta el servidor de transcripción).
func TestCohereSegmentsLive(t *testing.T) {
	if os.Getenv("SPEECH_LIVE") == "" {
		t.Skip("SPEECH_LIVE=1 para correrla")
	}
	// dos frases de Libra (Jon y Nina) seguidas, en el formato de la grabadora: 16 kHz mono
	dir := "../news/.data/trials/voice-asr/"
	wav := filepath.Join(t.TempDir(), "60000.wav")
	out, err := exec.Command(findTool("ffmpeg"), "-nostdin", "-loglevel", "error", "-i", dir+"jon-05.wav", "-i", dir+"nina-08.wav",
		"-filter_complex", "[0:a][1:a]concat=n=2:v=0:a=1", "-ar", "16000", "-ac", "1", wav).CombinedOutput()
	if err != nil {
		t.Skip("sin los audios de prueba o ffmpeg: ", string(out))
	}
	if !useCohere() {
		t.Fatal("Cohere no está o no cargó")
	}
	segs, err := cohereSegments(chunk{Source: "system", Path: wav, Start: 60}, "es")
	if err != nil || len(segs) == 0 {
		t.Fatal(segs, err)
	}
	for _, s := range segs {
		t.Logf("%.1f–%.1f %q (%d palabras)", s.Start, s.End, s.Text, len(s.Words))
		if s.Start < 60 || len(s.Words) == 0 {
			t.Errorf("tiempos o palabras mal: %+v", s)
		}
	}
}
