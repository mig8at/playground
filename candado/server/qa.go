package main

// El modo QA: Candado frente a la plataforma de bloqueo REAL, para bloquear y desbloquear un teléfono de prueba.
//
// Es un segundo merchant-gateways (gateway-qa.sh, :5276), el mismo código que el de la simulación pero con el URL de la
// plataforma real y, en su secreto local, la llave de API de la tenant de pruebas, que sale del Llavero. La plataforma
// reconoce la tenant por esa llave (el gateway la cambia por un token en /authorization/token), así que el
// X-Lb-Tenant-Id que viaja acá es un alias, `qa`, y la tenant real no pasa por Candado.
//
// Lo que toca un teléfono físico va con candados, y ninguno se afloja desde la interfaz:
//   - sólo los IMEI de la lista: candado/qa-phones.json (CANDADO_QA_IMEIS, separados por coma, la pisa);
//   - consultar, bloquear y desbloquear sueltos; registrar y liberar, sólo dentro del cambio de IMEI (/qa/swap), entre
//     dos teléfonos de la lista y con `release: true` en qa-phones.json (liberar no tiene vuelta atrás); PIN y
//     notificar dan 403;
//   - bloquear y desbloquear exigen `confirm` igual al IMEI; el cambio, `confirm` igual al IMEI que se libera;
//   - cada llamada queda en candado/.data/qa-calls.jsonl, con la hora, para medir cuánto tarda el teléfono en aplicarla.

