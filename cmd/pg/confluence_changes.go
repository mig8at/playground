package main

import (
	"bytes"
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"creditop/my-tools/connectors/atlassian"
	"creditop/my-tools/connectors/env"
)

// El registro de lo leído de Confluence (`knowledge/confluence-reviewed.json`): qué página se miró, en qué versión,
// con qué huella del texto y qué se hizo con ella. Su contrato está en `knowledge/CLAUDE.md` §«Lo leído de
// Confluence». `confluence changes` lo compara con lo que cambió en Confluence; `confluence record` lo escribe.

type reviewedPage struct {
	ID         string  `json:"id"`
	Title      string  `json:"title"`
	Space      string  `json:"space"`
	URL        string  `json:"url"`
	Author     string  `json:"author"`
	Version    int     `json:"version"`
	ModifiedAt string  `json:"modifiedAt"`
	TextSha256 string  `json:"textSha256"`
	ReadAt     string  `json:"readAt"`
	Decision   string  `json:"decision"`
	Target     *string `json:"target"`
	Note       string  `json:"note"`
}

type reviewSweep struct {
	Date  string `json:"date"`
	Scope string `json:"scope"`
}

type reviewLedger struct {
	Version int            `json:"version"`
	About   string         `json:"about"`
	Sweeps  []reviewSweep  `json:"sweeps"`
	Pages   []reviewedPage `json:"pages"`
}

// Las decisiones posibles, en el orden del contrato.
var reviewDecisions = []string{"agregado", "ya-cubierto", "contradice", "descartado", "descartado-por-titulo", "pendiente"}

func defaultLedgerPath() string {
	dir, err := env.Dir()
	if err != nil {
		return filepath.Join("knowledge", "confluence-reviewed.json")
	}
	return filepath.Join(filepath.Dir(dir), "knowledge", "confluence-reviewed.json")
}

func loadLedger(path string) (*reviewLedger, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var l reviewLedger
	if err := json.Unmarshal(b, &l); err != nil {
		return nil, fmt.Errorf("%s no es un registro válido: %v", path, err)
	}
	return &l, nil
}

