// correo — vigila en Gmail los remitentes que importan (Shopify, VTEX…) y avisa por macOS cuando llega algo nuevo, aunque
// Cockpit esté cerrado. Sólo lee (`gmail.readonly`, la sesión de `bin/pg gmail login`): nunca manda, borra ni marca
// nada en Gmail; «visto» es de esta herramienta.
//
//	go run ./correo/server -serve 127.0.0.1:5225   la API (y la vigilancia), lo que levanta `make correo`
//	go run ./correo/server -once                    una lectura por consola, sin avisar
//	correo/bin/correo -install | -uninstall         de fondo, como LaunchAgent (`make correo-install`)
package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"creditop/my-tools/connectors/gmail"
	"creditop/my-tools/lib/launchagent"
)

type app struct {
	store     *store
	digest    *digester
	translate *translator

	mu        sync.Mutex
	client    *gmail.Client
	account   string
	checkedAt time.Time
	lastErr   string
	running   bool
	bodies    map[string]gmail.Message // los cuerpos ya pedidos, en memoria
	threads   map[string]cachedThread  // los hilos enteros ya pedidos, para la línea de tiempo
	warming   map[string]bool          // los desgloses que se están armando de fondo (chat_api.go, warm)
	every     time.Duration            // cada cuánto se lee (para saber cuántas pasadas fallidas son media hora)
	failing   map[string]*failing      // los seguimientos que no se pudieron leer, por id (trackFailures)
}

// gmailClient abre la sesión la primera vez que hace falta (y de nuevo si falló: el login puede llegar después).
func (a *app) gmailClient() (*gmail.Client, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.client != nil {
		return a.client, nil
	}
	c, err := gmail.Open()
	if err != nil {
		return nil, err
	}
	a.client, a.account = c, c.Email()
	return c, nil
}

// pass lee cada seguimiento: sus últimos correos (de los nuevos, sólo los encabezados) y avisa de los que no avisaron.
func (a *app) pass(notify bool) error {
	a.mu.Lock()
	if a.running {
		a.mu.Unlock()
		return nil
	}
	a.running = true
	a.mu.Unlock()
	defer func() { a.mu.Lock(); a.running = false; a.mu.Unlock() }()

	err := a.read(notify)
	a.mu.Lock()
	a.checkedAt = time.Now()
	a.lastErr = ""
	if err != nil {
		a.lastErr = oneLine(err)
	}
	a.mu.Unlock()
	return err
}

// mailbox: lo que la lectura usa de Gmail. Es el cliente real (`*gmail.Client`) o, en las pruebas, uno falso.
type mailbox interface {
	Email() string
	Search(ctx context.Context, q string, max int) ([]string, error)
	Get(ctx context.Context, id string, body bool) (gmail.Message, error)
	Thread(ctx context.Context, id string) ([]gmail.Message, error)
}

// read lee todos los seguimientos. Sin la sesión de Gmail no se lee ninguno, y cuenta como una falla de cada uno.
func (a *app) read(notify bool) error {
	c, err := a.gmailClient()
	if err != nil {
		failed := map[string]error{}
		for _, w := range a.store.watches() {
			failed[w.ID] = err
		}
		a.trackFailures(failed, notify)
		return err
	}
	return a.readAll(c, notify)
}

// readAll lee cada seguimiento por su cuenta: el que falla se anota y se sigue con los demás. Hasta el 2026-12-12 el
// primero que fallaba cortaba la pasada entera, y con Shopify en 401 (del 14/11 al 07/12) VTEX casi no se leyó: «no
// llegó nada» se veía igual que «no contestaron». El error dice qué seguimiento falló («VTEX: …»), uno por seguimiento.
func (a *app) readAll(c mailbox, notify bool) error {
	var errs []error
	failed := map[string]error{}
	for _, w := range a.store.watches() {
		if err := a.readWatch(c, w, notify); err != nil {
			errs = append(errs, fmt.Errorf("%s: %w", w.Name, err))
			failed[w.ID] = err
		}
	}
	a.trackFailures(failed, notify)
	return errors.Join(errs...)
}

