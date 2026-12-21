// cockpit maneja Cockpit (cockpit/, la app de escritorio de my-tools) por consola, para que Claude navegue las
// herramientas y cuente lo que hace mientras Miguel lo ve en vivo en el panel «Claude». Lo llama `bin/cockpit`.
//
//	bin/cockpit status [--json]          qué apps hay, cuáles están arriba y cuál está al frente
//	bin/cockpit open <app> [ruta]        trae una app al frente, en una ruta (#/… o /…)
//	bin/cockpit restart <app> [--wait]   reinicia una app (su servidor Go no se recarga solo) y Cockpit la recarga;
//	                                     con --wait vuelve recién cuando la app contesta de nuevo
//	bin/cockpit logs <app> [--lines 40] [--errors] [--cockpit]   lo último que escribió una app: su servidor de fondo
//	                                     si tiene uno; --cockpit, lo que levantó Cockpit (su Vite)
//	bin/cockpit say <texto…>             cuenta en el panel qué vas a hacer o qué encontraste
//	bin/cockpit apps                     los ids de las apps
//
// Cada herramienta que usa Claude ya llega sola al panel (el hook `cockpit` de Claude Code): `say` es para lo que
// los comandos no dicen — la intención, una conclusión, una pregunta.
package main

import (
	"encoding/json"
	"fmt"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"

	"creditop/my-tools/keyring/check"
	"creditop/my-tools/lib/cockpit"
)

func main() {
	os.Exit(run(os.Args[1:]))
}

