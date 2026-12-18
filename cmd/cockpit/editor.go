package main

/* `bin/cockpit editor [status|on|off] [--json]`: Cockpit (Code) como la app que abre el texto y el código en macOS
 * (Miguel, 2026-12-18). Lo hace cockpit/scripts/default-editor.swift con LaunchServices; acá se compila una vez (a
 * ~/.cache/my-tools, de nuevo si cambia) y se muestra lo que devuelve. `on` guarda antes qué app abría cada tipo, y
 * `off` los devuelve a esa app. */

import (
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
)

const cockpitApp = "/Applications/Cockpit.app"

type editorType struct {
	Type    string `json:"type"`
	Label   string `json:"label"`
	Handler string `json:"handler"`
	Before  string `json:"before"`
}

func editorCmd(args []string) int {
	mode := "status"
	if len(args) > 0 && !strings.HasPrefix(args[0], "-") {
		mode, args = args[0], args[1:]
	}
	fs := flag.NewFlagSet("editor", flag.ContinueOnError)
	asJSON := fs.Bool("json", false, "la salida en JSON")
	if fs.Parse(args) != nil {
		return 2
	}
	if mode != "status" && mode != "on" && mode != "off" {
		fmt.Fprintln(os.Stderr, "cockpit editor: status, on u off")
		return 2
	}
	home := os.Getenv("HOME")
	root := os.Getenv("MY_TOOLS_ROOT") // lo pone bin/cockpit
	if root == "" {
		root, _ = os.Getwd()
	}
	bin, err := buildSwift(filepath.Join(root, "cockpit", "scripts", "default-editor.swift"), filepath.Join(home, ".cache", "my-tools", "default-editor"))
	if err != nil {
		fmt.Fprintln(os.Stderr, "cockpit editor: no compiló el ayudante:", err)
		return 1
	}
	if mode == "on" {
		// Que macOS lea el Info.plist de esta instalación (los tipos que declara) antes de elegirla.
		_ = exec.Command("/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister", "-f", cockpitApp).Run()
	}
	backup := filepath.Join(home, "Library", "Application Support", "creditop-my-tools", "editor-backup.json")
	_ = os.MkdirAll(filepath.Dir(backup), 0o755)
	cmd := exec.Command(bin, mode, cockpitApp, backup)
	cmd.Stderr = os.Stderr
	out, err := cmd.Output()
	if err != nil {
		fmt.Fprintln(os.Stderr, "cockpit editor:", err)
		return 1
	}
	if *asJSON {
		os.Stdout.Write(out)
		return 0
	}
	var res struct {
		App   string       `json:"app"`
		Types []editorType `json:"types"`
	}
	if err := json.Unmarshal(out, &res); err != nil {
		fmt.Fprintln(os.Stderr, "cockpit editor:", err)
		return 1
	}
	mine, others := 0, map[string][]string{}
	for _, t := range res.Types {
		if strings.EqualFold(t.Handler, res.App) {
			mine++
			continue
		}
		h := t.Handler
		if h == "" {
			h = "(ninguna)"
		}
		others[h] = append(others[h], t.Label)
	}
	switch mode {
	case "on":
		fmt.Printf("Cockpit (Code) abre ahora %d de %d tipos de texto y código. Para volver atrás: bin/cockpit editor off\n", mine, len(res.Types))
	case "off":
		fmt.Printf("Cada tipo volvió a la app que lo abría antes. Cockpit abre %d de %d.\n", mine, len(res.Types))
	default:
		fmt.Printf("Cockpit (Code) abre %d de %d tipos de texto y código.\n", mine, len(res.Types))
	}
	apps := make([]string, 0, len(others))
	for h := range others {
		apps = append(apps, h)
	}
	sort.Strings(apps)
	for _, h := range apps {
		fmt.Printf("  %s: %s\n", h, strings.Join(others[h], " "))
	}
	return 0
}

// buildSwift compila el script si el binario no está o es más viejo que el script.
func buildSwift(src, bin string) (string, error) {
	s, err := os.Stat(src)
	if err != nil {
		return "", err
	}
	if b, err := os.Stat(bin); err == nil && b.ModTime().After(s.ModTime()) {
		return bin, nil
	}
	if err := os.MkdirAll(filepath.Dir(bin), 0o755); err != nil {
		return "", err
	}
	out, err := exec.Command("swiftc", "-O", "-o", bin, src).CombinedOutput()
	if err != nil {
		return "", fmt.Errorf("%v: %s", err, out)
	}
	return bin, nil
}
