package replica

import (
	"encoding/json"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

// La consulta de settings nunca deja pasar un valor sin el filtro, y el filtro se arma con las tres reglas.
func TestSettingsQueryFiltersInTheSource(t *testing.T) {
	q := settingsQuery(SettingsRule{Table: "settings", AllowKeys: []string{"smmlv_by_year"}, SafeValue: `^(true|false)$`, DenyKeys: "secret|pass$", DenyValues: "@"}, []string{"id", "key", "value", "updated_at"})
	for _, want := range []string{"`key` IN ('smmlv_by_year')", "NOT REGEXP 'secret|pass$'", "NOT REGEXP '@'", "'" + hidden + "'", "`updated_at`"} {
		if !strings.Contains(q, want) {
			t.Errorf("falta %q en %s", want, q)
		}
	}
	if strings.Contains(q, ", `value`,") || strings.HasSuffix(strings.Fields(q)[1], "`value`") {
		t.Errorf("el valor sale sin filtro: %s", q)
	}
}

// Las reglas del manifiesto de verdad: lo que se midió en prod el 2026-12-20 (por nombre) no sale.
func TestManifestKeepsSecretsOut(t *testing.T) {
	m, err := Paths{Root: ".."}.LoadManifest()
	if err != nil {
		t.Fatal(err)
	}
	deny := regexp.MustCompile(m.Settings.DenyKeys)
	safe := regexp.MustCompile(m.Settings.SafeValue)
	for _, k := range []string{"crosscore_password", "crosscore_client_secret", "evidente_id_usuario_entidad", "jumio_client_id", "qa_otp_bypass_phones", "document_ids_creditop", "to_contact_emails", "netco_signed_copy_mail_redirect", "experian_open_customer_info_credentials", "jumio_callback_url"} {
		if !deny.MatchString(k) {
			t.Errorf("%s no está en deny_keys", k)
		}
	}
	for _, k := range m.Settings.AllowKeys {
		if deny.MatchString(k) {
			t.Errorf("%s está en allow_keys y en deny_keys: no saldría", k)
		}
	}
	if safe.MatchString("12345678901") {
		t.Error("un número largo (una cédula, un teléfono) pasa como interruptor")
	}
	for _, t2 := range m.Full {
		if regexp.MustCompile(`credential|token|oauth|password|^users$|^settings$`).MatchString(t2) {
			t.Errorf("%s va llena", t2)
		}
	}
}

func TestLiteral(t *testing.T) {
	cases := []struct {
		v    any
		typ  string
		want string
	}{
		{nil, "int", "NULL"},
		{json.Number("12"), "int", "12"},
		{"2024-06-18T10:14:48Z", "timestamp", "'2024-06-18 10:14:48'"},
		{"2024-06-18T00:00:00", "date", "'2024-06-18'"},
		{"O'Hara\\x", "varchar", `'O\'Hara\\x'`},
		{map[string]any{"a": 1}, "json", `'{"a":1}'`},
		{true, "tinyint", "1"},
	}
	for _, c := range cases {
		if got := Literal(c.v, c.typ); got != c.want {
			t.Errorf("Literal(%v, %s) = %s, quería %s", c.v, c.typ, got, c.want)
		}
	}
}

func TestSetKey(t *testing.T) {
	raw := []byte("A=1\n# DB_DATABASE=viejo\nDB_DATABASE=creditop\nB=2")
	out, ok := SetKey(raw, "DB_DATABASE", "creditop_prod")
	if !ok || string(out) != "A=1\n# DB_DATABASE=viejo\nDB_DATABASE=creditop_prod\nB=2" {
		t.Errorf("SetKey: %q %v", out, ok)
	}
	_ = filepath.Join
}
