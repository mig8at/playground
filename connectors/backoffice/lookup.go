package backoffice

import (
	"fmt"
	"net/url"
	"strconv"
	"strings"
	"unicode"

	"golang.org/x/text/runes"
	"golang.org/x/text/transform"
	"golang.org/x/text/unicode/norm"
)

// Las rutas base del BFF: la API del backoffice en legacy-backend y el proxy a merchant-api.
const (
	Merchants   = "/api/backoffice/merchants"
	MerchantAPI = "/backoffice/merchant-api-service"
)

// Get recorre un JSON decodificado por claves (`Get(d, "merchant", "flowFlags")`); nil si falta algo.
func Get(v any, keys ...string) any {
	for _, k := range keys {
		m, ok := v.(map[string]any)
		if !ok {
			return nil
		}
		v = m[k]
	}
	return v
}

// List es un arreglo de objetos; vacío si no lo es.
func List(v any) []map[string]any {
	arr, _ := v.([]any)
	out := make([]map[string]any, 0, len(arr))
	for _, x := range arr {
		if m, ok := x.(map[string]any); ok {
			out = append(out, m)
		}
	}
	return out
}

// Str es el valor como texto ("" si es nil).
func Str(v any) string {
	switch x := v.(type) {
	case nil:
		return ""
	case string:
		return x
	case float64:
		return strconv.FormatFloat(x, 'f', -1, 64)
	case bool:
		if x {
			return "true"
		}
		return "false"
	}
	return fmt.Sprint(v)
}

// Num es el valor como número (0 si no lo es).
func Num(v any) int {
	switch x := v.(type) {
	case float64:
		return int(x)
	case string:
		n, _ := strconv.Atoi(x)
		return n
	}
	return 0
}

// Truthy es el valor como booleano, a la manera de JavaScript.
func Truthy(v any) bool {
	switch x := v.(type) {
	case nil:
		return false
	case bool:
		return x
	case float64:
		return x != 0
	case string:
		return x != ""
	}
	return true
}

// Fold pasa a minúsculas y sin tildes, para comparar nombres.
func Fold(s string) string {
	t := transform.Chain(norm.NFD, runes.Remove(runes.In(unicode.Mn)), norm.NFC)
	out, _, _ := transform.String(t, s)
	return strings.ToLower(strings.TrimSpace(out))
}

var digits = func(s string) bool {
	if s == "" {
		return false
	}
	for _, r := range s {
		if r < '0' || r > '9' {
			return false
		}
	}
	return true
}

// Option es un valor de un catálogo (país, industria, ciudad…).
type Option struct {
	Value int
	Label string
}

// Options lee un catálogo `[{value, label}]`.
func Options(v any) []Option {
	var out []Option
	for _, m := range List(v) {
		out = append(out, Option{Num(m["value"]), Str(m["label"])})
	}
	return out
}

// Pick elige un valor de catálogo por id o por nombre (sin tildes ni mayúsculas): exacto, o el único que lo contenga.
func Pick(list []Option, ref, what string) (int, error) {
	if digits(ref) {
		n, _ := strconv.Atoi(ref)
		for _, o := range list {
			if o.Value == n {
				return n, nil
			}
		}
	}
	var exact, near []Option
	for _, o := range list {
		if Fold(o.Label) == Fold(ref) {
			exact = append(exact, o)
		}
	}
	if len(exact) == 1 {
		return exact[0].Value, nil
	}
	near = exact
	if len(exact) == 0 {
		for _, o := range list {
			if strings.Contains(Fold(o.Label), Fold(ref)) {
				near = append(near, o)
			}
		}
	}
	if len(near) == 1 {
		return near[0].Value, nil
	}
	show := func(l []Option) string {
		var parts []string
		for i, o := range l {
			if i == 12 {
				parts = append(parts, fmt.Sprintf("… (%d)", len(l)))
				break
			}
			parts = append(parts, fmt.Sprintf("%d %s", o.Value, o.Label))
		}
		return strings.Join(parts, " · ")
	}
	if len(near) > 1 {
		return 0, fmt.Errorf("«%s» coincide con varias (%s): %s · usá el id", ref, what, show(near))
	}
	if len(list) <= 30 {
		return 0, fmt.Errorf("no conozco %s «%s» (hay: %s)", what, ref, show(list))
	}
	return 0, fmt.Errorf("no conozco %s «%s»", what, ref)
}

