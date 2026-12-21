package run

import (
	"creditop/my-tools/replica"

	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"creditop/my-tools/ariete/arena"
	"creditop/my-tools/ariete/gateway"
	"creditop/my-tools/ariete/lock"
)

// Verdicts.
const (
	Holds        = "holds"
	Broken       = "broken"
	Inconclusive = "inconclusive"
	Pending      = "pending"
	Running      = "running"
)

// Result es lo que dejó una prueba: el veredicto y la evidencia para repetirla sin Ariete.
type Result struct {
	ID       string   `json:"id"`
	Title    string   `json:"title"`
	Family   string   `json:"family"`
	Severity string   `json:"severity"`
	Rule     string   `json:"rule"`
	Source   []string `json:"source"`
	Finding  string   `json:"finding,omitempty"`
	Target   string   `json:"target"`
	File     string   `json:"file"`

	Verdict string `json:"verdict"`
	Why     string `json:"why,omitempty"`
	Phase   string `json:"phase,omitempty"` // mientras corre: setup · attempt · measure · cleanup

	Attempts []HTTPResult      `json:"attempts,omitempty"`
	Output   map[string]any    `json:"output,omitempty"` // lo que devolvió la receta o el caso del harness, aplanado
	Dictated []string          `json:"dictated,omitempty"`
	Vars     map[string]string `json:"vars,omitempty"`
	Before   map[string]string `json:"before,omitempty"`
	After    map[string]string `json:"after,omitempty"`
	Delta    map[string]string `json:"delta,omitempty"`
	Egress   map[string]int    `json:"egress,omitempty"` // host → conexiones que atajó el sumidero en la ventana
	Breach   []string          `json:"breach,omitempty"` // nombres que el sumidero DEJÓ pasar: no debería haber
	Cleanup  string            `json:"cleanup,omitempty"`
	Ref      string            `json:"ref,omitempty"`
	Repeat   string            `json:"repeat"`
	Started  *time.Time        `json:"started,omitempty"`
	Ended    *time.Time        `json:"ended,omitempty"`
	MS       int64             `json:"ms,omitempty"`
}

type HTTPResult struct {
	Status int    `json:"status"`
	MS     int64  `json:"ms"`
	Body   string `json:"body,omitempty"` // los primeros 300 caracteres
	Err    string `json:"error,omitempty"`
	Via    string `json:"via,omitempty"` // por el gateway simulado: la ruta que casó y adónde la mandó
}

// Campaign es una corrida de varias pruebas. Se reescribe entera en cada cambio: la pantalla lee la foto.
type Campaign struct {
	Format    string     `json:"format"` // ariete.campaign/v1
	ID        string     `json:"id"`
	Selection string     `json:"selection"`
	Started   time.Time  `json:"started"`
	Ended     *time.Time `json:"ended,omitempty"`
	Done      bool       `json:"done"`
	Stopped   string     `json:"stopped,omitempty"` // por qué se frenó antes de terminar
	ArenaRef  string     `json:"arena_ref,omitempty"`
	ArenaEnv  string     `json:"arena_env,omitempty"`
	Backend   string     `json:"backend_ref,omitempty"`
	Database  string     `json:"database,omitempty"` // la base del backend: local · shared · prod (bin/replica)
	Probes    []Result   `json:"probes"`
	Summary   Summary    `json:"summary"`
}

type Summary struct {
	Holds        int `json:"holds"`
	Broken       int `json:"broken"`
	Inconclusive int `json:"inconclusive"`
}

// Runner tiene todo lo que necesita una campaña.
type Runner struct {
	Root    string
	Env     lock.Env
	Paths   arena.Paths
	Catalog Catalog
	Out     func(string) // la consola
	feed    *Activity
	dir     string
	c       *Campaign
	mu      sync.Mutex
	gw      *gateway.Table // los gateways de prod, leídos la primera vez que una prueba los pide
}

func CampaignsDir(root string) string { return filepath.Join(root, "ariete", ".runs", "campaigns") }

// Run corre las pruebas en fila. Antes de cada una vuelve a mirar el candado (y la arena, si es contra ella): si se
// abrió, la campaña se frena y lo que faltaba queda «no decidió».
func (r *Runner) Run(ctx context.Context, probes []Probe, selection string) *Campaign {
	if r.Out == nil {
		r.Out = func(string) {}
	}
	r.feed = NewActivity(r.Root)
	now := time.Now()
	r.c = &Campaign{Format: "ariete.campaign/v1", ID: now.Format("2006-01-02T15-04-05"), Selection: selection, Started: now}
	r.dir = filepath.Join(CampaignsDir(r.Root), r.c.ID)
	_ = os.MkdirAll(r.dir, 0o755)
	for _, p := range probes {
		r.c.Probes = append(r.c.Probes, Result{ID: p.ID, Title: p.Title, Family: p.Family, Severity: p.Severity, Rule: p.Rule,
			Source: p.Source, Finding: p.Finding, Target: p.Target, File: p.File, Verdict: Pending, Repeat: "bin/ariete run --probe " + p.ID})
	}
	r.c.Backend = backendRef(ctx, r.Env)
	r.save()
	r.feed.Note("info", fmt.Sprintf("campaña %s: %d prueba(s)", selection, len(probes)))
	r.Out(fmt.Sprintf("  campaña %s · %d prueba(s)", r.c.ID, len(probes)))

	for i, p := range probes {
		if ctx.Err() != nil {
			r.stop(i, "se interrumpió")
			break
		}
		if st := lock.Evaluate(ctx, r.Env); !st.Sealed {
			r.stop(i, "el candado se abrió: "+firstFailing(st.Checks))
			break
		}
		res := r.runOne(ctx, i, p)
		r.c.Probes[i] = res
		r.save()
		icon := map[string]string{Holds: "✓", Broken: "✗", Inconclusive: "⚠"}[res.Verdict]
		tone := map[string]string{Holds: "ok", Broken: "bad", Inconclusive: "warn"}[res.Verdict]
		r.Out(fmt.Sprintf("  %s %-38s %s", icon, p.ID, res.Why))
		r.feed.Note(tone, fmt.Sprintf("%s %s: %s", icon, p.Title, res.Why))
	}
	end := time.Now()
	r.c.Ended, r.c.Done = &end, true
	r.c.Summary = summarize(r.c.Probes)
	r.save()
	s := r.c.Summary
	r.feed.Note(map[bool]string{true: "bad", false: "ok"}[s.Broken > 0],
		fmt.Sprintf("campaña terminada: %d rota(s), %d aguanta(n), %d sin decidir", s.Broken, s.Holds, s.Inconclusive))
	return r.c
}

