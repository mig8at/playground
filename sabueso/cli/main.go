// sabueso — encontrar comercios y su contacto para la propuesta, por consola (sabueso/, tarea 136). Habla con la API
// de la app (:5245): lo que hace acá se ve en la app de Cockpit, y al revés. Si la API no contesta, la levanta con
// `bin/cockpit ensure sabueso`, salvo `list`, que entonces lee sabueso/.data/state.json directo: una lectura no
// arranca un servidor (que además mide en prod al arrancar).
package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"sort"
	"strings"
	"time"
)

const api = "http://127.0.0.1:5245"

const usage = `bin/sabueso — encontrar comercios que no trabajan con Creditop y su contacto para la propuesta

  bin/sabueso hunt [--country CO|PE] [--sector motorcycles] [--count 1] [--tries 3] [--min 5]
        busca en el registro mercantil los comercios del sector que encajan y no son clientes, los agrega y le
        pide a Claude (claude -p, por internet) el canal por el que reciben propuestas; sigue con el siguiente
        hasta tener --count con contacto (o --tries intentos). Cada búsqueda: ~1,5 min y gasta el asiento del plan.
        En Perú (--country PE) no hay registro abierto: los comercios también los encuentra Claude por internet
        Los que quedan sin canal salen de Sabueso y no se vuelven a buscar.
  bin/sabueso contact <nombre|id>    busca el contacto de un comercio que ya está en Sabueso
  bin/sabueso people <nombre|id> [--free]   quién decide (cargo y nombre públicos, con su fuente), sin abrir
        LinkedIn; en Colombia, primero el representante legal del registro mercantil. --free: sólo el registro
        (gratis, sin Claude). No le escribe a nadie
  bin/sabueso find [--country CO|PE] [--sector S] [--min 5]   los candidatos, sin agregar nada (en CO, segundos;
        en PE, una búsqueda de Claude)
  bin/sabueso list [--json]          los comercios que se siguen, con su contacto. Sin la API arriba, los lee del
        disco (sabueso/.data/state.json) sin levantar nada
  bin/sabueso sectors [--json]       los sectores que sabe buscar, con lo que originan en prod (levanta la API)
  bin/sabueso message <nombre|id>    el brief para escribir el mensaje de la primera conversación; con --channel,
        --to y --body (o --body-file -) lo guarda, y --clear lo borra. Lo escribe Claude en la conversación con
        Miguel; la app lo muestra con «Copiar». No le envía nada a nadie

Sectores: dental · phones · home · appliances · motorcycles · cars · health
`

func main() { os.Exit(run(os.Args[1:])) }

func run(args []string) int {
	if len(args) == 0 || args[0] == "help" || args[0] == "-h" || args[0] == "--help" {
		fmt.Print(usage)
		return 0
	}
	switch args[0] {
	case "hunt", "contact", "people", "find", "list", "sectors", "message":
	default:
		fmt.Fprintf(os.Stderr, "sabueso: no conozco %q (bin/sabueso help)\n", args[0])
		return 2
	}
	asJSON := slices.Contains(args[1:], "--json")
	if args[0] == "list" && call("GET", "/api/state", nil, nil, 3*time.Second) != nil {
		// una lectura: sin la API, lo guardado en disco, sin levantar el servidor
		if err := listFromDisk(asJSON); err != nil {
			fmt.Fprintln(os.Stderr, "sabueso:", err)
			return 1
		}
		return 0
	}
	if err := ensure(); err != nil {
		fmt.Fprintln(os.Stderr, "sabueso:", err)
		return 1
	}
	var err error
	switch args[0] {
	case "hunt":
		err = hunt(args[1:])
	case "contact":
		if len(args) < 2 {
			fmt.Fprintln(os.Stderr, "bin/sabueso contact <nombre|id>")
			return 2
		}
		err = contact(strings.Join(args[1:], " "))
	case "people":
		if len(args) < 2 {
			fmt.Fprintln(os.Stderr, "bin/sabueso people <nombre|id>")
			return 2
		}
		free := false
		var rest []string
		for _, a := range args[1:] {
			if a == "--free" {
				free = true
			} else {
				rest = append(rest, a)
			}
		}
		err = people(strings.Join(rest, " "), free)
	case "find":
		err = findCmd(args[1:])
	case "list":
		err = list(asJSON)
	case "sectors":
		err = sectorsCmd(asJSON)
	case "message":
		err = messageCmd(args[1:])
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "sabueso:", err)
		var u usageErr
		if errors.As(err, &u) {
			return 2
		}
		return 1
	}
	return 0
}

