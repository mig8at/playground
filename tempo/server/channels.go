package main

// LOS CANALES (Miguel, 2026-11-28: «me gusta el concepto de canales de televisión; usá los conceptos en inglés y
// clasificalos»). Antes se llamaban mezclas (mixes.go). Un CANAL es lo que sale en la pantalla:
//   - su PROGRAMA principal (`program`, antes «fondo»): lo que se ve mientras no pasa nada;
//   - su PARRILLA (`lineup`, antes «canales» o «fondos que rotan»): los programas que se turnan con el principal cuando
//     lleva un rato sin novedades (`lineupIdleSec`), cada uno un mínimo (`lineupMinSec`);
//   - sus BOLETINES (`bulletins`, antes «programados»): un programa que sale a hora fija, cada tantos minutos;
//   - sus HITOS (`milestones`, antes «momentos»): lo que corta cualquier programa cuando pasa algo grande, con su
//     prioridad (1 alta, 2 media, 3 baja) y sus segundos.
// Se guardan en `tempo/.data/channels.json` (no en el navegador: la pantalla de verdad va a leer lo mismo) y se editan
// con `GET /api/channels` y `PUT /api/channels`. La primera vez se convierte el `mixes.json` de antes.
//
// Hoy hay UNA configuración compartida (la primera de la lista, «Todo»): cada programa del género «En vivo» se abre como
// canal con esos hitos, boletines y parrilla encima.

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sync"
)

// Channel: un canal.
type Channel struct {
	ID         string     `json:"id"`
	Label      string     `json:"label"`
	Program    string     `json:"program"`    // el id del programa principal
	Milestones []string   `json:"milestones"` // los ids de los hitos que lo cortan
	Bulletins  []Bulletin `json:"bulletins"`
	// Priority y Seconds, por id de hito (Miguel, 2026-11-28: «si se pisan, que salga primero uno y luego el pendiente,
	// asignándoles tiempos»). Sin entrada, los de fábrica (`DEFAULT_PRIORITY` y `MILESTONE_DEFS` en src/led/panels.js).
	Priority map[string]int `json:"priority,omitempty"`
	Seconds  map[string]int `json:"seconds,omitempty"`
	// Lineup: la parrilla. La regla, en buildChannel (src/led/panels.js).
	Lineup        []string `json:"lineup,omitempty"`
	LineupIdleSec int      `json:"lineupIdleSec,omitempty"`
	LineupMinSec  int      `json:"lineupMinSec,omitempty"`
	// TV: la programación FIJA, por reloj (Miguel, 2026-11-28: «como si cambiáramos de canal cada cierto tiempo, le damos
	// un tiempo a cada canal, y en la línea de tiempo se ven secciones de color de lo que se está mostrando»). Los
	// programas se turnan en orden, cada uno sus minutos, y la vuelta se repite desde la medianoche: así se sabe de
	// antemano qué sale a cada hora y la barra lo pinta. La regla, en buildChannel y tvSlotAt (src/led/panels.js). Sin
	// `json:",omitempty"`: una lista vacía es «sin TV», no «la de fábrica».
	TV []TVSlot `json:"tv"`
}

// TVSlot: un programa de la TV y cuántos minutos sale en cada vuelta.
type TVSlot struct {
	Program string `json:"program"`
	Minutes int    `json:"minutes"`
}

// defaultTV: los once canales en turnos cortos, una vuelta de 24 minutos (Miguel, 2026-11-28: «sí, cárgala»). Empezó
// con El marcador y El estanque, media hora cada uno.
var defaultTV = []TVSlot{{Program: "today-sales", Minutes: 3}, {Program: "funnel", Minutes: 3}, {Program: "hourly", Minutes: 2}, {Program: "storefronts", Minutes: 2}, {Program: "intraday", Minutes: 2}, {Program: "heartbeat", Minutes: 2}, {Program: "counters", Minutes: 2}, {Program: "day-forecast", Minutes: 2}, {Program: "mosaic", Minutes: 2}, {Program: "latest-sales", Minutes: 2}, {Program: "ticker", Minutes: 2}}

// Bulletin: un boletín. Sale cada EveryMin minutos (a las :00, :10… del reloj del tablero) por Seconds segundos.
type Bulletin struct {
	Panel    string `json:"panel"`
	EveryMin int    `json:"everyMin"`
	Seconds  int    `json:"seconds"`
	Off      bool   `json:"off,omitempty"` // apagado: queda en la lista sin salir
}

var defaultBulletins = []Bulletin{{Panel: "movers", EveryMin: 10, Seconds: 15}}

