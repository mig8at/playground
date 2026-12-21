/*
Package livedata son los DATOS VIVOS de un HTML de los artifacts (decisión de Miguel, 2026-12-21): las cifras de un
tablero de cifras o de una presentación dejan de copiarse a mano y salen de consultas que se vuelven a correr.

	tasks/<tarea>/artifacts/<nombre>.html        el HTML, que dibuja con charts.data (tools/ui/charts.js)
	tasks/<tarea>/artifacts/<nombre>.data.json   sus consultas: va en git, al lado, y se lee como un artifact más
	data/cache/live-data/<tarea>/<nombre>.json   lo que dieron, con cuándo se midió: FUERA de git y sin servir

El archivo de consultas:

	{
	  "queries": {
	    "requests_by_day": {
	      "target": "prod",
	      "maxAge": "6h",
	      "sql": ["SELECT DATE(created_at) AS day, COUNT(*) AS requests",
	              "FROM user_requests WHERE created_at >= CURDATE() - INTERVAL 30 DAY GROUP BY 1 ORDER BY 1"]
	    }
	  }
	}

`sql` es un texto o una lista de renglones (se juntan con saltos de línea, para que una consulta larga se pueda leer en
el JSON). `target` es obligatorio y no tiene default, como en el conector; `maxAge`, cuánto vale una medición antes de
volver a correrla (`30m`, `6h`, `7d`; sin él, un día). Las consultas pasan por el MISMO chequeo de sólo lectura que
`bin/pg sql` (connectors/sql) antes de salir a la red, y en prod van por Redash, auditadas.

⚠ Lo que dieron NO va al lado del HTML: `/artifacts/` sirve esa carpeta a cualquier origen y `tasks/` está en git, así
que una cifra de producción quedaría publicada en los dos. Va a `data/cache`, y sólo la sirve `/api/live-data`, que
contesta a la interfaz del tablero y a sí mismo (cmd/web).
*/
package livedata

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	dbsql "creditop/my-tools/connectors/sql"
	"creditop/my-tools/tablero/server/internal/layout"
)

// MaxRows es el tope de filas que se guardan por consulta: un HTML dibuja agregados, no una tabla de la base. Una
// consulta que lo pasa se guarda cortada y lo dice (`truncated`).
const MaxRows = 5000

// DefaultMaxAge es cuánto vale una medición si la consulta no dice `maxAge`.
const DefaultMaxAge = 24 * time.Hour

// ErrNoSpec: el HTML no tiene archivo de consultas. No es una falla del HTML: simplemente no tiene datos vivos.
var ErrNoSpec = errors.New("el HTML no tiene datos vivos (falta su .data.json)")

