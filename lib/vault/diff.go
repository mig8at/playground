package vault

// COMPARAR Y BUSCAR SIN MOSTRAR VALORES (2026-12-12): el llavero es una copia de los `.env` y se queda viejo sin avisar
// (453 de 457 llaves eran del 18/11, y faltaban llaves que los `.env` ya tenían; `vault run` usaba lo viejo sin decir
// nada). Diff compara un `.env` contra un llavero por NOMBRE y por HUELLA (el HMAC con la llave personal que ya guarda
// cada llave): el valor del archivo se lee acá adentro y sólo sale su huella, que nunca se imprime. Find dice en qué
// llavero está una llave, sólo con nombres.

import (
	"sort"
	"strings"
)

// Renamed: un nombre del `.env` que el llavero guarda distinto (EnvName lo pasa a MAYÚSCULAS y cambia lo que no es
// letra, número o «_»). `vault run` exporta To, y quien lee el `.env` espera From: la variable distingue mayúsculas.
type Renamed struct {
	From string `json:"from"`
	To   string `json:"to"`
}

// RingDiff: un `.env` contra un llavero. Sólo nombres y un conteo; nunca un valor ni una huella.
type RingDiff struct {
	Ring           string    `json:"ring"`
	MissingInVault []string  `json:"missingInVault"` // en el archivo y no en el llavero
	MissingInFile  []string  `json:"missingInFile"`  // en el llavero y no en el archivo
	Different      []string  `json:"different"`      // en los dos, con distinta huella
	Same           int       `json:"same"`           // en los dos, con la misma huella
	Renamed        []Renamed `json:"renamed,omitempty"`
}

// Clean: el llavero y el archivo dicen lo mismo.
func (d RingDiff) Clean() bool {
	return len(d.MissingInVault) == 0 && len(d.MissingInFile) == 0 && len(d.Different) == 0
}

// RenamedNames: los nombres del `.env` que el llavero guarda (o guardaría) distinto.
func RenamedNames(pairs [][2]string) []Renamed {
	var out []Renamed
	for _, kv := range pairs {
		if n := EnvName(kv[0]); n != "" && n != kv[0] {
			out = append(out, Renamed{From: kv[0], To: n})
		}
	}
	return out
}

// Diff compara los pares de un `.env` con el llavero ring (id, nombre o slug).
func (p Paths) Diff(ring string, pairs [][2]string) (RingDiff, error) {
	pass, err := p.PersonalKey(false)
	if err != nil {
		return RingDiff{}, err
	}
	d, err := p.Load()
	if err != nil {
		return RingDiff{}, err
	}
	i, err := ringIndex(&d, ring)
	if err != nil {
		return RingDiff{}, err
	}
	return diffRing(d.Rings[i], filePrints(pass, pairs), pairs), nil
}

