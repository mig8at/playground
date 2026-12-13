package main

/* Los pasos de la PERSONA (2026-12-13): lo que hace a mano en la página de una sesión, desde el editor de Jarvis o
 * directo en la pestaña de Chrome, queda en los pasos marcado `manual`, al lado de los de Claude. Antes sólo quedaba
 * lo que hacía Claude: un clic tuyo a mitad de un flujo no aparecía en ningún lado.
 *
 * manual.js escucha en la página los clics y lo que se escribe o se elige (al soltar el campo) y lo manda por la
 * consola con manualMark. Lo que hace Claude dispara los mismos eventos (Playwright los manda como reales), así que se
 * descarta lo que llega mientras Claude actúa (`acting`) y hasta manualGrace después. Un campo que Claude llenó y
 * que se suelta más tarde tampoco cuenta: su valor es el de Claude.
 *
 * El localizador se arma con lo que la página dijo del elemento (rol, nombre, etiqueta…), en el mismo orden que el
 * análisis, y se verifica contra la página si el elemento sigue ahí. Un clic que navegó ya no se puede verificar: su
 * localizador queda sin verificar y el paso lo dice. Lo que pasa adentro de un iframe queda en los pasos sin
 * localizador (no entra al flujo).
 */

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/playwright-community/playwright-go"
)

//go:embed manual.js
var manualJS string

// manualMark encabeza lo que manda manual.js por la consola: no es consola de la página.
const manualMark = "⁣jarvis-manual "

// manualGrace: lo que llega hasta este tiempo después de una acción de Claude es de esa acción, no de la persona.
const manualGrace = 1200 * time.Millisecond

// manualEvent es lo que manda manual.js de un clic o un campo.
type manualEvent struct {
	Seq         int    `json:"seq"`
	Kind        string `json:"kind"` // click · check · uncheck · fill · select
	Tag         string `json:"tag"`
	Type        string `json:"type"`
	Role        string `json:"role"`
	Name        string `json:"name"`
	Label       string `json:"label"`
	Placeholder string `json:"placeholder"`
	TestID      string `json:"testid"`
	Text        string `json:"text"`
	ID          string `json:"id"`
	NameAttr    string `json:"nameAttr"`
	Path        string `json:"path"`
	Frame       bool   `json:"frame"`
	Value       string `json:"value"`
	Option      string `json:"option"`
	Secret      bool   `json:"secret"`
	Box         *Box   `json:"box"`
	View        *Box   `json:"view"`
}

// watchManual pone manual.js en la página (en las que cargue y en la que ya está) y escucha lo que manda.
func (r *Runner) watchManual(l *live, p playwright.Page) {
	_ = p.AddInitScript(playwright.Script{Content: playwright.String(manualJS)})
	_, _ = p.Evaluate(manualJS)
	// De a uno y en el orden en que llegan: lo que se escribe en un campo se anota al soltarlo, justo antes del clic
	// que lo suelta, y en paralelo el clic (más rápido de verificar) quedaba primero.
	queue := make(chan manualEvent, 64)
	go func() {
		for ev := range queue {
			r.takeManual(l, p, ev)
		}
	}()
	var mu sync.Mutex
	closed := false
	p.OnClose(func(playwright.Page) { mu.Lock(); closed = true; close(queue); mu.Unlock() })
	p.OnConsole(func(m playwright.ConsoleMessage) {
		t := m.Text()
		if !strings.HasPrefix(t, manualMark) {
			return
		}
		var ev manualEvent
		if json.Unmarshal([]byte(t[len(manualMark):]), &ev) != nil {
			return
		}
		// Desde acá no se puede esperar nada (el hilo del driver): la verificación y la foto van aparte.
		l.mu.Lock()
		claude := l.acting || time.Since(l.actedAt) < manualGrace
		l.mu.Unlock()
		if claude {
			return
		}
		mu.Lock()
		defer mu.Unlock()
		if closed {
			return
		}
		select {
		case queue <- ev:
		default: // 64 pendientes: algo se trabó; se pierde éste antes que trabar el hilo del driver
		}
	})
}

// takeManual convierte el evento en un paso de la persona y lo anota.
func (r *Runner) takeManual(l *live, p playwright.Page, ev manualEvent) {
	name := firstNonEmpty(ev.Name, ev.Label, ev.Placeholder, ev.NameAttr, ev.ID, ev.Text, ev.Tag)
	if (ev.Kind == "fill" || ev.Kind == "select") && l.claudeFilled(name, ev.Value) {
		return
	}
	s := Step{Manual: true, OK: true, Action: ev.Kind, Target: name, Secret: ev.Secret, View: ev.View}
	if ev.Box != nil {
		s.Point = center(ev.Box)
	}
	switch ev.Kind {
	case "fill":
		if !ev.Secret {
			s.Value = ev.Value
		}
	case "select":
		s.Value = ev.Value
		if ev.Option != "" && ev.Option != ev.Value {
			s.Note = "eligió «" + ev.Option + "»"
		}
	}
	if ev.Frame {
		s.Code = fmt.Sprintf("// a mano, adentro de un iframe: %s «%s»", ev.Kind, name)
		s.Note = joinNote(s.Note, "adentro de un iframe: sin localizador, no entra al flujo")
	} else {
		loc, verified := r.manualLocator(p, ev)
		if loc != nil {
			s.Ref = &Ref{Loc: *loc}
			s.Code = loc.Code + manualAction(ev, s.Value)
			if !verified {
				s.Note = joinNote(s.Note, "localizador sin verificar: la página ya había cambiado")
			}
		} else {
			s.Code = fmt.Sprintf("// a mano: %s «%s»", ev.Kind, name)
		}
	}
	r.recordStep(l, s)
	l.markDirty()
}

