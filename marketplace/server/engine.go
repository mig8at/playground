package main

// El motor SIMULADO: imita el tramo común con políticas de prueba. No consulta ninguna central ni ningún
// backend; el puntaje y el ingreso salen del documento (siempre el mismo para la misma cédula) o del perfil
// de prueba que se elija.

import (
	"crypto/sha256"
	"encoding/binary"
	"math"
	"net/mail"
	"regexp"
	"strconv"
	"strings"
	"time"
)

type client struct {
	FirstName  string `json:"firstName"`
	LastName   string `json:"lastName"`
	Document   string `json:"document"`
	IssueDate  string `json:"issueDate"`
	Email      string `json:"email"`
	Phone      string `json:"phone"`
	Authorized bool   `json:"authorized"`
}

type evaluateRequest struct {
	Client  client `json:"client"`
	Profile string `json:"profile"`
	Engine  string `json:"engine"`
	Target  string `json:"target"`
}

type profile struct {
	ID     string `json:"id"`
	Label  string `json:"label"`
	Score  int    `json:"score"`
	Income int64  `json:"income"`
}

type step struct {
	ID     string `json:"id"`
	Label  string `json:"label"`
	Detail string `json:"detail"`
	Status string `json:"status"` // ok · warn · bad
}

type offer struct {
	MerchantID   string  `json:"merchantId"`
	MerchantName string  `json:"merchantName"`
	LenderID     string  `json:"lenderId"`
	LenderName   string  `json:"lenderName"`
	Rail         int     `json:"rail"`
	Decision     string  `json:"decision"` // approved · rejected · own_flow · unknown
	Reason       string  `json:"reason"`
	MaxAmount    int64   `json:"maxAmount"`
	MonthlyRate  float64 `json:"monthlyRate,omitempty"`
	Terms        []int   `json:"terms,omitempty"`
}

type evaluation struct {
	Engine        string            `json:"engine"`
	Profile       profile           `json:"profile"`
	Steps         []step            `json:"steps"`
	Offers        []offer           `json:"offers"`
	Approved      int               `json:"approved"`
	TopAmount     int64             `json:"topAmount"`
	Evaluated     string            `json:"evaluated"`
	Warnings      []string          `json:"warnings,omitempty"`
	Target        string            `json:"target,omitempty"`
	Source        string            `json:"source,omitempty"`
	MerchantNames map[string]string `json:"merchantNames,omitempty"`
}

var (
	digits = regexp.MustCompile(`^\d+$`)
	// celular colombiano: 10 dígitos que empiezan por 3
	mobile = regexp.MustCompile(`^3\d{9}$`)
)

func (c client) validate() map[string]string {
	p := map[string]string{}
	if strings.TrimSpace(c.FirstName) == "" {
		p["firstName"] = "Escribí el nombre"
	}
	if strings.TrimSpace(c.LastName) == "" {
		p["lastName"] = "Escribí los apellidos"
	}
	if d := strings.TrimSpace(c.Document); !digits.MatchString(d) || len(d) < 6 || len(d) > 10 {
		p["document"] = "La cédula va sólo con números, entre 6 y 10"
	}
	if t, err := time.Parse("2006-01-02", c.IssueDate); err != nil {
		p["issueDate"] = "Elegí la fecha de expedición"
	} else if t.After(time.Now()) {
		p["issueDate"] = "La fecha de expedición no puede ser futura"
	}
	if a, err := mail.ParseAddress(strings.TrimSpace(c.Email)); err != nil || a.Address != strings.TrimSpace(c.Email) {
		p["email"] = "El correo no es válido"
	}
	if !mobile.MatchString(strings.TrimSpace(c.Phone)) {
		p["phone"] = "El celular son 10 dígitos y empieza por 3"
	}
	if !c.Authorized {
		p["authorized"] = "Sin la autorización no se consultan las centrales"
	}
	return p
}

