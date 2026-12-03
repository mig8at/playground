package main

// LAS REGLAS: «avisame cuando…». Escuchan los eventos de la memoria (una venta, una primera venta, una solicitud) o
// miran una métrica (un umbral). Cuando se cumplen, avisan por Cockpit (`lib/notice`) y dejan un evento `rule.fired`.
// Se guardan en tempo/.data/rules.json: sobreviven a un reinicio, y lo que ya avisó no vuelve a avisar.

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

// Rule: qué mirar y sobre quién.
type Rule struct {
	ID       string    `json:"id"`
	Name     string    `json:"name"`
	When     string    `json:"when"`               // first_sale · sale · request · threshold
	Lender   string    `json:"lender,omitempty"`   // parte del nombre de la entidad, sin importar mayúsculas
	Merchant string    `json:"merchant,omitempty"` // parte del nombre del comercio
	Metric   string    `json:"metric,omitempty"`   // para threshold: una de metricNames
	Value    float64   `json:"value,omitempty"`    // para threshold: avisa al llegar a este valor (una vez por día)
	Once     bool      `json:"once,omitempty"`     // se apaga sola después de cumplirse
	Enabled  bool      `json:"enabled"`
	Created  time.Time `json:"created"`
	Fired    []Firing  `json:"fired,omitempty"`   // las últimas 20
	LastDay  string    `json:"lastDay,omitempty"` // threshold: el día en que ya avisó
}

// Firing: una vez que se cumplió.
type Firing struct {
	At   time.Time `json:"at"`
	Text string    `json:"text"`
}

var ruleKinds = map[string]string{
	"first_sale": "primera venta",
	"sale":       "cada venta",
	"request":    "cada solicitud",
	"threshold":  "una métrica llega a un valor",
}

type rules struct {
	mu   sync.Mutex
	path string
	list []*Rule
}

func openRules(dir string) (*rules, error) {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	rs := &rules{path: filepath.Join(dir, "rules.json")}
	b, err := os.ReadFile(rs.path)
	if err == nil {
		if err := json.Unmarshal(b, &rs.list); err != nil {
			return nil, fmt.Errorf("tempo/.data/rules.json no se puede leer: %w", err)
		}
	} else if !os.IsNotExist(err) {
		return nil, err
	}
	return rs, nil
}

// save escribe el archivo entero (a un temporal y después renombra: nunca queda a medias).
func (rs *rules) save() error {
	b, err := json.MarshalIndent(rs.list, "", "  ")
	if err != nil {
		return err
	}
	tmp := rs.path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, rs.path)
}

func (rs *rules) all() []Rule {
	rs.mu.Lock()
	defer rs.mu.Unlock()
	out := make([]Rule, 0, len(rs.list))
	for _, r := range rs.list {
		out = append(out, *r)
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].Created.After(out[j].Created) })
	return out
}

// add valida y guarda una regla nueva; sin nombre, se lo pone.
func (rs *rules) add(r Rule, now time.Time) (Rule, error) {
	r.When = strings.ReplaceAll(strings.TrimSpace(r.When), "-", "_")
	r.Lender, r.Merchant = strings.TrimSpace(r.Lender), strings.TrimSpace(r.Merchant)
	if _, ok := ruleKinds[r.When]; !ok {
		return Rule{}, fmt.Errorf("«when» tiene que ser first_sale, sale, request o threshold (llegó %q)", r.When)
	}
	if r.When == "threshold" {
		if _, ok := metricNames[r.Metric]; !ok {
			return Rule{}, fmt.Errorf("para threshold falta «metric»: %s", strings.Join(sortedKeys(metricNames), ", "))
		}
		if r.Value <= 0 {
			return Rule{}, errors.New("para threshold falta «value», mayor que 0")
		}
	}
	if r.Name == "" {
		r.Name = ruleName(r)
	}
	b := make([]byte, 4)
	_, _ = rand.Read(b)
	r.ID, r.Enabled, r.Created, r.Fired, r.LastDay = hex.EncodeToString(b), true, now, nil, ""
	rs.mu.Lock()
	defer rs.mu.Unlock()
	rs.list = append(rs.list, &r)
	return r, rs.save()
}

