package main

/* El panel «Claude» de una sesión: lo que hace Claude cuando la maneja desde la conversación (bin/jarvis start ·
 * think · finish). No hay proceso: los eventos los manda el CLI. Hasta el 2026-12-13 la API además lanzaba
 * `bin/jarvis ask` (Claude Code por consola, `claude -p`) y le pasaba por stdin la respuesta a un NECESITO/CONFIRMAR;
 * se sacó porque ninguna corrida guardada salió de ahí: el trabajo real lo hace Claude desde la conversación. */

import (
	"errors"
	"strings"
	"sync"
	"time"
)

// AskEvent es una cosa que hizo Claude en la sesión: lo que piensa (think), un comando (act), una captura que mira
// (look), un comando que falló (fail), cómo terminó (result), el flujo que dejó (flow) y avisos (note).
type AskEvent struct {
	Tab  string    `json:"tab"` // la pestaña de este Claude
	N    int       `json:"n"`
	Kind string    `json:"k"`
	Text string    `json:"t"`
	At   time.Time `json:"at"`
}

type Asker struct {
	tab     string // la pestaña (tabs.go): cada una tiene su Claude
	mu      sync.Mutex
	goal    string
	started time.Time
	events  []AskEvent
	// external: hay una meta abierta (start … finish).
	external bool
	keep     string // qué se guarda de la meta (keep.go)
}

// AskState es lo que lee la interfaz: los eventos desde el número since.
type AskState struct {
	Tab      string     `json:"tab"`
	Running  bool       `json:"running"` // hay una meta abierta
	Goal     string     `json:"meta"`
	Started  time.Time  `json:"start"`
	External bool       `json:"external,omitempty"` // la maneja Claude desde la conversación (siempre, desde que no hay ask)
	Keep     string     `json:"keep,omitempty"`     // qué se guarda de la meta: none · run · flow · recipe (keep.go)
	Total    int        `json:"total"`
	Events   []AskEvent `json:"events"`
}

func (a *Asker) State(since int) AskState {
	a.mu.Lock()
	defer a.mu.Unlock()
	if since < 0 { // sólo el estado, sin eventos (para el stream)
		since = len(a.events)
	}
	if since > len(a.events) {
		since = 0
	}
	return AskState{Tab: a.tab, Running: a.external, Goal: a.goal, Started: a.started, External: a.external, Keep: a.keep,
		Total: len(a.events), Events: append([]AskEvent{}, a.events[since:]...)}
}

// Stop cierra la meta abierta sin terminarla (se cerró su pestaña).
func (a *Asker) Stop() {
	a.mu.Lock()
	was := a.external
	a.external = false
	a.mu.Unlock()
	if was {
		hub.Publish("askstate", a.State(-1))
	}
}

// Begin abre una sesión externa (Claude desde la conversación): el panel se limpia y muestra la meta.
func (a *Asker) Begin(goal, keep string) error {
	if strings.TrimSpace(goal) == "" {
		return errors.New("falta la meta")
	}
	a.mu.Lock()
	a.external, a.goal, a.started, a.events = true, strings.TrimSpace(goal), time.Now(), nil
	a.keep = keep
	a.mu.Unlock()
	hub.Publish("askstate", a.State(0))
	return nil
}

// Event suma un evento de la sesión externa (un comando, lo que piensa, cómo terminó). Sin sesión, se ignora:
// los comandos de una prueba suelta no ensucian el panel.
func (a *Asker) Event(kind, text string) {
	a.mu.Lock()
	if !a.external {
		a.mu.Unlock()
		return
	}
	ev := AskEvent{Tab: a.tab, N: len(a.events), Kind: kind, Text: text, At: time.Now()}
	a.events = append(a.events, ev)
	a.mu.Unlock()
	hub.Publish("ask", ev)
}

// SetKeep cambia qué se guarda de la meta en curso (finish --keep).
func (a *Asker) SetKeep(k string) {
	a.mu.Lock()
	a.keep = k
	a.mu.Unlock()
	hub.Publish("askstate", a.State(-1))
}

// End cierra la sesión externa.
func (a *Asker) End() {
	a.mu.Lock()
	a.external, a.keep = false, ""
	a.mu.Unlock()
	hub.Publish("askstate", a.State(-1))
}
