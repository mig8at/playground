package main

// Las fotos de producto modeladas: un modelo de Sculta (un motor 3D sin interfaz) se renderiza a 800×800, siempre con
// la misma cámara —desde adelante a la derecha y un poco arriba— encuadrada sola según el tamaño del producto. Así todo
// el catálogo sale con la misma luz y el mismo ángulo. Los modelos viven en mimic/catalog/<sku>.sculta, con el frente
// del producto hacia +y y el piso en z=0.

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
)

// views son las direcciones desde el producto hacia la cámara, por ángulo. La foto principal es «three-quarter»:
// adelante (+y), a la derecha (+x) y arriba (+z). Las mismas para todos los productos, así el catálogo es parejo.
var views = map[string]vec{
	"three-quarter": {0.62, 0.78, 0.42},
	"front":         {0, 1, 0.3},
	"side":          {1, 0.12, 0.32},
	"back":          {-0.62, -0.78, 0.42},
}

// defaultAngles son las fotos de la ficha de un producto modelado, en orden: la primera es la portada.
var defaultAngles = []string{"three-quarter", "front", "side"}

// look es cómo se fotografía un modelo: desde qué ángulo y, si se dice, de qué color (el de sus piezas «paint»).
type look struct {
	Angle string // un nombre de views; vacío es «three-quarter»
	Paint string // un color hexadecimal; vacío, el del modelo
}

// fovY es la apertura vertical de la cámara, en grados: angosta, para que el producto no se deforme.
const fovY = 30.0

// fill es cuánto del cuadro ocupa el producto (en su lado más largo), para que quede aire alrededor.
const fill = 0.82

// renderSize: el render de Sculta no suaviza las orillas (salen en escalera). Se renderiza al tamaño más grande que
// acepta (2048 por lado) y se achica a 800 promediando el área de cada píxel, que deja los bordes limpios.
const renderSize = 2048

type vec [3]float64

func (a vec) add(b vec) vec     { return vec{a[0] + b[0], a[1] + b[1], a[2] + b[2]} }
func (a vec) sub(b vec) vec     { return vec{a[0] - b[0], a[1] - b[1], a[2] - b[2]} }
func (a vec) mul(k float64) vec { return vec{a[0] * k, a[1] * k, a[2] * k} }
func (a vec) dot(b vec) float64 { return a[0]*b[0] + a[1]*b[1] + a[2]*b[2] }
func (a vec) cross(b vec) vec {
	return vec{a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0]}
}
func (a vec) norm() vec { return a.mul(1 / math.Sqrt(a.dot(a))) }
func (a vec) round(d int) vec {
	p := math.Pow(10, float64(d))
	return vec{math.Round(a[0]*p) / p, math.Round(a[1]*p) / p, math.Round(a[2]*p) / p}
}
func lerp(a, b vec, t float64) vec { return a.add(b.sub(a).mul(t)) }

// camera es el cuadro que lee `sculta render --camera`.
type camera struct {
	Eye    vec     `json:"eye"`
	Target vec     `json:"target"`
	Up     vec     `json:"up"`
	Width  int     `json:"width"`
	Height int     `json:"height"`
	FovY   float64 `json:"fov_y_degrees"`
}

// frame calcula la cámara que encuadra la caja [lo, hi] en un cuadro de size×size: apunta al centro de la caja y se
// aleja hasta que las ocho esquinas entran en la fracción fill del cuadro (búsqueda binaria de la distancia).
func frame(lo, hi vec, size int, view vec) camera {
	center := lerp(lo, hi, 0.5)
	dir := view.norm()
	up := vec{0, 0, 1}
	limit := math.Tan(fovY*math.Pi/360) * fill
	fits := func(dist float64) bool {
		eye := center.add(dir.mul(dist))
		f := center.sub(eye).norm()
		r := f.cross(up).norm()
		u := r.cross(f)
		for _, c := range corners(lo, hi) {
			d := c.sub(eye)
			depth := d.dot(f)
			if depth <= 0 || math.Abs(d.dot(r))/depth > limit || math.Abs(d.dot(u))/depth > limit {
				return false
			}
		}
		return true
	}
	diag := math.Sqrt(hi.sub(lo).dot(hi.sub(lo)))
	near, far := 0.0, diag*50+1
	for range 60 {
		mid := (near + far) / 2
		if fits(mid) {
			far = mid
		} else {
			near = mid
		}
	}
	return camera{Eye: center.add(dir.mul(far)).round(4), Target: center.round(4), Up: up, Width: size, Height: size, FovY: fovY}
}

