// Package gateway simula en local los API Gateway de producción que ponen a legacy-backend en internet: qué rutas
// publican, con qué authorizer y qué cabeceras de identidad SOBREESCRIBEN. Lo lee de `origin/main` del clon
// sólo-main de infrastructure (environments/prod/api-gateway y api-gateway-backoffice), así que no es una copia
// nuestra: si infra publica una ruta, la simulación la publica en la próxima lectura.
//
// Lo que no simula: el authorizer de verdad (Cognito). En su lugar, quien llama se presenta con
// `Authorization: Bearer ariete:<users.id>` y el motor busca a esa persona en la base local; sin la cabecera, 401
// (como el gateway sin la fuente de identidad); con otra cosa, 403. Tampoco el WAF ni los límites de tasa.
package gateway

import (
	"context"
	"fmt"
	"os/exec"
	"regexp"
	"sort"
	"strings"
)

// Files: el archivo de cada gateway en el repo infrastructure.
var Files = map[string]string{
	"customers":  "environments/prod/api-gateway/terragrunt.hcl",
	"backoffice": "environments/prod/api-gateway-backoffice/terragrunt.hcl",
}

// Route es una ruta publicada.
type Route struct {
	Gateway    string            `json:"gateway"`
	Method     string            `json:"method"`
	Pattern    string            `json:"pattern"`              // /legacy-api/loans/customer/{user_id}/debt-summary
	Authorizer string            `json:"authorizer,omitempty"` // vacío: pública
	Params     map[string]string `json:"params"`               // overwrite:path, overwrite:header.* (sin resolver)
	Line       int               `json:"line"`
}

// Host es a qué servicio va la ruta (overwrite:header.host).
func (r Route) Host() string { return r.Params["overwrite:header.host"] }

// Backend dice si la ruta va a legacy-backend, lo único que se simula detrás.
func (r Route) Backend() bool { return strings.HasPrefix(r.Host(), "legacy-backend.") }

// Table son las rutas de los dos gateways, con el commit del que salieron.
type Table struct {
	Ref    string  `json:"ref"`
	Routes []Route `json:"routes"`
}

var (
	localRe     = regexp.MustCompile(`(?m)^\s*(\w+)\s*=\s*join\(\s*""\s*,\s*\[\s*"\$\$"\s*,\s*"(\{[^"]+\})"\s*\]\s*\)`)
	routeKeyRe  = regexp.MustCompile(`route_key\s*=\s*"([A-Z]+) ([^"]+)"`)
	authNameRe  = regexp.MustCompile(`authorizer_name\s*=\s*(?:null|"([^"]+)")`)
	paramRe     = regexp.MustCompile(`"((?:overwrite|append|remove):[^"]+)"\s*=\s*"([^"]*)"`)
	authBlockRe = regexp.MustCompile(`(?s)"([\w-]+)"\s*=\s*\{(.*?)\}`)
)

// Load lee los dos gateways de origin/main del clon de infrastructure.
func Load(ctx context.Context, infraDir string) (*Table, error) {
	ref, err := git(ctx, infraDir, "rev-parse", "--short", "origin/main")
	if err != nil {
		return nil, fmt.Errorf("el clon de infrastructure (%s): %w", infraDir, err)
	}
	t := &Table{Ref: strings.TrimSpace(ref)}
	for _, name := range []string{"customers", "backoffice"} {
		raw, err := git(ctx, infraDir, "show", "origin/main:"+Files[name])
		if err != nil {
			return nil, fmt.Errorf("%s: %w", Files[name], err)
		}
		t.Routes = append(t.Routes, Parse(name, raw)...)
	}
	return t, nil
}

func git(ctx context.Context, dir string, args ...string) (string, error) {
	out, err := exec.CommandContext(ctx, "git", append([]string{"-C", dir}, args...)...).Output()
	return string(out), err
}

// Parse lee las rutas de un archivo de terragrunt. No es un lector de HCL: busca los bloques de ruta como están
// escritos en ese repo (route_key, authorizer_name, request_parameters con comillas) y resuelve los `local.*` que
// arman las variables de la ruta (`join("", ["$$", "{request.path.x}"])`).
func Parse(gateway, raw string) []Route {
	locals := map[string]string{}
	for _, m := range localRe.FindAllStringSubmatch(raw, -1) {
		locals[m[1]] = "$" + m[2]
	}
	// Lo que cada authorizer agrega a todas sus rutas (authorizer_request_parameters).
	extra := map[string]map[string]string{}
	// El bloque va desde authorizer_request_parameters hasta la primera ruta.
	if i := strings.Index(raw, "authorizer_request_parameters"); i >= 0 {
		region := raw[i:]
		if j := strings.Index(region, "route_key"); j >= 0 {
			region = region[:j]
		}
		for _, b := range authBlockRe.FindAllStringSubmatch(region, -1) {
			ps := map[string]string{}
			for _, p := range paramRe.FindAllStringSubmatch(b[2], -1) {
				ps[p[1]] = p[2]
			}
			extra[b[1]] = ps
		}
	}
	idx := routeKeyRe.FindAllStringSubmatchIndex(raw, -1)
	var out []Route
	for i, m := range idx {
		end := len(raw)
		if i+1 < len(idx) {
			end = idx[i+1][0]
		}
		block := raw[m[1]:end]
		r := Route{Gateway: gateway, Method: raw[m[2]:m[3]], Pattern: raw[m[4]:m[5]], Params: map[string]string{},
			Line: strings.Count(raw[:m[0]], "\n") + 1}
		if a := authNameRe.FindStringSubmatch(block); a != nil {
			r.Authorizer = a[1]
		}
		for k, v := range extra[r.Authorizer] {
			r.Params[k] = v
		}
		for _, p := range paramRe.FindAllStringSubmatch(block, -1) {
			r.Params[p[1]] = resolveLocals(p[2], locals)
		}
		out = append(out, r)
	}
	return out
}

