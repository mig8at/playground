// Package run es el motor de Ariete: lee el catálogo de pruebas (`ariete/probes/<familia>/<id>.yaml`), corre una
// campaña con el candado y la arena cerrados, decide cada veredicto con evidencia y deja el reporte que mira la
// pantalla.
package run

import (
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"

	"gopkg.in/yaml.v3"
)

// Probe es una prueba del catálogo: la regla con su fuente, cómo se intenta romper, cómo se decide y cómo se limpia.
type Probe struct {
	ID       string   `yaml:"id" json:"id"`
	Family   string   `yaml:"family" json:"family"`
	Severity string   `yaml:"severity" json:"severity"` // critical · high · medium · low
	Title    string   `yaml:"title" json:"title"`
	Rule     string   `yaml:"rule" json:"rule"`
	Source   []string `yaml:"source" json:"source"`
	Finding  string   `yaml:"finding" json:"finding,omitempty"` // de qué hallazgo sale (p. ej. «tarea #160»)
	// Target dice contra qué corre: `app` (la arena: legacy-application de main) o `backend` (el legacy-backend local
	// encerrado, por receta del harness).
	Target     string            `yaml:"target" json:"target"`
	Fixtures   []string          `yaml:"fixtures" json:"fixtures,omitempty"`
	Setup      []Step            `yaml:"setup" json:"-"`
	Measure    map[string]string `yaml:"measure" json:"-"` // nombre → SQL que devuelve UN valor; se toma antes y después
	Attempt    Attempt           `yaml:"attempt" json:"-"`
	BrokenWhen Criteria          `yaml:"broken_when" json:"-"`
	HoldsWhen  Criteria          `yaml:"holds_when" json:"-"`
	Cleanup    []Step            `yaml:"cleanup" json:"-"`
	File       string            `yaml:"-" json:"file"`
}

// Step es un paso de preparación o de limpieza: SQL contra la copia de la arena; con `into`, guarda su valor.
type Step struct {
	SQL  string `yaml:"sql"`
	Into string `yaml:"into"`
}

// Attempt es el intento: un pedido HTTP a la arena o una receta del harness en el backend local.
type Attempt struct {
	HTTP   *HTTPAttempt   `yaml:"http"`
	Recipe *RecipeAttempt `yaml:"recipe"`
}

type HTTPAttempt struct {
	Method   string            `yaml:"method"`
	Path     string            `yaml:"path"`
	Headers  map[string]string `yaml:"headers"`
	JSON     map[string]any    `yaml:"json"`
	Parallel int               `yaml:"parallel"` // cuántos a la vez (por defecto 1)
}

type RecipeAttempt struct {
	Name   string            `yaml:"name"`
	Params map[string]string `yaml:"params"`
}

// Criteria son condiciones que tienen que cumplirse TODAS. Una prueba da «rota» si se cumple broken_when, «aguanta»
// si se cumple holds_when, y «no decidió» si ninguna: menos evidencia no es una buena noticia.
type Criteria struct {
	Status Statuses          `yaml:"status"` // cada respuesta: «2xx», «4xx» o un código
	Delta  map[string]string `yaml:"delta"`  // medida → «> 0», «= 0», «>= 2»…  (después menos antes)
	After  map[string]string `yaml:"after"`  // medida → comparación contra el valor de después
	Egress map[string]string `yaml:"egress"` // host → comparación contra las conexiones que atajó el sumidero
	Result map[string]string `yaml:"result"` // clave del resultado de la receta → comparación
}

func (c Criteria) empty() bool {
	return len(c.Status) == 0 && len(c.Delta) == 0 && len(c.After) == 0 && len(c.Egress) == 0 && len(c.Result) == 0
}

// Statuses acepta un valor suelto o una lista.
type Statuses []string

func (s *Statuses) UnmarshalYAML(n *yaml.Node) error {
	switch n.Kind {
	case yaml.ScalarNode:
		*s = Statuses{n.Value}
		return nil
	case yaml.SequenceNode:
		var xs []string
		if err := n.Decode(&xs); err != nil {
			return err
		}
		*s = xs
		return nil
	}
	return fmt.Errorf("status: un código o una lista")
}

// Fixture es una preparación con nombre que se repite entre pruebas, con su limpieza.
type Fixture struct {
	About   string `yaml:"about"`
	Setup   []Step `yaml:"setup"`
	Cleanup []Step `yaml:"cleanup"`
}

// Catalog son las pruebas y las preparaciones con nombre.
type Catalog struct {
	Probes   []Probe
	Fixtures map[string]Fixture
}

var (
	idRe       = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)
	severities = map[string]bool{"critical": true, "high": true, "medium": true, "low": true}
	cmpRe      = regexp.MustCompile(`^\s*(>=|<=|!=|=|>|<)\s*(\S.*?)\s*$`)
	statusRe   = regexp.MustCompile(`^([1-5]xx|[1-5][0-9][0-9])$`)
)

// LoadCatalog lee `dir` (ariete/probes): cada `<familia>/<id>.yaml` y `fixtures.yaml`. Una prueba mal escrita frena
// todo: no se corre un catálogo a medias.
func LoadCatalog(dir string) (Catalog, error) {
	cat := Catalog{Fixtures: map[string]Fixture{}}
	if raw, err := os.ReadFile(filepath.Join(dir, "fixtures.yaml")); err == nil {
		if err := yaml.Unmarshal(raw, &cat.Fixtures); err != nil {
			return cat, fmt.Errorf("fixtures.yaml: %w", err)
		}
	}
	files, _ := filepath.Glob(filepath.Join(dir, "*", "*.yaml"))
	sort.Strings(files)
	seen := map[string]string{}
	for _, f := range files {
		raw, err := os.ReadFile(f)
		if err != nil {
			return cat, err
		}
		var p Probe
		dec := yaml.NewDecoder(strings.NewReader(string(raw)))
		dec.KnownFields(true)
		if err := dec.Decode(&p); err != nil {
			return cat, fmt.Errorf("%s: %w", rel(dir, f), err)
		}
		p.File = rel(filepath.Dir(dir), f)
		if err := p.validate(cat.Fixtures, filepath.Base(filepath.Dir(f))); err != nil {
			return cat, fmt.Errorf("%s: %w", p.File, err)
		}
		if prev, ok := seen[p.ID]; ok {
			return cat, fmt.Errorf("%s: el id %s ya está en %s", p.File, p.ID, prev)
		}
		seen[p.ID] = p.File
		cat.Probes = append(cat.Probes, p)
	}
	return cat, nil
}