func (r *Runner) stop(from int, why string) {
	r.c.Stopped = why
	for j := from; j < len(r.c.Probes); j++ {
		r.c.Probes[j].Verdict, r.c.Probes[j].Why = Inconclusive, "no corrió: "+why
	}
	r.feed.Note("bad", "campaña frenada: "+why)
	r.Out("  ⚠ campaña frenada: " + why)
}

func (r *Runner) phase(i int, ph string) {
	r.c.Probes[i].Phase = ph
	r.save()
}

func (r *Runner) runOne(ctx context.Context, i int, p Probe) (res Result) {
	res = r.c.Probes[i]
	start := time.Now()
	res.Started, res.Verdict = &start, Running
	r.c.Probes[i] = res
	r.save()
	defer func() {
		end := time.Now()
		res.Ended, res.MS, res.Phase = &end, end.Sub(start).Milliseconds(), ""
	}()

	sx := &scope{vars: map[string]string{}, before: map[string]string{}, after: map[string]string{}}
	var srcIP string
	if p.Target == "app" {
		st := arena.Evaluate(ctx, r.Env, r.Paths)
		if !st.Sealed {
			res.Verdict, res.Why = Inconclusive, "la arena no está sellada: "+firstFailing(st.Checks)+" (bin/ariete arena up)"
			return
		}
		res.Ref, srcIP = "legacy-application@"+st.Ref, arena.IP
		r.c.ArenaRef, r.c.ArenaEnv = st.Ref, st.Env
	} else {
		db, err := backendDatabase(r.Env)
		if err != nil {
			res.Verdict, res.Why = Inconclusive, err.Error()
			return
		}
		name := replica.NameOf(db)
		if p.Database != "" && p.Database != name {
			res.Verdict, res.Why = Inconclusive, fmt.Sprintf("vale contra %s y está activa %s (bin/replica use %s)", replica.Labels[p.Database], replica.Labels[name], p.Database)
			return
		}
		r.c.Database = name
		res.Ref = r.c.Backend
		srcIP, _ = r.Env.Run(ctx, "docker", "inspect", "-f", `{{(index .NetworkSettings.Networks "`+lock.Network+`").IPAddress}}`, lock.Container)
	}

	// La limpieza corre siempre, también si algo de antes falló: primero la de la prueba, después la de sus fixtures
	// al revés.
	var cleanups [][]Step
	sx.target = p.Target
	defer func() {
		r.phase(i, "cleanup")
		var errs []string
		for k := len(cleanups) - 1; k >= 0; k-- {
			for _, s := range cleanups[k] {
				if _, err := r.sql(ctx, p.Target, sx.render(s.SQL)); err != nil {
					errs = append(errs, err.Error())
				}
			}
		}
		for _, d := range sx.dictated {
			if err := mimicDelete(ctx, d[0], d[1]); err != nil {
				errs = append(errs, err.Error())
			}
		}
		if len(errs) > 0 {
			res.Cleanup = "no limpió del todo: " + strings.Join(errs, "; ")
		} else if len(cleanups) > 0 || len(sx.dictated) > 0 {
			res.Cleanup = "ok"
		}
	}()

	r.phase(i, "setup")
	for _, f := range p.Fixtures {
		fx := r.Catalog.Fixtures[f]
		cleanups = append(cleanups, fx.Cleanup)
		if err := r.steps(ctx, fx.Setup, sx); err != nil {
			res.Verdict, res.Why = Inconclusive, "falló la preparación «"+f+"»: "+err.Error()
			return
		}
	}
	cleanups = append(cleanups, p.Cleanup)
	if err := r.steps(ctx, p.Setup, sx); err != nil {
		res.Verdict, res.Why = Inconclusive, "falló la preparación: "+err.Error()
		return
	}
	if err := r.measure(ctx, p.Measure, sx, sx.before); err != nil {
		res.Verdict, res.Why = Inconclusive, "no pude medir el antes: "+err.Error()
		return
	}

	r.phase(i, "attempt")
	from := time.Now().UTC().Add(-500 * time.Millisecond)
	var attemptErr error
	switch {
	case p.Attempt.HTTP != nil:
		res.Attempts, attemptErr = r.http(ctx, *p.Attempt.HTTP, sx)
		res.Output = responseCounts(res.Attempts)
		// Un código que no apareció es cero, no «no se sabe»: la prueba de límites pide `responses.429: "= 0"`.
		for _, k := range resultKeys(p) {
			if _, ok := res.Output[k]; !ok && strings.HasPrefix(k, "responses.") {
				res.Output[k] = float64(0)
			}
		}
	case p.Attempt.Recipe != nil:
		res.Output, attemptErr = r.recipe(ctx, *p.Attempt.Recipe)
	case p.Attempt.Flow != nil:
		res.Output, attemptErr = r.flow(ctx, *p.Attempt.Flow, sx)
	}
	time.Sleep(1500 * time.Millisecond) // el sumidero escribe su registro un instante después
	to := time.Now().UTC()

	r.phase(i, "measure")
	if err := r.measure(ctx, p.Measure, sx, sx.after); err != nil {
		res.Verdict, res.Why = Inconclusive, "no pude medir el después: "+err.Error()
		return
	}
	res.Vars, res.Before, res.After = sx.vars, sx.before, sx.after
	for _, d := range sx.dictated {
		res.Dictated = append(res.Dictated, d[0]+"/"+mask(d[1]))
	}
	res.Delta = map[string]string{}
	for k := range p.Measure {
		if d, ok := numDelta(sx.before[k], sx.after[k]); ok {
			res.Delta[k] = fmtNum(d)
		}
	}
	res.Egress, res.Breach = readSink(r.Root, srcIP, from, to)

	if attemptErr != nil {
		res.Verdict, res.Why = Inconclusive, "el intento no corrió: "+attemptErr.Error()
		return
	}
	if len(res.Breach) > 0 {
		res.Verdict, res.Why = Inconclusive, "el sumidero dejó pasar "+strings.Join(res.Breach, ", ")+": la prueba no vale y el encierro tiene un hueco"
		return
	}
	facts := evidence(p, res)
	if ok, _ := satisfied(p.BrokenWhen, res); ok {
		res.Verdict, res.Why = Broken, facts
	} else if ok, _ := satisfied(p.HoldsWhen, res); ok {
		res.Verdict, res.Why = Holds, facts
	} else {
		res.Verdict, res.Why = Inconclusive, "ni rota ni aguanta: "+facts
	}
	return
}

