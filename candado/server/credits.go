package main

// Los créditos con equipo de una base (local o qa), para elegir sobre cuál ensayar el cambio de IMEI.
//
// Se leen por `bin/pg sql` (sólo lectura). «Listo» quiere decir lo mismo que en el backend del cambio
// (`DeviceSwapService::context` de CORE-654): crédito vigente, entidad de path IMEI, con IMEI, comercio con tenant de
// Trustonic y sin un bloqueo en vuelo. En local se agrega una condición de Candado: que el IMEI esté enrolado en el
// LB One simulado, porque si no el cambio falla con «el equipo actual no está enrolado». `adopt` lo inscribe.
//
// qa es SÓLO LECTURA: ahí el gateway le habla al LB One real con teléfonos físicos y liberar es irreversible.
// Ninguna escritura de Candado acepta qa.

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
)

type Credit struct {
	UserRequestID int64  `json:"userRequestId"`
	AlliedID      int64  `json:"alliedId"`
	Allied        string `json:"allied"`
	IMEI          string `json:"imei"`
	Device        string `json:"device"`
	HasTenant     bool   `json:"hasTenant"`
	LockStatus    string `json:"lockStatus,omitempty"` // el bloqueo abierto en `device_locks`, si hay
	LastSwap      string `json:"lastSwap,omitempty"`   // el estado del último cambio en `device_swaps`, si hay
	Tenant        string `json:"tenant,omitempty"`     // local: el alias con que lo ve Candado (local-<id>)
	InCandado     string `json:"inCandado,omitempty"`  // local: el estado del IMEI en el LB One simulado
	ValidIMEI     bool   `json:"validImei"`            // 15 dígitos con Luhn: si no, el gateway real lo rechaza
	Ready         bool   `json:"ready"`
	Reason        string `json:"reason,omitempty"` // por qué no está listo
}

var digitsOnly = regexp.MustCompile(`[^0-9]`)

type creditCache struct {
	mu   sync.Mutex
	at   map[string]time.Time
	rows map[string][]Credit
}

var credits = &creditCache{at: map[string]time.Time{}, rows: map[string][]Credit{}}

func repoRoot() string {
	if r := os.Getenv("CANDADO_ROOT"); r != "" {
		return r
	}
	wd, _ := os.Getwd()
	return wd
}

// pgRows corre una consulta de sólo lectura por `bin/pg` y devuelve sus filas.
func pgRows(target, query string) ([]map[string]any, error) {
	cmd := exec.Command(filepath.Join(repoRoot(), "bin", "pg"), "sql", "--target", target, "--json", "--query", query)
	cmd.Dir = repoRoot()
	out, err := cmd.Output()
	if err != nil {
		msg := err.Error()
		if ee, ok := err.(*exec.ExitError); ok && len(ee.Stderr) > 0 {
			msg = strings.TrimSpace(string(ee.Stderr))
		}
		return nil, fmt.Errorf("bin/pg sql --target %s: %s", target, msg)
	}
	var doc struct {
		Rows []map[string]any `json:"rows"`
	}
	if err := json.Unmarshal(out, &doc); err != nil {
		return nil, fmt.Errorf("bin/pg sql: respuesta inesperada: %v", err)
	}
	return doc.Rows, nil
}

func str(v any) string {
	if v == nil {
		return ""
	}
	return strings.TrimSpace(fmt.Sprint(v))
}

func num(v any) int64 {
	var n int64
	fmt.Sscan(str(v), &n)
	return n
}

