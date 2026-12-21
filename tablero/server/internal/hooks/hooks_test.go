package hooks

// No persiguen cobertura: cada una fija una conducta que ya falló, o que falló en la versión anterior.

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"creditop/my-tools/knowledge"
	"creditop/my-tools/lib/shell"
)

// toyRepo arma un HOME con `Desktop/CREDITOP/github/legacy-backend` y un test que arrastra el trait.
func toyRepo(t *testing.T) (home, lb string) {
	t.Helper()
	home = t.TempDir()
	lb = filepath.Join(home, "Desktop", "CREDITOP", "github", "legacy-backend")
	for rel, body := range map[string]string{
		"tests/Feature/Jobs/WipesTest.php": "<?php\nuses(RefreshDatabase::class);\n",
		"tests/Unit/CleanTest.php":         "<?php\n// use RefreshDatabase; en un comentario no cuenta\nclass CleanTest {}\n",
	} {
		os.MkdirAll(filepath.Dir(filepath.Join(lb, rel)), 0o755)
		os.WriteFile(filepath.Join(lb, rel), []byte(body), 0o644)
	}
	return home, lb
}

func TestTheGuard(t *testing.T) {
	home, lb := toyRepo(t)
	myTools := filepath.Join(home, "Desktop", "CREDITOP", "my-tools")
	worktree := filepath.Join(home, "legacy-backend-feature")
	os.MkdirAll(filepath.Join(worktree, "tests", "Feature", "Only"), 0o755)
	os.WriteFile(filepath.Join(worktree, "tests", "Feature", "Only", "OnlyTest.php"), []byte("<?php\nuse RefreshDatabase;\n"), 0o644)
	cases := []struct {
		name, cmd, cwd string
		blocks         bool
	}{
		{"la suite sin ruta", "cd " + lb + " && ./vendor/bin/sail artisan test", myTools, true},
		{"recrear la base", "php artisan migrate:fresh --seed", lb, true},
		{"make fresh", "make fresh", lb, true},
		{"make test en el repo", "make test", lb, true},
		{"make test en OTRO repo", "make test", myTools, false},
		{"una ruta limpia", "cd " + lb + " && sail artisan test tests/Unit", myTools, false},
		{"una carpeta con el trait", "cd " + lb + " && sail artisan test tests/Feature/Jobs", myTools, true},
		{"…a propósito", Override + " sail artisan test tests/Feature/Jobs", lb, false},
		// nombrar no es ejecutar: el cuerpo del heredoc y el mensaje del commit no cuentan
		{"el commit que dice make test", "git -C " + lb + " commit -m \"$(cat <<'EOF'\nmake test y migrate:fresh\nEOF\n)\"", myTools, false},
		// ⚠ los dos huecos de la versión de Python
		{"la raíz con ~", "cd ~/Desktop/CREDITOP/github/legacy-backend && sail artisan test tests/Feature/Jobs", myTools, true},
		{"la raíz relativa al cwd de la sesión", "cd legacy-backend && sail artisan test tests/Feature/Jobs", filepath.Dir(lb), true},
		{"un worktree no apaga la guarda", "phpunit tests/Unit; sail artisan db:wipe", worktree, true},
		{"la raíz es el worktree", "sail artisan test tests/Feature/Only", worktree, true},
	}
	for _, c := range cases {
		if got := len(Guard(c.cmd, c.cwd, home)) > 0; got != c.blocks {
			t.Errorf("%s: frena=%v, quería %v (%q)", c.name, got, c.blocks, c.cmd)
		}
	}
}

func TestAHookThatCannotReadItsInputLetsWorkGoOn(t *testing.T) {
	for _, name := range []string{"generated", "destructive-tests", "task-lint", "closeout", "no-existe"} {
		var stderr bytes.Buffer
		env := Env{Stdin: strings.NewReader("esto no es JSON"), Stdout: &bytes.Buffer{}, Stderr: &stderr, Today: func() string { return "2026-09-23" }}
		if code := Run(name, env); code == 2 {
			t.Errorf("%s: con una entrada rota bloqueó", name)
		}
	}
}

