package main

/* Estar pendiente de una conversación, para Claude (Miguel, 2026-12-17): la suscripción vive en el servidor del chat
 * (chat/server/watches.go), por sesión de Claude, y sabe hasta dónde le llegó. Tres comandos:
 *
 *   watch <who>… | --all     suscribe ESTA sesión (CLAUDE_CODE_SESSION_ID) a esas conversaciones; sólo le llega eso
 *   next                     espera lo próximo de sus conversaciones y sale al recibirlo: Claude lo deja de fondo
 *                            (run_in_background) y Claude Code lo despierta cuando termina. No caduca, como el Monitor
 *                            (30 min); lo que llegue mientras nadie espera queda para el próximo `next`
 *   unwatch [<who>…]         deja de seguir una, o todas
 *
 * Es lo que reemplaza al Monitor sobre `follow`, que caducaba sin avisar y perdía lo que caía en el hueco. */

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

type watch struct {
	Session string   `json:"session"`
	Label   string   `json:"label"`
	Convs   []string `json:"convs"`
	All     bool     `json:"all"`
	Mine    bool     `json:"mine"`
	After   int      `json:"after"`
	Since   string   `json:"since"`
	Polled  string   `json:"polled"`
	Waiting bool     `json:"waiting"`
}

// sessionID: la sesión de Claude que se suscribe. `--session` gana; si no, la de Claude Code.
func sessionID(args []string) (string, []string) {
	s, rest := flagValue(args, "--session")
	if s == "" {
		s = os.Getenv("CLAUDE_CODE_SESSION_ID")
	}
	if s == "" {
		fail(errors.New("no Claude session here: run it from a Claude Code session (CLAUDE_CODE_SESSION_ID) or pass --session <id>"))
	}
	return s, rest
}

func describeWatch(w watch) string {
	what := strings.Join(w.Convs, ", ")
	if w.All {
		what = "every conversation"
	}
	if w.Mine {
		what += " (yours too)"
	}
	return what
}

func runWatch(args []string) {
	asJSON, rest := hasFlag(args, "--json")
	list, rest := hasFlag(rest, "--list")
	if list {
		noUnknownFlags(rest)
		var out struct {
			Watches []watch `json:"watches"`
		}
		if err := call("GET", "/api/watches", nil, &out); err != nil {
			fail(err)
		}
		if asJSON {
			printJSON(out)
			return
		}
		if len(out.Watches) == 0 {
			fmt.Println("no Claude session is watching a conversation")
			return
		}
		me := os.Getenv("CLAUDE_CODE_SESSION_ID")
		for _, w := range out.Watches {
			state := "nobody waiting (bin/chat next is not running)"
			if w.Waiting {
				state = "waiting"
			}
			mark := " "
			if w.Session == me {
				mark = "›"
			}
			fmt.Printf("%s %s  %s  · %s  %s\n", mark, w.Session[:min(8, len(w.Session))], describeWatch(w), state, w.Label)
		}
		return
	}
	session, rest := sessionID(rest)
	all, rest := hasFlag(rest, "--all")
	mine, rest := hasFlag(rest, "--mine")
	label, rest := flagValue(rest, "--label")
	noUnknownFlags(rest)
	if !all && len(rest) == 0 {
		fail(errors.New("usage: bin/chat watch <who>… | --all [--mine] [--label <text>]"))
	}
	var convs []string
	if len(rest) > 0 {
		h, err := history(-1)
		if err != nil {
			fail(err)
		}
		for _, w := range rest {
			with, err := resolve(w, conversations(h))
			if err != nil {
				fail(err)
			}
			convs = append(convs, with)
		}
	}
	var w watch
	if err := call("POST", "/api/watches", map[string]any{"session": session, "convs": convs, "all": all, "mine": mine, "label": label}, &w); err != nil {
		fail(err)
	}
	if asJSON {
		printJSON(w)
		return
	}
	fmt.Printf("watching %s for this session; only new messages from now on count.\n", describeWatch(w))
	fmt.Println("now run `bin/chat next` in the background (run_in_background): it ends at the next message and wakes you up. Run it again after each one.")
}

