package knowledge

import (
	"strings"
	"testing"
)

const phpBefore = `<?php
namespace App\Services;

use App\Models\User;

class DisableUserService
{
    /**
     * Apaga al usuario: status = 0.
     */
    public function disable(User $user): void
    {
        $user->status = 0;
        $user->save();
    }

    public function notify(User $user): void
    {
        $this->mailer->send('user-disabled', $user->email);
    }
}
`

func TestSymbolsPHP(t *testing.T) {
	ss, ok := Symbols("app/DisableUserService.php", phpBefore)
	if !ok {
		t.Fatal("no lo partió")
	}
	var names []string
	for _, s := range ss {
		names = append(names, s.Name)
	}
	want := "(inicio) DisableUserService DisableUserService::disable DisableUserService::notify"
	if got := strings.Join(names, " "); got != want {
		t.Fatalf("símbolos: %q, quería %q", got, want)
	}
}

func TestAffects(t *testing.T) {
	generic := map[string]bool{"usuario": true, "para": true}
	cases := []struct {
		name, after, prose string
		affected           bool
	}{
		{"otro método", strings.Replace(phpBefore, "'user-disabled'", "'user-disabled-v2'", 1),
			"`DisableUserService::disable` pone `status` en 0.", false},
		{"el método que nombra", strings.Replace(phpBefore, "$user->status = 0;", "$user->status = 2;", 1),
			"`DisableUserService::disable` pone `status` en 0.", true},
		// medido: en estos repos el docblock dice qué hace el código, y cambiarlo fue una «contradice» real
		{"sólo el docblock del método que nombra", strings.Replace(phpBefore, "Apaga al usuario", "Borra al usuario", 1),
			"`disable` apaga al usuario.", true},
		{"sólo formato", strings.Replace(phpBefore, "        $user->save();", "\t\t$user->save();  ", 1),
			"`DisableUserService::notify` manda el correo.", false},
		{"nombra sólo la clase: un cambio en cualquier método la toca", strings.Replace(phpBefore, "'user-disabled'", "'user-disabled-v2'", 1),
			"`DisableUserService` apaga al usuario.", true},
		{"la sección no nombra nada del archivo", strings.Replace(phpBefore, "'user-disabled'", "'x-user'", 1),
			"La baja apaga al usuario.", true},
		{"lo nombra en castellano, sin comillas", strings.Replace(phpBefore, "'user-disabled'", "'mailer-v2'", 1),
			"`disable` lo apaga y el mailer avisa.", true},
		{"una palabra de todos los días no cuenta", strings.Replace(phpBefore, "'user-disabled'", "'para-usuario'", 1),
			"`disable` lo apaga; para el usuario no hay aviso.", false},
	}
	for _, c := range cases {
		v := Affects("app/DisableUserService.php", phpBefore, c.after, c.prose, generic)
		if v.Affected != c.affected {
			t.Errorf("%s: affected=%v (%s), quería %v", c.name, v.Affected, v.Why, c.affected)
		}
	}
}

func TestAffectsUnparsedFile(t *testing.T) {
	// una tabla de rutas no tiene declaraciones: se cruza igual por líneas y nombres
	before := "Route::post('mobile/send-otp-code', [OtpController::class, 'send']);\nRoute::get('abaco/check-requirement', [AbacoController::class, 'check']);\n"
	after := strings.Replace(before, "[OtpController::class, 'send']", "[OtpController::class, 'send'])->middleware('otp.limit'", 1)
	if v := Affects("routes/api.php", before, after, "El endpoint `abaco/check-requirement` lo atiende `AbacoController`.", nil); v.Affected {
		t.Errorf("la ruta de Ábaco no cambió: %s", v.Why)
	}
	if v := Affects("routes/api.php", before, after, "`mobile/send-otp-code` manda el código.", nil); !v.Affected {
		t.Errorf("cambió la ruta del OTP: %s", v.Why)
	}
}

func TestSectionsDrift(t *testing.T) {
	sources := map[string]DriftSource{
		"lb:app/S.php":    {Repo: "lb", Path: "app/S.php", Ref: "main", Blob: "old", Exists: true},
		"lb:app/Gone.php": {Repo: "lb", Path: "app/Gone.php", Exists: false},
	}
	after := strings.Replace(phpBefore, "'user-disabled'", "'user-disabled-v2'", 1)
	read := func(_, obj string) (string, bool) {
		if obj == "old" {
			return phpBefore, true
		}
		return after, true
	}
	got := SectionsDrift(Library{}, sources, map[string]DriftSection{
		"t#a": {Prose: "`DisableUserService::disable` pone `status` en 0.", Files: []string{"lb:app/S.php"}},
		"t#b": {Prose: "`DisableUserService::disable` pone `status` en 0.", Files: []string{"lb:app/S.php", "lb:app/Gone.php"}},
	}, read)
	if got["t#a"].Affected {
		t.Errorf("t#a: %s", got["t#a"].Why)
	}
	if !got["t#b"].Affected { // una fuente borrada siempre toca
		t.Errorf("t#b: %s", got["t#b"].Why)
	}
}