var localRefRe = regexp.MustCompile(`\$\{local\.(\w+)\}`)

func resolveLocals(v string, locals map[string]string) string {
	v = strings.ReplaceAll(v, "$$${", "${") // terragrunt escribe $$ para un $ literal
	return localRefRe.ReplaceAllStringFunc(v, func(s string) string {
		if l, ok := locals[localRefRe.FindStringSubmatch(s)[1]]; ok {
			return l
		}
		return s
	})
}

// Match busca la ruta de un gateway para un pedido: la más específica (más segmentos fijos), como API Gateway.
// Devuelve también los valores de las variables de la ruta.
func (t *Table) Match(gateway, method, path string) (*Route, map[string]string) {
	path, _, _ = strings.Cut(path, "?")
	var best *Route
	var bestVars map[string]string
	bestScore := -1
	for i := range t.Routes {
		r := &t.Routes[i]
		if r.Gateway != gateway || (r.Method != method && r.Method != "ANY") {
			continue
		}
		vars, score, ok := matchPattern(r.Pattern, path)
		if ok && score > bestScore {
			best, bestVars, bestScore = r, vars, score
		}
	}
	return best, bestVars
}

func matchPattern(pattern, path string) (map[string]string, int, bool) {
	ps := strings.Split(strings.Trim(pattern, "/"), "/")
	xs := strings.Split(strings.Trim(path, "/"), "/")
	vars := map[string]string{}
	score := 0
	for i, p := range ps {
		if strings.HasPrefix(p, "{") && strings.HasSuffix(p, "+}") {
			if i >= len(xs) {
				return nil, 0, false
			}
			vars[strings.TrimSuffix(strings.TrimPrefix(p, "{"), "+}")] = strings.Join(xs[i:], "/")
			return vars, score, true
		}
		if i >= len(xs) {
			return nil, 0, false
		}
		if strings.HasPrefix(p, "{") && strings.HasSuffix(p, "}") {
			if xs[i] == "" {
				return nil, 0, false
			}
			vars[p[1:len(p)-1]] = xs[i]
			continue
		}
		if p != xs[i] {
			return nil, 0, false
		}
		score++
	}
	if len(xs) != len(ps) {
		return nil, 0, false
	}
	return vars, score, true
}

var tmplRe = regexp.MustCompile(`\$\{(request\.path|context\.authorizer)\.(\w+)\}|\$(request\.path|context\.authorizer)\.(\w+)`)

// Resolve arma lo que llega al backend: la ruta reescrita y las cabeceras que el gateway sobreescribe, con las
// variables de la ruta y el contexto del authorizer. Las cabeceras que quien llama mandó con el mismo nombre se
// pisan; las demás pasan.
func (r Route) Resolve(vars, authCtx map[string]string) (path string, headers map[string]string) {
	sub := func(v string) string {
		return tmplRe.ReplaceAllStringFunc(v, func(s string) string {
			m := tmplRe.FindStringSubmatch(s)
			kind, key := m[1], m[2]
			if kind == "" {
				kind, key = m[3], m[4]
			}
			if kind == "request.path" {
				return vars[key]
			}
			return authCtx[key]
		})
	}
	headers = map[string]string{}
	for k, v := range r.Params {
		switch {
		case k == "overwrite:path":
			path = sub(v)
		case strings.HasPrefix(k, "overwrite:header."):
			name := strings.ToLower(strings.TrimPrefix(k, "overwrite:header."))
			if name != "host" {
				headers[name] = sub(v)
			}
		}
	}
	return path, headers
}

// Routes devuelve las rutas de un gateway (o de los dos), ordenadas.
func (t *Table) List(gateway string) []Route {
	var out []Route
	for _, r := range t.Routes {
		if gateway == "" || r.Gateway == gateway {
			out = append(out, r)
		}
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Gateway != out[j].Gateway {
			return out[i].Gateway < out[j].Gateway
		}
		if out[i].Pattern != out[j].Pattern {
			return out[i].Pattern < out[j].Pattern
		}
		return out[i].Method < out[j].Method
	})
	return out
}