import (
	"bufio"
	"encoding/json"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

// qaTenant es el alias con que el gateway QA encuentra la llave en su secreto (gateway-qa.sh lo escribe igual).
const qaTenant = "qa"

// qaDefaultIMEIs: el teléfono de pruebas de Trustonic de qa (IMEI 1; el IMEI 2 no es el principal y la plataforma lo
// rechaza). Lo tiene Duncan; se le avisa antes de bloquearlo.
var qaDefaultIMEIs = []string{"866572078715985"}

const qaLockTitle = "Prueba Creditop"
const qaLockMessage = "Bloqueo de prueba de QA. Se desbloquea en unos minutos."

// qaPhones es candado/qa-phones.json: los teléfonos de pruebas y si se puede liberar. Se lee en cada pedido, así que
// editarlo no pide reiniciar; desde la interfaz no se escribe.
type qaPhone struct {
	IMEI   string `json:"imei"`
	Name   string `json:"name"`
	Holder string `json:"holder"`
	Note   string `json:"note"`
	// Virtual: un IMEI válido sin teléfono físico (de un generador): se enrola y se libera para ver qué contesta la
	// plataforma, pero nunca se bloquea ni se desbloquea (si coincidiera con el teléfono de alguien, no le llega nada).
	// Liberarlo no pide `release`: no hay teléfono que perder.
	Virtual bool `json:"virtual"`
	// Credit: si es el equipo de un crédito de qa (inyectado para probar desde el backoffice), dónde y desde cuándo.
	Credit string `json:"credit,omitempty"`
}
type qaPhones struct {
	Phones     []qaPhone `json:"phones"`
	Release    bool      `json:"release"`
	ReleaseWhy string    `json:"releaseWhy"`
}

// La ruta sale de CANDADO_QA_PHONES para un ensayo contra el simulador (main la lee al arrancar).
var qaPhonesFile = "candado/qa-phones.json"

func readQAPhones() qaPhones {
	var p qaPhones
	if b, err := os.ReadFile(qaPhonesFile); err == nil {
		_ = json.Unmarshal(b, &p)
	}
	return p
}

func qaAllowed() []string {
	if v := strings.TrimSpace(os.Getenv("CANDADO_QA_IMEIS")); v != "" {
		var out []string
		for _, p := range strings.Split(v, ",") {
			if p = strings.TrimSpace(p); p != "" {
				out = append(out, p)
			}
		}
		return out
	}
	var out []string
	for _, p := range readQAPhones().Phones {
		if p.IMEI != "" {
			out = append(out, p.IMEI)
		}
	}
	if len(out) == 0 {
		return qaDefaultIMEIs
	}
	return out
}

func qaIsVirtual(imei string) bool {
	for _, p := range readQAPhones().Phones {
		if p.IMEI == imei {
			return p.Virtual
		}
	}
	return false
}

// qaCanRelease: liberar un teléfono físico pide `release` en qa-phones.json; uno virtual, no.
func qaCanRelease(imei string) (bool, string) {
	if qaIsVirtual(imei) {
		return true, ""
	}
	p := readQAPhones()
	if p.Release {
		return true, ""
	}
	why := p.ReleaseWhy
	if why == "" {
		why = "desenrolar no tiene vuelta atrás"
	}
	return false, "desenrolar " + imei + " está apagado en " + qaPhonesFile + " (`release`): " + why
}

// qaFocus es el teléfono que hoy es «el celular» en qa: el último al que pasó un cambio, si sigue en la lista; si no,
// el primero de la lista.
func (s *Server) qaFocus() string {
	s.mu.Lock()
	f := s.st.QAFocus
	s.mu.Unlock()
	if f != "" && qaIsAllowed(f) {
		return f
	}
	if l := qaAllowed(); len(l) > 0 {
		return l[0]
	}
	return ""
}

// qaSwapCall es una llamada del cambio de IMEI en qa: por el gateway QA y anotada en el registro, como las sueltas.
func (s *Server) qaSwapCall(op, imei, method, path string, body any) *Call {
	start := time.Now()
	c := s.callGatewayAt(s.qaGatewayAt, method, path, qaTenant, body)
	e := qaEntry{At: start.Format(time.RFC3339), Op: "swap:" + op, IMEI: imei, Status: c.Status, OK: c.OK && c.Error == "",
		Code: c.Code, Error: c.Error, Ms: time.Since(start).Milliseconds(), Body: c.Body}
	s.qaAppend(e)
	return c
}

func (s *Server) qaAppend(e qaEntry) {
	if b, err := json.Marshal(e); err == nil {
		_ = os.MkdirAll(filepath.Dir(s.qaLogFile()), 0o755)
		if f, err := os.OpenFile(s.qaLogFile(), os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644); err == nil {
			_, _ = f.Write(append(b, '\n'))
			f.Close()
		}
	}
}

func qaIsAllowed(imei string) bool {
	for _, a := range qaAllowed() {
		if a == imei {
			return true
		}
	}
	return false
}

func (s *Server) qaLogFile() string {
	return filepath.Join(filepath.Dir(s.file), "qa-calls.jsonl")
}

// qaUp dice si el gateway QA contesta. Sin tenant, su middleware responde 400 sin llegar a la plataforma.
func (s *Server) qaUp() bool {
	req, _ := http.NewRequest("GET", s.qaGatewayAt+"/api/v1/device-locking/devices/status", nil)
	resp, err := (&http.Client{Timeout: 3 * time.Second}).Do(req)
	if err != nil {
		return false
	}
	resp.Body.Close()
	return true
}

type qaEntry struct {
	At     string `json:"at"`
	Op     string `json:"op"`
	IMEI   string `json:"imei"`
	Status int    `json:"status"`
	OK     bool   `json:"ok"`
	Code   string `json:"code,omitempty"`
	Error  string `json:"error,omitempty"`
	Ms     int64  `json:"ms"`
	Body   any    `json:"body,omitempty"`
}

func (s *Server) qaCall(op, imei, method, path string, body any) qaEntry {
	start := time.Now()
	c := s.callGatewayAt(s.qaGatewayAt, method, path, qaTenant, body)
	e := qaEntry{At: start.Format(time.RFC3339), Op: op, IMEI: imei, Status: c.Status, OK: c.OK && c.Error == "",
		Code: c.Code, Error: c.Error, Ms: time.Since(start).Milliseconds(), Body: c.Body}
	// Una consulta que no cambió nada no se anota: la interfaz consulta seguido y el registro es para ver los cambios.
	if op == "status" && !qaStatusChanged(imei, e) {
		return e
	}
	s.qaAppend(e)
	return e
}

var qaLastStatus = struct {
	sync.Mutex
	key map[string]string
}{key: map[string]string{}}

// qaStatusChanged dice si esta consulta trae algo distinto de la última anotada para el IMEI: el resultado, el estado
// (stateInfo, la cola) o el último contacto del teléfono.
func qaStatusChanged(imei string, e qaEntry) bool {
	var d map[string]any
	if m, ok := e.Body.(map[string]any); ok {
		if list, ok := m["devices"].([]any); ok && len(list) > 0 {
			d, _ = list[0].(map[string]any)
		}
	}
	k, _ := json.Marshal([]any{e.Status, e.Code, e.Error, d["stateInfo"], d["enrollmentStatus"], d["transitionState"], d["transitionQueue"], d["lastCheckIn"]})
	qaLastStatus.Lock()
	defer qaLastStatus.Unlock()
	if qaLastStatus.key[imei] == string(k) {
		return false
	}
	qaLastStatus.key[imei] = string(k)
	return true
}

func (s *Server) qaCalls(n int) []json.RawMessage {
	f, err := os.Open(s.qaLogFile())
	if err != nil {
		return []json.RawMessage{}
	}
	defer f.Close()
	var all []json.RawMessage
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 1<<20), 1<<22)
	for sc.Scan() {
		all = append(all, json.RawMessage(append([]byte{}, sc.Bytes()...)))
	}
	if len(all) > n {
		all = all[len(all)-n:]
	}
	return all
}

