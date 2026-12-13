// Command navegador maneja por consola la sesión EN VIVO del navegador (la misma que se ve en el editor de
// `make jarvis`): abrir un sitio, mirar qué hay para tocar, actuar sobre un elemento por su número y
// verificar el resultado. Habla con la API (:5203), así que la interfaz tiene que estar levantada.
//
//	bin/jarvis open <url>                     abre la sesión en vivo en esa URL, en tu Chrome
//	bin/jarvis look [--all]                   la página actual: sus elementos numerados, con su localizador
//	                                             (los enlaces del menú y el pie se resumen; --all los muestra)
//	bin/jarvis click <n> | dblclick <n> | hover <n> | fill <n> <valor> | check <n> | uncheck <n>
//	              select <n> <valor> | press <n> <tecla> | upload <n> <archivo> | drag <n> <destino>
//	              (<n>: el número del último look, o un texto visible: dblclick "Revisar el informe")
//	bin/jarvis dialog accept|dismiss          cómo contestar los próximos alert/confirm (por defecto, aceptar)
//	bin/jarvis scroll [n]                     baja la página entera, o la zona con scroll n hasta el final
//	bin/jarvis goto <url> | back | reload
//	bin/jarvis text [buscar]                  el texto visible (o si aparece `buscar`)
//	bin/jarvis wait <texto> [segundos]        espera a que el texto se vea (queda como aserción en el script)
//	bin/jarvis value <n> [esperado]           el valor de un campo; con esperado, queda como toHaveValue
//	bin/jarvis download <n|texto|url>         baja lo que apunta un enlace (un export, un reporte) a .data/descargas
//	bin/jarvis read [--from N|--search t]     el texto de la pantalla, legible: los textos de ayuda de una configuración
//	bin/jarvis point <n> '<instrucción>'      modo guía: marca el elemento en la página en vivo y espera a que la
//	                                             persona lo haga (guide.go del servidor)
//	bin/jarvis changes                        lo que cambió en cada campo desde el último guardar (antes → después)
//	bin/jarvis chrome                         ¿está conectada la extensión de Chrome? ¿qué pestañas compartió la persona?
//	bin/jarvis start [--url U] '<meta>'       abre una sesión de Claude desde la conversación: el panel de la interfaz
//	              think '<texto>'               muestra cada comando, lo que piensa (think) y cómo terminó (finish,
//	              finish 'LISTO: …'             que guarda lo que pidió --keep: none · run (defecto) · flow · recipe)
//	bin/jarvis shot [--full] <archivo.png>    guarda lo que se ve ahora (--full: toda la página en páginas numeradas,
//	                                           archivo-01.png, -02…, bajando el scroll)
//	bin/jarvis steps | script | reset         los pasos hechos, como script de Playwright, o de cero
//	bin/jarvis report [meta]                  el paso a paso con una foto por paso (md, html y script)
//	bin/jarvis close                          cierra la sesión en vivo
//	bin/jarvis ask [--url URL] "<meta>"       Claude maneja la sesión en vivo hasta cumplir la meta (ask.go)
//
// Después de cada acción muestra la página como quedó. Los números valen para el ÚLTIMO `look`: si la página
// cambió entre medio, la acción se niega en vez de tocar otro elemento.
//
// CONVENCIÓN: identificadores en inglés, comentarios y texto visible en español.
package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"syscall"
	"time"

	"creditop/my-tools/jarvis/irreversible"
)

var api = envOr("JARVIS_API", "http://127.0.0.1:5203")

// lookAll: mostrar también los enlaces del menú, el encabezado y el pie, que se repiten en cada página y por
// defecto se resumen en una línea (cada look los repetía: tokens y lectura de más).
var lookAll bool

// lookQuery: look --search 'texto' muestra sólo los elementos cuyo nombre lo contiene.
var lookQuery string

func envOr(k, d string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return d
}

// tabID es la pestaña a la que le habla este comando (--session N o JARVIS_SESSION); vacía, la última que se abrió.
var tabID = envOr("JARVIS_SESSION", os.Getenv("JARVIS_SESION"))

// groupName es el grupo de la tarea (--group G o JARVIS_GROUP): sin --session, el comando va a la última sesión de
// ESE grupo (server/groups.go). groupColor, el color al crearlo (--color).
var groupName = os.Getenv("JARVIS_GROUP")
var groupColor = os.Getenv("JARVIS_GROUP_COLOR")

// asideMode: `start --aside` abre la pestaña de la sesión en la ventana aparte de Jarvis, no en la de la persona
// (server/aside.go).
var asideMode bool

// profileFlag: en qué perfil de Chrome abrir la página (`--profile <cuenta o nombre>` o JARVIS_PROFILE; vacío, el de
// la ventana con el foco). Sirve a `start`, `open` y `tabs new`; una sesión ya abierta sigue en el suyo
// (server/profiles.go). profileKey: la clave a la que lo resolvió el servidor al reservar la sesión (Tabs.Claim).
var profileFlag = os.Getenv("JARVIS_PROFILE")
var profileKey string

// takeTabFlag saca `--session N`, `--group G`, `--color C` y `--profile P` de los argumentos, estén donde estén.
func takeTabFlag(argv []string) []string {
	out := argv[:0:0]
	for i := 0; i < len(argv); i++ {
		if (argv[i] == "--session" || argv[i] == "--sesion" || argv[i] == "--pestana") && i+1 < len(argv) {
			tabID = argv[i+1]
			i++
			continue
		}
		if argv[i] == "--group" && i+1 < len(argv) {
			groupName = strings.TrimSpace(argv[i+1])
			i++
			continue
		}
		if argv[i] == "--color" && i+1 < len(argv) {
			groupColor = argv[i+1]
			i++
			continue
		}
		if argv[i] == "--profile" && i+1 < len(argv) {
			profileFlag = strings.TrimSpace(argv[i+1])
			i++
			continue
		}
		out = append(out, argv[i])
	}
	return out
}

func main() {
	os.Args = takeTabFlag(translateLegacy(os.Args))
	if len(os.Args) < 2 {
		help(os.Stdout)
		return
	}
	cmd, args := os.Args[1], os.Args[2:]
	// La ayuda y un comando que no existe se contestan ANTES de todo: ni aviso al panel ni levantar la API por Cockpit
	// (antes `--help` y un comando mal escrito esperaban a que arrancara Jarvis para recién decir que no era eso).
	switch {
	case cmd == "help" || cmd == "--help" || cmd == "-h":
		help(os.Stdout)
		return
	case !known(cmd):
		unknownCommand(cmd)
	}
	// En una sesión de Claude desde la conversación, cada comando aparece en el panel de la interfaz (si no hay
	// sesión abierta, el servidor lo ignora). Dentro de ask no: sus eventos ya van por su propio canal.
	inSession := cmd != "ask" && cmd != "start" && cmd != "chrome" && cmd != "think" && cmd != "finish" && cmd != "docs" && cmd != "recipe" && cmd != "recordings" && cmd != "levels" && os.Getenv("JARVIS_ASK") == "" && os.Getenv("JARVIS_EVENTS") == ""
	if inSession {
		panelEvent("act", "jarvis "+shellLine(os.Args[1:]))
	}
	// Si la API de Jarvis está apagada (la app oculta en Cockpit, o nadie la abrió), se levanta sola antes de pedirle
	// nada. `docs`, `recipe` y `recordings` no la usan.
	if cmd != "docs" && cmd != "recipe" && cmd != "receta" && cmd != "recordings" {
		ensureUp()
	}
	var err error
	switch cmd {
	case "start":
		err = begin(args)
	case "chrome":
		err = chromeCmd(args)
	case "docs":
		err = docsCmd(args)
	case "recipe", "receta":
		err = recipeCmd(args)
	case "tabs":
		err = tabsCmd(args)
	case "groups":
		err = groupsCmd(args)
	case "levels":
		err = levelsCmd(args)
	case "focus":
		err = focusCmd(args)
	case "cleanup":
		err = cleanupCmd(args)
	case "attention":
		err = attentionCmd(args)
	case "batch":
		err = batchCmd(args)
	case "flows":
		err = flowsCmd(args)
	case "console":
		err = consoleCmd(args)
	case "network":
		err = networkCmd(args)
	case "think":
		if len(args) == 0 {
			usage()
		}
		err = panelEvent("think", strings.Join(args, " "))
	case "finish":
		err = finish(args)
	case "project", "projects":
		err = projectCmd(args)
	case "ask":
		err = ask(args)
	case "open":
		err = open(args)
	case "device":
		err = device(args)
	case "ua":
		err = userAgent(args)
	case "look":
		for i := 0; i < len(args); i++ {
			switch args[i] {
			case "--all":
				lookAll = true
			case "--search":
				if i+1 < len(args) {
					lookQuery = strings.Join(args[i+1:], " ")
					i = len(args)
				}
			}
		}
		err = look(true)
	case "click", "dblclick", "hover", "check", "uncheck":
		err = act(cmd, args, false)
	case "fill", "select", "press", "upload", "drag":
		err = act(cmd, args, true)
	case "point":
		err = point(args)
	case "changes":
		err = changes()
	case "dialog":
		if len(args) < 1 || (args[0] != "accept" && args[0] != "dismiss") {
			usage()
		}
		err = call(http.MethodPost, "/api/live/dialog", map[string]bool{"dismiss": args[0] == "dismiss"}, nil)
		if err == nil {
			fmt.Printf("los próximos diálogos se van a %s\n", map[bool]string{true: "rechazar", false: "aceptar"}[args[0] == "dismiss"])
		}
	case "scroll": // sin número, la página entera; con número, una zona con scroll hasta el final
		if len(args) == 0 {
			err = nav("scroll", "")
		} else {
			err = act("scroll", args, false)
		}
	case "goto":
		if len(args) < 1 {
			usage()
		}
		if err = guideRefuses("goto"); err != nil {
			break
		}
		err = nav("goto", args[0])
	case "back", "forward", "reload":
		if err = guideRefuses(cmd); err != nil {
			break
		}
		err = nav(cmd, "")
	case "text":
		err = text(args)
	case "wait":
		err = wait(args)
	case "value":
		err = value(args)
	case "download":
		err = download(args)
	case "read":
		err = read(args)
	case "shot":
		err = shot(args)
	case "record":
		err = record(args)
	case "recordings":
		err = recordingsCmd(args)
	case "steps":
		err = steps()
	case "script":
		err = script()
	case "report":
		err = report(args)
	case "reset":
		err = call(http.MethodDelete, "/api/live/steps", nil, nil)
	case "close":
		err = call(http.MethodPost, "/api/live/stop", nil, nil)
	default:
		unknownCommand(cmd)
	}
	if err != nil {
		if inSession {
			panelEvent("fail", err.Error())
		}
		fmt.Fprintln(os.Stderr, "jarvis:", err)
		os.Exit(1)
	}
}

