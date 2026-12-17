package main

/* Las suscripciones de Claude: qué conversaciones sigue CADA sesión y hasta dónde ya las vio (Miguel, 2026-12-17: «que
 * esté pendiente sólo de ese grupo, para que no se distraiga, y que el servidor le avise a Claude en ese chat»).
 *
 * Antes, «estate pendiente del grupo X» era un Monitor sobre `bin/chat follow`: caduca a los 30 min y, si Claude no lo
 * rearmaba, quedaba sordo sin saberlo; y `follow` sólo ve lo que llega después de arrancar, así que lo que caía en el
 * hueco se perdía. Ahora la memoria la lleva este servidor:
 *
 *   - una suscripción por sesión de Claude (su CLAUDE_CODE_SESSION_ID): las conversaciones que sigue (`#grupo`, un correo)
 *     o todas, y `after`, la posición del historial hasta la que ya le llegó. Lo de otras conversaciones no le llega;
 *   - `GET /api/watches/{session}/next` espera (hasta `timeout`) y devuelve lo que llegó a esas conversaciones desde
 *     `after`, y corre `after`. Si ya había algo esperando, vuelve enseguida: nada se pierde entre una espera y otra;
 *   - `bin/chat next` es esa espera en un comando que termina al primer mensaje: Claude lo deja de fondo y Claude Code
 *     lo despierta cuando termina. El hook de Stop `chat-watch` le recuerda rearmarlo si quedó sin nadie esperando.
 *
 * Se guarda en `watches.json`, al lado del historial: sobrevive a un reinicio del servidor. Una suscripción que nadie
 * espera hace `watchIdle` se borra sola (la sesión se cerró). */

import (
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"creditop/my-tools/chat/cli"
)

// watchIdle: una suscripción sin ninguna espera en este lapso se da por abandonada (la sesión de Claude se cerró).
const watchIdle = 24 * time.Hour

// Watch es lo que sigue una sesión de Claude.
type Watch struct {
	Session string    `json:"session"`
	Label   string    `json:"label,omitempty"` // para mostrar: el título de la sesión o lo que dijo Claude
	Convs   []string  `json:"convs"`           // `#grupo` o un correo; vacío con All
	All     bool      `json:"all"`             // todas las conversaciones
	Mine    bool      `json:"mine"`            // también lo que sale de esta cuenta (por defecto sólo lo de los demás)
	After   int       `json:"after"`           // la posición del historial hasta la que ya le llegó
	Since   time.Time `json:"since"`
	Polled  time.Time `json:"polled"`            // la última vez que alguien esperó o recibió
	Waiting bool      `json:"waiting,omitempty"` // hay una espera abierta ahora (no se guarda: se calcula)
}

type watchStore struct {
	mu      sync.Mutex
	path    string
	watches map[string]*Watch
	waiting map[string]int // esperas abiertas por sesión
	changed chan struct{}  // se cierra y se reemplaza cada vez que entra un mensaje: despierta a las esperas
}

var watches = &watchStore{watches: map[string]*Watch{}, waiting: map[string]int{}, changed: make(chan struct{})}

var reSession = regexp.MustCompile(`^[A-Za-z0-9_-]{6,80}$`)

func (s *watchStore) load(dir string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.path = filepath.Join(dir, "watches.json")
	if b, err := os.ReadFile(s.path); err == nil {
		var list []*Watch
		if json.Unmarshal(b, &list) == nil {
			for _, w := range list {
				if w.Session != "" {
					s.watches[w.Session] = w
				}
			}
		}
	}
}

// saveLocked guarda la lista; llamar con el candado tomado.
func (s *watchStore) saveLocked() {
	if s.path == "" {
		return
	}
	list := make([]*Watch, 0, len(s.watches))
	for _, w := range s.watches {
		list = append(list, w)
	}
	sort.Slice(list, func(i, j int) bool { return list[i].Since.Before(list[j].Since) })
	if b, err := json.MarshalIndent(list, "", "  "); err == nil {
		_ = writeAtomic(s.path, b)
	}
}