// ── la API ───────────────────────────────────────────────────────────────────────────────────────────────────

func call(method, path string, body, out any, timeout time.Duration) error {
	var rd io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rd = bytes.NewReader(b)
	}
	req, _ := http.NewRequest(method, api+path, rd)
	req.Header.Set("X-Sabueso", "1")
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := (&http.Client{Timeout: timeout}).Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(res.Body)
	if res.StatusCode != 200 {
		var e struct{ Error string }
		_ = json.Unmarshal(raw, &e)
		if e.Error == "" {
			e.Error = fmt.Sprintf("HTTP %d", res.StatusCode)
		}
		return errors.New(e.Error)
	}
	if out != nil {
		return json.Unmarshal(raw, out)
	}
	return nil
}

func ensure() error {
	if call("GET", "/api/state", nil, nil, 3*time.Second) == nil {
		return nil
	}
	root := os.Getenv("MY_TOOLS_ROOT")
	if root == "" {
		root, _ = os.Getwd()
	}
	fmt.Fprintln(os.Stderr, "sabueso: la API no contesta; la levanto con bin/cockpit ensure sabueso…")
	cmd := exec.Command(filepath.Join(root, "bin", "cockpit"), "ensure", "sabueso")
	cmd.Stdout, cmd.Stderr = os.Stderr, os.Stderr
	if err := cmd.Run(); err != nil {
		return errors.New("no pude levantar la API: abrí Sabueso en Cockpit o corré `make sabueso`")
	}
	for i := 0; i < 30; i++ {
		if call("GET", "/api/state", nil, nil, 3*time.Second) == nil {
			return nil
		}
		time.Sleep(time.Second)
	}
	return errors.New("la API no contesta en :5245")
}

type contactT struct{ Channel, Value, Area, Fit, Source string }

type company struct {
	ID, Kind, Name, NIT, Country, Sector, Region, Stage, Website, Email, Phone, HandedTo string
	Points, Fit                                                                          int
	FitWhy                                                                               []string
	People                                                                               *struct {
		People []struct{ Name, Role, Fit, Profile, Email, Phone, ContactSource string }
	}
	Message *messageT
	// FitUnknown: leído del disco sin la API, que es la que calcula el encaje (en el archivo queda en 0).
	FitUnknown bool `json:",omitempty"`
	Research   *struct {
		Matched  bool
		Website  string
		Summary  string
		Contacts []contactT
		Seconds  int
		CostUSD  float64
	}
}

type messageT struct{ To, Channel, Subject, Body, At string }

type state struct {
	Companies []company
	Sectors   []struct {
		ID, Name, Ticket, Industry string
		Disbursed, Merchants       int
	}
}

type candidate struct {
	NIT, Name, Region, CIIU, Renewed, Client, Tracked, Sector string
	Points, Fit                                               int
	Inactive, NoChannel                                       bool
}

func load() (*state, error) {
	var st state
	return &st, call("GET", "/api/state", nil, &st, 3*time.Minute)
}

// ── los comandos ─────────────────────────────────────────────────────────────────────────────────────────────

func findCmd(args []string) error {
	fs := flag.NewFlagSet("find", flag.ContinueOnError)
	sector := fs.String("sector", "motorcycles", "")
	min := fs.Int("min", 5, "")
	country := fs.String("country", "CO", "")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if *country != "CO" {
		list, cost, err := discoverWeb(*country, *sector)
		if err != nil {
			return err
		}
		for _, c := range list {
			fmt.Printf("%4d locales  %-40s %-14s %s\n", c.Points, trim(c.Name, 40), c.City, webMark(c))
		}
		fmt.Printf("\n%d empresas · encontradas por Claude en internet (US$%.2f equivalentes)\n", len(list), cost)
		return nil
	}
	list, err := discover(*sector, *min)
	if err != nil {
		return err
	}
	for _, c := range list {
		mark := ""
		switch {
		case c.Client != "":
			mark = "ya es cliente (" + c.Client + ")"
		case c.Tracked != "":
			mark = "ya en Sabueso"
		case c.Inactive:
			mark = "la empresa no está activa"
		case c.NoChannel:
			mark = "ya se buscó: sin canal público"
		}
		fmt.Printf("%4d puntos  %-48s %-14s %s\n", c.Points, trim(c.Name, 48), c.Region, mark)
	}
	fmt.Printf("\n%d empresas · registro mercantil de Confecámaras (datos.gov.co, CC BY-SA 4.0)\n", len(list))
	return nil
}

