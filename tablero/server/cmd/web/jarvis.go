package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"slices"
	"strconv"
	"strings"
	"time"
)

// LO DE JARVIS DE UNA TAREA. La tarea dice en su frontmatter (`jarvis:`) qué proyectos de Jarvis son suyos
// (`shopify`) y qué corridas vinculó (su id); esta ruta le pregunta a Jarvis por ellos y devuelve, para la pestaña
// «Jarvis», cada proyecto con su escalera y sus corridas, con las vinculadas marcadas. Vincular o desvincular una
// corrida escribe sólo la línea `jarvis:` de la tarea. Jarvis no sabe de tareas (decisión de Miguel, 2026-11-13):
// la relación la elige el tablero.
//
//	GET  /api/jarvis?effort=N                     proyectos, escalera y corridas
//	POST /api/jarvis {effort, add|remove: "<id>"}  vincula o desvincula una corrida (o un proyecto)

// jarvisAPI es la API de Jarvis (la de fondo, :5203); jarvisUI su interfaz, donde se abre una corrida o un flujo.
func jarvisAPI() string {
	if u := os.Getenv("JARVIS_API"); u != "" {
		return strings.TrimRight(u, "/")
	}
	return "http://127.0.0.1:5203"
}

const jarvisUI = "http://localhost:5202"

// jarvisRunsPerProject: cuántas corridas de cada proyecto se muestran (las vinculadas van siempre).
const jarvisRunsPerProject = 15

type jarvisRunView struct {
	ID        string `json:"id"`
	At        string `json:"at"`
	Goal      string `json:"meta"`
	Keyword   string `json:"keyword,omitempty"`
	Result    string `json:"result,omitempty"`
	Steps     int    `json:"steps"`
	Failed    int    `json:"failed"`
	ProjectID string `json:"projectId"`
	Flow      string `json:"flow,omitempty"`
	FlowName  string `json:"flowName,omitempty"`
	Linked    bool   `json:"linked"`
	URL       string `json:"url"`
}

type jarvisProjectView struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Best  string `json:"best,omitempty"` // el escalón más alto al que llegó alguna tarea del proyecto
	Tasks int    `json:"tasks"`          // cuántas tareas mide la escalera
	URL   string `json:"url"`
	Known bool   `json:"known"` // existe en Jarvis
}

func jarvisGet(path string, out any) error {
	c := http.Client{Timeout: 4 * time.Second}
	resp, err := c.Get(jarvisAPI() + path)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("Jarvis contestó %d a %s", resp.StatusCode, path)
	}
	return json.NewDecoder(resp.Body).Decode(out)
}

func splitLinks(s string) []string {
	var out []string
	for _, p := range strings.Split(s, ",") {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	return out
}

func (a *app) jarvis(w http.ResponseWriter, r *http.Request) {
	cors(w)
	switch r.Method {
	case http.MethodOptions:
		return
	case http.MethodGet:
		a.jarvisView(w, r)
	case http.MethodPost:
		a.jarvisLink(w, r)
	default:
		w.WriteHeader(http.StatusMethodNotAllowed)
	}
}

func (a *app) effortLinks(id int64) ([]string, bool) {
	efforts, err := a.st.Efforts()
	if err != nil {
		return nil, false
	}
	for _, e := range efforts {
		if e.ID == id {
			return splitLinks(e.JarvisLinks), true
		}
	}
	return nil, false
}

func (a *app) jarvisView(w http.ResponseWriter, r *http.Request) {
	id := int64(atoiDefault(r.URL.Query().Get("effort"), 0))
	links, ok := a.effortLinks(id)
	if !ok {
		w.WriteHeader(http.StatusNotFound)
		json.NewEncoder(w).Encode(map[string]any{"error": "no existe la tarea"})
		return
	}
	out := map[string]any{"links": links, "ui": jarvisUI, "projects": []jarvisProjectView{}, "runs": []jarvisRunView{}}
	var projects []struct {
		ID   string `json:"id"`
		Name string `json:"name"`
	}
	var runs []jarvisRunView
	if err := jarvisGet("/api/projects", &projects); err != nil {
		out["error"] = "Jarvis no contesta (" + err.Error() + "): `bin/cockpit ensure jarvis`"
		json.NewEncoder(w).Encode(out)
		return
	}
	if err := jarvisGet("/api/runs?flows=1", &runs); err != nil {
		out["error"] = err.Error()
		json.NewEncoder(w).Encode(out)
		return
	}
	names := map[string]string{}
	for _, p := range projects {
		names[p.ID] = p.Name
	}
	// Un vínculo es un proyecto si Jarvis lo conoce como tal; si no, es una corrida.
	var views []jarvisProjectView
	isProject := map[string]bool{}
	for _, l := range links {
		name, known := names[l]
		if !known && strings.Contains(l, "_") { // un id de corrida: 2026-12-13_13-30-27_s1
			continue
		}
		isProject[l] = true
		pv := jarvisProjectView{ID: l, Name: name, Known: known, URL: jarvisUI + "/#/project/" + url.PathEscape(l)}
		if pv.Name == "" {
			pv.Name = l
		}
		var lv struct {
			Best  string            `json:"best"`
			Tasks []json.RawMessage `json:"tasks"`
		}
		if known && jarvisGet("/api/levels/"+url.PathEscape(l), &lv) == nil {
			pv.Best, pv.Tasks = lv.Best, len(lv.Tasks)
		}
		views = append(views, pv)
	}
	perProject := map[string]int{}
	var shown []jarvisRunView
	for _, rv := range runs { // vienen de la más nueva a la más vieja
		rv.Linked = slices.Contains(links, rv.ID)
		rv.URL = jarvisUI + "/#/corrida/" + rv.ID
		if rv.Flow != "" {
			rv.URL = jarvisUI + "/#/flow/" + rv.Flow
		}
		if rv.Linked || (isProject[rv.ProjectID] && perProject[rv.ProjectID] < jarvisRunsPerProject) {
			if !rv.Linked {
				perProject[rv.ProjectID]++
			}
			shown = append(shown, rv)
		}
	}
	if views != nil {
		out["projects"] = views
	}
	if shown != nil {
		out["runs"] = shown
	}
	json.NewEncoder(w).Encode(out)
}

func (a *app) jarvisLink(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Effort int64  `json:"effort"`
		Add    string `json:"add"`
		Remove string `json:"remove"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		w.WriteHeader(http.StatusBadRequest)
		json.NewEncoder(w).Encode(map[string]any{"error": err.Error()})
		return
	}
	links, ok := a.effortLinks(in.Effort)
	if !ok {
		w.WriteHeader(http.StatusNotFound)
		json.NewEncoder(w).Encode(map[string]any{"error": "no existe la tarea " + strconv.FormatInt(in.Effort, 10)})
		return
	}
	for _, id := range []string{in.Add, in.Remove} {
		if strings.ContainsAny(id, " ,[]\"'\n") {
			w.WriteHeader(http.StatusBadRequest)
			json.NewEncoder(w).Encode(map[string]any{"error": "id inválido: " + id})
			return
		}
	}
	if in.Add != "" && !slices.Contains(links, in.Add) {
		links = append(links, in.Add)
	}
	if in.Remove != "" {
		links = slices.DeleteFunc(links, func(l string) bool { return l == in.Remove })
	}
	if err := a.st.SetJarvisLinks(in.Effort, links); err != nil {
		w.WriteHeader(http.StatusUnprocessableEntity)
		json.NewEncoder(w).Encode(map[string]any{"error": err.Error()})
		return
	}
	json.NewEncoder(w).Encode(map[string]any{"links": links})
}