// MerchantID es el comercio por id, o por texto si da uno solo (nombre o slug).
func (c *Client) MerchantID(ref string) (int, error) {
	if ref == "" {
		return 0, fmt.Errorf("falta el comercio: un id o un nombre")
	}
	if digits(ref) {
		n, _ := strconv.Atoi(ref)
		return n, nil
	}
	q := url.Values{"q": {ref}, "perPage": {"10"}, "page": {"1"}}
	d, err := c.Must("GET", Merchants+"?"+q.Encode(), nil)
	if err != nil {
		return 0, err
	}
	list := List(Get(d, "merchants"))
	for _, m := range list {
		if Fold(Str(m["name"])) == Fold(ref) || Str(m["slug"]) == ref {
			return Num(m["id"]), nil
		}
	}
	if len(list) == 1 {
		return Num(list[0]["id"]), nil
	}
	var names []string
	for i, m := range list {
		if i == 6 {
			break
		}
		names = append(names, fmt.Sprintf("%d %s", Num(m["id"]), Str(m["name"])))
	}
	if len(names) == 0 {
		names = []string{"ninguno"}
	}
	return 0, fmt.Errorf("«%s» no es un comercio único (%d: %s)", ref, len(list), strings.Join(names, " · "))
}

// Branches son los puntos de venta del comercio.
func (c *Client) Branches(merchant int) ([]map[string]any, error) {
	d, err := c.Must("GET", fmt.Sprintf("%s/%d/branches", Merchants, merchant), nil)
	if err != nil {
		return nil, err
	}
	return List(Get(d, "branches")), nil
}

// Branch es un punto de venta del comercio por id, hash o nombre.
func (c *Client) Branch(merchant int, ref string) (map[string]any, error) {
	list, err := c.Branches(merchant)
	if err != nil {
		return nil, err
	}
	var have []string
	for _, b := range list {
		if Str(b["id"]) == ref || Str(b["hash"]) == ref || Str(b["name"]) == ref {
			return b, nil
		}
		have = append(have, fmt.Sprintf("%s %s #%s", Str(b["id"]), Str(b["name"]), Str(b["hash"])))
	}
	return nil, fmt.Errorf("el comercio %d no tiene el punto de venta «%s» (tiene: %s)", merchant, ref, strings.Join(have, " · "))
}

// Lender es una entidad por id o nombre, entre las del comercio o (available) entre las que se le pueden agregar.
type Lender struct {
	ID   int
	Name string
	RT   int // el riel (response_type): 0 UTM, 1 API, 2 CreditopX, 3 cupo rotativo, 4 sin manejo de crédito
}

// LenderOf busca la entidad.
func (c *Client) LenderOf(merchant int, ref string, available bool) (Lender, error) {
	path := fmt.Sprintf("%s/%d/lenders", Merchants, merchant)
	if available {
		path += "/available"
	}
	d, err := c.Must("GET", path, nil)
	if err != nil {
		return Lender{}, err
	}
	raw := List(d)
	if len(raw) == 0 {
		raw = List(Get(d, "lenders"))
	}
	if len(raw) == 0 {
		raw = List(Get(d, "available"))
	}
	for _, l := range raw {
		id := Num(l["id"])
		if id == 0 {
			id = Num(l["lenderId"])
		}
		name := Str(l["name"])
		if name == "" {
			name = Str(l["lenderName"])
		}
		if (digits(ref) && Str(id) == ref) || (!digits(ref) && Fold(name) == Fold(ref)) {
			return Lender{id, name, Num(l["responseType"])}, nil
		}
	}
	if available {
		return Lender{}, fmt.Errorf("«%s» no está entre las entidades que se le pueden agregar al comercio %d", ref, merchant)
	}
	return Lender{}, fmt.Errorf("«%s» no está entre las entidades del comercio %d (bo lender add primero)", ref, merchant)
}

// FindMerchant busca un comercio por su nombre EXACTO (sin mirar mayúsculas ni tildes). A diferencia de MerchantID no
// se conforma con «el único que apareció»: lo usa el alta por archivo, donde un parecido crearía sobre el comercio de otro.
func (c *Client) FindMerchant(name string) (id int, found bool, err error) {
	q := url.Values{"q": {name}, "perPage": {"25"}, "page": {"1"}}
	d, err := c.Must("GET", Merchants+"?"+q.Encode(), nil)
	if err != nil {
		return 0, false, err
	}
	for _, m := range List(Get(d, "merchants")) {
		if Fold(Str(m["name"])) == Fold(name) {
			return Num(m["id"]), true, nil
		}
	}
	return 0, false, nil
}
