package main

import (
	"bytes"
	"image"
	"math"
	"path/filepath"
	"strings"
	"testing"
)

// La cámara del catálogo encuadra cualquier caja: todas las esquinas entran en el cuadro con aire alrededor, y la más
// afuera queda justo en el borde del aire (no se aleja de más). Igual para una cama (2 m) que para un celular (16 cm).
func TestFrame(t *testing.T) {
	for _, box := range [][2]vec{
		{{-0.91, -1.14, 0}, {0.91, 1.05, 1.09}},   // la cama
		{{-0.04, -0.005, 0}, {0.04, 0.005, 0.16}}, // un celular
		{{-1, -0.3, 0}, {1, 0.3, 0.5}},            // algo largo y bajo
	} {
		cam := frame(box[0], box[1], 800, views["three-quarter"])
		f := cam.Target.sub(cam.Eye).norm()
		r := f.cross(cam.Up).norm()
		u := r.cross(f)
		limit := math.Tan(fovY*math.Pi/360) * fill
		worst := 0.0
		for _, c := range corners(box[0], box[1]) {
			d := c.sub(cam.Eye)
			depth := d.dot(f)
			worst = math.Max(worst, math.Max(math.Abs(d.dot(r)), math.Abs(d.dot(u)))/depth)
		}
		if worst > limit*1.002 || worst < limit*0.98 {
			t.Errorf("caja %v: la esquina más afuera queda en %.4f del borde, quería %.4f", box, worst, limit)
		}
		if cam.Width != 800 || cam.Height != 800 || cam.Up != (vec{0, 0, 1}) {
			t.Errorf("cámara: %+v", cam)
		}
	}
}

// Cada modelo del catálogo renderiza a una foto de producto de 800×800. Necesita Sculta: sin él, el test lo dice y
// no pasa por verde.
func TestCatalogRenders(t *testing.T) {
	if _, err := scultaPath(); err != nil {
		t.Skip("sin Sculta en esta máquina: los modelos no se comprobaron")
	}
	models, err := filepath.Glob("catalog/*.sculta")
	if err != nil || len(models) < 10 {
		t.Fatalf("el catálogo tiene %d modelos: %v", len(models), err)
	}
	for _, m := range models {
		png, err := renderModel(m, 800, look{})
		if err != nil {
			t.Errorf("%s: %v", m, err)
			continue
		}
		p, err := prepare("product", png, "cover")
		if err != nil {
			t.Errorf("%s: %v", m, err)
			continue
		}
		cfg, _, err := image.DecodeConfig(bytes.NewReader(p.Data))
		if err != nil || cfg.Width != 800 || cfg.Height != 800 {
			t.Errorf("%s: salió %dx%d (%v)", m, cfg.Width, cfg.Height, err)
		}
	}
}

// El color pinta las piezas de la línea «# paint:»: la primera toma el color tal cual y las demás guardan su
// proporción con ella; lo que no está en la línea no cambia.
func TestPaintModel(t *testing.T) {
	src := "# paint: back, front\n" +
		`a = box(1,1,1) | mat("back", color=(0.50,0.50,0.50))` + "\n" +
		`b = box(1,1,1) | mat("front", color=(0.25,0.25,0.25))` + "\n" +
		`c = box(1,1,1) | mat("screen", color=(0.10,0.10,0.10))` + "\n"
	out, err := paintModel(src, "#cc6600")
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{`mat("back", color=(0.800,0.400,0.000)`, `mat("front", color=(0.400,0.200,0.000)`, `mat("screen", color=(0.10,0.10,0.10)`} {
		if !strings.Contains(out, want) {
			t.Errorf("falta %s en:\n%s", want, out)
		}
	}
	if _, err := paintModel("a = box(1,1,1)", "#fff"); err == nil {
		t.Error("un modelo sin «# paint:» se pinta sin avisar")
	}
	if _, err := paintModel(src, "rojo"); err == nil {
		t.Error("un color que no es hexadecimal pasa")
	}
}
