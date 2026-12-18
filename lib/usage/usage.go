// Package usage: el historial de uso de my-tools, el mismo que anota Cockpit (cockpit/src-tauri/src/usage.rs). Una
// línea JSON por suceso, un archivo por día (UTC) en ~/Library/Application Support/creditop-my-tools/usage/. Lo
// escriben Cockpit (qué se mira, qué usa Claude), `cmd/usage-run` (cada CLI de bin/ y cada comando de la terminal de
// Code) y lo resume `bin/cockpit usage`. Sólo la biblioteca estándar: usage-run corre en cada llamada a un CLI y tiene
// que compilar rápido y no arrastrar nada.
package usage

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

// Dir: dónde vive el historial.
func Dir() string {
	return filepath.Join(os.Getenv("HOME"), "Library", "Application Support", "creditop-my-tools", "usage")
}

// Record anota un suceso; `at` (ms) lo pone acá si no viene. Nunca falla hacia afuera: si no puede escribir, no escribe.
func Record(ev map[string]any) {
	at, ok := ev["at"].(int64)
	if !ok {
		at = time.Now().UnixMilli()
		ev["at"] = at
	}
	line, err := json.Marshal(ev)
	if err != nil {
		return
	}
	dir := Dir()
	if os.MkdirAll(dir, 0o755) != nil {
		return
	}
	name := filepath.Join(dir, time.UnixMilli(at).UTC().Format("2006-01-02")+".jsonl")
	f, err := os.OpenFile(name, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644)
	if err != nil {
		return
	}
	// una sola escritura: dos procesos que anotan a la vez no mezclan sus líneas
	_, _ = f.Write(append(line, '\n'))
	_ = f.Close()
}

var (
	reEnvAssign = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_]*=`)
	reSubcmd    = regexp.MustCompile(`^[a-z][a-z0-9-]*$`)
	// los tramos de una línea: también un salto, una sustitución `$(…)`, un subshell y un bloque `{ …; }`
	reSplit   = regexp.MustCompile("&&|\\|\\||;|\\||\n|\\$\\(|`|\\(|\\)|\\{|\\}")
	reQuoted  = regexp.MustCompile(`'[^']*'|"(?:[^"\\]|\\.)*"`)
	reHeredoc = regexp.MustCompile(`<<-?\s*['"]?([A-Za-z_][A-Za-z0-9_]*)['"]?`)
)

// withSub: los programas cuya segunda palabra dice qué se hizo (`git commit`, `go test`).
var withSub = map[string]bool{"git": true, "go": true, "npm": true, "npx": true, "pnpm": true, "gh": true, "docker": true,
	"playground": true, "cargo": true, "launchctl": true, "brew": true, "aws": true, "kubectl": true}

// notCommands: un tramo que no es usar una herramienta (`cd x && make y` es `make y`).
var notCommands = map[string]bool{"cd": true, "export": true, "set": true, "unset": true, "source": true, ".": true,
	"sleep": true, "true": true, "false": true, "local": true, "return": true, "break": true, "continue": true,
	"wait": true, "shift": true, "trap": true, "read": true}

// Las palabras de la shell: `for`, `case` y los cierres no son un programa (el tramo se salta); `do`, `if`… van delante
// de uno (se sacan y se sigue).
var (
	shellSkip  = map[string]bool{"for": true, "case": true, "select": true, "done": true, "fi": true, "esac": true, "function": true}
	shellLead  = map[string]bool{"do": true, "then": true, "else": true, "if": true, "elif": true, "while": true, "until": true, "!": true}
	heavySub   = map[string]bool{"go": true, "cargo": true, "docker": true, "npm": true, "npx": true, "pnpm": true, "gh": true, "playground": true, "aws": true, "kubectl": true, "brew": true, "launchctl": true}
	lightProgs = map[string]bool{"cat": true, "head": true, "tail": true, "wc": true, "echo": true, "printf": true, "ls": true,
		"grep": true, "egrep": true, "rg": true, "sed": true, "awk": true, "sort": true, "uniq": true, "cut": true, "tr": true,
		"date": true, "jq": true, "xargs": true, "tee": true, "comm": true, "mkdir": true, "rm": true, "cp": true, "mv": true,
		"touch": true, "test": true, "[": true, "[[": true, "basename": true, "dirname": true, "pwd": true, "which": true,
		"stat": true, "find": true, "realpath": true, "readlink": true, "diff": true, "column": true, "seq": true, "chmod": true}
)

