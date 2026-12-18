package main

// Las consolas sobreviven al servidor (Miguel, 2026-12-18: cada reinicio de Code —reinstalar Cockpit, `bin/cockpit
// restart repos`, el guardián cuando falta memoria— le cerraba las consolas con lo que tuvieran corriendo).
//
// Las shells (term.go) ya no viven en el proceso de la API: viven en el «anfitrión de consolas», este mismo binario
// arrancado como `repos term-host`, en su propia sesión (setsid: no cae con el grupo de `make repos`) y escuchando un
// socket de unix con permisos 0600 (~/.cache/my-tools/repos-term.sock: sólo tu usuario llega). El servidor es un
// intermediario: lista, crea y cierra por ese socket, y el websocket de cada pestaña lo pasa tal cual, en los dos
// sentidos. Cuando el servidor vuelve, la interfaz se reengancha sola (Terminal.vue) a la misma shell y ve lo último
// que escribió.
//
// El anfitrión lo levanta el servidor la primera vez que se abre una consola (no al listar: listar sin anfitrión es
// «no hay consolas»). Se apaga solo tras 30 min sin ninguna consola, y a mano con `bin/repos terms stop --apply`, que
// cierra TODAS las shells. ⚠ Un cambio en term.go o en este archivo no le llega al anfitrión que ya corre: corre el
// binario de cuando arrancó (copiado a ~/.cache/my-tools/repos-term-host). Toma el cambio al apagarlo.

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"sync"
	"syscall"
	"time"

	"github.com/coder/websocket"
)

// termProto: la versión de lo que se hablan servidor y anfitrión. Si se cambia el protocolo, se sube, y el servidor
// avisa en su log que el anfitrión es de otra versión.
const termProto = 1

const termHostIdle = 30 * time.Minute

func cacheDir() string {
	home, _ := os.UserHomeDir()
	return filepath.Join(home, ".cache", "my-tools")
}

// defaultTermSock: el socket del anfitrión. REPOS_TERM_SOCK lo cambia (una copia de prueba de Code no debe usar las
// consolas de Miguel).
func defaultTermSock() string {
	if v := os.Getenv("REPOS_TERM_SOCK"); v != "" {
		return v
	}
	return filepath.Join(cacheDir(), "repos-term.sock")
}

// ---------------------------------------------------------------------------------------------------------------
// El anfitrión

type termHost struct {
	terms   *terms
	started time.Time
	srv     *http.Server
	stopped chan struct{}
	once    sync.Once
}

// termHostMain: `repos term-host -sock <ruta> -shell-dir <repos/shell>`. Si ya hay uno escuchando ese socket, sale.
func termHostMain(args []string) {
	fs := flag.NewFlagSet("term-host", flag.ExitOnError)
	sock := fs.String("sock", defaultTermSock(), "el socket de unix donde escucha")
	shellDir := fs.String("shell-dir", "", "los archivos de zsh de la consola (repos/shell)")
	_ = fs.Parse(args)
	log.SetPrefix("repos term-host: ")

	ln, err := listenTermSock(*sock)
	if err != nil {
		log.Print(err)
		return
	}
	h := newTermHost(*shellDir)
	signal.Ignore(syscall.SIGHUP)
	go func() {
		sig := make(chan os.Signal, 1)
		signal.Notify(sig, syscall.SIGINT, syscall.SIGTERM)
		<-sig
		h.stop()
	}()
	go h.idleExit()
	log.Printf("escucha en %s (pid %d)", *sock, os.Getpid())
	h.serve(ln)
	_ = os.Remove(*sock)
	log.Print("apagado")
}

