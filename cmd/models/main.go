// models — los modelos de IA instalados en esta máquina (la Mac o el PC) y qué herramienta usa cada uno, por consola (lib/models, el mismo
// código que la sección «Instalados» de News). El registro de quién usa qué está en models/registry.json.
//
//	bin/models list [--json]                    lo instalado, con tamaño y quién lo usa
//	bin/models path <modelo|herramienta|clave>  las rutas que abre una herramienta (una por línea)
//	bin/models unused [--json]                  lo que ninguna herramienta usa: lo que se puede borrar
//	bin/models rm <clave> [--force]             borra (si está en uso, pide --force)
//	bin/models replace --tool T --old M --new M --files k1,k2 [--why '…']
//	                                            el ganador pasa a ser el de la herramienta, el perdedor se borra y
//	                                            queda en el historial de News
package main

import (
	"bytes"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"creditop/my-tools/lib/machine"
	"creditop/my-tools/lib/models"
)

func main() {
	// La ayuda pedida sale por stdout con 0; antes `help` daba 2, como si hubiera fallado.
	if len(os.Args) < 2 || os.Args[1] == "help" || os.Args[1] == "-h" || os.Args[1] == "--help" {
		fmt.Println(helpText)
		return
	}
	root := os.Getenv("MY_TOOLS_ROOT")
	if root == "" {
		root, _ = os.Getwd()
	}
	reg, err := models.LoadRegistry(root)
	if err != nil {
		fail(err)
	}
	roots := models.DefaultRoots()
	cmd, args := os.Args[1], os.Args[2:]
	switch cmd {
	case "list", "unused":
		fs := flag.NewFlagSet(cmd, flag.ExitOnError)
		asJSON := fs.Bool("json", false, "salida en JSON")
		fs.Parse(args)
		list := reg.Annotate(models.Scan(roots))
		if cmd == "unused" {
			var free []models.Installed
			for _, it := range list {
				if len(it.Tools) == 0 {
					free = append(free, it)
				}
			}
			list = free
		}
		if *asJSON {
			if list == nil {
				list = []models.Installed{} // vacío es [], no null: quien lo recorre no tiene que distinguirlos
			}
			json.NewEncoder(os.Stdout).Encode(list)
			return
		}
		var total int64
		for _, it := range list {
			total += it.Bytes
			use := "—"
			if len(it.Tools) > 0 {
				use = "en uso: " + strings.Join(it.Tools, ", ")
			}
			fmt.Printf("%-40s %9s  %s\n", it.Key, size(it.Bytes), use)
		}
		label := "instalado"
		if cmd == "unused" {
			label = "sin uso (se puede borrar)"
		}
		fmt.Printf("%d · %s %s\n", len(list), size(total), label)
	case "path":
		if len(args) != 1 {
			usage()
		}
		os.Exit(path(reg, roots, args[0]))
	case "rm":
		fs := flag.NewFlagSet("rm", flag.ExitOnError)
		force := fs.Bool("force", false, "borrarlo aunque una herramienta lo use")
		fs.Parse(reorder(args))
		if fs.NArg() != 1 {
			usage()
		}
		key := fs.Arg(0)
		if uses := reg.UsesOf(key); len(uses) > 0 && !*force {
			fail(fmt.Errorf("%s lo usa %s: deja de andar hasta volver a bajarlo (si es lo que querés, --force)", key, tools(uses)))
		}
		it, err := models.Remove(roots, key)
		if err != nil {
			fail(err)
		}
		fmt.Printf("borrado %s (%s)\n", it.Key, size(it.Bytes))
	case "replace":
		replace(root, reg, roots, args)
	default:
		fmt.Fprintf(os.Stderr, "models: no conozco «%s» · bin/models help lista los comandos\n", cmd)
		os.Exit(2)
	}
}

// path: las rutas para abrir un modelo; por clave, por id del modelo o por herramienta. Usa models.Locate, que mira
// sólo lo pedido: antes medía toda la caché con models.Scan (1–2 s en caliente, 6–13 s en frío) para dar una ruta.
// Sale 1 si está en el registro pero no en esta máquina, y 2 si el nombre no es una clave ni algo del registro (antes
// los dos decían «no está instalado», y un agente leía «falta instalar» donde había un nombre mal puesto).
func path(reg *models.Registry, roots models.Roots, name string) int {
	keys := []string{name}
	if uses := reg.Find(name); len(uses) > 0 {
		keys = nil
		for _, u := range uses {
			keys = append(keys, u.Files...)
		}
	} else if !strings.Contains(name, ":") {
		fmt.Fprintf(os.Stderr, "models: «%s» no es una herramienta ni un modelo del registro (models/registry.json), ni una clave (hub:…, gguf:…, env:…, whisper:…) · bin/models list\n", name)
		return 2
	}
	missing := 0
	for _, k := range keys {
		paths, ok := models.Locate(roots, k)
		if !ok {
			fmt.Fprintf(os.Stderr, "models: %s no está instalado en esta máquina\n", k)
			missing++
			continue
		}
		for _, p := range paths {
			fmt.Println(p)
		}
	}
	if missing > 0 {
		return 1
	}
	return 0
}

