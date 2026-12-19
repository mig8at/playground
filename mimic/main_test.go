package main

import (
	"bytes"
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

func pngOf(t *testing.T, w, h int, fill func(x, y int) color.Color) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			img.Set(x, y, fill(x, y))
		}
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func size(t *testing.T, data []byte) (int, int, string) {
	t.Helper()
	cfg, format, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		t.Fatal(err)
	}
	return cfg.Width, cfg.Height, format
}

// Cualquier tamaño de entrada sale del tamaño exacto de su campo, en su formato.
func TestPrepareSizes(t *testing.T) {
	gray := func(int, int) color.Color { return color.Gray{Y: 128} }
	for _, tc := range []struct {
		kind   string
		w, h   int
		side   int
		format string
	}{
		{"logo", 400, 300, 256, "png"},
		{"logo", 90, 30, 256, "png"},
		{"product", 1200, 900, 800, "jpeg"},
		{"product", 640, 1400, 800, "jpeg"},
		{"product", 800, 800, 800, "jpeg"},
	} {
		p, err := prepare(tc.kind, pngOf(t, tc.w, tc.h, gray), "")
		if err != nil {
			t.Fatalf("%s %dx%d: %v", tc.kind, tc.w, tc.h, err)
		}
		w, h, format := size(t, p.Data)
		if w != tc.side || h != tc.side || format != tc.format || len(p.Data) > maxBytes {
			t.Errorf("%s %dx%d: salió %dx%d %s de %d bytes", tc.kind, tc.w, tc.h, w, h, format, len(p.Data))
		}
	}
	if _, err := prepare("icon", pngOf(t, 10, 10, gray), ""); err == nil {
		t.Error("un tipo que no existe se rechaza")
	}
	if _, err := prepare("logo", []byte(`<svg xmlns="http://www.w3.org/2000/svg"></svg>`), ""); err == nil || !strings.Contains(err.Error(), "SVG") {
		t.Errorf("un SVG se rechaza diciéndolo: %v", err)
	}
	if p, _ := prepare("product", pngOf(t, 300, 300, gray), ""); p.warning() == "" {
		t.Error("una foto agrandada avisa que puede verse borrosa")
	}
}

// El logo va entero (contain): un logo ancho, rojo a la izquierda y azul a la derecha, conserva los dos colores con
// relleno arriba y abajo. La foto llena el cuadrado (cover): se pierden los costados.
func TestFit(t *testing.T) {
	wide := pngOf(t, 600, 200, func(x, _ int) color.Color {
		if x < 100 {
			return color.RGBA{R: 255, A: 255}
		}
		if x >= 500 {
			return color.RGBA{B: 255, A: 255}
		}
		return color.White
	})
	decode := func(data []byte) image.Image {
		img, _, err := image.Decode(bytes.NewReader(data))
		if err != nil {
			t.Fatal(err)
		}
		return img
	}
	logo, err := prepare("logo", wide, "")
	if err != nil {
		t.Fatal(err)
	}
	img := decode(logo.Data)
	if r, _, _, _ := img.At(10, 128).RGBA(); r>>8 < 200 {
		t.Error("contain: el rojo de la izquierda sigue")
	}
	if _, _, b, _ := img.At(245, 128).RGBA(); b>>8 < 200 {
		t.Error("contain: el azul de la derecha sigue")
	}
	if _, _, b, _ := img.At(250, 10).RGBA(); b>>8 > 100 {
		t.Error("contain: arriba va el relleno del color de la esquina (rojo), no el logo")
	}
	photo, err := prepare("product", wide, "")
	if err != nil {
		t.Fatal(err)
	}
	img = decode(photo.Data)
	if r, g, b, _ := img.At(5, 400).RGBA(); r>>8 < 230 || g>>8 < 230 || b>>8 < 230 {
		t.Errorf("cover: los costados rojo y azul quedan afuera (%d %d %d)", r>>8, g>>8, b>>8)
	}
	if _, err := prepare("logo", wide, "stretch"); err == nil {
		t.Error("un --fit que no existe se rechaza")
	}
}

