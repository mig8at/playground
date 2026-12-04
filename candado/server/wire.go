package main

// La consola de llamadas: cada pedido que el gateway le hace a la plataforma (LB One, la API de Trustonic), con su ruta,
// la tenant, el IMEI, lo que contestó y cuánto tardó. En local la plataforma es la simulada de este servidor: las rutas y
// los cuerpos son los que usa el cliente del gateway (lbonetest_client.go), así que lo que se ve acá es a qué servicios
// de Trustonic le pegaría el gateway de verdad.

import (
	"bytes"
	"encoding/json"
	"math/rand"
	"net/http"
	"time"
)

// WireCall es un pedido que llegó a la plataforma simulada.
type WireCall struct {
	Seq    int       `json:"seq"`
	At     time.Time `json:"at"`
	Method string    `json:"method"`
	Path   string    `json:"path"` // la ruta de LB One, con la consulta si la trae
	Op     string    `json:"op"`   // token · upload · query · lock · unlock · release · …
	Tenant string    `json:"tenant,omitempty"`
	IMEIs  []string  `json:"imeis,omitempty"`
	Status int       `json:"status"`         // 0 mientras la plataforma no contesta
	Code   string    `json:"code,omitempty"` // el resultCode de la respuesta (o del primer equipo)
	Ms     int64     `json:"ms"`             // con la pausa incluida
}

// recorder guarda el estado y el comienzo del cuerpo de la respuesta, para la consola.
type recorder struct {
	http.ResponseWriter
	status int
	buf    bytes.Buffer
}

func (r *recorder) WriteHeader(code int) { r.status = code; r.ResponseWriter.WriteHeader(code) }
func (r *recorder) Write(b []byte) (int, error) {
	if r.buf.Len() < 4096 {
		r.buf.Write(b)
	}
	return r.ResponseWriter.Write(b)
}

// imeisOf saca los IMEI de un pedido de LB One, venga en la lista que venga.
func imeisOf(body map[string]any, r *http.Request) []string {
	var out []string
	if v, ok := body["imei"].(string); ok && v != "" {
		out = append(out, v)
	}
	for _, key := range []string{"lockList", "unLockList", "deviceReleaseList", "deviceList", "deviceUidList"} {
		out = append(out, listOf(body, key)...)
		if arr, ok := body[key].([]any); ok {
			for _, x := range arr {
				if s, ok := x.(string); ok {
					out = append(out, s)
				}
			}
		}
	}
	if v := r.URL.Query().Get("deviceUid"); v != "" {
		out = append(out, v)
	}
	return out
}

// codeOf lee el resultCode de la respuesta: el de arriba o, si la respuesta es por equipo, el del primero.
func codeOf(raw []byte) string {
	var m map[string]any
	if json.Unmarshal(raw, &m) != nil {
		return ""
	}
	if c, ok := m["resultCode"].(string); ok && c != "" && c != "REQUEST_SUCCESS" {
		return c
	}
	for _, v := range m {
		if arr, ok := v.([]any); ok && len(arr) > 0 {
			if it, ok := arr[0].(map[string]any); ok {
				if c, ok := it["resultCode"].(string); ok {
					return c
				}
			}
		}
	}
	if c, ok := m["resultCode"].(string); ok {
		return c
	}
	return ""
}

// latency es cuánto tarda la plataforma simulada en contestar cada servicio, para que local se vea como la real. Lo
// medido viene del modo QA contra la plataforma real (candado/.data/qa-calls.jsonl, 2026-12-03, la mediana de lo que
// tardó el gateway): consultar 710 ms (47 consultas, de 0,5 a 4,7 s), bloquear 1.536 ms (4), desbloquear 1.409 ms (4).
// Enrolar, liberar y el token no se midieron (el modo QA no los hace): son SUPUESTOS, parecidos a bloquear.
var latency = map[string]time.Duration{
	"authorization/token": 400 * time.Millisecond, // supuesto
	"query/devices":       710 * time.Millisecond,
	"device/lock":         1536 * time.Millisecond,
	"device/unlock":       1409 * time.Millisecond,
	"device/upload":       1500 * time.Millisecond, // supuesto
	"device/release":      1500 * time.Millisecond, // supuesto
}

// latencyOf da la demora de un servicio con ±20 % al azar, para que no salgan todas iguales.
func latencyOf(op string) time.Duration {
	d, ok := latency[op]
	if !ok {
		d = 500 * time.Millisecond
	}
	return d * time.Duration(80+rand.Intn(41)) / 100
}

// startWire anota la llamada en curso (sin respuesta todavía) y devuelve su número. Sin el candado tomado.
func (s *Server) startWire(r *http.Request, op string, body map[string]any, started time.Time) int {
	c := WireCall{At: started, Method: r.Method, Path: r.URL.RequestURI(), Op: op, IMEIs: imeisOf(body, r)}
	s.mu.Lock()
	defer s.mu.Unlock()
	c.Tenant = s.tenantOf(r)
	s.st.Seq++
	c.Seq = s.st.Seq
	s.st.Wire = append(s.st.Wire, c)
	if len(s.st.Wire) > 300 {
		s.st.Wire = s.st.Wire[len(s.st.Wire)-300:]
	}
	return c.Seq
}

// finishWire le pone a la llamada lo que contestó y cuánto tardó. Sin el candado tomado.
func (s *Server) finishWire(seq int, w *recorder, started time.Time) {
	status := w.status
	if status == 0 {
		status = 200
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := len(s.st.Wire) - 1; i >= 0; i-- {
		if s.st.Wire[i].Seq == seq {
			s.st.Wire[i].Status, s.st.Wire[i].Code, s.st.Wire[i].Ms = status, codeOf(w.buf.Bytes()), time.Since(started).Milliseconds()
			break
		}
	}
	s.save()
}
