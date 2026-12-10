package main

import (
	"testing"

	"creditop/my-tools/lib/speech"
)

func TestSegmentsFromWords(t *testing.T) {
	c := chunk{Source: "system", Path: "audio/system/30000.wav", Start: 30}
	tr := speech.Transcript{Text: "Hola a todos. Hoy vemos el cupo", Words: []speech.Word{
		{Start: 0.2, End: 0.5, Text: "Hola"}, {Start: 0.5, End: 0.6, Text: "a"}, {Start: 0.6, End: 1.0, Text: "todos."},
		{Start: 1.3, End: 1.5, Text: "Hoy"}, {Start: 1.5, End: 1.8, Text: "vemos"}, {Start: 3.5, End: 3.6, Text: "el"}, {Start: 3.6, End: 4.0, Text: "cupo"},
	}}
	segs := segmentsFromWords(c, tr)
	if len(segs) != 3 {
		t.Fatalf("esperaba 3 frases (punto y pausa larga), salieron %d: %+v", len(segs), segs)
	}
	if segs[0].Text != "Hola a todos." || segs[0].Start != 30.2 || segs[0].End != 31 {
		t.Errorf("la primera: %+v", segs[0])
	}
	if segs[1].Text != "Hoy vemos" || segs[2].Text != "el cupo" {
		t.Errorf("el corte por pausa: %q · %q", segs[1].Text, segs[2].Text)
	}
	if len(segs[0].Words) != 3 || segs[0].Words[1].Text != " a" || segs[0].Words[1].Start != 30.5 {
		t.Errorf("las palabras del sistema van con su tiempo en la grabación y un espacio adelante: %+v", segs[0].Words)
	}
	mic := segmentsFromWords(chunk{Source: "mic", Start: 0}, tr)
	if len(mic[0].Words) != 0 {
		t.Errorf("las del micrófono no guardan palabras")
	}
	if got := segmentsFromWords(c, speech.Transcript{Text: "Gracias."}); len(got) != 0 {
		t.Errorf("una alucinación de silencio no queda: %+v", got)
	}
}