// listenTermSock: el socket, sólo para tu usuario. Si otro anfitrión ya lo atiende, error; si quedó un archivo viejo
// (uno que se cayó), lo reemplaza.
func listenTermSock(sock string) (net.Listener, error) {
	if c, err := net.DialTimeout("unix", sock, time.Second); err == nil {
		c.Close()
		return nil, fmt.Errorf("ya hay un anfitrión en %s", sock)
	}
	if err := os.MkdirAll(filepath.Dir(sock), 0o700); err != nil {
		return nil, err
	}
	_ = os.Remove(sock)
	old := syscall.Umask(0o077)
	ln, err := net.Listen("unix", sock)
	syscall.Umask(old)
	if err != nil {
		return nil, err
	}
	_ = os.Chmod(sock, 0o600)
	return ln, nil
}

func newTermHost(shellDir string) *termHost {
	h := &termHost{terms: newTerms(), started: time.Now(), stopped: make(chan struct{})}
	h.terms.shellDir = shellDir
	h.srv = &http.Server{Handler: h.routes(), ReadHeaderTimeout: 10 * time.Second}
	return h
}

func (h *termHost) serve(ln net.Listener) {
	if err := h.srv.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Print(err)
	}
}

// stop: cierra todas las shells (SIGHUP a cada grupo) y deja de escuchar.
func (h *termHost) stop() {
	h.once.Do(func() {
		h.terms.closeAll()
		close(h.stopped)
		_ = h.srv.Close()
	})
}

// idleExit: sin ninguna consola (ni siquiera una que terminó y sigue en su pestaña) por 30 min, se apaga.
func (h *termHost) idleExit() {
	last := time.Now()
	for {
		select {
		case <-h.stopped:
			return
		case <-time.After(time.Minute):
		}
		if len(h.terms.list()) > 0 {
			last = time.Now()
		} else if time.Since(last) > termHostIdle {
			log.Print("30 min sin consolas")
			h.stop()
			return
		}
	}
}

