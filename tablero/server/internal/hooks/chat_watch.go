package hooks

// ── chat-watch ──────────────────────────────────────────────────────────────────────────────────────────────────────
//
// Stop · si ESTA sesión sigue una conversación del chat (`bin/chat watch`) y nadie está esperando su próximo mensaje
// (`bin/chat next` de fondo), no la deja terminar el turno sin rearmarlo. Es la red de seguridad de las suscripciones
// (chat/server/watches.go; Miguel, 2026-12-17: «a Claude se le olvida volver a preguntar»): `next` termina con cada
// mensaje, y si Claude no lo vuelve a lanzar queda sordo sin saberlo.
//
// ⚠ No puede demorar ni trabar: sin el servidor del chat, o si tarda más de 800 ms, deja pasar; y frena una sola vez por
// turno (`stop_hook_active`).

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

type chatWatch struct {
	Convs   []string `json:"convs"`
	All     bool     `json:"all"`
	Waiting bool     `json:"waiting"`
}

// chatWatchOf: la suscripción de la sesión, o nil si no tiene (o el chat no contesta).
func chatWatchOf(session string) *chatWatch {
	base := strings.TrimRight(os.Getenv("CHAT_API"), "/")
	if base == "" {
		base = "http://127.0.0.1:5185"
	}
	client := &http.Client{Timeout: 800 * time.Millisecond}
	res, err := client.Get(base + "/api/watches/" + url.PathEscape(session))
	if err != nil {
		return nil
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil
	}
	var w chatWatch
	if json.NewDecoder(res.Body).Decode(&w) != nil {
		return nil
	}
	return &w
}

// ChatWatch es el hook de Stop.
func ChatWatch(env Env) int {
	payload, ok := readPayload(env.Stdin)
	if !ok {
		return 0
	}
	if active, _ := payload["stop_hook_active"].(bool); active {
		return 0
	}
	session := str(payload, "session_id")
	if session == "" {
		return 0
	}
	w := chatWatchOf(session)
	if w == nil || w.Waiting {
		return 0
	}
	// `bin/chat next` recién lanzado de fondo puede no haber llegado al servidor todavía (compila, arranca): otra mirada.
	time.Sleep(1500 * time.Millisecond)
	if w = chatWatchOf(session); w == nil || w.Waiting {
		return 0
	}
	what := strings.Join(w.Convs, ", ")
	if w.All {
		what = "todas las conversaciones"
	}
	fmt.Fprintf(env.Stderr, "Esta sesión está pendiente de %s en el chat (bin/chat watch), pero nadie espera el próximo "+
		"mensaje. Antes de terminar, dejá `bin/chat next` corriendo de fondo (Bash con run_in_background): te despierta "+
		"cuando llegue algo, y lo que llegó mientras tanto no se perdió. Si ya no hace falta, `bin/chat unwatch`.\n", what)
	return 2
}
