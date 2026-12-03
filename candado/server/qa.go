package main

// El modo QA: Candado frente a la plataforma de bloqueo REAL, para bloquear y desbloquear un teléfono de prueba.
//
// Es un segundo merchant-gateways (gateway-qa.sh, :5276), el mismo código que el de la simulación pero con el URL de la
// plataforma real y, en su secreto local, la llave de API de la tenant de pruebas, que sale del Llavero. La plataforma
// reconoce la tenant por esa llave (el gateway la cambia por un token en /authorization/token), así que el
// X-Lb-Tenant-Id que viaja acá es un alias, `qa`, y la tenant real no pasa por Candado.
//
// Lo que toca un teléfono físico va con candados, y ninguno se afloja desde la interfaz:
//   - sólo los IMEI de la lista (CANDADO_QA_IMEIS, separados por coma; por defecto el teléfono de pruebas de qa);
//   - sólo consultar, bloquear y desbloquear: registrar, liberar, PIN y notificar dan 403;
//   - bloquear y desbloquear exigen `confirm` igual al IMEI;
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
	return qaDefaultIMEIs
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
	if b, err := json.Marshal(e); err == nil {
		_ = os.MkdirAll(filepath.Dir(s.qaLogFile()), 0o755)
		if f, err := os.OpenFile(s.qaLogFile(), os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644); err == nil {
			_, _ = f.Write(append(b, '\n'))
			f.Close()
		}
	}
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
	switch {
	case path == "/qa" && r.Method == http.MethodGet:
		writeJSON(w, 200, map[string]any{"gateway": s.qaGatewayAt, "up": s.qaUp(), "imeis": qaAllowed(),
			"ops": []string{"status", "lock", "unlock", "reset"}, "log": s.qaLogFile()})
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
	case path == "/qa/calls" && r.Method == http.MethodGet:
		n, _ := strconv.Atoi(r.URL.Query().Get("n"))
		if n <= 0 {
			n = 20
		}
		writeJSON(w, 200, s.qaCalls(n))
	default:
		writeJSON(w, 403, map[string]string{"error": "en modo QA sólo se consulta, se bloquea y se desbloquea: registrar y liberar tocan la plataforma real y liberar no tiene vuelta atrás"})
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
	e := qaEntry{At: time.Now().Format(time.RFC3339), Op: op, IMEI: imei, OK: true}
	if b, err := json.Marshal(e); err == nil {
		_ = os.MkdirAll(filepath.Dir(s.qaLogFile()), 0o755)
		if f, err := os.OpenFile(s.qaLogFile(), os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644); err == nil {
			_, _ = f.Write(append(b, '\n'))
			f.Close()
		}
	}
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
		writeJSON(w, 403, map[string]any{"error": "ese IMEI no está en la lista del modo QA (CANDADO_QA_IMEIS)", "allowed": qaAllowed()})
		return false
	}
	if !s.qaUp() {
		writeJSON(w, 503, map[string]string{"error": "el gateway QA no contesta en " + s.qaGatewayAt + ": make candado-qa (necesita la llave en el Llavero)"})
		return false
	}
	return true
}
