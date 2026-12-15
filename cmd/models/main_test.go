package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"creditop/my-tools/lib/models"
)

// markFavorites toca sólo el ganador y el perdedor, y en ellos deja las claves en su orden: antes pasaba todo por un
// mapa de Go y cada reemplazo reescribía el archivo entero con las claves ordenadas.
func TestMarkFavoritesKeepsOrder(t *testing.T) {
	root := t.TempDir()
	os.MkdirAll(filepath.Join(root, "news"), 0o755)
	in := `[
  {
    "id": "a/otro",
    "group": "tried",
    "what": "Ni <esto> & ni los acentós se tocan",
    "params": 1.50,
    "ideas": []
  },
  {
    "id": "a/viejo",
    "group": "tried",
    "usedBy": "sentinel",
    "verdict": "keep",
    "installed": [
      "hub:a/viejo"
    ],
    "triedOn": "2026-11-19"
  },
  {
    "id": "a/nuevo",
    "group": "tried",
    "tried": "probado"
  }
]
`
	p := filepath.Join(root, "news", "favorites.json")
	os.WriteFile(p, []byte(in), 0o644)
	if err := markFavorites(root, "a/viejo", "a/nuevo", "sentinel", "mejor", "2026-12-10"); err != nil {
		t.Fatal(err)
	}
	out, _ := os.ReadFile(p)
	got := string(out)
	if !strings.HasPrefix(got, in[:strings.Index(in, `  {
    "id": "a/viejo"`)]) {
		t.Errorf("la entrada que no cambia se reescribió:\n%s", got)
	}
	for _, want := range []string{
		`    "id": "a/viejo",
    "group": "tried",
    "verdict": "dropped",
    "installed": [],
    "triedOn": "2026-11-19",
    "verdictWhy": "Superado por a/nuevo el 2026-12-10 en sentinel. mejor.`,
		`    "id": "a/nuevo",
    "group": "tried",
    "tried": "probado",
    "verdict": "keep",
    "usedBy": "sentinel",
    "verdictWhy": "mejor",
    "triedOn": "2026-12-10"
  }
]
`,
	} {
		if !strings.Contains(got, want) {
			t.Errorf("falta:\n%s\n--- salió:\n%s", want, got)
		}
	}
}

// path distingue un nombre que no existe (2) de uno registrado que falta en esta máquina (1), y da la ruta (0) sin
// medir la caché.
func TestPathExitCodes(t *testing.T) {
	tmp := t.TempDir()
	roots := models.Roots{Hub: filepath.Join(tmp, "hub"), Mine: filepath.Join(tmp, "mine"), Whisper: filepath.Join(tmp, "whisper")}
	os.MkdirAll(roots.Whisper, 0o755)
	os.WriteFile(filepath.Join(roots.Whisper, "ggml-base.bin"), []byte("x"), 0o644)
	root := t.TempDir()
	os.MkdirAll(filepath.Join(root, "models"), 0o755)
	os.WriteFile(models.RegistryPath(root), []byte(`{"uses":[{"tool":"chat","model":"o/w","files":["whisper:ggml-base"]},
	 {"tool":"ghost","model":"o/nope","files":["gguf:Nope"]}]}`), 0o644)
	reg, err := models.LoadRegistry(root)
	if err != nil {
		t.Fatal(err)
	}
	devnull, _ := os.Open(os.DevNull)
	defer devnull.Close()
	stdout, stderr := os.Stdout, os.Stderr
	os.Stdout, os.Stderr = devnull, devnull
	defer func() { os.Stdout, os.Stderr = stdout, stderr }()
	for name, want := range map[string]int{"chat": 0, "whisper:ggml-base": 0, "ghost": 1, "gguf:Otro": 1, "speech": 2} {
		if got := path(reg, roots, name); got != want {
			t.Errorf("path(%q) = %d, quería %d", name, got, want)
		}
	}
}
