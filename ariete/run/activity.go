package run

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
	"time"
)

// Activity es la bitácora que comparten la consola y el servidor: la consola agrega renglones a
// `ariete/.runs/activity.jsonl` y el servidor los manda a la pantalla. Así lo que hace `bin/ariete` se ve en vivo sin
// que la consola dependa de que el servidor esté arriba.
type Activity struct {
	path string
	mu   sync.Mutex
}

// Note es un renglón: cuándo, el tono (ok · warn · bad · info) y qué pasó.
type Note struct {
	At   time.Time `json:"at"`
	Tone string    `json:"tone"`
	Text string    `json:"text"`
}

const maxActivityBytes = 1 << 20

func ActivityPath(root string) string {
	return filepath.Join(root, "ariete", ".runs", "activity.jsonl")
}

func NewActivity(root string) *Activity { return &Activity{path: ActivityPath(root)} }

func (a *Activity) Note(tone, text string) {
	a.mu.Lock()
	defer a.mu.Unlock()
	_ = os.MkdirAll(filepath.Dir(a.path), 0o755)
	if st, err := os.Stat(a.path); err == nil && st.Size() > maxActivityBytes {
		_ = os.Rename(a.path, a.path+".1")
	}
	f, err := os.OpenFile(a.path, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644)
	if err != nil {
		return
	}
	defer f.Close()
	raw, _ := json.Marshal(Note{At: time.Now(), Tone: tone, Text: text})
	_, _ = f.Write(append(raw, '\n'))
}
