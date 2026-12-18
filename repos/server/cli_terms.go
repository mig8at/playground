package main

// `repos terms`: el anfitrión de las consolas (term_host.go) por consola. Para ver si está, qué shells tiene, y apagarlo
// (que tome un cambio de term.go o term_host.go): `terms stop --apply` cierra TODAS las consolas de Code.

import (
	"context"
	"fmt"
	"strings"
	"text/tabwriter"
)

func cliTerms(ctx context.Context, pos []string, flags map[string]string) (cliOut, error) {
	c := newTermClient(defaultTermSock(), "", "")
	sub := "list"
	if len(pos) > 0 {
		sub = pos[0]
	}
	switch sub {
	case "list", "ls":
		if !c.up() {
			return cliOut{data: map[string]any{"running": false, "terms": []any{}}, text: "console host not running (no consoles)\n"}, nil
		}
		info, err := c.info(ctx)
		if err != nil {
			return cliOut{}, err
		}
		list, err := c.list(ctx)
		if err != nil {
			return cliOut{}, err
		}
		var b strings.Builder
		fmt.Fprintf(&b, "console host: pid %d, up since %s, protocol %d (this binary: %d)\n", info.Pid, info.Started, info.Proto, termProto)
		if len(list) > 0 {
			tw := tabwriter.NewWriter(&b, 0, 4, 2, ' ', 0)
			fmt.Fprintln(tw, "ID\tCWD\tALIVE\tATTACHED\tSTARTED")
			for _, t := range list {
				fmt.Fprintf(tw, "%v\t%v\t%v\t%v\t%v\n", t["id"], t["cwd"], t["alive"], t["attached"], t["started"])
			}
			tw.Flush()
		}
		return cliOut{data: map[string]any{"running": true, "host": info, "terms": list}, text: b.String()}, nil
	case "stop":
		if !c.up() {
			return cliOut{data: map[string]any{"running": false}, text: "console host not running\n"}, nil
		}
		info, err := c.info(ctx)
		if err != nil {
			return cliOut{}, err
		}
		if _, ok := flags["apply"]; !ok {
			return cliOut{data: map[string]any{"running": true, "host": info, "applied": false},
				text: fmt.Sprintf("would stop the console host (pid %d) and close its %d console(s) in Code; --apply does it\n", info.Pid, info.Terms)}, nil
		}
		n, err := c.stop(ctx)
		if err != nil {
			return cliOut{}, err
		}
		return cliOut{data: map[string]any{"stopped": true, "closed": n}, text: fmt.Sprintf("stopped the console host; closed %d console(s)\n", n)}, nil
	}
	return cliOut{}, usage("terms takes list or stop")
}
