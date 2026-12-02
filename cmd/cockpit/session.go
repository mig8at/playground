package main

// LA SESIÓN DEL PLAYGROUND, cuidada mientras Cockpit está abierto (Miguel, 2026-11-18: un aviso que, al tocarlo, lleve
// directo al login; con Cockpit cerrado no se está trabajando y lo agendado queda en pausa).
//
// EL TIEMPO LO PONE EL PLAYGROUND (desde el 2026-12-01, commit d90c6cf del repo compartido): el token del CLI dura un
// día desde la última vez que se pasó por Google (claim `auth`), igual que la cookie del navegador, y renovarlo no
// estira ese día: `playground login` con la cookie todavía viva devuelve un token con el MISMO vencimiento. El
// 2026-12-02 eso costó tres logins inútiles entre las 14:02 y las 14:15 (todos «vence 3:01 p. m.»). Por eso Cockpit no
// avisa antes de tiempo un token que no se puede estirar (exp - auth >= 24 h): avisa cuando venció, y entonces un login
// sí vuelve a Google y da otro día. Un token que todavía se puede estirar (uno sin `auth`, o pedido por menos horas)
// conserva el aviso de una hora antes.
//
//   - `session check` (lo corre Cockpit cada 10 min): si ya venció, o si faltan menos de 60 min y renovar lo estira, un
//     aviso de macOS —a lo sumo uno por hora— que al tocarlo abre `cockpit://session/login`.
//   - `session login` (lo que abre ese enlace): `playground login`, el de siempre, en el navegador. Un clic en Google.
//
// Con Cockpit cerrado nadie avisa: lo agendado que necesita la sesión falla con «sin sesión».

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"creditop/my-tools/lib/notice"
)

const (
	warnBefore = 60 * time.Minute
	// sessionDay: el tope del playground (TOPE_HORAS en tools/home/consola.js, `SESION_HORAS` lo cambia allá).
	sessionDay   = 24 * time.Hour
	noticeEvery  = time.Hour
	sessionLogin = "cockpit://session/login"
)

func session(args []string) int {
	if len(args) == 0 {
		args = []string{"status"}
	}
	switch args[0] {
	case "status":
		if len(args) > 1 && args[1] == "--json" {
			return sessionJSON()
		}
		exp, email, renewable, err := sessionExpiry()
		if err != nil {
			fmt.Println("playground:", err)
			return 1
		}
		if left := time.Until(exp); left > 0 {
			note := ""
			if !renewable {
				note = "; renovarla antes no la estira"
			}
			fmt.Printf("playground: sesión de %s, vence a las %s (en %s%s)\n", email, exp.Format("15:04"), left.Round(time.Minute), note)
			return 0
		}
		fmt.Printf("playground: la sesión de %s venció a las %s\n", email, exp.Format("15:04"))
		return 1
	case "check":
		return sessionCheck(len(args) > 1 && args[1] == "--force")
	case "fake":
		if len(args) < 2 || (args[1] != "expired" && args[1] != "soon" && args[1] != "off") {
			fmt.Fprintln(os.Stderr, "uso: bin/cockpit session fake expired|soon|off")
			return 2
		}
		if args[1] == "off" {
			_ = os.Remove(sessionFakePath())
			fmt.Println("la carcasa vuelve a ver la sesión real")
			return 0
		}
		_ = os.MkdirAll(filepath.Dir(sessionFakePath()), 0o700)
		_ = os.WriteFile(sessionFakePath(), []byte(args[1]), 0o600)
		fmt.Printf("la carcasa ve la sesión como %q (sólo la carcasa; `fake off` para volver)\n", args[1])
		return 0
	case "login":
		cmd := exec.Command("playground", "login")
		cmd.Stdout, cmd.Stderr = os.Stdout, os.Stderr
		if err := cmd.Run(); err != nil {
			fmt.Fprintln(os.Stderr, "playground login:", err)
			return 1
		}
		return 0
	}
	fmt.Fprintln(os.Stderr, "uso: bin/cockpit session [status [--json] | check [--force] | login | fake expired|soon|off]")
	return 2
}

// sessionJSON: el estado para la carcasa de Cockpit (el modal y la píldora, shell/index.html): `ok` · `soon` (vence en
// menos de warnBefore) · `expired` · `none` (no hay sesión o no se puede leer). Sale 0 siempre: es una respuesta.
func sessionJSON() int {
	out := map[string]any{"state": "ok", "warnMinutes": int(warnBefore.Minutes())}
	exp, email, renewable, err := sessionExpiry()
	// Para probar el modal y la franja sin esperar a que venza: `bin/cockpit session fake expired|soon|off`.
	if fake := sessionFake(); fake != "" && err == nil {
		exp = map[string]time.Time{"expired": time.Now().Add(-10 * time.Minute), "soon": time.Now().Add(42 * time.Minute)}[fake]
		out["fake"] = fake
	}
	switch left := time.Until(exp); {
	case err != nil:
		out["state"], out["detail"] = "none", err.Error()
	case left <= 0:
		out["state"] = "expired"
	case left <= warnBefore && (renewable || out["fake"] == "soon"):
		out["state"] = "soon"
	}
	if err == nil {
		out["expiresAt"], out["email"], out["renewable"] = exp.Format(time.RFC3339), email, renewable
		out["minutesLeft"] = int(time.Until(exp).Minutes())
	}
	raw, _ := json.Marshal(out)
	fmt.Println(string(raw))
	return 0
}

