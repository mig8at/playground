// Package backoffice es el conector del backoffice nuevo de Creditop (frontend-monorepo `apps/backoffice`).
//
// El backoffice no deja pegarle a los servicios desde afuera: su servidor (el BFF) adjunta el token de staff de la
// sesión y reenvía `/api/backoffice/*` a legacy-backend y `/backoffice/merchant-api-service/*` a merchant-api. Este
// conector le habla a ese BFF por HTTP con la cookie de la sesión de Miguel, igual que la pantalla: no hay token
// propio que pedir.
//
// La sesión vive en `connectors/.auth/sessions/backoffice-<ambiente>.json` (fuera de git, permisos 600) y nunca se
// imprime. En local no hay sesión que guardar: el login simulado del backoffice acepta cualquier correo.
package backoffice

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"regexp"
	"sort"
	"strings"
	"time"
)

// Env es un ambiente del backoffice.
type Env struct {
	Name   string `json:"name"`
	Origin string `json:"origin"`
	Note   string `json:"note"`
}

// Targets son los ambientes que tiene el backoffice. dev, qa y staging comparten la base: el backoffice de dev es el
// de los tres.
var Targets = []string{"dev", "prod", "local"}

// Resolve da el ambiente por nombre. El de local sale de BO_LOCAL_URL (por defecto el :5177 de tu Mac).
func Resolve(name string) (Env, error) {
	switch strings.ToLower(name) {
	case "dev", "qa", "staging":
		return Env{"dev", "https://backoffice.dev.creditop.com", "dev, qa y staging comparten esta base; legacy-backend es el despliegue de lab"}, nil
	case "prod":
		return Env{"prod", "https://backoffice.creditop.com", "PRODUCCIÓN"}, nil
	case "local":
		origin := os.Getenv("BO_LOCAL_URL")
		if origin == "" {
			origin = "http://127.0.0.1:5177"
		}
		return Env{"local", strings.TrimRight(origin, "/"), "tu Mac: la base local de Docker"}, nil
	}
	return Env{}, fmt.Errorf("el backoffice no tiene el ambiente %q (hay: %s)", name, strings.Join(Targets, ", "))
}

// LocalEmail es el correo con el que se entra al backoffice local (cualquiera sirve: no hay Cognito).
func LocalEmail() string {
	if e := os.Getenv("BO_LOCAL_EMAIL"); e != "" {
		return e
	}
	return "bo-local@creditop.com"
}

// NotConnected es «no hay sesión, o venció»: se arregla conectándose de nuevo, no es un error del pedido.
type NotConnected struct{ Msg string }

func (e *NotConnected) Error() string { return e.Msg }

// Client le habla al BFF de un ambiente.
type Client struct {
	Env    Env
	cookie string
	http   *http.Client
}

// New arma el cliente con la sesión guardada; en local entra solo en el primer pedido.
func New(env Env) (*Client, error) {
	c := &Client{Env: env, http: &http.Client{
		Timeout:       60 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}}
	if env.Name == "local" {
		return c, nil
	}
	s, err := ReadSession(env.Name)
	if err != nil {
		return nil, err
	}
	if s == nil {
		return nil, &NotConnected{fmt.Sprintf("no hay sesión del backoffice en %s: corré «bin/bo connect --env %s»", env.Name, env.Name)}
	}
	c.cookie = s.header()
	return c, nil
}