func run(args []string) int {
	if len(args) == 0 || args[0] == "help" || args[0] == "-h" || args[0] == "--help" {
		fmt.Println(strings.TrimSpace(`
bin/cockpit — manejar Cockpit por consola (y que se vea en su panel «Claude»)

  bin/cockpit status [--json]       qué apps hay, cuáles están arriba y cuál está al frente
  bin/cockpit open <app> [ruta]     trae una app al frente, en una ruta: #/tareas/core-543 · /local/motai/asesor
  bin/cockpit doctor [--json] [--all]   ¿qué puedo usar ahora? Red, AWS, sesiones (playground, gh, asesores), el modelo
                                    de fondo, Cockpit y sus apps, y los servicios de fondo, en 1–3 s. --all suma bases,
                                    logs, eventos y servicios (lo de make keyring). Sale 1 si algo falla
  bin/cockpit ensure <app>          que esté arriba, sin traerla al frente (vuelve cuando contesta; sale 1 si no levantó)
  bin/cockpit restart <app> [--wait]  la reinicia para que tome un cambio en su servidor; Cockpit la recarga sola.
                                    --wait: vuelve cuando contesta de nuevo (hasta 90 s; sale 1 si no levantó)
  bin/cockpit server <app> on|off   su servidor prendido (corre siempre: de fondo, o Cockpit lo mantiene arriba) o
                                    apagado (se apaga ya y Cockpit no lo levanta al arrancar; abrirla lo levanta igual).
                                    Lo mismo que el interruptor «Servidor» del engranaje → Apps. El chat no se apaga
  bin/cockpit logs <app> [--lines 40] [--errors] [--cockpit]   lo último que escribió una app: en una de fondo (chat,
                                    sentinel, correo, jarvis, wally, knowledge, tempo, daily, pulse), su servidor;
                                    --cockpit, lo que levantó Cockpit. --errors, sólo lo que huele a falla
  bin/cockpit session [status|check|login]   la sesión del playground: cuándo vence, avisar si vence en menos de una
                                    hora (check; Cockpit lo corre cada 10 min) y entrar (login: el aviso lleva ahí)
  bin/cockpit session fake expired|soon|off   que la CARCASA vea la sesión así, para probar su aviso (no la dejes puesta)
  bin/cockpit say <texto…>          cuenta en el panel qué vas a hacer o qué encontraste
  bin/cockpit usage [--days 30] [--top 15] [--json]   el historial de uso: qué apps mirás y cuánto, cuáles no abriste,
                                    lo que usa Claude en cada una, lo que más tarda y cómo arrancan y se caen las apps
  bin/cockpit top [--top 12] [--group <nombre>] [--idle] [--notify] [--json]   qué gasta CPU y memoria en la Mac ahora, por herramienta
                                    (la app Monitor), y lo que lleva rato sin uso; --group Docker, sus programas y
                                    contenedores; --idle, sólo lo sin uso; --notify, avisa en la campana lo de 3 días o más (lo corre Cockpit cada hora); --history [--hours 6], los resúmenes de cada
                                    5 min (también con Cockpit cerrado)
  bin/cockpit guard [--limit 20] [--json] | on | off   lo que apagó solo el guardián (contenedores quietos con dueño,
                                    servidores sueltos sin conexiones, apps que no mirás con la Mac corta de memoria);
                                    off lo pone en pausa, on lo vuelve a prender
  bin/cockpit editor [status|on|off] [--json]   Cockpit (Code) como la app que abre el texto y el código en macOS:
                                    status, qué app abre hoy cada tipo; on, la pone (y guarda cuál había); off, devuelve
                                    cada tipo a la app que tenía
  bin/cockpit apps                  los ids de las apps

  LOS AVISOS (lib/notice; sirven con Cockpit cerrado)
  bin/cockpit notices [--app X] [--unread] [--limit N] [--json] [--read]   la bandeja: lo que avisó cada herramienta,
                                    lo callado y por qué. --read lo marca leído
  bin/cockpit notices settings [--set '<json>']   el no molestar, la pausa y el nivel de cada herramienta
  bin/cockpit notices clear [--app X]   borra el historial de la campana (todo, o el de una herramienta)
  bin/cockpit notify --title T [--body B] [--app X] [--url cockpit://…] [--important] [--sound]   manda un aviso
  bin/cockpit notify --test         un aviso de prueba por el avisador de Cockpit (pide su permiso a macOS)
  bin/cockpit mute <app> [all|important|none]   el nivel de una herramienta (sin nivel: none)
  bin/cockpit pause <1h|30m|off>    ningún aviso por un rato

Cada herramienta que usa Claude llega sola al panel (hook «cockpit»); say es para la intención y las conclusiones.`))
		return 0
	}
	// Un comando que no existe se dice antes de buscar a Cockpit: con Cockpit cerrado contestaba «no está abierto»,
	// que manda a abrir la app por un error de tipeo.
	switch args[0] {
	case "status", "apps", "open", "ensure", "restart", "server", "say", "logs", "doctor", "session", "notices", "notify", "mute", "pause", "usage", "top", "guard", "editor":
	default:
		fmt.Fprintf(os.Stderr, "cockpit: no conozco %q (bin/cockpit help)\n", args[0])
		return 2
	}
	// logs no pasa por Cockpit: lee el archivo, así sirve también con Cockpit cerrado o con la app caída.
	if args[0] == "logs" {
		return logs(args[1:])
	}
	// usage tampoco: lee el historial que anota Cockpit (usage.go), también con Cockpit cerrado.
	if args[0] == "usage" {
		return usageCmd(args[1:])
	}
	// top lee el monitor (127.0.0.1:5290, lo sirve Cockpit) o, cerrado, el historial.
	if args[0] == "top" {
		return topCmd(args[1:])
	}
	// editor: Cockpit como la app que abre el texto y el código en macOS (editor.go). No pasa por Cockpit.
	if args[0] == "editor" {
		return editorCmd(args[1:])
	}
	// guard lee el registro del guardián (guard.go), también con Cockpit cerrado.
	if args[0] == "guard" {
		return guardCmd(args[1:])
	}
	// doctor tampoco pasa por Cockpit: dice también si está cerrado.
	if args[0] == "doctor" {
		return doctor(args[1:])
	}
	// Los avisos tampoco: leen y escriben los archivos de lib/notice (notices.go).
	switch args[0] {
	case "notices":
		return notices(args[1:])
	case "notify":
		return notifyCmd(args[1:])
	case "mute":
		return muteCmd(args[1:])
	case "pause":
		return pauseCmd(args[1:])
	}
	// session tampoco: la sesión del playground (session.go). Cockpit corre `session check` cada 10 min.
	if args[0] == "session" {
		return session(args[1:])
	}
	// Una app que corre DE FONDO no la reinicia Cockpit (no es suya): se recompila y se recarga su LaunchAgent. Sirve
	// también con Cockpit cerrado.
	if args[0] == "restart" && len(args) > 1 {
		if bg, ok := background[args[1]]; ok && bg.installed() {
			return bg.reinstall(args[1])
		}
	}
	ctl, err := cockpit.Load(os.Getenv("HOME"))
	if err != nil {
		fmt.Fprintln(os.Stderr, "cockpit:", err)
		return 1
	}
	session := os.Getenv("COCKPIT_SESSION")
	const wait = 5 * time.Second
	switch args[0] {
	case "status", "apps":
		var st cockpit.Status
		if err := ctl.Do("GET", "/status", nil, &st, wait); err != nil {
			fmt.Fprintln(os.Stderr, "cockpit:", err)
			return 1
		}
		if len(args) > 1 && args[1] == "--json" {
			_ = json.NewEncoder(os.Stdout).Encode(st)
			return 0
		}
		// El ancho de las columnas sale de la lista: con uno fijo, wa-templates y marketplace corrían la fila.
		idW, nameW := 0, 0
		for _, a := range st.Apps {
			idW, nameW = max(idW, len([]rune(a.ID))), max(nameW, len([]rune(a.Name)))
		}
		for _, a := range st.Apps {
			if args[0] == "apps" {
				fmt.Println(a.ID)
				continue
			}
			mark, state, server := " ", "apagada", ""
			if !a.Server {
				server = "  · servidor apagado"
			}
			if a.ID == st.Current {
				mark = "▸"
			}
			if a.Ready {
				state = "arriba"
			}
			fmt.Printf("%s %-*s %-*s %s%s\n", mark, idW, a.ID, nameW, a.Name, state, server)
		}
		return 0
	case "open":
		if len(args) < 2 {
			fmt.Fprintln(os.Stderr, "uso: bin/cockpit open <app> [ruta]")
			return 2
		}
		route := ""
		if len(args) > 2 {
			route = args[2]
		}
		if err := ctl.Do("POST", "/open", map[string]string{"app": args[1], "route": route, "session": session}, nil, wait); err != nil {
			fmt.Fprintln(os.Stderr, "cockpit:", err)
			return 1
		}
		fmt.Printf("Cockpit: %s %s\n", args[1], route)
		return 0
	case "ensure":
		// Que la app esté arriba, sin traerla al frente: lo llaman los CLI cuando su API no contesta.
		if len(args) < 2 {
			fmt.Fprintln(os.Stderr, "uso: bin/cockpit ensure <app>")
			return 2
		}
		var res struct {
			Ready bool   `json:"ready"`
			Name  string `json:"name"`
		}
		if err := ctl.Do("POST", "/ensure", map[string]string{"app": args[1]}, &res, wait); err != nil {
			fmt.Fprintln(os.Stderr, "cockpit:", err)
			return 1
		}
		if res.Ready {
			fmt.Printf("Cockpit: %s ya estaba arriba\n", res.Name)
			return 0
		}
		start := time.Now()
		for time.Since(start) < 90*time.Second {
			time.Sleep(500 * time.Millisecond)
			var st cockpit.Status
			if err := ctl.Do("GET", "/status", nil, &st, wait); err != nil {
				continue
			}
			for _, a := range st.Apps {
				if a.ID == args[1] && a.Ready {
					fmt.Printf("Cockpit: %s levantó (%.1f s)\n", a.Name, time.Since(start).Seconds())
					return 0
				}
			}
		}
		fmt.Fprintf(os.Stderr, "cockpit: %s no levantó en 90 s (su log: bin/cockpit logs %s)\n", args[1], args[1])
		return 1
	case "restart":
		if len(args) < 2 {
			fmt.Fprintln(os.Stderr, "uso: bin/cockpit restart <app>")
			return 2
		}
		var out struct {
			Text string `json:"text"`
		}
		// Espera a que suelte el puerto (hasta 10 s) antes de volver a levantarla.
		if err := ctl.Do("POST", "/restart", map[string]string{"app": args[1]}, &out, 20*time.Second); err != nil {
			fmt.Fprintln(os.Stderr, "cockpit:", err)
			return 1
		}
		fmt.Println("Cockpit:", out.Text)
		// --wait: `restart` vuelve cuando la app SOLTÓ el puerto, no cuando levantó de nuevo; el comando que sigue le
		// pegaba a un servidor que todavía no estaba (2026-11-17: quince reinicios de Wally con un bucle de curl a mano).
		if len(args) > 2 && args[2] == "--wait" {
			start := time.Now()
			for time.Since(start) < 90*time.Second {
				time.Sleep(500 * time.Millisecond)
				var st cockpit.Status
				if err := ctl.Do("GET", "/status", nil, &st, wait); err != nil {
					continue
				}
				for _, a := range st.Apps {
					if a.ID == args[1] && a.Ready {
						fmt.Printf("Cockpit: %s contesta de nuevo (%.1f s)\n", a.Name, time.Since(start).Seconds())
						return 0
					}
				}
			}
			fmt.Fprintf(os.Stderr, "cockpit: %s no levantó en 90 s (su log: ~/Library/Logs/cockpit-%s.log)\n", args[1], args[1])
			return 1
		}
		return 0
	case "server":
		if len(args) < 3 || (args[2] != "on" && args[2] != "off") {
			fmt.Fprintln(os.Stderr, "uso: bin/cockpit server <app> on|off")
			return 2
		}
		var out struct {
			Text string `json:"text"`
		}
		// Apagar espera a que suelte el puerto (hasta 3 s) y launchctl: más que el resto.
		if err := ctl.Do("POST", "/server", map[string]string{"app": args[1], "state": args[2]}, &out, 30*time.Second); err != nil {
			fmt.Fprintln(os.Stderr, "cockpit:", err)
			return 1
		}
		fmt.Println("Cockpit:", out.Text)
		return 0
	case "say":
		text := strings.TrimSpace(strings.Join(args[1:], " "))
		if text == "" {
			fmt.Fprintln(os.Stderr, "uso: bin/cockpit say <texto…>")
			return 2
		}
		if err := ctl.Do("POST", "/say", map[string]string{"text": text, "session": session}, nil, wait); err != nil {
			fmt.Fprintln(os.Stderr, "cockpit:", err)
			return 1
		}
		return 0
	}
	fmt.Fprintf(os.Stderr, "cockpit: no conozco %q (bin/cockpit help)\n", args[0])
	return 2
}

