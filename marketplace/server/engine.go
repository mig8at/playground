package main

// El motor SIMULADO, en el orden INVERTIDO del marketplace: primero la persona, después las centrales, el perfilamiento
// y el tope de CADA entidad, y recién al final los comercios (cada uno con sus entidades) y sus productos.
//
// Imita la lógica real sin consultar nada (knowledge/lender-profile-rules, knowledge/origination-paths):
//
//  1. Centrales (simuladas): Experian (puntaje, negativos, consultas, antigüedad en el sector, cuotas que ya paga),
//     Ágil Data (ingreso formal, ocupación, continuidad en escalones de 12/6/3/0 meses, edad) y TusDatos (listas).
//     Salen de un hash de la cédula —la misma cédula da siempre lo mismo— o de un perfil de prueba.
//  2. Ingreso con que se evalúa: el formal de Ágil Data o, si da 0, el declarado (como MonthlyIncomeResolver).
//  3. Por entidad, una sola vez aunque esté en varios comercios: primero su política dura (edad, listas, negativos,
//     antigüedad); después sus perfiles en orden, y gana el PRIMERO que la persona cumple.
//  4. Del perfil al tope: capacidad = ingreso − el % que el perfil reserva − las cuotas que ya paga; el tope es N veces
//     la capacidad si el perfil declara multiplicador o, si no, el capital que esa cuota paga a la tasa y el plazo
//     máximo (anualidad). Después se topa con el máximo del perfil y el de la línea, y bajo el mínimo de la línea
//     no hay cupo.
//
// Las líneas (tasa, plazos, mínimo y máximo) y qué entidad tiene cada comercio son las de prod; los perfiles y la
// política dura de cada entidad son INVENTADOS. En la realidad las de riel 0 deciden en su propia página y las de
// riel 1 por su API: acá se simulan igual, para ver la idea completa.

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

// ── lo que contestan las centrales ──

type experian struct {
	Score        int   `json:"score"`
	Negatives12m int   `json:"negatives12m"`
	Consulted6m  int   `json:"consulted6m"`
	SectorMonths int   `json:"sectorMonths"`
	Installments int64 `json:"installments"` // lo que ya paga por mes en otros créditos
}

type agildata struct {
	Income           int64  `json:"income"` // formal; 0 si no cotiza
	Occupation       string `json:"occupation"`
	ContinuityMonths int    `json:"continuityMonths"`
	Age              int    `json:"age"`
}

type tusdatos struct {
	IdentityOK     bool `json:"identityOk"`
	RestrictedList bool `json:"restrictedList"`
}

type bureau struct {
	Experian       experian `json:"experian"`
	AgilData       agildata `json:"agildata"`
	TusDatos       tusdatos `json:"tusdatos"`
	DeclaredIncome int64    `json:"declaredIncome"`
	Income         int64    `json:"income"`       // con el que se evalúa
	IncomeSource   string   `json:"incomeSource"` // agildata · declared
}

// ── la política de una entidad (catalog.json) ──

type creditLine struct {
	Rate  float64 `json:"rate"` // mensual, en %
	Terms []int   `json:"terms"`
	Min   int64   `json:"min"`
	Max   int64   `json:"max"`
}

type hardRules struct {
	MinAge          int  `json:"minAge,omitempty"`
	MaxAge          int  `json:"maxAge,omitempty"`
	MaxNegatives12m *int `json:"maxNegatives12m,omitempty"`
	MinSectorMonths int  `json:"minSectorMonths,omitempty"`
}

type lenderProfile struct {
	Name           string   `json:"name"`
	MinScore       int      `json:"minScore,omitempty"`
	MinIncome      int64    `json:"minIncome,omitempty"`
	MinContinuity  int      `json:"minContinuity,omitempty"`
	MaxConsulted6m int      `json:"maxConsulted6m,omitempty"`
	Occupations    []string `json:"occupations,omitempty"`
	LifePct        float64  `json:"lifePct"`              // % del ingreso que no cuenta como capacidad
	Multiplier     float64  `json:"multiplier,omitempty"` // si está, manda sobre la anualidad
	MaxTerm        int      `json:"maxTerm,omitempty"`
	MaxAmount      int64    `json:"maxAmount,omitempty"`
}