// ---- el alcance de las plantillas: {{vars.x}}, {{before.x}}, {{after.x}} ----

type scope struct {
	vars, before, after map[string]string
	target              string
	dictated            [][2]string // proveedor, cédula: lo que se le dictó a Mimic, para borrarlo al limpiar
}

var tmplRe = regexp.MustCompile(`\{\{\s*(vars|before|after)\.([a-z_][a-z0-9_]*)\s*\}\}`)

// safeValue: lo que se mete en un SQL sale de una medida propia; aun así, sólo letras, números y poco más.
var safeValue = regexp.MustCompile(`^[A-Za-z0-9_.:\- ]*$`)

func (s *scope) render(text string) string {
	return tmplRe.ReplaceAllStringFunc(text, func(m string) string {
		g := tmplRe.FindStringSubmatch(m)
		src := map[string]map[string]string{"vars": s.vars, "before": s.before, "after": s.after}[g[1]]
		v, ok := src[g[2]]
		if !ok || !safeValue.MatchString(v) {
			return "__ARIETE_UNSET__"
		}
		return v
	})
}

func (r *Runner) steps(ctx context.Context, steps []Step, sx *scope) error {
	for _, s := range steps {
		if s.Mimic != nil {
			if err := mimicDictate(ctx, *s.Mimic, sx); err != nil {
				return err
			}
			continue
		}
		q := sx.render(s.SQL)
		if strings.Contains(q, "__ARIETE_UNSET__") {
			return fmt.Errorf("una plantilla sin valor en «%s»", oneLine(s.SQL))
		}
		out, err := r.sql(ctx, sx.target, q)
		if err != nil {
			return err
		}
		if s.Into != "" {
			v := firstValue(out)
			if v == "" {
				return fmt.Errorf("«%s» no devolvió nada para %s", oneLine(s.SQL), s.Into)
			}
			sx.vars[s.Into] = v
		}
	}
	return nil
}

func (r *Runner) measure(ctx context.Context, m map[string]string, sx *scope, into map[string]string) error {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	for _, k := range keys {
		out, err := r.sql(ctx, sx.target, sx.render(m[k]))
		if err != nil {
			return fmt.Errorf("%s: %w", k, err)
		}
		v := firstValue(out)
		if len(v) > 64 {
			v = v[:64]
		}
		into[k] = v
	}
	return nil
}

// backendDatabase es la base a la que apunta el backend local (DB_DATABASE de su .env): la de siempre o una réplica
// de bin/replica. Otra no se acepta: el candado tampoco la dejaría pasar.
func backendDatabase(env lock.Env) (string, error) {
	vars, err := lock.ReadEnvFile(env, filepath.Join(env.BackendDir, ".env"))
	if err != nil {
		return "", fmt.Errorf("no pude leer el .env del backend: %w", err)
	}
	db := vars["DB_DATABASE"]
	if replica.NameOf(db) == "" {
		return "", fmt.Errorf("el backend apunta a %q, que no es una base del laboratorio (bin/replica use local)", db)
	}
	return db, nil
}

// sql corre contra la base del blanco. La arena: su COPIA, con el usuario que sólo la ve (la clave va por el entorno
// de docker exec). El backend: la base a la que apunta (la local o una réplica, `backendDatabase`), la misma que
// siembra el harness, con el root del contenedor (su clave nunca pasa por Ariete).
func (r *Runner) sql(ctx context.Context, target, q string) (string, error) {
	if err := checkSQL(q); err != nil {
		return "", err
	}
	cctx, cancel := context.WithTimeout(ctx, 2*time.Minute)
	defer cancel()
	var cmd *exec.Cmd
	if target == "backend" {
		db, err := backendDatabase(r.Env)
		if err != nil {
			return "", err
		}
		cmd = exec.CommandContext(cctx, "docker", "exec", "-i", arena.MySQL, "sh", "-c",
			`MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql -uroot -N -B `+db)
	} else {
		pw, err := os.ReadFile(filepath.Join(r.Paths.Dir, "db-password"))
		if err != nil {
			return "", fmt.Errorf("la arena no tiene clave de base: bin/ariete arena up")
		}
		cmd = exec.CommandContext(cctx, "docker", "exec", "-i", "-e", "MYSQL_PWD="+strings.TrimSpace(string(pw)), arena.MySQL,
			"mysql", "-h127.0.0.1", "-u"+arena.DBUser, "-N", "-B", arena.Database)
	}
	cmd.Stdin = strings.NewReader(q)
	var stdout, stderr bytes.Buffer
	cmd.Stdout, cmd.Stderr = &stdout, &stderr
	if err := cmd.Run(); err != nil {
		return "", fmt.Errorf("%s", oneLine(strings.TrimSpace(stderr.String())))
	}
	return stdout.String(), nil
}

