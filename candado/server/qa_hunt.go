package main

// La búsqueda de equipos listos: conseguir `want` IMEI virtuales en «Ready For Use» (los únicos que sirven como equipo
// actual de un cambio) sin enrolar a mano. Llegar a listo es azar (~1 de cada 5 en tandas chicas, 3 de 56 en una
// grande, medido el 2026-12-04), así que se tira en tandas:
//
//  1. se arman `batch` IMEI virtuales que no están en la lista y se enrolan de a `qaHuntParallel`;
//  2. se consulta cada `qaHuntPoll` a todos los que esperan; el que llega a listo entra a la lista de teléfonos;
//  3. al juntar `want` (si hay tope: `want` 0 busca hasta que la frenen, decisión de Miguel 2026-12-07), deja de enrolar: lo que ya se mandó NO se puede cancelar (la plataforma ya lo tiene), lo que no
//     se mandó se descarta;
//  4. si pasa `qaHuntWindow` desde el último enrolado de la tanda sin juntar `want`, va otra tanda, hasta `maxRounds`
//     (`qaHuntMaxRoundsOpen` sin tope: un techo por si nadie la frena);
//  5. al terminar, los que quedaron en cola se siguen mirando `qaHuntTail`: el que llega a listo entra igual (son de
//     regalo), y los demás van a `retired` de qa-phones.json con el motivo: enrolados y en cola, no sirven ni como
//     actual ni como nuevo.
//
// También entran a la espera los virtuales de la lista que ya estaban en cola (menos el actual): cuentan si llegan.
// Nunca se bloquea ni se desbloquea nada: sólo se enrola y se consulta.

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

const (
	qaHuntParallel  = 8
	qaHuntMaxBatch  = 100
	qaHuntMaxRounds = 4
	// Sin tope de listos la búsqueda sigue hasta que la frenen; esto es sólo el techo si nadie lo hace (~1.000 IMEI, ~25 min).
	qaHuntMaxRoundsOpen = 20
)

// Los tiempos son variables sólo para que la prueba los acorte.
var (
	qaHuntPoll   = 10 * time.Second
	qaHuntWindow = time.Minute
	qaHuntTail   = 4 * time.Minute
)

type qaHuntLine struct {
	Seq    int    `json:"seq"`
	At     string `json:"at"`
	What   string `json:"what"`
	IMEI   string `json:"imei,omitempty"`
	Result string `json:"result"`
	Tone   string `json:"tone"`
}

// qaHuntState es lo que ve la interfaz (GET /api/qa/hunt).
type qaHuntState struct {
	Running   bool         `json:"running"`
	Phase     string       `json:"phase"` // enrolling · waiting · tail · done · cancelled · failed
	Want      int          `json:"want"` // 0: sin tope, hasta que la frenen
	Found     []string     `json:"found"`
	Round     int          `json:"round"`
	MaxRounds int          `json:"maxRounds"`
	Batch     int          `json:"batch"`
	Sent      int          `json:"sent"`
	Waiting   int          `json:"waiting"`
	Failed    int          `json:"failed"`
	Retired   int          `json:"retired"`
	Started   string       `json:"started,omitempty"`
	Deadline  string       `json:"deadline,omitempty"` // cuándo se cierra la espera de la tanda (o de la cola)
	Message   string       `json:"message,omitempty"`
	Log       []qaHuntLine `json:"log"`
}

type qaHunter struct {
	mu     sync.Mutex
	st     qaHuntState
	seq    int
	cancel chan struct{}
}

var qaHunt = &qaHunter{st: qaHuntState{Phase: "idle", Found: []string{}, Log: []qaHuntLine{}}}

func (h *qaHunter) log(what, imei, result, tone string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.seq++
	h.st.Log = append(h.st.Log, qaHuntLine{Seq: h.seq, At: time.Now().Format(time.RFC3339), What: what, IMEI: imei, Result: result, Tone: tone})
	if len(h.st.Log) > 400 {
		h.st.Log = h.st.Log[len(h.st.Log)-400:]
	}
}

