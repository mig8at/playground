package check

// EL BINARIO VIEJO DE UN SERVICIO DE FONDO. Los LaunchAgents corren un binario compilado por su `make <tool>-install`,
// y nada lo recompila cuando cambia el código: el 2026-12-12 la daily corría el binario del 18/11, que todavía usaba
// Claude (el modelo de fondo es AI Studio desde el 24/11), fallaba con 401 y no hubo daily el 10 ni el 11/12; doctor
// sólo decía «terminó con código 1». Wally y sentinel también estaban atrás.
//
// Cómo se mide, sin compilar ni correr `go list` (que tarda ~0,2 s por binario): el binario dice de qué paquete salió
// (su build info, la misma que muestra `go version -m`); desde ese paquete se siguen sus imports del repo leyendo sólo
// el encabezado de cada .go (go/parser, ImportsOnly), y se cuentan los .go más nuevos que el binario. Es la misma vara
// que usan los envoltorios bin/* (find -newer), pero con las dependencias reales y no con una lista de carpetas.

import (
	"debug/buildinfo"
	"fmt"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

// pkgInfo es lo que importa de una carpeta de paquete: sus imports del mismo módulo y sus .go con su fecha.
type pkgInfo struct {
	imports []string
	files   map[string]time.Time
}

// depScanner recorre los paquetes de un módulo y recuerda lo leído: varios binarios comparten lib/ y connectors/.
type depScanner struct {
	pkgs map[string]*pkgInfo // por carpeta absoluta
}

func newDepScanner() *depScanner { return &depScanner{pkgs: map[string]*pkgInfo{}} }

func (s *depScanner) read(dir, module string) *pkgInfo {
	if p, ok := s.pkgs[dir]; ok {
		return p
	}
	p := &pkgInfo{files: map[string]time.Time{}}
	s.pkgs[dir] = p
	entries, err := os.ReadDir(dir)
	if err != nil {
		return p
	}
	fset := token.NewFileSet()
	seen := map[string]bool{}
	for _, e := range entries {
		name := e.Name()
		if e.IsDir() || !strings.HasSuffix(name, ".go") || strings.HasSuffix(name, "_test.go") {
			continue
		}
		path := filepath.Join(dir, name)
		if info, err := e.Info(); err == nil {
			p.files[path] = info.ModTime()
		}
		f, err := parser.ParseFile(fset, path, nil, parser.ImportsOnly)
		if err != nil {
			continue
		}
		for _, imp := range f.Imports {
			ip, err := strconv.Unquote(imp.Path.Value)
			if err != nil || !strings.HasPrefix(ip, module+"/") || seen[ip] {
				continue
			}
			seen[ip] = true
			p.imports = append(p.imports, ip)
		}
	}
	return p
}

// moduleRoot sube desde dir hasta el go.mod del módulo dado.
func moduleRoot(dir, module string) (string, bool) {
	for {
		if raw, err := os.ReadFile(filepath.Join(dir, "go.mod")); err == nil {
			for _, line := range strings.Split(string(raw), "\n") {
				if f := strings.Fields(line); len(f) == 2 && f[0] == "module" {
					if strings.Trim(f[1], `"`) == module {
						return dir, true
					}
					break
				}
			}
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			return "", false
		}
		dir = parent
	}
}

// staleBinary dice si el binario es más viejo que alguno de los .go de los que sale (los de su paquete y los paquetes
// del repo que importa, sin los _test.go). Devuelve "" si está al día o si no se puede saber (no es un binario de Go
// de este repo, o no se lee).
func (s *depScanner) staleBinary(bin string) string {
	st, err := os.Stat(bin)
	if err != nil {
		return ""
	}
	info, err := buildinfo.ReadFile(bin)
	if err != nil || info.Main.Path == "" || !strings.HasPrefix(info.Path, info.Main.Path) {
		return ""
	}
	module := info.Main.Path
	root, ok := moduleRoot(filepath.Dir(bin), module)
	if !ok {
		return ""
	}
	built := st.ModTime()
	dirOf := func(pkg string) string {
		return filepath.Join(root, filepath.FromSlash(strings.TrimPrefix(strings.TrimPrefix(pkg, module), "/")))
	}
	var (
		newer      int
		last       string
		lastTime   time.Time
		queue      = []string{info.Path}
		visited    = map[string]bool{info.Path: true}
		sawAnyFile bool
	)
	for len(queue) > 0 {
		pkg := queue[0]
		queue = queue[1:]
		p := s.read(dirOf(pkg), module)
		for path, mod := range p.files {
			sawAnyFile = true
			if mod.After(built) {
				newer++
				if mod.After(lastTime) {
					last, lastTime = path, mod
				}
			}
		}
		for _, imp := range p.imports {
			if !visited[imp] {
				visited[imp] = true
				queue = append(queue, imp)
			}
		}
	}
	if !sawAnyFile || newer == 0 {
		return ""
	}
	rel, err := filepath.Rel(root, last)
	if err != nil {
		rel = last
	}
	count := "1 archivo de su código es más nuevo"
	if newer > 1 {
		count = fmt.Sprintf("%d archivos de su código son más nuevos", newer)
	}
	return fmt.Sprintf("binario viejo: es del %s y %s (el último, %s, del %s)",
		built.Local().Format("02/01 15:04"), count, filepath.ToSlash(rel), lastTime.Local().Format("02/01 15:04"))
}
