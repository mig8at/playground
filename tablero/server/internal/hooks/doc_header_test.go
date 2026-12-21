package hooks

import "testing"

func TestDocHeader(t *testing.T) {
	const good = "---\ntitle: Cómo se prueba\nsummary: Guía para QA.\ndate: 2026-12-21\nkind: guide\n---\n\n# Cómo se prueba\n"
	const art = "/r/my-tools/tablero/tasks/finandina/artifacts/"
	files := map[string]string{
		art + "viejo.md":      "# Viejo\n\nsin encabezado\n",
		art + "con-header.md": good,
	}
	read := func(p string) (string, bool) { s, ok := files[p]; return s, ok }
	cases := []struct {
		name  string
		tool  string
		input map[string]any
		block bool
	}{
		{"nuevo sin encabezado", "Write", map[string]any{"file_path": art + "nota.md", "content": "# Nota\n\nalgo\n"}, true},
		{"nuevo en subcarpeta", "Write", map[string]any{"file_path": art + "ronda/nota.md", "content": "# Nota\n"}, true},
		{"falta kind", "Write", map[string]any{"file_path": art + "nota.md", "content": "---\ntitle: a\nsummary: b\ndate: 2026-12-21\n---\n"}, true},
		{"kind inventado", "Write", map[string]any{"file_path": art + "nota.md", "content": "---\ntitle: a\nsummary: b\ndate: 2026-12-21\nkind: notas\n---\n"}, true},
		{"fecha mal", "Write", map[string]any{"file_path": art + "nota.md", "content": "---\ntitle: a\nsummary: b\ndate: 21/12\nkind: guide\n---\n"}, true},
		{"pierde el que tenía", "Write", map[string]any{"file_path": art + "con-header.md", "content": "# Con header\n"}, true},
		{"heredoc sin encabezado", "Bash", map[string]any{"command": "cat > tablero/tasks/x/artifacts/nota.md <<'EOF'\n# Nota\nEOF"}, true},
		{"heredoc ruta absoluta", "Bash", map[string]any{"command": "cat > " + art + "n.md <<EOF\n# N\nEOF\necho ok"}, true},
		// Lo que pasa.
		{"nuevo con encabezado", "Write", map[string]any{"file_path": art + "nota.md", "content": good}, false},
		{"viejo sin encabezado", "Write", map[string]any{"file_path": art + "viejo.md", "content": "# Viejo\n\notro texto\n"}, false},
		{"descripción de PR", "Write", map[string]any{"file_path": art + "pr-description-quitar-mock.md", "content": "Quita el mock\n"}, false},
		{"mensaje", "Write", map[string]any{"file_path": art + "finandina-ronda-1-mensaje.md", "content": "Hola\n"}, false},
		{"correo", "Write", map[string]any{"file_path": art + "correo-danny-2026-11-30.md", "content": "Hola\n"}, false},
		{"palabra adentro no cuenta", "Write", map[string]any{"file_path": art + "prueba-mensajeria.md", "content": "# x\n"}, true},
		{"fuera de artifacts", "Write", map[string]any{"file_path": "/r/my-tools/tablero/tasks/finandina/task.md", "content": "---\nid: 1\n---\n"}, false},
		{"knowledge", "Write", map[string]any{"file_path": "/r/my-tools/knowledge/kyc/rules.md", "content": "# KYC\n"}, false},
		{"html", "Write", map[string]any{"file_path": art + "demo.html", "content": "<p>x</p>"}, false},
		{"heredoc con encabezado", "Bash", map[string]any{"command": "cat > tablero/tasks/x/artifacts/nota.md <<'EOF'\n" + good + "EOF"}, false},
		{"append", "Bash", map[string]any{"command": "cat >> tablero/tasks/x/artifacts/nota.md <<'EOF'\nmás\nEOF"}, false},
		{"redirige a otro lado", "Bash", map[string]any{"command": "cat > /tmp/nota.md <<'EOF'\n# x\nEOF"}, false},
		{"edit", "Edit", map[string]any{"file_path": art + "nota.md", "new_string": "x"}, false},
	}
	for _, c := range cases {
		why := DocHeaderIn(c.tool, c.input, "/r/my-tools", read)
		if (why != "") != c.block {
			t.Errorf("%s: frenado=%v (%q), quería %v", c.name, why != "", why, c.block)
		}
	}
}
