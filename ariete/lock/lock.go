// Package lock es el candado del laboratorio de Ariete: las cinco condiciones que tienen que cumplirse para que una
// prueba pueda correr. Si falla una, Ariete no corre nada. No hay forma de saltárselo, ni por variable de entorno: es
// lo que garantiza que una prueba nunca llegue a un proveedor real ni a una base que no sea la de la Mac.
//
// Lo usan el servidor (lo mira cada pocos segundos y lo transmite) y la consola (`bin/ariete status`), así que los dos
// dicen lo mismo. Sólo lee: no prende el sumidero ni levanta Mimic; dice qué falta y con qué comando se arregla.
//
// El sumidero es del harness (`harness/pkg/egress.ts`): su estado se le pregunta a su consola
// (`harness/bin/egress status --json`), que es la autoridad, y además se lee el DNS del backend acá, porque es lo que de
// verdad encierra. Las constantes que se repiten de egress.ts las comprueba `TestConstantsMatchTheHarness`.
package lock

import (
	"creditop/my-tools/replica"

	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

// Lo mismo que harness/pkg/egress.ts (SINK, NET, SINK_IP, MARK) y el contenedor de harness/egress/config.json.
const (
	Sink      = "harness-egress"
	Network   = "harness-egress-net"
	SinkIP    = "172.31.253.53"
	Mark      = "# harness-egress"
	Container = "legacy-backend-laravel.test-1"
	// MimicURL es el Mimic de la Mac (harness/bin/mimic-local), como lo ve esta máquina.
	MimicURL = "http://127.0.0.1:8131"
	// deployedMimic es el Mimic desplegado: ninguna variable del backend local puede apuntar ahí.
	deployedMimic = "mimic.creditop.com"
	// localMimicFromDocker es como el backend, en Docker, llega al Mimic de la Mac.
	localMimicFromDocker = "host.docker.internal:8131"
)

// Los hosts de base que son la Mac: el servicio de Sail (`mysql`), el contenedor o la Mac misma.
var localDBHosts = map[string]bool{"mysql": true, "legacy-backend-mysql-1": true, "127.0.0.1": true, "localhost": true}

// Check es una condición del candado.
type Check struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	OK     bool   `json:"ok"`
	Detail string `json:"detail"`
	Fix    string `json:"fix,omitempty"`
}

// State es el candado entero en un momento.
type State struct {
	Format string  `json:"format"`
	At     string  `json:"at"`
	Sealed bool    `json:"sealed"`
	Checks []Check `json:"checks"`
}

// Same dice si dos estados son iguales sin mirar la hora: el servidor avisa sólo cuando cambia algo.
func Same(a, b State) bool {
	if a.Sealed != b.Sealed || len(a.Checks) != len(b.Checks) {
		return false
	}
	for i := range a.Checks {
		x, y := a.Checks[i], b.Checks[i]
		if x.ID != y.ID || x.OK != y.OK || x.Detail != y.Detail {
			return false
		}
	}
	return true
}

// Env es todo lo que el candado lee de afuera. Las pruebas lo reemplazan.
type Env struct {
	Root       string                                                                 // la raíz de my-tools
	BackendDir string                                                                 // el clon de legacy-backend
	Getenv     func(string) string                                                    // el entorno de este proceso
	Run        func(ctx context.Context, name string, args ...string) (string, error) // un comando, su salida
	Status     func(ctx context.Context, url string) (int, error)                     // el código de un GET
	ReadFile   func(string) ([]byte, error)
}

// DefaultEnv lee de verdad: la máquina, Docker y los archivos.
func DefaultEnv(root string) Env {
	home, _ := os.UserHomeDir()
	backend := os.Getenv("ARIETE_BACKEND_DIR")
	if backend == "" {
		backend = filepath.Join(home, "Desktop", "CREDITOP", "github", "legacy-backend")
	}
	return Env{
		Root: root, BackendDir: backend, Getenv: os.Getenv, ReadFile: os.ReadFile,
		Run: func(ctx context.Context, name string, args ...string) (string, error) {
			cmd := exec.CommandContext(ctx, name, args...)
			cmd.Dir = root
			out, err := cmd.Output()
			return strings.TrimSpace(string(out)), err
		},
		Status: func(ctx context.Context, url string) (int, error) {
			req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
			if err != nil {
				return 0, err
			}
			res, err := http.DefaultClient.Do(req)
			if err != nil {
				return 0, err
			}
			res.Body.Close()
			return res.StatusCode, nil
		},
	}
}