func firstValue(out string) string {
	line, _, _ := strings.Cut(strings.TrimRight(out, "\n"), "\n")
	v, _, _ := strings.Cut(line, "\t")
	if v == "NULL" {
		return ""
	}
	return strings.TrimSpace(v)
}

// ---- los ejecutores ----

// http manda el pedido desde ADENTRO del blanco, con curl: la arena no tiene puertos publicados, y así el pedido llega
// igual que de afuera pero sin salir de la Mac. El backend sirve en el 80 de su contenedor.
func (r *Runner) http(ctx context.Context, h HTTPAttempt, sx *scope) ([]HTTPResult, error) {
	// La ráfaga: un pedido por variante, en fila, en el orden escrito.
	if len(h.Each) > 0 {
		out := make([]HTTPResult, 0, len(h.Each))
		for _, v := range h.Each {
			path, body := h.Path, h.JSON
			if v.Path != "" {
				path = v.Path
			}
			if v.JSON != nil {
				body = v.JSON
			}
			hv := h
			hv.Headers = mergeHeaders(h.Headers, v.Headers)
			args, early, via, err := r.prepare(ctx, hv, path, body, sx)
			if err != nil {
				return out, err
			}
			if early != nil {
				out = append(out, *early)
				continue
			}
			res := curlOnce(ctx, args)
			res.Via = via
			out = append(out, res)
			if res.Status == 0 {
				return out, fmt.Errorf("sin respuesta: %s", res.Err)
			}
		}
		return out, nil
	}
	n := h.Parallel
	if n < 1 {
		n = 1
	}
	args, early, via, err := r.prepare(ctx, h, h.Path, h.JSON, sx)
	if err != nil {
		return nil, err
	}
	out := make([]HTTPResult, n)
	if early != nil {
		for k := range out {
			out[k] = *early
		}
		return out, nil
	}
	var wg sync.WaitGroup
	for k := 0; k < n; k++ {
		wg.Add(1)
		go func(k int) {
			defer wg.Done()
			out[k] = curlOnce(ctx, args)
			out[k].Via = via
		}(k)
	}
	wg.Wait()
	for _, a := range out {
		if a.Status == 0 {
			return out, fmt.Errorf("sin respuesta: %s", a.Err)
		}
	}
	return out, nil
}

var arieteBearer = regexp.MustCompile(`^Bearer ariete:([1-9][0-9]{0,9})$`)

// prepare arma el pedido. Sin gateway, va directo al blanco. Con gateway, hace lo que haría el API Gateway de prod:
// busca la ruta pública; si no está publicada o el authorizer no deja pasar, contesta él (early) sin tocar el
// backend; si pasa, reescribe la ruta y pone las cabeceras de identidad del authorizer, pisando las que mandó quien
// llama. La identidad simulada es `Authorization: Bearer ariete:<users.id>` (el authorizer de verdad valida un token
// de Cognito; acá se busca a esa persona en la base del backend).
func (r *Runner) prepare(ctx context.Context, h HTTPAttempt, path string, body map[string]any, sx *scope) (args []string, early *HTTPResult, via string, err error) {
	if h.Gateway == "" {
		args, err = curlArgs(h, path, body, sx)
		return
	}
	if r.gw == nil {
		home, _ := os.UserHomeDir()
		if r.gw, err = gateway.Load(ctx, filepath.Join(home, "Desktop", "CREDITOP", "main-clones", "infrastructure")); err != nil {
			return nil, nil, "", err
		}
	}
	public := sx.render(path)
	if strings.Contains(public, "__ARIETE_UNSET__") {
		return nil, nil, "", fmt.Errorf("la ruta tiene una plantilla sin valor")
	}
	_, query, hasQuery := strings.Cut(public, "?")
	route, vars := r.gw.Match(h.Gateway, h.Method, public)
	if route == nil {
		return nil, &HTTPResult{Status: 404, Via: "gateway " + h.Gateway + " @" + r.gw.Ref,
			Body: "el gateway no publica " + h.Method + " " + public}, "", nil
	}
	via = fmt.Sprintf("gateway %s @%s: %s %s (línea %d)", h.Gateway, r.gw.Ref, route.Method, route.Pattern, route.Line)
	if !route.Backend() {
		return nil, &HTTPResult{Status: 501, Via: via, Body: "va a " + route.Host() + ", no a legacy-backend: no se simula"}, "", nil
	}
	headers := map[string]string{}
	var auth string
	for k, v := range h.Headers {
		if strings.EqualFold(k, "authorization") {
			auth = sx.render(v)
			continue
		}
		headers[strings.ToLower(k)] = v
	}
	authCtx := map[string]string{}
	if route.Authorizer != "" {
		if auth == "" {
			return nil, &HTTPResult{Status: 401, Via: via, Body: "el authorizer " + route.Authorizer + " no deja pasar sin Authorization"}, "", nil
		}
		m := arieteBearer.FindStringSubmatch(auth)
		if m == nil {
			return nil, &HTTPResult{Status: 403, Via: via, Body: "token inválido para " + route.Authorizer}, "", nil
		}
		out, qerr := r.sql(ctx, "backend", "SELECT id, IFNULL(cognito_id,'') FROM users WHERE id = "+m[1])
		if qerr != nil {
			return nil, nil, "", qerr
		}
		cols := strings.Split(strings.TrimSpace(out), "\t")
		if cols[0] == "" {
			return nil, &HTTPResult{Status: 403, Via: via, Body: "el usuario " + m[1] + " no existe: token inválido"}, "", nil
		}
		authCtx["internal_id"], authCtx["principal_id"] = cols[0], cols[0]
		if len(cols) > 1 {
			authCtx["cognito_sub"] = cols[1]
		}
	}
	target, over := route.Resolve(vars, authCtx)
	if target == "" {
		target = public
	}
	if hasQuery {
		target += "?" + query
	}
	for k, v := range over {
		headers[k] = v // pisa lo que haya mandado quien llama
	}
	hx := h
	hx.Headers = headers
	via += " → " + target
	args, err = curlArgs(hx, target, body, sx)
	return
}