// usage: faltó un argumento. La ayuda va a stderr y sale 2; pedida (`help`), va a stdout y sale 0.
func usage() {
	help(os.Stderr)
	os.Exit(2)
}

// known: ¿main entiende este comando? `receta` es el nombre de antes de recipe.
func known(cmd string) bool {
	if cmd == "receta" {
		return true
	}
	for _, c := range commands {
		if c == cmd {
			return true
		}
	}
	return false
}

func help(w io.Writer) {
	fmt.Fprintln(w, `uso: bin/jarvis <comando>
  ua iphone|reset|'<agente>'   la pestaña se presenta con otro agente (en tu Chrome, para el wizard «como celular»); después, reload
  open <url> (en tu Chrome, con Jarvis) · look [--all | --search texto] · close
  click <n> · dblclick <n> · hover <n> · fill <n> <valor> · check <n> · uncheck <n> · select <n> <valor>
  press <n> <tecla> · upload <n> <archivo> · drag <n> <destino> · dialog accept|dismiss
  (<n> es el número del último look, o un texto visible entre comillas: click "Revisar el informe")
  scroll [n] · goto <url> · back · reload · text [buscar] · wait <texto> [s] · value <n> [esperado] · download <n|texto|url> · read [--from N | --search texto] · shot [--full] <archivo.png>
  point <n> '<instrucción>' (modo guía: marca y espera a la persona) · changes (lo que cambió en cada campo)
  docs [<herramienta> [apis|screens|cases|overview]] [--json]   lo que Jarvis sabe de cada herramienta (sin servidor)
  recipe <herramienta> <receta> [args]   corre una receta (bin/jarvis docs <herramienta> las lista)
  chrome   tus perfiles de Chrome: los conectados (cuenta, nombre, cuál es el activo: el de la ventana con el foco), los que
                        tienen Jarvis pero están cerrados y los que no lo tienen (lo lee de los archivos de Chrome)
  chrome name <perfil> '<nombre>'   le pone un nombre a un perfil («Trabajo»): Chrome no deja que la extensión lea el suyo
  start|open|tabs new … --profile <cuenta o nombre>   abre en ESE perfil de Chrome (una parte alcanza: --profile local-mart);
                        sin --profile, en el de la ventana con el foco. Una sesión ya abierta sigue en su perfil. Un perfil
                        con Jarvis que está cerrado se abre solo (sin ventana) y se espera a que se conecte
  start [--url U] '<meta>' · think '<texto>' · finish 'LISTO: …'   una sesión de Claude desde la conversación, a la vista en el panel
  start --keep none|run|flow|recipe '<meta>'   qué queda al terminar: none sólo investiga (no guarda nada) · run la corrida (defecto) ·
                        flow además el flujo, si terminó en LISTO · recipe además la receta por API (finish --recipe <nombre>)
  finish [--keep …] [--recipe nombre] [--flow app/id | --new-flow] 'LISTO: …'   --keep cambia al final lo que se pidió en start;
                        una grabación con el mismo recorrido (o nombre) que un flujo ACTUALIZA ése; --flow elige cuál, --new-flow fuerza uno nuevo
  flows [app] · flows show <app>/<id> · flows rm <app>/<id> · flows rename <app>/<id> 'nombre' · flows move <app>/<id> <proyecto>
                        · flows repairs <app>/<id> [--apply | --discard]   los flujos guardados, y los arreglos que propuso una repetición
  tabs [new [url] | close N]   las pestañas abiertas (cada una, su sesión); nueva abre otra (con la página).
                        Cualquier comando: --session N (o JARVIS_SESSION=N), o --group G (la última sesión de ese
                        grupo); sin eso, la última que se abrió.
  start [--project P] [--group G] [--color C] [--aside] [--profile P] [--url U] '<meta>'   (--aside: en una ventana aparte de Jarvis, sin foco: tu ventana queda limpia; --profile: en ese perfil de Chrome)   cada meta va a su sesión, en su grupo de pestañas de Chrome:
                        G si lo nombrás (si ya existe, se suma), si no uno con el nombre de la meta. Dos trabajos en
                        paralelo, cada uno con su --session (o su --group), no se pisan
  batch <app>/<flujo> --data datos.csv [--parallel 3] [--group G] [--aside] [--start /ruta] [--mode auto|fill]
                        [--confirm-production]
                        un flujo repetido con cada fila del CSV (columnas = datos del flujo, por su nombre), en N
                        sesiones a la vez; lo que pesa (borrar, apagar, pagar, enviar, publicar, elegir production o
                        master; guardar fuera de las apps de práctica) espera tu sí (🔔). Un flujo de producción
                        ("production": true) no arranca en auto sin --confirm-production. Al final, un resumen por fila
  console [--errors] [--search t] [--all] · network [--failed] [--search t] [--all]   la consola y la red de la
                        sesión (documento, fetch y xhr; --all, todo), sin abrir DevTools. --run <id|last>: las
                        guardadas de una corrida terminada (quedan con ella al hacer finish o al cerrar la sesión)
  attention '<motivo>' | attention --clear   la sesión necesita a la persona (un código, una llave, un login): 🔔 en
                        su pestaña, su grupo en rojo, un número en el ícono de Jarvis y la tarjeta marcada en Cockpit.
                        Se borra con --clear, al terminar la meta (finish) o al cerrar la sesión
  cleanup [--apply]     qué se puede cerrar y por qué: sesiones de Claude terminadas u olvidadas y pestañas huérfanas
                        (las que quedaron sin sesión tras un reinicio). Sin --apply sólo muestra; el barrido de
                        fondo cierra lo mismo solo (las terminadas a los 3 min, las olvidadas a los 10)
  focus [check | set <sitio> front|background|auto | follow on|off]   Claude trabaja de fondo (no te trae la pestaña)
                        salvo en los sitios «al frente» y en el modo guía; check mide el de la sesión con la
                        pestaña detrás; follow on vuelve a traerla en cada comando
  groups [close G [--force] | move N G | color G C]   los grupos y sus sesiones; cerrar uno entero, pasar una
                        sesión a otro (G = - la devuelve a «Jarvis»), cambiarle el color (`+strings.Join(groupColors, ", ")+`)
  levels [proyecto] [--json] | levels check <proyecto>   hasta dónde llegamos con cada tarea: 0 entendida · 1 a mano
                        con Claude · 2 interfaz automatizada · 3a API con tu sesión · 3b API propia · 4 CLI. Lo calcula
                        con la evidencia (flujo verificado, recetas que corrieron bien, CLI comprobado); check corre la
                        comprobación del CLI de cada tarea. El catálogo de tareas: jarvis/levels/<proyecto>.json
  project list [--json] · project <id> '<nombre>' <url> · project site <id> <host|*.dominio>   los proyectos son el
                        TRABAJO con una herramienta (VTEX, Shopify), no un dominio: tienen nombre y varios sitios. Una
                        sesión que arranca en uno de sus sitios guarda ahí; si el trabajo pasa por otro (subir a
                        YouTube el video de Shopify), abrila con start --project <id> o movelo después (flows move)
  record start [--keep-frames] | stop [video.mp4] | status   graba la pestaña en video (sólo la página, sin otras
                        ventanas); stop arma el mp4 con los tiempos reales y, con un archivo, lo copia ahí. Con el mp4
                        bien armado se borran los cuadros JPEG de esa grabación (--keep-frames los deja)
  recordings [prune-frames [--apply]]   las grabaciones en .data/recordings con lo que pesan; prune-frames dice
                        cuánto se libera borrando los cuadros de las que ya tienen su mp4 (sin --apply no borra nada)
  steps · script · report [meta] · reset
  ask [--url URL] [--steps 40] [--answer R] [--guide] "<meta>"   Claude maneja la sesión hasta cumplir la meta`)
}