// LocalLogin entra al backoffice local por su login simulado y devuelve el header Cookie de la sesión.
func LocalLogin(origin string) (string, error) {
	body, _ := json.Marshal(map[string]any{"email": LocalEmail(), "password": "local", "remember": true})
	req, _ := http.NewRequest("POST", origin+"/staff-auth/login", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	hc := &http.Client{Timeout: 20 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	res, err := hc.Do(req)
	if err != nil {
		return "", &NotConnected{fmt.Sprintf("el backoffice local no contesta en %s: levantalo (bo/CLAUDE.md §«Local»)", origin)}
	}
	defer res.Body.Close()
	var parts []string
	for _, ck := range res.Cookies() {
		if ck.Value != "" {
			parts = append(parts, ck.Name+"="+ck.Value)
		}
	}
	if res.StatusCode >= 400 || len(parts) == 0 {
		return "", &NotConnected{fmt.Sprintf("el backoffice local no dio sesión (%d): ¿tiene BACKOFFICE_LOCAL_LOGIN=1?", res.StatusCode)}
	}
	return strings.Join(parts, "; "), nil
}

// Reply es la respuesta de un pedido.
type Reply struct {
	Status int
	Body   any
	Text   string
	Ms     int64
}

// OK es un 2xx.
func (r *Reply) OK() bool { return r.Status >= 200 && r.Status < 300 }

// Call hace un pedido al BFF. Una redirección al login o un 401 es NotConnected.
func (c *Client) Call(method, path string, body any) (*Reply, error) {
	if c.cookie == "" && c.Env.Name == "local" {
		ck, err := LocalLogin(c.Env.Origin)
		if err != nil {
			return nil, err
		}
		c.cookie = ck
	}
	var rd io.Reader
	if body != nil {
		raw, err := json.Marshal(body)
		if err != nil {
			return nil, err
		}
		rd = bytes.NewReader(raw)
	}
	req, err := http.NewRequest(method, c.Env.Origin+path, rd)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Cookie", c.cookie)
	req.Header.Set("Accept", "application/json")
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	t0 := time.Now()
	res, err := c.http.Do(req)
	if err != nil {
		return nil, fmt.Errorf("%s %s: %v", method, path, err)
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(res.Body)
	if res.StatusCode == 401 || (res.StatusCode >= 300 && res.StatusCode < 400 && strings.Contains(res.Header.Get("Location"), "/login")) {
		return nil, &NotConnected{fmt.Sprintf("la sesión del backoffice en %s venció: corré «bin/bo connect --env %s»", c.Env.Name, c.Env.Name)}
	}
	r := &Reply{Status: res.StatusCode, Ms: time.Since(t0).Milliseconds()}
	if len(raw) > 2000 {
		r.Text = string(raw[:2000])
	} else {
		r.Text = string(raw)
	}
	_ = json.Unmarshal(raw, &r.Body)
	return r, nil
}

// DataOf es el `data` del sobre `{success, data}` de legacy-backend, o el cuerpo tal cual (merchant-api no usa sobre).
func DataOf(r *Reply) any {
	if m, ok := r.Body.(map[string]any); ok {
		if d, ok := m["data"]; ok {
			return d
		}
	}
	return r.Body
}

var spaces = regexp.MustCompile(`\s+`)

// ErrorOf es el mensaje de error del servidor en una línea, con los errores de validación si vinieron.
func ErrorOf(r *Reply) string {
	msg := r.Text
	if m, ok := r.Body.(map[string]any); ok {
		if s, ok := m["message"].(string); ok && s != "" {
			msg = s
		} else if s, ok := m["error"].(string); ok && s != "" {
			msg = s
		}
		if errs, ok := m["errors"].(map[string]any); ok {
			keys := make([]string, 0, len(errs))
			for k := range errs {
				keys = append(keys, k)
			}
			sort.Strings(keys)
			for _, k := range keys {
				msg += fmt.Sprintf(" · %s: %v", k, errs[k])
			}
		}
	}
	msg = spaces.ReplaceAllString(msg, " ")
	if len(msg) > 600 {
		msg = msg[:600]
	}
	return msg
}

// Must hace el pedido y devuelve `data`, o un error con el estado y el mensaje del servidor.
func (c *Client) Must(method, path string, body any) (any, error) {
	r, err := c.Call(method, path, body)
	if err != nil {
		return nil, err
	}
	if !r.OK() {
		return nil, fmt.Errorf("%s %s → %d %s", method, path, r.Status, ErrorOf(r))
	}
	return DataOf(r), nil
}

// CheckWrite dice si se puede escribir en el ambiente. Producción, sólo con --yes-prod puesto a mano por Miguel
// (Claude no escribe en producción). dev es la base del equipo: pide I_KNOW_THIS_TOUCHES_SHARED_DEV exportada a mano
// en la shell (F-53), nunca en un archivo.
func CheckWrite(env Env, yesProd bool) error {
	switch env.Name {
	case "prod":
		if !yesProd {
			return errors.New("escribe en PRODUCCIÓN: agregá --yes-prod si es lo que querés (sólo Miguel, a mano)")
		}
	case "dev":
		if os.Getenv("I_KNOW_THIS_TOUCHES_SHARED_DEV") == "" {
			return errors.New("escribe en la base COMPARTIDA de dev, qa y staging: exportá I_KNOW_THIS_TOUCHES_SHARED_DEV=1 a mano en la shell (F-53), o probalo antes en local (--env local) o con --dry")
		}
	}
	return nil
}
