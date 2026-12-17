package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"creditop/my-tools/chat/cli"
)

// arrive agrega mensajes al historial sin pasar por `add` (que avisa por macOS y pasa a voz) y despierta las esperas.
func arrive(h *history, ms ...cli.Message) {
	h.mu.Lock()
	h.order = append(h.order, ms...)
	h.mu.Unlock()
	watches.notify()
}

func inGroup(group, from, text string) cli.Message {
	return cli.Message{ID: text, Dir: "in", From: cli.Person{Email: from}, Text: text, Group: &cli.GroupRef{ID: group}}
}

// Una sesión que sigue un grupo recibe sólo lo de ese grupo, lo que llegó entre dos esperas no se pierde, una espera
// abierta se despierta al llegar algo, y sin nada vuelve con 204.
func TestWatchFollowsOnlyItsConversations(t *testing.T) {
	prevH, prevW := chatHistory, watches
	defer func() { chatHistory, watches = prevH, prevW }()
	dir := t.TempDir()
	chatHistory, _ = openHistory(dir)
	watches = &watchStore{watches: map[string]*Watch{}, waiting: map[string]int{}, changed: make(chan struct{})}
	watches.load(dir)
	arrive(chatHistory, inGroup("finandina", "duncan@creditop.com", "viejo")) // antes de suscribirse: no cuenta

	mux := http.NewServeMux()
	watchHandlers(mux)
	srv := httptest.NewServer(mux)
	defer srv.Close()
	const session = "sesion-de-prueba-1"

	res, err := http.Post(srv.URL+"/api/watches", "application/json",
		strings.NewReader(`{"session":"`+session+`","convs":["#Finandina"],"label":"prueba"}`))
	if err != nil || res.StatusCode != 200 {
		t.Fatalf("suscribir: %v %v", err, res.Status)
	}

	next := func(timeout string) (int, []historyEntry) {
		res, err := http.Get(srv.URL + "/api/watches/" + session + "/next?timeout=" + timeout)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		var out struct {
			Messages []historyEntry `json:"messages"`
		}
		_ = json.NewDecoder(res.Body).Decode(&out)
		return res.StatusCode, out.Messages
	}

	// Llega a otro grupo, a este y un mensaje propio: sólo el de este grupo, y aunque nadie estaba esperando.
	arrive(chatHistory,
		inGroup("ecommerce", "duncan@creditop.com", "otro grupo"),
		inGroup("finandina", "laura@creditop.com", "nuevo"),
		cli.Message{ID: "mio", Dir: "out", To: "#finandina", Text: "mío", Group: &cli.GroupRef{ID: "finandina"}})
	code, got := next("2")
	if code != 200 || len(got) != 1 || got[0].Text != "nuevo" || got[0].With != "#finandina" {
		t.Fatalf("primera espera: %d %+v", code, got)
	}

	// Sin nada nuevo para ella: 204 al vencer.
	if code, got := next("1"); code != 204 || len(got) != 0 {
		t.Fatalf("sin nada: %d %+v", code, got)
	}

	// Una espera abierta se despierta al llegar algo, y mientras espera la suscripción dice que hay alguien.
	done := make(chan []historyEntry, 1)
	go func() { _, got := next("10"); done <- got }()
	time.Sleep(200 * time.Millisecond)
	watches.mu.Lock()
	waiting := watches.waiting[session]
	watches.mu.Unlock()
	if waiting != 1 {
		t.Fatalf("esperas abiertas: %d", waiting)
	}
	arrive(chatHistory, inGroup("finandina", "laura@creditop.com", "en vivo"))
	select {
	case got := <-done:
		if len(got) != 1 || got[0].Text != "en vivo" {
			t.Fatalf("en vivo: %+v", got)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("la espera no se despertó")
	}

	// Se guarda en disco: otro servidor que arranca sabe hasta dónde llegó.
	again := &watchStore{watches: map[string]*Watch{}, waiting: map[string]int{}, changed: make(chan struct{})}
	again.load(dir)
	if w := again.watches[session]; w == nil || w.After != len(chatHistory.all())-1 || w.Convs[0] != "#finandina" {
		t.Fatalf("en disco: %+v", w)
	}

	// Dejar de seguir termina la espera abierta (410), sin esperar a su tope.
	gone := make(chan int, 1)
	go func() { code, _ := next("30"); gone <- code }()
	time.Sleep(200 * time.Millisecond)
	req, _ := http.NewRequest("DELETE", srv.URL+"/api/watches/"+session, nil)
	if res, err := http.DefaultClient.Do(req); err != nil || res.StatusCode != 200 {
		t.Fatalf("borrar: %v", err)
	}
	select {
	case code := <-gone:
		if code != http.StatusGone {
			t.Fatalf("la espera abierta tenía que terminar con 410, fue %d", code)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("la espera abierta no se enteró de que se dejó de seguir")
	}
	if code, _ := next("1"); code != 404 {
		t.Fatalf("sin suscripción tiene que ser 404, fue %d", code)
	}
}