func ruleName(r Rule) string {
	who := joinNonEmpty(" en ", r.Lender, r.Merchant)
	switch r.When {
	case "first_sale":
		if who == "" {
			return "Primera venta de una entidad o un comercio"
		}
		return "Primera venta de " + who
	case "sale":
		if who == "" {
			return "Cada venta"
		}
		return "Cada venta de " + who
	case "request":
		if who == "" {
			return "Cada solicitud"
		}
		return "Cada solicitud de " + who
	}
	return fmt.Sprintf("Las %s llegan a %g", metricNames[r.Metric], r.Value)
}

func (rs *rules) remove(id string) error {
	rs.mu.Lock()
	defer rs.mu.Unlock()
	for i, r := range rs.list {
		if r.ID == id {
			rs.list = append(rs.list[:i], rs.list[i+1:]...)
			return rs.save()
		}
	}
	return fmt.Errorf("no hay una regla %q", id)
}

func (rs *rules) setEnabled(id string, on bool) (Rule, error) {
	rs.mu.Lock()
	defer rs.mu.Unlock()
	for _, r := range rs.list {
		if r.ID == id {
			r.Enabled = on
			return *r, rs.save()
		}
	}
	return Rule{}, fmt.Errorf("no hay una regla %q", id)
}

func contains(name, part string) bool {
	return part == "" || strings.Contains(strings.ToLower(name), strings.ToLower(part))
}

// matches: ¿este evento cumple esta regla?
func (r *Rule) matches(e Event) bool {
	if !r.Enabled || e.Replay {
		return false
	}
	switch r.When {
	case "first_sale":
		switch e.Type {
		case "first_sale.lender":
			return r.Merchant == "" && contains(e.Lender, r.Lender)
		case "first_sale.merchant":
			return r.Lender == "" && contains(e.Merchant, r.Merchant)
		}
		return false
	case "sale":
		return e.Type == "sale" && contains(e.Lender, r.Lender) && contains(e.Merchant, r.Merchant)
	case "request":
		return e.Type == "request.created" && contains(e.Merchant, r.Merchant) && (r.Lender == "" || contains(e.Lender, r.Lender))
	}
	return false
}

// onEvents revisa las reglas de eventos y devuelve las que se cumplieron, ya anotadas.
func (rs *rules) onEvents(events []Event) []fired {
	rs.mu.Lock()
	defer rs.mu.Unlock()
	var out []fired
	for _, e := range events {
		for _, r := range rs.list {
			if r.matches(e) {
				out = append(out, rs.fire(r, e.At, e.Text))
			}
		}
	}
	if len(out) > 0 {
		_ = rs.save()
	}
	return out
}

// onMetrics revisa los umbrales: avisa una vez por día, cuando la métrica llega al valor.
func (rs *rules) onMetrics(m Metrics) []fired {
	rs.mu.Lock()
	defer rs.mu.Unlock()
	day := m.At.Format("2006-01-02")
	var out []fired
	for _, r := range rs.list {
		if !r.Enabled || r.When != "threshold" || r.LastDay == day {
			continue
		}
		if v := m.Values[r.Metric]; v >= r.Value {
			r.LastDay = day
			out = append(out, rs.fire(r, m.At, fmt.Sprintf("Las %s van en %g (la regla avisa en %g)", metricNames[r.Metric], v, r.Value)))
		}
	}
	if len(out) > 0 {
		_ = rs.save()
	}
	return out
}

type fired struct {
	Rule Rule
	Text string
	At   time.Time
}

func (rs *rules) fire(r *Rule, at time.Time, text string) fired {
	r.Fired = append(r.Fired, Firing{At: at, Text: text})
	if len(r.Fired) > 20 {
		r.Fired = r.Fired[len(r.Fired)-20:]
	}
	if r.Once {
		r.Enabled = false
	}
	return fired{Rule: *r, Text: text, At: at}
}

func sortedKeys(m map[string]string) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}
