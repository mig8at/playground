package main

/* Los localizadores de cada control. analyze.js propone candidatos (por rol y nombre, etiqueta, placeholder, test
 * id, texto, CSS) y marca cada control con data-navegador-id; acá se prueba cada candidato con el MISMO motor que
 * lo va a usar una prueba de Playwright: cuántos elementos encuentra y si es ese control (o algo adentro de él).
 * Un candidato sirve sólo si encuentra uno y es el correcto; el recomendado es el primero que sirve, en el orden
 * propuesto.
 *
 * ⚠ Que sirva HOY no lo hace estable: un CSS por posición (nth-of-type) se rompe con cualquier cambio del HTML.
 * Por eso queda al final del orden, y la interfaz lo marca como frágil.
 */

import (
	"fmt"
	"strconv"
	"sync"

	"github.com/playwright-community/playwright-go"
)

type Box struct {
	X int `json:"x"`
	Y int `json:"y"`
	W int `json:"w"`
	H int `json:"h"`
}

// Locator es un candidato para llegar a un control, con lo que dio al probarlo.
type Locator struct {
	Kind  string `json:"kind"` // role · label · placeholder · testid · text · css
	Role  string `json:"role,omitempty"`
	Value string `json:"value"`
	Exact bool   `json:"exact,omitempty"` // sólo para role: el nombre entero o una parte
	// scoped: el rol con nombre adentro de una zona de la página (navigation, main, dialog, form…)
	ScopeRole string `json:"scopeRole,omitempty"`
	ScopeName string `json:"scopeName,omitempty"`
	// nth: el rol con nombre encuentra varios (en YouTube, el título y la miniatura de un video se llaman igual) y
	// éste es el número Nth: getByRole(…).nth(N). Más legible y estable que una ruta CSS.
	Nth int `json:"nth,omitempty"`
	// Para los objetivos por texto (click 'Guardar'): sólo los visibles, y si el texto puede ser una parte.
	Visible bool   `json:"visible,omitempty"`
	Loose   bool   `json:"loose,omitempty"`
	Code    string `json:"code"`  // la línea de Playwright (TS), lista para pegar
	Count   int    `json:"count"` // cuántos elementos encuentra en la página
	Works   bool   `json:"works"` // encuentra uno solo y es este control
}

// Control es un elemento con el que se interactúa: un campo, un botón, un enlace, una casilla.
type Control struct {
	ID       int      `json:"id"`
	Kind     string   `json:"kind"` // field · select · check · button · link
	Tag      string   `json:"tag"`
	Type     string   `json:"type"`
	Role     string   `json:"role"`
	Name     string   `json:"name"`
	Action   string   `json:"action"` // .fill('…') · .check() · .selectOption('…') · .click()
	Form     int      `json:"form"`   // índice del formulario al que pertenece, o -1
	Box      Box      `json:"box"`    // en coordenadas de la página entera: las de la captura
	Options  []Option `json:"options,omitempty"`
	Checked  *bool    `json:"checked,omitempty"`
	Disabled bool     `json:"disabled,omitempty"`
	Blocked  bool     `json:"blocked,omitempty"` // detrás de un modal abierto: un clic ahí no llega
	Zone     string   `json:"zone,omitempty"`    // la zona de la página: navigation, banner, main, contentinfo…
	// Frame: el selector del iframe donde vive, si no está en la página principal; FrameID es su número allá adentro.
	Frame    string    `json:"frame,omitempty"`
	FrameID  int       `json:"frameId,omitempty"`
	AtEnd    *bool     `json:"atEnd,omitempty"` // zona con scroll: ya se bajó hasta el final
	Locators []Locator `json:"locators"`
	Best     int       `json:"best"` // índice del recomendado, o -1 si ninguno sirve
}

type Option struct {
	Value    string `json:"value"`
	Label    string `json:"label"`
	Disabled bool   `json:"disabled,omitempty"`
}

// rootFor es desde dónde se busca: la página entera o el documento de un iframe. Las dos son un Locator, así el
// resto no distingue.
func rootFor(p playwright.Page, frame string) playwright.Locator {
	if frame != "" {
		return p.FrameLocator(frame).Locator(":root")
	}
	return p.Locator(":root")
}

// locatorFor arma en playwright-go el mismo localizador que dice el código TS del candidato.
func locatorFor(p playwright.Page, l Locator, frame string) playwright.Locator {
	loc := baseLocator(p, l, frame)
	if l.Visible {
		loc = loc.Filter(playwright.LocatorFilterOptions{Visible: playwright.Bool(true)})
	}
	return loc
}

