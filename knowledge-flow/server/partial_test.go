package main

// UNA CORRIDA DE JUGUETE, entera en una carpeta temporal: un clon de «main» con dos commits, una biblioteca con tres
// temas, el drift.py de verdad (copiado) y el modelo, `knowledge check` y `make knowledge-test` de mentira. Prueba que
// una sección sin decidir no frena la corrida (2026-12-12, la #75): se aplica y se sella lo decidido, queda sin sellar
// sólo lo que alimenta a la indecisa, y `decide` + retomar cierra lo pendiente sellando contra el main que se juzgó.

import (
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"creditop/my-tools/lib/background"
)

// toy: la corrida de juguete y lo que la prueba mira.
type toy struct {
	t          *testing.T
	root, repo string
	base, main string // los commits del clon: el que se revisó y el main juzgado
	asked      []string
}

func (y *toy) git(dir string, args ...string) string {
	y.t.Helper()
	cmd := exec.Command("git", append([]string{"-C", dir}, args...)...)
	cmd.Env = append(os.Environ(), "GIT_AUTHOR_NAME=t", "GIT_AUTHOR_EMAIL=t@t", "GIT_COMMITTER_NAME=t", "GIT_COMMITTER_EMAIL=t@t")
	out, err := cmd.CombinedOutput()
	if err != nil {
		y.t.Fatalf("git %v: %v\n%s", args, err, out)
	}
	return strings.TrimSpace(string(out))
}

func (y *toy) write(path, text string) {
	y.t.Helper()
	_ = os.MkdirAll(filepath.Dir(path), 0o755)
	if err := os.WriteFile(path, []byte(text), 0o644); err != nil {
		y.t.Fatal(err)
	}
}

// commitMain: un commit nuevo en el clon y origin/main apuntando a él.
func (y *toy) commitMain(files map[string]string) string {
	for p, text := range files {
		y.write(filepath.Join(y.repo, p), text)
	}
	y.git(y.repo, "add", "-A")
	y.git(y.repo, "commit", "-q", "-m", "main")
	sha := y.git(y.repo, "rev-parse", "HEAD")
	y.git(y.repo, "update-ref", "refs/remotes/origin/main", sha)
	return sha
}

// sources: el sources.json de un tema, decodificado.
func (y *toy) sources(topic string) map[string]string {
	raw, err := os.ReadFile(filepath.Join(y.root, "knowledge", topic, "sources.json"))
	if err != nil {
		y.t.Fatal(err)
	}
	var src struct {
		Sources []struct{ Path, Commit string }
	}
	_ = json.Unmarshal(raw, &src)
	out := map[string]string{}
	for _, s := range src.Sources {
		out[s.Path] = s.Commit
	}
	return out
}

func (y *toy) rules(topic string) string {
	raw, _ := os.ReadFile(filepath.Join(y.root, "knowledge", topic, "rules.md"))
	return string(raw)
}

