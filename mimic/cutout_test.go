package main

import (
	"bytes"
	"image"
	"image/color"
	"image/png"
	"testing"
)

// Un render de mentira: el degradé vertical de Sculta y un producto cuadrado en el medio, casi del color del fondo.
func fakeRender(t *testing.T) []byte {
	t.Helper()
	const s = 200
	img := image.NewRGBA(image.Rect(0, 0, s, s))
	for y := 0; y < s; y++ {
		bg := mix(color.RGBA{246, 248, 252, 255}, color.RGBA{234, 237, 244, 255}, float64(y)/(s-1))
		for x := 0; x < s; x++ {
			img.SetRGBA(x, y, bg)
		}
	}
	for y := 60; y < 140; y++ {
		for x := 60; x < 140; x++ {
			img.SetRGBA(x, y, color.RGBA{232, 232, 232, 255}) // blanco como el colchón: no se confunde con el fondo
		}
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func TestCutoutLeavesTheProductAndItsShadow(t *testing.T) {
	data, err := cutout(fakeRender(t))
	if err != nil {
		t.Fatal(err)
	}
	src, err := png.Decode(bytes.NewReader(data))
	if err != nil {
		t.Fatal(err)
	}
	img := toRGBA(src)
	if a := img.RGBAAt(5, 5).A; a != 0 {
		t.Errorf("el fondo de la esquina quedó con alfa %d, se esperaba 0", a)
	}
	if c := img.RGBAAt(100, 100); c != (color.RGBA{232, 232, 232, 255}) {
		t.Errorf("el producto cambió: %v", c)
	}
	if a := img.RGBAAt(100, 142).A; a == 0 {
		t.Error("debajo del producto no hay sombra")
	}
	if c := img.RGBAAt(100, 142); c.R != 0 || c.G != 0 || c.B != 0 {
		t.Errorf("la sombra no es negra: %v", c)
	}
}

func TestProductPhotoIsPNGOnlyWithTransparency(t *testing.T) {
	cut, err := cutout(fakeRender(t))
	if err != nil {
		t.Fatal(err)
	}
	p, err := prepare("product", cut, "cover")
	if err != nil {
		t.Fatal(err)
	}
	if p.Format != "png" {
		t.Errorf("con transparencia salió %s, se esperaba png", p.Format)
	}
	p, err = prepare("product", fakeRender(t), "cover")
	if err != nil {
		t.Fatal(err)
	}
	if p.Format != "jpg" {
		t.Errorf("una foto sin transparencia salió %s, se esperaba jpg", p.Format)
	}
}

func TestCutoutRefusesAnEmptyRender(t *testing.T) {
	img := image.NewRGBA(image.Rect(0, 0, 50, 50))
	for i := range img.Pix {
		img.Pix[i] = 240
	}
	var buf bytes.Buffer
	_ = png.Encode(&buf, img)
	if _, err := cutout(buf.Bytes()); err == nil {
		t.Error("un render sin producto debería fallar")
	}
}
