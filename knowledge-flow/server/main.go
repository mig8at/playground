// Knowledge (knowledge-flow): el vigía de la biblioteca (Miguel, 2026-11-18: «que esté al pendiente de cuando queda
// vieja, y que arranque la recontextualización como un flujo, paso a paso, como los workflows de GitHub»).
//
// Cada `lookEvery` mira main (pasos 1 y 2: traer main a los clones sólo-main y `knowledge check`). Si alguna fuente
// cambió, arranca una CORRIDA con los diez pasos de knowledge-drift (run.go, steps.go, model.go). Mientras corre, lo
// que entra NO se mezcla: queda en cola, y al terminar mira otra vez y arranca otra si hace falta, hasta que no quede
// nada. Una corrida que FRENÓ (la verificación encontró algo, una sección sin decidir) no se repite sobre los mismos
// cambios: espera a que la mires o a que entre un cambio nuevo. Aplica solo (decisión de Miguel, 2026-11-18) y
// commitea lo aplicado con el número de corrida.
//
//	knowledge-flow -serve 127.0.0.1:5233     la API (y el vigía)
//	knowledge-flow -once                      una mirada y, si hace falta, una corrida, por consola
//	knowledge-flow -install|-uninstall|-status   de fondo (LaunchAgent), como Sentinel
package main

import (
	"context"
	"creditop/my-tools/knowledge"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"creditop/my-tools/lib/background"
	"creditop/my-tools/lib/launchagent"
	"creditop/my-tools/lib/notice"
)

// lookEvery: cada cuánto se mira main. main cambia unas veces por día; mirar es barato (fetch y un check, sin modelo).
const lookEvery = 30 * time.Minute

type flow struct {
	root string
	runs *runStore

	mu      sync.Mutex
	look    Look
	running *Run
	wake    chan struct{}
	// resumeReq: una corrida frenada que Miguel pidió retomar (tras decidir a mano lo que la frenó). La atiende el loop,
	// el único que corre corridas, para que dos no se pisen.
	resumeReq chan int
	// resumePending: la corrida pedida para retomar mientras espera su turno (la interfaz lo muestra: si el loop está
	// mirando main, arranca al terminar la mirada, y sin esto parecía que el botón no hacía nada).
	resumePending int
	once          bool // -once: una mirada y, como mucho, una corrida
	// modelDown: el modelo no contestaba en la última pregunta; mientras tanto el vigía pregunta cada modelWait.
	modelDown bool
	// fetchFailed: los clones de main que no se pudieron traer en la última mirada (alias → el error de git). Lo
	// muestra la barra derecha con el estado de cada clon (/api/clones).
	fetchFailed map[string]string
	clonesAt    time.Time // la caché de /api/clones: leerlos son ~4 llamadas a git por clon
	clonesRaw   json.RawMessage
	// Para las pruebas (una corrida de juguete en una carpeta temporal): el modelo, `knowledge check --json` y
	// `make knowledge-test`. nil: los de verdad.
	ask          func(context.Context, background.Request) (background.Answer, error)
	libraryCheck func(context.Context) (string, error)
	// confluenceCheck: `knowledge confluence --json`. nil: el de verdad.
	confluenceCheck func(context.Context) (string, error)
	libraryTest     func(context.Context) error
}

// Look: la última mirada a main.
type Look struct {
	At       string   `json:"at,omitempty"`
	Next     string   `json:"next,omitempty"`
	Looking  bool     `json:"looking"`
	Since    string   `json:"lookingSince,omitempty"` // desde cuándo mira (la interfaz muestra cuánto lleva)
	Changes  []Change `json:"changes"`                // las fuentes viejas ahora
	Sources  int      `json:"sources"`                // cuántas fuentes tiene la biblioteca
	Topics   int      `json:"topics"`                 // cuántos temas
	Queued   []Change `json:"queued"`                 // las que entraron mientras corría una corrida
	Waiting  string   `json:"waiting"`                // por qué no arranca otra (una frenada sobre los mismos cambios)
	Error    string   `json:"error,omitempty"`
	FetchSec float64  `json:"fetchSec"`
	CheckSec float64  `json:"checkSec"`
	// Confluence: lo ya leído de Confluence que cambió (knowledge/confluence.go). No arranca corridas: lo que dice una
	// página es documental y el método de las corridas lee diffs de git; avisa, y una sesión relee y anota.
	Confluence *ConfluenceLook `json:"confluence,omitempty"`
}