func corners(lo, hi vec) []vec {
	out := make([]vec, 0, 8)
	for _, x := range []float64{lo[0], hi[0]} {
		for _, y := range []float64{lo[1], hi[1]} {
			for _, z := range []float64{lo[2], hi[2]} {
				out = append(out, vec{x, y, z})
			}
		}
	}
	return out
}

// scultaPath: el binario de Sculta, en el PATH o donde lo deja su instalador.
func scultaPath() (string, error) {
	if p, err := exec.LookPath("sculta"); err == nil {
		return p, nil
	}
	home, _ := os.UserHomeDir()
	p := filepath.Join(home, ".local", "bin", "sculta")
	if _, err := os.Stat(p); err == nil {
		return p, nil
	}
	return "", errors.New("no está Sculta (se instala con su script: github.com/wrong-nebula/sculta); lo instala Miguel, no un agente")
}

// bounds evalúa el modelo y devuelve la caja de todas sus piezas.
func bounds(sculta, model string) (vec, vec, error) {
	out, err := exec.Command(sculta, "eval", "--scene", "--no-strict", "--json", model).Output()
	var res struct {
		OK    bool   `json:"ok"`
		Text  string `json:"text"`
		Error string `json:"error"`
		Parts map[string]struct {
			Min vec `json:"bbox_min"`
			Max vec `json:"bbox_max"`
		} `json:"parts"`
	}
	if jerr := json.Unmarshal(out, &res); jerr != nil {
		msg := strings.TrimSpace(string(out))
		var ee *exec.ExitError
		if errors.As(err, &ee) {
			msg = strings.TrimSpace(msg + " " + string(ee.Stderr))
		}
		return vec{}, vec{}, fmt.Errorf("Sculta no pudo con %s: %s", model, msg)
	}
	if !res.OK || len(res.Parts) == 0 {
		return vec{}, vec{}, fmt.Errorf("Sculta no pudo con %s: %s%s", model, res.Error, res.Text)
	}
	lo, hi := vec{math.Inf(1), math.Inf(1), math.Inf(1)}, vec{math.Inf(-1), math.Inf(-1), math.Inf(-1)}
	for _, p := range res.Parts {
		for i := range 3 {
			lo[i] = math.Min(lo[i], p.Min[i])
			hi[i] = math.Max(hi[i], p.Max[i])
		}
	}
	return lo, hi, nil
}

// renderModel renderiza un modelo con la cámara del catálogo a un PNG grande (renderSize), para achicarlo a size×size
// (prepare lo hace promediando), y devuelve sus bytes. Con l.Paint, el modelo se pinta antes (paintModel).
func renderModel(model string, size int, l look) ([]byte, error) {
	sculta, err := scultaPath()
	if err != nil {
		return nil, err
	}
	angle := l.Angle
	if angle == "" {
		angle = defaultAngles[0]
	}
	view, ok := views[angle]
	if !ok {
		return nil, fmt.Errorf("no conozco el ángulo «%s»: van %s", angle, angleNames())
	}
	dir, err := os.MkdirTemp("", "mimic-model-")
	if err != nil {
		return nil, err
	}
	defer os.RemoveAll(dir)
	if l.Paint != "" {
		src, err := os.ReadFile(model)
		if err != nil {
			return nil, err
		}
		painted, err := paintModel(string(src), l.Paint)
		if err != nil {
			return nil, fmt.Errorf("%s: %w", filepath.Base(model), err)
		}
		model = filepath.Join(dir, "model.sculta")
		if err := os.WriteFile(model, []byte(painted), 0o600); err != nil {
			return nil, err
		}
	}
	lo, hi, err := bounds(sculta, model)
	if err != nil {
		return nil, err
	}
	cam, _ := json.Marshal(frame(lo, hi, max(size, renderSize), view))
	camFile, png := filepath.Join(dir, "camera.json"), filepath.Join(dir, "render.png")
	if err := os.WriteFile(camFile, cam, 0o600); err != nil {
		return nil, err
	}
	if msg, err := exec.Command(sculta, "render", "--scene", "--no-strict", "--camera", camFile, "-o", png, model).CombinedOutput(); err != nil {
		return nil, fmt.Errorf("Sculta no renderizó %s: %s", model, strings.TrimSpace(string(msg)))
	}
	data, err := os.ReadFile(png)
	if err != nil {
		return nil, err
	}
	return cutout(data)
}

