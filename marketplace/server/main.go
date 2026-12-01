// Servidor del prototipo Marketplace: el catálogo de prueba y la evaluación del cupo de un cliente.
//
// La evaluación imita el tramo común de una solicitud (OTP → autorización → centrales → listado →
// preaprobación por entidad) para decir, por comercio y entidad, hasta cuánto le prestan. El monto no
// lo escribe el cliente: sale de la evaluación. Hoy contesta el motor SIMULADO (engine.go); el motor que
// corre el harness en local está declarado pero no conectado (ver CLAUDE.md).
//
// No guarda nada de la persona: ni en disco ni en el log (del documento sólo se registran los últimos
// cuatro dígitos).
package main

import (
	"encoding/json"
	"flag"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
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
}

type merchant struct {
	ID       string    `json:"id"`
	Name     string    `json:"name"`
	Category string    `json:"category"`
	Lenders  []lender  `json:"lenders"`
	Products []product `json:"products"`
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

func loadCatalog() (catalog, error) {
	var c catalog
	raw, err := os.ReadFile(filepath.Join(root(), "marketplace", "catalog.json"))
	if err != nil {
		return c, err
	}
	err = json.Unmarshal(raw, &c)
	return c, err
}

// localDatabaseUp dice si la base local de legacy-backend contesta: es lo que el motor del harness necesita.
func localDatabaseUp() bool {
	conn, err := net.DialTimeout("tcp", "127.0.0.1:3306", 300*time.Millisecond)
	if err != nil {
		return false
	}
	conn.Close()
	return true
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
		c, err := loadCatalog()
		if err != nil {
			writeJSON(w, 500, map[string]string{"error": "no pude leer marketplace/catalog.json: " + err.Error()})
			return
		}
		writeJSON(w, 200, c)
	})

	mux.HandleFunc("GET /api/engines", func(w http.ResponseWriter, r *http.Request) {
		up := localDatabaseUp()
		harness := map[string]any{"id": "harness", "name": "Harness en local", "ready": false}
		if up {
			harness["note"] = "La base local contesta, pero este motor todavía no está conectado al prototipo."
		} else {
			harness["note"] = "La base local de legacy-backend (127.0.0.1:3306) no contesta."
		}
		writeJSON(w, 200, []map[string]any{
			{"id": "sim", "name": "Simulado", "ready": true, "note": "Políticas de prueba por entidad, calculadas a partir del documento."},
			harness,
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
		c, err := loadCatalog()
		if err != nil {
			writeJSON(w, 500, map[string]string{"error": err.Error()})
			return
		}
		engine := strings.TrimSpace(req.Engine)
		if engine == "" {
			engine = "sim"
		}
		if engine != "sim" {
			writeJSON(w, 501, map[string]string{"error": "el motor «" + engine + "» todavía no está conectado: usá el simulado"})
			return
		}
		res := simulate(req.Client, req.Profile, c)
		acts.add("evaluación · documento …" + lastDigits(req.Client.Document, 4) + " · perfil " + res.Profile.ID +
			" · " + itoa(res.Approved) + " de " + itoa(len(res.Offers)) + " entidades con cupo")
		writeJSON(w, 200, res)
	})

	log.Printf("marketplace: API en http://%s", *addr)
	log.Fatal(http.ListenAndServe(*addr, mux))
}
