package main

// La regla de tenant y el control del IMEI ocupado (CORE-654, «Regla de tenant» y «Consideraciones de control»), con
// dos casos para armar desde la interfaz:
//
//   - De otro crédito: el IMEI ya es el equipo de otro crédito vigente. El backend lo corta antes de mandar el código y
//     sin llamar a la plataforma (`assertNewImei`, imei_in_use: otro user_request_products con ese IMEI y su crédito
//     activo). Acá esos créditos se simulan con una lista de IMEI.
//   - De otra tenant: el IMEI está enrolado en otra tenant de la plataforma. La consulta se hace con la tenant del
//     crédito, así que no lo ve y la revisión pasa; lo frena la plataforma al enrolar. Que LB One conteste
//     DEVICE_UID_OWNED_BY_OTHER es una HIPÓTESIS del simulador: con la plataforma real no se probó.

import (
	"encoding/json"
	"fmt"
	"math/rand"
	"net/http"
	"sort"
	"time"
)

// randomTestIMEI arma un IMEI válido con un TAC conocido del simulador.
func randomTestIMEI(tac string) string {
	body := tac + fmt.Sprintf("%06d", rand.Intn(1000000))
	sum := 0
	for i := 0; i < 14; i++ {
		d := int(body[13-i] - '0')
		if i%2 == 0 {
			d *= 2
			if d > 9 {
				d -= 9
			}
		}
		sum += d
	}
	return body + fmt.Sprint((10-sum%10)%10)
}

// otherTenant es una tenant conocida que no es la del crédito.
func (s *Server) otherTenant(tenant string) string {
	for _, t := range s.knownTenants() {
		if t != tenant {
			return t
		}
	}
	return ""
}

// tenantsUsed dice con qué tenants se llamó a la plataforma desde un momento (sin el token, que no lleva tenant).
// Con el candado tomado.
func (s *Server) tenantsUsed(since time.Time) (tenants []string, calls int) {
	set := map[string]bool{}
	for _, c := range s.st.Wire {
		if c.At.Before(since) || c.Op == "authorization/token" {
			continue
		}
		calls++
		t := c.Tenant
		if t == "" {
			t = "(sin tenant)"
		}
		set[t] = true
	}
	for t := range set {
		tenants = append(tenants, t)
	}
	sort.Strings(tenants)
	return
}

func (s *Server) rulesAPI(w http.ResponseWriter, r *http.Request, path string) bool {
	if path != "/case" || r.Method != "POST" {
		return false
	}
	var in struct{ Kind, Tenant string }
	_ = json.NewDecoder(r.Body).Decode(&in)
	s.mu.Lock()
	defer s.mu.Unlock()
	switch in.Kind {
	case "other_credit":
		imei := randomTestIMEI("35209632")
		s.st.OtherCredits = append(s.st.OtherCredits, imei)
		s.event(Event{Source: "seed", Op: "other_credit", IMEI: imei, Detail: "el equipo de otro crédito vigente (simulado)"})
		s.save()
		writeJSON(w, 200, map[string]string{"imei": imei, "note": "es el equipo de otro crédito vigente"})
	case "other_tenant":
		other := s.otherTenant(in.Tenant)
		if other == "" {
			writeJSON(w, 409, map[string]string{"error": "no hay otra tenant conocida"})
			return true
		}
		imei := randomTestIMEI("35003246")
		m := modelOf(imei)
		now := time.Now()
		s.st.Devices[imei] = &Device{IMEI: imei, Tenant: other, Enrollment: "enrolled", Manufacturer: m[0], Model: m[1], MarketName: m[2], CreatedAt: now, ChangedAt: now}
		s.event(Event{Source: "seed", Op: "other_tenant", IMEI: imei, Tenant: other, Detail: "enrolado en otra tenant"})
		s.save()
		writeJSON(w, 200, map[string]string{"imei": imei, "tenant": other, "note": "está enrolado en la tenant " + other})
	default:
		writeJSON(w, 400, map[string]string{"error": "esperaba kind: other_credit | other_tenant"})
	}
	return true
}
