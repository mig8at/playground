package main

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"creditop/my-tools/connectors/gmail"
)

// fakeMailbox: un Gmail falso. Las búsquedas que empiezan con un prefijo de `fail` fallan; las demás devuelven `ids`.
type fakeMailbox struct {
	fail map[string]error
	ids  map[string][]string
}

func (f *fakeMailbox) Email() string { return "miguel@creditop.com" }

func (f *fakeMailbox) Search(_ context.Context, q string, _ int) ([]string, error) {
	for prefix, err := range f.fail {
		if strings.HasPrefix(q, prefix) {
			return nil, err
		}
	}
	for prefix, ids := range f.ids {
		if strings.HasPrefix(q, prefix) {
			return ids, nil
		}
	}
	return nil, nil
}

func (f *fakeMailbox) Get(_ context.Context, id string, _ bool) (gmail.Message, error) {
	return gmail.Message{ID: id, ThreadID: "t" + id, From: "Juan <support@vtexhelp.zendesk.com>", Subject: "s" + id, Date: time.Now()}, nil
}

func (f *fakeMailbox) Thread(_ context.Context, id string) ([]gmail.Message, error) {
	m, _ := f.Get(context.Background(), strings.TrimPrefix(id, "t"), false)
	return []gmail.Message{m}, nil
}

// El primer seguimiento que falla (Shopify en 401) no corta la pasada: VTEX se lee igual y el error dice quién falló.
func TestOneFailingWatchDoesNotStopTheOthers(t *testing.T) {
	st, err := openStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	a := &app{store: st, every: time.Minute}
	shopify, vtex := defaultWatches[0], defaultWatches[1]
	c := &fakeMailbox{
		fail: map[string]error{shopify.Query: errors.New("Gmail: HTTP 401")},
		ids:  map[string][]string{vtex.Query: {"v1", "v2"}},
	}
	err = a.readAll(c, false)
	if err == nil || !strings.Contains(err.Error(), "Shopify: Gmail: HTTP 401") {
		t.Fatalf("el error tiene que decir que falló Shopify: %v", err)
	}
	if strings.Contains(err.Error(), "VTEX") {
		t.Fatalf("VTEX se leyó bien y figura en el error: %v", err)
	}
	if got := st.known(vtex.ID); len(got) != 2 {
		t.Fatalf("VTEX no se leyó porque Shopify falló primero: %d correos", len(got))
	}
	if a.failing[shopify.ID] == nil || a.failing[shopify.ID].streak != 1 || a.failing[vtex.ID] != nil {
		t.Fatalf("la cuenta de fallas es por seguimiento: %+v", a.failing)
	}
	if strings.Contains(oneLine(errors.Join(errors.New("Shopify: x"), errors.New("VTEX: y"))), "\n") {
		t.Fatal("el error de la pasada tiene que ir en un renglón")
	}
}

// Avisa una sola vez al llegar a las pasadas seguidas de media hora, y de nuevo sólo si se recupera y vuelve a fallar.
func TestAPersistentFailureWarnsOnceUntilItRecovers(t *testing.T) {
	st, err := openStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	var warned []string
	defer func(prev func(Watch, error, time.Time) error) { sendFailureNotice = prev }(sendFailureNotice)
	sendFailureNotice = func(w Watch, _ error, _ time.Time) error { warned = append(warned, w.ID); return nil }

	a := &app{store: st, every: 10 * time.Minute} // pasada cada 10 min: media hora son 3
	if n := failStreak(a.every); n != 3 {
		t.Fatalf("failStreak(10m) = %d, quería 3", n)
	}
	if n := failStreak(time.Minute); n != 30 {
		t.Fatalf("failStreak(1m) = %d, quería 30", n)
	}
	shopify := defaultWatches[0].ID
	down := map[string]error{shopify: errors.New("HTTP 401")}
	for range 5 {
		a.trackFailures(down, true)
	}
	if len(warned) != 1 || warned[0] != shopify {
		t.Fatalf("tenía que avisar una sola vez de Shopify: %v", warned)
	}
	a.trackFailures(map[string]error{}, true) // se recuperó
	for range 3 {
		a.trackFailures(down, true)
	}
	if len(warned) != 2 {
		t.Fatalf("después de recuperarse, una falla nueva que dura vuelve a avisar: %v", warned)
	}
	// Sin avisos (la lectura por consola, -once) no avisa nunca.
	b := &app{store: st, every: 10 * time.Minute}
	for range 5 {
		b.trackFailures(down, false)
	}
	if len(warned) != 2 {
		t.Fatalf("la lectura sin avisos avisó: %v", warned)
	}
}
