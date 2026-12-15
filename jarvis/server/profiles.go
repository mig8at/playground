package main

/* VARIOS PERFILES DE CHROME (2026-12-12). La persona tiene varios perfiles abiertos a la vez (el del trabajo, con la
 * cuenta de Google Workspace, y el del Gmail personal) y la extensión Jarvis instalada en varios. Antes el puente
 * aceptaba UNA extensión: la primera que se conectaba ganaba y las demás se cerraban con «ya hay una extensión
 * conectada», así que `start --url https://admin.google.com/…` podía abrir la pestaña en el perfil equivocado (y pedía
 * contraseña).
 *
 * El diseño: UN PUENTE POR PERFIL. Cada extensión se conecta a /api/chrome/bridge diciendo de qué perfil es (la cuenta
 * del perfil, `chrome.identity.getProfileUserInfo`, y un id propio de esa instalación) y le toca su ChromeBridge, con
 * todo su estado: pestañas compartidas y abiertas, las enganchadas, los alias, lo que mira la persona, su conexión de
 * Playwright y las pestañas que ya tiene una sesión. Nada se comparte entre perfiles. Se eligió así, y no un solo
 * puente con las pestañas marcadas por perfil, porque:
 *   - cada perfil ya es, para Chrome, un mundo aparte (sus cookies, sus ventanas, su extensión con su storage): un
 *     puente por perfil copia eso tal cual, y todo lo que ya andaba (alias, dueños, auto-attach, huérfanas) sigue
 *     igual sin tocarlo;
 *   - no depende de que los ids de pestaña sean únicos entre perfiles. En el código de Chrome salen de un contador del
 *     proceso entero (así que no deberían repetirse), pero no se verificó en el Chrome de Miguel y no hace falta: con
 *     un puente por perfil, el mismo número en dos perfiles no se confunde;
 *   - Playwright se conecta por perfil (/api/chrome/cdp?profile=<clave>) y ve UN navegador con sus pestañas: ninguna
 *     sesión puede tocar, ni siquiera ver, una pestaña de otro perfil.
 *
 * Cada SESIÓN de Jarvis queda atada al perfil donde arrancó (live.chrome): `start --profile <cuenta o nombre>` elige
 * uno; sin eso, el ACTIVO, el de la ventana de Chrome que tiene el foco (lo avisa cada extensión con `user.view`); si
 * Chrome no tiene el foco, el que lo tuvo último. Cambiar de ventana después no mueve una sesión ya abierta.
 *
 * Un NOMBRE para el perfil («Trabajo»): la extensión no puede leer el nombre que le puso la persona en Chrome (no hay
 * API), así que se lo pone ella con `bin/jarvis chrome name <perfil> 'Trabajo'` y queda en .data/chrome-profiles.json.
 */

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

// ChromeProfile dice de qué perfil de Chrome es una extensión.
type ChromeProfile struct {
	Key   string `json:"key"`             // con qué se lo identifica: la cuenta (en minúsculas) o, sin cuenta, el id de la instalación
	Email string `json:"email,omitempty"` // la cuenta del perfil (vacía si el perfil no tiene sesión de Google)
	Name  string `json:"name,omitempty"`  // el nombre que le puso la persona (bin/jarvis chrome name) o, sin él, el de Chrome
	Dir   string `json:"dir,omitempty"`   // su carpeta en Chrome («Default», «Profile 6»), si se encontró (installed.go)
}

// Label es cómo se lo nombra en un mensaje: «Trabajo (miguel@local-mart.com)», la cuenta, o la clave.
func (p ChromeProfile) Label() string {
	who := p.Email
	if who == "" {
		who = p.Key
	}
	if who == "" {
		who = "sin identificar (extensión anterior a la 0.2.19)"
	}
	if p.Name != "" && p.Name != who {
		return fmt.Sprintf("«%s» (%s)", p.Name, who)
	}
	return who
}

// fill toma la cuenta de lo que la extensión dijo de sí (`extension.hello`), si no vino en la conexión.
func (p *ChromeProfile) fill(info map[string]any) {
	if p.Email != "" {
		return
	}
	if prof, ok := info["profile"].(map[string]any); ok {
		if e, _ := prof["email"].(string); e != "" {
			p.Email = e
		}
	}
}

