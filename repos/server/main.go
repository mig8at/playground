// Code: los repos de la Mac como los quiere ver Miguel (2026-12-10), sin la mezcla de VS Code o Antigravity.
//
// A la izquierda, los repos de ~/Desktop/CREDITOP/github (y my-tools) con su base, tus ramas y PRs; a la derecha lo
// que cambió la rama elegida y en el editor su diff. Ni las copias (worktrees) ni los clones de knowledge
// (~/Desktop/CREDITOP/main-clones) se listan. Abajo, la consola: shells de verdad, en pestañas.
// Poner al día, traer y cambiar de base se hacen por consola: `bin/repos` (cli.go, en este mismo binario).
//
// Lo que hay que saber antes de tocarlo:
//
//   - Leer el estado no toca nada ni sale a la red: `git status` con GIT_OPTIONAL_LOCKS=0 (git.go). Hablan con GitHub
//     POST /api/fetch (`git fetch`, no toca el working tree; sin botón desde el 2026-12-11, queda para curl) y «Poner al
//     día» (POST /api/update, el botón de recargar: fetch y, si sólo le faltan commits, avance rápido de la rama; nunca
//     mezcla ni reescribe).
//   - La consola es una shell con TUS permisos: por eso la API exige Host localhost (contra DNS rebinding), el websocket
//     rechaza otro origen y lo que crea o cierra una shell pide la cabecera X-Repos (una página cualquiera no la puede
//     mandar sin preflight).
//
// La API (:5281) la sirve este proceso; la interfaz (:5280) es Vite con proxy a /api (también el websocket).
package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"sync"
	"syscall"
	"time"
)

type server struct {
	scanner  *scanner
	home     string      // donde arranca la consola: my-tools
	consoles *termClient // las consolas, en el anfitrión aparte (term_host.go)
	notes    *notes      // repos/.data/notes: las notas del editor (notes.go)

	mu   sync.Mutex
	last *Scan
}

func main() {
	// La consola (cli.go): `repos list|show|changes|…`. Va antes de los flags del servidor y no arranca nada.
	if len(os.Args) > 1 && os.Args[1] == "term-host" {
		termHostMain(os.Args[2:]) // el anfitrión de las consolas (term_host.go)
		return
	}
	cliMain()
	serve := flag.String("serve", "127.0.0.1:5281", "host:puerto de la API")
	root := flag.String("root", "", "la carpeta de los repos (por defecto ~/Desktop/CREDITOP/github)")
	ignored := flag.String("ignored", "", "la carpeta que NO se lista (por defecto ~/Desktop/CREDITOP/main-clones)")
	termSock := flag.String("term-sock", defaultTermSock(), "el socket del anfitrión de las consolas (una copia de prueba usa otro)")
	flag.Parse()

	home, _ := os.UserHomeDir()
	creditop := filepath.Join(home, "Desktop", "CREDITOP")
	if *root == "" {
		*root = filepath.Join(creditop, "github")
	}
	if *ignored == "" {
		*ignored = filepath.Join(creditop, "main-clones")
	}
	// Se arranca desde la raíz de my-tools (`cd .. && go run ./repos/server`).
	cwd, _ := os.Getwd()
	mytools := cwd
	if out, err := gitOut(context.Background(), cwd, "rev-parse", "--show-toplevel"); err == nil && out != "" {
		mytools = out
	}

	s := &server{scanner: &scanner{root: *root, extra: []string{mytools}, ignored: *ignored, bases: filepath.Join(mytools, "repos", "bases.json"),
		prs:     newPRStore(filepath.Join(home, ".cache", "my-tools", "repos-prs.json")),
		tickets: &tickets{tasksDir: filepath.Join(mytools, "tablero", "tasks"), jira: newJiraStore()}}, home: mytools,
		consoles: newTermClient(*termSock, filepath.Join(mytools, "repos", "shell"), filepath.Join(mytools, "repos")),
		notes:    &notes{dir: filepath.Join(mytools, "repos", ".data", "notes")}}

	ln, err := net.Listen("tcp", *serve)
	if err != nil {
		log.Fatal(err)
	}
	srv := &http.Server{Handler: s.routes(), ReadHeaderTimeout: 10 * time.Second}
	go func() {
		sig := make(chan os.Signal, 1)
		signal.Notify(sig, syscall.SIGINT, syscall.SIGTERM)
		<-sig
		// Las consolas NO se cierran: viven en el anfitrión y la interfaz se reengancha cuando este servidor vuelve.
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		_ = srv.Shutdown(ctx)
	}()
	log.Printf("repos: API en http://%s · repos de %s · consola en %s", *serve, *root, mytools)
	if err := srv.Serve(ln); err != nil && err != http.ErrServerClosed {
		log.Fatal(err)
	}
}