// Evaluate mira las cinco condiciones a la vez (tarda lo que la más lenta, ~0,3 s) y las devuelve en orden.
func Evaluate(ctx context.Context, env Env) State {
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	checks := []func(context.Context, Env) Check{checkTarget, checkSink, checkBackend, checkMimic, checkDatabase}
	out := make([]Check, len(checks))
	var wg sync.WaitGroup
	for i, f := range checks {
		wg.Add(1)
		go func() { defer wg.Done(); out[i] = f(ctx, env) }()
	}
	wg.Wait()
	sealed := true
	for _, c := range out {
		sealed = sealed && c.OK
	}
	return State{Format: "ariete.lock/v1", At: time.Now().Format(time.RFC3339), Sealed: sealed, Checks: out}
}

// 1 · el ambiente: Ariete sólo corre en local, y un E2E_TARGET distinto en su proceso lo heredarían los ejecutores.
func checkTarget(_ context.Context, env Env) Check {
	c := Check{ID: "target", Name: "Ambiente local"}
	switch t := env.Getenv("E2E_TARGET"); t {
	case "", "local":
		c.OK, c.Detail = true, "las pruebas van contra el backend de la Mac"
	default:
		c.Detail = fmt.Sprintf("E2E_TARGET=%s en este proceso: Ariete sólo corre en local", t)
		c.Fix = "unset E2E_TARGET"
	}
	return c
}

// egressStatus es lo que contesta `harness/bin/egress status --json`.
type egressStatus struct {
	Sink       bool   `json:"sink"`
	Mode       string `json:"mode"`
	Containers []struct {
		Name    string `json:"name"`
		Running bool   `json:"running"`
		Watched bool   `json:"watched"`
	} `json:"containers"`
}

func readEgress(ctx context.Context, env Env) (egressStatus, error) {
	var s egressStatus
	out, err := env.Run(ctx, filepath.Join(env.Root, "harness", "bin", "egress"), "status", "--json")
	if err != nil {
		return s, fmt.Errorf("harness/bin/egress no contestó: %v", err)
	}
	if err := json.Unmarshal([]byte(out), &s); err != nil {
		return s, fmt.Errorf("harness/bin/egress devolvió algo que no es su JSON: %v", err)
	}
	return s, nil
}

// 2 · el sumidero: arriba, en encierro y sin excepciones. Lo que está en `seal_allow` sale a internet aunque el modo
// sea encierro, así que para Ariete cualquier excepción abre el candado.
func checkSink(ctx context.Context, env Env) Check {
	c := Check{ID: "sink", Name: "Sumidero en encierro", Fix: "make harness-egress CMD=seal"}
	s, err := readEgress(ctx, env)
	switch {
	case err != nil:
		c.Detail = err.Error()
	case !s.Sink:
		c.Detail = Sink + " está apagado"
		c.Fix = "make harness-egress CMD=up"
	case s.Mode != "seal":
		c.Detail = "el sumidero está en modo vigía: lo de afuera se resuelve de verdad"
	default:
		allowed := sealAllow(env, filepath.Join(env.Root, "harness", "egress", "config.json"))
		allowed = append(allowed, sealAllow(env, filepath.Join(env.Root, "harness", ".runs", "egress", "config.json"))...)
		if len(allowed) > 0 {
			c.Detail = "seal_allow deja pasar a " + strings.Join(dedupe(allowed), ", ") + ": Ariete pide el encierro entero"
			c.Fix = "quitarlo de seal_allow en harness/egress/config.json y correr make harness-egress CMD=seal"
			return c
		}
		c.OK, c.Detail, c.Fix = true, Sink+" arriba, en encierro y sin excepciones", ""
	}
	return c
}

// sealAllow lee la lista de excepciones de un config del sumidero. Si el archivo no está, no hay excepciones.
func sealAllow(env Env, path string) []string {
	raw, err := env.ReadFile(path)
	if err != nil {
		return nil
	}
	var cfg struct {
		SealAllow []string `json:"seal_allow"`
	}
	if json.Unmarshal(raw, &cfg) != nil {
		return []string{"(" + filepath.Base(path) + " no se pudo leer)"}
	}
	return cfg.SealAllow
}

