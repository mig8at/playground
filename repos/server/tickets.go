package main

/* La tarea de cada rama (Miguel, 2026-12-10: «al pie del número del PR, la tarea asociada en Jira»).
 *
 * De dónde sale, en orden:
 *   1. una clave de Jira en el nombre de la rama (`feat/CORE-654-…`, `feat/core-801-…`);
 *   2. una clave en el título de su PR («… (CORE-689)»);
 *   3. la tarea del tablero que la declara en `ramas:` (la misma regla que el tablero: el patrón es una subcadena del
 *      nombre y `repo:patrón` busca sólo en ese repo); si la tarea tiene `jira:`, su primera clave.
 * Si no hay clave pero sí tarea, se muestra la tarea (un clic la abre en el tablero). Medido el 2026-12-10: de 6 ramas
 * visibles, 2 traían la clave en el nombre; la de pagos en caja sólo tenía tarea (sin `jira:`).
 *
 * El título y el estado del issue salen de Jira (connectors/atlassian), en UNA consulta por todas las claves que no
 * están en caché, de fondo: el escaneo nunca espera a Jira. Se vuelven a pedir a los 10 minutos. Si Jira no contesta,
 * queda la clave sola, que igual lleva al issue. */

import (
	"bufio"
	"context"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"creditop/my-tools/connectors/atlassian"
)

// JiraRef: el issue de una rama.
type JiraRef struct {
	Key     string `json:"key"`
	URL     string `json:"url,omitempty"`
	Summary string `json:"summary,omitempty"`
	Status  string `json:"status,omitempty"`
	From    string `json:"from"` // name · pr · task: de dónde salió la clave
}

// TaskRef: la tarea del tablero que declara la rama en `ramas:`.
type TaskRef struct {
	Slug  string `json:"slug"`
	ID    int    `json:"id,omitempty"`
	Title string `json:"title"`
}

// task: lo que hace falta de una tarea del tablero.
type task struct {
	TaskRef
	jira     []string
	patterns []taskPattern
}

type taskPattern struct{ repo, fragment string }

// jiraProjects: los proyectos de Jira cuyas claves se buscan en nombres y títulos. Sólo éstos: una forma suelta
// («utf-8», «tempo-2») no es una clave.
var jiraProjects = []string{"CORE", "CRED", "QC"}

var reJiraKey = regexp.MustCompile(`(?i)(?:^|[^A-Za-z0-9])((?:` + strings.Join(jiraProjects, "|") + `)-[0-9]+)(?:[^0-9]|$)`)

// jiraKeyIn: la primera clave de Jira del texto, en mayúsculas («» si no hay).
func jiraKeyIn(s string) string {
	if m := reJiraKey.FindStringSubmatch(s); m != nil {
		return strings.ToUpper(m[1])
	}
	return ""
}

// loadTasks lee el frontmatter de tablero/tasks/*/task.md: las que no están archivadas y declaran `ramas:`.
func loadTasks(dir string) []task {
	entries, _ := os.ReadDir(dir)
	var tasks []task
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		t, ok := readTask(filepath.Join(dir, e.Name(), "task.md"))
		if ok && len(t.patterns) > 0 {
			t.Slug = e.Name()
			tasks = append(tasks, t)
		}
	}
	return tasks
}

func readTask(path string) (task, bool) {
	f, err := os.Open(path)
	if err != nil {
		return task{}, false
	}
	defer f.Close()
	var t task
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 1<<20), 1<<20)
	for n := 0; sc.Scan(); n++ {
		line := sc.Text()
		if n == 0 {
			if line != "---" {
				return task{}, false
			}
			continue
		}
		if line == "---" {
			break
		}
		k, v, ok := strings.Cut(line, ":")
		if !ok {
			continue
		}
		v = strings.TrimSpace(v)
		switch k {
		case "id":
			t.ID, _ = strconv.Atoi(v)
		case "title":
			t.Title = unquote(v)
		case "archived":
			if v != "" && v != "false" && v != `""` {
				return task{}, false
			}
		case "jira":
			for _, x := range listItems(v) {
				if x != "" {
					t.jira = append(t.jira, strings.ToUpper(x))
				}
			}
		case "ramas":
			for _, x := range listItems(v) {
				repo, frag, has := strings.Cut(x, ":")
				if !has {
					repo, frag = "", x
				}
				if len(frag) >= 3 {
					t.patterns = append(t.patterns, taskPattern{repo: repo, fragment: frag})
				}
			}
		}
	}
	return t, true
}

