package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"
)

// basesConfig es repos/bases.json: de qué ramas se puede arrancar en cada repo, en el orden del selector de la fila.
type basesConfig struct {
	Default []string            `json:"default"`
	Repos   map[string][]string `json:"repos"`
	Me      identity            `json:"me"` // tus firmas: el árbol muestra sólo las ramas con commits tuyos
}

// loadBases lee el archivo en cada escaneo (cambiarlo no pide reiniciar Muelle). Si falta o está roto: develop y main.
func loadBases(file string) basesConfig {
	c := basesConfig{Default: []string{"develop", "main"}}
	if b, err := os.ReadFile(file); err == nil {
		var read basesConfig
		if json.Unmarshal(b, &read) == nil {
			if len(read.Default) > 0 {
				c.Default = read.Default
			}
			c.Repos, c.Me = read.Repos, read.Me
		}
	}
	return c
}

func (c basesConfig) forRepo(name string) []string {
	if l, ok := c.Repos[name]; ok && len(l) > 0 {
		return l
	}
	return c.Default
}

/* switchBase deja el repo parado en su base `base`, al día con origin: lo que pasa al elegir otra base en la fila
 * (Miguel, 2026-12-10: «que me permita cambiar entre qa, dev… la base en la que voy a generar una rama»). No pierde
 * nada: se niega, sin tocar el repo, si hay cambios sin commitear, una operación a medias, un commit suelto que ninguna
 * rama tiene, o si la base local tiene commits que GitHub no tiene. Los commits de la rama de la que sale se quedan en
 * esa rama. */
func switchBase(ctx context.Context, repo, base string) Update {
	if err := fetch(ctx, repo); err != nil {
		return Update{Result: "error", Detail: "no se pudo traer de GitHub: " + err.Error()}
	}
	remote := "refs/remotes/origin/" + base
	if _, err := gitOut(ctx, repo, "rev-parse", "-q", "--verify", remote); err != nil {
		return Update{Result: "skipped", Detail: base + " no existe en GitHub"}
	}
	from, _ := gitOut(ctx, repo, "symbolic-ref", "--quiet", "--short", "HEAD")
	if from == base {
		return advance(ctx, repo)
	}
	if op := operation(repo); op != "" {
		return Update{Result: "skipped", Detail: "hay un " + op + " a medio camino: terminalo o abortalo antes (la guía del editor dice cómo)"}
	}
	if out, _ := gitOut(ctx, repo, "status", "--porcelain=v2", "--untracked-files=no"); out != "" {
		n := strings.Count(out, "\n") + 1
		return Update{Result: "skipped", Detail: fmt.Sprintf("hay %d %s sin commitear en %s: commitealos o guardalos en un stash con nombre (git stash push -m '…') antes de cambiar de base", n, plural(n, "archivo cambiado", "archivos cambiados"), orDetached(from))}
	}
	if from == "" {
		if out, _ := gitOut(ctx, repo, "for-each-ref", "--contains", "HEAD", "--count=1", "refs/heads", "refs/remotes"); out == "" {
			return Update{Result: "skipped", Detail: "estás en un commit suelto que ninguna rama tiene: si te sirve, guardalo en una rama (git switch -c <nombre>) antes de cambiar de base"}
		}
	}

	local := "refs/heads/" + base
	behind := 0
	if _, err := gitOut(ctx, repo, "rev-parse", "-q", "--verify", local); err == nil {
		lr, err := gitOut(ctx, repo, "rev-list", "--left-right", "--count", local+"..."+remote)
		f := strings.Fields(lr)
		if err != nil || len(f) != 2 {
			return Update{Result: "error", Detail: "no se pudo comparar " + base + " con origin/" + base}
		}
		ahead, _ := strconv.Atoi(f[0])
		behind, _ = strconv.Atoi(f[1])
		if ahead > 0 {
			return Update{Result: "skipped", Detail: fmt.Sprintf("tu %s local tiene %d %s que GitHub no tiene: no se cambia para no esconderlos (pasalos a una rama propia)", base, ahead, plural(ahead, "commit", "commits"))}
		}
		if msg := gitRun(ctx, repo, "switch", "--quiet", base); msg != "" {
			return switchFailed(msg)
		}
		if behind > 0 {
			if msg := gitRun(ctx, repo, "merge", "--ff-only", "--quiet", "origin/"+base); msg != "" {
				return Update{Result: "error", Detail: "pasó a " + base + " pero no avanzó: " + msg}
			}
		}
	} else if msg := gitRun(ctx, repo, "switch", "--quiet", "-c", base, "--track", "origin/"+base); msg != "" {
		return switchFailed(msg)
	}
	to, _ := gitOut(ctx, repo, "rev-parse", "--short", "HEAD")
	detail := "pasó de " + orDetached(from) + " a " + base
	if behind > 0 {
		detail += fmt.Sprintf(", que avanzó %d %s hasta origin/%s", behind, plural(behind, "commit", "commits"), base)
	} else {
		detail += ", al día con origin/" + base
	}
	return Update{Result: "switched", From: from, To: to, Count: behind, Detail: detail}
}

func orDetached(branch string) string {
	if branch == "" {
		return "el commit suelto"
	}
	return branch
}

// gitRun corre un git que escribe y devuelve la primera línea de su error ("" si anduvo).
func gitRun(ctx context.Context, repo string, args ...string) string {
	c, cancel := context.WithTimeout(ctx, 2*time.Minute)
	defer cancel()
	cmd := gitCmd(c, repo, args...)
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		msg := strings.TrimSpace(stderr.String())
		if msg == "" {
			msg = err.Error()
		}
		return strings.SplitN(msg, "\n", 2)[0]
	}
	return ""
}

func switchFailed(msg string) Update {
	if strings.Contains(msg, "would be overwritten") {
		return Update{Result: "skipped", Detail: "archivos nuevos sin seguir de este repo existen en la base: movelos o borralos antes de cambiar"}
	}
	return Update{Result: "error", Detail: msg}
}
