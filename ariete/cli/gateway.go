package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"creditop/my-tools/ariete/gateway"
)

// gatewayCmd: lo que publican los API Gateway de prod hacia legacy-backend, leído del repo infrastructure.
//
//	bin/ariete gateway routes [--gateway customers|backoffice] [--json]
//	bin/ariete gateway check <MÉTODO> <ruta del backend o pública> [--json]
func gatewayCmd(args []string) int {
	home, _ := os.UserHomeDir()
	t, err := gateway.Load(context.Background(), filepath.Join(home, "Desktop", "CREDITOP", "main-clones", "infrastructure"))
	if err != nil {
		fmt.Fprintln(os.Stderr, "ariete gateway:", err, "(make knowledge-check FETCH=1 trae main)")
		return 2
	}
	asJSON, which := false, ""
	var rest []string
	for i := 0; i < len(args); i++ {
		switch args[i] {
		case "--json":
			asJSON = true
		case "--gateway":
			if i+1 < len(args) {
				which = args[i+1]
				i++
			}
		default:
			rest = append(rest, args[i])
		}
	}
	if len(rest) == 0 || rest[0] == "routes" {
		rs := t.List(which)
		if asJSON {
			raw, _ := json.Marshal(map[string]any{"format": "ariete.gateway/v1", "ref": t.Ref, "routes": rs})
			fmt.Println(string(raw))
			return 0
		}
		fmt.Printf("  los API Gateway de prod (infrastructure @%s): %d rutas\n\n", t.Ref, len(rs))
		for _, r := range rs {
			auth := "PÚBLICA"
			if r.Authorizer != "" {
				auth = r.Authorizer
			}
			dest := r.Params["overwrite:path"]
			if !r.Backend() {
				dest = r.Host()
			}
			fmt.Printf("  %-10s %-6s %-80s %-22s → %s\n", r.Gateway, r.Method, r.Pattern, auth, dest)
		}
		return 0
	}
	if rest[0] != "check" || len(rest) != 3 {
		fmt.Fprintln(os.Stderr, "uso: bin/ariete gateway routes [--gateway customers|backoffice] [--json] · gateway check <MÉTODO> <ruta>")
		return 2
	}
	method, path := strings.ToUpper(rest[1]), rest[2]
	// Se acepta la ruta pública (/legacy-api/…) o la del backend (/api/…): se busca qué ruta pública llega ahí.
	var hits []map[string]any
	for _, g := range []string{"customers", "backoffice"} {
		if r, vars := t.Match(g, method, path); r != nil {
			dest, _ := r.Resolve(vars, map[string]string{"internal_id": "<id>", "principal_id": "<id>"})
			hits = append(hits, map[string]any{"gateway": g, "route": r.Pattern, "authorizer": r.Authorizer, "backend": dest, "line": r.Line})
		}
	}
	if strings.HasPrefix(path, "/api/") {
		for _, r := range t.Routes {
			if !r.Backend() || (r.Method != method && r.Method != "ANY") {
				continue
			}
			if backendMatches(r.Params["overwrite:path"], path) {
				hits = append(hits, map[string]any{"gateway": r.Gateway, "route": r.Pattern, "authorizer": r.Authorizer, "backend": r.Params["overwrite:path"], "line": r.Line})
			}
		}
	}
	if asJSON {
		raw, _ := json.Marshal(map[string]any{"format": "ariete.gateway-check/v1", "ref": t.Ref, "method": method, "path": path, "published": len(hits) > 0, "routes": hits})
		fmt.Println(string(raw))
	} else if len(hits) == 0 {
		fmt.Printf("  %s %s: NO está publicada en ningún gateway de prod (infrastructure @%s)\n", method, path, t.Ref)
	} else {
		for _, h := range hits {
			auth := "PÚBLICA, sin authorizer"
			if h["authorizer"] != "" {
				auth = "con " + h["authorizer"].(string)
			}
			fmt.Printf("  %s %s: publicada en %s como %s, %s → %s (línea %d)\n", method, path, h["gateway"], h["route"], auth, h["backend"], h["line"])
		}
	}
	if len(hits) == 0 {
		return 1
	}
	return 0
}

// backendMatches: la ruta del backend a la que reescribe el gateway (con ${…} donde va una variable) contra una
// ruta concreta. `${request.path.proxy}` del comodín casa con todo lo que siga.
func backendMatches(tmpl, path string) bool {
	if tmpl == "" {
		return false
	}
	ts := strings.Split(strings.Trim(tmpl, "/"), "/")
	ps := strings.Split(strings.Trim(strings.SplitN(path, "?", 2)[0], "/"), "/")
	for i, t := range ts {
		if strings.Contains(t, "proxy}") {
			return len(ps) > i
		}
		if i >= len(ps) {
			return false
		}
		if strings.Contains(t, "${") {
			continue
		}
		if t != ps[i] {
			return false
		}
	}
	return len(ts) == len(ps)
}