func (s *Server) qaAPI(w http.ResponseWriter, r *http.Request, path string) bool {
	if path != "/qa" && !strings.HasPrefix(path, "/qa/") {
		return false
	}
	// Lo que escribe en la plataforma deja viejo el inventario.
	if r.Method == http.MethodPost {
		defer qaInventoryForget()
	}
	switch {
	case path == "/qa/inventory" && r.Method == http.MethodGet:
		s.qaInventoryAPI(w, r)

	case path == "/qa" && r.Method == http.MethodGet:
		p := readQAPhones()
		writeJSON(w, 200, map[string]any{"gateway": s.qaGatewayAt, "up": s.qaUp(), "imeis": qaAllowed(), "phones": p.Phones,
			"focus": s.qaFocus(), "release": p.Release, "releaseWhy": p.ReleaseWhy, "releasePending": s.qaReleasePending(),
			"ops": []string{"status", "lock", "unlock", "reset", "swap", "retry-release", "enroll (virtual)", "focus"}, "log": s.qaLogFile(), "config": qaPhonesFile})
	case path == "/qa/swap" && r.Method == http.MethodPost:
		// El cambio de IMEI contra la plataforma real: el mismo orden seguro de local (swap en main.go), del teléfono
		// en foco a otro de la lista. Enrola el nuevo y LIBERA el actual: sin `release` en qa-phones.json no empieza.
		var in struct {
			Old         string `json:"old"`
			New         string `json:"new"`
			Confirm     string `json:"confirm"`
			RelockNew   *bool  `json:"relockNew"`
			StepDelayMs int    `json:"stepDelayMs"`
		}
		if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
			writeJSON(w, 400, map[string]string{"error": "cuerpo inválido"})
			return true
		}
		if in.Old == "" {
			in.Old = s.qaFocus()
		}
		if pend := s.qaReleasePending(); pend != "" {
			// Como el backoffice: con un cambio a medio terminar no se pide otro.
			writeJSON(w, 409, map[string]string{"error": "el último cambio dejó sin desenrolar " + pend + ": desenrolalo primero (retry-release)"})
			return true
		}
		if in.Old == in.New {
			writeJSON(w, 400, map[string]string{"error": "el IMEI nuevo tiene que ser otro teléfono de la lista"})
			return true
		}
		if !s.qaGuard(w, in.Old) || !s.qaGuard(w, in.New) {
			return true
		}
		if ok, why := qaCanRelease(in.Old); !ok {
			writeJSON(w, 403, map[string]string{"error": why})
			return true
		}
		if in.Confirm != in.Old {
			writeJSON(w, 400, map[string]string{"error": "falta confirmar: `confirm` tiene que ser el IMEI que se desenrola (" + in.Old + "). Sale de la plataforma real y no tiene vuelta atrás."})
			return true
		}
		// A un IMEI virtual no se le manda un bloqueo: si el actual está en mora, el nuevo virtual queda sin bloquear.
		relock := (in.RelockNew == nil || *in.RelockNew) && !qaIsVirtual(in.New)
		s.qaMark("swap", in.Old)
		res := s.swap(SwapInput{Tenant: qaTenant, Old: in.Old, New: in.New, Order: "safe", RelockNew: relock,
			StepDelayMs: in.StepDelayMs, QA: true})
		writeJSON(w, 200, res)
	case path == "/qa/status" && r.Method == http.MethodGet:
		imei := r.URL.Query().Get("imei")
		if !s.qaGuard(w, imei) {
			return true
		}
		writeJSON(w, 200, s.qaCall("status", imei, "GET", "/devices/status?deviceIds="+url.QueryEscape(imei), nil))
	case (path == "/qa/lock" || path == "/qa/unlock") && r.Method == http.MethodPost:
		var in struct {
			IMEI    string `json:"imei"`
			Confirm string `json:"confirm"`
			Title   string `json:"title"`
			Message string `json:"message"`
		}
		if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
			writeJSON(w, 400, map[string]string{"error": "cuerpo inválido"})
			return true
		}
		if !s.qaGuard(w, in.IMEI) {
			return true
		}
		if qaIsVirtual(in.IMEI) {
			writeJSON(w, 403, map[string]string{"error": "un IMEI virtual no se bloquea ni se desbloquea: si coincidiera con el teléfono de alguien, le llegaría la orden"})
			return true
		}
		if in.Confirm != in.IMEI {
			writeJSON(w, 400, map[string]string{"error": "falta confirmar: `confirm` tiene que ser el IMEI. Esto bloquea o desbloquea un teléfono de verdad."})
			return true
		}
		if path == "/qa/lock" {
			title, message := in.Title, in.Message
			if title == "" {
				title = qaLockTitle
			}
			if message == "" {
				message = qaLockMessage
			}
			writeJSON(w, 200, s.qaCall("lock", in.IMEI, "POST", "/devices/lock",
				map[string]any{"devices": []map[string]string{{"deviceId": in.IMEI, "title": title, "message": message}}}))
		} else {
			writeJSON(w, 200, s.qaCall("unlock", in.IMEI, "POST", "/devices/unlock", map[string]any{"deviceIds": []string{in.IMEI}}))
		}
	case path == "/qa/reset" && r.Method == http.MethodPost:
		// Empezar de cero en qa: la plataforma es la real y no se recrea. Se deja el teléfono desbloqueado (si está
		// bloqueado o tiene un bloqueo en cola, con la misma confirmación que desbloquear) y se anota una marca: la
		// interfaz arranca el paso a paso desde ahí. Lo de antes queda en el registro.
		var in struct {
			IMEI    string `json:"imei"`
			Confirm string `json:"confirm"`
		}
		if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
			writeJSON(w, 400, map[string]string{"error": "cuerpo inválido"})
			return true
		}
		if !s.qaGuard(w, in.IMEI) {
			return true
		}
		st := s.qaCall("status", in.IMEI, "GET", "/devices/status?deviceIds="+url.QueryEscape(in.IMEI), nil)
		if !st.OK {
			writeJSON(w, 502, map[string]any{"error": "no se pudo consultar el teléfono", "status": st})
			return true
		}
		needsUnlock := qaNeedsUnlock(st.Body)
		out := map[string]any{"unlocked": false}
		if needsUnlock {
			if in.Confirm != in.IMEI {
				writeJSON(w, 409, map[string]any{"error": "el teléfono está bloqueado o tiene un bloqueo en cola: confirmá con el IMEI para desbloquearlo", "needsUnlock": true})
				return true
			}
			out["unlock"] = s.qaCall("unlock", in.IMEI, "POST", "/devices/unlock", map[string]any{"deviceIds": []string{in.IMEI}})
			out["unlocked"] = true
		}
		s.qaMark("reset", in.IMEI)
		writeJSON(w, 200, out)
	case path == "/qa/enroll" && r.Method == http.MethodPost:
		// Enrolar suelto, sólo un IMEI virtual: para tener un «equipo actual» que cambiar sin tocar el teléfono de pruebas.
		var in struct {
			IMEI    string `json:"imei"`
			Confirm string `json:"confirm"`
		}
		_ = json.NewDecoder(r.Body).Decode(&in)
		if !s.qaGuard(w, in.IMEI) {
			return true
		}
		if !qaIsVirtual(in.IMEI) {
			writeJSON(w, 403, map[string]string{"error": "enrolar suelto es sólo para un IMEI virtual de " + qaPhonesFile})
			return true
		}
		if in.Confirm != in.IMEI {
			writeJSON(w, 400, map[string]string{"error": "falta confirmar: `confirm` tiene que ser el IMEI"})
			return true
		}
		writeJSON(w, 200, s.qaSwapCall("enroll", in.IMEI, "POST", "/devices/enroll", map[string]string{"imei": in.IMEI}))
	case path == "/qa/focus" && r.Method == http.MethodPost:
		// Elegir qué teléfono de la lista es hoy «el celular» (el actual de un cambio). No llama a la plataforma.
		var in struct {
			IMEI string `json:"imei"`
		}
		_ = json.NewDecoder(r.Body).Decode(&in)
		if !qaIsAllowed(in.IMEI) {
			writeJSON(w, 403, map[string]any{"error": "ese IMEI no está en " + qaPhonesFile, "allowed": qaAllowed()})
			return true
		}
		s.mu.Lock()
		s.st.QAFocus = in.IMEI
		s.save()
		s.mu.Unlock()
		writeJSON(w, 200, map[string]string{"focus": in.IMEI})
	case path == "/qa/retry-release" && r.Method == http.MethodPost:
		// Reintentar liberar el IMEI que dejó pendiente el último cambio en qa (y sólo ése): como el retry-release del
		// backoffice. Antes consulta: si sigue en transición, no lo pide.
		var in struct {
			Confirm string `json:"confirm"`
		}
		_ = json.NewDecoder(r.Body).Decode(&in)
		s.mu.Lock()
		imei := s.st.QAReleasePending
		s.mu.Unlock()
		if imei == "" {
			writeJSON(w, 409, map[string]string{"error": "no hay un IMEI pendiente de desenrolar de un cambio en qa"})
			return true
		}
		if !s.qaGuard(w, imei) {
			return true
		}
		if ok, why := qaCanRelease(imei); !ok {
			writeJSON(w, 403, map[string]string{"error": why})
			return true
		}
		if in.Confirm != imei {
			writeJSON(w, 400, map[string]string{"error": "falta confirmar: `confirm` tiene que ser " + imei + ". Desenrolar no tiene vuelta atrás."})
			return true
		}
		st := s.qaSwapCall("status", imei, "GET", "/devices/status?deviceIds="+url.QueryEscape(imei), nil)
		if m, ok := st.Body.(map[string]any); ok {
			if list, _ := m["devices"].([]any); len(list) > 0 {
				d, _ := list[0].(map[string]any)
				if q, _ := d["transitionQueue"].([]any); len(q) > 0 {
					writeJSON(w, 409, map[string]any{"error": "el teléfono todavía tiene una orden en cola: esperá a que la aplique", "status": st})
					return true
				}
			}
		}
		body := map[string]any{"deviceIds": []string{imei}}
		if readyForUse(s.callGatewayAt(s.qaGatewayAt, "GET", "/devices/status?deviceIds="+url.QueryEscape(imei), qaTenant, nil)) {
			body["reason"] = "SOLD_FOR_CASH"
		}
		c := s.qaSwapCall("release", imei, "PUT", "/devices/release", body)
		if c.OK {
			s.mu.Lock()
			s.st.QAReleasePending = ""
			s.save()
			s.mu.Unlock()
		}
		writeJSON(w, 200, map[string]any{"imei": imei, "ok": c.OK, "call": c})
	case path == "/qa/forget-release" && r.Method == http.MethodPost:
		// Dejar de esperar la liberación del IMEI pendiente, sólo si es virtual: uno trabado en «Ready For Use» en cola
		// puede no destrabarse nunca (no hay teléfono que se conecte) y la marca frena todos los cambios siguientes. No
		// llama a la plataforma: el IMEI queda enrolado allá.
		var in struct {
			Confirm string `json:"confirm"`
		}
		_ = json.NewDecoder(r.Body).Decode(&in)
		s.mu.Lock()
		imei := s.st.QAReleasePending
		switch {
		case imei == "":
			s.mu.Unlock()
			writeJSON(w, 409, map[string]string{"error": "no hay un IMEI pendiente de desenrolar"})
			return true
		case !qaIsVirtual(imei):
			s.mu.Unlock()
			writeJSON(w, 403, map[string]string{"error": "sólo se deja de esperar un IMEI virtual: uno físico se desenrola de verdad"})
			return true
		case in.Confirm != imei:
			s.mu.Unlock()
			writeJSON(w, 400, map[string]string{"error": "falta confirmar: `confirm` tiene que ser el IMEI"})
			return true
		}
		s.st.QAReleasePending = ""
		s.event(Event{Source: "qa", Op: "release", Detail: imei + ": se dejó de esperar su desenrolamiento (virtual trabado); sigue enrolado en la plataforma"})
		s.save()
		s.mu.Unlock()
		writeJSON(w, 200, map[string]string{"imei": imei})
	case path == "/qa/hunt" || path == "/qa/hunt/cancel":
		// Conseguir N virtuales listos: enrola en tandas y espera (server/qa_hunt.go).
		s.qaHuntAPI(w, r, path)
	case path == "/qa/generate" && r.Method == http.MethodPost:
		s.qaGenerateAPI(w, r)
	case path == "/qa/retire" && r.Method == http.MethodPost:
		s.qaRetireAPI(w, r)
	case path == "/qa/calls" && r.Method == http.MethodGet:
		n, _ := strconv.Atoi(r.URL.Query().Get("n"))
		if n <= 0 {
			n = 20
		}
		writeJSON(w, 200, s.qaCalls(n))
	default:
		writeJSON(w, 403, map[string]string{"error": "en modo QA sólo se consulta, se bloquea, se desbloquea y se cambia el IMEI entre teléfonos de la lista (/qa/swap): registrar y desenrolar sueltos no existen, porque desenrolar no tiene vuelta atrás"})
	}
	return true
}

