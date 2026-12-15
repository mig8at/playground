// Package llamaserve levanta un llama-server (u otro servidor local, con Command) a pedido y lo deja apagarse solo cuando no se usa: el primero que lo
// necesita lo arranca desprendido de su terminal, cada uso deja una marca de tiempo, y un vigía de shell lo apaga al
// pasar el tiempo sin uso. No depende de que el que lo arrancó siga vivo (sirve también desde `go run`).
package llamaserve

import (
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"

	"creditop/my-tools/lib/machine"
)

// Spec: qué servidor y dónde lleva su estado (~/.cache/my-tools/<Name>: pid, last-use y server.log).
type Spec struct {
	Name string        // p. ej. "knowledge-embed"
	Port int           // en 127.0.0.1
	Args []string      // lo que va después de `llama-server` (-m, --embedding…), sin --host ni --port
	Idle time.Duration // sin uso tanto tiempo, se apaga
	// Command: otro servidor en vez de llama-server (p. ej. el python de un entorno y su script). Se le agrega
	// `--port <Port>` y tiene que contestar GET /health con 200 y un JSON {"ok": true} (o {"status":"ok"}, como
	// llama-server) recién cuando está listo: Healthy no acepta otra cosa. Args no se usa.
	Command []string
}

func (s Spec) dir() string {
	base := os.Getenv("XDG_CACHE_HOME")
	if base == "" {
		home, _ := os.UserHomeDir()
		base = filepath.Join(home, ".cache")
	}
	return filepath.Join(base, "my-tools", s.Name)
}

func (s Spec) URL() string { return "http://127.0.0.1:" + strconv.Itoa(s.Port) }

// Healthy: el servidor que contesta /health es uno de los nuestros y está listo. No alcanza con un 200: otra app en el
// mismo puerto (un Vite, que devuelve su index.html para cualquier ruta) también lo da, y entonces los pedidos irían a
// ella. Cuenta sólo un JSON que diga que está listo: llama-server contesta {"status":"ok"} (503 mientras carga el
// modelo) y los servidores de speech (tts_server.py, asr_server.py) {"ok": true}.
func (s Spec) Healthy() bool { return healthyAt(s.URL() + "/health") }

func healthyAt(url string) bool {
	c := http.Client{Timeout: 2 * time.Second}
	resp, err := c.Get(url)
	if err != nil {
		return false
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return false
	}
	var body struct {
		Status string `json:"status"`
		OK     bool   `json:"ok"`
	}
	if json.NewDecoder(io.LimitReader(resp.Body, 64<<10)).Decode(&body) != nil {
		return false
	}
	return body.Status == "ok" || body.OK
}

// Touch deja la marca de uso que mira el vigía.
func (s Spec) Touch() {
	os.MkdirAll(s.dir(), 0o755)
	p := filepath.Join(s.dir(), "last-use")
	if f, err := os.Create(p); err == nil {
		f.Close()
	}
	now := time.Now()
	os.Chtimes(p, now, now)
}

// Ensure deja el servidor contestando: si no está, lo arranca con su vigía y espera hasta `wait`.
func (s Spec) Ensure(wait time.Duration) error {
	if s.Healthy() {
		s.Touch()
		return nil
	}
	// Si algo ya escucha en el puerto, no se lanza otro: o es el nuestro ocupado (Libra atiende de a un pedido y su
	// /health espera a que termine la síntesis; llama-server contesta 503 mientras carga) o es otra app. Lanzar uno
	// nuevo chocaba con el puerto, truncaba el server.log del vivo y pisaba su pid, y Stop quedaba apuntando a un
	// proceso muerto. Se espera a que el que está conteste.
	if portBusy(s.Port) {
		if s.waitHealthy(wait) {
			s.Touch()
			return nil
		}
		return fmt.Errorf("el puerto %d está tomado y no contesta como %s en %s: ¿otra app en ese puerto? (lsof -iTCP:%d -sTCP:LISTEN)",
			s.Port, s.Name, wait, s.Port)
	}
	if len(s.Command) == 0 {
		if _, err := exec.LookPath("llama-server"); err != nil {
			return fmt.Errorf("falta llama-server: %s", machine.InstallHint("llama-server"))
		}
	}
	os.MkdirAll(s.dir(), 0o755)
	logf, err := os.OpenFile(filepath.Join(s.dir(), "server.log"), os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o644)
	if err != nil {
		return err
	}
	defer logf.Close()
	s.Touch()
	args := append([]string{"--host", "127.0.0.1", "--port", strconv.Itoa(s.Port), "--no-webui"}, s.Args...)
	cmd := exec.Command("llama-server", args...)
	if len(s.Command) > 0 {
		cmd = exec.Command(s.Command[0], append(append([]string{}, s.Command[1:]...), "--port", strconv.Itoa(s.Port))...)
	}
	cmd.Stdout, cmd.Stderr = logf, logf
	cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	if err := cmd.Start(); err != nil {
		return err
	}
	pid := cmd.Process.Pid
	cmd.Process.Release()
	os.WriteFile(filepath.Join(s.dir(), "pid"), []byte(strconv.Itoa(pid)), 0o644)
	// el vigía: cada 30 s, si el servidor ya no está, termina; si la marca de uso es más vieja que Idle, lo apaga
	mins := int(s.Idle.Minutes())
	if mins < 1 {
		mins = 1
	}
	watch := fmt.Sprintf(`while sleep 30; do kill -0 %d 2>/dev/null || exit 0; `+
		`if [ -n "$(find %q -mmin +%d 2>/dev/null)" ]; then kill %d; exit 0; fi; done`,
		pid, filepath.Join(s.dir(), "last-use"), mins, pid)
	w := exec.Command("/bin/sh", "-c", watch)
	w.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	if err := w.Start(); err == nil {
		w.Process.Release()
	}
	if s.waitHealthy(wait) {
		return nil
	}
	return fmt.Errorf("el servidor %s no contestó en %s (mirá %s)", s.Name, wait, filepath.Join(s.dir(), "server.log"))
}

// waitHealthy pregunta /health hasta que conteste listo o pase `wait`.
func (s Spec) waitHealthy(wait time.Duration) bool {
	deadline := time.Now().Add(wait)
	for time.Now().Before(deadline) {
		if s.Healthy() {
			return true
		}
		time.Sleep(300 * time.Millisecond)
	}
	return false
}

// portBusy: algo acepta conexiones en 127.0.0.1:port. La conexión la completa el sistema aunque el servidor esté
// ocupado con otro pedido, así que sirve también para un servidor de un solo hilo.
func portBusy(port int) bool {
	c, err := net.DialTimeout("tcp", "127.0.0.1:"+strconv.Itoa(port), 300*time.Millisecond)
	if err != nil {
		return false
	}
	c.Close()
	return true
}

// Stop apaga el servidor que arrancó este paquete (por su pid guardado).
func (s Spec) Stop() bool {
	raw, err := os.ReadFile(filepath.Join(s.dir(), "pid"))
	pid, _ := strconv.Atoi(strings.TrimSpace(string(raw)))
	if err != nil || pid <= 0 {
		return false
	}
	p, err := os.FindProcess(pid)
	return err == nil && p.Signal(syscall.SIGTERM) == nil
}
