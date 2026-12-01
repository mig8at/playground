// Eco: los templates de WhatsApp de Twilio, por grupo (Miguel, 2026-11-30). Un grupo es una cuenta de Twilio
// con su número de WhatsApp; adentro, los templates se ordenan por el prefijo del nombre. Prototipo.
//
// Lo que hay que saber antes de tocarlo:
//
//   - En el backend los templates NO son por comercio: el messaging-service los identifica por nombre + país (su tabla
//     de DynamoDB, `whatsapp_config_repository.go` en su main). Qué template va en cada grupo lo gestiona Claude, no
//     esta herramienta: aquí sólo se mira (se quitaron los comercios el mismo día).
//   - Twilio se lee en vivo, por el conector (`connectors/twilio`), de TODAS las cuentas configuradas: la subcuenta
//     «Support» y las de `TWILIO_ACCOUNTS` (Grupo Alianza, desde el 2026-11-30). Los templates son POR CUENTA: cada uno
//     sale con la suya, y una cuenta sin credencial no se ve (connectors/twilio/README.md).
//   - Sólo lee de Twilio. No crea templates ni los manda a Meta.
//
// La API (:5265) la sirve este proceso; la interfaz (:5264) es Vite con proxy a /api.
package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"

	"creditop/my-tools/connectors/twilio"
	"creditop/my-tools/lib/launchagent"
)

// Template es un template de la cuenta de Twilio con lo que hace falta para leerlo: el texto, las variables con su
// ejemplo, los botones o el adjunto, y en qué quedó la aprobación de Meta.
type Template struct {
	Account   string            `json:"account"` // el nombre de la cuenta en el conector (support, alianza…)
	SID       string            `json:"sid"`
	Name      string            `json:"name"`
	Language  string            `json:"language"`
	Types     []string          `json:"types"`
	Body      string            `json:"body"`
	Variables map[string]string `json:"variables"`
	Actions   []Action          `json:"actions,omitempty"`
	// Draft es la ruta de la spec cuando el template es un borrador local que todavía no está en Twilio.
	Draft string `json:"draft,omitempty"`
	// Backend son las filas de la tabla del messaging-service que apuntan a este template: con qué nombre lo pide el
	// backend, para qué país y si está habilitada (wa-templates/.data/backend-map.json, una foto sin tokens).
	Backend []BackendUse `json:"backend,omitempty"`
	// Detail son los types tal como los da Twilio (botón de la lista, opciones, encabezado, la recomendación de
	// seguridad del OTP…): la vista previa estilo WhatsApp los necesita y no vale la pena modelar cada uno.
	Detail map[string]any `json:"detail,omitempty"`
	Media  []string       `json:"media,omitempty"`
	// Status: unsubmitted · received · pending · approved · rejected · paused · disabled.
	Status    string `json:"status"`
	Category  string `json:"category"`
	Rejection string `json:"rejection,omitempty"`
	Created   string `json:"created"`
	Updated   string `json:"updated"`
}

// BackendUse es una fila de la tabla del messaging-service: el nombre que pide el backend y el país.
type BackendUse struct {
	Name    string `json:"name"`
	Country string `json:"country"`
	Enabled bool   `json:"enabled"`
}

// Action es un botón del template (call-to-action, quick-reply).
type Action struct {
	Type  string `json:"type"`
	Title string `json:"title"`
	Value string `json:"value,omitempty"`
}

type cached[T any] struct {
	at   time.Time
	data T
}

// AccountState es una cuenta de Twilio configurada y cómo le fue a la última lectura.
type AccountState struct {
	Name  string `json:"name"`
	Label string `json:"label,omitempty"` // el nombre de la cuenta en Twilio («Grupo Alianza»), si la credencial lo lee
	SID   string `json:"sid"`
	// Phone es el número de WhatsApp de la cuenta: el grupo grande se nombra por él (cada cuenta, su número).
	Phone     string `json:"phone,omitempty"`
	Templates int    `json:"templates"`
	Error     string `json:"error,omitempty"`
	// Groups son los grupos internos declarados en wa-templates/groups.json (onvacation en alianza).
	Groups []string `json:"groups,omitempty"`
	// Snapshot es la fecha de la foto cuando la cuenta se lee de un archivo y no en vivo (ver importSnapshot).
	Snapshot string `json:"snapshot,omitempty"`
}