// 3 · el backend enchufado: corre, el sumidero lo mira y su DNS es SÓLO el sumidero. Un segundo nameserver (el de
// Docker, que pone el modo vigía como respaldo) dejaría resolver lo de afuera.
func checkBackend(ctx context.Context, env Env) Check {
	c := Check{ID: "backend", Name: "Backend enchufado al sumidero", Fix: "make harness-egress CMD=up"}
	s, err := readEgress(ctx, env)
	if err != nil {
		c.Detail = err.Error()
		return c
	}
	found := false
	for _, x := range s.Containers {
		if x.Name != Container {
			continue
		}
		found = true
		if !x.Running {
			c.Detail = Container + " está apagado"
			c.Fix = "levantar el backend local (cd ~/Desktop/CREDITOP/github/legacy-backend && ./vendor/bin/sail up -d)"
			return c
		}
		if !x.Watched {
			c.Detail = Container + " no le pregunta al sumidero"
			return c
		}
	}
	if !found {
		c.Detail = Container + " no está en los contenedores del sumidero (harness/egress/config.json)"
		return c
	}
	rc, err := env.Run(ctx, "docker", "exec", Container, "cat", "/etc/resolv.conf")
	if err != nil {
		c.Detail = "no pude leer el DNS de " + Container + ": " + err.Error()
		return c
	}
	if ok, why := ResolvSealed(rc); !ok {
		c.Detail = why
		return c
	}
	c.OK, c.Detail, c.Fix = true, "su único DNS es el sumidero ("+SinkIP+")", ""
	return c
}

// ResolvSealed dice si un resolv.conf deja al contenedor preguntando SÓLO al sumidero.
func ResolvSealed(rc string) (bool, string) {
	if !strings.HasPrefix(rc, Mark) {
		return false, "su resolv.conf no lo escribió el sumidero"
	}
	var servers []string
	for _, line := range strings.Split(rc, "\n") {
		f := strings.Fields(line)
		if len(f) >= 2 && f[0] == "nameserver" {
			servers = append(servers, f[1])
		}
	}
	if len(servers) == 0 {
		return false, "su resolv.conf no tiene nameserver"
	}
	for _, s := range servers {
		if s != SinkIP {
			return false, "también le pregunta a " + s + ": puede resolver lo de afuera sin pasar por el sumidero"
		}
	}
	return true, ""
}

// 4 · Mimic de la Mac: elegido, contestando, y ninguna variable del backend apuntando al desplegado.
func checkMimic(ctx context.Context, env Env) Check {
	c := Check{ID: "mimic", Name: "Mimic de la Mac", Fix: "make harness-mimic USE=local"}
	if use := mimicChoice(env); use != "local" {
		c.Detail = "el harness eligió el Mimic " + use + " (harness/.mimic.json)"
		return c
	}
	code, err := env.Status(ctx, MimicURL+"/health")
	if err != nil || code != http.StatusOK {
		c.Detail = "el Mimic de la Mac no contesta en " + MimicURL
		c.Fix = "harness/bin/mimic-local start"
		return c
	}
	vars, err := ReadEnvFile(env, filepath.Join(env.BackendDir, ".env"))
	if err != nil {
		c.Detail = "no pude leer el .env del backend: " + err.Error()
		c.Fix = ""
		return c
	}
	var deployed []string
	local := 0
	for k, v := range vars {
		if strings.Contains(v, deployedMimic) {
			deployed = append(deployed, k)
		}
		if strings.Contains(v, localMimicFromDocker) {
			local++
		}
	}
	switch {
	case len(deployed) > 0:
		c.Detail = fmt.Sprintf("%d variable(s) del backend van al Mimic desplegado: %s", len(deployed), strings.Join(sorted(deployed), ", "))
	case local == 0:
		c.Detail = "ninguna variable del backend apunta al Mimic de la Mac"
	default:
		c.OK, c.Detail, c.Fix = true, fmt.Sprintf("contesta en %s y %d variables del backend apuntan ahí", MimicURL, local), ""
	}
	return c
}