type webCandidate struct {
	Name, LegalName, TaxID, City, Website, What, Source, Country, Sector, Client, Tracked string
	Points, Fit                                                                           int
	NoChannel                                                                             bool
}

func webMark(c webCandidate) string {
	switch {
	case c.Client != "":
		return "ya es cliente (" + c.Client + ")"
	case c.Tracked != "":
		return "ya en Sabueso"
	case c.NoChannel:
		return "ya se buscó: sin canal público"
	}
	return c.What
}

func discoverWeb(country, sector string) ([]webCandidate, float64, error) {
	var out struct {
		Candidates []webCandidate
		CostUSD    float64
	}
	fmt.Fprintf(os.Stderr, "sabueso: Claude busca comercios de %s en %s por internet…\n", sector, country)
	err := call("POST", "/api/discover-web", map[string]any{"country": country, "sector": sector, "limit": 8}, &out, 9*time.Minute)
	return out.Candidates, out.CostUSD, err
}

func discover(sector string, min int) ([]candidate, error) {
	var out struct{ Candidates []candidate }
	err := call("POST", "/api/discover", map[string]any{"sector": sector, "minPoints": min}, &out, 3*time.Minute)
	return out.Candidates, err
}

func hunt(args []string) error {
	fs := flag.NewFlagSet("hunt", flag.ContinueOnError)
	sector := fs.String("sector", "motorcycles", "")
	count := fs.Int("count", 1, "")
	tries := fs.Int("tries", 3, "")
	min := fs.Int("min", 5, "")
	country := fs.String("country", "CO", "")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if *country != "CO" {
		return huntWeb(*country, *sector, *count, *tries)
	}
	list, err := discover(*sector, *min)
	if err != nil {
		return err
	}
	found, tried := 0, 0
	for _, c := range list {
		if found >= *count || tried >= *tries {
			break
		}
		if c.Client != "" || c.Inactive || c.NoChannel || strings.HasPrefix(c.Name, "NIT ") {
			continue
		}
		id := c.Tracked
		if id != "" {
			st, err := load()
			if err != nil {
				return err
			}
			if co := byID(st, id); co != nil && co.Research != nil {
				continue // ya se buscó: no se gasta otra búsqueda
			}
		} else {
			var out struct{ ID string }
			body := map[string]any{"kind": "merchant", "name": c.Name, "nit": c.NIT, "sector": c.Sector, "ciiu": c.CIIU,
				"region": c.Region, "points": c.Points, "renewed": c.Renewed, "source": "registry"}
			if err := call("POST", "/api/companies", body, &out, time.Minute); err != nil {
				return err
			}
			id = out.ID
		}
		tried++
		fmt.Printf("→ %s (%d puntos, %s): buscando el contacto con Claude…\n", c.Name, c.Points, c.Region)
		ok, err := contactByID(id)
		if err != nil {
			fmt.Fprintf(os.Stderr, "  no pude: %v\n", err)
			continue
		}
		if ok {
			found++
		} else if err := call("POST", "/api/companies/"+id+"/drop", map[string]any{}, nil, time.Minute); err == nil {
			fmt.Println("  sale de Sabueso (queda anotada para no volver a buscarla)")
		}
	}
	fmt.Printf("\n%d de %d con contacto. Se ven en Sabueso (Cockpit) y con bin/sabueso list.\n", found, tried)
	return nil
}

func contact(q string) error {
	st, err := load()
	if err != nil {
		return err
	}
	var hit *company
	ql := strings.ToLower(q)
	for i := range st.Companies {
		c := &st.Companies[i]
		if c.ID == q || strings.Contains(strings.ToLower(c.Name), ql) || (c.NIT != "" && c.NIT == q) {
			if hit != nil && hit.ID != c.ID {
				return fmt.Errorf("«%s» coincide con más de uno (%s, %s): usá el id", q, hit.Name, c.Name)
			}
			hit = c
		}
	}
	if hit == nil {
		return fmt.Errorf("«%s» no está en Sabueso: bin/sabueso list", q)
	}
	fmt.Printf("→ %s: buscando el contacto con Claude…\n", hit.Name)
	_, err = contactByID(hit.ID)
	return err
}

