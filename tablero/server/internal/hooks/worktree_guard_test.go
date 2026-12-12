package hooks

import (
	"strings"
	"testing"
)

func TestWorktreeGuard(t *testing.T) {
	home := "/Users/m"
	lb := home + "/Desktop/CREDITOP/github/legacy-backend"
	states := map[string]repoState{
		lb: {Root: lb, Branch: "feat/x", Dirty: 2, Unpushed: 1},
		home + "/Desktop/CREDITOP/github/shopify":  {Root: home + "/Desktop/CREDITOP/github/shopify", Branch: "develop"},
		home + "/Desktop/CREDITOP/github/vtex":     {Root: home + "/Desktop/CREDITOP/github/vtex", Branch: "feat/v", Unpushed: 3},
		home + "/Desktop/CREDITOP/github/infra":    {Root: home + "/Desktop/CREDITOP/github/infra", Branch: "main", Unpushed: 2},
		home + "/Desktop/CREDITOP/my-tools":        {Root: home + "/Desktop/CREDITOP/my-tools", Branch: "main", Dirty: 5},
		home + "/Desktop/CREDITOP/github/frontend": {Root: home + "/Desktop/CREDITOP/github/frontend", Branch: "feat/f"},
	}
	state := func(dir string) repoState { return states[dir] }
	cases := []struct {
		cmd, cwd string
		block    bool
		why      string
	}{
		{"git worktree add ../lb-copia feat/x", lb, true, "crea una copia"},
		{"git -C ~/Desktop/CREDITOP/github/legacy-backend worktree add /tmp/c", "", true, "crea una copia"},
		{"git worktree add ../legacy-backend-bo-local main --detach", lb, false, ""},
		{"git worktree list", lb, false, ""},
		{"git switch qa", lb, true, "2 archivos sin commitear y 1 commit sin subir"},
		{"git checkout -b feat/nueva", lb, true, "sin commitear"},
		{"git checkout -- app/x.php", lb, false, ""},
		{"git checkout HEAD -- app/x.php", lb, false, ""},
		{"git checkout a.php b.php", lb, false, ""},
		{"I_ASKED_MIGUEL=1 git switch qa", lb, false, ""},
		{"cd ~/Desktop/CREDITOP/github/shopify && git switch -c feat/n", "", false, ""}, // en develop y limpio
		{"git -C ~/Desktop/CREDITOP/github/vtex switch develop", "", true, "3 commits sin subir"},
		{"git -C ~/Desktop/CREDITOP/github/infra switch -c feat/i", "", false, ""}, // en una base: lo sin subir no cuenta
		{"git -C ~/Desktop/CREDITOP/github/frontend switch qa", "", false, ""},     // rama de trabajo, todo subido
		{"git switch -c feat/x", home + "/Desktop/CREDITOP/my-tools", false, ""},   // my-tools no se mira
		{"git switch qa", "", false, ""},                                           // no se sabe dónde: no se frena
		{"grep 'git worktree add' notes.md", lb, false, ""},
	}
	for _, c := range cases {
		got := WorktreeGuardIn(c.cmd, c.cwd, home, state)
		if (len(got) > 0) != c.block {
			t.Errorf("%q en %q: bloqueó=%v, se esperaba %v (%v)", c.cmd, c.cwd, len(got) > 0, c.block, got)
			continue
		}
		if c.why != "" && !strings.Contains(strings.Join(got, " "), c.why) {
			t.Errorf("%q: el motivo no dice %q: %v", c.cmd, c.why, got)
		}
	}
}