// qaNeedsUnlock: bloqueado (stateInfo Locked) o con un bloqueo como última orden en cola.
func qaNeedsUnlock(body any) bool {
	m, _ := body.(map[string]any)
	list, _ := m["devices"].([]any)
	if len(list) == 0 {
		return false
	}
	d, _ := list[0].(map[string]any)
	queue, _ := d["transitionQueue"].([]any)
	if len(queue) > 0 {
		return queue[len(queue)-1] == "Locked"
	}
	return d["stateInfo"] == "Locked"
}

// qaMark anota una marca en el registro (sin llamar a la plataforma) y olvida la última consulta del IMEI, para que la
// siguiente quede anotada después de la marca.
func (s *Server) qaMark(op, imei string) {
	s.qaAppend(qaEntry{At: time.Now().Format(time.RFC3339), Op: op, IMEI: imei, OK: true})
	qaLastStatus.Lock()
	delete(qaLastStatus.key, imei)
	qaLastStatus.Unlock()
}

func (s *Server) qaGuard(w http.ResponseWriter, imei string) bool {
	if imei == "" {
		writeJSON(w, 400, map[string]string{"error": "falta el IMEI"})
		return false
	}
	if !qaIsAllowed(imei) {
		writeJSON(w, 403, map[string]any{"error": "ese IMEI no está en la lista del modo QA (" + qaPhonesFile + ")", "allowed": qaAllowed()})
		return false
	}
	if !s.qaUp() {
		writeJSON(w, 503, map[string]string{"error": "el gateway QA no contesta en " + s.qaGatewayAt + ": make candado-qa (necesita la llave en el Llavero)"})
		return false
	}
	return true
}

func (s *Server) qaReleasePending() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.st.QAReleasePending
}
