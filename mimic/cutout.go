package main

// La foto de un modelo sale sin fondo. Sculta pinta detrás un degradé vertical claro (cada fila de un solo color) y no
// sabe dejarlo transparente, así que se saca acá: lo que en su fila es del color del fondo, sale. Debajo queda una
// sombra suave, que asienta al producto sobre la base que le ponga la tienda, clara u oscura.
//
// Se recorta sobre el render grande, que no suaviza las orillas: la máscara sale exacta, y al achicarla a 800×800 las
// orillas quedan suaves solas.

import (
	"bytes"
	"errors"
	"image"
	"image/color"
	"image/png"
	"math"
)

const (
	// bgTolerance: cuánto se puede alejar un píxel del color de su fila, por canal, para contar como fondo.
	bgTolerance = 3
	// La sombra: cuánto baja (en fracción del lado), cuánto se difumina y qué tan oscura es en el centro.
	shadowDrop    = 0.012
	shadowBlur    = 0.022
	shadowOpacity = 0.26
)

// cutout le saca el fondo a un render de Sculta y le pone la sombra. Devuelve un PNG con transparencia.
func cutout(data []byte) ([]byte, error) {
	src, err := decode(data)
	if err != nil {
		return nil, err
	}
	img := toRGBA(src)
	w, h := img.Rect.Dx(), img.Rect.Dy()
	if w < 2 || h < 2 {
		return nil, errors.New("el render salió vacío")
	}
	top, bottom := img.RGBAAt(0, 0), img.RGBAAt(0, h-1)
	mask := make([]float32, w*h) // 1 donde hay producto
	found := false
	for y := 0; y < h; y++ {
		// El fondo de la fila: el de sus bordes, que el encuadre deja libres. Si el producto llegara a tocar uno, el
		// degradé entre la primera y la última fila.
		bg := img.RGBAAt(0, y)
		if !near(bg, img.RGBAAt(w-1, y)) {
			bg = mix(top, bottom, float64(y)/float64(h-1))
		}
		for x := 0; x < w; x++ {
			if !near(img.RGBAAt(x, y), bg) {
				mask[y*w+x] = 1
				found = true
			}
		}
	}
	if !found {
		return nil, errors.New("el render no tiene producto: sólo fondo")
	}
	side := float64(max(w, h))
	drop := int(math.Round(side * shadowDrop))
	shadow := make([]float32, w*h)
	for y := drop; y < h; y++ {
		copy(shadow[y*w:(y+1)*w], mask[(y-drop)*w:(y-drop+1)*w])
	}
	r := max(1, int(math.Round(side*shadowBlur/3)))
	for range 3 { // tres pasadas de caja se parecen a una gaussiana
		boxBlur(shadow, w, h, r)
	}
	out := image.NewRGBA(img.Rect)
	for i := range mask {
		o := i * 4
		if mask[i] == 1 {
			copy(out.Pix[o:o+4], img.Pix[o:o+4])
			out.Pix[o+3] = 0xFF
			continue
		}
		// Negro con alfa: en RGBA premultiplicado, el color de una sombra negra es 0.
		out.Pix[o+3] = round8(float64(shadow[i]) * shadowOpacity * 255)
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, out); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

func near(a, b color.RGBA) bool {
	d := func(x, y uint8) bool { return math.Abs(float64(x)-float64(y)) <= bgTolerance }
	return d(a.R, b.R) && d(a.G, b.G) && d(a.B, b.B)
}

func mix(a, b color.RGBA, t float64) color.RGBA {
	m := func(x, y uint8) uint8 { return round8(float64(x)*(1-t) + float64(y)*t) }
	return color.RGBA{m(a.R, b.R), m(a.G, b.G), m(a.B, b.B), 0xFF}
}

// boxBlur promedia cada valor con sus vecinos a r de distancia, primero por filas y después por columnas.
func boxBlur(v []float32, w, h, r int) {
	line := make([]float32, max(w, h))
	pass := func(n int, at func(i int) int) {
		var sum float32
		for i := -r; i <= r; i++ {
			sum += v[at(min(max(i, 0), n-1))]
		}
		for i := 0; i < n; i++ {
			line[i] = sum / float32(2*r+1)
			sum += v[at(min(i+r+1, n-1))] - v[at(max(i-r, 0))]
		}
		for i := 0; i < n; i++ {
			v[at(i)] = line[i]
		}
	}
	for y := 0; y < h; y++ {
		pass(w, func(i int) int { return y*w + i })
	}
	for x := 0; x < w; x++ {
		pass(h, func(i int) int { return i*w + x })
	}
}