// notify: entró algo al historial; las esperas abiertas miran si es para ellas.
func (s *watchStore) notify() {
	s.mu.Lock()
	close(s.changed)
	s.changed = make(chan struct{})
	s.mu.Unlock()
}

// pruneLocked borra las suscripciones abandonadas.
func (s *watchStore) pruneLocked(now time.Time) {
	for id, w := range s.watches {
		if s.waiting[id] == 0 && now.Sub(w.Polled) > watchIdle {
			delete(s.watches, id)
		}
	}
}

func (w *Watch) wants(m cli.Message) bool {
	if m.Dir == "out" && !w.Mine {
		return false
	}
	if w.All {
		return true
	}
	conv := conversationOf(m)
	for _, c := range w.Convs {
		if c == conv {
			return true
		}
	}
	return false
}

func (s *watchStore) view(w *Watch) Watch {
	v := *w
	v.Convs = append([]string{}, w.Convs...)
	v.Waiting = s.waiting[w.Session] > 0
	return v
}

// normConv: `#grupo` en minúsculas o un correo en minúsculas, como `conversationOf`.
func normConv(c string) string {
	return strings.ToLower(strings.TrimSpace(c))
}

// pending: lo que llegó para `w` desde su `after`, con su posición. Sin candado: lee el historial.
func pendingFor(w Watch) ([]historyEntry, int) {
	all := chatHistory.all()
	var out []historyEntry
	for i := w.After + 1; i < len(all); i++ {
		if w.wants(all[i]) {
			out = append(out, historyEntry{Seq: i, With: conversationOf(all[i]), Message: all[i]})
		}
	}
	return out, len(all) - 1
}

