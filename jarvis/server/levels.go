package main

/* LA ESCALERA: hasta dónde llegamos con cada tarea de una herramienta (decisión de Miguel, 2026-12-13).
 *
 *	0   Entendida              se sabe qué hace y dónde está (la tarea declarada con su pantalla)
 *	1   A mano con Claude      se hizo en vivo al menos una vez (hay flujo: un flujo nace de una corrida)
 *	2   Interfaz automatizada  el flujo se repitió solo, sin Claude y sin arreglos (verificado)
 *	3a  API con tu sesión      una receta repite los pedidos desde tu Chrome, con tu login, y corrió bien
 *	3b  API propia             una receta llama a la API con su llave, sin navegador, y corrió bien
 *	4   CLI                    comandos propios sobre la API, y su comprobación corrió bien
 *
 * El nivel se mide por TAREA, no por herramienta (en VTEX, crear un producto va por API y lo que sólo existe en el
 * admin va por pantalla), y lo CALCULA Jarvis con la evidencia: nadie lo marca a mano. Si la herramienta cambia y una
 * receta empieza a fallar, el escalón queda en rojo y el nivel baja solo.
 *
 * Qué tareas tiene un proyecto lo dice levels/<app>.json (el catálogo: la tarea, su pantalla, su flujo, sus recetas y
 * su CLI). Un flujo que el catálogo no nombra también es una tarea, con lo que se sabe de él. La evidencia de las
 * recetas y del CLI la anotan ellas en .data/evidence.jsonl (recipes/args.ts, `bin/jarvis levels check`). */

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"creditop/my-tools/jarvis/docs"
)

// Rungs: los escalones, en orden.
var Rungs = []struct{ ID, Name string }{
	{"0", "Entendida"},
	{"1", "A mano con Claude"},
	{"2", "Interfaz automatizada"},
	{"3a", "API con tu sesión"},
	{"3b", "API propia"},
	{"4", "CLI"},
}

func rungIndex(id string) int {
	for i, r := range Rungs {
		if r.ID == id {
			return i
		}
	}
	return -1
}

// LevelCatalog es levels/<app>.json.
type LevelCatalog struct {
	// Ceiling: hasta dónde puede llegar la herramienta entera (una app que guarda en el navegador no tiene API).
	Ceiling *Ceiling      `json:"ceiling,omitempty"`
	Tasks   []CatalogTask `json:"tasks"`
}

type Ceiling struct {
	Level string `json:"level"`
	Why   string `json:"why"`
}

type CatalogTask struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Where string `json:"where,omitempty"` // en qué pantalla se hace (el escalón 0)
	Flow  string `json:"flow,omitempty"`  // el id de su flujo en flows/<app>/
	// Flows: otras variantes de la misma tarea (comprar en otro workspace, otra corrida). Cuentan igual que Flow: el
	// 1 con que haya una y el 2 con que una se haya repetido sola.
	Flows   []string `json:"flows,omitempty"`
	Recipes []string `json:"recipes,omitempty"` // sus recetas en recipes/<recipeApp>/ (el camino lo dice cada receta)
	CLI     *TaskCLI `json:"cli,omitempty"`
	Ceiling *Ceiling `json:"ceiling,omitempty"` // el techo de esta tarea, si es más bajo que el de la herramienta
}

type TaskCLI struct {
	Command string `json:"command"` // cómo se usa, para mostrarlo
	Check   string `json:"check"`   // un comando que SÓLO LEE y prueba que el CLI anda (lo corre `levels check`)
}

// Rung es un escalón de una tarea: si se llegó y con qué evidencia.
type Rung struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	State string `json:"state"` // ok · failed (la última vez falló) · pending (está la pieza, falta que corra) · missing · blocked (sobre el techo)
	Says  string `json:"says,omitempty"`
	Cmd   string `json:"cmd,omitempty"` // cómo se prueba o se usa ese escalón
	At    string `json:"at,omitempty"`
}

type TaskLevel struct {
	ID      string   `json:"id"`
	Name    string   `json:"name"`
	Level   string   `json:"level"` // el escalón más alto con evidencia («» si ninguno)
	Rungs   []Rung   `json:"rungs"`
	Ceiling *Ceiling `json:"ceiling,omitempty"`
	Listed  bool     `json:"listed"` // está en el catálogo (si no, salió de un flujo suelto)
	// Broken: cuántos escalones fallaron la última vez. El nivel es el escalón más alto que anda (cada uno se mide
	// por separado: hay tareas con API y sin flujo), así que uno roto debajo no lo baja: se avisa aparte.
	Broken int `json:"broken"`
}

