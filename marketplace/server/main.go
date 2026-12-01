// Servidor del prototipo Marketplace: el catálogo de prueba y la evaluación del cupo de un cliente.
//
// La evaluación imita el tramo común de una solicitud (OTP → autorización → centrales → listado →
// preaprobación por entidad) para decir, por comercio y entidad, hasta cuánto le prestan. El monto no
// lo escribe el cliente: sale de la evaluación. Dos motores: el de CONECTORES (connectors.go: las entidades reales y el
// cupo del último perfilamiento, leídos de prod por Redash) y el SIMULADO (engine.go: políticas de prueba).
//
// No guarda nada de la persona: ni en disco ni en el log (del documento sólo se registran los últimos
// cuatro dígitos).
package main

import (
	"encoding/json"
	"flag"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	dbsql "creditop/my-tools/connectors/sql"
)

type lender struct {
	ID             string  `json:"id"`
	Name           string  `json:"name"`
	Rail           int     `json:"rail"`
	MinScore       int     `json:"minScore,omitempty"`
	IncomeMultiple float64 `json:"incomeMultiple,omitempty"`
	MaxAmount      int64   `json:"maxAmount,omitempty"`
	MonthlyRate    float64 `json:"monthlyRate,omitempty"`
	Terms          []int   `json:"terms,omitempty"`
}

type product struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Price int64  `json:"price"`
	Kind  string `json:"kind"`
	// Lo que trae un producto de una tienda real (marketplace/scrape); los de ejemplo no lo tienen.
	ListPrice int64  `json:"listPrice,omitempty"`
	Image     string `json:"image,omitempty"`
	URL       string `json:"url,omitempty"`
	Category  string `json:"category,omitempty"`
	InStock   *bool  `json:"inStock,omitempty"`
}

type merchant struct {
	ID       string    `json:"id"`
	Name     string    `json:"name"`
	Category string    `json:"category"`
	Lenders  []lender  `json:"lenders"`
	Products []product `json:"products"`
	// AlliedID: el comercio REAL (allieds.id) del que el motor de conectores lee las entidades
	AlliedID int `json:"alliedId,omitempty"`
	// ProductsFile: el catálogo real que dejó marketplace/scrape (relativo a marketplace/). Si existe, reemplaza a los
	// productos de ejemplo; si no, quedan ésos.
	ProductsFile string `json:"productsFile,omitempty"`
	// RealName: el nombre del comercio real, para el modo de datos reales.
	RealName string `json:"realName,omitempty"`
	// Scraped: de dónde y cuándo salieron los productos reales (lo llena loadCatalog).
	Scraped *scrapeInfo `json:"scraped,omitempty"`
}

type scrapeInfo struct {
	Source    string `json:"source"`
	FetchedAt string `json:"fetchedAt"`
	Total     int    `json:"total"`
}

type catalog struct {
	Merchants []merchant `json:"merchants"`
}

// activity: la bitácora del servidor que muestra la consola, en memoria.
type activity struct {
	mu    sync.Mutex
	lines []activityLine
}

type activityLine struct {
	Time string `json:"time"`
	Text string `json:"text"`
}

func (a *activity) add(text string) {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.lines = append(a.lines, activityLine{Time: time.Now().Format("15:04:05"), Text: text})
	if len(a.lines) > 200 {
		a.lines = a.lines[len(a.lines)-200:]
	}
}

func (a *activity) list() []activityLine {
	a.mu.Lock()
	defer a.mu.Unlock()
	return append([]activityLine(nil), a.lines...)
}

func root() string {
	if r := os.Getenv("MY_TOOLS_ROOT"); r != "" {
		return r
	}
	wd, _ := os.Getwd()
	return wd
}

