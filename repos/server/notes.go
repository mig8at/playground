package main

/* Las notas de Muelle (Miguel, 2026-12-14: «pestañas para crear archivos, en una carpeta en Muelle»; por ahora notas,
 * más adelante quizá scripts para correr en la consola). Archivos de texto sueltos en repos/.data/notes, FUERA de git:
 * son borradores y es fácil que alguno termine con un token o un dato de un cliente.
 *
 * Una nota es un archivo de esa carpeta, sin subcarpetas. Un nombre sin extensión se guarda como .md. Cada lectura
 * devuelve su versión (la hora de modificación en ns): quien guarda manda la que leyó y, si el archivo cambió desde
 * entonces (lo escribió la consola, otra ventana), se niega con la versión de ahora en vez de pisarlo. */

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

const noteMax = 1 << 20 // 1 MB: es una nota, no un volcado

type Note struct {
	Name     string `json:"name"`
	Size     int64  `json:"size"`
	Modified string `json:"modified"`
	Version  string `json:"version"`
	Content  string `json:"content,omitempty"`
}

type notes struct{ dir string }

var (
	errNoteExists   = errors.New("ya hay una nota con ese nombre")
	errNoteConflict = errors.New("la nota cambió desde que la abriste")
	reNoteName      = regexp.MustCompile(`^[\p{L}\p{N}][\p{L}\p{N} ._()-]*$`)
)

// noteName valida el nombre (sin carpetas ni archivos ocultos) y le pone .md si no trae extensión.
func noteName(name string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" || len(name) > 120 || !reNoteName.MatchString(name) || strings.Contains(name, "..") {
		return "", fmt.Errorf("nombre no válido: %q (letras, números, espacios, . _ ( ) -, sin carpetas)", name)
	}
	if filepath.Ext(name) == "" {
		name += ".md"
	}
	return name, nil
}

func noteOf(name string, fi os.FileInfo) Note {
	return Note{Name: name, Size: fi.Size(), Modified: fi.ModTime().Format(time.RFC3339),
		Version: strconv.FormatInt(fi.ModTime().UnixNano(), 10)}
}

// list: las notas, la última modificada primero.
func (n *notes) list() ([]Note, error) {
	entries, err := os.ReadDir(n.dir)
	if errors.Is(err, os.ErrNotExist) {
		return []Note{}, nil
	}
	if err != nil {
		return nil, err
	}
	out := []Note{}
	for _, e := range entries {
		if e.IsDir() || strings.HasPrefix(e.Name(), ".") {
			continue
		}
		fi, err := e.Info()
		if err != nil {
			continue
		}
		out = append(out, noteOf(e.Name(), fi))
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Modified > out[j].Modified })
	return out, nil
}

func (n *notes) path(name string) (string, string, error) {
	clean, err := noteName(name)
	if err != nil {
		return "", "", err
	}
	return clean, filepath.Join(n.dir, clean), nil
}

func (n *notes) read(name string) (Note, error) {
	clean, p, err := n.path(name)
	if err != nil {
		return Note{}, err
	}
	fi, err := os.Stat(p)
	if err != nil {
		return Note{}, err
	}
	b, err := os.ReadFile(p)
	if err != nil {
		return Note{}, err
	}
	nt := noteOf(clean, fi)
	nt.Content = string(b)
	return nt, nil
}

// create: una nota nueva; se niega si ya existe.
func (n *notes) create(name, content string) (Note, error) {
	_, p, err := n.path(name)
	if err != nil {
		return Note{}, err
	}
	if _, err := os.Stat(p); err == nil {
		return Note{}, errNoteExists
	}
	return n.write(name, content, "")
}

// write guarda la nota. Con version (la que se leyó), se niega si el archivo cambió desde entonces; sin version, pisa.
func (n *notes) write(name, content, version string) (Note, error) {
	clean, p, err := n.path(name)
	if err != nil {
		return Note{}, err
	}
	if len(content) > noteMax {
		return Note{}, fmt.Errorf("la nota pasa de %d KB", noteMax>>10)
	}
	if version != "" {
		if fi, err := os.Stat(p); err == nil && strconv.FormatInt(fi.ModTime().UnixNano(), 10) != version {
			return noteOf(clean, fi), errNoteConflict
		}
	}
	if err := os.MkdirAll(n.dir, 0o755); err != nil {
		return Note{}, err
	}
	tmp, err := os.CreateTemp(n.dir, ".tmp-*")
	if err != nil {
		return Note{}, err
	}
	if _, err := tmp.WriteString(content); err != nil {
		tmp.Close()
		os.Remove(tmp.Name())
		return Note{}, err
	}
	tmp.Close()
	if err := os.Rename(tmp.Name(), p); err != nil {
		os.Remove(tmp.Name())
		return Note{}, err
	}
	fi, err := os.Stat(p)
	if err != nil {
		return Note{}, err
	}
	return noteOf(clean, fi), nil
}

func (n *notes) rename(name, to string) (Note, error) {
	_, from, err := n.path(name)
	if err != nil {
		return Note{}, err
	}
	clean, dest, err := n.path(to)
	if err != nil {
		return Note{}, err
	}
	if _, err := os.Stat(from); err != nil {
		return Note{}, err
	}
	if _, err := os.Stat(dest); err == nil {
		return Note{}, errNoteExists
	}
	if err := os.Rename(from, dest); err != nil {
		return Note{}, err
	}
	fi, err := os.Stat(dest)
	if err != nil {
		return Note{}, err
	}
	return noteOf(clean, fi), nil
}

// remove no borra: la mueve a .trash/ con la hora (fuera de git no hay otra copia). Se recupera a mano desde ahí.
func (n *notes) remove(name string) error {
	clean, p, err := n.path(name)
	if err != nil {
		return err
	}
	if _, err := os.Stat(p); err != nil {
		return err
	}
	trash := filepath.Join(n.dir, ".trash")
	if err := os.MkdirAll(trash, 0o755); err != nil {
		return err
	}
	ext := filepath.Ext(clean)
	return os.Rename(p, filepath.Join(trash, strings.TrimSuffix(clean, ext)+"."+time.Now().Format("2006-01-02_15-04-05")+ext))
}