// profileKey: la clave de un perfil. La cuenta, si la hay (es estable y legible); si no, el id que la extensión guarda
// en su storage (uno por instalación, o sea por perfil). Una extensión vieja no manda nada: clave vacía.
func profileKey(email, id string) string {
	if e := strings.ToLower(strings.TrimSpace(email)); e != "" {
		return e
	}
	return strings.TrimSpace(id)
}

// ProfileInfo es un perfil en el estado de /api/chrome y en `bin/jarvis chrome`.
type ProfileInfo struct {
	ChromeProfile
	Connected bool     `json:"connected"`
	Jarvis    bool     `json:"jarvis"` // tiene la extensión (un perfil sin conectar: según los archivos de Chrome, installed.go)
	Active    bool     `json:"active"` // el que se usa sin --profile: el de la ventana con el foco
	Version   string   `json:"version,omitempty"`
	View      UserView `json:"view"`
	Attached  int      `json:"attached"` // pestañas con el depurador enganchado (las sesiones de Jarvis y otros clientes)
}

// ChromeHub tiene un puente por perfil.
type ChromeHub struct {
	mu        sync.Mutex
	bridges   map[string]*ChromeBridge
	names     map[string]string // los nombres que puso la persona, por clave
	namesPath string
}

var chromeHub = newChromeHub()

func newChromeHub() *ChromeHub {
	return &ChromeHub{bridges: map[string]*ChromeBridge{}, names: map[string]string{}}
}

// bridge da el puente de esa clave; si no hay, lo crea. Un puente no se borra al desconectarse la extensión: al
// reconectar (un reinicio, una recarga) se sigue con el mismo, con sus pestañas abiertas y cuándo se abrieron.
func (h *ChromeHub) bridge(key string) *ChromeBridge {
	h.mu.Lock()
	defer h.mu.Unlock()
	b := h.bridges[key]
	if b == nil {
		b = newChromeBridge(key)
		b.profile.Name = h.names[key]
		h.bridges[key] = b
	}
	return b
}

// byKey da el puente de esa clave, si existe (nil si no).
func (h *ChromeHub) byKey(key string) *ChromeBridge {
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.bridges[key]
}

// all son todos los puentes, ordenados por clave (conectados o no).
func (h *ChromeHub) all() []*ChromeBridge {
	h.mu.Lock()
	out := make([]*ChromeBridge, 0, len(h.bridges))
	for _, b := range h.bridges {
		out = append(out, b)
	}
	h.mu.Unlock()
	sort.Slice(out, func(i, j int) bool { return out[i].Profile().Key < out[j].Profile().Key })
	return out
}

// connectedBridges son los perfiles con la extensión conectada ahora.
func (h *ChromeHub) connectedBridges() []*ChromeBridge {
	var out []*ChromeBridge
	for _, b := range h.all() {
		if b.connected() {
			out = append(out, b)
		}
	}
	return out
}

func (h *ChromeHub) anyConnected() bool {
	return len(h.connectedBridges()) > 0
}

// active es el perfil por defecto: el de la ventana de Chrome con el foco; si Chrome no lo tiene, el que lo tuvo
// último; si ninguno avisó todavía, uno con alguna ventana y, entre ésos, el que se conectó primero. Sin ninguno conectado, el último que se conoció (o uno
// vacío): quien lo use ve que no está conectado.
func (h *ChromeHub) active() *ChromeBridge {
	conn := h.connectedBridges()
	if len(conn) == 0 {
		var last *ChromeBridge
		var lastAt time.Time
		for _, b := range h.all() {
			if at := b.connectedAtTime(); last == nil || at.After(lastAt) {
				last, lastAt = b, at
			}
		}
		if last == nil {
			return h.bridge("")
		}
		return last
	}
	return pickActive(conn)
}

func (b *ChromeBridge) connectedAtTime() time.Time {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.connectedAt
}

// pickActive elige entre los conectados (ver active).
func pickActive(conn []*ChromeBridge) *ChromeBridge {
	type cand struct {
		b                 *ChromeBridge
		focused, window   bool
		focusedAt, connAt time.Time
	}
	var cs []cand
	for _, b := range conn {
		b.mu.Lock()
		cs = append(cs, cand{b, b.view.Focused, b.view.TabID != 0, b.focusedAt, b.connectedAt})
		b.mu.Unlock()
	}
	sort.SliceStable(cs, func(i, j int) bool {
		a, c := cs[i], cs[j]
		if a.focused != c.focused {
			return a.focused
		}
		if !a.focusedAt.Equal(c.focusedAt) {
			return a.focusedAt.After(c.focusedAt)
		}
		// Un perfil con alguna ventana gana sobre uno cargado sin ventanas (el que abrió Jarvis con --profile,
		// installed.go): la persona no está mirando ése.
		if a.window != c.window {
			return a.window
		}
		return a.connAt.Before(c.connAt)
	})
	return cs[0].b
}