func TestSplitIsPosixShlex(t *testing.T) {
	cases := map[string][]string{
		`a "b c" 'd e'`:    {"a", "b c", "d e"},
		`x\ y "a\"b" '\n'`: {"x y", `a"b`, `\n`},
		`"\$" '' ""`:       {`\$`, "", ""},
		`a"b"c`:            {"abc"},
	}
	for in, want := range cases {
		got, err := shell.Split(in)
		if err != nil || strings.Join(got, "|") != strings.Join(want, "|") {
			t.Errorf("Split(%q) = %q %v, quería %q", in, got, err, want)
		}
	}
	for _, in := range []string{`"abierta`, `al final\`} {
		if _, err := shell.Split(in); err == nil {
			t.Errorf("Split(%q) tenía que fallar", in)
		}
	}
}

// Leer no es tocar, y nombrar junto a una escritura tampoco: la ruta tiene que estar pegada al verbo.
func TestWritingIsNotReadingNorNaming(t *testing.T) {
	const path = "tasks/kyc/task.md"
	cases := []struct {
		tool, input string
		wrote       bool
	}{
		{"Write", `{"file_path": "/x/tablero/tasks/kyc/task.md"}`, true},
		{"Read", `{"file_path": "/x/tablero/tasks/kyc/task.md"}`, false},
		{"Bash", `{"command": "head -60 tablero/tasks/kyc/task.md"}`, false},
		{"Bash", `{"command": "echo tablero/tasks/kyc/task.md > /tmp/lista"}`, false},
		{"Bash", `{"command": "echo x > tablero/tasks/kyc/task.md"}`, true},
		{"Bash", `{"command": "sed -i '' 's/a/b/' tablero/tasks/kyc/task.md"}`, true},
		{"Bash", `{"command": "git add tablero/tasks/kyc/task.md && git commit -m x"}`, true},
		{"Bash", `{"command": "python3 - <<'EOF'\np='tablero/tasks/kyc/task.md'\nopen(p,'w').write(s)\nEOF"}`, true},
	}
	for _, c := range cases {
		input, err := pyDumps([]byte(c.input))
		if err != nil {
			t.Fatal(err)
		}
		if got := wrote([]piece{{c.tool, input}}, path); got != c.wrote {
			t.Errorf("%s %s: escribió=%v, quería %v", c.tool, c.input, got, c.wrote)
		}
	}
}

// Los patrones se buscan sobre la entrada tal como la escribía `json.dumps` de Python.
func TestPyDumpsWritesLikePython(t *testing.T) {
	cases := map[string]string{
		`{"a":1,"b":[true,null,{}],"c":"ñ\n\u0001"}`: `{"a": 1, "b": [true, null, {}], "c": "ñ\n\u0001"}`,
		`[1.0, 1e20, 100000.0, 1.5e-7, 0.5]`:         `[1.0, 1e+20, 100000.0, 1.5e-07, 0.5]`,
	}
	for in, want := range cases {
		if got, err := pyDumps([]byte(in)); err != nil || got != want {
			t.Errorf("pyDumps(%s) = %s %v, quería %s", in, got, err, want)
		}
	}
}

func TestGeneratedFilesAreBlockedAndTheRestPass(t *testing.T) {
	saved := generatedFiles
	generatedFiles = []struct{ path, command string }{{"tool/index.json", "make tool-index"}}
	t.Cleanup(func() { generatedFiles = saved })
	for path, want := range map[string]int{"/x/tool/index.json": 2, "./tool//index.json": 2, "/x/tool/server/main.go": 0, "": 0} {
		env := Env{Stdin: strings.NewReader(`{"tool_input":{"file_path":"` + path + `"}}`), Stderr: &bytes.Buffer{}}
		if got := Generated(env); got != want {
			t.Errorf("Generated(%q) = %d, quería %d", path, got, want)
		}
	}
}

func TestALooseTaskInDataIsStopped(t *testing.T) {
	env := Env{Stdin: strings.NewReader(`{"tool_input":{"file_path":"/x/tablero/data/tarea-suelta.md"}}`), Stderr: &bytes.Buffer{}}
	if got := TaskLint(env); got != 2 {
		t.Errorf("una tarea suelta en data/ tenía que frenarse; dio %d", got)
	}
}

// El catálogo de conectores sale de `bin/pg help --json`: marca lo que escribe y, si pg no anda, no
// imprime nada —el catálogo de make sale igual—.
func TestTheConnectorCatalogComesFromPgAndMarksWrites(t *testing.T) {
	root := t.TempDir()
	if err := os.MkdirAll(filepath.Join(root, "bin"), 0o755); err != nil {
		t.Fatal(err)
	}
	if got := connectorCatalog(root); got != "" {
		t.Errorf("sin pg no tiene que haber catálogo; dio %q", got)
	}
	script := "#!/bin/sh\necho '[{\"name\":\"sql\",\"summary\":\"lee\"},{\"name\":\"jira create\",\"summary\":\"crea\",\"write\":true}]'\n"
	if err := os.WriteFile(filepath.Join(root, "bin", "pg"), []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	got := connectorCatalog(root)
	if !strings.Contains(got, "    sql · ⚠jira create") || strings.Contains(got, "⚠sql") {
		t.Errorf("catálogo:\n%s", got)
	}
}

// expandFamilies deshace foldFamilies: los nombres sueltos de un texto con familias.
func expandFamilies(text string) map[string]bool {
	names := map[string]bool{}
	for _, item := range strings.Split(strings.ReplaceAll(text, "\n", " · "), " · ") {
		item = strings.TrimSpace(item)
		family, rest, ok := strings.Cut(item, "{")
		if !ok {
			names[strings.TrimPrefix(item, "⚠")] = true
			continue
		}
		for _, member := range strings.Split(strings.TrimSuffix(rest, "}"), ",") {
			names[family+strings.TrimPrefix(member, "⚠")] = true
		}
	}
	return names
}

// alertsReserve es lo que se guarda para lo que cambia en cada arranque: accesos, Cockpit y lo sin commitear.
const alertsReserve = 2300

// El catálogo con descripciones pesaba 28 KB y Claude Code lo cortó a un preview de 2 KB: el modelo no
// veía ni canon ni el harness. Esta prueba mide lo FIJO de verdad —el Makefile, los conectores y los temas—: un
// target nuevo que lo empuje la hace fallar acá. Hasta el 2026-12-21 los conectores y los accesos eran un número a
// mano, y daba 9.000 mientras el arranque pesaba 13.000 y entraba cortado.
func TestTheRealCatalogFitsTheContextBudget(t *testing.T) {
	root, err := filepath.Abs(filepath.Join("..", "..", "..", ".."))
	if err != nil {
		t.Fatal(err)
	}
	makefile, err := os.ReadFile(filepath.Join(root, "Makefile"))
	if err != nil {
		t.Fatalf("no encuentro el Makefile de my-tools: %v", err)
	}
	_, out, _, err := run(root, 20*time.Second, "make")
	if err != nil {
		t.Fatalf("make: %v", err)
	}
	targets := makeTargets(string(makefile))
	if len(targets) < 50 {
		t.Fatalf("leí %d targets del Makefile: el patrón dejó de reconocerlos", len(targets))
	}
	catalog := compactCatalog(withoutColors(out), targets)
	shown := expandFamilies(catalog)
	for name := range targets {
		if !shown[name] {
			t.Errorf("el catálogo perdió %q", name)
		}
	}
	connectors := connectorCatalog(root)
	if connectors == "" {
		t.Fatal("bin/pg no dio su lista: sin ella no se sabe cuánto pesa el arranque")
	}
	library, err := knowledge.Open(filepath.Join(root, "knowledge"))
	if err != nil {
		t.Fatal(err)
	}
	topics := formatKnowledge(library)
	shown = expandFamilies(topics)
	for _, topic := range library.Topics {
		if !shown[topic.ID] {
			t.Errorf("el arranque perdió el tema %q", topic.ID)
		}
	}
	size := len(header) + len(root) + len(catalog) + len(connectors) + len(topics)
	t.Logf("lo fijo pesa %d B de %d", size, contextBudget-alertsReserve)
	if size > contextBudget-alertsReserve {
		t.Errorf("lo fijo del arranque pesa %d B, por encima de %d: con los avisos del día, alguna sección sale corta", size, contextBudget-alertsReserve)
	}
}

// Una familia de tres o más se junta donde estaba el primero, con el ⚠ en el suyo; dos, o el nombre pelado, quedan igual.
func TestFamiliesAreFolded(t *testing.T) {
	got := strings.Join(foldFamilies([]string{"tempo", "tempo-wall", "bo-local", "⚠tempo-pi", "ui-a", "tempo-wall-cert", "ui-b"}, "-"), " · ")
	if want := "tempo · tempo-{wall,⚠pi,wall-cert} · bo-local · ui-a · ui-b"; got != want {
		t.Errorf("dio  %s\nquería %s", got, want)
	}
}

// Un día con muchos avisos acorta la sección más pesada que se pueda, y no toca las demás.
func TestTheStartupNeverPassesTheBudget(t *testing.T) {
	sections := func() []section {
		return []section{{text: strings.Repeat("m", 50)}, {text: strings.Repeat("k", 40), short: "corto"}, {text: ""}, {text: strings.Repeat("a", 20), short: "avisos"}}
	}
	if got := fitted(sections(), 200); !strings.Contains(got, strings.Repeat("k", 40)) || strings.Contains(got, "corto") {
		t.Errorf("entrando todo, no se acorta nada:\n%s", got)
	}
	got := fitted(sections(), 90)
	if len(got) > 90 || !strings.Contains(got, "corto") || !strings.Contains(got, strings.Repeat("a", 20)) {
		t.Errorf("tenía que acortar sólo la más pesada:\n%s", got)
	}
}

// Una línea del grupo que no es un target (los `go run` de canon) se queda entera, y un target que
// escribe lleva su ⚠ pegado al nombre.
func TestTheCompactCatalogKeepsGroupsAndNonTargetLines(t *testing.T) {
	catalog := "  CANON\n    canon-search       busca\n    canon-write        ⚠ ESCRIBE\n    go run . -ronda    qué cambió\n\n  HARNESS\n    harness-case       casos"
	got := compactCatalog(catalog, map[string]bool{"canon-search": false, "canon-write": true, "harness-case": false})
	want := "  CANON\n    canon-search · ⚠canon-write\n    go run . -ronda    qué cambió\n\n  HARNESS\n    harness-case"
	if got != want {
		t.Errorf("catálogo:\n%s\nquería:\n%s", got, want)
	}
}