// listItems: «[a, b]», «"a, b"» o «a, b» → a, b.
func listItems(v string) []string {
	v = strings.TrimSuffix(strings.TrimPrefix(unquote(v), "["), "]")
	var out []string
	for _, x := range strings.Split(v, ",") {
		if x = unquote(strings.TrimSpace(x)); x != "" {
			out = append(out, x)
		}
	}
	return out
}

func unquote(s string) string {
	s = strings.TrimSpace(s)
	if len(s) >= 2 && (s[0] == '"' || s[0] == '\'') && s[len(s)-1] == s[0] {
		return s[1 : len(s)-1]
	}
	return s
}

// taskFor: la tarea que declara la rama; con varias, la del patrón más largo (el más específico).
func taskFor(tasks []task, repo, branch string) *task {
	var best *task
	bestLen := 0
	for i := range tasks {
		for _, p := range tasks[i].patterns {
			if (p.repo == "" || p.repo == repo) && strings.Contains(branch, p.fragment) && len(p.fragment) > bestLen {
				best, bestLen = &tasks[i], len(p.fragment)
			}
		}
	}
	return best
}

// applyTickets le pone a cada rama su issue de Jira y su tarea. `issues` da el detalle de las claves que ya conoce.
func applyTickets(repos []Repo, tasks []task, site string, issues func(key string) (atlassian.Issue, bool)) {
	for i := range repos {
		r := &repos[i]
		for j := range r.Branches {
			b := &r.Branches[j]
			if t := taskFor(tasks, r.Name, b.Name); t != nil {
				ref := t.TaskRef
				b.Task = &ref
			}
			var key, from string
			switch {
			case jiraKeyIn(b.Name) != "":
				key, from = jiraKeyIn(b.Name), "name"
			case b.PR != nil && jiraKeyIn(b.PR.Title) != "":
				key, from = jiraKeyIn(b.PR.Title), "pr"
			default:
				if t := taskFor(tasks, r.Name, b.Name); t != nil && len(t.jira) > 0 {
					key, from = t.jira[0], "task"
				}
			}
			if key == "" {
				continue
			}
			ref := &JiraRef{Key: key, From: from}
			if site != "" {
				ref.URL = site + "/browse/" + key
			}
			if issues != nil {
				if it, ok := issues(key); ok {
					ref.Summary, ref.Status = it.Summary, it.Status
				}
			}
			b.Jira = ref
		}
	}
}

// jiraStore: el título y el estado de cada clave, en caché. Lo que falta o venció se pide de fondo.
type jiraStore struct {
	mu      sync.Mutex
	site    string
	client  *atlassian.Client
	issues  map[string]atlassian.Issue
	at      map[string]time.Time
	running bool
	err     string
	details map[string]cachedIssue // el issue entero, para la pestaña de Jira
}

const jiraTTL = 10 * time.Minute

// newJiraStore: nil si no hay credenciales de Atlassian (las claves igual se muestran, sin enlace ni título).
func newJiraStore() *jiraStore {
	c, err := atlassian.LoadConfig()
	if err != nil {
		return nil
	}
	return &jiraStore{site: c.Site, client: atlassian.NewFromConfig(c), issues: map[string]atlassian.Issue{}, at: map[string]time.Time{}}
}

func (s *jiraStore) get(key string) (atlassian.Issue, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	it, ok := s.issues[key]
	return it, ok
}

// want: las claves que se usan ahora; las que faltan o vencieron se piden de fondo, en una consulta.
func (s *jiraStore) want(keys []string) {
	s.mu.Lock()
	var stale []string
	for _, k := range keys {
		if t, ok := s.at[k]; !ok || time.Since(t) > jiraTTL {
			stale = append(stale, k)
		}
	}
	if len(stale) == 0 || s.running {
		s.mu.Unlock()
		return
	}
	s.running = true
	s.mu.Unlock()
	go s.fetch(stale)
}

