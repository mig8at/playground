package twilio

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// Las tres escrituras van con su método, su ruta y su cuerpo: un POST a la ruta equivocada en la Content API crea otra
// cosa, y un DELETE al SID equivocado no tiene vuelta.
func TestWritesHitTheRightEndpoint(t *testing.T) {
	type call struct{ method, path, body string }
	var calls []call
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		calls = append(calls, call{r.Method, r.URL.Path, string(b)})
		switch {
		case r.Method == http.MethodPost && r.URL.Path == "/v1/Content":
			w.WriteHeader(201)
			w.Write([]byte(`{"sid":"HXnew"}`))
		case r.Method == http.MethodPost && strings.HasSuffix(r.URL.Path, "/ApprovalRequests/whatsapp"):
			w.WriteHeader(201)
			w.Write([]byte(`{"status":"received"}`))
		case r.Method == http.MethodDelete:
			w.WriteHeader(204)
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()
	c := newClient(basic("SK1", "sec"))
	c.override = map[string]string{ContentAPI: srv.URL}
	ctx := context.Background()

	sid, err := c.CreateTemplate(ctx, map[string]any{"friendly_name": "onvacation_otp", "language": "es_MX",
		"types": map[string]any{"whatsapp/authentication": map[string]any{"add_security_recommendation": true}}})
	if err != nil || sid != "HXnew" {
		t.Fatalf("create: %s %v", sid, err)
	}
	if st, err := c.SubmitTemplate(ctx, "HXnew", "onvacation_otp", "authentication"); err != nil || st != "received" {
		t.Fatalf("submit: %s %v", st, err)
	}
	if err := c.DeleteTemplate(ctx, "HXnew"); err != nil {
		t.Fatalf("delete: %v", err)
	}
	if len(calls) != 3 || calls[0].path != "/v1/Content" || calls[1].path != "/v1/Content/HXnew/ApprovalRequests/whatsapp" ||
		calls[2].method != http.MethodDelete || calls[2].path != "/v1/Content/HXnew" {
		t.Fatalf("pedidos: %+v", calls)
	}
	var sub map[string]string
	json.Unmarshal([]byte(calls[1].body), &sub)
	if sub["name"] != "onvacation_otp" || sub["category"] != "AUTHENTICATION" {
		t.Errorf("el pedido de aprobación lleva el nombre y la categoría en mayúsculas; dio %s", calls[1].body)
	}
}

// Lo que se puede rechazar sin preguntarle a Twilio, se rechaza antes de salir: un nombre que la consola no acepta, una
// categoría que no existe, un SID que no es de template.
func TestWritesRefuseBeforeTheNetwork(t *testing.T) {
	c := newClient(basic("SK1", "sec"))
	c.override = map[string]string{ContentAPI: "http://127.0.0.1:1"} // si sale a la red, falla con otro error
	ctx := context.Background()
	if _, err := c.CreateTemplate(ctx, map[string]any{"friendly_name": "Onvacation OTP", "types": map[string]any{}}); err == nil || !strings.Contains(err.Error(), "minúsculas") {
		t.Errorf("nombre inválido: %v", err)
	}
	if _, err := c.SubmitTemplate(ctx, "HX1", "x", "PROMO"); err == nil || !strings.Contains(err.Error(), "categoría") {
		t.Errorf("categoría inválida: %v", err)
	}
	if err := c.DeleteTemplate(ctx, "MG123"); err == nil || !strings.Contains(err.Error(), "Content SID") {
		t.Errorf("SID que no es de template: %v", err)
	}
	if _, _, err := c.Send(ctx, http.MethodPost, "https://evil.example/v1/Content", map[string]any{}); err == nil || !strings.Contains(err.Error(), "sólo se le pide a hosts de Twilio") {
		t.Errorf("una escritura fuera de Twilio tiene que frenarse antes de salir: %v", err)
	}
}
