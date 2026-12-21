package check

import (
	"strings"
	"testing"
)

// Un grupo que no existe no puede dar «todo bien» con 0 filas: Select falla y dice cuáles hay.
func TestSelectRejectsAnUnknownGroup(t *testing.T) {
	if _, err := Select([]string{"background", "canon"}); err == nil || !strings.Contains(err.Error(), "canon") ||
		!strings.Contains(err.Error(), "background") {
		t.Fatalf("quería un error que nombre «canon» y los grupos que hay; dio %v", err)
	}
	ps, err := Select([]string{" background ", ""})
	if err != nil || len(ps) == 0 {
		t.Fatalf("background existe: %v, %d sondas", err, len(ps))
	}
	for _, p := range ps {
		if p.Group != "background" {
			t.Errorf("se coló el grupo %s", p.Group)
		}
	}
	if all, err := Select(nil); err != nil || len(all) == 0 {
		t.Fatalf("sin grupos van las habituales: %v", err)
	}
}

// El arreglo de AWS nombra el perfil: `aws sso login` pelado usa [default], que no tiene sesión SSO, y falla.
func TestAWSReasonNamesTheProfile(t *testing.T) {
	reason, fix := awsReason("dev", "Error when retrieving token from sso: Token has expired and refresh failed", nil)
	if fix != "aws sso login --profile dev" || !strings.Contains(reason, fix) {
		t.Fatalf("vencida: reason=%q fix=%q", reason, fix)
	}
	if _, fix := awsReason("prod", "The config profile (prod) could not be found", nil); fix != "aws sso login --profile prod" {
		t.Fatalf("sin credenciales: fix=%q", fix)
	}
	if reason, fix := awsReason("dev", "Could not connect to the endpoint URL", nil); fix != "" || reason == "" {
		t.Fatalf("otro error no inventa arreglo: reason=%q fix=%q", reason, fix)
	}
}

// El binario viejo es el mismo aviso en cada servicio: en el arranque va en un renglón, y lo que además falla conserva
// su motivo.
func TestBriefJoinsTheOldBinaries(t *testing.T) {
	const old = "binario viejo: es del 21/12 11:58 y 1 archivo de su código es más nuevo"
	got := Brief([]Check{
		{Group: "background", Name: "correo", State: Warn, Detail: "corre (pid 1) · " + old + " → `make correo-install`", Fix: "make correo-install", stale: old, onlyStale: true},
		{Group: "background", Name: "pulso", State: Fail, Detail: "no corre (último código 1) · " + old + " → `make pulse-install`", Fix: "make pulse-install", stale: old},
	})
	for _, want := range []string{"correo · pulso → `make correo-install pulse-install`", "✗ pulso: no corre (último código 1)\n"} {
		if !strings.Contains(got+"\n", want) {
			t.Errorf("falta %q en:\n%s", want, got)
		}
	}
	if strings.Contains(got, "pid 1") || strings.Contains(got, "11:58") {
		t.Errorf("el detalle de cada binario sobra en el arranque:\n%s", got)
	}
}