// backgroundLogs: el registro del servidor de fondo (su LaunchAgent) de cada app que tiene uno, en ~/Library/Logs. Es
// el `Log` del launchagent.Agent de cada una (chat/server/agent.go, sentinel/server/agent.go, correo/server/main.go,
// jarvis/server/main.go, wally/server/main.go, knowledge-flow/server/main.go, tempo/server/main.go,
// tablero/server/cmd/daily/main.go; el pulso, Makefile `pulse-install`). Lo que levanta Cockpit va a
// cockpit-<id>.log: para una app de fondo es la copia de la interfaz (Vite) y no el servidor que corre, y antes se
// leía ésa cuando era la más nueva (la de knowledge se llena de «address already in use»).
var backgroundLogs = map[string]string{
	"chat":      "creditop-my-tools-chat.log",
	"sentinel":  "sentinel.log",
	"correo":    "correo.log",
	"jarvis":    "my-tools-jarvis.log",
	"wally":     "my-tools-wally.log",
	"knowledge": "my-tools-knowledge.log",
	"tempo":     "tempo.log",
	"daily":     "my-tools-daily.log",
	"pulse":     "tablero-pulso.log",
}

var errorLine = regexp.MustCompile(`(?i)error|panic|fatal|failed|no pude|no contest|refused|timeout|exception|✗`)