func runUnwatch(args []string) {
	session, rest := sessionID(args)
	asJSON, rest := hasFlag(rest, "--json")
	noUnknownFlags(rest)
	paths := []string{"/api/watches/" + url.PathEscape(session)}
	if len(rest) > 0 {
		h, err := history(-1)
		if err != nil {
			fail(err)
		}
		paths = nil
		for _, w := range rest {
			conv := "all"
			if w != "--all" && w != "all" {
				if conv, err = resolve(w, conversations(h)); err != nil {
					fail(err)
				}
			}
			paths = append(paths, "/api/watches/"+url.PathEscape(session)+"?conv="+url.QueryEscape(conv))
		}
	}
	var last map[string]any
	for _, p := range paths {
		last = map[string]any{}
		if err := call("DELETE", p, nil, &last); err != nil {
			fail(err)
		}
	}
	if asJSON {
		printJSON(last)
		return
	}
	if removed, _ := last["removed"].(bool); removed || len(rest) == 0 {
		fmt.Println("this session no longer watches any conversation")
		return
	}
	fmt.Println("stopped watching " + strings.Join(rest, ", "))
}

// nextClient: una espera dura hasta 10 min del lado del servidor; el cliente le da un margen.
var nextClient = &http.Client{Timeout: 11 * time.Minute}

func runNext(args []string) {
	session, rest := sessionID(args)
	asJSON, rest := hasFlag(rest, "--json")
	limitArg, rest := flagValue(rest, "--timeout")
	noUnknownFlags(rest)
	limit, err := parseWait(limitArg)
	if err != nil {
		fail(err)
	}
	var deadline time.Time
	if limit > 0 {
		deadline = time.Now().Add(limit)
	}
	down := false
	for deadline.IsZero() || time.Now().Before(deadline) {
		wait := 600
		if !deadline.IsZero() {
			wait = max(1, min(wait, int(time.Until(deadline).Seconds())))
		}
		res, err := nextClient.Get(fmt.Sprintf("%s/api/watches/%s/next?timeout=%d", base(), url.PathEscape(session), wait))
		if err != nil {
			// el servidor se reinicia (o se reinstala): se sigue esperando, sin perder nada (el servidor guarda hasta dónde llegó)
			if !down {
				fmt.Fprintln(os.Stderr, "⚠ the chat server is not answering; still waiting")
				down = true
			}
			time.Sleep(5 * time.Second)
			continue
		}
		down = false
		var out historyResponse
		var e struct {
			Error string `json:"error"`
		}
		switch res.StatusCode {
		case http.StatusNoContent:
			res.Body.Close()
			continue
		case http.StatusOK:
			err = decodeBody(res, &out)
		default:
			_ = decodeBody(res, &e)
			if e.Error == "" {
				e.Error = res.Status
			}
			fmt.Fprintln(os.Stderr, "✗ "+e.Error)
			os.Exit(2)
		}
		if err != nil || len(out.Messages) == 0 {
			continue
		}
		// Si traen imágenes, el chat las baja a los pocos segundos: se espera hasta 15 s para dar su ruta local.
		for i := 0; i < 15; i++ {
			pending := false
			for _, m := range out.Messages {
				pending = pending || pendingImages(m, out.Files)
			}
			if !pending {
				break
			}
			time.Sleep(time.Second)
			if fresh, err := history(out.Messages[0].Seq - 1); err == nil {
				out.Files = fresh.Files
			}
		}
		for _, m := range out.Messages {
			if asJSON {
				printJSON(withPaths(m, out.Files))
			} else {
				printEntry(m, out.Files)
			}
		}
		if !asJSON {
			fmt.Println("(to keep watching, run `bin/chat next` in the background again)")
		}
		return
	}
	fmt.Fprintln(os.Stderr, "nothing arrived in time")
	os.Exit(3)
}

func decodeBody(res *http.Response, out any) error {
	defer res.Body.Close()
	return json.NewDecoder(res.Body).Decode(out)
}
