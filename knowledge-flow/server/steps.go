package main

// LOS PASOS. Los de comando son los de `tools/knowledge-drift/drift.py` (paquete, codigo, final, aplicar), con la
// corrida en su carpeta; los de modelo los hace el modelo de segundo plano (model.go). Una corrida para en el primer paso
// que frena o falla, y lo que ya aplicó y no pasó la comprobación se deshace.

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"

	"creditop/my-tools/connectors/claude"
)

// errStop: un freno a propósito (no es una falla): la corrida queda «frenada» y espera.
type errStop struct{ msg string }

func (e errStop) Error() string { return e.msg }

func stop(format string, a ...any) error { return errStop{fmt.Sprintf(format, a...)} }

// sh corre un comando en la raíz de my-tools y devuelve su salida (con stderr si falla).
func (f *flow) sh(ctx context.Context, name string, args ...string) (string, error) {
	cmd := exec.CommandContext(ctx, name, args...)
	cmd.Dir = f.root
	var out, errb bytes.Buffer
	cmd.Stdout, cmd.Stderr = &out, &errb
	err := cmd.Run()
	if err != nil {
		tail := strings.TrimSpace(errb.String())
		if len(tail) > 600 {
			tail = "…" + tail[len(tail)-600:]
		}
		return out.String(), fmt.Errorf("%s %s: %v %s", name, strings.Join(args, " "), err, tail)
	}
	return out.String(), nil
}

func (f *flow) drift(ctx context.Context, r *Run, step string) (string, error) {
	return f.driftIn(ctx, r.driftDir(), step)
}

// driftIn: un paso de drift.py sobre una carpeta de corrida (la de drift, o la de aplicar con lo que sella esta pasada).
func (f *flow) driftIn(ctx context.Context, dir, step string) (string, error) {
	args := []string{"tools/knowledge-drift/drift.py", step, "--run", dir, "--groups", "4"}
	if step == "paquete" || step == "codigo" {
		/* Siempre explícito: sin ninguno de los dos, drift.py mira el modelo de Cockpit, que no es el de Knowledge. */
		if knowledgeModel == "aistudio" {
			args = append(args, "--big") // paquetes grandes: la ventana de AI Studio
		} else {
			args = append(args, "--no-big")
		}
	}
	if step == "paquete" {
		args = append(args, "--no-fetch") // la mirada que disparó la corrida ya trajo main
	}
	return f.sh(ctx, "python3", args...)
}

func (r *Run) driftDir() string { return filepath.Join(r.dir, "drift") }

// execute corre los pasos que faltan, de a uno. Los dos primeros ya los hizo la mirada que la disparó.
func (f *flow) execute(ctx context.Context, r *Run) {
	type fn func(context.Context, *Run, *Step) error
	steps := map[string]fn{
		"package": f.stepPackage, "triage": f.stepTriage, "code": f.stepCode, "second": f.stepSecond,
		"final": f.stepFinal, "verify": f.stepVerify, "apply": f.stepApply, "check": f.stepCheck,
	}
	for i := range r.Steps {
		st := &r.Steps[i]
		run := steps[st.ID]
		if run == nil || st.State != stQueued {
			continue
		}
		st.State, st.StartedAt = stRunning, now()
		f.runs.save(r)
		err := run(ctx, r, st)
		st.FinishedAt, st.Now = now(), ""
		var halt errStop
		switch {
		case err == nil:
			if st.State == stRunning {
				st.State = stDone
			}
		case errors.As(err, &halt):
			st.State, r.State, r.Result = stStopped, stStopped, "frenó en «"+st.Label+"»: "+halt.msg
		default:
			st.State, r.State, r.Result = stFailed, stFailed, "falló en «"+st.Label+"»: "+err.Error()
			r.ModelDown = st.Who == "modelo" && modelUnavailable(err)
		}
		f.runs.save(r)
		if err != nil {
			f.undoApply(r)
			break
		}
	}
	if r.State == stRunning {
		r.State = stPassed
		if r.Pending != nil {
			r.State = stPartial // aplicó lo decidido; lo pendiente espera una decisión
		}
	}
	r.FinishedAt = now()
	f.runs.save(r)
}

