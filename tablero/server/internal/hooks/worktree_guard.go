package hooks

/* worktree-guard: en los repos de Creditop se trabaja en el repo real, una rama a la vez (Miguel, 2026-12-10: «no
 * quiero generar worktrees: quiero trabajar sobre el repo limpio, en una rama que sale de qa, y así tengo todo en un
 * solo lugar; después me confundo y no sé dónde tengo el trabajo»).
 *
 * EL PROBLEMA: las sesiones abrían copias (worktrees) para trabajar en paralelo. El 2026-12-10 había 48 en 14 repos, 8
 * con cambios sin commitear, y una rama no se podía borrar desde Muelle porque una copia que nadie veía estaba parada
 * en ella. Las copias se quitaron ese día; esto evita que vuelvan.
 *
 * Qué frena, sólo en un repo de ~/Desktop/CREDITOP/github (my-tools sigue como siempre: todo a main):
 *   - `git worktree add`: crear una copia. Salvo las de bin/bo-local (`*-bo-local`), que no son de trabajo.
 *   - cambiar de rama (`git switch`, `git checkout <rama>`, `checkout -b`) si el repo tiene archivos sin commitear, o
 *     si está en una rama de trabajo con commits que GitHub no tiene. Ese trabajo es casi siempre de OTRO chat:
 *     cambiarle la rama le mueve los archivos debajo. Hay que decírselo a Miguel y que elija: terminarlo en ese chat
 *     (commitear y publicar), o guardarlo en un stash con nombre y recién ahí pasar a la base y sacar la rama nueva.
 * Si Miguel ya lo decidió, el comando lleva I_ASKED_MIGUEL=1. Un `git checkout -- <archivo>` (restaurar un archivo) no
 * es cambiar de rama y no se mira. */

import (
	"fmt"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"

	"creditop/my-tools/lib/shell"
)

// WorktreeOverride deja pasar el comando cuando Miguel ya eligió qué hacer con el trabajo abierto.
const WorktreeOverride = "I_ASKED_MIGUEL=1"

// worktreeBases: las ramas de integración; estar en una de ellas no es «trabajo en una rama».
var worktreeBases = map[string]bool{"main": true, "master": true, "qa": true, "lab": true, "develop": true, "staging": true,
	"main-pro": true, "production": true}

// repoState: lo que el hook necesita saber del repo donde corre el comando.
type repoState struct {
	Root     string // la raíz del repo («» si no es un repo)
	Branch   string // la rama en la que está («» si está en un commit suelto)
	Dirty    int    // archivos sin commitear (también los nuevos)
	Unpushed int    // commits que ningún remoto tiene
}

// readRepoState: el estado, sin tomar candados (otra sesión puede estar commiteando ahí).
func readRepoState(dir string) repoState {
	git := func(args ...string) string {
		cmd := exec.Command("git", append([]string{"-C", dir}, args...)...)
		cmd.Env = append(cmd.Environ(), "GIT_OPTIONAL_LOCKS=0", "LC_ALL=C")
		out, err := cmd.Output()
		if err != nil {
			return ""
		}
		return strings.TrimSpace(string(out))
	}
	st := repoState{Root: git("rev-parse", "--show-toplevel")}
	if st.Root == "" {
		return st
	}
	st.Branch = git("branch", "--show-current")
	if out := git("status", "--porcelain"); out != "" {
		st.Dirty = len(strings.Split(out, "\n"))
	}
	st.Unpushed, _ = strconv.Atoi(git("rev-list", "--count", "HEAD", "--not", "--remotes"))
	return st
}