func newToy(t *testing.T) (*toy, *flow, *Run) {
	if _, err := exec.LookPath("python3"); err != nil {
		t.Fatal("hace falta python3: el paso «Aplicar» es drift.py")
	}
	y := &toy{t: t, root: t.TempDir(), repo: t.TempDir()}
	// drift.py de verdad: KN es <su carpeta>/../../knowledge, o sea la biblioteca de juguete.
	src, err := os.ReadFile(filepath.Join("..", "..", "tools", "knowledge-drift", "drift.py"))
	if err != nil {
		t.Fatal(err)
	}
	y.write(filepath.Join(y.root, "tools", "knowledge-drift", "drift.py"), string(src))

	y.git(y.repo, "init", "-q")
	y.base = y.commitMain(map[string]string{"a.go": "a v1\n", "b.go": "b v1\n", "c.go": "c v1\n"})
	y.main = y.commitMain(map[string]string{"a.go": "a v2\n", "b.go": "b v2\n", "c.go": "c v2\n"})
	blob := func(p string) string { return y.git(y.repo, "rev-parse", y.base+":"+p) }

	// La biblioteca: alpha (a.go respalda uno y dos; b.go, uno) · beta (a.go respalda tres) · gamma (c.go respalda
	// cuatro y cinco). El mismo a.go en alpha y en beta son dos fuentes distintas.
	topic := func(name, rules string, srcs map[string][]string) {
		y.write(filepath.Join(y.root, "knowledge", name, "rules.md"), rules)
		var list []map[string]any
		for _, p := range []string{"a.go", "b.go", "c.go"} {
			if secs, ok := srcs[p]; ok {
				list = append(list, map[string]any{"repo": "toy", "path": p, "commit": y.base, "blob": blob(p), "sections": secs})
			}
		}
		raw, _ := json.MarshalIndent(map[string]any{"version": 1, "title": name, "summary": "s", "reviewedAt": "2026-01-01T00:00:00Z", "sources": list}, "", "  ")
		y.write(filepath.Join(y.root, "knowledge", name, "sources.json"), string(raw)+"\n")
	}
	topic("alpha", "# alpha\n\n## Uno\n\ntexto uno\n\n## Dos\n\ntexto dos\n", map[string][]string{"a.go": {"uno", "dos"}, "b.go": {"uno"}})
	topic("beta", "# beta\n\n## Tres\n\ntexto tres\n", map[string][]string{"a.go": {"tres"}})
	topic("gamma", "# gamma\n\n## Cuatro\n\ntexto cuatro\n\n## Cinco\n\ntexto cinco\n", map[string][]string{"c.go": {"cuatro", "cinco"}})
	y.git(y.root, "init", "-q")
	y.git(y.root, "config", "user.name", "t") // el commit del paso 10 lo hace el flujo, sin el entorno de y.git
	y.git(y.root, "config", "user.email", "t@t")
	y.git(y.root, "add", "knowledge")
	y.git(y.root, "commit", "-q", "-m", "biblioteca")

	// La corrida, con los pasos 1 a 6 hechos: lo que dejó drift.py paquete y los veredictos del modelo.
	f := &flow{root: y.root, runs: &runStore{dir: filepath.Join(y.root, "knowledge-flow", ".data", "runs")}}
	changes := []Change{
		{Topic: "alpha", Repo: "toy", Path: "a.go", State: "changed"}, {Topic: "alpha", Repo: "toy", Path: "b.go", State: "changed"},
		{Topic: "beta", Repo: "toy", Path: "a.go", State: "changed"}, {Topic: "gamma", Repo: "toy", Path: "c.go", State: "changed"},
	}
	r := &Run{ID: 1, State: stRunning, Changes: changes, Fingerprint: fingerprint(changes), Topics: []string{"alpha", "beta", "gamma"}, Steps: newSteps()}
	for _, id := range []string{"fetch", "detect", "package", "triage", "code", "second"} {
		r.step(id).State = stDone
	}
	r.dir = filepath.Join(f.runs.dir, "1")
	d := r.driftDir()
	var files []map[string]any
	for _, c := range changes {
		secs := map[string][]string{"alpha|a.go": {"uno", "dos"}, "alpha|b.go": {"uno"}, "beta|a.go": {"tres"}, "gamma|c.go": {"cuatro", "cinco"}}[c.Topic+"|"+c.Path]
		files = append(files, map[string]any{"topic": c.Topic, "repo": "toy", "path": c.Path, "ref": "origin/main", "state": "changed",
			"base": y.base, "blob": blob(c.Path), "sections": secs, "exists": true, "diff_lines": 2, "commits": []any{}, "moved": nil, "dir": y.repo})
	}
	sections := map[string]any{}
	for id, fs := range map[string][]string{"alpha#uno": {"toy:a.go", "toy:b.go"}, "alpha#dos": {"toy:a.go"}, "beta#tres": {"toy:a.go"},
		"gamma#cuatro": {"toy:c.go"}, "gamma#cinco": {"toy:c.go"}} {
		sections[id] = map[string]any{"topic": strings.Split(id, "#")[0], "prose": "## " + id + "\n\ntexto", "files": fs}
	}
	// alpha#dos y gamma#cinco quedan sin decidir; beta#tres y gamma#cuatro cambian.
	verdicts := []map[string]any{
		{"id": "alpha#uno", "veredicto": "sigue", "por_que": "nada cambia"},
		{"id": "alpha#dos", "veredicto": "sin_decidir", "por_que": "no se sabe sin el controlador"},
		{"id": "beta#tres", "veredicto": "cambia", "por_que": "cambió", "texto_nuevo": "texto tres nuevo"},
		{"id": "gamma#cuatro", "veredicto": "cambia", "por_que": "cambió", "texto_nuevo": "texto cuatro nuevo"},
		{"id": "gamma#cinco", "veredicto": "sin_decidir", "por_que": "no se sabe"},
	}
	for name, v := range map[string]any{"files.json": files, "secciones.json": sections, "codigo/resultado-1.json": verdicts} {
		raw, _ := json.Marshal(v)
		y.write(filepath.Join(d, name), string(raw))
	}
	_ = os.MkdirAll(filepath.Join(d, "segunda"), 0o755)
	r.Refs = map[string]string{"toy": y.main} // lo que fija «Armar paquetes»
	f.runs.save(r)

	// El modelo de mentira aprueba lo que verifica y anota qué le preguntaron.
	f.ask = func(_ context.Context, req background.Request) (background.Answer, error) {
		for _, line := range strings.Split(req.Prompt, "\n") {
			if id, ok := strings.CutPrefix(line, "# SECCIÓN "); ok {
				y.asked = append(y.asked, id)
			}
		}
		if strings.Count(req.Prompt, "# SECCIÓN ") > 1 {
			var list []map[string]any
			for _, id := range y.asked {
				list = append(list, map[string]any{"id": id, "ok": true, "problemas": []string{}})
			}
			raw, _ := json.Marshal(list)
			return background.Answer{Text: string(raw)}, nil
		}
		return background.Answer{Text: `{"ok": true, "problemas": []}`}, nil
	}
	// knowledge check de juguete: cada fuente contra origin/main del clon, por su blob.
	f.libraryCheck = func(context.Context) (string, error) {
		var out []Change
		for _, tp := range []string{"alpha", "beta", "gamma"} {
			raw, _ := os.ReadFile(filepath.Join(y.root, "knowledge", tp, "sources.json"))
			var src struct {
				Sources []struct{ Repo, Path, Blob string }
			}
			_ = json.Unmarshal(raw, &src)
			for _, s := range src.Sources {
				state := "changed"
				if y.git(y.repo, "rev-parse", "origin/main:"+s.Path) == s.Blob {
					state = "unchanged"
				}
				out = append(out, Change{Topic: tp, Repo: s.Repo, Path: s.Path, State: state})
			}
		}
		raw, _ := json.Marshal(out)
		return string(raw), nil
	}
	f.libraryTest = func(context.Context) error { return nil }
	return y, f, r
}