func watchHandlers(mux *http.ServeMux) {
	// Suscribir (o sumar conversaciones): {session, convs, all, mine, label}. Lo nuevo cuenta desde ahora.
	mux.HandleFunc("POST /api/watches", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Session string   `json:"session"`
			Convs   []string `json:"convs"`
			All     bool     `json:"all"`
			Mine    bool     `json:"mine"`
			Label   string   `json:"label"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(&in); err != nil || !reSession.MatchString(in.Session) {
			fail(w, http.StatusBadRequest, errors.New("el cuerpo va en JSON: {session, convs, all}; session es el id de la sesión de Claude"))
			return
		}
		if !in.All && len(in.Convs) == 0 {
			fail(w, http.StatusBadRequest, errors.New("decí qué seguir: convs (#grupo o un correo) o all"))
			return
		}
		if chatHistory == nil {
			fail(w, http.StatusServiceUnavailable, errors.New("el chat no tiene historial"))
			return
		}
		last := len(chatHistory.all()) - 1
		now := time.Now()
		watches.mu.Lock()
		cur := watches.watches[in.Session]
		if cur == nil {
			cur = &Watch{Session: in.Session, After: last, Since: now}
			watches.watches[in.Session] = cur
		}
		cur.Polled = now
		cur.All = cur.All || in.All
		cur.Mine = cur.Mine || in.Mine
		if in.Label != "" {
			cur.Label = in.Label
		}
		for _, c := range in.Convs {
			if c = normConv(c); c != "" && !hasString(cur.Convs, c) {
				cur.Convs = append(cur.Convs, c)
			}
		}
		watches.pruneLocked(now)
		watches.saveLocked()
		out := watches.view(cur)
		watches.mu.Unlock()
		writeJSON(w, http.StatusOK, out)
	})

	// Todas (para Cockpit, el hook y `bin/chat watch --list`).
	mux.HandleFunc("GET /api/watches", func(w http.ResponseWriter, r *http.Request) {
		watches.mu.Lock()
		watches.pruneLocked(time.Now())
		out := []Watch{}
		for _, x := range watches.watches {
			out = append(out, watches.view(x))
		}
		watches.mu.Unlock()
		sort.Slice(out, func(i, j int) bool { return out[i].Since.Before(out[j].Since) })
		writeJSON(w, http.StatusOK, map[string]any{"watches": out})
	})

	mux.HandleFunc("GET /api/watches/{session}", func(w http.ResponseWriter, r *http.Request) {
		watches.mu.Lock()
		x := watches.watches[r.PathValue("session")]
		var out Watch
		if x != nil {
			out = watches.view(x)
		}
		watches.mu.Unlock()
		if x == nil {
			fail(w, http.StatusNotFound, errors.New("esta sesión no sigue ninguna conversación"))
			return
		}
		writeJSON(w, http.StatusOK, out)
	})

	// Dejar de seguir: `?conv=#grupo` saca una; sin eso, la suscripción entera.
	mux.HandleFunc("DELETE /api/watches/{session}", func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("session")
		watches.mu.Lock()
		defer watches.mu.Unlock()
		x := watches.watches[id]
		if x == nil {
			writeJSON(w, http.StatusOK, map[string]any{"removed": false})
			return
		}
		if conv := normConv(r.URL.Query().Get("conv")); conv != "" {
			keep := x.Convs[:0]
			for _, c := range x.Convs {
				if c != conv {
					keep = append(keep, c)
				}
			}
			x.Convs = keep
			if conv == "all" {
				x.All = false
			}
			if len(x.Convs) > 0 || x.All {
				watches.saveLocked()
				writeJSON(w, http.StatusOK, watches.view(x))
				return
			}
		}
		delete(watches.watches, id)
		watches.saveLocked()
		close(watches.changed) // la espera abierta de esa sesión se entera y termina (410), en vez de quedar hasta su tope
		watches.changed = make(chan struct{})
		writeJSON(w, http.StatusOK, map[string]any{"removed": true})
	})

	// Esperar lo próximo: devuelve lo que llegó a sus conversaciones desde `after` (todo, no sólo uno) y corre `after`.
	// Si no llega nada en `timeout` segundos (por defecto 600, tope 1800), 204: el que espera vuelve a pedir.
	mux.HandleFunc("GET /api/watches/{session}/next", func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("session")
		timeout := 600 * time.Second
		if v := r.URL.Query().Get("timeout"); v != "" {
			if n, err := strconv.Atoi(v); err == nil && n > 0 {
				timeout = min(time.Duration(n)*time.Second, 1800*time.Second)
			}
		}
		if chatHistory == nil {
			fail(w, http.StatusServiceUnavailable, errors.New("el chat no tiene historial"))
			return
		}
		watches.mu.Lock()
		if watches.watches[id] == nil {
			watches.mu.Unlock()
			fail(w, http.StatusNotFound, errors.New("esta sesión no sigue ninguna conversación: primero `bin/chat watch <#grupo|persona>`"))
			return
		}
		watches.waiting[id]++
		watches.watches[id].Polled = time.Now()
		watches.mu.Unlock()
		defer func() {
			watches.mu.Lock()
			if watches.waiting[id]--; watches.waiting[id] <= 0 {
				delete(watches.waiting, id)
			}
			watches.mu.Unlock()
		}()
		deadline := time.NewTimer(timeout)
		defer deadline.Stop()
		for {
			watches.mu.Lock()
			x := watches.watches[id]
			if x == nil {
				watches.mu.Unlock()
				fail(w, http.StatusGone, errors.New("la suscripción se borró mientras esperaba"))
				return
			}
			snapshot, wake := *x, watches.changed
			watches.mu.Unlock()
			if got, last := pendingFor(snapshot); len(got) > 0 {
				watches.mu.Lock()
				if x := watches.watches[id]; x != nil {
					x.After, x.Polled = last, time.Now()
					watches.saveLocked()
				}
				watches.mu.Unlock()
				writeJSON(w, http.StatusOK, map[string]any{"messages": got, "files": chatHistory.savedFiles()})
				return
			} else if last > snapshot.After {
				// nada para ella: la próxima vuelta no vuelve a recorrer lo de otras conversaciones
				watches.mu.Lock()
				if x := watches.watches[id]; x != nil && x.After < last {
					x.After = last
				}
				watches.mu.Unlock()
			}
			select {
			case <-wake:
			case <-deadline.C:
				w.WriteHeader(http.StatusNoContent)
				return
			case <-r.Context().Done():
				return
			}
		}
	})
}

func hasString(list []string, s string) bool {
	for _, x := range list {
		if x == s {
			return true
		}
	}
	return false
}