func (s *server) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/repos", s.getRepos)
	mux.HandleFunc("POST /api/fetch", s.postFetch)
	mux.HandleFunc("POST /api/update", s.postUpdate)
	mux.HandleFunc("GET /api/guide", s.getGuide)
	mux.HandleFunc("POST /api/base", s.postBase)
	mux.HandleFunc("GET /api/changes", s.getChanges)
	mux.HandleFunc("GET /api/branch", s.getBranchPlan)
	mux.HandleFunc("DELETE /api/branch", s.deleteBranchHandler)
	mux.HandleFunc("POST /api/pr/close", s.postClosePR)
	mux.HandleFunc("GET /api/file", s.getFile)
	mux.HandleFunc("GET /api/jira", s.getJira)
	mux.HandleFunc("GET /api/fs", s.getOpenFile)
	mux.HandleFunc("PUT /api/fs", s.putOpenFile)
	mux.HandleFunc("GET /api/notes", s.getNotes)
	mux.HandleFunc("POST /api/notes", s.postNote)
	mux.HandleFunc("GET /api/notes/{name}", s.getNote)
	mux.HandleFunc("PUT /api/notes/{name}", s.putNote)
	mux.HandleFunc("POST /api/notes/{name}/rename", s.renameNote)
	mux.HandleFunc("DELETE /api/notes/{name}", s.deleteNote)
	mux.HandleFunc("GET /api/terms", s.getTerms)
	mux.HandleFunc("POST /api/terms", s.postTerm)
	mux.HandleFunc("DELETE /api/terms/{id}", s.deleteTerm)
	mux.HandleFunc("GET /api/terms/{id}/ws", s.attachTerm)
	return onlyLocal(mux)
}