// logs muestra lo último del registro de una app: `bin/cockpit logs <app> [--lines N] [--errors] [--cockpit]`. En una
// app con servidor de fondo lee el de su LaunchAgent; --cockpit, la copia que levantó Cockpit (cockpit-<id>.log).
func logs(args []string) int {
	if len(args) == 0 || strings.HasPrefix(args[0], "-") {
		fmt.Fprintln(os.Stderr, "uso: bin/cockpit logs <app> [--lines 40] [--errors] [--cockpit]")
		return 2
	}
	app, lines, onlyErrors, fromCockpit := args[0], 40, false, false
	for i := 1; i < len(args); i++ {
		switch args[i] {
		case "--errors":
			onlyErrors = true
		case "--cockpit":
			fromCockpit = true
		case "--lines":
			if i+1 < len(args) {
				if n, err := strconv.Atoi(args[i+1]); err == nil && n > 0 {
					lines = n
				}
				i++
			}
		}
	}
	dir := filepath.Join(os.Getenv("HOME"), "Library", "Logs")
	cockpitLog := filepath.Join(dir, "cockpit-"+app+".log")
	// El del servidor de fondo si la app tiene uno y ya escribió; si no (o con --cockpit), el de Cockpit.
	path, other := cockpitLog, ""
	if name, ok := backgroundLogs[app]; ok && !fromCockpit {
		if _, err := os.Stat(filepath.Join(dir, name)); err == nil {
			path = filepath.Join(dir, name)
			if _, err := os.Stat(cockpitLog); err == nil {
				other = " · la copia de Cockpit: --cockpit"
			}
		}
	}
	st, err := os.Stat(path)
	if err != nil {
		fmt.Fprintf(os.Stderr, "cockpit: no hay registro de %q en %s (¿se abrió alguna vez? bin/cockpit apps da los ids)\n", app, dir)
		return 1
	}
	newest := st.ModTime()
	raw, err := os.ReadFile(path)
	if err != nil {
		fmt.Fprintln(os.Stderr, "cockpit:", err)
		return 1
	}
	// Los archivos son de megas como mucho; alcanza con mirar el final.
	if len(raw) > 2<<20 {
		raw = raw[len(raw)-2<<20:]
	}
	var keep []string
	for _, l := range strings.Split(strings.TrimRight(string(raw), "\n"), "\n") {
		if !onlyErrors || errorLine.MatchString(l) {
			keep = append(keep, l)
		}
	}
	if len(keep) > lines {
		keep = keep[len(keep)-lines:]
	}
	fmt.Printf("%s · escrito por última vez el %s%s%s\n", path, newest.Format("02/01/2006 15:04:05"),
		map[bool]string{true: " · sólo lo que huele a falla", false: ""}[onlyErrors], other)
	if len(keep) == 0 {
		fmt.Println("  (nada)")
		return 0
	}
	fmt.Println(strings.Join(keep, "\n"))
	return 0
}

