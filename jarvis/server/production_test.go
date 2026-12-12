package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Qué paso espera el sí en una repetición: el criterio de jarvis/irreversible más las apps de práctica y los flujos de
// producción (replay.go, stepDanger).
func TestStepDanger(t *testing.T) {
	real, practice, prod := &Replay{}, &Replay{practice: true}, &Replay{Production: true}
	cases := []struct {
		name string
		rp   *Replay
		st   Step
		want bool
	}{
		{"SAVE en un sitio real", real, Step{Action: "click", Target: "SAVE"}, true},
		{"Guardar en una app de práctica", practice, Step{Action: "click", Target: "Guardar"}, false},
		{"Eliminar en una app de práctica", practice, Step{Action: "click", Target: "Eliminar Revisar inventario"}, true},
		{"elegir production", real, Step{Action: "select", Target: "Ambiente de Creditop", Value: "production"}, true},
		{"elegir develop", real, Step{Action: "select", Target: "Ambiente de Creditop", Value: "develop"}, false},
		{"desmarcar en un flujo común", real, Step{Action: "uncheck", Target: "Auto-onboarding con Creditop"}, false},
		{"desmarcar en un flujo de producción", prod, Step{Action: "uncheck", Target: "Auto-onboarding con Creditop"}, true},
		{"escribir en un flujo de producción", prod, Step{Action: "fill", Target: "Nombre", Value: "x"}, true},
		{"continuar en un sitio real", real, Step{Action: "click", Target: "Continuar"}, false},
	}
	for _, c := range cases {
		if got, why := stepDanger(c.rp, c.st); got != c.want || (got && why == "") {
			t.Errorf("%s: danger=%v (%q), quería %v", c.name, got, why, c.want)
		}
	}
}

// Un flujo de producción no arranca en automático sin la confirmación explícita (y lo dice antes de abrir nada).
func TestProductionFlowNeedsConfirmation(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("JARVIS_FLOWS", dir)
	if err := os.MkdirAll(filepath.Join(dir, "shop"), 0o755); err != nil {
		t.Fatal(err)
	}
	flow := `{"name": "Pasar a producción", "meta": "x", "start": "https://shop.example/admin", "production": true,
	  "created": "2026-12-12T00:00:00Z", "steps": [{"action": "select", "target": "Ambiente", "value": "production"}]}`
	if err := os.WriteFile(filepath.Join(dir, "shop", "to-prod.json"), []byte(flow), 0o644); err != nil {
		t.Fatal(err)
	}
	var r *Runner // no llega a usarse: la negativa va antes de abrir la sesión
	err := r.LiveReplayFlow("shop", "to-prod", "auto", nil, "", false)
	if err == nil || !strings.Contains(err.Error(), "PRODUCCIÓN") {
		t.Fatalf("en auto sin confirmar tenía que negarse, dio %v", err)
	}
	// El modo por defecto (vacío) es auto: también se niega.
	if err := r.LiveReplayFlow("shop", "to-prod", "", nil, "", false); err == nil {
		t.Fatal("con el modo vacío (auto) tenía que negarse")
	}
	fl, err := getFlow("shop", "to-prod")
	if err != nil || !fl.Production {
		t.Fatalf("el flujo tenía que leerse como de producción: %+v %v", fl, err)
	}
	// Una grabación nueva del mismo flujo no le saca la marca.
	if got := mergeInto(fl, Flow{Name: "otra"}); !got.Production {
		t.Error("mergeInto le sacó la marca de producción")
	}
}

// Los dos flujos grabados sobre VTEX master que cambian su configuración quedan marcados (revisión del 2026-12-12, J3).
func TestVTEXMasterFlowsAreProduction(t *testing.T) {
	t.Setenv("JARVIS_FLOWS", "")
	t.Setenv("JARVIS_FLUJOS", "")
	for _, id := range []string{
		"pasar-la-app-creditop-master-a-ambiente-produccion-para-la-p",
		"apagar-el-auto-onboarding-de-la-app-creditop-master-para-la",
	} {
		fl, err := getFlow("creditop-myvtex-com", id)
		if err != nil {
			t.Fatalf("%s: %v", id, err)
		}
		if !fl.Production {
			t.Errorf("%s no está marcado \"production\": true", id)
		}
	}
}