// ConfluenceLook: la última mirada a Confluence contra el registro de lo leído.
type ConfluenceLook struct {
	At    string `json:"at"`
	Since string `json:"since"`
	// Stale: las páginas que cambiaron de texto y respaldan alguna sección. Dejan esa sección por releer, como una
	// fuente git `changed`.
	Stale []knowledge.PageChange `json:"stale"`
	// Changed y New: las demás que cambiaron de texto (sin sección) y las que nadie leyó todavía. Sólo se cuentan.
	Changed     int      `json:"changed"`
	New         int      `json:"new"`
	Broken      []string `json:"broken,omitempty"`
	Error       string   `json:"error,omitempty"`
	Fingerprint string   `json:"fingerprint,omitempty"` // de Stale: se avisa una vez por cada conjunto nuevo
	Sec         float64  `json:"sec"`
}

func main() {
	// La consola (cli.go): `knowledge status|runs|run|…`. Va antes de los flags del servidor y no arranca nada.
	cliMain()
	serve := flag.String("serve", "", "levantar la API y el vigía en host:puerto")
	once := flag.Bool("once", false, "una mirada y, si hace falta, una corrida, por consola")
	install := flag.Bool("install", false, "dejarlo de fondo (LaunchAgent)")
	uninstall := flag.Bool("uninstall", false, "sacarlo de fondo")
	status := flag.Bool("status", false, "¿corre de fondo?")
	flag.Parse()

	root := os.Getenv("MY_TOOLS_ROOT")
	if root == "" {
		wd, _ := os.Getwd()
		root = wd
	}
	agent := launchagent.Agent{Label: "com.creditop.my-tools.knowledge", Args: []string{"-serve", "127.0.0.1:5233"}, Root: root, Log: "my-tools-knowledge.log"}
	switch {
	case *install:
		exit(agent.Install())
	case *uninstall:
		exit(agent.Uninstall())
	case *status:
		fmt.Println(agent.Status())
	}
	if *install || *uninstall || *status {
		return
	}
	f := &flow{root: root, runs: &runStore{dir: filepath.Join(root, "knowledge-flow", ".data", "runs")}, wake: make(chan struct{}, 1), resumeReq: make(chan int, 1)}
	f.loadLook()
	f.once = *once
	if *once {
		f.recover()
		f.cycle()
		f.mu.Lock()
		fmt.Printf("%d fuentes viejas · %s\n", len(f.look.Changes), f.look.Waiting)
		f.mu.Unlock()
		for _, id := range f.runs.ids()[:min(1, len(f.runs.ids()))] {
			r, _ := f.runs.load(id)
			fmt.Printf("corrida #%d · %s · %s\n", r.ID, r.State, r.Result)
		}
		return
	}
	if *serve == "" {
		fmt.Fprintln(os.Stderr, "knowledge-flow -serve 127.0.0.1:5233 | -once | -install | -uninstall | -status")
		os.Exit(2)
	}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/state", f.state)
	mux.HandleFunc("GET /api/runs/{id}", f.getRun)
	mux.HandleFunc("DELETE /api/runs/{id}", func(w http.ResponseWriter, r *http.Request) {
		if !guard(w, r) {
			return
		}
		id, _ := strconv.Atoi(r.PathValue("id"))
		if err := f.deleteRun(id); err != nil {
			writeJSON(w, 409, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, map[string]int{"deleted": id})
	})
	// Borra de una vez todas las superadas.
	mux.HandleFunc("POST /api/runs/clean", func(w http.ResponseWriter, r *http.Request) {
		if !guard(w, r) {
			return
		}
		f.mu.Lock()
		look := f.look
		f.mu.Unlock()
		var deleted []int
		for id, ok := range f.superseded(look) {
			if ok && f.deleteRun(id) == nil {
				deleted = append(deleted, id)
			}
		}
		writeJSON(w, 200, map[string]any{"deleted": deleted})
	})
	// Retomar una frenada: vuelve a correr desde el paso donde frenó (desde «Juntar» si frenó en la verificación, para
	// que tome las correcciones a mano de overrides.json).
	mux.HandleFunc("POST /api/runs/{id}/resume", func(w http.ResponseWriter, r *http.Request) {
		if !guard(w, r) {
			return
		}
		id, _ := strconv.Atoi(r.PathValue("id"))
		if err := f.canResume(id); err != nil {
			writeJSON(w, 409, map[string]string{"error": err.Error()})
			return
		}
		f.mu.Lock()
		pending := f.resumePending
		f.mu.Unlock()
		if pending == id {
			writeJSON(w, 202, map[string]int{"resuming": id})
			return
		}
		select {
		case f.resumeReq <- id:
			f.mu.Lock()
			f.resumePending = id
			f.mu.Unlock()
		default:
			writeJSON(w, 409, map[string]string{"error": "ya hay una corrida pedida para retomar"})
			return
		}
		writeJSON(w, 202, map[string]int{"resuming": id})
	})
	mux.HandleFunc("GET /api/clones", f.clones)
	mux.HandleFunc("POST /api/look", func(w http.ResponseWriter, _ *http.Request) {
		select {
		case f.wake <- struct{}{}:
		default:
		}
		writeJSON(w, 202, map[string]bool{"ok": true})
	})
	// Dos servidores no se pisan: si el puerto ya lo tiene otro de Knowledge (el de fondo, o el de Cockpit), éste
	// espera callado su turno (launchagent.Listen, como Sentinel, Tempo, Correo y News; hasta el 2026-12-12 reintentaba
	// cada 30 s y lo anotaba cada vez: 18.248 líneas de «address already in use» en el log de Cockpit). Sólo el que
	// escucha mira main y corre: dos corridas a la vez se pisarían los temas.
	ln, err := launchagent.Listen("knowledge-flow", *serve)
	exit(err)
	log.Printf("knowledge-flow: escuchando en %s", *serve)
	/* Recién acá, con el puerto tomado: una segunda instancia que espera el puerto (la de Cockpit mientras corre la de
	 * fondo) marcaba como cortada la corrida que la otra seguía haciendo (la #28, 2026-11-25). */
	f.recover()
	go f.loop()
	log.Fatal(http.Serve(ln, mux))
}

// recover: una corrida que quedó «corriendo» de un proceso cortado se marca fallada y se RETOMA desde el paso donde iba
// (ModelDown: la retoma la próxima mirada, como cuando el modelo no contesta). Rehacerla entera gastaba el cupo de AI
// Studio; hoy cada paso con modelo guarda lo contestado (resultado-N.json, verificacion/), y aplicar se deshace acá.
func (f *flow) recover() {
	for _, id := range f.runs.ids() {
		r, err := f.runs.load(id)
		if err != nil || r.State != stRunning {
			continue
		}
		for i := range r.Steps {
			if r.Steps[i].State == stRunning {
				r.Steps[i].State, r.Steps[i].FinishedAt = stFailed, now()
			}
		}
		r.State, r.Result, r.FinishedAt = stFailed, "se cortó: Knowledge se reinició a mitad de la corrida; se retoma desde ese paso", now()
		r.ModelDown = true
		f.undoApply(r)
		f.runs.save(r)
	}
}

func (f *flow) loop() {
	for {
		f.cycle()
		// Si quedaron fuentes viejas esperando al modelo, se vuelve a mirar pronto: apenas entres con `playground
		// login`, arranca sin esperar la media hora.
		every := lookEvery
		f.mu.Lock()
		if f.modelDown && len(f.look.Changes) > 0 {
			every = modelWait
		}
		f.look.Next = time.Now().Add(every).Format(time.RFC3339)
		f.mu.Unlock()
		select {
		case <-time.After(every):
		case <-f.wake:
		case id := <-f.resumeReq:
			f.resumeStopped(id) // y la vuelta siguiente mira main: si pasó, confirma que esas fuentes quedaron al día
		}
	}
}

// canResume: sólo la ÚLTIMA corrida, si frenó o quedó a medias, y sin otra en curso (una más vieja la taparía una más
// nueva).
func (f *flow) canResume(id int) error {
	f.mu.Lock()
	busy := f.running != nil
	f.mu.Unlock()
	if busy {
		return fmt.Errorf("hay una corrida en curso: retomá cuando termine")
	}
	last := f.lastRun()
	if last == nil || last.ID != id {
		return fmt.Errorf("sólo se retoma la última corrida")
	}
	if last.State != stStopped && last.State != stPartial {
		return fmt.Errorf("la corrida #%d no está frenada ni a medias", id)
	}
	return nil
}

// resumeStopped: corre otra vez una frenada desde el paso donde frenó, con lo que se decidió a mano.
func (f *flow) resumeStopped(id int) {
	defer func() { f.mu.Lock(); f.resumePending = 0; f.mu.Unlock() }()
	if f.canResume(id) != nil {
		return
	}
	if ok, _ := f.modelReady(); !ok {
		return // sin modelo, la verificación fallaría: el botón sigue a mano
	}
	r := f.resume(f.lastRun())
	f.mu.Lock()
	f.running = r
	f.mu.Unlock()
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Minute)
	f.execute(ctx, r)
	cancel()
	f.mu.Lock()
	f.running = nil
	f.mu.Unlock()
	f.tell(r)
}

