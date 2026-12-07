package main

// El inventario del modo QA: en qué estado tiene la plataforma REAL cada teléfono de candado/qa-phones.json, para elegir
// el equipo actual (uno enrolado) y el nuevo (uno libre) de un cambio de IMEI. Sólo consultas de estado: no se escribe
// nada ni se anota en el registro de llamadas (son muchas y no cambian nada).
//
// Lo que se sabe de la plataforma real (medido el 2026-12-04):
//   - un IMEI que no tiene vuelve pelado (id, COMPLETED, unlocked, tenant), sin `createdAt` ni `stateInfo`: libre;
//   - recién enrolado pasa a «Ready For Use» (a veces en segundos, a veces se queda en «Idle» con la transición en cola,
//     y mientras tanto no se puede liberar);
//   - liberado sigue con COMPLETED pero `stateInfo` «Released», y no se puede volver a enrolar (409).

import (
	"net/http"
	"net/url"
	"sync"
	"time"
)

const qaInventoryTTL = time.Minute

type qaInventoryItem struct {
	IMEI    string `json:"imei"`
	Name    string `json:"name"`
	Virtual bool   `json:"virtual"`
	Credit  string `json:"credit,omitempty"`
	// free · ready · transition · active · locked · released · unknown (la consulta falló)
	Kind   string   `json:"kind"`
	State  string   `json:"state,omitempty"`
	Queue  []string `json:"queue,omitempty"`
	Model  string   `json:"model,omitempty"`
	Status int      `json:"status,omitempty"`
	Error  string   `json:"error,omitempty"`
}

type qaInventory struct {
	At    time.Time         `json:"at"`
	Items []qaInventoryItem `json:"items"`
}

var (
	qaInvMu    sync.Mutex
	qaInvCache *qaInventory
)

// qaKind clasifica la respuesta de la consulta de estado de un IMEI.
func qaKind(c *Call) (kind, state, model string, queue []string) {
	if c.Error != "" || !c.OK {
		return "unknown", "", "", nil
	}
	m, _ := c.Body.(map[string]any)
	ds, _ := m["devices"].([]any)
	if len(ds) == 0 {
		return "free", "", "", nil
	}
	d, _ := ds[0].(map[string]any)
	state, _ = d["stateInfo"].(string)
	created, _ := d["createdAt"].(string)
	if state == "" && created == "" {
		return "free", "", "", nil
	}
	if q, ok := d["transitionQueue"].([]any); ok {
		for _, x := range q {
			if s, ok := x.(string); ok {
				queue = append(queue, s)
			}
		}
	}
	model, _ = d["marketName"].(string)
	if model == "" {
		model, _ = d["model"].(string)
	}
	switch {
	case state == "Released":
		kind = "released"
	case len(queue) > 0:
		kind = "transition"
	case state == "Ready For Use":
		kind = "ready"
	case state == "Locked":
		kind = "locked"
	default:
		kind = "active"
	}
	return kind, state, model, queue
}

// inventory consulta los teléfonos de a ocho a la vez. Con `fresh` no usa lo guardado.
func (s *Server) qaInventory(fresh bool) *qaInventory {
	qaInvMu.Lock()
	defer qaInvMu.Unlock()
	if !fresh && qaInvCache != nil && time.Since(qaInvCache.At) < qaInventoryTTL {
		return qaInvCache
	}
	phones := readQAPhones().Phones
	items := make([]qaInventoryItem, len(phones))
	sem := make(chan struct{}, 8)
	var wg sync.WaitGroup
	for i, p := range phones {
		wg.Add(1)
		go func(i int, p qaPhone) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			c := s.callGatewayAt(s.qaGatewayAt, "GET", "/devices/status?deviceIds="+url.QueryEscape(p.IMEI), qaTenant, nil)
			kind, state, model, queue := qaKind(c)
			items[i] = qaInventoryItem{IMEI: p.IMEI, Name: p.Name, Virtual: p.Virtual, Credit: p.Credit, Kind: kind,
				State: state, Queue: queue, Model: model, Status: c.Status, Error: c.Error}
		}(i, p)
	}
	wg.Wait()
	// Si el que quedó sin liberar ya figura liberado (se liberó por otro lado, p. ej. con el motivo SOLD_FOR_CASH que el
	// cambio de acá no manda), la marca ya no dice nada y sólo traba el próximo cambio.
	s.mu.Lock()
	for _, it := range items {
		if it.Kind == "released" && it.IMEI == s.st.QAReleasePending {
			s.st.QAReleasePending = ""
			s.event(Event{Source: "qa", Op: "release", Detail: it.IMEI + " ya figura desenrolado en la plataforma: deja de estar pendiente"})
			s.save()
		}
	}
	s.mu.Unlock()
	qaInvCache = &qaInventory{At: time.Now(), Items: items}
	return qaInvCache
}

// qaInventoryForget hace que la próxima lectura vuelva a consultar (después de enrolar, cambiar o liberar).
func qaInventoryForget() {
	qaInvMu.Lock()
	qaInvCache = nil
	qaInvMu.Unlock()
}

func (s *Server) qaInventoryAPI(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, 200, s.qaInventory(r.URL.Query().Get("fresh") == "1"))
}
