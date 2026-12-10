package review

// LAS CITAS SE COMPRUEBAN SIN MODELO (la práctica de openqodex, 2026-12-10): cada hallazgo trae, como evidencia, unas
// líneas copiadas TAL CUAL del código o de la propuesta, y acá se busca que estén donde el revisor dice (a dos líneas
// de la citada). Un revisor que inventa una línea, o que cree que algo está y no está, queda a la vista antes de que
// el elephant gaste tiempo en él. No es estricto: un hallazgo con la cita mal no se tira, se marca; si la cita está en
// otra línea del mismo archivo, vale y se dice dónde. Lo mismo, más liviano, con las archivo:línea que el elephant
// escribe en sus veredictos: que el archivo exista y la línea no pase el final.

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
)

// Citation: una línea (o unas pocas) copiada del código como evidencia de un hallazgo.
type Citation struct {
	File    string `json:"file"`
	Line    int    `json:"line"`
	Quote   string `json:"quote"`
	Removed bool   `json:"removed"` // la cita es de una línea que el cambio BORRA (Line es la de la base)
}

// EvidenceCheck: lo que dio comprobar las citas de un hallazgo.
type EvidenceCheck struct {
	Status       string   `json:"status"`                 // anchored (todas están) · unanchored (alguna no está) · none (no trae)
	Notes        []string `json:"notes,omitempty"`        // qué no se encontró, o dónde estaba en realidad
	ReasonMisses []string `json:"reasonMisses,omitempty"` // archivo:línea del veredicto que no existen
}

// packageFiles: lo que no es del repo sino de la carpeta de la propuesta.
var packageFiles = map[string]bool{"proposal.md": true, "intent.md": true, "diff.patch": true, "commits.txt": true}

// citer lee lo que se cita: la carpeta de la propuesta, el PR, la base y my-tools.
type citer struct {
	ctx                      context.Context
	repoDir, head, base, pkg string
	myTools                  string
	cache                    map[string][]string
	names                    []string // los archivos del PR y de la base, para resolver una ruta sin carpeta
	extra                    []string // archivos de my-tools que el elephant suele citar por su nombre (la tarea)
	diffRange                string   // el diff que vieron los goldfish: base...head, o sólo lo nuevo en una segunda vuelta
}

func newCiter(ctx context.Context, myTools, repoDir, head, base, pkg string) *citer {
	return &citer{ctx: ctx, myTools: myTools, repoDir: repoDir, head: head, base: base, pkg: pkg, cache: map[string][]string{},
		diffRange: base + "..." + head}
}

// cleanPath: la ruta como la escribió el revisor, sin `files/`, `./` ni `a/`/`b/` del diff.
func cleanPath(p string) string {
	p = strings.TrimSpace(strings.Trim(p, "`"))
	p = strings.TrimPrefix(p, "./")
	p = strings.TrimPrefix(p, "files/")
	p = strings.TrimPrefix(p, "my-tools/") // el elephant a veces antepone el repo a lo de my-tools
	if strings.HasPrefix(p, "a/") || strings.HasPrefix(p, "b/") {
		p = p[2:]
	}
	return p
}

// lines: el archivo en la versión pedida (head o base), partido en líneas; nil si no existe.
func (c *citer) lines(file, ref string) []string {
	key := ref + "\x00" + file
	if ls, ok := c.cache[key]; ok {
		return ls
	}
	var raw []byte
	switch {
	case packageFiles[file] && c.pkg != "":
		raw, _ = os.ReadFile(filepath.Join(c.pkg, file))
	default:
		out, err := exec.CommandContext(c.ctx, "git", "-C", c.repoDir, "show", ref+":"+file).Output()
		if err == nil {
			raw = out
		} else if c.myTools != "" && !strings.Contains(file, "..") {
			// el elephant cita también lo de my-tools (las trampas, knowledge, la tarea)
			raw, _ = os.ReadFile(filepath.Join(c.myTools, file))
		}
	}
	var ls []string
	if raw != nil {
		ls = strings.Split(strings.TrimSuffix(string(raw), "\n"), "\n")
	}
	c.cache[key] = ls
	return ls
}