type lenderPolicy struct {
	ID       string          `json:"id"`
	Name     string          `json:"name"`
	Rail     int             `json:"rail"`
	Line     creditLine      `json:"line"`
	Hard     hardRules       `json:"hardRules"`
	Profiles []lenderProfile `json:"profiles"`
}

// ── lo que devuelve ──

type check struct {
	Label  string `json:"label"`
	Rule   string `json:"rule"`
	Value  string `json:"value"`
	Passed bool   `json:"passed"`
}

type entityResult struct {
	LenderID    string   `json:"lenderId"`
	LenderName  string   `json:"lenderName"`
	Rail        int      `json:"rail"`
	Decision    string   `json:"decision"` // approved · rejected
	Reason      string   `json:"reason"`
	Profile     string   `json:"profile,omitempty"`
	Capacity    int64    `json:"capacity,omitempty"`
	MaxAmount   int64    `json:"maxAmount"`
	BindingCap  string   `json:"bindingCap,omitempty"`
	MonthlyRate float64  `json:"monthlyRate"`
	Terms       []int    `json:"terms"`
	MinAmount   int64    `json:"minAmount"`
	Checks      []check  `json:"checks"`
	Merchants   []string `json:"merchants"`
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
	MinAmount    int64   `json:"minAmount,omitempty"`
	MonthlyRate  float64 `json:"monthlyRate,omitempty"`
	Terms        []int   `json:"terms,omitempty"`
}