// commands son los comandos que entiende main (los de antes, en castellano, se traducen al entrar: legacy.go). Sólo
// sirve para sugerir uno cuando se escribe mal: el switch de main es el que manda.
var commands = []string{"start", "chrome", "docs", "recipe", "tabs", "groups", "levels", "focus", "cleanup", "attention", "console", "network", "batch", "flows", "think", "finish", "project", "ask", "open", "device", "ua", "look",
	"click", "dblclick", "hover", "check", "uncheck", "fill", "select", "press", "upload", "drag", "point", "changes", "dialog",
	"scroll", "goto", "back", "forward", "reload", "text", "wait", "value", "download", "read", "shot", "record", "recordings", "steps", "script", "report",
	"reset", "close", "help"}

// suggest propone los comandos que empiezan con lo escrito, o de los que lo escrito es el comienzo («clic» → click,
// «clicks» → click). Nada más fino: una sugerencia equivocada es peor que ninguna.
func suggest(cmd string) []string {
	out := []string{}
	if len(cmd) < 2 {
		return out
	}
	for _, c := range commands {
		if strings.HasPrefix(c, cmd) || strings.HasPrefix(cmd, c) {
			out = append(out, c)
		}
	}
	return out
}

// unknownCommand dice CUÁL no se reconoció, en una línea: el uso entero (20 renglones) lo tapaba.
func unknownCommand(cmd string) {
	msg := fmt.Sprintf("jarvis: no conozco el comando «%s»", cmd)
	if near := suggest(cmd); len(near) > 0 {
		msg += " (¿quisiste decir " + strings.Join(near, " · ") + "?)"
	}
	fmt.Fprintln(os.Stderr, msg)
	fmt.Fprintln(os.Stderr, `  lo más usado: open <url> · look · click <n> · fill <n> <valor> · press <n> <tecla> · text [buscar] · steps · close
  todos los comandos: bin/jarvis help`)
	os.Exit(2)
}

// ensureUp: si el puerto de la API no contesta, le pide a Cockpit que levante Jarvis (`bin/cockpit ensure`, sin traerla
// al frente) y espera. Sólo con la API de siempre: con JARVIS_API puesto (una prueba) no se toca nada. Si no se puede,
// sigue, y el comando falla con su error de siempre.
func ensureUp() {
	if os.Getenv("JARVIS_API") != "" {
		return
	}
	u, err := url.Parse(api)
	if err != nil {
		return
	}
	if c, err := net.DialTimeout("tcp", u.Host, 1500*time.Millisecond); err == nil {
		c.Close()
		return
	}
	root, err := repoRoot()
	if err != nil {
		return
	}
	fmt.Fprintln(os.Stderr, "jarvis: la API estaba apagada: levantándola por Cockpit…")
	if out, err := exec.Command(filepath.Join(root, "bin", "cockpit"), "ensure", "jarvis").CombinedOutput(); err != nil {
		fmt.Fprintf(os.Stderr, "jarvis: no se pudo levantar sola: %s\n", strings.TrimSpace(string(out)))
	}
}

// ── la API ──

// transportError explica por qué no hubo respuesta. No es lo mismo que la API esté caída a que tarde: una acción
// larga (un clic que espera una descarga, un análisis pesado) pasa el tope del cliente con el servidor vivo, y decir
// «¿está levantado?» ahí lleva a relanzarlo o a repetir una acción que todavía está corriendo.
func transportError(err error, wait time.Duration) error {
	var ne net.Error
	switch {
	case errors.Is(err, syscall.ECONNREFUSED):
		return fmt.Errorf("la API no contesta en %s: ¿está levantado `make jarvis`? (%v)", api, err)
	case errors.As(err, &ne) && ne.Timeout():
		return fmt.Errorf("la API en %s no terminó de contestar en %.0f s. No la relances ni repitas el comando todavía: la acción puede seguir corriendo. Mirá `bin/jarvis steps` (lo que ya quedó hecho) y `bin/jarvis look` (%v)", api, wait.Seconds(), err)
	}
	return fmt.Errorf("no pude hablar con la API en %s: %v (¿está levantado `make jarvis`?)", api, err)
}

func call(method, path string, body, out any) error {
	var rd io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rd = bytes.NewReader(b)
	}
	req, _ := http.NewRequest(method, api+path, rd)
	req.Header.Set("Content-Type", "application/json")
	// Así el servidor sabe que es Claude: las pestañas que abre se cierran solas si las deja sin uso, y cada comando
	// cuenta como uso de la suya.
	req.Header.Set("X-Jarvis-Client", "cli")
	if tabID != "" {
		req.Header.Set("X-Jarvis-Tab", tabID)
	}
	if groupName != "" {
		req.Header.Set("X-Jarvis-Group", url.QueryEscape(groupName))
	}
	const wait = 120 * time.Second
	res, err := (&http.Client{Timeout: wait}).Do(req)
	if err != nil {
		return transportError(err, wait)
	}
	defer res.Body.Close()
	raw, readErr := io.ReadAll(res.Body)
	if readErr != nil { // el tope también corta la lectura del cuerpo: sin esto salía como un JSON roto
		return transportError(readErr, wait)
	}
	if res.StatusCode >= 300 {
		var e struct{ Error string }
		if json.Unmarshal(raw, &e) == nil && e.Error != "" {
			return errors.New(e.Error)
		}
		return fmt.Errorf("HTTP %d: %s", res.StatusCode, strings.TrimSpace(string(raw)))
	}
	if out != nil {
		if s, ok := out.(*string); ok {
			*s = string(raw)
			return nil
		}
		return json.Unmarshal(raw, out)
	}
	return nil
}

type control struct {
	ID       int
	Kind     string
	Name     string
	Action   string
	Form     int
	Best     int
	Checked  *bool
	Disabled bool
	Blocked  bool
	Frame    string
	Zone     string
	Box      struct{ X, Y, W, H int }
	AtEnd    *bool
	Options  []struct{ Value, Label string }
	Locators []struct {
		Kind, Code string
		Count      int
		Works      bool
	}
}

type liveState struct {
	Active bool
	// ProfileLabel: en qué perfil de Chrome corre la sesión (server/profiles.go).
	ProfileLabel string
	Device       string
	Site         string
	URL          string
	Title        string
	Version      int
	Page         *struct {
		Status   int
		Controls []control
		Console  []string
		Notices  []string
	}
	Steps []struct {
		Code, Error string
		OK          bool
	}
	Dialogs []string
	Height  int
	ScrollY float64
}

// La versión del último `look`, para que un número viejo no toque otro elemento.
func versionFile() string {
	dir, _ := os.UserCacheDir()
	return filepath.Join(dir, "jarvis", "look-version")
}

func saveVersion(v int) {
	_ = os.MkdirAll(filepath.Dir(versionFile()), 0o755)
	_ = os.WriteFile(versionFile(), []byte(strconv.Itoa(v)), 0o644)
}

// Y cómo se llamaba cada número en ese look: si la página cambió pero el número sigue nombrando lo mismo, la
// acción puede seguir.
func namesFile() string { return versionFile() + ".nombres" }

func saveNames(controls []control) {
	m := map[int]string{}
	for _, c := range controls {
		m[c.ID] = c.Name
	}
	b, _ := json.Marshal(m)
	_ = os.WriteFile(namesFile(), b, 0o644)
}

func lastName(id int) string {
	b, err := os.ReadFile(namesFile())
	if err != nil {
		return ""
	}
	m := map[int]string{}
	_ = json.Unmarshal(b, &m)
	return m[id]
}

