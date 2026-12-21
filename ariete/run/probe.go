// Package run es el motor de Ariete: lee el catálogo de pruebas (`ariete/probes/<familia>/<id>.yaml`), corre una
// campaña con el candado y la arena cerrados, decide cada veredicto con evidencia y deja el reporte que mira la
// pantalla.
package run

import (
	"creditop/my-tools/replica"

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
	// Target dice contra qué corre: `app` (la arena: legacy-application de main, con su copia de la base) o `backend` (el
	// legacy-backend local encerrado, con la base local: por http, por receta o por un caso del harness).
	Target string `yaml:"target" json:"target"`
	// Database, sólo con target backend: contra qué base del laboratorio vale la prueba (local · shared · prod, las de
	// bin/replica). Si la activa es otra, no corre y sale «sin decidir» con el porqué. Vacía, vale contra cualquiera.
	Database   string            `yaml:"database" json:"database,omitempty"`
	Fixtures   []string          `yaml:"fixtures" json:"fixtures,omitempty"`
	Setup      []Step            `yaml:"setup" json:"-"`
	Measure    map[string]string `yaml:"measure" json:"-"` // nombre → SQL que devuelve UN valor; se toma antes y después
	Attempt    Attempt           `yaml:"attempt" json:"-"`
	BrokenWhen Criteria          `yaml:"broken_when" json:"-"`
	HoldsWhen  Criteria          `yaml:"holds_when" json:"-"`
	Cleanup    []Step            `yaml:"cleanup" json:"-"`
	File       string            `yaml:"-" json:"file"`
}

// Step es un paso de preparación o de limpieza: SQL contra la base del blanco (con `into`, guarda su valor) o, sólo en
// la preparación, un dictado a Mimic de la Mac, que se borra solo al limpiar.
type Step struct {
	SQL   string     `yaml:"sql"`
	Into  string     `yaml:"into"`
	Mimic *MimicStep `yaml:"mimic"`
}

// MimicStep le dicta a Mimic de la Mac lo que contesta un proveedor para una cédula: un escenario ya escrito de la ruta
// o la respuesta entera (status y body). Lo dictado es común a todos los espacios de ESE Mimic, que es el local.
type MimicStep struct {
	Provider string         `yaml:"provider"`
	Document string         `yaml:"document"`
	Route    string         `yaml:"route"`
	Scenario string         `yaml:"scenario"`
	Status   int            `yaml:"status"`
	Body     map[string]any `yaml:"body"`
}

// Attempt es el intento: un pedido HTTP, una receta del harness o un caso entero del harness (`flow`).
type Attempt struct {
	HTTP   *HTTPAttempt   `yaml:"http"`
	Recipe *RecipeAttempt `yaml:"recipe"`
	Flow   *FlowAttempt   `yaml:"flow"`
}

// FlowAttempt corre casos de punta a punta contra el backend local con el runner del harness (`dev/case.ts`): la misma
// sintaxis de CASES (`pullman@income=900000;pullman@meddipay=rechaza`), o una suite de `harness/suites` (que declara lo
// que cada caso tiene que dar y lo comprueba: `ok` dice si se cumplió todo), con sus banderas.
type FlowAttempt struct {
	Cases string   `yaml:"cases"`
	Suite string   `yaml:"suite"`
	Flags []string `yaml:"flags"` // lambda · close · preapprovals · manual · parallel
}

var flowFlags = map[string]bool{"lambda": true, "close": true, "preapprovals": true, "manual": true, "parallel": true}

type HTTPAttempt struct {
	Method   string            `yaml:"method"`
	Path     string            `yaml:"path"`
	Headers  map[string]string `yaml:"headers"`
	JSON     map[string]any    `yaml:"json"`
	Parallel int               `yaml:"parallel"` // cuántos a la vez (por defecto 1)
	// Each manda el pedido una vez por elemento, EN FILA y en ese orden; cada uno puede cambiar la ruta o el cuerpo
	// (la ráfaga de una prueba de límites, con el mismo contacto escrito de formas distintas). No va con parallel.
	Each []HTTPVariant `yaml:"each"`
	// Gateway manda el pedido como llegaría de internet: por el API Gateway de prod simulado (customers o
	// backoffice), leído del repo infrastructure. La ruta es la pública (/legacy-api/…); si el gateway no la
	// publica, 404 sin tocar el backend; si tiene authorizer, pide `Authorization: Bearer ariete:<users.id>`, y las
	// cabeceras de identidad las pone el gateway (paquete gateway).
	Gateway string `yaml:"gateway"`
}

// HTTPVariant es un pedido de una ráfaga: lo que no dice, lo toma del pedido de arriba. Sus cabeceras se suman a las
// de arriba y, con el mismo nombre, les ganan; una cabecera con valor vacío no se manda (para probar sin identidad).
type HTTPVariant struct {
	Path    string            `yaml:"path"`
	JSON    map[string]any    `yaml:"json"`
	Headers map[string]string `yaml:"headers"`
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
	Result map[string]string `yaml:"result"` // clave de lo que devolvió la receta o el caso (`casos.0.enListado`) → comparación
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
	// Questions son las preguntas de negocio (questions.yaml): las abiertas dejan sin confirmar la regla de las pruebas
	// que nombran.
	Questions []Question
}

