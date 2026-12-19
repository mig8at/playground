package main

// Lo que se le pide a la API de Mimic: subir una imagen, dictar, leer y borrar lo dictado de una página, y la
// especificación. Las rutas son las de mimic-service (internal/handlers/api.go).

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// page es una página de Mimic: de qué proveedor y ruta se dicta, con qué parámetro (el ancla) y dónde se abre.
type page struct {
	Name     string // store | lender
	Provider string
	Route    string
	Anchor   string // el parámetro de la ruta que la identifica
	What     string // el ancla, en palabras
}

var pages = map[string]page{
	"store":  {Name: "store", Provider: "ecommerce", Route: "store", Anchor: "hash", What: "el hash de la sucursal"},
	"lender": {Name: "lender", Provider: "redirect-lender", Route: "lender", Anchor: "lender", What: "el id de la entidad en Creditop"},
}

type client struct {
	base string
	http *http.Client
}

func newClient(base string) *client {
	return &client{base: strings.TrimRight(base, "/"), http: &http.Client{Timeout: 30 * time.Second}}
}

// apiError es lo que contestó Mimic cuando no le gustó el pedido: su «error» tal cual, que nombra el campo.
type apiError struct {
	Status int
	Msg    string
}

func (e *apiError) Error() string { return fmt.Sprintf("Mimic contestó %d: %s", e.Status, e.Msg) }

