package main

/* Los archivos que macOS abre con Code (Miguel, 2026-12-18: «que Code sea la predeterminada para abrir archivos de
 * texto, código…»). Un doble clic en el Finder llega a Cockpit, que lleva a Code a `#/open?path=<ruta>`, y Code abre el
 * archivo en una pestaña del editor (src/FileEditor.vue).
 *
 * Cualquier archivo de texto de tu carpeta de usuario (también fuera de los repos), hasta 5 MB. Como las notas, cada
 * lectura trae su versión (la hora de modificación en ns) y guardar con una vieja se niega: si otra app o una sesión de
 * Claude lo cambió mientras lo tenías abierto, no se pisa. Se guarda en el archivo de verdad (si es un enlace, en el que
 * apunta) con sus permisos de siempre. */

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

const fileMax = 5 << 20 // 5 MB

type OpenFile struct {
	Path     string `json:"path"`
	Name     string `json:"name"`
	Size     int64  `json:"size"`
	Modified string `json:"modified"`
	Version  string `json:"version"`
	Content  string `json:"content,omitempty"`
}

var (
	errFileConflict = errors.New("el archivo cambió desde que lo abriste")
	errNotText      = errors.New("no es un archivo de texto")
	errFileTooBig   = fmt.Errorf("pasa de %d MB: Code abre hasta eso", fileMax>>20)
)

func openFileOf(p string, fi os.FileInfo) OpenFile {
	return OpenFile{Path: p, Name: filepath.Base(p), Size: fi.Size(), Modified: fi.ModTime().Format(time.RFC3339),
		Version: strconv.FormatInt(fi.ModTime().UnixNano(), 10)}
}

// filePath valida la ruta: absoluta, dentro de tu carpeta de usuario (también después de seguir los enlaces) y un
// archivo común. Devuelve la ruta como se pidió y la real, que es donde se lee y se escribe.
func filePath(p string) (string, string, error) {
	if p == "" || !filepath.IsAbs(p) {
		return "", "", fmt.Errorf("la ruta tiene que ser absoluta: %q", p)
	}
	p = filepath.Clean(p)
	home, err := os.UserHomeDir()
	if err != nil {
		return "", "", err
	}
	real, err := filepath.EvalSymlinks(p)
	if err != nil {
		return "", "", err
	}
	if homeReal, err := filepath.EvalSymlinks(home); err == nil {
		home = homeReal
	}
	if real != home && !strings.HasPrefix(real, home+string(filepath.Separator)) {
		return "", "", fmt.Errorf("Code sólo abre archivos de tu carpeta de usuario: %s", p)
	}
	fi, err := os.Stat(real)
	if err != nil {
		return "", "", err
	}
	if !fi.Mode().IsRegular() {
		return "", "", fmt.Errorf("no es un archivo: %s", p)
	}
	return p, real, nil
}

// isText: sin bytes nulos y UTF-8 válido (lo que un editor de texto puede mostrar y guardar sin romper).
func isText(b []byte) bool {
	head := b
	if len(head) > 8000 {
		head = head[:8000]
	}
	return !bytes.Contains(head, []byte{0}) && utf8.Valid(b)
}

func readOpenFile(path string) (OpenFile, error) {
	p, real, err := filePath(path)
	if err != nil {
		return OpenFile{}, err
	}
	fi, err := os.Stat(real)
	if err != nil {
		return OpenFile{}, err
	}
	if fi.Size() > fileMax {
		return OpenFile{}, errFileTooBig
	}
	b, err := os.ReadFile(real)
	if err != nil {
		return OpenFile{}, err
	}
	if !isText(b) {
		return OpenFile{}, errNotText
	}
	f := openFileOf(p, fi)
	f.Content = string(b)
	return f, nil
}

// writeOpenFile guarda un archivo que ya existe. Con version (la que se leyó), se niega si cambió desde entonces; sin
// version, pisa. Se escribe a un temporal al lado y se renombra: un corte a mitad no deja el archivo a medias.
func writeOpenFile(path, content, version string) (OpenFile, error) {
	p, real, err := filePath(path)
	if err != nil {
		return OpenFile{}, err
	}
	if len(content) > fileMax {
		return OpenFile{}, errFileTooBig
	}
	fi, err := os.Stat(real)
	if err != nil {
		return OpenFile{}, err
	}
	if version != "" && strconv.FormatInt(fi.ModTime().UnixNano(), 10) != version {
		return openFileOf(p, fi), errFileConflict
	}
	tmp, err := os.CreateTemp(filepath.Dir(real), "."+filepath.Base(real)+".code-*")
	if err != nil {
		return OpenFile{}, err
	}
	_, werr := tmp.WriteString(content)
	cerr := tmp.Close()
	if werr == nil {
		werr = cerr
	}
	if werr == nil {
		werr = os.Chmod(tmp.Name(), fi.Mode().Perm())
	}
	if werr == nil {
		werr = os.Rename(tmp.Name(), real)
	}
	if werr != nil {
		os.Remove(tmp.Name())
		return OpenFile{}, werr
	}
	if fi, err = os.Stat(real); err != nil {
		return OpenFile{}, err
	}
	return openFileOf(p, fi), nil
}

func fileError(w http.ResponseWriter, err error, current *OpenFile) {
	switch {
	case errors.Is(err, os.ErrNotExist):
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "no existe ese archivo"})
	case errors.Is(err, errFileConflict):
		writeJSON(w, http.StatusConflict, map[string]any{"error": err.Error(), "conflict": true, "current": current})
	case errors.Is(err, errFileTooBig):
		writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": err.Error()})
	case errors.Is(err, errNotText):
		writeJSON(w, http.StatusUnsupportedMediaType, map[string]string{"error": err.Error()})
	default:
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
	}
}

// GET /api/fs?path=<ruta absoluta>: el archivo, con su versión.
func (s *server) getOpenFile(w http.ResponseWriter, r *http.Request) {
	f, err := readOpenFile(r.URL.Query().Get("path"))
	if err != nil {
		fileError(w, err, nil)
		return
	}
	writeJSON(w, http.StatusOK, f)
}

// PUT /api/fs ({"path", "content", "version"}; pide X-Repos): lo guarda.
func (s *server) putOpenFile(w http.ResponseWriter, r *http.Request) {
	var body struct{ Path, Content, Version string }
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, fileMax+8192)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "cuerpo no válido: " + err.Error()})
		return
	}
	f, err := writeOpenFile(body.Path, body.Content, body.Version)
	if err != nil {
		fileError(w, err, &f)
		return
	}
	// Lo guardado cambia los +N −N del árbol de la derecha: que el próximo pedido no use los cambios en caché.
	changesCache.Range(func(k, _ any) bool { changesCache.Delete(k); return true })
	writeJSON(w, http.StatusOK, f)
}