func baseLocator(p playwright.Page, l Locator, frame string) playwright.Locator {
	exact := playwright.Bool(!l.Loose)
	root := rootFor(p, frame)
	switch l.Kind {
	case "role":
		return root.GetByRole(playwright.AriaRole(l.Role), playwright.LocatorGetByRoleOptions{Name: l.Value, Exact: playwright.Bool(l.Exact)})
	case "scoped":
		var zone playwright.Locator
		if l.ScopeName != "" {
			zone = root.GetByRole(playwright.AriaRole(l.ScopeRole), playwright.LocatorGetByRoleOptions{Name: l.ScopeName})
		} else {
			zone = root.GetByRole(playwright.AriaRole(l.ScopeRole))
		}
		return zone.GetByRole(playwright.AriaRole(l.Role), playwright.LocatorGetByRoleOptions{Name: l.Value, Exact: exact})
	case "nth":
		return root.GetByRole(playwright.AriaRole(l.Role), playwright.LocatorGetByRoleOptions{Name: l.Value, Exact: playwright.Bool(l.Exact)}).Nth(l.Nth)
	case "label":
		return root.GetByLabel(l.Value, playwright.LocatorGetByLabelOptions{Exact: exact})
	case "placeholder":
		return root.GetByPlaceholder(l.Value, playwright.LocatorGetByPlaceholderOptions{Exact: exact})
	case "text":
		return root.GetByText(l.Value, playwright.LocatorGetByTextOptions{Exact: exact})
	case "alt":
		return root.GetByAltText(l.Value, playwright.LocatorGetByAltTextOptions{Exact: exact})
	case "testid":
		return root.GetByTestId(l.Value)
	default:
		return root.Locator(l.Value)
	}
}

// verifyControls prueba los candidatos de cada control contra la página tal como está y elige el primero que sirve.
//
// Cada prueba es una ida y vuelta por el puente de la extensión. En YouTube (150 elementos, 650 candidatos) probarlos
// todos de a uno tardaba 6 s, y 45 s mientras la página cargaba: el 95 % del análisis (medido el 2026-12-13). Ahora
// se para en el primer candidato que sirve (los demás no se usan: al actuar va el mejor) y los controles se prueban
// de a verifyWorkers a la vez.
func verifyControls(p playwright.Page, controls []Control) {
	jobs := make(chan int)
	var wg sync.WaitGroup
	for w := 0; w < verifyWorkers; w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for i := range jobs {
				verifyControl(p, &controls[i])
			}
		}()
	}
	for i := range controls {
		jobs <- i
	}
	close(jobs)
	wg.Wait()
}

// verifyWorkers: cuántos controles se prueban a la vez.
const verifyWorkers = 12

func verifyControl(p playwright.Page, c *Control) {
	c.Best = -1
	want := strconv.Itoa(c.ID)
	if c.Frame != "" {
		want = strconv.Itoa(c.FrameID)
	}
	// Una sola consulta por candidato: cuántos encuentra y, de cada uno, a qué control pertenece. Antes eran dos
	// (contar y después confirmar), y el caso nth hasta diez más, cada una recorriendo el DOM entero.
	found := make([][]string, len(c.Locators))
	for j := range c.Locators {
		l := &c.Locators[j]
		ids, err := ownersOf(locatorFor(p, *l, c.Frame))
		if err != nil {
			continue
		}
		found[j] = ids
		l.Count = len(ids)
		// Sirve si encuentra uno solo y es este control o algo adentro de él (el texto de un botón, su ícono):
		// un clic ahí es un clic en el control.
		l.Works = len(ids) == 1 && ids[0] == want
		if l.Works {
			c.Best = j
			break
		}
	}
	// Si ningún candidato por rol sirvió porque el nombre se repite, se busca cuál de esos es: así queda
	// getByRole(…).nth(i) antes de caer en una ruta CSS.
	if c.Best < 0 || c.Locators[c.Best].Kind == "css" {
		if nth, at, ok := nthCandidate(c, want, found); ok {
			c.Locators = append(c.Locators[:at], append([]Locator{nth}, c.Locators[at:]...)...)
			c.Best = at
		}
	}
}

// ownersOf: de cada elemento que encuentra el localizador, el control (data-navegador-id) al que pertenece.
func ownersOf(loc playwright.Locator) ([]string, error) {
	raw, err := loc.EvaluateAll(`els => els.map(e => e.closest('[data-navegador-id]')?.getAttribute('data-navegador-id') ?? '')`)
	if err != nil {
		return nil, err
	}
	list, _ := raw.([]any)
	ids := make([]string, len(list))
	for i, v := range list {
		ids[i], _ = v.(string)
	}
	return ids, nil
}

// nthCandidate busca, entre los que encuentra el primer rol con nombre que se repite, en qué posición está el
// control (hasta 10). Devuelve el candidato y dónde va: justo después de los candidatos por rol.
func nthCandidate(c *Control, want string, found [][]string) (Locator, int, bool) {
	for j, l := range c.Locators {
		if l.Kind != "role" || l.Count < 2 || l.Count > 10 || j >= len(found) {
			continue
		}
		for k, got := range found[j] {
			if got != want {
				continue
			}
			suffix := fmt.Sprintf(".nth(%d)", k)
			if k == 0 {
				suffix = ".first()"
			}
			at := j + 1
			for at < len(c.Locators) && (c.Locators[at].Kind == "role" || c.Locators[at].Kind == "scoped") {
				at++
			}
			return Locator{Kind: "nth", Role: l.Role, Value: l.Value, Exact: l.Exact, Nth: k, Code: l.Code + suffix, Count: 1, Works: true}, at, true
		}
	}
	return Locator{}, 0, false
}