// save escribe el registro como lo escribió el primero (Python, `ensure_ascii=False`, sangría de 2): sin escapar
// `<`, `>` ni `&`, con las páginas de la más reciente a la más vieja, para que el diff muestre sólo lo que cambió.
func (l *reviewLedger) save(path string) error {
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

// lastSweep es la fecha del último barrido: desde ahí se buscan los cambios si no se pide otra.
func (l *reviewLedger) lastSweep() string {
	last := ""
	for _, s := range l.Sweeps {
		if s.Date > last {
			last = s.Date
		}
	}
	return last
}

func (l *reviewLedger) byID() map[string]*reviewedPage {
	m := make(map[string]*reviewedPage, len(l.Pages))
	for i := range l.Pages {
		m[l.Pages[i].ID] = &l.Pages[i]
	}
	return m
}

// pageChange es una página modificada, comparada con el registro.
type pageChange struct {
	State string `json:"state"` // new · changed · touched · same
	atlassian.ModifiedPage
	PreviousVersion  int     `json:"previousVersion,omitempty"`
	PreviousDecision string  `json:"previousDecision,omitempty"`
	PreviousTarget   *string `json:"previousTarget,omitempty"`
	TextSha256       string  `json:"textSha256,omitempty"`
}

// classify decide el estado de una página contra el registro. La huella se pide sólo cuando la versión cambió
// (`hash` lee la página): con la misma versión el texto no pudo cambiar, y no se gasta una lectura.
func classify(p atlassian.ModifiedPage, prev *reviewedPage, hash func(id string) (string, error)) (pageChange, error) {
	c := pageChange{ModifiedPage: p}
	if prev == nil {
		c.State = "new"
		return c, nil
	}
	c.PreviousVersion, c.PreviousDecision, c.PreviousTarget = prev.Version, prev.Decision, prev.Target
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

var changeStates = []string{"new", "changed", "touched", "same"}

var changeLabels = map[string]string{
	"new":     "nuevas: nadie las leyó",
	"changed": "cambiaron: otra huella del texto, hay que releerlas",
	"touched": "retocadas: otra versión con el mismo texto",
	"same":    "iguales a lo leído",
}

func runConfluenceChanges(args []string) int {
	fs := flag.NewFlagSet("confluence changes", flag.ContinueOnError)
	since := fs.String("since", "", "desde esta fecha, AAAA-MM-DD (por defecto, la del último barrido del registro)")
	space := fs.String("space", "", "sólo este espacio, por su clave")
	ledgerPath := fs.String("ledger", "", "el registro (por defecto, knowledge/confluence-reviewed.json)")
	asJSON := fs.Bool("json", false, "en JSON, todas las páginas con su estado")
	all := fs.Bool("all", false, "también las iguales a lo leído")
	if fs.Parse(args) != nil {
		return 2
	}
	if *ledgerPath == "" {
		*ledgerPath = defaultLedgerPath()
	}
	ledger, err := loadLedger(*ledgerPath)
	if err != nil {
		return fail(2, "%v", err)
	}
	if *since == "" {
		*since = ledger.lastSweep()
	}
	if *since == "" {
		return fail(2, "el registro no tiene barridos: pasá --since AAAA-MM-DD")
	}
	cl, code := confluence()
	if cl == nil {
		return code
	}
	ctx := context.Background()
	pages, err := cl.ModifiedSince(ctx, *since, *space)
	if err != nil && len(pages) == 0 {
		return fail(1, "%v", err)
	}
	if err != nil {
		fmt.Fprintf(os.Stderr, "pg: ⚠ %v\n", err)
	}
	hash := func(id string) (string, error) {
		p, err := cl.ReadPage(ctx, id)
		if err != nil {
			return "", err
		}
		return atlassian.PageTextHash(p.Title, p.Body.Storage.Value), nil
	}
	known := ledger.byID()
	var changes []pageChange
	for _, p := range pages {
		c, err := classify(p, known[p.ID], hash)
		if err != nil {
			return fail(1, "leyendo %s: %v", p.ID, err)
		}
		changes = append(changes, c)
	}
	if *asJSON {
		return printJSON(map[string]any{"since": *since, "space": *space, "ledger": *ledgerPath, "pages": changes})
	}
	count := map[string]int{}
	for _, c := range changes {
		count[c.State]++
	}
	for _, state := range changeStates {
		if count[state] == 0 || (state == "same" && !*all) {
			continue
		}
		fmt.Printf("\n%s (%d)\n", changeLabels[state], count[state])
		for _, c := range changes {
			if c.State != state {
				continue
			}
			version := fmt.Sprintf("v%d", c.Version)
			if c.PreviousVersion != 0 && c.PreviousVersion != c.Version {
				version = fmt.Sprintf("v%d→v%d", c.PreviousVersion, c.Version)
			}
			fmt.Printf("  %-11s %-9s %-10s %-14s %s\n", c.ID, version, day(c.ModifiedAt), clipSpace(c.Space), c.Title)
			if c.PreviousDecision != "" && state != "same" {
				target := ""
				if c.PreviousTarget != nil {
					target = " → " + *c.PreviousTarget
				}
				fmt.Printf("  %-11s antes: %s%s\n", "", c.PreviousDecision, target)
			}
		}
	}
	fmt.Fprintf(os.Stderr, "\n— %d páginas modificadas desde %s: %d nuevas · %d cambiadas · %d retocadas · %d iguales\n",
		len(changes), *since, count["new"], count["changed"], count["touched"], count["same"])
	fmt.Fprintf(os.Stderr, "  anotar una leída: pg confluence record --id <id> --decision <%s> [--target tema#ancla] --note '…'\n",
		strings.Join(reviewDecisions, "|"))
	return 0
}

func day(ts string) string {
	if len(ts) >= 10 {
		return ts[:10]
	}
	return ts
}

// clipSpace acorta los espacios personales (`~7120209a…`), que no dicen nada y desarman las columnas.
func clipSpace(s string) string {
	if strings.HasPrefix(s, "~") && len(s) > 9 {
		return s[:9] + "…"
	}
	return s
}

// upsert anota una página leída: la agrega o la pisa, conservando lo que no se pasó.
func (l *reviewLedger) upsert(p reviewedPage) (added bool) {
	if prev := l.byID()[p.ID]; prev != nil {
		if p.Decision == "" {
			p.Decision = prev.Decision
		}
		if p.Target == nil {
			p.Target = prev.Target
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

func runConfluenceRecord(args []string) int {
	fs := flag.NewFlagSet("confluence record", flag.ContinueOnError)
	id := fs.String("id", "", "el id de la página")
	decision := fs.String("decision", "", "qué se hizo con ella: "+strings.Join(reviewDecisions, " · "))
	target := fs.String("target", "", "dónde entró, como tema#ancla")
	note := fs.String("note", "", "el porqué, en una línea")
	sweep := fs.String("sweep", "", "anota además un barrido de hoy con este alcance")
	ledgerPath := fs.String("ledger", "", "el registro (por defecto, knowledge/confluence-reviewed.json)")
	if fs.Parse(args) != nil {
		return 2
	}
	if *id == "" && *sweep == "" {
		return fail(2, "falta --id (o --sweep para anotar sólo el barrido)")
	}
	if *id != "" && *decision == "" {
		return fail(2, "falta --decision: %s", strings.Join(reviewDecisions, " · "))
	}
	if *decision != "" && !contains(reviewDecisions, *decision) {
		return fail(2, "--decision %q no es una de: %s", *decision, strings.Join(reviewDecisions, " · "))
	}
	if *ledgerPath == "" {
		*ledgerPath = defaultLedgerPath()
	}
	ledger, err := loadLedger(*ledgerPath)
	if err != nil {
		return fail(2, "%v", err)
	}
	today := time.Now().Format("2006-01-02")
	if *id != "" {
		cl, code := confluence()
		if cl == nil {
			return code
		}
		ctx := context.Background()
		p, err := cl.ReadPage(ctx, *id)
		if err != nil {
			return fail(1, "%v", err)
		}
		version, _ := p.Version.Number.Int64()
		entry := reviewedPage{
			ID: *id, Title: p.Title, URL: cl.PageURL(*id), Version: int(version),
			ModifiedAt: p.Version.CreatedAt, TextSha256: atlassian.PageTextHash(p.Title, p.Body.Storage.Value),
			ReadAt: today, Decision: *decision, Note: *note,
		}
		if *target != "" {
			entry.Target = target
		}
		// El espacio y el autor no vienen en la página: los trae la búsqueda por id.
		if meta, err := cl.PageMeta(ctx, *id); err == nil {
			entry.Space, entry.Author = meta.Space, meta.Author
		} else if prev := ledger.byID()[*id]; prev != nil {
			entry.Space, entry.Author = prev.Space, prev.Author
		}
		verb := "actualizada"
		if ledger.upsert(entry) {
			verb = "agregada"
		}
		fmt.Printf("%s %s · v%d · %s · %s\n", verb, *id, entry.Version, entry.Decision, entry.Title)
	}
	if *sweep != "" {
		ledger.Sweeps = append(ledger.Sweeps, reviewSweep{Date: today, Scope: *sweep})
		fmt.Printf("barrido %s: %s\n", today, *sweep)
	}
	if err := ledger.save(*ledgerPath); err != nil {
		return fail(1, "%v", err)
	}
	return 0
}

func contains(list []string, s string) bool {
	for _, x := range list {
		if x == s {
			return true
		}
	}
	return false
}