func lastVersion() int {
	b, _ := os.ReadFile(versionFile())
	v, _ := strconv.Atoi(strings.TrimSpace(string(b)))
	return v
}

// ── los comandos ──

func open(args []string) error {
	var rest []string
	for _, a := range args {
		if err := engineFlag(a); err != nil {
			return err
		}
		if a != "--chrome" {
			rest = append(rest, a)
		}
	}
	if len(rest) < 1 {
		usage()
	}
	if err := startLive(rest); err != nil {
		return err
	}
	return look(true)
}

// engineFlag niega los flags del Chromium, que se sacó el 2026-11-07 (Jarvis corre sólo en el Chrome de la
// persona); `--chrome` se acepta y no hace nada, para los comandos viejos.
func engineFlag(a string) error {
	switch a {
	case "--chromium", "--movil", "--mobile":
		return fmt.Errorf("%s ya no existe: Jarvis corre sólo en tu Chrome (para verlo como teléfono: bin/jarvis ua iphone)", a)
	}
	return nil
}

// chromeReady dice si la extensión Jarvis está conectada; si no, no hay dónde abrir nada.
func chromeReady() error {
	var st struct {
		Connected bool `json:"connected"`
	}
	if err := call(http.MethodGet, "/api/chrome", nil, &st); err != nil {
		return err
	}
	if !st.Connected {
		return errors.New("Jarvis no está conectado en Chrome: abrí Chrome con la extensión Jarvis (o recargala en chrome://extensions)")
	}
	return nil
}

// device queda por compatibilidad: Jarvis corre sólo en tu Chrome.
func device(args []string) error {
	if len(args) == 0 || strings.EqualFold(args[0], "chrome") {
		fmt.Println("tu Chrome (la extensión Jarvis)")
		return nil
	}
	return errors.New("Jarvis corre sólo en tu Chrome (el Chromium se sacó el 2026-11-07): para verlo como teléfono, bin/jarvis ua iphone")
}

// startLive deja la sesión en vivo abierta en el sitio (o la URL) pedido, en una pestaña de tu Chrome, sin mostrar
// la página.
func startLive(args []string) error {
	if err := chromeReady(); err != nil {
		return err
	}
	raw := args[0]
	if !strings.Contains(raw, "://") {
		raw = "https://" + raw
		if strings.HasPrefix(args[0], "localhost") || strings.HasPrefix(args[0], "127.") || strings.HasPrefix(args[0], "[::1]") {
			raw = "http://" + args[0]
		}
	}
	u, err := url.Parse(raw)
	if err != nil || u.Host == "" {
		return fmt.Errorf("no es una URL: %q", args[0])
	}
	start := raw
	// El perfil de Chrome: el que resolvió el servidor al reservar la sesión (start) o el de --profile. Con uno, decide
	// el servidor (navega si la sesión ya está en ese sitio Y ese perfil; si no, la cierra y abre en el pedido).
	want := profileKey
	if want == "" {
		want = profileFlag
	}
	// Si ya hay una sesión en vivo: del mismo sitio, se reusa y se navega; de otro, se cierra primero.
	var st liveState
	if err := call(http.MethodGet, "/api/live/state", nil, &st); err == nil && st.Active && want == "" {
		if su, _ := url.Parse(st.URL); su != nil && su.Host == u.Host {
			return call(http.MethodPost, "/api/live/nav", map[string]string{"action": "goto", "url": start}, nil)
		}
		if err := call(http.MethodPost, "/api/live/stop", nil, nil); err != nil {
			return err
		}
		// Cerrar es asincrónico: se espera a que termine de verdad (con un segundo fijo a veces no alcanzaba).
		for i := 0; i < 50; i++ {
			var busy struct{ Busy bool }
			if err := call(http.MethodGet, "/api/state?since=999999999", nil, &busy); err == nil && !busy.Busy {
				break
			}
			time.Sleep(200 * time.Millisecond)
		}
	}
	q := "/api/live/start?url=" + url.QueryEscape(start)
	if asideMode {
		q += "&aside=1"
	}
	if want != "" {
		q += "&profile=" + url.QueryEscape(want)
	}
	return call(http.MethodPost, q, nil, nil)
}

func look(fresh bool) error {
	var st liveState
	path := "/api/live/state"
	if fresh {
		path += "?fresh=1"
	}
	if err := call(http.MethodGet, path, nil, &st); err != nil {
		return err
	}
	if !st.Active {
		return errors.New("no hay sesión en vivo: abrí una con `bin/jarvis open <sitio|url>`")
	}
	saveVersion(st.Version)
	fmt.Printf("%s\n%s\n", st.Title, st.URL)
	if st.Page == nil {
		fmt.Println("(todavía sin analizar)")
		return nil
	}
	saveNames(st.Page.Controls)
	if len(st.Page.Console) > 0 {
		fmt.Printf("⚠ %d errores de consola\n", len(st.Page.Console))
	}
	for _, d := range st.Dialogs {
		fmt.Printf("diálogo: %s\n", d)
	}
	for _, n := range st.Page.Notices {
		fmt.Printf("aviso: %s\n", n)
	}

	// Qué se muestra. En una página chica, todo (menos los enlaces del menú y el pie). En una grande (YouTube trae
	// 140 elementos, 21 «Más acciones» con rutas CSS de 20 niveles) eso es caro de leer: primero lo que está en
	// pantalla, los repetidos agrupados, con tope, y una línea que dice cuánto quedó afuera y cómo verlo.
	var pool []control
	navHidden := 0
	for _, c := range st.Page.Controls {
		if !lookAll && lookQuery == "" && c.Kind == "link" && (c.Zone == "navigation" || c.Zone == "banner" || c.Zone == "contentinfo") {
			navHidden++
			continue
		}
		if lookQuery != "" && !strings.Contains(fold(c.Name), fold(lookQuery)) {
			continue
		}
		pool = append(pool, c)
	}
	limit := 40
	if lookAll {
		limit = len(pool)
	}
	onScreen := func(c control) bool {
		return float64(c.Box.Y+c.Box.H) > st.ScrollY && float64(c.Box.Y) < st.ScrollY+float64(st.Height)
	}
	// Los repetidos (mismo tipo y nombre) se muestran una vez, con sus números.
	type group struct {
		first control
		nums  []int
	}
	var groups []*group
	byKey := map[string]*group{}
	for _, c := range pool {
		key := c.Kind + "|" + c.Name
		if g, ok := byKey[key]; ok && !lookAll && lookQuery == "" {
			g.nums = append(g.nums, c.ID+1)
			continue
		}
		g := &group{first: c, nums: []int{c.ID + 1}}
		byKey[key] = g
		groups = append(groups, g)
	}
	shown := groups
	offScreen := 0
	if len(groups) > limit {
		// Primero los que se ven, después los demás, en el orden de la página; hasta el tope.
		var vis, rest []*group
		for _, g := range groups {
			if onScreen(g.first) {
				vis = append(vis, g)
			} else {
				rest = append(rest, g)
			}
		}
		shown = append(vis, rest...)[:limit]
		sort.Slice(shown, func(i, j int) bool { return shown[i].first.ID < shown[j].first.ID })
		for _, g := range append(vis, rest...)[limit:] {
			if !onScreen(g.first) {
				offScreen++
			}
		}
	}
	kinds := map[string]string{"field": "campo", "select": "desplegable", "check": "casilla", "button": "botón", "link": "enlace", "scroll": "con scroll", "file": "archivo", "drag": "arrastrable"}
	for _, g := range shown {
		c := g.first
		loc := "SIN LOCALIZADOR ÚNICO"
		if c.Best >= 0 {
			loc = c.Locators[c.Best].Code
		}
		if !lookAll && len([]rune(loc)) > 110 {
			loc = trim(loc, 110) + "  (completo: look --all)"
		}
		extra := ""
		if c.Checked != nil {
			extra = map[bool]string{true: " [marcada]", false: " [sin marcar]"}[*c.Checked]
		}
		if c.AtEnd != nil {
			extra += map[bool]string{true: " [leída hasta el final]", false: " [falta bajar]"}[*c.AtEnd]
		}
		if c.Disabled {
			extra += " [deshabilitado]"
		}
		if c.Blocked {
			extra += " [detrás del modal]"
		}
		if c.Frame != "" {
			extra += " [en " + c.Frame + "]"
		}
		if len(g.nums) > 1 {
			nums := []string{}
			for i, n := range g.nums {
				if i == 6 {
					nums = append(nums, "…")
					break
				}
				nums = append(nums, strconv.Itoa(n))
			}
			extra += fmt.Sprintf(" ×%d (números %s)", len(g.nums), strings.Join(nums, ", "))
		}
		fmt.Printf("%3d  %-11s «%s»%s\n       %s\n", c.ID+1, kinds[c.Kind], trim(c.Name, 60), extra, loc)
		if len(c.Options) > 0 {
			opts := []string{}
			for _, o := range c.Options {
				opts = append(opts, fmt.Sprintf("%s=%q", o.Value, o.Label))
			}
			fmt.Printf("       opciones: %s\n", strings.Join(opts, " · "))
		}
	}
	if len(shown) < len(groups) {
		fmt.Printf("  (se muestran %d de %d · %d más abajo o arriba de la pantalla · look --search 'texto' para encontrar algo · look --all para todo)\n", len(shown), len(groups), offScreen)
	}
	if navHidden > 0 {
		fmt.Printf("  (+%d enlaces del menú, el encabezado y el pie: look --all)\n", navHidden)
	}
	if lookQuery != "" && len(pool) == 0 {
		fmt.Printf("  (nada se llama «%s»)\n", lookQuery)
	}
	return nil
}