// find elige un perfil por lo que escribió la persona (`--profile`): vacío, el activo; si no, la clave, la cuenta o el
// nombre exactos (sin importar mayúsculas) y, si nada coincide así, una parte de la cuenta o del nombre («local-mart»,
// «trabajo»). Sólo entre los conectados: abrir algo en un perfil sin la extensión no se puede.
func (h *ChromeHub) find(sel string) (*ChromeBridge, error) {
	sel = strings.TrimSpace(sel)
	if sel == "" {
		return h.active(), nil
	}
	conn := h.connectedBridges()
	if len(conn) == 0 {
		return nil, fmt.Errorf("Jarvis no está conectado en ningún perfil de Chrome: no se puede elegir «%s»", sel)
	}
	want := strings.ToLower(sel)
	var exact, partial []*ChromeBridge
	for _, b := range conn {
		p := h.decorate(b.Profile())
		key, email, name := strings.ToLower(p.Key), strings.ToLower(p.Email), strings.ToLower(p.Name)
		switch {
		case want == key || want == email || (name != "" && want == name):
			exact = append(exact, b)
		case strings.Contains(email, want) || strings.Contains(name, want) || strings.Contains(key, want):
			partial = append(partial, b)
		}
	}
	pick := exact
	if len(pick) == 0 {
		pick = partial
	}
	switch len(pick) {
	case 1:
		return pick[0], nil
	case 0:
		return nil, fmt.Errorf("no hay ningún perfil conectado que sea «%s»; están: %s", sel, labels(conn))
	default:
		return nil, fmt.Errorf("«%s» sirve para más de un perfil (%s): escribí la cuenta entera", sel, labels(pick))
	}
}

func labels(bs []*ChromeBridge) string {
	var out []string
	for _, b := range bs {
		out = append(out, b.Profile().Label())
	}
	return strings.Join(out, " · ")
}

// Profile es de qué perfil es este puente.
func (b *ChromeBridge) Profile() ChromeProfile {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.profile
}

// Status es el estado del perfil activo, con la lista de los perfiles: primero los conectados y después los de Chrome
// que no lo están (con Jarvis pero cerrados, o sin Jarvis).
func (h *ChromeHub) Status() ChromeStatus {
	act := h.active()
	st := act.Status()
	st.Connected = h.anyConnected() // hay al menos un perfil conectado (el activo lo está, si hay alguno)
	seen := map[string]bool{}
	for _, b := range h.connectedBridges() {
		b.mu.Lock()
		info := ProfileInfo{ChromeProfile: b.profile, Connected: true, Jarvis: true, Active: b == act, View: b.view, Attached: len(b.attached)}
		if v, ok := b.extInfo["version"].(string); ok {
			info.Version = v
		}
		b.mu.Unlock()
		info.ChromeProfile = h.decorate(info.ChromeProfile)
		seen[strings.ToLower(info.Email)] = true
		st.Profiles = append(st.Profiles, info)
	}
	// Los perfiles de Chrome que no están conectados (cerrados, o sin la extensión): installed.go.
	for _, p := range h.installedNamed() {
		if p.Email != "" && seen[strings.ToLower(p.Email)] {
			continue
		}
		st.Profiles = append(st.Profiles, ProfileInfo{ChromeProfile: ChromeProfile{Key: profileKey(p.Email, ""), Email: p.Email, Name: p.displayName(), Dir: p.Dir}, Jarvis: p.Jarvis})
	}
	return st
}

// ── los nombres que pone la persona ──

// loadNames lee los nombres guardados (path: .data/chrome-profiles.json). Sin archivo, ninguno.
func (h *ChromeHub) loadNames(path string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.namesPath = path
	raw, err := os.ReadFile(path)
	if err != nil {
		return
	}
	var names map[string]string
	if json.Unmarshal(raw, &names) != nil {
		return
	}
	h.names = names
	for key, b := range h.bridges {
		b.mu.Lock()
		b.profile.Name = names[key]
		b.mu.Unlock()
	}
}

