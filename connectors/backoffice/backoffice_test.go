package backoffice

import (
	"testing"
	"time"
)

// La guarda de escritura: prod sólo con --yes-prod; dev, sólo con I_KNOW_THIS_TOUCHES_SHARED_DEV; local, siempre.
func TestCheckWrite(t *testing.T) {
	dev, _ := Resolve("dev")
	prod, _ := Resolve("prod")
	local, _ := Resolve("local")
	t.Setenv("I_KNOW_THIS_TOUCHES_SHARED_DEV", "")
	if CheckWrite(dev, false) == nil {
		t.Error("dev sin I_KNOW_THIS_TOUCHES_SHARED_DEV debería negarse")
	}
	if CheckWrite(prod, false) == nil {
		t.Error("prod sin --yes-prod debería negarse")
	}
	if CheckWrite(local, false) != nil {
		t.Error("local debería dejar escribir")
	}
	t.Setenv("I_KNOW_THIS_TOUCHES_SHARED_DEV", "1")
	if CheckWrite(dev, false) != nil {
		t.Error("dev con I_KNOW_THIS_TOUCHES_SHARED_DEV debería dejar escribir")
	}
	if CheckWrite(prod, false) == nil {
		t.Error("prod no se abre con la variable de dev")
	}
}

// qa y staging son el backoffice de dev: comparten la base.
func TestResolveAliases(t *testing.T) {
	for _, n := range []string{"qa", "staging", "DEV"} {
		if e, err := Resolve(n); err != nil || e.Name != "dev" {
			t.Errorf("%s → %v %v, quería dev", n, e.Name, err)
		}
	}
	if _, err := Resolve("lab"); err == nil {
		t.Error("lab no es un ambiente del backoffice")
	}
}

func TestCookiesFromHeaderAndExpiry(t *testing.T) {
	c := CookiesFromHeader("bo_session=abc; _session=x=y;  ; vacía=")
	if len(c) != 2 || c[0].Name != "bo_session" || c[1].Value != "x=y" {
		t.Fatalf("cookies mal leídas: %+v", c)
	}
	s := Session{Cookies: c, ExpiresAt: time.Now().Add(-time.Hour).UTC().Format(time.RFC3339)}
	if !s.Expired() || s.header() != "bo_session=abc; _session=x=y" {
		t.Errorf("vencimiento o header mal: %v %q", s.Expired(), s.header())
	}
	if _, err := WriteSession("local", c, time.Time{}); err == nil {
		t.Error("en local no se guarda sesión")
	}
}