func sessionFakePath() string {
	home, _ := os.UserHomeDir()
	return filepath.Join(home, ".config", "creditop-cockpit", "session-fake")
}

// sessionFake: el estado simulado para probar la carcasa (expired · soon), si hay uno. Sólo cambia lo que ve Cockpit:
// la sesión real y lo que la usa siguen igual.
func sessionFake() string {
	raw, err := os.ReadFile(sessionFakePath())
	if err != nil {
		return ""
	}
	if v := strings.TrimSpace(string(raw)); v == "expired" || v == "soon" {
		return v
	}
	return ""
}

// sessionExpiry lee el vencimiento del token guardado (el `exp` del JWT, sin verificar la firma: sólo para saber cuándo)
// y si renovarlo antes lo estiraría: no, cuando ya vence al día de `auth` (el tope del playground).
func sessionExpiry() (time.Time, string, bool, error) {
	home, _ := os.UserHomeDir()
	raw, err := os.ReadFile(filepath.Join(home, ".config", "creditop-playground", "token.json"))
	if err != nil {
		return time.Time{}, "", false, errors.New("sin sesión (`playground login`)")
	}
	var saved struct {
		Token string `json:"token"`
	}
	if json.Unmarshal(raw, &saved) != nil {
		return time.Time{}, "", false, errors.New("el archivo de la sesión no se puede leer")
	}
	parts := strings.Split(saved.Token, ".")
	if len(parts) != 3 {
		return time.Time{}, "", false, errors.New("la sesión guardada no es un token")
	}
	body, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return time.Time{}, "", false, err
	}
	var claims struct {
		Exp   int64  `json:"exp"`
		Auth  int64  `json:"auth"`
		Email string `json:"email"`
	}
	if json.Unmarshal(body, &claims) != nil || claims.Exp == 0 {
		return time.Time{}, "", false, errors.New("la sesión no dice cuándo vence")
	}
	renewable := claims.Auth == 0 || time.Duration(claims.Exp-claims.Auth)*time.Second < sessionDay
	return time.Unix(claims.Exp, 0), claims.Email, renewable, nil
}

// sessionCheck: avisa si la sesión vence en menos de una hora o ya venció. Con force avisa igual (para probarlo).
func sessionCheck(force bool) int {
	stamp := time.Now().Format("15:04:05")
	exp, _, renewable, err := sessionExpiry()
	left := time.Until(exp)
	if err == nil && left > warnBefore && !force {
		fmt.Printf("%s vigente hasta las %s\n", stamp, exp.Format("15:04"))
		return 0
	}
	// Faltando menos de una hora pero sin poder estirarse: renovar ahora daría el mismo vencimiento. Se avisa al vencer.
	if err == nil && left > 0 && !renewable && !force {
		fmt.Printf("%s vigente hasta las %s (renovarla antes no la estira: se avisa al vencer)\n", stamp, exp.Format("15:04"))
		return 0
	}
	title, body := "Tu sesión del playground venció", "Tocá para entrar de nuevo. Sin ella, lo agendado (la daily, Sentinel, Knowledge) queda en pausa."
	if err == nil && left > 0 {
		title, body = "Tu sesión del playground vence a las "+exp.Format("15:04"), "Tocá para entrar de nuevo y que lo agendado siga andando."
	}
	home, _ := os.UserHomeDir()
	mark := filepath.Join(home, ".config", "creditop-cockpit", "session-notice")
	if fi, statErr := os.Stat(mark); statErr == nil && time.Since(fi.ModTime()) < noticeEvery && !force {
		fmt.Printf("%s %s (ya se avisó hace menos de una hora)\n", stamp, strings.ToLower(title[:1])+title[1:])
		return 1
	}
	via, sendErr := notice.Send(notice.Notice{App: "cockpit", Title: title, Body: body, URL: sessionLogin, Group: "playground-session", Replace: true, Important: true})
	if sendErr != nil {
		fmt.Printf("%s no se pudo avisar: %v\n", stamp, sendErr)
		return 1
	}
	_ = os.MkdirAll(filepath.Dir(mark), 0o700)
	_ = os.WriteFile(mark, nil, 0o600)
	fmt.Printf("%s avisado (%s): %s\n", stamp, via, title)
	return 1
}
