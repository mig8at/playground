package gateway

import (
	"context"
	"os"
	"path/filepath"
	"testing"
)

const sample = `locals {
  internal_id_expr = join("", ["$$", "{context.authorizer.internal_id}"])
  user_id_var      = join("", ["$$", "{request.path.user_id}"])
}
inputs = {
  authorizer_request_parameters = {
    "backoffice-authorizer" = {
      "overwrite:header.x-user-id" = "$context.authorizer.principal_id"
    }
  }

  routes = [
    {
      route_key       = "GET /legacy-api/loans/customer/{user_id}/debt-summary"
      method          = "GET"
      authorizer_name = "customer-authorizer"
      request_parameters = {
        "overwrite:header.host"      = "legacy-backend.production.internal.creditop.com"
        "overwrite:path"             = "/api/loans/customer/${local.user_id_var}/debt-summary"
        "overwrite:header.x-user-id" = "$context.authorizer.internal_id"
      }
    },
    {
      route_key       = "GET /legacy-api/backoffice/{proxy+}"
      method          = "GET"
      authorizer_name = "backoffice-authorizer"
      request_parameters = {
        "overwrite:header.host" = "legacy-backend.production.internal.creditop.com"
        "overwrite:path"        = "/api/backoffice/$$${request.path.proxy}"
      }
    },
    {
      route_key       = "POST /legacy-api/onboarding/mobile/send-otp-code"
      method          = "POST"
      authorizer_name = null
      request_parameters = {
        "overwrite:header.host" = "legacy-backend.production.internal.creditop.com"
        "overwrite:path"        = "/api/onboarding/mobile/send-otp-code"
      }
    },
  ]
}`

func TestParseAndResolve(t *testing.T) {
	rs := Parse("customers", sample)
	if len(rs) != 3 {
		t.Fatalf("rutas: %d", len(rs))
	}
	tb := &Table{Routes: rs}
	r, vars := tb.Match("customers", "GET", "/legacy-api/loans/customer/77/debt-summary")
	if r == nil || r.Authorizer != "customer-authorizer" {
		t.Fatalf("no casó: %+v", r)
	}
	path, h := r.Resolve(vars, map[string]string{"internal_id": "5"})
	if path != "/api/loans/customer/77/debt-summary" || h["x-user-id"] != "5" {
		t.Errorf("resolve: %s %v", path, h)
	}
	r, vars = tb.Match("customers", "GET", "/legacy-api/backoffice/merchants/9/flags")
	if r == nil {
		t.Fatal("el comodín no casó")
	}
	path, h = r.Resolve(vars, map[string]string{"principal_id": "3"})
	if path != "/api/backoffice/merchants/9/flags" || h["x-user-id"] != "3" {
		t.Errorf("comodín: %s %v", path, h)
	}
	if r, _ := tb.Match("customers", "POST", "/legacy-api/loans/requests/device/1/disburse"); r != nil {
		t.Errorf("una ruta no publicada casó: %+v", r)
	}
	if r, _ := tb.Match("customers", "POST", "/legacy-api/onboarding/mobile/send-otp-code"); r == nil || r.Authorizer != "" {
		t.Errorf("la pública: %+v", r)
	}
}

// Contra el repo de verdad, si está: las cuatro rutas de la tarea 163 no están publicadas y la de la deuda sí.
func TestRealGateways(t *testing.T) {
	home, _ := os.UserHomeDir()
	dir := filepath.Join(home, "Desktop", "CREDITOP", "main-clones", "infrastructure")
	if _, err := os.Stat(dir); err != nil {
		t.Skip("sin el clon de infrastructure")
	}
	tb, err := Load(context.Background(), dir)
	if err != nil {
		t.Fatal(err)
	}
	if len(tb.Routes) < 50 {
		t.Fatalf("pocas rutas: %d", len(tb.Routes))
	}
	for _, c := range [][2]string{{"POST", "/legacy-api/loans/requests/device/1/disburse"}, {"POST", "/legacy-api/partners/get-device-status"}, {"GET", "/legacy-api/loans/admin/user-requests/1/policy-decision"}} {
		for _, g := range []string{"customers", "backoffice"} {
			if r, _ := tb.Match(g, c[0], c[1]); r != nil {
				t.Errorf("%s %s publicada en %s: %+v", c[0], c[1], g, r)
			}
		}
	}
	if r, _ := tb.Match("customers", "GET", "/legacy-api/loans/customer/1/debt-summary"); r == nil || r.Params["overwrite:path"] == "" {
		t.Errorf("debt-summary: %+v", r)
	}
}