// modelUnavailable: el error es que el modelo no se pudo usar (sin sesión, la sesión venció, el puente no contesta),
// no que contestó algo malo. Ésos no cuentan como intento fallido.
func modelUnavailable(err error) bool {
	if errors.Is(err, claude.ErrSession) {
		return true
	}
	msg := strings.ToLower(err.Error())
	// el 502 del puente de Bedrock y las pausas de AI Studio (cupo diario, corte de Google, Chrome sin Jarvis) también
	// son «el modelo no contesta»: la corrida espera y se retoma desde el paso donde cayó, sin contar como intento.
	for _, s := range []string{"playground login", "sesión del playground", "connection refused", "no such host", "timeout", "deadline exceeded", "eof",
		"502", "no pudo completar la invocación", "cupo diario", "daily limit", "en pausa", "está cortando", "quota exceeded", "jarvis"} {
		if strings.Contains(msg, s) {
			return true
		}
	}
	return false
}

// ── 3 · paquete ──────────────────────────────────────────────────────────────────────────────────────────────────

func (f *flow) stepPackage(ctx context.Context, r *Run, st *Step) error {
	_ = os.MkdirAll(r.driftDir(), 0o755)
	out, err := f.drift(ctx, r, "paquete")
	if err != nil {
		return err
	}
	lines := strings.Split(strings.TrimSpace(out), "\n")
	st.Summary = strings.TrimPrefix(lines[len(lines)-1], "corrida "+r.driftDir()+": ")
	for _, l := range lines {
		if strings.Contains(l, "⚠") {
			st.Detail = append(st.Detail, strings.TrimSpace(l))
		}
	}
	return f.pinRefs(ctx, r)
}

// loadFiles: files.json de la corrida, decodificado (para decidir) y suelto (para reescribirlo sin perder campos).
func (r *Run) loadFiles() ([]filesEntry, []map[string]any, error) {
	raw, err := os.ReadFile(filepath.Join(r.driftDir(), "files.json"))
	if err != nil {
		return nil, nil, err
	}
	var typed []filesEntry
	var loose []map[string]any
	if err := json.Unmarshal(raw, &typed); err != nil {
		return nil, nil, err
	}
	if err := json.Unmarshal(raw, &loose); err != nil {
		return nil, nil, err
	}
	return typed, loose, nil
}

// pinRefs: el commit de main de cada repo de la corrida, el que se juzgó (Run.Refs). Aplicar sella ése.
func (f *flow) pinRefs(ctx context.Context, r *Run) error {
	files, _, err := r.loadFiles()
	if err != nil {
		return err
	}
	refs := map[string]string{}
	for _, e := range files {
		if _, ok := refs[e.Repo]; ok || e.Dir == "" {
			continue
		}
		sha, err := f.sh(ctx, "git", "-C", e.Dir, "rev-parse", "--verify", e.Ref+"^{commit}")
		if err != nil {
			return err
		}
		refs[e.Repo] = strings.TrimSpace(sha)
	}
	r.Refs = refs
	return nil
}

// ── 7 · juntar ───────────────────────────────────────────────────────────────────────────────────────────────────

// verdict: un veredicto final de una sección (final.json de drift.py).
type verdict struct {
	ID       string   `json:"id"`
	Verdict  string   `json:"veredicto"`
	Why      string   `json:"por_que"`
	Evidence []string `json:"evidencia"`
	NewText  string   `json:"texto_nuevo"`
	NewTitle string   `json:"titulo_nuevo"`
	Source   string   `json:"fuente"`
}

func (r *Run) finals() (map[string]verdict, error) {
	raw, err := os.ReadFile(filepath.Join(r.driftDir(), "final.json"))
	if err != nil {
		return nil, err
	}
	out := map[string]verdict{}
	return out, json.Unmarshal(raw, &out)
}