var channelName = map[string]string{"email": "correo", "phone": "teléfono", "whatsapp": "WhatsApp", "form": "formulario"}
var fitName = map[string]string{"proposals": "recibe propuestas", "commercial": "comercial", "general": "general"}

// contactByID corre la búsqueda y la imprime. Devuelve si encontró algún canal.
func contactByID(id string) (bool, error) {
	var r struct {
		Matched  bool
		Client   string
		Website  string
		Summary  string
		Contacts []contactT
		Seconds  int
		CostUSD  float64
	}
	if err := call("POST", "/api/companies/"+id+"/contact", map[string]any{}, &r, 8*time.Minute); err != nil {
		return false, err
	}
	if r.Client != "" {
		fmt.Printf("  ya es comercio de Creditop: %s\n", r.Client)
		return false, nil
	}
	if r.Website != "" {
		fmt.Printf("  sitio: %s\n", r.Website)
	}
	for _, c := range r.Contacts {
		fmt.Printf("  %-10s %-28s %s · %s\n             %s\n", channelName[c.Channel], c.Value, c.Area, fitName[c.Fit], c.Source)
	}
	if len(r.Contacts) == 0 {
		fmt.Println("  sin canal público")
	}
	fmt.Printf("  %s\n  (%d s · US$%.2f equivalentes)\n", r.Summary, r.Seconds, r.CostUSD)
	return len(r.Contacts) > 0, nil
}

func byID(st *state, id string) *company {
	for i := range st.Companies {
		if st.Companies[i].ID == id {
			return &st.Companies[i]
		}
	}
	return nil
}

func list(asJSON bool) error {
	st, err := load()
	if err != nil {
		return err
	}
	return printList(st.Companies, asJSON)
}

// listFromDisk: `list` sin la API, leyendo el archivo del servidor, con el orden de la API (por nombre). Sin el encaje:
// lo calcula la API al servir y en el archivo queda en 0 (`FitUnknown`).
func listFromDisk(asJSON bool) error {
	root := os.Getenv("MY_TOOLS_ROOT")
	if root == "" {
		root, _ = os.Getwd()
	}
	path := filepath.Join(root, "sabueso", ".data", "state.json")
	companies, err := readCompanies(path)
	if err != nil {
		return err
	}
	if !asJSON {
		fmt.Fprintf(os.Stderr, "sabueso: la API no está arriba; leído de %s, sin el encaje (lo calcula la API)\n", path)
	}
	for i := range companies {
		companies[i].FitUnknown = true
	}
	return printList(companies, asJSON)
}

func readCompanies(path string) ([]company, error) {
	b, err := os.ReadFile(path)
	if os.IsNotExist(err) {
		return []company{}, nil
	}
	if err != nil {
		return nil, err
	}
	var st state
	if err := json.Unmarshal(b, &st); err != nil {
		return nil, fmt.Errorf("%s: %w", path, err)
	}
	if st.Companies == nil {
		st.Companies = []company{}
	}
	sort.SliceStable(st.Companies, func(i, j int) bool { return st.Companies[i].Name < st.Companies[j].Name })
	return st.Companies, nil
}

func printList(companies []company, asJSON bool) error {
	if asJSON {
		return json.NewEncoder(os.Stdout).Encode(companies)
	}
	n := 0
	for _, c := range companies {
		if c.Kind != "merchant" {
			continue
		}
		n++
		reach := "sin buscar"
		if c.Research != nil {
			reach = "sin canal público"
			if len(c.Research.Contacts) > 0 {
				b := c.Research.Contacts[0]
				for _, x := range c.Research.Contacts {
					if x.Fit == "proposals" || (b.Fit == "general" && x.Fit == "commercial") {
						b = x
					}
				}
				reach = channelName[b.Channel] + " " + b.Value + " (" + fitName[b.Fit] + ")"
			}
		}
		fit := fmt.Sprintf("%3d", c.Fit)
		if c.FitUnknown {
			fit = "  —"
		}
		fmt.Printf("%s  %-44s %4d puntos  %s\n", fit, trim(c.Name, 44), c.Points, reach)
	}
	fmt.Printf("\n%d comercios\n", n)
	return nil
}

