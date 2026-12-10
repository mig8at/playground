package knowledge

// LA DERIVA POR LO QUE CAMBIÓ, NO POR ARCHIVO (la idea de CodeWiki, 2026-12-10, adaptada a lo medido). Una fuente se fija
// por archivo (su blob), pero un archivo cambia por mil razones que no tocan lo que una sección explica: otra ruta del
// mismo archivo de rutas, otro método de la misma clase, otra clave de la configuración. Acá se saca qué líneas
// cambiaron, en qué símbolo caen (clase, método, función, tipo; con su docblock) y qué nombres propios traen (rutas,
// claves, identificadores), y se cruza con la prosa de la sección: si la sección nombra cosas de este archivo y ninguna
// de las que cambiaron, ese cambio no la toca.
//
// ⚠ Los comentarios CUENTAN (medido: dos «contradice» de las corridas reales fueron cambios sólo de docblock, que en
// estos repos dicen qué hace el código). Lo único que no cuenta es el formato (espacios).
//
// Es a propósito un parser chico, sin dependencias: lleva la cuenta de las llaves salteando comentarios y textos, y
// reconoce las declaraciones por línea. Un archivo que no entiende (otro lenguaje, llaves que no cierran, una tabla de
// rutas sin declaraciones) se mira por líneas y nombres, sin símbolos.

import (
	"crypto/sha1"
	"encoding/hex"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
)

// Symbol: un pedazo del archivo con nombre.
type Symbol struct {
	Name string `json:"name"` // Clase::metodo (PHP), Clase.metodo (TS), Recv.Func (Go); «(inicio)» lo de antes del primero
	Kind string `json:"kind"` // header · type · func · member · value
	Sig  string `json:"-"`    // la declaración, normalizada
	Body string `json:"-"`    // el resto, normalizado
}

// SymbolChange: cómo cambió un símbolo entre la versión fijada y la de main.
type SymbolChange struct {
	Name   string `json:"name"`
	Change string `json:"change"`         // body · signature · added · removed · renamed
	From   string `json:"from,omitempty"` // el nombre de antes, si se renombró
}

// langOf: el lenguaje por la extensión («» si no se parte en símbolos).
func langOf(path string) string {
	switch strings.ToLower(filepath.Ext(path)) {
	case ".php":
		return "php"
	case ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".vue":
		return "ts"
	case ".go":
		return "go"
	}
	return ""
}

// stripComments: el código sin comentarios (cambiados por espacios, conservando los saltos de línea), y la
// profundidad de llaves al empezar cada línea. ok=false si las llaves no cierran (un regex de JS, un heredoc raro).
func stripComments(lang, src string) (string, []int, bool) {
	out := []byte(src)
	depth, lineDepth := 0, []int{0}
	blank := func(i int) {
		if out[i] != '\n' {
			out[i] = ' '
		}
	}
	n := len(src)
	for i := 0; i < n; i++ {
		c := src[i]
		switch {
		case c == '\n':
			lineDepth = append(lineDepth, depth)
		case c == '/' && i+1 < n && src[i+1] == '/', lang == "php" && c == '#' && (i+1 >= n || src[i+1] != '['):
			for ; i < n && src[i] != '\n'; i++ {
				blank(i)
			}
			i-- // el salto de línea lo cuenta el caso de arriba
		case c == '/' && i+1 < n && src[i+1] == '*':
			blank(i)
			blank(i + 1)
			for i += 2; i < n && !(src[i] == '*' && i+1 < n && src[i+1] == '/'); i++ {
				if src[i] == '\n' {
					lineDepth = append(lineDepth, depth)
				}
				blank(i)
			}
			if i < n {
				blank(i)
				blank(i + 1)
				i++
			}
		case c == '"' || c == '\'' || c == '`':
			if lang == "go" && c == '\'' { // una runa
				for i++; i < n && src[i] != '\''; i++ {
					if src[i] == '\\' {
						i++
					}
				}
				continue
			}
			for i++; i < n && src[i] != c; i++ {
				if src[i] == '\\' && !(lang == "go" && c == '`') { // en Go, el texto entre comillas invertidas no escapa
					i++
				} else if src[i] == '\n' {
					lineDepth = append(lineDepth, depth)
				}
			}
		case c == '{':
			depth++
		case c == '}':
			depth--
			if depth < 0 {
				return "", nil, false
			}
		}
	}
	return string(out), lineDepth, depth == 0
}