func mimicChoice(env Env) string {
	raw, err := env.ReadFile(filepath.Join(env.Root, "harness", ".mimic.json"))
	if err != nil {
		return "local" // sin archivo, el harness usa el de la Mac (harness/pkg/mimic.ts)
	}
	var m struct {
		Use string `json:"use"`
	}
	if json.Unmarshal(raw, &m) != nil || m.Use == "" {
		return "local"
	}
	return m.Use
}

// 5 · la base: la del Docker de la Mac. Cuentan el .env del backend y el entorno del contenedor, que le gana al .env, y
// DATABASE_URL o DB_URL pisan a todo (CLAUDE.md raíz, la suite de PHPUnit).
func checkDatabase(ctx context.Context, env Env) Check {
	c := Check{ID: "database", Name: "Base local", Fix: "revisar DB_HOST en el .env de legacy-backend"}
	vars, err := ReadEnvFile(env, filepath.Join(env.BackendDir, ".env"))
	if err != nil {
		c.Detail = "no pude leer el .env del backend: " + err.Error()
		return c
	}
	for _, k := range []string{"DATABASE_URL", "DB_URL"} {
		if vars[k] != "" {
			c.Detail = k + " está puesto en el .env del backend y pisa a DB_HOST"
			return c
		}
	}
	host, db := vars["DB_HOST"], vars["DB_DATABASE"]
	// El entorno del contenedor le gana al .env: se pregunta sólo si están, y DB_HOST y DB_DATABASE por su valor (no
	// son secretos).
	probe := `for k in DB_HOST DB_DATABASE; do v=$(printenv $k); [ -n "$v" ] && echo "$k=$v"; done; for k in DATABASE_URL DB_URL; do [ -n "$(printenv $k)" ] && echo "$k=(set)"; done; true`
	out, err := env.Run(ctx, "docker", "exec", Container, "sh", "-c", probe)
	if err == nil {
		for _, line := range strings.Split(out, "\n") {
			k, v, ok := strings.Cut(line, "=")
			if !ok {
				continue
			}
			switch k {
			case "DB_HOST":
				host = v
			case "DB_DATABASE":
				db = v
			default:
				c.Detail = k + " está puesto en el entorno de " + Container + " y pisa a DB_HOST"
				return c
			}
		}
	}
	if !localDBHosts[host] {
		c.Detail = fmt.Sprintf("DB_HOST=%s: no es la base de la Mac", orNone(host))
		return c
	}
	// La base, además de local, tiene que ser una del laboratorio: la de siempre o una réplica (bin/replica).
	name := replica.NameOf(db)
	if name == "" {
		c.Detail = fmt.Sprintf("DB_DATABASE=%s: no es una base del laboratorio (creditop, creditop_shared, creditop_prod)", orNone(db))
		c.Fix = "bin/replica use local"
		return c
	}
	c.OK, c.Detail, c.Fix = true, "DB_HOST="+host+", el MySQL de Docker; base "+db+" ("+replica.Labels[name]+")", ""
	return c
}

// ReadEnvFile lee un .env (CLAVE=valor, sin comillas ni comentarios).
func ReadEnvFile(env Env, path string) (map[string]string, error) {
	raw, err := env.ReadFile(path)
	if err != nil {
		return nil, err
	}
	out := map[string]string{}
	sc := bufio.NewScanner(strings.NewReader(string(raw)))
	sc.Buffer(make([]byte, 1<<20), 1<<20)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		line = strings.TrimPrefix(line, "export ")
		k, v, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		v = strings.TrimSpace(v)
		if len(v) >= 2 && (v[0] == '"' && v[len(v)-1] == '"' || v[0] == '\'' && v[len(v)-1] == '\'') {
			v = v[1 : len(v)-1]
		}
		out[strings.TrimSpace(k)] = v
	}
	return out, sc.Err()
}

func dedupe(xs []string) []string {
	seen := map[string]bool{}
	var out []string
	for _, x := range xs {
		if !seen[x] {
			seen[x] = true
			out = append(out, x)
		}
	}
	return out
}

func sorted(xs []string) []string {
	out := append([]string(nil), xs...)
	sort.Strings(out)
	return out
}

func orNone(s string) string {
	if s == "" {
		return "(vacío)"
	}
	return s
}
