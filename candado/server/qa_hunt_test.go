package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

// La búsqueda contra un gateway falso: de cada 10 enrolados, uno llega a listo en la segunda consulta. Tiene que juntar
// los 3 pedidos, dejar de enrolar, y mandar a `retired` los que quedaron en cola.
func TestQAHuntStopsAtWant(t *testing.T) {
	dir := t.TempDir()
	list := filepath.Join(dir, "qa-phones.json")
	_ = os.WriteFile(list, []byte(`{"_doc":"prueba","phones":[{"imei":"866572078715985","name":"Redmi"}],"release":false}`+"\n"), 0o644)
	oldFile, oldPoll, oldWin, oldTail := qaPhonesFile, qaHuntPoll, qaHuntWindow, qaHuntTail
	qaPhonesFile, qaHuntPoll, qaHuntWindow, qaHuntTail = list, 30*time.Millisecond, 300*time.Millisecond, 200*time.Millisecond
	defer func() { qaPhonesFile, qaHuntPoll, qaHuntWindow, qaHuntTail = oldFile, oldPoll, oldWin, oldTail }()

	var mu sync.Mutex
	enrolled := map[string]int{} // orden de llegada
	polls := map[string]int{}
	gw := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		switch {
		case strings.HasSuffix(r.URL.Path, "/devices/enroll"):
			var in struct{ IMEI string }
			_ = json.NewDecoder(r.Body).Decode(&in)
			enrolled[in.IMEI] = len(enrolled)
			time.Sleep(5 * time.Millisecond)
			w.WriteHeader(201)
			_, _ = w.Write([]byte(`{"results":[{"success":true}]}`))
		case strings.HasSuffix(r.URL.Path, "/devices/status"):
			imei := r.URL.Query().Get("deviceIds")
			n, ok := enrolled[imei]
			if !ok {
				_, _ = w.Write([]byte(`{"devices":[]}`))
				return
			}
			polls[imei]++
			d := map[string]any{"id": imei, "createdAt": "x", "stateInfo": "Idle", "transitionQueue": []string{"Ready For Use"}}
			if n%10 == 0 && polls[imei] >= 2 {
				d = map[string]any{"id": imei, "createdAt": "x", "stateInfo": "Ready For Use", "marketName": "Galaxy"}
			}
			b, _ := json.Marshal(map[string]any{"devices": []any{d}})
			_, _ = w.Write(b)
		default:
			w.WriteHeader(400)
		}
	}))
	defer gw.Close()
	s := &Server{file: filepath.Join(dir, "state.json"), qaGatewayAt: gw.URL, client: gw.Client()}
	s.st = State{Devices: map[string]*Device{}}

	if code, out := s.qaHuntStart(3, 50); code != 202 {
		t.Fatalf("no arrancó: %d %v", code, out)
	}
	deadline := time.Now().Add(20 * time.Second)
	var st qaHuntState
	for time.Now().Before(deadline) {
		st = qaHunt.snapshot(0)
		if !st.Running {
			break
		}
		time.Sleep(20 * time.Millisecond)
	}
	if st.Running || st.Phase != "done" || len(st.Found) < 3 {
		t.Fatalf("terminó mal: %+v", st)
	}
	d, _ := readQADoc()
	ready := 0
	for _, raw := range d.phones {
		if strings.HasPrefix(phoneField(raw, "name"), "Generado ") {
			ready++
		}
	}
	mu.Lock()
	sent := len(enrolled)
	mu.Unlock()
	if ready != len(st.Found) || len(d.retired)+ready != sent || st.Retired != len(d.retired) {
		t.Fatalf("lista: %d listos (encontrados %d), %d retirados (dice %d), %d enrolados", ready, len(st.Found), len(d.retired), st.Retired, sent)
	}
	if !strings.Contains(string(d.retired[0]), `"retired":`) {
		t.Fatalf("el retirado no trae el motivo: %s", d.retired[0])
	}
}