func (h *qaHunter) set(f func(st *qaHuntState)) {
	h.mu.Lock()
	f(&h.st)
	h.mu.Unlock()
}

// snapshot devuelve el estado con las líneas posteriores a `after` (la interfaz pide sólo las nuevas).
func (h *qaHunter) snapshot(after int) qaHuntState {
	h.mu.Lock()
	defer h.mu.Unlock()
	st := h.st
	st.Found = append([]string{}, h.st.Found...)
	st.Log = []qaHuntLine{}
	for _, l := range h.st.Log {
		if l.Seq > after {
			st.Log = append(st.Log, l)
		}
	}
	return st
}

func (h *qaHunter) cancelled() bool {
	select {
	case <-h.cancel:
		return true
	default:
		return false
	}
}

// qaHuntWait es un IMEI enrolado que se espera: el generado (para escribirlo en la lista) o uno que ya estaba.
type qaHuntWait struct {
	gen    qaGenerated
	inList bool
	since  time.Time
}

func (s *Server) qaHuntStart(want, batch int) (int, map[string]any) {
	if !s.qaUp() {
		return 503, map[string]any{"error": "el gateway QA no contesta en " + s.qaGatewayAt + ": make candado-qa"}
	}
	qaHunt.mu.Lock()
	defer qaHunt.mu.Unlock()
	if qaHunt.st.Running {
		return 409, map[string]any{"error": "ya hay una búsqueda andando"}
	}
	qaHunt.seq = 0
	qaHunt.cancel = make(chan struct{})
	maxRounds := qaHuntMaxRounds
	if want == 0 {
		maxRounds = qaHuntMaxRoundsOpen
	}
	qaHunt.st = qaHuntState{Running: true, Phase: "enrolling", Want: want, Found: []string{}, MaxRounds: maxRounds,
		Batch: batch, Started: time.Now().Format(time.RFC3339), Log: []qaHuntLine{}}
	go s.qaHuntRun(want, batch, maxRounds)
	return 202, map[string]any{"want": want, "batch": batch, "maxRounds": maxRounds}
}