type templateRead struct {
	templates []Template
	accounts  []AccountState
}

type server struct {
	// specs: los borradores locales (`specs/<cuenta>/<nombre>.json`): se muestran en su grupo aunque no estén en Twilio.
	specs string
	// backendMap: la foto de la tabla del messaging-service (`.data/backend-map.json`).
	backendMap string
	// groupsFile: wa-templates/groups.json, los grupos internos de cada cuenta.
	groupsFile string
	// snapshots: las fotos de cuentas sin credencial (`.data/snapshots/<nombre>.json`), ver importSnapshot.
	snapshots string

	mu        sync.Mutex
	templates cached[templateRead]
}

func main() {
	serve := flag.String("serve", "127.0.0.1:5265", "host:puerto de la API")
	importFile := flag.String("import", "", "importa una foto de los templates de una cuenta (el JSON de ContentAndApprovals) y sale")
	account := flag.String("account", "", "con -import: el nombre del grupo (minúsculas, p. ej. otp)")
	label := flag.String("label", "", "con -import: el nombre para mostrarlo")
	phone := flag.String("phone", "", "con -import: el número de WhatsApp de la cuenta (+57…)")
	flag.Parse()
	root := os.Getenv("MY_TOOLS_ROOT")
	if root == "" {
		root, _ = os.Getwd()
	}
	s := &server{snapshots: filepath.Join(root, "wa-templates", ".data", "snapshots"),
		groupsFile: filepath.Join(root, "wa-templates", "groups.json"),
		backendMap: filepath.Join(root, "wa-templates", ".data", "backend-map.json"),
		specs:      filepath.Join(root, "wa-templates", "specs")}
	if *importFile != "" {
		n, err := importSnapshot(s.snapshots, *importFile, *account, *label, *phone)
		if err != nil {
			log.Fatal("wa-templates: ", err)
		}
		fmt.Printf("foto de %q: %d templates en %s\n", *account, n, filepath.Join(s.snapshots, *account+".json"))
		return
	}
	ln, err := launchagent.Listen("wa-templates", *serve)
	if err != nil {
		log.Fatal(err)
	}
	log.Printf("wa-templates: API en http://%s", *serve)
	log.Fatal(http.Serve(ln, s.routes()))
}

func (s *server) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/templates", s.getTemplates)
	return onlyLocal(mux)
}

// onlyLocal: sólo la atiende quien la llama por localhost (lo mismo que exige News).
func onlyLocal(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		host := r.Host
		if i := strings.LastIndex(host, ":"); i >= 0 {
			host = host[:i]
		}
		if host != "localhost" && host != "127.0.0.1" {
			http.Error(w, "sólo localhost", http.StatusForbidden)
			return
		}
		h.ServeHTTP(w, r)
	})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func fail(w http.ResponseWriter, status int, err error) {
	writeJSON(w, status, map[string]string{"error": err.Error()})
}

// ---- Twilio ----

const templatesTTL = time.Minute

