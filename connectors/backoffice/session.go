package backoffice

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"time"

	"creditop/my-tools/connectors/env"
)

// La sesión se guarda en `connectors/.auth/sessions/backoffice-<ambiente>.json`, el único lugar de estado privado de
// los conectores (directorio 700, archivo 600). Lleva las cookies httpOnly de la sesión del BFF (`bo_session`,
// `_session`, `merchant_context`…) que `connect` toma del Chrome de Miguel. Nunca se imprime su contenido.

// Cookie es una cookie guardada, con los nombres de campo del formato compartido de las sesiones.
type Cookie struct {
	Name     string  `json:"name"`
	Value    string  `json:"value"`
	Domain   string  `json:"domain,omitempty"`
	Path     string  `json:"path,omitempty"`
	Expires  float64 `json:"expires,omitempty"`
	HTTPOnly bool    `json:"httpOnly"`
	Secure   bool    `json:"secure"`
}

// Session es una sesión guardada.
type Session struct {
	Version   int      `json:"version"`
	Kind      string   `json:"kind"`
	Target    string   `json:"target"`
	Origin    string   `json:"origin"`
	CreatedAt string   `json:"createdAt"`
	ExpiresAt string   `json:"expiresAt,omitempty"`
	Cookies   []Cookie `json:"cookies"`
}

func (s *Session) header() string {
	parts := make([]string, 0, len(s.Cookies))
	for _, c := range s.Cookies {
		parts = append(parts, c.Name+"="+c.Value)
	}
	return strings.Join(parts, "; ")
}

// Expired dice si la sesión ya venció según lo que dijo la cookie al guardarse (no mira el servidor).
func (s *Session) Expired() bool {
	if s.ExpiresAt == "" {
		return false
	}
	t, err := time.Parse(time.RFC3339, s.ExpiresAt)
	return err == nil && time.Now().After(t)
}

// SessionPath es la ruta del archivo de sesión de un ambiente.
func SessionPath(target string) (string, error) {
	e, err := Resolve(target)
	if err != nil {
		return "", err
	}
	dir, err := env.Dir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, ".auth", "sessions", "backoffice-"+e.Name+".json"), nil
}

// ReadSession lee la sesión guardada; nil si no hay.
func ReadSession(target string) (*Session, error) {
	path, err := SessionPath(target)
	if err != nil {
		return nil, err
	}
	raw, err := os.ReadFile(path)
	if os.IsNotExist(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var s Session
	if err := json.Unmarshal(raw, &s); err != nil || s.Kind != "backoffice" || len(s.Cookies) == 0 {
		return nil, errors.New("la sesión guardada del backoffice está dañada: corré connect de nuevo")
	}
	return &s, nil
}

// CookiesFromHeader arma las cookies a partir de un header `Cookie` (`a=1; b=2`).
func CookiesFromHeader(header string) []Cookie {
	var out []Cookie
	for _, part := range strings.Split(header, ";") {
		name, value, ok := strings.Cut(strings.TrimSpace(part), "=")
		if ok && name != "" && value != "" {
			out = append(out, Cookie{Name: name, Value: value, Path: "/", HTTPOnly: true, Secure: true})
		}
	}
	return out
}

// WriteSession guarda la sesión de un ambiente (escritura atómica, 600).
func WriteSession(target string, cookies []Cookie, expires time.Time) (string, error) {
	e, err := Resolve(target)
	if err != nil {
		return "", err
	}
	if e.Name == "local" {
		return "", errors.New("en local no se guarda sesión: el backoffice local entra solo")
	}
	if len(cookies) == 0 {
		return "", errors.New("no hay cookies que guardar")
	}
	path, err := SessionPath(e.Name)
	if err != nil {
		return "", err
	}
	s := Session{Version: 1, Kind: "backoffice", Target: e.Name, Origin: e.Origin, CreatedAt: time.Now().UTC().Format(time.RFC3339), Cookies: cookies}
	if !expires.IsZero() {
		s.ExpiresAt = expires.UTC().Format(time.RFC3339)
	}
	raw, err := json.MarshalIndent(s, "", "  ")
	if err != nil {
		return "", err
	}
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return "", err
	}
	_ = os.Chmod(dir, 0o700)
	tmp, err := os.CreateTemp(dir, ".backoffice-session-*.tmp")
	if err != nil {
		return "", err
	}
	defer os.Remove(tmp.Name())
	if _, err := tmp.Write(raw); err != nil {
		tmp.Close()
		return "", err
	}
	if err := tmp.Close(); err != nil {
		return "", err
	}
	if err := os.Chmod(tmp.Name(), 0o600); err != nil {
		return "", err
	}
	return path, os.Rename(tmp.Name(), path)
}

// RemoveSession borra la sesión de un ambiente; dice si había.
func RemoveSession(target string) (bool, error) {
	path, err := SessionPath(target)
	if err != nil {
		return false, err
	}
	err = os.Remove(path)
	if os.IsNotExist(err) {
		return false, nil
	}
	return err == nil, err
}