// page: las imágenes del JSON que son archivos o URLs se recortan a su campo, se suben y el dictado las nombra por
// su ruta; lo que ya es una ruta de Mimic queda.
func TestPageResolvesImages(t *testing.T) {
	type got struct {
		uploads []string
		body    map[string]any
		params  map[string]string
	}
	var g got
	photo := pngOf(t, 1000, 700, func(int, int) color.Color { return color.RGBA{G: 200, A: 255} })
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == "/remote/sofa.png":
			w.Write(photo)
		case r.Method == "POST" && r.URL.Path == "/api/images":
			data, _ := io.ReadAll(r.Body)
			cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
			if err != nil {
				http.Error(w, `{"error":"no es imagen"}`, 415)
				return
			}
			id := strings.Repeat("a", 31) + string(rune('0'+len(g.uploads)))
			ext := ".png"
			if r.Header.Get("Content-Type") == "image/jpeg" {
				ext = ".jpg"
			}
			g.uploads = append(g.uploads, r.Header.Get("Content-Type")+" "+strconv.Itoa(cfg.Width)+"x"+strconv.Itoa(cfg.Height))
			json.NewEncoder(w).Encode(map[string]any{"id": id + ext, "path": "/api/images/" + id + ext})
		case r.Method == "GET" && r.URL.Path == "/api/dictations":
			// lo dictado antes: la tienda ya tiene su token, y el JSON nuevo no lo trae
			w.Write([]byte(`[{"route":"store","response":{"body":"{\"name\":\"Viejo\",\"token\":\"tk-viejo\"}"}}]`))
		case r.Method == "POST" && r.URL.Path == "/api/providers/ecommerce/routes/store/dictations":
			var env struct {
				Request struct {
					Params map[string]string `json:"params"`
				} `json:"request"`
				Response struct {
					Body map[string]any `json:"body"`
				} `json:"response"`
			}
			json.NewDecoder(r.Body).Decode(&env)
			g.body, g.params = env.Response.Body, env.Request.Params
			w.Write([]byte(`{}`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	dir := t.TempDir()
	os.WriteFile(filepath.Join(dir, "logo.png"), pngOf(t, 300, 120, func(int, int) color.Color { return color.Black }), 0o644)
	body := `{"name":"Amoblando","logo":"logo.png","products":[
		{"name":"Sofá","price":1,"image":"` + srv.URL + `/remote/sofa.png"},
		{"name":"Mesa","price":2,"image":"/api/images/` + strings.Repeat("b", 32) + `.jpg"},
		{"name":"Silla","price":3}]}`
	file := filepath.Join(dir, "tienda.json")
	os.WriteFile(file, []byte(body), 0o644)

	o, _ := parse([]string{"store", "c390eed9", file, "--mimic", srv.URL})
	if err := cmdPage(newClient(srv.URL), o); err != nil {
		t.Fatal(err)
	}
	if strings.Join(g.uploads, ",") != "image/png 256x256,image/jpeg 800x800" {
		t.Errorf("se suben el logo de 256 y la foto de 800, y nada más: %v", g.uploads)
	}
	if g.params["hash"] != "c390eed9" {
		t.Errorf("el ancla va como hash: %v", g.params)
	}
	if g.body["token"] != "tk-viejo" {
		t.Errorf("el token ya dictado se conserva: %v", g.body["token"])
	}
	products := g.body["products"].([]any)
	if !strings.HasPrefix(g.body["logo"].(string), "/api/images/") ||
		!strings.HasPrefix(products[0].(map[string]any)["image"].(string), "/api/images/") ||
		products[1].(map[string]any)["image"] != "/api/images/"+strings.Repeat("b", 32)+".jpg" {
		t.Errorf("el dictado nombra las imágenes por su ruta: %v", g.body)
	}
}

// Una tienda sin token, ni en el JSON ni en lo dictado, se frena antes de subir nada.
func TestPageStoreWithoutTokenStops(t *testing.T) {
	var posted bool
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == "GET" && r.URL.Path == "/api/dictations" {
			w.Write([]byte(`[]`))
			return
		}
		posted = true
		http.NotFound(w, r)
	}))
	defer srv.Close()
	file := filepath.Join(t.TempDir(), "tienda.json")
	os.WriteFile(file, []byte(`{"name":"A","logo":"logo.png","products":[{"name":"B","price":1}]}`), 0o644)
	o, _ := parse([]string{"store", "c390eed9", file, "--mimic", srv.URL})
	err := cmdPage(newClient(srv.URL), o)
	if err == nil || !strings.Contains(err.Error(), "no tiene token") {
		t.Fatalf("sin token: %v", err)
	}
	if posted {
		t.Error("sin token igual subió o dictó")
	}
}

func TestPageURL(t *testing.T) {
	o := opts{mimic: "https://mimic.creditop.com/", space: "qa"}
	if u, _ := pageURL(o, pages["store"], "e86f76fb"); u != "https://mimic.creditop.com/qa/ecommerce/e86f76fb" {
		t.Error(u)
	}
	o.v2 = true
	if u, _ := pageURL(o, pages["store"], "e86f76fb"); !strings.HasSuffix(u, "/qa/ecommerce-v2/e86f76fb") {
		t.Error(u)
	}
	if _, err := pageURL(o, pages["lender"], "9"); err == nil {
		t.Error("la de una entidad pide la sucursal")
	}
	o.branch = "e9409aff"
	if u, _ := pageURL(o, pages["lender"], "9"); u != "https://mimic.creditop.com/qa/redirect-lender/entidad?branch=e9409aff&lender=9" {
		t.Error(u)
	}
}
