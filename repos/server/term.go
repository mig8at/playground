package main

// La consola: cada pestaña es una shell de verdad (tu $SHELL, de login) en una PTY, como la terminal de VS Code.
//
// La shell vive en el ANFITRIÓN de consolas (term_host.go), no en la pestaña ni en el servidor de la API: si la interfaz
// se recarga, o el servidor se reinicia, al volver se reengancha a la misma shell y ve lo último que escribió (las
// últimas 512 KB). Se apaga sólo al cerrar la pestaña, al salir de ella (`exit`) o al apagarse el anfitrión: al
// cerrarse la PTY el kernel le manda SIGHUP.
//
// El protocolo del websocket: lo que se escribe y lo que sale va en mensajes BINARIOS, tal cual; los de TEXTO son de
// control, en JSON: la interfaz manda {"type":"resize","cols":…,"rows":…} y el servidor {"type":"exit","code":…}.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/coder/websocket"
	"github.com/creack/pty"
)

const scrollback = 512 << 10

type session struct {
	ID      string    `json:"id"`
	Title   string    `json:"title"`
	Cwd     string    `json:"cwd"`
	Started time.Time `json:"started"`
	Alive   bool      `json:"alive"`
	Code    int       `json:"code"`

	mu   sync.Mutex
	ptmx *os.File
	cmd  *exec.Cmd
	buf  []byte
	conn *websocket.Conn // quien la está mirando; una a la vez (la nueva desplaza a la vieja)
}

type terms struct {
	mu   sync.Mutex
	next int
	all  map[string]*session
	// shellDir: los archivos de zsh de la consola (repos/shell), que cargan los tuyos y suman el anotador de comandos
	// del historial de uso. Vacío: la shell arranca tal cual.
	shellDir string
}

func newTerms() *terms { return &terms{all: map[string]*session{}} }

// usageEnv: con zsh, que lea sus archivos de repos/shell (ZDOTDIR) para anotar cada comando en el historial de uso
// (`bin/cockpit usage`; Miguel, 2026-12-17). Esos archivos cargan primero los tuyos, con tu ZDOTDIR, y al terminar de
// arrancar lo devuelven: una zsh abierta adentro ya es la de siempre. Otra shell arranca sin anotador.
func (t *terms) usageEnv(shell string) []string {
	if t.shellDir == "" || filepath.Base(shell) != "zsh" {
		return nil
	}
	if _, err := os.Stat(filepath.Join(t.shellDir, ".zshrc")); err != nil {
		return nil
	}
	home, _ := os.UserHomeDir()
	user := os.Getenv("ZDOTDIR")
	if user == "" {
		user = home
	}
	cache := os.Getenv("XDG_CACHE_HOME")
	if cache == "" {
		cache = filepath.Join(home, ".cache")
	}
	return []string{"ZDOTDIR=" + t.shellDir, "MY_TOOLS_USER_ZDOTDIR=" + user,
		"MY_TOOLS_USAGE_RUN=" + filepath.Join(cache, "my-tools", "usage-run")}
}

func (t *terms) list() []*session {
	t.mu.Lock()
	defer t.mu.Unlock()
	out := make([]*session, 0, len(t.all))
	for _, s := range t.all {
		out = append(out, s)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Started.Before(out[j].Started) })
	return out
}

func (t *terms) get(id string) *session {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.all[id]
}

func (t *terms) start(cwd string, cols, rows int) (*session, error) {
	shell := os.Getenv("SHELL")
	if shell == "" {
		shell = "/bin/zsh"
	}
	cmd := exec.Command(shell, "-l")
	cmd.Dir = cwd
	// Sin lo de Claude Code: si a Code lo levantó una sesión de Claude, lo que Miguel escribe acá no es de esa sesión
	// (un `bin/chat watch` la suscribiría a ella, y el historial de uso lo contaría como Claude).
	var env []string
	for _, kv := range os.Environ() {
		if !strings.HasPrefix(kv, "CLAUDE_CODE_") && !strings.HasPrefix(kv, "CLAUDECODE=") {
			env = append(env, kv)
		}
	}
	cmd.Env = append(env, "TERM=xterm-256color", "COLORTERM=truecolor", "TERM_PROGRAM=my-tools-repos")
	if os.Getenv("LANG") == "" {
		cmd.Env = append(cmd.Env, "LANG=es_CO.UTF-8")
	}
	cmd.Env = append(cmd.Env, t.usageEnv(shell)...)
	if cols <= 0 || rows <= 0 {
		cols, rows = 120, 30
	}
	ptmx, err := pty.StartWithSize(cmd, &pty.Winsize{Cols: uint16(cols), Rows: uint16(rows)})
	if err != nil {
		return nil, err
	}
	t.mu.Lock()
	t.next++
	s := &session{ID: fmt.Sprintf("t%d", t.next), Title: filepath.Base(cwd), Cwd: cwd, Started: time.Now(), Alive: true,
		ptmx: ptmx, cmd: cmd}
	t.all[s.ID] = s
	t.mu.Unlock()

	go s.pump()
	return s, nil
}