type evaluation struct {
	Engine        string            `json:"engine"`
	Profile       profile           `json:"profile"`
	Bureau        *bureau           `json:"bureau,omitempty"`
	Entities      []entityResult    `json:"entities,omitempty"`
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

// simulateBureau: lo que contestarían las centrales. Los perfiles de prueba fijan un caso; «auto» lo deriva de la
// cédula, con una edad que sale de la fecha de expedición (se expide a los 18).
func simulateBureau(c client, profileID string) (bureau, string, string) {
	age := 30
	if t, err := time.Parse("2006-01-02", c.IssueDate); err == nil {
		age = 18 + int(time.Since(t).Hours()/24/365.25)
	}
	b := bureau{TusDatos: tusdatos{IdentityOK: true}}
	label := ""
	switch profileID {
	case "good":
		label = "Bueno"
		b.Experian = experian{Score: 820, Negatives12m: 0, Consulted6m: 1, SectorMonths: 96, Installments: 450000}
		b.AgilData = agildata{Income: 6500000, Occupation: "Empleado", ContinuityMonths: 12, Age: age}
		b.DeclaredIncome = 6500000
	case "medium":
		label = "Medio"
		b.Experian = experian{Score: 640, Negatives12m: 0, Consulted6m: 4, SectorMonths: 30, Installments: 380000}
		b.AgilData = agildata{Income: 2600000, Occupation: "Empleado", ContinuityMonths: 6, Age: age}
		b.DeclaredIncome = 2800000
	case "independent":
		label = "Independiente sin aportes"
		b.Experian = experian{Score: 610, Negatives12m: 0, Consulted6m: 2, SectorMonths: 14, Installments: 150000}
		b.AgilData = agildata{Income: 0, Occupation: "Independiente", ContinuityMonths: 0, Age: age}
		b.DeclaredIncome = 2200000
	case "rejected":
		label = "Con negativos"
		b.Experian = experian{Score: 410, Negatives12m: 3, Consulted6m: 9, SectorMonths: 40, Installments: 900000}
		b.AgilData = agildata{Income: 1600000, Occupation: "Empleado", ContinuityMonths: 3, Age: age}
		b.DeclaredIncome = 1800000
	default:
		profileID, label = "auto", "Según la cédula"
		sum := sha256.Sum256([]byte(strings.TrimSpace(c.Document)))
		u := func(i int) uint32 { return binary.BigEndian.Uint32(sum[i : i+4]) }
		score := 300 + int(u(0)%601) // 300 a 900
		neg := 0
		if score < 500 {
			neg = int(u(4) % 4)
		}
		independent := u(8)%4 == 0
		income := int64(1300000 + (u(12)%63)*100000)
		b.Experian = experian{Score: score, Negatives12m: neg, Consulted6m: int(u(16) % 10), SectorMonths: 6 + int(u(20)%120),
			Installments: int64(u(24)%15) * 50000}
		b.DeclaredIncome = income
		if independent {
			b.AgilData = agildata{Income: 0, Occupation: "Independiente", Age: age}
		} else {
			steps := []int{0, 3, 6, 12}
			b.AgilData = agildata{Income: income, Occupation: "Empleado", ContinuityMonths: steps[u(28)%4], Age: age}
		}
	}
	if b.AgilData.Income > 0 {
		b.Income, b.IncomeSource = b.AgilData.Income, "agildata"
	} else {
		b.Income, b.IncomeSource = b.DeclaredIncome, "declared"
	}
	return b, profileID, label
}

// annuityPV: cuánto capital paga una cuota fija a esa tasa mensual y ese plazo.
func annuityPV(payment float64, rate float64, n int) float64 {
	if n <= 0 {
		return 0
	}
	if rate <= 0 {
		return payment * float64(n)
	}
	return payment * (1 - math.Pow(1+rate, -float64(n))) / rate
}

func evaluateLender(l lenderPolicy, b bureau) entityResult {
	r := entityResult{LenderID: l.ID, LenderName: l.Name, Rail: l.Rail, MonthlyRate: l.Line.Rate / 100, Terms: l.Line.Terms, MinAmount: l.Line.Min}
	reject := func(reason string) entityResult { r.Decision, r.Reason = "rejected", reason; return r }

	// 1. la política dura
	if b.TusDatos.RestrictedList {
		r.Checks = append(r.Checks, check{"Listas restrictivas", "no estar", "está", false})
		return reject("Está en listas restrictivas")
	}
	if h := l.Hard; h.MinAge > 0 || h.MaxAge > 0 {
		ok := (h.MinAge == 0 || b.AgilData.Age >= h.MinAge) && (h.MaxAge == 0 || b.AgilData.Age <= h.MaxAge)
		r.Checks = append(r.Checks, check{"Edad", rangeRule(h.MinAge, h.MaxAge), itoa(b.AgilData.Age), ok})
		if !ok {
			return reject("La edad está fuera de la política de la entidad")
		}
	}
	if m := l.Hard.MaxNegatives12m; m != nil {
		ok := b.Experian.Negatives12m <= *m
		r.Checks = append(r.Checks, check{"Negativos 12 meses", "≤ " + itoa(*m), itoa(b.Experian.Negatives12m), ok})
		if !ok {
			return reject("Tiene reportes negativos en los últimos 12 meses")
		}
	}
	if m := l.Hard.MinSectorMonths; m > 0 {
		ok := b.Experian.SectorMonths >= m
		r.Checks = append(r.Checks, check{"Antigüedad en el sector", "≥ " + itoa(m) + " meses", itoa(b.Experian.SectorMonths), ok})
		if !ok {
			return reject("Poca antigüedad en el sector financiero")
		}
	}

	// 2. los perfiles: gana el primero que cumple
	var won *lenderProfile
	for i := range l.Profiles {
		p := &l.Profiles[i]
		fail := ""
		switch {
		case b.Experian.Score < p.MinScore:
			fail = "puntaje " + itoa(b.Experian.Score)
		case b.Income < p.MinIncome:
			fail = "ingreso " + money(b.Income)
		case b.AgilData.ContinuityMonths < p.MinContinuity:
			fail = "continuidad " + itoa(b.AgilData.ContinuityMonths) + " meses"
		case p.MaxConsulted6m > 0 && b.Experian.Consulted6m > p.MaxConsulted6m:
			fail = "consultas " + itoa(b.Experian.Consulted6m)
		case len(p.Occupations) > 0 && !contains(p.Occupations, b.AgilData.Occupation):
			fail = "ocupación " + b.AgilData.Occupation
		}
		value := "cumple"
		if fail != "" {
			value = fail
		}
		r.Checks = append(r.Checks, check{"Perfil " + p.Name, profileRule(*p), value, fail == ""})
		if fail == "" {
			won = p
			break
		}
	}
	if won == nil {
		return reject("Ningún perfil de la entidad la acepta")
	}
	r.Profile = won.Name

	// 3. del perfil al tope
	capacity := float64(b.Income)*(1-won.LifePct/100) - float64(b.Experian.Installments)
	if capacity <= 0 {
		return reject("Perfil " + won.Name + ", pero sin capacidad de pago: sus cuotas actuales se comen el ingreso")
	}
	r.Capacity = int64(capacity)
	amount, binding := 0.0, ""
	if won.Multiplier > 0 {
		amount, binding = capacity*won.Multiplier, "la capacidad × "+strconv.FormatFloat(won.Multiplier, 'f', -1, 64)
	} else {
		term := won.MaxTerm
		if term == 0 && len(l.Line.Terms) > 0 {
			term = l.Line.Terms[len(l.Line.Terms)-1]
		}
		amount, binding = annuityPV(capacity, l.Line.Rate/100, term), "la capacidad a "+itoa(term)+" cuotas"
	}
	if won.MaxAmount > 0 && amount > float64(won.MaxAmount) {
		amount, binding = float64(won.MaxAmount), "el máximo del perfil"
	}
	if l.Line.Max > 0 && amount > float64(l.Line.Max) {
		amount, binding = float64(l.Line.Max), "el máximo de la línea"
	}
	amount = math.Floor(amount/10000) * 10000
	if amount < float64(l.Line.Min) {
		return reject("El cupo (" + money(int64(amount)) + ") no llega al mínimo de la línea (" + money(l.Line.Min) + ")")
	}
	r.MaxAmount, r.BindingCap = int64(amount), binding
	r.Decision, r.Reason = "approved", "Perfil "+won.Name+" · el tope lo pone "+binding
	return r
}

func simulate(c client, profileID string, cat catalog) evaluation {
	b, profileID, label := simulateBureau(c, profileID)
	ev := evaluation{Engine: "sim", Bureau: &b, Evaluated: time.Now().Format(time.RFC3339),
		Profile: profile{ID: profileID, Label: label, Score: b.Experian.Score, Income: b.Income}}
	src := "Ágil Data"
	if b.IncomeSource == "declared" {
		src = "declarado (Ágil Data sin aportes)"
	}
	ev.Steps = append(ev.Steps,
		step{"otp", "Celular verificado", "OTP al " + maskPhone(c.Phone) + " (simulado)", "ok"},
		step{"consent", "Autorización registrada", "Tratamiento de datos y consulta de centrales", "ok"},
		step{"experian", "Experian", "puntaje " + itoa(b.Experian.Score) + " · " + itoa(b.Experian.Negatives12m) + " negativos · " +
			itoa(b.Experian.Consulted6m) + " consultas · paga " + money(b.Experian.Installments) + "/mes", statusOf(b.Experian.Negatives12m == 0)},
		step{"agildata", "Ágil Data", b.AgilData.Occupation + " · ingreso " + money(b.AgilData.Income) + " · " +
			itoa(b.AgilData.ContinuityMonths) + " meses de continuidad · " + itoa(b.AgilData.Age) + " años", statusOf(b.AgilData.Income > 0)},
		step{"tusdatos", "TusDatos", "identidad confirmada · sin listas restrictivas", "ok"},
		step{"income", "Ingreso con que se evalúa", money(b.Income) + " · " + src, "ok"},
	)

	// cada entidad se evalúa UNA vez, aunque esté en varios comercios
	where := map[string][]string{}
	for _, m := range cat.Merchants {
		for _, id := range m.LenderIDs {
			where[id] = append(where[id], m.ID)
		}
	}
	results := map[string]entityResult{}
	for _, l := range cat.Lenders {
		if len(where[l.ID]) == 0 {
			continue
		}
		r := evaluateLender(l, b)
		r.Merchants = where[l.ID]
		results[l.ID] = r
		ev.Entities = append(ev.Entities, r)
		if r.Decision == "approved" {
			ev.Approved++
			if r.MaxAmount > ev.TopAmount {
				ev.TopAmount = r.MaxAmount
			}
		}
	}
	ev.Steps = append(ev.Steps, step{"profiling", "Perfilamiento", itoa(ev.Approved) + " de " + itoa(len(ev.Entities)) +
		" entidades le dan cupo · hasta " + money(ev.TopAmount), statusOf(ev.Approved > 0)})

	// y recién ahora los comercios: cada uno con lo que le dieron SUS entidades
	for _, m := range cat.Merchants {
		for _, id := range m.LenderIDs {
			r, ok := results[id]
			if !ok {
				continue
			}
			ev.Offers = append(ev.Offers, offer{MerchantID: m.ID, MerchantName: m.Name, LenderID: r.LenderID, LenderName: r.LenderName,
				Rail: r.Rail, Decision: r.Decision, Reason: r.Reason, MaxAmount: r.MaxAmount, MinAmount: r.MinAmount,
				MonthlyRate: r.MonthlyRate, Terms: r.Terms})
		}
	}
	ev.Steps = append(ev.Steps, step{"merchants", "Comercios", itoa(len(cat.Merchants)) + " comercios · cada producto con las entidades de su comercio", "ok"})
	return ev
}

func statusOf(ok bool) string {
	if ok {
		return "ok"
	}
	return "warn"
}

func contains(list []string, v string) bool {
	for _, x := range list {
		if strings.EqualFold(x, v) {
			return true
		}
	}
	return false
}

func rangeRule(min, max int) string {
	switch {
	case min > 0 && max > 0:
		return itoa(min) + " a " + itoa(max) + " años"
	case min > 0:
		return "≥ " + itoa(min) + " años"
	default:
		return "≤ " + itoa(max) + " años"
	}
}

func profileRule(p lenderProfile) string {
	var parts []string
	if p.MinScore > 0 {
		parts = append(parts, "puntaje ≥ "+itoa(p.MinScore))
	}
	if p.MinIncome > 0 {
		parts = append(parts, "ingreso ≥ "+money(p.MinIncome))
	}
	if p.MinContinuity > 0 {
		parts = append(parts, "continuidad ≥ "+itoa(p.MinContinuity))
	}
	if p.MaxConsulted6m > 0 {
		parts = append(parts, "consultas ≤ "+itoa(p.MaxConsulted6m))
	}
	if len(p.Occupations) > 0 {
		parts = append(parts, strings.Join(p.Occupations, " o "))
	}
	if len(parts) == 0 {
		return "sin requisitos"
	}
	return strings.Join(parts, " · ")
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
	neg := v < 0
	if neg {
		v = -v
	}
	s := strconv.FormatInt(v, 10)
	var b strings.Builder
	for i, r := range s {
		if i > 0 && (len(s)-i)%3 == 0 {
			b.WriteByte('.')
		}
		b.WriteRune(r)
	}
	if neg {
		return "-$" + b.String()
	}
	return "$" + b.String()
}