// fold pasa a minúsculas y sin acentos, para buscar «Lose yourself» como «Lose Yourself».
func fold(s string) string {
	r := strings.NewReplacer("á", "a", "é", "e", "í", "i", "ó", "o", "ú", "u", "ü", "u", "ñ", "n")
	return r.Replace(strings.ToLower(s))
}

func act(action string, args []string, needsValue bool) error {
	if len(args) < 1 || (needsValue && len(args) < 2) {
		usage()
	}
	// Un objetivo vacío (un número que un script no encontró) no puede terminar en un clic sobre cualquier cosa.
	if strings.TrimSpace(args[0]) == "" {
		return errors.New("falta el elemento: un número del último look o su texto")
	}
	if action != "hover" {
		if err := guideRefuses(action); err != nil {
			return err
		}
	}
	name := args[0]
	if n, err := strconv.Atoi(args[0]); err == nil && n >= 1 {
		name = lastName(n - 1)
	}
	guardValue := ""
	if needsValue {
		guardValue = strings.Join(args[1:], " ")
	}
	if err := saveGuard(action, name, guardValue); err != nil {
		return err
	}
	body := map[string]any{"action": action, "version": lastVersion()}
	// El objetivo es el número de un elemento del último look o, si no es un número, su texto visible.
	if n, err := strconv.Atoi(args[0]); err == nil && n >= 1 {
		body["control"] = n - 1
		body["name"] = lastName(n - 1)
	} else {
		body["text"] = args[0]
	}
	if needsValue {
		value := strings.Join(args[1:], " ")
		if action == "upload" {
			if abs, err := filepath.Abs(value); err == nil {
				value = abs
			}
		}
		body["value"] = value
	}
	var step struct {
		Code    string
		Dialogs []string
		Note    string
	}
	if err := call(http.MethodPost, "/api/live/act", body, &step); err != nil {
		return err
	}
	for _, d := range step.Dialogs {
		fmt.Printf("diálogo: %s\n", d)
	}
	if step.Note != "" {
		fmt.Println(step.Note)
	}
	fmt.Printf("✓ %s\n\n", step.Code)
	return look(true)
}

func nav(action, target string) error {
	var out struct{ Note string }
	if err := call(http.MethodPost, "/api/live/nav", map[string]string{"action": action, "url": target}, &out); err != nil {
		return err
	}
	if out.Note != "" {
		fmt.Println(out.Note)
		fmt.Println("(la página no cambió: era una descarga)")
		return nil
	}
	return look(true)
}

func text(args []string) error {
	var out struct{ Text string }
	if err := call(http.MethodGet, "/api/live/text", nil, &out); err != nil {
		return err
	}
	if len(args) == 0 {
		fmt.Println(out.Text)
		return nil
	}
	needle := strings.Join(args, " ")
	if strings.Contains(out.Text, needle) {
		fmt.Printf("✓ aparece «%s»\n", needle)
		return nil
	}
	return fmt.Errorf("no aparece «%s»", needle)
}

// wait espera (en el servidor, con la espera de Playwright) a que el texto se vea, y queda como aserción del script.
func wait(args []string) error {
	if len(args) < 1 {
		usage()
	}
	needle, secs := args[0], 15
	if len(args) > 1 {
		if s, err := strconv.Atoi(args[1]); err == nil {
			secs = s
		}
	}
	var step struct{ Code string }
	if err := call(http.MethodPost, "/api/live/expect", map[string]any{"text": needle, "seconds": secs}, &step); err != nil {
		return err
	}
	fmt.Printf("✓ %s\n\n", step.Code)
	// Lo que se esperaba casi siempre cambió la página: se muestra como quedó, con los números nuevos.
	return look(true)
}

// download baja el recurso de un elemento (un enlace, o la imagen que envuelve) o de una URL.
func download(args []string) error {
	if len(args) < 1 {
		usage()
	}
	body := map[string]any{}
	switch n, err := strconv.Atoi(args[0]); {
	case err == nil && n >= 1:
		body["control"] = n - 1
	case strings.Contains(args[0], "://"):
		body["url"] = args[0]
	default:
		body["text"] = strings.Join(args, " ")
	}
	var step struct{ Code, Note string }
	if err := call(http.MethodPost, "/api/live/download", body, &step); err != nil {
		return err
	}
	fmt.Printf("✓ %s\n  %s\n", step.Code, step.Note)
	return nil
}

// read muestra el contenido principal de la página, legible: para investigar, mejor que el texto entero.
// read [--from N] pagina; read --search 'texto' muestra sólo lo que lo menciona, con el encabezado de su sección.
func read(args []string) error {
	from, query := 0, ""
	for i := 0; i < len(args); i++ {
		switch args[i] {
		case "--from":
			if i+1 < len(args) {
				from, _ = strconv.Atoi(args[i+1])
				i++
			}
		case "--search":
			if i+1 < len(args) {
				query = strings.Join(args[i+1:], " ")
				i = len(args)
			}
		}
	}
	var res struct {
		Title, URL, Updated string
		Lines, Links        []string
	}
	if err := call(http.MethodGet, "/api/live/read", nil, &res); err != nil {
		return err
	}
	fmt.Printf("%s\n%s\n", res.Title, res.URL)
	if res.Updated != "" {
		fmt.Printf("actualización que declara la página: %s\n", res.Updated)
	} else {
		fmt.Println("la página no declara fecha de actualización")
	}
	fmt.Println()
	if query != "" {
		// Cada coincidencia con el encabezado de su sección, para que el dato no quede suelto.
		heading, shown := "", 0
		for _, line := range res.Lines {
			if strings.HasPrefix(strings.TrimSpace(line), "#") {
				heading = strings.TrimSpace(line)
				continue
			}
			if strings.Contains(fold(line), fold(query)) {
				if heading != "" {
					fmt.Println(heading)
					heading = ""
				}
				fmt.Println(line)
				shown++
				if shown >= 40 {
					break
				}
			}
		}
		// Y los enlaces que lo mencionan, con su URL: en un sitio con cientos de enlaces, lo que se busca suele estar
		// entre ellos (se siguen con goto, o con click 'texto').
		linksShown := 0
		for _, l := range res.Links {
			if strings.Contains(fold(l), fold(query)) {
				if linksShown == 0 {
					fmt.Println("\nEnlaces que lo mencionan:")
				}
				fmt.Println("- " + l)
				if linksShown++; linksShown >= 20 {
					break
				}
			}
		}
		if shown == 0 && linksShown == 0 {
			fmt.Printf("(el contenido no menciona «%s»)\n", query)
		}
		return nil
	}
	// De a ~9 000 caracteres, para no inundar.
	budget, i := 9000, from
	for ; i < len(res.Lines) && budget > 0; i++ {
		fmt.Println(res.Lines[i])
		budget -= len(res.Lines[i])
	}
	if i < len(res.Lines) {
		fmt.Printf("\n(sigue: read --from %d · %d líneas en total)\n", i, len(res.Lines))
	} else if len(res.Links) > 0 {
		fmt.Println("\nEnlaces del contenido:")
		for i, l := range res.Links {
			if i == 40 {
				fmt.Printf("(+%d enlaces más: read --buscar 'texto' los filtra)\n", len(res.Links)-40)
				break
			}
			fmt.Println("- " + l)
		}
	}
	return nil
}

// value lee el valor de un campo; con un esperado, lo compara y queda como aserción (toHaveValue).
func value(args []string) error {
	if len(args) < 1 {
		usage()
	}
	body := map[string]any{}
	if n, err := strconv.Atoi(args[0]); err == nil && n >= 1 {
		body["control"] = n - 1
	} else {
		body["text"] = args[0]
	}
	if len(args) > 1 {
		body["expected"] = strings.Join(args[1:], " ")
	}
	var out struct {
		Value string
		Step  struct{ Code string }
	}
	if err := call(http.MethodPost, "/api/live/value", body, &out); err != nil {
		return err
	}
	if out.Step.Code != "" {
		fmt.Printf("✓ %s\n", out.Step.Code)
		return nil
	}
	fmt.Printf("«%s»\n", out.Value)
	return nil
}