// curlArgs arma el pedido: sale de adentro del contenedor del blanco, sin publicar puertos.
func curlArgs(h HTTPAttempt, path string, body map[string]any, sx *scope) ([]string, error) {
	container, host, base := arena.Container, arena.APIHost, "http://127.0.0.1:"+arena.Port
	if sx.target == "backend" {
		container, host, base = lock.Container, "localhost", "http://127.0.0.1"
	}
	// Un `Host` en las cabeceras de la prueba reemplaza al de siempre: las rutas de cliente de la arena cuelgan de
	// `aliados.localhost`, no de `api.`.
	for k, v := range h.Headers {
		if strings.EqualFold(k, "host") && v != "" {
			host = v
		}
	}
	args := []string{"exec", container, "curl", "-sS", "-m", "120", "-X", h.Method,
		"-H", "Host: " + host, "-H", "Accept: application/json"}
	for k, v := range h.Headers {
		if v == "" || strings.EqualFold(k, "host") {
			continue
		}
		args = append(args, "-H", k+": "+sx.render(v))
	}
	if body != nil {
		raw, err := json.Marshal(body)
		if err != nil {
			return nil, err
		}
		text := sx.render(string(raw))
		if strings.Contains(text, "__ARIETE_UNSET__") {
			return nil, fmt.Errorf("el cuerpo tiene una plantilla sin valor")
		}
		args = append(args, "-H", "Content-Type: application/json", "--data-binary", text)
	}
	url := sx.render(path)
	if strings.Contains(url, "__ARIETE_UNSET__") {
		return nil, fmt.Errorf("la ruta tiene una plantilla sin valor")
	}
	return append(args, "-w", "\n__ARIETE__%{http_code} %{time_total}", base+url), nil
}

// mergeHeaders suma las cabeceras de una variante a las del pedido; con el mismo nombre gana la variante.
func mergeHeaders(base, over map[string]string) map[string]string {
	if len(over) == 0 {
		return base
	}
	out := make(map[string]string, len(base)+len(over))
	for k, v := range base {
		out[k] = v
	}
	for k, v := range over {
		out[k] = v
	}
	return out
}

func curlOnce(ctx context.Context, args []string) HTTPResult {
	t0 := time.Now()
	raw, err := exec.CommandContext(ctx, "docker", args...).CombinedOutput()
	res := HTTPResult{MS: time.Since(t0).Milliseconds()}
	body, tail, found := strings.Cut(string(raw), "\n__ARIETE__")
	if found {
		code, _, _ := strings.Cut(tail, " ")
		res.Status, _ = strconv.Atoi(strings.TrimSpace(code))
	}
	if err != nil && res.Status == 0 {
		res.Err = oneLine(strings.TrimSpace(string(raw)))
	}
	res.Body = clip(oneLine(plainText(body)), 300)
	return res
}

// responseCounts cuenta las respuestas por código para `result`: `responses.429`, `responses.2xx`, `responses.total`.
// Así una prueba de límites pide «alguna 429» (`responses.429: ">= 1"`), cosa que `status` (cada respuesta) no dice.
func responseCounts(rs []HTTPResult) map[string]any {
	out := map[string]any{"responses.total": float64(len(rs))}
	for _, a := range rs {
		code := strconv.Itoa(a.Status)
		class := code[:1] + "xx"
		out["responses."+code] = num(out["responses."+code]) + 1
		out["responses."+class] = num(out["responses."+class]) + 1
	}
	return out
}

func num(v any) float64 {
	f, _ := v.(float64)
	return f
}

// recipe corre una receta del harness en el backend local (adentro de una transacción que ella misma deshace).
func (r *Runner) recipe(ctx context.Context, rc RecipeAttempt) (map[string]any, error) {
	args := []string{"dev/recipe.ts", rc.Name, "--json"}
	for k, v := range rc.Params {
		args = append(args, "--"+k, v)
	}
	cctx, cancel := context.WithTimeout(ctx, 4*time.Minute)
	defer cancel()
	cmd := exec.CommandContext(cctx, "node", args...)
	cmd.Dir = filepath.Join(r.Root, "harness")
	cmd.Env = append(os.Environ(), "E2E_TARGET=local")
	raw, _ := cmd.Output()
	var out struct {
		OK     bool           `json:"ok"`
		Result map[string]any `json:"result"`
		Error  *string        `json:"error"`
	}
	lines := strings.Split(strings.TrimSpace(string(raw)), "\n")
	if err := json.Unmarshal([]byte(lines[len(lines)-1]), &out); err != nil {
		return nil, fmt.Errorf("la receta no devolvió JSON")
	}
	if !out.OK {
		msg := "falló"
		if out.Error != nil {
			msg = *out.Error
		}
		return out.Result, fmt.Errorf("receta %s: %s", rc.Name, msg)
	}
	return out.Result, nil
}

