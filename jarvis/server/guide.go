package main

/* El paso que hace la persona: una repetición (replay.go) MARCA en la página en vivo el elemento que le toca, con su
 * instrucción, y registra lo que hizo como un paso más (recordManual). Hasta el 2026-12-13 Claude también podía
 * marcar pasos así (el modo guía, `bin/jarvis point` y `ask --guide`): se sacó porque no se usaba.
 *
 * Y lo que cambió en cada campo (antes → después) en una acción de Claude: es lo que se muestra antes de guardar
 * una configuración, con las llaves y contraseñas tapadas. */

import (
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/playwright-community/playwright-go"

	"creditop/my-tools/jarvis/irreversible"
)

// GuideReq es el paso de una repetición que la interfaz muestra marcado sobre la página, esperando a la persona.
type GuideReq struct {
	ID          int    `json:"id"`
	Instruction string `json:"instruction"`
	Target      string `json:"target"`
	Box         *Box   `json:"box,omitempty"`
	View        *Box   `json:"view,omitempty"`
	Replay      bool   `json:"replay,omitempty"` // es un paso de una repetición (replay.go), no de Claude
}

// Change es lo que cambió en un campo con una acción: el antes y el después (tapados si es un secreto).
type Change struct {
	Field  string `json:"field"`
	Before string `json:"before"`
	After  string `json:"after"`
}

// recordManual registra un paso que hizo la persona: la línea del script es lo que se le pidió, con el valor que
// quedó (sin secretos), y el punto es su clic de verdad si lo hubo.
func (r *Runner) recordManual(l *live, target playwright.Locator, base, name, kind, instruction string, shown Step, ref *Ref, since time.Time) Step {
	step := Step{Target: name, OK: true, Manual: true, Guide: instruction, Before: shown.Before, Box: shown.Box, View: shown.View, Ref: ref, Point: center(shown.Box)}
	l.mu.Lock()
	if l.lastClick != nil && l.lastClickAt.After(since) {
		step.Point = l.lastClick
	}
	l.mu.Unlock()
	switch kind {
	case "field":
		step.Action = "fill"
		v, _ := target.InputValue(playwright.LocatorInputValueOptions{Timeout: playwright.Float(2000)})
		if isSecret(target, name) {
			step.Code = fmt.Sprintf("// la persona escribió %s (un secreto: no va en el script)", name)
			step.Raw, step.Secret = true, true
		} else {
			step.Code = fmt.Sprintf("%s.fill('%s')", base, jsQuote(v))
			step.Value = v
		}
	case "select":
		v, _ := target.InputValue(playwright.LocatorInputValueOptions{Timeout: playwright.Float(2000)})
		step.Code = fmt.Sprintf("%s.selectOption('%s')", base, jsQuote(v))
		step.Action, step.Value = "select", v
	case "check":
		if on, err := target.IsChecked(playwright.LocatorIsCheckedOptions{Timeout: playwright.Float(2000)}); err == nil && !on {
			step.Code, step.Action = base+".uncheck()", "uncheck"
		} else {
			step.Code, step.Action = base+".check()", "check"
		}
	default:
		step.Code, step.Action = base+".click()", "click"
	}
	r.recordStep(l, step)
	l.markDirty()
	return step
}

// LiveNarrate guarda lo que Claude pensó antes de actuar: es el «por qué» del subtítulo del próximo paso.
func (r *Runner) LiveNarrate(text string) {
	l := r.liveSession()
	if l == nil {
		return
	}
	text = strings.Join(strings.Fields(text), " ")
	if len([]rune(text)) > 220 {
		text = string([]rune(text)[:219]) + "…"
	}
	l.mu.Lock()
	l.pendingWhy = text
	l.mu.Unlock()
}

var secretName = regexp.MustCompile(`(?i)llave|key|secret|token|contrase|password|clave|pin\b|cvv`)

// isSecret: un campo de contraseña o uno que por su nombre guarda una credencial. Su valor nunca se muestra.
func isSecret(loc playwright.Locator, name string) bool {
	if secretName.MatchString(name) {
		return true
	}
	t, _ := loc.GetAttribute("type", playwright.LocatorGetAttributeOptions{Timeout: playwright.Float(1000)})
	return t == "password"
}

// fieldState es el valor de un campo antes o después de una acción, como se muestra en un cambio.
func fieldState(loc playwright.Locator, action string) string {
	opt := playwright.Float(1500)
	switch action {
	case "check", "uncheck":
		on, err := loc.IsChecked(playwright.LocatorIsCheckedOptions{Timeout: opt})
		if err != nil {
			return "?"
		}
		return map[bool]string{true: "marcada", false: "sin marcar"}[on]
	case "select":
		// La opción elegida por su texto, que es lo que se ve.
		v, err := loc.Evaluate("e => e.selectedOptions?.[0]?.textContent?.trim() ?? e.value", nil, playwright.LocatorEvaluateOptions{Timeout: opt})
		if err != nil {
			return "?"
		}
		return fmt.Sprint(v)
	default:
		v, err := loc.InputValue(playwright.LocatorInputValueOptions{Timeout: opt})
		if err != nil {
			return "?"
		}
		return v
	}
}

// LiveChanges son los cambios hechos a campos desde el último clic que guarda (o desde el principio): lo que
// se va a guardar.
func (r *Runner) LiveChanges() ([]Change, error) {
	l := r.liveSession()
	if l == nil {
		return nil, errors.New("no hay sesión en vivo")
	}
	l.mu.Lock()
	steps := append([]Step{}, l.steps...)
	l.mu.Unlock()
	var out []Change
	for _, s := range steps {
		if s.OK && irreversible.Saves(s.Target) && strings.HasSuffix(s.Code, ".click()") {
			out = nil // lo de antes ya se guardó
			continue
		}
		if s.Change == nil || !s.OK {
			continue
		}
		// El mismo campo dos veces: vale el antes del primero y el después del último.
		merged := false
		for i := range out {
			if out[i].Field == s.Change.Field {
				out[i].After, merged = s.Change.After, true
			}
		}
		if !merged {
			out = append(out, *s.Change)
		}
	}
	// Un campo que volvió a quedar como estaba no es un cambio.
	kept := out[:0]
	for _, c := range out {
		if c.Before != c.After {
			kept = append(kept, c)
		}
	}
	return kept, nil
}

// LiveCheck evalúa una expresión en la página y dice si dio true (la usa la suite de evals).
func (r *Runner) LiveCheck(js string) (bool, error) {
	l := r.liveSession()
	if l == nil {
		return false, errors.New("no hay sesión en vivo")
	}
	v, err := l.page.Evaluate("() => { try { return !!(" + js + ") } catch { return false } }")
	if err != nil {
		return false, err
	}
	ok, _ := v.(bool)
	return ok, nil
}
