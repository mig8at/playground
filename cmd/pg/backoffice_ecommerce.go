package main

import (
	"fmt"
	"os"
	"strings"

	bo "creditop/my-tools/connectors/backoffice"
)

// Las tiendas de un comercio: la pestaña Ecommerce de su ficha (legacy-backend Modules/Backoffice,
// MerchantEcommerceController). Crear una arma un punto de venta «Ecommerce-<nombre>» con la URL de la tienda, le prende
// las entidades del comercio con sus reglas base y emite el token con el que la tienda le habla a Creditop: se muestra una
// sola vez, así que va al portapapeles.

var boPlatforms = map[string]int{"woocommerce": 1, "custom": 2, "vtex": 3, "shopify": 4}

func boEcommerceList(c *bo.Client, a boArgs) error {
	id, err := c.MerchantID(a.arg(0))
	if err != nil {
		return err
	}
	d, err := c.Must("GET", fmt.Sprintf("%s/%d/ecommerce", boM, id), nil)
	if err != nil {
		return err
	}
	if a.json {
		boPrint(d)
		return nil
	}
	var rows [][]string
	for _, r := range bo.List(bo.Get(d, "ecommerce", "rows")) {
		rows = append(rows, []string{bo.Str(r["branchId"]), bo.Str(r["branchName"]), bo.Str(r["typeName"]), orDash(bo.Str(r["url"])),
			orDash(bo.Str(r["hash"])), yesNo(r["branchOn"]), yesNo(r["hasToken"])})
	}
	if len(rows) == 0 {
		fmt.Printf("  el comercio %d no tiene tiendas · crear una: bo ecommerce create %d --name N --url U --platform vtex|shopify|woocommerce|custom\n", id, id)
		return nil
	}
	boTable([]string{"pdv", "nombre", "plataforma", "url", "hash", "prendido", "token"}, rows)
	return nil
}

// boEnvSecret lee un secreto que llega como «@env:VARIABLE»: nunca escrito en la línea de comandos.
func boEnvSecret(flag, v string) (string, error) {
	if v == "" {
		return "", nil
	}
	name, ok := strings.CutPrefix(v, "@env:")
	if !ok {
		return "", fmt.Errorf("--%s va como @env:VARIABLE, no escrito en la línea de comandos", flag)
	}
	val := os.Getenv(name)
	if val == "" {
		return "", fmt.Errorf("--%s: la variable %s está vacía", flag, name)
	}
	return val, nil
}

func boEcommerceCreate(c *bo.Client, a boArgs) error {
	usage := boCommands["ecommerce create"].usage
	id, err := c.MerchantID(a.arg(0))
	if err != nil {
		return err
	}
	name, url := a.str("name"), a.str("url")
	if name == "" || url == "" {
		return fmt.Errorf("faltan --name y --url · uso: %s", usage)
	}
	platform := strings.ToLower(a.str("platform"))
	typeID := boPlatforms[platform]
	if typeID == 0 {
		return fmt.Errorf("--platform es vtex, shopify, woocommerce o custom (desarrollo propio) · uso: %s", usage)
	}
	body := map[string]any{"name": name, "url": url, "typeId": typeID}
	for flag, key := range map[string]string{"customer-key": "customerKey", "customer-secret": "customerSecret", "header-value": "headerValue"} {
		v, err := boEnvSecret(flag, a.str(flag))
		if err != nil {
			return err
		}
		if v != "" {
			body[key] = v
		}
	}
	if k := a.str("header-key"); k != "" {
		body["headerKey"] = k
	}
	if typeID == 1 && (body["customerKey"] == nil || body["customerSecret"] == nil) {
		return fmt.Errorf("una tienda WooCommerce pide --customer-key y --customer-secret (@env:VARIABLE)")
	}
	if a.dry {
		shown := map[string]any{}
		for k, v := range body {
			shown[k] = v
		}
		for _, k := range []string{"customerKey", "customerSecret", "headerValue"} {
			if shown[k] != nil {
				shown[k] = "(de la variable, no se muestra)"
			}
		}
		_, err := boSend(c, a, "POST", fmt.Sprintf("%s/%d/ecommerce", boM, id), shown)
		return err
	}
	d, err := c.Must("POST", fmt.Sprintf("%s/%d/ecommerce", boM, id), body)
	if err != nil {
		return err
	}
	cr := bo.Get(d, "created")
	token := bo.Str(bo.Get(cr, "token"))
	if a.json {
		if m, ok := cr.(map[string]any); ok {
			m["token"] = "(en el portapapeles)"
		}
		clipboard(token)
		boPrint(d)
		return nil
	}
	var on []string
	for _, l := range bo.List(bo.Get(cr, "lenders", "on")) {
		on = append(on, bo.Str(l["name"]))
	}
	fmt.Printf("✓ tienda «%s» (%s) creada en el comercio %d: pdv %s «%s» · hash %s · entidades prendidas: %s\n", name, platform, id,
		bo.Str(bo.Get(cr, "branchId")), bo.Str(bo.Get(cr, "branchName")), bo.Str(bo.Get(cr, "hash")), orDash(strings.Join(on, ", ")))
	for key, what := range map[string]string{"withoutBureauRule": "sin reglas de DataCrédito", "withoutHardRule": "sin reglas duras"} {
		if l := boStrs(bo.Get(cr, "lenders", key)); len(l) > 0 {
			fmt.Printf("  ⚠ %s: %s (no tienen reglas base que copiar)\n", what, strings.Join(l, ", "))
		}
	}
	fmt.Printf("  el token de la tienda %s (no se muestra y no se vuelve a ver)\n", map[bool]string{true: "quedó en tu portapapeles", false: "no se pudo copiar"}[clipboard(token)])
	return nil
}