func (s *server) getTemplates(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	c := s.templates
	s.mu.Unlock()
	if r.URL.Query().Get("fresh") == "" && !c.at.IsZero() && time.Since(c.at) < templatesTTL {
		writeJSON(w, 200, map[string]any{"templates": c.data.templates, "accounts": c.data.accounts, "fetched": c.at})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	read, err := s.fetchAll(ctx)
	if err != nil {
		fail(w, 502, err)
		return
	}
	now := time.Now()
	s.mu.Lock()
	s.templates = cached[templateRead]{at: now, data: read}
	s.mu.Unlock()
	writeJSON(w, 200, map[string]any{"templates": read.templates, "accounts": read.accounts, "fetched": now})
}

// fetchAll lee las cuentas en paralelo. Una que falla no tapa a las otras: queda con su error en `accounts`, para que
// «no tiene templates» y «no se pudo leer» no se vean iguales.
func (s *server) fetchAll(ctx context.Context) (templateRead, error) {
	cfg, err := twilio.LoadConfig()
	if err != nil {
		return templateRead{}, err
	}
	names := cfg.Names()
	states := make([]AccountState, len(names))
	lists := make([][]Template, len(names))
	var wg sync.WaitGroup
	for i, name := range names {
		wg.Add(1)
		go func() {
			defer wg.Done()
			states[i].Name = name
			cl, sid, err := cfg.For(name)
			if sid == "" {
				sid = cfg.Named[name].AccountSID // sin credencial, el SID igual se muestra
			}
			states[i].SID = sid
			states[i].Label = cfg.Named[name].Label
			states[i].Phone = cfg.Named[name].Phone
			if err == nil {
				// el nombre visible es un extra: una llave restringida puede leer templates y no la cuenta
				if accts, aerr := cl.Accounts(ctx); aerr == nil && len(accts) > 0 && states[i].Label == "" {
					states[i].Label = accts[0].FriendlyName
				}
				// el número, de los senders si la llave alcanza; si no, el de TWILIO_<NOMBRE>_PHONE
				if senders, serr := cl.Senders(ctx); serr == nil && len(senders) > 0 {
					states[i].Phone = pickSender(senders)
				}
				lists[i], err = fetchTemplates(ctx, cl, name)
			}
			if err != nil {
				states[i].Error = err.Error()
			}
			states[i].Templates = len(lists[i])
		}()
	}
	wg.Wait()
	// Las fotos: cuentas que se leyeron una vez con la sesión de la consola y no tienen credencial acá. Una cuenta en
	// vivo con el mismo nombre gana: la foto es para lo que la API no alcanza.
	live := map[string]bool{}
	for _, n := range names {
		live[n] = true
	}
	for _, snap := range readSnapshots(s.snapshots) {
		if live[snap.state.Name] {
			continue
		}
		states = append(states, snap.state)
		lists = append(lists, snap.templates)
	}
	declared := readGroups(s.groupsFile)
	for i := range states {
		states[i].Groups = declared[states[i].Name]
	}
	var out []Template
	for _, l := range lists {
		out = append(out, l...)
	}
	// Los borradores: una spec cuyo nombre no está en su cuenta de Twilio se muestra como «borrador local» (estado
	// `draft`), para verla y corregirla ANTES de crearla (decisión de Miguel, 2026-12-01).
	inTwilio := map[string]bool{}
	for _, t := range out {
		inTwilio[t.Account+":"+t.Name] = true
	}
	out = append(out, readDrafts(s.specs, inTwilio)...)
	uses := readBackendMap(s.backendMap)
	for i := range out {
		out[i].Backend = uses[out[i].SID]
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	return templateRead{templates: out, accounts: states}, nil
}

func fetchTemplates(ctx context.Context, cl *twilio.Client, account string) ([]Template, error) {
	out := []Template{}
	next := cl.URL(twilio.ContentAPI, "/v1/ContentAndApprovals?PageSize=100")
	for page := 0; next != "" && page < 20; page++ {
		status, body, err := cl.Get(ctx, next)
		if err != nil {
			return nil, err
		}
		if status != 200 {
			return nil, fmt.Errorf("Twilio respondió %d: %s", status, twilio.Why(status, body))
		}
		m, _ := body.(map[string]any)
		for _, it := range list(m["contents"]) {
			t := parseTemplate(obj(it))
			t.Account = account
			out = append(out, t)
		}
		next = str(obj(m["meta"])["next_page_url"])
		if next != "" {
			if u, err := url.Parse(next); err != nil || u.Host != "content.twilio.com" {
				next = ""
			}
		}
	}
	return out, nil
}

func parseTemplate(t map[string]any) Template {
	ap := obj(t["approval_requests"])
	tpl := Template{
		SID: str(t["sid"]), Name: str(t["friendly_name"]), Language: str(t["language"]),
		Status: str(ap["status"]), Category: str(ap["category"]), Rejection: str(ap["rejection_reason"]),
		Created: str(t["date_created"]), Updated: str(t["date_updated"]), Variables: map[string]string{},
	}
	if tpl.Status == "" {
		tpl.Status = "unsubmitted"
	}
	for k, v := range obj(t["variables"]) {
		tpl.Variables[k] = str(v)
	}
	types := obj(t["types"])
	tpl.Detail = types
	for k := range types {
		tpl.Types = append(tpl.Types, k)
	}
	sort.Strings(tpl.Types)
	for _, k := range tpl.Types {
		ty := obj(types[k])
		if tpl.Body == "" {
			tpl.Body = str(ty["body"])
		}
		for _, m := range list(ty["media"]) {
			tpl.Media = append(tpl.Media, str(m))
		}
		for _, a := range list(ty["actions"]) {
			ao := obj(a)
			val := str(ao["url"])
			if val == "" {
				val = str(ao["phone"])
			}
			if val == "" {
				val = str(ao["id"])
			}
			tpl.Actions = append(tpl.Actions, Action{Type: str(ao["type"]), Title: str(ao["title"]), Value: val})
		}
	}
	return tpl
}

// ---- JSON suelto ----

func obj(v any) map[string]any { m, _ := v.(map[string]any); return m }
func list(v any) []any         { l, _ := v.([]any); return l }
func str(v any) string {
	if v == nil {
		return ""
	}
	if s, ok := v.(string); ok {
		return s
	}
	return fmt.Sprint(v)
}

// ---- Las fotos ----

// Una foto es lo que devolvió ContentAndApprovals para una cuenta, guardado con su nombre y su fecha. Existe porque la
// consola de Twilio lee TODAS las cuentas del usuario con su sesión y la API sólo las que tienen credencial: la cuenta
// principal («WhatsApp OTP», 182 templates el 2026-11-30) se bajó con Jarvis desde el endpoint de la consola,
// `https://www.twilio.com/console/channels/api/v2/content/approvals?PageSize=200`, que devuelve el mismo JSON.
// No se actualiza sola: se vuelve a importar.
type snapshotFile struct {
	Name     string           `json:"name"`
	Label    string           `json:"label,omitempty"`
	SID      string           `json:"sid"`
	Phone    string           `json:"phone,omitempty"`
	Taken    string           `json:"taken"`
	Contents []map[string]any `json:"contents"`
}

type snapshot struct {
	state     AccountState
	templates []Template
}

var snapshotName = regexp.MustCompile(`^[a-z][a-z0-9]{0,30}$`)

func importSnapshot(dir, file, name, label, phone string) (int, error) {
	if !snapshotName.MatchString(name) {
		return 0, fmt.Errorf("-account %q: minúsculas y dígitos (p. ej. otp)", name)
	}
	b, err := os.ReadFile(file)
	if err != nil {
		return 0, err
	}
	var in struct {
		Contents []map[string]any `json:"contents"`
		Meta     map[string]any   `json:"meta"`
	}
	if err := json.Unmarshal(b, &in); err != nil {
		return 0, fmt.Errorf("%s no es el JSON de ContentAndApprovals: %w", file, err)
	}
	if in.Contents == nil {
		return 0, fmt.Errorf("%s no trae `contents`", file)
	}
	if next := str(in.Meta["next_page_url"]); next != "" {
		return 0, fmt.Errorf("la foto está incompleta (hay otra página: %s); bajala con un PageSize mayor", next)
	}
	sid := ""
	for _, c := range in.Contents {
		if sid = str(c["account_sid"]); sid != "" {
			break
		}
	}
	out, _ := json.MarshalIndent(snapshotFile{Name: name, Label: label, SID: sid, Phone: phone, Taken: time.Now().Format(time.RFC3339), Contents: in.Contents}, "", "  ")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return 0, err
	}
	return len(in.Contents), os.WriteFile(filepath.Join(dir, name+".json"), out, 0o644)
}

func readSnapshots(dir string) []snapshot {
	files, _ := filepath.Glob(filepath.Join(dir, "*.json"))
	sort.Strings(files)
	var out []snapshot
	for _, f := range files {
		var sf snapshotFile
		b, err := os.ReadFile(f)
		if err == nil {
			err = json.Unmarshal(b, &sf)
		}
		name := strings.TrimSuffix(filepath.Base(f), ".json")
		st := AccountState{Name: name, Label: sf.Label, SID: sf.SID, Phone: sf.Phone, Snapshot: sf.Taken}
		if err != nil {
			st.Error = fmt.Sprintf("la foto %s no se pudo leer: %v", filepath.Base(f), err)
			out = append(out, snapshot{state: st})
			continue
		}
		var list []Template
		for _, c := range sf.Contents {
			t := parseTemplate(c)
			t.Account = name
			list = append(list, t)
		}
		st.Templates = len(list)
		out = append(out, snapshot{state: st, templates: list})
	}
	return out
}

// pickSender: el número de la cuenta, el primero en línea (o el primero que haya), sin el `whatsapp:` del frente.
func pickSender(list []twilio.Sender) string {
	best := list[0]
	for _, sd := range list {
		if strings.EqualFold(sd.Status, "ONLINE") {
			best = sd
			break
		}
	}
	return strings.TrimPrefix(best.ID, "whatsapp:")
}

// readGroups lee los grupos internos declarados por cuenta. Sin archivo, o roto, no hay ninguno: el árbol sigue
// agrupando por los prefijos que se comparten.
func readGroups(file string) map[string][]string {
	var v struct {
		Accounts map[string][]string `json:"accounts"`
	}
	if b, err := os.ReadFile(file); err == nil {
		_ = json.Unmarshal(b, &v)
	}
	return v.Accounts
}

// readBackendMap: por SID, las filas de la tabla del messaging-service que lo usan. Sin la foto, ninguna (no es un error:
// la foto se toma a mano con el perfil de sólo lectura de AWS, ver wa-templates/CLAUDE.md).
func readBackendMap(file string) map[string][]BackendUse {
	var v struct {
		Rows []struct {
			Name, Country, SID string
			Enabled            bool
		} `json:"rows"`
	}
	out := map[string][]BackendUse{}
	if b, err := os.ReadFile(file); err == nil {
		_ = json.Unmarshal(b, &v)
	}
	for _, r := range v.Rows {
		out[r.SID] = append(out[r.SID], BackendUse{Name: r.Name, Country: r.Country, Enabled: r.Enabled})
	}
	return out
}

// readDrafts: las specs de `specs/<cuenta>/*.json` que todavía no existen en esa cuenta de Twilio. Una spec es el cuerpo de
// la Content API (friendly_name, language, variables, types), así que se lee igual que un template de Twilio.
func readDrafts(dir string, inTwilio map[string]bool) []Template {
	files, _ := filepath.Glob(filepath.Join(dir, "*", "*.json"))
	sort.Strings(files)
	var out []Template
	for _, f := range files {
		account := filepath.Base(filepath.Dir(f))
		var spec map[string]any
		b, err := os.ReadFile(f)
		if err != nil || json.Unmarshal(b, &spec) != nil {
			continue
		}
		name := str(spec["friendly_name"])
		if name == "" || inTwilio[account+":"+name] {
			continue
		}
		t := parseTemplate(spec)
		// sin `/`: el SID va en la ruta de la interfaz (`#/template/<sid>`), que corta en la barra
		t.Account, t.SID, t.Status = account, "draft-"+account+"-"+name, "draft"
		t.Draft = filepath.Join("wa-templates", "specs", account, filepath.Base(f))
		out = append(out, t)
	}
	return out
}