// withoutHeredocs saca el cuerpo de cada heredoc (`<<'EOF' … EOF`): es texto que recibe un programa, no comandos. Sin
// el cierre (la línea llegó cortada), saca hasta el final.
func withoutHeredocs(line string) string {
	var out []string
	var until []string
	for _, l := range strings.Split(line, "\n") {
		if len(until) > 0 {
			if strings.TrimSpace(l) == until[0] {
				until = until[1:]
			}
			continue
		}
		out = append(out, l)
		for _, m := range reHeredoc.FindAllStringSubmatch(l, -1) {
			until = append(until, m[1])
		}
	}
	return strings.Join(out, "\n")
}

// prefixes: lo que va delante del programa de verdad (`time make x`, `nohup bin/y`).
var prefixes = map[string]bool{"time": true, "nohup": true, "env": true, "sudo": true, "exec": true, "command": true}

// CommandKey: de qué se trató una línea de shell, para agruparla sin guardar sus argumentos (pueden traer una clave):
// `make <target>`, `bin/<cli> <sub>`, `git <sub>`… o el programa. "" si no hay ninguno (`cd x`).
//
// Mira TODOS los tramos y se queda con el que pesa (2026-12-18: el informe de Cockpit agrupaba por la primera palabra
// y los primeros puestos eran «for», «t()», «$(date» y «wc»): primero `make` y `bin/`, después docker, go, cargo, npm…,
// después git, después cualquier programa y al final los de texto (cat, grep, wc, sed…); a igual peso, el primero. El
// cuerpo de un heredoc y lo que va entre comillas no son comandos.
func CommandKey(line string) string {
	line = reQuoted.ReplaceAllString(withoutHeredocs(line), " ")
	best, bestScore := "", 0
	for _, seg := range reSplit.Split(line, -1) {
		key, score := segmentKey(strings.Fields(strings.TrimSpace(seg)))
		if score > bestScore {
			best, bestScore = key, score
		}
	}
	return best
}

// segmentKey: el programa de un tramo y cuánto pesa (0: no hay programa).
func segmentKey(words []string) (string, int) {
	for len(words) > 0 && (reEnvAssign.MatchString(words[0]) || prefixes[words[0]] || shellLead[words[0]]) {
		words = words[1:]
	}
	// `$(…)`, `$R`: una variable o una sustitución, no se sabe qué programa es; `t()` define una función
	if len(words) == 0 || strings.HasPrefix(words[0], "$") || notCommands[words[0]] || shellSkip[words[0]] ||
		strings.HasSuffix(words[0], "()") || (len(words) > 1 && words[1] == "()") || strings.ContainsAny(words[0][:1], "-+<>&|=#") {
		return "", 0
	}
	prog, args := words[0], words[1:]
	if filepath.Base(prog) == "make" {
		for i := 0; i < len(args); i++ {
			switch a := args[i]; {
			case a == "-C" || a == "-f" || a == "-I" || a == "-o" || a == "-W":
				i++ // su argumento es una carpeta o un archivo, no el target
			case !strings.HasPrefix(a, "-") && !strings.Contains(a, "="):
				return "make " + a, 6
			}
		}
		return "make", 6
	}
	if i := strings.LastIndex(prog, "bin/"); i >= 0 && !strings.HasPrefix(prog, "/usr/") && !strings.HasPrefix(prog, "/bin/") && !strings.HasPrefix(prog, "/opt/") {
		prog = prog[i:]
		if len(args) > 0 && reSubcmd.MatchString(args[0]) {
			return prog + " " + args[0], 6
		}
		return prog, 6
	}
	prog = filepath.Base(prog)
	score := 3
	switch {
	case heavySub[prog]:
		score = 5
	case prog == "git":
		score = 4
	case lightProgs[prog]:
		score = 1
	}
	if withSub[prog] && len(args) > 0 && reSubcmd.MatchString(args[0]) {
		return prog + " " + args[0], score
	}
	return prog, score
}
