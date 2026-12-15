// traps revisa las TRAMPAS del sistema (`knowledge/traps/traps.md`): que su índice esté completo y
// que sus citas sigan apuntando bien. Por qué los dos chequeos: `knowledge/traps`.
//
//	traps          los dos chequeos
//	traps -index   sólo el índice (no necesita los repos, no toca git)
//
// Sale 0 si todo está en orden y 1 si hay algo que arreglar.
package main

import (
	"flag"
	"fmt"
	"os"
	"path/filepath"

	"creditop/my-tools/connectors/repos"
	"creditop/my-tools/knowledge/traps"
	"creditop/my-tools/lib/citations"
	"creditop/my-tools/lib/text"
)

// usage: la ayuda, por stdout y con 0 (tools/CLAUDE.md §«La ayuda de un CLI no arranca nada»). Sin argumentos NO
// es la ayuda: `make traps` lo corre pelado y son los dos chequeos.
const usage = `traps — las trampas del sistema (knowledge/traps/traps.md): ¿el índice está completo y las citas
archivo:línea siguen apuntando bien en main? Sólo lee (git de los repos); sale 1 si hay algo que arreglar.

  traps              los dos chequeos (make traps)
  traps -index       sólo el índice, sin tocar los repos (make traps INDEX=1)
  traps -root DIR    la raíz de my-tools (por defecto, la carpeta actual)
  traps help         esta ayuda

El detalle de cada cita rota: make citations DOC=knowledge/traps/traps.md
`

func main() {
	for _, a := range os.Args[1:] {
		if a == "help" || a == "-h" || a == "--help" || a == "-help" {
			fmt.Print(usage)
			return
		}
	}
	flag.Usage = func() { fmt.Fprint(os.Stderr, usage) } // un flag mal escrito: el uso por stderr y sale 2
	onlyIndex := flag.Bool("index", false, "sólo el índice, sin tocar los repos")
	rootFlag := flag.String("root", ".", "raíz de my-tools")
	flag.Parse()
	if flag.NArg() > 0 {
		fmt.Fprintf(os.Stderr, "no conozco «%s» · traps help\n", flag.Arg(0))
		os.Exit(2)
	}

	root, err := filepath.Abs(*rootFlag)
	if err != nil {
		fmt.Fprintln(os.Stderr, "✗", err)
		os.Exit(1)
	}
	doc := traps.Doc(filepath.Join(root, "knowledge"))
	shown, err := filepath.Rel(root, doc)
	if err != nil {
		shown = doc
	}
	raw, err := os.ReadFile(doc)
	if err != nil {
		fmt.Fprintln(os.Stderr, "✗ no pude leer las trampas:", err)
		os.Exit(1)
	}
	total, failures := traps.ReviewIndex(text.SplitLines(string(raw)))
	fmt.Printf("\n  TRAMPAS · %d con ancla en %s\n\n", total, shown)

	exit := 0
	if !*onlyIndex {
		exit = reviewCitations(repos.New(filepath.Join(root, "tools")), doc, shown)
	}
	if len(failures) > 0 {
		fmt.Print("\n✗ el índice no está completo — una trampa fuera de la puerta se lee como «no nos pasó»:\n\n")
		for _, f := range failures {
			fmt.Println(f)
		}
		os.Exit(1)
	}
	fmt.Println("  ✓ índice completo: toda trampa con ancla está citada, y ninguna cita apunta al vacío")
	os.Exit(exit)
}

// bucketName: cómo se nombra cada balde roto en el «… y N más».
var bucketName = map[string]string{citations.Moved: "movidas", citations.Rewritten: "reescritas", citations.Outside: "fuera de rango"}

/* reviewCitations: las citas `archivo:línea` del documento, contra `main`.
 *
 * ⚠ HASTA EL 2026-09-21 ESTE CHEQUEO NO PODÍA PONERSE EN ROJO. Filtraba las líneas del validador que
 * anunciaban movidas o reescritas… y guardaba el resultado en una variable que no leía nadie: imprimía
 * el resumen y devolvía 0 igual. O sea que una cita corrida salía en pantalla y `make traps` seguía
 * dando verde. Ahora el balde roto decide la salida, y se listan las primeras para poder arreglarlas
 * sin volver a correr nada. */
func reviewCitations(client *repos.Client, doc, shown string) int {
	res := citations.New(client).Review([]string{doc})
	b := res.Buckets
	// El resumen cuenta también lo roto: hasta el 2026-12-12 sólo decía ancladas, sin ancla y no existen, y
	// las 41 movidas y 2 reescritas sólo se adivinaban por la lista, cortada en 8.
	fmt.Printf("  %d citas · ✓ %d ancladas · ⚠ %d movidas · ⚠ %d reescritas · ⚠ %d fuera · · %d corridas · · %d sin ancla · ? %d ambiguas · ? %d no existen en main\n",
		res.Total(), len(b[citations.OK]), len(b[citations.Moved]), len(b[citations.Rewritten]), len(b[citations.Outside]),
		len(b[citations.Shifted]), len(b[citations.Unanchored]), len(b[citations.Ambiguous]), len(b[citations.Missing]))
	if !res.Broken() {
		return 0
	}
	fmt.Println()
	fmt.Println("  ✗ citas que ya no apuntan a lo que dicen:")
	for _, key := range []string{citations.Moved, citations.Rewritten, citations.Outside} {
		items := citations.Sorted(b[key])
		rest := 0
		if len(items) > 8 {
			items, rest = items[:8], len(items)-8
		}
		for _, it := range items {
			fmt.Printf("    %s %s %s\n", citations.Pad(it.Where, 22), citations.Pad(it.Citation, 54), it.Note)
		}
		if rest > 0 {
			fmt.Printf("    … y %d %s más\n", rest, bucketName[key])
		}
	}
	fmt.Printf("  → todas: make citations DOC=%s\n", shown)
	return 1
}