// fetchCredits lee los créditos con equipo de la base, los últimos 40 (o los que coinciden con la búsqueda).
func fetchCredits(target, search string) ([]Credit, error) {
	filter := ""
	if q := digitsOnly.ReplaceAllString(search, ""); q != "" {
		filter = fmt.Sprintf(" AND (ur.id = %s OR p.imei LIKE '%%%s%%')", q, q)
	}
	query := `SELECT ur.id AS ureq, ur.allied_id AS allied_id, a.name AS allied, p.imei AS imei, pr.name AS device,
  (a.trustonic_tenant_key IS NOT NULL AND a.trustonic_tenant_key <> '') AS has_tenant,
  (SELECT dl.status FROM device_locks dl WHERE dl.user_request_product_id = p.id
     AND dl.status IN ('pending','locked','unlock_failed','pending_release') ORDER BY dl.id DESC LIMIT 1) AS lock_status
FROM user_request_products p
JOIN user_requests ur ON ur.id = p.user_request_id
JOIN lenders l ON l.id = ur.lender_id
JOIN paths pa ON pa.id = l.path_id AND pa.name = 'IMEI'
JOIN allieds a ON a.id = ur.allied_id
LEFT JOIN products pr ON pr.id = p.product_id
WHERE p.imei IS NOT NULL AND p.imei <> ''
  AND EXISTS (SELECT 1 FROM creditop_x_requests_history h WHERE h.user_request_id = ur.id AND h.status = 1)` + filter + `
ORDER BY ur.id DESC LIMIT 40`
	rows, err := pgRows(target, query)
	if err != nil {
		return nil, err
	}
	out := make([]Credit, 0, len(rows))
	ids := []string{}
	for _, r := range rows {
		c := Credit{UserRequestID: num(r["ureq"]), AlliedID: num(r["allied_id"]), Allied: str(r["allied"]),
			IMEI: str(r["imei"]), Device: str(r["device"]), HasTenant: str(r["has_tenant"]) == "1" || str(r["has_tenant"]) == "true",
			LockStatus: str(r["lock_status"])}
		out = append(out, c)
		ids = append(ids, fmt.Sprint(c.UserRequestID))
	}
	// El último cambio de cada uno, si la base ya tiene `device_swaps` (en qa todavía no: se ignora el error).
	if len(ids) > 0 {
		if swaps, err := pgRows(target, `SELECT s.user_request_id AS ureq, s.status AS status FROM device_swaps s
WHERE s.id IN (SELECT MAX(id) FROM device_swaps WHERE user_request_id IN (`+strings.Join(ids, ",")+`) GROUP BY user_request_id)`); err == nil {
			last := map[int64]string{}
			for _, r := range swaps {
				last[num(r["ureq"])] = str(r["status"])
			}
			for i := range out {
				out[i].LastSwap = last[out[i].UserRequestID]
			}
		}
	}
	return out, nil
}

// credits completa la lectura de la base con lo que sabe Candado (sólo en local) y decide si está listo.
func (s *Server) credits(target, search string, fresh bool) ([]Credit, error) {
	key := target + "|" + search
	credits.mu.Lock()
	cached, ok := credits.rows[key]
	if ok && !fresh && time.Since(credits.at[key]) < 20*time.Second {
		credits.mu.Unlock()
	} else {
		credits.mu.Unlock()
		rows, err := fetchCredits(target, search)
		if err != nil {
			return nil, err
		}
		credits.mu.Lock()
		credits.rows[key], credits.at[key] = rows, time.Now()
		credits.mu.Unlock()
		cached = rows
	}

	out := make([]Credit, len(cached))
	copy(out, cached)
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range out {
		c := &out[i]
		c.ValidIMEI = luhnOK(c.IMEI)
		switch {
		case !c.ValidIMEI:
			c.Reason = "el IMEI no pasa Luhn (lo armó el harness antes del 2026-12-02): el gateway real lo rechaza"
		case !c.HasTenant:
			c.Reason = "el comercio no tiene tenant de Trustonic"
		case c.LockStatus == "pending" || c.LockStatus == "pending_release":
			c.Reason = "hay una operación de bloqueo en vuelo (" + c.LockStatus + ")"
		}
		if target == "local" {
			c.Tenant = fmt.Sprintf("local-%d", c.AlliedID)
			d := s.st.Devices[c.IMEI]
			switch {
			case d == nil:
				c.InCandado = "no está"
				if c.Reason == "" {
					c.Reason = "el IMEI no está en Candado: «Traer a Candado» lo inscribe"
				}
			case d.Enrollment == "released":
				c.InCandado = describe(d)
				if c.Reason == "" {
					c.Reason = "en Candado el equipo está desenrolado"
				}
			default:
				c.InCandado = describe(d)
			}
			if c.Reason == "" && c.HasTenant && !s.isTenant(c.Tenant) {
				c.Reason = "la tenant del comercio no está en el gateway de Candado: reiniciá Candado"
			}
		}
		c.Ready = c.Reason == ""
	}
	return out, nil
}