func (h *termHost) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /info", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{"pid": os.Getpid(), "started": h.started.Format(time.RFC3339),
			"proto": termProto, "terms": len(h.terms.list())})
	})
	mux.HandleFunc("GET /terms", func(w http.ResponseWriter, r *http.Request) {
		out := []map[string]any{}
		for _, t := range h.terms.list() {
			out = append(out, t.view())
		}
		writeJSON(w, http.StatusOK, out)
	})
	mux.HandleFunc("POST /terms", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Cwd        string `json:"cwd"`
			Cols, Rows int
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		home, _ := os.UserHomeDir()
		t, err := h.terms.start(cleanCwd(body.Cwd, home), body.Cols, body.Rows)
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, http.StatusOK, t.view())
	})
	mux.HandleFunc("DELETE /terms/{id}", func(w http.ResponseWriter, r *http.Request) {
		if !h.terms.close(r.PathValue("id")) {
			http.NotFound(w, r)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("GET /terms/{id}/ws", func(w http.ResponseWriter, r *http.Request) {
		t := h.terms.get(r.PathValue("id"))
		if t == nil {
			http.NotFound(w, r)
			return
		}
		conn, err := websocket.Accept(w, r, nil)
		if err != nil {
			return
		}
		conn.SetReadLimit(1 << 20)
		defer conn.CloseNow()
		t.attach(r.Context(), conn)
	})
	mux.HandleFunc("POST /stop", func(w http.ResponseWriter, r *http.Request) {
		n := len(h.terms.list())
		writeJSON(w, http.StatusOK, map[string]any{"closed": n})
		go func() { time.Sleep(100 * time.Millisecond); h.stop() }()
	})
	return mux
}

// ---------------------------------------------------------------------------------------------------------------
// El cliente: lo que usan el servidor y `bin/repos terms`

type termClient struct {
	sock     string
	shellDir string // repos/shell, para el anfitrión que se levante
	workdir  string // donde arranca el anfitrión: my-tools/repos (el monitor de Cockpit lo cuenta como Code)
	mu       sync.Mutex
	http     *http.Client
}

func newTermClient(sock, shellDir, workdir string) *termClient {
	c := &termClient{sock: sock, shellDir: shellDir, workdir: workdir}
	c.http = &http.Client{Transport: &http.Transport{DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
		var d net.Dialer
		return d.DialContext(ctx, "unix", c.sock)
	}}}
	return c
}

func (c *termClient) up() bool {
	conn, err := net.DialTimeout("unix", c.sock, 500*time.Millisecond)
	if err != nil {
		return false
	}
	conn.Close()
	return true
}

// ensure: el anfitrión arriba; si no está, lo levanta en su propia sesión y espera a que escuche (hasta 3 s).
func (c *termClient) ensure() error {
	if c.up() {
		return nil
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.up() {
		return nil
	}
	exe, err := termHostBinary()
	if err != nil {
		return err
	}
	logPath := filepath.Join(cacheDir(), "repos-term.log")
	logf, err := os.OpenFile(logPath, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o600)
	if err != nil {
		return err
	}
	defer logf.Close()
	cmd := exec.Command(exe, "term-host", "-sock", c.sock, "-shell-dir", c.shellDir)
	cmd.Dir = c.workdir
	cmd.Stdout, cmd.Stderr = logf, logf
	cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	if err := cmd.Start(); err != nil {
		return err
	}
	go func() { _ = cmd.Wait() }() // mientras este servidor viva, que no quede zombi; si muere, lo adopta launchd
	for range 60 {
		if c.up() {
			c.checkProto()
			return nil
		}
		time.Sleep(50 * time.Millisecond)
	}
	return fmt.Errorf("el anfitrión de consolas no arrancó: mirá %s", logPath)
}

// termHostBinary: una copia de este binario en ~/.cache/my-tools/repos-term-host. `go run` borra el suyo al salir, y
// con un nombre propio el anfitrión se reconoce en `ps` y en el monitor de Cockpit.
func termHostBinary() (string, error) {
	self, err := os.Executable()
	if err != nil {
		return "", err
	}
	dst := filepath.Join(cacheDir(), "repos-term-host")
	if err := os.MkdirAll(filepath.Dir(dst), 0o700); err != nil {
		return "", err
	}
	in, err := os.Open(self)
	if err != nil {
		return "", err
	}
	defer in.Close()
	tmp, err := os.CreateTemp(filepath.Dir(dst), ".repos-term-host-*")
	if err != nil {
		return "", err
	}
	if _, err := io.Copy(tmp, in); err != nil {
		tmp.Close()
		os.Remove(tmp.Name())
		return "", err
	}
	tmp.Close()
	_ = os.Chmod(tmp.Name(), 0o700)
	return dst, os.Rename(tmp.Name(), dst)
}

type termHostInfo struct {
	Pid     int    `json:"pid"`
	Started string `json:"started"`
	Proto   int    `json:"proto"`
	Terms   int    `json:"terms"`
}

func (c *termClient) info(ctx context.Context) (*termHostInfo, error) {
	var out termHostInfo
	if err := c.do(ctx, http.MethodGet, "/info", nil, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

func (c *termClient) checkProto() {
	if i, err := c.info(context.Background()); err == nil && i.Proto != termProto {
		log.Printf("repos: el anfitrión de consolas (pid %d) habla la versión %d y este servidor la %d: `bin/repos terms stop --apply` lo reemplaza (cierra las consolas)", i.Pid, i.Proto, termProto)
	}
}

func (c *termClient) do(ctx context.Context, method, path string, body, out any) error {
	var rd io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rd = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, "http://term"+path, rd)
	if err != nil {
		return err
	}
	resp, err := c.http.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return errTermNotFound
	}
	if resp.StatusCode >= 300 {
		var e struct{ Error string }
		_ = json.NewDecoder(resp.Body).Decode(&e)
		if e.Error == "" {
			e.Error = resp.Status
		}
		return errors.New(e.Error)
	}
	if out != nil {
		return json.NewDecoder(resp.Body).Decode(out)
	}
	return nil
}

var errTermNotFound = errors.New("no existe esa consola")

// list: las consolas. Sin anfitrión no hay ninguna (no lo levanta: Code pregunta seguido).
func (c *termClient) list(ctx context.Context) ([]map[string]any, error) {
	if !c.up() {
		return []map[string]any{}, nil
	}
	var out []map[string]any
	err := c.do(ctx, http.MethodGet, "/terms", nil, &out)
	return out, err
}

func (c *termClient) create(ctx context.Context, cwd string, cols, rows int) (map[string]any, error) {
	if err := c.ensure(); err != nil {
		return nil, err
	}
	var out map[string]any
	err := c.do(ctx, http.MethodPost, "/terms", map[string]any{"cwd": cwd, "cols": cols, "rows": rows}, &out)
	return out, err
}

func (c *termClient) close(ctx context.Context, id string) (bool, error) {
	if !c.up() {
		return false, nil
	}
	err := c.do(ctx, http.MethodDelete, "/terms/"+id, nil, nil)
	if errors.Is(err, errTermNotFound) {
		return false, nil
	}
	return err == nil, err
}

func (c *termClient) stop(ctx context.Context) (int, error) {
	if !c.up() {
		return 0, nil
	}
	var out struct{ Closed int }
	err := c.do(ctx, http.MethodPost, "/stop", nil, &out)
	return out.Closed, err
}

// proxy: el websocket de la pestaña, pasado tal cual al de la shell en el anfitrión. Primero se engancha al
// anfitrión: si la shell no existe, 404 sin abrir (la interfaz entonces cierra la pestaña).
func (c *termClient) proxy(w http.ResponseWriter, r *http.Request, id string) {
	if !c.up() {
		http.NotFound(w, r)
		return
	}
	back, resp, err := websocket.Dial(r.Context(), "ws://term/terms/"+id+"/ws", &websocket.DialOptions{HTTPClient: c.http})
	if err != nil {
		if resp != nil && resp.StatusCode == http.StatusNotFound {
			http.NotFound(w, r)
		} else {
			http.Error(w, "el anfitrión de consolas no contesta: "+err.Error(), http.StatusBadGateway)
		}
		return
	}
	back.SetReadLimit(16 << 20) // al engancharse llega lo último que escribió la shell (hasta 512 KB) de una vez
	defer back.CloseNow()
	// Sin OriginPatterns, Accept rechaza un Origin que no sea el mismo host: una página de afuera no se engancha.
	front, err := websocket.Accept(w, r, nil)
	if err != nil {
		return
	}
	front.SetReadLimit(1 << 20)
	defer front.CloseNow()
	pipeWS(r.Context(), front, back)
}

// pipeWS copia mensajes en los dos sentidos hasta que uno se corta, y le pasa al otro el mismo cierre: si el anfitrión
// cierra con 1008 (otra ventana tomó la shell), la pestaña ve 1008.
func pipeWS(ctx context.Context, front, back *websocket.Conn) {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	type cut struct {
		fromBack bool
		err      error
	}
	done := make(chan cut, 2)
	copyWS := func(dst, src *websocket.Conn, fromBack bool) {
		for {
			typ, data, err := src.Read(ctx)
			if err != nil {
				done <- cut{fromBack, err}
				return
			}
			if err := dst.Write(ctx, typ, data); err != nil {
				done <- cut{!fromBack, err}
				return
			}
		}
	}
	go copyWS(front, back, true)
	go copyWS(back, front, false)
	c := <-done
	status, reason := websocket.CloseStatus(c.err), ""
	var ce websocket.CloseError
	if errors.As(c.err, &ce) {
		reason = ce.Reason
	}
	if status == -1 {
		status = websocket.StatusGoingAway
	}
	if c.fromBack {
		_ = front.Close(status, reason)
	} else {
		_ = back.Close(websocket.StatusNormalClosure, "")
	}
}
