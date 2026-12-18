// bin/cockpit top: qué gasta CPU y memoria en la Mac AHORA, agrupado por herramienta. Lo mide Cockpit desde Rust
// (cockpit/src-tauri/src/monitor.rs) y lo sirve en 127.0.0.1:5290; ésta es la misma lectura que la app Monitor, por
// consola. Con Cockpit cerrado no hay medición en vivo: dice el último resumen que quedó en el historial de uso
// (`t: res`, cada 5 min). `--history` muestra esos resúmenes de las últimas horas.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"net/http"
	"os"
	"strings"
	"time"
)

const monitorURL = "http://127.0.0.1:5290"

type topItem struct {
	Label string  `json:"label"`
	CPU   float64 `json:"cpu"`
	MemMB float64 `json:"mem_mb"`
	Count int     `json:"count"`
}

type topContainer struct {
	Name      string  `json:"name"`
	Project   string  `json:"project"`
	CPU       float64 `json:"cpu"`
	MemMB     float64 `json:"mem_mb"`
	IdleMs    int64   `json:"idle_ms"`
	WatchedMs int64   `json:"watched_ms"`
}

// Lo que lleva rato sin uso: un contenedor sin tráfico 2 h, o un proceso suelto (sin Cockpit ni servicio de fondo que
// lo cuide) de más de un día. Lo decide monitor.rs.
type topIdle struct {
	Name    string  `json:"name"`
	Kind    string  `json:"kind"`
	Group   string  `json:"group"`
	Detail  string  `json:"detail"`
	ForMs   int64   `json:"for_ms"`
	AtLeast bool    `json:"at_least"`
	CPU     float64 `json:"cpu"`
	MemMB   float64 `json:"mem_mb"`
}

// ago: 40 min, 3 h, 10 d
func ago(ms int64) string {
	m := (ms + 30_000) / 60_000
	if m < 60 {
		return fmt.Sprintf("%d min", m)
	}
	if h := (m + 30) / 60; h < 48 {
		return fmt.Sprintf("%d h", h)
	}
	return fmt.Sprintf("%d d", (m+720)/1440)
}

type topGroup struct {
	Name       string         `json:"name"`
	Kind       string         `json:"kind"`
	CPU        float64        `json:"cpu"`
	MemMB      float64        `json:"mem_mb"`
	Procs      int            `json:"procs"`
	Items      []topItem      `json:"items"`
	HotMinutes int            `json:"hot_minutes"`
	Containers []topContainer `json:"containers,omitempty"`
}

type topNow struct {
	At          int64      `json:"at"`
	Cores       int        `json:"cores"`
	CPU         float64    `json:"cpu"`
	MemTotalGB  float64    `json:"mem_total_gb"`
	MemUsedGB   float64    `json:"mem_used_gb"`
	SwapTotalMB float64    `json:"swap_total_mb"`
	SwapUsedMB  float64    `json:"swap_used_mb"`
	Load        [3]float64 `json:"load"`
	Groups      []topGroup `json:"groups"`
	Idle        []topIdle  `json:"idle"`
}

type resEvent struct {
	T       string  `json:"t"`
	At      int64   `json:"at"`
	Minutes int     `json:"minutes"`
	CPU     float64 `json:"cpu"`
	MemGB   float64 `json:"mem_gb"`
	Top     []struct {
		G     string  `json:"g"`
		CPU   float64 `json:"cpu"`
		MemMB float64 `json:"mem_mb"`
	} `json:"top"`
}

func mem(mb float64) string {
	if mb >= 1024 {
		return fmt.Sprintf("%.1f GB", mb/1024)
	}
	return fmt.Sprintf("%.0f MB", mb)
}