// fullShot pide las páginas de toda la página y las guarda numeradas al lado del nombre pedido: «correo.png» deja
// correo-01.png, correo-02.png… (una sola página queda con el nombre tal cual).
func fullShot(name string) error {
	req, _ := http.NewRequest(http.MethodGet, api+"/api/live/shot?full=1", nil)
	req.Header.Set("X-Jarvis-Client", "cli")
	if tabID != "" {
		req.Header.Set("X-Jarvis-Tab", tabID)
	}
	if groupName != "" {
		req.Header.Set("X-Jarvis-Group", url.QueryEscape(groupName))
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	b, _ := io.ReadAll(res.Body)
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("HTTP %d: %s", res.StatusCode, strings.TrimSpace(string(b)))
	}
	var out struct {
		Pages [][]byte `json:"pages"`
	}
	if err := json.Unmarshal(b, &out); err != nil {
		return err
	}
	names := pageNames(name, len(out.Pages))
	for i, p := range out.Pages {
		if err := os.WriteFile(names[i].path, p, 0o644); err != nil {
			return err
		}
		fmt.Println(names[i].path)
	}
	return nil
}

type pageName struct {
	n    int
	path string
}

// pageNames: «carpeta/correo.png» con 3 páginas → correo-01.png, correo-02.png, correo-03.png.
func pageNames(name string, count int) []pageName {
	if count <= 1 {
		return []pageName{{1, name}}
	}
	ext := filepath.Ext(name)
	if ext == "" {
		ext = ".png"
	}
	base := strings.TrimSuffix(name, filepath.Ext(name))
	width := len(strconv.Itoa(count))
	if width < 2 {
		width = 2
	}
	out := make([]pageName, count)
	for i := range out {
		out[i] = pageName{i + 1, fmt.Sprintf("%s-%0*d%s", base, width, i+1, ext)}
	}
	return out
}

func shot(args []string) error {
	// --full: toda la página, bajando el elemento que se desplaza (la página o un panel, como en Gmail).
	full := false
	var rest []string
	for _, a := range args {
		if a == "--full" || a == "--completa" {
			full = true
			continue
		}
		rest = append(rest, a)
	}
	args = rest
	if len(args) < 1 {
		usage()
	}
	shotURL := api + "/api/live/shot"
	if full {
		return fullShot(args[0])
	}
	// La foto es binaria y no pasa por call: el encabezado de la pestaña va a mano (sin él, sacaba la de la última).
	req, _ := http.NewRequest(http.MethodGet, shotURL, nil)
	req.Header.Set("X-Jarvis-Client", "cli")
	if tabID != "" {
		req.Header.Set("X-Jarvis-Tab", tabID)
	}
	if groupName != "" {
		req.Header.Set("X-Jarvis-Group", url.QueryEscape(groupName))
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(res.Body)
		return fmt.Errorf("HTTP %d: %s", res.StatusCode, strings.TrimSpace(string(b)))
	}
	f, err := os.Create(args[0])
	if err != nil {
		return err
	}
	defer f.Close()
	if _, err := io.Copy(f, res.Body); err != nil {
		return err
	}
	fmt.Println(args[0])
	return nil
}

func steps() error {
	var st liveState
	if err := call(http.MethodGet, "/api/live/state", nil, &st); err != nil {
		return err
	}
	for i, s := range st.Steps {
		mark := "✓"
		if !s.OK {
			mark = "✗"
		}
		fmt.Printf("%2d %s %s", i+1, mark, s.Code)
		if s.Error != "" {
			fmt.Printf("  (%s)", s.Error)
		}
		fmt.Println()
	}
	return nil
}

// report escribe el paso a paso de la corrida (md, html con las fotos de cada paso y script) y dice dónde.
func report(args []string) error {
	path, err := writeReport(strings.Join(args, " "), "")
	if err != nil {
		return err
	}
	fmt.Println(path)
	return nil
}

func writeReport(goal, result string) (string, error) {
	return writeReportInfo(map[string]any{"meta": goal, "result": result})
}

// writeReportInfo escribe el reporte con todo lo que se sepa de la corrida (palabra final, costo, modelo…).
func writeReportInfo(info map[string]any) (string, error) {
	var out struct{ Dir, ID, URL string }
	if err := call(http.MethodPost, "/api/live/report", info, &out); err != nil {
		return "", err
	}
	lastRunID = out.ID
	return out.URL, nil
}

// lastRunID es la corrida que dejó el último reporte (ask la guarda como flujo).
var lastRunID string

func script() error {
	var s string
	if err := call(http.MethodGet, "/api/live/script", nil, &s); err != nil {
		return err
	}
	fmt.Print(s)
	return nil
}

func trim(s string, n int) string {
	if r := []rune(s); len(r) > n {
		return string(r[:n-1]) + "…"
	}
	return s
}

// ── modo guía y cambios ──

// guideRefuses: con JARVIS_GUIDE=1 (ask --guia) Claude no toca la página: la persona lo hace y él marca con
// point. Mirar, leer, bajar y pasar el mouse sí.
func guideRefuses(action string) error {
	if os.Getenv("JARVIS_GUIDE") != "1" {
		return nil
	}
	return fmt.Errorf("modo guía: no hacés %s vos. Marcá el elemento con `point <n> '<qué tiene que hacer>'` y esperá a que la persona lo haga", action)
}

// approvalFile lo escribe ask cuando la persona contesta que sí a un CONFIRMAR, y lo borra al terminar esa vuelta.
func approvalFile() string { return filepath.Join(must(os.UserCacheDir()), "jarvis", "aprobado") }

// saveGuard frena, cuando la maneja Claude (ask), un paso IRREVERSIBLE en un sitio real sin un sí de la persona en
// esta vuelta: un clic que borra, apaga, paga, envía o publica, elegir «production» o «master», desmarcar «Activo». Lo
// decide el CLI, no el modelo, con el criterio único de jarvis/irreversible (el mismo de la repetición del servidor).
// Guardar o aplicar NO frena acá: con Claude, «guardar y activar van solos» (Miguel, 2026-11-05); sí en una repetición
// automática, donde nadie está mirando lo que se guarda.
func saveGuard(action, name, value string) error {
	if os.Getenv("JARVIS_ASK") != "1" || irreversible.Step(action, name, value) != irreversible.Irreversible {
		return nil
	}
	var st liveState
	if err := call(http.MethodGet, "/api/live/state", nil, &st); err != nil || isPractice(st.URL) {
		return err
	}
	if _, err := os.Stat(approvalFile()); err == nil {
		return nil
	}
	return fmt.Errorf("%s: es irreversible en un sitio real y la persona todavía no dijo que sí. Terminá con CONFIRMAR, diciendo qué se va a borrar, apagar, pagar, enviar o pasar a producción", irreversible.Why(action, name, value))
}

func point(args []string) error {
	if len(args) < 2 {
		usage()
	}
	if strings.TrimSpace(args[0]) == "" {
		return errors.New("falta el elemento: un número del último look o su texto")
	}
	body := map[string]any{"version": lastVersion(), "instruction": strings.Join(args[1:], " ")}
	if n, err := strconv.Atoi(args[0]); err == nil && n >= 1 {
		body["control"] = n - 1
		body["name"] = lastName(n - 1)
	} else {
		body["text"] = args[0]
	}
	fmt.Println("esperando a la persona (hasta 100 s)…")
	var res struct {
		Done bool
		How  string
		Code string
	}
	if err := call(http.MethodPost, "/api/live/guide", body, &res); err != nil {
		return err
	}
	if !res.Done {
		fmt.Printf("✗ %s\n\n", res.How)
	} else {
		fmt.Printf("✓ %s", res.How)
		if res.Code != "" {
			fmt.Printf(" · %s", res.Code)
		}
		fmt.Print("\n\n")
	}
	return look(true)
}

func changes() error {
	var list []struct{ Field, Before, After string }
	if err := call(http.MethodGet, "/api/live/changes", nil, &list); err != nil {
		return err
	}
	if len(list) == 0 {
		fmt.Println("sin cambios en campos desde el último guardar")
		return nil
	}
	for _, c := range list {
		fmt.Printf("  «%s»: %s → %s\n", c.Field, quoteOrEmpty(c.Before), quoteOrEmpty(c.After))
	}
	return nil
}

func quoteOrEmpty(s string) string {
	if s == "" {
		return "(vacío)"
	}
	return "«" + s + "»"
}

// ── una sesión de Claude desde la conversación, a la vista en el panel ──

func panelEvent(kind, text string) error {
	return call(http.MethodPost, "/api/ask/external", map[string]string{"action": "event", "k": kind, "t": text}, nil)
}