// LAS APPS CON SERVICIO DE FONDO: su API es un LaunchAgent con un binario compilado, así que «tomar un cambio en su
// servidor» es recompilar y recargar (`make <app>-install`), no matar el proceso de un `make`.
type backgroundApp struct {
	label, target, port string
}

var background = map[string]backgroundApp{
	// El chat con su LaunchAgent lo cuida launchd, no Cockpit (que sólo lo levanta de respaldo): pedírselo a Cockpit
	// contestaba «lo cuida Cockpit solo».
	"chat":      {"com.creditop.my-tools.chat", "chat-install", "127.0.0.1:5185"},
	"wally":     {"com.creditop.my-tools.wally", "wally-install", "127.0.0.1:5229"},
	"jarvis":    {"com.creditop.my-tools.jarvis", "jarvis-install", "127.0.0.1:5203"},
	"sentinel":  {"com.creditop.sentinel", "sentinel-install", "127.0.0.1:5211"},
	"correo":    {"com.creditop.correo", "correo-install", "127.0.0.1:5225"},
	"knowledge": {"com.creditop.my-tools.knowledge", "knowledge-flow-install", "127.0.0.1:5233"},
	"tempo":     {"com.creditop.tempo", "tempo-install", "127.0.0.1:5257"},
}

func (b backgroundApp) installed() bool {
	_, err := os.Stat(filepath.Join(os.Getenv("HOME"), "Library", "LaunchAgents", b.label+".plist"))
	return err == nil
}