func topCmd(args []string) int {
	fs := flag.NewFlagSet("top", flag.ContinueOnError)
	n := fs.Int("top", 12, "cuántas herramientas")
	group := fs.String("group", "", "el detalle de una (por nombre, ej. Docker)")
	history := fs.Bool("history", false, "los resúmenes de cada 5 min del historial de uso")
	idleOnly := fs.Bool("idle", false, "sólo lo que lleva rato sin uso")
	hours := fs.Int("hours", 6, "con --history, cuántas horas atrás")
	asJSON := fs.Bool("json", false, "en JSON")
	notify := fs.Bool("notify", false, "avisa en la campana lo que lleva 3 días o más sin uso (lo llama Cockpit cada hora)")
	if fs.Parse(args) != nil {
		return 2
	}
	if *history {
		return topHistory(*hours, *n, *asJSON)
	}
	client := http.Client{Timeout: 4 * time.Second}
	resp, err := client.Get(monitorURL + "/api/now")
	if err != nil {
		fmt.Fprintln(os.Stderr, "cockpit top: Cockpit no está abierto (o no tiene el monitor): no hay medición en vivo. Lo último del historial:")
		return topHistory(1, *n, *asJSON)
	}
	defer resp.Body.Close()
	var now topNow
	if json.NewDecoder(resp.Body).Decode(&now) != nil || now.At == 0 {
		fmt.Fprintln(os.Stderr, "cockpit top: el monitor recién arranca; probá en unos segundos")
		return 1
	}
	if *notify {
		return notifyIdle(now.Idle)
	}
	if *asJSON {
		enc := json.NewEncoder(os.Stdout)
		enc.SetIndent("", "  ")
		enc.Encode(now)
		return 0
	}
	if *idleOnly {
		printIdle(now.Idle)
		return 0
	}
	if *group != "" {
		for _, g := range now.Groups {
			if strings.EqualFold(g.Name, *group) {
				fmt.Printf("%s · %.0f %% de CPU · %s · %d procesos\n", g.Name, g.CPU, mem(g.MemMB), g.Procs)
				if g.HotMinutes > 0 {
					fmt.Printf("  %d de los últimos 30 min por encima de medio núcleo\n", g.HotMinutes)
				}
				for _, it := range g.Items {
					fmt.Printf("  %6.1f %%  %9s  %s ×%d\n", it.CPU, mem(it.MemMB), it.Label, it.Count)
				}
				if len(g.Containers) > 0 {
					fmt.Println("\n  CONTENEDORES (CPU adentro de la máquina virtual)")
					for _, c := range g.Containers {
						quiet := ""
						if c.IdleMs >= 30*60_000 {
							least := ""
							if c.IdleMs >= c.WatchedMs {
								least = "al menos "
							}
							quiet = "  · sin tráfico hace " + least + ago(c.IdleMs)
						}
						fmt.Printf("  %6.1f %%  %9s  %s  · %s%s\n", c.CPU, mem(c.MemMB), c.Name, c.Project, quiet)
					}
				}
				return 0
			}
		}
		fmt.Fprintf(os.Stderr, "cockpit top: no hay un grupo %q ahora\n", *group)
		return 1
	}
	fmt.Printf("LA MAC · %s\n", time.UnixMilli(now.At).Format("15:04:05"))
	fmt.Printf("  procesador  %.0f %% de %d núcleos (%.1f núcleos) · carga %.1f %.1f %.1f\n", now.CPU/float64(max(now.Cores, 1)), now.Cores, now.CPU/100, now.Load[0], now.Load[1], now.Load[2])
	fmt.Printf("  memoria     %.1f de %.0f GB · swap %s de %s\n\n", now.MemUsedGB, now.MemTotalGB, mem(now.SwapUsedMB), mem(now.SwapTotalMB))
	fmt.Println("QUÉ GASTA  (100 % = un núcleo)")
	for i, g := range now.Groups {
		if i >= *n {
			break
		}
		hot := ""
		if g.HotMinutes >= 10 {
			hot = fmt.Sprintf("  ⚠ %d de 30 min arriba", g.HotMinutes)
		}
		fmt.Printf("  %6.1f %%  %9s  %-28s %s%s\n", g.CPU, mem(g.MemMB), g.Name, g.Kind, hot)
	}
	if len(now.Idle) > 0 {
		fmt.Println()
		printIdle(now.Idle)
	}
	return 0
}

func printIdle(list []topIdle) {
	var total float64
	for _, i := range list {
		total += i.MemMB
	}
	fmt.Printf("SIN USO HACE RATO  (%s; sólo se señala, nada se apaga solo)\n", mem(total))
	if len(list) == 0 {
		fmt.Println("  nada: ningún contenedor lleva 2 h sin tráfico y no hay procesos sueltos de más de un día")
	}
	for _, i := range list {
		if i.Kind == "container" {
			least := ""
			if i.AtLeast {
				least = "al menos "
			}
			fmt.Printf("  %9s  %-30s contenedor sin tráfico hace %s%s · %s\n", mem(i.MemMB), i.Name, least, ago(i.ForMs), i.Group)
		} else {
			fmt.Printf("  %9s  %-30s suelto, corre hace %s · %s\n", mem(i.MemMB), i.Name, ago(i.ForMs), i.Detail)
		}
	}
}

func topHistory(hours, n int, asJSON bool) int {
	var out []resEvent
	for _, ev := range readRaw(time.Now().Add(-time.Duration(hours) * time.Hour)) {
		var r resEvent
		if json.Unmarshal(ev, &r) == nil && r.T == "res" {
			out = append(out, r)
		}
	}
	if asJSON {
		json.NewEncoder(os.Stdout).Encode(out)
		return 0
	}
	if len(out) == 0 {
		fmt.Println("  (todavía no hay resúmenes: Cockpit anota uno cada 5 min mientras está abierto)")
		return 1
	}
	for _, r := range out {
		parts := []string{}
		for i, t := range r.Top {
			if i >= min(n, 5) {
				break
			}
			parts = append(parts, fmt.Sprintf("%s %.0f%%", t.G, t.CPU))
		}
		fmt.Printf("  %s  cpu %4.0f %%  mem %4.1f GB   %s\n", time.UnixMilli(r.At).Format("01-02 15:04"), r.CPU, r.MemGB, strings.Join(parts, " · "))
	}
	return 0
}
