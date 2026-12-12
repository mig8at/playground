package main

// Cada estado de Sync armado con git de verdad en una carpeta temporal: un origin desnudo, un clone «de Miguel» y otro
// que sube cambios. Comprueba que status lo clasifique bien y que la guía traiga los pasos que importan.

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

type lab struct {
	t      *testing.T
	origin string
	mine   string
	other  string
}

func (l *lab) git(dir string, args ...string) string {
	l.t.Helper()
	cmd := exec.Command("git", append([]string{"-C", dir}, args...)...)
	cmd.Env = append(os.Environ(), "GIT_AUTHOR_NAME=t", "GIT_AUTHOR_EMAIL=t@t", "GIT_COMMITTER_NAME=t", "GIT_COMMITTER_EMAIL=t@t", "GIT_CONFIG_GLOBAL=/dev/null")
	out, err := cmd.CombinedOutput()
	if err != nil {
		l.t.Fatalf("git %v: %v\n%s", args, err, out)
	}
	return strings.TrimSpace(string(out))
}

func (l *lab) write(dir, file, body string) {
	l.t.Helper()
	if err := os.WriteFile(filepath.Join(dir, file), []byte(body), 0o644); err != nil {
		l.t.Fatal(err)
	}
}

func (l *lab) commit(dir, file, body string) {
	l.write(dir, file, body)
	l.git(dir, "add", file)
	l.git(dir, "commit", "-q", "-m", file+": "+body)
}

func newLab(t *testing.T) *lab {
	root := t.TempDir()
	l := &lab{t: t, origin: filepath.Join(root, "origin.git"), mine: filepath.Join(root, "mine"), other: filepath.Join(root, "other")}
	l.git(root, "init", "-q", "--bare", "-b", "main", l.origin)
	l.git(root, "clone", "-q", l.origin, l.other)
	l.git(l.other, "switch", "-q", "-c", "main")
	l.commit(l.other, "a.txt", "uno\n")
	l.git(l.other, "push", "-q", "-u", "origin", "main")
	l.git(root, "clone", "-q", l.origin, l.mine)
	return l
}

func (l *lab) read() (Repo, Guide) {
	r := Repo{Name: "mine", Path: l.mine}
	status(context.Background(), &r)
	return r, guide(context.Background(), r)
}

func (l *lab) upstreamMoves() {
	l.commit(l.other, "a.txt", "uno\ndos\n")
	l.git(l.other, "push", "-q")
	l.git(l.mine, "fetch", "-q")
}

func hasCmd(g Guide, cmd string) bool {
	for _, s := range g.Steps {
		if s.Cmd == cmd {
			return true
		}
	}
	return false
}