// resolve: una ruta sin carpeta («DeviceSwapService.php») a la única del PR o de la base que termina así.
func (c *citer) resolve(file string) string {
	// una ruta absoluta: de la carpeta de la propuesta, del clon o de my-tools, se pasa a relativa
	if filepath.IsAbs(file) {
		for _, root := range []string{c.pkg, c.repoDir, c.myTools} {
			if rel, err := filepath.Rel(root, file); root != "" && err == nil && !strings.HasPrefix(rel, "..") {
				return cleanPath(filepath.ToSlash(rel))
			}
		}
		return file
	}
	if packageFiles[file] || c.lines(file, c.head) != nil || c.lines(file, c.base) != nil {
		return file
	}
	for _, x := range c.extra {
		if x == file || strings.HasSuffix(x, "/"+file) {
			return x
		}
	}
	if c.names == nil {
		for _, ref := range []string{c.head, c.base} {
			out, _ := exec.CommandContext(c.ctx, "git", "-C", c.repoDir, "ls-tree", "-r", "--name-only", ref).Output()
			c.names = append(c.names, strings.Split(string(out), "\n")...)
		}
	}
	match := ""
	for _, n := range c.names {
		if n == file || strings.HasSuffix(n, "/"+file) {
			if match != "" && match != n {
				return file // más de uno: no se adivina
			}
			match = n
		}
	}
	if match == "" {
		return file
	}
	return match
}

// normal: el texto con los espacios juntados, para comparar sin que importe la sangría.
func normal(s string) string { return strings.Join(strings.Fields(s), " ") }

// quotePieces: la cita en pedazos que tienen que estar todos (un «…» del revisor corta la cita en dos), y la misma
// sin los «+»/«-» del diff al principio de cada línea.
func quotePieces(q string) [][]string {
	split := func(s string) []string {
		s = strings.ReplaceAll(s, "...", "…")
		var out []string
		for _, p := range strings.Split(s, "…") {
			if p = normal(p); p != "" {
				out = append(out, p)
			}
		}
		return out
	}
	var stripped []string
	for _, l := range strings.Split(q, "\n") {
		t := strings.TrimLeft(l, " \t")
		if strings.HasPrefix(t, "+") || strings.HasPrefix(t, "-") {
			t = t[1:]
		}
		stripped = append(stripped, t)
	}
	return [][]string{split(q), split(strings.Join(stripped, "\n"))}
}

// inText: si todos los pedazos están en el texto.
func inText(text string, pieces []string) bool {
	if len(pieces) == 0 {
		return false
	}
	for _, p := range pieces {
		if !strings.Contains(text, p) {
			return false
		}
	}
	return true
}

// find: dónde está la cita en las líneas. near=true si está a dos de `line`; si no, la primera línea donde aparece
// (0 si no está).
func find(ls []string, line int, quote string) (near bool, at int) {
	span := strings.Count(strings.TrimSpace(quote), "\n") + 1
	window := func(from, to int) string {
		from, to = max(from, 0), min(to, len(ls))
		if from >= to {
			return ""
		}
		return normal(strings.Join(ls[from:to], " "))
	}
	for _, pieces := range quotePieces(quote) {
		if line > 0 && inText(window(line-3, line+1+span), pieces) {
			return true, line
		}
	}
	for _, pieces := range quotePieces(quote) {
		for i := range ls {
			if inText(window(i, i+span), pieces) {
				return false, i + 1
			}
		}
	}
	return false, 0
}

// removedLines: las líneas que el cambio borra de un archivo, con su número en la base.
func (c *citer) removedLines(file string) map[int]string {
	out, err := exec.CommandContext(c.ctx, "git", "-C", c.repoDir, "diff", "--no-color", "-U0", c.diffRange, "--", file).Output()
	if err != nil {
		return nil
	}
	reHunk := regexp.MustCompile(`^@@ -(\d+)`)
	got, old := map[int]string{}, 0
	for _, row := range strings.Split(string(out), "\n") {
		if m := reHunk.FindStringSubmatch(row); m != nil {
			old, _ = strconv.Atoi(m[1])
			continue
		}
		if old > 0 && strings.HasPrefix(row, "-") && !strings.HasPrefix(row, "---") {
			got[old] = row[1:]
			old++
		}
	}
	return got
}