// onlyLocal: sólo la atiende quien la llama por localhost; y lo que cambia algo pide X-Repos.
func onlyLocal(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		host := r.Host
		if h, _, err := net.SplitHostPort(host); err == nil {
			host = h
		}
		if host != "localhost" && host != "127.0.0.1" {
			http.Error(w, "sólo localhost", http.StatusForbidden)
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead && r.Header.Get("X-Repos") != "1" {
			http.Error(w, "falta X-Repos", http.StatusForbidden)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

// getRepos: el último escaneo si tiene menos de 5 s (dos pestañas que preguntan a la vez no escanean dos veces).
func (s *server) getRepos(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	last := s.last
	s.mu.Unlock()
	if last != nil && r.URL.Query().Get("fresh") == "" {
		if t, err := time.Parse(time.RFC3339, last.ScannedAt); err == nil && time.Since(t) < 5*time.Second {
			writeJSON(w, http.StatusOK, last)
			return
		}
	}
	scan := s.scanner.scan(r.Context())
	s.mu.Lock()
	s.last = &scan
	s.mu.Unlock()
	writeJSON(w, http.StatusOK, scan)
}

// postFetch trae origin de un repo ({"path": …}) o de todos (sin path).
func (s *server) postFetch(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Path string `json:"path"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	targets := s.targets(body.Path)
	if body.Path != "" && len(targets) == 0 {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "no es uno de los repos de la lista"})
		return
	}
	errs := map[string]string{}
	var mu sync.Mutex
	var wg sync.WaitGroup
	sem := make(chan struct{}, 6)
	for _, c := range targets {
		wg.Add(1)
		go func(c string) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			if err := fetch(r.Context(), c); err != nil {
				mu.Lock()
				errs[filepath.Base(c)] = err.Error()
				mu.Unlock()
			}
		}(c)
	}
	wg.Wait()
	if s.scanner.prs != nil && body.Path == "" {
		s.scanner.prs.refreshOpen() // «Traer de GitHub» trae también tus PRs abiertos
	}
	s.mu.Lock()
	s.last = nil
	s.mu.Unlock()
	writeJSON(w, http.StatusOK, map[string]any{"fetched": len(targets) - len(errs), "errors": errs})
}

// targets: el repo pedido, si es uno de la lista (nada fuera de ella se toca), o todos sin path.
func (s *server) targets(path string) []string {
	var out []string
	for _, c := range s.scanner.clones() {
		if path == "" || c == path {
			out = append(out, c)
		}
	}
	return out
}

// postUpdate pone al día un repo ({"path": …}) o todos (sin path, el botón de recargar): por cada uno, qué pasó
// (git.go, update). Todos usa updateClean, que no mueve un repo con cambios sin commitear, y trae también tus PRs
// abiertos. De a 4 (updateMany), lo mismo que `repos update --all`.
func (s *server) postUpdate(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Path string `json:"path"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	targets := s.targets(body.Path)
	if body.Path != "" && len(targets) == 0 {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "no es uno de los repos de la lista"})
		return
	}
	fn := update
	if body.Path == "" {
		fn = updateClean
	}
	results := updateMany(r.Context(), targets, fn)
	if s.scanner.prs != nil && body.Path == "" {
		s.scanner.prs.refreshOpen()
	}
	s.mu.Lock()
	s.last = nil
	s.mu.Unlock()
	writeJSON(w, http.StatusOK, map[string]any{"results": results})
}

// getGuide: el estado recién leído de UN repo y la guía del editor (guide.go). ?fetch=1 lo trae antes de GitHub.
func (s *server) getGuide(w http.ResponseWriter, r *http.Request) {
	path := r.URL.Query().Get("path")
	if path == "" || len(s.targets(path)) == 0 {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "no es uno de los repos de la lista"})
		return
	}
	fetchErr := ""
	if r.URL.Query().Get("fetch") == "1" {
		if err := fetch(r.Context(), path); err != nil {
			fetchErr = err.Error()
		}
	}
	rm, f := meta(r.Context(), path)
	repo := Repo{Name: filepath.Base(path), Path: path, Remote: rm, Fetched: f}
	status(r.Context(), &repo)
	writeJSON(w, http.StatusOK, map[string]any{"repo": repo, "guide": guide(r.Context(), repo), "fetch_error": fetchErr})
}

func (s *server) getTerms(w http.ResponseWriter, r *http.Request) {
	out, err := s.consoles.list(r.Context())
	if err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"home": s.home, "terms": out})
}

func (s *server) postTerm(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Cwd        string `json:"cwd"`
		Cols, Rows int
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	t, err := s.consoles.create(r.Context(), cleanCwd(body.Cwd, s.home), body.Cols, body.Rows)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, t)
}

func (s *server) deleteTerm(w http.ResponseWriter, r *http.Request) {
	ok, err := s.consoles.close(r.Context(), r.PathValue("id"))
	if err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
		return
	}
	if !ok {
		http.NotFound(w, r)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *server) attachTerm(w http.ResponseWriter, r *http.Request) {
	s.consoles.proxy(w, r, r.PathValue("id"))
}

