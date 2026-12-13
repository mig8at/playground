package main

import "testing"

// Los sitios de un proyecto: el comodín toma los subdominios (y el dominio), sin comodín sólo el host exacto.
func TestHostMatches(t *testing.T) {
	cases := []struct {
		pattern, host string
		want          bool
	}{
		{"*.myvtex.com", "creditop.myvtex.com", true},
		{"*.myvtex.com", "autoonb--creditop.myvtex.com", true},
		{"*.myvtex.com", "myvtex.com", true},
		{"*.myvtex.com", "notmyvtex.com", false},
		{"*.groq.com", "groq.com", true},
		{"localhost:5195", "localhost:5195", true},
		{"localhost:5195", "localhost:5196", false},
		{"Admin.Shopify.com", "admin.shopify.com", true},
	}
	for _, c := range cases {
		if got := hostMatches(c.pattern, c.host); got != c.want {
			t.Errorf("hostMatches(%q, %q) = %v", c.pattern, c.host, got)
		}
	}
}

// Los proyectos reales de jarvis/flows: los hosts de antes caen en su proyecto, y uno sin proyecto queda con su host.
func TestProjectForHost(t *testing.T) {
	for host, want := range map[string]string{
		"pruebas--creditop.myvtex.com":     "vtex",
		"partners.shopify.com":             "shopify",
		"creditop-dev-store.myshopify.com": "shopify",
		"localhost:8113":                   "harness",
		"www.youtube.com":                  "",
	} {
		if got := projectForHost(host); got != want {
			t.Errorf("projectForHost(%q) = %q, quería %q", host, got, want)
		}
	}
}
