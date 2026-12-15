// Package irreversible es el criterio ÚNICO de Jarvis para saber si un paso cambia algo que no se deshace solo. Hoy lo
// usa el servidor para ver qué guardó una corrida (changes.go) y lo describe la skill (driving.md: antes de lo
// irreversible, Claude le pide el sí a Miguel). Hasta el 2026-12-13 frenaba también a `ask` (saveGuard) y a la
// repetición de un flujo (stepDanger): las dos se sacaron.
//
// Antes eran dos regex copiadas (cli/main.go y server/guide.go) que miraban sólo el nombre de un botón y no veían
// «SAVE», «apagar» ni elegir «production»: un flujo grabado sobre el admin de VTEX en master (pasar la app a
// producción y guardar; apagar el auto-onboarding) se repetía en automático sin pedir el sí (revisión del
// 2026-12-12, J3).
//
// Dos niveles, porque no todos frenan en todos lados:
//   - Irreversible: borrar, apagar o desactivar, pagar, comprar, reembolsar, enviar, publicar, desinstalar, revocar…,
//     y elegir un valor que apunta a producción (production, master…) o que apaga algo (inactivo, disabled…).
//     Claude le pide el sí a Miguel antes.
//   - Commit: guardar o aplicar un cambio (guardar, save, aplicar, apply). No frena a Claude (decisión de Miguel del
//     2026-11-05: «guardar y activar van solos»).
package irreversible

import (
	"regexp"
	"strings"
)

// Level dice cuánto pesa un paso.
type Level int

const (
	None         Level = iota // mirar, moverse, escribir en un campo: no cambia nada todavía
	Commit                    // guarda o aplica lo que se cambió
	Irreversible              // no se deshace: borra, apaga, paga, envía, publica o pasa algo a producción
)

func (l Level) String() string {
	switch l {
	case Commit:
		return "commit"
	case Irreversible:
		return "irreversible"
	}
	return "none"
}

// end: el verbo termina ahí (con un pronombre pegado o no: «Eliminarlo»). `\b` de Go es sólo ASCII y no corta
// después de una vocal con tilde; esto sí, y además deja afuera «Payment» (pay), «Pagaré» (pagar) o «Sendero» (send).
const end = `(lo|la|los|las)?([^\pL]|$)`

// irreversibleVerbs: el nombre de un botón o un enlace EMPIEZA con uno de estos verbos.
var irreversibleVerbs = regexp.MustCompile(`(?i)^\s*(` +
	// borrar
	`eliminar|borrar|quitar|vaciar|delete|remove|erase|empty|purge|` +
	// apagar
	`desactivar|deshabilitar|apagar|desconectar|desinstalar|deactivate|disable|turn off|switch off|disconnect|uninstall|` +
	// cortar un acceso o una cuenta
	`revocar|revoke|dar de baja|cancelar (la |mi |el )?(cuenta|suscripci[oó]n|plan)|cancel (the |my )?(account|subscription|plan)|` +
	// la plata
	`pagar|comprar|reembolsar|pay|buy|purchase|refund|place order|` +
	// a terceros o a producción
	`enviar|publicar|despublicar|desplegar|promover|send|submit|publish|unpublish|deploy|promote|go live` +
	`)` + end)

// commitVerbs: guarda o aplica lo que se cambió en la pantalla.
var commitVerbs = regexp.MustCompile(`(?i)^\s*(guardar|aplicar|save|apply)` + end)

// productionValue: elegir esto en un desplegable apunta algo a producción (el workspace «master» de VTEX es la tienda
// de verdad).
var productionValue = regexp.MustCompile(`(?i)^\s*(production|producci[oó]n|prod|master|live)\s*$|(^|[^\pL])(production|producci[oó]n)([^\pL]|$)`)

// offValue: elegir esto en un desplegable apaga algo.
var offValue = regexp.MustCompile(`(?i)^\s*(inactiv[oa]|desactivad[oa]|deshabilitad[oa]|apagad[oa]|inactive|disabled|off)\s*$`)

// onName: un casillero que, desmarcado, apaga algo («Activo», «Habilitado», «Enabled»).
var onName = regexp.MustCompile(`(?i)^\s*(activ[oa]|activad[oa]|habilitad[oa]|encendid[oa]|prendid[oa]|enabled|active|on)` + end)

// savesLike: un botón que guarda, activa o confirma algo. No es «irreversible»: marca dónde se guardó lo cambiado
// (`bin/jarvis changes` cuenta los cambios desde el último).
var savesLike = regexp.MustCompile(`(?i)^\s*(guardar|save|publicar|publish|activar|activate|desactivar|deactivate|confirmar|confirm|aplicar|apply|enviar|send|conectar|connect|desconectar|eliminar|borrar|delete|remove|pagar|pay|comprar|buy)`)

// Name: el peso de tocar un botón o un enlace que se llama así (un clic).
func Name(name string) Level {
	switch {
	case irreversibleVerbs.MatchString(name):
		return Irreversible
	case commitVerbs.MatchString(name):
		return Commit
	}
	return None
}

// Step: el peso de un paso de Jarvis (la acción, el nombre del elemento y el valor que escribe o elige).
func Step(action, target, value string) Level {
	switch action {
	case "click", "dblclick":
		return Name(target)
	case "select":
		if productionValue.MatchString(value) || offValue.MatchString(value) {
			return Irreversible
		}
		if Name(value) == Irreversible { // una opción que se llama «Eliminar», «Publicar»…
			return Irreversible
		}
	case "check":
		if Name(target) == Irreversible { // «Eliminar también sus datos», «Enviar el correo ahora»
			return Irreversible
		}
	case "uncheck":
		if onName.MatchString(target) {
			return Irreversible
		}
	}
	return None
}

// Changes: ¿la acción puede cambiar algo en la página? En un flujo de producción, todas éstas esperan el sí.
func Changes(action string) bool {
	switch action {
	case "click", "dblclick", "fill", "select", "check", "uncheck", "press", "upload", "drag":
		return true
	}
	return false
}

// Saves: ¿el botón guarda lo cambiado? (para contar los cambios desde el último guardado).
func Saves(name string) bool { return savesLike.MatchString(name) }

// Why: en palabras, qué hace el paso que pesa (para el mensaje que pide el sí).
func Why(action, target, value string) string {
	switch {
	case action == "select" && productionValue.MatchString(value):
		return "elige «" + strings.TrimSpace(value) + "»: apunta algo a producción"
	case action == "select" && offValue.MatchString(value):
		return "elige «" + strings.TrimSpace(value) + "»: apaga algo"
	case action == "uncheck":
		return "desmarca «" + strings.TrimSpace(target) + "»: apaga algo"
	}
	switch Step(action, target, value) {
	case Irreversible:
		return "«" + strings.TrimSpace(target) + "» no se deshace (borra, apaga, paga, envía o publica)"
	case Commit:
		return "«" + strings.TrimSpace(target) + "» guarda o aplica un cambio"
	}
	return ""
}