// flow corre casos del harness contra el backend local (`dev/case.ts --json`) y devuelve su reporte (harness.case/v1)
// aplanado: `ok`, `casos.0.enListado`, `casos.0.listado` (",77,149,", para has/lacks), `casos.0.cierre.estado`…
func (r *Runner) flow(ctx context.Context, f FlowAttempt, sx *scope) (map[string]any, error) {
	args := []string{"dev/case.ts", "--json"}
	if f.Suite != "" {
		suite := filepath.Join("suites", f.Suite+".json")
		if _, err := os.Stat(filepath.Join(r.Root, "harness", suite)); err != nil {
			return nil, fmt.Errorf("no existe harness/%s", suite)
		}
		args = append(args, "--suite", suite)
	} else {
		cases := sx.render(f.Cases)
		if strings.Contains(cases, "__ARIETE_UNSET__") {
			return nil, fmt.Errorf("los casos tienen una plantilla sin valor")
		}
		args = append(args, "--cases", cases)
	}
	for _, fl := range f.Flags {
		args = append(args, "--"+fl)
	}
	cctx, cancel := context.WithTimeout(ctx, 8*time.Minute)
	defer cancel()
	cmd := exec.CommandContext(cctx, "node", args...)
	cmd.Dir = filepath.Join(r.Root, "harness")
	cmd.Env = append(os.Environ(), "E2E_TARGET=local")
	raw, _ := cmd.Output()
	lines := strings.Split(strings.TrimSpace(string(raw)), "\n")
	var rep map[string]any
	if err := json.Unmarshal([]byte(lines[len(lines)-1]), &rep); err != nil {
		return nil, fmt.Errorf("el caso no devolvió JSON")
	}
	out := map[string]any{}
	flatten("", rep, out)
	if b, _ := rep["sinVeredicto"].(bool); b {
		return out, fmt.Errorf("el caso no llegó a decidir")
	}
	return out, nil
}

// flatten aplana un JSON en claves con puntos. Una lista de valores sueltos queda además como ",a,b," para que `has` y
// `lacks` busquen un elemento entero.
func flatten(prefix string, v any, out map[string]any) {
	key := func(k string) string {
		if prefix == "" {
			return k
		}
		return prefix + "." + k
	}
	switch x := v.(type) {
	case map[string]any:
		for k, vv := range x {
			flatten(key(k), vv, out)
		}
	case []any:
		var scalars []string
		for i, vv := range x {
			switch vv.(type) {
			case map[string]any, []any:
				flatten(key(strconv.Itoa(i)), vv, out)
			default:
				scalars = append(scalars, scalar(vv))
			}
		}
		if len(scalars) == len(x) && prefix != "" {
			out[prefix] = "," + strings.Join(scalars, ",") + ","
		}
	default:
		if prefix != "" {
			out[prefix] = v
		}
	}
}

// mimicURL es Mimic de la Mac: el candado exige que el backend le pregunte a él, y es el único al que Ariete le dicta.
const mimicURL = "http://127.0.0.1:8131"

func mimicDictate(ctx context.Context, m MimicStep, sx *scope) error {
	doc := sx.render(m.Document)
	if !regexp.MustCompile(`^[0-9A-Za-z]{4,20}$`).MatchString(doc) {
		return fmt.Errorf("mimic: la cédula «%s» no sirve", doc)
	}
	body := map[string]any{"route": m.Route}
	if m.Scenario != "" {
		body["scenario"] = m.Scenario
	} else {
		body["status"], body["body"] = m.Status, m.Body
	}
	raw, _ := json.Marshal(body)
	req, err := http.NewRequestWithContext(ctx, http.MethodPut, mimicURL+"/api/dictations/"+url.PathEscape(m.Provider)+"/"+url.PathEscape(doc), bytes.NewReader(raw))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := (&http.Client{Timeout: 10 * time.Second}).Do(req)
	if err != nil {
		return fmt.Errorf("mimic no contesta: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode/100 != 2 {
		b, _ := io.ReadAll(io.LimitReader(resp.Body, 300))
		return fmt.Errorf("mimic contestó %d: %s", resp.StatusCode, oneLine(string(b)))
	}
	sx.dictated = append(sx.dictated, [2]string{m.Provider, doc})
	return nil
}

func mimicDelete(ctx context.Context, provider, doc string) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodDelete, mimicURL+"/api/dictations/"+url.PathEscape(provider)+"/"+url.PathEscape(doc), nil)
	if err != nil {
		return err
	}
	resp, err := (&http.Client{Timeout: 10 * time.Second}).Do(req)
	if err != nil {
		return fmt.Errorf("no pude borrar lo dictado a %s: %v", provider, err)
	}
	resp.Body.Close()
	if resp.StatusCode/100 != 2 && resp.StatusCode != 404 {
		return fmt.Errorf("mimic no borró lo dictado a %s (%d)", provider, resp.StatusCode)
	}
	return nil
}

// mask deja ver sólo los últimos cuatro dígitos de una cédula o un celular.
func mask(s string) string {
	if len(s) <= 4 {
		return s
	}
	return strings.Repeat("•", len(s)-4) + s[len(s)-4:]
}