// replace: la regla de Miguel (2026-11-19) en un paso: si un modelo le gana a otro en la misma tarea, se registra, el
// ganador queda de default en el registro y el perdedor se borra y queda en el historial de News como descartado.
func replace(root string, reg *models.Registry, roots models.Roots, args []string) {
	fs := flag.NewFlagSet("replace", flag.ExitOnError)
	tool := fs.String("tool", "", "la herramienta")
	oldM := fs.String("old", "", "el modelo que pierde")
	newM := fs.String("new", "", "el modelo que gana")
	files := fs.String("files", "", "las claves instaladas del ganador, separadas por coma")
	why := fs.String("why", "", "por qué ganó, en una línea (va al historial de News)")
	keep := fs.Bool("keep", false, "no borrar al perdedor")
	fs.Parse(args)
	if *tool == "" || *oldM == "" || *newM == "" || *files == "" {
		fail(fmt.Errorf("faltan --tool, --old, --new y --files"))
	}
	newFiles := strings.Split(*files, ",")
	installed := map[string]bool{}
	for _, it := range models.Scan(roots) {
		installed[it.Key] = true
	}
	for _, f := range newFiles {
		if !installed[f] {
			fail(fmt.Errorf("%s no está instalado: el ganador tiene que estar en %s antes de reemplazar", f, machine.Detect().Label))
		}
	}
	today := time.Now().Format("2006-01-02")
	free, err := reg.Replace(*tool, *oldM, *newM, newFiles, "", "", today)
	if err != nil {
		fail(err)
	}
	if err := reg.Save(); err != nil {
		fail(err)
	}
	fmt.Printf("registro: %s usa ahora %s (antes %s)\n", *tool, *newM, *oldM)
	if !*keep {
		for _, k := range free {
			if !installed[k] {
				continue
			}
			it, err := models.Remove(roots, k)
			if err != nil {
				fail(err)
			}
			fmt.Printf("borrado %s (%s)\n", it.Key, size(it.Bytes))
		}
	}
	if err := markFavorites(root, *oldM, *newM, *tool, *why, today); err != nil {
		fmt.Fprintln(os.Stderr, "models: el historial de News no se tocó:", err)
	}
}

// markFavorites deja el reemplazo en el historial de News (news/favorites.json): el perdedor descartado, el ganador
// en uso. Si alguno no está entre los favoritos, no lo inventa. Toca sólo esos dos: el resto del archivo queda igual,
// byte por byte, y en ellos las claves siguen en su orden (antes pasaba todo por un mapa de Go, que las ordena, y cada
// reemplazo reescribía las 3.600 líneas; 2026-12-10).
func markFavorites(root, oldM, newM, tool, why, today string) error {
	p := filepath.Join(root, "news", "favorites.json")
	raw, err := os.ReadFile(p)
	if err != nil {
		return err
	}
	var favs []json.RawMessage
	if err := json.Unmarshal(raw, &favs); err != nil {
		return err
	}
	changed := false
	for i, entry := range favs {
		f, err := parseObject(entry)
		if err != nil {
			return err
		}
		var id string
		_ = json.Unmarshal(f.vals["id"], &id)
		switch id {
		case oldM:
			reason := strings.TrimSpace(why)
			if reason != "" && !strings.HasSuffix(reason, ".") {
				reason += "."
			}
			f.set("verdict", "dropped")
			f.set("installed", []string{})
			f.set("verdictWhy", strings.Join(strings.Fields(fmt.Sprintf("Superado por %s el %s en %s. %s Borrado de %s.", newM, today, tool, reason, machine.Detect().Label)), " "))
			f.remove("usedBy")
		case newM:
			f.set("verdict", "keep")
			f.set("usedBy", tool)
			if why != "" {
				f.set("verdictWhy", why)
			}
		default:
			continue
		}
		if _, ok := f.vals["triedOn"]; !ok {
			f.set("triedOn", today)
		}
		if favs[i], err = f.marshal(); err != nil {
			return err
		}
		changed = true
	}
	if !changed {
		return nil
	}
	// Se arma el arreglo con cada entrada tal como estaba (o la nueva) y se indenta como lo deja News (dos espacios,
	// sin escapar los acentos): json.Indent no toca el contenido de las cadenas.
	var flat bytes.Buffer
	flat.WriteByte('[')
	for i, e := range favs {
		if i > 0 {
			flat.WriteByte(',')
		}
		if err := json.Compact(&flat, e); err != nil {
			return err
		}
	}
	flat.WriteByte(']')
	var out bytes.Buffer
	if err := json.Indent(&out, flat.Bytes(), "", "  "); err != nil {
		return err
	}
	out.WriteByte('\n')
	return os.WriteFile(p, out.Bytes(), 0o644)
}