func sectorsCmd(asJSON bool) error {
	st, err := load()
	if err != nil {
		return err
	}
	if asJSON {
		return json.NewEncoder(os.Stdout).Encode(st.Sectors)
	}
	// Lo desembolsado se mide por la industria del comercio en Creditop, y dos sectores pueden compartirla (Motos y
	// Carros son «Movilidad»): el número es el mismo y no suma, así que se dice.
	first := map[string]string{}
	for _, s := range st.Sectors {
		ticket := map[string]string{"high": "encaja", "partial": "encaja en parte"}[s.Ticket]
		shared := ""
		if prev, ok := first[s.Industry]; ok && s.Industry != "" {
			shared = fmt.Sprintf(" · la misma industria que %s («%s»): no suma", prev, s.Industry)
		} else {
			first[s.Industry] = s.ID
		}
		fmt.Printf("%-12s %-20s %6d desembolsos en 180 días · ticket %s%s\n", s.ID, s.Name, s.Disbursed, ticket, shared)
	}
	return nil
}

func trim(s string, n int) string {
	if r := []rune(s); len(r) > n {
		return string(r[:n-1]) + "…"
	}
	return s
}

// huntWeb: como hunt, para un país sin registro abierto: los candidatos los encuentra Claude por internet.
func huntWeb(country, sector string, count, tries int) error {
	list, _, err := discoverWeb(country, sector)
	if err != nil {
		return err
	}
	found, tried := 0, 0
	for _, c := range list {
		if found >= count || tried >= tries {
			break
		}
		if c.Client != "" || c.NoChannel || c.Tracked != "" {
			continue
		}
		var out struct{ ID string }
		body := map[string]any{"kind": "merchant", "name": c.Name, "nit": c.TaxID, "sector": c.Sector, "country": c.Country,
			"region": c.City, "points": c.Points, "website": c.Website, "source": "web"}
		if err := call("POST", "/api/companies", body, &out, time.Minute); err != nil {
			fmt.Fprintf(os.Stderr, "  no pude agregar %s: %v\n", c.Name, err)
			continue
		}
		tried++
		fmt.Printf("→ %s (%d locales, %s): buscando el contacto con Claude…\n", c.Name, c.Points, c.City)
		ok, err := contactByID(out.ID)
		if err != nil {
			fmt.Fprintf(os.Stderr, "  no pude: %v\n", err)
			continue
		}
		if ok {
			found++
		} else if err := call("POST", "/api/companies/"+out.ID+"/drop", map[string]any{}, nil, time.Minute); err == nil {
			fmt.Println("  sale de Sabueso (queda anotada para no volver a buscarla)")
		}
	}
	fmt.Printf("\n%d de %d con contacto. Se ven en Sabueso (Cockpit) y con bin/sabueso list.\n", found, tried)
	return nil
}

var personFit = map[string]string{"decides": "decide", "influences": "influye", "other": "otro"}

// people: quién decide en un comercio que ya está en Sabueso.
func people(q string, free bool) error {
	st, err := load()
	if err != nil {
		return err
	}
	var hit *company
	ql := strings.ToLower(q)
	for i := range st.Companies {
		c := &st.Companies[i]
		if c.ID == q || strings.Contains(strings.ToLower(c.Name), ql) {
			hit = c
			break
		}
	}
	if hit == nil {
		return fmt.Errorf("«%s» no está en Sabueso: bin/sabueso list", q)
	}
	path := "/api/companies/" + hit.ID + "/people"
	if free {
		path += "?free=1"
		fmt.Printf("→ %s: el representante legal del registro mercantil (sin Claude)…\n", hit.Name)
	} else {
		fmt.Printf("→ %s: buscando quién decide con Claude (sólo lo público, sin abrir LinkedIn)…\n", hit.Name)
	}
	var r struct {
		People  []struct{ Name, Role, Area, Fit, Profile, Source, Evidence string }
		Summary string
		Seconds int
		CostUSD float64
	}
	if err := call("POST", path, map[string]any{}, &r, 9*time.Minute); err != nil {
		return err
	}
	for _, p := range r.People {
		fmt.Printf("  %-28s %s · %s (%s)\n", p.Name, p.Role, p.Area, personFit[p.Fit])
		fmt.Printf("  %-28s «%s»\n  %-28s %s\n", "", trim(p.Evidence, 110), "", p.Source)
		if p.Profile != "" {
			fmt.Printf("  %-28s perfil: %s\n", "", p.Profile)
		}
	}
	if len(r.People) == 0 {
		fmt.Println("  nadie con fuente pública")
	}
	fmt.Printf("  %s\n  (%d s · US$%.2f equivalentes)\n", r.Summary, r.Seconds, r.CostUSD)
	return nil
}
