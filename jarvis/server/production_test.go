package main

import (
	"os"
	"path/filepath"
	"testing"
)

// Un flujo de producción se lee con su marca y una grabación nueva no se la saca.
func TestProductionFlowKeepsItsMark(t *testing.T) {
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
		fl, err := getFlow("vtex", id)
		if err != nil {
			t.Fatalf("%s: %v", id, err)
		}
		if !fl.Production {
			t.Errorf("%s no está marcado \"production\": true", id)
		}
	}
}
