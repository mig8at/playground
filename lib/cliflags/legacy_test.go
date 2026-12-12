package cliflags

import (
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

// Legacy vale para todos los CLI a la vez: si un programa que traduce define una opción NUEVA con un nombre viejo
// (`-en`, `-solo`, `-ver`), Translate se la cambiaría por otra sin que nadie lo note. Esta prueba busca, en cada
// paquete que llama a Translate con Legacy, una opción declarada con un nombre de la tabla.
func TestNoProgramDefinesALegacyName(t *testing.T) {
	root, err := filepath.Abs("../..")
	if err != nil {
		t.Fatal(err)
	}
	// Los paquetes que traducen: los que git sigue (el árbol de trabajo tiene node_modules y copias).
	out, err := exec.Command("git", "-C", root, "grep", "-l", "cliflags.Translate(", "--", "*.go").Output()
	if err != nil {
		t.Skipf("sin git grep: %v", err)
	}
	dirs := map[string]bool{}
	for _, f := range strings.Fields(string(out)) {
		if !strings.HasPrefix(f, "lib/cliflags/") {
			dirs[filepath.Dir(f)] = true
		}
	}
	if len(dirs) == 0 {
		t.Fatal("ningún paquete llama a cliflags.Translate: la búsqueda está rota")
	}
	// fs.String("en", …) · flag.Bool("solo", …) · fs.StringVar(&x, "ver", …)
	def := regexp.MustCompile(`\.(?:String|Bool|Int|Int64|Uint|Float64|Duration|Func|BoolFunc)\("([^"]+)"|\.(?:StringVar|BoolVar|IntVar|Int64Var|UintVar|Float64Var|DurationVar|Var)\([^,()]+,\s*"([^"]+)"`)
	for dir := range dirs {
		files, _ := filepath.Glob(filepath.Join(root, dir, "*.go"))
		for _, f := range files {
			if strings.HasSuffix(f, "_test.go") {
				continue
			}
			raw, err := os.ReadFile(f)
			if err != nil {
				t.Fatal(err)
			}
			for _, m := range def.FindAllStringSubmatch(string(raw), -1) {
				name := m[1] + m[2]
				if to, ok := Legacy[name]; ok {
					rel, _ := filepath.Rel(root, f)
					t.Errorf("%s define -%s, que Translate cambia por -%s: elegí otro nombre o sacá %q de Legacy", rel, name, to, name)
				}
			}
		}
	}
}