// cycle: mirar; si hay fuentes viejas y no son las de una frenada, una corrida; al terminar, mirar otra vez.
func (f *flow) cycle() {
	for {
		start := time.Now()
		changes, sources, topics, fetchSec, checkSec, err := f.lookAtMain()
		f.mu.Lock()
		f.look.At, f.look.Changes, f.look.Sources, f.look.Topics, f.look.Queued = start.Format(time.RFC3339), changes, sources, topics, nil
		f.look.FetchSec, f.look.CheckSec, f.look.Error, f.look.Waiting = fetchSec, checkSec, "", ""
		if err != nil {
			f.look.Error = err.Error()
		}
		f.mu.Unlock()
		if err == nil {
			f.lookAtConfluence()
			f.saveLook()
		}
		if err != nil || len(changes) == 0 {
			return
		}
		fp := fingerprint(changes)
		// Los mismos cambios que la última corrida no se vuelven a correr: si frenó, espera a que la mires; si pasó y
		// siguen viejos, algo no selló, y repetirla sería un bucle que gasta modelo sin arreglar nada.
		// Una que FALLÓ sí se reintenta (algo se rompió, no hubo veredicto): sin límite si fue porque el modelo no
		// contestaba, y hasta maxFailedTries si fue otra cosa, para no girar sobre un error que no se arregla solo.
		// Una a medias espera mientras lo viejo sea sólo lo que dejó sin sellar (Run.blocks).
		if last := f.lastRun(); last != nil && last.blocks(fp) && !f.retryable(last, fp) {
			why := "frenó"
			switch last.State {
			case stPassed:
				why = "terminó pero estas fuentes siguen viejas"
			case stPartial:
				why = fmt.Sprintf("aplicó lo decidido y dejó %d sección(es) sin decidir", len(last.Pending.Sections))
			case stFailed:
				why = fmt.Sprintf("falló %d veces seguidas", maxFailedTries)
			}
			f.mu.Lock()
			f.look.Waiting = fmt.Sprintf("la corrida #%d %s sobre estos mismos cambios: espera a que la mires o a que entre uno nuevo", last.ID, why)
			f.mu.Unlock()
			return
		}
		// Sin modelo no se arranca: una corrida que falla en el triaje no sirve, y antes quedaba «falló» con su huella
		// (2026-11-19: tres corridas seguidas con la sesión de `playground login` vencida). Se espera, se avisa una
		// vez, y se vuelve a preguntar cada modelWait: apenas contesta, arranca sola.
		if ok, why := f.modelReady(); !ok {
			f.mu.Lock()
			f.look.Waiting = "esperando al modelo: " + why + ". Arranca sola apenas conteste"
			f.mu.Unlock()
			return
		}
		// Si la última corrida sobre estos mismos cambios cayó porque el modelo no contestaba, se RETOMA esa misma desde
		// el paso donde cayó (los anteriores ya están hechos): no nace otra que repita los pasos 1 a 3 y deje la vieja
		// como ruido en la lista.
		var r *Run
		// Aunque haya cambiado el conjunto de fuentes viejas: lo nuevo lo toma la corrida siguiente, y rehacer desde cero
		// gastaría otra vez el cupo de AI Studio (la #28, 2026-11-24, llegó a la verificación y se cortó por el cupo).
		if last := f.lastRun(); last != nil && last.State == stFailed && last.ModelDown {
			r = f.resume(last)
		} else {
			r = f.newRun(changes, fp, start, fetchSec, checkSec)
		}
		f.mu.Lock()
		f.running = r
		f.mu.Unlock()
		ctx, cancel := context.WithTimeout(context.Background(), 90*time.Minute)
		f.execute(ctx, r)
		cancel()
		f.mu.Lock()
		f.running = nil
		f.mu.Unlock()
		f.tell(r)
		if r.State != stPassed || f.once {
			return // frenó, falló o quedó a medias: no se insiste; la próxima mirada decide (y -once hace una sola)
		}
		// Terminó bien: mirar otra vez ya, por si entró algo mientras corría.
	}
}