func TestUndecidedSectionAppliesTheRestAndClosesLater(t *testing.T) {
	y, f, r := newToy(t)
	ctx := context.Background()

	// ── la primera pasada: aplica lo decidido, deja afuera lo indeciso ──
	f.execute(ctx, r)
	if r.State != stPartial {
		t.Fatalf("tenía que quedar a medias: %s · %s\n%+v", r.State, r.Result, r.Steps)
	}
	if strings.Join(r.Pending.Sections, ",") != "alpha#dos,gamma#cinco" {
		t.Fatalf("pendientes: %v", r.Pending.Sections)
	}
	var held []string
	for _, c := range r.Pending.Sources {
		held = append(held, c.Topic+":"+c.Path)
	}
	// a.go de alpha alimenta uno (decidida) y dos (indecisa): no se sella. c.go de gamma, igual.
	if strings.Join(held, ",") != "alpha:a.go,gamma:c.go" {
		t.Fatalf("sin sellar: %v", held)
	}
	if got := y.sources("alpha"); got["a.go"] != y.base || got["b.go"] != y.main {
		t.Fatalf("alpha: a.go tiene que seguir en el commit revisado y b.go sellado en main: %v", got)
	}
	if got := y.sources("beta"); got["a.go"] != y.main {
		t.Fatalf("beta: su a.go sólo alimenta una sección decidida, se sella: %v", got)
	}
	if got := y.sources("gamma"); got["c.go"] != y.base {
		t.Fatalf("gamma: c.go alimenta una indecisa, no se sella: %v", got)
	}
	if !strings.Contains(y.rules("beta"), "texto tres nuevo") || !strings.Contains(y.rules("gamma"), "texto cuatro nuevo") {
		t.Fatalf("lo decidido se reescribe, aunque sus fuentes queden sin sellar:\n%s\n%s", y.rules("beta"), y.rules("gamma"))
	}
	if strings.Contains(y.rules("gamma"), "cinco nuevo") || !strings.Contains(y.rules("alpha"), "texto dos") {
		t.Fatal("lo indeciso no se toca")
	}
	if strings.Join(y.asked, ",") != "beta#tres,gamma#cuatro" {
		t.Fatalf("el verificador recibe sólo lo que se aplica: %v", y.asked)
	}
	if len(r.Commits) != 1 || y.git(y.root, "status", "--porcelain", "--", "knowledge") != "" {
		t.Fatalf("lo aplicado se commitea: %v · %s", r.Commits, y.git(y.root, "status", "--porcelain"))
	}
	// La próxima mirada ve viejas sólo las dos sin sellar: no nace otra corrida, espera la decisión.
	stale := []Change{{Topic: "alpha", Repo: "toy", Path: "a.go", State: "changed"}, {Topic: "gamma", Repo: "toy", Path: "c.go", State: "changed"}}
	if !r.blocks(fingerprint(stale)) {
		t.Fatal("a medias, con lo viejo igual a lo pendiente, espera")
	}
	if r.blocks(fingerprint(append(stale, Change{Topic: "delta", Repo: "toy", Path: "d.go", State: "changed"}))) {
		t.Fatal("un cambio nuevo arranca otra corrida")
	}

	// ── decidir: sólo lo pendiente ──
	if code := runCLI(y.root, []string{"decide", "1", "alpha#uno", "--verdict", "keep", "--why", "w"}); code != 2 {
		t.Fatalf("una sección ya aplicada no se decide de nuevo: salió %d", code)
	}
	if code := runCLI(y.root, []string{"decide", "1", "alpha#dos", "--verdict", "change", "--why", "w", "--text", "texto dos nuevo"}); code != 0 {
		t.Fatalf("decide alpha#dos: %d", code)
	}
	if err := f.canResume(1); err != nil {
		t.Fatal(err)
	}

	// ── retomar: main se movió entre tanto; lo pendiente se sella contra el main que se juzgó ──
	moved := y.commitMain(map[string]string{"a.go": "a v3\n"})
	y.asked = nil
	r, _ = f.runs.load(1)
	r = f.resume(r)
	if r.Scope == nil || r.Pending != nil || r.step("final").State != stQueued || r.step("code").State != stDone {
		t.Fatalf("retomar una a medias cierra lo pendiente desde «Juntar»: scope %v · pending %v", r.Scope, r.Pending)
	}
	f.execute(ctx, r)
	if r.State != stPartial || strings.Join(r.Pending.Sections, ",") != "gamma#cinco" {
		t.Fatalf("queda a medias con gamma#cinco: %s · %v · %s", r.State, r.Pending, r.Result)
	}
	if got := y.sources("alpha"); got["a.go"] != y.main || got["a.go"] == moved {
		t.Fatalf("alpha a.go se sella contra el main juzgado, no contra el que llegó después: %v", got)
	}
	if !strings.Contains(y.rules("alpha"), "texto dos nuevo") || strings.Join(y.asked, ",") != "alpha#dos" {
		t.Fatalf("la segunda pasada reescribe y verifica sólo alpha#dos: %v\n%s", y.asked, y.rules("alpha"))
	}
	if got := y.sources("gamma"); got["c.go"] != y.base {
		t.Fatal("gamma sigue sin sellar")
	}

	// ── la última: gamma#cinco «sigue», y la corrida pasa ──
	if code := runCLI(y.root, []string{"decide", "1", "gamma#cinco", "--verdict", "keep", "--why", "w"}); code != 0 {
		t.Fatalf("decide gamma#cinco: %d", code)
	}
	r = f.resume(r)
	f.execute(ctx, r)
	if r.State != stPassed || r.Pending != nil {
		t.Fatalf("cerró todo: %s · %s", r.State, r.Result)
	}
	if got := y.sources("gamma"); got["c.go"] != y.main {
		t.Fatalf("gamma c.go sellado al cerrar: %v", got)
	}
	if len(r.Commits) != 3 {
		t.Fatalf("un commit por pasada: %v", r.Commits)
	}
	// Cerró contra el main juzgado; que main se haya movido después es un cambio nuevo: no tapa la corrida siguiente.
	if r.blocks(fingerprint([]Change{{Topic: "alpha", Repo: "toy", Path: "a.go", State: "changed"}})) {
		t.Fatal("una que cerró lo pendiente no tapa una corrida nueva")
	}
}

// Si nada de lo decidido se puede aplicar sin lo indeciso, frena como antes: no hay nada que ganar.
func TestAllUndecidedStillStops(t *testing.T) {
	y, f, r := newToy(t)
	var all []map[string]any
	for _, id := range []string{"alpha#uno", "alpha#dos", "beta#tres", "gamma#cuatro", "gamma#cinco"} {
		all = append(all, map[string]any{"id": id, "veredicto": "sin_decidir", "por_que": "no se sabe"})
	}
	raw, _ := json.Marshal(all)
	y.write(filepath.Join(r.driftDir(), "codigo", "resultado-1.json"), string(raw))
	f.execute(context.Background(), r)
	if r.State != stStopped || r.step("final").State != stStopped || r.Pending != nil {
		t.Fatalf("todo indeciso frena en «Juntar»: %s · %s", r.State, r.Result)
	}
	if got := y.sources("beta"); got["a.go"] != y.base {
		t.Fatal("no se selló nada")
	}
}
