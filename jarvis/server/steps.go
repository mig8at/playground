package main

/* Lo que hace falta para guardar un paso y volver a encontrarlo: su elemento (Ref), si se puede repetir como código y
 * cómo se dice en palabras. Hasta el 2026-12-13 vivía en replay.go, con la repetición de flujos sin Claude, que se
 * sacó: ningún flujo de un proyecto real se repitió nunca (sólo los de las apps de práctica). */

import (
	"fmt"
	"strings"
)

// Ref es el elemento de un paso como se lo vuelve a encontrar: su localizador y el iframe donde vive.
type Ref struct {
	Loc   Locator `json:"loc"`
	Frame string  `json:"frame,omitempty"`
}

// targetRef arma el Ref del objetivo que resolvió liveTarget: el mejor localizador del control, o el que se usó
// para un texto (se reconoce por la línea TS que devolvió).
func targetRef(c *Control, text, code string) *Ref {
	if c != nil {
		if c.Best < 0 {
			return nil
		}
		return &Ref{Loc: c.Locators[c.Best], Frame: c.Frame}
	}
	loc := Locator{Value: text, Visible: true, Code: code}
	switch {
	case strings.HasPrefix(code, "page.getByText("):
		loc.Kind, loc.Loose = "text", !strings.Contains(code, "exact: true")
	case strings.HasPrefix(code, "page.getByAltText("):
		loc.Kind = "alt"
	case strings.HasPrefix(code, "page.getByLabel("):
		loc.Kind = "label"
	case strings.HasPrefix(code, "page.getByPlaceholder("):
		loc.Kind = "placeholder"
	default:
		return nil
	}
	return &Ref{Loc: loc}
}

// center es el punto del medio de una caja (dónde se hace clic).
func center(b *Box) *Box {
	if b == nil {
		return nil
	}
	return &Box{X: b.X + b.W/2, Y: b.Y + b.H/2}
}

var replayableNav = map[string]bool{"goto": true, "back": true, "forward": true, "reload": true, "scroll-page": true, "expect": true, "dialog": true}
var replayableAct = map[string]bool{"click": true, "dblclick": true, "hover": true, "fill": true, "select": true, "check": true, "uncheck": true, "press": true}

// replayable: un paso que salió bien y trae lo necesario para volver a hacerlo (lo que entra en un flujo).
func replayable(s Step) bool {
	if !s.OK || s.Refused {
		return false
	}
	return replayableNav[s.Action] || (replayableAct[s.Action] && (s.Ref != nil || s.Secret))
}

// stepInstruction es el paso en palabras (lo que se ve en el flujo): lo que se le pidió a la persona, o la acción.
func stepInstruction(s Step) string {
	if s.Guide != "" {
		return s.Guide
	}
	t := "«" + s.Target + "»"
	switch s.Action {
	case "goto":
		return "Abrí " + s.Value
	case "back":
		return "Volvé atrás"
	case "reload":
		return "Recargá la página"
	case "scroll-page":
		return "Bajá la página"
	case "expect":
		return "Comprobá que se vea «" + s.Value + "»"
	case "dialog":
		return map[bool]string{true: "Rechazá", false: "Aceptá"}[s.Value == "dismiss"] + " el aviso que aparece: " + s.Target
	case "fill":
		if s.Secret || s.Value == "" {
			return "Escribí " + t + " (lo escribís vos)"
		}
		return fmt.Sprintf("Escribí «%s» en %s", s.Value, t)
	case "select":
		return fmt.Sprintf("Elegí «%s» en %s", s.Value, t)
	case "check":
		return "Marcá " + t
	case "uncheck":
		return "Desmarcá " + t
	case "press":
		return fmt.Sprintf("Apretá %s en %s", s.Value, t)
	case "hover":
		return "Pasá el mouse por " + t
	case "dblclick":
		return "Doble clic en " + t
	}
	return "Hacé clic en " + t
}