func TestSyncStates(t *testing.T) {
	t.Run("current", func(t *testing.T) {
		r, _ := newLab(t).read()
		if r.Sync != "current" {
			t.Fatalf("sync = %q", r.Sync)
		}
	})
	t.Run("behind", func(t *testing.T) {
		l := newLab(t)
		l.upstreamMoves()
		r, g := l.read()
		if r.Sync != "behind" || !hasCmd(g, "git merge --ff-only origin/main") {
			t.Fatalf("sync = %q, guía %+v", r.Sync, g.Steps)
		}
	})
	t.Run("behind con cambios que no chocan sigue pudiendo", func(t *testing.T) {
		l := newLab(t)
		l.upstreamMoves()
		l.write(l.mine, "b.txt", "mío\n")
		if r, _ := l.read(); r.Sync != "behind" {
			t.Fatalf("sync = %q", r.Sync)
		}
	})
	t.Run("blocked", func(t *testing.T) {
		l := newLab(t)
		l.upstreamMoves()
		l.write(l.mine, "a.txt", "uno\nmío\n")
		r, g := l.read()
		if r.Sync != "blocked" || len(g.Files) != 1 || g.Files[0] != "a.txt" || !hasCmd(g, "git stash pop") {
			t.Fatalf("sync = %q, files %v, guía %+v", r.Sync, g.Files, g.Steps)
		}
	})
	t.Run("ahead", func(t *testing.T) {
		l := newLab(t)
		l.commit(l.mine, "b.txt", "mío\n")
		r, g := l.read()
		if r.Sync != "ahead" || !hasCmd(g, "git push") {
			t.Fatalf("sync = %q, guía %+v", r.Sync, g.Steps)
		}
	})
	t.Run("diverged", func(t *testing.T) {
		l := newLab(t)
		l.commit(l.mine, "b.txt", "mío\n")
		l.upstreamMoves()
		r, g := l.read()
		if r.Sync != "diverged" || !hasCmd(g, "git rebase origin/main") || !hasCmd(g, "git rebase --abort") {
			t.Fatalf("sync = %q, guía %+v", r.Sync, g.Steps)
		}
	})
	t.Run("rebase a medio camino", func(t *testing.T) {
		l := newLab(t)
		l.commit(l.mine, "a.txt", "uno\nmío\n")
		l.upstreamMoves()
		cmd := exec.Command("git", "-C", l.mine, "rebase", "origin/main")
		cmd.Env = append(os.Environ(), "GIT_AUTHOR_NAME=t", "GIT_AUTHOR_EMAIL=t@t", "GIT_COMMITTER_NAME=t", "GIT_COMMITTER_EMAIL=t@t", "GIT_CONFIG_GLOBAL=/dev/null")
		_ = cmd.Run() // falla a propósito: los dos tocan la misma línea
		r, g := l.read()
		if r.Sync != "conflict" || r.Op != "rebase" || len(g.Files) != 1 || !hasCmd(g, "git rebase --continue") {
			t.Fatalf("sync = %q op %q files %v, guía %+v", r.Sync, r.Op, g.Files, g.Steps)
		}
	})
	t.Run("unpublished", func(t *testing.T) {
		l := newLab(t)
		l.git(l.mine, "switch", "-q", "-c", "fix/algo")
		r, g := l.read()
		if r.Sync != "unpublished" || !hasCmd(g, "git push -u origin fix/algo") {
			t.Fatalf("sync = %q, guía %+v", r.Sync, g.Steps)
		}
	})
	t.Run("gone", func(t *testing.T) {
		l := newLab(t)
		l.git(l.mine, "switch", "-q", "-c", "fix/algo")
		l.git(l.mine, "push", "-q", "-u", "origin", "fix/algo")
		l.git(l.other, "push", "-q", "origin", "--delete", "fix/algo")
		l.git(l.mine, "fetch", "-q", "--prune")
		r, g := l.read()
		if r.Sync != "gone" || !hasCmd(g, "git branch -d fix/algo") {
			t.Fatalf("sync = %q, guía %+v", r.Sync, g.Steps)
		}
	})
	t.Run("detached", func(t *testing.T) {
		l := newLab(t)
		l.git(l.mine, "switch", "-q", "--detach")
		if r, _ := l.read(); r.Sync != "detached" {
			t.Fatalf("sync = %q", r.Sync)
		}
	})
	t.Run("rama propia que sigue a qa: sube con su nombre", func(t *testing.T) {
		l := newLab(t)
		l.git(l.mine, "switch", "-q", "-c", "fix/x", "--track", "origin/main")
		l.commit(l.mine, "b.txt", "mío\n")
		r, g := l.read()
		if r.Sync != "ahead" || !hasCmd(g, "git push origin fix/x") {
			t.Fatalf("sync = %q, guía %+v", r.Sync, g.Steps)
		}
	})
}

func TestHTTPSURL(t *testing.T) {
	for in, want := range map[string]string{
		"git@github.com:Creditop-SAS/form-service.git":       "https://github.com/creditop-sas/form-service.git",
		"git@github.com-mig:Creditop-SAS/legacy-backend.git": "https://github.com/creditop-sas/legacy-backend.git",
		"ssh://git@github.com/Creditop-SAS/vtex.git":         "https://github.com/creditop-sas/vtex.git",
		"https://github.com/mig8at/playground":               "https://github.com/mig8at/playground.git",
		"https://gitlab.com/x/y.git":                         "",
	} {
		if got := httpsURL(in); got != want {
			t.Errorf("httpsURL(%q) = %q, want %q", in, got, want)
		}
	}
}
