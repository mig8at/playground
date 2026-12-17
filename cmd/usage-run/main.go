// usage-run anota en el historial de uso (lib/usage) cada CLI de bin/ y cada comando de la terminal de Code (Miguel,
// 2026-12-17: «saber qué es lo que realmente se está usando y qué no»). No lo corre nadie a mano:
//
//	usage-run <cli> <envoltorio> [args…]      lo llama bin/lib/usage.sh desde el envoltorio de cada CLI: corre el
//	                                          envoltorio otra vez (ya sin anotar), le pasa las señales, anota cuánto
//	                                          tardó, cómo terminó y quién lo llamó, y sale con su mismo código
//	usage-run --term <ms> <código> <carpeta> <línea>   lo llama la terminal de Code (repos/server/shell) después de
//	                                          cada comando que escribe Miguel
//
// De los argumentos sólo queda el subcomando (`bin/pg sql`), nunca el resto: pueden traer una clave.
package main

import (
	"errors"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"
	"unsafe"

	"creditop/my-tools/lib/usage"
)

func main() {
	args := os.Args[1:]
	if len(args) > 0 && args[0] == "--term" {
		term(args[1:])
		return
	}
	if len(args) < 2 {
		os.Stderr.WriteString("usage-run <cli> <envoltorio> [args…] · usage-run --term <ms> <código> <carpeta> <línea>\n")
		os.Exit(2)
	}
	os.Exit(wrap(args[0], args[1], args[2:]))
}

// who: quién llamó. Una terminal es Miguel (primero: lo que levanta una app que abrió Claude puede heredar su sesión,
// pero las herramientas de Claude no corren en una terminal); Claude Code deja su sesión en el entorno; lo demás corre
// solo (Cockpit, un servicio de fondo, un hook).
func who() (string, string) {
	if isTerminal(os.Stdin) {
		return "miguel", ""
	}
	if s := os.Getenv("CLAUDE_CODE_SESSION_ID"); s != "" {
		return "claude", s
	}
	return "auto", ""
}

// isTerminal: lo mismo que isatty(3). «Dispositivo de caracteres» no alcanza: /dev/null también lo es, y es la entrada
// de casi todo lo que corre sin nadie.
func isTerminal(f *os.File) bool {
	var t syscall.Termios
	_, _, errno := syscall.Syscall(syscall.SYS_IOCTL, f.Fd(), uintptr(syscall.TIOCGETA), uintptr(unsafe.Pointer(&t)))
	return errno == 0
}

func wrap(cli, wrapper string, args []string) int {
	cmd := exec.Command(wrapper, args...)
	cmd.Stdin, cmd.Stdout, cmd.Stderr = os.Stdin, os.Stdout, os.Stderr
	// El envoltorio, esta vez, no vuelve a pasar por acá.
	cmd.Env = append(os.Environ(), "MY_TOOLS_USAGE_INNER=1")
	// Ctrl-C y Ctrl-\ ya le llegan al CLI desde la terminal (es del mismo grupo): acá se ignoran, o le llegarían dos
	// veces. Un TERM o un HUP dirigido a este proceso (parar una tarea de fondo) sí se le pasa: si no, el CLI quedaría
	// huérfano corriendo.
	signal.Ignore(syscall.SIGINT, syscall.SIGQUIT)
	forward := make(chan os.Signal, 4)
	signal.Notify(forward, syscall.SIGTERM, syscall.SIGHUP)
	start := time.Now()
	if err := cmd.Start(); err != nil {
		os.Stderr.WriteString("usage-run: " + err.Error() + "\n")
		return 127
	}
	go func() {
		for s := range forward {
			_ = cmd.Process.Signal(s)
		}
	}()
	err := cmd.Wait()
	code := 0
	var exit *exec.ExitError
	if errors.As(err, &exit) {
		code = exit.ExitCode()
		if st, ok := exit.Sys().(syscall.WaitStatus); ok && st.Signaled() {
			code = 128 + int(st.Signal())
		}
	} else if err != nil {
		code = 1
	}
	key := usage.CommandKey("bin/" + cli + " " + strings.Join(args, " "))
	by, session := who()
	ev := map[string]any{"t": "cli", "key": key, "who": by, "ms": time.Since(start).Milliseconds(), "exit": code,
		"at": start.UnixMilli()}
	if session != "" {
		ev["session"] = session
	}
	usage.Record(ev)
	return code
}

// term: un comando de la terminal de Code. Se guarda su clave y la carpeta (dónde se trabajó), no la línea.
func term(args []string) {
	if len(args) < 4 {
		return
	}
	ms, _ := strconv.ParseInt(args[0], 10, 64)
	code, _ := strconv.Atoi(args[1])
	key := usage.CommandKey(args[3])
	if key == "" {
		return
	}
	dir := args[2]
	if home := os.Getenv("HOME"); home != "" {
		for _, base := range []string{filepath.Join(home, "Desktop", "CREDITOP", "github"), filepath.Join(home, "Desktop", "CREDITOP")} {
			if rel, err := filepath.Rel(base, dir); err == nil && !strings.HasPrefix(rel, "..") {
				dir = strings.SplitN(rel, string(filepath.Separator), 2)[0]
				break
			}
		}
		if strings.HasPrefix(dir, home) {
			dir = "~" + strings.TrimPrefix(dir, home)
		}
	}
	usage.Record(map[string]any{"t": "term", "key": key, "ms": ms, "exit": code, "dir": dir,
		"at": time.Now().UnixMilli() - ms})
}