func (b backgroundApp) reinstall(app string) int {
	root := os.Getenv("MY_TOOLS_ROOT")
	if root == "" {
		root, _ = os.Getwd()
	}
	fmt.Printf("cockpit: %s corre de fondo: recompilando y recargando (make %s)…\n", app, b.target)
	cmd := exec.Command("make", b.target)
	cmd.Dir = root
	if out, err := cmd.CombinedOutput(); err != nil {
		fmt.Fprintf(os.Stderr, "cockpit: make %s falló: %v\n%s", b.target, err, out)
		return 1
	}
	// Si además Cockpit o una terminal tenían SU copia escuchando (la de fondo espera el puerto), también se reinicia:
	// si no, seguiría contestando la de antes, con el código viejo. Sin Cockpit, o si no era suya, no pasa nada.
	if ctl, err := cockpit.Load(os.Getenv("HOME")); err == nil {
		_ = ctl.Do("POST", "/restart", map[string]string{"app": app}, nil, 20*time.Second)
	}
	start := time.Now()
	time.Sleep(time.Second)
	for time.Since(start) < 90*time.Second {
		if c, err := net.DialTimeout("tcp", b.port, time.Second); err == nil {
			c.Close()
			fmt.Printf("Cockpit: %s contesta de nuevo (%.1f s)\n", app, time.Since(start).Seconds())
			return 0
		}
		time.Sleep(500 * time.Millisecond)
	}
	fmt.Fprintf(os.Stderr, "cockpit: %s no levantó en 90 s (su log: bin/cockpit logs %s)\n", app, app)
	return 1
}

// doctor: «¿qué puedo usar ahora?», para un agente antes de empezar. Son las sondas rápidas del llavero (keyring/check):
// no es otra herramienta, es su entrada corta. Dice sólo lo que hay que saber: una línea por fila, y sale 1 si algo
// falla.
func doctor(args []string) int {
	asJSON, all := false, false
	for _, a := range args {
		switch a {
		case "--json":
			asJSON = true
		case "--all":
			all = true
		}
	}
	// Las sondas buscan connectors/ desde donde se corre: se corre desde la raíz de my-tools.
	if root := os.Getenv("MY_TOOLS_ROOT"); root != "" {
		_ = os.Chdir(root)
	}
	groups := check.Quick
	if all {
		groups = check.Groups
	}
	probes, _ := check.Select(groups) // check.Quick y check.Groups existen siempre
	rows := check.Run(probes, 12*time.Second)
	failed := 0
	for _, r := range rows {
		if r.State == check.Fail {
			failed++
		}
	}
	if asJSON {
		_ = json.NewEncoder(os.Stdout).Encode(map[string]any{"ok": failed == 0, "failed": failed, "checks": rows})
	} else {
		group := ""
		for _, g := range check.Groups {
			for _, r := range rows {
				if r.Group != g {
					continue
				}
				if group != g {
					group = g
					fmt.Printf("\n  %s\n", strings.ToUpper(check.GroupLabel[g]))
				}
				line := fmt.Sprintf("    %s %-18s %s", check.Mark(r.State), r.Name, r.Detail)
				if r.Expires != nil {
					line += " · " + check.UntilText(*r.Expires)
				}
				fmt.Println(line)
			}
		}
		if failed > 0 {
			fmt.Printf("\n  %d con falla: lo que dependa de eso no va a andar.\n", failed)
		} else {
			fmt.Println("\n  Todo lo necesario está disponible.")
		}
	}
	if failed > 0 {
		return 1
	}
	return 0
}
