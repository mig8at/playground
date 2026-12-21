package hooks

/* doc-header: un .md nuevo en los artifacts de una tarea empieza con su ENCABEZADO.
 *
 * EL PROBLEMA: la tarjeta del escritorio del tablero dice de qué trata un documento con el `title` y el `summary`
 * de su encabezado (tablero/CLAUDE.md §«Avances y artifacts», decisión de Miguel del 2026-12-21). Sin él, el tablero
 * adivina con el primer `# ` y el primer párrafo, y casi siempre sale algo que no sirve. Olvidarlo no rompe nada,
 * así que una regla escrita sola se olvida: este hook lo IMPIDE.
 *
 * Qué mira: un Write a `tablero/tasks/<tarea>/artifacts/…/*.md` y un heredoc de Bash que escribe (`>`, no `>>`) en
 * uno. Frena si el texto no empieza con el bloque `---` con title, summary, date (AAAA-MM-DD) y kind (una de
 * desk.Kinds).
 *
 * Qué deja pasar:
 *   - un archivo que YA existe sin encabezado (lo de antes: reescribirlo no obliga a migrarlo); uno que ya lo tenía,
 *     sí: perderlo al reescribir también se frena;
 *   - lo que se pega tal cual en otro lado (la descripción de un PR, un ticket, un correo, un mensaje), donde el
 *     encabezado se filtraría. Se reconoce por el NOMBRE: una de las palabras de notPastedWords separada por
 *     - _ o . (`pr-description-…`, `mensaje-a-duncan.md`, `correo-danny-…`);
 *   - Edit y MultiEdit: cambian un archivo que ya existe. */

import (
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"creditop/my-tools/tablero/server/internal/desk"
)

var artifactMarkdown = regexp.MustCompile(`(^|/)tablero/tasks/[^/]+/artifacts/(.+/)?[^/]+\.md$`)

// pastedWords son las palabras que, en el nombre del archivo, dicen que se pega tal cual en otro lado.
var pastedWords = func() map[string]bool {
	words := map[string]bool{}
	// Son DATOS (palabras de un nombre de archivo, en los dos idiomas en que se nombran), no identificadores.
	for _, w := range strings.Fields("pr description descripcion ticket jira mensaje message correo email mail slack whatsapp reply respuesta") {
		words[w] = true
	}
	return words
}()

var nameWords = regexp.MustCompile(`[-_.]+`)

func pastedElsewhere(path string) bool {
	for _, w := range nameWords.Split(strings.ToLower(strings.TrimSuffix(filepath.Base(path), ".md")), -1) {
		if pastedWords[w] {
			return true
		}
	}
	return false
}

var datePattern = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)

// headerProblem dice qué le falta al encabezado de `text`, o "" si está completo.
func headerProblem(text string) string {
	fields, ok := desk.MarkdownHeader(text)
	if !ok {
		return "no empieza con el encabezado"
	}
	var missing []string
	for _, key := range []string{"title", "summary", "date", "kind"} {
		if strings.TrimSpace(fields[key]) == "" {
			missing = append(missing, key)
		}
	}
	if len(missing) > 0 {
		return "al encabezado le falta " + strings.Join(missing, ", ")
	}
	if !datePattern.MatchString(fields["date"]) {
		return fmt.Sprintf("la fecha del encabezado («%s») va como AAAA-MM-DD", fields["date"])
	}
	if !desk.ValidKind(fields["kind"]) {
		return fmt.Sprintf("«%s» no es una clase del encabezado: va %s", fields["kind"], strings.Join(desk.Kinds, ", "))
	}
	return ""
}

// heredocWrite reconoce `cat > ruta.md <<'EOF' … EOF` (o `<<EOF`, `<<-EOF`): la ruta y el texto.
var heredocWrite = regexp.MustCompile(`(?s)(?:^|[\s;&|(])>\s*['"]?([^\s'";&|<>]+\.md)['"]?[^\n]*<<-?\s*['"]?(\w+)['"]?[^\n]*\n(.*)`)

// DocHeaderIn devuelve por qué se frena, o "" si pasa. `read` da el texto del archivo si ya existe.
func DocHeaderIn(tool string, input map[string]any, cwd string, read func(string) (string, bool)) string {
	var path, text string
	switch tool {
	case "Write":
		path, text = str(input, "file_path"), str(input, "content")
	case "Bash":
		m := heredocWrite.FindStringSubmatch(str(input, "command"))
		if m == nil {
			return ""
		}
		path = m[1]
		if end := strings.Index(m[3], "\n"+m[2]); end >= 0 {
			text = m[3][:end]
		} else if strings.HasPrefix(m[3], m[2]) {
			text = ""
		} else {
			text = m[3]
		}
	default:
		return ""
	}
	if path == "" {
		return ""
	}
	if !filepath.IsAbs(path) && cwd != "" {
		path = filepath.Join(cwd, path)
	}
	path = filepath.Clean(path)
	if !artifactMarkdown.MatchString(filepath.ToSlash(path)) || pastedElsewhere(path) {
		return ""
	}
	if old, exists := read(path); exists {
		if _, had := desk.MarkdownHeader(old); !had {
			return "" // lo de antes: no se obliga a migrarlo
		}
	}
	problem := headerProblem(text)
	if problem == "" {
		return ""
	}
	return fmt.Sprintf("%s %s. Un .md de artifacts arranca con:\n\n---\ntitle: <el nombre en palabras>\nsummary: <una o dos frases: de qué trata y para qué sirve>\ndate: AAAA-MM-DD\nkind: <%s>\n---\n\n"+
		"Si se pega tal cual en otro lado (un PR, un ticket, un correo, un mensaje), que su nombre lo diga (`pr-…`, `mensaje-…`, `correo-…`) y no lo lleva. "+
		"La regla: tablero/CLAUDE.md §«Avances y artifacts».",
		filepath.Base(path), problem, strings.Join(desk.Kinds, " | "))
}

// DocHeader es el hook (PreToolUse sobre Write|Bash).
func DocHeader(env Env) int {
	payload, ok := readPayload(env.Stdin)
	if !ok {
		return 0
	}
	tool, _ := payload["tool_name"].(string)
	cwd, _ := payload["cwd"].(string)
	read := func(p string) (string, bool) {
		b, err := os.ReadFile(p)
		if err != nil {
			return "", false
		}
		return string(b), true
	}
	why := DocHeaderIn(strings.TrimSpace(tool), toolInput(payload), cwd, read)
	if why == "" {
		return 0
	}
	fmt.Fprintf(env.Stderr, "✋ Frenado por el hook doc-header (tablero/server/internal/hooks/doc_header.go): %s\n", why)
	return 2
}
