package main

// bin/cockpit guard: lo que hizo el guardián de Cockpit (cockpit/src-tauri/src/guard.rs), que mantiene la Mac rindiendo
// sola: detiene contenedores quietos que tienen dueño, apaga servidores sueltos sin conexiones y, con la Mac corta de
// memoria, suelta páginas y apaga apps que no se miran. Lee su registro (monitor/guard.jsonl), así sirve con Cockpit
// cerrado. `guard off` lo pone en pausa (el archivo monitor/guard-off) y `guard on` lo vuelve a prender.

import (
	"bufio"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"time"
)

type guardAction struct {
	At     int64   `json:"at"`
	Kind   string  `json:"kind"`
	Target string  `json:"target"`
	Group  string  `json:"group"`
	Why    string  `json:"why"`
	MemMB  float64 `json:"mem_mb"`
	OK     bool    `json:"ok"`
	Error  string  `json:"error,omitempty"`
}

func guardDir() string { return filepath.Join(filepath.Dir(usageDir()), "monitor") }

var guardKind = map[string]string{
	"container-stop": "contenedor detenido",
	"server-stop":    "servidor apagado",
	"app-stop":       "app de Cockpit apagada",
	"panes-release":  "páginas soltadas",
	"docker-stop":    "Docker cerrado",
	"docker-restore": "contenedores prendidos al volver Docker",
	"wake-return":    "prendido al volver a la Mac",
}

func guardCmd(args []string) int {
	off := filepath.Join(guardDir(), "guard-off")
	if len(args) > 0 && (args[0] == "on" || args[0] == "off") {
		if args[0] == "off" {
			_ = os.MkdirAll(guardDir(), 0o755)
			if err := os.WriteFile(off, []byte(time.Now().Format(time.RFC3339)+"\n"), 0o644); err != nil {
				fmt.Fprintln(os.Stderr, "cockpit guard:", err)
				return 1
			}
			fmt.Println("guardián en pausa: no apaga nada hasta `bin/cockpit guard on`")
			return 0
		}
		_ = os.Remove(off)
		fmt.Println("guardián prendido")
		return 0
	}
	fs := flag.NewFlagSet("guard", flag.ContinueOnError)
	n := fs.Int("limit", 20, "cuántas acciones")
	asJSON := fs.Bool("json", false, "JSON")
	if fs.Parse(args) != nil {
		return 2
	}
	var list []guardAction
	if f, err := os.Open(filepath.Join(guardDir(), "guard.jsonl")); err == nil {
		sc := bufio.NewScanner(f)
		for sc.Scan() {
			var a guardAction
			if json.Unmarshal(sc.Bytes(), &a) == nil {
				list = append(list, a)
			}
		}
		f.Close()
	}
	// lo último primero
	for i, j := 0, len(list)-1; i < j; i, j = i+1, j-1 {
		list[i], list[j] = list[j], list[i]
	}
	if len(list) > *n {
		list = list[:*n]
	}
	_, err := os.Stat(off)
	enabled := err != nil
	if *asJSON {
		b, _ := json.MarshalIndent(map[string]any{"enabled": enabled, "actions": list}, "", "  ")
		fmt.Println(string(b))
		return 0
	}
	if !enabled {
		fmt.Println("⏸ el guardián está en pausa (bin/cockpit guard on lo prende)")
	}
	if len(list) == 0 {
		fmt.Println("el guardián no apagó nada todavía")
		return 0
	}
	for _, a := range list {
		state := ""
		if !a.OK {
			state = " ✗ no se pudo"
			if a.Error != "" {
				state += ": " + a.Error
			}
		}
		mem := ""
		if a.MemMB > 0 {
			mem = fmt.Sprintf(" · %.0f MB", a.MemMB)
		}
		fmt.Printf("%s  %-22s %s%s%s\n      %s\n", time.UnixMilli(a.At).Format("01-02 15:04"), guardKind[a.Kind], a.Target, mem, state, a.Why)
	}
	return 0
}