// El paso del alta por archivo: crea las tiendas que falten, después de las entidades (así la tienda nace con ellas).
type boSpecEcommerce struct {
	Name           string `json:"name"`
	URL            string `json:"url"`
	Platform       string `json:"platform"`                  // vtex | shopify | woocommerce | custom
	CustomerKey    string `json:"customer_key,omitempty"`    // «@env:VARIABLE» (WooCommerce)
	CustomerSecret string `json:"customer_secret,omitempty"` // «@env:VARIABLE» (WooCommerce)
	HeaderKey      string `json:"header_key,omitempty"`
	HeaderValue    string `json:"header_value,omitempty"` // «@env:VARIABLE»
}

func boCheckEcommerce(list []boSpecEcommerce) (bad, envs []string) {
	for i, e := range list {
		if e.Name == "" || e.URL == "" {
			bad = append(bad, fmt.Sprintf("ecommerce[%d]: faltan «name» y «url»", i))
		}
		if boPlatforms[strings.ToLower(e.Platform)] == 0 {
			bad = append(bad, fmt.Sprintf("ecommerce[%d] «%s»: «platform» es vtex, shopify, woocommerce o custom", i, e.Name))
		}
		for k, v := range map[string]string{"customer_key": e.CustomerKey, "customer_secret": e.CustomerSecret, "header_value": e.HeaderValue} {
			if v == "" {
				continue
			}
			name, ok := strings.CutPrefix(v, "@env:")
			if !ok {
				bad = append(bad, fmt.Sprintf("ecommerce[%d].%s: va como \"@env:VARIABLE\", nunca escrito", i, k))
			} else if os.Getenv(name) == "" {
				envs = append(envs, name)
			}
		}
	}
	return bad, envs
}

func (p *boApply) ecommerce(s boSpec) error {
	if len(s.Ecommerce) == 0 {
		return nil
	}
	p.section("3b · tiendas")
	d, err := p.c.Must("GET", fmt.Sprintf("%s/%d/ecommerce", boM, p.id), nil)
	if err != nil {
		return err
	}
	have := map[string]bool{}
	for _, r := range bo.List(bo.Get(d, "ecommerce", "rows")) {
		have[bo.Fold(bo.Str(r["branchName"]))] = true
		have[bo.Fold(strings.TrimRight(bo.Str(r["url"]), "/"))] = true
	}
	for _, e := range s.Ecommerce {
		if have[bo.Fold("Ecommerce-"+e.Name)] || have[bo.Fold(strings.TrimRight(e.URL, "/"))] {
			p.ok("la tienda «%s» ya está", e.Name)
			continue
		}
		o := map[string]string{"name": e.Name, "url": e.URL, "platform": e.Platform, "customer-key": e.CustomerKey,
			"customer-secret": e.CustomerSecret, "header-key": e.HeaderKey, "header-value": e.HeaderValue}
		if p.skipSecrets {
			delete(o, "customer-key")
			delete(o, "customer-secret")
			delete(o, "header-value")
		}
		if err := p.do(fmt.Sprintf("crear la tienda «%s» (%s · %s)", e.Name, e.Platform, e.URL), "ecommerce create", []string{p.ids}, o, nil); err != nil {
			return err
		}
	}
	return nil
}

func init() {
	add := map[string]boCmd{
		"ecommerce list": {group: "Puntos de venta",
			usage:   "bo ecommerce list <comercio>",
			summary: "las tiendas del comercio: su pdv, plataforma, URL, hash y si tiene token",
			run:     boEcommerceList},
		"ecommerce create": {group: "Puntos de venta", writes: true,
			usage:   "bo ecommerce create <comercio> --name N --url U --platform vtex|shopify|woocommerce|custom [--customer-key @env:V --customer-secret @env:V] [--header-key K --header-value @env:V] [--dry]",
			summary: "una tienda: crea su pdv «Ecommerce-<nombre>» con las entidades del comercio y deja el token en el portapapeles (se ve una sola vez)",
			run:     boEcommerceCreate},
	}
	for k, v := range add {
		boCommands[k] = v
	}
}
