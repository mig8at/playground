package main

/* LOS PERFILES DE CHROME CON JARVIS INSTALADO (2026-12-13). profiles.go conoce sólo los perfiles cuya extensión está
 * CONECTADA, y Chrome apaga las extensiones de un perfil sin ventanas: el perfil del Gmail de Miguel, cerrado, no
 * existía para Jarvis aunque tuviera la extensión. Pedido de Miguel: «que el servidor sea capaz de ver qué cuentas
 * tienen instalado Jarvis» y poder usar cualquiera.
 *
 * Lo que se lee, sin red y sin la extensión (los archivos de Chrome en la Mac, sólo lectura):
 *   - `Local State`, `profile.info_cache`: cada perfil (su carpeta: «Default», «Profile 6»), el nombre que le puso la
 *     persona y su cuenta de Google;
 *   - `<perfil>/Secure Preferences` (y `Preferences`), `extensions.settings`: si está la extensión cargada desde una
 *     carpeta `…/jarvis/extension` y no está desactivada.
 *
 * Con eso:
 *   - `bin/jarvis chrome` lista TODOS los perfiles: conectados, con Jarvis pero cerrados, y sin Jarvis;
 *   - un perfil sin nombre propio en Jarvis (`chrome name`) toma el que tiene en Chrome: `--profile miguel` anda solo;
 *   - `--profile <perfil cerrado>` lo ABRE: `open -na "Google Chrome" --args --profile-directory=<carpeta>
 *     --no-startup-window` carga el perfil sin abrir ninguna ventana (medido el 2026-12-13 en el Chrome de Miguel: la
 *     extensión se conectó en menos de 1 s y no apareció ninguna ventana), y se espera a que su extensión se conecte.
 *     La primera pestaña de una sesión en un perfil sin ventanas abre una ventana propia sin el foco (la extensión,
 *     desde la 0.2.20: antes, «No current window»).
 *
 * La carpeta de Chrome se cambia con JARVIS_CHROME_DIR (las pruebas usan una de mentira).
 */

