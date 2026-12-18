package main

import (
	"bytes"
	"context"
	"errors"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

/* Los cambios de una rama, para la barra derecha (el árbol del repo con lo que cambió) y el editor (el diff de un
 * archivo). Pedido de Miguel (2026-12-10): «cuando le dé clic a la rama, en el sidebar derecho el árbol de carpetas de
 * ese repo con los archivos que cambiaron en verde; al darle clic a un archivo, en el editor qué cambió».
 *
 * Qué cuenta como cambio:
 *   - una rama de trabajo: todo lo que cambia desde que salió de su base, como un PR (`git diff <merge-base> <rama>`),
 *     y si es la rama en la que está el repo, también lo que no está commiteado (contra el working tree, más los
 *     archivos nuevos sin seguir);
 *   - el repo parado en su base: sólo lo que no está commiteado (contra HEAD).
 * Sólo lectura, sin candados (gitCmd lleva GIT_OPTIONAL_LOCKS=0). */

// FileChange es un archivo que cambió.
type FileChange struct {
	Path      string `json:"path"`
	Old       string `json:"old,omitempty"` // el nombre de antes, si se renombró
	Status    string `json:"status"`        // added · modified · deleted · renamed
	Add       int    `json:"add"`
	Del       int    `json:"del"`
	Binary    bool   `json:"binary,omitempty"`
	Untracked bool   `json:"untracked,omitempty"`
}

// Changes es lo que devuelve /api/changes.
type Changes struct {
	Repo     string       `json:"repo"`
	Branch   string       `json:"branch"`
	Base     string       `json:"base"`
	Current  bool         `json:"current"`  // la rama es la del repo
	Worktree bool         `json:"worktree"` // incluye lo que no está commiteado
	From     string       `json:"from"`     // contra qué se compara (el commit donde salió de la base, o HEAD)
	Files    []FileChange `json:"files"`
	Tree     []string     `json:"tree"` // todos los archivos de la rama (y los borrados), para el árbol
	Add      int          `json:"add"`
	Del      int          `json:"del"`

	from, to string // las refs para git diff ("" en to: el working tree)
}

var errBadRef = errors.New("no es una rama de este repo")

// changesCache: un pedido de diff por archivo reusa los cambios recién calculados (el árbol de legacy-backend son ~6000
// rutas y la lista de cambios valida qué archivo se puede pedir).
var changesCache sync.Map

type cachedChanges struct {
	at time.Time
	c  Changes
}

func changesFor(ctx context.Context, repo, branch, base string) (Changes, error) {
	key := repo + "\x00" + branch + "\x00" + base
	if v, ok := changesCache.Load(key); ok && time.Since(v.(cachedChanges).at) < 5*time.Second {
		return v.(cachedChanges).c, nil
	}
	c, err := computeChanges(ctx, repo, branch, base)
	if err == nil {
		changesCache.Store(key, cachedChanges{at: time.Now(), c: c})
	}
	return c, err
}

func validRef(ctx context.Context, repo, ref string) bool {
	if ref == "" || strings.HasPrefix(ref, "-") || strings.Contains(ref, "..") {
		return false
	}
	_, err := gitOut(ctx, repo, "rev-parse", "-q", "--verify", "refs/heads/"+ref)
	return err == nil
}

func computeChanges(ctx context.Context, repo, branch, base string) (Changes, error) {
	current, _ := gitOut(ctx, repo, "symbolic-ref", "--quiet", "--short", "HEAD")
	if branch == "" {
		branch = current
	}
	if !validRef(ctx, repo, branch) {
		return Changes{}, errBadRef
	}
	c := Changes{Repo: filepath.Base(repo), Branch: branch, Base: base, Current: branch == current}
	switch {
	case base == "" || base == branch:
		// parado en la base: sólo lo que no está commiteado
		if !c.Current {
			return Changes{}, errors.New("la base sólo se mira cuando el repo está en ella")
		}
		c.from, c.Worktree = "HEAD", true
	default:
		baseRef := "refs/remotes/origin/" + base
		if _, err := gitOut(ctx, repo, "rev-parse", "-q", "--verify", baseRef); err != nil {
			baseRef = "refs/heads/" + base
		}
		mb, err := gitOut(ctx, repo, "merge-base", baseRef, "refs/heads/"+branch)
		if err != nil || mb == "" {
			return Changes{}, errors.New("no se encontró de dónde salió " + branch + " de " + base)
		}
		c.from = mb
		if c.Current {
			c.Worktree = true
		} else {
			c.to = "refs/heads/" + branch
		}
	}
	c.From, _ = gitOut(ctx, repo, "rev-parse", "--short", c.from)

	diffArgs := func(extra ...string) []string {
		a := append([]string{"diff", "-M", "-z"}, extra...)
		a = append(a, c.from)
		if c.to != "" {
			a = append(a, c.to)
		}
		return a
	}
	ns, err := gitOut(ctx, repo, diffArgs("--name-status")...)
	if err != nil {
		return Changes{}, errors.New("git diff falló: " + firstLine(err))
	}
	byPath := map[string]*FileChange{}
	tok := strings.Split(ns, "\x00")
	for i := 0; i < len(tok); i++ {
		st := tok[i]
		if st == "" || i+1 >= len(tok) {
			continue
		}
		f := FileChange{}
		switch st[0] {
		case 'A':
			f.Status = "added"
		case 'D':
			f.Status = "deleted"
		case 'R', 'C':
			f.Status = "renamed"
			f.Old = tok[i+1]
			i++
		default:
			f.Status = "modified"
		}
		i++
		if i >= len(tok) {
			break
		}
		f.Path = tok[i]
		c.Files = append(c.Files, f)
	}
	for i := range c.Files {
		byPath[c.Files[i].Path] = &c.Files[i]
	}
	// numstat -z: «add\tdel\truta\0», o para un renombre «add\tdel\t\0vieja\0nueva\0»; un binario va con «-\t-».
	if out, err := gitOut(ctx, repo, diffArgs("--numstat")...); err == nil {
		tok := strings.Split(out, "\x00")
		for i := 0; i < len(tok); i++ {
			f := strings.SplitN(tok[i], "\t", 3)
			if len(f) != 3 {
				continue
			}
			path := f[2]
			if path == "" && i+2 < len(tok) { // renombre
				path = tok[i+2]
				i += 2
			}
			if fc := byPath[path]; fc != nil {
				if f[0] == "-" {
					fc.Binary = true
				} else {
					fc.Add, _ = strconv.Atoi(f[0])
					fc.Del, _ = strconv.Atoi(f[1])
				}
			}
		}
	}
	// el árbol: los archivos de la rama (o del índice, si se mira el working tree)
	var list string
	if c.Worktree {
		list, _ = gitOut(ctx, repo, "ls-files", "-z")
	} else {
		list, _ = gitOut(ctx, repo, "ls-tree", "-r", "-z", "--name-only", c.to)
	}
	seen := map[string]bool{}
	for _, p := range strings.Split(list, "\x00") {
		if p != "" && !seen[p] {
			seen[p] = true
			c.Tree = append(c.Tree, p)
		}
	}
	if c.Worktree {
		if out, err := gitOut(ctx, repo, "ls-files", "--others", "--exclude-standard", "-z"); err == nil {
			for _, p := range strings.Split(out, "\x00") {
				if p == "" || byPath[p] != nil {
					continue
				}
				f := FileChange{Path: p, Status: "added", Untracked: true}
				if b, err := os.ReadFile(filepath.Join(repo, p)); err == nil && len(b) < 1<<20 {
					if bytes.IndexByte(b, 0) >= 0 {
						f.Binary = true
					} else if len(b) > 0 {
						f.Add = bytes.Count(b, []byte("\n"))
						if b[len(b)-1] != '\n' {
							f.Add++
						}
					}
				}
				c.Files = append(c.Files, f)
				byPath[p] = &c.Files[len(c.Files)-1]
			}
		}
	}
	if c.Files == nil {
		c.Files = []FileChange{} // la interfaz cuenta la lista: sin cambios es [], no null
	}
	if c.Tree == nil {
		c.Tree = []string{}
	}
	for _, f := range c.Files {
		c.Add += f.Add
		c.Del += f.Del
		if !seen[f.Path] { // los borrados (y los nuevos sin seguir) también van en el árbol
			seen[f.Path] = true
			c.Tree = append(c.Tree, f.Path)
		}
	}
	return c, nil
}

// FileView es lo que devuelve /api/file: el diff de un archivo que cambió, o el archivo entero si no cambió.
type FileView struct {
	File      string      `json:"file"`
	Change    *FileChange `json:"change,omitempty"`
	Diff      string      `json:"diff,omitempty"`
	Content   string      `json:"content,omitempty"`
	Original  *string     `json:"original,omitempty"`
	Binary    bool        `json:"binary,omitempty"`
	Truncated bool        `json:"truncated,omitempty"`

	// Original: el archivo entero como era en la base, para que el editor muestre el diff en el mismo lugar donde se
	// edita (src/FileEditor.vue con la vista unificada de CodeMirror); con él va Content, el de ahora. Sólo en un
	// archivo de texto que cambió y que cabe; "" si es nuevo. Sin él, la interfaz pinta Diff.
}

const maxView = 2 << 20

func fileView(ctx context.Context, repo, branch, base, file string) (FileView, error) {
	c, err := changesFor(ctx, repo, branch, base)
	if err != nil {
		return FileView{}, err
	}
	v := FileView{File: file}
	for i := range c.Files {
		if c.Files[i].Path == file {
			v.Change = &c.Files[i]
		}
	}
	if v.Change == nil { // sin cambios: el archivo como está, si es de la rama
		found := false
		for _, p := range c.Tree {
			if p == file {
				found = true
				break
			}
		}
		if !found {
			return FileView{}, errors.New("ese archivo no está en la rama")
		}
		var content string
		if c.Worktree {
			b, err := os.ReadFile(filepath.Join(repo, file))
			if err != nil {
				return FileView{}, err
			}
			content = string(b)
		} else {
			content, _ = gitRaw(ctx, repo, "show", c.to+":"+file)
		}
		v.Binary = strings.IndexByte(content, 0) >= 0
		if v.Binary {
			return v, nil
		}
		if len(content) > maxView {
			content, v.Truncated = content[:maxView], true
		}
		v.Content = content
		return v, nil
	}
	if v.Change.Binary {
		v.Binary = true
		return v, nil
	}
	var diff string
	if v.Change.Untracked {
		// `git diff --no-index` sale con 1 cuando hay diferencias: no es un error
		diff, _ = gitRaw(ctx, repo, "diff", "--no-index", "--no-color", "-U4", "--", "/dev/null", file)
	} else {
		args := []string{"diff", "-M", "--no-color", "-U4", c.from}
		if c.to != "" {
			args = append(args, c.to)
		}
		args = append(args, "--")
		if v.Change.Old != "" {
			args = append(args, v.Change.Old)
		}
		diff, _ = gitRaw(ctx, repo, append(args, file)...)
	}
	if len(diff) > maxView {
		diff, v.Truncated = diff[:maxView], true
	}
	v.Diff = diff
	if !v.Truncated {
		sides(ctx, repo, c, &v)
	}
	return v, nil
}

// sides: el antes y el después enteros de un archivo que cambió. El antes sale de donde se separó de la base (con su
// nombre viejo si se renombró); el después, del working tree si se mira lo sin commitear, o de la rama. Si alguno es
// muy grande o binario no se manda ninguno, y la interfaz se queda con el diff.
func sides(ctx context.Context, repo string, c Changes, v *FileView) {
	before, after := "", ""
	if v.Change.Status != "added" && !v.Change.Untracked {
		old := v.File
		if v.Change.Old != "" {
			old = v.Change.Old
		}
		before, _ = gitRaw(ctx, repo, "show", c.from+":"+old)
	}
	if v.Change.Status != "deleted" {
		if c.to == "" {
			b, err := os.ReadFile(filepath.Join(repo, v.File))
			if err != nil {
				return
			}
			after = string(b)
		} else {
			after, _ = gitRaw(ctx, repo, "show", c.to+":"+v.File)
		}
	}
	if len(before) > maxView || len(after) > maxView || strings.IndexByte(before, 0) >= 0 || strings.IndexByte(after, 0) >= 0 {
		return
	}
	v.Original, v.Content = &before, after
}

// gitRaw: la salida de git tal cual (sin recortar espacios), aunque salga con error.
func gitRaw(ctx context.Context, dir string, args ...string) (string, error) {
	c, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	out, err := gitCmd(c, dir, args...).Output()
	return string(out), err
}
