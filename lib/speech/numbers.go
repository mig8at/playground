package speech

// LOS MONTOS A PALABRAS antes de Libra: lee mal los números con puntos de miles a la colombiana. Medido el 2026-12-10
// (news/.data/trials/voice-asr): «5.000.000 de pesos» sonaba «cinco mil», «$5.000.000» como «5.200 dólares» y
// «1.250.000» mezclado; escrito «cinco millones» lo lee bien. Se pasan a palabras los que llevan puntos de miles o
// signo de pesos; los números cortos sin puntos («501», «24 cuotas») quedan como están, porque los lee bien.

import (
	"regexp"
	"strconv"
	"strings"
)

// «$ 5.000.000», «$5.000.000», «5.000.000», «$250000», con «pesos» o «de pesos» detrás si lo trae (se rehace: «un
// millón doscientos mil pesos», pero «cinco millones de pesos»). El signo es opcional sólo si hay puntos de miles.
var reAmount = regexp.MustCompile(`(\$\s?)?\b(\d{1,3}(?:\.\d{3})+|\d+)\b(\s+(?:de\s+)?pesos\b)?`)

// Speakable devuelve el texto con los montos escritos en palabras, listo para leerlo en voz alta.
func Speakable(text string) string {
	return replaceAllSubmatchFunc(reAmount, text, func(m []string) string {
		sign, digits := m[1], m[2]
		dotted := strings.Contains(digits, ".")
		if sign == "" && !dotted {
			return m[0]
		}
		n, err := strconv.ParseInt(strings.ReplaceAll(digits, ".", ""), 10, 64)
		if err != nil || n > 999_999_999_999 {
			return m[0]
		}
		words := spanishNumber(n)
		if sign != "" || m[3] != "" {
			if n%1_000_000 == 0 && n > 0 {
				words += " de pesos"
			} else {
				words += " pesos"
			}
		}
		return words
	})
}

func replaceAllSubmatchFunc(re *regexp.Regexp, s string, f func([]string) string) string {
	var b strings.Builder
	last := 0
	for _, idx := range re.FindAllStringSubmatchIndex(s, -1) {
		b.WriteString(s[last:idx[0]])
		groups := make([]string, len(idx)/2)
		for i := range groups {
			if idx[2*i] >= 0 {
				groups[i] = s[idx[2*i]:idx[2*i+1]]
			}
		}
		b.WriteString(f(groups))
		last = idx[1]
	}
	b.WriteString(s[last:])
	return b.String()
}

var (
	units = []string{"cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez",
		"once", "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve", "veinte",
		"veintiuno", "veintidós", "veintitrés", "veinticuatro", "veinticinco", "veintiséis", "veintisiete", "veintiocho",
		"veintinueve"}
	tens     = []string{"", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"}
	hundreds = []string{"", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos",
		"setecientos", "ochocientos", "novecientos"}
)

// below1000: 0 < n < 1000, con «uno» al final (lo apocopa quien lo usa delante de mil o millón).
func below1000(n int64) string {
	var parts []string
	if h := n / 100; h > 0 {
		if n == 100 {
			return "cien"
		}
		parts = append(parts, hundreds[h])
	}
	r := n % 100
	switch {
	case r == 0:
	case r < 30:
		parts = append(parts, units[r])
	default:
		t := tens[r/10]
		if u := r % 10; u > 0 {
			t += " y " + units[u]
		}
		parts = append(parts, t)
	}
	return strings.Join(parts, " ")
}

// apocope: «uno» → «un» al final de un grupo que va antes de «mil» o «millones» («veintiún mil», «un millón»).
func apocope(s string) string {
	switch {
	case s == "uno":
		return "un"
	case strings.HasSuffix(s, "veintiuno"):
		return strings.TrimSuffix(s, "veintiuno") + "veintiún"
	case strings.HasSuffix(s, " y uno"):
		return strings.TrimSuffix(s, "uno") + "un"
	}
	return s
}

// thousands: 0 < n < 1.000.000.
func thousands(n int64) string {
	hi, lo := n/1000, n%1000
	var parts []string
	switch {
	case hi == 1:
		parts = append(parts, "mil")
	case hi > 1:
		parts = append(parts, apocope(below1000(hi))+" mil")
	}
	if lo > 0 {
		parts = append(parts, below1000(lo))
	}
	return strings.Join(parts, " ")
}

// spanishNumber: un entero de 0 a 999.999.999.999 en palabras («un millón doscientos cincuenta mil»).
func spanishNumber(n int64) string {
	if n == 0 {
		return "cero"
	}
	millions, rest := n/1_000_000, n%1_000_000
	var parts []string
	switch {
	case millions == 1:
		parts = append(parts, "un millón")
	case millions > 1:
		parts = append(parts, apocope(thousands(millions))+" millones")
	}
	if rest > 0 {
		parts = append(parts, thousands(rest))
	}
	return strings.Join(parts, " ")
}
