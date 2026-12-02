package twilio

import (
	"context"
	"fmt"
	"net/http"
	"regexp"
	"strings"
)

// Las escrituras de templates (2026-11-30): crear, mandar a Meta y borrar. Las tres son de la Content API y piden una
// credencial con permiso de escritura en ESA cuenta (una API Key Standard, o Restricted con content-templates
// create/delete y el envío a aprobación). `bin/pg twilio create|submit|delete` las corre sólo con `--apply`.
//
// Lo que ya costó, y por eso está acá y no en el que llama:
//   - Un template mandado a Meta NO se puede volver a mandar (ni con otra categoría): rehacerlo es crear otro, con
//     `_v2` en el nombre (wa-templates/CLAUDE.md).
//   - Twilio no deja renombrar: cambiar el nombre es borrar y crear.

// TemplateName es la regla de Twilio para `friendly_name`: minúsculas, números y `_`, hasta 450 (lo dice la consola).
var TemplateName = regexp.MustCompile(`^[a-z0-9_]{1,450}$`)

// Categories son las que acepta el pedido de aprobación de WhatsApp.
var Categories = []string{"AUTHENTICATION", "UTILITY", "MARKETING"}

// CreateTemplate crea un template con `spec` (friendly_name, language, variables, types: el cuerpo de la Content API)
// y devuelve su SID. No lo manda a Meta.
func (c *Client) CreateTemplate(ctx context.Context, spec map[string]any) (string, error) {
	name, _ := spec["friendly_name"].(string)
	if !TemplateName.MatchString(name) {
		return "", fmt.Errorf("friendly_name %q: sólo minúsculas, números y _ (hasta 450)", name)
	}
	if _, ok := spec["types"].(map[string]any); !ok {
		return "", fmt.Errorf("falta `types` (p. ej. {\"whatsapp/authentication\": {…}})")
	}
	status, body, err := c.Send(ctx, http.MethodPost, c.URL(ContentAPI, "/v1/Content"), spec)
	if err != nil {
		return "", err
	}
	if status != 201 && status != 200 {
		return "", fmt.Errorf("Twilio respondió %d: %s", status, Why(status, body))
	}
	m, _ := body.(map[string]any)
	return s(m["sid"]), nil
}

// SubmitTemplate manda el template a aprobación de WhatsApp con su categoría. ⚠ No tiene vuelta: un template mandado no
// se puede volver a mandar.
func (c *Client) SubmitTemplate(ctx context.Context, sid, name, category string) (string, error) {
	category = strings.ToUpper(category)
	ok := false
	for _, k := range Categories {
		ok = ok || k == category
	}
	if !ok {
		return "", fmt.Errorf("categoría %q: es %s", category, strings.Join(Categories, ", "))
	}
	if !strings.HasPrefix(sid, "HX") {
		return "", fmt.Errorf("%q no es un Content SID (HX…)", sid)
	}
	status, body, err := c.Send(ctx, http.MethodPost, c.URL(ContentAPI, "/v1/Content/"+sid+"/ApprovalRequests/whatsapp"),
		map[string]any{"name": name, "category": category})
	if err != nil {
		return "", err
	}
	if status != 201 && status != 200 {
		return "", fmt.Errorf("Twilio respondió %d: %s", status, Why(status, body))
	}
	m, _ := body.(map[string]any)
	return s(m["status"]), nil
}

// DeleteTemplate borra un template. No tiene vuelta.
func (c *Client) DeleteTemplate(ctx context.Context, sid string) error {
	if !strings.HasPrefix(sid, "HX") {
		return fmt.Errorf("%q no es un Content SID (HX…)", sid)
	}
	status, body, err := c.Send(ctx, http.MethodDelete, c.URL(ContentAPI, "/v1/Content/"+sid), nil)
	if err != nil {
		return err
	}
	if status != 204 && status != 200 {
		return fmt.Errorf("Twilio respondió %d: %s", status, Why(status, body))
	}
	return nil
}

// TemplateBySID lee un template por su SID, con el estado de su aprobación: para mostrar qué se va a tocar antes de
// tocarlo. Va directo al SID (no por el listado, que pagina).
func (c *Client) TemplateBySID(ctx context.Context, sid string) (Template, error) {
	if !strings.HasPrefix(sid, "HX") {
		return Template{}, fmt.Errorf("%q no es un Content SID (HX…)", sid)
	}
	status, body, err := c.Get(ctx, c.URL(ContentAPI, "/v1/Content/"+sid))
	if err != nil {
		return Template{}, err
	}
	if status == 404 {
		return Template{}, fmt.Errorf("la cuenta no tiene el template %s (los templates son por cuenta)", sid)
	}
	if status != 200 {
		return Template{}, fmt.Errorf("Twilio respondió %d: %s", status, Why(status, body))
	}
	m, _ := body.(map[string]any)
	t := Template{SID: s(m["sid"]), Name: s(m["friendly_name"]), Language: s(m["language"]), Status: "unsubmitted"}
	if types, ok := m["types"].(map[string]any); ok {
		for k := range types {
			t.Types = append(t.Types, k)
		}
		sortStrings(t.Types)
	}
	if st, ab, err := c.Get(ctx, c.URL(ContentAPI, "/v1/Content/"+sid+"/ApprovalRequests")); err == nil && st == 200 {
		am, _ := ab.(map[string]any)
		wa, _ := am["whatsapp"].(map[string]any)
		if v := s(wa["status"]); v != "" {
			t.Status = v
		}
		t.Category, t.RejectionReason = s(wa["category"]), s(wa["rejection_reason"])
	}
	return t, nil
}