// pump copia lo que escribe la shell al buffer y a quien esté mirando, hasta que termina.
func (s *session) pump() {
	chunk := make([]byte, 32<<10)
	for {
		n, err := s.ptmx.Read(chunk)
		if n > 0 {
			data := append([]byte(nil), chunk[:n]...)
			s.mu.Lock()
			s.buf = append(s.buf, data...)
			if over := len(s.buf) - scrollback; over > 0 {
				s.buf = append([]byte(nil), s.buf[over:]...)
			}
			conn := s.conn
			s.mu.Unlock()
			if conn != nil {
				ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
				_ = conn.Write(ctx, websocket.MessageBinary, data)
				cancel()
			}
		}
		if err != nil {
			break
		}
	}
	code := 0
	if err := s.cmd.Wait(); err != nil {
		var ee *exec.ExitError
		if errors.As(err, &ee) {
			code = ee.ExitCode()
		}
	}
	s.mu.Lock()
	s.Alive, s.Code = false, code
	conn := s.conn
	s.mu.Unlock()
	if conn != nil {
		msg, _ := json.Marshal(map[string]any{"type": "exit", "code": code})
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		_ = conn.Write(ctx, websocket.MessageText, msg)
		cancel()
	}
}

// close apaga la shell (SIGHUP a su grupo, como al cerrar una ventana de terminal) y la saca de la lista.
func (t *terms) close(id string) bool {
	t.mu.Lock()
	s := t.all[id]
	delete(t.all, id)
	t.mu.Unlock()
	if s == nil {
		return false
	}
	s.mu.Lock()
	alive, conn := s.Alive, s.conn
	s.conn = nil
	s.mu.Unlock()
	if alive && s.cmd.Process != nil {
		// pty.Start la arranca con Setsid: su pid es el del grupo. Se le manda a ESE grupo y a nadie más.
		_ = syscall.Kill(-s.cmd.Process.Pid, syscall.SIGHUP)
	}
	_ = s.ptmx.Close()
	if conn != nil {
		conn.Close(websocket.StatusNormalClosure, "cerrada")
	}
	return true
}

func (t *terms) closeAll() {
	for _, s := range t.list() {
		t.close(s.ID)
	}
}

// attach engancha un websocket a la sesión: primero lo que ya escribió, después en vivo.
func (s *session) attach(ctx context.Context, conn *websocket.Conn) {
	s.mu.Lock()
	if old := s.conn; old != nil {
		old.Close(websocket.StatusPolicyViolation, "abierta en otra pestaña")
	}
	s.conn = conn
	replay := append([]byte(nil), s.buf...)
	alive, code := s.Alive, s.Code
	s.mu.Unlock()

	if len(replay) > 0 {
		_ = conn.Write(ctx, websocket.MessageBinary, replay)
	}
	if !alive {
		msg, _ := json.Marshal(map[string]any{"type": "exit", "code": code})
		_ = conn.Write(ctx, websocket.MessageText, msg)
	}

	defer func() {
		s.mu.Lock()
		if s.conn == conn {
			s.conn = nil
		}
		s.mu.Unlock()
	}()
	for {
		typ, data, err := conn.Read(ctx)
		if err != nil {
			return
		}
		if typ == websocket.MessageBinary {
			if _, err := s.ptmx.Write(data); err != nil && !errors.Is(err, io.EOF) {
				return
			}
			continue
		}
		var ctl struct {
			Type       string `json:"type"`
			Cols, Rows int
		}
		if json.Unmarshal(data, &ctl) == nil && ctl.Type == "resize" && ctl.Cols > 0 && ctl.Rows > 0 {
			_ = pty.Setsize(s.ptmx, &pty.Winsize{Cols: uint16(ctl.Cols), Rows: uint16(ctl.Rows)})
		}
	}
}

func (s *session) view() map[string]any {
	s.mu.Lock()
	defer s.mu.Unlock()
	return map[string]any{"id": s.ID, "title": s.Title, "cwd": s.Cwd, "started": s.Started.Format(time.RFC3339),
		"alive": s.Alive, "code": s.Code, "attached": s.conn != nil}
}

func cleanCwd(cwd, fallback string) string {
	if cwd == "" {
		return fallback
	}
	cwd = filepath.Clean(cwd)
	if !filepath.IsAbs(cwd) || strings.Contains(cwd, "\x00") {
		return fallback
	}
	if fi, err := os.Stat(cwd); err != nil || !fi.IsDir() {
		return fallback
	}
	return cwd
}