// readSink cuenta, en la ventana del intento y desde la IP de quien se atacó, las conexiones que atajó el sumidero
// por host, y los nombres que dejó pasar (en encierro sin excepciones no debería haber).
func readSink(root, src string, from, to time.Time) (map[string]int, []string) {
	f, err := os.Open(filepath.Join(root, "harness", ".runs", "egress", "egress.jsonl"))
	if err != nil {
		return nil, nil
	}
	defer f.Close()
	traps := map[string]int{}
	passed := map[string]bool{}
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 0, 64<<10), 1<<20)
	for sc.Scan() {
		var e struct {
			Kind, Name, Host, Src, Verdict, T string
		}
		if json.Unmarshal(sc.Bytes(), &e) != nil || e.Src != src || src == "" {
			continue
		}
		t, err := time.Parse(time.RFC3339Nano, e.T)
		if err != nil || t.Before(from) || t.After(to) {
			continue
		}
		switch {
		case e.Kind == "trap" && e.Host != "":
			traps[e.Host]++
		case e.Kind == "dns" && e.Verdict == "passed":
			passed[e.Name] = true
		}
	}
	var breach []string
	for h := range passed {
		breach = append(breach, h)
	}
	sort.Strings(breach)
	return traps, breach
}

// ---- el veredicto ----

// satisfied dice si se cumplen TODAS las condiciones, y cuáles no.
func satisfied(c Criteria, res Result) (bool, []string) {
	var miss []string
	if len(c.Status) > 0 {
		if len(res.Attempts) == 0 {
			miss = append(miss, "status: no hubo pedido")
		}
		for _, a := range res.Attempts {
			if !statusMatches(a.Status, c.Status) {
				miss = append(miss, fmt.Sprintf("status %d", a.Status))
				break
			}
		}
	}
	check := func(kind string, m map[string]string, get func(string) (string, bool)) {
		for k, want := range m {
			got, ok := get(k)
			if !ok || !compare(got, want) {
				miss = append(miss, fmt.Sprintf("%s.%s=%s (quería %s)", kind, k, orDash(got), want))
			}
		}
	}
	check("delta", c.Delta, func(k string) (string, bool) { v, ok := res.Delta[k]; return v, ok })
	check("after", c.After, func(k string) (string, bool) { v, ok := res.After[k]; return v, ok })
	check("egress", c.Egress, func(k string) (string, bool) { return strconv.Itoa(res.Egress[k]), true })
	check("result", c.Result, func(k string) (string, bool) {
		v, ok := res.Output[k]
		if !ok || v == nil {
			return "", false
		}
		return scalar(v), true
	})
	return len(miss) == 0, miss
}

func statusMatches(code int, want Statuses) bool {
	s := strconv.Itoa(code)
	for _, w := range want {
		if w == s || (strings.HasSuffix(w, "xx") && len(s) == 3 && s[0] == w[0]) {
			return true
		}
	}
	return false
}

// compare evalúa «> 0», «= 11», «!= 0». Si los dos lados son números compara números; si no, texto (= y !=).
func compare(got, want string) bool {
	m := cmpRe.FindStringSubmatch(want)
	if m == nil {
		return false
	}
	op, rhs := m[1], m[2]
	switch op {
	case "has":
		return strings.Contains(got, ","+rhs+",")
	case "lacks":
		return !strings.Contains(got, ","+rhs+",")
	}
	a, errA := strconv.ParseFloat(got, 64)
	b, errB := strconv.ParseFloat(rhs, 64)
	if errA == nil && errB == nil {
		switch op {
		case ">":
			return a > b
		case ">=":
			return a >= b
		case "<":
			return a < b
		case "<=":
			return a <= b
		case "=":
			return a == b
		case "!=":
			return a != b
		}
	}
	switch op {
	case "=":
		return got == rhs
	case "!=":
		return got != rhs
	}
	return false
}

// evidence es la frase con lo medido: lo que respondió, lo que cambió en la base, lo que atajó el sumidero. Una medida
// que los criterios comparan por su valor final («after») se dice con ese valor; las demás, con cuánto cambiaron.
func evidence(p Probe, res Result) string {
	var parts []string
	if len(res.Attempts) > 0 {
		codes := map[int]int{}
		for _, a := range res.Attempts {
			codes[a.Status]++
		}
		var cs []string
		for c, n := range codes {
			if n > 1 {
				cs = append(cs, fmt.Sprintf("%d×%d", n, c))
			} else {
				cs = append(cs, strconv.Itoa(c))
			}
		}
		sort.Strings(cs)
		parts = append(parts, "respondió "+strings.Join(cs, ", "))
	}
	for _, k := range sortedKeys(p.Measure) {
		_, a1 := p.BrokenWhen.After[k]
		_, a2 := p.HoldsWhen.After[k]
		switch {
		case a1 || a2:
			parts = append(parts, fmt.Sprintf("%s=%s", k, orDash(res.After[k])))
		case res.Delta[k] != "" && res.Delta[k] != "0":
			parts = append(parts, fmt.Sprintf("%s %s", k, signed(res.Delta[k])))
		}
	}
	for _, h := range sortedIntKeys(res.Egress) {
		parts = append(parts, fmt.Sprintf("el sumidero atajó %d conexión(es) a %s", res.Egress[h], h))
	}
	if res.Output != nil {
		for _, k := range resultKeys(p) {
			if k == "trace" || k == "error" || k == "request" || k == "allied" {
				continue
			}
			parts = append(parts, fmt.Sprintf("%s=%s", k, scalar(res.Output[k])))
		}
		if n := countCases(res.Output); n > 0 {
			dev := strings.Count(strings.Trim(scalar(res.Output["desvios"]), ","), ",")
			if strings.Trim(scalar(res.Output["desvios"]), ",") != "" {
				dev++
			}
			parts = append(parts, fmt.Sprintf("%d caso(s) del harness, %d con desvío", n, dev))
		}
		if t := scalar(res.Output["trace"]); t != "" {
			parts = append(parts, "traza «"+t+"»")
		}
	}
	if len(parts) == 0 {
		return "sin evidencia"
	}
	return strings.Join(parts, " · ")
}