func angleNames() string {
	names := make([]string, 0, len(views))
	for k := range views {
		names = append(names, "«"+k+"»")
	}
	sort.Strings(names)
	return strings.Join(names, ", ")
}

// paintLine es la línea del modelo que dice qué materiales cambian con el color: «# paint: fabric, cushions».
var paintLine = regexp.MustCompile(`(?m)^#\s*paint:\s*([^(\n]+)`)

// paintModel pinta el modelo del color hex: los materiales de su línea «# paint:» toman ese color. El primero lo
// toma tal cual y los demás guardan con él la proporción que tenían (unos cojines un poco más claros que la tela
// siguen siéndolo), así el producto no queda plano.
func paintModel(src, hex string) (string, error) {
	target, err := parseHex(hex)
	if err != nil {
		return "", err
	}
	m := paintLine.FindStringSubmatch(src)
	if m == nil {
		return "", errors.New("el modelo no dice qué piezas cambian de color: le falta la línea «# paint: material, …»")
	}
	var names []string
	for _, n := range strings.Split(m[1], ",") {
		if n = strings.TrimSpace(n); n != "" {
			names = append(names, n)
		}
	}
	var ref vec
	for i, name := range names {
		re := regexp.MustCompile(`mat\("` + regexp.QuoteMeta(name) + `",\s*color=\(([^)]*)\)`)
		found := re.FindStringSubmatch(src)
		if found == nil {
			return "", fmt.Errorf("la línea «# paint:» nombra «%s», que no es un material del modelo", name)
		}
		orig, err := parseTriple(found[1])
		if err != nil {
			return "", fmt.Errorf("el color de «%s»: %w", name, err)
		}
		if i == 0 {
			ref = orig
		}
		var c vec
		for k := range 3 {
			c[k] = target[k]
			if ref[k] > 0.001 {
				c[k] = target[k] * orig[k] / ref[k]
			}
			c[k] = math.Min(1, math.Max(0, c[k]))
		}
		repl := fmt.Sprintf(`mat("%s", color=(%.3f,%.3f,%.3f)`, name, c[0], c[1], c[2])
		src = re.ReplaceAllLiteralString(src, repl)
	}
	return src, nil
}

// parseHex lee «#5e7a70» (o «#abc») como un color de 0 a 1 por canal.
func parseHex(hex string) (vec, error) {
	h := strings.TrimPrefix(strings.TrimSpace(hex), "#")
	if len(h) == 3 {
		h = string([]byte{h[0], h[0], h[1], h[1], h[2], h[2]})
	}
	var r, g, b int
	if len(h) != 6 {
		return vec{}, fmt.Errorf("el color va en hexadecimal («#5e7a70»), no %q", hex)
	}
	if _, err := fmt.Sscanf(h, "%02x%02x%02x", &r, &g, &b); err != nil {
		return vec{}, fmt.Errorf("el color va en hexadecimal («#5e7a70»), no %q", hex)
	}
	return vec{float64(r) / 255, float64(g) / 255, float64(b) / 255}, nil
}