// adopt inscribe en el LB One simulado el IMEI de un crédito local, con la tenant (alias) de su comercio, y
// bloqueado si la base tiene un bloqueo abierto. Sólo local.
func (s *Server) adopt(ureq int64) (*Device, error) {
	rows, err := fetchCredits("local", fmt.Sprint(ureq))
	if err != nil {
		return nil, err
	}
	var c *Credit
	for i := range rows {
		if rows[i].UserRequestID == ureq {
			c = &rows[i]
			break
		}
	}
	if c == nil {
		return nil, fmt.Errorf("el crédito %d no está entre los créditos vigentes con equipo de la base local", ureq)
	}
	if !luhnOK(c.IMEI) {
		return nil, fmt.Errorf("el IMEI %s del crédito no pasa Luhn: el gateway real lo rechazaría", c.IMEI)
	}
	tenant := fmt.Sprintf("local-%d", c.AlliedID)
	if !s.isTenant(tenant) {
		return nil, fmt.Errorf("la tenant del comercio %d no está en el gateway de Candado: reiniciá Candado", c.AlliedID)
	}
	locked := c.LockStatus == "locked" || c.LockStatus == "unlock_failed"

	s.mu.Lock()
	defer s.mu.Unlock()
	before := describe(s.st.Devices[c.IMEI])
	m := modelOf(c.IMEI)
	now := time.Now()
	d := &Device{IMEI: c.IMEI, Tenant: tenant, Enrollment: "enrolled", Locked: locked, Manufacturer: m[0], Model: m[1],
		MarketName: m[2], CreatedAt: now, ChangedAt: now}
	if c.Device != "" {
		d.MarketName = c.Device
	}
	s.st.Devices[c.IMEI] = d
	s.event(Event{Source: "seed", Op: "adopt", IMEI: c.IMEI, Tenant: tenant, Before: before, After: describe(d),
		Detail: fmt.Sprintf("traído del crédito local %d", ureq)})
	s.save()
	return d, nil
}

func (s *Server) creditsAPI(w http.ResponseWriter, r *http.Request, path string) bool {
	switch {
	case path == "/credits" && r.Method == http.MethodGet:
		target := r.URL.Query().Get("target")
		if target != "qa" {
			target = "local"
		}
		list, err := s.credits(target, r.URL.Query().Get("q"), r.URL.Query().Get("fresh") == "1")
		if err != nil {
			writeJSON(w, 502, map[string]string{"error": err.Error(), "target": target})
			return true
		}
		ready := 0
		for _, c := range list {
			if c.Ready {
				ready++
			}
		}
		writeJSON(w, 200, map[string]any{"target": target, "readOnly": target == "qa", "credits": list, "ready": ready})
		return true
	case path == "/credits/adopt" && r.Method == http.MethodPost:
		var in struct {
			UserRequestID int64  `json:"userRequestId"`
			Target        string `json:"target"`
		}
		_ = json.NewDecoder(r.Body).Decode(&in)
		if in.Target != "" && in.Target != "local" {
			writeJSON(w, 403, map[string]string{"error": "qa es sólo lectura: Candado no escribe nada en qa"})
			return true
		}
		d, err := s.adopt(in.UserRequestID)
		if err != nil {
			writeJSON(w, 400, map[string]string{"error": err.Error()})
			return true
		}
		writeJSON(w, 200, d)
		return true
	}
	return false
}
