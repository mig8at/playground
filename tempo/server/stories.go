package main

// LAS HISTORIAS (Miguel, 2026-11-28: «agregar uno que se llame historias: si estamos en 2026, decir "en marzo se cumplió
// la meta de…"; para ir separando todo y encajándolo ordenadamente»). Un programa del género «Historias» que cuenta lo
// que ya pasó, con su fecha, sin interrumpir: sale de los mismos hitos de la línea de tiempo (markers.go), así que no
// hace consultas nuevas. Tres tipos:
//   - Así va el año (`year`): los hitos del año del momento que se muestra, en orden;
//   - Hace un año (`ago`): los hitos de hace un año, alrededor de ese mismo día (±7 días, o el más cercano en ±30);
//   - Así empezó (`origin`): el primer tope y el primer nivel de cada clase, en orden, desde el arranque.
// Van los hitos de la compañía; de un comercio o una entidad, sólo llegar a 10.000 ventas o más.
// Cada historia trae una frase corta para el tablero LED (`title`, hasta ~32 caracteres por línea) y el detalle.

import (
	"fmt"
	"sort"
	"strings"
	"time"
)

// Story: una historia.
type Story struct {
	At     time.Time `json:"at"`
	Kind   string    `json:"kind"`   // la clase del hito
	Title  string    `json:"title"`  // la frase para el tablero
	Detail string    `json:"detail"` // la marca completa
}

// Stories: las tres listas.
type Stories struct {
	Year   []Story `json:"year"`
	Ago    []Story `json:"ago"`
	Origin []Story `json:"origin"`
}

// storyTitle: la frase corta de un hito, para el tablero.
func storyTitle(m Marker) string {
	n, who := 0, ""
	if m.Event != nil {
		n = m.Event.Count
		who = m.Event.Merchant
		if who == "" {
			who = m.Event.Lender
		}
	}
	num := thousands(n)
	switch m.Kind {
	case "milestone":
		return "Llegamos a " + num + " ventas"
	case "client_milestone":
		return "Llegamos a " + num + " clientes"
	case "amount_milestone":
		return "$" + num + " M colocados"
	case "amount_month_record":
		return "Primer mes con $" + num + " M vendidos"
	case "merchant_count":
		return num + " comercios ya vendieron"
	case "city_count":
		return "Ya vendemos en " + num + " ciudades"
	case "active_merchants":
		return num + " comercios vendiendo en un mes"
	case "active_lenders":
		return num + " entidades con ventas en un mes"
	case "daily_level":
		return num + " ventas al día en promedio"
	case "record":
		return "Primer día con " + num + " ventas"
	case "month_sales_record": // el número es el escalón al que llegó (recordLadder), no cómo cerró el mes
		return monthTitle(m.At) + ": primer mes con " + num + " ventas"
	case "month_record":
		return monthTitle(m.At) + ": primer mes con " + num + " solicitudes"
	case "app_milestone":
		return num + " compras desde la app"
	case "merchant_milestone", "lender_milestone":
		return shortWho(who) + " llegó a " + num + " ventas"
	case "merchant_month_record":
		return shortWho(who) + ": primer mes con " + num + " ventas"
	}
	return m.Label
}

// monthTitle: «Noviembre de 2025».
func monthTitle(t time.Time) string {
	m := spanishMonths[t.Month()-1]
	return strings.ToUpper(m[:1]) + m[1:] + fmt.Sprintf(" de %d", t.Year())
}

func shortWho(s string) string {
	if r := []rune(s); len(r) > 18 {
		return strings.TrimSpace(string(r[:17])) + "…"
	}
	return s
}

// storiesAt: las historias vistas desde `at`.
func (a *app) storiesAt(at time.Time) Stories {
	origin := a.origin()
	if origin.IsZero() {
		return Stories{Year: []Story{}, Ago: []Story{}, Origin: []Story{}}
	}
	all := []Marker{}
	for _, m := range a.markersFrom(origin) {
		if !m.At.After(at) {
			all = append(all, m)
		}
	}
	// en las historias van los hitos de la compañía; de un comercio o una entidad, sólo lo grande (10.000 ventas o más)
	all = filterStories(all)
	story := func(m Marker) Story {
		return Story{At: m.At, Kind: m.Kind, Title: storyTitle(m), Detail: m.Label}
	}
	out := Stories{Year: []Story{}, Ago: []Story{}, Origin: []Story{}}
	// el año del momento que se muestra
	at = at.In(a.zone)
	jan1 := time.Date(at.Year(), 1, 1, 0, 0, 0, 0, a.zone)
	for _, m := range all {
		if !m.At.Before(jan1) {
			out.Year = append(out.Year, story(m))
		}
	}
	// hace un año: ±7 días alrededor de ese día; si no hay nada, el más cercano en ±30
	ago := at.AddDate(-1, 0, 0)
	near := func(days float64) []Marker {
		r := []Marker{}
		for _, m := range all {
			if d := m.At.Sub(ago).Hours() / 24; d >= -days && d <= days {
				r = append(r, m)
			}
		}
		return r
	}
	ms := near(7)
	if len(ms) == 0 {
		if wide := near(30); len(wide) > 0 {
			sort.Slice(wide, func(i, j int) bool { return absDur(wide[i].At.Sub(ago)) < absDur(wide[j].At.Sub(ago)) })
			ms = wide[:1]
		}
	}
	for _, m := range ms {
		out.Ago = append(out.Ago, story(m))
	}
	// así empezó: la primera venta y el primer hito de cada clase
	out.Origin = append(out.Origin, Story{At: origin, Kind: "origin", Title: "Arranca CreditOp", Detail: fmt.Sprintf("el primer mes con solicitudes: %s %d", spanishMonths[origin.Month()-1], origin.Year())})
	// los récords de los primeros meses (2 ventas en un día) no son una historia: el arranque son los topes y los niveles
	seen := map[string]bool{"record": true, "month_sales_record": true, "month_record": true, "amount_month_record": true, "merchant_milestone": true, "lender_milestone": true}
	for _, m := range all {
		if !seen[m.Kind] {
			seen[m.Kind] = true
			out.Origin = append(out.Origin, story(m))
		}
	}
	return out
}

func filterStories(ms []Marker) []Marker {
	out := ms[:0:0]
	for _, m := range ms {
		switch m.Kind {
		case "merchant_month_record":
			continue
		case "merchant_milestone", "lender_milestone":
			if m.Event == nil || m.Event.Count < 10000 {
				continue
			}
		}
		out = append(out, m)
	}
	return out
}

func absDur(d time.Duration) time.Duration {
	if d < 0 {
		return -d
	}
	return d
}
