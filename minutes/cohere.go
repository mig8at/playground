package main

// LA TRANSCRIPCIÓN CON COHERE (desde el 2026-12-10, decisión de Miguel): cohere-transcribe-2.0-nano, en su servidor
// local (lib/speech, speech/asr_server.py), transcribe cada tramo con el tiempo de cada palabra; Whisper queda de
// respaldo si Cohere no está en la Mac o falla en un tramo. Sobre los audios de prueba se equivocó tan poco como
// Whisper y tarda ~0,15 s por tramo con el modelo cargado (news/favorites.json).
//
// De las palabras se arman las frases (corte en «. ? !» o en una pausa larga) con su tiempo en la grabación, y las
// del sistema guardan sus palabras como las de Whisper (con un espacio adelante: así splitBySpeaker sabe que empieza
// una palabra entera), para cortar donde cambia quién habla.

import (
	"context"
	"fmt"
	"strings"
	"time"

	"creditop/my-tools/lib/speech"
)

const (
	cohereSentenceGap = 1.2 // s de silencio entre dos palabras que cortan la frase aunque no haya punto
	cohereMaxSentence = 30  // palabras: una frase más larga se corta en la siguiente pausa corta
)

// useCohere: ¿está Cohere en esta Mac y se pudo cargar? Si no, dice por qué en el registro y va Whisper.
func useCohere() bool {
	if !speech.ASR.Available("minutes") {
		return false
	}
	if err := speech.ASR.Ensure("minutes"); err != nil {
		fmt.Fprintf(logw, "  ⚠ Cohere no cargó, va Whisper: %v\n", tail(err.Error(), 200))
		return false
	}
	return true
}

func cohereSegments(c chunk, lang string) ([]Segment, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	t, err := speech.Transcribe(ctx, "minutes", c.Path, speech.TranscribeOptions{Lang: lang, Words: true})
	if err != nil {
		return nil, err
	}
	return segmentsFromWords(c, t), nil
}

// segmentsFromWords arma las frases de un tramo con las palabras de Cohere y sus tiempos (relativos al tramo).
func segmentsFromWords(c chunk, t speech.Transcript) []Segment {
	if len(t.Words) == 0 {
		if t.Text == "" || hallucination(t.Text) {
			return nil
		}
		return []Segment{{Start: round1(c.Start), End: round1(c.Start + 15), Source: c.Source, Text: t.Text, Chunk: c.rel()}}
	}
	var segs []Segment
	var cur []speech.Word
	flush := func() {
		if len(cur) == 0 {
			return
		}
		texts := make([]string, len(cur))
		for i, w := range cur {
			texts[i] = w.Text
		}
		text := strings.Join(texts, " ")
		if !hallucination(text) {
			g := Segment{Start: round1(c.Start + cur[0].Start), End: round1(c.Start + cur[len(cur)-1].End), Source: c.Source,
				Text: text, Chunk: c.rel()}
			if c.Source == "system" {
				for _, w := range cur {
					g.Words = append(g.Words, Word{Start: c.Start + w.Start, End: c.Start + w.End, Text: " " + w.Text})
				}
			}
			segs = append(segs, g)
		}
		cur = nil
	}
	for i, w := range t.Words {
		if len(cur) > 0 {
			gap := w.Start - t.Words[i-1].End
			if gap >= cohereSentenceGap || (len(cur) >= cohereMaxSentence && gap > 0.25) {
				flush()
			}
		}
		cur = append(cur, w)
		if strings.HasSuffix(w.Text, ".") || strings.HasSuffix(w.Text, "?") || strings.HasSuffix(w.Text, "!") {
			flush()
		}
	}
	flush()
	return segs
}