func parseTriple(text string) (vec, error) {
	parts := strings.Split(text, ",")
	if len(parts) != 3 {
		return vec{}, fmt.Errorf("no es un color (r,g,b): %q", text)
	}
	var v vec
	for i, p := range parts {
		if _, err := fmt.Sscanf(strings.TrimSpace(p), "%g", &v[i]); err != nil {
			return vec{}, fmt.Errorf("no es un color (r,g,b): %q", text)
		}
	}
	return v, nil
}

// catalogDir: los modelos del catálogo, al lado de este código.
func catalogDir() string {
	if root := os.Getenv("MY_TOOLS_ROOT"); root != "" {
		return filepath.Join(root, "mimic", "catalog")
	}
	return filepath.Join("mimic", "catalog")
}

// catalogModels: los .sculta del catálogo, por nombre.
func catalogModels() ([]string, error) {
	files, err := filepath.Glob(filepath.Join(catalogDir(), "*.sculta"))
	if err != nil {
		return nil, err
	}
	if len(files) == 0 {
		return nil, fmt.Errorf("no hay modelos en %s", catalogDir())
	}
	sort.Strings(files)
	return files, nil
}

// cmdModel: `mimic model <archivo.sculta|sku> [salida.png] [--upload]` renderiza un modelo como foto de producto.
// `mimic catalog [--out carpeta] [--upload]` hace lo mismo con todo el catálogo.
func cmdModel(c *client, o opts) error {
	if len(o.args) < 1 || len(o.args) > 2 {
		return usageError{"model lleva el modelo (un .sculta o el nombre de uno del catálogo)"}
	}
	model := o.args[0]
	if !strings.HasSuffix(model, ".sculta") {
		model = filepath.Join(catalogDir(), model+".sculta")
	}
	out := strings.TrimSuffix(filepath.Base(model), ".sculta") + ".png"
	if len(o.args) == 2 {
		out = o.args[1]
	}
	res, err := modelPhoto(c, model, out, o.upload, look{Angle: o.angle, Paint: o.color})
	if err != nil {
		return err
	}
	return emit(o, res, res["path"].(string))
}

func cmdCatalog(c *client, o opts) error {
	models, err := catalogModels()
	if err != nil {
		return err
	}
	dir := o.out
	if dir == "" {
		dir = "."
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	var all []map[string]any
	var failed []string
	for _, m := range models {
		name := strings.TrimSuffix(filepath.Base(m), ".sculta")
		res, err := modelPhoto(c, m, filepath.Join(dir, name+".png"), o.upload, look{Angle: o.angle})
		if err != nil {
			fmt.Fprintln(os.Stderr, "mimic:", err)
			failed = append(failed, name)
			continue
		}
		res["sku"] = name
		all = append(all, res)
		if !o.json {
			fmt.Printf("%-14s %s\n", name, res["path"])
		}
	}
	if o.json {
		if err := emit(o, all, ""); err != nil {
			return err
		}
	}
	if len(failed) > 0 {
		return fmt.Errorf("no salieron: %s", strings.Join(failed, ", "))
	}
	return nil
}

// modelPhoto renderiza, lleva a 800×800 en PNG sin fondo (la foto de producto), la escribe en out y, si se pide, la sube.
func modelPhoto(c *client, model, out string, upload bool, l look) (map[string]any, error) {
	size := kinds["product"].Size
	png, err := renderModel(model, size, l)
	if err != nil {
		return nil, err
	}
	p, err := prepare("product", png, "cover")
	if err != nil {
		return nil, err
	}
	if err := os.WriteFile(out, p.Data, 0o644); err != nil {
		return nil, err
	}
	res := map[string]any{"model": model, "file": out, "path": out, "bytes": len(p.Data)}
	if upload {
		u, err := c.upload(p.Data, p.Format)
		if err != nil {
			return nil, err
		}
		res["path"] = u.Path
	}
	return res, nil
}