var (
	rePHPType   = regexp.MustCompile(`^\s*(?:(?:abstract|final|readonly)\s+)*(class|interface|trait|enum)\s+(\w+)`)
	rePHPFunc   = regexp.MustCompile(`^\s*function\s+&?(\w+)\s*\(`)
	rePHPMember = regexp.MustCompile(`^\s*(?:(?:public|protected|private|static|abstract|final|readonly)\s+)*function\s+&?(\w+)\s*\(`)
	reTSTop     = regexp.MustCompile(`^\s*(?:export\s+)?(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(function\*?|class|interface|type|enum|const|let|var)\s+(\w+)`)
	reTSMember  = regexp.MustCompile(`^\s*(?:(?:public|private|protected|static|readonly|async|override|abstract|get|set)\s+)*(\w+)\s*(?:<[^>()]*>)?\s*\(`)
	reGoFunc    = regexp.MustCompile(`^func\s+(?:\(\s*(?:\w+\s+)?\*?(\w+)(?:\[[^\]]*\])?\s*\)\s*)?(\w+)`)
	reGoDecl    = regexp.MustCompile(`^(type|var|const)\s+(\w+)`)
	reGoBlock   = regexp.MustCompile(`^(type|var|const)\s*\(`)
	tsNotMember = map[string]bool{"if": true, "for": true, "while": true, "switch": true, "return": true, "catch": true, "function": true, "super": true, "await": true, "new": true, "typeof": true}
)

// decl: si la línea declara algo a esta profundidad. container dice si lo que abre tiene miembros (una clase).
func decl(lang, line string, depth int, parent string) (name, kind string, container bool) {
	switch lang {
	case "php":
		if depth == 0 {
			if m := rePHPType.FindStringSubmatch(line); m != nil {
				return m[2], "type", true
			}
			if m := rePHPFunc.FindStringSubmatch(line); m != nil {
				return m[1], "func", false
			}
		}
		if depth == 1 && parent != "" {
			if m := rePHPMember.FindStringSubmatch(line); m != nil {
				return parent + "::" + m[1], "member", false
			}
		}
	case "ts":
		if depth == 0 {
			if m := reTSTop.FindStringSubmatch(line); m != nil {
				kind := "value"
				switch m[1] {
				case "class":
					return m[2], "type", true
				case "interface", "type", "enum":
					kind = "type"
				case "function", "function*":
					kind = "func"
				}
				return m[2], kind, false
			}
		}
		if depth == 1 && parent != "" {
			if m := reTSMember.FindStringSubmatch(line); m != nil && !tsNotMember[m[1]] {
				return parent + "." + m[1], "member", false
			}
		}
	case "go":
		if depth == 0 {
			if m := reGoFunc.FindStringSubmatch(line); m != nil {
				if m[1] != "" {
					return m[1] + "." + m[2], "func", false
				}
				return m[2], "func", false
			}
			if m := reGoDecl.FindStringSubmatch(line); m != nil {
				if m[1] == "type" {
					return m[2], "type", false
				}
				return m[2], "value", false
			}
			if m := reGoBlock.FindStringSubmatch(line); m != nil {
				return "(" + m[1] + ")", "value", false // un bloque var (…) o const (…): se nombra por lo que es
			}
		}
	}
	return "", "", false
}

func norm(s string) string { return strings.Join(strings.Fields(s), " ") }

// sigOf: la declaración hasta la llave, el «=>» o el punto y coma.
func sigOf(text string) (string, string) {
	cut := len(text)
	for _, mark := range []string{"{", "=>", ";"} {
		if i := strings.Index(text, mark); i >= 0 && i < cut {
			cut = i
		}
	}
	return norm(text[:cut]), norm(text[cut:])
}