// profileFor: el perfil de prueba elegido o, en «auto», uno derivado del documento.
func profileFor(document, id string) profile {
	switch id {
	case "good":
		return profile{ID: "good", Label: "Bueno", Score: 780, Income: 6500000}
	case "medium":
		return profile{ID: "medium", Label: "Medio", Score: 610, Income: 2800000}
	case "rejected":
		return profile{ID: "rejected", Label: "Rechazado", Score: 430, Income: 1300000}
	}
	sum := sha256.Sum256([]byte(strings.TrimSpace(document)))
	a := binary.BigEndian.Uint32(sum[0:4])
	b := binary.BigEndian.Uint32(sum[4:8])
	score := 380 + int(a%481)                // 380 a 860
	income := int64(1300000 + (b%63)*100000) // 1,3 a 7,5 millones
	return profile{ID: "auto", Label: "Según la cédula", Score: score, Income: income}
}

func simulate(c client, profileID string, cat catalog) evaluation {
	p := profileFor(c.Document, profileID)
	ev := evaluation{Engine: "sim", Profile: p, Evaluated: time.Now().Format(time.RFC3339)}
	ev.Steps = append(ev.Steps,
		step{"otp", "Celular verificado", "OTP al " + maskPhone(c.Phone) + " (simulado)", "ok"},
		step{"consent", "Autorización registrada", "Tratamiento de datos y consulta de centrales", "ok"},
		step{"bureaus", "Centrales consultadas", "Puntaje " + itoa(p.Score) + " · ingreso " + money(p.Income) + " (simulado)", "ok"},
	)

	lenders := 0
	for _, m := range cat.Merchants {
		lenders += len(m.Lenders)
	}
	ev.Steps = append(ev.Steps, step{"listing", "Listado de entidades", itoa(lenders) + " entidades en " + itoa(len(cat.Merchants)) + " comercios", "ok"})

	for _, m := range cat.Merchants {
		for _, l := range m.Lenders {
			o := offer{MerchantID: m.ID, MerchantName: m.Name, LenderID: l.ID, LenderName: l.Name, Rail: l.Rail,
				MonthlyRate: l.MonthlyRate, Terms: l.Terms}
			switch {
			case l.Rail == 0 || l.Rail == 1:
				o.Decision, o.Reason = "own_flow", "La entidad decide en su propio flujo: no hay cupo antes de elegirla"
			case p.Score < l.MinScore:
				o.Decision, o.Reason = "rejected", "El puntaje no llega al mínimo de la política ("+itoa(l.MinScore)+")"
			default:
				span := float64(900 - l.MinScore)
				factor := 0.6 + 0.4*float64(p.Score-l.MinScore)/span
				amount := math.Min(float64(l.MaxAmount), float64(p.Income)*l.IncomeMultiple*factor)
				o.MaxAmount = int64(amount/100000) * 100000
				o.Decision, o.Reason = "approved", "Cupo por ingreso y puntaje, con el tope de la entidad"
				ev.Approved++
				if o.MaxAmount > ev.TopAmount {
					ev.TopAmount = o.MaxAmount
				}
			}
			ev.Offers = append(ev.Offers, o)
		}
	}
	status, detail := "ok", itoa(ev.Approved)+" de "+itoa(len(ev.Offers))+" entidades con cupo"
	if ev.Approved == 0 {
		status = "bad"
	}
	ev.Steps = append(ev.Steps, step{"preapproval", "Preaprobación por entidad", detail, status})
	return ev
}

func itoa(n int) string { return strconv.Itoa(n) }

func lastDigits(s string, n int) string {
	s = strings.TrimSpace(s)
	if len(s) <= n {
		return s
	}
	return s[len(s)-n:]
}

func maskPhone(p string) string { return "··· " + lastDigits(p, 4) }

// money: pesos colombianos con punto de miles.
func money(v int64) string {
	s := strconv.FormatInt(v, 10)
	var b strings.Builder
	for i, r := range s {
		if i > 0 && (len(s)-i)%3 == 0 {
			b.WriteByte('.')
		}
		b.WriteRune(r)
	}
	return "$" + b.String()
}
