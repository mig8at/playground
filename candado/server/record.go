package main

// El registro del cambio para auditoría, como lo pide CORE-654 («Trazabilidad y auditoría»), y la revalidación del
// crédito después del código. Sólo para un cambio pedido con el código del cliente (otp.go): el ensayo suelto no lo arma.

import (
	"fmt"
	"time"
)

// SwapRecord es un cambio de equipo con todo lo que la historia pide guardar (en el backend, una fila de device_swaps).
type SwapRecord struct {
	Seq            int        `json:"seq"`
	Credit         string     `json:"credit"`
	OldIMEI        string     `json:"oldImei"`
	NewIMEI        string     `json:"newImei"`
	OldProduct     string     `json:"oldProduct"`
	NewProduct     string     `json:"newProduct"`
	Tenant         string     `json:"tenant"`
	RequestedAt    time.Time  `json:"requestedAt"`
	OTPValidatedAt *time.Time `json:"otpValidatedAt,omitempty"`
	OTPChannels    []string   `json:"otpChannels"`
	OTPMessage     string     `json:"otpMessage"` // sin el código, como lo guarda el backend
	OTPResult      string     `json:"otpResult"`
	Actor          string     `json:"actor"`
	ReleaseResult  string     `json:"releaseResult"`
	EnrollResult   string     `json:"enrollResult"`
	EffectiveAt    *time.Time `json:"effectiveAt,omitempty"`
	// completed · release_pending · failed (no se hizo nada o se deshizo) · inconsistent
	Status string `json:"status"`
	// La regla de tenant: con qué tenants se llamó a la plataforma durante el cambio.
	TenantsUsed []string `json:"tenantsUsed"`
	TenantCalls int      `json:"tenantCalls"`
	Outcome     string   `json:"outcome"`
}

// revalidate es el primer paso después del código: el crédito sigue con el IMEI y la tenant con los que se pidió el
// cambio, y el código que se validó es el de este cambio. Con el candado tomado. Devuelve el motivo si no.
func (s *Server) revalidate(in SwapInput) string {
	o := s.st.OTP
	switch {
	case o == nil || o.Status != "confirmed":
		return "no hay un código validado para este cambio"
	case o.Old != in.Old || o.New != in.New || o.Tenant != in.Tenant:
		return "el código se validó para otro cambio"
	case s.st.Focus != in.Old:
		return "el crédito ya no tiene el IMEI con que se pidió el cambio"
	}
	if d := s.st.Devices[in.Old]; d == nil || d.Tenant != in.Tenant {
		return "el IMEI actual ya no está en la tenant del crédito"
	}
	return ""
}

// stepResult resume cómo le fue a un paso del ensayo para el registro, o «no llegó».
func stepResult(steps []Step, name string) string {
	for _, st := range steps {
		if st.Name == name && st.Kind != "compensation" {
			mark := "bien"
			if !st.OK {
				mark = "falló"
			}
			if st.Call != nil && st.Call.Status != 0 {
				return fmt.Sprintf("%s · HTTP %d%s · %s", mark, st.Call.Status, codeSuffix(st.Call.Code), st.Note)
			}
			return mark + " · " + st.Note
		}
	}
	return "no llegó"
}

func codeSuffix(c string) string {
	if c == "" {
		return ""
	}
	return " " + c
}

// record arma y guarda el registro del cambio con el código ya consumido. Con el candado tomado.
func (s *Server) record(in SwapInput, res *SwapResult) {
	o := s.st.OTP
	if o == nil {
		return
	}
	product := func(imei string) string {
		if d := s.st.Devices[imei]; d != nil && d.MarketName != "" {
			return d.MarketName
		}
		return modelOf(imei)[2]
	}
	r := SwapRecord{Credit: "el celular de la izquierda (crédito simulado)", OldIMEI: in.Old, NewIMEI: in.New,
		OldProduct: product(in.Old), NewProduct: product(in.New), Tenant: in.Tenant, RequestedAt: o.SentAt,
		OTPValidatedAt: o.ConfirmedAt, OTPChannels: []string{"whatsapp", "sms"}, OTPMessage: o.Message,
		Actor:         "operador de Candado (local; en el backoffice, el usuario de staff que lo pidió y confirmó)",
		EnrollResult:  stepResult(res.Steps, "Enrolar el IMEI nuevo"),
		ReleaseResult: stepResult(res.Steps, "Desenrolar el IMEI actual"),
		Outcome:       res.Outcome}
	r.TenantsUsed, r.TenantCalls = s.tenantsUsed(o.SentAt)
	r.OTPResult = "válido"
	if o.Attempts > 0 {
		r.OTPResult = fmt.Sprintf("válido, después de %d intento(s) equivocado(s)", o.Attempts)
	}
	saved := false
	for _, st := range res.Steps {
		if st.Name == "Guardar el cambio en la base" && st.OK {
			saved = true
		}
	}
	switch {
	case saved && res.OK && stepResult(res.Steps, "Desenrolar el IMEI actual")[:4] == "bien":
		r.Status = "completed"
	case saved && res.OK:
		r.Status = "release_pending"
	case saved:
		r.Status = "inconsistent"
	default:
		r.Status = "failed"
	}
	if saved {
		now := time.Now()
		r.EffectiveAt = &now
	}
	s.st.Seq++
	r.Seq = s.st.Seq
	s.st.Swaps = append(s.st.Swaps, r)
	if len(s.st.Swaps) > 50 {
		s.st.Swaps = s.st.Swaps[len(s.st.Swaps)-50:]
	}
	// El código ya se usó: otro cambio pide otro.
	s.st.OTP = nil
	cp := r
	res.Record = &cp
}
