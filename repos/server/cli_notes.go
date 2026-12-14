package main

// `repos notes …`: las notas del editor de Muelle por consola (notes.go), para que un agente deje o lea una sin la app.

import (
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"text/tabwriter"
)

// cliNotesDir: repos/.data/notes de my-tools (MY_TOOLS_ROOT lo pone bin/repos; las pruebas, REPOS_NOTES_DIR).
func cliNotesDir() string {
	if d := os.Getenv("REPOS_NOTES_DIR"); d != "" {
		return d
	}
	root := os.Getenv("MY_TOOLS_ROOT")
	if root == "" {
		root, _ = os.Getwd()
	}
	return filepath.Join(root, "repos", ".data", "notes")
}

func noteCLIError(err error, name string) error {
	if errors.Is(err, os.ErrNotExist) {
		return &cliError{code: 3, msg: "no note named " + name, fix: "repos notes list"}
	}
	return err
}

func cliNotes(pos []string, flags map[string]string) (cliOut, error) {
	n := &notes{dir: cliNotesDir()}
	sub := "list"
	if len(pos) > 0 {
		sub, pos = pos[0], pos[1:]
	}
	switch sub {
	case "list", "ls":
		list, err := n.list()
		if err != nil {
			return cliOut{}, err
		}
		var b strings.Builder
		if len(list) == 0 {
			fmt.Fprintf(&b, "no notes yet (%s)\n", n.dir)
		} else {
			tw := tabwriter.NewWriter(&b, 0, 4, 2, ' ', 0)
			fmt.Fprintln(tw, "NAME\tSIZE\tMODIFIED")
			for _, nt := range list {
				fmt.Fprintf(tw, "%s\t%d\t%s\n", nt.Name, nt.Size, nt.Modified)
			}
			tw.Flush()
		}
		return cliOut{text: b.String(), data: map[string]any{"dir": n.dir, "notes": list}}, nil
	case "show", "cat":
		if len(pos) != 1 {
			return cliOut{}, usage("notes show takes one name")
		}
		nt, err := n.read(pos[0])
		if err != nil {
			return cliOut{}, noteCLIError(err, pos[0])
		}
		text := nt.Content
		if text != "" && !strings.HasSuffix(text, "\n") {
			text += "\n"
		}
		return cliOut{text: text, data: nt}, nil
	case "write":
		if len(pos) != 1 {
			return cliOut{}, usage("notes write takes one name (the content comes from --file or stdin)")
		}
		var content []byte
		var err error
		if f := flags["file"]; f != "" {
			content, err = os.ReadFile(f)
		} else {
			content, err = io.ReadAll(io.LimitReader(os.Stdin, noteMax+1))
		}
		if err != nil {
			return cliOut{}, err
		}
		nt, err := n.write(pos[0], string(content), "")
		if err != nil {
			return cliOut{}, err
		}
		return cliOut{text: fmt.Sprintf("wrote %s (%d bytes)\n", nt.Name, nt.Size), data: nt}, nil
	case "mv", "rename":
		if len(pos) != 2 {
			return cliOut{}, usage("notes mv takes the name and the new name")
		}
		nt, err := n.rename(pos[0], pos[1])
		if err != nil {
			return cliOut{}, noteCLIError(err, pos[0])
		}
		return cliOut{text: "renamed to " + nt.Name + "\n", data: nt}, nil
	case "rm", "delete":
		if len(pos) != 1 {
			return cliOut{}, usage("notes rm takes one name")
		}
		if err := n.remove(pos[0]); err != nil {
			return cliOut{}, noteCLIError(err, pos[0])
		}
		return cliOut{text: "moved " + pos[0] + " to " + filepath.Join(n.dir, ".trash") + "\n", data: map[string]string{"removed": pos[0]}}, nil
	}
	return cliOut{}, usage("unknown notes command: " + sub)
}