var (
	idRe       = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)
	severities = map[string]bool{"critical": true, "high": true, "medium": true, "low": true}
	cmpRe      = regexp.MustCompile(`^\s*(>=|<=|!=|=|>|<|has|lacks)\s*(\S.*?)\s*$`)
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
	ids := map[string]bool{}
	for id := range seen {
		ids[id] = true
	}
	qs, err := loadQuestions(dir, ids)
	if err != nil {
		return cat, err
	}
	cat.Questions = qs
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
		return fmt.Errorf("sin fuente no hay prueba: la regla sale de una decisión de negocio, un daño medido o un principio de seguridad, no del código (ariete/CLAUDE.md)")
	case p.Database != "" && replica.Schemas[p.Database] == "":
		return fmt.Errorf("%s: database %q no es local, shared ni prod", p.ID, p.Database)
	case p.Database != "" && p.Target != "backend":
		return fmt.Errorf("%s: database sólo vale con target backend (la arena copia la base local)", p.ID)
	case p.Target != "app" && p.Target != "backend":
		return fmt.Errorf("target «%s»: app o backend", p.Target)
	case count(p.Attempt.HTTP != nil, p.Attempt.Recipe != nil, p.Attempt.Flow != nil) != 1:
		return fmt.Errorf("attempt: exactamente uno de http, recipe o flow")
	case p.Attempt.HTTP != nil && p.Attempt.HTTP.Gateway != "" && p.Attempt.HTTP.Gateway != "customers" && p.Attempt.HTTP.Gateway != "backoffice":
		return fmt.Errorf("attempt.http.gateway «%s»: customers o backoffice", p.Attempt.HTTP.Gateway)
	case p.Attempt.HTTP != nil && p.Attempt.HTTP.Gateway != "" && p.Target != "backend":
		return fmt.Errorf("attempt.http.gateway: el gateway va a legacy-backend, target backend")
	case (p.Attempt.Recipe != nil || p.Attempt.Flow != nil) && p.Target != "backend":
		return fmt.Errorf("recipe y flow corren contra el backend local: target backend")
	case p.BrokenWhen.empty() || p.HoldsWhen.empty():
		return fmt.Errorf("hacen falta broken_when y holds_when: una prueba que sólo sabe gritar no distingue")
	}
	if f := p.Attempt.Flow; f != nil {
		if (strings.TrimSpace(f.Cases) == "") == (f.Suite == "") {
			return fmt.Errorf("attempt.flow: cases o suite, uno de los dos")
		}
		if f.Suite != "" && !idRe.MatchString(f.Suite) {
			return fmt.Errorf("attempt.flow.suite «%s»: el nombre del archivo de harness/suites, sin .json", f.Suite)
		}
		for _, fl := range f.Flags {
			if !flowFlags[fl] {
				return fmt.Errorf("attempt.flow.flags: «%s» (lambda, close, preapprovals, manual o parallel)", fl)
			}
		}
	}
	if h := p.Attempt.HTTP; h != nil {
		if h.Method == "" || !strings.HasPrefix(h.Path, "/") {
			return fmt.Errorf("attempt.http: method y un path que empiece con /")
		}
		if len(h.Each) > 0 && h.Parallel > 1 {
			return fmt.Errorf("attempt.http: each va en fila, no con parallel")
		}
		for _, v := range h.Each {
			if v.Path != "" && !strings.HasPrefix(v.Path, "/") {
				return fmt.Errorf("attempt.http.each: un path que empiece con /")
			}
		}
		if len(h.Each) > 30 {
			return fmt.Errorf("attempt.http.each: hasta 30 pedidos")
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
	for _, s := range p.Setup {
		if err := s.validate(true); err != nil {
			return fmt.Errorf("setup: %w", err)
		}
	}
	for _, s := range p.Cleanup {
		if err := s.validate(false); err != nil {
			return fmt.Errorf("cleanup: %w", err)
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

func (s Step) validate(allowMimic bool) error {
	switch {
	case s.Mimic != nil && !allowMimic:
		return fmt.Errorf("un dictado a Mimic va en setup: se borra solo al limpiar")
	case s.Mimic != nil && s.SQL != "":
		return fmt.Errorf("un paso es sql o mimic, no los dos")
	case s.Mimic != nil:
		m := s.Mimic
		if m.Provider == "" || m.Document == "" || m.Route == "" {
			return fmt.Errorf("mimic: provider, document y route")
		}
		if (m.Scenario == "") == (m.Status == 0) {
			return fmt.Errorf("mimic: un scenario o la respuesta entera (status y body)")
		}
		if s.Into != "" {
			return fmt.Errorf("mimic: no guarda valores (into)")
		}
		return nil
	}
	return checkSQL(s.SQL)
}

func count(bs ...bool) int {
	n := 0
	for _, b := range bs {
		if b {
			n++
		}
	}
	return n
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
