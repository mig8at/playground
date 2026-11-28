package main

// LAS MEZCLAS (Miguel, 2026-11-27: «debe haber dos cosas: fondos de pantalla que no cambian, como las solicitudes en
// vivo o el reloj, y los momentáneos, como los topes cuando se cumple una meta; así podemos cambiar los fijos y
// agregarles los momentáneos»). Una mezcla es un FONDO (un panel que se ve siempre) más los MOMENTOS que lo cortan
// cuando pasa algo (una primera venta, un tope). Se guardan acá, en `tempo/.data/mixes.json`, y no en el navegador:
// la pantalla de verdad va a leer la misma configuración. La interfaz las edita con `GET /api/mixes` y `PUT /api/mixes`.

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sync"
)

// Mix: una mezcla.
type Mix struct {
	ID      string   `json:"id"`
	Label   string   `json:"label"`
	Base    string   `json:"base"`    // el id del panel de fondo
	Moments []string `json:"moments"` // los ids de los paneles de momento, en el orden en que se eligieron
	// Scheduled: los PROGRAMADOS (Miguel, 2026-11-27: «momentos programados que se muestran cada cierto tiempo, por
	// ejemplo suben y bajan»): un panel que corta el fondo cada tantos minutos, en horas fijas del reloj.
	Scheduled []Scheduled `json:"scheduled"`
	// Priority y Seconds, por id de momento (Miguel, 2026-11-28: «si se pisan, que salga primero uno y luego el
	// pendiente, asignándoles tiempos»): 1 alta, 2 media, 3 baja, y cuántos segundos se muestra. Sin entrada, los de
	// fábrica (`DEFAULT_PRIORITY` y `MOMENT_DEFS` en src/led/panels.js).
	Priority map[string]int `json:"priority,omitempty"`
	Seconds  map[string]int `json:"seconds,omitempty"`
	// Rotation: los fondos que se turnan con el principal, como canales de TV, cuando no pasa nada (Miguel,
	// 2026-11-28). RotateIdleSec: cuánto sin novedades antes de cambiar; RotateMinSec: lo mínimo en cada canal. La
	// regla, en buildMix (src/led/panels.js).
	Rotation      []string `json:"rotation,omitempty"`
	RotateIdleSec int      `json:"rotateIdleSec,omitempty"`
	RotateMinSec  int      `json:"rotateMinSec,omitempty"`
}

// Scheduled: un panel programado. Sale cada EveryMin minutos (a las :00, :10… del reloj del tablero) por Seconds segundos.
type Scheduled struct {
	Panel    string `json:"panel"`
	EveryMin int    `json:"everyMin"`
	Seconds  int    `json:"seconds"`
	Off      bool   `json:"off,omitempty"` // apagado: queda en la lista sin salir
}

// defaultScheduled: con lo que arranca una mezcla que nunca tuvo programados.
var defaultScheduled = []Scheduled{{Panel: "movers", EveryMin: 10, Seconds: 15}}

type mixes struct {
	mu   sync.Mutex
	path string
	list []Mix
}

// defaultMixes: «Todo», como quedó armada antes de poder editarla.
var defaultMixes = []Mix{{ID: "all", Label: "Todo", Base: "today-sales",
	// sólo los hitos (levels.go): lo del día a día se sacó el 2026-11-28
	Moments:   []string{"milestones", "daily-level", "client-milestones", "amount-milestones", "month-amount-record", "merchant-count", "city-count", "active-merchants", "active-lenders", "day-record", "record", "month-sales-record", "app-milestones", "merchant-milestones", "lender-milestones", "merchant-month-record"},
	Scheduled: defaultScheduled,
	Rotation:  []string{"funnel", "movers", "intraday", "index"}, RotateIdleSec: 10, RotateMinSec: 25}}

var mixIDRe = regexp.MustCompile(`^[a-z0-9-]{1,40}$`)

func openMixes(dir string) (*mixes, error) {
	m := &mixes{path: filepath.Join(dir, "mixes.json"), list: defaultMixes}
	b, err := os.ReadFile(m.path)
	if err == nil {
		var list []Mix
		if err := json.Unmarshal(b, &list); err != nil {
			return nil, fmt.Errorf("tempo/.data/mixes.json no se puede leer: %w", err)
		}
		// una mezcla guardada antes de los programados arranca con los de fábrica (vacíos a propósito se guardan como [])
		for i := range list {
			if list[i].Scheduled == nil {
				list[i].Scheduled = append([]Scheduled(nil), defaultScheduled...)
			}
		}
		m.list = list
	} else if !os.IsNotExist(err) {
		return nil, err
	}
	return m, nil
}

func (m *mixes) all() []Mix {
	m.mu.Lock()
	defer m.mu.Unlock()
	return append([]Mix(nil), m.list...)
}

// set reemplaza todas las mezclas (la interfaz manda la lista entera). Cada una necesita id, nombre y fondo.
func (m *mixes) set(list []Mix) error {
	seen := map[string]bool{}
	for i, x := range list {
		if !mixIDRe.MatchString(x.ID) || seen[x.ID] {
			return fmt.Errorf("la mezcla %d tiene un id inválido o repetido: %q", i+1, x.ID)
		}
		seen[x.ID] = true
		if x.Label == "" || x.Base == "" {
			return fmt.Errorf("la mezcla %q necesita nombre y fondo", x.ID)
		}
		if list[i].Moments == nil {
			list[i].Moments = []string{}
		}
		if list[i].Scheduled == nil {
			list[i].Scheduled = []Scheduled{}
		}
		for _, s := range list[i].Scheduled {
			if s.Panel == "" || s.EveryMin < 1 || s.EveryMin > 1440 || s.Seconds < 5 || s.Seconds > 120 {
				return fmt.Errorf("la mezcla %q tiene un programado inválido: %+v (cada 1 a 1440 min, de 5 a 120 s)", x.ID, s)
			}
		}
	}
	b, err := json.MarshalIndent(list, "", "  ")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(m.path), 0o755); err != nil {
		return err
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	tmp := m.path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o644); err != nil {
		return err
	}
	if err := os.Rename(tmp, m.path); err != nil {
		return err
	}
	m.list = list
	return nil
}