func (s *jiraStore) fetch(keys []string) {
	sort.Strings(keys)
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	found, err := s.client.SearchIssues(ctx, "key in ("+strings.Join(keys, ",")+")", len(keys))
	s.mu.Lock()
	defer s.mu.Unlock()
	s.running = false
	now := time.Now()
	if err != nil {
		// Una clave que no existe hace fallar toda la JQL: se marcan igual, y se reintenta al vencer.
		s.err = err.Error()
		for _, k := range keys {
			s.at[k] = now
		}
		return
	}
	s.err = ""
	for _, k := range keys {
		s.at[k] = now
	}
	for _, it := range found {
		s.issues[it.Key] = it
	}
}

// tickets: lo que el escaneo necesita para ponerle a cada rama su tarea.
type tickets struct {
	tasksDir string // tablero/tasks de my-tools
	jira     *jiraStore
}

func (t *tickets) apply(repos []Repo) {
	if t == nil {
		return
	}
	tasks := loadTasks(t.tasksDir)
	site := ""
	var issues func(string) (atlassian.Issue, bool)
	if t.jira != nil {
		site, issues = t.jira.site, t.jira.get
	}
	applyTickets(repos, tasks, site, issues)
	if t.jira != nil {
		seen := map[string]bool{}
		var keys []string
		for _, r := range repos {
			for _, b := range r.Branches {
				if b.Jira != nil && !seen[b.Jira.Key] {
					seen[b.Jira.Key] = true
					keys = append(keys, b.Jira.Key)
				}
			}
		}
		t.jira.want(keys)
	}
}

// IssueView: lo que muestra la pestaña de Jira de la barra derecha (Miguel, 2026-12-11: «al hacer clic en la rama,
// una pestaña con la tarea de Jira y su descripción»).
type IssueView struct {
	atlassian.IssueDetail
	URL string `json:"url"`
}

var reIssueKey = regexp.MustCompile(`^[A-Z][A-Z0-9]+-[0-9]+$`)

// detail: el issue con su descripción, en caché 10 min (se pide al abrir la pestaña, no en el escaneo).
func (s *jiraStore) detail(ctx context.Context, key string) (IssueView, error) {
	s.mu.Lock()
	if d, ok := s.details[key]; ok && time.Since(d.at) < jiraTTL {
		s.mu.Unlock()
		return d.view, nil
	}
	s.mu.Unlock()
	found, err := s.client.SearchIssuesDetailed(ctx, "key = "+key)
	if err != nil {
		return IssueView{}, err
	}
	if len(found) == 0 {
		return IssueView{}, os.ErrNotExist
	}
	v := IssueView{IssueDetail: found[0], URL: s.site + "/browse/" + key}
	s.mu.Lock()
	if s.details == nil {
		s.details = map[string]cachedIssue{}
	}
	s.details[key] = cachedIssue{view: v, at: time.Now()}
	s.mu.Unlock()
	return v, nil
}

type cachedIssue struct {
	view IssueView
	at   time.Time
}

// TaskDoc: el documento de una tarea del tablero, sin el frontmatter (la pestaña de la tarea cuando la rama no tiene
// issue de Jira).
type TaskDoc struct {
	TaskRef
	Body string `json:"body"`
}

var reTaskSlug = regexp.MustCompile(`^[a-z0-9][a-z0-9-]*$`)

func taskDoc(dir, slug string) (TaskDoc, error) {
	if !reTaskSlug.MatchString(slug) {
		return TaskDoc{}, os.ErrNotExist
	}
	path := filepath.Join(dir, slug, "task.md")
	raw, err := os.ReadFile(path)
	if err != nil {
		return TaskDoc{}, err
	}
	t, _ := readTask(path)
	body := string(raw)
	if strings.HasPrefix(body, "---\n") {
		if i := strings.Index(body[4:], "\n---\n"); i >= 0 {
			body = body[4+i+5:]
		}
	}
	return TaskDoc{TaskRef: TaskRef{Slug: slug, ID: t.ID, Title: t.Title}, Body: strings.TrimSpace(body)}, nil
}