// WorktreeGuardIn es la decisión: el comando, la carpeta donde arranca, el HOME y cómo leer el estado de un repo.
func WorktreeGuardIn(cmd, cwd, home string, state func(dir string) repoState) []string {
	if cmd == "" || !strings.Contains(cmd, "git") || strings.Contains(cmd, WorktreeOverride) || home == "" {
		return nil
	}
	github := filepath.Join(home, "Desktop", "CREDITOP", "github")
	var reasons []string
	dir, known := cwd, cwd != ""
	for _, seg := range shell.Segments(cmd) {
		if toks := shell.Program(seg); len(toks) > 0 && toks[0] == "cd" {
			if len(toks) < 2 {
				dir, known = home, true
			} else if next, ok := resolveDir(dir, toks[1], home); ok && (known || anchored(toks[1])) {
				dir, known = next, true
			} else {
				known = false
			}
			continue
		}
		sub, args := gitCall(seg)
		if sub == "" {
			continue
		}
		at, atKnown := dir, known
		if target, ok := gitDirFlag(seg); ok {
			at, atKnown = resolveDir(dir, target, home)
			atKnown = atKnown && (known || anchored(target))
		}
		if !atKnown || !inside(at, github) || at == github {
			continue // fuera de los repos de Creditop, o no se sabe dónde: no se frena
		}
		switch {
		case sub == "worktree" && len(args) > 0 && args[0] == "add":
			if strings.Contains(strings.Join(args, " "), "-bo-local") {
				continue
			}
			reasons = append(reasons, "`git worktree add` crea una copia del repo, y en los repos de Creditop se trabaja en el "+
				"repo real, una rama a la vez (Miguel, 2026-12-10). Trabajá en la carpeta del repo: pasalo a su base al día y "+
				"sacá ahí la rama (`git switch qa && git merge --ff-only origin/qa && git switch -c <rama>`). Si el repo tiene "+
				"trabajo abierto de otro chat, decíselo a Miguel antes (ver repos/CLAUDE.md).")
		case sub == "switch" || (sub == "checkout" && checkoutSwitches(args)):
			st := state(at)
			if st.Root == "" {
				continue
			}
			var open []string
			if st.Dirty > 0 {
				open = append(open, fmt.Sprintf("%d %s sin commitear", st.Dirty, plural(st.Dirty, "archivo", "archivos")))
			}
			if st.Branch != "" && !worktreeBases[st.Branch] && st.Unpushed > 0 {
				open = append(open, fmt.Sprintf("%d %s sin subir a GitHub", st.Unpushed, plural(st.Unpushed, "commit", "commits")))
			}
			if len(open) == 0 {
				continue
			}
			where := st.Branch
			if where == "" {
				where = "un commit suelto"
			}
			reasons = append(reasons, fmt.Sprintf("%s está en %s con %s: es trabajo abierto, casi siempre de OTRO chat, y "+
				"cambiar de rama le mueve los archivos debajo. NO cambies de rama todavía: decile a Miguel en qué rama está el "+
				"repo y qué tiene pendiente, y que elija: (1) terminarlo en el chat donde se trabaja (commitear y publicar), o "+
				"(2) guardarlo con nombre (`git stash push -u -m '%s: <qué es>'`) y recién ahí pasar a la base y sacar la rama "+
				"nueva. Cuando Miguel haya elegido, repetí el comando con %s.",
				filepath.Base(st.Root), where, strings.Join(open, " y "), where, WorktreeOverride))
		}
	}
	return reasons
}

// checkoutSwitches: si un `git checkout` cambia de rama (y no restaura archivos).
func checkoutSwitches(args []string) bool {
	positional := 0
	for _, a := range args {
		switch {
		case a == "--":
			return false // `git checkout -- <archivo>` o `git checkout <ref> -- <archivo>`: restaura archivos
		case a == "-b" || a == "-B" || a == "--orphan" || a == "--detach":
			return true
		case strings.HasPrefix(a, "-") || isRedirect(a):
		default:
			positional++
		}
	}
	return positional == 1 // `git checkout <rama>`; con más de un nombre son archivos
}

func plural(n int, one, many string) string {
	if n == 1 {
		return one
	}
	return many
}

// WorktreeGuard es el hook PreToolUse (Bash).
func WorktreeGuard(env Env) int {
	payload, ok := readPayload(env.Stdin)
	if !ok {
		return 0
	}
	if tool, present := payload["tool_name"]; present && tool != nil && tool != "Bash" {
		return 0
	}
	reasons := WorktreeGuardIn(str(toolInput(payload), "command"), str(payload, "cwd"), env.Home, readRepoState)
	if len(reasons) == 0 {
		return 0
	}
	fmt.Fprint(env.Stderr, "⛔ Bloqueado por el hook worktree-guard (tablero/server/internal/hooks/worktree_guard.go): en los "+
		"repos de Creditop se trabaja en el repo real, una rama a la vez.\n")
	for _, r := range reasons {
		fmt.Fprintf(env.Stderr, "  ✗ %s\n", r)
	}
	return 2
}
