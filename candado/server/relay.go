package main

// La puerta del backend local hacia la plataforma REAL (desde el 2026-12-07): legacy-backend local le pega a
// `/relay-qa/api/v1/device-locking/...` de Candado (con `bin/candado backend on --real`) y Candado lo pasa al gateway QA
// (:5276), que habla con Trustonic con la tenant de pruebas. Sirve para crear créditos IMEI en local y hacerles el
// cambio desde el backoffice local contra la plataforma real, sin tocar la base de qa.
//
// El backend local no tiene las guardas del modo QA, así que las pone esta puerta:
//   - sólo pasan IMEI de candado/qa-phones.json (también los quitados, para consultarlos), y sólo virtuales para
//     enrolar o desenrolar: el teléfono real sólo se consulta;
//   - bloquear, desbloquear y desbloquear con PIN no pasan NUNCA: un virtual nunca se bloquea, y el teléfono real se
//     bloquea sólo desde la pantalla de Candado, con confirmación;
//   - la tenant que mande el backend (la del comercio en la base local) se cambia por la de pruebas (`qaTenant`);
//   - cada llamada queda en qa-calls.jsonl como `backend:<operación>`, y la consola de Candado la muestra.

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"regexp"
	"strings"
	"time"
)

var imeiRe = regexp.MustCompile(`\b\d{15}\b`)

// qaListed dice si un IMEI está en la lista de qa (también entre los quitados) y si es virtual.
func qaListed(imei string) (listed, virtual bool) {
	for _, p := range readQAPhones().Phones {
		if p.IMEI == imei {
			return true, p.Virtual
		}
	}
	if d, err := readQADoc(); err == nil {
		for _, raw := range d.retired {
			if phoneField(raw, "imei") == imei {
				var m map[string]any
				_ = json.Unmarshal(raw, &m)
				v, _ := m["virtual"].(bool)
				return true, v
			}
		}
	}
	return false, false
}

// relayOp es la operación del gateway según la ruta: enroll, status, release, lock, unlock, pin-unlock, batch…
func relayOp(path string) string {
	p := strings.TrimPrefix(path, "/api/v1/device-locking/")
	if strings.HasPrefix(p, "batch") {
		return "batch"
	}
	return strings.TrimPrefix(p, "devices/")
}

func (s *Server) relayQA(w http.ResponseWriter, r *http.Request) {
	path := strings.TrimPrefix(r.URL.Path, "/relay-qa")
	deny := func(code int, why string) {
		s.qaAppend(qaEntry{At: time.Now().Format(time.RFC3339), Op: "backend:" + relayOp(path), Status: code, Error: "Candado no lo dejó pasar: " + why})
		writeJSON(w, code, map[string]string{"error": "Candado no lo deja pasar a la plataforma real: " + why})
	}
	if !strings.HasPrefix(path, "/api/v1/device-locking/") {
		deny(404, "sólo las rutas de device-locking")
		return
	}
	op := relayOp(path)
	body, _ := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	imeis := imeiRe.FindAllString(string(body)+" "+r.URL.RawQuery, -1)
	switch op {
	case "lock", "unlock", "pin-unlock":
		deny(403, "bloquear o desbloquear desde el backend local no se hace contra la plataforma real (un virtual nunca se bloquea; el teléfono real, sólo desde Candado)")
		return
	case "batch":
	default:
		if len(imeis) == 0 {
			deny(403, "el pedido no nombra ningún IMEI")
			return
		}
	}
	for _, imei := range imeis {
		listed, virtual := qaListed(imei)
		if !listed {
			deny(403, imei+" no está en "+qaPhonesFile+": sólo pasan los teléfonos de pruebas")
			return
		}
		if op != "status" && !virtual {
			deny(403, imei+" es un teléfono real: desde el backend local sólo se consulta")
			return
		}
	}
	start := time.Now()
	req, err := http.NewRequest(r.Method, s.qaGatewayAt+path+func() string {
		if r.URL.RawQuery != "" {
			return "?" + r.URL.RawQuery
		}
		return ""
	}(), bytes.NewReader(body))
	if err != nil {
		deny(500, err.Error())
		return
	}
	for _, h := range []string{"Content-Type", "Accept"} {
		if v := r.Header.Get(h); v != "" {
			req.Header.Set(h, v)
		}
	}
	req.Header.Set("X-Lb-Tenant-Id", qaTenant)
	resp, err := s.client.Do(req)
	if err != nil {
		deny(502, "el gateway QA no contesta: "+err.Error())
		return
	}
	defer resp.Body.Close()
	out, _ := io.ReadAll(resp.Body)
	var parsed any
	if json.Unmarshal(out, &parsed) != nil {
		parsed = string(out)
	}
	e := qaEntry{At: start.Format(time.RFC3339), Op: "backend:" + op, IMEI: strings.Join(imeis, ","), Status: resp.StatusCode,
		OK: resp.StatusCode < 400, Ms: time.Since(start).Milliseconds(), Body: parsed}
	if m, ok := parsed.(map[string]any); ok {
		if rs, ok := m["results"].([]any); ok && len(rs) > 0 {
			if r0, ok := rs[0].(map[string]any); ok {
				if succ, ok := r0["success"].(bool); ok && !succ {
					e.OK = false
				}
				e.Code, _ = r0["resultCode"].(string)
			}
		}
	}
	s.qaAppend(e)
	if op != "status" {
		qaInventoryForget()
	}
	for k, v := range resp.Header {
		if strings.EqualFold(k, "Content-Length") {
			continue
		}
		w.Header()[k] = v
	}
	w.WriteHeader(resp.StatusCode)
	_, _ = w.Write(out)
}
