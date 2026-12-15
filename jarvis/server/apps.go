package main

/* Las apps locales para practicar flujos: cada una vive en jarvis/apps/<id>/ con su app.json (name, port,
 * description, start) y la API la sirve en su puerto al arrancar. El navegador las trata como sitios REALES: lo
 * destructivo pide confirmación igual que en un panel de verdad. */

import (
	"encoding/json"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
)

type App struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Port        int    `json:"port"`
	Description string `json:"description"`
	Start       string `json:"start,omitempty"` // la ruta donde se arranca (por defecto, /)
	URL         string `json:"url"`
	Real        bool   `json:"real,omitempty"` // un proyecto con nombre propio de un sitio real (no una app de práctica)
	// API: la app tiene, en su puerto, una API JSON en memoria (/api/<colección>: practiceapi.go).
	API bool `json:"api,omitempty"`
	// APIKey: la llave de PRÁCTICA de esa API (no es un secreto: vale sólo para la app de práctica en tu Mac). Con
	// ella, una receta llama a la API sin Chrome ni sesión: el nivel 3b de la escalera (levels.go).
	APIKey string `json:"apiKey,omitempty"`
	// Hosts: los sitios de un proyecto con nombre propio (Project).
	Hosts []string `json:"hosts,omitempty"`
}

func (a App) Addr() string { return fmt.Sprintf("127.0.0.1:%d", a.Port) }

// navegadorDir es jarvis/, al lado de este archivo, corra desde donde corra.
func jarvisDir() string {
	_, file, _, _ := runtime.Caller(0)
	return filepath.Dir(filepath.Dir(file))
}