// object: un objeto JSON con sus claves en el orden en que llegaron y cada valor tal cual (sin volver a escribirlo).
type object struct {
	keys []string
	vals map[string]json.RawMessage
}

func parseObject(raw json.RawMessage) (*object, error) {
	dec := json.NewDecoder(bytes.NewReader(raw))
	if t, err := dec.Token(); err != nil || t != json.Delim('{') {
		return nil, fmt.Errorf("favorites.json: se esperaba un objeto")
	}
	o := &object{vals: map[string]json.RawMessage{}}
	for dec.More() {
		t, err := dec.Token()
		if err != nil {
			return nil, err
		}
		k, _ := t.(string)
		var v json.RawMessage
		if err := dec.Decode(&v); err != nil {
			return nil, err
		}
		if _, dup := o.vals[k]; !dup {
			o.keys = append(o.keys, k)
		}
		o.vals[k] = v
	}
	return o, nil
}

// set cambia el valor de una clave en su lugar, o la agrega al final si no estaba.
func (o *object) set(k string, v any) {
	var b bytes.Buffer
	enc := json.NewEncoder(&b)
	enc.SetEscapeHTML(false) // «<» y «&» quedan como están, como los escribe News
	_ = enc.Encode(v)
	if _, ok := o.vals[k]; !ok {
		o.keys = append(o.keys, k)
	}
	o.vals[k] = bytes.TrimSpace(b.Bytes())
}

func (o *object) remove(k string) {
	if _, ok := o.vals[k]; !ok {
		return
	}
	delete(o.vals, k)
	for i, x := range o.keys {
		if x == k {
			o.keys = append(o.keys[:i], o.keys[i+1:]...)
			break
		}
	}
}

func (o *object) marshal() (json.RawMessage, error) {
	var b bytes.Buffer
	b.WriteByte('{')
	for i, k := range o.keys {
		if i > 0 {
			b.WriteByte(',')
		}
		key, err := json.Marshal(k)
		if err != nil {
			return nil, err
		}
		b.Write(key)
		b.WriteByte(':')
		b.Write(o.vals[k])
	}
	b.WriteByte('}')
	return b.Bytes(), nil
}

func tools(uses []models.Use) string {
	var out []string
	for _, u := range uses {
		out = append(out, u.Tool)
	}
	return strings.Join(out, ", ")
}

// reorder: deja las opciones antes que la clave, así `rm clave --force` y `rm --force clave` andan igual.
func reorder(args []string) []string {
	var flags, rest []string
	for _, a := range args {
		if strings.HasPrefix(a, "-") {
			flags = append(flags, a)
		} else {
			rest = append(rest, a)
		}
	}
	return append(flags, rest...)
}

func size(n int64) string {
	switch {
	case n >= 1e9:
		return fmt.Sprintf("%.1f GB", float64(n)/1e9)
	case n >= 1e6:
		return fmt.Sprintf("%d MB", n/1e6)
	default:
		return fmt.Sprintf("%d KB", max(n/1e3, 1))
	}
}

const helpText = `models — los modelos de IA de esta máquina y qué herramienta usa cuál

  bin/models list [--json]      lo instalado, con su peso y quién lo usa
  bin/models unused [--json]    lo que no usa ninguna herramienta (se puede borrar)
  bin/models path <modelo|herramienta|clave>   la ruta en disco del modelo (para la herramienta que lo carga);
                                               sale 1 si no está en esta máquina, 2 si el nombre no existe
  bin/models rm <clave> [--force]              borra uno; --force, aunque una herramienta lo use
  bin/models replace --tool T --old M --new M --files k1,k2 [--why '…'] [--keep]
                                el nuevo queda para la herramienta, el viejo se borra (--keep lo deja) y queda en el historial`

// usage: faltó un argumento. Va a stderr y sale 2.
func usage() {
	fmt.Fprintln(os.Stderr, helpText)
	os.Exit(2)
}

func fail(err error) {
	fmt.Fprintln(os.Stderr, "models:", err)
	os.Exit(1)
}
