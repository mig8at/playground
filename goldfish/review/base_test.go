package review

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Los avisos de la base: el clon parado en una base, y una rama que salió de qa medida contra main.
func TestBaseWarnings(t *testing.T) {
	ctx := context.Background()
	origin, dir := t.TempDir(), t.TempDir()
	run(t, origin, "init", "-q", "--bare", "-b", "main")
	run(t, dir, "clone", "-q", origin, ".")
	commit := func(msg string) {
		f := filepath.Join(dir, "a.txt")
		raw, _ := os.ReadFile(f)
		_ = os.WriteFile(f, append(raw, msg+"\n"...), 0o644)
		run(t, dir, "add", "a.txt")
		run(t, dir, "commit", "-q", "-m", msg)
	}
	commit("uno")
	run(t, dir, "push", "-q", "-u", "origin", "main")
	run(t, dir, "switch", "-q", "-c", "qa")
	for i := 0; i < 20; i++ {
		commit(fmt.Sprintf("qa %d", i))
	}
	run(t, dir, "push", "-q", "-u", "origin", "qa")

	if w := BaseWarnings(ctx, dir, "", "main"); len(w) != 1 || !strings.Contains(w[0], "«qa», una rama base") {
		t.Fatalf("parado en qa: quería el aviso de rama base, salió %q", w)
	}
	run(t, dir, "switch", "-q", "-c", "feat/x")
	commit("mío")
	if w := BaseWarnings(ctx, dir, "", "main"); len(w) != 1 || !strings.Contains(w[0], "BASE=qa") {
		t.Fatalf("rama de qa contra main: quería que sugiera qa, salió %q", w)
	}
	if w := BaseWarnings(ctx, dir, "feat/x", "qa"); len(w) != 0 {
		t.Fatalf("contra su base no hay nada que avisar, salió %q", w)
	}
	if sha, date := BaseInfo(ctx, dir, "origin/qa"); sha == "" || len(date) != 10 {
		t.Fatalf("BaseInfo: %q %q", sha, date)
	}
	if l := BaseLine(ctx, dir, "origin/nope"); !strings.Contains(l, "no está en el clon") {
		t.Fatalf("BaseLine de una que no existe: %q", l)
	}
}