// readWatch lee un seguimiento: sus últimos correos (de los nuevos, sólo los encabezados), quién escribió último en
// cada hilo, y avisa de los que no avisaron. Cada uno con su propio plazo: uno colgado no le come el tiempo al otro.
func (a *app) readWatch(c mailbox, w Watch, notify bool) error {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	ids, err := c.Search(ctx, w.Query+" newer_than:60d", keepPerWatch)
	if err != nil {
		return err
	}
	known := a.store.known(w.ID)
	var msgs []gmail.Message
	for _, id := range ids {
		if m, ok := known[id]; ok {
			msgs = append(msgs, m)
			continue
		}
		m, err := c.Get(ctx, id, false)
		if err != nil {
			return err
		}
		msgs = append(msgs, m)
	}
	// Los hilos de lo que se muestra: quién escribió último, para saber si se respondió.
	threads := map[string]Thread{}
	for _, m := range msgs {
		if _, done := threads[m.ThreadID]; done {
			continue
		}
		th, err := c.Thread(ctx, m.ThreadID)
		if err != nil {
			return err
		}
		threads[m.ThreadID] = threadOf(th, c.Email())
	}
	a.store.setThreads(threads)
	for _, m := range a.store.update(w.ID, w.Query, msgs, time.Now()) {
		// Lo nuevo se traduce de fondo: al abrir la conversación ya está en español.
		if a.translate != nil {
			a.translate.enqueue(m.ThreadID)
		}
		if notify {
			if err := notice(w, m, threads[m.ThreadID]); err != nil {
				log.Printf("correo: el aviso de %s no salió: %v", m.ID, err)
			}
		}
	}
	return nil
}

// failingFor: cuánto tiene que durar sin leerse un seguimiento para avisar. Media hora: los cortes de red de un rato
// (de noche, al cambiar de wifi) se arreglan solos y no merecen un aviso; un 401 que sigue, sí.
const failingFor = 30 * time.Minute

// failStreak: cuántas pasadas seguidas fallidas son `failingFor`, con la pasada cada `every` (un minuto por
// defecto: 30). Nunca menos de 3, para que una pasada mala suelta no avise aunque la pasada sea lenta.
func failStreak(every time.Duration) int {
	if every <= 0 {
		every = time.Minute
	}
	n := int((failingFor + every - 1) / every)
	if n < 3 {
		n = 3
	}
	return n
}

// failing: un seguimiento que no se pudo leer en las últimas pasadas.
type failing struct {
	streak int       // pasadas seguidas que fallaron
	since  time.Time // la primera de ellas
	warned bool      // ya avisó: no vuelve a avisar hasta que se lea bien
}

// trackFailures lleva la cuenta de pasadas fallidas de cada seguimiento (`failed`, por id; los que no están se
// leyeron bien). Al llegar a failStreak seguidas avisa una vez por lib/notice; al leerse bien de nuevo, se olvida.
func (a *app) trackFailures(failed map[string]error, notify bool) {
	now := time.Now()
	limit := failStreak(a.every)
	var warn []Watch
	var why []error
	a.mu.Lock()
	if a.failing == nil {
		a.failing = map[string]*failing{}
	}
	for _, w := range a.store.watches() {
		err, bad := failed[w.ID]
		f := a.failing[w.ID]
		if !bad {
			if f != nil && f.warned {
				log.Printf("correo: %s se volvió a leer (fallaba desde las %s)", w.Name, f.since.Format("2006-01-02 15:04"))
			}
			delete(a.failing, w.ID)
			continue
		}
		if f == nil {
			f = &failing{since: now}
			a.failing[w.ID] = f
		}
		f.streak++
		if f.streak >= limit && !f.warned && notify {
			f.warned = true
			warn, why = append(warn, w), append(why, err)
		}
	}
	since := map[string]time.Time{}
	for _, w := range warn {
		since[w.ID] = a.failing[w.ID].since
	}
	a.mu.Unlock()
	for i, w := range warn {
		if err := sendFailureNotice(w, why[i], since[w.ID]); err != nil {
			log.Printf("correo: el aviso de que %s no se lee no salió: %v", w.Name, err)
		}
	}
}