// lookAtMain: pasos 1 y 2. Devuelve las fuentes viejas (sin las de las corridas: las de los temas que tocaría).
func (f *flow) lookAtMain() (changes []Change, sources, topics int, fetchSec, checkSec float64, err error) {
	f.mu.Lock()
	f.look.Looking, f.look.Since = true, time.Now().Format(time.RFC3339)
	f.mu.Unlock()
	defer func() { f.mu.Lock(); f.look.Looking, f.look.Since = false, ""; f.mu.Unlock() }()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Minute)
	defer cancel()
	t := time.Now()
	fetchOut, err := f.sh(ctx, "go", "run", "./cmd/knowledge", "fetch")
	failed := map[string]string{}
	for _, line := range strings.Split(fetchOut, "\n") {
		// «  ✗ alias: el error» es como `knowledge fetch` dice que un clon no se pudo traer
		if rest, ok := strings.CutPrefix(strings.TrimSpace(line), "✗ "); ok {
			if alias, msg, ok := strings.Cut(rest, ": "); ok {
				failed[alias] = msg
			}
		}
	}
	f.mu.Lock()
	f.fetchFailed, f.clonesAt = failed, time.Time{}
	f.mu.Unlock()
	if err != nil {
		return
	}
	fetchSec = time.Since(t).Seconds()
	t = time.Now()
	out, _ := f.sh(ctx, "go", "run", "./cmd/knowledge", "check", "--json") // sale 1 si hay algo viejo
	checkSec = time.Since(t).Seconds()
	var all []Change
	if err = json.Unmarshal([]byte(out), &all); err != nil {
		err = fmt.Errorf("knowledge check no devolvió su JSON: %v", err)
		return
	}
	seen := map[string]bool{}
	for _, c := range all {
		seen[c.Topic] = true
		if c.State != "unchanged" {
			changes = append(changes, c)
		}
	}
	return changes, len(all), len(seen), fetchSec, checkSec, nil
}