// defaultChannels: «Todo», con los hitos de verdad (levels.go, reach.go) y la parrilla de fábrica.
var defaultChannels = []Channel{{ID: "all", Label: "Todo", Program: "today-sales",
	Milestones: []string{"milestones", "daily-level", "client-milestones", "amount-milestones", "month-amount-record", "merchant-count", "city-count", "active-merchants", "active-lenders", "day-record", "record", "month-sales-record", "app-milestones", "merchant-milestones", "lender-milestones", "merchant-month-record"},
	Bulletins:  defaultBulletins,
	Lineup:     []string{"funnel", "movers", "intraday", "index", "stories"}, LineupIdleSec: 10, LineupMinSec: 25, TV: defaultTV}}

type channels struct {
	mu   sync.Mutex
	path string
	list []Channel
}

var channelIDRe = regexp.MustCompile(`^[a-z0-9-]{1,40}$`)

// legacyMix: cómo se guardaba una mezcla en mixes.json, para convertirla una vez.
type legacyMix struct {
	ID            string         `json:"id"`
	Label         string         `json:"label"`
	Base          string         `json:"base"`
	Moments       []string       `json:"moments"`
	Scheduled     []Bulletin     `json:"scheduled"`
	Priority      map[string]int `json:"priority"`
	Seconds       map[string]int `json:"seconds"`
	Rotation      []string       `json:"rotation"`
	RotateIdleSec int            `json:"rotateIdleSec"`
	RotateMinSec  int            `json:"rotateMinSec"`
}

func openChannels(dir string) (*channels, error) {
	c := &channels{path: filepath.Join(dir, "channels.json"), list: defaultChannels}
	b, err := os.ReadFile(c.path)
	if os.IsNotExist(err) {
		// la primera vez: lo que estaba guardado como mezclas
		old, legacyErr := os.ReadFile(filepath.Join(dir, "mixes.json"))
		if legacyErr != nil {
			return c, nil
		}
		var mixes []legacyMix
		if err := json.Unmarshal(old, &mixes); err != nil {
			return nil, fmt.Errorf("tempo/.data/mixes.json no se puede leer: %w", err)
		}
		list := make([]Channel, 0, len(mixes))
		for _, m := range mixes {
			list = append(list, Channel{ID: m.ID, Label: m.Label, Program: m.Base, Milestones: m.Moments, Bulletins: m.Scheduled,
				Priority: m.Priority, Seconds: m.Seconds, Lineup: m.Rotation, LineupIdleSec: m.RotateIdleSec, LineupMinSec: m.RotateMinSec})
		}
		if err := c.set(list); err != nil {
			return nil, fmt.Errorf("convertir mixes.json a channels.json: %w", err)
		}
		return c, nil
	}
	if err != nil {
		return nil, err
	}
	var list []Channel
	if err := json.Unmarshal(b, &list); err != nil {
		return nil, fmt.Errorf("tempo/.data/channels.json no se puede leer: %w", err)
	}
	for i := range list {
		if list[i].Bulletins == nil {
			list[i].Bulletins = append([]Bulletin(nil), defaultBulletins...)
		}
		if list[i].TV == nil { // guardado antes de que existiera la TV
			list[i].TV = append([]TVSlot(nil), defaultTV...)
		}
	}
	c.list = list
	return c, nil
}

func (c *channels) all() []Channel {
	c.mu.Lock()
	defer c.mu.Unlock()
	return append([]Channel(nil), c.list...)
}

// set reemplaza todos los canales (la interfaz manda la lista entera). Cada uno necesita id, nombre y programa.
func (c *channels) set(list []Channel) error {
	seen := map[string]bool{}
	for i, x := range list {
		if !channelIDRe.MatchString(x.ID) || seen[x.ID] {
			return fmt.Errorf("el canal %d tiene un id inválido o repetido: %q", i+1, x.ID)
		}
		seen[x.ID] = true
		if x.Label == "" || x.Program == "" {
			return fmt.Errorf("el canal %q necesita nombre y programa", x.ID)
		}
		if list[i].Milestones == nil {
			list[i].Milestones = []string{}
		}
		if list[i].Bulletins == nil {
			list[i].Bulletins = []Bulletin{}
		}
		if list[i].TV == nil {
			list[i].TV = []TVSlot{}
		}
		for _, s := range list[i].TV {
			if s.Program == "" || s.Minutes < 1 || s.Minutes > 240 {
				return fmt.Errorf("el canal %q tiene un programa de la TV inválido: %+v (de 1 a 240 min)", x.ID, s)
			}
		}
		for _, s := range list[i].Bulletins {
			if s.Panel == "" || s.EveryMin < 1 || s.EveryMin > 1440 || s.Seconds < 5 || s.Seconds > 120 {
				return fmt.Errorf("el canal %q tiene un boletín inválido: %+v (cada 1 a 1440 min, de 5 a 120 s)", x.ID, s)
			}
		}
	}
	b, err := json.MarshalIndent(list, "", "  ")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(c.path), 0o755); err != nil {
		return err
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	tmp := c.path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o644); err != nil {
		return err
	}
	if err := os.Rename(tmp, c.path); err != nil {
		return err
	}
	c.list = list
	return nil
}