// listApps lee el registro. JARVIS_APPS_PORT_OFFSET corre los puertos (la copia de prueba no choca con la tuya).
func listApps() []App {
	files, _ := filepath.Glob(filepath.Join(jarvisDir(), "apps", "*", "app.json"))
	offset := 0
	fmt.Sscan(os.Getenv("JARVIS_APPS_PORT_OFFSET"), &offset)
	out := []App{}
	for _, f := range files {
		b, err := os.ReadFile(f)
		if err != nil {
			continue
		}
		var a App
		if json.Unmarshal(b, &a) != nil || a.Port == 0 {
			continue
		}
		a.ID = filepath.Base(filepath.Dir(f))
		a.Port += offset
		if a.Start == "" {
			a.Start = "/"
		}
		a.URL = fmt.Sprintf("http://127.0.0.1:%d%s", a.Port, a.Start)
		out = append(out, a)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	return out
}

// Project es un proyecto con nombre propio para sitios reales (VTEX, Shopify, AI Studio…): agrupa el TRABAJO con una
// herramienta, no un dominio. Vive en jarvis/flows/<id>/project.json, al lado de sus flujos.
//   - Hosts son sus sitios: una sesión que arranca en uno de ellos guarda acá sin que nadie lo diga. Aceptan comodín
//     («*.myvtex.com» toma creditop.myvtex.com y autoonb--creditop.myvtex.com) y puerto («localhost:5195»).
//   - Un flujo puede pasar por sitios que no son suyos (subir el video de Shopify a YouTube, reenviar un correo desde
//     Gmail): queda en el proyecto de su sesión (`start --project`) o se mueve después (`flows move`).
type Project struct {
	Name        string   `json:"name"`
	Description string   `json:"description,omitempty"`
	Hosts       []string `json:"hosts"`
	Start       string   `json:"start"` // dónde se abre en vivo
}

// hostMatches: «*.myvtex.com» toma cualquier subdominio (y myvtex.com); sin comodín, el host exacto (con su puerto).
func hostMatches(pattern, host string) bool {
	pattern, host = strings.ToLower(strings.TrimSpace(pattern)), strings.ToLower(host)
	if base, ok := strings.CutPrefix(pattern, "*."); ok {
		return host == base || strings.HasSuffix(host, "."+base)
	}
	return pattern == host
}

// projectForHost es el proyecto con nombre propio que tiene ese host entre sus sitios ("" si ninguno). Gana el patrón
// más largo: «admin.shopify.com» le gana a «*.shopify.com».
func projectForHost(host string) string {
	best, bestLen := "", 0
	for id, p := range listProjects() {
		for _, h := range p.Hosts {
			if hostMatches(h, host) && len(h) > bestLen {
				best, bestLen = id, len(h)
			}
		}
	}
	return best
}

// projectExists: un proyecto con nombre propio o una app de práctica.
func projectExists(id string) bool {
	if _, ok := listProjects()[id]; ok {
		return true
	}
	for _, a := range listApps() {
		if a.ID == id {
			return true
		}
	}
	return false
}

// addProjectSite suma un sitio (host o patrón con comodín) a un proyecto con nombre propio.
func addProjectSite(id, host string) error {
	ps := listProjects()
	p, ok := ps[id]
	if !ok {
		return fmt.Errorf("no hay un proyecto «%s» con nombre propio (bin/jarvis project list)", id)
	}
	host = strings.ToLower(strings.TrimSpace(host))
	if u, err := url.Parse(withScheme(host)); err == nil && u.Host != "" && !strings.HasPrefix(host, "*.") {
		host = u.Host
	}
	if host == "" {
		return fmt.Errorf("falta el sitio")
	}
	for _, h := range p.Hosts {
		if h == host {
			return nil
		}
	}
	p.Hosts = append(p.Hosts, host)
	b, _ := json.MarshalIndent(p, "", "  ")
	if err := os.WriteFile(filepath.Join(flowsDir(), id, "project.json"), append(b, '\n'), 0o644); err != nil {
		return err
	}
	hub.Publish("apps", listAll())
	return nil
}

// listProjects son los proyectos con nombre propio (project.json; los de antes del 2026-11-07, proyecto.json), con su id.
func listProjects() map[string]Project {
	out := map[string]Project{}
	files, _ := filepath.Glob(filepath.Join(flowsDir(), "*", "project.json"))
	old, _ := filepath.Glob(filepath.Join(flowsDir(), "*", "proyecto.json"))
	files = append(files, old...)
	for _, f := range files {
		b, err := os.ReadFile(f)
		if err != nil {
			continue
		}
		var p Project
		if json.Unmarshal(b, &p) == nil {
			out[filepath.Base(filepath.Dir(f))] = p
		}
	}
	return out
}

// listAll es lo que ve la interfaz como proyectos: las apps de práctica y los proyectos con nombre propio.
func listAll() []App {
	all := listApps()
	for id, p := range listProjects() {
		desc := p.Description
		if desc == "" {
			desc = "Sitio real: " + strings.Join(p.Hosts, ", ")
		}
		all = append(all, App{ID: id, Name: p.Name, Description: desc, URL: p.Start, Real: true, Hosts: p.Hosts})
	}
	sort.Slice(all, func(i, j int) bool { return all[i].Name < all[j].Name })
	return all
}

// createProject da de alta un proyecto con nombre propio para el host de una URL.
func createProject(id, name, start string) error {
	id = slugify(id)
	u, err := url.Parse(withScheme(start))
	if err != nil || u.Host == "" {
		return fmt.Errorf("no es una URL: %q", start)
	}
	if strings.TrimSpace(name) == "" {
		name = id
	}
	b, _ := json.MarshalIndent(Project{Name: strings.TrimSpace(name), Hosts: []string{u.Host}, Start: u.String()}, "", "  ")
	dir := filepath.Join(flowsDir(), id)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	if err := os.WriteFile(filepath.Join(dir, "project.json"), append(b, '\n'), 0o644); err != nil {
		return err
	}
	hub.Publish("apps", listAll())
	hub.Publish("flows", listFlows())
	return nil
}