import (
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

// InstalledProfile es un perfil de Chrome según sus propios archivos.
type InstalledProfile struct {
	Dir    string `json:"dir"`             // la carpeta del perfil dentro de la de Chrome («Default», «Profile 6»)
	Name   string `json:"name"`            // el nombre que le puso la persona en Chrome
	Email  string `json:"email,omitempty"` // la cuenta de Google del perfil (vacía sin sesión)
	Jarvis bool   `json:"jarvis"`          // tiene la extensión Jarvis cargada y prendida
	Alias  string `json:"alias,omitempty"` // el nombre que le puso la persona en Jarvis (chrome name), por su cuenta
}

func chromeDataDir() string {
	if d := os.Getenv("JARVIS_CHROME_DIR"); d != "" {
		return d
	}
	home, _ := os.UserHomeDir()
	return filepath.Join(home, "Library", "Application Support", "Google", "Chrome")
}

// readInstalledProfiles lee los perfiles de la carpeta de Chrome. Sin `Local State` (otra máquina, Chrome sin
// instalar) devuelve el error: quien lo usa sigue sólo con los conectados.
func readInstalledProfiles(dataDir string) ([]InstalledProfile, error) {
	raw, err := os.ReadFile(filepath.Join(dataDir, "Local State"))
	if err != nil {
		return nil, err
	}
	var ls struct {
		Profile struct {
			InfoCache map[string]struct {
				Name     string `json:"name"`
				UserName string `json:"user_name"`
			} `json:"info_cache"`
		} `json:"profile"`
	}
	if err := json.Unmarshal(raw, &ls); err != nil {
		return nil, fmt.Errorf("Local State de Chrome: %w", err)
	}
	var out []InstalledProfile
	for dir, info := range ls.Profile.InfoCache {
		out = append(out, InstalledProfile{Dir: dir, Name: info.Name, Email: strings.TrimSpace(info.UserName),
			Jarvis: hasJarvis(filepath.Join(dataDir, dir))})
	}
	// «Default» primero y después por número de carpeta, como los ordena Chrome.
	sort.Slice(out, func(i, j int) bool {
		if (out[i].Dir == "Default") != (out[j].Dir == "Default") {
			return out[i].Dir == "Default"
		}
		return out[i].Dir < out[j].Dir
	})
	return out, nil
}

// hasJarvis: el perfil tiene una extensión cargada desde una carpeta `…/jarvis/extension` y prendida. Chrome guarda
// las descomprimidas en `Secure Preferences` (las versiones viejas, en `Preferences`).
func hasJarvis(profileDir string) bool {
	for _, f := range []string{"Secure Preferences", "Preferences"} {
		raw, err := os.ReadFile(filepath.Join(profileDir, f))
		if err != nil {
			continue
		}
		var p struct {
			Extensions struct {
				Settings map[string]struct {
					Path           string `json:"path"`
					State          *int   `json:"state"`
					DisableReasons any    `json:"disable_reasons"`
				} `json:"settings"`
			} `json:"extensions"`
		}
		if json.Unmarshal(raw, &p) != nil {
			continue
		}
		for _, e := range p.Extensions.Settings {
			// Desde el 2026-12-17 vive en extensions/jarvis; jarvis/extension queda como enlace para la ya instalada.
			path := filepath.ToSlash(filepath.Clean(e.Path))
			if !strings.HasSuffix(path, "/jarvis/extension") && !strings.HasSuffix(path, "/extensions/jarvis") {
				continue
			}
			if e.State != nil && *e.State == 0 { // Chrome viejo: 0 es «desactivada»
				continue
			}
			if disabled(e.DisableReasons) {
				continue
			}
			return true
		}
	}
	return false
}

// disabled: `disable_reasons` es un número (0 = ninguno) o una lista (vacía = ninguno), según la versión de Chrome.
func disabled(v any) bool {
	switch r := v.(type) {
	case float64:
		return r != 0
	case []any:
		return len(r) > 0
	}
	return false
}

// installedCache: los archivos de Chrome se releen a lo sumo cada 10 s (bin/jarvis chrome y cada --profile los miran).
var installedCache struct {
	mu   sync.Mutex
	at   time.Time
	list []InstalledProfile
}

func (h *ChromeHub) installed() []InstalledProfile {
	installedCache.mu.Lock()
	defer installedCache.mu.Unlock()
	if time.Since(installedCache.at) < 10*time.Second {
		return installedCache.list
	}
	list, _ := readInstalledProfiles(chromeDataDir())
	installedCache.list, installedCache.at = list, time.Now()
	return list
}

// installedNamed son los perfiles de Chrome con el alias que les puso la persona en Jarvis (`chrome name`, guardado
// por cuenta): así `--profile personal` encuentra el perfil aunque esté cerrado.
func (h *ChromeHub) installedNamed() []InstalledProfile {
	list := append([]InstalledProfile(nil), h.installed()...)
	h.mu.Lock()
	defer h.mu.Unlock()
	for i := range list {
		if list[i].Email != "" {
			list[i].Alias = h.names[profileKey(list[i].Email, "")]
		}
	}
	return list
}

// forgetInstalled hace que la próxima lectura vaya a los archivos (las pruebas cambian la carpeta).
func forgetInstalled() {
	installedCache.mu.Lock()
	installedCache.at = time.Time{}
	installedCache.mu.Unlock()
}

// installedFor es el perfil de Chrome de una cuenta (nil si ninguno la tiene).
func (h *ChromeHub) installedFor(email string) *InstalledProfile {
	email = strings.ToLower(strings.TrimSpace(email))
	if email == "" {
		return nil
	}
	for _, p := range h.installedNamed() {
		if strings.ToLower(p.Email) == email {
			p := p
			return &p
		}
	}
	return nil
}

// decorate completa un perfil conectado con lo que dice Chrome: su carpeta y, si la persona no le puso un nombre en
// Jarvis, el nombre que tiene en Chrome.
func (h *ChromeHub) decorate(p ChromeProfile) ChromeProfile {
	if ins := h.installedFor(p.Email); ins != nil {
		p.Dir = ins.Dir
		if p.Name == "" {
			p.Name = ins.Name
		}
	}
	return p
}

// matchInstalled elige, entre los perfiles de Chrome, el que nombró la persona: la carpeta, la cuenta o el nombre
// exactos y, si nada coincide así, una parte de la cuenta o del nombre.
func matchInstalled(list []InstalledProfile, sel string) ([]InstalledProfile, bool) {
	want := strings.ToLower(strings.TrimSpace(sel))
	var exact, partial []InstalledProfile
	for _, p := range list {
		dir, email, name, alias := strings.ToLower(p.Dir), strings.ToLower(p.Email), strings.ToLower(p.Name), strings.ToLower(p.Alias)
		switch {
		case want == dir || want == email || (name != "" && want == name) || (alias != "" && want == alias):
			exact = append(exact, p)
		case strings.Contains(email, want) || strings.Contains(name, want) || (alias != "" && strings.Contains(alias, want)):
			partial = append(partial, p)
		}
	}
	if len(exact) > 0 {
		return exact, true
	}
	return partial, false
}

// launchChromeProfile carga un perfil de Chrome SIN abrir ninguna ventana. Una variable para que las pruebas no abran
// Chrome.
var launchChromeProfile = func(dir string) error {
	out, err := exec.Command("open", "-na", "Google Chrome", "--args", "--profile-directory="+dir, "--no-startup-window").CombinedOutput()
	if err != nil {
		return fmt.Errorf("abrir el perfil %s de Chrome: %v %s", dir, err, strings.TrimSpace(string(out)))
	}
	return nil
}

// profileWait: cuánto se espera a que se conecte la extensión de un perfil recién abierto.
var profileWait = 20 * time.Second

// ensure es find, pero un perfil de Chrome con Jarvis que está CERRADO se abre (sin ventana) y se espera a que su
// extensión se conecte. Lo usan las que abren una sesión (start, open); poner un nombre sigue con find.
//
// Un nombre EXACTO de Chrome gana sobre una parte de una cuenta: con «creditop.com» (miguel@creditop.com) conectado y
// «miguel» (el Gmail) cerrado, `--profile miguel` es el Gmail, aunque «miguel» esté adentro de la otra cuenta.
func (h *ChromeHub) ensure(sel string) (*ChromeBridge, error) {
	if strings.TrimSpace(sel) == "" {
		return h.find(sel)
	}
	if cands, exact := matchInstalled(h.installedNamed(), sel); exact && len(cands) == 1 && cands[0].Jarvis {
		if b := h.connectedFor(cands[0]); b != nil {
			return b, nil
		}
		return h.openProfile(cands[0])
	}
	b, err := h.find(sel)
	if err == nil {
		return b, nil
	}
	cands, _ := matchInstalled(h.installedNamed(), sel)
	var withJarvis, without []InstalledProfile
	for _, p := range cands {
		if p.Jarvis {
			withJarvis = append(withJarvis, p)
		} else {
			without = append(without, p)
		}
	}
	switch {
	case len(withJarvis) > 1:
		var names []string
		for _, p := range withJarvis {
			names = append(names, installedLabel(p))
		}
		return nil, fmt.Errorf("«%s» sirve para más de un perfil de Chrome (%s): escribí la cuenta entera", sel, strings.Join(names, " · "))
	case len(withJarvis) == 0 && len(without) > 0:
		return nil, fmt.Errorf("el perfil %s de Chrome no tiene Jarvis: cargalo en chrome://extensions de ese perfil (jarvis/extension, «Cargar descomprimida»)", installedLabel(without[0]))
	case len(withJarvis) == 0:
		return nil, err
	}
	return h.openProfile(withJarvis[0])
}

// connectedFor es el puente conectado de ese perfil de Chrome (por su cuenta), o nil.
func (h *ChromeHub) connectedFor(p InstalledProfile) *ChromeBridge {
	if p.Email == "" {
		return nil
	}
	for _, c := range h.connectedBridges() {
		if strings.EqualFold(c.Profile().Email, p.Email) {
			return c
		}
	}
	return nil
}

// openProfile carga el perfil sin ventana y espera a que su extensión se conecte. Un perfil sin cuenta de Google no se
// puede reconocer por su cuenta: es el que se conecta sin cuenta después de abrirlo.
func (h *ChromeHub) openProfile(p InstalledProfile) (*ChromeBridge, error) {
	t0 := time.Now()
	if err := launchChromeProfile(p.Dir); err != nil {
		return nil, err
	}
	for deadline := t0.Add(profileWait); time.Now().Before(deadline); time.Sleep(200 * time.Millisecond) {
		if c := h.connectedFor(p); c != nil {
			return c, nil
		}
		if p.Email == "" {
			for _, c := range h.connectedBridges() {
				if c.Profile().Email == "" && c.connectedAtTime().After(t0) {
					return c, nil
				}
			}
		}
	}
	return nil, fmt.Errorf("abrí el perfil %s de Chrome pero Jarvis no se conectó en %s: ¿la extensión está prendida ahí? (chrome://extensions)", installedLabel(p), profileWait)
}

func installedLabel(p InstalledProfile) string {
	who := p.Email
	if who == "" {
		who = "sin cuenta de Google"
	}
	if n := p.displayName(); n != "" {
		return fmt.Sprintf("«%s» (%s)", n, who)
	}
	return who
}

// displayName: el alias de Jarvis si lo tiene; si no, el nombre de Chrome.
func (p InstalledProfile) displayName() string {
	if p.Alias != "" {
		return p.Alias
	}
	return p.Name
}