// check: «» si la cita está donde dice; si no, qué pasó. moved es la línea donde sí estaba (0 si no estaba).
func (c *citer) check(ct Citation) (problem string, moved int) {
	file := c.resolve(cleanPath(ct.File))
	at := fmt.Sprintf("%s:%d", file, ct.Line)
	if normal(ct.Quote) == "" {
		return at + ": la cita está vacía", 0
	}
	if ct.Removed {
		rm := c.removedLines(file)
		for _, pieces := range quotePieces(ct.Quote) {
			near := make([]string, 0, 5)
			for n := ct.Line - 2; n <= ct.Line+2; n++ {
				if l, ok := rm[n]; ok {
					near = append(near, l)
				}
			}
			if inText(normal(strings.Join(near, " ")), pieces) {
				return "", 0
			}
			first := 0
			for n, l := range rm {
				if inText(normal(l), pieces) && (first == 0 || n < first) {
					first = n
				}
			}
			if first > 0 {
				return "", first
			}
		}
		return at + " (borrada): la cita no está entre las líneas que el cambio borra", 0
	}
	ls := c.lines(file, c.head)
	if ls == nil && packageFiles[file] {
		return file + ": no está en la carpeta de la propuesta", 0
	}
	if ls == nil {
		ls = c.lines(file, c.base) // un archivo que el PR borra se cita como estaba
	}
	if ls == nil {
		return at + ": el archivo no existe en el PR ni en la base", 0
	}
	if near, line := find(ls, ct.Line, ct.Quote); near {
		return "", 0
	} else if line > 0 {
		return "", line
	}
	if ct.Line > len(ls) {
		return fmt.Sprintf("%s: la línea pasa el final (el archivo tiene %d) y la cita no está", at, len(ls)), 0
	}
	return at + ": la cita no está en el archivo", 0
}

// CheckEvidence comprueba las citas de cada hallazgo y deja el resultado en f.Check. Devuelve cuántos quedaron sin
// anclar.
func (c *citer) CheckEvidence(fs []Finding) int {
	bad := 0
	for i := range fs {
		f := &fs[i]
		if len(f.Evidence) == 0 {
			f.Check = &EvidenceCheck{Status: "none"}
			continue
		}
		ch := &EvidenceCheck{Status: "anchored"}
		for _, ct := range f.Evidence {
			problem, moved := c.check(ct)
			switch {
			case problem != "":
				ch.Status = "unanchored"
				ch.Notes = append(ch.Notes, problem)
			case moved > 0:
				ch.Notes = append(ch.Notes, fmt.Sprintf("la cita de %s:%d está en la línea %d", cleanPath(ct.File), ct.Line, moved))
				// la línea del hallazgo sigue a su cita, si era la misma
				if cleanPath(ct.File) == cleanPath(f.File) && ct.Line == f.Line {
					f.Line = moved
				}
			}
		}
		if ch.Status == "unanchored" {
			bad++
		}
		f.Check = ch
	}
	return bad
}

// reCite: un archivo:línea escrito en prosa (`ruta/Archivo.php:123`, también dentro de `ref:ruta:123`).
var reCite = regexp.MustCompile(`(/?[A-Za-z0-9_][A-Za-z0-9_./-]*\.[A-Za-z]{1,6}):(\d+)`)

// CheckReasons: las archivo:línea de los veredictos, que existan (el archivo en el PR, la base o my-tools, y la
// línea antes del final). No se compara el contenido: la prosa no copia la línea.
func (c *citer) CheckReasons(fs []Finding) int {
	bad := 0
	for i := range fs {
		f := &fs[i]
		seen := map[string]bool{}
		var misses []string
		for _, m := range reCite.FindAllStringSubmatch(f.Reason, -1) {
			if seen[m[0]] {
				continue
			}
			seen[m[0]] = true
			file := c.resolve(cleanPath(m[1]))
			n, _ := strconv.Atoi(m[2])
			head, base := c.lines(file, c.head), c.lines(file, c.base)
			switch {
			case head == nil && base == nil && !strings.Contains(file, "/"):
				// un nombre suelto que no está en el PR, la base ni la tarea: la prosa abrevia, no se adivina
			case head == nil && base == nil:
				misses = append(misses, m[0]+": el archivo no existe")
			case n > max(len(head), len(base)):
				misses = append(misses, fmt.Sprintf("%s: la línea pasa el final (%d)", m[0], max(len(head), len(base))))
			}
		}
		if len(misses) == 0 {
			continue
		}
		bad++
		if f.Check == nil {
			f.Check = &EvidenceCheck{Status: "none"}
		}
		f.Check.ReasonMisses = misses
	}
	return bad
}