func (s *Server) qaHuntRun(want, batch, maxRounds int) {
	h := qaHunt
	waiting := map[string]*qaHuntWait{}
	var wmu sync.Mutex
	found := 0
	finish := func(phase, msg string) {
		h.set(func(st *qaHuntState) { st.Running = false; st.Phase = phase; st.Message = msg; st.Deadline = "" })
		h.log("Buscar", "", msg, map[bool]string{true: "ok", false: "warn"}[phase == "done"])
		s.mu.Lock()
		s.event(Event{Source: "qa", Op: "hunt", Detail: msg})
		s.mu.Unlock()
		qaInventoryForget()
	}

	// Los virtuales de la lista que ya estaban en cola entran a la espera: si llegan, cuentan.
	focus := s.qaFocus()
	for _, it := range s.qaInventory(true).Items {
		if it.Virtual && it.Kind == "transition" && it.IMEI != focus {
			waiting[it.IMEI] = &qaHuntWait{gen: qaGenerated{IMEI: it.IMEI, Name: it.Name}, inList: true, since: time.Now()}
		}
	}
	if n := len(waiting); n > 0 {
		h.log("Buscar", "", fmt.Sprintf("%d virtuales de la lista que estaban en cola entran a la espera", n), "ok")
	}

	// poll consulta a todos los que esperan; devuelve cuántos llegaron a listo en esta vuelta.
	poll := func() {
		wmu.Lock()
		list := make([]*qaHuntWait, 0, len(waiting))
		for _, w := range waiting {
			list = append(list, w)
		}
		wmu.Unlock()
		sem := make(chan struct{}, qaHuntParallel)
		var wg sync.WaitGroup
		for _, w := range list {
			wg.Add(1)
			go func(w *qaHuntWait) {
				defer wg.Done()
				sem <- struct{}{}
				defer func() { <-sem }()
				c := s.callGatewayAt(s.qaGatewayAt, "GET", "/devices/status?deviceIds="+url.QueryEscape(w.gen.IMEI), qaTenant, nil)
				kind, _, _, queue := qaKind(c)
				switch kind {
				case "transition", "unknown", "free":
					// «free» justo después de enrolar: la consulta todavía no lo ve; se sigue esperando.
					return
				case "ready":
					name := w.gen.Name
					if !w.inList {
						note := fmt.Sprintf("conseguido por la búsqueda de Candado el %s: enrolado y en «Ready For Use» a los %d s", time.Now().Format("2006-01-02 15:04"), int(time.Since(w.since).Seconds()))
						out, err := qaAddGenerated([]qaGenerated{w.gen}, note, "")
						if err != nil {
							h.log("Listo", w.gen.IMEI, "llegó a listo pero no se pudo escribir en la lista: "+err.Error(), "bad")
							return
						}
						name = out[0].Name
					}
					wmu.Lock()
					delete(waiting, w.gen.IMEI)
					found++
					wmu.Unlock()
					h.set(func(st *qaHuntState) { st.Found = append(st.Found, w.gen.IMEI) })
					h.log("Listo", w.gen.IMEI, fmt.Sprintf("%s llegó a «Ready For Use» a los %d s: entra a «Enrolados en Trustonic»", strings.TrimPrefix(name, "Generado "), int(time.Since(w.since).Seconds())), "ok")
					qaInventoryForget()
				default:
					// Desenrolado, activo o libre: ya no es de esta búsqueda.
					wmu.Lock()
					delete(waiting, w.gen.IMEI)
					wmu.Unlock()
					h.log("Esperar", w.gen.IMEI, fmt.Sprintf("dejó de esperarse: la plataforma lo da «%s» %s", kind, strings.Join(queue, ", ")), "warn")
				}
			}(w)
		}
		wg.Wait()
		wmu.Lock()
		n := len(waiting)
		wmu.Unlock()
		h.set(func(st *qaHuntState) { st.Waiting = n })
	}
	enough := func() bool { wmu.Lock(); defer wmu.Unlock(); return want > 0 && found >= want }
	// «3 de 5» con tope; sin tope, sólo cuántos van.
	ofWant := func(n int) string {
		if want == 0 {
			return fmt.Sprintf("%d", n)
		}
		return fmt.Sprintf("%d de %d", n, want)
	}

	// sleep espera `d` o hasta que cancelen; false si cancelaron.
	sleep := func(d time.Duration) bool {
		select {
		case <-time.After(d):
			return true
		case <-h.cancel:
			return false
		}
	}

	sentIMEIs := map[string]bool{}
	cancelled := false
rounds:
	for round := 1; round <= maxRounds && !enough(); round++ {
		h.set(func(st *qaHuntState) { st.Round = round; st.Phase = "enrolling"; st.Deadline = "" })
		cands, err := qaCandidates(batch, sentIMEIs)
		if err != nil {
			finish("failed", "no se pudieron armar los IMEI: "+err.Error())
			return
		}
		h.log("Tanda", "", fmt.Sprintf("tanda %d: %d IMEI virtuales a enrolar, de a %d", round, len(cands), qaHuntParallel), "ok")
		queue := make(chan qaGenerated, len(cands))
		for _, g := range cands {
			queue <- g
			sentIMEIs[g.IMEI] = true
		}
		close(queue)
		var wg sync.WaitGroup
		stopSending := make(chan struct{})
		var stopOnce sync.Once
		for i := 0; i < qaHuntParallel; i++ {
			wg.Add(1)
			go func() {
				defer wg.Done()
				for g := range queue {
					select {
					case <-stopSending:
						return
					case <-h.cancel:
						return
					default:
					}
					if enough() {
						stopOnce.Do(func() { close(stopSending) })
						return
					}
					var c *Call
					for try := 0; try < 3; try++ {
						start := time.Now()
						c = s.callGatewayAt(s.qaGatewayAt, "POST", "/devices/enroll", qaTenant, map[string]string{"imei": g.IMEI})
						s.qaAppend(qaEntry{At: start.Format(time.RFC3339), Op: "hunt:enroll", IMEI: g.IMEI, Status: c.Status, OK: c.OK && c.Error == "",
							Code: c.Code, Error: c.Error, Ms: time.Since(start).Milliseconds(), Body: c.Body})
						if c.Status != 429 {
							break
						}
						h.log("Enrolar", g.IMEI, "la plataforma pidió bajar el ritmo (429): se reintenta en 5 s", "warn")
						time.Sleep(5 * time.Second)
					}
					h.set(func(st *qaHuntState) { st.Sent++ })
					// 201 queda en espera; 409 (ya lo tenía) también, para que la consulta diga qué es.
					if (c.OK && c.Error == "") || c.Status == 409 {
						wmu.Lock()
						waiting[g.IMEI] = &qaHuntWait{gen: g, since: time.Now()}
						n := len(waiting)
						wmu.Unlock()
						h.set(func(st *qaHuntState) { st.Waiting = n })
						continue
					}
					h.set(func(st *qaHuntState) { st.Failed++ })
					msg := fmt.Sprintf("HTTP %d", c.Status)
					if c.Code != "" {
						msg += " · " + c.Code
					}
					if c.Error != "" {
						msg += " · " + c.Error
					}
					h.log("Enrolar", g.IMEI, "no lo enroló: "+msg, "bad")
				}
			}()
		}
		// Mientras se enrola también se consulta: puede juntar los que faltan antes de mandar todo.
		done := make(chan struct{})
		go func() { wg.Wait(); close(done) }()
	sending:
		for {
			select {
			case <-done:
				break sending
			case <-h.cancel:
				cancelled = true
				<-done
				break rounds
			case <-time.After(qaHuntPoll):
				poll()
				if enough() {
					stopOnce.Do(func() { close(stopSending) })
				}
			}
		}
		h.mu.Lock()
		sent := h.st.Sent
		h.mu.Unlock()
		if enough() {
			h.log("Tanda", "", fmt.Sprintf("ya están los %d: no se mandan los que faltaban de la tanda (van %d enrolados en total)", want, sent), "ok")
			break
		}
		// La ventana de la tanda: un minuto desde el último enrolado, consultando cada 10 s.
		deadline := time.Now().Add(qaHuntWindow)
		h.set(func(st *qaHuntState) { st.Phase = "waiting"; st.Deadline = deadline.Format(time.RFC3339) })
		for time.Now().Before(deadline) && !enough() {
			if !sleep(qaHuntPoll) {
				cancelled = true
				break rounds
			}
			poll()
		}
		if !enough() {
			wmu.Lock()
			f := found
			wmu.Unlock()
			h.log("Tanda", "", fmt.Sprintf("tanda %d: %s listos al minuto", round, ofWant(f)), "warn")
		}
	}

	// La cola: lo que quedó enrolado y en cola se sigue mirando un rato; lo que no llega va a `retired`.
	wmu.Lock()
	left := len(waiting)
	wmu.Unlock()
	if left > 0 {
		deadline := time.Now().Add(qaHuntTail)
		h.set(func(st *qaHuntState) { st.Phase = "tail"; st.Deadline = deadline.Format(time.RFC3339) })
		h.log("Cola", "", fmt.Sprintf("%d quedaron en cola: se miran %d minutos más y el que llegue a listo entra igual", left, int(qaHuntTail.Minutes())), "ok")
		for time.Now().Before(deadline) {
			wmu.Lock()
			n := len(waiting)
			wmu.Unlock()
			if n == 0 {
				break
			}
			// Sin mirar si la frenaron: frenar corta las tandas, no la espera de lo que ya está enrolado.
			time.Sleep(qaHuntPoll * 2)
			poll()
		}
		wmu.Lock()
		var rest []*qaHuntWait
		for _, w := range waiting {
			rest = append(rest, w)
		}
		wmu.Unlock()
		reason := time.Now().Format("2006-01-02 15:04") + ": la búsqueda de Candado lo enroló y quedó en cola; enrolado no se puede desenrolar ni volver a usar como nuevo"
		var gens []qaGenerated
		for _, w := range rest {
			if w.inList {
				if err := qaMoveToRetired(w.gen.IMEI, reason); err == nil {
					h.set(func(st *qaHuntState) { st.Retired++ })
				}
				continue
			}
			gens = append(gens, w.gen)
		}
		if len(gens) > 0 {
			note := fmt.Sprintf("enrolado por la búsqueda de Candado el %s", time.Now().Format("2006-01-02 15:04"))
			if _, err := qaAddGenerated(gens, note, reason); err == nil {
				h.set(func(st *qaHuntState) { st.Retired += len(gens) })
			}
		}
		if len(rest) > 0 {
			h.log("Cola", "", fmt.Sprintf("%d siguen en cola: quedan en «retired» de qa-phones.json (en la plataforma siguen enrolados)", len(rest)), "warn")
		}
	}

	wmu.Lock()
	f := found
	wmu.Unlock()
	h.mu.Lock()
	sent := h.st.Sent
	h.mu.Unlock()
	switch {
	case cancelled:
		finish("cancelled", fmt.Sprintf("búsqueda frenada: %s listos, con %d enrolados", ofWant(f), sent))
	case f >= want:
		finish("done", fmt.Sprintf("búsqueda lista: %d listos (se pedían %d), con %d enrolados", f, want, sent))
	default:
		finish("failed", fmt.Sprintf("búsqueda sin completar: %s listos tras %d tandas y %d enrolados", ofWant(f), maxRounds, sent))
	}
}