// Frenar corta las tandas, pero lo que ya se enroló se sigue mirando en la cola: el que llega a listo entra igual.
// (El 2026-12-07 frenar cortaba también la cola y los 160 enrolados fueron a `retired` sin esperarlos.)
func TestQAHuntCancelStillWatchesTail(t *testing.T) {
	dir := t.TempDir()
	list := filepath.Join(dir, "qa-phones.json")
	_ = os.WriteFile(list, []byte(`{"_doc":"prueba","phones":[{"imei":"866572078715985","name":"Redmi"}],"release":false}`+"\n"), 0o644)
	oldFile, oldPoll, oldWin, oldTail := qaPhonesFile, qaHuntPoll, qaHuntWindow, qaHuntTail
	qaPhonesFile, qaHuntPoll, qaHuntWindow, qaHuntTail = list, 30*time.Millisecond, 5*time.Second, 3*time.Second
	defer func() { qaPhonesFile, qaHuntPoll, qaHuntWindow, qaHuntTail = oldFile, oldPoll, oldWin, oldTail }()

	var mu sync.Mutex
	start := time.Now()
	enrolled := map[string]int{}
	gw := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		if strings.HasSuffix(r.URL.Path, "/devices/enroll") {
			var in struct{ IMEI string }
			_ = json.NewDecoder(r.Body).Decode(&in)
			enrolled[in.IMEI] = len(enrolled)
			w.WriteHeader(201)
			return
		}
		imei := r.URL.Query().Get("deviceIds")
		d := map[string]any{"id": imei, "createdAt": "x", "stateInfo": "Idle", "transitionQueue": []string{"Ready For Use"}}
		// Llega a listo sólo pasado el segundo: después de frenar.
		if enrolled[imei] == 0 && time.Since(start) > time.Second {
			d = map[string]any{"id": imei, "createdAt": "x", "stateInfo": "Ready For Use"}
		}
		b, _ := json.Marshal(map[string]any{"devices": []any{d}})
		_, _ = w.Write(b)
	}))
	defer gw.Close()
	s := &Server{file: filepath.Join(dir, "state.json"), qaGatewayAt: gw.URL, client: gw.Client()}
	s.st = State{Devices: map[string]*Device{}}

	if code, _ := s.qaHuntStart(3, 20); code != 202 {
		t.Fatal("no arrancó")
	}
	time.Sleep(300 * time.Millisecond)
	qaHunt.mu.Lock()
	close(qaHunt.cancel)
	qaHunt.mu.Unlock()
	var st qaHuntState
	for i := 0; i < 400; i++ {
		if st = qaHunt.snapshot(0); !st.Running {
			break
		}
		time.Sleep(20 * time.Millisecond)
	}
	if st.Phase != "cancelled" || len(st.Found) != 1 {
		t.Fatalf("frenada: fase %s, %d listos (se esperaba 1, llegado en la cola)", st.Phase, len(st.Found))
	}
}

// Sin tope (`want` 0, el botón desde el 2026-12-07): no para al juntar 3, sigue hasta que la frenen y se queda con todos.
func TestQAHuntOpenUntilCancelled(t *testing.T) {
	dir := t.TempDir()
	list := filepath.Join(dir, "qa-phones.json")
	_ = os.WriteFile(list, []byte(`{"_doc":"prueba","phones":[{"imei":"866572078715985","name":"Redmi"}],"release":false}`+"\n"), 0o644)
	oldFile, oldPoll, oldWin, oldTail := qaPhonesFile, qaHuntPoll, qaHuntWindow, qaHuntTail
	qaPhonesFile, qaHuntPoll, qaHuntWindow, qaHuntTail = list, 20*time.Millisecond, 200*time.Millisecond, 200*time.Millisecond
	defer func() { qaPhonesFile, qaHuntPoll, qaHuntWindow, qaHuntTail = oldFile, oldPoll, oldWin, oldTail }()

	// Todo lo enrolado queda listo enseguida: con tope 3 pararía en la primera tanda.
	gw := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/devices/enroll") {
			w.WriteHeader(201)
			return
		}
		imei := r.URL.Query().Get("deviceIds")
		b, _ := json.Marshal(map[string]any{"devices": []any{map[string]any{"id": imei, "createdAt": "x", "stateInfo": "Ready For Use"}}})
		_, _ = w.Write(b)
	}))
	defer gw.Close()
	s := &Server{file: filepath.Join(dir, "state.json"), qaGatewayAt: gw.URL, client: gw.Client()}
	s.st = State{Devices: map[string]*Device{}}

	if code, _ := s.qaHuntStart(0, 5); code != 202 {
		t.Fatal("no arrancó")
	}
	var st qaHuntState
	for i := 0; i < 300; i++ {
		if st = qaHunt.snapshot(0); len(st.Found) > 5 || !st.Running {
			break
		}
		time.Sleep(20 * time.Millisecond)
	}
	if !st.Running || len(st.Found) <= 5 {
		t.Fatalf("sin tope paró sola: corriendo %v, %d listos, fase %s", st.Running, len(st.Found), st.Phase)
	}
	qaHunt.mu.Lock()
	close(qaHunt.cancel)
	qaHunt.mu.Unlock()
	for i := 0; i < 300; i++ {
		if st = qaHunt.snapshot(0); !st.Running {
			break
		}
		time.Sleep(20 * time.Millisecond)
	}
	if st.Phase != "cancelled" || len(st.Found) <= 5 || st.Sent < len(st.Found) {
		t.Fatalf("frenada: fase %s, %d listos de %d enrolados", st.Phase, len(st.Found), st.Sent)
	}
}
