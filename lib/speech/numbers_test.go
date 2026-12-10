package speech

import "testing"

func TestSpeakable(t *testing.T) {
	cases := map[string]string{
		"El cupo es de 5.000.000 de pesos.": "El cupo es de cinco millones de pesos.",
		"El cupo es de $5.000.000.":         "El cupo es de cinco millones de pesos.",
		"La cuota es de 1.250.000 pesos.":   "La cuota es de un millón doscientos cincuenta mil pesos.",
		"Pagó $ 250000 ayer":                "Pagó doscientos cincuenta mil pesos ayer",
		"Vive en el apartamento 501.":       "Vive en el apartamento 501.",
		"A 24 cuotas de $121.000":           "A 24 cuotas de ciento veintiún mil pesos",
		"Son 21.000.000":                    "Son veintiún millones",
		"El 1.000 y el 100.100":             "El mil y el cien mil cien",
		"Son $5.000.000 de pesos":           "Son cinco millones de pesos",
		"1.250.000 de pesos":                "un millón doscientos cincuenta mil pesos",
		"31.000.031":                        "treinta y un millones treinta y uno",
		"Total 999.999.999.999":             "Total novecientos noventa y nueve mil novecientos noventa y nueve millones novecientos noventa y nueve mil novecientos noventa y nueve",
	}
	for in, want := range cases {
		if got := Speakable(in); got != want {
			t.Errorf("Speakable(%q)\n  = %q\n want %q", in, got, want)
		}
	}
}
