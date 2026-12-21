package knowledge

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"os"
	"regexp"
	"sort"

	"creditop/my-tools/connectors/atlassian"
)

/* Lo leído de Confluence, al día como las fuentes git (2026-12-21). El registro (`confluence-reviewed.json`, en la raíz
 * de la biblioteca) guarda de cada página la versión y la huella del texto que se leyeron, como `sources.json` guarda el
 * blob. `ConfluenceCheck` hace lo que `Check` hace con main: trae las páginas modificadas desde el último barrido y dice
 * cuáles cambiaron de texto y qué secciones respaldan. Una sección respalda una página si la cita por su id (la prosa ya
 * lo hace: «id 454721537, versión 13…») o si el registro la anota en `targets`; no hace falta mantener las dos. */

// LedgerFile es el registro, en la raíz de knowledge/: un archivo suelto, que Open no toma por un tema.
const LedgerFile = "confluence-reviewed.json"

// ReviewDecisions son las decisiones posibles sobre una página, en el orden del contrato (knowledge/CLAUDE.md).
var ReviewDecisions = []string{"agregado", "ya-cubierto", "contradice", "descartado", "descartado-por-titulo", "pendiente"}

type ReviewedPage struct {
	ID         string   `json:"id"`
	Title      string   `json:"title"`
	Space      string   `json:"space"`
	URL        string   `json:"url"`
	Author     string   `json:"author"`
	Version    int      `json:"version"`
	ModifiedAt string   `json:"modifiedAt"`
	TextSha256 string   `json:"textSha256"`
	ReadAt     string   `json:"readAt"`
	Decision   string   `json:"decision"`
	Targets    []string `json:"targets"`
	Note       string   `json:"note"`
}

type ReviewSweep struct {
	Date  string `json:"date"`
	Scope string `json:"scope"`
}

type ReviewLedger struct {
	Version int            `json:"version"`
	About   string         `json:"about"`
	Sweeps  []ReviewSweep  `json:"sweeps"`
	Pages   []ReviewedPage `json:"pages"`
}

func LoadLedger(path string) (*ReviewLedger, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var l ReviewLedger
	if err := json.Unmarshal(b, &l); err != nil {
		return nil, fmt.Errorf("%s no es un registro válido: %v", path, err)
	}
	for i := range l.Pages {
		if l.Pages[i].Targets == nil {
			l.Pages[i].Targets = []string{}
		}
	}
	return &l, nil
}