// shellLine es el comando como se escribió, con comillas simples donde hacen falta.
func shellLine(args []string) string {
	out := make([]string, len(args))
	for i, a := range args {
		if a == "" || strings.ContainsAny(a, " \t'\"$!*?;&|<>()") {
			a = "'" + strings.ReplaceAll(a, "'", `'\''`) + "'"
		}
		out[i] = a
	}
	return strings.Join(out, " ")
}

func begin(args []string) error {
	start, keep, project := "", keepRun, ""
	for len(args) > 1 && (args[0] == "--keep" || args[0] == "--project") || len(args) > 0 && (args[0] == "--url" || args[0] == "--aside" || strings.HasPrefix(args[0], "--c") || args[0] == "--movil") {
		if args[0] == "--project" {
			project, args = args[1], args[2:]
			continue
		}
		if args[0] == "--keep" {
			if !validKeep(args[1]) {
				return fmt.Errorf("--keep %q no existe: none · run · flow · recipe", args[1])
			}
			keep, args = args[1], args[2:]
			continue
		}
		if err := engineFlag(args[0]); err != nil {
			return err
		}
		if args[0] == "--aside" {
			asideMode = true
			args = args[1:]
			continue
		}
		if args[0] == "--chrome" {
			args = args[1:]
			continue
		}
		if len(args) < 2 {
			usage()
		}
		start, args = args[1], args[2:]
	}
	goal := strings.TrimSpace(strings.Join(args, " "))
	if goal == "" {
		usage()
	}
	// Cada meta va en su GRUPO de pestañas de Chrome (--group G; sin él, uno con el nombre de la meta) y en una sesión
	// propia: así dos trabajos corren en paralelo sin pisarse. Con --session N se usa esa, ocupada o no.
	note, err := placeInGroup(goal, start)
	if err != nil {
		return err
	}
	if note != "" {
		fmt.Println(note)
	}
	pinTab()
	// Los pasos de cero, ANTES de ir a la URL: la corrida (y el flujo) son de esta meta, con la ida incluida.
	_ = call(http.MethodDelete, "/api/live/steps", nil, nil)
	if start != "" {
		if err := startLive([]string{start}); err != nil {
			return err
		}
	}
	if err := call(http.MethodPost, "/api/ask/external", map[string]string{"action": "begin", "meta": goal, "keep": keep, "project": project}, nil); err != nil {
		return err
	}
	where := ""
	if asideMode {
		where = ", en la ventana aparte"
	}
	var ls liveState
	if start != "" && call(http.MethodGet, "/api/live/state", nil, &ls) == nil && ls.ProfileLabel != "" {
		where += ", perfil de Chrome " + ls.ProfileLabel
	}
	fmt.Printf("sesión abierta en el panel, pestaña %s, grupo «%s»%s: %s\n", tabID, groupName, where, goal)
	fmt.Printf("al terminar queda: %s (--keep %s)\n", keepSays[keep], keep)
	fmt.Printf("seguí con --session %s en cada comando (o JARVIS_SESSION=%s): con otros trabajos en paralelo, así no caés en otra\n", tabID, tabID)
	fmt.Println()
	if start != "" {
		return look(true)
	}
	return nil
}

func finish(args []string) error {
	keep, recipe, into, newFlow := "", "", "", false
	for len(args) > 0 && args[0] == "--new-flow" || len(args) > 1 && (args[0] == "--keep" || args[0] == "--recipe" || args[0] == "--flow") {
		if args[0] == "--new-flow" {
			newFlow, args = true, args[1:]
			continue
		}
		if args[0] == "--flow" {
			into = args[1]
		} else if args[0] == "--keep" {
			if !validKeep(args[1]) {
				return fmt.Errorf("--keep %q no existe: none · run · flow · recipe", args[1])
			}
			keep = args[1]
		} else {
			recipe = args[1]
		}
		args = args[2:]
	}
	result := strings.TrimSpace(strings.Join(args, " "))
	if result == "" {
		usage()
	}
	var st struct {
		Meta string
		Keep string
	}
	_ = call(http.MethodGet, "/api/ask?desde=999999", nil, &st)
	goal := st.Meta
	if keep == "" {
		keep = st.Keep
	}
	if keep == "" { // una meta de antes de --keep, o sin start: como siempre
		keep = keepFlow
	}
	if keep != st.Keep {
		_ = call(http.MethodPost, "/api/ask/external", map[string]string{"action": "keep", "keep": keep}, nil)
	}
	defer call(http.MethodPost, "/api/ask/external", map[string]string{"action": "end"}, nil)
	_ = panelEvent("result", result)
	if keep == keepNone {
		var d struct{ Discarded string }
		_ = call(http.MethodPost, "/api/ask/external", map[string]string{"action": "discard"}, &d)
		fmt.Println("no guardé nada: era sólo investigar (--keep none). Para quedártela, se termina con finish --keep run|flow en lugar de finish a secas")
		return nil
	}
	url, err := writeReportInfo(map[string]any{"meta": goal, "result": result, "keyword": keyword(result), "source": "Claude desde la conversación"})
	if err != nil {
		return err
	}
	_ = panelEvent("report", url)
	fmt.Printf("la corrida, como video: %s\n", url)
	if lastRunID != "" {
		fmt.Printf("su consola y su red: bin/jarvis console --run %s · bin/jarvis network --run %s\n", lastRunID, lastRunID)
	}
	if keep == keepRun {
		fmt.Println("sin flujo (--keep run): un flujo se pide con --keep flow, en start o en finish")
		return nil
	}
	if keyword(result) != "LISTO" || lastRunID == "" || goal == "" {
		fmt.Println("sin flujo: sólo se guarda una meta que terminó en LISTO")
		return nil
	}
	var fl struct{ App, ID, Path, How string }
	if err := call(http.MethodPost, "/api/flows", map[string]any{"run": lastRunID, "name": goal, "into": into, "new": newFlow}, &fl); err != nil {
		return fmt.Errorf("no se guardó como flujo: %w", err)
	}
	_ = panelEvent("flow", fl.App+"/"+fl.ID)
	switch fl.How {
	case "same-steps":
		fmt.Printf("flujo actualizado (ya había uno con el mismo recorrido, %s/%s): %s · uno aparte: finish --new-flow\n", fl.App, fl.ID, fl.Path)
	case "same-name":
		fmt.Printf("flujo actualizado (ya había uno con el mismo nombre, %s/%s; los pasos cambiaron): %s · uno aparte: finish --new-flow\n", fl.App, fl.ID, fl.Path)
	case "into":
		fmt.Printf("flujo actualizado (el que pediste, %s/%s): %s\n", fl.App, fl.ID, fl.Path)
	default:
		fmt.Printf("flujo guardado: %s\n", fl.Path)
	}
	if keep == keepRecipe {
		return recipeFromFlow(fl.App, fl.Path, recipe)
	}
	return nil
}

// ── pestañas ──

type tabInfo struct {
	ID     string `json:"id"`
	Site   string `json:"site"`
	Title  string `json:"title"`
	URL    string `json:"url"`
	Active bool   `json:"active"`
	Goal   string `json:"meta"`
	Busy   bool   `json:"busy"`
	Last   bool   `json:"last"`
	// ByClaude: la abrió Claude; IdleSec: hace cuánto nadie la usa (las de Claude se cierran solas).
	ByClaude bool `json:"byClaude"`
	IdleSec  int  `json:"idleSec"`
	// Group y Color: el grupo de pestañas de Chrome de su tarea (vacío, el «Jarvis» de siempre).
	Group string `json:"group"`
	Color string `json:"color"`
	Aside bool   `json:"aside"` // en la ventana aparte de Jarvis
	// Viewing: la persona la tiene delante ahora.
	Viewing bool `json:"viewing"`
	// Attention: por qué la sesión necesita a la persona ahora (vacío, no).
	Attention string `json:"attention"`
	// Profile: en qué perfil de Chrome corre (con varios conectados, tabs lo dice).
	Profile string `json:"profile"`
}

func listTabs() ([]tabInfo, error) {
	var tabs []tabInfo
	err := call(http.MethodGet, "/api/tabs", nil, &tabs)
	return tabs, err
}

// pinTab fija la pestaña de este comando (la última, si no se dijo) y la deja en el entorno: lo que lance después
// (el Claude de ask y sus comandos) le habla a ESA, aunque mientras tanto se abran otras.
func pinTab() {
	if tabID == "" {
		tabs, _ := listTabs()
		for _, t := range tabs {
			if t.Last {
				tabID = t.ID
			}
		}
	}
	if tabID != "" {
		os.Setenv("JARVIS_SESSION", tabID)
		os.Setenv("JARVIS_SESION", tabID) // los scripts de antes
	}
	if groupName != "" {
		os.Setenv("JARVIS_GROUP", groupName)
	}
}

