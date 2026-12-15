package main

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
)

// `now --json --brief` no lleva las curvas: es lo que un agente lee para resumir.
func TestNowBriefDropsTheSeries(t *testing.T) {
	series := Subject{Signal: "lender:6", Kind: "lender", Name: "Addi", State: "ok", Why: "entraron 11",
		WindowMinutes: 60, Now: Window{Total: 11}, Median: 11, Samples: []Sample{{Date: "2026-12-11", N: 9}},
		Today: make([]int, 24), Normal: make([]float64, 24), NormLo: make([]float64, 24), NormHi: make([]float64, 24)}
	funnel := Subject{Signal: "funnel:selected", Kind: "funnel", State: "warn", Why: "33 %; lo normal, 56 %",
		Now: Window{Total: 28}, Median: 27, Funnel: &FunnelEval{}}
	r := &NowReport{All: series, Attention: []Subject{funnel}, Following: []Subject{series},
		Apps: []App{{Service: "legacy-backend", State: "ok", Release: &Release{Version: "v1", OK: false}, Errors: &series, Lines: &series}}}
	b, err := json.Marshal(r.Brief())
	if err != nil {
		t.Fatal(err)
	}
	out := string(b)
	for _, k := range []string{`"today"`, `"normal"`, `"samples"`, `"normalLow"`} {
		if strings.Contains(out, k) {
			t.Fatalf("el breve trae %s: %s", k, out)
		}
	}
	brief := r.Brief()
	if brief.Following[0].Now == nil || *brief.Following[0].Now != 11 {
		t.Fatalf("una señal de conteo lleva lo de ahora: %+v", brief.Following[0])
	}
	if brief.Attention[0].Now != nil || brief.Attention[0].Median != nil {
		t.Fatalf("una señal de tasa no lleva conteos que confundan con el porcentaje: %+v", brief.Attention[0])
	}
	if a := brief.Apps[0]; a.Errors != 11 || !a.DeployFailed || a.Version != "v1" {
		t.Fatalf("el servicio en una línea: %+v", a)
	}
}

// `verdict` dice de qué día es el que muestra cuando no es el de hoy.
func TestVerdictNoteSaysWhichDay(t *testing.T) {
	saturday := time.Date(2026, 12, 12, 17, 0, 0, 0, bogota)
	if n := verdictNote("2026-12-11", saturday); !strings.Contains(n, "sábado") || !strings.Contains(n, "viernes 2026-12-11") {
		t.Fatalf("el sábado: %q", n)
	}
	monday := time.Date(2026, 12, 14, 7, 0, 0, 0, bogota)
	if n := verdictNote("2026-12-11", monday); !strings.Contains(n, "7:30") {
		t.Fatalf("antes de las 7:30: %q", n)
	}
	if n := verdictNote("2026-12-14", time.Date(2026, 12, 14, 9, 0, 0, 0, bogota)); n != "" {
		t.Fatalf("el de hoy no lleva nota: %q", n)
	}
	if n := verdictNote("2026-12-11", time.Date(2026, 12, 14, 9, 0, 0, 0, bogota)); !strings.Contains(n, "todavía") {
		t.Fatalf("un hábil sin dictamen: %q", n)
	}
}

// En «Lo que seguís» una entidad y un comercio con el mismo nombre se distinguen por el rótulo.
func TestNowTextLabelsFollowedKind(t *testing.T) {
	r := &NowReport{All: Subject{State: "ok"}, Following: []Subject{
		{Signal: "lender:9", Kind: "lender", Name: "CREDIMOVIL", State: "ok", Why: "0 en 24 horas"},
		{Signal: "merchant:9", Kind: "merchant", Name: "CREDIMOVIL", State: "ok", Why: "0 en 6 horas"},
	}}
	out := r.Text()
	if !strings.Contains(out, "CREDIMOVIL (entidad) —") || !strings.Contains(out, "CREDIMOVIL (comercio) —") {
		t.Fatalf("sin rótulo: %s", out)
	}
}

// El dictamen recibe la clave de cada señal, para que el comando que sugiere se pueda correr (no `reject:<id>`).
func TestVerdictPromptCarriesSignalKeys(t *testing.T) {
	x := Subject{Signal: "reject:52", Kind: "reject", Name: "Motai X · rechazo", State: "warn"}
	out := signalKeys(&NowReport{Attention: []Subject{x}, Following: []Subject{x}})
	if strings.Count(out, "`reject:52`") != 1 || !strings.Contains(out, "Motai X · rechazo") {
		t.Fatalf("la tabla de claves: %q", out)
	}
	if signalKeys(&NowReport{}) != "" {
		t.Fatal("sin señales no va la sección")
	}
}
