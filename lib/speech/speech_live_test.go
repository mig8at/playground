package speech

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// TestLiveRoundTrip levanta los dos servidores de verdad (si no estaban), le pide a Libra una frase con un monto y se
// la pasa a Cohere. Sólo con SPEECH_LIVE=1: baja a la GPU y tarda unos segundos.
//
//	SPEECH_LIVE=1 go test ./lib/speech -run Live -v
func TestLiveRoundTrip(t *testing.T) {
	if os.Getenv("SPEECH_LIVE") == "" {
		t.Skip("SPEECH_LIVE=1 para correrla")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 4*time.Minute)
	defer cancel()
	start := time.Now()
	wav, err := Synthesize(ctx, "chat", Speakable("El cupo aprobado es de $5.000.000 a 24 cuotas."), "nina", "es")
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("voz: %d bytes en %s (con la carga, si estaba apagado)", len(wav), time.Since(start).Round(time.Millisecond))
	path := filepath.Join(t.TempDir(), "frase.wav")
	if err := os.WriteFile(path, wav, 0o644); err != nil {
		t.Fatal(err)
	}
	start = time.Now()
	tr, err := Transcribe(ctx, "minutes", path, TranscribeOptions{Lang: "es", Words: true})
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("texto en %s: %q (%d palabras con tiempo)", time.Since(start).Round(time.Millisecond), tr.Text, len(tr.Words))
	low := strings.ToLower(tr.Text)
	if !strings.Contains(low, "millones") && !strings.Contains(low, "5.000.000") && !strings.Contains(low, "5,000,000") {
		t.Errorf("el monto no volvió: %q", tr.Text)
	}
	if len(tr.Words) == 0 {
		t.Error("sin tiempos por palabra")
	}
}