func tabsCmd(args []string) error {
	// new [url]: abre una pestaña y, con url, la página en ella. Lo que sigue va con --session N.
	if len(args) >= 1 && args[0] == "new" {
		var nt struct{ ID, Group string }
		if err := call(http.MethodPost, "/api/tabs", map[string]string{"group": groupName, "color": groupColor}, &nt); err != nil {
			return err
		}
		tabID = nt.ID
		in := ""
		if nt.Group != "" {
			in = " en el grupo «" + nt.Group + "»"
		}
		fmt.Printf("pestaña %s%s · seguí con --session %s (o JARVIS_SESSION=%s)\n", nt.ID, in, nt.ID, nt.ID)
		if len(args) == 1 {
			return nil
		}
		fmt.Println()
		return open(args[1:])
	}
	if len(args) == 2 && args[0] == "close" {
		if err := call(http.MethodDelete, "/api/tabs/"+args[1], nil, nil); err != nil {
			return err
		}
		fmt.Printf("pestaña %s cerrada\n", args[1])
		return nil
	}
	tabs, err := listTabs()
	if err != nil {
		return err
	}
	profiles := map[string]bool{}
	for _, t := range tabs {
		if t.Active && t.Profile != "" {
			profiles[t.Profile] = true
		}
	}
	for _, t := range tabs {
		mark := " "
		if t.Last {
			mark = "*"
		}
		where := "(vacía)"
		if t.Active {
			where = t.Title + " · " + t.URL
		}
		who := ""
		if t.Group != "" {
			who = " · grupo «" + t.Group + "»"
		}
		if t.Aside {
			who += " · ventana aparte"
		}
		if len(profiles) > 1 && t.Active && t.Profile != "" {
			who += " · perfil " + t.Profile
		}
		if t.Viewing {
			who += " · la estás mirando"
		}
		if t.Attention != "" {
			who += " · ⚠ te necesita: " + t.Attention
		}
		if t.Busy {
			who += " · Claude: " + t.Goal
		}
		if t.ByClaude && !t.Last && t.IdleSec >= 60 {
			who += fmt.Sprintf(" · sin uso hace %d min", t.IdleSec/60)
		}
		fmt.Printf("%s %s  %s%s\n", mark, t.ID, where, who)
	}
	fmt.Println("  (* la que atiende un comando sin --session · las que abrió Claude y deja sin uso se cierran solas)")
	return nil
}

// chromeCmd: `chrome` dice si la extensión está conectada, en qué perfiles y cuál es el activo; `chrome name <perfil>
// '<nombre>'` le pone un nombre a uno (server/profiles.go).
func chromeCmd(args []string) error {
	if len(args) > 0 && args[0] == "name" {
		if len(args) < 2 {
			return errors.New("uso: bin/jarvis chrome name <perfil: cuenta o parte de ella> '<nombre>' (sin nombre, se lo saca)")
		}
		var p struct{ Key, Email, Name string }
		if err := call(http.MethodPost, "/api/chrome/name", map[string]string{"profile": args[1], "name": strings.Join(args[2:], " ")}, &p); err != nil {
			return err
		}
		who := p.Email
		if who == "" {
			who = p.Key
		}
		if p.Name == "" {
			fmt.Printf("el perfil %s quedó sin nombre\n", who)
		} else {
			fmt.Printf("el perfil %s se llama «%s»: --profile '%s' lo elige\n", who, p.Name, p.Name)
		}
		return nil
	}
	if len(args) > 0 {
		return fmt.Errorf("chrome %s no existe: chrome · chrome name <perfil> '<nombre>'", args[0])
	}
	return chromeStatus()
}

type chromeView struct {
	TabID   int    `json:"tabId"`
	Focused bool   `json:"focused"`
	Title   string `json:"title"`
	URL     string `json:"url"`
}

// chromeStatus dice si la extensión de Chrome está conectada, en qué perfiles, cuál es el activo y qué pestañas puede
// manejar el navegador en él.
func chromeStatus() error {
	var st struct {
		Connected bool           `json:"connected"`
		Extension map[string]any `json:"extension"`
		Shared    []int          `json:"shared"`
		Attached  []int          `json:"attached"`
		Driving   bool           `json:"driving"`
		Clients   int            `json:"clients"`
		View      chromeView     `json:"view"`
		Profiles  []struct {
			Key       string     `json:"key"`
			Email     string     `json:"email"`
			Name      string     `json:"name"`
			Dir       string     `json:"dir"`
			Connected bool       `json:"connected"`
			Jarvis    bool       `json:"jarvis"`
			Active    bool       `json:"active"`
			Version   string     `json:"version"`
			View      chromeView `json:"view"`
			Attached  int        `json:"attached"`
		} `json:"profiles"`
	}
	if err := call(http.MethodGet, "/api/chrome", nil, &st); err != nil {
		return err
	}
	connected, closed := 0, 0
	for _, p := range st.Profiles {
		switch {
		case p.Connected:
			connected++
		case p.Jarvis:
			closed++
		}
	}
	if !st.Connected && closed == 0 {
		fmt.Println("Jarvis NO está conectado: cargá la extensión en chrome://extensions (jarvis/extension, «Cargar descomprimida») y tocá su ícono: la pestaña Jarvis tiene que decir «conectado»")
		return nil
	}
	if len(st.Profiles) > 0 {
		fmt.Printf("perfiles de Chrome: %d conectado(s), %d con Jarvis pero cerrado(s) (* el activo: sin --profile, una sesión nueva abre ahí)\n", connected, closed)
		for _, p := range st.Profiles {
			if !p.Connected {
				who := p.Email
				if who == "" {
					who = "sin cuenta de Google"
				}
				if p.Name != "" {
					who = "«" + p.Name + "» " + who
				}
				if p.Jarvis {
					sel := p.Name
					if sel == "" {
						sel = p.Email
					}
					fmt.Printf("  %s · con Jarvis, cerrado: --profile '%s' lo abre solo, sin ventana\n", who, sel)
				} else {
					fmt.Printf("  %s · sin Jarvis (se carga en chrome://extensions de ese perfil)\n", who)
				}
				continue
			}
			mark := " "
			if p.Active {
				mark = "*"
			}
			who := p.Email
			if who == "" && p.Key != "" {
				who = p.Key + " (sin cuenta de Google)"
			}
			if who == "" {
				who = "sin identificar (extensión anterior a la 0.2.19: recargala)"
			}
			if p.Name != "" {
				who = "«" + p.Name + "» " + who
			}
			look := "Chrome sin el foco en este perfil"
			if p.View.Focused {
				look = "con el foco: " + p.View.Title
			}
			fmt.Printf("%s %s · versión %s · %d pestaña(s) enganchada(s) · %s\n", mark, who, p.Version, p.Attached, look)
		}
		fmt.Println("  elegir uno: start --profile <cuenta, parte de ella o nombre> · ponerle nombre: chrome name <perfil> '<nombre>'")
		fmt.Println()
	}
	if !st.Connected {
		fmt.Println("ningún perfil conectado ahora: start --profile <perfil> abre uno de los de arriba")
		return nil
	}
	fmt.Printf("en el activo: versión %v · %d pestaña(s) que se pueden manejar · %d enganchada(s)\n", st.Extension["version"], len(st.Shared), len(st.Attached))
	if st.Driving {
		fmt.Printf("hay %d cliente(s) de Playwright manejando pestañas (sesiones de Jarvis, el harness)\n", st.Clients)
	}
	switch {
	case st.View.TabID == 0:
		fmt.Println("qué estás mirando: no se sabe (la extensión es anterior a la 0.2.13)")
	case !st.View.Focused:
		fmt.Println("qué estás mirando: nada de Chrome (estás en otra app)")
	default:
		fmt.Printf("estás mirando: %s · %s\n", st.View.Title, st.View.URL)
	}
	return nil
}

// userAgent cambia el agente de la pestaña de la sesión: `ua iphone` (el wizard de Creditop pide celular para validar
// identidad), `ua reset` (el del navegador) o uno escrito. La página se recarga después para que el servidor lo vea.
func userAgent(args []string) error {
	if len(args) == 0 {
		usage()
	}
	ua := strings.Join(args, " ")
	if strings.EqualFold(ua, "reset") || strings.EqualFold(ua, "escritorio") {
		ua = ""
	}
	var out struct {
		UA string `json:"ua"`
	}
	if err := call(http.MethodPost, "/api/live/ua", map[string]string{"ua": ua}, &out); err != nil {
		return err
	}
	fmt.Printf("agente: %s\n(recargá la página para que el servidor lo vea: bin/jarvis reload)\n", out.UA)
	return nil
}