// loadCatalog: el catálogo según el modo. `demo` son los comercios y productos de ejemplo de catalog.json; `real` son
// sólo los comercios que tienen su catálogo traído de la tienda (`productsFile`), con esos productos y su nombre real.
func loadCatalog(source string) (catalog, error) {
	var c catalog
	raw, err := os.ReadFile(filepath.Join(root(), "marketplace", "catalog.json"))
	if err != nil {
		return c, err
	}
	if err := json.Unmarshal(raw, &c); err != nil {
		return c, err
	}
	if source != "real" {
		return c, nil
	}
	var real []merchant
	for _, m := range c.Merchants {
		if m.ProductsFile == "" {
			continue
		}
		raw, err := os.ReadFile(filepath.Join(root(), "marketplace", m.ProductsFile))
		if err != nil {
			continue // sin el archivo, ese comercio no tiene datos reales todavía
		}
		var scraped struct {
			Source    string    `json:"source"`
			FetchedAt string    `json:"fetchedAt"`
			Products  []product `json:"products"`
		}
		if err := json.Unmarshal(raw, &scraped); err != nil {
			return c, err
		}
		// sólo lo que la tienda dice tener disponible
		var inStock []product
		for _, p := range scraped.Products {
			if p.InStock == nil || *p.InStock {
				inStock = append(inStock, p)
			}
		}
		m.Products = inStock
		m.Scraped = &scrapeInfo{Source: scraped.Source, FetchedAt: scraped.FetchedAt, Total: len(scraped.Products)}
		if m.RealName != "" {
			m.Name = m.RealName
		}
		real = append(real, m)
	}
	c.Merchants = real
	return c, nil
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func main() {
	addr := flag.String("serve", "127.0.0.1:5269", "dirección de la API")
	flag.Parse()

	acts := &activity{}
	acts.add("servidor arriba")
	mux := http.NewServeMux()

	mux.HandleFunc("GET /api/catalog", func(w http.ResponseWriter, r *http.Request) {
		c, err := loadCatalog(r.URL.Query().Get("source"))
		if err != nil {
			writeJSON(w, 500, map[string]string{"error": "no pude leer marketplace/catalog.json: " + err.Error()})
			return
		}
		writeJSON(w, 200, c)
	})

	mux.HandleFunc("GET /api/engines", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, 200, []map[string]any{
			{"id": "connectors", "name": "Conectores (prod por Redash)", "ready": true,
				"note": "Las entidades reales de cada comercio y el cupo del último perfilamiento guardado de la persona. Sólo lectura."},
			{"id": "sim", "name": "Simulado", "ready": true, "note": "Políticas de prueba por entidad, calculadas a partir del documento."},
		})
	})

	mux.HandleFunc("GET /api/activity", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, 200, acts.list())
	})

	mux.HandleFunc("POST /api/evaluate", func(w http.ResponseWriter, r *http.Request) {
		var req evaluateRequest
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<10)).Decode(&req); err != nil {
			writeJSON(w, 400, map[string]string{"error": "el cuerpo no es JSON válido"})
			return
		}
		if problems := req.Client.validate(); len(problems) > 0 {
			writeJSON(w, 422, map[string]any{"error": "faltan datos o no son válidos", "fields": problems})
			return
		}
		source := "demo"
		if strings.TrimSpace(req.Engine) != "sim" {
			source = "real"
		}
		c, err := loadCatalog(source)
		if err != nil {
			writeJSON(w, 500, map[string]string{"error": err.Error()})
			return
		}
		engine := strings.TrimSpace(req.Engine)
		if engine == "" {
			engine = "connectors"
		}
		var res evaluation
		switch engine {
		case "sim":
			res = simulate(req.Client, req.Profile, c)
		case "connectors":
			target := strings.TrimSpace(req.Target)
			if target == "" {
				target = "prod"
			}
			if !dbsql.ValidTarget(target) {
				writeJSON(w, 400, map[string]string{"error": "ambiente desconocido: " + target})
				return
			}
			res, err = evaluateWithConnectors(req.Client, target, c)
			if err != nil {
				acts.add("evaluación por conectores falló: " + err.Error())
				writeJSON(w, 502, map[string]string{"error": "no se pudo leer " + target + ": " + err.Error()})
				return
			}
		default:
			writeJSON(w, 400, map[string]string{"error": "motor desconocido: " + engine})
			return
		}
		acts.add("evaluación · documento …" + lastDigits(req.Client.Document, 4) + " · motor " + res.Engine + " · perfil " + res.Profile.ID +
			" · " + itoa(res.Approved) + " de " + itoa(len(res.Offers)) + " entidades con cupo")
		writeJSON(w, 200, res)
	})

	log.Printf("marketplace: API en http://%s", *addr)
	log.Fatal(http.ListenAndServe(*addr, mux))
}