// qaMoveToRetired pasa un teléfono de la lista a `retired`, con el motivo al final del objeto.
func qaMoveToRetired(imei, reason string) error {
	qaPhonesMu.Lock()
	defer qaPhonesMu.Unlock()
	d, err := readQADoc()
	if err != nil {
		return err
	}
	for i, raw := range d.phones {
		if phoneField(raw, "imei") != imei {
			continue
		}
		r := strings.TrimSpace(string(raw))
		rv, _ := json.Marshal(reason)
		d.phones = append(d.phones[:i], d.phones[i+1:]...)
		d.retired = append(d.retired, json.RawMessage(r[:len(r)-1]+`,"retired":`+string(rv)+"}"))
		return d.write()
	}
	return fmt.Errorf("%s no está en la lista", imei)
}

func (s *Server) qaHuntAPI(w http.ResponseWriter, r *http.Request, path string) {
	switch {
	case r.Method == http.MethodGet:
		var after int
		fmt.Sscanf(r.URL.Query().Get("after"), "%d", &after)
		writeJSON(w, 200, qaHunt.snapshot(after))
	case path == "/qa/hunt/cancel" && r.Method == http.MethodPost:
		qaHunt.mu.Lock()
		if qaHunt.st.Running && qaHunt.cancel != nil && !qaHunt.cancelled() {
			close(qaHunt.cancel)
		}
		qaHunt.mu.Unlock()
		writeJSON(w, 200, map[string]any{"cancelled": true})
	case r.Method == http.MethodPost:
		var in struct {
			Want  *int `json:"want"` // sin mandar: 3; 0: sin tope, hasta que la frenen
			Batch int  `json:"batch"`
		}
		_ = json.NewDecoder(r.Body).Decode(&in)
		want := 3
		if in.Want != nil && *in.Want >= 0 {
			want = *in.Want
		}
		if in.Batch <= 0 {
			in.Batch = 50
		}
		if want > 10 || in.Batch > qaHuntMaxBatch {
			writeJSON(w, 400, map[string]any{"error": fmt.Sprintf("como mucho 10 listos y tandas de %d", qaHuntMaxBatch)})
			return
		}
		code, out := s.qaHuntStart(want, in.Batch)
		writeJSON(w, code, out)
	default:
		writeJSON(w, 405, map[string]string{"error": "método no soportado"})
	}
}