// sendFailureNotice: el aviso de un seguimiento que no se lee; las pruebas lo cambian para no avisar de verdad.
var sendFailureNotice = failureNotice

// oneLine: el error en un renglón (errors.Join separa con saltos de línea), para el log y para `bin/correo list`.
func oneLine(err error) string {
	return strings.ReplaceAll(err.Error(), "\n", " · ")
}

// Overview es lo que pide la interfaz.
type Overview struct {
	Account   string      `json:"account"`
	CheckedAt time.Time   `json:"checkedAt"`
	Error     string      `json:"error,omitempty"`
	Running   bool        `json:"running"`
	Unread    int         `json:"unread"`
	Watches   []WatchView `json:"watches"`
	Every     string      `json:"every"`
}

func (a *app) overview(every time.Duration) Overview {
	a.mu.Lock()
	o := Overview{Account: a.account, CheckedAt: a.checkedAt, Error: a.lastErr, Running: a.running, Every: every.String()}
	a.mu.Unlock()
	o.Watches, o.Unread = a.store.view(o.Account)
	for i := range o.Watches {
		o.Watches[i].About = a.about(o.Watches[i])
		o.Watches[i].Attention = a.attentionCount(o.Watches[i])
	}
	return o
}

// about: las conversaciones del seguimiento con su desglose guardado, de la más reciente a la más vieja.
func (a *app) about(w WatchView) []AboutThread {
	var out []AboutThread
	seen := map[string]bool{}
	for _, m := range w.Messages { // los más nuevos primero
		if seen[m.ThreadID] {
			continue
		}
		seen[m.ThreadID] = true
		g, ok := a.digest.cached(m.ThreadID)
		if !ok {
			continue
		}
		t := AboutThread{ThreadID: m.ThreadID, Subject: g.Subject, Status: g.Status, Next: g.Next}
		if n := len(g.Turns); n > 0 {
			last := g.Turns[n-1]
			t.LastFrom, t.LastMine = sender(last.From), last.Mine
			if len(last.Points) > 0 {
				t.Last = last.Points[0]
			}
			// Quién lo dijo de verdad (un reenvío de Viviana es de «Shopify App Store»), si el hilo ya se leyó entero.
			a.mu.Lock()
			ct, read := a.threads[m.ThreadID]
			account := a.account
			a.mu.Unlock()
			if read && len(ct.msgs) > 0 && ct.msgs[len(ct.msgs)-1].ID == last.ID {
				msgs := chatMessages(ct.msgs[len(ct.msgs)-1:], account)
				t.LastFrom, t.LastMine = msgs[0].Name, msgs[0].Mine
			}
		}
		out = append(out, t)
	}
	return out
}