// stepFinal junta los veredictos. Lo que nadie decidió (sin_decidir, o un «cambia» sin texto) ya no frena la corrida
// entera (2026-12-12: 14 de 20 frenos eran por una o dos secciones; la #75 esperaba con 22 resueltas por UNA): se
// aplica y se sella lo decidido, y quedan afuera las secciones sin decidir y las fuentes que las alimentan
// (Run.Pending), sin sellar, hasta que alguien las decide y retoma. Frena sólo si no queda nada decidido que aplicar.
// Al cerrar lo pendiente (Run.Scope), mira sólo eso: lo demás ya se aplicó y se commiteó.
func (f *flow) stepFinal(ctx context.Context, r *Run, st *Step) error {
	if _, err := f.drift(ctx, r, "final"); err != nil {
		return err
	}
	fin, err := r.finals()
	if err != nil {
		return err
	}
	files, _, err := r.loadFiles()
	if err != nil {
		return err
	}
	if r.Refs == nil {
		// Una corrida armada antes de que se fijara el main juzgado (la #75): el de ahora.
		if err := f.pinRefs(ctx, r); err != nil {
			return err
		}
	}
	universe := map[string]bool{}
	if r.Scope != nil {
		universe = r.Scope.sectionSet()
	} else {
		for id := range fin {
			universe[id] = true
		}
	}
	undecided := map[string]bool{}
	var why []string
	keep, change := 0, 0
	for id := range universe {
		v, ok := fin[id]
		switch {
		case !ok:
			undecided[id], why = true, append(why, id+": no tiene veredicto")
		case v.Verdict != "sigue" && v.Verdict != "cambia" && v.Verdict != "nueva":
			undecided[id], why = true, append(why, id+": "+v.Why)
		case v.Verdict != "sigue" && strings.TrimSpace(v.NewText) == "":
			undecided[id], why = true, append(why, id+": dice que cambia pero no trae el texto nuevo")
		case v.Verdict == "sigue":
			keep++
		default:
			change++
		}
	}
	r.Pending = nil
	prefix := ""
	if r.Scope != nil {
		prefix = "cerrando lo pendiente: "
	}
	st.Summary = fmt.Sprintf("%s%d siguen ciertas · %d cambian · %d sin decidir", prefix, keep, change, len(undecided))
	if len(undecided) == 0 {
		return nil
	}
	sort.Strings(why)
	st.Detail = why
	// Las fuentes de esta pasada que alimentan una sección sin decidir: ésas no se sellan.
	var held []Change
	inScope := 0
	for _, e := range files {
		if r.Scope != nil && !r.Scope.sourceSet()[e.key()] {
			continue
		}
		inScope++
		for _, a := range e.Sections {
			if undecided[e.Topic+"#"+a] {
				held = append(held, Change{Topic: e.Topic, Repo: e.Repo, Path: e.Path, State: e.State})
				break
			}
		}
	}
	if keep+change == 0 || (change == 0 && inScope == len(held)) {
		// Nada decidido que aplicar ni fuente que sellar sin tocar lo indeciso: aplicar no haría nada.
		return stop("%d sección(es) sin decidir y nada decidido que aplicar sin ellas: aplicar sellaría fuentes que nadie verificó", len(undecided))
	}
	sort.Slice(held, func(i, j int) bool {
		return sourceKey(held[i].Topic, held[i].Repo, held[i].Path) < sourceKey(held[j].Topic, held[j].Repo, held[j].Path)
	})
	var ids []string
	for id := range undecided {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	r.Pending = &Pending{Sections: ids, Sources: held, Fingerprint: fingerprint(held)}
	st.Summary += fmt.Sprintf(" · se aplica lo decidido; %d fuente(s) quedan sin sellar hasta que se decidan", len(held))
	return nil
}

// applicable: las secciones que aplica esta pasada: las de su alcance (toda la corrida, o lo que dejó pendiente la
// anterior) menos las que siguen sin decidir.
func (r *Run) applicable(fin map[string]verdict) map[string]bool {
	scope, held := r.Scope.sectionSet(), r.Pending.sectionSet()
	out := map[string]bool{}
	for id := range fin {
		if (r.Scope == nil || scope[id]) && !held[id] {
			out[id] = true
		}
	}
	return out
}

// sealSet: las fuentes (sourceKey) que sella esta pasada: las de su alcance menos las que alimentan algo sin decidir.
func (r *Run) sealSet(files []filesEntry) map[string]bool {
	scope, held := r.Scope.sourceSet(), r.Pending.sourceSet()
	out := map[string]bool{}
	for _, e := range files {
		if k := e.key(); (r.Scope == nil || scope[k]) && !held[k] {
			out[k] = true
		}
	}
	return out
}

// ── 9 · aplicar ──────────────────────────────────────────────────────────────────────────────────────────────────

// topicPaths: los archivos de knowledge que la corrida puede tocar.
func (r *Run) topicPaths() []string {
	var out []string
	for _, t := range r.Topics {
		out = append(out, filepath.Join("knowledge", t, "rules.md"), filepath.Join("knowledge", t, "sources.json"))
	}
	return out
}

func (f *flow) stepApply(ctx context.Context, r *Run, st *Step) error {
	// Otra sesión puede tener a medias el mismo tema: aplicar encima mezclaría su trabajo con el de la corrida.
	dirty, err := f.sh(ctx, "git", append([]string{"status", "--porcelain", "--"}, r.topicPaths()...)...)
	if err != nil {
		return err
	}
	if strings.TrimSpace(dirty) != "" {
		st.Detail = strings.Split(strings.TrimSpace(dirty), "\n")
		return stop("hay cambios sin commitear en esos temas: no se tocan")
	}
	dir, err := r.writeApplyDir()
	if err != nil {
		return err
	}
	if _, err := f.driftIn(ctx, dir, "aplicar"); err != nil {
		return err
	}
	changed, _ := f.sh(ctx, "git", append([]string{"diff", "--stat", "--"}, r.topicPaths()...)...)
	lines := strings.Split(strings.TrimSpace(changed), "\n")
	if len(lines) > 0 {
		st.Summary = lines[len(lines)-1]
	}
	if r.Pending != nil {
		st.Summary += fmt.Sprintf(" · %d fuente(s) sin sellar: alimentan secciones sin decidir", len(r.Pending.Sources))
	}
	return nil
}

// writeApplyDir arma `drift/apply/` con lo que aplica esta pasada, para `drift.py aplicar` (que aplica todo lo que
// recibe): final.json con las secciones decididas de su alcance, files.json con las fuentes que sella (cada una contra
// el commit de main que se juzgó, Run.Refs) y reemplazos.json. drift.py recorre los temas de files.json: un tema con
// una sección reescrita cuyas fuentes quedan todas sin sellar entra con una fuente vacía, que no coincide con ninguna
// de su sources.json, para que se reescriba sin sellar nada.
func (r *Run) writeApplyDir() (string, error) {
	files, loose, err := r.loadFiles()
	if err != nil {
		return "", err
	}
	raw, err := os.ReadFile(filepath.Join(r.driftDir(), "final.json"))
	if err != nil {
		return "", err
	}
	var finRaw map[string]json.RawMessage
	if err := json.Unmarshal(raw, &finRaw); err != nil {
		return "", err
	}
	fin, err := r.finals()
	if err != nil {
		return "", err
	}
	app := r.applicable(fin)
	final := map[string]json.RawMessage{}
	for id := range app {
		final[id] = finRaw[id]
	}
	seal := r.sealSet(files)
	out := []map[string]any{}
	topics := map[string]bool{}
	for i, e := range files {
		if !seal[e.key()] {
			continue
		}
		if ref := r.Refs[e.Repo]; ref != "" {
			loose[i]["ref"] = ref
		}
		out = append(out, loose[i])
		topics[e.Topic] = true
	}
	var rewritten []string
	for id := range app {
		if v := fin[id].Verdict; v == "cambia" || v == "nueva" {
			rewritten = append(rewritten, id)
		}
	}
	sort.Strings(rewritten)
	for _, id := range rewritten {
		if t, _, _ := strings.Cut(id, "#"); !topics[t] {
			out = append(out, map[string]any{"topic": t, "repo": "", "path": "", "exists": false, "moved": nil, "dir": "",
				"note": "sólo para reescribir el tema: sus fuentes alimentan secciones sin decidir y no se sellan"})
			topics[t] = true
		}
	}
	dir := filepath.Join(r.driftDir(), "apply")
	_ = os.RemoveAll(dir)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	if err := writeJSONFile(filepath.Join(dir, "final.json"), final); err != nil {
		return "", err
	}
	if err := writeJSONFile(filepath.Join(dir, "files.json"), out); err != nil {
		return "", err
	}
	if sw := r.swaps(); len(sw) > 0 {
		if err := writeJSONFile(filepath.Join(dir, "reemplazos.json"), sw); err != nil {
			return "", err
		}
	}
	return dir, nil
}

// undoApply: si la corrida frenó o falló después de aplicar, deja los temas como estaban (aplicar sólo arranca con
// ellos limpios, así que lo que hay es de la corrida).
func (f *flow) undoApply(r *Run) {
	if r.step("apply").State != stDone {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	if _, err := f.sh(ctx, "git", append([]string{"checkout", "--"}, r.topicPaths()...)...); err == nil {
		r.Result += " · se deshizo lo aplicado"
	}
}

// ── 10 · comprobar y commitear ───────────────────────────────────────────────────────────────────────────────────

func (f *flow) stepCheck(ctx context.Context, r *Run, st *Step) error {
	out, err := f.checkLibrary(ctx)
	var states []Change
	_ = json.Unmarshal([]byte(out), &states)
	files, _, _ := r.loadFiles()
	// Lo que selló esta pasada, también con la ruta nueva de un archivo movido o reemplazado.
	sealed := map[string]bool{}
	seal, swaps := r.sealSet(files), r.swaps()
	for _, e := range files {
		if !seal[e.key()] {
			continue
		}
		sealed[e.key()] = true
		if e.Moved != nil && e.Moved.To != "" {
			sealed[sourceKey(e.Topic, e.Repo, e.Moved.To)] = true
		}
		if to := swaps[e.Path]; to != "" {
			sealed[sourceKey(e.Topic, e.Repo, to)] = true
		}
	}
	held := r.Pending.sourceSet()
	var still []string
	for _, c := range states {
		if c.State == "unchanged" || !contains(r.Topics, c.Topic) {
			continue
		}
		k := sourceKey(c.Topic, c.Repo, c.Path)
		switch {
		case held[k]:
			continue // alimenta una sección sin decidir: queda vieja a propósito
		case r.Scope != nil && !sealed[k]:
			continue // al cerrar lo pendiente sólo cuenta lo que sella esta pasada: lo demás ya se commiteó antes
		case sealed[k] && f.sealedAt(c, r.Refs[c.Repo]):
			continue // sellada contra el main que se juzgó; si main se movió después, es un cambio nuevo para otra corrida
		}
		still = append(still, c.Topic+" · "+c.Repo+"/"+c.Path+" · "+c.State)
	}
	if len(still) > 0 {
		st.Detail = still
		return stop("después de aplicar, %d fuente(s) de la corrida siguen viejas", len(still))
	}
	_ = err // check sale 1 si QUEDA algo viejo en otro tema (de la cola): no es de esta corrida
	if err := f.testLibrary(ctx); err != nil {
		st.Detail = []string{err.Error()}
		return stop("make knowledge-test no pasa")
	}
	pending := ""
	if r.Pending != nil {
		pending = fmt.Sprintf("a medias: %d sección(es) sin decidir dejan %d fuente(s) sin sellar (bin/knowledge run %d) · ",
			len(r.Pending.Sections), len(r.Pending.Sources), r.ID)
	}
	diff, _ := f.sh(ctx, "git", append([]string{"status", "--porcelain", "--"}, r.topicPaths()...)...)
	if strings.TrimSpace(diff) == "" {
		st.Summary = "knowledge-check y knowledge-test en verde · nada que commitear"
		r.Result = pending + "al día: nada cambió en la prosa"
		return nil
	}
	msg := fmt.Sprintf("knowledge: puesto al día contra main (corrida #%d de Knowledge)\n\n%s", r.ID, strings.Join(r.Topics, ", "))
	if r.Scope != nil {
		msg += "\n\nCierra lo que había quedado sin decidir: " + strings.Join(r.Scope.Sections, ", ")
	}
	if r.Pending != nil {
		msg += "\n\nQuedan sin decidir, con sus fuentes sin sellar: " + strings.Join(r.Pending.Sections, ", ")
	}
	args := append([]string{"commit", "-q", "-m", msg, "--"}, r.topicPaths()...)
	if _, err := f.sh(ctx, "git", args...); err != nil {
		return err
	}
	sha, _ := f.sh(ctx, "git", "rev-parse", "--short", "HEAD")
	r.Commit = strings.TrimSpace(sha)
	r.Commits = append(r.Commits, r.Commit)
	st.Summary = "knowledge-check y knowledge-test en verde · commit " + r.Commit
	fin, _ := r.finals()
	changed := 0
	for id := range r.applicable(fin) {
		if v := fin[id].Verdict; v == "cambia" || v == "nueva" {
			changed++
		}
	}
	if changed > 0 {
		r.Result = fmt.Sprintf("%s%d sección(es) reescritas y fuentes selladas · commit %s", pending, changed, r.Commit)
	} else {
		r.Result = pending + "todo «sigue cierta»: sólo se sellaron las fuentes · commit " + r.Commit
	}
	return nil
}

// sealedAt: si la fuente quedó sellada en su sources.json contra ese commit de main.
func (f *flow) sealedAt(c Change, ref string) bool {
	if ref == "" {
		return false
	}
	raw, err := os.ReadFile(filepath.Join(f.root, "knowledge", c.Topic, "sources.json"))
	if err != nil {
		return false
	}
	var src struct {
		Sources []struct {
			Repo   string `json:"repo"`
			Path   string `json:"path"`
			Commit string `json:"commit"`
		} `json:"sources"`
	}
	if json.Unmarshal(raw, &src) != nil {
		return false
	}
	for _, s := range src.Sources {
		if s.Repo == c.Repo && s.Path == c.Path {
			return s.Commit == ref
		}
	}
	return false
}

// checkLibrary: `knowledge check --json` (las pruebas lo cambian por uno de juguete).
func (f *flow) checkLibrary(ctx context.Context) (string, error) {
	if f.libraryCheck != nil {
		return f.libraryCheck(ctx)
	}
	return f.sh(ctx, "go", "run", "./cmd/knowledge", "check", "--json")
}

// testLibrary: `make knowledge-test` (las pruebas lo cambian por uno de juguete).
func (f *flow) testLibrary(ctx context.Context) error {
	if f.libraryTest != nil {
		return f.libraryTest(ctx)
	}
	_, err := f.sh(ctx, "make", "knowledge-test")
	return err
}

func contains(list []string, x string) bool {
	for _, y := range list {
		if y == x {
			return true
		}
	}
	return false
}

// files de un directorio de la corrida que empiezan con prefix, en orden.
func filesIn(dir, prefix string) []string {
	entries, _ := os.ReadDir(dir)
	var out []string
	for _, e := range entries {
		if strings.HasPrefix(e.Name(), prefix) {
			out = append(out, filepath.Join(dir, e.Name()))
		}
	}
	sort.Strings(out)
	return out
}

var reGitDiff = regexp.MustCompile("`git -C (\\S+) diff (\\S+) (\\S+) -- ([^`]+)`")