// manualLocator arma los candidatos del elemento (en el orden del análisis) y, si el elemento sigue en la página,
// devuelve el primero que lo encuentra a él solo. Si ya no está, el primero que no es una ruta CSS, sin verificar.
func (r *Runner) manualLocator(p playwright.Page, ev manualEvent) (*Locator, bool) {
	cands := manualCandidates(ev)
	if len(cands) == 0 {
		return nil, false
	}
	const base = 900000 // fuera del rango de los números del análisis
	want := base + ev.Seq
	prev, err := p.Evaluate(`([seq, id]) => {
		const el = document.querySelector('[data-jarvis-manual="' + seq + '"]')
		if (!el) return null
		const prev = el.getAttribute('data-navegador-id')
		el.setAttribute('data-navegador-id', String(id))
		return prev ?? ''
	}`, []int{ev.Seq, want})
	if err == nil && prev != nil {
		c := Control{ID: want, Role: ev.Role, Name: ev.Name, Locators: cands}
		verifyControl(p, &c)
		_, _ = p.Evaluate(`([seq, prev]) => {
			const el = document.querySelector('[data-jarvis-manual="' + seq + '"]')
			if (!el) return
			el.removeAttribute('data-jarvis-manual')
			if (prev) el.setAttribute('data-navegador-id', prev); else el.removeAttribute('data-navegador-id')
		}`, []any{ev.Seq, prev})
		if c.Best >= 0 {
			return &c.Locators[c.Best], true
		}
	}
	for i := range cands {
		if cands[i].Kind != "css" {
			return &cands[i], false
		}
	}
	return &cands[0], false
}

// manualCandidates: los localizadores posibles del elemento, en el orden de analyze.js.
func manualCandidates(ev manualEvent) []Locator {
	var out []Locator
	add := func(l Locator) {
		for _, o := range out {
			if o.Code == l.Code {
				return
			}
		}
		out = append(out, l)
	}
	if ev.TestID != "" {
		add(Locator{Kind: "testid", Value: ev.TestID, Code: fmt.Sprintf("page.getByTestId('%s')", jsQuote(ev.TestID))})
	}
	if ev.Role != "" && ev.Name != "" {
		add(Locator{Kind: "role", Role: ev.Role, Value: ev.Name, Exact: true, Code: fmt.Sprintf("page.getByRole('%s', { name: '%s', exact: true })", ev.Role, jsQuote(ev.Name))})
		add(Locator{Kind: "role", Role: ev.Role, Value: ev.Name, Code: fmt.Sprintf("page.getByRole('%s', { name: '%s' })", ev.Role, jsQuote(ev.Name))})
	}
	if ev.Label != "" {
		add(Locator{Kind: "label", Value: ev.Label, Code: fmt.Sprintf("page.getByLabel('%s', { exact: true })", jsQuote(ev.Label))})
	}
	if ev.Placeholder != "" {
		add(Locator{Kind: "placeholder", Value: ev.Placeholder, Code: fmt.Sprintf("page.getByPlaceholder('%s', { exact: true })", jsQuote(ev.Placeholder))})
	}
	if ev.Text != "" {
		add(Locator{Kind: "text", Value: ev.Text, Code: fmt.Sprintf("page.getByText('%s', { exact: true })", jsQuote(ev.Text))})
	}
	if ev.ID != "" && !strings.ContainsAny(ev.ID, " \"'") {
		add(Locator{Kind: "css", Value: "#" + ev.ID, Code: fmt.Sprintf("page.locator('#%s')", jsQuote(ev.ID))})
	}
	if ev.NameAttr != "" {
		sel := fmt.Sprintf(`%s[name="%s"]`, ev.Tag, strings.ReplaceAll(ev.NameAttr, `"`, `\"`))
		add(Locator{Kind: "css", Value: sel, Code: fmt.Sprintf("page.locator('%s')", jsQuote(sel))})
	}
	if ev.Path != "" {
		add(Locator{Kind: "css", Value: ev.Path, Code: fmt.Sprintf("page.locator('%s')", jsQuote(ev.Path))})
	}
	return out
}

// manualAction es lo que va después del localizador en el script.
func manualAction(ev manualEvent, value string) string {
	switch ev.Kind {
	case "fill":
		if ev.Secret {
			return ".fill(process.env.SECRET ?? '') // lo escribe la persona"
		}
		return fmt.Sprintf(".fill('%s')", jsQuote(value))
	case "select":
		return fmt.Sprintf(".selectOption('%s')", jsQuote(value))
	case "check":
		return ".check()"
	case "uncheck":
		return ".uncheck()"
	}
	return ".click()"
}

// claudeFilled: el último paso sobre ese campo es de Claude y dejó ese mismo valor. Un campo que Claude llenó manda
// su «change» recién cuando se suelta, a veces con el clic siguiente de la persona: no es un paso de ella.
func (l *live) claudeFilled(target, value string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	for i := len(l.steps) - 1; i >= 0; i-- {
		s := l.steps[i]
		if s.Target != target || (s.Action != "fill" && s.Action != "select") {
			continue
		}
		return !s.Manual && s.Value == value
	}
	return false
}

func firstNonEmpty(xs ...string) string {
	for _, x := range xs {
		if strings.TrimSpace(x) != "" {
			return strings.TrimSpace(x)
		}
	}
	return ""
}

func joinNote(a, b string) string {
	if a == "" {
		return b
	}
	return a + " · " + b
}