/* lookAtConfluence: lo leído de Confluence contra lo que hay ahora (`knowledge confluence --json`, una consulta y una
 * lectura por página que cambió de versión). Avisa UNA vez por cada conjunto nuevo de páginas que cambiaron de texto y
 * respaldan secciones; las que no respaldan nada (una bitácora descartada por el título) y las nuevas sólo se cuentan,
 * para no avisar de cada página que alguien edita. Si Confluence no contesta, lo dice: no es «nada cambió». */
func (f *flow) lookAtConfluence() {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Minute)
	defer cancel()
	t := time.Now()
	var out string
	var err error
	if f.confluenceCheck != nil {
		out, err = f.confluenceCheck(ctx)
	} else {
		out, err = f.sh(ctx, "go", "run", "./cmd/knowledge", "confluence", "--json") // sale 1 si no pudo mirar
	}
	look := ConfluenceLook{At: t.Format(time.RFC3339), Stale: []knowledge.PageChange{}}
	var r knowledge.ConfluenceReport
	if jerr := json.Unmarshal([]byte(out), &r); jerr != nil {
		look.Error = fmt.Sprintf("knowledge confluence no devolvió su JSON: %v", jerr)
		if err != nil {
			look.Error = err.Error()
		}
	} else {
		look.Since, look.Broken, look.Error, look.New = r.Since, r.Broken, r.Error, r.Count("new", false)
		var keys []string
		for _, p := range r.Pages {
			switch {
			case p.State == "changed" && len(p.Sections) > 0:
				look.Stale = append(look.Stale, p)
				keys = append(keys, fmt.Sprintf("%s|%d", p.ID, p.Version))
			case p.State == "changed":
				look.Changed++
			}
		}
		if len(keys) > 0 {
			sort.Strings(keys)
			sum := sha256.Sum256([]byte(strings.Join(keys, "\n")))
			look.Fingerprint = hex.EncodeToString(sum[:8])
		}
	}
	look.Sec = time.Since(t).Seconds()
	f.mu.Lock()
	prev := ""
	if f.look.Confluence != nil {
		prev = f.look.Confluence.Fingerprint
	}
	if look.Error != "" && len(look.Stale) == 0 {
		look.Fingerprint = prev // un corte de red no borra lo ya avisado: al volver no se repite el aviso
	}
	f.look.Confluence = &look
	f.mu.Unlock()
	if look.Fingerprint == "" || look.Fingerprint == prev {
		return
	}
	var titles []string
	for _, p := range look.Stale {
		titles = append(titles, fmt.Sprintf("«%s» (%s)", p.Title, strings.Join(p.Sections, ", ")))
	}
	_, _ = notice.Send(notice.Notice{Title: fmt.Sprintf("Knowledge · %d página(s) de Confluence cambiaron", len(look.Stale)),
		Body: "Respaldan secciones que hay que releer: " + strings.Join(titles, " · ") + ". Detalle: make knowledge-confluence",
		URL:  "cockpit://knowledge/", Group: "creditop-knowledge-confluence", Replace: true, Important: true})
}

