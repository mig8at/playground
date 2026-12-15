package review

// UNA VALIDACIÓN, de punta a punta: la propuesta (el PR: su descripción, su diff y lo que pide su tarea) → dos
// revisores en frío en paralelo (goldfish) → el veredicto de cada hallazgo y lo que sólo se ve con contexto
// (elephant) → el informe. Todo queda en
// goldfish/.runs/<id>/ (fuera de git): run.json, el informe y la carpeta `package/`, que es EXACTAMENTE lo que vieron
// los goldfish. Si la rama es de una tarea, el informe se copia a sus artifacts y un bloque corto va a su pila.

import (
	"bytes"
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

//go:embed prompts/goldfish-intent.md
var promptIntent string

//go:embed prompts/goldfish-risk.md
var promptRisk string

//go:embed prompts/elephant-verdict.md
var promptVerdict string

// Run: una validación.
type Run struct {
	ID        string    `json:"id"`
	Repo      string    `json:"repo"`               // la carpeta de su clon
	Slug      string    `json:"slug"`               // owner/name
	Branch    string    `json:"branch"`             // la rama del PR
	Base      string    `json:"base"`               // contra qué se compara: origin/<base del PR>
	BaseLine  string    `json:"baseLine,omitempty"` // esa base como quedó al traerla: «origin/qa @ abc1234, commit del …» (base.go)
	HeadRef   string    `json:"headRef"`            // dónde quedó el PR en el clon: refs/goldfish/pr-<n>
	Local     bool      `json:"local"`              // una rama local, antes de su PR (el paso previo a publicar)
	CloneDir  string    `json:"cloneDir"`           // el clon, si no es el de ~/Desktop/CREDITOP/github
	Head      string    `json:"head"`               // el commit validado
	Task      *Task     `json:"task"`
	PR        *PR       `json:"pr"`
	Started   string    `json:"started"`
	Finished  string    `json:"finished"`
	Status    string    `json:"status"` // running · done · failed
	PID       int       `json:"pid"`    // el proceso que la corre (la consola o el servidor)
	Error     string    `json:"error,omitempty"`
	Stages    []Stage   `json:"stages"`
	Proposal  Proposal  `json:"proposal"`
	Findings  []Finding `json:"findings"`
	Impact    *Impact   `json:"impact,omitempty"` // el mapa de impacto (impact.go): sin modelo
	Since     *Since    `json:"since,omitempty"`  // si es una segunda vuelta, sobre qué validación (recheck.go)
	CostUSD   float64   `json:"costUsd"`
	Proving   bool      `json:"proving"`   // corre «Comprobar corriendo»
	ProveFrom string    `json:"proveFrom"` // en qué estaba el clon antes (rama o commit), para devolverlo
	Report    string    `json:"report"`    // el informe (Markdown)
	Artifact  string    `json:"artifact"`  // su copia en la tarea, si tiene
}

// Stage: un paso, con lo que costó.
type Stage struct {
	ID      string  `json:"id"`
	Label   string  `json:"label"`
	Status  string  `json:"status"` // pending · running · done · failed · skipped
	CostUSD float64 `json:"costUsd"`
	Millis  int     `json:"millis"`
	Note    string  `json:"note,omitempty"`
}

// Proposal: lo que se va a presentar como PR.
type Proposal struct {
	Source string   `json:"source"` // pr: la descripción del PR
	Title  string   `json:"title"`
	Body   string   `json:"body"`
	Claims []string `json:"claims"`
}

// Finding: un hallazgo, con su veredicto.
type Finding struct {
	N           int            `json:"n"`
	From        string         `json:"from"` // intent · risk (los goldfish) · context (el elephant)
	Title       string         `json:"title"`
	Detail      string         `json:"detail"`
	File        string         `json:"file"`
	Line        int            `json:"line"`
	Severity    string         `json:"severity"`              // high · medium · low
	Evidence    []Citation     `json:"evidence,omitempty"`    // las líneas copiadas que lo sostienen
	Check       *EvidenceCheck `json:"check,omitempty"`       // si esas líneas están donde dice (evidence.go)
	PrevVerdict string         `json:"prevVerdict,omitempty"` // de la vuelta anterior: el veredicto que tuvo (recheck.go)
	Verdict     string         `json:"verdict"`               // confirmed · plausible · dismissed · out-of-scope (vacío si el veredicto no llegó)
	Reason      string         `json:"reason"`
	Proof       *Proof         `json:"proof,omitempty"` // lo que dio correrlo (Comprobar corriendo)
}

// RunsDir: dónde quedan las validaciones.
func RunsDir(myTools string) string { return filepath.Join(myTools, "goldfish", ".runs") }

const (
	maxDiff = 400 << 10 // lo que pasa de acá del diff se corta (y se dice)
	maxFile = 300 << 10 // un archivo tocado más grande no se copia a files/
)

var stageLabels = []Stage{
	{ID: "package", Label: "Propuesta: el diff y lo que pide la tarea"},
	{ID: "impact", Label: "Impacto: qué toca y qué vigilar (sin modelo)"},
	{ID: "proposal", Label: "La descripción (la del PR, o la que se va a publicar)"},
	{ID: "intent", Label: "Goldfish: ¿la propuesta y el cambio dicen lo mismo?"},
	{ID: "risk", Label: "Goldfish: ¿qué puede salir mal?"},
	{ID: "verdict", Label: "Elephant: veredicto y lo que se ve con contexto"},
	{ID: "report", Label: "Informe"},
}

// NewRun: la validación de un PR, lista para correr (sin empezar).
func NewRun(p PR, clone string) *Run {
	now := time.Now()
	pr := p
	r := &Run{
		ID:   now.Format("20060102-150405") + "-" + safeName(filepath.Base(p.Slug)+"-"+strconv.Itoa(p.Number)),
		Repo: filepath.Base(clone), Slug: p.Slug, Branch: p.Head, Base: "origin/" + p.Base,
		HeadRef: fmt.Sprintf("refs/goldfish/pr-%d", p.Number), Task: p.Task, PR: &pr,
		Started: now.Format(time.RFC3339), Status: "running", PID: os.Getpid(),
	}
	for _, s := range stageLabels {
		s.Status = "pending"
		r.Stages = append(r.Stages, s)
	}
	return r
}

// NewLocalRun: la validación de una rama local ANTES de abrir su PR. La descripción la escribe quien trabaja en la rama
// (la sesión que la hizo: es el elephant); si no la hay, se usan sus commits.
func NewLocalRun(ctx context.Context, myTools, clone, branch, base, title, body string) (*Run, error) {
	url, _ := git(ctx, clone, "remote", "get-url", "origin")
	slug := slugOfURL(url)
	if slug == "" {
		slug = filepath.Base(clone)
	}
	if branch == "" {
		branch, _ = git(ctx, clone, "branch", "--show-current")
	}
	if branch == "" {
		return nil, errors.New("el clon no está en una rama: decí cuál con -branch")
	}
	if base == "" {
		base = "main"
	}
	now := time.Now()
	r := &Run{
		ID:   now.Format("20060102-150405") + "-" + safeName(filepath.Base(clone)+"-"+branch),
		Repo: filepath.Base(clone), Slug: slug, Branch: branch, Base: "origin/" + base, HeadRef: "refs/heads/" + branch,
		Local: true, CloneDir: clone, Task: LoadTasks(myTools).ForBranch(filepath.Base(clone), branch),
		Proposal: Proposal{Source: "local", Title: title, Body: body},
		Started:  now.Format(time.RFC3339), Status: "running", PID: os.Getpid(),
	}
	for _, s := range stageLabels {
		s.Status = "pending"
		r.Stages = append(r.Stages, s)
	}
	return r, nil
}

// cloneDir: el clon de la validación.
func (r *Run) cloneDir(ctx context.Context) string {
	if r.CloneDir != "" {
		return r.CloneDir
	}
	return CloneOf(ctx, r.Slug)
}

// label: cómo se nombra en los prompts y el informe.
func (r *Run) label() string {
	if r.Local || r.PR == nil {
		return fmt.Sprintf("la rama `%s` (local, todavía sin PR)", r.Branch)
	}
	return fmt.Sprintf("el PR #%d (rama `%s`, en el clon como `%s`)", r.PR.Number, r.Branch, r.HeadRef)
}

var reUnsafe = regexp.MustCompile(`[^a-zA-Z0-9._-]+`)

func safeName(s string) string { return strings.Trim(reUnsafe.ReplaceAllString(s, "-"), "-") }

// Recorder guarda la validación cada vez que cambia (la interfaz la lee de ahí).
type Recorder func(*Run)

// Execute corre la validación entera. Lo que falle deja la validación en «failed» con el porqué; lo hecho queda.
func Execute(ctx context.Context, myTools string, r *Run, save Recorder) {
	var mu sync.Mutex
	set := func(id string, f func(*Stage)) {
		mu.Lock()
		for i := range r.Stages {
			if r.Stages[i].ID == id {
				f(&r.Stages[i])
			}
		}
		r.CostUSD = 0
		for _, s := range r.Stages {
			r.CostUSD += s.CostUSD
		}
		mu.Unlock()
		save(r)
	}
	fail := func(id string, err error) {
		set(id, func(s *Stage) { s.Status, s.Note = "failed", err.Error() })
		r.Status, r.Error, r.Finished = "failed", err.Error(), time.Now().Format(time.RFC3339)
		save(r)
	}
	repoDir := r.cloneDir(ctx)
	if repoDir == "" {
		fail("package", fmt.Errorf("no hay un clon de %s en %s: sin él no se puede leer el código", r.Slug, ReposDir()))
		return
	}
	dir := filepath.Join(RunsDir(myTools), r.ID)
	pkg := filepath.Join(dir, "package")

	// 1 · la propuesta en una carpeta: lo que verán los goldfish
	set("package", func(s *Stage) { s.Status = "running" })
	head, note, err := buildPackage(ctx, repoDir, r, pkg)
	if err != nil {
		fail("package", err)
		return
	}
	r.Head = head
	set("package", func(s *Stage) { s.Status, s.Note = "done", note })

	// 1b · el mapa de impacto: fuera de la carpeta de los goldfish (siguen en frío); lo lee el elephant
	set("impact", func(s *Stage) { s.Status = "running" })
	started := time.Now()
	im := Assess(ctx, myTools, repoDir, r.Base, r.HeadRef)
	r.Impact = &im
	_ = os.WriteFile(filepath.Join(dir, "impact.md"), []byte(im.Markdown()), 0o644)
	set("impact", func(s *Stage) {
		s.Status, s.Millis = "done", int(time.Since(started).Milliseconds())
		s.Note = fmt.Sprintf("%s · %d trampas · %d secciones de knowledge", label(impactLabels, im.Level), len(im.Traps), len(im.Knowledge))
	})

	// 2 · la descripción: la del PR (si no trae, eso mismo es lo primero que va a ver un goldfish)
	set("proposal", func(s *Stage) { s.Status = "running" })
	p, err := prDescription(ctx, r, repoDir)
	if err != nil {
		fail("proposal", err)
		return
	}
	r.Proposal = p
	note = ""
	if strings.TrimSpace(p.Body) == "" {
		note = "el PR no trae descripción"
	}
	set("proposal", func(s *Stage) { s.Status, s.Note = "done", note })
	if err := os.WriteFile(filepath.Join(pkg, "proposal.md"), []byte("# "+r.Proposal.Title+"\n\n"+orEmpty(r.Proposal.Body)+"\n"), 0o644); err != nil {
		fail("proposal", err)
		return
	}

	// 3 · los dos goldfish, a la vez y en frío (desde la carpeta de la propuesta, sin nada más)
	type cold struct {
		id, prompt string
		out        []Finding
		err        error
	}
	colds := []*cold{{id: "intent", prompt: promptIntent}, {id: "risk", prompt: promptRisk}}
	var wg sync.WaitGroup
	for _, c := range colds {
		wg.Add(1)
		go func() {
			defer wg.Done()
			set(c.id, func(s *Stage) { s.Status = "running" })
			res, err := runAgent(ctx, agentSpec{
				dir: pkg, prompt: c.prompt, schema: schemaFindings,
				tools: goldfishTools, allowed: goldfishTools, cold: true,
				budgetUSD: 1.5, timeout: 12 * time.Minute,
			})
			var parsed struct {
				Findings []Finding `json:"findings"`
			}
			if err == nil {
				err = json.Unmarshal(res.Output, &parsed)
			}
			c.out, c.err = parsed.Findings, err
			set(c.id, func(s *Stage) {
				s.CostUSD, s.Millis = res.CostUSD, res.Millis
				if err != nil {
					s.Status, s.Note = "failed", err.Error()
				} else {
					s.Status, s.Note = "done", fmt.Sprintf("%d hallazgos", len(parsed.Findings))
				}
			})
		}()
	}
	wg.Wait()
	for _, c := range colds {
		for _, f := range c.out {
			f.From = c.id
			f.N = len(r.Findings) + 1
			r.Findings = append(r.Findings, f)
		}
	}
	if colds[0].err != nil && colds[1].err != nil {
		r.Status, r.Error, r.Finished = "failed", "los dos goldfish fallaron: "+colds[0].err.Error(), time.Now().Format(time.RFC3339)
		save(r)
		return
	}
	// 3a · en una segunda vuelta, lo que la anterior dejó abierto vuelve a juicio
	for _, f := range carryOver(myTools, r) {
		f.N = len(r.Findings) + 1
		r.Findings = append(r.Findings, f)
	}
	// 3b · las citas de cada hallazgo, contra el código y sin modelo: el elephant recibe cuáles no se sostienen
	cites := newCiter(ctx, myTools, repoDir, r.HeadRef, r.Base, pkg)
	if r.Since != nil {
		cites.diffRange = r.Since.Head + ".." + r.HeadRef
	}
	if r.Task != nil {
		if rel, err := filepath.Rel(myTools, r.Task.Path); err == nil {
			cites.extra = append(cites.extra, filepath.ToSlash(rel))
		}
	}
	if bad := cites.CheckEvidence(r.Findings); bad > 0 {
		set("risk", func(s *Stage) { s.Note += fmt.Sprintf(" · %d con una cita que no está en el código", bad) })
	}
	save(r)

	// 4 · el elephant otra vez: veredicto de cada hallazgo contra el código, y lo que sólo se ve con el contexto
	set("verdict", func(s *Stage) { s.Status = "running" })
	raw, _ := json.MarshalIndent(r.Findings, "", "  ")
	_ = os.WriteFile(filepath.Join(pkg, "findings.json"), raw, 0o644)
	res, err := runAgent(ctx, agentSpec{
		dir: myTools, prompt: fill(promptVerdict, r, repoDir, pkg), schema: schemaVerdict,
		tools: elephantTools, allowed: elephantAllowed, denied: elephantDenied,
		addDirs: []string{repoDir, dir}, budgetUSD: 4, timeout: 25 * time.Minute,
	})
	set("verdict", func(s *Stage) { s.CostUSD, s.Millis = res.CostUSD, res.Millis })
	if err != nil {
		// sin veredicto los hallazgos igual sirven: quedan sin juzgar, y se dice
		set("verdict", func(s *Stage) { s.Status, s.Note = "failed", err.Error() })
	} else {
		var v struct {
			Verdicts []struct {
				N       int    `json:"n"`
				Verdict string `json:"verdict"`
				Reason  string `json:"reason"`
			} `json:"verdicts"`
			Extra []Finding `json:"extra"`
		}
		if err := json.Unmarshal(res.Output, &v); err != nil {
			set("verdict", func(s *Stage) { s.Status, s.Note = "failed", "el veredicto no se pudo leer: "+err.Error() })
		} else {
			for _, x := range v.Verdicts {
				if x.N >= 1 && x.N <= len(r.Findings) {
					r.Findings[x.N-1].Verdict, r.Findings[x.N-1].Reason = x.Verdict, x.Reason
				}
			}
			for _, f := range v.Extra {
				f.From = "context"
				f.N = len(r.Findings) + 1
				r.Findings = append(r.Findings, f)
			}
			extra := r.Findings[len(r.Findings)-len(v.Extra):]
			cites.CheckEvidence(extra)
			misses := cites.CheckReasons(r.Findings)
			set("verdict", func(s *Stage) {
				s.Status, s.Note = "done", fmt.Sprintf("%d veredictos · %d hallazgos con contexto", len(v.Verdicts), len(v.Extra))
				if misses > 0 {
					s.Note += fmt.Sprintf(" · %d veredictos citan archivo:línea que no existen", misses)
				}
			})
		}
	}

	// 5 · el informe, y su copia en la tarea
	set("report", func(s *Stage) { s.Status = "running" })
	r.Finished = time.Now().Format(time.RFC3339)
	r.Status = "done"
	report := Report(r)
	r.Report = filepath.Join(dir, "report.md")
	_ = os.WriteFile(r.Report, []byte(report), 0o644)
	note = ""
	if r.Task != nil {
		art, err := attachToTask(ctx, myTools, r, report)
		r.Artifact = art
		if err != nil {
			note = "no se pudo dejar en la tarea: " + err.Error()
		} else {
			note = "copiado a la tarea " + r.Task.Slug
		}
	}
	set("report", func(s *Stage) { s.Status, s.Note = "done", note })
}

// Las herramientas: el elephant lee (y git sólo para leer), y puede pedirle a main-verifier; el goldfish sólo lee
// su carpeta.
var (
	elephantTools   = []string{"Read", "Grep", "Glob", "Bash", "Agent"}
	elephantAllowed = []string{"Read", "Grep", "Glob", "Agent", "Bash(git show:*)", "Bash(git log:*)", "Bash(git diff:*)",
		"Bash(git grep:*)", "Bash(git ls-tree:*)", "Bash(git rev-parse:*)", "Bash(git branch:*)", "Bash(git merge-base:*)",
		"Bash(git -C:*)"}
	elephantDenied = []string{"Edit", "Write", "NotebookEdit", "Bash(git push:*)", "Bash(git commit:*)", "Bash(git checkout:*)",
		"Bash(git reset:*)", "Bash(git rebase:*)", "Bash(git merge:*)", "Bash(git stash:*)", "Bash(git branch -D:*)",
		"Bash(git -C * push:*)", "Bash(git -C * commit:*)", "Bash(git -C * checkout:*)", "Bash(git -C * reset:*)"}
	goldfishTools = []string{"Read", "Grep", "Glob"}
)

// fill: las marcas de un prompt.
func fill(tpl string, r *Run, repoDir, pkg string) string {
	task := "La rama no está declarada en ninguna tarea del tablero."
	if r.Task != nil {
		task = fmt.Sprintf("Es de la tarea `%s` (#%s, «%s»): `%s`. Leela entera; sus temas de `knowledge:` también.",
			r.Task.Slug, r.Task.ID, r.Task.Title, r.Task.Path)
	}
	impact := filepath.Join(filepath.Dir(pkg), "impact.md")
	return strings.NewReplacer("{{BRANCH}}", r.label(), "{{IMPACT}}", impact,
		"{{HEAD_REF}}", r.HeadRef, "{{REPO}}", r.Slug, "{{REPO_DIR}}", repoDir, "{{BASE}}", r.Base,
		"{{PACKAGE}}", pkg, "{{TASK_LINE}}", task, "{{RECHECK_LINE}}", recheckLine(r, repoDir)).Replace(tpl)
}

// buildPackage arma la carpeta de la propuesta. Devuelve el commit de la rama y una nota.
func buildPackage(ctx context.Context, repoDir string, r *Run, pkg string) (string, string, error) {
	if err := os.MkdirAll(filepath.Join(pkg, "files"), 0o755); err != nil {
		return "", "", err
	}
	// el PR y su base, al clon: sólo refs (refs/goldfish/pr-N y origin/<base>), sin tocar el árbol de trabajo
	base := strings.TrimPrefix(r.Base, "origin/")
	refs := []string{fmt.Sprintf("+refs/heads/%s:refs/remotes/origin/%s", base, base)}
	if !r.Local && r.PR != nil {
		refs = append(refs, fmt.Sprintf("+refs/pull/%d/head:%s", r.PR.Number, r.HeadRef))
	}
	if _, err := git(ctx, repoDir, append([]string{"fetch", "--no-tags", "--quiet", "origin"}, refs...)...); err != nil {
		return "", "", err
	}
	head, err := git(ctx, repoDir, "rev-parse", r.HeadRef)
	if err != nil {
		return "", "", err
	}
	r.BaseLine = BaseLine(ctx, repoDir, r.Base)
	rng, logRng := r.Base+"..."+r.HeadRef, r.Base+".."+r.HeadRef
	since, sinceNote, err := sinceRange(ctx, repoDir, r, head)
	if err != nil {
		return "", "", err
	}
	if since != "" {
		rng, logRng = since, since
		_ = os.WriteFile(filepath.Join(pkg, "recheck.md"), []byte(fmt.Sprintf("# Segunda vuelta\n\nEsta rama ya se revisó. "+
			"`diff.patch` y `commits.txt` traen SÓLO lo que cambió después (%d commits); `files/` tiene los archivos que "+
			"esos commits tocan, como quedan. Revisá eso: lo de antes ya se revisó.\n", r.Since.Commits)), 0o644)
	}
	diff, err := git(ctx, repoDir, "diff", "--no-color", rng)
	if err != nil {
		return "", "", err
	}
	cut := ""
	if len(diff) > maxDiff {
		diff = diff[:maxDiff] + "\n\n[… el diff sigue: se cortó en 400 KB; los archivos completos están en files/]\n"
		cut = " (diff cortado en 400 KB)"
	}
	commits, _ := git(ctx, repoDir, "log", "--no-color", "--format=%h %ad %s%n%b", "--date=short", logRng)
	names, err := git(ctx, repoDir, "diff", "--name-only", "--diff-filter=d", rng)
	if err != nil {
		return "", "", err
	}
	if err := os.WriteFile(filepath.Join(pkg, "diff.patch"), []byte(diff+"\n"), 0o644); err != nil {
		return "", "", err
	}
	_ = os.WriteFile(filepath.Join(pkg, "commits.txt"), []byte(commits+"\n"), 0o644)
	if intent := TaskIntent(r.Task); intent != "" {
		_ = os.WriteFile(filepath.Join(pkg, "intent.md"), []byte(intent+"\n"), 0o644)
	}
	copied, skipped := 0, 0
	for _, name := range strings.Split(names, "\n") {
		if name == "" {
			continue
		}
		raw, err := exec.CommandContext(ctx, "git", "-C", repoDir, "show", r.HeadRef+":"+name).Output()
		if err != nil || len(raw) > maxFile || bytes.IndexByte(raw, 0) >= 0 {
			skipped++
			continue
		}
		dst := filepath.Join(pkg, "files", filepath.FromSlash(name))
		if !strings.HasPrefix(dst, filepath.Join(pkg, "files")+string(os.PathSeparator)) {
			skipped++
			continue
		}
		_ = os.MkdirAll(filepath.Dir(dst), 0o755)
		if os.WriteFile(dst, raw, 0o644) == nil {
			copied++
		}
	}
	note := fmt.Sprintf("%d archivos%s", copied, cut)
	if sinceNote != "" {
		note += " · " + sinceNote
	}
	if skipped > 0 {
		note += fmt.Sprintf(" · %d sin copiar (binarios o muy grandes)", skipped)
	}
	return head, note, nil
}

// prDescription: el título y la descripción del PR, como están en GitHub ahora. Antes del PR (una rama local), la que
// se pasó; si no se pasó ninguna, los commits de la rama (y eso mismo se lo dice a los revisores).
func prDescription(ctx context.Context, r *Run, repoDir string) (Proposal, error) {
	if r.Local || r.PR == nil {
		p := r.Proposal
		if strings.TrimSpace(p.Body) == "" {
			log, _ := git(ctx, repoDir, "log", "--no-color", "--format=- %s", r.Base+".."+r.HeadRef)
			p.Body = "(todavía no hay descripción del PR: éstos son los commits de la rama)\n\n" + log
		}
		if strings.TrimSpace(p.Title) == "" {
			p.Title = r.Branch
		}
		p.Source = "local"
		return p, nil
	}
	out, err := gh(ctx, "pr", "view", strconv.Itoa(r.PR.Number), "-R", r.Slug, "--json", "title,body")
	if err != nil {
		return Proposal{}, err
	}
	var p Proposal
	if err := json.Unmarshal(out, &p); err != nil {
		return Proposal{}, err
	}
	p.Source = "pr"
	return p, nil
}

func orEmpty(s string) string {
	if strings.TrimSpace(s) == "" {
		return "(el PR no trae descripción)"
	}
	return s
}

// Report: el informe de una validación, en Markdown.
func Report(r *Run) string {
	var b strings.Builder
	if r.PR != nil && !r.Local {
		fmt.Fprintf(&b, "# Goldfish · %s #%d · %s\n\n", r.Slug, r.PR.Number, r.PR.Title)
		fmt.Fprintf(&b, "- PR: %s (de %s, rama `%s`)\n", r.PR.URL, r.PR.Author, r.Branch)
	} else {
		fmt.Fprintf(&b, "# Goldfish · %s · %s (antes del PR)\n\n", r.Repo, r.Branch)
	}
	against := "`" + r.Base + "`"
	if r.BaseLine != "" {
		against = r.BaseLine
	}
	fmt.Fprintf(&b, "- Commit validado: `%s` contra %s\n", short(r.Head), against)
	if r.Since != nil {
		fmt.Fprintf(&b, "- Segunda vuelta sobre `%s`: los goldfish vieron sólo los %d commits nuevos desde `%s`; %d hallazgos de aquella volvieron a juicio\n",
			r.Since.RunID, r.Since.Commits, short(r.Since.Head), r.Since.Carried)
	}
	fmt.Fprintf(&b, "- Corrida: %s → %s · costo equivalente: US$%.2f\n\n", r.Started, r.Finished, r.CostUSD)
	counts := map[string]int{}
	for _, f := range r.Findings {
		counts[f.Verdict]++
	}
	fmt.Fprintf(&b, "**%d hallazgos**: %d confirmados · %d plausibles · %d descartados · %d sin veredicto\n\n",
		len(r.Findings), counts["confirmed"], counts["plausible"], counts["dismissed"], counts[""])
	if line := citeCounts(r); line != "" {
		fmt.Fprintf(&b, "Citas comprobadas sin modelo: %s\n\n", line)
	}
	if r.Impact != nil {
		b.WriteString(r.Impact.Markdown())
		b.WriteString("\n---\n\n")
	}
	order := map[string]int{"confirmed": 0, "plausible": 1, "": 2, "out-of-scope": 3, "dismissed": 4}
	sev := map[string]int{"high": 0, "medium": 1, "low": 2}
	fs := append([]Finding(nil), r.Findings...)
	sort.SliceStable(fs, func(i, j int) bool {
		if order[fs[i].Verdict] != order[fs[j].Verdict] {
			return order[fs[i].Verdict] < order[fs[j].Verdict]
		}
		return sev[fs[i].Severity] < sev[fs[j].Severity]
	})
	from := map[string]string{"intent": "goldfish · propuesta vs cambio", "risk": "goldfish · riesgos", "context": "elephant · contexto", "previous": "de la vuelta anterior"}
	for _, f := range fs {
		verdict := verdictLabels[f.Verdict]
		if verdict == "" {
			verdict = "sin veredicto"
		}
		fmt.Fprintf(&b, "## %s · %s — %s\n\n", strings.ToUpper(verdict), label(severityLabels, f.Severity), f.Title)
		if f.File != "" {
			loc := f.File
			if f.Line > 0 {
				loc = fmt.Sprintf("%s:%d", f.File, f.Line)
			}
			fmt.Fprintf(&b, "`%s` · ", loc)
		}
		fmt.Fprintf(&b, "%s\n\n%s\n\n", from[f.From], strings.TrimSpace(f.Detail))
		for _, ct := range f.Evidence {
			fmt.Fprintf(&b, "- `%s:%d`%s: `%s`\n", cleanPath(ct.File), ct.Line, map[bool]string{true: " (borrada)"}[ct.Removed], normal(ct.Quote))
		}
		if len(f.Evidence) > 0 {
			b.WriteString("\n")
		}
		if c := f.Check; c != nil && (c.Status == "unanchored" || len(c.Notes) > 0) {
			lead := "Citas"
			if c.Status == "unanchored" {
				lead = "⚠ La cita no está en el código"
			}
			fmt.Fprintf(&b, "%s: %s\n\n", lead, strings.Join(c.Notes, " · "))
		}
		if f.Reason != "" {
			fmt.Fprintf(&b, "> Veredicto: %s\n\n", strings.TrimSpace(f.Reason))
		}
		if c := f.Check; c != nil && len(c.ReasonMisses) > 0 {
			fmt.Fprintf(&b, "⚠ El veredicto cita lo que no existe: %s\n\n", strings.Join(c.ReasonMisses, " · "))
		}
		if f.Proof != nil {
			fmt.Fprintf(&b, "**Corriendo: %s.** %s\n\n", label(proofLabels, f.Proof.Status), strings.TrimSpace(f.Proof.Result))
			if f.Proof.Command != "" {
				fmt.Fprintf(&b, "```\n%s\n```\n\n", strings.TrimSpace(f.Proof.Command))
			}
		}
	}
	fmt.Fprintf(&b, "---\n\n## La descripción que se revisó\n\n### %s\n\n%s\n", r.Proposal.Title, orEmpty(r.Proposal.Body))
	return b.String()
}

func short(sha string) string {
	if len(sha) > 10 {
		return sha[:10]
	}
	return sha
}

// attachToTask copia el informe a los artifacts de la tarea y deja un bloque corto en su pila.
func attachToTask(ctx context.Context, myTools string, r *Run, report string) (string, error) {
	taskDir := filepath.Dir(r.Task.Path)
	art := filepath.Join(taskDir, "artifacts", fmt.Sprintf("goldfish-%s.md", r.ID))
	if err := os.MkdirAll(filepath.Dir(art), 0o755); err != nil {
		return "", err
	}
	if err := os.WriteFile(art, []byte(report), 0o644); err != nil {
		return "", err
	}
	counts := map[string]int{}
	for _, f := range r.Findings {
		counts[f.Verdict]++
	}
	var top []string
	for _, f := range r.Findings {
		if f.Verdict == "confirmed" && len(top) < 5 {
			top = append(top, "- "+f.Title)
		}
	}
	// sin la ruta del informe: la pila sólo acepta rutas citadas con su repo; está en los artifacts de la tarea
	what := fmt.Sprintf("PR #%d de %s", prNumber(r), filepath.Base(r.Slug))
	if r.Local || r.PR == nil {
		what = "antes del PR, " + filepath.Base(r.Slug)
	}
	block := fmt.Sprintf("# Goldfish: %s (%s)\n\nRevisión en frío en `%s` contra `%s`: %d hallazgos, %d confirmados, %d plausibles, %d descartados. El informe completo quedó en los artifacts de la tarea.\n",
		what, r.Branch, short(r.Head), r.Base, len(r.Findings), counts["confirmed"], counts["plausible"], counts["dismissed"])
	if len(top) > 0 {
		block += "\nConfirmados:\n\n" + strings.Join(top, "\n") + "\n"
	}
	cmd := exec.CommandContext(ctx, "make", "-s", "task-block", "N="+r.Task.Slug, "FILE=-")
	cmd.Dir = myTools
	cmd.Stdin = strings.NewReader(block)
	if out, err := cmd.CombinedOutput(); err != nil {
		return art, fmt.Errorf("el informe quedó en artifacts, pero el bloque no: %s", tail(string(out), 200))
	}
	return art, nil
}

// Alive: ¿sigue vivo el proceso que la corre? (una validación «corriendo» de un proceso muerto quedó cortada)
func (r *Run) Alive() bool {
	if r.PID <= 0 {
		return false
	}
	return syscall.Kill(r.PID, 0) == nil
}

func prNumber(r *Run) int {
	if r.PR == nil {
		return 0
	}
	return r.PR.Number
}

// Summary: lo que la sesión que trabaja en la rama necesita para decidir, corto: qué atender (dentro del alcance),
// qué mirar, lo que corriendo se comprobó o se refutó, y lo demás en una línea.
func Summary(r *Run) string {
	var b strings.Builder
	what := fmt.Sprintf("%s · %s → %s (antes del PR)", r.Repo, r.Branch, r.Base)
	if r.PR != nil && !r.Local {
		what = fmt.Sprintf("%s #%d · %s", r.Slug, r.PR.Number, r.PR.Title)
	}
	fmt.Fprintf(&b, "Goldfish · %s\n", what)
	if r.BaseLine != "" {
		fmt.Fprintf(&b, "Base: %s\n", r.BaseLine)
	}
	if r.Since != nil {
		fmt.Fprintf(&b, "Segunda vuelta: %d commits nuevos desde %s · %d hallazgos de aquella volvieron a juicio\n",
			r.Since.Commits, r.Since.RunID, r.Since.Carried)
	}
	if r.Status != "done" {
		fmt.Fprintf(&b, "✗ no terminó: %s\n", r.Error)
		return b.String()
	}
	group := func(title string, keep func(Finding) bool) {
		var fs []Finding
		for _, f := range r.Findings {
			if keep(f) {
				fs = append(fs, f)
			}
		}
		if len(fs) == 0 {
			return
		}
		sev := map[string]int{"high": 0, "medium": 1, "low": 2}
		sort.SliceStable(fs, func(i, j int) bool { return sev[fs[i].Severity] < sev[fs[j].Severity] })
		fmt.Fprintf(&b, "\n%s (%d)\n", title, len(fs))
		for _, f := range fs {
			loc := f.File
			if f.Line > 0 {
				loc = fmt.Sprintf("%s:%d", f.File, f.Line)
			}
			fmt.Fprintf(&b, "  [%s] %s", label(severityLabels, f.Severity), f.Title)
			if loc != "" {
				fmt.Fprintf(&b, " — %s", loc)
			}
			b.WriteString("\n")
			if why := firstSentence(f.Reason); why != "" {
				fmt.Fprintf(&b, "      %s\n", why)
			}
			if f.Check != nil && f.Check.Status == "unanchored" {
				fmt.Fprintf(&b, "      ⚠ la cita del revisor no está en el código: %s\n", firstSentence(strings.Join(f.Check.Notes, " · ")))
			}
			if f.Check != nil && len(f.Check.ReasonMisses) > 0 {
				fmt.Fprintf(&b, "      ⚠ el veredicto cita lo que no existe: %s\n", strings.Join(f.Check.ReasonMisses, " · "))
			}
			if f.Proof != nil {
				fmt.Fprintf(&b, "      corriendo: %s — %s\n", label(proofLabels, f.Proof.Status), firstSentence(f.Proof.Result))
			}
		}
	}
	if r.Impact != nil {
		fmt.Fprintf(&b, "\nImpacto %s", label(impactLabels, r.Impact.Level))
		if len(r.Impact.Reasons) > 0 {
			fmt.Fprintf(&b, ": %s", strings.Join(r.Impact.Reasons, " · "))
		}
		b.WriteString("\n")
		for _, t := range r.Impact.Traps {
			fmt.Fprintf(&b, "  trampa %s · %s\n", t.ID, t.Title)
		}
		for _, a := range r.Impact.AfterMerge {
			fmt.Fprintf(&b, "  después: %s\n", a)
		}
	}
	group("Para atender antes de publicar", func(f Finding) bool { return f.Verdict == "confirmed" })
	group("Para mirar (dependen de algo que no se ve leyendo)", func(f Finding) bool { return f.Verdict == "plausible" })
	group("Sin veredicto", func(f Finding) bool { return f.Verdict == "" })
	if fs := resolvedEarlier(r); len(fs) > 0 {
		fmt.Fprintf(&b, "\nAtendidos desde la vuelta anterior (%d)\n", len(fs))
		for _, f := range fs {
			fmt.Fprintf(&b, "  ✓ %s — %s\n", f.Title, firstSentence(f.Reason))
		}
	}
	var out, gone []string
	for _, f := range r.Findings {
		if f.From == "previous" && f.Verdict == "dismissed" {
			continue // ya se contó arriba
		}
		switch f.Verdict {
		case "out-of-scope":
			out = append(out, f.Title)
		case "dismissed":
			gone = append(gone, f.Title)
		}
	}
	if len(out) > 0 {
		fmt.Fprintf(&b, "\nFuera de alcance, no es de este cambio (%d): %s\n", len(out), strings.Join(out, " · "))
	}
	if len(gone) > 0 {
		fmt.Fprintf(&b, "Descartados (%d)\n", len(gone))
	}
	if line := citeCounts(r); line != "" {
		fmt.Fprintf(&b, "Citas: %s\n", line)
	}
	if !hasVerdict(r, "confirmed") && !hasVerdict(r, "plausible") {
		b.WriteString("\n✓ Nada para atender: se puede publicar.\n")
	}
	fmt.Fprintf(&b, "\nCosto equivalente US$%.2f · informe: %s\n", r.CostUSD, r.Report)
	return b.String()
}

func hasVerdict(r *Run, v string) bool {
	for _, f := range r.Findings {
		if f.Verdict == v {
			return true
		}
	}
	return false
}

// firstSentence: la primera frase (o los primeros 220 caracteres), para el resumen.
func firstSentence(s string) string {
	s = strings.Join(strings.Fields(s), " ")
	if i := strings.Index(s, ". "); i > 0 && i < 220 {
		return s[:i+1]
	}
	if r := []rune(s); len(r) > 220 {
		return string(r[:220]) + "…"
	}
	return s
}

// citeCounts: cuántas citas se sostuvieron, en una línea («» si es una validación de antes de comprobarlas).
func citeCounts(r *Run) string {
	n := map[string]int{}
	reasons := 0
	for _, f := range r.Findings {
		if f.Check != nil {
			n[f.Check.Status]++
			if len(f.Check.ReasonMisses) > 0 {
				reasons++
			}
		}
	}
	if len(n) == 0 {
		return ""
	}
	line := fmt.Sprintf("%d hallazgos con la cita en su lugar · %d con una cita que no está · %d sin cita", n["anchored"], n["unanchored"], n["none"])
	if reasons > 0 {
		line += fmt.Sprintf(" · %d veredictos citan archivo:línea que no existen", reasons)
	}
	return line
}