func (c *client) do(method, path, contentType string, body []byte) ([]byte, error) {
	req, err := http.NewRequest(method, c.base+path, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	res, err := c.http.Do(req)
	if err != nil {
		hint := ""
		if strings.Contains(c.base, "mimic.creditop.com") {
			hint = " (¿la VPN?)"
		}
		return nil, fmt.Errorf("no se llegó a %s%s: %w", c.base, hint, err)
	}
	defer res.Body.Close()
	out, _ := io.ReadAll(io.LimitReader(res.Body, 32<<20))
	if res.StatusCode/100 != 2 {
		var e struct {
			Error string `json:"error"`
		}
		if json.Unmarshal(out, &e) == nil && e.Error != "" {
			return nil, &apiError{Status: res.StatusCode, Msg: e.Error}
		}
		return nil, &apiError{Status: res.StatusCode, Msg: strings.TrimSpace(string(out))}
	}
	return out, nil
}

type uploaded struct {
	ID     string `json:"id"`
	Path   string `json:"path"`
	Size   int    `json:"size"`
	Width  int    `json:"width"`
	Height int    `json:"height"`
}

// upload sube una imagen ya del tamaño de su campo y devuelve su ruta (/api/images/…).
func (c *client) upload(data []byte, format string) (uploaded, error) {
	typ := "image/png"
	if format == "jpg" {
		typ = "image/jpeg"
	}
	out, err := c.do("POST", "/api/images", typ, data)
	if err != nil {
		return uploaded{}, err
	}
	var u uploaded
	if err := json.Unmarshal(out, &u); err != nil || u.Path == "" {
		return uploaded{}, fmt.Errorf("Mimic no devolvió la ruta de la imagen: %s", out)
	}
	return u, nil
}

// dictate dicta el cuerpo de una página. ttl vacío: el de Mimic para una página (una semana); como mucho 30 días.
func (c *client) dictate(p page, anchor string, body map[string]any, ttl string) error {
	env := map[string]any{
		"request":  map[string]any{"params": map[string]string{p.Anchor: anchor}},
		"response": map[string]any{"status": 200, "body": body},
	}
	if ttl != "" {
		env["ttl"] = ttl
	}
	raw, _ := json.Marshal(env)
	_, err := c.do("POST", fmt.Sprintf("/api/providers/%s/routes/%s/dictations", p.Provider, p.Route), "application/json", raw)
	return err
}

// dictated devuelve lo dictado a una página (nil si no hay: sale el default) y cuándo vence.
func (c *client) dictated(p page, anchor string) (map[string]any, string, error) {
	q := url.Values{"provider": {p.Provider}, "document": {anchor}}
	out, err := c.do("GET", "/api/dictations?"+q.Encode(), "", nil)
	if err != nil {
		return nil, "", err
	}
	var list []struct {
		Route     string `json:"route"`
		ExpiresAt string `json:"expires_at"`
		Response  struct {
			Body string `json:"body"`
		} `json:"response"`
	}
	if err := json.Unmarshal(out, &list); err != nil {
		return nil, "", fmt.Errorf("no entiendo la lista de dictados: %w", err)
	}
	for _, d := range list {
		if d.Route != p.Route {
			continue
		}
		var body map[string]any
		if err := json.Unmarshal([]byte(d.Response.Body), &body); err != nil {
			return nil, "", fmt.Errorf("lo dictado no es un objeto JSON: %w", err)
		}
		until := ""
		if d.ExpiresAt != "" {
			until = "vence " + d.ExpiresAt
		}
		return body, until, nil
	}
	return nil, "", nil
}

// routeURL es la URL con que se dicta a una página, con su ancla: la misma para borrar y para alargar.
func routeURL(p page, anchor string) string {
	return fmt.Sprintf("/api/providers/%s/routes/%s/dictations?%s", p.Provider, p.Route, url.Values{"document": {anchor}}.Encode())
}

// remove borra lo dictado a una página: vuelve al default.
// status pide cómo está lo dictado a una página (GET de su ruta): sin dictado, {"dictated": false}.
func (c *client) status(p page, anchor string) (map[string]any, error) {
	q := url.Values{"document": {anchor}}
	out, err := c.do("GET", "/api/providers/"+p.Provider+"/routes/"+p.Route+"/dictations?"+q.Encode(), "", nil)
	var ae *apiError
	if errors.As(err, &ae) && ae.Status == 404 {
		return map[string]any{"dictated": false}, nil
	}
	if err != nil {
		return nil, err
	}
	var st map[string]any
	if err := json.Unmarshal(out, &st); err != nil {
		return nil, fmt.Errorf("no entiendo el estado: %w", err)
	}
	return st, nil
}

func (c *client) remove(p page, anchor string) error {
	_, err := c.do("DELETE", routeURL(p, anchor), "", nil)
	return err
}

// extended es lo que contesta Mimic al alargar: cuándo vence ahora y si el ttl pasaba el tope.
type extended struct {
	ExpiresAt string `json:"expires_at"`
	Capped    bool   `json:"capped"`
}

// extend alarga lo dictado a una página: vence a ttl desde ahora, como mucho a los 30 días.
func (c *client) extend(p page, anchor, ttl string) (extended, error) {
	raw, _ := json.Marshal(map[string]string{"ttl": ttl})
	out, err := c.do("PATCH", routeURL(p, anchor), "application/json", raw)
	var e extended
	if err == nil {
		err = json.Unmarshal(out, &e)
	}
	return e, err
}

// spec devuelve, de la especificación, el ejemplo del cuerpo y el esquema de sus campos.
func (c *client) spec(p page) (example any, fields map[string]any, err error) {
	out, err := c.do("GET", "/api/openapi.json", "", nil)
	if err != nil {
		return nil, nil, err
	}
	var doc struct {
		Paths map[string]map[string]struct {
			RequestBody struct {
				Content map[string]struct {
					Example map[string]any `json:"example"`
					Schema  map[string]any `json:"schema"`
				} `json:"content"`
			} `json:"requestBody"`
		} `json:"paths"`
	}
	if err := json.Unmarshal(out, &doc); err != nil {
		return nil, nil, fmt.Errorf("la especificación no se lee: %w", err)
	}
	op, ok := doc.Paths[fmt.Sprintf("/api/providers/%s/routes/%s/dictations", p.Provider, p.Route)]["post"]
	if !ok {
		return nil, nil, errors.New("la especificación no tiene el dictado de esa página (¿un Mimic viejo?)")
	}
	content := op.RequestBody.Content["application/json"]
	if res, ok := content.Example["response"].(map[string]any); ok {
		example = res["body"]
	}
	fields = dig(content.Schema, "properties", "response", "properties", "body")
	if fields == nil {
		return nil, nil, errors.New("la especificación de esa página no trae sus campos (¿un Mimic sin publicar el cambio?)")
	}
	return example, fields, nil
}

func dig(m map[string]any, keys ...string) map[string]any {
	for _, k := range keys {
		next, ok := m[k].(map[string]any)
		if !ok {
			return nil
		}
		m = next
	}
	return m
}