// symbolSpans parte el archivo en símbolos y dice en cuál cae cada línea (-1: ninguno). La declaración arrastra los
// comentarios y atributos pegados arriba (su docblock). ok=false si no se entiende.
func symbolSpans(path, src string) ([]Symbol, []int, bool) {
	lang := langOf(path)
	if lang == "" {
		return nil, nil, false
	}
	clean, depths, ok := stripComments(lang, src)
	if !ok {
		return nil, nil, false
	}
	lines, orig := strings.Split(clean, "\n"), strings.Split(src, "\n")
	type mark struct {
		line       int
		name, kind string
	}
	var marks []mark
	parent, parentDepth, inside := "", -1, false
	for i, l := range lines {
		d := 0
		if i < len(depths) {
			d = depths[i]
		}
		if parent != "" && d > parentDepth {
			inside = true
		}
		if parent != "" && inside && d <= parentDepth {
			parent = "" // salimos de la clase (la llave puede abrir en la línea de abajo, como en PSR-12)
		}
		name, kind, container := decl(lang, l, d, parent)
		if name == "" {
			continue
		}
		start := i // el docblock y los atributos pegados arriba son de esta declaración
		for start > 0 && (len(marks) == 0 || start-1 > marks[len(marks)-1].line) {
			c, o := strings.TrimSpace(lines[start-1]), strings.TrimSpace(orig[start-1])
			if o == "" || !(c == "" || strings.HasPrefix(c, "#[") || strings.HasPrefix(c, "@")) {
				break
			}
			start--
		}
		marks = append(marks, mark{start, name, kind})
		if container {
			parent, parentDepth, inside = name, d, false
		}
	}
	if len(marks) == 0 {
		return nil, nil, false // sin declaraciones (una tabla de rutas, una configuración)
	}
	owner := make([]int, len(orig))
	var out []Symbol
	head := 0
	if h := norm(strings.Join(orig[:marks[0].line], "\n")); h != "" {
		out = append(out, Symbol{Name: "(inicio)", Kind: "header", Body: h})
		head = 1
	}
	for i := range owner {
		owner[i] = -1
		if i < marks[0].line && head == 1 {
			owner[i] = 0
		}
	}
	seen := map[string]int{}
	for k, m := range marks {
		end := len(orig)
		if k+1 < len(marks) {
			end = marks[k+1].line
		}
		name := m.name
		if seen[name]++; seen[name] > 1 { // dos con el mismo nombre (sobrecargas en TS): se numeran
			name += "#" + string(rune('0'+seen[name]))
		}
		sig, body := sigOf(strings.Join(orig[m.line:end], "\n"))
		for i := m.line; i < end; i++ {
			owner[i] = len(out)
		}
		out = append(out, Symbol{Name: name, Kind: m.kind, Sig: sig, Body: body})
	}
	return out, owner, true
}

// Symbols parte el archivo en símbolos. ok=false si no es un lenguaje que se entienda, las llaves no cierran o no
// hay declaraciones.
func Symbols(path, src string) ([]Symbol, bool) {
	s, _, ok := symbolSpans(path, src)
	return s, ok
}

func hash(s string) string { h := sha1.Sum([]byte(s)); return hex.EncodeToString(h[:8]) }