// setName le pone (o le saca, con "") un nombre a un perfil y lo guarda.
func (h *ChromeHub) setName(b *ChromeBridge, name string) error {
	return h.setNameKey(b.Profile().Key, name)
}

// setNameKey le pone el nombre a la clave de un perfil (su cuenta), esté conectado o no.
func (h *ChromeHub) setNameKey(key, name string) error {
	name = strings.TrimSpace(name)
	h.mu.Lock()
	if name == "" {
		delete(h.names, key)
	} else {
		h.names[key] = name
	}
	path := h.namesPath
	raw, _ := json.MarshalIndent(h.names, "", "  ")
	b := h.bridges[key]
	h.mu.Unlock()
	if b != nil {
		b.mu.Lock()
		b.profile.Name = name
		b.mu.Unlock()
	}
	if path == "" {
		return nil
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return err
	}
	return os.WriteFile(path, append(raw, '\n'), 0o600)
}

// ── HTTP ──

// serveExtension: cada extensión dice de qué perfil es en la conexión (?email=…&profile=<id>) y va a su puente.
func (h *ChromeHub) serveExtension(w http.ResponseWriter, r *http.Request) {
	if !extensionOriginOK(r.Header.Get("Origin")) {
		http.Error(w, "sólo la extensión del navegador se conecta acá", http.StatusForbidden)
		return
	}
	q := r.URL.Query()
	b := h.bridge(profileKey(q.Get("email"), q.Get("profile")))
	b.mu.Lock()
	if e := strings.TrimSpace(q.Get("email")); e != "" {
		b.profile.Email = e
	}
	b.mu.Unlock()
	b.serveExtension(w, r)
}

// servePlaywright: con ?profile=<clave> (aunque vacía), al puente de esa clave; sin el parámetro, al perfil activo (un
// cliente que no sabe de perfiles, como el motor del harness, trabaja donde está mirando la persona).
func (h *ChromeHub) servePlaywright(w http.ResponseWriter, r *http.Request) {
	if r.Header.Get("Origin") != "" {
		http.Error(w, "este extremo es para Playwright, no para una página", http.StatusForbidden)
		return
	}
	var b *ChromeBridge
	if q := r.URL.Query(); q.Has("profile") {
		if b = h.byKey(q.Get("profile")); b == nil {
			http.Error(w, "no hay ningún perfil de Chrome con la clave "+q.Get("profile"), http.StatusNotFound)
			return
		}
	} else {
		b = h.active()
	}
	b.servePlaywright(w, r)
}

// serveName: POST /api/chrome/name {profile, name} — le pone un nombre a un perfil («Trabajo»); name vacío lo saca.
func (h *ChromeHub) serveName(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, fmt.Errorf("POST"))
		return
	}
	var body struct{ Profile, Name string }
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	// Un perfil conectado, o uno de Chrome con cuenta aunque esté cerrado (installed.go): el nombre se guarda por cuenta.
	key := ""
	if b, err := h.find(body.Profile); err == nil {
		key = b.Profile().Key
	} else if cands, _ := matchInstalled(h.installedNamed(), body.Profile); len(cands) == 1 && cands[0].Email != "" {
		key = profileKey(cands[0].Email, "")
	} else {
		writeErr(w, http.StatusNotFound, err)
		return
	}
	if err := h.setNameKey(key, body.Name); err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	writeJSON(w, http.StatusOK, ChromeProfile{Key: key, Email: key, Name: strings.TrimSpace(body.Name)})
}

// ── la sesión y su perfil ──

// SetProfile dice en qué perfil (su clave) abre la próxima página esta sesión; vacío, el activo.
func (r *Runner) SetProfile(key string) {
	r.mu.Lock()
	r.profile = key
	r.mu.Unlock()
}

// takeProfile devuelve el perfil pedido y lo olvida: vale para UNA apertura. La siguiente, sin --profile, va al activo.
func (r *Runner) takeProfile() string {
	r.mu.Lock()
	defer r.mu.Unlock()
	key := r.profile
	r.profile = ""
	return key
}

// chromeOf es el perfil de la sesión abierta (nil si no hay página).
func (r *Runner) chromeOf() *ChromeBridge {
	if l := r.liveSession(); l != nil {
		return l.chrome
	}
	return nil
}

// viewing: la persona tiene delante esa pestaña de la sesión (en el perfil de la sesión).
func (r *Runner) viewing(chromeTab int) bool {
	cb := r.chromeOf()
	return cb != nil && cb.looking(chromeTab)
}