func (p Probe) validate(fixtures map[string]Fixture, dirFamily string) error {
	switch {
	case !idRe.MatchString(p.ID):
		return fmt.Errorf("id «%s»: minúsculas y guiones", p.ID)
	case p.Family != dirFamily:
		return fmt.Errorf("family «%s» y la carpeta «%s» no coinciden", p.Family, dirFamily)
	case !severities[p.Severity]:
		return fmt.Errorf("severity «%s»: critical, high, medium o low", p.Severity)
	case p.Title == "" || p.Rule == "":
		return fmt.Errorf("le falta title o rule")
	case len(p.Source) == 0:
		return fmt.Errorf("sin fuente no hay prueba: una regla que nadie escribió ni está en el código es una opinión")
	case p.Target != "app" && p.Target != "backend":
		return fmt.Errorf("target «%s»: app o backend", p.Target)
	case (p.Attempt.HTTP == nil) == (p.Attempt.Recipe == nil):
		return fmt.Errorf("attempt: exactamente uno de http o recipe")
	case p.Attempt.HTTP != nil && p.Target != "app":
		return fmt.Errorf("attempt.http va contra la arena: target app")
	case p.BrokenWhen.empty() || p.HoldsWhen.empty():
		return fmt.Errorf("hacen falta broken_when y holds_when: una prueba que sólo sabe gritar no distingue")
	case p.Target == "backend" && (len(p.Setup) > 0 || len(p.Measure) > 0 || len(p.Cleanup) > 0 || len(p.Fixtures) > 0):
		return fmt.Errorf("contra el backend local no hay SQL: la receta escribe en una transacción que se deshace")
	}
	if h := p.Attempt.HTTP; h != nil {
		if h.Method == "" || !strings.HasPrefix(h.Path, "/") {
			return fmt.Errorf("attempt.http: method y un path que empiece con /")
		}
		if h.Parallel < 0 || h.Parallel > 20 {
			return fmt.Errorf("attempt.http.parallel: entre 1 y 20")
		}
	}
	for _, f := range p.Fixtures {
		if _, ok := fixtures[f]; !ok {
			return fmt.Errorf("fixture «%s» no está en fixtures.yaml", f)
		}
	}
	for _, s := range append(append([]Step{}, p.Setup...), p.Cleanup...) {
		if err := checkSQL(s.SQL); err != nil {
			return err
		}
	}
	for name, q := range p.Measure {
		if err := checkSQL(q); err != nil {
			return fmt.Errorf("measure.%s: %w", name, err)
		}
	}
	for _, c := range []Criteria{p.BrokenWhen, p.HoldsWhen} {
		for _, s := range c.Status {
			if !statusRe.MatchString(s) {
				return fmt.Errorf("status «%s»: «2xx» o un código", s)
			}
		}
		for _, m := range []map[string]string{c.Delta, c.After, c.Egress, c.Result} {
			for k, v := range m {
				if !cmpRe.MatchString(v) {
					return fmt.Errorf("%s: «%s» no es una comparación («> 0», «= 11»)", k, v)
				}
			}
		}
		for k := range c.Delta {
			if _, ok := p.Measure[k]; !ok {
				return fmt.Errorf("delta.%s: no hay una medida con ese nombre", k)
			}
		}
		for k := range c.After {
			if _, ok := p.Measure[k]; !ok {
				return fmt.Errorf("after.%s: no hay una medida con ese nombre", k)
			}
		}
	}
	return nil
}

// forbiddenSQL frena lo que no tiene que hacer una prueba aunque el usuario de la arena no pudiera: cambiar de base,
// nombrar otra o tocar usuarios y permisos.
var forbiddenSQL = regexp.MustCompile("(?i)\\b(USE|GRANT|REVOKE|CREATE\\s+(DATABASE|SCHEMA|USER)|DROP\\s+(DATABASE|SCHEMA|USER)|ALTER\\s+USER|INTO\\s+OUTFILE|LOAD\\s+DATA)\\b|`?\\bcreditop`?\\s*\\.")

func checkSQL(q string) error {
	if strings.TrimSpace(q) == "" {
		return fmt.Errorf("un paso sin sql")
	}
	if m := forbiddenSQL.FindString(q); m != "" {
		return fmt.Errorf("sql con «%s»: una prueba sólo toca la copia de la arena", strings.TrimSpace(m))
	}
	return nil
}

func rel(base, f string) string {
	if r, err := filepath.Rel(base, f); err == nil {
		return r
	}
	return f
}

// Select elige las pruebas: una por id, una familia, o todas.
func (c Catalog) Select(id, family string, all bool) ([]Probe, error) {
	var out []Probe
	for _, p := range c.Probes {
		if all || (id != "" && p.ID == id) || (family != "" && p.Family == family) {
			out = append(out, p)
		}
	}
	if len(out) == 0 {
		return nil, fmt.Errorf("ninguna prueba coincide (bin/ariete list)")
	}
	return out, nil
}