type ProjectLevels struct {
	App       string         `json:"app"`
	Catalog   bool           `json:"catalog"` // tiene levels/<app>.json
	Ceiling   *Ceiling       `json:"ceiling,omitempty"`
	Tasks     []TaskLevel    `json:"tasks"`
	Best      string         `json:"best"`      // el escalón más alto al que llegó alguna tarea
	Histogram map[string]int `json:"histogram"` // cuántas tareas hay en cada escalón
}

// evidence: la última corrida de cada receta y de cada CLI (kind·app·id).
type evidenceLine struct {
	Kind string    `json:"kind"`
	App  string    `json:"app"`
	ID   string    `json:"id"`
	OK   bool      `json:"ok"`
	At   time.Time `json:"at"`
	Says string    `json:"says,omitempty"`
}

func evidenceFile() string { return filepath.Join(dataDir(), "evidence.jsonl") }

func loadEvidence() map[string]evidenceLine {
	out := map[string]evidenceLine{}
	f, err := os.Open(evidenceFile())
	if err != nil {
		return out
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		var e evidenceLine
		if json.Unmarshal(sc.Bytes(), &e) == nil && e.Kind != "" {
			out[e.Kind+"·"+e.App+"·"+e.ID] = e
		}
	}
	return out
}

// recordEvidence agrega una línea (lo usa la comprobación del CLI desde la API).
func recordEvidence(e evidenceLine) error {
	if err := os.MkdirAll(dataDir(), 0o700); err != nil {
		return err
	}
	f, err := os.OpenFile(evidenceFile(), os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	defer f.Close()
	b, _ := json.Marshal(e)
	_, err = f.Write(append(b, '\n'))
	return err
}

type flowInfo struct {
	ID, Name          string
	Created, Verified time.Time
	Repairs           int
}

func loadFlowInfos(app string) map[string]flowInfo {
	out := map[string]flowInfo{}
	files, _ := filepath.Glob(filepath.Join(jarvisDir(), "flows", app, "*.json"))
	for _, f := range files {
		if b := filepath.Base(f); b == "project.json" || b == "proyecto.json" {
			continue // la ficha del proyecto, no un flujo
		}
		b, err := os.ReadFile(f)
		if err != nil {
			continue
		}
		var fl struct {
			Name     string            `json:"name"`
			Created  time.Time         `json:"created"`
			Verified time.Time         `json:"verified"`
			Repairs  []json.RawMessage `json:"repairs"`
		}
		if json.Unmarshal(b, &fl) != nil {
			continue
		}
		id := strings.TrimSuffix(filepath.Base(f), ".json")
		out[id] = flowInfo{ID: id, Name: fl.Name, Created: fl.Created, Verified: fl.Verified, Repairs: len(fl.Repairs)}
	}
	return out
}

func loadCatalog(app string) (*LevelCatalog, error) {
	b, err := os.ReadFile(filepath.Join(jarvisDir(), "levels", app+".json"))
	if err != nil {
		return nil, err
	}
	var c LevelCatalog
	if err := json.Unmarshal(b, &c); err != nil {
		return nil, err
	}
	return &c, nil
}

// recipeModes: el camino de cada receta de recipes/<app>/ (api · session · screen), por su código (docs).
func recipeModes(app string) map[string]string {
	out := map[string]string{}
	a, err := docs.Load(filepath.Dir(jarvisDir()), app)
	if err != nil || a == nil {
		return out
	}
	for _, r := range a.Recipes {
		out[r.ID] = r.Mode
	}
	return out
}

const dayFmt = "2006-01-02 15:04"

// projectLevels calcula la escalera de un proyecto.
func projectLevels(app string) ProjectLevels {
	cat, _ := loadCatalog(app)
	flows := loadFlowInfos(app)
	ev := loadEvidence()
	modes := recipeModes(app)
	pl := ProjectLevels{App: app, Catalog: cat != nil, Histogram: map[string]int{}}
	var tasks []CatalogTask
	if cat != nil {
		pl.Ceiling = cat.Ceiling
		tasks = cat.Tasks
	}
	named := map[string]bool{}
	for _, t := range tasks {
		named[t.Flow] = true
		for _, f := range t.Flows {
			named[f] = true
		}
	}
	// Los flujos que el catálogo no nombra también son tareas: en un proyecto sin catálogo, todas.
	var loose []string
	for id := range flows {
		if !named[id] {
			loose = append(loose, id)
		}
	}
	sort.Strings(loose)
	for _, id := range loose {
		tasks = append(tasks, CatalogTask{ID: id, Name: flows[id].Name, Flow: id})
	}
	for i, t := range tasks {
		tl := computeTask(app, t, flows, ev, modes, pl.Ceiling)
		tl.Listed = i < len(tasks)-len(loose)
		pl.Tasks = append(pl.Tasks, tl)
		pl.Histogram[tl.Level]++
		if rungIndex(tl.Level) > rungIndex(pl.Best) {
			pl.Best = tl.Level
		}
	}
	return pl
}

func computeTask(app string, t CatalogTask, flows map[string]flowInfo, ev map[string]evidenceLine, modes map[string]string, projCeil *Ceiling) TaskLevel {
	ceil := t.Ceiling
	if ceil == nil {
		ceil = projCeil
	}
	tl := TaskLevel{ID: t.ID, Name: t.Name, Ceiling: ceil}
	rung := func(id, state, says, cmd string, at time.Time) {
		r := Rung{ID: id, Name: Rungs[rungIndex(id)].Name, State: state, Says: says, Cmd: cmd}
		if !at.IsZero() {
			r.At = at.Local().Format(dayFmt)
		}
		tl.Rungs = append(tl.Rungs, r)
	}
	// 0 · entendida
	if t.Where != "" {
		rung("0", "ok", "se hace en "+t.Where, "", time.Time{})
	} else {
		rung("0", "pending", "falta decir en qué pantalla se hace", "", time.Time{})
	}
	// 1 y 2 · el flujo (o sus variantes) y las recetas por pantalla. Una receta por pantalla que corre sola, sin
	// Claude, también es la interfaz automatizada: maneja la pantalla con localizadores, como el flujo repetido.
	var have []flowInfo
	for _, id := range append([]string{t.Flow}, t.Flows...) {
		if fl, ok := flows[id]; ok && id != "" {
			have = append(have, fl)
		}
	}
	var screens []string
	for _, rid := range t.Recipes {
		if modes[rid] == "screen" {
			screens = append(screens, rid)
		}
	}
	switch {
	case len(have) > 0:
		says := "flujo «" + have[0].Name + "»"
		if len(have) > 1 {
			says = fmt.Sprintf("%d flujos («%s» y %d más)", len(have), have[0].Name, len(have)-1)
		}
		rung("1", "ok", says, "", have[0].Created)
	case len(screens) > 0:
		rung("1", "ok", "se aprendió en vivo: está la receta por pantalla «"+screens[0]+"»", "", time.Time{})
	default:
		rung("1", "missing", "todavía no se hizo con Claude", "bin/jarvis start --url … '"+t.Name+"'", time.Time{})
	}
	rung2 := Rung{ID: "2", State: "missing", Says: "sin flujo ni receta por pantalla no hay qué repetir"}
	try2 := func(state, says, cmd string, at time.Time) {
		// gana lo mejor: ok > failed > pending > missing (un arreglo pendiente se ve aunque otra variante ande)
		rank := map[string]int{"missing": 0, "pending": 1, "failed": 2, "ok": 3}
		if rank[state] > rank[rung2.State] {
			rung2 = Rung{ID: "2", State: state, Says: says, Cmd: cmd}
			if !at.IsZero() {
				rung2.At = at.Local().Format(dayFmt)
			}
		}
	}
	for _, fl := range have {
		play := "bin/jarvis batch " + app + "/" + fl.ID + " --data datos.csv"
		// (un CSV con una fila por repetición y una columna por dato del flujo: bin/jarvis flows show los lista)
		switch {
		case fl.Repairs > 0:
			try2("failed", "al repetir «"+fl.Name+"» cambió un elemento: tiene arreglos propuestos", "bin/jarvis flows repairs "+app+"/"+fl.ID, fl.Verified)
		case !fl.Verified.IsZero():
			try2("ok", "«"+fl.Name+"» se repitió solo, sin arreglos", play, fl.Verified)
		default:
			try2("pending", "se grabó pero nunca se repitió solo", play+" --mode auto", time.Time{})
		}
	}
	for _, rid := range screens {
		cmd := "make jarvis-recipe APP=" + app + " RECIPE=" + rid
		e, ran := ev["recipe·"+app+"·"+rid]
		switch {
		case !ran:
			try2("pending", "receta por pantalla «"+rid+"»: está, falta que corra bien una vez", cmd, time.Time{})
		case e.OK:
			try2("ok", "receta por pantalla «"+rid+"» corrió bien", cmd, e.At)
		default:
			try2("failed", "receta por pantalla «"+rid+"»: la última corrida falló", cmd, e.At)
		}
	}
	rung2.Name = Rungs[rungIndex("2")].Name
	tl.Rungs = append(tl.Rungs, rung2)
	// 3a y 3b · las recetas, por su camino
	for _, want := range []struct{ id, mode, none string }{
		{"3a", "session", "ninguna receta repite sus pedidos con tu sesión"},
		{"3b", "api", "ninguna receta llama a su API con una llave"},
	} {
		state, says, cmd, at := "missing", want.none, "", time.Time{}
		for _, rid := range t.Recipes {
			if modes[rid] != want.mode {
				continue
			}
			cmd = "make jarvis-recipe APP=" + app + " RECIPE=" + rid
			e, ran := ev["recipe·"+app+"·"+rid]
			switch {
			case !ran:
				state, says = "pending", "receta «"+rid+"»: está, falta que corra bien una vez"
			case e.OK:
				state, says, at = "ok", "receta «"+rid+"» corrió bien", e.At
			default:
				state, says, at = "failed", "receta «"+rid+"»: la última corrida falló", e.At
			}
			if state == "ok" {
				break
			}
		}
		rung(want.id, state, says, cmd, at)
	}
	// 4 · el CLI
	if t.CLI == nil {
		rung("4", "missing", "sin comandos propios todavía", "", time.Time{})
	} else if e, ran := ev["cli·"+app+"·"+t.ID]; !ran {
		rung("4", "pending", "está el CLI, falta comprobarlo", t.CLI.Command, time.Time{})
	} else if e.OK {
		rung("4", "ok", "comprobado: "+t.CLI.Check, t.CLI.Command, e.At)
	} else {
		rung("4", "failed", "la comprobación falló: "+e.Says, t.CLI.Command, e.At)
	}
	// El techo: lo que está por encima no se puede alcanzar (se dice por qué).
	if ceil != nil {
		top := rungIndex(ceil.Level)
		for i := range tl.Rungs {
			if rungIndex(tl.Rungs[i].ID) > top && tl.Rungs[i].State != "ok" {
				tl.Rungs[i].State, tl.Rungs[i].Says, tl.Rungs[i].Cmd = "blocked", ceil.Why, ""
			}
		}
	}
	for _, r := range tl.Rungs {
		switch r.State {
		case "ok":
			tl.Level = r.ID
		case "failed":
			tl.Broken++
		}
	}
	return tl
}

// levelApps: los proyectos con escalera: los que tienen catálogo o flujos.
func levelApps() []string {
	seen := map[string]bool{}
	var out []string
	add := func(id string) {
		if id != "" && !seen[id] {
			seen[id] = true
			out = append(out, id)
		}
	}
	cats, _ := filepath.Glob(filepath.Join(jarvisDir(), "levels", "*.json"))
	for _, f := range cats {
		add(strings.TrimSuffix(filepath.Base(f), ".json"))
	}
	dirs, _ := os.ReadDir(filepath.Join(jarvisDir(), "flows"))
	for _, d := range dirs {
		if d.IsDir() {
			add(d.Name())
		}
	}
	sort.Strings(out)
	return out
}

// CLICheck es el resultado de comprobar el CLI de una tarea.
type CLICheck struct {
	Task string `json:"task"`
	OK   bool   `json:"ok"`
	Says string `json:"says"`
}

// checkCLIs corre la comprobación (`cli.check`, un comando que sólo lee) de cada tarea del catálogo que tiene CLI,
// desde la raíz del repo, y anota si anduvo: es la evidencia del escalón 4.
func checkCLIs(app string) []CLICheck {
	out := []CLICheck{}
	cat, err := loadCatalog(app)
	if err != nil {
		return out
	}
	for _, t := range cat.Tasks {
		if t.CLI == nil || t.CLI.Check == "" {
			continue
		}
		ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
		cmd := exec.CommandContext(ctx, "sh", "-c", t.CLI.Check)
		cmd.Dir = filepath.Dir(jarvisDir())
		b, err := cmd.CombinedOutput()
		cancel()
		says := strings.TrimSpace(string(b))
		if len(says) > 200 {
			says = says[:200] + "…"
		}
		c := CLICheck{Task: t.ID, OK: err == nil, Says: says}
		if err != nil && says == "" {
			c.Says = err.Error()
		}
		_ = recordEvidence(evidenceLine{Kind: "cli", App: app, ID: t.ID, OK: c.OK, At: time.Now(), Says: c.Says})
		out = append(out, c)
	}
	return out
}