var queryName = regexp.MustCompile(`^[a-z][a-z0-9_]{0,63}$`)
var htmlName = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]*\.html$`)

// Query es una consulta del archivo, ya validada.
type Query struct {
	Target string        `json:"target"`
	SQL    string        `json:"sql"`
	MaxAge time.Duration `json:"-"`
}

// Result es lo que dio una consulta la última vez que corrió.
type Result struct {
	Columns    []string    `json:"columns"`
	Rows       []dbsql.Row `json:"rows"`
	Target     string      `json:"target"`
	Source     string      `json:"source,omitempty"`
	MeasuredAt string      `json:"measuredAt,omitempty"`
	Millis     int64       `json:"millis,omitempty"`
	Truncated  bool        `json:"truncated,omitempty"`
	Error      string      `json:"error,omitempty"`
	// Hash es la huella del ambiente y el SQL con que se midió: si alguien cambia la consulta, la medición vieja ya no
	// es de ella y se vuelve a correr aunque no haya vencido.
	Hash string `json:"hash"`
	// Stale: venció, o la consulta cambió desde que se midió. Lo calcula Read; no se guarda.
	Stale bool `json:"stale,omitempty"`
}

// Snapshot es lo que se le devuelve a un HTML: cada consulta con lo último que dio.
type Snapshot struct {
	File       string            `json:"file"`
	Queries    map[string]Result `json:"queries"`
	Stale      bool              `json:"stale"`
	Refreshing bool              `json:"refreshing,omitempty"`
}

// Runner corre una consulta: el conector en el servidor, uno de mentira en las pruebas.
type Runner func(target, query string) (rows []dbsql.Row, columns []string, source string, err error)

// SQLRunner es el Runner de verdad: el conector de SQL, con su chequeo de sólo lectura y su elección de fuente.
func SQLRunner(target, query string) ([]dbsql.Row, []string, string, error) {
	cfg, _, err := dbsql.LoadConfig(target)
	if err != nil {
		return nil, nil, "", err
	}
	return dbsql.QueryOrdered(cfg, query)
}

// Store lee los archivos de consultas, los corre y guarda lo que dieron.
type Store struct {
	Layout layout.Layout
	Run    Runner
	Now    func() time.Time

	mu       sync.Mutex
	inFlight map[string]*flight
}

type flight struct {
	done chan struct{}
	snap Snapshot
	err  error
}

// New arma un Store con el conector de verdad.
func New(l layout.Layout) *Store { return &Store{Layout: l, Run: SQLRunner, Now: time.Now} }

// SpecPath es el archivo de consultas de un HTML: `<nombre>.data.json`, al lado.
func (s *Store) SpecPath(slug, html string) string {
	return filepath.Join(s.Layout.ArtifactsPath(slug), strings.TrimSuffix(html, ".html")+".data.json")
}

// CachePath es dónde queda lo que dieron, fuera de git.
func (s *Store) CachePath(slug, html string) string {
	return filepath.Join(s.Layout.Data, "cache", "live-data", slug, strings.TrimSuffix(html, ".html")+".json")
}

// ValidFile: un slug de tarea y un HTML de su carpeta de artifacts, sin subcarpetas ni subidas de nivel.
func ValidFile(slug, html string) bool {
	return layout.ValidSlug(slug) && htmlName.MatchString(html) && !strings.Contains(html, "..")
}

// LoadSpec lee y valida el archivo de consultas. Un error dice cuál consulta y por qué, para corregirla.
func (s *Store) LoadSpec(slug, html string) (map[string]Query, error) {
	if !ValidFile(slug, html) {
		return nil, fmt.Errorf("archivo no válido: %s/%s", slug, html)
	}
	raw, err := os.ReadFile(s.SpecPath(slug, html))
	if errors.Is(err, os.ErrNotExist) {
		return nil, ErrNoSpec
	}
	if err != nil {
		return nil, err
	}
	var file struct {
		Queries map[string]struct {
			Target string          `json:"target"`
			SQL    json.RawMessage `json:"sql"`
			MaxAge string          `json:"maxAge"`
		} `json:"queries"`
	}
	if err := json.Unmarshal(raw, &file); err != nil {
		return nil, fmt.Errorf("%s no es un JSON válido: %w", filepath.Base(s.SpecPath(slug, html)), err)
	}
	if len(file.Queries) == 0 {
		return nil, fmt.Errorf("%s no declara ninguna consulta en `queries`", filepath.Base(s.SpecPath(slug, html)))
	}
	out := map[string]Query{}
	for name, q := range file.Queries {
		if !queryName.MatchString(name) {
			return nil, fmt.Errorf("consulta %q: el nombre va en minúsculas, con guiones bajos (requests_by_day)", name)
		}
		if !dbsql.ValidTarget(q.Target) {
			return nil, fmt.Errorf("consulta %s: falta o no es válido `target` (%s)", name, strings.Join(dbsql.Targets, " · "))
		}
		text, err := sqlText(q.SQL)
		if err != nil {
			return nil, fmt.Errorf("consulta %s: %w", name, err)
		}
		if err := dbsql.ValidateReadOnly(text); err != nil {
			return nil, fmt.Errorf("consulta %s rechazada: %w", name, err)
		}
		age, err := ParseAge(q.MaxAge)
		if err != nil {
			return nil, fmt.Errorf("consulta %s: %w", name, err)
		}
		out[name] = Query{Target: q.Target, SQL: text, MaxAge: age}
	}
	return out, nil
}

// sqlText acepta un texto o una lista de renglones.
func sqlText(raw json.RawMessage) (string, error) {
	var one string
	if err := json.Unmarshal(raw, &one); err == nil {
		return strings.TrimSpace(one), nil
	}
	var lines []string
	if err := json.Unmarshal(raw, &lines); err == nil {
		return strings.TrimSpace(strings.Join(lines, "\n")), nil
	}
	return "", errors.New("`sql` tiene que ser un texto o una lista de renglones")
}

// ParseAge lee `30m`, `6h` o `7d`; vacío es DefaultMaxAge.
func ParseAge(v string) (time.Duration, error) {
	v = strings.TrimSpace(v)
	if v == "" {
		return DefaultMaxAge, nil
	}
	if days, ok := strings.CutSuffix(v, "d"); ok {
		n, err := strconv.Atoi(days)
		if err != nil || n < 1 {
			return 0, fmt.Errorf("`maxAge` %q no se entiende (30m, 6h, 7d)", v)
		}
		return time.Duration(n) * 24 * time.Hour, nil
	}
	d, err := time.ParseDuration(v)
	if err != nil || d < time.Minute {
		return 0, fmt.Errorf("`maxAge` %q no se entiende o es menor a un minuto (30m, 6h, 7d)", v)
	}
	return d, nil
}

func hashOf(q Query) string {
	sum := sha256.Sum256([]byte(q.Target + "\x00" + q.SQL))
	return hex.EncodeToString(sum[:8])
}

func (s *Store) readCache(slug, html string) map[string]Result {
	out := map[string]Result{}
	if raw, err := os.ReadFile(s.CachePath(slug, html)); err == nil {
		_ = json.Unmarshal(raw, &out)
	}
	return out
}

// Read devuelve lo que hay guardado, sin correr nada, y marca qué consultas vencieron o cambiaron. Una consulta que
// todavía no corrió nunca sale vacía y vencida.
func (s *Store) Read(slug, html string) (Snapshot, error) {
	spec, err := s.LoadSpec(slug, html)
	if err != nil {
		return Snapshot{}, err
	}
	cache := s.readCache(slug, html)
	snap := Snapshot{File: slug + "/" + html, Queries: map[string]Result{}}
	now := s.Now()
	for name, q := range spec {
		r, ok := cache[name]
		if !ok || r.Hash != hashOf(q) {
			r = Result{Target: q.Target, Columns: []string{}, Rows: []dbsql.Row{}, Hash: hashOf(q), Stale: true}
		} else if at, err := time.Parse(time.RFC3339, r.MeasuredAt); err != nil || now.Sub(at) > q.MaxAge || r.Error != "" {
			r.Stale = true
		}
		snap.Stale = snap.Stale || r.Stale
		snap.Queries[name] = r
	}
	s.mu.Lock()
	_, snap.Refreshing = s.inFlight[slug+"/"+html]
	s.mu.Unlock()
	return snap, nil
}

// Measured: ¿hay al menos una consulta con una medición guardada (aunque haya vencido)?
func (snap Snapshot) Measured() bool {
	for _, r := range snap.Queries {
		if r.MeasuredAt != "" {
			return true
		}
	}
	return false
}

// Refresh vuelve a correr las consultas del HTML (todas, o sólo las vencidas) y guarda lo que dieron. Dos pedidos a la
// vez del mismo HTML comparten una sola corrida: el segundo espera al primero en vez de repetir las consultas.
func (s *Store) Refresh(slug, html string, onlyStale bool) (Snapshot, error) {
	key := slug + "/" + html
	s.mu.Lock()
	if s.inFlight == nil {
		s.inFlight = map[string]*flight{}
	}
	if f, ok := s.inFlight[key]; ok {
		s.mu.Unlock()
		<-f.done
		return f.snap, f.err
	}
	f := &flight{done: make(chan struct{})}
	s.inFlight[key] = f
	s.mu.Unlock()

	f.snap, f.err = s.refresh(slug, html, onlyStale)

	s.mu.Lock()
	delete(s.inFlight, key)
	s.mu.Unlock()
	close(f.done)
	return f.snap, f.err
}

func (s *Store) refresh(slug, html string, onlyStale bool) (Snapshot, error) {
	before, err := s.Read(slug, html)
	if err != nil {
		return Snapshot{}, err
	}
	spec, _ := s.LoadSpec(slug, html)
	names := make([]string, 0, len(spec))
	for name := range spec {
		if !onlyStale || before.Queries[name].Stale {
			names = append(names, name)
		}
	}
	sort.Strings(names)
	// Las consultas de un HTML corren a la vez: en prod cada una es un viaje a Redash de varios segundos.
	results := make([]Result, len(names))
	var wg sync.WaitGroup
	for i, name := range names {
		wg.Add(1)
		go func(i int, q Query) {
			defer wg.Done()
			results[i] = s.runOne(q)
		}(i, spec[name])
	}
	wg.Wait()
	cache := s.readCache(slug, html)
	for name := range cache {
		if _, ok := spec[name]; !ok {
			delete(cache, name) // una consulta que salió del archivo no se arrastra
		}
	}
	for i, name := range names {
		r := results[i]
		// Una corrida que falla no borra la última medición buena: se guarda el error al lado y se sigue mostrando
		// lo que había, vencido. Un tablero en blanco porque la VPN se cayó es peor que uno de ayer que lo dice.
		if prev, ok := cache[name]; ok && r.Error != "" && prev.Hash == r.Hash && prev.MeasuredAt != "" {
			prev.Error = r.Error
			r = prev
		}
		cache[name] = r
	}
	if err := writeAtomic(s.CachePath(slug, html), cache); err != nil {
		return Snapshot{}, err
	}
	return s.Read(slug, html)
}

func (s *Store) runOne(q Query) Result {
	start := s.Now()
	rows, columns, source, err := s.Run(q.Target, q.SQL)
	r := Result{Target: q.Target, Source: source, Hash: hashOf(q), Columns: columns, Rows: rows,
		Millis: s.Now().Sub(start).Milliseconds()}
	if err != nil {
		r.Error = err.Error()
		r.Columns, r.Rows = []string{}, []dbsql.Row{}
		return r
	}
	if r.Columns == nil {
		r.Columns = []string{}
	}
	if r.Rows == nil {
		r.Rows = []dbsql.Row{}
	}
	if len(r.Rows) > MaxRows {
		r.Rows, r.Truncated = r.Rows[:MaxRows], true
	}
	r.MeasuredAt = start.Format(time.RFC3339)
	return r
}

func writeAtomic(path string, v any) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	raw, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(path), ".live-*.json")
	if err != nil {
		return err
	}
	if _, err := tmp.Write(raw); err != nil {
		tmp.Close()
		os.Remove(tmp.Name())
		return err
	}
	if err := tmp.Close(); err != nil {
		os.Remove(tmp.Name())
		return err
	}
	return os.Rename(tmp.Name(), path)
}