// postBase: el selector de base de la fila. Cambia el repo a esa base y la pone al día (switchBase), sólo si es una de
// las de bases.json para ese repo.
func (s *server) postBase(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Path string `json:"path"`
		Base string `json:"base"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	if body.Path == "" || len(s.targets(body.Path)) == 0 {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "no es uno de los repos de la lista"})
		return
	}
	if !contains(loadBases(s.scanner.bases).forRepo(filepath.Base(body.Path)), body.Base) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": body.Base + " no es una base de este repo (repos/bases.json)"})
		return
	}
	u := switchBase(r.Context(), body.Path, body.Base)
	s.mu.Lock()
	s.last = nil
	s.mu.Unlock()
	writeJSON(w, http.StatusOK, map[string]any{"result": u})
}

// getJira: el issue de Jira de una rama, con su descripción (?key=CORE-654). La pestaña de la barra derecha.
func (s *server) getJira(w http.ResponseWriter, r *http.Request) {
	key := strings.ToUpper(r.URL.Query().Get("key"))
	if !reIssueKey.MatchString(key) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "no es una clave de Jira"})
		return
	}
	if s.scanner.tickets == nil || s.scanner.tickets.jira == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "faltan las credenciales de Atlassian en connectors/.env"})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	v, err := s.scanner.tickets.jira.detail(ctx, key)
	switch {
	case errors.Is(err, os.ErrNotExist):
		writeJSON(w, http.StatusNotFound, map[string]string{"error": key + " no existe en Jira, o no lo podés ver"})
	case err != nil:
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "Jira no contestó: " + err.Error()})
	default:
		writeJSON(w, http.StatusOK, v)
	}
}

// branchPlan: lo que borraría la caneca de una rama (?path=&branch=), o por qué no se puede.
func (s *server) branchPlan(r *http.Request) (DeletePlan, int, error) {
	q := r.URL.Query()
	path, branch := q.Get("path"), q.Get("branch")
	if path == "" || len(s.targets(path)) == 0 {
		return DeletePlan{}, http.StatusNotFound, errors.New("no es uno de los repos de la lista")
	}
	repo := Repo{Name: filepath.Base(path), Path: path, Remote: remoteURL(r.Context(), path)}
	var prs []PR
	if s.scanner.prs != nil {
		prs = s.scanner.prs.get().Open[prKey(repo.Remote)]
	}
	p, err := planDelete(r.Context(), repo, branch, loadBases(s.scanner.bases).Me, prs)
	if err != nil {
		return p, http.StatusConflict, err
	}
	return p, http.StatusOK, nil
}

// refusalJSON: el error y, si es un «no se puede borrar», el motivo y la carpeta, para que la interfaz lo diga en español.
func refusalJSON(err error) map[string]any {
	out := map[string]any{"error": err.Error()}
	var rf *deleteRefusal
	if errors.As(err, &rf) {
		out["reason"], out["worktree"], out["here"] = rf.Reason, rf.Worktree, rf.Here
	}
	return out
}

func (s *server) getBranchPlan(w http.ResponseWriter, r *http.Request) {
	p, code, err := s.branchPlan(r)
	if err != nil {
		writeJSON(w, code, refusalJSON(err))
		return
	}
	writeJSON(w, http.StatusOK, p)
}

// deleteBranchHandler: la caneca. Vuelve a decidir qué borrar (no confía en lo que mostró la interfaz) y lo borra.
func (s *server) deleteBranchHandler(w http.ResponseWriter, r *http.Request) {
	p, code, err := s.branchPlan(r)
	if err != nil {
		writeJSON(w, code, refusalJSON(err))
		return
	}
	it := deleteBranch(r.Context(), p)
	s.mu.Lock()
	s.last = nil
	s.mu.Unlock()
	if s.scanner.prs != nil && it.PR != nil {
		go s.scanner.prs.refreshOpen()
	}
	writeJSON(w, http.StatusOK, it)
}

// postClosePR: el círculo tachado. Cierra tu PR abierto de esa rama; la rama queda.
func (s *server) postClosePR(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Path   string `json:"path"`
		Branch string `json:"branch"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	if body.Path == "" || len(s.targets(body.Path)) == 0 {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "no es uno de los repos de la lista"})
		return
	}
	remote := remoteURL(r.Context(), body.Path)
	var prs []PR
	if s.scanner.prs != nil {
		prs = s.scanner.prs.get().Open[prKey(remote)]
	}
	pr, ok := openPRFor(prs, body.Branch)
	if !ok {
		writeJSON(w, http.StatusConflict, map[string]string{"error": "no tiene un PR tuyo abierto"})
		return
	}
	if err := closePR(r.Context(), remote, pr); err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
		return
	}
	s.scanner.prs.refreshOpen()
	s.mu.Lock()
	s.last = nil
	s.mu.Unlock()
	writeJSON(w, http.StatusOK, pr)
}