func (a *app) message(id string) (gmail.Message, error) {
	a.mu.Lock()
	m, ok := a.bodies[id]
	a.mu.Unlock()
	if ok {
		return m, nil
	}
	c, err := a.gmailClient()
	if err != nil {
		return m, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	m, err = c.Get(ctx, id, true)
	if err != nil {
		return m, err
	}
	a.mu.Lock()
	a.bodies[id] = m
	a.mu.Unlock()
	return m, nil
}

func ctxTimeout(d time.Duration) (context.Context, context.CancelFunc) {
	return context.WithTimeout(context.Background(), d)
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func fail(w http.ResponseWriter, code int, err error) {
	writeJSON(w, code, map[string]string{"error": err.Error()})
}

func agent(root, serve string) launchagent.Agent {
	return launchagent.Agent{Label: "com.creditop.correo", Args: []string{"-serve", serve}, Root: root, Log: "correo.log"}
}

// correoAt: ¿en esa dirección contesta una API de correo?
func correoAt(addr string) bool {
	res, err := (&http.Client{Timeout: 3 * time.Second}).Get("http://" + addr + "/api/overview")
	if err != nil {
		return false
	}
	res.Body.Close()
	return res.StatusCode == http.StatusOK
}

func main() {
	// La consola (cli.go): `correo list|latest|read|search|…`. Va antes de los flags del servidor.
	// Lo que no es un comando NO arranca el servidor: un comando mal escrito levantaba la API y se quedaba colgado.
	// El servidor sólo sale con sus flags (`-serve`, `-once`, `-install`…), como lo llaman make, Cockpit y el LaunchAgent.
	if len(os.Args) > 1 {
		switch a := os.Args[1]; {
		case a == "help" || a == "-h" || a == "--help" || a == "-help":
			fmt.Println(cliHelp)
			os.Exit(0)
		case cliCommands[a]:
			root := os.Getenv("MY_TOOLS_ROOT")
			if root == "" {
				root, _ = os.Getwd()
			}
			os.Exit(runCLI(root, os.Args[1:]))
		case !strings.HasPrefix(a, "-"):
			fmt.Fprintln(os.Stderr, unknownCommand(a))
			os.Exit(2)
		}
	}
	serve := flag.String("serve", "127.0.0.1:5225", "dónde escucha la API (sólo 127.0.0.1)")
	every := flag.Duration("every", time.Minute, "cada cuánto mira Gmail")
	once := flag.Bool("once", false, "una lectura por consola, sin avisar, y sale")
	notifyTest := flag.Bool("notify-test", false, "manda un aviso de prueba de macOS y sale")
	install := flag.Bool("install", false, "la deja corriendo de fondo como LaunchAgent (desde el binario compilado)")
	uninstall := flag.Bool("uninstall", false, "saca el LaunchAgent (lo guardado se queda)")
	status := flag.Bool("status", false, "¿el LaunchAgent está cargado?")
	serverFlags := flag.Bool("flags", false, "lista estos flags del servidor y sale")
	flag.Parse()
	if *serverFlags {
		flag.CommandLine.SetOutput(os.Stdout)
		flag.PrintDefaults()
		return
	}

	root, err := os.Getwd()
	if err != nil {
		log.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(root, "connectors", "gmail")); err != nil {
		log.Fatalf("correo: corré desde la raíz de my-tools (no encuentro connectors/gmail en %s)", root)
	}
	exitOn := func(err error) {
		if err != nil {
			fmt.Fprintln(os.Stderr, "correo:", err)
			os.Exit(1)
		}
	}
	switch {
	case *notifyTest:
		// Apunta a la conversación más reciente que se sigue: tocarlo tiene que abrir Cockpit ahí.
		title, body, route := "Correo · prueba", "Así llega un aviso de un correo nuevo. Tocalo y abre Correo en Cockpit.", ""
		if st, err := openStore(filepath.Join(root, "correo", ".data")); err == nil {
			views, _ := st.view("")
			var best *MessageView
			var watch string
			for _, v := range views {
				for i := range v.Messages {
					if best == nil || v.Messages[i].Date.After(best.Date) {
						best, watch = &v.Messages[i], v.ID
					}
				}
			}
			if best != nil {
				title = "Correo · prueba: " + sender(best.From)
				body, route = best.Subject, threadRoute(watch, best.ThreadID)
			}
		}
		exitOn(macNotice(title, body, route, false))
		fmt.Println("aviso de prueba →", "cockpit://correo/"+route)
		return
	case *install:
		exitOn(agent(root, *serve).Install())
		return
	case *uninstall:
		exitOn(agent(root, *serve).Uninstall())
		return
	case *status:
		fmt.Println(agent(root, *serve).Status())
		return
	}

	st, err := openStore(filepath.Join(root, "correo", ".data"))
	if err != nil {
		log.Fatal(err)
	}
	data := filepath.Join(root, "correo", ".data")
	a := &app{store: st, digest: newDigester(data), translate: newTranslator(data), bodies: map[string]gmail.Message{}, threads: map[string]cachedThread{}, warming: map[string]bool{}, every: *every}
	if *once {
		exitOn(a.pass(false))
		o := a.overview(*every)
		fmt.Printf("%s · %d sin ver\n", o.Account, o.Unread)
		for _, w := range o.Watches {
			fmt.Printf("\n%s (%s) · %d sin ver\n", w.Name, w.Query, w.Unread)
			for i, m := range w.Messages {
				if i == 5 {
					break
				}
				fmt.Printf("  %s  %s · %s\n", m.Date.Format("2006-01-02 15:04"), m.From, m.Subject)
			}
		}
		return
	}

	if !strings.HasPrefix(*serve, "127.0.0.1:") {
		log.Fatal("correo: la API escucha sólo en 127.0.0.1")
	}
	ln, err := net.Listen("tcp", *serve)
	if err != nil && correoAt(*serve) {
		// Ya corre otra (la de fondo, o la de `make correo`): ésta espera y toma el relevo cuando se suelte. Así no
		// avisan dos del mismo correo.
		log.Printf("correo: la API ya corre en %s; espero a que se suelte para tomar el relevo", *serve)
		for err != nil {
			time.Sleep(15 * time.Second)
			ln, err = net.Listen("tcp", *serve)
		}
	}
	if err != nil {
		log.Fatal(err)
	}
	go a.translate.work(a.gmailClient)
	slackMentions.load(data) // tus menciones de Slack (slack.go)
	go slackMentions.run()
	go func() {
		for {
			if err := a.pass(true); err != nil {
				log.Printf("correo: %s", oneLine(err))
			}
			time.Sleep(*every)
		}
	}()

	mux := http.NewServeMux()
	registerSlack(mux) // tus menciones de Slack (slack.go)
	mux.HandleFunc("GET /api/overview", func(w http.ResponseWriter, r *http.Request) { writeJSON(w, http.StatusOK, a.overview(*every)) })
	mux.HandleFunc("POST /api/refresh", func(w http.ResponseWriter, r *http.Request) {
		go func() { _ = a.pass(true) }()
		writeJSON(w, http.StatusAccepted, map[string]bool{"ok": true})
	})
	mux.HandleFunc("GET /api/messages/{id}", func(w http.ResponseWriter, r *http.Request) {
		m, err := a.message(r.PathValue("id"))
		if err != nil {
			fail(w, http.StatusBadGateway, err)
			return
		}
		writeJSON(w, http.StatusOK, m)
	})
	// GET /api/thread/{hilo} — la conversación como chat (chat.go): cada mensaje con lo que dijo quien lo escribió, a
	// qué responde, sus adjuntos, el reenvío desenvuelto y la traducción guardada; `pending` son los ids que todavía no
	// tienen traducción. POST /api/thread/{hilo}/translate los traduce (unos segundos) y devuelve lo mismo, completo.
	mux.HandleFunc("GET /api/thread/{thread}", func(w http.ResponseWriter, r *http.Request) {
		a.serveThread(w, r.PathValue("thread"), false)
	})
	mux.HandleFunc("POST /api/thread/{thread}/translate", func(w http.ResponseWriter, r *http.Request) {
		a.serveThread(w, r.PathValue("thread"), true)
	})
	// GET /api/attachments/{correo}/{n}[?download=1] — el adjunto n del correo, por `messages.attachments.get` (el
	// mismo permiso de sólo lectura). Se abre en el navegador; con download=1, se baja.
	mux.HandleFunc("GET /api/attachments/{message}/{n}", a.serveAttachment)
	// GET /api/timeline/{seguimiento} — TODO lo que se habló en ese seguimiento, de todos sus hilos, en orden, como un
	// chat de grupo (cada mensaje con su hilo); POST …/translate traduce lo que falte y devuelve lo mismo.
	mux.HandleFunc("GET /api/timeline/{watch}", func(w http.ResponseWriter, r *http.Request) {
		a.serveTimeline(w, r.PathValue("watch"), false)
	})
	mux.HandleFunc("POST /api/timeline/{watch}/translate", func(w http.ResponseWriter, r *http.Request) {
		a.serveTimeline(w, r.PathValue("watch"), true)
	})
	// GET /api/digest/{hilo}[?refresh=1] — el desglose del hilo en español (digest.go): el guardado si el hilo no
	// cambió; si no, lo arma Gemini (unos segundos).
	mux.HandleFunc("GET /api/digest/{thread}", func(w http.ResponseWriter, r *http.Request) {
		c, err := a.gmailClient()
		if err != nil {
			fail(w, http.StatusBadGateway, err)
			return
		}
		g, err := a.digest.get(c, r.PathValue("thread"), r.URL.Query().Get("refresh") == "1")
		if err != nil {
			fail(w, http.StatusBadGateway, err)
			return
		}
		writeJSON(w, http.StatusOK, g)
	})
	// POST /api/read {"ids":[…]} o {"watch":"shopify"} (todos los de ese seguimiento) o {"all":true}.
	mux.HandleFunc("POST /api/read", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			IDs   []string `json:"ids"`
			Watch string   `json:"watch"`
			All   bool     `json:"all"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, err)
			return
		}
		ids := body.IDs
		if body.Watch != "" || body.All {
			ids = append(ids, a.store.unreadIDs(body.Watch)...)
		}
		if err := a.store.markRead(ids, time.Now()); err != nil {
			fail(w, http.StatusInternalServerError, err)
			return
		}
		writeJSON(w, http.StatusOK, a.overview(*every))
	})
	// POST /api/noreply {"ids":[…]} marca «no hace falta responder» (un acuse automático); con "undo":true lo saca.
	mux.HandleFunc("POST /api/noreply", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			IDs  []string `json:"ids"`
			Undo bool     `json:"undo"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(&body); err != nil || len(body.IDs) == 0 {
			fail(w, http.StatusBadRequest, fmt.Errorf("falta {\"ids\": [\"<id del correo>\"]}"))
			return
		}
		if err := a.store.markNoReply(body.IDs, body.Undo, time.Now()); err != nil {
			fail(w, http.StatusInternalServerError, err)
			return
		}
		writeJSON(w, http.StatusOK, a.overview(*every))
	})
	// POST /api/watches {"name":"Shopify","query":"from:shopify.com"} agrega (con "id", cambia); DELETE ?id= saca.
	mux.HandleFunc("POST /api/watches", func(w http.ResponseWriter, r *http.Request) {
		var body Watch
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8<<10)).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, err)
			return
		}
		if _, err := a.store.addWatch(body); err != nil {
			fail(w, http.StatusBadRequest, err)
			return
		}
		go func() { _ = a.pass(true) }()
		writeJSON(w, http.StatusOK, a.overview(*every))
	})
	mux.HandleFunc("DELETE /api/watches", func(w http.ResponseWriter, r *http.Request) {
		if err := a.store.removeWatch(r.URL.Query().Get("id")); err != nil {
			fail(w, http.StatusBadRequest, err)
			return
		}
		writeJSON(w, http.StatusOK, a.overview(*every))
	})
	log.Printf("correo: escuchando en %s, mirando Gmail cada %s", *serve, *every)
	log.Fatal(http.Serve(ln, mux))
}