// maxFailedTries: cuántas veces seguidas se reintenta una corrida que falló por algo que no es el modelo.
const maxFailedTries = 3

// modelWait: cada cuánto se vuelve a preguntar si el modelo contesta, mientras hay fuentes viejas esperándolo.
const modelWait = 2 * time.Minute

// retryable: si la última corrida sobre esta huella falló y se puede intentar otra vez.
func (f *flow) retryable(last *Run, fp string) bool {
	if last.State != stFailed {
		return false
	}
	if last.ModelDown {
		return true
	}
	tries := 0
	for _, id := range f.runs.ids() {
		r, err := f.runs.load(id)
		if err != nil || r.Fingerprint != fp || r.State != stFailed {
			break
		}
		if !r.ModelDown {
			tries++
		}
	}
	return tries < maxFailedTries
}

// modelReady: si el modelo de segundo plano contesta. Avisa UNA vez cuando deja de contestar (con lo que lo arregla)
// y otra cuando vuelve, no en cada mirada.
func (f *flow) modelReady() (bool, string) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	st := background.InfoFor(ctx, f.root, knowledgeModel)
	f.mu.Lock()
	was := f.modelDown
	f.modelDown = !st.Ready
	f.mu.Unlock()
	if st.Ready {
		if was {
			_, _ = notice.Send(notice.Notice{Title: "Knowledge · el modelo volvió", Body: "Retoma la puesta al día que estaba esperando.",
				URL: "cockpit://knowledge/", Group: "creditop-knowledge", Replace: true})
		}
		return true, ""
	}
	why := st.Detail
	if st.Fix != "" {
		why += " (se arregla con `" + st.Fix + "`)"
	}
	if !was {
		_, _ = notice.Send(notice.Notice{Title: "Knowledge · sin modelo", Body: "Hay fuentes viejas y el modelo no contesta: " + why,
			URL: "cockpit://knowledge/", Group: "creditop-knowledge", Replace: true, Important: true, Sound: true})
	}
	return false, why
}

func fingerprint(changes []Change) string {
	var keys []string
	for _, c := range changes {
		keys = append(keys, c.Topic+"|"+c.Repo+"|"+c.Path+"|"+c.State)
	}
	sort.Strings(keys)
	sum := sha256.Sum256([]byte(strings.Join(keys, "\n")))
	return hex.EncodeToString(sum[:8])
}

func (f *flow) lastRun() *Run {
	if ids := f.runs.ids(); len(ids) > 0 {
		r, err := f.runs.load(ids[0])
		if err == nil {
			return r
		}
	}
	return nil
}

func (f *flow) newRun(changes []Change, fp string, lookedAt time.Time, fetchSec, checkSec float64) *Run {
	r := &Run{ID: f.runs.next(), State: stRunning, StartedAt: now(), Changes: changes, Fingerprint: fp, Steps: newSteps()}
	r.dir = filepath.Join(f.runs.dir, strconv.Itoa(r.ID))
	topics := map[string]bool{}
	for _, c := range changes {
		topics[c.Topic] = true
	}
	for t := range topics {
		r.Topics = append(r.Topics, t)
	}
	sort.Strings(r.Topics)
	// Los pasos 1 y 2 los hizo la mirada que la disparó: se anotan con sus horas.
	sec := func(x float64) time.Duration { return time.Duration(x * float64(time.Second)) }
	fetched := lookedAt.Add(sec(fetchSec))
	for _, x := range []struct {
		id, summary string
		from, to    time.Time
	}{
		{"fetch", "los clones sólo-main, al día con origin", lookedAt, fetched},
		{"detect", fmt.Sprintf("%d fuente(s) de %d tema(s): %s", len(changes), len(r.Topics), strings.Join(r.Topics, ", ")), fetched, fetched.Add(sec(checkSec))},
	} {
		st := r.step(x.id)
		st.State, st.Summary, st.StartedAt, st.FinishedAt = stDone, x.summary, x.from.Format(time.RFC3339), x.to.Format(time.RFC3339)
	}
	f.runs.save(r)
	return r
}