// Save escribe el registro sin escapar `<`, `>` ni `&`, con sangría de 2 y las páginas de la más reciente a la más
// vieja: el formato del primero, para que el diff muestre sólo lo que cambió.
func (l *ReviewLedger) Save(path string) error {
	sort.SliceStable(l.Pages, func(i, j int) bool { return l.Pages[i].ModifiedAt > l.Pages[j].ModifiedAt })
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	enc.SetIndent("", "  ")
	if err := enc.Encode(l); err != nil {
		return err
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, buf.Bytes(), 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

// LastSweep es la fecha del último barrido: desde ahí se buscan los cambios.
func (l *ReviewLedger) LastSweep() string {
	last := ""
	for _, s := range l.Sweeps {
		if s.Date > last {
			last = s.Date
		}
	}
	return last
}

func (l *ReviewLedger) ByID() map[string]*ReviewedPage {
	m := make(map[string]*ReviewedPage, len(l.Pages))
	for i := range l.Pages {
		m[l.Pages[i].ID] = &l.Pages[i]
	}
	return m
}

// Upsert anota una página leída: la agrega o la pisa, conservando lo que no se pasó (decisión, secciones, nota).
func (l *ReviewLedger) Upsert(p ReviewedPage) (added bool) {
	if p.Targets == nil {
		p.Targets = []string{}
	}
	if prev := l.ByID()[p.ID]; prev != nil {
		if p.Decision == "" {
			p.Decision = prev.Decision
		}
		if len(p.Targets) == 0 {
			p.Targets = prev.Targets
		}
		if p.Note == "" {
			p.Note = prev.Note
		}
		*prev = p
		return false
	}
	l.Pages = append(l.Pages, p)
	return true
}

// pageID: un número de 9 cifras suelto, como la prosa cita una página («id 454721537», «páginas 630128641, …»). Sólo
// cuenta si es una página del registro: así un NIT o un monto sin puntos no se confunden con una cita.
var pageID = regexp.MustCompile(`(?:^|[^\w.-])(\d{9})(?:$|[^\w.-])`)

// ConfluenceCitations dice, de cada página del registro, qué secciones la citan por su id. Lo que se cita en la
// introducción de un tema queda atado al tema entero.
func (lib Library) ConfluenceCitations(known map[string]bool) map[string][]string {
	out := map[string][]string{}
	add := func(text, ref string) {
		seen := map[string]bool{}
		for _, m := range pageID.FindAllStringSubmatch(text, -1) {
			if id := m[1]; known[id] && !seen[id] {
				seen[id] = true
				out[id] = append(out[id], ref)
			}
		}
	}
	for _, t := range lib.Topics {
		add(t.Intro, t.ID)
		for _, s := range t.Sections {
			add(s.Text, s.ID)
		}
	}
	return out
}

// Backing: las secciones que respaldan cada página, las anotadas en el registro más las que la citan, sin repetir.
func (lib Library) Backing(l *ReviewLedger) map[string][]string {
	known := map[string]bool{}
	for _, p := range l.Pages {
		known[p.ID] = true
	}
	back := lib.ConfluenceCitations(known)
	for _, p := range l.Pages {
		back[p.ID] = append(back[p.ID], p.Targets...)
	}
	for id, refs := range back {
		sort.Strings(refs)
		uniq := refs[:0]
		for i, r := range refs {
			if i == 0 || r != refs[i-1] {
				uniq = append(uniq, r)
			}
		}
		back[id] = uniq
	}
	return back
}

// BrokenTargets: las secciones que el registro anota y la biblioteca no tiene (un ancla renombrada). Sin red.
func (lib Library) BrokenTargets(l *ReviewLedger) []string {
	var bad []string
	for _, p := range l.Pages {
		for _, ref := range p.Targets {
			if _, err := lib.Read(ref); err != nil {
				bad = append(bad, p.ID+" → "+ref)
			}
		}
	}
	return bad
}

// PageChange es una página modificada en Confluence, comparada con el registro.
type PageChange struct {
	State string `json:"state"` // new · changed · touched · same
	atlassian.ModifiedPage
	PreviousVersion  int      `json:"previousVersion,omitempty"`
	PreviousDecision string   `json:"previousDecision,omitempty"`
	Sections         []string `json:"sections,omitempty"` // las secciones que respalda: a releer si cambió
	TextSha256       string   `json:"textSha256,omitempty"`
}

// ClassifyPage decide el estado de una página. La huella se pide sólo cuando la versión cambió (`hash` lee la página):
// con la misma versión el texto no pudo cambiar, y no se gasta una lectura.
func ClassifyPage(p atlassian.ModifiedPage, prev *ReviewedPage, hash func(id string) (string, error)) (PageChange, error) {
	c := PageChange{ModifiedPage: p}
	if prev == nil {
		c.State = "new"
		return c, nil
	}
	c.PreviousVersion, c.PreviousDecision = prev.Version, prev.Decision
	if p.Version == prev.Version {
		c.State = "same"
		return c, nil
	}
	h, err := hash(p.ID)
	if err != nil {
		return c, err
	}
	c.TextSha256 = h
	if h == prev.TextSha256 {
		c.State = "touched"
	} else {
		c.State = "changed"
	}
	return c, nil
}

// ConfluenceReport es la mirada a Confluence: lo que `knowledge confluence --json` devuelve y lee el vigía.
type ConfluenceReport struct {
	Since  string       `json:"since"`
	Space  string       `json:"space,omitempty"`
	Pages  []PageChange `json:"pages"`
	Broken []string     `json:"broken,omitempty"` // targets del registro que no resuelven
	Error  string       `json:"error,omitempty"`  // no se pudo mirar Confluence: no es «nada cambió»
}

// Count cuenta las páginas por estado; con backed, sólo las que respaldan alguna sección.
func (r ConfluenceReport) Count(state string, backed bool) int {
	n := 0
	for _, p := range r.Pages {
		if p.State == state && (!backed || len(p.Sections) > 0) {
			n++
		}
	}
	return n
}

// ConfluenceCheck mira Confluence desde `since` (vacío: el último barrido del registro) y compara cada página con lo
// leído. Sale a la red: una consulta por tanda de 100 páginas y una lectura por cada página que cambió de versión.
func (lib Library) ConfluenceCheck(ctx context.Context, cl *atlassian.Client, l *ReviewLedger, since, space string) ConfluenceReport {
	if since == "" {
		since = l.LastSweep()
	}
	r := ConfluenceReport{Since: since, Space: space, Pages: []PageChange{}, Broken: lib.BrokenTargets(l)}
	if since == "" {
		r.Error = "el registro no tiene barridos: falta la fecha desde la que mirar"
		return r
	}
	pages, err := cl.ModifiedSince(ctx, since, space)
	if err != nil {
		r.Error = err.Error()
		if len(pages) == 0 {
			return r
		}
	}
	hash := func(id string) (string, error) {
		p, err := cl.ReadPage(ctx, id)
		if err != nil {
			return "", err
		}
		return atlassian.PageTextHash(p.Title, p.Body.Storage.Value), nil
	}
	known, back := l.ByID(), lib.Backing(l)
	for _, p := range pages {
		c, err := ClassifyPage(p, known[p.ID], hash)
		if err != nil {
			r.Error = fmt.Sprintf("leyendo %s: %v", p.ID, err)
			return r
		}
		c.Sections = back[p.ID]
		r.Pages = append(r.Pages, c)
	}
	return r
}

var changeStates = []string{"changed", "new", "touched", "same"}

var changeLabels = map[string]string{
	"new":     "nuevas: nadie las leyó",
	"changed": "cambiaron de texto: releerlas, y releer las secciones que respaldan",
	"touched": "retocadas: otra versión con el mismo texto",
	"same":    "iguales a lo leído",
}

// Text es el informe para una persona. Las cambiadas que respaldan secciones van primero y con sus secciones: son las
// que dejan una sección vieja, como una fuente git `changed`. Con all, también las iguales.
func (r ConfluenceReport) Text(all bool) string {
	var b bytes.Buffer
	for _, state := range changeStates {
		n := r.Count(state, false)
		if n == 0 || (state == "same" && !all) {
			continue
		}
		fmt.Fprintf(&b, "\n%s (%d)\n", changeLabels[state], n)
		for _, p := range r.Pages {
			if p.State != state {
				continue
			}
			version := fmt.Sprintf("v%d", p.Version)
			if p.PreviousVersion != 0 && p.PreviousVersion != p.Version {
				version = fmt.Sprintf("v%d→v%d", p.PreviousVersion, p.Version)
			}
			when := p.ModifiedAt
			if len(when) > 10 {
				when = when[:10]
			}
			space := p.Space
			if len(space) > 9 && space[0] == '~' {
				space = space[:9] + "…" // los espacios personales son un hash que desarma las columnas
			}
			fmt.Fprintf(&b, "  %-11s %-9s %-10s %-14s %s\n", p.ID, version, when, space, p.Title)
			if state == "same" {
				continue
			}
			if p.PreviousDecision != "" {
				fmt.Fprintf(&b, "  %-11s antes: %s\n", "", p.PreviousDecision)
			}
			for _, s := range p.Sections {
				fmt.Fprintf(&b, "  %-11s respalda: %s\n", "", s)
			}
		}
	}
	for _, bad := range r.Broken {
		fmt.Fprintf(&b, "  ⚠ el registro anota una sección que no existe: %s\n", bad)
	}
	return b.String()
}

// Summary es la línea de cierre: cuántas de cada una, y cuántas cambiadas dejan una sección por releer.
func (r ConfluenceReport) Summary() string {
	if r.Error != "" && len(r.Pages) == 0 {
		return "Confluence: no pude mirar (" + r.Error + "). No es «nada cambió»."
	}
	s := fmt.Sprintf("Confluence desde %s: %d páginas · %d cambiaron de texto (%d respaldan secciones) · %d nuevas · %d retocadas · %d iguales",
		r.Since, len(r.Pages), r.Count("changed", false), r.Count("changed", true), r.Count("new", false), r.Count("touched", false), r.Count("same", false))
	if r.Error != "" {
		s += " · ⚠ " + r.Error
	}
	return s
}