// DiffAll: sin llavero. El llavero no guarda de qué archivo vino cada llave, así que cada nombre del `.env` se le
// asigna al llavero que más se parece al archivo entre los que tienen ese nombre: el de más llaves con la misma huella
// que el archivo, y a igualdad, el de más nombres en común (así `harness/.env.qa` cae en «Ambiente · qa» aunque dev y
// staging compartan nombres, y `connectors/.env` se reparte entre los llaveros de cada servicio). Devuelve un RingDiff
// por llavero que recibió algún nombre —con las diferencias de ESOS nombres y lo del llavero que no está en el
// archivo— y aparte los nombres que no están en NINGÚN llavero (MissingInVault queda vacío: eso es nowhere).
func (p Paths) DiffAll(pairs [][2]string) ([]RingDiff, []string, error) {
	pass, err := p.PersonalKey(false)
	if err != nil {
		return nil, nil, err
	}
	d, err := p.Load()
	if err != nil {
		return nil, nil, err
	}
	prints := filePrints(pass, pairs)
	same, shared := make([]int, len(d.Rings)), make([]int, len(d.Rings))
	for i, r := range d.Rings {
		for _, k := range r.Keys {
			if fp, ok := prints[k.Name]; ok {
				shared[i]++
				if fp == k.Print {
					same[i]++
				}
			}
		}
	}
	owner := map[string]int{} // nombre del archivo → índice del llavero que se lo queda
	var nowhere []string
	for name := range prints {
		best := -1
		for i, r := range d.Rings {
			if _, err := keyIndex(&r, name); err != nil {
				continue
			}
			if best < 0 || same[i] > same[best] || (same[i] == same[best] && shared[i] > shared[best]) {
				best = i
			}
		}
		if best < 0 {
			nowhere = append(nowhere, name)
			continue
		}
		owner[name] = best
	}
	sort.Strings(nowhere)
	var out []RingDiff
	for i, r := range d.Rings {
		mine := map[string]string{}
		for name, o := range owner {
			if o == i {
				mine[name] = prints[name]
			}
		}
		if len(mine) == 0 {
			continue
		}
		res := diffRing(r, mine, pairs)
		// lo del llavero que el archivo SÍ tiene pero se asignó a otro llavero no falta en el archivo
		kept := res.MissingInFile[:0]
		for _, name := range res.MissingInFile {
			if _, inFile := prints[name]; !inFile {
				kept = append(kept, name)
			}
		}
		res.MissingInFile = kept
		out = append(out, res)
	}
	return out, nowhere, nil
}

// filePrints: nombre (como lo guarda el llavero) → huella del valor del archivo.
func filePrints(pass string, pairs [][2]string) map[string]string {
	out := map[string]string{}
	for _, kv := range pairs {
		if n := EnvName(kv[0]); n != "" {
			out[n] = fingerprint(pass, kv[1])
		}
	}
	return out
}

// diffRing: el llavero r contra prints (nombre → huella del archivo).
func diffRing(r Ring, prints map[string]string, pairs [][2]string) RingDiff {
	res := RingDiff{Ring: r.Name, MissingInVault: []string{}, MissingInFile: []string{}, Different: []string{}}
	inRing := map[string]bool{}
	for _, k := range r.Keys {
		inRing[k.Name] = true
		fp, ok := prints[k.Name]
		switch {
		case !ok:
			res.MissingInFile = append(res.MissingInFile, k.Name)
		case k.Print != fp:
			res.Different = append(res.Different, k.Name)
		default:
			res.Same++
		}
	}
	for name := range prints {
		if !inRing[name] {
			res.MissingInVault = append(res.MissingInVault, name)
		}
	}
	for _, rn := range RenamedNames(pairs) {
		if _, mine := prints[rn.To]; mine && inRing[rn.To] {
			res.Renamed = append(res.Renamed, rn)
		}
	}
	sort.Strings(res.MissingInVault)
	sort.Strings(res.MissingInFile)
	sort.Strings(res.Different)
	return res
}

// Found: una llave que coincide con lo buscado, y su llavero.
type Found struct {
	Ring    string `json:"ring"`
	Slug    string `json:"slug"`
	Key     string `json:"key"`
	Updated string `json:"updated"`
}

// Find: las llaves cuyo nombre contiene text, sin importar mayúsculas y también escrito como variable de entorno
// («twilio-auth» encuentra TWILIO_AUTH_TOKEN). Sólo nombres.
func (p Paths) Find(text string) ([]Found, error) {
	d, err := p.Load()
	if err != nil {
		return nil, err
	}
	q := strings.ToUpper(strings.TrimSpace(text))
	qEnv := EnvName(text)
	var out []Found
	for _, r := range d.Rings {
		for _, k := range r.Keys {
			name := strings.ToUpper(k.Name)
			if (q != "" && strings.Contains(name, q)) || (qEnv != "" && strings.Contains(name, qEnv)) {
				out = append(out, Found{Ring: r.Name, Slug: Slug(r.Name), Key: k.Name, Updated: k.Updated})
			}
		}
	}
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].Key != out[j].Key {
			return out[i].Key < out[j].Key
		}
		return out[i].Ring < out[j].Ring
	})
	return out, nil
}