// CompareSymbols: qué cambió de una versión a otra (con los comentarios; sin el formato).
func CompareSymbols(old, cur []Symbol) []SymbolChange {
	byName := func(ss []Symbol) map[string]Symbol {
		m := map[string]Symbol{}
		for _, s := range ss {
			m[s.Name] = s
		}
		return m
	}
	o, c := byName(old), byName(cur)
	var out []SymbolChange
	var removed, added []Symbol
	for _, s := range old {
		n, ok := c[s.Name]
		switch {
		case !ok:
			removed = append(removed, s)
		case n.Sig != s.Sig:
			out = append(out, SymbolChange{Name: s.Name, Change: "signature"})
		case n.Body != s.Body:
			out = append(out, SymbolChange{Name: s.Name, Change: "body"})
		}
	}
	for _, s := range cur {
		if _, ok := o[s.Name]; !ok {
			added = append(added, s)
		}
	}
	used := map[int]bool{} // borrado + agregado con el mismo cuerpo: renombrado
	for _, r := range removed {
		renamed := false
		for j, a := range added {
			if !used[j] && r.Body != "" && hash(r.Body) == hash(a.Body) {
				used[j], renamed = true, true
				out = append(out, SymbolChange{Name: a.Name, Change: "renamed", From: r.Name})
				break
			}
		}
		if !renamed {
			out = append(out, SymbolChange{Name: r.Name, Change: "removed"})
		}
	}
	for j, a := range added {
		if !used[j] {
			out = append(out, SymbolChange{Name: a.Name, Change: "added"})
		}
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	return out
}

// changedLines: qué líneas de cada versión no están en la otra (sin contar el formato). Recorta lo común de los dos
// extremos y compara el medio por su subsecuencia común más larga; si el medio es enorme, lo da entero por cambiado.
func changedLines(a, b []string) (oldCh, newCh []int) {
	na, nb := make([]string, len(a)), make([]string, len(b))
	for i, l := range a {
		na[i] = norm(l)
	}
	for i, l := range b {
		nb[i] = norm(l)
	}
	p := 0
	for p < len(na) && p < len(nb) && na[p] == nb[p] {
		p++
	}
	s := 0
	for s < len(na)-p && s < len(nb)-p && na[len(na)-1-s] == nb[len(nb)-1-s] {
		s++
	}
	ma, mb := na[p:len(na)-s], nb[p:len(nb)-s]
	if len(ma)*len(mb) > 4_000_000 {
		for i := range ma {
			oldCh = append(oldCh, p+i)
		}
		for j := range mb {
			newCh = append(newCh, p+j)
		}
		return
	}
	lcs := make([][]int32, len(ma)+1)
	for i := range lcs {
		lcs[i] = make([]int32, len(mb)+1)
	}
	for i := len(ma) - 1; i >= 0; i-- {
		for j := len(mb) - 1; j >= 0; j-- {
			if ma[i] == mb[j] {
				lcs[i][j] = lcs[i+1][j+1] + 1
			} else if lcs[i+1][j] >= lcs[i][j+1] {
				lcs[i][j] = lcs[i+1][j]
			} else {
				lcs[i][j] = lcs[i][j+1]
			}
		}
	}
	i, j := 0, 0
	for i < len(ma) && j < len(mb) {
		switch {
		case ma[i] == mb[j]:
			i, j = i+1, j+1
		case lcs[i+1][j] >= lcs[i][j+1]:
			oldCh, i = append(oldCh, p+i), i+1
		default:
			newCh, j = append(newCh, p+j), j+1
		}
	}
	for ; i < len(ma); i++ {
		oldCh = append(oldCh, p+i)
	}
	for ; j < len(mb); j++ {
		newCh = append(newCh, p+j)
	}
	return
}

// Los nombres propios de una línea: identificadores y lo que va entre comillas (una ruta, una clave). Lo genérico del
// lenguaje no distingue nada y se saca.
var (
	reIdent  = regexp.MustCompile(`[A-Za-z_$][A-Za-z0-9_]{3,}`)
	reQuoted = regexp.MustCompile(`['"\x60]([^'"\x60\s]{4,})['"\x60]`)
	common   = map[string]bool{}
)

func init() {
	for _, w := range strings.Fields(`this self static parent class function return public private protected const final abstract
		readonly array string bool boolean null true false void mixed float double object callable iterable never
		namespace use new extends implements interface trait enum match case default break continue switch while
		foreach for elseif else throw catch try finally echo isset empty unset list require include once
		Route middleware group prefix controller name where post patch delete options resource apiResource any
		export import from async await type undefined number unknown readonly props children React Promise
		func package var struct map chan defer range select interface error nil make append len cap
		return_type value values key keys data item items result response request config env http https www
		param params test tests description summary example`) {
		common[strings.ToLower(w)] = true
	}
}

// tokens: los nombres propios de unas líneas.
func tokens(lines []string, idx []int) map[string]bool {
	out := map[string]bool{}
	for _, i := range idx {
		if i < 0 || i >= len(lines) {
			continue
		}
		for _, m := range reQuoted.FindAllStringSubmatch(lines[i], -1) {
			out[m[1]] = true
		}
		for _, w := range reIdent.FindAllString(lines[i], -1) {
			if !common[strings.ToLower(strings.TrimPrefix(w, "$"))] {
				out[strings.TrimPrefix(w, "$")] = true
			}
		}
	}
	return out
}

// shortNames: cómo puede nombrar la prosa a un símbolo: entero, su miembro y su clase.
func shortNames(name string) []string {
	name = strings.SplitN(name, "#", 2)[0]
	if name == "" || strings.HasPrefix(name, "(") {
		return nil
	}
	out := []string{name}
	for _, sep := range []string{"::", "."} {
		if a, b, ok := strings.Cut(name, sep); ok {
			out = append(out, a, b)
		}
	}
	return out
}

// memberOf: la clase y el método de un símbolo que es miembro.
func memberOf(s Symbol) (cls, member string, ok bool) {
	if s.Kind != "member" {
		return "", "", false
	}
	name := strings.SplitN(s.Name, "#", 2)[0]
	for _, sep := range []string{"::", "."} {
		if a, b, found := strings.Cut(name, sep); found {
			return a, b, true
		}
	}
	return "", "", false
}

// mentions: si el texto nombra el término (un identificador como palabra entera; una ruta o clave, tal cual).
func mentions(text, term string) bool {
	if len(term) < 4 {
		return false
	}
	for i := 0; ; {
		j := strings.Index(text[i:], term)
		if j < 0 {
			return false
		}
		j += i
		before := j == 0 || !isIdent(text[j-1])
		after := j+len(term) >= len(text) || !isIdent(text[j+len(term)])
		if before && after {
			return true
		}
		i = j + 1
	}
}

func isIdent(c byte) bool {
	return c == '_' || c >= '0' && c <= '9' || c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z'
}

// SymbolVerdict: si un cambio de archivo afecta a una sección, y por qué.
type SymbolVerdict struct {
	Affected bool           `json:"affected"`
	Why      string         `json:"why"`
	Changes  []SymbolChange `json:"changes,omitempty"` // por símbolo, si el archivo se entendió
	Hit      []string       `json:"hit,omitempty"`     // lo que cambió y la sección nombra
	Named    []string       `json:"named,omitempty"`   // lo del archivo que la sección nombra
}

// Affects decide, para una sección, si el cambio de su fuente la toca. Sólo dice «no» cuando lo puede sostener: la
// sección nombra cosas de este archivo y ninguna de las que cambiaron (ni el símbolo donde cayó el cambio). Si la
// sección no nombra nada del archivo, no se sabe qué usa: dice «sí».
func Affects(path, oldSrc, newSrc, prose string, generic map[string]bool) SymbolVerdict {
	code := codeSpans(prose) // lo que la sección escribe como código, `entre comillas invertidas`
	// Nombra algo: si lo escribe como código, o si es una palabra de la prosa que no es de todos los días (`generic`:
	// las que aparecen en muchas secciones de la biblioteca, «para», «entidad», «comercio»). Medido sobre 49 corridas:
	// sólo lo de las comillas perdía «contradice» que la prosa decía en castellano («el token», «los recordatorios»).
	names := func(t string) bool {
		return mentions(code, t) || !generic[strings.ToLower(t)] && mentions(prose, t)
	}
	oldL, newL := strings.Split(oldSrc, "\n"), strings.Split(newSrc, "\n")
	oldCh, newCh := changedLines(oldL, newL)
	if len(oldCh) == 0 && len(newCh) == 0 {
		return SymbolVerdict{Affected: false, Why: "sólo cambió el formato"}
	}
	var v SymbolVerdict
	changed := tokens(oldL, oldCh)
	for t := range tokens(newL, newCh) {
		changed[t] = true
	}
	all := tokens(oldL, seq(len(oldL)))
	for t := range tokens(newL, seq(len(newL))) {
		all[t] = true
	}
	// los símbolos donde cayó el cambio también cuentan como cambiados
	oldS, oldOwner, ok1 := symbolSpans(path, oldSrc)
	newS, newOwner, ok2 := symbolSpans(path, newSrc)
	if ok1 && ok2 {
		v.Changes = CompareSymbols(oldS, newS)
		// Un cambio en un método marca el método. Marca también su clase sólo si la sección nombra la clase y ninguno
		// de sus métodos: entonces habla de la clase entera (si nombra `Clase::otro`, un cambio en `uno` no la toca).
		namesMember := map[string]bool{}
		for _, ss := range [][]Symbol{oldS, newS} {
			for _, s := range ss {
				if cls, m, ok := memberOf(s); ok && (names(m) || names(cls+"::"+m) || names(cls+"."+m)) {
					namesMember[cls] = true
				}
			}
		}
		for _, pair := range []struct {
			ss    []Symbol
			owner []int
			ch    []int
		}{{oldS, oldOwner, oldCh}, {newS, newOwner, newCh}} {
			for _, i := range pair.ch {
				if i >= len(pair.owner) || pair.owner[i] < 0 {
					continue
				}
				s := pair.ss[pair.owner[i]]
				if cls, m, ok := memberOf(s); ok {
					changed[m], changed[strings.SplitN(s.Name, "#", 2)[0]] = true, true
					if !namesMember[cls] {
						changed[cls] = true
					}
					continue
				}
				for _, n := range shortNames(s.Name) {
					changed[n] = true
				}
			}
			for _, s := range pair.ss {
				for _, n := range shortNames(s.Name) {
					all[n] = true
				}
			}
		}
	}
	for t := range all {
		if names(t) {
			v.Named = append(v.Named, t)
		}
	}
	sort.Strings(v.Named)
	if len(v.Named) == 0 {
		v.Affected, v.Why = true, "la sección no nombra como código nada de este archivo: no se sabe qué usa"
		return v
	}
	for t := range changed {
		if names(t) {
			v.Hit = append(v.Hit, t)
		}
	}
	sort.Strings(v.Hit)
	if len(v.Hit) > 0 {
		v.Affected, v.Why = true, "cambió lo que la sección nombra: "+strings.Join(v.Hit, ", ")
		return v
	}
	v.Why = "el cambio no toca lo que la sección nombra (" + strings.Join(first(v.Named, 6), ", ") + ")"
	return v
}

// codeSpans: lo que la prosa escribe entre comillas invertidas, separado por saltos de línea.
func codeSpans(prose string) string {
	var b strings.Builder
	for {
		i := strings.IndexByte(prose, '`')
		if i < 0 {
			break
		}
		j := strings.IndexByte(prose[i+1:], '`')
		if j < 0 {
			break
		}
		b.WriteString(prose[i+1 : i+1+j])
		b.WriteByte('\n')
		prose = prose[i+2+j:]
	}
	return b.String()
}

// GenericWords: las palabras que aparecen en más de `share` de las secciones (0,05 = el 5 %). No distinguen qué
// nombra una sección: si cambian en el código, no dicen nada.
func GenericWords(l Library, share float64) map[string]bool {
	df, n := map[string]int{}, 0
	for _, t := range l.Topics {
		for _, s := range t.Sections {
			n++
			seen := map[string]bool{}
			for _, w := range reWord.FindAllString(s.Title+"\n"+s.Text, -1) {
				if w = strings.ToLower(w); !seen[w] {
					seen[w] = true
					df[w]++
				}
			}
		}
	}
	out := map[string]bool{}
	for w, c := range df {
		if float64(c) > share*float64(n) {
			out[w] = true
		}
	}
	return out
}

var reWord = regexp.MustCompile(`[\p{L}_][\p{L}0-9_]*`)

func seq(n int) []int {
	out := make([]int, n)
	for i := range out {
		out[i] = i
	}
	return out
}

func first(ss []string, n int) []string {
	if len(ss) > n {
		return append(ss[:n:n], "…")
	}
	return ss
}

// GenericShare: el umbral de GenericWords que usa la corrida. Medido el 2026-12-10 sobre 49 corridas de Knowledge
// (1.529 secciones con su triaje y su veredicto final; `drift.py calibrate`): del 8 % al 20 % no se pierde ninguna
// «contradice» del triaje ni ninguna «cambia» final; con el 5 % se pierde una («el token» de las credenciales de
// pre-approvals-service, en cinco corridas). El 15 % queda en el medio: saca del triaje 278 de 1.203 «no_toca» (23 %).
var GenericShare = shareFromEnv(0.15)

// shareFromEnv: GENERIC_SHARE prueba otro umbral en la calibración sin tocar el código.
func shareFromEnv(def float64) float64 {
	if v, err := strconv.ParseFloat(os.Getenv("GENERIC_SHARE"), 64); err == nil && v > 0 && v < 1 {
		return v
	}
	return def
}

// DriftSource: una fuente que cambió, como la arma el paquete de una corrida (tools/knowledge-drift).
type DriftSource struct {
	Repo   string `json:"repo"`
	Path   string `json:"path"`
	Ref    string `json:"ref"`
	Blob   string `json:"blob"`
	Dir    string `json:"dir"`
	Exists bool   `json:"exists"`
}

// DriftSection: una sección de la corrida y las fuentes suyas que cambiaron («repo:ruta»).
type DriftSection struct {
	Prose string   `json:"prose"`
	Files []string `json:"files"`
}

// SectionDrift: si los cambios de sus fuentes tocan la sección. Sólo «no» si NINGUNO la toca.
type SectionDrift struct {
	Affected bool                     `json:"affected"`
	Why      string                   `json:"why"`
	Files    map[string]SymbolVerdict `json:"files"`
}

// SectionsDrift decide, sección por sección, cuáles toca el cambio de sus fuentes. read trae un objeto de git (un
// blob, o «ref:ruta»); si no puede, esa fuente cuenta como que toca. Una fuente borrada o movida, también.
func SectionsDrift(l Library, sources map[string]DriftSource, sections map[string]DriftSection, read func(dir, obj string) (string, bool)) map[string]SectionDrift {
	generic := GenericWords(l, GenericShare)
	out := map[string]SectionDrift{}
	for id, sec := range sections {
		d := SectionDrift{Files: map[string]SymbolVerdict{}}
		var touching []string
		for _, key := range sec.Files {
			src, ok := sources[key]
			var v SymbolVerdict
			switch {
			case !ok:
				v = SymbolVerdict{Affected: true, Why: "la fuente no está en la corrida"}
			case !src.Exists:
				v = SymbolVerdict{Affected: true, Why: "ya no está en main"}
			default:
				oldSrc, ok1 := read(src.Dir, src.Blob)
				newSrc, ok2 := read(src.Dir, src.Ref+":"+src.Path)
				if !ok1 || !ok2 {
					v = SymbolVerdict{Affected: true, Why: "no se pudo leer una de las dos versiones"}
				} else {
					v = Affects(src.Path, oldSrc, newSrc, sec.Prose, generic)
				}
			}
			d.Files[key] = v
			if v.Affected {
				touching = append(touching, key)
			}
		}
		sort.Strings(touching)
		if d.Affected = len(touching) > 0 || len(sec.Files) == 0; d.Affected {
			d.Why = "la toca el cambio de " + strings.Join(touching, ", ")
		} else {
			var why []string
			for _, key := range sec.Files {
				why = append(why, key+": "+d.Files[key].Why)
			}
			d.Why = strings.Join(why, " · ")
		}
		out[id] = d
	}
	return out
}
