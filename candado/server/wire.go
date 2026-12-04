package main

// La consola de llamadas: cada pedido que el gateway le hace a la plataforma (LB One, la API de Trustonic), con su ruta,
// la tenant, el IMEI, lo que contestó y cuánto tardó. En local la plataforma es la simulada de este servidor: las rutas y
// los cuerpos son los que usa el cliente del gateway (lbonetest_client.go), así que lo que se ve acá es a qué servicios
// de Trustonic le pegaría el gateway de verdad.

import (
	"bytes"
	"encoding/json"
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
	Status int       `json:"status"`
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

// recordWire anota la llamada. Sin el candado tomado.
func (s *Server) recordWire(w *recorder, r *http.Request, op string, body map[string]any, started time.Time) {
	status := w.status
	if status == 0 {
		status = 200
	}
	c := WireCall{At: started, Method: r.Method, Path: r.URL.RequestURI(), Op: op, IMEIs: imeisOf(body, r),
		Status: status, Code: codeOf(w.buf.Bytes()), Ms: time.Since(started).Milliseconds()}
	s.mu.Lock()
	c.Tenant = s.tenantOf(r)
	s.st.Seq++
	c.Seq = s.st.Seq
	s.st.Wire = append(s.st.Wire, c)
	if len(s.st.Wire) > 300 {
		s.st.Wire = s.st.Wire[len(s.st.Wire)-300:]
	}
	s.save()
	s.mu.Unlock()
}
