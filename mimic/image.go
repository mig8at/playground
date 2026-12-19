package main

// El recorte de las imágenes de las páginas de Mimic. Mimic acepta dos tamaños y rechaza los demás: el logo de
// 256×256 y la foto de un producto de 800×800. Acá se lleva cualquier imagen a uno de esos dos, en Go puro (se prueba
// sin la Mac); sips sólo entra para convertir lo que Go no lee (WebP, HEIC, AVIF, TIFF).

import (
	"bytes"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/draw"
	_ "image/gif" // para leer un GIF
	"image/jpeg"
	"image/png"
	"io"
	"math"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

// kinds: los tamaños que acepta Mimic, uno por campo. El logo va en PNG. La foto va en JPG, que pesa menos, salvo
// que tenga transparencia: entonces va en PNG, para que la tienda la ponga sobre la base de su tema (clara u oscura)
// en vez de sobre un recuadro blanco.
var kinds = map[string]kindSpec{
	"logo":    {Size: 256, Format: "png", Fit: "contain"},
	"product": {Size: 800, Format: "jpg", Fit: "cover"},
}

type kindSpec struct {
	Size   int
	Format string // png | jpg
	// Fit por defecto. El logo va entero (contain): recortado al centro, un logo ancho pierde las letras de los
	// costados. La foto llena el cuadrado (cover), como se ve en la tienda.
	Fit string
}

// maxBytes es lo más que acepta Mimic por imagen.
const maxBytes = 1 << 20

// maxDownload es lo más que se baja de una URL: una foto de producto grande pesa unos megas, no más.
const maxDownload = 25 << 20

// prepared es una imagen ya del tamaño de su campo, lista para subir.
type prepared struct {
	Kind      string
	Data      []byte
	Format    string
	Width     int
	Height    int
	SrcWidth  int
	SrcHeight int
	Fit       string
}

// warning dice si hay algo que mirar: una imagen agrandada se ve borrosa.
func (p prepared) warning() string {
	if p.Fit == "cover" && (p.SrcWidth < p.Width || p.SrcHeight < p.Height) ||
		p.Fit == "contain" && p.SrcWidth < p.Width && p.SrcHeight < p.Height {
		return fmt.Sprintf("la original es de %d×%d, más chica que %d×%d: se agrandó y puede verse borrosa (buscá una más grande)",
			p.SrcWidth, p.SrcHeight, p.Width, p.Height)
	}
	return ""
}

// prepare lleva una imagen (los bytes de un archivo) al tamaño de su campo.
func prepare(kind string, data []byte, fit string) (prepared, error) {
	spec, ok := kinds[kind]
	if !ok {
		return prepared{}, fmt.Errorf("el tipo es «logo» (256×256) o «product» (800×800), no «%s»", kind)
	}
	if fit == "" {
		fit = spec.Fit
	}
	if fit != "cover" && fit != "contain" {
		return prepared{}, fmt.Errorf("--fit es «cover» (llena el cuadrado y recorta lo que sobra) o «contain» (entra entera, con relleno), no «%s»", fit)
	}
	src, err := decode(data)
	if err != nil {
		return prepared{}, err
	}
	b := src.Bounds()
	var dst *image.RGBA
	if fit == "cover" {
		dst = cover(src, spec.Size)
	} else {
		dst = contain(src, spec.Size)
	}
	format := spec.Format
	if hasAlpha(dst) {
		format = "png"
	}
	out, err := encode(dst, format)
	if err != nil {
		return prepared{}, err
	}
	return prepared{Kind: kind, Data: out, Format: format, Width: spec.Size, Height: spec.Size,
		SrcWidth: b.Dx(), SrcHeight: b.Dy(), Fit: fit}, nil
}

// decode lee PNG, JPG o GIF con Go; lo demás, convertido a PNG con sips (macOS lee WebP, HEIC, AVIF y TIFF).
func decode(data []byte) (image.Image, error) {
	if img, _, err := image.Decode(bytes.NewReader(data)); err == nil {
		return img, nil
	}
	head := strings.ToLower(string(data[:min(len(data), 512)]))
	if strings.Contains(head, "<svg") || strings.Contains(head, "<?xml") {
		return nil, errors.New("es un SVG: no entra (puede llevar código). Buscá el logo en PNG, o sacale una captura")
	}
	if strings.Contains(head, "<html") || strings.Contains(head, "<!doctype") {
		return nil, errors.New("no es una imagen: es una página HTML (¿la URL es la de la página y no la de la imagen?)")
	}
	converted, err := viaSips(data)
	if err != nil {
		return nil, fmt.Errorf("no la pude leer como imagen (ni con sips): %w", err)
	}
	img, _, err := image.Decode(bytes.NewReader(converted))
	if err != nil {
		return nil, fmt.Errorf("sips la convirtió pero no se lee: %w", err)
	}
	return img, nil
}

// viaSips convierte a PNG lo que Go no lee. Trabaja en una carpeta temporal propia y la borra.
func viaSips(data []byte) ([]byte, error) {
	if _, err := exec.LookPath("sips"); err != nil {
		return nil, errors.New("sips no está (es de macOS)")
	}
	dir, err := os.MkdirTemp("", "mimic-image-")
	if err != nil {
		return nil, err
	}
	defer os.RemoveAll(dir)
	in, out := filepath.Join(dir, "in"), filepath.Join(dir, "out.png")
	if err := os.WriteFile(in, data, 0o600); err != nil {
		return nil, err
	}
	cmd := exec.Command("sips", "-s", "format", "png", in, "--out", out)
	if msg, err := cmd.CombinedOutput(); err != nil {
		return nil, fmt.Errorf("%v: %s", err, strings.TrimSpace(string(msg)))
	}
	return os.ReadFile(out)
}

// toRGBA pasa la imagen a RGBA (premultiplicado: el promedio de píxeles con transparencia sale bien).
// hasAlpha dice si algún píxel deja ver lo de atrás.
func hasAlpha(img *image.RGBA) bool {
	for i := 3; i < len(img.Pix); i += 4 {
		if img.Pix[i] != 0xFF {
			return true
		}
	}
	return false
}

func toRGBA(src image.Image) *image.RGBA {
	b := src.Bounds()
	dst := image.NewRGBA(image.Rect(0, 0, b.Dx(), b.Dy()))
	draw.Draw(dst, dst.Bounds(), src, b.Min, draw.Src)
	return dst
}

// cover llena el cuadrado: toma el cuadrado del centro de la original y lo lleva a size.
func cover(src image.Image, size int) *image.RGBA {
	s := toRGBA(src)
	w, h := float64(s.Rect.Dx()), float64(s.Rect.Dy())
	side := math.Min(w, h)
	region := rect{X: (w - side) / 2, Y: (h - side) / 2, W: side, H: side}
	dst := image.NewRGBA(image.Rect(0, 0, size, size))
	resample(s, region, dst, dst.Rect)
	return dst
}

// contain la mete entera en el cuadrado, centrada, y rellena con el color de la esquina de arriba a la izquierda (el
// fondo de casi todos los logos y fotos de catálogo; transparente si el logo lo es).
func contain(src image.Image, size int) *image.RGBA {
	s := toRGBA(src)
	w, h := s.Rect.Dx(), s.Rect.Dy()
	scale := float64(size) / float64(max(w, h))
	dw, dh := max(1, int(math.Round(float64(w)*scale))), max(1, int(math.Round(float64(h)*scale)))
	dst := image.NewRGBA(image.Rect(0, 0, size, size))
	draw.Draw(dst, dst.Rect, &image.Uniform{C: s.RGBAAt(0, 0)}, image.Point{}, draw.Src)
	x0, y0 := (size-dw)/2, (size-dh)/2
	resample(s, rect{W: float64(w), H: float64(h)}, dst, image.Rect(x0, y0, x0+dw, y0+dh))
	return dst
}

type rect struct{ X, Y, W, H float64 }

// resample lleva la región de la original al rectángulo del destino. Al achicar, cada píxel es el promedio del área
// que cubre en la original (no se ve granulado); al agrandar, bilineal.
func resample(src *image.RGBA, from rect, dst *image.RGBA, to image.Rectangle) {
	sx := from.W / float64(to.Dx())
	sy := from.H / float64(to.Dy())
	for y := to.Min.Y; y < to.Max.Y; y++ {
		for x := to.Min.X; x < to.Max.X; x++ {
			fx := from.X + float64(x-to.Min.X)*sx
			fy := from.Y + float64(y-to.Min.Y)*sy
			var c color.RGBA
			if sx > 1 || sy > 1 {
				c = area(src, fx, fy, fx+sx, fy+sy)
			} else {
				c = bilinear(src, fx+sx/2-0.5, fy+sy/2-0.5)
			}
			dst.SetRGBA(x, y, c)
		}
	}
}

// area promedia los píxeles de [x0,x1)×[y0,y1), pesando los bordes por cuánto quedan adentro.
func area(src *image.RGBA, x0, y0, x1, y1 float64) color.RGBA {
	var r, g, b, a, total float64
	maxX, maxY := src.Rect.Dx(), src.Rect.Dy()
	for py := int(math.Floor(y0)); py < int(math.Ceil(y1)) && py < maxY; py++ {
		wy := math.Min(y1, float64(py+1)) - math.Max(y0, float64(py))
		if wy <= 0 || py < 0 {
			continue
		}
		for px := int(math.Floor(x0)); px < int(math.Ceil(x1)) && px < maxX; px++ {
			wx := math.Min(x1, float64(px+1)) - math.Max(x0, float64(px))
			if wx <= 0 || px < 0 {
				continue
			}
			w := wx * wy
			c := src.RGBAAt(px, py)
			r += float64(c.R) * w
			g += float64(c.G) * w
			b += float64(c.B) * w
			a += float64(c.A) * w
			total += w
		}
	}
	if total == 0 {
		return color.RGBA{}
	}
	return color.RGBA{R: round8(r / total), G: round8(g / total), B: round8(b / total), A: round8(a / total)}
}

// bilinear interpola entre los cuatro píxeles alrededor de (x, y).
func bilinear(src *image.RGBA, x, y float64) color.RGBA {
	maxX, maxY := src.Rect.Dx()-1, src.Rect.Dy()-1
	x = math.Max(0, math.Min(x, float64(maxX)))
	y = math.Max(0, math.Min(y, float64(maxY)))
	x0, y0 := int(x), int(y)
	x1, y1 := min(x0+1, maxX), min(y0+1, maxY)
	tx, ty := x-float64(x0), y-float64(y0)
	mix := func(a, b, c, d uint8) uint8 {
		top := float64(a)*(1-tx) + float64(b)*tx
		bottom := float64(c)*(1-tx) + float64(d)*tx
		return round8(top*(1-ty) + bottom*ty)
	}
	p00, p10, p01, p11 := src.RGBAAt(x0, y0), src.RGBAAt(x1, y0), src.RGBAAt(x0, y1), src.RGBAAt(x1, y1)
	return color.RGBA{
		R: mix(p00.R, p10.R, p01.R, p11.R), G: mix(p00.G, p10.G, p01.G, p11.G),
		B: mix(p00.B, p10.B, p01.B, p11.B), A: mix(p00.A, p10.A, p01.A, p11.A),
	}
}

func round8(v float64) uint8 { return uint8(math.Max(0, math.Min(255, math.Round(v)))) }

// encode escribe PNG o JPG. Un JPG va sobre blanco (no tiene transparencia) y baja de calidad hasta pesar menos de
// un mega.
func encode(img *image.RGBA, format string) ([]byte, error) {
	var buf bytes.Buffer
	if format == "png" {
		if err := png.Encode(&buf, img); err != nil {
			return nil, err
		}
		if buf.Len() > maxBytes {
			return nil, fmt.Errorf("pesa %d bytes, más de un mega: Mimic la rechaza", buf.Len())
		}
		return buf.Bytes(), nil
	}
	flat := image.NewRGBA(img.Rect)
	draw.Draw(flat, flat.Rect, image.White, image.Point{}, draw.Src)
	draw.Draw(flat, flat.Rect, img, image.Point{}, draw.Over)
	for q := 92; q >= 52; q -= 8 {
		buf.Reset()
		if err := jpeg.Encode(&buf, flat, &jpeg.Options{Quality: q}); err != nil {
			return nil, err
		}
		if buf.Len() <= maxBytes {
			return buf.Bytes(), nil
		}
	}
	return nil, fmt.Errorf("aun bajando la calidad pesa %d bytes, más de un mega: Mimic la rechaza", buf.Len())
}

// readSource lee un archivo de la Mac o baja una URL http(s). Lo bajado no se guarda: sólo se decodifica.
func readSource(src string) ([]byte, error) {
	if strings.HasPrefix(src, "http://") || strings.HasPrefix(src, "https://") {
		client := &http.Client{Timeout: 30 * time.Second}
		req, err := http.NewRequest("GET", src, nil)
		if err != nil {
			return nil, err
		}
		// Algunas tiendas no le dan la imagen a un cliente sin navegador.
		req.Header.Set("User-Agent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36")
		req.Header.Set("Accept", "image/avif,image/webp,image/png,image/jpeg,*/*;q=0.8")
		res, err := client.Do(req)
		if err != nil {
			return nil, fmt.Errorf("no se pudo bajar: %w", err)
		}
		defer res.Body.Close()
		if res.StatusCode/100 != 2 {
			return nil, fmt.Errorf("la URL contestó %d", res.StatusCode)
		}
		data, err := io.ReadAll(io.LimitReader(res.Body, maxDownload+1))
		if err != nil {
			return nil, err
		}
		if len(data) > maxDownload {
			return nil, fmt.Errorf("pesa más de %d megas: no es una foto de producto", maxDownload>>20)
		}
		return data, nil
	}
	data, err := os.ReadFile(src)
	if err != nil {
		return nil, fmt.Errorf("no la pude leer: %w", err)
	}
	return data, nil
}