// resume: vuelve a poner en marcha una corrida desde el paso que falló o frenó (cayó el modelo, o Miguel decidió a
// mano lo que la frenó). Si frenó en la verificación, desde «Juntar»: la corrección a mano entra por overrides.json.
func (f *flow) resume(r *Run) *Run {
	from := -1
	// A medias: la pasada siguiente cierra sólo lo que quedó pendiente, desde «Juntar» (toma las decisiones a mano).
	if r.State == stPartial && r.Pending != nil {
		r.Scope, r.Pending = r.Pending, nil
		for i := range r.Steps {
			if r.Steps[i].ID == "final" {
				from = i
			}
		}
	}
	for i := range r.Steps {
		if from >= 0 {
			break
		}
		if s := r.Steps[i].State; s == stFailed || s == stRunning || s == stStopped {
			from = i
			if r.Steps[i].ID == "verify" && s == stStopped && i > 0 && r.Steps[i-1].ID == "final" {
				from = i - 1
			}
			// Frenar o fallar al comprobar deshace lo aplicado (undoApply): se retoma desde aplicar, o la comprobación
			// vería todas las fuentes viejas otra vez (la #71, 2026-12-10, frenó así tras arreglar knowledge-test).
			if r.Steps[i].ID == "check" && i > 0 && r.Steps[i-1].ID == "apply" {
				from = i - 1
			}
			break
		}
	}
	for i := range r.Steps {
		if from >= 0 && i >= from {
			r.Steps[i] = Step{ID: r.Steps[i].ID, Label: r.Steps[i].Label, Who: r.Steps[i].Who, State: stQueued}
		}
	}
	r.State, r.Result, r.FinishedAt, r.ModelDown = stRunning, "", "", false
	r.Resumed++
	f.runs.save(r)
	return r
}

// tell: el aviso de cómo terminó (no avisa una corrida que pasó sin cambiar la prosa: eso es lo esperado).
func (f *flow) tell(r *Run) {
	title, sound := "Knowledge · al día", false
	switch r.State {
	case stStopped:
		title, sound = "Knowledge · frenó", true
	case stFailed:
		title, sound = "Knowledge · falló", true
	case stPartial:
		title, sound = "Knowledge · a medias", true
	}
	_, _ = notice.Send(notice.Notice{Title: title, Body: fmt.Sprintf("#%d · %s", r.ID, r.Result),
		URL: fmt.Sprintf("cockpit://knowledge/#/run/%d", r.ID), Group: "creditop-knowledge", Important: sound, Sound: sound})
}

// ── la API ───────────────────────────────────────────────────────────────────────────────────────────────────────

func (f *flow) state(w http.ResponseWriter, _ *http.Request) {
	f.mu.Lock()
	look := f.look
	var current *Run
	if f.running != nil {
		cp := *f.running
		current = &cp
	}
	f.mu.Unlock()
	if current != nil {
		// lo que está viejo ahora y no está en la corrida: la cola
		in := map[string]bool{}
		for _, c := range current.Changes {
			in[c.Topic+"|"+c.Path] = true
		}
		for _, c := range look.Changes {
			if !in[c.Topic+"|"+c.Path] {
				look.Queued = append(look.Queued, c)
			}
		}
	}
	superseded := f.superseded(look)
	var runs []Summary
	for _, id := range f.runs.ids() {
		if len(runs) >= 40 {
			break
		}
		if r, err := f.runs.load(id); err == nil {
			sum := r.summary()
			sum.Superseded = superseded[id]
			runs = append(runs, sum)
		}
	}
	model := background.Chosen()
	f.mu.Lock()
	pending := f.resumePending
	f.mu.Unlock()
	writeJSON(w, 200, map[string]any{"look": look, "runs": runs, "running": current != nil, "model": model, "every": lookEvery.Minutes(),
		"resumePending": pending})
}

