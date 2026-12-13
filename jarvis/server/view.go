package main

/* QUÉ PESTAÑA ESTÁ MIRANDO LA PERSONA: la extensión avisa (`user.view`) la pestaña activa de la ventana con foco y si
 * Chrome tiene el foco. Sirve para mostrarlo (`tabs`, `chrome` y la vista «Todas» marcan la sesión que está mirando) y
 * para saber qué perfil es el activo (profiles.go). Hasta el 2026-12-13 también servía para no robarle la vista al
 * traer al frente un sitio «front» (`chrome.tabs.surface`): el foco por sitio se sacó, Claude trabaja siempre detrás. */

import (
	"encoding/json"
	"time"
)

// UserView es lo último que avisó la extensión.
type UserView struct {
	TabID    int    `json:"tabId"`
	WindowID int    `json:"windowId"`
	Focused  bool   `json:"focused"` // Chrome tiene el foco (si la persona está en otra app, false)
	Title    string `json:"title,omitempty"`
	URL      string `json:"url,omitempty"`
}

func (b *ChromeBridge) setView(raw json.RawMessage) {
	var v UserView
	if json.Unmarshal(raw, &v) != nil {
		return
	}
	b.mu.Lock()
	b.view = v
	if v.Focused {
		b.focusedAt = time.Now() // para elegir el perfil activo entre varios (profiles.go)
	}
	b.mu.Unlock()
}

// View es lo que la persona está mirando ahora (cero si la extensión todavía no avisó o es vieja).
func (b *ChromeBridge) View() UserView {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.view
}

// looking dice si la persona tiene esa pestaña delante (Chrome con foco y esa pestaña activa en la ventana con foco).
func (b *ChromeBridge) looking(tabID int) bool {
	v := b.View()
	return tabID != 0 && v.Focused && v.TabID == tabID
}
