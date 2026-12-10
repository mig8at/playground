package hooks

import "testing"

func TestBrandName(t *testing.T) {
	w := wrongBrand
	cases := []struct {
		tool  string
		input map[string]any
		block bool
	}{
		{"Write", map[string]any{"content": "# " + w + " · my-tools"}, true},
		{"Edit", map[string]any{"old_string": "x", "new_string": "el trabajo de " + w}, true},
		{"MultiEdit", map[string]any{"edits": []any{map[string]any{"new_string": "ok"}, map[string]any{"new_string": w}}}, true},
		{"Bash", map[string]any{"command": "bin/sabueso message x --body-file - <<'EOF'\nSoy Miguel, de " + w + "\nEOF"}, true},
		{"Bash", map[string]any{"command": "git commit -m 'sabueso: " + w + "' -- sabueso"}, true},
		// Lo que pasa.
		{"Edit", map[string]any{"old_string": w, "new_string": "Creditop"}, false},
		{"Write", map[string]any{"content": "CreditopX y Creditop y CrediTop y CREDITOP"}, false},
		{"Bash", map[string]any{"command": "git grep -I -c '" + w + "'"}, false},
		{"Bash", map[string]any{"command": "grep -rl " + w + " docs | xargs perl -pi -e 's/" + w + "/Creditop/g'"}, false},
		{"Bash", map[string]any{"command": "make tasks"}, false},
		{"Read", map[string]any{"file_path": w + ".md"}, false},
	}
	for _, c := range cases {
		why := BrandNameIn(c.tool, c.input)
		if (why != "") != c.block {
			t.Errorf("%s %v: frenado=%v, quería %v", c.tool, c.input, why != "", c.block)
		}
	}
}
