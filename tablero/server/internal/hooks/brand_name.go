package hooks

/* brand-name: la compañía se escribe «Creditop» (o «CrediTop»), nunca con la «O» mayúscula de «Op».
 *
 * EL PROBLEMA: el CLAUDE.md raíz arrancaba con la forma equivocada, y de ahí la copiaban todos los modelos
 * que leían el repo: 646 apariciones en 248 archivos (docs, interfaces, prompts de Sabueso, la memoria),
 * corregidas el 2026-11-30 a pedido de Miguel. Una regla escrita no alcanza: el error no rompe nada y se
 * repite en cada sesión. Este hook IMPIDE escribirla.
 *
 * Qué mira: lo NUEVO que se escribe (Write: content · Edit: new_string · MultiEdit: cada new_string ·
 * NotebookEdit: new_source) y el comando de Bash (un heredoc o un `--body` también escriben). En Bash deja
 * pasar lo que sólo BUSCA la forma vieja (grep, rg) y lo que la corrige (s/…/Creditop/). El nombre de las
 * clases de los monolitos (CreditopX…) no se toca: ya está bien. */

import (
	"fmt"
	"regexp"
	"strings"
)

// wrongBrand se arma en dos partes para que este archivo no se frene a sí mismo.
var wrongBrand = "Credit" + "Op"

var brandSearchRe = regexp.MustCompile(`(^|[\s|;&(])(grep|rg|ag|git\s+grep|git\s+log\s+-S)\b`)

// BrandNameIn devuelve por qué se frena, o "" si pasa.
func BrandNameIn(tool string, input map[string]any) string {
	var texts []string
	switch tool {
	case "Write":
		texts = append(texts, str(input, "content"))
	case "Edit":
		texts = append(texts, str(input, "new_string"))
	case "MultiEdit":
		if edits, ok := input["edits"].([]any); ok {
			for _, e := range edits {
				if m, ok := e.(map[string]any); ok {
					texts = append(texts, str(m, "new_string"))
				}
			}
		}
	case "NotebookEdit":
		texts = append(texts, str(input, "new_source"))
	case "Bash":
		cmd := str(input, "command")
		if !strings.Contains(cmd, wrongBrand) {
			return ""
		}
		if brandSearchRe.MatchString(cmd) || strings.Contains(cmd, "/Creditop/") {
			return "" // buscarla o corregirla
		}
		texts = append(texts, cmd)
	}
	for _, t := range texts {
		if strings.Contains(t, wrongBrand) {
			return "la compañía se escribe «Creditop» (o «CrediTop»), no «" + wrongBrand + "». Corregilo en lo que vas a escribir."
		}
	}
	return ""
}

// BrandName es el hook (PreToolUse sobre Write|Edit|MultiEdit|NotebookEdit|Bash).
func BrandName(env Env) int {
	payload, ok := readPayload(env.Stdin)
	if !ok {
		return 0
	}
	tool, _ := payload["tool_name"].(string)
	why := BrandNameIn(strings.TrimSpace(tool), toolInput(payload))
	if why == "" {
		return 0
	}
	fmt.Fprintf(env.Stderr, "✋ Frenado por el hook brand-name (tablero/server/internal/hooks/brand_name.go): %s\n", why)
	return 2
}