// superseded: las corridas frenadas, falladas o a medias que ya no piden nada: después pasó otra y ninguno de sus temas sigue
// viejo en la última mirada (Miguel, 2026-11-19: «que no quede ese ruido»). Sin ninguna mirada todavía, ninguna.
func (f *flow) superseded(look Look) map[int]bool {
	out := map[int]bool{}
	if look.At == "" {
		return out
	}
	stale := map[string]bool{}
	for _, c := range look.Changes {
		stale[c.Topic] = true
	}
	laterPassed := false
	for _, id := range f.runs.ids() {
		r, err := f.runs.load(id)
		if err != nil {
			continue
		}
		if (r.State == stFailed || r.State == stStopped || r.State == stPartial) && laterPassed {
			out[id] = true
			for _, t := range r.Topics {
				if stale[t] {
					out[id] = false
				}
			}
		}
		if r.State == stPassed {
			laterPassed = true
		}
	}
	return out
}

// lookPath: la última mirada, guardada, para que un reinicio sepa qué está viejo antes de volver a mirar.
func (f *flow) lookPath() string { return filepath.Join(filepath.Dir(f.runs.dir), "look.json") }

func (f *flow) saveLook() {
	f.mu.Lock()
	raw, _ := json.Marshal(f.look)
	f.mu.Unlock()
	_ = os.WriteFile(f.lookPath(), raw, 0o644)
}

func (f *flow) loadLook() {
	raw, err := os.ReadFile(f.lookPath())
	if err != nil {
		return
	}
	var l Look
	if json.Unmarshal(raw, &l) == nil {
		l.Looking, l.Since, l.Waiting, l.Queued = false, "", "", nil
		f.look = l
	}
}

// deleteRun borra una corrida frenada o fallada (la carpeta entera: su run.json y lo de drift). Las que pasaron no:
// cada una está atada a un commit de knowledge/ y es el rastro de qué cambió y por qué. La que corre, tampoco.
func (f *flow) deleteRun(id int) error {
	f.mu.Lock()
	running := f.running != nil && f.running.ID == id
	f.mu.Unlock()
	r, err := f.runs.load(id)
	switch {
	case err != nil:
		return fmt.Errorf("no existe la corrida #%d", id)
	case running || r.State == stRunning:
		return fmt.Errorf("la corrida #%d está corriendo", id)
	case r.State == stPassed || r.State == stPartial || r.Commit != "":
		return fmt.Errorf("la corrida #%d aplicó y está atada a un commit: no se borra", id)
	}
	return os.RemoveAll(filepath.Dir(f.runs.path(id)))
}

// guard: lo que borra pide el encabezado X-Knowledge (una página de otro origen no puede mandarlo sin preguntar).
func guard(w http.ResponseWriter, r *http.Request) bool {
	if r.Header.Get("X-Knowledge") != "1" {
		writeJSON(w, 403, map[string]string{"error": "falta el encabezado X-Knowledge"})
		return false
	}
	return true
}

func (f *flow) getRun(w http.ResponseWriter, r *http.Request) {
	id, _ := strconv.Atoi(r.PathValue("id"))
	run, err := f.runs.load(id)
	if err != nil {
		writeJSON(w, 404, map[string]string{"error": "no hay corrida #" + r.PathValue("id")})
		return
	}
	writeJSON(w, 200, run)
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func exit(err error) {
	if err != nil {
		fmt.Fprintln(os.Stderr, "knowledge-flow:", err)
		os.Exit(1)
	}
}

// clones: el estado de cada clon de main (`knowledge clones`, sin red) y cuáles fallaron en el último fetch. Pedido de
// Miguel (2026-12-10): verlos acá, porque Muelle no los lista: son de Knowledge.
func (f *flow) clones(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	raw, at := f.clonesRaw, f.clonesAt
	failed := map[string]string{}
	for k, v := range f.fetchFailed {
		failed[k] = v
	}
	f.mu.Unlock()
	if raw == nil || time.Since(at) > time.Minute {
		ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
		defer cancel()
		out, err := f.sh(ctx, "go", "run", "./cmd/knowledge", "clones", "--json")
		if err != nil || !json.Valid([]byte(out)) {
			writeJSON(w, 500, map[string]string{"error": fmt.Sprintf("knowledge clones: %v", err)})
			return
		}
		raw = json.RawMessage(out)
		f.mu.Lock()
		f.clonesRaw, f.clonesAt = raw, time.Now()
		f.mu.Unlock()
	}
	writeJSON(w, 200, map[string]any{"clones": raw, "failed": failed})
}