// getChanges: los archivos que cambió una rama (o lo sin commitear, si el repo está en su base) y el árbol del repo.
func (s *server) getChanges(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	path := q.Get("path")
	if path == "" || len(s.targets(path)) == 0 {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "no es uno de los repos de la lista"})
		return
	}
	c, err := changesFor(r.Context(), path, q.Get("branch"), q.Get("base"))
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, c)
}

// getFile: el diff de un archivo de esos cambios, o el archivo entero si no cambió. Sólo archivos de la rama.
func (s *server) getFile(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	path := q.Get("path")
	if path == "" || len(s.targets(path)) == 0 {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "no es uno de los repos de la lista"})
		return
	}
	v, err := fileView(r.Context(), path, q.Get("branch"), q.Get("base"), q.Get("file"))
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, v)
}

/* ── Las notas (notes.go) ── */

// noteError: el código de cada error de las notas.
func noteError(w http.ResponseWriter, err error, current *Note) {
	switch {
	case errors.Is(err, os.ErrNotExist):
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "no existe esa nota"})
	case errors.Is(err, errNoteExists):
		writeJSON(w, http.StatusConflict, map[string]string{"error": err.Error()})
	case errors.Is(err, errNoteConflict):
		writeJSON(w, http.StatusConflict, map[string]any{"error": err.Error(), "conflict": true, "current": current})
	default:
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
	}
}

func (s *server) getNotes(w http.ResponseWriter, r *http.Request) {
	list, err := s.notes.list()
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"dir": s.notes.dir, "notes": list})
}

func (s *server) getNote(w http.ResponseWriter, r *http.Request) {
	n, err := s.notes.read(r.PathValue("name"))
	if err != nil {
		noteError(w, err, nil)
		return
	}
	writeJSON(w, http.StatusOK, n)
}

// postNote crea una nota ({"name", "content"}); se niega si ya existe.
func (s *server) postNote(w http.ResponseWriter, r *http.Request) {
	var body struct{ Name, Content string }
	_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, noteMax+4096)).Decode(&body)
	n, err := s.notes.create(body.Name, body.Content)
	if err != nil {
		noteError(w, err, nil)
		return
	}
	writeJSON(w, http.StatusOK, n)
}

// putNote guarda ({"content", "version"}): con la versión que se leyó, se niega si el archivo cambió desde entonces.
func (s *server) putNote(w http.ResponseWriter, r *http.Request) {
	var body struct{ Content, Version string }
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, noteMax+4096)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "cuerpo no válido: " + err.Error()})
		return
	}
	n, err := s.notes.write(r.PathValue("name"), body.Content, body.Version)
	if err != nil {
		noteError(w, err, &n)
		return
	}
	writeJSON(w, http.StatusOK, n)
}

func (s *server) renameNote(w http.ResponseWriter, r *http.Request) {
	var body struct{ To string }
	_ = json.NewDecoder(r.Body).Decode(&body)
	n, err := s.notes.rename(r.PathValue("name"), body.To)
	if err != nil {
		noteError(w, err, nil)
		return
	}
	writeJSON(w, http.StatusOK, n)
}

func (s *server) deleteNote(w http.ResponseWriter, r *http.Request) {
	if err := s.notes.remove(r.PathValue("name")); err != nil {
		noteError(w, err, nil)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
