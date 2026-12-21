package arena

import (
	"strings"
	"testing"
)

func TestBuildEnvFakesCredentialsButKeepsEmptyOnes(t *testing.T) {
	base := map[string]string{
		"APP_KEY": "base64:abc", "EXPERIAN_PASSWORD": "real-one", "CREDITO365_WEBHOOK_SECRET": "", "DATABASE_URL": "mysql://x",
		"DB_HOST": "prod.example", "SOME_FLAG": "on",
	}
	env := BuildEnv(base, "local", "pw", map[string]string{"CREDITO365_WEBHOOK_SECRET": "y"})
	if env["EXPERIAN_PASSWORD"] != "ariete-fake" {
		t.Errorf("una credencial llena tiene que ser de mentira: %q", env["EXPERIAN_PASSWORD"])
	}
	if env["APP_KEY"] != "base64:abc" || env["SOME_FLAG"] != "on" {
		t.Error("lo que no es credencial queda igual")
	}
	if _, ok := env["DATABASE_URL"]; ok {
		t.Error("DATABASE_URL le ganaría a DB_HOST")
	}
	if env["DB_HOST"] != DBIP || env["DB_DATABASE"] != Database || env["DB_USERNAME"] != DBUser {
		t.Error("la base tiene que ser la copia")
	}
	if env["CREDITO365_WEBHOOK_SECRET"] != "y" {
		t.Error("--set gana al final")
	}
	if env["TWILIO_ACCOUNT_SID"] == "" || env["TWILIO_AUTH_TOKEN"] == "" {
		t.Error("Twilio de mentira, para que el intento llegue al sumidero")
	}
	empty := BuildEnv(map[string]string{"CREDITO365_WEBHOOK_TOKEN": "  "}, "local", "pw", nil)
	if strings.TrimSpace(empty["CREDITO365_WEBHOOK_TOKEN"]) != "" {
		t.Error("una credencial vacía queda vacía: hay código que decide por eso")
	}
}