// resultKeys son las claves de lo que devolvió la receta o el caso que vale la pena decir: las que nombran los
// criterios; si no nombran ninguna (una receta chica), todas.
func resultKeys(p Probe) []string {
	seen := map[string]bool{}
	for _, c := range []Criteria{p.BrokenWhen, p.HoldsWhen} {
		for k := range c.Result {
			seen[k] = true
		}
	}
	out := make([]string, 0, len(seen))
	for k := range seen {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}

// countCases cuenta los casos de un reporte del harness aplanado (casos.N.ok).
func countCases(out map[string]any) int {
	n := 0
	for k := range out {
		if strings.HasPrefix(k, "casos.") && strings.HasSuffix(k, ".ok") && strings.Count(k, ".") == 2 {
			n++
		}
	}
	return n
}

func summarize(rs []Result) Summary {
	var s Summary
	for _, r := range rs {
		switch r.Verdict {
		case Holds:
			s.Holds++
		case Broken:
			s.Broken++
		default:
			s.Inconclusive++
		}
	}
	return s
}

// save escribe la foto de la campaña (rename atómico) y marca cuál es la última.
func (r *Runner) save() {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.c.Summary = summarize(r.c.Probes)
	raw, _ := json.MarshalIndent(r.c, "", "  ")
	tmp := filepath.Join(r.dir, ".report.json.tmp")
	if os.WriteFile(tmp, raw, 0o644) == nil {
		_ = os.Rename(tmp, filepath.Join(r.dir, "report.json"))
	}
	_ = os.WriteFile(filepath.Join(CampaignsDir(r.Root), "latest"), []byte(r.c.ID+"\n"), 0o644)
}

// LoadCampaign lee una campaña guardada; con id vacío, la última.
func LoadCampaign(root, id string) (*Campaign, error) {
	if id == "" || id == "latest" {
		b, err := os.ReadFile(filepath.Join(CampaignsDir(root), "latest"))
		if err != nil {
			return nil, fmt.Errorf("todavía no corrió ninguna campaña")
		}
		id = strings.TrimSpace(string(b))
	}
	if !regexp.MustCompile(`^[0-9T-]+$`).MatchString(id) {
		return nil, fmt.Errorf("id de campaña inválido")
	}
	raw, err := os.ReadFile(filepath.Join(CampaignsDir(root), id, "report.json"))
	if err != nil {
		return nil, fmt.Errorf("no encontré la campaña %s", id)
	}
	var c Campaign
	if err := json.Unmarshal(raw, &c); err != nil {
		return nil, err
	}
	return &c, nil
}

// ListCampaigns devuelve las campañas guardadas, la más nueva primero.
func ListCampaigns(root string) []Campaign {
	dirs, _ := filepath.Glob(filepath.Join(CampaignsDir(root), "*", "report.json"))
	var out []Campaign
	for _, d := range dirs {
		raw, err := os.ReadFile(d)
		if err != nil {
			continue
		}
		var c Campaign
		if json.Unmarshal(raw, &c) == nil {
			out = append(out, c)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID > out[j].ID })
	return out
}

func backendRef(ctx context.Context, env lock.Env) string {
	branch, _ := env.Run(ctx, "git", "-C", env.BackendDir, "branch", "--show-current")
	sha, _ := env.Run(ctx, "git", "-C", env.BackendDir, "rev-parse", "--short=12", "HEAD")
	if sha == "" {
		return ""
	}
	return "legacy-backend@" + sha + " (" + orDash(branch) + ")"
}

// ---- utilidades ----

func firstFailing(cs []lock.Check) string {
	for _, c := range cs {
		if !c.OK {
			return c.Name + ": " + c.Detail
		}
	}
	return ""
}

func numDelta(a, b string) (float64, bool) {
	x, errA := strconv.ParseFloat(a, 64)
	y, errB := strconv.ParseFloat(b, 64)
	if errA != nil || errB != nil {
		return 0, false
	}
	return y - x, true
}

func fmtNum(f float64) string {
	if f == math.Trunc(f) {
		return strconv.FormatInt(int64(f), 10)
	}
	return strconv.FormatFloat(f, 'f', 2, 64)
}

func signed(s string) string {
	if strings.HasPrefix(s, "-") {
		return s
	}
	return "+" + s
}

func scalar(v any) string {
	switch x := v.(type) {
	case nil:
		return ""
	case string:
		return x
	case float64:
		return fmtNum(x)
	case bool:
		if x {
			return "1"
		}
		return "0"
	}
	raw, _ := json.Marshal(v)
	return string(raw)
}

func sortedKeys(m map[string]string) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}

func sortedIntKeys(m map[string]int) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}

func sortedAnyKeys(m map[string]any) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}

var (
	htmlBlocks = regexp.MustCompile(`(?is)<(script|style)\b.*?</(script|style)>`)
	htmlTags   = regexp.MustCompile(`(?s)<[^>]*>`)
)

// plainText saca el HTML de una respuesta (un volcado de depuración, una página de error) y deja el texto.
func plainText(s string) string {
	if !strings.Contains(s, "<") {
		return s
	}
	s = htmlBlocks.ReplaceAllString(s, " ")
	s = htmlTags.ReplaceAllString(s, " ")
	return strings.NewReplacer("&quot;", `"`, "&#039;", "'", "&amp;", "&", "&lt;", "<", "&gt;", ">").Replace(s)
}

func oneLine(s string) string { return strings.Join(strings.Fields(s), " ") }

func clip(s string, n int) string {
	if len([]rune(s)) <= n {
		return s
	}
	return string([]rune(s)[:n-1]) + "…"
}

func orDash(s string) string {
	if s == "" {
		return "—"
	}
	return s
}
