package main

// La confirmación del cliente antes del cambio de IMEI, simulada, y la revisión en vivo del IMEI nuevo.
//
// Imita lo que hace el backend (DeviceSwapService::start / confirm): antes de mandar el código revisa que el IMEI nuevo
// tenga 15 dígitos con Luhn y que la plataforma no lo tenga ya enrolado; el código es de 6 dígitos, vence a los 10
// minutos y deja 3 intentos; le llega al titular por WhatsApp y por SMS con el mismo texto que arma el backend. Acá
// el código no sale de la Mac: queda en el buzón de Candado y la interfaz lo muestra en el celular.
//
// ⚠ La consulta sólo dice si el IMEI YA está enrolado. Si se PUEDE enrolar no lo dice nadie hasta enrolarlo (en la
// plataforma real un IMEI que no existe contesta igual que uno libre: medido con los teléfonos de prueba).

import (
	"crypto/rand"
	"encoding/json"
	"fmt"
	"math/big"
	mrand "math/rand"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const (
	otpTTL         = 10 * time.Minute
	otpMaxAttempts = 3
)

// OTPChallenge es el pedido de cambio esperando el código del cliente (pending_otp en el backend).
type OTPChallenge struct {
	Tenant    string    `json:"tenant"`
	Old       string    `json:"old"`
	New       string    `json:"new"`
	Code      string    `json:"code"` // en claro: es un laboratorio y el código igual se ve en el celular
	SentAt    time.Time `json:"sentAt"`
	ExpiresAt time.Time `json:"expiresAt"`
	Attempts  int       `json:"attempts"` // los equivocados
	// Cuándo lo validó el cliente y el texto que se le mandó, sin el código (para el registro del cambio).
	ConfirmedAt *time.Time `json:"confirmedAt,omitempty"`
	Message     string     `json:"message"`
	// pending · confirmed · failed (se acabaron los intentos) · expired
	Status string `json:"status"`
}

// public es lo que ve la interfaz: sin el código.
func (o *OTPChallenge) public() map[string]any {
	if o == nil {
		return nil
	}
	return map[string]any{"tenant": o.Tenant, "old": o.Old, "new": o.New, "sentAt": o.SentAt, "expiresAt": o.ExpiresAt,
		"attemptsLeft": otpMaxAttempts - o.Attempts, "status": o.Status}
}

// imeiCheck revisa el IMEI nuevo como lo hace el backend antes de mandar el código.
type imeiCheck struct {
	OK     bool   `json:"ok"`
	Reason string `json:"reason"`
	Name   string `json:"name,omitempty"`
	Call   *Call  `json:"call,omitempty"`
}

func (s *Server) checkNewIMEI(tenant, old, imei string) imeiCheck {
	if len(imei) != 15 {
		return imeiCheck{Reason: "tiene que tener 15 dígitos"}
	}
	if !luhnOK(imei) {
		return imeiCheck{Reason: "el último dígito no cuadra (Luhn): revisá que esté bien copiado"}
	}
	if imei == old {
		return imeiCheck{Reason: "es el mismo IMEI que tiene hoy el crédito"}
	}
	// Como el backend (imei_in_use): se mira en la base antes de preguntarle a la plataforma.
	s.mu.Lock()
	taken := false
	for _, x := range s.st.OtherCredits {
		taken = taken || x == imei
	}
	s.mu.Unlock()
	if taken {
		return imeiCheck{Reason: "ya está asociado a otro crédito vigente"}
	}
	// Tarda lo que tarda la consulta real: la demora la pone la plataforma simulada (wire.go).
	c := s.callGateway("GET", "/devices/status?deviceIds="+url.QueryEscape(imei), tenant, nil)
	if c.Error != "" {
		return imeiCheck{Reason: "la plataforma de bloqueo no contesta", Call: c}
	}
	if !c.OK {
		return imeiCheck{Reason: fmt.Sprintf("la plataforma respondió HTTP %d %s", c.Status, c.Code), Call: c}
	}
	found, enrolled, _, name := statusOf(c)
	if found && enrolled {
		return imeiCheck{Reason: "ya está enrolado en la tenant del crédito", Name: name, Call: c}
	}
	// Una tenant que no es la del crédito no se ve (decisión de Miguel, 2026-12-04: Candado no avisa lo que el backend
	// no puede saber). Si el IMEI es de otra, lo dice la plataforma al enrolar.
	return imeiCheck{OK: true, Reason: "no está enrolado en la tenant del crédito (" + tenant + "): se puede pedir el cambio", Call: c}
}

func randomCode() string {
	n, err := rand.Int(rand.Reader, big.NewInt(900000))
	if err != nil {
		return fmt.Sprintf("%06d", time.Now().UnixNano()%900000+100000)
	}
	return fmt.Sprintf("%06d", n.Int64()+100000)
}

// deliver deja el mensaje en el buzón como si hubiera salido por ese canal. Con el candado tomado.
func (s *Server) deliver(kind, text string) {
	s.st.Seq++
	s.st.Messages = append(s.st.Messages, Message{Seq: s.st.Seq, At: time.Now(), Method: "POST", Path: "/candado/otp",
		To: "el celular del titular", Kind: kind, Text: text})
	if len(s.st.Messages) > 200 {
		s.st.Messages = s.st.Messages[len(s.st.Messages)-200:]
	}
	s.event(Event{Source: "message", Op: "message", Detail: kind + " al titular: código del cambio de equipo"})
}

func (s *Server) otpAPI(w http.ResponseWriter, r *http.Request, path string) bool {
	switch {
	case path == "/imei-credits" && r.Method == "POST":
		// El primer paso de la revisión: buscar el IMEI en los créditos de Creditop, en la base, como el backend
		// (imei_in_use). Tarda lo de un pedido al backend: 300 ms ±20 %, SUPUESTO (no se midió).
		var in struct{ IMEI string }
		_ = json.NewDecoder(r.Body).Decode(&in)
		time.Sleep(time.Duration(240+mrand.Intn(121)) * time.Millisecond)
		s.mu.Lock()
		taken := false
		for _, x := range s.st.OtherCredits {
			taken = taken || x == in.IMEI
		}
		s.mu.Unlock()
		writeJSON(w, 200, map[string]bool{"taken": taken})

	case path == "/imei-check" && r.Method == "POST":
		var in struct{ Tenant, Old, IMEI string }
		_ = json.NewDecoder(r.Body).Decode(&in)
		writeJSON(w, 200, s.checkNewIMEI(in.Tenant, in.Old, in.IMEI))

	case path == "/otp" && r.Method == "POST":
		// Pedir el cambio: revisar el IMEI nuevo y mandarle el código al titular.
		var in struct{ Tenant, Old, New string }
		_ = json.NewDecoder(r.Body).Decode(&in)
		chk := s.checkNewIMEI(in.Tenant, in.Old, in.New)
		if !chk.OK {
			writeJSON(w, 409, map[string]any{"error": "IMEI nuevo: " + chk.Reason})
			return true
		}
		s.mu.Lock()
		oldName := "actual"
		if d := s.st.Devices[in.Old]; d != nil && d.MarketName != "" {
			oldName = d.MarketName
		}
		code := randomCode()
		now := time.Now()
		s.st.OTP = &OTPChallenge{Tenant: in.Tenant, Old: in.Old, New: in.New, Code: code, SentAt: now, ExpiresAt: now.Add(otpTTL), Status: "pending"}
		// El mismo texto que arma el backend.
		text := fmt.Sprintf("Continúa con tu solicitud de cambio de dispositivo. Ingresa el código %s para avanzar con el proceso de cambio de tu dispositivo %s al IMEI terminado en %s.",
			code, oldName, in.New[len(in.New)-4:])
		s.st.OTP.Message = strings.Replace(text, code, "******", 1)
		s.deliver("whatsapp", text)
		s.deliver("sms", text)
		s.save()
		out := s.st.OTP.public()
		s.mu.Unlock()
		writeJSON(w, 200, out)

	case path == "/otp/confirm" && r.Method == "POST":
		var in struct{ Code string }
		_ = json.NewDecoder(r.Body).Decode(&in)
		s.mu.Lock()
		defer s.mu.Unlock()
		o := s.st.OTP
		switch {
		case o == nil || o.Status != "pending":
			writeJSON(w, 409, map[string]string{"error": "no hay un código esperando: pedí el cambio de nuevo"})
			return true
		case time.Now().After(o.ExpiresAt):
			o.Status = "expired"
			s.save()
			writeJSON(w, 410, map[string]any{"error": "el código venció: pedí el cambio de nuevo", "otp": o.public()})
			return true
		}
		if in.Code != o.Code {
			o.Attempts++
			if o.Attempts >= otpMaxAttempts {
				o.Status = "failed"
			}
			s.event(Event{Source: "message", Op: "otp", Detail: fmt.Sprintf("código equivocado (%d de %d)", o.Attempts, otpMaxAttempts)})
			s.save()
			msg := fmt.Sprintf("código equivocado: quedan %d intentos", otpMaxAttempts-o.Attempts)
			if o.Status == "failed" {
				msg = "código equivocado tres veces: el pedido se cerró, pedí el cambio de nuevo"
			}
			writeJSON(w, 422, map[string]any{"error": msg, "otp": o.public()})
			return true
		}
		o.Status = "confirmed"
		now := time.Now()
		o.ConfirmedAt = &now
		s.event(Event{Source: "message", Op: "otp", Detail: "el cliente confirmó el cambio con su código"})
		s.save()
		writeJSON(w, 200, o.public())

	case path == "/otp" && r.Method == "DELETE":
		s.mu.Lock()
		s.st.OTP = nil
		s.save()
		s.mu.Unlock()
		writeJSON(w, 200, map[string]bool{"ok": true})

	default:
		return false
	}
	return true
}
